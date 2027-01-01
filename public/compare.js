// The Compare page: where the same position costs least. One asset at a time as columns of light, a column for each DEX, then every asset as a table
// (matrix.js). It reads five ways: what $10K costs from opening to closing, the funding, the open interest, the volume, the price.
import { esc, usd, px, pct, rate, apr, cls } from './format.js';
import { figure, waiting } from './insight.js';
import { BAYER, cells as sheet, flute, rgb, shades } from './light.js';
import { poolImpact, fundingCut } from './fees.js';
import { LEFT, METRICS, cellTip, columns, cut, dollars, headOf, lineOf, rowOf, valueOf } from './matrix.js';

const CELL = 3,
  HOLD = [
    [1, '1 hour'],
    [24, '1 day'],
    [168, '1 week'],
  ],
  mid = (l) => {
    const s = [...l].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : null;
  };

/** What $10K costs on one market, from opening to closing, in dollars: the fee twice, the slippage (what the order book takes of $10K bought and sold once, read by the
 *  server: r.ten), the funding of now for as long as it is held. side: 1 long, −1 short · hours held · fee(r), borrow(r).
 *  from: at least this much, because nobody says what the size or the time costs there · thin: the book holds less than $10K */
export function costOf(r, side, hours, { fee, borrow }) {
  const f = fee(r);
  if (!(r.mid > 0) || !Number.isFinite(f)) return null;
  const pool = poolImpact(r.venue, r.base, 1e4),
    known = r.ten >= 0 ? r.ten : pool != null ? (2 * pool) / 1e4 : null,
    gap = known ?? r.spread ?? null,
    hr = r.rate1h,
    pays = hr == null ? null : borrow(r) ? Math.abs(hr) : hr * side + (side > 0 ? r.b1h || 0 : 0);
  const fees = 2 * f * 1e4,
    slip = gap == null ? null : gap * 1e4,
    fund = pays == null ? null : pays * fundingCut(r.venue, pays > 0) * hours * 1e4;
  return {
    v: fees + (slip || 0) + (fund || 0),
    fees,
    slip,
    fund,
    from: known == null || pays == null,
    thin: r.ten === -1,
  };
}

