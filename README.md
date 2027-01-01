# Prism

Prism is a free terminal for perpetual futures. It reads fifteen decentralised exchanges live and puts each asset on one line. See the price, who pays funding and how much is open. It runs on your machine, needs no account or key and cannot trade.

![The Markets page: what is going on, five figures, then a line for each asset](docs/pictures/markets.webp)

## Run it

With [Node](https://nodejs.org) 22 or newer and [Git](https://git-scm.com), run

```bash
npx github:xAryes/prism
```

Prism opens http://localhost:3800 or the next free port. Add `--no-open` to leave the browser closed. Ctrl+C stops it.

**Try the demo** with `npx github:xAryes/prism --demo`. The download needs a connection. The demo itself works offline. It replays recorded prices and shows the date above every page.

To read the code or work offline, get a copy once.

```bash
git clone https://github.com/xAryes/prism.git
cd prism
npm run demo
```

Open http://localhost:3860 or the address in the terminal. Try the 1h chart for BTC, ETH, SOL, HYPE or NVDA. Open either of the first two whales to see its positions. The prices and sizes are real, of the day of the recording. The wallet addresses are made up.

For live markets run `npm start` in the same folder. There's no install or build step. Prices appear as each DEX answers. On the first start, market history fills in over about an hour, largest markets first. Prism records open interest itself, so it can tell who opens and closes positions after four hours.

If the port is taken, choose another with `npm start -- --port 3900`. On Windows too, quote paths with spaces, as in `npm start -- --data "My Prism data"`.

With Docker, on a server or at an address of your own: [docs/hosting.md](docs/hosting.md).

## The pages

The fifteen DEXs are Hyperliquid, Aster, Lighter, edgeX, Variational, GRVT, Extended, Nado and GMX, and on Solana Phoenix, GM Trade, Jupiter, Pacifica, Bulk and Bullet.

<table>
<tr>
<td width="50%"><b>Chart</b><br><img alt="One asset: its chart, where it trades, what the large accounts hold and what a move would liquidate" src="docs/pictures/chart.webp"></td>
<td><b>Whales</b><br><img alt="The largest accounts of Hyperliquid, and one of them opened: its profit since its first day and what it holds" src="docs/pictures/whales.webp"></td>
</tr>
<tr>
<td><b>Funding</b><br><img alt="Who pays whom, asset by asset, then hour by hour" src="docs/pictures/funding.webp"></td>
<td><b>The large chart</b><br><img alt="Where whales wait to buy and sell, the order book, the trades and the estimated liquidations" src="docs/pictures/fullchart.webp"></td>
</tr>
<tr>
<td><b>Tape</b><br><img alt="The large orders of the last hour, minute by minute, and the wallet behind each" src="docs/pictures/tape.webp"></td>
<td><b>Stocks</b><br><img alt="The perps against the shares: where Wall Street should open" src="docs/pictures/stocks.webp"></td>
</tr>
</table>

| Key | Page | What it tells |
|---|---|---|
| `1` | Markets | What kind of day it is, then every asset, perps or spot: volume and funding against their usual, what the large accounts hold, where it trades |
| `2` | Chart | One asset across DEXs, with volume-weighted candles, recorded open interest under **Indicators**, funding and large accounts. Choose a DEX in **Where it trades** to chart it alone. **Full chart** makes it large: one to four charts in 11 timeframes, indicators and drawings, the order book, the trades |
| `3` | Whales | Filter large positions by Hyperliquid, GMX or Lighter. Open a wallet to see its positions, profit and any published liquidation prices. On Hyperliquid, follow a wallet, see its history, the best traders and waiting orders. **By asset** shows what a fall or rise would liquidate on Hyperliquid |
| `4` | Funding | Which side pays on each asset and how much a day, then the same hour by hour |
| `5` | Stocks | The perps against the shares: where Wall Street should open, how often that was right, the next reports |
| `6` | When | The hours and the days at which an asset moves, and what is coming up |
| `7` | Map | Every asset as a tile, by size |
| `8` | Tape | Every order of $10K or more, minute by minute, and the wallet behind it where the DEX says it |
| `9` | Compare | What the same position costs on each DEX, with the order books as they are now |
| `0` | DEXs | Who holds the open interest, over a year, and what each DEX charges |
| `S` | Signals | The assets far from their own normal, and what happened the last times |
| `P` | Predictions | Compare the prices bettors expect each asset to touch. Open an asset or a question for the odds, then an answer for its past week |
| `Y` | Your wallets | Your own positions on Hyperliquid, from a public address: profit, distance to liquidation, funding a day here and on the other DEXs, waiting orders, alerts in one click. Your entry and your liquidation show on the charts. The names stay in your browser. The address goes to your own Prism, which asks Hyperliquid |

A click on an asset anywhere opens that same page, `/coin/SOL`. `/` finds an asset, a page, a word or a wallet, and answers "sol funding" or "long sol 10k". `?` is Help. **Settings**, in the ☰ menu, saves your stars, alerts and charts to a file. It works on a phone too.

![Markets, SOL and When on a phone](docs/pictures/phones.webp)

## What the figures mean

- **Open interest** counts each contract once. Six of the DEXs publish the buyers and the sellers added up, so theirs is halved.
- **Funding** is for one hour, whatever the interval of the DEX.
- **A price** is the middle of the order book, never the last trade. Two prices are compared only when they are of the same moment.
- **Low, usual and high** set a figure against the same one over the last month of that asset, three weeks for funding.
- **A missing figure** prints `--`. Nothing is guessed, and an estimate says "est.".

Where each one comes from, DEX by DEX: [docs/data.md](docs/data.md).

## Alerts

The bell, or a right click on a chart: a price, a move, a funding rate, open interest or a liquidation. The star of a whale: it rings when that account opens, adds, cuts or closes $100K or more. It rings in the page and on your desktop. Connect Telegram and it reaches you there with the page closed: make a bot with [BotFather](https://t.me/BotFather), then paste its token under the bell.

## Links to the DEXs

The Trade button opens the market on the DEX you pick. No referral code comes with Prism. If you put yours in, under Menu then Your links, it says beside its links that it may earn a share of the fees.

## Take part

A figure that looks wrong, a DEX that is missing, a page that breaks on your screen: [open an issue](https://github.com/xAryes/prism/issues/new/choose). To write some code, start with [CONTRIBUTING.md](CONTRIBUTING.md) and [how it is built](docs/how-it-works.md).

Made by [@onraxyz](https://x.com/onraxyz), under the [MIT licence](LICENSE). What was made by others is in [NOTICE.md](NOTICE.md). Prism belongs to none of the DEXs it shows. Its figures can be late or wrong, and nothing here is financial advice.
