// A figure says little alone: here is what is usual for each asset, from the hours of its last month on the market that leads it (exchanges/index.mjs keeps them).
// Every "x" is a ratio to the middle of the month (1 = as usual), every "p" the part of the month that was under it (0.9 = higher than nine days in ten).
import { leadOf } from './store.mjs';

const H = 3600,
  hourNow = () => Math.floor(Date.now() / 1000 / H) * H,
  DAYS = 30;
const mid = (l) => {
  const s = [...l].sort((a, b) => a - b),
    i = s.length >> 1;
  return s.length ? (s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2) : null;
};
/** The part of a list that lies under a value, 0 to 1. */
export const rank = (l, v) => {
  if (!l.length || !Number.isFinite(v)) return null;
  let n = 0;
  for (const x of l) n += x < v ? 1 : x === v ? 0.5 : 0;
  return n / l.length;
};
/** A funding rate against its last three weeks, or null. The hours kept are those of some of its DEXs: when these pay one way and the asset as a whole the other,
 * "high" would be about the side that does not pay. */
export const sameSide = (q, fund) => (q && q.now > 0 === fund > 0 ? q : null);
export const quant = (l, q) => {
  const s = l.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q,
    a = Math.floor(i);
  return s[a] + (s[Math.min(a + 1, s.length - 1)] - s[a]) * (i - a);
};

const memo = new Map(); // market → what its month says, worked out again when an hour ends
/** The month of the leading market of an asset, cut in days that all end at the hour that has just ended. Null under ten days of it. */
function month(m) {
  const h = hourNow(),
    l = m?.hours,
    id = l && `${h}|${l.length}|${l[0]?.[0]}`;
  if (!l || l.length < 240) return null;
  const was = memo.get(m.k);
  if (was?.id === id) return was.v;
  const by = new Map(l.map((r) => [r[0], r])),
    k = m.mult || 1,
    px = (t) => by.get(t)?.[1],
    days = [];
  for (let d = 0; d < DAYS; d++) {
    // day 0: the 24 hours that have just ended
    const end = h - d * 24 * H,
      start = end - 24 * H;
    let vol = 0,
      n = 0;
    for (let t = start; t < end; t += H) {
      const x = by.get(t);
      if (!x) continue;
      vol += x[2];
      n++;
    }
    const a = px(start - H),
      b = px(end - H);
    if (n >= 22) days.push({ d, vol, ch: a > 0 && b > 0 ? b / a - 1 : null });
  }
  let lo = Infinity,
    hi = 0;
  for (const r of l)
    if (r[1] > 0) {
      lo = Math.min(lo, r[1]);
      hi = Math.max(hi, r[1]);
    }
  const ago = (d) => {
    for (let i = 0; i < 4; i++) {
      const p = px(h - d * 24 * H - i * H);
      if (p > 0) return p / k;
    }
    return null;
  };
  const v = { days, lo: lo / k, hi: hi / k, p7: ago(7), p30: ago(30), from: l[0][0] };
  memo.set(m.k, { id, v });
  if (memo.size > 1500) memo.delete(memo.keys().next().value);
  return v;
}
/** The dollars it traded on each of those days, the oldest first: [[when the day ends, $], …]. The middle of the others is the day the last one is said against. */
export function daysOf(ms) {
  const M = month(leadOf(ms)),
    h = hourNow();
  if (!M || M.days.length < 10 || M.days[0].d) return null;
  return {
    days: M.days.map((x) => [h - x.d * 24 * H, Math.round(x.vol)]).reverse(),
    usual: Math.round(mid(M.days.slice(1).map((x) => x.vol))),
  };
}
/** ms: the market that tells the past of an asset · px: its price now, for one coin · ch24: how far that is from yesterday. */
export function usualOf(ms, px, ch24) {
  const M = month(leadOf(ms));
  if (!M || M.days.length < 10 || M.days[0].d) return null;
  const [now, ...past] = M.days,
    vols = past.map((x) => x.vol),
    chs = past.map((x) => Math.abs(x.ch)).filter(Number.isFinite),
    v = mid(vols),
    c = mid(chs),
    r3 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(3)),
    hi = Math.max(M.hi, px || 0),
    lo = Math.min(M.lo, px || Infinity);
  return {
    volX: v > 0 ? r3(now.vol / v) : null,
    volP: v > 0 ? r3(rank(vols, now.vol)) : null, // dollars traded in 24 hours
    day: r3(c),
    dayP: ch24 == null ? null : r3(rank(chs, Math.abs(ch24))), // day: the usual change of a day, whatever its side: a day is said against it, on every page
    pos: px > 0 && hi > lo ? r3((px - lo) / (hi - lo)) : null,
    lo: r3(lo),
    hi: r3(hi),
    ch7: px > 0 && M.p7 ? r3(px / M.p7 - 1) : null,
    ch30: px > 0 && M.p30 ? r3(px / M.p30 - 1) : null,
    n: past.length,
  };
}
/** Who moves the price, from how far it went and how positions changed over the same hours. held: what is open now against then, in contracts, so the price itself has
 *  no part in it. day: the usual change of a day · h: how many hours these two changes cover
 *  longs-in: buyers open · shorts-out: shorts close · shorts-in: sellers open · longs-out: longs close · same: it moved and hardly anybody opened or closed ·
 *  more, fewer: positions opened or closed on a price that hardly moved, so nobody can say which side is pushing · quiet: a small move, few positions */
