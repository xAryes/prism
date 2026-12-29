// Words and figures cut at the side: every text of every page, one screen after the other, against the edges of its box and of the window.
// A sentence that ends with "…" is fine, a name, a figure or a label (14 letters at most) is not; a line that scrolls sideways on a phone is fine.   node tools/qa/cut.mjs [port=3800] [widths=1440,1280] [theme=dark] [pages]
import { launch } from './browser.mjs';
import { PAGES } from './pages.mjs';
const [port = '3800', widths = '1440,1280', theme = 'dark', pages = PAGES.join(',')] = process.argv.slice(2);
const b = await launch();
setTimeout(() => {
  console.log('stopped after 100 s');
  b.close().finally(() => process.exit(1));
}, 100_000).unref();
const jobs = widths.split(',').flatMap((w) => pages.split(',').map((u) => [+w, u]));
let bad = 0,
  texts = 0,
  seen = 0;
const look = () => {
  const out = new Map(),
    W = document.documentElement.clientWidth,
    tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n,
    read = 0;
  while ((n = tw.nextNode())) {
    if (!n.data.trim() || !n.parentElement?.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      continue;
    const R = document.createRange();
    R.selectNodeContents(n);
    const r = R.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
    read++;
    let l = 0,
      h = W,
      t = 0,
      f = innerHeight,
      dots = false,
      swipe = false,
      shut = false,
      short = '';
    for (let e = n.parentElement; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') {
        dots = true;
        const t = e.innerText.trim();
        if (e.scrollWidth > e.clientWidth + 1 && t.length <= 14)
          short = `${t}…: ${e.clientWidth} of ${e.scrollWidth} px`;
      }
      if (s.overflowX !== 'visible') {
        const q = e.getBoundingClientRect();
        l = Math.max(l, q.left);
        if (q.right < h) {
          h = q.right;
          shut = !/auto|scroll/.test(s.overflowX);
        }
        if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) swipe = true;
      }
      if (s.overflowY !== 'visible') {
        const q = e.getBoundingClientRect();
        t = Math.max(t, q.top);
        f = Math.min(f, q.bottom);
      }
      if (s.position === 'fixed') break;
    }
    if (short && r.bottom > t + 1 && r.top < f - 1 && r.left < h - 1 && r.right > l + 1) {
      const e = n.parentElement,
        k = `${e.closest('[id]')?.id || ''} ${e.tagName.toLowerCase()} shortened`,
        o = out.get(k) || { n: 0, t: short };
      o.n++;
      out.set(k, o);
      continue;
    }
    if (dots || (swipe && W < 760) || r.bottom <= t + 1 || r.top >= f - 1) continue;
    const seen = Math.min(r.right, h) - Math.max(r.left, l);
    if (seen >= r.width - 1.5 || (seen <= 1 && !(shut && r.left >= h - 1 && n.parentElement.closest('td, th'))))
      continue; // whole, or out of sight; but a column nobody can scroll to is lost
    const e = n.parentElement,
      id = e.closest('[id]')?.id || '',
      k = `${id} ${e.tagName.toLowerCase()}.${(e.className?.baseVal ?? e.className ?? '').toString().split(' ')[0]}`,
      o = out.get(k) || { n: 0, t: `${n.data.trim().slice(0, 40)}: ${seen.toFixed(0)} of ${r.width.toFixed(0)} px` };
    o.n++;
    out.set(k, o);
  }
  return {
    read,
    cut: [...out].map(([k, o]) => [k, `${k} ×${o.n} “${o.t}”`]),
    left: document.scrollingElement.scrollHeight - innerHeight - scrollY,
  };
};
/** The page read from its top to its end: on a phone or a portrait screen most of it is below the first screen. */
async function readAll(p) {
  const cut = new Map();
  let read = 0;
  for (let i = 0; i < 16; i++) {
    const r = await p.evaluate(look);
    read += r.read;
    for (const [k, t] of r.cut) if (!cut.has(k)) cut.set(k, t);
    if (r.left < 8) break;
    await p.evaluate(() => scrollBy(0, innerHeight * 0.85));
    await p.waitForTimeout(350);
  }
  return { read, cut: [...cut.values()] };
}
const one = async () => {
  for (let j; (j = jobs.shift());) {
    const [w, u] = j,
      c = await b.newContext({
        viewport: { width: w, height: w < 700 ? 844 : 900 },
        hasTouch: w < 700,
        isMobile: w < 700,
        colorScheme: theme,
      });
    await c.addInitScript((t) => {
      sessionStorage.setItem('sl:boot', '1');
      localStorage.setItem('sl:theme', t);
    }, theme);
    await c.route(
      (x) => x.pathname.startsWith('/go/') || !['localhost', '127.0.0.1'].includes(x.hostname),
      (r) => r.abort(),
    );
    const p = await c.newPage();
    await p.goto(`http://localhost:${port}${u}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(4500);
    const { read, cut: r } = await readAll(p);
    texts += read;
    seen++;
    if (read < 40) {
      bad++;
      console.log(`${w} ${u}: only ${read} texts on screen`);
    }
    if (r.length) {
      bad += r.length;
      console.log(`${w} ${u}\n   ${r.join('\n   ')}`);
    }
    await c.close();
  }
};
await Promise.all([one(), one(), one()]);
console.log(`${bad ? `${bad} to look at` : 'PASS: nothing is cut'} (${texts} texts read on ${seen} pages)`);
await b.close();
process.exit(bad ? 1 : 0);
