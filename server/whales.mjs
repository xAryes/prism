// Who holds the large positions. On Hyperliquid every account is public: here are the ones with half a million dollars open or more, what they hold of each
// asset, the price they came in at, what they make, and the very price at which each is liquidated. No model: these are the exchange's own figures.
// The accounts come from its leaderboard, the largest first, among those that have traded. Each is asked for its positions once (an hour and a half for the whole
// list the first time), then the large ones again and again. Between two readings their value and their profit follow the price. When the price goes past a
// liquidation price, that position was liquidated or its account was topped up: it no longer counts as one to come, and its account is read again first.
import fs from 'node:fs';
import { xm, atExit } from './store.mjs';
import { hl } from './exchanges/hl.mjs';
import { hourOf, H } from './record.mjs';
import { num, sleep } from './util.mjs';
import { inData } from './config.mjs';
import { otherWhales, startOtherWhales } from './whales-dex.mjs';
import { FUNDS, firmOf } from '../public/funds.js';

const FILE = inData('whales.json'),
  LIST = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';
const FOLLOW = 500_000,
  COUNT = 100_000,
  MOVE = 500_000,
  MOST = 8000; // dollars open for an account to be followed, for a position to be counted, for a change to be told · accounts looked at
const day = 86_400_000,
  W = new Map(),
  STAR = new Map(), // address → when a page or a chat last asked for it: the accounts somebody follows by hand
  SEEN = new Map(); // address → { av, at, x: also has stocks, p: Map(market → [coins (minus when short), entry, liquidation price or null, leverage]) } · address → when it was last looked at
let list = [],
  listAt = 0,
  moves = [],
  small = [], // the lesser changes of the accounts somebody follows: in a list of their own, so that they push nothing out of the other
  hist = {},
  best = [], // the accounts that made the most in a month: [address, { m: dollars in 30 days, w: in 7, roi: of 30 days, all }]
  looks = () => 0;
try {
  const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const [a, av, at, x, p] of d.w) W.set(a, { av, at, x: !!x, p: new Map(p.map(([k, ...v]) => [k, v])) });
  for (const [a, t] of d.seen) SEEN.set(a, t);
  list = d.list || [];
  listAt = d.listAt || 0;
  moves = d.moves || [];
  small = d.small || [];
  hist = d.hist || {};
  best = d.best || [];
  for (const [a, t] of d.star || []) STAR.set(a, t);
} catch {
  /* first start */
}
const text = () =>
  JSON.stringify({
    w: [...W].map(([a, x]) => [a, Math.round(x.av), x.at, x.x ? 1 : 0, [...x.p].map(([k, v]) => [k, ...v])]),
    seen: [...SEEN],
    list,
    listAt,
    moves: moves.slice(0, 400),
    small,
    hist,
    best,
    star: [...STAR],
  });
const save = async () => {
  try {
    await fs.promises.writeFile(`${FILE}.tmp`, text());
    await fs.promises.rename(`${FILE}.tmp`, FILE);
  } catch {
    /* next time */
  }
};
atExit.push(() => {
  if (W.size || list.length) {
    fs.writeFileSync(FILE, text());
  }
});

const BEST = 50;
/** Of the leaderboard, who made the most in thirty days by taking a side. Left out: the vaults and the accounts that did not trade, and those that make a few cents on each hundred dollars
 *  traded, all day long: market makers, nobody can follow them. x: a row of the leaderboard → [address, figures] */
