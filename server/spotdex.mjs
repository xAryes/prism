// Tokens on Solana's DEXs, as Jupiter's token list sums them up (public, no key): price, volume, liquidity in the pools and holders of every token.
// A token is kept when it is the same thing as a perp Prism shows: verified by Jupiter, the same ticker, and a price close to the perp's.
import { getJSON, num, normalise } from './util.mjs';
import { priceThen } from './store.mjs';
import { classify } from './taxonomy.mjs';

const JUP = 'https://lite-api.jup.ag/tokens/v2',
  j = (url) => getJSON(url, { prio: 2, timeout: 25_000 });
const LEAST = 1000,
  SHARE = /^(stocks|equities|xstocks|ondo|prestocks|pre-ipo|tessera)$/;

/** What a ticker may stand for: itself ($WIF is WIF), the coin it wraps (cbBTC, WBTC), the metal (PAXG, XAUt0), or a share sold as a token (NVDAx, NVDAon, NVDA.US). */
function reads(sym, share) {
  const t = sym.replace(/^\$/, '').toUpperCase(),
    out = [normalise(t).base];
  let m;
  if (share) {
    if ((m = /^(.{2,})(?:\.US|ON|\.D)$/.exec(t))) out.push(normalise(m[1]).base);
    if ((m = /^(.+)X$/.exec(t))) out.push(normalise(m[1]).base);
    return out;
  }
  if ((m = /^(?:CB|W|X|Z)([A-Z]{3,5})$/.exec(t)) && m[1] !== 'SOL') out.push(m[1]);
  if ((m = /^(.{3,})0$/.exec(t))) out.push(m[1]);
  if (/^(PAXG|XAUT0?)$/.test(t)) out.push('GOLD');
  return out;
}
/** The asset a token is about, null when it is none of those shown. P: asset → { px: what its perp is worth, for one coin } */
function assetOf(P, x) {
  for (const b of reads(x.sym, x.share)) {
    const a = P.get(b);
    if (!a?.px) continue;
    const g = classify(b).group;
    if (g === 'FX' || x.share !== (g === 'Stocks')) continue;
    if (Math.abs(x.px / a.px - 1) <= (x.share ? 0.06 : 0.03)) return b;
  }
  return null;
}
const MINTS = new Set(),
  BLOCK = { n: 0, at: 0, ms: 400 };
let learnt = 0; // MINTS: the tokens followed; BLOCK: the last block seen, when, and how long one lasts
const asToken = (x) => {
  const s = x.stats24h || {};
  return {
    id: x.id,
    sym: x.symbol,
    name: x.name,
    share: (x.tags || []).some((t) => SHARE.test(t)),
    px: num(x.usdPrice),
    block: x.priceBlockId,
    ch24: s.priceChange == null ? null : num(s.priceChange) / 100,
    vol: (s.buyVolume || 0) + (s.sellVolume || 0),
    liq: num(x.liquidity),
    holders: num(x.holderCount),
  };
};
const known = (x) =>
  x.isVerified && x.usdPrice > 0 && !(x.tags || []).some((t) => t === 'lst' || t === 'stable' || t === 'deprecated');
/** Jupiter's price is the one of a token's last trade: how many seconds ago that was, from the block it was in. */
function clock(list) {
  const n = Math.max(0, ...list.map((x) => x.priceBlockId || 0)),
    t = Date.now();
  if (BLOCK.n && n > BLOCK.n && t - BLOCK.at > 25_000)
    BLOCK.ms = Math.min(1000, Math.max(50, (t - BLOCK.at) / (n - BLOCK.n)));
  if (n > BLOCK.n) Object.assign(BLOCK, { n, at: t });
}
const GAPS = new Map(); // token → its last readings of the gap with the perp, ten minutes of them: [[when, gap], …]
/** A pool's last trade lands a little above or below the next one: the gap shown is the middle reading of the last ten minutes. */
function gapOf(k, t, gap) {
  const l = (GAPS.get(k) || []).filter((x) => t - x[0] < 600_000);
  if (gap != null) l.push([t, gap]);
  if (!l.length) {
    GAPS.delete(k);
    return null;
  }
  GAPS.set(k, l);
  const s = l.map((x) => x[1]).sort((a, b) => a - b),
    i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
/** The tokens about an asset Prism shows. P: Map(asset → { px, m: the perp that leads it }). The whole verified list is five megabytes: read every six hours
 *  to learn which tokens are ours. In between, those are asked for by name, a hundred at a time. */
export async function dexTokens(P) {
  let list;
  const whole = Date.now() - learnt > 6 * 3600_000 || !MINTS.size;
  if (whole) list = await j(`${JUP}/tag?query=verified`);
  else {
    const ids = [...MINTS];
    list = [];
    for (let i = 0; i < ids.length; i += 100)
      list.push(...(await j(`${JUP}/search?query=${ids.slice(i, i + 100).join(',')}`)));
  }
  if (!Array.isArray(list) || !list.length) throw new Error('empty list');
  clock(list);
  const out = [],
    t = Date.now();
  if (whole) MINTS.clear();
  for (const x of list) {
    if (!known(x)) continue;
    const k = asToken(x),
      base = assetOf(P, k);
    if (!base) continue;
    if (whole && (k.vol > LEAST / 4 || k.liq > 50_000)) MINTS.add(k.id);
    const ago = Math.max(0, Math.round(((BLOCK.n - k.block) * BLOCK.ms + (t - BLOCK.at)) / 1000)),
      m = P.get(base).m,
      then = m ? priceThen(m, Math.floor(t / 1000) - ago) : null; // the perp at the very moment of that price
    if (k.vol >= LEAST)
      out.push({ ...k, base, ago, basis: gapOf(k.id, t, then ? then / (m.mult || 1) / k.px - 1 : null) });
  }
  if (whole && MINTS.size) learnt = t;
  return out;
}
