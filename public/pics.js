// Pictures made of light, told once as data and placed once: bars in time, a bar for each DEX, prices, positions, a line. The page and the images to share draw the same thing.
//  form: 'bars', in time · 'dexs', one for each DEX · 'edge', price by price · 'holds', one for each position · 'line'
//  title · key: [[words, which ink]…], what is above then what is below · inks: [above, below], names of the theme's colours · list: [{ t, v }…] or { b, s }, what is above and below at once
//  span: the seconds one of them lasts · lit: how many of the last are bright · band: between what it usually is · guides: levels, dashed · ends: what stands beside the last · sums: beside each side
//  fmt: how its figures are written · tell: what is said of one of them
import { esc, pct, px, usd } from './format.js';
import { BAYER, cells as sheet, flute, rgb, shades } from './light.js';
import { EDGES, SKY, goneBy, lightEdge } from './positions.js';
import { lightBars } from './stocks.js';
import { lightHour } from './tape.js';

const CELL = 3,
  DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  day = (t) => DAYS[new Date(t * 1000).getUTCDay()],
  date = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  hhmm = (t) => new Date(t * 1000).toISOString().slice(11, 16),
  most = (l, f = (x) => x) => l.reduce((a, x, i) => (f(x) > (a < 0 ? 0 : f(l[a])) ? i : a), -1);
export const MIN = 60,
  HOUR = 3600,
  DAY = 86400;

/** at most n of them: those the signal is about, then the first and the last */
export function few(l, n) {
  if (l.length <= n) return l;
  const keep = new Set(l.filter((x) => x.on));
  for (let i = 0; keep.size < n; i++) {
    keep.add(l[i]);
    if (keep.size < n) keep.add(l[l.length - 1 - i]);
  }
  return l.filter((x) => keep.has(x));
}
/** readings as hours, one after the other: an hour nobody read stays empty. pts: [[t, …]…], oldest first · v(x): its value */
export function hourly(pts, v = (x) => x[1]) {
  if (!pts?.length) return [];
  const at = new Map(pts.map((x) => [Math.floor(x[0] / HOUR), v(x)])),
    a = Math.floor(pts[0][0] / HOUR);
  return Array.from({ length: Math.floor(pts.at(-1)[0] / HOUR) - a + 1 }, (_, i) => ({
    t: (a + i) * HOUR,
    v: at.get(a + i) ?? null,
  }));
}
/** the hours or the minutes as bars of the same width in W px, cut by the clock: as few in one as leave every bar three cells or more. many: how several make one, their 'mean' or their 'sum', null when
 *  one is never several · crop: rather leave the oldest out · live: the last one is now, whatever stands beside it */
export function cut(list, W, { cell = CELL, span = HOUR, many = null, live = false, crop = false } = {}) {
  let use = list,
    best = null;
  if (crop) use = list.slice(-Math.max(6, Math.floor(W / (3 * cell))));
  for (const by of many ? [1, 2, 3, 4, 6, 8, 12, 24] : [1]) {
    const F = [];
    use.forEach((x, i) => {
      if (!i || by === 1 || (x.t / span) % by === 0) F.push([x]);
      else F.at(-1).push(x);
    });
    const step = Math.max(1, Math.floor(W / cell / F.length)) * cell,
      fill = (step * F.length) / W,
      ok = fill <= 1 && step >= 3 * cell;
    // rather bars of three cells that fill the width; if nothing fits, what is the least too wide
    if (!best || (ok ? !best.ok || fill > best.fill : best.fill > 1 && fill < best.fill))
      best = { by, F, step, fill, ok };
    if (ok && fill >= 0.88) break;
  }
  const of = (l) => {
    const v = l.map((x) => x.v).filter((x) => x != null);
    return v.length ? v.reduce((a, x) => a + x, 0) / (many === 'sum' ? 1 : v.length) : null;
  };
  return {
    by: best.by,
    step: best.step,
    F: best.F.map((l, i) => ({
      ...l.at(-1),
      from: l[0].t,
      to: l.at(-1).t + span,
      n: l.length,
      ...(l[0].b == null ? { v: live && i === best.F.length - 1 ? l.at(-1).v : of(l) } : null),
    })),
  };
}

