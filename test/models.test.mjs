// The estimates and the calendar.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liqModel, capsOf } from '../server/liqmap.mjs';
import { holidays } from '../server/holidays.mjs';
import { rsi, sma, ema } from '../public/indicators.js';
import { rank, quant } from '../server/usual.mjs';
import { closing } from '../server/homes.mjs';

const candles = Array.from({ length: 200 }, (_, i) => {
  const p = 100 + Math.sin(i / 9) * 2;
  return { time: i * 900, open: p, high: p + 0.4, low: p - 0.4, close: p + 0.1, volume: 1000 + (i % 7) * 100 };
});
test('estimated liquidations: longs below the price, shorts above, no more than the open interest', () => {
  const d = liqModel(candles, { oiTotal: 5e6, caps: [[5e6, 50]] }),
    at = (i) => d.lo + (i + 0.5) * d.step;
  d.now.longs.forEach((v, i) => v && assert.ok(at(i) < d.last + d.step, `a long at ${at(i)}`));
  d.now.shorts.forEach((v, i) => v && assert.ok(at(i) > d.last - d.step, `a short at ${at(i)}`));
  const all = [...d.now.longs, ...d.now.shorts].reduce((s, v) => s + v, 0);
  assert.ok(all > 1e6 && all <= 5e6 + 240, `${all}`);
  assert.equal(liqModel(candles.slice(0, 10), {}), null);
});
test('what is known of the large accounts takes the place of the guess', () => {
  const o = { oiTotal: 5e6, caps: [[5e6, 50]] },
    a = liqModel(candles, o),
    d = liqModel(candles, { ...o, known: { all: 6e6, list: [[95, 2e6, 1, 101]] } }),
    i = Math.floor((95 - d.lo) / d.step),
    sum = (x) => [...x.now.longs, ...x.now.shorts].reduce((s, v) => s + v, 0);
  assert.ok(d.now.longs[i] >= 2e6, 'its real level stands');
  assert.ok(Math.abs(sum(d) - 2e6 - 0.4 * sum(a)) < 400, 'the guess is for the part that is not known: 40%');
  assert.equal(d.top.longs[0].usd, Math.max(...d.top.longs.map((x) => x.usd)));
  const all = liqModel(candles, { ...o, known: { all: 2e7, list: [] } });
  assert.equal(sum(all), 0, 'nothing is guessed when all of it is known');
});
test('positions are no more leveraged than the DEX allows', () => {
  const within = (maxLev, part) => {
    const d = liqModel(candles, { oiTotal: 1e6, caps: capsOf([{ oi: 1e6, maxLev }]) });
    return d.now.longs.filter((v, i) => v && d.lo + (i + 0.5) * d.step > d.last * (1 - part)).length;
  };
  assert.equal(within(5, 0.12), 0); // at 5 times the price has 18% to go
  assert.ok(within(100, 0.12) > 0);
});
test('the days Wall Street is shut, as the NYSE publishes them', () => {
  assert.deepEqual([...holidays(2027).shut.keys()].sort(), [
    '2027-01-01',
    '2027-01-18',
    '2027-02-15',
    '2027-03-26',
    '2027-05-31',
    '2027-06-18',
    '2027-07-05',
    '2027-09-06',
    '2027-11-25',
    '2027-12-24',
  ]);
  assert.ok(holidays(2026).shut.has('2026-04-03') && holidays(2026).shut.has('2026-07-03'));
});
test('RSI 14 on the example everybody uses', () => {
  const xs = [
      44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328,
      45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439,
    ],
    r = rsi(xs);
  assert.equal(r[13], null);
  [70.53, 66.32, 66.55, 69.41, 66.36, 57.97].forEach((v, i) =>
    assert.ok(Math.abs(r[14 + i] - v) < 0.06, `${r[14 + i]} for ${v}`),
  );
});
test('averages start when they have enough', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 3), [null, null, 2, 3]);
  assert.deepEqual(ema([1, 2, 3, 5], 3), [null, null, 2, 3.5]);
});
test('where a figure stands in its month', () => {
  assert.equal(rank([1, 2, 3, 4], 5), 1);
  assert.equal(rank([1, 2, 3, 4], 2), 0.375);
  assert.equal(rank([], 5), null);
  assert.equal(quant([1, 2, 3, 4], 0.5), 2.5);
});
test('the last close of an index is not its price of now', () => {
  const shut = Date.UTC(2026, 11, 24, 18), // New York shuts early on 24 December
    now = Date.UTC(2026, 11, 28, 14, 50),
    q = { last: 7385.71, was: 7430.93, t: now, shut };
  assert.deepEqual(closing({ ...q, open: true }), { t: shut, px: 7430.93 });
  // open for a minute, and no trade of today yet: the price still is that close
  assert.deepEqual(closing({ ...q, open: true, last: 7430.93, was: 7402.1, t: shut }), { t: shut, px: 7430.93 });
  // shut: the last price is the close
  assert.deepEqual(closing({ ...q, open: false, last: 7430.93, was: 7402.1, t: shut }), { t: shut, px: 7430.93 });
  // another city keeps its own hours
  assert.deepEqual(closing({ ...q, open: true, city: 'Seoul', last: 591.2, was: 600.4 }), { t: null, px: 600.4 });
  assert.deepEqual(closing({ ...q, open: false, city: 'Seoul', last: 591.2, was: 600.4, t: 5 }), { t: 5, px: 591.2 });
});
