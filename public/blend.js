// Price agreement gets one vote per DEX. Dollars break ties and weight the surviving prices.
const near = (x, y) => Math.max(x, y) <= Math.min(x, y) * 1.01;
const mean = (rows, field) => {
  let sum = 0,
    weight = 0;
  for (const r of rows) {
    sum += r[field] * r.volume;
    weight += r.volume;
  }
  return sum / weight;
};
function agree(rows, field, last) {
  if (rows.length < 2) return rows;
  const sorted = rows.map((r) => r[field]).sort((a, b) => a - b);
  const n = sorted.length;
  const mid = (sorted[Math.floor(n / 2)] + sorted[Math.floor((n - 1) / 2)]) / 2;
  if (n > 2 || near(...sorted)) {
    const common = rows.filter((r) => near(r[field], mid));
    if (common.length) return common;
  }
  // Two prices far apart, or an even split without a centre. Don't drop the bar on a market-wide move.
  const close = rows.filter((r) => near(r[field], last));
  return close.length ? close : [rows.reduce((a, b) => (a.volume >= b.volume ? a : b))];
}
export function blend(rows, last) {
  if (!rows.length) return null;
  const good = agree(agree(rows, 'open', last), 'close', last);
  const volume = rows.reduce((v, r) => v + r.volume, 0);
  if (good.length === 1) return { ...good[0], volume, n: 1 };
  const open = mean(good, 'open'),
    close = mean(good, 'close');
  // Allow half an ordinary candle's range, at least 1%. Lower median so one spike cannot widen a two-book test.
  const ranges = good.map((r) => (r.high - r.low) / r.open).sort((a, b) => a - b);
  const tolerance = Math.max(0.01, ranges[Math.floor((good.length - 1) / 2)] / 2);
  const extremum = (field) => {
    const values = good.map((r) => r[field]).sort((a, b) => a - b);
    const mid = values[Math.floor((values.length - (field === 'high' ? 1 : 0)) / 2)];
    const side = good.filter(
      (r) =>
        Math.abs(r[field] - mid) <= mid * tolerance ||
        good.some((other) => other !== r && near(r[field], other[field])),
    );
    return mean(side, field);
  };
  return {
    open,
    high: Math.max(open, close, extremum('high')),
    low: Math.min(open, close, extremum('low')),
    close,
    volume,
    n: good.length,
  };
}

// Quotes arrive already in single coins. Only trades add dollars. At the next boundary start the weights afresh.
export function liveBlend(keys, seed, step, since) {
  const weights = new Map(seed),
    sources = new Set(keys),
    quotes = new Map();
  let time = since,
    rejected;
  return {
    keys,
    // A theme change or a switch to Full chart should resume from the trades already seen.
    remember(data, bar) {
      const tail = data.candles.at(-1);
      if (tail.time > bar.time || bar.time !== time) return;
      if (data.partial && data.keys !== keys) data.keys = [...new Set([...data.keys, ...keys])].slice(0, 6);
      if (tail.time < bar.time) {
        data.candles.push({ ...bar });
        data.seed = [...weights];
        return;
      }
      // A refill can arrive behind the tape. Keep the live close, the full range, and the weights matching the volume.
      tail.high = Math.max(tail.high, bar.high);
      tail.low = Math.min(tail.low, bar.low);
      tail.close = bar.close;
      tail.n = bar.n ?? tail.n;
      if (tail.volume <= bar.volume) {
        tail.volume = bar.volume;
        data.seed = [...weights];
      }
    },
    trade(t) {
      const k = t.venue + ':' + t.sym;
      if (!Number.isFinite(t.t) || !sources.has(k) || !(t.usd > 0) || !Number.isFinite(t.usd) || t.t / 1000 < time)
        return;
      if (t.t / 1000 >= time + step) {
        weights.clear();
        time += Math.floor((t.t / 1000 - time) / step) * step;
      }
      weights.set(k, (weights.get(k) || 0) + t.usd);
    },
    read(get, last, now = Date.now()) {
      const rows = [];
      let volume = 0;
      for (const [k, weight] of weights) {
        const mid = get(k)?.mid;
        volume += weight;
        if (!Number.isFinite(mid) || mid <= 0) continue;
        if (quotes.get(k)?.mid !== mid) quotes.set(k, { mid, at: now });
        if (now - quotes.get(k).at < 120000) rows.push({ close: mid, volume: weight });
      }
      const good = agree(rows, 'close', last);
      if (!good.length) return null;
      const close = mean(good, 'close');
      // Don't let one isolated quote move a multi-book chart across a gap. A second traded bar can confirm the move.
      if (rows.length === 1 && keys.length > 1 && last && !near(close, last)) {
        if (!rejected || !near(close, rejected.close)) rejected = { time, close };
        if (rejected.time === time) return null;
      }
      rejected = null;
      return { time, close, volume, n: good.length };
    },
  };
}

// For a wide candle take its last measurement. For fine candles leave the time between measurements empty.
export function samples(bars, points, step) {
  let j = 0;
  return bars.map(({ time }) => {
    let v = null;
    while (j < points.length && points[j][0] < time + step) {
      if (points[j][0] >= time) v = points[j][1];
      j++;
    }
    return v;
  });
}
