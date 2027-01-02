# Page checks

They open Prism in the Chrome you already have, without a window, and only read. Once: `npm install` (it brings `playwright-core`). Then start Prism and run them against its port, 3800 if
you say nothing. For Safari's engine: `npx playwright-core install webkit` once, then `ENGINE=webkit` in front of any page check. Two browsers at once at most: with three, a check can fail that
passes alone.

| Check | Says |
|---|---|
| `check.mjs 3800 1280,1440,1920` | Page errors, failed requests, sideways overflow and processor use of every page at each width. Then the pages (`/tape,/chart`), then how many at a time |
| `fit.mjs 3800 390x844,900x1200 light` | Which table is wider than its box |
| `cut.mjs 3800 1440,1280,390` | Words and figures cut at the side, names shortened with "…" |
| `touch.mjs 3800 1600,1280,768x1024` | Two texts printed one over the other. A page can be opened with a button pressed first: `/map\|button[data-v="net"]` |
| `menus.mjs 3800` | Which menus open cut or out of sight, on a phone |
| `share.mjs 3800` | Every button of the share menu, with the clipboard refused and on a phone too |
| `hold.mjs 3800` | The menu of a chart, by the right button and by a held finger, on the three kinds of charts |
| `tabs.mjs 3800` | Nine tabs in one browser: does each get its live data |
| `names.mjs 3800` | Every asset has a name, a family and one price. A market more than a few percent away is another thing under the same ticker |

For offline checks, start `npm run demo`, then run `PRISM_DEMO_CHECK=1 node tools/qa/check.mjs 3860 390,1440`. This is the short check in GitHub Actions. It needs the demo banner, waits for prices and checks the right view opened. It blocks requests to other sites and skips the CPU measurement.

The pages are listed once, in `pages.mjs`: a new page goes there and every check opens it. `page.mjs` opens one page for a test of your own.

`preview.mjs` serves this checkout's `public/` on :3812 with the data of the Prism running on :3800. You can try pages without a second server asking the DEXs.

These need no browser and no network:

| Check | Plays |
|---|---|
| `deadline.mjs` | A connection cut without a word: the reader opens a new one |
| `refused.mjs` | A DEX that says "too many, wait two seconds": it is left alone for two seconds |
| `late.mjs` | Half of the DEXs missing at the start: nothing reads as positions closing |
| `sleep.mjs` | A machine that sleeps forty minutes, then a night: no change over five minutes, an hour or a day is worked out from prices of before |
| `roster.mjs` | Markets that open and close at a made-up DEX |

**Telegram.** `telegram.mjs` checks the alerts against a Telegram that only exists on your machine (`faketelegram.mjs`): linking, the words, the buttons, the shared list, ringing, and what happens when
Telegram refuses, slows down or goes away. `crowd.mjs` puts two hundred people in front of the bot at once. They need a Prism of their own, with a data folder of its own:

```bash
TRUST_PROXY=cloudflare PRISM_TELEGRAM_API=http://127.0.0.1:3899 PRISM_DATA=/tmp/prism-telegram PORT=3820 node server/index.mjs
node tools/qa/telegram.mjs 3820
```

Never give a second server the token of a bot that is running: Telegram lets one program listen to a bot, and the other one goes deaf.

`sharedbot.mjs` checks a Prism that uses the bot of another. It starts what it needs by itself: one Prism that runs the bot, one that uses it, and one whose bot's Prism answers anything.

```bash
node tools/qa/sharedbot.mjs 3800   # a Prism already running, for the prices
```
