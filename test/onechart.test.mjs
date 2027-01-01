import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetCandles, combine, recordedOi, sources } from '../server/onechart.mjs';
import { liveBlend, samples } from '../public/blend.js';

const market = (venue, vol24 = 100, mult = 1) => ({ k: venue + ':A', venue, sym: 'A', vol24, mult });
const bar = (time, price, volume, spread = 0.1) => ({
  time,
  open: price,
  high: price + spread,
  low: price - spread,
  close: price,
  volume,
});
const part = (m, ...candles) => [m, { source: m.k, candles }];
const A = market('a'),
  B = market('b'),
  C = market('c');
test('a dollar weight for each field, one coin, no repeated volume from a borrowed or overlapping candle', () => {
  const x = combine(
    [
      part(A, bar(0, 100, 10), bar(0, 100, 10)),
      part(market('b', 100, 1000), bar(0, 100400, 30, 100)),
      [C, { source: A.k, candles: [bar(0, 100, 80)] }],
    ],
    3,
    60,
  );
  assert.equal(x.candles.length, 1);
  const c = x.candles[0];
  assert.equal(c.n, 2);
  assert.equal(c.volume, 40);
  for (const [f, v] of Object.entries({ open: 100.3, close: 100.3, high: 100.4, low: 100.2 }))
    assert.ok(Math.abs(c[f] - v) < 1e-10);
  assert.deepEqual(x.seed, [
    [A.k, 10],
    [B.k, 30],
  ]);
});
test('outlying prices and isolated wicks lose the vote even with most of the volume', () => {
  const x = combine(
    [
      part(A, bar(0, 100, 1), bar(60, 101, 2)),
      part(B, bar(0, 100, 2), bar(60, 101, 3)),
      part(C, bar(0, 145, 10000), bar(60, 101, 9999, 90)),
    ],
    3,
    60,
  );
  assert.deepEqual(
    x.candles.map((c) => [c.n, c.volume]),
    [
      [2, 10003],
      [3, 10004],
    ],
  );
  for (const c of x.candles) assert.ok(c.high < 102 && c.low > 99);
});
test('a stalled feed, a missing interval and a lone long wick never create a price', () => {
  const x = combine(
    [
      part(A, bar(0, 100, 20), bar(60, 100, 20), bar(120, 100, 20), bar(180, 180, 0)),
      part(B, bar(60, 100.4, 5, 50), bar(240, 100.5, 10)),
      [C, null],
    ],
    3,
    60,
  );
  assert.deepEqual(
    x.candles.map((c) => [c.time, c.volume, c.n]),
    [
      [0, 20, 1],
      [60, 5, 1],
      [240, 10, 1],
    ],
  );
  assert.equal(x.candles[1].high, 100.4);
  assert.equal(x.candles[1].low, 100.4);
});
test('cap, coverage stop, native feeds, partial failure and cache including a request in flight', async () => {
  const many = Array.from({ length: 10 }, (_, i) => market(String(i)));
  assert.equal(sources(many, () => true).length, 6);
  assert.deepEqual(
    sources([market('pool', 10000), market('a', 20000), ...many], (v) => v !== 'pool').map((m) => m.venue),
    ['a', '0', '1'],
  );
  let reads = 0;
  const chart = assetCandles(
    () => true,
    async (m) => {
      reads++;
      if (m === B) throw Error('offline');
      return part(m, bar(0, 100, 40))[1];
    },
  );
  const get = () => chart([A, B, C], '1h', 600, 0, () => false);
  const [one, two] = await Promise.all([get(), get()]);
  assert.equal(one, two);
  assert.equal(await get(), one);
  assert.deepEqual(one.keys, [A.k, C.k]);
  assert.equal(one.total, 3);
  assert.equal(reads, 3);
  assert.equal(
    chart([A, B, C], '1h', 600, 3600, () => true),
    undefined,
  );
});
test('live weights reset at the boundary, reject stale and outlying quotes, never add an unrelated or late trade', () => {
  const x = liveBlend(
    [A.k, B.k, C.k],
    [
      [A.k, 1],
      [B.k, 3],
      [C.k, 80],
    ],
    60,
    0,
  );
  const get = (k) => ({ mid: k === A.k ? 100 : k === B.k ? 100.4 : 170 });
  const q = x.read(get, 100, 0);
  assert.ok(Math.abs(q.close - 100.3) < 1e-10);
  assert.equal(q.n, 2);
  assert.equal(q.volume, 84);
  assert.equal(x.read(get, 100, 120001), null);
  for (const [venue, t, usd] of [
    ['c', 60001, 100],
    ['a', 60010, 5],
    ['z', 60000, 8],
    ['b', 59000, 6],
  ])
    x.trade({ venue, sym: 'A', t, usd });
  assert.deepEqual(
    x.read((k) => ({ mid: k === A.k ? 100.2 : 160 }), 100, 120002),
    { time: 60, close: 100.2, volume: 105, n: 1 },
  );
});
test('only recorded hours, no forward fill across fractional bars, no made-up zero or empty pane', () => {
  const x = recordedOi([
    [
      [3600, 10],
      [10800, 9],
    ],
    [[3600, 30]],
    [
      [3600, 4],
      [10800, 7],
    ],
  ]);
  assert.deepEqual(x.pts, [
    [3600, 44],
    [10800, 16],
  ]);
  assert.equal(recordedOi([[], []]), null);
  assert.deepEqual(
    samples(
      [0, 3600, 4500, 7200, 10800].map((time) => ({ time })),
      x.pts,
      900,
    ),
    [null, 44, null, null, 16],
  );
  assert.deepEqual(samples([{ time: 0 }], x.pts, 14400), [16]);
});

test('reopening the same chart keeps the running volume and the right weights across the boundary', () => {
  const x = combine([part(A, bar(0, 100, 5)), part(B, bar(0, 100.1, 7))], 2, 60);
  const live = liveBlend(x.keys, x.seed, 60, 0);
  live.trade({ venue: 'a', sym: 'A', t: 1200, usd: 3 });
  live.remember(x, bar(0, 100.1, 15));
  assert.deepEqual(x.seed, [
    [A.k, 8],
    [B.k, 7],
  ]);
  assert.equal(x.candles.length, 1);
  live.trade({ venue: 'b', sym: 'A', t: 60100, usd: 2 });
  live.remember(x, bar(60, 100.2, 2));
  assert.deepEqual(x.seed, [[B.k, 2]]);
  assert.equal(x.candles.length, 2);
  assert.equal(x.candles[0].volume, 15);
});
