// Two studies of stock perps against the listed share (Nasdaq daily prices, public; perp prices from the venue's own hourly candles):
//  - earnings: how much of the share's move the perp had already made overnight, while the share market was shut
//  - weekends: where the perp stood the evening before the open, when no share had traded since the close, and how close that came
// Recomputed every 6 hours, and every hour while the open of this week is waited for. Times are New York market times: 16:00 for the close, 09:00 for the perp after a report, 20:00 the evening before for a weekend call.
import fs from 'node:fs';
import { inData } from './config.mjs';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
let gap = Promise.resolve();
async function nasdaq(p) {
  const run = gap.then(async () => {
    const r = await fetch(`https://api.nasdaq.com/api${p}`, {
      headers: { 'user-agent': UA, accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  });
  gap = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 450)));
  return run;
}
const money = (x) => {
  const n = parseFloat(String(x ?? '').replace(/[$,]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const iso = (mdy) => {
  const m = /^(\d+)\/(\d+)\/(\d+)$/.exec(mdy || '');
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
};
// UTC seconds of a New York wall time on a date
function nyTime(dateISO, hh, mm) {
  const guess = Date.parse(`${dateISO}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`) / 1000;
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = f
      .format(new Date(guess * 1000))
      .split(':')
      .map(Number),
    off = (hh * 60 + mm - (h * 60 + m)) * 60;
  return guess + off;
}
/** When a weekend call is read, in UTC seconds: 20:00 in New York the evening before the open, the hour shares begin to trade again overnight. Later than that the perp has the share itself to follow, and calls nothing */
export const callTime = (open) => nyTime(new Date(Date.parse(open) - 86400_000).toISOString().slice(0, 10), 20, 0);
async function daily(ticker) {
  const to = new Date().toISOString().slice(0, 10),
    from = new Date(Date.now() - 75 * 86400_000).toISOString().slice(0, 10);
  const rows =
    (await nasdaq(`/quote/${ticker}/historical?assetclass=stocks&fromdate=${from}&todate=${to}&limit=80`)).data
      ?.tradesTable?.rows || [];
  return rows
    .map((r) => ({ date: iso(r.date), open: money(r.open), close: money(r.close) }))
    .filter((r) => r.date && r.close)
    .sort((a, b) => a.date.localeCompare(b.date));
}
// price at a moment from hourly candles: the open of the candle that starts at or just before it
function priceAt(cs, t) {
  let p = null;
  for (const c of cs) {
    if (c.time > t) break;
    p = c.time + 3600 > t ? c.open : c.close;
  }
  return p;
}

// kept in .cache/studies.json: a restart shows the last round at once
const FILE = inData('studies.json'),
  READ = 'evening', // how a weekend call is read: a round kept from another rule is not shown
  S = { at: 0, read: READ, earnings: [], weekends: [], summary: null };
try {
  const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (Date.now() - d.at < 4 * 86400_000 && d.summary && d.read === READ) Object.assign(S, d);
} catch {
  /* the first round fills it */
}

export async function runStudies(rows, getCandles) {
  const earn = [],
    wk = [],
    prio = S.at ? 2 : 1; // with nothing to show yet, it does not wait behind all that is read in the background after a start
  const big = rows
    .filter((r) => r.ticker && r.perps?.length)
    .sort((a, b) => b.perps.reduce((x, p) => x + (p.oi || 0), 0) - a.perps.reduce((x, p) => x + (p.oi || 0), 0))
    .slice(0, 25);
  for (const r of big) {
    try {
      const d = await daily(r.ticker);
      if (d.length < 10) continue;
      let cs = null;
      for (const p of [...r.perps].sort(
        (a, b) => a.k.startsWith('pacifica:') - b.k.startsWith('pacifica:') || (b.oi || 0) - (a.oi || 0),
      )) {
        const [venue, ...rest] = p.k.split(':');
        const c = (await getCandles(venue, rest.join(':'), '1h', 1000, { prio }).catch(() => null))?.candles || [];
        if (c.length > 200) {
          cs = c;
          break;
        }
      }
      if (!cs) continue;
      const first = cs[0].time;
      // earnings in the window: share close the day before -> close the day after; the perp's overnight move after the report day's close
      for (const h of r.history || []) {
        const day = iso(h.date);
        if (!day) continue;
        const i = d.findIndex((x) => x.date === day);
        if (i < 1 || i >= d.length - 1) continue;
        const before = d[i - 1],
          on = d[i],
          after = d[i + 1];
        if (nyTime(before.date, 16, 0) < first) continue;
        const shareMove = after.close / before.close - 1;
        const pClose = priceAt(cs, nyTime(on.date, 16, 0)),
          pPre = priceAt(cs, nyTime(after.date, 9, 0));
        if (!pClose || !pPre) continue;
        const overnight = pPre / pClose - 1,
          shareGap = after.open / on.close - 1;
        earn.push({
          base: r.base,
          date: day,
          surprise: h.surprise,
          shareMove,
          shareGap,
          perpOvernight: overnight,
          called: Math.abs(shareGap) > 0.003 ? overnight / shareGap : null,
        });
      }
      // weekends: Friday close -> Monday open (first trading day after a gap of 2+ days)
      for (let i = 1; i < d.length; i++) {
        const a = d[i - 1],
          b = d[i];
        if ((Date.parse(b.date) - Date.parse(a.date)) / 86400_000 < 3) continue;
        const t0 = nyTime(a.date, 16, 0),
          t1 = callTime(b.date);
        if (t0 < first || t1 > cs[cs.length - 1].time) continue;
        const p0 = priceAt(cs, t0),
          p1 = priceAt(cs, t1);
        if (!p0 || !p1) continue;
        const said = p1 / p0 - 1,
          was = b.open / a.close - 1;
        wk.push({ base: r.base, fri: a.date, mon: b.date, said, was, miss: was - said });
      }
    } catch {
      /* that stock next round */
    }
  }
  if (!wk.length && !earn.length) return; // nothing could be read this time: the last round stands
  const sign = (x) => (Math.abs(x) < 0.001 ? 0 : Math.sign(x));
  const dirOk = wk.filter((w) => sign(w.was) !== 0).map((w) => sign(w.said) === sign(w.was));
  const med = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : null;
  };
  S.earnings = earn.sort((a, b) => b.date.localeCompare(a.date));
  S.weekends = wk.sort((a, b) => b.mon.localeCompare(a.mon) || Math.abs(b.was) - Math.abs(a.was));
  S.summary = {
    weekends: wk.length,
    rightWay: dirOk.length ? dirOk.filter(Boolean).length / dirOk.length : null,
    medianMiss: med(wk.map((w) => Math.abs(w.miss))),
    medianGap: med(wk.map((w) => Math.abs(w.was))),
    earnings: earn.length,
    medianCalled: med(earn.filter((e) => e.called != null).map((e) => e.called)),
  };
  S.at = Date.now();
  try {
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(S));
    fs.renameSync(`${FILE}.tmp`, FILE);
  } catch {
    /* next round */
  }
}
export const studies = () => S;
/** Milliseconds to the next round. The open that says whether the last weekend was right comes with the prices of the day, in the evening of New York: from then on it is asked for each hour. */
export function nextRound(now = Date.now(), s = S) {
  const at = new Date(now),
    zone = { timeZone: 'America/New_York' },
    today = Date.parse(`${at.toLocaleDateString('en-CA', zone)}T12:00:00Z`),
    day = new Date(today).getUTCDay(),
    hour = +at.toLocaleString('en-GB', { ...zone, hour: '2-digit', hourCycle: 'h23' }),
    monday = new Date(today - (day - 1) * 86400_000).toISOString().slice(0, 10),
    due = (day === 1 ? hour >= 17 : day > 1 && day < 6) && !s.weekends.some((w) => w.mon >= monday);
  return s.at + (due ? 1 : 6) * 3600_000 - now;
}
