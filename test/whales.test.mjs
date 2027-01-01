// The accounts somebody follows: what is told of them, and in which words.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const A = `0x${'a'.repeat(40)}`,
  B = `0x${'b'.repeat(40)}`,
  C = `0x${'c'.repeat(40)}`,
  now = Date.now();
fs.writeFileSync(
  path.join(process.env.PRISM_DATA, 'whales.json'),
  JSON.stringify({
    w: [
      [A, 5e6, now, 0, [['BTC', 1000, 45000, 40000, 10]]],
      [B, 9e6, now, 0, [['BTC', -20, 52000, null, 3], ['ETH', 300, 2000, null, 3]]], // prettier-ignore
    ],
    seen: [],
  }),
);
const { xm } = await import('../server/store.mjs'),
  { changes, movesOf, star, starsOf, whales, winners } = await import('../server/whales.mjs'),
  { levels, toldOrder } = await import('../server/whaleorders.mjs'),
  { didOf } = await import('../server/who.mjs'),
  { sayAlert, sayMove, sayMoves, told, walletIn } = await import('../public/alertwords.js'),
  { firstWay, listOf, since, sortRows } = await import('../public/whalelist.js');
for (const [base, mid] of [
  ['BTC', 50000],
  ['ETH', 2100],
])
  xm.set(`hyperliquid:${base}`, {
    k: `hyperliquid:${base}`,
    venue: 'hyperliquid',
    base,
    mult: 1,
    mid,
    mark: mid,
    oi: 1e9,
  });
const held = (n) => ({ at: now - 60_000, p: new Map(n ? [['BTC', [n, 45000, null, 10]]] : []) }),
  move = (a, x, y) => changes(a, held(x), held(y).p, Date.now());

