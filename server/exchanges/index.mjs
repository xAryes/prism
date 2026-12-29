// The DEXs outside Solana next to Solana's own: Hyperliquid, Aster, Lighter, GRVT, edgeX, Variational, Extended, Nado and GMX. Their public lists are read on a
// schedule (often while somebody looks, seldom when nobody does), each contract is matched to its asset (assets.mjs), and the assets worth a row get one
// market for each DEX. Their trades are listened to all the time (tape.mjs); the order book is live only for the markets somebody has open (feeds.mjs).
import fs from 'node:fs';
import { num, getJSON, headAt, askSocket, every, pool, sec, sinceOpening } from '../util.mjs';
import {
  VenueStatus,
  venues,
  markets,
  xm,
  key,
  upsertX,
  midOf,
  setDay,
  setBook,
  addTradeX,
  seedHour,
  seedFromPeers,
  holed,
  leave,
  leadOf,
  atExit,
} from '../store.mjs';
import { classify, learnKind, learnLogo, learnName } from '../taxonomy.mjs';
import { parse } from './lists.mjs';
import { identify } from './assets.mjs';
import { rest, ask, squid, GRVT, XT, NADO, NADO_GO } from './rest.mjs';
import { feedOf, FEEDS } from './feeds.mjs';
import { hl } from './hl.mjs';
import { hlQuotes } from './quotes.mjs';
import { GMX_POOL, TELL_LIQ } from './tape.mjs';
import { inData } from '../config.mjs';
import { openFor } from '../sessions.mjs';

let asked = null; // the hosts a reading asks, noted while it starts
const j = (url) => {
  asked?.add(new URL(url).host);
  return getJSON(url, { prio: 2, timeout: 20_000, patient: true });
};
/** What changes rarely is kept: fn runs again only after `ms`, and the last answer stands when it fails. */
const kept = new Map();
async function slow(k, ms, fn) {
  const h = kept.get(k);
  if (h && Date.now() - h.at < ms) return h.v;
  try {
    const v = await fn();
    kept.set(k, { at: Date.now(), v });
    return v;
  } catch (e) {
    if (h) {
      h.at = Date.now() - ms + 60_000;
      return h.v;
    }
    throw e;
  }
}
/** The same for what a list can do without: null when it does not come, asked again ten minutes later. */
async function maybe(k, ms, fn) {
  const h = kept.get(k);
  if (h?.no) {
    if (Date.now() - h.at < 600_000) return null;
    kept.delete(k);
  }
  try {
    return await slow(k, ms, fn);
  } catch {
    kept.set(k, { at: Date.now(), v: null, no: true });
    return null;
  }
}
/** The highest leverage of each market, from the public table behind Aster's own page on it: its API only says it to whoever has an account. */
const caps = async () => {
  const r = await fetch('https://www.asterdex.com/bapi/futures/v1/public/future/common/brackets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(20_000),
    }),
    l = (await r.json()).data.brackets;
  return new Map(l.map((b) => [b.symbol, Math.max(...b.riskBrackets.map((x) => x.maxOpenPosLeverage))]));
};
const H = 3600_000,
  AS = 'https://fapi.asterdex.com/fapi/v1',
  LT = 'https://mainnet.zklighter.elliot.ai/api/v1',
  EX = 'https://edgex-prod-v2.edgex.exchange/api/v2/public',
  GM = 'https://arbitrum-api.gmxinfra.io';
/** Aster gives open interest for one market at a time (see singles) */
const OI = new Map();
/** GRVT's tickers, every instrument in one answer of its socket: the first message of each */
const grvtTicks = (l) => {
  const got = new Map();
  return askSocket(
    'wss://market-data.grvt.io/ws/full',
    {
      jsonrpc: '2.0',
      method: 'subscribe',
      params: { stream: 'v1.ticker.s', selectors: l.map((s) => `${s}@5000`) },
      id: 1,
    },
    (m) => {
      if (!m.feed) return undefined;
      got.set(m.feed.instrument, m.feed);
      return got.size >= l.length - 2 ? got : undefined;
    },
  );
};

