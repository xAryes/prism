// The spot side of the first page: the coins themselves, and shares sold as tokens, on Hyperliquid and on Solana's DEXs. One line for each
// asset, everything added up; a click opens the places one by one. /api/spot is read again every fifteen seconds while the table is on screen.
import { usd, px, pct, gapText, cls, VENUE_COLOR } from './format.js';
import { inScope, scopeName, shareBar } from './coins.js';
import { spotRows, spotPx, people } from './assetpage.js';

/** the places whose spot market is read (server/spot.mjs) */
export const SPOT_ON = new Set(['hyperliquid', 'dex']);
// id, title, class, share of the width, what it means
const COLS = [
  ['base', 'Asset', '', 16.5],
  [
    'px',
    'Price',
    'r',
    8,
    'On the place picked above, else on the one that leads. Grey when nothing has traded for ten minutes',
  ],
  ['ch24', '24h', 'r', 11.5],
  ['vol', 'Spot volume 24h', 'r', 10.5, 'Every exchange added up'],
  ['where', 'Largest share', '', 12, 'Where most of its spot volume is, and how much of it. The bar is all of it'],
  ['n', 'Places', 'r', 7.5],
  ['liq', 'Liquidity', 'r', 10.5, "What sits in the pools of Solana's DEXs, both sides"],
  ['holders', 'Holders', 'r', 9, 'Wallets that hold its most traded token'],
  [
    'basis',
    'Perp vs spot',
    'r',
    8.5,
    'How far the leading perp is above or below this price, both taken at the same moment. In bps, hundredths of a percent',
  ],
  ['pvol', 'Perp volume 24h', 'r', 10, 'On the DEXs picked above'],
  ['ratio', 'Perp / spot', 'r', 7.5, 'Dollars of perps traded for one dollar of spot'],
  ['mcap', 'Market cap', 'r', 8],
];

