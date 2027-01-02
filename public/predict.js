// Predictions. The share image still draws vertical bars. The page compares assets on one scale.
import { usd, px, pct, esc, hm } from './format.js';
import { shape, dayOf, about, answers, bandOf, favorite, extent, tabOf } from './odds.js';
import { figure, sents, waiting } from './insight.js';
import { BAYER, cells, clamp, flute, rgb, shades, still } from './light.js';
import { glow, inSight, lay } from './oddspic.js';

const NEAR = 3;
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

const pc = (v) => (v == null ? '--' : `${v > 0 && v < 0.01 ? '<1' : v > 0.99 && v < 1 ? '>99' : Math.round(v * 100)}%`),
  points = (r) => (r.was == null ? 0 : Math.round(100 * r.odds) - Math.round(100 * r.was)),
  change = (r) => {
    const d = points(r);
    return Math.abs(d) < 5
      ? ''
      : `<span class="pm-change ${d > 0 ? 'up' : 'dn'}" aria-label="${d} percentage points since yesterday">${d > 0 ? '+' : '−'}${Math.abs(d)} pts</span>`;
  },
  when = (t) => `${t.s.kind === 'touch' ? 'by' : 'on'} ${t.day}`,
  price = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 8 }),
  groups = ['Fed', 'Economy', 'Crypto', 'Stocks'],
  answer = (t, r) =>
    ['date', 'touch'].includes(t.s.kind) ? r.say : /\babove\s+_{2,}/i.test(t.e.title) ? `Above ${r.tag}` : r.tag;

export function question(e) {
  return e.title
    .replace(/^Fed Decision in (.+?)\?$/i, 'What will the Fed do with rates in $1?')
    .replace(/^Fed rate cut by\.{3}\?$/i, 'When will the Fed cut rates?')
    .replace(/^Fed Funds Rate Hit In (\d+)\?$/i, 'What rates will the Fed reach in $1?')
    .replace(/^Will (.+) be above _+\?$/i, 'How high will $1 be?')
    .replace(/^(.+) above _+\?$/i, 'How high will $1 be?')
    .replace(/^Will (.+) by(\.{3}|…)\?$/i, 'When will $1?')
    .replace(/^S&P 500 bear market by(\.{3}|…)\?$/i, 'When will the S&P 500 enter a bear market?')
    .replace(/^(.+) above (.+) by(\.{3}|…)\?$/i, 'When will $1 rise above $2?')
    .replace(/^(.+) higher than (.+) on(\.{3}|…)\?$/i, 'When will $1 be higher than $2?')
    .replace(/^Largest company end of (\d+)\?$/i, 'Which company will be largest at the end of $1?')
    .replace(/^(.+) above _+ on (.+)\?$/i, 'How high will $1 be on $2?')
    .replace(/^(.+) by(\.{3}|…)\?$/i, '$1 by when?')
    .replace(/_{2,}/g, '…');
}

const GOSSIP =
  /insult|tweet|truth social|\bsays?\b|mention|nickname|pardon|arrest|divorce|resign|\bwear|attend|handshake|duty rate|what will .* say/i;
