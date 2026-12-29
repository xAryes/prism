// The Funding page: what a position costs to hold, in dollars a day on $10,000, and against what each asset usually pays.
// Its two pictures are in payers.js; the pairs of DEXs are worked out in app.js, they follow every tick.
import { esc, pct, rate, apr } from './format.js';
import { figure, fundTip, load, payInk, paying, payWord, scale, turned, wordOf } from './insight.js';

const cash = (r) => {
    const v = Math.abs(r) * 24e4;
    return `$${v >= 100 ? Math.round(v) : v.toFixed(2)}`;
  },
  plain = (r) => apr(Math.abs(r)).replace('+', '');
/** the market in a sentence. q: funding of the whole market against its last three weeks */
function sentence(q) {
  const w = load(q),
    [A, B] = q.now >= 0 ? ['Longs', 'shorts'] : ['Shorts', 'longs'];
  if (w === 'zero') return 'Funding is close to zero.';
  if (turned(q)) return `${A} pay ${B}, ${w === 'usual' ? 'as they often did lately' : 'which is rare'}.`;
  return `${A} pay ${{ 'very high': 'the most in three weeks', high: 'more than usual', usual: 'about as usual', low: 'less than usual', 'very low': 'the least in three weeks' }[w]}.`;
}
/** the same with its figures: when the other side usually pays, it says so */
const figures = (q) => {
  const zero = paying(q) === 'zero',
    who = zero ? (q.now >= 0 ? 'Longs' : 'Shorts') : 'They',
    past = `${plain(q.mid)} on a usual day`;
  return `${Math.abs(q.now) * 8760 < 5e-4 ? 'Less than 0.1% a year' : `${who} pay ${plain(q.now)} a year`}${turned(q) ? `, when ${q.mid >= 0 ? 'longs' : 'shorts'} paid ${past}` : `, against ${past}`}.`;
};

