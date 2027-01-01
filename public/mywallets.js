// Your wallets (/wallets): the accounts of whoever is looking, by their public address. Nothing to connect and nothing to sign: Hyperliquid shows every account to everyone, and Prism only
// reads. What they make, how far each position is from its liquidation, what funding costs here and what the same position would pay on the other DEXs (holding.js), and alerts on all that.
// The list and the names stay in this browser (mine.js). The same readings draw the entries and the liquidations on the charts (mylines.js).
import { esc, usd, px, pct, cls, rate, stored, FUNIT, FUNIT_LABEL } from './format.js';
import { figure, waiting } from './insight.js';
import { ic } from './icons.js';
import { createAir, dayOf, nameField } from './wallet.js';
import { since } from './whalelist.js';
import { addMine, addressIn, dropMine, mine, nameOf, setName, shortOf } from './mine.js';
import {
  OLD,
  adopt,
  against,
  bellOf,
  close,
  daily,
  elsewhere,
  inDays,
  moves,
  now,
  pays,
  priceAt,
  retune,
  roomFor,
  say,
  stepsFor,
  tagOf,
  together,
  totals,
  worth,
} from './holding.js';

const KEPT = 'sl:walletAlerts', // the alerts set on a liquidation: { id of the alert: { a, base, k, side, x } }
  STEPS = [0.2, 0.1, 0.05, 0.02, 0.01],
  EVERY = { wallets: 60_000, chart: 180_000, alerts: 600_000 }, // how old a reading may be
  A_MINUTE = 12, // readings this tab asks for in a minute at most. What is held costs little, and the server gives one answer to all the tabs that ask at once (server/wallet.mjs)
  DRAWN = 40; // positions drawn before "show all"
const much = (v) => usd(v, { sign: true }),
  plain = (v, d = 1) => pct(Math.abs(v), d).replace(/^[+−]/, ''),
  pc = (x) => `${Math.round(x * 100)}%`;
/** the page follows the prices once a second: only the words that changed are touched, so what is pointed at or focused stays */
export function morph(el, html) {
  if (el._h === html) return;
  el._h = html;
  const t = document.createElement('template');
  t.innerHTML = html;
  const kids = (a, b) => {
    if (a.childNodes.length !== b.childNodes.length) return a.replaceChildren(...b.childNodes);
    const A = [...a.childNodes];
    [...b.childNodes].forEach((y, i) => one(A[i], y));
  };
  const one = (x, y) => {
    if (x.nodeName !== y.nodeName) return x.replaceWith(y);
    if (x.nodeType !== 1) {
      if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
      return;
    }
    for (const n of x.getAttributeNames()) if (!y.hasAttribute(n)) x.removeAttribute(n);
    for (const n of y.getAttributeNames())
      if (x.getAttribute(n) !== y.getAttribute(n)) x.setAttribute(n, y.getAttribute(n));
    kids(x, y);
  };
  kids(el, t.content);
}
const PAGE = `<div class="page mw">
  <header class="sm" id="mwSum"></header>
  <div class="mw-no" id="mwNo">
    <h1>See your own positions</h1>
    <form class="mw-add" data-big><input class="field" name="w" placeholder="Your Hyperliquid address, 0x…" aria-label="Your Hyperliquid address" autocomplete="off" spellcheck="false" maxlength="120"><button type="submit" class="pillbtn accent">Show it</button><p class="mw-bad" role="alert"></p></form>
    <p>A public address is all it takes. Nothing to connect, nothing to sign, and Prism cannot trade. It is kept in this browser.</p>
    <button type="button" class="pillbtn" id="mwEx">Look at an example</button>
  </div>
  <div class="filters mw-bar" id="mwBar">
    <div class="seg" id="mwSeg" role="group" aria-label="Which wallet"></div>
    <div id="mwName"></div>
    <button type="button" class="pillbtn" id="mwDrop">${ic('trash')}<span>Remove</span></button>
    <span class="grow"></span>
    <span class="sub" id="mwAge"></span>
    <form class="mw-add"><input class="field" name="w" placeholder="Add a wallet, 0x…" aria-label="Add a wallet by its address" autocomplete="off" spellcheck="false" maxlength="120"><button type="submit" class="pillbtn">${ic('plus')}<span>Add</span></button><p class="mw-bad" role="alert"></p></form>
  </div>
  <div class="mw-m" id="mwMain">
    <section class="mw-l" aria-label="Positions"><div class="mw-row hd" id="mwHd"></div><div id="mwPos"></div></section>
    <section class="mw-r" aria-label="Profit and orders">
      <div class="mw-t"><b>Profit in all, since the first day</b><span class="grow"></span><span class="ps-hv" id="mwHover"></span></div>
      <div class="mw-pic"><div class="mw-air"><canvas aria-hidden="true"></canvas><div id="mwMarks"></div></div><div id="mwDays"></div></div>
      <div class="mw-t"><b>Waiting orders</b><span class="sub" id="mwOn"></span></div>
      <div id="mwOrders"></div>
    </section>
  </div>
</div>`;