export function markets(d, o, pick = {}) {
  const rows = [],
    byBase = new Map(),
    seen = new Set(),
    out = new Map(),
    names = new Map();
  function add(e, base, group) {
    if (seen.has(e.slug) || GOSSIP.test(e.title) || /^fed decisions/i.test(e.title)) return;
    seen.add(e.slug);
    const quote = base && o.price(base),
      p = quote?.px,
      s = shape(e, p, Infinity);
    if (!s) return;
    const name = quote?.name || names.get(base) || '',
      t = { e, s, day: dayOf(e.end) };
    const levels = !!p && (s.gap != null || s.kind === 'range');
    let row = byBase.get(base);
    if (levels) {
      if (!row) {
        row = { key: 'p:' + base, base, name, p, group, levels, tabs: [], vol: 0 };
        rows.push(row);
        byBase.set(base, row);
      }
      row.tabs.push(t);
      row.vol += e.vol24 || 0;
      t.band = bandOf(t, p);
      t.rs = [...s.ribs].sort((a, b) => (b.at ?? b.lo) - (a.at ?? a.lo));
    } else {
      t.rs = answers(e, s);
      row = { key: 'q:' + e.slug, base, name, group, tabs: [t], t, vol: e.vol24 || 0, title: question(e) };
      rows.push(row);
    }
    t.best = favorite(t.rs);
    for (const r of t.rs) if (!out.has(r.id)) out.set(r.id, { row, t, r });
  }
  for (const c of d.coins || []) {
    names.set(c.base, c.name);
    for (const e of c.events) add(e, c.base, o.group(c.base) === 'Crypto' ? 'Crypto' : 'Stocks');
  }
  for (const e of d.macro || []) add(e, o.named(e.title), e.group);
  for (const c of rows) {
    if (c.levels) {
      c.tabs.sort((a, b) => Date.parse(a.e.end) - Date.parse(b.e.end) || (b.e.vol24 || 0) - (a.e.vol24 || 0));
      c.t = tabOf(c.tabs, pick[c.base], d.now || Date.now());
      c.band = c.t.band;
    }
    c.words = [c.base, c.name, c.title, ...c.tabs.flatMap((t) => [t.e.title, ...t.e.markets.map((m) => m.q)])]
      .join(' ')
      .toLowerCase();
  }
  return { rows: rows.sort((a, b) => b.vol - a.vol), out };
}

export function matches(c, f, q) {
  return (!f || (f === 'coins' ? c.levels : c.group === f)) && q.split(/\s+/).every((w) => c.words.includes(w));
}

function sentence(c) {
  const { base, t } = c,
    r = t.best;
  if (!c.levels) return c.title;
  if (t.s.kind === 'end' && t.band)
    return `Bettors give ${base} a ${pc(t.band.p)} chance of ending ${t.band.say} ${when(t)}.`;
  const what = t.s.kind === 'touch' ? `touching ${price(r.at)}` : `ending ${r.say}`;
  return `Bettors give ${base} a ${pc(r.odds)} chance of ${what} ${when(t)}.`;
}

function levels(c, limit) {
  const { t, band: b } = c;
  if (!b) return `<span class="pm-words">${esc(t.best.say)} · ${esc(pc(t.best.odds))}</span>`;
  if (b.width == null) return `<span class="pm-words">Likeliest finish ${esc(b.say)} · ${esc(pc(b.p))}</span>`;
  const at = (v) => 50 + 50 * Math.max(-1, Math.min(1, (v * 100) / limit)),
    left = at(b.left),
    right = at(b.right),
    range = t.s.kind !== 'touch',
    lo = `${b.left * 100 < -limit ? '← ' : ''}${about(b.lo, t.s.ribs)}`,
    hi = `${about(b.hi, t.s.ribs)}${b.right * 100 > limit ? ' →' : ''}`;
  return `<span class="pm-scale${range ? ' closing' : ''}" style="--lo:${left}%;--hi:${right}%">
    <span class="pm-low">${esc(lo)}</span><i></i><span class="pm-high">${esc(hi)}</span>
    ${range ? `<small>Likeliest finish · ${esc(pc(b.p))}</small>` : ''}
  </span>`;
}
function meter(r, side = '') {
  return `<span class="pm-meter"><i class="${side}" style="width:${100 * clamp(r.odds)}%"></i></span><b>${esc(pc(r.odds))}</b>`;
}

// A short strip of the same light for every outcome, clipped by its actual probability.
function texture(inks) {
  const lit = document.documentElement.dataset.theme === 'light';
  for (const [side, ink] of Object.entries(inks)) {
    const canvas = document.createElement('canvas'),
      sheet = cells(canvas, 32, 6, 2),
      palette = shades(rgb(ink), lit);
    for (let x = 0; x < 32; x++)
      for (let y = 0; y < 6; y++) {
        const v = (3.9 - y * 0.29) * flute(((x % 8) + 0.5) / 8, 8);
        sheet.px[y * 32 + x] = palette[Math.min(4, Math.floor(v + BAYER[y * 8 + (x % 8)]))];
      }
    sheet.show();
    document.getElementById('pmBody').style.setProperty('--pm-' + side, `url(${canvas.toDataURL()})`);
  }
}

