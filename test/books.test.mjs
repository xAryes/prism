// Order books: folded without losing an order, and what an order really pays.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, roundTrip, roundStep } from '../server/livebook.mjs';
import { merge, fill, within } from '../public/depth.js';

const book = (mid, n, step, size) => ({
  bids: Array.from({ length: n }, (_, i) => [+(mid - step * (i + 0.5)).toFixed(6), size]),
  asks: Array.from({ length: n }, (_, i) => [+(mid + step * (i + 0.5)).toFixed(6), size]),
});

test('a folded book holds every order within 2%', () => {
  const b = book(100, 1000, 0.01, 3);
  for (const side of ['bid', 'ask']) {
    const levels = side === 'bid' ? b.bids : b.asks,
      out = pack(levels, side, 100),
      all = levels.filter(([p]) => Math.abs(p / 100 - 1) <= 0.02).reduce((s, [, q]) => s + q, 0);
    assert.ok(Math.abs(out.reduce((s, [, q]) => s + q, 0) - all) < 1e-6);
    assert.ok(out.length < levels.length / 4, `${out.length} lines`);
    for (let i = 1; i < out.length; i++)
      assert.ok(side === 'bid' ? out[i][0] < out[i - 1][0] : out[i][0] > out[i - 1][0]);
  }
});
test('steps are round', () => {
  assert.equal(roundStep(60_000), 5);
  assert.equal(roundStep(100), 0.01);
});
test('in and out of a market costs the distance twice', () => {
  const b = { bids: [[99, 1000]], asks: [[101, 1000]] };
  assert.ok(Math.abs(roundTrip(b.bids, b.asks, 10_000) - 0.02) < 2e-4);
  assert.equal(roundTrip([[99, 1]], [[101, 1]], 10_000), -1); // too thin for it
  assert.equal(roundTrip([], [[101, 1]]), null);
});
test('books of several DEXs are merged by distance, not by price', () => {
  const m = merge([
    { venue: 'a', book: { bids: [[99.9, 10]], asks: [[100.1, 10]] } },
    { venue: 'b', book: { bids: [[199.9, 10]], asks: [[200.1, 10]] } }, // another price: half the distance
  ]);
  assert.deepEqual(
    m.ask.map((x) => x.venue),
    ['b', 'a'],
  );
  assert.equal(within(m.ask, 6).by.a, undefined);
  const f = fill(m.ask, 2500);
  assert.ok(f.bps > 5 && f.bps < 10, `${f.bps}`);
  assert.deepEqual(fill(m.ask, 1e6), { short: true, have: m.ask.reduce((s, x) => s + x.usd, 0) });
});
test('a book older than 15 seconds is left out', () => {
  const b = { bids: [[99, 1]], asks: [[101, 1]] },
    m = merge([
      { venue: 'old', book: b, at: Date.now() - 20_000 },
      { venue: 'new', book: b, at: Date.now() },
    ]);
  assert.deepEqual([m.venues, m.out], [['new'], ['old']]);
});
