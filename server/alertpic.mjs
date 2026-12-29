// The picture that goes with a message on Telegram: the last hours of a price as light, in the cells and shades of the start screen (public/light.js),
// and the level that was watched as a line of dots. A PNG of a few colours written here, without a library, in a few milliseconds.
import zlib from 'node:zlib';
import { BAYER, clamp, flute, rgb, shades } from '../public/light.js';

const W = 200,
  H = 100,
  CELL = 6,
  RIB = 7,
  UP = '#42e05e',
  DOWN = '#ff5a52';
const rgbOf = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];
const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 'latin1');
  data.copy(b, 8);
  b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
};
/** cells: w × h numbers, each one a colour of the palette [[r, g, b], …] → PNG, every cell `k` pixels wide */
function png(cells, w, h, k, palette) {
  const line = w * k + 1,
    raw = Buffer.alloc(line * h * k);
  let o = 0;
  for (let y = 0; y < h; y++) {
    const from = o;
    o++;
    for (let x = 0; x < w; x++) {
      raw.fill(cells[y * w + x], o, o + k);
      o += k;
    }
    for (let i = 1; i < k; i++) {
      raw.copy(raw, o, from, from + line);
      o += line;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w * k, 0);
  head.writeUInt32BE(h * k, 4);
  head[8] = 8;
  head[9] = 3;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('PLTE', Buffer.from(palette.flat())),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** pts: [[time, price], …] oldest first; level: a price, or null; up: which way it is told. Null with too little to draw */
export function pricePicture(pts, { level = null, up = true } = {}) {
  const P = pts.filter(([t, p]) => t > 0 && p > 0);
  if (P.length < 8) return null;
  const t0 = P[0][0],
    span = P.at(-1)[0] - t0;
  if (!(span > 0)) return null;
  // the price at each column: the last one known at that time
  const at = new Float64Array(W),
    pad = 6,
    x1 = W - 14;
  let j = 0;
  for (let x = 0; x < x1; x++) {
    const t = t0 + (x / (x1 - 1)) * span;
    while (j < P.length - 1 && P[j + 1][0] <= t) j++;
    const n = P[j + 1];
    at[x] = n && n[0] > P[j][0] ? P[j][1] + (n[1] - P[j][1]) * clamp((t - P[j][0]) / (n[0] - P[j][0])) : P[j][1];
  }
  const all = [...at.subarray(0, x1)];
  let hi = Math.max(...all),
    lo = Math.min(...all);
  const room = Math.max(hi - lo, hi * 0.002);
  if (level > 0 && level < hi + room * 1.2 && level > lo - room * 1.2) {
    hi = Math.max(hi, level);
    lo = Math.min(lo, level);
  } else level = null;
  const tall = Math.max(hi - lo, hi * 0.002),
    Y = (p) => Math.round(pad + (H - 1 - pad * 2.2) * (1 - (p - lo) / tall)),
    C = shades(rgb(up ? UP : DOWN), false),
    palette = [[0, 0, 0], ...C.slice(1).map(rgbOf), [255, 255, 255], [118, 118, 126]],
    cells = new Uint8Array(W * H);
  let was = Y(at[0]);
  for (let x = 0; x < x1; x++) {
    const y = Y(at[x]),
      f = x / (x1 - 1),
      glass = flute(((x % RIB) + 0.5) / RIB, RIB),
      age = 0.3 + 0.7 * f ** 1.3;
    for (let q = Math.min(y, was) + 1; q < H; q++) {
      const deep = clamp((q - y) / (H - y)),
        l = 2.9 * age * glass * (1 - deep) ** 1.7,
        n = (l | 0) + (l % 1 > BAYER[((q & 7) << 3) + (x & 7)] ? 1 : 0);
      if (n) cells[q * W + x] = Math.min(3, n);
    }
    for (let q = Math.min(y, was); q <= Math.max(y, was); q++) cells[q * W + x] = f > 0.86 ? 4 : 3;
    was = y;
  }
  if (level != null) {
    const y = Y(level);
    for (let x = 0; x < W; x++) if (x % 4 < 2 && cells[y * W + x] < 3) cells[y * W + x] = 6;
  }
  // where it is now
  const y = Y(at[x1 - 1]);
  for (let a = -3; a <= 3; a++)
    for (let b = -3; b <= 3; b++) {
      const d = Math.hypot(a, b),
        i = (y + a) * W + x1 - 1 + b;
      if (y + a < 0 || y + a >= H || x1 - 1 + b >= W) continue;
      if (d < 1.6) cells[i] = 5;
      else if (d < 3.4) cells[i] = d < 2.5 ? 0 : 2;
    }
  return png(cells, W, H, CELL, palette);
}
