// Our classification of every listed asset: a group (Crypto, Stocks, Commodities, FX) and a category inside it.
// Assigned by hand; an asset nobody has placed yet follows the class Phoenix publishes for it (learnClass), else Other.
import { WHAT, kindSays } from './about.mjs';

const C = {
  Majors: 'BTC ETH SOL BNB XRP',
  'Layer 1 & 2':
    'ADA AVAX SUI NEAR TRX XLM ICP TIA MON MEGA XPL ARB STRK ZK LTC BCH ETC FIL GRAM DOT APT OP CC HBAR SEI ZORA BERA MNT ATOM ALGO POL KAS INIT VET STX ZIL CKB CFX DYM SOON FOGO PI INJ',
  Solana: 'JUP JTO RAY PUMP MET METADAO ORCA ORE SKR 2Z BP KMNO WET',
  DeFi: 'AAVE UNI CRV LDO ENA ONDO MORPHO AERO HYPE ASTER LIT DRV CHIP WLFI GMX PENDLE AVNT VAR EDGE XTEN FF CFG CAP CLO RIVER TRADOOR CT BASED BTW O LAB STRN ETHFI RUNE SKY SYRUP MAGMA BEL BANANA EVAA',
  Infrastructure:
    'LINK PYTH W ZRO QNT TRB EIGEN AR SIGN ID DIA AT ZKC ICNT BLESS BAT TWT GWEI TRUTH POWER ARX PIEVERSE',
  AI: 'TAO VIRTUAL FET RENDER KAITO WLD VVV NMR PEARL ARIA GRASS SKYAI',
  'Gaming & NFT': 'SAND GALA MAGIC SUPER ACE PIXEL NOT CATI PLAY BIGTIME BEAM AKE APE ME BIRB BEAT COLLECT FIGHT',
  'Exchange coins': 'OKB BGB WBT CRO GT KCS LEO MX HT',
  Memes:
    'DOGE BONK PEPE SHIB WIF FARTCOIN PENGU TRUMP PIPPIN USELESS ANSEM STONK PONS BOME MELANIA PURR CASHCAT JELLYJELLY 4 LONGXIA SPX POPCAT',
  Privacy: 'ZEC XMR DASH NIGHT ZAMA',
  'Before the IPO': 'OPENAI ANDURIL KRAK POLY KLSH',
  'Recent IPOs': 'ANT SPCX CBRS UNITREE MINIMAX ZHIPU',
  Tech: 'AAPL MSFT GOOGL META AMZN NFLX ORCL IBM CSCO DELL NET CRWD PANW PLTR SNOW CRM FTNT WDC BB BB.US',
  'AI infrastructure': 'NBIS CRWV SHAZ LITE COHR AAOI ZHONGJI',
  Semiconductors:
    'NVDA AMD TSM AVGO ASML AMAT QCOM INTC MU MRVL KLAC ARM TXN SNDK SKHY SKHYNIX SAMSUNG CRDO KIOXIA CXMT GIGADEV AXTI',
  'Crypto stocks': 'COIN MSTR HOOD CRCL IREN BNC BMNR PURRDAT STRC',
  Consumer: 'TSLA BABA COST GPRO',
  Finance: 'BAC JPM MA BRKB OPEN',
  Health: 'LLY MRNA HIMS',
  Industry: 'RKLB BE USAR CRML BOT',
  Indices: 'SP500 NDX DJI RUT JP225 KR200 HK50',
  ETFs: 'SPY QQQ TLT URNM SOXL SOXS SMH KRE EWY EWJ EWZ KORU TQQQ SQQQ UVXY DRAM MUU SNXX MVLL MSTU ANUU ANDD',
  Metals: 'GOLD SILVER COPPER PLATINUM PALLADIUM ALUMINIUM NICKEL LEAD ZINC PAXG XAUT',
  Energy: 'WTIOIL BRENTOIL NATGAS',
  FX: 'EURUSD GBPUSD USDJPY AUDUSD NZDUSD USDCHF USDCAD USDMXN USDKRW',
};
export const GROUPS = {
  Crypto: [
    'Majors',
    'Layer 1 & 2',
    'Solana',
    'DeFi',
    'Infrastructure',
    'AI',
    'Memes',
    'Gaming & NFT',
    'Privacy',
    'Exchange coins',
  ],
  Stocks: [
    'Tech',
    'AI infrastructure',
    'Semiconductors',
    'Crypto stocks',
    'Consumer',
    'Finance',
    'Health',
    'Industry',
    'Other stocks',
    'Recent IPOs',
    'Before the IPO',
    'Indices',
    'ETFs',
  ],
  Commodities: ['Metals', 'Energy'],
  FX: ['FX'],
};
const CAT = new Map();
for (const [cat, list] of Object.entries(C)) for (const b of list.split(' ')) CAT.set(b, cat);
const GROUP_OF = new Map();
for (const [g, cats] of Object.entries(GROUPS)) for (const c of cats) GROUP_OF.set(c, g);

