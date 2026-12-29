// What stands behind a signal: the last week of an asset hour by hour, and what its price did the last times it was in the state it is in now.
// A month of hours is short: every answer says how many times it rests on, and what an ordinary day of the same month gave.
import { monthLine } from './combined.mjs';
import { venues } from './store.mjs';

const H = 3600,
  WEEK = 168,
  NEXT = 24;
const mid = (l) => {
    const s = [...l].sort((a, b) => a - b),
      i = s.length >> 1;
    return s.length ? (s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2) : null;
  },
  r4 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(4));

/** RSI over 14 hours (Wilder) at each hour, null for the first fourteen: the same as analytics.mjs gives for now */
function rsiLine(c) {
  const out = [null];
  let g = 0,
    l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1],
      up = Math.max(d, 0),
      dn = Math.max(-d, 0);
    if (i <= 14) {
      g += up / 14;
      l += dn / 14;
      if (i < 14) {
        out.push(null);
        continue;
      }
    } else {
      g = (g * 13 + up) / 14;
      l = (l * 13 + dn) / 14;
    }
    out.push(l === 0 ? 100 : 100 - 100 / (1 + g / l));
  }
  return out;
}

/** For each kind of signal: how to know, at an hour of the past, that the asset was in the same state. { c: prices, v: dollars, f: rates, r: RSI } → (i) → true or false, and how to say it */
const SAME = {
  fund: ({ f, now }) => {
    const at = f.at(-1) ?? now,
      bar = Math.max(4e-5, Math.abs(at) * 0.7),
      s = Math.sign(at);
    return at ? { is: (i) => f[i] != null && f[i] * s >= bar, bar: s * bar } : null;
  },
  flip: ({ f }) => {
    const mean = (a, b) => {
        let s = 0,
          n = 0;
        for (let j = a; j <= b; j++)
          if (f[j] != null) {
            s += f[j];
            n++;
          }
        return n > (b - a + 1) * 0.6 ? s / n : null;
      },
      s = Math.sign(mean(f.length - 3, f.length - 1) || 0);
    return s
      ? {
          is: (i) => {
            const is = mean(i - 2, i),
              was = mean(i - 26, i - 3);
            return is * s > 2e-6 && was * s < -2e-6;
          },
        }
      : null;
  },
  busy: ({ v }) => {
    const day = v.map((_, i) => (i < 23 ? null : v.slice(i - 23, i + 1).reduce((a, b) => a + b, 0))),
      m = mid(day.filter((x) => x != null)),
      now = day.at(-2) ?? 0,
      bar = Math.max(1.6, Math.min(3, (now / m) * 0.7));
    return m > 0 ? { is: (i) => day[i] >= m * bar, bar } : null;
  },
  move: ({ c, ch1 }) => {
    const r = c.map((x, i) => (i && c[i - 1] > 0 ? x / c[i - 1] - 1 : 0)),
      m = mid(r.map(Math.abs).filter(Boolean)),
      s = Math.sign(ch1 || 0),
      bar = Math.max(m * 2.3, Math.abs(ch1 || 0) * 0.7);
    return m && s ? { is: (i) => r[i] * s >= bar, bar: bar * s } : null;
  },
  rsi: ({ r }) => {
    const now = r.at(-1),
      hot = now >= 50,
      bar = hot ? Math.min(77, now) : Math.max(23, now);
    return now == null ? null : { is: (i) => r[i] != null && (hot ? r[i] >= bar : r[i] <= bar), bar, r: true };
  },
};

/** base: an asset · kind: of signal (signals.js) · ch1: what it did in the last hour. Hours are [start, price at the end, dollars traded on the market that leads it] */
export function pastOf(base, kind = '', ch1 = null) {
  const M = monthLine(base),
    h = M.hours;
  if (h.length < 48) return { base };
  if (M.px > 0) h[h.length - 1][1] = M.px;
  const c = h.map((x) => x[1]),
    n = h.length,
    F = new Map(M.fund),
    f = h.map((x) => F.get(x[0]) ?? null),
    r = rsiLine(c),
    out = {
      base,
      on: venues.get(M.venue)?.name || M.venue,
      hours: h.slice(-WEEK).map((x) => [x[0], r4(x[1]), Math.round(x[2] || 0)]),
      usual: Math.round(mid(h.slice(0, -1).map((x) => x[2] || 0)) || 0),
    };
  if (kind === 'fund' || kind === 'flip' || kind === 'carry')
    out.fund = f.slice(-WEEK).map((x) => (x == null ? null : +x.toPrecision(3)));
  if (kind === 'rsi') out.rsi = r.slice(-WEEK).map((x) => (x == null ? null : +x.toFixed(1)));
  if (kind === 'busy' && M.days) out.month = M.days;
  const S = SAME[kind]?.({ c, v: h.map((x) => x[2] || 0), f, r, ch1, now: null });
  if (!S) return out;
  // a day later, from the last hour that has a day after it; a state that lasts is counted once a day, so that no hour counts twice
  const next = (i) => (c[i] > 0 && c[i + NEXT] > 0 ? c[i + NEXT] / c[i] - 1 : null),
    list = [];
  let last = -NEXT;
  for (let i = 26; i + NEXT < n; i++) {
    if (i - last < NEXT || !S.is(i)) continue;
    const v = next(i);
    if (v == null) continue;
    list.push([h[i][0] + H, r4(v)]);
    last = i;
  }
  const any = [];
  for (let i = 26; i + NEXT < n; i++) {
    const v = next(i);
    if (v != null) any.push(v);
  }
  const v = list.map((x) => x[1]);
  out.after = {
    n: list.length,
    up: v.filter((x) => x > 0).length,
    mid: r4(mid(v)),
    list: list.slice(-14),
    days: Math.round(n / 24),
    any: any.length
      ? {
          up: +(any.filter((x) => x > 0).length / any.length).toFixed(2),
          mid: r4(mid(any)),
          size: r4(mid(any.map(Math.abs))),
        }
      : null,
    bar: r4(S.bar),
  };
  return out;
}
