// Where a link to a DEX goes. /go/<venue> opens the page of the very market somebody was looking at, with the owner's code on it when the
// exchange keeps a code found there; /go/<venue>?join=1 opens the page where somebody signs up with it. The addresses were opened in a browser on 27 December
// 2026.
// The codes: referrals.json, for whoever runs Prism themselves, and .cache/links.json, what the owner pastes in the page (menu, Your links). Either a code or
// the whole link an exchange gave. Clicks are counted in .cache/clicks.json.
import fs from 'node:fs';
import path from 'node:path';
import { SHOWN } from './exchanges/lists.mjs';
import { ROOT, inData } from './config.mjs';

const CONF = path.join(ROOT, 'referrals.json'),
  KEPT = inData('links.json'),
  CLICKS = inData('clicks.json');
const low = (s) => s.toLowerCase();
// GM Trade's pages keep the tickers Prism renames, Hyperliquid writes its bridged coins without their U
const GM = {
  GOLD: 'XAU',
  SILVER: 'XAG',
  COPPER: 'XCU',
  PLATINUM: 'XPT',
  PALLADIUM: 'XPD',
  WTIOIL: 'WTI',
  BRENTOIL: 'BZ',
  EURUSD: 'EUR',
  GBPUSD: 'GBP',
  AUDUSD: 'AUD',
  NZDUSD: 'NZD',
};
const NADO = { TON: 'GRAM', ANTHROPIC: 'ANT' }; // its pages know these two under another name
const plain = (s) => s.replace(/^U(?=(BTC|ETH|SOL|ZEC|XPL|ENA|BONK|FART|PUMP|DZ|MON|WLD|SPX|AVAX|NEAR|XRP|DOGE)$)/, '');
/* home: its front page · perp(sym), spot(coin, dollar): the page of a market · code: the name its market page reads a code under (spotCode: only its spot page does) ·
   join(code): where somebody signs up with it · who can have a code: open (anybody with an account), apply (they choose), volume (after trading there), none ·
   pays: what the owner earns, as its page says it · get: where the code is made · whole: only the link it gives works, a code alone does not */
