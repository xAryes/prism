// Who is behind a large order, and what it did to what they hold. Hyperliquid names the account of every trade: it is asked what it holds right after.
// Lighter says with the trade what its account held just before. Elsewhere nobody knows.
import { hl } from './exchanges/hl.mjs';
import { num } from './util.mjs';

export const ASK = 200_000; // dollars: the orders of Hyperliquid whose account is looked at
/** What an order did. was, is: the position before and after, in coins, below zero when short · px: its price → { kind, side, usd: what is held now } */
export function didOf(was, is, px, q) {
  const none = (v) => Math.abs(v) < q * 0.02;
  return {
    kind: none(was)
      ? 'opened'
      : none(is)
        ? 'closed'
        : was > 0 !== is > 0
          ? 'turned'
          : Math.abs(is) > Math.abs(was)
            ? 'added'
            : 'cut',
    side: (none(is) ? was : is) > 0 ? 'long' : 'short',
    usd: none(is) ? 0 : Math.round(Math.abs(is) * px),
  };
}
/** t: an order of the Tape. null when it cannot be known */
export async function holds(t) {
  if (t.venue !== 'hyperliquid' || !t.a || t.usd < ASK) return null;
  const dex = t.sym.includes(':') ? t.sym.split(':')[0] : '',
    d = await hl({ type: 'clearinghouseState', user: t.a, ...(dex ? { dex } : {}) }, 2),
    is = num(d.assetPositions?.find((x) => x.position.coin === t.sym)?.position.szi) || 0;
  return didOf(is - (t.side === 'buy' ? t.q : -t.q), is, t.p, t.q);
}