// a listing nobody has placed yet still lands in the right group: Phoenix publishes a class (and "etf", "fx" tags) per asset
const LEARNT = new Map();
export function learnClass(base, cls, tags = []) {
  if (CAT.has(base)) return;
  const cat = tags.includes('fx')
    ? 'FX'
    : tags.includes('etf')
      ? 'ETFs'
      : cls === 'equities'
        ? 'Other stocks'
        : cls === 'commodities'
          ? /OIL|GAS/.test(base)
            ? 'Energy'
            : 'Metals'
          : tags.includes('meme')
            ? 'Memes'
            : tags.includes('solana')
              ? 'Solana'
              : null;
  if (cat) LEARNT.set(base, cat);
}
export function classify(base) {
  const cat = TOLD.get(base) || CAT.get(base) || LEARNT.get(base) || 'Other';
  return { cat, group: GROUP_OF.get(cat) || 'Crypto' };
}
// an asset none of our lists knows: its kind comes from the DEXs that trade it (c coin, s stock, m commodity, f currency pair), its category from their tag.
// It also settles a ticker our list gives to something else (OPEN the coin, not the share).
const TOLD = new Map(),
  OURS = new Set(['PAXG', 'XAUT']),
  TAG = {
    l1: 'Layer 1 & 2',
    defi: 'DeFi',
    ai: 'AI',
    meme: 'Memes',
    game: 'Gaming & NFT',
    infra: 'Infrastructure',
    etf: 'ETFs',
    pre: 'Before the IPO',
  }; // OURS: gold in token form is a coin for a DEX, and gold for everybody else
export function learnKind(base, cls, tag) {
  if (OURS.has(base)) return;
  const now = CAT.get(base) || LEARNT.get(base),
    group = now && GROUP_OF.get(now);
  if (group && { c: 'Crypto', s: 'Stocks', m: 'Commodities', f: 'FX' }[cls] === group) return;
  const cat =
    cls === 's'
      ? TAG[tag] || 'Other stocks'
      : cls === 'm'
        ? /OIL|GAS/.test(base)
          ? 'Energy'
          : 'Metals'
        : cls === 'f'
          ? 'FX'
          : TAG[tag] || 'Other';
  TOLD.set(base, cat);
}

