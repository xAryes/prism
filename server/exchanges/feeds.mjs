// Live order book and trades of a DEX's market, only while somebody looks at it. One connection for each DEX, opened with the
// first market and closed half a minute after the last (each: one for every market). Each entry says where to connect, what to ask, and how to read what comes back:
//   on(message, { sym → state }) calls s.book.snapshot / s.book.change and s.trade.
//   pong(message): the answer it wants, if it is a sign of life · byId: its messages name a market by a number · s.far: prices beyond those its feed holds
import { num } from '../util.mjs';
import { stream } from '../ws.mjs';
import { LiveBook } from '../livebook.mjs';
import { rest, ask, x18, NADO_GO } from './rest.mjs';

export const L = (l, k = 1) =>
  (l || []).map((x) =>
    Array.isArray(x)
      ? [num(x[0]), num(x[1]) * k]
      : [num(x.p ?? x.px ?? x.price), num(x.s ?? x.sz ?? x.size ?? x.qty ?? x.quantity) * k],
  );
const low = (s) => s.toLowerCase();
/** Aster sends only the changes: the whole book is asked once by REST, and the changes that came meanwhile are laid over it. */
const bnBook = (id) => ({
  start(s) {
    s.pend = [];
    s.last = 0;
    s.asked = Date.now();
    rest[id]
      .book(s.sym, true)
      .then((r) => {
        if (s.over) return;
        s.book.snapshot(r.bids, r.asks, r.t);
        s.last = r.id;
        let first = true;
        for (const d of s.pend) {
          if (d.u < r.id) continue;
          if (first && d.U > r.id + 1) {
            s.again();
            return;
          }
          first = false;
          s.book.change(L(d.b), L(d.a), d.T || d.E);
          s.last = d.u;
        }
        s.pend = null;
      })
      .catch(() => setTimeout(() => !s.over && s.again(), 3000));
  },
  on(d, s) {
    if (s.pend) {
      s.pend.push(d);
      if (s.pend.length > 600) s.pend.shift();
      return;
    }
    if (d.u < s.last) return;
    if (d.pu !== s.last && d.U > s.last + 1) return s.again();
    s.last = d.u;
    s.book.change(L(d.b), L(d.a), d.T || d.E);
  },
});
const as = bnBook('aster');
const bnTrade = (d, s) => s.trade({ t: d.T, p: +d.p, q: +d.q, side: d.m ? 'sell' : 'buy' });

