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

const WAIT = 4500, // the longest a DEX is waited for
  MORE = 600; // once most of the volume has answered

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
    const entry = { until: Infinity },
      all = use.reduce((sum, m) => sum + m.vol24, 0);
    // One DEX that does not answer must not hold the chart: with most of the volume in, the others get a moment more.
    // The page asks again for what was missing. Older history is asked for once, so it waits for everyone.
    let got = 0,
      answers = 0,
      enough;
    const most = new Promise((ok) => (enough = ok)),
      arrived = (m, data) => {
        if (data?.source !== m.k || !data?.candles?.length) return;
        got += m.vol24;
        if (++answers >= Math.min(2, use.length) && got >= all * 0.6 && !end) enough();
      };
    const p = Promise.all(
      use.map(async (m) => {
        let timeout;
        try {
          const data = await Promise.race([
            read(m, tf, limit, end),
            new Promise((ok) => {
              timeout = setTimeout(ok, WAIT);
              most.then(() => {
                clearTimeout(timeout);
                timeout = setTimeout(ok, MORE);
              });
            }),
          ]);
          arrived(m, data);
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

// Fix the set at the latest recorded hour. A new recorder must not look like an increase in open interest.
// The Solana total is one input. A hole in any selected input leaves a hole in the pane.
export function recordedOi(parts) {
  const lines = parts.map((line) => new Map(line.filter(([, v]) => Number.isFinite(v) && v > 0)));
  let latest = -Infinity;
  for (const line of lines) for (const t of line.keys()) latest = Math.max(latest, t);
  const use = lines.filter((line) => line.has(latest));
  if (!use.length) return null;
  const pts = [...use[0].keys()]
    .filter((t) => use.every((line) => line.has(t)))
    .sort((a, b) => a - b)
    .map((t) => [t, use.reduce((sum, line) => sum + line.get(t), 0)]);
  return { src: 'same markets', step: 3600, recorded: true, pts };
}