// Full names. Phoenix's list fills most at start (learnName); these cover the rest.
const NAMES = new Map(
  Object.entries({
    '2Z': 'DoubleZero',
    ASTER: 'Aster',
    BCH: 'Bitcoin Cash',
    BONK: 'Bonk',
    BRENTOIL: 'Brent crude',
    ICP: 'Internet Computer',
    KAITO: 'Kaito',
    LDO: 'Lido DAO',
    NATGAS: 'Natural gas',
    NDX: 'Nasdaq 100',
    PAXG: 'PAX Gold',
    PENGU: 'Pudgy Penguins',
    PEPE: 'Pepe',
    PIPPIN: 'Pippin',
    PLATINUM: 'Platinum',
    SAMSUNG: 'Samsung Electronics',
    SHIB: 'Shiba Inu',
    SKHYNIX: 'SK hynix',
    SP500: 'S&P 500',
    SPY: 'S&P 500 ETF',
    INIT: 'Initia',
    STRK: 'Starknet',
    STRN: 'Saturn',
    TIA: 'Celestia',
    TRUMP: 'Official Trump',
    UNITREE: 'Unitree Robotics',
    URNM: 'Uranium miners ETF',
    USELESS: 'Useless Coin',
    WIF: 'dogwifhat',
    BOME: 'Book of Meme',
    MELANIA: 'Official Melania',
    APE: 'ApeCoin',
    GMX: 'GMX',
    GRAM: 'Gram (ex Toncoin)',
    DOT: 'Polkadot',
    PALLADIUM: 'Palladium',
    AUDUSD: 'Australian dollar',
    NZDUSD: 'New Zealand dollar',
    USDCHF: 'Swiss franc',
    USDCAD: 'Canadian dollar',
    USDMXN: 'Mexican peso',
    USDKRW: 'South Korean won',
    WLFI: 'World Liberty Financial',
    XMR: 'Monero',
    ZK: 'ZKsync',
    DRAM: 'Memory chip ETF',
    XTEN: 'Extended',
    BNC: 'BNB Standard',
    SOXL: 'Semiconductor 3x ETF',
    WTIOIL: 'WTI crude',
    APT: 'Aptos',
    OP: 'Optimism',
    CC: 'Canton',
    HBAR: 'Hedera',
    SEI: 'Sei',
    ZORA: 'Zora',
    BERA: 'Berachain',
    MNT: 'Mantle',
    KMNO: 'Kamino',
    W: 'Wormhole',
    PYTH: 'Pyth Network',
    PENDLE: 'Pendle',
    AVNT: 'Avantis',
    VAR: 'Variational',
    EDGE: 'edgeX',
    KRE: 'US regional banks ETF',
    EWY: 'South Korea ETF',
    KORU: 'South Korea 3x ETF',
    SHAZ: 'SharonAI',
    QQQ: 'Nasdaq 100 ETF',
    AMD: 'Advanced Micro Devices',
    TLT: '20+ year US bonds ETF',
    MRVL: 'Marvell',
    FET: 'ASI Alliance',
    INJ: 'Injective',
    ETHFI: 'ether.fi',
    RUNE: 'THORChain',
    SKY: 'Sky (ex Maker)',
    SYRUP: 'Maple Finance',
    MAGMA: 'Magma Finance',
    BEL: 'Bella Protocol',
    GRASS: 'Grass',
    SKYAI: 'SkyAI',
    SPX: 'SPX6900',
    BTW: 'Bitway',
    PURR: 'Purr',
    GOLD: 'Gold',
    SILVER: 'Silver',
    COPPER: 'Copper',
    ALUMINIUM: 'Aluminium',
    XAUT: 'Tether Gold',
    EURUSD: 'Euro',
    GBPUSD: 'British pound',
    USDJPY: 'Japanese yen',
    TSLA: 'Tesla',
    NVDA: 'NVIDIA',
    AAPL: 'Apple',
    MSFT: 'Microsoft',
    GOOGL: 'Alphabet',
    AMZN: 'Amazon',
    META: 'Meta',
    NFLX: 'Netflix',
    INTC: 'Intel',
    MU: 'Micron',
    SNDK: 'Sandisk',
    AVGO: 'Broadcom',
    TSM: 'TSMC',
    ARM: 'Arm',
    ASML: 'ASML',
    QCOM: 'Qualcomm',
    AMAT: 'Applied Materials',
    KLAC: 'KLA',
    TXN: 'Texas Instruments',
    CRDO: 'Credo',
    WDC: 'Western Digital',
    LITE: 'Lumentum',
    COHR: 'Coherent',
    AAOI: 'Applied Optoelectronics',
    AXTI: 'AXT',
    COIN: 'Coinbase',
    MSTR: 'Strategy',
    HOOD: 'Robinhood',
    CRCL: 'Circle',
    IREN: 'IREN',
    BMNR: 'BitMine',
    PURRDAT: 'Hyperliquid Strategies',
    STRC: 'Strategy preferred stock',
    PLTR: 'Palantir',
    ORCL: 'Oracle',
    IBM: 'IBM',
    CSCO: 'Cisco',
    DELL: 'Dell',
    NET: 'Cloudflare',
    CRWD: 'CrowdStrike',
    PANW: 'Palo Alto Networks',
    NBIS: 'Nebius',
    CRWV: 'CoreWeave',
    SNOW: 'Snowflake',
    CRM: 'Salesforce',
    LLY: 'Eli Lilly',
    MRNA: 'Moderna',
    BABA: 'Alibaba',
    BAC: 'Bank of America',
    JPM: 'JPMorgan Chase',
    MA: 'Mastercard',
    COST: 'Costco',
    BRKB: 'Berkshire Hathaway',
    RKLB: 'Rocket Lab',
    HIMS: 'Hims & Hers',
    BOT: 'RoboStrategy',
    BE: 'Bloom Energy',
    USAR: 'USA Rare Earth',
    CRML: 'Critical Metals',
    GPRO: 'GoPro',
    'BB.US': 'BlackBerry',
    TRB: 'Tellor',
    EIGEN: 'EigenCloud',
    GALA: 'Gala',
    ICNT: 'Impossible Cloud',
    CAP: 'Cap',
    AT: 'APRO',
    ZKC: 'Boundless',
    EVAA: 'EVAA Protocol',
    AKE: 'AKEDO',
    BASED: 'Based',
    BIGTIME: 'Big Time',
    TRUST: 'Intuition',
    BTR: 'Bitlayer',
    LAB: 'LAB',
    TRADOOR: 'Tradoor',
    PLAY: 'PlaysOut',
    BEAT: 'Audiera',
    COLLECT: 'Collect on Fanable',
    ACE: 'Fusionist',
    CLO: 'Yei Finance',
    DYM: 'Dymension',
    TRUTH: 'Swarm Network',
    LONGXIA: '龙虾',
    FOGO: 'Fogo',
    WET: 'HumidiFi',
    RECALL: 'Recall',
    STRN: 'Saturn',
    PIXEL: 'Pixels',
    AIGENSYN: 'Gensyn',
    FIGHT: 'Fight',
    SPCX: 'SpaceX',
    ANT: 'Anthropic',
    OPENAI: 'OpenAI',
    KLSH: 'Kalshi',
    POLY: 'Polymarket',
    KRAK: 'Kraken',
    ANDURIL: 'Anduril',
    QNT: 'Quantinuum',
    CBRS: 'Cerebras',
    MINIMAX: 'MiniMax',
    ZHIPU: 'Zhipu AI',
    ZHONGJI: 'Zhongji Innolight',
    CXMT: 'ChangXin Memory',
    GIGADEV: 'GigaDevice',
    BB: 'BlackBerry',
    SMH: 'Semiconductor ETF',
    KIOXIA: 'Kioxia',
    SKHY: 'SK hynix, US shares',
    TQQQ: 'Nasdaq 100 3x ETF',
    SQQQ: 'Nasdaq 100 −3x ETF',
    SOXS: 'Semiconductor −3x ETF',
    UVXY: 'VIX futures 1.5x ETF',
    EWZ: 'Brazil ETF',
    EWJ: 'Japan ETF',
    MUU: 'Micron 2x ETF',
    SNXX: 'Sandisk 2x ETF',
    MVLL: 'Marvell 2x ETF',
    MSTU: 'Strategy 2x ETF',
    ANUU: 'Anthropic 2x ETF',
    ANDD: 'Anthropic −2x ETF',
  }),
);
const SAID = new Map(); // names an exchange gives, used when nothing better is known
/** "Dell Technologies Inc. Class C Common Stock" → "Dell Technologies Inc." */
export const cleanName = (s) =>
  s
    ?.replace(
      /,? (Class [A-Z] )?(Common Stock|Common Shares|Ordinary Shares?|American Depositary Shares|New York Registry Shares|Subordinate Voting Shares).*$/i,
      '',
    )
    .trim();
