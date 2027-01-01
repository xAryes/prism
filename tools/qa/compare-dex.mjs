// One poll, two readings of the same response. Never start the server or read a contributor's data folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// [price, funding, open interest, 24h volume]. Raw units are left intact, including two-sided counts.
const raw = {
  hyperliquid: ({ main: [meta, ctx] }, x) => {
    const s = ctx[meta.universe.findIndex((m) => m.name === x.sym)];
    if (s) return [s.midPx ?? s.markPx, s.funding, s.openInterest + ' coins (both)', s.dayNtlVlm];
  },
  extended: ({ list }, x) => {
    const s = list.data.find((r) => r.name === x.sym).marketStats;
    return [s.markPrice, s.fundingRate, s.openInterest + ' (both)', s.dailyVolume + ' (both)'];
  },
  variational: ({ stats }, x) => {
    const s = stats.listings.find((r) => r.ticker === x.sym);
    return [
      s.mark_price,
      s.funding?.last?.interval_rate,
      [s.open_interest?.long_open_interest, s.open_interest?.short_open_interest],
      s.volume_24h,
    ];
  },
  edgex: ({ tick }, x) => {
    const s = tick.data.find((r) => r.contractId === x.id);
    return [s.markPrice, s.fundingRate, s.openInterest + ' coins (both)', s.value];
  },
  grvt: ({ ticks }, x) => {
    const s = ticks.get(x.sym);
    return [s.mark_price, s.funding_rate + '%', s.open_interest + ' coins', [s.buy_volume_24h_q, s.sell_volume_24h_q]];
  },
  nado: ({ con }, x) => {
    const s = Object.values(con).find((r) => r.ticker_id === x.sym);
    return [s.mark_price, s.funding_rate + ' / day', s.open_interest_usd + ' (both)', s.quote_volume];
  },
  lighter: ({ stats, ob, fund }, x) => {
    const s = stats?.[x.id] ?? ob.order_book_details.find((r) => r.symbol === x.sym);
    return [
      s.mark_price,
      stats
        ? s.current_funding_rate + '%'
        : fund?.funding_rates?.find((r) => r.exchange === 'lighter' && r.symbol === x.sym)?.rate,
      s.open_interest,
      s.daily_quote_token_volume,
    ];
  },
  aster: ({ prem, tick, oi }, x) => {
    const s = prem.find((r) => r.symbol === x.sym);
    return [s.markPrice, s.lastFundingRate, oi.get(x.sym), tick.find((r) => r.symbol === x.sym).quoteVolume];
  },
  gmx: ({ ticks, tokens, info, vol }, x) => {
    const t = ticks.find((r) => r.tokenSymbol === x.sym);
    const dec = tokens.tokens.find((r) => r.address === t.tokenAddress).decimals;
    const pools = info.markets.filter(
      (r) => r.isListed && r.indexToken === t.tokenAddress && !/deprecated/i.test(r.name),
    );
    const units = (v) => (v == null ? null : Number(v) / 1e30);
    return [
      Number(t.minPrice) / 10 ** (30 - dec),
      pools.map((r) => [units(r.fundingRateLong), units(r.fundingRateShort)]),
      pools.map((r) => [units(r.openInterestLong), units(r.openInterestShort)]),
      pools.map((r) => units(vol?.get(r.marketToken.toLowerCase()))),
    ];
  },
};
const show = (v) =>
  Array.isArray(v)
    ? v.map(show).join(' + ')
    : v == null || v === '' || /^(undefined|null|NaN)/.test(v)
      ? '--'
      : String(v);
export function comparison(id, d, rows, midOf) {
  const result = [];
  for (const x of [...rows].sort((a, b) => b.vol - a.vol)) {
    const values = raw[id](d, x);
    if (!values) continue;
    const prism = [x.mid ?? midOf(x.bid, x.ask, x.px, x.last), x.f1h, x.oi, x.vol];
    result.push(
      ...['price', 'funding', 'open interest', 'volume 24h'].map((figure, i) => ({
        market: x.sym,
        figure,
        Prism: show(prism[i]),
        DEX: show(values[i]),
      })),
    );
    if (result.length === 12) break;
  }
  return result;
}
async function run(id) {
  if (!Object.hasOwn(raw, id)) throw Error('Choose a list reader: ' + Object.keys(raw).join(', '));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-compare-'));
  process.env.PRISM_DATA = dir;
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const { EXCHANGES } = await import('../../server/exchanges/index.mjs'),
    { parse } = await import('../../server/exchanges/lists.mjs'),
    { midOf } = await import('../../server/store.mjs');
  let response;
  const original = parse[id];
  parse[id] = (d) => {
    response = d;
    return original(d);
  };
  const list = await EXCHANGES[id].poll();
  if (!response) throw Error('The reader must pass the public response through parse.' + id);
  if (id === 'aster') {
    const { getJSON } = await import('../../server/util.mjs');
    for (const x of [...list].sort((a, b) => b.vol - a.vol).slice(0, 3)) {
      const o = await getJSON('https://fapi.asterdex.com/fapi/v1/openInterest?symbol=' + encodeURIComponent(x.sym));
      response.oi.set(x.sym, Number(o.openInterest));
    }
  }
  const out = comparison(id, response, id === 'aster' ? original(response) : list, midOf);
  console.log(id + ' · Prism uses the mid when available, hourly funding as a fraction and one-sided dollars.');
  console.log('The DEX column keeps the published mark or mid and funding period. Separate amounts are joined with +.');
  if (id === 'gmx')
    console.log(
      'GMX shows the low oracle price and the yearly rates, open interest and volume by pool, scaled from fixed point.',
    );
  console.table(out);
  if (out.length !== 12) throw Error('Fewer than three markets answered.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await run(process.argv[2]?.toLowerCase());
    process.exit(0);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
