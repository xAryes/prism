// The ways out: every link to a DEX. It goes through /go/<venue>, which opens the very market somebody is looking at and adds the owner's code
// where the DEX keeps one (server/referrals.mjs). Some only count a code on their sign-up page: they get a second link, shown once a code is set.
import { esc } from '/format.js';
import { ic } from '/icons.js';

const H = { join: new Set(), carry: new Set() };
/** what the server says as the page opens: where signing up from here pays the owner, and where the market's own page already carries the code */
export const heardLinks = (l) => {
  H.join = new Set(l?.join || []);
  H.carry = new Set(l?.carry || []);
};
export const goUrl = (venue, r) => `/go/${venue}${r?.sym ? `?sym=${encodeURIComponent(r.sym)}` : ''}`;
const rel = (venue) => `target="_blank" rel="noopener${H.carry.has(venue) || H.join.has(venue) ? ' sponsored' : ''}"`;

/** "Open ↗" in words */
export const openLink = (venue, r, name) =>
  `<a class="lk" href="${esc(goUrl(venue, r))}" ${rel(venue)} aria-label="Open ${esc(r?.base ? `${r.base} on ${name}` : name)}">Open${ic('out')}</a>`;
/** the arrow alone, at the end of a line of a table */
export const arrow = (venue, r, name) =>
  `<a class="lk a" href="${esc(goUrl(venue, r))}" ${rel(venue)} aria-label="Open ${esc(r?.base ? `${r.base} on ${name}` : name)}" data-tip="Open ${esc(r?.base ? `${r.base} on ${name}` : name)}">${ic('out')}</a>`;
export const joinLink = (venue, name) =>
  H.join.has(venue)
    ? `<a class="lk" href="/go/${venue}?join=1" ${rel(venue)} aria-label="Sign up on ${esc(name)}">Sign up${ic('out')}</a>`
    : '';
/** said once wherever such links are, and only when there is a code */
export const paid = (cls = 'sub') =>
  H.join.size
    ? `<span class="${cls}">Prism may earn a share of the fees when you sign up from here. It costs you nothing.</span>`
    : '';
