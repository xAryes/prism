// Stocks: the real share behind every stock perp, with its tokens on the spot markets, from Nasdaq's public API (no key):
// last price and market status (every minute), company facts (sector, market cap, dividends, every 6 hours),
// the earnings calendar for the next 30 days, and the last four reports with their surprise.
import fs from 'node:fs';
import { markets, xm, leadOf, livePrice, leadThen } from './store.mjs';
import { classify, cleanName } from './taxonomy.mjs';
import { spotOf, spotLead } from './spot.mjs';
import { usPhase, lastClose, newYork } from './sessions.mjs';
import { freshPrices } from './exchanges/index.mjs';
import { homeQuote, homeNow, startHomes } from './homes.mjs';
import { sleep } from './util.mjs';
import { inData } from './config.mjs';

const API = 'https://api.nasdaq.com/api';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
// perp ticker → listed ticker, where they differ; perps on indices or non-US shares have no Nasdaq quote
const LISTED = { SKHY: null, SKHYNIX: null, SAMSUNG: null, SP500: null, NDX: null, DRAM: null, UNITREE: null };
const SAVE = inData('stocks.json');

let st = { quotes: {}, facts: {}, earnings: {}, history: {}, kinds: {}, at: 0 };
try {
  st = { ...st, ...JSON.parse(fs.readFileSync(SAVE, 'utf8')) };
} catch {
  /* first run */
}
const save = () => {
  try {
    fs.writeFileSync(SAVE, JSON.stringify(st));
  } catch {
    /* best effort */
  }
};

// Phoenix publishes the next report of every stock it lists, further ahead than the calendar below reaches
const TOLD = new Map(),
  WHEN = { bmo: 'before the open', amc: 'after the close' };
export function learnReport(base, list) {
  const today = new Date().toISOString().slice(0, 10),
    n = (list || [])
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x?.date) && x.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (n) TOLD.set(base, { date: n.date, time: WHEN[n.time] || 'time not set' });
  else TOLD.delete(base);
}
/** the next report: Nasdaq's, with what analysts expect, else Phoenix's date with what the same quarter earned a year ago */
export function nextReport(base, t) {
  const today = new Date().toISOString().slice(0, 10),
    n = st.earnings[t],
    p = TOLD.get(base);
  if (n?.date >= today) return n.time === 'time not set' && p?.date === n.date ? { ...n, time: p.time } : n;
  return p?.date >= today ? { ...p, est: null, lastYear: st.history[t]?.[3]?.eps ?? null, quarter: null } : null;
}

let gap = Promise.resolve(),
  queued = 0;
