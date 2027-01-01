// The Funding page's two pictures. On top, who pays now: a bar of light for each asset, from the highest rate to the lowest. Above the line longs pay shorts, below it
// shorts pay longs, and the figure at its end is what a position of $10,000 pays in a day. Under it the same thing hour by hour, for the whole market or the asset under the pointer.
import { esc } from './format.js';
import { ic } from './icons.js';
import { load, MORE, turned, wordOf } from './insight.js';
import { cells, rgb, shades, still } from './light.js';
import { barMarks, inkOf, lightBars } from './stocks.js';
import { lightHour } from './tape.js';

const CELL = 3,
  DAY = 86400,
  INKS = { dark: ['#ff9f0a', '#4da3ff'], light: ['#d97a00', '#1767c5'] }; // who pays: longs, shorts
/** against its last three weeks, in words. whole: the whole market */
const like = (q, whole) => {
  const w = whole ? load(q) : wordOf(q);
  return turned(q) && w !== 'usual' && w !== 'zero' ? 'which is rare' : MORE[w];
};
/** an hourly rate as dollars a day on $10,000 */
export const daily = (r) => r * 24e4;
export const cash = (v) => {
  const x = Math.abs(v);
  return `$${x >= 99.5 ? Math.round(x).toLocaleString('en-US') : x >= 9.95 ? x.toFixed(0) : x.toFixed(2)}`;
};
/** the same in few characters, for the end of a bar: $319, $40, $3.8, $0.42 */
const tag = (v) => {
  const x = Math.abs(v);
  return x >= 0.995 && x < 9.95 ? `$${x.toFixed(1)}` : cash(v);
};
/** What the share image says first: the longest bar when it stands far above the others, and the sentence of the page after it. [headline, the rest or null] */
export function payHead(l, said) {
  const c = l.reduce((a, b) => (Math.abs(b.fund) > Math.abs(a.fund) ? b : a)),
    v = daily(c.fund);
  return Math.abs(v) < 30
    ? [said, null]
    : [
        `${c.base} ${v < 0 ? 'shorts' : 'longs'} pay ${cash(v)} a day on $10,000`,
        `overall, ${said[0].toLowerCase()}${said.slice(1)}`,
      ];
}
/** the assets there is room for: those that pay the most on each side, then the largest. In order, from the longs that pay the most to the shorts that do */
export function chosen(l, n) {
  const by = [...l].sort((a, b) => b.fund - a.fund);
  if (by.length <= n) return by;
  const e = Math.max(2, Math.floor(n / 4.5)),
    keep = new Set([...by.slice(0, e), ...by.slice(-e)]);
  for (const c of [...l].sort((a, b) => b.oi - a.oi)) {
    if (keep.size >= n) break;
    keep.add(c);
  }
  return by.filter((c) => keep.has(c));
}
/** the same with the asset somebody asked for, in the place of the smallest of them */
export function withOne(l, got, base) {
  const c = base && !got.some((x) => x.base === base) && l.find((x) => x.base === base);
  if (!c) return got;
  const out = got.reduce((a, b) => (b.oi < a.oi ? b : a));
  return [...got.filter((x) => x !== out), c].sort((a, b) => b.fund - a.fund);
}
/** how many bars fit in W, each with its logo, its name and its figure. step: the room one takes */
export const room = (W, step = 54) => Math.max(6, Math.floor(W / step));
/** chosen(), as many as fit in W without a name touching the next one on its side of the line. ink(name): its width, most: the widest place a bar takes */
export function apart(l, W, ink, { step = 54, cell = CELL, most = 66, air = 6, also = null } = {}) {
  for (let n = room(W, step); ; n--) {
    const got = withOne(l, chosen(l, n), also),
      need = got.map((c, i) => {
        const b = got[i - 1];
        return b && b.fund < 0 === c.fund < 0 ? (ink(b.base) + ink(c.base)) / 2 + air : 0;
      });
    if (n <= 6 || Math.floor(W / got.length / cell) * cell >= Math.min(most, Math.max(...need))) return got;
  }
}
/** where the bars stand in W × H. l: what chosen() gives. u: how much larger than on the page. One scale, no bar cut: ten times as long is ten times the money, and each has its figure.
 * edge: the room left above and below, for the figures of the longest. w: their width in cells. up, dn: where the words of each side go, in the corner its bars leave empty */
