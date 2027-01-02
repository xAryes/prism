// What a figure means. "Low", "usual" and "high" are said through here on every page, so the words and the small scale always stand for the same thing:
// volume and moves are set against the asset's own last month, funding against its last three weeks (server/usual.mjs, server/combined.mjs).
// Everything here returns HTML or words; app.js places it and keeps it fresh.
import { esc, usd, px, pct, rate, apr, cls } from './format.js';
import { dotted } from './words.js';

const pc = (v, d = 0) => `${(v * 100).toFixed(d)}%`,
  plain = (v, d = 1) => pct(Math.abs(v), d).replace(/^[+−]/, '');
/** Where a value stands among the past ones, in a word. p: the part of them that was under it, 0 to 1 */
export const word = (p) =>
  p == null ? '' : p >= 0.97 ? 'very high' : p >= 0.85 ? 'high' : p > 0.15 ? 'usual' : p > 0.03 ? 'low' : 'very low';
/** the same for a figure said as a multiple of its middle day: half of it is low and twice is high, whatever the asset. As it is printed: two assets at "2.0×" read the same */
export const wordX = (x) => {
  const r = Math.round(x * 10) / 10;
  return r <= 0.2 ? 'very low' : r <= 0.5 ? 'low' : r >= 4 ? 'very high' : r >= 2 ? 'high' : 'usual';
};
/** The scale: a line whose middle, seven days in ten, is lighter, and a mark where the figure stands now. hot and cold: the colour of the mark once it leaves the usual part */
export const scale = (p, { hot = 'var(--fg)', cold = 'var(--fg)', tip = '' } = {}) =>
  p == null
    ? ''
    : `<span class="lv"${tip ? ` data-tip="${esc(tip)}"` : ''}><i style="left:${pc(Math.max(0, Math.min(1, p)), 1)}${p >= 0.85 ? `;background:${hot}` : p <= 0.15 ? `;background:${cold}` : ''}"></i></span>`;
/** The scale of a multiple: a usual day in the middle, a quarter of it at the left end and four of them at the right, lighter from half to twice. Two assets at "0.7×" have their mark at the same place */
export const scaleX = (x, { tip = '' } = {}) => {
  if (x == null || !Number.isFinite(x)) return '';
  const at = Math.max(0, Math.min(1, 0.5 + Math.log2(Math.max(x, 0.01)) / 4));
  return `<span class="lv x"${tip ? ` data-tip="${esc(tip)}"` : ''}><i style="left:${pc(at, 1)}${wordX(x) === 'usual' ? '' : ';background:var(--fg)'}"></i></span>`;
};
/** 0.4×, 1.3×, 12× */
export const times = (x) =>
  x == null || !Number.isFinite(x)
    ? '--'
    : x >= 100
      ? '>100×'
      : x < 0.005
        ? '0×'
        : `${x >= 9.95 ? Math.round(x) : x < 0.095 ? x.toFixed(2) : x.toFixed(1)}×`;
/** What the whole market pays to hold, against its last three weeks, in a word. Under 1% a year is close to nothing whatever its rank, and "usual" is only said near the middle value:
 * the page prints both figures side by side, and "about as usual" beside 5.5% against 8.7% was read as a mistake. q: { now, mid, p } */
export function paying(q) {
  const w = word(q.p),
    k = q.mid ? q.now / q.mid : 1;
  return Math.abs(q.now) * 8760 < 0.01
    ? 'zero'
    : q.now < 0 || w !== 'usual'
      ? w
      : k > 1.25
        ? 'high'
        : k < 0.8
          ? 'low'
          : w;
}
const FLIP = { 'very low': 'very high', low: 'high', high: 'low', 'very high': 'very low' };
/** the same words from the side that pays: a very low rate is a lot for shorts. wordOf: for one asset */
export const load = (q) => {
    const w = paying(q);
    return q.now >= 0 ? w : FLIP[w] || w;
  },
  wordOf = (q) => {
    const w = word(q.p);
    return q.now >= 0 ? w : FLIP[w] || w;
  };
/** the other side pays on a middle day of these three weeks */
export const turned = (q) => q.now < 0 !== q.mid < 0 && Math.abs(q.mid) * 8760 >= 0.005;
/** a load() or a wordOf() against what is usual */
export const MORE = {
  usual: 'as usual',
  high: 'more than usual',
  'very high': 'far more than usual',
  low: 'less than usual',
  'very low': 'far less than usual',
};
/** who pays and how much, in a few words: "longs pay more than usual" */
export const payWord = (q) => {
  const w = load(q),
    who = q.now >= 0 ? 'longs pay' : 'shorts pay';
  return w === 'zero'
    ? 'close to zero'
    : `${who}${turned(q) ? (w === 'usual' ? ', as often lately' : ', which is rare') : ` ${MORE[w]}`}`;
};
/** two sides as one thin bar: green is long, red is short */
export const sides = (a, b, tip = '') => {
  const s = a + b;
  return s > 0
    ? `<span class="sd"${tip ? ` data-tip="${esc(tip)}"` : ''}><i style="width:${pc(a / s, 1)}"></i></span>`
    : '';
};
/** "62% long", "71% short", said for the side that is ahead; "even" when neither is */
export const lean = (a, b) => {
  const s = a + b,
    l = s ? a / s : 0;
  return !s ? '--' : Math.abs(l - 0.5) < 0.005 ? 'even' : l >= 0.5 ? `${pc(l)} long` : `${pc(1 - l)} short`;
};

