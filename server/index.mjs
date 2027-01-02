// Local server: starts every venue adapter, keeps the aggregate in memory, and serves the terminal.
// GET /            the terminal (public/)
// GET /api/stream  the live stream: Server-Sent Events, or the same texts by a WebSocket (pagesocket.mjs)
// GET /api/candles?venue=&sym=&tf=&limit=   GET /api/book?venue=&sym=   GET /api/trades?venue=&sym=
// GET /api/news?base=SOL   recent headlines about that asset, with its price when each came out · ?all=1   those of the largest assets as one feed
// GET /api/waits?base=   where the large accounts wait to buy and to sell it
// GET /api/wallet?a=0x…   one account of Hyperliquid: its profit since its first day, its positions, what they have cost
import './node.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  onLiqX,
  intoLiqs,
  liqsX,
  venues,
  markets,
  gone,
  xm,
  find,
  VenueStatus,
  row,
  rowX,
  assetsOf,
  sparks,
  flowSeries,
  flowSeriesX,
  flowVisuals,
  takenBy,
  header,
  seedHistory,
  holed,
  dayHoled,
  awakeSince,
  onTrade,
  onTradeX,
  key,
  liqs,
  headHist,
  headHistX,
  headOf,
  seedFromPeers,
  venueStats,
  bookAt,
  dropBook,
  measureWith,
  leadOf,
} from './store.mjs';
import { adapters as EXCHANGES, startExchanges, wake, leads, leadPrice } from './exchanges/index.mjs';
import { startCosts } from './costs.mjs';
import { startSpot, spotOf, spotTable, spotNow } from './spot.mjs';
import { mirrorOf } from './mirror.mjs';
import { startNetwork, networkSummary as ownNetwork } from './network.mjs';
import { pool, laneState } from './util.mjs';
import { logoUrls, noLogo, gotLogo, withoutLogo, GROUPS, nameOf, classify } from './taxonomy.mjs';
import * as pacifica from './venues/pacifica.mjs';
import * as phoenix from './venues/phoenix.mjs';
import * as bullet from './venues/bullet.mjs';
import * as jupiter from './venues/jupiter.mjs';
import * as gmtrade from './venues/gmtrade.mjs';
import * as bulk from './venues/bulk.mjs';
import { startSessions, sessionsSnapshot, hoursFor } from './sessions.mjs';
import { startStocks, stocksSnapshot, shareNow, freshQuotes, reportsSoon } from './stocks.mjs';
import { since } from './since.mjs';
import { plain, startTape } from './exchanges/tape.mjs';
import { hlState } from './exchanges/hl.mjs';
import { startRefs, refsFor } from './refs.mjs';
import { liqModel, capsOf } from './liqmap.mjs';
import { assetCandles } from './onechart.mjs';
import { bookCandles, longPart } from './bookcandles.mjs';
import { nextRound, runStudies, studies } from './stockstudies.mjs';
import { startAnalytics, liqTotals } from './analytics.mjs';
import { startRecord, recordState } from './record.mjs';
import { startDexHist, dexHist } from './dexhist.mjs';
import { isWallet, knownOf, starsOf, startWhales, whales, whalesOf, whaleState } from './whales.mjs';
import { noteLighter } from './whales-dex.mjs';
import { walletOf } from './wallet.mjs';
import { startWaits, waits, waitsOf, waitState } from './whaleorders.mjs';
import {
  startCombined,
  askCandles,
  when,
  whens,
  marketState,
  assetStats,
  dayLine,
  screener,
  fundingHeat,
  fundFlips,
  relStrength,
  assetHist,
  priceOn,
  fundHist,
  indicators,
} from './combined.mjs';
import { pastOf } from './past.mjs';
import { startMacro, macroSnapshot } from './macro.mjs';
import { startPolymarket, predictions, predictionsSince, weekOf } from './polymarket.mjs';
import { outbound, countClick, clickStats, linksInfo, ownerLinks, setLink } from './referrals.mjs';
import { newsFor, readAhead, feed } from './news.mjs';
import { linkPreview } from './linkpreview.mjs';
import { homeOf, homeHours } from './homes.mjs';
import { startTelegram, telegram, botOf, alertKeys } from './telegram.mjs';
import { watchProxy, local, ownPage, atHome, foreign, isOwner, ipOf, netOf, tooMuch, seat } from './guard.mjs';
import { accept } from './pagesocket.mjs';
import { versionOf } from './version.mjs';
import { ROOT, PORT, HOST, CHAT, inData } from './config.mjs';

const READERS = { pacifica, phoenix, jupiter, bullet, bulk, gmtrade },
  MIRROR = process.env.PRISM_FROM ? mirrorOf(process.env.PRISM_FROM, READERS) : null;
// PRISM_OWN: what the second Prism reads itself all the same (to test its reader): venues, "sessions" (the clock of the markets, opening hours), "macro" (calendar, fear and greed), "network" (slot, transactions a second), "stocks" (the shares, from Nasdaq) or "studies" (their weekends and earnings)
const OWN = (process.env.PRISM_OWN || '').split(',');
const SOLANA = MIRROR
    ? Object.fromEntries(Object.entries(READERS).map(([id, mod]) => [id, OWN.includes(id) ? mod : MIRROR.adapters[id]]))
    : READERS,
  ADAPTERS = { ...SOLANA, ...EXCHANGES };
const backfill = { done: 0, total: 0 };
// a promise nobody waited for is written down and the server goes on: one odd answer from one venue must not take every page down
process.on('unhandledRejection', (e) => console.error('[promise]', e?.stack || e));

// the tunnel's current address (tunnel.sh writes it), for links in shared posts
const LINK_FILE = inData('public_url');
const publicLink = () => {
  try {
    return /^https:\/\/[a-z0-9.-]+$/i.exec(fs.readFileSync(LINK_FILE, 'utf8').trim())?.[0] || null;
  } catch {
    return null;
  }
};

// ---------- start venues ----------
measureWith(leadPrice);
for (const [id, mod] of Object.entries(SOLANA)) {
  const st = new VenueStatus(mod.meta);
  venues.set(id, st);
  // no network yet, or the venue is down: tried again until it answers, after 30 seconds, then less and less often (five minutes at most)
  const begin = (n = 1) =>
    mod.start(st).catch((e) => {
      st.fail(e);
      console.error(`[${id}]`, e.message);
      setTimeout(begin, Math.min(300_000, 30_000 * n), n + 1);
    });
  begin();
}
startExchanges(() => clients.size, awakeSince);
startCosts(ADAPTERS, () => clients.size);
startSpot(() => clients.size);
const alone = (x) => !MIRROR || OWN.includes(x),
  WORK = {
    '/api/sessions': 'sessions',
    '/api/hours': 'sessions',
    '/api/macro': 'macro',
    '/api/network': 'network',
    '/api/studies': 'studies',
  };
const networkSummary = alone('network') ? ownNetwork : MIRROR.net;
if (alone('network')) startNetwork();
if (alone('sessions')) startSessions();
if (alone('macro')) startMacro();
startStocks(alone('stocks') ? null : MIRROR, () => clients.size);
startRefs();
startAnalytics({ ask: !MIRROR });
askCandles(async (v, s, n) => (alone(v) ? (await getCandles(v, s, '1h', n, { prio: 2 })).candles || [] : [])); // a venue read through another Prism is not asked in its place
startRecord();
startCombined();
startDexHist();
startWhales(() => clients.size);
startWaits(() => clients.size);
/** Every perp of an asset that has open interest, on Solana and elsewhere. */
const perps = () => [...markets.values(), ...xm.values()],
  everywhere = (base) => perps().filter((m) => m.base === base && m.oi > 0);
// what traded candle by candle, for one coin: on the DEX that leads the asset, or on Solana's order books added up when one of them leads it. One answer for the chart and the liquidation map
const volMemo = new Map(),
  BOOKS = {
    candles: (v, s, tf, n) => getCandles(v, s, tf, n, { prio: 1 }),
    books: (v) => ADAPTERS[v]?.meta.covers.candles === true && ADAPTERS[v].meta.covers.book,
    name: (v) => ADAPTERS[v].meta.name,
  };
