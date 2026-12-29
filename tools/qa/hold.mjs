// The menu of a chart, where an alert is set at a price: with the right button on a computer, with a finger held still on a phone. On the Chart page, an asset's
// page and an open row of Markets. A finger that drags opens nothing.
//   node tools/qa/hold.mjs [port=3800]          ENGINE=webkit node tools/qa/hold.mjs   (there the finger is played by events, not by the browser)
import { launch, engine } from './browser.mjs';
const port = process.argv[2] || '3800',
  b = await launch();
setTimeout(() => {
  console.log('stopped');
  process.exit(1);
}, 85_000).unref();
let bad = 0,
  told = 0;
const ok = (w, y, m) => {
  told++;
  if (!y) bad++;
  console.log(`${y ? '  ok ' : ' BAD '} ${engine} ${w}${y ? '' : ` ${JSON.stringify(m)}`}`);
};
const where = { '/chart': '.tv-chart', '/coin/SOL': '#coinChart', '/markets': '#xChartHost' };
async function run(u, phone) {
  const c = await b.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: phone ? 2 : 1,
  });
  await c.addInitScript(() => sessionStorage.setItem('sl:boot', '1'));
  const p = await c.newPage(),
    errs = [],
    name = `${phone ? 'phone' : 'computer'} ${u}`;
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}${u}`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(4500);
  if (u === '/markets') {
    await (phone ? p.locator('#mktBody tr').nth(1).tap() : p.locator('#mktBody tr').nth(1).click());
    await p.waitForTimeout(3500);
  }
  const el = p.locator(where[u]).first();
  await el.scrollIntoViewIfNeeded();
  const r = await el.boundingBox(),
    x = r.x + r.width * 0.4,
    y = r.y + r.height * 0.45,
    cdp = engine === 'chrome' ? await c.newCDPSession(p) : null;
  const seen = () =>
      p.evaluate(() => {
        const m = document.querySelector('#chartContext'),
          k = m.getBoundingClientRect();
        return m.hidden
          ? null
          : {
              add: document.querySelector('#chartContextAdd').textContent,
              inert: m.inert,
              on: k.left >= 0 && k.right <= innerWidth && k.top >= 0 && k.bottom <= innerHeight,
              h: Math.round(document.querySelector('#chartContextAdd').getBoundingClientRect().height),
            };
      }),
    alerts = () => p.evaluate(() => JSON.parse(localStorage.getItem('sl:alerts') || '[]').length);
  const touch = (type, pts) =>
    cdp
      ? cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
      : p.evaluate(
          ([type, pts, sel]) => {
            const e = document.elementFromPoint(...(window.__at = pts[0] || window.__at));
            e.dispatchEvent(
              new PointerEvent({ touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' }[type], {
                bubbles: true,
                pointerType: 'touch',
                isPrimary: true,
                clientX: window.__at[0],
                clientY: window.__at[1],
              }),
            );
          },
          [type, pts, where[u]],
        );
  if (phone) {
    await touch('touchStart', [[x, y]]);
    await p.waitForTimeout(150);
    for (let i = 1; i < 8; i++) {
      await touch('touchMove', [[x - i * 9, y]]);
      await p.waitForTimeout(30);
    }
    await p.waitForTimeout(600);
    const a = await seen();
    await touch('touchEnd', []);
    ok(`${name}: a finger that drags opens nothing`, !a, a);
    await p.waitForTimeout(300);
    await touch('touchStart', [[x, y]]);
    await p.waitForTimeout(720);
    const h = await seen();
    await touch('touchEnd', []);
    await p.waitForTimeout(200);
    const k = await seen();
    ok(`${name}: held still it opens the menu (${k?.add})`, h && h.inert && h.on && k && !k.inert && h.h >= 38, [h, k]);
    if (k) {
      await p.locator('#chartContextAdd').tap();
      await p.waitForTimeout(500);
      ok(`${name}: the alert is set`, (await alerts()) === 1 && !(await seen()), await alerts());
    }
    if (u === '/coin/SOL') {
      await p.evaluate(() => scrollTo(0, 0));
      await p.locator('[data-alerts]:visible').first().tap();
      await p.waitForTimeout(400);
      ok(`${name}: no "Desktop" switch`, await p.evaluate(() => document.querySelector('#alNotify').hidden));
    }
  } else {
    await p.mouse.click(x, y, { button: 'right' });
    await p.waitForTimeout(250);
    const k = await seen();
    ok(`${name}: right click opens the menu (${k?.add})`, k && k.on && !k.inert, k);
    if (k) {
      await p.click('#chartContextAdd');
      await p.waitForTimeout(500);
      ok(`${name}: the alert is set`, (await alerts()) === 1 && !(await seen()), await alerts());
    }
    if (u === '/coin/SOL') {
      await p.locator('[data-alerts]:visible').first().click();
      await p.waitForTimeout(400);
      ok(`${name}: the "Desktop" switch stays`, await p.evaluate(() => !document.querySelector('#alNotify').hidden));
    }
  }
  ok(`${name}: no error`, !errs.length, errs);
  await c.close();
}
const jobs = Object.keys(where).flatMap((u) => [
  [u, false],
  [u, true],
]);
await Promise.all(
  [1, 2, 3].map(async () => {
    while (jobs.length) await run(...jobs.shift());
  }),
);
console.log(
  bad ? `${bad} wrong of ${told}` : `${engine}: ${told} checks, ${told ? 'all clear' : 'nothing was looked at'}`,
);
await b.close();
process.exit(bad || !told ? 1 : 0);
