// The light behind the card of a share image: the card's own picture, blurred and more vivid. Safari has no filters for canvases (the picture came out
// a second time, sharp, around its own card): there the blur is worked out on a small copy.
const SOFT = 70,
  VIVID = 1.6; // the blur in pixels of the canvas

export function glow(g, img, x, y, w, h, alpha) {
  g.save();
  g.globalAlpha = alpha;
  if ('filter' in g) {
    g.filter = `blur(${SOFT}px) saturate(${VIVID})`;
    g.drawImage(img, x, y, w, h);
  } else {
    const k = SOFT / g.getTransform().a / 4,
      m = 12 * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(
      blurred(img, Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k))),
      x - m,
      y - m,
      w + 2 * m,
      h + 2 * m,
    );
  }
  g.restore();
}
/** a copy of W × H pixels, blurred over four of them, with twelve more on each side for what spills over */
function blurred(img, W, H) {
  const sheet = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')];
  };
  let from = img,
    w = img.width,
    h = img.height; // halved step by step: in one step most of the picture would be skipped
  while (w > 2 * W && h > 2 * H) {
    const a = w >> 1,
      b = h >> 1,
      [c, q] = sheet(a, b);
    q.imageSmoothingQuality = 'high';
    q.drawImage(from, 0, 0, a, b);
    from = c;
    w = a;
    h = b;
  }
  const X = W + 24,
    Y = H + 24,
    [out, q] = sheet(X, Y);
  q.drawImage(from, 12, 12, W, H);
  const D = q.getImageData(0, 0, X, Y),
    d = D.data;
  let a = new Float32Array(d.length),
    b = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const o = d[i + 3] / 255;
    for (let j = 0; j < 3; j++) a[i + j] = d[i + j] * o;
    a[i + 3] = d[i + 3];
  }
  const bell = Array.from({ length: 25 }, (_, i) => Math.exp(-((i - 12) ** 2) / 32)),
    all = bell.reduce((s, v) => s + v, 0);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    b.fill(0);
    for (let y = 0; y < Y; y++)
      for (let x = 0; x < X; x++)
        for (let i = -12; i <= 12; i++) {
          const u = x + i * dx,
            v = y + i * dy;
          if (u < 0 || v < 0 || u >= X || v >= Y) continue;
          const f = bell[i + 12] / all,
            s = (v * X + u) * 4,
            t = (y * X + x) * 4;
          for (let j = 0; j < 4; j++) b[t + j] += a[s + j] * f;
        }
    [a, b] = [b, a];
  }
  for (let i = 0; i < d.length; i += 4) {
    const o = a[i + 3] / 255 || 1,
      c = [a[i] / o, a[i + 1] / o, a[i + 2] / o],
      l = 0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2];
    for (let j = 0; j < 3; j++) d[i + j] = l + (c[j] - l) * VIVID;
    d[i + 3] = a[i + 3];
  }
  q.putImageData(D, 0, 0);
  return out;
}
