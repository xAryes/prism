// What sits inside a share image, painted at the exact size of its card: a table, who pays the funding, the map as tiles, what people bet on.
// Names in Instrument Sans, figures in Geist Mono, always on black.
import { apart, seatPay } from './payers.js';
import { rib, seats, stand } from './predict.js';
import { BAYER, flute, rgb, shades } from './light.js';
import { kinds, lightBars, nought, seatRows } from './stocks.js';
import { lanes, lightHour, scaleTape } from './tape.js';
import { glow, tiles, valueOf } from './map.js';
import { EDGES, SKY, goneBy, lightEdge, tallest } from './positions.js';
import { dayOf, heightOf, lightProfit } from './wallet.js';
import { seat } from './pics.js';
const SANS = (px, w = 500) => `${w} ${px}px 'Prism Dot', 'Instrument Sans', sans-serif`,
  MONO = (px) => `${px}px 'Geist Mono', monospace`,
  GREY = '#9a9aa2',
  INK = '#ececec';
/** the room shareFrame leaves for its card, wide (16:9) or tall (4:5) */
export const room = (tall) => [1472, tall ? 1608 : 562];
function sheet(W, H, bg = '#070708') {
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  return [c, g];
}

/** a table: cols = [[title, share of the width]], the names first; rows = [[text, colour], …], as many as fit */
export function tableCard(cols, rows, tall, logo) {
  const [W, full] = room(tall),
    P = tall ? 40 : 30,
    rh = tall ? 84 : 44,
    head = tall ? 82 : 56,
    n = Math.min(rows.length, Math.floor((full - head - 8) / rh)),
    H = head + n * rh + 8,
    [c, g] = sheet(W, H),
    list = rows.slice(0, n);
  const sum = cols.reduce((a, x) => a + x[1], 0);
  let x = P;
  const at = cols.map(([, w]) => {
    const a = x;
    x += (w / sum) * (W - 2 * P);
    return [a, x];
  });
  // one size for every figure: the largest that fits all the columns
  g.font = MONO(100);
  let f = tall ? 36 : 24;
  cols.forEach((_, i) => {
    if (i)
      f = Math.min(
        f,
        ((at[i][1] - at[i][0] - 14) / Math.max(...list.map((r) => g.measureText(String(r[i][0])).width))) * 100,
      );
  });
  g.font = SANS(tall ? 26 : 19);
  g.fillStyle = GREY;
  cols.forEach(([t], i) => {
    g.textAlign = i ? 'right' : 'left';
    g.fillText(t, at[i][i ? 1 : 0], tall ? 52 : 36);
  });
  list.forEach((r, j) => {
    const y = head + j * rh,
      base = y + rh / 2 + f * 0.36,
      d = f * 1.25;
    g.fillStyle = 'rgba(255,255,255,.07)';
    g.fillRect(P, y, W - 2 * P, 1);
    r.forEach(([t, col], i) => {
      g.fillStyle = col || INK;
      if (!i) {
        logo?.(g, String(t), P, y + (rh - d) / 2, d);
        g.font = SANS(f * 1.06);
        g.textAlign = 'left';
        g.fillText(String(t), P + (logo ? d + 14 : 0), base);
      } else {
        g.font = MONO(f);
        g.textAlign = 'right';
        g.fillText(String(t), at[i][1], base);
      }
    });
  });
  g.textAlign = 'left';
  return c;
}

/** what each bar says: its logo and its name on the other side of the line, its figure at its end. S: what seats the bars, tone(down): the colour of a side */
function nameBars(g, S, x, y, u, logo, tone) {
  for (const b of S.bars) {
    const at = y + (b.down ? S.y0 - S.logo - 6 * u : S.y0 + 6 * u);
    logo(g, b.r.base, x + b.x - S.logo / 2, at, S.logo);
    g.textAlign = 'center'; // a logo sets its own
    g.font = SANS(11 * u, 500);
    g.fillStyle = GREY;
    g.fillText(b.r.base, x + b.x, b.down ? at - 7 * u : at + S.logo + 14 * u);
    g.font = MONO(13 * u);
    g.fillStyle = nought(b.says) ? GREY : tone(b.down);
    g.fillText(b.says, x + b.x, y + (b.down ? b.y + 15 * u : b.y - 7 * u));
  }
  g.textAlign = 'left';
}
/** who pays now, as on the Funding page: a bar of light for each asset, above the line longs pay shorts, below it shorts pay longs. l: the assets, n: on how many longs and shorts pay */
export function payCard({ l, n }, tall, { logo }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    P = tall ? 40 : 28,
    cell = tall ? 4 : 3,
    u = tall ? 1.9 : 1.4,
    ox = Math.round(P / cell),
    ink = (t) => {
      g.font = SANS(11 * u, 500);
      return g.measureText(t).width;
    },
    few = apart(l, W - 2 * P, ink, { step: tall ? 92 : 76, cell, most: 66 * u, air: 6 * u }),
    S = seatPay(few, W - 2 * P, H, { u, cell, edge: 30 * u }),
    C = lightOn(g, W, H, cell),
    tone = (down) => (down ? '#4da3ff' : '#ff9f0a');
  lightBars(C, S.bars, { cell, w: S.w, y0: S.y0, ox, up: shades(rgb(tone(false))), dn: shades(rgb(tone(true))) });
  C.lay();
  const x = ox * cell,
    words = (p, down, who, whom, count) => {
      if (!p) return;
      g.textAlign = down ? 'right' : 'left';
      g.font = SANS(24 * u, 600);
      g.fillStyle = tone(down);
      g.fillText(`${who} pay ${whom}`, x + p.x, p.y + 22 * u);
      g.font = SANS(14 * u);
      g.fillStyle = GREY;
      g.fillText(`on ${count} ${count === 1 ? 'asset' : 'assets'}`, x + p.x, p.y + 42 * u);
    };
  g.fillStyle = 'rgba(255,255,255,.2)';
  g.fillRect(x, S.y0, S.W, 1);
  words(S.side.up, false, 'Longs', 'shorts', n[0]);
  words(S.side.dn, true, 'Shorts', 'longs', n[1]);
  nameBars(g, S, x, 0, u, logo, tone);
  return c;
}

/** what people bet on, as on its page: a panel for each asset, a bar of light for each outcome, as tall as its odds, the white line where the price is now,
 *  a short one across a bar where it stood yesterday */
