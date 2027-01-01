// What somebody holds, worked out at the prices and the rates of now: profit, the way to a liquidation, what funding costs in a day here and what the same position would pay on the other DEXs.
// /api/wallet gives the account once a minute; between two readings everything follows the live rows. Nothing here touches the page: mywallets.js draws it.
import { VENUES, usd, pct } from './format.js';
import { profitAt } from './wallet.js';
import { fundingCut } from './fees.js';

const plain = (v, d = 1) => pct(Math.abs(v), d).replace(/^[+−]/, '');
/** p: a position of /api/wallet · r: its market on Hyperliquid, null when its feed is quiet · day: the usual move of the asset in a day, 0.02 for 2%
 *  → q: coins, below zero when short · off: how far the mark price, the one Hyperliquid liquidates on, has to go to its liquidation · past: it went past it since the account was read · days: off in usual days · fund: dollars received in a day, below zero when paid */
export function now(p, r, day) {
  const q = ((p.side === 'long' ? 1 : -1) * p.usd) / p.px,
    at = r?.mid > 0 ? r.mid : p.px,
    mark = r?.mark > 0 ? r.mark : r?.mid > 0 ? r.mid : p.mark || p.px,
    past = p.liq > 0 && (q > 0 ? p.liq >= mark : p.liq <= mark),
    off = p.liq > 0 && !past ? p.liq / mark - 1 : null,
    rate = Number.isFinite(r?.rate1h) ? r.rate1h : null;
  return {
    ...p,
    q,
    px: at,
    mark,
    usd: Math.abs(q) * at,
    pnl: p.pnl + q * (at - p.px),
    off,
    past,
    days: off != null && day > 0 ? Math.abs(off) / day : null,
    rate,
    fund: rate == null ? null : -q * at * rate * 24,
  };
}
/** an account read longer ago than that, in ms, is told as it was then: what it holds may have been closed since */
export const OLD = 300_000;
/** enough is open there for this position to be one among others: a million dollars, and ten times its size */
export const roomFor = (p) => Math.max(1e6, p.usd * 10);
/** The same position on the other DEXs, at their rates of now and with what the DEX keeps of them, in the order of the menus: nothing is ranked. rows: every market of the asset · fair(r): it has a funding rate, and answers */
export function elsewhere(p, rows, fair = () => true) {
  const by = new Map();
  for (const r of rows) {
    if (r.venue === 'hyperliquid' || !Number.isFinite(r.rate1h) || !(r.oi >= roomFor(p)) || !fair(r)) continue;
    if (!(by.get(r.venue)?.oi >= r.oi)) by.set(r.venue, r);
  }
  return VENUES.flatMap(([venue]) => {
    const r = by.get(venue);
    if (!r) return [];
    const fund = -p.q * p.px * r.rate1h * 24;
    return [{ venue, rate: r.rate1h, fund: fund * fundingCut(venue, fund < 0) }];
  });
}
/** the one worth a line: at least a dollar a day better, and 1% of the position in a year. null when there is none */
export function worth(p, list) {
  if (p.fund == null || !list.length) return null;
  const b = list.reduce((a, x) => (x.fund > a.fund ? x : a)),
    d = b.fund - p.fund;
  return d >= 1 && (d * 365) / p.usd >= 0.01 ? b : null;
}
const nil = (v) => Math.abs(v) < 0.005;
/** dollars of a day, to the cent under one: "$12", "$0.40" */
export const daily = (v) => {
  const a = Math.abs(v);
  return nil(a) ? '$0' : a < 0.995 ? `$${a.toFixed(2)}` : usd(a);
};
/** "pays $12", "receives $0.40", "pays nothing" */
export const pays = (v) => (v == null ? '--' : nil(v) ? 'pays nothing' : `${v < 0 ? 'pays' : 'receives'} ${daily(v)}`);
/** here against there, in a line: "Pays $12 a day in funding here, $3 on Aster". name: the other DEX, as it is printed */
export function against(here, there, name) {
  const s = pays(here),
    then = nil(there)
      ? 'nothing'
      : here < 0 === there < 0 && !nil(here)
        ? daily(there)
        : `would ${there < 0 ? 'pay' : 'receive'} ${daily(there)}`;
  return `${s[0].toUpperCase()}${s.slice(1)} a day in funding here, ${then} on ${name}`;
}
/** "2.2 daily moves": how many usual days of the asset a distance is */
export const moves = (d) => `${d < 9.95 ? d.toFixed(1) : Math.round(d)} daily moves`;

