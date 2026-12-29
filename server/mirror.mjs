// A second Prism (tests, a preview of new pages) that takes everything from one already running instead of asking the venues again:
// PRISM_FROM=http://127.0.0.1:3800 node server/index.mjs. The spot tokens it reads itself.
import { venues, upsert, addTrade, setBook, markets, key } from './store.mjs';
import { learnName, learnSame } from './taxonomy.mjs';

export function mirrorOf(from, metas) {
  let cid = null,
    first = true,
    net = {};
  const rows = new Map(),
    want = new Map(),
    st = {},
    T0 = Date.now();
  const get = async (p) => {
    const r = await fetch(`${from}${p}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${p}`);
    return r.json();
  };
  // an answer less than two minutes old is given at once and asked again behind it: a page here keeps no connection waiting on a busy machine
  const held = new Map();
  async function pass(p) {
    const h = held.get(p) || { at: 0, v: null, going: null };
    held.delete(p);
    held.set(p, h);
    if (held.size > 300) held.delete(held.keys().next().value);
    if (!h.going && Date.now() - h.at > 5000) {
      h.going = get(p)
        .then((v) => {
          h.v = v;
          h.at = Date.now();
          return v;
        })
        .finally(() => {
          h.going = null;
        });
      h.going.catch(() => {
        /* asked again with the next question */
      });
    }
    if (Date.now() - h.at < 120_000) return h.v;
    let t;
    return Promise.race([
      h.going,
      new Promise((_, no) => {
        t = setTimeout(() => no(new Error(`slow ${p}`)), 4000);
      }),
    ]).finally(() => clearTimeout(t));
  }
  // what every page asks first is fetched ahead, one after the other
  const warm = async () => {
    for (const p of ['macro', 'sessions', 'studies', 'link'])
      await pass(`/api/${p}`).catch(() => {
        /* in a minute */
      });
  };
  setTimeout(warm, 100);
  setInterval(warm, 60_000);
  const focus = () =>
    cid &&
    fetch(`${from}/api/focus?cid=${cid}&k=${[...want.keys()].map(encodeURIComponent).join(',')}`)
      .then((r) => r.arrayBuffer())
      .catch(() => {});
  const on = {
    hello: (d) => {
      cid = d.cid;
      focus();
    },
    rows: (d) => {
      for (const r of d.rows) {
        const was = rows.get(r.k),
          f = { ...was, ...r };
        rows.set(r.k, f);
        if (was) for (const p of ['mid', 'mark']) if (was[p] === r[p]) r[p] = undefined; // said again, not new
        const { venue, sym } = f;
        if (!venue || !st[venue]) continue;
        learnName(f.base, f.name);
        learnSame(f.base, f.cat);
        upsert(venue, sym, {
          mid: r.mid,
          mark: r.mark,
          oracle: r.oracle,
          vol24: r.vol24,
          oi: r.oi,
          oiLong: r.oiLong,
          oiShort: r.oiShort,
          rate1h: r.rate1h,
          next1h: r.next1h,
          maxLev: r.maxLev,
          pool: r.pool,
          ch24: r.ch24,
        });
        const m = markets.get(key(venue, sym));
        for (const k of ['bid', 'ask', 'spread', 'depth', 'imb', 'depthPartial'])
          if (k in r) m[k] = r[k] ?? (k === 'depthPartial' ? undefined : null);
        if (r.ten != null) {
          m.ten = r.ten;
          m.tenAt = Date.now();
          m.tenSaid = true;
        }
      }
    },
    trades: (l) => {
      for (const t of l)
        if (st[t.venue] && (!first || t.t > T0))
          addTrade(t.venue, t.sym, { t: t.t, p: t.p, q: t.q, usd: t.usd, side: t.side, liq: t.liq });
      first = false;
    },
    net: (d) => {
      net = d;
    },
    book: (d) => {
      if ((d.age ?? Date.now() - d.rx) > 10_000) return;
      const i = d.k.indexOf(':');
      setBook(d.k.slice(0, i), d.k.slice(i + 1), d.bids, d.asks, d.t);
    },
    pulse: (d) => {
      for (const v of d.venues) {
        const s = st[v.id];
        if (!s) continue;
        s.quoteAt = Date.now();
        Object.assign(s, {
          lastOk: v.age == null ? 0 : Date.now() - v.age,
          error: v.error,
          wsUp: v.wsUp,
          markets: v.markets,
          trades: v.trades,
          totals: v.totals,
          rtts: v.rttP50 == null ? [] : [v.rttP50],
          lags: v.lagP50 == null ? [] : [v.lagP50],
          bookLags: v.bookLagP50 == null ? [] : [v.bookLagP50],
        });
      }
    },
  };
  async function listen() {
    try {
      const r = await fetch(`${from}/api/stream`, { headers: { accept: 'text/event-stream' } }),
        dec = new TextDecoder();
      let buf = '';
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const part = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const name = /^event: (\w+)/m.exec(part)?.[1],
            data = /^data: (.*)$/m.exec(part)?.[1];
          if (on[name] && data)
            try {
              on[name](JSON.parse(data));
            } catch (e) {
              console.error('[mirror]', name, e.message);
            }
        }
      }
    } catch (e) {
      console.error('[mirror]', e.message);
    }
    cid = null;
    setTimeout(listen, 3000);
  }
  let started = false;
  const adapters = Object.fromEntries(
    Object.entries(metas).map(([id, mod]) => [
      id,
      {
        meta: mod.meta,
        start: async (s) => {
          st[id] = s;
          if (!started) {
            started = true;
            setTimeout(listen, 50);
          }
        },
        ...(mod.candles
          ? {
              candles: async (sym, tf, limit, o = {}) =>
                (
                  await get(
                    `/api/candles?venue=${id}&sym=${encodeURIComponent(sym)}&tf=${tf}&limit=${limit}${o.end ? `&end=${o.end}` : ''}`,
                  )
                ).candles,
            }
          : {}),
        ...(mod.book ? { book: (sym) => get(`/api/book?venue=${id}&sym=${encodeURIComponent(sym)}`) } : {}),
        ...(mod.trades ? { trades: (sym) => get(`/api/trades?venue=${id}&sym=${encodeURIComponent(sym)}`) } : {}),
        watch: (sym) => {
          const k = `${id}:${sym}`;
          want.set(k, 1);
          focus();
          return () => {
            want.delete(k);
            focus();
          };
        },
      },
    ]),
  );
  // what the other server works out from the venues' slower addresses is passed on as it is
  const PASS = /^\/api\/(sessions|hours|studies|macro|link|network)$/;
  return { adapters, passes: (p) => PASS.test(p), get, pass, from, net: () => net };
}
