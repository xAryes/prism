// The spot side, on chain only: the coins themselves and shares bought as tokens, on Hyperliquid's own spot market and on Solana's DEXs (spotdex.mjs).
// Each list is read about once a minute while somebody looks. A spot market is kept when it trades the same thing as a perp Prism shows: the same
// ticker, and a price close to the perp's. How far the perp is from it is measured when its list arrives, both prices being of that moment.
import { headAt, num, every, pool, sleep } from './util.mjs';
import { xm, markets, leadOf, livePrice } from './store.mjs';
import { classify } from './taxonomy.mjs';
import { freshPrices, leadThen } from './exchanges/index.mjs';
import { hl } from './exchanges/hl.mjs';
import { clean } from './exchanges/assets.mjs';
import { dexTokens } from './spotdex.mjs';

// each reader gives { sym, t: ticker, q: what it is priced in, px, bid, ask, ch24, vol (dollars in 24 h) }
const SPOT = {
  hyperliquid: async () => {
    const [meta, ctx] = await hl({ type: 'spotMetaAndAssetCtxs' }),
      T = new Map(meta.tokens.map((t) => [t.index, t.name])),
      C = new Map(ctx.map((c) => [c.coin, c]));
    return meta.universe
      .map((u) => {
        const c = C.get(u.name),
          t = T.get(u.tokens[0]),
          q = T.get(u.tokens[1]),
          px = num(c?.midPx ?? c?.markPx);
        return px > 0 && /^USD/.test(q)
          ? {
              sym: `${t}/${q}`,
              t,
              q,
              px,
              bid: null,
              ask: null,
              ch24: num(c.prevDayPx) > 0 ? px / num(c.prevDayPx) - 1 : null,
              vol: num(c.dayNtlVlm),
            }
          : null;
      })
      .filter(Boolean);
  },
  // these know their asset already, and how far the perp is from them: a pool's price is the one of its last trade
  dex: async () => dexTokens(perpPrices()),
};
export const SPOT_VENUES = Object.keys(SPOT);
/** The assets a spot ticker may stand for. Shares are sold as tokens under their ticker with a letter or two added (NVDAx, NVDAon); Hyperliquid writes the coins it brings from elsewhere with a U (UBTC). */
function reads(venue, t) {
  const u = t.toUpperCase(),
    c = clean(u, 'c') || { t: u, mult: 1 },
    out = [[c.t, '', c.mult]];
  let m;
  if ((m = /^(.{2,})\.US$/.exec(u))) out.push([m[1], 'share']);
  if ((m = /^(.{2,})ON$/.exec(u))) out.push([m[1], 'share']);
  if ((m = /^(.{1,})X$/.exec(u))) out.push([m[1], 'share']);
  if (venue === 'hyperliquid' && (m = /^U(.{2,})$/.exec(u))) out.push([m[1], '']);
  return out;
}
/** What a perp of each asset is worth, near enough to tell whether a spot ticker is about the same thing. */
function perpPrices() {
  const by = new Map(),
    out = new Map();
  for (const m of [...xm.values(), ...markets.values()]) {
    if (!((m.mid ?? m.mark) > 0)) continue;
    const l = by.get(m.base);
    if (l) l.push(m);
    else by.set(m.base, [m]);
  }
  for (const [b, l] of by) {
    const m = leadOf(l);
    if (m) out.set(b, { px: (m.mid ?? m.mark) / (m.mult || 1), m, on: new Set(l.map((x) => x.venue)) });
  }
  return out;
}
const ROWS = new Map(),
  st = {}; // base → its spot markets