/** Several accounts as one. ws: answers of /api/wallet → the same shape, each position with the account it is in */
export function together(ws) {
  const withA = (w) => w.pos.map((p) => ({ ...p, a: w.a }));
  if (ws.length === 1) return { ...ws[0], pos: withA(ws[0]), orders: ordersOf(ws[0]) };
  const sum = (f) => ws.reduce((s, w) => s + (f(w) || 0), 0),
    lines = ws.map((w) => w.pnl).filter((l) => l.length),
    t = [...new Set(lines.flatMap((l) => l.map((x) => x[0])))].sort((a, b) => a - b),
    pnl = t.map((x) => [x, Math.round(lines.reduce((s, l) => s + (x < l[0][0] ? 0 : profitAt(l, x)), 0))]),
    by = (k) => (pnl.length ? pnl.reduce((p, q) => (k * q[1] > k * p[1] ? q : p)) : null),
    O = ws.map(ordersOf);
  return {
    at: Math.min(...ws.map((w) => w.at)),
    since: t[0] ?? null,
    made: ws.every((w) => w.made != null) ? sum((w) => w.made) : null, // one that is not known, and the sum is not either
    av: sum((w) => w.av),
    n1: sum((w) => w.n1),
    pnl,
    low: by(-1),
    high: by(1),
    pos: ws.flatMap(withA),
    orders: {
      n: O.reduce((s, o) => s + o.n, 0),
      some: O.some((o) => o.some) || undefined,
      list: O.flatMap((o) => o.list).sort((p, q) => Math.abs(p.off) - Math.abs(q.off)),
    },
  };
}
/** its orders. some: they could not be read, which is not the same as none. A server of before tells only the large ones */
const ordersOf = (w) => {
  if (w.orders === null) return { n: 0, list: [], some: true };
  const o = w.orders || { n: w.waits || 0, list: (w.wait || []).map((x) => ({ ...x, kind: 'limit' })) };
  return { n: o.n, list: o.list.map((x) => ({ ...x, a: w.a })) };
};
/** a hundredth of all that is open, or less: said to be small, never left out */
const small = (p, all) => p.usd < all * 0.01;
/** The totals of the positions as they are now. read: the same account as it was read, for what has moved since
 *  → fundN: on how many of them the funding is known · near: the nearest to its liquidation · lead: the one to speak of first, a small one only when no larger one is close */
export function totals(pos, read) {
  const sum = (f) => pos.reduce((s, p) => s + (f(p) || 0), 0),
    pnl = sum((p) => p.pnl),
    usdAll = sum((p) => p.usd),
    some = pos.filter((p) => p.fund != null),
    nearest = (l) =>
      l
        .filter((p) => p.off != null || p.past)
        .sort((a, b) => (a.past ? 0 : Math.abs(a.off)) - (b.past ? 0 : Math.abs(b.off)))[0],
    near = nearest(pos),
    big = nearest(pos.filter((p) => !small(p, usdAll)));
  return {
    pnl,
    usd: usdAll,
    long: sum((p) => (p.q > 0 ? p.usd : 0)),
    short: sum((p) => (p.q < 0 ? p.usd : 0)),
    fund: some.length ? sum((p) => p.fund) : pos.length ? null : 0,
    fundN: some.length,
    made: read.made == null ? null : read.made + pnl - read.pos.reduce((s, p) => s + p.pnl, 0),
    av: read.av + pnl - read.pos.reduce((s, p) => s + p.pnl, 0),
    near,
    lead: close(big) ? big : near,
  };
}
/** close enough to be the first thing said: under 5%, or three usual days */
export const close = (p) =>
  !!p && (p.past || (p.off != null && Math.abs(p.off) < 0.05) || (p.days != null && p.days < 3));
/** "1.7 times what ETH usually moves in a day" */
export const inDays = (p) =>
  p.days == null
    ? ''
    : p.days < 0.95
      ? `less than what ${p.base} usually moves in a day`
      : p.days < 1.05
        ? `what ${p.base} usually moves in a day`
        : `${p.days < 9.95 ? p.days.toFixed(1) : Math.round(p.days)} times what ${p.base} usually moves in a day`;
