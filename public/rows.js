// The keyboard in the tables whose rows open on a click. A table is one stop of Tab: ↑ and ↓ move in it, Enter does what a click does.
// Nothing is written on the rows and nothing runs until a table has the focus, so a long table costs what it did: the body of the table takes
// the focus and hands it to a row. When the page draws the row again, or moves it, the focus follows it.
const LISTS = [
  ['#mktBody', 'tr.mrow'],
  ['#stkBody', 'tr[data-b]'],
  ['#carryBody', 'tr[data-k]'],
  ['#plBody', 'tr.mrow[data-k]'],
  ['#coinVenBody', 'tr.mrow[data-k]'],
  ['#assetBody', 'tr[data-b]'],
  ['#scrBody', 'tr[data-b]'],
  ['#psTable tbody', 'tr[data-b]'],
  ['#psWhales', '.wr[data-a]'],
  ['#pwRows', '.pw-r[data-b]'],
  ['#stkCal', '.cal-r[data-b]'],
  ['#wlBody', '.wl-row'],
  ['#crBody', '[data-k]'],
];
export function createRows(root = document) {
  let now = null; // { box, sel, row, key, i, see }
  const keyOf = (r) => r._id || r.dataset.k || r.dataset.b || r.dataset.a || '',
    all = (L) => [...L.box.querySelectorAll(L.sel)].filter((r) => r.offsetHeight);
  function to(row, scroll = true) {
    if (!row || !now) return;
    now.row = row;
    now.key = keyOf(row);
    now.i = all(now).indexOf(row);
    row.tabIndex = -1;
    row.focus({ preventScroll: !scroll, focusVisible: true });
  }
  /** the page drew its rows again: the same one, or the one now in its place */
  const back = () => {
    const at = root.activeElement;
    if (!now || (at && at !== root.body && at !== now.box)) return;
    const l = all(now);
    to(l.find((r) => keyOf(r) === now.key) || l[Math.min(now.i, l.length - 1)], false);
  };
  function leave() {
    if (!now) return;
    now.see.disconnect();
    now.box.tabIndex = 0; // the row itself can still be given the focus back, by Help when it closes
    now = null;
  }
  function enter(box, sel, given) {
    leave();
    const see = new MutationObserver(back);
    now = { box, sel, row: null, key: box._at || '', i: 0, see };
    const l = all(now),
      top = box.closest('.tablecard, .page')?.getBoundingClientRect().top || 0,
      row = given || l.find((r) => keyOf(r) === now.key) || l.find((r) => r.getBoundingClientRect().top >= top) || l[0];
    if (!row) return leave();
    box.tabIndex = -1; // or Shift+Tab from a row would come back to it
    see.observe(box, { childList: true, subtree: box.tagName !== 'TBODY' });
    if (!given) return to(row);
    Object.assign(now, { row, key: keyOf(row), i: l.indexOf(row) });
  }
  for (const [at, sel] of LISTS) {
    const box = root.querySelector(at);
    if (!box) continue;
    box.tabIndex = 0;
    box.classList.add('rows');
    box.addEventListener('focusin', (e) => {
      if (e.target === box) enter(box, sel);
      else if (!now && e.target.matches(sel)) enter(box, sel, e.target);
    });
    box.addEventListener('focusout', (e) => {
      if (!now || now.box !== box || !e.relatedTarget) return; // a row drawn again leaves without naming who comes next
      if (box.contains(e.relatedTarget) && e.relatedTarget.matches(sel)) return;
      box._at = now.key;
      leave();
    });
    box.addEventListener('keydown', (e) => {
      if (!now || e.target !== now.row || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 12, PageUp: -12 }[e.key];
      if (!step && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      if (!step) return now.row.click();
      const l = all(now),
        i = l.indexOf(now.row);
      to(l[Math.max(0, Math.min(l.length - 1, i + step))]);
    });
  }
  // a click elsewhere ends it: the focus is on the body of the page then, and nobody is told
  root.addEventListener('pointerdown', (e) => {
    if (now && !now.box.contains(e.target)) leave();
  });
}
