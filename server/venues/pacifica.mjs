// Pacifica: central limit order book, hourly funding. REST + one WebSocket (all prices, trades per market).
import { getJSON, num, now } from '../util.mjs';
import { upsert, addTrade, markets, key, setBook, setBbo, roster } from '../store.mjs';
import { stream } from '../ws.mjs';

const API = 'https://api.pacifica.fi/api/v1';
export const meta = {
  id: 'pacifica',
  name: 'Pacifica',
  design: 'Order book',
  rateKind: 'funding',
  url: 'https://pacifica.fi',
  covers: { flow: true, oi: true, candles: true, book: true },
  method:
    'OI and 24h volume are published for both sides together (volume counts maker + taker); both are halved to match the one-sided convention.',
};

let status,
  syms = [],
  feeds = [];
const FOLLOW = [
  (send, list) => {
    for (const symbol of list) send({ method: 'subscribe', params: { source: 'trades', symbol } });
  },
  (send, list) => {
    for (const symbol of list) {
      send({ method: 'subscribe', params: { source: 'bbo', symbol } });
      send({ method: 'subscribe', params: { source: 'book', symbol, agg_level: 1 } });
    }
  },
];
const TF = { '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d', '30m': '30m' };
const TF_SEC = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };

function applyPrice(p) {
  const mark = num(p.mark),
    mid = num(p.mid) ?? mark;
  const oiBase = num(p.open_interest);
  upsert('pacifica', p.symbol, {
    mid,
    mark,
    oracle: num(p.oracle), // yesterday_price is a calendar-day reference, not rolling 24h: 24h change comes from candles

    vol24: num(p.volume_24h) != null ? num(p.volume_24h) / 2 : undefined,
    oi: oiBase != null && mark ? (oiBase * mark) / 2 : undefined,
    rate1h: num(p.funding),
    next1h: num(p.next_funding),
  });
}

async function loadInfo() {
  const info = await getJSON(`${API}/info`, { status });
  const perps = info.data.filter((m) => (m.instrument_type || 'perpetual') === 'perpetual' && !/-USDC$/.test(m.symbol));
  const r = roster(
    'pacifica',
    perps.map((m) => m.symbol),
  );
  syms = r.syms;
  feeds.forEach((f, i) => FOLLOW[i](f.send, r.added));
  for (const m of perps) upsert('pacifica', m.symbol, { maxLev: m.max_leverage });
  const prices = await getJSON(`${API}/info/prices`, { status });
  for (const p of prices.data) if (syms.includes(p.symbol)) applyPrice(p);
  status.markets = syms.length;
  status.ok();
}

export async function start(s) {
  status = s;
  await loadInfo();
  setInterval(() => loadInfo().catch((e) => status.fail(e)), 5 * 60_000);
  feeds[0] = stream({
    url: 'wss://ws.pacifica.fi/ws',
    status,
    ping: { method: 'ping' },
    pingMs: 30000,
    onOpen: (send) => {
      send({ method: 'subscribe', params: { source: 'prices' } });
      FOLLOW[0](send, syms);
    },
    onMessage: (d) => {
      if (d.channel === 'prices') {
        for (const p of d.data) if (syms.includes(p.symbol)) applyPrice(p);
        status.ok();
      } else if (d.channel === 'trades') {
        for (const t of d.data) {
          // d = taker direction: opening a long or closing a short is a taker buy.
          const side = /open_long|close_short/.test(t.d) ? 'buy' : 'sell';
          addTrade('pacifica', t.s, { t: t.t, p: num(t.p), q: num(t.a), side, liq: !!t.tc && t.tc !== 'normal' });
        }
      }
      status.msg();
    },
  });
  // second connection: top of book (~25/s per market) and 10-level books (~4/s) for every market
  feeds[1] = stream({
    url: 'wss://ws.pacifica.fi/ws',
    status,
    ping: { method: 'ping' },
    pingMs: 30000,
    onOpen: (send) => FOLLOW[1](send, syms),
    onMessage: (d) => {
      status.msg();
      if (d.channel === 'bbo') {
        const x = d.data;
        setBbo('pacifica', x.s, num(x.b), num(x.a), x.t);
      } else if (d.channel === 'book') {
        const [b, a] = d.data.l;
        setBook(
          'pacifica',
          d.data.s,
          b.map((l) => [+l.p, +l.a]),
          a.map((l) => [+l.p, +l.a]),
          d.data.t,
        );
      }
    },
  });
}

export async function candles(sym, tf = '1m', limit = 300, o = {}) {
  // the live window starts on a whole step, so charts and the liquidation map asking for the same market share one cached answer
  const step = (TF_SEC[tf] || 60) * 1000,
    span = step * limit,
    end = o.end ? o.end * 1000 - 1 : Math.ceil(now() / step) * step;
  const r = await getJSON(
    `${API}/kline?symbol=${encodeURIComponent(sym)}&interval=${TF[tf] || '1m'}&start_time=${end - span}${o.end ? `&end_time=${end}` : ''}`,
    { status, prio: o.prio ?? 0, ttl: o.end ? 60000 : 15000 },
  );
  return r.data.map((c) => ({
    time: Math.floor(c.t / 1000),
    open: +c.o,
    high: +c.h,
    low: +c.l,
    close: +c.c,
    volume: (+c.v * +c.c) / 2,
  })); // the venue counts both sides of each fill, like its 24h volume
}

export async function book(sym) {
  const m = markets.get(key('pacifica', sym));
  if (m?.book && Date.now() - m.book.rx < 5000 && m.book.bids.length >= 5 && m.book.asks.length >= 5) return m.book;
  const r = await getJSON(`${API}/book?symbol=${encodeURIComponent(sym)}`, { status, prio: 0, ttl: 1000 });
  const [bids, asks] = r.data.l;
  return { bids: bids.map((l) => [+l.p, +l.a]), asks: asks.map((l) => [+l.p, +l.a]) };
}

export async function trades(sym) {
  const m = markets.get(key('pacifica', sym));
  if (m?.trades.length >= 30) return m.trades.slice(-80);
  const r = await getJSON(`${API}/trades?symbol=${encodeURIComponent(sym)}`, { status, prio: 0, ttl: 3000 });
  return r.data
    .filter((t) => t.event_type === 'fulfill_taker')
    .map((t) => ({
      t: t.created_at,
      p: +t.price,
      q: +t.amount,
      usd: +t.price * +t.amount,
      side: /open_long|close_short/.test(t.side) ? 'buy' : 'sell',
      venue: 'pacifica',
      sym,
    }))
    .reverse();
}
