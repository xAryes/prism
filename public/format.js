// Number formatting in the terminal's register: compact money, signed percents, 5-significant-digit prices.

// every DEX: short name, colour on black, picture, colour on the light theme, and where it runs (dex: a chain of its own or an Ethereum one, solana).
// The colours are those of its logo, so a bar or a line is recognised next to the picture. The order is the one of the menus: the largest first in each kind
export const VENUES = [
  ['hyperliquid', 'Hyperliquid', '#97fbe4', 'hyperliquid.png', '#16a385', 'dex'],
  ['aster', 'Aster', '#f6d3ab', 'aster.png', '#b57f43', 'dex'],
  ['variational', 'Variational', '#5ea9ff', 'variational.png', '#2f7fe0', 'dex'],
  ['lighter', 'Lighter', '#b4b7c0', 'lighter.png', '#5a5d68', 'dex'],
  ['grvt', 'GRVT', '#b1e76b', 'grvt.png', '#5f9a16', 'dex'],
  ['edgex', 'edgeX', '#22fd73', 'edgex.png', '#0fb851', 'dex'],
  ['extended', 'Extended', '#00c48c', 'extended.png', '#078c63', 'dex'],
  ['gmx', 'GMX', '#4c6fff', 'gmx.png', '#2f49e0', 'dex'],
  ['nado', 'Nado', '#f1f1f5', 'nado.png', '#2b2d35', 'dex'],
  ['phoenix', 'Phoenix', '#ffa93a', 'phoenix.png', '#e28500', 'solana'],
  ['gmtrade', 'GM Trade', '#f8592f', 'gmtrade.svg', '#d93a14', 'solana'],
  ['jupiter', 'Jupiter', '#2fc48a', 'jupiter.png', '#0f9a6b', 'solana'],
  ['pacifica', 'Pacifica', '#45c1ee', 'pacifica.png', '#0b8fc2', 'solana'],
  ['bulk', 'Bulk', '#fff7e0', 'bulk.png', '#33331f', 'solana'],
  ['bullet', 'Bullet', '#cbf240', 'bullet.png', '#6f9200', 'solana'],
];
/** Text that comes from outside (a name, a title, a ticker), before it goes into markup. */
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const column = (i) => Object.fromEntries(VENUES.map((v) => [v[0], v[i]]));
export const VENUE_SHORT = column(1),
  VENUE_ICON = column(3),
  VENUE_KIND = column(5),
  ON_DARK = column(2),
  ON_WHITE = column(4);
// shown for their spot market only, so they are not in the table: they have no perps here
const spotOnly = (id, name, dark, picture, white, kind) => {
  VENUE_SHORT[id] = name;
  ON_DARK[id] = dark;
  VENUE_ICON[id] = picture;
  ON_WHITE[id] = white;
  VENUE_KIND[id] = kind;
};
spotOnly('dex', 'Solana DEXs', '#9b7bff', 'solana.svg', '#7a55f0', 'solana');
/** the colour of a venue for the page: a CSS variable, so it follows the theme by itself. 'solana' stands for its venues taken together */
export const VENUE_COLOR = Object.fromEntries(
  [...Object.keys(VENUE_SHORT), 'solana'].map((id) => [id, `var(--v-${id === 'solana' ? 'dex' : id})`]),
);
/** the same colours as plain values, for what is drawn on a canvas: { pacifica: '#45c1ee', … } */
export const venueInks = (light) => (light ? ON_WHITE : ON_DARK);
const vars = (c) =>
  Object.entries(c)
    .map(([id, v]) => `--v-${id}:${v}`)
    .join(';');
/** what app.js puts in the page once: the variables behind VENUE_COLOR */
export const VENUE_CSS = `:root{${vars(ON_DARK)}}[data-theme='light']{${vars(ON_WHITE)}}`;

/** A DEX without an order book: it trades against a pool, or a market maker answers each order. In a word, and in a sentence. */
export const noBook = (id) => (id === 'variational' ? 'quotes' : 'pool');
export const noBookSays = (id, name) =>
  id === 'variational'
    ? `${name} has no order book: its own market maker answers each order with a price.`
    : `${name} is a pool: it has no order book, and fills at the oracle price.`;

