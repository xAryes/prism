// The Map: every asset as a tile, larger with more money in it, and light for what moves. A tile stays dark while nothing happens and fills from the bottom with
// green or red as its move grows, so the eye goes where something happens. Tiles too small to be read are put together. app.js brings the assets.
import { esc, usd, px, pct, cls, apr } from './format.js';
import { figure, sides, times } from './insight.js';
import { BAYER, cells, rgb, shades } from './light.js';

const CELL = 3,
  HEAD = 24,
  GAP = 1,
  SHORT = {
    'Indices & ETFs': 'Indices',
    'Exchange coins': 'Exchanges',
    'Before the IPO': 'Pre-IPO',
    'Gaming & NFT': 'Gaming',
    'Layer 1 & 2': 'L1 & L2',
    Semiconductors: 'Chips',
    Infrastructure: 'Infra',
  };
/** a full light: the size of a move (of a rate, of an amount) from which a tile is entirely lit */
export const CAP = { ch5: 0.005, ch1h: 0.02, ch24: 0.08, usual: 2, rate1h: 0.5 / 8760, net: 1e7 }; // funding: nine assets in ten pay less than 35% a year
/** how lit a tile is, 0 to 1. Amounts go from a thousand dollars to ten million: ten times more is one step brighter */
export const strong = (v, k) =>
  v == null
    ? 0
    : k === 'net'
      ? Math.max(0, Math.min(1, (Math.log10(Math.abs(v) || 1) - 3) / (Math.log10(CAP.net) - 3)))
      : Math.min(1, Math.abs(v) / CAP[k]) ** 0.72;
export const valueOf = (r, k) => (k === 'net' ? (r.f5?.net ?? null) : (r[k] ?? null));
export const saying = (v, k) =>
  v == null
    ? '--'
    : k === 'rate1h'
      ? `${apr(v)} a year`
      : k === 'net'
        ? usd(v, { sign: true })
        : k === 'usual'
          ? `${v < 0 ? '−' : '+'}${times(Math.abs(v))}`
          : pct(v);
/** the same without its unit, for a tile */
export const brief = (v, k) => (k === 'rate1h' && v != null ? apr(v) : saying(v, k));
/** tiles of a rectangle: [{ v, … }] largest first → [{ item, x, y, w, h }] */
export function squarify(items, x, y, w, h) {
  const out = [],
    total = items.reduce((a, b) => a + b.v, 0);
  if (!total || w <= 0 || h <= 0) return out;
  let rest = items.slice(),
    X = x,
    Y = y,
    W = w,
    H = h,
    sum = total;
  while (rest.length) {
    const short = Math.min(W, H),
      k = (W * H) / sum;
    let row = [],
      got = 0,
      best = Infinity;
    for (const it of rest) {
      const s = got + it.v,
        side = (s * k) / short,
        worst = Math.max(
          ...[...row, it].map((r) => {
            const l = (r.v * k) / side;
            return Math.max(side / l, l / side);
          }),
        );
      if (row.length && worst > best) break;
      row.push(it);
      got = s;
      best = worst;
    }
    const side = (got * k) / short;
    let off = 0;
    for (const it of row) {
      const l = (it.v * k) / side;
      out.push(W >= H ? { item: it, x: X, y: Y + off, w: side, h: l } : { item: it, x: X + off, y: Y, w: l, h: side });
      off += l;
    }
    if (W >= H) {
      X += side;
      W -= side;
    } else {
      Y += side;
      H -= side;
    }
    rest = rest.slice(row.length);
    sum -= got;
  }
  return out;
}

// ---------- what it says ----------
const WHEN = { ch5: 'the last five minutes', ch1h: 'the last hour', ch24: 'the last 24 hours' };
/** What each group did. Of a price: what its assets are worth now against before the move, as an index counts it. Weighted by the money of now, a coin that
 *  doubles would count twice. Of a rate, the average weighted by the money; of amounts, the sum */
const moves = (gl, k) =>
  gl
    .map((g) => {
      const l = g.rs.map((r) => [valueOf(r, k), r.v, r]).filter((x) => x[0] != null),
        s = l.reduce((a, x) => a + x[1], 0);
      return {
        g: g.g,
        n: l.length,
        s,
        v: !s
          ? null
          : k === 'net'
            ? l.reduce((a, x) => a + x[0], 0)
            : WHEN[k]
              ? s / l.reduce((a, x) => a + x[1] / Math.max(0.01, 1 + x[0]), 0) - 1
              : l.reduce((a, x) => a + x[0] * x[1], 0) / s,
        l,
      };
    })
    .filter((g) => g.v != null);
