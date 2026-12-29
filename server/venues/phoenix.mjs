// Phoenix (Ellipsis Labs): fully on-chain order book. Stats over REST, mids + trades over one WebSocket.
import { getJSON, num, normalise, every } from '../util.mjs';
import { learnName, learnLogo, learnClass, learnAbout, classify } from '../taxonomy.mjs';
import { learnReport } from '../stocks.mjs';
import { upsert, addTrade, markets, key, setBook, restBooks, roster } from '../store.mjs';
import { stream } from '../ws.mjs';
import { looks } from './looks.mjs';

const API = 'https://perp-api.phoenix.trade';
export const meta = {
  id: 'phoenix',
  name: 'Phoenix',
  design: 'On-chain order book',
  rateKind: 'funding',
  url: 'https://phoenix.trade',
  covers: { flow: true, oi: true, candles: true, book: true },
  method:
    'Funding is published in percent per hour (fundingAmountPerUnit / mark confirms the scale); converted to a fraction.',
};

let status,
  syms = [],
  feed = null,
  open = false;
const follow = (send, list) => {
  for (const symbol of list) send({ type: 'subscribe', subscription: { channel: 'trades', symbol } });
};
const ask = (type, coin) => feed?.send({ type, subscription: { channel: 'l2Book', coin } }),
  L = looks({
    on: (s) => ask('subscribe', s),
    off: (s) => {
      ask('unsubscribe', s);
      const m = markets.get(key('phoenix', s));
      if (m) m.bid = m.ask = null; // from here on its price is the middle price of the light feed
    },
  });
/** The markets whose book is followed, and whether a page is open. Without one, only the middle prices and the trades are heard. */
export function books(shown, some) {
  if (some !== open) restBooks('phoenix', !(open = some));
  L.want(shown, some);
}
const LEV = new Map(); // symbol → highest leverage, the first of the market's tiers

async function loadMeta() {
  const list = await getJSON(`${API}/v1/view/exchange/markets`, { status });
  const active = list.filter((m) => m.marketStatus === 'active' || !m.marketStatus);
  for (const m of active) {
    const b = normalise(m.symbol).base;
    learnName(b, m.metadata?.name);
    learnLogo(b, m.metadata?.logoUri);
    learnClass(b, m.metadata?.assetClass, m.metadata?.classifications || []);
    learnAbout(b, m.metadata?.description);
    learnReport(b, m.metadata?.earningsDatesV2);
    LEV.set(m.symbol, num(m.leverageTiers?.[0]?.maxLeverage));
  }
  for (const m of markets.values()) if (m.cat === 'Other') Object.assign(m, classify(m.base)); // markets another venue created first
  const r = roster(
    'phoenix',
    active.map((m) => m.symbol),
  );
  syms = r.syms;
  L.list(syms);
  if (feed) follow(feed.send, r.added);
  status.markets = syms.length;
}

async function poll() {
  const r = await getJSON(`${API}/v1/markets/stats/latest`, { status }),
    still = Date.now() - (status.wsLast || 0) > 45_000;
  for (const s of r.markets) {
    if (syms.length && !syms.includes(s.symbol)) continue;
    const mark = num(s.mark_price);
    const prev = num(s.prev_day_mark_price);
    const m = upsert('phoenix', s.symbol, {
      mark,
      oracle: num(s.oracle_price),
      prev24: prev,
      vol24: num(s.day_volume_usd),
      oi: num(s.open_interest) != null && mark ? num(s.open_interest) * mark : undefined,
      rate1h: num(s.current_funding_rate) != null ? num(s.current_funding_rate) / 100 : undefined,
      maxLev: LEV.get(s.symbol) ?? undefined,
    });
    if (still && m.bid == null) m.mid = null; // the live prices have stopped: the row shows the mark, which these polls keep fresh
  }
  status.ok();
}

