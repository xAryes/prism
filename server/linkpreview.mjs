// What X, Telegram or Discord shows when someone pastes a Prism link: a title and a sentence per page, and today's figures for a coin.
const px = (v) =>
  v.toLocaleString(
    'en-US',
    v >= 1000
      ? { maximumFractionDigits: 0 }
      : v >= 10
        ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
        : { maximumSignificantDigits: 4 },
  );
const usd = (v) => {
  const a = Math.abs(v || 0);
  return a >= 1e9
    ? `$${(a / 1e9).toFixed(2)}B`
    : a >= 1e6
      ? `$${(a / 1e6).toFixed(1)}M`
      : a >= 1e3
        ? `$${Math.round(a / 1e3)}K`
        : `$${Math.round(a)}`;
};
const pct = (v, d = 1) => {
  const x = (v * 100).toFixed(d);
  return +x === 0 ? '0%' : `${v > 0 ? '+' : '−'}${x.replace('-', '')}%`;
};

const PAGES = {
  '': [
    'Prism · the best perp DEXs, one screen',
    'Hyperliquid, Aster, Lighter, GRVT, Phoenix, Jupiter and nine more, added up live: prices, funding, open interest, order books, and what the large accounts hold. Free.',
  ],
  chart: ['Chart', 'Candles, the order books of every DEX added up, trades and liquidations.'],
  positions: [
    'Positions',
    'What the large accounts hold: who is long, who is short, where they came in and where they get liquidated.',
  ],
  wallets: [
    'Your wallets',
    'Your own positions by your public address: how far each is from its liquidation, and what its funding would cost on the other DEXs. Nothing to connect.',
  ],
  funding: [
    'Funding',
    'What longs and shorts pay, hour by hour, against what each asset usually pays, and what is left of a gap between two DEXs after fees.',
  ],
  stocks: [
    'Stocks',
    'Where the perps say Wall Street would open: every stock against its last close, the last weekends, the next reports.',
  ],
  when: ['When', 'The hours and days each asset moves the most, what is open now and what is due this week.'],
  map: ['Map', 'Every perp as a tile: the bigger the tile, the more money is in it. Green rose today, red fell.'],
  tape: ['Tape', 'Large orders and liquidations, as they happen.'],
  compare: ['Compare', 'One line per asset, with its price, funding and open interest on every DEX side by side.'],
  dexs: [
    'DEXs',
    'Who holds the open interest and who gained over a year, what a $10K order costs, fees, spreads and depth.',
  ],
  signals: ['Signals', 'What stands out right now: moves, funding, price gaps, flow and habits.'],
  predictions: ['Prediction markets', "What Polymarket traders give each outcome, next to the coin's perp price."],
};
const OLD = {
  carry: 'funding',
  flow: 'tape',
  insights: 'when',
  sessions: 'when',
  zones: 'when',
  network: 'dexs',
  venues: 'dexs',
  assets: 'compare',
  screener: 'signals',
  spot: '',
  markets: '',
  perps: '',
};

/** pathname, the assets of combined.assetStats() → { title, text, path } */
export function linkPreview(pathname, coins = []) {
  const coin = /^\/coin\/([A-Za-z0-9._-]{1,20})\/?$/.exec(pathname)?.[1]?.toUpperCase();
  if (coin) {
    const c = coins.find((x) => x.base === coin),
      path = `/coin/${coin}`;
    if (!c?.px)
      return {
        title: `${coin} on Prism`,
        text: `${coin} on every perp DEX, live: price, funding, open interest, order books, who is long and where they get liquidated. Free.`,
        path,
      };
    const day =
      c.fund == null || Math.abs(c.fund) * 24e4 < 0.5
        ? ''
        : ` ${c.fund > 0 ? 'Longs pay shorts' : 'Shorts pay longs'} $${(Math.abs(c.fund) * 24e4).toFixed(2)} a day on a $10K position.`;
    return {
      title: `${coin} ${px(c.px)}${c.ch24 == null ? '' : `, ${pct(c.ch24, 1)} today`} · Prism`,
      text: `${usd(c.oi)} of open positions on ${c.venues} DEX${c.venues > 1 ? 's' : ''}, ${usd(c.vol24)} traded in 24 hours.${day} Order books, who is long and what a trade costs, live.`,
      path,
    };
  }
  const s = pathname.replace(/^\/+/, '').split('/')[0].toLowerCase(),
    p = OLD[s] ?? (PAGES[s] ? s : ''),
    [title, text] = PAGES[p];
  return { title: p ? `${title} · Prism` : title, text, path: `/${p}` };
}
