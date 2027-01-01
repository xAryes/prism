import { blend } from '../public/blend.js';

// Ask at most six distinct DEXs, stopping at 95% of the volume with at least three prices for comparison if possible.
export function sources(rows, native) {
  const eligible = rows.filter((r) => native(r.venue) && r.vol24 > 0).sort((a, b) => b.vol24 - a.vol24);
  const by = new Map();
  for (const r of eligible) if (!by.has(r.venue)) by.set(r.venue, r);
  const target = [...by.values()].reduce((v, r) => v + r.vol24, 0) * 0.95;
  const use = [];
  let sum = 0;
  for (const m of by.values()) {
    use.push(m);
    sum += m.vol24;
    if (use.length === 6 || (use.length >= 3 && sum >= target)) break;
  }
  return use;
}

export function combine(parts, total, limit) {
  const buckets = new Map(),
    keys = [];
  for (const [m, data] of parts) {
    if (data?.source !== m.k) continue; // a pool can show a different DEX's candles
    const unit = m.mult || 1;
    let prev;
    for (const c of data.candles) {
      if (!Number.isSafeInteger(c.time) || !(c.volume > 0) || !Number.isFinite(c.volume)) continue;
      const { open, high, low, close, volume } = c;
      if (
        ![open, high, low, close].every((x) => Number.isFinite(x) && x > 0) ||
        low > Math.min(open, close) ||
        high < Math.max(open, close)
      )
        continue;
      if (
        prev &&
        prev.open === open &&
        prev.high === high &&
        prev.low === low &&
        prev.close === close &&
        prev.volume === volume
      )
        continue;
      if (!prev) keys.push(m.k);
      prev = c;
      if (!buckets.has(c.time)) buckets.set(c.time, new Map());
      buckets
        .get(c.time)
        .set(m.k, { open: open / unit, high: high / unit, low: low / unit, close: close / unit, volume });
    }
  }
  const candles = [];
  for (const [time, by] of [...buckets].sort((a, b) => a[0] - b[0])) {
    const bar = blend([...by.values()], candles.at(-1)?.close);
    if (bar) candles.push({ time, ...bar });
  }
  const seed = [...(buckets.get(candles.at(-1)?.time) || [])].map(([k, c]) => [k, c.volume]);
  return { candles: candles.slice(-limit), keys, seed, total };
}

// Individual reads already share Prism's candle cache and host queues. Also coalesce requests for the same blend.
export function assetCandles(native, read, now = Date.now) {
  const cache = new Map();
  return (rows, tf, limit, end, blocked, cached = () => false) => {
    const use = sources(rows, native),
      total = new Set(rows.map((r) => r.venue)).size;
    const key = JSON.stringify([use.map((m) => [m.k, m.mult]).sort(), total, tf, limit, end]);
    const hit = cache.get(key);
    if (hit?.until > now()) return hit.p;
    if (!use.length) return combine([], total, limit);
    const misses = use.filter((m) => !cached(m)).length;
    if (misses && blocked(misses)) return;
    const entry = { until: Infinity };
    const p = Promise.all(
      use.map(async (m) => {
        let timeout;
        try {
          const data = await Promise.race([
            read(m, tf, limit, end),
            new Promise((ok) => {
              timeout = setTimeout(ok, 4500);
            }),
          ]);
          return [m, data];
        } catch {
          return [m, null];
        } finally {
          clearTimeout(timeout);
        }
      }),
    ).then((parts) => {
      const result = combine(parts, total, limit);
      if (parts.some(([m, data]) => data?.source !== m.k || !data?.candles?.length)) result.partial = true;
      entry.until = now() + (result.partial ? 3000 : end ? 300000 : 15000);
      return result;
    });
    entry.p = p;
    cache.set(key, entry);
    if (cache.size > 120) cache.delete(cache.keys().next().value);
    return p;
  };
}

// No forward fill. Each sample is the sum of the markets recorded in that hour, including the single Solana total.
export function recordedOi(parts) {
  const by = new Map();
  for (const line of parts)
    for (const [t, v] of line) {
      if (Number.isFinite(v) && v > 0) by.set(t, (by.get(t) || 0) + v);
    }
  const pts = [...by].sort((a, b) => a[0] - b[0]);
  return pts.length ? { src: 'hourly', step: 3600, recorded: true, pts } : null;
}