export function learnName(base, name, weak) {
  if (name && !NAMES.has(base)) (weak ? SAID : NAMES).set(base, cleanName(name));
}
export const nameOf = (base) => NAMES.get(base) || SAID.get(base) || null;
/** A second Prism takes the category and the logo the first one knows. */
export function learnSame(base, cat, logo) {
  if (cat && cat !== 'Other' && !CAT.has(base)) LEARNT.set(base, cat);
  if (logo && !LOGOS.has(base)) LOGOS.set(base, []);
}

// What an asset is, in a sentence or two, from the description Phoenix publishes for each of its markets. What the contract
// tracks is left out when the text goes on to say what the thing itself does.
const ABOUT = new Map(),
  CONTRACT =
    /\b(tracks|references|quoted in|perpetual futures contract|common stock|ordinary shares?|represents one|pricing rolls|market price of)\b|\bis closed\b|\bare closed\b/i;
export function plainAbout(text) {
  const all = String(text || '')
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .trim()
      .split(/(?<=[.!?]|\([A-Z]+: [A-Z]+\))\s+(?=[A-Z])/),
    own = all.filter((s) => !CONTRACT.test(s)),
    list = own.length ? own : all.slice(0, 1);
  const two = list.slice(0, 2).join(' ');
  return (two.length <= 230 ? two : list[0]).slice(0, 320);
}
export function learnAbout(base, text) {
  const t = plainAbout(text);
  if (t) ABOUT.set(base, t);
}
/** What an asset is, in a sentence: ours for the best known ones, else what Phoenix says of its market, else what its kind says. */
export const aboutOf = (base) => WHAT[base] || ABOUT.get(base) || kindSays(base, nameOf(base), classify(base));

