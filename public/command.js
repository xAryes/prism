// What a line typed in the search asks for beyond a name. Pure, so it can be checked in Node.
//   "sol 4h"           → { kind: 'chart', coin: 'SOL', tf: '4h' }
//   "btc 50k", "sol +5%", "eth > 2,000" → { kind: 'alert', coin, value }
//   "long sol 10k", "short btc"        → { kind: 'cost', coin, long, usd }
//   "sol funding"     → { kind: 'funding', coin }
// `find(word)` gives a coin's ticker for a ticker or a name, or null; `price(coin)` its price now; `level(text, price)` reads a level.
export function parseCommand(text, { find, price, level, tfs }) {
  const ws = String(text || '')
    .trim()
    .replace(/([<>=@])/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (ws.length < 2 || ws.length > 6) return null;
  let coin = null,
    side = null,
    tf = null,
    rest = [];
  for (const w of ws) {
    const l = w.toLowerCase();
    if (l === 'long' || l === 'buy') side = true;
    else if (l === 'short' || l === 'sell') side = false;
    else if (
      ['alert', 'chart', 'at', 'above', 'below', 'over', 'under', 'when', 'reaches', 'of', 'a', 'on', 'in'].includes(l)
    )
      continue;
    else if (!coin && find(w)) coin = find(w);
    else rest.push(w);
  }
  if (!coin || rest.length > 1) return null;
  const r = rest[0];
  if (side != null) {
    if (!r) return { kind: 'cost', coin, long: side, usd: null };
    const usd = level(r, null);
    return usd >= 1 && usd <= 1e9 ? { kind: 'cost', coin, long: side, usd } : null;
  }
  if (!r) return null;
  if (/^(fund|funding|rate)$/i.test(r)) return { kind: 'funding', coin };
  const t = tfs.find((x) => x === r || x === r.toLowerCase() || (r === r.toUpperCase() && r.toLowerCase() === x));
  if (t) return { kind: 'chart', coin, tf: t };
  const p = price(coin),
    v = p > 0 ? level(r, p) : NaN;
  return v > p * 0.2 && v < p * 5 && v !== p ? { kind: 'alert', coin, value: v } : null;
}
