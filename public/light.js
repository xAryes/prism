// The light of the start screen, for the pages that draw their figures with it: small square cells, five shades of a colour, an 8×8 ordered
// dither between two shades. Nothing is blurred and nothing is a gradient, so it stays sharp at any size.
export const BAYER = (() => {
  let m = [[0]];
  for (let n = 1; n < 8; n *= 2)
    m = Array.from({ length: n * 2 }, (_, y) =>
      Array.from(
        { length: n * 2 },
        (_, x) =>
          4 * m[y % n][x % n] +
          [
            [0, 2],
            [3, 1],
          ][y < n ? 0 : 1][x < n ? 0 : 1],
      ),
    );
  return Float32Array.from(m.flat(), (v) => (v + 0.5) / 64);
})();
export const clamp = (x) => Math.max(0, Math.min(1, x)),
  mix = (a, b, k) => a + (b - a) * k,
  out3 = (x) => 1 - (1 - clamp(x)) ** 3,
  in3 = (x) => clamp(x) ** 3;
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const ink = ([r, g, b]) => ((255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0,
  toward = (c, to, k) => c.map((v, i) => mix(v, to[i], k));
/** nothing, faint, half, the colour itself, a touch stronger: as whole pixels of an ImageData */
export function shades(c, light) {
  const paper = light ? [247, 247, 245] : [0, 0, 0];
  return [
    null,
    toward(paper, c, light ? 0.3 : 0.26),
    toward(paper, c, 0.6),
    c,
    toward(c, light ? [20, 20, 24] : [255, 255, 255], light ? 0.25 : 0.42),
  ].map((t) => (t ? ink(t) : 0));
}
/** round glass, u = 0 → 1 across one rib of `cells` cells: darker at the joints, one thin reflection. Too narrow to be seen as glass: flat */
export const flute = (u, cells) =>
  cells < 3
    ? 1
    : cells < 5
      ? u < 1 / cells
        ? 0.62
        : 1
      : 0.46 + 0.54 * Math.sin(Math.PI * u) ** 0.7 + (u > 0.08 && u < 0.08 + 1.2 / cells ? 0.22 : 0);
/** a canvas of w × h cells, each `cell` px wide, and its pixels */
export function cells(canvas, w, h, cell) {
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  canvas.style.width = `${w * cell}px`;
  canvas.style.height = `${h * cell}px`;
  const g = canvas.getContext('2d'),
    img = g.createImageData(w, h);
  return { w, h, px: new Uint32Array(img.data.buffer), show: () => g.putImageData(img, 0, 0) };
}
/** no movement wanted by whoever set the computer up that way */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
