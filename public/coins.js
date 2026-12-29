// One asset and all its markets: the figures every page shows for it, worked out in one place.
// Rows come from the stream (one for each market of each venue). A price quoted for a thousand coins is brought back to one.
import { VENUES, VENUE_KIND, VENUE_SHORT, VENUE_COLOR } from './format.js';

/** The DEXs whose price stands for an asset, the deepest first: the list of server/store.mjs. */
export const LEADS = ['hyperliquid', 'aster', 'lighter', 'grvt', 'edgex', 'extended', 'nado', 'gmx', 'variational'];
const RANK = new Map(LEADS.map((v, i) => [v, i]));

// ---------- which DEXs are looked at ----------
// '' = all of them, 'solana' = those of Solana, or one DEX
export const SCOPES = [
  ['', 'All DEXs', `${VENUES.length} together`],
  ['solana', 'Solana only', 'Phoenix, GM Trade, Jupiter…'],
];
export const KIND_NAME = { dex: 'Other chains', solana: 'Solana' };
export const inScope = (venue, s) => !s || venue === s || VENUE_KIND[venue] === s;
export const isScope = (s) => SCOPES.some((x) => x[0] === s);
export const isVenue = (s) => !!VENUE_SHORT[s];
export const scopeName = (s) => VENUE_SHORT[s] || SCOPES.find((x) => x[0] === s)?.[1] || 'All DEXs';

/** the price of a market, null when it has none */
export const one = (r) => (r?.mid > 0 ? r.mid : null);
/** The market that stands for the asset: price, moves, chart. Outside Solana: the first in line that holds a fair part of it, a tenth at least of
 *  its largest market. Without one, a DEX of Solana: an order book before a pool, then the most open interest. The rule of the server (leadOf in
 *  server/store.mjs). live(r): false for a venue that has gone quiet */
export function lead(rs, live = () => true) {
  let best = null,
    at = Infinity,
    top = 0;
  const size = (r) => (r.oi || 0) + (r.vol24 || 0);
  for (const r of rs) top = Math.max(top, size(r));
  for (const r of rs) {
    if (!(r.mid > 0)) continue;
    const k =
      (VENUE_KIND[r.venue] !== 'solana'
        ? (RANK.get(r.venue) ?? 35) + (size(r) < top * 0.1 ? 100 : 0)
        : r.spread != null
          ? 40
          : 90) + (live(r) ? 0 : 400);
    if (k < at || (k === at && (r.oi || 0) > (best.oi || 0))) {
      at = k;
      best = r;
    }
  }
  return best;
}
const pays = (r, borrow) => Number.isFinite(r.rate1h) && !borrow(r);

/** Every figure of one asset over the markets given.
 *  borrow(r): the rate is a fee for borrowing, not funding (pool venues) · live(r): the venue still talks */
export function sum(rs, { borrow = () => false, live = () => true, win = 5 } = {}) {
  if (!rs.length) return null;
  const L = lead(rs, live) || rs[0],
    order = [L, ...rs.filter((r) => r !== L).sort((a, b) => (b.oi || 0) - (a.oi || 0))];
  const first = (f) => {
    for (const r of order) if (Number.isFinite(r[f]) && live(r)) return r[f];
    return null;
  }; // the lead's own figure, or the next largest market's
  let oi = 0,
    vol = 0,
    fw = 0,
    fo = 0,
    lo = null,
    hi = null,
    b = 0,
    s = 0,
    fn = 0,
    was = 0,
    is = 0;
  const pay = [];
  for (const r of rs) {
    oi += r.oi || 0;
    vol += r.vol24 || 0;
    if (r.oi > 0 && Number.isFinite(r.oiCh1h) && r.oiCh1h > -1) {
      is += r.oi;
      was += r.oi / (1 + r.oiCh1h);
    } // the hour's change, over the markets that have one
    if (pays(r, borrow) && live(r)) {
      if (r.oi > 0) {
        fw += r.rate1h * r.oi;
        fo += r.oi;
      }
      pay.push(r);
    }
    const f = win === 30 ? r.f30 : r.f5;
    if (f?.n) {
      b += f.b;
      s += f.s;
      fn++;
    }
  }
  // the two ends of its funding: a market that holds under a thousandth of the asset has a rate that jumps every minute, and would be one of them four times in ten
  const real = pay.filter((r) => (r.oi || 0) >= oi * 0.001);
  for (const r of real.length > 1 ? real : pay) {
    if (!lo || r.rate1h < lo.rate1h) lo = r;
    if (!hi || r.rate1h > hi.rate1h) hi = r;
  }
  return {
    base: L.base,
    L,
    rs: order,
    px: one(L),
    ch5: first('ch5'),
    ch1h: first('ch1h'),
    ch24: first('ch24'),
    oi,
    oiCh1h: was > 0 && is >= oi * 0.5 ? is / was - 1 : null,
    vol24: vol,
    rate1h: fo ? fw / fo : null,
    lo,
    hi,
    range: lo && hi && lo !== hi ? hi.rate1h - lo.rate1h : null,
    flow: fn ? { b, s, net: b - s, n: fn } : null,
    n: new Set(rs.map((r) => r.venue)).size,
  };
}
/** Where something sits, venue by venue, largest first: [{ id, name, color, v, share }]. fold: the Solana venues as one part */
export function split(rs, f = 'oi', { fold = true, min = 0 } = {}) {
  const by = new Map(),
    sol = new Set(rs.filter((r) => r[f] > 0 && VENUE_KIND[r.venue] === 'solana').map((r) => r.venue)); // alone, a DEX of Solana goes by its own name
  let all = 0;
  for (const r of rs) {
    const v = r[f] || 0;
    if (!(v > 0)) continue;
    const id = fold && sol.size > 1 && sol.has(r.venue) ? 'solana' : r.venue;
    by.set(id, (by.get(id) || 0) + v);
    all += v;
  }
  return [...by]
    .map(([id, v]) => ({
      id,
      name: id === 'solana' ? 'Solana' : VENUE_SHORT[id] || id,
      color: VENUE_COLOR[id],
      v,
      share: v / all,
    }))
    .filter((x) => x.share >= min)
    .sort((a, b) => b.v - a.v);
}
/** who holds how much, on one line read against its whole length: [[share, colour], …], the largest first. No gap between them, a gap would shorten the
 *  largest; those too thin to be seen are one grey part, as is what is missing to make the whole */
export function shareBar(l, thin = 0.04) {
  const big = l.filter(([v], i) => !i || v >= thin),
    rest = 1 - big.reduce((s, [v]) => s + v, 0);
  return `<span class="wbar">${big.map(([v, c]) => `<i style="flex:${v.toFixed(4)};background:${c}"></i>`).join('')}${rest > 0.004 ? `<i class="rest" style="flex:${rest.toFixed(4)}"></i>` : ''}</span>`;
}
