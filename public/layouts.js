// Charts kept under a name: "majors" brings back the same charts, each on its timeframe. Kept in this browser.
import { stored } from './format.js';
export const KEY = 'sl:layouts',
  MOST = 12,
  TF = /^(1m|3m|5m|15m|30m|1h|2h|4h|12h|1d|1w)$/; // those of chart.js
const MARKET = /^[a-z0-9_-]{2,24}:[\w.:/@-]{1,48}$/i;
/** a name as it can be kept and shown: short, and nothing that means something in a page */
export const nameOf = (t) =>
  String(t ?? '')
    .replace(/[<>"'`&\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
/** what is kept of a list, whoever wrote it: names once, one to four charts that name a market */
export function clean(list) {
  const seen = new Set(),
    out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const n = nameOf(x?.n),
      p = (Array.isArray(x?.p) ? x.p : [])
        .filter((c) => MARKET.test(c?.k) && TF.test(c?.tf))
        .slice(0, 4)
        .map((c) => ({ k: c.k, tf: c.tf, ...(c.all === true ? { all: true } : {}) })); // all: one chart of every DEX
    if (!n || !p.length || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push({ n, fit: x.fit === true, p });
  }
  return out.slice(0, MOST);
}
/** the list with these charts under that name: one of that name is replaced where it stands */
export function withOne(list, name, panes, fit = false) {
  const [one] = clean([{ n: name, p: panes, fit }]);
  if (!one) return list;
  const i = list.findIndex((x) => x.n.toLowerCase() === one.n.toLowerCase());
  return i < 0 ? clean([one, ...list]) : list.map((x, j) => (j === i ? one : x));
}
export const readLayouts = () => clean(stored(KEY, []));

/** the part of the layout menu that holds them. o: { now(): { panes, fit }, put(layout), esc, ic, say(text) } */
export function createLayouts({ now, put, esc, ic, say }) {
  let box = null;
  const save = (l) => localStorage.setItem(KEY, JSON.stringify(l));
  function draw() {
    const l = readLayouts();
    box.innerHTML =
      `<div class="mnh">Your layouts</div>` +
      l
        .map(
          (x, i) =>
            `<div class="ly"><button type="button" data-put="${i}"><span>${esc(x.n)}<small>${esc(x.p.map((c) => c.k.split(':').pop()).join(', '))}</small></span></button><button type="button" class="ly-x" data-drop="${i}" aria-label="Forget ${esc(x.n)}">${ic('x')}</button></div>`,
        )
        .join('') +
      `<form class="ly-f"><input class="field" name="n" maxlength="24" placeholder="Name these charts" aria-label="A name for the charts on screen" autocomplete="off" spellcheck="false"><button type="submit" class="pillbtn">Save</button></form>`;
  }
  return {
    list: readLayouts,
    /** menu: the layout menu, which opens with `button` */
    mount(menu, button) {
      box = document.createElement('div');
      box.className = 'lys';
      menu.append(box);
      draw();
      button.addEventListener('click', draw, true); // another tab may have changed the list
      box.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target.elements.n,
          n = nameOf(f.value),
          { panes, fit } = now();
        if (!n) return f.focus();
        save(withOne(readLayouts(), n, panes, fit));
        draw();
        say(`Saved as ${n}`);
      });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-put], [data-drop]');
        if (!b) return;
        e.stopPropagation();
        const l = readLayouts(),
          x = l[+(b.dataset.put ?? b.dataset.drop)];
        if (!x) return draw();
        if (b.dataset.put != null) return put(x);
        save(l.filter((y) => y !== x));
        draw();
        box.querySelector('input').focus();
      });
    },
  };
}
