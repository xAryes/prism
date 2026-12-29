// How deep every order book is, venue against venue. On Chart a click on the book opens the panel: the merged depth picture, then the venues
// ranked by what rests near the price, or by what an order costs there. The asset page uses the same ranking under its own picture.
import { merge, within, fill, side, autoSpan, drawDepth, pc, SPANS } from '/depth.js';
import { usd, px, spr, venueInks, VENUE_COLOR, noBook } from '/format.js';
import { ic } from '/icons.js';

/** The venues of an asset, ranked. list: what BOOKS.list() gives · span: how far from the price, in basis points · only: 'bid' or 'ask' for one side.
 *  Each row: what is bid and offered there, its share of the whole, what an order of `size` loses against the middle price (a buy and a sell, averaged) */
export function ranking(m, list, { span, size = 1e5, by = 'depth', only = '' }) {
  const A = within(m.ask, span).by,
    B = within(m.bid, span).by,
    rows = [];
  for (const x of list) {
    const on = m.venues.includes(x.venue),
      r = {
        venue: x.venue,
        k: x.k,
        pool: !x.hasBook,
        wait: x.hasBook && !on,
        bid: only === 'ask' ? 0 : B[x.venue] || 0,
        ask: only === 'bid' ? 0 : A[x.venue] || 0,
        end: on ? Math.min(m.reach[x.venue].ask, m.reach[x.venue].bid) : null,
        spread: null,
        cost: null,
      };
    r.sum = r.bid + r.ask;
    if (on) {
      const b = x.book,
        [p, q] = b.top || [b.bids[0][0], b.asks[0][0]],
        u = fill(side(b, 'ask', x.venue), size, 'ask'),
        d = fill(side(b, 'bid', x.venue), size, 'bid');
      r.spread = (q - p) / ((p + q) / 2);
      if (!u.short && !d.short) r.cost = (u.bps + d.bps) / 2;
      else r.have = Math.min(u.short ? u.have : Infinity, d.short ? d.have : Infinity);
    } else if (x.impact != null && r.pool) r.cost = x.impact;
    rows.push(r);
  }
  const all = rows.reduce((s, r) => s + r.sum, 0);
  for (const r of rows) r.share = all ? r.sum / all : 0;
  const books = rows.filter((r) => !r.pool),
    pools = rows.filter((r) => r.pool);
  books.sort(by === 'cost' ? (a, b) => (a.cost ?? 1e9) - (b.cost ?? 1e9) || b.sum - a.sum : (a, b) => b.sum - a.sum);
  return {
    rows: [...books, ...pools],
    all,
    bid: rows.reduce((s, r) => s + r.bid, 0),
    ask: rows.reduce((s, r) => s + r.ask, 0),
    max: Math.max(1, ...rows.map((r) => Math.max(r.bid, r.ask))),
  };
}

