// The record of the Solana venues: they publish little of their past, so Prism writes it down as it happens.
//  - every 5 minutes, 3 days: median price, total open interest, what takers bought and sold (s5); the open interest of each hour, 8 days (oh)
//  - each venue's funding rate hour by hour, 14 days (fv; filled at the start from Pacifica, which publishes its own)
//  - every liquidation by hour, 3 days
// record.mjs does the same for the DEXs outside Solana; combined.mjs puts the two together.
// Saved to .cache/analytics.json every 10 minutes so a restart keeps the history.
import fs from 'node:fs';
import { markets, onTrade, venues, isFresh } from './store.mjs';
import { getJSON } from './util.mjs';
import { inData } from './config.mjs';

const FILE = inData('analytics.json');
const STEP = 300,
  KEEP5 = 3 * 288,
  KEEP_H = 14 * 24;
const now = () => Date.now(),
  sec = () => Math.floor(now() / 1000);

/** s5[base] = [[t, price, open interest, bought, sold], …] · oh[base][hour] = open interest · fv[base][venue][hour] = that venue's hourly rate · vo[base][venue] = [when, its open interest at the last snapshot] · liq[hour] = [longs closed $, shorts closed $] */
export const REC = { s5: {}, oh: {}, fv: {}, vo: {}, liq: {} },
  A = REC;
try {
  Object.assign(A, JSON.parse(fs.readFileSync(FILE, 'utf8')));
} catch {
  /* first start */
}
delete A.fund; // the average of the venues, which an older version kept: worked out from fv now
// clean the record: drop runs where price and open interest did not move and nothing traded (a frozen feed), keep the first
for (const [b, s5] of Object.entries(A.s5 || {}))
  A.s5[b] = s5.filter(
    (p, i) => !(i && p[1] != null && p[1] === s5[i - 1][1] && p[2] === s5[i - 1][2] && !p[3] && !p[4]),
  );
// written to a side file, then swapped in, so a stop in the middle of a write never leaves a broken file
const save = () => {
  try {
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(A));
    fs.renameSync(`${FILE}.tmp`, FILE);
  } catch {
    /* next time */
  }
};

/** Markets with open interest, grouped by coin. */
function byBase() {
  const out = new Map();
  for (const m of markets.values()) {
    if (!(m.oi > 0)) continue;
    if (!out.has(m.base)) out.set(m.base, []);
    out.get(m.base).push(m);
  }
  return out;
}
const live = (ms) => {
  const f = ms.filter(isFresh);
  return f.length ? f : ms;
};
/** Venues that have not sent a market since this start: late, or down. */
export const late = () => {
  const up = new Set();
  for (const m of markets.values()) if (m.oi > 0) up.add(m.venue);
  return [...venues.keys()].filter((v) => !up.has(v));
};
/** What the late venues held on a coin when last seen, so its total does not look cut in half while they are missing.
 *  null = one of them traded this coin and how much is not known: nothing is compared then. */
export function lateOi(base, gone) {
  let s = 0;
  for (const v of gone) {
    const was = A.vo[base]?.[v];
    if (was && sec() - was[0] < 2 * 86400) s += was[1];
    else if (Object.keys(A.fv[base]?.[v] || {}).some((h) => +h > sec() - 2 * 86400)) return null;
  }
  return s;
}
/** the middle price of ONE coin across venues (some quote a thousand of them) */
const midOf = (ms) => median(live(ms).map((m) => (m.mid ?? m.mark ?? NaN) / (m.mult || 1)));
export const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : null;
};

