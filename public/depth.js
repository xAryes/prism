// One order book out of every venue's. Prices differ a little from venue to venue, so the books are merged by distance from
// each venue's own middle price: that distance is what an order really pays there. Pure functions first (they run in Node
// for the checks), then the drawing.
//   side(book, 'ask', venue)  → [{ d: distance in bps, usd, venue }] nearest first
//   merge(books)             → { bid, ask, reach, venues, mid } with every level tagged by its venue
//   fill(levels, usd)        → { bps, usd } average distance paid, or { short, have } when the published levels run out
//   plan({ ... })            → what a position costs on each venue and split between them

export const FRESH = 15_000; // a book older than this is left out

/** the middle price of a book; one read at a wider price step says its two best prices apart */
export const midOf = (b) => {
  const [x, y] = b.top || [b.bids[0][0], b.asks[0][0]];
  return (x + y) / 2;
};
/** one venue's side as distances from its own middle price */
export function side(b, which, venue) {
  if (!b?.bids?.length || !b?.asks?.length) return [];
  const mid = midOf(b),
    lv = which === 'ask' ? b.asks : b.bids,
    out = [];
  for (const [p, q] of lv) {
    const d = (which === 'ask' ? p / mid - 1 : 1 - p / mid) * 1e4,
      usd = p * q;
    if (usd > 0 && d >= -1 && d < 3000) out.push({ d: Math.max(0, d), usd, venue });
  }
  return out;
}

/** list: [{ venue, k, book, at }]. Books too old or empty are left out and named in `out` */
export function merge(list, now = Date.now()) {
  const bid = [],
    ask = [],
    reach = {},
    venues = [],
    out = [],
    mids = [];
  for (const x of list) {
    const b = x.book,
      a = side(b, 'ask', x.venue),
      c = side(b, 'bid', x.venue);
    if (!a.length || !c.length || (x.at && now - x.at > FRESH)) {
      out.push(x.venue);
      continue;
    }
    ask.push(...a);
    bid.push(...c);
    venues.push(x.venue);
    reach[x.venue] = { ask: a[a.length - 1].d, bid: c[c.length - 1].d };
    mids.push(midOf(b));
  }
  const by = (p, q) => p.d - q.d;
  ask.sort(by);
  bid.sort(by);
  mids.sort((p, q) => p - q);
  return { bid, ask, reach, venues, out, mid: mids.length ? mids[mids.length >> 1] : null };
}

/** walk the levels, nearest first, until the order is filled. bps = how far from the middle price it fills on average */
export function fill(levels, usd, which = 'ask') {
  let left = usd,
    coins = 0;
  const by = {},
    dir = which === 'ask' ? 1 : -1;
  let last = 0;
  for (const l of levels) {
    const take = Math.min(left, l.usd),
      p = 1 + (dir * l.d) / 1e4;
    coins += take / p;
    by[l.venue] = (by[l.venue] || 0) + take;
    left -= take;
    last = l.d;
    if (left <= usd * 1e-9) break;
  }
  if (left > usd * 1e-6) return { short: true, have: usd - left };
  return { bps: Math.abs(usd / coins - 1) * 1e4, last, by };
}

/** money resting within `bps` of the middle price, by venue */
export function within(levels, bps) {
  const by = {};
  let sum = 0;
  for (const l of levels) {
    if (l.d > bps) break;
    by[l.venue] = (by[l.venue] || 0) + l.usd;
    sum += l.usd;
  }
  return { sum, by };
}

/** the venues drawn each in its own colour, the largest first; the others are added up in one grey layer */
export const MAIN = 7;
export const mainOf = (order) => (order.length > MAIN + 1 ? order.slice(0, MAIN) : order);

/** the range worth showing: wide enough for the shape of half the books, on a round step, 1% at most to begin with */
export const SPANS = [5, 10, 25, 50, 100, 200];
export function autoSpan(m) {
  const r = Object.values(m.reach)
      .map((x) => Math.min(x.ask, x.bid))
      .sort((a, b) => a - b),
    t = r.length ? r[(r.length - 1) >> 1] : 25;
  return Math.min(100, SPANS.find((s) => s >= t * 0.8) || 100);
}
/** a distance in basis points as a percent: 0.5 → 0.005%, 10 → 0.1% */
/** the same number of decimals for a whole column, so the figures line up: three when one of them needs it */
export const pcCol = (list) => {
  const d = list.some((v) => v < 10 && Math.round(v * 10) % 10) ? 3 : 2,
    least = 10 ** -d;
  return (bps) => (bps > 0 && bps / 100 < least / 2 ? `&lt;${least}%` : `${(bps / 100).toFixed(d)}%`);
};
export const pc = (bps) => {
  const v = bps / 100;
  return `${v < 0.1 ? +v.toFixed(3) : +v.toFixed(2)}%`;
};

