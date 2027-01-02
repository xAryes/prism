// In-memory market state: one record per venue market with its live book, price history (1s),
// per-minute taker flow, recent trades and liquidations, plus per-venue health.
import fs from 'node:fs';
import { middle } from '../public/format.js';
import { normalise, now, sec } from './util.mjs';
import { classify, nameOf, hasLogo } from './taxonomy.mjs';
import { pack } from './livebook.mjs';
import { inData } from './config.mjs';

const HIST_SEC = 65 * 60; // live mids kept for the 5m / 30m / 1h windows (1s resolution)
const FLOW_MIN = 130; // minutes of taker flow kept per market
const TRADE_RING = 400; // recent trades kept per market
const BAND = 0.01; // depth band: ±1% around mid
const HOLE = 150; // seconds between two prices of a market after which nothing is said of what it did in between

export class VenueStatus {
  constructor(meta) {
    Object.assign(this, { kind: 'solana' }, meta);
    this.lastOk = 0;
    this.error = null;
    this.rtts = [];
    this.lags = [];
    this.wsLast = 0;
    this.wsUp = false;
    this.markets = 0;
    this.trades = 0;
    this.msgs = 0;
    this.msgWin = [];
    this.bookLags = [];
  }
  rtt(ms) {
    this.rtts.push(ms);
    if (this.rtts.length > 40) this.rtts.shift();
  }
  lag(ms) {
    if (ms >= 0 && ms < 120000) {
      this.lags.push(ms);
      if (this.lags.length > 200) this.lags.shift();
    }
  }
  bookLag(ms) {
    if (ms >= 0 && ms < 120000) {
      this.bookLags.push(ms);
      if (this.bookLags.length > 200) this.bookLags.shift();
    }
  }
  msg() {
    this.msgs++;
  }
  ok() {
    this.lastOk = now();
    this.error = null;
  }
  fail(e) {
    this.error = String(e?.message || e).slice(0, 160);
  }
  summary() {
    const p = (a, q) => {
      if (!a.length) return null;
      const s = [...a].sort((x, y) => x - y);
      return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))]);
    };
    const age = this.lastOk ? now() - this.lastOk : null,
      told = this.priceAt ? now() - this.priceAt : 0,
      late = this.staleMs || 120000; // told: a venue may answer and give no price any more
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      design: this.design,
      rateKind: this.rateKind,
      covers: this.covers,
      liqs: this.liqs,
      url: this.url,
      markets: this.markets,
      trades: this.trades,
      msgRate: this.msgRate || 0,
      rttP50: p(this.rtts, 0.5),
      rttP95: p(this.rtts, 0.95),
      lagP50: p(this.lags, 0.5),
      lagP95: p(this.lags, 0.95),
      bookLagP50: p(this.bookLags, 0.5),
      wsUp: this.wsUp,
      wsAge: this.wsLast ? now() - this.wsLast : null,
      age,
      error: this.error,
      state: !this.lastOk ? 'connecting' : age > late || told > late ? 'stale' : 'live',
      totals: this.totals || null,
    };
  }
}
// messages per second per venue, measured over 5s
setInterval(() => {
  for (const v of venues.values()) {
    v.msgRate = (v.msgs - (v._m || 0)) / 5;
    v._m = v.msgs;
  }
}, 5000);

export const headHist = [],
  headHistX = [];
const headRaw = []; // what the header's curves show (the Solana venues, then every venue), and the samples behind them, venue by venue
export const venues = new Map(); // id → VenueStatus
export const markets = new Map(); // "venue:SYM" → market, on the Solana venues
// the perps of the DEXs outside Solana, and spot markets, are kept apart: every record built on `markets` (funding history, five-minute steps)
// is about the Solana venues and stays so. find() looks everywhere
export const xm = new Map(),
  spot = new Map();
export const find = (k) => markets.get(k) || xm.get(k) || spot.get(k);
export const session = { start: now(), vol: 0, buys: 0, sells: 0, trades: 0, largest: null, liq: 0, liqN: 0 };
const globalFlow = new Map(); // minute → { b, s, n, lb, ls }
const venueFlow = new Map(); // venue → (minute → { b, s, n })
const xFlow = new Map(); // the same as globalFlow, for the DEXs outside Solana
const pendingFlow = new Map(); // market key → saved minutes, applied when the market appears
const pendingHist = new Map(); // market key → saved price history
const pendingDay = new Map(); // market key → saved 24h line and references
export const liqs = []; // recent liquidations, newest last
const listeners = { trade: new Set() };
export const onTrade = (fn) => {
  listeners.trade.add(fn);
  return () => listeners.trade.delete(fn);
};

export function key(venue, sym) {
  return `${venue}:${sym}`;
}

/** Prices and rates older than five minutes are left out of medians and averages (open interest stays: the positions are still there). An exchange read
 *  seldom while nobody looks has the time it is given then. */
export const isFresh = (m) => now() - m.ts < Math.max(300_000, venues.get(m.venue)?.staleMs || 0);

// ---------- the market that stands for an asset ----------
/** The DEXs whose price stands for an asset, the deepest first (the last one publishes no candles). */
export const LEADS = ['hyperliquid', 'aster', 'lighter', 'grvt', 'edgex', 'extended', 'nado', 'gmx', 'variational'];
const RANK = new Map(LEADS.map((v, i) => [v, i])),
  size = (m) => (m.oi || 0) + (m.vol24 || 0);
/** Of the markets given, the one whose price is the asset's: the first of LEADS that holds a fair part of it, a tenth at least of its largest market.
 *  Without one, a Solana venue: an order book before a pool, then the most open interest. The same rule as lead() in public/coins.js. */
/** A market with quotes, or one of a DEX whose books are at rest: they come back with the first page that opens. */
export const quoted = (m) => m.spread != null || !!venues.get(m.venue)?.rest;
export function leadOf(ms) {
  let top = 0,
    best = null,
    at = Infinity;
  for (const m of ms) top = Math.max(top, size(m));
  for (const m of ms) {
    if (!((m.mid ?? m.mark) > 0)) continue;
    const r =
      (m.x ? (RANK.get(m.venue) ?? 35) + (size(m) < top * 0.1 ? 100 : 0) : quoted(m) ? 40 : 90) +
      (isFresh(m) ? 0 : 400);
    if (r < at || (r === at && (m.oi || 0) > (best.oi || 0))) {
      at = r;
      best = m;
    }
  }
  return best;
}
/** what one coin of an asset is worth on the DEX that leads, given by index.mjs: its quotes come every three seconds */
let leading = null;
export const measureWith = (f) => {
  leading = f;
};
/** Is this price the one of now? A quote stands until the next one while its venue talks; a pool's price is asked for every few seconds. */
const isNow = (m) => now() - m.ts < 15_000 || (m.bid != null && now() - (venues.get(m.venue)?.quoteAt || 0) < 15_000);
/** What one coin of an asset is worth right now where its price is led (or on the venue given), null when nobody says it at this moment. */
export function livePrice(base, venue) {
  const p = leading?.(base, venue);
  if (p) return p;
  const ms = [];
  for (const m of markets.values()) if (m.base === base && (!venue || m.venue === venue)) ms.push(m);
  const m = leadOf(ms);
  return m && isNow(m) ? (m.mid ?? m.mark) / (m.mult || 1) : null;
}
/** the price a pool is measured against at the very moment its own is read: the leading exchange's, else the one of Solana's leading order book */
function bookPrice(base) {
  const p = leading?.(base);
  if (p) return p;
  const ms = [];
  for (const m of markets.values()) if (m.base === base && m.spread != null) ms.push(m);
  const m = leadOf(ms);
  return m && isNow(m) ? (m.mid ?? m.mark) / (m.mult || 1) : null;
}

