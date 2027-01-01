// Reading Polymarket's questions: what each label is (a price level, a range, an amount, a date), which outcomes are worth
// showing and in what order, and what the odds say about where the price goes.
const UNIT = { k: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };
const NUM = /(\d[\d,]*(?:\.\d+)?)\s*(k|mn?|bn?|t|million|billion|trillion)?(?![a-z\d])/gi;
const DATE =
  /^(?:by |before |on )?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:,? \d{4})?)\??$/i;
/** a title about something other than the coin's price, whatever the size of its numbers */
const OTHER =
  /revenue|market cap|valuation|volume|how many|number of|launches|users|subscribers|sales|\beps\b|earnings|guidance|\btvl\b|supply|fees|deliver|customers|reserves|holdings|rank|largest|score/i;

/** "↑ 60" → { up: true, lo: 60, hi: 60 }, "50-60" → { lo: 50, hi: 60 }, "$1.2 billion" → { lo: 1.2e9, big: true }, "January 29, 2027" → { t } */
export function readLabel(q, end) {
  const s = String(q).trim(),
    d = s.match(DATE);
  if (d) {
    const y = /\d{4}/.test(d[1]) ? '' : ` ${new Date(end || Date.now()).getUTCFullYear()}`,
      t = Date.parse(`${d[1]}${y} UTC`);
    if (Number.isFinite(t)) return { t };
  }
  const xs = [...s.matchAll(NUM)].map((x) => ({
    v: parseFloat(x[1].replace(/,/g, '')) * (UNIT[(x[2] || '').toLowerCase()] || 1),
    big: /^(m|b|t)/i.test(x[2] || ''),
  }));
  // a sentence that merely contains a number is a sentence
  if (
    !xs.length ||
    xs.length > 2 ||
    s
      .replace(NUM, '')
      .replace(/or more|or less|or higher|or lower|above|below|over|under|reach(es)?|dips? to|hits?/gi, '')
      .replace(/[^a-z]/gi, '').length > 3
  )
    return {};
  const lo = xs[0].v,
    hi = (xs[1] || xs[0]).v,
    open = /or more|or higher|\+|>|≥|above|over/i.test(s) ? 1 : /or less|or lower|<|≤|below|under/i.test(s) ? -1 : 0;
  return {
    lo: open < 0 ? 0 : Math.min(lo, hi),
    hi: open > 0 && xs.length === 1 && !/^[↑↓]/.test(s) ? Infinity : Math.max(lo, hi),
    at: lo,
    range: xs.length === 2 || (open !== 0 && !/^[↑↓]/.test(s)),
    big: xs.some((x) => x.big),
    up: s.startsWith('↑'),
    down: s.startsWith('↓'),
  };
}

// how many standard deviations leave a share p below (Abramowitz & Stegun 26.2.23, good to 0.0005)
function probit(p) {
  const q = p < 0.5 ? p : 1 - p,
    t = Math.sqrt(-2 * Math.log(q)),
    x = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3);
  return p < 0.5 ? -x : x;
}
/** From "will it touch X before the end" odds: the prices it is as likely as not to touch, below and above.
 *  A random walk touches a level twice as often as it ends beyond it, so each strike says how many usual moves away it stands.
 *  One half is read between the two strikes around it (the price itself is touched for sure), or from the last one when none is less likely.
 *  Null on a side without a usable strike. */
const HALF = probit(0.75); // how many usual moves away a level touched one time in two stands
export function evenOdds(e, price) {
  if (!(price > 0) || OTHER.test(e.title || '')) return null;
  const side = (dir) => {
    const c = (e.markets || [])
      .filter((m) => !m.thin)
      .map((m) => ({ ...label(m.q, e.end), p: m.yes }))
      .filter(
        (m) =>
          (dir > 0 ? m.up && m.at > price * 1.004 : m.down && m.at < price * 0.996) &&
          m.p > 0.04 &&
          m.p < 0.96 &&
          m.at < price * 5,
      );
    if (!c.length) return null;
    const L = c.map((m) => ({ d: Math.abs(Math.log(m.at / price)), z: probit(1 - m.p / 2) })).sort((a, b) => a.d - b.d),
      i = L.findIndex((m) => m.z >= HALF),
      a = i > 0 ? L[i - 1] : { d: 0, z: 0 },
      b = L.at(i),
      d = a.d + ((HALF - a.z) / (b.z - a.z)) * (b.d - a.d);
    return d > 0.00135 && d < 1 ? price * Math.exp(dir * d) : null;
  };
  const lo = side(-1),
    hi = side(1);
  return lo && hi ? { lo, hi } : null;
}

