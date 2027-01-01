// Headlines against the price: a line of what it did while they came out, with a dot for each, and what it did in the hour after.
// Pure: bars and headlines in, numbers and SVG out. app.js puts it beside the chart and on the page of an asset.
import { esc } from './format.js';

const HOUR = 3600_000;
/** how far back the line goes for these headlines: a little before the first, never under six hours nor over four days */
export function reach(list, now = Date.now()) {
  const first = Math.min(...list.map((a) => a.at)),
    span = Math.min(96 * HOUR, Math.max(6 * HOUR, (now - first) * 1.06));
  return { from: now - span, tf: span <= 15 * HOUR ? '5m' : '15m', limit: span <= 15 * HOUR ? 200 : 400 };
}
/** the price at a moment (ms): along the bar it falls in. null outside the bars */
export function priceAt(bars, t) {
  const s = t / 1000,
    i = bars.findLastIndex((b) => b.time <= s);
  if (i < 0) return null;
  const b = bars[i],
    step = i ? b.time - bars[i - 1].time : bars[1] ? bars[1].time - b.time : 300;
  if (s > b.time + step * 1.5) return null; // a hole, or after the last bar
  return b.open + (b.close - b.open) * Math.min(1, (s - b.time) / step);
}
/** each headline with the move of the hour after it, null while that hour is not over. big: at least twice what the asset does in an ordinary hour of these bars, and 0.4% */
export function followed(list, bars, now = Date.now()) {
  if (!bars?.length) return list.map((a) => ({ a, hour: null, big: false }));
  const all = [];
  for (let t = bars[0].time * 1000; t + HOUR <= now; t += HOUR / 2) {
    const p = priceAt(bars, t),
      q = priceAt(bars, t + HOUR);
    if (p && q) all.push(Math.abs(q / p - 1));
  }
  all.sort((x, y) => x - y);
  const far = Math.max(0.004, 2 * (all[all.length >> 1] || 0));
  return list.map((a) => {
    const p = priceAt(bars, a.at),
      q = a.at + HOUR <= now ? priceAt(bars, a.at + HOUR) : null,
      hour = p && q ? q / p - 1 : null;
    return { a, hour, big: hour != null && Math.abs(hour) >= far };
  });
}
/** the line and its dots, w × h px. A dot has the colour of the hour after it when that hour moved far, else it is plain */
export function priceLine(F, bars, { w, h, from, now = Date.now() }) {
  const B = (bars || []).filter((b) => b.time * 1000 >= from);
  if (B.length < 3 || w < 60) return '';
  const lo = Math.min(...B.map((b) => b.close)),
    hi = Math.max(...B.map((b) => b.close)),
    pad = 6,
    x = (t) => pad + ((t - from) / (now - from)) * (w - 2 * pad),
    y = (p) => h - pad - ((p - lo) / (hi - lo || 1)) * (h - 2 * pad),
    each = Math.max(1, Math.floor(B.length / (w / 2))),
    pts = B.filter((_, i) => i % each === 0 || i === B.length - 1),
    line = pts.map((b, i) => `${i ? 'L' : 'M'}${x(b.time * 1000).toFixed(1)} ${y(b.close).toFixed(1)}`).join(''),
    end = x(pts.at(-1).time * 1000).toFixed(1),
    // where the line as it is drawn stands at a moment: a dot is on it, not beside it
    on = (t) => {
      const j = pts.findIndex((b) => b.time * 1000 >= t),
        b = pts[j < 0 ? pts.length - 1 : j],
        a = pts[j - 1];
      return y(a ? a.close + (b.close - a.close) * ((t / 1000 - a.time) / (b.time - a.time)) : b.close);
    };
  const dots = F.map(({ a, hour, big }, i) => {
    if (priceAt(bars, a.at) == null || a.at < from) return '';
    const c = big ? (hour > 0 ? 'up' : 'dn') : '';
    return `<g data-i="${i}" class="${c}"><line x1="${x(a.at).toFixed(1)}" x2="${x(a.at).toFixed(1)}" y1="0" y2="${h}"/><circle cx="${x(a.at).toFixed(1)}" cy="${on(a.at).toFixed(1)}" r="${big ? 4 : 3}"/><rect x="${(x(a.at) - 5).toFixed(1)}" y="0" width="10" height="${h}"><title>${esc(a.title)}</title></rect></g>`;
  });
  // the newest last, over the others; those that moved the price over all
  const order = dots.map((d, i) => [F[i].big ? 1 : 0, -i, d]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return `<svg class="nw-line" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><pattern id="nwDot" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0h2v2h-2zM3 3h2v2h-2z"/></pattern><linearGradient id="nwFade" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient><mask id="nwMask"><rect width="${w}" height="${h}" fill="url(#nwFade)"/></mask></defs><path class="f" mask="url(#nwMask)" d="${line}L${end} ${h}L${x(pts[0].time * 1000).toFixed(1)} ${h}Z"/><path d="${line}"/>${order.map((d) => d[2]).join('')}</svg>`;
}