const COVERS = { flow: true, big: true, oi: true, candles: true, book: true }; // big: trades of $10K and more
const dex = (o) => ({ kind: 'dex', rateKind: 'funding', covers: COVERS, ...o });
// live / idle: seconds between two readings of the list while somebody looks, and when nobody does
export const EXCHANGES = {
  hyperliquid: {
    live: 15,
    idle: 60,
    meta: dex({ name: 'Hyperliquid', url: 'https://hyperliquid.xyz', design: 'Order book on its own chain' }),
    poll: async () => {
      const [main, ...more] = await Promise.all([
        hl({ type: 'metaAndAssetCtxs' }),
        ...['xyz', 'io', 'para'].map((d) =>
          slow(`hl${d}`, d === 'xyz' ? 10_000 : 60_000, () => hl({ type: 'metaAndAssetCtxs', dex: d })).catch(
            () => null,
          ),
        ),
      ]);
      return parse.hyperliquid({ main, dexes: { xyz: more[0], io: more[1], para: more[2] } });
    },
  },
  aster: {
    live: 30,
    idle: 300,
    meta: dex({ name: 'Aster', url: 'https://www.asterdex.com', design: 'Order book, BNB Chain and others' }),
    poll: async () => {
      const [info, caps_, hours, prem, tick, quotes] = await Promise.all([
        slow('as', 6 * H, () => j(`${AS}/exchangeInfo`)),
        maybe('asl', 12 * H, caps),
        slow('ash', H / 6, () => j(`${AS}/fundingInfo`)),
        j(`${AS}/premiumIndex`),
        j(`${AS}/ticker/24hr`),
        j(`${AS}/ticker/bookTicker`).catch(() => null),
      ]);
      return parse.aster({ info, caps: caps_, hours, prem, tick, quotes, oi: OI });
    },
  },
  lighter: {
    live: 30,
    idle: 300,
    meta: dex({ name: 'Lighter', url: 'https://lighter.xyz', design: 'Order book, Ethereum zk rollup' }),
    poll: async () => {
      const stats = await askSocket(
          'wss://mainnet.zklighter.elliot.ai/stream',
          { type: 'subscribe', channel: 'market_stats/all' },
          (d) => d.market_stats || undefined,
        ).catch(() => null),
        page = () => j(`${LT}/orderBookDetails`);
      return parse.lighter(
        stats
          ? { stats, ob: await slow('lt', 600_000, page) }
          : { ob: await page(), fund: await slow('ltf', 120_000, () => j(`${LT}/funding-rates`)) },
      );
    },
  },
  grvt: {
    live: 25,
    idle: 300,
    meta: dex({ name: 'GRVT', url: 'https://grvt.io', design: 'Order book, zkSync rollup' }),
    poll: async () => {
      const inst = await slow('gv', 6 * H, () => ask(`${GRVT}/all_instruments`, { is_active: true })),
        l = inst.result.filter((x) => x.kind === 'PERPETUAL').map((x) => x.instrument);
      return parse.grvt({ inst, ticks: await grvtTicks(l) });
    },
  },
  edgex: {
    live: 30,
    idle: 300,
    meta: dex({ name: 'edgeX', url: 'https://www.edgex.exchange', design: 'Order book on its own chain' }),
    poll: async () => {
      const [meta, tick] = await Promise.all([
        slow('ed', 6 * H, () => j(`${EX}/meta/getMetaData`)),
        j(`${EX}/quote/getTicker`),
      ]);
      return parse.edgex({ meta, tick });
    },
  },
  variational: {
    live: 25,
    idle: 300,
    meta: dex({
      name: 'Variational',
      url: 'https://omni.variational.io',
      design: 'Its own market maker answers each order, Arbitrum',
      covers: { ...COVERS, flow: false, big: false, candles: false, book: false },
    }),
    poll: async () =>
      parse.variational({
        stats: await j('https://omni-client-api.prod.ap-northeast-1.variational.io/metadata/v2/stats'),
      }),
  },
  extended: {
    live: 30,
    idle: 300,
    meta: dex({ name: 'Extended', url: 'https://app.extended.exchange', design: 'Order book, Starknet' }),
    poll: async () => parse.extended({ list: await j(`${XT}/info/markets`) }),
  },
  nado: {
    live: 30,
    idle: 300,
    meta: dex({ name: 'Nado', url: 'https://app.nado.xyz', design: 'Order book, Ink' }),
    poll: async () => {
      const [rules, con, tick] = await Promise.all([
          maybe('nd', 6 * H, () => ask(`${NADO_GO}/v1/query`, { type: 'symbols', product_type: 'perp' })),
          j(`${NADO}/v2/contracts`),
          j(`${NADO}/v2/tickers?market=perp`).catch(() => null),
        ]),
        ids = Object.values(con).map((x) => x.product_id);
      const q = await ask(`${NADO_GO}/v1/query`, { type: 'market_prices', product_ids: ids })
        .then((r) => new Map(r.data.market_prices.map((x) => [x.product_id, [x.bid_x18 / 1e18, x.ask_x18 / 1e18]])))
        .catch(() => null);
      return parse.nado({ rules, con, tick, quotes: q });
    },
  },
  gmx: {
    live: 20,
    idle: 300,
    meta: dex({
      name: 'GMX',
      url: 'https://app.gmx.io',
      design: 'Pools at the oracle price, Arbitrum',
      covers: { ...COVERS, book: false },
    }),
    poll: async () => {
      const [tokens, info, ticks, day, vol] = await Promise.all([
        slow('gmt', 6 * H, () => j(`${GM}/tokens`)),
        j(`${GM}/markets/info`),
        j(`${GM}/prices/tickers`),
        slow('gmd', 60_000, () => j(`${GM}/prices/24h`)).catch(() => []),
        maybe(
          'gmv',
          120_000,
          async () =>
            new Map(
              (await squid('{ positionsVolume(where: { period: "1d" }) { market volume } }')).positionsVolume.map(
                (x) => [x.market.toLowerCase(), x.volume],
              ),
            ),
        ),
      ]);
      const sym = new Map(ticks.map((t) => [t.tokenAddress, t.tokenSymbol]));
      for (const m of info.markets)
        if (sym.has(m.indexToken)) GMX_POOL.set(m.marketToken.toLowerCase(), sym.get(m.indexToken));
      return parse.gmx({ tokens, info, ticks, day, vol });
    },
  },
};

