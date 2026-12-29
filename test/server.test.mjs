// The server as a browser, a script and somebody with bad intentions see it. It runs offline, on a free port, with a data folder of its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, SOCKET } from './serve.mjs';

let S, ask, port;
before(async () => {
  S = await serve();
  ({ ask, port } = S);
});
after(() => S.stop());

test('every page is the page, and it comes compressed', async () => {
  for (const p of ['/', '/markets', '/coin/SOL', '/funding']) {
    const r = await ask(p);
    assert.equal(r.code, 200, p);
    assert.match(r.text, /<title>[^<]*Prism/);
  }
  assert.equal((await ask('/', { headers: { 'accept-encoding': 'gzip' } })).headers['content-encoding'], 'gzip');
});
test('the files of the page are served, and only once', async () => {
  for (const f of [
    '/app.js',
    '/style.css',
    '/fonts/GeistMono-Variable.woff2',
    '/vendor/lightweight-charts.mjs',
    '/venues/gmtrade.svg',
  ]) {
    const r = await ask(f);
    assert.equal(r.code, 200, f);
    assert.equal((await ask(f, { headers: { 'if-none-match': r.headers.etag } })).code, 304, f);
  }
  assert.equal((await ask('/nothing.js')).code, 404);
});
test('no way out of the page folder', async () => {
  for (const p of [
    '/../package.json',
    '/%2e%2e/package.json',
    '/venues/../../package.json',
    '/venues/..%2f..%2fpackage.json',
    '/..\\package.json',
    '/.cache/links.json',
    '/server/index.mjs',
    '/app.js/x.js',
    `/${'a'.repeat(5000)}.js`,
  ]) {
    const r = await ask(p);
    assert.equal(r.code, 404, p.slice(0, 60));
    assert.doesNotMatch(r.text, /public|Users|home/, 'and it does not say where it is on the disk');
  }
  assert.match((await ask('//package.json')).text, /<title>[^<]*Prism/); // that is the name of a site, and its path is /
});
test('an address nobody knows says so', async () => {
  assert.equal((await ask('/api/nothing')).code, 404);
  assert.equal((await ask('/go/constructor')).code, 404);
  assert.equal((await ask('/go/nobody')).code, 404);
});
test('a link to a DEX opens the market, on its own site', async () => {
  const r = await ask('/go/hyperliquid?sym=BTC');
  assert.equal(r.code, 302);
  assert.equal(r.headers.location, 'https://app.hyperliquid.xyz/trade/BTC');
  assert.match(
    (await ask('/go/hyperliquid?sym=//evil.example/%0d%0aset-cookie:x')).headers.location,
    /^https:\/\/app\.hyperliquid\.xyz\//,
  );
  for (const sym of ['../join/EVIL', '..%2Fjoin%2FEVIL', '/../../join/EVIL', '....//join/EVIL'])
    assert.match(
      (await ask(`/go/hyperliquid?sym=${sym}`)).headers.location,
      /^https:\/\/app\.hyperliquid\.xyz\/trade\/(?!.*\.\.)/,
      sym,
    );
});
test('a market or a timeframe nobody knows is asked to nobody', async () => {
  for (const x of [
    'venue=hyperliquid&sym=NOPE',
    'venue=nobody&sym=BTC',
    'venue=constructor&sym=BTC',
    'venue=hyperliquid&sym=BTC&tf=zz',
    'venue=hyperliquid&sym=BTC&tf=constructor',
    '',
  ])
    assert.equal((await ask(`/api/candles?${x}`)).code, 404, x);
  assert.equal((await ask('/api/book?venue=hyperliquid&sym=../../x')).code, 404);
  assert.equal((await ask('/api/trades?venue=grvt&sym=NOPE')).code, 404);
});
test('odd figures in a question do not hold the server', async () => {
  const t = performance.now(),
    l = await Promise.all([
      ask('/api/hours?group=Stocks&from=0&to=1e20'),
      ask('/api/hours?group=constructor&from=0&to=1'),
      ask('/api/hours?group=FX&from=-1e300&to=NaN'),
      ask('/api/fundheat?h=1e9&base=constructor'),
      ask('/api/volume?base=SOL&tf=constructor&n=-5'),
      ask('/api/ind?k=x&tf=constructor&n=-5'),
      ask('/api/candles?venue=hyperliquid&sym=BTC&limit=-9&end=-1e99'),
    ]);
  for (const r of l) assert.ok(r.code < 500, String(r.code));
  assert.ok(performance.now() - t < 1500);
});
test('there is no chat unless one is opened', async () => {
  assert.equal((await ask('/api/chat', { method: 'POST', body: '{"name":"me","text":"hello"}' })).code, 404);
});
test('the codes and the bot belong to a page open on this machine', async () => {
  const post = (url, headers) => ask(url, { method: 'POST', body: '{}', headers });
  assert.equal((await post('/api/links', { origin: `http://localhost:${port}` })).code, 200);
  assert.equal((await post('/api/links', {})).code, 403); // no page at all
  assert.equal((await post('/api/links', { origin: 'https://evil.example' })).code, 403);
  assert.equal((await post('/api/links', { origin: 'https://evil.example', host: 'evil.example' })).code, 403); // a name that points here
  assert.equal(
    (await post('/api/links', { origin: `http://localhost:${port}`, 'x-forwarded-for': '1.2.3.4' })).code,
    403,
  ); // through a tunnel
  assert.equal((await post('/api/telegram', { origin: 'https://evil.example' })).code, 403);
  assert.equal((await post('/api/links', { origin: 'http://localhost:1234' })).code, 403); // another program's page on this machine
  assert.equal((await post('/api/links', { origin: 'null' })).code, 403);
});
test('the clicks are counted for the owner, and read by nobody else', async () => {
  const total = async () => JSON.parse((await ask('/api/clicks')).text).venues.hyperliquid?.total ?? 0;
  assert.equal((await ask('/api/clicks', { headers: { host: 'evil.example' } })).code, 403); // a name that points here
  assert.equal((await ask('/api/clicks', { headers: { 'x-forwarded-for': '1.2.3.4' } })).code, 403);
  assert.equal((await ask('/api/clicks?token=x', { headers: { host: 'evil.example' } })).code, 403);
  const was = await total();
  await ask('/go/hyperliquid?sym=BTC', { headers: { 'sec-fetch-mode': 'no-cors' } }); // a picture on some page
  assert.equal(await total(), was);
  await ask('/go/hyperliquid?sym=BTC', { headers: { 'sec-fetch-mode': 'navigate' } });
  assert.equal(await total(), was + 1);
});
test('another site cannot make a browser ask', async () => {
  for (const s of ['cross-site', 'same-site'])
    assert.equal((await ask('/api/health', { headers: { 'sec-fetch-site': s } })).code, 403, s);
  for (const s of ['same-origin', 'none'])
    assert.equal((await ask('/api/health', { headers: { 'sec-fetch-site': s } })).code, 200, s);
});
test('another site cannot listen to the stream', async () => {
  const up = (origin) => ask('/api/stream', { headers: { ...SOCKET, origin } });
  assert.equal((await up(`http://localhost:${port}`)).code, 101);
  assert.equal((await up('https://evil.example')).code, 403);
  assert.equal((await up('http://localhost:1234')).code, 403);
});
test('each page has a name of its own that nobody can guess', async () => {
  const l = await Promise.all([1, 2].map(() => ask('/api/stream', { open: true }))),
    ids = l.map((r) => JSON.parse(/^data: (.*)$/m.exec(r.text)[1]).cid);
  l.forEach((r) => r.close());
  assert.match(ids[0], /^[0-9a-f-]{36}$/);
  assert.notEqual(ids[0], ids[1]);
});
// the last one: from there on this server takes nobody for its owner
test('behind a proxy that says nothing of itself, nobody is the owner', async () => {
  const mine = () => ask('/api/links', { method: 'POST', body: '{}', headers: { origin: `http://localhost:${port}` } });
  assert.equal((await mine()).code, 200);
  // nginx as it is installed: it calls the server by its local name, and adds nothing
  await ask('/api/health', { headers: { origin: 'https://prism.example', 'sec-fetch-site': 'same-origin' } });
  assert.equal((await mine()).code, 403);
  assert.equal((await ask('/api/clicks')).code, 403);
  assert.match(S.said.join(''), /TRUST_PROXY=1/);
});
