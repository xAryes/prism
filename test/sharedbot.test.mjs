// A Prism that uses the bot of another (PRISM_TELEGRAM_HOME), when that other cannot be reached: offline, nothing goes out at all.
// What it does when the other answers needs three Prisms and a false Telegram: tools/qa/sharedbot.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve } from './serve.mjs';

let S, N, F; // one that has an address to ask; one whose address is not one; one whose address answers what the test tells it to
const d = 'a'.repeat(32);
const home = { say: {}, asked: [] }; // a Prism that runs a bot, as far as F can tell: it exists only here
before(async () => {
  home.server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      home.asked.push({ url: req.url, via: req.headers['x-prism-via'], body: JSON.parse(raw || '{}') });
      if (typeof home.say === 'function') return home.say(res);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(home.say));
    });
  });
  await new Promise((ok) => home.server.listen(0, '127.0.0.1', ok));
  [S, N, F] = await Promise.all([
    serve({ PRISM_TELEGRAM_HOME: 'http://127.0.0.1:9/' }),
    serve({ PRISM_TELEGRAM_HOME: 'somewhere' }),
    serve({ PRISM_TELEGRAM_HOME: `http://127.0.0.1:${home.server.address().port}` }),
  ]);
});
after(() => Promise.all([S.stop(), N.stop(), F.stop(), new Promise((ok) => home.server.close(ok))]));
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

// ---------- what the other Prism answers ----------
const good = { id: 'al-good-1', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1, active: true },
  there = (more) => ({ linked: true, on: true, who: 'me', v: 3, ...more }),
  sync = (say, ops = []) => ((home.say = say), tg(F, { act: 'sync', d, ops, v: 2 }));
test('its list is taken whole', async () => {
  const r = await sync(there({ list: [good], refused: ['x'] }), [{ set: { id: 'x' } }]);
  assert.equal(r.code, 200);
  assert.deepEqual([r.linked, r.v, r.list.length, r.list[0].id, r.refused], [true, 3, 1, good.id, ['x']]);
  assert.equal(home.asked.at(-1).via, '1');
});
test('or not at all: the page would take what is missing for removed', async () => {
  const many = Array.from({ length: 101 }, (_, i) => ({ ...good, id: `al-good-${i}` }));
  for (const [what, say] of [
    ['an alert that is not one', there({ list: [good, { id: 'x' }] })],
    ['an empty place', there({ list: [good, null] })],
    ['a list that is not one', there({ list: 'junk' })],
    ['more than a chat can hold', there({ list: many })],
    ['a list that changed and is not given', there({})],
    ['more refused than was sent', there({ list: [good], refused: ['a'] })],
    ['connected, and no version', there({ v: undefined, list: [good] })],
  ]) {
    const r = await sync(say);
    assert.equal(r.code, 502, what);
    assert.equal(r.linked, undefined, what);
    assert.equal(r.list, undefined, what);
  }
});
test('nothing new is nothing new', async () => {
  const r = await sync(there({ v: 2 }));
  assert.deepEqual([r.code, r.linked, r.v, r.list], [200, true, 2, undefined]);
});
test('a disconnect it refuses comes back as refused', async () => {
  home.say = there({ on: false, error: 'Not now.' });
  const r = await tg(F, { act: 'leave', d });
  assert.deepEqual([r.code, r.linked, r.error], [200, true, 'Not now.']);
  home.say = { linked: false };
  assert.deepEqual((await tg(F, { act: 'leave', d })).linked, false);
});
test('a question nobody can read is an error, not a browser that left', async () => {
  for (const s of [S, N, F]) {
    const long = await tg(s, { act: 'sync', d, ops: [], pad: 'x'.repeat(300_000) });
    assert.deepEqual([long.error, long.linked], ['Unknown.', undefined]);
    assert.equal((await tg(s, { act: 'nothing', d })).error, 'Unknown.');
  }
});
test('it is not sent elsewhere, and an answer without end is not read', async () => {
  const here = `http://127.0.0.1:${home.server.address().port}`,
    at = home.asked.length;
  home.say = (res) => res.writeHead(307, { location: `${here}/elsewhere` }).end(); // followed, this would carry the browser's secret to an address of its choosing
  const r = await tg(F, { act: 'sync', d, ops: [], v: 2 });
  assert.deepEqual([r.code, r.linked], [502, undefined]);
  assert.deepEqual(
    home.asked.slice(at).map((q) => q.url),
    ['/api/telegram'],
  );
  home.say = (res) =>
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify(there({ list: [good], pad: 'x'.repeat(300_000) })));
  assert.equal((await sync(home.say)).code, 502);
  assert.equal((await sync(there({ list: [good] }))).code, 200); // and it is heard again afterwards
});
