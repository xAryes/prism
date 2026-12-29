// GM Trade (GMX v2 on Solana): pool-backed. Every market read from public sources:
//  - which coin a market is: its on-chain Market account (PDA of the store program) carries the name and index token
//  - open interest, long / short and 24h volume: GM Trade's public indexer (Subsquid)
//  - prices and candles: GM Trade's public candle API
// Several pools can list the same coin (BTC/USD[USDC-USDC], BTC/USD[WBTC-USDC]); they are summed into one row per coin.
import { toBase58, fromBase58, programAddress } from '../address.mjs';
import { rpcCall, every } from '../util.mjs';
import { upsert, seedHistory, markets, key } from '../store.mjs';

export const meta = {
  id: 'gmtrade',
  name: 'GM Trade',
  design: 'Pool (GMX v2)',
  rateKind: 'funding',
  url: 'https://gmtrade.xyz',
  covers: { flow: false, oi: true, candles: true, book: false },
  method:
    "Coins come from each Market account on-chain; OI, long / short and 24h volume from GM Trade's indexer (pools of the same coin summed, a pool takes the other side of each position, so longs and shorts both count); prices from its candle API. Funding is not in a public feed yet.",
};

const PROGRAM = fromBase58('Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo');
const STORE = fromBase58('CTDLvGGXnoxvqLyTpGzdGLg9pD6JexKxKXSV8tqqo8bN');
const SQUID = 'https://gmx-solana-sqd.squids.live/gmx-solana-base:prod/api/graphql';
const CANDLES = 'https://price-candle-mainnet.gmtrade.xyz/graphql';
// GM Trade tickers → the names other venues use
const RENAME = {
  XAU: 'GOLD',
  XAG: 'SILVER',
  XCU: 'COPPER',
  XPT: 'PLATINUM',
  XPD: 'PALLADIUM',
  WTI: 'WTIOIL',
  BZ: 'BRENTOIL',
  EUR: 'EURUSD',
  GBP: 'GBPUSD',
  AUD: 'AUDUSD',
  NZD: 'NZDUSD',
};
const USD = 1e20,
  PX = 1e18;

let status;
const pools = new Map(); // market token → { sym, index }
const bySym = new Map(); // sym → { index, tokens: [] }

async function gql(url, query) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data;
}

/** Decode every market's name and index token once, from the chain. */
async function loadMarkets(ids) {
  const fresh = ids.filter((id) => !pools.has(id));
  if (!fresh.length) return;
  const pdas = fresh.map((m) => toBase58(programAddress(['market', STORE, fromBase58(m)], PROGRAM)));
  for (let i = 0; i < pdas.length; i += 100) {
    const res = await rpcCall('getMultipleAccounts', [pdas.slice(i, i + 100), { encoding: 'base64' }]);
    res.value.forEach((a, j) => {
      if (!a) return;
      const d = Buffer.from(a.data[0], 'base64');
      const id = fresh[i + j];
      if (toBase58(d.subarray(88, 120)) !== id) return; // layout check: market token at 88
      const name = d.toString('latin1').match(/[A-Za-z0-9.]+\/[A-Za-z0-9.]+\[[^\]]*\]/)?.[0];
      if (!name) return;
      const [b, q] = name.split('[')[0].toUpperCase().split('/');
      // BTC/USD → BTC; USD/JPY → USDJPY; anything quoted in another currency keeps both legs
      const raw = q === 'USD' ? b.replace(/^W(PUMP)$/, '$1') : `${b}${q}`;
      const sym = RENAME[raw] || raw,
        index = toBase58(d.subarray(120, 152));
      pools.set(id, { sym, index, name });
      if (!bySym.has(sym)) bySym.set(sym, { index, tokens: [] });
      bySym.get(sym).tokens.push(id);
    });
  }
}

async function pollStats() {
  const d = await gql(
    SQUID,
    '{ marketTotalStats(limit: 500) { id openInterest longOpenInterest shortOpenInterest volume24h } }',
  );
  const rows = d.marketTotalStats;
  await loadMarkets(rows.map((r) => r.id));
  const agg = new Map();
  for (const r of rows) {
    const p = pools.get(r.id);
    if (!p) continue;
    const a = agg.get(p.sym) || { long: 0, short: 0, vol: 0 };
    a.long += Number(BigInt(r.longOpenInterest || 0) / 10n ** 14n) / 1e6;
    a.short += Number(BigInt(r.shortOpenInterest || 0) / 10n ** 14n) / 1e6;
    a.vol += Number(BigInt(r.volume24h || 0) / 10n ** 14n) / 1e6;
    agg.set(p.sym, a);
  }
  for (const [sym, a] of agg) {
    if (a.long + a.short <= 0 && a.vol <= 0 && !markets.has(key('gmtrade', sym))) continue; // one already shown goes to zero with them
    upsert('gmtrade', sym, { oiLong: a.long, oiShort: a.short, oi: a.long + a.short, vol24: a.vol });
  }
  status.markets = agg.size;
  status.ok();
}