export function oddsCard(cards, tall, { logo, price, change, tone }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    list = cards.slice(0, tall ? 8 : 6),
    n = list.length,
    cols = tall ? (n < 4 ? 1 : 2) : n < 4 ? n : n === 4 ? 2 : 3,
    rows = Math.ceil(n / cols),
    P = 28,
    gap = 46,
    cw = (W - 2 * P - gap * (cols - 1)) / cols,
    ch = (H - 14) / rows,
    u = Math.min(cw / 440, ch / 274, 1.7),
    cell = Math.round(2.9 * u); // few assets: larger
  const inks = Object.fromEntries(
      Object.entries({ up: '#42e05e', dn: '#ff5f5f', mid: '#f2f2f2', hold: '#8f8f8b' }).map(([k, v]) => [
        k,
        shades(rgb(v), false),
      ]),
    ),
    pc = (v) => `${v < 0.01 ? '<1' : v < 1 && v > 0.99 ? '>99' : Math.round(v * 100)}%`;
  list.forEach((k, i) => {
    const x = P + (i % cols) * (cw + gap),
      y = 7 + Math.floor(i / cols) * ch,
      d = 30 * u,
      line = y + 40 * u,
      top = y + 58 * u,
      foot = Math.round(y + ch - 36 * u);
    if (i >= cols) {
      g.fillStyle = 'rgba(255,255,255,.13)';
      g.fillRect(x, y, cw, 1);
    }
    logo(g, k.base, x, line - d * 0.78, d);
    g.font = SANS(25 * u, 600);
    g.fillStyle = INK;
    g.fillText(k.base, x + d + 11 * u, line);
    const nw = g.measureText(k.base).width;
    g.font = SANS(17 * u);
    g.fillStyle = GREY;
    g.fillText(k.when, x + d + nw + 21 * u, line);
    g.textAlign = 'right';
    g.font = MONO(16 * u);
    const t = change(k.ch),
      tw = g.measureText(t).width;
    g.fillStyle = tone(k.ch);
    g.fillText(t, x + cw, line);
    g.font = MONO(21 * u);
    g.fillStyle = INK;
    g.fillText(price(k.px), x + cw - tw - 9 * u, line);
    const w = Math.floor(cw / cell),
      h = Math.floor((foot - top) / cell),
      S = document.createElement('canvas'),
      q = S.getContext('2d');
    S.width = w;
    S.height = h;
    const img = q.createImageData(w, h),
      px = new Uint32Array(img.data.buffer),
      left = 34 * u, // the room of "50%"
      { xs, slot, line: at, lab } = seats(k.ribs, k.s, k.p, cw, 84 * u, left, (price(k.p).length * 4.5 + 30) * u),
      tallest = h - Math.ceil((24 * u) / cell),
      half = Math.round(tallest / 2);
    for (let a = Math.ceil(left / cell); a < w; a += 4) px[(h - half) * w + a] = inks.hold[1];
    k.ribs.forEach((r, j) =>
      rib(px, w, h, {
        x: xs[j] / cell,
        n: Math.max(3, Math.min(19, Math.round(slot / cell) - 2)),
        len: r.odds * tallest,
        old: (r.was ?? r.odds) * tallest,
        C: inks[r.side === 'mid' ? 'hold' : r.side] || inks.hold,
        M: inks.mid[2],
      }),
    );
    if (at != null) {
      const a = Math.max(0, Math.min(w - 1, Math.round(at / cell - 0.5)));
      for (let b = 0; b < h; b++) px[b * w + a] = inks.mid[3];
    }
    q.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(S, x, foot - h * cell, w * cell, h * cell);
    g.imageSmoothingEnabled = true;
    g.textAlign = 'left';
    g.font = MONO(13.5 * u);
    g.fillStyle = GREY;
    g.fillText('50%', x, foot - half * cell + 5 * u);
    g.textAlign = 'center';
    g.font = MONO(100);
    const least = (texts, room, most) => Math.min(most, ...texts.map((t) => (room / g.measureText(t).width) * 100)),
      fs = least(
        k.ribs.map((r) => r.tag),
        slot - 9 * u,
        15 * u,
      ),
      fp = least([price(k.p)], slot * 1.25 - 5 * u, 15 * u); // one size for the levels, small enough to keep them apart
    k.ribs.forEach((r, j) => {
      const b = foot - stand(r.odds * tallest, (r.was ?? r.odds) * tallest, (22 * u) / cell) * cell - 6 * u;
      g.font = MONO(16 * u);
      g.fillStyle = INK;
      g.fillText(pc(r.odds), x + xs[j], b);
      g.font = MONO(fs);
      g.fillStyle = GREY;
      g.fillText(r.tag, x + xs[j], foot + 21 * u);
    });
    if (lab != null) {
      g.font = MONO(fp);
      g.fillStyle = '#fff';
      g.fillText(price(k.p), x + lab, foot + 21 * u);
    }
    g.textAlign = 'left';
  });
  return c;
}

