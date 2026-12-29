// The shares whose home is not New York, the indices, and the few American tickers Nasdaq's API does not give: their last price from Yahoo's public charts,
// in dollars at the exchange rate of the moment. A market that is open is read every minute while somebody looks, a closed one every quarter of an hour.
import { getJSON } from './util.mjs';
import { livePrice, leadThen } from './store.mjs';
import { lastClose, usPhase } from './sessions.mjs';

/** asset → its ticker there, its currency (none: dollars, or the points of an index), its city (none: New York) */
const HOME = {
  SKHYNIX: ['000660.KS', 'KRW', 'Seoul'],
  SAMSUNG: ['005930.KS', 'KRW', 'Seoul'],
  HYUNDAI: ['005380.KS', 'KRW', 'Seoul'],
  KR200: ['^KS200', '', 'Seoul'],
  KIOXIA: ['285A.T', 'JPY', 'Tokyo'],
  JP225: ['^N225', '', 'Tokyo'],
  MINIMAX: ['0100.HK', 'HKD', 'Hong Kong'],
  ZHIPU: ['2513.HK', 'HKD', 'Hong Kong'],
  HK50: ['^HSI', '', 'Hong Kong'],
  UNITREE: ['688836.SS', 'CNY', 'Shanghai'],
  CXMT: ['688825.SS', 'CNY', 'Shanghai'],
  ZHONGJI: ['300308.SZ', 'CNY', 'Shenzhen'],
  GIGADEV: ['603986.SS', 'CNY', 'Shanghai'],
  SP500: ['^GSPC'],
  NDX: ['^NDX'],
  DJI: ['^DJI'],
  RUT: ['^RUT'],
  SKHY: ['SKHY'],
  DRAM: ['DRAM'],
  BMNR: ['BMNR'],
  SOXS: ['SOXS'],
  PURRDAT: ['PURR'],
  BOT: ['BOT'],
  BRKB: ['BRK-B'],
};
const NOTES = { ...HOME },
  Q = new Map(),
  FX = new Map(),
  MIN = 60_000;
