// The whales one by one: the lists of the Whales page. The biggest, those the nearest to their liquidation, what they have just done, and the ones somebody follows.
// A row is a wallet: its star, its address, its largest position, then three figures. server/whales.mjs has read them.
import { esc, usd, px, pct, cls } from './format.js';
import { ic } from './icons.js';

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
  top: ['Biggest position', 'All positions', 'Profit', 'To liquidation'],
  near: ['Position', 'Liquidated at', 'Profit', 'To liquidation'],
  moves: ['What it did', 'Size', 'Result', 'Ago'],
  mine: ['Biggest position', 'Last change', 'Profit', 'To liquidation'],
};
const TIPS = {
  top: 'What it has open on Hyperliquid, its positions of $100K or more added up',
  near: 'The price at which Hyperliquid closes this position by force',
  moves: 'How much was bought or sold',
  mine: 'The last change of $100K or more, over a week',
};
const edge = (p) =>
  !p
    ? ['--', 'q']
    : p.past
      ? ['passed', 'q']
      : p.off == null
        ? ['far', 'q']
        : [far(p.off), Math.abs(p.off) < 0.05 ? '' : 'q'];
const pos = (p, mark, { more = 0, word = '', size = true } = {}) =>
  p
    ? `<span class="wr-p">${word ? `<em>${word}</em>` : ''}${mark(p.base)}<b>${esc(p.base)}</b><i class="${p.side === 'long' ? 'up' : 'dn'}">${p.side}</i>${size ? `<b class="n">${usd(p.usd)}</b>` : ''}${more > 0 ? `<small data-tip="and ${more} more position${more > 1 ? 's' : ''} of $100K or more">+${more}</small>` : ''}</span>`
    : '<span class="wr-p"><em>Nothing of $100K or more</em></span>';

/** list: top, near, moves or mine · d: /api/whales · f: { said: { list, moves }, wallets } of the wallets followed → { rows, html({ mark, on: the wallet beside the list, follows }) } */
export function listOf(list, d, f) {
  const mine = list === 'mine',
    rows = !d
      ? []
      : mine
        ? f.wallets.map((a) => f.said?.list.find((x) => x.a === a) || { a, n: shortOf(a), wait: !f.said })
        : list === 'top'
          ? d.who || []
          : list === 'near'
            ? (d.near || []).map((p) => ({ a: p.a, n: p.n, p, pnl: p.pnl }))
            : (d.moves || []).map((m) => ({ a: m.a, n: shortOf(m.a), m }));
  const cells = (x, mark) => {
    if (x.m) {
      const m = x.m;
      return [
        pos(m, mark, { word: DID[m.kind], size: false }),
        [usd(m.usd), ''],
        m.pnl != null ? [much(m.pnl), cls(m.pnl)] : [m.left ? `${usd(m.left)} left` : '--', 'q'],
        [since(m.t), since(m.t) === 'now' ? 'q' : 'q ago'],
      ];
    }
    const m = mine && f.said?.moves.find((y) => y.a === x.a);
    return [
      x.wait ? '<span class="wr-p"><em>Reading…</em></span>' : pos(x.p, mark, { more: x.n1 - 1 }),
      list === 'near'
        ? [px(x.p.liq), '']
        : mine
          ? m
            ? [`${DID[m.kind].replace(' to', '')} ${usd(m.usd)}`, '']
            : ['none', 'q']
          : [usd(x.usd), ''],
      x.pnl == null || !x.p ? ['--', 'q'] : [much(x.pnl), cls(x.pnl)],
      edge(x.p),
    ];
  };
  const row = (x, { mark, on, follows }) => {
    const y = follows(x.a),
      [p, ...c] = cells(x, mark);
    return `<div class="wr${x.m ? ' mv' : ''}${x.a === on ? ' on' : ''}" data-a="${esc(x.a)}"><button type="button" class="star${y ? ' on' : ''}" aria-pressed="${y}" aria-label="${y ? 'Stop following' : 'Follow'} ${esc(x.n)}">${ic('star')}</button><button type="button" class="wr-a" aria-label="Open ${esc(x.n)}">${esc(x.n)}</button>${p}${c.map(([v, k]) => `<b class="${k}">${v}</b>`).join('')}${ic('right')}</div>`;
  };
  return {
    rows,
    html: (o) => {
      const h = HEADS[list];
      if (!rows.length)
        return `<div class="wr-no">${
          mine
            ? '<b>Follow a whale</b><span>Press the star of a whale. Prism rings when it opens, adds, cuts or closes $100K or more, here and on Telegram.</span>'
            : !d?.accounts || list === 'top'
              ? '<span>Reading the largest accounts…</span>'
              : list === 'moves'
                ? '<span>Nothing yet. A change of $500K or more shows here once a wallet has been read twice.</span>'
                : '<span>None right now.</span>'
        }</div>`;
      return `<div class="wr hd"><span></span><span>Wallet</span><span>${h[0]}</span><span data-tip="${TIPS[list]}">${h[1]}</span><span>${h[2]}</span><span>${h[3]}</span><span></span></div>${rows.map((x) => row(x, o)).join('')}`;
    },
  };
}
