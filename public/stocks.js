// The Stocks page: what the perps say Wall Street will do. While shares sleep the perps are the only price there is, so each stock is set against its last close:
// a bar of light for each, up or down, kind by kind. app.js brings the rows, the table and the reports.
import { esc, px, pct, cls } from './format.js';
import { figure } from './insight.js';
import { BAYER, cells, flute, rgb, shades, still } from './light.js';

const CELL = 3,
  // on the picture, the small kinds stand together: a kind is at least as wide as its name
  KINDS = [
    [['Indices', 'ETFs'], 'Indices & ETFs', 'Indices'],
    [['Tech'], 'Tech'],
    [['AI infrastructure'], 'AI infrastructure', 'AI infra'],
    [['Semiconductors'], 'Chips'],
    [['Crypto stocks'], 'Crypto stocks', 'Crypto'],
    [['Consumer', 'Finance', 'Health', 'Industry', 'Other stocks'], 'Other stocks', 'Others'],
    [['Recent IPOs'], 'Recent IPOs', 'IPOs'],
    [['Before the IPO'], 'Before the IPO', 'Pre-IPO'],
  ];
const mid = (l) => {
    const s = [...l].sort((a, b) => a - b),
      n = s.length;
    return !n ? null : n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
  },
  /** tight: the figures of two bars would touch with a second decimal */
  two = (v, tight) => pct(v, Math.abs(v) >= 0.0995 ? 0 : Math.abs(v) >= (tight ? 0.0005 : 0.01) ? 1 : 2);
/** a stock moved: by five hundredths of a percent or more */
const rose = (r) => r.v > 0.0005,
  fell = (r) => r.v < -0.0005;
// the kinds the sentence of the page can name: those whose stocks are alike
const ALIKE = {
  Tech: 'Tech stocks',
  Chips: 'Chip makers',
  'Crypto stocks': 'Crypto stocks',
  'Recent IPOs': 'Recent IPOs',
};
/** the stocks kind by kind, and the middle change of each kind */
export const kinds = (R, brief) =>
  KINDS.map(([cat, name, short]) => {
    const rows = R.filter((r) => cat.includes(r.cat));
    return { name: brief && short ? short : name, rows, m: mid(rows.map((r) => r.v)) };
  }).filter((g) => g.rows.length);
/** Where everything stands in W × H: the two stocks that moved most on each side, then those with the most money open, as many as have room for a logo, a name and a figure.
 * One scale and no bar cut: twice as long is twice the move. A kind is at least as wide as its name, a kind without one is a plain list. step: the room a stock takes, u: how much larger than on the page,
 * unit: the px a move of 100% takes, when other rows share the scale. ink(name): its width; with it, no name touches the next one on its side of the line */
