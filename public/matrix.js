// The table of Compare: one line per asset, one column per DEX. It reads five ways: what $10K costs from opening to closing, what every
// market charges in funding, where the open interest and the volume sit, how far each price stands from the leading one. Pure functions:
// they return HTML and are given what they need (h), so they can be checked without a page.
import { VENUES, VENUE_KIND } from './format.js';
import { KIND_NAME, inScope, isVenue } from './coins.js';

export const METRICS = [
  ['cost', 'Cost'],
  ['fund', 'Funding'],
  ['oi', 'Open interest'],
  ['vol', 'Volume 24h'],
  ['px', 'Price'],
];
/** under half a bp nothing is left worth saying */
export const LEFT = 5e-5;
const CELL = { cost: 55, fund: 57, oi: 51.4, vol: 51.4, px: 51.4 },
  ORDER = ['dex', 'solana']; // the least a column needs
/** three figures and a letter: 580M, 41.6M, 931K */
export const cut = (v) => {
  if (!(v > 0)) return '--';
  const [k, u] = v >= 1e9 ? [1e9, 'B'] : v >= 1e6 ? [1e6, 'M'] : [1e3, 'K'],
    x = v / k;
  return x < 0.1 ? '<0.1K' : `${x >= 100 ? Math.round(x) : x.toFixed(x >= 10 ? 1 : 2)}${u}`;
};
/** a cost, to the cent while cents matter: $2.90, −$0.66, $31.4, $1,240 */
export const dollars = (v) => {
  if (v == null || !Number.isFinite(v)) return '--';
  const a = Math.abs(v),
    s =
      a >= 999.5
        ? Math.round(a).toLocaleString('en-US')
        : a >= 99.95
          ? a.toFixed(0)
          : a >= 9.995
            ? a.toFixed(1)
            : a.toFixed(2);
  return `${v < 0 && +s !== 0 ? '−' : ''}$${s}`;
};

/** The DEXs that get a column: those of the group picked that list something, by kind, the largest first. On a narrow screen the smallest
 *  step aside. oi: DEX → its open interest · min: how many stay whatever the width */
export function columns({ scope, width, metric, oi, min = 3 }) {
  const all = VENUES.map((v) => v[0]).filter((v) => oi[v] > 0 && (isVenue(scope) || inScope(v, scope))),
    room = Math.max(min, Math.floor(width / CELL[metric])),
    big = [...all].sort((a, b) => (b === scope) - (a === scope) || oi[b] - oi[a]),
    kept = new Set(big.slice(0, room));
  return {
    of: all.length,
    cols: all
      .filter((v) => kept.has(v))
      .sort(
        (a, b) =>
          (b === scope) - (a === scope) || ORDER.indexOf(VENUE_KIND[a]) - ORDER.indexOf(VENUE_KIND[b]) || oi[b] - oi[a],
      ),
  };
}

