// The DEXs page: who holds the positions, who gained and who lost over a year, what a $10K order costs on each, and what the one you pick is used for.
// The table and the words are HTML, replaced only when they change. The year is drawn with cells of light: a column a week, a band a DEX.
import { esc, usd, pct, rate, spr } from './format.js';
import { figure, scaleX, times, waiting } from './insight.js';
import { cells, flute, BAYER, clamp, rgb, shades, still } from './light.js';

export const SIZE = 1e4;
const CELL = 3,
  NAMED = 8,
  MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const part = (v) =>
    v == null ? '--' : v >= 0.0995 ? `${Math.round(v * 100)}%` : v >= 0.001 ? `${(v * 100).toFixed(1)}%` : '<0.1%',
  cash = (v) => (v >= 1000 ? usd(v) : v >= 99.5 ? `$${Math.round(v)}` : `$${v.toFixed(2)}`),
  plain = (v, d = 0) => pct(Math.abs(v), d).replace(/^[+−]/, '');
const three = (v) => usd(v).replace(/(\d+)\.(\d+)/, (s) => (+s >= 99.95 ? `${Math.round(+s)}` : (+s).toPrecision(3)));
const dayOf = (t) => {
    const d = new Date(t * 1000);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  },
  nil = '<span class="nil">--</span>',
  bold = (k, best, s) => (best ? `<b class="ac">${s}</b>` : s);
/** a month in one figure: +37%, −50%, and 6.5× once it is far more than double */
const moved = (g) =>
  g == null
    ? nil
    : g >= 2.5
      ? `<span class="up">${times(g)}</span>`
      : `<span class="${g >= 1.005 ? 'up' : g <= 0.995 ? 'dn' : ''}">${pct(g - 1, 0)}</span>`;

/** Each asset a DEX lists, next to what the others say of it. mine: its markets · of(base): every market of an asset · borrow(r): its rate is a fee for borrowing, not funding */
export function against(mine, of, borrow) {
  const by = new Map();
  for (const r of mine) if (!((by.get(r.base)?.oi || 0) > (r.oi || 0))) by.set(r.base, r);
  return [...by.values()].map((r) => {
    const all = of(r.base),
      others = all.filter((x) => x.venue !== r.venue),
      here = all.reduce((s, x) => s + (x.venue === r.venue ? x.oi || 0 : 0), 0),
      tot = all.reduce((s, x) => s + (x.oi || 0), 0),
      each = new Map();
    for (const x of others) each.set(x.venue, (each.get(x.venue) || 0) + (x.oi || 0));
    let w = 0,
      f = 0;
    for (const x of others)
      if (Number.isFinite(x.rate1h) && !borrow(x) && x.oi > 0) {
        w += x.oi;
        f += x.rate1h * x.oi;
      }
    return {
      r,
      oi: here,
      share: tot > 0 ? here / tot : null,
      only: !others.length,
      first: others.length > 0 && here > Math.max(0, ...each.values()),
      away: w > 0 && Number.isFinite(r.rate1h) && !borrow(r) ? r.rate1h - f / w : null,
      else: w > 0 ? f / w : null,
      w,
    };
  });
}

/** o: { $, UI, keepUI, putIn, putRows, sorted(list) → in the order picked, icon(id), logo(r), ink() → id → its colour, tint(rate), figures() → the DEXs picked, one by one, whole() → every DEX or only Solana's, coin() → the asset compared,
 *  cost(market, dollars) → { v, from } or null, hist() → a promise of /api/dexhist, state() → /api/state, rows(id) → its markets, of(base), borrow(r), per() → the unit of a rate, spark(line, w, h, change), links(id, market, name), meta(id), openChart(k), markets(id) } */
