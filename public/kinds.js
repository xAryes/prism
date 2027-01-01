// What an asset is called and what it is: the words of its category, its other names, and how it is found. Every search of Prism uses this, so "gold" or "chips"
// finds the same thing on every page. Pure, so it can be checked in Node.
import { typos } from './search.js';

// the category in server/taxonomy.mjs → what a button says, what the small tag beside a name says, what else people call it
export const CATS = {
  Majors: ['Majors', 'Major', 'large caps'],
  'Layer 1 & 2': ['Layer 1 & 2', 'Layer 1', 'l1 l2 chains layer2'],
  Solana: ['Solana', 'Solana', 'solana ecosystem'],
  DeFi: ['DeFi', 'DeFi', 'lending dex'],
  Infrastructure: ['Infrastructure', 'Infra', 'oracles bridges'],
  AI: ['AI', 'AI', 'artificial intelligence'],
  Memes: ['Memes', 'Meme', 'memecoins meme coins'],
  'Gaming & NFT': ['Gaming & NFT', 'Gaming', 'games'],
  Privacy: ['Privacy', 'Privacy', 'private'],
  'Exchange coins': ['Exchange coins', 'Exchange', 'cex'],
  Other: ['Other coins', 'Crypto', ''],
  Tech: ['Tech', 'Tech', 'software internet faang'],
  'AI infrastructure': ['AI infrastructure', 'AI infra', 'data centers cloud gpu optics'],
  Semiconductors: ['Chips', 'Chips', 'semiconductors semis memory'],
  'Crypto stocks': ['Crypto stocks', 'Crypto stock', 'treasury miners'],
  Consumer: ['Consumer', 'Consumer', 'retail cars'],
  Finance: ['Finance', 'Finance', 'banks payments'],
  Health: ['Health', 'Health', 'pharma drugs biotech'],
  Industry: ['Industry', 'Industry', 'space energy robots mining'],
  'Other stocks': ['Other stocks', 'Stock', ''],
  'Recent IPOs': ['Recent IPOs', 'New IPO', 'ipo listing'],
  'Before the IPO': ['Before the IPO', 'Pre-IPO', 'private companies preipo'],
  Indices: ['Indices', 'Index', 'index'],
  ETFs: ['ETFs', 'ETF', 'funds leveraged'],
  Metals: ['Metals', 'Metal', 'precious'],
  Energy: ['Energy', 'Energy', 'oil gas crude'],
  FX: ['Currencies', 'FX', 'fx forex currency'],
};
export const catName = (c) => CATS[c]?.[0] || c || '';
export const catTag = (c) => CATS[c]?.[1] || c || '';

// what people type that is neither the ticker nor the name
const ALSO = {
  BTC: 'bitcoin xbt',
  ETH: 'ethereum ether',
  SOL: 'solana',
  XRP: 'ripple',
  BNB: 'binance',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  AVAX: 'avalanche',
  LINK: 'chainlink',
  LTC: 'litecoin',
  HYPE: 'hyperliquid',
  ZEC: 'zcash',
  GOLD: 'xau',
  SILVER: 'xag',
  WTIOIL: 'crude oil petrol usoil cl',
  BRENTOIL: 'crude oil petrol ukoil',
  NATGAS: 'gas ng',
  SP500: 'spx500 us500 sp spx es',
  NDX: 'nasdaq us100 nas100 nq',
  DJI: 'dow jones us30',
  RUT: 'russell 2000',
  JP225: 'nikkei japan',
  KR200: 'kospi korea',
  HK50: 'hang seng',
  ANT: 'claude',
  OPENAI: 'chatgpt',
  SPCX: 'spacex starlink',
  GOOGL: 'google goog youtube',
  META: 'facebook instagram',
  MSTR: 'microstrategy',
  EURUSD: 'eur euro',
  GBPUSD: 'gbp pound sterling cable',
  USDJPY: 'jpy yen',
};
const words = (t) =>
  String(t || '')
    .toLowerCase()
    .split(/[\s.·,&/()+-]+/)
    .filter(Boolean);
const plain = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, ''); // prettier-ignore

/** how well an asset answers what was typed. 0: not at all · 1: a typing mistake away · 2: by its category · 3: another name of it · 4: its name · 5: its ticker starts so · 6: exactly */
export function fitsAsset(q, a) {
  const t = String(q || '').trim().toLowerCase(), // prettier-ignore
    p = plain(t);
  if (!p) return 0;
  const base = a.base.toLowerCase(),
    name = String(a.name || '').toLowerCase(),
    also = words(ALSO[a.base]);
  if (base === p || name === t || plain(name) === p || also.includes(p)) return 6;
  if (base.startsWith(p)) return 5;
  const typed = words(t);
  if (!typed.length) return 0;
  const mine = words(name);
  if (plain(name).startsWith(p) || typed.every((w) => mine.some((m) => m.startsWith(w)))) return 4;
  if (typed.every((w) => [...also, ...mine, base].some((m) => m.startsWith(w)))) return 3;
  if (p.length > 2 && base.includes(p)) return 3;
  return inCat(t, a) ? 2 : 0;
}
/** its category, or its group: "chips", "meme coins", "stocks" */
function inCat(t, a) {
  const typed = words(t).filter((w) => !['coin', 'coins', 'stock', 'stocks', 'perps', 'perp'].includes(w)),
    c = CATS[a.cat];
  if (!typed.length) return words(t).some((w) => w.startsWith('stock')) ? a.group === 'Stocks' : a.group === 'Crypto';
  if (typed.some((w) => w.length < 2)) return false;
  const mine = [...words(c?.[0]), ...words(c?.[1]), ...words(c?.[2]), ...words(a.group)];
  return typed.every((w) => mine.some((m) => m.startsWith(w) || (w.length > 3 && m.length > 2 && w === `${m}s`)));
}
/** the assets that answer, the best first, then those with the most money open. Only when none does, those a typing mistake away */
export function findAssets(q, list) {
  const by = (l) => l.sort((x, y) => y.s - x.s || (y.a.oi || 0) - (x.a.oi || 0)).map((x) => x.a),
    sure = list.map((a) => ({ a, s: fitsAsset(q, a) })).filter((x) => x.s);
  if (sure.length) return by(sure);
  const t = plain(q),
    most = t.length < 4 ? 0 : t.length < 8 ? 1 : 2;
  if (!most) return [];
  return list
    .map((a) => ({
      a,
      d: Math.min(
        ...[a.base.toLowerCase(), ...words(a.name), ...words(ALSO[a.base])].map((w) =>
          w.length > 2 ? typos(t, w, most) : 9,
        ),
      ),
    }))
    .filter((x) => x.d <= most)
    .sort((x, y) => x.d - y.d || (y.a.oi || 0) - (x.a.oi || 0))
    .slice(0, 6)
    .map((x) => x.a);
}
/** the categories called so, with how many assets each has: [{ cat, group, n }] */
export function findCats(q, list) {
  const t = String(q || '').trim(),
    by = new Map();
  if (plain(t).length < 2) return [];
  for (const a of list)
    if (inCat(t, a)) {
      const x = by.get(a.cat) || { cat: a.cat, group: a.group, n: 0 };
      x.n++;
      by.set(a.cat, x);
    }
  return [...by.values()].sort((a, b) => b.n - a.n);
}