/** Labels in one column never cover each other: y, sorted, at least `room` apart, inside [lo, hi] */
export function apart(l, room, lo, hi) {
  const s = [...l].sort((a, b) => a.y - b.y);
  for (let k = 0; k < 12; k++)
    for (let i = 1; i < s.length; i++) {
      const d = room - (s[i].y - s[i - 1].y);
      if (d <= 0) continue;
      s[i - 1].y -= d / 2;
      s[i].y += d / 2;
    }
  // then inside the column, down from its top and up from its foot: both ends can be too far at once
  let at = lo;
  for (const x of s) at = (x.y = Math.max(x.y, at)) + room;
  at = hi;
  for (const x of s.reverse()) at = (x.y = Math.min(x.y, at)) - room;
  return l;
}

/** Where all of it goes in W × H px. u: how much larger than on the page → { draw(C, pal, hot), words, lines, logos, rects, at(x), tell(i), wide }
 *  words: { x, y, t, ink, to: 'l' | 'c' | 'r', soft } y is their middle · lines: { x, y, w, h, ink, dash } · logos: { x, y, d, venue } · rects: { x, y, w, h } */
export function seat(p, W, H, { u = 1, cell = CELL, foot = 20 * u } = {}) {
  return { bars: seatBars, holds: seatBars, dexs: seatDexs, edge: seatEdge, line: seatLine }[p.form](p, W, H, {
    u,
    cell,
    foot,
  });
}
/** how wide a label is: words are in a narrower type than figures */
const chars = (t, soft) => t.length * (soft ? 6.1 : 7.15);
/** midnights, or every few of what the bars are: [[index, words, strong], …] */
function ticks({ F, by, step }, span, u) {
  if (span === DAY) {
    const each = Math.ceil((52 * u) / step);
    return F.map((f, i) => ((F.length - 1 - i) % each === 0 ? [i, date(f.from)] : null)).filter(Boolean);
  }
  const every =
    span === MIN
      ? [600, 1200, 1800].find((e) => (e / MIN) * step >= 46 * u) || 1800
      : F.length * by <= 30
        ? 6 * HOUR
        : DAY;
  return F.map((f, i) =>
    f.from % every === 0 ? [i, every === DAY ? day(f.from) : f.from % DAY ? hhmm(f.from) : day(f.from)] : null,
  ).filter(Boolean);
}
const when = (f, span) =>
  span === DAY
    ? `${day(f.from)} ${date(f.from)}`
    : span === MIN
      ? `${hhmm(f.from)} UTC`
      : `${day(f.from)} ${hhmm(f.from)}${f.n > 1 ? ` to ${hhmm(f.to)}` : ''} UTC`;

