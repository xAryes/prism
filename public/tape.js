// The Tape page: who pushes. The last hour, minute by minute, as light: what was bought above the line, what was sold below it. The largest minute has its figure
// and the largest orders stand where they happened. Under it the live list (app.js), then what the large orders buy and sell, and where.
import { esc, usd, cls, hm, hms } from './format.js';
import { figure, sides } from './insight.js';
import { BAYER, cells, flute, rgb, shades } from './light.js';

const CELL = 3,
  LANE = 24,
  net = (x) => x.b - x.s,
  all = (x) => x.b + x.s,
  plus = (v) => usd(v, { sign: true });

/** the scale of these minutes in H, one for both sides and no bar cut. lane: what the largest orders take above and below, air: the words of the largest minute.
 * → cap: what the longest bar stands for, per: its length, top: the largest minute, y0: where the line is */
export function scaleTape(F, H, { lane = [LANE, LANE], air = 19, cell = CELL } = {}) {
  let top = null;
  F.forEach((d, i) => {
    for (const [v, up] of [
      [d.b, true],
      [d.s, false],
    ])
      if (v > (top?.v ?? 0)) top = { i, v, up };
  });
  const cap = Math.max(1, top?.v ?? 0),
    far = (k) => Math.max(0.12, ...F.map((d) => (d[k] || 0) / cap)),
    up = far('b'),
    a = lane[0] + (top?.up ? air : 4),
    z = lane[1] + (top && !top.up ? air : 4),
    per = (H - a - z) / (up + far('s'));
  return { cap, per, top, y0: Math.round((a + up * per) / cell) * cell };
}
/** the largest orders of these minutes, the biggest first, each in its lane, bought or sold, if there is room there */
export function lanes(T, F, W, wide, most) {
  const n = F.length,
    step = W / n,
    put = [[], []],
    out = [];
  for (const t of T) {
    const k = (t.t / 1000 - F[0].t) / 60;
    if (k < 0 || k >= n) continue;
    const x = Math.min(W - wide / 2, Math.max(wide / 2, (k | 0) * step + step / 2)),
      L = put[t.side === 'buy' ? 0 : 1];
    if (L.some((q) => Math.abs(q - x) < wide + 4)) continue;
    L.push(x);
    out.push({ t, x });
    if (out.length >= most) break;
  }
  return out;
}
/** the minutes as light in the cells of C: bought above the line, sold below it. cap: what the longest bar stands for, room: its length, zero, room, ox: in cells. on, of a minute: how lit it is, 0 to 1 */
export function lightHour(C, F, { cell = CELL, step, zero, room, cap, up, dn, none, ox = 0, hot = null }) {
  const w = Math.max(1, Math.round(step / cell) - (step >= 3 * cell ? 1 : 0)),
    dot = (x, y, l, pal) => {
      if (x < 0 || y < 0 || x >= C.w || y >= C.h) return;
      const q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
      if (q) C.px[y * C.w + x] = pal[Math.min(4, q)];
    };
  F.forEach((d, i) => {
    const x0 = ox + Math.round((i * step) / cell),
      on = (hot == null || hot === i ? 1 : 0.4) * (d.on ?? 1);
    if (!d.covered) {
      for (let x = x0; x < x0 + w; x++) for (let y = 0; y < 3; y++) dot(x, zero - 1 + y, 0.5, none);
      return;
    }
    for (const [v, rise] of [
      [d.b, 1],
      [d.s, 0],
    ]) {
      if (!v) continue;
      const n = Math.max(1, Math.round(Math.min(1, v / cap) * room)),
        pal = rise ? up : dn;
      for (let k = 0; k < n; k++) {
        const l = 3.9 * (0.42 + 0.58 * ((k + 1) / n)) * on;
        for (let x = 0; x < w; x++)
          dot(x0 + x, rise ? zero - 1 - k : zero + k, l * (0.6 + 0.4 * flute((x + 0.5) / w, w)), pal);
      }
    }
  });
}