export function usd(v, { sign = false } = {}) {
  if (v == null || !Number.isFinite(v)) return '--';
  const a = Math.abs(v),
    s = a < 0.5 ? '' : v < 0 ? '−' : sign && v > 0 ? '+' : '';
  if (a >= 9.995e11) return `${s}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 9.99995e8) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 9.995e5) return `${s}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 999.5) return `${s}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : a >= 1e4 ? 1 : 2)}K`;
  if (a > 0 && a < 1) return '<$1';
  return `${s}$${a.toFixed(0)}`;
}

/** What the middle dollar pays: half of the money is on a higher rate, half on a lower one. An average would follow one small asset that pays a hundred
 *  times what the others do. l: [[rate, dollars], …] */
export function middle(l) {
  const s = l.filter(([v, k]) => Number.isFinite(v) && k > 0).sort((a, b) => a[0] - b[0]),
    half = s.reduce((a, x) => a + x[1], 0) / 2;
  let w = 0;
  for (const [v, k] of s) if ((w += k) >= half) return v;
  return null;
}

// one formatter each, built once: making one per price was the slowest part of every table
const N0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }),
  N1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function px(v) {
  if (v == null || !Number.isFinite(v)) return '--';
  const a = Math.abs(v);
  if (a >= 10000) return N0.format(v);
  if (a >= 1000) return N1.format(v);
  if (a >= 1) return v.toPrecision(5);
  if (a === 0) return '0';
  return v.toPrecision(4);
}

/** decimals to show for a price (chart price scale) */
export function pxDecimals(v) {
  const a = Math.abs(v || 0);
  if (a >= 10000) return 0;
  if (a >= 1000) return 1;
  if (a >= 1) return Math.max(0, 4 - Math.floor(Math.log10(a)));
  return a ? Math.min(12, 3 - Math.floor(Math.log10(a))) : 8;
}

// the sign follows the figure as written: what rounds to nothing has none
const signed = (x, d) => {
  const n = +x.toFixed(d);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}%`;
};
/** what stands behind a perp of Wall Street's kind: a share, or the index itself (a fund is a share like another) */
export const isIndex = (b) => /^(SP500|NDX|DJI|RUT|JP225|KR200|HK50)$/.test(b),
  theShare = (b) => (isIndex(b) ? 'the index' : 'the share');
/** the share trades: its market works, and it changed hands in the last three hours. q: its quote in /api/stocks */
const trades = (q, now = Date.now()) => q?.status !== 'Closed' && q?.t > now - 3 * 3600_000;
/** How far a perp was from its share at the minute the share last traded: a share may wait for its next trade, and prices from Asia come twenty minutes late. Null when the share does not trade, or when nobody noted the perp then */
export const pairOf = (q, now) => (q?.last > 0 && q.perp > 0 && trades(q, now) ? q.perp / q.last - 1 : null);
/** How far a perp is from its share: at that minute while the share trades, the perp of now against the last price once it does not */
export const shareGap = (q, perp, now) =>
  !(q?.last > 0) ? null : trades(q, now) ? pairOf(q, now) : perp > 0 ? perp / q.last - 1 : null;
/** the hour of that last trade, when it is not of the last minutes: "07:29". A share of Seoul or an index says it once its market has closed too: their perps go on without them */
export const tradedAt = (q, now = Date.now()) =>
  (q?.status !== 'Closed' || q?.home) &&
  q?.t &&
  now - q.t > 300_000 &&
  (now - q.t < 43_200_000 || (new Date(q.t).getUTCDate() === new Date(now).getUTCDate() && now - q.t < 86_400_000))
    ? hm(q.t)
    : '';
export const pct = (v, d = 2) => (v == null || !Number.isFinite(v) ? '--' : signed(v * 100, d));

/** hourly rate as a percent with 4 decimals: +0.0013% */
/** A saved setting, or the default when there is none or what is stored cannot be read. */
export function stored(k, d) {
  try {
    const v = JSON.parse(localStorage.getItem(k)),
      list = Array.isArray(v);
    return v == null || (d != null && (typeof v !== typeof d || list !== Array.isArray(d)))
      ? d
      : list
        ? v.filter((x) => x != null)
        : v;
  } catch {
    return d;
  }
}

// funding units, one switch for the whole terminal: per hour (as the DEXs print it), per 8 hours, per year
export const FUNIT = { u: (typeof window !== 'undefined' && localStorage.getItem('sl:funit')) || 'h' };
export const FUNIT_LABEL = { h: '/h', '8h': '/8h', yr: '/yr' };
/** a rate in the unit given: 'h', '8h' or 'yr' */
export function rateIn(v, u) {
  if (v == null || !Number.isFinite(v)) return '--';
  const [k, d] = u === '8h' ? [8, 3] : u === 'yr' ? [24 * 365, 1] : [1, 4];
  return signed(v * 100 * k, d);
}
export const rate = (v) => rateIn(v, FUNIT.u);

/** the colour of a change, by what is written: one that rounds to zero has none. d: decimals of the percentage */
export const cls = (v, d = 2) =>
  v == null || !Number.isFinite(v) || Math.abs(v) < 0.5 / 10 ** (d + 2) ? '' : v > 0 ? 'up' : 'dn';

export function qty(v) {
  if (v == null) return '--';
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(1)}K`;
  if (a >= 100) return v.toFixed(0);
  if (a >= 1) return v.toFixed(2);
  return v.toPrecision(3);
}

