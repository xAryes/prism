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
    r = H.retune(kept, { a: A, n1: 1, pos: [long] }, l);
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

// ---------- what an outside reader found ----------
const wallet = (a, pos, o) => ({ a, at: 1, n1: pos.length, made: 0, av: 0, pnl: [], pos, ...o }),
  words = await import('../public/alertwords.js');
test('a liquidation is measured from the mark price, and so is its alert', () => {
  const p = H.now(long, { mid: 2000, mark: 1940, rate1h: 0 });
  near(p.off, 1920 / 1940 - 1);
  near(p.px, 2000);
  assert.equal(H.now(long, { mid: 2000, mark: 1919 }).past, true);
  near(H.now({ ...long, mark: 1950 }, null).off, 1920 / 1950 - 1); // its feed is quiet: the mark it was read at
  const a = { metric: 'price', op: 'below', value: 1950, on: 'mark' };
  assert.deepEqual([words.valueOf({ mid: 2000, mark: 1940 }, a), words.valueOf({ mid: 2000 }, a)], [1940, 2000]);
  assert.equal(words.valueOf({ mid: 2000, mark: 1940 }, { metric: 'price' }), 2000);
});
test('no alert goes because a list was cut or a liquidation price is not given', () => {
  const kept = { a: { a: A, base: 'SOL', side: 'long', x: 0.01 } },
    l = [{ id: 'a', value: 100, active: true }],
    some = Array.from({ length: 40 }, (_, i) => ({ base: `C${i}`, side: 'long', liq: 1 })),
    none = { move: [], gone: [], lost: [] };
  assert.deepEqual(H.retune(kept, { a: A, n1: 41, pos: some }, l), none);
  assert.deepEqual(H.retune(kept, { a: A }, l), none);
  assert.deepEqual(H.retune(kept, { a: A, n1: 1, pos: [{ base: 'SOL', side: 'long', liq: null }] }, l), none);
  assert.deepEqual(H.retune(kept, { a: A, n1: 40, pos: some }, l).gone, ['a']); // all of it was read: closed
});
test('a small position close to its liquidation is said, and hides no large one', () => {
  const dust = { base: 'DOGE', side: 'long', usd: 12, px: 1, e: 1, liq: 0.99, pnl: 0, a: A },
    at = (l, mid) => {
      const W = wallet(A, l),
        T = H.totals(l.map((p) => H.now(p, { mid: p.base === 'ETH' ? mid : p.px, rate1h: 0 })), W); // prettier-ignore
      return [T.near.base, ...H.say(T, W)];
    };
  const far = at([long, dust], 2600),
    both = at([long, dust], 2000);
  assert.deepEqual(far.slice(0, 2), ['DOGE', 'Your small DOGE long ($12) is 1.0% from its liquidation.']);
  assert.deepEqual(both.slice(0, 2), ['DOGE', 'Your ETH long is 4.0% from its liquidation.']);
  assert.match(both[2], /Your small DOGE long \(\$12\) is closer, at 1\.0%\./);
  const free = [{ ...long, liq: null }],
    W = wallet(A, free);
  assert.match(H.say(H.totals(free.map((p) => H.now(p, null)), W), W)[1], /gives no liquidation price for what you hold/); // prettier-ignore
});
test('a rate that is not known is not counted as the whole', () => {
  const W = wallet(A, [long, short]),
    T = H.totals([H.now(long, { mid: 2600, rate1h: 0.00002 }), H.now(short, null)], W);
  assert.equal(T.fundN, 1);
  assert.match(H.say(T, W)[1], /Funding costs you \$31 a day on 1 of 2 positions\./);
});
test('a profit that is not known makes no sum', () => {
  assert.equal(H.together([wallet(A, [long], { made: 5 }), wallet(B, [short], { made: null })]).made, null);
  assert.equal(H.together([wallet(A, [], { orders: null })]).orders.some, true);
  assert.equal(H.together([wallet(A, [], { orders: null }), wallet(B, [])]).orders.some, true);
});
test('an account not read for minutes is told in the past', () => {
  const W = wallet(A, [long]),
    T = H.totals([{ ...H.now(long, null), old: true }], W);
  assert.equal(H.say(T, W)[0], 'Your ETH long was 4.0% from its liquidation when it was last read.');
  assert.equal(T.fund, null);
});
test('Bullet keeps 5% of each funding payment', () => {
  const p = H.now(long, { mid: 2000, rate1h: 0.00002 }),
    on = (rate1h) => H.elsewhere(p, [{ venue: 'bullet', rate1h, oi: 1e8 }])[0].fund;
  near(on(0.00001), -12 * 1.05);
  near(on(-0.00001), 12 * 0.95);
});
test('two wallets with one liquidation price have two alerts', () => {
  const [p, q] = [A, B].map((a) => ({ ...long, a, k: 'ETH' })),
    spec = (x) => ({ k: 'hyperliquid:ETH', metric: 'price', op: 'below', value: H.priceAt(x, 0.1), of: H.tagOf(x, 0.1) }); // prettier-ignore
  assert.equal(words.alike(spec(p), spec(q)), false);
  assert.equal(words.alike(spec(p), spec({ ...p })), true);
  assert.equal(words.alike(spec(p), { ...spec(p), of: undefined }), false); // one set by hand at that price
  assert.equal(words.bare(spec(p)).of, spec(p).of); // it goes to the chat and comes back with it
  assert.ok(!JSON.stringify(spec(p)).includes(A.slice(2, 12)));
  const l = [{ id: '1', active: true, ...spec(p) }];
  assert.deepEqual([H.bellOf(l, {}, p, 0.1)?.id, H.bellOf(l, {}, q, 0.1), H.bellOf(l, {}, p, 0.2)], ['1', undefined, undefined]); // prettier-ignore
});
test('an alert turned off, then on again or brought back, shows as on', () => {
  const p = { ...long, k: 'ETH' },
    note = { a: A, base: 'ETH', side: 'long', x: 0.1 };
  // the note of the first one is still there when the second is set
  assert.equal(H.bellOf([{ id: 'new', active: true }], { old: note, new: note }, p, 0.1).id, 'new');
  const l = [{ id: 'back', active: true, of: H.tagOf(p, 0.1), value: 1 }],
    kept = H.adopt(l, {}, wallet(A, [p]), [0.2, 0.1]);
  assert.deepEqual(kept, { back: { a: A, base: 'ETH', k: 'ETH', side: 'long', x: 0.1 } });
  assert.deepEqual(
    H.retune(kept, wallet(A, [p]), l).move.map((x) => x[0]),
    ['back'],
  ); // and follows again
  assert.deepEqual(H.stepsFor({ off: null }, [0.1]), [0.1]); // its liquidation is far now: it can still be taken off
});
test('funding turns when its sign changes, not at zero', () => {
  const rings = (op, l) => {
    const a = { metric: 'funding', op, value: 0 };
    let was;
    return l.map((v) => {
      const r = was != null && !words.met(a, was) && words.met(a, v);
      was = words.lastOf(a, was, v);
      return r ? 1 : 0;
    });
  };
  assert.deepEqual(rings('above', [-1, 0, 1]), [0, 0, 1]);
  assert.deepEqual(rings('below', [1, 0, 0, -1]), [0, 0, 0, 1]);
  assert.deepEqual(rings('above', [0, 1]), [0, 1]);
  assert.deepEqual(rings('above', [1, 0, 1]), [0, 0, 0]); // it never was on the other side
  assert.deepEqual(rings('below', [0, 1, -1]), [0, 0, 1]);
  const a = { metric: 'funding', op: 'above', value: 0.01 }; // any other level: reached is enough
  assert.deepEqual([words.met(a, 0.01), words.lastOf(a, 1, 0)], [true, 0]);
});
test("one's own wallet is in no address of a page and in no link, however it is written", () => {
  assert.equal(M.isMine(A), true);
  for (const a of [A, A.toUpperCase().replace('0X', '0x')]) assert.equal(M.pathTo(a), '/positions');
  assert.equal(M.pathTo(B), `/positions?w=${B}`);
  assert.equal(M.pathTo(''), '/positions');
});