/** the map as the page draws it (map.js), a little larger: groups = [{ g, real, v, rs: [{ base, a, … }] }], largest first; k: what the light shows; say(v): in words */
export function mapCard(groups, tall, { k, say, logo, money, up, dn }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    U = tall ? 1.45 : 1.3,
    { heads, T } = tiles(groups, W, H, k, U),
    CW = Math.ceil(W / 3),
    CH = Math.ceil(H / 3),
    img = new ImageData(CW, CH),
    C = { w: CW, h: CH, px: new Uint32Array(img.data.buffer) },
    ink = { up: shades(rgb(up)), dn: shades(rgb(dn)) },
    l = document.createElement('canvas');
  for (const t of T) glow(C, Object.assign(t, { u: U }), k, ink, 0xff131110);
  l.width = CW;
  l.height = CH;
  l.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(l, 0, 0, CW * 3, CH * 3);
  g.imageSmoothingEnabled = true;
  const wide = (t, font) => {
      g.font = font;
      return g.measureText(t).width;
    },
    sign = (v) => (k === 'rate1h' || Math.abs(v || 0) < 5e-5 ? '#c9c9cf' : v > 0 ? up : dn);
  for (const h of heads) {
    const y = h.y + 17 * U,
      f = SANS(13.5 * U, 600),
      m = MONO(12.5 * U);
    let x = h.x + 7 * U;
    g.font = f;
    g.fillStyle = INK;
    g.fillText(h.name, x, y);
    x += wide(h.name, f) + 9 * U;
    for (const [t, col] of [
      [h.went == null ? '' : say(h.went), sign(h.went)],
      [money(h.real), GREY],
    ]) {
      const w = wide(t, m);
      if (!t || x + w > h.x + h.w - 4) break;
      g.fillStyle = col;
      g.fillText(t, x, y);
      x += w + 9 * U;
    }
  }
  for (const t of T) {
    if (!t.r) {
      g.font = MONO(12.5 * U);
      g.fillStyle = '#7c7c84';
      g.textAlign = 'center';
      g.fillText(`${t.rest.length} ${t.whole ? 'assets' : 'more'}`, t.x + t.w / 2, t.y + t.h / 2 + 4 * U, t.w - 6);
      g.textAlign = 'left';
      continue;
    }
    const P = 6.5 * U,
      r = t.r,
      one = wide(r.base, SANS(100, 600)) / 100,
      fs = Math.min(23 * U, (t.w - 2 * P) / (one + (t.big ? 1.25 : 0)), t.h / 3.4),
      v = say(valueOf(r, k)),
      x = t.x + P;
    let y = t.y + P + fs * 0.8;
    if (fs < 8) continue;
    if (t.big) logo(g, r.base, x, y - fs * 0.82, fs * 0.94);
    g.font = SANS(fs, 600);
    g.fillStyle = '#fff';
    g.fillText(r.base, x + (t.big ? fs * 1.25 : 0), y);
    if (!t.two) continue;
    const vs = Math.min((t.big ? 14.5 : 12.5) * U, ((t.w - 2 * P) / wide(v, MONO(100))) * 100);
    y += vs * 1.34;
    if (y > t.y + t.h - 4) continue;
    g.font = MONO(vs);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillText(v, x, y);
    if (t.big) {
      const m = money(r.v);
      g.font = MONO(12.5 * U);
      g.fillStyle = 'rgba(255,255,255,.62)';
      g.fillText(m, x, y + 17 * U);
    }
  }
  return c;
}

/** a sheet of light: cells to paint in, then to lay on the card */
function lightOn(g, W, H, cell) {
  const w = Math.ceil(W / cell),
    h = Math.ceil(H / cell),
    S = document.createElement('canvas'),
    k = S.getContext('2d');
  S.width = w;
  S.height = h;
  const img = k.createImageData(w, h);
  return {
    w,
    h,
    px: new Uint32Array(img.data.buffer),
    lay() {
      k.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(S, 0, 0, w * cell, h * cell);
      g.imageSmoothingEnabled = true;
    },
  };
}

/** the kinds in three rows, the longest as short as it can be: every bar gets wider. A kind takes its bars, or its name when that is longer */
function inThree(all) {
  const room = all.map((k) => Math.max(k.rows.length, k.name.length * 0.29) + 0.9);
  let best = null;
  for (let c = 0; c < 3 ** all.length; c++) {
    const l = [[], [], []],
      w = [0, 0, 0];
    for (let i = 0, x = c; i < all.length; i++, x = Math.floor(x / 3)) {
      l[x % 3].push(i);
      w[x % 3] += room[i];
    }
    const most = Math.max(...w),
      even = w.reduce((s, x) => s + x * x, 0);
    if (!best || most < best.most - 0.01 || (most < best.most + 0.01 && even < best.even)) best = { most, even, l };
  }
  return best.l
    .filter((x) => x.length)
    .sort((a, b) => a[0] - b[0])
    .map((x) => x.map((i) => all[i]));
}
/** the stocks since their last close, as on their page: a bar of light for each, kind by kind. Tall: the kinds in three rows, on one scale and as wide. rows: [{ base, cat, v, oi }] */
export function stocksCard(rows, tall, { logo, up, dn }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    P = tall ? 40 : 32,
    cell = tall ? 4 : 3,
    u = tall ? 1.8 : 1.4,
    all = kinds(rows, !tall),
    L = tall ? inThree(all) : [all],
    C = lightOn(g, W, H, cell),
    inks = { up: shades(rgb(up)), dn: shades(rgb(dn)) };
  const lh = (H - 20) / L.length,
    ink = (t) => {
      g.font = SANS(11 * u, 500);
      return g.measureText(t).width;
    },
    S = seatRows(L, W - 2 * P, lh - 16, { u, step: 50, cell, ink }),
    at = (i) => Math.round((14 + i * lh) / cell) * cell,
    ox = Math.round(P / cell);
  S.forEach((s, i) => lightBars(C, s.bars, { cell, w: s.w, y0: at(i) + s.y0, ox, ...inks }));
  C.lay();
  S.forEach((s, i) => {
    const y = at(i),
      x = ox * cell;
    g.fillStyle = 'rgba(255,255,255,.16)';
    g.fillRect(x, y + s.y0, W - 2 * P, 1);
    for (const h of s.heads) {
      g.textAlign = 'left';
      g.font = SANS(13.5 * u, 600);
      g.fillStyle = INK;
      g.fillText(h.name, x + h.x, y + 14 * u);
    }
    nameBars(g, s, x, y, u, logo, (down) => (down ? dn : up));
  });
  return c;
}