export const FEEDS = {
  // Hyperliquid streams the five best prices twice a second; the next ones come from its book, asked every second (at once when the price
  // has run past what is known), and what lies further from its two wider views, asked less often
  hyperliquid: [
    {
      url: 'wss://api.hyperliquid.xyz/ws',
      ping: { method: 'ping' },
      sub: (s) =>
        [
          { type: 'l2Book', coin: s.sym, fast: true },
          { type: 'trades', coin: s.sym },
        ].map((subscription) => ({ method: 'subscribe', subscription })),
      unsub: (s) =>
        [
          { type: 'l2Book', coin: s.sym, fast: true },
          { type: 'trades', coin: s.sym },
        ].map((subscription) => ({ method: 'unsubscribe', subscription })),
      start(s) {
        let n = 0;
        s.views = {};
        clearInterval(s.poll);
        s.ask = async () => {
          if (s.over || Date.now() - (s.askedAt || 0) < 450) return;
          s.askedAt = Date.now();
          const i = n++;
          await Promise.all(
            [
              [0, 1],
              [4, 3],
              [3, 6],
            ].map(async ([k, each]) => {
              if (i % each === 0)
                try {
                  s.views[k] = await rest.hyperliquid.book(s.sym, k || false);
                } catch {
                  /* the nearer view stays */
                }
            }),
          );
          if (!s.over && !s.seen) paintHl(s, s.views[0], s.views[0]?.t);
        };
        s.ask();
        s.poll = setInterval(s.ask, 1000);
      },
      on: (m, get) => {
        if (m.channel === 'l2Book') {
          const s = get(m.data.coin);
          if (!s) return;
          const near = { bids: L(m.data.levels[0]), asks: L(m.data.levels[1]) },
            v = s.views[0];
          s.seen = true;
          if (v && (near.bids.at(-1)?.[0] > v.bids[0]?.[0] || near.asks.at(-1)?.[0] < v.asks[0]?.[0])) s.ask?.();
          paintHl(s, near, m.data.time);
        } else if (m.channel === 'trades')
          for (const t of m.data) {
            const s = get(t.coin);
            if (s)
              s.trade({
                t: t.time,
                p: +t.px,
                q: +t.sz,
                side: t.side === 'B' ? 'buy' : 'sell',
                who: t.users?.[t.side === 'B' ? 0 : 1],
              });
          }
      },
    },
  ],
  aster: [
    {
      url: 'wss://fstream.asterdex.com/stream',
      sub: (s, i) => ({ method: 'SUBSCRIBE', params: [`${low(s.sym)}@depth@100ms`, `${low(s.sym)}@aggTrade`], id: i }),
      unsub: (s, i) => ({
        method: 'UNSUBSCRIBE',
        params: [`${low(s.sym)}@depth@100ms`, `${low(s.sym)}@aggTrade`],
        id: i,
      }),
      start: as.start,
      on: (m, get) => {
        const d = m.data,
          s = d && get(d.s);
        if (!s) return;
        if (d.e === 'depthUpdate') as.on(d, s);
        else if (d.e === 'aggTrade') bnTrade(d, s);
      },
    },
  ],
  lighter: [
    {
      url: 'wss://mainnet.zklighter.elliot.ai/stream',
      byId: true,
      pong: (m) => (m.type === 'ping' ? { type: 'pong' } : null),
      sub: (s) => [
        { type: 'subscribe', channel: `order_book/${s.id}` },
        { type: 'subscribe', channel: `trade/${s.id}` },
      ],
      unsub: (s) => [
        { type: 'unsubscribe', channel: `order_book/${s.id}` },
        { type: 'unsubscribe', channel: `trade/${s.id}` },
      ],
      on: (m, get) => {
        const id = String(m.channel || '').split(':')[1],
          s = id && get(id);
        if (!s) return;
        if (m.order_book) {
          const d = m.order_book;
          if (/^subscribed/.test(m.type)) s.book.snapshot(L(d.bids), L(d.asks), m.timestamp);
          else s.book.change(L(d.bids), L(d.asks), m.timestamp);
        } else if (/^update\/trade/.test(m.type))
          for (const [l, liq] of [
            [m.trades, undefined],
            [m.liquidation_trades, true],
          ])
            for (const t of (l || []).slice().reverse())
              s.trade({
                t: t.timestamp,
                p: +t.price,
                q: +t.size,
                side: t.is_maker_ask ? 'buy' : 'sell',
                who: t.is_maker_ask ? t.bid_account_id : t.ask_account_id,
                had: t.taker_position_size_before == null ? undefined : +t.taker_position_size_before, // what that account held before
                liq,
              });
      },
    },
  ],
  edgex: [
    {
      url: 'wss://edgex-quote-prod-v2.edgex.exchange/api/v1/public/ws',
      byId: true,
      pong: (m) => (m.type === 'ping' ? { type: 'pong', time: m.time } : null),
      sub: (s) => [`depth.${s.id}.200`, `trades.${s.id}`].map((channel) => ({ type: 'subscribe', channel })),
      unsub: (s) => [`depth.${s.id}.200`, `trades.${s.id}`].map((channel) => ({ type: 'unsubscribe', channel })),
      on: (m, get) => {
        if (m.type !== 'quote-event') return;
        const [what, id] = m.channel.split('.'),
          s = get(id),
          full = /^snapshot$/i.test(m.content.dataType);
        if (!s) return;
        if (what === 'depth')
          for (const d of m.content.data) {
            if (full) s.book.snapshot(L(d.bids), L(d.asks), Date.now());
            else {
              if (!s.last) return;
              if (+d.startVersion > s.last) return s.again();
              s.book.change(L(d.bids), L(d.asks), Date.now());
            }
            s.last = +d.endVersion;
          }
        else if (!full)
          for (const t of m.content.data)
            s.trade({ t: +t.time, p: +t.price, q: +t.size, side: t.isBuyerMaker ? 'sell' : 'buy' });
      },
    },
  ],
  // the whole book first (its number is 0), then the changes, numbered one after the other. The first messages of trades hold old ones
  grvt: [
    {
      url: 'wss://market-data.grvt.io/ws/full',
      sub: (s, i) =>
        [
          ['v1.book.d', '100'],
          ['v1.trade', '50'],
        ].map(([stream, how], k) => ({
          jsonrpc: '2.0',
          method: 'subscribe',
          params: { stream, selectors: [`${s.sym}@${how}`] },
          id: i + k,
        })),
      unsub: (s, i) =>
        [
          ['v1.book.d', '100'],
          ['v1.trade', '50'],
        ].map(([stream, how], k) => ({
          jsonrpc: '2.0',
          method: 'unsubscribe',
          params: { stream, selectors: [`${s.sym}@${how}`] },
          id: i + k,
        })),
      quietMs: 120_000,
      start(s) {
        s.from = Date.now();
        s.full = false;
      },
      on: (m, get) => {
        const d = m.feed,
          s = d && get(d.instrument);
        if (!s) return;
        const t = Math.round(Number(d.event_time) / 1e6);
        if (m.stream === 'v1.book.d') {
          const n = +m.sequence_number;
          if (n === 0) {
            s.book.snapshot(L(d.bids), L(d.asks), t);
            s.full = true;
            s.last = 0;
            return;
          }
          if (!s.full) return;
          if (s.last && n !== s.last + 1) return s.again();
          s.last = n;
          s.book.change(L(d.bids), L(d.asks), t);
        } else if (m.stream === 'v1.trade' && t > (s.from || 0) - 2000)
          s.trade({ t, p: +d.price, q: +d.size, side: d.is_taker_buyer ? 'buy' : 'sell' });
      },
    },
  ],
  // One connection for each market: its address says which one. In a change, q is what was added or taken away and c the size that is left
  extended: [
    {
      each: true,
      url: (s) => `${XW}/orderbooks/${encodeURIComponent(s.sym)}`,
      quietMs: 180_000,
      on: (m, get, s) => {
        const d = m.data;
        if (!d || d.m !== s.sym) return;
        const l = (x) => (x || []).map((y) => [num(y.p), num(y.c ?? y.q)]);
        if (m.type === 'SNAPSHOT') s.book.snapshot(l(d.b), l(d.a), m.ts);
        else {
          if (s.last && m.seq !== s.last + 1) return s.again();
          s.book.change(l(d.b), l(d.a), m.ts);
        }
        s.last = m.seq;
      },
    },
    {
      each: true,
      url: (s) => `${XW}/publicTrades/${encodeURIComponent(s.sym)}`,
      quietMs: 900_000,
      on: (m, get, s) => {
        for (const t of m.data || [])
          if (t.m === s.sym)
            s.trade({
              t: t.T,
              p: +t.p,
              q: +t.q,
              side: t.S === 'BUY' ? 'buy' : 'sell',
              liq: t.tT === 'LIQUIDATION' || undefined,
            });
      },
    },
  ],
  // the whole book once by REST, then the changes: each says the moment of the one before it (in billionths of a second, longer than a number holds)
  nado: [
    {
      url: 'wss://gateway.prod.nado.xyz/v1/subscribe',
      byId: true,
      quietMs: 120_000,
      sub: (s, i) =>
        ['book_depth', 'trade'].map((type, k) => ({
          method: 'subscribe',
          stream: { type, product_id: s.id },
          id: i + k,
        })),
      unsub: (s, i) =>
        ['book_depth', 'trade'].map((type, k) => ({
          method: 'unsubscribe',
          stream: { type, product_id: s.id },
          id: i + k,
        })),
      start(s) {
        s.pend = [];
        s.at = 0n;
        ask(`${NADO_GO}/v1/query`, { type: 'market_liquidity', product_id: s.id, depth: 400 })
          .then((r) => {
            if (s.over) return;
            const d = r.data,
              at = BigInt(d.timestamp);
            s.book.snapshot(X(d.bids), X(d.asks), Number(at / 1000000n));
            s.at = at;
            for (const x of s.pend)
              if (BigInt(x.max_timestamp) > at) {
                s.book.change(X(x.bids), X(x.asks), Number(BigInt(x.max_timestamp) / 1000000n));
                s.at = BigInt(x.max_timestamp);
              }
            s.pend = null;
            s.first = true;
          })
          .catch(() => setTimeout(() => !s.over && s.again(), 3000));
      },
      on: (m, get) => {
        const s = m.product_id != null && get(m.product_id);
        if (!s) return;
        if (m.type === 'book_depth') {
          if (s.pend) {
            if (s.pend.length < 600) s.pend.push(m);
            return;
          }
          const at = BigInt(m.max_timestamp);
          if (at <= s.at) return;
          if (!s.first && BigInt(m.last_max_timestamp) !== s.at) return s.again();
          s.first = false;
          s.at = at;
          s.book.change(X(m.bids), X(m.asks), Number(at / 1000000n));
        } else if (m.type === 'trade')
          s.trade({
            t: Number(BigInt(m.timestamp) / 1000000n),
            p: x18(m.price),
            q: x18(m.taker_qty),
            side: m.is_taker_buyer ? 'buy' : 'sell',
          });
      },
    },
  ],
};
const XW = 'wss://api.starknet.extended.exchange/stream.extended.exchange/v1',
  X = (l) => (l || []).map((x) => [x18(x[0]), x18(x[1])]);
