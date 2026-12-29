// One Prism page in headless Chrome, for interaction tests. Chat posts and /go venue links are blocked.
//   const { p, errs, shot, done } = await open('/chart', { w: 1440, h: 810, port: 3800, theme: 'dark', store: { 'sl:alerts': '[]' }, touch: false, scale: 1, tz: 'UTC' });   (PORT=3821 in the environment changes the default)
import { launch } from './browser.mjs';
export async function open(
  path = '/',
  {
    w = 1440,
    h = 810,
    port = +(process.env.PORT || 3800),
    theme = 'dark',
    store = {},
    touch = false,
    wait = 5000,
    max = 70,
    permissions = [],
    before = null,
    boot = false,
    scale = 1,
    tz = undefined,
  } = {},
) {
  const b = await launch();
  // never leave a browser behind: a stuck test closes it and stops after `max` seconds
  setTimeout(async () => {
    console.log(`stopped after ${max} s`);
    await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]);
    process.exit(1);
  }, max * 1000).unref();
  const ctx = await b.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: scale,
    timezoneId: tz,
    hasTouch: touch,
    isMobile: touch,
    permissions,
  });
  await ctx.addInitScript(
    (s) => {
      if (localStorage.qa) return;
      localStorage.qa = 1;
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    },
    { 'sl:theme': theme, ...store },
  );
  await ctx.route(
    (u) =>
      u.pathname.startsWith('/go/') ||
      (/^https?:/.test(u.protocol) && !['localhost', '127.0.0.1'].includes(u.hostname)),
    (r) => r.abort(),
  ); // a blob: is a picture the page made itself
  await ctx.route('**/api/chat**', (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  if (before) await before(ctx); // extra routes or scripts for one test
  if (!boot) await ctx.addInitScript(() => sessionStorage.setItem('sl:boot', '1')); // the start screen waits for a click: a test goes straight in, unless it is about it
  const p = await ctx.newPage(),
    errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('response', (r) => {
    if (r.status() >= 500) errs.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  await p.goto(`http://localhost:${port}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  p.setDefaultTimeout(20000);
  // the data server can take 15 s when the machine is busy: wait for the first markets, then `wait` ms
  await p
    .waitForFunction(() => /live|answering/.test(document.querySelector('#venuesNow b')?.textContent || ''), null, {
      timeout: 40000,
    })
    .catch(() => errs.push('no data after 40 s'));
  await p.waitForTimeout(wait);
  return {
    p,
    ctx,
    errs,
    shot: (f, o = {}) => p.screenshot({ path: f, ...o }),
    done: () => Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]),
  };
}