/** the hour of the large orders, as on its page: bought above the line, sold below it, the largest where they happened; beside it (tall: under it) what they buy and sell. x: { F, T, A: [{ base, net }] } */
export function tapeCard({ F, T, A }, tall, { logo, money, hm, up, dn }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    P = tall ? 40 : 32,
    cell = tall ? 4 : 3,
    f = tall ? 28 : 19,
    C = lightOn(g, W, H, cell),
    inks = { up: shades(rgb(up)), dn: shades(rgb(dn)), none: shades([150, 150, 158]) },
    ox = Math.round(P / cell),
    x0 = ox * cell,
    w = tall ? W - 2 * P : 1032,
    h = tall ? 930 : H - 44,
    step = w / F.length,
    lane = f * 2,
    { cap, per, top, y0 } = scaleTape(F, h, { lane: [lane * 1.2, f], air: f * 1.5, cell });
  lightHour(C, F, { cell, step, zero: y0 / cell, room: per / cell, cap, ox, ...inks });
  // what they buy and sell: the largest differences, from the middle to the left or to the right
  const n = tall ? 10 : 9,
    cols = tall ? 2 : 1,
    lx = tall ? P : x0 + w + 46,
    ly = tall ? h + 128 : 34,
    gap = 60,
    lw = (W - P - lx - gap * (cols - 1)) / cols,
    list = A.slice(0, n),
    rh = tall ? (H - ly - 40) / Math.ceil(n / 2) : (H - ly - 34) / n,
    low = Math.max(0, ...list.map((r) => -r.net)),
    big = Math.max(1, low + Math.max(0, ...list.map((r) => r.net))),
    F2 = tall ? 34 : 21,
    seat = (i) => [lx + (tall && i >= n / 2 ? lw + gap : 0), ly + 18 + (tall ? i % (n / 2) : i) * rh],
    span = lw - F2 * 10.6,
    zero = F2 * 5.4 + (low / big) * span;
  list.forEach((r, i) => {
    const [x, y] = seat(i),
      m = Math.round((x + zero) / cell),
      len = Math.max(1, Math.round((Math.abs(r.net) / big) * (span / cell))),
      t = tall ? 6 : 4,
      yy = Math.round((y + rh / 2) / cell - t / 2),
      pal = r.net >= 0 ? inks.up : inks.dn;
    for (let a = 0; a < len; a++)
      for (let b = 0; b < t; b++) {
        const l = 4 * (0.3 + 0.7 * ((a + 1) / len)) * (0.6 + 0.4 * flute((b + 0.5) / t, t)),
          X = r.net >= 0 ? m + a : m - 1 - a,
          Y = yy + b,
          q = (l | 0) + (l % 1 > BAYER[((Y & 7) << 3) + (X & 7)] ? 1 : 0);
        if (q) C.px[Y * C.w + X] = pal[Math.min(4, q)];
      }
  });
  C.lay();
  g.fillStyle = 'rgba(255,255,255,.16)';
  g.fillRect(x0, y0, w, 1);
  // the largest minute says what it is worth, and so what the others are
  if (top) {
    const says = money(top.v),
      rest = ' in one minute';
    g.font = MONO(f);
    const a = g.measureText(says).width;
    g.font = SANS(f);
    const all = a + g.measureText(rest).width,
      x = x0 + Math.min(w - all, Math.max(0, (top.i + 0.5) * step - all / 2)),
      y = top.up ? y0 - per - f * 0.5 : y0 + per + f * 1.15;
    g.fillStyle = GREY;
    g.fillText(rest, x + a, y);
    g.font = MONO(f);
    g.fillStyle = top.up ? up : dn;
    g.fillText(says, x, y);
  }
  for (const { t, x } of lanes(T, F, w, f * 6.4, tall ? 12 : 14)) {
    const buy = t.side === 'buy',
      y = buy ? f * 1.7 : h + f * 0.1 + 4,
      d = f * 1.2,
      s = money(t.usd);
    g.font = MONO(f * 0.95);
    const a = x0 + x - (d + 7 + g.measureText(s).width) / 2;
    logo(g, t.base, a, y - d * 0.8, d);
    g.fillStyle = buy ? up : dn;
    g.fillText(s, a + d + 7, y);
  }
  g.font = MONO(f * 0.85);
  g.fillStyle = GREY;
  g.textAlign = 'center';
  F.forEach((d, i) => {
    const m = Math.round(d.t / 60);
    if (m % 10 === 0 && i * step > 30 && w - i * step > 30)
      g.fillText(hm(d.t * 1000), x0 + (i + 0.5) * step, h + (tall ? 50 : 34));
  });
  g.textAlign = 'left';
  g.font = SANS(F2, 600);
  g.fillStyle = INK;
  g.fillText('What they buy and sell', lx, tall ? ly - 8 : ly);
  list.forEach((r, i) => {
    const [x, y] = seat(i),
      b = y + rh / 2 + F2 * 0.36,
      d = F2 * 1.25;
    g.fillStyle = 'rgba(255,255,255,.09)';
    g.fillRect(x, y, lw, 1);
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.fillRect(Math.round((x + zero) / cell) * cell, y + rh * 0.26, 1, rh * 0.48);
    logo(g, r.base, x, y + (rh - d) / 2, d);
    g.font = SANS(F2, 600);
    g.fillStyle = INK;
    g.fillText(r.base, x + d + 11, b, F2 * 3.8);
    g.font = MONO(F2 * 0.92);
    g.textAlign = 'right';
    g.fillStyle = r.net >= 0 ? up : dn;
    g.fillText(money(r.net, { sign: true }), x + lw, b);
    g.textAlign = 'left';
  });
  return c;
}

