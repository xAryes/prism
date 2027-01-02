# Changes

## Unreleased

- **Your wallets**, key `Y`: paste a public Hyperliquid address and see its profit, how far each position is from liquidation, its funding a day and its waiting orders. One click sets an alert. Your entry and liquidation show on the charts.
- **Chart** draws one price for an asset from up to six DEXs, weighted by volume. Pick one DEX in **Where it trades** to chart it alone.
- **Whales** adds large positions on GMX and Lighter. Press a column to sort by size, profit or distance to liquidation.
- **Funds**, in Whales: what Fasanara, Wintermute, Cumberland and other firms hold on Hyperliquid, and what they lean on together. Their names show everywhere a wallet does. They come from public directories, and the page says so.
- **Predictions** draws the odds as light: a week of the price, then how likely each price is by the date. Press a price for its past week.
- **Telegram** connects in three steps, with a copy button for each thing to send. Paste the whole answer of BotFather: Prism finds the token, then sends a test message.
- **One bot for many.** A Prism can use the bot of another Prism (`PRISM_TELEGRAM_HOME`). Its pages then connect Telegram in one step: scan, press Start, then Yes. [Hosting](docs/hosting.md#one-bot-for-many) says how.
- A page keeps its alerts when the bot answers late, in part or not at all, and the panel says when the bot does not answer. **Disconnect** is confirmed once the bot has let go.
- A bot that serves many stays up and on time. An alert on a market whose open interest was not read yet no longer stops the server. Each chat gets a message a second and each group nineteen a minute, so two busy chats cannot delay the others.
- In a group, a connected browser acts for the admin who connected it, for as long as they run the group. The bot no longer repeats a word it did not understand.
- **Stocks** draws its bars and its weekend marks again: a style added on 1 January had covered them in grey. Its kinds scroll with a mouse wheel.
- A page's header shows the sentences that fit on its line, instead of cutting the last one.
- **Markets** lines up open interest and its change in two columns. **Funding** says "as usual" only when the rate is close to its usual one.
- A chart shows the largest buy order and the largest sell order of the whales, not every one. The rest are in Whales, **Open orders**.
- A wallet has a button that copies its address.
- **News** sits on the price: a dot for each headline, green or red where the next hour moved far. Point at a headline to see that moment on the chart.
- **Signals** shows a small picture for each asset in place of a second sentence. The words are beside the list, for the one you pick.
- Scroll bars are thin and dark, and the DEXs page fits a tall 1080 screen without one.
- **Funding** explains why longs or shorts pay. Pick an asset to see its gap to the index, the fixed charge, and the DEX where it costs the most and the least.
- **Find an asset** works the same on every page: a ticker, a name, "gold", "google" or a category such as "chips".
- **Predictions** starts with one list: the prices each asset has an even chance to touch, on one scale, then the Fed, the economy and the rest. Open a line for every level.
- **Stocks** are grouped by what they do: chips, tech, AI infrastructure, crypto stocks, ETFs and more.
- **Search** opens pages, explains words, and answers "sol funding" or "long sol 10k".
- A first visit offers four things to try. **Help** keeps them.
- **Settings** saves your stars, alerts and charts to a file, and reads them back.
- Charts open first: their prices no longer wait behind the order books, and one silent DEX no longer holds them.
- Run Prism offline with `npm run demo`. The pages replay a small recording of the public feeds.
- Start a DEX reader with `npm run new-dex example` and compare three markets with the exchange's answer.

## 1 January 2027

- [Whales](https://github.com/xAryes/prism/commit/56c9fcd) shows the best traders of the month and orders waiting to fill. Paste an address to open an account. Tape shows who placed a large order where the DEX gives it.
- [Charts](https://github.com/xAryes/prism/commit/70a30e2) show where whales wait to buy and sell.

## 31 December 2026

- [Follow a whale](https://github.com/xAryes/prism/commit/bc0e775) and see what it holds and what changed. [Telegram alerts](https://github.com/xAryes/prism/commit/146c73c) cover changes of $100K or more.

## 30 December 2026

- [Chart](https://github.com/xAryes/prism/commit/cb97866) opens an asset beside the list of markets. Full chart is one click away.

## 29 December 2026

- First commit for the terminal, its readers and page checks.