/** o: { $, putIn, putRows, UI, keepUI, list({ kind }) → the assets as figOf gives them, row(k), scope() → a group of DEXs, one of them or '', single() → the DEX picked alone, find() → the words searched, H (see matrix.js), logo(base), icon(venue), VN, ink(name), price(base), priceOf(r) → its price at this moment, levels() → [DEX, its usual distance] lowest first, coin(base) → /api/coins, ready(), openCoin, openChart(k), limit } */
export function createCompare(o) {
  const { $, putIn, UI, keepUI } = o,
    light = () => document.documentElement.dataset.theme === 'light';
  const st = {
    m: METRICS.some((x) => x[0] === UI.mx2) ? UI.mx2 : 'cost',
    side: UI.mxSide === -1 ? -1 : 1,
    h: HOLD.some((x) => x[0] === UI.mxHold) ? UI.mxHold : 24,
    b: UI.mxBase || 'BTC',
    own: UI.mxBase || 'BTC',
    kind: UI.mxKind || '',
    all: false,
    sort: { key: 'oi', dir: -1 },
    L: [],
    cols: [],
    C: [],
    at: null,
    raf: 0,
    G: null,
  };
  const cost = (r) => costOf(r, st.side, st.h, o.H),
    H = Object.create(o.H, { cost: { value: cost } }),
    long = () => (st.side > 0 ? 'long' : 'short'),
    held = () => ({ 1: 'an hour', 24: 'a day', 168: 'a week' })[st.h];

  // ---------- the top: one sentence, five figures, for the way it is read ----------
  const often = (l) => {
      const n = new Map();
      for (const v of l) if (v) n.set(v, (n.get(v) || 0) + 1);
      return [...n].sort((a, b) => b[1] - a[1]);
    },
    asset = (l, b, under) => figure(l, b ? esc(b) : '--', under, '', '', b ? `data-b="${esc(b)}"` : ''),
    dex = (v) => `<span class="cx-d">${o.icon(v)}${esc(o.VN(v))}</span>`;
  function band(L) {
    const N = L.length;
    if (!N)
      return putIn(
        $('#cxSum'),
        waiting(
          'Reading every DEX…',
          'The same asset, side by side.',
          {
            cost: [
              'On its cheapest DEX',
              'On its largest DEX',
              'Saves the most',
              'Paid to hold',
              'Also often cheapest',
            ],
            fund: ['Widest gap', 'Longs pay', 'Shorts pay', 'Highest most often', 'Lowest most often'],
            px: ['Something left', 'The most left', 'Usually the lowest', 'Usually the highest', 'Compared'],
          }[st.m],
        ),
      );
    let h1, p, F;
    if (st.m === 'cost') {
      const ok = L.filter((x) => x.best),
        won = often(ok.map((x) => x.best.v)),
        [v, n] = won[0] || [],
        other = ok.filter((x) => x.big && x.big.v !== x.best.v),
        save = other
          .filter((x) => x.end != null && x.f.oi >= 1e6 && x.best.r.oi >= 1e5)
          .sort((a, b) => b.end - a.end)[0],
        paid = ok.filter((x) => x.best.c.v < 0),
        most = paid.filter((x) => x.best.r.oi >= 1e5).sort((a, b) => a.best.c.v - b.best.c.v)[0],
        both = ok.filter((x) => x.end != null),
        at = mid(both.map((x) => x.best.c.v)),
        big = mid(both.map((x) => x.big.c.v));
      const own = o.single(),
        mine = own ? won.find((w) => w[0] === own)?.[1] || 0 : 0;
      h1 = own
        ? `${esc(o.VN(own))} is the cheapest for ${mine} of its ${N} assets.`
        : v
          ? `${esc(o.VN(v))} is the cheapest for ${n} of ${ok.length} assets.`
          : 'No cost is known yet.';
      p = `A $10K ${long()} held ${held()}: fees both ways, slippage, and funding at its rate of now. For ${other.length} assets, the cheapest DEX is not the largest one.`;
      F = [
        figure('On its cheapest DEX', dollars(at), 'a typical asset'),
        figure('On its largest DEX', dollars(big), 'the same position'),
        asset('Saves the most', save?.base, save ? `${dollars(save.end)} less on ${esc(o.VN(save.best.v))}` : ''),
        figure(
          'Paid to hold',
          `${paid.length}<small>assets</small>`,
          most ? `${esc(most.base)} brings ${dollars(-most.best.c.v)}` : 'none right now',
          '',
          '',
          most ? `data-b="${esc(most.base)}"` : '',
        ),
        figure('Also often cheapest', won[1] ? dex(won[1][0]) : '--', won[1] ? `for ${won[1][1]} assets` : ''),
      ];
    } else if (st.m === 'fund') {
      const ok = L.filter((x) => x.end != null),
        w = ok.filter((x) => x.f.oi >= 1e6 && x.loOi >= 1e5 && x.hiOi >= 1e5).sort((a, b) => b.end - a.end)[0],
        hi = often(ok.map((x) => x.hi))[0],
        lo = often(ok.map((x) => x.lo))[0],
        up = L.filter((x) => x.all > 0).length,
        dn = L.filter((x) => x.all < 0).length,
        gap = mid(ok.map((x) => x.end));
      h1 = `The same position pays ${apr(gap).replace('+', '')} a year more on one DEX than on another.`;
      p = 'For a typical asset, between its highest and its lowest funding.';
      F = [
        asset('Widest gap', w?.base, w ? `${apr(w.end).replace('+', '')} a year apart` : ''),
        figure('Longs pay', `${up}<small>of ${N}</small>`, 'assets'),
        figure('Shorts pay', `${dn}<small>of ${N}</small>`, 'assets'),
        figure('Highest most often', hi ? dex(hi[0]) : '--', hi ? `${hi[1]} assets` : ''),
        figure('Lowest most often', lo ? dex(lo[0]) : '--', lo ? `${lo[1]} assets` : ''),
      ];
    } else if (st.m === 'oi' || st.m === 'vol') {
      const by = new Map();
      let all = 0;
      for (const x of L)
        for (const [v, n] of x.v) {
          by.set(v, (by.get(v) || 0) + n);
          all += n;
        }
      const top = [...by].sort((a, b) => b[1] - a[1]),
        one = L.filter((x) => x.v.size && Math.max(...x.v.values()) > x.all * 0.5).length,
        first = top[0];
      h1 = first
        ? `${esc(o.VN(first[0]))} ${st.m === 'oi' ? 'holds' : 'trades'} ${Math.round((first[1] / all) * 100)}% of ${st.m === 'oi' ? 'what is open' : 'the dollars of the day'}.`
        : '';
      p = `${one} of ${N} assets have more than half of ${st.m === 'oi' ? 'their open interest' : 'their volume'} on a single DEX.`;
      F = top
        .slice(1, 6)
        .map(([v, n]) => figure(esc(o.VN(v)), `${((n / all) * 100).toFixed(n / all < 0.095 ? 1 : 0)}%`, usd(n)));
    } else {
      const ok = L.filter((x) => x.raw != null),
        left = ok.filter((x) => x.end >= LEFT),
        w = left.filter((x) => Math.min(x.buyOi, x.sellOi) >= 1e5).sort((a, b) => b.end - a.end)[0],
        lv = o.levels(),
        usual = (g) =>
          `${o.H.gapText(g).replace('+', '').replace('-', '').replace('−', '')} ${g < 0 ? 'under' : 'above'} Hyperliquid`,
        m = mid(ok.map((x) => Math.max(0, x.raw)));
      h1 = `A typical asset is ${pct(m).replace('+', '')} cheaper on one DEX than on another.`;
      p =
        'Each DEX has a usual gap to Hyperliquid: some quote in USDT, others in dollars. What counts is how far a price is from it.';
      F = [
        figure('Something left', `${left.length}<small>of ${ok.length}</small>`, 'once opened and closed'),
        asset(
          'The most left',
          w?.base,
          w ? `${pct(w.end).replace('+', '')}: buy on ${esc(o.VN(w.buy))}, sell on ${esc(o.VN(w.sell))}` : '',
        ),
        figure(
          'Usually the lowest',
          lv[0] ? dex(lv[0][0]) : '--',
          lv[0] ? usual(lv[0][1]) : '',
          'Its middle distance from Hyperliquid over its coins: the unit it quotes in, not a discount',
        ),
        figure(
          'Usually the highest',
          lv.length > 1 ? dex(lv.at(-1)[0]) : '--',
          lv.length > 1 ? usual(lv.at(-1)[1]) : '',
          'Its middle distance from Hyperliquid over its coins: the unit it quotes in, not a premium',
        ),
        figure('Compared', ok.length, 'assets on two DEXs or more'),
      ];
    }
    putIn($('#cxSum'), `<div class="sm-h"><h1>${h1}</h1><p>${p}</p></div>${F.join('')}`);
  }

  // ---------- one asset, a column for each DEX ----------
  const line = () => st.L.find((x) => x.base === st.b) || null,
    mark = (r) => st.L.find((x) => x.base === r.base)?.c?.get(r.venue) || cost(r);
  /** what stands in the picture: { v venue, r, up: the parts over the line [[dollars or rate, ink, light]], dn: under it, say: over the column, sub: under its name, best } */
  function build(x) {
    const out = [];
    for (const [v, r] of x.by) {
      if (st.m === 'cost') {
        const c = x.c.get(v);
        if (!c) continue;
        out.push({
          v,
          r,
          c,
          n: c.v,
          last: c.from || c.thin || c.far || c.old,
          up: [
            [c.fees, '--fg', 2.05],
            [c.slip || 0, '--fg', 4.6],
            [Math.max(0, c.fund || 0), '--pay-l', 3.9],
          ],
          dn: [[Math.max(0, -(c.fund || 0)), '--pay-s', 3.9]],
          say: `${c.from ? '≥ ' : ''}${dollars(c.v)}`,
          sub: !c.from
            ? `$${cut(r.oi)}`
            : c.fund != null
              ? 'plus slippage'
              : c.slip != null
                ? 'plus funding'
                : 'fees only', // what is missing from "at least"
          of: c.from ? '' : ' open',
        });
      } else {
        const n = x.v.get(v);
        if (n == null) continue;
        if (st.m === 'fund') {
          const both = o.H.borrow(r);
          out.push({
            v,
            r,
            n,
            last: both,
            up: [[Math.max(0, n), both ? '--fg' : '--pay-l', both ? 2.4 : 3.8]],
            dn: [[Math.max(0, -n), '--pay-s', 3.8]],
            say: rate(n),
            sub: both ? 'both sides pay' : `${dollars(Math.abs(n) * 24e4)} a day`,
          });
        } else if (st.m === 'px') {
          // the real gap, and a mark where this DEX usually stands
          const lead = r === o.H.ref(x.f),
            g = lead ? 0 : (o.H.raw(r) ?? n),
            lv = lead ? null : o.H.level(r),
            ink = v === x.buy ? '--up' : v === x.sell ? '--dn' : '--fg';
          out.push({
            v,
            r,
            n: g,
            off: lv == null ? null : n,
            tick: lv,
            pale: !lead && lv == null,
            up: [[Math.max(0, g), ink, 3.6]],
            dn: [[Math.max(0, -g), ink, 3.6]],
            say: lead ? px(o.priceOf(r)) : o.H.gapText(g, ' bps'),
            sub: lead ? 'the price followed' : lv == null ? 'usual not known' : `usually ${o.H.gapText(lv, '')}`,
          });
        } else out.push({ v, r, n, up: [[n, '--fg', 3.8]], dn: [], say: `$${cut(n)}`, sub: share(n / x.all) });
      }
    }
    const asc = st.m === 'cost' || st.m === 'px';
    out.sort((a, b) => (a.last || false) - (b.last || false) || (asc ? a.n - b.n : b.n - a.n));
    for (const c of out)
      c.best = st.m === 'cost' ? c.v === x.best?.v : st.m === 'px' ? c.v === x.buy || c.v === x.sell : c === out[0];
    return out;
  }
  const share = (s) => (s < 5e-4 ? 'under 0.1%' : `${(s * 100).toFixed(s < 0.095 ? 1 : 0)}%`),
    pals = new Map(),
    pal = (name) => {
      const k = `${name}${light()}`;
      return pals.get(k) || (pals.set(k, shades(rgb(o.ink(name)), light())), pals.get(k));
    };
  function draw() {
    st.raf = 0;
    const box = $('#cxAir'),
      C = st.C;
    if (!box.clientWidth || !C.length) return;
    const w = Math.floor(box.clientWidth / CELL),
      h = Math.floor(box.clientHeight / CELL);
    if (w < 20 || h < 10) return;
    const S = sheet(box.firstElementChild, w, h, CELL);
    S.px.fill(0);
    const n = C.length,
      slot = Math.min(76, w / n),
      ribs = slot > 60 ? 6 : slot > 44 ? 5 : slot > 34 ? 4 : slot > 22 ? 3 : 2,
      cw = Math.max(5, Math.round((slot * 0.62) / ribs) * ribs),
      sum = (l) => l.reduce((a, x) => a + x[0], 0),
      top = Math.max(1e-12, ...C.map((c) => Math.max(sum(c.up), c.tick || 0))),
      low = Math.max(0, ...C.map((c) => Math.max(sum(c.dn), -(c.tick || 0)))),
      head = 8,
      foot = low ? 8 : 1,
      room = h - head - foot,
      k = room / (top + low),
      zero = Math.round(head + top * k),
      grey = pal('--fg');
    const put = (x, y, l, p) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const q = (l | 0) + (l % 1 > BAYER[((y & 7) << 3) + (x & 7)] ? 1 : 0);
      if (q > 0) S.px[y * w + x] = p[Math.min(4, q)];
    };
    for (let x = 0; x < Math.min(w, Math.round(slot * n)); x += 2) S.px[Math.min(h - 1, zero) * w + x] = grey[1];
    C.forEach((c, i) => {
      const x0 = Math.round(i * slot + (slot - cw) / 2),
        on = st.at == null ? (c.best ? 1.05 : c.last || c.pale ? 0.5 : 0.8) : st.at === i ? 1.1 : 0.5,
        part = (from, to, ink, l, dir) => {
          const len = to - from;
          if (len < 0.35) return;
          const p = pal(ink),
            a = Math.round(from) + (from > 0 && len > 1.6 ? 1 : 0),
            b = Math.max(a + 1, Math.round(to));
          for (let d = a; d < b; d++)
            for (let x = 0; x < cw; x++)
              put(
                x0 + x,
                dir > 0 ? zero - 1 - d : zero + 1 + d,
                l *
                  on *
                  flute(((x % (cw / ribs)) + 0.5) / (cw / ribs), cw / ribs) *
                  (0.5 + 0.5 * Math.exp(-(b - 1 - d) / (2 + len * 0.4))),
                p,
              );
        };
      let y = 0;
      for (const [v, ink, l] of c.up) {
        part(y, y + v * k, ink, l, 1);
        y += v * k;
      }
      c.top = zero - y;
      y = 0;
      for (const [v, ink, l] of c.dn) {
        part(y, y + v * k, ink, l, -1);
        y += v * k;
      }
      c.bot = zero + 1 + y;
      if (c.tick != null) {
        // where this DEX usually stands: a white line, wider than the bar, cut out of it
        const d = Math.round(Math.abs(c.tick) * k),
          ty = c.tick > 0 ? zero - 1 - d : zero + 1 + d;
        for (let x = x0 - 3; x < x0 + cw + 3; x++) {
          if (x < 0 || x >= w) continue;
          for (const e of [-1, 1]) if (ty + e !== zero && ty + e >= 0 && ty + e < h) S.px[(ty + e) * w + x] = 0;
          if (ty >= 0 && ty < h) S.px[ty * w + x] = grey[4];
        }
        // the figure stays at the end of its bar when the line leaves it room, else it goes past the line
        if (c.tick > 0 && c.top - ty < 8) c.top = Math.min(c.top, ty);
        if (c.tick < 0 && ty - c.bot < 8) c.bot = Math.max(c.bot, ty + 1);
      }
    });
    S.show();
    st.G = { slot: slot * CELL, n };
    putIn(
      $('#cxSay'),
      C.map((c, i) => {
        const only = !(sum(c.up) > 0) && sum(c.dn) > 0,
          y = only ? c.bot * CELL + 3 : c.top * CELL - 20;
        return `<span class="${c.best ? 'on' : ''}${c.last || c.pale ? ' low' : ''}" style="left:${((i + 0.5) * slot * CELL).toFixed(0)}px;top:${y.toFixed(0)}px">${esc(c.say)}</span>`;
      }).join(''),
    );
    putIn(
      $('#cxNames'),
      C.map(
        (c, i) =>
          `<button type="button" data-k="${esc(c.r.k)}" class="${c.best ? 'on' : ''}" aria-label="${esc(o.VN(c.v))}" style="left:${(i * slot * CELL).toFixed(0)}px;width:${(slot * CELL).toFixed(0)}px"><span>${o.icon(c.v)}<b>${esc(o.VN(c.v))}</b></span><small>${esc(c.sub)}${c.of ? `<i>${c.of}</i>` : ''}</small></button>`,
      ).join(''),
    );
    $('#cxP').style.setProperty('--slot', `${(slot * CELL).toFixed(0)}px`);
    $('#cxP').classList.toggle('tight', slot * CELL < 88);
    $('#cxP').classList.toggle('mini', slot * CELL < 64); // no room for a name: its logo alone
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  function said() {
    const x = line(),
      el = $('#cxHv'),
      c = st.at != null && st.C[st.at];
    if (!x) return putIn(el, '');
    if (!c) return putIn(el, legend());
    const r = c.r,
      name = `<b class="w">${esc(o.VN(c.v))}</b>`;
    putIn(
      el,
      st.m === 'cost'
        ? `${name}${c.c.old ? '<span>not answering now</span>' : c.c.thin ? '<span>less than $10K in its book</span>' : c.c.far ? '<span>its price is 2% off</span>' : ''}<span>fees <b>${dollars(c.c.fees)}</b></span><span>slippage <b>${dollars(c.c.slip)}</b></span><span>funding <b>${c.c.fund < 0 ? `brings ${dollars(-c.c.fund)}` : dollars(c.c.fund)}</b></span>`
        : st.m === 'fund'
          ? `${name}<span><b>${rate(c.n)}</b> ${o.H.per}</span><span><b>${apr(c.n)}</b> a year</span>`
          : st.m === 'px'
            ? `${name}<span><b>${px(o.priceOf(r))}</b></span><span>${r === o.H.ref(x.f) ? 'the price followed' : c.off == null ? 'too few assets there to know its usual gap' : Math.abs(c.off) < 5e-6 ? 'at its usual gap' : `<b>${o.H.gapText(Math.abs(c.off), ' bps').replace('+', '')}</b> ${c.off < 0 ? 'cheaper' : 'dearer'} than usual`}</span>`
            : `${name}<span><b>${usd(c.n)}</b></span><span><b>${c.sub}</b> of the asset</span>`,
    );
  }
  const legend = () =>
    st.m === 'cost'
      ? `<span class="cx-l"><i class="f"></i>fees<i class="s"></i>slippage<i class="p"></i>funding paid<i class="g"></i>funding received</span>`
      : st.m === 'fund'
        ? `<span class="cx-l"><i class="p"></i>longs pay<i class="g"></i>shorts pay${st.C.some((c) => c.last) ? '<i class="f"></i>both sides pay' : ''}</span>`
        : st.m === 'px'
          ? `<span class="cx-l"><i class="u"></i>its usual gap${line()?.buy ? '<i class="b"></i>best to buy<i class="d"></i>best to sell' : ''}</span>`
          : '';
  function one() {
    const x = line();
    $('#cxP').hidden = !x;
    if (!x) return;
    st.C = build(x);
    const c = o.coin(x.base),
      F = x.f,
      now = o.price(x.base),
      first = st.C[0],
      last = st.C.filter((q) => !q.last).at(-1),
      b = x.best,
      name = (v) => esc(o.VN(v));
    putIn(
      $('#cxName'),
      `${o.logo(x.base)}<b>${esc(x.base)}</b><span>${now ? px(now) : ''}</span>${c?.ch24 != null || F.ch24 != null ? `<i class="${cls(F.ch24 ?? c.ch24)}">${pct(F.ch24 ?? c.ch24)}</i>` : ''}`,
    );
    // the title of the picture: first what its figures are, then what they say
    const most = x.big?.v === b?.v ? ', its largest' : '',
      sum = (v) => `<b>${dollars(Math.abs(v))}</b>`;
    let s = '';
    if (st.m === 'cost') {
      const other =
          x.big && x.big.v !== b?.v && !x.big.c.from ? { v: x.big.v, n: x.big.c.v, tail: ', its largest' } : last,
        verb = (v) => (v < 0 ? 'earns' : 'costs');
      s = !b
        ? `No DEX says enough to know what a $10K ${long()} costs`
        : `A $10K ${long()} held ${held()} ${verb(b.c.v)} ${sum(b.c.v)} on ${name(b.v)}${most}${other && other.v !== b.v ? `, ${verb(other.n) === verb(b.c.v) ? '' : `${verb(other.n)} `}${sum(other.n)} on ${name(other.v)}${other.tail || ''}` : ''}`;
    } else if (st.m === 'fund') {
      const l = st.C.filter((c) => !c.last),
        lo = l.at(-1),
        verb = (v) => (v < 0 ? 'earns' : 'pays');
      s = !l.length
        ? ''
        : `Funding ${o.H.per}. A $10K long ${verb(l[0].n)} ${sum(l[0].n * 24e4)} a day on ${name(l[0].v)}${l.length > 1 ? `, ${verb(lo.n) === verb(l[0].n) ? '' : `${verb(lo.n)} `}${sum(lo.n * 24e4)} on ${name(lo.v)}` : ''}`;
    } else if (st.m === 'px')
      s =
        x.raw == null
          ? ''
          : `Price gap to ${name(o.H.ref(F).venue)}. ${
              x.end >= LEFT
                ? `Buy on <b>${name(x.buy)}</b>, sell on <b>${name(x.sell)}</b>: <b>${pct(x.end).replace('+', '')}</b> left after fees, if both go back to usual`
                : 'No DEX is far enough from its usual gap to pay the fees'
            }`;
    else
      s = first
        ? `<b>${usd(x.all)}</b> ${st.m === 'oi' ? 'open' : 'traded in 24 hours'} on ${st.C.length} DEXs, <b>${first.sub}</b> of it on ${name(first.v)}`
        : '';
    putIn($('#cxOne'), s);
    putIn($('#cxPage'), `${esc(x.base)}'s page`);
    said();
    wake();
    rows(x);
  }
  /** a phone has no room for fifteen columns: the same as lines */
  function rows(x) {
    if (innerWidth > 760) return putIn($('#cxRows'), '');
    const sum = (l) => l.reduce((a, p) => a + p[0], 0),
      low = Math.max(0, ...st.C.map((c) => Math.max(sum(c.dn), -(c.tick || 0)))),
      all = Math.max(1e-12, low + Math.max(...st.C.map((c) => Math.max(sum(c.up), c.tick || 0)))),
      w = (v) => `width:${((v / all) * 100).toFixed(1)}%`; // what is received stands left of zero
    putIn(
      $('#cxRows'),
      st.C.map(
        (c) =>
          `<button type="button" class="cx-r${c.best ? ' on' : ''}${c.last || c.pale ? ' low' : ''}" data-k="${esc(c.r.k)}">${o.icon(c.v)}<span>${esc(o.VN(c.v))}</span><i>${c.tick != null ? `<em style="left:${(((low + c.tick) / all) * 100).toFixed(1)}%"></em>` : ''}${low > 0 ? `<s style="${w(low - sum(c.dn))}"></s>` : ''}${[...c.dn, ...c.up].map(([v, ink, l]) => (v > 0 ? `<u style="${w(v)};background:var(${ink});opacity:${l < 3 ? 0.36 : 1}"></u>` : '')).join('')}</i><b>${esc(c.say)}</b></button>`,
      ).join(''),
    );
  }

  // ---------- every asset ----------
  function table(L) {
    const scope = o.scope(),
      q = o.find(),
      oi = {};
    for (const x of L)
      for (const [v, r] of x.by) if (st.m === 'cost' ? x.c.get(v) : x.v.has(v)) oi[v] = (oi[v] || 0) + (r.oi || 0);
    const w = $('#mxCard').clientWidth,
      { cols, of } = columns({
        scope,
        metric: st.m,
        width: w - (w < 700 ? (st.m === 'cost' ? w : 196) : st.m === 'cost' ? 430 : 316),
        oi,
        min: w < 700 && st.m === 'cost' ? 0 : 3,
      }),
      s = st.sort,
      sorted = s.key && s.key !== 'oi' && !(s.key.startsWith('v:') && !cols.includes(s.key.slice(2)));
    let R = L;
    if (sorted)
      R = [...L].sort((a, b) => {
        const x = valueOf(a, s.key, H),
          y = valueOf(b, s.key, H);
        return x == null
          ? y == null
            ? 0
            : 1
          : y == null
            ? -1
            : s.dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
      });
    const n = st.all || q ? R.length : Math.min(R.length, o.limit || 60);
    st.cols = cols;
    $('#assetTable').dataset.m = st.m;
    putIn($('#assetHead'), headOf(cols, st.m, sorted ? s : {}, H));
    o.putRows(
      $('#assetBody'),
      n
        ? R.slice(0, n).map((x) => rowOf(x, cols, st.m, H, x.base === st.b))
        : [
            `<tr class="empty"><td colspan="${cols.length + 4}">${!o.ready() ? 'Reading every DEX…' : q ? `Nothing matches “${esc(q)}”.` : 'No asset trades on two of these DEXs.'}</td></tr>`,
          ],
    );
    const m = $('#mxMore');
    m.hidden = !!q || R.length <= (o.limit || 60) + 5;
    m.querySelector('span').textContent = st.all ? 'Show fewer' : `Show all ${R.length} assets`;
    // what the figures of the table are, said once above them
    const what = {
      cost: `In dollars, for the same $10K ${long()}`,
      fund: `<i class="p"></i>more than the standard rate<i class="g"></i>shorts pay`,
      oi: 'In dollars. The brighter, the larger the share of the asset',
      vol: 'In dollars. The brighter, the larger the share of the asset',
      px: `In bps (0.01%), beyond the usual gap of each DEX<i class="b"></i>best to buy<i class="d"></i>best to sell`,
    }[st.m];
    putIn(
      $('#cxFit'),
      `<span class="cx-l">${what}</span>${cols.length && cols.length < of ? `<span>${cols.length} of ${of} DEXs fit here</span>` : ''}`,
    );
  }
  function paint() {
    if ($('#view-assets').hidden) return;
    const L = (st.L = o.list(st).map((f) => lineOf(f, f.rs, st.m, H)));
    const was = st.b;
    st.b = L.some((x) => x.base === st.own) ? st.own : L[0]?.base;
    if (st.b !== was) st.at = null;
    band(L);
    one();
    table(L);
  }

  // ---------- what can be clicked ----------
  function segs() {
    for (const [id, v] of [
      ['#mxMetric', st.m],
      ['#mxSide', String(st.side)],
      ['#mxHold', String(st.h)],
      ['#mxKind', st.kind],
    ])
      for (const b of document.querySelectorAll(`${id} button`)) {
        b.classList.toggle('on', b.dataset.v === v);
        b.setAttribute('aria-pressed', String(b.dataset.v === v));
      }
    let any = false;
    for (const x of document.querySelectorAll('.cx-o')) {
      x.hidden = !x.dataset.for.split(' ').includes(st.m);
      any ||= !x.hidden;
    }
    $('.cx-f .vr').hidden = !any;
  }
  const seg = (id, set) =>
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      set(b.dataset.v);
      st.at = null;
      segs();
      paint();
    });
  seg('#mxMetric', (v) => {
    st.m = v;
    st.sort = { key: 'oi', dir: -1 };
    keepUI('mx2', v);
  });
  seg('#mxSide', (v) => {
    st.side = +v;
    keepUI('mxSide', st.side);
  });
  seg('#mxHold', (v) => {
    st.h = +v;
    keepUI('mxHold', st.h);
  });
  seg('#mxKind', (v) => {
    st.kind = v;
    keepUI('mxKind', v);
  });
  const pick = (b) => {
    st.b = st.own = b;
    st.at = null;
    keepUI('mxBase', b);
    one();
    for (const t of document.querySelectorAll('#assetBody tr[data-b]')) t.classList.toggle('on', t.dataset.b === b);
  };
  $('#cxSum').addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]');
    if (b) pick(b.dataset.b);
  });
  $('#assetTable').addEventListener('click', (e) => {
    const th = e.target.closest('th[data-s]');
    if (th) {
      const k = th.dataset.s,
        first = k === 'base' || k === 'best' || (st.m === 'cost' && k !== 'end') ? 1 : -1;
      if (st.sort.key !== k) st.sort = { key: k, dir: first };
      else if (st.sort.dir === first) st.sort.dir = -first;
      else st.sort = { key: 'oi', dir: -1 };
      return paint();
    }
    if (e.target.closest('.star')) return;
    const tr = e.target.closest('tr[data-b]');
    if (!tr) return;
    pick(tr.dataset.b);
    const k = e.target.closest('td[data-m]')?.dataset.m,
      i = k ? st.C.findIndex((c) => c.r.k === k) : -1;
    if (i >= 0) {
      st.at = i;
      said();
      wake();
    }
    const p = $('#cxP'),
      b = p.getBoundingClientRect();
    if (b.top < 0) p.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  // what the pointer is on: its market in words, and the name of its column lit
  $('#assetTable').addEventListener(
    'mouseover',
    (e) => {
      const td = e.target.closest('td'),
        r = td?.dataset.m && o.row(td.dataset.m);
      if (r) td.dataset.tip = cellTip(r, H, st.m === 'cost' ? mark(r) : null);
      const i = td ? [...td.parentNode.children].indexOf(td) : -1;
      $('#assetHead tr:last-child')
        ?.querySelectorAll('th')
        .forEach((h, j) => h.classList.toggle('at', j === i && i > 0));
    },
    true,
  );
  $('#assetTable').addEventListener('mouseleave', () => {
    for (const h of document.querySelectorAll('#assetHead .at')) h.classList.remove('at');
  });
  for (const id of ['#cxNames', '#cxRows'])
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (b) o.openChart(b.dataset.k);
    });
  $('#cxP').addEventListener('click', (e) => {
    const a = e.target.closest('[data-do]')?.dataset.do;
    if (a === 'open') o.openCoin(st.b, st.m === 'cost' ? { long: st.side > 0, h: st.h } : null);
  });
  {
    const at = (e) => {
        const G = st.G;
        if (!G) return;
        const b = $('#cxAir').getBoundingClientRect(),
          i = Math.floor((e.clientX - b.left) / G.slot),
          v = i < 0 || i >= G.n ? null : i;
        if (v !== st.at) {
          st.at = v;
          said();
          wake();
        }
      },
      off = () => {
        if (st.at != null) {
          st.at = null;
          said();
          wake();
        }
      };
    for (const id of ['#cxAir', '#cxNames']) {
      $(id).addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'touch') at(e);
      });
      $(id).addEventListener('pointerdown', at);
      $(id).addEventListener('pointerleave', off);
    }
    $('#cxAir').addEventListener('click', () => {
      const c = st.C[st.at];
      if (c) o.openChart(c.r.k);
    });
  }
  $('#mxMore').addEventListener('click', () => {
    st.all = !st.all;
    paint();
    if (!st.all) $('#mxCard').scrollTop = 0;
  });
  new ResizeObserver(() => wake()).observe($('#cxAir'));
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  segs();
  return {
    paint,
    pick,
    /** for the share image: the asset picked, a line for each DEX, in the order of the page */
    told() {
      const x = line();
      if (!x || !st.C.length) return null;
      // only the costs that are whole and of now: an image has no room to say why another is not
      const L = st.m === 'cost' ? st.C.filter((c) => !c.last) : st.C,
        out = st.C.length - L.length;
      if (!L.length) return null;
      const name = (c) => [o.VN(c.v)],
        none = (v, f) => [v == null ? '--' : f(v)],
        [cols, rows, title] = {
          cost: [
            [
              ['DEX', 24],
              ['Fees', 15],
              ['Slippage', 15],
              ['Funding', 15],
              ['Total', 18],
            ],
            (c) => [
              name(c),
              none(c.c.fees, dollars),
              none(c.c.slip, dollars),
              none(c.c.fund, dollars),
              [dollars(c.c.v)],
            ],
            `What a $10K ${x.base} ${long()} held ${held()} costs`,
          ],
          fund: [
            [
              ['DEX', 24],
              [`Funding ${o.H.per}`, 20],
              ['A $10K long pays a day', 26],
            ],
            (c) => [name(c), [rate(c.n)], [dollars(c.n * 24e4)]],
            `${x.base} funding on each DEX`,
          ],
          px: [
            [
              ['DEX', 24],
              ['Price', 20],
              [`Against ${o.VN(o.H.ref(x.f).venue)}`, 26],
            ],
            (c) => [name(c), [px(o.priceOf(c.r))], [c.r === o.H.ref(x.f) ? 'reference' : c.say]],
            `${x.base} price on each DEX`,
          ],
          oi: [
            [
              ['DEX', 24],
              ['Open interest', 22],
              ['Share', 14],
            ],
            (c) => [name(c), [usd(c.n)], [c.sub]],
            `Where ${x.base} is open`,
          ],
          vol: [
            [
              ['DEX', 24],
              ['Volume, 24h', 22],
              ['Share', 14],
            ],
            (c) => [name(c), [usd(c.n)], [c.sub]],
            `Where ${x.base} trades`,
          ],
        }[st.m];
      return {
        base: x.base,
        title,
        sub:
          st.m === 'cost'
            ? 'Fees both ways, slippage, and funding at its rate of now. The lowest first' +
              (out ? `. ${out} DEX${out > 1 ? 's' : ''} left out: no full cost now` : '')
            : 'Now, DEX by DEX',
        cols,
        rows: L.map(rows),
      };
    },
    get metric() {
      return st.m;
    },
    H,
  };
}