// ---------- which contract is which asset, and which assets get a row ----------
const lists = new Map(),
  listedAt = new Map(); // exchange → its last list, and when it came
const WHO = new Map(); // "exchange:SYM" → { base, mult, cls } for the markets that have a row
const IN = new Map(); // assets that have a row → when they last deserved it
const ENTER = { oi: 1e6, vol: 2.5e6 },
  STAY = 0.5; // an asset not on Solana comes in above either figure (these DEXs together) and leaves under half of both
const CLS = { Crypto: 'c', Stocks: 's', Commodities: 'm', FX: 'f' };
/** What Prism already calls a ticker: its kind, and its price on the Solana venues for one coin. */
function known(t) {
  const px = [];
  let group = null;
  for (const m of markets.values())
    if (m.base === t) {
      group = m.group;
      const p = (m.mid ?? m.mark) / (m.mult || 1);
      if (p > 0) px.push(p);
    }
  px.sort((a, b) => a - b);
  if (px.length) return { cls: CLS[group], px: px[px.length >> 1] };
  const c = classify(t);
  return c.cat === 'Other' ? null : { cls: CLS[c.group] };
}
let placedAt = 0;
export function place() {
  placedAt = Date.now();
  const cache = new Map(),
    told = (t) => {
      if (!cache.has(t)) cache.set(t, known(t));
      return cache.get(t);
    };
  const A = identify(lists, told),
    here = new Set([...markets.values()].filter((m) => m.oi > 0).map((m) => m.base)),
    seen = new Set();
  let coins = 0;
  for (const a of A.values()) {
    const oi = a.rows.reduce((s, r) => s + (r.oi || 0), 0),
      vol = a.rows.reduce((s, r) => s + (r.vol || 0), 0);
    if (a.rows.every((r) => !rest[r.venue])) continue; // nobody gives its past: no chart to show
    if (!(
      here.has(a.base) ||
      oi >= ENTER.oi ||
      vol >= ENTER.vol ||
      (IN.has(a.base) && (oi >= ENTER.oi * STAY || vol >= ENTER.vol * STAY))
    )) {
      IN.delete(a.base);
      continue;
    }
    IN.set(a.base, Date.now());
    coins++;
    if (!here.has(a.base)) learnKind(a.base, a.cls, a.rows.map((r) => r.tag).find(Boolean));
    for (const r of a.rows) {
      if (r.oi != null && r.oi < 1000 && !(r.vol > 1000)) continue; // listed there, and nobody trades it
      if (r.name) learnName(a.base, r.name, true);
      const k = key(r.venue, r.sym);
      seen.add(k);
      WHO.set(k, { base: a.base, mult: r.mult, cls: a.cls });
      if (r.venue === 'hyperliquid')
        learnLogo(a.base, `https://app.hyperliquid.xyz/coins/${r.sym.replace(/^k(?=[A-Z])/, '')}.svg`);
    }
  }
  // a contract that is no longer the one shown for its asset leaves the table (not while its exchange has not answered yet)
  for (const [k, m] of xm)
    if (!seen.has(k) && lists.has(m.venue)) {
      xm.delete(k);
      WHO.delete(k);
      leave(k);
    }
  for (const [v, list] of lists) apply(v, list, true);
  LIVE.clear();
  for (const v of ['aster', 'hyperliquid'])
    for (const m of xm.values())
      if (m.venue === v && (v === 'hyperliquid' || (m.vol24 || 0) > 50_000)) LIVE.set(m.base, m);
  return { coins, markets: xm.size };
}
const LIVE = new Map(); // asset → the market whose price comes every three seconds
// what a market order costs at the first tier where the list does not say it (their fee pages, read between 24 and 28 December 2026)
// On Extended and Aster everything but crypto pays another rate, and Aster asks more for the small coins it names as its group B.
// GMX: the rate of a trade that pushes longs and shorts apart, less when it brings them closer
const FEE = { aster: 0.0004, grvt: 0.00045, extended: 0.00035, gmx: 0.0006 },
  FEE_RWA = { extended: 0.00015, aster: 0.000125 },
  ASTER_B = new Set(
    'AEON ASTEROID AVL BAY BASECAT CARDS CATE DELTA FONE MEME MARSCOIN NES O OKB PREDICT PUNDIAI RTX'
      .split(' ')
      .map((c) => c + 'USDT'),
  );
