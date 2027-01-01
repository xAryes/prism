// One large account, from the exchange's own answers.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { lastTrades, partsDue, tell, thin, walletOf, weigh } = await import('../server/wallet.mjs');

const at = (szi, entryPx, liquidationPx, paid) => ({
    position: { coin: 'HYPE', szi, entryPx, liquidationPx, cumFunding: { sinceOpen: paid }, leverage: { value: 5 } },
  }),
  fill = (time, startPosition, sz, side) => ({ coin: 'HYPE', time, startPosition, sz, side, tid: time });

test('a day is said only when the last fill leaves what is held', () => {
  assert.deepEqual(lastTrades([fill(1, '0', '60', 'B'), fill(2, '60', '40', 'B')], { HYPE: 100 }), { HYPE: 2 });
  assert.deepEqual(lastTrades([fill(1, '0', '60', 'B')], { HYPE: 100 }), { HYPE: null });
  assert.deepEqual(lastTrades([fill(3, '-50', '50', 'A')], { HYPE: -100 }), { HYPE: 3 });
});
test('fewer points keep the lowest and the highest', () => {
  const l = Array.from({ length: 5000 }, (_, i) => [i, i === 3333 ? -900 : i === 1234 ? 900 : Math.sin(i)]),
    t = thin(l);
  assert.ok(t.length <= 302);
  assert.ok(t.some((p) => p[1] === -900) && t.some((p) => p[1] === 900));
  assert.deepEqual([t[0], t.at(-1)], [l[0], l.at(-1)]);
  assert.ok(t.every((p, i) => !i || p[0] > t[i - 1][0]));
});
test('its profit, its funding and the way to its liquidation', () => {
  const w = tell(
    '0x082e843a431aef031264dc232693dd710aedca88',
    [{ marginSummary: { accountValue: '2000' }, assetPositions: [at('100', '40', '56', '900')] }],
    [['allTime', { pnlHistory: [[1, '0'], [3, '9999']] }], ['perpAllTime', { pnlHistory: [[1, '0'], [2, '-500'], [3, '2100']] }]], // prettier-ignore
    [fill(9, '0', '100', 'B')],
    () => ({ base: 'HYPE', mult: 1, mid: 70 }),
  );
  assert.equal(w.made, 2100);
  assert.deepEqual([w.low, w.high], [[2, -500], [3, 2100]]); // prettier-ignore
  assert.equal(w.fund, 900);
  assert.deepEqual(
    [w.pos[0].side, w.pos[0].usd, w.pos[0].pnl, w.pos[0].off, w.pos[0].last],
    ['long', 7000, 3000, -0.2, 9],
  );
});
test('the way to a liquidation is from the mark price, and every position is told', () => {
  const on = (k, szi, value, liq, type = 'cross') => ({ position: { coin: k, szi, entryPx: '100', positionValue: value, liquidationPx: liq, leverage: { type, value: 5 } } }), // prettier-ignore
    market = (k) => (k === 'NEW' ? undefined : { base: k, mult: 1, mid: 100, mark: 100 }),
    w = tell('0x', [{ assetPositions: [on('A', '10', '1100', '99'), on('NEW', '-2', '300', null, 'isolated'), ...Array.from({ length: 45 }, (_, i) => on(`C${i}`, '1', '100', i === 44 ? '99' : null))] }], null, null, market); // prettier-ignore
  assert.equal(w.pos[0].mark, 110);
  assert.equal(w.pos[0].off, -0.1); // from the mark the exchange used, not from the 100 of the book
  assert.deepEqual([w.n1, w.pos.length], [47, 47]);
  assert.ok(w.pos.some((p) => p.base === 'C44' && p.off === -0.01)); // the 41st and after, 1% from its liquidation
  const n = w.pos.find((p) => p.base === 'NEW'); // not in the list of Prism
  assert.deepEqual([n.side, n.usd, n.pnl, n.cross], ['short', 300, -100, undefined]);
  assert.equal(w.pos[0].cross, true);
  assert.equal(w.made, null); // not asked yet: not zero
});
test('what is held is asked each time, the rest seldom, and only when there is room', () => {
  const t = 1e9,
    had = (sig, old) => Object.fromEntries(['book', 'orders', 'fills'].map((p) => [p, { at: t - old, sig }]));
  assert.deepEqual([weigh('states'), weigh('orders'), weigh('book'), weigh('fills')], [4, 40, 20, 120]);
  assert.deepEqual(partsDue({}, { t }), ['book', 'orders']);
  assert.deepEqual(partsDue({}, { t, fills: true }), ['book', 'orders', 'fills']);
  assert.deepEqual(partsDue(had('x', 60_000), { t, sig: 'x', fills: true }), []);
  assert.deepEqual(partsDue(had('x', 60_000), { t, sig: 'y', fills: true }), ['book', 'orders']); // it traded
  assert.deepEqual(partsDue(had('x', 10_000), { t, sig: 'y' }), []); // a moment ago: the next time
  assert.deepEqual(partsDue(had('x', 200_000), { t, sig: 'x' }), ['orders']);
  assert.equal(partsDue({}, { t, room: 63 }), null);
  assert.deepEqual(partsDue({}, { t, fills: true, room: 100 }), ['book', 'orders']); // the last trade can wait
  assert.deepEqual(partsDue(had('x', 1e7), { t, room: 30 }), ['book']); // known already: told with the orders of before
  assert.equal(partsDue(had('x', 1e7), { t, room: 3 }), null);
});
test('any account can be looked up, eight new ones a minute at most, those of Prism included', async () => {
  for (const a of ['', 'x', 'So11111111111111111111111111111111111111112', '../..']) assert.equal(walletOf(a), null);
  const asked = Array.from({ length: 9 }, (_, i) => walletOf(`0x${String(i).repeat(40)}`));
  assert.equal(asked.pop(), 'wait');
  for (const a of asked) await assert.rejects(a); // no network in a test
});
test('tabs share an answer, and a question without an answer takes nothing away', async () => {
  const { xm } = await import('../server/store.mjs'),
    a = `0x${'e'.repeat(40)}`,
    real = [globalThis.fetch, Date.now];
  let now = Date.now() + 10 * 60_000,
    down = '',
    asked = [];
  xm.set('hyperliquid:HYPE', { k: 'hyperliquid:HYPE', venue: 'hyperliquid', base: 'HYPE', mult: 1, mid: 70, mark: 70 });
  Date.now = () => now;
  globalThis.fetch = async (_, o) => {
    const q = JSON.parse(o.body);
    asked.push(q.type);
    if (down === q.type) throw new Error('no answer');
    const held = { position: { coin: 'HYPE', szi: '100', entryPx: '40', positionValue: '7000', unrealizedPnl: '3000', liquidationPx: '56', leverage: { value: 5 } } }, // prettier-ignore
      say = {
        clearinghouseState: down === 'empty' ? {} : { marginSummary: { accountValue: '2000' }, assetPositions: q.dex ? [] : [held] }, // prettier-ignore
        portfolio: [['perpAllTime', { pnlHistory: [[1, '0'], [2, '500']] }]], // prettier-ignore
        frontendOpenOrders: [],
      }[q.type];
    return { ok: true, status: 200, json: async () => say };
  };
  try {
    const l = await Promise.all([walletOf(a), walletOf(a), walletOf(a)]);
    assert.equal(asked.length, 5);
    assert.deepEqual([l[2].made, l[2].n1, l[2].orders.n], [500, 1, 0]);
    asked = [];
    now += 60_000;
    await walletOf(a);
    assert.deepEqual(asked, ['clearinghouseState', 'clearinghouseState']); // 4 points
    now += 11 * 60_000;
    down = 'portfolio';
    assert.equal((await walletOf(a)).made, 500); // what was known of it stays
    now += 60_000;
    down = 'empty';
    await assert.rejects(walletOf(a), /no positions/); // not "nothing open": its alerts would go
    down = 'frontendOpenOrders';
    assert.equal((await walletOf(`0x${'f'.repeat(40)}`)).orders, null); // not "none"
  } finally {
    [globalThis.fetch, Date.now] = real;
  }
});