export function seatPay(l, W, H, { u = 1, cell = CELL, most = 66, edge = 20 * u }) {
  const n = l.length,
    sw = Math.min(Math.round((most * u) / cell), Math.floor(W / n / cell)) * cell,
    v = l.map((c) => daily(c.fund)),
    max = Math.max(1e-9, ...v.map(Math.abs)),
    far = (k) => Math.max(0.3, ...v.map((x) => (k * x) / max)),
    up = far(1),
    dn = far(-1),
    logo = Math.min(26 * u, sw - 6),
    name = 24 * u, // the name under a logo, and the air round it
    high = 46 * u, // the words of a side, two lines
    first = v.findIndex((x) => x < 0), // the first asset where shorts pay
    // each side is tall enough for the names of the other and its own words beyond them, when the picture is
    free = H - 2 * edge,
    need = logo + name + high - edge,
    above =
      first > 0 && free > 2.2 * need
        ? Math.min(free - need, Math.max(need, (free * up) / (up + dn)))
        : (free * up) / (up + dn),
    per = Math.min(above / up, (free - above) / dn),
    y0 = Math.round((edge + above) / cell) * cell,
    bars = l.map((r, i) => {
      const len = (v[i] / max) * per;
      return { r, v: v[i], x: (i + 0.5) * sw, len, down: v[i] < 0, says: tag(v[i]), y: y0 - len };
    });
  // the words of a side stand clear of its bars, of their figures and of the names of the other side
  const fig = 24 * u,
    wide = 176 * u, // "Shorts pay longs"
    edgeOf = first < 0 ? n * sw : first * sw, // where the names pass from under the line to over it
    top = Math.max(0, Math.min(edge, y0 - name - logo - high)),
    foot = Math.min(H - high, Math.max(H - edge - high, y0 + name + logo)),
    a = bars.findIndex((b) => b.y - fig > top + high),
    z = bars.findLastIndex((b) => b.y + fig < foot),
    // in a low picture they may meet a name of the other side: then they are left out, the colours say it already
    over = first >= 0 && a * sw + 8 * u + wide > edgeOf && top + high > y0 - name - logo + 1,
    under = (z + 1) * sw - 8 * u - wide < edgeOf && foot < y0 + name + logo - 1,
    side = {
      up: a < 0 || over ? null : { x: a * sw + 8 * u, y: top },
      dn: z < 0 || under ? null : { x: (z + 1) * sw - 8 * u, y: foot },
    };
  return { bars, side, y0, sw, logo, w: Math.round((sw * 0.62) / cell), W: n * sw };
}
/** the hours as bars of the same width, in whole cells: from a week on, several hours in one, cut by the clock. line: a rate for each of these hours or null → { cell, step, F: [{ v, from, to }] } */
export function seatHours(line, hours, W) {
  const by = line.length > 200 ? 4 : line.length > 100 ? 2 : 1,
    F = [];
  hours.forEach((s, i) => {
    if (!i || (s / 3600) % by === 0) F.push({ from: i, to: i });
    else F.at(-1).to = i;
  });
  for (const f of F) {
    const p = line.slice(f.from, f.to + 1).filter((x) => x != null);
    f.v = p.length ? daily(p.reduce((s, x) => s + x, 0) / p.length) : null;
  }
  const fit = (cell) => Math.floor(W / cell / F.length) * cell,
    cell = fit(CELL) >= fit(2) * 0.95 ? CELL : 2;
  return { cell, step: fit(cell), F };
}
/** the scale of those bars, none of them cut. usual: what is paid on a middle day */
export function scaleHours(F, usual) {
  const all = F.filter((f) => f.v != null).map((f) => f.v),
    cap = Math.max(0.5, Math.abs(usual ?? 0), ...all.map(Math.abs)),
    far = (k) => Math.max(0.08, (k * (usual ?? 0)) / cap, ...all.map((v) => (k * v) / cap));
  return { cap, up: far(1), dn: far(-1) };
}
/** bars from the line, F as lightHour of the Tape reads it */
export const sided = (F) => F.map((f) => ({ covered: f.v != null, b: f.v > 0 ? f.v : 0, s: f.v < 0 ? -f.v : 0 }));