/** o: { $, UI, keepUI, putIn, coins() → rows of /api/coins, state() → its fund, flips() → assets that have just turned, pairs() → [{ base, L, Sh, spread, h, net }], mark(base), venue(id) → its logo and name, openCoin, payers: the two pictures, per() → the unit of a rate, /h, moded(v) } */
export function createFunding(o) {
  const { $, putIn } = o,
    st = { mode: o.UI.fdMode === 'pairs' ? 'pairs' : 'hours' };
  const known = () => o.coins().filter((c) => c.fund != null && c.oi > 0),
    large = (l) => l.filter((c) => c.oi >= 1e6);
  function band(l, P) {
    const q = o.state(),
      big = large(l),
      hi = big.reduce((a, c) => (!a || c.fund > a.fund ? c : a), null),
      lo = big.reduce((a, c) => (!a || c.fund < a.fund ? c : a), null),
      F = o.flips(),
      best = P[0];
    const who = (c) => (c ? `<i>${cash(c.fund)}</i> a day on $10K` : ''),
      go = (c) => (c ? `data-b="${esc(c.base)}"` : '');
    putIn(
      $('#fdSum'),
      `<div class="sm-h">${q ? `<h1>${sentence(q)}</h1><p>${figures(q)}</p>` : '<h1>Reading three weeks of funding…</h1><p>It takes a few minutes after a start.</p>'}</div>` +
        figure(
          'Typical cost',
          q ? `${cash(q.now)}<small>a day on $10K</small>` : '--',
          q ? `${scale(q.p, payInk(q.now))}${payWord(q)}` : '',
          q ? `Half of the open interest pays more than this, half pays less.\n${fundTip(q)}` : '',
        ) +
        figure(
          'Longs pay most on',
          hi ? esc(hi.base) : '--',
          who(hi),
          'Among the assets with $1M open or more',
          '',
          go(hi),
        ) +
        figure(
          'Shorts pay most on',
          lo?.fund < 0 ? esc(lo.base) : '--',
          lo?.fund < 0 ? who(lo) : lo ? 'nobody' : '',
          'Among the assets with $1M open or more',
          '',
          go(lo),
        ) +
        figure(
          'Changed sides in 3 hours',
          F.length ? `${F.length}<small>${F.length === 1 ? 'asset' : 'assets'}</small>` : l.length ? 'None' : '--',
          F.slice(0, 3)
            .map((f) => esc(f.base))
            .join(', '),
          F.length
            ? `The side that pays has changed in the last three hours:\n${F.slice(0, 12)
                .map((f) => `${f.base}: ${f.now > 0 ? 'longs' : 'shorts'} pay now`)
                .join('\n')}`
            : 'No asset where the side that pays has changed in the last three hours',
        ) +
        figure(
          'Widest gap',
          best ? esc(best.base) : '--',
          best ? `<i>${plain(best.spread)}</i> a year between two DEXs` : '',
          'The same asset on two DEXs: long where it costs least, short where it pays most. With $1M open or more on both',
          '',
          best ? 'data-go="pairs"' : '',
        ),
    );
  }
  /** as many lines as the column has room for, three lists under one another */
  const lines = () => {
    const h = $('#fdLists').clientHeight;
    return innerWidth > 1099 && h > 300
      ? Math.max(3, Math.min(9, Math.floor((h - 3 * 44 - 8) / 3 / 28)))
      : innerHeight > 1500
        ? 10
        : 6;
  };
  const row = (c) => {
    const q = c.fr;
    return `<button type="button" class="fd-row" data-b="${esc(c.base)}"><span class="nm">${o.mark(c.base)}<b>${esc(c.base)}</b></span><span class="rt">${rate(c.fund)}</span><b class="${c.fund > 0 ? 'pl' : 'ps'}">${cash(c.fund)}</b>${q ? `${scale(c.fund < 0 ? 1 - q.p : q.p, { hot: `var(--pay-${c.fund < 0 ? 's' : 'l'})`, tip: fundTip({ ...q, now: c.fund }) })}<em class="${c.fund > 0 && q.p >= 0.85 ? 'hot' : c.fund < 0 && q.p <= 0.15 ? 'cold' : ''}">${wordOf(q)}</em>` : '<span></span><em></em>'}</button>`;
  };
  const gap = (c) =>
    `<button type="button" class="fd-row g" data-b="${esc(c.base)}"><span class="nm">${o.mark(c.base)}<b>${esc(c.base)}</b></span><span class="ro">${o.venue(c.L.venue)}<i>→</i>${o.venue(c.Sh.venue)}</span><b>${plain(c.spread)}</b>${c.h ? `<em data-tip="${esc(`It paid in ${Math.round(c.h.held * 100)}% of the last ${c.h.hours} hours and earned ${pct(c.h.earned, 2)}`)}">${Math.round(c.h.held * 100)}%</em>` : c.h === null ? '<em class="w" data-tip="One of the two gives its funding of right now, not of the days before">no past</em>' : '<em>--</em>'}</button>`;
  function lists(l, P) {
    const n = lines(),
      big = large(l),
      up = big
        .filter((c) => c.fund > 5e-7)
        .sort((a, b) => b.fund - a.fund)
        .slice(0, n),
      dn = big
        .filter((c) => c.fund < -5e-7)
        .sort((a, b) => a.fund - b.fund)
        .slice(0, n),
      none = (t) => `<p>${l.length ? t : 'Reading every asset…'}</p>`, // before the first answer nobody can say that nobody pays
      head = (t, a, b, c) => `<div class="fd-t"><b>${t}</b><span>${a}</span><span>${b}</span><span>${c}</span></div>`;
    putIn(
      $('#fdLists'),
      `<section>${head('<i class="pl"></i>Longs pay the most', `<button type="button" class="fd-u" data-tip="Per hour, per 8 hours or per year">${o.per()}</button>`, 'a day on $10K', 'vs its usual')}${up.map(row).join('') || none('Nobody.')}</section><section>${head('<i class="ps"></i>Shorts pay the most', '', '', '')}${dn.map(row).join('') || none('Nobody: longs pay on every asset.')}</section>` +
        `<section>${head('Widest gaps, long → short<small>$1M open or more</small>', '', 'a year', 'held, 7d').replace('fd-t', 'fd-t g')}${P.slice(0, n).map(gap).join('') || '<p>Reading the DEXs…</p>'}</section>`,
    );
  }
  function paint() {
    const l = known(),
      P = o.pairs();
    band(l, P);
    if (st.mode !== 'hours') return;
    lists(l, P);
    o.payers.now(large(l), [l.filter((c) => c.fund > 5e-7).length, l.filter((c) => c.fund < -5e-7).length, l.length]);
  }
  function mode(v, first) {
    st.mode = v;
    $('.fd').dataset.mode = v;
    for (const b of $('#fdMode').children) b.classList.toggle('on', b.dataset.v === v);
    if (!first) {
      o.keepUI('fdMode', v);
      o.moded(v);
      paint();
    }
  }
  $('#fdMode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) mode(b.dataset.v);
  });
  // a line of the lists shows its hours under the picture
  const list = $('#fdLists');
  list.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'touch') o.payers.heat(e.target.closest('[data-b]')?.dataset.b || null);
  });
  list.addEventListener('pointerleave', () => o.payers.heat(null));
  for (const id of ['#fdSum', '#fdLists'])
    $(id).addEventListener('click', (e) => {
      if (e.target.closest('[data-go]')) return mode('pairs');
      const b = e.target.closest('[data-b]');
      if (b) o.openCoin(b.dataset.b);
    });
  mode(st.mode, true);
  return {
    paint,
    mode,
    get mode_() {
      return st.mode;
    },
  };
}
