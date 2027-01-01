// The Signals page: on the left what is far from normal right now, one line per asset, the strongest first; on the right the one picked, explained:
// what it means, a picture of the very thing it says (signalpic.js), its price over the week, and what the price did the last times it happened. The sentences are signals.js,
// now.js keeps them fresh.
import { esc, usd, px, pct, rate, cls, theShare } from './format.js';
import { FAMILIES, linesOf } from './signals.js';
import { READS, figure, waiting } from './insight.js';
import { painter, seat } from './pics.js';
import { pictureOf, priceOf } from './signalpic.js';
import { markOf } from './signalmark.js';
import { bigCard, moveCard, readCard } from './assetpage.js';

const plain = (v, d = 1) => pct(Math.abs(v), d).replace(/^[+−]/, '');
const LADDER = new Set(['edge', 'fall', 'lean', 'acted']),
  // what their picture is made of moves within the minute
  LIVE = new Set(['burst', 'whales', 'big']),
  // kinds whose figure is a size: at the top stands the largest of them, not the first of the list
  SIZED = new Set(['fund', 'fall', 'gap', 'premium', 'whales', 'big', 'move', 'acted']),
  AGAIN = {
    fund: 'its funding was this high',
    fundS: 'shorts paid this much',
    flip: 'its funding turned this way',
    busy: 'it traded this much',
    move: 'it moved this much in an hour',
    rsi: 'its RSI was this high',
    rsiS: 'its RSI was this low',
  };

/** What each kind means, in words that stay true whatever comes next. s: the signal · c: its line of /api/coins · u: usual figures */
function meaning(s, c, name) {
  const b = s.base,
    u = c?.u,
    f = c?.fr,
    wide = f
      ? ` Nine hours in ten of its last ${Math.round(f.h / 24)} days were between ${rate(f.lo)} and ${rate(f.hi)}.`
      : '';
  switch (s.kind) {
    case 'fund':
      return `${s.value > 0 ? 'More money wants to be long than short, and pays the other side to stay in. A short is paid to hold it.' : 'More money wants to be short than long, and pays the other side to stay in. A long is paid to hold it.'}${wide}`;
    case 'flip':
      return `The side that pays is the crowded one. It has just changed: ${s.value > 0 ? 'longs pay shorts now' : 'shorts pay longs now'}, after a day the other way.${wide}`;
    case 'carry':
      return `The same asset pays differently from one DEX to the next. A short where longs pay most and a long of the same size where they pay least cancel each other, and the difference stays. ${s.apart ? `Here the two prices are ${s.apart} apart, which can cost more than the funding brings.` : `The fees are earned back in ${s.back}.`}`;
    case 'edge':
      return `At ${px(s.price)} this ${s.side} is closed by force, whatever its owner wants: ${usd(s.usd)} ${s.side === 'long' ? 'sold' : 'bought'} at once. The other bars are what else goes, price by price, among the largest accounts of Hyperliquid.`;
    case 'fall':
      return `A liquidated ${s.side} is ${s.side === 'long' ? 'sold' : 'bought back'} at the price of the moment: ${usd(s.value)} of ${s.side === 'long' ? 'selling' : 'buying'} on the way. The bars show at which prices, among the largest accounts of Hyperliquid.`;
    case 'gap':
      return 'Two DEXs give two prices for the same asset at the same moment, further apart than both fees. It closes as soon as enough money buys on one and sells on the other.';
    case 'premium':
      return s.open
        ? `${theShare(b).replace('the', 'The')} trades right now and the perp does not follow it exactly. The difference is what holding the perp instead costs, or brings.`
        : `Its market is closed, the perp is not. This is where traders of perps see ${b} when it opens again.`;
    case 'burst':
      return `Nearly everything that trades takes the ${s.value > 0 ? 'ask' : 'bid'}: somebody would rather pay the spread than wait. Five minutes only, it can stop as fast.`;
    case 'whales':
      return `Every order of $10K or more, on all the DEXs, over the last hour. They lean ${s.value > 0 ? 'to the buy side' : 'to the sell side'} further than chance alone would give.`;
    case 'big':
      return 'Filled in one instant. Large for what this asset trades in a day.';
    case 'busy':
      return `Volume says that something happens, not which way it goes.${u?.volP != null ? ` It traded more than on ${u.volP > 0.99 ? 'any' : Math.round(u.volP * u.n)} of its last ${u.n} days.` : ''}`;
    case 'oi':
      return `${READS[c?.read]?.[3] || (s.value > 0 ? 'Positions are being opened: new money comes in.' : 'Positions are being closed: money leaves.')} Every open position has a long and a short: it is the price that says who is in a hurry.`;
    case 'move':
      return `${u?.day ? `It usually ends a day ${plain(u.day)} away from where it started.` : ''} This is one hour.`.trim();
    case 'solo':
      return 'For a day its hours have hardly followed those of Bitcoin: the reason is its own.';
    case 'rsi':
      return `RSI sets the rises of the last fourteen hours against the falls, from 0 to 100. ${s.value > 50 ? 'Over 70 the rises take nearly all' : 'Under 30 the falls take nearly all'}: the move is stretched, which does not say that it ends.`;
    case 'acted':
      return 'One of the largest accounts of Hyperliquid. Its positions are public, its reasons are not: a hedge looks the same as a bet.';
    case 'lean':
      return `Among the accounts of Hyperliquid with half a million dollars open or more. When most stand on one side, they are the ones who have to leave if the price goes against them.`;
    case 'event':
      return 'Prices often jump in the minutes around a figure like this one, and spreads widen just before.';
    case 'hour':
      return 'Measured on the last month, hour by hour, on the largest coins.';
    case 'new':
      return 'It was not listed there when you last came.';
    default:
      return '';
  }
}

