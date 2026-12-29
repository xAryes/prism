// A DEX is written in several places (CONTRIBUTING.md lists them). This names the one that was forgotten.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url),
  { EXCHANGES, gmxFee, feeAt } = await import('../server/exchanges/index.mjs'),
  { parse } = await import('../server/exchanges/lists.mjs'),
  { rest } = await import('../server/exchanges/rest.mjs'),
  { adder } = await import('../server/exchanges/tape.mjs'),
  { FEEDS } = await import('../server/exchanges/feeds.mjs'),
  { hasFunding } = await import('../server/exchanges/history.mjs'),
  { SITE } = await import('../server/referrals.mjs'),
  { NAMES } = await import('../server/dexhist.mjs'),
  { LEADS } = await import('../server/store.mjs'),
  page = await import('../public/coins.js'),
  { VENUES } = await import('../public/format.js'),
  { takerFee } = await import('../public/fees.js');
const solana = {};
for (const f of fs.readdirSync(new URL('server/venues', ROOT))) {
  const m = await import(`../server/venues/${f}`);
  if (m.meta) solana[m.meta.id] = m;
}
const outside = Object.keys(EXCHANGES),
  all = [...outside, ...Object.keys(solana)];

test('every DEX has a name, two colours and a picture on the page, and nothing else has', () => {
  assert.deepEqual(VENUES.map(([id]) => id).sort(), [...all].sort());
  for (const [id, name, dark, picture, white, kind] of VENUES) {
    assert.ok(name, id);
    for (const c of [dark, white]) assert.match(c, /^#[0-9a-f]{6}$/, `${id}: the colours of its logo`);
    const size = fs.statSync(new URL(`public/venues/${picture}`, ROOT)).size;
    assert.ok(size > 100 && size < 60_000, `${id}: ${picture} weighs ${size} bytes`);
    assert.equal(kind, outside.includes(id) ? 'dex' : 'solana', id);
  }
});
test('every DEX has its own pages behind the links, and a line for a code', () => {
  const codes = JSON.parse(fs.readFileSync(new URL('referrals.json', ROOT), 'utf8'));
  for (const id of all) {
    assert.match(SITE[id]?.home || '', /^https:\/\//, `${id}: SITE in server/referrals.mjs`);
    assert.match(SITE[id].perp('BTC'), /^https:\/\/.*btc/i, id);
    assert.ok(id in codes || SITE[id].who === 'none', `${id}: referrals.json`);
    if (id in codes) assert.equal(codes[id], '', `${id}: no code goes with the repository`);
  }
});
test('every DEX has its name at DefiLlama, for the year of open interest', () => {
  for (const id of all) assert.ok(NAMES[id]?.length, `${id}: NAMES in server/dexhist.mjs`);
});
test('the server and the page rank the DEXs the same way', () => {
  assert.deepEqual(LEADS, page.LEADS);
  assert.deepEqual([...LEADS].sort(), [...outside].sort());
});
test('a DEX outside Solana: its list, and what it says it covers', () => {
  for (const id of outside) {
    const x = EXCHANGES[id],
      c = x.meta.covers;
    assert.equal(typeof parse[id], 'function', `${id}: parse in server/exchanges/lists.mjs`);
    assert.ok(x.live > 0 && x.idle >= x.live, id);
    assert.ok(x.meta.name && x.meta.design && /^https:/.test(x.meta.url), id);
    if (c.candles) assert.equal(typeof rest[id]?.candles, 'function', `${id}: candles in server/exchanges/rest.mjs`);
    if (c.book) {
      assert.equal(typeof rest[id]?.book, 'function', `${id}: book in server/exchanges/rest.mjs`);
      assert.ok(FEEDS[id], `${id}: its live book in server/exchanges/feeds.mjs`);
    }
    if (c.candles) assert.ok(hasFunding({ venue: id }), `${id}: its past funding in server/exchanges/history.mjs`);
  }
});
test('a DEX of Solana: its reader, and its fee', () => {
  const index = fs.readFileSync(new URL('server/index.mjs', ROOT), 'utf8');
  for (const [id, m] of Object.entries(solana)) {
    const c = m.meta.covers,
      /* candles: 'trades' = drawn from its trades, it publishes none */
      needs = { start: true, candles: c.candles === true, book: c.book, trades: c.flow };
    for (const [f, on] of Object.entries(needs))
      if (on) assert.equal(typeof m[f], 'function', `${id}: ${f} in server/venues/${id}.mjs`);
    assert.equal(typeof takerFee(id, ''), 'number', `${id}: public/fees.js`);
    assert.match(index, new RegExp(`READERS = \\{[^}]*\\b${id}\\b`), `${id}: READERS in server/index.mjs`);
  }
});
test('GMX asks less for gold or SPY while their own market is open', () => {
  const at = (open) => (sym) => gmxFee(sym, () => open);
  assert.deepEqual(['GOLD', 'NATGAS', 'SPCX', 'SPY', 'BTC'].map(at(true)), [0.0002, 0.0004, 0.0006, 0.0002, 0.0006]);
  assert.deepEqual(['GOLD', 'NATGAS', 'SPCX', 'SPY', 'BTC'].map(at(false)), [0.0006, 0.0008, 0.0008, 0.0006, 0.0006]);
  assert.equal(gmxFee('GOLD'), 0.0006); // the calendar is not here: the dearer one
});
test('Tape: the trades of one instant are one order, unless the DEX says that two accounts took them', () => {
  const told = [],
    m = { k: 'x:BTC' },
    { take, flush } = adder((o) => told.push([o.side, o.usd, o.n])),
    fill = (t, side, q, who) => take(m, { t, p: 100, q, side, who }, 0);
  fill(1, 'buy', 1, '0xa');
  fill(1, 'buy', 2, '0xb'); // the same instant, somebody else
  fill(1, 'buy', 3, '0xa');
  fill(1, 'sell', 1, '0xa');
  fill(2, 'buy', 5, '0xa'); // the next instant ends the one before
  assert.deepEqual(told, [['buy', 400, 2]]);
  flush(1000);
  assert.deepEqual(told.slice(1).sort(), [
    ['buy', 200, 1],
    ['buy', 500, 1],
    ['sell', 100, 1],
  ]);
  told.length = 0;
  fill(3, 'buy', 1); // no account is said
  fill(3, 'buy', 2);
  flush(1000);
  assert.deepEqual(told, [['buy', 300, 2]]);
});
test('GMX: funding is the rate of the side that pays, even when a pool holds almost nobody on the other', () => {
  const E30 = 10n ** 30n,
    wei = (x) => String((BigInt(Math.round(x * 1e6)) * E30) / 1_000_000n),
    pool = (long, short, fl, fs) => ({
      name: 'X/USD',
      marketToken: '0xpool' + long,
      indexToken: '0xindex',
      isListed: true,
      openInterestLong: wei(long),
      openInterestShort: wei(short),
      fundingRateLong: wei(fl),
      fundingRateShort: wei(fs),
    }),
    a = (...pools) =>
      parse.gmx({
        info: { markets: pools },
        ticks: [
          { tokenAddress: '0xindex', tokenSymbol: 'X', minPrice: String(10n ** 14n), maxPrice: String(10n ** 14n) },
        ],
        tokens: { tokens: [{ address: '0xindex', decimals: 18 }] },
      })[0],
    year = (x) => x.f1h * 8760;
  assert.ok(Math.abs(year(a(pool(200, 100, 0.1, -0.2))) - 0.1) < 1e-9); // longs pay
  assert.ok(Math.abs(year(a(pool(100, 200, -0.2, 0.1))) + 0.1) < 1e-9); // shorts pay
  assert.ok(Math.abs(year(a(pool(1.14, 3854, -790.04, 0.2348))) + 0.2348) < 1e-9); // one dollar of longs takes what all the shorts pay
});
test('Aster asks less for stocks and commodities, more for the coins of its group B', () => {
  assert.equal(feeAt('aster', 'BTCUSDT', 'BTC'), 0.0004);
  assert.deepEqual([feeAt('aster', 'TSLAUSDT', 'TSLA'), feeAt('aster', 'XAUUSDT', 'GOLD')], [0.000125, 0.000125]);
  assert.equal(feeAt('aster', 'OKBUSDT', 'OKB'), 0.001);
});
test('GMX and GM Trade: both at the rate of a trade that pushes longs and shorts apart', () => {
  assert.equal(feeAt('gmx', 'BTC', 'BTC'), takerFee('gmtrade', 'Crypto'));
});
