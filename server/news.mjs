// Headlines for one asset, there before they are asked for: the largest assets are read ahead every quarter of an hour, one request every few
// seconds, and what was read is kept on disk. A list that has aged is shown at once and read again behind it.
// Google News answers in under a second; GDELT is the second source, for when it does not.
import fs from 'node:fs';
import { inData } from './config.mjs';
const FILE = inData('news.json');
const FRESH = 12 * 60_000,
  KEEP = 36 * 3600_000,
  FAILED = 90_000,
  HOUR = 3600_000;
const cache = new Map(),
  flying = new Map();
let queue = Promise.resolve(),
  nextAt = 0,
  dirty = false;
try {
  for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8'))))
    if (Date.now() - v.at < KEEP) cache.set(k, v);
} catch {
  /* first run */
}
setInterval(() => {
  if (!dirty) return;
  dirty = false;
  try {
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(Object.fromEntries(cache)));
    fs.renameSync(`${FILE}.tmp`, FILE);
  } catch {
    /* next time */
  }
}, 20_000).unref?.();

const clean = (v, max = 64) =>
    String(v || '')
      .replace(/["()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max),
  esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- what to ask, and what a headline must say to be about the asset ----------
// names that are also everyday words: alone they bring back anything, so the headline must also say what world it is about
const WORDS = new Set(
  'Lighter Render Near Pump Jupiter Orca Story Canton Mantle Wormhole Optimism Extended Variational edgeX Drift Stellar Avalanche Plasma Aster Dash Gram Polygon Cosmos Pearl Sky Zora Flow Virtuals Strategy Circle Meta Arm Block Oracle Snowflake Credo Coherent Micron Apple Visa Target Sei Chip Ore Maker Compound Backpack Gold Silver Copper Lead Nickel Zinc Tron Cardano Ripple Pepe Bonk Monad Ether Pendle Kamino Avantis Lumentum Dell'.split(
    ' ',
  ),
);
const CRYPTO =
    /\b(crypto\w*|token\w*|coin\w*|DEX|DeFi|perps?|perpetuals?|blockchain|airdrop|staking|on-?chain|protocol|Solana|Ethereum|Bitcoin|BTC|ETF|stablecoins?|wallets?|altcoins?|mainnet|testnet|layer-?[12]|price|rally|whales?)\b/i,
  STOCK =
    /\b(stocks?|shares?|earnings|Nasdaq|NYSE|S&P|Wall Street|analysts?|investors?|price target|revenue|IPO|market cap|quarter|dividend|buyback|AI|chips?|Q[1-4])\b/i;
const OWN = {
  GOLD: ['"gold price" OR "gold prices" OR "spot gold"', /\bgold\b/i],
  SILVER: ['"silver price" OR "silver prices" OR "spot silver"', /\bsilver\b/i],
  COPPER: ['"copper price" OR "copper prices"', /\bcopper\b/i],
  PLATINUM: ['"platinum price" OR "platinum prices"', /\bplatinum\b/i],
  PALLADIUM: ['"palladium price" OR "palladium prices"', /\bpalladium\b/i],
  PAXG: ['"PAX Gold" OR PAXG OR "tokenized gold"', /\b(PAXG|PAX Gold|tokeni[sz]ed gold|gold tokens?)\b/i],
  XAUT: ['"Tether Gold" OR XAUT OR "tokenized gold"', /\b(XAUT|Tether Gold|tokeni[sz]ed gold|gold tokens?)\b/i],
  WTIOIL: ['"oil prices" OR "WTI crude" OR OPEC', /\b(oil|crude|WTI|OPEC)\b/i],
  BRENTOIL: ['"Brent crude" OR "oil prices" OR OPEC', /\b(oil|crude|Brent|OPEC)\b/i],
  NATGAS: ['"natural gas prices" OR "Henry Hub"', /\b(natural gas|Henry Hub|LNG)\b/i],
  SP500: ['"S&P 500"', /S&P/],
  SPY: ['"S&P 500"', /S&P|\bSPY\b/],
  NDX: ['"Nasdaq 100" OR "Nasdaq composite"', /\bNasdaq\b/i],
  QQQ: ['"Nasdaq 100" OR QQQ', /\bNasdaq\b|\bQQQ\b/i],
  TLT: ['"Treasury yields" OR "long-term Treasuries"', /\b(Treasur(y|ies)|yields?|TLT)\b/i],
  SOXL: ['"semiconductor stocks" OR SOXL', /\b(semiconductors?|chip|SOXL)\b/i],
  KRE: ['"regional banks" stocks', /\bregional banks?\b/i],
  EWY: ['KOSPI', /\bKOSPI\b/i],
  KORU: ['KOSPI', /\bKOSPI\b/i],
  URNM: ['"uranium prices" OR "uranium stocks"', /\buranium\b/i],
  MSTR: [
    'MSTR OR MicroStrategy OR "Strategy" Saylor',
    /\b(MSTR|MicroStrategy|Saylor)\b|\bStrategy(’s|'s)?\b.*\b(Bitcoin|BTC|stock|shares|bonds?)\b/i,
  ],
  CRCL: ['"Circle" (USDC OR CRCL OR stock)', /\bCRCL\b|\bUSDC\b|\bCircle\b.*\b(USDC|stablecoins?|stock|shares|Arc)\b/i],
  META: ['"Meta Platforms" OR "Meta stock" OR Zuckerberg', /\b(Meta|Zuckerberg)\b/],
  ANT: ['"Anthropic"', /\bAnthropic\b/i],
  SKHY: ['"SK hynix"', /\bSK ?hynix\b/i],
  SKHYNIX: ['"SK hynix"', /\bSK ?hynix\b/i],
  GOOGL: ['"Alphabet stock" OR "Google stock" OR GOOGL', /\b(Alphabet|Google|GOOGL?)\b/i],
  TSM: ['TSMC OR "Taiwan Semiconductor"', /\b(TSMC|TSM|Taiwan Semiconductor)\b/i],
  AMD: ['"AMD stock" OR "Advanced Micro Devices"', /\b(AMD|Advanced Micro Devices)\b/],
  LIT: [
    '"Lighter" (DEX OR perp OR "LIT token") crypto',
    /\bLIT\b|\bLighter\b.*\b(DEX|perps?|perpetuals?|LIT|token|exchange|Hyperliquid|airdrop|buybacks?|points)\b|\b(Hyperliquid|dYdX|Pacifica|DEX|perps?|perpetuals?)\b.*\bLighter\b/,
  ],
  TRUMP: [
    '"Trump memecoin" OR "TRUMP token" OR "Official Trump"',
    /\b(memecoin|TRUMP token|Official Trump|TRUMP coin|\$TRUMP)\b/i,
  ],
  MET: ['Meteora Solana', /\bMeteora\b/],
  HYPE: ['Hyperliquid', /\bHyperliquid\b|\bHYPE\b/],
  PUMP: ['"Pump.fun" OR "PUMP token"', /\bPump\.?fun\b|\bPUMP\b/i],
  ZK: ['ZKsync', /\bZKsync\b/i],
  BP: ['"Backpack exchange" OR "Backpack wallet"', /\bBackpack\b/],
};
const FXN = {
  EUR: 'euro',
  GBP: 'pound|sterling',
  JPY: 'yen',
  AUD: 'Australian dollar|Aussie',
  NZD: 'New Zealand dollar|kiwi',
  CHF: 'Swiss franc|franc',
  CAD: 'Canadian dollar|loonie',
  MXN: 'peso',
  KRW: 'Korean won|won',
};
/** [the search, the test a title must pass] */
function about({ base, name, group }) {
  const own = OWN[base];
  if (own) return [own[0], (t) => own[1].test(t)];
  if (group === 'FX') {
    const a = base.slice(0, 3),
      b = base.slice(3),
      other = a === 'USD' ? b : a,
      re = new RegExp(`\\b${a}\\s?/?\\s?${b}\\b|\\b(${FXN[other] || other})\\b`, 'i');
    return [`"${a}/${b}" OR ${a}${b}`, (t) => re.test(t)];
  }
  const full =
      clean(name).replace(/ (Inc|Corp|Ltd|plc|Holdings|Technologies|Network|DAO|stock)\.?$/i, '') || clean(base, 16),
    stock = group === 'Stocks',
    plain = WORDS.has(full),
    ctx = stock ? STOCK : CRYPTO;
  const byName = new RegExp(`\\b${esc(full)}(?![a-z])`, plain ? '' : 'i'),
    byTick = base.length >= 3 ? new RegExp(`(^|[^\\w])\\$?${esc(base)}\\b`) : new RegExp(`\\$${esc(base)}\\b`);
  return [
    `"${full}" ${stock ? '(stock OR shares)' : plain ? '(crypto OR token OR DEX)' : 'crypto'}`,
    (t) =>
      (byName.test(t) && (!plain || ctx.test(t.replace(byName, '')))) ||
      (byTick.test(t) && (base.length > 3 || ctx.test(t))),
  ];
}
// pages made by the thousand, which say nothing new: rates by city, price bots, other languages
const NOISE =
    /\b(18|22|24)K\b|\b\d\d carat\b|(gold|silver) rates? today|(rate|price)s? today in|live exchange rate|chart image|referral code|live market data|trading guide|NASDAQ:[A-Z]+$|on TradingView$|\b(trade ideas|live buy|buy & sell summary|exchange rate .*\d{4}|converter|forecast \d{4}-\d{4}|price prediction \d{4}.*20[3-9]\d|horoscope|how to buy|coupon|promo code)\b|\bon (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d+, \d{4}\b/i,
  OTHER = /[\u0370-\u05ff\u0600-\u06ff\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const words = (t) =>
    new Set(
      t
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(' ')
        .filter((w) => w.length > 3),
    ),
  alike = (a, b) => {
    let n = 0;
    for (const w of a) if (b.has(w)) n++;
    return n / Math.max(3, Math.min(a.size, b.size)) > 0.62;
  };
/** the newest first, each story once, no outlet more than three times */
export function sift(list, test, n = 24) {
  const out = [],
    per = new Map();
  for (const a of [...list].sort((x, y) => y.at - x.at)) {
    if (
      !a.title ||
      !/^https?:\/\//i.test(a.url) ||
      NOISE.test(a.title) ||
      OTHER.test(a.title) ||
      !test(a.title) ||
      a.at > Date.now() + HOUR
    )
      continue;
    const w = words(a.title);
    if (out.some((o) => alike(w, o.w))) continue;
    const c = per.get(a.domain) || 0;
    if (c >= 3) continue;
    per.set(a.domain, c + 1);
    out.push({ ...a, w });
    if (out.length === n) break;
  }
  return out.map(({ w, ...a }) => a);
}

// ---------- the two sources ----------
const xmlText = (v) =>
  String(v || '')
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
const xmlTag = (item, tag) => xmlText(item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1]);
async function google(q) {
  const u = new URL('https://news.google.com/rss/search');
  u.search = new URLSearchParams({ q: `${q} when:4d`, hl: 'en-US', gl: 'US', ceid: 'US:en' });
  const res = await fetch(u, {
    signal: AbortSignal.timeout(8000),
    headers: { accept: 'application/rss+xml, application/xml', 'user-agent': 'Prism-market-terminal/1.0' },
  });
  if (!res.ok) throw new Error(`News RSS ${res.status}`);
  return [...(await res.text()).matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .map(([, item]) => {
      const source = xmlTag(item, 'source'),
        raw = xmlTag(item, 'title');
      return {
        title: (source && raw.endsWith(` - ${source}`) ? raw.slice(0, -source.length - 3) : raw).slice(0, 240),
        url: xmlTag(item, 'link'),
        domain: (source || 'Google News').replace(/^www\./, '').slice(0, 60),
        at: Date.parse(xmlTag(item, 'pubDate')) || 0,
      };
    })
    .filter((a) => a.at);
}
const gdeltAt = (v) => {
  const m = String(v || '').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : Date.parse(v) || 0;
};
function gdelt(q) {
  // one request every five seconds is what it allows
  const run = queue.then(async () => {
    const left = nextAt - Date.now();
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    nextAt = Date.now() + 5500;
    const u = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
    u.search = new URLSearchParams({
      query: `${/ OR /.test(q) ? `(${q})` : q} sourcelang:English`,
      mode: 'artlist',
      maxrecords: '40',
      format: 'json',
      timespan: '3d',
      sort: 'datedesc',
    });
    const res = await fetch(u, {
        signal: AbortSignal.timeout(12_000),
        headers: { accept: 'application/json', 'user-agent': 'Prism-market-terminal/1.0' },
      }),
      body = await res.text();
    if (!res.ok || !body.trim().startsWith('{')) throw new Error(`GDELT ${res.status}`);
    return (JSON.parse(body).articles || [])
      .map((a) => ({
        title: String(a.title || '')
          .trim()
          .slice(0, 240),
        url: a.url || '',
        domain: String(a.domain || '').slice(0, 60),
        at: gdeltAt(a.seendate),
      }))
      .filter((a) => a.at);
  });
  queue = run.catch(() => {});
  return run;
}

// ---------- one asset ----------
const idOf = (a) => `${clean(a.base, 16)}|${clean(a.group, 16)}`;
function read(asset) {
  const id = idOf(asset);
  if (flying.has(id)) return flying.get(id);
  const [q, test] = about(asset),
    was = cache.get(id);
  const job = google(q)
    .catch(() => new Promise((r) => setTimeout(r, 900)).then(() => google(q)))
    .then((l) => ['Google News', l])
    .catch(() => gdelt(q).then((l) => ['GDELT', l]))
    .then(([source, l]) => {
      const v = { at: Date.now(), source, articles: sift(l, test) };
      cache.set(id, v);
      dirty = true;
      return v;
    })
    .catch(() => {
      const v = {
        ...(was || { source: 'Google News', articles: [] }),
        at: was?.at || Date.now() - FRESH + FAILED,
        error: was ? undefined : 'unavailable',
        tried: Date.now(),
      };
      cache.set(id, v);
      return v;
    })
    .finally(() => flying.delete(id));
  flying.set(id, job);
  return job;
}
const due = (v) => !v || (Date.now() - v.at > FRESH && Date.now() - (v.tried || 0) > FAILED);
/** { at, source, articles }: at once when it was read before (and read again behind when it has aged), else in about a second */
export async function newsFor(asset) {
  const v = cache.get(idOf(asset));
  if (!v) return read(asset);
  if (due(v)) {
    read(asset);
    return { ...v, fresh: false };
  }
  return v;
}
/** the assets named, one after the other, those whose list has aged; returns how many were read */
export async function readAhead(list, gap = 2500) {
  let n = 0;
  for (const a of list) {
    if (!due(cache.get(idOf(a)))) continue;
    await read(a);
    n++;
    await new Promise((r) => setTimeout(r, gap));
  }
  return n;
}
/** what is held for these assets, as one feed, each story once: [{ base, title, … }] */
export function feed(list, n = 60) {
  const all = [];
  for (const a of list) for (const x of cache.get(idOf(a))?.articles || []) all.push({ ...x, base: a.base });
  return sift(all, () => true, n);
}
