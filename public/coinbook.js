// The merged order book on screen: the depth picture and the cost of a trade on a coin's page, and the ladder on Chart when
// "All venues" is picked. Venues that stream their book arrive through the page's own stream, only while it is on screen;
// a book that does not come by itself is asked for every four seconds.
import {
  merge,
  ladder,
  plan,
  within,
  autoSpan,
  drawDepth,
  fill,
  pc,
  pcCol,
  SPANS,
  mainOf,
  tickOf,
  stepsOf,
  decsOf,
} from '/depth.js';
import { ranking, sayDepth, rankChips } from '/deep.js';
import { ic } from '/icons.js';
import { usd, px, gapText, VENUE_COLOR, venueInks, noBook, noBookSays, esc } from '/format.js';
import { poolImpact, fundingCut } from '/fees.js';
import { liqDist, worstMoves, shareHit } from '/risk.js';
import { arrow } from '/out.js';

const SIZES = [1e3, 1e4, 1e5, 1e6],
  HOLD = [
    [1, '1h'],
    [8, '8h'],
    [24, '1 day'],
    [168, '1 week'],
  ],
  STEPS = [0.5, 1, 2, 5, 10, 20],
  LEV = [2, 3, 5, 10, 20, 50];
const SHOWN = 8; // venues in the cost table before you ask for all of them
/** a market whose price is far from the leading one's, in words */
export const farSays = (g) =>
  `Its price is ${gapText(Math.abs(g)).replace('+', '')} ${g > 0 ? 'above' : 'below'} the leading market. This far apart, deposits are usually closed on one of the two`;