/** o: { $, UI, keepUI, putIn, ink(name), mark(base), icon(dex), name(dex), rowsOf(base) → its live markets, row(key), fair(row): it has a funding rate and answers, answers(row), day(base): the usual move of a day,
 *  openCoin(base), AL: alerts.js, where() → 'wallets', 'chart' or '', busy(): the page is paused, redraw(): the charts on screen } */
export function createMyWallets(o) {
  const { $, AL, putIn } = o,
    root = $('#view-wallets');
  root.innerHTML = PAGE;
  const st = {
      on: o.UI.mw?.on || '', // the wallet shown, '' for all of them
      sort: o.UI.mw?.sort || 'usd',
      ex: null, // the example: { a, d }
      open: new Set(), // positions whose other DEXs are listed
      all: false, // every position is drawn, however many
      shut: 0, // no question before then: the server said there were too many
      cur: null,
    },
    D = new Map(), // address → { d: the last answer, at: when it was asked, bad: why there was none, n: how many times in a row }
    asked = [];
  let kept = stored(KEPT, {}),
    reading = false;
  const keepAlerts = () => localStorage.setItem(KEPT, JSON.stringify(kept)),
    shown = () => (st.ex ? [st.ex.a] : mine().filter((a) => !st.on || a === st.on)),
    answer = (a) => (st.ex?.a === a ? st.ex.d : D.get(a)?.d),
    rowOf = (p) => (p.k ? o.row(`hyperliquid:${p.k}`) : o.rowsOf(p.base).find((r) => r.venue === 'hyperliquid')),
    /** not read for minutes: what it holds may be closed, so nothing of it follows the prices any more */
    isOld = (a) => Date.now() - (answer(a)?.at ?? Date.now()) > OLD,
    live = (p) => {
      const r = rowOf(p),
        old = isOld(p.a);
      return { ...now(p, !old && r && o.answers(r) ? r : null, o.day(p.base)), old };
    },
    several = () => !st.ex && !st.on && mine().length > 1;

  // ---------- reading the accounts: one at a time ----------
  function due() {
    const t = Date.now(),
      where = o.where(),
      old = EVERY[where] || (Object.keys(kept).length ? EVERY.alerts : Infinity);
    if (document.hidden || reading || old === Infinity || t < st.shut) return '';
    while (asked.length && t - asked[0] > 60_000) asked.shift();
    if (asked.length >= A_MINUTE) return '';
    if (st.ex && where === 'wallets') return t - st.ex.at > old ? st.ex.a : '';
    const first = (a) => (shown().includes(a) ? 0 : 1),
      over = (x) => where === 'wallets' && x.d?.pos.some((p) => live({ ...p, a: x.d.a }).past); // it may be liquidated: the next reading says so
    return (
      mine()
        .filter((a) => {
          const x = D.get(a);
          return !x || t - x.at > (x.bad ? Math.min(60_000, 12_000 * 2 ** (x.n - 1)) : over(x) ? 15_000 : old);
        })
        .sort((a, b) => first(a) - first(b) || (D.get(a)?.at || 0) - (D.get(b)?.at || 0))[0] || ''
    );
  }
  async function ask(a) {
    const r = await fetch(`/api/wallet?a=${a}`).catch(() => null),
      d = r?.ok ? await r.json().catch(() => null) : null;
    if (d?.now) d.at += Date.now() - d.now; // by the clock of this browser
    return { d, many: r?.status === 429 };
  }
  async function read() {
    const a = due();
    if (!a) return;
    reading = true;
    asked.push(Date.now());
    const { d, many } = await ask(a);
    reading = false;
    if (many) st.shut = Date.now() + 15_000;
    if (st.ex?.a === a) {
      st.ex.at = Date.now();
      if (d) st.ex.d = d;
      st.cur = null;
      return paint();
    }
    if (!mine().includes(a)) return;
    const was = D.get(a);
    D.set(a, {
      d: d || was?.d || null,
      at: Date.now(),
      bad: d ? '' : many ? 'many' : 'mute',
      n: d ? 0 : (was?.n || 0) + 1,
    });
    if (d) follow(d);
    st.cur = null;
    paint();
    o.redraw();
    read();
  }
  /** the alerts set on a liquidation go where it went */
  function follow(d) {
    const back = adopt(AL.list, kept, d, STEPS);
    Object.assign(kept, back);
    const { move, gone, lost } = retune(kept, d, AL.list);
    for (const [id, v] of move) AL.setLevel(id, v);
    for (const id of gone) AL.remove(id);
    for (const id of [...gone, ...lost]) delete kept[id];
    if (gone.length || lost.length || Object.keys(back).length) keepAlerts();
  }

  // ---------- drawing ----------
  const ofWallet = (a) => (several() ? nameOf(a) : '');
  const NEED = {
    many: ['Too many wallets at once.', 'Hyperliquid answers so many a minute. It is asked again in a moment.'],
    mute: ['Hyperliquid did not answer.', 'It is asked again in a moment.'],
  };
  const LABELS = ['Profit now', 'Profit in all', 'Funding', 'Nearest liquidation', 'In the account'];
  function paint() {
    if (o.where() !== 'wallets') return;
    const l = shown(),
      none = !l.length;
    root.firstElementChild.classList.toggle('none', none);
    if (none) return;
    bar();
    const ws = l.map(answer).filter(Boolean);
    if (!ws.length) {
      const bad = NEED[D.get(l[0])?.bad];
      morph($('#mwSum'), waiting(...(bad || [`Reading your wallet${l.length > 1 ? 's' : ''}…`, 'From Hyperliquid, where every account is public.']), LABELS)); // prettier-ignore
      putIn($('#mwHd'), '');
      morph($('#mwPos'), '');
      morph($('#mwOrders'), '');
      putIn($('#mwOn'), '');
      air.set(null);
      st.cur = null;
      return;
    }
    const sig = ws.map((w) => `${w.a}${w.at}`).join();
    if (st.cur?.sig !== sig) {
      const same = st.cur?.who === l.join();
      st.cur = { sig, who: l.join(), w: together(ws) };
      if (!same) air.set(null);
      air.set(st.cur.w);
    }
    const W = st.cur.w,
      P = W.pos.map(live),
      T = totals(P, W);
    top(W, T);
    list(W, P);
    orders(W);
  }
  function top(W, T) {
    const late = shown().filter((a) => answer(a) && isOld(a)),
      then = late.length && `read ${since(Math.min(...late.map((a) => answer(a).at)))} ago`,
      why = late.some((a) => D.get(a)?.bad) ? 'Hyperliquid has not answered since.' : 'Being read again.',
      allOld = late.length === shown().length,
      [h, p] = allOld
        ? [
            `${then[0].toUpperCase()}${then.slice(1)}. ${why}`,
            'What is below is as it was then, at the prices of then. It may have changed since.',
          ]
        : say(T, W, { its: !!st.ex, on: ofWallet }),
      left = shown()
        .filter((a) => !answer(a))
        .map((a) => nameOf(a)),
      N = T.near,
      you = st.ex ? 'It' : 'You',
      s = st.ex ? 's' : '';
    root.firstElementChild.classList.toggle('old', allOld);
    morph(
      $('#mwSum'),
      `<div class="sm-h"><h1>${esc(h)}</h1><p>${esc(p)}${late.length && !allOld ? ` ${esc(late.map((a) => nameOf(a)).join(', '))}: ${then}, as it was then. ${why}` : ''}${left.length ? ` Without ${esc(left.join(', '))}, still being read.` : ''}</p></div>` +
        figure(LABELS[0], W.n1 ? much(T.pnl) : '--', W.n1 ? `on ${W.n1} position${W.n1 === 1 ? '' : 's'}` : 'nothing open', 'What the open positions have made or lost since they were opened, at the prices of now. Funding is not in it', cls(T.pnl)) +
        figure(LABELS[1], much(T.made), W.since ? `since ${dayOf(W.since)}` : '', "Everything made or lost on perps, open positions, funding and fees included. Hyperliquid's own count. Spot coins are not in it", cls(T.made)) +
        figure(T.fund == null || Math.abs(T.fund) < 0.005 ? LABELS[2] : T.fund < 0 ? `${you} pay${s} in funding` : `${you} receive${s} in funding`, T.fund == null ? '--' : `${daily(T.fund)}<small>a day</small>`, T.fund == null ? 'not known for now' : T.fundN < W.n1 ? `on ${T.fundN} of ${W.n1} positions` : 'at the rates of now', T.fund != null && T.fundN < W.n1 ? 'What these pay or receive in a day if the rates stay where they are. The rate of the others is not known for now' : 'What every open position pays or receives in a day if the rates stay where they are. They change every hour') +
        figure(LABELS[3], !N ? (W.n1 ? 'None' : '--') : N.past ? 'passed' : Math.abs(N.off) > 2 ? 'far' : plain(N.off), N ? `${esc(N.base)} ${N.side}${N.days != null && N.off != null && Math.abs(N.off) < 2 ? `, ${moves(N.days)}` : ''}` : '', N && N.off != null ? `How far ${N.base} has to go for this position to be closed by force${N.days == null ? '' : `: ${inDays(N)}`}` : '') +
        figure(LABELS[4], usd(T.av), W.n1 ? `${usd(T.long)} long, ${usd(T.short)} short` : '', 'Its perps account on Hyperliquid, open profit included. Spot coins are not counted'),
    ); // prettier-ignore
  }
  const HEAD = [
    ['usd', 'Size', 'In dollars, at the price of now'],
    ['', 'Entry', 'The average price it was opened at'],
    ['pnl', 'Profit', 'Since it was opened, funding not included'],
    ['off', 'To liquidation', 'How far the price has to go for Hyperliquid to close it by force. Beside it, how many times what the asset usually moves in a day'],
    ['fund', 'Funding a day', 'Below zero it pays, above zero it receives. At the rate of this hour'],
  ]; // prettier-ignore
  const SORT = {
    usd: (p) => -p.usd,
    pnl: (p) => -p.pnl,
    off: (p) => (p.past ? 0 : p.off == null ? 1e9 : Math.abs(p.off)),
    fund: (p) => p.fund ?? 1e12,
  };
  const alertOf = (p, x) => bellOf(AL.list, kept, p, x);
  const turnsOf = (p) => {
    const r = rowOf(p);
    return r && AL.list.find((z) => z.k === r.k && z.metric === 'funding' && z.value === 0 && z.active);
  };
  const set = (p) => STEPS.filter((x) => alertOf(p, x));
  function bells(p) {
    if (st.ex) return '';
    const S = stepsFor(p, set(p)),
      b = (attr, on, text, tip) => `<button type="button" ${attr} class="mw-c${on ? ' on' : ''}" aria-pressed="${!!on}" data-tip="${esc(tip)}" aria-label="${esc(tip)}">${text}</button>`,
      turn = p.rate == null ? '' : p.rate > 0 ? 'negative' : 'positive'; // prettier-ignore
    return S.length || turn
      ? `<span class="mw-al">${ic('bell')}${S.length ? `<span>Alert at</span>${S.map((x) => b(`data-x="${x}"`, alertOf(p, x), pc(x), `Rings when ${p.base} ${p.q > 0 ? 'falls' : 'rises'} to ${px(priceAt(p, x))}: ${pc(x)} from this liquidation. It follows if the liquidation moves`)).join('')}<span>from liquidation</span>` : ''}${turn ? b('data-f', turnsOf(p), 'when funding turns', `Rings when ${p.base} funding turns ${turn} on Hyperliquid: ${p.rate === 0 ? (p.q > 0 ? 'you would start to pay' : 'you would start to be paid') : (p.q > 0) === p.rate > 0 ? 'you would be paid instead of paying' : 'you would pay instead of being paid'}`) : ''}</span>`
      : ''; // prettier-ignore
  }
  function dexs(p, id) {
    const l = elsewhere(p, o.rowsOf(p.base), o.fair),
      b = worth(p, l),
      on = st.open.has(id),
      n = `${l.length} other DEX${l.length === 1 ? '' : 's'}`;
    if (!l.length) return ['', ''];
    return [
      `<button type="button" class="mw-f${b ? ' say' : ''}" data-dex aria-expanded="${on}">${b ? `<span>${against(p.fund, b.fund, `${o.icon(b.venue)}${esc(o.name(b.venue))}`)}</span>` : `<span>Its funding on ${n}</span>`}${ic('down')}</button>`,
      on
        ? `<div class="mw-dex"><p>The same ${usd(p.usd)} ${p.side}, at the rates of now. The DEXs with ${usd(roomFor(p))} of ${esc(p.base)} open or more.</p>${[{ venue: 'hyperliquid', rate: p.rate, fund: p.fund }, ...l].map((x, i) => `<span${i ? '' : ' class="here"'}>${o.icon(x.venue)}<b>${esc(o.name(x.venue))}</b><em>${pays(x.fund)}${Math.abs(x.fund || 0) < 0.005 ? '' : ' a day'}</em><i>${rate(x.rate)}${FUNIT_LABEL[FUNIT.u]}</i></span>`).join('')}</div>`
        : '',
    ]; // prettier-ignore
  }
  const idOf = (p) => `${p.a}|${p.k || p.base}`;
  function list(W, P) {
    putIn(
      $('#mwHd'),
      P.length
        ? `<span>Position</span>${HEAD.map(([k, l, tip]) => (k ? `<button type="button" data-s="${k}" aria-pressed="${st.sort === k}" class="${st.sort === k ? 'on' : ''}" data-tip="${tip}">${l}</button>` : `<span data-tip="${tip}">${l}</span>`)).join('')}`
        : '',
    );
    const by = SORT[st.sort] || SORT.usd,
      l = P.sort((a, b) => by(a) - by(b)),
      // the one close to its liquidation is drawn wherever the order puts it
      drawn = st.all ? l : l.filter((p, i) => i < DRAWN || close(p));
    morph(
      $('#mwPos'),
      drawn
        .map((p) => {
          const id = idOf(p),
            [other, all] = dexs(p, id),
            rings = bells(p),
            far = p.off == null || Math.abs(p.off) > 2;
          return `<article class="mw-p${p.old ? ' old' : ''}" data-id="${esc(id)}"><div class="mw-row"><button type="button" class="nm" data-coin="${esc(p.base)}" data-tip="Open its chart">${o.mark(p.base)}<b>${esc(p.base)}</b><i class="${p.side === 'long' ? 'up' : 'dn'}">${p.side}</i>${p.lev ? `<small>${p.lev}×</small>` : ''}${ofWallet(p.a) ? `<em>${esc(ofWallet(p.a))}</em>` : ''}</button><b data-l="Size">${usd(p.usd)}</b><b class="q" data-l="Entry">${px(p.e)}</b><b class="${cls(p.pnl, 0) && (p.pnl > 0 ? 'up' : 'dn')}" data-l="Profit">${much(p.pnl)}</b><b class="${close(p) ? 'near' : 'q'}" data-l="To liquidation"${p.liq ? ` data-tip="Liquidated when the mark price of Hyperliquid is at ${px(p.liq)}${p.cross ? '. est.: it shares its margin with the rest of the account, so this moves with the others. Read again every minute' : ''}"` : ' data-tip="Hyperliquid gives no liquidation price: the account holds enough for any"'}>${p.past ? 'passed' : far ? 'far' : plain(p.off)}${!far && p.days != null ? `<small>${moves(p.days)}</small>` : ''}</b><b class="q" data-l="Funding a day">${p.fund == null ? '--' : `${Math.abs(p.fund) < 0.005 ? '' : p.fund < 0 ? '−' : '+'}${daily(p.fund)}`}</b></div>${other || rings ? `<div class="mw-sub">${other || '<span></span>'}${rings}</div>` : ''}${all}</article>`;
        })
        .join('') +
        (l.length > DRAWN ? `<p class="mw-more"><button type="button" class="pillbtn" data-all>${st.all ? 'Show fewer' : `Show all ${l.length}`}</button></p>` : '') ||
        `<p class="mw-more">${!W.made && !W.av ? '' : 'Nothing open now.'}</p>`,
    ); // prettier-ignore
  }
  const KIND = { limit: '', stop: 'stop', take: 'take profit' };
  function orders(W) {
    const l = W.orders.list.slice(0, 14);
    putIn($('#mwOn'), W.orders.n ? `${W.orders.n}, the nearest first` : '');
    morph(
      $('#mwOrders'),
      l.length
        ? `<div class="mw-o hd"><span>Order</span><span>Size</span><span>At</span><span>Away</span><span>Since</span></div>${l
            .map((q) => {
              const r = rowOf(q),
                at = q.kind === 'limit' ? r?.mid : (r?.mark ?? r?.mid), // a stop waits for the mark price
                off = at > 0 && !isOld(q.a) && o.answers(r) ? q.px / at - 1 : q.off;
              return `<div class="mw-o"><button type="button" class="nm" data-coin="${esc(q.base)}"><i class="${q.side === 'buy' ? 'up' : 'dn'}">${q.side === 'buy' ? 'Buy' : 'Sell'}</i>${o.mark(q.base)}<b>${esc(q.base)}</b>${KIND[q.kind] ? `<em class="k">${KIND[q.kind]}</em>` : q.close ? '<em class="k">to close</em>' : ''}${ofWallet(q.a) ? `<em>${esc(ofWallet(q.a))}</em>` : ''}</button><b>${q.usd == null ? 'all of it' : usd(q.usd)}</b><b class="q">${px(q.px)}</b><b class="q">${plain(off)}</b><b class="q">${q.t ? since(q.t) : '--'}</b></div>`;
            })
            .join('')}${W.orders.n > l.length ? `<p class="mw-more">and ${W.orders.n - l.length} further away</p>` : ''}`
        : `<p class="mw-more">${W.orders.some ? 'Not read yet.' : 'None.'}</p>`,
    ); // prettier-ignore
  }
  function bar() {
    const l = mine(),
      a = st.ex?.a || (l.length === 1 ? l[0] : st.on),
      t = a && answer(a) ? answer(a).at : Math.min(...shown().map((x) => answer(x)?.at || Infinity));
    morph(
      $('#mwSeg'),
      st.ex
        ? '<span class="mw-exn">An example: one of the large accounts</span>'
        : l.length > 1
          ? [['', 'All added up'], ...l.map((x) => [x, nameOf(x)])]
              .map(([v, n]) => `<button type="button" data-v="${v}" class="${v === st.on ? 'on' : ''}" aria-pressed="${v === st.on}">${esc(n)}</button>`)
              .join('')
          : '',
    ); // prettier-ignore
    $('#mwName').hidden = !a || !!st.ex;
    if (a && !st.ex) nameField($('#mwName'), a, st.name === a);
    st.name = '';
    $('#mwDrop').hidden = !a;
    putIn($('#mwDrop span'), st.ex ? 'Close the example' : 'Remove');
    $('#mwDrop').classList.toggle('ex', !!st.ex);
    const s = Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
    $('#mwAge').classList.toggle('bad', s * 1000 > OLD);
    putIn($('#mwAge'), s == null ? '' : `<span data-tip="Prices and profits are live. What is held is read from Hyperliquid about once a minute">read ${s < 60 ? `${Math.max(1, s)} s` : `${Math.round(s / 60)} min`} ago</span>`); // prettier-ignore
  }
  const air = createAir({ box: $('.mw-air', root), marks: $('#mwMarks'), days: $('#mwDays'), hover: $('#mwHover') }, o);

  // ---------- what is pressed ----------
  const keep = () => o.keepUI('mw', { on: st.on, sort: st.sort });
  function pick(a) {
    st.on = a;
    st.all = false;
    st.cur = null;
    keep();
    paint();
    read();
  }
  for (const f of root.querySelectorAll('.mw-add')) {
    const w = f.elements.w,
      bad = f.querySelector('.mw-bad'),
      add = (sure) => {
        const a = addressIn(w.value);
        bad.textContent = '';
        if (!a && !sure) return;
        const why = addMine(w.value);
        bad.textContent = w.value.trim() ? why : '';
        if (why) return;
        w.value = '';
        st.ex = null;
        st.name = a; // its name is asked for straight away
        pick(mine().length > 1 ? a : '');
      };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      add(true);
    });
    w.addEventListener('input', () => add(false)); // pasted: no button to press
  }
  $('#mwEx').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Reading one…';
    // of the large accounts with a few positions, the smallest: the closest to what most people hold. The server follows it already: reading it takes nothing from the eight a minute
    const d = await fetch('/api/whales')
        .then((r) => r.json())
        .catch(() => null),
      l = [...(d?.best?.list || []), ...(d?.who || [])].filter((w) => w.p),
      few = l.filter((w) => w.n1 > 2 && w.n1 < 9 && w.p.off && w.usd > 300_000),
      x = few.sort((p, q) => p.usd - q.usd)[0] || l[0],
      w = x && (await ask(x.a)).d;
    b.disabled = false;
    b.textContent = w ? 'Look at an example' : 'No example yet: try again in a minute';
    if (!w) return;
    st.ex = { a: w.a, d: w, at: Date.now() };
    paint();
  });
  $('#mwDrop').addEventListener('click', () => {
    if (st.ex) {
      st.ex = null;
      st.cur = null;
      return paint();
    }
    const a = mine().length === 1 ? mine()[0] : st.on,
      n = nameOf(a),
      back = dropMine(a);
    // the alerts on its liquidations go with it, and come back with it
    const rang = Object.entries(kept).flatMap(([id, k]) => {
      const x = k.a === a && AL.list.find((z) => z.id === id && z.active);
      return x ? [[{ ...x }, k]] : [];
    });
    for (const [x] of rang) AL.remove(x.id);
    pick('');
    AL.note(`Removed ${n}`, 'Undo', () => {
      back();
      for (const [x, k] of rang) {
        const r = o.row(x.k);
        if (r) kept[AL.add(r, { metric: x.metric, op: x.op, value: x.value, on: x.on, of: x.of }, true).id] = k;
      }
      keepAlerts();
      pick(mine().length > 1 ? a : '');
    });
  });
  $('#mwSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b && b.dataset.v !== st.on) pick(b.dataset.v);
  });
  $('#mwHd').addEventListener('click', (e) => {
    const k = e.target.closest('[data-s]')?.dataset.s;
    if (!k) return;
    st.sort = k;
    keep();
    paint();
  });
  function ring(p, x) {
    const r = rowOf(p),
      al = alertOf(p, x);
    if (al) {
      delete kept[al.id];
      keepAlerts();
      return AL.remove(al.id);
    }
    if (!r) return AL.note('No live price for this market right now');
    const a = AL.add(r, { metric: 'price', op: p.q > 0 ? 'below' : 'above', value: priceAt(p, x), on: 'mark', of: tagOf(p, x) }, true); // prettier-ignore
    kept[a.id] = { a: p.a, base: p.base, k: p.k, side: p.side, x };
    keepAlerts();
    AL.note(`Rings when ${p.base} ${p.q > 0 ? 'falls' : 'rises'} to ${px(a.value)}, ${pc(x)} from your liquidation`);
  }
  function turns(p) {
    const r = rowOf(p),
      al = turnsOf(p);
    if (al) return AL.remove(al.id);
    if (!Number.isFinite(r?.rate1h)) return AL.note('No funding rate for this market right now');
    AL.add(r, { metric: 'funding', op: r.rate1h > 0 ? 'below' : 'above', value: 0 });
  }
  $('#mwMain').addEventListener('click', (e) => {
    const c = e.target.closest('[data-coin]');
    if (c) return o.openCoin(c.dataset.coin);
    if (e.target.closest('[data-all]')) {
      st.all = !st.all;
      return paint();
    }
    const id = e.target.closest('[data-id]')?.dataset.id,
      p = id && st.cur?.w.pos.find((q) => idOf(q) === id),
      b = e.target.closest('[data-x], [data-f], [data-dex]');
    if (!p || !b) return;
    if (b.dataset.x) ring(live(p), +b.dataset.x);
    else if ('f' in b.dataset) turns(live(p));
    else if (!st.open.delete(id)) st.open.add(id);
    paint();
  });
  window.addEventListener('prism:wallets', () => {
    // named, added or removed, here or in another tab
    for (const a of D.keys()) if (!mine().includes(a)) D.delete(a);
    if (st.on && !mine().includes(st.on)) st.on = '';
    st.cur = null;
    paint();
    o.redraw();
    read();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === KEPT) kept = stored(KEPT, {});
  });
  setInterval(() => {
    if (document.hidden) return;
    read();
    if (!o.busy()) paint();
  }, 1000);
  return {
    /** the page is opened */
    open() {
      paint();
      read();
    },
    /** one's own wallet, asked for from anywhere else: it is shown here, where its address is in no link */
    show(a) {
      st.ex = null;
      pick(mine().length > 1 ? a : '');
    },
    /** what is held of an asset in every wallet of the list, for the charts. ago: how long since it was read, when that is long */
    of(base) {
      const l = mine();
      return l.flatMap((a) =>
        (D.get(a)?.d?.pos || [])
          .filter((p) => p.base === base)
          .map((p) => ({
            ...live({ ...p, a }),
            wallet: l.length > 1 ? nameOf(a, shortOf(a)) : '',
            ago: isOld(a) ? since(answer(a).at) : '',
          })),
      );
    },
  };
}