async function volumes(base, tf, n) {
  const L = leadOf(everywhere(base)),
    k = L?.mult || 1,
    cs = L?.x ? (await getCandles(L.venue, L.sym, tf, n, { prio: 1 }).catch(() => null))?.candles : null;
  if (cs?.some((c) => c.volume > 0))
    return {
      candles: cs.map((c) => ({
        time: c.time,
        open: c.open / k,
        high: c.high / k,
        low: c.low / k,
        close: c.close / k,
        volume: c.volume,
      })),
      source: BOOKS.name(L.venue),
    };
  return bookCandles(base, tf, n, BOOKS);
}
function volumeOf(base, tf, n = 600) {
  const k = `${base}|${tf}|${n}`,
    h = volMemo.get(k);
  if (h && Date.now() - h.at < 60_000) return h.p;
  const p = volumes(base, tf, n).catch(() => null);
  volMemo.set(k, { at: Date.now(), p });
  if (volMemo.size > 200) volMemo.delete(volMemo.keys().next().value);
  return p;
}
setTimeout(() => {
  since(getCandles);
  setInterval(() => since(getCandles, clients.size ? 600_000 : 1800_000), 60_000);
}, 55_000); // the stocks since the close are ready before their page is opened
startTelegram({ candles: getCandles, address: publicLink });
const studyRound = () => runStudies(stocksSnapshot().rows, getCandles).catch((e) => console.log('studies', e.message));
if (alone('studies'))
  setTimeout(function round() {
    const left = nextRound();
    if (left > 0) return setTimeout(round, left + 1000);
    studyRound().finally(() => setTimeout(round, 600_000));
  }, 120_000);
// headlines of the largest assets are read before anyone asks for them
const newsAsset = (base) => ({ base, name: nameOf(base), group: classify(base).group }),
  newsBases = () => {
    const by = new Map();
    for (const m of markets.values()) if (m.oi > 0) by.set(m.base, (by.get(m.base) || 0) + m.oi);
    return [...by]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([b]) => newsAsset(b));
  };
setTimeout(function ahead() {
  readAhead(newsBases())
    .catch(() => {})
    .finally(() => setTimeout(ahead, 60_000));
}, 9000);

// ---------- candles (native, from trades, or a reference venue) ----------
const TF_SEC = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '12h': 43200,
  '1d': 86400,
  '1w': 604800,
};
// timeframes not every venue offers are built here from the next smaller one every venue has (weeks start on Monday, UTC)
const BUILT = { '3m': ['1m', 3], '30m': ['15m', 2], '2h': ['1h', 2], '12h': ['4h', 3], '1w': ['1d', 7] };
function bucket(cs, step) {
  const off = step === 604800 ? 4 * 86400 : 0,
    out = new Map(); // the epoch is a Thursday: weeks are shifted to start on Monday
  for (const c of cs) {
    const t = Math.floor((c.time - off) / step) * step + off,
      o = out.get(t);
    if (!o) out.set(t, { ...c, time: t });
    else {
      o.high = Math.max(o.high, c.high);
      o.low = Math.min(o.low, c.low);
      o.close = c.close;
      o.volume = (o.volume || 0) + (c.volume || 0);
      if (o.buy != null) o.buy = c.buy == null ? null : o.buy + c.buy;
    }
  }
  return [...out.values()].sort((a, b) => a.time - b.time);
}
function fromTrades(m, tf) {
  const step = TF_SEC[tf] || 60,
    out = new Map();
  for (const c of m.candles1m.values()) {
    const t = Math.floor(c.time / step) * step;
    const o = out.get(t);
    if (!o) out.set(t, { ...c, time: t });
    else {
      o.high = Math.max(o.high, c.high);
      o.low = Math.min(o.low, c.low);
      o.close = c.close;
      o.volume += c.volume;
    }
  }
  return [...out.values()].sort((a, b) => a.time - b.time);
}
/** Candles for any market. Pool venues without candles borrow the chart of the most liquid order book for the same coin. */
// One cache for every candle request: charts, the liquidation map and the studies ask for the same
// market and timeframe and share one answer (and one request in flight). Pacifica allows about 8 candle calls a minute.
const CANDLE_TTL = { '1m': 15, '5m': 30, '15m': 60, '1h': 300, '4h': 600, '1d': 1800 },
  candleMemo = new Map();
const candleKey = (venue, sym, tf, end) => `${venue}|${sym}|${tf}${end ? `|${end}` : ''}`,
  /** an answer still good: what is over does not change */
  keptCandles = (ck, tf, limit) => {
    const hit = candleMemo.get(ck),
      ttl = ck.split('|').length > 3 ? 600 : CANDLE_TTL[tf] || 60;
    return hit && hit.limit >= limit && Date.now() - hit.at < ttl * 1000 ? hit : null;
  };
/** the lengths a chart is asked in, and the start of the step an older part ends at: ten people who scroll share one answer */
const tfOf = (tf) => (Object.hasOwn(TF_SEC, tf ?? '') ? tf : '15m'),
  LENGTHS = [120, 300, 600, 1000],
  lengthOf = (n) => LENGTHS.find((x) => x >= n) || 1000,
  endOf = (end, tf) => (end > 0 && end < Date.now() / 1000 + 86400 ? Math.ceil(end / TF_SEC[tf]) * TF_SEC[tf] : 0);
async function getCandles(venue, sym, tf = '1m', limit = 400, o = {}) {
  if (BUILT[tf]) {
    const [base, k] = BUILT[tf],
      r = await getCandles(venue, sym, base, Math.min(1000, limit * k + k), o);
    return { ...r, candles: bucket(r.candles || [], TF_SEC[tf]).slice(-limit) };
  }
  const ck = candleKey(venue, sym, tf, o.end),
    hit = keptCandles(ck, tf, limit);
  if (hit) {
    const r = await hit.p;
    return { ...r, candles: (r.candles || []).slice(-limit) };
  }
  const p = getCandlesRaw(venue, sym, tf, limit, o);
  candleMemo.set(ck, { at: Date.now(), limit, p });
  p.then(
    (r) => {
      if (!r?.candles?.length) candleMemo.delete(ck);
    },
    () => candleMemo.delete(ck),
  );
  if (candleMemo.size > 800) candleMemo.delete(candleMemo.keys().next().value);
  return p;
}
/** The market whose candles stand in for one that has none: the exchange that leads the asset, else its busiest order book on Solana. Prices in m's own units. */
function lenderOf(m) {
  const big = leads().find((x) => x.base === m.base),
    sol = [...markets.values()]
      .filter((x) => x.base === m.base && ADAPTERS[x.venue]?.candles)
      .sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0))[0];
  return big && !(sol && leadOf([big, sol]) === sol) ? big : sol;
}
async function lent(m, ref, tf, limit, o) {
  const k = (m.mult || 1) / (ref.mult || 1),
    cs = await ADAPTERS[ref.venue].candles(ref.sym, tf, limit, o);
  return k === 1
    ? cs
    : cs.map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k }));
}
async function getCandlesRaw(venue, sym, tf = '1m', limit = 400, o = {}) {
  const m = find(key(venue, sym));
  const mod = ADAPTERS[venue];
  if (mod?.candles) {
    const candles = await mod.candles(sym, tf, limit, o);
    return { candles, source: `${venue}:${sym}`, mark: mod.thin?.(sym) || undefined };
  } // mark: drawn from the mark price, its trades jump from the bid to the ask
  if (m && mod?.meta.covers.candles === 'trades') {
    // candles built from this venue's trades, with older history from the same coin on another venue
    const own = o.end ? [] : fromTrades(m, tf);
    const ref = lenderOf(m);
    if (!ref)
      return { candles: own, source: `${venue}:${sym}`, note: 'Built from trades seen since this server started' };
    const first = own[0]?.time ?? (o.end || Infinity);
    const old = await lent(m, ref, tf, limit, {
      ...o,
      end: Math.min(first, o.end || Infinity) === Infinity ? undefined : Math.min(first, o.end || Infinity),
    });
    const px = m.mid ?? m.mark,
      last = old[old.length - 1]?.close,
      k = px && last && !own.length ? px / last : own[0] && last ? own[0].open / last : 1;
    const scaled =
      Math.abs(k - 1) < 0.05
        ? old
        : old.map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k }));
    return {
      candles: [...scaled.filter((c) => c.time < first), ...own],
      source: `${venue}:${sym}`,
      note: `Older history from ${ADAPTERS[ref.venue].meta.name}`,
    };
  }
  if (m) {
    const ref = lenderOf(m);
    if (ref)
      return {
        candles: await lent(m, ref, tf, limit, o),
        source: `${ref.venue}:${ref.sym}`,
        note: `${mod?.meta.name || venue} has no public candles; showing ${ADAPTERS[ref.venue].meta.name} ${ref.sym}`,
      };
  }
  return { candles: [], source: null, note: 'No candle source for this market' };
}

