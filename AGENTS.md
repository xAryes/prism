# Prism, for a coding agent

A terminal for perps on decentralised exchanges. One Node process (22 or newer) reads fifteen DEXs and sends one live stream to a page in plain JavaScript. No package when it runs, no build step.

- `docs/how-it-works.md`: what each file does, and what looks odd for a reason.
- `docs/data.md`: what each figure means, where it comes from.
- `CONTRIBUTING.md`: the places to touch for a new DEX, and what the figures and the code respect.

```bash
npm install && npm test   # about ten seconds, no network
npm run check             # prettier; npm run format puts it right
npm start                 # http://localhost:3800
node tools/qa/check.mjs 3800 1280,1440,1920   # every page in a real Chrome
```

Rules that a test cannot check:

- Never invent a figure. A missing one prints `--`, an estimate says "est.".
- The DEXs limit how much one address may ask. Run one server at a time. For work on pages alone, `node tools/qa/preview.mjs` serves this checkout with the data of the Prism already running.
- Ask a DEX through `getJSON` (`server/util.mjs`), or `hl` for Hyperliquid, never with a bare `fetch`.
- Whatever comes from outside goes through `esc()` before it becomes HTML.
- Words in Instrument Sans, figures in Geist Mono. A DEX has the colour of its logo. Short, plain words.
- A picture is understood at a glance by somebody who has never seen Prism, or it is redrawn: a title that says what its figures are, one scale from zero with no bar cut, few bars, a figure at their
  end, what is up and what is down in words of the same colour, and the unit. The same thing has the same figure everywhere on a page. A name or a figure is there whole or not at all.
- Green and red are for up and down, bought and sold, longs and shorts. Orange and blue say who pays funding. A distance between two prices has neither.
- The top bar gets nothing more. Four charts at most. Prediction markets stay on the Predictions page.
- After a change to a page, open it in a browser at 1440 and 390 wide, dark and light.
- Never print, log or commit what is in the data folder: it can hold a bot's token and referral codes.
