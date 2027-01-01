# Where the figures come from and what they mean

A missing figure prints `--`. Nothing is guessed. What is estimated says "est.".

- [What each figure means](#what-each-figure-means)
- [The fifteen DEXs](#the-fifteen-dexs)
- [Around them](#around-them)
- [What each DEX does its own way](#what-each-dex-does-its-own-way)
- [Left out](#left-out)

## What each figure means

**Open interest.** The dollars of contracts open, each contract once, on every DEX. On an order book a contract has a buyer and a seller. Hyperliquid, edgeX, Extended, Nado, Pacifica and Bulk
publish the two added up, so theirs is halved. Against a pool or a market maker (GMX, GM Trade, Jupiter, Variational) each position is a contract of its own: longs and shorts both count. The
totals were compared with DefiLlama's on 27 December 2026.

**Change in open interest.** Counted in contracts: the move of the price is taken out.

**Funding.** For one hour, whatever the interval of the DEX. For an asset, each DEX weighs what it holds. For the whole market, what the middle dollar pays: half of the open
interest pays more, half pays less. An average would follow one small asset that pays a hundred times what the others do. A group of the Map shows the average of its assets, each weighing what is
open on it, as for the other figures there. Jupiter's rate is a borrow fee, always paid, and is never mixed in.

**The small mark beside a rate.** Where it stands in its last three weeks. Orange: longs pay more than usual. Blue: shorts do. White: far from usual, but because the side that pays has almost stopped.

**Gaps between DEXs.** Long where the rate is lowest, short where it is highest. The fees are those of the four trades, each at the fee of that very market: Hyperliquid asks its whole fee on gold and a
tenth of it on silver. Variational gives its rate of now and none of the days before, so such a pair has no past.

**Price.** The middle of the best bid and the best ask when they are within 0.6% of each other, else the mark price. Never the last trade: on a quiet market it can be hours old. Two prices are
compared only when they are of the same moment.

**The price of an asset.** The one of the first DEX of a fixed list, Hyperliquid first, that holds at least a tenth of what the asset's largest market holds.

**All DEXs on the chart.** Prism takes the busiest order books with their own candles, one per DEX, up to six. It stops at 95% of their 24h volume once it has three. The count is price contributors to that candle out of all listed DEXs. Volume adds their reported dollars, including trades away from the common price. A missing candle, a repeated copy or a candle without volume contributes nothing.

Each open, high, low and close is a mean per coin weighted by that candle’s dollars. Prism checks opens and then closes against their median, allowing 1%. When two disagree, it takes prices within 1% of the previous close. If neither is close, it takes the busier book. One contributor keeps its whole candle. A flat price still counts when the dollars traded change.

Prism checks highs and lows separately. It allows 1% from the median or half the median trading range as a fraction of the open, whichever is larger. With an even count it uses the shorter of the two middle wicks and the smaller middle range. A second DEX within 1% also confirms a wick. Live prices use book midpoints and the candle’s weights, updated by trades. A midpoint unchanged for two minutes drops out.

**Open interest** uses the same markets throughout. Prism sums the sources present in the latest recorded hour, including the Solana total when available, independently of the candle limit. Hours missing any of those sources stay empty.

**24 hours.** Exactly 24 hours, and the same DEXs on both sides. Where a DEX counts its day another way, the change is worked out here from candles or from the prices written down.

**Usual, high, low.** A volume or a move is said as a multiple of the middle day of the asset's last month: from twice it is high, from four times very high, at half it is low, at a fifth very low. A
funding rate stands against its own last three weeks: high is above 85% of them, very high above 97%, and the same from below.

**New longs, new shorts, shorts closing, longs closing.** The price and the contracts open over the last 24 hours, together. Both up: new longs. Price down and contracts up: new shorts. Price up and
contracts down: shorts closing. Both down: longs closing. When the price hardly moved nobody can say which side is pushing, and Prism says so.

**Cost of a trade.** The taker fee of the first tier twice, what $10K loses in the order book both ways, and the funding of now for the time it is held. The book is measured again every ten
minutes or so. Variational has no book: its own quotes for $1K and $100K are read, and the cost lies between the two. "From" or "≥" marks a pool that does not publish its price impact.

**Large accounts.** On Hyperliquid, Prism reads positions of $100K or more every quarter of an hour while somebody looks, every hour otherwise. It reads followed accounts about every minute and reports changes of $100K or more, or $500K for the others. Hyperliquid supplies liquidation prices, lifetime profit and funding. "Not bought or sold since" is said only when its last trade leaves exactly what it holds now.

**Other whales.** Prism asks [GMX Envio](https://docs.gmx.io/docs/api/subsquid/) for up to 500 open Arbitrum positions of $100K or more, largest first, with size and unrealized profit. [Token decimals](https://docs.gmx.io/docs/api/rest-api/oracle-prices/) set the entry price scale. No liquidation price is supplied. [Lighter](https://github.com/elliottech/lighter-python/blob/main/docs/AccountApi.md) gives positions and [liquidation prices](https://github.com/elliottech/lighter-python/blob/main/docs/AccountPosition.md) by account index. Prism samples large takers on the Tape, so quiet accounts can be missed. Prism lists an address with $500K or more in these positions on a single DEX. Only matching full EVM addresses are grouped. By asset and liquidation totals stay on Hyperliquid.

**Other sources checked.** [Phoenix](https://docs.phoenix.trade/api/trader/list-user-positions), [Pacifica](https://docs.pacifica.fi/api-documentation/api/rest-api/account/get-positions) and [Nado](https://docs.nado.xyz/developer-resources/api/gateway/queries/subaccount-info) take a known wallet or subaccount. [Jupiter](https://developers.jup.ag/docs/perps/position-account) describes on-chain position accounts. We found no position list in [GM Trade’s public schema](https://gmx-solana-sqd.squids.live/gmx-solana-base:prod/api/graphql). The user position routes on [Extended](https://api.docs.extended.exchange/) and [Aster](https://github.com/asterdex/aster-skills-hub/blob/main/skills/aster-api-account-v3/SKILL.md) require authentication.

**Your wallets.** The same reading, for addresses you paste. They and their names stay in your browser; only the address goes to your own Prism server, which asks Hyperliquid. Profit in all is the one of perps (`perpAllTime`), spot coins left out. The distance to a liquidation is measured from Hyperliquid's mark price, the one it liquidates on, for these wallets, the large accounts and the alerts; the mark comes every 15 seconds. "Daily moves" is that distance over the usual daily change of the asset. On cross margin the liquidation price moves with the rest of the account, so it is an estimate between two readings. An account not read for five minutes is told as it was then. Funding a day is today's rate on the size held, what the DEX keeps of it included. Another DEX is named only when the gap is $1 a day or more and 1% a year or more, and its open interest is $1M or more and ten times the position.

**Their names.** Some accounts belong to market makers and funds that others have named in public: `public/funds.js` lists them with where each name comes from. A name is what a directory or an analyst says of an address. Except for Auros, which named its own account, no firm has confirmed it. People are never named. Found one that is wrong? Change that file and say where you read it.

**Their orders.** The open orders of the two hundred accounts with the most open, and of those somebody follows, asked again every ten minutes or so. Limit orders only, $100K or more at one price; what one account has left within 2% is added up. An account that renews its prices on both sides every few minutes is a market maker and is left out. An order is told once it has waited five minutes, and no more once the price has gone past it. It can be taken back at any time.

**The best of the month.** From Hyperliquid's own leaderboard, once a day: profit over 30 days. Left out: the accounts that did not trade, and those that made less than 20 cents on each $100 traded, which are market makers.

**Who is behind an order.** Hyperliquid names the account of each trade. For an order of $200K or more, Prism asks what that account holds right after, and takes the order away to know what it held before. Lighter says it with the trade. The other DEXs do not say.

**Liquidations on the chart.** The large accounts stand at their real liquidation price. The rest is a model: what traded at each price, and the leverages the DEXs allow. The two are drawn together,
so the marks say "est.".

**The Map.** The area of a tile is the asset's part of the open interest, or of what the page is set to. Small assets can be drawn larger: then only the order of sizes is right, and the page says so.

**Orders on the Tape.** One order often fills in many trades at the same instant: they are added up before its size is looked at. Hyperliquid and Lighter say whose trade it is, so two accounts at the same
instant are two orders there. On the other DEXs they count as one.

**Liquidations that happened.** Told by Aster, Lighter, Extended, GMX, Pacifica, Bullet and Bulk. The total is a floor, because Hyperliquid, the largest, does not say which of its trades are forced.

**A stock perp against its share.** While the share trades, both prices are of the minute the share last traded. Once its market is shut, the perp of now stands against the last price, with its hour.

**A weekend call.** Where the perp stands at 20:00 in New York the evening before the open, against its price at the last close: from that hour shares trade again overnight, and the perp has them to
follow. It is right when the share then opens on the same side. An open less than 0.1% away from the last close counts for nothing. Read half an hour before the bell the score would be higher, but by then it calls nothing.

**“50% to touch”, on Predictions.** The two prices that each have one chance in two of being touched by the date, read between the levels people bet on.

## The fifteen DEXs

All public, all without a key, read from each DEX's own addresses.

| DEX | Kind | Read from | Besides price, funding and open interest |
|---|---|---|---|
| Hyperliquid, its stock markets included | Order book, own chain | `api.hyperliquid.xyz`, `stats-data.hyperliquid.xyz` | book, trades, candles, every account's positions |
| Aster | Order book, BNB Chain and others | `fapi.asterdex.com`, `fstream.asterdex.com` | book, trades, candles with the taker side, liquidations |
| Lighter | Order book, Ethereum zk rollup | `mainnet.zklighter.elliot.ai` | book, trades, candles, liquidations |
| edgeX | Order book, own chain | `edgex-prod-v2.edgex.exchange` | book, trades, candles with the taker side |
| Variational | Its own market maker, Arbitrum | `omni-client-api.prod.ap-northeast-1.variational.io` | its quotes for $1K and $100K; no book, trades or candles |
| GRVT | Order book, zkSync rollup | `market-data.grvt.io` | book, trades, candles |
| Extended | Order book, Starknet | `api.starknet.extended.exchange` | book, trades, candles, liquidations |
| Nado | Order book, Ink | `gateway.prod.nado.xyz`, `archive.prod.nado.xyz` | book, trades, candles |
| GMX | Pools at the oracle price, Arbitrum | `arbitrum-api.gmxinfra.io`, `gmx.squids.live` | trades, candles, liquidations |
| Phoenix | Order book, Solana | `perp-api.phoenix.trade` | book, trades, candles |
| GM Trade | Pools, Solana | its accounts on-chain, `gmx-solana-sqd.squids.live`, `price-candle-mainnet.gmtrade.xyz` | candles; no funding feed |
| Jupiter | Pool, Solana | `perps-api.jup.ag`, its accounts on-chain | volume; a borrow fee in place of funding |
| Pacifica | Order book, Solana | `api.pacifica.fi`, `ws.pacifica.fi` | book, trades, candles, liquidations |
| Bulk | Order book, Solana | `mainnet-api1.bulk.trade`, `mainnet-ws1.bulk.trade` | book, trades, candles, liquidations |
| Bullet | Order book, Solana | `tradingapi.bullet.xyz` | book, trades, liquidations; candles built from its trades |

## Around them

| What | From |
|---|---|
| Spot | Hyperliquid's own market; the tokens of Solana's DEXs (`lite-api.jup.ag`), shares sold as tokens included |
| Shares and indices | Nasdaq, Yahoo Finance |
| Hours of Wall Street and the CME | Phoenix's public calendars, then the rules of each exchange |
| What is coming up | ForexFactory, Nasdaq |
| Names, market values, coin logos | CoinGecko, Phoenix's market list |
| A year of open interest for each DEX | DefiLlama |
| Odds | Polymarket. Each coloured end of a price band is an estimate of a level with a 50% chance of being touched by the date shown. Grey shows the most likely closing range. All bands use the same percentage scale from the current price |
| Fear and greed | Alternative.me |
| News | Google News, GDELT |
| Solana | A public RPC (`SOLANA_RPC` for yours), Jito |

Each of them has its own terms. If you open a Prism to the public, read those of the share prices first ([hosting](hosting.md)).

## What each DEX does its own way

- **Hyperliquid.** Its stock markets are lists run by others on its chain (`xyz`, `io`, `para`), with fees of their own. Its list of middle prices is renewed every ten seconds or so. One address may
  ask for 1,200 points a minute, all programs together.
- **Aster.** Its public API gives a margin of 5% for every contract, so the real highest leverage is read from the table behind its own page. On its quiet markets, the day's change goes from one last trade to
  another, hours apart. Its stocks and commodities cost 0.0125% a trade, its crypto 0.04%, and seventeen small coins 0.1%.
- **Lighter.** Its day starts at some hour of the day before. Its REST allows few questions a minute, so books are heard one after the other on a connection.
- **Variational.** Gives no change over 24 hours and no highest leverage.
- **Extended.** Half of its markets have no order book: market makers answer each order.
- **Nado.** Has minutes without a candle. They are filled with the last price. Each trade comes twice, once for its buyer and once for its seller.
- **GMX.** Several pools can hold one coin: they are added up. Rates come for a year. Funding is the rate of the side that pays: the other side shares it, and one dollar of longs in front of $3,854 of shorts once read as 9% an hour. Its borrow fee is read apart. Eight of its stocks and commodities cost less from a quarter of an hour after their own market opens until it closes: the fee shown follows those hours. Like GM Trade, it has two rates, one for a trade that brings longs and shorts closer and a higher one for a trade that pushes them apart. Prism shows the higher one.
- **Phoenix.** A thin book prints its trades at the bid, then at the ask, and its candles jump from one to the other. When a tenth of the last 240 hours of a market does that, its chart is drawn from the
  mark price and says so.
- **Bullet.** Publishes the rate for eight hours and pays an eighth of it each hour. It has no candles: charts are built from its trades.
- **Pacifica.** Allows 1,000 credits a minute and a call for candles costs about 120, so there is one cache for all of them. Its volume counts both sides of a trade and is halved.
- **Bulk.** Goes on publishing markets it has closed, with a last trade months old. They are left out.
- **Nasdaq.** Without the minute in the address, a stored copy comes back, 35 minutes old one night, marked "real time". The hour of the last trade is the only thing to trust.

Fees were read on each DEX's own pages between 24 and 28 December 2026 (`public/fees.js`, `server/exchanges/index.mjs`). They change. If one is wrong, open an issue with the page that says so.

## Left out

Centralised exchanges: Prism is about DEXs. Among the DEXs, Percolator (devnet only), Flash Trade (no open interest since September 2026) and Adrena (no public feed).