/** a week of releases: a column for each day (a band when tall). Too many for a column: the heavy ones first, the rest counted */
export function weekCard(days, tall, { logo }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#050506'),
    P = 32,
    AMBER = '#ffb340',
    HOT = '#ff6b66',
    n = days.length || 1;
  const cut = (t, w) => {
    if (g.measureText(t).width <= w) return t;
    while (t.length > 1 && g.measureText(`${t}…`).width > w) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };
  const lines = (t, w) => {
    const out = [''];
    for (const x of t.split(' ')) {
      const a = out[out.length - 1],
        b = a ? `${a} ${x}` : x;
      if (g.measureText(b).width <= w || !a) out[out.length - 1] = b;
      else out.push(x);
    }
    return out.length > 3 ? [out[0], out[1], cut(out.slice(2).join(' '), w)] : out;
  };
  const bars = (x, y, e, u) =>
    [0.42, 0.7, 1].forEach((k, i) => {
      g.fillStyle = i < (e.impact === 'high' ? 3 : 2) ? (e.impact === 'high' ? HOT : AMBER) : 'rgba(255,255,255,.14)';
      const h = 16 * u * k;
      g.fillRect(x + i * 7 * u, y - h, 5 * u, h);
      g.fillStyle = GREY;
    });
  const figure = (e) =>
      e.out
        ? [`${e.out}${e.exp ? `, exp ${e.exp}` : ''}`, INK]
        : e.exp
          ? [`exp ${e.exp}`, GREY]
          : e.last
            ? [`last ${e.last}`, GREY]
            : null,
    rank = (l) => [...l].sort((a, b) => a.w - b.w || (a.hour < b.hour ? -1 : 1));
  if (tall) {
    // days one under the other, a line for each release
    const count = days.reduce((a, d) => a + Math.max(1, d.ev.length + (d.note ? 1 : 0) + (d.rep.length ? 1 : 0)), 0),
      rh = Math.min(136, (H - 40 - n * 26) / count),
      f = Math.min(40, rh * 0.5),
      u = f / 22,
      x0 = P + f * 7;
    let y = 24;
    days.forEach((d, i) => {
      if (i) {
        g.fillStyle = 'rgba(255,255,255,.12)';
        g.fillRect(P, y, W - 2 * P, 1);
      }
      y += 13;
      const t = y;
      g.fillStyle = INK;
      g.font = SANS(f * 1.1, 600);
      g.fillText(d.name, P, y + rh * 0.66);
      if (d.note) {
        g.fillStyle = AMBER;
        g.font = SANS(f);
        g.fillText(d.note, x0, y + rh * 0.66);
        y += rh;
      }
      for (const e of d.ev) {
        const b = y + rh * 0.66,
          v = figure(e);
        let r = W - P;
        g.font = MONO(f * 0.86);
        if (v) {
          g.textAlign = 'right';
          g.fillStyle = v[1];
          g.fillText(v[0], r, b);
          r -= g.measureText(v[0]).width + 24;
          g.textAlign = 'left';
        }
        g.fillStyle = GREY;
        g.fillText(e.hour, x0, b);
        bars(x0 + f * 3.1, b, e, u);
        g.font = SANS(f * 0.86);
        g.fillText(e.c, x0 + f * 4.5, b);
        g.fillStyle = INK;
        g.font = SANS(f * 1.04, e.impact === 'high' ? 600 : 500);
        g.fillText(cut(e.title, r - x0 - f * 6.2), x0 + f * 6.2, b);
        y += rh;
      }
      if (d.rep.length) {
        const s = f * 1.3;
        d.rep.slice(0, 16).forEach((b, j) => logo(g, b, x0 + j * s * 1.3, y + (rh - s) / 2, s));
        y += rh;
      }
      if (y === t) y += rh;
      y += 13;
    });
    return c;
  }
  // as large as the fullest day allows
  const gap = 40,
    cw = (W - 2 * P - gap * (n - 1)) / n,
    tallest = (u) =>
      Math.max(
        ...days.map((d) => {
          g.font = SANS(23 * u, 500);
          return (
            52 +
            (d.note ? 84 : 34) * u +
            d.ev.reduce((a, e) => a + (28 + 29 * lines(e.title, cw).length + (figure(e) ? 25 : 0) + 23) * u, 0) +
            (d.rep.length ? 62 * u : 0) +
            20
          );
        }),
      ),
    fits = (u) => {
      g.font = SANS(27 * u, 600);
      if (days.some((d) => g.measureText(d.name).width > cw)) return false;
      g.font = SANS(19 * u);
      if (days.some((d) => d.note && g.measureText(d.note).width + 28 > cw)) return false;
      g.font = SANS(23 * u, 500);
      return !days.some((d) => d.ev.some((e) => lines(e.title, cw).some((t) => t.endsWith('…')))) && tallest(u) <= H;
    };
  const u = [1.7, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1].find(fits) || 0.92,
    F = 23 * u;
  days.forEach((d, i) => {
    const x = P + i * (cw + gap);
    let y = 52;
    if (i) {
      g.fillStyle = 'rgba(255,255,255,.12)';
      g.fillRect(x - gap / 2, 24, 1, H - 48);
    }
    g.fillStyle = INK;
    g.font = SANS(27 * u, 600);
    g.fillText(d.name, x, y);
    y += 26 * u;
    if (d.note) {
      g.font = SANS(19 * u);
      const w = Math.min(cw, g.measureText(d.note).width + 28);
      g.fillStyle = 'rgba(255,179,64,.15)';
      g.beginPath();
      g.roundRect(x, y, w, 38 * u, 7);
      g.fill();
      g.fillStyle = AMBER;
      g.fillText(cut(d.note, w - 20), x + 14, y + 25.5 * u);
      y += 58 * u;
    } else y += 8 * u;
    const foot = d.rep.length ? 62 * u : 0,
      high = (e) => {
        g.font = SANS(F, 500);
        return (28 + 29 * lines(e.title, cw).length + (figure(e) ? 25 : 0) + 23) * u;
      };
    let left = H - 26 - foot - y;
    const keep = new Set();
    for (const e of rank(d.ev)) {
      const h = high(e),
        last = keep.size === d.ev.length - 1;
      if (h > left - (last ? 0 : 26 * u)) break;
      keep.add(e);
      left -= h;
    }
    for (const e of d.ev) {
      if (!keep.has(e)) continue;
      const b = y + 17 * u,
        v = figure(e);
      g.font = MONO(18.5 * u);
      g.fillStyle = GREY;
      g.fillText(e.hour, x, b);
      const a = g.measureText(e.hour).width;
      bars(x + a + 12 * u, b, e, u);
      g.font = SANS(17.5 * u);
      g.fillText(e.c, x + a + 42 * u, b);
      g.fillStyle = INK;
      g.font = SANS(F, 500);
      const l = lines(e.title, cw);
      l.forEach((t, j) => g.fillText(t, x, b + (31 + 29 * j) * u));
      if (v) {
        g.font = MONO(17.5 * u);
        g.fillStyle = v[1];
        g.fillText(v[0], x, b + (31 + 29 * (l.length - 1) + 27) * u);
      }
      y += (28 + 29 * l.length + (v ? 25 : 0) + 23) * u;
    }
    if (keep.size < d.ev.length) {
      g.fillStyle = GREY;
      g.font = SANS(18 * u);
      g.fillText(`and ${d.ev.length - keep.size} more`, x, y + 16 * u);
    }
    if (d.rep.length) {
      const s = 28 * u,
        m = Math.floor((cw + 8) / (s + 8)),
        l = d.rep.slice(0, d.rep.length > m ? m - 1 : m);
      g.fillStyle = GREY;
      g.font = SANS(17 * u);
      g.fillText('Reports', x, H - 26 - s - 12 * u);
      l.forEach((b, j) => logo(g, b, x + j * (s + 8), H - 26 - s, s));
      if (l.length < d.rep.length) {
        g.font = MONO(15 * u);
        g.fillText(`+${d.rep.length - l.length}`, x + l.length * (s + 8), H - 26 - s * 0.3);
      }
    }
  });
  return c;
}