/** Insert or update a market snapshot coming from a venue poll or stream. */
export function upsert(venue, sym, snap) {
  const k = key(venue, sym);
  let m = markets.get(k);
  if (!m) {
    if (OPEN.get(venue)?.has(sym) === false) return null; // a late message of a market that has closed
    const { base, mult } = normalise(sym);
    m = {
      k,
      venue,
      sym,
      base,
      mult,
      ...classify(base),
      mid: null,
      mark: null,
      oracle: null,
      prev24: null,
      ch24: null,
      vol24: null,
      oi: null,
      oiLong: null,
      oiShort: null,
      rate1h: null,
      maxLev: null,
      ts: 0,
      bid: null,
      ask: null,
      book: null,
      bookV: 0,
      spread: null,
      depth: null,
      imb: null,
      hist: pendingHist.get(k) || [],
      h24: [],
      flow: pendingFlow.get(k) || new Map(),
      trades: [],
      liqs: [],
      candles1m: new Map(),
      backfilled: false,
      oiHist: [],
    };
    markets.set(k, m);
    const day = pendingDay.get(k);
    if (day && day.h24?.length && day.h24[day.h24.length - 1][0] > sec() - 7200)
      Object.assign(m, { h24: day.h24, ref24: day.ref24 });
  }
  if (typeof snap.ch24 === 'number' && Number.isFinite(snap.ch24)) m.ownCh24 = now();
  for (const [f, v] of Object.entries(snap))
    if (v !== undefined && v !== null && !(typeof v === 'number' && !Number.isFinite(v))) m[f] = v;
  if (snap.oi != null) {
    const t = sec(),
      last = m.oiHist[m.oiHist.length - 1];
    if (!last || t - last[0] >= 60) {
      m.oiHist.push([t, snap.oi]);
      if (m.oiHist.length > 90) m.oiHist.shift();
    } else last[1] = snap.oi;
  }
  const px = m.mid ?? m.mark;
  if (px) {
    if ((snap.mid ?? snap.mark) != null && venues.get(venue)?.covers?.book === false) {
      const p = bookPrice(m.base);
      if (p) {
        m.gap = px / m.mult / p - 1;
        m.gapAt = now();
      } else if (now() - (m.gapAt || 0) > 180_000) m.gap = null;
    }
    if (snap.mid != null || snap.mark != null) {
      m.ts = now();
      const v = venues.get(venue);
      if (v) v.priceAt = m.ts;
    } // when its price was last told: open interest alone does not make an old price new
    const t = sec();
    const last = m.hist[m.hist.length - 1];
    if (!last || t > last[0]) m.hist.push([t, px]);
    else last[1] = px;
    while (m.hist.length && m.hist[0][0] < t - HIST_SEC) m.hist.shift();
    // the 24h line moves with live prices (one point an hour), so the price 24 hours ago is always read from it fresh
    if (m.h24.length) {
      const hr = Math.floor(t / 3600) * 3600,
        l = m.h24[m.h24.length - 1];
      if (l[0] < hr) {
        m.h24.push([hr, px]);
        while (m.h24.length && m.h24[0][0] < t - 93600) m.h24.shift();
      } else if (l[0] === hr) l[1] = px;
      if (!m.ref24At || t - m.ref24At >= 60) {
        m.ref24 = dayAgo(m.h24, t);
        m.ref24At = t;
      }
    }
    if (!says24(m)) m.ch24 = m.ref24 ? px / m.ref24 - 1 : m.prev24 ? px / m.prev24 - 1 : null;
  }
  return m;
}

/** The venue gives its own rolling 24 h change: it stands while it is said. */
const says24 = (m) => m.ownCh24 && now() - m.ownCh24 < 150_000;
/** The price 24 hours before second t, read between the two hourly closes around that moment ([[start of the hour, its close], …]). Null when one
 *  of them is missing: the machine slept then, or the market is younger than a day. */
function dayAgo(h, t) {
  const at = t - 86400;
  for (let i = 0; i < h.length - 1; i++) {
    const a = h[i][0] + 3600,
      b = h[i + 1][0] + 3600;
    if (a <= at && at < b) return b - a > 3600 ? null : h[i][1] + (h[i + 1][1] - h[i][1]) * ((at - a) / 3600);
  }
  return null;
}
/** What a market is worth: the middle of its best quotes while they are close (0.6% at most), else its mark price. In a thin book the middle of
 *  two distant quotes is further from the other exchanges than the mark is, and a last trade can be hours old (measured on five of them). */
export const midOf = (bid, ask, mark, last) =>
  bid > 0 && ask >= bid && (ask / bid < 1.006 || !(mark > 0))
    ? (bid + ask) / 2
    : mark > 0
      ? mark
      : last > 0
        ? last
        : undefined;
/** The prices of the last day, one every five minutes ([[seconds, price], …], oldest first), for a market whose exchange does not say what it was worth 24 hours ago. */
export function setDay(m, pts, px = m.mid ?? m.mark) {
  m.day = null;
  if (!pts.length || !px) return;
  m.day = [...pts.sort((a, b) => a[0] - b[0]), [sec(), px]]; // edgeX gives the newest first
  dayStep(m, px);
  m.dirty = true;
}
/** One more price of that market: m.ch24 becomes its change over 24 hours exactly, null while its first day is not over. */
export function dayStep(m, px) {
  const t = sec(),
    d = m.day,
    l = d[d.length - 1],
    at = t - 86400;
  if (t - l[0] > 2400) {
    m.day = m.ch24 = null;
    m.dayAt = 0;
    return;
  } // nothing was read for a while (the machine slept): its candles are asked again
  if (t - l[0] >= 300) d.push([t, px]);
  while (d.length > 2 && d[1][0] <= at) d.shift();
  const [a, b] = d;
  m.ch24 = a[0] <= at && b[0] > at ? px / (a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0])) - 1 : null;
}

/** One market of a DEX outside Solana (or a spot one, in `to`). who: { base, mult } found by exchanges/assets.mjs. Prices are kept every ten seconds. */
export function upsertX(venue, sym, who, snap, to = xm) {
  const k = key(venue, sym);
  let m = to.get(k);
  if (!m || m.base !== who.base) {
    m = {
      k,
      venue,
      sym,
      x: true,
      base: who.base,
      mult: who.mult,
      mid: null,
      mark: null,
      oracle: null,
      ch24: null,
      vol24: null,
      oi: null,
      rate1h: null,
      maxLev: null,
      ts: 0,
      bid: null,
      ask: null,
      spread: null,
      depth: null,
      imb: null,
      book: null,
      bookV: 0,
      hist: [],
      h24: [],
      trades: [],
      flow: pendingFlow.get(k) || new Map(),
      ct: 1,
      dirty: true,
    };
    to.set(k, m);
  }
  for (const f in snap) {
    const v = snap[f];
    if (v === undefined || m[f] === v) continue;
    m[f] = v;
    m.dirty = true;
  }
  if (snap.oi != null) {
    const t = sec(),
      h = (m.oiHist ||= []);
    if (!h.length || t - h[h.length - 1][0] >= 300) {
      h.push([t, snap.oi]);
      while (h[0][0] < t - 3900) h.shift();
    }
  }
  if (snap.bid !== undefined) m.spread = m.bid && m.ask ? (m.ask - m.bid) / ((m.ask + m.bid) / 2) : null;
  const px = m.mid ?? m.mark;
  if (!px) return m;
  const t = sec(),
    last = m.hist[m.hist.length - 1];
  m.ts = now();
  if (m.open24 > 0) m.ch24 = px / m.open24 - 1;
  else if (m.day) dayStep(m, px); // the day's change is the one of the price shown, not of the last trade
  if (!last || t >= last[0] + 10) {
    m.hist.push([t, px]);
    while (m.hist[0][0] < t - HIST_SEC) m.hist.shift();
  } else last[1] = px;
  if (m.h24.length) {
    const hr = Math.floor(t / 3600) * 3600,
      l = m.h24[m.h24.length - 1];
    if (l[0] < hr) {
      m.h24.push([hr, px]);
      while (m.h24[0][0] < t - 93600) m.h24.shift();
    } else if (l[0] === hr) l[1] = px;
  }
  return m;
}

