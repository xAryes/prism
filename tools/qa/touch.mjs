// Two texts printed one over the other: every text of the first screen against its neighbours, at each size. A menu or a sticky head that covers a text on purpose is fine.
//   node tools/qa/touch.mjs [port=3800] [sizes=1600,1280,768x1024,390x844] [theme=dark] [pages, with a button to press first after a |: '/funding,/map|button[data-v="net"]']
import { launch } from './browser.mjs';
import { PAGES } from './pages.mjs';
const [port = '3800', sizes = '1600,1280,768x1024,390x844', theme = 'dark', pages = PAGES.join(',')] =
  process.argv.slice(2);
const b = await launch();
setTimeout(() => {
  console.log('stopped after 170 s');
  b.close().finally(() => process.exit(1));
}, 170_000).unref();
const jobs = sizes.split(',').flatMap((s) => pages.split(',').map((u) => [s, ...u.split('|')]));
let bad = 0,
  texts = 0,
  seen = 0;
const look = () => {
  const all = [],
    out = new Set(),
    tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  /** What is left of a text once the boxes around it have cut it. */
  const whole = (el, q) => {
    let { left, right, top, bottom } = q;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.position === 'fixed') break;
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const r = e.getBoundingClientRect();
      left = Math.max(left, r.left);
      right = Math.min(right, r.right);
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
    }
    return right - left > 1 && bottom - top > 4 ? { left, right, top, bottom } : null;
  };
  /** Something with a colour of its own lies between the reader and this text. */
  const covered = (el, top) => {
    for (let e = top; e && !e.contains(el); e = e.parentElement)
      if (!/rgba\(.*, 0\)|transparent/.test(getComputedStyle(e).backgroundColor)) return true;
    return false;
  };
  while (tw.nextNode()) {
    const n = tw.currentNode,
      el = n.parentElement;
    if (!n.data.trim() || !el?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const R = document.createRange();
    R.selectNodeContents(n);
    for (const q of R.getClientRects()) {
      if (q.width < 1 || q.bottom < 0 || q.top > innerHeight) continue;
      const r = whole(el, q);
      if (r) all.push({ el, t: n.data.trim().slice(0, 28), ...r });
    }
  }
  all.sort((a, z) => a.left - z.left);
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length && all[j].left < all[i].right - 0.5; j++) {
      const a = all[i],
        z = all[j],
        x = Math.min(a.right, z.right) - z.left,
        top = Math.max(a.top, z.top),
        y = Math.min(a.bottom, z.bottom) - top;
      if (x < 1.5 || y < 7) continue;
      const hit = document.elementFromPoint(z.left + x / 2, top + y / 2);
      if (hit && (covered(a.el, hit) || covered(z.el, hit))) continue;
      out.add(`“${a.t}” and “${z.t}”: ${x.toFixed(0)} px, at ${z.left.toFixed(0)}, ${z.top.toFixed(0)}`);
    }
  return { read: all.length, out: [...out] };
};
const one = async () => {
  for (let j; (j = jobs.shift());) {
    const [size, u, press] = j,
      [w, h = w < 700 ? 844 : 900] = size.split('x').map(Number),
      phone = w < 700,
      c = await b.newContext({
        viewport: { width: w, height: h },
        hasTouch: phone,
        isMobile: phone,
        colorScheme: theme,
      });
    await c.addInitScript((t) => {
      sessionStorage.setItem('sl:boot', '1');
      localStorage.setItem('sl:theme', t);
      localStorage.setItem('sl:ui', '{"tour":1}');
    }, theme);
    await c.route(
      (x) => x.pathname.startsWith('/go/') || !['localhost', '127.0.0.1'].includes(x.hostname),
      (r) => r.abort(),
    );
    const p = await c.newPage(),
      name = `${size} ${u}${press ? ` after ${press}` : ''}`;
    await p.goto(`http://localhost:${port}${u}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(4500);
    if (press) {
      await p.click(press, { timeout: 4000 }).catch(() => {
        bad++;
        console.log(`${name}: no such button`);
      });
      await p.waitForTimeout(900);
    }
    const r = await p.evaluate(look);
    texts += r.read;
    seen++;
    if (r.read < 40) {
      bad++;
      console.log(`${name}: only ${r.read} texts on screen`);
    }
    if (r.out.length) {
      bad += r.out.length;
      console.log(`${name}\n   ${r.out.slice(0, 8).join('\n   ')}`);
    }
    await c.close();
  }
};
await Promise.all([one(), one(), one()]);
console.log(`${bad ? `${bad} to look at` : 'PASS: no text over another'} (${texts} texts read on ${seen} pages)`);
await b.close();
process.exit(bad ? 1 : 0);