export function createSpot({
  perpsOf,
  S,
  $,
  esc,
  VN,
  vdot,
  name,
  pass,
  spark,
  figOf,
  mcap,
  openCoin,
  putRows,
  sortHead,
  sortMark,
  sortBy,
  UI,
}) {
  const D = { rows: [], at: 0, asked: 0, on: '', open: null, detail: new Map() },
    SORT = { key: 'vol', dir: -1, ...UI.spsort },
    T = $('#spotTable'),
    body = $('#spotBody'),
    nil = '<span class="nil">--</span>';
  if (!COLS.some((c) => c[0] === SORT.key)) SORT.key = 'vol';
  T.querySelector('colgroup').innerHTML = COLS.map(([id, , , w]) => `<col class="c-${id}" style="width:${w}%">`).join(
    '',
  );
  T.tHead.innerHTML = `<tr>${COLS.map(([id, l, c, , tip]) => `<th class="${c} c-${id}" data-s="${id}"${{ vol: ' data-sh="Volume" data-md="Spot 24h"', pvol: ' data-md="Perps 24h"', mcap: ' data-md="Mkt cap"' }[id] || ''}${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</th>`).join('')}</tr>`;
  sortHead('#spotTable', SORT, 'spsort', () => render());

  /** the places the table is about, '' for all of them; solo: the only one */
  const onOf = () => (S.venue ? [...SPOT_ON].filter((v) => inScope(v, S.venue)).join() : ''),
    soloOf = () => {
      const on = onOf();
      return on && !on.includes(',') ? on : null;
    };
  /** the assets that pass the filters, with the figures of the venues picked. The perps of a place that has none are those of every DEX */
  function lines() {
    const out = [],
      perps = perpsOf(S.venue);
    for (const x of D.rows) {
      const f = figOf(x.base, '');
      if (!f || !pass(f.L)) continue;
      const on = S.venue ? x.venues.filter(([v]) => inScope(v, S.venue)) : x.venues;
      if (!on.length) continue;
      const vol = on.reduce((a, [, v]) => a + v, 0),
        p = perps ? figOf(x.base, perps) : f;
      out.push({
        ...x,
        f,
        on,
        vol,
        all: x.venues.reduce((a, [, v]) => a + v, 0),
        pvol: p?.vol24 || null,
        ratio: p?.vol24 && vol > 0 ? p.vol24 / vol : null,
        mcap: mcap(x.base),
      });
    }
    const solo = soloOf();
    return sortBy(out, SORT, {
      base: (x) => x.base,
      px: (x) => x.px,
      ch24: (x) => x.ch24,
      vol: (x) => x.vol,
      where: (x) => (x.vol ? x.on[0][1] / (solo ? x.all : x.vol) : null),
      n: (x) => (solo ? x.venues : x.on).length,
      liq: (x) => x.liq,
      holders: (x) => x.holders,
      basis: (x) => x.basis,
      pvol: (x) => x.pvol,
      ratio: (x) => x.ratio,
      mcap: (x) => x.mcap?.mcap,
    });
  }
  function where(x, solo) {
    if (!(x.vol > 0)) return nil;
    if (solo) {
      const part = x.vol / x.all;
      return `<span class="wsit" data-tip="${esc(`${VN(solo)} trades ${usd(x.vol)} of the ${usd(x.all)} of ${x.base} bought and sold in 24 hours on the places read here`)}">${shareBar([[part, VENUE_COLOR[solo]]])}<span>${(part * 100).toFixed(part < 0.1 ? 1 : 0)}%</span></span>`;
    }
    const w = Math.max(...x.on.map(([v]) => VN(v).length)),
      of = (v) => v / x.vol,
      [top, most] = x.on[0];
    return `<span class="wsit" data-tip="${esc(x.on.map(([v, n]) => `${VN(v).padEnd(w)}  ${usd(n).padStart(8)}  ${(of(n) * 100).toFixed(of(n) < 0.1 ? 1 : 0).padStart(4)}%`).join('\n'))}">${shareBar(x.on.map(([v, n]) => [of(n), VENUE_COLOR[v]]))}${vdot(top)}<span>${(of(most) * 100).toFixed(0)}%</span></span>`;
  }
  const row = (x, solo) =>
    `<tr class="mrow${D.open === x.base ? ' open' : ''}" data-b="${esc(x.base)}" tabindex="0" aria-expanded="${D.open === x.base}"><td class="c-base">${name(x.f.L)}</td><td class="r c-px"><span class="price">${spotPx(x)}</span></td><td class="r c-ch24"><span class="cw">${spark(x.base, x.ch24)}<span class="p ${cls(x.ch24)}">${pct(x.ch24)}</span></span></td><td class="r c-vol">${usd(x.vol)}</td><td class="c-where">${where(x, solo)}</td><td class="r c-n">${(solo ? x.venues : x.on).length}</td><td class="r c-liq">${x.liq ? usd(x.liq) : nil}</td><td class="r c-holders">${x.holders ? people(x.holders) : nil}</td><td class="r c-basis">${x.basis == null ? nil : `<span class="${Math.abs(x.basis) > 1e-3 ? 'far' : ''}">${gapText(x.basis)}</span>`}</td><td class="r c-pvol">${x.pvol ? usd(x.pvol) : nil}</td><td class="r c-ratio">${x.ratio == null ? nil : `${x.ratio < 0.05 ? '&lt;0.1' : x.ratio < 10 ? x.ratio.toFixed(1) : Math.round(x.ratio).toLocaleString('en-US')}×`}</td><td class="r c-mcap">${x.mcap ? usd(x.mcap.mcap) : nil}</td></tr>`;
  /** the places of the asset that is open */
  function more(x) {
    const l = D.detail.get(x.base)?.rows;
    return `<tr class="xrow" data-b="${esc(x.base)}|x"><td colspan="${COLS.length}"><div class="sp-x">${l?.length ? `<table class="grid">${$('#coinSpotT').tHead.outerHTML}<tbody>${spotRows(l, { VN, icon: vdot })}</tbody></table>` : `<div class="note">${l ? 'Nobody lists it at the moment.' : 'Reading the lists…'}</div>`}<button type="button" class="pillbtn" data-coin="${esc(x.base)}">Open the ${esc(x.base)} page</button></div></td></tr>`;
  }
  function render() {
    if (S.view !== 'markets' || S.kind !== 'spot') return;
    const l = lines(),
      n = D.rows.filter((x) => figOf(x.base, '')).length,
      solo = soloOf();
    sortMark('#spotTable', SORT);
    T.classList.toggle('sol', S.venue === 'solana' || S.venue === 'dex');
    if (D.on !== onOf()) load();
    const th = T.querySelector('th.c-where'),
      said = solo ? 'Its share of spot' : 'Largest share';
    if (th.firstChild.data !== said) {
      th.firstChild.data = said;
      th.dataset.tip = solo
        ? 'What it trades out of the spot volume of the asset, every place added up'
        : 'Where most of its spot volume is, and how much of it. The bar is all of it';
      T.querySelector('th.c-n').dataset.tip = solo ? 'How many of the places read here list it' : '';
    }
    if (D.open && !l.some((x) => x.base === D.open)) D.open = null;
    putRows(
      body,
      l.length
        ? l.flatMap((x) => (x.base === D.open ? [row(x, solo), more(x)] : [row(x, solo)]))
        : [
            `<tr class="empty"><td colspan="${COLS.length}">${!D.rows.length ? 'Reading the lists…' : S.venue && !D.rows.some((x) => x.venues.some(([v]) => inScope(v, S.venue))) ? `${esc(VN(S.venue) || scopeName(S.venue))} has no spot market here. <button class="pillbtn accent" data-clearf>Every place</button>` : 'Nothing matches these filters. <button class="pillbtn accent" data-clearf>Clear filters</button>'}</td></tr>`,
          ],
    );
    const sum = l.reduce((a, x) => a + x.vol, 0);
    $('#countLbl').textContent = l.length
      ? `${l.length === n ? n : `${l.length} of ${n}`} assets, ${usd(sum)} in 24h`
      : '';
  }
  async function load() {
    const on = onOf();
    if (D.on === on && Date.now() - D.asked < 12_000) return;
    D.asked = Date.now();
    D.on = on;
    const d = await fetch(`/api/spot${on ? `?on=${on}` : ''}`)
      .then((r) => r.json())
      .catch(() => null);
    if (D.on !== on) return;
    if (!d?.rows) {
      D.asked = 0;
      return;
    }
    const first = !D.rows.length;
    D.rows = d.rows;
    D.at = Date.now();
    if (D.open) detail(D.open);
    render();
    if (first) api.onFirst?.();
    // newer lists are on their way
    if (d.soon)
      setTimeout(() => {
        D.asked = 0;
        if (S.view === 'markets' && S.kind === 'spot') load();
      }, 1500);
  }
  async function detail(base) {
    const d = await fetch(`/api/spot?base=${encodeURIComponent(base)}`)
      .then((r) => r.json())
      .catch(() => null);
    if (Array.isArray(d)) {
      D.detail.set(base, { rows: d });
      render();
    }
  }
  const toggle = (b) => {
    D.open = D.open === b ? null : b;
    if (D.open) detail(b);
    render();
  };
  body.addEventListener('click', (e) => {
    const go = e.target.closest('[data-coin]');
    if (go) return openCoin(go.dataset.coin);
    if (e.target.closest('.star, .xrow')) return;
    const tr = e.target.closest('tr.mrow[data-b]');
    if (tr) toggle(tr.dataset.b);
  });
  body.addEventListener('keydown', (e) => {
    const tr = e.target.closest?.('tr.mrow');
    if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      toggle(tr.dataset.b);
    }
  });
  setInterval(() => {
    if (S.view === 'markets' && S.kind === 'spot' && !document.hidden && !S.paused) load();
  }, 5000);
  const api = { render, load, rows: () => D.rows, lines, onFirst: null };
  return api;
}