function place(venue, list, made) {
  // made: when the exchange wrote this list, if it took long to come
  const P = perpPrices(),
    best = new Map(),
    t = Date.now(),
    old = made && t - made > 2500,
    perp = (b) => (old ? (leadThen(b, venue, made) ?? leadThen(b, null, made)) : (livePrice(b, venue) ?? livePrice(b)));
  if (venue === 'dex')
    for (const x of list)
      best.set(x.id, {
        k: `dex:${x.id}`,
        base: x.base,
        venue,
        sym: x.id,
        token: x.sym,
        name: x.name,
        share: x.share || undefined,
        px: x.px,
        bid: null,
        ask: null,
        ch24: x.ch24,
        vol24: x.vol,
        liq: x.liq,
        holders: x.holders,
        ago: x.ago,
        basis: x.basis,
        at: t,
      });
  else
    for (const x of list)
      for (const [base, kind, mult = 1] of reads(venue, x.t)) {
        const a = P.get(base);
        if (!a?.px) continue;
        const g = classify(base).group;
        if (g === 'FX' || (kind === 'share') !== (g === 'Stocks')) continue;
        const mid = (x.bid > 0 && x.ask >= x.bid ? (x.bid + x.ask) / 2 : x.px) / mult,
          off = mid / a.px - 1;
        if (Math.abs(off) > (kind ? 0.06 : 0.03)) continue;
        const k = `${base}|${kind ? x.t : ''}`,
          h = best.get(k),
          row = {
            k: `${venue}:${x.sym}.spot`,
            base,
            venue,
            sym: x.sym,
            token: kind ? x.t : undefined,
            q: x.q,
            px: mid,
            bid: x.bid / mult || null,
            ask: x.ask / mult || null,
            ch24: x.ch24 == null ? null : (mid * mult * (1 + x.ch24)) / x.px - 1,
            vol24: x.vol || 0,
            basis: (() => {
              const p = perp(base);
              return p ? p / mid - 1 : null;
            })(),
            own: a.on.has(venue),
            at: t,
          };
        if (!h) best.set(k, row);
        else {
          const vol = h.vol24 + row.vol24;
          best.set(k, { ...(row.vol24 > h.vol24 ? row : h), vol24: vol });
        } // one line for all its dollar pairs, at the price of the busiest
        break;
      }
  for (const [b, l] of ROWS) {
    const keep = l.filter((r) => r.venue !== venue);
    if (keep.length) ROWS.set(b, keep);
    else ROWS.delete(b);
  }
  for (const r of best.values()) {
    if (r.vol24 != null && r.vol24 < 1000) continue;
    const l = ROWS.get(r.base) || [];
    l.push(r);
    ROWS.set(
      r.base,
      l.sort((x, y) => y.vol24 - x.vol24),
    );
  }
}
/** One asset's spot markets, the most traded first. */
export const spotOf = (base) => ROWS.get(base) || [];
/** The one whose price is shown: the most traded with a price of now (a middle of its book, or a token that changed hands in the last ten minutes), else the most traded. */
export const spotLead = (l) => l.find((r) => (r.ago == null || r.ago < 600) && r.vol24 > l[0].vol24 * 0.1) || l[0];
/** Every asset that has a spot market: its price, the day's change, what traded, how far the perp is from it, and where. */
let wanted = 0; // the last time a page asked for the whole table: its prices are then read twice a minute
/** on: the places the page is about ("hyperliquid", "dex"): the price is then the one of the first of them that lists the asset */
export function spotTable(on) {
  wanted = Date.now();
  const only = on ? new Set(String(on).split(',')) : null,
    sum = (l, f) => {
      let s = null;
      for (const r of l) if (r[f] != null) s = (s || 0) + r[f];
      return s == null ? null : Math.round(s);
    };
  return {
    at: Math.max(0, ...Object.values(st).map((s) => s.at || 0)),
    rows: [...ROWS]
      .map(([base, l]) => {
        const own = only ? l.filter((r) => only.has(r.venue)) : l,
          L = spotLead(own.length ? own : l),
          vol = l.reduce((s, r) => s + r.vol24, 0);
        return {
          base,
          k: L.k,
          px: L.px,
          ch24: L.ch24,
          vol24: Math.round(vol),
          basis: L.basis,
          on: L.venue,
          token: L.token,
          ago: L.ago,
          liq: sum(l, 'liq'),
          holders: Math.max(0, ...l.map((r) => r.holders || 0)) || undefined,
          venues: Object.entries(
            l.reduce((o, r) => {
              o[r.venue] = (o[r.venue] || 0) + r.vol24;
              return o;
            }, {}),
          )
            .sort((x, y) => y[1] - x[1])
            .map(([v, x]) => [v, Math.round(x)]),
        };
      })
      .sort((x, y) => y.vol24 - x.vol24),
  };
}
/** Two who ask for the same list share one request. */
function read(id) {
  const s = (st[id] ||= {});
  return (s.on ||= readList(id, s).finally(() => {
    s.on = null;
  }));
}
async function readList(id, s) {
  s.asked = Date.now();
  try {
    const l = await SPOT[id](),
      made = id === 'dex' ? headAt.get('lite-api.jup.ag') || 0 : 0;
    await freshPrices();
    if (!l.length) throw new Error('empty list');
    place(id, l, made);
    s.at = Date.now();
    s.n = l.length;
    s.error = null;
  } catch (e) {
    s.error = e.message;
    if (Date.now() - (s.at || 0) > (looks() ? 300_000 : 2_700_000)) leave(id);
  }
}
/** A place that has not answered for five minutes (three turns while nobody looks) takes its rows away: its last prices are not the ones of now. */
function leave(venue) {
  for (const [b, l] of ROWS) {
    const rest = l.filter((r) => r.venue !== venue);
    if (rest.length === l.length) continue;
    if (rest.length) ROWS.set(b, rest);
    else ROWS.delete(b);
  }
}
/** A page asks after a while without one: the lists older than two minutes are read again at once. wait: for them, four seconds at most. Says whether they are still coming. */
let catching = null,
  looks = () => 0;
export async function spotNow(wait) {
  const t = Date.now(),
    old = xm.size ? SPOT_VENUES.filter((id) => st[id]?.at && t - st[id].asked > 120_000) : [];
  if (old.length)
    catching ||= pool(old, 4, read).finally(() => {
      catching = null;
    });
  if (catching && wait) await Promise.race([catching, sleep(4000)]);
  return !!catching;
}
/** viewers(): how many pages are open right now */
export function startSpot(viewers) {
  looks = viewers;
  const due = () => {
    const t = Date.now();
    for (const id of SPOT_VENUES)
      if (t - (st[id]?.asked || 0) > (viewers() ? (t - wanted < 40_000 ? 26_000 : 60_000) : 900_000)) return id;
    return null;
  };
  setTimeout(
    () =>
      every(2500, async () => {
        const id = due();
        if (id) await read(id);
      }),
    20_000,
  ); // one list at a time
}