export function winners(rows, n = BEST) {
  const out = [];
  for (const x of rows) {
    const p = Object.fromEntries(x.windowPerformances),
      m = num(p.month?.pnl) || 0,
      v = num(p.month?.vlm) || 0;
    if (!(m > 0) || !(v > 0) || m < v * 0.002 || !(num(x.accountValue) > 50_000)) continue;
    out.push([
      x.ethAddress.toLowerCase(),
      { m: Math.round(m), w: Math.round(num(p.week?.pnl) || 0), roi: +(num(p.month.roi) || 0).toFixed(3), all: Math.round(num(p.allTime?.pnl) || 0) }, // prettier-ignore
    ]);
  }
  return out.sort((a, b) => b[1].m - a[1].m).slice(0, n);
}
const ranked = (a) => best.some((x) => x[0] === a);
/** The leaderboard (40 MB, once a day): the accounts that have traded, the largest first. Those that trade a lot for their size are moved up. */
async function candidates() {
  const r = await fetch(LIST, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} leaderboard`);
  const out = [],
    { leaderboardRows } = await r.json();
  best = winners(leaderboardRows);
  for (const x of leaderboardRows) {
    const v = Object.fromEntries(x.windowPerformances.map(([k, y]) => [k, num(y.vlm) || 0])),
      av = num(x.accountValue) || 0;
    if (v.allTime > 0 && av > 20_000) out.push([x.ethAddress, av + Math.min(av * 20, v.month / 30)]);
  }
  list = out
    .sort((a, b) => b[1] - a[1])
    .slice(0, MOST)
    .map((x) => x[0]);
  listAt = Date.now();
}
const priceOf = (k) => {
  const m = xm.get(`hyperliquid:${k}`);
  return m ? (m.mid ?? m.mark) : null;
};
/** the price a position is liquidated on: Hyperliquid's mark, not the middle of its book */
const markOf = (m) => m.mark ?? m.mid;
const usdOf = (k, v) => Math.abs(v[0]) * (priceOf(k) || v[1]);
/** the price has gone past the one at which this position is liquidated */
const passed = (v, px) => !!v[2] && (v[0] > 0 ? v[2] >= px : v[2] <= px);
/** Accounts read before the others: one liquidation price passed since the last reading (a minute old is enough), or a million dollars within 5% of theirs (five minutes). */
function urgent(w, t) {
  const old = t - w.at;
  if (old < 60_000) return false;
  for (const [k, v] of w.p) {
    const m = v[2] && xm.get(`hyperliquid:${k}`),
      px = m && markOf(m),
      usd = px ? Math.abs(v[0]) * px : 0;
    if (usd >= COUNT && (passed(v, px) || (old > 300_000 && usd >= 1e6 && Math.abs(v[2] / px - 1) < 0.05))) return true;
  }
  return false;
}
/** What one account holds now. One reading of an account at a time: two would tell the same change twice. */
const busy = new Set();
async function look(a, prio) {
  if (busy.has(a)) return;
  busy.add(a);
  try {
    await readOne(a, prio);
  } finally {
    busy.delete(a);
  }
}
async function readOne(a, prio) {
  const was = W.get(a),
    all = !was || STAR.has(a) || Date.now() - (SEEN.get(a) || 0) > day / 2,
    ask = async (dex) => hl({ type: 'clearinghouseState', user: a, ...(dex ? { dex } : {}) }, prio),
    l = [await ask(''), ...(all || was.x ? [await ask('xyz')] : [])],
    p = new Map();
  let av = 0;
  for (const d of l) {
    av += num(d.marginSummary?.accountValue) || 0;
    for (const { position: x } of d.assetPositions || []) {
      const s = num(x.szi),
        e = num(x.entryPx),
        liq = num(x.liquidationPx);
      if (s && e > 0) p.set(x.coin, [s, e, liq > 0 ? liq : null, num(x.leverage?.value)]);
    }
  }
  const t = Date.now();
  if (all) SEEN.set(a, t);
  let sum = 0;
  for (const [k, v] of p) sum += usdOf(k, v);
  if (was) changes(a, was, p, t);
  if (sum >= (was ? FOLLOW * 0.6 : FOLLOW) || STAR.has(a) || ranked(a) || (p.size && firmOf(a)))
    W.set(a, { av, at: t, x: [...p.keys()].some((k) => k.startsWith('xyz:')), p });
  else W.delete(a);
}
const leastOf = (av) => (av > 0 ? Math.min(COUNT, Math.max(1000, av * 0.1)) : COUNT);
/** What an account did since it was last read: the changes of half a million dollars and more that are a twentieth of the position at least. For an account somebody follows, every one of a
 *  hundred thousand, or of a tenth of what the account is worth when that is less. */
export function changes(a, was, p, t) {
  for (const k of new Set([...was.p.keys(), ...p.keys()])) {
    const m = xm.get(`hyperliquid:${k}`),
      px = priceOf(k);
    if (!m || !px) continue;
    const x = was.p.get(k)?.[0] || 0,
      y = p.get(k)?.[0] || 0,
      usd = Math.abs(y - x) * px;
    const minor = usd < MOVE || usd < Math.abs(x) * px * 0.05;
    if (minor && !(STAR.has(a) && usd >= leastOf(was.av))) continue;
    (minor ? small : moves).unshift({
      t,
      since: was.at,
      a,
      base: m.base,
      side: (y || x) > 0 ? 'long' : 'short',
      kind: !x ? 'opened' : !y ? 'closed' : x > 0 !== y > 0 ? 'turned' : Math.abs(y) > Math.abs(x) ? 'added' : 'cut',
      usd: Math.round(usd),
      left: Math.round(Math.abs(y) * px),
      px: +(px / m.mult).toPrecision(6),
      pnl: p.has(k) || !was.p.has(k) ? undefined : Math.round(x * (px - was.p.get(k)[1])),
    });
  }
  if (moves.length > 400) moves.length = 400;
  if (small.length > 400) small.length = 400;
}
// ---------- the accounts somebody follows by hand ----------
const DAY7 = 7 * day,
  MOST_STARS = 200;
export const isWallet = (a) => /^0x[0-9a-f]{40}$/.test(a);
/** These are followed by somebody: read every minute, kept while they are asked for, even with little or nothing open. */
export function star(l) {
  const t = Date.now();
  for (const a of l) if (STAR.has(a) || (isWallet(a) && STAR.size < MOST_STARS)) STAR.set(a, t);
}
async function starred() {
  const t = Date.now();
  for (const [a, at] of STAR) if (t - at > DAY7) STAR.delete(a);
  const due = [...STAR.keys()]
    .filter((a) => t - (W.get(a)?.at || 0) > 55_000)
    .sort((a, b) => (W.get(a)?.at || 0) - (W.get(b)?.at || 0))
    .slice(0, 40);
  for (const a of due) await look(a, 2).catch(() => {});
  // the best of the month, whatever they have open now
  for (const [a] of best.filter(([a]) => t - (W.get(a)?.at || 0) > 600_000).slice(0, 6))
    await look(a, 3).catch(() => {});
  // the accounts of the known firms: those with something open every ten minutes, the others twice a day
  for (const a of FUNDS.filter((a) => t - (W.get(a)?.at || SEEN.get(a) || 0) > (W.has(a) ? 600_000 : day / 2)).slice(
    0,
    4,
  ))
    await look(a, 3).catch(() => SEEN.set(a, t - day / 2 + 1800_000));
}
/** What these accounts have done since a time, the newest first. */
export const movesOf = (l, since = 0) => {
  const set = new Set(l);
  return [...moves, ...small].filter((m) => m.t > since && set.has(m.a)).sort((a, b) => b.t - a.t);
};
let state = { left: 0 };
/** Round and round: the large accounts are read again every quarter of an hour while somebody looks (every hour when nobody does), the rest of the list twice a day. */
async function run() {
  for (;;) {
    try {
      if (Date.now() - listAt > day || !best.length)
        await candidates().catch((e) => {
          console.warn('[large accounts]', e.message);
          listAt = Date.now() - day + 1800_000;
        });
      const t = Date.now(),
        again = looks() ? 900_000 : 3600_000,
        first = new Set([...W].filter(([, x]) => urgent(x, t)).map((x) => x[0])),
        due = [...W]
          .filter(([a, x]) => t - x.at > again && !first.has(a))
          .sort((a, b) => a[1].at - b[1].at)
          .map((x) => x[0]),
        fresh = list.filter((a) => t - (SEEN.get(a) || 0) > day / 2);
      state = { left: fresh.length, due: due.length, first: first.size };
      const go = [...[...first].slice(0, 60), ...due.slice(0, 60), ...fresh.slice(0, due.length > 60 ? 20 : 60)];
      if (!go.length) {
        await sleep(15_000);
        continue;
      }
      const q = [...go];
      await Promise.all(
        [0, 1, 2].map(async () => {
          while (q.length) {
            const a = q.shift();
            try {
              await look(a, 3);
            } catch {
              const w = W.get(a);
              if (w) w.at += 120_000;
              else SEEN.set(a, Date.now() - day / 2 + 1800_000);
              await sleep(500);
            }
          }
        }),
      );
    } catch (e) {
      console.warn('[large accounts]', e.message);
      await sleep(30_000);
    }
  }
}

// ---------- what the pages ask ----------
const r3 = (v) => (v == null || !Number.isFinite(v) ? null : +v.toPrecision(4)),
  short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** One followed position in words the pages read: prices for one coin, dollars of now. */
function told(a, k, v, m) {
  const px = (m.mid ?? m.mark) / m.mult,
    [s, e, liq, lev] = v,
    usd = Math.abs(s) * px * m.mult,
    w = W.get(a),
    past = passed(v, markOf(m));
  return {
    a,
    n: short(a),
    base: m.base,
    side: s > 0 ? 'long' : 'short',
    usd: Math.round(usd),
    e: r3(e / m.mult),
    liq: liq ? r3(liq / m.mult) : null,
    off: liq && !past ? +(liq / markOf(m) - 1).toFixed(4) : null,
    past: past || undefined,
    lev,
    pnl: Math.round(s * (px * m.mult - e)),
    av: Math.round(w.av),
    at: w.at,
  };
}
/** one of the large accounts: those somebody follows and the best of the month are read too, with whatever they have open */
const large = (w) => {
  let sum = 0;
  for (const [k, v] of w.p) sum += usdOf(k, v);
  return sum >= FOLLOW * 0.6;
};
/** how far a price has to go for these sums of liquidations: 2%, 5% and 10% */
export const STEPS = [0.02, 0.05, 0.1];
let memo = { at: 0, v: null };
/** Every asset: Map(base → what the large accounts hold of it), worked out again after ten seconds. */
function sums() {
  if (Date.now() - memo.at < 10_000 && memo.v) return memo.v;
  const by = new Map(),
    all = [];
  for (const [a, w] of W) {
    if (!large(w)) continue;
    for (const [k, v] of w.p) {
      const m = xm.get(`hyperliquid:${k}`),
        px = m && (m.mid ?? m.mark);
      if (!px) continue;
      const usd = Math.abs(v[0]) * px;
      if (usd < COUNT) continue;
      let o = by.get(m.base);
      if (!o)
        by.set(
          m.base,
          (o = {
            base: m.base,
            oi: m.oi,
            px: px / m.mult,
            mult: m.mult,
            l: { usd: 0, n: 0, cost: 0, q: 0, pnl: 0, r: [0, 0, 0] },
            s: { usd: 0, n: 0, cost: 0, q: 0, pnl: 0, r: [0, 0, 0] },
            p: [],
          }),
        );
      const x = v[0] > 0 ? o.l : o.s,
        q = Math.abs(v[0]);
      x.usd += usd;
      x.n++;
      x.cost += q * v[1];
      x.q += q;
      x.pnl += v[0] * (px - v[1]);
      if (v[2] && !passed(v, markOf(m))) {
        const d = Math.abs(v[2] / markOf(m) - 1);
        STEPS.forEach((st, i) => {
          if (d <= st) x.r[i] += usd;
        });
      }
      o.p.push([a, k, v, m, usd]);
      all.push([a, k, v, m, usd]);
    }
  }
  memo = { at: Date.now(), v: { by, all } };
  return memo.v;
}
/** r: what of it is liquidated if the price goes 2%, 5% and 10% against it */
const side = (x, mult) => ({
  usd: Math.round(x.usd),
  n: x.n,
  e: x.q ? r3(x.cost / x.q / mult) : null,
  pnl: Math.round(x.pnl),
  r: x.r.map(Math.round),
});
const brief = (o) => ({
  base: o.base,
  px: +o.px.toPrecision(6),
  oi: Math.round(o.oi || 0),
  long: side(o.l, o.mult),
  short: side(o.s, o.mult),
  cover: o.oi ? +Math.min(1, (o.l.usd + o.s.usd) / (2 * o.oi)).toFixed(3) : null,
});
/** The part of what the large accounts hold that is long, and how much that is in dollars: for the table of every asset. */
export const whaleOf = (base) => {
  const o = sums().by.get(base);
  if (!o || o.l.n + o.s.n < 3) return null;
  const all = o.l.usd + o.s.usd;
  return {
    long: Math.round(o.l.usd),
    short: Math.round(o.s.usd),
    n: o.l.n + o.s.n,
    eL: o.l.q ? r3(o.l.cost / o.l.q / o.mult) : null,
    eS: o.s.q ? r3(o.s.cost / o.s.q / o.mult) : null,
    was: change(base),
    down: o.l.r.map(Math.round),
    up: o.s.r.map(Math.round),
    cover: o.oi ? +Math.min(1, all / (2 * o.oi)).toFixed(3) : null,
  };
};
/** the same a day before, from the record: [long $, short $] or null */
function change(base) {
  const h = hist[base],
    t = hourOf() - 24 * H;
  return h ? h[t] || h[t - H] || h[t + H] || null : null;
}
/** The prices at which the large accounts are liquidated, a quarter around the price of now, in steps: [[price, $ of longs, $ of shorts], …]. */
export function levelsOf(base, n = 80) {
  const o = sums().by.get(base);
  if (!o) return null;
  const lo = o.px * 0.75,
    hi = o.px * 1.25,
    step = (hi - lo) / n,
    L = Array(n).fill(0),
    S = Array(n).fill(0);
  let far = [0, 0];
  for (const [, , v, m, usd] of o.p) {
    if (!v[2] || passed(v, markOf(m))) continue;
    const i = Math.floor((v[2] / m.mult - lo) / step);
    if (i < 0 || i >= n) {
      far[v[0] > 0 ? 0 : 1] += usd;
      continue;
    }
    (v[0] > 0 ? L : S)[i] += usd;
  }
  return {
    lo: +lo.toPrecision(7),
    hi: +hi.toPrecision(7),
    step: +step.toPrecision(7),
    longs: L.map(Math.round),
    shorts: S.map(Math.round),
    far: far.map(Math.round),
  };
}
/** What the estimate of the chart need not guess: the positions whose liquidation price is known, [[price, $, 1 long | −1 short, entry], …], for one coin, and what the large accounts hold in all, both sides. */
export function knownOf(base) {
  const o = sums().by.get(base);
  return {
    all: o ? o.l.usd + o.s.usd : 0,
    list: (o?.p || [])
      .filter(([, , v, m]) => v[2] && !passed(v, markOf(m)))
      .map(([, , v, m, usd]) => [v[2] / m.mult, usd, v[0] > 0 ? 1 : -1, v[1] / m.mult]),
  };
}
/** One asset: both sides, its liquidation prices, its largest positions, and what the large accounts have just done. */
export function whalesOf(base) {
  const o = sums().by.get(base);
  return o
    ? {
        at: memo.at,
        ...brief(o),
        was: change(base),
        levels: levelsOf(base),
        list: o.p
          .sort((a, b) => b[4] - a[4])
          .slice(0, 25)
          .map(([a, k, v, m]) => told(a, k, v, m)),
        moves: moves.filter((x) => x.base === base).slice(0, 20),
      }
    : { base };
}
/** how far the largest position of an account is from its liquidation, one way or the other */
const gapOf = (x) => {
  const at = x?.[2][2],
    now = x && markOf(x[3]);
  return at && now && !passed(x[2], now) ? Math.abs(at / now - 1) : Infinity;
};
/** Accounts in words the pages read: what each has open in all, what that makes, and its largest position. l: these ones, with all they hold, in this order */
function people(l, also) {
  const by = new Map(l?.map((a) => [a, []]));
  if (l) {
    for (const a of l)
      for (const [k, v] of W.get(a)?.p || []) {
        const m = xm.get(`hyperliquid:${k}`);
        if (m && (m.mid ?? m.mark) > 0) by.get(a).push([a, k, v, m, usdOf(k, v)]);
      }
  } else
    for (const x of sums().all) {
      if (!by.has(x[0])) by.set(x[0], []);
      by.get(x[0]).push(x);
    }
  const out = [...by].map(([a, p]) => {
    const w = W.get(a),
      o = { a, n: short(a), usd: 0, pnl: 0, n1: p.length, av: w ? Math.round(w.av) : null, at: w?.at };
    let top = null;
    for (const x of p) {
      const [, k, v, , usd] = x;
      o.usd += usd;
      o.pnl += v[0] * ((priceOf(k) || v[1]) - v[1]);
      if (!top || usd > top[4]) top = x;
    }
    return { ...o, usd: Math.round(o.usd), pnl: Math.round(o.pnl), top };
  });
  if (!l) out.sort((x, y) => (y.top?.[4] || 0) - (x.top?.[4] || 0)); // by the largest single bet: by all it has open, those with forty positions on both sides would come first
  // sorted by another column, a list of the largest only would be wrong: the first of each of them are sent too
  const more = new Set(also);
  if (!l)
    for (const by of [(o) => -o.usd, (o) => -o.pnl, (o) => o.pnl, (o) => gapOf(o.top)])
      for (const o of [...out].sort((x, y) => by(x) - by(y)).slice(0, 30)) more.add(o.a);
  return out
    .filter((o, i) => i < (l ? 200 : 60) || more.has(o.a))
    .map(({ top, ...o }) => ({ ...o, p: top ? told(top[0], top[1], top[2], top[3]) : null }));
}
/** Who made the most in thirty days, and what they hold together: the assets where they lean the most, net, in dollars */
/** what these accounts hold together: the assets where they lean the most */
function together(l) {
  const net = new Map();
  for (const a of l)
    for (const [k, v] of W.get(a)?.p || []) {
      const m = xm.get(`hyperliquid:${k}`);
      if (!m || !priceOf(k)) continue;
      const o = net.get(m.base) || { base: m.base, usd: 0, long: 0, short: 0 };
      net.set(m.base, o);
      o.usd += Math.sign(v[0]) * usdOf(k, v);
      o[v[0] > 0 ? 'long' : 'short']++;
    }
  return [...net.values()]
    .filter((o) => o.long + o.short > 2)
    .sort((x, y) => Math.abs(y.usd) - Math.abs(x.usd))
    .slice(0, 6)
    .map((o) => ({ ...o, usd: Math.round(o.usd) }));
}
function theBest() {
  const made = new Map(best),
    l = best.map((x) => x[0]);
  return { at: listAt, list: people(l).map((o) => ({ ...o, ...made.get(o.a) })), net: together(l) };
}
/** The market makers and the funds with a public name, those with the most open first */
function theFunds() {
  const l = FUNDS.filter((a) => W.get(a)?.p.size);
  return {
    list: people(l)
      .filter((o) => o.p)
      .sort((x, y) => y.usd - x.usd),
    net: together(l),
  };
}
/** The accounts asked for by name, and what they did in the last week. */
export function starsOf(l) {
  star(l);
  const known = l.filter((a) => STAR.has(a));
  return { at: Date.now(), list: people(known), moves: movesOf(known, Date.now() - DAY7).slice(0, 100) };
}
/** Every asset, the largest positions of all, those the nearest to their liquidation price, and the last moves. */
export function whales() {
  const venues = otherWhales(),
    also = new Set(Object.values(venues).flatMap((v) => v.pos.map((p) => p.a))),
    { by, all } = sums(),
    l = all.map(([a, k, v, m, usd]) => ({ a, k, v, m, usd })).sort((x, y) => y.usd - x.usd),
    near = l
      .filter((x) => x.v[2] && x.usd >= 1e6 && !passed(x.v, markOf(x.m)))
      .map((x) => ({ ...x, d: Math.abs(x.v[2] / markOf(x.m) - 1) }))
      .filter((x) => x.d < 0.15)
      .sort((x, y) => x.d - y.d);
  return {
    at: Date.now(),
    accounts: [...W.values()].filter(large).length,
    seen: list.length - (state.left || 0),
    of: list.length,
    usd: Math.round(l.reduce((s, x) => s + x.usd, 0)),
    rows: [...by.values()]
      .map((o) => ({ ...brief(o), was: change(o.base) }))
      .sort((x, y) => y.long.usd + y.short.usd - x.long.usd - x.short.usd),
    venues,
    who: people(null, also),
    top: l.slice(0, 40).map((x) => told(x.a, x.k, x.v, x.m)),
    near: near.slice(0, 30).map((x) => told(x.a, x.k, x.v, x.m)),
    moves: moves.slice(0, 60),
    best: theBest(),
    funds: theFunds(),
  };
}
/** the accounts whose orders are read: those somebody follows, then the ones with the most open. x: it has stocks too */
export function accounts(n) {
  const l = [...W].map(([a, w]) => {
    let usd = 0;
    for (const [k, v] of w.p) usd += usdOf(k, v);
    return { a, usd, x: w.x, star: STAR.has(a) };
  });
  return l.sort((p, q) => q.star - p.star || q.usd - p.usd).slice(0, n);
}
export const whaleState = () => ({ followed: W.size, best: best.length, ...state, list: list.length });
/** both sides of each asset, once an hour for eight days */
function note() {
  const h = hourOf();
  if (state.left > list.length * 0.5 || !list.length) return;
  for (const [b, o] of sums().by) (hist[b] ||= {})[h] ??= [Math.round(o.l.usd), Math.round(o.s.usd)];
  for (const [b, x] of Object.entries(hist)) {
    for (const t of Object.keys(x)) if (+t < h - 8 * 24 * H) delete x[t];
    if (!Object.keys(x).length) delete hist[b];
  }
}
export function startWhales(viewers) {
  looks = viewers;
  startOtherWhales(viewers);
  setTimeout(run, 60_000);
  let on = false;
  setInterval(async () => {
    if (on) return;
    on = true;
    await starred().catch(() => {});
    on = false;
  }, 15_000);
  setInterval(note, 600_000);
  setInterval(save, 600_000);
}