/* ---------- outcomes shared by the ladder and the share image ---------- */
const READ = new Map(),
  label = (q, end) => {
    const k = `${q}|${end}`;
    let r = READ.get(k);
    if (!r) READ.set(k, (r = readLabel(q, end)));
    return r;
  };
const big = (v) => (v >= 1e4 ? `${+(v / 1e3).toFixed(2)}K` : v.toLocaleString('en-US', { maximumFractionDigits: 6 }));
/** a price said in three figures, "47.6K": in four when three would give it the name of a strike of the same question that has other odds (ribs) */
export const about = (v, ribs = []) => {
  const t = big(+v.toPrecision(3));
  return ribs.some((r) => r.at && big(r.at) === t && Math.round(r.odds * 100) !== 50) ? big(+v.toPrecision(4)) : t;
};
const brief = (q) =>
  String(q)
    .replace(/^[↑↓]\s*/, '')
    .replace(/^above\s+/i, '>')
    .replace(/^by\s+/i, '')
    .replace(/\s*billion/i, 'B')
    .replace(/\s*million/i, 'M')
    .replace(/\s*trillion/i, 'T')
    .replace(/\s*or more$/i, '+')
    .replace(/\s*[–-]\s*(?=[\d$])/, '–')
    .replace(/(\d)\.(\d*?)0+(?=\D|$)/g, (_, a, b) => (b ? `${a}.${b}` : a));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  NY = 5.1 * 3600_000; // the questions end at midnight in New York
