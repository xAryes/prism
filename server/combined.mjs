// What Prism says of an asset over every DEX at once: the table behind the markets and the signals, how each figure stands against what is usual,
// the funding of the last weeks, and the past of one asset for its page.
// What the DEXs publish about their past is asked for (exchanges/history.mjs); what they do not is written down here (record.mjs, and analytics.mjs for Solana).
// One rule everywhere: two moments are only compared over the same venues.
import { markets, xm, venues, isFresh, leadOf, leadThen } from './store.mjs';
import { aboutOf, classify } from './taxonomy.mjs';
import { pool, sleep, sinceOpening } from './util.mjs';
import { fundingOf, hasFunding, takerOf, hasTaker } from './exchanges/history.mjs';
import { keptHours } from './exchanges/index.mjs';
import { REC, late, lateOi, solanaHours, rets, sd, corrBeta, rsiNowThen, median } from './analytics.mjs';
import { usualOf, daysOf, readOf, whenOf, dayVols, wholeMonth, rank, quant, sameSide } from './usual.mjs';
import { whaleOf, whales } from './whales.mjs';
import { oiAt, oiHours, takers, takerNet, fillFunding, funded, onlyFunded } from './record.mjs';
import { recordedOi } from './onechart.mjs';
import { middle } from '../public/format.js';

const H = 3600,
  now = () => Date.now(),
  sec = () => Math.floor(now() / 1000),
  hourOf = (t = sec()) => Math.floor(t / H) * H;
const isFunding = (m) => venues.get(m.venue)?.rateKind === 'funding'; // Jupiter and GM Trade charge a fee for borrowing, which is not funding
const nameOfVenue = (v) => venues.get(v)?.name || v;
const kindOf = (b) => {
  const { cat, group } = classify(b);
  return { cat, group };
};
const add = (ms, f = 'oi') => ms.reduce((a, m) => a + (m[f] || 0), 0);
const priceOf = (m) => (m?.mid ?? m?.mark) / (m?.mult || 1);

/** Every asset with open interest: Map(base → { ex: its markets on the DEXs outside Solana, sol: on Solana's, all }). */
function assets() {
  const out = new Map();
  for (const m of [...xm.values(), ...markets.values()]) {
    if (!(m.oi > 0)) continue;
    let a = out.get(m.base);
    if (!a) out.set(m.base, (a = { ex: [], sol: [], all: [] }));
    (m.x ? a.ex : a.sol).push(m);
    a.all.push(m);
  }
  return out;
}

// ---------- hour by hour: price and takers of the market that leads each asset ----------
/** The market whose month of hours tells the past of an asset: the one that leads it, wherever it is. A market outside Solana that holds less than a tenth of it does not
 *  speak for it: the Australian dollar has $11K open on Lighter, where the price froze a whole weekend, and $20M on Phoenix. Null when nobody's hours are known. */
function voiceOf(a) {
  const m = leadOf(a.all);
  if (m?.hours?.length) return m;
  const x = leadOf(a.ex.filter((y) => y.hours?.length));
  return x && x.oi >= add(a.all) * 0.1 ? x : null;
}
const spoken = (a) => {
  const m = a && voiceOf(a);
  return m ? [m] : [];
};
/** Its hours, [start, price] for one coin, oldest first, the running one last. Those of a DEX outside Solana are carried on by its live prices; Solana's are asked again every hour. */
function hoursOf(m) {
  const live = m.x ? m.h24 || [] : [],
    first = live[0]?.[0] ?? Infinity,
    k = m.mult || 1,
    px = m.mid ?? m.mark,
    h = hourOf(),
    l = [...m.hours.filter((r) => r[0] < first), ...live].map((r) => [r[0], r[1] / k]);
  if (!m.x && l.length && l[l.length - 1][0] < h) l.push([h, 0]);
  if (l.length && px) l[l.length - 1][1] = px / k;
  return l;
}
/** The month of the assets that Solana leads, most of them currencies: asked once, then once an hour, slowly, one at a time for each venue. */
let ask = null;
const SPAN = 744;
export const askCandles = (f) => {
  ask = f;
};
async function solanaMonths() {
  const h = hourOf(),
    by = new Map(),
    recent = (l) => l?.filter((x) => x[0] > h - SPAN * H),
    due = ask && sec() - h > 90;
  for (const a of assets().values()) {
    const m = leadOf(a.all);
    if (!m || m.x || venues.get(m.venue)?.covers?.candles !== true) continue;
    const kept = m.hours ? null : keptHours(m.k);
    if (kept) m.hours = sinceOpening(recent(kept));
    if (due && m.hoursOf !== h && now() - (m.hoursAt || 0) > 900_000) by.set(m.venue, [...(by.get(m.venue) || []), m]);
  }
  await Promise.all(
    [...by].map(async ([v, ms]) => {
      for (const m of ms) {
        m.hoursAt = now();
        const last = m.hours?.at(-1)?.[0],
          cs = await ask(v, m.sym, last ? Math.min(SPAN, (h - last) / H + 2) : SPAN).catch(() => []),
          had = new Map((m.hours || []).map((x) => [x[0], x]));
        for (const c of cs)
          if (c.close > 0) had.set(c.time, [c.time, c.mark || c.close, Math.round(c.volume || 0), null]); // the mark where there is one: a last trade jumps from the bid to the ask
        if (cs.length > 1) {
          m.hours = sinceOpening(recent([...had.values()]).sort((p, q) => p[0] - q[0]));
          m.hoursOf = h;
        }
        await sleep(v === 'pacifica' ? 10_000 : 1_500);
      }
    }),
  );
}
/** Hourly closes of one coin, oldest first, the last one being the price now. The candles of the market that leads, carried on by live prices; else the Solana record. */
function closesOf(base, a, n = 75) {
  const m = voiceOf(a);
  return m
    ? hoursOf(m)
        .slice(-n)
        .map((r) => r[1])
    : solanaHours(base, a.sol).slice(-n);
}
/** The price of an asset over the last 24 hours, a point a quarter of an hour, oldest first: the light of the start screen. */
export function dayLine(base) {
  const a = assets().get(base);
  if (!a) return [];
  const s = (REC.s5[base] || []).filter((p) => p[1] > 0 && p[0] > sec() - 86400),
    px = priceOf(leadOf(a.all));
  const l = s.length > 260 ? s.filter((_, i) => i % 3 === 0).map((p) => p[1]) : closesOf(base, a, 25);
  return [...l, px].filter((x) => x > 0).map((x) => +x.toPrecision(5));
}
// ---------- positions, some hours ago ----------
/** The price of an asset at the start of each hour of the last nine days: hour → price. From the candles of the market that leads, else from the Solana record. */
function pricesOf(base, a) {
  const m = voiceOf(a),
    out = new Map();
  if (m)
    for (const r of hoursOf(m).slice(-216)) {
      if (r[1] > 0) out.set(r[0] + H, r[1]);
    }
  else for (const p of REC.s5[base] || []) if (p[0] % H === 0 && p[1] > 0) out.set(p[0], p[1]);
  return out;
}
/** How positions changed since some hours ago. Open interest is written down in dollars: what was open then is counted at the price of now, so that a move of the price
 *  counts for nothing. Over the markets known at both ends, when they hold at least half of it all. */
