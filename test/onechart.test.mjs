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
test('omit a stalled feed and missing intervals, keep the full range of a lone trade source', () => {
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
  assert.equal(x.candles[1].high, 100.4 + 50);
  assert.equal(x.candles[1].low, 100.4 - 50);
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
    [3600, 14],
    [10800, 16],
  ]);
  assert.equal(recordedOi([[], []]), null);
  assert.deepEqual(
    samples(
      [0, 3600, 4500, 7200, 10800].map((time) => ({ time })),
      x.pts,
      900,
    ),
    [null, 14, null, null, 16],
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

test('NVDA on Nov 12 and 18 keeps the whole high and low when only Hyperliquid traded', () => {
  const days = [
    { time: 12, open: 194.63, high: 205, low: 191.2, close: 192.42, volume: 6886288 },
    { time: 18, open: 186.15, high: 186.69, low: 167, close: 181.52, volume: 25217032 },
  ];
  const r = combine([part(A, ...days), [B, null]], 2, 600);
  assert.deepEqual(
    r.candles,
    days.map((c) => ({ ...c, n: 1 })),
  );
});

test('SOL Jan 19 low is isolated, a second DEX confirms it, and a normal wide day allows over 1%', () => {
  const lows = [123.74, 130.01, 129.857, 130.03, 129.9];
  const low = () =>
    combine(
      lows.map((v, i) => part(market(String(i)), { ...bar(0, 137.8, 100, 0), close: 133.38, low: v })),
      5,
      600,
    ).candles[0].low;
  assert.ok(low() > 129.8);
  lows[1] = 123.8;
  assert.ok(low() < 128);
  lows[0] = 128;
  lows[1] = 130;
  assert.ok(low() < 129.7);
});

test('NVDA Dec 8 and 9 keep both volumes and choose the busier book after a move', () => {
  const r = combine(
    [
      part(
        A,
        bar(7, 183.092, 10),
        { time: 8, open: 183.12, high: 191.23, low: 181.96, close: 189.47, volume: 36390079 },
        { time: 9, open: 189.5, high: 190.19, low: 183.48, close: 184.63, volume: 28770537 },
      ),
      part(
        B,
        { time: 8, open: 181.838, high: 188.018, low: 181.76, close: 186.81, volume: 3868428 },
        { time: 9, open: 185.332, high: 187.85, low: 183.565, close: 184.966, volume: 4550566 },
      ),
    ],
    2,
    600,
  );
  assert.deepEqual(
    r.candles.slice(1).map((c) => [c.close, c.volume]),
    [
      [189.47, 40258507],
      [184.63, 33321103],
    ],
  );
});

test('a 1.5% step after five missing minutes cannot stall the remaining fifty candles', () => {
  const cs = Array.from({ length: 100 }, (_, i) =>
    bar((i + (i >= 50 ? 5 : 0)) * 60, 100 + i * 0.001 + (i >= 50 ? 1.5 : 0), 5),
  );
  const r = combine([part(A, ...cs), [B, null]], 2, 600);
  assert.deepEqual(
    r.candles.map((c) => c.time),
    cs.map((c) => c.time),
  );
});

test('kPEPE keeps quiet minutes with changing dollars and drops only exact copies or no trades', () => {
  const r = combine(
    [part(market('hl', 100, 1000), ...[21, 159, 159, 0, 42].map((v, i) => bar(i * 60, 0.003727, v, 0)))],
    1,
    600,
  );
  assert.deepEqual(
    r.candles.map((c) => [c.time, c.volume]),
    [
      [0, 21],
      [60, 159],
      [240, 42],
    ],
  );
});

test('Lighter and Nado cover the first hundred candles too, including a request for older history', async () => {
  const { pagedCandles } = await import('../server/exchanges/rest.mjs');
  for (const end of [0, 800]) {
    const inputs = [];
    const read = pagedCandles(async (sym, tf, n, o) => {
      inputs.push([n, o.end]);
      const to = o.end || 1000;
      return Array.from({ length: n }, (_, i) => bar(to - n + i, 100 + i * 0.001, 40));
    });
    const cs = await read('BTC', '1h', 600, { end });
    assert.deepEqual(inputs, [
      [500, end],
      [100, (end || 1000) - 500],
    ]);
    const r = combine([part(A, ...cs), part(B, ...cs.map((c) => ({ ...c, volume: 60 })))], 2, 600);
    assert.equal(r.candles.length, 600);
    assert.ok(r.candles.every((c, i) => c.time === (end || 1000) - 600 + i && c.volume === 100));
  }
});

test('a refused source can recover after three seconds even for an older page', async () => {
  let clock = 0,
    reads = 0;
  const chart = assetCandles(
    () => true,
    async (m) => {
      if (++reads === 1) throw Error('refused');
      return part(m, bar(0, 100, 1))[1];
    },
    () => clock,
  );
  const get = () => chart([A, B], '1h', 600, 3600, () => false);
  const incomplete = await get();
  assert.ok(incomplete.partial);
  assert.equal(incomplete.keys.length, 1);
  clock = 2999;
  assert.equal(await get(), incomplete);
  clock = 3001;
  const recovered = await get();
  assert.equal(recovered.keys.length, 2);
  assert.ok(!recovered.partial);
  clock += 60000;
  assert.equal(await get(), recovered);
  assert.equal(reads, 4);
});

test('charge each uncached source once, even on a cold blend, and nothing on cache hits', async () => {
  const charges = [];
  const chart = assetCandles(
    () => true,
    async (m) => part(m, bar(0, 100, 1))[1],
  );
  const get = (rows, cached = () => false) =>
    chart(
      rows,
      '1h',
      600,
      0,
      (n) => {
        charges.push(n);
        return false;
      },
      cached,
    );
  const rows = Array.from({ length: 6 }, (_, i) => market(String(i)));
  const first = await get(rows);
  assert.equal(await get(rows.reverse()), first);
  await get([A, B, C], (m) => m === A);
  await get([A, B], () => true);
  assert.deepEqual(charges, [6, 2]);
});

test('a stale $1K refill preserves the live $4M candle and per-source weights through the next tick', () => {
  const stale = combine([part(A, bar(0, 100, 500, 0.5)), part(B, bar(0, 100, 500, 0.5))], 2, 600);
  const live = liveBlend(stale.keys, stale.seed, 60, 0);
  live.trade({ venue: 'a', sym: 'A', t: 500, usd: 3e6 });
  live.trade({ venue: 'b', sym: 'A', t: 510, usd: 1e6 });
  live.remember(stale, { ...bar(0, 100, 4001000, 0.9), close: 100.2, n: 2 });
  assert.deepEqual(stale.candles[0], {
    time: 0,
    open: 100,
    high: 100.9,
    low: 99.1,
    close: 100.2,
    volume: 4001000,
    n: 2,
  });
  assert.deepEqual(stale.seed, [
    [A.k, 3000500],
    [B.k, 1000500],
  ]);
  const resumed = liveBlend(stale.keys, stale.seed, 60, 0);
  resumed.trade({ venue: 'a', sym: 'A', t: 600, usd: 5 });
  const q = resumed.read((k) => ({ mid: k === A.k ? 100 : 100.4 }), 100.2);
  assert.equal(q.volume, 4001005);
  assert.ok(Math.abs(q.close - 100.1) < 0.0001);
});

test('BTC Dec 27 at 09:00 never compares totals for five and nine DEXs, even with one missing hour later', () => {
  const t = Date.UTC(2026, 11, 27, 9) / 1000;
  const parts = Array.from({ length: 9 }, (_, i) =>
    [-1, 0, 1, 2]
      .filter((h) => !(h === -1 && i >= 5) && !(h === 1 && i === 0))
      .map((h) => [t + h * 3600, i < 5 ? 200 : 23.25]),
  );
  assert.deepEqual(recordedOi(parts).pts, [
    [t, 1093],
    [t + 7200, 1093],
  ]);
  assert.deepEqual(
    recordedOi([
      [
        [0, 4],
        [3600, 4],
      ],
      [[0, 12]],
      [[3600, 15]],
    ]).pts,
    [[3600, 19]],
  );
});

test('an isolated live price needs a second traded bar, and a split after a move uses the busier book', () => {
  const live = liveBlend([A.k, B.k], [], 60, 0);
  const get = (k) => ({ mid: k === A.k ? 101.5 : 105 });
  live.trade({ venue: 'a', sym: 'A', t: 300000, usd: 200 });
  assert.equal(live.read(get, 100, 300000), null);
  assert.equal(live.read(get, 100, 301000), null);
  live.trade({ venue: 'a', sym: 'A', t: 360000, usd: 200 });
  assert.equal(live.read(get, 100, 360000).close, 101.5);
  live.trade({ venue: 'b', sym: 'A', t: 360001, usd: 100 });
  assert.equal(live.read(get, 100, 360001).close, 101.5);
});

test('a DEX that never answers does not hold the chart, and older history waits for everyone', async () => {
  const late = new Promise((ok) => setTimeout(ok, 1500)),
    chart = assetCandles(
      () => true,
      async (m) => {
        if (m === C) await late;
        return part(m, bar(0, 100, 1))[1];
      },
    );
  const t = Date.now(),
    now = await chart([A, B, C], '1h', 600, 0, () => false);
  assert.ok(Date.now() - t < 1400);
  assert.deepEqual(now.keys, [A.k, B.k]);
  assert.ok(now.partial);
  const old = await chart([A, B, C], '1h', 600, 3600, () => false);
  assert.equal(old.keys.length, 3);
  assert.ok(!old.partial);
});
