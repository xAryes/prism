// One account of Hyperliquid, opened from the Whales page or by its address: what it has made since its first day, what it holds, what holding it has cost, and when it last
// traded. All of it is Hyperliquid's own count, and public. An account Prism does not follow costs a tenth of what it may ask in a minute: eight of those a minute at most.
import { xm } from './store.mjs';
import { hl } from './exchanges/hl.mjs';
import { followed, isWallet } from './whales.mjs';
import { levels, ordersOf, toldOrder } from './whaleorders.mjs';
import { num } from './util.mjs';

const MINUTE = 60_000,
  asked = [], // when the last unknown accounts were asked for
  memo = new Map(); // address → { at, v: a promise of what is told }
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
/** states: clearinghouseState of each of its books · book: portfolio · fills: userFills · market(k) → { base, mult, mid, mark } */
export function tell(a, states, book, fills, market) {
  const all = Object.fromEntries(book).allTime,
    pnl = (all?.pnlHistory || []).map(([t, v]) => [t, Math.round(num(v))]),
    held = {},
    pos = [];
  for (const { position: x } of states.flatMap((s) => s.assetPositions || [])) {
    const s = num(x.szi),
      e = num(x.entryPx),
      liq = num(x.liquidationPx),
      m = market(x.coin),
      at = m && (m.mid ?? m.mark);
    if (!s || !(at > 0)) continue;
    held[x.coin] = s;
    pos.push({
      k: x.coin,
      base: m.base,
      side: s > 0 ? 'long' : 'short',
      usd: Math.round(Math.abs(s) * at),
      px: r(at / m.mult),
      e: r(e / m.mult),
      liq: liq > 0 ? r(liq / m.mult) : null,
      off: liq > 0 ? r(liq / at - 1, 4) : null,
      pnl: Math.round(s * (at - e)),
      fund: Math.round(num(x.cumFunding?.sinceOpen) || 0), // paid when above zero
      lev: num(x.leverage?.value),
    });
  }
  const last = lastTrades(fills, held),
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
    pos: pos
      .sort((p, q) => q.usd - p.usd)
      .slice(0, 40)
      .map(({ k, ...p }) => ({ ...p, last: last[k] ?? null })),
  };
}
/** null: not an address · 'wait': too many of them in a minute */
export function walletOf(address) {
  const a = String(address || '').toLowerCase(),
    t = Date.now();
  if (!isWallet(a)) return null;
  const was = memo.get(a);
  if (was && t - was.at < MINUTE) return was.v;
  if (!followed(a)) {
    while (asked.length && t - asked[0] > MINUTE) asked.shift();
    if (asked.length >= 8) return 'wait';
    asked.push(t);
  }
  const v = Promise.all([
    hl({ type: 'clearinghouseState', user: a }, 0),
    hl({ type: 'clearinghouseState', user: a, dex: 'xyz' }, 0),
    hl({ type: 'portfolio', user: a }, 0),
    hl({ type: 'userFills', user: a }, 0),
    ordersOf(a, true, 0),
  ]).then(([s, x, book, fills, orders]) => {
    const w = tell(a, [s, x], book, fills, (k) => xm.get(`hyperliquid:${k}`)),
      wait = levels(orders, t, Math.min(100_000, Math.max(500, w.av * 0.02)))
        .map((o) => toldOrder(a, o))
        .filter(Boolean)
        .sort((p, q) => q.usd - p.usd);
    return { ...w, wait: wait.slice(0, 8), waits: wait.length };
  });
  memo.set(a, { at: t, v });
  v.catch(() => memo.delete(a));
  if (memo.size > 200) memo.delete(memo.keys().next().value);
  return v;
}