/** Best bid / ask from a top-of-book stream. */
export function setBbo(venue, sym, bid, ask, t) {
  const m = find(key(venue, sym));
  if (!m || !(bid > 0) || !(ask > 0) || ask < bid) return;
  m.bid = bid;
  m.ask = ask;
  m.spread = (ask - bid) / ((ask + bid) / 2);
  const v = venues.get(venue);
  if (v) {
    v.quoteAt = now();
    if (t) v.bookLag(now() - t);
  }
  if (m.x) {
    m.dirty = true;
    upsertX(venue, sym, m, { mid: midOf(bid, ask, m.mark) }, xm.has(m.k) ? xm : spot);
  } else upsert(venue, sym, { mid: midOf(bid, ask, m.mark) });
}

// ---------- markets that open and close ----------
const GONE = new Set(),
  OPEN = new Map();
/** A market left: its row goes away on every page. */
export const leave = (k) => {
  GONE.add(k);
};
/** Keys of the markets that left since the last call. */
export const gone = () => {
  const g = [...GONE];
  GONE.clear();
  return g;
};
/** The markets a venue says are open: the rows of those that closed leave. Returns { syms, added }: the list to keep, and what opened since the last
 *  time, whose trades and books are still to be followed. A list cut by half at once is an answer gone wrong, not thirty closings: the last one stands. */
export function roster(venue, syms) {
  const had = OPEN.get(venue);
  if (had && syms.length < had.size / 2) return { syms: [...had], added: [] };
  const open = new Set(syms);
  OPEN.set(venue, open);
  for (const [k, m] of markets)
    if (m.venue === venue && !open.has(m.sym)) {
      markets.delete(k);
      leave(k);
    }
  return { syms, added: had ? syms.filter((s) => !had.has(s)) : [] };
}

/** A venue whose quotes have stopped keeps no bid, ask, spread or depth: its price goes back to what its polls say, so an old
 *  quote never reads as a gap with the others. One market that stands still on a venue that talks keeps its quote. */
const QUOTE_MS = 45_000;
export function dropOldQuotes(t = now()) {
  let n = 0;
  for (const m of markets.values()) {
    // the quotes of the other DEXs come with each reading of their lists
    if ((m.bid == null && m.spread == null) || t - (venues.get(m.venue)?.quoteAt || 0) < QUOTE_MS) continue;
    Object.assign(m, {
      bid: null,
      ask: null,
      spread: null,
      depth: null,
      depthPartial: undefined,
      imb: null,
      mid: null,
    });
    n++;
  }
  return n;
}
setInterval(dropOldQuotes, 10_000);

/** Full book snapshot ([[price, size]], best first). Derives spread, depth within ±1% and imbalance. */
export function setBook(venue, sym, bids, asks, t) {
  const m = find(key(venue, sym));
  if (!m || !bids?.length || !asks?.length) return;
  const bb = bids[0][0],
    ba = asks[0][0],
    mid = (bb + ba) / 2;
  m.book = { bids: pack(bids, 'bid', mid), asks: pack(asks, 'ask', mid), t: t || now(), rx: now() };
  m.whole = [bids, asks, mid];
  m.bookV++;
  m.steps = null;
  let bd = 0,
    ad = 0;
  for (const [p, q] of bids) {
    if (p < mid * (1 - BAND)) break;
    bd += p * q;
  }
  for (const [p, q] of asks) {
    if (p > mid * (1 + BAND)) break;
    ad += p * q;
  }
  // if the published book ends inside the band, the figure is a floor
  const partial = bids[bids.length - 1][0] > mid * (1 - BAND) || asks[asks.length - 1][0] < mid * (1 + BAND);
  m.depth = bd + ad;
  m.depthPartial = partial;
  m.imb = bd + ad > 0 ? bd / (bd + ad) : null;
  setBbo(venue, sym, bb, ba, t);
}

/** A book nobody follows any more says nothing of now: with it go the depth and the balance of its two sides. */
export function dropBook(m) {
  Object.assign(m, {
    book: null,
    whole: null,
    steps: null,
    depth: null,
    depthPartial: undefined,
    imb: null,
    dirty: true,
  });
}
/** The books of a DEX are at rest (nobody looks) or followed again. At rest its markets keep no quote: their prices come from its other feeds. */
export function restBooks(venue, rest) {
  const v = venues.get(venue);
  if (v) v.rest = rest;
  if (!rest) return;
  for (const m of markets.values())
    if (m.venue === venue && m.book) {
      dropBook(m);
      m.bid = m.ask = m.spread = null;
    }
}
/** A market's book at the price step a page picked (none: each price as it is). */
export function bookAt(m, step) {
  if (!step || !m.whole) return m.book;
  const [b, a, mid] = m.whole;
  return ((m.steps ||= {})[step] ||= {
    bids: pack(b, 'bid', mid, step),
    asks: pack(a, 'ask', mid, step),
    top: [b[0][0], a[0][0]],
    t: m.book.t,
    rx: m.book.rx,
  });
}

