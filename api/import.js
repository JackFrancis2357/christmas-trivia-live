import { json, body, load, gameOf, guard } from '../lib/http.js';
import { write } from '../lib/store.js';
import { isHost } from '../lib/auth.js';
import { extractDocxText, buildDocxFromText } from '../lib/docx.js';
import { parseQuestionsDocument, formatQuestionsAsText } from '../lib/parser.js';
import { SAMPLE_TEMPLATE_TEXT } from '../lib/questions.js';
import { hostMove, view, GameError } from '../lib/game.js';

// GET /api/import?template=docx|txt  or  ?export=txt&g=party
export const GET = guard(async (req) => {
  const q = new URL(req.url).searchParams;
  const tpl = q.get('template');
  if (tpl === 'txt') {
    return new Response(SAMPLE_TEMPLATE_TEXT, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="christmas-trivia-template.txt"',
        'Cache-Control': 'no-store',
      },
    });
  }
  if (tpl === 'docx') {
    const buf = buildDocxFromText(SAMPLE_TEMPLATE_TEXT);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': 'attachment; filename="christmas-trivia-template.docx"',
        'Cache-Control': 'no-store',
      },
    });
  }
  if (q.get('export') === 'txt') {
    if (!isHost(req)) return json({ error: 'Sign in first.' }, 401);
    const g = gameOf(q.get('g'));
    const s = await load(g);
    const txt = formatQuestionsAsText(s.meta.deck);
    return new Response(txt, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="christmas-trivia-${g}.txt"`,
        'Cache-Control': 'no-store',
      },
    });
  }
  return json({ error: 'Unknown export request.' }, 400);
});

// POST /api/import
// Accepts { g, text } OR { g, filename, base64 } with optional { apply: true, title }
export const POST = guard(async (req) => {
  if (!isHost(req)) return json({ error: 'Sign in first.' }, 401);
  const b = await body(req, 2_500_000);
  if (!b) return json({ error: 'File too large or invalid request (max ~1.8 MB).' }, 400);

  let rawText = '';
  if (typeof b.base64 === 'string' && b.base64.length) {
    const buf = Buffer.from(b.base64, 'base64');
    const isDocx =
      String(b.filename || '').toLowerCase().endsWith('.docx') ||
      (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b);
    if (isDocx) {
      try {
        rawText = extractDocxText(buf);
      } catch (e) {
        throw new GameError(e.message || 'Could not read that Word (.docx) file.');
      }
    } else {
      rawText = buf.toString('utf8');
    }
  } else if (typeof b.text === 'string') {
    rawText = b.text;
  } else {
    throw new GameError('Upload a .docx/.txt file or paste your questions first.');
  }

  const { questions, warnings } = parseQuestionsDocument(rawText);
  if (!questions.length) {
    throw new GameError(
      warnings[0] || 'No valid questions were found. Check the template format and try again.',
    );
  }

  if (!b.apply) {
    return json({ questions, warnings, extractedText: rawText });
  }

  const g = gameOf(b.g);
  const s = await load(g);
  if (!(await write(g, hostMove(g, s, { type: 'setDeck', questions, title: b.title })))) {
    throw new GameError('Could not save the new deck. Try again.');
  }
  return json({
    applied: true,
    warnings,
    state: view(g, await load(g), { host: true, now: Date.now() }),
  });
});
