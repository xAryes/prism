// The first visit: four things to try, each one the thing itself. It stands over the market once the start screen has left, goes for good with its cross
// or when all four are done, and is always in Help. Somebody who already used Prism never sees it, nor a page opened without the start screen.
import { stored } from '/format.js';
import { ic } from '/icons.js';

const KEY = 'sl:first';
// read before app.js writes anything: an empty browser is a first visit
if (!localStorage.getItem('sl:1h') && !localStorage.getItem(KEY) && window.__start)
  localStorage.setItem(KEY, JSON.stringify({ on: true, did: [] }));

export const TRY = [
  ['whales', 'positions', 'See what whales hold of BTC'],
  ['cost', 'book', 'Compare what a $10K trade costs'],
  ['alert', 'bellplus', 'Ring me when ETH crosses a price'],
  ['wallet', 'search', 'Look inside any wallet'],
];
const line = ([id, icon, l], did) =>
  `<button type="button" data-try="${id}"${did.includes(id) ? ' class="did"' : ''}>${ic(did.includes(id) ? 'check' : icon === 'positions' ? 'users' : icon)}<span>${l}</span></button>`;

/** run(id): does one of them. before: what the strip stands over */
export function createFirst({ run, before }) {
  const get = () => stored(KEY, { on: false, did: [] }),
    did = () => (Array.isArray(get().did) ? get().did : []);
  let bar = null;
  const keep = (x) => localStorage.setItem(KEY, JSON.stringify(x));
  const off = () => {
    keep({ on: false, did: did() });
    bar?.remove();
    bar = null;
  };
  const paint = () => {
    bar.innerHTML = `<b>New here? Try one</b><div>${TRY.map((t) => line(t, did())).join('')}</div><button type="button" class="icb" aria-label="Close for good" data-tip="Close for good. Help has them too">${ic('x')}</button>`;
  };
  if (get().on) {
    bar = document.createElement('section');
    bar.className = 'fv';
    bar.setAttribute('aria-label', 'Things to try');
    paint();
    before.before(bar);
    bar.addEventListener('click', (e) => {
      if (e.target.closest('.icb')) return off();
      const id = e.target.closest('[data-try]')?.dataset.try;
      if (id) go(id);
    });
  }
  function go(id) {
    const l = [...new Set([...did(), id])];
    keep({ on: get().on && l.length < TRY.length, did: l });
    if (bar && l.length >= TRY.length) off();
    else if (bar) paint();
    run(id);
  }
  return { go, html: () => TRY.map((t) => line(t, [])).join('') };
}
