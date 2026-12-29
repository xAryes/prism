// What the DEXs outside Solana say little or nothing of once it has passed, written down as it happens:
//  - the open interest of every market: hour by hour for eight days, then once a day for a year
//  - what takers bought and sold of each asset, Solana's venues included: hour by hour for two weeks, with the minutes really heard in each
//  - the funding of the markets that hold most of an asset: hour by hour for three weeks. That one they publish: it is asked once, then carried on
// Kept in .cache/dex-record.json and .cache/dex-funding.json: written every hour, and when the server stops.
import fs from 'node:fs';
import { markets, xm, heardMins, atExit } from './store.mjs';
import { hourly, hasFunding, settled } from './exchanges/history.mjs';
import { inData } from './config.mjs';

export const H = 3600,
  D = 86400;
const sec = () => Math.floor(Date.now() / 1000);
export const hourOf = (t = sec()) => Math.floor(t / H) * H;
const HOURS = 8 * 24 + 2,
  DAYS = 400,
  TAKER_H = 14 * 24,
  FUND_H = 21 * 24;
const FILE = inData('dex-record.json'),
  FUND_FILE = inData('dex-funding.json');
const OI = new Map(),
  TK = new Map(),
  FR = new Map(); // key → { h, d: Map(moment → $) } · asset → Map(hour → [bought, sold, minutes]) · key → Map(hour → rate)

// a line of figures one step apart is kept as its first moment and its values, holes as null
const pack = (m, step) => {
  const t = [...m.keys()].sort((a, b) => a - b);
  if (!t.length) return null;
  const out = [t[0]];
  for (let x = t[0]; x <= t.at(-1); x += step) out.push(m.get(x) ?? null);
  return out;
};
const unpack = (l, step) =>
  new Map(
    (l || [])
      .slice(1)
      .map((v, i) => [l[0] + i * step, v])
      .filter((x) => x[1] != null),
  );
const write = (file, d) => {
  const s = JSON.stringify(d);
  return fs.promises.writeFile(`${file}.tmp`, s).then(() => fs.promises.rename(`${file}.tmp`, file));
};
const records = () => ({
  v: 1,
  at: sec(),
  oi: [...OI].map(([k, x]) => [k, pack(x.h, H), pack(x.d, D)]),
  tk: [...TK].map(([b, m]) => [b, [...m].map(([t, x]) => [t, ...x])]),
});
const fundings = () => ({ v: 1, at: sec(), k: [...FR].map(([k, m]) => [k, pack(m, H)]) });
try {
  const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  for (const [k, h, day] of d.oi) OI.set(k, { h: unpack(h, H), d: unpack(day, D) });
  for (const [b, l] of d.tk) TK.set(b, new Map(l.map(([t, ...x]) => [t, x])));
} catch {
  // the record of an older version counted some venues once and others twice: the same measure for all (see lists.mjs)
  try {
    const K = { hyperliquid: 0.5, edgex: 0.5, variational: 2, aster: 1, lighter: 1 };
    for (const [k, l] of Object.entries(JSON.parse(fs.readFileSync(inData('exchange-oi.json'), 'utf8')))) {
      const f = K[k.split(':')[0]];
      if (f) OI.set(k, { h: new Map(Object.entries(l).map(([t, v]) => [+t, Math.round(v * f)])), d: new Map() });
    }
  } catch {
    /* first start */
  }
}
try {
  for (const [k, l] of JSON.parse(fs.readFileSync(FUND_FILE, 'utf8')).k) FR.set(k, unpack(l, H));
} catch {
  /* first start */
}
const save = async () => {
  try {
    await write(FILE, records());
    await write(FUND_FILE, fundings());
  } catch {
    /* next hour */
  }
};
atExit.push(() => {
  fs.writeFileSync(FILE, JSON.stringify(records()));
  if (FR.size) fs.writeFileSync(FUND_FILE, JSON.stringify(fundings()));
});

// ---------- open interest ----------
function noteOi() {
  const h = hourOf(),
    day = Math.floor(h / D) * D,
    cut = h - HOURS * H;
  for (const m of xm.values())
    if (m.oi > 0) {
      let x = OI.get(m.k);
      if (!x) OI.set(m.k, (x = { h: new Map(), d: new Map() }));
      const v = Math.round(m.oi);
      if (!x.h.has(h)) x.h.set(h, v);
      if (!x.d.has(day)) x.d.set(day, v);
    }
  for (const [k, x] of OI) {
    for (const t of x.h.keys()) if (t < cut) x.h.delete(t);
    for (const t of x.d.keys()) if (t < day - DAYS * D) x.d.delete(t);
    if (!x.h.size && !x.d.size) OI.delete(k);
  }
}
/** What a market held at a moment of the last eight days, to the nearest hour or two: [the hour it was written down, $]. Null when it is not known. */
export const oiAt = (m, t) => {
  const h = OI.get(m.k)?.h,
    at = hourOf(t);
  if (h) for (const x of [at, at - H, at + H]) if (h.get(x) > 0) return [x, h.get(x)];
  return null;
};
/** Its open interest hour by hour: [[when, $], …], oldest first. */
export const oiHours = (m) => [...(OI.get(m.k)?.h || [])].sort((a, b) => a[0] - b[0]);