export function createDexs(o) {
  const { $, putIn } = o,
    st = {
      pick: o.UI.dxPick || null,
      unit: o.UI.dxUnit === 'usd' ? 'usd' : 'share',
      mode: 'figures',
      H: null,
      F: [],
      hot: null,
      at: null,
      born: 0,
      raf: 0,
      oneAt: 0,
      oneFor: '',
    },
    air = $('#dxAir'),
    own = $('#dxOwn');
  const light = () => document.documentElement.dataset.theme === 'light';

  // ---------- the year: DefiLlama's weeks, set to our own count of today so that the last column says what the table says ----------
  function years(F) {
    const H = st.H;
    if (!H?.t?.length) return null;
    const n = H.t.length,
      list = [];
    for (const f of F) {
      const h = H.dex[f.v.id];
      if (!h) continue;
      const k = h.last > 0 && f.oi > 0 ? clamp(f.oi / h.last / 2.5) * 2.5 : 1;
      list.push({ id: f.v.id, name: f.v.name, w: h.w.map((v, i) => (i === n - 1 ? f.oi : (v || 0) * k)) });
    }
    list.sort((a, b) => b.w[n - 1] - a.w[n - 1]);
    const tot = H.t.map((_, i) => list.reduce((s, x) => s + x.w[i], 0));
    const large = list.filter((x, i) => i < NAMED && x.w.some((v, j) => v / tot[j] >= 0.015)),
      rest = list.filter((x) => !large.includes(x));
    if (rest.length)
      large.push({ id: '', name: `${rest.length} more`, w: H.t.map((_, i) => rest.reduce((s, x) => s + x.w[i], 0)) });
    return { t: H.t, n, list, bands: large, tot, top: Math.max(...tot) };
  }
  const grown = (id) => {
    const h = st.H?.dex[id];
    return h?.m1 > 0 && h.last > 0 ? h.last / h.m1 : null;
  };

  // ---------- the sentence and its five figures ----------
  function band(F, Y) {
    const all = o.whole() === '',
      tot = F.reduce((s, f) => s + f.oi, 0),
      vol = F.reduce((s, f) => s + f.vol, 0),
      top = F[0],
      next = F.slice(1, 5).reduce((s, f) => s + f.oi, 0),
      s = all ? o.state() : null,
      was = Y && Y.list.find((x) => x.id === top.v.id)?.w[0] / Y.tot[0],
      year = Y && tot / Y.tot[0] - 1;
    const G = F.map((f) => ({ f, g: grown(f.v.id) })).filter((x) => x.g != null && x.f.oi >= 5e6),
      up = G.reduce((a, x) => (!a || x.g > a.g ? x : a), null),
      dn = G.reduce((a, x) => (!a || x.g < a.g ? x : a), null),
      low = F.filter((f) => f.cost?.v != null && !f.cost.from).reduce(
        (a, f) => (!a || f.cost.v < a.cost.v ? f : a),
        null,
      ),
      peak = Y ? Y.tot.indexOf(Y.top) : -1;
    putIn(
      $('#dxSum'),
      `<div class="sm-h"><h1>${esc(top.v.name)} holds ${part(top.oi / tot)} of the open interest${all ? '' : ' on Solana'}.</h1><p>${was > 0.005 ? `It held ${part(was)} a year ago. ` : ''}${F.length > 5 ? `The next four hold ${part(next / tot)} together${F.length > 6 ? `, the last ${F.length - 5} the other ${part(1 - (top.oi + next) / tot)}` : ''}.` : ''}</p></div>` +
        figure(
          'Open interest',
          usd(tot),
          Y
            ? `${o.spark(Y.tot, 56, 14, year)}<i class="${year >= 0 ? 'up' : 'dn'}">${pct(year, 0)}</i> in a year`
            : `${F.length} DEXs`,
          `Every position open now, each contract counted once${peak >= 0 ? `\nThe most was ${usd(Y.top)}, the week of ${dayOf(Y.t[peak])}` : ''}`,
        ) +
        figure(
          'Volume, 24h',
          usd(vol),
          s?.vol ? `${scaleX(s.vol.x)}${times(s.vol.x)} a usual day` : `${F.length} DEXs`,
          s?.vol ? 'Against the middle day of the last month, on the leading market of each asset' : '',
        ) +
        figure(
          'Grew most, 30 days',
          up?.g > 1 ? esc(up.f.v.name) : '--',
          up?.g > 1 ? `${moved(up.g)} to ${usd(up.f.oi)}` : 'none grew',
          'By open interest, among the DEXs with $5M or more',
          '',
          up ? `data-v="${up.f.v.id}"` : '',
        ) +
        figure(
          'Lost most, 30 days',
          dn?.g < 1 ? esc(dn.f.v.name) : '--',
          dn?.g < 1 ? `${moved(dn.g)} to ${usd(dn.f.oi)}` : 'none lost',
          'By open interest, among the DEXs with $5M or more',
          '',
          dn ? `data-v="${dn.f.v.id}"` : '',
        ) +
        figure(
          `Cheapest for ${esc(o.coin())}`,
          low ? esc(low.v.name) : '--',
          low ? `<i>${cash(low.cost.v)}</i> on a $10K order` : 'reading the books',
          'A market order: the fee of the first tier, half the spread, and what the order moves in the book as it is now',
          '',
          low ? `data-v="${low.v.id}"` : '',
        ),
    );
  }

  // ---------- the table ----------
  function table(F) {
    const best = (k, low) => {
        const l = F.map((f) => f[k]).filter((x) => x != null && (low || x > 0));
        return l.length > 1 ? (low ? Math.min(...l) : Math.max(...l)) : null;
      },
      B = {
        vol: best('vol'),
        lev: best('lev'),
        n: best('n'),
        fee: best('fee', true),
        spread: best('spread', true),
        depth: best('depth'),
      },
      full = F.filter((f) => f.cost?.v != null && !f.cost.from).map((f) => f.cost.v),
      low = full.length > 1 ? Math.min(...full) : null,
      tot = F.reduce((s, f) => s + f.oi, 0),
      top = Math.max(...F.map((f) => f.oi)),
      ink = o.ink();
    o.putRows(
      $('#vCmpBody'),
      o.sorted(F).map((f) => {
        const id = f.v.id,
          h = st.H?.dex[id],
          c = f.cost;
        return `<tr data-v="${id}" class="${id === st.pick ? 'on' : ''}">
      <td><button type="button" class="vname" aria-pressed="${id === st.pick}">${o.icon(id)}<b>${esc(f.v.name)}</b></button></td><td class="r"><b class="q">${usd(f.oi)}</b></td>
      <td class="c-sh"><span class="hb"><i style="width:${((f.oi / top) * 100).toFixed(1)}%;background:${ink[id]}"></i></span><span class="sub">${part(f.oi / tot)}</span></td><td class="r c-30">${moved(f.grow)}</td><td class="c-yr">${h ? yearLine(h.w, ink[id]) : nil}</td>
      <td class="r c-vol">${bold(0, f.vol === B.vol, usd(f.vol))}</td><td class="r c-turn">${f.turn == null ? nil : times(f.turn)}</td><td class="r c-n">${bold(0, f.n === B.n, f.n)}</td><td class="r c-lev">${f.lev == null ? nil : bold(0, f.lev === B.lev, `${f.lev}×`)}</td>
      <td class="r kf">${!f.c || !c ? nil : c.short ? '<span class="nil w">too thin</span>' : bold(0, c.v === low, `${c.from ? '<span class="sub fr">from</span> ' : ''}${cash(c.v)}`)}</td><td class="r kf2 c-fee">${f.fee == null ? nil : bold(0, f.fee === B.fee, `${+(f.fee * 100).toFixed(4)}%`)}</td>
      <td class="r kf2 c-spr">${f.spread == null ? (f.c ? o.noSpread(f.c) : nil) : bold(0, f.spread === B.spread, spr(f.spread))}</td><td class="r kf2 c-dep">${f.depth == null ? nil : bold(0, f.depth === B.depth, `${f.c?.depthPartial ? '≥' : ''}${usd(f.depth)}`)}</td>
      <td class="r kf2 c-fund" style="color:${o.tint(f.fund)}">${f.fund == null ? (f.c && o.borrow(f.c) ? '<span class="nil w" data-tip="A pool: positions pay a borrowing fee instead">fee</span>' : nil) : rate(f.fund)}</td><td class="c-go">${o.links(id, f.c, f.v.name)}</td></tr>`;
      }),
    );
  }
  /** a year in 72 px, from nothing up to its own highest week */
  function yearLine(w, ink) {
    const hi = Math.max(...w.map((v) => v || 0)),
      n = w.length - 1;
    let d = '',
      on = false;
    w.forEach((v, i) => {
      if (v == null) return;
      d += `${on ? 'L' : 'M'}${(1 + (i / n) * 70).toFixed(1)} ${(15 - (v / hi) * 13).toFixed(1)}`;
      on = true;
    });
    return `<svg class="dx-yl" viewBox="0 0 72 17" aria-hidden="true"><path d="${d}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }

  // ---------- the DEX picked ----------
  function words(f, L) {
    const g = f.grow,
      top = L[0],
      first = L.filter((x) => x.first).length,
      only = L.filter((x) => x.only).length,
      s = [];
    if (g != null)
      s.push(
        g >= 1.95
          ? `Its open interest is ${times(g)} what it was a month ago.`
          : g >= 1.08
            ? `Its open interest grew ${plain(g - 1)} in a month.`
            : g > 0.92
              ? 'Its open interest has hardly changed in a month.'
              : `Its open interest fell ${plain(g - 1)} in a month.`,
      );
    if (top && f.oi > 0) {
      const p = top.oi / f.oi;
      s.push(
        p >= 0.3
          ? `${esc(top.r.base)} alone makes ${part(p)} of it.`
          : `Its largest market, ${esc(top.r.base)}, makes ${part(p)} of it.`,
      );
    }
    s.push(
      first
        ? `It is the largest DEX on ${first} of its ${L.length} assets${only ? `, and the only one on ${only} more` : ''}.`
        : only
          ? `${only} of its ${L.length} assets are nowhere else.`
          : `It leads on none of its ${L.length} assets.`,
    );
    if (f.turn > 3)
      s.push(`Its positions change hands ${times(f.turn).replace('×', '')} times a day, a lot for its size.`);
    return s.join(' ');
  }
  const lines = () => (innerWidth < 1100 ? 7 : innerHeight >= 900 ? 6 : innerHeight >= 790 ? 5 : 4);
  function one(F, now) {
    const f = F.find((x) => x.v.id === st.pick) || F[0];
    st.shown = f.v.id;
    if (!now && st.oneFor === f.v.id && performance.now() - st.oneAt < 2900) return;
    st.oneAt = performance.now();
    st.oneFor = f.v.id;
    const v = f.v,
      id = v.id,
      L = against(o.rows(id), o.of, o.borrow).sort((a, b) => b.oi - a.oi),
      n = lines(),
      hi = L[0]?.oi || 1,
      ink = o.ink()[id],
      apart = L.filter((x) => x.away != null && x.r.oi >= 2e5 && x.w >= 5e5 && Math.abs(x.away) > 2e-6)
        .sort((a, b) => Math.abs(b.away) - Math.abs(a.away))
        .slice(0, n);
    const row = (x, a) =>
      `<button type="button" class="dx-row" data-k="${esc(x.r.k)}">${o.logo(x.r)}<b>${esc(x.r.base)}</b>${a}</button>`;
    putIn(
      $('#dxHead'),
      `${o.icon(id)}<h2>${esc(v.name)}</h2><span class="dx-what">${esc(v.design || '')}</span><span class="grow"></span><button type="button" class="pillbtn" data-all="${id}">Its ${f.n} markets</button>${o.links(id, null, v.name)}`,
    );
    putIn($('#dxWords'), words(f, L));
    putIn(
      $('#dxBig'),
      `<div class="dx-lh"><b>Largest<i> markets</i></b><span>open here</span><span data-tip="Its part of everything open on this asset, on all the DEXs">of all DEXs</span></div>${L.slice(
        0,
        n,
      )
        .map((x) =>
          row(
            x,
            `<i class="dx-b"><u style="width:${(Math.max(0.02, x.oi / hi) * 100).toFixed(1)}%;background:${ink}"></u></i><em>${usd(x.oi)}</em><em class="sub">${x.only ? 'only here' : part(x.share)}</em>`,
          ),
        )
        .join('')}`,
    );
    putIn(
      $('#dxApart'),
      `<div class="dx-lh"><b data-tip="The assets whose funding here is furthest from what the other DEXs pay">Funding<small>${o.per()}</small></b><span>here</span><span data-tip="The average of the other DEXs">elsewhere</span></div>${apart.map((x) => row(x, `<em style="color:${o.tint(x.r.rate1h)}">${rate(x.r.rate1h)}</em><em class="sub">${rate(x.else)}</em>`)).join('') || `<p>${L.some((x) => x.away != null) ? 'It pays what the others pay.' : 'No funding here: positions pay a borrowing fee.'}</p>`}`,
    );
    said();
  }

  // ---------- the two pictures ----------
  /** columns of light. each: (week) → [[colour of the band, its height in cells], …] from the ground up */
  function columns(canvas, box, n, each, k = 1) {
    const w = Math.floor(box.clientWidth / CELL),
      h = Math.floor(box.clientHeight / CELL);
    if (w < n || h < 6) return;
    const C = cells(canvas, w, h, CELL),
      px = C.px,
      lit = light(),
      pals = (columns.pals ||= new Map()),
      step = w / n,
      rib = Math.floor(step) - (step >= 3 ? 1 : 0); // one width for the glass, though some columns are a cell wider
    for (let i = 0; i < n; i++) {
      const x0 = Math.round(i * step),
        x1 = Math.round((i + 1) * step) - (step >= 3 ? 1 : 0),
        wide = x1 - x0,
        rise = clamp(k * 1.9 - (i / n) * 0.9),
        ease = 1 - (1 - rise) ** 3,
        dim = st.at == null || st.at === i ? 1 : 0.5;
      const bands = each(i).filter((b) => b[1] > 0);
      let at = 0;
      for (const [j, [hex, len, id]] of bands.entries()) {
        const y0 = Math.round(at * ease),
          y1 = Math.round((at + len) * ease);
        at += len;
        const tall = y1 - y0;
        if (tall < 1) continue;
        const key = hex + lit,
          pal = pals.get(key) || (pals.set(key, shades(rgb(hex), lit)), pals.get(key)),
          far = st.hot && id !== undefined && st.hot !== id ? 0.38 : 1,
          seam = tall > 3 && j < bands.length - 1 ? 1 : 0, // a dark line between two DEXs. The top of the last is the total itself
          fall = 5 + tall * 0.5;
        for (let y = y0; y < y1 - seam; y++) {
          const d = y1 - seam - 1 - y,
            row = h - 1 - y;
          if (row < 0) break;
          const base = (tall < 4 || id === '' ? 3 : 4.3 * (0.5 + 0.5 * Math.exp(-d / fall))) * dim * far; // the small ones together keep one grey all year
          for (let c = 0; c < wide; c++) {
            const x = x0 + c,
              l = base * (0.72 + 0.28 * flute((c + 0.5) / wide, rib)),
              q = (l | 0) + (l % 1 > BAYER[((row & 7) << 3) + (x & 7)] ? 1 : 0);
            if (q) px[row * w + x] = pal[Math.min(4, q)];
          }
        }
      }
    }
    C.show();
  }
  function draw() {
    st.raf = 0;
    const Y = st.Y;
    if (!Y || !air.clientWidth || st.mode !== 'figures') return;
    const k = still() || st.born < 0 ? 1 : clamp((performance.now() - (st.born ||= performance.now())) / 900),
      ink = o.ink(),
      H = Math.floor(air.clientHeight / CELL),
      grey = light() ? '#a9a9b2' : '#6e6e78',
      head = st.unit === 'usd' ? 6 : 0;
    columns(
      air.firstElementChild,
      air,
      Y.n,
      (i) =>
        Y.bands.map((b) => [
          b.id ? ink[b.id] : grey,
          st.unit === 'usd' ? (b.w[i] / Y.top) * (H - head) : Y.tot[i] ? (b.w[i] / Y.tot[i]) * H : 0,
          b.id,
        ]),
      k,
    );
    const mine = Y.list.find((x) => x.id === st.shown),
      oh = Math.floor(own.clientHeight / CELL),
      hot = st.hot;
    if (mine) {
      const hi = Math.max(...mine.w) || 1;
      st.hot = null;
      columns(
        own.firstElementChild,
        own,
        Y.n,
        (i) => [[ink[mine.id], mine.w[i] > 0 ? Math.max(1, (mine.w[i] / hi) * (oh - 1)) : 0]],
        k,
      );
      st.hot = hot;
    } else own.firstElementChild.getContext('2d').clearRect(0, 0, 9999, 9999);
    if (k < 1) wake();
    else st.born = -1;
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  /** what the pictures say in words: the names on the right follow the week under the pointer */
  function said() {
    const Y = st.Y;
    if (!Y || !air.clientWidth) return;
    const i = st.at ?? Y.n - 1,
      H = air.clientHeight,
      ink = o.ink(),
      dollars = st.unit === 'usd',
      full = dollars ? (H - 6 * CELL) / Y.top : H / (Y.tot[Y.n - 1] || 1),
      end = Y.n - 1;
    let at = 0;
    putIn(
      $('#dxSay'),
      st.at == null
        ? 'a year, week by week'
        : `<b>${st.at === end ? 'Now' : `Week of ${dayOf(Y.t[i])}`}</b> ${three(Y.tot[i])} open`,
    );
    // the names stand by the last column; those that would touch are pushed down, and the smallest go when there is no room
    const room = Math.max(3, Math.floor((H * 0.62) / 16)),
      L = Y.bands.map((b) => {
        const len = b.w[end] * full,
          y = H - at - len / 2;
        at += len;
        return { b, y };
      }),
      kept = L.filter((x, j) => j < room || (!x.b.id && L.length <= room)).reverse();
    let low = 2;
    for (const x of kept) {
      x.y = Math.max(low + 7, x.y);
      low = x.y + 9;
    }
    for (let j = kept.length - 1, cap = H - 8; j >= 0; j--) {
      kept[j].y = Math.min(kept[j].y, cap);
      cap = kept[j].y - 16;
    }
    putIn(
      $('#dxNames'),
      kept
        .map(
          ({ b, y }) =>
            `<button type="button"${b.id ? ` data-v="${b.id}"` : ' disabled'} class="${b.id && b.id === st.hot ? 'hot' : ''}" style="top:${y.toFixed(0)}px;--c:${b.id ? ink[b.id] : 'var(--muted)'}"><i></i><b>${dollars ? three(b.w[i]) : part(b.w[i] / Y.tot[i])}</b><span>${esc(b.name)}</span></button>`,
        )
        .join(''),
    );
    // whose figures these are: the year's first week on the left, the last or the one pointed at on the right
    const all = (j) => (dollars ? `, ${three(Y.tot[j])} in all` : '');
    putIn($('#dxThen'), `${Date.now() / 1000 - Y.t[0] > 345 * 86400 ? 'a year ago' : dayOf(Y.t[0])}${all(0)}`);
    putIn($('#dxNow'), `${i === end ? 'now' : dayOf(Y.t[i])}${all(i)}`);
    // on the left, where each stood a year ago
    let from = 0;
    const wasFull = dollars ? full : H / (Y.tot[0] || 1);
    putIn(
      $('#dxWas'),
      dollars
        ? ''
        : Y.bands
            .map((b) => {
              const len = b.w[0] * wasFull,
                y = H - from - len / 2;
              from += len;
              return len >= 15
                ? `<span style="top:${y.toFixed(0)}px${b.id ? `;color:${ink[b.id]}` : ''}">${part(b.w[0] / Y.tot[0])}</span>`
                : ''; // in the colour of the band it stands by
            })
            .join(''),
    );
    const x = Y.list.find((q) => q.id === st.shown);
    putIn(
      $('#dxOwnSay'),
      x
        ? `<b>Its open interest, a year</b><span>${st.at == null ? `${usd(x.w[end])} now` : `Week of ${dayOf(Y.t[i])}: ${x.w[i] > 0 ? `<b>${usd(x.w[i])}</b>, ${part(x.w[i] / Y.tot[i])} of all` : 'not there yet'}`}</span>`
        : '<b>Its open interest, a year</b><span>no history</span>',
    );
  }
  /** the months under the columns */
  function axis() {
    const Y = st.Y,
      W = air.clientWidth;
    if (!Y || !W) return;
    const out = [];
    let was = -1,
      last = -99;
    Y.t.forEach((t, i) => {
      const m = new Date(t * 1000).getUTCMonth(),
        x = ((i + 0.5) / Y.n) * W;
      if (m !== was && i && x - last > (W < 330 ? 60 : 34) && x < W - 14) {
        out.push(`<span style="left:${x.toFixed(0)}px">${MONTHS[m]}</span>`);
        last = x;
      }
      was = m;
    });
    putIn($('#dxAxis'), out.join(''));
  }
  const refresh = () => {
    said();
    axis();
    wake();
  };
  const over = (box) => {
    const at = (e) => {
      if (!st.Y) return;
      const b = box.getBoundingClientRect(),
        i = Math.floor(((e.clientX - b.left) / b.width) * st.Y.n),
        v = i < 0 || i >= st.Y.n ? null : i;
      if (v !== st.at) {
        st.at = v;
        said();
        wake();
      }
    };
    box.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') at(e);
    });
    box.addEventListener('pointerdown', at);
    box.addEventListener('pointerleave', () => {
      if (st.at != null) {
        st.at = null;
        said();
        wake();
      }
    });
  };
  over(air);
  over(own);

  // ---------- what can be clicked ----------
  function pick(id, bring) {
    if (!id) return;
    st.pick = id;
    o.keepUI('dxPick', id);
    st.hot = null;
    paint(true);
    wake();
    if (bring && innerWidth < 1100)
      $('#dxOne').scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  }
  const heat = (id) => {
    if (id === st.hot) return;
    st.hot = id;
    said();
    wake();
  };
  $('#dxSum').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b) pick(b.dataset.v, true);
  });
  $('#dxNames').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b) pick(b.dataset.v);
  });
  $('#dxNames').addEventListener('pointerover', (e) => heat(e.target.closest('[data-v]')?.dataset.v || null));
  $('#dxNames').addEventListener('pointerleave', () => heat(null));
  $('#vCmpBody').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-v]');
    if (tr) pick(tr.dataset.v, true);
  });
  $('#vCmpBody').addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'touch') heat(e.target.closest('tr[data-v]')?.dataset.v || null);
  });
  $('#vCmpBody').addEventListener('pointerleave', () => heat(null));
  $('#dxOne').addEventListener('click', (e) => {
    const all = e.target.closest('[data-all]'),
      r = e.target.closest('.dx-row');
    if (all) o.markets(all.dataset.all);
    else if (r) o.openChart(r.dataset.k);
  });
  $('#dxUnit').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) {
      st.unit = b.dataset.v;
      o.keepUI('dxUnit', st.unit);
      units();
      refresh();
    }
  });
  const units = () => {
    $('.dx-pic').classList.toggle('usd', st.unit === 'usd');
    for (const b of $('#dxUnit').children) b.classList.toggle('on', b.dataset.v === st.unit);
  };
  units();
  $('#dxMode').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) mode(b.dataset.v);
  });
  function mode(v) {
    st.mode = v;
    $('.dx').dataset.mode = v;
    for (const b of $('#dxMode').children) b.classList.toggle('on', b.dataset.v === v);
    o.moded?.(v);
    if (v === 'figures') {
      paint(true);
      refresh();
    }
  }
  new ResizeObserver(() => {
    if (st.Y && air.clientWidth) {
      st.oneAt = 0;
      refresh();
      if (st.F.length) one(st.F, true);
    }
  }).observe(air);
  new MutationObserver(() => {
    if (st.F.length) paint(true);
    wake();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  let asked = 0;
  function paint(now) {
    if (Date.now() - asked > 1800e3) {
      asked = Date.now();
      o.hist()
        .then((h) => {
          if (h?.t?.length) {
            st.H = h;
            st.born = 0;
            paint(true);
          } else asked = Date.now() - 1780e3;
        })
        .catch(() => {
          asked = Date.now() - 1780e3;
        });
    }
    const F = o.figures();
    if (!F.length)
      return putIn(
        $('#dxSum'),
        waiting('Reading every DEX…', 'What each of them holds, trades and costs.', [
          'Open interest',
          'Volume, 24h',
          'Grew most, 30 days',
          'Lost most, 30 days',
          `Cheapest for ${esc(o.coin())}`,
        ]),
      );
    for (const f of F) {
      f.grow = grown(f.v.id);
      f.cost = f.c ? o.cost(f.c, SIZE) : null;
      if (f.cost?.spread >= 0) f.spread = f.cost.spread;
    }
    st.F = F;
    const sig = `${F.length}|${st.H?.at}`,
      was = st.sig;
    st.sig = sig;
    st.Y = years(F);
    band(F, st.Y);
    if (st.mode !== 'figures') return;
    table(F);
    one(F, now);
    if (now || was !== sig) refresh();
  }
  return {
    paint,
    pick,
    mode,
    get mode_() {
      return st.mode;
    },
  };
}
