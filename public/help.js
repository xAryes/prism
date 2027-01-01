// Help: the things to try, the words, the keys. Opened by ? and from the menu. The keys are written in index.html.
import { WORDS } from '/words.js';

/** box: the panel of the keys · first: createFirst() · close(): shuts it */
export function fillHelp(box, { first, close, esc }) {
  const grid = box.querySelector('.keys-grid'),
    top = document.createElement('div'),
    keys = document.createElement('details');
  top.className = 'hp';
  top.innerHTML = `<div class="fv-l">${first.html()}</div><details><summary>What the words mean</summary><dl>${Object.values(
    WORDS,
  )
    .map(([w, say]) => `<div><dt>${esc(w)}</dt><dd>${esc(say)}</dd></div>`)
    .join('')}</dl></details>`;
  keys.className = 'hp-k';
  keys.open = true;
  keys.innerHTML = '<summary>Keyboard</summary>';
  grid.before(top, keys);
  keys.append(grid);
  top.addEventListener('click', (e) => {
    const id = e.target.closest('[data-try]')?.dataset.try;
    if (!id) return;
    close();
    first.go(id);
  });
}
