// Every trade of the DEXs outside Solana, listened to all the time: what takers buy and sell on each market, minute by minute and hour by hour, the
// large orders of the Tape, and the positions closed by force where the exchange says it. One market order often fills in many trades at the
// same instant: they are added up before its size is looked at (adder).
import fs from 'node:fs';
import { xm, atExit, addFlowX, addLiqX } from '../store.mjs';
import { stream } from '../ws.mjs';
import { FEEDS } from './feeds.mjs';
import { squid } from './rest.mjs';
import { num } from '../util.mjs';
import { didOf, holds } from '../who.mjs';
import { inData } from '../config.mjs';

export const MIN = 10_000;
/** Trades → orders: what one account takes on one side of a market at one instant, added up, then done(order) once it is over. who: the account, where the DEX says it (Hyperliquid, Lighter):
 *  a quarter of the large instants of Hyperliquid hold several. Elsewhere the trades of one instant count as one order */
export function adder(done) {
  const open = new Map(),
    end = (k, o) => {
      open.delete(k);
      done(o);
    };
  return {
    take(m, t, rx) {
      const k = `${m.k}|${t.side}|${t.who ?? ''}`;
      let o = open.get(k);
      if (o && o.t !== t.t) {
        end(k, o);
        o = null;
      }
      if (!o) open.set(k, (o = { m, side: t.side, who: t.who, had: t.had, t: t.t, rx, q: 0, usd: 0, n: 0 }));
      o.q += t.q;
      o.usd += t.p * t.q;
      o.n++;
      if (t.liq) o.liq = true;
    },
    flush(t) {
      for (const [k, o] of open) if (t - o.rx > 250) end(k, o);
    },
  };
}
const syms = (ms) => ms.map((m) => m.sym),
  chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n)),
  grvt = (l) => ({
    jsonrpc: '2.0',
    method: 'subscribe',
    params: { stream: 'v1.trade', selectors: l.map((s) => `${s}@50`) },
    id: 1,
  });