/** when it moves: a column of light for each hour of the day, then for each day of the week, against the average one. hours: 24 sizes from 00:00 UTC, days: 7 from Monday (1 is the average), sess(hour) → [name, colour] */
export function clockCard({ hours, days, sess }, tall) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    cell = 3,
    P = tall ? 40 : 34,
    w = Math.ceil(W / cell),
    h = Math.ceil(H / cell),
    S = document.createElement('canvas'),
    k = S.getContext('2d');
  S.width = w;
  S.height = h;
  const img = k.createImageData(w, h),
    px = new Uint32Array(img.data.buffer),
    f = tall ? 28 : 20,
    words = [];
  // one plot: its columns, the line of the average one, the figures over the three largest, the names under
  const plot = (list, x0, wide, y0, y1, names, each) => {
    const hi = Math.max(1.2, ...list.map((l) => l.v)),
      cw = Math.floor(wide / list.length / cell),
      T = Math.round(y1 / cell),
      room = T - Math.round(y0 / cell),
      X = Math.round(x0 / cell),
      big = [...list].sort((a, b) => b.v - a.v).slice(0, 3),
      av = Math.round(T - room / hi);
    for (let x = X; x < X + cw * list.length; x++) px[av * w + x] = 0xff3a3a3a;
    list.forEach((l, i) => {
      const a = X + i * cw + 1,
        b = X + (i + 1) * cw - 1,
        len = (l.v / hi) * room,
        C = shades(rgb(l.col), false),
        ribs = b - a > 12 ? 3 : 1,
        rib = (b - a) / ribs;
      for (let x = a; x < b; x++) {
        const q0 = flute(((x - a + 0.5) / rib) % 1, rib);
        for (let d = 0; d < len; d++) {
          const y = Math.round(T - len + d);
          if (y < 0 || y >= h) continue;
          const v = 4.3 * q0 * (0.14 + 0.86 * Math.exp(-d / (5 + len * 0.5))),
            q = (v | 0) + (v % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
          if (q) px[y * w + x] = C[Math.min(4, q)];
        }
      }
      const mid = (X + (i + 0.5) * cw) * cell,
        up = (T - len) * cell - 8,
        on = up > av * cell - 4 && up - f < av * cell;
      if (each || big.includes(l))
        words.push([
          `${l.v.toFixed(1)}×`,
          mid,
          on ? av * cell - 7 : up,
          big.includes(l) ? INK : GREY,
          Math.min(f, (cw * cell - 5) / 2.42),
        ]);
      if (names(i))
        words.push([names(i), mid, y1 + f * 1.5, GREY, each ? -Math.min(f + 1, (cw * cell) / 2.4) : f * 0.84]);
    });
    return { x: X * cell, cw: cw * cell, av: av * cell };
  };
  const H1 = hours.map((v, i) => ({ v, col: sess(i)[1], s: sess(i)[0] })),
    D1 = days.map((v) => ({ v, col: '#c9c9cf' })),
    foot = tall ? 104 : 84,
    top = tall ? 96 : 74,
    split = tall ? Math.round(H * 0.6) : H,
    gap = 64,
    hw = tall ? W - 2 * P : Math.round((W - 2 * P - gap) * 0.77);
  const A = plot(H1, P, hw, top, split - foot, (i) => (i % (tall ? 3 : 2) ? '' : `${String(i).padStart(2, '0')}:00`)),
    x1 = tall ? P : A.x + A.cw * 24 + gap;
  plot(
    D1,
    x1,
    W - P - x1,
    tall ? split + 118 : top,
    H - foot + (tall ? 30 : 0),
    (i) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
    true,
  );
  k.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(S, 0, 0, w * cell, h * cell);
  g.imageSmoothingEnabled = true;
  g.textAlign = 'center';
  for (const [t, x, y, col, fig] of words) {
    g.font = fig > 0 ? MONO(fig) : SANS(-fig);
    g.fillStyle = col;
    g.fillText(t, x, y);
  }
  g.textAlign = 'left';
  g.font = SANS(f + 1, 600);
  for (let i = 0; i < 24;) {
    let j = i;
    while (j < 24 && H1[j].s === H1[i].s) j++;
    const x = A.x + i * A.cw,
      y = split - foot + f * 2.1;
    g.fillStyle = H1[i].col;
    g.fillRect(x + 2, y, (j - i) * A.cw - 6, 3);
    if (g.measureText(H1[i].s).width < (j - i) * A.cw - 6) g.fillText(H1[i].s, x + 2, y + f * 1.45);
    i = j;
  }
  g.textAlign = 'left';
  const name = (t, of, x, y) => {
    g.font = SANS(f, 600);
    g.fillStyle = INK;
    g.fillText(t, x, y);
    x += g.measureText(t).width + f * 0.6;
    g.font = SANS(f);
    g.fillStyle = GREY;
    g.fillText(of, x, y);
  };
  name('Hour by hour', 'UTC, the line is an average hour', A.x + 2, tall ? 46 : 32);
  name('Day by day', tall ? 'the line is an average day' : '', x1 + 2, tall ? split + 62 : 32);
  return c;
}

/** one large account: its profit from its first day to now, above and below zero. w: /api/wallet */
export function walletCard({ w, base }, tall, { logo, money, up, dn }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    cell = tall ? 4 : 3,
    P = tall ? 40 : 34,
    F = tall ? 32 : 23,
    C = lightOn(g, W, H, cell),
    ox = Math.round(P / cell),
    n = Math.floor((W - 2 * P) / cell),
    top = Math.round((tall ? 190 : 122) / cell),
    h = Math.floor((H - (tall ? 130 : 84)) / cell) - top,
    at = heightOf(w),
    [t0, t1] = [w.pnl[0][0], w.pnl.at(-1)[0]],
    gain = (v) => `${v >= 0 ? '+' : ''}${money(v)}`,
    b = tall ? 74 : 52;
  lightProfit(C, [ox, top, n, h], w, { up: shades(rgb(up)), dn: shades(rgb(dn)), mid: shades(rgb(INK)) });
  C.lay();
  logo(g, base, P, b - F * 1.2, F * 1.6);
  g.font = SANS(F * 1.3, 600);
  g.fillStyle = INK;
  g.fillText('Its profit in all', P + F * 1.6 + 12, b);
  g.textAlign = 'right';
  g.fillStyle = w.made >= 0 ? up : dn;
  g.font = MONO(F * 1.3);
  g.fillText(gain(w.made), W - P, b);
  g.font = SANS(F * 0.95);
  for (const [[t, v], ink, y] of [
    ...(w.high[1] > 0 ? [[w.high, up, (top + at(w.high[1]) * h) * cell - 12]] : []),
    ...(w.low[1] < 0 ? [[w.low, dn, (top + at(w.low[1]) * h) * cell + F * 1.15]] : []),
  ]) {
    const [a, z] = [gain(v), `  on ${dayOf(t)}`],
      wa = g.measureText(a).width,
      half = (wa + g.measureText(z).width) / 2,
      x = Math.min(W - P - half, Math.max(P + half, P + ((t - t0) / (t1 - t0)) * n * cell)) - half;
    g.textAlign = 'left';
    g.fillStyle = ink;
    g.fillText(a, x, y);
    g.fillStyle = 'rgba(255,255,255,.72)';
    g.fillText(z, x + wa, y);
  }
  g.fillStyle = GREY;
  g.fillText(dayOf(t0), P, H - 18);
  g.textAlign = 'right';
  g.fillText(dayOf(t1), W - P, H - 18);
  g.textAlign = 'left';
  return c;
}

