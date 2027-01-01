// One way to copy, everywhere: a button that holds its text in data-copy. Its icon turns to a tick for a second and a half.
import { esc } from './format.js';
import { ic } from './icons.js';

/** a small copy button. text: what goes on the clipboard · tip: what it says */
export const copyBtn = (text, tip = 'Copy', cls = 'nm-e') =>
  `<button type="button" class="${cls} cp" data-copy="${esc(text)}" data-tip="${esc(tip)}" aria-label="${esc(tip)}">${ic('copy')}${ic('check')}</button>`;
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // an address without https on another machine has no clipboard: the old way
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
}
if (typeof document !== 'undefined')
  document.addEventListener(
    'click',
    async (e) => {
      const b = e.target.closest?.('[data-copy]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      if (!(await copyText(b.dataset.copy))) return;
      b.classList.add('done');
      clearTimeout(b._t);
      b._t = setTimeout(() => b.classList.remove('done'), 1500);
    },
    true,
  ); // before the handlers of a row or of a panel, which would open it or stop the press
