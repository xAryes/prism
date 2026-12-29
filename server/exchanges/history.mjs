// What the DEXs outside Solana publish about the past of one market: the funding it paid, and what takers bought and sold.
// Asked only for what a page shows, and kept for a while. Every answer comes back in one shape, oldest first, times in seconds.
import { getJSON, num } from '../util.mjs';
import { rest, ask, squid, GRVT, XT, NADO } from './rest.mjs';
import { hl } from './hl.mjs';
import { poolRate } from './lists.mjs';

const H = 3600,
  sec = () => Math.floor(Date.now() / 1000),
  hourOf = (t) => Math.floor(t / H) * H;
const j = (url, prio = 1) => getJSON(url, { prio, timeout: 15_000 });
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : null;
};
const tidy = (l) =>
  [...new Map(l.filter((x) => x[0] > 0 && Number.isFinite(x[1])).map((x) => [x[0], x])).values()].sort(
    (a, b) => a[0] - b[0],
  );

const kept = new Map();
/** fn's answer, good for `ms`. Two callers share one request; when it fails the last answer stands (null if there never was one) and it is asked again a minute later. */
export function keep(k, ms, fn) {
  let h = kept.get(k);
  if (h) kept.delete(k);
  else h = { v: null, at: 0, on: null };
  kept.set(k, h);
  if (kept.size > 3000) kept.delete(kept.keys().next().value);
  if (Date.now() - h.at < ms) return Promise.resolve(h.v);
  return (h.on ||= Promise.resolve()
    .then(fn)
    .then(
      (v) => {
        h.v = v;
        h.at = Date.now();
        return v;
      },
      () => {
        h.at = Date.now() - ms + 60_000;
        return h.v;
      },
    )
    .finally(() => {
      h.on = null;
    }));
}

// ---------- funding ----------
/** Asks for older and older pages until `from` is covered. page(end): the rows up to that moment (ms, null = now) */
async function pages(from, page, max = 4) {
  let out = [],
    end = null;
  for (let i = 0; i < max; i++) {
    const l = tidy(await page(end));
    if (!l.length) break;
    out = [...l, ...out];
    if (l[0][0] <= from || l[0][0] * 1000 === end) break;
    end = l[0][0] * 1000;
  }
  return tidy(out);
}
// each reader gives the settlements: [when it was paid, the rate of the whole period before it]
const FUND = {
  hyperliquid: (m, from, prio) =>
    hl({ type: 'fundingHistory', coin: m.sym, startTime: Math.max(from, sec() - 495 * H) * 1000 }, prio).then((l) =>
      l.map((x) => [x.time / 1000, num(x.fundingRate)]),
    ),
  aster: (m, from, prio) =>
    j(
      `https://fapi.asterdex.com/fapi/v1/fundingRate?symbol=${encodeURIComponent(m.sym)}&startTime=${from * 1000}&limit=1000`,
      prio,
    ).then((l) => l.map((x) => [x.fundingTime / 1000, num(x.fundingRate)])),
  lighter: (m, from, prio) =>
    j(
      `https://mainnet.zklighter.elliot.ai/api/v1/fundings?market_id=${m.id}&resolution=1h&start_timestamp=${Math.max(from, sec() - 495 * H)}&end_timestamp=${sec()}&count_back=${Math.min(495, Math.ceil((sec() - from) / H))}`,
      prio,
    ).then((d) => d.fundings.map((x) => [x.timestamp, (num(x.rate) / 100) * (x.direction === 'short' ? -1 : 1)])),
  edgex: (m, from, prio) =>
    pages(
      from,
      async (end) =>
        (
          await j(
            `https://edgex-prod-v2.edgex.exchange/api/v2/public/funding/getFundingRatePage?contractId=${m.id}&size=100&filterSettlementFundingRate=true${end ? `&filterEndTimeExclusive=${end}` : ''}`,
            prio,
          )
        ).data.dataList.map((x) => [x.fundingTime / 1000, num(x.fundingRate)]),
      6,
    ),
  // in percent
  grvt: (m, from, prio) =>
    ask(`${GRVT}/funding`, { instrument: m.sym, limit: 500 }, prio).then((d) =>
      d.result.map((x) => [Number(x.funding_time) / 1e9, num(x.funding_rate) / 100]),
    ),
  extended: (m, from, prio) =>
    j(
      `${XT}/info/${encodeURIComponent(m.sym)}/funding?startTime=${from * 1000}&endTime=${Date.now()}&limit=3000`,
      prio,
    ).then((d) => d.data.map((x) => [x.T / 1000, num(x.f)])),
  nado: (m, from, prio) =>
    ask(
      `${NADO}/v1`,
      { funding_rate_history: { product_id: m.id, limit: Math.min(500, Math.ceil((sec() - from) / H)) } },
      prio,
    ).then((d) => d.funding_rates.map((x) => [+x.timestamp, x.funding_rate_x18 / 1e18])),
  // the rate runs all the time, and is written down every hour for each pool: the one of the pool that holds the most of this coin. There, a minus is what a side pays
  gmx: (m, from, prio) =>
    squid(
      `{ fundingRateSnapshots(limit: 1000, orderBy: snapshotTimestamp_DESC, where: { marketAddress_eq: "${m.id}", snapshotTimestamp_gte: ${Math.max(from, sec() - 990 * H)} }) { snapshotTimestamp fundingFactorPerSecondLong fundingFactorPerSecondShort } }`,
      prio,
    ).then((d) =>
      d.fundingRateSnapshots.map((x) => [
        x.snapshotTimestamp,
        (poolRate(-Number(x.fundingFactorPerSecondLong), -Number(x.fundingFactorPerSecondShort)) / 1e30) * H,
      ]),
    ),
};
/** Settlements → a rate for every hour: Map(start of the hour → what a position paid during it). The period now running takes the rate the exchange announces for it.
 *  every: hours between two payments, when the list says it (a short answer does not show it) */
