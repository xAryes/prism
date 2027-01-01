// What the search finds beside the markets: pages, things to do, words. It forgives a typing mistake. Pure, so it can be checked in Node.
import { WORDS } from './words.js';

// the view, its name, what else people call it, its key
export const PAGES = [
  ['markets', 'Markets', 'perps table home list', '1'],
  ['spot', 'Spot', 'coins shares tokens', ''],
  ['chart', 'Chart', 'candles price', '2'],
  ['positions', 'Whales', 'positions large accounts wallets liquidations long short', '3'],
  ['wallets', 'Your wallets', 'my own positions account portfolio address liquidation', 'Y'],
  ['carry', 'Funding', 'carry rates', '4'],
  ['stocks', 'Stocks', 'earnings weekend shares', '5'],
  ['when', 'When', 'hours sessions calendar events zones weekday', '6'],
  ['map', 'Map', 'heatmap treemap tiles', '7'],
  ['flow', 'Tape', 'trades liquidations orders', '8'],
  ['assets', 'Compare', 'assets DEXs across cheapest', '9'],
  ['network', 'DEXs', 'venues exchanges network latency', '0'],
  ['screener', 'Signals', 'screener rsi unusual leaders', 'S'],
  ['predictions', 'Predictions', 'polymarket odds bets', 'P'],
  ['alerts', 'Alerts', 'notify telegram bell', 'A'],
];
// what it does, its name, what else people call it, its icon, its key
export const ACTIONS = [
  ['alert', 'New alert', 'create set ring notify price', 'bellplus', 'A'],
  ['theme', 'Light or dark theme', 'mode colour color white black night', 'sun', 'T'],
  ['charts4', 'Four charts', '4 several multiple grid layout', 'map', ''],
  ['charts2', 'Two charts', '2 several side layout', 'map', ''],
  ['charts1', 'One chart', '1 single layout', 'chart', ''],
  ['cost', 'What a trade costs', 'cost fee fees slippage cheapest compare', 'book', ''],
  ['wallet', 'Look up a wallet', 'address account paste 0x whale', 'search', ''],
  ['share', 'Share this page as an image', 'picture screenshot png post', 'share', ''],
  ['settings', 'Settings', 'export import backup save file move reset start again preferences', 'copy', ''],
  ['help', 'Help', 'shortcuts keyboard keys how words try tour', 'info', '?'],
];

/** how many letters to change, add, drop or swap to go from one word to the other; stops counting past `most` */
export function typos(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two = [],
    one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    if (Math.min(...row) > most) return most + 1;
    two = one;
    one = row;
  }
  return one[b.length];
}
/** a short word has no room for a mistake: "sol" is not "sui" */
const allowed = (w) => (w.length < 4 ? 0 : w.length < 8 ? 1 : 2);
const close = (w, x) => {
  const n = allowed(w);
  return n > 0 && typos(w, x, n) <= n;
};
const wordsOf = (t) =>
  t
    .toLowerCase()
    .split(/[\s.·]+/)
    .filter(Boolean);

/** 0: no · 1: with a typing mistake · 2: one of its other names · 3: its name */
export function fits(q, name, also = '') {
  const t = q.trim().toLowerCase(),
    n = name.toLowerCase();
  if (t.length < 2) return 0;
  if (n.startsWith(t)) return 3;
  const typed = wordsOf(t),
    mine = [...wordsOf(name), ...wordsOf(also)];
  if (typed.every((w) => mine.some((m) => m.startsWith(w)))) return 2;
  return typed.every((w) => mine.some((m) => m.startsWith(w) || close(w, m))) ? 1 : 0;
}
const best = (q, list, name, also, n) =>
  list
    .map((x, i) => ({ x, i, s: fits(q, name(x), also(x)) }))
    .filter((o) => o.s)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, n);

/** what a line finds beside the markets. Without a right answer, those a typing mistake away; with one, never */
export function findRest(q, { layouts = [] } = {}) {
  const pages = best(
      q,
      PAGES,
      (p) => p[1],
      (p) => p[2],
      3,
    ),
    actions = best(
      q,
      ACTIONS,
      (a) => a[1],
      (a) => a[2],
      3,
    ),
    words = best(
      q,
      Object.entries(WORDS),
      ([, w]) => w[0],
      ([, w]) => w[3].join(' '),
      2,
    ),
    mine = best(
      q,
      layouts,
      (l) => l.n,
      () => 'layout charts',
      3,
    ),
    say = {
      pages: ([page, l, , key]) => ({ page, l, key }),
      actions: ([act, l, , icon, key]) => ({ act, l, icon, key }),
      words: ([word, w]) => ({ word, l: w[0], say: w[1], go: w[2] }),
      layouts: (layout) => ({ layout }),
    },
    all = Object.entries({ pages, layouts: mine, actions, words }).flatMap(([kind, l]) =>
      l.map((o) => ({ s: o.s, kind, it: say[kind](o.x) })),
    ),
    sure = all.some((o) => o.s > 1),
    kept = all.filter((o) => !sure || o.s > 1).sort((a, b) => b.s - a.s), // what bears that name comes before what is only about it
    of = (kind) => kept.filter((o) => o.kind === kind).map((o) => o.it);
  return {
    sure,
    list: kept.map((o) => o.it),
    named: kept.filter((o) => o.s === 3).map((o) => o.it), // beside an asset of that very name: "sol" is not "sold"
    pages: of('pages'),
    actions: of('actions'),
    words: of('words'),
    layouts: of('layouts'),
  };
}
/** the assets a typing mistake away from what was typed, the nearest first. list: [ticker, name] */
export function nearAssets(q, list, n = 4) {
  const t = q.trim().toLowerCase(),
    most = allowed(t);
  if (!most || /\s/.test(t)) return [];
  const out = new Map();
  for (const [base, name] of list) {
    const d = Math.min(
      ...[base.toLowerCase(), ...wordsOf(name || '')].map((w) => (w.length > 2 ? typos(t, w, most) : 9)),
    );
    if (d <= most && d < (out.get(base) ?? 9)) out.set(base, d);
  }
  return [...out]
    .sort((a, b) => a[1] - b[1])
    .slice(0, n)
    .map(([b]) => b);
}
/** why nothing was found, said so that the next try works */
export function nothing(q) {
  const t = q.trim();
  if (/^0x[0-9a-f]*$/i.test(t)) return `A wallet has 42 characters, this has ${t.length}.`;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)) return 'Prism opens the wallets of Hyperliquid, which start with 0x.';
  return `Nothing here is called “${t.length > 24 ? `${t.slice(0, 24)}…` : t}”.`;
}