export function feeAt(v, sym, base) {
  if (v === 'gmx') return gmxFee(sym);
  if (v === 'aster' && ASTER_B.has(sym)) return 0.001;
  return FEE_RWA[v] && classify(base).group !== 'Crypto' ? FEE_RWA[v] : FEE[v];
}
// eight markets of GMX: from a quarter of an hour after their own market opens until it closes, then the rest of the time (docs.gmx.io/docs/trading/tradfi-markets, 28 December 2026)
const GMX = {
  us: { SPCX: [0.0006, 0.0008], QQQ: [0.0002, 0.0006], SPY: [0.0002, 0.0006] },
  cme: {
    GOLD: [0.0002, 0.0006],
    SILVER: [0.0002, 0.0006],
    WTIOIL: [0.0002, 0.0006],
    BRENTOIL: [0.0002, 0.0006],
    NATGAS: [0.0004, 0.0008],
  },
};
export function gmxFee(sym, open = openFor) {
  for (const [market, fees] of Object.entries(GMX)) if (fees[sym]) return fees[sym][open(market, 15 * 60_000) ? 0 : 1];
  return FEE.gmx;
}
const fine = (v) => (Number.isFinite(v) ? v : undefined);
/** again: the last list once more, after the assets were matched. Only the rows that were not there take their figures from it: the others have had newer prices since. */
function apply(v, list, again = false) {
  const live = v === 'hyperliquid' ? hlNow : null;
  for (const x of list) {
    const k = key(v, x.sym),
      who = WHO.get(k);
    if (!who) continue;
    if (again && xm.get(k)?.base === who.base && xm.get(k).mult === who.mult) continue;
    const q = live?.has(x.sym),
      bid = x.bid > 0 && x.ask >= x.bid ? x.bid : null,
      open = x.open || (x.last > 0 && x.ch24 != null && x.ch24 > -1 ? x.last / (1 + x.ch24) : undefined);
    const m = upsertX(v, x.sym, who, {
      ...(q ? null : { mid: x.mid ?? midOf(bid, x.ask, x.px, x.last), bid, ask: bid ? x.ask : null }),
      mark: fine(x.px),
      oracle: fine(x.index),
      open24: open,
      vol24: fine(x.vol),
      oi: fine(x.oi),
      long: fine(x.long),
      short: fine(x.short),
      borrow: fine(x.borrow),
      rate1h: fine(x.f1h),
      fh: fine(x.every),
      maxLev: x.lev || undefined,
      id: x.id,
      fee: x.fee ?? feeAt(v, x.sym, who.base),
      rfq: x.rfq,
    });
    if (x.ten != null) {
      if (m.ten !== x.ten) m.dirty = true;
      m.ten = x.ten;
      m.tenAt = Date.now();
      m.tenSaid = true;
    }
    if (again) m.ts = listedAt.get(v);
  }
}
function offer(v, list, status, at) {
  if (!list?.length) throw new Error('empty list');
  lists.set(v, list);
  listedAt.set(v, Date.now());
  status.markets = list.filter((x) => x.oi > 0 || x.vol > 0).length;
  status.ok();
  if (placedAt) {
    apply(v, list);
    gaps(v, list, at);
  }
}
/** What the leading market was worth at that moment, or null when nobody looked at it within two seconds and a half of it. */
function leadAt(L, at) {
  let best = null;
  for (const p of L?.past || []) if (!best || Math.abs(p[0] - at) < Math.abs(best[0] - at)) best = p;
  return best && Math.abs(best[0] - at) < 2500 ? best[1] : null;
}
/** How far each price of a list is from the market whose price is always fresh (Hyperliquid's, or Aster's for what it alone has), set against it at
 *  the moment the list was made (or each quote, where it says so: x.at): it is read every 20 to 30 seconds and can take as long to come, so its prices cannot be compared later. */
function gaps(v, list, at = Date.now()) {
  if (v === 'hyperliquid') return;
  const t = Date.now();
  for (const x of list) {
    const m = xm.get(key(v, x.sym)),
      L = m && LIVE.get(m.base);
    if (!m || L === m) continue;
    const p = leadAt(L, x.at ?? at),
      g = p && m.mid ? m.mid / m.mult / p - 1 : null;
    if (g != null) m.gapAt = t;
    else if (t - (m.gapAt || 0) < 180_000) continue;
    if (m.gap !== g) {
      m.gap = g;
      m.dirty = true;
    }
  }
}