/** decimals a price is written with: 61.05 → 2 */
export const decsOf = (p) => {
  const v = +p.toPrecision(10),
    s = v < 1e-6 ? v.toFixed(16).replace(/0+$/, '') : String(v),
    i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};
/** a book's own price step: the widest one every price it shows is a multiple of (null while there are too few prices to tell) */
export function tickOf(b) {
  const l = [...b.bids.slice(0, 30), ...b.asks.slice(0, 30)].map((x) => x[0]);
  if (l.length < 4) return null;
  const k = 10 ** Math.min(12, Math.max(...l.map(decsOf))),
    n = l.map((p) => Math.round(p * k));
  let g = 0;
  for (const x of n) {
    let a = Math.abs(x - n[0]),
      c = g;
    while (a) [c, a] = [a, c % a];
    g = c;
  }
  return g ? +(g / k).toPrecision(6) : null;
}
/** the steps a ladder can be read at: the venue's own, then 1 or 5 times a power of ten, as long as `rows` lines stay within 3% of the price */
export function stepsOf(tick, mid, rows) {
  const out = [tick];
  if (!(tick > 0) || !Number.isFinite(mid)) return out;
  for (let e = Math.floor(Math.log10(tick) + 1e-9); 10 ** e * rows <= mid * 0.03; e++)
    for (const k of [1, 5]) {
      const s = +(k * 10 ** e).toPrecision(3),
        t = s / tick;
      if (t > 1.5 && Math.abs(t - Math.round(t)) < 1e-6 && s * rows <= mid * 0.03) out.push(s);
    }
  return out;
}
/** one side's levels added up on round prices: a bid counts at the price below it, an ask at the one above */
export function grouped(levels, step, which, n) {
  const out = [];
  let at = null;
  for (const [p, q] of levels) {
    const i = which === 'ask' ? Math.ceil(p / step - 1e-6) : Math.floor(p / step + 1e-6);
    if (i !== at) {
      if (out.length === n) break;
      at = i;
      out.push([i * step, 0, 0]);
    }
    const l = out[out.length - 1];
    l[1] += q;
    l[2] += p * q;
  }
  return out;
}

/** rows of the ladder: money in each step away from the middle, both sides, with each venue's part */
export function ladder(m, step, n) {
  const mk = (lv) => {
    const out = Array.from({ length: n }, (_, i) => ({ d: i * step, usd: 0, cum: 0, by: {} }));
    for (const l of lv) {
      const i = Math.floor(l.d / step + 1e-9);
      if (i >= n) break;
      out[i].usd += l.usd;
      out[i].by[l.venue] = (out[i].by[l.venue] || 0) + l.usd;
    }
    let c = 0;
    for (const x of out) x.cum = c += x.usd;
    return out;
  };
  return { ask: mk(m.ask), bid: mk(m.bid) };
}

/**
 * What a position costs on each venue: getting in and out through the book as it is now (or a pool's own price impact fee), two
 * trades' fees, and what holding it costs (negative = you are paid). Assumes the book and the rates stay as they are.
 *   list: [{ venue, k, hasBook, book, at, rate, shortRate, impact }]
 *     rate       what a long pays an hour, as a fraction; a short receives it, unless shortRate says what a short pays
 *     impact     a pool's charge for size, in basis points for one trade; without it only the part we know is given, as `from`
 *   fee(venue) one trade's fee as a fraction · cut(venue, paying) what the venue adds to or keeps of a funding payment
 */