export function seatStocks(
  all,
  W,
  H,
  { u = 1, step = 54, most = 66, gap = 0.5, cell = CELL, unit = null, ink = null } = {},
) {
  const named = all.some((g) => g.name),
    inOrder = (g) => [...g.rows].sort((a, b) => b.v - a.v),
    apart = (l) =>
      !ink
        ? 0
        : Math.max(
            0,
            ...l.flatMap((g) =>
              inOrder(g).map((r, i, a) =>
                i && a[i - 1].v < 0 === r.v < 0 ? (ink(a[i - 1].base) + ink(r.base)) / 2 + 5 * u : 0,
              ),
            ),
          ),
    wide = (g, sw) => Math.max(g.rows.length * sw, named ? Math.max(g.name.length * 6.9, 46) * u + 5 : 0),
    total = (l, sw) => l.reduce((s, g) => s + wide(g, sw), gap * sw * (l.length - 1)),
    rows = all.flatMap((g) => g.rows),
    big = rows.filter((r) => r.oi >= 1e6).sort((a, b) => b.v - a.v),
    rank = [...new Set([...big.slice(0, 2), ...big.slice(-2), ...rows.sort((a, b) => b.oi - a.oi)])];
  let G = all,
    n = rank.length,
    sw = step * u;
  while (true) {
    const fits = total(G, step * u) <= W;
    if (fits) for (sw = step * u; sw < most * u && total(G, sw + 1) <= W;) sw += 1;
    if (n <= 4 || (fits && (apart(G) <= sw + 0.01 || sw + 1 > most * u))) break; // at their widest, fewer bars would not part two names
    const keep = new Set(rank.slice(0, --n));
    G = all.map((g) => ({ ...g, rows: g.rows.filter((r) => keep.has(r)) })).filter((g) => g.rows.length);
  }
  const shown = G.flatMap((g) => g.rows),
    up = Math.max(0, ...shown.map((r) => r.v)),
    dn = Math.max(0, ...shown.map((r) => -r.v)),
    logo = Math.min(26 * u, sw - 6),
    head = named ? 24 * u : 0,
    names = logo + 22 * u, // a logo and its name stand on the other side of the line
    fig = 19 * u,
    above = (t) => Math.max(shown.some((r) => r.v < 0) ? names : 0, up ? up * t + fig : 0),
    below = (t) => Math.max(shown.some((r) => r.v >= 0) ? names : 0, dn ? dn * t + fig : 0);
  let t = unit;
  if (t == null) {
    // the longest bars that leave room for all this. A day when nothing moves 2% looks like one
    let a = 0,
      b = H / Math.max(0.02, up, dn);
    for (let k = 0; k < 30; k++) {
      const m = (a + b) / 2;
      if (head + above(m) + below(m) <= H) a = m;
      else b = m;
    }
    t = a;
  }
  const y0 = Math.round((head + above(t)) / cell) * cell,
    bars = [],
    heads = [];
  let x = 0;
  for (const g of G) {
    if (named) heads.push({ name: g.name, x });
    inOrder(g).forEach((r, i) => {
      const len = r.v * t;
      bars.push({ r, x: x + (i + 0.5) * sw, len, down: r.v < 0, says: two(r.v, sw < 50 * u), y: y0 - len });
    });
    x += wide(g, sw) + gap * sw;
  }
  return {
    bars,
    heads,
    y0,
    sw,
    logo,
    w: Math.round((sw * 0.62) / cell),
    W: x - gap * sw,
    unit: t,
    of: rows.length,
    need: apart(G),
  };
}
/** rows of kinds one above the other, on one scale and with bars of one width: as wide as the two closest names of any row ask for. L: the kinds of each row, o: what seatStocks reads */
export function seatRows(L, W, H, o) {
  const u = o.u || 1,
    seat = (x) => L.map((l) => seatStocks(l, W, H, { ...o, ...x }));
  let S = seat(),
    k = Math.min(...S.map((s) => s.sw)) / u;
  for (let i = 0; i < 4; i++) {
    k = Math.max(k, ...S.map((s) => s.need / u));
    S = seat({ step: k, most: k });
    if (S.every((s) => s.need <= s.sw + 0.01)) break;
  }
  return seat({ step: k, most: k, unit: Math.min(...S.map((s) => s.unit)) });
}
/** a figure written as zero belongs to neither side: it has no colour */
export const nought = (says) => !/[1-9]/.test(says);
/** the width of a name by its bar, as pages.css writes it */
let pen;
export const inkOf = (t) => {
  pen ||= document.createElement('canvas').getContext('2d');
  pen.font = "500 11px 'Instrument Sans', sans-serif";
  return pen.measureText(t).width - t.length * 0.11;
};
/** what each bar says on a page: its logo and its name on the other side of the line, its figure at its end. mark(base): the logo */
export const barMarks = ({ bars, y0, logo }, H, mark) =>
  bars
    .map((b) => {
      const at = `data-b="${esc(b.r.base)}" style="left:${b.x.toFixed(1)}px`,
        side = b.down ? 'dn' : 'up';
      return (
        `<span class="bl ${side}" ${at};${b.down ? `bottom:${H - y0 + 5}px` : `top:${y0 + 6}px`};width:${logo}px">${mark(b.r.base)}<b>${esc(b.r.base)}</b></span>` +
        `<span class="bf ${side}${nought(b.says) ? ' zero' : ''}" ${at};top:${(b.down ? b.y + 4 : b.y - 18).toFixed(1)}px">${b.says}</span>`
      );
    })
    .join('');
/** the bars as light in the cells of C, brightest at their end. w: their width in cells, ox: cells before the first one. on, of a bar: how lit it is, 0 to 1 */
export function lightBars(C, bars, { cell = CELL, w, y0, up, dn, ox = 0, grown = 1, hot = null }) {
  const zero = Math.round(y0 / cell);
  for (const b of bars) {
    const n = Math.max(1, Math.round((Math.abs(b.len) / cell) * grown)),
      rise = b.len >= 0,
      pal = rise ? up : dn,
      x0 = ox + Math.round(b.x / cell - w / 2),
      on = (!hot || hot === b.r.base ? 1 : 0.34) * (b.on ?? 1),
      fall = 4 + n * 0.55;
    for (let d = 0; d < n; d++) {
      const y = rise ? zero - 1 - d : zero + d;
      if (y < 0 || y >= C.h) continue;
      const l0 = 4.4 * (0.2 + 0.8 * Math.exp(-(n - 1 - d) / fall)) * on;
      for (let i = 0; i < w; i++) {
        const x = x0 + i;
        if (x < 0 || x >= C.w) continue;
        const l = l0 * (0.55 + 0.45 * flute((i + 0.5) / w, w)),
          q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
        if (q) C.px[y * C.w + x] = pal[Math.min(4, q)];
      }
    }
  }
}

