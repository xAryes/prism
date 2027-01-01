// The Whales page (/positions): the largest accounts, one by one with what they hold, make and risk (whalelist.js), or asset by asset: the price they
// entered at, and what a fall or a rise would close by force.
// Their positions are public; server/whales.mjs reads them. A picture for the asset picked: the price from left to right, and over each price the dollars liquidated there.
import { esc, usd, px, pct, cls } from './format.js';
import { sides, lean, figure, waiting } from './insight.js';
import { createWallet, isWallet } from './wallet.js';
import { firstWay, listOf } from './whalelist.js';
import { holdings } from './whaledex.js';
import { isMine, nameOf, pathTo } from './mine.js';
import { BAYER, cells as sheet, flute, rgb, shades, still } from './light.js';

const CELL = 3,
  STEPS = [2, 5, 10],
  plain = (v, d = 1) => pct(Math.abs(v), d).replace(/^[+−]/, ''),
  all = (r) => r.long.usd + r.short.usd,
  away = (v) => (Math.abs(v) < 0.001 ? '&lt;0.1%' : plain(v)),
  wide = () => innerWidth > 1099; // the list and the whale side by side
/** What is liquidated once the price has gone that far. p: −0.05 for a fall of 5% · lv: { lo, hi, step, longs: [$], shorts: [$] }, a bar for each step of the price */
export const goneBy = (lv, p) => {
  const mid = (lv.lo + lv.hi) / 2,
    l = p < 0 ? lv.longs : lv.shorts;
  let s = 0;
  for (let i = 0; i < l.length; i++) {
    const at = (lv.lo + (i + 0.5) * lv.step) / mid - 1;
    if (p < 0 ? at >= p : at <= p && at > 0) s += l[i];
  }
  return s;
};
/** The largest of each side, the two that carry a figure: at, from left to right and high, of the highest bar, both 0 to 1 */
export const tallest = (lv) => {
  const top = Math.max(1, ...lv.longs, ...lv.shorts);
  return ['longs', 'shorts'].flatMap((side) => {
    const l = lv[side],
      v = Math.max(0, ...l),
      i = l.indexOf(v);
    return v ? [{ side, usd: v, at: (i + 0.5) / l.length, high: v / top, price: lv.lo + (i + 0.5) * lv.step }] : [];
  });
};
/** cells left above the highest bar, for its figure */
export const SKY = 9;
/** The picture: the price from left to right, over each price the dollars liquidated there, as light, the longs in the colour of longs and the shorts in theirs; the white line is now.
 *  C: { px, w }, the cells · [X, Y, W, H]: where, in cells · k: how much has grown, 0 to 1 · hot: the bar pointed at, or the first and the last of those that matter · t: the time, when it moves */
export function lightEdge(C, [X, Y, W, H], lv, { dn, up, mid }, { k = 1, hot = -1, t = null } = {}) {
  const n = lv.longs.length,
    top = Math.max(1, ...lv.longs, ...lv.shorts),
    w = W / n,
    room = H - SKY,
    put = (x, y, c) => {
      C.px[(Y + y) * C.w + X + x] = c;
    };
  for (let i = 0; i < n; i++) {
    const long = lv.longs[i] >= lv.shorts[i],
      v = Math.max(lv.longs[i], lv.shorts[i]),
      pal = long ? up : dn,
      x0 = Math.round(i * w),
      x1 = Math.max(x0 + 2, Math.round((i + 1) * w) - 1),
      len = v ? Math.max(2, (v / top) * room * k) : 0,
      dim = (Array.isArray(hot) ? i >= hot[0] && i <= hot[1] : hot < 0 || hot === i) ? 1 : 0.42;
    for (let x = x0; x < x1 && x < W; x++) {
      if (!len) {
        if (!(x & 1)) put(x, H - 1, mid[1]);
        continue;
      }
      const g =
          flute((x - x0 + 0.5) / (x1 - x0), x1 - x0) *
          dim *
          (t == null ? 1 : 0.95 + 0.05 * Math.sin(t / 640 + x * 0.07)),
        fall = 3 + len * 0.42;
      for (let d = 0; d < len; d++) {
        const y = Math.round(H - len + d);
        if (y < 0 || y >= H) continue;
        const l = 4.3 * g * (0.16 + 0.84 * Math.exp(-d / fall)),
          q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
        if (q) put(x, y, pal[Math.min(4, q)]);
      }
    }
  }
  const c = (W - 1) >> 1; // the column the middle falls in: over the tick of "now"
  for (let y = 0; y < H; y++) put(c, y, mid[3]);
}
export const EDGES = [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2];
const win = (r, side) => {
  const s = r[side];
  return !s.n || !s.e ? null : side === 'long' ? r.px / s.e - 1 : 1 - r.px / s.e;
};
const SORT = {
  base: (r) => r.base,
  all,
  lean: (r) => r.long.usd / all(r),
  wl: (r) => win(r, 'long'),
  ws: (r) => win(r, 'short'),
  dn: (r) => r.long.r[1] || null,
  up: (r) => r.short.r[1] || null,
};