// ---------- who moves the price ----------
/** key → [in two words, its colour, positions open (true) or close (false), a sentence] */
export const READS = {
  'longs-in': ['New longs', 'up', true, 'Price and positions rise together: buyers are opening.'],
  'shorts-out': ['Shorts closing', 'up', false, 'The price rises while positions close: shorts are buying back.'],
  'shorts-in': ['New shorts', 'dn', true, 'The price falls while positions open: sellers are coming in.'],
  'longs-out': ['Longs closing', 'dn', false, 'Price and positions fall together: longs are leaving.'],
  same: ['Few new positions', '', null, 'The price moved, open positions changed little.'],
  quiet: ['Quiet', '', null, 'The price and open positions both moved little.'],
  more: ['More positions', '', true, 'Positions open on a price that hardly moves: both sides are adding.'],
  fewer: ['Fewer positions', '', false, 'Positions close on a price that hardly moves: both sides are leaving.'],
};
export const span = (h) => (h === 24 ? '24 hours' : `${h} hours`);
/** the same as a sentence with its two figures. c: one asset of /api/coins */
export function say(c) {
  if (!READS[c?.read]) return '';
  const up = c.readP >= 0,
    move = `The price ${up ? 'rose' : 'fell'} ${plain(c.readP)} in ${span(c.readH)}`,
    grew = `positions ${c.oiC >= 0 ? 'grew' : 'shrank'} ${plain(c.oiC)}`,
    still = Math.abs(c.oiC) >= 0.005 ? grew.replace('positions ', 'positions only ') : 'positions barely changed';
  return (
    {
      'longs-in': `${move} and ${grew}: buyers are opening.`,
      'shorts-out': `${move} while ${grew}: shorts are buying back.`,
      'shorts-in': `${move} while ${grew}: sellers are coming in.`,
      'longs-out': `${move} and ${grew}: longs are leaving.`,
      same: `${move}, but ${still}.`,
      more: `The price hardly moved in ${span(c.readH)} while ${grew}: both sides are adding.`,
      fewer: `The price hardly moved in ${span(c.readH)} while ${grew}: both sides are leaving.`,
    }[c.read] || `${Math.abs(c.readP) < 0.001 ? `The price has not moved in ${span(c.readH)}` : move} and ${still}.`
  );
}
/** c: one asset of /api/coins. A full mark when positions open, a hollow one when they close */
export function readCell(c) {
  const r = READS[c?.read];
  if (!r) return '<span class="nil">--</span>';
  return `<span class="rd ${r[1]}" data-tip="${esc(`${r[3]}\nPrice ${pct(c.readP, 1)}, positions ${pct(c.oiC, 1)} in ${span(c.readH)}`)}"><i class="${r[2] == null ? 'no' : r[2] ? '' : 'out'}"></i>${r[0]}</span>`;
}

// ---------- the cells of the Markets table ----------
export const volTip = (u) =>
  `${times(u.volX)} the middle day of its last month\n${u.volP >= 0.985 ? 'More than on any other day' : u.volP <= 0.015 ? 'Less than on any other day' : `More than on ${Math.round(u.volP * u.n)} of the last ${u.n} days`}`;
/** dollars traded, the scale, and how many usual days that makes */
export const volCell = (v, u) =>
  `<span class="tri"><b>${usd(v)}</b>${u?.volX != null ? `${scaleX(u.volX, { tip: volTip(u) })}<em>${times(u.volX)}</em>` : '<span></span><em></em>'}</span>`;
/** the colours of its mark: orange when longs pay more than usual, blue when shorts do. Far from usual the other way, it is only brighter */
export const payInk = (r) => ({ hot: `var(--${r > 0 ? 'pay-l' : 'fg'})`, cold: `var(--${r < 0 ? 'pay-s' : 'fg'})` });
export const fundTip = (q) =>
  `Now ${rate(q.now)}\nUsually ${rate(q.lo)} to ${rate(q.hi)}\n${word(q.p) === 'usual' ? 'As usual' : `${word(q.p)[0].toUpperCase()}${word(q.p).slice(1)}`} for its last ${Math.round(q.h / 24)} days`;