function heldSince(base, a, gone, hours, P) {
  const at = sec() - hours * H,
    px = priceOf(leadOf(a.all));
  let is = 0,
    was = 0;
  const then = (v, p) => {
    if (!(v > 0 && p > 0 && px > 0)) return false;
    was += (v * px) / p;
    return true;
  };
  for (const m of a.ex) {
    const o = oiAt(m, at);
    if (o && then(o[1], P.get(o[0]))) is += m.oi;
  }
  // Solana's venues are written down together, five minutes by five minutes for three days, then by the hour
  if (a.sol.length) {
    const p = hours <= 71 ? (REC.s5[base] || []).find((x) => x[0] >= at - 900 && x[2]) : null,
      near = p?.[0] <= at + 1800,
      hour = P.get(hourOf(at)),
      miss = lateOi(base, gone);
    if (miss != null && then(near ? p[2] : REC.oh[base]?.[hourOf(at)], near ? p[1] || hour : hour))
      is += add(a.sol) + miss;
  }
  return was > 0 && is >= add(a.all) * 0.5 ? is / was - 1 : null;
}

// ---------- funding, hour by hour ----------
const WIDE = 336,
  MONTH = 21 * 24;
/** Once an hour: the market that holds the most of each asset, and up to five for the sixty largest. Each is asked for what is missing only. */
async function fundRound() {
  const top = [...assets()].map(([b, a]) => [b, a, add(a.all)]).sort((x, y) => y[2] - x[2]),
    want = [];
  top.forEach(([, a, oi], i) => {
    want.push(
      ...a.ex
        .filter((m) => hasFunding(m) && isFunding(m) && (m.oi > oi * 0.04 || i >= 60))
        .sort((x, y) => y.oi - x.oi)
        .slice(0, i < 60 ? 5 : 1),
    );
  });
  onlyFunded(new Set(want.map((m) => m.k)));
  await pool(want, 5, (m) => fillFunding(m, 2));
}
const asMap = (o) => new Map(Object.entries(o || {}).map(([h, r]) => [+h, r]));
/** The markets whose hours can be averaged: one that misses more than a tenth of them is left out, unless all do. */
function basket(parts, hrs) {
  const full = parts.filter(([, m]) => hrs.filter((h) => m.has(h)).length >= hrs.length * 0.9);
  return full.length ? full : parts;
}
/** The average rate of several markets for each hour asked, weighted by their open interest today. */
function blend(parts, hrs) {
  const use = basket(parts, hrs);
  return hrs.map((h) => {
    let s = 0,
      w = 0;
    for (const [k, m] of use)
      if (m.has(h)) {
        s += k * m.get(h);
        w += k;
      }
    return w ? s / w : null;
  });
}
const solParts = (base, sol) =>
  sol
    .filter(isFunding)
    .map((m) => [m.oi, asMap(REC.fv[base]?.[m.venue]), m.venue])
    .filter((x) => x[1].size);