export function plan({ list, long, usd, hours, fee, cut = () => 1, now = Date.now() }) {
  const inn = long ? 'ask' : 'bid',
    out = long ? 'bid' : 'ask',
    rows = [],
    ok = [];
  // what a dollar held on this venue costs over the whole time
  const hold = (x) => {
    const r = long ? x.rate : (x.shortRate ?? (x.rate == null ? null : -x.rate));
    return r == null ? null : r * hours * cut(x.venue, r > 0);
  };
  for (const x of list) {
    const f = fee(x.venue),
      h = hold(x),
      row = {
        venue: x.venue,
        k: x.k,
        rate: x.rate,
        far: x.far,
        pool: !x.hasBook,
        fee: f == null ? null : 2 * f * usd,
        fund: h == null ? null : h * usd,
      };
    rows.push(row);
    if (!x.hasBook) {
      if (x.impact != null && row.fee != null && row.fund != null) {
        row.in = row.out = x.impact;
        row.slip = ((2 * x.impact) / 1e4) * usd;
        row.total = row.slip + row.fee + row.fund;
      } else if (row.fee != null) row.from = row.fee + (row.fund || 0);
      continue;
    }
    if (!x.book?.bids?.length || !x.book?.asks?.length || (x.at && now - x.at > FRESH)) {
      row.wait = true;
      continue;
    }
    const a = fill(side(x.book, inn, x.venue), usd, inn),
      b = fill(side(x.book, out, x.venue), usd, out);
    if (x.far == null) ok.push(x);
    if (a.short || b.short) {
      row.short = true;
      row.have = Math.min(a.short ? a.have : Infinity, b.short ? b.have : Infinity);
      continue;
    }
    row.slip = ((a.bps + b.bps) / 1e4) * usd;
    row.in = a.bps;
    row.out = b.bps;
    row.total = row.slip + (row.fee || 0) + (row.fund || 0);
  }
  const good = rows
      .filter((r) => r.total != null)
      .sort((a, b) => (a.far != null) - (b.far != null) || a.total - b.total),
    rest = rows.filter((r) => r.total == null);
  // split over the books: the levels that are cheapest all in come first, whoever holds them (a level one venue shows nearer to
  // the price can still cost more once its fee and funding are counted), each part paying its own venue's fee and funding
  let split = null;
  if (ok.length > 1) {
    const own = Object.fromEntries(ok.map((x) => [x.venue, ((fee(x.venue) || 0) + (hold(x) || 0) / 2) * 1e4])),
      a = fill(
        merge(ok, now)
          [inn].map((l) => ({ ...l, e: l.d + own[l.venue] }))
          .sort((p, q) => p.e - q.e),
        usd,
        inn,
      );
    if (a.short) split = { short: true, have: a.have };
    else {
      // each part is closed where it was opened, so the way out is priced venue by venue
      let exit = 0,
        fees = 0,
        fund = 0,
        stuck = false;
      for (const [v, u] of Object.entries(a.by)) {
        const x = ok.find((y) => y.venue === v),
          b = fill(side(x.book, out, v), u, out);
        if (b.short) {
          stuck = true;
          break;
        }
        exit += (u / usd) * b.bps;
        fees += 2 * (fee(v) || 0) * u;
        fund += (hold(x) || 0) * u;
      }
      if (!stuck) {
        const slip = ((a.bps + exit) / 1e4) * usd;
        split = {
          slip,
          fee: fees,
          fund,
          in: a.bps,
          out: exit,
          by: a.by,
          total: slip + fees + fund,
          n: Object.keys(a.by).length,
        };
      }
    }
  }
  return { rows: [...good, ...rest], best: good[0] || null, split };
}

