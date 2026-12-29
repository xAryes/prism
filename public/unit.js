// One price, one coin. Some DEXs quote a cheap coin by the thousand (1000PEPE, kBONK): what they send is turned here into the price of one
// coin and a number of coins, as it enters the page, so that a price, an order, a chart or an alert never has to say "×1000".
const OF = new Map(); // market → how many coins its price is for, when it is more than one
const BEFORE = { k: 1e3, 1000: 1e3, 10000: 1e4, 100000: 1e5, 1000000: 1e6, '1M': 1e6 };
/** how many coins the price of this market is for */
export const unitOf = (k) => OF.get(k) || 1;
/** the same for a trade, which can come before its market's row: its name says it (1000PEPEUSDT, kPEPE, SHIB1000USDT) */
const unitBy = (t) => {
  const n = OF.get(`${t.venue}:${t.sym}`);
  if (n || !t.base || !t.sym) return n || 1;
  const i = t.sym.indexOf(t.base);
  return i > 0 ? BEFORE[t.sym.slice(0, i)] || 1 : i === 0 && t.sym.startsWith('1000', t.base.length) ? 1e3 : 1;
};
const P = (v, n) => (Number.isFinite(v) ? +(v / n).toPrecision(12) : v);

/** a market's row, or the part of it that changed */
export function rowOne(u) {
  if (u.mult > 1) OF.set(u.k, u.mult);
  const n = OF.get(u.k);
  if (n) {
    for (const f of ['mid', 'mark', 'oracle', 'bid', 'ask']) if (u[f] != null) u[f] = P(u[f], n);
  }
  delete u.mult;
  return u;
}
export function bookOne(k, b) {
  const n = unitOf(k);
  if (n === 1) return b;
  const f = (l) => l?.map(([p, q, ...x]) => [P(p, n), q * n, ...x]);
  return { ...b, bids: f(b.bids), asks: f(b.asks), ...(b.top ? { top: b.top.map((p) => P(p, n)) } : null) };
}
export function tradeOne(t) {
  const n = unitBy(t);
  if (n > 1) {
    t.p = P(t.p, n);
    if (t.q != null) t.q *= n;
  }
  return t;
}
export function candlesOne(k, d) {
  const n = unitOf(k);
  if (n > 1) for (const c of d?.candles || []) for (const f of ['open', 'high', 'low', 'close']) c[f] = P(c[f], n);
  return d;
}
/** the liquidation map of a market */
export function mapOne(k, d) {
  const n = unitOf(k);
  if (n > 1 && d?.cells) {
    for (const f of ['lo', 'hi', 'step', 'last']) d[f] = P(d[f], n);
    for (const l of Object.values(d.top || {})) for (const c of l) c.price = P(c.price, n);
  }
  return d;
}
/** a price step picked in the order book ("market~step"), said to the server the way the DEX writes it */
export function stepSent(id) {
  const i = id.lastIndexOf('~'),
    n = unitOf(id.slice(0, i));
  return n > 1 ? `${id.slice(0, i)}~${+(+id.slice(i + 1) * n).toPrecision(8)}` : id;
}
/** a price kept in this browser from the days a market like this was drawn by the thousand, brought back to one coin */
export const keptOne = (k, p, now) => {
  const n = unitOf(k);
  return n > 1 && now > 0 && p > now * n * 0.02 ? P(p, n) : p;
};
