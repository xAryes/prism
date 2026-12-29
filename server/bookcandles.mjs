// What traded in each candle on Solana's order books, for one coin. The pools publish no volume, and a single book can be quiet: the books added
// up tell when a market was busy. The volume profile of a chart and the estimate of the liquidation levels are weighted with it.
import { markets, leadOf } from './store.mjs';

/** candles(venue, sym, tf, n) and names: given by index.mjs. Pacifica allows few candle calls: it is asked only when no other book lists the coin.
 *  → { candles: [{ time, open, high, low, close, volume in dollars }], source: "Phoenix and Bulk" } or null. Prices are those of one coin, on the busiest book. */
export async function bookCandles(base, tf, n, { candles, books, name }) {
  const all = [...markets.values()].filter((m) => m.base === base && books(m.venue) && (m.vol24 || 0) > 0),
    rest = all.filter((m) => m.venue !== 'pacifica'),
    ms = (rest.length ? rest : all).sort((a, b) => b.vol24 - a.vol24);
  const got = (
    await Promise.all(
      ms.map(async (m) => {
        try {
          const l = (await candles(m.venue, m.sym, tf, n)).candles;
          return l?.some((c) => c.volume > 0) ? { m, l } : null;
        } catch {
          return null;
        }
      }),
    )
  ).filter(Boolean);
  if (!got.length) return null;
  const lead = leadOf(got.map((x) => x.m)) || got[0].m,
    first = got.find((x) => x.m === lead),
    k = lead.mult || 1,
    vol = new Map();
  for (const { l } of got) for (const c of l) if (c.volume > 0) vol.set(c.time, (vol.get(c.time) || 0) + c.volume);
  const names = got.map((x) => name(x.m.venue)),
    source = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return {
    candles: first.l.map((c) => ({
      time: c.time,
      open: c.open / k,
      high: c.high / k,
      low: c.low / k,
      close: c.close / k,
      volume: vol.get(c.time) || 0,
    })),
    source,
  };
}
/** The part of the open positions that is long, 0 to 1. On an order book every long has its short: half. A pool takes the other side itself and
 *  publishes both. Weighted by open interest. */
export function longPart(ms) {
  let w = 0,
    s = 0;
  for (const m of ms) {
    if (!(m.oi > 0)) continue;
    const both = (m.oiLong || 0) + (m.oiShort || 0);
    w += m.oi;
    s += m.oi * (both > 0 ? m.oiLong / both : 0.5);
  }
  return w ? s / w : null;
}
