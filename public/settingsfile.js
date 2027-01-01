// The settings of this browser as one file, and the way back. Only what is listed here goes out, and only what is listed here comes in:
// each value is checked by what it should be, and dropped when it is something else. Pure, so it can be checked in Node.
import { clean as layoutsOf, TF } from './layouts.js';

export const MOST_BYTES = 2_000_000;
const SAFE = /^[^<>"'`&\\\u0000-\u001f]{0,200}$/, // text that means nothing to a page
  BAD_KEY = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']),
  TICKER = /^[A-Za-z0-9._-]{1,24}$/,
  MARKET = /^[a-z0-9_-]{2,24}:[\w.:/@-]{1,48}$/i,
  LINES = /^(hl|tl):[a-z0-9_-]{2,24}:[\w.:/@-]{1,48}$/i,
  VENUE = /^[a-z0-9_-]{2,24}$/,
  NO = undefined;
const num = (v) => typeof v === 'number' && Number.isFinite(v),
  obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (ok, n) => (v) => (Array.isArray(v) ? v.filter(ok).slice(0, n) : NO),
  text = (re) => (v) => (typeof v === 'string' && re.test(v) && !BAD_KEY.has(v) ? v : NO),
  one = (...l) => text(new RegExp(`^(${l.join('|')})$`)),
  tick = one('0', '1'),
  word = text(/^[\w .:/@-]{0,48}$/),
  frame = text(TF);
// what stands inside a setting: each part by what it can be, its range or its choices
const among =
    (...l) =>
    (v) =>
      l.includes(v) ? v : NO,
  flag = among(true, false),
  within =
    (lo, hi, none = false) =>
    (v) =>
      (none && v === null) || (num(v) && v >= lo && v <= hi) ? v : NO,
  /** the parts that are right; a part it does not name is left out */
  parts = (o) => (v) =>
    obj(v)
      ? Object.fromEntries(
          Object.keys(o)
            .filter((k) => Object.hasOwn(v, k))
            .map((k) => [k, o[k](v[k])])
            .filter(([, x]) => x !== NO),
        )
      : NO,
  /** names that are not known beforehand, all of one kind */
  named = (re, ok, n) => (v) =>
    obj(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([k]) => re.test(k) && !BAD_KEY.has(k))
            .map(([k, x]) => [k, ok(x)])
            .filter(([, x]) => x !== NO)
            .slice(0, n),
        )
      : NO,
  /** the column a table is sorted by, and which way: both, or neither */
  sorted = (v) =>
    obj(v) &&
    (v.key === null || (/^[a-z]\w{0,15}$/i.test(v.key) && typeof v.key === 'string' && !BAD_KEY.has(v.key))) &&
    (v.dir === 1 || v.dir === -1)
      ? { key: v.key, dir: v.dir }
      : NO,
  coin = text(TICKER),
  kindOf = among('', 'Crypto', 'Stocks', 'Commodities', 'FX');