/** the minute, for the address of what must be of now: without it Nasdaq answers with a copy it keeps, forty minutes old at times */
const fresh = () => `&m=${Math.floor(Date.now() / 60_000)}`;
export async function nasdaq(p) {
  // one request every 400ms: Nasdaq throttles bursts
  const run = gap.then(async () => {
    const r = await fetch(`${API}${p}`, {
      headers: { 'user-agent': UA, accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`nasdaq ${r.status}`);
    return r.json();
  });
  queued++;
  gap = run
    .catch(() => {})
    .then(() => {
      queued--;
      return sleep(400);
    });
  return run;
}
const money = (s) => {
  const n = parseFloat(String(s || '').replace(/[$,%]/g, ''));
  return Number.isFinite(n) ? n : null;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** the minute a share last traded, in ms: "Dec 28, 2026 2:29 AM ET". Null when only the day is given: its market is shut */
export function tradeAt(ts) {
  const m = /^(\w{3}) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))? ([AP])M/.exec(ts || ''),
    mo = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  if (!mo) return null;
  return newYork(
    `${m[3]}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`,
    ((m[4] % 12) + (m[7] === 'P' ? 12 : 0)) * 3600 + m[5] * 60 + (m[6] ? +m[6] : 30),
  );
}
/** What the page compares: the share, and its perp at the minute the share last traded. A minute already noted keeps its price, the record of the perp is one hour long */
function withPerp(base, q, was) {
  const t = tradeAt(q.ts);
  return {
    ...q,
    t,
    perp: (t && ((q.t === t && q.perp) || (was?.t === t && was.perp) || leadThen(base, t))) || undefined,
  };
}

/** every stock perp by asset, the largest first: Solana's venues and the exchanges */
function perpsBy() {
  const by = new Map(),
    put = (m) => {
      const l = by.get(m.base);
      if (l) l.push(m);
      else by.set(m.base, [m]);
    };
  for (const m of markets.values()) if (m.group === 'Stocks' && m.oi > 0) put(m);
  for (const m of xm.values()) if (m.oi > 0 && classify(m.base).group === 'Stocks') put(m);
  for (const l of by.values()) l.sort((a, b) => b.oi - a.oi);
  return by;
}
const listed = (base) => (base in LISTED ? LISTED[base] : base),
  one = (m) => {
    const p = m.mid ?? m.mark;
    return p ? p / (m.mult || 1) : null;
  };
const tickers = () => [...new Set([...perpsBy().keys()].map(listed).filter(Boolean))];

/** Nasdaq keeps shares and funds apart: the side that answered is remembered */
const isFund = (t) => (st.kinds[t] || (['Indices', 'ETFs'].includes(classify(t).cat) ? 'etf' : 'stocks')) === 'etf';
async function quotes(list = tickers()) {
  for (const t of list) {
    try {
      const ask = async (k) => {
        const d = (await nasdaq(`/quote/${t}/info?assetclass=${k}${fresh()}`)).data;
        if (d?.primaryData) st.kinds[t] = k;
        return d?.primaryData ? d : null;
      };
      const d =
        (await ask(isFund(t) ? 'etf' : 'stocks')) || (st.kinds[t] ? null : await ask(isFund(t) ? 'stocks' : 'etf'));
      if (!d) continue;
      // far from the perp of now, the ticker belongs to somebody else
      const p = d.primaryData,
        chg = money(p.netChange),
        trades = /^(u\.s\. trading|market open|open)/i.test(d.marketStatus),
        L = perpsBy().get(Object.keys(LISTED).find((b) => LISTED[b] === t) || t),
        M = L && leadOf(L),
        last = money(p.lastSalePrice);
      if (M && !livePrice(M.base)) await freshPrices();
      const now = M && livePrice(M.base, M.venue),
        perp = now || (M && one(M));
      if (perp && last && Math.abs(perp / last - 1) > 0.3) {
        delete st.quotes[t];
        st.kinds[t] = 'none';
        continue;
      }
      const at = tradeAt(p.lastTradeTimestamp);
      if (at && at < st.quotes[t]?.t) continue; // an older copy than the one already read
      st.quotes[t] = withPerp(
        M?.base || t,
        {
          name: cleanName(d.companyName),
          last,
          chg: money(p.percentageChange) / 100,
          status: usPhase() || (trades ? 'Open' : 'Closed'),
          ts: p.lastTradeTimestamp,
          at: Date.now(),
          events: (d.notifications || [])
            .flatMap((n) => (n.eventTypes || []).map((e) => e.message))
            .filter((m) => m && !/Dorsey Wright|Discover why/i.test(m))
            .slice(0, 3),
          // the last regular close and its hour. Once shut, Nasdaq's price is that close; at any other time its change is counted from it. While its status and the calendar disagree (the minute of the close) the one before is kept
          close:
            usPhase() && last && trades === (usPhase() === 'Open')
              ? { t: lastClose(), px: /^closed/i.test(d.marketStatus) || chg == null ? last : +(last - chg).toFixed(4) }
              : st.quotes[t]?.close,
        },
        st.quotes[t],
      );
    } catch {
      /* next round */
    }
  }
}
async function facts(list = tickers()) {
  for (const t of list) {
    if (st.kinds[t] === 'none') continue;
    try {
      const d =
        (await nasdaq(`/quote/${t}/summary?assetclass=${isFund(t) ? 'etf' : 'stocks'}${fresh()}`)).data?.summaryData ||
        {};
      const v = (k) => d[k]?.value;
      st.facts[t] = {
        sector: v('Sector'),
        industry: v('Industry'),
        mcap: money(v('MarketCap')),
        prevClose: money(v('PreviousClose')),
        range52: v('FiftTwoWeekHighLow'),
        target: money(v('OneYrTarget')),
        yield: v('Yield'),
        exDiv: v('ExDividendDate'),
        at: Date.now(),
      };
      if (!isFund(t)) {
        const e = (await nasdaq(`/company/${t}/earnings-surprise`)).data?.earningsSurpriseTable?.rows || [];
        st.history[t] = e.slice(0, 4).map((r) => ({
          q: r.fiscalQtrEnd,
          date: r.dateReported,
          eps: money(r.eps),
          est: money(r.consensusForecast),
          surprise: money(r.percentageSurprise),
        }));
      }
    } catch {
      /* next round */
    }
  }
}
async function calendar() {
  const want = new Set(tickers()),
    out = {};
  for (let i = 0; i < 60; i++) {
    // two months ahead
    const d = new Date(Date.now() + i * 86400_000),
      wd = d.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    const date = d.toISOString().slice(0, 10);
    try {
      for (const r of (await nasdaq(`/calendar/earnings?date=${date}`)).data?.rows || []) {
        if (!want.has(r.symbol) || out[r.symbol]) continue;
        out[r.symbol] = {
          date,
          time:
            r.time === 'time-pre-market'
              ? 'before the open'
              : r.time === 'time-after-hours'
                ? 'after the close'
                : 'time not set',
          est: money(r.epsForecast),
          lastYear: money(r.lastYearEPS),
          quarter: r.fiscalQuarterEnding,
        };
      }
    } catch {
      /* skip day */
    }
  }
  st.earnings = out;
}

/** the reports of the two weeks to come: [{ base, date, time }], the stocks with the most money in their perps first */
export function reportsSoon(days = 14) {
  const end = new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10),
    big = (l) => l.reduce((a, m) => a + (m.oi || 0), 0);
  return [...perpsBy()]
    .sort((a, b) => big(b[1]) - big(a[1]))
    .map(([base]) => {
      const r = nextReport(base, listed(base));
      return r && r.date <= end ? { base, date: r.date, time: r.time } : null;
    })
    .filter(Boolean);
}