const usdRound = (v) => (v >= 1e4 ? Math.round(v / 1e3) * 1e3 : v);
const short = (v) => usd(v).replace(/\.0+(?=[KMB]|$)/, '');
const money = (v, sign) => {
  const a = Math.abs(v),
    s = a >= 1e4 ? usd(a) : a >= 100 ? `$${Math.round(a).toLocaleString('en-US')}` : `$${a.toFixed(2)}`;
  return `${a < 0.005 ? '' : v < 0 ? '−' : sign ? '+' : ''}${s}`;
};
/** "10k", "1.5m", "$10,000" → a number of dollars */
export const parseUsd = (t) => {
  const m = /^\$?\s*([\d\s,.']+?)\s*([km])?\s*\$?$/i.exec(String(t).trim());
  if (!m) return NaN;
  let n = m[1].replace(/[\s']/g, '');
  n = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replace(/,/g, '') : n.replace(',', '.');
  const v = Number(n) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1);
  return v > 0 ? v : NaN;
};

export function createBooks({
  S,
  VN,
  vdot,
  far = () => null,
  coinRows,
  venueMeta,
  isBorrow,
  css,
  UI,
  keepUI,
  fee,
  ownFee,
  setFee,
  openChart,
  openDeep,
  focus,
}) {
  const $ = (s, el = document) => el.querySelector(s),
    asked = new Map(),
    light = () => document.documentElement.dataset.theme === 'light';
  const put = (el, html) => {
    if (el._h !== html) {
      el._h = html;
      el.innerHTML = html;
    }
  };
  const hasBook = (r) => !!venueMeta(r.venue)?.covers?.book,
    keys = (base) =>
      base
        ? coinRows(base)
            .filter(hasBook)
            .map((r) => r.k)
        : [];
  const list = (base, rows = coinRows(base), size = P.usd) =>
    rows.map((r) => {
      const b = S.books.get(r.k);
      return {
        venue: r.venue,
        k: r.k,
        fee: r.fee,
        hasBook: hasBook(r),
        book: b,
        at: b?.at,
        rate: r.rate1h,
        shortRate: isBorrow(r) ? (r.pool?.shortBorrow ?? null) : undefined,
        impact: poolImpact(r.venue, r.base, size) ?? quoted(r, size),
        group: r.group,
        cap: r.maxLev || null,
        px: r.mid,
        far: far(r),
      };
    });
  /** a market maker that answers each order: what its own quotes say of $10K, in basis points each way, as Compare reads it. Nothing for another size */
  const quoted = (r, size) =>
    noBook(r.venue) === 'quotes' && size === 1e4 && Number.isFinite(r.ten) && r.ten >= 0 ? r.ten * 5e3 : null;
  // each DEX says what a trade costs market by market; the figures of Solana's are in fees.js
  const feesOf = (all) => {
    const own = new Map(all.map((x) => [x.venue, x.fee]));
    return (v) => fee(v, all[0]?.group, own.get(v));
  };
  // a book that has not arrived by itself in the last four seconds (ten outside Solana: nothing moved there) is asked for, one request at a time per market
  function keep(base, every = 4000, rows = coinRows(base)) {
    const now = Date.now();
    for (const r of rows) {
      const wait = r.x ? Math.max(every, 10_000) : every;
      if (!hasBook(r)) continue;
      const b = S.books.get(r.k),
        q = asked.get(r.k) || 0;
      if ((b?.at && now - b.at < wait) || now - q < wait) continue;
      asked.set(r.k, now);
      fetch(`/api/book?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}`)
        .then((x) => x.json())
        .then((d) => {
          if (d?.bids?.length && !(S.books.get(r.k)?.at > now)) {
            S.putBook(r.k, { k: r.k, ...d });
            Q.at = 0;
            S.bookCame?.(r.base);
          }
        })
        .catch(() => {});
    }
  }
  const parts = (by) => {
    const l = Object.entries(by).sort((a, b) => b[1] - a[1]),
      rest = l.slice(5);
    return (
      l
        .slice(0, 5)
        .map(([v, u]) => `${VN(v)} ${usd(u)}`)
        .join(', ') + (rest.length ? `, ${rest.length} others ${usd(rest.reduce((s, x) => s + x[1], 0))}` : '')
    );
  };

  // ---------- a coin's page ----------
  const P = { long: true, usd: 1e4, h: 24, lev: 10, ...(UI.plan || {}) },
    D = { base: null, span: 0, picked: false, hover: null, seen: false };
  const save = () => keepUI('plan', { long: P.long, usd: P.usd, h: P.h, lev: P.lev }),
    feePct = () => (ownFee() == null ? '' : +(ownFee() * 100).toFixed(4));
  function shell(el) {
    el.innerHTML = `<div class="bk-l"><div class="bk-h"><span class="fp-title">Order book, all DEXs</span><span class="grow"></span><div class="seg small" id="bkSpan" role="group" aria-label="How far from the price"></div><button type="button" class="iconbtn" id="bkOpen" aria-label="Open the depth panel of the Chart page" data-tip="Beside the chart, with every DEX ranked">${ic('expand')}</button></div>
        <div class="bk-say" id="bkSay"></div><div class="bk-cv"><canvas id="bkCanvas" role="img" aria-label="Money resting in every DEX's order book, by distance from the price"></canvas></div></div>
      <div class="bk-r"><div class="bk-h"><span class="fp-title">What a trade costs</span><span class="grow"></span><label class="fee-in" data-tip="Left empty, every DEX is priced at the taker fee it publishes. If you have a discount, type your own rate for one trade: it then applies everywhere.">Fee <input id="plFee" class="field" value="${feePct()}" placeholder="listed" inputmode="decimal" autocomplete="off" aria-label="Your own fee for one trade, in percent. Empty uses each DEX's published fee">%</label></div>
        <div class="pl-f"><div class="seg small" id="plSide" role="group" aria-label="Direction"><button data-v="1">Long</button><button data-v="0">Short</button></div>
          <label class="pl-usd"><span>$</span><input id="plUsd" class="field" value="${P.usd.toLocaleString('en-US')}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="Position size in dollars"></label><div class="seg small" id="plSize" role="group" aria-label="Common sizes">${SIZES.map((v) => `<button data-v="${v}">${short(v)}</button>`).join('')}</div>
          <span class="pl-w">held<div class="seg small" id="plHold" role="group" aria-label="Time held">${HOLD.map(([h, l]) => `<button data-v="${h}">${l}</button>`).join('')}</div></span></div>
        <div class="pl-say" id="plSay" aria-live="polite"></div>
        <table class="grid" id="plTable"><thead><tr><th data-tip="The figure after the name is the highest leverage the DEX allows on this market">DEX</th><th class="r" data-tip="What you lose against the middle price going in and coming out, at this size, through the book as it is now. A pool fills at the oracle price and charges a price impact fee instead.">Spread<span class="wide"> and impact</span></th><th class="r" data-tip="Two trades, in and out, at the taker fee each DEX publishes for its lowest tier">Fees</th><th class="r" id="plFundH" data-tip="At the rate of right now, for the whole time held. Rates change, so take a week as an order of size."></th><th class="r">Total</th></tr></thead><tbody id="plBody"></tbody></table>
        <div class="pl-lv"><div class="bk-h"><span class="fp-title">With leverage</span><div class="seg small" id="plLev" role="group" aria-label="Leverage"></div></div><div class="pl-risk" id="plRisk"></div></div></div>`;
    const mark = () => {
      for (const [id, v] of [
        ['#plSide', P.long ? 1 : 0],
        ['#plSize', P.usd],
        ['#plHold', P.h],
      ])
        for (const b of el.querySelectorAll(`${id} button`)) {
          const on = +b.dataset.v === v;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        }
    };
    const seg = (id, set) => {
      $(id).onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        set(+b.dataset.v);
        save();
        mark();
        paint();
      };
    };
    const size = $('#plUsd'),
      feeI = $('#plFee');
    seg('#plSide', (v) => {
      P.long = v === 1;
    });
    seg('#plSize', (v) => {
      P.usd = v;
      size.value = v.toLocaleString('en-US');
      size.classList.remove('bad');
    });
    seg('#plHold', (v) => {
      P.h = v;
    });
    mark();
    D.sync = () => {
      size.value = P.usd.toLocaleString('en-US');
      size.classList.remove('bad');
      mark();
    };
    size.oninput = () => {
      const v = parseUsd(size.value),
        ok = v >= 1 && v <= 1e9;
      size.classList.toggle('bad', !ok);
      if (ok) {
        P.usd = v;
        save();
        mark();
        paint();
      }
    };
    size.onblur = () => {
      size.value = P.usd.toLocaleString('en-US');
      size.classList.remove('bad');
    };
    feeI.oninput = () => {
      const ok = setFee(feeI.value);
      feeI.classList.toggle('bad', !ok);
      if (ok) paint();
    };
    feeI.onblur = () => {
      feeI.value = feePct();
      feeI.classList.remove('bad');
    };
    $('#bkOpen').onclick = () => openDeep(keys(D.base)[0]);
    $('#bkSpan').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      D.span = +b.dataset.v;
      D.picked = true;
      paint();
    };
    $('#plLev').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      P.lev = +b.dataset.v;
      save();
      paint();
    };
    $('#plBody').onclick = (e) => {
      if (e.target.closest('.pl-all')) {
        D.full = !D.full;
        return paint();
      }
      const tr = e.target.closest('tr[data-k]');
      if (tr) openChart(tr.dataset.k);
    };
    const c = $('#bkCanvas'),
      at = (e) => {
        const b = c.getBoundingClientRect();
        D.hover = Math.max(-1, Math.min(1, ((e.clientX - b.left) / b.width - 0.5) * 2)) * D.span;
        paint();
      };
    c.onpointermove = at;
    c.onpointerdown = at;
    c.onpointerleave = () => {
      D.hover = null;
      paint();
    };
    new IntersectionObserver(
      (es) => {
        D.seen = es[es.length - 1].isIntersecting;
        focus();
        if (D.seen) tick();
      },
      { rootMargin: '300px 0px' },
    ).observe(el);
  }
  // both sides against each other, or what stands up to the pointer; then the venues, the deepest first. The order is looked at again every two seconds
  function say(m, all, pools) {
    const h = D.hover,
      near = h == null ? D.span : Math.max(0.5, Math.abs(h)),
      R = ranking(m, all, { span: near, size: P.usd, only: h == null ? '' : h > 0 ? 'ask' : 'bid' }),
      sig = `${D.base}|${R.rows.filter((r) => !r.wait).length}|${D.span}`;
    if (h != null || D.sig !== sig || Date.now() - D.sortAt > 2000)
      Object.assign(D, { sig: h == null ? sig : '', sortAt: Date.now(), order: R.rows.map((r) => r.venue) });
    R.rows.sort((a, b) => D.order.indexOf(a.venue) - D.order.indexOf(b.venue));
    return `<div class="dp-say">${sayDepth(R, m, h)}</div><div class="bk-rk">${rankChips(R, near, VN)}${pools.length ? `<span class="sub">no book: ${pools.map(VN).join(', ')}</span>` : ''}</div>`;
  }
  // ---------- leverage: where the position would be liquidated, and how often the price went that far since the hours on record
  const R = { base: null, at: 0, c: null, src: '', memo: new Map() };
  async function history(base, rows) {
    if (R.base === base && Date.now() - R.at < 30 * 60_000) return;
    Object.assign(R, { base, at: Date.now(), c: null, src: '' });
    R.memo.clear();
    const J = (u) =>
        fetch(u)
          .then((x) => x.json())
          .catch(() => null),
      off = await J(`/api/bookcandles?base=${encodeURIComponent(base)}&tf=1h&n=1500`);
    let c = off?.candles || [],
      src = off?.source;
    // no order book lists it: the largest venue with its own candles (Pacifica's request budget is kept for the charts)
    if (c.length < 200) {
      const r = rows.find((x) => x.venue !== 'pacifica' && venueMeta(x.venue)?.covers?.candles);
      const d =
        r &&
        (await J(
          `/api/candles?venue=${r.venue}&sym=${encodeURIComponent(r.k.slice(r.venue.length + 1))}&tf=1h&limit=1000`,
        ));
      c = (Array.isArray(d) ? d : d?.candles) || [];
      src = r && VN(r.venue);
    }
    if (R.base === base) {
      R.c = c.length >= 200 ? c : [];
      R.src = src || '';
      paint();
    }
  }
  const fig = (l, v, sub = '', c = '', tip = '') =>
    `<div${tip ? ` data-tip="${tip}"` : ''}><span>${l}</span><b class="${c}">${v}</b><small>${sub}</small></div>`;
  function risk(all, r) {
    history(D.base, all);
    const caps = all.map((x) => x.cap).filter(Boolean),
      top = caps.length ? Math.max(...caps) : 50,
      lev = Math.min(P.lev, Math.max(...LEV.filter((l) => l <= Math.max(top, 2)))),
      fits = (x) => !x.cap || x.cap >= lev;
    put(
      $('#plLev'),
      LEV.filter((l) => l <= Math.max(top, 2))
        .map((l) => `<button data-v="${l}" class="${l === lev ? 'on' : ''}" aria-pressed="${l === lev}">${l}×</button>`)
        .join(''),
    );
    const by = new Map(all.map((x) => [x.venue, x])),
      on = by.get((r.rows.find((x) => x.total != null && fits(by.get(x.venue))) || {}).venue) || all.find(fits);
    if (!on) return lev;
    const dist = liqDist(lev, on.cap || top, P.long),
      at = on.px * (P.long ? 1 - dist : 1 + dist),
      side = P.long ? 'longs' : 'shorts',
      held = HOLD.find(([h]) => h === P.h)?.[1] || `${P.h}h`;
    let past = '';
    if (R.c == null) past = fig('Liquidated before', '--', 'reading six weeks');
    else if (R.c.length) {
      const key = `${P.long}|${P.h}`,
        w = R.memo.get(key) || worstMoves(R.c, P.long, P.h);
      R.memo.set(key, w);
      const s = shareHit(w, dist),
        days = Math.round((R.c[R.c.length - 1].time - R.c[0].time) / 86400),
        n = s === 0 ? '0%' : s < 0.01 ? '<1%' : `${Math.round(s * 100)}%`;
      if (s != null)
        past = fig(
          `Liquidated<i class="wide">, last ${days} days</i>`,
          n,
          `of ${side} held ${held}`,
          s >= 0.1 ? 'dn' : '',
          `Every hour of the last ${days} days is taken as an entry, held ${held}. The worst of those ${side} went ${pc(w[w.length - 1] * 1e4)} against its entry price. Hourly prices from ${R.src}. The past, not a forecast.`,
        );
    }
    put(
      $('#plRisk'),
      fig('You put up', money(P.usd / lev), `${lev}× on ${VN(on.venue)}`) +
        fig('Liquidated near', px(at), `${pc(Math.round(dist * 1e3) * 10)} ${P.long ? 'below' : 'above'}`) +
        past,
    );
    return lev;
  }
  function paint() {
    const el = $('#coinBook');
    if (!el || S.view !== 'coin' || !D.base) return;
    if (!el.firstElementChild) shell(el);
    const all = list(D.base),
      books = all.filter((x) => x.hasBook),
      pools = all.filter((x) => !x.hasBook).map((x) => x.venue);
    el.hidden = !books.length;
    if (!books.length) return;
    const m = merge(books),
      ready = m.venues.length > 0;
    // the range settles once every book had its chance to arrive, then stays until you change it
    if (ready && !D.t0) D.t0 = Date.now();
    if (!D.picked && ready && (!D.span || Date.now() - D.t0 < 4000)) D.span = autoSpan(m);
    const span = D.span || 25;
    put(
      $('#bkSpan'),
      SPANS.map(
        (s) =>
          `<button data-v="${s}" class="${s === span ? 'on' : ''}" aria-pressed="${s === span}">±${pc(s)}</button>`,
      ).join(''),
    );
    if (ready) put($('#bkSay'), say(m, all, pools));
    else put($('#bkSay'), '<span class="sub">Reading the books…</span>');
    // the cost of the trade
    const r = plan({ list: all, long: P.long, usd: P.usd, hours: P.h, fee: feesOf(all), cut: fundingCut }),
      b = r.best,
      sp = r.split?.total != null && r.split.n > 1 ? r.split : null,
      sv = b && sp ? b.total - sp.total : 0,
      reach = ready ? fill(P.long ? m.ask : m.bid, P.usd, P.long ? 'ask' : 'bid') : null;
    drawDepth($('#bkCanvas'), m, span, {
      colors: venueInks(light()),
      css,
      hover: D.hover,
      mark: reach && !reach.short ? { s: P.long ? 1 : -1, d: reach.last, text: `${short(P.usd)} reaches here` } : null,
      light: light(),
    });
    const shown = [...r.rows, ...(sp ? [sp] : [])].filter((x) => x.total != null),
      pIn = pcCol(shown.map((x) => x.in + x.out)),
      pFee = pcCol(shown.filter((x) => x.fee > 0).map((x) => (x.fee / P.usd) * 1e4));
    const row = (x, name) =>
      `<tr class="mrow${x === b ? ' best' : ''}"${x.k ? ` data-k="${esc(x.k)}"` : ''}><td>${name}</td>${x.total == null ? `<td class="r sub" colspan="4">${x.pool ? (noBook(x.venue) === 'quotes' ? 'no book: its market maker answers each order, its quotes are read for $10K' : x.from == null ? 'a pool: it fills at the oracle price' : `from ${money(x.from)}: a pool, its price impact and funding are not published`) : x.wait ? 'its book is on the way' : `its book shows ${usd(x.have)}, not enough`}</td>` : `<td class="r">${money(x.slip)} <span class="sub">${pIn(x.in + x.out)}</span></td><td class="r">${x.fee > 0 ? `${money(x.fee)} <span class="sub">${pFee((x.fee / P.usd) * 1e4)}</span>` : '<span class="nil w">none</span>'}</td><td class="r ${x.fund > 0.005 ? 'dn' : x.fund < -0.005 ? 'up' : ''}">${x.fund == null ? '--' : money(x.fund, true)}</td><td class="r tot"${noBook(x.venue) === 'quotes' ? ` data-tip="No book here: estimated between its quotes for $1K and $100K"` : ''}>${noBook(x.venue) === 'quotes' ? '<span class="sub">est.</span> ' : ''}${money(x.total)}</td>`}</tr>`;
    put($('#plFundH'), `Funding<span class="wide">, ${HOLD.find(([h]) => h === P.h)?.[1] || `${P.h}h`}</span>`);
    const better = sv > Math.max(0.5, Math.abs(b?.total || 0) * 0.03);
    const lev = risk(all, r),
      capOf = (v) => {
        const c = all.find((x) => x.venue === v)?.cap;
        return c
          ? ` <span class="${c < lev ? 'warn' : 'sub'}">${c < lev ? '<span class="wide">max </span>' : ''}${c}×</span>`
          : '';
      },
      farTag = (g) => (g == null ? '' : ` <span class="warn far" data-tip="${farSays(g)}">priced ${gapText(g)}</span>`);
    const many = r.rows.length > SHOWN + 2,
      seen = many && !D.full ? r.rows.slice(0, SHOWN) : r.rows;
    put(
      $('#plBody'),
      seen
        .map((x) =>
          row(
            x,
            `<span class="one">${vdot(x.venue)} ${VN(x.venue)}${capOf(x.venue)}${arrow(x.venue, S.rows.get(x.k), VN(x.venue))}</span>${farTag(x.far)}`,
          ),
        )
        .join('') +
        (many
          ? `<tr class="pl-more"><td colspan="5"><button type="button" class="pl-all" aria-expanded="${!!D.full}">${D.full ? 'Only the cheapest' : `All ${r.rows.length} DEXs`}</button></td></tr>`
          : '') +
        (sp && (better || !b)
          ? row(
              sp,
              `<span class="pl-sp">${Object.keys(sp.by)
                .map((v) => vdot(v))
                .join('')}</span> Split over ${sp.n}`,
            )
          : ''),
    );
    put(
      $('#plSay'),
      !ready
        ? 'Reading the books…'
        : b
          ? ''
          : sp
            ? `No single book is deep enough. Split over ${sp.n} DEXs it costs <b>${money(sp.total)}</b>.`
            : `The books shown do not hold ${short(P.usd)} on that side.`,
    );
  }
  /** from the search: "long sol 10k" */
  function ask(long, usd) {
    P.long = long;
    if (usd) P.usd = usd;
    save();
    D.sync?.();
    paint();
  }
  function open(base) {
    if (D.base !== base) Object.assign(D, { base, picked: false, span: 0, hover: null, t0: 0 });
    keep(base);
    paint();
  }

  // ---------- Chart: one venue's book, or all of them ----------
  // A pool has no book of its own: its chart shows the merged book of the venues that have one.
  const C = { all: UI.bookAll === true, at: 0, k: '', one: UI.bookOne ?? null, mix: UI.bookMix ?? null }, // one, mix: the price step picked, in basis points, for one venue's book and for the merged one; null: each price, or a step that suits the asset
    allOn = (r) => (hasBook(r) ? C.all && keys(r.base).length > 1 : keys(r.base).length > 0);
  // how many lines a side fits: the book takes a little over half of the column, the trades start right under it
  const rowsFor = (el) => {
    const side = el.closest('.tv-side');
    return Math.max(
      4,
      Math.min(
        24,
        Math.floor(
          ((getComputedStyle(side).display === 'flex' ? side.clientHeight * 0.57 : el.clientHeight) - 22) / 32,
        ),
      ),
    );
  };
  // the menu of price steps: what each line of the ladder adds up
  function picker(opts, on, set) {
    const dd = $('#tvStep');
    put(dd.querySelector('.pickb span'), opts.find((o) => o[0] === on)?.[1] || '');
    put(
      dd.querySelector('.dd-menu'),
      `<div class="pk">Price step</div>${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === on ? 'on' : ''}" aria-pressed="${v === on}">${l}</button>`).join('')}`,
    );
    dd.hidden = opts.length < 2;
    C.set = set;
  }
  $('#tvStep')
    ?.querySelector('.dd-menu')
    .addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      C.set?.(+b.dataset.v);
      C.k = '';
      S.repaintBook?.();
    });
  const TICK = new Map(); // market → its price step, the finest one seen
  /** one venue's ladder: the step picked (kept as a share of the price, so it follows you from one market to the next), or null for each price as it is */
  function step(r, b) {
    if (!r || !b?.bids?.length || !b.asks?.length) return null;
    const [bb, ba] = b.top || [b.bids[0][0], b.asks[0][0]],
      mid = (bb + ba) / 2,
      n = rowsFor($('#tvBook'));
    if (!b.top) {
      const t = tickOf(b);
      if (t) TICK.set(r.k, Math.min(TICK.get(r.k) ?? t, t));
    }
    const tick = TICK.get(r.k);
    if (!tick) return null;
    const l = stepsOf(tick, mid, n),
      far = (s) => Math.abs(Math.log(((s / mid) * 1e4) / C.one)),
      on = C.one == null ? l[0] : l.reduce((a, s) => (far(s) < far(a) ? s : a));
    picker(
      l.map((s) => [s, s.toLocaleString('en-US', { minimumFractionDigits: decsOf(s), maximumFractionDigits: 12 })]),
      on,
      (s) => {
        C.one = s === l[0] ? null : +((s / mid) * 1e4).toPrecision(4);
        keepUI('bookOne', C.one);
      },
    );
    const want = on === l[0] ? null : on,
      id = want ? `${r.k}~${want}` : '';
    if (C.ask !== id) {
      C.ask = id;
      focus();
    } // the server adds the lines up from the whole book
    return want;
  }
  const stepAsked = (k) =>
    C.ask?.startsWith(`${k}~`) && !(C.all && S.rows.has(k) && allOn(S.rows.get(k))) ? C.ask : '';
  /** draws the merged ladder and returns true when "All venues" is on for this market */
  function chart(r, el, canvas) {
    const n = keys(r.base).length;
    put(
      $('#tvBookMode'),
      !hasBook(r)
        ? n
          ? `<span class="sub" data-tip="${noBookSays(r.venue, VN(r.venue))} These are the books of the DEXs that have one.">Other DEXs</span>`
          : ''
        : n > 1
          ? `<button data-v="0" class="${C.all ? '' : 'on'}">${VN(r.venue)}</button><button data-v="1" class="${C.all ? 'on' : ''}">All${VN(r.venue).length > 9 ? '' : '<span class="wide"> venues</span>'}</button>`
          : '',
    );
    const K = $('#tvBookKey'),
      mix = allOn(r);
    K.classList.toggle('cols', !mix);
    if (!mix) {
      put(K, '<span>Size</span><span>Total</span>');
      if (!hasBook(r)) $('#tvStep').hidden = true;
      C.k = '';
      el._h = null;
      return false;
    }
    if (C.k === r.k && Date.now() - C.at < 200) return true;
    C.k = r.k;
    C.at = Date.now();
    const m = merge(list(r.base).filter((x) => x.hasBook));
    if (!m.venues.length) {
      put(el, '<div class="note">Reading the books…</div>');
      return true;
    }
    // by itself: a step three times wider than the gap between two prices on most venues, so no line stays empty. It settles with the books, then keeps still
    if (C.base !== r.base) Object.assign(C, { base: r.base, since: Date.now(), auto: 0 });
    if (!C.auto || Date.now() - C.since < 4000) {
      const t = m.venues
        .map((v) => {
          const b = S.books.get(coinRows(r.base).find((x) => x.venue === v)?.k),
            k = b && tickOf(b);
          return k ? (k / b.bids[0][0]) * 1e4 : null;
        })
        .filter(Boolean)
        .sort((a, b) => a - b);
      C.auto = STEPS.find((s) => s >= Math.max(1, 2.9 * (t[t.length >> 1] || 0))) || 20;
    }
    const span = autoSpan(m),
      rows = rowsFor(el),
      step = C.mix ?? C.auto,
      L = ladder(m, step, rows),
      max = Math.max(L.ask[rows - 1].cum, L.bid[rows - 1].cum, 1);
    C.L = L;
    C.m = m;
    key(r);
    picker(
      STEPS.map((s) => [s, pc(s)]),
      step,
      (s) => {
        C.mix = s === C.auto ? null : s;
        keepUI('bookMix', C.mix);
      },
    );
    const line = (x, s) =>
      `<div class="lvl ${s} mix" data-l="${s} ${L[s].indexOf(x)}"><i style="width:${(x.cum / max) * 92}%"></i><em>${Object.entries(
        x.by,
      )
        .sort((a, b) => b[1] - a[1])
        .map(
          ([v, u]) => `<u style="flex:${Math.max(1, Math.round((u / x.usd) * 100))};background:${VENUE_COLOR[v]}"></u>`,
        )
        .join(
          '',
        )}</em><span class="${s === 'ask' ? 'dn' : 'up'}">${px(m.mid * (1 + ((s === 'ask' ? 1 : -1) * (x.d + step)) / 1e4))}</span><span>${x.usd ? usd(x.usd) : '<span class="nil">--</span>'}</span><span class="sub">${usd(x.cum)}</span></div>`;
    el._h = null;
    el.innerHTML =
      L.ask
        .map((x) => line(x, 'ask'))
        .reverse()
        .join('') +
      `<div class="mid"><span>${px(m.mid)}</span><span class="sub">${m.venues.length} books</span></div>` +
      L.bid.map((x) => line(x, 'bid')).join('');
    if (canvas) {
      canvas.classList.remove('empty');
      drawDepth(canvas, m, span, { colors: venueInks(light()), css, light: light() });
    }
    return true;
  }
  // which colour is which venue; over a line, what each of them holds there
  function key() {
    const K = $('#tvBookKey'),
      [s, i] = (C.over || '').split(' '),
      x = C.over && C.L?.[s]?.[+i],
      sum = (v) => within(C.m.ask, 1e4).by[v] + within(C.m.bid, 1e4).by[v];
    const one = (v, t) =>
        `<span class="${t ? '' : 'one'}"${t ? '' : ` data-tip="${VN(v)} ${usd(sum(v))}"`}>${vdot(v)}${t || `<i style="background:${VENUE_COLOR[v]}"></i>`}</span>`,
      all = [...C.m.venues].sort((a, b) => sum(b) - sum(a)),
      main = mainOf(all),
      rest = all.slice(main.length);
    put(
      K,
      x?.usd
        ? Object.entries(x.by)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 2)
            .map(([v, u]) => one(v, short(usdRound(u))))
            .join('') +
            (Object.keys(x.by).length > 2 ? `<span class="sub">+${Object.keys(x.by).length - 2}</span>` : '')
        : main.map((v) => one(v)).join('') +
            (rest.length
              ? `<span class="sub" data-tip="${rest.map((v) => `${VN(v)} ${usd(sum(v))}`).join('\n')}">+${rest.length}</span>`
              : ''),
    );
  }
  $('#tvBook')?.addEventListener('mouseover', (e) => {
    const l = e.target.closest('.lvl.mix')?.dataset.l || '';
    if (l !== C.over && C.L) {
      C.over = l;
      key();
    }
  });
  $('#tvBook')?.addEventListener('mouseleave', () => {
    if (C.over) {
      C.over = '';
      key();
    }
  });
  $('#tvBookMode')?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    C.all = b.dataset.v === '1';
    keepUI('bookAll', C.all);
    C.k = '';
    focus();
    const r = S.rows.get(S.chartSel);
    if (r && C.all) keep(r.base);
    S.repaintBook?.();
  });

  // ---------- an open row: what the trade set on the coin's page (long $10K for a day, until you change it) costs on each venue ----------
  const Q = { base: null, at: 0, m: new Map(), best: null };
  /** market key → its line of the plan; the books are asked for every ten seconds at most */
  function costs(base, rows) {
    keep(base, 10_000, rows);
    const id = `${base}|${rows.length}`;
    if (Q.base === id && Date.now() - Q.at < 1000) return Q;
    const all = list(base, rows),
      r = plan({ list: all, long: P.long, usd: P.usd, hours: P.h, fee: feesOf(all), cut: fundingCut });
    return Object.assign(Q, {
      base: id,
      at: Date.now(),
      m: new Map(r.rows.map((x) => [x.k, x])),
      best: r.rows.filter((x) => x.total != null).length > 1 ? r.best.k : null,
      title: `${P.long ? 'Long' : 'Short'} ${short(P.usd)}, ${HOLD.find(([h]) => h === P.h)?.[1] || `${P.h}h`}`,
    });
  }
  /** one market's cost as text: "$4.71", "from $8.00" for a pool that does not publish everything, "--" while its book is on the way */
  const costText = (x) =>
    !x
      ? '--'
      : x.total != null
        ? `${x.total < 0 ? '+' : ''}${money(Math.abs(x.total))}`
        : x.from != null
          ? `from ${money(x.from)}`
          : x.short
            ? '<span class="nil w">book too thin</span>'
            : '--';

  /** the markets whose books the stream should send, beyond the open one */
  const wants = () =>
    S.view === 'coin' && D.seen
      ? keys(D.base)
      : S.view === 'chart' && S.rows.has(S.chartSel) && (S.deep || allOn(S.rows.get(S.chartSel)))
        ? keys(S.rows.get(S.chartSel).base)
        : [];
  // the picture moves about three times a second, only while it is on screen
  function tick() {
    if (document.hidden || S.paused) return;
    if (S.view === 'coin' && D.seen && D.base) {
      keep(D.base);
      paint();
    }
    if (S.view === 'chart') {
      const r = S.rows.get(S.chartSel);
      if (r && (S.deep || allOn(r))) keep(r.base);
    }
  }
  setInterval(tick, 350);
  return {
    list: (base, size) => list(base, coinRows(base), size),
    open,
    ask,
    chart,
    step,
    stepAsked,
    focus: wants,
    /** the trade of another page, kept here: { long, h } */
    trade: (x) => {
      Object.assign(P, x);
      save();
      D.sync?.();
    },
    all: allOn,
    rows: rowsFor,
    costs,
    costText,
  };
}