/** These publish a candle once it is closed. The running one is put together from what has closed inside it, then from the trades since. */
const CLOSED_ONLY = new Set(['phoenix', 'bulk', 'edgex']);
/** The minutes of an exchange's market since its last closed one, out of its last trades; without any, flat at the last price. */
async function minutesOf(m, last) {
  const l = (await ADAPTERS[m.venue].trades(m.sym, 1000).catch(() => null)) || [],
    out = new Map(),
    now = Math.floor(Date.now() / 60_000) * 60;
  let was = last.close;
  for (let at = last.time + 60; at <= now && out.size < 60; at += 60) out.set(at, null);
  for (const t of l) {
    const at = Math.floor(t.t / 60_000) * 60,
      c = out.get(at);
    if (c) {
      c.high = Math.max(c.high, t.p);
      c.low = Math.min(c.low, t.p);
      c.close = t.p;
      c.volume += t.usd;
    } else if (c === null) out.set(at, { time: at, open: t.p, high: t.p, low: t.p, close: t.p, volume: t.usd });
  }
  return [...out].map(([time, c]) => {
    const x = c || { time, open: was, high: was, low: was, close: was, volume: 0 };
    was = x.close;
    return x;
  });
}
/** The same out of the middle of the book, second by second, for a market drawn from its mark; the dollars are those of its trades. */
function middleOf(m) {
  const out = new Map();
  for (const [t, p] of m.hist) {
    const at = Math.floor(t / 60) * 60,
      c = out.get(at);
    if (c) {
      c.high = Math.max(c.high, p);
      c.low = Math.min(c.low, p);
      c.close = p;
    } else out.set(at, { time: at, open: p, high: p, low: p, close: p, volume: m.candles1m.get(at)?.volume || 0 });
  }
  return [...out.values()];
}
/** every trade of a venue has been heard since t (seconds): its connections were open before, and have not been cut */
const heardAll = (venue, t) => {
  const l = venues.get(venue)?.links;
  return !!l?.length && l.every((x) => x.up && x.since < t * 1000 - 3000);
};
async function withRunning(r, venue, sym, tf) {
  const step = TF_SEC[tf],
    last = r.candles?.at(-1),
    t = Date.now() / 1000;
  if (!last || !step || !CLOSED_ONLY.has(venue) || t < last.time + step) return r;
  const f = step <= 60 || heardAll(venue, last.time + step) ? null : step > 14400 ? '1h' : '1m',
    m = find(key(venue, sym)),
    part =
      !f && m?.x
        ? await minutesOf(m, last)
        : f
          ? (
              await getCandles(venue, sym, f, Math.min(1000, Math.ceil((t - last.time) / TF_SEC[f])))
                .then((x) => withRunning(x, venue, sym, f))
                .catch(() => null)
            )?.candles || []
          : r.mark && m
            ? middleOf(m)
            : [...(m?.candles1m.values() || [])];
  const now = bucket(
    part.filter((c) => c.time >= last.time + step),
    step,
  );
  if (f || !heardAll(venue, last.time + step) || (t - last.time) / step > 60)
    return { ...r, candles: [...r.candles, ...now] };
  // from the trades heard here, all of them: a step without any is flat, and where a venue opens each candle at the close of the one before, so does this one
  const by = new Map(now.map((c) => [c.time, c])),
    chained = r.candles.slice(-12).every((c, i, l) => !i || c.open === l[i - 1].close),
    out = [];
  let was = last.close;
  for (let at = last.time + step; at <= t; at += step) {
    const c = by.get(at) || { time: at, open: was, high: was, low: was, close: was, volume: 0 };
    out.push(chained ? { ...c, open: was, high: Math.max(c.high, was), low: Math.min(c.low, was) } : c);
    was = c.close;
  }
  return { ...r, candles: [...r.candles, ...out] };
}
/** A chart's candles, up to this second. */
async function chartCandles(venue, sym, tf, limit) {
  if (!BUILT[tf]) return withRunning(await getCandles(venue, sym, tf, limit), venue, sym, tf);
  const [base, k] = BUILT[tf],
    r = await chartCandles(venue, sym, base, Math.min(1000, limit * k + k));
  return { ...r, candles: bucket(r.candles || [], TF_SEC[tf]).slice(-limit) };
}

const allCandles = assetCandles(
  (v) => ADAPTERS[v]?.meta.covers.candles === true && ADAPTERS[v].meta.covers.book,
  (m, tf, n, end) => (end ? getCandles(m.venue, m.sym, tf, n, { end }) : chartCandles(m.venue, m.sym, tf, n)),
);

// Seed the 5m / 30m / 24h sparklines from candles, largest open interest first.
async function runBackfill() {
  await new Promise((r) => setTimeout(r, 4000));
  const list = [...markets.values()].sort((a, b) => (b.oi || b.vol24 || 0) - (a.oi || a.vol24 || 0));
  backfill.total = list.length;
  backfill.done = list.filter((m) => m.backfilled).length;
  // one queue per venue so a venue with a tight budget (Pacifica) never holds the others back
  const byVenue = new Map();
  for (const m of list) {
    if (!byVenue.has(m.venue)) byVenue.set(m.venue, []);
    byVenue.get(m.venue).push(m);
  }
  await Promise.all(
    [...byVenue.values()].map((ms) =>
      pool(ms, 2, async (m) => {
        try {
          if (m.backfilled || Date.now() - (m.triedAt || 0) < 30_000) return;
          m.triedAt = Date.now();
          if (ADAPTERS[m.venue]?.meta.covers.candles === 'trades') {
            seedHistory(m, fromTrades(m, '1m'), null);
            return;
          }
          // the last hour at one-minute steps, then 24 hours: only what the saved history does not cover (Pacifica charges ~120 credits a call out of 1,000 a minute)
          const [a, b] = await Promise.all([
            holed(m, true) && getCandles(m.venue, m.sym, '1m', 66, { prio: 1 }),
            dayHoled(m) && getCandles(m.venue, m.sym, '1h', 26, { prio: 2 }),
          ]);
          // a reference venue's candles are in its own units; rescale onto this market's price
          const scale = (cs) => {
            if (!cs?.length) return cs;
            const px = m.mid ?? m.mark;
            const last = cs[cs.length - 1].close;
            const k = px && last ? px / last : 1;
            return Math.abs(k - 1) < 0.05 ? cs : cs.map((c) => ({ ...c, open: c.open * k, close: c.close * k }));
          };
          seedHistory(m, scale(a.candles), scale(b.candles));
          if ((a && !a.candles?.length) || (b && !b.candles?.length)) m.filledAt -= 3000_000; // nothing came: asked again in ten minutes
        } finally {
          backfill.done++;
        }
      }),
    ),
  );
  console.log(`history borrowed from peers for ${seedFromPeers()} markets`);
}
let backfilling = false;
const backfillOnce = async () => {
  if (backfilling) return;
  backfilling = true;
  try {
    await runBackfill();
  } finally {
    backfilling = false;
  }
};
backfillOnce();
// after a hole (the laptop slept, a feed dropped) the hour and the day are read again from candles. Not in the first seconds, while the network comes back,
// nor while nobody looks and the machine may fall asleep again: closed, a laptop wakes for 45 seconds every quarter of an hour
let filledFor = awakeSince();
setInterval(() => {
  const t = Date.now(),
    up = t - awakeSince();
  if (up < 10_000 || (!clients.size && up < 180_000)) return;
  if (filledFor !== awakeSince()) {
    filledFor = awakeSince();
    if (clients.size) wake();
  }
  let n = 0;
  for (const m of markets.values())
    if (
      m.backfilled &&
      m.oi > 0 &&
      (m.filledAt < awakeSince() || t - m.filledAt > 3600_000) &&
      (holed(m, true) || dayHoled(m))
    ) {
      m.backfilled = false;
      n++;
    }
  if (n) console.log(`history: ${n} markets miss a part of the hour or of the day, read again`);
  for (const m of markets.values())
    if (!m.backfilled) {
      backfillOnce();
      break;
    }
}, 10_000);

