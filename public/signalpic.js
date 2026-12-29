// The picture of a signal: the very thing it says. Funding hour by hour, a bar for each DEX, the last hour minute by minute, the positions of the large accounts.
// Here is what each one shows, as data; how it is drawn is in pics.js.
import { pct, px, qty, rate, theShare, usd } from './format.js';
import { DAY, HOUR, MIN, few, hourly } from './pics.js';

const bare = (t) => t.replace(/^[+−]/, '');
const PAY = {
    inks: ['--pay-l', '--pay-s'],
    key: [
      ['longs pay', 0],
      ['shorts pay', 1],
    ],
  },
  SIDES = { inks: ['--up', '--dn'] };

/** What it pays, hour by hour. list: [{ t, v }…], the last one being now · f: { lo, hi }, where nine hours in ten of its last weeks were */
export const fundPic = (list, f) => ({
  form: 'bars',
  title: 'Funding, hour by hour',
  ...PAY,
  list,
  span: HOUR,
  many: 'mean',
  live: true,
  lit: 24,
  fmt: rate,
  band: f?.hi > f?.lo ? [f.lo, f.hi] : null,
  tell: (x) => `${x.v < 0 ? 'shorts' : 'longs'} paid ${bare(rate(x.v))}`,
});
/** How much is open, hour by hour from zero, in coins when every reading has them; what came since is in the colour of a rise. oi: that of /api/coinhist · back: the seconds it is set against */
export function openPic(oi, { unit, back = DAY, up = true }) {
  const p = oi?.pts;
  if (!(p?.length > 6)) return null;
  const coins = p.every((x) => x[2] > 0),
    v = (x) => (coins ? x[2] : x[1]),
    fmt = coins ? qty : usd,
    end = p.at(-1),
    to = end[0] - back,
    was = p.reduce((a, x) => (Math.abs(to - x[0]) < Math.abs(to - a[0]) ? x : a)),
    ago =
      Math.abs(to - was[0]) > 2 * HOUR
        ? `${Math.round((end[0] - was[0]) / HOUR)} h ago`
        : back === HOUR
          ? 'an hour ago'
          : 'a day ago'; // nobody read it a day ago: the closest one says when it is from
  return {
    form: 'bars',
    title: `Open interest, hour by hour${coins ? `, in ${unit}` : ''}`,
    note: `on ${oi.on}`,
    inks: ['--fg', '--fg'],
    list: hourly(p, v),
    span: HOUR,
    many: 'mean',
    live: true,
    lit: Math.round((end[0] - was[0]) / HOUR),
    fmt,
    ago,
    was: v(was),
    is: v(end),
    unit: coins ? unit : '',
    guides: [{ v: v(was), says: `${ago} ${fmt(v(was))}` }],
    over: { v: v(was), ink: '--up' },
    ends: [{ v: v(end), says: `now ${fmt(v(end))}`, ink: up ? '--up' : '--dn' }],
    tell: (x) => `${fmt(x.v)} open`,
  };
}

/** How much more or less was open at each hour than a day ago: from zero every bar would be as tall as the next one. The scale never shows less than one per cent up and down, so that a quiet market looks quiet */
export function sincePic(oi, o) {
  const p = openPic(oi, o);
  if (!p) return null;
  return {
    ...p,
    title: `Open interest, against ${p.ago}`,
    list: p.list.map((x) => ({ ...x, open: x.v, v: x.v == null ? null : x.v / p.was - 1 })),
    fmt: (v) => pct(v, 1),
    least: 0.01,
    guides: [{ v: 0, says: p.ago, soft: 1 }],
    ends: null,
    over: null,
    tell: (x) => `${p.fmt(x.open)} open, ${pct(x.v, 1)}`,
  };
}

/** What the picture of a signal shows. s: the signal · P: /api/past · W: /api/whales · hist: /api/coinhist · btc: the past of Bitcoin · c: its line of /api/coins ·
 *  rows: its markets · gap(r): a market against the one that leads · now: its price · pays: its funding now · unit: what one of it is called. Null while what it needs is not there.
 *  → a picture as pics.js draws it */