// ---------- readings ----------
let looking = () => 0,
  wakeAt = 0;
const busy = () => looking() > 0,
  timers = new Map(),
  st = {};
export const watched = busy;
async function read(id) {
  const x = EXCHANGES[id];
  clearTimeout(timers.get(id));
  timers.set(id, null);
  try {
    const t0 = performance.now(),
      hosts = (asked = new Set()),
      p = x.poll();
    asked = null;
    const list = await p,
      at = Math.max(...[...hosts].map((h) => headAt.get(h) || 0));
    st[id].rtt(performance.now() - t0);
    if (placedAt) await freshPrices();
    offer(id, list, st[id], at > 0 ? at : Date.now());
    x.bad = 0;
  } catch (e) {
    st[id].fail(e);
    x.bad = (x.bad || 0) + 1;
  }
  // a list that did not come is asked again after ten seconds, then twenty, forty…, never later than its usual pace
  const pace = busy() ? x.live : x.idle,
    wait = x.bad ? Math.min(pace, 5 * 2 ** Math.min(x.bad, 8)) : pace;
  x.at = Date.now();
  if (!timers.get(id))
    timers.set(
      id,
      setTimeout(() => read(id), wait * 1000 * (0.9 + Math.random() * 0.2)),
    );
}
/** Somebody opened a page: every list goes to its busy pace (one that is older than that is read at once). */
export function wake() {
  if (Date.now() - wakeAt < 5000) return;
  wakeAt = Date.now();
  // the leading prices first: every list that follows is set against them
  prices().finally(() => {
    let i = 0;
    for (const [id, x] of Object.entries(EXCHANGES))
      if (x.at && !x.bad && timers.get(id)) {
        clearTimeout(timers.get(id));
        timers.set(
          id,
          setTimeout(() => read(id), Math.max(60 * i++, x.at + x.live * 1000 - Date.now())),
        );
      }
  });
  if (LEAD.length) setTimeout(dayLines, 2500);
}
// Aster's open interest, one market at a time: the busiest thirty every minute while somebody looks, the others every five
async function singles() {
  const list = [...xm.values()].filter((m) => m.venue === 'aster').sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0)),
    t = Date.now();
  const due = list.filter((m, i) => t - (m.oneAt || 0) > (busy() && i < 30 ? 60_000 : 290_000)).slice(0, 60);
  await Promise.all(
    due.map(async (m) => {
      m.oneAt = t;
      try {
        const o = num(
          (await getJSON(`${AS}/openInterest?symbol=${encodeURIComponent(m.sym)}`, { prio: 2 })).openInterest,
        );
        if (o != null) {
          OI.set(m.sym, o);
          if (m.mark && WHO.has(m.k)) upsertX('aster', m.sym, WHO.get(m.k), { oi: o * m.mark });
        }
      } catch {
        m.oneAt = t - 230_000;
      }
    }),
  );
}
// Lighter says how far a price went since some hour of the day before, edgeX over 24 hours and a half, Aster from one trade to another, hours apart at times. What each
// of their markets was worth 24 hours ago comes from candles once (of its mark price where they give them), the busiest first; the prices read here carry on after that.
const DAY = {
  aster: {
    n: 60,
    ask: async (m) =>
      (
        await getJSON(`${AS}/markPriceKlines?symbol=${encodeURIComponent(m.sym)}&interval=5m&limit=356`, { prio: 2 })
      ).map((c) => [c[0] / 1000, num(c[1])]),
  },
  edgex: {
    n: 20,
    ask: async (m) =>
      (
        await getJSON(`${EX}/quote/getKline?contractId=${m.id}&priceType=ORACLE_PRICE&klineType=MINUTE_5&size=356`, {
          prio: 2,
        })
      ).data.dataList.map((c) => [c.klineTime / 1000, num(c.open)]),
  },
  lighter: {
    n: 6,
    ask: async (m, a, e) =>
      (
        await getJSON(
          `${LT}/candles?market_id=${m.id}&resolution=5m&start_timestamp=${a * 1000}&end_timestamp=${e * 1000}&count_back=356`,
          { prio: 2 },
        )
      ).c.map((c) => [c.t / 1000, num(c.o)]),
  },
};
const days = () =>
  Promise.all(
    Object.entries(DAY).map(([v, { n, ask: one }]) => {
      const t = Date.now(),
        due = [...xm.values()]
          .filter((m) => m.venue === v && !m.day && t - (m.dayAt || 0) > 900_000)
          .sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0))
          .slice(0, n);
      return pool(due, 3, async (m) => {
        m.dayAt = Date.now();
        const e = sec();
        setDay(
          m,
          (await one(m, e - 106_200, e)).filter((x) => x[1] > 0),
        );
      });
    }),
  );