export const SITE = {
  hyperliquid: {
    home: 'https://app.hyperliquid.xyz/trade',
    perp: (s) => `https://app.hyperliquid.xyz/trade/${s}`,
    spot: (b, q) => `https://app.hyperliquid.xyz/trade/${plain(b)}/${q}`,
    join: (c) => `https://app.hyperliquid.xyz/join/${c}`,
    who: 'volume',
    need: '$10K',
    pays: '10% of fees; they pay 4% less',
    get: 'https://app.hyperliquid.xyz/referrals',
  },
  aster: {
    home: 'https://www.asterdex.com/en',
    perp: (s) => `https://www.asterdex.com/en/trade/pro/futures/${s}`,
    code: 'ref',
    join: (c) => `https://www.asterdex.com/en/referral/${c}`,
    who: 'open',
    pays: '10% of fees for a year',
    get: 'https://www.asterdex.com/en/referral',
  },
  lighter: {
    home: 'https://app.lighter.xyz/trade/BTC',
    perp: (s) => `https://app.lighter.xyz/trade/${s.replace(/^1000(?=[A-Z])/, 'k')}`,
    code: 'referral',
    join: (c) => `https://app.lighter.xyz/trade/BTC?referral=${c}`,
    who: 'open',
    pays: '10% of fees, from accounts that pay any',
    get: 'https://app.lighter.xyz/referrals',
  },
  edgex: {
    home: 'https://pro.edgex.exchange/',
    perp: (s) => `https://pro.edgex.exchange/en-US/perpetuals/${s}`,
    join: (c) => `https://pro.edgex.exchange/referral/${c}`,
    who: 'open',
    pays: 'Nothing under five active friends, then 5% to 30%',
    get: 'https://pro.edgex.exchange/referral',
  },
  variational: {
    home: 'https://omni.variational.io/',
    perp: (s) => `https://omni.variational.io/perpetual/${s.replace(/-PERP$/, '')}`,
    code: 'ref',
    join: (c) => `https://omni.variational.io/?ref=${c}`,
    who: 'volume',
    need: '$1M',
    pays: '5% of the spread',
    get: 'https://docs.variational.io/omni/rewards/referrals',
  },
  grvt: {
    home: 'https://grvt.io/exchange/perpetual/BTC-USDT',
    perp: (s) => `https://grvt.io/exchange/perpetual/${s.replace(/_Perp$/, '').replace(/_/g, '-')}`,
    join: (c) => `https://grvt.io/exchange/onboarding/signup?ref=${c}`,
    who: 'open',
    pays: '10% of fees, up to 25% with volume',
    get: 'https://grvt.io/exchange/reward-portal/referral-hub',
  },
  extended: {
    home: 'https://app.extended.exchange/trade/BTC-USD',
    perp: (s) => `https://app.extended.exchange/trade/${SHOWN.get(`extended:${s}`) || s}`,
    join: (c) => `https://app.extended.exchange/join/${c}`,
    who: 'volume',
    need: '$10K',
    pays: 'A rate it does not publish; they pay 10% less',
    get: 'https://app.extended.exchange/referrals',
  },
  nado: {
    home: 'https://app.nado.xyz/perpetuals?market=BTC',
    perp: (s) =>
      `https://app.nado.xyz/perpetuals?market=${NADO[s.replace(/-PERP.*$/, '')] || s.replace(/-PERP.*$/, '')}`,
    code: 'join',
    join: (c) => `https://app.nado.xyz/?join=${c}`,
    who: 'open',
    pays: 'Nothing under three active friends and $2.5M of volume, then 10% to 25%',
    get: 'https://app.nado.xyz/referrals',
  },
  gmx: {
    home: 'https://app.gmx.io/trade',
    perp: (s) => `https://app.gmx.io/trade/long?market=${low(s)}`,
    code: 'ref',
    join: (c) => `https://app.gmx.io/trade/?ref=${c}`,
    who: 'open',
    pays: '5% of fees for a year; they pay 5% less',
    get: 'https://app.gmx.io/referrals/affiliates',
  },
  pacifica: {
    home: 'https://app.pacifica.fi/',
    perp: (s) => `https://app.pacifica.fi/trade/${s}`,
    code: 'referral',
    join: (c) => `https://app.pacifica.fi/trade/BTC?referral=${c}`,
    who: 'volume',
    need: '$10K',
    pays: 'A tenth of their points',
    get: 'https://app.pacifica.fi/referral',
  },
  phoenix: {
    home: 'https://www.phoenix.trade/',
    perp: (s) => `https://www.phoenix.trade/${s}`,
    code: 'code',
    join: (c) => `https://www.phoenix.trade/?code=${c}`,
    who: 'volume',
    need: '$10K',
    pays: '20% of fees; they pay 10% less',
    get: 'https://docs.phoenix.trade/incentive-programs/referral-program',
  },
  jupiter: {
    home: 'https://jup.ag/perps',
    perp: (s) => `https://jup.ag/perps/long/${s}-${s}`,
    who: 'none',
    note: 'Its programme ended in August 2026',
  },
  bullet: {
    home: 'https://app.bullet.xyz/',
    perp: (s) => `https://app.bullet.xyz/trade/${s}`,
    code: 'r',
    join: (c) => `https://app.bullet.xyz/trade/BTC-USD?r=${c}`,
    who: 'apply',
    pays: 'About 30% of fees as an affiliate',
    get: 'https://docs.bullet.xyz/exchange/programs/referrals',
  },
  bulk: {
    home: 'https://app.bulk.trade/',
    perp: (s) => `https://app.bulk.trade/trade/${s}`,
    code: 'ref',
    join: (c) => `https://app.bulk.trade/ref/${c}`,
    who: 'apply',
    pays: '15% to 20% of fees as an affiliate',
    note: 'Not the simple referral: each friend costs $100K of your own volume',
    get: 'https://docs.bulk.trade/bulk-exchange/referral-rewards',
  },
  gmtrade: {
    home: 'https://gmtrade.xyz/',
    perp: (s) => `https://gmtrade.xyz/trade/${GM[s] || s}-USD`,
    code: 'ref',
    join: (c) => `https://gmtrade.xyz/r/${c}`,
    who: 'open',
    pays: 'Up to 10%, in its token; they pay 10% less',
    get: 'https://gmtrade.xyz/referrals',
  },
  polymarket: {
    home: 'https://polymarket.com/',
    perp: (s) => `https://polymarket.com/event/${s}`,
    code: 'r',
    join: (c) => `https://polymarket.com/?r=${c}`,
    who: 'volume',
    need: '$10K',
    pays: '10% of fees for a month',
    get: 'https://docs.polymarket.com/perps/referral-program',
  },
  dex: { home: 'https://jup.ag/', perp: (s) => `https://jup.ag/tokens/${s}`, who: 'none' },
};

// ---------- the codes ----------
const text = (v) => String(v ?? '').trim(),
  isLink = (v) => /^https:\/\//i.test(v),
  readJson = (f) => {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8')) || {};
    } catch {
      return {};
    }
  };
let conf = {},
  confAt = 0;