function seatBars(p, W, H, { u, cell, foot }) {
  const holds = p.form === 'holds',
    zero = p.zero || 0,
    sums = p.sums || [],
    beside = [
      ...[...(p.ends || []), ...(p.guides || [])].map((e) => chars(e.says, e.soft)),
      ...(p.band ? [chars('usual', 1)] : []),
      ...sums.flatMap((x) => [chars(x.says), chars(x.under, 1)]),
    ],
    pad = beside.length ? (Math.max(...beside) + 12) * u : 0,
    room = W - pad,
    T = holds
      ? {
          by: 1,
          step: Math.max(2, Math.min(14, Math.floor(room / cell / p.list.length))) * cell,
          F: p.list.map((x) => ({ ...x, n: 1 })),
        }
      : cut(p.list, room, { cell, ...p }),
    F = T.F,
    n = F.length,
    wide = n * T.step,
    under = holds ? 6 * u : foot,
    val = F.map((f) =>
      f.b == null ? (f.v == null ? [0, 0] : [Math.max(0, f.v - zero), Math.max(0, zero - f.v)]) : [f.b, f.s],
    ),
    also = [...(p.band || []), ...(p.guides || []).map((g) => g.v), ...F.map((f) => f.v2).filter((v) => v != null)],
    up = Math.max(p.least || 0, ...val.map((v) => v[0]), ...also.map((v) => v - zero)),
    dn = Math.max(p.least || 0, ...val.map((v) => v[1]), ...also.map((v) => zero - v)),
    // the longest bar has its figure: it says what the others are worth. In two directions each side has its own
    two = F[0].b != null,
    a = most(val, (v) => v[0]),
    z = most(val, (v) => v[1]),
    named = (
      two
        ? [
            [a, 0],
            [z, 1],
          ]
        : [(a < 0 ? 0 : val[a][0]) >= (z < 0 ? 0 : val[z][1]) ? [a, 0] : [z, 1]]
    ).filter(([i]) => i >= 0 && (two || i < n - 1 || !p.ends) && !p.zero),
    has = (k) => named.some((x) => x[1] === k),
    head = has(0) ? 19 * u : 5 * u,
    tail = has(1) ? 19 * u : 5 * u,
    all = up + dn || 1,
    per = (H - under - head - tail) / all,
    y0 = Math.round((head + up * per) / cell) * cell,
    y = (v) => y0 - (v - zero) * per,
    cap = Math.max(up, dn) || 1,
    lit = p.lit == null ? n : Math.ceil(p.lit / T.by),
    X = (i) => (i + 0.5) * T.step,
    words = [],
    lines = [{ x: 0, y: y0, w: wide, h: 1, ink: '--line2' }],
    col = [];
  for (const [i, k] of named) {
    const t = p.fmt(two ? (k ? F[i].s : F[i].b) : F[i].v),
      half = (chars(t) * u) / 2;
    words.push({
      x: Math.max(half, Math.min(wide - half, X(i))),
      y: k ? y0 + val[i][1] * per + 10 * u : y0 - val[i][0] * per - 10 * u,
      t,
      ink: p.inks[k],
      to: 'c',
    });
  }
  for (const [i, t, ink] of p.ticks || [])
    words.push({ x: Math.max((chars(t, 1) / 2 + 4) * u, X(i)), y: H - 8 * u, t, soft: 1, ink, to: 'c' });
  if (!holds && !p.ticks) {
    const l = ticks(T, p.span, u),
      // one hour of the axis says what clock it is on: the last with room for it
      clock = l.findLast(
        ([i, t], k) =>
          t.includes(':') &&
          i * T.step + (5 + chars(`${t} UTC`, 1)) * u <= Math.min(W, (l[k + 1]?.[0] ?? Infinity) * T.step),
      );
    if (clock) clock[1] += ' UTC';
    for (const [i, t] of l) {
      const x = i * T.step,
        one = p.span === DAY; // a bar has its own date, a line has the time that starts there
      if (x > W - 34 * u && !one) continue;
      if (!one) lines.push({ x, y: 0, w: 1, h: H - under, ink: '--line' });
      words.push({ x: one ? Math.max(20 * u, X(i)) : x + 5 * u, y: H - 8 * u, t, soft: 1, to: one ? 'c' : 'l' });
    }
  }
  // hours nobody read: a hole wide enough says so
  for (let i = 0, k; i < n; i = k + 1) {
    for (k = i; k < n && F[k].b == null && F[k].v == null; k++);
    const hole = (k - i) * T.step,
      x = ((i + k) / 2) * T.step;
    if (hole > 88 * u) words.push({ x, y: y0 - 14 * u, t: 'not recorded', soft: 1, to: 'c' });
    else if (hole > 52 * u)
      for (const [t, up] of [
        ['not', 28],
        ['recorded', 14],
      ])
        words.push({ x, y: y0 - up * u, t, soft: 1, to: 'c' });
  }
  if (p.band) col.push({ y: (y(p.band[0]) + y(p.band[1])) / 2, t: 'usual', soft: 1 });
  for (const g of p.guides || []) {
    lines.push({ x: 0, y: y(g.v), w: wide, h: 0, dash: 1, ink: '--fg2' });
    col.push({ y: y(g.v), t: g.says, ink: g.ink, soft: g.soft });
  }
  for (const e of p.ends || []) col.push({ y: y(e.v), t: e.says, ink: e.ink });
  words.push(...apart(col, 15 * u, 8 * u, H - under - 8 * u).map((q) => ({ ...q, x: wide + 9 * u, to: 'l' })));
  sums.forEach((q, k) => {
    const m = k ? (y0 + H - under) / 2 : y0 / 2,
      c = Math.max(15 * u, Math.min(H - under - 15 * u, m));
    words.push({ x: wide + 9 * u, y: c - 8 * u, t: q.says, ink: q.ink, to: 'l' });
    words.push({ x: wide + 9 * u, y: c + 8 * u, t: q.under, soft: 1, to: 'l' });
  });
  return {
    words,
    lines,
    logos: [],
    rects: p.band ? [{ x: 0, y: y(p.band[1]), w: wide, h: Math.max(2, y(p.band[0]) - y(p.band[1])) }] : [],
    wide,
    at: (x) => (x >= 0 && x < wide ? Math.floor(x / T.step) : null),
    mid: X,
    tell: (i) => {
      const f = F[i],
        v = f.b == null && f.v == null ? 'not recorded' : p.tell(f);
      return holds || p.ticks ? v : `${when(f, p.span)}: ${v}`;
    },
    draw(C, pal, hot = null) {
      const inks = { up: pal(p.inks[0]), dn: pal(p.inks[1]), none: pal('--fg') };
      lightHour(
        C,
        F.map((f, i) => ({
          covered: f.b != null || f.v != null,
          b: val[i][0],
          s: val[i][1],
          on: f.on ?? (p.hot != null ? (p.hot === i ? 1 : 0.45) : p.on ? p.on(f.v) : i >= n - lit ? 1 : 0.6),
        })),
        { cell, step: T.step, zero: y0 / cell, room: Math.round((cap * per) / cell), cap, ...inks, hot },
      );
      // what stands above a level, in the colour of a rise
      if (p.over) {
        const A = inks.up,
          B = pal(p.over.ink),
          r1 = Math.round(y(p.over.v) / cell);
        for (let r = 0; r < r1; r++)
          for (let x = Math.round(((n - lit) * T.step) / cell); x < wide / cell; x++) {
            const k = A.indexOf(C.px[r * C.w + x]);
            if (k > 0) C.px[r * C.w + x] = B[k];
          }
      }
      // a second line over the bars: Bitcoin's
      const L = F.map((f, i) => (f.v2 == null ? null : [X(i) / cell, y(f.v2) / cell]));
      for (let i = 1; i < n; i++) {
        if (!L[i] || !L[i - 1]) continue;
        const [x0, a0] = L[i - 1],
          [x1, a1] = L[i];
        for (let x = Math.round(x0); x <= x1; x++) {
          const q = Math.round(a0 + ((x - x0) / (x1 - x0 || 1)) * (a1 - a0));
          for (const r of [q - 1, q, q + 1])
            if (r >= 0 && r < C.h && x >= 0 && x < C.w) C.px[r * C.w + x] = r === q ? inks.none[3] : 0;
        }
      }
    },
  };
}

