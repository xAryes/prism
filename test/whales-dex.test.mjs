import './offline.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { gmxPositions, largePositions, lighterPositions } from '../server/whales-dex.mjs';
import { biggest, holdings, nearest, snapshots } from '../public/whaledex.js';
import { listOf } from '../public/whalelist.js';

const a = '0x' + 'a'.repeat(40),
  b = '0xaaaa' + 'b'.repeat(32) + 'aaaa',
  usd = (n) => String(BigInt(n) * 10n ** 30n),
  market = { base: 'BTC', mult: 1, mark: 50_000, id: 1 },
  markets = new Map([
    ['gmx:BTC', market],
    ['lighter:BTC', market],
  ]),
  tokens = [{ symbol: 'BTC', decimals: 8 }],
  pools = new Map([['pool', 'BTC']]),
  row = {
    account: a,
    market: 'POOL',
    isLong: true,
    sizeInUsd: usd(600_000),
    entryPrice: String(49000n * 10n ** 22n),
    unrealizedPnl: usd(12_000),
  },
  short = {
    market_id: 1,
    symbol: 'BTC',
    sign: -1,
    position: '30',
    position_value: '1500000',
    avg_entry_price: '49800',
    unrealized_pnl: '-6000',
    liquidation_price: '51000',
  },
  lighter = (x, l1_address = b, m = markets) => lighterPositions({ l1_address, positions: [x] }, m, 10),
  gmx = (x) => gmxPositions([x], tokens, pools, markets, 20);

test('GMX converts entry with index decimals, USD with 30, and supplies no liquidation price', () => {
  const [p] = gmx(row);
  assert.deepEqual(
    [p.venue, p.a, p.base, p.side, p.usd, p.e, p.pnl, p.liq, p.off, p.at],
    ['gmx', a, 'BTC', 'long', 600_000, 49000, 12000, null, null, 20],
  );
  assert.equal(gmx({ ...row, unrealizedPnl: null })[0].pnl, null);
  assert.equal(gmx({ ...row, market: 'unknown' }).length, 0);
  assert.equal(gmx({ ...row, account: 'not an address' }).length, 0);
  assert.equal(gmx({ ...row, sizeInUsd: usd(99999) }).length, 0);
  assert.equal(gmxPositions([row], [...tokens, { symbol: 'BTC', decimals: 18 }], pools, markets, 20).length, 0);
  assert.equal(
    largePositions([
      { ...p, usd: 200000 },
      { ...p, usd: 300000 },
      { ...p, a: b, usd: 400000 },
    ]).length,
    2,
  );
});

test('Lighter verifies the market, converts contract units, and never substitutes a missing liquidation price', () => {
  const m = new Map([['lighter:BTC', { ...market, mult: 1000, base: 'UNIT' }]]);
  const [p] = lighter(short, b, m);
  assert.deepEqual(
    [p.venue, p.a, p.base, p.side, p.usd, p.e, p.pnl, p.liq, p.at],
    ['lighter', b, 'UNIT', 'short', 1500000, 49.8, -6000, 51, 10],
  );
  assert.ok(Math.abs(p.off - 0.02) < 1e-8);
  assert.equal(lighter({ ...short, market_id: 7 }).length, 0);
  assert.equal(lighter(short, '0x' + '0'.repeat(40)).length, 0);
  assert.equal(lighter({ ...short, position: '0' }).length, 0);
  assert.equal(lighter({ ...short, liquidation_price: '0' })[0].liq, null);
  assert.equal(lighter({ ...short, sign: 1 })[0].past, true);
});

const hl = {
  a,
  n: '0xaaaa…aaaa',
  p: { a, base: 'BTC', side: 'long', usd: 550000, pnl: 100 },
  n1: 1,
  usd: 550000,
  pnl: 100,
};
const d = {
  who: [hl],
  venues: { gmx: { pos: gmx({ ...row, account: a.toUpperCase() }) }, lighter: { pos: lighter(short) } },
};
test('the same address appears once across DEXs, matching abbreviations stay separate, and a filter recomputes the totals', () => {
  const all = biggest(d);
  assert.equal(all.length, 2);
  assert.deepEqual(all[1].dexes, ['hyperliquid', 'gmx']);
  assert.deepEqual([all[1].usd, all[1].pnl, all[1].p.venue, all[1].n1], [1150000, 12100, 'gmx', 2]);
  assert.equal(biggest(d, 'hyperliquid')[0].usd, 550000);
  assert.equal(biggest(d, 'gmx')[0].usd, 600000);
  assert.equal(holdings(d, a).hl, true);
  assert.equal(holdings(d, b).hl, false);
  assert.equal(nearest(d)[0].a, b);
  const near = nearest({ ...d, near: [{ a: b, off: 0.05 }] });
  assert.equal(near.length, 1);
  assert.deepEqual(near[0].dexes, ['lighter', 'hyperliquid']);
  assert.deepEqual(nearest(d, 'gmx'), []);
  assert.equal(biggest({ who: [hl] })[0].a, a);
  assert.deepEqual(nearest({}), []);
});

test('partial answers keep the list usable and the detail shows only the figures the venue gives', () => {
  const opts = { follows: () => false, mark: () => '' };
  const html = listOf('top', d, {}).html(opts);
  assert.equal((html.match(/class="wr-a"/g) || []).length, 2);
  assert.match(html, /alt="GMX"/);
  assert.match(html, /alt="Lighter"/);
  assert.match(listOf('near', d, {}, 'gmx').html(opts), /does not give/);
  assert.match(listOf('top', { who: [hl] }, {}).html(opts), /Hyperliquid/);
  const details = snapshots([{ ...gmx(row)[0], pnl: null, base: '<img>' }], opts.mark, () => 'now');
  assert.match(details, /&lt;img&gt;/);
  assert.match(details, /Profit<b class="">--/);
  assert.doesNotMatch(details, /NaN|Liquidation<b|Funding|history/);
});
