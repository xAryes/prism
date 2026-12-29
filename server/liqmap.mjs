// Estimated liquidation levels (a liquidation heatmap). Venues don't publish where positions get liquidated,
// so this is a model, the same idea as the public heatmaps:
//  - every candle opens positions in proportion to its volume, a little more on the side the candle moved,
//  - those positions use a spread of common leverages; each venue's own maximum counts for its share of the open interest,
//  - each position sits at its liquidation price until price trades through it, then it is gone,
//  - the levels still standing are scaled so they add up to the real open interest of the asset,
//  - the large accounts are not guessed: their real liquidation prices take the place of their part of the model.
// Output: a grid (one column per candle, one row per price bin) of how much would be liquidated at each price
// at that time, plus the levels standing now, longs below price and shorts above.

const LEVS = [
  [5, 0.14],
  [10, 0.28],
  [20, 0.24],
  [25, 0.12],
  [50, 0.14],
  [100, 0.08],
];
const BINS = 120;

/** [[open interest, highest leverage], …] for a coin's markets; one that does not publish its maximum follows the highest known one */
export function capsOf(ms) {
  const known = ms.map((m) => m.maxLev).filter((x) => x > 0),
    rest = known.length ? Math.max(...known) : 50;
  return ms.filter((m) => m.oi > 0).map((m) => [m.oi, m.maxLev > 0 ? m.maxLev : rest]);
}

// `weights` is the traded volume per candle on the DEX that leads the asset, used where it exists, so pool venues and thin books still get a
// real activity shape; `longBias` is the part of the open interest that is long, as the pools publish it (an order book is always half and half).
// known: { all, list: [[price, $, 1 long | −1 short, entry], …] }, the accounts whose liquidation price is public and what they hold in all, both sides.
export function liqModel(
  candles,
  { oiTotal, caps = [[1, 50]], bins = BINS, weights = null, longBias = null, known = null } = {},
) {
  if (!candles?.length || candles.length < 20) return null;
  const last = candles[candles.length - 1].close;
  // price range: the candles' range, widened to show levels up to ~12% away, but never absurd
  let lo = Math.min(...candles.map((c) => c.low)),
    hi = Math.max(...candles.map((c) => c.high));
  lo = Math.max(last * 0.8, Math.min(lo, last * 0.88));
  hi = Math.min(last * 1.2, Math.max(hi, last * 1.12));
  const step = (hi - lo) / bins,
    binOf = (p) => Math.floor((p - lo) / step);
  const all = caps.reduce((a, [oi]) => a + oi, 0) || 1,
    top = Math.max(...caps.map(([, c]) => c), 1);
  let levs = LEVS.map(([l, w]) => [l, (w * caps.reduce((a, [oi, c]) => a + (c >= l ? oi : 0), 0)) / all]).filter(
    ([, w]) => w > 0,
  );
  if (!levs.length) levs = [[top, 1]]; // nothing above 3 or 4 times: everyone sits at the maximum
  const wsum = levs.reduce((a, [, w]) => a + w, 0);
  // open positions: [liqPrice, notional, side]
  const noVol = !candles.some((c) => c.volume > 0); // pool venues publish no volume: weight candles equally
  let open = [];
  const grid = [];
  for (const c of candles) {
    // positions liquidated by this candle's range
    open = open.filter((p) => (p[2] > 0 ? c.low > p[0] : c.high < p[0]));
    const ref = weights?.get(c.time),
      vol = ref > 0 ? ref : c.volume > 0 ? c.volume : noVol ? 1 : 0;
    if (vol) {
      const base = longBias != null ? Math.min(0.68, Math.max(0.32, longBias)) : 0.5;
      const up = c.close >= c.open,
        longShare = base + (up ? 0.06 : -0.06),
        entry = (c.open + c.close) / 2;
      for (const [L, w] of levs) {
        const n = (vol * w) / wsum;
        open.push([entry * (1 - 0.9 / L), n * longShare, 1]);
        open.push([entry * (1 + 0.9 / L), n * (1 - longShare), -1]);
      }
    }
    // older positions close by themselves over time: decay what is standing
    for (const p of open) p[1] *= 0.985;
    const col = new Float32Array(bins);
    for (const [px, n] of open) {
      const b = binOf(px);
      if (b >= 0 && b < bins) col[b] += n;
    }
    grid.push(col);
  }
  // scale: what stands now adds up to the real open interest
  const standing = open.reduce((a, p) => a + p[1], 0) || 1,
    guessed = oiTotal && known ? Math.max(0, 1 - known.all / (2 * oiTotal)) : 1, // a contract open has a long and a short
    k = (oiTotal ? oiTotal / standing : 1) * guessed;
  let max = 0;
  for (const col of grid) for (let i = 0; i < bins; i++) col[i] *= k;
  // a known one stands since the price was last at its entry, and never from before the price last went through it
  const real = [];
  for (const [p, usd, side, entry] of (oiTotal && known?.list) || []) {
    const b = binOf(p);
    if (b < 0 || b >= bins) continue;
    real.push([b, usd, side]);
    let i = candles.length - 1;
    while (i > 0) {
      const c = candles[i - 1];
      if ((side > 0 ? c.low <= p : c.high >= p) || (c.low <= entry && c.high >= entry)) break;
      i--;
    }
    for (; i < candles.length; i++) grid[i][b] += usd;
  }
  for (const col of grid) for (const v of col) if (v > max) max = v;
  const now = { longs: new Array(bins).fill(0), shorts: new Array(bins).fill(0) };
  for (const [px, n, side] of open) {
    const b = binOf(px);
    if (b >= 0 && b < bins) (side > 0 ? now.longs : now.shorts)[b] += n * k;
  }
  for (const [b, usd, side] of real) (side > 0 ? now.longs : now.shorts)[b] += usd;
  // the biggest clusters within reach
  const clusters = (arr, side) =>
    arr
      .map((v, i) => ({ price: lo + (i + 0.5) * step, usd: v, side }))
      .filter((x) => x.usd > 0)
      .sort((a, b) => b.usd - a.usd)
      .slice(0, 3);
  return {
    lo,
    hi,
    bins,
    step,
    max,
    times: candles.map((c) => c.time),
    // one byte per cell: 0..255 of the grid's maximum, columns in candle order
    cells: Buffer.from(
      Uint8Array.from(
        grid.flatMap((col) => Array.from(col, (v) => Math.min(255, Math.round(Math.sqrt(v / (max || 1)) * 255)))),
      ),
    ).toString('base64'),
    now: { longs: now.longs.map((v) => Math.round(v)), shorts: now.shorts.map((v) => Math.round(v)) },
    top: { longs: clusters(now.longs, 'long'), shorts: clusters(now.shorts, 'short') },
    last,
    oiTotal,
    inputs: { volume: weights ? 'cross-checked' : noVol ? 'none' : 'solana', longBias },
  };
}
