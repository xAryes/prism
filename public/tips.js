// The small card that says what a thing is: the tip a page gives it (data-tip), and what a word means (words.js) wherever a label says it.
// With the pointer, with Tab, and with a finger: a dotted word inside a button says what it means and the button is left alone.
import { WORDS, wordIn } from '/words.js';

/** the first words written in a label: "Funding" of "Funding <small>/h</small>" */
function firstText(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(), i = 0; n && i < 4; n = w.nextNode(), i++) if (n.data.trim()) return n.data;
  return '';
}
const LABEL = 'th, .l, .wd',
  NOT = '.nav, .seg, #palette, .keys, .al-panel, .fv, a, h1, p, button:not(.sm-c):not([data-tip])';
/** the meaning of the label pointed at, or '' */
function meaning(el) {
  if (!el?.closest || el.closest(NOT)) return '';
  const l = el.closest(LABEL),
    w = (l && wordIn(firstText(l))) || (el.childElementCount < 4 && wordIn(firstText(el)));
  return w ? WORDS[w][1] : '';
}
export function createTips(tip) {
  let finger = false;
  tip.setAttribute('role', 'tooltip');
  const hide = () => {
    tip.hidden = true;
  };
  function show(el, text) {
    tip.textContent = text;
    tip.hidden = false;
    const b = el.getBoundingClientRect(),
      h = tip.offsetHeight;
    tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 6, Math.max(6, b.left))}px`;
    tip.style.top = `${b.bottom + 6 + h > innerHeight && b.top - h - 6 > 0 ? b.top - h - 6 : b.bottom + 6}px`;
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      finger = e.pointerType === 'touch';
      hide();
    },
    true,
  );
  document.addEventListener('mouseover', (e) => {
    const own = e.target.closest('[data-tip]'),
      says = own?.getAttribute('aria-expanded') === 'true' ? '' : own?.dataset.tip || '',
      word = meaning(e.target);
    if (!says && !word) return hide();
    // a column says what it holds after what the word means; elsewhere the word alone is the answer
    if (word && !e.target.closest('th')) return show(e.target.closest(LABEL) || e.target, word);
    show(own || e.target.closest('th') || e.target, [word, says].filter(Boolean).join('\n'));
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (
      !el.matches?.(':focus-visible') ||
      el.matches('input, select, textarea') ||
      el.getAttribute('aria-expanded') === 'true'
    )
      return;
    const inside = el.matches('.sm-c') ? el.querySelector('.l') : el.matches('th') ? el : null,
      text = [inside && meaning(inside), el.dataset.tip].filter(Boolean).join('\n');
    if (!text) return hide();
    show(el, text);
    el.setAttribute('aria-describedby', tip.id);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.getAttribute?.('aria-describedby') !== tip.id) return;
    e.target.removeAttribute('aria-describedby');
    hide();
  });
  document.addEventListener(
    'click',
    (e) => {
      const l = finger && e.target.closest?.('.wd');
      if (!l || !l.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();
      show(l, meaning(l));
    },
    true,
  );
  return { hide };
}
