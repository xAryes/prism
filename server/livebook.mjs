// One full order book kept up to date from a snapshot and the changes that follow it. Prices come as text or numbers, sizes in coins.
// Out it goes at most every `ms`: the 40 best prices of each side as they are, then everything further away added up on round prices
// as far as 2% from the middle, so a page can draw any depth without the whole book.
const NEAR = 40,
  FAR = 0.02,
  LINES = 26;

/** A round step near one basis point of the price: 1 or 5 times a power of ten. */
export function roundStep(px, bp = 1) {
  const raw = (px * bp) / 1e4,
    p = 10 ** Math.floor(Math.log10(raw)),
    x = raw / p;
  return +((x < 2.3 ? 1 : x < 7.1 ? 5 : 10) * p).toPrecision(3);
}
/** Best first in, [near…, then the rest on round prices] out: steps of about one basis point as far as 0.75%, ten times wider from there to 2%.
 *  Each round price holds all that lies between it and the one before. `exact` is the price step a reader picked: the near part is then 26
 *  lines of that step, each with every order that belongs to it. */
export function pack(levels, side, mid, exact = 0) {
  const bid = side === 'bid',
    on = (p, step) => (bid ? Math.floor(p / step + 1e-7) : Math.ceil(p / step - 1e-7)) * step,
    out = [];
  let i = 0,
    last = null,
    q = 0;
  const put = () => {
      if (last != null) out.push([+last.toPrecision(10), +q.toPrecision(8)]);
    },
    add = (at, step, size) => {
      if (last == null || Math.abs(at - last) > step * 1e-6) {
        put();
        last = at;
        q = 0;
      }
      q += size;
    };
  if (!(exact > 0 && exact < mid / 10)) {
    out.push(...levels.slice(0, NEAR));
    i = out.length;
  } else
    for (; i < levels.length; i++) {
      const at = on(levels[i][0], exact);
      if (out.length === LINES - 1 && last != null && Math.abs(at - last) > exact * 1e-6) break;
      add(at, exact, levels[i][1]);
    }
  const fine = roundStep(mid);
  for (; i < levels.length; i++) {
    const [p, size] = levels[i],
      d = Math.abs(p / mid - 1);
    if (d > FAR) break;
    const step = d < 0.0075 ? fine : fine * 10;
    let at = on(p, step);
    if (last != null && (bid ? at > last : at < last)) at = last;
    add(at, step, size);
  }
  put();
  return out;
}

// ---------- what an order pays ----------
/** Both ways through a book, as a share of the size; -1 when it is too thin, null without a book. Levels are [price, size in coins], best first */
export function roundTrip(bids, asks, usd = 1e4) {
  if (!bids?.length || !asks?.length) return null;
  const mid = (bids[0][0] + asks[0][0]) / 2;
  if (!(mid > 0)) return null;
  const way = (l) => {
    let left = usd,
      coins = 0;
    for (const [p, q] of l) {
      const d = Math.min(left, p * q);
      coins += d / p;
      left -= d;
      if (left <= 0) return usd / coins / mid - 1;
    }
    return null;
  };
  const buy = way(asks),
    sell = way(bids);
  return buy == null || sell == null ? -1 : Math.max(0, buy - sell);
}
/** The same for a market maker that quotes a price for each size instead of a book: between its quotes for $1K and $100K, on the square root of the size, as what an order moves grows */
export function betweenQuotes(small, large, usd = 1e4) {
  const gap = (q) => {
      const b = +q?.bid,
        a = +q?.ask;
      return b > 0 && a >= b ? (a - b) / ((a + b) / 2) : null;
    },
    s = gap(small),
    l = gap(large);
  if (s == null || l == null) return null;
  return s + Math.max(0, l - s) * ((Math.sqrt(usd) - Math.sqrt(1e3)) / (Math.sqrt(1e5) - Math.sqrt(1e3)));
}

export class LiveBook {
  constructor(send, { ms = 200, broken = () => {} } = {}) {
    this.send = send;
    this.ms = ms;
    this.broken = broken;
    this.bids = new Map();
    this.asks = new Map();
    this.ready = false;
    this.timer = null;
    this.bad = 0;
  }
  snapshot(bids, asks, t) {
    this.bids = new Map(bids);
    this.asks = new Map(asks);
    for (const m of [this.bids, this.asks]) for (const [p, q] of m) if (!(q > 0)) m.delete(p);
    this.ready = true;
    this.touch(t);
  }
  /** size 0 takes the price off the book */
  change(bids, asks, t) {
    if (!this.ready) return;
    for (const [p, q] of bids)
      if (q > 0) this.bids.set(p, q);
      else this.bids.delete(p);
    for (const [p, q] of asks)
      if (q > 0) this.asks.set(p, q);
      else this.asks.delete(p);
    this.touch(t);
  }
  reset() {
    this.ready = false;
    this.bids.clear();
    this.asks.clear();
  }
  touch(t) {
    this.t = t;
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = null;
        this.flush();
      }, this.ms);
  }
  flush() {
    if (!this.ready || !this.bids.size || !this.asks.size) return;
    const b = [...this.bids].sort((x, y) => y[0] - x[0]),
      a = [...this.asks].sort((x, y) => x[0] - y[0]);
    // the two sides of a true book never cross: when they do for a second, a change was missed and the book is asked again
    if (b[0][0] >= a[0][0]) {
      if (++this.bad > 1000 / this.ms) {
        this.bad = 0;
        this.reset();
        this.broken();
      }
      return;
    }
    this.bad = 0;
    this.send(b, a, this.t);
  }
  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.ready = false;
  }
}
