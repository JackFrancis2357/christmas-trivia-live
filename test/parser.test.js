import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDocxFromText, extractDocxText } from '../lib/docx.js';
import { parseQuestionsDocument, formatQuestionsAsText } from '../lib/parser.js';
import { SAMPLE_TEMPLATE_TEXT } from '../lib/questions.js';
import { makeQrMatrix, qrSvg } from '../public/qr.js';

test('docx round-trip preserves all lines and parses all 6 question types', () => {
  const docxBuf = buildDocxFromText(SAMPLE_TEMPLATE_TEXT);
  assert.equal(docxBuf[0], 0x50); // 'P'
  assert.equal(docxBuf[1], 0x4b); // 'K'

  const extracted = extractDocxText(docxBuf);
  const { questions, warnings } = parseQuestionsDocument(extracted);
  assert.equal(warnings.length, 0, `Unexpected warnings: ${warnings.join('; ')}`);
  assert.equal(questions.length, 6);
  assert.deepEqual(
    questions.map((q) => q.type),
    ['mc', 'tf', 'list', 'multi', 'number', 'text'],
  );
  assert.deepEqual(questions[0].correct, [2]);
  assert.deepEqual(questions[1].correct, [0]);
  assert.deepEqual(questions[2].correct, [2]);
  assert.deepEqual(questions[3].correct, [0, 1, 4]);
  assert.equal(questions[4].answer, 25);
  assert.equal(questions[4].tolerance, 3);
  assert.equal(questions[4].unit, 'days');
  assert.equal(questions[5].double, true);
  assert.deepEqual(questions[5].accepted, ['Frosty', 'Frosty the Snowman']);

  // Format back to text and re-parse cleanly
  const roundTrip = parseQuestionsDocument(formatQuestionsAsText(questions));
  assert.equal(roundTrip.questions.length, 6);
  assert.deepEqual(
    roundTrip.questions.map((q) => q.type),
    ['mc', 'tf', 'list', 'multi', 'number', 'text'],
  );
});

test('smart parser auto-detects types without explicit Type: headers', () => {
  const messy = `
Q1: Which reindeer leads the sleigh?
A. Dasher
B. Rudolph
C. Comet
D. Cupid
Answer: B

Q2: Santa wears a green suit originally.
Answer: False

Q3: Pick all winter months:
- December (correct)
- January *
- July
- February [correct]
- August

Q4: What year was the first Christmas card printed?
Answer: 1843 +/- 5

Q5: Who wrote A Christmas Carol? [2x]
Answer: Charles Dickens | Dickens
`;
  const { questions, warnings } = parseQuestionsDocument(messy);
  assert.equal(warnings.length, 0);
  assert.equal(questions.length, 5);
  assert.equal(questions[0].type, 'mc');
  assert.deepEqual(questions[0].correct, [1]);
  assert.equal(questions[1].type, 'tf');
  assert.deepEqual(questions[1].correct, [1]);
  assert.equal(questions[2].type, 'multi');
  assert.deepEqual(questions[2].correct, [0, 1, 3]);
  assert.equal(questions[3].type, 'number');
  assert.equal(questions[3].answer, 1843);
  assert.equal(questions[3].tolerance, 5);
  assert.equal(questions[4].type, 'text');
  assert.equal(questions[4].double, true);
});

test('QR generator creates valid finder patterns and SVG for deployment URLs', () => {
  const m = makeQrMatrix('https://christmas-trivia-live.vercel.app/demo');
  assert.ok(m.length >= 25 && m.length % 4 === 1);
  // Top-left 7x7 finder outer border dark
  for (let i = 0; i < 7; i++) {
    assert.equal(m[0][i], 1);
    assert.equal(m[6][i], 1);
    assert.equal(m[i][0], 1);
    assert.equal(m[i][6], 1);
  }
  const svg = qrSvg('https://christmas-trivia-live.vercel.app');
  assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'));
});
