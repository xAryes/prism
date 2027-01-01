// One price per coin. The exchange with the most dollars must not get to decide what counts as a bad price.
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
  if (n === 2 && !near(...sorted)) {
    // With no majority, trust a price near the previous close only. Two different wicks have only their overlap in common.
    if (field === 'high' || field === 'low') return rows.filter((r) => r[field] === sorted[field === 'high' ? 0 : 1]);
    return rows.filter((r) => near(r[field], last));
  }
  const mid = (sorted[Math.floor(n / 2)] + sorted[Math.floor((n - 1) / 2)]) / 2;
  return rows.filter((r) => near(r[field], mid));
}
export function blend(rows, last, multiple) {
  const active = rows.filter((r) => !r.frozen);
  const good = agree(agree(active, 'open', last), 'close', last);
  // A lone feed returning after a hole cannot establish a discontinuity on a multi-DEX chart.
  if (multiple && good.length === 1 && last && !near(good[0].open, last)) return null;
  if (!good.length) return null;
  const open = mean(good, 'open'),
    close = mean(good, 'close');
  const extremum = (field) => {
    const side = agree(good, field);
    if (multiple && side.length === 1 && good.length === 1) {
      const body = field === 'high' ? Math.max(open, close) : Math.min(open, close);
      if (!near(side[0][field], body)) return body;
    }
    return side.length ? mean(side, field) : close;
  };
  return {
    open,
    high: Math.max(open, close, extremum('high')),
    low: Math.min(open, close, extremum('low')),
    close,
    volume: rows.reduce((v, r) => v + r.volume, 0),
    n: good.length,
  };
}

// Quotes arrive already in single coins. Only trades add dollars. At the next boundary start the weights afresh.
export function liveBlend(keys, seed, step, since) {
  const weights = new Map(seed),
    sources = new Set(keys),
    quotes = new Map();
  let time = since;
  return {
    keys,
    // A theme change or a switch to Full chart should resume from the trades already seen.
    remember(data, bar) {
      const tail = data.candles.at(-1);
      if (tail.time > bar.time || (tail.time === bar.time && tail.volume > bar.volume)) return;
      if (tail.time === bar.time) data.candles.pop();
      data.candles.push({ ...bar });
      data.seed = [...weights];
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
      if (!good.length || (good.length === 1 && keys.length > 1 && last && !near(good[0].close, last))) return null;
      return { time, close: mean(good, 'close'), volume, n: good.length };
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
