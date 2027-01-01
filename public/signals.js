// What stands out right now, as sentences. Pure: it reads data the page already holds and returns a list; no DOM, no fetch.
//   findSignals(d, fmt)  → every signal, strongest first
//   linesOf(list, …)     → one line per asset: its strongest signal, then the others about it
//   pickRow(list, shown) → the few for the Perps page, in a steady order
//   coinBrief(base, d, fmt) → the "In short" lines of a coin page
//   whoDrove(points)     → what each hour's price and open interest say together
// d = { rows, venues, coins, large (/api/whales), flips, events, stocks, when (/api/when), big, now, gap(row), prem(stock, price) }
// Only venues whose feed is live are read, so a stuck price never makes a signal.

/** prices still come every few seconds, but the venue's live trades and order books stopped arriving a while ago: its quotes are not to be trusted */
export const quietFeed = (v) => v?.state === 'live' && !!v.covers?.flow && v.wsAge > 45_000;

// filter chips on the Screener, in this order: [key, label, icon]
export const FAMILIES = [
  ['funding', 'Funding', 'funding'],
  ['liq', 'Liquidations', 'liq'],
  ['gap', 'Price gaps', 'gap'],
  ['flow', 'Flow', 'flow'],
  ['oi', 'Open interest', 'oi'],
  ['move', 'Moves', 'rise'],
  ['people', 'Large accounts', 'users'],
  ['time', 'Events', 'event'],
];

import { takerFee } from './fees.js';
import { sum } from './coins.js';
import { here, hm, theShare, pairOf } from './format.js';
const feeOn = (r) => r.fee ?? takerFee(r.venue, r.group) ?? 0.0005,
  hoursOf = (h) => (h < 1 ? 'under an hour' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);
const cap = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const size = (oi) => cap(Math.log10((oi || 1) / 1e6) / 2.5); // $1M → 0, $18M → 0.5, $316M → 1
// past 0.6 each step counts for less but still counts: a rate ten times higher never ranks behind one that is merely high
const soft = (s) => (s <= 0.6 ? Math.max(0, s) : 0.6 + 0.4 * (1 - Math.exp(-(s - 0.6) / 0.8)));
const score = (strength, oi) => Math.round(100 * (0.7 * soft(strength) + 0.3 * size(oi)));
const COUNTRY = {
  USD: 'US',
  EUR: 'Euro area',
  GBP: 'UK',
  JPY: 'Japan',
  CAD: 'Canada',
  AUD: 'Australia',
  NZD: 'New Zealand',
  CHF: 'Swiss',
  CNY: 'China',
};
const mins = (ms) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
};
const money = (v) => `$${v < 10 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US')}`;
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

/** every asset over its live markets: the figures of its own page (coins.js), and what takers did in the last five minutes */
export function coinsOf(rows, venues) {
  const V = new Map((venues || []).map((v) => [v.id, v])),
    live = (r) => !quietFeed(V.get(r.venue)),
    borrow = (r) => V.get(r.venue)?.rateKind === 'borrow',
    by = new Map(),
    out = new Map(); // a venue gone quiet has no say in the price
  for (const r of rows) {
    if (!(r.oi > 0) || !(r.mid > 0) || V.get(r.venue)?.state !== 'live') continue;
    const l = by.get(r.base);
    if (l) l.push(r);
    else by.set(r.base, [r]);
  }
  for (const [base, rs] of by) {
    const F = sum(rs, { live, borrow });
    // usual5: what trades in five minutes of an ordinary day on the markets whose takers are known
    out.set(base, {
      ...F,
      top: F.L,
      group: F.L.group,
      cat: F.L.cat,
      fund: F.rate1h,
      b5: F.flow?.b || 0,
      s5: F.flow?.s || 0,
      usual5: rs.reduce((t, r) => t + (r.f5?.n ? r.vol24 || 0 : 0), 0) / 288,
    });
  }
  return out;
}

/** price and open interest together: who is behind a move */
export function driver(dp, doi) {
  if (dp == null || doi == null || Math.abs(dp) < 0.0025 || Math.abs(doi) < 0.0005) return null; // on a price that hardly moves nobody can say which side is pushing
  return doi > 0 ? (dp > 0 ? 'longs opening' : 'shorts opening') : dp > 0 ? 'shorts closing' : 'longs closing';
}