export function pictureOf(s, { P, W, hist, btc, c, rows = [], gap, now, pays, unit, VN = (v) => v }) {
  const H = P?.hours || [],
    n = H.length,
    hours = (l) => l.map((v, i) => ({ t: H[i][0], v, px: H[i][1] })),
    at = (r) => ({ k: r.k, venue: r.venue, name: VN(r.venue), on: s.pair?.includes(r.k) });
  switch (s.kind) {
    case 'fund':
    case 'flip': {
      if (!P?.fund) return null;
      const list = hours(P.fund),
        v = pays ?? s.value;
      list[n - 1] = { ...list[n - 1], v, px: now };
      return {
        ...fundPic(list, c?.fr),
        ends: [{ v, says: `now ${rate(v)}`, ink: v < 0 ? '--pay-s' : '--pay-l' }],
      };
    }
    case 'carry': {
      const l = rows.filter((r) => r.rate1h != null && r.oi >= 1e5).sort((a, b) => b.rate1h - a.rate1h);
      return l.length < 2
        ? null
        : {
            form: 'dexs',
            title: 'What it pays on each DEX now',
            ...PAY,
            bars: few(
              l.map((r) => ({ ...at(r), v: r.rate1h })),
              8,
            ),
            fmt: rate,
          };
    }
    case 'gap': {
      const l = rows
          .filter((r) => r.mid > 0 && r.oi >= 3e4)
          .map((r) => ({ r, g: gap?.(r) }))
          .filter((x) => Number.isFinite(x.g)),
        two = (s.pair || []).map((k) => l.find((x) => x.r.k === k)).filter(Boolean),
        ref = two.length === 2 && (two[0].r.oi > two[1].r.oi ? two[0] : two[1]);
      if (!ref) return null;
      const all = l.map((x) => ({ ...at(x.r), v: (1 + x.g) / (1 + ref.g) - 1 })).sort((a, b) => b.v - a.v),
        near = all.filter((x) => x.on || Math.abs(x.v) < Math.abs(s.value) * 3 + 0.002);
      return {
        form: 'dexs',
        title: `Its price on each DEX, against ${VN(ref.r.venue)}`,
        key: [
          ['dearer', 0],
          ['cheaper', 1],
        ],
        inks: ['--fg', '--fg'],
        bars: few(near, 8),
        fmt: (v) => pct(v, 2),
      };
    }
    case 'premium':
      if (!n || !s.share) return null;
      return {
        form: 'line',
        title: 'The perp over a week',
        note: `the line is ${theShare(s.base)}${s.open ? ' now' : ', at its last price'}`,
        list: hours(H.map((x) => x[1])),
        span: HOUR,
        fmt: px,
        lit: 24,
        guides: [{ v: s.share, says: `share ${px(s.share)}`, ink: '--fg' }],
        ends: [{ v: now, says: `perp ${px(now)}`, ink: '--fg' }],
        tell: (x) => `perp at ${px(x.v)}`,
      };
    case 'burst':
    case 'whales':
    case 'big': {
      const M = P?.mins;
      if (!M?.some((x) => x[1] || x[2])) return null;
      const list = M.map(([t, b, x]) => ({ t, b, s: x })),
        five = s.kind === 'burst',
        of = five ? list.slice(-5) : list,
        b = of.reduce((q, x) => q + x.b, 0),
        a = of.reduce((q, x) => q + x.s, 0),
        one =
          s.kind === 'big'
            ? list.findLastIndex((x) => x.t <= s.t / 1000 && x[s.value > 0 ? 'b' : 's'] >= Math.abs(s.value) * 0.8)
            : -1;
      return {
        form: 'bars',
        title: five ? 'Bought and sold, minute by minute' : 'Orders of $10K or more, minute by minute',
        ...SIDES,
        key: [
          ['bought', 0],
          ['sold', 1],
        ],
        list,
        span: MIN,
        lit: five ? 5 : 60,
        hot: one < 0 ? null : one,
        fmt: usd,
        sums: [
          { says: usd(b), under: five ? 'in 5 minutes' : 'in the hour', ink: '--up' },
          { says: usd(a), under: five ? 'in 5 minutes' : 'in the hour', ink: '--dn' },
        ],
        tell: (x) => (x.b || x.s ? `${usd(x.b)} bought, ${usd(x.s)} sold` : 'nothing'),
      };
    }
    case 'busy': {
      const M = P?.month;
      if (!M) return null;
      const list = M.days.map(([t, v]) => ({ t: t - DAY, v })),
        last = list.at(-1).v;
      return {
        form: 'bars',
        title: `Traded each day on ${P.on}`,
        note: 'the last bar is the last 24 hours',
        inks: ['--fg', '--fg'],
        list,
        span: DAY,
        lit: 1,
        fmt: usd,
        guides: [{ v: M.usual, says: `usual ${usd(M.usual)}` }],
        ends: [{ v: last, says: `now ${usd(last)}`, ink: '--fg' }],
        tell: (x) => `${usd(x.v)} traded`,
      };
    }
    case 'oi':
      return openPic(hist?.oi, { unit: unit || s.base, back: /hour/.test(s.title) ? HOUR : DAY, up: s.value > 0 });
    case 'move': {
      if (n < 30) return null;
      const list = H.slice(1).map((x, i) => ({ t: x[0], v: x[1] / H[i][1] - 1, px: x[1] }));
      list[list.length - 1] = { ...list.at(-1), v: s.value, px: now };
      return {
        form: 'bars',
        title: 'How far it moved, hour by hour',
        ...SIDES,
        key: [
          ['up', 0],
          ['down', 1],
        ],
        list,
        span: HOUR,
        crop: true,
        live: true,
        lit: 1,
        fmt: (v) => pct(v, 1),
        band: s.norm ? [-s.norm, s.norm] : null,
        ends: [{ v: s.value, says: `now ${pct(s.value, 1)}`, ink: s.value > 0 ? '--up' : '--dn' }],
        tell: (x) => `${pct(x.v, 2)}, at ${px(x.px)}`,
      };
    }
    case 'solo': {
      if (n < 26) return null;
      const from = (l) => l[l.length - 25][1],
        list = H.slice(-24).map((x) => ({ t: x[0], v: x[1] / from(H) - 1 })),
        B = btc?.hours?.length > 25 ? btc.hours : null;
      list[23].v = s.value;
      if (B) {
        const m = new Map(B.map((x) => [x[0], x[1]]));
        for (const x of list) x.v2 = m.has(x.t) ? m.get(x.t) / from(B) - 1 : null;
      }
      const b = B && list.at(-1).v2;
      return {
        form: 'bars',
        title: `${s.base} since yesterday`,
        note: B ? 'the line is Bitcoin' : '',
        ...SIDES,
        list,
        span: HOUR,
        lit: 24,
        fmt: (v) => pct(v, 1),
        ends: [
          { v: s.value, says: `${s.base} ${pct(s.value, 1)}`, ink: s.value > 0 ? '--up' : '--dn' },
          ...(b == null ? [] : [{ v: b, says: `Bitcoin ${pct(b, 1)}`, ink: '--fg' }]),
        ],
        tell: (x) => `${s.base} ${pct(x.v, 1)}${x.v2 == null ? '' : `, Bitcoin ${pct(x.v2, 1)}`}`,
      };
    }
    case 'rsi': {
      if (!P?.rsi) return null;
      const list = hours(P.rsi);
      list[n - 1] = { ...list[n - 1], v: s.value, px: now };
      return {
        form: 'bars',
        title: 'RSI, hour by hour',
        note: 'from 50: above it the rises win, below it the falls',
        inks: ['--fg', '--fg'],
        list: list.filter((x) => x.v != null),
        span: HOUR,
        many: 'mean',
        live: true,
        zero: 50,
        least: 24,
        on: (v) => (v >= 70 || v <= 30 ? 1 : 0.5),
        fmt: (v) => String(Math.round(v)),
        guides: [
          { v: 70, says: '70 high' },
          { v: 30, says: '30 low' },
        ],
        ends: [{ v: s.value, says: `now ${Math.round(s.value)}`, ink: '--fg' }],
        tell: (x) => `RSI ${Math.round(x.v)}, at ${px(x.px)}`,
      };
    }
    case 'edge':
    case 'fall': {
      const lv = W?.levels;
      if (!lv) return null;
      const m = lv.longs.length,
        mid = (lv.lo + lv.hi) / 2,
        i = (p) => Math.max(0, Math.min(m - 1, Math.floor((p - lv.lo) / lv.step))),
        long = s.side === 'long',
        to = long ? 0.95 : 1.05,
        hot = s.kind === 'edge' ? [i(s.price), i(s.price)] : long ? [i(mid * to), m / 2 - 1] : [m / 2, i(mid * to)];
      return {
        form: 'edge',
        title: 'Where the large accounts are liquidated',
        key: [
          ['longs', 0],
          ['shorts', 1],
        ],
        ...SIDES,
        lv,
        hot,
        mark: {
          at: s.kind === 'edge' ? s.price : (mid * (1 + to)) / 2,
          one: s.kind === 'edge',
          says: s.kind === 'edge' ? `this ${s.side}, ${px(s.price)}` : `${usd(s.value)} by ${long ? '−' : '+'}5%`,
          ink: long ? '--up' : '--dn',
        },
      };
    }
    case 'lean':
    case 'acted': {
      const L = W?.list;
      if (!L?.length) return null;
      const of = (k) => L.filter((x) => x.side === k).sort((a, b) => b.usd - a.usd),
        l = of('long'),
        h = of('short'),
        all = W.long.n + W.short.n,
        there = s.who && L.some((x) => x.a === s.who);
      return {
        form: 'holds',
        title: all > L.length ? `The ${L.length} largest positions on ${s.base}` : `Each large position on ${s.base}`,
        key: [
          ['longs', 0],
          ['shorts', 1],
        ],
        ...SIDES,
        list: Array.from({ length: Math.max(l.length, h.length) }, (_, i) => ({
          b: l[i]?.usd || 0,
          s: h[i]?.usd || 0,
          l: l[i],
          h: h[i],
          on: !there || l[i]?.a === s.who || h[i]?.a === s.who ? 1 : 0.5,
        })),
        fmt: usd,
        sums: [
          { says: usd(W.long.usd), under: `long, ${W.long.n} position${W.long.n === 1 ? '' : 's'}`, ink: '--up' },
          { says: usd(W.short.usd), under: `short, ${W.short.n} position${W.short.n === 1 ? '' : 's'}`, ink: '--dn' },
        ],
        tell: (x) =>
          [x.l && `long ${usd(x.b)} from ${px(x.l.e)}`, x.h && `short ${usd(x.s)} from ${px(x.h.e)}`]
            .filter(Boolean)
            .join(', '),
      };
    }
    default:
      return n > 24 ? priceOf(P, now) : null;
  }
}
/** its price over the week: under every other picture, and alone when there is none */
export function priceOf(P, now) {
  const H = P?.hours;
  if (!(H?.length > 24)) return null;
  const list = H.map((x) => ({ t: x[0], v: x[1] }));
  if (now) list[list.length - 1].v = now;
  const v = list.map((x) => x.v);
  return {
    form: 'line',
    title: 'Its price over the week',
    list,
    span: HOUR,
    fmt: px,
    lit: 24,
    lo: Math.min(...v),
    hi: Math.max(...v),
    ch: v.at(-1) / v[0] - 1,
    ends: [{ v: v.at(-1), says: `now ${px(v.at(-1))}`, ink: '--fg' }],
    tell: (x) => `at ${px(x.v)}`,
  };
}
