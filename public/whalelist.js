// The whales one by one: the lists of the Whales page. The biggest, those the nearest to their liquidation, what they have just done, and the ones somebody follows.
// A row is a wallet: its star, its address, its largest position, then three figures. server/whales.mjs has read them.
import { esc, usd, px, pct, cls } from './format.js';
import { biggest, nearest, logo } from './whaledex.js';
import { ic } from './icons.js';
import { named, nameOf } from './mine.js';
import { firmOf, firmTip } from './funds.js';

const much = (v) => usd(v, { sign: true }),
  far = (v) => (Math.abs(v) < 0.001 ? '&lt;0.1%' : pct(Math.abs(v), 1).replace(/^[+−]/, '')),
  shortOf = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** "now", "12 min", "3 h", "2 d" */
export const since = (t, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
};
const DID = { opened: 'Opened', closed: 'Closed', added: 'Added to', cut: 'Cut', turned: 'Turned' };
const HEADS = {
  top: ['Largest position', 'Total open', 'Profit', 'To liquidation'],
  funds: ['Largest position', 'Total open', 'Profit', 'To liquidation'],
  near: ['Position', 'Liquidated at', 'Profit', 'To liquidation'],
  moves: ['Change', 'Size', 'Profit taken', 'When'],
  mine: ['Largest position', 'Last change', 'Profit', 'To liquidation'],
  best: ['Largest position', 'Return, 30 days', 'Profit, 30 days', 'Profit, 7 days'],
  waits: ['Open order', 'Price', 'Size', 'Distance'],
};
const TIPS = {
  top: 'All its positions of $100K or more, added up',
  funds: 'All its positions, added up',
  near: 'The liquidation price published by this DEX',
  moves: 'How much was bought or sold',
  mine: 'The last change of $100K or more, over a week',
  best: 'Of what the account is worth. Hyperliquid’s own count',
  waits: 'The price of its order. The average one when it has left several close to each other',
};
// what each of the four columns is sorted by, and a word for it
const BY = {
  top: [(x) => x.p?.usd, (x) => x.usd, (x) => x.pnl, (x) => gapOf(x.p)],
  funds: [(x) => x.p?.usd, (x) => x.usd, (x) => x.pnl, (x) => gapOf(x.p)],
  near: [(x) => x.p.usd, null, (x) => x.pnl, (x) => gapOf(x.p)],
  moves: [(x) => x.m?.base, (x) => x.m?.usd, (x) => x.m?.pnl, (x) => (x.m ? -x.m.t : null)],
  mine: [(x) => x.p?.usd, null, (x) => x.pnl, (x) => gapOf(x.p)],
  best: [(x) => x.p?.usd, (x) => x.roi, (x) => x.m, (x) => x.w],
  waits: [(x) => x.o.base, null, (x) => x.o.usd, (x) => Math.abs(x.o.off)],
};
const gapOf = (p) => (!p || p.past || p.off == null ? null : Math.abs(p.off));
/** the side a column starts from: names from A, distances and times from the nearest, money from the largest */
export const firstWay = (list, i) => ((i === 3 && list !== 'best') || (i === 0 && /moves|waits/.test(list)) ? 1 : -1);
/** the rows by a column. What has no figure there stays at the end, whichever way it goes */
export function sortRows(rows, list, sort) {
  const f = sort && BY[list]?.[sort.i];
  if (!f) return rows;
  return [...rows].sort((a, b) => {
    const x = f(a),
      y = f(b);
    if (x == null || y == null) return (x == null) - (y == null);
    return sort.dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
  });
}
const edge = (p) =>
  !p
    ? ['--', 'q']
    : p.past
      ? ['passed', 'q']
      : p.off == null
        ? [p.venue ? '--' : 'far', 'q']
        : [far(p.off), Math.abs(p.off) < 0.05 ? '' : 'q'];
const pos = (p, mark, { more = 0, of = '', word = '', size = true } = {}) =>
  p
    ? `<span class="wr-p">${word ? `<em>${word}</em>` : ''}${mark(p.base)}<b>${esc(p.base)}</b><i class="${p.side === 'long' ? 'up' : 'dn'}">${p.side}</i>${size ? `<b class="n">${usd(p.usd)}</b>` : ''}${more > 0 ? `<small data-tip="and ${more} more position${more > 1 ? 's' : ''}${of}">+${more}</small>` : ''}</span>`
    : '<span class="wr-p"><em>Nothing open now</em></span>';
