// The When page: the hours and the days at which each asset moves, what is open now and what is coming up.
// One measure for all of it: the usual size of the move of an hour, whatever its side, against the average hour of the same asset (1×). A month of hours, worked out in server/usual.mjs.
import { esc, pct, here } from './format.js';
import { figure, times, waiting } from './insight.js';
import { BAYER, cells as sheet, flute, rgb, shades, still } from './light.js';

const CELL = 3,
  HEAD = 7, // cells kept over the tallest bar, for its figure
  H = 3600_000,
  DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  NAMES = {
    Crypto: ['Crypto', 'moves'],
    Stocks: ['Stocks', 'move'],
    Commodities: ['Commodities', 'move'],
    FX: ['Currencies', 'move'],
  };
const INK = { asia: '--s-asia', europe: '--s-eu', us: '--s-us', after: '--s-after' },
  SAID = { asia: 'Asia', europe: 'Europe', us: 'US', after: 'Night' };
const top = (l) => l.reduce((a, x, i) => (x > l[a] ? i : a), 0),
  low = (l) => l.reduce((a, x, i) => (x < l[a] ? i : a), 0);
/** the size of a move, without a side */
const size = (v) => pct(v, 2).replace('+', '');
const zone = () => {
  const m = -new Date().getTimezoneOffset(),
    a = Math.abs(m);
  return `UTC${m ? `${m > 0 ? '+' : '−'}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}` : ''}`;
};
/** whole hours this clock is ahead of UTC: its days run from its own midnight */
const AHEAD = () => Math.round(-new Date().getTimezoneOffset() / 60),
  daysOf = (x) => x.local || x.week;
/** the hours of the day in the order of that clock, from its midnight */
const inOrder = () => {
  const off = -new Date().getTimezoneOffset();
  return Array.from({ length: 24 }, (_, h) => h).sort(
    (a, b) => ((a * 60 + off + 2880) % 1440) - ((b * 60 + off + 2880) % 1440),
  );
};

