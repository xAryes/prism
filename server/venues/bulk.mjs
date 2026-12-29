// Bulk: order book on an execution layer running alongside Solana, hourly funding.
// Public REST (stats, klines, book) and one WebSocket (trades; while a page is open, ticker 5/s and 20-level book snapshots 5/s).
import { getJSON, num, every } from '../util.mjs';
import { upsert, addTrade, setBook, setBbo, restBooks, markets, key, roster } from '../store.mjs';
import { stream } from '../ws.mjs';
import { looks } from './looks.mjs';

const API = 'https://mainnet-api1.bulk.trade/api/v1';
export const meta = {
  id: 'bulk',
  name: 'Bulk',
  design: 'Order book (execution layer)',
  rateKind: 'funding',
  url: 'https://bulk.trade',
  covers: { flow: true, oi: true, candles: true, book: true },
  method:
    'Trades over one WebSocket, with the ticker and 20-level books while a page is open; /stats every 30s. Open interest counted once × mark. Trades flagged as liquidations by the venue count as liquidations.',
};

let status,
  syms = [],
  feed = null,
  open = false;
const SHUT = new Set(); // markets Bulk lists but has closed or suspended: their last trade can be months old
const TF = { '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1d': '1d' };
const SEC = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };

function applyTicker(t) {
  if (SHUT.has(t.symbol) || !quick.has(t.symbol)) return;
  const mark = num(t.markPrice),
    oi = num(t.openInterest);
  upsert('bulk', t.symbol, {
    mark,
    oracle: num(t.oraclePrice),
    ch24: num(t.priceChangePercent) != null ? num(t.priceChangePercent) / 100 : undefined,
    vol24: num(t.quoteVolume),
    oi: oi != null && mark ? oi * mark : undefined,
    rate1h: num(t.fundingRate),
  });
}

async function poll() {
  const s = await getJSON(`${API}/stats`, { status });
  const list = s.markets.filter((m) => !SHUT.has(m.symbol)),
    r = roster(
      'bulk',
      list.map((m) => m.symbol),
    );
  syms = r.syms;
  L.list(syms);
  if (r.added.length) feed?.send(everyTrade(r.added));
  pace();
  for (const m of list) {
    const live = quick.has(m.symbol) && markets.get(key('bulk', m.symbol))?.oi != null;
    upsert('bulk', m.symbol, {
      vol24: num(m.quoteVolume),
      rate1h: num(m.fundingRate),
      mark: num(m.markPrice),
      maxLev: LEV.get(m.symbol),
      // stats counts longs and shorts added up (its documentation says so); the ticker counts each contract once
      oi: !live && num(m.openInterest) != null ? (num(m.openInterest) / 2) * num(m.markPrice) : undefined,
    });
  }
  status.markets = syms.length;
  status.ok();
}

const LEV = new Map();
/** which markets are open, and the highest leverage of each */
async function info() {
  for (const m of await getJSON(`${API}/exchangeInfo`, { status })) {
    if (!m.status || m.status === 'TRADING') SHUT.delete(m.symbol);
    else SHUT.add(m.symbol);
    if (num(m.maxLeverage) > 0) LEV.set(m.symbol, num(m.maxLeverage));
  }
}
// Trades are heard all the time. The ticker and the best price of each side come five times a second: for every market while a page is open, else for those an
// alert waits for, and for the first market, which shows that the connection lives. Twenty levels weigh seven times more: only the books on screen.
const DEEP = 20,
  FIRST = 'BTC-USD',
  quick = new Set();
let shown = [];
const ask = (subscription) => ({ method: 'subscribe', subscription }),
  everyTrade = (list) => ask(list.map((symbol) => ({ type: 'trades', symbol }))),
  everyPrice = (list) =>
    ask(
      list.flatMap((symbol) => [
        { type: 'ticker', symbol },
        { type: 'l2Snapshot', symbol, nlevels: 1 },
      ]),
    );