// ---------- the live stream ----------
// Rows go out 4× a second, only the ones that changed; a full snapshot on connect and every 10s.
// Each client can focus markets (the inspector, the chart): their books stream at 10/s, with their trades. Those of its slow list
// (a ladder that adds up every venue) come twice a second.
const clients = new Map(); // cid → { w: writes to it, focus: Set<k>, all: Set<k> (focus and slow), sentV: Map<k, bookV>, xt: trades of the DEXs outside Solana waiting to go }
const ev = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const broadcast = (s) => {
  for (const c of clients.values()) c.w(s);
};
/** a page starts to listen: write sends it a text, out is where that text waits. It is told everything known now. Gives what to call when it leaves */
function join(req, write, out) {
  const cid = crypto.randomUUID(),
    w = (s) => {
      if (out.writableLength > 12e6) req.socket.destroy();
      else write(s);
    }; // a page that stopped reading is let go: it comes back by itself
  clients.set(cid, { w, focus: new Set(), all: new Set(), sentV: new Map(), xt: [] });
  wake();
  books();
  w(ev('hello', { cid, v: versionOf(pubDir(req)), tg: botOf(local(req)), links: linksInfo() }));
  w(ev('rows', { t: Date.now(), rows: [...markets.values()].map(row), full: true }));
  w(
    ev('xrows', {
      rows: [...xm.values()].map(rowX),
      assets: assetsOf(new Set([...xm.values()].map((m) => m.base))),
      full: true,
    }),
  );
  w(
    ev('pulse', {
      t: Date.now(),
      h: header(),
      ha: header(true),
      flow: flowSeries(60),
      fv: flowVisuals(),
      fx: flowSeriesX(60),
      hh: headHist,
      hx: headHistX,
      venues: venueList(),
      vs: venueStats(),
      backfill,
    }),
  );
  const sp = {};
  for (const m of [...markets.values(), ...leads()]) {
    const { s5, ...rest } = sparks(m);
    sp[m.k] = rest;
  }
  w(ev('sparks', sp));
  w(ev('net', networkSummary()));
  w(ev('refs', refsFor(refBases())));
  if (chat) w(ev('chatLog', { model: chat.chatModel(), msgs: chat.chatHistory() }));
  w(
    ev(
      'trades',
      [...markets.values()]
        .flatMap((m) => m.trades.slice(-3))
        .sort((a, b) => a.t - b.t)
        .slice(-200),
    ),
  );
  return () => clients.delete(cid);
}
// Phoenix and Bulk send whole books and nothing lighter: they are told which ones a page shows or an alert waits for, and whether a page is open or was a minute ago (venues/looks.mjs)
let lookedAt = 0;
function books() {
  const t = Date.now(),
    shown = new Set([...[...clients.values()].flatMap((c) => [...c.all]), ...alertKeys()]);
  if (clients.size) lookedAt = t;
  for (const [v, a] of Object.entries(SOLANA))
    a.books?.(
      [...shown].filter((k) => k.startsWith(`${v}:`)).map((k) => k.slice(v.length + 1)),
      t - lookedAt < 60_000,
    );
}
setInterval(books, 2000);
const chat = CHAT ? await import('./chat.mjs') : null;
chat?.startChat((name, data) => broadcast(ev(name, data)));
// a comment line every 15s keeps idle connections open through proxies
setInterval(() => {
  for (const c of clients.values()) c.w(': keep-alive\n\n');
}, 15_000);
// market value, rank and spot volume of every coin with a row
const refBases = () => [
  ...new Set(
    perps()
      .filter((m) => m.oi > 0 && classify(m.base).group === 'Crypto')
      .map((m) => m.base),
  ),
];
let lastRefs = '';
setInterval(() => {
  if (!clients.size) return;
  const s = ev('refs', refsFor(refBases()));
  if (s !== lastRefs) broadcast((lastRefs = s));
}, 30_000);
const venueList = (kind = null) =>
  [...venues.values()]
    .filter((v) => kind === null || (v.kind === 'solana') === kind)
    .map((v) => ({ ...v.summary(), method: ADAPTERS[v.id]?.meta.method }));
// rows: each update carries only the fields that changed since the last one (the browser merges them); every two
// minutes the whole table goes out again. A new viewer gets the whole table when it connects.
const lastRow = new Map();
let full = 0;
setInterval(() => {
  if (!clients.size) return;
  const changed = [];
  const isFull = ++full % 480 === 0;
  for (const m of markets.values()) {
    const r = row(m),
      prev = lastRow.get(m.k) || {},
      cur = {};
    let d = null;
    for (const [f, v] of Object.entries(r)) {
      if (f === 'ts') continue;
      const j = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      cur[f] = j;
      if (isFull || prev[f] !== j) (d ||= { k: m.k })[f] = v;
    }
    if (isFull && d) Object.assign(d, r);
    lastRow.set(m.k, cur);
    if (d) changed.push(d);
  }
  if (changed.length) broadcast(ev('rows', { t: Date.now(), rows: changed, full: isFull, part: !isFull }));
}, 250);
// the rows of the DEXs outside Solana: only the ones a reading has changed, and in them only what changed
const lastX = new Map();
let sentAssets = '';
setInterval(() => {
  const left = gone();
  for (const k of left) {
    lastX.delete(k);
    lastRow.delete(k);
  }
  if (!clients.size) return;
  const changed = [];
  for (const m of xm.values()) {
    if (!m.dirty) continue;
    m.dirty = false;
    const r = rowX(m),
      prev = lastX.get(m.k) || {};
    let d = null;
    for (const f in r) if (prev[f] !== r[f]) (d ||= { k: m.k, base: m.base })[f] = r[f] === undefined ? null : r[f];
    lastX.set(m.k, r);
    if (d) changed.push(d);
  }
  if (!changed.length && !left.length) return;
  const as = assetsOf(new Set([...xm.values()].map((m) => m.base))),
    aj = JSON.stringify(as);
  broadcast(
    ev('xrows', { rows: changed, gone: left.length ? left : undefined, assets: aj !== sentAssets ? as : undefined }),
  );
  sentAssets = aj;
}, 500);
// the header block every second; its two-hour history and the flow pictures only when they changed
let lastFv = '',
  lastHh = '',
  lastHx = '',
  lastFx = '',
  pulseN = 0;