/** o: { $, putIn, logo(base), inks() → { up, dn }, spark(line, w, h, change), open(base), lit(base): the row to light up in the table, dur(ms) } */
export function createStocks(o) {
  const { $, putIn } = o,
    box = $('#skAir'),
    cv = box.firstElementChild,
    st = { bars: [], hot: null, raf: 0, born: 0, y0: 0, h: 0, W: 0 },
    light = () => document.documentElement.dataset.theme === 'light';

  // ---------- the sentence ----------
  /** R: [{ base, name, cat, v, listed, px, last, oi, city }] · us: the clock of Wall Street · line(base): its perp since the close · study: how weekends went · shut: the hours between that close and the next open */
  function band(R, us, line, study, shut) {
    const own = R.filter((r) => r.listed),
      up = own.filter(rose).length,
      dn = own.filter(fell).length,
      get = (...b) => b.map((x) => R.find((r) => r.base === x)).find(Boolean),
      sp = get('SP500', 'SPY'),
      nq = get('NDX', 'QQQ'),
      open = us?.phase === 'Open',
      next = open ? us.next : us?.open || us?.next,
      big = own.filter((r) => r.oi >= 1e6),
      hi = big.reduce((a, r) => (!a || r.v > a.v ? r : a), null),
      lo = big.reduce((a, r) => (!a || r.v < a.v ? r : a), null);
    const side = !sp ? 0 : sp.v > 0.001 ? 1 : sp.v < -0.001 ? -1 : 0,
      most = own.length ? Math.max(up, dn) / own.length : 0,
      where = up >= dn ? 'above' : 'below';
    const h = !R.length
      ? 'Reading the shares…'
      : open
        ? side > 0
          ? 'Wall Street is up today.'
          : side < 0
            ? 'Wall Street is down today.'
            : 'Wall Street is flat today.'
        : side > 0
          ? 'Perps point to a higher open on Wall Street.'
          : side < 0
            ? 'Perps point to a lower open on Wall Street.'
            : 'Perps point to a flat open on Wall Street.';
    // the kind that went the furthest the way most did: what its typical stock did, over all of them and not only the bars drawn
    const far = kinds(own)
        .filter((g) => ALIKE[g.name] && g.rows.length > 2 && (up >= dn ? g.m > 0.002 : g.m < -0.002))
        .sort((a, b) => Math.abs(b.m) - Math.abs(a.m))[0],
      also = far
        ? ` ${ALIKE[far.name]} ${up >= dn ? 'rise' : 'fall'} most: the typical one is ${up >= dn ? 'up' : 'down'} ${pct(far.m, 1).replace(/^[+−-]/, '')}.`
        : '';
    const weeks = study?.weekends?.length ? new Set(study.weekends.map((w) => w.mon)).size : 0,
      right = study?.summary?.rightWay,
      p = !R.length
        ? ''
        : `${most > 0.55 ? `${Math.max(up, dn)} of ${own.length} stocks trade ${where} their last close` : 'As many stocks trade above their last close as below it'}.${most > 0.55 ? also : ''}${!open && shut > 40 && right != null && weeks > 1 ? ` Over the last ${weeks} weekends, perps had the direction of the next open right ${Math.round(right * 100)}% of the time by Sunday evening.` : ''}`;
    const move = (l, r) =>
      figure(
        l,
        r ? `<span class="${cls(r.v)}">${pct(r.v, 2)}</span>` : '--',
        r ? `${o.spark(line(r.base) || [], 56, 14, r.v)}${px(r.px)} on perps` : '',
        r ? `Its perp now against the last close, ${px(r.last)}` : '',
        '',
        r ? `data-b="${esc(r.base)}"` : '',
      );
    putIn(
      $('#skSum'),
      `<div class="sm-h"><h1>${h}</h1><p>${p}</p></div>` +
        figure(
          'Wall Street',
          us?.phase
            ? { Open: 'Open', 'Pre-market': 'Pre-market', 'After hours': 'After hours' }[us.phase] || 'Closed'
            : '--',
          next ? `${open ? 'closes' : 'opens'} in <i>${o.dur(next.at - Date.now())}</i>` : '',
          'The perps trade day and night; the shares only when Wall Street is open',
        ) +
        move('S&P 500', sp) +
        move('Nasdaq 100', nq) +
        figure(
          'Up most',
          hi?.v > 0 ? esc(hi.base) : '--',
          hi?.v > 0 ? `<i class="up">${two(hi.v)}</i> ${esc(hi.name)}` : hi ? 'none is up' : '',
          `Among the listed stocks with $1M or more open on perps`,
          '',
          hi?.v > 0 ? `data-b="${esc(hi.base)}"` : '',
        ) +
        figure(
          'Down most',
          lo?.v < 0 ? esc(lo.base) : '--',
          lo?.v < 0 ? `<i class="dn">${two(lo.v)}</i> ${esc(lo.name)}` : lo ? 'none is down' : '',
          `Among the listed stocks with $1M or more open on perps`,
          '',
          lo?.v < 0 ? `data-b="${esc(lo.base)}"` : '',
        ),
    );
  }

  // ---------- the bars ----------
  function place(R) {
    const W = box.clientWidth,
      H = box.clientHeight;
    if (!W || H < 90 || !R.length) return;
    // a phone has no room for the kinds: one list, from the best to the worst. Without its kind, a name before its IPO would pass for a share: it is left to the table
    const small = W < 700,
      L = small
        ? seatStocks([{ name: '', rows: R.filter((r) => r.listed) }], W, H, { step: 44, ink: inkOf })
        : seatStocks(kinds(R, W < 1240), W, H, { ink: inkOf });
    st.bars = L.bars;
    st.w = L.w;
    st.sw = L.sw;
    st.y0 = L.y0;
    st.W = W;
    st.h = H;
    putIn(
      $('#skMarks'),
      `<i class="sk-0" style="top:${L.y0}px"></i>` +
        L.heads.map((h) => `<b class="sk-k" style="left:${h.x.toFixed(1)}px">${h.name}</b>`).join('') +
        barMarks(L, H, o.logo),
    );
    $('#skAll').textContent =
      L.bars.length < L.of ? `${L.bars.length} stocks${small ? '' : ': the extremes and the largest'}` : '';
    wake();
  }
  function draw() {
    st.raf = 0;
    if (!st.bars.length || !box.clientWidth || st.h < CELL) return;
    const C = cells(cv, Math.ceil(st.W / CELL), Math.floor(st.h / CELL), CELL),
      ink = o.inks(),
      lit = light(),
      key = ink.up + ink.dn + lit;
    if (st.key !== key) {
      st.key = key;
      st.up = shades(rgb(ink.up), lit);
      st.dn = shades(rgb(ink.dn), lit);
    }
    const k = still() || st.born < 0 ? 1 : Math.min(1, (performance.now() - (st.born ||= performance.now())) / 700);
    lightBars(C, st.bars, { w: st.w, y0: st.y0, up: st.up, dn: st.dn, grown: 1 - (1 - k) ** 3, hot: st.hot });
    C.show();
    if (k < 1) wake();
    else st.born = -1;
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  function said() {
    const b = st.hot && st.bars.find((x) => x.r.base === st.hot)?.r,
      own = st.R?.filter((r) => r.listed) || [];
    putIn(
      $('#skSay'),
      b
        ? `<b>${esc(b.name || b.base)}</b> ${px(b.px)} on perps, <b class="${cls(b.v)}">${pct(b.v, 2)}</b> ${b.listed ? `against ${px(b.last)} at the close${b.city ? ` in ${b.city}` : ''}` : 'since the last close, no share listed yet'}`
        : own.length
          ? `<b class="up">${own.filter(rose).length} up</b>, <b class="dn">${own.filter(fell).length} down</b>`
          : '',
    );
    for (const el of $('#skMarks').querySelectorAll('.bl, .bf'))
      el.classList.toggle('off', !!st.hot && el.dataset.b !== st.hot);
  }
  function heat(b, quiet) {
    if (b === st.hot) return;
    st.hot = b;
    said();
    wake();
    if (!quiet) o.lit(b);
  }
  const at = (e) => {
    const b = box.getBoundingClientRect(),
      x = e.clientX - b.left;
    return st.bars.reduce((a, q) => (Math.abs(q.x - x) <= st.sw / 2 ? q : a), null)?.r.base || null;
  };
  box.parentElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') heat(at(e));
  });
  box.parentElement.addEventListener('pointerleave', () => heat(null));
  box.parentElement.addEventListener('click', (e) => {
    const b = at(e);
    if (!b) return;
    if (matchMedia('(hover: none)').matches && st.hot !== b) return heat(b);
    o.open(b);
  });
  $('#skSum').addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]');
    if (b) o.open(b.dataset.b);
  });
  new ResizeObserver(() => {
    if (st.R) place(st.R);
  }).observe(box);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  /** the whole head of the page. x: { rows, us, line, study, shut } */
  function paint(x) {
    st.R = x.rows;
    band(x.rows, x.us, x.line, x.study, x.shut);
    place(x.rows);
    said();
  }
  /** for the share image: the stocks of the page and its sentence */
  const told = () => ({
    rows: st.R || [],
    title: $('#skSum h1')?.textContent.replace(/\.$/, '') || '',
    text: ($('#skSum p')?.textContent || '').split(/\. |\.$/)[0],
  });
  return { paint, told, heat: (b) => heat(b, true) };
}