function pace() {
  const want = new Set(open ? syms : [FIRST, ...shown].filter((s) => syms.includes(s))),
    more = [...want].filter((s) => !quick.has(s));
  for (const s of quick)
    if (!want.has(s)) {
      quick.delete(s);
      feed?.send({ method: 'unsubscribe', topic: `ticker.${s}` });
      feed?.send({ method: 'unsubscribe', topic: `l2snapshot.${s}.1` });
      // from here on its price is the one of /stats
      const m = markets.get(key('bulk', s));
      if (m) m.bid = m.ask = m.spread = m.mid = m.oracle = null;
    }
  if (!more.length) return;
  for (const s of more) quick.add(s);
  feed?.send(everyPrice(more));
}
const L = looks({
  on: (symbol) => feed?.send({ method: 'subscribe', subscription: [{ type: 'l2Snapshot', symbol, nlevels: DEEP }] }),
  off: (s) => feed?.send({ method: 'unsubscribe', topic: `l2snapshot.${s}.${DEEP}` }),
});
/** The markets whose book is followed, and whether a page is open. */
export function books(list, some) {
  if (some !== open) restBooks('bulk', !(open = some));
  shown = list;
  pace();
  L.want(list, some);
}

export async function start(s) {
  status = s;
  await info().catch(() => {});
  await poll();
  every(5 * 60_000, info, (e) => status.fail(e));
  every(30_000, poll, (e) => status.fail(e));
  feed = stream({
    url: 'wss://mainnet-ws1.bulk.trade',
    status,
    onOpen: (send) => {
      send(everyTrade(syms));
      if (quick.size) send(everyPrice([...quick]));
      L.again();
    },
    onMessage: (d) => {
      status.msg();
      if (d.type === 'ticker') applyTicker(d.data.ticker);
      else if (d.type === 'l2Snapshot') {
        const b = d.data.book;
        if (!b?.levels) return;
        const [bids, asks] = b.levels,
          t = b.timestamp > 1e15 ? Math.floor(b.timestamp / 1e6) : b.timestamp;
        // the best prices alone are not a book
        if ((bids.length < 2 && asks.length < 2) || L.came(b.symbol) == null)
          return quick.has(b.symbol) && setBbo('bulk', b.symbol, bids[0]?.px, asks[0]?.px, t);
        setBook(
          'bulk',
          b.symbol,
          bids.map((l) => [l.px, l.sz]),
          asks.map((l) => [l.px, l.sz]),
          t,
        );
      } else if (d.type === 'trades') {
        for (const t of d.data.trades || [])
          addTrade('bulk', t.s, {
            t: t.time,
            p: num(t.px),
            q: num(t.sz),
            side: t.side ? 'buy' : 'sell',
            liq: !!t.liq || t.reason_code === 1 || t.reason_code === 3,
          });
      }
    },
  });
}

export async function candles(sym, tf = '1m', limit = 300, o = {}) {
  const now = o.end ? o.end * 1000 - 1 : Date.now(),
    step = (SEC[tf] || 60) * 1000;
  const r = await getJSON(
    `${API}/klines?symbol=${encodeURIComponent(sym)}&interval=${TF[tf] || '1m'}&startTime=${now - step * limit}&endTime=${now}`,
    { status, prio: o.prio ?? 0, ttl: 5000 },
  );
  return r.map((c) => ({
    time: Math.floor(c.t / 1000),
    open: c.o,
    high: c.h,
    low: c.l,
    close: c.c,
    volume: c.v * c.c,
  }));
}

export async function book(sym) {
  const m = markets.get(key('bulk', sym));
  if (m?.book && Date.now() - m.book.rx < 5000 && m.book.bids.length >= 5 && m.book.asks.length >= 5) return m.book;
  const r = await getJSON(`${API}/l2book?type=l2book&coin=${encodeURIComponent(sym)}&nlevels=30`, {
    status,
    prio: 0,
    ttl: 1000,
  });
  const lv = r.levels || r.book?.levels || [[], []];
  return { bids: lv[0].map((l) => [l.px, l.sz]), asks: lv[1].map((l) => [l.px, l.sz]) };
}

export async function trades(sym) {
  const m = markets.get(key('bulk', sym));
  return m ? m.trades.slice(-80) : [];
}
