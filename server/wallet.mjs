// One account of Hyperliquid, opened from the Whales page or by its address: what it has made since its first day, what it holds, what holding it has cost, and when it last
// traded. All of it is Hyperliquid's own count, and public. What is held costs 4 of the 1,200 points a minute allows, the rest up to 180: each part is asked again at its own pace, and
// all the accounts together take less than half of the minute. The markets keep the rest.
import { xm } from './store.mjs';
import { costOf, hl } from './exchanges/hl.mjs';
import { isWallet } from './whales.mjs';
import { levels, toldOrder } from './whaleorders.mjs';
import { num } from './util.mjs';

const MINUTE = 60_000,
  SHARE = 520, // points the accounts may take in a minute, all of them together
  spent = [], // [when, points] of the last minute
  memo = new Map(); // address → { at, v: a promise of what is told, parts: what each question was last answered }
const r = (v, n = 5) => (v == null || !Number.isFinite(v) ? null : +v.toPrecision(n));
/** few enough points for a picture: the lowest and the highest of each part are kept, so that no fall is hidden */
export function thin(l, most = 300) {
  if (l.length <= most) return l;
  const out = [l[0]],
    step = (l.length - 2) / (most / 2 - 1);
  for (let i = 1; i < l.length - 1; i += step) {
    const part = l.slice(Math.floor(i), Math.max(Math.floor(i) + 1, Math.min(l.length - 1, Math.floor(i + step))));
    let lo = part[0],
      hi = part[0];
    for (const p of part) {
      if (p[1] < lo[1]) lo = p;
      if (p[1] > hi[1]) hi = p;
    }
    out.push(...(lo === hi ? [lo] : lo[0] < hi[0] ? [lo, hi] : [hi, lo]));
  }
  out.push(l.at(-1));
  return out;
}
/** fills: the newest first, as the exchange gives them: those of one instant keep its order. When each position was last bought or sold: only if the last fill leaves what is held now. Otherwise a fill is missing (the exchange gives the last 2,000), and nothing is said. */
export function lastTrades(fills, held) {
  const out = {};
  for (const f of [...fills].sort((a, b) => b.time - a.time)) {
    if (f.coin in out || !(f.coin in held)) continue;
    const after = num(f.startPosition) + num(f.sz) * (f.side === 'B' ? 1 : -1);
    out[f.coin] = Math.abs(after - held[f.coin]) <= Math.abs(held[f.coin]) * 1e-6 ? f.time : null;
  }
  return out;
}
/** states: clearinghouseState of each of its books · book: portfolio · fills: userFills, null when they were not asked · market(k) → { base, mult, mid, mark }
 *  Every position is told, whatever their number: a page that draws fewer says so itself. */
