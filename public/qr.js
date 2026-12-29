// A QR code of a short address, drawn here: byte mode, middle error correction, versions 1 to 6 (106 letters at most).
//   qrSvg('https://t.me/…')  →  an <svg>, black on white with the quiet border a camera needs
const EXP = [],
  LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 285;
}
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
const PLAN = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]]; // per version: letters of data, letters of correction per block, blocks
/** the correction letters of one block */
function remainder(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    g.forEach((c, j) => {
      next[j] ^= c;
      next[j + 1] ^= mul(c, EXP[i]);
    });
    g = next;
  }
  const r = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const f = r[i];
    if (f)
      g.forEach((c, j) => {
        r[i + j] ^= mul(c, f);
      });
  }
  return r.slice(data.length);
}
/** rows of 0 and 1 */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)],
    v = PLAN.findIndex((p) => p && bytes.length <= p[0] - 2);
  if (v < 0) return null;
  const [room, fix, blocks] = PLAN[v],
    bits = [];
  const put = (n, l) => {
    for (let i = l - 1; i >= 0; i--) bits.push((n >> i) & 1);
  };
  put(4, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
  const each = room / blocks,
    D = Array.from({ length: blocks }, (_, i) => data.slice(i * each, (i + 1) * each)),
    E = D.map((d) => remainder(d, fix)),
    all = [];
  for (let i = 0; i < each; i++) for (const d of D) all.push(d[i]);
  for (let i = 0; i < fix; i++) for (const e of E) all.push(e[i]);
  const n = 17 + 4 * v,
    M = Array.from({ length: n }, () => new Array(n).fill(null)),
    set = (y, x, b) => {
      if (y >= 0 && x >= 0 && y < n && x < n) M[y][x] = b ? 1 : 0;
    };
  // the three corners, the small square, the two dotted lines, the places kept for the format
  for (const [y, x] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ])
    for (let i = -1; i < 8; i++)
      for (let j = -1; j < 8; j++) {
        const r = Math.max(Math.abs(i - 3), Math.abs(j - 3));
        set(y + i, x + j, r !== 2 && r !== 4);
      }
  if (v > 1)
    for (let i = -2; i < 3; i++)
      for (let j = -2; j < 3; j++) set(n - 7 + i, n - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const spots = [[], []];
  for (let i = 0; i < 6; i++) spots[0].push([8, i]);
  spots[0].push([8, 7], [8, 8], [7, 8]);
  for (let i = 5; i >= 0; i--) spots[0].push([i, 8]);
  for (let i = 0; i < 7; i++) spots[1].push([n - 1 - i, 8]);
  for (let i = 7; i >= 0; i--) spots[1].push([8, n - 1 - i]);
  for (const l of spots) for (const [y, x] of l) set(y, x, 0);
  set(n - 8, 8, 1);
  // the letters, in pairs of columns from the right, up then down
  const free = [];
  for (let x = n - 1, up = true; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++)
      for (const c of [x, x - 1]) {
        const y = up ? n - 1 - i : i;
        if (M[y][c] == null) free.push([y, c]);
      }
    up = !up;
  }
  const flat = all.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1)),
    RULE = [
      (y, x) => (y + x) % 2,
      (y) => y % 2,
      (y, x) => x % 3,
      (y, x) => (y + x) % 3,
      (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2,
      (y, x) => ((y * x) % 2) + ((y * x) % 3),
      (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2,
      (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2,
    ];
  let best = null;
  for (let k = 0; k < 8; k++) {
    const q = M.map((r) => [...r]);
    free.forEach(([y, x], i) => {
      q[y][x] = (flat[i] || 0) ^ (RULE[k](y, x) === 0 ? 1 : 0);
    });
    let f = k << 10;
    for (let i = 14; i >= 10; i--) if ((f >> i) & 1) f ^= 0x537 << (i - 10);
    f = ((k << 10) | f) ^ 0x5412; // middle correction is 00 in the first two places
    for (const l of spots)
      l.forEach(([y, x], i) => {
        q[y][x] = (f >> (14 - i)) & 1;
      });
    const cost = weigh(q);
    if (!best || cost < best.cost) best = { cost, q };
  }
  return best.q;
}
/** how hard a drawing is to read: long runs, plain squares, false corners, too dark or too light */
function weigh(q) {
  const n = q.length;
  let s = 0,
    dark = 0;
  const lines = [...q, ...q.map((_, x) => q.map((r) => r[x]))];
  for (const l of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++)
      if (l[i] === l[i - 1]) run++;
      else {
        if (run > 4) s += run - 2;
        run = 1;
      }
    const t = l.join('');
    for (const w of ['10111010000', '00001011101']) for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) s += 40;
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      dark += q[y][x];
      if (y && x && q[y][x] === q[y - 1][x] && q[y][x] === q[y][x - 1] && q[y][x] === q[y - 1][x - 1]) s += 3;
    }
  return s + 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
}
export function qrSvg(text) {
  const q = qr(text);
  if (!q) return '';
  const n = q.length + 8;
  let d = '';
  q.forEach((r, y) => {
    for (let x = 0; x < r.length; x++)
      if (r[x]) {
        let w = 1;
        while (r[x + w]) w++;
        d += `M${x + 4} ${y + 4}h${w}v1h-${w}z`;
        x += w;
      }
  });
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`;
}