function seatDexs(p, W, H, { u, cell }) {
  // as many as have room for their name
  const B = few(p.bars, Math.max(3, Math.floor(W / (60 * u)))),
    n = B.length,
    slot = Math.min(W / n, 128 * u),
    w = Math.round(Math.min(slot * 0.54, 50 * u) / cell),
    d = 18 * u,
    name = 42 * u,
    fig = 20 * u,
    up = Math.max(0, ...B.map((b) => b.v)),
    dn = Math.max(0, ...B.map((b) => -b.v)),
    above = (t) => Math.max(B.some((b) => b.v < 0) ? name : 0, up ? up * t + fig : 0),
    below = (t) => Math.max(B.some((b) => b.v >= 0) ? name : 0, dn ? dn * t + fig : 0);
  let lo = 0,
    hi = H / Math.max(1e-12, up, dn);
  for (let k = 0; k < 30; k++) {
    const m = (lo + hi) / 2;
    if (above(m) + below(m) <= H) lo = m;
    else hi = m;
  }
  const y0 = Math.round(above(lo) / cell) * cell,
    words = [],
    logos = [],
    bars = B.map((b, i) => {
      const x = (i + 0.5) * slot,
        len = b.v * lo,
        neg = b.v < 0,
        soft = b.on ? 0 : 1;
      logos.push({ x: x - d / 2, y: neg ? y0 - 8 * u - d : y0 + 8 * u, d, venue: b.venue });
      words.push({ x, y: neg ? y0 - 36 * u : y0 + 36 * u, t: b.name, to: 'c', soft: 1, ink: soft ? '' : '--fg' });
      words.push({
        x,
        y: y0 - len + (neg ? 11 * u : -10 * u),
        t: p.fmt(b.v),
        to: 'c',
        ink: soft ? '--fg2' : p.inks[neg ? 1 : 0],
      });
      return { r: { base: b.k }, x, len, on: soft ? 0.55 : 1 };
    });
  return {
    words,
    logos,
    rects: [],
    lines: [{ x: 0, y: y0, w: n * slot, h: 1, ink: '--line2' }],
    wide: n * slot,
    at: (x) => (x >= 0 && x < n * slot ? Math.floor(x / slot) : null),
    mid: (i) => (i + 0.5) * slot,
    tell: (i) => `${B[i].name} ${p.fmt(B[i].v)}`,
    draw: (C, pal, hot = null) =>
      lightBars(C, bars, {
        cell,
        w,
        y0,
        up: pal(p.inks[0]),
        dn: pal(p.inks[1]),
        hot: hot == null ? null : B[hot].k,
      }),
  };
}