let round = null,
  turn = null,
  timer = null,
  begun = false,
  looks = () => 0;
/** somebody asks for the shares: quotes older than a minute are read again now */
export const freshQuotes = () => {
  if (begun && !turn && Date.now() - st.at > 60_000) round();
};
const asking = new Map();
/** The row of one share, for its own page: a quote older than twenty seconds is read again first, before the others, and waited for a moment. */
export async function shareNow(base) {
  const ms = perpsBy().get(base);
  if (!ms) return null;
  const t = listed(base),
    us = t && st.kinds[t] !== 'none',
    q = us ? st.quotes[t] : homeQuote(base);
  if (begun && queued < 6 && Date.now() - (q?.at || 0) > (q?.home && q.status !== 'Open' ? 300_000 : 20_000)) {
    if (!asking.has(base))
      asking.set(
        base,
        (us ? quotes([t]) : homeNow(base)).catch(() => {}).finally(() => asking.delete(base)),
      );
    await Promise.race([asking.get(base), sleep(2500)]);
  }
  return rowFor(base, ms, true);
}

/** viewers(): how many pages are open right now */
export function startStocks(mirror, viewers = () => 0) {
  looks = viewers;
  startHomes(() => perpsBy().keys(), viewers);
  if (mirror) {
    /* a second Prism takes Nasdaq's figures from the first */
    const copy = async () => {
      try {
        const d = await mirror.get('/api/stocks');
        st.at = d.at;
        for (const r of d.rows)
          if (r.ticker) {
            if (r.quote?.last > 0) st.quotes[r.ticker] = withPerp(r.base, r.quote, st.quotes[r.ticker]);
            if (r.facts) st.facts[r.ticker] = r.facts;
            if (r.earnings) st.earnings[r.ticker] = r.earnings;
            if (r.history?.length) st.history[r.ticker] = r.history;
          }
      } catch {
        /* next minute */
      }
      setTimeout(copy, 60_000);
    };
    copy();
    // what the first one does not know yet is asked here, once every ten minutes
    const rest = async () => {
      const l = tickers().filter((t) => st.kinds[t] !== 'none' && Date.now() - (st.quotes[t]?.at || 0) > 540_000);
      await quotes(l).catch(() => {});
      await facts(l.filter((t) => !st.facts[t])).catch(() => {});
      st.at ||= Date.now();
      setTimeout(rest, 600_000);
    };
    setTimeout(rest, 45_000);
    return;
  }
  // a round of quotes every minute while somebody looks, every five when nobody does; opening the page starts one
  round = () => {
    if (turn) return;
    clearTimeout(timer);
    turn = quotes()
      .catch(() => {})
      .then(() => {
        st.at = Date.now();
        save();
        turn = null;
        timer = setTimeout(round, looks() ? 60_000 : 300_000);
      });
  };
  const slow = async () => {
    await facts().catch(() => {});
    await calendar().catch(() => {});
    save();
    setTimeout(slow, 6 * 3600_000);
  };
  timer = setTimeout(() => {
    begun = true;
    round();
  }, 20_000);
  setTimeout(slow, 40_000);
}

