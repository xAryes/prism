// What a group of assets did, and where the odds of a price reach one half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMap } from '../public/map.js';
import { about, evenOdds } from '../public/odds.js';

const assets = (l) => l.map(([base, ch24, v], i) => ({ base, ch24, v, k: `x:${base}`, mid: i + 1 }));

test('a group moves as an index does: a coin that doubles does not count twice', () => {
  const up = assets([
      ['TWICE', 1, 200],
      ['FLAT', 0, 100],
      ['STILL', 0, 100],
    ]),
    down = assets([
      ['HALF', -0.5, 50],
      ['EVEN', 0, 100],
      ['SAME', 0, 100],
    ]),
    all = [...up, ...down],
    r = readMap(
      [
        { g: 'Up', rs: up },
        { g: 'Down', rs: down },
      ],
      all,
      650,
      'ch24',
      'oi',
    );
  // three positions of 100 became 200, 100 and 100
  assert.equal(r.best.g, 'Up');
  assert.ok(Math.abs(r.best.v - 1 / 3) < 1e-9, `${r.best.v}`);
  assert.ok(Math.abs(r.last.v + 1 / 6) < 1e-9, `${r.last.v}`);
});

const price = 48237,
  touch = (o) => ({
    title: 'What price will Bitcoin hit?',
    end: '2027-01-01T05:00:00Z',
    markets: Object.entries(o).map(([at, yes]) => ({ q: `${+at > price ? '↑' : '↓'} ${at}`, yes })),
  });
test('one chance in two is read between the two strikes around it', () => {
  const v = evenOdds(touch({ 42500: 0.04, 45000: 0.2, 47500: 0.72, 50000: 0.47, 52500: 0.1 }), price);
  assert.ok(v.lo > 45000 && v.lo < 47500, `${v.lo}`);
  assert.ok(v.hi > price && v.hi < 50000, `${v.hi}`);
  // whatever the odds, and always nearer to the strike whose odds are nearer to one half
  for (let near = 0.51; near < 0.95; near += 0.04)
    for (let far = 0.06; far < 0.5; far += 0.04) {
      const { lo } = evenOdds(touch({ 45000: far, 47500: near, 50000: 0.47 }), price);
      assert.ok(lo >= 45000 && lo <= 47500, `${near.toFixed(2)} and ${far.toFixed(2)}: ${lo}`);
    }
});
test('a price read between two strikes is never given the name of one that has other odds', () => {
  const ribs = [
    { at: 1500, odds: 0.53 },
    { at: 1400, odds: 0.21 },
  ];
  assert.equal(about(1502.6), '1,500');
  assert.equal(about(1502.6, ribs), '1,503');
  assert.equal(about(1452, ribs), '1,450');
  assert.equal(about(47_620, [{ at: 47_500, odds: 0.6 }]), '47.6K');
  assert.equal(about(1500.2, [{ at: 1500, odds: 0.501 }]), '1,500');
});
test('with every strike likelier than one half, the last one tells', () => {
  const v = evenOdds(touch({ 47500: 0.8, 50000: 0.6 }), price);
  assert.ok(v.lo < 47500 && v.hi > 50000, JSON.stringify(v));
});