const codes = () => {
  if (Date.now() - confAt > 10_000) {
    conf = { ...readJson(CONF), ...readJson(KEPT) };
    confAt = Date.now();
  }
  return conf;
};
const ownOf = (venue) => text(codes()[venue]);
/** The code inside a link an exchange gave: ?ref=…, /join/…, /r/… Null when the link has to be used whole. */
function codeIn(venue, link) {
  const S = SITE[venue];
  if (S.whole) return null;
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  for (const [k, v] of u.searchParams)
    if (
      v &&
      /^(ref|r|c|code|referral|referralcode|referral_code|rcode|invitecode|invite_code|inviter?|channelid|affiliate_id)$/i.test(
        k,
      )
    )
      return v;
  const m = /\/(?:join|r|rf|ref|referral|invite|exch)\/([\w-]{2,64})\/?$/.exec(u.pathname);
  return m ? m[1] : null;
}
/** What to paste: a code, or an https link. Gives { ok } or { error } */
export function setLink(venue, value) {
  if (!SITE[venue] || SITE[venue].who === 'none') return { error: 'No programme there' };
  let v = text(value);
  if (v && isLink(v)) {
    try {
      v = new URL(v).href;
    } catch {
      return { error: 'This link is not complete' };
    }
    if (v.length > 400) return { error: 'This link is too long' };
    v = codeIn(venue, v) || v;
  } else if (v && !/^[\w.-]{2,80}$/.test(v)) return { error: 'Paste the code alone, or the whole link from https://' };
  else if (v && SITE[venue].whole) return { error: 'Paste the whole link it gave you, from https://' };
  const kept = readJson(KEPT);
  kept[venue] = v;
  fs.writeFileSync(KEPT, JSON.stringify(kept, null, 1), { mode: 0o600 });
  confAt = 0;
  return { ok: true };
}

// ---------- the addresses ----------
const PAIR = /^(.+?)[-_/]?(USDT|USDC|FDUSD|USD1|TUSD|USD)$/;
const withCode = (url, name, code) => {
  const [a, hash] = url.split('#');
  return `${a}${a.includes('?') ? '&' : '?'}${name}=${encodeURIComponent(code)}${hash ? `#${hash}` : ''}`;
};
/** Where /go/<venue> leads, and whether it carries the owner's code. sym: the venue's own name of a market, ".spot" added for a spot pair; join: the page where one signs up */
export function outbound(venue, { sym = '', join = false } = {}) {
  const S = Object.hasOwn(SITE, venue) && SITE[venue];
  if (!S) return null;
  const own = ownOf(venue),
    link = isLink(own) ? own : '',
    code = link ? '' : own;
  if (join) {
    const url = link || (code && S.join ? S.join(encodeURIComponent(code)) : '');
    return { url: url || S.home, referral: !!url };
  }
  let s = String(sym)
    .replace(/[?#&=%\\"'<>\s]/g, '')
    .replace(/\.{2,}/g, '')
    .replace(/^\/+/, '') // it stays the name of a market, and cannot climb to another page of the site
    .slice(0, 80);
  const spot = /\.spot$/.test(s);
  if (spot) s = s.slice(0, -5);
  let url = S.home;
  if (s && spot && S.spot) {
    const m = PAIR.exec(s);
    if (m) url = S.spot(encodeURI(m[1]), m[2]);
  } else if (s && !spot) url = S.perp(encodeURI(s));
  const name = spot ? S.spotCode || S.code : S.code;
  if (code && name) return { url: withCode(url, typeof name === 'function' ? name(code) : name, code), referral: true };
  return { url, referral: false };
}
/** What a page has to know: where signing up from here pays the owner, and where a market's link already does. */
export const linksInfo = () => {
  const on = Object.keys(SITE).filter((v) => SITE[v].who !== 'none' && ownOf(v));
  return { join: on, carry: on.filter((v) => SITE[v].code && !isLink(ownOf(v))) };
};

// ---------- the clicks ----------
let clicks = readJson(CLICKS),
  saveT;
const save = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      fs.writeFileSync(CLICKS, JSON.stringify(clicks));
    } catch {
      /* best effort */
    }
  }, 1000);
};
export function countClick(venue, referral, join) {
  const day = new Date().toISOString().slice(0, 10),
    v = (clicks[venue] ||= { total: 0, referral: 0, days: {} });
  v.total++;
  if (referral) v.referral++;
  if (join) v.join = (v.join || 0) + 1;
  v.days[day] = (v.days[day] || 0) + 1;
  save();
}
export const clickStats = () => ({ set: linksInfo().join, venues: clicks });
/** The owner's table: every venue with a programme or without, its code, where its links lead, and the clicks of the last seven days. */
export function ownerLinks() {
  const since = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10),
    EX = {
      aster: 'BTCUSDT',
      edgex: 'BTCUSDC',
      variational: 'BTC-PERP',
      bullet: 'BTC-USD',
      bulk: 'BTC-USD',
      grvt: 'BTC_USDT_Perp',
      extended: 'BTC-USD',
      nado: 'BTC-PERP_USDT0',
      polymarket: '',
    };
  return Object.entries(SITE)
    .filter(([id]) => id !== 'dex')
    .map(([id, S]) => {
      const own = ownOf(id),
        c = clicks[id];
      return {
        id,
        code: own,
        who: S.who,
        need: S.need,
        pays: S.pays,
        note: S.note,
        get: S.get,
        whole: S.whole || undefined,
        market: outbound(id, { sym: EX[id] ?? 'BTC' }),
        join: own ? outbound(id, { join: true }) : null,
        clicks: c?.total || 0,
        week: c ? Object.entries(c.days).reduce((s, [d, n]) => s + (d >= since ? n : 0), 0) : 0,
        signups: c?.join || 0,
      };
    });
}