/** the day a question ends, in New York as its title says it: "31 Dec" */
export const dayOf = (end) => {
  const d = new Date(Date.parse(end) - NY);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}${d - Date.now() > 300 * 86400_000 ? ` ${d.getUTCFullYear()}` : ''}`;
};
/** a day that ends up or down: its yes is an up */
export const UPDOWN = /\bup or down\b/i;
const STEP = /^(?:(\d+)(\+)?\s*bps\s*)?(decrease|increase|cut|hike)$|^no change$/i;
/**
 * { kind, ribs: [{ id, tag: under the rib, say, odds, was, vol, flip: the odds are of the opposite (it ends below), side: 'dn' | 'up' | 'mid' | 'cut' | 'hold' | 'hike' | '' }], gap: how many ribs stand left of the price, or null, near: [the strikes on each side of it] }
 * kind: 'touch' (will the price reach it before the end), 'end' (which side of it on the day), 'range', 'ladder', 'date', 'step' (rate decisions), 'text'
 * The full ladder (most = Infinity) keeps the tails. The share image has room for a few levels.
 */
export function shape(e, price, most = 9) {
  const ms = (e.markets || []).filter((m) => !m.thin).map((m) => ({ m, ...label(m.q, e.end) })),
    full = most === Infinity,
    open = ms.length && (full || ms.some(({ m }) => m.yes > 0.07 && m.yes < 0.93));
  if (!open) return null;
  const rib = (x, side, tag, say, flip) => ({
    id: x.m.id,
    tag,
    say,
    side,
    flip: !!flip,
    vol: x.m.vol || 0,
    odds: flip ? 1 - x.m.yes : x.m.yes,
    was: x.m.was == null ? null : flip ? 1 - x.m.was : x.m.was,
  });
  const weak = (r) => r.odds < 0.018 && !(r.was > 0.05);
  // two sides of a price: those next to it, up to max in all, and no tail of outcomes nobody believes in
  // a farther price likelier than a nearer one, and nobody traded it today: those are not odds
  const sides = (kind, dn, up) => {
    if (!full)
      [dn, up] = [dn, up].map((l) =>
        l.reduce((a, r) => (a.length && r.odds > a.at(-1).odds + 0.012 && !r.vol ? a : [...a, r]), []),
      );
    const cut = (l) => {
      let n = l.length;
      while (!full && n > 2 && weak(l[n - 1])) n--;
      return l.slice(0, n);
    };
    let a = cut(dn),
      b = cut(up);
    if (!full && a.length + b.length < 2) return null;
    while (a.length + b.length > most)
      (a.length > b.length || (a.length === b.length && a.at(-1).odds < b.at(-1).odds) ? a : b).pop();
    return { kind, ribs: [...a.reverse(), ...b], gap: a.length, near: [a.at(-1)?.at, b[0]?.at] };
  };
  const num = ms.every((x) => Number.isFinite(x.at)),
    arrows = ms.filter((x) => x.up || x.down).length,
    unit = /%\s*$/.test(ms[0].m.q) ? '%' : '';
  const priced =
    price > 0 &&
    num &&
    !unit &&
    !OTHER.test(e.title || '') &&
    !ms.some((x) => x.big) &&
    ms.some((x) => x.at > price * 0.4 && x.at < price * 2.5);
  if (num && arrows > ms.length / 2) {
    const L = ms.filter((x) => x.up || x.down),
      one = (x, side) =>
        Object.assign(
          rib(
            x,
            side,
            unit ? brief(x.m.q) : big(x.at),
            `${x.up ? 'reaches' : 'dips to'} ${unit ? brief(x.m.q) : x.at.toLocaleString('en-US', { maximumFractionDigits: 8 })}`,
          ),
          { at: x.at },
        );
    const s = sides(
      'touch',
      L.filter((x) => x.down)
        .sort((a, b) => b.at - a.at)
        .map((x) => one(x, unit ? 'cut' : 'dn')),
      L.filter((x) => x.up)
        .sort((a, b) => a.at - b.at)
        .map((x) => one(x, unit ? 'hike' : 'up')),
    );
    return priced || !s ? s : { ...s, gap: null };
  }
  if (priced && ms.filter((x) => x.range).length > ms.length / 2) {
    let R = ms
      .sort((a, b) => a.lo - b.lo || a.hi - b.hi)
      .map((x) =>
        Object.assign(
          rib(
            x,
            x.hi <= price ? 'dn' : x.lo > price ? 'up' : 'mid',
            x.hi === Infinity ? `>${big(x.lo)}` : x.lo === 0 ? `<${big(x.hi)}` : `${big(x.lo)}–${big(x.hi)}`,
            x.hi === Infinity
              ? `above ${big(x.lo)}`
              : x.lo === 0
                ? `below ${big(x.hi)}`
                : `between ${big(x.lo)} and ${big(x.hi)}`,
          ),
          { lo: x.lo, hi: x.hi },
        ),
      );
    while (!full && R.length > 2 && weak(R[0])) R.shift();
    while (!full && R.length > 2 && weak(R.at(-1))) R.pop();
    while (R.length > most) R[0].odds < R.at(-1).odds ? R.shift() : R.pop();
    return { kind: 'range', ribs: R, gap: null, one: true };
  }
  if (priced && (ms.length > 1 || /_{2,}/.test(e.title || ''))) {
    const one = (x, under) =>
      Object.assign(
        rib(
          x,
          under ? 'dn' : 'up',
          big(x.at),
          `${under ? 'below' : 'above'} ${x.at.toLocaleString('en-US', { maximumFractionDigits: 8 })}`,
          under,
        ),
        { at: x.at },
      );
    if (ms.length === 1) {
      const x = ms[0],
        under = x.at < price;
      return { kind: 'end', ribs: [one(x, under)], gap: under ? 1 : 0, near: under ? [x.at] : [undefined, x.at] };
    }
    return sides(
      'end',
      ms
        .filter((x) => x.at < price)
        .sort((a, b) => b.at - a.at)
        .map((x) => one(x, true)),
      ms
        .filter((x) => x.at >= price)
        .sort((a, b) => a.at - b.at)
        .map((x) => one(x, false)),
    );
  }
  const total = ms.reduce((a, x) => a + x.m.yes, 0),
    single =
      ms.filter((x) => x.range).length > ms.length / 2 ||
      (total > 0.8 && total < 1.25 && !/\babove\b|\breach|\bby\b/i.test(e.title || '')); // one of them happens, or each has its own yes and no
  if (ms.every((x) => STEP.test(x.m.q.trim()))) {
    const R = ms.map((x) => {
      const [, n, more, way] = x.m.q.trim().match(STEP),
        s = !way ? 0 : /increase|hike/i.test(way) ? 1 : -1,
        v = s * (+n || 25) * (more ? 1.01 : 1);
      return {
        v,
        ...rib(
          x,
          s > 0 ? 'hike' : s < 0 ? 'cut' : 'hold',
          !s ? 'No change' : `${s > 0 ? 'Raise' : 'Cut'} by ${(n || 25) / 100} points${more ? ' or more' : ''}`,
          !s
            ? 'no change'
            : `${s > 0 ? 'a rise' : 'a cut'} of ${(n || 25) / 100} percentage points${more ? ' or more' : ''}`,
        ),
      };
    });
    return { kind: 'step', ribs: R.sort((a, b) => a.v - b.v), gap: null, one: true };
  }
  const trim = (L, max = most) => {
    if (full) return L;
    if (!single) while (L.length > max) Math.abs(L[0].odds - 0.5) > Math.abs(L.at(-1).odds - 0.5) ? L.shift() : L.pop();
    else {
      while (L.length > 2 && weak(L.at(-1))) L.pop();
      while (L.length > 2 && weak(L[0])) L.shift();
      while (L.length > max) L[0].odds < L.at(-1).odds ? L.shift() : L.pop();
    }
    return L;
  };
  if (ms.every((x) => x.t))
    return {
      kind: 'date',
      ribs: trim(
        ms
          .sort((a, b) => a.t - b.t)
          .map((x) => {
            const d = new Date(x.t),
              far = !full && x.t - Date.now() > 75 * 86400_000;
            return rib(
              x,
              '',
              far ? `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`,
              `${/ on(\.{3}|…)/i.test(e.title) ? 'on' : 'by'} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
            );
          }),
        Math.min(6, most),
      ),
      gap: null,
    };
  if (num && (ms.length > 1 || /_{2,}/.test(e.title)))
    return {
      kind: 'ladder',
      ribs: trim(
        ms
          .sort((a, b) => a.lo - b.lo || a.hi - b.hi)
          .map((x) => Object.assign(rib(x, '', brief(x.m.q), brief(x.m.q)), { at: x.at })),
      ),
      gap: null,
      one: single,
    };
  return {
    kind: 'text',
    ribs: ms
      .sort((a, b) => b.m.yes - a.m.yes)
      .slice(0, full ? Infinity : 5)
      .map((x) =>
        rib(
          x,
          '',
          e.markets.length === 1 ? (UPDOWN.test(e.title) ? 'Up' : 'Yes') : x.m.q,
          e.markets.length === 1 ? (UPDOWN.test(e.title) ? 'up' : 'yes') : x.m.q,
        ),
      ),
    gap: null,
    one: single,
  };
}
export const favorite = (rs) => rs.reduce((a, b) => (b.odds > a.odds ? b : a));

