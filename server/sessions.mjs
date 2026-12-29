// The clock of the world's markets: where each is in its day (US equities, CME futures, currencies, Asia / Europe / US), what opens next, the days that are shut.
// When each asset moves is in usual.mjs.
import { fillHolidays, holidays } from './holidays.mjs';

const CAL = {
  us: 'https://phoenixcdn.trade/calendars/us_equities_extended.json',
  cme: 'https://phoenixcdn.trade/calendars/cme_commodities.json',
};
const cals = {};
async function loadCals() {
  for (const [k, u] of Object.entries(CAL)) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
      if (r.ok) cals[k] = fillHolidays(await r.json(), k);
      blocks.clear();
    } catch {
      /* keep the last one */
    }
  }
}

// ---------- time zones ----------
const fmt = (tz) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
const NY = fmt('America/New_York'),
  LDN = fmt('Europe/London');
function parts(f, ms) {
  const o = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { date: `${o.year}-${o.month}-${o.day}`, wd: o.weekday, sec: +o.hour * 3600 + +o.minute * 60 + +o.second };
}
const hms = (s) => {
  const [h, m, x] = s.split(':').map(Number);
  return h * 3600 + m * 60 + (x || 0);
};
/** UTC ms for a wall-clock time in a zone on a given zone date (searches the 3 nearby offsets). */
function zoned(f, date, sec) {
  const base = Date.parse(`${date}T00:00:00Z`) + sec * 1000;
  for (const off of [4, 5, 0, 1, 3, 6, -1]) {
    const t = base + off * 3600_000;
    const p = parts(f, t);
    if (p.date === date && Math.abs(p.sec - sec) < 2) return t;
  }
  return base + 5 * 3600_000;
}

/** the New York date of a moment, and the moment of an hour (seconds after midnight) of a New York date */
export const nyDate = (ms) => parts(NY, ms).date,
  newYork = (date, sec) => zoned(NY, date, sec);

// ---------- calendar phases ----------
const US_NAMES = {
  CASH_SESSION: 'Open',
  PRE_MARKET: 'Pre-market',
  POST_MARKET: 'After hours',
  OVERNIGHT: 'Overnight',
  INTERNAL: 'Closed',
};
function phaseAt(cal, kind, ms) {
  if (!cal) return null;
  const p = parts(NY, ms),
    day = cal.date_overrides?.[p.date] || cal.weekly_schedule?.[p.wd] || {};
  for (const [name, spans] of Object.entries(day)) {
    for (const s of spans || []) {
      const a = hms(s.start),
        b = s.end === '00:00:00' ? 86400 : hms(s.end);
      if (p.sec >= a && p.sec < b)
        return kind === 'us' ? US_NAMES[name] || name : name === 'active_hours' ? 'Open' : 'Closed';
    }
  }
  return 'Closed';
}
function nextChange(cal, kind, ms, want) {
  const cur = phaseAt(cal, kind, ms);
  for (let t = Math.ceil(ms / 300_000) * 300_000; t < ms + 6 * 86400_000; t += 300_000) {
    const ph = phaseAt(cal, kind, t);
    if (ph !== cur && (!want || ph === want)) return { phase: ph, at: t };
  }
  return null;
}
// global sessions: Asia from 00:00 UTC, Europe from London 08:00, US from New York 09:30, then after hours until 24:00 UTC
function bounds(dateUtc) {
  const d0 = Date.parse(`${dateUtc}T00:00:00Z`);
  const ldn = zoned(LDN, dateUtc, 8 * 3600),
    nyO = zoned(NY, dateUtc, 9.5 * 3600),
    nyC = zoned(NY, dateUtc, 16 * 3600);
  return [
    ['asia', d0, ldn],
    ['europe', ldn, nyO],
    ['us', nyO, nyC],
    ['after', nyC, d0 + 86400_000],
  ];
}
const SESS_NAME = { asia: 'Asia', europe: 'Europe', us: 'US', after: 'After hours' };
function sessionAt(ms) {
  const d = new Date(ms).toISOString().slice(0, 10);
  for (const [k, a, b] of bounds(d)) if (ms >= a && ms < b) return { k, name: SESS_NAME[k], start: a, end: b };
  return null;
}

