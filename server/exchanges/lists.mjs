// The market lists of the DEXs outside Solana, each read from the exchange's own public address (no key) and written the same way:
//   { sym, t, cls, px, last, bid, ask, index, f1h, oi, vol, ch24, lev, tag, fee, name }
// sym: the exchange's symbol · t: its ticker for the asset · cls: c coin, s stock or index, m commodity, f currency pair, null when it does not say
// px: mark price · last: last trade · mid: the middle of the book, where the list gives it rather than its two sides · f1h: funding for one hour · every: hours between two payments, 0 when it runs all the time
// oi: dollars open · vol: dollars traded in 24 hours, each trade once · ch24: how far the last trade is from the price 24 hours before (0.02 = +2%) · open: that price, where the list gives it
// fee: what a market order costs at the first tier, where the list says it (0.0005 = 0.05%); the others are in exchanges/index.mjs
//
// Open interest means one thing for every venue here: the dollars of contracts open, each contract once. On an order book a contract has a buyer
// and a seller, and Hyperliquid, edgeX, Extended and Nado publish the two added up: theirs is halved. Against a pool or a market maker (GMX,
// Variational) each position is a contract of its own: longs and shorts both count. Compared with DefiLlama's totals on 27 December 2026.
import { num } from '../util.mjs';
import { betweenQuotes } from '../livebook.mjs';
/** "extended:NVDA_24_5-USD" → NVDA-USD: the name a market's own page has when it is another one than in the DEX's API */
export const SHOWN = new Map();

const map = (list, k, f = (x) => x) => new Map((list || []).map((x) => [x[k], f(x)]));
const STABLE = /^(USDT|USDC|USD1|USD|U|FDUSD|BUSD)$/,
  E30 = 1e30,
  big = (v) => Number(v || 0) / E30;

/** What longs pay shorts in a pool, below zero when shorts pay: the rate of the side that pays. The other side shares what it receives, and one dollar of longs against $3,854 of shorts would read as 9% an hour */
export const poolRate = (long, short) => (long > 0 ? long : short > 0 ? -short : 0);