/** the profit of the whole account; a phone has no column titles, so beside the position it says what that position makes, unless the list is sorted by the whole */
const made = (x, all) =>
  !all && x.n1 > 1 && x.p.pnl != null
    ? [
        `<span class="wd ${cls(x.pnl)}">${much(x.pnl)}</span><span class="ph ${cls(x.p.pnl)}">${much(x.p.pnl)}</span>`,
        '',
      ]
    : [much(x.pnl), cls(x.pnl)];
/** who made the most in a month, as one: where they lean the most */
const together = (b, mark) =>
  b?.net.length
    ? `<div class="wr-net"><span>Together they are</span>${b.net
        .slice(0, 3)
        .map(
          (x) =>
            `<span data-tip="${x.long} of them long, ${x.short} short. The difference, in dollars">${mark(x.base)}<b>${esc(x.base)}</b><i class="${x.usd > 0 ? 'up' : 'dn'}">${x.usd > 0 ? 'long' : 'short'}</i><b class="n">${usd(Math.abs(x.usd))}</b></span>`,
        )
        .join('')}</div>`
    : '';

/** list: top, best, waits, near, moves or mine · d: /api/whales · f: { said: { list, moves }, wallets } of the wallets followed · sort: { i: the column, dir } → { rows, html({ mark, on: the wallet beside the list, follows }) } */
export function listOf(list, d, f, dex = '', sort = null) {
  const mine = list === 'mine',
    all = !d
      ? []
      : mine
        ? f.wallets.map((a) => f.said?.list.find((x) => x.a === a) || { a, n: shortOf(a), wait: !f.said })
        : list === 'top'
          ? biggest(d, dex)
          : list === 'best'
            ? d.best?.list || []
            : list === 'funds'
              ? d.funds?.list || []
              : list === 'waits'
                ? (d.wait || []).map((o) => ({ a: o.a, n: o.n, o }))
                : list === 'near'
                  ? nearest(d, dex).map((p) => ({ a: p.a, n: p.n, p, pnl: p.pnl, dexes: p.dexes }))
                  : (d.moves || []).map((m) => ({ a: m.a, n: shortOf(m.a), m })),
    rows = sortRows(all, list, sort).slice(0, 100);
  const cells = (x, mark) => {
    if (x.m?.kind) {
      const m = x.m;
      return [
        pos(m, mark, { word: DID[m.kind], size: false }),
        [usd(m.usd), ''],
        m.pnl != null ? [much(m.pnl), cls(m.pnl)] : [m.left ? `${usd(m.left)} left` : '--', 'q'],
        [since(m.t), since(m.t) === 'now' ? 'q' : 'q ago'],
      ];
    }
    if (x.o) {
      const o = x.o;
      return [
        `<span class="wr-p"><i class="${o.side === 'buy' ? 'up' : 'dn'}">${o.side === 'buy' ? 'Buy' : 'Sell'}</i>${mark(o.base)}<b>${esc(o.base)}</b>${o.close ? `<em data-tip="This order only closes a position: its ${o.side === 'buy' ? 'short' : 'long'} ends there">to close</em>` : ''}</span>`,
        [px(o.px), ''],
        [usd(o.usd), ''],
        [`<span class="wr-at">at ${px(o.px)}, </span>${far(o.off)}`, Math.abs(o.off) < 0.02 ? '' : 'q'],
      ];
    }
    if (list === 'best')
      return [
        x.at ? pos(x.p, mark, { more: x.n1 - 1 }) : '<span class="wr-p"><em>Reading…</em></span>',
        [pct(x.roi, 0), 'q'],
        [much(x.m), cls(x.m)],
        [much(x.w), cls(x.w)],
      ];
    const m = mine && f.said?.moves.find((y) => y.a === x.a);
    return [
      x.wait
        ? '<span class="wr-p"><em>Reading…</em></span>'
        : pos(x.p, mark, { more: x.n1 - 1, of: list === 'top' ? ' of $100K or more' : '' }),
      list === 'near'
        ? [px(x.p.liq), '']
        : mine
          ? m
            ? [`${DID[m.kind].replace(' to', '')} ${usd(m.usd)}`, '']
            : ['none', 'q']
          : [usd(x.usd), ''],
      x.pnl == null || !x.p ? ['--', 'q'] : made(x, sort?.i === 2),
      edge(x.p),
    ];
  };
  const row = (x, { mark, on, follows }) => {
    const venues = x.dexes || ['hyperliquid'],
      y = follows(x.a),
      [p, ...c] = cells(x, mark);
    const star = venues.includes('hyperliquid')
      ? `<button type="button" class="star${y ? ' on' : ''}" data-tip="Follow on Hyperliquid" aria-pressed="${y}" aria-label="${y ? 'Stop following' : 'Follow'} ${esc(nameOf(x.a, x.n))}">${ic('star')}</button>`
      : '<span class="star"></span>';
    return `<div class="wr${x.m?.kind ? ' mv' : x.o ? ' wt' : list === 'best' ? ' bs' : ''}${x.a === on ? ' on' : ''}" data-a="${esc(x.a)}">${star}<button type="button" class="wr-a${named(x.a) || firmOf(x.a) ? ' nmd' : ''}" aria-label="Open ${esc(nameOf(x.a, x.n))} on ${esc(venues.join(', '))}"${named(x.a) ? ` data-tip="${esc(x.n)}"` : firmOf(x.a) ? ` data-tip="${esc(`${x.n} · ${firmTip(x.a)}`)}"` : ''}><span class="wd-logos">${venues.map(logo).join('')}</span>${esc(nameOf(x.a, x.n))}</button>${p}${c.map(([v, k]) => `<b class="${k}">${v}</b>`).join('')}${ic('right')}</div>`;
  };
  return {
    rows,
    html: (o) => {
      const h = HEADS[list],
        head = (t, i) => {
          const tip = i === 1 ? ` data-tip="${TIPS[list]}"` : '',
            on = sort?.i === i;
          return BY[list][i]
            ? `<span><button type="button" class="wr-s${on ? ' on' : ''}" data-sort="${i}"${tip} aria-label="${t}, ${on ? (sort.dir > 0 ? 'sorted from the lowest' : 'sorted from the highest') : 'sort by it'}">${t}<i>${on && sort.dir > 0 ? '↑' : '↓'}</i></button></span>`
            : `<span${tip}>${t}</span>`;
        };
      if (!rows.length && dex && dex !== 'hyperliquid') {
        const name = dex === 'gmx' ? 'GMX' : 'Lighter';
        const message =
          list === 'near' && dex === 'gmx'
            ? 'GMX does not give a liquidation price in this feed.'
            : !d?.venues?.[dex]?.at
              ? `Waiting for ${name} positions…`
              : list === 'near'
                ? 'No Lighter positions of $1M or more within 15% of liquidation.'
                : `No recent ${name} accounts with $500K open in this sample.`;
        return `<div class="wr-no"><span>${message}</span></div>`;
      }
      if (!rows.length)
        return `<div class="wr-no">${
          mine
            ? '<b>Follow a whale</b><span>Press the star of a whale, or paste any wallet above and follow it. Prism rings when it opens, adds, cuts or closes $100K or more, here and on Telegram.</span>'
            : !d?.accounts || list === 'top'
              ? '<span>Reading the largest accounts…</span>'
              : list === 'moves'
                ? '<span>Nothing yet. A change of $500K or more shows here once a wallet has been read twice.</span>'
                : `<span>${{ best: 'Reading who made the most in the last 30 days…', waits: 'Reading their open orders…', funds: 'Reading the market makers and the funds…' }[list] || 'None right now.'}</span>`
        }</div>`;
      return `${list === 'best' ? together(d?.best, o.mark) : list === 'funds' ? together(d?.funds, o.mark) : ''}<div class="wr hd${list === 'waits' ? ' wt' : ''}"><span></span><span>Wallet</span>${h.map(head).join('')}<span></span></div>${rows.map((x) => row(x, o)).join('')}`;
    },
  };
}