const partsOf = (base, a) => [
  ...a.ex.filter((m) => isFunding(m) && funded(m)?.size).map((m) => [m.oi, funded(m), m.venue]),
  ...solParts(base, a.sol),
];
const lastHours = (n) => {
  const h = hourOf();
  return [...Array(n)].map((_, i) => h - (n - 1 - i) * H);
};
let FUNDS = new Map(); // base → the last three weeks hour by hour, worked out once a minute at most
let fundsAt = 0;
const keep = () => (process.uptime() < 120 ? 4000 : 60_000); // in the first two minutes the lists are still coming
const BASKET = new Map(); // base → the venues those hours are of
function funds() {
  if (now() - fundsAt < keep()) return FUNDS;
  fundsAt = now();
  const hrs = lastHours(MONTH);
  FUNDS = new Map(
    [...assets()].map(([b, a]) => {
      const parts = partsOf(b, a);
      BASKET.set(b, new Set(basket(parts, hrs).map((x) => x[2])));
      return [b, blend(parts, hrs)];
    }),
  );
  return FUNDS;
}
/** the rate of now over the same venues as the hours it is set against */
function liveFund(base, a) {
  const v = BASKET.get(base);
  let s = 0,
    w = 0;
  if (v)
    for (const m of a.all)
      if (v.has(m.venue) && isFunding(m) && isFresh(m) && Number.isFinite(m.rate1h)) {
        s += m.rate1h * m.oi;
        w += m.oi;
      }
  return w ? s / w : null;
}

// ---------- the table of every asset ----------
const SD = new Map(); // base → { at, v }, worked out once a minute at most
/** The usual move of an hour over the last day. An exchange's candles are cut on the hour: the one still running is left out. The Solana record is read by the clock,
 *  and an hour read so changes with the minute it is read at (a jump falls in one hour, or is shared by two): there an hour starts at every point of the 5-minute record. */
function hourSd(base, c, x) {
  if (x && c.length > 13) return sd(rets(c.slice(-26, -1)));
  const was = SD.get(base);
  if (was && now() - was.at < 60_000) return was.v;
  const p = new Map();
  let s = 0,
    n = 0;
  for (const r of REC.s5[base] || []) if (r[1] > 0 && r[0] > sec() - 25 * H) p.set(Math.round(r[0] / 300), r[1]);
  for (const [k, v] of p) {
    const b = p.get(k - 12);
    if (b) {
      s += Math.log(v / b) ** 2;
      n++;
    }
  }
  const v = n >= 200 ? Math.sqrt(s / n) : sd(rets(c.slice(-25)));
  SD.set(base, { at: now(), v });
  return v;
}
/** Where the funding of an asset stands in its last three weeks: { p: the part of the hours that were under it, lo, mid, hi: what nine hours in ten were over, the middle one, what nine in ten were under }.
 *  The rate of now is of the same venues as the hours it is set against. Under five days of hours: null */