export function readOf(ch, held, day, h = 24) {
  const k = Math.sqrt(h / 24),
    small = Math.abs(ch) < Math.max(0.0025, (day || 0.02) * 0.4) * k;
  return {
    oiC: held,
    read: small
      ? Math.abs(held) < 0.05 * k
        ? 'quiet'
        : held > 0
          ? 'more'
          : 'fewer'
      : Math.abs(held) < 0.015 * k
        ? 'same'
        : ch > 0
          ? held > 0
            ? 'longs-in'
            : 'shorts-out'
          : held > 0
            ? 'shorts-in'
            : 'longs-out',
    readH: h,
    readP: +ch.toPrecision(3),
  };
}
/** The month of a market when all of it is known, else null. */
export const wholeMonth = (m) => {
  const M = month(m);
  return M && M.days.length >= 28 && !M.days[0].d ? M : null;
};
/** Dollars traded a day by these markets together, the day that has just ended first, over those whose whole month is known. */
export function dayVols(ms) {
  const l = ms.map(wholeMonth).filter(Boolean),
    out = [];
  if (!l.length) return out;
  for (let d = 0; d < DAYS - 1; d++) {
    let v = 0,
      n = 0;
    for (const M of l) {
      const x = M.days.find((y) => y.d === d);
      if (x) {
        v += x.vol;
        n++;
      }
    }
    if (n >= l.length * 0.95) out.push(v);
  }
  return out;
}
/** When an asset moves, over its last month, in UTC. off: hours the reader's clock is ahead of it, for `local`, the same week cut at the reader's midnights. size: how large the move of each hour of the day (24) or weekday (7, Sunday first) usually is, 1 = the average one ·
 *  up: how often it rose, of n days · avg: the average move · vol: the part of the day's dollars traded in that hour */
export function whenOf(ms, off = 0) {
  const m = leadOf(ms),
    l = m?.hours;
  if (!l || l.length < 240) return null;
  const hrs = Array.from({ length: 24 }, () => ({ r: [], v: 0 })),
    by = new Map(l.map((r) => [r[0], r])),
    end = hourNow();
  let vol = 0;
  for (const [t, c, v] of l) {
    if (t >= end) continue;
    const p = by.get(t - H)?.[1],
      d = new Date(t * 1000),
      x = hrs[d.getUTCHours()];
    x.v += v;
    vol += v;
    if (p > 0 && c > 0) x.r.push(c / p - 1);
  }
  /** the moves of each weekday, Sunday first, on a clock that many hours ahead of UTC */
  const weekAt = (z) => {
    const wk = Array.from({ length: 7 }, () => []),
      s = ((24 - z) % 24) * H; // its midnight, in UTC
    for (let t = Math.ceil((l[0][0] - s) / 86400) * 86400 + s; t + 86400 <= end; t += 86400) {
      const a = by.get(t - H)?.[1],
        b = by.get(t + 23 * H)?.[1];
      if (a > 0 && b > 0) wk[new Date((t + z * H) * 1000).getUTCDay()].push(b / a - 1);
    }
    return wk;
  };
  const size = (rs) => mid(rs.map(Math.abs)),
    told = (rs) => ({
      n: rs.length,
      up: rs.filter((x) => x > 0).length,
      avg: rs.length ? +(rs.reduce((a, b) => a + b, 0) / rs.length).toPrecision(3) : null,
    });
  const hs = hrs.map((x) => size(x.r)),
    mh = hs.reduce((a, b) => a + (b || 0), 0) / 24,
    weekOf = (z) => {
      const wk = weekAt(z),
        ws = wk.map(size),
        mw = ws.reduce((a, b) => a + (b || 0), 0) / 7;
      return mw ? wk.map((r, i) => ({ size: +((ws[i] || 0) / mw).toFixed(2), ...told(r) })) : null;
    },
    week = weekOf(0);
  if (!mh || !week || hs.filter((x) => !x).length > 6) return null; // a market that slept most of the month: its hours say nothing
  return {
    k: m.k,
    venue: m.venue,
    days: Math.round(l.length / 24),
    hour: +mh.toPrecision(3),
    hours: hrs.map((x, i) => ({
      size: mh ? +((hs[i] || 0) / mh).toFixed(2) : null,
      vol: vol ? +(x.v / vol).toFixed(4) : null,
      ...told(x.r),
    })),
    week,
    ...(off ? { local: weekOf(off) || week } : {}),
  };
}
