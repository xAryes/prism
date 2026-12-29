// Many tabs of Prism in one browser, over plain HTTP: every one must get its live data and an answer to what it asks. A browser keeps six connections
// to a host for all its tabs; when the live stream held one of them, the seventh tab stopped them all.
//   node tools/qa/tabs.mjs [port=3800] [tabs=9]
import { launch } from './browser.mjs';
const port = process.argv[2] || '3800',
  many = +(process.argv[3] || 9),
  PAGES = [
    '/coin/SOL',
    '/coin/BTC',
    '/markets',
    '/coin/ETH',
    '/stocks',
    '/coin/NVDA',
    '/funding',
    '/coin/HYPE',
    '/spot',
    '/chart',
    '/dexs',
    '/signals',
  ];
const b = await launch(),
  tabs = [];
let bad = 0;
setTimeout(() => {
  console.log('stopped after 80 s');
  b.close().finally(() => process.exit(1));
}, 80_000).unref();
const c = await b.newContext({ viewport: { width: 1200, height: 800 } });
await c.addInitScript(() => sessionStorage.setItem('sl:boot', '1'));
const say = (ok, what) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
for (let i = 0; i < many; i++) {
  const path = PAGES[i % PAGES.length],
    p = await c.newPage(),
    t = Date.now(),
    open = await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'commit', timeout: 10_000 }).then(
      () => true,
      () => false,
    );
  const live =
    open &&
    (await p
      .waitForFunction(() => /\$\d/.test(document.body.innerText) && document.body.innerText.length > 900, null, {
        timeout: 10_000,
        polling: 100,
      })
      .then(
        () => true,
        () => false,
      ));
  say(live, `tab ${i + 1}, ${path}: ${live ? `there after ${Date.now() - t} ms` : open ? 'empty' : 'did not open'}`);
  tabs.push([path, p]);
  if (!open) break;
}
for (const [i, [path, p]] of tabs.entries()) {
  const r = await Promise.race([
    p.evaluate(() =>
      fetch('/api/health', { signal: AbortSignal.timeout(5000) }).then(
        (x) => x.status,
        () => 0,
      ),
    ),
    new Promise((x) => setTimeout(() => x(0), 7000)),
  ]);
  say(r === 200, `tab ${i + 1}, ${path}, with all of them open: ${r === 200 ? 'answered' : 'no answer'}`);
  if (r !== 200) break;
}
console.log(bad ? `${bad} FAIL` : 'all ok');
await b.close();
process.exit(bad ? 1 : 0);