// Prices every three seconds while somebody looks: Hyperliquid's best quotes, and Aster's for its own markets.
let priceAt = 0,
  pricing = null,
  hlNow = null,
  busySince = 0; // hlNow: Hyperliquid's quotes while its feed talks
/** What one coin of an asset is worth right now on the market whose price is always fresh, or null. of: an exchange, whose own price then comes through its measured distance from it */
export function leadPrice(base, of) {
  const L = LIVE.get(base),
    p = L && Date.now() - L.ts < 6000 ? L.mid / L.mult : null;
  if (!p || !of || of === L.venue) return p;
  for (const m of xm.values()) if (m.base === base && m.venue === of) return m.gap == null ? null : p * (1 + m.gap);
  return null;
}
/** The same as it was at a moment of the last two minutes: for a list that took long to come. */
export function leadThen(base, of, at) {
  const L = LIVE.get(base),
    p = leadAt(L, at);
  if (!p || !of || of === L.venue) return p;
  for (const m of xm.values()) if (m.base === base && m.venue === of) return m.gap == null ? null : p * (1 + m.gap);
  return null;
}
/** the leading prices again when the last ones are over four seconds old: a list just read is set against prices of its own moment */
export const freshPrices = () =>
  Date.now() - priceAt < 4000
    ? null
    : (pricing ||= prices(true).finally(() => {
        pricing = null;
      }));
async function prices(all = false) {
  busySince = busy() ? busySince || Date.now() : 0;
  const list = [...xm.values()].filter((m) => m.venue === 'hyperliquid');
  hlNow = hlQuotes(busy() ? list.map((m) => m.sym) : null);
  if (!busy() && !all) return;
  priceAt = Date.now();
  const Q = hlNow;
  await Promise.all(
    [
      getJSON(`${AS}/ticker/bookTicker`, { prio: 1, timeout: 6000 }).then((l) => {
        for (const x of l) {
          const k = `aster:${x.symbol}`,
            who = WHO.get(k),
            bid = num(x.bidPrice),
            ask = num(x.askPrice);
          if (who && bid > 0) upsertX('aster', x.symbol, who, { mid: midOf(bid, ask, xm.get(k)?.mark), bid, ask });
        }
      }),
      // a market whose quotes have not moved since the feed opened keeps the price of the list
      ...(Q
        ? [
            Promise.resolve().then(() => {
              for (const m of list) {
                const q = Q.get(m.sym),
                  who = WHO.get(m.k);
                if (who)
                  upsertX(
                    'hyperliquid',
                    m.sym,
                    who,
                    q ? { mid: midOf(q[0], q[1], m.mark), bid: q[0], ask: q[1] } : { mid: m.mid },
                  );
              }
            }),
          ]
        : ['', 'xyz'].map((d) =>
            hl({ type: 'allMids', ...(d ? { dex: d } : {}) }).then((o) => {
              for (const [s, p] of Object.entries(o)) {
                const who = WHO.get(`hyperliquid:${s}`);
                if (who) upsertX('hyperliquid', s, who, { mid: num(p) });
              }
            }),
          )),
    ].map((p) => p.catch(() => {})),
  );
  const t = Date.now();
  for (const m of LIVE.values())
    if (t - m.ts < 3000 && m.mid) {
      (m.past ||= []).push([t, m.mid / m.mult]);
      if (m.past.length > 40) m.past.shift();
    } // two minutes of them, for the lists that take long to come
}

// ---------- a month of hours for each asset ----------
// From the market that leads it: [start of the hour, last price, dollars traded, dollars bought by takers or null]. It is asked once, then carried on from the trades
// heard here, hour after hour; when an hour was missed (the machine slept), the candles are asked again. Kept on disk: a restart asks for nothing twice.
export const HOURS = 24 * 31;
const HOUR_FILE = inData('dex-hours.json'),
  saved = new Map();
try {
  for (const [k, l] of Object.entries(JSON.parse(fs.readFileSync(HOUR_FILE, 'utf8')))) saved.set(k, l);
} catch {
  /* first start */
}
const hoursText = () =>
  JSON.stringify(
    Object.fromEntries(
      [...xm.values(), ...markets.values()].filter((m) => m.hours?.length > 24).map((m) => [m.k, m.hours]),
    ),
  );
export const keptHours = (k) => saved.get(k);
let LEAD = [];
export const leads = () => LEAD;
// The last hour minute by minute comes from the DEX that is the quickest to ask among those that trade the asset well, so the 5-minute and 1-hour changes are right from the start: the others take it from there (seedFromPeers).
const QUICK = ['aster', 'grvt', 'nado', 'extended', 'edgex', 'lighter', 'hyperliquid', 'gmx'];
let lining = null;
const dayLines = () =>
  (lining ||= dayRound()
    .catch((e) => console.error('[day lines]', e.message))
    .finally(() => {
      lining = null;
      seedFromPeers();
    }));