function seatEdge(p, W, H, { u, cell }) {
  const lv = p.lv,
    n = lv.longs.length,
    foot = 38 * u,
    w = Math.floor(W / cell),
    h = Math.floor((H - foot) / cell),
    wide = w * cell,
    ground = h * cell,
    mid = (lv.lo + lv.hi) / 2,
    X = (q) => ((q - lv.lo) / (lv.hi - lv.lo)) * wide,
    half = (chars(p.mark.says) * u) / 2,
    x = X(p.mark.at),
    left = p.mark.at < mid,
    tall = Math.max(...lv.longs.slice(p.hot[0], p.hot[1] + 1), ...lv.shorts.slice(p.hot[0], p.hot[1] + 1)),
    peak = ground - (tall / Math.max(1, ...lv.longs, ...lv.shorts)) * (h - SKY) * cell,
    // what the signal is about has its words above all the bars, on its own side of now
    words = [
      {
        x: Math.max(half + (left ? 0 : wide / 2 + 8 * u), Math.min((left ? wide / 2 - 8 * u : wide) - half, x)),
        y: 9 * u,
        t: p.mark.says,
        ink: p.mark.ink,
        to: 'c',
      },
    ],
    // and a line down to it when it is one bar
    lines = p.mark.one && peak > 26 * u ? [{ x, y: 18 * u, w: 1, h: peak - 20 * u, ink: p.mark.ink }] : [];
  for (const q of EDGES) {
    if (wide < 560 * u && Math.abs(q) === 0.05) continue;
    const at = X(mid * (1 + q)),
      v = q ? goneBy(lv, q) : 0;
    lines.push({ x: at, y: ground + 2, w: 1, h: 5 * u, ink: '--muted' });
    words.push({ x: at, y: ground + 14 * u, t: q ? pct(q, 0) : 'now', soft: 1, ink: q ? '' : '--fg', to: 'c' });
    words.push({
      x: at,
      y: ground + 30 * u,
      t: q ? (v ? usd(v) : 'none') : 'added up',
      soft: q ? 0 : 1,
      ink: v ? (q < 0 ? '--up' : '--dn') : '--muted',
      to: 'c',
    });
  }
  return {
    words,
    lines,
    logos: [],
    rects: [],
    wide,
    at: (q) => (q >= 0 && q < wide ? Math.min(n - 1, Math.floor((q / wide) * n)) : null),
    mid: (i) => ((i + 0.5) / n) * wide,
    tell: (i) => {
      const q = lv.lo + (i + 0.5) * lv.step,
        v = Math.max(lv.longs[i], lv.shorts[i]);
      return `near ${px(q)}, ${pct(q / mid - 1, 1)}: ${v ? `${usd(v)} of ${q < mid ? 'longs' : 'shorts'}` : 'nobody'}`;
    },
    draw: (C, pal, hot = null) =>
      lightEdge(
        C,
        [0, 0, w, h],
        lv,
        { up: pal('--up'), dn: pal('--dn'), mid: pal('--fg') },
        { hot: hot == null ? p.hot : hot },
      ),
  };
}