// Logos: Phoenix's CDN publishes one per listed asset, Hyperliquid's app one for nearly everything it trades, CoinGecko one for each coin.
// Tried in that order (serveLogo); an asset none of them has gets a monogram in the app.
const LOGOS = new Map(),
  NONE = new Set(),
  TRIED = new Map(),
  HOSTS = [
    /^https:\/\/phoenixcdn\.trade\//,
    /^https:\/\/app\.hyperliquid\.xyz\/coins\//,
    /^https:\/\/(coin-images|assets)\.coingecko\.com\//,
  ],
  drawing = (base) =>
    `https://app.hyperliquid.xyz/coins/${classify(base).group === 'Crypto' ? '' : 'xyz:'}${encodeURIComponent(base)}.svg`;
export function learnLogo(base, url) {
  const i = HOSTS.findIndex((h) => h.test(url || ''));
  if (i < 0) return;
  const l = LOGOS.get(base) || [];
  if (l[i] === url) return;
  l[i] = url;
  LOGOS.set(base, l);
  if (!TRIED.get(base)?.includes(url)) NONE.delete(base);
}
export const logoUrls = (base) => [...new Set([...(LOGOS.get(base) || []).filter(Boolean), drawing(base)])];
/** tried: the addresses that had nothing. A new address for the asset gives it another chance. */
export const noLogo = (base, tried = logoUrls(base)) => {
  TRIED.set(base, tried);
  NONE.add(base);
};
export const gotLogo = (base) => {
  TRIED.delete(base);
  NONE.delete(base);
};
export const withoutLogo = () => Object.fromEntries([...NONE].map((b) => [b, TRIED.get(b) || []]));
export const hasLogo = (base) => !NONE.has(base);