/** One asset ready to draw and to sort. rs: its markets · h.gap(r): distance from the leading price, the usual one of its DEX left out · h.level(r): that usual one, null when the DEX has too few assets to tell · h.borrow(r) · h.fee(r) · h.cost(r) · h.far(r) */
export function lineOf(f, rs, metric, h) {
  const by = new Map();
  for (const r of rs) {
    const o = by.get(r.venue);
    if (!o || (r.oi || 0) > (o.oi || 0)) by.set(r.venue, r);
  }
  const x = { base: f.base, f, by, all: null, end: null, v: new Map() };
  if (metric === 'cost') {
    // the cheapest among those that say everything, answer, hold $10K in their book and trade at the price of the others; big: the DEX where most of the asset is
    x.c = new Map();
    for (const [v, r] of by) {
      const c = h.cost(r);
      if (!c) continue;
      c.far = h.far(r) != null;
      c.old = !h.live(r);
      x.c.set(v, c);
      x.v.set(v, c.v);
      if (!x.big || r.oi > x.big.r.oi) x.big = { v, c, r };
      if (!c.from && !c.thin && !c.far && !c.old && (!x.best || c.v < x.best.c.v)) x.best = { v, c, r };
    }
    // a comparison takes two: one known cost is only the cheapest when what the others say at least is already more
    let sure = 0,
      less = false;
    for (const c of x.c.values())
      if (!c.from && !c.thin && !c.far && !c.old) sure++;
      else if (x.best && c.from && !c.far && !c.old && c.v < x.best.c.v) less = true;
    if (x.best && (x.c.size < 2 || (sure < 2 && less))) x.best = null;
    x.all = x.best?.c.v ?? null;
    x.end = x.best && x.big && !x.big.c.from && !x.big.c.thin ? x.big.c.v - x.best.c.v : null;
  } else if (metric === 'fund') {
    for (const [v, r] of by) {
      if (!Number.isFinite(r.rate1h)) continue;
      x.v.set(v, r.rate1h);
      if (h.borrow(r)) continue;
      if (x.min == null || r.rate1h < x.min) {
        x.min = r.rate1h;
        x.lo = v;
        x.loOi = r.oi || 0;
      }
      if (x.max == null || r.rate1h > x.max) {
        x.max = r.rate1h;
        x.hi = v;
        x.hiOi = r.oi || 0;
      }
    }
    x.all = f.rate1h;
    x.end = x.min == null || x.min === x.max ? null : x.max - x.min;
  } else if (metric === 'oi' || metric === 'vol') {
    const k = metric === 'oi' ? 'oi' : 'vol24';
    for (const r of rs) if (r[k] > 0) x.v.set(r.venue, (x.v.get(r.venue) || 0) + r[k]);
    x.all = metric === 'oi' ? f.oi : f.vol24;
    x.end = metric === 'oi' ? f.oiCh1h : f.oi > 0 ? f.vol24 / f.oi : null;
    for (const [v, n] of x.v) if (n > (x.v.get(x.top) || 0)) x.top = v;
  } else {
    // the best place to buy and the best to sell: the furthest under and over their usual gap, once half of what $10K pays both ways is taken from each price
    let buy = null,
      sell = null;
    for (const [v, r] of by) {
      const g = r === h.ref(f) ? 0 : h.gap(r);
      if (g == null) continue;
      x.v.set(v, g);
      const w = r.ten >= 0 ? r.ten : r.spread;
      if (w == null || r.ten === -1 || h.level(r) == null || h.far(r) != null || !h.live(r)) continue;
      const a = g + w / 2,
        b = g - w / 2;
      if (!buy || a < buy.p) buy = { v, p: a, r, w };
      if (!sell || b > sell.p) sell = { v, p: b, r, w };
    }
    x.all = f.px;
    if (buy && sell && buy.v !== sell.v) {
      x.buy = buy.v;
      x.sell = sell.v;
      x.buyOi = buy.r.oi || 0;
      x.sellOi = sell.r.oi || 0;
      x.raw = sell.p - buy.p;
      // what is left once both are back to their usual gap and closed: the other half of the slippage, and a fee four times
      x.end = x.raw - (buy.w + sell.w) / 2 - 2 * (h.fee(buy.r) + h.fee(sell.r));
    }
  }
  return x;
}
const HEAD = {
  cost: ['Cost', 'Saves'],
  fund: ['Overall', 'Widest gap'],
  oi: ['Total', 'Last hour'],
  vol: ['Total', 'Turnover'],
  px: ['Price', 'After fees'],
};
const TIPS = {
  cost: ['$10K on the cheapest DEX, from opening to closing', 'Against the DEX where most of the asset is open'],
  fund: ['Every DEX, weighted by open interest', 'Highest funding rate less the lowest one'],
  oi: ['', 'Change in open interest over the last hour, over the DEXs known at both ends'],
  vol: ['', "The day's volume as a multiple of the open interest"],
  px: [
    "The leading market's price",
    '$10K bought on one DEX and sold on the other, then closed once both prices are back to their usual gap. Every fee and the slippage are taken out. Green: something is left.',
  ],
};
export function headOf(cols, metric, st, h) {
  const mark = (k) => (st.key === k ? ` sorted${st.dir > 0 ? ' asc' : ''}` : ''),
    kinds = [];
  for (const v of cols) {
    const k = VENUE_KIND[v],
      l = kinds[kinds.length - 1];
    if (l?.k === k) l.n++;
    else kinds.push({ k, n: 1 });
  }
  const [all, end] = HEAD[metric],
    [ta, te] = TIPS[metric],
    cost = metric === 'cost',
    first = (i) => ((i ? VENUE_KIND[cols[i - 1]] !== VENUE_KIND[cols[i]] : cost) ? ' kf' : '');
  const c = (k, t, tip, cl) => `<th data-s="${k}" class="${cl}${mark(k)}"${tip ? ` data-tip="${tip}"` : ''}>${t}</th>`,
    last = c('end', end, te, `r c-end${cost ? ' i' : ''}`);
  return `<tr class="sup"><th class="c-b"></th>${cost ? '<th class="c-w"></th>' : ''}<th class="c-all"></th>${cost ? '<th class="c-end"></th>' : ''}${kinds.map((x, i) => `<th colspan="${x.n}" class="${i || cost ? 'kf' : ''}">${KIND_NAME[x.k]}</th>`).join('')}${cost ? '' : '<th class="c-end"></th>'}</tr>
    <tr>${c('base', 'Asset', '', 'c-b')}${cost ? c('best', 'Cheapest on', 'Among the DEXs that say everything, can take $10K and trade at the price of the others', 'c-w') : ''}${c('all', all, ta, 'r c-all')}${cost ? last : ''}${cols.map((v, i) => `<th data-s="v:${v}" class="r vh${first(i)}${mark(`v:${v}`)}" data-tip="${h.name(v)}">${h.icon(v)}<span${h.name(v).length > 9 ? ' class="ln"' : ''}>${h.name(v)}</span></th>`).join('')}${cost ? '' : last}</tr>`;
}
export const valueOf = (x, k, h) =>
  k === 'base'
    ? x.base
    : k === 'best'
      ? x.best
        ? h.name(x.best.v)
        : null
      : k === 'all'
        ? x.all
        : k === 'end'
          ? x.end
          : k?.startsWith('v:')
            ? (x.v.get(k.slice(2)) ?? null)
            : null;
