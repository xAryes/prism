// What CoinGecko says of the top coins (public, keyless): name, market value, rank, spot volume, all-time high, picture. Every ten minutes.
import { sleep } from './util.mjs';
import { xm, markets, leadOf } from './store.mjs';
import { classify, learnLogo, learnName } from './taxonomy.mjs';

const refs = { cg: {}, at: 0 };
const get = async (url) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
async function coingecko() {
  const out = {};
  for (const page of [1, 2, 3]) {
    let l;
    try {
      l = await get(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&page=${page}`);
    } catch (e) {
      if (page === 1) throw e;
      break;
    }
    for (const c of l) {
      const b = c.symbol.toUpperCase();
      if (out[b]) continue;
      out[b] = {
        name: c.name,
        mcap: c.market_cap,
        rank: c.market_cap_rank,
        spotVol: c.total_volume,
        ath: c.ath,
        athDate: c.ath_date?.slice(0, 10),
        px: c.current_price,
        pic: c.image?.replace('/large/', '/small/'),
      };
    }
    await sleep(6000); // free tier: a few calls a minute
  }
  refs.cg = out;
  refs.at = Date.now();
  for (const [b, c] of same()) {
    learnLogo(b, c.pic);
    learnName(b, c.name);
  }
}
/** CoinGecko also lists stocks as tokens (NVDA is one): only coins are looked up. Two coins can share a ticker: its one is ours only when its price fits (within 10%). → [[base, its entry], …] */
function same() {
  const by = new Map(),
    px = new Map();
  for (const m of [...xm.values(), ...markets.values()]) {
    const l = by.get(m.base);
    if (l) l.push(m);
    else by.set(m.base, [m]);
  }
  for (const [b, l] of by) {
    const m = leadOf(l);
    if (m) px.set(b, (m.mid ?? m.mark) / (m.mult || 1));
  }
  return [...px]
    .filter(([b]) => classify(b).group === 'Crypto' || /^(PAXG|XAUT)$/.test(b))
    .map(([b, p]) => [b, refs.cg[b.replace(/\.C$/, '')], p])
    .filter(([, c, p]) => c && p > 0 && c.px > 0 && Math.abs(c.px / p - 1) < 0.1);
}
export function startRefs() {
  const run = async () => {
    try {
      await coingecko();
      setTimeout(run, 600_000);
    } catch (e) {
      console.warn(`[refs] ${e.message}`);
      setTimeout(run, 120_000);
    }
  };
  setTimeout(run, 9000);
}

export function refsFor(bases) {
  const want = new Set(bases),
    out = {};
  for (const [b, c] of same())
    if (want.has(b)) {
      const { px, pic, ...cg } = c;
      out[b] = { cg };
    }
  return { at: { cg: refs.at }, coins: out };
}