/** the map in a sentence, and what it rests on: { title, text, V, up, dn, hi, lo, p, far, one, best, last, main, money } */
export function readMap(gl, shown, tot, k, size) {
  const V = shown.map((r) => ({ r, v: valueOf(r, k) })).filter((x) => x.v != null),
    sum = V.reduce((s, x) => s + x.r.v, 0) || 1,
    up = V.filter((x) => x.v > 0),
    dn = V.filter((x) => x.v < 0),
    hi = up.reduce((s, x) => s + x.r.v, 0),
    lo = dn.reduce((s, x) => s + x.r.v, 0),
    p = Math.round((hi / sum) * 100),
    money = size === 'oi' ? 'open interest' : 'volume';
  // a group is named only when it counts: three assets and one percent of the money at least; with less than two of them, the assets speak for themselves
  let G = moves(gl, k).filter((g) => g.n > 2 && g.s >= sum / 100);
  const one = G.length < 2;
  if (one) G = V.filter((x) => x.r.v >= sum / 100).map((x) => ({ g: x.r.base, n: 1, v: x.v, s: x.r.v }));
  G.sort((a, b) => b.v - a.v);
  const best = G[0],
    last = G.at(-1),
    lead = (g, s) =>
      g?.l?.reduce((a, x) => (x[1] < sum / 5000 ? a : !a || (x[0] - a[0]) * s > 0 ? x : a), null)?.[2].base, // the most of its group, with a tile of its own or among those put together
    main = V.filter((x) => x.r.v >= tot / 2500).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0],
    far = V.filter((x) => Math.abs(x.v) >= 1).length,
    b = best?.g,
    z = last?.g,
    all = (n) => (n ? 'Nearly everything' : 'Everything');
  let title = 'Reading the market…',
    text = '';
  if (V.length && best) {
    if (k === 'rate1h') {
      title = `Longs pay on ${p}% of the ${money}.`;
      text = `The most on ${b}${last.v < 0 ? `. Shorts pay on ${z}.` : `, the least on ${z}.`} A tile is orange where longs pay, blue where shorts do.`;
    } else if (k === 'net') {
      title =
        best.v > 0 && last.v < 0
          ? `Takers buy ${b} and sell ${z}.`
          : best.v > 0
            ? 'Takers buy everywhere.'
            : 'Takers sell everywhere.';
      text = 'Bought minus sold over the last five minutes, on the DEXs that publish their trades.';
    } else if (k === 'usual') {
      const f = far / V.length;
      title = `${f < 0.12 ? 'A very calm day' : f < 0.32 ? 'A calm day' : f < 0.58 ? 'A usual day' : 'A wild day'}: ${far} of ${V.length} assets moved more than they usually do.`;
      text = 'Each move of the last 24 hours, against how far that asset goes on a middle day of its last month.';
    } else {
      title =
        best.v > 0 && last.v < 0
          ? `${b} ahead, ${z} behind.`
          : best.v > 0
            ? `${all(dn.length)} rises, ${b} the most.`
            : `${all(up.length)} falls, ${z} the most.`;
      text = `In ${WHEN[k]}, ${up.length} assets rose and ${dn.length} fell. Those that rose hold ${p}% of the ${money}.`;
    }
  }
  return { title, text, V, up, dn, hi, lo, p, far, one, best, last, main, money, lead };
}

