// Every menu inside the pages, on a phone and a tablet: opened one by one, is it really on screen? A menu cut by the bar it sits in is open for the code
// and invisible for the person (the list behind Trade was, on phones).
//   node tools/qa/menus.mjs [port=3800] [sizes=390x800,360x700]          ENGINE=webkit in front for Safari's engine · ALL=1 lists the good ones too
import { launch, engine } from './browser.mjs';
import { PAGES } from './pages.mjs';
const port = process.argv[2] || '3800',
  sizes = (process.argv[3] || '390x800,360x700').split(',').map((s) => s.split('x').map(Number)),
  b = await launch();
let bad = 0,
  seen = 0;
await Promise.all(
  sizes.map(async ([w, h]) => {
    const c = await b.newContext({
        viewport: { width: w, height: h },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
      }),
      p = await c.newPage();
    p.on('pageerror', (e) => {
      bad++;
      console.log(' BAD', w, e.message);
    });
    await c.addInitScript(() => sessionStorage.setItem('sl:boot', '1'));
    for (const path of PAGES) {
      await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'domcontentloaded' });
      await p.waitForTimeout(/coin|chart/.test(path) ? 3500 : 1800);
      const n = await p.evaluate(
        () =>
          (window.qaMenus = [...document.querySelectorAll('.dd')].filter(
            (d) =>
              d.querySelector('button')?.getClientRects().length &&
              d.querySelector('.dd-menu') &&
              !d.closest('.top, header, nav'),
          )).length,
      );
      for (let i = 0; i < n; i++) {
        const r = await p.evaluate(async (i) => {
          const wait = (t) => new Promise((z) => setTimeout(z, t)),
            d = window.qaMenus[i],
            t = d.querySelector('button[data-trade]') || d.querySelector('button');
          if (!d.isConnected || !t) return null;
          t.scrollIntoView({ block: 'center', inline: 'nearest' });
          t.click();
          await wait(450);
          const m = d.querySelector('.dd-menu'),
            r = m.getBoundingClientRect(),
            name = (t.getAttribute('aria-label') || t.innerText || d.id || d.className).slice(0, 30),
            at = (x, y) => m.contains(document.elementFromPoint(x, y));
          const out = {
            name,
            box: [r.x, r.y, r.width, r.height].map(Math.round),
            open: r.width > 0,
            top: at(r.x + 12, r.y + 12),
            foot: at(r.x + r.width / 2, Math.min(innerHeight, r.bottom) - 12),
            inside: r.x >= -1 && r.right <= innerWidth + 1,
          };
          t.click();
          await wait(120);
          document.body.click();
          return out;
        }, i);
        if (!r) continue;
        seen++;
        const ok = r.open && r.top && r.foot && r.inside;
        if (!ok) bad++;
        if (!ok || process.env.ALL) console.log(ok ? '  ok ' : ' BAD ', engine, w, path, JSON.stringify(r));
      }
    }
    await c.close();
  }),
);
console.log(bad ? `${bad} wrong of ${seen}` : `${engine}: ${seen} menus, every one on screen`);
await b.close();
process.exit(bad ? 1 : 0);
