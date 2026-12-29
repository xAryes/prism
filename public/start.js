// The start screen, once per tab, while the app loads behind it. Each venue is a rib of glass in its own colour (three when there are few of them)
// that lights up when its feed answers, and the light is Bitcoin's last 24 hours. It stays, and keeps moving with the trades of every venue, until
// you click or press a key: then it all leaves as one line, the one under the header, and the page is there.
import { VENUES, px, pct } from '/format.js';
import { ic } from '/icons.js';
import { rgb } from '/light.js';
const root = document.documentElement,
  el = document.getElementById('boot'),
  RIBS = VENUES.length > 12 ? 1 : 3,
  $ = (s) => el.querySelector(s);
const hue = (hex) => {
  const [r, g, b] = rgb(hex),
    mx = Math.max(r, g, b),
    d = mx - Math.min(r, g, b);
  if (d < 24) return 400 - mx / 256;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const QUIET = [
  0.3, 0.34, 0.31, 0.38, 0.42, 0.4, 0.46, 0.44, 0.5, 0.48, 0.43, 0.47, 0.55, 0.6, 0.58, 0.52, 0.56, 0.63, 0.7, 0.66,
  0.72, 0.78, 0.74, 0.8,
]; // no price at hand (the server has just started): a plain rise and fall

function start() {
  const light = root.dataset.theme === 'light',
    ink = (v) => (light ? v[4] : v[2]),
    V = [...VENUES].sort((a, b) => hue(a[2]) - hue(b[2])),
    at = new Map(V.map((v, i) => [v[0], i])),
    still = matchMedia('(prefers-reduced-motion: reduce)').matches,
    t0 = performance.now();
  let day = [],
    known = [];
  try {
    ({ px: day = [], live: known = [] } = JSON.parse(document.getElementById('start-data')?.textContent || '{}'));
  } catch {
    /* the plain curve, and the feeds as the app hears of them */
  }
  const now = day.at(-1),
    ch = day.length > 8 ? now / day[0] - 1 : null,
    price = (p, c) => `BTC <b>${px(p)}</b> <span class="${c >= 0 ? 'up' : 'dn'}">${pct(c, 1)}</span> 24h`;
  el.style.animation = 'none'; // it is here to stay: the rule of index.html only clears the screen when this file never ran
  el.innerHTML = `<canvas></canvas><div class="st-mid"><div class="st-name"><svg viewBox="0 0 48 48" aria-hidden="true">${[...Array(6)].map((_, i) => `<path d="M24 7 L${6 + 6 * i + 0.5} 40 L${12 + 6 * i - 0.5} 40 Z" fill-opacity="${(0.35 + i * 0.13).toFixed(2)}"/>`).join('')}</svg>Prism</div><p>The best perp DEXs, one screen.</p>
    <div class="st-by"><button type="button" class="st-go">Open Prism</button><a href="https://x.com/onraxyz" target="_blank" rel="noopener" aria-label="@onraxyz on X">${ic('xlogo')}@onraxyz</a><a href="https://github.com/xAryes/prism" target="_blank" rel="noopener" aria-label="Prism on GitHub">${ic('github')}xAryes/prism</a></div></div>
    <div class="st-px">${ch == null ? '' : price(now, ch)}</div><div class="st-ex">${V.map((v) => `<span><img src="/venues/${v[3]}" alt=""><b>${v[1]}</b></span>`).join('')}</div>`;
  const cv = $('canvas'),
    W = innerWidth,
    H = innerHeight,
    cell = Math.max(2, Math.ceil(Math.sqrt((W * H) / 430_000))),
    w = Math.ceil(W / cell),
    h = Math.ceil(H / cell),
    marks = el.querySelectorAll('.st-ex span');
  cv.width = w;
  cv.height = h;
  cv.style.width = `${w * cell}px`;
  cv.style.height = `${h * cell}px`;
  const opt = {
    w,
    h,
    colours: V.flatMap((v) => Array(RIBS).fill(rgb(ink(v)))),
    line: day.length > 8 ? day : QUIET,
    light,
    head: Math.round((document.querySelector('.top')?.getBoundingClientRect().bottom || 52) / cell) - 1,
  };
  root.style.setProperty(
    '--spectrum',
    `linear-gradient(90deg, ${V.map((v, i) => `${ink(v)} ${(i / V.length) * 100}% ${((i + 1) / V.length) * 100}%`).join(', ')})`,
  );
  document.fonts
    ?.load("500 72px 'Instrument Sans'")
    .catch(() => {})
    .then(() => el.classList.add('in'));
  // the page behind is not reachable while this is in front of it
  const behind = [...document.body.children].filter((x) => x !== el && x.tagName !== 'SCRIPT' && !x.inert);
  behind.forEach((x) => {
    x.inert = true;
  });

  // the light: in a worker, else on the page's own thread. Without movement: one picture
  let send = () => {},
    kill = () => {};
  const ribs = (is) => is.flatMap((i) => Array.from({ length: RIBS }, (_, k) => i * RIBS + k)); // those of a venue
  const cut = () => {
    if (api.over) return;
    api.over = true;
    kill();
    behind.forEach((x) => {
      x.inert = false;
    });
    removeEventListener('keydown', key, true);
    if (!window.__holdBoot) {
      root.classList.add('started');
      if (!still) {
        root.classList.add('spectrum');
        setTimeout(() => root.classList.remove('spectrum'), 1100);
      }
      setTimeout(() => el.remove(), 60);
    }
  };
  const here = () =>
    import('/startwall.js').then(({ play }) => {
      const p = play(cv, opt, () => cut());
      send = (m) =>
        m.live
          ? m.live.forEach(p.live)
          : m.flare
            ? m.flare.forEach(([i, k]) => p.flare(i, k))
            : 'point' in m
              ? p.point(m.point)
              : m.leave
                ? p.leave()
                : p.seek(...m.seek);
      kill = p.stop;
      if (lit.size) send({ live: ribs([...lit]) });
      if (still) send({ seek: [4000] });
    });
  const lit = new Set();
  try {
    if (still || !cv.transferControlToOffscreen) throw 0;
    const o = cv.transferControlToOffscreen(),
      wk = new Worker('/startwall.js', { type: 'module' });
    wk.onmessage = () => cut();
    wk.postMessage({ canvas: o, opt }, [o]);
    send = (m) => wk.postMessage(m);
    kill = () => wk.terminate();
  } catch {
    here();
  }

  let leaving = false;
  /** the way out: the light goes up into the header's line. Asked twice, it is over at once */
  const leave = () => {
    if (leaving) return cut();
    leaving = true;
    el.classList.add('out');
    if (still) return setTimeout(cut, 260);
    send({ leave: 1 });
    setTimeout(cut, 900);
  }; // the last one: whatever happens to the light, the page comes
  const api = {
    over: false,
    leave,
    seek: (t, q) => send({ seek: [t, q] }),
    /** the venues whose feed answers */
    live(ids) {
      const fresh = ids.map((v) => at.get(v)).filter((i) => i != null && !lit.has(i));
      if (!fresh.length) return;
      fresh.forEach((i) => {
        lit.add(i);
        setTimeout(() => marks[i].classList.add('on'), Math.max(0, i * RIBS * 24 - (performance.now() - t0)));
      });
      send({ live: ribs(fresh) });
    },
    /** something came from a venue: a small trade lights one of its ribs, a large one all of them. list: [venue, dollars] */
    came(list) {
      if (still || leaving) return;
      const by = new Map();
      for (const [v, u] of list) if (at.has(v)) by.set(v, (by.get(v) || 0) + (u || 0));
      const out = [];
      for (const [v, u] of by) {
        const k = Math.min(1, 0.16 + Math.log10(1 + u) * 0.16),
          i = at.get(v);
        if (k > 0.72) out.push(...ribs([i]).map((r) => [r, k]));
        else out.push([i * RIBS + Math.floor(Math.random() * RIBS), k]);
      }
      if (out.length) send({ flare: out });
    },
    /** Bitcoin now */
    price(p, c) {
      if (p > 0 && c != null) {
        const html = price(p, c),
          x = $('.st-px');
        if (x && x._h !== html) {
          x._h = html;
          x.innerHTML = html;
        }
      }
    },
  };
  api.live(known);
  setTimeout(() => {
    if (!api.over) api.live(V.map((v) => v[0]));
  }, 3600); // a feed that is slow to answer does not leave a dark column behind its name
  // a click anywhere or any key opens the page; the two links are links, Tab goes round the three, and a shortcut of the browser is left alone
  function key(e) {
    if (
      api.over ||
      window.__holdBoot ||
      /^(Meta|Shift|Control|Alt|CapsLock)$/.test(e.key) ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    if (e.key === 'Enter' && document.activeElement?.matches?.('.st-by a')) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.key === 'Tab') {
      const c = [...el.querySelectorAll('.st-by > *')],
        i = c.indexOf(document.activeElement);
      c[i < 0 ? 0 : (i + (e.shiftKey ? c.length - 1 : 1)) % c.length].focus();
      return;
    }
    leave();
  }
  el.addEventListener('click', (e) => {
    if (!window.__holdBoot && !e.target.closest?.('.st-by a')) leave();
  });
  addEventListener('keydown', key, true);
  if (!still) {
    el.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'touch') send({ point: e.clientX / W });
      },
      { passive: true },
    );
    el.addEventListener('pointerleave', () => send({ point: null }));
  }
  return api;
}
if (el && root.classList.contains('started')) el.remove();
else if (el) window.__start = start();
