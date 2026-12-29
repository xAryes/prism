// The Screener's two full-page charts: how stretched each coin is (hourly RSI) and who leads over the day.
// Both fill the height their tab leaves them. Logos and names are HTML over an SVG, so a coin is recognised at a glance and
// stays a real button. Pure drawing: the page hands over the numbers, a logo maker and its own formats.
//   rsiMap(el, rows, x)  → { up, down, was, now } for the sentence above the chart
//   leaders(el, list, x) → { first, last, ahead } for the sentence above the chart
// x = { mark(base) → logo html, esc, pct }

import { huesOf } from './hues.js';
const room = (el, lo, hi) => {
  const t = el.closest('.tab');
  return Math.round(Math.min(hi, Math.max(lo, t ? t.clientHeight - (el.offsetTop - t.offsetTop) - 16 : lo)));
};
const mid = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : null;
};
const OVER = 70,
  UNDER = 30,
  state = (v) => (Math.round(v) >= OVER ? 'hot' : Math.round(v) <= UNDER ? 'cold' : ''); // on the figure as shown

// ------------------------------------------------------------------ RSI
export function rsiMap(el, rows, { mark, esc }) {
  const big = rows
    .filter((c) => c.rsi != null && c.group !== 'FX')
    .sort((a, b) => b.oi - a.oi)
    .slice(0, 40);
  if (!big.length) {
    el.style.height = '';
    el.innerHTML =
      '<div class="sub pad">The hourly RSI needs about 40 hours of history; it fills in as the server records.</div>';
    return null;
  }
  const W = el.clientWidth || 900,
    phone = W < 640;
  const n = phone ? big.length : Math.min(big.length, Math.floor((W - 52) / 34)),
    cs = big.slice(0, n).sort((a, b) => (phone ? b.rsi - a.rsi : a.rsi - b.rsi));
  const all = cs.flatMap((c) => [c.rsi, c.rsi24]).filter((v) => v != null),
    lo = Math.max(0, Math.min(26, Math.min(...all) - 4)),
    hi = Math.min(100, Math.max(78, Math.max(...all) + 4));
  const tip = (c) =>
    `${esc(c.base)} · RSI ${c.rsi.toFixed(0)}${c.rsi24 != null ? `, it was ${c.rsi24.toFixed(0)} 24 hours ago` : ''}`;
  el.innerHTML = phone ? list(cs, W, lo, hi, tip, mark, esc, el) : field(cs, W, lo, hi, tip, mark, esc, el);
  const was = cs.filter((c) => c.rsi24 != null);
  return {
    n: cs.length,
    up: cs.filter((c) => state(c.rsi) === 'hot').sort((a, b) => b.rsi - a.rsi),
    down: cs.filter((c) => state(c.rsi) === 'cold').sort((a, b) => a.rsi - b.rsi),
    now: mid(was.map((c) => c.rsi)),
    was: mid(was.map((c) => c.rsi24)),
  };
}
// a wide screen: one column per coin, from the most sold to the most bought
function field(cs, W, lo, hi, tip, mark, esc, el) {
  const H = room(el, 320, 900),
    L = 40,
    R = 12,
    T = 8,
    B = 10,
    y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo)),
    step = (W - L - R) / cs.length,
    x = (i) => L + step * (i + 0.5),
    r = 11;
  el.style.height = `${H}px`;
  let svg = `<rect class="b hot" x="${L}" y="${T}" width="${W - L - R}" height="${y(OVER) - T}"/><rect class="b cold" x="${L}" y="${y(UNDER)}" width="${W - L - R}" height="${H - B - y(UNDER)}"/>`;
  svg += `<text class="z" x="${L + 12}" y="${T + 20}">Overbought, over ${OVER}</text><text class="z" x="${W - R - 12}" y="${H - B - 10}" text-anchor="end">Oversold, under ${UNDER}</text>`;
  for (const v of [30, 40, 50, 60, 70])
    svg += `<line class="${v === 50 ? 'g mid' : 'g'}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  // names go on the side away from the tail, moved a few pixels when a neighbour is in the way; one that would still touch is left to the tooltip
  const box = cs.map((c, i) => [x(i) - r, y(c.rsi) - r - 1, x(i) + r, y(c.rsi) + r + 1]),
    hit = (b, own) => box.some((o, j) => j !== own && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const names = new Map(),
    pen = document.createElement('canvas').getContext('2d');
  pen.font = `500 10.5px ${getComputedStyle(el).getPropertyValue('--sans')}`; // true widths: two names never read as one word
  for (const [c, i] of cs
    .map((c, i) => [c, i])
    .sort((a, b) => (state(b[0].rsi) ? 1 : 0) - (state(a[0].rsi) ? 1 : 0) || b[0].oi - a[0].oi)) {
    const w = pen.measureText(c.base).width + 6,
      h = 13,
      rose = c.rsi24 == null || c.rsi24 < c.rsi;
    place: for (const far of [4, 16, 28])
      for (const up of rose ? [1, 0] : [0, 1])
        for (const dx of [0, 3, -3, 6, -6]) {
          const b = [
            x(i) + dx - w / 2,
            up ? y(c.rsi) - r - far - h : y(c.rsi) + r + far,
            x(i) + dx + w / 2,
            up ? y(c.rsi) - r - far : y(c.rsi) + r + far + h,
          ];
          if (b[0] < L - 6 || b[2] > W || b[1] < 0 || b[3] > H || hit(b, i)) continue;
          box.push(b);
          names.set(i, [up, dx, far - 4]);
          break place;
        }
  }
  cs.forEach((c, i) => {
    if (c.rsi24 != null)
      svg += `<line class="t ${state(c.rsi)}" x1="${x(i)}" x2="${x(i)}" y1="${y(c.rsi24)}" y2="${y(c.rsi)}"/><circle class="t0 ${state(c.rsi)}" cx="${x(i)}" cy="${y(c.rsi24)}" r="2"/>`;
  });
  return `<svg width="${W}" height="${H}">${svg}</svg>${cs.map((c, i) => `<button type="button" class="rp ${state(c.rsi)}" data-b="${esc(c.base)}" data-tip="${tip(c)}" aria-label="${tip(c)}" style="left:${x(i).toFixed(1)}px;top:${y(c.rsi).toFixed(1)}px">${mark(c.base)}${names.has(i) ? `<span class="${names.get(i)[0] ? 'u' : 'd'}"${names.get(i)[1] || names.get(i)[2] ? ` style="margin:${names.get(i)[0] ? 0 : names.get(i)[2]}px 0 ${names.get(i)[0] ? names.get(i)[2] : 0}px ${names.get(i)[1]}px"` : ''}>${esc(c.base)}</span>` : ''}</button>`).join('')}`;
}
// a phone: one line per coin, the most bought first
function list(cs, W, lo, hi, tip, mark, esc, el) {
  const L = 104,
    R = 40,
    w = W - L - R,
    x = (v) => ((v - lo) / (hi - lo)) * 100;
  el.style.height = '';
  return (
    `<div class="rl-h" style="padding:0 ${R}px 0 ${L}px"><span><i style="left:${x(30)}%">30</i><i style="left:${x(50)}%">50</i><i style="left:${x(70)}%">70</i></span></div>` +
    cs
      .map(
        (c) =>
          `<button type="button" class="rl ${state(c.rsi)}" data-b="${esc(c.base)}" aria-label="${tip(c)}"><span class="rl-b">${mark(c.base)}<b>${esc(c.base)}</b></span><span class="rl-t" style="width:${w}px"><i class="z c" style="width:${x(UNDER)}%"></i><i class="z h" style="left:${x(OVER)}%"></i>${c.rsi24 != null ? `<i class="t" style="left:${Math.min(x(c.rsi), x(c.rsi24))}%;width:${Math.abs(x(c.rsi) - x(c.rsi24))}%"></i>` : ''}<i class="p" style="left:${x(c.rsi)}%"></i></span><span class="rl-v">${c.rsi.toFixed(0)}</span></button>`,
      )
      .join('')
  );
}

// ------------------------------------------------------------------ leaders
export function leaders(el, coins, { mark, esc, pct, per = 1 }) {
  const ago = (h) => (h * per < 48 ? `${h * per}h ago` : `${Math.round((h * per) / 24)} days ago`);
  const list = coins.filter((c) => c.pts?.length > 1 && c.pts.every(Number.isFinite)),
    n = Math.max(...list.map((c) => c.pts.length));
  if (!list.length) return null;
  const COL = huesOf(list.map((c) => c.base)),
    W = el.clientWidth || 900,
    phone = W < 640,
    H = phone
      ? Math.round(Math.min(560, Math.max(340, innerHeight - el.getBoundingClientRect().top - 96)))
      : room(el, 320, 900),
    L = 46,
    R = phone ? 112 : 168,
    T = 12,
    B = 26;
  const all = list.flatMap((c) => c.pts),
    a = Math.min(0, ...all),
    z = Math.max(0, ...all),
    pad = (z - a || 0.01) * 0.05,
    lo = a - pad,
    hi = z + pad;
  const x = (i) => L + (W - L - R) * (i / (n - 1)),
    y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const step =
    [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1].find((s) => (hi - lo) / s <= 8) || Math.ceil((hi - lo) / 8);
  let svg = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
    const zero = Math.abs(v) < step / 10;
    svg += `<line class="${zero ? 'g mid' : 'g'}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${zero ? '0%' : pct(v, step < 0.01 ? 1 : 0)}</text>`;
  }
  const hrs = n - 1;
  for (const h of phone
    ? [hrs, Math.round(hrs / 2), 0]
    : [hrs, Math.round(hrs * 0.75), Math.round(hrs / 2), Math.round(hrs / 4), 0])
    svg += `<text class="ax tk" x="${x(n - 1 - h)}" y="${H - 6}" text-anchor="${h === hrs ? 'start' : h ? 'middle' : 'end'}">${h ? ago(h) : 'now'}</text>`;
  // labels at the end of each line, pushed apart, then back up when the last one would leave the chart
  const gap = 24,
    ends = list.map((c, k) => ({ c, k, v: c.pts[c.pts.length - 1] })).sort((p, q) => q.v - p.v),
    at = ends.map((e) => y(e.v));
  for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i], i ? at[i - 1] + gap : 12);
  for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i], i === at.length - 1 ? H - 14 : at[i + 1] - gap);
  svg += ends
    .map(
      (e, i) =>
        `<path class="cn" data-k="${e.k}" style="--c:${COL[e.k]}" d="M${W - R + 1} ${y(e.v).toFixed(1)}L${W - R + 12} ${at[i].toFixed(1)}"/>`,
    )
    .join('');
  svg += list
    .map(
      (c, k) =>
        `<polyline class="ln" data-k="${k}" style="--c:${COL[k]}" points="${c.pts.map((v, i) => `${x(i + n - c.pts.length).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`,
    )
    .join('');
  svg += `<g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}"/>${list.map((c, k) => `<circle data-k="${k}" r="3" style="--c:${COL[k]}"/>`).join('')}<text class="ax now" y="${H - 6}" text-anchor="middle"></text></g>`;
  el.style.height = `${H}px`;
  el.innerHTML = `<svg width="${W}" height="${H}">${svg}</svg>${ends.map((e, i) => `<button type="button" class="ld" data-b="${esc(e.c.base)}" data-k="${e.k}" style="left:${W - R + 14}px;top:${at[i].toFixed(1)}px">${mark(e.c.base)}<b>${esc(e.c.base)}</b><span style="--c:${COL[e.k]}">${pct(e.v, 1)}</span></button>`).join('')}`;
  // under the pointer: the hour it is on, every coin's figure at that hour in its own label, and the nearest line in front
  const cur = el.querySelector('.cur'),
    pin = cur.querySelector('line'),
    when = cur.querySelector('text'),
    dots = [...cur.querySelectorAll('circle')],
    ticks = [...el.querySelectorAll('.tk')],
    tags = [...el.querySelectorAll('.ld')],
    val = (c, i) => c.pts[i - (n - c.pts.length)];
  const focus = (k) => {
    el.classList.toggle('one', k != null);
    el.querySelectorAll('[data-k]').forEach((q) => q.classList.toggle('me', +q.dataset.k === k));
  };
  const show = (i) => {
    const on = i != null;
    cur.setAttribute('visibility', on ? 'visible' : 'hidden');
    el.classList.toggle('back', on && i < n - 1);
    if (on) {
      const X = x(i);
      pin.setAttribute('x1', X);
      pin.setAttribute('x2', X);
      when.setAttribute('x', Math.min(W - R - 24, Math.max(L + 24, X)));
      when.textContent = i === n - 1 ? 'now' : ago(n - 1 - i);
    }
    ticks.forEach((t) => {
      const X = +t.getAttribute('x'),
        end = t.getAttribute('text-anchor'),
        m = X + (end === 'start' ? 24 : end === 'end' ? -24 : 0);
      t.setAttribute('visibility', on && Math.abs(m - x(i)) < 58 ? 'hidden' : 'inherit');
    });
    dots.forEach((d) => {
      const c = list[+d.dataset.k],
        v = on ? val(c, i) : null;
      d.setAttribute('visibility', v == null ? 'hidden' : 'inherit');
      if (v != null) {
        d.setAttribute('cx', x(i));
        d.setAttribute('cy', y(v));
      }
    });
    tags.forEach((t) => {
      const c = list[+t.dataset.k],
        v = on ? val(c, i) : c.pts[c.pts.length - 1];
      t.lastElementChild.textContent = v == null ? '--' : pct(v, 1);
    });
  };
  el.onpointermove = (e) => {
    const tag = e.target.closest?.('.ld');
    if (tag) {
      show(null);
      return focus(+tag.dataset.k);
    }
    const b = el.getBoundingClientRect(),
      s = getComputedStyle(el),
      px = e.clientX - b.left - parseFloat(s.paddingLeft),
      py = e.clientY - b.top - parseFloat(s.paddingTop);
    if (px < L - 8 || px > W - R + 8) {
      show(null);
      return focus(null);
    }
    const i = Math.round(((Math.min(W - R, Math.max(L, px)) - L) / (W - L - R)) * (n - 1));
    show(i);
    let best = null,
      d = 16;
    list.forEach((c, k) => {
      const v = val(c, i);
      if (v == null) return;
      const q = Math.abs(y(v) - py);
      if (q < d) {
        d = q;
        best = k;
      }
    });
    focus(best);
  };
  el.onpointerleave = () => {
    show(null);
    focus(null);
  };
  const btc = list.find((c) => c.base === 'BTC')?.pts.at(-1);
  return {
    first: ends[0],
    last: ends[ends.length - 1],
    n: list.length,
    ahead: btc == null ? null : list.filter((c) => c.base !== 'BTC' && c.pts.at(-1) > btc).length,
    btc,
  };
}