/** the rate, and where it stands in its last three weeks */
export const fundCell = (r, q, ink = '') =>
  `<span class="tri f"><b${ink ? ` style="color:${ink}"` : ''}>${rate(r)}</b>${q ? scale(q.p, { ...payInk(r), tip: fundTip({ ...q, now: r }) }) : '<span></span>'}</span>`;
/** what the large accounts of Hyperliquid hold: both sides and which one is ahead */
export function bigCell(w, n) {
  if (!w) return '<span class="nil">--</span>';
  return `<span class="tri g">${sides(w.long, w.short, `${w.n} positions of $100K or more on Hyperliquid\n${usd(w.long)} long, ${usd(w.short)} short${w.eL ? `\nLongs entered at ${px(w.eL)}` : ''}${w.eS ? `\nShorts entered at ${px(w.eS)}` : ''}`)}<em>${lean(w.long, w.short)}</em></span>`;
}

/** The sentences of a header's second line, each in a span: where that line may not wrap, it shows the sentences that fit whole instead of cutting the last one (pages.css, .sm-h p). */
export function sents(html) {
  const out = [];
  let cur = '',
    deep = 0;
  for (const t of String(html ?? '').match(/<[^>]*>|[^<]+/g) || []) {
    if (t[0] === '<') {
      if (!/^<(br|img|wbr|hr|input)\b|\/>$/i.test(t)) deep += t[1] === '/' ? -1 : 1;
      cur += t;
    } else if (deep) cur += t;
    else {
      // a sentence ends at its full stop, before a capital, a figure or the end of these words; what stands inside a mark is never cut
      const l = t.split(/(?<=[.!?]["”’)]?)\s+(?=[A-Z0-9“"‘($]|$)/);
      for (const [i, x] of l.entries()) {
        cur += x;
        if (i < l.length - 1) {
          out.push(cur);
          cur = '';
        }
      }
    }
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => `<span>${x}</span>`).join(' ');
}

// ---------- the top of the first page: the market in a sentence, then five figures ----------
const coinsSay = (up) =>
  !up?.n
    ? ''
    : up.up / up.n >= 0.85
      ? 'almost every coin rises'
      : up.up / up.n >= 0.6
        ? 'most coins rise'
        : up.up / up.n > 0.4
          ? 'coins go both ways'
          : up.up / up.n > 0.15
            ? 'most coins fall'
            : 'almost every coin falls';
const WHO = {
  'longs-in': 'and new longs open',
  'shorts-out': 'as shorts close',
  'shorts-in': 'and new shorts open',
  'longs-out': 'as longs close',
  same: 'but open interest barely moves',
  quiet: 'and open interest barely moves',
  more: 'while positions build up',
  fewer: 'while positions are closed',
};
/** a day against the usual one, in words. ch: its change · day: how far a usual day ends from where it started */
const ofDay = (ch, day) => {
  const x = day > 0 ? Math.abs(ch) / day : null;
  return x == null || Math.abs(ch) < 0.002
    ? ''
    : x >= 1.5
      ? `, ${times(x)} its usual move`
      : x <= 0.6
        ? ', less than its usual move'
        : ', about its usual move';
};
/** s: /api/state → [the sentence, what stands behind it] */
export function headline(s) {
  if (!s?.up?.n) return null;
  const v = s.vol ? wordX(s.vol.x) : 'usual',
    who = WHO[s.read?.read] || '';
  const out = [],
    b = s.btc,
    q = s.fund,
    w = s.whales;
  if (b?.ch24 != null)
    out.push(
      `Bitcoin is ${Math.abs(b.ch24) < 0.002 ? 'flat' : `${b.ch24 > 0 ? 'up' : 'down'} ${plain(b.ch24)}`} in 24 hours${ofDay(b.ch24, b.day)}.`,
    );
  if (q && paying(q) === 'zero') out.push('Funding is close to zero.');
  else if (q)
    out.push(
      `Across all assets, ${q.now >= 0 ? 'longs' : 'shorts'} pay ${apr(Math.abs(q.now)).replace('+', '')} a year, ${turned(q) ? (load(q) === 'usual' ? 'as they often did lately' : `when ${q.now >= 0 ? 'shorts' : 'longs'} usually do`) : { 'very high': 'the most in three weeks', high: 'more than usual', usual: 'as usual', low: 'less than usual', 'very low': 'the least in three weeks' }[load(q)]}.`,
    );
  if (w) {
    const l = w.long / (w.long + w.short);
    out.push(
      Math.abs(l - 0.5) < 0.04 ? 'The large accounts are split.' : `The large accounts are ${lean(w.long, w.short)}.`,
    );
  }
  const c = coinsSay(s.up);
  return [
    `${c[0].toUpperCase()}${c.slice(1)}${v === 'usual' ? '' : ` on ${v} volume${who ? ',' : ''}`}${who ? ` ${who}` : ''}.`,
    out.join(' '),
  ];
}
/** a figure of the top of a page: a label, the figure, a line under it. go: attributes that make it a button */
export const figure = (l, v, w = '', tip = '', c = '', go = '') =>
  `<${go ? `button type="button" ${go}` : dotted(l) ? 'div tabindex="0"' : 'div'} class="sm-c"${tip ? ` data-tip="${esc(tip)}"` : ''}><span class="l${dotted(l)}">${l}</span><b class="${c}">${v}</b><span class="w">${w}</span></${go ? 'button' : 'div'}>`;
/** the band while its figures are on their way: as tall as it will be, so that nothing moves when they come */
export const waiting = (h1, p, labels = Array(5).fill('&nbsp;')) =>
  `<div class="sm-h"><h1>${h1}</h1><p>${p}</p></div>${labels.map((l) => figure(l, '--', '&nbsp;')).join('')}`;
const cell = (to, l, v, w, tip = '', c = '') =>
  `<button type="button" class="sm-c" data-sum="${to}"${tip ? ` data-tip="${esc(tip)}"` : ''}><span class="l${dotted(l)}">${l}</span><b class="${c}">${v}</b><span class="w">${w}</span></button>`;
/** s: /api/state, or null when one DEX is picked · h: the figures of the header for the DEXs picked · per: how the rate is said · liq: they publish their liquidations */
export function band(s, h, { spark, per, liq, name = '' }) {
  const q = s?.fund,
    fund = q ? q.now : h.fund, // the figure and the words about it are of the same moment
    H = s && headline(s),
    w = s?.whales,
    o = s?.oi,
    L = h.liq1h || {},
    lq = (L.longs || 0) + (L.shorts || 0);
  return (
    `<div class="sm-h">${H ? `<h1>${H[0]}</h1><p>${H[1]}</p>` : `<h1>${name || 'Reading the market…'}</h1><p>${name ? `${h.n.toLocaleString('en-US')} markets, ${h.base} assets` : ''}</p>`}</div>` +
    cell(
      'network',
      'Volume, 24h',
      usd(h.vol24),
      s?.vol ? `${scaleX(s.vol.x)}${times(s.vol.x)} a usual day` : `${h.n.toLocaleString('en-US')} markets`,
      s?.vol
        ? `Against the middle day of the last month, on the leading market of each asset.\n${s.vol.p <= 0.02 ? `The lowest of ${s.vol.n} days` : s.vol.p >= 0.98 ? `The highest of ${s.vol.n} days` : `Higher than ${Math.round(s.vol.p * s.vol.n)} of the last ${s.vol.n} days`}`
        : '',
    ) +
    cell(
      'assets',
      'Open interest',
      usd(h.oi),
      o
        ? `${spark(o.line, 56, 14, o.ch)}<i class="${cls(o.ch, 1)}">${pct(o.ch, 1)}</i> in ${o.h}h`
        : `${h.base} assets`,
      `Every position open now, each contract counted once${o ? `.\n${pct(o.ch, 1)}: positions against ${o.h} hours ago, what prices did to their value left out` : ''}`,
    ) +
    cell(
      'carry',
      'Funding',
      fund == null ? '--' : `${rate(fund)}<small>${per}</small>`,
      q ? `${scale(q.p, payInk(q.now))}${payWord(q)}` : fund == null ? 'not published' : `${apr(fund)} a year`,
      fund == null
        ? ''
        : `${apr(fund)} a year: half of the open interest pays more, half pays less${q ? `.\nUsually ${rate(q.lo)} to ${rate(q.hi)} over the last three weeks` : ''}`,
    ) +
    (w
      ? cell(
          'positions',
          'Large accounts',
          lean(w.long, w.short),
          `${sides(w.long, w.short)}${w.n.toLocaleString('en-US')} accounts`,
          `${w.n.toLocaleString('en-US')} accounts of Hyperliquid with $500K open or more.\n${usd(w.long)} long, ${usd(w.short)} short`,
        )
      : cell(
          'positions',
          'Large accounts',
          '--',
          'reading them',
          'The accounts of Hyperliquid with $500K open or more',
        )) +
    cell(
      'liq',
      L.since ? `Liquidated, ${Math.max(1, Math.round((Date.now() - L.since) / 60_000))} min` : 'Liquidated, 1h',
      liq ? usd(lq) : '--',
      !liq
        ? 'not published'
        : lq
          ? `${sides(L.longs, L.shorts)}${L.longs >= L.shorts ? `longs ${usd(L.longs)}` : `shorts ${usd(L.shorts)}`}`
          : 'none so far',
      liq && lq ? `Longs ${usd(L.longs)}, shorts ${usd(L.shorts)}, on the DEXs that publish them` : '',
    )
  );
}
