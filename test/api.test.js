import test from 'node:test';
import assert from 'node:assert/strict';
import { resetLocal } from '../lib/store.js';
import { POST as loginPOST } from '../api/login.js';
import { GET as stateGET } from '../api/state.js';
import { POST as playPOST } from '../api/play.js';
import { POST as hostPOST } from '../api/host.js';
import { GET as importGET, POST as importPOST } from '../api/import.js';
import { buildDocxFromText } from '../lib/docx.js';
import { SAMPLE_TEMPLATE_TEXT } from '../lib/questions.js';

const req = (url, { method = 'GET', body, headers = {} } = {}) =>
  new Request(`http://localhost:3000${url}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });

test('full HTTP API flow: host login, docx import, player join, answer, reveal, leaderboard', async () => {
  resetLocal();

  // 1. Download templates
  const docxTpl = await importGET(req('/api/import?template=docx'));
  assert.equal(docxTpl.status, 200);
  const docxBytes = Buffer.from(await docxTpl.arrayBuffer());
  assert.equal(docxBytes[0], 0x50);

  // 2. Host login
  const badLogin = await loginPOST(req('/api/login', { method: 'POST', body: { password: 'nope' } }));
  assert.equal(badLogin.status, 401);
  const okLogin = await loginPOST(req('/api/login', { method: 'POST', body: { password: 'jingle' } }));
  assert.equal(okLogin.status, 200);
  const cookie = okLogin.headers.get('set-cookie').split(';')[0];

  // 3. Upload .docx to /api/import and apply it to party game
  const uploadRes = await importPOST(
    req('/api/import', {
      method: 'POST',
      headers: { cookie },
      body: {
        g: 'party',
        filename: 'questions.docx',
        base64: buildDocxFromText(SAMPLE_TEMPLATE_TEXT).toString('base64'),
        apply: true,
        title: 'Francis Family Trivia',
      },
    }),
  );
  assert.equal(uploadRes.status, 200);
  const imported = await uploadRes.json();
  assert.equal(imported.applied, true);
  assert.equal(imported.state.rounds, 6);
  assert.equal(imported.state.title, 'Francis Family Trivia');

  // 4. Player joins
  const joinRes = await playPOST(req('/api/play', { method: 'POST', body: { g: 'party', type: 'join', name: 'Jack' } }));
  assert.equal(joinRes.status, 200);
  const joined = await joinRes.json();
  assert.ok(joined.token);

  // 5. Host starts Round 1
  const startRes = await hostPOST(req('/api/host', { method: 'POST', headers: { cookie }, body: { g: 'party', type: 'next' } }));
  assert.equal(startRes.status, 200);
  const started = await startRes.json();
  assert.equal(started.phase, 'question');

  // 6. Player answers correctly -> auto-closes since only 1 player!
  const ansRes = await playPOST(
    req('/api/play', {
      method: 'POST',
      headers: { 'x-player': joined.token },
      body: { g: 'party', type: 'answer', value: 2 },
    }),
  );
  assert.equal(ansRes.status, 200);
  const answered = await ansRes.json();
  assert.equal(answered.phase, 'reveal');
  assert.ok(answered.me.stats.pts > 500);

  // 7. Host advances to round leaderboard
  const lbRes = await hostPOST(req('/api/host', { method: 'POST', headers: { cookie }, body: { g: 'party', type: 'next' } }));
  assert.equal(lbRes.status, 200);
  assert.equal((await lbRes.json()).phase, 'leaderboard');

  // 8. State poll works with rev short-circuit
  const st1 = await (await stateGET(req('/api/state?g=party'))).json();
  const st2 = await (await stateGET(req(`/api/state?g=party&rev=${st1.rev}&ans=${st1.ans}`))).json();
  assert.equal(st2.same, true);
});