const read = async (sym) =>
  (
    await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1h&range=1d`, {
      headers: { 'user-agent': 'Mozilla/5.0' },
      prio: 0,
    })
  )?.chart?.result?.[0]?.meta;
async function rate(ccy) {
  if (!ccy) return 1;
  const h = FX.get(ccy);
  if (h && Date.now() - h.at < 10 * MIN) return h.v;
  const m = await read(`${ccy}=X`).catch(() => null),
    v = m?.regularMarketPrice;
  if (v > 0) FX.set(ccy, { v, at: Date.now() });
  return FX.get(ccy)?.v ?? null;
}
/** its market works now: inside its hours, and a price of the last half hour */
const works = (m, now) => {
  const p = m.currentTradingPeriod?.regular;
  return !!p && now >= p.start * 1000 && now <= p.end * 1000 + 30 * MIN && now - m.regularMarketTime * 1000 < 30 * MIN;
};
/** the last regular close. While its market is open, that is the one before today's trades. city: where it trades, none is New York, whose closes are known by their hour (shut) */
export const closing = ({ city, open, was, last, t, shut }) =>
  open && was > 0 && (city || t > shut)
    ? { t: city ? null : shut, px: +was.toPrecision(7) }
    : { t: city ? t : shut, px: +last.toPrecision(7) };
async function one(base) {
  const [sym, ccy, city] = HOME[base],
    m = await read(sym),
    px = m?.regularMarketPrice,
    now = Date.now();
  if (!(px > 0)) return;
  const fx = await rate(ccy);
  if (!fx) return;
  const last = px / fx,
    perp = livePrice(base),
    was = m.previousClose ?? m.chartPreviousClose,
    open = city ? works(m, now) : usPhase() === 'Open';
  if (perp && Math.abs(perp / last - 1) > 0.3) return void Q.delete(base); // another share under the same ticker
  const t = m.regularMarketTime * 1000,
    old = Q.get(base); // these prices are late, twenty minutes in Seoul: the perp beside them is the one of the minute of that trade
  Q.set(base, {
    name: m.longName || m.shortName,
    last: +last.toPrecision(7),
    chg: was > 0 ? px / was - 1 : null,
    status: open ? 'Open' : 'Closed',
    at: now,
    t,
    perp: (old?.t === t && old.perp) || leadThen(base, t) || undefined,
    close: closing({ city, open, was: was / fx, last, t, shut: lastClose() }),
    home: { city: city || 'New York', ccy: ccy || '', px },
  });
}
/** the last price of its own market, in dollars, and its last close (the one before while it is open), or null */
export const homeQuote = (base) => Q.get(base) || null;
/** read again now, for whoever is looking at that share */
export const homeNow = async (base) => {
  if (HOME[base]) await one(base);
};
export const homeOf = (base) => (NOTES[base]?.[2] ? NOTES[base][2] : null);
/** bases(): the assets that have a perp now · looks(): how many pages are open */
export function startHomes(bases, looks) {
  const turn = async () => {
    for (const b of bases()) {
      if (!HOME[b]) continue;
      const q = Q.get(b),
        wait = !q ? 0 : q.status === 'Open' && looks() ? 50_000 : 15 * MIN;
      if (q && Date.now() - q.at < wait) continue;
      await one(b).catch((e) => {
        if (/40[34]/.test(e.message)) delete HOME[b];
      });
    }
  };
  const go = () =>
    turn()
      .catch(() => {})
      .finally(() => setTimeout(go, MIN));
  setTimeout(go, 15_000);
}

// ---------- when that market was open: the half hours it traded in, sixty days back, from the largest share of each city ----------
const LARGEST = {
    Seoul: '005930.KS',
    Tokyo: '7203.T',
    'Hong Kong': '0700.HK',
    Shanghai: '600519.SS',
    Shenzhen: '300750.SZ',
  },
  DAYS = new Map(),
  HALF = 1800;
// their closing times, local, and how far ahead of London they are. The charts miss or add a half hour around the closing auction: a day that ends near one of these ends there
const SHUTS = { Seoul: [9, 15.5], Tokyo: [9, 15.5], 'Hong Kong': [8, 16, 12], Shanghai: [8, 15], Shenzhen: [8, 15] };
async function daysOf(city) {
  const h = DAYS.get(city);
  if (h && Date.now() - h.at < 20 * MIN) return h.days;
  const t =
      (
        await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${LARGEST[city]}?interval=30m&range=60d`, {
          headers: { 'user-agent': 'Mozilla/5.0' },
          prio: 0,
        })
      )?.chart?.result?.[0]?.timestamp || [],
    days = [];
  for (const x of t) {
    const last = days.at(-1),
      at = Math.floor(x / HALF) * HALF;
    if (last && at - last[1] < 2 * 3600) last[1] = at + HALF;
    else days.push([at, at + HALF]);
  } // a lunch break belongs to the day
  const [ahead, ...shuts] = SHUTS[city];
  for (const d of days) {
    const h = (d[1] / 3600 + ahead) % 24,
      c = shuts.find((x) => Math.abs(h - x) <= 0.75);
    if (c != null) d[1] += (c - h) * 3600;
  }
  if (days.length) DAYS.set(city, { at: Date.now(), days });
  return days;
}
/** the same as hoursFor of sessions.mjs for a share that is at home elsewhere. What comes after its last day is not known, so nothing says when it opens next */
export async function homeHours(base, from, to) {
  const city = homeOf(base),
    days = city && (await daysOf(city).catch(() => []));
  if (!days?.length) return null;
  const spans = [];
  days.forEach(([a, b], i) => {
    if (i && days[i - 1][1] < a) spans.push([days[i - 1][1], a, 'shut', 'Closed']);
    spans.push([a, b, 'open', 'Open']);
  });
  const now = Date.now() / 1000;
  if (homeQuote(base)?.status === 'Open' && spans.at(-1)[1] < now) spans.at(-1)[1] = now + 60;
  const end = spans.at(-1)[1];
  if (to > end) spans.push([end, to, 'shut', 'Closed']);
  return { kind: 'home', name: city, spans: spans.filter((x) => x[1] > from && x[0] < to) };
}