// ---------- the last hour, and its holes ----------
// The machine sleeps, a feed stops, a list is read seldom while nobody looks: minutes without a price. Nothing is guessed there: a change over 5, 30 or
// 60 minutes is told when a price was read around that moment, else not at all. The missing minutes come back from the market's own candles
// (seedHistory, seedHour) or, before that, from the same asset elsewhere (seedFromPeers).
/** What the market was worth at second t: the last price before it, or a point between the two around it when they are far apart. */
function priceAt(m, t) {
  const h = m.hist;
  if (!h.length || h[0][0] > t + 30) return null;
  if (h[0][0] > t) return h[0][1];
  let lo = 0,
    hi = h.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (h[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = h[lo],
    b = h[lo + 1],
    gap = (b ? b[0] : sec()) - a[0];
  if (gap > HOLE) return null;
  return !b || gap <= 15 ? a[1] : a[1] + (b[1] - a[1]) * Math.max(0, (t - (t % 10) - a[0]) / gap); // by steps of ten seconds: a row that says nothing new is not sent again
}
/** The same for whoever asks from outside: null when nothing was read around that moment, or when it is more than an hour ago. */
export const priceThen = (m, t) => (t >= sec() - 2 ? (m.mid ?? m.mark) : priceAt(m, t));
/** What one coin of an asset was worth at a moment (ms) of the last hour, on the market that leads it; null when nobody read it around then. */
export function leadThen(base, at) {
  const ms = [];
  for (const l of [markets, xm]) for (const m of l.values()) if (m.base === base) ms.push(m);
  const m = leadOf(ms),
    p = m && priceThen(m, Math.round(at / 1000));
  return p > 0 ? +(p / (m.mult || 1)).toPrecision(7) : null;
}
/** Does the last hour miss some minutes? own: those lent by another market count as missing. */
export function holed(m, own = false, t = sec()) {
  let at = t - 3600;
  for (const p of m.hist) {
    if (own && p[2]) continue;
    if (p[0] - at > HOLE) return true;
    if (p[0] > at) at = p[0];
  }
  return t - at > HOLE;
}
/** Does the hourly line of the day miss an hour? */
export const dayHoled = (m, t = sec()) =>
  !m.h24.length || t - m.h24[m.h24.length - 1][0] > 7200 || m.h24.some((p, i) => i && p[0] - m.h24[i - 1][0] > 3600);
/** Prices ([[seconds, price], …], oldest first) go where the last hour has none. lent: they come from another market of the asset, and leave when the market's own arrive. */
function fill(m, pts, lent = false) {
  const t = sec(),
    was = lent ? m.hist : m.hist.filter((p) => !p[2]),
    add = [];
  let i = 0;
  for (const [at, px] of pts) {
    if (!(px > 0) || at < t - HIST_SEC || at > t) continue;
    while (i < was.length && was[i][0] < at - 45) i++;
    if (!(was[i]?.[0] <= at + 45)) add.push(lent ? [at, px, 1] : [at, px]);
  }
  m.hist = add.length ? [...was, ...add].sort((a, b) => a[0] - b[0]) : was;
  if (!lent) m.lent = 0;
}
/** The last hour (m1) and the last day (h24) of a Solana venue's market, from its candles: at the start, and again after a hole. The mark where a candle has one:
 *  its last trade was at the bid or at the ask, which on a thin book is further than the price goes in an hour. */
export function seedHistory(m, m1, h24) {
  const t = sec(),
    hr = Math.floor(t / 3600) * 3600,
    l = [],
    end = (c) => c.mark || c.close;
  if (m1?.length)
    fill(
      m,
      m1.map((c) => [c.time + 59, end(c)]),
    );
  for (const c of h24 || [])
    if (c.time > t - 100_800 && c.time <= hr) {
      if (!l.length) l.push([c.time - 3600, c.markOpen || (c.open ?? c.close)]); // the hour before the first candle closed where that one opened
      while (c.time - l[l.length - 1][0] > 3600) l.push([l[l.length - 1][0] + 3600, l[l.length - 1][1]]);
      l.push([c.time, end(c)]); // an hour without a trade keeps the price before it
    }
  if (l.length) {
    while (l[l.length - 1][0] < hr) l.push([l[l.length - 1][0] + 3600, l[l.length - 1][1]]);
    m.h24 = l;
    m.ref24 = dayAgo(l, t);
    m.ref24At = t;
    const px = m.mid ?? m.mark;
    if (px && m.ref24 && !says24(m)) m.ch24 = px / m.ref24 - 1;
  }
  m.backfilled = true;
  m.filledAt = now();
}
/** The last hour of a DEX's market, from its own one-minute candles. */
export function seedHour(m, cs) {
  fill(
    m,
    cs.map((c) => [c.time + 59, c.close]),
  );
  m.dirty = true;
}

/** Record one taker trade. side: 'buy' | 'sell' (taker side). liq: liquidation fill. */
export function addTrade(venue, sym, tr) {
  const m = markets.get(key(venue, sym));
  if (!m || !Number.isFinite(tr.p)) return;
  const v = venues.get(venue);
  if (v) {
    v.trades++;
    if (tr.t) v.lag(now() - tr.t);
  }
  const usd = tr.usd ?? tr.p * tr.q;
  const t = { ...tr, usd, venue, sym, base: m.base, rx: now() };
  m.trades.push(t);
  if (m.trades.length > TRADE_RING) m.trades.shift();

  const minute = Math.floor((tr.t || now()) / 60000);
  if (!venueFlow.has(venue)) venueFlow.set(venue, new Map());
  for (const store of [m.flow, globalFlow, venueFlow.get(venue)]) {
    let b = store.get(minute);
    if (!b) {
      b = { b: 0, s: 0, n: 0, lb: 0, ls: 0 };
      store.set(minute, b);
    }
    if (tr.side === 'buy') b.b += usd;
    else b.s += usd;
    if (tr.liq) {
      if (tr.side === 'buy') b.lb += usd;
      else b.ls += usd;
      b.ln = (b.ln || 0) + 1;
    }
    b.n++;
    for (const mm of store.keys()) {
      if (mm < minute - FLOW_MIN) store.delete(mm);
      else break;
    }
  }
  if (tr.liq) {
    m.liqs.push(t);
    if (m.liqs.length > 100) m.liqs.shift();
    liqs.push(t);
    if (liqs.length > 500) liqs.shift();
    session.liq += usd;
    session.liqN++;
  }
  const cm = Math.floor((tr.t || now()) / 60000) * 60;
  let c = m.candles1m.get(cm);
  if (!c) {
    c = { time: cm, open: tr.p, high: tr.p, low: tr.p, close: tr.p, volume: 0 };
    m.candles1m.set(cm, c);
    if (m.candles1m.size > 1500) m.candles1m.delete(m.candles1m.keys().next().value);
  }
  c.high = Math.max(c.high, tr.p);
  c.low = Math.min(c.low, tr.p);
  c.close = tr.p;
  c.volume += usd;

  session.vol += usd;
  session.trades++;
  if (tr.side === 'buy') session.buys += usd;
  else session.sells += usd;
  if (!session.largest || usd > session.largest.usd)
    session.largest = { usd, side: tr.side, base: m.base, venue, t: tr.t || now() };
  for (const fn of listeners.trade) fn(t);
}

/** Every trade of a DEX outside Solana: into the minutes of its market, of its venue, and of them all. */
export function addFlowX(m, t, usd) {
  const minute = Math.floor((t.t || now()) / 60000),
    v = venues.get(m.venue);
  if (v) {
    v.trades++;
    if (t.t) v.lag(now() - t.t);
  }
  if (!venueFlow.has(m.venue)) venueFlow.set(m.venue, new Map());
  for (const st of [m.flow, xFlow, venueFlow.get(m.venue)]) {
    let b = st.get(minute);
    if (!b) {
      st.set(minute, (b = { b: 0, s: 0, n: 0, lb: 0, ls: 0 }));
      for (const k of st.keys()) {
        if (k < minute - FLOW_MIN) st.delete(k);
        else break;
      }
    }
    b[t.side === 'buy' ? 'b' : 's'] += usd;
    b.n++;
  }
  m.flowNew = true;
}
// a row says its new flow every three seconds at most, and once more when the minutes have moved on without a trade
let flowTick = 0;
setInterval(() => {
  const all = ++flowTick % 10 === 0;
  for (const m of xm.values())
    if (m.flowNew || (all && m.flow.size)) {
      m.flowNew = false;
      m.dirty = true;
    }
}, 3000);
/** A trade on a market somebody has open there: it goes to that page. */
export function addTradeX(venue, sym, tr) {
  const m = find(key(venue, sym));
  if (!m || !Number.isFinite(tr.p)) return;
  const t = { ...tr, usd: tr.p * tr.q, venue, sym, base: m.base, rx: now() };
  m.trades.push(t);
  if (m.trades.length > TRADE_RING) m.trades.shift();
  for (const fn of xListeners) fn(t);
}
const xListeners = new Set();
export const onTradeX = (fn) => {
  xListeners.add(fn);
};
/** One position is often closed in several pieces at once: in a list they are one line. */
export function intoLiqs(list, t) {
  for (let i = list.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
    const x = list[i];
    if (x.venue === t.venue && x.sym === t.sym && x.side === t.side && Math.abs((x.t || x.rx) - (t.t || t.rx)) < 1000) {
      x.q += t.q;
      x.usd += t.usd;
      x.n = (x.n || 1) + (t.n || 1);
      if (x.q > 0 && t.p > 0) x.p += (t.p - x.p) * (t.q / x.q);
      return;
    }
  }
  list.push({ ...t });
}
/** A forced close on a DEX outside Solana: kept with the last ones, and by the minute for the hour's total. */
export const liqsX = [];
const liqMin = new Map(),
  liqBy = new Map(),
  liqListeners = new Set();
export const onLiqX = (fn) => {
  liqListeners.add(fn);
};
export function addLiqX(m, tr) {
  const t = { ...tr, venue: m.venue, sym: m.sym, base: m.base, liq: true, rx: now() };
  intoLiqs(liqsX, t);
  if (liqsX.length > 600) liqsX.shift();
  if (!liqBy.has(m.venue)) liqBy.set(m.venue, new Map());
  const mm = Math.floor((tr.t || now()) / 60000);
  for (const M of [liqMin, liqBy.get(m.venue)]) {
    const b = M.get(mm) || { l: 0, s: 0, n: 0 };
    b[tr.side === 'sell' ? 'l' : 's'] += tr.usd;
    b.n++;
    M.set(mm, b);
    for (const k of M.keys()) {
      if (k < mm - 90) M.delete(k);
      else break;
    }
  }
  for (const fn of liqListeners) fn(t);
}

function flowWindow(flow, mins, offset = 0) {
  const cur = Math.floor(now() / 60000);
  let b = 0,
    s = 0,
    n = 0,
    l = 0;
  for (let mm = cur - offset - mins + 1; mm <= cur - offset; mm++) {
    const x = flow.get(mm);
    if (x) {
      b += x.b;
      s += x.s;
      n += x.n;
      l += x.lb + x.ls;
    }
  }
  return { b, s, n, l };
}

const flowCovered = (m) => venues.get(m.venue)?.covers?.flow;
// Minutes this server has been watching. Saved with the flow, so a restart keeps the last 90 minutes.
const covered = new Set();
const markCovered = () => covered.add(Math.floor(now() / 60000));
markCovered();
let tick = now(),
  woke = tick;
setInterval(() => {
  const t = now();
  if (t - tick > HOLE * 1000) {
    woke = t;
    console.log(`[awake] nothing was read for ${Math.round((t - tick) / 60_000)} minutes`);
  }
  tick = t;
  markCovered();
}, 5000);
/** Since when this server has run without a break: its start, or the last time the machine woke. */
export const awakeSince = () => woke;
/** How many of these minutes (both ends included) this server was awake for. */
export const heardMins = (a, b) => {
  let n = 0;
  for (let mm = a; mm <= b; mm++) if (covered.has(mm)) n++;
  return n;
};
/** First minute of the unbroken covered stretch that ends now. */
function coverStart() {
  let mm = Math.floor(now() / 60000);
  while (covered.has(mm - 1)) mm--;
  return mm;
}
const sessionMin = coverStart;

function flowStats(m, mins) {
  if (!flowCovered(m)) return null;
  const w = flowWindow(m.flow, mins);
  const prev = flowWindow(m.flow, mins, mins);
  const cur = Math.floor(now() / 60000);
  const havePrev = cur - 2 * mins + 1 >= sessionMin();
  return {
    net: w.b - w.s,
    buy: w.b + w.s > 0 ? w.b / (w.b + w.s) : null,
    n: w.n,
    vol: w.b + w.s,
    b: w.b,
    s: w.s,
    liq: w.l,
    accel: havePrev && prev.b + prev.s > 0 ? (w.b + w.s) / (prev.b + prev.s) : null,
    partial: cur - mins + 1 < sessionMin(),
  };
}

const r = (v, d = 6) => (v == null || !Number.isFinite(v) ? null : +v.toPrecision(d));
/** Mark against oracle. A price that stopped two minutes ago says nothing about the gap now. */
const basisOf = (m) => (m.mark && m.oracle && !(now() - m.ts > 120_000) ? r(m.mark / m.oracle - 1, 3) : null);

/** What $10K pays to the book both ways (costs.mjs), while the reading is not too old: a share of the $10K, -1 when the book holds less */
export const TEN_MS = 3 * 3600_000;
const tenOf = (m) => (m.tenAt && now() - m.tenAt < TEN_MS ? (m.ten < 0 ? -1 : r(m.ten, 3)) : undefined);
/** How positions changed in an hour, the price's own move taken out: open interest is told in dollars. was: [when, $] about an hour ago */
function heldHour(m, was, px, t) {
  const p = m.oi && was?.[1] && was[0] <= t - 3300 ? priceAt(m, was[0]) : null;
  return p && px ? r((m.oi / was[1]) * (p / px) - 1, 3) : null;
}
/** One table row. Rounded so unchanged markets serialise identically and drop out of the delta. */
export function row(m) {
  const t = sec();
  const px = m.mid ?? m.mark;
  const p5 = priceAt(m, t - 300),
    p30 = priceAt(m, t - 1800),
    p60 = priceAt(m, t - 3600);
  const o60 = m.oiHist?.find((x) => x[0] >= t - 3600); // a market can have a price before its open interest was ever read
  return {
    k: m.k,
    venue: m.venue,
    sym: m.sym,
    base: m.base,
    mult: m.mult,
    cat: m.cat,
    group: m.group,
    name: nameOf(m.base),
    logo: hasLogo(m.base) || undefined,
    mid: r(px, 8),
    mark: r(m.mark, 8),
    oracle: r(m.oracle, 8),
    bid: r(m.bid, 8),
    ask: r(m.ask, 8),
    ch5: px && p5 ? r(px / p5 - 1, 4) : null,
    ch30: px && p30 ? r(px / p30 - 1, 4) : null,
    ch1h: px && p60 ? r(px / p60 - 1, 4) : null,
    ch24: r(m.ch24, 4),
    spread: r(m.spread, 3),
    depth: r(m.depth, 4),
    depthPartial: m.depthPartial || undefined,
    imb: r(m.imb, 3),
    basis: basisOf(m),
    f5: flowStats(m, 5),
    f30: flowStats(m, 30),
    vol24: r(m.vol24, 5),
    oi: r(m.oi, 5),
    oiCh1h: heldHour(m, o60, px, t),
    oiLong: r(m.oiLong, 5),
    oiShort: r(m.oiShort, 5),
    rate1h: r(m.rate1h, 4),
    next1h: m.next1h != null ? r(m.next1h, 4) : undefined,
    maxLev: m.maxLev,
    pool: m.pool,
    ten: tenOf(m),
    ts: m.ts,
    gap: m.gap == null ? undefined : +m.gap.toFixed(6),
  };
}

/** One row of a DEX outside Solana. What belongs to the asset (name, kind, logo) is sent once for all its rows: see assetsOf(). */
export function rowX(m) {
  const t = sec(),
    px = m.mid ?? m.mark,
    p5 = priceAt(m, t - 300),
    p60 = priceAt(m, t - 3600);
  return {
    k: m.k,
    base: m.base,
    mult: m.mult === 1 ? undefined : m.mult,
    mid: r(px, 8),
    mark: m.venue === 'hyperliquid' ? r(m.mark, 8) : undefined, // the price it liquidates on: for the positions of an account
    bid: r(m.bid, 8),
    ask: r(m.ask, 8),
    ch5: px && p5 ? r(px / p5 - 1, 3) : null,
    ch1h: px && p60 ? r(px / p60 - 1, 3) : null,
    ch24: r(m.ch24, 4),
    spread: r(m.spread, 3),
    ten: tenOf(m),
    depth: r(m.depth, 4),
    depthPartial: m.depthPartial || undefined,
    imb: r(m.imb, 3),
    basis: basisOf(m),
    vol24: r(m.vol24, 4),
    oi: r(m.oi, 4),
    rate1h: r(m.rate1h, 4),
    maxLev: m.maxLev || undefined,
    fee: m.fee ?? undefined,
    fh: m.fh == null || m.fh === 8 ? undefined : m.fh,
    b1h: m.borrow == null ? undefined : r(m.borrow, 4),
    oiLong: m.long == null ? undefined : r(m.long, 4),
    oiShort: m.short == null ? undefined : r(m.short, 4),
    gap: m.gap == null ? undefined : +m.gap.toFixed(6),
    oiCh1h: m.oiHist?.length > 6 ? heldHour(m, m.oiHist[0], px, t) : null,
    ...(m.flow?.size ? flowX(m) : null),
  };
}
/** Taker flow of a market from its own trades: bought less sold, and traded dollars, over 5 and 30 minutes. */
function flowX(m) {
  const f = (mins) => {
      const w = flowWindow(m.flow, mins);
      return [+(w.b - w.s).toPrecision(3), +(w.b + w.s).toPrecision(3)];
    },
    [n5, v5] = f(5),
    [n30, v30] = f(30);
  return { n5, v5, n30, v30 };
}
/** base → { cat, group, name, logo } for a set of assets */
export const assetsOf = (bases) =>
  Object.fromEntries(
    [...bases].map((b) => [b, { ...classify(b), name: nameOf(b) || undefined, logo: hasLogo(b) || undefined }]),
  );

/** Sparkline series: 5m (5s steps), 1h (1m steps) from live mids; 24h from hourly candles + live. */
export function sparks(m) {
  const t = sec();
  const pick = (from, step) => {
    const out = [];
    let next = from;
    for (const p of m.hist) {
      if (p[0] >= next) {
        out.push(+p[1].toPrecision(7));
        next = p[0] + step;
      }
    }
    if (out.length && (m.mid ?? m.mark)) out.push(+(m.mid ?? m.mark).toPrecision(7));
    return out;
  };
  const s24 = m.h24.length ? [...m.h24.filter((p) => p[0] >= t - 86400).map((p) => p[1])] : [];
  if (s24.length && (m.mid ?? m.mark)) s24.push(m.mid ?? m.mark);
  const s1h = holed(m, false, t) ? [] : pick(t - 3600, 60); // the line of the hour, once the hour is known whole
  return { s5: pick(t - 300, 5), s1h, s24: s24.map((v) => +v.toPrecision(7)) };
}

/** What takers bought and sold of one asset, minute by minute over the last hour, on every DEX that says its trades: [[start, bought, sold], …] */
export function takenBy(base) {
  const cur = Math.floor(now() / 60000),
    out = Array.from({ length: 60 }, (_, i) => [(cur - 59 + i) * 60, 0, 0]);
  for (const M of [markets, xm])
    for (const m of M.values()) {
      if (m.base !== base || !m.flow?.size) continue;
      for (let i = 0; i < 60; i++) {
        const x = m.flow.get(cur - 59 + i);
        if (!x) continue;
        out[i][1] += x.b;
        out[i][2] += x.s;
      }
    }
  return out.map(([t, b, s]) => [t, Math.round(b), Math.round(s)]);
}
/** Global per-minute taker flow for the pulse chart. */
/** Per-minute taker flow for the visuals: each venue (60 min) and the most active markets (30 min). */
export function flowVisuals() {
  const cur = Math.floor(now() / 60000);
  const venues = {};
  for (const [v, store] of venueFlow)
    venues[v] = Array.from({ length: 60 }, (_, i) => {
      const x = store.get(cur - 59 + i);
      return x ? [Math.round(x.b), Math.round(x.s)] : [0, 0];
    });
  const act = [...markets.values()]
    .map((m) => {
      let vol = 0;
      for (let mm = cur - 29; mm <= cur; mm++) {
        const x = m.flow.get(mm);
        if (x) vol += x.b + x.s;
      }
      return [m, vol];
    })
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24);
  const top = act.map(([m, vol]) => ({
    k: m.k,
    vol: Math.round(vol),
    net: Array.from({ length: 30 }, (_, i) => {
      const x = m.flow.get(cur - 29 + i);
      return x ? Math.round(x.b - x.s) : 0;
    }),
  }));
  return { t0: (cur - 59) * 60, venues, top, sessionStart: Math.floor(session.start / 60000) * 60 };
}

/** Per venue, last 60 minutes of trades: bought, sold, fills, liquidated dollars (longs and shorts apart) and fills. Same window for every figure. */
export function venueStats() {
  const cur = Math.floor(now() / 60000),
    out = {};
  for (const [v, store] of venueFlow) {
    const o = { b: 0, s: 0, n: 0, liq: 0, liqL: 0, liqS: 0, liqN: 0, mins: 0 };
    for (let mm = cur - 59; mm <= cur; mm++) {
      const x = store.get(mm);
      if (!x) continue;
      o.b += x.b;
      o.s += x.s;
      o.n += x.n;
      o.liq += (x.lb || 0) + (x.ls || 0);
      o.liqL += x.ls || 0;
      o.liqS += x.lb || 0;
      o.liqN += x.ln || 0;
      o.mins++;
    }
    for (const k of ['b', 's', 'liq', 'liqL', 'liqS']) o[k] = Math.round(o[k]);
    out[v] = o;
  }
  for (const [v, store] of liqBy) {
    const o = { liq: 0, liqL: 0, liqS: 0, liqN: 0 };
    for (let mm = cur - 59; mm <= cur; mm++) {
      const x = store.get(mm);
      if (x) {
        o.liqL += x.l;
        o.liqS += x.s;
        o.liqN += x.n;
      }
    }
    o.liqL = Math.round(o.liqL);
    o.liqS = Math.round(o.liqS);
    o.liq = o.liqL + o.liqS;
    out[v] = { ...out[v], ...o };
  }
  return out;
}

export function flowSeries(mins = 60) {
  const cur = Math.floor(now() / 60000);
  const out = [];
  for (let mm = cur - mins + 1; mm <= cur; mm++) {
    const x = globalFlow.get(mm);
    out.push({
      t: mm * 60,
      b: x?.b || 0,
      s: x?.s || 0,
      n: x?.n || 0,
      l: (x?.lb || 0) + (x?.ls || 0),
      covered: covered.has(mm),
    });
  }
  return out;
}

/** The same, minute by minute, for the DEXs outside Solana: what takers bought and sold, and the forced closes of those that publish them.
 *  A minute this server did not listen to is null. */
export function flowSeriesX(mins = 60) {
  const cur = Math.floor(now() / 60000),
    t0 = cur - mins + 1,
    b = Array(mins).fill(null),
    s = Array(mins).fill(null),
    l = Array(mins).fill(0);
  for (let mm = t0; mm <= cur; mm++)
    if (covered.has(mm)) {
      const x = xFlow.get(mm);
      b[mm - t0] = x?.b || 0;
      s[mm - t0] = x?.s || 0;
    }
  for (const [mm, x] of liqMin) if (mm >= t0 && mm <= cur) l[mm - t0] = Math.round(x.l + x.s);
  return { t0: t0 * 60, b: b.map((x) => x && Math.round(x)), s: s.map((x) => x && Math.round(x)), l };
}

/** all: every DEX, not only Solana's */
export function header(all = false) {
  let vol = 0,
    oi = 0,
    n = 0;
  const rates = [],
    add = (m) => {
      n++;
      vol += m.vol24 || 0;
      oi += m.oi || 0;
      if (m.rate1h != null && venues.get(m.venue)?.rateKind === 'funding' && m.oi > 1e6 && isFresh(m))
        rates.push([m.rate1h, m.oi]);
    };
  for (const m of markets.values()) add(m);
  if (all) for (const m of xm.values()) add(m);
  for (const v of venues.values())
    if (v.totals && v.lastOk) {
      vol += v.totals.vol24 || 0;
      oi += v.totals.oi || 0;
    }
  const fund = middle(rates); // over the markets with more than $1M open
  const cur = Math.floor(now() / 60000);
  const f = (mins) => {
    const w = flowWindow(globalFlow, mins);
    return {
      net: w.b - w.s,
      buy: w.b + w.s ? w.b / (w.b + w.s) : null,
      n: w.n,
      vol: w.b + w.s,
      liq: w.l,
      partial: cur - mins + 1 < sessionMin(),
    };
  };
  // liquidations in the last hour: a taker sell that is a liquidation closes a long, a taker buy closes a short
  // counted from the saved per-minute flow, so it agrees with the dollar figure after a restart
  const hourAgo = now() - 3600_000,
    lq = liqs.filter((t) => (t.t || t.rx) >= hourAgo);
  const big = lq.reduce((a, t) => (!a || t.usd > a.usd ? t : a), null);
  let ln = 0,
    lLong = 0,
    lShort = 0;
  for (let mm = cur - 59; mm <= cur; mm++) {
    const x = globalFlow.get(mm);
    if (!x) continue;
    lLong += x.ls || 0;
    lShort += x.lb || 0;
    ln += x.ln || ((x.lb || 0) + (x.ls || 0) > 0 ? 1 : 0);
  }
  const liq1h = {
    n: ln,
    longs: lLong,
    shorts: lShort,
    since: sessionMin() > cur - 56 ? sessionMin() * 60_000 : null, // since: this server has not listened for the whole hour
    big: big ? { usd: big.usd, base: big.base, venue: big.venue, side: big.side, t: big.t || big.rx } : null,
  };
  if (all) {
    for (let mm = cur - 59; mm <= cur; mm++) {
      const x = liqMin.get(mm);
      if (x) {
        liq1h.longs += x.l;
        liq1h.shorts += x.s;
        liq1h.n += x.n;
      }
    }
    for (const t of liqsX)
      if ((t.t || t.rx) >= hourAgo && (!liq1h.big || t.usd > liq1h.big.usd))
        liq1h.big = { usd: t.usd, base: t.base, venue: t.venue, side: t.side, t: t.t || t.rx };
  }
  const flows = all
      ? [
          [globalFlow, 0],
          [xFlow, 0],
        ]
      : [[globalFlow, 0]],
    sum = (mins) => {
      let b = 0,
        s = 0,
        n = 0;
      for (const [x, late] of flows) {
        const w = flowWindow(x, mins, late);
        b += w.b;
        s += w.s;
        n += w.n;
      }
      return { net: b - s, buy: b + s ? b / (b + s) : null, n, vol: b + s, partial: cur - mins + 1 < sessionMin() };
    };
  return {
    vol24: vol,
    oi,
    markets: n,
    fund,
    f5: all ? sum(5) : f(5),
    f30: all ? sum(30) : f(30),
    f60: all ? sum(60) : f(60),
    liq1h,
    session: { ...session },
  };
}

// Headline history for the header cards: one sample every 30s, two hours kept (declared near the top).
const BOOTED = Date.now();
setInterval(() => {
  if (!markets.size) return;
  // right after a start some venues are still connecting: their totals would read as a fall then a jump ("−$80M in 1h"),
  // so samples wait until every venue is live (or ten minutes have passed, in case one stays down)
  const sol = inGroup('solana'),
    live = sol.filter((id) => venues.get(id).summary().state === 'live').length;
  if (live < sol.length && Date.now() - BOOTED < 10 * 60_000) return;
  // a DEX whose open interest is asked one market at a time is in the sample once it has told it for every market
  const by = {},
    part = new Set();
  for (const m of xm.values()) if (m.oi == null) part.add(m.venue);
  for (const M of [markets, xm])
    for (const m of M.values())
      if (m.oi > 0 && !(m.x && part.has(m.venue))) {
        const x = (by[m.venue] ||= [0, 0, 0, 0]);
        x[0] += m.vol24 || 0;
        x[1] += m.oi;
        if (m.rate1h != null && venues.get(m.venue)?.rateKind === 'funding' && m.oi > 1e6 && isFresh(m)) {
          x[2] += m.rate1h * m.oi;
          x[3] += m.oi;
        }
      }
  for (const x of Object.values(by)) {
    x[0] = Math.round(x[0]);
    x[1] = Math.round(x[1]);
    x[2] = +x[2].toPrecision(6);
    x[3] = Math.round(x[3]);
  }
  headRaw.push({ t: Math.floor(now() / 1000), net: Math.round(header().f5.net), by });
  if (headRaw.length > 240) headRaw.shift();
  recurve();
}, 30_000);
/** the venues a scope stands for: every one of them (''), Solana's, or the one named */
export const inGroup = (scope) =>
  [...venues.values()].filter((v) => !scope || v.kind === scope || v.id === scope).map((v) => v.id);
/** The samples as sums of the same venues from end to end: one that comes back after an hour away is not a rise. Read from now backwards, a venue that
 *  is missing on the way is left out, as long as those that remain hold four fifths of what is open now: the change shown next to a total must be about
 *  that total. A moment that lacks more than that is skipped, and after three minutes of them the curve starts there: shorter, but about everything. */
function curve(ids) {
  const end = headRaw.at(-1)?.by || {},
    held = (l) => l.reduce((a, v) => a + end[v][1], 0);
  let set = Object.keys(end).filter((v) => ids.includes(v)),
    ok = [],
    away = 0;
  const all = held(set);
  for (let i = headRaw.length - 1; i >= 0 && away < 7; i--) {
    const x = headRaw[i],
      l = set.filter((v) => x.by[v]);
    if (!l.length || held(l) < all * 0.8) {
      away++;
      continue;
    }
    away = 0;
    set = l;
    ok.unshift(x);
  }
  if (!set.length) return [];
  const sum = (x, i) => set.reduce((a, v) => a + x.by[v][i], 0);
  return ok.map((x) => {
    const w = sum(x, 3);
    return {
      t: x.t,
      vol: Math.round(sum(x, 0)),
      oi: Math.round(sum(x, 1)),
      fund: w ? sum(x, 2) / w : null,
      net: x.net,
    };
  });
}
function recurve() {
  const put = (to, l) => {
    to.length = 0;
    to.push(...l);
  };
  put(headHist, curve(inGroup('solana')));
  put(headHistX, curve(inGroup('')));
}
/** The same curves for one venue or one kind of them, for the page that has picked it. */
export const headOf = (scope) => curve(inGroup(scope)).map(({ net, ...x }) => x);

// ---------- persistence: taker flow and covered minutes survive a restart ----------
const FLOW_FILE = inData('flow.json');
const keep = (store, min) => [...store].filter(([mm]) => mm >= min);
function flowSnapshot() {
  const min = Math.floor(now() / 60000) - FLOW_MIN;
  const out = {
    covered: [...covered].filter((mm) => mm >= min),
    global: keep(globalFlow, min),
    x: keep(xFlow, min),
    head: headRaw,
    liqs: { min: keep(liqMin, min), by: [...liqBy].map(([v, st]) => [v, keep(st, min)]), last: liqsX.slice(-400) },
    venues: Object.fromEntries([...venueFlow].map(([v, st]) => [v, keep(st, min)])),
    markets: Object.fromEntries(
      [...markets.values(), ...xm.values()].filter((m) => m.flow.size).map((m) => [m.k, keep(m.flow, min)]),
    ),
    // price history at 10-second steps, so 5m / 30m / 1h changes are there straight after a restart
    day: Object.fromEntries(
      [...markets.values()].filter((m) => m.ref24).map((m) => [m.k, { ref24: m.ref24, h24: m.h24 }]),
    ),
    hist: Object.fromEntries(
      [...markets.values()]
        .filter((m) => m.hist.length)
        .map((m) => {
          const out = [];
          let last = 0;
          for (const p of m.hist)
            if (p[0] - last >= 10) {
              out.push(p);
              last = p[0];
            }
          return [m.k, out];
        }),
    ),
  };
  return out;
}
// on exit: written at once. While running: every two minutes, written without holding up the stream, then swapped in
function saveFlow() {
  fs.writeFileSync(FLOW_FILE + '.tmp', JSON.stringify(flowSnapshot()));
  fs.renameSync(FLOW_FILE + '.tmp', FLOW_FILE);
}
let flowSaving = false;
async function saveFlowLive() {
  if (flowSaving) return;
  flowSaving = true;
  try {
    await fs.promises.writeFile(FLOW_FILE + '.tmp', JSON.stringify(flowSnapshot()));
    await fs.promises.rename(FLOW_FILE + '.tmp', FLOW_FILE);
  } finally {
    flowSaving = false;
  }
}
function loadFlow() {
  try {
    const d = JSON.parse(fs.readFileSync(FLOW_FILE, 'utf8')),
      min = Math.floor(now() / 60000) - FLOW_MIN;
    for (const mm of d.covered || []) if (mm >= min) covered.add(mm);
    for (const x of d.head || []) if (x.by && x.t >= now() / 1000 - 7200) headRaw.push(x);
    for (const [mm, x] of d.global || []) if (mm >= min) globalFlow.set(mm, x);
    for (const [mm, x] of d.x || []) if (mm >= min) xFlow.set(mm, x);
    for (const [mm, x] of d.liqs?.min || []) if (mm >= min) liqMin.set(mm, x);
    for (const [v, rows] of d.liqs?.by || []) liqBy.set(v, new Map(rows.filter(([mm]) => mm >= min)));
    for (const t of d.liqs?.last || []) if ((t.t || t.rx) > now() - 6 * 3600_000) intoLiqs(liqsX, t);
    for (const [v, rows] of Object.entries(d.venues || {})) venueFlow.set(v, new Map(rows.filter(([mm]) => mm >= min)));
    for (const [k, rows] of Object.entries(d.markets || {}))
      pendingFlow.set(k, new Map(rows.filter(([mm]) => mm >= min)));
    const t0 = sec() - HIST_SEC;
    for (const [k, pts] of Object.entries(d.hist || {}))
      pendingHist.set(
        k,
        pts.filter((p) => p[0] >= t0),
      );
    for (const [k, x] of Object.entries(d.day || {})) pendingDay.set(k, x);
    console.log(`flow history: ${[...covered].filter((mm) => mm >= min).length} minutes restored`);
  } catch {
    /* first run */
  }
}
loadFlow();
setTimeout(recurve, 1500); // the venues are known by then
setInterval(() => {
  saveFlowLive().catch((e) => console.error('saveFlow', e.message));
}, 120_000);
/** what else must be written before the server stops, at once */
export const atExit = [];
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    for (const f of [saveFlow, ...atExit]) {
      try {
        f();
      } catch {
        /* exiting */
      }
    }
    process.exit(0);
  });

