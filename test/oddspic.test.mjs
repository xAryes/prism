import test from 'node:test';
import assert from 'node:assert/strict';
import { chanceAt, inSight, lay } from '../public/oddspic.js';
const r = (at, odds) => ({ at, odds });
const touch = [r(56, 0.004), r(54, 0.02), r(52, 0.1), r(50, 0.5), r(48, 0.6), r(46, 0.1), r(44, 0.005)];

test('a level one in a hundred or likelier is drawn, and the nearest of each side whatever it is', () => {
  assert.deepEqual(
    inSight(touch, 49).map((x) => x.at),
    [54, 52, 50, 48, 46],
  );
  assert.equal(inSight([r(80, 0.002), r(20, 0.001), r(90, 0.001)], 50).length, 2);
});
test('the light says what is quoted at a quoted price, and nothing beyond the last one', () => {
  const see = inSight(touch, 49);
  for (const x of see) assert.ok(Math.abs(chanceAt('touch', see, 49, x.at) - x.odds) < 1e-9);
  assert.equal(chanceAt('touch', see, 49, 49), 1);
  assert.ok(Math.abs(chanceAt('touch', see, 49, 51) - 0.3) < 1e-9);
  assert.equal(chanceAt('touch', see, 49, 60), 0);
  assert.equal(chanceAt('range', [{ lo: 40, hi: 50, odds: 0.2 }, { lo: 50, hi: 60, odds: 0.4 }], 49, 45), 0.5); // prettier-ignore
});
test('labels never cover each other and stay in the picture', () => {
  const L = lay({ kind: 'touch', rs: touch, now: 49, past: [[0, 47], [1, 51]] }, 600, 300); // prettier-ignore
  const y = L.labels.map((x) => x.y).sort((a, b) => a - b);
  assert.ok(y[0] >= 12 - 1e-6 && y.at(-1) <= 288 + 1e-6);
  for (let i = 1; i < y.length; i++) assert.ok(y[i] - y[i - 1] >= 29.9);
  assert.equal(L.left, 2);
});