const paintHl = (s, near, t) => {
  if (!near?.bids?.length || !near.asks?.length) return;
  const v = [s.views[0], s.views[4], s.views[3]];
  s.book.snapshot(
    further(
      near.bids,
      v.map((x) => x?.bids),
      -1,
    ),
    further(
      near.asks,
      v.map((x) => x?.asks),
      1,
    ),
    t,
  );
};
/** The near prices, then those of wider views that lie beyond them (a wide price that overlaps the near ones is left out). */
function further(near, wides, dir) {
  const out = [...near];
  for (const w of wides || []) {
    if (!w?.length) continue;
    const edge = out[out.length - 1][0];
    for (const l of w) if ((l[0] - edge) * dir > 1e-12) out.push(l);
  }
  return out;
}

/** watch(sym, extra, on) for one exchange: on.book(bids, asks, t), on.trade(t) until the function it returns is called. */
export const feedOf = (id, status, o) => feedFrom(FEEDS[id], status, o);
export function feedFrom(defs, status, { idleMs = 30_000 } = {}) {
  const fresh = (def) => ({ def, syms: new Map(), ws: null, closing: null, seq: 1 }),
    links = defs.map(fresh),
    own = new Map(); // own: the connections that serve one market each
  const linkOf = (l, sym) => {
    if (!l.def.each) return l;
    const k = `${links.indexOf(l)}|${sym}`;
    if (!own.has(k)) own.set(k, fresh({ ...l.def, sub: () => null, unsub: () => null }));
    return own.get(k);
  };
  const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const state = (l, sym, x, on) => {
    const s = {
      sym,
      ct: 1,
      ...x,
      over: false,
      last: 0,
      trade: (t) => {
        status?.msg();
        if (t.q > 0) on.trade?.(t);
      },
    };
    s.book = new LiveBook(
      (b, a, t) => on.book?.(s.far ? further(b, [s.far.bids], -1) : b, s.far ? further(a, [s.far.asks], 1) : a, t),
      { broken: () => s.again() },
    );
    // the book lost its thread: asked again from the start, a second and a half after the last time at the earliest (never dropped: a book that waits for its first picture would stand still)
    s.again = () => {
      if (s.over || s.redoing || s.later) return;
      const wait = 1500 - (Date.now() - (s.redo || 0));
      if (wait > 0) {
        s.later = setTimeout(() => {
          s.later = null;
          s.again();
        }, wait);
        return;
      }
      if (l.def.each) {
        s.redo = Date.now();
        s.last = 0;
        s.book.reset();
        shut(l);
        open(l);
        return;
      } // the whole book comes with a new connection
      s.redo = Date.now();
      s.redoing = true;
      s.last = 0;
      s.book.reset();
      for (const m of list(l.def.unsub(s, (l.seq += 2)))) l.ws?.send(m);
      setTimeout(() => {
        s.redoing = false;
        if (!s.over) hello(l, s, l.ws?.send);
      }, 300);
    };
    return s;
  };
  const hello = (l, s, send) => {
    s.last = 0;
    s.book.reset();
    for (const m of list(l.def.sub(s, (l.seq += 2)))) send?.(m);
    l.def.start?.(s);
  };
  async function open(l) {
    let url = l.def.each ? l.def.url([...l.syms.values()][0]) : l.def.url;
    if (typeof url === 'function') {
      l.opening = true;
      try {
        url = await url();
      } catch (e) {
        status?.fail(e);
        l.opening = false;
        setTimeout(() => l.syms.size && !l.ws && open(l), 5000);
        return;
      }
      l.opening = false;
      if (!l.syms.size) return;
    }
    const get = (k) => l.syms.get(String(k)),
      { ping, text, pong } = l.def;
    l.ws = stream({
      url,
      ping: typeof ping === 'object' ? ping : undefined,
      pingMs: l.def.pingMs || 20_000,
      quietMs: l.def.quietMs || 45_000,
      onOpen: (send) => {
        for (const s of l.syms.values()) hello(l, s, send);
      },
      onText: (t) => {
        const p = pong?.(t);
        if (p) l.ws.raw(p);
      },
      onMessage: (m) => {
        status?.msg();
        const p = pong?.(m);
        if (p) return l.ws.send(p);
        if (l.def.each) {
          for (const s of l.syms.values()) l.def.on(m, get, s);
        } else l.def.on(m, get);
      },
    });
    if (text || typeof ping === 'function')
      l.beat = setInterval(() => (text ? l.ws?.raw(text) : l.ws?.send(ping())), l.def.pingMs || 20_000);
  }
  const shut = (l) => {
    clearInterval(l.beat);
    l.ws?.close();
    l.ws = null;
  };
  return function watch(sym, x, on) {
    const mine = links.map((l0) => {
      const l = linkOf(l0, sym);
      clearTimeout(l.closing);
      const s = state(l, sym, x, on),
        k = String(l.def.byId ? x.id : sym);
      l.syms.set(k, s);
      if (l.ws) hello(l, s, l.ws.send);
      else if (!l.opening) open(l);
      return [l, s, k];
    });
    return () => {
      for (const [l, s, k] of mine) {
        s.over = true;
        clearInterval(s.poll);
        s.book.stop();
        if (l.syms.get(k) !== s) continue;
        l.syms.delete(k);
        for (const m of list(l.def.unsub(s, (l.seq += 2)))) l.ws?.send(m);
        if (!l.syms.size) l.closing = setTimeout(() => !l.syms.size && shut(l), idleMs);
      }
    };
  };
}