/** the merged book as two rising steps, each venue its own colour, stacked in the same order on both sides */
export function drawDepth(c, m, span, { colors, css, hover = null, mark = null, light = false }) {
  const w = c.clientWidth,
    h = c.clientHeight,
    dpr = window.devicePixelRatio || 1;
  if (!w || !h) return null;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const small = h < 120,
    B = small ? 0 : 22,
    T = small ? 5 : 10,
    H = h - B - T,
    mid = w / 2,
    X = (d, s) => mid + s * (d / span) * (mid - 1),
    wa = within(m.ask, span),
    wb = within(m.bid, span),
    both = (v) => (wa.by[v] || 0) + (wb.by[v] || 0),
    all = [...m.venues].sort((a, b) => both(b) - both(a)),
    main = mainOf(all),
    order = main.length < all.length ? [...main, ''] : main,
    layer = new Map(all.map((v) => [v, main.includes(v) ? v : '']));
  const max = Math.max(wa.sum, wb.sum, 1),
    Y = (v) => T + H - (v / max) * H * (small ? 0.72 : 0.96);
  g.font = `11px ${css('--sans') || 'sans-serif'}`;
  for (const [lv, s] of [
    [m.bid, -1],
    [m.ask, 1],
  ]) {
    // the running total of each venue at every level, drawn from the bottom of the stack up
    const cum = Object.fromEntries(order.map((v) => [v, 0])),
      steps = [{ d: 0, at: { ...cum } }];
    for (const l of lv) {
      if (l.d > span) break;
      cum[layer.get(l.venue)] += l.usd;
      steps.push({ d: l.d, at: { ...cum } });
    }
    steps.push({ d: span, at: { ...cum } });
    let base = steps.map(() => 0);
    for (const v of order) {
      const top = steps.map((x, i) => base[i] + x.at[v]);
      g.beginPath();
      g.moveTo(X(steps[0].d, s), Y(base[0]));
      for (let i = 0; i < steps.length; i++) {
        if (i) g.lineTo(X(steps[i].d, s), Y(top[i - 1]));
        g.lineTo(X(steps[i].d, s), Y(top[i]));
      }
      for (let i = steps.length - 1; i >= 0; i--) {
        g.lineTo(X(steps[i].d, s), Y(base[i]));
        if (i) g.lineTo(X(steps[i].d, s), Y(base[i - 1]));
      }
      g.closePath();
      g.fillStyle = v ? colors[v] || '#888' : css('--dim');
      g.globalAlpha = light ? 0.72 : 0.62;
      g.fill();
      g.globalAlpha = 1;
      base = top;
    }
    // the outline is of no DEX's colour: green and red would be read as two of them
    g.beginPath();
    for (let i = 0; i < steps.length; i++) {
      if (i) g.lineTo(X(steps[i].d, s), Y(base[i - 1]));
      else g.moveTo(X(steps[i].d, s), Y(base[i]));
      g.lineTo(X(steps[i].d, s), Y(base[i]));
    }
    g.strokeStyle = css('--fg');
    g.lineWidth = 1.2;
    g.lineJoin = 'round';
    g.stroke();
  }
  g.fillStyle = css('--line2');
  g.fillRect(Math.round(mid), T, 1, H);
  if (small) {
    g.fillStyle = css('--fg2');
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillText(`−${pc(span)}`, 9, 15);
    g.textAlign = 'right';
    g.fillText(`+${pc(span)}`, w - 9, 15);
    return { max };
  }
  g.fillRect(0, T + H, w, 1);
  g.fillStyle = css('--muted');
  g.textBaseline = 'middle';
  for (const f of w > 560 ? [0.2, 0.4, 0.6, 0.8, 1] : [0.4, 1])
    for (const s of [-1, 1]) {
      const x = X(span * f, s);
      g.textAlign = f === 1 ? (s < 0 ? 'left' : 'right') : 'center';
      g.fillText(`${s < 0 ? '−' : '+'}${pc(span * f)}`, x, T + H + 12);
      if (f < 1) {
        g.globalAlpha = 0.5;
        g.fillRect(Math.round(x), T + H, 1, 3);
        g.globalAlpha = 1;
      }
    }
  g.textAlign = 'center';
  g.fillText('0', mid, T + H + 12);
  g.textBaseline = 'alphabetic';
  // how far an order of the chosen size reaches
  if (mark && hover == null && mark.d <= span) {
    const x = X(mark.d, mark.s),
      a = Math.min(mid, x),
      w2 = Math.abs(x - mid),
      left = mark.s < 0;
    g.fillStyle = css('--fg');
    g.globalAlpha = 0.08;
    g.fillRect(a, T, w2, H);
    g.globalAlpha = 0.75;
    g.setLineDash([3, 3]);
    g.strokeStyle = css('--fg');
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(Math.round(x) + 0.5, T);
    g.lineTo(Math.round(x) + 0.5, T + H);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    g.textAlign = left ? 'right' : 'left';
    const t = g.measureText(mark.text).width + 10,
      over = left ? x - t < 0 : x + t > w;
    g.textAlign = over ? (left ? 'left' : 'right') : g.textAlign;
    g.fillText(mark.text, x + (over ? (left ? 6 : -6) : left ? -6 : 6), T + 11);
  }
  if (hover != null) {
    const s = hover < 0 ? -1 : 1,
      x = X(Math.abs(hover), s);
    g.fillStyle = css('--fg');
    g.globalAlpha = 0.09;
    g.fillRect(Math.min(mid, x), T, Math.abs(x - mid), H);
    g.globalAlpha = 0.8;
    g.fillRect(Math.round(x), T, 1, H);
    g.globalAlpha = 1;
  }
  return { max };
}