const UI = {
  csort: sorted,
  ksort: sorted,
  vsort: sorted,
  pssort: sorted,
  pmsort: sorted,
  stkCat: text(/^[\w &/-]{0,24}$/),
  spsort: sorted,
  whsort: sorted,
  fh: among(24, 72, 168, 336),
  rsd: among(1, 7, 30),
  myFee: within(0, 5, true),
  carryAll: flag,
  carryMin: among('0', '100000', '1000000', '10000000'),
  map: parts({
    size: among('oi', 'vol24'),
    color: among('ch5', 'ch1h', 'ch24', 'usual', 'rate1h', 'net'),
    group: among('cat', 'venue'),
    scale: among('lin', 'soft'),
    grp: among('all', 'Crypto', 'Stocks', 'Commodities', 'FX'),
  }),
  low: among('news', 'trades'),
  list: flag,
  chart: among('asset', 'full'),
  pmPick: named(TICKER, text(/^[\w-]{1,160}$/), 200),
  stu: among('list', 'wk', 'earn'),
  venCoin: coin,
  tape: parts({ side: among('', 'buy', 'sell', 'liq'), min: among(0, 1e3, 1e4, 1e5, 1e6) }),
  plan: parts({ long: flag, usd: within(1, 1e12), h: among(1, 8, 24, 168), lev: within(1, 200) }),
  bookAll: flag,
  bookOne: within(1e-9, 1e4, true),
  bookMix: within(1e-9, 1e4, true),
  mx2: among('cost', 'fund', 'oi', 'vol', 'px'),
  mxSide: among(1, -1),
  mxHold: among(1, 24, 168),
  mxBase: coin,
  mxKind: kindOf,
  deep: parts({ open: flag, size: among(1e4, 1e5, 1e6), by: among('depth', 'cost') }),
  dxPick: text(VENUE),
  dxUnit: among('usd', 'share'),
  fdMode: among('pairs', 'hours'),
  mw: parts({ on: text(/^(0x[0-9a-f]{40})?$/i), sort: word }),
  ps: parts({
    base: coin,
    group: kindOf,
    view: among('whales', 'assets'),
    list: among('top', 'funds', 'best', 'waits', 'near', 'moves', 'mine'),
    order: named(/^(top|funds|best|waits|near|moves|mine)$/, parts({ i: among(0, 1, 2, 3), dir: among(1, -1) }), 7),
  }),
  sgf: among('', '*', 'funding', 'liq', 'gap', 'flow', 'oi', 'move', 'people', 'time'),
  when: parts({ group: among('Crypto', 'Stocks', 'Commodities', 'FX') }),
};
const PREFS = {
  kind: among('perp', 'spot'),
  venue: text(/^([a-z0-9_-]{2,24})?$/),
  by: among('asset', 'market'),
  group: among('', '*', 'Crypto', 'Stocks', 'Commodities', 'FX'),
  cat: text(/^[\w .,&/+-]{0,40}$/),
  sort: sorted,
  win: among(5, 30),
};
/** What the page keeps of its own, read back: a part that is not what it should be is as if it had never been kept, so the page has its usual one.
 *  A part this list does not know yet stays: it is only a file that may not bring one in */
const sound = (o) => (v) => {
  const { ...all } = obj(v) ? v : {};
  for (const k of Object.keys(o)) if (o[k](all[k]) === NO) delete all[k];
  return { ...all, ...parts(o)(all) };
};
export const soundUI = sound(UI),
  soundPrefs = sound(PREFS);
const panes = (v) =>
  Array.isArray(v)
    ? v
        .filter((p) => MARKET.test(p?.k) && TF.test(p?.tf))
        .slice(0, 4)
        .map((p) => ({ k: p.k, tf: p.tf, ...(p.all === true ? { all: true } : {}) }))
    : NO;
const plain = (v) =>
    v === null || typeof v === 'boolean' || num(v) || (typeof v === 'string' && SAFE.test(v)) ? v : NO,
  LEVELS = ['price', 'funding', 'oi'],
  METRICS = [...LEVELS, 'move', 'liq', 'whale'];
/** an alert as alerts.js reads it, or nothing. What else it says of itself is a figure, a tick or a few words */
function alert(a) {
  if (!obj(a) || typeof a.id !== 'string' || !/^[\w.:-]{1,64}$/.test(a.id)) return NO;
  if (!num(a.value) || !METRICS.includes(a.metric)) return NO;
  if (typeof a.k !== 'string' || !(a.metric === 'whale' ? /^wallet:0x[0-9a-f]{40}$/ : MARKET).test(a.k)) return NO;
  if (LEVELS.includes(a.metric) && !['above', 'below'].includes(a.op)) return NO;
  if (a.metric === 'move' && !['ch5', 'ch1h', 'ch24'].includes(a.win)) return NO;
  return named(/^[a-z]\w{0,15}$/i, plain, 24)(a);
}
const alerts = (v) =>
  Array.isArray(v)
    ? v
        .slice(0, 300)
        .map(alert)
        .filter((a) => a !== NO)
    : NO;

