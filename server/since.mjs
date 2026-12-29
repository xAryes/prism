// Stocks since Wall Street closed: each stock perp against the last regular close of its share, step by step from that close to now. While the share
// market is shut the perps are the only price there is; while it trades, this is its day as the perps make it.
import fs from 'node:fs';
import { calendar, lastClose, cashOpen, usPhase } from './sessions.mjs';
import { stockPerps, closeOf } from './stocks.mjs';
import { pool } from './util.mjs';
import { inData } from './config.mjs';

/** candle, its seconds, the longest window it is used for in hours: a line has 40 to 100 points */
const STEPS = [
    ['5m', 300, 4],
    ['15m', 900, 22],
    ['1h', 3600, Infinity],
  ],
  SAVE = inData('since.json');
/** rows: asset → its price at each step, in dollars for one share */
let d = { at: 0, from: 0, step: 0, rows: {} },
  busy = false;
try {
  d = { ...d, ...JSON.parse(fs.readFileSync(SAVE, 'utf8')) };
} catch {
  /* first run */
}

/** the price at each step from `from`: the opening of its candle, else the last price before it */
function stepped(cs, from, step, to, k) {
  const out = [];
  let i = 0,
    last = null;
  for (let t = from; t <= to; t += step) {
    while (i < cs.length && cs[i].time < t) last = cs[i++].close;
    const p = cs[i]?.time === t ? cs[i].open : last;
    out.push(p > 0 ? +(p / k).toPrecision(7) : null);
  }
  return out;
}
async function round(getCandles) {
  await calendar();
  const now = Date.now(),
    from = lastClose(now - 600_000);
  if (!from) return; // ten minutes for Nasdaq to publish the close
  const [tf, step] = STEPS.find((s) => (now - from) / 3600_000 <= s[2]),
    n = Math.min(1000, Math.ceil((now - from) / 1000 / step) + 3),
    same = d.from === from && d.step === step,
    rows = same ? d.rows : {},
    seen = new Set();
  if (!same && d.from !== from) d = { at: 0, from, step, rows }; // a new close: each line is told as soon as it is read
  await pool(stockPerps(), 3, async ({ base, ms }) => {
    for (const m of ms.slice(0, 2)) {
      const cs = (await getCandles(m.venue, m.sym, tf, n, { prio: 2 }).catch(() => null))?.candles;
      if (!cs?.length) continue;
      const p = stepped(cs, from / 1000, step, now / 1000, m.mult || 1);
      if (!p.some((x) => x > 0)) continue;
      rows[base] = p;
      seen.add(base);
      return;
    }
  });
  if (!seen.size) return;
  const here = new Set(stockPerps().map((x) => x.base));
  for (const b in rows) if (!here.has(b)) delete rows[b];
  d = { at: Date.now(), from, step, rows };
  try {
    fs.writeFileSync(SAVE, JSON.stringify(d));
  } catch {
    /* best effort */
  }
}
/** What is known now; older than `old` ms, it is read again for the next question. Each line: what it is measured from, then the distance at each step in
 *  thousandths of a percent. perp: that stock has no share here, or its close is not known yet, so its perp's own price at the close stands for it. */
export function since(getCandles, old = 600_000) {
  if (!busy && Date.now() - d.at > Math.min(old, (d.step || 3600) * 1000)) {
    busy = true;
    round(getCandles)
      .catch((e) => console.log('since', e.message))
      .finally(() => {
        busy = false;
      });
  }
  const rows = {};
  for (const [b, p] of Object.entries(d.rows)) {
    const own = closeOf(b, d.from),
      ref = own ?? p.find((x) => x > 0);
    if (ref > 0)
      rows[b] = {
        ref,
        perp: own == null || undefined,
        v: p.map((x) => (x > 0 ? Math.round((x / ref - 1) * 1e5) : null)),
      };
  }
  return { at: d.at, now: Date.now(), from: d.from, step: d.step, phase: usPhase(), open: cashOpen(), rows };
}