/** the line of one asset. on: the one drawn above the table */
export function rowOf(x, cols, metric, h, on = false) {
  const cost = metric === 'cost',
    td = (v, i) => {
      const r = x.by.get(v),
        n = x.v.get(v),
        c = (i ? VENUE_KIND[cols[i - 1]] !== VENUE_KIND[v] : cost) ? ' kf' : '';
      if (n == null) return `<td class="r mc no${c}"${r ? ` data-m="${h.esc(r.k)}"` : ''}>${r ? '·' : ''}</td>`;
      let bg = '',
        col = '',
        t;
      if (cost) {
        const q = x.c.get(v),
          w = q.from || q.thin || q.far || q.old;
        return `<td class="r mc${v === x.best?.v ? ' win' : w ? ' bw' : ''}${c}" data-m="${h.esc(r.k)}">${q.from ? '<s>≥</s>' : ''}${dollars(n).replace('$', '')}</td>`;
      }
      if (metric === 'fund') {
        const b = h.borrow(r);
        t = h.rate(n).replace('%', '');
        if (b) return `<td class="r mc bw${c}" data-m="${h.esc(r.k)}">${t}</td>`;
        bg = h.heat(n);
        if (Math.abs(n) < 5e-7) return `<td class="r mc z${c}" data-m="${h.esc(r.k)}">${t}</td>`;
      } else if (metric === 'px') {
        t = h.gapText(n, '');
        bg = v === x.buy ? 'var(--up-soft)' : v === x.sell ? 'var(--dn-soft)' : '';
        col = !bg && (r === h.ref(x.f) || h.level(r) == null) ? 'var(--muted)' : '';
        if (r === h.ref(x.f) && !bg) t = 'leads';
      } else {
        t = cut(n);
        const s = x.all ? n / x.all : 0;
        bg = `rgb(var(--mx) / ${(0.05 + 0.6 * Math.pow(s, 0.75)).toFixed(3)})`;
      }
      return `<td class="r mc${c}" data-m="${h.esc(r.k)}" style="${bg ? `background:${bg};` : ''}${col ? `color:${col}` : ''}">${t}</td>`;
    };
  const all = cost
    ? x.all == null
      ? '<span class="nil">--</span>'
      : `<b class="${x.all < 0 ? 'up' : ''}">${dollars(x.all)}</b>`
    : metric === 'fund'
      ? `<b style="color:${h.ink(x.all)}">${h.rate(x.all)}</b>`
      : metric === 'px'
        ? `<b>${h.px(x.all)}</b>`
        : `<b>${h.usd(x.all)}</b>`;
  const end =
    x.end == null
      ? '<span class="nil">--</span>'
      : cost
        ? x.best.v === x.big.v
          ? '<span class="nil">$0</span>'
          : dollars(x.end)
        : metric === 'fund'
          ? h.rate(x.end).replace('+', '')
          : metric === 'oi'
            ? h.pct(x.end, 1)
            : metric === 'vol'
              ? `${x.end >= 10 ? x.end.toFixed(0) : x.end.toFixed(1)}×`
              : h.gapText(x.end, '');
  const last = `<td class="r c-end${(metric === 'px' && x.end >= LEFT) || (metric === 'oi' && x.end > 0) ? ' up' : metric === 'oi' && x.end < 0 ? ' dn' : ''}"${metric === 'px' && x.raw != null ? ` data-tip="Buy on ${h.name(x.buy)}, sell on ${h.name(x.sell)}: ${h.gapText(x.raw).replace('+', '')} apart, beyond their usual gap, before the fees"` : ''}>${end}</td>`;
  return `<tr class="mrow${on ? ' on' : ''}" data-b="${h.esc(x.base)}"><td class="c-b"><span class="mks">${h.mark(x.f)}${h.star(x.base)}</span></td>${cost ? `<td class="c-w">${x.best ? `${h.icon(x.best.v)}${h.esc(h.name(x.best.v))}` : '<span class="nil">not known</span>'}</td>` : ''}<td class="r c-all">${all}</td>${cost ? last : ''}${cols.map(td).join('')}${cost ? '' : last}</tr>`;
}
/** all there is to say about one market, for the pointer. c: what $10K costs there */
export const cellTip = (r, h, c = null) =>
  [
    `${r.base} on ${h.name(r.venue)}`,
    ...(c
      ? [
          `$10K costs ${c.from ? 'at least ' : ''}${dollars(c.v)}`,
          `Fees ${dollars(c.fees)}, slippage ${c.slip == null ? 'not said' : dollars(c.slip)}, funding ${c.fund == null ? 'not said' : dollars(c.fund)}`,
          c.old
            ? 'This DEX has stopped answering'
            : c.thin
              ? 'Its order book holds less than $10K'
              : c.far
                ? 'Its price is 2% or more from the others'
                : null,
        ]
      : [r.rate1h != null ? `${h.borrow(r) ? 'Borrow fee' : 'Funding'} ${h.rate(r.rate1h)} ${h.per}` : null]),
    r.oi ? `Open interest ${h.usd(r.oi)}` : null,
    r.vol24 ? `Volume 24h ${h.usd(r.vol24)}` : null,
    (() => {
      const g = c ? null : h.gap(r);
      return g == null || h.leadName(r) === h.name(r.venue) ? null : `Price ${h.gapText(g)} from ${h.leadName(r)}`;
    })(),
  ]
    .filter(Boolean)
    .join('\n');
