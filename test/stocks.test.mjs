// Where the bars of the Stocks page stand, on a phone and on a wide screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kinds, seatRows, seatStocks } from '../public/stocks.js';

const ink = (t) => t.length * 7.4, // a little wider than the letters of the page
  NAMES =
    'SAMSUNG PURRDAT MINIMAX SKHYNIX UNITREE GOOGL KIOXIA QCOM CRWD SP500 SNOW NVDA NDX KORU SOXL GPRO ANT MU TSLA AAPL COIN MSTR SPCX'.split(
      ' ',
    ),
  CATS = ['Indices & ETFs', 'Tech', 'Semiconductors', 'Crypto stocks', 'Other stocks', 'Recent IPOs'];
/** the same days each time: moves of up to 5%, open interest of up to $100M */
const day = (seed) => {
  let s = seed;
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return NAMES.map((base) => ({ base, cat: CATS[(next() * 6) | 0], v: next() * 0.1 - 0.05, oi: next() * 1e8 }));
};
/** the pairs of names that touch, on the same side of the line */
const touching = ({ bars }, u = 1) =>
  bars.flatMap((a, i) =>
    bars
      .slice(i + 1)
      .filter((b) => a.down === b.down && Math.abs(a.x - b.x) < (u * (ink(a.r.base) + ink(b.r.base))) / 2)
      .map((b) => `${a.r.base} ${b.r.base}`),
  );

test('no name of a bar touches the next one, whatever the day and the width', () => {
  let bare = 0;
  for (let seed = 1; seed <= 60; seed++)
    for (const W of [328, 358, 448, 600]) {
      const one = [{ name: '', rows: day(seed) }];
      assert.deepEqual(touching(seatStocks(one, W, 230, { step: 44, ink })), [], `day ${seed}, ${W} px`);
      bare += touching(seatStocks(one, W, 230, { step: 44 })).length;
    }
  assert.ok(bare > 0, 'these days do put long names side by side');
  for (let seed = 1; seed <= 60; seed++)
    for (const W of [740, 1100, 1400])
      assert.deepEqual(touching(seatStocks(kinds(day(seed)), W, 300, { ink })), [], `day ${seed}, ${W} px, by kind`);
});
test('the two that moved most on each side are the last to leave, and the bars fill what they have', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rows = day(seed).filter((r) => r.oi >= 1e6),
      by = [...rows].sort((a, b) => b.v - a.v),
      s = seatStocks([{ name: '', rows }], 328, 230, { step: 44, ink }),
      shown = new Set(s.bars.map((b) => b.r.base));
    for (const r of [...by.slice(0, 2), ...by.slice(-2)]) assert.ok(shown.has(r.base), `day ${seed}: ${r.base}`);
    assert.ok(s.W <= 328 && s.bars.length >= 4, `day ${seed}: ${s.bars.length} bars in ${s.W} px`);
  }
});
test('three rows of kinds: names apart, one width, one scale, and no row emptied for it', () => {
  const u = 1.8,
    o = { u, step: 50, cell: 4 },
    all = (S) => S.reduce((n, s) => n + s.bars.length, 0);
  for (let seed = 1; seed <= 60; seed++) {
    const K = kinds(day(seed)),
      L = [K.slice(0, 2), K.slice(2, 4), K.slice(4)].filter((l) => l.length),
      S = seatRows(L, 1392, 513, { ...o, ink: (t) => u * ink(t) }),
      bare = seatRows(L, 1392, 513, o);
    for (const s of S) {
      assert.deepEqual(touching(s, u), [], `day ${seed}`);
      assert.equal(s.sw, S[0].sw, `day ${seed}: one width`);
      assert.equal(s.unit, S[0].unit, `day ${seed}: one scale`);
      assert.ok(s.W <= 1392, `day ${seed}: ${s.W} px`);
    }
    assert.ok(all(S) >= all(bare) * 0.8, `day ${seed}: ${all(S)} bars, ${all(bare)} when names may touch`);
  }
});