export const parse = {
  // main: the exchange's own list; dexes: { xyz: [meta, ctx], … }, lists run by others on the same chain, mostly stocks and commodities.
  // Those cost the exchange's fee times one plus their own scale, a tenth of it in "growth mode"
  hyperliquid({ main, dexes = {} }) {
    const out = [],
      add = ([meta, ctx], cls) =>
        meta.universe.forEach((a, i) => {
          const c = ctx[i],
            px = num(c?.markPx);
          if (!px || a.isDelisted) return;
          const prev = num(c.prevDayPx),
            t = a.name.replace(/^\w+:/, '');
          out.push({
            sym: a.name,
            t,
            q: 'USDC',
            cls,
            px,
            mid: num(c.midPx) ?? px,
            last: null,
            bid: null,
            ask: null,
            index: num(c.oraclePx),
            f1h: num(c.funding),
            every: 1,
            oi: (num(c.openInterest) * px) / 2,
            vol: num(c.dayNtlVlm),
            open: prev,
            lev: num(a.maxLeverage),
            fee: a.deployerFeeScale
              ? +(0.00045 * (1 + num(a.deployerFeeScale)) * (a.growthMode === 'enabled' ? 0.1 : 1)).toPrecision(3)
              : 0.00045,
          });
        });
    add(main, 'c');
    for (const d of Object.values(dexes)) if (d?.[0]) add(d, null);
    return out;
  },
  // info: exchangeInfo, prem: premiumIndex, tick: ticker/24hr, hours: fundingInfo, oi: Map symbol → coins open (asked one market at a time), caps: Map symbol → highest leverage
  // Its tags name stocks and commodities, not the rest. Its day's change goes from one trade to another, hours apart on its
  // quiet markets (2% off): left out, the server works it out from its mark price (see days() in index.mjs)
  aster({ info, prem, tick, hours, oi, quotes, caps }) {
    const T = map(tick, 'symbol'),
      P = map(prem, 'symbol'),
      H = map(hours, 'symbol', (x) => x.fundingIntervalHours),
      Q = map(quotes, 'symbol'),
      out = [];
    for (const s of info.symbols) {
      if (s.status !== 'TRADING' || !/PERPETUAL/.test(s.contractType || 'PERPETUAL') || !STABLE.test(s.quoteAsset))
        continue;
      const p = P.get(s.symbol),
        t = T.get(s.symbol);
      if (!p || !t) continue;
      const px = num(p.markPrice),
        o = oi?.get(s.symbol),
        b = Q.get(s.symbol);
      const tag = (s.underlyingSubType || []).join(' ');
      out.push({
        sym: s.symbol,
        t: s.baseAsset,
        q: s.quoteAsset,
        cls: /STOCK|ETF/.test(tag) ? 's' : /Commod/.test(tag) ? 'm' : null,
        px,
        last: num(t.lastPrice),
        bid: num(b?.bidPrice),
        ask: num(b?.askPrice),
        index: num(p.indexPrice),
        f1h: num(p.lastFundingRate) / (H.get(s.symbol) || 8),
        every: H.get(s.symbol) || 8,
        oi: o != null ? o * px : null,
        vol: num(t.quoteVolume),
        lev: caps?.get(s.symbol),
      });
    }
    return out;
  },
  // ob: its page of markets (440 KB: rules and fees), stats: the same figures from its socket, live and with the best quotes. Its "daily change"
  // is not one over 24 hours (up to 14% off on a quiet market): the server works that out too
  lighter({ ob, fund, stats }) {
    const F = new Map(
        (fund?.funding_rates || []).filter((x) => x.exchange === 'lighter').map((x) => [x.symbol, x.rate]),
      ),
      out = [];
    for (const o of ob.order_book_details || []) {
      if (o.market_type !== 'perp' || o.status !== 'active' || o.market_config?.hidden) continue;
      const s = stats?.[o.market_id],
        v = s || o,
        px = num(v.mark_price);
      if (!px) continue;
      out.push({
        sym: o.symbol,
        t: o.symbol,
        q: 'USDC',
        cls: null,
        px,
        last: num(v.last_trade_price),
        bid: num(s?.best_bid_price),
        ask: num(s?.best_ask_price),
        index: num(v.index_price),
        f1h: s ? num(s.current_funding_rate) / 100 : F.has(o.symbol) ? F.get(o.symbol) / 8 : null,
        every: 1,
        oi: s ? num(s.open_interest) : num(o.open_interest) * px,
        vol: num(v.daily_quote_token_volume),
        lev: o.min_initial_margin_fraction ? Math.round(10000 / o.min_initial_margin_fraction) : null,
        id: o.market_id,
        fee: num(o.taker_fee),
      });
    }
    return out;
  },
  // No order book: its own market maker answers each order. Its public list is a copy up to a minute old, and each quote says when it was made (at).
  //  The quotes it gives for a small order are its best prices. It counts the longs and the shorts of
  // its traders apart: both are positions against the maker. Its swaps pay once a day and are left out
  variational({ stats }) {
    const out = [];
    for (const x of stats.listings) {
      if (x.contract_type !== 'perpetual') continue;
      const t = x.ticker.replace(/-PERP$/, ''),
        px = num(x.mark_price),
        q = x.quotes?.base || x.quotes?.size_1k,
        f = x.funding,
        every = (num(f?.interval_seconds) || 28800) / 3600,
        l = num(x.open_interest?.long_open_interest),
        s = num(x.open_interest?.short_open_interest);
      if (!px) continue;
      out.push({
        sym: x.ticker,
        t: t === 'US500' && /ETF/.test(x.name) ? 'SPY' : t,
        q: 'USDC',
        cls: null,
        px,
        bid: num(q?.bid),
        ask: num(q?.ask),
        f1h: f?.last ? num(f.last.interval_rate) / every : null,
        every,
        oi: l != null && s != null ? l + s : null,
        long: l,
        short: s,
        vol: num(x.volume_24h),
        fee: 0,
        ten: betweenQuotes(x.quotes?.size_1k, x.quotes?.size_100k),
        at: Date.parse(x.quotes?.updated_at) || undefined,
        name: x.name,
      });
    }
    return out;
  },
  // names: what each number stands for. Its 24 hours are 24 and a half: the change is left out
  edgex({ meta, tick }) {
    const C = map(meta.data.contractList, 'contractId'),
      N = map(meta.data.coinList, 'coinId', (x) => x.coinName),
      out = [];
    for (const t of tick.data) {
      const c = C.get(t.contractId),
        px = num(t.markPrice) || num(t.oraclePrice);
      if (!c || !c.enableDisplay || !c.enableTrade || !px) continue;
      const every = (num(c.fundingRateIntervalMin) || 240) / 60;
      out.push({
        sym: c.contractName,
        t: N.get(c.baseCoinId) || c.contractName.replace(/USDC$/, ''),
        q: 'USDC',
        cls: c.isFx ? 'f' : c.isStock ? 's' : null,
        px,
        last: num(t.lastPrice),
        index: num(t.indexPrice),
        f1h: num(t.fundingRate) / every,
        every,
        oi: (num(t.openInterest) * px) / 2,
        vol: num(t.value),
        lev: num(c.displayMaxLeverage),
        id: c.contractId,
        fee: num(c.defaultTakerFeeRate),
      });
    }
    return out;
  },
  // inst: its instruments, ticks: Map instrument → its ticker (from its socket, all of them in one go). Rates are in percent, for the whole period
  grvt({ inst, ticks }) {
    const KIND = { CRYPTO: 'c', EQUITY: 's', INDEX: 's', COMMODITY: 'm', FX: 'f', FOREX: 'f' },
      out = [];
    for (const i of inst.result) {
      const t = ticks.get(i.instrument),
        px = num(t?.mark_price);
      if (i.kind !== 'PERPETUAL' || i.status !== 'ACTIVE' || !px) continue;
      const every = num(i.funding_interval_hours) || 8,
        open = num(t.open_price);
      out.push({
        sym: i.instrument,
        t: i.base,
        q: i.quote,
        cls: KIND[i.asset_class] ?? null,
        px,
        last: num(t.last_price),
        bid: num(t.best_bid_price),
        ask: num(t.best_ask_price),
        index: num(t.index_price),
        f1h: num(t.funding_rate) / 100 / every,
        every,
        oi: num(t.open_interest) * px,
        vol: num(t.buy_volume_24h_q) + num(t.sell_volume_24h_q),
        open: open || undefined,
        name: i.asset_class === 'CRYPTO' ? null : i.display_name,
      });
    }
    return out;
  },
  // Its volume counts the buyer and the seller, like its candles: halved too. Half of its markets have no order book: an order there is answered by market makers ("isRfq"). A share can still carry the hours it used to keep (NVDA_24_5)
  extended({ list }) {
    const out = [];
    for (const x of list.data) {
      const s = x.marketStats,
        px = num(s?.markPrice);
      if (x.type !== 'PERPETUAL' || x.status !== 'ACTIVE' || !px) continue;
      const last = num(s.lastPrice),
        ch = num(s.dailyPriceChangePercentage),
        sub = x.subCategory;
      if (x.uiName && x.uiName !== x.name) SHOWN.set(`extended:${x.name}`, x.uiName);
      out.push({
        sym: x.name,
        t: x.assetName.replace(/_24_\d$/, ''),
        q: 'USD',
        cls: x.category === 'Crypto' ? 'c' : sub === 'Commodity' ? 'm' : sub === 'FX' ? 'f' : 's',
        tag: sub === 'ETF/Index' ? 'etf' : sub === 'Pre-market' ? 'pre' : undefined,
        px,
        last,
        bid: num(s.bidPrice),
        ask: num(s.askPrice),
        index: num(s.indexPrice),
        f1h: num(s.fundingRate),
        every: 1,
        oi: num(s.openInterest) / 2,
        vol: num(s.dailyVolume) / 2,
        ch24: last > 0 && ch != null && num(s.dailyVolume) > 0 ? ch : null,
        lev: num(x.tradingConfig?.maxLeverage),
        rfq: x.isRfq || undefined,
        name: x.category === 'Crypto' ? null : x.description,
      });
    }
    return out;
  },
  // con: contracts, tick: tickers, fees: its rules, quotes: Map product → [bid, ask]. A weight of 0.98 at the start of a position is 50 times leverage
  nado({ con, tick, rules, quotes }) {
    const R = new Map(Object.values(rules?.data?.symbols || {}).map((x) => [x.product_id, x])),
      out = [];
    for (const x of Object.values(con)) {
      const px = num(x.mark_price),
        r = R.get(x.product_id),
        t = tick?.[x.ticker_id],
        q = quotes?.get(x.product_id),
        w = r ? 1 - Number(r.long_weight_initial_x18) / 1e18 : 0;
      if (x.product_type !== 'perpetual' || !px || (r && r.trading_status !== 'live')) continue;
      const every = (num(x.funding_interval_minutes) || 60) / 60;
      out.push({
        sym: x.ticker_id,
        t: x.base_currency.replace(/-PERP$/, ''),
        q: 'USDT',
        cls: null,
        px,
        last: num(x.last_price),
        bid: q?.[0] ?? null,
        ask: q?.[1] ?? null,
        index: num(x.index_price),
        f1h: num(x.funding_rate) / 24,
        every,
        oi: num(x.open_interest_usd) / 2,
        vol: num(x.quote_volume),
        ch24: t ? num(t.price_change_percent_24h) / 100 : null,
        lev: w > 0.001 ? Math.round(1 / w) : null,
        id: x.product_id,
        fee: r ? Number(r.taker_fee_rate_x18) / 1e18 : undefined,
      });
    }
    return out;
  },
  // Several pools can hold one coin (BTC against four pairs of tokens): they are added up into one row. Rates come for a year. vol: Map pool → dollars of the day,
  // day: the prices of 24 hours ago, tokens: how many decimals each price has. f1h: what longs pay shorts; borrow: what longs pay the pool on top
  gmx({ info, ticks, vol, day, tokens }) {
    const D = map(tokens?.tokens, 'address', (x) => x.decimals),
      P = map(ticks, 'tokenAddress'),
      O = map(day, 'tokenSymbol'),
      by = new Map(),
      out = [];
    for (const m of info.markets) {
      const t = P.get(m.indexToken),
        dec = D.get(m.indexToken);
      if (!m.isListed || !t || dec == null || /deprecated/i.test(m.name)) continue;
      const l = big(m.openInterestLong),
        s = big(m.openInterestShort),
        a = by.get(t.tokenSymbol) || {
          l: 0,
          s: 0,
          vol: 0,
          f: 0,
          b: 0,
          w: 0,
          pools: [],
          px: (Number(t.minPrice) + Number(t.maxPrice)) / 2 / 10 ** (30 - dec),
          lo: Number(t.minPrice) / 10 ** (30 - dec),
          hi: Number(t.maxPrice) / 10 ** (30 - dec),
        };
      by.set(t.tokenSymbol, a);
      a.l += l;
      a.s += s;
      a.vol += big(vol?.get(m.marketToken.toLowerCase()));
      a.f += poolRate(big(m.fundingRateLong), big(m.fundingRateShort)) * (l + s);
      a.b += big(m.borrowingRateLong) * (l + s);
      a.w += l + s;
      a.pools.push([m.marketToken, l + s]);
    }
    for (const [t, a] of by) {
      if (!(a.px > 0)) continue;
      const o = num(O.get(t)?.open);
      out.push({
        sym: t,
        t: t.replace(/\.v\d$/, ''),
        q: 'USD',
        cls: null,
        px: a.px,
        mid: a.px,
        bid: null,
        ask: null,
        f1h: a.w ? a.f / a.w / 8760 : null,
        borrow: a.w ? a.b / a.w / 8760 : null,
        every: 0,
        oi: a.l + a.s,
        long: a.l,
        short: a.s,
        vol: vol ? a.vol : null,
        open: o || undefined,
        id: a.pools.sort((x, y) => y[1] - x[1])[0][0],
      });
    }
    return out;
  },
};