const rowId = (r) => r.id + (r.flip ? '-no' : '-yes');
/** the levels of a price as the picture of oddspic.js: every figure on it is a button that opens its past week */
function sky(c) {
  const { t } = c,
    below = (r) => (r.at ?? r.lo) < c.p,
    range = t.s.kind === 'range',
    title = (r) => (range ? r.tag : price(r.at));
  return `<div class="pm-sky" role="group" aria-label="${esc(sentence(c))}"><canvas></canvas><svg aria-hidden="true"><path class="p"/><path class="l"/><circle r="4"/></svg>
    ${inSight(t.rs, c.p)
      .map(
        (r) =>
          `<button class="pm-lv ${range ? 'mid' : below(r) ? 'dn' : 'up'}" data-level="${esc(rowId(r))}" aria-label="${esc(`${title(r)}, ${pc(r.odds)} chance. Show the past week`)}"${r.was == null ? '' : ` data-tip="Yesterday ${esc(pc(r.was))}"`}><span>${esc(title(r))}</span><b>${esc(pc(r.odds))}</b></button>`,
      )
      .join('')}</div>
    <div class="pm-foot"><span>7 days ago</span><span><b>${px(c.p)}</b> now</span><span>${t.s.kind === 'touch' ? 'by ' : ''}${t.day}</span></div>
    <p class="pm-hint">${range ? 'The chance it ends in each range.' : t.s.kind === 'touch' ? 'The chance it touches each price, by then.' : 'The chance it ends beyond each price.'} Press one for its past week.</p>`;
}
function ladder(c, icon) {
  const { t, p } = c,
    range = t.s.kind === 'range',
    end = t.s.kind === 'end',
    levels = c.levels,
    label = levels ? (range ? 'Ending range' : end ? 'Ends' : 'Touches') : 'Answer',
    hint = levels ? 'Choose a level to see the past week' : 'Choose an answer to see the past week',
    now = `<div class="pm-now"><b>${px(p)}</b> Price now<i></i></div>`;
  let placed = false;
  const html = t.rs
    .map((r) => {
      const below = (r.at ?? r.lo) < p,
        show = levels && !placed && below;
      if (show) placed = true;
      const side = !levels ? 'mid' : range ? r.side : below ? 'dn' : 'up',
        title = !levels ? answer(t, r) : range ? r.tag : end ? (r.flip ? '< ' : '> ') + price(r.at) : price(r.at),
        distance = levels && !range ? pct(r.at / p - 1, 1) : '';
      return `${show ? now : ''}<button class="pm-rung" data-level="${esc(rowId(r))}" aria-label="${esc(`${title}, ${distance} ${pc(r.odds)} chance. Show the past week`)}">
    <span>${esc(title)}</span>${levels && !range ? `<span class="${side}">${distance}</span>` : ''}${meter(r, side)}<span>${change(r)}</span>${icon('right')}</button>`;
    })
    .join('');
  return `<div class="pm-ladder ${levels && !range ? 'prices' : ''}">
    <div class="pm-head"><span>${label}</span>${levels && !range ? '<span>Move</span>' : ''}<span>Chance</span><span>1 day</span></div>
    ${html}${levels && !placed ? now : ''}</div><p class="pm-hint">${hint}</p>`;
}

function history(box, w) {
  const h = w.h;
  if (!h?.length || h.length < 2) {
    box.innerHTML = `<p role="status">${h === undefined ? 'Reading the past week…' : 'No history available for this answer.'}</p>`;
    return;
  }
  const first = h[0][0],
    last = h.at(-1)[0],
    x = (i) => ((h[i][0] - first) / (last - first || 1)) * 100,
    stamp = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const endLabel = (t) => (stamp(first) === stamp(last) ? `${hm(t)} UTC` : stamp(t));
  box.innerHTML = `<output></output><div class="pm-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${h.map(([, v], i) => x(i) + ',' + (100 - clamp(v) * 100)).join(' ')}"/></svg><i></i>
  <input type="range" min="0" max="${h.length - 1}" aria-label="Hourly chance over the last week" /></div><footer>${endLabel(first)}<span>${endLabel(last)}</span></footer>`;
  const slider = box.querySelector('input'),
    show = (i) => {
      const [t, p] = h[i],
        label = `${stamp(t)}, ${hm(t)} UTC · ${pc(p)}`;
      box.querySelector('output').textContent = label;
      slider.value = i;
      slider.setAttribute('aria-valuetext', label);
      box.querySelector('i').style.left = x(i) + '%';
      w.i = i;
    };
  slider.oninput = () => show(+slider.value);
  slider.onpointermove = (e) => {
    const k = (100 * e.offsetX) / slider.clientWidth;
    let i = 0;
    while (i < h.length - 1 && (x(i) + x(i + 1)) / 2 < k) i++;
    show(i);
  };
  show(w.i ?? h.length - 1);
}

