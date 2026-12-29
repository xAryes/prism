// A year of open interest for each DEX, week by week: who gains and who loses. The daily figures are DefiLlama's (free API, asked four times a day).
// A week is the middle one of its seven days, so a day that went wrong over there does not show. Kept in .cache/dexhist.json.
import fs from 'node:fs';
import { every, getJSON } from './util.mjs';
import { inData } from './config.mjs';

const SAVE = inData('dexhist.json'),
  WEEKS = 53,
  DAY = 86400;
const FROM =
  'https://api.llama.fi/overview/open-interest?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=false';
/** each DEX under its names over there: edgeX opened a second version in August, GM Trade is counted as GMX on Solana */
export const NAMES = {
  hyperliquid: ['Hyperliquid Perps'],
  aster: ['Aster Perps'],
  variational: ['Variational'],
  lighter: ['Lighter Perps'],
  grvt: ['Grvt Perps'],
  phoenix: ['Phoenix Perp'],
  edgex: ['edgeX Perps', 'edgeX V2'],
  gmtrade: ['GMX Solana'],
  jupiter: ['Jupiter Perpetual Exchange'],
  extended: ['Extended Perps'],
  pacifica: ['Pacifica Perps'],
  gmx: ['GMX EVM'],
  nado: ['Nado Perps'],
  bulk: ['BULK'],
  bullet: ['Bullet Perps'],
};
const TIMES = { bulk: 0.5 }; // counted there on both sides
// days that are wrong there: edgeX while its positions moved to the second version, Pacifica when it was halved twice
const DOUBT = { edgex: [['2026-08-06', '2026-08-15']], pacifica: [['2026-07-19', '2026-08-29']] };
const mid = (l) => {
  const s = l.filter((v) => v > 0).sort((a, b) => a - b),
    n = s.length;
  return !n ? null : n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10),
  short = (v) => (v == null ? null : +v.toPrecision(4));

/** rows: [[unix seconds of the day, { name: dollars }], …] → { t: [the last day of each week], dex: { id: { w: [dollars], last, m1: thirty days ago } } } */
export function weekly(rows) {
  const days = rows.slice(-WEEKS * 7),
    n = days.length,
    dex = {};
  if (n < 60) return null;
  for (const [id, names] of Object.entries(NAMES)) {
    const own = days.map(([t, x]) => {
      const v = names.reduce((s, k) => s + (x[k] || 0), 0) * (TIMES[id] || 1),
        d = day(t);
      return v > 0 && !DOUBT[id]?.some(([a, b]) => d >= a && d <= b) ? v : null;
    });
    // a day far under or far over those around it is a mistake, not a day
    const clean = own.map((v, i) => {
      if (v == null) return null;
      const a = mid(own.slice(Math.max(0, i - 8), i)),
        b = mid(own.slice(i + 1, i + 9));
      return a && b && (v < 0.45 * Math.min(a, b) || v > 2.2 * Math.max(a, b)) ? null : v;
    });
    const w = [];
    for (let i = n % 7; i < n; i += 7) w.push(mid(clean.slice(i, i + 7)));
    // a week with nothing between two that have something: on the line between them
    for (let i = 1; i < w.length - 1; i++)
      if (w[i] == null && w[i - 1] != null) {
        const j = w.findIndex((v, k) => k > i && v != null);
        if (j > 0) w[i] = w[i - 1] + (w[j] - w[i - 1]) / (j - i + 1);
      }
    const last = [...clean].reverse().find((v) => v != null);
    if (last) dex[id] = { w: w.map(short), last: short(last), m1: short(mid(clean.slice(-32, -28))) };
  }
  const t = [];
  for (let i = n % 7; i < n; i += 7) t.push(days[i + 6][0]);
  return { t, dex };
}

let kept = null;
try {
  kept = JSON.parse(fs.readFileSync(SAVE, 'utf8'));
} catch {
  /* the first time */
}
async function read() {
  if (kept && Date.now() - kept.at < 5.5 * 3600e3) return;
  const d = await getJSON(FROM, { timeout: 40_000, prio: 0 }),
    x = weekly(d.totalDataChartBreakdown || []);
  if (!x) return;
  kept = { at: Date.now(), ...x };
  fs.writeFileSync(`${SAVE}.tmp`, JSON.stringify(kept));
  fs.renameSync(`${SAVE}.tmp`, SAVE);
}
const quiet = (e) => console.error('[dexhist]', e.message);
export function startDexHist() {
  read().catch(quiet);
  every(600_000, read, quiet);
}
export const dexHist = () => kept || { t: [], dex: {} };