/** What each must be told to send the trades of these markets · per: how many markets one connection takes · gap: milliseconds between two messages, for those that refuse a hundred at once · all: one address gives every market */
const HELLO = {
  hyperliquid: {
    say: (ms) => syms(ms).map((coin) => ({ method: 'subscribe', subscription: { type: 'trades', coin } })),
  },
  aster: {
    per: 150,
    say: (ms) =>
      chunk(ms, 50).map((l, i) => ({
        method: 'SUBSCRIBE',
        params: l.map((m) => `${m.sym.toLowerCase()}@aggTrade`),
        id: i + 1,
      })),
  },
  lighter: { per: 80, gap: 60, say: (ms) => ms.map((m) => ({ type: 'subscribe', channel: `trade/${m.id}` })) },
  edgex: { per: 100, gap: 20, say: (ms) => ms.map((m) => ({ type: 'subscribe', channel: `trades.${m.id}` })) },
  grvt: { say: (ms) => chunk(syms(ms), 60).map((l, i) => ({ ...grvt(l), id: i + 1 })) },
  nado: {
    per: 90,
    gap: 20,
    say: (ms) => ms.map((m, i) => ({ method: 'subscribe', stream: { type: 'trade', product_id: m.id }, id: i + 1 })),
  },
  extended: {
    all: 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1/publicTrades',
    say: () => [],
    on: (m, get) => {
      for (const t of m.data || [])
        get(t.m)?.trade({
          t: t.T,
          p: +t.p,
          q: +t.q,
          side: t.S === 'BUY' ? 'buy' : 'sell',
          liq: t.tT === 'LIQUIDATION' || undefined,
        });
    },
  },
};
/** as the pages read it */
export const plain = ({ had, ...t }) => t;
const NOBOOK = { snapshot() {}, change() {}, reset() {} };
/** These say which of their trades close a position by force; Aster has a feed of its own for it. */
export const TELL_LIQ = ['aster', 'lighter', 'extended', 'gmx'];
/** out(order) for every order of MIN dollars or more · then(order), a little later, once it is known what its account did with it (who.mjs): order.did */
export function startTape(out, then = () => {}) {
  const links = new Map(),
    last = [],
    from = new Map(),
    told = new Set(),
    mins = new Map();
  let since = Date.now(),
    picked = 0;
  // ---------- large orders ----------
  // what the side of the Tape adds up: bought, sold and orders by venue and asset, minute by minute for an hour
  const count = (t) => {
    const mm = Math.floor(t.t / 60_000),
      id = `${t.venue}|${t.base}`;
    let x = mins.get(mm);
    if (!x) {
      mins.set(mm, (x = { by: new Map(), top: [] }));
      for (const k of mins.keys()) if (k < mm - 60) mins.delete(k);
    }
    let o = x.by.get(id);
    if (!o) x.by.set(id, (o = [0, 0, 0]));
    o[t.side === 'buy' ? 0 : 1] += t.usd;
    o[2]++;
    if (x.top.length < 12 || t.usd > x.top.at(-1).usd) {
      x.top.push(t);
      x.top.sort((a, b) => b.usd - a.usd);
      if (x.top.length > 12) x.top.length = 12;
    }
  };
  const keep = (t) => {
    const id = `${t.venue}|${t.sym}|${t.t}|${t.side}|${t.a ?? ''}`;
    if (told.has(id)) return false;
    told.add(id);
    if (told.size > 4000) told.delete(told.values().next().value);
    return true;
  };
  const { take: add, flush } = adder((o) => {
    if (o.usd < MIN) return;
    const m = o.m,
      t = {
        t: o.t,
        p: o.usd / o.q,
        q: o.q,
        usd: o.usd,
        side: o.side,
        venue: m.venue,
        sym: m.sym,
        base: m.base,
        liq: o.liq || undefined,
        n: o.n > 1 ? o.n : undefined,
        a: o.who, // the account, where the DEX says it
        had: o.had,
        x: 1,
        big: 1,
        lag: Math.max(0, o.rx - o.t),
      };
    if (!keep(t)) return;
    last.push(t);
    if (last.length > 1000) last.shift();
    if (o.had != null) t.did = didOf(o.had, o.had + (o.side === 'buy' ? o.q : -o.q), t.p, o.q);
    count(t);
    out(t);
    if (!t.did)
      holds(t)
        .then((d) => {
          if (!d) return;
          t.did = d;
          then(t);
        })
        .catch(() => {});
  });
  // the hour survives a restart: written every two minutes and when the server stops
  const FILE = inData('orders.json'),
    said = () =>
      JSON.stringify({
        at: Date.now(),
        since,
        mins: [...mins].map(([mm, x]) => [mm, [...x.by], x.top]),
        last: last.slice(-500),
      });
  setInterval(async () => {
    try {
      await fs.promises.writeFile(`${FILE}.tmp`, said());
      await fs.promises.rename(`${FILE}.tmp`, FILE);
    } catch {
      /* in two minutes */
    }
  }, 120_000);
  atExit.push(() => {
    fs.writeFileSync(FILE, said());
  });
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8')),
      first = Math.floor(Date.now() / 60_000) - 60;
    const ours = (v) => !!HELLO[v] || v === 'gmx' || v === 'variational'; // a DEX left out since is not brought back
    if (Date.now() - d.at < 180_000) {
      since = d.since;
      for (const [mm, by, top] of d.mins)
        if (mm > first)
          mins.set(mm, {
            by: new Map(by.filter(([id]) => ours(id.split('|')[0]))),
            top: top.filter((t) => ours(t.venue)),
          });
      for (const t of d.last) if (ours(t.venue) && keep(t)) last.push(t);
    }
  } catch {
    /* first start */
  }
  // ---------- each trade ----------
  function take(m, t) {
    const rx = Date.now();
    if (!(t.q > 0) || !(t.p > 0) || rx - t.t > 20_000) return;
    if (!from.has(m.k)) from.set(m.k, t.t);
    const usd = t.p * t.q;
    addFlowX(m, t, usd);
    if (t.liq) addLiqX(m, { t: t.t, p: t.p, q: t.q, usd, side: t.side });
    add(m, t, rx);
  }
  setInterval(() => flush(Date.now()), 200);
  function listen(id, i, ms) {
    const h = HELLO[id],
      def = FEEDS[id].at(-1),
      l = { key: syms(ms).join() },
      by = new Map(
        ms.map((m) => [
          String(def.byId ? m.id : m.sym),
          {
            sym: m.sym,
            ct: 1,
            views: {},
            book: NOBOOK,
            last: 1,
            from: Date.now(),
            again() {},
            trade: (t) => take(m, t),
          },
        ]),
      ),
      get = (k) => by.get(String(k)),
      read = h.on || def.on;
    links.set(`${id}|${i}`, l);
    l.ws = stream({
      url: h.all || def.url,
      ping: typeof def.ping === 'object' ? def.ping : undefined,
      pingMs: def.pingMs || 20_000,
      quietMs: 120_000,
      onOpen: async (send) => {
        for (const x of h.say(ms)) {
          send(x);
          if (h.gap) await new Promise((ok) => setTimeout(ok, h.gap));
        }
      },
      onMessage: (m) => {
        const p = def.pong?.(m);
        if (p) return l.ws.send(p);
        read(m, get);
      },
    });
  }
  const shut = (k) => {
    links.get(k)?.ws?.close();
    links.delete(k);
  };
  /** Every market with a row, on each exchange that says its trades. Looked at again every five minutes, and every ten seconds until each list is in. */
  function tick() {
    const t = Date.now(),
      again = t - picked >= 300_000,
      by = {};
    if (again) picked = t;
    for (const m of xm.values()) if (HELLO[m.venue]) (by[m.venue] ||= []).push(m);
    for (const [id, all] of Object.entries(by)) {
      const lists = HELLO[id].all
          ? [all]
          : chunk(
              all
                .sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0))
                .slice(0, 400)
                .sort((a, b) => (a.sym < b.sym ? -1 : 1)),
              HELLO[id].per || 400,
            ),
        had = [...links.keys()].filter((k) => k.startsWith(`${id}|`));
      if (had.length && !again) continue;
      if (had.length === lists.length && lists.every((l, i) => links.get(`${id}|${i}`)?.key === syms(l).join()))
        continue;
      for (const k of had) shut(k);
      lists.forEach((l, i) => listen(id, i, l));
    }
  }
  tick();
  setInterval(tick, 10_000);
  // Aster's forced closes, every market in one feed (one a second for each at most: a floor)
  stream({
    url: 'wss://fstream.asterdex.com/stream',
    quietMs: 40 * 60_000,
    onOpen: (send) => send({ method: 'SUBSCRIBE', params: ['!forceOrder@arr'], id: 1 }),
    onMessage: (m) => {
      const o = m.data?.o,
        r = o && xm.get(`aster:${o.s}`),
        p = num(o?.ap) || num(o?.p),
        q = num(o?.z) || num(o?.q);
      if (r && p > 0 && q > 0) addLiqX(r, { t: o.T, p, q, usd: p * q, side: o.S === 'BUY' ? 'buy' : 'sell' });
    },
  });
  // GMX's trades come from its indexer, asked every twenty seconds: an order that adds to a long or takes from a short buys
  let gmxAt = Math.floor(Date.now() / 1000) - 60;
  const seen = new Set();
  async function gmx() {
    const by = new Map();
    for (const m of xm.values()) if (m.venue === 'gmx') by.set(m.sym, m);
    if (!by.size) return;
    const d = await squid(
      `{ tradeActions(limit: 200, orderBy: timestamp_DESC, where: { eventName_eq: "OrderExecuted", timestamp_gte: ${gmxAt - 60}, sizeDeltaUsd_gt: "0" }) { id marketAddress isLong orderType sizeDeltaUsd sizeDeltaInTokens timestamp } }`,
    );
    for (const x of d.tradeActions.reverse()) {
      if (seen.has(x.id)) continue;
      seen.add(x.id);
      if (seen.size > 2000) seen.delete(seen.values().next().value);
      gmxAt = Math.max(gmxAt, x.timestamp);
      const sym = GMX_POOL.get(x.marketAddress.toLowerCase()),
        m = sym && by.get(sym);
      if (!m) continue;
      const usd = Number(x.sizeDeltaUsd) / 1e30,
        more = [2, 3, 8].includes(x.orderType),
        p = m.mid ?? m.mark;
      if (!(usd > 0) || !(p > 0)) continue;
      const t = {
        t: x.timestamp * 1000,
        p,
        q: usd / p,
        side: more === !!x.isLong ? 'buy' : 'sell',
        liq: x.orderType === 7 || undefined,
      };
      addFlowX(m, t, usd);
      if (t.liq) addLiqX(m, { ...t, usd });
      if (usd >= MIN) {
        const o = { ...t, usd, venue: 'gmx', sym: m.sym, base: m.base, x: 1, big: 1 };
        if (keep(o)) {
          last.push(o);
          count(o);
          out(o);
        }
      }
    }
  }
  setInterval(() => gmx().catch(() => {}), 20_000);
  // ---------- what the pages ask ----------
  const sums = () => {
    const start = Math.max(since, (Math.floor(Date.now() / 60_000) - 59) * 60_000),
      by = new Map(),
      top = [];
    for (const [mm, x] of mins)
      if ((mm + 1) * 60_000 > start) {
        top.push(...x.top);
        for (const [id, o] of x.by) {
          const p = by.get(id) || [0, 0, 0];
          by.set(id, p);
          for (let i = 0; i < 3; i++) p[i] += o[i];
        }
      }
    return {
      since: start,
      sums: [...by].map(([id, o]) => [...id.split('|'), Math.round(o[0]), Math.round(o[1]), o[2]]),
      top: top
        .sort((a, b) => b.usd - a.usd)
        .slice(0, 40)
        .map(plain),
    };
  };
  return {
    /** the trades of the Solana venues count as well */
    note: (t) => {
      if (t.usd >= MIN) count(t);
    },
    /** the same sums by asset: base → [bought, sold, orders], and the minutes they cover */
    byBase: () => {
      const s = sums(),
        m = new Map();
      for (const [, base, b, a, n] of s.sums) {
        const o = m.get(base) || [0, 0, 0];
        m.set(base, o);
        o[0] += b;
        o[1] += a;
        o[2] += n;
      }
      return { mins: Math.min(60, Math.round((Date.now() - s.since) / 60_000)), by: m };
    },
    /** those of one asset, minute by minute over the last hour: [[start, bought, sold], …] */
    minutesOf: (base) => {
      const cur = Math.floor(Date.now() / 60_000);
      return Array.from({ length: 60 }, (_, i) => {
        const o = [(cur - 59 + i) * 60, 0, 0];
        for (const [id, x] of mins.get(cur - 59 + i)?.by || [])
          if (id.slice(id.indexOf('|') + 1) === base) {
            o[1] += Math.round(x[0]);
            o[2] += Math.round(x[1]);
          }
        return o;
      });
    },
    /** the large orders of the last ten minutes, and the sums of the hour */
    recent: async () => {
      const t = Date.now() - 600_000;
      return { ...sums(), list: last.filter((x) => x.t > t).map(plain) };
    },
    state: () => ({ listening: [...links.keys()], markets: from.size, recent: last.length }),
  };
}
/** pool of GMX → its coin, told by its list (index.mjs) */
export const GMX_POOL = new Map();
