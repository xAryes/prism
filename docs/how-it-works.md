# How Prism is built

One Node process, and a page in plain JavaScript. There is no build step and no package to install: the chart library and the two fonts are in `public/`. The files
of this repository are the ones that run.

```
fifteen DEXs  →  server/  →  one live stream  →  public/, in as many tabs as you like
                    ↓
              the data folder: what a DEX no longer says once it has passed
```

The server listens to the DEXs, works out the figures and sends each page what changed. The page draws. Every page and every alert reads the same figures, worked out in
one place.

- [The server](#the-server)
- [The live stream and the routes](#the-live-stream-and-the-routes)
- [The page](#the-page)
- [How a page is laid out](#how-a-page-is-laid-out)
- [Things that look odd and are there for a reason](#things-that-look-odd-and-are-there-for-a-reason)
- [What it writes down](#what-it-writes-down)
- [Checks](#checks)

## The server

**Reading the DEXs**

| File | Does |
|---|---|
| `venues/*.mjs` | One reader for each DEX on Solana: lists, streams, books, trades, candles |
| `exchanges/index.mjs` | The nine DEXs outside Solana. Reads their public lists on a schedule, often while somebody looks and seldom when nobody does. Matches each contract to its asset. An asset that is not on Solana gets a line above $1M of open interest or $2.5M of volume, these DEXs together, and loses it under half of both |
| `exchanges/lists.mjs` | Every list written the same way: per coin, per hour, each contract once |
| `exchanges/assets.mjs` | Which asset a contract is about: 1000PEPE, kBONK and PEPE, xyz:NVDA and NVDA, two assets with one ticker. The price settles it: more than 8% away is another thing |
| `exchanges/feeds.mjs`, `livebook.mjs` | The live order book of the markets on screen, closed when nobody needs it: a snapshot and its changes |
| `exchanges/tape.mjs` | Every trade of these DEXs, heard all the time. An order that fills in twenty trades counts once |
| `exchanges/rest.mjs`, `history.mjs` | Candles, books and trades asked once; the funding and the taker volume of the past |
| `exchanges/hl.mjs`, `quotes.mjs` | Every question to Hyperliquid goes through one counter, because it allows 1,200 points a minute for one address. Its best quotes, for all of its markets through one socket |
| `venues/looks.mjs` | Which whole books to ask of a DEX that sends nothing lighter: those on screen, and a look at each of the others twice a minute |
| `ws.mjs` | A WebSocket with a watchdog: a feed that opens and then says nothing is dropped and opened again |
| `util.mjs` | `getJSON`: one queue for each host, posted questions included, priorities, budgets, short caches. A host that answers 429 is left alone for as long as it says, then asked less often for a while |
| `mirror.mjs` | A second Prism that takes the Solana side from one already running, for tests |

**Working the figures out**

| File | Does |
|---|---|
| `store.mjs` | The state of every market: prices, books, flow by the minute, trades, liquidations |
| `combined.mjs` | One asset over every DEX: totals, averages, how each figure stands against what is usual |
| `usual.mjs` | What is usual for an asset, from the hours of its last month, and what price and open interest say together |
| `record.mjs`, `analytics.mjs` | What a DEX no longer says once it has passed, written down as it happens |
| `costs.mjs` | What $10K pays to the book of each market when it is bought and sold once |
| `whales.mjs` | The accounts of Hyperliquid with $500K open or more, and what those somebody follows have done |
| `whales-dex.mjs` | GMX positions and a sample of Lighter accounts from the Tape. The page joins matching addresses in `whaledex.js` |
| `whaleorders.mjs` | Where they wait to buy and to sell: their open orders, added up by price, market makers left out |
| `wallet.mjs` | One account, opened: its profit since its first day, its positions, their funding, its last trade, its orders |
| `who.mjs` | Who is behind a large order of the Tape, and what it did to what they hold |
| `liqmap.mjs`, `bookcandles.mjs` | The estimated liquidations drawn on the chart, and the volume at each price they start from |
| `past.mjs`, `dexhist.mjs` | What a price did the last times a signal was there; a year of open interest for each DEX |

**Around the market**

| File | Does |
|---|---|
| `spot.mjs`, `spotdex.mjs` | The spot side: Hyperliquid's own market, and the tokens of Solana that are the same thing as a perp shown here |
| `stocks.mjs`, `homes.mjs`, `sessions.mjs`, `holidays.mjs`, `stockstudies.mjs`, `since.mjs` | The share behind each stock perp, the hours of its market, its earnings and its weekends |
| `macro.mjs`, `news.mjs`, `polymarket.mjs`, `network.mjs`, `refs.mjs` | The economic calendar, the news, the odds, the state of Solana, names and market values |
| `taxonomy.mjs`, `about.mjs` | Names, families and logos of the assets, and a sentence or two on each |

**Talking to people**

| File | Does |
|---|---|
| `index.mjs` | HTTP, the live stream, every route |
| `guard.mjs` | Who is asking: the owner on this machine, a visitor behind a proxy, another site. And how much each visitor may ask |
| `config.mjs` | Every setting, read from the environment |
| `node.mjs` | Stops with a sentence when Node is older than 22 |
| `pagesocket.mjs` | The live stream as a WebSocket. A browser keeps six connections to a plain HTTP host for all its tabs, so six tabs of Prism used to block each other |
| `telegram.mjs`, `alertpic.mjs` | The alerts in a Telegram chat, and their picture. With a bot of its own, or through the Prism that runs one (`PRISM_TELEGRAM_HOME`) |
| `referrals.mjs` | Every link to a DEX, `/go/<dex>` |
| `linkpreview.mjs` | What X, Telegram or Discord show for a pasted link |
| `chat.mjs` | The chat, off unless `PRISM_CHAT=1` |

## The live stream and the routes

`/api/stream` starts with everything known now. Then it sends only the fields that changed: the rows four times a second at most, the books of the market you look at ten times a second, the
others of the same asset twice a second. It goes as Server-Sent Events over HTTPS and as a WebSocket over plain HTTP.

The other routes are ordinary GET requests that answer in JSON. The most useful ones:

| Route | Gives |
|---|---|
| `/api/state` | The whole market against its usual |
| `/api/coins`, `/api/venues` | Every asset; every DEX |
| `/api/candles?venue=&sym=&tf=` | Candles, in 11 timeframes |
| `/api/book`, `/api/trades` | One market |
| `/api/whales` | Hyperliquid lists and totals, plus open positions in `venues.gmx` and `venues.lighter` when available |
| `/api/whales?f=0x…,0x…` | The large accounts somebody follows, forty at most: what they hold, and what they did in a week |
| `/api/wallet?a=` | Any account of Hyperliquid, with every position. What is held costs 4 points of the 1,200 a minute and is asked each time; its orders (40), its profit (20) and, with `&fills=1`, its last trades (120) are kept 3, 10 and 30 minutes, less when what it holds changed. All the accounts together take 520 points a minute at most, about eight new ones, then 429. `orders` holds up to 40 that wait, stops included, and is null when they could not be read. The address is never written to the log |
| `/api/waits?base=` | The orders of the large accounts that wait on one asset |
| `/api/whales?base=`, `/api/past?base=`, `/api/when?base=` | The large accounts, the last signals, the hours at which it moves |
| `/api/health` | Up since when, and the state of each DEX |

They were made for the page and can change from one version to the next.

## The page

| File | Does |
|---|---|
| `index.html`, `style.css`, `display.css`, `pages.css` | The markup of every page; the first styles, the look and the type, then one block for each page |
| `app.js` | Pages, tables, share images, the chart grid, navigation, keys |
| `insight.js` | What a figure means. "Low", "usual" and "high" are said through here on every page |
| `coins.js` | An asset and all its markets: the figures every page shows for it |
| `chart.js`, `indicators.js` | The chart: candles, indicators, layers, drawings |
| `coinbook.js`, `depth.js`, `deep.js` | The merged order book, the cost of a trade on each DEX and split between them |
| `funding.js` with `payers.js`, `positions.js` (the Whales page, with `whalelist.js`, its lists, and `wallet.js`, one account), `mywallets.js` (Your wallets, with `mine.js`, the list and the names, `holding.js`, its figures, and `mylines.js`, its lines on the charts), `stocks.js`, `when.js`, `map.js`, `tape.js`, `compare.js`, `dexs.js`, `signals.js` (with `signalpage.js`, its list, and `signalmark.js`, the small picture of each line), `headlines.js` (the news on the price), `predict.js` (with `oddspic.js`, the light of the odds), `assetpage.js`, `spot.js` | One page each |
| `light.js`, `glow.js` | What every picture made of light shares: square cells, five shades of a colour, an ordered dither between two shades |
| `start.js`, `startwall.js` | The start screen: Bitcoin's last day through ribbed glass, one rib for each DEX, lit when its feed answers |
| `alerts.js`, `alertwords.js`, `telegram.js` | Alerts. `alertwords.js` is read by the page and by the server, so both say the same |
| `firstvisit.js`, `help.js`, `help.css` | The four things to try on a first visit, and Help |
| `search.js`, `command.js` | What `/` finds beside the markets, typing mistakes forgiven; a line that asks for something, such as "sol funding" |
| `words.js`, `tips.js` | What funding, open interest and the like mean, in one list, and the card that says it |
| `settings.js`, `settingsfile.js`, `layouts.js` | The settings as one file, a fresh start, charts kept under a name |
| `rows.js`, `newer.js` | The keyboard in the tables; the line that says the server has a newer version (`server/version.mjs`) |
| `format.js`, `icons.js`, `logos.js` | Numbers, icons, marks. The list of the DEXs and their colours is at the top of `format.js` |

Settings, alerts and chart layouts stay in the browser (`localStorage`). There is no account. **Settings** in the ☰ menu saves them to a file and reads one back:
a new key, or a new choice kept with `keepUI`, goes in the file only once it is listed, with its check, in `settingsfile.js`. A file changes what it holds and nothing else.

## How a page is laid out

The same on all of them: one sentence that says what is going on, five figures set against what is usual, one picture made with `light.js`, then the table behind it. Above 1100 px the
page is exactly as tall as the window and the tables scroll in their own box.

Words are in Instrument Sans, figures in Geist Mono, except the large ones and those inside a sentence. A DEX has the colour of its logo, everywhere.

## Things that look odd and are there for a reason

- Whatever is compared with the past holds the same DEXs on both sides. A DEX that has not answered since the server started is taken out of both; when what it held is unknown, nothing is compared.
- An answer can come back after you moved to another market. Each one is checked against a counter (`reqId`, `ovId`, `p.n`, `COIN.n`) before it is drawn.
- The Markets table draws 50 rows, then the rest while you scroll, and only touches rows whose text changed. It went from 23% to 10% of a processor core.
- An open row is laid out by its real width (`data-w`). CSS container queries made Chrome recompute the layout without end once a chart was inside.
- Node's `fetch` keeps one HTTP/2 connection for each site. When it dies without a word, every later request to that site runs out of time, for hours. `util.mjs` stays on HTTP/1.1.
- Phoenix and Bulk send the whole book of a market at every change. All of them together were four fifths of everything the server took in. A book is followed while a page shows it or a Telegram alert waits for its price; the others are looked at twice a minute while a page is open. Bulk's prices, five a second for each market, are left too when nobody looks: its list says the same twice a minute.
- The lowest and the highest funding of an asset come from markets that hold 0.1% of its open interest or more. Smaller ones have a rate that jumps every minute.
- Saved settings are read with `stored(key, default)`, never with `JSON.parse`: one broken value would stop the page.
- A Prism that uses another's bot takes that answer field by field, and a silence is an error, never "no chat": a page trusts its own server, and would drop its link on a wrong word.

## What it writes down

A DEX says what is open now, seldom what was open yesterday. The data folder holds what Prism saw go by:

- `dex-record.json`, `whales.json`, `analytics.json`: open interest and taker volume by the hour, the large accounts, funding. Most of it cannot be asked for again. Copy them if you move to another machine.
- `links.json`, `telegram.json`: your codes, your bot and its chats. Copy them too, and keep them private.
- The rest (`dex-hours.json`, `costs.json`, `studies.json`, `logos/`…) rebuilds itself.

## Checks

`npm run demo` serves `public/` with recorded market data on port 3860. `demo/server.mjs` replays the stream without starting the readers or opening the data folder. [Taking part](../CONTRIBUTING.md) explains how to record it again.

```bash
npm install                                  # prettier and playwright-core, for the checks only
npm test                                     # no network needed, about ten seconds
npm run check                                # the formatting
npm run demo                                 # then, in another terminal:
node tools/qa/check.mjs 3860 1280,1440,1920  # every page at each width, in a real Chrome
```

`tools/qa/README.md` lists the others: tables that overflow, menus out of sight on a phone, share images, Telegram against a pretend one, a machine that sleeps, a DEX that stops answering.
