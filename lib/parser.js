// Smart, forgiving parser for trivia questions from Word (.docx) or Text (.txt/.md) docs.
// Supports 6 question types:
//   mc     - Multiple Choice (2-4 options, 1 correct)
//   tf     - True / False
//   list   - Pick From a List (5+ options, 1 correct)
//   multi  - Pick All That Apply (multiple correct options)
//   number - Closest Number / Estimate
//   text   - Short Answer / Type-In

export const QUESTION_TYPES = {
  mc: 'Multiple Choice',
  tf: 'True / False',
  list: 'Pick From a List',
  multi: 'Select All That Apply',
  number: 'Closest Number',
  text: 'Short Answer',
};

const TYPE_ALIASES = {
  mc: 'mc',
  'multiple choice': 'mc',
  'multiple-choice': 'mc',
  choice: 'mc',
  quiz: 'mc',
  tf: 'tf',
  'true/false': 'tf',
  'true / false': 'tf',
  'true or false': 'tf',
  't/f': 'tf',
  boolean: 'tf',
  list: 'list',
  'pick from list': 'list',
  'pick from a list': 'list',
  'pick one': 'list',
  dropdown: 'list',
  multi: 'multi',
  'multi-select': 'multi',
  'multiselect': 'multi',
  'multiple answer': 'multi',
  'multiple answers': 'multi',
  'select all': 'multi',
  'select all that apply': 'multi',
  'pick all': 'multi',
  checkbox: 'multi',
  checkboxes: 'multi',
  number: 'number',
  numeric: 'number',
  estimate: 'number',
  closest: 'number',
  'closest number': 'number',
  guess: 'number',
  slider: 'number',
  text: 'text',
  short: 'text',
  'short answer': 'text',
  'type in': 'text',
  'type-in': 'text',
  'fill in the blank': 'text',
  open: 'text',
};

const clean = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function parseTypeTag(raw) {
  const k = clean(raw).toLowerCase();
  return TYPE_ALIASES[k] ?? null;
}

function parseNumberSpec(raw) {
  const s = clean(raw).replace(/,/g, '');
  // Matches e.g. "50000 +/- 5000 lights", "1946 ± 5", "24 (tolerance 3)", "12.5%"
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*(?:(?:\+\/-|±|\+-)\s*(\d+(?:\.\d+)?))?\s*(?:\((?:tol(?:erance)?|within)[:\s]*(\d+(?:\.\d+)?)\))?\s*(.*)$/i);
  if (!m) return null;
  const answer = Number(m[1]);
  if (!Number.isFinite(answer)) return null;
  const tolRaw = m[2] ?? m[3];
  const tolerance = tolRaw !== undefined ? Number(tolRaw) : Math.max(1, Math.round(Math.abs(answer) * 0.15));
  const unit = clean(m[4] || '').slice(0, 20);
  return { answer, tolerance: Math.max(0, tolerance), unit };
}

function stripOptionMarker(line) {
  let s = line.trim();
  let marked = false;
  let letter = null;

  // Leading [x] / [X] / [ ] / *
  const check = s.match(/^[-•*]?\s*\[([ xX✓✔])\]\s*(.+)$/);
  if (check) {
    marked = check[1] !== ' ';
    s = check[2].trim();
  }

  // Leading asterisk before letter or text: "* A) Foo" or "* Foo"
  if (/^\*\s+/.test(s) || /^\*[A-Za-z][.)]\s*/.test(s)) {
    marked = true;
    s = s.replace(/^\*\s*/, '').trim();
  }

  // Letter prefix: A) / A. / (A)
  const letM = s.match(/^\(?([A-Pa-p])[.)]\s+(.+)$/);
  if (letM) {
    letter = letM[1].toUpperCase();
    s = letM[2].trim();
  } else {
    // Bullet prefix: - / • / – / —
    const bulM = s.match(/^[-•–—]\s+(.+)$/);
    if (bulM) s = bulM[1].trim();
    else if (!check && !marked) return null;
  }

  // Trailing * or (correct) or [correct] or ✓
  if (/(?:\s*\*|\s*\(correct\)|\s*\[correct\]|\s*[✓✔])$/i.test(s)) {
    marked = true;
    s = s.replace(/(?:\s*\*|\s*\(correct\)|\s*\[correct\]|\s*[✓✔])+$/i, '').trim();
  }

  return { text: clean(s), marked, letter };
}

