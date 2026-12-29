// What $10K really pays to the order book of each market when it is bought and sold once: the spread, and the levels it goes through. The lists of the DEXs
// only give their best prices, and a small market takes far more than its spread. One book at a time on each DEX, the largest assets first, then the oldest
// reading again: quicker while somebody looks. A book already followed for a page costs no request. Kept on disk, so a restart begins with the last readings.
//   m.ten   the share of the $10K lost over both ways, -1 when one side of the book holds less than that
//   m.tenAt when it was read
import fs from 'node:fs';
import { markets, xm, atExit, TEN_MS as KEEP } from './store.mjs';
import { rest } from './exchanges/rest.mjs';
import { feedOf } from './exchanges/feeds.mjs';
import { roundTrip } from './livebook.mjs';
import { inData } from './config.mjs';

const FILE = inData('costs.json'),
  AGAIN = 600_000,
  IDLE = 10_000,
  NEAR = 35_000, // a book as old as that is as good as a new question
  PACE = { pacifica: 5000, hyperliquid: 1500, lighter: 1500 },
  LEAST = 2e4; // LEAST: the open interest a market needs to be read

/** adapters: every DEX of this server · looking(): how many pages are open */
export function startCosts(adapters, looking) {
  const saved = new Map(),
    had = new Map(),
    OI = new Map(),
    bad = new Map();
  let ranked = 0,
    feed = null;
  try {
    for (const [k, ten, at] of JSON.parse(fs.readFileSync(FILE, 'utf8')))
      if (Date.now() - at < KEEP) saved.set(k, [ten, at]);
  } catch {
    /* first start */
  }
  const all = function* () {
    yield* markets.values();
    yield* xm.values();
  };
  const text = () => {
    const t = Date.now(),
      out = [...saved].filter(([k, x]) => !had.has(k) && t - x[1] < KEEP).map(([k, x]) => [k, ...x]);
    for (const m of all()) if (m.tenAt && t - m.tenAt < KEEP && !m.tenSaid) out.push([m.k, m.ten, m.tenAt]);
    return JSON.stringify(out);
  };
  /** how much of each asset is open, and on how many DEXs: an asset that has one market has nothing to be compared with */
  const rank = () => {
    if (Date.now() - ranked < 30_000) return;
    ranked = Date.now();
    OI.clear();
    for (const m of all()) {
      if (!m.tenAt && !had.has(m.k) && saved.has(m.k)) {
        [m.ten, m.tenAt] = saved.get(m.k);
        m.dirty = true;
        had.set(m.k, 1);
      }
      if (m.oi > 0) {
        const x = OI.get(m.base) || [0, 0];
        x[0] += m.oi;
        x[1]++;
        OI.set(m.base, x);
      }
    }
  };
  const next = (v) => {
    rank();
    const t = Date.now();
    let best = null,
      top = 0;
    for (const m of all()) {
      if (m.venue !== v || m.rfq || !(m.oi >= LEAST) || t - (m.tenTry || 0) < AGAIN) continue;
      const x = OI.get(m.base);
      if (!x || x[1] < 2) continue;
      const s = m.tenAt ? 1 + t - m.tenAt : 1e14 + x[0];
      if (s > top) {
        top = s;
        best = m;
      }
    }
    return best;
  };
  // Lighter allows few questions a minute and gives the whole book to whoever listens: one market after the other on a connection of its own
  const heard = (m) =>
    new Promise((yes, no) => {
      let off = null;
      const over = (f, x) => {
          clearTimeout(t);
          setTimeout(() => off?.(), 0);
          f(x);
        },
        t = setTimeout(() => over(no, new Error('no book')), 6000);
      feed ||= feedOf('lighter', null, { idleMs: 15_000 });
      off = feed(m.sym, { id: m.id }, { book: (bids, asks) => over(yes, { bids, asks }) });
    });
  const book = (m, deep) =>
    m.whole && Date.now() - m.book?.rx < NEAR
      ? { bids: m.whole[0], asks: m.whole[1] }
      : m.venue === 'lighter'
        ? heard(m)
        : m.x
          ? rest[m.venue].book(m.sym, deep, { id: m.id })
          : adapters[m.venue].book(m.sym);
  async function turn(v) {
    const m = next(v),
      near = m?.whole && Date.now() - m.book?.rx < NEAR;
    let wait = !m ? 5000 : near ? 50 : looking() > 0 ? PACE[v] || 1000 : IDLE;
    if (m) {
      m.tenTry = Date.now();
      try {
        let b = await book(m, false),
          ten = roundTrip(b.bids, b.asks);
        if (ten === -1 && m.x && !near) {
          b = await book(m, true);
          ten = roundTrip(b.bids, b.asks);
        }
        if (ten != null) {
          if (m.ten !== ten) m.dirty = true;
          m.ten = ten;
          m.tenAt = Date.now();
        }
        bad.delete(v);
      } catch {
        const n = (bad.get(v) || 0) + 1;
        bad.set(v, n);
        m.tenTry -= AGAIN - 60_000;
        wait = Math.min(120_000, 3000 * 2 ** n);
      }
    }
    setTimeout(turn, wait, v);
  }
  let i = 0;
  for (const [v, a] of Object.entries(adapters))
    if (a.meta.covers?.book && (a.book || rest[v]?.book)) setTimeout(turn, 15_000 + 400 * i++, v);
  setInterval(() => {
    fs.promises
      .writeFile(`${FILE}.tmp`, text())
      .then(() => fs.promises.rename(`${FILE}.tmp`, FILE))
      .catch(() => {
        /* in ten minutes */
      });
  }, 600_000);
  atExit.push(() => {
    const s = text();
    if (s.length > 2) {
      fs.writeFileSync(FILE, s);
    }
  });
}
