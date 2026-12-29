// The Compare page: which DEX is the best to buy and to sell, and what is left once everything is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineOf } from '../public/matrix.js';

const lead = { venue: 'hyperliquid', base: 'X', ten: 2e-4, oi: 1e7 },
  low = { venue: 'bulk', base: 'X', ten: 2e-4, oi: 1e6, own: -30e-4 },
  high = { venue: 'aster', base: 'X', ten: 4e-4, oi: 1e6, own: 20e-4 },
  h = {
    ref: () => lead,
    gap: (r) => r.own ?? 0,
    level: () => 0,
    far: () => null,
    live: () => true,
    fee: () => 3e-4,
    borrow: () => false,
  },
  line = (rs, more = {}) => lineOf({ base: 'X', px: 100 }, rs, 'px', { ...h, ...more });

test('the best to buy is the furthest under its usual gap, the best to sell the furthest above', () => {
  const x = line([lead, low, high]);
  assert.equal(x.buy, 'bulk');
  assert.equal(x.sell, 'aster');
});
test('what is left has paid for opening and for closing: four fees and both slippages', () => {
  const x = line([lead, low, high]);
  assert.ok(Math.abs(x.end - (50e-4 - 6e-4 - 4 * 3e-4)) < 1e-9);
});
test('a DEX whose usual gap is not known is never advised, nor one that is 2% away', () => {
  assert.equal(line([lead, low, high], { level: (r) => (r === low ? null : 0) }).buy, 'hyperliquid');
  assert.equal(line([lead, low, high], { far: (r) => (r === high ? 0.03 : null) }).sell, 'hyperliquid');
});
