// The app icons (public/icon-180, -192, -512.png), drawn from public/prism.svg on black. No dependency.
//   node tools/og/icons.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const pub = fileURLToPath(new URL('../../public/', import.meta.url)),
  FILL = 0.56,
  SS = 4; // the mark takes 56% of the width, so a round mask never cuts it
const shapes = [
  ...fs
    .readFileSync(`${pub}prism.svg`, 'utf8')
    .matchAll(
      /<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+) Z" fill="#(\w{6})" opacity="([\d.]+)"/g,
    ),
].map((m) => ({ p: m.slice(1, 7).map(Number), c: [0, 2, 4].map((i) => parseInt(m[7].slice(i, i + 2), 16)), a: +m[8] }));
if (!shapes.length) throw new Error('no shape read from prism.svg');
const xs = shapes.flatMap((s) => [s.p[0], s.p[2], s.p[4]]),
  ys = shapes.flatMap((s) => [s.p[1], s.p[3], s.p[5]]),
  x0 = Math.min(...xs),
  x1 = Math.max(...xs),
  y0 = Math.min(...ys),
  y1 = Math.max(...ys);
const inside = ([ax, ay, bx, by, cx, cy], x, y) => {
  const s = (px, py, qx, qy) => (x - qx) * (py - qy) - (px - qx) * (y - qy),
    a = s(ax, ay, bx, by),
    b = s(bx, by, cx, cy),
    c = s(cx, cy, ax, ay);
  return !((a < 0 || b < 0 || c < 0) && (a > 0 || b > 0 || c > 0));
};
const crcT = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const chunk = (type, data) => {
  const b = Buffer.concat([Buffer.from(type), data]);
  let c = 0xffffffff;
  for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
  const o = Buffer.alloc(b.length + 8);
  o.writeUInt32BE(data.length, 0);
  b.copy(o, 4);
  o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4);
  return o;
};
for (const n of [180, 192, 512]) {
  const k = (x1 - x0) / (n * FILL),
    ox = (x0 + x1) / 2 - (n / 2) * k,
    oy = (y0 + y1) / 2 - (n / 2) * k,
    raw = Buffer.alloc(n * (n * 3 + 1));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const px = [0, 0, 0];
      for (let j = 0; j < SS; j++)
        for (let i = 0; i < SS; i++) {
          const u = ox + (x + (i + 0.5) / SS) * k,
            v = oy + (y + (j + 0.5) / SS) * k;
          for (const s of shapes)
            if (inside(s.p, u, v)) {
              for (let c = 0; c < 3; c++) px[c] += s.c[c] * s.a;
              break;
            }
        }
      for (let c = 0; c < 3; c++) raw[y * (n * 3 + 1) + 1 + x * 3 + c] = Math.min(255, Math.round(px[c] / (SS * SS)));
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(n, 0);
  head.writeUInt32BE(n, 4);
  head[8] = 8;
  head[9] = 2;
  fs.writeFileSync(
    `${pub}icon-${n}.png`,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', head),
      chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
  console.log(`icon-${n}.png`, fs.statSync(`${pub}icon-${n}.png`).size, 'bytes');
}
