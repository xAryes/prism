// Does every table fit its box? Opens each page at each size and prints how many pixels each table sticks out by. Three pages at a time in one browser.
//   node tools/qa/fit.mjs [port=3800] [sizes=390x844,768x1024,900x1200,1080x1920,1280x800] [theme=dark] [pages=markets,spot,...] [folder for captures]
import { launch } from './browser.mjs';
import { PAGES } from './pages.mjs';
const [
  ,
  ,
  port = '3800',
  sizes = '390x844,768x1024,900x1200,1080x1920,1280x800',
  theme = 'dark',
  list = PAGES.map((p) => p.slice(1)).join(','),
  out = '',
] = process.argv;
const b = await launch();
let bad = 0,
  seen = 0;
setTimeout(() => {
  console.log('stopped after 170 s');
  b.close().finally(() => process.exit(1));
}, 170_000).unref();
const ctx = {};
for (const s of sizes.split(',')) {
  const [w, h] = s.split('x').map(Number),
    t = w < 760;
  ctx[s] = await b.newContext({ viewport: { width: w, height: h }, hasTouch: t, isMobile: t });
  await ctx[s].addInitScript((th) => {
    localStorage.setItem('sl:theme', th);
    sessionStorage.setItem('sl:boot', '1');
  }, theme);
}
const jobs = sizes.split(',').flatMap((s) => list.split(',').map((v) => [s, v]));
async function look(s, v) {
  const p = await ctx[s].newPage();
  p.on('pageerror', (e) => {
    bad++;
    console.log('✗', s, v, e.message);
  });
  await p.goto(`http://localhost:${port}/${v}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await p.waitForTimeout(v.startsWith('coin') ? 5000 : 4000);
  const page = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (page > 0) {
    bad++;
    console.log('✗', s, v, `the page itself is ${page}px too wide`);
  }
  for (const x of await p.evaluate(() =>
    [...document.querySelectorAll('table')]
      .filter((t) => t.offsetWidth && t.offsetHeight)
      .map((t) => {
        let c = t.parentElement;
        while (c && getComputedStyle(c).overflowX === 'visible' && c !== document.body) c = c.parentElement;
        // a figure cut by its own cell, or lying over the next one
        const cut = [...t.querySelectorAll('tbody tr:nth-child(-n+12) > td.r, thead tr:last-child > th')]
          .filter((d) => d.offsetWidth && d.scrollWidth > d.clientWidth + 1)
          .map((d) => d.textContent.trim().slice(0, 24));
        // a panel that lets things out: the table goes on under its neighbour and nothing says so (the last column of Zones did it)
        let p = t.parentElement,
          out = 0;
        while (p && p !== c && getComputedStyle(p).overflowX === 'visible') {
          if (getComputedStyle(p).display !== 'contents')
            /* a box that is only there in the markup has no edges */ out = Math.max(
              out,
              Math.round(t.getBoundingClientRect().right - p.getBoundingClientRect().right),
            );
          p = p.parentElement;
        }
        return {
          name: t.id || t.closest('[id]')?.id || t.className,
          over: Math.max(c.scrollWidth - c.clientWidth, out),
          cut,
        };
      }),
  )) {
    seen++;
    if (x.over > 1 || x.cut.length) {
      bad++;
      console.log(
        '✗',
        s,
        v,
        x.name,
        x.over > 1 ? `${x.over}px too wide` : '',
        x.cut.length ? `cut: ${[...new Set(x.cut)].slice(0, 5).join(' | ')}` : '',
      );
    }
  }
  if (out) await p.screenshot({ path: `${out}/${v.replace('/', '-')}-${theme}-${s}.png` });
  await p.close();
}
await Promise.all(
  [0, 1, 2].map(async () => {
    while (jobs.length) await look(...jobs.shift());
  }),
);
await b.close();
console.log(bad ? `${bad} problem(s) in ${seen} tables` : `all ${seen} tables fit`);
process.exit(bad ? 1 : 0);