// the key: [what it is read as, how it is checked]. raw: kept as the text itself, json: as JSON
const KEYS = {
  'sl:fav': ['json', list((x) => typeof x === 'string' && TICKER.test(x), 500)],
  'sl:alerts': ['json', alerts],
  'sl:layouts': ['json', (v) => (Array.isArray(v) ? layoutsOf(v) : NO)],
  'sl:panes': ['json', panes],
  'sl:prefs': ['json', parts(PREFS)],
  'sl:ui': ['json', parts(UI)],
  'sl:layers': ['json', named(/^[a-z]\w{0,15}$/i, flag, 40)],
  'sl:sync': ['json', parts({ cross: flag, range: flag, tf: flag })],
  ind: ['json', list((x) => typeof x === 'string' && /^[\w-]{1,24}$/.test(x), 40)],
  'sl:theme': ['raw', one('dark', 'light')],
  'sl:funit': ['raw', one('h', '8h', 'yr')],
  'sl:layout': ['raw', one('1', '2', '3', '4', 'fit')],
  'sl:multi': ['raw', one('2', '3', '4', 'fit')],
  'sl:fitCount': ['raw', one('1', '2', '3', '4')],
  'sl:pact': ['raw', one('0', '1', '2', '3')],
  'sl:tf': ['raw', frame],
  'sl:ctf': ['raw', frame],
  'sl:xtf': ['raw', frame],
  'sl:chart': ['raw', text(MARKET)],
  'sl:compare': ['raw', tick],
  'sl:bubbles': ['raw', tick],
  'sl:liq': ['raw', tick],
  'sl:alertSound': ['raw', tick],
  'sl:sigTell': ['raw', tick],
  'sl:chartKind': ['raw', word],
  'sl:cols': ['raw', word],
  'sl:scrTab': ['raw', word],
  'sl:scrf': ['raw', word],
  'sl:pmf': ['raw', word],
  'sl:shfmt': ['raw', one('16x9', '4x5')],
  'sl:shdesign': ['raw', word],
  'sl:handle': ['raw', text(/^\w{0,15}$/)],
};
// a person's own wallets say who they are: they, their names and the alerts on their positions are never in the file, and never read from it, unless the box is ticked
export const WALLETS = 'sl:wallets';
const ADDRESS = /^0x[0-9a-f]{40}$/i,
  OWN = {
    [WALLETS]: ['json', list((a) => typeof a === 'string' && ADDRESS.test(a), 50)],
    'sl:walletNames': ['json', named(ADDRESS, text(SAFE), 200)],
    'sl:walletAlerts': [
      'json',
      named(
        /^[\w.:-]{1,64}$/,
        (x) => (obj(x) && ADDRESS.test(x.a) ? named(/^[a-z]\w{0,15}$/i, plain, 24)(x) : NO),
        300,
      ),
    ],
  };
// a line across is one price; a trend line is its two ends, [time, price, time, price]. chart.js reads them through these too
const MOST_LINES = 200;
export const isLevel = (x) => num(x) && x > 0,
  isTrend = (x) => Array.isArray(x) && x.length === 4 && x.every(num);
const drawn = (ok) => list(ok, MOST_LINES),
  LEVEL = ['json', drawn(isLevel)],
  TREND = ['json', drawn(isTrend)];
const ruleOf = (k, own) =>
  LINES.test(k)
    ? /^hl:/i.test(k)
      ? LEVEL
      : TREND
    : Object.hasOwn(KEYS, k)
      ? KEYS[k]
      : own && Object.hasOwn(OWN, k)
        ? OWN[k]
        : null;

/** everything Prism keeps in a browser: what "Start again" takes away */
export const isOurs = (k) => k.startsWith('sl:') || k === 'ind' || LINES.test(k);

/** What says which wallets are one's own, taken out of a set of settings: the same on the way out and on the way in. all: that set with its wallets, as it was.
 *  A wallet of one's own can be picked on its page, followed like any other, and an alert can stand on its liquidation: those go with it */