/** o: { $, putIn, UI, keepUI, now: () → { list, since, first, born }, coin(base) → /api/coins, past(base, kind, ch1), hist(base) → promises, big(base, done), rows(base), gap(market): against the one that leads, unit(base), price(base), face(signal), logo(base), VN, icon(venue), ink(name), openCoin, openChart, alert(k, button), view(name), ch1(base) } */
export function createSignals(o) {
  const { $, putIn } = o,
    host = $('#sigList'),
    pane = $('#sgOne'),
    st = {
      fam: o.UI.sgf || '',
      pick: '',
      sid: '',
      order: [],
      L: [],
      P: null, // its past
      W: null, // the large accounts
      more: null, // what else its picture needs: Bitcoin's past, or its open interest
      key: '',
      got: 0,
      at: null, // the bar pointed at
      raf: 0,
      pic: null,
      S: null,
    },
    light = () => document.documentElement.dataset.theme === 'light',
    narrow = () => innerWidth < 1100;
  const FAM = new Map(FAMILIES.map(([k, l]) => [k, l]));

  // ---------- the top ----------
  function band(all, strong) {
    const N = o.now(),
      best = [];
    for (const [f] of FAMILIES) {
      const l = N.list.filter((x) => x.family === f && x.base),
        s = SIZED.has(l[0]?.kind)
          ? l.filter((x) => x.kind === l[0].kind).reduce((a, x) => (Math.abs(x.value) > Math.abs(a.value) ? x : a))
          : l[0];
      if (s && best.length < 5) best.push([f, s]);
    }
    const n = new Map();
    for (const [f] of FAMILIES) n.set(f, new Set(N.list.filter((s) => s.family === f).map((s) => s.base || s.id)).size);
    const since = N.since ? `${N.since.title.replace(/^Since /, 'Since your last visit, ')}. ` : '';
    putIn(
      $('#sgSum'),
      !all.length
        ? waiting(
            'Reading the market…',
            'Each asset is set against what is usual for it.',
            FAMILIES.slice(0, 5).map((f) => f[1]),
          )
        : `<div class="sm-h"><h1>${strong ? `${strong} asset${strong > 1 ? 's' : ''} stand${strong > 1 ? '' : 's'} out clearly, ${all.length - strong} a little.` : `Nothing stands out clearly, ${all.length} assets a little.`}</h1><p>${esc(since)}Every asset is set against its own normal. Read again every five seconds.</p></div>${best.map(([f, s]) => figure(`${FAM.get(f)}<small>${n.get(f)}</small>`, esc(s.base), esc((s.short || s.title).replace(/^./, (x) => x.toUpperCase())), '', '', `data-s="${esc(s.id)}"`)).join('')}`,
    );
  }
  function tabs() {
    const N = o.now(),
      n = (k) =>
        new Set(N.list.filter((s) => (k === '*' ? s.fav : !k || s.family === k)).map((s) => s.base || s.id)).size,
      stars = n('*');
    if (st.fam && !n(st.fam)) st.fam = '';
    putIn(
      $('#sigKinds'),
      [['', 'All'], ...(stars ? [['*', 'Starred']] : []), ...FAMILIES.map(([k, l]) => [k, l])]
        .filter(([k]) => !k || n(k))
        .map(
          ([k, l]) =>
            `<button type="button" data-f="${k}" class="${st.fam === k ? 'on' : ''}">${l}<span class="n">${n(k)}</span></button>`,
        )
        .join(''),
    );
  }

  // ---------- the list ----------
  const LEVEL = [
    [60, 'Strong', 'far from normal, with money behind it'],
    [35, 'Medium', 'unusual, or smaller'],
    [0, 'Light', 'worth knowing'],
  ];
  const row = (l) => {
    const s = l.s;
    return `<button type="button" class="sgl${l.id === st.pick ? ' on' : ''}" data-id="${esc(l.id)}"${l.id === st.pick ? ' aria-current="true"' : ''}><span class="sg-f">${o.face(s)}</span><b class="sgl-t">${esc(s.title)}</b><span class="sgl-m">${markOf(s, s.base && o.coin(s.base), o.day)}</span><span class="sgl-v ${s.family === 'liq' ? '' : s.tone || ''}">${esc(s.fig || '')}${l.also.length ? `<small data-tip="${esc(l.also.map((x) => x.title).join('\n'))}">+${l.also.length} more</small>` : ''}</span></button>`;
  };
  function list() {
    const N = o.now(),
      all = linesOf(N.list),
      L = (st.L = linesOf(N.list, { family: st.fam === '*' ? '' : st.fam, fav: st.fam === '*', before: st.order }));
    st.order = L.map((l) => l.id);
    // the order is a little steadier than the score, so a line may sit just under one it has passed: a level never comes back once left
    let low = 0;
    const lvl = L.map(
      (l) =>
        (low = Math.max(
          low,
          LEVEL.findIndex((x) => l.score >= x[0]),
        )),
    );
    band(all, st.fam ? all.filter((l) => l.score >= LEVEL[0][0]).length : lvl.filter((x) => !x).length); // as many as under "Strong"
    tabs();
    if (!L.some((l) => l.id === st.pick)) {
      st.pick = narrow() ? '' : L[0]?.id || '';
      st.sid = '';
    }
    const out = [];
    L.forEach((l, j) => {
      const i = lvl[j];
      if (i !== lvl[j - 1])
        out.push([
          'h' + i,
          `<div class="sgl-h"><b>${LEVEL[i][1]}</b><span>${lvl.filter((x) => x === i).length}</span><i>${LEVEL[i][2]}</i></div>`,
        ]);
      out.push([l.id, row(l)]);
    });
    sync(
      out.length
        ? out
        : [
            [
              'none',
              `<div class="sig-no">${N.list.length ? 'Nothing of this kind right now.' : 'Reading the market…'}</div>`,
            ],
          ],
    );
    one();
  }
  /** the same nodes stay while the same assets are up, so a click never lands on a replaced line; the pane may sit between two of them */
  function sync(out) {
    const have = new Map([...host.children].filter((n) => n !== pane).map((n) => [n._id, n]));
    let at = null;
    for (const [id, html] of out) {
      let n = have.get(id);
      if (!n) {
        n = document.createElement('div');
        n._id = id;
        n.className = id[0] === 'h' && id.length === 2 ? 'sgl-w h' : 'sgl-w';
      }
      have.delete(id);
      putIn(n, html);
      const next = at ? at.nextSibling : host.firstChild;
      if (n !== next && !(next === pane && next?.nextSibling === n))
        host.insertBefore(n, at ? at.nextSibling : host.firstChild);
      at = n;
      if (narrow() && id === st.pick && pane.previousSibling !== n) {
        n.after(pane);
      }
      if (at.nextSibling === pane) at = pane;
    }
    for (const n of have.values()) n.remove();
    const home = $('#sgM');
    if (!narrow() && pane.parentNode !== home) home.append(pane);
    pane.hidden = !st.pick;
    if (narrow() && !st.pick && pane.parentNode !== home) home.append(pane);
  }

  // ---------- the one picked ----------
  const line = () => st.L.find((l) => l.id === st.pick),
    signal = () => {
      const l = line();
      return l && ([l.s, ...l.also].find((s) => s.id === st.sid) || l.s);
    };
  function one() {
    const l = line(),
      s = signal();
    if (!s) return;
    const b = s.base,
      c = b && o.coin(b),
      now = b && o.price(b),
      key = `${b}|${s.kind}`;
    putIn(
      $('#sgName'),
      b
        ? `${o.logo(b)}<b>${esc(b)}</b><span>${now ? px(now) : ''}</span>${c?.ch24 != null ? `<i class="${cls(c.ch24)}">${pct(c.ch24)}</i>` : ''}`
        : '<b>The market</b>',
    );
    pane.dataset.k = s.k || '';
    pane.dataset.b = b || '';
    pane.dataset.kind = s.kind;
    pane.dataset.a = s.wallet || '';
    $('#sgWhale').hidden = !s.wallet;
    pane.classList.toggle('bare', !b);
    putIn(
      $('#sgSays'),
      `<h2>${esc(s.title)}</h2><p>${esc(`${s.detail.replace(/^./, (x) => x.toUpperCase())}. `)}${esc(meaning(s, c, b))}</p>${
        l.also.length
          ? `<div class="sgl-c">${[l.s, ...l.also]
              .filter((x) => x !== s)
              .slice(0, 5)
              .map(
                (x) =>
                  `<button type="button" data-s="${esc(x.id)}">${esc((x.short || x.title).replace(/^./, (y) => y.toUpperCase()))}</button>`,
              )
              .join('')}</div>`
          : ''
      }`,
    );
    if (!b) {
      st.key = '';
      st.P = st.pic = null;
      return;
    }
    const again = st.key === key && LIVE.has(s.kind) && Date.now() - st.got > 20_000;
    if (st.key !== key || again) {
      if (!again) {
        st.P = st.W = st.more = st.at = null;
        putIn($('#sgAfter'), '');
      }
      st.key = key;
      st.got = Date.now();
      const mine = (f) => (d) => {
        if (st.key !== key) return;
        f(d);
        paint();
      };
      o.past(b, s.kind, o.ch1(b)).then(
        mine((p) => {
          st.P = p?.base ? p : null;
          after();
        }),
      );
      if (s.kind === 'solo') o.past('BTC', '', null).then(mine((p) => (st.more = p)));
      if (s.kind === 'oi') o.hist(b).then(mine((d) => (st.more = d)));
    }
    if (LADDER.has(s.kind))
      st.W = o.big(b, () => {
        if (st.key === key) one();
      });
    cards();
    paint();
  }
  function cards() {
    const s = signal(),
      b = s?.base;
    if (!b) return;
    putIn(
      $('#sgUse'),
      LADDER.has(s.kind)
        ? st.W
          ? bigCard(st.W, o.price(b), [], o.VN) + moveCard(st.W)
          : ''
        : readCard(o.coin(b), o.price(b), o.pays(b)),
    );
  }
  /** what the price did a day after each of the last times, next to an ordinary day */
  function after() {
    const s = signal(),
      a = st.P?.after,
      box = $('#sgAfter');
    if (!s || !a) return putIn(box, '');
    const low = (s.kind === 'fund' && s.value < 0) || (s.kind === 'rsi' && s.value < 50),
      did = AGAIN[s.kind + (low ? 'S' : '')] || AGAIN[s.kind],
      any = a.any;
    if (!a.n)
      return putIn(
        box,
        `<div class="cs-card"><div class="cs-t">The last times</div><p class="ag-p">It had not happened in the ${a.days} days before today, so there is nothing to compare it with.</p></div>`,
      );
    const top = Math.max(...a.list.map((x) => Math.abs(x[1])), 0.001),
      d = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    putIn(
      box,
      `<div class="cs-card sga"><div class="cs-t">A day later, the last ${a.n > 1 ? `${a.n} times` : 'time'}<span class="sub">in ${a.days} days</span></div><div class="sga-b">${a.list.map(([t, v]) => `<i data-tip="${esc(`${d(t)}: ${pct(v)} a day later`)}"><u class="${v >= 0 ? 'up' : 'dn'}" style="height:${Math.max(4, (Math.abs(v) / top) * 48).toFixed(1)}%"></u></i>`).join('')}</div><p class="ag-p">${a.n === 1 ? `Once ${did}: the price was ${a.mid >= 0 ? 'up' : 'down'} ${plain(a.mid)} a day later. Once says little.` : `${a.n} times ${did}. A day later the price was up ${a.up === a.n ? 'every time' : a.up ? `${a.up} time${a.up > 1 ? 's' : ''}` : 'not once'}, <b class="${Math.abs(a.mid) < 5e-4 ? '' : cls(a.mid, 1)}">${pct(a.mid, 1)}</b> in the middle.`}${any ? ` Any day of that month: up ${Math.round(any.up * 100)}% of the time, ${plain(any.size)} away either way.` : ''}</p></div>`,
    );
  }

  // ---------- the picture ----------
  const air = $('#sgAir'),
    strip = $('#sgStrip'),
    art = painter(o);
  /** the picture of the signal, and under it its price, unless that is the picture */
  function paint() {
    const s = signal(),
      b = s?.base;
    if (!b) return;
    st.pic = pictureOf(s, {
      P: st.P,
      W: st.W,
      hist: s.kind === 'oi' ? st.more : null,
      btc: s.kind === 'solo' ? st.more : null,
      c: o.coin(b),
      rows: o.rows(b),
      gap: o.gap,
      now: o.price(b) || st.P?.hours?.at(-1)[1],
      pays: o.pays(b),
      unit: o.unit(b),
      VN: o.VN,
    });
    st.under = st.pic && st.pic.form !== 'line' ? priceOf(st.P, o.price(b)) : null;
    pane.classList.toggle('nopic', !!st.P && !st.pic);
    pane.classList.toggle('alone', !st.under);
    said();
    wake();
  }
  function draw() {
    st.raf = 0;
    const W = air.clientWidth,
      H = air.clientHeight;
    if (!st.pic || W < 60 || H < 60) {
      art.light(air, (st.S = null)); // nothing of the one before stays while this one is awaited
      return putIn($('#sgMarks'), '');
    }
    st.S = seat(st.pic, W, H);
    art.light(air, st.S, st.at);
    putIn($('#sgMarks'), art.words(st.S));
    if (st.under && strip.clientWidth) {
      st.U = seat(st.under, strip.clientWidth, strip.clientHeight, { foot: 0 });
      art.light(strip, st.U, st.on);
    }
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(draw);
  };
  function said() {
    const p = st.pic,
      u = st.under;
    putIn(
      $('#sgSay'),
      !p
        ? ''
        : `<b>${esc(p.title)}</b><span>${
            st.at != null && st.S
              ? esc(st.S.tell(st.at))
              : [
                  p.key
                    ?.map(
                      ([t, i]) =>
                        `<i style="color:var(${p.inks[i]})">${t}</i> ${(p.form === 'edge' ? ['on the left', 'on the right'] : ['above', 'below'])[i]}`,
                    )
                    .join(', '),
                  p.note && esc(p.note),
                ]
                  .filter(Boolean)
                  .join(', ')
          }</span>`,
    );
    putIn(
      $('#sgWhat'),
      !u
        ? ''
        : `${u.title}<span>${st.on != null && st.U ? esc(st.U.tell(st.on)) : `<b class="${Math.abs(u.ch) < 5e-4 ? '' : cls(u.ch, 1)}">${pct(u.ch, 1)}</b>, between ${px(u.lo)} and ${px(u.hi)}, the last day brighter`}</span>`,
    );
  }
  for (const [box, k, S] of [
    [air, 'at', () => st.S],
    [strip, 'on', () => st.U],
  ]) {
    const to = (v) => {
        if (v === (st[k] ?? null)) return;
        st[k] = v;
        said();
        wake();
      },
      at = (e) => to(S()?.at(e.clientX - box.getBoundingClientRect().left) ?? null);
    box.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') at(e);
    });
    box.addEventListener('pointerdown', at);
    box.addEventListener('pointerleave', () => to(null));
  }

  // ---------- what can be clicked ----------
  function pick(id, sid = '') {
    st.pick = narrow() && st.pick === id && !sid ? '' : id;
    st.sid = sid || st.L.find((l) => l.id === id)?.s.id || ''; // the one opened stays, even once another of the same asset is stronger
    list();
    if (st.pick) host.querySelector('.sgl.on')?.scrollIntoView({ block: 'nearest' });
  }
  const show = (sid) => {
    const s = o.now().list.find((x) => x.id === sid);
    if (!s) return;
    const id = `l:${s.base || s.id}`;
    if (!st.L.some((l) => l.id === id)) {
      st.fam = '';
      o.keepUI('sgf', '');
    }
    pick(id, sid);
  };
  host.addEventListener('click', (e) => {
    const b = e.target.closest('.sgl');
    if (b) pick(b.dataset.id);
  });
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...host.querySelectorAll('.sgl')],
      i = all.indexOf(document.activeElement),
      n = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (i < 0 || !n) return;
    e.preventDefault();
    e.stopPropagation();
    n.focus();
    if (!narrow()) pick(n.dataset.id);
  });
  $('#sigKinds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    st.fam = b.dataset.f;
    o.keepUI('sgf', st.fam);
    st.order = [];
    st.pick = '';
    list();
    host.scrollTop = 0;
  });
  $('#sgSum').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (b) show(b.dataset.s);
  });
  pane.addEventListener('click', (e) => {
    const s = e.target.closest('[data-s]'),
      a = e.target.closest('[data-do]');
    if (s) {
      st.sid = s.dataset.s;
      st.key = '';
      return one();
    }
    if (!a) return;
    const { k, b, a: w } = pane.dataset;
    if (a.dataset.do === 'whale' && w) o.openWallet(w);
    if (a.dataset.do === 'open' && b) o.openCoin(b);
    if (a.dataset.do === 'chart' && k) o.openChart(k);
    if (a.dataset.do === 'alert' && k) {
      e.stopPropagation();
      o.alert(k, a);
    }
  });
  new ResizeObserver(() => wake()).observe(air);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  let was = narrow();
  addEventListener('resize', () => {
    if (narrow() !== was) {
      was = narrow();
      st.pick = '';
      list();
    }
  });
  return {
    paint: list,
    show,
    get what() {
      const s = signal();
      return s && { s, P: st.P, pic: st.pic, note: AGAIN[s.kind] ? st.P?.after : null };
    },
  };
}