export function tell(a, states, book, fills, market) {
  const all = Object.fromEntries(book || []).perpAllTime, // allTime counts spot coins too, and nothing else here does
    pnl = (all?.pnlHistory || []).map(([t, v]) => [t, Math.round(num(v))]),
    held = {},
    pos = [];
  for (const { position: x } of states.flatMap((s) => s.assetPositions || [])) {
    const s = num(x.szi),
      e = num(x.entryPx),
      liq = num(x.liquidationPx),
      m = market(x.coin) || { base: x.coin.split(':').at(-1), mult: 1 }, // a market Prism does not list: it is held all the same
      // Hyperliquid liquidates on its mark price, not on the middle of the book: what the position is worth there, over its size
      mark = num(x.positionValue) / Math.abs(s) || m.mark || m.mid,
      at = m.mid ?? m.mark ?? mark;
    if (!s || !(at > 0)) continue;
    held[x.coin] = s;
    pos.push({
      k: x.coin,
      base: m.base,
      side: s > 0 ? 'long' : 'short',
      usd: Math.round(Math.abs(s) * at),
      px: r(at / m.mult, 7),
      mark: r(mark / m.mult, 7),
      e: r(e / m.mult, 7),
      liq: liq > 0 ? r(liq / m.mult, 7) : null,
      off: liq > 0 ? r(liq / mark - 1, 4) : null,
      cross: x.leverage?.type === 'cross' || undefined, // its liquidation then moves with everything else the account holds
      pnl: Math.round(s * (at - e)),
      fund: Math.round(num(x.cumFunding?.sinceOpen) || 0), // paid when above zero
      lev: num(x.leverage?.value),
    });
  }
  const last = lastTrades(fills || [], held),
    by = (k) => (pnl.length ? pnl.reduce((p, q) => (k * q[1] > k * p[1] ? q : p)) : null);
  return {
    a,
    n: `${a.slice(0, 6)}…${a.slice(-4)}`,
    at: Date.now(),
    since: pnl[0]?.[0] ?? null,
    made: pnl.at(-1)?.[1] ?? null,
    low: by(-1),
    high: by(1),
    pnl: thin(pnl),
    av: Math.round(states.reduce((s, x) => s + (num(x.marginSummary?.accountValue) || 0), 0)),
    fund: pos.reduce((s, p) => s + p.fund, 0),
    n1: pos.length,
    pos: pos.sort((p, q) => q.usd - p.usd).map((p) => ({ ...p, last: last[p.k] ?? null })),
  };
}
/** Every order of an account that waits, the nearest to the price first, its stops included: what whoever owns it wants to see. whaleorders.mjs tells only the large ones, added up.
 *  list: frontendOpenOrders · market(k), as for tell() → { n: how many, list: the first of them }. usd: null for a stop that closes whatever is held by then */
export function ordersIn(list, market, most = 40) {
  const out = [];
  for (const o of list || []) {
    const m = market(o.coin),
      now = m && (o.isTrigger ? (m.mark ?? m.mid) : (m.mid ?? m.mark)), // a stop waits for the mark price
      px = num(o.isTrigger ? o.triggerPx : o.limitPx),
      q = num(o.sz);
    if (!(now > 0) || !(px > 0)) continue; // a spot order, or a market Prism does not list
    out.push({
      k: o.coin,
      base: m.base,
      side: o.side === 'B' ? 'buy' : 'sell',
      kind: !o.isTrigger ? 'limit' : /^take/i.test(o.orderType || '') ? 'take' : 'stop',
      usd: q > 0 ? Math.round(q * px) : null,
      px: r(px / m.mult, 7),
      off: r(px / now - 1, 4),
      t: o.timestamp,
      close: !!(o.reduceOnly || o.isPositionTpsl) || undefined,
    });
  }
  out.sort((p, q) => Math.abs(p.off) - Math.abs(q.off));
  return { n: out.length, list: out.slice(0, most) };
}
const ok = (s) => {
  if (!Array.isArray(s?.assetPositions)) throw new Error('no positions in the answer'); // not the same as none: an alert would be taken away for it
  return s;
};
// how old each part of an account may be. What is held is asked each time; the rest hardly changes, unless what is held did
const AGE = { orders: 3 * MINUTE, book: 10 * MINUTE, fills: 30 * MINUTE },
  ASK = {
    states: (a) => [
      { type: 'clearinghouseState', user: a },
      { type: 'clearinghouseState', user: a, dex: 'xyz' },
    ],
    orders: (a) => [
      { type: 'frontendOpenOrders', user: a },
      { type: 'frontendOpenOrders', user: a, dex: 'xyz' },
    ],
    book: (a) => [{ type: 'portfolio', user: a }],
    fills: (a) => [{ type: 'userFills', user: a }],
  };
export const weigh = (part) => ASK[part]('').reduce((n, q) => n + costOf(q), 0);
/** Which parts to ask now. had: when each was last answered, and for which holdings · sig: what is held now, when it is known · room: points left to the accounts in this minute
 *  → the parts beside the positions, or null when there is no room for an account never read */
