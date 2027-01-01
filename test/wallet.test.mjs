// One large account, from the exchange's own answers.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { lastTrades, tell, thin, walletOf } = await import('../server/wallet.mjs');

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
    [['allTime', { pnlHistory: [[1, '0'], [2, '-500'], [3, '2100']] }]], // prettier-ignore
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
test('any account can be looked up, eight unknown ones a minute at most', async () => {
  for (const a of ['', 'x', 'So11111111111111111111111111111111111111112', '../..']) assert.equal(walletOf(a), null);
  const asked = Array.from({ length: 9 }, (_, i) => walletOf(`0x${String(i).repeat(40)}`));
  assert.equal(asked.pop(), 'wait');
  for (const a of asked) await assert.rejects(a); // no network in a test
});
