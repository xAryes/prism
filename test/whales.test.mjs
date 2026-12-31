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
  { changes, movesOf, star, starsOf, whales } = await import('../server/whales.mjs'),
  { sayAlert, sayMove, sayMoves, told, walletIn } = await import('../public/alertwords.js'),
  { listOf, since } = await import('../public/whalelist.js');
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
test('an account nobody knows cannot be followed', () => {
  assert.deepEqual(starsOf([C]).list, []);
  assert.equal(starsOf([A, C]).list.length, 1);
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
