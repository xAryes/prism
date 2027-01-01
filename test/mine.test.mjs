// One's own wallets: the names kept in the browser, and what is worked out of a position at the prices of now.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.window = Object.assign(new EventTarget(), { localStorage });
const M = await import('../public/mine.js'),
  H = await import('../public/holding.js'),
  { ordersIn, tell } = await import('../server/wallet.mjs');

const A = `0x${'a1'.repeat(20)}`,
  B = `0x${'b2'.repeat(20)}`,
  long = { base: 'ETH', side: 'long', usd: 50_000, px: 2000, e: 1900, liq: 1920, pnl: 2500, a: A },
  short = { base: 'BTC', side: 'short', usd: 10_000, px: 50_000, e: 49_000, liq: 60_000, pnl: -200, a: B },
  near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test('a wallet is added once, by its address or a link to it, and named', () => {
  let heard = 0;
  window.addEventListener('prism:wallets', () => heard++);
  assert.equal(M.addMine(`https://example.org/address/${A.toUpperCase().replace('0X', '0x')}?x=1`), '');
  assert.match(M.addMine(A), /already/);
  assert.match(M.addMine('So11111111111111111111111111111111111111112'), /Hyperliquid/);
  assert.match(M.addMine('0x1234'), /Not a wallet/);
  assert.match(M.addMine(`${B}ff`), /Not a wallet/);
  M.setName(A, '  my   main  wallet that is long ');
  assert.equal(M.nameOf(A), 'my main wallet that');
  assert.equal(M.nameOf(B), '0xb2b2…b2b2');
  M.setName(B, 'a whale'); // one that is only followed
  assert.deepEqual([M.mine(), M.nameOf(B)], [[A], 'a whale']);
  const back = M.dropMine(A);
  assert.deepEqual([M.mine(), M.nameOf(A)], [[], '0xa1a1…a1a1']);
  back();
  assert.deepEqual([M.mine(), M.nameOf(A)], [[A], 'my main wallet that']);
  assert.ok(heard >= 5);
  assert.deepEqual(JSON.parse(store.get('sl:wallets')), [A]);
});
test('ten at most', () => {
  for (let i = 0; i < 9; i++) assert.equal(M.addMine(`0x${String(i).repeat(40)}`), '');
  assert.match(M.addMine(B), /10 wallets/);
});
test('a position follows the price: its profit, its liquidation, its funding', () => {
  const p = H.now(long, { mid: 2100, rate1h: 0.00001 }, 0.05);
  near(p.usd, 52_500);
  near(p.pnl, 5000);
  near(p.off, 1920 / 2100 - 1);
  near(p.days, (1 - 1920 / 2100) / 0.05);
  near(p.fund, -52_500 * 0.00001 * 24); // a long pays a rate above zero
  const s = H.now(short, { mid: 55_000, rate1h: 0.00001 });
  near(s.pnl, -1200);
  assert.ok(s.fund > 0 && s.off > 0 && s.days === null);
  assert.deepEqual([H.now(long, { mid: 1900 }).past, H.now(long, { mid: 1900 }).off], [true, null]);
  const q = H.now(long, null); // its feed is quiet: the figures of the last reading, and no rate
  near(q.pnl, 2500);
  assert.equal(q.fund, null);
});
test('the other DEXs: only those with room and a rate, one market each, in the order of the menus', () => {
  const p = H.now(long, { mid: 2000, rate1h: 0.00002 }),
    rows = [
      { venue: 'hyperliquid', rate1h: 0.00002, oi: 1e9 },
      { venue: 'pacifica', rate1h: -0.00001, oi: 2e6 },
      { venue: 'aster', rate1h: 0.000005, oi: 1e8 },
      { venue: 'aster', rate1h: 0.00009, oi: 1e6 },
      { venue: 'nado', rate1h: -0.001, oi: 4e5 }, // too small
      { venue: 'gmx', rate1h: null, oi: 1e8 },
      { venue: 'jupiter', rate1h: -0.01, oi: 1e8, fee: true }, // a borrowing fee
    ],
    l = H.elsewhere(p, rows, (r) => !r.fee);
  assert.deepEqual(
    l.map((x) => x.venue),
    ['aster', 'pacifica'],
  );
  near(p.fund, -24);
  near(l[0].fund, -6);
  near(l[1].fund, 12);
  assert.equal(H.worth(p, l).venue, 'pacifica');
  assert.equal(H.worth(p, [{ venue: 'aster', fund: -23.5 }]), null);
  assert.equal(H.worth(p, []), null);
  assert.deepEqual([H.pays(-24), H.pays(0.4), H.pays(0)], ['pays $24', 'receives $0.40', 'pays nothing']);
  assert.equal(H.against(-12, -3, 'X'), 'Pays $12 a day in funding here, $3 on X');
  assert.equal(H.against(-12, 3, 'X'), 'Pays $12 a day in funding here, would receive $3 on X');
  assert.equal(H.against(-12, 0, 'X'), 'Pays $12 a day in funding here, nothing on X');
});
test('several accounts are added up, each from its own first day', () => {
  const one = (a, pnl, pos) => ({ a, at: 5, since: pnl[0][0], made: pnl.at(-1)[1], av: 100, n1: pos.length, pnl, pos, orders: { n: 1, list: [{ base: 'ETH', off: a === A ? -0.2 : 0.1 }] } }), // prettier-ignore
    w = H.together([one(A, [[0, 0], [10, 100]], [long]), one(B, [[5, 0], [10, -300]], [short])]); // prettier-ignore
  assert.deepEqual([w.made, w.av, w.n1, w.since], [-200, 200, 2, 0]);
  assert.deepEqual(w.pnl, [[0, 0], [5, 50], [10, -200]]); // prettier-ignore
  assert.deepEqual([w.low, w.high], [[10, -200], [5, 50]]); // prettier-ignore
  assert.deepEqual(w.orders.list.map((x) => x.a), [B, A]); // prettier-ignore
  const T = H.totals([H.now(long, { mid: 2100, rate1h: 0 }), H.now(short, null)], w);
  near(T.made, -200 + 2500);
  near(T.long, 52_500);
  assert.equal(T.near.base, 'ETH');
});
test('the sentence says the liquidation first when it is close', () => {
  const W = { n1: 1, made: 10, av: 10, pos: [long] },
    at = (mid, day, o) => H.say(H.totals([H.now(long, { mid, rate1h: 0.00002 }, day)], W), W, o);
  assert.equal(at(2000, 0.02)[0], 'Your ETH long is 4.0% from its liquidation.');
  assert.match(at(2000, 0.02)[1], /2\.0 times what ETH usually moves in a day\. You are up \$2\.50K on one position\. Funding costs you \$24 a day\./); // prettier-ignore
  assert.equal(at(2000, 0.02, { on: () => 'degen' })[0], 'Your ETH long on degen is 4.0% from its liquidation.');
  assert.equal(at(2000, 0.02, { its: true })[0], 'Its ETH long is 4.0% from its liquidation.');
  assert.match(at(2600, 0.02)[0], /^You are up/);
  assert.match(at(2600, 0.02)[1], /^The nearest liquidation is your ETH long, 26\.2% away\./);
  assert.match(at(1900, 0.02)[0], /went past/);
  assert.match(H.say(H.totals([], { made: 0, av: 0, pos: [] }), { n1: 0, made: 0, av: 0 })[0], /never traded/);
  assert.match(H.say(H.totals([], { made: 5, av: 0, pos: [] }), { n1: 0, made: 5, av: 0 })[0], /Nothing open/);
});
test('an alert on a liquidation stands where the distance is the one asked for, and follows it', () => {
  const p = H.now(long, { mid: 2400 }),
    s = H.now(short, { mid: 50_000 });
  near(Math.abs(p.liq / H.priceAt(p, 0.1) - 1), 0.1);
  near(Math.abs(s.liq / H.priceAt(s, 0.1) - 1), 0.1);
  assert.deepEqual(H.stepsFor(p), [0.1, 0.05, 0.02]); // 20% away
  assert.deepEqual(H.stepsFor(p, [0.2]), [0.2, 0.1, 0.05, 0.02]);
  const kept = { a: { a: A, base: 'ETH', side: 'long', x: 0.1 }, b: { a: A, base: 'SOL', side: 'long', x: 0.1 }, c: { a: B, base: 'BTC', side: 'short', x: 0.1 }, d: { a: A, base: 'ETH', side: 'long', x: 0.05 } }, // prettier-ignore
    l = ['a', 'b', 'c'].map((id) => ({ id, value: 2000, active: true })),
    r = H.retune(kept, A, [long], l);
  assert.deepEqual([r.move.map((x) => x[0]), r.gone, r.lost], [['a'], ['b'], ['d']]);
  near(r.move[0][1], 1920 / 0.9);
});
test('every order is told, stops too, the nearest first', () => {
  const market = (k) => ({ kPEPE: { base: 'PEPE', mult: 1000, mid: 0.01 }, ETH: { base: 'ETH', mult: 1, mid: 2000 } })[k],
    o = ordersIn(
      [
        { coin: 'ETH', side: 'B', limitPx: '1000', sz: '0.01', timestamp: 1 },
        { coin: 'ETH', side: 'A', limitPx: '1700', triggerPx: '1900', isTrigger: true, orderType: 'Stop Market', isPositionTpsl: true, sz: '0.0' },
        { coin: 'kPEPE', side: 'A', limitPx: '0.0102', sz: '100000', reduceOnly: true },
        { coin: '@1', side: 'B', limitPx: '5', sz: '1' },
      ],
      market,
    ); // prettier-ignore
  assert.equal(o.n, 3);
  assert.deepEqual(o.list.map((x) => [x.base, x.kind, x.usd, x.px, x.close]), [['PEPE', 'limit', 1020, 0.0000102, true], ['ETH', 'stop', null, 1900, true], ['ETH', 'limit', 10, 1000, undefined]]); // prettier-ignore
  const w = tell(A, [{ assetPositions: [{ position: { coin: 'kPEPE', szi: '5', entryPx: '0.01' } }] }], [], [], market);
  assert.equal(w.pos[0].k, 'kPEPE');
});

test('a position without a liquidation price is never near it', () => {
  assert.equal(H.close({ off: null, days: null }), false);
  assert.equal(H.close({ off: -0.04, days: 9 }), true);
  assert.equal(H.close({ off: -0.3, days: 2 }), true);
  assert.equal(H.close({ off: -0.3, days: 9 }), false);
  assert.equal(H.close({ off: null, days: null, past: true }), true);
});
