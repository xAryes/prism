// What the words of the market mean: one plain sentence each, in this list only, so that every page says the same.
// tips.js shows them where a word stands, search.js finds them, help.js lists them. Pure, so it can be checked in Node.
// id: [the word, what it means, the page where it is seen best, the other ways a page writes it]
export const WORDS = {
  perp: [
    'Perp',
    'A contract that follows the price of an asset and has no end date. You can hold it for a rise or for a fall.',
    'markets',
    ['perps', 'perpetual', 'perpetuals', 'future', 'futures'],
  ],
  long: ['Long', 'A position that gains when the price rises.', 'positions', ['longs']],
  short: ['Short', 'A position that gains when the price falls.', 'positions', ['shorts']],
  oi: [
    'Open interest',
    'The value of every position open now. It grows when people come in and shrinks when they leave.',
    'markets',
    ['oi'],
  ],
  funding: [
    'Funding',
    'What longs and shorts pay each other to hold a position. Above zero, longs pay shorts.',
    'carry',
    ['funding rate', 'funding rates'],
  ],
  liq: [
    'Liquidation',
    'A position closed by force, because its loss has used up most of the money behind it.',
    'flow',
    ['liquidations', 'liquidated', 'liquidated at', 'liq. at', 'to liquidation'],
  ],
  flow: [
    'Taker flow',
    'What was bought minus what was sold by those who trade at once, without waiting for their price.',
    'flow',
    ['taker', 'takers', 'bought minus sold', 'net flow'],
  ],
  cvd: [
    'CVD',
    'Bought minus sold at once, added up since the chart begins. It rises while buyers are in more of a hurry.',
    'chart',
    ['cumulative volume delta', 'volume delta'],
  ],
  basis: [
    'Basis',
    'How far the perp trades from the price of the asset itself. Above zero, the perp is dearer.',
    'markets',
    ['premium'],
  ],
  spread: ['Spread', 'The gap between the best price to buy at and the best price to sell at.', 'assets', []],
  depth: [
    'Depth',
    'The orders waiting close to the price. The more there are, the less a large trade moves it.',
    'assets',
    ['liquidity', 'market depth'],
  ],
  slippage: [
    'Slippage',
    'What a large trade loses because it takes the next prices of the order book too.',
    'assets',
    ['price impact', 'impact'],
  ],
  bps: ['Basis point', 'A hundredth of a percent: 100 of them are 1%.', 'assets', ['bps', 'bp', 'basis points']],
  leverage: [
    'Leverage',
    'A position larger than the money behind it. At 10×, a move of about 10% the wrong way loses all of it.',
    'positions',
    ['margin'],
  ],
  whale: [
    'Large accounts',
    'The accounts of Hyperliquid with $500K open or more. Prism calls them whales.',
    'positions',
    ['large account', 'whale', 'whales'],
  ],
  rsi: [
    'RSI',
    'How one-sided the last moves were, from 0 to 100. Over 70 the price rose a lot, under 30 it fell a lot.',
    'screener',
    ['relative strength'],
  ],
};
const BY = new Map();
for (const [id, [word, , , also]] of Object.entries(WORDS))
  for (const w of [word, ...also]) BY.set(w.toLowerCase(), id);

/** the word a label is about: "Open interest", "Funding /h", "Liquidated, 1h", "Depth ±1%" · null when it is not one of the list */
export function wordIn(label) {
  const t = String(label || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.length > 40) return null;
  return BY.get(t) || BY.get(t.replace(/\s*([,/±(].*|\d+ ?(m|h|d|min)\b.*)$/, '').trim()) || null;
}
/** the class of a label that has its meaning one tap away, or nothing */
export const dotted = (label) => (wordIn(label) ? ' wd' : '');