/** where the large accounts are liquidated on one asset, as on the Positions page: the price from left to right, the dollars gone at each price. lv: as lightEdge */
export function edgeCard({ base, lv, now }, tall, { logo, price, money, up, dn }) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    cell = tall ? 4 : 3,
    P = tall ? 40 : 34,
    F = tall ? 30 : 21,
    C = lightOn(g, W, H, cell),
    ox = Math.round(P / cell),
    w = Math.floor((W - 2 * P) / cell),
    top = Math.round((tall ? 170 : 104) / cell),
    h = Math.floor((H - (tall ? 190 : 122)) / cell) - top,
    x0 = ox * cell,
    y1 = (top + h) * cell,
    mid = (lv.lo + lv.hi) / 2;
  lightEdge(C, [ox, top, w, h], lv, { up: shades(rgb(up)), dn: shades(rgb(dn)), mid: shades(rgb(INK)) });
  C.lay();
  const d = F * 1.55,
    b = tall ? 66 : 48;
  logo(g, base, P, b - d * 0.76, d);
  g.font = SANS(F * 1.3, 600);
  g.fillStyle = INK;
  g.fillText(base, P + d + 12, b);
  const x = P + d + 28 + g.measureText(base).width;
  g.font = MONO(F);
  g.fillText(price(now), x, b);
  g.font = SANS(F * 0.95);
  g.fillStyle = GREY;
  g.fillText('longs liquidated', x0, top * cell - 10);
  g.textAlign = 'right';
  g.fillText('shorts liquidated', x0 + w * cell, top * cell - 10);
  g.textAlign = 'center';
  for (const p of EDGES) {
    const X = x0 + (((1 + p) * mid - lv.lo) / (lv.hi - lv.lo)) * w * cell,
      v = p ? goneBy(lv, p) : 0;
    g.fillStyle = 'rgba(255,255,255,.35)';
    g.fillRect(X - 0.5, y1 + 4, 1, 7);
    g.font = SANS(F, p ? 500 : 600);
    g.fillStyle = INK;
    g.fillText(p ? `${p < 0 ? '−' : '+'}${Math.round(Math.abs(p) * 100)}%` : 'now', X, y1 + F * 1.75);
    g.font = MONO(F * 0.9);
    g.fillStyle = GREY;
    g.fillText(price(p ? mid * (1 + p) : now), X, y1 + F * 3.05);
    if (p) {
      g.fillStyle = v ? (p < 0 ? up : dn) : GREY;
      g.fillText(v ? money(v) : 'none', X, y1 + F * 4.35);
    } else {
      g.font = SANS(F * 0.9);
      g.fillText('liquidated', X, y1 + F * 4.35);
    }
  }
  /* the largest of each side: how much, at what price, above its bar and on its own side of now */
  g.font = MONO(F * 0.9);
  for (const b of tallest(lv)) {
    const [v, at] = [money(b.usd), ` near ${price(b.price)}`],
      a = g.measureText(v).width,
      half = (a + g.measureText(at).width) / 2,
      L = b.side === 'longs',
      X = Math.min(
        x0 + (L ? w / 2 : w) * cell - (L ? 12 : 0) - half,
        Math.max(x0 + (L ? 0 : w / 2) * cell + (L ? 0 : 14) + half, x0 + b.at * w * cell),
      ),
      y = (top + h - b.high * (h - SKY)) * cell - 8;
    g.textAlign = 'left';
    g.fillStyle = L ? up : dn;
    g.fillText(v, X - half, y);
    g.fillStyle = 'rgba(255,255,255,.72)';
    g.fillText(at, X - half + a, y);
  }
  g.textAlign = 'left';
  return c;
}

/** what the light and the words of a picture are drawn with on an image: the colours of the page by name, as its dark theme has them */
const INKS = {
  '--fg': INK,
  '--fg2': '#c4c4cb',
  '--muted': GREY,
  '--line': 'rgba(255,255,255,.07)',
  '--line2': 'rgba(255,255,255,.2)',
  '--up': '#42e05e',
  '--dn': '#ff5f5f',
  '--pay-l': '#ff9f0a',
  '--pay-s': '#4da3ff',
};
/** a picture of pics.js at x, y in W × H: what is usual and the lines under its light, its words over it. icon(g, venue, x, y, d): the logo of a DEX */
function paint(g, pic, x, y, W, H, { u, cell, icon }) {
  const S = seat(pic, W, H, { u, cell }),
    w = Math.floor(W / cell),
    h = Math.floor(H / cell),
    Q = document.createElement('canvas'),
    k = Q.getContext('2d');
  Q.width = w;
  Q.height = h;
  const img = k.createImageData(w, h);
  S.draw({ w, h, px: new Uint32Array(img.data.buffer) }, (n) => shades(rgb(INKS[n] || INK)));
  k.putImageData(img, 0, 0);
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(255,255,255,.1)';
  for (const r of S.rects) g.fillRect(r.x, r.y, r.w, r.h);
  for (const l of S.lines) {
    if (l.dash) continue;
    g.fillStyle = INKS[l.ink] || GREY;
    g.fillRect(l.x, l.y, l.w, l.h);
  }
  g.imageSmoothingEnabled = false;
  g.drawImage(Q, 0, 0, w * cell, h * cell);
  g.imageSmoothingEnabled = true;
  g.setLineDash([5, 5]);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  for (const l of S.lines) {
    if (!l.dash) continue;
    g.beginPath();
    g.moveTo(l.x, l.y);
    g.lineTo(l.x + l.w, l.y);
    g.stroke();
  }
  g.setLineDash([]);
  for (const l of S.logos) icon(g, l.venue, l.x, l.y, l.d);
  g.textBaseline = 'middle';
  for (const t of S.words) {
    g.font = t.soft ? SANS(12.4 * u) : MONO(11.8 * u);
    g.textAlign = { l: 'left', c: 'center', r: 'right' }[t.to];
    g.fillStyle = INKS[t.ink] || GREY;
    g.fillText(t.t, t.x, t.y);
  }
  g.restore();
}
/** one signal: the picture of what it says; beside it what the price did a day after each of the last times. pic: signalpic.js · now, ch24: its price, and how far that is from yesterday ·
 *  after: as /api/past · fig: its figure · notes: a few [label, value, colour] when there is no history */