const money = (v) => (v >= 1000 ? usd(v) : v >= 100 ? `$${v.toFixed(0)}` : `$${v.toFixed(2)}`),
  share = (v) => (v <= 0 ? '--' : v < 0.001 ? '<0.1%' : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`);
const ROW = 34;
/** Draws the ranking into el and keeps the rows it already has: a bar grows, a venue that overtakes another slides past it. */
export function rankInto(el, R, { VN, vdot, size, still = false }) {
  const box = (el._rows ||= new Map()),
    now = performance.now();
  if (!el._made) {
    el._made = true;
    el.classList.add('rk');
    el.innerHTML = '<div class="rk-in"></div>';
  }
  const host = el.firstElementChild;
  // the order is looked at again every two and a half seconds, so two venues of the same depth do not swap places at every tick
  const sig = R.rows
      .map((r) => r.venue + (r.wait ? '~' : ''))
      .sort()
      .join(),
    key = `${sig}|${el._by}`;
  if (el._sig !== sig) {
    el._sig = sig;
    el._new = now;
  }
  if (!still && (el._key !== key || now - (el._at || 0) > (now - el._new < 5000 ? 500 : 2500))) {
    el._key = key;
    el._at = now;
    el._order = R.rows.map((r) => r.venue);
  }
  const rank = new Map((el._order || []).map((v, i) => [v, i]));
  let n = 0;
  for (const v of [...box.keys()])
    if (!R.rows.some((r) => r.venue === v)) {
      box.get(v).remove();
      box.delete(v);
    }
  for (const r of R.rows) {
    let d = box.get(r.venue);
    if (!d) {
      d = document.createElement('div');
      d.className = 'rk-r';
      d.innerHTML = `<b class="rk-n"></b><span class="rk-v">${vdot(r.venue)}<span>${VN(r.venue)}</span></span><span class="rk-b" style="--v:${VENUE_COLOR[r.venue]}"><i class="b"></i><i class="a"></i></span><b class="rk-s"></b><b class="rk-p"></b><b class="rk-c"></b>`;
      host.append(d);
      box.set(r.venue, d);
    }
    const i = rank.get(r.venue) ?? n,
      [num, , bars, s, p, c] = d.children;
    n++;
    d.dataset.k = r.k;
    d.style.transform = `translateY(${i * ROW}px)`;
    d.classList.toggle('pool', r.pool);
    const tell = (x, tip) => {
        if (x._tip !== tip) {
          x._tip = tip;
          if (tip) x.dataset.tip = tip;
          else delete x.dataset.tip;
        }
      },
      put = (x, t, tip) => {
        if (x._t !== t) {
          x._t = t;
          x.innerHTML = t;
        }
        tell(x, tip);
      };
    put(num, r.pool ? '' : String(i + 1));
    bars.children[0].style.transform = `scaleX(${(r.bid / R.max).toFixed(4)})`;
    bars.children[1].style.transform = `scaleX(${(r.ask / R.max).toFixed(4)})`;
    tell(
      bars,
      r.pool || r.wait
        ? undefined
        : `Bids ${usd(r.bid)}, asks ${usd(r.ask)}. Spread ${spr(r.spread)} bps${r.end != null && el._span > r.end * 1.03 ? `. It only publishes its orders up to ${pc(r.end)} from the price: there can be more behind` : ''}`,
    );
    put(
      s,
      r.pool
        ? `<span class="sub">${noBook(r.venue)}</span>`
        : r.wait
          ? '<span class="sub">--</span>'
          : `${r.end != null && el._span > r.end * 1.03 ? '≥' : ''}${usd(r.sum)}`,
      r.pool
        ? noBook(r.venue) === 'quotes'
          ? 'No order book: its own market maker answers each order with a price'
          : 'No order book: it fills at the oracle price, for a fee that grows with the size'
        : undefined,
    );
    put(p, r.pool || r.wait ? '' : share(r.share));
    put(
      c,
      r.cost != null
        ? money((r.cost / 1e4) * size)
        : r.pool || r.wait
          ? '<span class="nil">--</span>'
          : '<span class="nil w">too thin</span>',
      r.cost != null
        ? `${pc(+r.cost.toPrecision(2))} of ${usd(size)}, lost against the middle price. Fees not counted`
        : r.have != null
          ? `Its book shows ${usd(r.have)} on the thinner side`
          : undefined,
    );
  }
  host.style.height = `${R.rows.length * ROW}px`;
}
export const rankHead = (size, by) =>
  `<div class="rk-h"><span></span><span>DEX</span><span class="rk-ba"><u>Bids</u><u>Asks</u></span><button type="button" data-by="depth" class="${by === 'depth' ? 'on' : ''}" aria-pressed="${by === 'depth'}">Depth</button><span>Share</span><button type="button" data-by="cost" class="${by === 'cost' ? 'on' : ''}" aria-pressed="${by === 'cost'}" data-tip="What a market order of ${usd(size).replace(/\.0+(?=[KM])/, '')} loses against the middle price. Fees not counted">Cost</button></div>`;

/** one line: both sides against each other, or under the pointer how much stands between the price and there */
export const sayDepth = (R, m, h) => {
  if (h == null)
    return `<span class="dp-side"><b class="up">${usd(R.bid)}</b> <span class="sub">bids</span></span><i class="dp-split"><u style="flex:${(R.bid / (R.all || 1)).toFixed(4)}"></u><s style="flex:${(R.ask / (R.all || 1)).toFixed(4)}"></s></i><span class="dp-side"><span class="sub">asks</span> <b class="dn">${usd(R.ask)}</b></span>`;
  const ask = h > 0;
  return `<b>${usd(R.all)}</b> ${ask ? 'to buy through, up' : 'to sell through, down'} to <b>${px(m.mid * (1 + h / 1e4))}</b> <span class="sub">${ask ? '+' : '−'}${pc(Math.max(0.5, Math.abs(h)))}</span>`;
};
/** the same ranking on one line, for the asset page */
export const rankChips = (R, near, VN) =>
  R.rows
    .filter((r) => !r.pool)
    .map((r, i) => {
      const cut = r.end != null && near > r.end * 1.03;
      return `<span class="bk-k"${r.wait ? '' : ` data-tip="Bids ${usd(r.bid)}, asks ${usd(r.ask)}${cut ? `. It only publishes its orders up to ${pc(r.end)} from the price: there can be more behind` : ''}"`}><em>${i + 1}</em><i style="background:${VENUE_COLOR[r.venue]}"></i>${VN(r.venue)}${r.wait ? '<span class="sub">--</span>' : `<b>${cut ? '≥' : ''}${usd(r.sum)}</b><span class="sub">${share(r.share)}</span>`}</span>`;
    })
    .join('');

const SIZES = [1e4, 1e5, 1e6];
/** The panel of the Chart page. books: what createBooks() returns · row(): the market on the chart · pick(k): another market on it */
export function createDeep({ S, VN, vdot, css, UI, keepUI, books, row, pick, moved }) {
  const el = document.getElementById('tvDeep'),
    tv = document.querySelector('.tv'),
    $ = (s) => el.querySelector(s),
    V = { size: 1e5, by: 'depth', ...(UI.deep || {}), span: 0, picked: false, hover: null, base: '', t0: 0 };
  if (!SIZES.includes(V.size)) V.size = 1e5;
  const light = () => document.documentElement.dataset.theme === 'light',
    save = () => keepUI('deep', { open: S.deep, size: V.size, by: V.by });
  const put = (x, html) => {
    if (x && x._h !== html) {
      x._h = html;
      x.innerHTML = html;
    }
  };
  el.innerHTML = `<div class="dp-h"><b class="fp-title" id="dpName"></b><span class="grow"></span><button type="button" class="iconbtn" id="dpClose" aria-label="Close the depth panel" data-tip="Close (B or Esc)"></button></div>
    <div class="dp-bar"><div class="seg small" id="dpSpan" role="group" aria-label="How far from the price"></div></div>
    <canvas id="dpCanvas" role="img" aria-label="What rests in every order book, by distance from the price"></canvas>
    <div class="dp-say" id="dpSay"></div><div class="dp-r"><div class="dp-rh"><b class="fp-title">Deepest books</b><span class="grow"></span><span class="dp-of">An order of</span><div class="seg small" id="dpSize" role="group" aria-label="Size of the order"></div></div><div id="dpHead"></div><div id="dpRank"></div></div><div class="dp-note" id="dpNote"></div>`;
  $('#dpClose').innerHTML = ic('x');
  $('#dpClose').onclick = () => open(false);
  $('#dpSpan').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      V.span = +b.dataset.v;
      V.picked = true;
      paint();
    }
  };
  $('#dpSize').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      V.size = +b.dataset.v;
      save();
      paint();
    }
  };
  $('#dpHead').onclick = (e) => {
    const b = e.target.closest('[data-by]');
    if (b) {
      V.by = b.dataset.by;
      save();
      paint();
    }
  };
  $('#dpRank').onclick = (e) => {
    const r = e.target.closest('[data-k]');
    if (r) pick(r.dataset.k);
  };
  const c = $('#dpCanvas'),
    at = (e) => {
      const b = c.getBoundingClientRect();
      V.hover = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width - 0.5) * 2)) * V.span;
      paint();
    };
  c.onpointermove = at;
  c.onpointerdown = at;
  c.onpointerleave = () => {
    V.hover = null;
    paint();
  };
  function open(on = true) {
    S.deep = !!on;
    tv.classList.toggle('deep', S.deep);
    el.hidden = !S.deep;
    document.getElementById('tvDeepBtn')?.setAttribute('aria-expanded', String(S.deep));
    save();
    moved();
    if (S.deep) {
      paint();
      if (innerWidth <= 760) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }
  function paint() {
    if (!S.deep || S.view !== 'chart') return;
    const r = row();
    if (!r) return;
    if (V.base !== r.base) Object.assign(V, { base: r.base, picked: false, span: 0, hover: null, t0: 0 });
    const list = books.list(r.base, V.size),
      m = merge(list.filter((x) => x.hasBook)),
      any = m.venues.length > 0,
      waits = list.some((x) => x.hasBook);
    put($('#dpName'), `${r.base}, every order book`);
    $('.dp-r').hidden = !waits;
    if (!waits) {
      put($('#dpSay'), 'No DEX that lists it has an order book: there is nothing to look into.');
      return;
    }
    if (any && !V.t0) V.t0 = Date.now();
    if (!V.picked && any && (!V.span || Date.now() - V.t0 < 4000)) V.span = autoSpan(m);
    const span = V.span || 25,
      h = V.hover,
      near = h == null ? span : Math.max(0.5, Math.abs(h)),
      only = h == null ? '' : h > 0 ? 'ask' : 'bid';
    put(
      $('#dpSpan'),
      SPANS.map(
        (s) =>
          `<button type="button" data-v="${s}" class="${s === span ? 'on' : ''}" aria-pressed="${s === span}">±${pc(s)}</button>`,
      ).join(''),
    );
    put(
      $('#dpSize'),
      SIZES.map(
        (s) =>
          `<button type="button" data-v="${s}" class="${s === V.size ? 'on' : ''}" aria-pressed="${s === V.size}">${usd(s).replace(/\.0+(?=[KM])/, '')}</button>`,
      ).join(''),
    );
    put($('#dpHead'), rankHead(V.size, V.by));
    if (!any) {
      put($('#dpSay'), 'Reading the books…');
      return;
    }
    drawDepth(c, m, span, { colors: venueInks(light()), css, hover: h, light: light() });
    const R = ranking(m, list, { span: near, size: V.size, by: V.by, only }),
      box = $('#dpRank');
    box._by = V.by;
    box._span = near;
    // under the pointer: how much stands between the price and there. Otherwise both sides against each other
    put($('#dpSay'), sayDepth(R, m, h));
    rankInto(box, R, { VN, vdot, size: V.size, still: h != null });
    for (const d of box.querySelectorAll('.rk-r')) d.classList.toggle('on', d.dataset.k === r.k);
    put(
      $('#dpNote'),
      h != null
        ? 'The ranking follows the pointer: one side, up to that price.'
        : 'Point at the picture to rank up to that price. Click a DEX to chart it.',
    );
  }
  if (UI.deep?.open) {
    S.deep = true;
    tv.classList.add('deep');
    el.hidden = false;
  }
  return { open, toggle: () => open(!S.deep), paint };
}
