// "Find an asset": a field that answers as one types, on every page that shows one asset at a time. Each line has the logo, the ticker, the name, the category and what the page says of it.
// kinds.js decides what fits. Nothing typed: the largest first. Enter takes the first line.
import { esc } from './format.js';
import { catName, findAssets, findCats } from './kinds.js';
import { ic } from './icons.js';

const MOST = 40;
/** input: the field · list(): [{ base, name, cat, group, oi }] · mark(a): its logo, ticker and name · tag(a): its category · say(a): the figure at the end of its line · pick(base) · word: what an asset is called there */
export function createFinder(input, { list, mark, tag, say = () => '', pick, word = 'asset' }) {
  const box = document.createElement('div'),
    id = `${input.id}List`;
  box.className = 'fdr-l';
  box.id = id;
  box.hidden = true;
  box.setAttribute('role', 'listbox');
  document.body.append(box);
  const wrap = document.createElement('span');
  wrap.className = 'fdr';
  input.before(wrap);
  wrap.innerHTML = ic('search');
  wrap.append(input);
  for (const [k, v] of Object.entries({ type: 'text', role: 'combobox', autocomplete: 'off', spellcheck: 'false', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id })) input.setAttribute(k, v); // prettier-ignore
  let at = 0,
    got = [];
  const shown = () => !box.hidden;
  function seat() {
    const r = wrap.getBoundingClientRect(),
      w = Math.min(innerWidth - 16, Math.max(r.width, 380));
    box.style.width = `${w}px`;
    box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    box.style.top = `${r.bottom + 4}px`;
    box.style.maxHeight = `${Math.max(160, Math.min(420, innerHeight - r.bottom - 16))}px`;
  }
  function draw() {
    const q = input.value.trim(),
      all = list(),
      cats = q ? findCats(q, all) : [];
    got = (q ? findAssets(q, all) : [...all].sort((a, b) => (b.oi || 0) - (a.oi || 0))).slice(0, MOST);
    at = Math.min(at, Math.max(0, got.length - 1));
    const one = cats.length === 1 && got.every((a) => a.cat === cats[0].cat);
    box.innerHTML = got.length
      ? `<div class="fdr-h">${q ? (one ? esc(catName(cats[0].cat)) : `${got.length === MOST ? `${MOST}+` : got.length} found`) : 'Largest first. Type a name, a ticker or a category'}</div>${got
          .map(
            (a, i) =>
              `<div class="fdr-r${i === at ? ' on' : ''}" role="option" id="${id}${i}" aria-selected="${i === at}" data-i="${i}"><span class="mks">${mark(a)}${tag(a)}</span><span class="fdr-v">${say(a)}</span></div>`,
          )
          .join('')}`
      : `<div class="fdr-h">${all.length ? `No ${word} here is called “${esc(q.slice(0, 24))}”.` : 'Waiting for prices…'}</div>`;
    input.setAttribute('aria-activedescendant', got.length ? `${id}${at}` : '');
  }
  function open() {
    if (!shown()) at = 0;
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    seat();
    draw();
  }
  function shut() {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }
  function take(i) {
    const a = got[i];
    if (!a) return;
    input.value = '';
    shut();
    input.blur();
    pick(a.base);
  }
  function move(i) {
    at = Math.max(0, Math.min(got.length - 1, i));
    for (const [n, e] of [...box.querySelectorAll('.fdr-r')].entries()) {
      e.classList.toggle('on', n === at);
      e.setAttribute('aria-selected', String(n === at));
      if (n === at) e.scrollIntoView({ block: 'nearest' });
    }
    input.setAttribute('aria-activedescendant', `${id}${at}`);
  }
  input.addEventListener('focus', open);
  input.addEventListener('click', () => !shown() && open());
  input.addEventListener('input', () => {
    at = 0;
    open();
    box.scrollTop = 0;
  });
  input.addEventListener('blur', () => shut());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!shown()) open();
      else move(at + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') take(at);
    else if (e.key === 'Escape' && (shown() || input.value)) {
      input.value = '';
      shut();
      input.blur();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  // pressed before the field loses the focus
  box.addEventListener('pointerdown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const r = e.target.closest('.fdr-r');
    if (r) take(+r.dataset.i);
  });
  addEventListener('resize', () => shown() && seat());
  document.addEventListener('scroll', (e) => shown() && !box.contains(e.target) && seat(), true);
  return { open: () => input.focus(), shut };
}
