// Where the large accounts wait to buy and to sell. On Hyperliquid the open orders of every account are public: here are the limit orders of the three hundred
// accounts with the most open, and of those somebody follows, added up by account and by price.
// A market maker says a new price every minute on both sides, and nobody can read an intention in it: those are left out. What stays was left there.
import fs from 'node:fs';
import { xm, atExit } from './store.mjs';
import { hl } from './exchanges/hl.mjs';
import { accounts } from './whales.mjs';
import { num, sleep } from './util.mjs';
import { inData } from './config.mjs';

const FILE = inData('whaleorders.json'),
  MIN = 60_000,
  LEAST = 100_000, // dollars at one price for it to be told
  MOST = 300, // accounts asked
  SPAN = 0.02, // the orders of one account within 2% of each other are one
  OLD = 90 * MIN, // not told past that age
  O = new Map(); // address → { at, l: [what levels() gives] }
try {
  for (const [a, at, l] of JSON.parse(fs.readFileSync(FILE, 'utf8'))) if (Date.now() - at < OLD) O.set(a, { at, l });
} catch {
  /* first start */
}
atExit.push(() => {
  if (O.size) fs.writeFileSync(FILE, JSON.stringify([...O].map(([a, x]) => [a, x.at, x.l])));
});

/** The open orders of one account (frontendOpenOrders) → what waits, and where: [{ k: market, side, px, lo, hi, usd, n: orders, t: since when, close: it only closes a position }], prices as the exchange writes them. */
export function levels(list, t = Date.now(), least = LEAST) {
  const by = new Map(),
    out = [];
  for (const o of list || []) {
    const px = num(o.limitPx),
      q = num(o.sz);
    if (o.isTrigger || !(px > 0) || !(q > 0) || /^@|\//.test(o.coin)) continue; // a stop waits for a price, it is not in the book; @1 and PURR/USDC are spot
    if (!by.has(o.coin)) by.set(o.coin, []);
    by.get(o.coin).push({ px, q, side: o.side === 'B' ? 'buy' : 'sell', t: o.timestamp, close: !!o.reduceOnly });
  }
  for (const [k, l] of by) {
    const many = l.length > 20,
      fresh = (s) => l.some((o) => o.side === s && t - o.t < 10 * MIN);
    if (many && fresh('buy') && fresh('sell')) continue;
    for (const side of ['buy', 'sell']) {
      let g = null;
      const end = () => {
        if (g?.usd >= least) out.push({ ...g, px: g.usd / g.q, usd: Math.round(g.usd), q: undefined }); // the average price, by size
        g = null;
      };
      for (const o of l
        .filter((o) => o.side === side && t - o.t >= (many ? 60 : 5) * MIN)
        .sort((a, b) => a.px - b.px)) {
        if (g && o.px > g.lo * (1 + SPAN)) end();
        g ||= { k, side, lo: o.px, hi: o.px, usd: 0, q: 0, n: 0, t: o.t, close: true };
        g.hi = o.px;
        g.usd += o.px * o.q;
        g.q += o.q;
        g.n++;
        g.t = Math.min(g.t, o.t);
        g.close &&= o.close;
      }
      end();
    }
  }
  return out;
}
/** the orders of one account now, its stocks included */
export const ordersOf = async (a, x, prio) =>
  (
    await Promise.all(
      ['', ...(x ? ['xyz'] : [])].map((dex) =>
        hl({ type: 'frontendOpenOrders', user: a, ...(dex ? { dex } : {}) }, prio),
      ),
    )
  ).flat();
const r6 = (v) => +v.toPrecision(6);
/** one level in words the pages read: the price of one coin, and how far it is. null once the price has gone past it: it was filled or taken back */
export function toldOrder(a, o) {
  const m = xm.get(`hyperliquid:${o.k}`),
    now = m && (m.mid ?? m.mark);
  if (!(now > 0) || (o.side === 'buy' ? o.px >= now : o.px <= now)) return null;
  return {
    a,
    n: `${a.slice(0, 6)}…${a.slice(-4)}`,
    base: m.base,
    side: o.side,
    usd: o.usd,
    px: r6(o.px / m.mult),
    lo: o.n > 1 && o.hi > o.lo ? r6(o.lo / m.mult) : undefined,
    hi: o.n > 1 && o.hi > o.lo ? r6(o.hi / m.mult) : undefined,
    k: o.n,
    t: o.t,
    close: o.close || undefined,
    off: +(o.px / now - 1).toFixed(4),
  };
}
const all = () => {
  const t = Date.now(),
    out = [];
  for (const [a, x] of O)
    if (t - x.at < OLD)
      for (const o of x.l) {
        const w = toldOrder(a, o);
        if (w) out.push(w);
      }
  return out.sort((a, b) => b.usd - a.usd);
};
/** of one asset, the largest first: { buy: [], sell: [] }, within half and twice the price */
export function waitsOf(base) {
  const l = all().filter((x) => x.base === base && x.off > -0.5 && x.off < 1);
  return {
    buy: l.filter((x) => x.side === 'buy').slice(0, 8),
    sell: l.filter((x) => x.side === 'sell').slice(0, 8),
  };
}
/** of every asset, the largest first, those a month could reach */
export const waits = () =>
  all()
    .filter((x) => Math.abs(x.off) < 0.25)
    .slice(0, 60);
export const waitState = () => ({ asked: O.size, waiting: all().length });

/** An account with orders is asked again every ten minutes while somebody looks, one without every three quarters of an hour; four times less when nobody does. */
export async function startWaits(looks) {
  await sleep(20_000);
  for (;;) {
    const t = Date.now(),
      slow = looks() ? 1 : 4,
      on = accounts(MOST),
      keep = new Set(on.map((x) => x.a));
    for (const [a, x] of O) if (!keep.has(a) && t - x.at > OLD) O.delete(a);
    const due = on
      .filter((x) => {
        const o = O.get(x.a);
        return !o || t - o.at > (o.l.length ? (x.star ? 3 : 10) : x.star ? 10 : 45) * MIN * slow;
      })
      .slice(0, 12);
    if (!due.length) await sleep(10_000);
    for (const x of due)
      try {
        const l = levels(await ordersOf(x.a, x.x, 3));
        O.set(x.a, { at: Date.now(), l });
      } catch {
        const o = O.get(x.a);
        if (o) o.at += 2 * MIN;
        await sleep(3000);
      }
  }
}