export function signalCard({ base, pic, now, ch24, after, fig, figOf, notes = [], pct, logo, icon, px: price }, tall) {
  const [W, H] = room(tall),
    [c, g] = sheet(W, H, '#000'),
    cell = tall ? 5 : 4,
    P = tall ? 40 : 34,
    F = tall ? 30 : 21,
    side = after?.n || notes.length,
    x1 = tall || !side ? W - P : Math.round(W * 0.62),
    y0 = tall ? 178 : 118,
    y1 = tall ? (side ? 840 : H - 40) : H - 26;
  // over it: the asset, its price, its day, and what the picture shows
  const d = F * 1.55,
    b = tall ? 62 : 46,
    wide = (t) => g.measureText(t).width;
  let x = P + d + 12;
  const say = (t, y, font, ink, gap = 0) => {
    g.font = font;
    g.fillStyle = ink;
    g.fillText(t, x, y);
    x += wide(t) + gap;
  };
  logo(g, base, P, b - d * 0.76, d);
  say(base, b, SANS(F * 1.3, 600), INK, 16);
  say(price(now), b, MONO(F), INK, 14);
  if (ch24 != null) {
    say(pct(ch24), b, MONO(F), ch24 >= 0 ? '#42e05e' : '#ff5f5f', 10);
    say('today', b, SANS(F), GREY);
  }
  x = P;
  const y = b + F * 2,
    where = pic.form === 'edge' ? ['on the left', 'on the right'] : ['above', 'below'];
  say(pic.title, y, SANS(F, 600), INK, 14);
  pic.key?.forEach(([t, i], k) => {
    say(t, y, SANS(F), INKS[pic.inks[i]], F * 0.28);
    say(where[i] + (k < pic.key.length - 1 ? ',' : ''), y, SANS(F), GREY, F * 0.35);
  });
  if (pic.note) say(pic.note, y, SANS(F), GREY);
  paint(g, pic, P, y0, x1 - P, y1 - y0, { u: F / 13, cell, icon });
  if (!side) return c;
  const sx = tall ? P : x1 + 54,
    sw = W - P - sx,
    sy = tall ? y1 + 130 : 46;
  if (after?.n) {
    g.fillStyle = INK;
    g.font = SANS(F * 1.12, 600);
    g.fillText(`A day later, the last ${after.n > 1 ? `${after.n} times` : 'time'}`, sx, sy);
    const L = after.list,
      top = Math.max(...L.map((v) => Math.abs(v[1])), 0.001),
      by = sy + F * 1.4,
      bh = tall ? 330 : H - 290,
      m = by + bh / 2,
      cw = Math.min(tall ? 92 : 44, sw / L.length);
    g.fillStyle = 'rgba(255,255,255,.2)';
    g.fillRect(sx, m, sw, 1);
    const Q = document.createElement('canvas'),
      q = Q.getContext('2d'),
      qw = Math.ceil((cw * L.length) / cell),
      qh = Math.ceil(bh / cell);
    Q.width = qw;
    Q.height = qh;
    const im = q.createImageData(qw, qh),
      pq = new Uint32Array(im.data.buffer),
      mid = qh >> 1,
      UP = shades(rgb('#42e05e')),
      DN = shades(rgb('#ff5f5f'));
    L.forEach(([, v], i) => {
      const a = Math.round((i * cw) / cell),
        e = Math.round(((i + 1) * cw) / cell) - 2,
        len = Math.max(1, (Math.abs(v) / top) * (mid - 2));
      for (let x = a; x < e; x++)
        for (let j = 0; j < len; j++) {
          const l = 4.3 * flute((x - a + 0.5) / (e - a), e - a) * (0.2 + 0.8 * Math.exp(-(len - j) / (4 + len * 0.5))),
            y = v >= 0 ? mid - 1 - j : mid + 1 + j,
            z = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
          if (z > 0 && y >= 0 && y < qh && x < qw) pq[y * qw + x] = (v >= 0 ? UP : DN)[Math.min(4, z)];
        }
    });
    q.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(Q, sx, by, qw * cell, qh * cell);
    g.imageSmoothingEnabled = true;
    const fy = by + bh + F * 2.5,
      big = tall ? 78 : 50;
    g.font = SANS(big, 600);
    g.fillStyle = INK;
    const two = sx + Math.min(sw * 0.46, big * 4.6);
    g.fillText(`${after.up} of ${after.n}`, sx, fy);
    g.fillStyle = Math.abs(after.mid) < 5e-4 ? INK : after.mid > 0 ? '#42e05e' : '#ff5f5f';
    g.fillText(pct(after.mid, 1), two, fy);
    g.font = SANS(F);
    g.fillStyle = GREY;
    g.fillText(after.up === 1 ? 'was up' : 'were up', sx, fy + F * 1.55);
    g.fillText('the middle one', two, fy + F * 1.55);
    g.fillText(
      after.any
        ? `Any day of these ${after.days}: up ${Math.round(after.any.up * 100)}% of the time`
        : `In ${after.days} days`,
      sx,
      fy + F * 3.3,
    );
  } else {
    const big = tall ? 150 : 104;
    g.font = SANS(big, 600);
    g.fillStyle = INK;
    const f = Math.min(big, (sw / wide(fig)) * big);
    g.font = SANS(f, 600);
    g.fillText(fig, sx - f * 0.03, sy + f * 0.86);
    g.font = SANS(F * 1.05);
    g.fillStyle = GREY;
    g.fillText(figOf, sx, sy + f * 0.86 + F * 2);
    const y = sy + f + F * 5,
      rh = tall ? 68 : 48;
    notes.slice(0, Math.floor((H - y - F * 0.4) / rh) + 1).forEach(([a, v, col], i) => {
      const b = y + i * rh;
      g.fillStyle = 'rgba(255,255,255,.1)';
      g.fillRect(sx, b - rh * 0.66, sw, 1);
      g.font = SANS(F * 1.05);
      g.fillStyle = GREY;
      g.fillText(a, sx, b);
      g.font = MONO(F * 1.02);
      g.fillStyle = col || INK;
      g.textAlign = 'right';
      g.fillText(v, W - P, b);
      g.textAlign = 'left';
    });
  }
  return c;
}
