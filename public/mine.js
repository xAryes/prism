// The wallets somebody calls their own, and the names given to any wallet, a whale's too. Kept in this browser (localStorage) and nowhere else: no address of it is ever put in the
// address of a page or in a shared image. Every page that prints a wallet asks nameOf() first.
import { stored } from './format.js';
import { firmOf } from './funds.js';

const KEY = 'sl:wallets', // [address, …]
  NAMES = 'sl:walletNames'; // { address: name }
/** how many of one's own: each costs Hyperliquid's allowance, which every page of Prism shares */
export const MOST = 10;
/** the address in what was pasted: alone, or in a link to an explorer. '' when there is none */
export const addressIn = (text) =>
  String(text || '')
    .match(/0x[0-9a-f]{40}(?![0-9a-f])/i)?.[0]
    .toLowerCase() || '';
export const shortOf = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** a name as it is kept: one line, twenty characters */
export const tidy = (n) =>
  String(n || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
    .trim();

let own = [],
  names = {};
function read() {
  own = [...new Set(stored(KEY, []).map(addressIn).filter(Boolean))].slice(0, MOST);
  names = Object.fromEntries(
    Object.entries(stored(NAMES, {}))
      .map(([a, n]) => [addressIn(a), tidy(n)])
      .filter(([a, n]) => a && n),
  );
}
read();
const page = typeof window === 'undefined' ? null : window;
const tell = () => page?.dispatchEvent(new Event('prism:wallets')); // every list that shows a wallet draws it again
function keep() {
  page?.localStorage.setItem(KEY, JSON.stringify(own));
  page?.localStorage.setItem(NAMES, JSON.stringify(names));
  tell();
}
page?.addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== NAMES) return;
  read(); // named, added or removed in another tab
  tell();
});

export const mine = () => own.slice();
export const isMine = (a) => own.includes(String(a || '').toLowerCase());
/** the address of the page a wallet opens: with the wallet in it, unless it is one's own */
export const pathTo = (a) => `/positions${a && !isMine(a) ? `?w=${a}` : ''}`;
export const named = (a) => names[String(a || '').toLowerCase()] || '';
/** what a wallet is called: the name given here, the firm it is said to belong to, or the two ends of its address. Comes from outside: esc() before it is HTML */
export const nameOf = (a, or = shortOf(String(a || ''))) => named(a) || firmOf(a) || or;
export function setName(a, n) {
  n = tidy(n);
  if (n === named(a)) return;
  if (n) names[a] = n;
  else delete names[a];
  keep();
}
/** '' when it is added, otherwise why not */
export function addMine(text) {
  const a = addressIn(text);
  if (!a)
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(text).trim())
      ? 'Hyperliquid accounts only, for now: their address starts with 0x.'
      : 'Not a wallet address: it starts with 0x and has 42 characters.';
  if (isMine(a)) return 'This one is already here.';
  if (own.length >= MOST) return `${MOST} wallets at most.`;
  own.push(a);
  keep();
  return '';
}
/** → puts it back where it was, with its name */
export function dropMine(a) {
  const i = own.indexOf(a),
    n = named(a);
  if (i < 0) return () => {};
  own.splice(i, 1);
  delete names[a];
  keep();
  return () => {
    if (isMine(a)) return;
    own.splice(Math.min(i, own.length), 0, a);
    if (n) names[a] = n;
    keep();
  };
}
