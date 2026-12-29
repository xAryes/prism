// Bullet: order book on a Solana network extension, hourly funding. Binance-style REST + WebSocket.
// The rate it publishes is an 8-hour rate, and an eighth of it is paid each hour (docs.bullet.xyz/exchange/trading/funding, read 24 December 2026).
import { getJSON, num, every } from '../util.mjs';
import { upsert, addTrade, markets, key, setBook, setBbo, roster } from '../store.mjs';
import { stream } from '../ws.mjs';

const API = 'https://tradingapi.bullet.xyz';
export const meta = {
  id: 'bullet',
  name: 'Bullet',
  design: 'Order book (network extension)',
  rateKind: 'funding',
  url: 'https://bullet.xyz',
  covers: { flow: true, oi: true, candles: 'trades', book: true },
  method:
    'No public candle endpoint: charts are built from the live trade stream (plus the last 1,000 trades at start).',
};

let status,
  syms = [],
  feed = null;
const SHUT = new Set(); // markets it lists but has closed
const follow = (list) => [...list.map((x) => `${x}@aggTrade`), ...list.map((x) => `${x}@depth20`)];
const seen = new Set(); // the stream delivers each aggregate trade twice
const isPerp = (s) => !s.includes('/');

const hourly = (r) => {
  const x = num(r);
  return x == null ? undefined : x / 8;
};

async function poll() {
  const [tick, prem, oi] = await Promise.all([
    getJSON(`${API}/fapi/v1/ticker/24hr`, { status }),
    getJSON(`${API}/fapi/v1/premiumIndex`, { status }),
    getJSON(`${API}/fapi/v1/openInterest`, { status }),
  ]);
  const P = new Map(prem.map((p) => [p.symbol, p]));
  const O = new Map(oi.map((p) => [p.symbol, p]));
  const r = roster(
    'bullet',
    tick.map((t) => t.symbol).filter((s) => isPerp(s) && !SHUT.has(s)),
  );
  syms = r.syms;
  if (r.added.length) {
    feed?.send({ method: 'SUBSCRIBE', params: follow(r.added), id: 2 });
    for (const s of r.added) setTimeout(() => backfill(s).catch(() => {}), 1000);
  }
  for (const t of tick) {
    if (!isPerp(t.symbol) || SHUT.has(t.symbol)) continue;
    const p = P.get(t.symbol) || {},
      o = O.get(t.symbol);
    const mark = num(p.markPrice);
    upsert('bullet', t.symbol, {
      mark,
      oracle: num(p.indexPrice),
      prev24: num(t.openPrice),
      ch24: num(t.priceChangePercent) != null ? num(t.priceChangePercent) / 100 : undefined,
      vol24: num(t.quoteVolume),
      oi: o && mark ? num(o.openInterest) * mark : undefined,
      rate1h: hourly(p.lastFundingRate),
    });
  }
  status.markets = syms.length;
  status.ok();
}

/** the highest leverage of each market (the first of its brackets), and those that are closed */
async function caps() {
  for (const m of (await getJSON(`${API}/fapi/v1/exchangeInfo`, { status })).symbols || [])
    if (!m.status || m.status === 'TRADING') SHUT.delete(m.symbol);
    else SHUT.add(m.symbol);
  for (const m of await getJSON(`${API}/fapi/v1/leverageBracket`, { status }))
    if (markets.has(key('bullet', m.symbol)) && m.brackets?.[0]?.initialLeverage > 0)
      upsert('bullet', m.symbol, { maxLev: m.brackets[0].initialLeverage });
}

async function backfill(sym) {
  const r = await getJSON(`${API}/fapi/v1/trades?symbol=${encodeURIComponent(sym)}&limit=1000`, { status });
  const m = markets.get(key('bullet', sym));
  if (!m || m.trades.length) return;
  for (const t of r.reverse ? r : []) {
    const p = +t.price,
      q = +t.qty,
      cm = Math.floor(t.time / 1e3 / 60000) * 60;
    let c = m.candles1m.get(cm);
    if (!c) {
      c = { time: cm, open: p, high: p, low: p, close: p, volume: 0 };
      m.candles1m.set(cm, c);
    }
    c.high = Math.max(c.high, p);
    c.low = Math.min(c.low, p);
    c.close = p;
    c.volume += p * q;
  }
  m.candles1m = new Map([...m.candles1m.entries()].sort((a, b) => a[0] - b[0]));
}