/** o: { $, groupOf(base), name(base) → html of an asset, mark(base) → its logo, price(base) → the price now, openCoin, finder(field, what it finds): finder.js, moved(wallet or ''): the address of the page, ours(wallet): opens one of somebody's own on its page, whales: the wallets somebody follows (alerts.js), UI, keepUI, sortHead, sortMark, sortBy, putIn, ink(name) → hex of a CSS colour } */
export function createPositions(o) {
  const { $, putIn } = o,
    st = {
      d: null,
      at: 0,
      one: null,
      oneAt: 0,
      base: o.UI.ps?.base || 'BTC',
      group: o.UI.ps?.group || '',
      view: o.UI.ps?.view || 'whales',
      list: o.UI.ps?.list || 'top',
      dex: '',
      order: { ...o.UI.ps?.order }, // the column each list is sorted by
      own: false, // the whale beside the list was picked: it is not only the first one
      sort: { key: 'all', dir: -1, ...o.UI.pssort },
      sheet: null,
      hot: -1,
      raf: 0,
      grow: 0,
    };
  const keep = () => o.keepUI('ps', { base: st.base, group: st.group, view: st.view, list: st.list, order: st.order });
  const get = (u) =>
    fetch(u)
      .then((r) => r.json())
      .catch(() => null);

  // ---------- the top: what they do as a whole ----------
  function band() {
    const d = st.d,
      R = d?.rows || [];
    if (!R.length)
      return putIn(
        $('#psSum'),
        waiting(
          'Reading the largest accounts…',
          `It takes a few minutes after a start: ${d?.of ? `${d.of.toLocaleString('en-US')} accounts to look at.` : 'thousands of accounts to look at.'}`,
          [
            'Their share of Hyperliquid',
            'Winning now',
            'If prices fall 5%',
            'If prices rise 5%',
            'Closest to liquidation',
          ],
        ),
      );
    const L = R.reduce((s, r) => s + r.long.usd, 0),
      H = R.reduce((s, r) => s + r.short.usd, 0),
      oi = R.reduce((s, r) => s + (r.oi || 0), 0),
      pl = R.reduce((s, r) => s + (r.long.pnl || 0), 0),
      ps = R.reduce((s, r) => s + (r.short.pnl || 0), 0),
      dn = R.reduce((s, r) => s + r.long.r[1], 0),
      up = R.reduce((s, r) => s + r.short.r[1], 0),
      n = d.near?.[0];
    const big = R.filter((r) => all(r) > 15e6 && r.long.n + r.short.n > 5),
      by = [...big].sort((a, b) => b.long.usd / all(b) - a.long.usd / all(a)),
      say = (r) => `${esc(r.base)} (${Math.round((Math.max(r.long.usd, r.short.usd) / all(r)) * 100)}%)`,
      part = L / (L + H);
    putIn(
      $('#psSum'),
      `<div class="sm-h"><h1>${Math.abs(part - 0.5) < 0.02 ? 'Hyperliquid whales are split.' : `Hyperliquid whales are ${lean(L, H)}.`}</h1><p>${d.accounts.toLocaleString('en-US')} accounts with $500K open or more.${by.length > 3 ? ` Among their largest, ${say(by[0])} and ${say(by[1])} lean long, ${say(by.at(-1))} and ${say(by.at(-2))} short.` : ''}</p></div>` +
        figure(
          'Their share of Hyperliquid',
          `${Math.round(((L + H) / 2 / oi) * 100)}%<small>of positions</small>`,
          `${usd(L)} long, ${usd(H)} short`,
          `Of what is open on Hyperliquid, each contract counted once.\nEvery account with $500K open or more, among the ${d.of.toLocaleString('en-US')} most active.\nPositions of $100K or more are counted`,
        ) +
        figure(
          'Winning now',
          pl >= ps ? 'Longs' : 'Shorts',
          ((a, b, w) =>
            `<span><i class="${cls(a)}">${usd(a, { sign: true })}</i>, ${w} <i class="${cls(b)}">${usd(b, { sign: true })}</i></span>`)(
            Math.max(pl, ps),
            Math.min(pl, ps),
            pl >= ps ? 'shorts' : 'longs',
          ),
          'What their open positions have made or lost so far, added up',
        ) +
        figure(
          'If prices fall 5%',
          usd(dn),
          'of longs liquidated',
          'Every asset at once. From the liquidation price of each position',
        ) +
        figure(
          'If prices rise 5%',
          usd(up),
          'of shorts liquidated',
          'Every asset at once. From the liquidation price of each position',
        ) +
        (n
          ? figure(
              'Closest to liquidation',
              `${esc(n.base)} ${n.side}`,
              `${usd(n.usd)}, ${away(n.off)} away`,
              `Liquidated at ${px(n.liq)}`,
            )
          : ''),
    );
  }

  // ---------- the table ----------
  const from = (r, side) => {
    const s = r[side],
      w = win(r, side);
    return w == null
      ? '<span class="nil">--</span>'
      : `<span class="ps-e"><span>${px(s.e)}</span><b class="${cls(w, 1)}">${pct(w, 1)}</b></span>`;
  };
  const gone = (v, of, c) =>
    v
      ? `<span class="ps-g ${c}"><i style="width:${Math.max(4, Math.min(100, (v / of) * 100)).toFixed(0)}%"></i><b>${usd(v)}</b></span>`
      : '<span class="nil w">none</span>';
  function table() {
    const R = o.sortBy(
        (st.d?.rows || []).filter((r) => !st.group || o.groupOf(r.base) === st.group),
        st.sort,
        SORT,
      ),
      top = Math.max(1, ...R.map((r) => Math.max(r.long.r[1], r.short.r[1])));
    o.sortMark('#psTable', st.sort);
    o.putRows(
      $('#psBody'),
      R.map(
        (r) =>
          `<tr class="mrow${r.base === st.base ? ' on' : ''}" data-b="${esc(r.base)}"><td>${o.name(r.base)}</td><td><span class="ps-s"><b>${usd(r.long.usd)}</b>${sides(r.long.usd, r.short.usd, `${r.long.n} longs, ${r.short.n} shorts of $100K or more${r.cover ? `\n${Math.round(r.cover * 100)}% of its open interest on Hyperliquid` : ''}`)}<b>${usd(r.short.usd)}</b></span></td><td class="r w">${lean(r.long.usd, r.short.usd)}</td><td class="r">${from(r, 'long')}</td><td class="r">${from(r, 'short')}</td><td class="r">${gone(r.long.r[1], top, 'up')}</td><td class="r">${gone(r.short.r[1], top, 'dn')}</td></tr>`,
      ).concat(
        R.length
          ? []
          : [
              `<tr class="empty"><td colspan="7">${st.d?.accounts ? 'None of them holds one of these.' : 'Reading the largest accounts…'}</td></tr>`,
            ],
      ),
    );
  }

  // ---------- the asset picked: where they are liquidated ----------
  function words() {
    const w = st.one?.base === st.base ? st.one : null,
      r = st.d?.rows?.find((x) => x.base === st.base) || w,
      now = o.price(st.base) || r?.px;
    putIn($('#psName'), `${o.mark(st.base)}<b>${esc(st.base)}</b><span>${now ? px(now) : ''}</span>`);
    $('#psGo').dataset.b = st.base;
    if (!r) return;
    const dn = r.long.r,
      up = r.short.r,
      some = (l) => l.findIndex(Boolean),
      i = some(dn),
      j = some(up),
      l = win(r, 'long'),
      s = win(r, 'short');
    putIn(
      $('#psSay'),
      `<h2>${i < 0 && j < 0 ? 'A move of 10% would liquidate none of them.' : `${i < 0 ? 'No long is liquidated by a 10% fall' : `A ${STEPS[Math.max(i, 1)]}% fall liquidates ${usd(dn[Math.max(i, 1)])} of their longs`}, ${j < 0 ? 'no short by a 10% rise' : `a ${STEPS[Math.max(j, 1)]}% rise liquidates ${usd(up[Math.max(j, 1)])} of their shorts`}.`}</h2>` +
        `<p>${l == null ? '' : `Longs entered at <b>${px(r.long.e)}</b> on average and are ${l >= 0 ? 'up' : 'down'} <b class="${cls(l)}">${plain(l)}</b>. `}${s == null ? '' : `Shorts entered at <b>${px(r.short.e)}</b> and are ${s >= 0 ? 'up' : 'down'} <b class="${cls(s)}">${plain(s)}</b>.`}</p>`,
    );
  }
  /** under the light: the price at −20, −10, −5, 0, +5, +10 and +20%, and what is gone by then */
  function axis() {
    const w = st.one,
      lv = w?.levels,
      box = $('#psAxis');
    if (!lv || w.base !== st.base) return putIn(box, '');
    const mid = (lv.lo + lv.hi) / 2;
    putIn(
      box,
      EDGES.map((p) => {
        const v = p ? goneBy(lv, p) : 0;
        return `<span style="left:${((((1 + p) * mid - lv.lo) / (lv.hi - lv.lo)) * 100).toFixed(2)}%" class="${p === 0 ? 'z' : Math.abs(p) === 0.05 ? 'm' : ''}"><i></i><b>${p === 0 ? 'now' : pct(p, 0)}</b><u>${px(mid * (1 + p))}</u>${p ? `<em class="${v ? (p < 0 ? 'up' : 'dn') : ''}">${v ? usd(v) : 'none'}</em>` : ''}</span>`;
      }).join(''),
    );
  }
  const air = () => $('#psAir'),
    cv = () => $('#psAir canvas');
  function paint(t) {
    st.raf = 0;
    const lv = st.one?.base === st.base ? st.one.levels : null,
      box = air(),
      W = Math.ceil((box?.clientWidth || 0) / CELL),
      H = Math.floor((box?.clientHeight || 0) / CELL);
    if (!W || !H) return;
    if (!st.sheet || st.sheet.w !== W || st.sheet.h !== H) st.sheet = sheet(cv(), W, H, CELL);
    const { px: P } = st.sheet;
    P.fill(0);
    if (!lv) return st.sheet.show();
    const lit = document.documentElement.dataset.theme === 'light',
      calm = still(),
      ink = (n) => shades(rgb(o.ink(n)), lit);
    lightEdge(
      { px: P, w: W },
      [0, 3, W, H - 3] /* under the two labels of the sides */,
      lv,
      { dn: ink('--dn'), up: ink('--up'), mid: ink('--fg') },
      { k: calm ? 1 : 1 - (1 - st.grow) ** 3, hot: st.hot, t: calm ? null : t },
    );
    st.sheet.show();
    if (st.grow < 1 && !calm) {
      st.grow = Math.min(1, st.grow + 0.07);
      wake();
    }
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(paint);
  };
  /** the largest of each side says how much and at what price, above its bar and on its own side of now */
  function tops(lv) {
    const box = air(),
      W = box.clientWidth,
      H = Math.floor(box.clientHeight / CELL);
    putIn(
      $('#psTops'),
      !lv || !W
        ? ''
        : tallest(lv)
            .map((b) => {
              const half = (`${usd(b.usd)} near ${px(b.price)}`.length * 7.1) / 2 + 4,
                [lo, hi] = b.side === 'longs' ? [half, W / 2 - 6 - half] : [W / 2 + 9 + half, W - half],
                y = (H - b.high * (H - 3 - SKY)) * CELL - 18;
              return `<span style="left:${Math.min(hi, Math.max(lo, b.at * W)).toFixed(1)}px;top:${y.toFixed(1)}px"><b class="${b.side === 'longs' ? 'up' : 'dn'}">${usd(b.usd)}</b> near ${px(b.price)}</span>`;
            })
            .join(''),
    );
  }
  /** where they entered, as two marks on the ground of the picture */
  function marks() {
    const lv = st.one?.base === st.base ? st.one.levels : null,
      r = st.one;
    tops(lv);
    if (!lv) return putIn($('#psMarks'), '');
    const at = (p) => ((p - lv.lo) / (lv.hi - lv.lo)) * 100,
      L = at(r.long.e),
      H = at(r.short.e),
      near = r.long.n && r.short.n && Math.abs(L - H) < 16,
      one = (side, c, name) => {
        const x = side === 'long' ? L : H,
          left = x > 82 || (near && x > 16 && (side === 'long' ? L <= H : H < L));
        return r[side].n && x > 1 && x < 99
          ? `<span class="${c}${left ? ' lft' : ''}" style="left:${x.toFixed(2)}%">${name} entered</span>`
          : '';
      };
    putIn($('#psMarks'), one('long', 'up', 'longs') + one('short', 'dn', 'shorts'));
  }
  function hover(i) {
    if (i === st.hot) return;
    st.hot = i;
    wake();
    const lv = st.one?.levels,
      out = $('#psHover');
    if (i < 0 || !lv) {
      out.textContent = '';
      return;
    }
    const mid = (lv.lo + lv.hi) / 2,
      p = lv.lo + (i + 0.5) * lv.step,
      long = p < mid,
      l = long ? lv.longs : lv.shorts;
    let s = 0;
    for (let k = long ? i : Math.floor(l.length / 2); long ? k < l.length / 2 : k <= i; k++) s += l[k] || 0;
    out.innerHTML = `at <b>${px(p)}</b>, ${pct(p / mid - 1, 1)}: ${l[i] ? `<b class="${long ? 'up' : 'dn'}">${usd(l[i])}</b> of ${long ? 'longs' : 'shorts'}` : 'nobody'}${s ? `, ${usd(s)} by then` : ''}`;
  }

  /** What its share image says: the first step at which somebody is liquidated, the larger side first. */
  function told() {
    const r = st.one?.base === st.base && st.one.levels ? st.one : null,
      b = st.base,
      i = r && [1, 2].find((n) => r.long.r[n] || r.short.r[n]);
    if (i == null) return null;
    const down = r.long.r[i] >= r.short.r[i],
      first = down ? r.long.r[i] : r.short.r[i],
      other = down ? r.short.r[i] : r.long.r[i],
      p = STEPS[i],
      title = (n) => `A ${p}% ${down ? 'fall' : 'rise'} liquidates ${usd(first)} of ${n} ${down ? 'longs' : 'shorts'}`,
      then = `a ${p}% ${down ? 'rise' : 'fall'} liquidates ${other ? `${usd(other)} of ${down ? 'shorts' : 'longs'}` : 'nobody'}`;
    const came = [r.long.n && `longs entered at ${px(r.long.e)} on average`, r.short.n && `shorts at ${px(r.short.e)}`]
      .filter(Boolean)
      .join(', ');
    return {
      base: b,
      lv: r.levels,
      now: o.price(b) || r.px,
      title: title(b),
      text: `${then} · the large accounts of Hyperliquid${came ? ` · ${came}` : ''}`,
      post: `${title(`$${b}`)}, ${then}. The large accounts of Hyperliquid, price by price.`,
    };
  }

  // ---------- the largest on the asset picked ----------
  const who = (p) => `<button type="button" class="ps-a">${esc(nameOf(p.a, p.n))}</button>`,
    side = (p) => `<b class="${p.side === 'long' ? 'up' : 'dn'}">${p.side}</b>`;
  function lists() {
    const w = st.one?.base === st.base ? st.one : null;
    putIn($('#psBigT'), `Largest on ${esc(st.base)} · Hyperliquid`);
    putIn(
      $('#psBig'),
      !w
        ? ''
        : (w.list || [])
            .slice(0, 25)
            .map((p) => {
              const g = p.side === 'long' ? w.px / p.e - 1 : 1 - w.px / p.e;
              return `<div class="ps-r" data-a="${esc(p.a)}">${side(p)}<b>${usd(p.usd)}</b><b class="q">${px(p.e)}</b><b class="${cls(g, 1)}">${pct(g, 1)}</b><b class="q"${p.past ? ` data-tip="The price went past ${px(p.liq)} after this account was last read. It is read again in a moment"` : ''}>${p.past ? 'passed' : p.liq ? px(p.liq) : 'far'}</b>${who(p)}</div>`;
            })
            .join('')
            .replace(
              /^(?=.)/,
              '<div class="ps-r hd"><span>Side</span><span>Size</span><span>Entered at</span><span>Profit</span><span>Liq. at</span><span>Wallet</span></div>',
            ) || '<div class="sub">None of $100K or more.</div>',
    );
  }

  // ---------- the whales, one by one ----------
  function whales() {
    const box = $('#psWhales'),
      filter = $('#psDex'),
      multi = !!st.d?.venues && ['top', 'near'].includes(st.list),
      l = listOf(st.list, st.d, o.whales, multi ? st.dex : '', st.order[st.list]),
      n = o.whales.wallets.length,
      at = box.contains(document.activeElement) && document.activeElement;
    filter.hidden = !multi;
    for (const b of filter.querySelectorAll('[data-v]')) {
      b.classList.toggle('on', b.dataset.v === st.dex);
      if (b.dataset.v === st.dex) filter.querySelector('.pickb span').textContent = b.textContent;
    }
    filter.querySelector('.pickb').classList.toggle('set', !!st.dex);
    if (!l.rows.length && wallet.a && !st.own) return wallet.close(false);
    // beside the list there is always one: the first, until another is picked
    if (wide() && l.rows.length && !st.own && wallet.a !== l.rows[0].a) return wallet.open(l.rows[0].a, true); // which draws the list again
    putIn(box, l.html({ mark: o.mark, on: wide() ? wallet.a : '', follows: o.whales.follows }));
    if (at && !at.isConnected)
      box
        .querySelector(`[data-a="${at.closest('[data-a]')?.dataset.a}"] .${at.classList[0]}`)
        ?.focus({ preventScroll: true });
    putIn($('#psList [data-v="mine"] b'), n ? String(n) : '');
    wallet.starred();
  }
  /** what is shown: the whales or the assets, and beside them a whale or an asset */
  function shape() {
    const page = $('#view-positions .page');
    page.dataset.v = st.view;
    page.classList.toggle('one', !!wallet.a);
    $('#psAsset').hidden = st.view === 'whales' || !!wallet.a;
    for (const [id, v] of [
      ['#psView', st.view],
      ['#psList', st.list],
      ['#psGroup', st.group],
    ])
      for (const x of $(id).children) {
        x.classList.toggle('on', x.dataset.v === v);
        x.setAttribute('aria-pressed', x.dataset.v === v);
      }
  }

  async function one(base, soft) {
    if (!soft) {
      st.base = base;
      keep();
      st.hot = -1;
      $('#psHover').textContent = '';
      for (const tr of document.querySelectorAll('#psBody tr')) tr.classList.toggle('on', tr.dataset.b === base);
      words();
      if (st.one?.base !== base) {
        wake();
        marks();
      }
    }
    const d = await get(`/api/whales?base=${encodeURIComponent(base)}`);
    if (st.base !== base || !d?.long) return;
    const fresh = st.one?.base !== base;
    st.one = d;
    st.oneAt = Date.now();
    if (fresh) st.grow = 0;
    words();
    axis();
    marks();
    lists();
    wake();
  }
  async function load() {
    wallet.again();
    if (!st.d) band();
    if (Date.now() - st.at > 20_000) {
      st.at = Date.now();
      const d = await get('/api/whales');
      if (d?.rows) st.d = d;
      wallet.refresh();
      if (!st.d?.who?.length && !st.d?.venues?.gmx?.pos?.length && !st.d?.venues?.lighter?.pos?.length) {
        // no answer, or the server has just started: again in two seconds, not at the next round
        st.at = 0;
        clearTimeout(st.soon);
        st.soon = setTimeout(() => !document.hidden && $('#view-positions').offsetParent && load(), 2000);
      }
    }
    if (st.view === 'whales') {
      band();
      return whales();
    }
    if (st.d?.rows?.length && !st.d.rows.some((r) => r.base === st.base)) st.base = st.d.rows[0].base;
    draw();
    if (st.one?.base !== st.base || Date.now() - st.oneAt > 30_000) one(st.base, true);
  }
  function draw() {
    band();
    table();
    words();
    lists();
    axis();
    marks();
    wake();
  }

  $('#psBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-b]');
    if (!tr) return;
    if (wallet.a) wallet.close();
    else if (tr.dataset.b === st.base && st.one?.base === st.base) return o.openCoin(st.base);
    one(tr.dataset.b);
  });
  o.finder($('#psAssetFind'), {
    list: () => (st.d?.rows || []).map((r) => ({ base: r.base, oi: all(r) })),
    say: (a) => `<b>${usd(a.oi)}</b> held`,
    word: 'asset the whales hold',
    pick: (b) => {
      if (wallet.a) wallet.close();
      st.group = '';
      shape();
      table();
      one(b);
      document.querySelector(`#psBody tr[data-b="${CSS.escape(b)}"]`)?.scrollIntoView({ block: 'center' });
    },
  });
  /** a wallet opened from this page is a step in the history: Back returns to the list, where it was */
  const asked = () => new URLSearchParams(location.search).get('w') || '',
    step = (a) => {
      a = a.toLowerCase();
      if (isMine(a)) return o.ours(a); // one's own is never in the address of a page
      if (asked() !== a) history.pushState({ step: 1 }, '', pathTo(a));
      wallet.open(a);
    };
  const wallet = createWallet({
    $,
    putIn,
    holdings: (a) => holdings(st.d, a),
    ready: () => !!st.d,
    ink: o.ink,
    mark: o.mark,
    moved: (a) => {
      st.own = !!a;
      if (asked() !== a) o.moved(a);
    },
    back: () => {
      if (!history.state?.step) return false;
      history.back();
      return true;
    },
    shown: () => {
      if (!wallet.a) st.own = false;
      shape();
      if (st.view === 'whales' && st.d) whales();
    },
    follows: (a) => o.whales.follows(a),
    follow: (a) => o.whales.follow(a),
    pick: (b) => {
      show('assets');
      one(b);
    },
  });
  function show(v) {
    if (v === st.view) return wallet.close();
    st.view = v;
    keep();
    wallet.close();
    shape();
    load();
  }
  const press = (id, f) =>
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) f(b.dataset.v);
    });
  press('#psView', (v) => v !== st.view && show(v));
  press('#psDex', (v) => {
    st.dex = v;
    if (st.own) o.moved('');
    st.own = false;
    whales();
    $('#psWhales').scrollTop = 0;
  });
  press('#psList', (v) => {
    if (v === st.list) return;
    st.list = v;
    if (st.own) o.moved('');
    st.own = false;
    keep();
    shape();
    whales();
    $('#psWhales').scrollTop = 0;
  });
  // any wallet, by its address: opened as soon as it is pasted
  const find = $('#psFind'),
    ask = find.elements.w,
    no = document.createElement('small'),
    slim = matchMedia('(max-width: 560px)'),
    hint = () => (ask.placeholder = slim.matches ? 'Paste a wallet, 0x…' : 'Paste any Hyperliquid wallet, 0x…'),
    look = (say) => {
      const a = ask.value.trim().match(/0x[0-9a-f]{40}(?![0-9a-f])/i)?.[0]; // a link to an explorer holds one too
      const bad = !!say && !a && !!ask.value.trim();
      find.classList.toggle('bad', bad);
      ask.setAttribute('aria-invalid', bad);
      no.textContent = bad ? 'Not a wallet address' : '';
      if (!a) return;
      ask.value = '';
      ask.blur();
      step(a);
      whales();
    };
  no.setAttribute('role', 'alert');
  find.append(no);
  slim.addEventListener('change', hint);
  hint();
  find.addEventListener('submit', (e) => {
    e.preventDefault();
    look(true);
  });
  ask.addEventListener('input', () => look(false));
  ask.addEventListener('change', () => look(true));
  press('#psGroup', (v) => {
    st.group = v;
    keep();
    shape();
    table();
  });
  $('#psWhales').addEventListener('click', (e) => {
    const col = e.target.closest('[data-sort]');
    if (col) {
      // once: from its first side · again: the other way · a third time: back to the order of the list
      const i = +col.dataset.sort,
        was = st.order[st.list],
        way = firstWay(st.list, i);
      if (was?.i !== i) st.order[st.list] = { i, dir: way };
      else if (was.dir === way) was.dir = -way;
      else delete st.order[st.list];
      keep();
      whales();
      $('#psWhales').scrollTop = 0;
      return $(`#psWhales [data-sort="${i}"]`)?.focus({ preventScroll: true });
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!isWallet(a)) return;
    if (e.target.closest('button.star')) return o.whales.follow(a);
    step(a);
    whales();
  });
  $('#psBig').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (isWallet(a)) step(a);
  });
  $('#psGo').addEventListener('click', () => o.openCoin(st.base));
  air().addEventListener('pointermove', (e) => {
    const n = st.one?.levels?.longs.length;
    if (!n) return;
    const b = air().getBoundingClientRect();
    hover(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) / b.width) * n))));
  });
  air().addEventListener('pointerleave', () => hover(-1));
  new ResizeObserver(() => {
    if (st.one) {
      axis();
      marks();
      wake();
    }
  }).observe(air());
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  o.sortHead('#psTable', st.sort, 'pssort', table);
  let two = wide();
  addEventListener('resize', () => {
    if (wide() === two) return;
    two = wide();
    if (!two && !st.own && st.view === 'whales') wallet.close(false);
    if (st.view === 'whales' && st.d) whales();
  });
  shape();
  return {
    load,
    told,
    wallet,
    /** a star was given or taken, or the server said more of the wallets followed */
    whales: () => {
      wallet.starred();
      if (st.view === 'whales' && st.d) whales();
    },
    /** a wallet was given a name: it is said wherever that wallet shows (mine.js) */
    named: () => {
      if (wallet.a) wallet.renamed();
      if (st.view === 'whales') st.d && whales();
      else lists();
    },
    /** a whale somebody picked, not only the first of the list */
    get own() {
      return st.own;
    },
    pick: (b) => {
      show('assets');
      st.base = b;
      keep();
      st.one = null;
    },
    get base() {
      return st.base;
    },
    get d() {
      return st.d;
    },
  };
}
