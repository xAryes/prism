// Predictions: what people bet on Polymarket, drawn with the light of the start screen. A bar of light for each outcome, as tall as its odds: red for a
// fall, green for a rise, the white line is the price now, the short one across a bar is where it stood yesterday. Nothing is drawn above a bar's end.
// While the page is open the odds move every few seconds, and a bet makes its bar flare. Click a bar for its week, hour by hour.
import { usd, px, pct, cls, esc, hm } from './format.js';
import { shape, gist, dayOf, evenOdds, likeliest, about, UPDOWN } from './odds.js';
import { figure, waiting } from './insight.js';
import { BAYER, cells as sheet, clamp, flute, rgb, shades, still } from './light.js';

const CELL = 3,
  HEAD = 7, // cells over 100%, the room of a figure
  LEFT = 9, // cells left of the bars, the room of "50%"
  NEAR = 3, // cells: a day's change under this is not drawn
  pc = (v) => `${v < 0.01 ? '<1' : v < 1 && v > 0.99 ? '>99' : Math.round(v * 100)}%`,
  pts = (r) => (r.was == null ? 0 : Math.round(r.odds * 100) - Math.round(r.was * 100));
const up1 = (s) => s.charAt(0).toUpperCase() + s.slice(1),
  wide = (slot, cell) => Math.max(3, Math.min(19, Math.round(slot / cell) - 2)),
  mark = (d) => (d ? `<i class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</i>` : ''),
  clean = (t) => t.replace(/\?\s*$/, '').replace(/\s*_{2,}\s*/, ' … '),
  // a question left open ("revenue be above …") is answered by what is written under its bars
  titled = (e) =>
    (e.markets.length === 1 && /_{2,}/.test(e.title)
      ? clean(e.title.replace(/_{2,}/, e.markets[0].q))
      : clean(e.title)
    ).replace(/\s*(…|\.{3})\s*$/, ':'),
  // the same question with one answer in its blank, "USA500 ETF closes above $730 on December 28", or null when it has no blank
  filled = (e, say) => {
    const t = e.title.replace(/\?\s*$/, ''),
      a = String(say).replace(/^(by|above) /i, '');
    if (UPDOWN.test(t) && /^(up|down)$/i.test(a)) return t.replace(UPDOWN, a.toLowerCase());
    return /_{2,}/.test(t)
      ? t.replace(/\s*_{2,}\s*/, ` ${a} `).trim()
      : /(\.{3}|…)$/.test(t)
        ? `${t.replace(/\s*(\.{3}|…)$/, '')} ${a}`
        : null;
  },
  // over the bars: what each of their figures is
  CAPTION = {
    touch: (d) => `Chance of touching each price by ${d}`,
    end: (d) => `Chance of ending beyond each price on ${d}`,
    range: (d) => `Chance of ending in each range on ${d}`,
  },
  key = (coins) =>
    `<span class="pq-key">${coins ? '<span><i style="--c:var(--dn)"></i>a fall</span><span><i style="--c:var(--up)"></i>a rise</span><span class="m"><i style="--c:var(--muted)"></i>the range it is in</span><span><i class="pq-at"></i>price now</span>' : ''}<span><i class="pq-was"></i>yesterday</span></span>`;
// asked on the same subjects, and worth nothing to somebody who trades them
const GOSSIP =
  /insult|tweet|truth social|\bsays?\b|mention|nickname|pardon|arrest|divorce|resign|\bwear|attend|handshake|duty rate|what will .* say/i;
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  SECTIONS = [
    ['coins', 'Price levels'],
    ['Fed', 'The Fed'],
    ['Economy', 'The economy'],
    ['Crypto', 'Crypto'],
    ['Stocks', 'Stocks'],
  ],
  few = (id) => (innerWidth < 761 ? (id === 'coins' ? 6 : 3) : id === 'coins' ? 99 : 6);

/** the row of yesterday's line for a bar of `len` cells, counted from the foot; null when it is too near the bar's end to be told apart */
export const since = (len, old) => {
  const was = Math.max(1, Math.round(old));
  return Math.abs(was - Math.max(1, Math.round(len))) >= NEAR ? was : null;
};
/** where the figure of a bar stands, in cells from the foot: on the bar, or on yesterday's line when there are not `room` cells for it under that line */
export const stand = (len, old, room) => {
  const was = since(len, old),
    over = was == null ? 0 : was - Math.max(1, Math.round(len));
  return over > 0 && over < room ? was : Math.max(1, len);
};
/** a bar of light in P (w × h cells), standing on the last row: x its middle, n cells wide, len tall, nothing above its end. old: where it stood
 *  yesterday, a short line across it, or over it when it fell. C: its five shades · M: the shade of that line · k: how bright · lum(column) */
export function rib(P, w, h, { x, n, len, old = len, C, M, k = 1, lum }) {
  const x0 = Math.round(x - n / 2),
    nf = Math.max(1, Math.round(n / 7)),
    one = n / nf,
    long = Math.max(1, Math.round(len)),
    was = since(len, old),
    fall = 2.5 + long * 0.45;
  for (let i = 0; i < n; i++) {
    const c = x0 + i;
    if (c < 0 || c >= w) continue;
    const u = (i + 0.5) / one,
      g = flute(u - Math.floor(u), one) * k * (lum ? lum(c) : 1),
      by = c & 7;
    for (let d = 0; d < long; d++) {
      const y = h - long + d;
      if (y < 0) continue;
      const l = 4.3 * (0.24 + 0.76 * Math.exp(-d / fall)) * g,
        q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + by] ? 1 : 0);
      if (q) P[y * w + c] = C[Math.min(4, q)];
    }
  }
  if (was != null) line(P, w, h, x0 - 1, x0 + n, h - was, M, was > 4 && long - was > 3);
}
/** the short line of yesterday, from column a to column b on row y; inside a bar tall enough, a dark row on each side sets it apart */
function line(P, w, h, a, b, y, M, inside) {
  for (let c = Math.max(0, a); c <= Math.min(w - 1, b); c++) {
    if (y >= 0 && y < h) P[y * w + c] = M;
    if (inside) for (const v of [y - 1, y + 1]) if (v >= 0 && v < h) P[v * w + c] = 0;
  }
}
/** where the bars of a question stand in W px, at most `most` px each, after `left` px: the middle of each one, the line of the price between the two
 *  strikes around it (or inside the range it is in), and its label: under the line, no nearer than `keep` px to the middle of a bar beside it */
export function seats(ribs, s, p, W, most, left = 0, keep = Infinity) {
  const groups = 1 + Math.max(0, ...ribs.map((r) => r.g)),
    gap = s.gap == null ? 0 : 1.25,
    units = ribs.length + gap + (groups - 1) * 0.7,
    slot = Math.min((W - left) / units, most),
    x0 = left + (W - left - slot * units) / 2,
    xs = ribs.map((r, i) => x0 + slot * (i + 0.5 + (s.gap != null && i >= s.gap ? gap : 0) + r.g * 0.7));
  let line = null,
    lab = null;
  if (s.gap != null) {
    const a = s.near[0],
      b = s.near[1],
      f = a != null && b != null ? clamp((p - a) / (b - a)) : 0.5;
    line = x0 + slot * (s.gap + 0.1 + f * (gap - 0.2));
    const mid = x0 + slot * (s.gap + gap / 2),
      free = Math.max(0, slot * (gap / 2 + 0.5) - keep);
    lab = mid + Math.max(-free, Math.min(free, line - mid));
  } else {
    const i = s.one && p > 0 ? ribs.findIndex((x) => x.side === 'mid') : -1,
      r = ribs[i];
    if (r && Number.isFinite(r.hi)) line = xs[i] + slot * 0.8 * (clamp((p - r.lo) / (r.hi - r.lo)) - 0.5);
  }
  return { xs, slot, line, lab };
}