async function dayRound() {
  const by = new Map(),
    t = Date.now() / 1000,
    h = Math.floor(t / 3600) * 3600;
  for (const m of xm.values()) {
    const l = by.get(m.base);
    if (l) l.push(m);
    else by.set(m.base, [m]);
  }
  LEAD = [...by.values()].map(leadOf).filter(Boolean);
  if (busy() || !dayRound.done) {
    const due = [];
    for (const L of LEAD) {
      if (!holed(L, true) || t - (L.hourAt || 0) < 300) continue;
      const l = by.get(L.base),
        top = Math.max(...l.map((m) => m.vol24 || 0)),
        m =
          QUICK.map((v) => l.find((x) => x.venue === v && !x.rfq && (x.vol24 || 0) >= Math.min(top * 0.05, 5e6))).find(
            Boolean,
          ) || L;
      L.hourAt = t;
      if (rest[m.venue]) due.push(m);
    }
    await pool(due, 6, async (m) => {
      const cs = await adapters[m.venue].candles(m.sym, '1m', 62);
      if (cs.length) seedHour(m, cs);
    });
    seedFromPeers();
    dayRound.done = true;
  }
  for (const m of LEAD)
    if (!m.hours && saved.has(m.k)) m.hours = sinceOpening(saved.get(m.k).filter((x) => x[0] > h - HOURS * 3600));
  await pool(
    LEAD.filter((m) => rest[m.venue]).sort((a, b) => (b.oi || 0) - (a.oi || 0)),
    4,
    async (m) => {
      const last = m.hours?.at(-1)?.[0],
        miss = last ? (h - last) / 3600 : HOURS;
      if (miss < 1 && m.hours.length > 1) return;
      if (miss <= 1 && t - h < 120) return; // the hour that has just ended is written by closeHour()
      const n = Math.min(HOURS, Math.ceil(miss) + 2),
        had = new Map((m.hours || []).map((x) => [x[0], x])),
        cs = await adapters[m.venue].candles(m.sym, '1h', n, { prio: 2 });
      if (cs.length < 2 && !m.hours) return;
      for (const c of cs) {
        const o = had.get(c.time);
        had.set(c.time, [c.time, c.close, Math.round(c.volume), c.buy != null ? Math.round(c.buy) : (o?.[3] ?? null)]);
      }
      m.hours = sinceOpening([...had.values()].filter((x) => x[0] > h - HOURS * 3600).sort((a, b) => a[0] - b[0]));
      m.h24 = m.hours.slice(-26).map((c) => [c[0], c[1]]);
      m.dirty = true;
    },
  );
  for (const m of LEAD) if (m.hours?.length && !m.h24.length) m.h24 = m.hours.slice(-26).map((c) => [c[0], c[1]]);
}
/** The hour that has just ended, for the leading markets: its last price, and what was traded and bought in it when every minute was heard. */
function closeHour(heard) {
  const h = Math.floor(sec() / 3600) * 3600,
    from = h - 3600,
    m0 = from / 60;
  for (const m of LEAD) {
    if (!m.hours?.length) continue;
    const l = m.hours.at(-1),
      px = m.mid ?? m.mark;
    if (!heard || !px || !venues.get(m.venue)?.covers.flow || l[0] < from - 3600) continue;
    let b = 0,
      s = 0;
    for (const [mm, x] of m.flow)
      if (mm >= m0 && mm < m0 + 60) {
        b += x.b;
        s += x.s;
      }
    const row = [from, px, Math.round(b + s), Math.round(b)];
    if (l[0] === from) m.hours[m.hours.length - 1] = row;
    else m.hours.push(row);
    m.hours.push([h, px, 0, 0]);
    while (m.hours.length > HOURS) m.hours.shift();
  }
}