/** o: { $, putIn, logo(base), icon(dex), name(dex), inks() → { up, dn }, open(key), asset(base), wallet(address), who(order) → [its account, what it did], as html } */
export function createTape(o) {
  const { $, putIn } = o,
    box = $('#tpAir'),
    cv = box.firstElementChild,
    st = { F: [], T: [], hot: null, raf: 0, key: '' },
    light = () => document.documentElement.dataset.theme === 'light';

  // ---------- the sentence. x: { ok, from, by: [{ venue, base, b, s, n }], top, liq: { l, s } } ----------
  const group = (by, key) => {
    const m = new Map();
    for (const x of by) {
      const q = m.get(x[key]) || { k: x[key], b: 0, s: 0, n: 0 };
      q.b += x.b;
      q.s += x.s;
      q.n += x.n;
      m.set(x[key], q);
    }
    return [...m.values()];
  };
  function band(x, A) {
    const t = x.by.reduce((q, r) => ({ b: q.b + r.b, s: q.s + r.s, n: q.n + r.n }), { b: 0, s: 0, n: 0 }),
      sum = all(t),
      p = sum ? t.b / sum : 0.5,
      up = A.reduce((a, r) => (net(r) > (a ? net(a) : 0) ? r : a), null),
      dn = A.reduce((a, r) => (net(r) < (a ? net(a) : 0) ? r : a), null),
      mins = Math.round((Date.now() - x.from) / 60_000),
      span = mins > 57 ? 'the last hour' : mins > 1 ? `the last ${mins} minutes` : 'the last minute',
      L = x.liq,
      liq = L.l + L.s,
      // the picture counts every trade: how much of it these orders are, when both cover the same minutes
      whole = st.F.reduce((q, d) => q + (d.covered ? all(d) : 0), 0),
      part = Math.abs(st.F.filter((d) => d.covered).length - mins) < 4 ? sum / whole : 0;
    const h = !x.ok
      ? 'Listening to the large orders…'
      : !sum
        ? 'No large order so far.'
        : p >= 0.53
          ? 'Large orders are buying.'
          : p <= 0.47
            ? 'Large orders are selling.'
            : 'Large orders go both ways.';
    const at = (r) => (r ? `data-b="${esc(r.k)}"` : '');
    putIn(
      $('#tpSum'),
      `<div class="sm-h"><h1>${h}</h1><p>${sum ? `${usd(t.b)} bought and ${usd(t.s)} sold in ${span}, by ${t.n.toLocaleString('en-US')} orders of $10K or more.${part > 0 && part < 1 ? ` That is ${Math.round(part * 100)}% of all trading.` : ''}` : ''}</p></div>` +
        figure(
          'Large orders',
          sum ? usd(sum) : '--',
          sum ? `${sides(t.b, t.s)}${Math.round(p * 100)}% buys` : '',
          'Orders of $10K or more. The trades of one instant are added up: one order often fills in twenty',
        ) +
        figure(
          'Net',
          sum ? plus(t.b - t.s) : '--',
          sum ? (t.b >= t.s ? 'more bought than sold' : 'more sold than bought') : '',
          'Bought minus sold',
          sum ? cls(t.b - t.s) : '',
        ) +
        figure(
          'Bought most, net',
          up ? esc(up.k) : '--',
          up ? `<i class="up">${plus(net(up))}</i> of ${usd(all(up))} traded` : '',
          'Bought minus sold by the large orders, out of all they traded there',
          '',
          at(up),
        ) +
        figure(
          'Sold most, net',
          dn ? esc(dn.k) : '--',
          dn ? `<i class="dn">${plus(net(dn))}</i> of ${usd(all(dn))} traded` : '',
          'Bought minus sold by the large orders, out of all they traded there',
          '',
          at(dn),
        ) +
        figure(
          `Liquidated, ${x.ok && mins <= 57 ? `${Math.max(1, mins)} min` : '1h'}`,
          liq ? usd(liq) : x.ok ? 'None' : '--',
          liq
            ? `${sides(L.l, L.s)}${Math.round((Math.max(L.l, L.s) / liq) * 100)}% ${L.l >= L.s ? 'longs' : 'shorts'}`
            : x.ok
              ? 'on the DEXs that say so'
              : '',
          liq ? `Longs ${usd(L.l)}, shorts ${usd(L.s)}, on the DEXs that publish them` : '',
        ),
    );
  }

  // ---------- what they buy and sell, where, the largest ----------
  const bar = (v, m) =>
    `<span class="tp-d ${v >= 0 ? 'p' : 'n'}"><i style="width:${((Math.abs(v) / m) * 50).toFixed(1)}%"></i></span>`;
  function lists(x, A) {
    const top = [...A].sort((a, b) => Math.abs(net(b)) - Math.abs(net(a))).slice(0, 9),
      m = Math.max(1, ...top.map((r) => Math.abs(net(r)))),
      V = group(x.by, 'venue').sort((a, b) => all(b) - all(a)),
      sum = V.reduce((s, r) => s + all(r), 0) || 1,
      vm = Math.max(1, ...V.map(all));
    putIn(
      $('#assetFlow'),
      `<div class="tp-h"><b>What they buy and sell</b><span>net</span><span>traded</span></div>` +
        (top
          .map(
            (r) =>
              `<button type="button" class="tp-r1" data-b="${esc(r.k)}"><span class="nm">${o.logo(r.k)}<b>${esc(r.k)}</b></span>${bar(net(r), m)}<em class="${cls(net(r))}">${plus(net(r))}</em><em class="sub">${usd(all(r))}</em></button>`,
          )
          .join('') || `<p>${x.ok ? 'No large order yet.' : 'Listening…'}</p>`),
    );
    putIn(
      $('#venueFlow'),
      `<div class="tp-h"><b>Where</b><span>net</span><span>share</span></div>` +
        V.slice(0, 7)
          .map(
            (r) =>
              `<div class="tp-r1"><span class="nm">${o.icon(r.k)}<b>${esc(o.name(r.k))}</b></span><span class="tp-s"><i style="width:${((all(r) / vm) * 100).toFixed(1)}%"></i></span><em class="${cls(net(r))}">${plus(net(r))}</em><em class="sub">${all(r) / sum < 0.01 ? '<1' : Math.round((all(r) / sum) * 100)}%</em></div>`,
          )
          .join(''),
    );
    const by = (t) => {
      const [w, did] = t.liq ? ['', ''] : o.who(t);
      return w || did ? `<span class="tp-by">${w}${did ? `<span>${did}</span>` : ''}</span>` : '';
    };
    const one = (t) =>
      `<div role="button" tabindex="0" class="tp-r2" data-k="${esc(`${t.venue}:${t.sym}`)}"><span class="sub">${hms(t.t)}</span><span class="nm">${o.logo(t.base)}<b>${esc(t.base)}</b>${o.icon(t.venue)}</span><span class="${(t.side === 'buy') === !t.liq ? 'up' : 'dn'}">${t.liq ? (t.side === 'buy' ? 'short' : 'long') : t.side === 'buy' ? 'buy' : 'sell'}</span><em>${usd(t.usd)}</em>${by(t)}</div>`;
    putIn(
      $('#bigTrades'),
      `<div class="tp-h"><b>The largest</b></div>` + (x.top.slice(0, 9).map(one).join('') || '<p>None yet.</p>'),
    );
    putIn(
      $('#liqList'),
      `<div class="tp-h"><b>Liquidations</b><span class="l">side closed by force</span></div>` +
        (x.liqs.slice(0, 24).map(one).join('') || '<p>None in the last hours.</p>'),
    );
  }

  // ---------- the hour as light ----------
  function place() {
    const W = box.clientWidth,
      H = box.clientHeight,
      F = st.F,
      n = F.length;
    if (!W || H < 80 || !n) return;
    const step = W / n,
      { cap, per, top, y0 } = scaleTape(F, H),
      html = [`<i class="sk-0" style="top:${y0}px"></i>`];
    // the largest minute says what it is worth, and so what the others are
    if (top)
      html.push(
        `<span class="tp-y" style="left:${Math.min(W - 72, Math.max(72, (top.i + 0.5) * step)).toFixed(1)}px;top:${(top.up ? y0 - per - 17 : y0 + per + 3).toFixed(1)}px"><b class="${top.up ? 'up' : 'dn'}">${usd(top.v)}</b> in one minute</span>`,
      );
    for (const { t, x } of lanes(st.T, F, W, 60, W < 700 ? 6 : 24))
      html.push(
        `<button type="button" class="tp-o ${t.side === 'buy' ? 'up' : 'dn'}" data-k="${esc(`${t.venue}:${t.sym}`)}" style="left:${x.toFixed(1)}px" data-tip="${esc(`${t.side === 'buy' ? 'Bought' : 'Sold'} ${usd(t.usd)} of ${t.base} on ${o.name(t.venue)}\n${hms(t.t)} UTC`)}">${o.logo(t.base)}<span>${usd(t.usd)}</span></button>`,
      );
    putIn($('#tpMarks'), html.join(''));
    const every = [5, 10, 15, 20, 30].find((k) => k * step >= 58) || 30;
    putIn(
      $('#tpAxis'),
      F.map((d, i) => {
        const m = Math.round(d.t / 60);
        return m % every || i * step < 16 || W - i * step < 24
          ? ''
          : `<span style="left:${((i + 0.5) * step).toFixed(1)}px">${hm(d.t * 1000)}</span>`;
      }).join(''),
    );
    Object.assign(st, { step, cap, per, W, H, y0 });
    wake();
  }
  function draw() {
    st.raf = 0;
    const { W, H, y0, per, cap, step, F } = st;
    if (!F.length || !W || !box.clientWidth) return;
    const C = cells(cv, Math.ceil(W / CELL), Math.floor(H / CELL), CELL),
      ink = o.inks(),
      lit = light(),
      key = ink.up + ink.dn + lit;
    if (st.key !== key) {
      st.key = key;
      st.up = shades(rgb(ink.up), lit);
      st.dn = shades(rgb(ink.dn), lit);
      st.none = shades(lit ? [90, 90, 96] : [150, 150, 158], lit);
    }
    lightHour(C, F, {
      step,
      zero: y0 / CELL,
      room: per / CELL,
      cap,
      up: st.up,
      dn: st.dn,
      none: st.none,
      hot: st.hot,
    });
    C.show();
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  function said() {
    const d = st.hot != null && st.F[st.hot];
    putIn(
      $('#tpSay'),
      d
        ? `<b>${hm(d.t * 1000)}</b> ${d.covered ? `bought <b class="up">${usd(d.b)}</b>, sold <b class="dn">${usd(d.s)}</b>, net <b class="${cls(d.b - d.s)}">${plus(d.b - d.s)}</b>` : 'nothing was heard'}`
        : '<b class="up">bought</b> above, <b class="dn">sold</b> below. The marks are large orders',
    );
  }
  const hot = (i) => {
      if (i === st.hot) return;
      st.hot = i;
      said();
      wake();
    },
    area = box.parentElement;
  area.addEventListener('pointermove', (e) => {
    const b = box.getBoundingClientRect(),
      i = Math.floor((e.clientX - b.left) / (st.step || 1));
    hot(i >= 0 && i < st.F.length ? i : null);
  });
  area.addEventListener('pointerleave', () => hot(null));
  const go = (e) => {
    const w = e.target.closest('[data-w]');
    if (w) return o.wallet(w.dataset.w);
    const k = e.target.closest('[data-k]'),
      b = e.target.closest('[data-b]');
    if (k) o.open(k.dataset.k);
    else if (b) o.asset(b.dataset.b);
  };
  for (const id of ['#tpSum', '#tpMarks', '#assetFlow', '#bigTrades', '#liqList']) $(id).addEventListener('click', go);
  for (const id of ['#bigTrades', '#liqList'])
    $(id).addEventListener('keydown', (e) => {
      if (e.target.matches('.tp-r2') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        go(e);
      }
    });
  new ResizeObserver(place).observe(box);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return {
    /** minute by minute, what takers did: [{ t, b, s, covered }] */
    flow(F) {
      st.F = F;
      place();
      said();
    },
    /** the large orders and the liquidations */
    orders(x) {
      const A = group(x.by, 'base');
      st.T = x.top;
      st.A = A;
      band(x, A);
      lists(x, A);
    },
    /** for the share image: the hour, its largest orders, what they buy and sell, and the sentence of the page */
    told: () => ({
      F: st.F,
      T: st.T,
      A: [...(st.A || [])]
        .map((r) => ({ base: r.k, net: net(r), all: all(r) }))
        .sort((a, b) => Math.abs(b.net) - Math.abs(a.net)),
      title: $('#tpSum h1')?.textContent.replace(/\.$/, '') || '',
      text: ($('#tpSum p')?.textContent || '').split(/\. |\.$/)[0],
    }),
  };
}