// Write only a changed section. Keep the same control focused through price and odds updates.
function put(box, html) {
  if (box._html === html) return;
  const focus = box.contains(document.activeElement) ? document.activeElement : null,
    id = focus && [...focus.attributes].find((a) => a.name.startsWith('data-') && a.name !== 'data-tip');
  box._html = html;
  box.innerHTML = html;
  if (id) box.querySelector(`[${id.name}="${CSS.escape(id.value)}"]`)?.focus({ preventScroll: true });
}
const describe = ({ row, t, r }) =>
  row.levels ? `${row.base} ${t.s.kind === 'end' ? 'ends ' : ''}${r.say} ${when(t)}` : `${row.title} · ${answer(t, r)}`;
const betText = (x, b) => {
  // A bet is always quoted for the original yes. The ladder may show the complementary "below".
  const side = b.for > 0 !== x.r.flip;
  return { side: side ? 'Yes' : 'No', prob: x.r.flip ? 1 - b.p : b.p, what: describe(x) };
};

export function createPredictions(el, o) {
  const $ = (s) => el.querySelector(s),
    page = el.closest('.pr'),
    phone = matchMedia('(max-width: 1059px)'),
    sort = { key: null, dir: -1, ...o.sort },
    pick = { ...o.pick };
  let d,
    rows = [],
    out = new Map(),
    assets = [],
    questions = [],
    selected = '',
    chosen = false,
    panel = 'detail',
    week = null,
    f = '',
    q = '',
    failed = false,
    bets = [],
    title = '',
    backTop = 0,
    backWindow = 0;
  el.innerHTML = `<div class="pm-list">
    <section hidden><header><h2>Price levels</h2><span>Each end has a 50% chance</span></header>
    <table id="pmLevels" aria-label="Price levels"><thead><tr>
      <th data-s="base">Asset</th><th data-s="price">Price now</th>
      <th data-s="width" aria-label="Sort by width of the price band"><span class="pm-axis"></span></th><th data-s="next">Date</th>
    </tr></thead><tbody></tbody></table></section>
    <section class="pm-questions" hidden></section><p role="status"></p>
  </div>
  <aside hidden><div class="pm-nav"><button class="pm-back">${o.icon('right')} Back to list</button>
    <div class="seg"><button data-panel="detail">Details</button><button data-panel="moves">Moved most in a day</button><button data-panel="bets">Bets as they come</button></div></div>
    <div class="pm-open"><div class="pm-detail"></div><div class="pm-activity"></div></div>
  </aside>`;
  const list = $('.pm-list'),
    table = $('#pmLevels'),
    body = $('tbody'),
    qs = $('.pm-questions'),
    detail = $('.pm-detail'),
    activity = $('.pm-activity'),
    opened = $('.pm-open'),
    current = () => rows.find((c) => c.key === selected),
    visible = (c) => matches(c, f, q),
    go = (c, t = c.t) => `data-row="${esc(c.key)}" data-slug="${esc(t.e.slug)}"`,
    active = (c) => c.key === selected,
    pressed = (b, on) => {
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    };
  function summary() {
    const message = failed ? 'Polymarket is not answering. Trying again…' : 'Reading Polymarket…';
    if (!d?.at) return put(o.band, waiting('What people bet on', message));
    const ranges = rows.filter((c) => c.levels && c.band?.width && c.t.s.kind === 'touch'),
      first = ranges[0],
      figs = [];
    title = first
      ? `${first.base} ${when(first.t)}: even odds it touches ${about(first.band.hi, first.t.rs)}, even odds it touches ${about(first.band.lo, first.t.rs)}`
      : 'What people bet on';
    for (const c of ranges.slice(1, 3)) {
      const { band: b, t } = c;
      figs.push(
        figure(
          `${esc(c.base)} ${when(t)}`,
          `${about(b.lo, t.rs)}<small>or</small> ${about(b.hi, t.rs)}`,
          `50% each, ${pct(b.left, 1)} or ${pct(b.right, 1)}`,
          'Estimated prices with an even chance of being touched.',
          '',
          go(c),
        ),
      );
    }
    while (figs.length < 2) figs.push(figure('Price levels', '--'));
    const close = rows.find((c) => c.levels && c.tabs.some((t) => t.band?.p != null)),
      tab =
        close?.tabs.find((t) => t.s.kind === 'range' && t.band?.p != null) ||
        close?.tabs.find((t) => t.band?.p != null);
    if (tab)
      figs.push(
        figure(
          `${esc(close.base)} on ${tab.day}, ${hm(Date.parse(tab.e.end))} UTC`,
          esc(pc(tab.band.p)),
          `to end ${esc(tab.band.say)}`,
          'The likeliest ending range.',
          '',
          go(close, tab),
        ),
      );
    else figs.push(figure('Ending range', '--'));
    const fed = rows
      .filter((c) => c.t.s.kind === 'step' && c.group === 'Fed')
      .sort((a, b) => Date.parse(a.t.e.end) - Date.parse(b.t.e.end))[0];
    if (fed) {
      const { t } = fed,
        b = t.best;
      figs.push(
        figure(
          `The Fed on ${t.day}`,
          `${esc(pc(b.odds))}<small>${{ cut: 'rate cut', hike: 'rate rise', hold: 'no change' }[b.side]}</small>`,
          esc(b.side === 'hold' ? 'Rates stay the same' : b.tag),
          fed.title,
          '',
          go(fed),
        ),
      );
    } else figs.push(figure('The Fed', '--'));
    const bet = bets.filter((b) => out.get(b.id)?.row.levels).sort((a, b) => b.usd - a.usd)[0];
    if (bet) {
      const x = out.get(bet.id),
        { side, what } = betText(x, bet);
      figs.push(
        figure(
          'Largest recent price bet',
          `${usd(bet.usd)}<small>on ${side}</small>`,
          esc(what),
          `${hm(bet.t)} UTC · ${what}`,
          '',
          go(x.row, x.t),
        ),
      );
    } else figs.push(figure('Largest recent price bet', '--'));
    put(
      o.band,
      `<div class="sm-h"><h1>${esc(title)}.</h1><p>${sents(failed ? message : `${first ? 'Estimates from ' : ''}Polymarket, ${hm(d.now || d.at)} UTC.`)}</p></div>${figs.join('')}`,
    );
  }
  function drawRows() {
    const limit = extent(assets);
    table.parentElement.hidden = !assets.length;
    put($('.pm-axis'), `<span>−${limit}%</span><span>0%</span><span>+${limit}%</span>`);
    o.sortBy(assets, sort, {
      base: (c) => c.base,
      price: (c) => c.p,
      width: (c) => c.band?.width,
      next: (c) => Date.parse(c.t.e.end),
    });
    o.sortMark('#pmLevels', sort);
    put(
      body,
      assets
        .map((c) => {
          const { base, name, p, t, band: b } = c,
            description =
              b?.width && t.s.kind === 'touch'
                ? `50% chance each of touching ${about(b.lo, t.rs)} or ${about(b.hi, t.rs)}`
                : b
                  ? `Likeliest finish ${b.say} at ${pc(b.p)}`
                  : `${t.best.say} at ${pc(t.best.odds)}`;
          return `<tr class="${active(c) ? 'chosen' : ''}"><td><button ${go(c)} aria-pressed="${active(c)}" aria-label="${esc(`${base} ${name}, now ${px(p)}, ${description} ${when(t)}. Show levels`)}">${o.logo(base)}<b>${esc(base)}</b>${name && name.toUpperCase() !== base ? `<small>${esc(name)}</small>` : ''}</button></td>
      <td>${px(p)}</td><td>${levels(c, limit)}</td><td>${when(t)} ${o.icon('right')}</td></tr>`;
        })
        .join(''),
    );
    qs.hidden = !questions.length;
    put(
      qs,
      '<header><h2>Questions</h2><span>Most likely answer</span><span>Chance</span><span>1 day</span></header>' +
        groups
          .map((group) => {
            const groupRows = questions.filter((c) => c.group === group);
            if (!groupRows.length) return '';
            return (
              `<h3>${group === 'Fed' ? 'The Fed' : group}</h3>` +
              groupRows
                .map((c) => {
                  const { t } = c,
                    r = t.best;
                  return `<button ${go(c)} aria-pressed="${active(c)}" class="${active(c) ? 'chosen' : ''}"><span>${esc(c.title)}</span><span>${esc(answer(t, r))}</span>${meter(r)}<span>${change(r)}</span>${o.icon('right')}</button>`;
                })
                .join('')
            );
          })
          .join(''),
    );
  }
  function drawDetail(c) {
    const { t } = c,
      { e } = t;
    const selectedLevel = week && t.rs.find((r) => rowId(r) === week.id);
    if (!selectedLevel) week = null;
    const tabs = c.levels
      ? `<div class="seg pm-dates" aria-label="Dates">${c.tabs
          .map((x) => {
            const name = x.s.kind === 'range' ? 'Range' : x.s.kind === 'end' ? 'Close' : 'Touch';
            return `<button data-date="${esc(x.e.slug)}" class="${t === x ? 'on' : ''}" aria-pressed="${t === x}">${name} ${x.day}</button>`;
          })
          .join('')}</div>`
      : '';
    put(
      detail,
      `<h2 tabindex="-1">${esc(sentence(c))}</h2>${tabs}
      ${week ? `<button class="pm-return" data-return="${esc(week.id)}">${o.icon('right')} All ${c.levels ? 'levels' : 'answers'}</button><h3>${esc(c.levels ? selectedLevel.say : answer(t, selectedLevel))} · ${esc(pc(selectedLevel.odds))}</h3><div class="pm-week"></div>` : c.levels ? sky(c) : ladder(c, o.icon)}
      <footer><span><b>${usd(e.vol24)}</b> bet in 24h</span><a href="${esc(o.go(e.slug))}" target="_blank" rel="noopener">View on Polymarket ${o.icon('out')}</a></footer>`,
    );
    if (!week && c.levels) light(c);
    if (week && $('.pm-week')._week !== week) {
      const box = $('.pm-week');
      box._week = week;
      history(box, week);
    }
  }
  /** draws the picture of an asset in the place the page left for it. The light goes out from now to the date, once, when another asset is picked */
  const pasts = new Map(); // base → its prices of a week, and when they were read
  let lit = '',
    frame = 0;
  function light(c) {
    const box = $('.pm-sky');
    if (!box?.clientWidth) return;
    const kept = pasts.get(c.base);
    if (!kept || Date.now() - kept.at > 600_000) {
      pasts.set(c.base, { at: Date.now(), l: kept?.l || [] });
      o.past(c.base)
        .then((l) => {
          pasts.set(c.base, { at: Date.now(), l });
          if (current() === c || current()?.base === c.base) light(current());
        })
        .catch(() => {});
    }
    const w = box.clientWidth,
      h = box.clientHeight,
      past = (pasts.get(c.base)?.l || []).concat(pasts.get(c.base)?.l.length ? [[Date.now(), c.p]] : []),
      pic = { kind: c.t.s.kind, rs: c.t.rs, now: c.p, past },
      L = lay(pic, w, h),
      canvas = box.querySelector('canvas'),
      svg = box.querySelector('svg'),
      paper = document.documentElement.dataset.theme === 'light',
      draw = (k) => glow(canvas, L, pic, h, o.inks(), paper, k),
      id = `${c.base} ${c.t.e.slug}`;
    canvas.style.left = `${L.x0}px`;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.querySelector('.p').setAttribute('d', L.line);
    svg
      .querySelector('.l')
      .setAttribute(
        'd',
        L.labels.map((x) => `M${L.x1 + 2} ${x.at.toFixed(1)}L${L.x1 + 12} ${x.y.toFixed(1)}`).join(''),
      );
    const dot = svg.querySelector('circle');
    dot.setAttribute('cx', L.x0);
    dot.setAttribute('cy', L.y(c.p));
    box.querySelectorAll('.pm-lv').forEach((b, i) => {
      b.style.top = `${L.labels[i].y}px`;
      b.style.left = `${L.x1 + 14}px`;
    });
    box.nextElementSibling.style.setProperty('--now', `${L.x0}px`);
    box.nextElementSibling.style.setProperty('--end', `${w - L.x1}px`);
    if (lit === id || still()) {
      if (!frame) draw(1);
      lit = id;
      return;
    }
    lit = id;
    cancelAnimationFrame(frame);
    const t0 = performance.now(),
      step = (t) => {
        const k = clamp((t - t0) / 520);
        draw(1 - (1 - k) ** 3);
        frame = k < 1 && canvas.isConnected ? requestAnimationFrame(step) : 0;
      };
    frame = requestAnimationFrame(step);
  }
  new ResizeObserver(() => {
    const c = current();
    if (c?.levels && !week && panel === 'detail') light(c);
  }).observe(opened);
  function drawActivity() {
    if (
      panel === 'bets' &&
      activity.childElementCount &&
      (activity.matches(':hover') || activity.contains(document.activeElement) || opened.scrollTop > 0)
    )
      return;
    const moves = panel === 'moves';
    const entries = moves
      ? [...out.values()]
          .filter((x) => visible(x.row) && points(x.r))
          .sort((a, b) => Math.abs(points(b.r)) - Math.abs(points(a.r)))
          .slice(0, 20)
      : bets
          .filter((b) => out.has(b.id) && visible(out.get(b.id).row))
          .slice(0, 60)
          .map((b) => ({ ...out.get(b.id), b }));
    put(
      activity,
      entries
        .map((x) => {
          const { row, t, r, b } = x,
            bet = b && betText(x, b);
          return `<button ${go(row, t)} data-target="${esc(rowId(r))}"><span>${esc(describe(x))}</span><b>${b ? `${usd(b.usd)} · ${bet.side}` : esc(pc(r.odds))}</b><small>${b ? `${hm(b.t)} UTC · ${esc(pc(bet.prob))} chance` : `Yesterday ${esc(pc(r.was))}`}</small>${moves ? change(r) : ''}</button>`;
        })
        .join('') || `<p>${moves ? 'No changes to compare yet.' : 'No recent bets.'}</p>`,
    );
  }
  function draw() {
    assets = rows.filter((c) => c.levels && visible(c));
    questions = rows.filter((c) => !c.levels && visible(c));
    questions.sort(
      (a, b) =>
        groups.indexOf(a.group) - groups.indexOf(b.group) ||
        (a.group === 'Fed'
          ? (b.t.s.kind === 'step') - (a.t.s.kind === 'step') || Date.parse(a.t.e.end) - Date.parse(b.t.e.end)
          : 0),
    );
    const c = (chosen && [...assets, ...questions].find(active)) || assets[0] || questions[0];
    $('aside').hidden = !c;
    if (!c) page.classList.remove('pm-reading');
    const status = $('.pm-list p');
    status.textContent = c
      ? ''
      : failed
        ? 'Polymarket is not answering. Trying again…'
        : !d?.at
          ? 'Reading Polymarket…'
          : f || q
            ? 'No predictions match this filter.'
            : 'No open predictions right now.';
    status.hidden = !!c;
    if (!c || !active(c)) week = null;
    selected = c?.key || '';
    drawRows();
    if (!c) return;
    for (const b of el.querySelectorAll('[data-panel]')) pressed(b, panel === b.dataset.panel);
    detail.hidden = panel !== 'detail';
    activity.hidden = !detail.hidden;
    if (detail.hidden) drawActivity();
    else drawDetail(c);
  }
  function refresh() {
    if (d) ({ rows, out } = markets(d, o, pick));
    summary();
    draw();
  }
  function back() {
    page.classList.remove('pm-reading');
    list.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
    page.parentElement.scrollTop = backTop;
    window.scrollTo(0, backWindow);
  }
  function show(b) {
    const c = rows.find((x) => x.key === b.dataset.row);
    if (!c) return;
    if (!visible(c)) {
      document.getElementById('pmSearch').value = '';
      document.querySelector('#pmGroup button').click();
    }
    if (c.levels) pick[c.base] = b.dataset.slug;
    selected = c.key;
    chosen = true;
    panel = 'detail';
    week = null;
    if (phone.matches) {
      if (!page.classList.contains('pm-reading')) {
        backTop = page.parentElement.scrollTop;
        backWindow = window.scrollY;
      }
      page.classList.add('pm-reading');
      page.parentElement.scrollTop = 0;
      window.scrollTo(0, 0);
    }
    refresh();
    opened.scrollTop = 0;
    if (phone.matches) $('.pm-back').focus({ preventScroll: true });
    if (!phone.matches) list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    if (b.dataset.target) detail.querySelector(`[data-level="${CSS.escape(b.dataset.target)}"]`)?.focus();
  }
  o.band.addEventListener('click', (e) => {
    const b = e.target.closest('[data-row]');
    if (b) show(b);
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = b.dataset;
    if (b.matches('.pm-back')) return back();
    if (a.row) return show(b);
    if (a.panel) {
      panel = a.panel;
      opened.scrollTop = 0;
      activity._html = null;
      activity.replaceChildren();
      draw();
    }
    if (a.date) {
      chosen = true;
      pick[current().base] = a.date;
      o.keep(pick);
      week = null;
      refresh();
    }
    if (a.return) {
      week = null;
      draw();
      detail.querySelector(`[data-level="${CSS.escape(a.return)}"]`)?.focus();
    }
    if (a.level) {
      chosen = true;
      if (current().levels) pick[current().base] = current().t.e.slug;
      const r = current().t.rs.find((x) => rowId(x) === a.level);
      const w = (week = { id: a.level });
      draw();
      $('.pm-return').focus();
      const h = await o.week(r.id).catch(() => null);
      if (week !== w) return;
      w.h = h?.map(([t, p]) => [t, r.flip ? 1 - p : p]) || null;
      history($('.pm-week'), w);
    }
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (week || page.classList.contains('pm-reading'))) {
      e.stopPropagation();
      if (week && panel === 'detail') $('.pm-return')?.click();
      else back();
    }
    if (e.target.matches('th') && [' ', 'Enter'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      e.target.click();
    }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const set = e.target.closest('.pm-list,.pm-ladder,.pm-activity');
    if (!set) return;
    const buttons = [...set.querySelectorAll('button')].filter((b) => b.offsetHeight),
      i = buttons.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation();
    buttons[i + (e.key === 'ArrowUp' ? -1 : 1)]?.focus();
  });
  o.sortHead('#pmLevels', sort, 'pmsort', draw, true);
  const paint = () => {
    texture(o.inks());
    const c = current();
    if (c?.levels && !week && panel === 'detail') light(c);
  };
  paint();
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  phone.addEventListener('change', () => page.classList.remove('pm-reading'));
  refresh();
  return {
    set(data) {
      if (data !== d) {
        d = data;
        bets = d.bets || [];
        failed = false;
      }
      refresh();
    },
    live({ odds = {}, bets: extra = [], at }) {
      failed = false;
      d.now = at || d.now;
      for (const e of [...d.coins.flatMap((c) => c.events), ...d.macro])
        for (const m of e.markets) {
          if (!Object.hasOwn(odds, m.id)) continue;
          m.thin = odds[m.id] == null;
          m.yes = odds[m.id] ?? m.yes;
        }
      bets = [...extra, ...bets].slice(0, 120);
      refresh();
    },
    tick() {
      if (
        d &&
        (rows.some((c) => c.levels && o.price(c.base)?.px !== c.p) ||
          (!assets.length && d.coins?.some((c) => o.price(c.base))))
      )
        refresh();
    },
    unavailable() {
      failed = true;
      summary();
      draw();
    },
    filter(group, query) {
      for (const b of document.querySelectorAll('#pmGroup button')) pressed(b, b.dataset.v === group);
      if (f === group && q === query) return;
      f = group;
      q = query;
      panel = 'detail';
      selected = '';
      chosen = false;
      list.scrollTop = opened.scrollTop = 0;
      page.classList.remove('pm-reading');
      draw();
    },
    title: () => ((f || q || sort.key) && assets.length ? sentence(assets[0]).replace(/\.$/, '') : title),
    picture(n, W) {
      const most = Math.max(4, Math.min(9, Math.floor((W - 27) / 38) - 1));
      return assets.slice(0, n).map(({ base, p, t }) => {
        const s = shape(t.e, p, most) || t.s;
        return { base, px: p, ch: o.price(base)?.ch, when: when(t), ribs: s.ribs.map((r) => ({ ...r, g: 0 })), s, p };
      });
    },
  };
}