// ---------- the 5-minute snapshot ----------
const T0 = Date.now();
function snapshot() {
  // no snapshot while the feeds warm up after a start, or while they are frozen (the Mac asleep, the network down)
  if (Date.now() - T0 < 5 * 60_000) return;
  let fresh = 0;
  for (const m of markets.values())
    if (m.ts && Date.now() - m.ts < 120_000) {
      fresh++;
      if (fresh > 20) break;
    }
  if (fresh <= 20) return;
  const t = Math.floor(sec() / STEP) * STEP,
    hour = Math.floor(t / 3600) * 3600,
    m0 = Math.floor(t / 60) - 5,
    gone = late();
  for (const [base, ms] of byBase()) {
    const miss = lateOi(base, gone),
      oi = miss == null ? null : Math.round(ms.reduce((a, m) => a + m.oi, miss)),
      px = midOf(ms);
    const vo = (A.vo[base] ||= {});
    for (const v of Object.keys(vo)) if (!gone.includes(v)) delete vo[v];
    for (const m of ms) vo[m.venue] = [t, Math.round((vo[m.venue]?.[1] || 0) + m.oi)];
    let buy = 0,
      sell = 0;
    for (const m of ms)
      for (const [min, b] of m.flow)
        if (min >= m0 && min < m0 + 5) {
          buy += b.b;
          sell += b.s;
        }
    const s = (A.s5[base] ||= []),
      was = s[s.length - 1]?.[1];
    if (was && px && was / px > 100) for (const p of s) if (p[1] != null) p[1] /= 1000; // records from before prices were kept per coin
    if (!s.length || s[s.length - 1][0] < t) s.push([t, px, oi, Math.round(buy), Math.round(sell)]);
    if (s.length > KEEP5) s.splice(0, s.length - KEEP5);
    if (oi != null) (A.oh[base] ||= {})[hour] ??= oi;
    for (const m of ms)
      if (Number.isFinite(m.rate1h) && isFresh(m)) ((A.fv[base] ||= {})[m.venue] ||= {})[hour] = m.rate1h;
  }
  const cut = Math.floor(sec() / 3600) * 3600 - KEEP_H * 3600;
  for (const [b, s] of Object.entries(A.s5))
    if (!s.length || s[s.length - 1][0] < sec() - KEEP5 * STEP) {
      delete A.s5[b];
      delete A.vo[b];
      delete A.oh[b];
    } // delisted or renamed
  for (const o of Object.values(A.oh))
    for (const h of Object.keys(o)) if (+h < cut + (KEEP_H - 8 * 24) * 3600) delete o[h];
  for (const b of Object.values(A.fv))
    for (const v of Object.values(b)) for (const h of Object.keys(v)) if (+h < cut) delete v[h];
}

// What an older version wrote down, put right once: it saved Bullet's 8-hour rate as an hourly one, and counted half of the open
// interest of the pools of GM Trade and Jupiter.
if (!A.oi2) {
  A.oh = {};
  A.vo = {};
  for (const l of Object.values(A.s5)) for (const p of l) p[2] = null;
  A.oi2 = true;
  delete A.fv.backpack;
  for (const b of Object.values(A.fv)) delete b.backpack;
}
if (!A.bullet8) {
  for (const b of Object.values(A.fv)) if (b.bullet) for (const h of Object.keys(b.bullet)) b.bullet[h] /= 8;
  A.bullet8 = true;
}

// ---------- funding history backfill (Pacifica publishes its hourly rates) ----------
async function backfill() {
  const bases = [...byBase()]
    .map(([b, ms]) => [b, ms])
    .sort((a, b) => b[1].reduce((x, m) => x + m.oi, 0) - a[1].reduce((x, m) => x + m.oi, 0))
    .slice(0, 60);
  for (const [base, ms] of bases) {
    for (const m of ms) {
      // a venue whose hourly history is already saved (most of the 14 days) is not asked again after a restart
      const have = Object.keys(A.fv[base]?.[m.venue] || {}).length;
      if (have > KEEP_H * 0.8) continue;
      try {
        let rows = [];
        if (m.venue === 'pacifica')
          rows = (
            (
              await getJSON(
                `https://api.pacifica.fi/api/v1/funding_rate/history?symbol=${encodeURIComponent(m.sym)}&limit=336`,
                { prio: 2, timeout: 15000 },
              )
            ).data || []
          ).map((r) => [Math.floor(r.created_at / 1000 / 3600) * 3600, +r.funding_rate]); // the shared Pacifica lane, behind charts
        else continue;
        const fv = ((A.fv[base] ||= {})[m.venue] ||= {});
        for (const [h, rate] of rows) {
          if (Number.isFinite(rate) && h >= sec() - KEEP_H * 3600 && fv[h] == null) fv[h] = rate;
        }
        await new Promise((r) => setTimeout(r, 150));
      } catch {
        /* that venue's history later */
      }
    }
  }
}

// ---------- maths ----------
export const rets = (xs) => {
  const r = [];
  for (let i = 1; i < xs.length; i++) if (xs[i] > 0 && xs[i - 1] > 0) r.push(Math.log(xs[i] / xs[i - 1]));
  return r;
};
export const sd = (xs) => {
  if (xs.length < 3) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
export function corrBeta(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 12) return [null, null];
  a = a.slice(-n);
  b = b.slice(-n);
  const ma = a.reduce((x, y) => x + y) / n,
    mb = b.reduce((x, y) => x + y) / n;
  let s = 0,
    sa = 0,
    sb = 0;
  for (let i = 0; i < n; i++) {
    s += (a[i] - ma) * (b[i] - mb);
    sa += (a[i] - ma) ** 2;
    sb += (b[i] - mb) ** 2;
  }
  return [sa && sb ? s / Math.sqrt(sa * sb) : null, sb ? s / sb : null];
}
/** Hourly prices of a coin over the last three days, the last one being now: from the 5-minute record when it covers a day of them (the machine that writes
 *  it sleeps at times: an hour without a record keeps the price before it, and one in ten may be missing), else the line of its largest market. */
