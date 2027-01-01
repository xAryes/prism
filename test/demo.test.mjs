import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { packDemo } from '../tools/pack-demo.mjs';
import { demo } from '../demo/server.mjs';
import { comparison } from '../tools/qa/compare-dex.mjs';

const bytes = fs.readFileSync(new URL('../demo/market.json.br', import.meta.url));
const json = brotliDecompressSync(bytes).toString();
const { events, ticks, answers } = JSON.parse(json);
test('the demo contains only public market events and invented addresses', () => {
  assert.ok(bytes.length < 1800000);
  assert.deepEqual(Object.keys(events).sort(), ['pulse', 'refs', 'rows', 'sparks', 'trades', 'xrows']);
  // Print no data even on failure.
  assert.ok(
    !/https?:|0x(?!dec0)[a-f0-9]{4}|"(?:tg|chatLog|chat|referrals|telegram|clicks|links|followed)":/i.test(json),
  );
  assert.ok(!Object.keys(answers).some((s) => /^(?:chat|link|telegram|click|debug)|[?&]f=/.test(s)));
  for (const o of [...answers.orders.top, ...answers.orders.list])
    if (o.a != null) assert.ok(/^(?:demo-\d+|0xdec0[a-f0-9]{36})$/.test(o.a));
  const who = answers.whales.who;
  for (const w of [who[0], who[1], who.find((w) => w.n1 > 2 && w.n1 < 9 && w.p?.off) ?? who[0]]) {
    assert.ok(/^0xdec0[0-9a-f]{36}$/.test(w.a));
    assert.ok(w.n === '0xdec0…' + w.a.slice(-4));
    assert.ok(answers['wallet?a=' + w.a]?.a === w.a);
  }
  const prices = new Map(events.xrows.rows.map((r) => [r.k, r.mid]));
  assert.ok(ticks.some((t) => Object.values(t?.xrows || {}).some((r) => prices.has(r.k) && prices.get(r.k) !== r.mid)));
});
test('demo replays the real pages, combined chart and public stream, with no writes', async (t) => {
  const server = await demo(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const get = (path, opts) => fetch('http://127.0.0.1:' + server.address().port + path, opts);
  assert.match(await (await get('/coin/SOL')).text(), /Demo: recorded on \d{4}-\d\d-\d\d/);
  const c = await (await get('/api/candles?tf=1h&limit=240&sym=SOL&venue=all')).json();
  assert.ok(c.candles.length > 5 && c.keys.length > 0);
  const missing = await get('/api/candles?tf=1h&venue=all&sym=UNKNOWN');
  assert.deepEqual((await missing.json()).candles, []);
  assert.equal((await get('/api/chat', { method: 'POST' })).status, 405);
  assert.equal((await get('/%2e%2e%2fserver%2findex.mjs')).status, 404);
  const stream = await get('/api/stream');
  for await (const chunk of stream.body.pipeThrough(new TextDecoderStream())) {
    assert.ok(chunk.startsWith('event: hello\ndata: {"cid":"demo"}\n\n'));
    break;
  }
});
test('the comparison keeps raw units beside the three busiest markets', () => {
  const rows = [1, 2, 3, 4].map((n) => ({ sym: String(n), mid: n, f1h: 0, oi: n, vol: n * 2 }));
  const list = {
    data: rows.map((x) => ({
      name: x.sym,
      marketStats: { markPrice: x.mid, fundingRate: 0, openInterest: x.oi * 2, dailyVolume: x.vol * 2 },
    })),
  };
  const out = comparison('extended', { list }, rows);
  assert.equal(out.length, 12);
  assert.deepEqual(out[2], { market: '4', figure: 'open interest', Prism: '4', DEX: '8 (both)' });
  assert.equal(out[11].market, '2');
});

test('a new recording drops private fields and aliases the same address across lists and keys', () => {
  const a = '0x' + 'abcd'.repeat(10);
  const orders = { top: [{ venue: 'lighter', a: 55 }], list: [{ venue: 'lighter', a: 55 }] };
  const data = packDemo({
    answers: { orders, ['wallet?a=' + a]: { a, n: '0xabcd…abcd' } },
    tg: 'private',
    links: 'private',
    chatLog: ['private'],
    followed: ['private'],
  });
  const raw = brotliDecompressSync(data).toString();
  assert.ok(!raw.includes('private') && !raw.includes('abcd'));
  const { answers } = JSON.parse(raw);
  const w = answers['wallet?a=0xdec0' + '1'.padStart(36, '0')];
  assert.ok(w.a.endsWith('0001') && w.n === '0xdec0…0001');
  assert.equal(answers.orders.top[0].a, 'demo-1');
  assert.equal(answers.orders.list[0].a, 'demo-1');
});