// ---------- what the rest of the server uses ----------
const SECS = { '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400, '15m': 900 };
const ex = (v, sym) => ({ id: xm.get(key(v, sym))?.id });
export const adapters = Object.fromEntries(
  Object.entries(EXCHANGES).map(([id, x]) => {
    const r = rest[id];
    x.meta.id = id;
    x.meta.liqs = TELL_LIQ.includes(id) || undefined;
    x.meta.method = `Its public list every ${x.live} seconds while somebody looks${r ? `; ${x.meta.covers.flow ? 'every trade as it happens' : 'its trades'}, ${r.book ? 'order book and candles' : 'and candles'} for the markets open on a page.` : ': prices, quotes, funding, open interest and volume. It has no order book, and publishes neither trades nor candles.'}`;
    if (!r) return [id, { meta: x.meta, book: async () => ({ bids: [], asks: [] }) }];
    let feed;
    return [
      id,
      {
        meta: x.meta,
        candles: async (sym, tf = '1m', limit = 300, o = {}) => {
          const from = r.noTf?.[tf];
          if (from) {
            const step = SECS[tf],
              k = step / SECS[from],
              l = await r.candles(sym, from, Math.min(1900, limit * k + k), o, ex(id, sym)),
              out = new Map();
            for (const c of l) {
              const t = Math.floor(c.time / step) * step,
                b = out.get(t);
              if (!b) out.set(t, { ...c, time: t });
              else {
                b.high = Math.max(b.high, c.high);
                b.low = Math.min(b.low, c.low);
                b.close = c.close;
                b.volume += c.volume;
              }
            }
            return [...out.values()].slice(-limit);
          }
          return (await r.candles(sym, tf, limit, o, ex(id, sym))).slice(-limit);
        },
        book: async (sym) => {
          if (!r.book) return { bids: [], asks: [] };
          const m = xm.get(key(id, sym));
          if (m?.book && Date.now() - m.book.rx < 2500) return m.book;
          const b = await r.book(sym, false, ex(id, sym));
          if (m) {
            setBook(id, sym, b.bids, b.asks, b.t);
            return m.book || b;
          }
          return b;
        },
        trades: async (sym, n = 80) => {
          const m = xm.get(key(id, sym));
          if (n <= 80 && m?.trades.length >= 30 && Date.now() - m.trades.at(-1).rx < 60_000) return m.trades.slice(-80);
          return r.trades
            ? (await r.trades(sym, ex(id, sym), n)).map((t) => ({ ...t, usd: t.p * t.q, venue: id, sym }))
            : [];
        },
        watch:
          FEEDS[id] &&
          ((sym) =>
            xm.get(key(id, sym))?.rfq
              ? () => {}
              : (feed ||= feedOf(id, venues.get(id)))(sym, ex(id, sym), {
                  book: (b, a, t) => setBook(id, sym, b, a, t),
                  trade: (t) => addTradeX(id, sym, t),
                })),
      },
    ];
  }),
);
/** viewers(): how many pages are open right now · awake(): since when this server has run without a break */
export function startExchanges(viewers, awake) {
  looking = viewers;
  let i = 0;
  for (const id of Object.keys(EXCHANGES)) {
    // late: when three of its turns went by without its list, a minute and a half at least while somebody looks
    venues.set(id, (st[id] = new VenueStatus(adapters[id].meta)));
    Object.defineProperty(st[id], 'staleMs', {
      get: () =>
        1000 *
        (busySince && Date.now() - busySince > 60_000
          ? Math.max(90, EXCHANGES[id].live * 3)
          : EXCHANGES[id].idle * 2 + 90),
    });
    setTimeout(() => read(id), 1500 + 350 * i++);
  }
  // the first matching waits for the Solana venues' prices and for every exchange (ten seconds at most), then every five minutes
  const t0 = Date.now(),
    first = setInterval(() => {
      if ((lists.size < Object.keys(EXCHANGES).length || !markets.size) && Date.now() - t0 < 12_000) return;
      clearInterval(first);
      const r = place();
      console.log(`[dexs] ${lists.size} lists, ${r.coins} assets, ${r.markets} markets`);
      {
        let n = 0;
        for (const id of Object.keys(EXCHANGES))
          if (timers.get(id)) {
            clearTimeout(timers.get(id));
            timers.set(
              id,
              setTimeout(() => read(id), 1000 + 350 * n++),
            );
          }
      }
      setTimeout(place, 30_000);
      every(300_000, async () => place());
    }, 500);
  every(3000, prices);
  every(12_000, days);
  // until each market of Aster gave its figure once, sixty every four seconds; then on its schedule
  every(20_000, singles);
  const fill = setInterval(() => {
    const l = [...xm.values()].filter((m) => m.venue === 'aster');
    if (l.length && l.every((m) => m.oneAt)) clearInterval(fill);
    else singles().catch(() => {});
  }, 4000);
  setTimeout(dayLines, 14_000);
  setTimeout(dayLines, 50_000);
  setInterval(dayLines, 10 * 60_000);
  const next = () =>
    setTimeout(
      () => {
        closeHour(Date.now() - awake() > 3_700_000);
        next();
      },
      3600_000 - (Date.now() % 3600_000) + 1500,
    );
  next();
  setInterval(async () => {
    try {
      await fs.promises.writeFile(`${HOUR_FILE}.tmp`, hoursText());
      await fs.promises.rename(`${HOUR_FILE}.tmp`, HOUR_FILE);
    } catch {
      /* in ten minutes */
    }
  }, 600_000);
  atExit.push(() => {
    const s = hoursText();
    if (s.length > 2) fs.writeFileSync(HOUR_FILE, s);
  });
}
