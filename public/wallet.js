// One account of Hyperliquid, a whale or any other, in place of the asset picked on the Whales page: what it has made since its first day, as light above and below zero, then what
// it holds, what that has cost in funding, and when each was last traded. server/wallet.mjs reads it; nothing here says who is behind an address.
import { esc, usd, px, pct, cls } from './format.js';
import { figure } from './insight.js';
import { since } from './whalelist.js';
import { BAYER, cells as sheet, clamp, rgb, shades, still } from './light.js';

const CELL = 3,
  EXPLORER = 'https://app.hyperliquid.xyz/explorer/address/',
  short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const isWallet = (a) => /^0x[0-9a-f]{40}$/i.test(a || '');
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const dayOf = (t) => {
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** a wallet that has left a position alone for a week is worth saying; one that trades every day is not */
const idle = (p, at) => p.last && at - p.last > 7 * 86_400_000;
const much = (v) => usd(v, { sign: true });

/** the profit at a time, on the line between the two readings around it */
export function profitAt(l, t) {
  let lo = 0,
    hi = l.length - 1;
  if (t <= l[0][0]) return l[0][1];
  if (t >= l[hi][0]) return l[hi][1];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (l[m][0] <= t) lo = m;
    else hi = m;
  }
  const [a, b] = [l[lo], l[hi]];
  return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0] || 1);
}
/** where zero and a profit fall, from the top, 0 to 1: the highest and the lowest fill the picture, and zero is always in it */
export const heightOf = (w) => {
  const hi = Math.max(0, w.high[1]),
    lo = Math.min(0, w.low[1]),
    all = hi - lo || 1;
  return (v) => (hi - v) / all;
};
/** The picture: the profit from left to right, in the colour of a gain above zero and of a loss under it. C: { px, w } · [X, Y, W, H] in cells · k: how much is drawn, 0 to 1 · hot: the column pointed at */
export function lightProfit(C, [X, Y, W, H], w, { up, dn, mid }, { k = 1, hot = -1 } = {}) {
  const l = w.pnl,
    [t0, t1] = [l[0][0], l.at(-1)[0]],
    at = heightOf(w),
    zero = Math.round(at(0) * (H - 1));
  for (let x = 0; x < Math.round(W * k); x++) {
    const v = profitAt(l, t0 + ((x + 0.5) / W) * (t1 - t0)),
      tip = Math.round(at(v) * (H - 1)),
      s = tip <= zero ? 1 : -1,
      n = Math.abs(zero - tip),
      pal = v >= 0 ? up : dn,
      dim = hot < 0 || Math.abs(x - hot) < 1 ? 1 : 0.62;
    for (let d = 0; d <= n; d++) {
      const y = tip + d * s,
        g = 4.3 * dim * (0.14 + 0.86 * Math.exp(-d / (3 + n * 0.3))),
        q = (g | 0) + (g % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
      if (q) C.px[(Y + y) * C.w + X + x] = pal[Math.min(4, q)];
    }
  }
  for (let x = 0; x < W; x += 2) C.px[(Y + zero) * C.w + X + x] ||= mid[2];
  if (hot >= 0) for (let y = 0; y < H; y++) C.px[(Y + y) * C.w + X + hot] ||= mid[1];
}
/** The sentence of a wallet: its largest position, and what it makes */
export const sayOf = (w) => {
  const p = w.pos[0];
  return p
    ? `${p.side === 'long' ? 'Long' : 'Short'} ${usd(p.usd)} of ${p.base}, ${p.pnl >= 0 ? 'up' : 'down'} ${usd(Math.abs(p.pnl))}`
    : 'Nothing open now';
};

/** o: { $, putIn, ink(name), mark(base), pick(base): back to that asset, moved(address or ''): the address of the page changes with it, shown(): it was opened or closed, follows(address), follow(address): its star } */
export function createWallet(o) {
  const { $, putIn } = o,
    st = { a: '', d: null, at: 0, sheet: null, raf: 0, grow: 0, hot: -1 };
  const box = () => $('#pwAir');

  function paint() {
    st.raf = 0;
    const W = Math.ceil((box()?.clientWidth || 0) / CELL),
      H = Math.floor((box()?.clientHeight || 0) / CELL);
    if (!W || !H) return;
    if (!st.sheet || st.sheet.w !== W || st.sheet.h !== H) st.sheet = sheet($('#pwAir canvas'), W, H, CELL);
    st.sheet.px.fill(0);
    if (st.d?.pnl.length > 1) {
      const lit = document.documentElement.dataset.theme === 'light',
        ink = (n) => shades(rgb(o.ink(n)), lit);
      if (still()) st.grow = 1;
      lightProfit(
        { px: st.sheet.px, w: W },
        [0, 7, W, H - 14] /* the two figures have their room above and below */,
        st.d,
        { up: ink('--up'), dn: ink('--dn'), mid: ink('--fg') },
        { k: 1 - (1 - st.grow) ** 3, hot: st.hot },
      );
      if (st.grow < 1) {
        st.grow = Math.min(1, st.grow + 0.035);
        wake();
      }
    }
    st.sheet.show();
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(paint);
  };
  /** the lowest and the highest, said where they are, and the first and the last day under the picture */
  function marks() {
    const w = st.d,
      W = box()?.clientWidth;
    if (!w || !W || w.pnl.length < 2) return putIn($('#pwMarks'), '');
    const [t0, t1] = [w.pnl[0][0], w.pnl.at(-1)[0]],
      x = (t) => ((t - t0) / (t1 - t0)) * W,
      say = ([t, v], c, low) => {
        const half = `${much(v)} on ${dayOf(t)}`.length * 3.5;
        return `<span class="${low ? 'lo' : 'hi'}" style="left:${clamp((x(t) - half) / W) === 0 ? 0 : Math.min(W - 2 * half, x(t) - half).toFixed(0)}px"><b class="${c}">${much(v)}</b> on ${dayOf(t)}</span>`;
      };
    putIn($('#pwMarks'), (w.high[1] > 0 ? say(w.high, 'up') : '') + (w.low[1] < 0 ? say(w.low, 'dn', true) : ''));
    putIn($('#pwDays'), `<span>${dayOf(t0)}</span><span>now</span>`);
  }
  function words() {
    const w = st.d;
    putIn($('#pwName'), `<b>${esc(short(st.a))}</b>`);
    $('#pwOut').href = EXPLORER + st.a;
    starred();
    if (!w) {
      putIn($('#pwSay'), '<h2>Reading this wallet…</h2><p>&nbsp;</p>');
      for (const id of ['#pwFig', '#pwRows', '#pwMarks', '#pwDays']) putIn($(id), '');
      return;
    }
    const p = w.pos[0],
      never = !p && !w.made && !w.av; // an address Hyperliquid has never seen trade
    putIn(
      $('#pwSay'),
      `<h2>${never ? 'This wallet has never traded on Hyperliquid' : esc(sayOf(w))}.</h2><p>${
        !p
          ? never
            ? 'Prism reads the perps of Hyperliquid only, for now.'
            : 'It has closed what it held.'
          : `Entered at <b>${px(p.e)}</b>.${
              p.liq && p.off
                ? ` Liquidated at <b>${px(p.liq)}</b>, if ${esc(p.base)} ${p.off < 0 ? 'falls' : 'rises'} <b>${pct(Math.abs(p.off), 1).replace('+', '')}</b>.`
                : ''
            }${idle(p, w.at) ? ` Not bought or sold since <b>${dayOf(p.last)}</b>.` : ''}`
      }</p>`,
    );
    putIn(
      $('#pwFig'),
      figure(
        'Profit in all',
        `${much(w.made)}`,
        w.since ? `since ${dayOf(w.since)}` : '',
        "Everything this account has made or lost, open positions, funding and fees included. Hyperliquid's own count",
        cls(w.made),
      ) +
        figure(
          w.fund >= 0 ? 'Funding paid' : 'Funding received',
          usd(Math.abs(w.fund)),
          'on what it holds',
          'What the open positions have paid or received in funding since they were opened',
        ) +
        figure(
          'In the account',
          usd(w.av),
          `${w.n1} position${w.n1 === 1 ? '' : 's'} open`,
          'Its value on Hyperliquid now',
        ),
    );
    const few = w.wait?.length ? 6 : 12; // what it waits for has its place on the screen too
    putIn(
      $('#pwRows'),
      `<div class="pw-r hd"><span>Holds</span><span>Size</span><span>Entry</span><span>Profit</span><span>Funding</span><span>Liq. at</span></div>${w.pos
        .slice(0, st.all ? 40 : few)
        .map(
          (q) =>
            `<div class="pw-r" data-b="${esc(q.base)}"><span class="nm">${o.mark(q.base)}<b>${esc(q.base)}</b><i class="${q.side === 'long' ? 'up' : 'dn'}">${q.side}</i></span><b>${usd(q.usd)}</b><b class="q">${px(q.e)}</b><b class="${cls(q.pnl)}">${much(q.pnl)}</b><b class="q">${much(-q.fund)}</b><b class="q">${q.liq ? px(q.liq) : 'far'}</b></div>`,
        )
        .join(
          '',
        )}${w.pos.length > few ? `<button type="button" class="pw-all">${st.all ? 'Show fewer' : `and ${w.n1 - few} smaller`}</button>` : ''}${waiting(w)}`,
    );
  }
  /** its orders that wait, the largest first: what it would do next */
  const waiting = (w) =>
    w.wait?.length
      ? `<div class="pw-r pw-o hd"><span>Waits to</span><span>Size</span><span>At</span><span>Away</span><span>Since</span></div>${w.wait
          .map(
            (q) =>
              `<div class="pw-r pw-o" data-b="${esc(q.base)}"><span class="nm"><i class="${q.side === 'buy' ? 'up' : 'dn'}">${q.side === 'buy' ? 'Buy' : 'Sell'}</i>${o.mark(q.base)}<b>${esc(q.base)}</b></span><b>${usd(q.usd)}</b><b class="q">${px(q.px)}</b><b class="q">${pct(q.off, 1)}</b><b class="q">${since(q.t)}</b></div>`,
          )
          .join('')}${w.waits > w.wait.length ? `<div class="sub">and ${w.waits - w.wait.length} more</div>` : ''}`
      : '';
  function starred() {
    const on = !!st.a && o.follows(st.a),
      b = $('#pwFollow');
    b.setAttribute('aria-pressed', on);
    b.classList.toggle('on', on);
    b.querySelector('span').textContent = on ? 'Following' : 'Follow';
  }
  function hover(e) {
    const w = st.d,
      out = $('#pwHover'),
      b = box().getBoundingClientRect(),
      f = e ? clamp((e.clientX - b.left) / b.width) : -1;
    st.hot = f < 0 ? -1 : Math.min(Math.ceil(b.width / CELL) - 1, Math.floor((f * b.width) / CELL));
    wake();
    if (f < 0 || !w?.pnl.length) {
      out.textContent = '';
      return;
    }
    const t = w.pnl[0][0] + f * (w.pnl.at(-1)[0] - w.pnl[0][0]),
      v = profitAt(w.pnl, t);
    out.innerHTML = `${dayOf(t)} <b class="${cls(v)}">${much(v)}</b>`;
  }
  async function load() {
    const a = st.a;
    if (!a) return;
    st.at = Date.now();
    const r = await fetch(`/api/wallet?a=${a}`).catch(() => null),
      d = r?.ok ? await r.json().catch(() => null) : null;
    if (st.a !== a) return;
    if (!d) {
      if (!st.d)
        putIn(
          $('#pwSay'),
          r?.status === 429
            ? '<h2>Too many wallets at once.</h2><p>Hyperliquid answers so many a minute. This one is asked again in a moment.</p>'
            : '<h2>Hyperliquid did not answer.</h2><p>It is asked again in a moment.</p>',
        );
      return;
    }
    const first = !st.d;
    st.d = d;
    if (first) st.grow = 0;
    words();
    marks();
    wake();
  }
  /** quiet: nobody pressed it, so the address of the page stays */
  function open(a, quiet) {
    a = a.toLowerCase();
    if (st.a === a) {
      if (!quiet) o.moved(a);
      return;
    }
    Object.assign(st, { a, d: null, at: 0, hot: -1, grow: 0, all: false });
    $('#psAsset').hidden = true;
    $('#psWallet').hidden = false;
    $('#pwHover').textContent = '';
    words();
    wake();
    if (!quiet) o.moved(a);
    o.shown();
    load();
    if ($('#psWallet').getBoundingClientRect().top < 0) $('#psWallet').scrollIntoView({ block: 'start' });
  }
  function close(tell = true) {
    if (!st.a) return;
    Object.assign(st, { a: '', d: null });
    $('#psWallet').hidden = true;
    $('#psAsset').hidden = false;
    if (tell) o.moved('');
    o.shown();
  }

  $('#pwBack').addEventListener('click', () => close());
  $('#pwFollow').addEventListener('click', () => st.a && o.follow(st.a));
  $('#pwRows').addEventListener('click', (e) => {
    if (e.target.closest('.pw-all')) {
      st.all = !st.all;
      return words();
    }
    const b = e.target.closest('[data-b]')?.dataset.b;
    if (b) o.pick(b);
  });
  box().addEventListener('pointermove', hover);
  box().addEventListener('pointerleave', () => hover(null));
  new ResizeObserver(() => {
    if (st.d) {
      marks();
      wake();
    }
  }).observe(box());
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return {
    open,
    close,
    starred,
    again: () => {
      if (st.a && Date.now() - st.at > (st.d ? 60_000 : 8000)) load();
    },
    get a() {
      return st.a;
    },
    /** what its share image says */
    told() {
      const w = st.d;
      if (!w?.pos.length || w.pnl.length < 2) return null;
      const p = w.pos[0],
        title = sayOf(w);
      return {
        w,
        base: p.base,
        title,
        text: `${w.n} on Hyperliquid${p.liq && p.off ? ` · liquidated at ${px(p.liq)}, ${pct(Math.abs(p.off), 0).replace('+', '')} away` : ''}${idle(p, w.at) ? ` · not bought or sold since ${dayOf(p.last)}` : ''} · the light is its profit in all`,
        post: `This wallet is ${title[0].toLowerCase()}${title.slice(1).replace(p.base, `$${p.base}`)}.${p.liq && p.off ? `\n\nIt gets liquidated at ${px(p.liq)}.` : ''}`,
      };
    },
  };
}