/** the last regular close of Wall Street before this moment (holidays left out, early closes at their hour), null while its calendar is not here */
export function lastClose(ms = Date.now()) {
  if (!cals.us) return null;
  for (let i = 0; i < 9; i++) {
    const p = parts(NY, ms - i * 86400_000),
      end = (cals.us.date_overrides?.[p.date] || cals.us.weekly_schedule?.[p.wd] || {}).CASH_SESSION?.[0]?.end,
      t = end ? zoned(NY, p.date, hms(end)) : null;
    if (t && t <= ms) return t;
  }
  return null;
}
/** the calendars, for a page that needs them before anything else asked */
export const calendar = async () => {
  if (!cals.us) await loadCals();
};
export const cashOpen = (ms = Date.now()) => (cals.us ? (nextOpen(ms)?.at ?? null) : null);
/** when the cash session opens next: during it, the one after */
function nextOpen(ms) {
  const shut = phaseAt(cals.us, 'us', ms) === 'Open' ? nextChange(cals.us, 'us', ms) : { at: ms };
  return shut && nextChange(cals.us, 'us', shut.at, 'Open');
}
let told = { at: 0, d: null }; // the clock is read again every fifteen seconds at most: it goes through six days of calendar
function clock() {
  if (cals.us && Date.now() - told.at < 15_000) return told.d;
  told = { at: Date.now(), d: readClock() };
  return told.d;
}
function readClock() {
  const now = Date.now(),
    d = new Date(now).toISOString().slice(0, 10);
  const tl = [];
  // today, 00:00 to 24:00 UTC, every 15 minutes: the global session and where each home market is
  const d0 = Date.parse(`${d}T00:00:00Z`);
  for (let t = d0; t < d0 + 86400_000; t += 15 * 60_000)
    tl.push({ t, g: sessionAt(t)?.k, us: phaseAt(cals.us, 'us', t), cme: phaseAt(cals.cme, 'cme', t), fx: fxPhase(t) });
  // upcoming days whose US equities schedule differs from a normal week (holidays, early closes)
  const notes = [];
  for (let i = 0; i < 21; i++) {
    const t = now + i * 86400_000,
      p = parts(NY, t),
      o = cals.us?.date_overrides?.[p.date];
    if (!o || ['Sat', 'Sun'].includes(p.wd)) continue;
    const cash = o.CASH_SESSION?.[0];
    if (!cash)
      notes.push({
        date: p.date,
        wd: p.wd,
        text: 'US stock market closed',
        why: holidays(+p.date.slice(0, 4)).shut.get(p.date) || null,
        shut: true,
      });
    else if (cash.end !== '16:00:00')
      notes.push({ date: p.date, wd: p.wd, text: `US cash session closes early, ${cash.end.slice(0, 5)} New York` });
  }
  return {
    now,
    tl,
    notes: notes.filter((n, i, a) => a.findIndex((x) => x.date === n.date) === i).slice(0, 4),
    session: sessionAt(now),
    sessions: bounds(d).map(([k, a, b]) => ({ k, name: SESS_NAME[k], start: a, end: b })),
    us: { phase: phaseAt(cals.us, 'us', now), next: nextChange(cals.us, 'us', now), open: nextOpen(now) },
    cme: { phase: phaseAt(cals.cme, 'cme', now), next: nextChange(cals.cme, 'cme', now) },
    fx: { phase: fxPhase(now) },
  };
}

export function startSessions() {
  loadCals();
  setInterval(loadCals, 6 * 3600_000);
}
export const sessionsSnapshot = () => ({ clock: clock() });
/** has this market ('us' the shares, 'cme' the futures) been open for that long? null while its calendar is not here */
export const openFor = (kind, wait = 0, ms = Date.now()) =>
  cals[kind] ? [ms - wait, ms].every((t) => phaseAt(cals[kind], kind, t) === 'Open') : null;
/** Open, Pre-market, After hours, Overnight or Closed: the US share market right now, null while its calendar is not here */
export const usPhase = (ms = Date.now()) => phaseAt(cals.us, 'us', ms);

// ---------- opening hours of the market behind a perp, for shading charts ----------
// Stocks follow the US equities calendar (holidays, early closes, pre-market / after hours / overnight),
// commodities the CME calendar, FX the interbank week (Sunday 17:00 to Friday 17:00 New York).
function fxPhase(ms) {
  const p = parts(NY, ms);
  if (p.wd === 'Sat' || (p.wd === 'Sun' && p.sec < 17 * 3600) || (p.wd === 'Fri' && p.sec >= 17 * 3600))
    return 'Closed';
  return 'Open';
}
const KIND = { Stocks: 'us', Commodities: 'cme', FX: 'fx' };
const SHADE = { Open: 'open', 'Pre-market': 'ext', 'After hours': 'ext', Overnight: 'shut', Closed: 'shut' };
const BLOCK = 30 * 86400,
  FROM = Date.UTC(2009, 0) / 1000,
  blocks = new Map();
/** Thirty days of a market, step by step. Worked out once: it takes a few thousandths of a second, and a page can ask for years. */
function block(kind, step, i) {
  const k = `${kind}|${step}|${i}`,
    had = blocks.get(k);
  if (had) return had;
  const spans = [];
  for (let t = i * BLOCK; t < (i + 1) * BLOCK; t += step) {
    const ph = kind === 'fx' ? fxPhase(t * 1000) : phaseAt(cals[kind], kind, t * 1000) || 'Open',
      last = spans.at(-1);
    if (last && last[3] === ph) last[1] = t + step;
    else spans.push([t, t + step, SHADE[ph] || 'shut', ph]);
  }
  if (kind === 'fx' || cals[kind]) blocks.set(k, spans); // without its calendar yet, it is only a guess
  return spans;
}
/** Spans [startSec, endSec, 'open'|'ext'|'shut', phase name] covering from..to (unix seconds): 800 days at most, and no further than a month ahead. */
export function hoursFor(group, from, to) {
  const kind = Object.hasOwn(KIND, group) && KIND[group];
  to = Math.min(to, Date.now() / 1000 + BLOCK);
  from = Math.max(from, to - 800 * 86400, FROM);
  if (!kind || !(to > from)) return null;
  const step = to - from > 90 * 86400 ? 1800 : 900,
    first = Math.floor(from / step) * step,
    end = first + (Math.floor((to - first) / step) + 1) * step,
    spans = [];
  for (let i = Math.floor(first / BLOCK); i * BLOCK < end; i++)
    for (const [a, b, shade, ph] of block(kind, step, i)) {
      if (b <= first || a >= end) continue;
      const last = spans.at(-1),
        till = Math.min(b, end);
      if (last && last[3] === ph) last[1] = till;
      else spans.push([Math.max(a, first), till, shade, ph]);
    }
  return { kind, name: { us: 'US stock market', cme: 'CME futures', fx: 'FX market' }[kind], spans };
}