function fundRange(line, live) {
  const l = (line || []).filter((x) => x != null);
  if (l.length < 120) return null;
  const now = live ?? l.at(-1),
    past = l.slice(0, -1),
    r = (x) => +x.toPrecision(3);
  return {
    p: +rank(past, now).toFixed(3),
    lo: r(quant(past, 0.1)),
    mid: r(quant(past, 0.5)),
    hi: r(quant(past, 0.9)),
    now: r(now),
    h: l.length,
  };
}
/** Who moves the price over a day, or over the longest stretch our own record of open interest holds: four hours at least. */
function readNow(base, a, gone, P, px, ch24, day, held24) {
  for (const h of [24, 12, 8, 4]) {
    const held = h === 24 ? held24 : heldSince(base, a, gone, h, P),
      was = P.get(hourOf(sec() - h * H)),
      p = h === 24 ? ch24 : was > 0 ? px / was - 1 : null;
    if (held != null && p != null) return readOf(p, held, day, h);
  }
  return { oiC: null, read: null };
}
/** When an asset moves, hour by hour and day by day (usual.mjs). */
export const when = (base, off) => {
  const a = assets().get(base),
    w = a && whenOf(spoken(a), off);
  return w ? { base, name: nameOfVenue(w.venue), ...w } : null;
};
let table = { at: 0, rows: [] };
export function assetStats() {
  if (now() - table.at < 4000) return table.rows;
  const all = assets(),
    gone = late(),
    F = funds(),
    ret = (b) => (all.has(b) ? rets(closesOf(b, all.get(b), 25)) : []),
    btc = ret('BTC'),
    sol = ret('SOL');
  const rows = [...all].map(([base, a]) => {
    const up = a.all.filter(isFresh),
      ms = up.length ? up : a.all,
      L = leadOf(ms),
      oi = add(a.all),
      c = closesOf(base, a),
      day = c.slice(-25),
      r = rets(day),
      rv = hourSd(base, c, voiceOf(a)?.hours.length),
      px = L ? priceOf(L) : median(ms.map(priceOf));
    let s = 0,
      w = 0;
    for (const m of ms)
      if (Number.isFinite(m.rate1h) && isFunding(m)) {
        s += m.rate1h * m.oi;
        w += m.oi;
      }
    const f = (F.get(base) || []).slice(-24).filter((x) => x != null),
      fund24 = f.length >= 18 ? (f.reduce((x, y) => x + y, 0) * 24) / f.length : null,
      ch24 = L?.ch24 ?? (day.length > 24 && day[0] ? px / day[0] - 1 : null),
      flow = takerNet(base, 24),
      [rsi, rsi24] = rsiNowThen(c);
    const gap = ms.map((m) => (m.mark && m.oracle ? m.mark / m.oracle - 1 : null)).filter(Number.isFinite),
      U = usualOf(spoken(a), px, ch24),
      P = pricesOf(base, a),
      held = heldSince(base, a, gone, 24, P),
      R = readNow(base, a, gone, P, px, ch24, U?.day, held),
      Q = fundRange(F.get(base), liveFund(base, a)),
      [cBtc, bBtc] = base === 'BTC' ? [1, 1] : corrBeta(r, btc),
      [cSol, bSol] = base === 'SOL' ? [1, 1] : corrBeta(r, sol);
    return {
      base,
      ...kindOf(base),
      venues: new Set(a.all.map((m) => m.venue)).size,
      solana: a.sol.length > 0,
      big: a.ex.length > 0,
      px,
      oi: Math.round(oi),
      vol24: Math.round(add(a.all, 'vol24')),
      fund: w ? s / w : null,
      fund24,
      basis: gap.length ? median(gap) : null,
      ch24,
      ret24: ch24 != null ? ch24 - (fund24 || 0) : null, // a long pays positive funding: it comes off what the position made
      rv24: rv != null ? rv * Math.sqrt(24 * 365) : null,
      rsi,
      rsi24,
      cBtc,
      bBtc,
      cSol,
      bSol,
      // what takers bought less what they sold in a day, when four fifths of it were heard, and the same for the hour that has just passed
      cvd24: flow.heard >= 0.8 ? Math.round(flow.net) : null,
      cvdOi: flow.heard >= 0.8 && oi ? flow.net / oi : null,
      oiCh24: held,
      ...R,
      u: U,
      fr: sameSide(Q, w ? s / w : null),
      wh: whaleOf(base),
    };
  });
  table = { at: now(), rows };
  return rows;
}
// ---------- the market as a whole, each figure next to its usual ----------
/** Funding of the whole market, what the middle dollar open pays: its last three weeks hour by hour, and now */
function wholeFund(rows) {
  const F = funds(),
    all = assets(),
    w = rows.filter((r) => F.get(r.base)?.length === MONTH && r.group !== 'FX'),
    whole = add(w),
    line = [];
  for (let i = 0; i < MONTH; i++) {
    const l = w.map((r) => [F.get(r.base)[i], r.oi]).filter((x) => x[0] != null);
    line.push(l.reduce((s, x) => s + x[1], 0) > whole * 0.5 ? middle(l) : null);
  }
  return { line, now: middle(w.map((r) => [liveFund(r.base, all.get(r.base)), r.oi])) };
}
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(3));
let state = { at: 0, v: null };
/** What the first page says at the top: dollars traded against the last month, positions, funding against its last three weeks, what the large accounts hold, how many assets rise. */
export function marketState() {
  if (now() - state.at < 15_000 && state.v) return state.v;
  const all = assets(),
    rows = assetStats().filter((r) => r.oi > 0),
    out = { at: now(), assets: rows.length };
  // dollars traded: after a start the months come one by one, so nothing is said until those known make most of what trades today
  const told = [...all.values()].map((a) => [voiceOf(a), add(a.all, 'vol24')]).filter(([m]) => m && wholeMonth(m)),
    vols = dayVols(told.map(([m]) => m)),
    past = vols.slice(1);
  if (
    past.length >= 20 &&
    median(past) > 0 &&
    told.reduce((s, [, v]) => s + v, 0) >= rows.reduce((s, r) => s + r.vol24, 0) * 0.6
  )
    out.vol = { x: r3(vols[0] / median(past)), p: r3(rank(past, vols[0])), n: past.length };
  // positions: every market known at both ends, each at the price of now, over the longest stretch our record holds
  const PX = new Map(),
    then = (m, i) => {
      const o = oiAt(m, sec() - i * H);
      if (!o) return 0;
      let x = PX.get(m.base);
      if (!x) {
        const a = all.get(m.base);
        PX.set(m.base, (x = [priceOf(leadOf(a.all)), pricesOf(m.base, a)]));
      }
      const p = x[1].get(o[0]);
      return p > 0 && x[0] > 0 ? (o[1] * x[0]) / p : 0;
    };
  for (const h of [24, 12, 8, 4]) {
    const from = new Map();
    let is = 0,
      was = 0;
    for (const m of xm.values())
      if (m.oi > 0) {
        const v = then(m, h);
        if (v > 0) {
          from.set(m, v);
          is += m.oi;
          was += v;
        }
      }
    const total = rows.reduce((s, r) => s + r.oi, 0);
    if (is < total * 0.6) continue;
    const line = [];
    for (let i = h; i >= 1; i--) {
      let s = 0,
        w = 0;
      for (const [m, z] of from) {
        const v = then(m, i);
        if (v > 0) {
          s += v;
          w += z;
        }
      }
      line.push(w ? +(s / w).toFixed(5) : null);
    }
    line.push(+(is / was).toFixed(5));
    out.oi = { ch: r3(is / was - 1), h, line: line.filter((x) => x != null) };
    break;
  }
  // who moves the price, the whole market taken as one asset: each asset weighs what is open on it
  {
    const h = Math.max(0, ...rows.map((r) => r.readH || 0)),
      l = rows.filter((r) => r.readH === h && r.group === 'Crypto'),
      w = l.reduce((s, r) => s + r.oi, 0),
      p = l.reduce((s, r) => s + r.readP * r.oi, 0) / w,
      was = l.reduce((s, r) => s + r.oi / (1 + r.oiC), 0),
      d = l.reduce((s, r) => s + (r.u?.day || 0.02) * r.oi, 0) / w;
    if (h && w) out.read = readOf(p, w / was - 1, d, h);
  }
  const f = wholeFund(rows),
    q = fundRange(f.line, f.now);
  if (q) out.fund = q;
  const W = whales();
  if (W.accounts >= 50) {
    const long = W.rows.reduce((s, r) => s + r.long.usd, 0),
      short = W.rows.reduce((s, r) => s + r.short.usd, 0);
    out.whales = { n: W.accounts, long, short };
  }
  const cr = rows.filter((r) => r.group === 'Crypto' && r.ch24 != null),
    btc = rows.find((r) => r.base === 'BTC');
  out.up = { n: cr.length, up: cr.filter((r) => r.ch24 > 0).length, mid: r3(median(cr.map((r) => r.ch24))) };
  out.btc = btc ? { ch24: r3(btc.ch24), day: btc.u?.day ?? null } : null;
  if (rows.length) state = { at: now(), v: out };
  return out;
}
/** When each asset moves and when each group does: the hours of the day and the days of the week, 1 = its average one. Worked out again when an hour ends.
 *  off: hours the reader's clock is ahead of UTC, for `local`, the days as the reader has them */
