// Candles, order books and recent trades of the DEXs outside Solana, asked only when somebody opens a market. All public, no key.
// Every answer comes back in Prism's own shape: candles { time (s), open, high, low, close, volume (dollars), buy (dollars bought by takers,
// when the exchange says so) }, oldest first; books [[price, size in coins]], best first; trades { t (ms), p, q (coins), side }.
import { getJSON, num } from '../util.mjs';
import { hl } from './hl.mjs';

const SEC = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
const lv = (l, k = 1) =>
  (l || []).map((x) =>
    Array.isArray(x)
      ? [num(x[0]), num(x[1]) * k]
      : [num(x.p ?? x.px ?? x.price), num(x.s ?? x.sz ?? x.size ?? x.qty ?? x.remaining_base_amount) * k],
  );
const sum = (l) => {
  const m = new Map();
  for (const [p, q] of l) m.set(p, (m.get(p) || 0) + q);
  return [...m];
}; // one line for each price
const sorted = (b) => ({
  bids: sum(b.bids).sort((x, y) => y[0] - x[0]),
  asks: sum(b.asks).sort((x, y) => x[0] - y[0]),
  t: b.t,
});
const post = (url, body, prio = 1, ttl = 0) => getJSON(url, { body, prio, ttl }),
  safe = encodeURIComponent; // a symbol goes into an address
const span = (tf, n, end) => {
  const e = end ? end * 1000 : Date.now();
  return [e - SEC[tf] * 1000 * n, e];
};
const asc = (list) =>
  [...new Map(list.filter((c) => c.close > 0).map((c) => [c.time, c])).values()].sort((a, b) => a.time - b.time); // one candle for each moment: pages overlap
// Lighter and Nado cap a request at 500. Read back from the first timestamp, never from wall time.
// Nado can return more than 500 slots after filling empty minutes. Stop as soon as we have the requested span.
export const pagedCandles = (read) => async (sym, tf, n, o, market) => {
  const latest = await read(sym, tf, Math.min(n, 500), o, market);
  if (latest.length >= n || latest.length < 499 || n <= 500) return latest.slice(-n);
  const end = latest[0].time;
  const older = await read(sym, tf, Math.min(500, n - latest.length), { ...o, end }, market);
  return [...older.filter((c) => c.time < end), ...latest].slice(-n);
};
const bnLike = (root) => ({
  candles: async (sym, tf, n, o) =>
    (
      await getJSON(
        `${root}/klines?symbol=${safe(sym)}&interval=${tf}&limit=${Math.min(n, 1500)}${o.end ? `&endTime=${o.end * 1000 - 1}` : ''}`,
        { prio: 0, ttl: 5000 },
      )
    ).map((k) => ({
      time: k[0] / 1000,
      open: +k[1],
      high: +k[2],
      low: +k[3],
      close: +k[4],
      volume: +k[7],
      buy: +k[10],
    })),
  book: async (sym, deep) => {
    const r = await getJSON(`${root}/depth?symbol=${safe(sym)}&limit=${deep ? 1000 : 100}`, {
      prio: 0,
      ttl: deep ? 0 : 800,
    });
    return { bids: lv(r.bids), asks: lv(r.asks), t: r.T || r.E, id: r.lastUpdateId };
  },
  trades: async (sym, c, n = 80) =>
    (await getJSON(`${root}/aggTrades?symbol=${safe(sym)}&limit=${Math.min(n, 1000)}`, { prio: 0, ttl: 2000 })).map(
      (t) => ({
        t: t.T,
        p: +t.p,
        q: +t.q,
        side: t.m ? 'sell' : 'buy',
      }),
    ),
});
const mean = (c, k = 1) => (c.volume * k * (c.open + c.close)) / 2; // coins to dollars, for the candles that count in coins
export const x18 = (v) => +(v / 1e18).toPrecision(12); // its figures are whole numbers with eighteen decimals
/** The steps nobody traded in, left out by an exchange: flat, at the price before. */
const flat = (cs, step) => {
  const out = [];
  for (const c of cs) {
    let was = out.at(-1);
    for (let n = 0; was && c.time - was.time > step && n < 3000; n++) {
      was = { time: was.time + step, open: was.close, high: was.close, low: was.close, close: was.close, volume: 0 };
      out.push(was);
    }
    out.push(c);
  }
  return out;
};
const ISO = { '1m': 'PT1M', '5m': 'PT5M', '15m': 'PT15M', '30m': 'PT30M', '1h': 'PT1H', '4h': 'PT4H', '1d': 'P1D' },
  GR = {
    '1m': 'CI_1_M',
    '5m': 'CI_5_M',
    '15m': 'CI_15_M',
    '30m': 'CI_30_M',
    '1h': 'CI_1_H',
    '4h': 'CI_4_H',
    '1d': 'CI_1_D',
  };
