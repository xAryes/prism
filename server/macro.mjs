// The world around the perps, all public and keyless:
//  - the economic calendar: ForexFactory's week (impact, forecast, previous), then Nasdaq's days after it, and Nasdaq's figures once a release is out
//  - the crypto Fear & Greed index (alternative.me)
import fs from 'node:fs';
import { nasdaq } from './stocks.mjs';
import { newYork, nyDate } from './sessions.mjs';
import { inData } from './config.mjs';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const get = async (url) => {
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const M = { events: [], fng: null, at: {} },
  DAY = 86400_000;
const SAVE = inData('macro.json');
// what each source said last: ForexFactory's events, and Nasdaq's by New York date
let ff = [],
  days = {};
try {
  const d = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
  ff = d.ff || [];
  days = d.days || {};
  M.fng = d.fng || null;
} catch {
  /* first run */
}
const save = () => {
  try {
    fs.writeFileSync(SAVE, JSON.stringify({ ff, days, fng: M.fng }));
  } catch {
    /* best effort */
  }
};

// ---------- Nasdaq's days ----------
const CCY = {
  'United States': 'USD',
  'Euro Zone': 'EUR',
  Germany: 'EUR',
  'United Kingdom': 'GBP',
  Japan: 'JPY',
  China: 'CNY',
  Canada: 'CAD',
  Australia: 'AUD',
  Switzerland: 'CHF',
  'New Zealand': 'NZD',
};
// it lists everything and says nothing of the weight: these are kept
const TOP =
  /^((core )?(cpi|ppi|pce price index)|nonfarm payrolls|unemployment rate|gdp|fed interest rate decision|fomc (statement|press conference|meeting minutes)|(core )?retail sales|ism (services|manufacturing) pmi|jolts job openings|initial jobless claims|adp nonfarm employment change|average hourly earnings)$/i;
const MID =
  /^(cb consumer confidence|michigan (consumer sentiment|1-year inflation expectations)|chicago pmi|(core )?durable goods orders|(new|existing|pending) home sales|building permits|housing starts|philadelphia fed manufacturing index|ny empire state manufacturing index|s&p global (manufacturing|services) pmi|trade balance|goods trade balance|personal (spending|income)|industrial production|crude oil inventories|employment cost index|factory orders|fed chair .+|beige book)$/i;
const ELSE_TOP = /interest rate decision|deposit facility rate|^(cpi|gdp|unemployment rate|employment change)$/i,
  ELSE_MID =
    /^(german (cpi|zew economic sentiment|ifo business climate index)|(core|trimmed mean|tokyo core) cpi|retail sales|manufacturing pmi|ecb press conference|boj (press conference|summary of opinions)|rba meeting minutes|claimant count change|china loan prime rate 5y)$/i;
const weigh = (c, t) =>
  c === 'USD'
    ? TOP.test(t)
      ? 'high'
      : MID.test(t)
        ? 'medium'
        : null
    : ELSE_TOP.test(t)
      ? 'high'
      : ELSE_MID.test(t)
        ? 'medium'
        : null;
const said = (s) =>
  String(s ?? '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .trim() || null;
const named = (s) =>
  s
    .trim()
    .replace(/^ISM Non-Manufacturing/i, 'ISM Services')
    .replace(/^pce price index$/i, 'PCE Price Index')
    .replace(/^Michigan 1-Year/i, 'Michigan 1-year');
/** One New York day of Nasdaq's calendar. It files each day under the date after it, and gives New York hours. */
async function readDay(date) {
  const ask = new Date(Date.parse(`${date}T00:00:00Z`) + DAY).toISOString().slice(0, 10),
    rows = (await nasdaq(`/calendar/economicevents?date=${ask}&m=${Math.floor(Date.now() / 60_000)}`)).data?.rows || []; // m: else a stored copy comes back, without the results of the hour
  days[date] = {
    at: Date.now(),
    rows: rows
      .filter((r) => CCY[r.country] && /^\d\d:\d\d$/.test(r.gmt))
      .map((r) => {
        const [h, m] = r.gmt.split(':').map(Number);
        return {
          t: newYork(date, h * 3600 + m * 60),
          country: CCY[r.country],
          title: named(r.eventName),
          actual: said(r.actual),
          forecast: said(r.consensus),
          previous: said(r.previous),
        };
      }),
  };
}
// ---------- the two together ----------
// the same release under two names: "Non-Farm Employment Change" and "Nonfarm Payrolls"
const SAME = [
  [/non-?farm employment change|nonfarm payrolls/, 'nonfarm'],
  [/^adp.*/, 'adp'],
  [/unemployment claims|initial jobless claims/, 'claims'],
  [/(uom|michigan) consumer sentiment/, 'uom'],
  [/(uom|michigan).*inflation expectations/, 'uom inflation'],
  [/federal funds rate|fed interest rate decision/, 'fed'],
  [/ism (services|non-manufacturing) pmi/, 'ism services'],
  [/(ny )?empire state manufacturing index/, 'empire'],
  [/phil(ly|adelphia) fed manufacturing index/, 'philly'],
  [/^(s&p global |hcob )?manufacturing pmi/, 'pmi manufacturing'],
  [/^(s&p global |hcob )?services pmi/, 'pmi services'],
  [/fomc meeting minutes/, 'fomc minutes'],
  [
    /official bank rate|(boe|ecb|boj|boc|rba|snb|rbnz) .*rate( decision)?|cash rate|overnight rate|main refinancing rate|(boj )?policy rate/,
    'rate',
  ],
  [/core personal consumption.*|core pce price index/, 'core pce'],
];
const plain = (t) => {
  let s = t
    .toLowerCase()
    .replace(/\b(m\/m|y\/y|q\/q|final|prelim(inary)?|flash|advance|revised|german|french|tokyo)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, k] of SAME) if (re.test(s)) return k;
  return s;
};
const same = (a, b) => a != null && b != null && parseFloat(a) === parseFloat(b);
/** What came out, from Nasdaq's line of the same release: same country, same minute, same name. Among several lines of one name (over a month, over a year) only the one with the same forecast or the same previous figure. */
function outcome(e) {
  const l = Object.values(days)
    .flatMap((d) => d.rows)
    .filter(
      (r) =>
        r.actual && r.country === e.country && Math.abs(r.t - e.t) <= 5 * 60_000 && plain(r.title) === plain(e.title),
    );
  if (!l.length) return null;
  const hit =
    l.find((r) => same(r.forecast, e.forecast) && same(r.previous, e.previous)) ||
    l.find((r) => same(r.forecast, e.forecast)) ||
    l.find((r) => same(r.previous, e.previous));
  return hit ? hit.actual : l.length === 1 ? l[0].actual : null;
}
// Nasdaq lists a release twice, over a year and over a month or a quarter, and never says which is which: the larger first, it is nearly always the year's
const twice = (l, k) => {
  const v = [...new Set(l.map((r) => r[k]).filter(Boolean))].sort((a, b) => parseFloat(b) - parseFloat(a));
  return v.length ? v.slice(0, 2).join(' and ') : null;
};
function mix() {
  // ForexFactory covers whole weeks, Sunday to Saturday in New York: Nasdaq speaks for the days it does not reach
  const reach = ff.length ? Math.max(...ff.map((e) => e.t)) : 0,
    w = reach ? new Date(`${nyDate(reach)}T00:00:00Z`) : null,
    last = w ? new Date(+w + (6 - w.getUTCDay()) * DAY).toISOString().slice(0, 10) : '',
    far = [];
  for (const [date, d] of Object.entries(days))
    if (date > last) {
      const by = new Map();
      for (const r of d.rows) {
        const impact = weigh(r.country, r.title);
        if (!impact) continue;
        const k = `${r.t}|${r.country}|${r.title}`;
        if (by.has(k)) by.get(k).l.push(r);
        else by.set(k, { impact, l: [r] });
      }
      for (const { impact, l } of by.values())
        far.push({
          t: l[0].t,
          country: l[0].country,
          title: l[0].title,
          impact,
          forecast: twice(l, 'forecast'),
          previous: twice(l, 'previous'),
          actual: twice(l, 'actual'),
        });
    }
  const now = Date.now();
  M.events = [...ff.map((e) => ({ ...e, actual: e.t < now ? outcome(e) : null })), ...far].sort(
    (a, b) => a.t - b.t || (a.impact === 'high' ? -1 : 1),
  );
  M.at.events = now;
}
/** ForexFactory's week, and the next one once it is published */
async function week() {
  const d = await get('https://nfs.faireconomy.media/ff_calendar_thisweek.json'),
    next = await get('https://nfs.faireconomy.media/ff_calendar_nextweek.json').catch(() => []);
  const l = [...d, ...(Array.isArray(next) ? next : [])]
    .filter((e) => e.impact === 'High' || e.impact === 'Medium')
    .map((e) => ({
      t: Date.parse(e.date),
      country: e.country,
      title: e.title,
      impact: e.impact.toLowerCase(),
      forecast: e.forecast || null,
      previous: e.previous || null,
    }))
    .filter((e) => Number.isFinite(e.t));
  const from = Date.now() - 8 * DAY,
    k = (e) => `${e.t}|${e.country}|${e.title}`,
    now = new Set(l.map(k));
  if (l.length)
    ff = [...ff.filter((e) => e.t > from && e.t < Math.min(...l.map((x) => x.t)) && !now.has(k(e))), ...l].sort(
      (a, b) => a.t - b.t,
    );
  mix();
  save();
}
/** Nasdaq's days, a week back and two ahead: a day to come four times a day, the day of a release until its figure is out, a day gone by once more after it */
async function ahead() {
  const now = Date.now(),
    today = nyDate(now),
    at = (i) => new Date(Date.parse(`${today}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10);
  for (const d of Object.keys(days)) if (d < at(-8)) delete days[d];
  let n = 0;
  for (let i = 0; i < 21; i++) {
    const k = i < 14 ? i : 13 - i,
      date = at(k),
      d = days[date],
      age = d ? now - d.at : Infinity; // today first, then the days ahead, then those behind
    const waits =
      k === 0 || k === -1
        ? M.events.some(
            (e) =>
              nyDate(e.t) === date &&
              e.t < now - 60_000 &&
              now - e.t < 90 * 60_000 &&
              !e.actual &&
              (e.forecast || e.previous),
          )
        : false;
    if (
      age <
      (waits
        ? 2 * 60_000
        : k === 0
          ? 30 * 60_000
          : k > 0
            ? 6 * 3600_000
            : d && d.at > Date.parse(`${date}T00:00:00Z`) + 30 * 3600_000
              ? Infinity
              : 0)
    )
      continue;
    try {
      await readDay(date);
      n++;
      if (n % 5 === 0) mix();
    } catch (e) {
      console.warn(`[macro] ${date}: ${e.message}`);
      break;
    }
  }
  mix();
  if (n) save();
}
async function fearGreed() {
  const d = await get('https://api.alternative.me/fng/?limit=8');
  const x = d.data.map((r) => ({ v: +r.value, label: r.value_classification, t: +r.timestamp * 1000 }));
  M.fng = { now: x[0], week: x.slice(0, 8).reverse() };
  M.at.fng = Date.now();
}
function every(fn, ms, first) {
  const run = async () => {
    try {
      await fn();
    } catch (e) {
      console.warn(`[macro] ${fn.name}: ${e.message}`);
    }
    setTimeout(run, ms);
  };
  setTimeout(run, first);
}
export function startMacro() {
  if (ff.length || Object.keys(days).length) mix();
  every(week, 30 * 60_000, 2000);
  every(ahead, 2 * 60_000, 6000);
  every(fearGreed, 60 * 60_000, 3000);
}
export const macroSnapshot = () => M;
