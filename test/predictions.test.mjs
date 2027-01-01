// The bars of the Predictions share image: a figure over each one, and a short line where it stood yesterday.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extent } from '../public/odds.js';
import { markets, matches, since, stand } from '../public/predict.js';

test('the line of yesterday never crosses the figure of a bar', () => {
  let over = 0;
  for (let len = 0; len <= 40; len += 0.13)
    for (let old = 0; old <= 40; old += 0.13) {
      const was = since(len, old);
      if (was == null) continue;
      const foot = stand(len, old, 7) + 0.8; // the figure takes five cells from there
      assert.ok(
        was <= foot || was - 1 >= foot + 4.5,
        `a bar of ${len.toFixed(2)}, ${old.toFixed(2)} yesterday: line at ${was}, figure from ${foot}`,
      );
      if (was > len && foot > was) over++;
    }
  assert.ok(over > 1000, 'it does stand on the line when the line is just over the bar');
});
test('a change too small to be seen draws no line, and the figure stays on its bar', () => {
  assert.equal(since(10, 12), null);
  assert.equal(stand(10, 12, 7), 10);
  assert.equal(since(10, 13), 13);
  assert.equal(stand(10, 13, 7), 13);
  assert.equal(stand(10, 30, 7), 10, 'a line far above leaves room for the figure under it');
});

const opts = {
  price: (base) => (base === 'BTC' ? { name: 'Bitcoin', px: 100 } : base === 'SOL' ? { name: 'Solana', px: 50 } : null),
  named: () => null,
  group: () => 'Crypto',
};
function event(slug, title, pairs, vol24 = 10) {
  return {
    slug,
    title,
    end: '2027-01-04T05:00:00Z',
    vol24,
    markets: pairs.map(([q, yes], i) => ({ id: slug + i, q, yes, was: 0.25 })),
  };
}
const hit = event(
    'hit',
    'What price will Bitcoin hit?',
    [
      ['↑ 120', 0.2],
      ['↑ 110', 0.5],
      ['↓ 95', 0.5],
      ['↓ 90', 0.01],
    ],
    100,
  ),
  range = event('range', 'Solana price on January 3?', [
    ['40-50', 0.2],
    ['50-60', 0.7],
    ['above 60', 0.1],
  ]),
  close = event('close', 'Bitcoin above ___ on January 3?', [
    ['95', 0.9],
    ['105', 0.2],
  ]),
  january = event('jan', 'Fed Decision in January?', [
    ['No change', 0.25],
    ['25 bps increase', 0.75],
  ]),
  march = event('mar', 'Fed Decision in March?', [
    ['No change', 0.8],
    ['25 bps decrease', 0.2],
  ]),
  board = {
    coins: [
      { base: 'SOL', events: [range] },
      { base: 'BTC', events: [close, hit] },
    ],
    macro: [hit, january, march].map((e) => ({ ...e, group: 'Fed' })),
  };
test('one row per asset ordered by volume, distinct meetings, full ladders and searchable names', () => {
  const { rows, out } = markets(board, opts),
    [btc, sol, jan, mar] = rows;
  assert.deepEqual(
    rows.map((c) => c.key),
    ['p:BTC', 'p:SOL', 'q:jan', 'q:mar'],
  );
  assert.equal(btc.tabs.length, 2);
  assert.equal(btc.t.e.slug, 'hit');
  assert.deepEqual(
    btc.t.rs.map((r) => r.at),
    [120, 110, 95, 90],
  );
  assert.equal(out.get('hit2').row, btc);
  assert.ok(matches(btc, 'coins', 'btc'));
  assert.ok(matches(sol, 'Crypto', 'solana'));
  assert.ok(matches(jan, 'Fed', 'rates january'));
  assert.ok(!matches(mar, 'coins', ''));
  assert.equal(jan.t.best.side, 'hike');
  assert.equal(mar.t.best.side, 'hold');
});
test('touch endpoints and the most likely closing interval share a symmetric percentage scale', () => {
  const {
    rows: [btc, sol],
  } = markets(board, opts);
  assert.ok(Math.abs(btc.band.left + 0.05) < 1e-8);
  assert.ok(Math.abs(btc.band.right - 0.1) < 1e-8);
  assert.equal(sol.band.p, 0.7);
  assert.equal(sol.band.lo, 50);
  assert.equal(sol.band.hi, 60);
  assert.equal(extent([btc, sol]), 20);
  const wide = { band: { width: 1, left: -0.4, right: 0.5 } };
  assert.equal(extent([btc, sol, btc, btc, wide]), 20); // one far beyond the others runs to the edge
  assert.equal(extent([btc, sol, wide]), 50);
  const {
    rows: [ending],
  } = markets(board, opts, { BTC: 'close' });
  assert.equal(ending.t.s.kind, 'end');
  assert.equal(ending.band.p, 0.7);
  assert.equal(ending.band.lo, 95);
  assert.equal(ending.band.hi, 105);
  assert.equal(ending.t.rs[1].flip, true);
  assert.equal(ending.t.rs[1].was, 0.75);
});
test('thin quotes cannot supply a missing side and open ranges have no invented endpoint', () => {
  const thin = structuredClone(hit);
  thin.markets[2].thin = true;
  const open = event('open', 'Solana price?', [
    ['40-50', 0.1],
    ['above 50', 0.9],
  ]);
  const {
    rows: [btc, sol],
  } = markets(
    {
      coins: [
        { base: 'BTC', events: [thin] },
        { base: 'SOL', events: [open] },
      ],
    },
    opts,
  );
  assert.equal(btc.band, null);
  assert.equal(sol.band.hi, null);
  assert.equal(sol.band.width, undefined);
  assert.equal(sol.band.say, 'above 50');
});
test('all answers stay available, including the complement of a binary question', () => {
  const title = 'Will the Fed cut rates?',
    binary = event('cut', title, [[title, 0.1]]);
  const text = event(
    'text',
    'Largest company?',
    Array.from({ length: 9 }, (_, i) => ['Company ' + i, 0.1]),
  );
  const {
    rows: [cut, companies],
  } = markets({ macro: [binary, text] }, opts);
  assert.equal(cut.t.best.tag, 'No');
  assert.equal(cut.t.best.odds, 0.9);
  assert.equal(cut.t.best.was, 0.75);
  assert.equal(companies.t.rs.length, 9);
});