function without(vals, all) {
  const own = Object.keys(OWN).map((k) => all[k]),
    addresses = new Set((JSON.stringify(own).match(/0x[0-9a-f]{40}/gi) || []).map((x) => x.toLowerCase())),
    alerts = new Set(obj(all['sl:walletAlerts']) ? Object.keys(all['sl:walletAlerts']) : []),
    tells = (v) =>
      typeof v === 'string'
        ? alerts.has(v) || (v.toLowerCase().match(/0x[0-9a-f]{40}/g) || []).some((a) => addresses.has(a))
        : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => tells(k) || tells(x)),
    left = (v) =>
      Array.isArray(v)
        ? v.filter((x) => !tells(x))
        : obj(v)
          ? Object.fromEntries(
              Object.entries(v)
                .filter(([k, x]) => !tells(k) && (obj(x) || !tells(x)))
                .map(([k, x]) => [k, left(x)]),
            )
          : v,
    out = {};
  for (const [k, v] of Object.entries(vals)) {
    if (Object.hasOwn(OWN, k) || (typeof v === 'string' && tells(v))) continue;
    out[k] = left(v);
    if (k === 'sl:ui') delete out[k].mw?.on; // the wallet picked there is one's own, whatever the lists say
  }
  return out;
}
/** kept: every key of the browser with its text. What goes in the file */
export function pack(kept, { own = false, now = new Date() } = {}) {
  const out = {},
    raw = {};
  for (const [k, t] of Object.entries(kept)) {
    const v = readOne(k, t, own);
    if (v !== NO) out[k] = v;
    if (Object.hasOwn(OWN, k)) raw[k] = asJSON(t);
  }
  return { prism: 'settings', v: 1, at: now.toISOString(), settings: own ? out : without(out, raw) };
}
const asJSON = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};
function readOne(k, t, own) {
  const r = ruleOf(k, own);
  if (!r || t == null) return NO;
  try {
    return r[1](r[0] === 'raw' ? t : JSON.parse(t));
  } catch {
    return NO;
  }
}
/** the text of a file → { keys: { key: text }, has: what is in it } or { why } */
export function unpack(file, { own = false } = {}) {
  const no = { why: 'This is not a settings file of Prism.' };
  if (typeof file !== 'string' || file.length > MOST_BYTES) return no;
  let d;
  try {
    d = JSON.parse(file);
  } catch {
    return no;
  }
  if (d?.prism !== 'settings' || !obj(d.settings)) return no;
  if (d.v !== 1) return { why: 'This file comes from a newer Prism. Update this one first.' };
  let vals = {};
  for (const k of Object.keys(d.settings).slice(0, 2000)) {
    const r = ruleOf(k, own),
      v = r ? r[1](d.settings[k]) : NO;
    if (v !== NO) vals[k] = v;
  }
  if (!own) vals = without(vals, d.settings);
  // an empty list is nothing the file holds: it would only take away what is here. No indicator at all is a choice
  for (const [k, v] of Object.entries(vals))
    if (k !== 'ind' && typeof v === 'object' && !Object.keys(v).length) delete vals[k];
  const keys = Object.fromEntries(
    Object.entries(vals).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  );
  if (!Object.keys(keys).length) return { why: 'There is nothing in this file that Prism can use.' };
  return {
    keys,
    has: tally(vals),
    alerts: vals['sl:alerts']?.length || 0,
    own: !!OWN[WALLETS][1](d.settings[WALLETS])?.length,
  };
}
/** what a browser keeps once it takes a file: the keys to write, no other changes. The choices of the pages go in one by one, the rest as a whole */
export function taken(kept, keys) {
  const over = (a, b) =>
    obj(a) && obj(b) ? { ...a, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, over(a[k], v)])) } : b;
  return Object.fromEntries(
    Object.entries(keys).map(([k, t]) => [
      k,
      ['sl:ui', 'sl:prefs', 'sl:layers', 'sl:sync'].includes(k)
        ? JSON.stringify(over(asJSON(kept[k] ?? ''), JSON.parse(t)))
        : t,
    ]),
  );
}
/** what a set of settings holds, in words: "3 stars, 2 alerts" */
export function tally(v) {
  const n = (k) => (Array.isArray(v[k]) ? v[k].length : 0),
    lines = Object.keys(v)
      .filter((k) => LINES.test(k))
      .reduce((s, k) => s + v[k].length, 0),
    say = (x, w) => (x ? `${x} ${w}${x > 1 ? 's' : ''}` : '');
  return [
    say(n('sl:fav'), 'star'),
    say(n('sl:alerts'), 'alert'),
    say(n('sl:layouts'), 'chart layout'),
    say(lines, 'drawn line'),
    say(n(WALLETS), 'wallet'),
  ]
    .filter(Boolean)
    .join(', ');
}