function seatLine(p, W, H, { u, cell, foot }) {
  const beside = foot ? [...(p.ends || []), ...(p.guides || [])] : [],
    pad = beside.length ? Math.max(...beside.map((e) => chars(e.says))) * u + 12 * u : 0,
    w = Math.floor((W - pad) / cell),
    h = Math.floor((H - foot) / cell),
    wide = w * cell,
    L = p.list,
    n = L.length,
    v = [...L.map((x) => x.v), ...(p.guides || []).map((g) => g.v)],
    lo = Math.min(...v),
    hi = Math.max(...v),
    top = foot ? 5 : 2,
    low = foot ? 8 : 3, // the lowest price still stands on some light
    y = (q) => top + ((hi - q) / (hi - lo || 1)) * (h - top - low),
    X = (i) => (i / (n - 1)) * (w - 1),
    words = [],
    lines = [];
  if (foot) {
    L.forEach((x, i) => {
      if (x.t % DAY || !i || X(i) * cell > wide - 30 * u) return;
      lines.push({ x: X(i) * cell, y: 0, w: 1, h: h * cell, ink: '--line' });
      words.push({ x: X(i) * cell + 5 * u, y: H - 8 * u, t: day(x.t), soft: 1, to: 'l' });
    });
    for (const g of p.guides || []) lines.push({ x: 0, y: y(g.v) * cell, w: wide, h: 0, dash: 1, ink: '--fg' });
    words.push(
      ...apart(
        beside.map((e) => ({ y: y(e.v) * cell, t: e.says, ink: e.ink })),
        15 * u,
        8 * u,
        h * cell - 8 * u,
      ).map((q) => ({ ...q, x: wide + 9 * u, to: 'l' })),
    );
  }
  return {
    words,
    lines,
    logos: [],
    rects: [],
    wide,
    at: (x) => (x >= 0 && x < wide ? Math.round((x / wide) * (n - 1)) : null),
    mid: (i) => (X(i) + 0.5) * cell,
    tell: (i) => `${day(L[i].t)} ${hhmm(L[i].t)} UTC: ${p.tell(L[i])}`,
    draw(C, pal, hot = null) {
      const grey = pal('--fg');
      for (let x = 0; x < w; x++) {
        const t = (x / (w - 1)) * (n - 1),
          i = Math.min(n - 1, Math.floor(t)),
          a = L[i].v,
          q = y(a + ((L[Math.min(n - 1, i + 1)].v ?? a) - a) * (t - i)),
          lit = t >= n - 1 - (p.lit ?? n),
          base = (lit ? 4.1 : 2.4) * flute(((x % 3) + 0.5) / 3, 3),
          fall = Math.max(8, (h - q) * 0.55);
        for (let r = Math.max(0, Math.round(q)); r < h; r++) {
          const l = base * (0.1 + 0.9 * Math.exp(-(r - q) / fall)),
            k = (l | 0) + (l % 1 > BAYER[((r & 7) << 3) + (x & 7)] ? 1 : 0);
          if (k > 0) C.px[r * C.w + x] = grey[Math.min(4, k)];
        }
      }
      if (hot != null) {
        const x = Math.round(X(hot));
        for (let r = 0; r < h; r += 2) C.px[r * C.w + x] = grey[3];
      }
    },
  };
}

/** Pictures in boxes of the page. A box holds a canvas, for the light, then an element for the words. ink(name): a colour of the theme · icon(venue): its logo */
export function painter({ ink, icon = () => '' }) {
  const pals = new Map(),
    light = () => document.documentElement.dataset.theme === 'light',
    pal = (name) => {
      const k = `${name}${light()}`;
      if (!pals.has(k)) pals.set(k, shades(rgb(ink(name)), light()));
      return pals.get(k);
    },
    at = (o) =>
      Object.entries(o)
        .map(([k, v]) => `${k}:${v.toFixed(1)}px`)
        .join(';');
  return {
    /** S: as seat() gives it, or null for an empty box · hot: the bar pointed at */
    light(box, S, hot = null) {
      const c = box.firstElementChild;
      if (!S) return sheet(c, 1, 1, CELL).show();
      const C = sheet(c, Math.floor(box.clientWidth / CELL), Math.floor(box.clientHeight / CELL), CELL);
      C.px.fill(0);
      S.draw(C, pal, hot);
      C.show();
    },
    words: (S) =>
      S.rects
        .map((r) => `<i class="sp-r" style="${at({ left: r.x, top: r.y, width: r.w, height: r.h })}"></i>`)
        .join('') +
      S.lines
        .map(
          (l) =>
            `<i class="${l.dash ? 'sp-d' : ''}" style="${at({ left: l.x, top: l.y, width: l.w, height: l.h })};${l.dash ? 'border-color' : 'background'}:var(${l.ink})"></i>`,
        )
        .join('') +
      S.logos.map((l) => `<b style="${at({ left: l.x, top: l.y, width: l.d })}">${icon(l.venue)}</b>`).join('') +
      S.words
        .map(
          (w) =>
            `<span class="${w.to}${w.soft ? ' q' : ''}" style="${at({ left: w.x, top: w.y })}${w.ink ? `;color:var(${w.ink})` : ''}">${esc(w.t)}</span>`,
        )
        .join(''),
  };
}
