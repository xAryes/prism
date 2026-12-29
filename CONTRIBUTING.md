# Taking part

Issues and pull requests are welcome. The most useful thing to report is a figure that does not agree with the DEX. [There is a form for it](https://github.com/xAryes/prism/issues/new/choose), one for a DEX to add and one for a bug.

## Run it while you work

```bash
git clone https://github.com/xAryes/prism.git
cd prism
npm install          # for the checks only: Prism itself uses no package
npm run dev          # http://localhost:3800, starts again when a file of the server changes
```

After a change in `public/`, reload the page. The DEXs count the questions that come from one address, so run one server at a time. [How it is built](docs/how-it-works.md) says what each file does.

## Before you send it

```bash
npm test             # about ten seconds, no network
npm run check        # the formatting; npm run format puts it right
```

If a page changed, open it in a browser at 1440 and at 390 pixels wide, dark and light, and put a picture in the pull request. With Prism running, `node tools/qa/check.mjs 3800 1280,1440,1920` opens every page and names those with an error or a sideways scroll.

One change for each pull request. For a new page or a new look, open an issue first with a drawing or a picture.

## Add a DEX

It has to be decentralised, and to publish its prices, funding and open interest without a key. Open an issue first with the address of its API. `npm test` names each place below that you forgot.

**For every DEX**

| Where | What |
|---|---|
| `VENUES` in `public/format.js` | Its name, its logo, its colour on black and on white (taken from the logo), and `dex` or `solana` |
| `public/venues/` | The logo: square, under 60 KB |
| `SITE` in `server/referrals.mjs` | The address of a market on its site, and what its referral programme pays, if it has one |
| `referrals.json` | An empty code |
| `NAMES` in `server/dexhist.mjs` | Its name at DefiLlama, for the year of open interest |
| `RATE` in `server/util.mjs` | How many questions a second its API takes |
| `docs/data.md` | Where its figures come from, and what it does its own way |

**Outside Solana**, in `server/exchanges/`

| Where | What |
|---|---|
| `EXCHANGES` in `index.mjs` | How to read its list, how often, and what it covers. Its taker fee goes in `FEE` when the list does not give it |
| `parse` in `lists.mjs` | Its list, written like the others: dollars, each contract once, funding for one hour |
| `rest` in `rest.mjs` | Candles, one book, the last trades |
| `FEEDS` in `feeds.mjs` | The live order book |
| `HELLO` in `tape.mjs` | Every trade, all the time |
| `FUND` in `history.mjs` | The funding of the past |
| `LEADS` in `server/store.mjs` and `public/coins.js` | Its place in the list from which the price of an asset is taken |

**On Solana**, one file: `server/venues/<name>.mjs`. It exports `meta` and `start(status)`, then `candles`, `book` and `trades` if the DEX gives them. `bulk.mjs` reads an order book in 200 lines, `jupiter.mjs` a pool in 90. Add it to `READERS` in `server/index.mjs`, and its taker fee to `public/fees.js`.

Then compare three markets with the DEX's own page: price, funding, open interest, volume. Put the comparison in the pull request.

## What every figure respects

- Nothing is guessed. A missing figure prints `--`, and an estimate says "est.".
- A contract is counted once. Some DEXs publish the buyers and the sellers added up: halve it, and write it in `docs/data.md`.
- Funding is for one hour. A price is the middle of the order book, never the last trade.
- Two figures are compared when they are of the same moment and of the same DEXs.
- "Low", "usual" and "high" come from `public/insight.js`, on every page.

## What the code respects

- No package when it runs, and no build step. What is in `public/` is what the browser gets.
- Public feeds only. A question to a DEX goes through `getJSON` (`hl` for Hyperliquid), which keeps to what it allows.
- No trading, no account, no centralised exchange.
- The top bar is full: a new page goes under More. A chart page shows four charts at most.

What you send is published under the [MIT licence](LICENSE), like the rest.