/** An ending range is one outcome. For "above" questions, subtract adjacent cumulative probabilities.
 * An open end is never a zero price or a guessed endpoint on the scale. */
export function ending(s) {
  if (s.kind === 'range') {
    const r = favorite(s.ribs);
    return { lo: r.lo || null, hi: Number.isFinite(r.hi) ? r.hi : null, say: r.say, p: r.odds };
  }
  if (s.kind !== 'end') return null;
  const levels = s.ribs.map((r) => ({ at: r.at, p: r.flip ? 1 - r.odds : r.odds })).sort((a, b) => a.at - b.at);
  if (levels.some((x, i) => i && x.p > levels[i - 1].p)) return null;
  const intervals = [...levels, { at: null, p: 0 }].map(({ at: hi, p }, i) => {
    const lo = levels[i - 1]?.at ?? null;
    return {
      lo,
      hi,
      p: (levels[i - 1]?.p ?? 1) - p,
      say: lo == null ? `below ${big(hi)}` : hi == null ? `above ${big(lo)}` : `between ${big(lo)} and ${big(hi)}`,
    };
  });
  return intervals.reduce((a, b) => (b.p > a.p ? b : a));
}

/** The two touch levels each have a 50% chance. The modal closing range has its own chance. */
export function bandOf(t, price) {
  const v = t.s.kind === 'touch' ? evenOdds(t.e, price) : ending(t.s);
  if (!v?.lo || !v.hi || !(price > 0)) return v;
  return { ...v, left: v.lo / price - 1, right: v.hi / price - 1, width: (v.hi - v.lo) / price };
}

/** how far the scale of the list goes, in percent. One asset far beyond all the others does not flatten them: its band then runs to the edge, with an arrow */
export function extent(rows) {
  const l = rows
      .flatMap(({ band: b }) => (b?.width ? [Math.max(Math.abs(b.left), Math.abs(b.right)) * 100] : []))
      .sort((a, b) => b - a),
    far = (l.length > 4 && l[0] > 2 * l[1] ? l[1] : l[0]) || 0;
  const step = far <= 5 ? 1 : far <= 25 ? 5 : 10;
  return Math.max(1, Math.ceil(far / step - 1e-10) * step);
}

/** The first useful touch date beyond tomorrow, then a nearer touch date, then a closing range. */
export function tabOf(tabs, slug, now) {
  const by = tabs.filter((t) => t.band && t.s.kind === 'touch');
  return (
    tabs.find((t) => t.e.slug === slug) ||
    by.find((t) => Date.parse(t.e.end) - now > 36 * 3600000) ||
    by[0] ||
    tabs.find((t) => t.s.kind === 'range' && t.band?.width) ||
    tabs.find((t) => t.band) ||
    tabs[0]
  );
}

export function answers(e, s) {
  if (
    s.kind === 'text' &&
    e.markets.length === 1 &&
    (e.markets[0].q === e.title || /^(will |is |does |can )|up or down/i.test(e.title))
  ) {
    const r = s.ribs[0],
      down = UPDOWN.test(e.title) ? 'Down' : 'No';
    return [
      r,
      { ...r, flip: true, tag: down, say: down.toLowerCase(), odds: 1 - r.odds, was: r.was == null ? null : 1 - r.was },
    ];
  }
  return s.ribs;
}
