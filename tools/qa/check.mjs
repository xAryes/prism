// Prism page check: loads every page in the installed Chrome at a few screen widths and reports page errors,
// failed requests, sideways overflow and how busy the browser is. Read-only (GET pages only), one page at a time.
//   once:        npm install
//   run:         node tools/qa/check.mjs [port=3800] [widths=1280,1440,1920] [pages=/markets,/tape,...] [at once=3]
//                the same in Safari's engine: ENGINE=webkit node tools/qa/check.mjs …   (it does not say how busy it is)
import { launch, engine } from './browser.mjs';
import { PAGES as ALL } from './pages.mjs';
const port = process.argv[2] || '3800',
  widths = (process.argv[3] || '1280,1440,1920').split(',').map(Number),
  lanes = +process.argv[5] || 3;
const PAGES = process.argv[4]?.split(',') || ALL;
const replay = process.env.PRISM_DEMO_CHECK === '1';
// Some URLs and view IDs differ. A broken route can otherwise pass by showing Markets.
const views = {
  '/chart': 'coin',
  '/funding': 'carry',
  '/tape': 'flow',
  '/compare': 'assets',
  '/dexs': 'network',
  '/spot': 'markets',
  '/signals': 'screener',
};
const b = await launch(),
  jobs = widths.flatMap((w) => PAGES.map((p) => [w, p]));
let bad = 0,
  seen = 0;
const asked = jobs.length;
async function look(w, path) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } }),
    errs = [];
  await p.addInitScript(() => sessionStorage.setItem('sl:boot', '1')); // past the start screen, which waits for a click
  if (replay) {
    await p.route(/^https?:/, (route) => {
      if (new URL(route.request().url()).origin === 'http://localhost:' + port) return route.continue();
      errs.push('external request: ' + route.request().url());
      return route.abort();
    });
  }
  p.on('pageerror', (e) => errs.push(`error: ${e.message}`));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`says: ${m.text().slice(0, 160)}`);
  });
  p.on('response', (r) => {
    if (r.status() >= 400) errs.push(`${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`);
  });
  try {
    await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    if (replay) {
      await p.waitForFunction(
        () =>
          document.querySelector('#demo')?.innerText.includes('Demo: recorded on') &&
          /recorded|live|answering/i.test(document.querySelector('#venuesNow')?.innerText || '') &&
          document.querySelector('.view:not([hidden])')?.innerText.trim(),
        null,
        { timeout: 15000 },
      );
    }
    await p.waitForTimeout(replay ? 1200 : 6000);
    const cdp = !replay && engine === 'chrome' ? await p.context().newCDPSession(p) : null;
    await cdp?.send('Performance.enable');
    const m = async () =>
      !cdp ? {} : Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const a = await m();
    if (!replay) await p.waitForTimeout(4000);
    const c = await m();
    const o = await p.evaluate(() => ({
      page: document.documentElement.scrollWidth - innerWidth,
      view: [...document.querySelectorAll('.view')].find((v) => !v.hidden)?.id,
    }));
    if (replay && o.view !== 'view-' + (views[path] || path.split('/')[1])) errs.push('wrong page opened');
    const busy = Math.round(((c.TaskDuration - a.TaskDuration) / 4) * 100),
      flag = errs.length || o.page > 0 || busy > 60;
    if (flag) bad++;
    seen++;
    console.log(
      `${flag ? '✗' : '✓'} ${String(w).padEnd(5)} ${path.padEnd(13)} view=${o.view} overflow=${o.page}px cpu=${cdp ? `${busy}%` : '--'}${errs.length ? ` | ${[...new Set(errs)].slice(0, 3).join(' | ')}` : ''}`,
    );
  } catch (e) {
    bad++;
    console.log(`✗ ${w} ${path} ${e.message.split('\n')[0]} ${errs.slice(0, 3).join(' | ')}`);
  }
  await p.close();
}
await Promise.all(
  Array.from({ length: lanes }, async () => {
    while (jobs.length) await look(...jobs.shift());
  }),
);
await b.close();
// a check that looked at nothing is not a pass: it says how many pages it really read
const short = seen < asked;
console.log(`${seen} of ${asked} pages read, ${bad || short ? `${bad} problem(s)` : 'all clear'}`);
process.exit(bad || short ? 1 : 0);
