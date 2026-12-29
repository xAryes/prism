// The page of one asset: its colour, what is going on, where it trades, its large accounts, every DEX side by side, and the thing itself on the spot market.
// Everything here returns HTML or a value; app.js places it and keeps it fresh.
import { esc, usd, px, pct, gapText, spr, cls, rate, VENUE_COLOR, VENUE_KIND } from '/format.js';
import { KIND_NAME } from '/coins.js';
import { card } from '/openrow.js';
import {
  READS,
  payInk,
  wordX,
  scale,
  scaleX,
  times,
  sides,
  lean,
  say,
  span,
  volTip,
  fundTip,
  paying,
} from '/insight.js';

const part = (v) => (v >= 0.995 ? '100%' : v < 0.001 ? '<0.1%' : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`);

// ---------- the colours of an asset, read from its logo ----------
const TINT = new Map();
/** [main hue, second hue] of a logo, null when it is black and white or not read yet. done() is called once it is known. */
export function tintOf(base, src, done) {
  if (TINT.has(base) || !src) return TINT.get(base) || null;
  TINT.set(base, null);
  const img = new Image();
  img.onload = () => {
    try {
      TINT.set(base, hues(img));
    } catch {
      /* no colour then */
    }
    done?.();
  };
  img.src = src;
  return null;
}
function hues(img) {
  const n = 40,
    c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data,
    bin = new Float64Array(36);
  let all = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i] / 255,
      gr = d[i + 1] / 255,
      b = d[i + 2] / 255,
      hi = Math.max(r, gr, b),
      lo = Math.min(r, gr, b),
      k = hi - lo;
    all++;
    if (k < 0.18) continue;
    const h = hi === r ? ((gr - b) / k + 6) % 6 : hi === gr ? (b - r) / k + 2 : (r - gr) / k + 4;
    bin[Math.floor(h * 6) % 36] += k;
  }
  const near = (i) => bin[(i + 35) % 36] + bin[i] + bin[(i + 1) % 36],
    hue = (i) => {
      let s = 0,
        w = 0;
      for (const j of [-1, 0, 1]) {
        const v = bin[(i + j + 36) % 36];
        s += (i + j + 0.5) * v;
        w += v;
      }
      return Math.round(((s / w) * 10 + 360) % 360);
    };
  let a = 0;
  for (let i = 1; i < 36; i++) if (near(i) > near(a)) a = i;
  if (near(a) < all * 0.03) return null;
  let z = -1;
  for (let i = 0; i < 36; i++) {
    const far = Math.min(Math.abs(i - a), 36 - Math.abs(i - a));
    if (far >= 5 && near(i) > near(a) * 0.3 && (z < 0 || near(i) > near(z))) z = i;
  }
  return [hue(a), z < 0 ? null : hue(z)];
}
/** the two colours as CSS variables: --c1 and --c2 (grey when the logo has none) */
export const tintVars = (t) =>
  t
    ? `--c1:hsl(${t[0]} 78% 58%);--c2:hsl(${t[1] ?? (t[0] + 24) % 360} 74% 56%)`
    : '--c1:hsl(0 0% 62%);--c2:hsl(0 0% 46%)';

// ---------- where it trades ----------
/** The markets of an asset by kind of venue, the largest kind first: [{ kind, name, rows, oi, vol }] */
export function byKind(rs) {
  const g = new Map();
  for (const r of rs) {
    const k = VENUE_KIND[r.venue] || 'dex';
    let x = g.get(k);
    if (!x) g.set(k, (x = { kind: k, name: KIND_NAME[k], rows: [], oi: 0, vol: 0 }));
    x.rows.push(r);
    x.oi += r.oi || 0;
    x.vol += r.vol24 || 0;
  }
  return [...g.values()]
    .map((x) => ({ ...x, rows: x.rows.sort((a, b) => (b.oi || 0) - (a.oi || 0) || (b.vol24 || 0) - (a.vol24 || 0)) }))
    .sort((a, b) => b.oi - a.oi);
}
/** Open interest venue by venue: a bar, the largest venues, the rest in one line. The Solana venues count as one part of it. */
export function whereCard(rs, { vdot, VN, max = 7 }) {
  const all = rs.reduce((s, r) => s + (r.oi || 0), 0);
  if (!all) return '';
  const sol = rs.filter((r) => VENUE_KIND[r.venue] === 'solana'),
    many = sol.length > 1 && sol.length < rs.length,
    parts = rs
      .filter((r) => r.oi > 0 && !(many && VENUE_KIND[r.venue] === 'solana'))
      .map((r) => ({ k: r.k, id: r.venue, name: VN(r.venue), n: 1, v: r.oi, c: VENUE_COLOR[r.venue] }));
  if (many)
    parts.push({
      id: 'solana',
      name: `${sol.length} on Solana`,
      n: sol.length,
      v: sol.reduce((s, r) => s + (r.oi || 0), 0),
      c: VENUE_COLOR.solana,
      k: '',
    });
  parts.sort((a, b) => b.v - a.v);
  const S = parts.find((p) => p.id === 'solana');
  let top = parts.slice(0, max);
  if (S && !top.includes(S)) top = [...parts.slice(0, max - 1), S];
  const rest = parts.filter((p) => !top.includes(p));
  if (rest.length === 1) top.push(rest[0]);
  else if (rest.length)
    top.push({
      id: '',
      name: `${rest.length} others`,
      n: rest.length,
      v: rest.reduce((s, p) => s + p.v, 0),
      c: 'var(--dim)',
      k: '',
    });
  return card(
    `Where it trades<span class="sub">open interest</span>`,
    `<div class="wt-bar">${top.map((p) => `<i style="flex:${(p.v / all).toFixed(4)};background:${p.c}"></i>`).join('')}</div>${top.map((p) => `<div class="wt-r"${p.k ? ` data-k="${esc(p.k)}"` : ''} data-n="${p.n}" data-v="${p.v}"><i style="background:${p.c}"></i><span>${p.id && p.id !== 'solana' ? vdot(p.id) : ''}${esc(p.name)}</span><b>${usd(p.v)}</b><b class="sub">${part(p.v / all)}</b></div>`).join('')}<div class="wt-r rest" data-all="${all}" hidden><i></i><span></span><b></b><b class="sub"></b></div>`,
    'wt',
  );
}
/** the lines a short window has no room for are one line, and one grey part of the bar: every colour that is left has its name */
export function whereRest(el) {
  const row = el.querySelector('.wt-r.rest');
  if (!row) return;
  const rows = [...el.querySelectorAll('.wt-r:not(.rest)')],
    gone = rows.filter((x) => x.classList.contains('gone')),
    sum = (k) => gone.reduce((s, x) => s + +x.dataset[k], 0),
    [, name, v, p] = row.children;
  el.querySelectorAll('.wt-bar i').forEach((x, i) => x.classList.toggle('rest', gone.includes(rows[i])));
  row.hidden = !gone.length;
  name.textContent = `${sum('n')} others`;
  v.textContent = usd(sum('v'));
  p.textContent = part(sum('v') / row.dataset.all);
}

// ---------- what is going on: every figure against what is usual for this asset ----------
const agRow = (label, mark, value, words, tip = '', c = '') =>
  `<div class="ag-r"${tip ? ` data-tip="${esc(tip)}"` : ''}><span>${label}</span>${mark || '<i></i>'}<b>${value}</b><em class="${c}">${words}</em></div>`;
/** c: its line of /api/coins (u: its last month, fr: its last three weeks of funding) · now: the price · pays: its funding now · ch: its change of the day, both as at the top of the page */
export function readCard(c, now, pays, ch = c?.ch24) {
  const r = READS[c?.read],
    u = c?.u,
    f = c?.fr && { ...c.fr, now: pays ?? c.fr.now },
    out = [];
  if (!r && !u && !f) return '';
  if (u?.volX != null) out.push(agRow('Volume, 24h', scaleX(u.volX), times(u.volX), wordX(u.volX), volTip(u)));
  if (u?.day > 0 && ch != null) {
    const x = Math.abs(ch) / u.day;
    out.push(
      agRow(
        'Move, 24h',
        scaleX(x),
        times(x),
        wordX(x),
        `${pct(ch)} in 24 hours.\nIt usually ends a day ${pct(u.day).replace('+', '')} away, up or down`,
      ),
    );
  }
  if (f) {
    const w = paying(f),
      hi = /high/.test(w),
      lo = /low/.test(w),
      who = f.now > 0 ? 'longs' : 'shorts';
    out.push(
      agRow(
        'Funding',
        scale(f.p, payInk(f.now)),
        rate(f.now),
        w === 'zero' ? 'close to zero' : hi || lo ? `${who} pay ${hi === f.now > 0 ? 'more' : 'less'}` : 'usual',
        fundTip(f),
        hi && f.now > 0 ? 'hot' : lo && f.now < 0 ? 'cold' : '',
      ),
    );
  }
  if (u?.lo > 0 && now > 0) {
    const p = Math.max(0, Math.min(1, (now - u.lo) / (u.hi - u.lo))),
      up = p >= 0.5,
      d = up ? 1 - now / u.hi : now / u.lo - 1;
    out.push(
      `<div class="ag-r two" data-tip="${esc(`Low ${px(u.lo)}, high ${px(u.hi)} over ${u.n} days`)}"><span>In its month</span><span class="rg"><i style="left:${(p * 100).toFixed(1)}%"></i></span><em>${d < 0.003 ? `at its ${up ? 'high' : 'low'}` : `<b>${pct(d, 1).replace('+', '')}</b> ${up ? 'under its high' : 'above its low'}`}</em></div>`,
    );
  }
  const live = c?.readH === 24 && ch != null && ch > 0 === c.readP > 0 ? { ...c, readP: ch } : c; // the change said is the one at the top of the page, not the one of a minute ago
  return card(
    r
      ? `<span class="rd ${r[1]}"><i class="${r[2] == null ? 'no' : r[2] ? '' : 'out'}"></i>${r[0]}</span><span class="sub">over ${span(c.readH)}</span>`
      : 'What is going on',
    `${r ? `<p class="ag-p">${say(live)}</p>` : ''}${out.join('')}`,
    'ag',
  );
}

// ---------- what the large accounts hold, and what a move would close by force ----------
/** w: /api/whales?base= · now: the price · rs: its markets. Without a large account, the longs and shorts of the pools that say theirs */
export function bigCard(w, now, rs, VN) {
  const side = (name, s, win) =>
    s?.n
      ? `<div class="bg-r" data-tip="${esc(`${s.n} position${s.n > 1 ? 's' : ''}, ${usd(s.usd)}\n${win >= 0 ? 'In profit' : 'At a loss'}: ${usd(s.pnl, { sign: true })}`)}"><span>${name}</span><b>${usd(s.usd)}</b><span class="sub">in at <b>${px(s.e)}</b></span><b class="${cls(win, 1)}">${pct(win, 1)}</b></div>`
      : '';
  if (w && w.long.n + w.short.n)
    return card(
      `Large accounts<span class="sub">${lean(w.long.usd, w.short.usd)}</span>`,
      `<div class="bg-b">${sides(w.long.usd, w.short.usd, `${w.long.n + w.short.n} positions of $100K or more on Hyperliquid${w.cover ? `\n${Math.round(w.cover * 100)}% of its open interest there` : ''}`)}</div>${side('Longs', w.long, now / w.long.e - 1)}${side('Shorts', w.short, 1 - now / w.short.e)}`,
      'bg',
    );
  const pool = rs.filter((r) => r.oiLong != null && (r.oiLong || 0) + (r.oiShort || 0) > 0).slice(0, 3);
  return pool.length
    ? card(
        'Longs and shorts<span class="sub">share that is long</span>',
        pool
          .map((r) => {
            const v = r.oiLong / (r.oiLong + r.oiShort);
            return `<div class="ls-r" data-tip="${esc(`${usd(r.oiLong)} long, ${usd(r.oiShort)} short. The pool takes the other side, so the two need not match`)}"><span>${VN(r.venue)}</span><i><u style="width:${(v * 100).toFixed(1)}%"></u></i><b>${(v * 100).toFixed(0)}%</b></div>`;
          })
          .join(''),
      )
    : '';
}
/** the real liquidation prices of those accounts, added up: what goes if the price falls or rises by 2, 5 and 10% */
export function moveCard(w) {
  if (!w || w.long.n + w.short.n < 3) return '';
  const top = Math.max(...w.long.r, ...w.short.r, 1),
    at = [2, 5, 10];
  const half = (sign, v, c) =>
    `<div class="mv-h"><b>${sign}</b><i><u class="${c}" style="width:${v ? Math.max(3, (v / top) * 100).toFixed(1) : 0}%"></u></i><b class="${v ? '' : 'nil'}">${v ? (v >= 1e8 && v < 1e9 ? `$${Math.round(v / 1e6)}M` : usd(v)) : 'none'}</b></div>`;
  if (![...w.long.r, ...w.short.r].some(Boolean))
    return card(
      'If the price moves',
      '<p class="ag-p">A move of 10% would liquidate none of the large accounts.</p>',
      'mvs',
    );
  return card(
    'If the price moves<span class="sub">large accounts liquidated</span>',
    `<div class="mv-g">${at.map((p, i) => half(`−${p}%`, w.long.r[i], 'up') + half(`+${p}%`, w.short.r[i], 'dn')).join('')}</div>`,
    'mvs',
  );
}

// ---------- every venue ----------
/** price(r): one coin there now · gap(r): how far that is from the leading market's, { g, own, far, tip } or null · avg(r): what it paid an hour on average over the last week */
export function venueRows(rs, { vdot, VN, gap, price, avg, borrow, tint, noSpread, lead, span = 7, out = () => '' }) {
  const row = (r) => {
    const d = gap(r),
      a = avg(r),
      f5 = r.f5;
    return `<tr class="mrow" data-k="${esc(r.k)}"><td>${vdot(r.venue)} ${VN(r.venue)}${out(r)}</td><td class="r">${d == null && r.k !== lead ? `<span class="sub" data-tip="The last price it gave, not of this moment">${px(price(r))}</span>` : px(price(r))}</td><td class="r">${r.k === lead ? '<span class="sub w">leads</span>' : d == null ? '<span class="nil">--</span>' : `<span class="${d.far ? 'far' : ''}"${d.tip ? ` data-tip="${esc(d.tip)}"` : ''}>${gapText(d.g)}</span>`}</td><td class="r">${r.spread != null ? spr(r.spread) : noSpread(r)}</td><td class="r">${r.depth != null ? `${r.depthPartial ? '≥' : ''}${usd(r.depth)}` : '--'}</td><td class="r" style="color:${tint(borrow(r) ? null : r.rate1h)}">${rate(r.rate1h)}${borrow(r) ? ' <span class="sub w">fee</span>' : ''}</td><td class="r" style="color:${tint(borrow(r) ? null : a)}">${rate(a)}</td><td class="r">${usd(r.oi)}</td><td class="r">${usd(r.vol24)}</td><td class="r ${cls(f5?.net)}">${f5?.n ? usd(f5.net, { sign: true }) : '--'}</td></tr>`;
  };
  const G = byKind(rs),
    all = rs.reduce((s, r) => s + (r.oi || 0), 0);
  return G.map(
    (g) =>
      (G.length > 1
        ? `<tr class="grp"><td colspan="${span}">${esc(g.name)}<span class="sub">${g.rows.length} DEX${g.rows.length > 1 ? 's' : ''}${all ? `, ${part(g.oi / all)} of open interest` : ''}</span></td><td class="r">${usd(g.oi)}</td><td class="r">${usd(g.vol)}</td><td></td></tr>`
        : '') + g.rows.map(row).join(''),
  ).join('');
}

// ---------- the spot market: a line for each exchange, and for each token on Solana's DEXs (SOL has one, a share can have several issuers) ----------
const ago = (s) => (s < 5400 ? `${Math.round(s / 60)} minutes` : `${Math.round(s / 3600)} hours`);
/** 3.82M, 242K, 9,310 wallets */
export const people = (n) =>
  n == null
    ? '--'
    : n >= 1e6
      ? `${(n / 1e6).toFixed(2)}M`
      : n >= 1e4
        ? `${Math.round(n / 1e3)}K`
        : n.toLocaleString('en-US');
/** a price that has not traded for ten minutes is grey, and says how old it is */
export const spotPx = (r) =>
  r.ago > 600 ? `<span class="sub" data-tip="Last traded ${ago(r.ago)} ago">${px(r.px)}</span>` : px(r.px);
/** spot: rows of /api/spot?base=. The first cell opens the place where it is bought */
export function spotRows(spot, { VN, icon }) {
  const all = spot.reduce((s, r) => s + (r.vol24 || 0), 0);
  const go = (r) =>
      r.venue === 'dex'
        ? `/go/dex?sym=${encodeURIComponent(r.k.slice(4))}`
        : `/go/${r.venue}?sym=${encodeURIComponent(r.k.slice(r.venue.length + 1))}`,
    nil = '<span class="nil">--</span>';
  return spot
    .map((r) => {
      const sp = r.bid && r.ask ? r.ask / r.bid - 1 : null,
        dex = r.venue === 'dex';
      return `<tr><td class="nm"><a href="${go(r)}" target="_blank" rel="noopener" data-tip="${esc(dex ? `${r.name || r.token}. Opens Jupiter` : `Opens ${VN(r.venue)}`)}">${icon(r.venue)} ${dex ? esc(r.token || r.sym) : VN(r.venue)}</a></td><td class="sub">${dex ? VN('dex') : esc(r.token || r.sym)}</td><td class="r">${spotPx(r)}</td><td class="r ${cls(r.ch24)}">${pct(r.ch24)}</td><td class="r"${r.basis == null ? '' : ` data-tip="${r.own ? `${VN(r.venue)}'s own perp against its spot price` : 'The leading perp against this price, both at the same moment: the middle of the last ten minutes'}"`}>${r.basis == null ? nil : `<span class="${Math.abs(r.basis) > 1e-3 ? 'far' : ''}">${gapText(r.basis)}</span>`}</td><td class="r">${sp == null ? nil : spr(sp)}</td><td class="r">${r.liq ? usd(r.liq) : nil}</td><td class="r">${r.holders ? people(r.holders) : nil}</td><td class="r">${r.vol24 == null ? '--' : usd(r.vol24)}</td><td class="r">${r.vol24 && all ? part(r.vol24 / all) : '--'}</td></tr>`;
    })
    .join('');
}