/** the last regular close of the share, when it is the one asked for */
export function closeOf(base, at) {
  const h = homeQuote(base);
  if (h) return h.close.px; // its own market's last close, whatever New York does
  const t = listed(base),
    q = t && st.quotes[t];
  if (!(q?.last > 0)) return null;
  if (q.close?.t === at) return q.close.px;
  return !q.close && /^(Closed|Overnight)$/.test(usPhase() || '') && q.at > at + 600_000 ? q.last : null; // read by an older version: once shut, the last price is the close
}
/** every stock with its perps, the leading one first */
export const stockPerps = () =>
  [...perpsBy()].map(([base, ms]) => {
    const L = leadOf(ms);
    return { base, ms: L ? [L, ...ms.filter((m) => m !== L)] : ms };
  });

/** One row per stock: the share, every perp on it (the largest first), its tokens on the spot markets, facts and reports.
 *  brief: what the pages need, they have the perps' live figures already */
export function stocksSnapshot(brief = false) {
  return { at: st.at, rows: [...perpsBy()].map(([base, ms]) => rowFor(base, ms, brief)).sort((a, b) => b.oi - a.oi) };
}
function rowFor(base, ms, brief) {
  const t = listed(base),
    q = t ? st.quotes[t] : null,
    all = spotOf(base),
    best = all.length ? spotLead(all) : null,
    tok = best ? [best, ...all.filter((r) => r !== best)] : [];
  return {
    base,
    ticker: t,
    cat: classify(base).cat,
    quote: q || homeQuote(base),
    facts: t ? st.facts[t] || null : null,
    earnings: t ? nextReport(base, t) : null,
    history: t ? st.history[t] || [] : [],
    perps: (brief ? ms.slice(0, 1) : ms).map((m) => ({
      k: m.k,
      venue: m.venue,
      mid: one(m),
      oi: m.oi,
      vol24: m.vol24,
      rate1h: m.rate1h,
    })),
    // basis: how far the perp was above the token when that exchange's list was read
    tokens: tok.slice(0, 8).map((r) => ({
      venue: r.venue,
      token: r.token,
      px: r.px,
      vol24: Math.round(r.vol24 || 0),
      basis: r.basis == null ? null : +r.basis.toFixed(6),
      at: r.at,
    })),
    oi: ms.reduce((a, m) => a + m.oi, 0),
  };
}