export function partsDue(had, { t = Date.now(), sig = null, fills = false, room = SHARE } = {}) {
  const out = [];
  let left = room - weigh('states');
  for (const p of ['book', 'orders', ...(fills ? ['fills'] : [])]) {
    const x = had[p],
      moved = sig != null && p !== 'fills' && x?.sig !== sig && t - x?.at > MINUTE / 2; // the fills of before say nothing of what moved since: lastTrades() sees it
    if (x && t - x.at < AGE[p] && !moved) continue;
    if (weigh(p) <= left) left -= weigh(p);
    else if (!x && p !== 'fills')
      return null; // the day of the last trade can wait, the rest cannot
    else continue;
    out.push(p);
  }
  return left < 0 ? null : out;
}
const sigOf = (states) =>
    states
      .flatMap((s) => s.assetPositions.map(({ position: x }) => `${x.coin}${x.szi}`))
      .sort()
      .join(),
  openOf = (states) =>
    states.reduce((n, s) => n + s.assetPositions.reduce((k, { position: x }) => k + (num(x.unrealizedPnl) || 0), 0), 0),
  take = (...parts) => spent.push([Date.now(), parts.reduce((n, p) => n + weigh(p), 0)]),
  room = () => {
    while (spent.length && Date.now() - spent[0][0] > MINUTE) spent.shift();
    return SHARE - spent.reduce((n, x) => n + x[1], 0);
  };
/** due: the parts already counted, asked with the positions */
async function read(a, had, due) {
  const get = (p) => Promise.all(ASK[p](a).map((q) => hl(q, p === 'states' ? 0 : 1))),
    // without one of these the positions are told all the same, with what was known before
    some = (l) => l.map((p) => [p, get(p).catch(() => null)]),
    first = some(due),
    states = (await get('states')).map(ok),
    sig = sigOf(states),
    open = openOf(states),
    more = (partsDue(had, { sig, room: room() + weigh('states') }) || []).filter((p) => !due.includes(p)); // what is held changed: so did these
  if (more.length) take(...more);
  for (const [p, v] of [...first, ...some(more)]) {
    const l = await v;
    if (l) had[p] = { at: Date.now(), v: p === 'orders' ? l.flat() : l[0], open, sig };
  }
  const market = (k) => xm.get(`hyperliquid:${k}`),
    w = tell(a, states, had.book?.v, had.fills?.v, market),
    orders = had.orders?.v,
    wait = levels(orders, Date.now(), Math.min(100_000, Math.max(500, w.av * 0.02)))
      .map((o) => toldOrder(a, o))
      .filter(Boolean)
      .sort((p, q) => q.usd - p.usd);
  return {
    ...w,
    made: w.made == null ? null : w.made + Math.round(open - had.book.open), // with what the open positions did since it was counted
    wait: wait.slice(0, 8),
    waits: wait.length,
    orders: orders ? ordersIn(orders, market) : null,
  };
}
/** fills: also the day each position was last traded, which costs the most. null: not an address · 'wait': too many of them in a minute */
export function walletOf(address, { fills = false } = {}) {
  const a = String(address || '').toLowerCase(),
    t = Date.now();
  if (!isWallet(a)) return null;
  const was = memo.get(a);
  if (was && t - was.at < 12_000 && (!fills || was.fills)) return was.v; // the pages and the tabs that ask at once share one answer
  const parts = was?.parts || {},
    due = partsDue(parts, { t, fills, room: room() });
  if (!due) return 'wait';
  take('states', ...due);
  const v = read(a, parts, due);
  memo.delete(a);
  memo.set(a, { at: t, v, parts, fills });
  v.catch(() => {
    const m = memo.get(a);
    if (m?.v === v) m.at = 0; // asked again the next time; what was known of it stays
  });
  if (memo.size > 200) memo.delete(memo.keys().next().value);
  return v;
}