const stamp = (s) => new Date(s * 1000).toUTCString(),
  day = (s) => stamp(s).slice(5, 11),
  hour = (s) => stamp(s).slice(17, 22);
/** o: { $, putIn, logo(base), open(base), usual(base) → its last three weeks { mid, p, now }, more(base) → the hours of an asset that is not among the largest, light(base): the row of the lists to light up } */
export function createPayers(o) {
  const { $, putIn } = o,
    now = $('#pyNow'),
    past = $('#pyHours'),
    cvs = [now.firstElementChild, past.firstElementChild],
    st = {
      l: [],
      n: [0, 0],
      S: null,
      T: null,
      d: null,
      hot: null,
      pin: null,
      at: -1,
      raf: 0,
      born: 0,
      tall: [],
      key: '',
      own: new Map(),
    },
    light = () => document.documentElement.dataset.theme === 'light',
    small = () => innerWidth < 761;

  // ---------- now ----------
  function place() {
    const W = now.clientWidth,
      H = now.clientHeight;
    if (!W || H < 90 || !st.l.length) return;
    const l = apart(st.l, W, inkOf, { step: small() ? 44 : 54, also: st.pin }),
      S = (st.S = seatPay(l, W, H, {}));
    const words = (k, who, whom, count) =>
      S.side[k]
        ? `<div class="py-w ${k}" style="${k === 'up' ? 'left' : 'right'}:${(k === 'up' ? S.side.up.x : W - S.side.dn.x).toFixed(0)}px;top:${S.side[k].y.toFixed(0)}px"><b>${who} pay ${whom}</b><span>on ${count} ${count === 1 ? 'asset' : 'assets'}</span></div>`
        : '';
    putIn(
      now.lastElementChild,
      `<i class="py-0" style="top:${S.y0}px"></i>${words('up', 'Longs', 'shorts', st.n[0])}${words('dn', 'Shorts', 'longs', st.n[1])}` +
        barMarks(S, H, o.logo),
    );
    const all = $('#pyAll');
    if (all)
      all.textContent = `${l.length} of ${st.n[2]} assets${innerWidth < 1240 ? '' : ': the extremes over $1M open and the largest'}`;
    dim();
    wake();
  }
  function dim() {
    const b = st.hot || st.pin;
    for (const e of now.lastElementChild.querySelectorAll('.bl, .bf')) {
      e.classList.toggle('off', !!st.hot && e.dataset.b !== st.hot);
      e.classList.toggle('on', e.dataset.b === b);
    }
  }

  // ---------- hour by hour ----------
  const shown = () => st.hot || st.pin,
    lineOf = (b) => (!b ? st.d?.all : st.d?.rows.find((r) => r.base === b) || st.own.get(b)),
    /** what it pays now: the figure the rest of the page has, the hours are only read again every two minutes */
    rateOf = (b, line) => (b ? st.l.find((c) => c.base === b)?.fund : o.usual('')?.now) ?? line.now;
  function hours() {
    const W = past.clientWidth,
      H = past.clientHeight,
      b = shown(),
      line = lineOf(b);
    if (!W || H < 60 || !st.d) return;
    if (b && !line) return ask(b);
    st.of = b;
    const live = rateOf(b, line),
      q = o.usual(b),
      usual = q ? daily(q.mid) : null,
      // when it is not the side that usually pays, each figure says whose it is
      turn = live != null && usual != null && live < 0 !== usual < 0,
      named = (word, v) => (small() ? cash(v) : `${word}${turn ? (v < 0 ? ', shorts' : ', longs') : ''} ${cash(v)}`),
      foot = 22,
      T = seatHours(line.cells, st.d.hours, W - (small() ? 50 : turn ? 132 : 96)),
      last = T.F.length - 1;
    // the last hour is the one we are in: its bar is the rate of now, like the figure beside it
    if (live != null) T.F[last].v = daily(live);
    const s = scaleHours(T.F, usual),
      // the longest bar has its figure too: it says what all the others are worth
      top = T.F.reduce((a, f, i) => (f.v != null && Math.abs(f.v) > Math.abs(T.F[a]?.v ?? 0) ? i : a), -1),
      long = top >= 0 && top < last && Math.abs(T.F[top].v) >= 0.5 ? T.F[top].v : 0,
      over = long > 0 ? 20 : 8,
      per = (H - foot - over - (long < 0 ? 20 : 6)) / (s.up + s.dn),
      y0 = Math.round((over + s.up * per) / T.cell) * T.cell,
      wide = T.F.length * T.step,
      y = (v) => y0 - Math.max(-1, Math.min(1, v / s.cap)) * per;
    st.T = { ...T, ...s, per, y0, wide, line, H };
    const tick = ticks(T, W),
      yn = live == null ? null : y(daily(live)),
      yu = usual == null ? null : y(usual),
      // the two figures never cover each other
      push = yn == null || yu == null ? 0 : Math.max(0, 16 - Math.abs(yn - yu)) / 2,
      up = push && yn <= yu ? -push : push;
    putIn(
      past.lastElementChild,
      tick
        .map(
          ([x, t, big]) =>
            `<i class="py-t${big ? ' b' : ''}" style="left:${x}px"></i>${t ? `<span class="py-d" style="left:${x}px">${t}</span>` : ''}`,
        )
        .join('') +
        `<i class="py-0" style="top:${y0}px;width:${wide}px"></i>` +
        (long
          ? `<span class="bf ${long < 0 ? 'dn' : 'up'}" style="left:${Math.min(wide - 16, Math.max(16, (top + 0.5) * T.step)).toFixed(1)}px;top:${(long < 0 ? y(long) + 4 : y(long) - 18).toFixed(1)}px">${tag(long)}</span>`
          : '') +
        (yu == null
          ? ''
          : `<i class="py-u" style="top:${yu.toFixed(1)}px;width:${wide}px"></i><span class="py-r" style="left:${wide + 8}px;top:${(yu - up).toFixed(1)}px">${named('usual', usual)}</span>`) +
        (yn == null
          ? ''
          : `<span class="py-r ${live < 0 ? 'dn' : 'up'}" style="left:${wide + 8}px;top:${(yn + up).toFixed(1)}px">${named('now', daily(live))}</span>`),
    );
    say();
    wake();
  }
  /** midnights, or every few hours over one day */
  function ticks(T) {
    const h = st.d.hours,
      at = (i) => T.F.findIndex((f) => f.from === i) * T.step,
      one = h.length <= 24,
      each = one ? 1 : [1, 2, 3, 7].find((k) => ((T.step * T.F.length) / h.length) * 24 * k > 62) || 7;
    return h
      .map((s, i) =>
        one
          ? ((s % DAY) / 3600) % (small() ? 6 : 3) === 0
            ? [at(i), s % DAY ? hour(s) : day(s), s % DAY === 0]
            : null
          : s % DAY === 0
            ? [at(i), Math.round(s / DAY) % each ? '' : day(s), true]
            : null,
      )
      .filter((x) => x && x[0] >= 0 && x[0] < T.F.length * T.step - 36);
  }
  /** the hours of an asset that is not among the largest are asked for one by one */
  let due = 0;
  function ask(b) {
    clearTimeout(due);
    due = setTimeout(async () => {
      const d = st.d,
        r = await o.more(b);
      if (d !== st.d) return;
      st.own.set(b, r || { cells: d.hours.map(() => null), now: null, none: true });
      if (shown() === b) hours();
    }, 70);
  }
  function say() {
    const b = st.of,
      line = st.T.line,
      f = st.at >= 0 && st.at < st.T.F.length - 1 ? st.T.F[st.at] : null, // the last bar is now, which the line says already
      span = st.d.hours.length <= 24 ? '24 hours' : `${st.d.hours.length / 24} days`,
      live = rateOf(b, line),
      q = o.usual(b),
      paid = line.cells.reduce((s, v) => s + (v ?? 0), 0) * 1e4,
      side = (v) => (v < 0 ? 'shorts' : 'longs'),
      sum = (v, t = cash(v)) => `<b class="${v < 0 ? 'ps' : 'pl'}">${t}</b>`;
    const who = b
      ? `<button type="button" class="py-n" data-open="${esc(b)}" data-tip="Open ${esc(b)}">${o.logo(b)}${esc(b)}</button>${b === st.pin ? `<button type="button" class="py-x" aria-label="Back to all assets" data-tip="Back to all assets">${ic('x')}</button>` : ''}`
      : '<b class="py-n">All assets</b>';
    const text = line.none
      ? 'Too few hours of its rates yet'
      : f
        ? f.v == null
          ? `${day(st.d.hours[f.to])}, ${hour(st.d.hours[f.from])} UTC: nobody wrote this hour down`
          : `${day(st.d.hours[f.from])}, ${hour(st.d.hours[f.from])} UTC: ${side(f.v)} paid ${sum(f.v)} a day on $10K`
        : live == null
          ? '--'
          : `${side(live)} pay ${sum(daily(live))} a day on $10K${q && like(q, !b) ? `, ${like(q, !b)}` : ''}.${small() ? '' : ` In ${span}, ${side(paid)} paid ${sum(paid)}.`}`;
    putIn($('#pySay'), `${who}<span>${text}</span>`);
  }

  // ---------- light ----------
  function draw() {
    st.raf = 0;
    const lit = light() ? 'light' : 'dark';
    if (st.key !== lit) {
      st.key = lit;
      const [up, dn, none] = [...INKS[lit], '#8c8c94'].map((c) => shades(rgb(c), lit === 'light'));
      st.pal = { up, dn, none };
    }
    let go = false;
    if (st.S && now.clientWidth) {
      const k = still() || st.born < 0 ? 1 : Math.min(1, (performance.now() - (st.born ||= performance.now())) / 700),
        C = cells(cvs[0], Math.ceil(now.clientWidth / CELL), Math.floor(now.clientHeight / CELL), CELL);
      lightBars(C, st.S.bars, { w: st.S.w, y0: st.S.y0, ...st.pal, grown: 1 - (1 - k) ** 3, hot: st.hot });
      C.show();
      if (k < 1) go = true;
      else st.born = -1;
    }
    const T = st.T;
    if (T && past.clientWidth) {
      // from one asset to another the bars slide to their new height, a few frames
      const to = T.F.map((f) => (f.v == null ? null : Math.max(-1, Math.min(1, f.v / T.cap)) * T.per));
      if (st.tall.length !== to.length || still()) st.tall = to;
      else
        st.tall = to.map((v, i) => {
          const was = st.tall[i];
          if (v == null || was == null || Math.abs(v - was) < 0.6) return v;
          go = true;
          return was + (v - was) * 0.34;
        });
      if (st.zero == null || still() || Math.abs(st.zero - T.y0) < 1) st.zero = T.y0;
      else {
        st.zero += (T.y0 - st.zero) * 0.34;
        go = true;
      }
      const C = cells(cvs[1], Math.ceil(past.clientWidth / T.cell), Math.floor(T.H / T.cell), T.cell);
      lightHour(C, sided(st.tall.map((v) => ({ v }))), {
        cell: T.cell,
        step: T.step,
        zero: Math.round(st.zero / T.cell),
        room: Math.round(T.per / T.cell),
        cap: T.per,
        ...st.pal,
        hot: st.at >= 0 ? st.at : null,
      });
      C.show();
    }
    if (go) wake();
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };

  // ---------- the pointer ----------
  function heat(b, quiet) {
    if (b === st.hot) return;
    st.hot = b;
    st.row = quiet ? null : b;
    dim();
    hours();
    wake();
    if (!quiet) o.light(b);
  }
  const on = (e) => {
    const x = e.clientX - now.getBoundingClientRect().left;
    return st.S?.bars.find((b) => Math.abs(b.x - x) <= st.S.sw / 2)?.r.base || null;
  };
  now.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') heat(on(e));
  });
  now.addEventListener('pointerleave', () => heat(null));
  // a press keeps the asset under the picture, a second one opens it
  now.addEventListener('click', (e) => {
    const b = on(e);
    if (!b) return;
    if (st.pin === b) return o.open(b);
    st.pin = b;
    dim();
    hours();
  });
  // an asset the picture has no room for: typed, it comes in, and the hours are its own
  const find = $('#pyFind');
  find.addEventListener('focus', () =>
    putIn(
      $('#pyNames'),
      [...st.l]
        .sort((a, b) => b.oi - a.oi)
        .map((c) => `<option value="${esc(c.base)}"></option>`)
        .join(''),
    ),
  );
  const take = () => {
    const q = find.value.trim().toUpperCase(),
      c = q && st.l.find((x) => x.base.toUpperCase() === q);
    find.classList.toggle('bad', !!q && !c && !st.l.some((x) => x.base.toUpperCase().startsWith(q)));
    if (!c) return;
    st.pin = c.base;
    find.value = '';
    find.blur();
    place();
    hours();
  };
  // picked from the list: at once. Typed: with Enter, as S is an asset too on the way to SOL
  find.addEventListener('input', (e) => {
    find.classList.remove('bad');
    if (!e.inputType || e.inputType === 'insertReplacementText') take();
  });
  find.addEventListener('change', take);
  function hourAt(i) {
    if (i === st.at) return;
    st.at = i;
    const c = $('#pyC');
    c.hidden = i < 0;
    if (i >= 0) c.style.left = `${(i + 0.5) * st.T.step}px`;
    say();
    wake();
  }
  past.addEventListener('pointermove', (e) => {
    if (!st.T) return;
    const i = Math.floor((e.clientX - past.getBoundingClientRect().left) / st.T.step);
    hourAt(i >= 0 && i < st.T.F.length ? i : -1);
  });
  for (const ev of ['pointerleave', 'pointercancel']) past.addEventListener(ev, () => st.T && hourAt(-1));
  $('#pySay').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) return o.open(b.dataset.open);
    if (e.target.closest('.py-x')) {
      st.pin = null;
      dim();
      hours();
    }
  });
  const again = new ResizeObserver(() => {
    if (st.l.length) place();
    if (st.d) hours();
  });
  again.observe(now);
  again.observe(past);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return {
    /** the rates of now. l: the assets with $1M open or more, n: on how many longs and shorts pay, all assets counted */
    now(l, n) {
      st.l = l;
      st.n = n;
      place();
      if (st.d) hours();
      if (st.row) o.light(st.row); // the lists have just been drawn again
    },
    /** the hours. d: { hours, all, rows } */
    past(d) {
      st.d = d;
      st.own.clear();
      hours();
    },
    heat: (b) => heat(b, true),
    /** for the share image */
    told: () => ({ l: st.l, n: st.n }),
  };
}