/**
 * el: the box · o: { price(base) → { px, ch } or null, group(base), named(title) → base or null, head(base) → its logo and name, logo(base), open(base),
 * inks() → { up, dn, mid, cut, hold, hike, own }, band: the head of the page, icon(name), go(slug) → address, week(id) → promise of [[t, odds], …], pick: { base: slug }, keep(pick) }
 */
export function createPredictions(el, o) {
  const st = {
    d: null,
    f: '',
    q: '',
    cards: new Map(),
    out: new Map(),
    more: new Set(),
    pick: { ...(o.pick || {}) },
    raf: 0,
    n: 0,
    was: 0,
    held: [],
    over: false,
    b: [],
  };
  el.classList.add('pq');
  el.innerHTML =
    '<div class="pq-moved" hidden></div><div class="pq-main"></div><aside class="pq-bets" hidden><h2>Bets as they come</h2><div class="pb-l"></div></aside>';
  const $ = (s) => el.querySelector(s),
    main = $('.pq-main'),
    moved = $('.pq-moved'),
    bets = $('.pq-bets'),
    tape = $('.pb-l'),
    lit = () => document.documentElement.dataset.theme === 'light',
    put = (e, h) => {
      if (e && e._h !== h) {
        e._h = h;
        e.innerHTML = h;
      }
    },
    phone = () => innerWidth < 761;
  const pal = (() => {
    let at = '',
      P = {};
    return (side) => {
      const I = o.inks(),
        k = JSON.stringify(I) + lit();
      if (k !== at) {
        at = k;
        P = {};
      }
      return (P[side] ||= shades(rgb(I[side || 'own']), lit()));
    };
  })();

  /* ---------- what goes on the page ---------- */
  /** one question for each way of asking and each day: the busiest that still has something open */
  function tabsOf(base, events) {
    const p = o.price(base)?.px,
      L = events
        .map((e) => ({ e, s: shape(e, p, 9) }))
        .filter((x) => (x.s && x.s.gap !== null) || x.s?.kind === 'range'),
      out = [];
    for (const x of L.sort((a, b) => (b.e.vol24 || 0) - (a.e.vol24 || 0))) {
      x.way = x.s.kind === 'touch' ? 'by' : 'on';
      x.day = dayOf(x.e.end);
      const same = out.find((y) => y.way === x.way && y.day === x.day),
        open = (y) => y.s.ribs.filter((r) => r.odds > 0.04 && r.odds < 0.96).length;
      if (!same) out.push(x);
      else if (open(x) > open(same) + 1 || (open(same) < 2 && open(x) > open(same))) out[out.indexOf(same)] = x;
    }
    return out.slice(0, 5).sort((a, b) => Date.parse(a.e.end) - Date.parse(b.e.end) || (a.way < b.way ? 1 : -1));
  }
  function list(d) {
    const out = [],
      seen = new Set(),
      named = new Map(),
      add = (base, e) => {
        if (!named.has(base)) named.set(base, []);
        if (!named.get(base).some((x) => x.slug === e.slug)) named.get(base).push(e);
      };
    for (const c of d.coins || []) for (const e of c.events) add(c.base, e);
    const rest = [];
    for (const e of d.macro || []) {
      if (/^fed decisions/i.test(e.title) || GOSSIP.test(e.title)) continue;
      const b = o.named(e.title);
      if (b && o.price(b)) add(b, e);
      else rest.push(e);
    }
    for (const [base, evs] of named) {
      const tabs = tabsOf(base, evs),
        group = o.group(base) === 'Crypto' ? 'Crypto' : 'Stocks';
      for (const e of evs) seen.add(e.slug);
      if (tabs.length)
        out.push({
          key: `p:${base}`,
          sec: 'coins',
          group,
          base,
          tabs,
          vol: evs.reduce((a, e) => a + (e.vol24 || 0), 0),
        });
      const shown = new Set(tabs.map((t) => t.e.slug));
      let n = 0;
      for (const e of evs) {
        if (shown.has(e.slug) || n > 1 || ['touch', 'end', 'range'].includes(shape(e, o.price(base)?.px, 9)?.kind))
          continue;
        const s = shape(e, null, 9);
        if (!s || s.kind === 'touch') continue;
        n++;
        out.push({ key: `q:${e.slug}`, sec: group, base, tabs: [{ e, s }], vol: e.vol24 || 0 });
      }
    }
    // the Fed's meetings side by side: a cut, no change, a rise
    const meets = rest
      .filter((e) => /^fed decision in \w+/i.test(e.title))
      .map((e) => ({ e, s: shape(e, null, 9) }))
      .filter((x) => x.s?.kind === 'step')
      .sort((a, b) => Date.parse(a.e.end) - Date.parse(b.e.end))
      .slice(0, 3);
    if (meets.length > 1)
      out.push({ key: 'fed', sec: 'Fed', title: 'What the Fed decides at each meeting', meets, vol: Infinity });
    for (const e of rest) {
      if (seen.has(e.slug) || (meets.length > 1 && meets.some((m) => m.e === e))) continue;
      seen.add(e.slug);
      const s = shape(e, null, 9);
      if (s)
        out.push({ key: `q:${e.slug}`, sec: e.group === 'Fed' ? 'Fed' : e.group, tabs: [{ e, s }], vol: e.vol24 || 0 });
    }
    return out;
  }
  const hit = (c) =>
    !st.q ||
    [
      c.base,
      c.title,
      o.price(c.base)?.name,
      ...(c.tabs || []).flatMap((t) => [t.e.title, ...t.e.markets.map((m) => m.q)]),
    ].some((x) => (x || '').toLowerCase().includes(st.q));

  /* ---------- one card ---------- */
  function card(c) {
    const a = document.createElement('article');
    a.className = 'pq-c';
    a.dataset.k = c.key;
    a.innerHTML = `<header></header><div class="pq-t"></div><p class="pq-cap"></p><div class="pq-air"><canvas aria-hidden="true"></canvas><i class="pq-half">50%</i><div class="pq-rs"></div><b class="pq-now" hidden></b></div><div class="pq-g"></div><div class="pq-f"><span></span><i></i></div>`;
    const q = (s) => a.querySelector(s),
      k = {
        el: a,
        c,
        head: q('header'),
        tabs: q('.pq-t'),
        cap: q('.pq-cap'),
        half: q('.pq-half'),
        air: q('.pq-air'),
        cv: q('canvas'),
        rs: q('.pq-rs'),
        now: q('.pq-now'),
        grp: q('.pq-g'),
        say: q('.pq-f span'),
        vol: q('.pq-f i'),
        ribs: [],
        byId: new Map(),
        line: { x: null, to: null },
        hot: null,
        week: null,
        busy: 0,
        seen: false,
        W: 0,
      };
    a.addEventListener('pointerover', (e) => {
      const r = e.target.closest('.pq-r');
      if (r && e.pointerType !== 'touch') heat(k, r.dataset.id);
    });
    a.addEventListener('pointerleave', () => heat(k, null));
    a.addEventListener('focusin', (e) => {
      const r = e.target.closest('.pq-r');
      if (r?.matches(':focus-visible')) heat(k, r.dataset.id);
    });
    a.addEventListener('focusout', () => heat(k, null));
    k.air.addEventListener('pointermove', (e) => {
      if (k.week?.h) {
        const b = k.air.getBoundingClientRect(),
          x0 = LEFT * CELL;
        k.week.at = clamp((e.clientX - b.left - x0) / (b.width - x0));
        say(k);
        wake(k, 60);
      }
    });
    k.air.addEventListener('pointerleave', () => {
      if (k.week) {
        k.week.at = null;
        say(k);
        wake(k, 60);
      }
    });
    a.addEventListener('click', (e) => {
      const r = e.target.closest('.pq-r'),
        t = e.target.closest('[data-slug]'),
        b = e.target.closest('[data-b]');
      if (r) week(k, r.dataset.id);
      else if (e.target.closest('button.pq-back')) week(k, null);
      else if (t) {
        st.pick[c.base] = t.dataset.slug;
        o.keep?.(st.pick);
        k.week = null;
        fill(k, true);
      } else if (b) {
        e.preventDefault();
        o.open(b.dataset.b);
      }
    });
    a.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && k.week && k.ribs.length > 1) {
        e.stopPropagation();
        week(k, null);
      }
    });
    seen.observe(k.air);
    size.observe(k.air);
    k.air._k = k;
    return k;
  }
  const seen = new IntersectionObserver(
      (L) => {
        for (const x of L) {
          const k = x.target._k;
          k.seen = x.isIntersecting;
          if (k.seen) {
            wake(k);
            if (k.bars && k.ribs.length === 1 && !k.week) week(k, k.ribs[0].id, true);
          }
        }
      },
      { rootMargin: '80px' },
    ),
    size = new ResizeObserver((L) => {
      for (const x of L) {
        const k = x.target._k;
        if (k.air.clientWidth && k.air.clientWidth !== k.W) {
          place(k, true);
          wake(k);
        }
      }
    });
  /** the question a card shows: the one picked, else the busiest */
  const current = (c) =>
    c.meets
      ? null
      : c.tabs.find((t) => t.e.slug === st.pick[c.base]) ||
        c.tabs.reduce((a, b) => ((b.e.vol24 || 0) > (a.e.vol24 || 0) ? b : a));
  function ribsOf(c, t, W) {
    const most = Math.max(4, Math.floor((W - LEFT * CELL) / 38) - 1);
    if (!c.meets) {
      const p = c.sec === 'coins' ? o.price(c.base)?.px : null,
        s = shape(t.e, p, Math.min(9, most)) || t.s;
      return { s, ribs: s.ribs.map((r) => ({ ...r, g: 0, slug: t.e.slug })), p };
    }
    // of a meeting: the cuts together, no change, the rises together. A click opens the likeliest of them
    const ribs = c.meets.flatMap(({ e }, g) => {
      const s = shape(e, null, 9);
      return ['cut', 'hold', 'hike'].map((side) => {
        const L = (s?.ribs || []).filter((r) => r.side === side),
          first = L.reduce((a, b) => (!a || b.odds > a.odds ? b : a), null);
        return {
          id: first?.id || `${e.slug}:${side}`,
          ids: L.map((r) => r.id),
          tag: { cut: 'Cut', hold: 'Hold', hike: 'Rise' }[side],
          say: `${{ cut: 'a cut', hold: 'no change', hike: 'a rise' }[side]} in ${dayOf(e.end).split(' ')[1]}`,
          side,
          g,
          slug: e.slug,
          vol: L.reduce((a, r) => a + r.vol, 0),
          odds: L.reduce((a, r) => a + r.odds, 0),
          was: L.length && L.every((r) => r.was != null) ? L.reduce((a, r) => a + r.was, 0) : null,
        };
      });
    });
    return { s: { kind: 'step', gap: null }, ribs, p: null };
  }
  function fill(k, fresh) {
    const { c } = k,
      t = current(c),
      W = k.air.clientWidth || 360,
      { s, ribs, p } = ribsOf(c, t, W);
    k.t = t;
    k.s = s;
    k.p = p;
    k.bars = s.kind === 'text';
    k.el.classList.toggle('bars', k.bars);
    const L = c.sec === 'coins' ? o.price(c.base) : null;
    put(
      k.head,
      c.sec === 'coins'
        ? `<a href="/coin/${encodeURIComponent(c.base)}" data-b="${esc(c.base)}" class="pq-n">${o.head(c.base)}</a><span class="pq-px"><b>${px(L?.px)}</b><span class="${cls(L?.ch)}">${pct(L?.ch)}</span></span>`
        : `${c.base ? `<a href="/coin/${encodeURIComponent(c.base)}" data-b="${esc(c.base)}" class="pq-l" aria-label="${esc(c.base)}">${o.logo(c.base)}</a>` : ''}<h3>${esc(c.title || titled(t.e))}</h3>${c.meets ? '' : `<a class="pq-go" href="${o.go(t.e.slug)}" target="_blank" rel="noopener" aria-label="Open on Polymarket" data-tip="Open on Polymarket">${o.icon('out')}</a>`}`,
    );
    if (!k.week)
      put(
        k.tabs,
        c.sec === 'coins'
          ? `${c.tabs.length < 2 ? `<span class="pq-one">${CAPTION[t.s.kind](t.day)}</span>` : `<div class="seg small">${c.tabs.map((x) => `<button type="button" data-slug="${esc(x.e.slug)}" class="${x === t ? 'on' : ''}" aria-pressed="${x === t}">${x.way} ${x.day}</button>`).join('')}</div>`}<a class="pq-go" href="${o.go(t.e.slug)}" target="_blank" rel="noopener" aria-label="${esc(clean(t.e.title))}, on Polymarket" data-tip="${esc(clean(t.e.title))}, on Polymarket">${o.icon('out')}</a>`
          : '',
      );
    k.tabs.hidden = !k.tabs.innerHTML;
    if (!k.week) put(k.cap, c.sec === 'coins' && c.tabs.length > 1 ? CAPTION[t.s.kind](t.day) : '');
    const seg = k.tabs.firstElementChild,
      on = seg?.querySelector?.('.on');
    if (on && seg.scrollWidth > seg.clientWidth) seg.scrollLeft = on.offsetLeft - seg.offsetLeft - 30;
    // keep the light of the ribs that stay, let the others go
    const had = k.byId;
    k.byId = new Map();
    k.ribs = ribs.map((r) => {
      const h = had.get(r.id),
        x = Object.assign(h || { len: 0, old: 0, k: 1, flare: 0, y: null }, r);
      if (!h) {
        x.el = document.createElement('button');
        x.el.type = 'button';
        x.el.className = 'pq-r';
        x.el.innerHTML = '<span class="pq-o"></span><span class="pq-s"></span>';
        x.o = x.el.children[0];
        x.s = x.el.children[1];
      }
      x.el.dataset.id = r.id;
      k.byId.set(r.id, x);
      return x;
    });
    if (fresh || k.ribs.length !== k.rs.children.length || k.ribs.some((r, i) => r.el !== k.rs.children[i]))
      k.rs.replaceChildren(...k.ribs.map((r) => r.el));
    for (const r of k.ribs) {
      const d = pts(r);
      put(r.o, `<b>${pc(r.odds)}</b>`);
      put(r.s, esc(r.tag));
      const lab = `${up1(r.say)}: ${pc(r.odds)}${d ? `, ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} points in a day` : ''}. Its week`;
      if (r.lab !== lab) {
        r.lab = lab;
        r.el.setAttribute('aria-label', lab);
      }
    }
    put(k.grp, c.meets ? c.meets.map((m) => `<span>${dayOf(m.e.end)}</span>`).join('') : '');
    k.grp.hidden = !c.meets;
    place(k, fresh);
    say(k);
    wake(k, 700);
  }
  /** how many rows up the 50% line is, on a sheet of h rows */
  const half = (h) => Math.round((h - HEAD) / 2);
  /** where everything goes: x of each bar, its height, the price between the two strikes around it */
  function place(k, jump) {
    const W = k.air.clientWidth,
      H = k.air.clientHeight;
    if (!W) return;
    k.W = W;
    const w = Math.ceil(W / CELL),
      rows = k.bars && !k.week,
      h = Math.floor((H - (rows ? 0 : 18)) / CELL);
    k.half.hidden = rows;
    k.half.style.bottom = `${18 + half(h) * CELL - 7}px`;
    if (!k.sheet || k.sheet.w !== w || k.sheet.h !== h) k.sheet = sheet(k.cv, w, h, CELL);
    if (k.week) return;
    if (rows) {
      const row = Math.min(38, H / k.ribs.length);
      k.ribs.forEach((r, i) => {
        r.y0 = Math.round((i * row + 18) / CELL);
        r.to = r.odds * w;
        r.toOld = (r.was ?? r.odds) * w;
        r.el.style.cssText = `left:0;width:100%;top:${i * row}px;height:${row}px`;
        if (jump) {
          r.len = still() ? r.to : r.len;
        }
      });
      return;
    }
    const { xs, slot, line, lab } = seats(
        k.ribs,
        k.s,
        k.p,
        W,
        k.c.meets ? 60 : 84,
        LEFT * CELL,
        px(k.p).length * 3.2 + 24,
      ),
      room = h - HEAD;
    k.slot = slot;
    k.ribs.forEach((r, i) => {
      r.x = xs[i];
      r.to = r.odds * room;
      r.toOld = (r.was ?? r.odds) * room;
      if (jump && still()) {
        r.len = r.to;
        r.old = r.toOld;
      }
      r.el.style.cssText = `left:${(r.x - slot / 2).toFixed(1)}px;width:${slot.toFixed(1)}px`;
    });
    // the line: between the nearest strikes, or inside the range the price is in
    const L = k.line;
    L.to = line;
    L.lab = lab;
    if (L.x == null || jump || L.to == null) L.x = L.to;
    k.now.hidden = L.lab == null;
    if (L.lab != null) {
      put(k.now, px(k.p));
      k.now.style.transform = `translateX(${L.lab.toFixed(1)}px) translateX(-50%)`;
    }
    if (k.c.meets)
      [...k.grp.children].forEach((x, g) => {
        x.style.left = `${k.ribs[g * 3 + 1]?.x.toFixed(1)}px`;
      });
  }
  /** the line under the ribs: what the odds say, or the rib under the pointer */
  function say(k) {
    const r = k.byId.get(k.hot),
      w = k.week,
      vol = k.c.meets ? k.c.meets.reduce((a, m) => a + (m.e.vol24 || 0), 0) : k.t.e.vol24;
    if (w) {
      const h = w.h,
        i = h && w.at != null ? at(h, h[0][0] + w.at * (h.at(-1)[0] - h[0][0])) : null,
        d = i && new Date(i[0]);
      put(
        k.say,
        !h
          ? w.none
            ? 'No history for this one'
            : 'Reading its week…'
          : i
            ? `${DAY[d.getUTCDay()]} ${d.getUTCDate()}, ${hm(i[0])} UTC <b>${pc(i[1])}</b>`
            : `A week ago <b>${pc(h[0][1])}</b>, now <b>${pc(w.r.odds)}</b>`,
      );
      return put(k.vol, '');
    }
    const d = r && pts(r);
    put(
      k.say,
      r
        ? `${up1(esc(r.say))} <b>${pc(r.odds)}</b>${d ? ` ${mark(d)} in a day` : ''}`
        : k.c.meets
          ? ''
          : gist(k.t.e, k.s, k.p),
    );
    put(k.vol, r ? (r.vol >= 1 ? `${usd(r.vol)} bet today` : 'no bet today') : vol ? `${usd(vol)} bet today` : '');
  }
  const at = (h, t) => {
    let i = h.length - 1;
    while (i > 0 && h[i][0] > t) i--;
    return h[i];
  };
  function heat(k, id) {
    if (k.hot === id || k.week) return;
    k.hot = id;
    say(k);
    wake(k, 420);
  }
  /** a rib opened: its odds over seven days in the place of the ribs. Null: back to all of them */
  async function week(k, id, alone) {
    const r = id && k.byId.get(id);
    k.hot = null;
    k.rs.hidden = !!r;
    k.now.hidden = !!r || k.line.lab == null;
    k.grp.hidden = !!r || !k.c.meets;
    k.el.classList.toggle('week', !!r);
    if (!r) {
      k.week = null;
      k.half.hidden = false;
      k.wk?.remove();
      fill(k);
      k.rs.querySelector('.pq-r')?.focus({ preventScroll: true });
      return;
    }
    const w = (k.week = { r, h: null, at: null, grow: still() ? 1 : 0 });
    place(k);
    k.tabs.hidden = false;
    put(k.cap, 'Its chance, hour by hour, over a week');
    put(
      k.tabs,
      alone
        ? `<span class="pq-back"><b>${esc(r.tag)}</b></span><span class="pq-big">${pc(r.odds)}${pts(r) ? `${mark(pts(r))}<small>in a day</small>` : ''}</span>`
        : `<button type="button" class="pq-back">${o.icon('right')}<b>${esc(up1(r.say))}</b>${k.c.meets || k.c.sec !== 'coins' ? '' : `<span>${current(k.c).way} ${current(k.c).day}</span>`}</button><span class="pq-big">${pc(r.odds)}</span>`,
    );
    if (!alone) k.tabs.firstChild.focus({ preventScroll: true });
    say(k);
    wake(k, 300);
    const h = (await o.week(r.id).catch(() => null))?.map(([t, p]) => [t, r.flip ? 1 - p : p]);
    if (k.week !== w) return;
    if (!(h?.length > 2)) {
      w.none = true;
      return say(k);
    }
    w.h = h;
    say(k);
    const a = h[0][0],
      span = h.at(-1)[0] - a,
      days = [];
    for (let t = Math.ceil(a / 86400_000) * 86400_000; t < h.at(-1)[0]; t += 86400_000) {
      const x = (t - a) / span;
      if (x > 0.03 && x < 0.94)
        days.push(
          `<span style="left:calc(${LEFT * CELL}px + (100% - ${LEFT * CELL}px) * ${x.toFixed(4)})">${new Date(t).getUTCDate()} ${new Date(t).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</span>`,
        );
    }
    k.wk?.remove();
    k.wk = Object.assign(document.createElement('div'), { className: 'pq-wk', innerHTML: days.join('') });
    k.air.append(k.wk);
    wake(k, 900);
  }

  /* ---------- the light ---------- */
  function vertical(k, t, dt) {
    const { w, h, px: P } = k.sheet,
      ease = 1 - Math.exp(-dt / 110),
      calm = still(),
      glint = ((t / 8200) % 1) * 1.5 - 0.25;
    let move = false;
    P.fill(0);
    const near = (a, b, d) => {
        if (Math.abs(a - b) < d || calm) return b;
        move = true;
        return a + (b - a) * ease;
      },
      faint = pal('hold')[1],
      was = pal('mid')[2];
    for (let x = LEFT; x < w; x += 4) P[(h - half(h)) * w + x] = faint;
    k.ribs.forEach((r) => {
      r.len = near(r.len, r.to, 0.15);
      r.old = near(r.old, r.toOld, 0.15);
      r.k = near(r.k, !k.hot || k.hot === r.id ? 1 : 0.4, 0.02);
      r.flare *= Math.exp(-dt / 420);
      if (r.flare > 0.02) move = true;
      const up = calm ? 0 : Math.min(1, r.len / 12) * r.flare * 2.4;
      rib(P, w, h, {
        x: r.x / CELL,
        n: wide(k.slot, CELL),
        len: r.len + up,
        old: r.old,
        C: pal(r.side === 'mid' ? 'hold' : r.side),
        M: was,
        k: r.k,
        lum: (x) =>
          (0.94 + 0.06 * Math.sin(t / 640 + x * 0.05)) *
          (1 + r.flare * 0.9 + (calm ? 0 : 0.28 * Math.exp(-(((x / w - glint) / 0.05) ** 2)))),
      });
      const y = -Math.min((stand(r.len + up, r.old, 7) + 0.8) * CELL, (h - 5) * CELL);
      if (r.y == null || Math.abs(r.y - y) > 0.4) {
        r.y = y;
        r.o.style.transform = `translate(-50%, ${y.toFixed(1)}px)`;
      }
      const off = !!k.hot && k.hot !== r.id;
      if (r.off !== off) {
        r.off = off;
        r.el.classList.toggle('off', off);
      }
    });
    const L = k.line;
    if (L.to != null) {
      L.x = near(L.x, L.to, 0.05);
      const x = Math.max(0, Math.min(w - 1, Math.round(L.x / CELL - 0.5))),
        W = pal('mid')[3];
      for (let y = 0; y < h; y++) P[y * w + x] = W;
    }
    k.sheet.show();
    return move;
  }
  function horizontal(k, t, dt) {
    const { w, h, px: P } = k.sheet,
      ease = 1 - Math.exp(-dt / 110),
      calm = still();
    let move = false;
    P.fill(0);
    const near = (a, b) => {
      if (Math.abs(a - b) < 0.2 || calm) return b;
      move = true;
      return a + (b - a) * ease;
    };
    for (const r of k.ribs) {
      r.len = near(r.len, r.to);
      r.old = near(r.old, r.toOld);
      r.k = near(r.k, !k.hot || k.hot === r.id ? 1 : 0.4);
      r.flare *= Math.exp(-dt / 420);
      if (r.flare > 0.02) move = true;
      const C = pal(r.side),
        long = Math.max(1, Math.round(r.len + r.flare * 3)),
        was = Math.round(r.old),
        fall = 5 + long * 0.5;
      for (let v = 0; v < 3; v++) {
        const y = r.y0 + v,
          g = [0.8, 1, 0.6][v] * r.k * (1 + r.flare * 0.8);
        if (y >= h) continue;
        for (let x = 0; x < w; x++) {
          const d = long - 1 - x,
            l = d < 0 ? 0 : 4.2 * g * (0.24 + 0.76 * Math.exp(-d / fall)),
            q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
          if (q) P[y * w + x] = C[Math.min(4, q)];
          else if (v === 2 && !(x & 3)) P[y * w + x] = pal('hold')[1];
        }
      }
      if (Math.abs(was - long) >= NEAR)
        for (let v = -1; v < 4; v++)
          for (const x of was < long ? [was - 1, was, was + 1] : [was]) {
            const y = r.y0 + v;
            if (y >= 0 && y < h && x >= 0 && x < w) P[y * w + x] = x === was ? pal('mid')[2] : 0;
          }
    }
    k.sheet.show();
    return move;
  }
  function weekly(k, t, dt) {
    const { w, h, px: P } = k.sheet,
      W = k.week,
      calm = still();
    P.fill(0);
    const faint = pal('hold')[1];
    for (let x = LEFT; x < w; x += 4) P[(h - half(h)) * w + x] = faint;
    if (!W.h) {
      k.sheet.show();
      return true;
    }
    const H = W.h,
      a = H[0][0],
      span = H.at(-1)[0] - a,
      C = pal(W.r.side),
      room = h - HEAD,
      wide = w - LEFT;
    W.grow = calm ? 1 : Math.min(1, W.grow + dt / 620);
    const hot = W.at == null ? -1 : LEFT + Math.round(W.at * (wide - 1));
    let j = 0;
    for (let x = LEFT; x < w; x++) {
      const T = a + span * ((x - LEFT) / (wide - 1));
      while (j < H.length - 2 && H[j + 1][0] <= T) j++;
      const p = H[j],
        q2 = H[j + 1] || p,
        v = p[1] + (q2[1] - p[1]) * clamp((T - p[0]) / Math.max(1, q2[0] - p[0])),
        long = Math.max(1, Math.round(v * room * clamp(W.grow * 1.6 - (x / w) * 0.6))),
        g = 0.95 + 0.05 * Math.sin(t / 700 + x * 0.07),
        fall = 3 + long * 0.34;
      for (let d = 0; d < long; d++) {
        const y = h - long + d;
        if (y < 0) continue;
        const l = 4.3 * g * (0.2 + 0.8 * Math.exp(-d / fall)),
          q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
        if (q) P[y * w + x] = C[Math.min(4, q)];
      }
      if (x === hot) for (let y = 0; y < h; y++) P[y * w + x] = pal('mid')[3];
    }
    k.sheet.show();
    return W.grow < 1;
  }
  const draw = (k, t, dt) => (k.week ? weekly : k.bars ? horizontal : vertical)(k, t, dt);
  function frame(t) {
    st.raf = 0;
    if (!el.isConnected || !el.clientWidth || document.hidden) {
      st.was = 0;
      return;
    }
    const dt = Math.min(90, st.was ? t - st.was : 16),
      calm = still();
    st.was = t;
    st.n++;
    let any = false,
      i = 0;
    // every frame while something moves on a card, one in four once its light only sways, each card in its turn
    for (const k of st.cards.values()) {
      i++;
      if (!k.seen || !k.sheet || !k.el.isConnected) continue;
      const late = (k.dt || 0) + dt;
      if (t < k.busy) any = true;
      else if (calm || (st.n + i) % 4) {
        k.dt = late;
        if (!calm) any = true;
        continue;
      }
      any = !calm || any;
      k.dt = 0;
      if (draw(k, t, Math.min(120, late))) k.busy = Math.max(k.busy, t + 120);
    }
    if (strip.L.length && !calm && st.n % 4 === 0) strip.draw(t);
    if (any) st.raf = requestAnimationFrame(frame);
    else st.was = 0;
  }
  function wake(k, ms = 300) {
    if (k) k.busy = Math.max(k.busy, performance.now() + ms);
    st.raf ||= requestAnimationFrame(frame);
  }

  /* ---------- what moved since yesterday ---------- */
  const strip = {
    L: [],
    key: '',
    draw(t) {
      for (const x of strip.L) {
        const S = x.sheet;
        if (!S) continue;
        const { w, h, px: P } = S,
          C = pal(x.d > 0 ? 'up' : 'dn'),
          G = pal('hold'),
          a = Math.round(Math.min(x.now, x.was) * w),
          b = Math.round(Math.max(x.now, x.was) * w),
          sway = still() ? 0 : Math.sin(t / 900 + a);
        P.fill(0);
        for (let y = 0; y < h; y++)
          for (let i = 0; i < w; i++) {
            const g = [0.7, 1, 0.9, 0.55][y],
              from = x.d > 0 ? b - 1 - i : i - a,
              l =
                i < a
                  ? 1.5 * g
                  : i < b
                    ? (x.d > 0 ? 4.2 : 2.3) * g * (0.42 + 0.58 * Math.exp(-from / (5 + sway + (b - a) * 0.5)))
                    : y === 3 && !(i & 3)
                      ? 1
                      : 0,
              q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (i & 7)] ? 1 : 0);
            if (q) P[y * w + i] = i < a || i >= b ? G[Math.min(3, q)] : C[Math.min(4, q)];
          }
        S.show();
      }
    },
    set() {
      const L = [],
        per = new Map();
      for (const c of st.all || [])
        for (const t of c.tabs || c.meets) {
          const best = t.s.ribs
              .filter(
                (r) => r.was != null && r.vol > (c.sec === 'coins' ? 250 : 1000) && Math.abs(r.odds - r.was) >= 0.05,
              )
              .sort((a, b) => Math.abs(b.odds - b.was) - Math.abs(a.odds - a.was))[0],
            r =
              best && t.s.kind === 'end' && best.side === 'dn'
                ? { ...best, say: best.say.replace('below', 'above'), odds: 1 - best.odds, was: 1 - best.was }
                : best;
          if (r) L.push({ c, t, r, d: r.odds - r.was });
        }
      const most = phone() ? 5 : innerWidth < 1060 ? 3 : innerHeight < 860 ? 4 : 5,
        out = L.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
          .filter((x) => {
            const k = x.c.base || x.c.key;
            return !per.has(k) && per.set(k, 1);
          })
          .slice(0, most);
      moved.hidden = out.length < 3 || !!st.f || !!st.q;
      if (moved.hidden) {
        strip.L = [];
        strip.key = '';
        return;
      }
      const key = out.map((x) => x.r.id).join();
      if (key !== strip.key) {
        strip.key = key;
        moved.innerHTML = `<h2>Moved most in a day</h2><div class="pm-l" style="--n:${out.length}">${out.map((x) => `<button type="button" data-card="${esc(x.c.key)}" data-slug="${esc(x.t.e.slug)}" data-id="${esc(x.r.id)}">${x.c.base ? o.logo(x.c.base) : ''}<span class="pm-w"></span><span class="pm-v"></span><canvas aria-hidden="true"></canvas></button>`).join('')}</div>`;
      }
      strip.L = out.map((x, i) => {
        const b = moved.querySelectorAll('button')[i],
          cv = b.querySelector('canvas'),
          W = b.clientWidth - 1;
        put(
          b.querySelector('.pm-w'),
          x.t.way
            ? `<b>${esc(x.c.base)} ${esc(x.t.s.kind === 'range' ? x.r.tag : x.r.say)}</b><small>${x.t.way} ${x.t.day}</small>`
            : filled(x.t.e, x.r.say)
              ? dated(filled(x.t.e, x.r.say))
              : `<b>${esc(titled(x.t.e).replace(/[’']s Market Cap end of /, ' market cap, end of '))}</b><small>${esc(up1(x.r.say))}</small>`,
        );
        put(
          b.querySelector('.pm-v'),
          `<b>${pc(x.r.odds)}</b><span>${mark(pts(x.r))}<small>from ${pc(x.r.was)}</small></span>`,
        );
        return { now: x.r.odds, was: x.r.was, d: x.d, sheet: W > 30 ? sheet(cv, Math.floor(W / CELL), 4, CELL) : null };
      });
      strip.draw(performance.now());
    },
  };
  /** a question on its lines, and the day it ends on the one below */
  const dated = (q) => {
    const m = /^(.+) (on|by) (?:([A-Z][a-z]{2})[a-z]* (\d{1,2})|(\d{1,2}) ([A-Z][a-z]{2})[a-z]*)(?:,? (\d{4}))?$/.exec(
        q,
      ),
      year = m?.[7] && +m[7] !== new Date().getUTCFullYear() ? ` ${m[7]}` : '';
    return m ? `<b>${esc(m[1])}</b><small>${m[2]} ${m[4] || m[5]} ${m[3] || m[6]}${year}</small>` : `<b>${esc(q)}</b>`;
  };
  moved.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) show(b.dataset.card, b.dataset.slug, b.dataset.id);
  });
  /** brings a card on screen, on that question, and lights the rib */
  function show(key, slug, id) {
    const c = (st.all || []).find((x) => x.key === key);
    if (!c) return;
    if (c.sec === 'coins' && slug) {
      st.pick[c.base] = slug;
    }
    if (!st.cards.get(key)?.el.isConnected) {
      st.more.add(c.sec);
      lay();
    }
    const k = st.cards.get(key);
    if (!k) return;
    if (k.week) week(k, null);
    fill(k, true);
    k.el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
    setTimeout(() => {
      const r = [...k.byId.values()].find((x) => x.id === id || x.ids?.includes(id));
      if (r) {
        r.flare = 1.1;
        k.hot = r.id;
        say(k);
        wake(k, 1500);
        setTimeout(() => {
          if (k.hot === r.id && !k.el.matches(':hover')) heat(k, null);
        }, 2200);
      }
    }, 420);
  }

  /* ---------- the bets as they come ---------- */
  /** what a bet is on: { what: "BTC reaches 52,000", under: "by 27 Dec", base } */
  function betOn(b) {
    const x = st.out.get(b.id);
    if (!x) return null;
    const { e, m, base } = x,
      T = clean(e.title),
      touch = /^[↑↓]/.test(m.q.trim()),
      price =
        base &&
        !/revenue|guidance|market cap|capex|score|how many|customers|\bbps\b/i.test(e.title) &&
        /^[↑↓\d$<>]/.test(m.q.trim()),
      q = m.q.trim().replace(/^↑\s*/, 'reaches ').replace(/^↓\s*/, 'dips to '),
      // "How many rate cuts in 2027?", "2": two rate cuts in 2027
      count = /^\d/.test(q) && /^how many\s+(.+?)\??$/i.exec(T)?.[1],
      what = price
        ? `${base} ${!touch && /\babove\b/i.test(e.title) ? 'above ' : ''}${q}`
        : e.markets.length === 1 || m.q === e.title
          ? titled(e)
          : (count && `${q} ${count}`) ||
            filled(e, q) ||
            (/^(by )?\w+ \d{1,2}, \d{4}$/.test(q)
              ? `${T} by ${q.replace(/^by /i, '')}`
              : `${/\babove\b/i.test(e.title) && !/^above/i.test(q) ? 'above ' : ''}${q}`),
      under = price
        ? `${touch ? 'by' : 'on'} ${dayOf(e.end)}`
        : count || what === T || what.includes(' by ') || what === filled(e, q)
          ? ''
          : up1(
              T.replace(/^will\s+/i, '').replace(
                /(\s+be)?(\s+(above|over|below|under|between|by|at))?\s*(…|\.{3})\s*$/i,
                '',
              ),
            );
    return {
      what: up1(what.replace(/\s*(…|\.{3})\s*$/, '')),
      under,
      base,
      price,
      side: (UPDOWN.test(e.title) ? ['up', 'down'] : ['yes', 'no'])[b.for > 0 ? 0 : 1],
      gossip: GOSSIP.test(e.title),
    };
  }
  function lineOf(b) {
    const x = betOn(b);
    if (!x || x.gossip) return '';
    return `<button type="button" class="pb-r${b.usd >= 1000 ? ' big' : ''}" data-id="${esc(b.id)}" data-t="${+b.t}"><span class="pb-w">${x.base ? o.logo(x.base) : ''}<b>${esc(x.what)}</b></span><span class="pb-e"><time>${hm(b.t)}</time> ${esc(x.under)}</span><span class="pb-u">${usd(b.usd)} <i class="${b.for > 0 ? 'up' : 'dn'}">${x.side}</i></span><span class="pb-p">${pc(b.p)} chance</span></button>`;
  }
  /** a bet on what the page shows: the subject picked, the words typed */
  const mine = (b) => {
    const x = st.out.get(b.id);
    if (!x) return false;
    const g = x.base ? (o.group(x.base) === 'Crypto' ? 'Crypto' : 'Stocks') : x.e.group;
    return (
      (!st.f || (st.f === 'coins' ? !!x.base : g === st.f || x.e.group === st.f)) &&
      (!st.q || `${x.base || ''} ${o.price(x.base)?.name || ''} ${x.e.title}`.toLowerCase().includes(st.q))
    );
  };
  function betsIn(L, first) {
    if (first) {
      const h = L.filter(mine).map(lineOf).filter(Boolean).slice(0, 60);
      tape.innerHTML = h.join('');
      bets.hidden = !h.length;
      return;
    }
    const had = new Set(st.b.map((b) => `${b.t}|${b.id}|${b.usd}|${b.for}`));
    L = L.filter((b) => !had.has(`${b.t}|${b.id}|${b.usd}|${b.for}`));
    st.b = [...L, ...st.b].slice(0, 120);
    if (st.over) {
      st.held.push(...L);
      return;
    }
    enter(L);
  }
  function enter(L) {
    const h = L.filter(mine).map(lineOf).filter(Boolean);
    if (!h.length) return;
    bets.hidden = false;
    tape.insertAdjacentHTML('afterbegin', h.join(''));
    for (let i = 0; i < h.length; i++) tape.children[i]?.classList.add('new');
    while (tape.children.length > 60) tape.lastChild.remove();
  }
  tape.addEventListener('pointerenter', () => {
    st.over = true;
  });
  tape.addEventListener('pointerleave', () => {
    st.over = false;
    const L = st.held.splice(0).sort((a, b) => b.t - a.t);
    if (L.length) enter(L);
  });
  tape.addEventListener('click', (e) => {
    const b = e.target.closest('.pb-r');
    if (b) toBet(b.dataset.id);
  });
  function toBet(id) {
    const x = st.out.get(id);
    if (!x) return;
    const all = st.all || [],
      c = all.find((c) => (c.tabs || c.meets || []).some((t) => t.e.slug === x.e.slug));
    if (c) return show(c.key, x.e.slug, id);
    // asked twice ("in 2026", "in December"): the same outcome in the question that is shown, else Polymarket
    const word = shape(x.e, o.price(x.base)?.px, 40)?.ribs.find((r) => r.id === id)?.say,
      twin =
        word &&
        all
          .filter((c) => c.sec === 'coins' && c.base === x.base)
          .flatMap((c) =>
            c.tabs.map((t) => ({ c, t, r: t.day === dayOf(x.e.end) && t.s.ribs.find((r) => r.say === word) })),
          )
          .find((y) => y.r);
    if (twin) show(twin.c.key, twin.t.e.slug, twin.r.id);
    else open(o.go(x.e.slug), '_blank', 'noopener');
  }

  /* ---------- the head of the page: what the bettors expect ---------- */
  /** the range they give each asset, the busiest question first: each end is as likely as not to be touched by its date */
  function ranges() {
    return (st.all || [])
      .filter((c) => c.sec === 'coins')
      .map((c) => {
        const p = o.price(c.base)?.px,
          L = c.tabs
            .filter((t) => t.way === 'by')
            .map((t) => ({ c, p, t, v: evenOdds(t.e, p) }))
            .filter((x) => x.v),
          far = L.filter((x) => Date.parse(x.t.e.end) - Date.now() > 36 * 3600_000),
          by = (a, b) => Date.parse(a.t.e.end) - Date.parse(b.t.e.end) || (b.t.e.vol24 || 0) - (a.t.e.vol24 || 0);
        return (far.length ? far : L).sort(by)[0];
      })
      .filter(Boolean)
      .sort((a, b) => (b.t.e.vol24 || 0) - (a.t.e.vol24 || 0));
  }
  function top() {
    if (!o.band) return;
    if (!st.d?.at) return put(o.band, waiting('What people bet, next to the price', 'Reading Polymarket…'));
    const R = ranges(),
      a = R[0];
    R.splice(1, 99, ...R.slice(1).sort((x, y) => (y.t.day === a.t.day) - (x.t.day === a.t.day)));
    const far = (x) => [pct(x.v.lo / x.p - 1, 1), pct(x.v.hi / x.p - 1, 1)],
      at = (x) => [about(x.v.lo, x.t.s?.ribs), about(x.v.hi, x.t.s?.ribs)],
      out = [];
    for (const x of R.slice(1, 3))
      out.push(
        figure(
          `${esc(x.c.base)} touches by ${x.t.day}`,
          at(x).join('<small>or</small> '),
          `50% each, ${far(x)[0]} or ${far(x)[1]}`,
          `One chance in two that ${esc(x.c.base)} touches ${at(x)[0]} by ${x.t.day},\none in two that it touches ${at(x)[1]}.\nThey are ${far(x)[0]} and ${far(x)[1]} from its price now`,
          '',
          `data-card="${esc(x.c.key)}" data-slug="${esc(x.t.e.slug)}"`,
        ),
      );
    const day = a?.c.tabs
      .filter((t) => t.way === 'on')
      .map((t) => ({ t, b: likeliest(t.e, shape(t.e, a.p, 40) || t.s) }))
      .filter((x) => x.b)[0];
    if (day)
      out.push(
        figure(
          `${esc(a.c.base)} on ${day.t.day}, ${hm(Date.parse(day.t.e.end))} UTC`,
          `${pc(day.b.p)}`,
          `to be ${day.b.say}`,
          `Its price at ${hm(Date.parse(day.t.e.end))} UTC that day, the likeliest of the outcomes`,
          '',
          `data-card="${esc(a.c.key)}" data-slug="${esc(day.t.e.slug)}"`,
        ),
      );
    const fed = (st.all || []).find((c) => c.key === 'fed'),
      m = fed?.meets[0];
    if (m) {
      const W = [
        ['cut', 'a cut'],
        ['hold', 'no change'],
        ['hike', 'a rise'],
      ]
        .map(([side, say]) => ({ say, p: m.s.ribs.filter((r) => r.side === side).reduce((x, r) => x + r.odds, 0) }))
        .sort((x, y) => y.p - x.p);
      out.push(
        figure(
          `The Fed on ${dayOf(m.e.end)}`,
          `${pc(W[0].p)}<small>${W[0].say}</small>`,
          `${W[1].say} ${pc(W[1].p)}`,
          fed.meets.map((x) => `${dayOf(x.e.end)}: ${gist(x.e, x.s).replace('Likeliest ', '')}`).join('\n'),
          '',
          'data-card="fed"',
        ),
      );
    }
    const b = st.b
        .filter((x) => {
          const y = betOn(x);
          return y && y.price && x.p > 0.05 && x.p < 0.95;
        })
        .reduce((x, y) => (!x || y.usd > x.usd ? y : x), null),
      w = b && betOn(b),
      since = st.b.length ? Date.now() - Math.min(...st.b.map((x) => x.t)) : 0;
    if (b)
      out.push(
        figure(
          `Largest price bet, last ${since < 5400_000 ? `${Math.max(1, Math.round(since / 60_000))} min` : `${Math.round(since / 3600_000)}h`}`,
          `${usd(b.usd)}<small>on <i class="${b.for > 0 ? 'up' : 'dn'}">${w.side}</i></small>`,
          `${esc(w.what)} ${esc(w.under)}`,
          `${hm(b.t)} UTC, ${w.side} to: ${esc(w.what)}${w.under ? `, ${esc(w.under)}` : ''}`,
          '',
          `data-bet="${esc(b.id)}"`,
        ),
      );
    // each level has its own even odds: the two together are no range
    st.title = a
      ? `One chance in two that ${a.c.base} touches ${at(a)[1]} by ${a.t.day}, the same for ${at(a)[0]}`
      : '';
    put(
      o.band,
      `<div class="sm-h">${a ? `<h1>${esc(st.title.replace(a.t.day, a.t.day.replace(' ', '\u00a0')))}.</h1><p>That is ${far(a)[1].slice(1)} above its price now and ${far(a)[0].slice(1)} below. Odds from Polymarket, ${hm(st.at || Date.now())} UTC.</p>` : `<h1>What people bet, next to the price</h1><p>Odds from Polymarket, ${hm(st.at || Date.now())} UTC.</p>`}</div>${out.join('')}`,
    );
  }
  o.band?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-card], [data-bet]');
    if (!b) return;
    if (b.dataset.bet) toBet(b.dataset.bet);
    else show(b.dataset.card, b.dataset.slug);
  });

  /* ---------- the page ---------- */
  function lay() {
    const all = (st.all = st.d ? list(st.d) : []),
      keep = new Set(),
      box = [];
    for (const [id, name] of SECTIONS) {
      if (st.f && st.f !== id && !(id === 'coins' && (st.f === 'Crypto' || st.f === 'Stocks'))) continue;
      let L = all.filter(
        (c) =>
          c.sec === id && hit(c) && !(id === 'coins' && (st.f === 'Crypto' || st.f === 'Stocks') && c.group !== st.f),
      );
      if (!L.length) continue;
      if (id !== 'coins') L.sort((a, b) => b.vol - a.vol);
      const n = L.length;
      L = L.slice(0, st.more.has(id) || st.q ? 99 : few(id));
      let s = main.querySelector(`[data-sec="${id}"]`);
      if (!s) {
        s = document.createElement('section');
        s.dataset.sec = id;
        s.innerHTML = `<h2><b>${name}</b>${key(id === 'coins')}</h2><div class="pq-grid"></div><button type="button" class="pq-more" hidden></button>`;
        s.lastChild.onclick = () => {
          st.more.has(id) ? st.more.delete(id) : st.more.add(id);
          lay();
        };
      }
      const grid = s.children[1],
        els = L.map((c) => {
          let k = st.cards.get(c.key);
          if (!k) st.cards.set(c.key, (k = card(c)));
          else k.c = c;
          keep.add(c.key);
          return k.el;
        });
      if (els.length !== grid.children.length || els.some((x, i) => x !== grid.children[i]))
        grid.replaceChildren(...els);
      s.classList.toggle('mid', id === 'coins' && L.some((c) => current(c)?.s.ribs.some((r) => r.side === 'mid')));
      const more = s.lastChild;
      more.hidden = n <= few(id) || !!st.q;
      more.textContent = st.more.has(id) ? 'Show fewer' : `Show all ${n}`;
      box.push(s);
    }
    if (box.length !== main.children.length || box.some((x, i) => x !== main.children[i]))
      main.replaceChildren(
        ...(box.length
          ? box
          : [
              Object.assign(document.createElement('div'), {
                className: 'sub pad',
                textContent: st.d?.at ? 'Nothing matches this filter.' : 'Reading Polymarket…',
              }),
            ]),
      );
    for (const [key, k] of st.cards)
      if (keep.has(key)) {
        if (!k.week) fill(k);
        else if (k.ribs.length === 1) {
          k.t = current(k.c);
        }
      } else if (!all.some((c) => c.key === key)) {
        seen.unobserve(k.air);
        size.unobserve(k.air);
        st.cards.delete(key);
      }
    strip.set();
    top();
  }
  addEventListener('resize', () => {
    if (el.clientWidth) strip.set();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });
  new MutationObserver(() => {
    for (const k of st.cards.values()) k.busy = performance.now() + 200;
    wake();
    strip.draw(0);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  top();
  return {
    /** the questions: { coins, macro, bets, at } */
    set(d) {
      st.d = d;
      st.at = d.now;
      st.out.clear();
      for (const c of d.coins || [])
        for (const e of c.events) for (const m of e.markets) st.out.set(m.id, { e, m, base: c.base });
      for (const e of d.macro || [])
        for (const m of e.markets) if (!st.out.has(m.id)) st.out.set(m.id, { e, m, base: o.named(e.title) });
      lay();
      if (!st.b.length) st.b = (d.bets || []).slice(0, 120);
      if (st.b.length && !st.over) betsIn(st.b, true);
    },
    /** what moved: odds { id: yes }, bets */
    live({ odds = {}, bets: B = [], at: now }) {
      st.at = now || st.at;
      const by = new Map();
      for (const c of [...(st.d?.coins || []).flatMap((x) => x.events), ...(st.d?.macro || [])])
        for (const m of c.markets)
          if (m.id in odds) {
            const v = odds[m.id];
            by.set(m.id, v == null ? 0 : v - m.yes);
            m.thin = v == null || undefined;
            m.yes = v ?? m.yes;
          }
      const flare = (id, v) => {
        for (const k of st.cards.values())
          if (k.seen)
            for (const r of k.ribs)
              if (r.id === id || r.ids?.includes(id)) {
                r.flare = Math.min(1.2, r.flare + v);
                wake(k, 500);
              }
      };
      if (by.size) {
        lay();
        for (const [id, d] of by) flare(id, Math.min(0.9, 0.2 + Math.abs(d) * 12));
      }
      if (B.length) {
        betsIn(B, !tape.children.length);
        if (!still())
          B.slice(0, 24).forEach((b, i) =>
            setTimeout(() => flare(b.id, Math.min(1, 0.2 + Math.log10(1 + b.usd) * 0.16)), i * 140),
          );
      }
      if (!by.size) top();
    },
    /** the prices of this second */
    tick() {
      if (!(st.tk = ((st.tk || 0) + 1) % 5)) top();
      for (const k of st.cards.values()) {
        if (k.c.sec !== 'coins' || !k.el.isConnected || k.week) continue;
        const L = o.price(k.c.base);
        if (!L) continue;
        const v = k.head.querySelector('.pq-px');
        put(v, `<b>${px(L.px)}</b><span class="${cls(L.ch)}">${pct(L.ch)}</span>`);
        if (L.px === k.p) continue;
        const over =
          k.s.near && ((k.s.near[0] != null && L.px < k.s.near[0]) || (k.s.near[1] != null && L.px >= k.s.near[1]));
        k.p = L.px;
        if (over || k.s.kind === 'range') fill(k);
        else {
          place(k);
          wake(k, 200);
        }
      }
    },
    /** the price levels as the page shows them, for a picture: the first n assets, with the ribs that hold in W px */
    picture(n, W) {
      return (
        st.f && !['coins', 'Crypto', 'Stocks'].includes(st.f)
          ? []
          : (st.all || []).filter((c) => c.sec === 'coins' && hit(c) && (!st.f || st.f === 'coins' || c.group === st.f))
      )
        .slice(0, n)
        .map((c) => {
          const t = current(c),
            L = o.price(c.base),
            { s, ribs, p } = ribsOf(c, t, W);
          return { base: c.base, px: L?.px, ch: L?.ch, when: `${t.way} ${t.day}`, ribs, s, p };
        })
        .filter((x) => x.ribs.length);
    },
    /** the page in one sentence, or '' */
    title: () => st.title || '',
    filter(f, q) {
      const same = st.f === f && st.q === q;
      st.f = f;
      st.q = q;
      el.classList.toggle('few', f === 'Fed' || f === 'Economy');
      lay();
      if (!same) {
        main.scrollTop = 0;
        if (st.b.length) betsIn(st.b, true);
      }
    },
    wake: () => wake(),
  };
}
