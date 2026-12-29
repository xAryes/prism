// What leverage does to a position: where the venue closes it by force, and how often the price went that far lately.
// Pure functions, they run in Node for the checks.

/** Distance to the liquidation price, as a fraction of the entry price. A venue steps in while half of the margin its highest
 *  leverage (`cap`) asks for is left: Phoenix, Bullet and Pacifica publish that rule, the others are close to it. */
export function liqDist(lev, cap, long) {
  const keep = 1 / (2 * Math.max(cap || 0, lev)),
    d = (1 / lev - keep) / (long ? 1 - keep : 1 + keep);
  return Math.max(0, d);
}

/** For every candle on record: how far the price then went against a position opened there and held `hours`. Only holds that
 *  are over count. Sorted from the smallest move to the worst. candles: [{ time (s), open, high, low }], oldest first */
export function worstMoves(candles, long, hours) {
  const n = candles.length,
    span = hours * 3600,
    out = [],
    q = [];
  let j = 0;
  if (n < 2) return out;
  const end = candles[n - 1].time + (candles[n - 1].time - candles[n - 2].time),
    v = (i) => (long ? candles[i].low : -candles[i].high);
  for (let i = 0; i < n; i++) {
    const t = candles[i].time;
    if (t + span > end) break;
    // the lowest low (or highest high) of the hold, kept in a queue as the window slides
    while (j < n && candles[j].time < t + span) {
      while (q.length && v(q[q.length - 1]) >= v(j)) q.pop();
      q.push(j);
      j++;
    }
    while (q[0] < i) q.shift();
    const o = candles[i].open;
    if (o > 0) out.push(Math.max(0, long ? 1 - candles[q[0]].low / o : candles[q[0]].high / o - 1));
  }
  return out.sort((a, b) => a - b);
}

/** the share of those positions that went at least `dist` against */
export function shareHit(sorted, dist) {
  let lo = 0,
    hi = sorted.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] < dist) lo = m + 1;
    else hi = m;
  }
  return sorted.length ? (sorted.length - lo) / sorted.length : null;
}