setInterval(() => {
  if (!clients.size) return;
  const fv = flowVisuals(),
    fj = JSON.stringify(fv),
    hj = headHist.length ? `${headHist.length}|${headHist[headHist.length - 1].t}` : '';
  const d = {
    t: Date.now(),
    h: header(),
    ha: header(true),
    flow: flowSeries(60),
    venues: venueList(++pulseN % 5 === 0 ? null : true),
    vs: venueStats(),
    backfill,
  };
  if (fj !== lastFv) {
    d.fv = fv;
    lastFv = fj;
  }
  if (hj !== lastHh) {
    d.hh = headHist;
    lastHh = hj;
  }
  const xj = headHistX.length ? `${headHistX.length}|${headHistX[headHistX.length - 1].t}` : '';
  if (xj !== lastHx) {
    d.hx = headHistX;
    lastHx = xj;
  }
  const fx = flowSeriesX(60),
    fxj = JSON.stringify(fx);
  if (fxj !== lastFx) {
    d.fx = fx;
    lastFx = fxj;
  }
  broadcast(ev('pulse', d));
}, 1000);
const lastSp = new Map();
let spTick = 0;
setInterval(() => {
  if (!clients.size) return;
  if (++spTick % 5) return;
  const sp = {};
  for (const m of [...markets.values(), ...leads()]) {
    const s = sparks(m),
      prev = lastSp.get(m.k) || {},
      out = {};
    for (const key of ['s1h', 's24']) {
      // the 5-minute line is not drawn anywhere: not sent
      if (key === 's24' && spTick % 15) continue;
      const j = JSON.stringify(s[key]);
      if (prev[key] !== j) {
        out[key] = s[key];
        prev[key] = j;
      }
    }
    lastSp.set(m.k, prev);
    if (Object.keys(out).length) sp[m.k] = out;
  }
  if (Object.keys(sp).length) broadcast(ev('sparks', { part: 1, sp }));
}, 2000);
setInterval(() => {
  if (clients.size) broadcast(ev('net', networkSummary()));
}, 1000);
let bookTick = 0;
setInterval(() => {
  bookTick++;
  for (const c of clients.values()) {
    for (const k of bookTick % 5 ? c.focus : c.all) {
      const m = find(k);
      if (!m?.book || c.sentV.get(k) === m.bookV) continue;
      c.sentV.set(k, m.bookV);
      const b = bookAt(m, c.step?.[0] === k ? c.step[1] : 0);
      c.w(
        ev('book', {
          k,
          bids: b.bids,
          asks: b.asks,
          top: b.top,
          t: b.t,
          age: b.rx ? Date.now() - b.rx : 0,
          v: m.bookV,
        }),
      ); // its age, not a time: a reader's clock may be wrong
    }
  }
}, 100);
// a market somebody looks at gets its live order book and trades (where the venue's own connection does not already bring them),
// until twenty seconds after the last look: going back and forth between two markets keeps both open
const WATCHED = new Map(), // key → { stop, until }
  MOST = 240,
  MOST_OF = { extended: 30 }; // it takes two connections for each market
function watchFocus() {
  const t = Date.now(),
    want = new Set([...clients.values()].flatMap((c) => [...c.all]));
  for (const k of want) {
    const w = WATCHED.get(k);
    if (w) {
      w.until = t + 20_000;
      continue;
    }
    const i = k.indexOf(':'),
      venue = k.slice(0, i),
      mod = ADAPTERS[venue];
    if (!mod?.watch || !find(k) || WATCHED.size >= MOST) continue;
    if (MOST_OF[venue] && [...WATCHED.keys()].filter((x) => x.startsWith(`${venue}:`)).length >= MOST_OF[venue])
      continue;
    try {
      WATCHED.set(k, { stop: mod.watch(k.slice(i + 1)), until: t + 20_000 });
    } catch (e) {
      console.error('[watch]', k, e.message);
    }
  }
  for (const [k, w] of WATCHED)
    if (t > w.until) {
      WATCHED.delete(k);
      try {
        w.stop();
      } catch {
        /* already closed */
      }
    }
}
setInterval(watchFocus, 2000);
setInterval(() => {
  const t = Date.now();
  for (const M of [markets, xm])
    for (const m of M.values())
      if (m.book && t - m.book.rx > 60_000 && !WATCHED.has(m.k) && ADAPTERS[m.venue]?.watch) dropBook(m);
}, 15_000);
// every trade of the DEXs outside Solana is heard all the time (tape.mjs); the large orders go to whoever reads the Tape
const orders = startTape(
  (t) => {
    if (t.venue === 'lighter') noteLighter(t);
    for (const c of clients.values()) if (c.big) c.xt.push(plain(t));
  },
  // half a second later: the order itself has reached the page by then
  (t) =>
    setTimeout(() => {
      const s = ev('who', { venue: t.venue, sym: t.sym, t: t.t, side: t.side, a: t.a, did: t.did });
      for (const c of clients.values()) if (c.big) c.w(s);
    }, 500),
);
/** the large orders of the last hour next to what an asset already says of itself, once a third of an hour is known */
const withOrders = (rows) => {
  const { mins, by } = orders.byBase();
  return mins < 20
    ? rows
    : rows.map((r) => {
        const o = by.get(r.base);
        return o ? { ...r, bo: [...o, mins] } : r;
      });
};
// the Predictions page: the price questions of the 20 assets with the most open interest, currencies left out
startPolymarket(() => {
  const by = new Map();
  for (const m of perps())
    if (m.oi > 0 && classify(m.base).group !== 'FX') by.set(m.base, (by.get(m.base) || 0) + m.oi);
  return [...by]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([base, oi]) => ({ base, name: nameOf(base) || '', oi: Math.round(oi) }));
});
// trades of a market outside Solana go only to the pages that have it open, and to those that read an asset's trades on every venue
onTradeX((t) => {
  const k = key(t.venue, t.sym);
  for (const c of clients.values())
    if (c.focus.has(k) || (c.tape && c.all.has(k)))
      c.xt.push({
        t: t.t || t.rx,
        p: t.p,
        q: t.q,
        usd: t.usd,
        side: t.side,
        venue: t.venue,
        sym: t.sym,
        base: t.base,
        liq: t.liq || undefined,
        a: t.who,
        x: 1,
        lag: t.t ? t.rx - t.t : undefined,
      });
});
setInterval(() => {
  for (const c of clients.values())
    if (c.xt.length) {
      c.w(ev('trades', merged(c.xt)));
      c.xt = [];
    }
}, 150);
/** Trades a few milliseconds apart, on one side and by one account where the DEX says it, as one print. The account goes with the large ones only. */
function merged(l) {
  const out = [];
  for (const t of l) {
    const p = out[out.length - 1];
    if (
      p &&
      p.venue === t.venue &&
      p.sym === t.sym &&
      p.side === t.side &&
      p.a === t.a &&
      !p.liq === !t.liq &&
      Math.abs(t.t - p.t) <= 30
    ) {
      const u = p.usd + t.usd;
      p.p = (p.p * p.usd + t.p * t.usd) / (u || 1);
      p.q += t.q;
      p.usd = u;
      p.n = (p.n || 1) + 1;
    } else out.push({ ...t });
  }
  for (const t of out) if (t.usd < 10_000) delete t.a;
  return out;
}
// forced closes go to every page
let liqBuf = [];
onLiqX((t) => {
  if (clients.size)
    intoLiqs(liqBuf, {
      t: t.t || t.rx,
      p: t.p,
      q: t.q,
      usd: t.usd,
      side: t.side,
      venue: t.venue,
      sym: t.sym,
      base: t.base,
      liq: true,
      x: 1,
    });
});
setInterval(() => {
  if (liqBuf.length) {
    broadcast(ev('trades', liqBuf));
    liqBuf = [];
  }
}, 400);
let tradeBuf = [];
// fills of one order arrive as several trades at the same moment, same market and side: they go out as one print
// (size summed, price volume-weighted, n = fills), the way Aggr shows them, so a big order reads as one big trade
onTrade((t) => {
  if (!clients.size) return;
  const at = t.t || t.rx,
    last = tradeBuf[tradeBuf.length - 1];
  if (
    last &&
    last.venue === t.venue &&
    last.sym === t.sym &&
    last.side === t.side &&
    !last.liq === !t.liq &&
    Math.abs(at - last.t) <= 30
  ) {
    const u = last.usd + t.usd;
    last.p = (last.p * last.usd + t.p * t.usd) / (u || 1);
    last.q = (last.q || 0) + (t.q || 0);
    last.usd = u;
    last.n = (last.n || 1) + 1;
    return;
  }
  tradeBuf.push({
    t: at,
    p: t.p,
    q: t.q,
    usd: t.usd,
    side: t.side,
    venue: t.venue,
    sym: t.sym,
    base: t.base,
    liq: t.liq || undefined,
    lag: t.t ? t.rx - t.t : undefined,
  });
});
setInterval(() => {
  if (!tradeBuf.length) return;
  for (const t of tradeBuf) orders.note(t);
  const s = ev('trades', tradeBuf);
  tradeBuf = [];
  broadcast(s);
}, 100);