export function findSignals(d, { usd, px, pct, rate, per = () => 'an hour' }) {
  const now = d.now || Date.now(),
    C = coinsOf(d.rows, d.venues),
    out = [],
    R = new Map((d.coins || []).map((c) => [c.base, c])),
    H = new Date(now).getUTCHours();
  const design = new Map((d.venues || []).map((v) => [v.id, v])),
    VN = (id) => d.vname?.(id) || design.get(id)?.name || id;
  const btc = C.get('BTC'),
    p1 = (v, n = 1) => pct(Math.abs(v), n).replace('+', '');
  const add = (family, kind, c, s, title, detail, x = {}) => {
    if (s > 0)
      out.push({
        id: `${kind}:${c?.base || x.key || ''}`,
        family,
        kind,
        base: c?.base || null,
        k: c?.top?.k || null,
        score: score(s, c?.oi ?? x.oi ?? 1e6),
        title,
        detail,
        ...x,
      });
  };

  // ---------- funding: who pays, what it costs
  const paying = [...C.values()]
    .filter((c) => c.fund != null && c.oi >= 1e6 && c.group !== 'FX')
    .sort((a, b) => Math.abs(b.fund) - Math.abs(a.fund));
  paying.slice(0, 12).forEach((c, i) => {
    const f = Math.abs(c.fund);
    if (f < 4e-5) return;
    const longs = c.fund > 0,
      day = f * 24 * 1e4;
    add(
      'funding',
      'fund',
      c,
      Math.log2(f / 4e-5) / 3 + 0.12,
      `${c.base} ${longs ? 'longs' : 'shorts'} pay ${rate(f).replace('+', '')} ${per()}`,
      `${money(day)} a day on a $10K position, ${(({ p, h }) => (p >= 0.985 || p <= 0.015 ? `the most in ${Math.round(h / 24)} days` : null))(R.get(c.base)?.fr || {}) || `${i ? `${nth(i + 1)} highest` : 'the highest'} of ${paying.length} assets`}`,
      {
        tone: longs ? 'pay-l' : 'pay-s',
        value: c.fund,
        fig: rate(c.fund),
        short: `${longs ? 'longs' : 'shorts'} pay ${rate(f).replace('+', '')} ${per()}`,
      },
    );
  });
  for (const f of d.flips || []) {
    const c = C.get(f.base),
      v = c?.fund ?? f.now, // what it pays this minute: f.now is the mean of its last three hours
      longs = v > 0;
    if (!c || c.oi < 1e6 || v * f.now <= 0) continue; // it may have turned back since
    add(
      'funding',
      'flip',
      c,
      0.12 +
        0.45 * cap(Math.min(Math.abs(f.now), Math.abs(f.before)) / 2e-5) +
        0.2 * cap(Math.max(Math.abs(f.now), Math.abs(f.before)) / 6e-5),
      `${f.base} funding flipped, ${longs ? 'longs' : 'shorts'} pay now`,
      `${rate(Math.abs(v)).replace('+', '')} ${per()}, after a day of ${longs ? 'shorts' : 'longs'} paying ${rate(Math.abs(f.before)).replace('+', '')}`,
      { tone: longs ? 'pay-l' : 'pay-s', icon: 'flip', value: v, fig: rate(v), short: 'funding flipped' },
    );
  }

  // the same asset, paid on one venue and cheap on another
  const pairs = [];
  for (const c of C.values()) {
    const fr = c.rs.filter(
      (r) => r.rate1h != null && r.oi >= (r.x ? 1e6 : 1e5) && design.get(r.venue)?.rateKind !== 'borrow',
    );
    if (fr.length < 2) continue;
    let lo = fr[0],
      hi = fr[0];
    for (const r of fr) {
      if (r.rate1h < lo.rate1h) lo = r;
      if (r.rate1h > hi.rate1h) hi = r;
    }
    const e = hi.rate1h - lo.rate1h;
    if (e >= 5e-5) pairs.push({ c, lo, hi, e, oi: Math.min(lo.oi, hi.oi) });
  }
  // two prices far apart: the gap between them can cost more than the funding brings, so it is said, and the pair ranks lower
  const wide = (p) => (p.lo.mid > 0 && p.hi.mid > 0 ? Math.abs(p.hi.mid / p.lo.mid - 1) : 0),
    worth = (p) => p.e * Math.sqrt(p.oi) * (wide(p) > 0.02 ? 0.3 : 1);
  pairs
    .sort((a, b) => worth(b) - worth(a))
    .slice(0, 3)
    .forEach((p) =>
      add(
        'funding',
        'carry',
        p.c,
        0.18 + Math.log2(p.e / 5e-5) / 3.5 - (wide(p) > 0.02 ? 0.5 : 0),
        `${p.c.base} funding gap ${rate(p.e).replace('+', '')} ${per()}`,
        `${money(p.e * 24 * 1e4)} a day on $10K${wide(p) > 0.02 ? `, but their prices are ${p1(wide(p))} apart` : `: short ${VN(p.hi.venue)}, long ${VN(p.lo.venue)}`}`,
        {
          oi: p.oi,
          value: p.e,
          fig: rate(p.e).replace('+', ''),
          pair: [p.lo.k, p.hi.k],
          apart: wide(p) > 0.02 ? p1(wide(p)) : '',
          back: hoursOf((2 * (feeOn(p.lo) + feeOn(p.hi))) / p.e),
          icon: 'compare',
          short: `funding gap ${rate(p.e).replace('+', '')} ${per()}`,
        },
      ),
    );

  // ---------- liquidations: the very prices at which large positions of Hyperliquid close by force
  const L = d.large || {},
    near = new Map();
  for (const x of L.near || []) {
    const c = C.get(x.base);
    if (!c || !(x.liq > 0)) continue;
    const dist = x.liq / c.px - 1;
    if (Math.abs(dist) > 0.06 || (x.side === 'long' ? dist >= 0 : dist <= 0)) continue;
    const o = near.get(x.base);
    if (!o || Math.abs(dist) < Math.abs(o.dist)) near.set(x.base, { ...x, dist, c });
  }
  for (const x of near.values())
    add(
      'liq',
      'edge',
      x.c,
      0.5 * (1 - Math.abs(x.dist) / 0.06) + 0.5 * cap(Math.log10(x.usd / 1e6) / 1.6),
      `A ${usd(x.usd)} ${x.base} ${x.side} is ${Math.abs(x.dist) < 0.001 ? 'under 0.1%' : p1(x.dist)} from liquidation`,
      `would be closed by force at ${px(x.liq)}, opened at ${px(x.e)}. One account of Hyperliquid`,
      {
        tone: x.side === 'long' ? 'up' : 'dn',
        value: x.dist,
        fig: p1(Math.max(0.001, Math.abs(x.dist))),
        price: x.liq,
        entry: x.e,
        side: x.side,
        usd: x.usd,
        wallet: x.a,
        view: 'positions',
        short: `${usd(x.usd)} ${x.side}, liquidation at ${px(x.liq)}`,
      },
    );
  for (const r of L.rows || []) {
    const c = C.get(r.base);
    if (!c) continue;
    for (const [w, x, up] of [
      ['long', r.long, false],
      ['short', r.short, true],
    ]) {
      const v = x.r?.[1] || 0,
        part = x.usd ? v / x.usd : 0;
      if (v < 5e6 || part < 0.12) continue;
      add(
        'liq',
        'fall',
        c,
        0.12 + 0.45 * cap(Math.log10(v / 5e6) / 1.5) + 0.5 * cap((part - 0.1) / 0.5),
        `If ${r.base} ${up ? 'rises' : 'falls'} 5%, ${usd(v)} of ${w}s are liquidated`,
        `${p1(part, 0)} of what the large accounts hold ${w}, on Hyperliquid`,
        {
          tone: up ? 'dn' : 'up',
          value: v,
          part,
          fig: usd(v),
          side: w,
          view: 'positions',
          short: `${up ? '+' : '−'}5% liquidates ${usd(v)} of ${w}s`,
        },
      );
    }
  }

  // ---------- one asset, several prices: each market against the leading one at the same moment (d.gap), then two of them against each other
  // more than 5% apart is a wrong figure on a small market, and real on a coin that trades millions a day on both sides
  const cheap = new Map(),
    G = d.gap || (() => null),
    slip = (r) => (r.ten >= 0 ? r.ten : r.spread || 0),
    sane = (g, r, c) => Math.abs(g) < 0.05 || (Math.abs(g) < 0.6 && c.group === 'Crypto' && r.vol24 > 5e6);
  for (const c of C.values()) {
    const l = [];
    for (const r of c.rs) {
      const v = design.get(r.venue);
      if (
        quietFeed(v) ||
        /pool/i.test(v?.design || '') ||
        r.oi < (r.x ? 1e6 : 3e4) ||
        (r.spread ?? 0) > 0.003 ||
        r.ten === -1
      )
        continue;
      const g = G(r);
      if (g != null && sane(g, r, c)) l.push({ r, g });
    }
    if (l.length < 2) continue;
    let lo = l[0],
      hi = l[0];
    for (const x of l) {
      if (x.g < lo.g) lo = x;
      if (x.g > hi.g) hi = x;
    }
    // what is left once $10K is bought on one and sold on the other: both fees, and half of what each book takes both ways
    const gap = 1 - (1 + lo.g) / (1 + hi.g),
      e = gap - feeOn(lo.r) - feeOn(hi.r) - (slip(lo.r) + slip(hi.r)) / 2;
    if (e < 0.0005) continue;
    if (!cheap.has(lo.r.venue)) cheap.set(lo.r.venue, []);
    cheap.get(lo.r.venue).push({ c, e, gap, lo: lo.r, hi: hi.r });
  }
  const off = (g) => p1(g, g < 0.1 ? 2 : 1);
  for (const [v, list] of cheap) {
    list.sort((a, b) => b.e * Math.sqrt(b.lo.oi) - a.e * Math.sqrt(a.lo.oi));
    for (const g of list.slice(0, 3))
      add(
        'gap',
        'gap',
        g.c,
        (g.e - 0.0005) / 0.006,
        `${g.c.base} is ${off(g.gap)} cheaper on ${VN(v)}`,
        g.e < 0.04
          ? `than on ${VN(g.hi.venue)}, ${p1(g.e, 2)} once both fees and the slippage on $10K are paid`
          : `than on ${VN(g.hi.venue)}. A gap this wide usually means deposits are closed on one of them`,
        {
          oi: Math.min(g.lo.oi, g.hi.oi),
          value: g.e,
          fig: off(g.gap),
          pair: [g.lo.k, g.hi.k],
          hold: 12_000,
          short: `${off(g.gap)} cheaper on ${VN(v)}`,
        },
      );
  }
  for (const s of d.stocks || []) {
    const c = C.get(s.base),
      last = s.quote?.last,
      g = c && last > 0 ? (d.prem ? d.prem(s, c.px) : c.px / last - 1) : null;
    if (g == null || c.oi < 1e6 || now - (s.quote.at || 0) > 1_800_000 || Math.abs(g) < 0.004 || Math.abs(g) > 0.25)
      continue;
    // while the share trades, only two prices of one recent minute make a signal
    const both = pairOf(s.quote, now) != null;
    if (both ? now - s.quote.t > 2_700_000 : s.quote.status !== 'Closed') continue;
    add(
      'gap',
      'premium',
      c,
      (Math.abs(g) - 0.002) / 0.02,
      `${s.base} perp is ${p1(g)} ${g > 0 ? 'above' : 'below'} ${theShare(s.base)}`,
      `${px(last * (1 + g))} against ${px(last)}${both ? `, both at ${hm(s.quote.t)} UTC` : `, the last price of ${theShare(s.base)}`}`,
      {
        value: g,
        fig: pct(g, 1),
        share: last,
        open: both,
        icon: 'premium',
        short: `${p1(g)} ${g > 0 ? 'above' : 'below'} ${theShare(s.base)}`,
      },
    );
  }

  // ---------- flow
  const flat = (v) => (v == null || Math.abs(v) < 0.0005 ? 'price flat meanwhile' : `price ${pct(v, 1)} meanwhile`);
  for (const c of C.values()) {
    const v = c.b5 + c.s5;
    if (v < 4e4 || v < c.usual5 * 0.25) continue;
    const b = c.b5 / v,
      one = Math.max(b, 1 - b);
    if (one < 0.8) continue;
    add(
      'flow',
      'burst',
      c,
      0.5 * cap((one - 0.72) / 0.28) + 0.5 * cap(Math.log10(v / 3e4) / 1.6),
      `${b > 0.5 ? 'Buyers' : 'Sellers'} drive ${Math.round(one * 100)}% of ${c.base} volume`,
      `${usd(v)} in 5 minutes, ${usd(Math.abs(c.b5 - c.s5))} more ${b > 0.5 ? 'bought' : 'sold'} than ${b > 0.5 ? 'sold' : 'bought'}`,
      {
        tone: b > 0.5 ? 'up' : 'dn',
        value: c.b5 - c.s5,
        sides: [c.b5, c.s5],
        fig: `${Math.round(one * 100)}%`,
        short: `${Math.round(one * 100)}% ${b > 0.5 ? 'buying' : 'selling'}`,
      },
    );
  }
  // the large orders of the last hour, every DEX together: when they lean to one side
  for (const c of C.values()) {
    const o = R.get(c.base)?.bo;
    if (!o) continue;
    const [b, s, n, m] = o,
      all = b + s,
      net = Math.abs(b - s),
      one = net / all,
      buy = b > s,
      need = Math.max(0.2, 2.2 / Math.sqrt(n));
    if (n < 12 || all < 1e6 || one < need || all < (c.vol24 / 24) * 0.04) continue; // few orders lean by chance: they must lean further
    add(
      'flow',
      'whales',
      c,
      0.22 + 0.5 * cap((one - need) / 0.4) + 0.4 * cap(Math.log10(net / 5e5) / 1.6),
      `Large orders ${buy ? 'buy' : 'sell'} ${c.base}, ${usd(net)} net`,
      `${usd(b)} bought and ${usd(s)} sold in ${m >= 58 ? 'an hour' : `${m} minute${m === 1 ? '' : 's'}`}, in ${n.toLocaleString('en-US')} orders of $10K or more`,
      {
        tone: buy ? 'up' : 'dn',
        value: b - s,
        sides: [b, s],
        fig: usd(net),
        icon: 'big',
        short: `large orders ${buy ? 'buy' : 'sell'} ${usd(net)}`,
      },
    );
  }
  const seen = new Set();
  for (const t of d.big || []) {
    const c = C.get(t.base);
    if (!c || seen.has(t.base) || t.usd < Math.max(1e5, c.vol24 * 2e-5) || now - t.t > 900_000) continue;
    seen.add(t.base);
    add(
      'flow',
      'big',
      c,
      0.25 + 0.6 * cap(Math.log10(t.usd / Math.max(1e5, c.vol24 * 2e-5))),
      `${usd(t.usd)} of ${t.base} ${t.side === 'buy' ? 'bought' : 'sold'} at once`,
      `on ${VN(t.venue)} at ${px(t.p ?? t.px)}, ${mins(now - t.t)} ago`,
      {
        tone: t.side === 'buy' ? 'up' : 'dn',
        icon: 'big',
        value: t.side === 'buy' ? t.usd : -t.usd,
        t: t.t,
        fig: usd(t.usd),
        short: `${usd(t.usd)} ${t.side === 'buy' ? 'bought' : 'sold'} at once`,
      },
    );
  }

  // a day that trades far more than its usual one
  for (const c of C.values()) {
    const u = R.get(c.base)?.u;
    if (!u || c.oi < 1e6 || !(u.volX >= 1.8) || u.volP < 0.93) continue;
    const day = c.vol24 / u.volX,
      x = u.volX >= 9.95 ? Math.round(u.volX) : u.volX.toFixed(1),
      woke = day < 1e5 && u.volX > 20; // it traded next to nothing: a ratio would say thousands
    add(
      'flow',
      'busy',
      c,
      0.15 + 0.35 * Math.log2(Math.min(20, u.volX) / 1.6),
      woke ? `${c.base} hardly traded until now` : `${c.base} trades ${x} times its usual day`,
      `${usd(c.vol24)} in 24 hours${woke ? ', a usual day is under $100K' : u.volP >= 0.985 ? ', the most in a month' : ''}, ${flat(c.ch24)}`,
      {
        icon: 'big',
        value: u.volX,
        fig: woke ? usd(c.vol24) : `${x}×`,
        short: woke ? 'hardly traded until now' : `${x}× its usual volume`,
      },
    );
  }

  // ---------- open interest: money coming in or leaving
  for (const c of C.values()) {
    if (c.oi < 2e6 || c.group === 'FX') continue;
    const h = c.oiCh1h,
      z = R.get(c.base),
      dd = z?.oiCh24;
    if (h != null && Math.abs(h) >= 0.04 && Math.abs(h) < 1) {
      const who = driver(c.ch1h, h);
      add(
        'oi',
        'oi',
        c,
        (Math.abs(h) - 0.02) / 0.15,
        `${c.base} open interest ${h > 0 ? 'up' : 'down'} ${p1(h)} in an hour`,
        `${flat(c.ch1h)}${who ? `: ${who}` : ''}`,
        { value: h, fig: pct(h, 1), tone: h > 0 ? 'up' : 'dn', short: `open interest ${pct(h, 1)}` },
      );
    } else if (dd != null && Math.abs(dd) >= 0.15 && Math.abs(dd) < 3) {
      const who = driver(c.ch24, dd);
      add(
        'oi',
        'oi',
        c,
        (Math.abs(dd) - 0.1) / 0.7,
        `${c.base} open interest ${dd > 0 ? 'up' : 'down'} ${p1(dd, 0)} in a day`,
        `${flat(c.ch24)}${who ? `: ${who}` : ''}`,
        { value: dd, fig: pct(dd, 0), tone: dd > 0 ? 'up' : 'dn', short: `open interest ${pct(dd, 0)}` },
      );
    }
  }

  // ---------- moves: against the coin's own habit, and against Bitcoin
  // a quiet hour of the night is not taken at face value: the yardstick is never under 40% of the coin's average hour
  const usual = new Map(
    (d.when?.rows || []).map((r) => [r.base, r.hour > 0 ? r.hour * Math.max(r.hours[H] || 0, 0.4) : null]),
  );
  for (const c of C.values()) {
    if (c.oi < 1e6 || c.ch1h == null) continue;
    const z = R.get(c.base),
      sd = usual.get(c.base) || (z?.rv24 ? z.rv24 / Math.sqrt(8760) : null),
      x = sd ? Math.abs(c.ch1h) / sd : 0,
      floor = c.group === 'FX' ? 0.0025 : 0.006;
    if (x >= 2.3 && Math.abs(c.ch1h) >= floor) {
      add(
        'move',
        'move',
        c,
        (x - 1.6) / 4,
        `${c.base} ${c.ch1h > 0 ? 'up' : 'down'} ${p1(c.ch1h)} in an hour`,
        `${x >= 10 ? 'more than 10' : x.toFixed(1)} times ${usual.get(c.base) ? 'its usual move at this time of day' : 'its usual hourly move'}`,
        {
          tone: c.ch1h > 0 ? 'up' : 'dn',
          icon: c.ch1h > 0 ? 'rise' : 'fall',
          value: c.ch1h,
          norm: sd,
          fig: pct(c.ch1h, 1),
          short: `${pct(c.ch1h, 1)} in an hour`,
        },
      );
      continue;
    }
    if (
      z?.cBtc != null &&
      btc?.ch24 != null &&
      c.base !== 'BTC' &&
      c.group === 'Crypto' &&
      z.cBtc < 0.35 &&
      Math.abs(c.ch24) >= 0.06 &&
      Math.abs(c.ch24 - btc.ch24) >= 0.06 &&
      c.oi >= 2e6
    )
      add(
        'move',
        'solo',
        c,
        (Math.abs(c.ch24 - btc.ch24) - 0.04) / 0.3,
        `${c.base} ${c.ch24 > 0 ? 'up' : 'down'} ${p1(c.ch24)} today on its own`,
        `BTC is ${pct(btc.ch24, 1)}, and ${c.base} has barely followed it for 24 hours`,
        {
          tone: c.ch24 > 0 ? 'up' : 'dn',
          icon: 'solo',
          value: c.ch24,
          fig: pct(c.ch24, 1),
          short: `${pct(c.ch24, 1)} on its own`,
        },
      );
    else if (z?.rsi != null && c.oi >= 2e6 && c.group !== 'FX' && (z.rsi >= 77 || z.rsi <= 23))
      add(
        'move',
        'rsi',
        c,
        (Math.abs(z.rsi - 50) - 22) / 22,
        `${c.base} looks stretched ${z.rsi > 50 ? 'up' : 'down'}, RSI ${Math.round(z.rsi)}`,
        z.rsi24 != null
          ? `hourly RSI, ${Math.round(z.rsi24)} a day ago; over 70 or under 30 is unusual`
          : 'hourly RSI; over 70 or under 30 is unusual',
        { icon: 'rsi', value: z.rsi, fig: `${Math.round(z.rsi)}`, short: `RSI ${Math.round(z.rsi)}` },
      );
  }

  // ---------- the large accounts of Hyperliquid: what one has just done, and where they lean together
  const acted = new Set();
  for (const m of L.moves || []) {
    const c = C.get(m.base);
    if (!c || now - m.t > 3 * 3_600_000 || m.usd < 2e6 || acted.has(m.base)) continue;
    acted.add(m.base);
    const did =
      { opened: 'opens', added: 'adds', cut: 'cuts', closed: 'closes', turned: 'turns to' }[m.kind] || 'changes';
    add(
      'people',
      'acted',
      c,
      0.2 +
        0.5 * cap(Math.log10(m.usd / 2e6) / 1.4) +
        0.25 * cap(m.usd / (c.oi || 1) / 0.05) -
        0.15 * cap((now - m.t) / (3 * 3_600_000)),
      `A large account ${did} ${usd(m.usd)} ${m.kind === 'turned' ? `${m.side} ${m.base}` : `of ${m.base} ${m.side}`}`,
      `${m.left ? `it now holds ${usd(m.left)}` : 'nothing left'}, ${mins(now - m.t)} ago on Hyperliquid`,
      {
        tone: (m.side === 'long') === ['opened', 'added', 'turned'].includes(m.kind) ? 'up' : 'dn',
        value: m.usd,
        who: m.a,
        wallet: m.a,
        fig: usd(m.usd),
        side: m.side,
        view: 'positions',
        short: `large account ${did} ${usd(m.usd)}`,
      },
    );
  }
  for (const r of L.rows || []) {
    const c = C.get(r.base),
      n = r.long.n + r.short.n,
      v = r.long.usd + r.short.usd;
    if (!c || n < 8 || v < 5e6) continue;
    const l = r.long.usd / v,
      sh = Math.max(l, 1 - l),
      x = l > 0.5 ? r.long : r.short;
    if (sh < 0.75) continue;
    const at = x.e ? c.px / x.e - 1 : null,
      wins = at == null ? null : l > 0.5 ? at > 0 : at < 0;
    add(
      'people',
      'lean',
      c,
      (sh - 0.68) / 0.5 + 0.2 * cap(Math.log10(v / 5e6) / 1.5),
      `Large accounts are ${Math.round(sh * 100)}% ${l > 0.5 ? 'long' : 'short'} ${r.base}`,
      `${usd(x.usd)} against ${usd(l > 0.5 ? r.short.usd : r.long.usd)}${at == null ? '' : `, entered at ${px(x.e)}: ${wins ? 'winning' : 'losing'} ${p1(at)}`}`,
      {
        tone: l > 0.5 ? 'up' : 'dn',
        value: l,
        fig: `${Math.round(sh * 100)}%`,
        side: l > 0.5 ? 'long' : 'short',
        entry: x.e,
        view: 'positions',
        short: `large accounts ${Math.round(sh * 100)}% ${l > 0.5 ? 'long' : 'short'}`,
      },
    );
  }

  // ---------- the clock
  for (const e of d.events || []) {
    const left = e.t - now;
    if (e.impact !== 'high' || left > 3 * 3_600_000 || left < -20 * 60_000) continue;
    const who = COUNTRY[e.country] || e.country;
    const nums = [
      e.actual ? `came in at ${e.actual}` : null,
      e.forecast ? `expected ${e.forecast}` : null,
      e.previous ? `last time ${e.previous}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    add(
      'time',
      'event',
      null,
      left > 0 ? 0.45 + 0.5 * (1 - left / (3 * 3_600_000)) : 0.9,
      left > 0 ? `${who} ${e.title} in ${mins(left)}` : `${who} ${e.title} is out`,
      [nums, d.moves?.(e)].filter(Boolean).join('; ') || 'high impact',
      { key: e.title, view: 'when', fig: left > 0 ? mins(left) : 'out', group: `ev${Math.round(e.t / 6e5)}` },
    );
  }
  const g = d.when?.groups?.Crypto?.hours;
  if (g?.length === 24) {
    const top = g.indexOf(Math.max(...g)),
      left = ((top - H + 24) % 24) * 60 - new Date(now).getUTCMinutes(),
      on = top === H,
      x = `${g[top].toFixed(1)}×`;
    if (on || (left > 0 && left <= 60))
      add(
        'time',
        'hour',
        null,
        on ? 0.2 : 0.3,
        on
          ? 'This is the busiest hour of the day for crypto'
          : `The busiest hour of the day for crypto starts in ${left} min`,
        `${here(top)} to ${here((top + 1) % 24)}: moves are ${x} those of an average hour, over a month`,
        { key: 'crypto', view: 'when', fig: x, icon: 'hour', oi: 1e5 },
      );
  }

  // ---------- markets that appeared since the last visit
  for (const m of (d.fresh || []).slice(0, 6)) {
    const c = C.get(m.base);
    add(
      'time',
      'new',
      c || null,
      0.5 - 0.3 * cap((now - m.t) / 1.7e8),
      m.also
        ? `${m.base} is now on ${m.venues.length > 2 ? `${m.venues.length} more DEXs` : m.venues.map(VN).join(' and ')}`
        : `New here: ${m.base}`,
      `${
        m.also
          ? ''
          : `traded on ${
              m.venues.length > 3
                ? `${m.venues.length} DEXs`
                : m.venues
                    .map(VN)
                    .join(', ')
                    .replace(/, ([^,]*)$/, ' and $1')
            }`
      }${c ? `${m.also ? '' : ', '}${usd(c.oi)} of open interest${m.also ? ' over all its DEXs' : ''}` : ''}`,
      { key: m.base, icon: 'plus', oi: 3e6, base: m.base, k: m.k, short: m.also ? 'new DEX' : 'new here' },
    );
  }

  // several releases at the same minute are one line
  const ev = new Map();
  for (const s of out)
    if (s.group) {
      const x = ev.get(s.group);
      if (x) {
        x.more = (x.more || 0) + 1;
        s.drop = true;
      } else ev.set(s.group, s);
    }
  for (const s of ev.values()) if (s.more) s.detail += `, and ${s.more} more at the same time`;
  // of one kind only the strongest are worth reading
  const n = {};
  return out
    .filter((s) => !s.drop)
    .sort((a, b) => b.score - a.score)
    .filter((s) => (n[s.kind] = (n[s.kind] || 0) + 1) <= (MOST[s.kind] || 12));
}
const MOST = {
  fund: 8,
  flip: 4,
  solo: 5,
  rsi: 5,
  big: 6,
  oi: 8,
  move: 10,
  gap: 8,
  premium: 6,
  lean: 6,
  acted: 6,
  edge: 6,
  fall: 5,
  busy: 6,
};

/** One line per asset: its strongest signal, then what else stands out about it. Several at once weigh a little more than one. A line only passes
 *  another when it is clearly stronger, so the list does not shuffle under the eye. family: only the assets that have one of that kind, said first ·
 *  before: the ids of the lines as they were */
export function linesOf(list, { family = '', fav = false, before = [] } = {}) {
  const by = new Map(),
    at = new Map(before.map((id, i) => [id, i]));
  for (const s of list) {
    const id = s.base || s.id,
      g = by.get(id);
    if (g) g.push(s);
    else by.set(id, [s]);
  }
  const out = [];
  for (const [id, all] of by) {
    const main = family ? all.find((s) => s.family === family) : all[0];
    if (!main || (fav && !all.some((s) => s.fav))) continue;
    out.push({
      id: `l:${id}`,
      s: main,
      also: all.filter((s) => s !== main),
      score: Math.min(100, main.score + 3 * (all.length - 1)),
    });
  }
  return out.sort(
    (a, b) =>
      Math.round(b.score / 4) - Math.round(a.score / 4) ||
      (at.get(a.id) ?? 1e9) - (at.get(b.id) ?? 1e9) ||
      b.score - a.score,
  );
}

/** the row on Perps: one per coin, two per family, and what is already on screen stays unless something clearly stronger comes */
export function pickRow(list, shown = [], n = 4) {
  const by = new Map(list.map((s) => [s.id, s])),
    out = [],
    bases = new Set(),
    fam = new Map();
  const fits = (s) => !(s.base && bases.has(s.base)) && (fam.get(s.family) || 0) < 2;
  const take = (s) => {
    out.push(s);
    if (s.base) bases.add(s.base);
    fam.set(s.family, (fam.get(s.family) || 0) + 1);
  };
  const best = [];
  {
    const b2 = new Set(),
      f2 = new Map();
    for (const s of list) {
      if ((s.base && b2.has(s.base)) || (f2.get(s.family) || 0) >= 2) continue;
      best.push(s);
      if (s.base) b2.add(s.base);
      f2.set(s.family, (f2.get(s.family) || 0) + 1);
      if (best.length >= n) break;
    }
  }
  const bar = best.length ? best[best.length - 1].score : 0;
  for (const id of shown) {
    const s = by.get(id);
    if (s && out.length < n && fits(s) && s.score >= bar - 9) take(s);
  }
  for (const s of list) {
    if (out.length >= n) break;
    if (!out.includes(s) && fits(s)) take(s);
  }
  return out;
}

const AS = {
  'longs-in': 'as new longs opened',
  'shorts-in': 'as new shorts opened',
  'shorts-out': 'as shorts closed',
  'longs-out': 'as longs closed',
};

/** a coin in three or four sentences, each one from data on the page */
export function coinBrief(base, d, f, extra = {}) {
  const { usd, px, pct, rate } = f,
    C = coinsOf(d.rows, d.venues),
    c = C.get(base),
    btc = C.get('BTC'),
    z = (d.coins || []).find((x) => x.base === base),
    out = [];
  if (!c) return out;
  const p1 = (v, n = 1) => pct(Math.abs(v), n).replace('+', ''),
    VN = (id) => d.vname?.(id) || id,
    rt = (v) => (Math.abs(v) < 5e-7 ? '0%' : rate(v));
  // 1. the move, and who is behind it
  if (c.ch24 != null) {
    const dir = Math.abs(c.ch24) < 0.003 ? 'flat' : c.ch24 > 0 ? `up ${p1(c.ch24)}` : `down ${p1(c.ch24)}`,
      m = AS[z?.read],
      who = m && z.readP > 0 === c.ch24 > 0 && Math.abs(c.ch24) >= 0.005 ? `, ${m}` : '',
      rel = base !== 'BTC' && btc?.ch24 != null && c.group === 'Crypto' ? ` (BTC ${pct(btc.ch24, 1)})` : '';
    const oi =
      z?.oiCh24 != null && Math.abs(z.oiCh24) < 3
        ? ` Open interest ${Math.abs(z.oiCh24) < 0.02 ? 'has barely moved' : `is ${z.oiCh24 > 0 ? 'up' : 'down'} ${p1(z.oiCh24, 0)}`}.`
        : '';
    out.push({
      icon: c.ch24 >= 0 ? 'rise' : 'fall',
      tone: Math.abs(c.ch24) < 0.003 ? '' : c.ch24 > 0 ? 'up' : 'dn',
      text: `${dir[0].toUpperCase()}${dir.slice(1)} over 24 hours${rel}${who}.${oi}`,
    });
  }
  // the share behind a stock's perp, and its next report
  const st = (d.stocks || []).find((x) => x.base === base),
    last = st?.quote?.last,
    off = last > 0 && c.px ? (d.prem ? d.prem(st, c.px) : c.px / last - 1) : null;
  if (off != null && Math.abs(off) < 0.25) {
    const e = st.earnings,
      day0 = Date.parse(new Date(d.now || Date.now()).toISOString().slice(0, 10)),
      left = e ? Math.round((Date.parse(e.date) - day0) / 864e5) : -1,
      on =
        e &&
        new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        });
    const rep =
      left < 0
        ? ''
        : ` It reports ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `on ${on}`}${e.time && e.time !== 'time not set' ? `, ${e.time}` : ''}${left > 1 ? `, in ${left} days` : ''}.`;
    out.push({
      icon: 'premium',
      text: `${Math.abs(off) < 5e-4 ? 'Level with' : `${p1(off, 2)} ${off > 0 ? 'above' : 'below'}`} ${pairOf(st.quote, d.now) == null ? `the last price of ${theShare(base)}` : `${theShare(base)} ${(d.now || Date.now()) - st.quote.t < 180_000 ? 'right now' : `at ${hm(st.quote.t)} UTC, its last trade`}`}.${rep}`,
    });
  }
  // 2. what holding it costs: the best venue for each side, said with who pays there (under zero it is the shorts)
  const bare = (r) => rt(Math.abs(r.rate1h)).replace(/^[+−-]/, ''),
    sides = (lo, hi) =>
      ` Longs ${lo.rate1h < 0 ? 'earn most' : 'pay least'} on ${VN(lo.venue)} (${bare(lo)}), shorts ${hi.rate1h < 0 ? 'pay least' : 'earn most'} on ${VN(hi.venue)} (${bare(hi)}).`;
  if (c.fund != null) {
    const day = Math.abs(c.fund) * 24 * 1e4,
      tiny = day < 0.5,
      fr = c.rs.filter((r) => r.rate1h != null && d.venues.find((v) => v.id === r.venue)?.rateKind !== 'borrow'),
      best = fr.length > 1 ? [...fr].sort((a, b) => a.rate1h - b.rate1h) : null;
    const where =
      best && best[best.length - 1].rate1h - best[0].rate1h > 1e-5 ? sides(best[0], best[best.length - 1]) : '';
    out.push({
      icon: 'funding',
      tone: Math.abs(c.fund) > 4e-5 ? 'warn' : '',
      text: tiny
        ? `Funding is close to zero: holding it costs almost nothing.${where}`
        : `${c.fund > 0 ? 'Longs pay shorts' : 'Shorts pay longs'} ${money(day)} a day on a $10K position.${where}`,
    });
  }
  // 3. what the large accounts hold, and what a fall or a rise would close by force
  const w = extra.large;
  if (w && w.long.n + w.short.n >= 3) {
    const v = w.long.usd + w.short.usd,
      l = w.long.usd / v,
      fall = w.long.r[1],
      rise = w.short.r[1];
    out.push({
      icon: 'users',
      text: `The large accounts of Hyperliquid are ${Math.round(Math.max(l, 1 - l) * 100)}% ${l >= 0.5 ? 'long' : 'short'}.${fall || rise ? ` A fall of 5% would liquidate ${usd(fall)} of longs, a rise of 5% ${usd(rise)} of shorts.` : ''}`,
    });
  }
  // 4. habit
  const w24 = (d.when?.rows || []).find((x) => x.base === base),
    H = new Date(d.now || Date.now()).getUTCHours(),
    soon = (w24?.same || [])
      .map((x) => ({ ...x, in: (x.h - H + 24) % 24, p: Math.max(x.up, x.n - x.up) / x.n }))
      .filter((x) => x.in >= 1 && x.in <= 12)
      .sort((x, y) => y.p - x.p)[0];
  // three days out of four, and an average move that agrees (usual.mjs): anything weaker happens by chance too often to be worth saying
  if (soon)
    out.push({
      icon: 'hour',
      text: `A habit: it ${soon.up > soon.n / 2 ? 'rose' : 'fell'} between ${here(soon.h)} and ${here((soon.h + 1) % 24)}, your time, on ${Math.max(soon.up, soon.n - soon.up)} of the last ${soon.n} days.`,
    });
  return out;
}