// ---------- where the tiles go, and their light: the page and the share image draw the same ----------
/** all the tiles of a box, the smallest put together until each can be read. exact: areas in proportion, the one of those put together included */
function fit(rs, x, y, w, h, [mw, mh], exact) {
  // a count needs less room than a name
  const small = (t) => t.w < mw || t.h < mh,
    tight = (t) => t.w < mw * 0.7 || t.h < mh * 0.7,
    lay = (k) => {
      const rest = rs.slice(k),
        a = rest.reduce((s, r) => s + r.a, 0),
        L = rs.slice(0, k).map((r) => ({ v: r.a, r }));
      if (rest.length) L.push({ v: exact ? a : Math.min(a, rs[k - 1].a), rest });
      return squarify(L, x, y, w, h);
    };
  // as many names as have room, then one or two fewer if that lets the count of the others be read
  let T = null,
    most = 0;
  for (let k = rs.length; k > 0 && (!most || k > most - 3); k -= k > 24 ? 3 : 1) {
    const L = lay(k);
    if (L.some((t) => t.item.r && small(t))) continue;
    most ||= k;
    const read = !L.some((t) => t.item.rest && tight(t));
    if (read || !T) T = L;
    if (read) break;
  }
  // not one name has room: the box says how many it holds
  if (!T) return [{ item: { rest: rs, whole: true }, x, y, w, h }];
  // one asset left over is no group: it keeps its name, however narrow
  return T.map((t) => (t.item.rest?.length === 1 ? { ...t, item: { r: t.item.rest[0] } } : t)).filter(
    (t) => t.w > 14 && t.h > 14,
  );
}
/** a kind needs room for its name and a tile: those with less than that share of the map stand together, last */
function together(gl, least) {
  const all = gl.reduce((s, g) => s + g.v, 0),
    few = gl.filter((g) => g.v / all < least),
    left = gl.filter((g) => !few.includes(g)).sort((a, b) => b.v - a.v),
    sum = (f) => few.reduce((s, g) => s + f(g), 0);
  if (!few.length || !left.length) return gl;
  // alone or too small even together, they take the smallest of the others with them
  while (left.length > 1 && (few.length < 2 || sum((g) => g.v) / all < least)) few.push(left.pop());
  const rs = few.flatMap((g) => g.rs).sort((a, b) => b.a - a.a);
  return [...left, { g: 'The rest', rs, real: sum((g) => g.real), v: sum((g) => g.v), exact: gl[0].exact }];
}
/** { heads: [{ g, name, x, y, w, went, real }], T: [{ x, y, w, h, g, r | rest, big, two }] }; u: how large it is drawn, 1 on the page */
export function tiles(gl, W, H, k, u = 1) {
  gl = together(gl, (5200 * u * u) / (W * H));
  const heads = [],
    T = [],
    went = new Map(moves(gl, k).map((g) => [g.g, g.v]));
  for (const G of squarify(
    gl.map((g) => ({ v: g.v, g })),
    0,
    0,
    W,
    H,
  )) {
    const g = G.item.g,
      head = G.h > 52 * u && G.w > 66 * u ? HEAD * u : 0;
    if (head)
      heads.push({
        g: g.g,
        name: G.w < (g.g.length * 7.2 + 14) * u ? SHORT[g.g] || g.g : g.g,
        x: G.x,
        y: G.y,
        w: G.w,
        went: went.get(g.g) ?? null,
        real: g.real,
      });
    for (const t of fit(g.rs, G.x, G.y + head, G.w, G.h - head, [38 * u, 27 * u], g.exact))
      T.push({
        x: t.x,
        y: t.y,
        w: t.w,
        h: t.h,
        g: g.g,
        r: t.item.r,
        rest: t.item.rest,
        whole: t.item.whole,
        big: t.w > 128 * u && t.h > 74 * u,
        two: t.w > 50 * u && t.h > 35 * u,
      });
  }
  return { heads, T };
}
/** the light of one tile, in cells. The same move gives the same light whatever the size of its tile: a little stronger toward the foot, where fewer words stand */
export function glow(C, t, k, ink, floor) {
  const x0 = Math.round(t.x / CELL),
    y0 = Math.round(t.y / CELL),
    x1 = Math.min(C.w, Math.round((t.x + t.w) / CELL) - GAP),
    y1 = Math.min(C.h, Math.round((t.y + t.h) / CELL) - GAP),
    h = y1 - y0,
    w = x1 - x0,
    v = t.r ? valueOf(t.r, k) : null,
    u = strong(v, k),
    pal = (k === 'rate1h' ? -v : v) >= 0 ? ink.up : ink.dn;
  for (let y = 0; y < h; y++) {
    const l = 4.3 * u * (0.42 + 0.14 * ((y + 1) / h) ** 1.3);
    for (let x = 0; x < w; x++) {
      const q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
      C.px[(y0 + y) * C.w + x0 + x] = q ? pal[Math.min(4, q)] : floor;
    }
  }
}

