// The Trade button: one click opens the market on screen at its DEX. The arrow beside it lists every DEX that has the asset, the cheapest
// to enter first, each a link to that very market there (out.js).
import { esc, rate, gapText, FUNIT, FUNIT_LABEL } from '/format.js';
import { farSays } from '/coinbook.js';
import { ic } from '/icons.js';
import { goUrl, joinLink, paid } from '/out.js';

const pc = (v) => `${(v * 100).toFixed(3)}%`;
/** r: the market on screen · label: the words of the button */
export const tradeBtn = (r, name, label = 'Trade') =>
  `<div class="dd tradeDD"><a class="pillbtn trade" href="${esc(goUrl(r.venue, r))}" target="_blank" rel="noopener" aria-label="Trade ${esc(r.base)} on ${esc(name)}"><span>${label}</span>${ic('out')}</a><button type="button" class="pillbtn trade more" data-trade="${esc(r.k)}" aria-haspopup="true" aria-expanded="false" aria-label="Trade ${esc(r.base)} on another DEX" data-tip="Every DEX that has ${esc(r.base)}, the cheapest first">${ic('down')}</button><div class="dd-menu right trm"></div></div>`;

/** What a small market order costs in one market, as a part of its size: the fee and half the spread. sure: false when the spread is not known, or a pool adds something it does not say */
export function toEnter(r, fee, impact) {
  const half = r.spread != null ? r.spread / 2 : impact != null ? impact / 1e4 : null;
  return { cost: fee + (half || 0), sure: half != null };
}

/** rs: every market of the asset · x: { k: the one on screen, VN, vdot, fee(r), impact(r), borrow(r), tint(v), far(r): how far its price is from the others, null when it is not */
export function tradeMenu(rs, { k, VN, vdot, fee, impact, borrow, tint, far = () => null }) {
  const one = new Map();
  for (const r of rs) {
    const o = one.get(r.venue);
    if (!o || r.k === k || (o.k !== k && (r.oi || 0) > (o.oi || 0))) one.set(r.venue, r);
  } // a DEX can have two markets of it: the one on screen, or its largest
  const list = [...one.values()]
      .map((r) => ({ r, off: far(r), ...toEnter(r, fee(r), impact(r)) }))
      .sort(
        (a, b) =>
          (a.off != null) - (b.off != null) || b.sure - a.sure || a.cost - b.cost || (b.r.oi || 0) - (a.r.oi || 0),
      ),
    low = list.find((x) => x.sure && x.off == null)?.cost,
    base = rs[0]?.base || '';
  return `<div class="tm-h"><b>${esc(base)} on</b><span data-tip="A small market order: the taker fee and half the spread. What a larger one costs is on the page of the asset">Market order</span><span>Funding ${FUNIT_LABEL[FUNIT.u]}</span></div><div class="tm-l">${list.map(({ r, cost, sure, off }) => `<div class="tm-r${r.k === k ? ' me' : ''}"><a href="${esc(goUrl(r.venue, r))}" target="_blank" rel="noopener">${vdot(r.venue)}<b>${esc(VN(r.venue))}</b>${off != null ? `<em class="warn" data-tip="${farSays(off)}">${gapText(off)}</em>` : `<em class="${sure && cost - low < 1e-7 ? 'up' : ''}">${sure ? '' : 'from '}${pc(cost)}</em>`}${borrow(r) || r.rate1h == null ? `<em class="sub">${borrow(r) ? 'fee' : '--'}</em>` : `<em style="color:${tint(r.rate1h)}">${rate(r.rate1h)}</em>`}${ic('out')}</a>${joinLink(r.venue, VN(r.venue))}</div>`).join('')}</div><div class="tm-f"><button type="button" data-costs="${esc(base)}">What a larger order costs</button>${paid()}</div>`;
}
