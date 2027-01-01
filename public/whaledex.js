// The lists share addresses, never identities. Only Hyperliquid supplies a history.
import { esc, VENUE_ICON, VENUE_SHORT, px, usd, cls } from './format.js';

export const logo = (id) =>
  `<img class="vic" src="/venues/${esc(VENUE_ICON[id])}" alt="${esc(VENUE_SHORT[id])}" data-tip="${esc(VENUE_SHORT[id])}">`;
const outside = (d) => [...(d?.venues?.gmx?.pos || []), ...(d?.venues?.lighter?.pos || [])];

export function biggest(d, dex) {
  const by = new Map();
  if (!dex || dex === 'hyperliquid')
    for (const x of d.who || []) by.set(x.a.toLowerCase(), { ...x, a: x.a.toLowerCase(), dexes: ['hyperliquid'] });
  for (const p of outside(d)) {
    if (dex && p.venue !== dex) continue;
    const a = p.a.toLowerCase(),
      x = by.get(a) || { a, n: p.n, usd: 0, pnl: 0, n1: 0, dexes: [] };
    if (!x.dexes.includes(p.venue)) x.dexes.push(p.venue);
    x.n1++;
    x.usd += p.usd;
    x.pnl = x.pnl == null || p.pnl == null ? null : x.pnl + p.pnl;
    if (!x.p || p.usd > x.p.usd) x.p = p;
    by.set(a, x);
  }
  return [...by.values()].sort((a, b) => b.p.usd - a.p.usd);
}

export function nearest(d, dex) {
  const rows = !dex || dex === 'hyperliquid' ? [...(d.near || [])] : [];
  if (!dex || dex === 'lighter')
    for (const p of d.venues?.lighter?.pos || [])
      if (p.usd >= 1e6 && p.off != null && Math.abs(p.off) < 0.15 && !p.past) rows.push(p);
  // Show the closest liquidation once per wallet. Its detail still has the other positions.
  const by = new Map();
  for (const p of rows.sort((a, b) => Math.abs(a.off) - Math.abs(b.off))) {
    const a = p.a.toLowerCase(),
      id = p.venue || 'hyperliquid';
    if (!by.has(a)) by.set(a, { ...p, a, dexes: [id] });
    else if (!by.get(a).dexes.includes(id)) by.get(a).dexes.push(id);
  }
  return [...by.values()];
}

export function holdings(d, a) {
  const extra = outside(d)
    .filter((p) => p.a.toLowerCase() === a)
    .sort((p, q) => q.usd - p.usd);
  const hl =
    !extra.length ||
    [d.who, d.near, d.moves, d.wait, d.best?.list].some((l) => l?.some((x) => x.a.toLowerCase() === a));
  return { extra, hl };
}

export function snapshots(extra, mark, since) {
  return ['gmx', 'lighter']
    .map((id) => {
      const rows = extra.filter((p) => p.venue === id);
      if (!rows.length) return '';
      const time = since(Math.min(...rows.map((p) => p.at)));
      return `<section class="wd-venue"><h2>${logo(id)}${esc(VENUE_SHORT[id])}<small>Read ${time === 'now' ? time : time + ' ago'}</small></h2>
      <p>${id === 'gmx' ? 'Arbitrum positions of $100K or more. No liquidation price in this feed.' : 'Positions of $100K or more from recent trades. Some accounts may be missing.'} Open profit only.</p>
      ${rows
        .map(
          (
            p,
          ) => `<div class="wd-pos"><span>${mark(p.base)}<b>${esc(p.base)}</b> <i class="${p.side === 'long' ? 'up' : 'dn'}">${esc(p.side)}</i></span>
        <span>Size<b>${usd(p.usd)}</b></span><span>Entry<b>${px(p.e)}</b></span>
        <span>Profit<b class="${cls(p.pnl)}">${p.pnl == null ? '--' : usd(p.pnl, { sign: true })}</b></span>
        ${id === 'lighter' ? `<span>Liquidation<b>${p.past ? 'passed' : p.liq ? px(p.liq) : '--'}</b></span>` : ''}</div>`,
        )
        .join('')}</section>`;
    })
    .join('');
}