async function pollPrices() {
  if (!bySym.size) return;
  const now = Math.floor(Date.now() / 1000);
  const idx = [...new Set([...bySym.values()].map((x) => x.index))];
  const d = await gql(
    CANDLES,
    `{ candlesBatch(indexTokens: ${JSON.stringify(idx)}, resolution: 60, from: ${now - 240}, to: ${now}) { indexToken timestamp close } }`,
  );
  const last = new Map();
  for (const c of d.candlesBatch) {
    const l = last.get(c.indexToken);
    if (!l || c.timestamp > l.timestamp) last.set(c.indexToken, c);
  }
  for (const [sym, x] of bySym) {
    const c = last.get(x.index);
    if (!c) continue;
    if (!markets.has(key('gmtrade', sym))) continue; // only coins with open interest or volume
    const px = Number(c.close) / PX;
    if (px > 0) upsert('gmtrade', sym, { mid: px, mark: px }); // one oracle-priced feed: no separate mark, so no basis
  }
}

/** One hourly batch for every coin seeds the 24h line and change. */
async function seed24() {
  const now = Math.floor(Date.now() / 1000);
  const idx = [...new Set([...bySym.values()].map((x) => x.index))];
  const d = await gql(
    CANDLES,
    `{ candlesBatch(indexTokens: ${JSON.stringify(idx)}, resolution: 3600, from: ${now - 26 * 3600}, to: ${now}) { indexToken timestamp open close } }`,
  );
  const per = new Map();
  for (const c of d.candlesBatch) {
    if (!per.has(c.indexToken)) per.set(c.indexToken, []);
    per.get(c.indexToken).push({ time: c.timestamp, open: Number(c.open) / PX, close: Number(c.close) / PX });
  }
  for (const [sym, x] of bySym) {
    const m = markets.get(key('gmtrade', sym));
    const cs = per.get(x.index);
    if (m && cs?.length)
      seedHistory(
        m,
        null,
        cs.sort((a, b) => a.time - b.time),
      );
  }
}

/** The last hour of one-minute prices for every coin, in batches of 12. */
async function seed1h() {
  const syms = [...bySym.keys()].filter((sym) => markets.has(key('gmtrade', sym)));
  const cs = await batchCandles(syms, 60, Math.floor(Date.now() / 1000) - 66 * 60);
  for (const [sym, list] of cs) {
    const m = markets.get(key('gmtrade', sym));
    if (m) seedHistory(m, list, null);
  }
}

export async function start(s) {
  status = s;
  await pollStats();
  await pollPrices().catch((e) => status.fail(e));
  seed24()
    .then(() => seed1h())
    .catch(() => {});
  every(30_000, pollStats, (e) => status.fail(e));
  every(5000, pollPrices, (e) => status.fail(e));
  setInterval(() => seed24().catch(() => {}), 15 * 60_000);
}

const RES = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
export async function candles(sym, tf = '1m', limit = 300, o = {}) {
  const x = bySym.get(sym);
  if (!x) return [];
  const step = RES[tf] || 60,
    now = o.end ? o.end - 1 : Math.floor(Date.now() / 1000);
  const d = await gql(
    CANDLES,
    `{ candles(indexToken: "${x.index}", resolution: ${step}, from: ${now - step * limit}, to: ${now}) { timestamp open high low close } }`,
  );
  return d.candles
    .map((c) => ({
      time: c.timestamp,
      open: Number(c.open) / PX,
      high: Number(c.high) / PX,
      low: Number(c.low) / PX,
      close: Number(c.close) / PX,
      volume: 0,
    }))
    .sort((a, b) => a.time - b.time);
}

/** Candles for many coins in one call (Sessions page). Returns Map(sym → [{time, open, close}]). */
export async function batchCandles(syms, res, from) {
  const want = syms.filter((s) => bySym.has(s));
  if (!want.length) return new Map();
  const idx = [...new Set(want.map((s) => bySym.get(s).index))];
  const all = [];
  for (let i = 0; i < idx.length; i += 12) {
    // a week of 30-minute candles for 12 coins per request keeps each answer small
    try {
      const d = await gql(
        CANDLES,
        `{ candlesBatch(indexTokens: ${JSON.stringify(idx.slice(i, i + 12))}, resolution: ${res}, from: ${from}, to: ${Math.floor(Date.now() / 1000)}) { indexToken timestamp open close } }`,
      );
      all.push(...d.candlesBatch);
    } catch {
      /* skip this chunk */
    }
  }
  const per = new Map();
  for (const c of all) {
    if (!per.has(c.indexToken)) per.set(c.indexToken, []);
    per.get(c.indexToken).push({ time: c.timestamp, open: Number(c.open) / PX, close: Number(c.close) / PX });
  }
  const out = new Map();
  for (const s of want) {
    const cs = per.get(bySym.get(s).index);
    if (cs?.length)
      out.set(
        s,
        cs.sort((a, b) => a.time - b.time),
      );
  }
  return out;
}