export async function start(s) {
  status = s;
  restBooks('phoenix', !open);
  await loadMeta();
  await poll();
  every(5000, poll, (e) => status.fail(e));
  setInterval(() => loadMeta().catch(() => {}), 10 * 60_000);
  feed = stream({
    url: `${API.replace('https', 'wss')}/ws`,
    status,
    onOpen: (send) => {
      send({ type: 'subscribe', subscription: { channel: 'allMids' } });
      follow(send, syms);
      L.again();
    },
    onMessage: (d) => {
      status.msg();
      if (d.channel === 'l2Book') {
        const how = L.came(d.coin),
          m = how != null && markets.get(key('phoenix', d.coin));
        if (!m) return;
        setBook('phoenix', d.coin, d.bids, d.asks, d.timestamp ? d.timestamp * 1000 : undefined);
        if (!how) m.bid = m.ask = null;
        return;
      }
      if (d.channel === 'allMids') {
        for (const [sym, mid] of Object.entries(d.mids))
          if (markets.has(key('phoenix', sym)) && markets.get(key('phoenix', sym)).bid == null)
            upsert('phoenix', sym, { mid }); // its book says it better
      } else if (d.channel === 'trades') {
        for (const t of d.trades || []) {
          const q = num(t.baseAmount),
            usd = num(t.quoteAmount);
          if (!q) continue;
          addTrade('phoenix', t.symbol, {
            t: num(t.timestamp) * 1000,
            p: usd / q,
            q,
            usd,
            side: t.side === 'bid' ? 'buy' : 'sell',
          });
        }
      }
    },
  });
}

// On a thin book the last trades jump from the bid to the ask, and an hour can close further from the mark than the mark went in all of it. Where one hour in ten of the
// last ten days does, the market is drawn from its mark, the others from their trades: 15 to 44% of the hours of the currencies, 4% at most elsewhere (28 December 2026).
// Read again with every list of hours that is asked for; the first chart of a market asks for its own.
const THIN = new Map();
export const thin = (sym) => THIN.get(sym) === true;
function weigh(sym, r) {
  const l = r.slice(-240).filter((c) => c.markClose > 0 && c.markHigh > c.markLow),
    out = l.filter(
      (c) => Math.abs(c.close / c.markClose - 1) > Math.max(4e-4, (c.markHigh - c.markLow) / c.markClose),
    ).length;
  if (r.length >= 100) THIN.set(sym, out > l.length * 0.1);
}
export async function candles(sym, tf = '1m', limit = 300, o = {}) {
  const ask = (step, n, end = '') =>
    getJSON(`${API}/v1/candles/${encodeURIComponent(sym)}?timeframe=${step}&limit=${n}${end}`, {
      status,
      prio: o.prio ?? 0,
      ttl: 5000,
    });
  const [r] = await Promise.all([
    ask(tf, Math.min(limit, 1000), o.end ? `&endTime=${o.end * 1000 - 1}` : ''),
    tf !== '1h' && limit >= 100 && !THIN.has(sym)
      ? ask('1h', 240)
          .then((l) => weigh(sym, l))
          .catch(() => {})
      : null,
  ]);
  if (tf === '1h') weigh(sym, r);
  const own = thin(sym);
  return r.map((c) => ({
    time: Math.floor(c.time / 1000),
    ...(own && c.markClose > 0
      ? { open: c.markOpen, high: c.markHigh, low: c.markLow, close: c.markClose }
      : { open: c.open, high: c.high, low: c.low, close: c.close }),
    volume: c.volumeQuote,
    mark: c.markClose,
    markOpen: c.markOpen,
  }));
}

export async function book(sym) {
  const m = markets.get(key('phoenix', sym));
  if (m?.book && Date.now() - m.book.rx < 5000 && m.book.bids.length >= 5 && m.book.asks.length >= 5) return m.book;
  const r = await getJSON(`${API}/v1/view/market/${encodeURIComponent(sym)}`, { status, prio: 0, ttl: 1000 });
  const ob = r.market.l2Orderbook;
  return { bids: ob.bids, asks: ob.asks };
}

export async function trades(sym) {
  const m = markets.get(key('phoenix', sym));
  return m ? m.trades.slice(-80) : [];
}
