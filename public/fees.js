// What a trade costs on each DEX of Solana: the taker rate of the lowest tier, in basis points (0.01%), as the DEX itself
// publishes it. The others send theirs with each market. Read on 24 December 2026, and again on the 28th:
//   Phoenix   perp-api.phoenix.trade/v1/view/exchange/markets, takerFee per market (currencies pay a tenth)
//   Pacifica  pacifica.gitbook.io/docs/trading-on-pacifica/trading-fees, tier 1
//   Bulk      docs.bulk.trade/bulk-exchange/fees, tier 1; stocks, commodities and currencies pay a flat reduced rate
//   Bullet    docs.bullet.xyz/exchange/trading/fees: no trading fee, 5% kept on each funding payment
//   Jupiter   docs.jup.ag/user-docs/trade/perps/fees, pool markets: a flat fee, and a price impact fee that grows with size
//   GM Trade  docs.gmtrade.xyz/about/trading_fees_and_rebates: the rate of a trade that pushes longs and shorts apart, less when it brings them closer
const BPS = {
  phoenix: { '': 3.5, FX: 0.35 },
  pacifica: { '': 4 },
  bullet: { '': 0 },
  jupiter: { '': 6 },
  bulk: { '': 3.5, Stocks: 1.5, Commodities: 1.5, FX: 1.5 },
  gmtrade: { '': 6, Stocks: 2.4, Commodities: 2.4, FX: 1.2 },
};
/** one trade, as a fraction of its size; null for a venue we have no figure for */
export function takerFee(venue, group) {
  const f = BPS[venue];
  return f ? (f[group] ?? f['']) / 1e4 : null;
}

// Jupiter fills at the oracle price whatever the size and charges for the size instead: a whole basis point for every started
// `step` dollars, more once one order moves the last minute's balance past `edge`, never over 1% with the flat fee.
const JUP = {
  SOL: { step: 375e3, edge: 1e6, exp: 1.25 },
  ETH: { step: 750e3, edge: 5e5, exp: 1.35 },
  BTC: { step: 1.5e6, edge: 7.5e5, exp: 1.25 },
};
/** basis points added to one trade of this size on a pool; null when the venue does not say */
export function poolImpact(venue, base, usd) {
  const j = venue === 'jupiter' && JUP[base];
  if (!j) return null;
  return Math.min(94, Math.ceil(usd / j.step) + (usd > j.edge ? Math.ceil((usd / j.edge) ** j.exp) : 0));
}
/** Bullet keeps 5% of every funding payment: whoever pays gives 105%, whoever receives gets 95% */
export const fundingCut = (venue, paying) => (venue === 'bullet' ? (paying ? 1.05 : 0.95) : 1);
