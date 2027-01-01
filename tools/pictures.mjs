// The pictures of the documentation, taken from a running Prism that has been up for an hour or so: before that, "usual" is still empty.
//   node tools/pictures.mjs [port=3800] [names, all of them if none: markets,phones]
// social.jpg is what a link to the repository shows: GitHub wants 1280 × 640 and under 1 MB, and takes it by hand (Settings, Social preview).
import fs from 'node:fs';
import { open } from './qa/page.mjs';
const port = +(process.argv[2] || 3800),
  only = (process.argv[3] || '').split(',').filter(Boolean),
  OUT = new URL('../docs/pictures/', import.meta.url),
  DESK = { w: 1440, h: 900, scale: 1.5 },
  PHONE = { w: 390, h: 844, scale: 2, touch: true },
  ALL = [
    ['markets', DESK, '/markets'],
    ['chart', DESK, '/coin/BTC'], // what "Chart" opens: one asset, its chart and what the DEXs say about it
    ['fullchart', DESK, '/chart?c=hyperliquid:BTC~1h'],
    ['whales', DESK, '/positions'],
    ['tape', DESK, '/tape'],
    ['funding', DESK, '/funding'],
    ['stocks', DESK, '/stocks'],
    ['start', { ...DESK, h: 600, boot: true, wait: 3000 }, '/'],
    ['phones', PHONE, '/markets', '/coin/SOL', '/when'],
    ['social', { ...DESK, w: 960, h: 480, scale: 8 / 3, boot: true, wait: 3000, dress: command, jpeg: 86 }, '/'],
  ].filter(([n]) => !only.length || only.includes(n));
fs.mkdirSync(OUT, { recursive: true });
/** The start screen with the line that runs Prism where its buttons are. */
function command() {
  const by = document.querySelector('.st-by');
  by.innerHTML = '<code>npx github:xAryes/prism</code>';
  by.parentElement.style.marginTop = '-16px';
  Object.assign(by.firstChild.style, {
    font: '500 17px var(--mono)',
    padding: '12px 18px',
    borderRadius: '10px',
    background: 'rgba(255, 255, 255, 0.08)',
    boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
    color: '#fff',
  });
}
/** On a busy machine the logos come after the figures: no picture is taken before those on the screen are there. */
const logos = () =>
  [...document.images].every(
    (i) => !i.offsetParent || i.getBoundingClientRect().top > innerHeight || (i.complete && i.naturalWidth > 0),
  );
/** Nor before the candles and the five figures are. */
const figures = () =>
  ![...document.querySelectorAll('.page, .tv')].some(
    (e) => e.offsetParent && /loading…|Reading the largest accounts/.test(e.innerText),
  );
/** PNGs side by side, as one WebP: a quarter of the weight. Several of them get round corners and nothing between them. */
const join = async ([srcs, gap, round, jpeg]) => {
  const all = await Promise.all(
      srcs.map(async (s) => {
        const i = new Image();
        i.src = `data:image/png;base64,${s}`;
        await i.decode();
        return i;
      }),
    ),
    c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = all.reduce((n, i) => n + i.naturalWidth, gap * (all.length - 1));
  c.height = all[0].naturalHeight;
  let x = 0;
  for (const i of all) {
    g.save();
    g.beginPath();
    g.roundRect(x, 0, i.naturalWidth, i.naturalHeight, round);
    g.clip();
    g.drawImage(i, x, 0);
    g.restore();
    x += i.naturalWidth + gap;
  }
  return c.toDataURL(jpeg ? 'image/jpeg' : 'image/webp', jpeg ? jpeg / 100 : 0.88).split(',')[1];
};
async function one([name, how, ...paths]) {
  const shots = [];
  let page;
  for (const path of paths) {
    await page?.done();
    page = await open(path, { wait: 5000, tz: 'UTC', ...how, port, store: { 'sl:ui': '{"tour":1}' } });
    await page.p.mouse.move(2, how.h - 2);
    await page.p.waitForFunction(figures, null, { timeout: 40_000 }).catch(() => console.log(`${name}: still loading`));
    await page.p.waitForTimeout(1500);
    await page.p
      .waitForFunction(logos, null, { timeout: 30_000 })
      .catch(() => console.log(`${name}: a logo is missing`));
    if (how.dress) await page.p.evaluate(how.dress);
    shots.push((await page.p.screenshot({ type: 'png' })).toString('base64'));
    if (page.errs.length) console.log(name, ...page.errs);
  }
  const many = shots.length > 1,
    picture = await (await page.ctx.newPage()).evaluate(join, [shots, many ? 48 : 0, many ? 44 : 0, how.jpeg]),
    as = `${name}.${how.jpeg ? 'jpg' : 'webp'}`,
    file = new URL(as, OUT);
  fs.writeFileSync(file, Buffer.from(picture, 'base64'));
  console.log(as, `${Math.round(fs.statSync(file).size / 1024)} KB`);
  await page.done();
}
// two browsers at once: more would slow the pages down
const rest = [...ALL];
await Promise.all(
  [0, 1].map(async () => {
    for (let x; (x = rest.shift());) await one(x);
  }),
);
process.exit();