/** What matters, in a sentence, and what stands behind it. T: totals() · W: the account as read · its: an example, somebody else's · on(a): the name of the wallet a position is in, '' when there is only one */
export function say(T, W, { its = false, on = () => '' } = {}) {
  const n = W.n1,
    P = T.lead,
    who = its ? 'Its' : 'Your',
    name = (p) =>
      `${small(p, T.usd) ? 'small ' : ''}${p.base} ${p.side}${small(p, T.usd) ? ` (${usd(p.usd)})` : ''}${on(p.a) ? ` on ${on(p.a)}` : ''}`,
    it = P && name(P),
    first =
      T.near !== P
        ? ` ${who} ${name(T.near)} is closer${T.near.past ? ', past its own' : `, at ${plain(T.near.off)}`}.`
        : '',
    flat = Math.abs(T.pnl) < 0.5,
    made = flat
      ? `${its ? 'It is' : 'You are'} level on what ${its ? 'it holds' : 'you hold'}`
      : `${its ? 'It is' : 'You are'} ${T.pnl > 0 ? 'up' : 'down'} ${usd(Math.abs(T.pnl))} on ${n > 1 ? `${n} positions` : 'one position'}`,
    cost =
      T.fund == null || Math.abs(T.fund) < 1
        ? ''
        : ` Funding ${T.fund < 0 ? 'costs' : 'brings'} ${its ? 'it' : 'you'} ${usd(Math.abs(T.fund))} a day${T.fundN < n ? ` on ${T.fundN} of ${n} positions` : ''}.`;
  if (!n)
    return !W.made && !W.av
      ? [
          `${its ? 'This wallet has' : 'You have'} never traded perps on Hyperliquid.`,
          'Check the address: it is the one of the account itself, not of an API wallet.',
        ]
      : ['Nothing open now.', `What ${its ? 'it' : 'you'} open${its ? 's' : ''} shows here within a minute.`];
  if (P?.past)
    return [
      `The price went past the liquidation of ${who.toLowerCase()} ${it}.`,
      `The account is read again now.${first}`,
    ];
  if (close(P))
    return [
      `${who} ${it} ${P.old ? 'was' : 'is'} ${plain(P.off)} from its liquidation${P.old ? ' when it was last read' : ''}.`,
      `${P.days == null ? '' : `That is ${inDays(P)}. `}${made}.${cost}${first}`,
    ];
  return [
    `${made}.`,
    `${P ? `The nearest liquidation is ${its ? 'its' : 'your'} ${it}, ${Math.abs(P.off) > 2 ? 'far' : plain(P.off)} away.` : `Hyperliquid gives no liquidation price for what ${its ? 'it holds' : 'you hold'}.`}${cost}`,
  ];
}

// ---------- alerts on a position ----------
/** the price at which its liquidation is x away (0.1 for 10%) */
export const priceAt = (p, x) => p.liq / (1 + (p.side === 'long' ? -x : x));
/** the steps offered: three at most, those the price has not come to yet. on: those that are set already */
export const stepsFor = (p, on = []) =>
  p.off == null || Math.abs(p.off) > 2
    ? [...on].sort((a, b) => b - a) // what is set can still be taken off
    : [0.2, 0.1, 0.05, 0.02, 0.01]
        .filter((x) => x < Math.abs(p.off) * 0.95)
        .slice(0, 3)
        .concat(on)
        .filter((x, i, l) => l.indexOf(x) === i)
        .sort((a, b) => b - a);
/** the name of a position and a step in the alert itself: two wallets can have their liquidation at the same price. Shortened so that the address is not in it: an alert goes to the server when Telegram is on */
export function tagOf(p, x) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (const c of `${p.a}|${p.k || p.base}|${p.side}|${x}`) {
    a = Math.imul(a ^ c.charCodeAt(0), 2654435761);
    b = Math.imul(b ^ c.charCodeAt(0), 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
const sameOne = (k, p) => k.a === p.a && k.base === p.base && k.side === p.side && (!k.k || !p.k || k.k === p.k);
/** the alert set at x from the liquidation of p, when there is one that lives. kept: as for retune(), for those set before an alert said whose it was */
export const bellOf = (alerts, kept, p, x) =>
  alerts.find(
    (z) => z.active && (z.of ? z.of === tagOf(p, x) : !!kept[z.id] && kept[z.id].x === x && sameOne(kept[z.id], p)),
  );
/** the alerts of this account that lost their note: turned off, then brought back with Undo → { id: what retune() keeps of it } */
export function adopt(alerts, kept, w, steps) {
  const out = {},
    l = alerts.filter((z) => z.active && z.of && !kept[z.id]);
  if (l.length)
    for (const p of w.pos.map((q) => ({ ...q, a: w.a })))
      for (const x of steps) {
        const z = l.find((y) => y.of === tagOf(p, x));
        if (z) out[z.id] = { a: w.a, base: p.base, k: p.k, side: p.side, x };
      }
  return out;
}
/** A liquidation price moves when money is added or the size changes, so the alerts set on it move too. kept: { alert id: { a, base, k, side, x } } · w: an account just read, with all it holds (n1: how many) · alerts: [{ id, value, active }]
 *  → move: [[id, price]], gone: [id] whose position was closed, lost: [id] removed by hand. Only a position that is no longer there takes its alert away: not a list that was cut, nor a liquidation price that is not given for now */
export function retune(kept, w, alerts) {
  const out = { move: [], gone: [], lost: [] },
    whole = Array.isArray(w.pos) && !(w.n1 > w.pos.length);
  for (const [id, k] of Object.entries(kept)) {
    const al = alerts.find((x) => x.id === id);
    if (!al) {
      out.lost.push(id);
      continue;
    }
    if (k.a !== w.a) continue;
    const p = (w.pos || []).find((x) => sameOne(k, { ...x, a: w.a }));
    if (!p) {
      if (whole) out[al.active ? 'gone' : 'lost'].push(id); // one that rang stays in the list of what rang
    } else if (al.active && p.liq > 0 && Math.abs(priceAt(p, k.x) / al.value - 1) > 0.001)
      out.move.push([id, priceAt(p, k.x)]);
  }
  return out;
}
