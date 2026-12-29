// Who is asking, and how much they may ask. Prism has no accounts: what belongs to its owner (their codes, their bot, their clicks) answers to a page open on the very machine it runs
// on, and to nobody else. Behind a proxy or a tunnel every visitor seems to come from that machine, so most of this file tells the one from the others.
import crypto from 'node:crypto';
import { PROXY } from './config.mjs';

const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']),
  HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
/** what a proxy or a tunnel adds to what it passes on */
const PROXIED = [
  'cf-connecting-ip',
  'cf-ray',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'forwarded',
  'via',
];
const hostOf = (req) => String(req.headers['x-forwarded-host'] || req.headers.host || ''),
  siteOf = (req) => String(req.headers.origin || '').replace(/^https?:\/\//, '');

/** Set once a page of another name came through a proxy that says nothing of itself (nginx as it is installed): from then on nobody is the owner. */
let silent = false;
export function watchProxy(req) {
  if (silent || PROXY || req.headers['sec-fetch-site'] !== 'same-origin' || !HERE.test(hostOf(req))) return;
  const from = siteOf(req) || /^https?:\/\/([^/]+)/.exec(req.headers.referer || '')?.[1];
  if (!from || HERE.test(from)) return;
  silent = true;
  console.warn(
    `[prism] Visitors of ${from.slice(0, 80)} come through a proxy, and Prism was not told: start it with TRUST_PROXY=1 (docs/hosting.md). Until then the owner's panels stay closed.`,
  );
}
/** a visitor on this very machine */
export const local = (req) =>
  (!PROXY || PROXY === 'cloudflare') &&
  !silent &&
  LOOP.has(req.socket.remoteAddress) &&
  !PROXIED.some((h) => req.headers[h]) &&
  HERE.test(hostOf(req));
/** a question asked by a page of this Prism, or by no page at all; not by another site, nor by another program's page on this machine */
export const ownPage = (req) => {
  const s = siteOf(req);
  return !s || s === hostOf(req);
};
/** a page of this Prism, open on this machine: what the owner's things need */
export const atHome = (req) => local(req) && !!siteOf(req) && ownPage(req);
/** a question another site makes a browser ask; browsers say so since 2023 */
export const foreign = (req) => !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']);

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
/** the owner's figures: with the key when Prism is hosted, or on this machine */
export const isOwner = (req, key) =>
  (!!process.env.ADMIN_TOKEN && !!key && crypto.timingSafeEqual(digest(key), digest(process.env.ADMIN_TOKEN))) ||
  local(req);

/** The visitor's address. A proxy adds it at the end of X-Forwarded-For, and what stands before it was written by the visitor. */
export const ipOf = (req) =>
  (PROXY === 'cloudflare'
    ? req.headers['cf-connecting-ip']
    : PROXY &&
      String(req.headers['x-forwarded-for'] || '')
        .split(',')
        .pop()
        .trim()) ||
  req.socket.remoteAddress ||
  '?';
/** one visitor: an IPv4 address, or the network an IPv6 one belongs to, since a line has billions of those */
export function netOf(ip) {
  if (!ip.includes(':') || /^::ffff:\d/i.test(ip)) return ip;
  const [a, b] = ip.split('::').map((x) => (x ? x.split(':') : [])),
    all = b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return all
    .slice(0, 4)
    .map((x) => parseInt(x, 16).toString(16))
    .join(':');
}

// Each visitor has a purse for the questions they ask, and a smaller one for those that go out to a DEX: a DEX counts them all against this server. A purse fills again as time goes.
const PURSE = { ask: [300, 5], out: [90, 1.5] }; // [how much it holds, how much comes back in a second]
const purses = new Map();
/** Has this visitor asked too much? The owner, at home, never does. */
export function tooMuch(req, kind = 'ask', n = 1, t = Date.now()) {
  if (local(req)) return false;
  const [size, back] = PURSE[kind],
    k = `${kind}|${netOf(ipOf(req))}`,
    p = purses.get(k) || { left: size, t };
  p.left = Math.min(size, p.left + ((t - p.t) / 1000) * back);
  p.t = t;
  purses.set(k, p);
  if (p.left < n) return true;
  p.left -= n;
  return false;
}
setInterval(() => {
  const t = Date.now();
  for (const [k, p] of purses) if (t - p.t > 120_000) purses.delete(k);
}, 60_000).unref();

// The pages open at once: each holds half a megabyte here.
const PAGES = 1500,
  PAGES_EACH = 24;
const open = new Map();
let pages = 0;
/** A page that begins to listen: what to call when it leaves, or null when there is no room for it. */
export function seat(req) {
  const k = local(req) ? 'home' : netOf(ipOf(req)),
    n = open.get(k) || 0;
  if (k !== 'home' && (pages >= PAGES || n >= PAGES_EACH)) return null;
  open.set(k, n + 1);
  pages++;
  let there = true;
  return () => {
    if (!there) return;
    there = false;
    pages--;
    const m = open.get(k) - 1;
    if (m > 0) open.set(k, m);
    else open.delete(k);
  };
}