// ---------- logos: fetched once from where they are published, cached on disk, served locally ----------
const ZIPPED = new Map(); // compressed page files, by path, version and encoding
const LOGO_DIR = inData('logos');
fs.mkdirSync(LOGO_DIR, { recursive: true });
const LOGO_MISS = new Map(); // logos nobody has, or that did not come: until when they are not asked for again
const NOBODY = path.join(LOGO_DIR, 'none.json'); // the ones nobody has are known again right after a restart
try {
  for (const [b, tried] of Object.entries(JSON.parse(fs.readFileSync(NOBODY, 'utf8')))) {
    noLogo(b, tried);
    LOGO_MISS.set(b, Date.now() + 3600_000);
  }
} catch {
  /* none kept yet */
}
const LOGO_KIND = { svg: 'image/svg+xml', png: 'image/png' };
const LOGO_NAME = /^[A-Za-z0-9]{1,16}(\.[A-Z]{1,2})?$/;
const keptLogo = async (base) => {
  for (const kind of ['svg', 'png']) {
    try {
      return { kind, body: await fs.promises.readFile(path.join(LOGO_DIR, `${base}.${kind}`)) };
    } catch {
      /* not kept yet */
    }
  }
  return null;
};
/** The picture of an asset, from the disk or from where it is published. null: nobody has one. */
async function logoOf(base) {
  const kept = await keptLogo(base);
  if (kept) return kept;
  if (LOGO_MISS.get(base) > Date.now()) return null;
  let late = false;
  for (const url of logoUrls(base)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => {
        late = true;
        return null;
      }),
      type = r?.headers.get('content-type') || '',
      kind = /svg/.test(type) ? 'svg' : /png/.test(type) ? 'png' : null;
    if (!r?.ok || !kind) continue; // an address without a picture answers with a page
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > 400_000) continue;
    await fs.promises.writeFile(path.join(LOGO_DIR, `${base}.${kind}`), body);
    gotLogo(base);
    return { kind, body };
  }
  LOGO_MISS.set(base, Date.now() + (late ? 60_000 : 3600_000));
  if (!late) {
    noLogo(base);
    fs.promises.writeFile(NOBODY, JSON.stringify(withoutLogo())).catch(() => {
      /* with the next one */
    });
  }
  return null;
}
async function serveLogo(base, res) {
  if (!LOGO_NAME.test(base)) return json(res, 400, { error: 'bad name' });
  try {
    const l = await logoOf(base);
    if (!l) return json(res, 404, { error: 'no logo' });
    // logos are third-party files: served as images only, never as documents that can run script
    res.writeHead(200, {
      'content-type': LOGO_KIND[l.kind],
      'cache-control': 'public, max-age=86400',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'x-content-type-options': 'nosniff',
    });
    res.end(l.body);
  } catch (e) {
    json(res, 502, { error: e.message });
  }
}
/** Every asset has its picture before somebody looks at it: the missing ones are fetched one by one, the largest assets first. */
let gettingLogos = false;
async function readyLogos() {
  if (gettingLogos) return;
  gettingLogos = true;
  try {
    const oi = new Map();
    for (const M of [markets, xm]) for (const m of M.values()) oi.set(m.base, (oi.get(m.base) || 0) + (m.oi || 0));
    for (const base of [...oi.keys()].sort((a, b) => oi.get(b) - oi.get(a)))
      if (LOGO_NAME.test(base) && !(await keptLogo(base)) && !(LOGO_MISS.get(base) > Date.now())) {
        await logoOf(base).catch(() => {});
        await new Promise((r) => setTimeout(r, 250));
      }
  } finally {
    gettingLogos = false;
  }
}
setTimeout(readyLogos, 20_000);
setInterval(readyLogos, 10 * 60_000);

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};
/** What was sent, or {} when it cannot be read. One that is too long is heard out without being kept, a megabyte at most: closing the line on it would lose the answer too. */
async function readBody(req, max = 4000) {
  let raw = '',
    n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > 1e6) break;
    if (n <= max) raw += c;
  }
  if (n > max) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; // "null" and "3" are JSON too, and no question
  } catch {
    return {};
  }
}
const liqCache = new Map();
/** The market asked for, null when there is none. In the first minute its DEX may not have answered yet: the question waits for it, eight seconds at most. */
async function known(venue, sym) {
  const k = key(venue, sym);
  for (let i = 0; i < 32; i++) {
    const m = find(k);
    if (m) return m;
    const v = venues.get(venue);
    if (!v || v.lastOk || process.uptime() > 60 || process.env.PRISM_OFFLINE === '1') return null;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}
const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

// The page files are those of public/. Once there is a released copy of them in .release/public (`prism deploy`, after a syntax check),
// PORT serves that copy, and a second door on the next port serves the files being worked on: same data, same connections to the DEXs,
// so trying a change costs them nothing.
const DEV_PORT = PORT + 1,
  PAGES = path.join(ROOT, 'public'),
  RELEASE = path.join(ROOT, '.release', 'public');
const pubDir = (req) => (req.socket.localPort !== DEV_PORT && fs.existsSync(RELEASE) ? RELEASE : PAGES);
const handler = async (req, res) => {
  let u;
  try {
    u = new URL(req.url, 'http://x');
  } catch {
    return json(res, 400, { error: 'bad address' });
  } // "GET //" is not an address
  const q = Object.fromEntries(u.searchParams);
  watchProxy(req);
  if (u.pathname.startsWith('/api/')) {
    if (foreign(req)) return json(res, 403, { error: 'for the pages of this Prism only' });
    if (tooMuch(req)) return json(res, 429, { error: 'too many questions, wait a little' });
  }
  /* a question that goes out to a DEX: it counts all of them against this server */
  const outOfTurn = (count = 1) =>
    tooMuch(req, 'out', count) && (json(res, 429, { error: 'too many questions, wait a little' }), true);
  try {
    if (u.pathname === '/api/stream') {
      const free = seat(req);
      if (!free) return json(res, 429, { error: 'too many pages open' });
      // the stream is gzipped when the browser accepts it (about 6x smaller), flushed after every event so nothing waits
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '') ? zlib.createGzip({ level: 5 }) : null;
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        ...(gz ? { 'content-encoding': 'gzip' } : {}),
      });
      if (gz) gz.pipe(res);
      const leave = join(
        req,
        gz
          ? (s) => {
              gz.write(s);
              gz.flush(zlib.constants.Z_SYNC_FLUSH);
            }
          : (s) => res.write(s),
        gz || res,
      );
      req.on('close', () => {
        leave();
        free();
        gz?.end();
      });
      return;
    }
    if (MIRROR?.passes(u.pathname) && !(WORK[u.pathname] && alone(WORK[u.pathname])))
      return json(res, 200, await MIRROR.pass(req.url));
    if (u.pathname === '/api/focus') {
      const c = clients.get(q.cid);
      if (c) {
        const l = (s) => (s || '').split(',').filter(Boolean).slice(0, 40);
        c.focus = new Set(l(q.k));
        c.all = new Set([...c.focus, ...l(q.slow)]);
        c.tape = q.tape === '1';
        c.big = q.big === '1';
        const i = (q.step || '').lastIndexOf('~'),
          s = +(q.step || '').slice(i + 1),
          was = c.step?.join();
        c.step = i > 0 && s > 0 ? [q.step.slice(0, i), s] : null;
        if (c.step?.join() !== was) c.sentV.clear();
        for (const k of c.sentV.keys()) if (!c.all.has(k)) c.sentV.delete(k);
        watchFocus();
        books();
      }
      return json(res, 200, { ok: !!c });
    }
    if (u.pathname === '/api/liqs')
      return json(
        res,
        200,
        [...liqs.slice(-200), ...(q.all ? liqsX.slice(-400) : [])].sort((a, b) => a.t - b.t),
      );
    if (u.pathname === '/api/candles') {
      const tf = q.tf || '1m',
        valid = Object.hasOwn(TF_SEC, tf),
        all =
          valid && q.venue === 'all' && perps().filter((m) => m.base === q.sym && (m.oi > 0 || (m.x && m.vol24 > 0))),
        m = all ? all[0] : valid && (await known(q.venue, q.sym));
      if (!m) return json(res, 404, { candles: [], error: 'no such market or timeframe' });
      const n = Math.min(Math.max(+q.limit || 400, 1), 1000),
        len = lengthOf(n),
        end = endOf(+q.end, tf),
        [base, k] = BUILT[tf] || [tf, 0], // what is really asked for it
        cached = (row) =>
          keptCandles(candleKey(row.venue, row.sym, base, end), base, k ? Math.min(1000, len * k + k) : len);
      if (all) {
        const r = await allCandles(all, tf, len, end, outOfTurn, cached);
        return r && json(res, 200, { ...r, candles: r.candles.slice(-n) });
      }
      if (!cached(m) && outOfTurn()) return;
      const r = end ? await getCandles(m.venue, m.sym, tf, len, { end }) : await chartCandles(m.venue, m.sym, tf, len);
      return json(res, 200, { ...r, candles: (r.candles || []).slice(-n) });
    }
    if (u.pathname === '/api/book' || u.pathname === '/api/trades') {
      const m = await known(q.venue, q.sym),
        mod = m && ADAPTERS[m.venue],
        book = u.pathname === '/api/book';
      if (!m) return json(res, 404, { error: 'no such market' });
      if (book && (!mod?.book || mod.meta.covers.book === false))
        return json(res, 200, { bids: [], asks: [], note: `${mod?.meta.name || m.venue} has no order book` });
      if (!book && !mod?.trades) return json(res, 200, []);
      if (outOfTurn()) return;
      return json(res, 200, await (book ? mod.book(m.sym) : mod.trades(m.sym)));
    }
    if (u.pathname === '/api/venues') return json(res, 200, venueList());
    if (u.pathname.startsWith('/logo/')) return serveLogo(decodeURIComponent(u.pathname.slice(6)), res);
    if (u.pathname === '/api/sessions') return json(res, 200, { ...sessionsSnapshot(), reports: reportsSoon() });
    if (u.pathname.startsWith('/go/')) {
      const venue = u.pathname.slice(4).replace(/[^a-z]/g, ''),
        join = q.join === '1',
        o = outbound(venue, { sym: q.sym || '', join });
      if (!o) return json(res, 404, { error: 'unknown venue' });
      if (['navigate', undefined].includes(req.headers['sec-fetch-mode'])) countClick(venue, o.referral, join); // somebody went there: a picture that points here did not
      res.writeHead(302, { location: o.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
      return res.end();
    }
    if (u.pathname === '/api/macro') return json(res, 200, macroSnapshot());
    if (u.pathname === '/api/predictions') return json(res, 200, predictions());
    if (u.pathname === '/api/predictions/live') return json(res, 200, predictionsSince(+q.since || 0));
    if (u.pathname === '/api/predictions/week') return json(res, 200, { id: q.id, h: await weekOf(q.id) });
    if (u.pathname === '/api/link') return json(res, 200, { url: publicLink() });
    if (u.pathname === '/api/clicks')
      return isOwner(req, q.token) ? json(res, 200, clickStats()) : json(res, 403, { error: 'owner only' });
    if (u.pathname === '/api/liqmap') {
      const m = find(q.k);
      if (!m) return json(res, 404, { error: 'no market' });
      const tf = tfOf(q.tf),
        ck = `${m.k}|${tf}`,
        hit = liqCache.get(ck);
      if (hit && Date.now() - hit.at < 60_000) return json(res, 200, hit.d);
      if (outOfTurn()) return;
      const r = await getCandles(m.venue, m.sym, tf, 600);
      const same = everywhere(m.base),
        oiTotal = same.reduce((a, x) => a + x.oi, 0);
      const vol = await volumeOf(m.base, tf),
        bias = longPart(same),
        d = liqModel(r.candles, {
          oiTotal,
          caps: capsOf(same),
          weights: vol ? new Map(vol.candles.map((c) => [c.time, c.volume])) : null,
          longBias: bias,
          known: knownOf(m.base),
        });
      liqCache.delete(ck);
      liqCache.set(ck, { at: Date.now(), d });
      if (liqCache.size > 60) liqCache.delete(liqCache.keys().next().value); // 100 KB each: the last sixty
      return json(res, 200, d);
    }
    if (u.pathname === '/api/bookcandles')
      return json(
        res,
        200,
        (await volumeOf(String(q.base || ''), tfOf(q.tf), Math.min(Math.max(+q.n || 600, 1), 1000))) || {
          candles: [],
          source: null,
        },
      );
    if (u.pathname === '/api/news') {
      const was = (base) => (a) => ({ ...a, px: priceOn(a.base || base, a.at / 1000) });
      if (q.all) return json(res, 200, { at: Date.now(), articles: feed(newsBases(), 80).map(was()) });
      const base = q.base ? String(q.base) : find(q.k)?.base;
      if (!base || !perps().some((m) => m.base === base))
        return json(res, 404, { articles: [], error: 'unknown asset' });
      const d = await newsFor(newsAsset(base));
      return json(res, 200, { ...d, base, articles: d.articles.map(was(base)) });
    }
    if (u.pathname === '/api/screener') return json(res, 200, screener());
    if (u.pathname === '/api/fundheat')
      return json(
        res,
        200,
        fundingHeat([24, 72, 168, 336].find((h) => h >= +q.h) || 72, String(q.base || '').slice(0, 24)),
      );
    if (u.pathname === '/api/ind') {
      const base = q.k?.startsWith('all:') && q.k.slice(4),
        m = base && everywhere(base).length ? { venue: 'all', base } : find(q.k),
        tf = tfOf(q.tf);
      return m
        ? json(
            res,
            200,
            await indicators(m, TF_SEC[tf], String(q.want || ''), Math.min(Math.max(+q.n || 600, 1), 1500), (v, s, n) =>
              getCandles(v, s, tf, n),
            ),
          )
        : json(res, 404, { error: 'no market' });
    }
    if (u.pathname === '/api/head') return json(res, 200, headOf(String(q.venue || '')));
    if (u.pathname === '/api/coinhist') return json(res, 200, await assetHist(String(q.base || ''), q.want));
    if (u.pathname === '/api/studies') return json(res, 200, studies());
    if (u.pathname === '/api/whales' && q.f != null)
      return json(res, 200, starsOf(String(q.f).toLowerCase().split(',').filter(isWallet).slice(0, 40)));
    if (u.pathname === '/api/whales')
      return json(
        res,
        200,
        q.base ? { ...whalesOf(String(q.base)), wait: waitsOf(String(q.base)) } : { ...whales(), wait: waits() },
      );
    if (u.pathname === '/api/waits') return json(res, 200, waitsOf(String(q.base || '')));
    if (u.pathname === '/api/wallet') {
      const w = await walletOf(q.a, { fills: q.fills === '1' });
      return w === 'wait'
        ? json(res, 429, { error: 'too many wallets in a minute' })
        : w
          ? json(res, 200, { ...w, now: Date.now() })
          : json(res, 404, { error: 'not an address' });
    }
    if (u.pathname === '/api/dexhist') return json(res, 200, dexHist());
    if (u.pathname === '/api/fundflips') return json(res, 200, fundFlips());
    if (u.pathname === '/api/fundhist')
      return json(
        res,
        200,
        await fundHist(
          String(q.k || '')
            .split(',')
            .filter(Boolean),
        ),
      );
    if (u.pathname === '/api/liqtotals') return json(res, 200, liqTotals());
    if (u.pathname === '/api/relstrength') return json(res, 200, relStrength(10, { 7: 168, 30: 720 }[q.days] || 24));
    if (u.pathname === '/api/past') {
      const b = String(q.base || '').slice(0, 24),
        kind = String(q.kind || ''),
        d = pastOf(b, kind, Number.isFinite(+q.ch1) ? +q.ch1 : null);
      if (kind === 'burst') d.mins = takenBy(b);
      if (kind === 'whales' || kind === 'big') d.mins = orders.minutesOf(b);
      return json(res, 200, d);
    }
    if (u.pathname === '/api/spot') {
      if (q.base) {
        await spotNow(true);
        return json(res, 200, spotOf(q.base));
      }
      const soon = await spotNow(false); // the last lists at once: the page asks again when the new ones are in
      return json(res, 200, { ...spotTable(q.on), soon });
    }
    if (u.pathname === '/api/coins') return json(res, 200, withOrders(assetStats()));
    if (u.pathname === '/api/hours') {
      const b = String(q.base || '').slice(0, 24);
      return json(res, 200, homeOf(b) ? await homeHours(b, +q.from, +q.to) : hoursFor(q.group, +q.from, +q.to));
    } // a Korean share follows Seoul, not New York
    if (u.pathname === '/api/stocks/since') return json(res, 200, since(getCandles));
    if (u.pathname === '/api/orders') return json(res, 200, await orders.recent());
    if (u.pathname === '/api/stocks') {
      freshQuotes();
      return json(res, 200, stocksSnapshot(true));
    }
    if (u.pathname === '/api/share') return json(res, 200, { row: await shareNow(String(q.base || '').slice(0, 24)) });
    if (chat && u.pathname === '/api/chat' && req.method === 'POST' && ownPage(req))
      return json(res, 200, await chat.post(ipOf(req), await readBody(req)));
    if (chat && u.pathname === '/api/chat/report' && req.method === 'POST' && ownPage(req))
      return json(res, 200, chat.report(ipOf(req), (await readBody(req)).id));
    // the owner's codes: read and written from a page open on this machine, nowhere else
    if (u.pathname === '/api/links' && req.method === 'POST') {
      if (!ownPage(req) || !atHome(req)) return json(res, 403, { error: 'only on the machine Prism runs on' });
      const b = await readBody(req),
        r = b.venue ? setLink(String(b.venue), b.code) : {};
      return json(res, 200, { ...r, links: linksInfo(), rows: ownerLinks() });
    }
    if (u.pathname === '/api/telegram' && req.method === 'POST') {
      if (!ownPage(req)) return json(res, 403, { error: 'not from here' });
      const who = { here: atHome(req), ip: netOf(ipOf(req)), via: !!req.headers['x-prism-via'] }; // read first: a body cut short closes the line it came on
      const r = await telegram(await readBody(req, 90_000), who);
      return r.down ? json(res, 502, { error: r.down }) : json(res, 200, r);
    }
    if (u.pathname === '/api/groups') return json(res, 200, GROUPS);
    if (u.pathname === '/api/hist') {
      const m = find(q.k);
      return json(
        res,
        200,
        m
          ? {
              n: m.hist.length,
              first: m.hist[0],
              last: m.hist[m.hist.length - 1],
              mid: m.mid,
              mark: m.mark,
              ts: m.ts,
              backfilled: m.backfilled,
              lent: m.lent,
            }
          : null,
      );
    }
    if (u.pathname === '/api/debug')
      return json(res, 200, {
        lanes: laneState(),
        hl: hlState(),
        tape: orders.state(),
        record: recordState(),
        large: whaleState(),
        waits: waitState(),
      });
    if (u.pathname === '/api/when') {
      const z = Math.round(+q.tz),
        off = z >= -12 && z <= 14 ? z : 0;
      return json(res, 200, q.base ? when(String(q.base), off) || { base: q.base } : whens(off));
    }
    if (u.pathname === '/api/state') return json(res, 200, marketState());
    if (u.pathname === '/api/network') return json(res, 200, networkSummary());
    if (u.pathname === '/api/health')
      return json(res, 200, {
        ok: true,
        up: Math.round(process.uptime()),
        viewers: clients.size,
        venues: Object.fromEntries(venueList().map((v) => [v.id, v.error ? `${v.state}: ${v.error}` : v.state])),
      });

    if (u.pathname.startsWith('/api/')) return json(res, 404, { error: 'unknown address' }); // not the page: a script would read it as an answer
    const dir = pubDir(req),
      abs = path.join(dir, path.extname(u.pathname) ? u.pathname : '/index.html');
    if (!abs.startsWith(dir + path.sep)) return json(res, 403, { error: 'forbidden' });
    // page files: an ETag so a browser that has the file gets a 304, and gzip when the browser accepts it
    const st = await fs.promises.stat(abs),
      gzOk = /\bgzip\b/.test(req.headers['accept-encoding'] || ''),
      isIndex = abs.endsWith('index.html');
    const tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`,
      zipIt = gzOk && /\.(m?js|css|html|svg|json)$/.test(abs);
    if (!isIndex && req.headers['if-none-match'] === tag) {
      res.writeHead(304, { etag: tag, 'cache-control': 'no-cache' });
      return res.end();
    }
    if (!isIndex) {
      const ck = `${abs}|${tag}|${zipIt}`;
      let hit = ZIPPED.get(ck);
      if (!hit) {
        const raw = await fs.promises.readFile(abs);
        hit = zipIt ? zlib.gzipSync(raw, { level: 9 }) : raw;
        ZIPPED.set(ck, hit);
        if (ZIPPED.size > 200) ZIPPED.delete(ZIPPED.keys().next().value);
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(abs)] || 'application/octet-stream',
        'cache-control': 'no-cache',
        etag: tag,
        vary: 'accept-encoding',
        ...(zipIt ? { 'content-encoding': 'gzip' } : {}),
      });
      return res.end(hit);
    }
    let body = await fs.promises.readFile(abs);
    // link previews (X, Telegram, Discord): absolute URLs built from the address Prism is reached at
    if (abs.endsWith('index.html')) {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).replace(
          /[^\w.:[\]-]/g,
          '',
        ),
        proto =
          /^https?$/.exec(req.headers['x-forwarded-proto'])?.[0] ||
          (/^(localhost|127\.)/.test(host) ? 'http' : 'https'),
        origin = `${proto}://${host}`;
      const lp = linkPreview(u.pathname, u.pathname.startsWith('/coin/') ? assetStats() : []),
        esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
        t = esc(lp.title),
        d = esc(lp.text);
      const og = `<meta name="description" content="${d}"><meta property="og:type" content="website"><meta property="og:url" content="${origin}${lp.path}"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="${origin}/og.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@onraxyz"><meta name="twitter:creator" content="@onraxyz"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${origin}/og.jpg">`;
      body = Buffer.from(
        body.toString().replace(
          '<head>',
          `<head>${og}<script type="application/json" id="start-data">${JSON.stringify({
            px: dayLine('BTC'),
            live: venueList()
              .filter((v) => v.state === 'live')
              .map((v) => v.id),
          })}</script>`,
        ),
      );
    }
    if (gzOk) {
      res.writeHead(200, {
        'content-type': MIME[path.extname(abs)] || 'text/html',
        'cache-control': 'no-cache',
        vary: 'accept-encoding',
        'content-encoding': 'gzip',
      });
      return res.end(zlib.gzipSync(body, { level: 6 }));
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(abs)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch (e) {
    if (
      ['ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE'].includes(e.code) ||
      e instanceof URIError
    )
      return json(res, 404, { error: 'not found' });
    // what went wrong is for the log: it can name a file of this machine
    console.warn('[http]', u.pathname.slice(0, 80), e.message);
    json(res, 502, { error: 'no answer for now' });
  }
};
// whatever a request does, the server stays up: an answer that fails half-way is cut, not thrown
const serve = (req, res) => {
  handler(req, res).catch((e) => {
    console.warn('[http]', req.url?.split('?')[0].slice(0, 80), e.message); // without what was asked: it can hold the address of a wallet
    res.destroy();
  });
};
/** the same stream by a WebSocket, for the pages of this Prism only: a browser lets any site open one */
const upgrade = (req, sock) => {
  sock.on('error', () => sock.destroy());
  if (!/^\/api\/stream(\?|$)/.test(req.url) || !ownPage(req))
    return sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  try {
    const free = seat(req);
    if (!free) return sock.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
    sock.on('close', free);
    const write = accept(req, sock);
    if (write) sock.on('close', join(req, write, sock));
  } catch (e) {
    console.warn('[stream]', e.message);
    sock.destroy();
  }
};
const door = () =>
  http
    .createServer(
      // a question begun and never finished is let go after fifteen seconds: Node holds it five minutes
      { requestTimeout: 15_000, shouldUpgradeCallback: (req) => /^websocket$/i.test(req.headers.upgrade || '') },
      serve,
    )
    .on('upgrade', upgrade); // any other upgrade offered is an ordinary request
/** kept once the page can be opened (bin/prism.mjs waits for it) */
export const ready = new Promise((ok) => {
  door()
    .on('error', (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Choose another one: PORT=3900` : e.message);
      process.exit(1);
    })
    .listen(PORT, HOST, () => {
      console.log(`Prism → http://localhost:${PORT}`);
      ok();
    });
});
if (fs.existsSync(RELEASE))
  door().listen(DEV_PORT, '127.0.0.1', () => console.log(`Prism (working files) → http://localhost:${DEV_PORT}`));