/** o: { $, putIn, logo(row), icons, name(dex), inks(k) → { up, dn }, open(row), more(group), usual(base) } */
export function createMap(o) {
  const { $, putIn } = o,
    host = $('#map'),
    cv = host.firstElementChild,
    layer = host.lastElementChild,
    st = { T: [], key: '', at: 0, hot: null, raf: 0, ink: '', p: {} },
    light = () => document.documentElement.dataset.theme === 'light';
  const wide = new Map(),
    pen = document.createElement('canvas').getContext('2d');
  /** the width of a name in one-pixel letters, measured once (letters are set 3.5% tighter in the tiles) */
  const long = (s) => {
    let w = wide.get(s);
    if (!w) {
      pen.font = '600 100px "Instrument Sans", sans-serif';
      w = pen.measureText(s).width / 100 - s.length * 0.035;
      if (document.fonts?.check?.('600 100px "Instrument Sans"') !== false) wide.set(s, w);
    }
    return w;
  };
  const pad = (w) => (w > 74 ? 7 : 5),
    fontOf = (r, w, h) =>
      Math.max(10, Math.min(23, (w - 2 * pad(w) - 3) / (long(r.base) + (w > 128 && h > 74 ? 1.2 : 0)), h / 3.4));
  /** The size of a name in its tile. One that does not fit at ten pixels goes nearer the edges, a little smaller, then a little narrower: never cut. [pixels, how narrow, class] */
  const nameOf = (t) => {
    const n = long(t.r.base),
      room = t.w - 7;
    if (10 * n <= t.w - 2 * pad(t.w) - 3) return [fontOf(t.r, t.w, t.h), 1, ''];
    const f = Math.max(9, Math.min(10, room / n));
    return [f, Math.max(0.7, Math.min(1, room / (f * n))), ' tt'];
  };

  /** the name of a group above its tiles: [its width, the size of its letters], a little smaller when its place is narrow, never cut */
  const headOf = (g) => {
    const n = long(g.name) + g.name.length * 0.015,
      f = Math.max(10, Math.min(13, (g.w - 11) / n));
    return [n * f, f];
  };

  // ---------- the sentence and five figures ----------
  function band(gl, shown, tot, k, size, all) {
    const R = readMap(gl, shown, tot, k, size),
      { V, main, one, money } = R,
      area = gl[0]?.exact ? 'a tile’s area is its share of it' : 'small tiles are drawn larger than their share',
      part = all > tot * 1.0005 ? tot / all : 0, // one kind of asset is chosen: its share of everything
      c = (v) => (k === 'rate1h' ? '' : cls(v)),
      pay = k === 'rate1h',
      net = k === 'net',
      open = size === 'oi' ? 'open' : 'traded',
      lead = (g, s) => {
        const b = R.lead(g, s);
        return b ? `${esc(b)} the ${s > 0 || g.v < 0 ? 'most' : 'least'}` : '';
      };
    const group = (l, g, s) =>
      figure(
        l,
        g ? esc((innerWidth <= 760 && SHORT[g.g]) || g.g) : '--',
        !g
          ? ''
          : one
            ? `<i class="${c(g.v)}">${saying(g.v, k)}</i> ${usd(g.s)} ${open}`
            : `<i class="${c(g.v)}">${saying(g.v, k)}</i> ${lead(g, s)}`,
        !g || one ? '' : `${g.g}: its ${g.n} assets, weighted by their ${money}`,
        '',
        !g ? '' : one ? `data-b="${esc(g.g)}"` : `data-g="${esc(g.g)}"`,
      );
    putIn(
      $('#mpSum'),
      `<div class="sm-h"><h1>${esc(R.title)}</h1><p>${esc(R.text)}</p></div>` +
        figure(
          size === 'oi' ? 'Open interest' : 'Volume, 24h',
          tot ? usd(tot) : '--',
          !shown.length ? '&nbsp;' : part ? `${pct(part, part < 0.01 ? 1 : 0).replace('+', '')} of all ${money}` : area,
          `${shown.length} assets${part ? `, ${area}` : ''}`,
        ) +
        (k === 'usual'
          ? figure(
              'Beyond usual',
              V.length ? `${R.far}<small>of ${V.length}</small>` : '--',
              'further than a middle day',
            )
          : figure(
              pay ? 'Longs pay' : net ? 'Bought' : 'Rising',
              V.length ? `${R.up.length}<small>of ${V.length}</small>` : '--',
              V.length
                ? `<span class="mp-s${pay ? ' pay' : ''}">${sides(R.hi, R.lo)}</span>${R.p}% of the ${money}`
                : '&nbsp;',
            )) +
        group(pay ? 'Longs pay most' : net ? 'Most bought' : 'Ahead', R.best, 1) +
        group(
          pay ? (R.last?.v < 0 ? 'Shorts pay most' : 'Longs pay least') : net ? 'Most sold' : 'Behind',
          R.last,
          -1,
        ) +
        figure(
          pay ? 'Highest rate' : net ? 'Largest push' : k === 'usual' ? 'Furthest from usual' : 'Largest move',
          main ? esc(main.r.base) : '--',
          main ? `<i class="${c(main.v)}">${saying(main.v, k)}</i> ${usd(main.r.v)} ${open}` : '',
          '',
          '',
          main ? `data-b="${esc(main.r.base)}"` : '',
        ),
    );
  }

  // ---------- the tiles ----------
  function lay(gl, W, H, k) {
    const { heads, T } = tiles(gl, W, H, k),
      at = (t) => `left:${t.x.toFixed(1)}px;top:${t.y.toFixed(1)}px;width:${t.w.toFixed(1)}px`;
    layer.innerHTML =
      heads
        .map(
          (g) =>
            `<div class="mp-g" data-g="${esc(g.g)}" style="${at(g)}"><b style="font-size:${headOf(g)[1].toFixed(1)}px">${esc(g.name)}</b><i></i><span></span></div>`,
        )
        .join('') +
      T.map((t) => {
        const box = `${at(t)};height:${t.h.toFixed(1)}px`,
          r = t.r;
        if (!r)
          return `<button type="button" class="mp-t more${t.w < 64 ? ' nr' : ''}" data-more="${esc(t.g)}" style="${box}" aria-label="${t.rest.length} more">${t.w < 32 ? `+${t.rest.length}` : `${t.rest.length} ${t.whole ? 'assets' : 'more'}`}${t.two && t.w > 64 ? `<small>${usd(t.rest.reduce((s, x) => s + x.v, 0))}</small>` : ''}</button>`;
        const [f, by, tt] = nameOf(t);
        return `<button type="button" class="mp-t${t.w > 74 ? '' : ' nr'}${tt}" data-k="${esc(r.k)}" style="${box}"><span class="n" style="font-size:${f.toFixed(1)}px${by < 1 ? `;transform:scaleX(${by.toFixed(3)})` : ''}">${t.big ? o.logo(r) : ''}<b>${esc(r.base)}</b></span>${t.two ? `<span class="v" style="font-size:${t.big ? 14 : t.w > 62 ? 12.5 : 11}px"></span>` : ''}${t.big ? '<span class="m"></span>' : ''}</button>`;
      }).join('');
    const E = [...layer.querySelectorAll('.mp-t')];
    T.forEach((t, i) => {
      t.k = t.r?.k;
      t.v = E[i].querySelector('.v');
      t.m = E[i].querySelector('.m');
    });
    st.T = T;
    st.heads = heads;
  }
  function draw() {
    st.raf = 0;
    const W = host.clientWidth,
      H = host.clientHeight,
      k = st.p.color;
    if (!W || !st.T.length) return;
    const C = cells(cv, Math.ceil(W / CELL), Math.ceil(H / CELL), CELL),
      ink = o.inks(k),
      lit = light(),
      key = ink.up + ink.dn + lit;
    if (st.ink !== key) {
      st.ink = key;
      st.up = shades(rgb(ink.up), lit);
      st.dn = shades(rgb(ink.dn), lit);
    }
    const base = lit ? 0xffe9ebeb : 0xff131110,
      over = lit ? 0xffdadddd : 0xff231f1e;
    for (const t of st.T) glow(C, t, k, st, st.hot && st.hot === t.k ? over : base);
    C.show();
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  function said() {
    const k = st.p.color,
      t = st.hot && st.T.find((x) => x.r?.k === st.hot),
      r = t?.r,
      el = $('#mapSay');
    if (!r) {
      if (st.legend !== `${k}|${st.ink}`) {
        putIn(el, legend(k));
        st.legend = `${k}|${st.ink}`;
      }
      return;
    }
    st.legend = '';
    const v = valueOf(r, k),
      vs = r.venues || [],
      u = o.usual(r.base);
    putIn(
      el,
      `<b>${esc(r.name && r.name !== r.base ? r.name : r.base)}</b> ${px(r.mid)} <b class="${k === 'rate1h' ? '' : cls(v)}">${saying(v, k)}</b>${k === 'usual' ? ` its usual day, ${pct(r.ch24)} in 24 hours` : k === 'ch24' && u ? `, usually ${pct(u).replace('+', '')} a day` : ''}, ${usd(r.v)} on ${vs.length > 1 ? `${vs.length} DEXs` : esc(o.name(r.venue))}`,
    );
  }
  /** the two ends of the scale: whatever goes further looks the same, and the scale says so */
  const legend = (k) => {
    const c = CAP[k],
      e = k === 'usual' ? times(c) : `${+(c * 100).toFixed(1)}%`,
      [lo, hi] =
        k === 'rate1h'
          ? ['longs pay', `shorts pay, full at ${Math.round(c * 876_000)}% a year`]
          : k === 'net'
            ? [`$${c / 1e6}M sold`, `$${c / 1e6}M bought, log scale`]
            : [`−${e}<span> or more</span>`, `+${e}<span> or more</span>`];
    return `<span class="mp-lg${k === 'rate1h' ? ' pay' : ''}"><u>${lo}</u><i class="dn"></i><i class="z"></i><i class="up"></i><u>${hi}</u></span>`;
  };
  const hot = (e) => {
    const b = e.target.closest?.('.mp-t'),
      k = b?.dataset.k || null;
    if (k === st.hot) return;
    st.hot = k;
    said();
    wake();
  };
  layer.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'touch') hot(e);
  });
  layer.addEventListener('pointerleave', () => {
    st.hot = null;
    said();
    wake();
  });
  const go = (e) => {
    const t = e.target.closest('[data-k]'),
      g = e.target.closest('[data-more], [data-g]'),
      b = e.target.closest('[data-b]');
    if (t) o.open(t.dataset.k);
    else if (b) o.asset(b.dataset.b);
    else if (g) o.more(g.dataset.more || g.dataset.g);
  };
  layer.addEventListener('click', go);
  $('#mpSum').addEventListener('click', go);
  new MutationObserver(() => {
    st.legend = '';
    said();
    wake();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  /** p: how it is shown { color, size, group, scale, grp } · m: { gl, shown, tot } of mapGroups · kinds: the same by kind of asset, for the sentence */
  return function paint(m, p, kinds = m) {
    const W = host.clientWidth,
      H = host.clientHeight;
    if (!W || !H) return;
    st.p = { ...p };
    // the places are settled every quarter of a minute, so tiles do not tremble; in between only words and light change
    const key = [W, H, p.size, p.group, p.scale, p.grp, m.shown.length, m.scope].join('|');
    if (st.key !== key || Date.now() - st.at > 15_000) {
      st.key = key;
      st.at = Date.now();
      lay(m.gl, W, H, p.color);
    }
    band(kinds.gl, kinds.shown, kinds.tot, p.color, p.size, kinds.all);
    const now = new Map(m.shown.map((r) => [r.k, r]));
    for (const t of st.T) {
      if (!t.r) continue;
      const r = (t.r = now.get(t.k) || t.r),
        say = brief(valueOf(r, p.color), p.color);
      if (t.v && t.v.textContent !== say) t.v.textContent = say;
      if (t.m) {
        const s =
          t.w > 168 ? `${px(r.mid)}, ${usd(r.v)}${t.w > 214 ? (p.size === 'oi' ? ' open' : ' traded') : ''}` : usd(r.v);
        if (t.m.textContent !== s) t.m.textContent = s;
      }
    }
    const real = new Map(m.gl.map((g) => [g.g, g.real])),
      went = new Map(moves(m.gl, p.color).map((g) => [g.g, g.v])),
      say = (el, s) => {
        if (el && el.textContent !== s) el.textContent = s;
      };
    // beside the name of a group, its change then its money: each is there whole or not at all
    layer.querySelectorAll('.mp-g').forEach((el, n) => {
      const head = st.heads[n],
        [, i, s] = el.children,
        v = went.get(head.g);
      let left = head.w - 12 - headOf(head)[0];
      const whole = (t) => ((left -= 9 + t.length * 7.13) >= 0 ? t : '');
      say(i, v == null ? '' : whole(brief(v, p.color)));
      say(s, whole(usd(real.get(head.g) ?? head.real)));
      i.className = v == null || p.color === 'rate1h' ? '' : cls(v);
    });
    said();
    wake();
  };
}