/** o: { $, name(base), mark(base), clock() → /api/sessions clock or null, dur(ms), openCoin, UI, keepUI, sortHead, sortMark, sortBy, putIn, putRows, ink(name) } */
export function createWhen(o) {
  const { $, putIn } = o,
    st = {
      d: null,
      at: 0,
      one: null,
      base: '',
      group: NAMES[o.UI.when?.group] ? o.UI.when.group : 'Crypto',
      sort: { key: 'oi', dir: -1, ...o.UI.whsort },
      pics: {},
      hot: { h: -1, w: -1 },
      raf: 0,
      grow: 0,
    };
  const cur = () =>
    st.base && st.one?.base === st.base
      ? {
          hours: st.one.hours.map((x) => x.size),
          week: daysOf(st.one).map((x) => x.size),
          utc: st.one.week.map((x) => x.size),
          hour: st.one.hour,
          more: st.one,
        }
      : st.d?.groups?.[st.group] && !st.base
        ? { ...st.d.groups[st.group], week: daysOf(st.d.groups[st.group]), utc: st.d.groups[st.group].week, more: null }
        : null;
  /** the session an hour of UTC belongs to, by the hours of today */
  const sess = (h) => {
    const c = o.clock(),
      t = c ? Math.floor(c.now / 864e5) * 864e5 + (h + 0.5) * H : 0,
      s = c?.sessions?.find((x) => t >= x.start && t < x.end);
    return s?.k || (h < 8 ? 'asia' : h < 14 ? 'europe' : h < 21 ? 'us' : 'after');
  };
  const left = (h, now) => {
    const d = new Date(now);
    d.setUTCHours(h, 0, 0, 0);
    return (+d <= now ? +d + 864e5 : +d) - now;
  };

  // ---------- the top ----------
  function band() {
    const g = cur(),
      c = o.clock(),
      now = Date.now();
    if (!g)
      return putIn(
        $('#whSum'),
        waiting('Reading a month of hours…', 'It takes a few minutes after a start.', [
          'This hour',
          'Next busy hour',
          'Wall Street',
          'CME futures',
          'Currencies',
        ]),
      );
    const H0 = new Date(now).getUTCHours(),
      b = top(g.hours),
      who = st.base ? [st.base, 'moves'] : NAMES[st.group],
      x = g.hours[H0],
      next = Array.from({ length: 23 }, (_, i) => (H0 + i + 1) % 24).find(
        (h) => g.hours[h] >= Math.min(1.25, g.hours[b]),
      ),
      bw = top(g.week),
      lw = low(g.week),
      // hours that print the same figure are as busy as each other: up to three are named, in the order of the day
      peers = inOrder().filter((h) => times(g.hours[h]) === times(g.hours[b])),
      busiest =
        peers.length > 3
          ? `around ${here(b)}`
          : `at ${peers
              .map((h) => here(h))
              .join(', ')
              .replace(/, ([^,]*)$/, ' and $1')}`;
    // days that print the same figure are as busy as each other: they are named together, the five of the week and the two of its end by their own name
    const days = (d) => {
        const l = [1, 2, 3, 4, 5, 6, 0].filter((x) => times(g.week[x]) === times(g.week[d]));
        return (
          { 12345: 'Weekdays', 60: 'Saturday and Sunday' }[l.join('')] ||
          (l.length > 3 ? DAYS[d] : list(l.map((x) => DAYS[x])))
        );
      },
      list = (l) => l.join(', ').replace(/, ([^,]*)$/, ' and $1'),
      many = /s$| and /.test(days(bw));
    const phase = (p, open, at) => [
        open ? 'Open' : 'Closed',
        at ? `${open ? 'closes' : 'opens'} in ${o.dur(at - now)}` : p || '',
      ],
      us = c?.us,
      wall = us
        ? us.phase === 'Open'
          ? phase('', true, us.next?.at)
          : [
              us.phase === 'Closed' || us.phase === 'Overnight' ? 'Closed' : us.phase,
              us.open ? `opens in ${o.dur(us.open.at - now)}` : '',
            ]
        : ['--', ''],
      cme = c?.cme ? phase('', c.cme.phase === 'Open', c.cme.next?.at) : ['--', ''];
    const d = new Date(now),
      sun = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ((7 - d.getUTCDay()) % 7), 22),
      fri = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ((12 - d.getUTCDay()) % 7), 22),
      fxOn = c?.fx?.phase === 'Open',
      fx = phase('', fxOn, fxOn ? fri : sun > now ? sun : sun + 7 * 864e5);
    putIn(
      $('#whSum'),
      `<div class="sm-h"><h1>${esc(who[0])} ${who[1]} most ${busiest}, ${times(g.hours[b])} an average hour.</h1><p>An average hour moves ${size(g.hour)}. ${days(bw)} ${many ? 'are the busiest days' : 'is the busiest day'} (${times(g.week[bw])}), ${days(lw)} the calmest (${times(g.week[lw])}). Times are in ${zone()}${zone() === 'UTC' ? '' : ', yours'}.</p></div>` +
        figure(
          'This hour',
          times(x),
          `${x >= 1.25 ? 'busy' : x <= 0.75 ? 'calm' : 'as usual'} for ${st.base ? esc(st.base) : who[0].toLowerCase()}`,
          'The usual size of the move of this hour, against the average hour',
        ) +
        figure(
          'Next busy hour',
          next == null ? '--' : here(next),
          next == null ? '' : `in ${o.dur(left(next, now))}, ${times(g.hours[next])}`,
        ) +
        figure('Wall Street', wall[0], wall[1]) +
        figure('CME futures', cme[0], cme[1], 'Gold, oil and index futures in Chicago') +
        figure('Currencies', fx[0], fx[1], 'From Sunday 22:00 to Friday 22:00 UTC'),
    );
  }

  // ---------- the two pictures ----------
  const colsH = () => {
      const g = cur(),
        H0 = new Date().getUTCHours();
      return !g ? [] : inOrder().map((h) => ({ h, v: g.hours[h], ink: INK[sess(h)], on: h === H0 }));
    },
    colsW = () => {
      const g = cur(),
        D0 = new Date().getDay();
      return !g ? [] : [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, v: g.week[d], ink: '--fg2', on: d === D0 }));
    };
  function draw(id, cols, hot, t) {
    const box = $(`#${id}`),
      cv = box.querySelector('canvas'),
      W = Math.ceil(box.clientWidth / CELL),
      T = Math.floor(box.clientHeight / CELL);
    if (!W || !T) return;
    let s = st.pics[id];
    if (!s || s.w !== W || s.h !== T) s = st.pics[id] = sheet(cv, W, T, CELL);
    const P = s.px;
    P.fill(0);
    if (!cols.length) return s.show();
    const lit = document.documentElement.dataset.theme === 'light',
      hi = Math.max(1.2, ...cols.map((c) => c.v || 0)),
      room = T - HEAD,
      w = W / cols.length,
      bar = Math.max(2, Math.round(w) - 2), // one width for all: only the space between them gives way
      k = still() ? 1 : 1 - (1 - st.grow) ** 3;
    cols.forEach((c, i) => {
      const x0 = Math.round((i + 0.5) * w - bar / 2),
        x1 = x0 + bar,
        len = Math.max(1.5, ((c.v || 0) / hi) * room * k),
        pal = shades(rgb(o.ink(c.on ? '--fg' : c.ink)), lit),
        dim = hot < 0 || hot === i ? 1 : 0.45,
        ribs = x1 - x0 > 12 ? 3 : 1,
        rib = (x1 - x0) / ribs;
      for (let x = Math.max(0, x0); x < x1 && x < W; x++) {
        const u = ((x - x0 + 0.5) / rib) % 1,
          g = flute(u, rib) * dim * (still() ? 1 : 0.95 + 0.05 * Math.sin(t / 700 + x * 0.06)),
          fall = 4 + len * 0.5;
        for (let d = 0; d < len; d++) {
          const y = Math.round(T - len + d);
          if (y < 0 || y >= T) continue;
          const l = 4.3 * g * (0.14 + 0.86 * Math.exp(-d / fall)),
            q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
          if (q) P[y * W + x] = pal[Math.min(4, q)];
        }
      }
    });
    s.show();
  }
  function frame(t) {
    st.raf = 0;
    draw('whHours', colsH(), st.hot.h, t);
    draw('whWeek', colsW(), st.hot.w, t);
    if (st.grow < 1 && !still()) {
      st.grow = Math.min(1, st.grow + 0.06);
      wake();
    }
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(frame);
  };
  function words() {
    const g = cur(),
      H = colsH(),
      W = colsW();
    if (!g) return;
    const hi = (l) => Math.max(1.2, ...l.map((c) => c.v || 0)),
      over = HEAD * CELL,
      y = (v, l, up = 0) => `bottom:calc((100% - ${over}px) * ${(v / hi(l)).toFixed(3)} + ${up}px)`,
      one = (l) => `<i style="${y(1, l)}"></i><em style="${y(1, l)}">1×</em>`, // the average one
      box = $('#whHours'),
      wide = box.clientWidth > 620,
      put = [];
    // a figure wider than its column stands above the columns beside it too
    const step = box.clientWidth / 24,
      lift = (c) => {
        const i = H.indexOf(c),
          near = H.filter((n, j) => n.v && Math.abs(j - i) * step < 16 + step / 2);
        return ((Math.max(c.v, ...near.map((n) => n.v)) - c.v) / hi(H)) * (box.clientHeight - over);
      };
    // the busiest hour, which the sentence above names, then now, then the two that follow, each only where it does not cover another
    const [first, ...rest] = [...H].sort((a, b) => b.v - a.v);
    for (const c of [first, H.find((x) => x.on), ...rest.slice(0, 2)]) {
      if (!c || put.some((p) => p.c === c)) continue;
      const p = {
        c,
        x: ((H.indexOf(c) + 0.5) / 24) * box.clientWidth,
        y: (c.v / hi(H)) * (box.clientHeight - over) + lift(c),
        w: 32,
      };
      const i = H.indexOf(c),
        hid =
          !wide && !c.on && [H[i - 1], H[i + 1]].some((n) => n && (n.v / hi(H)) * (box.clientHeight - over) > p.y + 4);
      if (!hid && put.every((q) => Math.abs(q.x - p.x) > (q.w + p.w) / 2 || Math.abs(q.y - p.y) > 14)) put.push(p);
    }
    putIn(
      $('#whTops'),
      put
        .map(
          ({ c }) =>
            `<span class="${c.on ? 'on' : ''}" style="left:${(((H.indexOf(c) + 0.5) / 24) * 100).toFixed(2)}%;${y(c.v, H, Math.round(4 + lift(c)))}">${times(c.v)}</span>`,
        )
        .join('') + one(H),
    );
    const N = H.findIndex((c) => c.on); // an hour whose name would touch "now" gives way
    putIn(
      $('#whAxis'),
      H.map((c, i) =>
        c.on
          ? '<span class="on at">now</span>'
          : `<span class="${Math.abs(i - N) * step < 30 ? 'gone' : i % 6 ? (i % 3 ? 's' : 'm') : ''}">${here(c.h)}</span>`,
      ).join(''),
    );
    const runs = [];
    for (const c of H) {
      const k = sess(c.h),
        r = runs.at(-1);
      if (r?.k === k) r.n++;
      else runs.push({ k, n: 1 });
    }
    putIn(
      $('#whSess'),
      runs.map((r) => `<span style="flex:${r.n};--c:var(${INK[r.k]})">${r.n > 1 ? SAID[r.k] : ''}</span>`).join(''),
    );
    putIn(
      $('#whTopsW'),
      W.map(
        (c, i) =>
          `<span class="${c.on ? 'on' : ''}" style="left:${(((i + 0.5) / 7) * 100).toFixed(2)}%;${y(c.v, W, 4)}">${times(c.v)}</span>`,
      ).join('') + one(W),
    );
    putIn($('#whAxisW'), W.map((c) => `<span class="${c.on ? 'on' : ''}">${DAYS[c.d].slice(0, 3)}</span>`).join(''));
    const pick = $('#whPick');
    pick.hidden = !st.base;
    if (st.base)
      putIn(
        pick,
        `${o.mark(st.base)}<b>${esc(st.base)}</b><button type="button" data-open>Open its page</button><button type="button" data-off aria-label="Back to the group">✕</button>`,
      );
    for (const b of $('#whGroup').children) b.classList.toggle('on', !st.base && b.dataset.v === st.group);
  }
  /** the title of each picture, or what is said of the bar pointed at */
  function said() {
    const g = cur(),
      [name, moves] = st.base ? [st.base, 'moves'] : NAMES[st.group],
      put = (id, b, t) => putIn($(id), `<b>${b}</b><span>${t}</span>`),
      up = (m) => (m?.n ? `, up on ${m.up} of ${m.n} days` : ''),
      { h, w } = st.hot;
    if (g && h >= 0) {
      const c = colsH()[h];
      put(
        '#whSayH',
        `${here(c.h)} to ${here((c.h + 1) % 24)}`,
        `${size(c.v * g.hour)}, ${times(c.v)} an average hour${up(g.more?.hours?.[c.h])}`,
      );
    } else
      put(
        '#whSayH',
        'Hour by hour',
        `how far ${st.base || name.toLowerCase()} ${moves}${innerWidth < 1240 ? '' : ', up or down, over a month'}: 1× is an average hour`,
      );
    if (g && w >= 0) {
      const c = colsW()[w];
      put('#whSayW', DAYS[c.d], `${times(c.v)}${up(g.more && daysOf(g.more)[c.d]).replace(' days', '')}`);
    } else put('#whSayW', 'Day by day', '1× is an average day');
  }
  function read(k, i) {
    if (st.hot[k] === i) return;
    st.hot[k] = i;
    wake();
    said();
  }

  // ---------- the assets ----------
  const strip = (l, H0) => {
    const m = Math.max(...l) || 1,
      order = inOrder();
    return `<svg class="wh-st" viewBox="0 0 24 10" preserveAspectRatio="none" aria-hidden="true"><path d="${order.map((h, i) => `M${i + 0.12},10V${(10 - Math.max(0.4, (l[h] / m) * 9.6)).toFixed(2)}h.76V10z`).join('')}"/><path class="on" d="M${order.indexOf(H0) + 0.12},10V${(10 - Math.max(0.4, (l[H0] / m) * 9.6)).toFixed(2)}h.76V10z"/></svg>`;
  };
  const SORT = (H0) => ({
    base: (r) => r.base,
    oi: (r) => r.oi,
    top: (r) => r.hours[r.top],
    now: (r) => r.hours[H0],
    day: (r) => Math.max(...daysOf(r)),
    hour: (r) => r.hour,
  });
  function table() {
    const H0 = new Date().getUTCHours(),
      R = o.sortBy(
        (st.d?.rows || []).filter((r) => r.group === st.group),
        st.sort,
        SORT(H0),
      );
    o.sortMark('#whTable', st.sort);
    o.putRows(
      $('#whBody'),
      R.map((r) => {
        const t = top(r.hours),
          l = low(r.hours),
          d = top(daysOf(r));
        return `<tr class="mrow${r.base === st.base ? ' on' : ''}" data-b="${esc(r.base)}"><td><span class="mks">${o.name(r.base)}</span></td><td>${strip(r.hours, H0)}</td><td class="r"><span class="wh-t"><b>${here(t)}</b><em>${times(r.hours[t])}</em></span></td><td class="r"><span class="wh-t"><b class="q">${here(l)}</b><em>${times(r.hours[l])}</em></span></td><td class="r">${times(r.hours[H0])}</td><td class="r"><span class="wh-t d"><b>${DAYS[d].slice(0, 3)}</b><em>${times(daysOf(r)[d])}</em></span></td><td class="r">${size(r.hour)}</td></tr>`;
      }).concat(R.length ? [] : ['<tr class="empty"><td colspan="7">Reading a month of hours…</td></tr>']),
    );
  }

  async function pick(base) {
    st.base = base;
    st.grow = 0;
    if (base) {
      const d = await fetch(`/api/when?base=${encodeURIComponent(base)}&tz=${AHEAD()}`)
        .then((r) => r.json())
        .catch(() => null);
      if (st.base !== base) return;
      if (!d?.hours) {
        st.base = '';
      } else st.one = d;
    }
    all();
  }
  function all() {
    band();
    said();
    words();
    table();
    wake();
  }
  async function load() {
    if (Date.now() - st.at > 300_000 || !st.d?.rows?.length) {
      st.at = Date.now();
      const d = await fetch(`/api/when?tz=${AHEAD()}`)
        .then((r) => r.json())
        .catch(() => null);
      if (d?.groups) st.d = d;
    }
    all();
  }

  $('#whBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-b]');
    if (tr) tr.dataset.b === st.base ? o.openCoin(st.base) : pick(tr.dataset.b);
  });
  $('#whGroup').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    st.group = b.dataset.v;
    o.keepUI('when', { group: st.group });
    pick('');
  });
  o.finder($('#whFind'), {
    list: () => (st.d?.rows || []).map((r) => ({ base: r.base, oi: r.oi })),
    say: (a) => {
      const r = st.d.rows.find((x) => x.base === a.base);
      return r ? `busiest at <b>${here(top(r.hours))}</b>` : '';
    },
    pick,
  });
  $('#whPick').addEventListener('click', (e) => {
    if (e.target.closest('[data-off]')) pick('');
    else if (e.target.closest('[data-open]')) o.openCoin(st.base);
  });
  for (const [id, k, n] of [
    ['#whHours', 'h', 24],
    ['#whWeek', 'w', 7],
  ]) {
    const el = $(id);
    el.addEventListener('pointermove', (e) => {
      const b = el.getBoundingClientRect();
      read(k, Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) / b.width) * n))));
    });
    el.addEventListener('pointerleave', () => read(k, -1));
    new ResizeObserver(wake).observe(el);
  }
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  o.sortHead('#whTable', st.sort, 'whsort', table);
  return {
    load,
    wait: () => {
      if (!st.d) all();
    },
    get cur() {
      return cur();
    },
    get who() {
      return st.base || NAMES[st.group][0];
    },
    get base() {
      return st.base;
    },
    sess,
    order: inOrder,
    get grammar() {
      return st.base ? 'moves' : NAMES[st.group][1];
    },
  };
}
