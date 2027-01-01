// Headlines against the price: what the hour after each one did, and the line they stand on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reach, priceAt, followed, priceLine } from '../public/headlines.js';

const HOUR = 3600_000,
  now = 1_800_000_000_000,
  step = 300,
  // a flat day at 100 with a fall of 3% that starts ten hours ago and takes half an hour
  bars = Array.from({ length: 288 }, (_, i) => {
    const time = now / 1000 - (288 - i) * step,
      p = (t) => 100 - 3 * Math.min(1, Math.max(0, (t - (now / 1000 - 10 * 3600)) / 1800)) + (i % 2 ? 0.02 : 0);
    return { time, open: p(time), close: p(time + step) };
  }),
  at = (h) => ({ title: `${h} hours ago`, url: 'https://example.com', at: now - h * HOUR });

test('the line goes back to the first headline, never under six hours nor over four days', () => {
  assert.equal(now - reach([at(0.5)], now).from, 6 * HOUR);
  assert.equal(now - reach([at(200)], now).from, 96 * HOUR);
  assert.equal(reach([at(10)], now).tf, '5m');
  assert.equal(reach([at(30)], now).tf, '15m');
});
test('the hour after a headline is said once it is over, and is far only when the price moved', () => {
  const [young, calm, before] = followed([at(0.5), at(5), at(10)], bars, now);
  assert.equal(young.hour, null);
  assert.equal(calm.big, false);
  assert.ok(Math.abs(calm.hour) < 0.001);
  assert.ok(before.big && before.hour < -0.029 && before.hour > -0.031);
});
test('no price, no figure', () => {
  assert.equal(priceAt(bars, now - 40 * HOUR), null);
  assert.deepEqual(followed([at(3)], null, now)[0].hour, null);
  assert.equal(priceLine(followed([at(3)], []), [], { w: 200, h: 60, from: now - 6 * HOUR, now }), '');
});
test('a dot for each headline that is on the line, and no markup from a title', () => {
  const bad = { ...at(3), title: '<img src=x onerror=1>' },
    svg = priceLine(followed([at(5), bad, at(60)], bars, now), bars, { w: 240, h: 60, from: now - 12 * HOUR, now });
  assert.equal(svg.match(/<circle/g).length, 2);
  assert.ok(!svg.includes('<img'));
});
