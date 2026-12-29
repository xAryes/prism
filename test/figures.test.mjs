// How figures are written: prices, dollars, percentages, funding rates. The minus is the real one (−), and what rounds to nothing has no sign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { px, usd, pct, rateIn, qty, esc } from '../public/format.js';

test('prices keep five significant digits', () => {
  assert.equal(px(64123.4), '64,123');
  assert.equal(px(1515.26), '1,515.3');
  assert.equal(px(59.4), '59.400');
  assert.equal(px(0.5), '0.5000');
  assert.equal(px(0), '0');
});
test('dollars are shortened', () => {
  assert.equal(usd(1_234_567), '$1.23M');
  assert.equal(usd(45_600), '$45.6K');
  assert.equal(usd(2_500_000_000), '$2.50B');
  assert.equal(usd(-3_000_000), '−$3.00M');
  assert.equal(usd(3_000_000, { sign: true }), '+$3.00M');
  assert.equal(usd(0.2), '<$1');
  assert.equal(usd(999_700), '$1.00M');
  assert.equal(usd(999_999_900), '$1.00B');
  assert.equal(usd(999.7), '$1.00K');
  assert.equal(usd(998_600), '$999K');
});
test('what is not known is "--", never zero', () => {
  for (const f of [px, usd, pct, (v) => rateIn(v, 'h')])
    for (const v of [null, undefined, NaN, Infinity]) assert.equal(f(v), '--');
  assert.equal(qty(null), '--');
});
test('a percentage that rounds to nothing has no sign', () => {
  assert.equal(pct(0.0123), '+1.23%');
  assert.equal(pct(-0.0123), '−1.23%');
  assert.equal(pct(-0.00001), '0.00%');
});
test('one funding rate in three units', () => {
  assert.equal(rateIn(0.0001, 'h'), '+0.0100%');
  assert.equal(rateIn(0.0001, '8h'), '+0.080%');
  assert.equal(rateIn(0.0001, 'yr'), '+87.6%');
});
test('text from outside cannot become markup', () => {
  assert.equal(esc('<img src=x onerror="a&b">'), '&lt;img src=x onerror=&quot;a&amp;b&quot;&gt;');
  assert.equal(esc(null), '');
});