/** an hour of UTC (0 to 23) written on the clock of whoever looks */
export const here = (h) => {
  const d = new Date();
  d.setUTCHours(h, 0, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const hms = (ms) => new Date(ms).toISOString().slice(11, 19);
export const hm = (ms) => new Date(ms).toISOString().slice(11, 16);
export const ms = (v) => (v == null ? '--' : v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}ms`);

/** Calm sparkline: about one point per 3px, a muted baseline at the window's start, 1.75px line. */
export function sparkSVG(vals, w = 64, h = 18, ch = null) {
  if (!vals || vals.length < 2) return `<svg viewBox="0 0 ${w} ${h}"></svg>`;
  const n = Math.max(2, Math.floor(w / 3));
  let pts = vals;
  if (vals.length > n) {
    pts = [];
    for (let i = 0; i < n; i++) pts.push(vals[Math.round((i / (n - 1)) * (vals.length - 1))]);
  }
  let lo = Infinity,
    hi = -Infinity;
  for (const v of pts) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo || Math.abs(hi) * 1e-6 || 1;
  const y = (v) => (h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1);
  const last = pts.length - 1;
  let d = '';
  pts.forEach((v, i) => {
    d += `${i ? 'L' : 'M'}${((i / last) * (w - 3) + 1).toFixed(1)} ${y(v)}`;
  });
  const c = (ch ?? pts[last] - pts[0]) >= 0 ? 'var(--up)' : 'var(--dn)';
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="1" x2="${w - 2}" y1="${y(pts[0])}" y2="${y(pts[0])}" stroke="var(--muted)" stroke-opacity=".5" stroke-width="1" stroke-dasharray="2 2"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/** how far one price is from another: hundredths of a percent, and percent from 1% on, where thousands of them say nothing */
export const gapText = (v, unit = ' bps') =>
  !Number.isFinite(v) || v == null ? '--' : Math.abs(v) >= 0.01 ? pct(v, 1) : bps(v) + unit;
export const bps = (v, d = 1) => {
  if (v == null || !Number.isFinite(v)) return '--';
  const n = +(v * 1e4).toFixed(d);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
}; // no sign on a gap that rounds to nothing
/** a spread in bps, two decimals under one: a tick of 0.1 on a coin at 49,800 is 0.02, not 0.0 */
export const spr = (v) =>
  v == null || !Number.isFinite(v) ? '--' : v > 0 && v < 5e-7 ? '<0.01' : (v * 1e4).toFixed(v * 1e4 < 1 ? 2 : 1);
/** what an hourly rate makes in a year; from a thousand per cent up, without decimals */
export const apr = (h) =>
  h == null || !Number.isFinite(h)
    ? '--'
    : Math.abs(h) * 876000 < 999.95
      ? signed(h * 8760 * 100, 1)
      : `${h < 0 ? '−' : '+'}${Math.round(Math.abs(h) * 876000).toLocaleString('en-US')}%`;

// ---- ASCII look: the same figures drawn with text glyphs ----
/** Block sparkline: one glyph per step, coloured by first→last. */