let times = { h: 0, n: 0, v: new Map() };
export function whens(off = 0) {
  const h = hourOf(),
    all = assets();
  if (times.h !== h || times.n !== all.size) times = { h, n: all.size, v: new Map() };
  if (times.v.has(off)) return times.v.get(off);
  const rows = [];
  for (const [base, a] of all) {
    const w = whenOf(spoken(a), off);
    if (!w || w.days < 25) continue;
    const oi = add(a.all),
      top = w.hours.reduce((b, x, i) => (x.size > w.hours[b].size ? i : b), 0),
      low = w.hours.reduce((b, x, i) => (x.size < w.hours[b].size ? i : b), 0);
    rows.push({
      base,
      ...kindOf(base),
      oi: Math.round(oi),
      hour: w.hour,
      hours: w.hours.map((x) => x.size),
      week: w.week.map((x) => x.size),
      ...(off ? { local: w.local.map((x) => x.size) } : {}),
      top,
      low,
      same: w.hours
        .map((x, i) => ({ h: i, up: x.up, n: x.n, avg: x.avg }))
        .filter(
          (x) =>
            x.n >= 25 &&
            Math.abs(x.avg) >= 0.001 &&
            x.avg > 0 === x.up > x.n / 2 &&
            Math.max(x.up, x.n - x.up) >= x.n * 0.78,
        )
        .sort((x, y) => Math.abs(y.up / y.n - 0.5) - Math.abs(x.up / x.n - 0.5))
        .slice(0, 2),
    });
  }
  rows.sort((a, b) => b.oi - a.oi);
  const groups = {},
    mean = (l, f, n) => [...Array(n)].map((_, i) => r3(l.reduce((s, x) => s + (f(x)[i] || 0), 0) / l.length));
  for (const g of new Set(rows.map((r) => r.group))) {
    const l = rows.filter((r) => r.group === g).slice(0, 40);
    if (l.length >= 3)
      groups[g] = {
        n: l.length,
        hour: r3(median(l.map((x) => x.hour))),
        hours: mean(l, (x) => x.hours, 24),
        week: mean(l, (x) => x.week, 7),
        ...(off ? { local: mean(l, (x) => x.local, 7) } : {}),
      };
  }
  const v = { at: now(), groups, rows };
  if (rows.length > 20) times.v.set(off, v);
  return v;
}
/** How unusual each asset is: how far each figure stands from the others', in standard deviations. */
export function screener() {
  const rows = assetStats()
      .filter((r) => r.oi > (r.big ? 500_000 : 50_000))
      .map((r) => ({ ...r })),
    cols = ['fund', 'basis', 'ch24', 'rv24', 'cvdOi', 'oiCh24', 'ret24'],
    z = {};
  for (const c of cols) {
    const v = rows.map((r) => r[c]).filter(Number.isFinite),
      m = v.reduce((a, b) => a + b, 0) / (v.length || 1),
      s = sd(v) || 1;
    z[c] = (x) => (Number.isFinite(x) ? +((x - m) / s).toFixed(2) : null);
  }
  for (const r of rows) {
    r.z = Object.fromEntries(cols.map((c) => [c, z[c](r[c])]));
    r.score = +Math.max(0, ...Object.values(r.z).filter(Number.isFinite).map(Math.abs)).toFixed(2);
  }
  return { at: now(), cols, rows: rows.sort((a, b) => b.score - a.score) };
}
/** Funding hour by hour, two weeks at most: the whole market and the largest assets, or one asset. */
const heatAt = new Map();
export function fundingHeat(hours = 72, base = '', top = 30) {
  const id = `${hours}|${base}`,
    was = heatAt.get(id);
  if (was && now() - was.at < keep()) return was.d;
  const hrs = lastHours(Math.min(hours, WIDE)),
    all = assets(),
    F = funds(),
    stats = assetStats(),
    rows = [],
    round = (x) => (x == null ? null : +x.toPrecision(4)),
    h72 = hrs.length > 72 ? hrs : lastHours(72);
  for (const c of base ? stats.filter((x) => x.base === base) : [...stats].sort((a, b) => b.oi - a.oi)) {
    const a = all.get(c.base),
      ms = (a?.all || []).filter((m) => isFunding(m) && Number.isFinite(m.rate1h)),
      parts = a ? partsOf(c.base, a) : [],
      use = basket(parts, h72),
      cells = hrs.length > 72 ? blend(parts, hrs) : (F.get(c.base) || []).slice(-hrs.length);
    if (cells.filter((x) => x != null).length < 6) continue; // six hours at least
    // the rate of now is of the same venues as the hours before it; without a third of the open interest, those hours say nothing of the asset
    const held = use.reduce((s, x) => s + x[0], 0),
      of = add(ms),
      v = use.map((x) => x[2]);
    if (held < of / 3) continue;
    let s = 0,
      w = 0;
    for (const m of ms)
      if (v.includes(m.venue) && isFresh(m)) {
        s += m.rate1h * m.oi;
        w += m.oi;
      }
    rows.push({
      base: c.base,
      oi: c.oi,
      now: w ? s / w : null,
      v,
      share: of ? +Math.min(1, held / of).toFixed(3) : null,
      cells: cells.map(round),
    });
    if (rows.length >= top) break;
  }
  const f = base ? null : wholeFund(stats.filter((r) => r.oi > 0)),
    d = { hours: hrs, rows, ...(f ? { all: { now: f.now, cells: f.line.slice(-hrs.length).map(round) } } : {}) };
  if (heatAt.size > 400) heatAt.clear();
  if (rows.length) heatAt.set(id, { at: now(), d });
  return d;
}
/** Assets whose funding changed sign: the last 3 hours against the 24 before (both clearly away from zero). */
export function fundFlips() {
  const F = funds(),
    gone = late(),
    out = [],
    mean = (l) => {
      const v = l.filter((x) => x != null);
      return v.length >= l.length * 0.6 ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
  for (const c of assetStats()) {
    const f = F.get(c.base) || [],
      is = mean(f.slice(-3)),
      was = mean(f.slice(-27, -3));
    if (is == null || was == null || c.oi < (c.big ? 1e6 : 1e5)) continue;
    const miss = lateOi(c.base, gone);
    if (miss == null || miss > 0.1 * (c.oi + miss)) continue; // without a venue that counts, the average turns by itself
    if (Math.sign(is) !== Math.sign(was) && Math.abs(is) > 2e-6 && Math.abs(was) > 2e-6)
      out.push({
        base: c.base,
        now: +is.toPrecision(3),
        before: +was.toPrecision(3),
        to: is > 0 ? 'longs pay' : 'shorts pay',
        oi: c.oi,
      });
  }
  return out.sort((a, b) => b.oi - a.oi);
}
/** The largest assets' prices over a day, a week or a month, from 0 at the start: hour by hour, sixty points or so. An asset that does not go back that far is left out. */
export const relStrength = (top = 10, hours = 24) =>
  [...assets()]
    .filter(([b]) => classify(b).group !== 'FX')
    .map(([b, a]) => [b, a, add(a.all)])
    .sort((x, y) => y[2] - x[2])
    .slice(0, top)
    .map(([base, a]) => {
      const h = closesOf(base, a, hours + 1).filter((x) => x > 0),
        k = Math.max(1, Math.round(hours / 60));
      return {
        base,
        n: h.length,
        pts: h.filter((_, i) => (h.length - 1 - i) % k === 0).map((x) => +(x / h[0] - 1).toFixed(5)),
      };
    })
    .filter((c) => c.pts.length > 4 && (hours <= 24 || c.n > hours * 0.9));
/** The last month of an asset hour by hour, from the market that leads it: [[start of the hour, last price of one coin, dollars traded], …], and its funding over the last weeks: [[hour, rate], …] */
export function monthLine(base) {
  const a = assets().get(base),
    m = a && voiceOf(a),
    k = m?.mult || 1,
    f = a && funds().get(base),
    hrs = f ? lastHours(MONTH) : [];
  return {
    base,
    venue: m?.venue || null,
    px: a ? priceOf(leadOf(a.all)) : null,
    hours: (m?.hours || []).filter((r) => r[1] > 0).map((r) => [r[0], r[1] / k, r[2] || 0]),
    fund: (f || []).map((v, i) => [hrs[i], v]),
    days: m && daysOf([m]),
  };
}

// ---------- the past of one asset ----------
/** Several markets' hourly dollars as one line: only markets that cover the whole window, so no step comes from a venue that joined on the way. The hours nobody wrote down, when this server was off, are left out for all: the line stops there and starts again. parts: [[venue, $ now, [[when, $], …]], …] */
function stack(parts, from) {
  const at = hourOf(),
    lead = new Map([...parts].sort((x, y) => y[1] - x[1])[0]?.[2]),
    hrs = [];
  for (let t = from; t <= at; t += H) if (t === at || lead.has(t)) hrs.push(t);
  const all = parts.map(([v, n, l]) => {
    const m = new Map(l),
      line = [];
    let was = null,
      holes = 0;
    for (const t of hrs) {
      if (m.has(t)) was = m.get(t);
      else holes++;
      line.push(was);
    }
    return { v, n, line, holes, ok: line[0] != null && line[1] != null && holes <= hrs.length * 0.06 + 2 };
  });
  const use = all.filter((x) => x.ok);
  if (!use.length) return null;
  return {
    venues: use.map((x) => x.v),
    now: use.reduce((s, x) => s + x.n, 0),
    pts: hrs.map((t, i) => [t, Math.round(use.reduce((s, x) => s + x.line[i], 0))]),
  };
}
const solOi = (base) => {
  const by = new Map(Object.entries(REC.oh[base] || {}).map(([t, v]) => [+t, v]));
  for (const [t, , oi] of REC.s5[base] || []) if (oi && t % H === 0) by.set(t, oi);
  return [...by].sort((a, b) => a[0] - b[0]);
};
const spell = (ids) => {
  const l = ids.map((v) => (v === 'solana' ? 'the Solana venues' : nameOfVenue(v)));
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '';
};
/** What an asset was worth at a past moment (in seconds): written down every five minutes, else read this last hour on the market that leads it, else its price
 *  at the nearest end of an hour. Null when that is more than three days ago. */
export function priceOn(base, t) {
  const a = assets().get(base);
  if (!a) return null;
  let near = null;
  for (const p of REC.s5[base] || []) if (p[1] > 0 && (!near || Math.abs(p[0] - t) < Math.abs(near[0] - t))) near = p;
  if (near && Math.abs(near[0] - t) <= 330) return +near[1].toPrecision(6);
  const lead = t > sec() - H ? leadThen(base, t * 1000) : null;
  if (lead) return lead;
  const c = closesOf(base, a, 75),
    i = c.length - 1 - Math.round((hourOf() + H - t) / H);
  return i < 0 || !(c[i] > 0) ? null : +c[Math.min(i, c.length - 1)].toPrecision(6);
}
/** Everything the page of one asset draws from the past. want: 'oi', 'fund', 'net', or all of them. Each part says which venues it covers and how much of the asset's open interest they hold. */
export async function assetHist(base, want = '') {
  const a = assets().get(base) || { ex: [], sol: [], all: [] },
    total = add(a.all),
    out = { base, about: aboutOf(base) },
    ask = (k) => !want || want === k,
    big = (has, n, min = 0.02) =>
      a.ex
        .filter((m) => has(m) && m.oi > total * min)
        .sort((x, y) => y.oi - x.oi)
        .slice(0, n);
  await Promise.all([
    ask('oi') &&
      (async () => {
        const parts = a.ex.map((m) => [m.venue, m.oi, oiHours(m)]).filter((p) => p[2].length > 1),
          sol = solOi(base),
          soi = add(a.sol);
        if (sol.length) parts.push(['solana', soi, sol]);
        // a week; an asset listed since, or known on Solana only, starts where its largest market does
        const P = pricesOf(base, a),
          px = priceOf(leadOf(a.all)),
          coins = (v, p) => (p > 0 ? +(v / p).toPrecision(6) : null),
          inCoins = (s) => [
            ...s.pts.map(([t, v]) => [t, v, coins(v, P.get(t))]),
            [sec(), Math.round(s.now), coins(s.now, px)],
          ]; // [when, dollars, how many of the asset]
        const lead = [...parts].sort((x, y) => y[1] - x[1])[0];
        if (!lead) return;
        const from = Math.max(hourOf() - 168 * H, hourOf(lead[2][0][0] + H - 1)),
          whole = stack(parts, from),
          day = whole && total && whole.now < total * 0.95 ? stack(parts, Math.max(from, hourOf() - 26 * H)) : null,
          s = day && day.now > whole.now * 1.02 ? day : whole; // rather one day of nearly all of it than two of a part
        if (s)
          out.oi = {
            venues: s.venues,
            on: spell(s.venues),
            share: total ? s.now / total : null,
            now: s.now,
            pts: inCoins(s),
          };
      })(),
    ask('fund') &&
      (async () => {
        const ms = big((m) => hasFunding(m) && isFunding(m), 6),
          l = await Promise.all(ms.map((m) => funded(m) || fundingOf(m, 336))),
          sp = a.sol
            .filter(isFunding)
            .map((m) => [m.oi, asMap(REC.fv[base]?.[m.venue]), 'solana'])
            .filter((x) => x[1].size),
          parts = [...ms.map((m, i) => [m.oi, l[i], m.venue]).filter((p) => p[1]?.size), ...sp],
          hrs = lastHours(336),
          full = parts.filter((p) => hrs.filter((h) => p[1].has(h)).length >= hrs.length * 0.9),
          use = full.length ? full : parts;
        const line = blend(use, hrs),
          ids = [...new Set(use.map((p) => p[2]))];
        if (use.length)
          out.fund = {
            venues: ids,
            on: spell(ids),
            share: total ? use.reduce((s, p) => s + p[0], 0) / total : null,
            pts: hrs
              .map((h, i) => [h, line[i]])
              .filter((p) => p[1] != null)
              .map(([h, v]) => [h, +v.toPrecision(4)]),
          };
      })(),
    ask('net') &&
      (async () => {
        // our own record, every DEX that says its trades; until it holds a day, the candles of the one that says there what takers bought
        const own = takers(base, 72).filter((x) => x[3] >= 45),
          m = own.length >= 24 ? null : a.ex.filter(hasTaker).sort((x, y) => y.oi - x.oi)[0],
          r = m ? ((await takerOf(m, 73)) || []).filter((x) => x[0] >= hourOf() - 71 * H) : own,
          ids = m
            ? [m.venue]
            : [...new Set(a.all.filter((x) => venues.get(x.venue)?.covers?.flow).map((x) => x.venue))];
        if (r.length < 6) return;
        let c = 0;
        const pts = r.map(([t, b, x]) => [t + H, Math.round((c += b - x))]),
          day = r.filter(([t]) => t >= hourOf() - 23 * H).reduce((x, [, b, y]) => x + b - y, 0);
        const heard = a.all.filter((x) => ids.includes(x.venue)); // part: how much of its trading of the day they hold
        out.net = {
          venues: ids,
          on: spell(ids),
          part: add(heard, 'vol24') / (add(a.all, 'vol24') || 1),
          day: Math.round(day),
          pts,
          bars: r.map(([t, b, x]) => [t, b, x]),
        };
      })(),
  ]);
  if (ask('oi')) {
    const c = closesOf(base, a, 170),
      oi = new Map(out.oi?.pts || []),
      h = hourOf();
    out.hourly = c
      .map((p, i) => {
        const t = h - (c.length - 1 - i) * H;
        return [
          i === c.length - 1 ? sec() : t + H,
          p,
          (i === c.length - 1 ? out.oi?.pts.at(-1)?.[1] : oi.get(t + H)) ?? null,
        ];
      })
      .slice(-26);
  } // price at the end of each hour, the last one being now
  return out;
}
/** What a chart draws under its candles: open interest, funding, and what takers bought less what they sold. Each comes from the very market on
 *  the chart when its exchange publishes it, else from the asset as a whole; src says from where. step: seconds in a candle, n: candles on the
 *  chart, candles(venue, sym, limit): that market's candles at the chart's own timeframe. */
export async function indicators(m, step, want, n, candles) {
  const a = assets().get(m.base) || { ex: [], sol: [], all: [] },
    out = {},
    name = nameOfVenue(m.venue),
    whole = (k) =>
      assetHist(m.base, k).then(
        (d) =>
          d[k] && {
            src: d[k].on,
            n: d[k].venues.length,
            step: H,
            pts: k === 'oi' ? [...d[k].pts, [sec(), Math.round(d[k].now)]] : d[k].pts,
          },
      );
  await Promise.allSettled([
    want.includes('oi') &&
      (async () => {
        if (m.venue === 'all') {
          out.oi = recordedOi([...a.ex.map(oiHours), solOi(m.base)]);
          return;
        }
        const l = m.x ? oiHours(m) : [];
        if (l.length > 12) {
          out.oi = { src: name, own: true, step: H, pts: [...l, [sec(), Math.round(m.oi)]] };
          return;
        }
        const s5 =
          !a.ex.length && step <= 900 ? (REC.s5[m.base] || []).filter((p) => p[2]).map((p) => [p[0], p[2]]) : [];
        out.oi = s5.length > 12 ? { src: 'the Solana venues', step: 300, pts: s5 } : await whole('oi');
      })(),
    want.includes('fund') &&
      (async () => {
        const h = !isFunding(m)
          ? null
          : m.x
            ? await fundingOf(m, step >= 14400 ? 2160 : 336)
            : asMap(REC.fv[m.base]?.[m.venue]);
        out.fund =
          h?.size > 5
            ? {
                src: name,
                own: true,
                step: H,
                pts: [...h].sort((x, y) => x[0] - y[0]).map(([t, v]) => [t, +v.toPrecision(4)]),
              }
            : await whole('fund');
      })(),
    want.includes('cvd') &&
      (async () => {
        if (m.x && hasTaker(m)) {
          out.cvd = { src: name, own: true };
          return;
        } // its candles already say what takers bought
        const own = takers(m.base, 336).filter((x) => x[3] >= 45);
        if (step >= H && own.length > 24) {
          out.cvd = { src: 'every DEX that says its trades', step: H, pts: own.map(([t, b, x]) => [t, b - x]) };
          return;
        }
        const b = a.ex.filter(hasTaker).sort((x, y) => y.oi - x.oi)[0],
          c = b ? ((await candles(b.venue, b.sym, n)).candles || []).filter((x) => x.buy != null) : [];
        if (c.length > 1) {
          out.cvd = { src: nameOfVenue(b.venue), step, pts: c.map((x) => [x.time, Math.round(2 * x.buy - x.volume)]) };
          return;
        }
        const s5 = REC.s5[m.base] || [];
        if (s5.length)
          out.cvd = { src: 'the Solana venues', step: 300, pts: s5.map((p) => [p[0] - 300, Math.round(p[3] - p[4])]) };
      })(),
  ]);
  return out;
}
/** What the markets asked paid in each of the last 168 hours (null where unknown), for the record of a pair. Those that take too long come with the next call. */
export async function fundHist(keys) {
  const hrs = lastHours(168),
    out = {},
    all = keys.slice(0, 60).map(async (k) => {
      const m = xm.get(k) || markets.get(k);
      if (!m) return;
      const h = m.x ? funded(m) || (await fundingOf(m, 168)) : asMap(REC.fv[m.base]?.[m.venue]);
      if (h && [...h.keys()].filter((t) => t >= hrs[0]).length >= 6)
        out[k] = hrs.map((t) => (h.has(t) ? +h.get(t).toPrecision(4) : null));
      else out[k] = null;
    });
  await Promise.race([Promise.allSettled(all), sleep(5000)]);
  return { hours: hrs, markets: { ...out } };
}

export function startCombined() {
  const round = () =>
    fundRound()
      .then(() => {
        fundsAt = 0;
      })
      .catch((e) => console.error('[funding past]', e.message));
  setTimeout(round, 35_000);
  // a few minutes into each hour: the venues have settled and published
  const next = () =>
    setTimeout(
      () => {
        round();
        next();
      },
      (hourOf() + H + 150 - sec()) * 1000,
    );
  next();
  setTimeout(function months() {
    solanaMonths()
      .catch((e) => console.error('[months]', e.message))
      .finally(() => setTimeout(months, 60_000));
  }, 8_000); // what was kept is read back at once; the rest is asked for behind everything else
}