export async function start(s) {
  status = s;
  await poll();
  caps().catch(() => {});
  setInterval(() => caps().catch(() => {}), 10 * 60_000);
  every(3000, poll, (e) => status.fail(e));
  for (const sym of syms) await backfill(sym).catch(() => {});
  feed = stream({
    url: `${API.replace('https', 'wss')}/ws`,
    status,
    onOpen: (send) => {
      LV.clear();
      /* the changes missed meanwhile are lost: every book starts again from a snapshot */ send({
        method: 'SUBSCRIBE',
        params: [...follow(syms), '!bookTicker', '!markPrice@arr'],
        id: 1,
      });
    },
    onMessage: (d) => {
      status.msg();
      if (d.e === 'bookTicker') {
        if (isPerp(d.s)) setBbo('bullet', d.s, num(d.b), num(d.a), Math.floor(d.T / 1000));
        return;
      }
      // depth arrives as changes (only the levels that moved): merge them into a full book seeded from a snapshot
      if (d.e === 'depthUpdate') {
        mergeDepth(d.s, d.b, d.a, Math.floor(d.T / 1000));
        return;
      }
      if (d.e === 'markPriceUpdate') {
        if (isPerp(d.s)) upsert('bullet', d.s, { mark: num(d.p), oracle: num(d.i), rate1h: hourly(d.r) });
        return;
      }
      if (Array.isArray(d)) {
        for (const x of d)
          if (x.e === 'markPriceUpdate' && isPerp(x.s))
            upsert('bullet', x.s, { mark: num(x.p), oracle: num(x.i), rate1h: hourly(x.r) });
        return;
      }
      if (d.e !== 'aggTrade') return;
      const id = `${d.s}:${d.a}`;
      if (seen.has(id)) return;
      seen.add(id);
      if (seen.size > 5000) seen.delete(seen.values().next().value);
      // m = buyer is maker → the taker sold.
      addTrade('bullet', d.s, {
        t: Math.floor(d.T / 1000),
        p: num(d.p),
        q: num(d.q),
        side: d.m ? 'sell' : 'buy',
        liq: !!d.lq,
      });
    },
  });
}

const LV = new Map(); // symbol -> { b: Map(price -> qty), a: Map } kept in sync from a snapshot plus updates
function publish(sym, t) {
  const L = LV.get(sym);
  if (!L) return;
  const bids = [...L.b].sort((x, y) => y[0] - x[0]).slice(0, 50),
    asks = [...L.a].sort((x, y) => x[0] - y[0]).slice(0, 50);
  if (bids.length && asks.length && bids[0][0] < asks[0][0]) setBook('bullet', sym, bids, asks, t);
}
function mergeDepth(sym, b, a, t) {
  const L = LV.get(sym);
  if (!L) {
    if (!L && !seeding.has(sym)) seed(sym);
    return;
  }
  for (const [p, q] of b) {
    const P = +p,
      Q = +q;
    if (Q > 0) L.b.set(P, Q);
    else L.b.delete(P);
  }
  for (const [p, q] of a) {
    const P = +p,
      Q = +q;
    if (Q > 0) L.a.set(P, Q);
    else L.a.delete(P);
  }
  // sides that cross mean a change was missed: what has just moved is right, the older levels it crosses go
  const live = (l) => l.filter(([, q]) => +q > 0).map(([p]) => +p),
    top = Math.max(...live(b)),
    low = Math.min(...live(a));
  for (const P of L.a.keys()) if (P <= top) L.a.delete(P);
  for (const P of L.b.keys()) if (P >= low) L.b.delete(P);
  publish(sym, t);
}
const seeding = new Set();
async function seed(sym) {
  seeding.add(sym);
  try {
    const r = await getJSON(`${API}/fapi/v1/depth?symbol=${encodeURIComponent(sym)}&limit=50`, {
      status,
      prio: 1,
      ttl: 1000,
    });
    LV.set(sym, { b: new Map(r.bids.map(([p, q]) => [+p, +q])), a: new Map(r.asks.map(([p, q]) => [+p, +q])) });
    publish(sym, Math.floor(Date.now() / 1000));
  } catch {
    /* the next update tries again */
  } finally {
    setTimeout(() => seeding.delete(sym), 5000);
  }
}
// re-seed every few minutes so the merged book never drifts
setInterval(() => {
  for (const sym of LV.keys()) seed(sym);
}, 180_000);
export async function book(sym) {
  const m = markets.get(key('bullet', sym));
  if (m?.book && Date.now() - m.book.rx < 5000 && m.book.bids.length >= 5 && m.book.asks.length >= 5) return m.book;
  const r = await getJSON(`${API}/fapi/v1/depth?symbol=${encodeURIComponent(sym)}&limit=50`, {
    status,
    prio: 0,
    ttl: 1000,
  });
  return { bids: r.bids.map(([p, q]) => [+p, +q]), asks: r.asks.map(([p, q]) => [+p, +q]) };
}

export async function trades(sym) {
  const m = markets.get(key('bullet', sym));
  if (m?.trades.length >= 30) return m.trades.slice(-80);
  const r = await getJSON(`${API}/fapi/v1/trades?symbol=${encodeURIComponent(sym)}&limit=80`, {
    status,
    prio: 0,
    ttl: 3000,
  });
  return r.map((t) => ({
    t: Math.floor(t.time / 1000),
    p: +t.price,
    q: +t.qty,
    usd: +t.quoteQty,
    side: t.isBuyerMaker ? 'sell' : 'buy',
    venue: 'bullet',
    sym,
  }));
}
