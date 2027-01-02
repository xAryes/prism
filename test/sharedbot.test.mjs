// A Prism that uses the bot of another (PRISM_TELEGRAM_HOME), when that other cannot be reached: offline, nothing goes out at all.
// What it does when the other answers needs three Prisms and a false Telegram: tools/qa/sharedbot.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

let S, N; // one that has an address to ask; one whose address is not one
const d = 'a'.repeat(32);
before(async () => {
  [S, N] = await Promise.all([
    serve({ PRISM_TELEGRAM_HOME: 'http://127.0.0.1:9/' }),
    serve({ PRISM_TELEGRAM_HOME: 'somewhere' }),
  ]);
});
after(() => Promise.all([S.stop(), N.stop()]));
const tg = async (s, body, headers = {}) => {
  const r = await s.ask('/api/telegram', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { origin: s.home, 'content-type': 'application/json', ...headers },
  });
  return { code: r.code, ...JSON.parse(r.text) };
};

test('it says the bot is not its own, and asks nobody to say so', async () => {
  assert.deepEqual(await tg(S, { act: 'state' }), { code: 200, bot: null, here: true, shared: true, linked: false });
  const r = await S.ask('/api/stream', { open: true });
  r.close();
  assert.equal(JSON.parse(/^data: (.*)$/m.exec(r.text)[1]).tg.shared, true);
});
test('a silence is an error, never a chat that left', async () => {
  for (const act of ['state', 'sync', 'switch', 'leave', 'link', 'test']) {
    const r = await tg(S, { act, d });
    assert.equal(r.code, 502, act);
    assert.equal(r.linked, undefined, act);
    assert.match(r.error, /does not answer/, act);
  }
});
test('a question another Prism passed on goes no further', async () => {
  assert.equal((await tg(S, { act: 'state', d }, { 'x-prism-via': '1' })).error, 'No bot here.');
});
test('its owner can still give it a bot of its own', async () => {
  assert.match((await tg(S, { act: 'token', token: 'hello' })).error, /not a bot token/);
  assert.equal(
    (await tg(S, { act: 'token', token: 'hello' }, { 'x-forwarded-for': '1.2.3.4' })).error,
    'Only on the machine Prism runs on.',
  );
});
test('an address that is not one is no address', async () => {
  assert.deepEqual(await tg(N, { act: 'state' }), { code: 200, bot: null, here: true, people: 0, linked: false }); // as a Prism that was told nothing
});