export const SQUID = 'https://gmx.squids.live/gmx-synthetics-arbitrum:prod/api/graphql',
  GRVT = 'https://market-data.grvt.io/full/v1',
  XT = 'https://api.starknet.extended.exchange/api/v1',
  NADO = 'https://archive.prod.nado.xyz',
  NADO_GO = 'https://gateway.prod.nado.xyz';
export const ask = post;
/** GMX's own indexer: one question, its answer */
export const squid = async (query, prio = 1) => {
  const r = await post(SQUID, { query }, prio);
  if (r.errors) throw new Error(`gmx: ${r.errors[0].message}`.slice(0, 140));
  return r.data;
};
/** id: the exchange's number for the market (Lighter, edgeX, Nado) or its largest pool (GMX) */
export const rest = {
  hyperliquid: {
    candles: async (sym, tf, n, o) => {
      const [a, e] = span(tf, Math.min(n, 1900), o.end);
      return asc(
        (
          await hl(
            {
              type: 'candleSnapshot',
              req: { coin: sym, interval: tf, startTime: Math.round(a), endTime: Math.round(e) },
            },
            o.prio || 0,
          )
        ).map((c) => ({
          time: c.t / 1000,
          open: +c.o,
          high: +c.h,
          low: +c.l,
          close: +c.c,
          volume: +c.v * ((+c.o + +c.c) / 2),
        })),
      ).filter((c) => !o.end || c.time < o.end);
    },
    book: async (sym, wide) => {
      const r = await hl({ type: 'l2Book', coin: sym, ...(wide ? { nSigFigs: wide === true ? 4 : wide } : {}) }, 0);
      return { bids: lv(r.levels[0]), asks: lv(r.levels[1]), t: r.time };
    },
    trades: async (sym) =>
      (await hl({ type: 'recentTrades', coin: sym }, 0))
        .map((t) => ({ t: t.time, p: +t.px, q: +t.sz, side: t.side === 'B' ? 'buy' : 'sell' }))
        .reverse(),
  },
  aster: bnLike('https://fapi.asterdex.com/fapi/v1'),
  lighter: {
    candles: pagedCandles(async (sym, tf, n, o, { id }) => {
      const [a, e] = span(tf, n, o.end),
        d = await getJSON(
          `https://mainnet.zklighter.elliot.ai/api/v1/candles?market_id=${id}&resolution=${tf}&start_timestamp=${Math.round(a)}&end_timestamp=${Math.round(e) - (o.end ? 1 : 0)}&count_back=${n}`,
          { prio: 0, ttl: 5000 },
        );
      return asc(
        (d.c || d.candles || d.candlesticks || []).map((c) => ({
          time: Math.floor((c.t ?? c.timestamp) / 1000),
          open: +(c.o ?? c.open),
          high: +(c.h ?? c.high),
          low: +(c.l ?? c.low),
          close: +(c.c ?? c.close),
          volume: +(c.V ?? c.volume1 ?? 0),
        })),
      ).filter((c) => !o.end || c.time < o.end);
    }),
    book: async (sym, deep, { id }) => {
      const r = await getJSON(`https://mainnet.zklighter.elliot.ai/api/v1/orderBookOrders?market_id=${id}&limit=100`, {
        prio: 0,
        ttl: 800,
      });
      return sorted({ bids: lv(r.bids), asks: lv(r.asks), t: Date.now() });
    },
    trades: async (sym, { id }) =>
      (
        await getJSON(`https://mainnet.zklighter.elliot.ai/api/v1/recentTrades?market_id=${id}&limit=80`, {
          prio: 0,
          ttl: 2000,
        })
      ).trades
        .map((t) => ({ t: t.timestamp, p: +t.price, q: +t.size, side: t.is_maker_ask ? 'buy' : 'sell' }))
        .reverse(),
  },
  // Its candles say what the makers bought: the takers bought the rest. It gives no past trades: a page fills with the ones that come
  edgex: {
    candles: async (sym, tf, n, o, { id }) => {
      const G = {
        '1m': 'MINUTE_1',
        '5m': 'MINUTE_5',
        '15m': 'MINUTE_15',
        '30m': 'MINUTE_30',
        '1h': 'HOUR_1',
        '4h': 'HOUR_4',
        '1d': 'DAY_1',
      }[tf];
      return asc(
        (
          await getJSON(
            `https://edgex-prod-v2.edgex.exchange/api/v2/public/quote/getKline?contractId=${id}&priceType=LAST_PRICE&klineType=${G}&size=${Math.min(n, 1000)}${o.end ? `&filterEndKlineTimeExclusive=${o.end * 1000}` : ''}`,
            { prio: 0, ttl: 5000 },
          )
        ).data.dataList.map((k) => ({
          time: k.klineTime / 1000,
          open: +k.open,
          high: +k.high,
          low: +k.low,
          close: +k.close,
          volume: +k.value,
          buy: +k.value - +k.makerBuyValue,
        })),
      );
    },
    book: async (sym, deep, { id }) => {
      const r = (
        await getJSON(`https://edgex-prod-v2.edgex.exchange/api/v2/public/quote/getDepth?contractId=${id}&level=200`, {
          prio: 0,
          ttl: 800,
        })
      ).data[0];
      return sorted({ bids: lv(r.bids), asks: lv(r.asks), t: Date.now() });
    },
    trades: async () => [],
  },
  // times are in billionths of a second, as text
  grvt: {
    candles: async (sym, tf, n, o) =>
      asc(
        (
          await post(
            `${GRVT}/kline`,
            {
              instrument: sym,
              interval: GR[tf],
              type: 'TRADE',
              limit: Math.min(n, 1000),
              ...(o.end ? { end_time: `${o.end * 1000 - 1}000000` } : {}),
            },
            0,
            5000,
          )
        ).result.map((k) => ({
          time: Number(k.open_time) / 1e9,
          open: +k.open,
          high: +k.high,
          low: +k.low,
          close: +k.close,
          volume: +k.volume_q,
        })),
      ).filter((c) => !o.end || c.time < o.end),
    book: async (sym, deep) => {
      const r = (await post(`${GRVT}/book`, { instrument: sym, depth: deep ? 500 : 100 }, 0, 800)).result;
      return { bids: lv(r.bids), asks: lv(r.asks), t: Number(r.event_time) / 1e6 };
    },
    trades: async (sym, c, n = 80) =>
      (await post(`${GRVT}/trade`, { instrument: sym, limit: Math.min(n, 1000) }, 0, 2000)).result
        .map((t) => ({
          t: Math.round(Number(t.event_time) / 1e6),
          p: +t.price,
          q: +t.size,
          side: t.is_taker_buyer ? 'buy' : 'sell',
        }))
        .sort((a, b) => a.t - b.t),
  },
  // its candles and its volume count the buyer and the seller (twice the trades, measured on 27 December 2026): halved. Markets answered by market makers have no book
  extended: {
    candles: async (sym, tf, n, o) =>
      asc(
        (
          await getJSON(
            `${XT}/info/candles/${safe(sym)}/trades?interval=${ISO[tf]}&limit=${Math.min(n, 5000)}${o.end ? `&endTime=${o.end * 1000 - 1}` : ''}`,
            { prio: 0, ttl: 5000 },
          )
        ).data.map((k) => {
          const c = { time: k.T / 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v };
          c.volume = mean(c, 0.5);
          return c;
        }),
      ).filter((c) => !o.end || c.time < o.end),
    book: async (sym) => {
      const r = (await getJSON(`${XT}/info/markets/${safe(sym)}/orderbook`, { prio: 0, ttl: 800 })).data;
      return { bids: lv(r.bid), asks: lv(r.ask), t: Date.now() };
    },
    trades: async (sym) =>
      (await getJSON(`${XT}/info/markets/${safe(sym)}/trades`, { prio: 0, ttl: 2000 })).data
        .map((t) => ({
          t: t.T,
          p: +t.p,
          q: +t.q,
          side: t.S === 'BUY' ? 'buy' : 'sell',
          liq: t.tT === 'LIQUIDATION' || undefined,
        }))
        .sort((a, b) => a.t - b.t),
  },
  nado: {
    candles: pagedCandles(async (sym, tf, n, o, { id }) =>
      flat(
        asc(
          (
            await post(
              `${NADO}/v1`,
              {
                candlesticks: {
                  product_id: id,
                  granularity: SEC[tf],
                  limit: n,
                  ...(o.end ? { max_time: o.end - 1 } : {}),
                },
              },
              0,
              5000,
            )
          ).candlesticks.map((k) => {
            const c = {
              time: +k.timestamp,
              open: x18(k.open_x18),
              high: x18(k.high_x18),
              low: x18(k.low_x18),
              close: x18(k.close_x18),
              volume: k.volume / 1e18,
            };
            c.volume = mean(c);
            return c;
          }),
        ).filter((c) => !o.end || c.time < o.end),
        SEC[tf],
      ),
    ),
    book: async (sym, deep) => {
      const r = await getJSON(`${NADO_GO}/v2/orderbook?ticker_id=${safe(sym)}&depth=${deep ? 400 : 100}`, {
        prio: 0,
        ttl: 800,
      });
      return { bids: lv(r.bids), asks: lv(r.asks), t: r.timestamp };
    },
    // each trade comes once for its buyer and once for its seller
    trades: async (sym, c, n = 80) => {
      const seen = new Set();
      return (
        await getJSON(`${NADO}/v2/trades?ticker_id=${safe(sym)}&limit=${Math.min(n * 2, 500)}`, { prio: 0, ttl: 2000 })
      )
        .filter((t) => !seen.has(t.trade_id) && seen.add(t.trade_id))
        .map((t) => ({
          t: t.timestamp * 1000,
          p: +t.price,
          q: Math.abs(+t.base_filled),
          side: t.trade_type === 'buy' ? 'buy' : 'sell',
        }))
        .sort((a, b) => a.t - b.t);
    },
    noTf: { '30m': '15m' },
  },
  // Against its pools, at the price of its oracle: no order book, and candles without volume. Its indexer gives the trades
  gmx: {
    candles: async (sym, tf, n, o) => {
      const back = o.end ? Math.ceil((Date.now() / 1000 - o.end) / SEC[tf]) : 0;
      if (back + n > 9000) return [];
      return asc(
        (
          await getJSON(
            `https://arbitrum-api.gmxinfra.io/prices/candles?tokenSymbol=${safe(sym)}&period=${tf}&limit=${n + back}`,
            { prio: 0, ttl: 5000 },
          )
        ).candles.map((k) => ({ time: k[0], open: k[1], high: k[2], low: k[3], close: k[4], volume: 0 })),
      ).filter((c) => !o.end || c.time < o.end);
    },
    noTf: { '30m': '15m' },
  },
};