// ---------- a market that misses a part of the last hour takes it from the same asset elsewhere ----------
// Prices of one asset move together within a few bps, so its 5m / 30m / 1h changes are near-identical from one venue to the next.
const ASKS_DAY = new Set(['aster', 'edgex', 'lighter']); // their own candles say what they were worth a day ago (exchanges/index.mjs)
export function seedFromPeers() {
  const by = new Map(),
    t = sec(),
    px = (m) => m.mid ?? m.mark;
  let n = 0;
  for (const m of [...xm.values(), ...markets.values()]) {
    if (!px(m) || now() - m.ts > 120_000) continue;
    const l = by.get(m.base);
    if (l) l.push(m);
    else by.set(m.base, [m]);
  }
  for (const ms of by.values()) {
    if (ms.length < 2) continue;
    const short = new Set(ms.filter((m) => holed(m, true, t)));
    // who lends: the most traded of the markets that have the whole hour themselves, else the one that goes back the furthest
    const whole = ms.filter((m) => !short.has(m)).sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0))[0],
      ref =
        whole ||
        ms
          .filter((m) => m.hist.length > 10)
          .sort((a, b) => a.hist[0][0] - b.hist[0][0] || b.hist.length - a.hist.length)[0];
    if (ref && short.size) {
      const pts = [];
      let last = 0;
      for (const p of ref.hist)
        if (p[0] - last >= 55 && !(whole && p[2])) {
          pts.push(p);
          last = p[0];
        }
      for (const m of short) {
        if (m === ref || !(holed(m, false, t) || (whole && m.lent === 1))) continue; // lent: 1 by a market that misses minutes too, 2 by one that has them all
        if (whole && m.lent) m.hist = m.hist.filter((p) => !p[2]);
        const k = px(m) / px(ref);
        fill(
          m,
          pts.map((p) => [p[0], p[1] * k]),
          true,
        );
        m.lent = whole ? 2 : 1;
        m.dirty = true;
        n++;
      }
    }
    // the hourly line of the day likewise, among the Solana venues
    const sol = ms.filter((m) => !m.x),
      r24 = sol.find((m) => m.ref24 && m.h24.length);
    if (r24)
      for (const m of sol) {
        if (m.ref24) continue;
        const k = px(m) / px(r24);
        m.h24 = r24.h24.map((p) => [p[0], p[1] * k]);
        m.ref24 = r24.ref24 * k;
        m.ref24At = t;
        if (!says24(m)) m.ch24 = px(m) / m.ref24 - 1;
        n++;
      }
    // Variational, and some markets of Extended, do not say what they were worth a day ago: it is taken from the hours of the market that leads the asset, at today's distance between the two prices
    const far = ms.find((m) => m.x && m.hours?.length > 26 && px(m));
    if (far)
      for (const m of ms)
        if (m.x && m !== far && m.ch24 == null && !m.day && !ASKS_DAY.has(m.venue) && px(m)) {
          const k = px(m) / px(far);
          setDay(
            m,
            far.hours
              .slice(-27)
              .map((h) => [h[0] + 3600, h[1] * k])
              .filter((p) => p[0] < t && p[1] > 0),
          );
          n++;
        }
  }
  return n;
}
setTimeout(seedFromPeers, 20_000);
setInterval(seedFromPeers, 60_000);
