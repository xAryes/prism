# Prism

![Prism. The best perp DEXs, one screen.](docs/pictures/start.webp)

Prism reads fifteen perp DEXs live and adds them up. Each asset gets one line, whether it is a coin, a stock, an index, a commodity or a currency. You see what is open, which side pays the other, what trades, where the large accounts get liquidated, and whether each figure is low, usual or high for that asset.

It runs on your machine, from public feeds. It is free. There is no account, no key and nothing to sign: Prism shows the markets and cannot trade.

The fifteen: Hyperliquid, Aster, Lighter, edgeX, Variational, GRVT, Extended, Nado and GMX, and on Solana Phoenix, GM Trade, Jupiter, Pacifica, Bulk and Bullet.

![The Markets page: what is going on, five figures, then a line for each asset](docs/pictures/markets.webp)

## Run it

With [Node](https://nodejs.org) 22 or newer:

```bash
npx github:xAryes/prism
```

It opens http://localhost:3800 in your browser. To read the code or change it:

```bash
git clone https://github.com/xAryes/prism.git
cd prism
npm start
```

There is nothing to install and nothing to build. Prices, order books and funding are there within fifteen seconds. What is usual for each asset comes after, the largest first: about fifty assets in ten minutes and all of them within the hour, because the DEXs limit how fast their past can be read. Prism writes open interest down itself from its first start, so it says who opens and who closes positions after four hours.

With Docker, on a server or at an address of your own: [docs/hosting.md](docs/hosting.md).

## The pages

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
| `2` | Chart | One asset: its chart, what each DEX holds of it, its funding, what the large accounts hold, where they wait to buy and sell, and what a move would liquidate. **Full chart** makes it large: one to four charts in 11 timeframes, indicators and drawings, the order book, the trades |
| `3` | Whales | The largest accounts of Hyperliquid: what each holds, its profit, how far its liquidation is, what it has just done. The best traders of the month, and every large order that waits. A click opens one, its star follows it. Paste any wallet to open it too. **By asset** adds up what they hold of each, and what a fall or a rise would liquidate |
| `4` | Funding | Which side pays on each asset and how much a day, then the same hour by hour |
| `5` | Stocks | The perps against the shares: where Wall Street should open, how often that was right, the next reports |
| `6` | When | The hours and the days at which an asset moves, and what is coming up |
| `7` | Map | Every asset as a tile, by size |
| `8` | Tape | Every order of $10K or more, minute by minute, and the wallet behind it where the DEX says it |
| `9` | Compare | What the same position costs on each DEX, with the order books as they are now |
| `0` | DEXs | Who holds the open interest, over a year, and what each DEX charges |
| `S` | Signals | The assets far from their own normal, and what happened the last times |
| `P` | Predictions | The odds of Polymarket, next to the price |

A click on an asset anywhere opens that same page, `/coin/SOL`. `/` searches, and `?` lists every shortcut. It works on a phone too.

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