function isQuestionHeader(line) {
  return /^(?:Q(?:uestion)?\s*#?\d+\s*[:.)-]|\d+\s*[.)]\s+|#{1,3}\s+)/i.test(line.trim());
}

function stripQuestionHeader(line) {
  return clean(line.trim().replace(/^(?:Q(?:uestion)?\s*#?\d+\s*[:.)-]|\d+\s*[.)]|#{1,3})\s*/i, ''));
}

function splitBlocks(rawText) {
  const lines = String(rawText ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !/^\s*(?:\/\/|#(?![#\s])|---+$|===+$)/.test(l));

  // If the document has clear numbered/Q# headers, split on those OR blank lines before non-option lines.
  const blocks = [];
  let cur = [];
  const flush = () => {
    if (cur.length) blocks.push(cur);
    cur = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    if (isQuestionHeader(line) && cur.length > 0) {
      // Avoid splitting if cur only has metadata lines before the question
      const hasPrompt = cur.some((x) => !/^(?:type|time|timer|seconds|points|double|category|note|fact|explanation|fun fact)\s*:/i.test(x));
      if (hasPrompt) flush();
    }
    cur.push(line);
  }
  flush();
  return blocks;
}

export function parseQuestionsDocument(rawText) {
  const blocks = splitBlocks(rawText);
  const questions = [];
  const warnings = [];

  blocks.forEach((block, bi) => {
    // Skip title/instruction header blocks (e.g., "Christmas Trivia Night" with no options/answer)
    let explicitType = null;
    let time = null;
    let double = false;
    let note = '';
    let category = '';
    let answerLine = '';
    let toleranceOverride = null;
    const promptLines = [];
    const options = [];

    for (const line of block) {
      const meta = line.match(/^(type|time|timer|seconds|points|double|category|note|explanation|fun fact|fact|answer|answers|correct|tolerance|within)\s*[:=-]\s*(.*)$/i);
      if (meta) {
        const key = meta[1].toLowerCase();
        const val = clean(meta[2]);
        if (key === 'type') explicitType = parseTypeTag(val);
        else if (key === 'time' || key === 'timer' || key === 'seconds') {
          const n = parseInt(val, 10);
          if (Number.isFinite(n) && n >= 5 && n <= 180) time = n;
        } else if (key === 'points') {
          if (/2x|double|2000/i.test(val)) double = true;
        } else if (key === 'double') {
          double = /^(yes|true|1|2x)$/i.test(val);
        } else if (key === 'category') category = val.slice(0, 40);
        else if (key === 'note' || key === 'explanation' || key === 'fun fact' || key === 'fact') note = val.slice(0, 220);
        else if (key === 'answer' || key === 'answers' || key === 'correct') answerLine = val;
        else if (key === 'tolerance' || key === 'within') {
          const n = Number(val.replace(/,/g, ''));
          if (Number.isFinite(n) && n >= 0) toleranceOverride = n;
        }
        continue;
      }

      if (promptLines.length > 0) {
        const opt = stripOptionMarker(line);
        if (opt && opt.text) {
          options.push(opt);
          continue;
        }
      }

      // First non-meta line (or continuation before options) is the prompt
      if (options.length === 0) {
        const cleaned = promptLines.length === 0 ? stripQuestionHeader(line) : clean(line);
        if (cleaned) promptLines.push(cleaned);
      } else {
        // Extra line after options — treat as option if bullet-less short item in list, else ignore
        options.push({ text: clean(line), marked: false, letter: null });
      }
    }

    const prompt = clean(promptLines.join(' ')).slice(0, 260);
    if (!prompt) return;

    // Ignore document title/header blocks that have neither options nor an answer
    if (options.length === 0 && !answerLine && !explicitType) {
      if (bi > 0 || blocks.length === 1) {
        warnings.push(`Skipped "${prompt.slice(0, 50)}" — no answer or choices found.`);
      }
      return;
    }

    // Inline tag in prompt like "[True/False]" or "[2x]"
    let finalPrompt = prompt;
    const inlineDouble = finalPrompt.match(/\[(2x|double(?: points)?)\]/i);
    if (inlineDouble) {
      double = true;
      finalPrompt = clean(finalPrompt.replace(inlineDouble[0], ''));
    }
    const inlineType = finalPrompt.match(/\[(multiple choice|true\s*\/?\s*false|t\/f|pick from(?: a)? list|list|multi(?:-?select)?|select all|closest number|number|short answer|text)\]/i);
    if (inlineType) {
      explicitType = explicitType ?? parseTypeTag(inlineType[1]);
      finalPrompt = clean(finalPrompt.replace(inlineType[0], ''));
    }

    // Determine True/False automatically if options are True/False or Answer is True/False with no options
    const optsNorm = options.map((o) => norm(o.text));
    const isTfOptions =
      options.length === 2 &&
      ((optsNorm[0] === 'true' && optsNorm[1] === 'false') ||
        (optsNorm[0] === 'false' && optsNorm[1] === 'true'));
    const isTfAnswer = options.length === 0 && /^(true|false|t|f)$/i.test(answerLine);

    if (explicitType === 'tf' || isTfOptions || (isTfAnswer && !explicitType)) {
      let correctIdx = 0;
      if (options.length === 2) {
        const markedIdx = options.findIndex((o) => o.marked);
        if (markedIdx >= 0) {
          correctIdx = norm(options[markedIdx].text) === 'false' ? 1 : 0;
        } else if (answerLine) {
          correctIdx = /^(f|false|b)$/i.test(answerLine.trim()) ? 1 : 0;
        }
      } else if (answerLine) {
        correctIdx = /^(f|false)$/i.test(answerLine.trim()) ? 1 : 0;
      } else {
        warnings.push(`Q${questions.length + 1}: True/False had no marked answer — defaulted to True.`);
      }
      questions.push({
        id: `q${questions.length + 1}`,
        type: 'tf',
        prompt: finalPrompt,
        options: ['True', 'False'],
        correct: [correctIdx],
        time: time ?? 15,
        double,
        note,
        category,
      });
      return;
    }

    // Options-based questions (mc, list, multi)
    if (options.length >= 2) {
      const trimmedOpts = options.slice(0, 16);
      const correctSet = new Set();
      trimmedOpts.forEach((o, i) => {
        if (o.marked) correctSet.add(i);
      });

      // Resolve Answer: line against letters, indices, or option text
      if (answerLine) {
        const tokens = answerLine.split(/[,;|]+|\band\b/i).map((t) => clean(t)).filter(Boolean);
        for (const tok of tokens) {
          // Single letter A-P matching option letter or index
          const letterM = tok.match(/^\(?([A-Pa-p])\)?[.)]?$/);
          if (letterM) {
            const L = letterM[1].toUpperCase();
            const byLetter = trimmedOpts.findIndex((o) => o.letter === L);
            const idx = byLetter >= 0 ? byLetter : L.charCodeAt(0) - 65;
            if (idx >= 0 && idx < trimmedOpts.length) {
              correctSet.add(idx);
              continue;
            }
          }
          // Exact or partial normalized text match
          const nTok = norm(tok);
          const idx = trimmedOpts.findIndex((o) => norm(o.text) === nTok);
          if (idx >= 0) {
            correctSet.add(idx);
          } else {
            const partial = trimmedOpts.findIndex((o) => norm(o.text).includes(nTok) || nTok.includes(norm(o.text)));
            if (partial >= 0) correctSet.add(partial);
          }
        }
      }

      if (correctSet.size === 0) {
        correctSet.add(0);
        warnings.push(`Q${questions.length + 1} ("${finalPrompt.slice(0, 42)}"): no correct choice marked — defaulted to first option.`);
      }

      const correct = [...correctSet].sort((a, b) => a - b);
      let type = explicitType;
      if (!type || !['mc', 'list', 'multi'].includes(type)) {
        if (correct.length > 1) type = 'multi';
        else if (trimmedOpts.length > 4) type = 'list';
        else type = 'mc';
      }

      questions.push({
        id: `q${questions.length + 1}`,
        type,
        prompt: finalPrompt,
        options: trimmedOpts.map((o) => o.text.slice(0, 100)),
        correct,
        time: time ?? (type === 'mc' ? 20 : 25),
        double,
        note,
        category,
      });
      return;
    }

    // Closest Number question
    const numSpec = answerLine ? parseNumberSpec(answerLine) : null;
    if (explicitType === 'number' || (numSpec && !explicitType && !/[|,]/.test(answerLine.replace(/\d,\d/g, '')))) {
      if (!numSpec) {
        warnings.push(`Skipped "${finalPrompt.slice(0, 42)}" — Closest Number needs a numeric Answer.`);
        return;
      }
      questions.push({
        id: `q${questions.length + 1}`,
        type: 'number',
        prompt: finalPrompt,
        answer: numSpec.answer,
        tolerance: toleranceOverride ?? numSpec.tolerance,
        unit: numSpec.unit,
        time: time ?? 20,
        double,
        note,
        category,
      });
      return;
    }

    // Short Answer / Type-In question
    if (answerLine) {
      const accepted = answerLine
        .split(/[|;\/]+/)
        .map((s) => clean(s))
        .filter(Boolean)
        .slice(0, 12);
      if (accepted.length) {
        questions.push({
          id: `q${questions.length + 1}`,
          type: 'text',
          prompt: finalPrompt,
          accepted,
          time: time ?? 25,
          double,
          note,
          category,
        });
        return;
      }
    }

    warnings.push(`Skipped "${finalPrompt.slice(0, 45)}" — couldn't determine question type or answer.`);
  });

  return { questions, warnings };
}

export function formatQuestionsAsText(questions) {
  return questions
    .map((q, i) => {
      const lines = [`${i + 1}. ${q.prompt}`];
      lines.push(`Type: ${QUESTION_TYPES[q.type] || q.type}`);
      if (q.time) lines.push(`Time: ${q.time}`);
      if (q.double) lines.push('Points: 2x');
      if (q.type === 'mc' || q.type === 'list' || q.type === 'multi') {
        const letters = 'ABCDEFGHIJKLMNOP';
        q.options.forEach((opt, oi) => {
          const mark = q.correct.includes(oi) ? '*' : '';
          lines.push(`${mark}${letters[oi]}) ${opt}`);
        });
      } else if (q.type === 'tf') {
        lines.push(`Answer: ${q.correct[0] === 0 ? 'True' : 'False'}`);
      } else if (q.type === 'number') {
        lines.push(`Answer: ${q.answer} +/- ${q.tolerance}${q.unit ? ` ${q.unit}` : ''}`);
      } else if (q.type === 'text') {
        lines.push(`Answer: ${q.accepted.join(' | ')}`);
      }
      if (q.note) lines.push(`Note: ${q.note}`);
      return lines.join('\n');
    })
    .join('\n\n');
}
