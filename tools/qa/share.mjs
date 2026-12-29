// The buttons of the share menu: post on X, copy, download, the handle; then with the clipboard refused, then on a phone. Nothing leaves this machine: X is played
// by the test. Safari is the strict one (it copies and opens a window only inside the click): run it in both.
//   node tools/qa/share.mjs [port=3800] [page=/funding]          ENGINE=webkit node tools/qa/share.mjs
import { launch, engine } from './browser.mjs';
const port = process.argv[2] || '3800',
  path = process.argv[3] || '/funding',
  b = await launch();
setTimeout(() => {
  console.log('stopped');
  b.close().finally(() => process.exit(1));
}, 85_000).unref();
let bad = 0,
  told = 0;
const ok = (w, y, m) => {
  told++;
  if (!y) bad++;
  console.log(`${y ? '  ok ' : ' BAD '} ${engine} ${w}${y ? '' : ` ${JSON.stringify(m)}`}`);
};
async function page(o, stub) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...o }),
    asked = [];
  if (engine === 'chrome') await c.grantPermissions(['clipboard-read', 'clipboard-write']);
  await c.route(
    (u) => /^https?:/.test(u.protocol) && !['localhost', '127.0.0.1'].includes(u.hostname),
    (r) => {
      asked.push(r.request().url());
      r.fulfill({ body: 'x', contentType: 'text/html' });
    },
  );
  await c.route('**/api/link', (r) => r.fulfill({ json: { url: 'https://prism.example' } }));
  await c.addInitScript(() => sessionStorage.setItem('sl:boot', '1'));
  if (stub) await c.addInitScript(stub);
  const p = await c.newPage(),
    errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  const menu = async () => {
      await p.locator('#topShare').click();
      await p.waitForFunction(
        () => {
          const m = document.querySelector('#shareMenu');
          return m && !m.hidden && m.querySelector('img')?.naturalWidth > 0;
        },
        null,
        { timeout: 15_000 },
      );
    },
    toast = () =>
      p
        .waitForFunction(() => document.querySelector('.toast')?.innerText, null, { timeout: 6000 })
        .then(
          (h) => h.jsonValue(),
          () => null,
        ),
    clear = () => p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  return { c, p, asked, errs, menu, toast, clear };
}
{
  const { c, p, asked, errs, menu, toast, clear } = await page({});
  await menu();
  ok('the first button', (await p.locator('#shareMenu [data-a="x"]').innerText()) === 'Post on X');
  const pop = c.waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await p.locator('#shareMenu [data-a="x"]').click();
  const w = await pop;
  await w?.waitForTimeout(400);
  const u = asked.find((x) => /x\.com\/intent\/post/.test(x));
  ok(
    'post: X opens with the words',
    !!w && /via%20Prism%20by%20%40onraxyz%20https%3A%2F%2Fprism\.example/.test(u || ''),
    u || 'no window',
  );
  const t = await toast();
  ok('post: it says what to do', t === 'Image copied: paste it into the post', t);
  await w?.close();
  await clear();
  await p.bringToFront();
  await p.evaluate(() => {
    const x = document.createElement('button');
    x.id = 'qaRead';
    x.style.cssText = 'position:fixed;left:10px;top:60px;z-index:999;width:60px;height:30px';
    x.onclick = async () => {
      try {
        const l = await navigator.clipboard.read();
        const f = await l[0].getType('image/png'),
          i = await createImageBitmap(f);
        window.__clip = `${l[0].types} ${i.width}x${i.height}`;
      } catch (e) {
        window.__clip = `${e.name}: ${e.message}`;
      }
    };
    document.body.append(x);
  });
  await p.click('#qaRead');
  const clip = await p
    .waitForFunction(() => window.__clip, null, { timeout: 6000 })
    .then(
      (h) => h.jsonValue(),
      () => 'no answer',
    );
  if (engine === 'chrome') ok(`the clipboard holds the picture (${clip})`, /image\/png.* 3200x1800/.test(clip), clip);
  await p.evaluate(() => document.querySelector('#qaRead').remove());
  await menu();
  await p.locator('#shareMenu [data-a="copy"]').click();
  const t2 = await toast();
  ok('copy image', t2 === 'Image copied', t2);
  await clear();
  await menu();
  const d = p.waitForEvent('download', { timeout: 6000 }).catch(() => null);
  await p.locator('#shareMenu [data-a="dl"]').click();
  const f = await d;
  ok('download', /^prism-.+\.jpg$/.test(f?.suggestedFilename() || ''), f?.suggestedFilename() || 'nothing');
  const t3 = await toast();
  ok('download: it says so', t3 === 'Image downloaded', t3);
  await clear();
  await menu();
  await p.fill('#shHandle', 'somebody');
  await p.waitForTimeout(500);
  ok(
    'a handle redraws the picture',
    await p.evaluate(() => document.querySelector('#shareMenu img').naturalWidth === 3200),
  );
  ok('no error', !errs.length, errs);
  await c.close();
}
{
  const { c, p, asked, menu, toast, errs } = await page({}, () => {
    navigator.clipboard.write = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await menu();
  const d = p.waitForEvent('download', { timeout: 6000 }).catch(() => null),
    pop = c.waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await p.locator('#shareMenu [data-a="x"]').click();
  const f = await d,
    w = await pop,
    t = await toast();
  ok(
    'clipboard refused: the picture is downloaded, X opens, and it says so',
    !!f && !!w && t === 'Image downloaded: add it to the post',
    [!!f, !!w, t],
  );
  ok('  no error', !errs.length, errs);
  await c.close();
}
{
  const { c, p, asked, menu, errs } = await page(
    { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    () => {
      navigator.canShare = (d) => d.files?.[0] instanceof File;
      navigator.share = async (d) => {
        window.__shared = {
          type: d.files[0].type,
          name: d.files[0].name,
          kb: Math.round(d.files[0].size / 1024),
          text: d.text,
          now: navigator.userActivation?.isActive,
        };
      };
    },
  );
  await menu();
  const first = await p.locator('#shareMenu [data-a="x"]').innerText();
  await p.locator('#shareMenu [data-a="x"]').tap();
  await p.waitForTimeout(700);
  const s = await p.evaluate(() => window.__shared);
  ok(
    `phone: "Share" gives the sheet the picture and the words (${s?.kb} KB)`,
    first === 'Share' &&
      s?.type === 'image/jpeg' &&
      s.kb < 5000 &&
      s.kb > 100 &&
      /@onraxyz/.test(s.text) &&
      s.now &&
      !asked.some((x) => /x\.com/.test(x)),
    [first, s, asked],
  );
  ok('  no error', !errs.length, errs);
  await c.close();
}
console.log(
  bad ? `${bad} wrong of ${told}` : `${engine}: ${told} checks, ${told ? 'all clear' : 'nothing was looked at'}`,
);
await b.close();
process.exit(bad || !told ? 1 : 0);
