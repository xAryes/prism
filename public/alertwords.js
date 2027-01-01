// An alert: what it is, when it rings and how it is told. Shared by the page (alerts.js) and by the server (server/telegram.mjs), so a card on the
// screen and a message on a phone ring on the same thing and say it in the same words.
import { px, usd, pct, rateIn, FUNIT, FUNIT_LABEL, VENUE_SHORT } from './format.js';
import { firmOf } from './funds.js';

export const WINS = { ch5: '5 min', ch1h: '1 hour', ch24: '24 hours' },
  COOL = 300_000,
  LIQ_COOL = 30_000;

/** "59.4", "59,4", "1,515.3", "$5M", "250k" and, with a base, "+2%" or "-3%" */
export function parseLevel(text, base = null) {
  let t = String(text || '')
    .trim()
    .replace(/[\s$]/g, '')
    .replace(/[−–]/g, '-');
  if (!t) return NaN;
  const rel = /^([+-]?)([\d.,]+)%$/.exec(t);
  const num = (s) => {
    const c = s.split(',').length - 1;
    if (c === 1 && !s.includes('.') && !/,\d{3}$/.test(s)) s = s.replace(',', '.');
    return +s.replace(/,/g, '');
  };
  if (rel) return base == null ? NaN : base * (1 + ((rel[1] === '-' ? -1 : 1) * num(rel[2])) / 100);
  const m = /^([+-]?)([\d.,]+)([kmb]?)%?$/i.exec(t);
  if (!m) return NaN;
  return (m[1] === '-' ? -1 : 1) * num(m[2]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[3].toLowerCase()] || 1);
}

/** the figure an alert watches, on a market's row. on: 'mark' for the liquidation of a position, which comes on the mark price of its DEX */
export const valueOf = (r, a) =>
  a.metric === 'price'
    ? a.on === 'mark'
      ? (r?.mark ?? r?.mid)
      : r?.mid
    : a.metric === 'funding'
      ? r?.rate1h
      : a.metric === 'oi'
        ? r?.oi
        : a.metric === 'move'
          ? r?.[a.win]
          : null;
/** funding that turns: at zero nobody pays, and it has not turned yet */
const turns = (a) => a.metric === 'funding' && a.value === 0;
/** has that figure reached the level */
export const met = (a, v) =>
  a.metric === 'move'
    ? Math.abs(v) >= a.value
    : turns(a)
      ? a.op === 'above'
        ? v > 0
        : v < 0
      : a.op === 'above'
        ? v >= a.value
        : v <= a.value;
/** the figure to compare the next one with: of a funding that stops at zero, the side it was on before */
export const lastOf = (a, was, v) => (turns(a) && v === 0 && Number.isFinite(was) ? was : v);
/** a level, or a figure, the way its kind is written; u: the funding unit of whoever reads it */
export const level = (a, v = a.value, u = FUNIT.u) =>
  a.metric === 'price'
    ? px(v)
    : a.metric === 'funding'
      ? `${rateIn(v, u)}${FUNIT_LABEL[u] || ''}`
      : a.metric === 'move'
        ? `${+(Math.abs(v) * 100).toFixed(2)}%`
        : usd(v);
/** A wallet somebody follows is an alert too: metric 'whale', k 'wallet:0x…'. It rings on what that wallet does, not on a level */
export const walletIn = (a) => (a.metric === 'whale' ? a.k.slice(7) : ''),
  shortOf = (w) => firmOf(w) || `${w.slice(0, 6)}…${w.slice(-4)}`;
/** what a wallet did, in one sentence. m: a move of server/whales.mjs */
export function sayMove(m) {
  const it = `${m.base} ${m.side}`,
    left = m.left ? `, ${usd(m.left)} now` : '';
  return m.kind === 'opened'
    ? `Opened a ${usd(m.usd)} ${it}`
    : m.kind === 'closed'
      ? `Closed its ${usd(m.usd)} ${it}${m.pnl == null ? '' : `, ${m.pnl < 0 ? 'lost' : 'made'} ${usd(Math.abs(m.pnl))}`}`
      : m.kind === 'turned'
        ? `Turned ${m.side} on ${m.base}${left}`
        : m.kind === 'added'
          ? `Added ${usd(m.usd)} to its ${it}${left}`
          : `Cut ${usd(m.usd)} of its ${it}${left}`;
}
/** the largest of what it did since the last ring, and how many more */
export const sayMoves = (l) => {
  const top = [...l].sort((a, b) => b.usd - a.usd)[0];
  return `${sayMove(top)}${l.length > 1 ? ` · ${l.length - 1} more change${l.length > 2 ? 's' : ''}` : ''}`;
};
/** "SOL above 65.000", "NVDA moves 3% in 1 hour", "Any liquidation over $500K" */
export function sayAlert(a, name, verb = '', u) {
  if (a.metric === 'whale') return `Whale ${shortOf(walletIn(a))}`;
  if (a.metric === 'funding' && a.value === 0)
    return `${name} funding turns ${a.op === 'above' ? 'positive' : 'negative'}`;
  if (a.metric === 'move') return `${name} moves ${level(a)} in ${WINS[a.win]}`;
  if (a.metric === 'liq')
    return a.scope === 'any'
      ? `Any liquidation over ${usd(a.value)}`
      : `${name} liquidation over ${usd(a.value)}${a.scope === 'coin' ? ', any DEX' : ''}`;
  return `${name}${{ price: '', funding: ' funding', oi: ' open interest' }[a.metric]} ${verb}${a.op} ${level(a, a.value, u)}`;
}
/** what happened once it rang: the figure or the trade t, and where; r: the market's row */
export function told(a, r, { v, t, away, moves } = {}, u) {
  if (moves) return `${sayMoves(moves)}${away ? ' · while Prism was closed' : ''}`;
  const on = (id) => VENUE_SHORT[id] || id,
    s = t
      ? `${t.side === 'sell' ? 'Long' : 'Short'} liquidated on ${on(t.venue)} · ${usd(t.usd)} at ${px(t.p)}`
      : a.metric === 'move'
        ? `${pct(v)} in ${WINS[a.win]} · ${px(r.mid)} on ${on(r.venue)}`
        : `${level(a, v, u)} on ${on(r.venue)}`;
  return away ? `${s} · crossed while Prism was closed` : s;
}
/** two alerts that would ring as one: same market, same level, and set for the same position */
export const alike = (a, b) =>
  a.k === b.k &&
  a.metric === b.metric &&
  a.op === b.op &&
  a.win === b.win &&
  a.scope === b.scope &&
  a.of === b.of &&
  Math.abs(a.value - b.value) <= Math.abs(b.value) * 1e-8;
/** what both sides keep of an alert, in one order; what only one browser knows (seen or not, the last value) is left out */
const KEPT = [
  'id',
  'k',
  'metric',
  'op',
  'value',
  'win',
  'scope',
  'on',
  'of', // the position it was set for (holding.js): two wallets can have their liquidation at the same price
  'repeat',
  'active',
  'createdAt',
  'firedAt',
  'fires',
  'said',
];
export const bare = (a) => Object.fromEntries(KEPT.map((k) => [k, a[k]]).filter(([, v]) => v != null));
/** the same alert says the same thing here */
export const sigOf = (a) =>
  JSON.stringify(KEPT.map((k) => (k === 'repeat' ? !!a[k] : k === 'active' ? a[k] !== false : (a[k] ?? null))));