// ---------- takers ----------
/** The hour that has just ended and the one before it, from the minutes the store keeps: only those this server heard count. */
function noteTakers() {
  const now = hourOf(),
    cut = now - TAKER_H * H,
    sums = new Map([now - H].map((h) => [h, new Map()]));
  for (const M of [markets, xm])
    for (const m of M.values())
      if (m.flow?.size)
        for (const [mm, x] of m.flow) {
          const s = sums.get(Math.floor(mm / 60) * H);
          if (!s) continue;
          const o = s.get(m.base) || [0, 0];
          s.set(m.base, o);
          o[0] += x.b;
          o[1] += x.s;
        }
  for (const [h, by] of sums) {
    const n = heardMins(h / 60, h / 60 + 59);
    if (!n) continue;
    for (const [b, x] of by) {
      let l = TK.get(b);
      if (!l) TK.set(b, (l = new Map()));
      if (!(l.get(h)?.[2] >= n)) l.set(h, [Math.round(x[0]), Math.round(x[1]), n]);
    }
  }
  for (const [b, l] of TK) {
    for (const t of l.keys()) if (t < cut) l.delete(t);
    if (!l.size) TK.delete(b);
  }
}
/** What takers bought and sold of an asset: [[start of the hour, bought, sold, minutes heard], …], oldest first, the running hour included. */
export function takers(base, hours = 72) {
  const now = hourOf(),
    from = now - (hours - 1) * H,
    out = [...(TK.get(base) || [])]
      .filter((x) => x[0] >= from && x[0] < now)
      .map(([t, x]) => [t, ...x])
      .sort((a, b) => a[0] - b[0]);
  let b = 0,
    s = 0;
  for (const M of [markets, xm])
    for (const m of M.values())
      if (m.base === base && m.flow)
        for (const [mm, x] of m.flow)
          if (mm * 60 >= now) {
            b += x.b;
            s += x.s;
          }
  out.push([now, Math.round(b), Math.round(s), heardMins(now / 60, Math.floor(sec() / 60))]);
  return out;
}
/** Bought less sold over the last hours, and the part of that time that was heard (0 to 1). */
export function takerNet(base, hours = 24) {
  const l = takers(base, hours + 1),
    now = sec(),
    from = now - hours * H;
  let net = 0,
    all = 0,
    heard = 0;
  for (const [t, b, s, n] of l) {
    const k = t >= from ? 1 : (t + H - from) / H;
    if (k <= 0) continue;
    net += (b - s) * k;
    all += (b + s) * k;
    heard += n * k;
  }
  return { net, all, heard: Math.min(1, heard / (hours * 60)) };
}

// ---------- funding ----------
const ASKED = new Map();
/** Asks a market's exchange for the hours of funding that are missing, once an hour at most. prio 2: in the background. */
export async function fillFunding(m, prio = 2) {
  if (!hasFunding(m)) return;
  const now = hourOf(),
    old = FR.get(m.k),
    last = old?.size ? Math.max(...old.keys()) : 0;
  if (old?.size && Date.now() - (ASKED.get(m.k) || 0) < 50 * 60_000) {
    put(old, m);
    return;
  }
  ASKED.set(m.k, Date.now());
  const from = Math.max(now - FUND_H * H, last ? last - 10 * H : 0),
    l = await settled(m, from, prio);
  if (!l?.length) return;
  const x = old || new Map();
  for (const [h, r] of hourly(l, m.rate1h, m.fh)) x.set(h, +r.toPrecision(4));
  for (const h of x.keys()) if (h < now - FUND_H * H) x.delete(h);
  FR.set(m.k, x);
}
/** the hour that runs takes the rate announced for it, until the settled one is asked for */
const put = (x, m) => {
  if (Number.isFinite(m.rate1h)) x.set(hourOf(), +m.rate1h.toPrecision(4));
};
/** The rate of each hour of a market that is followed, or null: Map(hour → rate). */
export const funded = (m) => FR.get(m.k) || null;
/** Forgets the markets no longer followed. */
export const onlyFunded = (keys) => {
  for (const k of FR.keys()) if (!keys.has(k)) FR.delete(k);
};

export const recordState = () => ({
  markets: OI.size,
  assets: TK.size,
  funding: FR.size,
  hours: Math.max(0, ...[...OI.values()].map((x) => x.h.size)),
});
export function startRecord() {
  setTimeout(() => {
    noteOi();
    noteTakers();
  }, 45_000);
  const next = () =>
    setTimeout(
      () => {
        noteOi();
        noteTakers();
        save();
        next();
      },
      (hourOf() + H + 20 - sec()) * 1000,
    );
  next();
  setInterval(save, 20 * 60_000);
}