export function solanaHours(base, ms) {
  const s = (A.s5[base] || []).filter((p) => p[1] > 0),
    out = [];
  let i = s.length - 1,
    miss = 0;
  for (let at = sec(); out.length < 75 && i >= 0; at -= 3600) {
    while (i >= 0 && s[i][0] > at) i--;
    if (i < 0) break;
    if (at - s[i][0] > 1500) miss++;
    out.unshift(s[i][1]);
  }
  if (out.length >= 24 && miss <= out.length * 0.1) return out;
  const m = ms.slice().sort((a, b) => b.oi - a.oi)[0];
  return (m?.h24 || []).map((x) => x[1] / (m.mult || 1));
}
/** RSI over 14 hours (Wilder) from hourly prices: now, and 24 hours ago. */
export function rsiNowThen(closes) {
  const c = closes.filter((x) => x > 0);
  if (c.length < 40) return [null, null];
  let g = 0,
    l = 0;
  const out = [];
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1],
      up = Math.max(d, 0),
      dn = Math.max(-d, 0);
    if (i <= 14) {
      g += up / 14;
      l += dn / 14;
      if (i < 14) continue;
    } else {
      g = (g * 13 + up) / 14;
      l = (l * 13 + dn) / 14;
    }
    out.push(l === 0 ? 100 : 100 - 100 / (1 + g / l));
  }
  return [out[out.length - 1] ?? null, out.length > 24 ? out[out.length - 25] : null];
}
// after a start: rebuild the 5-minute record from the ~90 minutes of trade flow the live store keeps
function backfillFlow() {
  const end = Math.floor(sec() / STEP) * STEP;
  for (const [base, ms] of byBase()) {
    const s = (A.s5[base] ||= []),
      have = new Set(s.map((x) => x[0])),
      px = midOf(ms),
      oi = Math.round(ms.reduce((a, m) => a + m.oi, 0));
    const add = new Map();
    // a record at t holds the five minutes before t, as the snapshots write them
    for (const m of ms)
      for (const [min, b] of m.flow) {
        const t = Math.floor((min * 60) / STEP) * STEP + STEP;
        if (t > end || have.has(t)) continue;
        const x = add.get(t) || [0, 0];
        x[0] += b.b;
        x[1] += b.s;
        add.set(t, x);
      }
    for (const [t, [b, sl]] of add) s.push([t, null, null, Math.round(b), Math.round(sl)]); // flow known, price and OI not: leave them empty
    s.sort((x, y) => x[0] - y[0]);
    if (s.length > KEEP5) s.splice(0, s.length - KEEP5);
  }
}
// every liquidation, by hour, kept 3 days (a sell liquidation closes a long)
const seenLiq = new Set();
function onLiq(t) {
  if (!t.liq) return;
  const id = `${t.venue}|${t.t}|${t.p}|${t.q}`;
  if (seenLiq.has(id)) return;
  seenLiq.add(id);
  if (seenLiq.size > 5000) seenLiq.clear();
  const h = Math.floor((t.t || now()) / 3600_000) * 3600,
    c = (A.liq[h] ||= [0, 0]);
  c[t.side === 'sell' ? 0 : 1] += t.usd || 0;
  const cut = h - 72 * 3600;
  for (const k of Object.keys(A.liq)) if (+k < cut) delete A.liq[k];
}
export function liqTotals() {
  const h = Math.floor(sec() / 3600) * 3600,
    sum = (n) => {
      let l = 0,
        s = 0;
      for (const [k, c] of Object.entries(A.liq))
        if (+k > h - n * 3600) {
          l += c[0];
          s += c[1];
        }
      return { longs: Math.round(l), shorts: Math.round(s) };
    };
  const first = Math.min(...Object.keys(A.liq).map(Number), h);
  return { h1: sum(1), h4: sum(4), h24: sum(24), since: first };
}
/** ask: whether the venues may be asked for their funding history (a second Prism on the same machine must not) */
export function startAnalytics({ ask = true } = {}) {
  onTrade(onLiq);
  setTimeout(backfillFlow, 25_000);
  snapshot();
  setInterval(snapshot, STEP * 1000);
  setInterval(save, 10 * 60_000);
  if (ask)
    setTimeout(
      () =>
        backfill()
          .then(save)
          .catch(() => {}),
      60_000,
    );
  if (ask) setInterval(() => backfill().catch(() => {}), 6 * 3600_000);
}
