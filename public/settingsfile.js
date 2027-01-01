// The settings of this browser as one file, and the way back. Only what is listed here goes out, and only what is listed here comes in:
// each value is checked by what it should be, and dropped when it is something else. Pure, so it can be checked in Node.
import { clean as layoutsOf } from './layouts.js';

export const MOST_BYTES = 2_000_000;
const SAFE = /^[^<>"'`&\\\u0000-\u001f]{0,200}$/, // text that means nothing to a page
  BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']),
  TICKER = /^[A-Za-z0-9._-]{1,24}$/,
  MARKET = /^[a-z0-9_-]{2,24}:[\w.:/@-]{1,48}$/i,
  LINES = /^(hl|tl):[a-z0-9_-]{2,24}:[\w.:/@-]{1,48}$/i,
  TF = /^\d{1,2}[mhdw]$/,
  NO = undefined;
const num = (v) => typeof v === 'number' && Number.isFinite(v),
  obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** a plain tree of numbers, ticks and harmless text, as deep and as large as a setting can be; anything else in it is left out */
function tree(v, deep = 0) {
  if (v === null || typeof v === 'boolean' || num(v)) return v;
  if (typeof v === 'string') return SAFE.test(v) ? v : NO;
  if (deep > 4 || typeof v !== 'object') return NO;
  if (Array.isArray(v))
    return v
      .slice(0, 200)
      .map((x) => tree(x, deep + 1))
      .filter((x) => x !== NO);
  return Object.fromEntries(
    Object.entries(v)
      .filter(([k]) => !BAD_KEY.has(k) && SAFE.test(k))
      .slice(0, 200)
      .map(([k, x]) => [k, tree(x, deep + 1)])
      .filter(([, x]) => x !== NO),
  );
}
const list = (ok, n) => (v) => (Array.isArray(v) ? v.filter(ok).slice(0, n) : NO),
  map = (v) => (obj(v) ? tree(v) : NO),
  text = (re) => (v) => (typeof v === 'string' && re.test(v) ? v : NO),
  one = (...l) => text(new RegExp(`^(${l.join('|')})$`)),
  tick = one('0', '1'),
  word = text(/^[\w .:/@-]{0,48}$/),
  frame = text(TF);
const panes = (v) =>
  Array.isArray(v)
    ? v
        .filter((p) => MARKET.test(p?.k) && TF.test(p?.tf))
        .slice(0, 4)
        .map((p) => ({ k: p.k, tf: p.tf, ...(p.all === true ? { all: true } : {}) }))
    : NO;
/** an alert as alerts.js reads it, or nothing */
function alert(a) {
  const t = obj(a) ? tree(a) : null;
  if (!t || typeof t.id !== 'string' || !/^[\w.:-]{1,64}$/.test(t.id) || !num(t.value)) return NO;
  if (typeof t.k !== 'string' || !(MARKET.test(t.k) || /^wallet:0x[0-9a-f]{40}$/.test(t.k))) return NO;
  if (!['price', 'move', 'funding', 'oi', 'liq', 'whale'].includes(t.metric) && !/^[a-z]{1,16}$/i.test(t.metric || ''))
    return NO;
  if (t.metric === 'move' && !['ch5', 'ch1h', 'ch24'].includes(t.win)) return NO;
  return t;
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
  'sl:prefs': ['json', map],
  'sl:ui': ['json', map],
  'sl:layers': ['json', map],
  'sl:sync': ['json', map],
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
  'sl:shfmt': ['raw', word],
  'sl:shdesign': ['raw', word],
  'sl:handle': ['raw', text(/^\w{0,15}$/)],
};
// a person's own wallets say who they are: they, their names and the alerts on their positions are never in the file, and never read from it, unless the box is ticked
export const WALLETS = 'sl:wallets';
const ADDRESS = /^0x[0-9a-f]{40}$/i,
  OWN = {
    [WALLETS]: ['json', list((a) => typeof a === 'string' && ADDRESS.test(a), 50)],
    'sl:walletNames': [
      'json',
      (v) =>
        obj(v)
          ? Object.fromEntries(Object.entries(tree(v)).filter(([a, n]) => ADDRESS.test(a) && typeof n === 'string'))
          : NO,
    ],
    'sl:walletAlerts': [
      'json',
      (v) => (obj(v) ? Object.fromEntries(Object.entries(tree(v)).filter(([, x]) => obj(x) && ADDRESS.test(x.a))) : NO),
    ],
  };
const drawn = (v) => {
  const l = Array.isArray(v)
    ? v.filter((x) => num(x) || (Array.isArray(x) && x.length <= 8 && x.every(num))).slice(0, 200)
    : [];
  return l.length ? l : NO;
};
const ruleOf = (k, own) =>
  LINES.test(k) ? ['json', drawn] : Object.hasOwn(KEYS, k) ? KEYS[k] : own && Object.hasOwn(OWN, k) ? OWN[k] : null;

/** everything Prism keeps in a browser: what "Start again" takes away */
export const isOurs = (k) => k.startsWith('sl:') || k === 'ind' || LINES.test(k);

/** kept: every key of the browser with its text. What goes in the file */
export function pack(kept, { own = false, now = new Date() } = {}) {
  const out = {},
    read = (k) => readOne(k, kept[k], true),
    // a wallet of one's own can be followed like any other, and an alert can stand on its liquidation: those stay too
    mine = own
      ? []
      : [...(read(WALLETS) || []), ...Object.keys(read('sl:walletAlerts') || {})].map((x) => x.toLowerCase()),
    tells = (v) => mine.length > 0 && mine.some((m) => JSON.stringify(v).toLowerCase().includes(m));
  for (const [k, t] of Object.entries(kept)) {
    let v = readOne(k, t, own);
    if (Array.isArray(v)) v = v.filter((x) => !tells(x));
    if (v !== NO && !tells(v)) out[k] = v;
  }
  return { prism: 'settings', v: 1, at: now.toISOString(), settings: out };
}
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
  const keys = {},
    vals = {};
  for (const k of Object.keys(d.settings).slice(0, 2000)) {
    const r = ruleOf(k, own),
      v = r ? r[1](d.settings[k]) : NO;
    if (v === NO) continue;
    vals[k] = v;
    keys[k] = r[0] === 'raw' ? v : JSON.stringify(v);
  }
  if (!Object.keys(keys).length) return { why: 'There is nothing in this file that Prism can use.' };
  return { keys, has: tally(vals), own: !!OWN[WALLETS][1](d.settings[WALLETS])?.length };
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