export function hourly(list, now1h, every) {
  const s = tidy(list.map(([t, r]) => [Math.round(t / H) * H, r])),
    out = new Map();
  if (!s.length) return out;
  const usual =
    every >= 1 && every <= 8
      ? every
      : s.length > 1
        ? Math.min(8, median(s.slice(1).map((x, i) => (x[0] - s[i][0]) / H)) || 8)
        : 8;
  s.forEach(([t, r], i) => {
    const gap = i ? (t - s[i - 1][0]) / H : usual,
      n = gap >= 1 && gap <= 8 ? gap : usual;
    for (let k = 1; k <= n; k++) out.set(t - k * H, r / n);
  });
  const last = s[s.length - 1][0],
    h = hourOf(sec());
  if (Number.isFinite(now1h) && h - last <= 9 * H) for (let t = last; t <= h; t += H) out.set(t, now1h);
  return out;
}
export const hasFunding = (m) => !!FUND[m.venue];
/** What a market has settled since a moment: [[when, rate of the whole period before it], …], oldest first. */
export const settled = (m, from, prio = 2) => FUND[m.venue](m, from, prio).then(tidy);
/** What one market of a DEX paid hour by hour: Map(hour → rate), null when its exchange does not answer. hours: 72, 336 or 2160 (three
 *  weeks at most on those that settle every hour). prio 2: in the background */
export async function fundingOf(m, hours = 336, prio = 1) {
  if (!FUND[m.venue]) return null;
  const n = hours > 400 ? 2160 : hours > 80 ? 336 : 72,
    l = await keep(`f|${m.k}|${n}`, 30 * 60_000, () => FUND[m.venue](m, hourOf(sec()) - (n + 1) * H, prio).then(tidy));
  return l?.length ? hourly(l, m.rate1h, m.fh) : null;
}

// ---------- what takers bought and sold ----------
const takers = async (m, n) =>
  (await rest[m.venue].candles(m.sym, '1h', n, {}, m)).map((c) => [c.time, c.buy, c.volume - c.buy]);
const TAKER = { aster: takers, edgex: takers }; // their candles say what takers bought
export const hasTaker = (m) => !!TAKER[m.venue];
/** Dollars bought and sold by takers in each hour: [[start of the hour, bought, sold], …]. */
export const takerOf = (m, n = 73) =>
  TAKER[m.venue] ? keep(`t|${m.k}|${n}`, 120_000, () => TAKER[m.venue](m, n).then(tidy)) : Promise.resolve(null);
