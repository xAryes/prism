// A signal as a mark, in place of its second sentence: who buys and who sells, how far from liquidation, where a rate stands among its own, or the day of the price.
// The sentence is beside the list, for the one picked.
import { scale, scaleX } from './insight.js';

const pc = (v) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`,
  tip = (s) => s.replace(/"/g, '&quot;');
/** two sides of one bar: what was bought, what was sold */
const sides = ([b, s]) =>
  `<span class="smk sides"><i class="b" style="width:${pc(b / (b + s))}"></i><i class="s"></i></span>`;
/** from the middle: above to the right, below to the left. full: the value that fills half of it */
const off = (v, full) => {
  const k = Math.sqrt(Math.min(1, Math.abs(v) / full)) / 2;
  return `<span class="smk off"><i style="left:${pc(v > 0 ? 0.5 : 0.5 - k)};width:${pc(k)}"></i></span>`;
};
/** how much of the way is left: the price now on the left, the liquidation where the line stops */
const left = (v, full) => `<span class="smk left"><i style="width:${pc(Math.abs(v) / full)}"></i></span>`;
/** a part of a whole */
const part = (v) => `<span class="smk part"><i style="width:${pc(v)}"></i></span>`;

/** s: the signal · c: its line of /api/coins · day(base, way) → the SVG of its price over 24 hours, in the colour of the signal */
export function markOf(s, c, day) {
  switch (s.kind) {
    case 'whales':
    case 'burst':
      return s.sides ? sides(s.sides) : '';
    case 'edge':
      return left(s.value, 0.06);
    case 'fall':
      return s.part > 0 ? part(s.part) : '';
    case 'premium':
      return off(s.value, 0.1);
    case 'gap':
      return off(s.value, 0.02);
    case 'fund':
    case 'flip':
      return scale(c?.fr?.p, {
        hot: 'var(--pay-l)',
        cold: 'var(--pay-s)',
        tip: tip('Its funding among its own last three weeks'),
      });
    case 'busy':
      return scaleX(s.value, { tip: tip('Its volume: a usual day is in the middle') });
    case 'oi': // the line is the price, not the open interest: it keeps its own direction
      return s.base ? day(s.base, null) : '';
    default:
      return s.base ? day(s.base, s.tone === 'up' ? 1 : s.tone === 'dn' ? -1 : null) : '';
  }
}
