// The picture shown when someone pastes a Prism link (public/og.jpg, 1200x630), made from a real capture of the app.
//   node tools/og/make.mjs [port=3800] [page=/funding] [out=public/og.jpg]      needs Prism running on that port and the headless Chrome of tools/qa
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open } from '../qa/page.mjs';
import { VENUES } from '../../public/format.js';
const port = +(process.argv[2] || 3800),
  view = process.argv[3] || '/funding',
  out = process.argv[4] || fileURLToPath(new URL('../../public/og.jpg', import.meta.url));
const { p, ctx, errs, done } = await open(view, {
  w: 1360,
  h: 765,
  port,
  wait: 9000,
  max: 55,
  before: (c) => c.addInitScript(() => sessionStorage.setItem('sl:boot', '1')),
});
await p.mouse.move(2, 760);
const shot = (await p.screenshot({ type: 'png' })).toString('base64');
const mark = await p.evaluate(() => document.querySelector('#brandName svg').outerHTML),
  logos = VENUES.map(([id]) => id);
const icons = Object.fromEntries(
  fs.readdirSync(new URL('../../public/venues/', import.meta.url)).map((f) => [f.split('.')[0], `/venues/${f}`]),
);
const html = `<!doctype html><meta charset="utf-8"><style>@font-face { font-family: 'Instrument Sans'; src: url('/fonts/InstrumentSans-Variable.woff2') format('woff2'); font-weight: 400 700; }
  html, body { margin: 0; background: #000; overflow: hidden; } #og { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #000; color: #f2f2f2; font-family: 'Instrument Sans', sans-serif; }
  .top { position: absolute; left: 56px; right: 56px; top: 44px; display: flex; align-items: center; } .b { display: flex; align-items: center; gap: 12px; font-size: 30px; font-weight: 500; letter-spacing: -.02em; } .b svg { width: 34px; height: 34px; }
  .v { margin-left: auto; display: flex; gap: 10px; } .v img { width: 34px; height: 34px; border-radius: 8px; display: block; box-shadow: 0 0 0 1px rgba(255,255,255,.1); }
  h1 { position: absolute; left: 56px; top: 104px; margin: 0; font-size: 66px; line-height: 1.02; font-weight: 500; letter-spacing: -.035em; }
  .s { position: absolute; left: 56px; top: 212px; right: 56px; height: 560px; border-radius: 12px 0 0 0; box-shadow: 0 0 0 1px rgba(255,255,255,.14); right: -40px; background: url(data:image/png;base64,${shot}) 0 0 / 1184px auto no-repeat; }
</style><div id="og"><div class="top"><div class="b">${mark}<span>Prism</span></div><div class="v">${logos
  .filter((v) => icons[v])
  .map((v) => `<img src="${icons[v]}" alt="">`)
  .join('')}</div></div><h1>The best perp DEXs, one screen.</h1><div class="s"></div></div>`;
const q = await ctx.newPage();
await q.setViewportSize({ width: 1200, height: 630 });
await q.route('**/__og', (r) => r.fulfill({ contentType: 'text/html', body: html }));
await q.goto(`http://localhost:${port}/__og`);
await q.evaluate(() => document.fonts.ready);
await q.waitForTimeout(400);
fs.writeFileSync(out, await q.screenshot({ type: 'jpeg', quality: 90 }));
console.log(out, `${Math.round(fs.statSync(out).size / 1024)} KB`, errs);
await done();
process.exit();
