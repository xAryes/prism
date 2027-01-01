// The odds on a price as one picture: the price of the past week runs into a field of light, one side above the price of now and one below. The brighter it is at a price, the likelier
// bettors find that price by the date. What is real is what Polymarket quotes, at the prices it asks about, each with its figure; between two of them the light goes evenly from one to the other.
import { BAYER, cells, clamp, rgb, shades } from './light.js';
import { apart } from './pics.js';

const CELL = 3,
  ROOM = 30;
/** the levels worth a place: a chance of one in a hundred at least, and the nearest of each side whatever it is */
export function inSight(rs, now) {
  const at = (r) => r.at ?? null;
  if (at(rs[0] || {}) == null) return rs.filter((r) => r.odds >= 0.01);
  const near = (up) =>
    rs
      .filter((r) => (up ? r.at >= now : r.at < now))
      .reduce((a, r) => (!a || Math.abs(r.at - now) < Math.abs(a.at - now) ? r : a), null);
  const keep = new Set([near(true), near(false)]);
  return rs.filter((r) => keep.has(r) || r.odds >= 0.01);
}
/** how likely a price is, from 0 to 1: the quotes, and evenly between two of them. Past the last one it goes out over the width of one step. kind: touch, end or range */
export function chanceAt(kind, rs, now, v) {
  if (kind === 'range') {
    const most = Math.max(...rs.map((r) => r.odds)) || 1;
    return (rs.find((r) => v >= (r.lo || 0) && v < r.hi)?.odds || 0) / most;
  }
  const up = v >= now,
    l = rs.filter((r) => (up ? r.at >= now : r.at < now)).sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now));
  if (!l.length) return 0;
  let a = [now, kind === 'touch' ? 1 : Math.max(0.5, l[0].odds)];
  for (const r of l) {
    const b = [r.at, r.odds];
    if (up ? v <= b[0] : v >= b[0]) return a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0] || 1);
    a = b;
  }
  const step = Math.abs(a[0] - (l.at(-2)?.at ?? now)) || 1;
  return Math.max(0, a[1] * (1 - Math.abs(v - a[0]) / step));
}
/** where everything stands in w × h px: the scale of prices, the line of the past, each level and its label. past: [[ms, price], …] */
export function lay({ kind, rs, now, past = [] }, w, h) {
  const l = inSight(rs, now),
    side = w < 460 ? 92 : 128,
    x0 = Math.round((w - side) * 0.4),
    x1 = w - side,
    ends = l.flatMap((r) => (kind === 'range' ? [r.lo || null, Number.isFinite(r.hi) ? r.hi : null] : [r.at])),
    all = [...ends, now, ...past.map((p) => p[1])].filter((v) => v > 0),
    min = Math.min(...all),
    max = Math.max(...all),
    pad = (max - min) * 0.05 || max * 0.01,
    lo = min - pad,
    hi = max + pad,
    y = (v) => ((hi - v) / (hi - lo)) * h,
    mid = (r) => (r.at != null ? r.at : ((r.lo || lo) + (Number.isFinite(r.hi) ? r.hi : hi)) / 2),
    labels = l.map((r) => ({ r, y: y(mid(r)), at: y(mid(r)) }));
  apart(labels, Math.min(ROOM, h / Math.max(1, l.length)), 12, h - 12);
  const t0 = past[0]?.[0],
    t1 = past.at(-1)?.[0];
  return {
    x0,
    x1,
    lo,
    hi,
    y,
    labels,
    left: rs.length - l.length,
    line: past
      .map(([t, v], i) => `${i ? 'L' : 'M'}${(((t - t0) / (t1 - t0 || 1)) * x0).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(''),
  };
}
/** the field of light, from now to the date. inks: { up, dn, mid } · hot: the price under the pointer, whose rows are lit to the end */
export function glow(canvas, L, { kind, rs, now }, h, inks, light, grow = 1) {
  const W = Math.max(1, Math.round((L.x1 - L.x0) / CELL)),
    H = Math.max(1, Math.round(h / CELL)),
    sheet = cells(canvas, W, H, CELL),
    pal = Object.fromEntries(Object.entries(inks).map(([k, c]) => [k, shades(rgb(c), light)])),
    see = inSight(rs, now);
  for (let j = 0; j < H; j++) {
    const v = L.hi - ((j + 0.5) / H) * (L.hi - L.lo),
      c = clamp(chanceAt(kind, see, now, v)),
      p = pal[kind === 'range' ? 'mid' : v >= now ? 'up' : 'dn'],
      reach = W * grow;
    // bright where it is likely, and a little further along the way to the date: the light opens as it goes
    for (let i = 0; i < W && i < reach; i++) {
      const u = i / W,
        k = 3.7 * c ** 0.75 * (0.5 + 0.5 * u ** 0.6);
      sheet.px[j * W + i] = p[Math.max(0, Math.min(4, Math.floor(k + BAYER[(j & 7) * 8 + (i & 7)] * 0.98)))];
    }
  }
  sheet.show();
}
