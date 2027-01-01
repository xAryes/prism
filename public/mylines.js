// Your positions on the chart of their asset: a line at the entry, a line at the liquidation. Drawn on a canvas of their own, over the chart: the shared images are made of the
// chart's canvases, so a position is never in one.
import { px, pct } from './format.js';

const OVER = new WeakMap(), // the chart's element → its canvas
  FONT = '500 11px "Geist Mono", ui-monospace, monospace',
  HALF = 9;
/** What to draw. l: [{ side, e, liq, off, past, wallet, ago: "12 min" when it was read long ago }] · y(price) → its height on the chart, or null · H: the height of the plot, top: where the words of the chart end → [{ y, text, kind: 'entry' | 'liq', line }], line: false for what is out of sight and only said at the edge */
export function marksOf(l, y, H, { top = 8, slim = false } = {}) {
  const out = [];
  for (const p of l.slice(0, 6)) {
    const who = slim ? '' : p.wallet ? `${p.wallet}, ${p.side}: ` : `Your ${p.side}: `,
      e = y(p.e),
      q = p.liq > 0 && !p.past ? y(p.liq) : null,
      word = (s) => `${who ? who + s.toLowerCase() : s}${p.ago ? `, ${p.ago} ago` : ''}`;
    if (e != null && e > 1 && e < H - 1) out.push({ y: Math.round(e), text: word(`Entry ${px(p.e)}`), kind: 'entry', line: true });
    if (q == null) continue;
    if (q > 1 && q < H - 1) out.push({ y: Math.round(q), text: word(`Liquidated at ${px(p.liq)}`), kind: 'liq', line: true });
    else if (Math.abs(p.off) < 0.5)
      out.push({ y: q <= 1 ? top + HALF + 2 : H - HALF - 5, text: `${q <= 1 ? '↑' : '↓'} ${word(`Liquidated at ${px(p.liq)}`)}, ${pct(p.off, 1)}`, kind: 'liq', line: false });
  } // prettier-ignore
  return out;
}
/** of(base) → what is held of it · on(): the switch · ink(name) → a CSS colour. → called by each chart after it has drawn itself */
export const createLines =
  ({ of, on, ink }) =>
  ({ host, plotW, plotH, base, compact, y, top }) => {
    const l = base && !compact && on() ? of(base) : [];
    let c = OVER.get(host);
    if (!l.length && !c) return;
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'mw-lines';
      host.append(c);
      OVER.set(host, c);
    }
    const k = devicePixelRatio || 1,
      W = Math.round(plotW * k),
      H = Math.round(plotH * k);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      c.style.width = `${plotW}px`;
      c.style.height = `${plotH}px`;
    }
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, plotW, plotH);
    if (!l.length) return;
    const [fg, bg, liq] = ['--fg', '--bg', '--liq'].map(ink),
      seats = [];
    g.font = FONT;
    g.textBaseline = 'middle';
    for (const m of marksOf(l, y, plotH, { top, slim: plotW < 480 })) {
      const c1 = m.kind === 'liq' ? liq : fg,
        w = g.measureText(m.text).width + 16;
      // the first place from the left no other label has, clear of the words in the corner of the chart
      let x = m.line && m.y < top + HALF ? plotW * 0.32 : 8;
      for (const s of seats) if (Math.abs(s.y - m.y) < HALF * 2 + 2 && x < s.x + s.w + 4) x = s.x + s.w + 6;
      if (x + w > plotW - 8) x = Math.max(8, plotW - 8 - w);
      seats.push({ x, w, y: m.y });
      g.strokeStyle = g.fillStyle = c1;
      if (m.line) {
        g.lineWidth = 1;
        g.setLineDash(m.kind === 'liq' ? [2, 3] : [7, 4]);
        g.beginPath();
        g.moveTo(0, m.y + 0.5);
        g.lineTo(plotW, m.y + 0.5);
        g.stroke();
        g.setLineDash([]);
      }
      g.fillStyle = bg;
      g.beginPath();
      g.roundRect(x + 0.5, m.y - HALF + 0.5, w, HALF * 2, 4);
      g.fill();
      g.stroke();
      g.fillStyle = c1;
      g.fillText(m.text, x + 8, m.y + 1);
    }
  };