test('the largest bet comes first, with what it makes and how far its liquidation is', () => {
  const [a, b] = whales().who;
  assert.deepEqual([a.a, a.usd, a.pnl, a.n1, a.p.off], [A, 50e6, 5e6, 1, -0.2]);
  assert.deepEqual([b.a, b.n1, b.p.base, b.p.off], [B, 2, 'BTC', null]);
});
test('a change of $100K is told of an account somebody follows, of no other', () => {
  move(B, 0, 4);
  assert.equal(movesOf([B]).length, 0);
  star([B]);
  move(B, 0, 4);
  assert.deepEqual(
    movesOf([B]).map((m) => [m.kind, m.usd]),
    [['opened', 200_000]],
  );
  assert.equal(whales().moves.length, 0); // the list everybody sees keeps the changes of $500K or more
});
test('of a very large position too, where it is a small part', () => {
  move(A, 1000, 1020);
  assert.equal(movesOf([A]).length, 0);
  star([A]);
  move(A, 1000, 1020);
  move(A, 1000, 1001);
  assert.deepEqual(
    movesOf([A]).map((m) => [m.kind, m.usd]),
    [['added', 1e6]],
  );
  assert.equal(whales().moves.length, 0);
});
test('any account can be followed, a small one from a tenth of what it is worth', () => {
  const l = starsOf([C, A]).list;
  assert.deepEqual([l[0].a, l[0].p, l[1].a], [C, null, A]);
  const small = (x, y) => changes(C, { ...held(x), av: 20_000 }, held(y).p, Date.now());
  small(0, 0.03); // $1,500
  assert.equal(movesOf([C]).length, 0);
  small(0, 0.05);
  assert.deepEqual(
    movesOf([C]).map((m) => [m.kind, m.usd]),
    [['opened', 2500]],
  );
});
test('the best of the month: who took a side and won, not the vaults nor the market makers', () => {
  const row = (a, pnl, vlm, accountValue = 1e6) => ({
    ethAddress: a,
    accountValue,
    windowPerformances: [
      ['week', { pnl: '5', roi: '0', vlm: '1' }],
      ['month', { pnl: String(pnl), roi: '0.5', vlm: String(vlm) }],
      ['allTime', { pnl: '-7', roi: '0', vlm: '1' }],
    ],
  });
  assert.deepEqual(
    winners([row(A, 2e6, 1e8), row(B, 9e6, 2e10), row(C, 5e7, 0), row('0xD', 3e6, 1e7), row('0xE', 1e6, 1e7, 900)]),
    [
      ['0xd', { m: 3e6, w: 5, roi: 0.5, all: -7 }],
      [A, { m: 2e6, w: 5, roi: 0.5, all: -7 }],
    ],
  );
});
test('where a whale waits: one order left for hours, or a ladder of them; a market maker waits for nothing', () => {
  const H = 3600_000,
    o = (side, limitPx, sz, ago, more) => ({ coin: 'BTC', side, limitPx, sz, timestamp: now - ago, ...more }),
    one = levels([o('B', 48000, 100, 9 * H), o('A', 52000, 1, 9 * H), o('B', 47000, 100, 9 * H, { isTrigger: true }), { ...o('B', 1, 1e6, H), coin: '@1' }], now); // prettier-ignore
  assert.deepEqual(
    one.map((x) => [x.side, x.px, x.usd, x.n]),
    [['buy', 48000, 4.8e6, 1]],
  );
  const ladder = levels(
    [0, 1, 2, 30].map((i) => o('A', 52000 + i * 100, 10, H, { reduceOnly: true })),
    now,
  );
  assert.deepEqual(
    ladder.map((x) => [x.lo, x.hi, x.n, x.close]),
    [
      [52000, 52200, 3, true],
      [55000, 55000, 1, true],
    ],
  );
  const maker = Array.from({ length: 40 }, (_, i) => o(i % 2 ? 'A' : 'B', i % 2 ? 50100 + i : 49900 - i, 50, i < 2 ? 1000 : 5 * H)); // prettier-ignore
  assert.deepEqual(levels(maker, now), []);
  assert.equal(levels([o('B', 48000, 100, 60_000)], now).length, 0); // a minute old: it may be gone in a minute
  const t = toldOrder(A, one[0]);
  assert.deepEqual([t.base, t.off, t.close], ['BTC', -0.04, undefined]);
  assert.equal(toldOrder(A, { ...one[0], px: 50500 }), null); // the price went past it
});
test('what an order did to the position of its account', () => {
  assert.deepEqual(didOf(0, 10, 100, 10), { kind: 'opened', side: 'long', usd: 1000 });
  assert.deepEqual(didOf(-10, 0, 100, 10), { kind: 'closed', side: 'short', usd: 0 });
  assert.deepEqual(didOf(-10, -30, 100, 20), { kind: 'added', side: 'short', usd: 3000 });
  assert.deepEqual(didOf(30, 10, 100, 20), { kind: 'cut', side: 'long', usd: 1000 });
  assert.deepEqual(didOf(-10, 5, 100, 15), { kind: 'turned', side: 'long', usd: 500 });
});
test('what a whale did, in one sentence', () => {
  const m = { base: 'BTC', side: 'long', usd: 2e6, left: 5e6 };
  assert.equal(sayMove({ ...m, kind: 'opened' }), 'Opened a $2.00M BTC long');
  assert.equal(sayMove({ ...m, kind: 'added' }), 'Added $2.00M to its BTC long, $5.00M now');
  assert.equal(sayMove({ ...m, kind: 'cut' }), 'Cut $2.00M of its BTC long, $5.00M now');
  assert.equal(sayMove({ ...m, kind: 'closed', left: 0, pnl: -3e5 }), 'Closed its $2.00M BTC long, lost $300K');
  assert.equal(sayMove({ ...m, kind: 'turned' }), 'Turned long on BTC, $5.00M now');
  const l = [{ ...m, kind: 'cut', usd: 2e5 }, { ...m, kind: 'opened' }]; // prettier-ignore
  assert.equal(sayMoves(l), 'Opened a $2.00M BTC long · 1 more change');
  const a = { metric: 'whale', k: `wallet:${A}` };
  assert.equal(walletIn(a), A);
  assert.equal(sayAlert(a, ''), 'Whale 0xaaaa…aaaa');
  assert.match(told(a, null, { moves: l, away: true }), /while Prism was closed$/);
});
test('the lists of the page', () => {
  const o = { mark: () => '', on: A, follows: (a) => a === B },
    f = { said: null, wallets: [B] },
    top = listOf('top', whales(), f);
  assert.equal(top.rows.length, 2);
  assert.equal(top.html(o).match(/aria-pressed="true"/g).length, 1);
  assert.match(listOf('mine', whales(), f).html(o), /Reading…/);
  assert.match(listOf('mine', whales(), { ...f, said: starsOf([B]) }).html(o), /Opened \$200K/);
  assert.match(listOf('mine', whales(), { said: null, wallets: [] }).html(o), /Follow a whale/);
  assert.deepEqual([since(0, 1000), since(0, 720_000), since(0, 3 * 3600_000), since(0, 2 * 86_400_000)], ['now', '12 min', '3 h', '2 d']); // prettier-ignore
});
test('a list sorted by one of its columns', () => {
  const l = [{ pnl: 5 }, { pnl: null }, { pnl: -9 }, { pnl: 40 }];
  assert.deepEqual(sortRows(l, 'top', { i: 2, dir: -1 }).map((x) => x.pnl), [40, 5, -9, null]); // prettier-ignore
  assert.deepEqual(sortRows(l, 'top', { i: 2, dir: 1 }).map((x) => x.pnl), [-9, 5, 40, null]); // prettier-ignore
  assert.equal(sortRows(l, 'top', null), l);
  assert.deepEqual([firstWay('top', 2), firstWay('top', 3), firstWay('best', 3), firstWay('waits', 0)], [-1, 1, -1, 1]); // prettier-ignore
});
test('a liquidation is measured from the mark price, not from the middle of the book', () => {
  const m = xm.get('hyperliquid:BTC');
  m.mark = 48_000;
  assert.equal(whales().who[0].p.off, +(40_000 / 48_000 - 1).toFixed(4));
  m.mark = 39_999; // the book is still at 50,000
  assert.deepEqual([whales().who[0].p.past, whales().who[0].p.off], [true, null]);
  m.mark = 50_000;
});
