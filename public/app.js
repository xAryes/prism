// The best perp DEXs on one screen, live. One SSE stream: rows (the Solana ones 4/s, the others 2/s, only what changed),
// books for focused markets (10/s, 2/s for the others on screen), trades (every 100ms), pulse and network (1/s), sparklines (every 2s).
// One paint per animation frame.
import '/queue.js';
import {
  esc,
  usd,
  px,
  pct,
  rate,
  cls,
  qty,
  isIndex,
  theShare,
  pairOf,
  shareGap,
  tradedAt,
  hms,
  hm,
  ms,
  sparkSVG,
  gapText,
  spr,
  apr,
  VENUES,
  VENUE_COLOR,
  VENUE_CSS,
  venueInks,
  VENUE_SHORT,
  VENUE_KIND,
  VENUE_ICON,
  FUNIT,
  FUNIT_LABEL,
  stored,
  noBook,
  noBookSays,
  middle,
} from '/format.js';
import { SCOPES, KIND_NAME, inScope, isScope, isVenue, scopeName, one, lead, sum, split, shareBar } from '/coins.js';
import {
  tvChart,
  allDexs,
  TFS,
  MAIN_TFS,
  LAYERS,
  OVER,
  setLayer,
  setIndAll,
  setRulerAll,
  rulerOn,
  setDrawAll,
  drawOn,
} from '/chart.js';
import { createDeep } from '/deep.js';
import { INDICATORS, indColor } from '/indicators.js';
import { createAlerts } from '/alerts.js';
import { glow as cardGlow } from '/glow.js';
import { parseLevel } from '/alertwords.js';
import { parseCommand } from '/command.js';
import { PAGES, findRest, nothing } from '/search.js';
import { catName, catTag, findAssets, findCats, fitsAsset } from '/kinds.js';
import { createFinder } from '/finder.js';
import { createTips } from '/tips.js';
import { createRows } from '/rows.js';
import { createNewer } from '/newer.js';
import { createFirst } from '/firstvisit.js';
import { createSettings } from '/settings.js';
import { soundPrefs, soundUI } from '/settingsfile.js';
import { createLayouts } from '/layouts.js';
import { fillHelp } from '/help.js';
import { ic, drawIcons } from '/icons.js';
import { logoSrc, ON_LIGHT } from '/logos.js';
import {
  tableCard,
  payCard,
  mapCard,
  signalCard,
  oddsCard,
  weekCard,
  clockCard,
  stocksCard,
  tapeCard,
  edgeCard,
  walletCard,
} from '/sharecards.js';
import { createNow } from '/now.js';
import { createSignals } from '/signalpage.js';
import { coinBrief, quietFeed } from '/signals.js';
import { createBooks } from '/coinbook.js';
import { createSpot, SPOT_ON } from '/spot.js';
import { createCompare } from '/compare.js';
import { grouped, decsOf, midOf, fill, side, pc as bpsPc } from '/depth.js';
import { rowOne, bookOne, tradeOne, candlesOne, mapOne, stepSent } from '/unit.js';
import { createPredictions } from '/predict.js';
import { takerFee, poolImpact } from '/fees.js';
import { marketCards, stockCards, card, line } from '/openrow.js';
import { rsiMap, leaders } from '/scrcharts.js';
import { createPayers, payHead } from '/payers.js';
import { createDexs } from '/dexs.js';
import { reach, followed, priceLine } from '/headlines.js';
import { heardLinks, goUrl, openLink, joinLink, arrow, paid } from '/out.js';
import { tradeBtn, tradeMenu } from '/trademenu.js';
import { createMyLinks } from '/mylinks.js';
import { createStocks } from '/stocks.js';
import { createTape } from '/tape.js';
import { brief as tileSay, createMap, readMap } from '/map.js';
import { createWeek, movesOf } from '/week.js';
import { tintOf, tintVars, chartChoices, readCard, bigCard, moveCard, showVenues, spotRows } from '/assetpage.js';
import { createHist } from '/coinhist.js';
import * as INS from '/insight.js';
import { createPositions } from '/positions.js';
import { isWallet } from '/wallet.js';
import { createMyWallets } from '/mywallets.js';
import { createLines } from '/mylines.js';
import { isMine, named, nameOf, pathTo } from '/mine.js';
import { firmOf } from '/funds.js';
import { createWhen } from '/when.js';
import { createFunding } from '/funding.js';

drawIcons();
document.head.append(Object.assign(document.createElement('style'), { textContent: VENUE_CSS }));

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// venue marks: each venue's own icon, served locally
const vdot = (v) =>
  VENUE_ICON[v]
    ? `<img class="vic" src="/venues/${VENUE_ICON[v]}" alt="" decoding="async">`
    : `<span class="dot" style="background:${VENUE_COLOR[v]}"></span>`;
const VN = (v) => VENUE_SHORT[v] || v;

// working name until one is picked; ?name= previews another
const BRAND = 'Prism';
$('#brandName').textContent = BRAND;
// history: every page and coin page is its own entry, so the trackpad swipe, the mouse back button and ⌘[ / ⌘] move
// between them; a change inside a page (chart layout, filters) only rewrites the current entry
const NAV = { ready: false, restoring: false };
function goUrl2(url) {
  if (NAV.ready && !NAV.restoring && url.split('?')[0] !== location.pathname) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}
// a page's address is its name in the menu; the older addresses still open
const SLUG = { markets: '', carry: 'funding', flow: 'tape', network: 'dexs', assets: 'compare', screener: 'signals' },
  OLD = { whales: 'positions', sessions: 'when', zones: 'when', insights: 'when', venues: 'network' },
  VIEWS = [
    'markets',
    'map',
    'positions',
    'wallets',
    'assets',
    'carry',
    'stocks',
    'when',
    'predictions',
    'flow',
    'chart',
    'network',
    'screener',
  ];
const pathOf = (v) => (v === 'markets' && S.kind === 'spot' ? '/spot' : `/${SLUG[v] ?? v}`);
const viewOf = (path) => {
  const s = path.replace(/^\/+/, '').split('/')[0].toLowerCase();
  return !s || s === 'perps' || s === 'spot'
    ? 'markets'
    : VIEWS.includes(s)
      ? s
      : OLD[s] || Object.keys(SLUG).find((k) => SLUG[k] === s) || null;
};
const setPath = (v) => {
  $('#brandName').dataset.path = `:~/${v === 'markets' ? 'perps' : SLUG[v] || v} $`;
};
setPath('markets');

// ------------------------------------------------------------------ state
// charts open on one hour. An older version started on 15 minutes and saved it without anyone choosing it: it is taken off once
if (!localStorage.getItem('sl:1h')) {
  localStorage.setItem('sl:1h', '1');
  for (const k of ['sl:tf', 'sl:ctf']) if (localStorage.getItem(k) === '15m') localStorage.removeItem(k);
  try {
    const l = JSON.parse(localStorage.getItem('sl:panes'));
    if (Array.isArray(l))
      localStorage.setItem(
        'sl:panes',
        JSON.stringify(l.map((p) => (p?.tf === '15m' ? { ...p, tf: '1h', z: null } : p))),
      );
  } catch {
    /* none saved */
  }
}
const prefs = soundPrefs(stored('sl:prefs', {}));
const S = {
  cid: null,
  rows: new Map(),
  sparks: {},
  venues: [],
  groups: null,
  h: null,
  ha: null,
  flow: [],
  fx: null,
  backfill: { done: 0, total: 0 },
  net: null,
  assets: {}, // what an asset is (kind, name, logo), sent once for all its rows outside Solana
  view: 'markets',
  kind: /^\/spot\b/.test(location.pathname) || (location.pathname === '/' && prefs.kind === 'spot') ? 'spot' : 'perp',
  by: prefs.by === 'market' ? 'market' : 'asset',
  venue: isScope(prefs.venue) || isVenue(prefs.venue) ? prefs.venue : '',
  group: prefs.group ?? '',
  cat: prefs.cat ?? '',
  q: '',
  sort: prefs.sort ?? { key: 'oi', dir: -1 },
  win: prefs.win ?? 5,
  open: null,
  paused: false,
  books: new Map(),
  trades: [],
  xtrades: [],
  liqs: [],
  tape: [],
  big: { from: Date.now(), n: 0, by: new Map(), top: [] },
  tapeF: { side: '', min: 10_000, ...soundUI(stored('sl:ui', {})).tape, q: '', hold: false },
  chartSel: localStorage.getItem('sl:chart') || 'hyperliquid:BTC',
  tf: localStorage.getItem('sl:tf') || '1h',
  compare: false,
  bubbles: false,
  rate: { bytes: 0, ev: 0, bps: 0, eps: 0 },
};
// some places have a spot market only (Solana's DEXs): picked on the Spot table, they read as every venue anywhere else
const PERPS = new Set(VENUES.map((v) => v[0])),
  perpsOf = (v) => (isVenue(v) && !PERPS.has(v) ? (v === 'dex' ? 'solana' : '') : v);
{
  let pick = S.venue;
  Object.defineProperties(S, {
    venue: {
      get: () => (S.view === 'markets' && S.kind === 'spot' ? pick : perpsOf(pick)),
      set: (v) => {
        pick = v;
      },
    },
    pick: { get: () => pick },
  });
}
const perpScope = () => perpsOf(S.venue); // the venues the perp figures around the table are about
// choices made on the other pages, kept for the next visit
const UI = soundUI(stored('sl:ui', {})); // a choice that is not one is as if it had never been made: no page has to doubt it
const keepUI = (k, v) => {
  UI[k] = v;
  localStorage.setItem('sl:ui', JSON.stringify(UI));
};
// starred coins: a filter on Perps, first in the search and the chart's list, and their signals count more. Kept in this browser
const FAV = new Set(stored('sl:fav', []));
/** quiet: in a row of a table, where B stars the row that has the focus and Tab goes on */
const star = (b, quiet = false) =>
  `<button type="button"${quiet ? ' tabindex="-1"' : ''} class="star${FAV.has(b) ? ' on' : ''}" data-star="${esc(b)}" aria-pressed="${FAV.has(b)}" aria-label="${FAV.has(b) ? 'Remove the star from' : 'Star'} ${esc(b)}">${ic('star')}</button>`;
function setStar(b) {
  if (FAV.has(b)) FAV.delete(b);
  else FAV.add(b);
  localStorage.setItem('sl:fav', JSON.stringify([...FAV]));
  if (S.group === '*') {
    dirty.order = true;
    if (!FAV.size) {
      S.group = '';
      savePrefs();
    }
  } // the last star off: every market comes back
  dirty.as.add(b);
  for (const r of marketsOf(b)) dirty.rows.add(r.k);
  buildCats();
  $$(`[data-star="${CSS.escape(b)}"]`).forEach((x) => {
    x.outerHTML = star(b, x.tabIndex < 0);
  });
  renderWatchlist(true);
  NOW.compute();
  schedule();
}
document.addEventListener(
  'click',
  (e) => {
    const s = e.target.closest?.('[data-star]');
    if (!s) return;
    e.preventDefault();
    e.stopPropagation();
    setStar(s.dataset.star);
  },
  true,
);
const segSet = (sel, attr, v) => {
  const all = $$(`${sel} button`);
  if (all.some((b) => b.dataset[attr] === String(v)))
    all.forEach((b) => b.classList.toggle('on', b.dataset[attr] === String(v)));
};
const savePrefs = () =>
  localStorage.setItem(
    'sl:prefs',
    JSON.stringify({ kind: S.kind, venue: S.pick, by: S.by, group: S.group, cat: S.cat, sort: S.sort, win: S.win }),
  );
// ---------- venues and markets ----------
const VM = new Map(),
  venueMeta = (id) => VM.get(id);
const isBorrow = (r) => VM.get(r.venue)?.rateKind === 'borrow';
/** its prices are to be trusted: the venue answers, and its live feed has not gone quiet */
const talks = (r) => {
  const v = VM.get(r.venue);
  return !v || (v.state === 'live' && !quietFeed(v));
};
let quietSig = '';
/** The DEXs of Solana come every second, the others every five: each keeps its last state. */
function heardVenues(list) {
  for (const v of list) VM.set(v.id, v);
  S.venues = VENUES.map((v) => VM.get(v[0])).filter(Boolean);
  const q = S.venues
    .filter((v) => v.state !== 'live' || quietFeed(v))
    .map((v) => v.id)
    .join();
  if (q !== quietSig) {
    quietSig = q;
    FIG.clear();
    dirty.order ||= S.view !== 'markets';
  }
}
// only markets with open interest are listed anywhere; the rest are dead or placeholders
const hasOi = (r) => r && (r.oi > 0 || (r.x === 1 && r.vol24 > 0));
// every market of an asset, found at once: there are more than three thousand rows and a page looks at a few hundred assets
const BY = new Map(),
  VERS = new Map(),
  FIG = new Map();
let rowsV = 0,
  oiV = -1,
  oiL = [];
const bump = (b) => {
  VERS.set(b, (VERS.get(b) || 0) + 1);
  dirty.as.add(b);
};
function putRow(r, prev) {
  if (prev && prev.base !== r.base) {
    BY.get(prev.base)?.delete(prev.k);
    bump(prev.base);
  }
  S.rows.set(r.k, r);
  let s = BY.get(r.base);
  if (!s) BY.set(r.base, (s = new Set()));
  s.add(r.k);
  rowsV++;
  bump(r.base);
  dirty.rows.add(r.k);
  AL.check(r);
}
function dropRow(k) {
  const r = S.rows.get(k);
  if (!r) return;
  S.rows.delete(k);
  BY.get(r.base)?.delete(k);
  rowsV++;
  bump(r.base);
  if (S.open === k) closeXp();
}
const oiRows = () => {
  if (oiV !== rowsV) {
    oiL = [...S.rows.values()].filter(hasOi);
    oiV = rowsV;
  }
  return oiL.slice();
};
/** what an asset pays now, every DEX together: the same figure on Markets, in the picture of Funding and in its lists */
const fundOf = (b) => figOf(b, '')?.rate1h ?? null;
/** the live markets of one asset */
const marketsOf = (b) => {
  const out = [];
  for (const k of BY.get(b) || []) {
    const r = S.rows.get(k);
    if (hasOi(r)) out.push(r);
  }
  return out;
};
/** every asset that has a live market */
const basesOf = () =>
  [...BY.keys()].filter((b) => {
    for (const k of BY.get(b)) if (hasOi(S.rows.get(k))) return true;
    return false;
  });
/** what the pages say of one asset, over the venues picked (coins.js); worked out again only when one of its markets moved */
function figOf(b, scope = S.venue) {
  const id = `${b}|${scope}|${S.win}`,
    v = VERS.get(b) || 0,
    h = FIG.get(id);
  if (h?.v === v) return h.f;
  const rs = marketsOf(b).filter((r) => inScope(r.venue, scope)),
    f = rs.length ? sum(rs, { borrow: isBorrow, live: talks, win: S.win }) : null;
  FIG.set(id, { v, f });
  return f;
}
/** a market that can stand for the asset when only its name and logo are needed */
const anyOf = (b) => {
  let best = null;
  for (const k of BY.get(b) || []) {
    const r = S.rows.get(k);
    if (r && (!best || (r.oi || 0) > (best.oi || 0))) best = r;
  }
  return best;
};
// ---------- one asset, several prices: they are only set against each other when they are of the same moment ----------
/** the price of one coin on this market right now, or null: from its book, or from a feed that comes every few seconds */
const nowPx = (x) => {
  const b = S.books.get(x.k);
  return b?.bids?.length && b.asks?.length && Date.now() - b.at < 5000
    ? midOf(b)
    : x.x
      ? x.venue !== 'hyperliquid'
        ? null
        : talks(x)
          ? one(x)
          : null
      : venueMeta(x.venue)?.covers?.book === false
        ? null
        : talks(x) && Date.now() - x.ts < 45_000
          ? one(x)
          : null;
};
/** a book as it arrives, with what the leading market was worth then */
// a price written with the decimals its venue uses: the finest seen in its book, so a bid and an ask one step apart never read the same
const DEC = new Map(),
  NF = [],
  fixed = (v, d) =>
    (NF[d] ||= new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })).format(v),
  pxOf = (k, v) => {
    const d = DEC.get(k);
    return d == null || d > 12 || !Number.isFinite(v) ? px(v) : fixed(v, d);
  };
S.putBook = (k, b) => {
  b = bookOne(k, b);
  if (b.bids?.length)
    DEC.set(
      k,
      Math.max(
        DEC.get(k) ?? 0,
        ...b.bids.slice(0, 8).map((l) => decsOf(l[0])),
        ...b.asks.slice(0, 8).map((l) => decsOf(l[0])),
      ),
    );
  const r = S.rows.get(k),
    f = r && figOf(r.base, ''),
    L = f && refOf(f);
  b.at = Date.now() - (b.age || 0);
  if (b.age != null) b.rx = b.at;
  b.ref = L && L.k !== k && Date.now() - b.at < 3000 ? nowPx(L) : null;
  S.books.set(k, b);
};
/** whose price the others of an asset are set against: one that is always fresh */
function refOf(f) {
  const rs = f.rs;
  return rs.find((r) => r.venue === 'hyperliquid' && talks(r)) || f.L;
}
/** how far a market is from that one, both prices as they are written; null when it is not known for one moment */
function gapRaw(r) {
  const f = figOf(r.base, ''),
    L = f && refOf(f);
  if (!L) return null;
  if (r.k === L.k) return 0;
  const b = S.books.get(r.k);
  if (b?.ref > 0 && b.bids?.length && b.asks?.length && Date.now() - b.at < 30_000) return midOf(b) / b.ref - 1;
  const p = nowPx(r),
    q = nowPx(L);
  if (p && q) return p / q - 1;
  return Number.isFinite(r.gap) && L.x && (r.x || Date.now() - r.ts < 45_000) ? r.gap : null; // measured by the server when it read that DEX's list, or the pool's price
}
/** Some DEXs write their prices in USDT, others in dollars: with USDT at $0.9992, all the prices of the first stand 8 bps above those of the others, and nothing is cheaper for it.
 *  The middle distance of a DEX from Hyperliquid, over its markets of one kind, is that level. It is left out of every distance shown, so what is left belongs to the market. */
const LEVEL = { at: 0, m: new Map() },
  levelKey = (r) => `${r.venue}|${r.group === 'Crypto'}`;
function levelOf(r) {
  if (Date.now() - LEVEL.at > (LEVEL.m.size > 8 ? 5000 : 300)) {
    LEVEL.at = Date.now();
    const by = new Map();
    for (const x of oiRows()) {
      if (x.venue === 'hyperliquid' || !(x.oi > 5e4) || refOf(figOf(x.base, '')).venue !== 'hyperliquid') continue;
      const g = gapRaw(x);
      if (g == null || Math.abs(g) > 0.01) continue;
      const k = levelKey(x);
      if (by.has(k)) by.get(k).push(g);
      else by.set(k, [g]);
    }
    LEVEL.m = new Map(
      [...by].filter(([, l]) => l.length > 4).map(([k, l]) => [k, l.sort((a, b) => a - b)[l.length >> 1]]),
    );
  }
  return LEVEL.m.get(levelKey(r)) || 0;
}
/** how far a market stands from the leading one, the level of its DEX left out */
function gapRef(r) {
  const g = gapRaw(r),
    L = g == null ? null : refOf(figOf(r.base, ''));
  return !L || r.k === L.k ? g : ((1 + g) * (1 + levelOf(L))) / (1 + levelOf(r)) - 1;
}
/** how far one market is from another of the same asset, by either measure */
const apart = (r, L, f) => {
    if (!L || r.k === L.k) return null;
    const a = f(r),
      b = f(L);
    return a == null || b == null ? null : (1 + a) / (1 + b) - 1;
  },
  gapOf = (r, L) => apart(r, L, gapRef);
/** What stands beside a price: how far it is from that market's, as the two prices say it. far: further than most markets of its DEX, whose own level is in the tip */
function gapBy(r, L) {
  const g = apart(r, L, gapRaw);
  if (g == null) return null;
  const own = gapOf(r, L) ?? g,
    lv = (1 + g) / (1 + own) - 1;
  return {
    g,
    own,
    far: Math.abs(own) >= (LEVEL.m.has(levelKey(r)) || r.venue === 'hyperliquid' ? 5e-4 : 2e-3), // where its DEX usually stands is not known: only a wide one is said
    tip:
      Math.abs(lv) >= 5e-5
        ? `Most markets of ${VN(r.venue)} stand ${gapText(lv)} from those of ${VN(L.venue)} now`
        : '',
  };
}
/** 2% or more from the leading market: deposits are usually closed on one of the two. Such a market is said to be far, and is never the cheapest place to buy */
const farOf = (r) => {
  const g = gapRef(r);
  return g != null && Math.abs(g) >= 0.02 ? g : null;
};
/** The price of one coin on a market, of this very moment like the ones beside it: what the reference trades at now, moved by how far this market is from it.
 *  Some DEXs are read every few seconds; their last price next to a gap taken at one moment would not add up. */
const priceBy = (r, L) => {
  const g = r.k === L?.k ? 0 : apart(r, L, gapRaw),
    p = g == null ? null : (nowPx(L) ?? one(L));
  return p ? p * (1 + g) : one(r);
};
/** the price line of an asset: from the market that leads, or its largest one that still talks */
function sparkOf(b) {
  const own = S.sparks[figOf(b, '')?.L?.k];
  if (own?.s24?.length > 1) return own;
  let best = null;
  for (const k of BY.get(b) || []) {
    const r = S.rows.get(k),
      s = S.sparks[k];
    if (
      s &&
      (s.s24?.length > 1 || s.s1h?.length > 1) &&
      (!best || (talks(r) - talks(best)) * 1e12 + (r.oi || 0) - (best.oi || 0) > 0)
    )
      best = r;
  }
  return best ? S.sparks[best.k] : {};
}
/** one search for every box: each word typed must match the ticker, the symbol, the name or the venue ("sol phoenix", "SOL-PERP") */
function matches(r, text) {
  const ws = String(text || '')
    .toUpperCase()
    .replace(/[-/ ]?(PERP|USDC|USDT|USD)\b(?=\s|$)/g, (m, _x, i) => (i ? '' : m))
    .split(/[\s,]+/)
    .filter(Boolean);
  if (!ws.length) return true;
  if (fitsAsset(ws.join(' '), r)) return true;
  // with the name of a DEX beside it ("sol aster"), or that name alone: a letter or two would be all the markets of a DEX
  const dex = (w) => w.length > 2 && (VN(r.venue).toUpperCase().startsWith(w) || r.venue.toUpperCase().startsWith(w)),
    rest = ws.filter((w) => !dex(w));
  return rest.length < ws.length && (!rest.length || !!fitsAsset(rest.join(' '), r));
}
const flowOf = (r) => (S.win === 30 ? r.f30 : r.f5);
const loadGroups = () =>
  fetch('/api/groups')
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(
      (g) => {
        S.groups = g;
        buildCats();
      },
      () => setTimeout(loadGroups, 5000),
    );
loadGroups(); /* asked again until the server answers */

// ------------------------------------------------------------------ logos
const hue = (s) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
const monogram = (base) =>
  `<span class="mono" data-b="${esc(base)}" style="--h:${hue(base)}">${esc(base.slice(0, 3))}</span>`;
const NOLOGO = new Map(); // logos that failed to load: asked for again after five minutes, not at every redraw
function logo(r) {
  const src = Date.now() - (NOLOGO.get(r.base) || 0) > 300_000 ? logoSrc(r.base, r.logo) : null;
  return src
    ? `<img class="logo${ON_LIGHT.has(r.base) ? ' on-light' : ''}" data-b="${esc(r.base)}" src="${src}" alt="" decoding="async">`
    : monogram(r.base);
}
// a logo that fails to load becomes the monogram
document.addEventListener(
  'error',
  (e) => {
    const el = e.target;
    if (el?.classList?.contains('logo') && el.dataset.b) {
      NOLOGO.set(el.dataset.b, Date.now());
      el.outerHTML = monogram(el.dataset.b);
    }
  },
  true,
);
// a page can be drawn before the markets are known: its letters become logos as soon as they are
const lateLogos = () =>
  requestAnimationFrame(() => {
    for (const el of $$('.mono[data-b]')) {
      const b = el.dataset.b,
        r = anyOf(b),
        h = r ? logo(r) : '';
      if (h.startsWith('<img')) el.outerHTML = h;
    }
  });
// what an asset is: a word and a quiet colour, the same everywhere (style: .kt). The words are in kinds.js
const kindOf = (r) =>
  r.group === 'Stocks'
    ? r.cat === 'Indices' || r.cat === 'ETFs'
      ? 'index'
      : r.cat === 'Before the IPO'
        ? 'pre'
        : 'stock'
    : r.group === 'Commodities'
      ? r.cat === 'Energy'
        ? 'energy'
        : 'metal'
      : r.group === 'FX'
        ? 'fx'
        : 'coin';
/** in a table coins carry no tag, they are nine lines out of ten; always: on the asset's own page and in the search */
const kindTag = (r, always = false) => {
  const k = kindOf(r);
  return k === 'coin' && !always ? '' : `<span class="kt ${k}">${catTag(r.cat)}</span>`;
};
/** a name that only repeats the ticker ("BNB BNB") says nothing */
const noEcho = (o, base) => {
  if (o.name && base && o.name.toUpperCase() === base.toUpperCase()) delete o.name;
};
const mk = (r, { venue = true, name = true } = {}) =>
  `<span class="mk">${logo(r)}<span class="t"><b>${esc(r.base)}</b><span class="n2">${venue ? `${vdot(r.venue)}${VN(r.venue)}` : ''}${name && r.name ? `<span class="fname">${venue ? '&nbsp;· ' : ''}${esc(r.name)}</span>` : ''}</span></span></span>`;

// ------------------------------------------------------------------ stream
const dirty = {
  rows: new Set(),
  as: new Set(),
  order: true,
  pulse: false,
  sparks: false,
  book: false,
  trades: false,
  net: false,
};
let es = null;
const NEWER = createNewer();
const seenT = new Map(); // the newest trade held for each market
// over plain HTTP (this machine, a local network) a browser keeps six connections to a host for all its tabs, and an EventSource holds one as long as it lives:
// six tabs of Prism, and none of them got an answer any more. There the same events come by a WebSocket, which is not counted. On the web (HTTP/2) there is no such limit
let bySocket =
    location.protocol === 'http:' || performance.getEntriesByType('navigation')[0]?.nextHopProtocol === 'http/1.1',
  met = false;
/** a WebSocket that is used as an EventSource; it does not come back by itself */
function socket(path) {
  const on = new Map(),
    ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}${path}`),
    me = {
      readyState: 0,
      onerror: null,
      addEventListener: (n, f) => on.set(n, f),
      close: () => {
        me.readyState = 2;
        ws.onclose = null;
        ws.close();
      },
    };
  ws.onopen = () => {
    met = true;
    me.readyState = 1;
  };
  ws.onmessage = (e) => {
    const i = e.data.indexOf('\n');
    on.get(e.data.slice(7, i))?.({ data: e.data.slice(i + 7, -2) });
  }; // "event: name\ndata: …\n\n"
  ws.onclose = () => {
    me.readyState = 2;
    if (!met) bySocket = false;
    me.onerror?.();
  }; // a server or a proxy that knows no WebSocket: an EventSource from then on
  return me;
}
function connect() {
  const ws = bySocket,
    me = (es = ws ? socket('/api/stream') : new EventSource('/api/stream'));
  let first = false;
  S.heard = Date.now();
  const on = (name, fn) =>
    me.addEventListener(name, (e) => {
      S.heard = Date.now();
      S.rate.bytes += e.data.length;
      S.rate.ev++;
      fn(JSON.parse(e.data));
    });
  // connected again: the new connection is told which books to send, and the charts get what they missed
  on('hello', (d) => {
    const again = S.cid;
    S.cid = d.cid;
    AL.bot(d.tg);
    NEWER(d.v);
    heardLinks(d.links);
    $('#linksBtn').hidden = !d.tg?.here;
    first = true;
    focusKey = '';
    sendFocus();
    if (S.lost) {
      S.lost = 0;
      renderStatus();
    }
    if (again) refill();
  });
  on('rows', (d) => {
    let fresh = false;
    if (!S.wait) {
      S.wait = performance.now() + 1500;
      setTimeout(schedule, 1550);
    }
    // the whole list, as on every connection: a market that closed in the meantime leaves the page
    if (d.full) {
      const here = new Set(d.rows.map((u) => u.k));
      for (const r of [...S.rows.values()])
        if (!r.x && !here.has(r.k)) {
          dropRow(r.k);
          fresh = true;
        }
    }
    for (const u of d.rows) {
      rowOne(u);
      noEcho(u, u.base);
      // updates carry only the fields that changed: merged onto the row we have (a new object, so renders see the change)
      const prev = S.rows.get(u.k),
        r = prev && d.part ? { ...prev, ...u } : u;
      if (!prev) fresh = true;
      else {
        r._dir = undefined;
        if (u.mid != null && prev.mid !== r.mid) r._dir = r.mid > prev.mid ? 1 : -1;
      } // the tick flash only when the price moved
      putRow(r, prev);
    }
    if (fresh) {
      dirty.order = true;
      buildCats();
    }
    if (d.full) lateLogos();
    schedule();
  });
  // outside Solana: what belongs to the asset (kind, name, logo) comes once, the taker flow as net and total
  on('xrows', (d) => {
    let fresh = false;
    if (d.assets) {
      S.assets = d.assets;
      for (const b in d.assets) noEcho(d.assets[b], b);
      if (!d.full) for (const r of S.rows.values()) if (r.x) putRow({ ...r, ...S.assets[r.base] }, r);
    }
    if (d.full) {
      S.all = true;
      const now = new Set(d.rows.map((u) => u.k));
      for (const r of [...S.rows.values()]) if (r.x && !now.has(r.k)) dropRow(r.k);
    }
    for (const u of d.rows) {
      rowOne(u);
      const prev = S.rows.get(u.k),
        i = u.k.indexOf(':'),
        r =
          prev && !d.full
            ? { ...prev, ...u }
            : {
                group: 'Crypto',
                cat: 'Other',
                ...u,
                x: 1,
                venue: u.k.slice(0, i),
                sym: u.k.slice(i + 1),
                ...S.assets[u.base],
              };
      for (const w of [5, 30])
        if (`n${w}` in u || `v${w}` in u) {
          const n = r[`n${w}`],
            v = r[`v${w}`];
          r[`f${w}`] = v > 0 ? { net: n, vol: v, b: (v + n) / 2, s: (v - n) / 2, buy: (v + n) / 2 / v, n: 1 } : null;
        }
      if (!prev) fresh = true;
      else {
        r._dir = undefined;
        if (u.mid != null && prev.mid !== r.mid) r._dir = r.mid > prev.mid ? 1 : -1;
      }
      putRow(r, prev);
    }
    for (const k of d.gone || []) dropRow(k);
    if (fresh || d.gone) {
      dirty.order = true;
      buildCats();
    }
    if (d.full || d.assets) lateLogos();
    if (d.full && S.view === 'flow') {
      renderTape(true);
      renderFlowSide(true);
    } /* orders drawn before the assets were known have neither logo nor name */
    schedule();
  });
  on('pulse', (d) => {
    sampleMsgs(d.venues);
    S.vs = d.vs || S.vs;
    S.h = d.h;
    S.ha = d.ha || S.ha;
    S.flow = d.flow;
    for (const k of ['fv', 'fx', 'hh', 'hx']) if (d[k]) S[k] = d[k];
    /* sent only when they change */ heardVenues(d.venues);
    S.backfill = d.backfill;
    dirty.pulse = true;
    schedule();
  });
  on('sparks', (d) => {
    if (d.part) {
      for (const [k, v] of Object.entries(d.sp)) S.sparks[k] = { ...(S.sparks[k] || {}), ...v };
    } else S.sparks = d;
    dirty.sparks = true;
    schedule();
  });
  on('net', (d) => {
    S.net = d;
    dirty.net = true;
    schedule();
  });
  on('book', (d) => {
    S.putBook(d.k, d);
    dirty.book = true;
    schedule();
  });
  on('trades', (d) => {
    const old = first && !seenT.size;
    if (first) {
      first = false;
      d = d.filter((t) => !(t.t <= seenT.get(`${t.venue}:${t.sym}`)));
    }
    onTrades(d.map(tradeOne), old);
  }); // the first batch is each market's last trades: only the ones not held yet
  on('who', (d) => whoIs(d));
  on('refs', (d) => {
    S.refs = d;
    dirty.pulse = true;
    schedule();
    SPOTS.render();
  });
  on('chatLog', chatLog);
  on('chat', chatAdd);
  on('chatDel', chatDel);
  // the browser tries again by itself, except when the answer was not a stream (a server restarting behind the public link)
  me.onerror = () => {
    const other = ws && !bySocket;
    if (!other) cut();
    if (me.readyState === 2)
      setTimeout(
        () => {
          if (es === me) connect();
        },
        other ? 0 : 3000 + Math.random() * 2000,
      );
  };
}
const cut = () => {
  if (!S.lost) {
    S.lost = Date.now();
    renderStatus();
    setTimeout(renderStatus, 4100);
  }
}; // the line above the footer waits four seconds: a short cut moves nothing
// a feed that has said nothing for 20 seconds is dead, even if the browser has not noticed (a laptop that slept, a network that changed)
// (a WebSocket that waits for its first answer is asked again too: unlike an EventSource it does not try by itself)
setInterval(() => {
  if ((es?.readyState === 1 || (bySocket && es?.readyState === 0)) && Date.now() - S.heard > 20_000) {
    es.close();
    cut();
    connect();
  }
}, 5000);
// the charts on screen fetch what they missed: after a cut, a sleep, or another page
function refill() {
  for (const c of S.view === 'chart' ? tv.panes.map((p) => p.chart) : S.view === 'coin' ? [COIN.chart] : [xp.chart])
    c?.refill();
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 60_000) refill();
});
let focusKey = '';
function sendFocus() {
  if (!S.cid) return;
  // the market open or on the chart: its book ten times a second, and its trades. The others of the same asset, side by side: twice a second
  const grouped =
    S.view === 'chart' ? tv.panes.flatMap((p) => p.chart.sources) : S.view === 'coin' ? COIN.chart?.sources || [] : [];
  const ks = [
      ...new Set(
        [
          S.open,
          ...(S.view === 'chart' ? [S.chartSel, ...tv.panes.map((p) => p.k)] : S.view === 'coin' ? [COIN.src?.k] : []),
        ].filter(Boolean),
      ),
    ],
    slow = [...new Set([...grouped, ...(xp.shown || []), ...BOOKS.focus(), ...venueKeys()])].filter(
      (k) => !ks.includes(k),
    ),
    step = S.view === 'chart' ? stepSent(BOOKS.stepAsked(S.chartSel)) : '',
    key = `${ks.join(',')}&slow=${encodeURIComponent(slow.join(','))}&step=${step}`,
    tape =
      grouped.length || (S.view === 'chart' && S.rows.has(S.chartSel) && BOOKS.all(S.rows.get(S.chartSel)))
        ? '&tape=1'
        : S.view === 'flow'
          ? '&big=1'
          : '';
  if (key + tape === focusKey) return;
  focusKey = key + tape;
  fetch(
    `/api/focus?cid=${S.cid}&k=${ks.map(encodeURIComponent).join(',')}&slow=${encodeURIComponent(slow.join(','))}${step ? `&step=${encodeURIComponent(step)}` : ''}${tape}`,
  ).catch(() => {});
}
setInterval(() => {
  S.rate.bps = S.rate.bytes;
  S.rate.eps = S.rate.ev;
  S.rate.bytes = 0;
  S.rate.ev = 0;
}, 1000);

// the markets of Solana come first, the others a moment later: a page that picks a market or draws once waits for both
const settled = () => S.all || (S.rows.size > 0 && performance.now() > S.wait);
let raf = 0;
S.act = 0;
for (const ev of ['pointerdown', 'click', 'input', 'keydown'])
  window.addEventListener(
    ev,
    () => {
      S.act = performance.now();
      if (S.paused) setTimeout(schedule, 60);
    },
    true,
  );
window.addEventListener(
  'pointerdown',
  (e) => {
    S.press = e.target.closest?.('tr, [data-b], [data-k]') ? performance.now() : 0;
  },
  true,
);
for (const t of ['click', 'pointercancel', 'dragend'])
  window.addEventListener(
    t,
    () => {
      S.press = 0;
    },
    true,
  );
const putIn = (el, html) => {
  if (el && el._h !== html) {
    el._h = html;
    // the second line of a page's header, sentence by sentence: on one line it shows those that fit whole
    el.innerHTML = html.startsWith('<div class="sm-h">')
      ? html.replace(/<p>(.*?)<\/p>/s, (m, p) => `<p>${INS.sents(p)}</p>`)
      : html;
  }
}; // the page changes only when its words do
function schedule() {
  if (!raf) raf = requestAnimationFrame(flush);
}
function flush() {
  raf = 0;
  if (S.press && performance.now() - S.press < 700) {
    setTimeout(schedule, 90);
    return;
  } // a row is being clicked: rebuild once the button is up
  if (S.paused && performance.now() - S.act > 700) return; // paused holds the live data; what you click or type still answers
  const v = S.view;
  if (dirty.pulse) renderPulse();
  if (v === 'markets') {
    if (S.kind === 'spot') {
      if (dirty.order) SPOTS.render();
    } else {
      renderTable(dirty.order);
      updateXp();
    }
  } else if (v === 'assets') {
    if (dirty.pulse || dirty.order) CMP.paint();
  } else if (v === 'carry' && (dirty.pulse || dirty.order)) {
    if (FDG.mode_ === 'pairs') renderCarry();
    FDG.paint();
  } else if (v === 'flow') {
    if (dirty.trades) renderTape();
    if (dirty.pulse) renderFlowSide();
  } else if (v === 'chart') {
    if (!tv.loaded && (S.rows.has(S.chartSel) ? S.rows.size : settled())) loadTv(true);
    chartFrame();
  } else if (v === 'coin') coinFrame();
  else if (v === 'network' && (dirty.net || dirty.pulse)) renderNetwork();
  else if (v === 'map' && (dirty.pulse || dirty.order)) renderMap();
  else if (v === 'stocks') {
    if (dirty.pulse || dirty.order) renderStocks();
    updateXp();
  }
  if (dirty.pulse || dirty.net) renderStatus();
  if (dirty.net)
    $('#tpsNow').textContent =
      S.net?.perf?.length && Date.now() - S.net.slotAt < NET_OLD
        ? Math.round(S.net.perf[S.net.perf.length - 1].tps).toLocaleString()
        : '--';
  dirty.rows.clear();
  dirty.as.clear();
  Object.assign(dirty, { order: false, pulse: false, sparks: false, book: false, trades: false, net: false });
  // a page opened by its address can be drawn before the first markets arrive: once they are here it is drawn again, with logos and prices
  if (!S.filled && settled()) {
    S.filled = true;
    if (v === 'carry') FDG.paint();
    else if (v === 'predictions') renderPredictions();
    else if (v === 'when') paintWhen();
    else if (v === 'screener') {
      fixScreener(SCR.d);
      renderScreener();
    }
  }
}

// ------------------------------------------------------------------ top bar + status
setInterval(() => {
  const n = S.net;
  if (n?.slot && Date.now() - n.slotAt > NET_OLD) {
    const b = $('#slotBig');
    if (b) b.textContent = '--';
  } else if (n?.slot) {
    const slotMs = n.perf?.[n.perf.length - 1]?.slotMs || 400,
      v = (n.slot + Math.max(0, Math.floor((Date.now() - n.slotAt) / slotMs))).toLocaleString();
    const b = $('#slotBig');
    if (b) b.textContent = v;
  }
  $('#clock').textContent = new Date().toISOString().slice(11, 19);
}, 100);
// no spread: a pool has none, an order book whose quotes stopped has none for now
const noSpread = (r) =>
  venueMeta(r.venue)?.covers?.book ? '<span class="nil">--</span>' : `<span class="nil w">${noBook(r.venue)}</span>`;
const LOADED = { n: -1, at: 0 };
/** the start screen (start.js) lights the ribs of each venue that answers and moves with its trades. It leaves when it is clicked */
function startLog() {
  const st = window.__start;
  if (!st || st.over) return;
  st.live(S.venues.filter((v) => v.state === 'live').map((v) => v.id));
  const B = settled() && figOf('BTC', '');
  if (B) st.price(B.px, B.ch24);
}
const NET_OLD = 90_000; // what the chain said longer ago than that is not shown as now
const isLive = (v) => v.state === 'live' && !quietFeed(v);
const MET = new Map(); // DEX → when this page first saw it connect
/** a server that has just started is still reaching it: only after a while is it said not to answer */
const coming = (v) => {
  if (v.state !== 'connecting') return false;
  if (!MET.has(v.id)) MET.set(v.id, Date.now());
  return Date.now() - MET.get(v.id) < 45_000;
};
function renderStatus() {
  const live = S.venues.filter(isLive).length;
  const vb = $('#venuesNow'),
    soon = !S.venues.length || S.venues.some(coming),
    off = S.venues.filter((v) => v.state !== 'live' && !coming(v)).map((v) => v.name),
    quiet = S.venues.filter(quietFeed).map((v) => v.name),
    few = (l) => `${l.slice(0, 2).join(', ')}${l.length > 2 ? ` and ${l.length - 2} more` : ''}`;
  vb.classList.toggle('bad', !!S.lost || off.length > 0);
  vb.classList.toggle('quiet', !S.lost && !off.length && (soon || quiet.length > 0));
  $('#venuesNow b').textContent = S.lost
    ? 'Reconnecting…'
    : !S.venues.length
      ? 'Connecting…'
      : off.length
        ? `${few(off)} not answering`
        : soon
          ? `${live} of ${S.venues.length} DEXs live`
          : quiet.length
            ? `${few(quiet)}: no live trades`
            : window.DEMO
              ? `Demo, recorded ${window.DEMO}`
              : `${live} DEXs live`;
  vb.dataset.tip = S.lost
    ? `No live data since ${hm(S.lost)} UTC. What is on the page dates from then.`
    : S.venues
        .map(
          (v) =>
            `${v.name}: ${quietFeed(v) ? `no live trades or books for ${dur(v.wsAge)}, prices only` : `${v.state}${v.covers?.flow ? ', live trades and books' : v.covers?.book ? ', live books' : ', prices only'}`}`,
        )
        .join('\n');
  const b = S.backfill;
  if (b.done !== LOADED.n) {
    LOADED.n = b.done;
    LOADED.at = Date.now();
  } // a line that never comes (one market out of 439) does not hold the notice
  {
    const ll = $('#loadLine'),
      busy = b.total && b.total - b.done > 3 && Date.now() - LOADED.at < 60_000,
      gone = S.lost && Date.now() - S.lost > 4000;
    ll.hidden = !busy && !gone;
    ll.classList.toggle('lost', !!gone);
    if (gone) ll.textContent = `No live data since ${hm(S.lost)} UTC. Reconnecting…`;
    else if (busy) ll.textContent = `Loading price history… ${b.done} of ${b.total}`;
  }
  startLog();
}

// ------------------------------------------------------------------ pulse, flow chart, movers
const TAGLINE = 'The best perp DEXs, one screen.';
const flowVenues = (scope = perpScope()) => S.venues.filter((v) => v.covers?.flow && inScope(v.id, scope)); // who says which side the taker was on
/** the figures of the header for the venues picked: the server's own totals for everything and for Solana, the rows added up for the rest */
function headOf(scope = perpScope()) {
  const rs = oiRows().filter((r) => inScope(r.venue, scope)),
    n = rs.length,
    base = new Set(rs.map((r) => r.base)).size,
    h = scope === '' ? S.ha : scope === 'solana' ? S.h : null;
  if (h) return { ...h, n, base };
  let vol24 = 0,
    oi = 0;
  const F = { 5: { b: 0, s: 0, n: 0 }, 30: { b: 0, s: 0, n: 0 } },
    liq1h = { n: 0, longs: 0, shorts: 0, big: null },
    pay = [];
  for (const r of rs) {
    vol24 += r.vol24 || 0;
    oi += r.oi || 0;
    if (r.rate1h != null && !isBorrow(r)) pay.push([r.rate1h, r.oi]);
    for (const k of [5, 30]) {
      const f = r[`f${k}`];
      if (f?.n) {
        F[k].b += f.b;
        F[k].s += f.s;
        F[k].n += f.n;
      }
    }
  }
  for (const [id, x] of Object.entries(S.vs || {}))
    if (inScope(id, scope) && x.liqN) {
      liq1h.n += x.liqN;
      liq1h.longs += x.liqL || 0;
      liq1h.shorts += x.liqS || 0;
      if (x.big && x.big.usd > (liq1h.big?.usd || 0)) liq1h.big = { ...x.big, venue: id };
    }
  const f = ({ b, s, n: k }) => ({ net: b - s, vol: b + s, buy: b + s ? b / (b + s) : null, n: k });
  return { vol24, oi, n, base, fund: middle(pay), f5: f(F[5]), f30: f(F[30]), liq1h };
}
const STATE = { d: null };
const loadState = async () => {
  const d = await fetch('/api/state')
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null);
  if (d?.assets) {
    STATE.d = d;
    dirty.pulse = true;
    schedule();
  }
};
loadState();
setInterval(loadState, 30_000);
setTimeout(loadState, 6000);
/** the top of the first page: the market in a sentence, then five figures, each next to its usual (insight.js) */
function renderPulse() {
  if (S.view === 'flow') tapePage().flow(flowView().data);
  if (S.view !== 'markets') return;
  if (!S.h || !S.ha)
    return putIn(
      $('#sum'),
      INS.waiting('Reading the market…', 'Every DEX, asset by asset.', [
        'Volume, 24h',
        'Open interest',
        'Funding',
        'Large accounts',
        'Liquidated, 1h',
      ]),
    );
  const of = perpScope(),
    // Bitcoin's change is the one its own line shows underneath
    btc = figOf('BTC', '')?.ch24,
    withBtc = (d) => (d?.btc && btc != null ? { ...d, btc: { ...d.btc, ch24: btc } } : d);
  putIn(
    $('#sum'),
    INS.band(of === '' ? withBtc(STATE.d) : null, headOf(of), {
      spark: sparkSVG,
      per: FUNIT_LABEL[FUNIT.u],
      liq: S.venues.some((v) => v.liqs && inScope(v.id, of)),
      name: of === '' ? '' : scopeName(of),
    }),
  );
}
$('#sum').addEventListener('click', (e) => {
  const to = e.target.closest('[data-sum]')?.dataset.sum;
  if (!to) return;
  if (to === 'liq') {
    S.tapeF.side = 'liq';
    S.tapeF.min = 0;
    setView('flow');
  } else goView(to);
});
function canvas2d(c) {
  const dpr = window.devicePixelRatio || 1,
    w = c.clientWidth,
    h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = "10px 'Geist Mono', ui-monospace, monospace";
  return { g, w, h };
}
const cv = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function rr(g, x, y, w, h) {
  g.fillRect(x, y, w, h);
}
/** Minute by minute, what takers did on the DEXs picked: [{ t, b, s, l, n, covered, by: { DEX: [bought, sold] } }]. */
function flowLine(scope = perpScope()) {
  const own = flowVenues(scope),
    F = S.flow || [],
    n = F.length,
    X = S.fx;
  if (!own.length) return [];
  return F.map((d, i) => {
    const by = {};
    let b = 0,
      s = 0;
    for (const v of own) {
      const l = S.fv?.venues?.[v.id],
        x = l?.[l.length - n + i];
      if (x && x[0] + x[1]) {
        by[v.id] = x;
        b += x[0];
        s += x[1];
      }
    }
    const j = X ? Math.round((d.t - X.t0) / 60) : -1;
    return {
      t: d.t,
      b,
      s,
      l: scope === '' ? (d.l || 0) + (X?.l[j] || 0) : scope === 'solana' ? d.l || 0 : 0,
      n: d.n,
      covered: d.covered,
      by,
    };
  });
}
// the chart shows the minutes actually covered (at least 15, at most 60), not an hour of stripes
function flowView() {
  const f = flowLine(),
    first = f.findIndex((d) => d.covered);
  const start = first < 0 ? Math.max(0, f.length - 15) : Math.max(0, Math.min(first - 1, f.length - 15));
  return { data: f.slice(start) };
}
// ------------------------------------------------------------------ categories
function buildCats() {
  const counts = new Map(),
    gcounts = new Map(),
    one = (r) => {
      counts.set(r.cat, (counts.get(r.cat) || 0) + 1);
      gcounts.set(r.group, (gcounts.get(r.group) || 0) + 1);
    },
    here = (r) => inScope(r.venue, S.venue);
  // what is counted is what the table lists: assets, or markets
  if (S.kind === 'spot') {
    for (const x of SPOTS.rows()) {
      const r = anyOf(x.base);
      if (r && (!S.venue || x.venues.some(([v]) => inScope(v, S.venue)))) one(r);
    }
  } else if (folded())
    for (const b of basesOf()) {
      const r = marketsOf(b).find(here);
      if (r) one(r);
    }
  else for (const r of oiRows()) if (here(r)) one(r);
  const groups = ['', 'Crypto', 'Stocks', 'Commodities', 'FX'].filter(
    (g) => !g || S.kind !== 'spot' || gcounts.get(g) || S.group === g,
  );
  const stars = [...FAV].reduce(
    (n, b) => n + (folded() ? +marketsOf(b).some(here) : marketsOf(b).filter(here).length),
    0,
  );
  $('#groupSeg').innerHTML =
    (FAV.size
      ? `<button data-g="*" class="${S.group === '*' ? 'on' : ''}" aria-label="Starred" data-tip="What you starred">${ic('star')}<span class="sub">${stars}</span></button>`
      : '') +
    groups
      .map(
        (g) =>
          `<button data-g="${g}" class="${S.group === g ? 'on' : ''}">${g || 'All'}${g ? ` <span class="sub">${gcounts.get(g) || 0}</span>` : ''}</button>`,
      )
      .join('');
  const cats = S.group && S.groups ? S.groups[S.group] || [] : [];
  $('#catChips').innerHTML =
    cats.length > 1
      ? [
          `<button data-c="" class="${!S.cat ? 'on' : ''}">All ${S.group.toLowerCase()}</button>`,
          ...cats
            .filter((c) => counts.get(c))
            .map(
              (c) =>
                `<button data-c="${esc(c)}" class="${S.cat === c ? 'on' : ''}">${esc(catName(c))}<span class="n">${counts.get(c)}</span></button>`,
            ),
        ].join('')
      : '';
}
$('#groupSeg').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  S.group = b.dataset.g;
  S.cat = '';
  savePrefs();
  buildCats();
  dirty.order = true;
  schedule();
};
$('#catChips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  S.cat = b.dataset.c;
  savePrefs();
  buildCats();
  dirty.order = true;
  schedule();
};

// ------------------------------------------------------------------ markets table (rows stay where they are)
// Several venues picked: a line for each asset, with all its markets added up. One venue, or "one line per market" in the View menu: a line
// for each market. The line of an asset is known by "@SOL", the line of a market by its key.
const folded = () => S.by !== 'market' && !isVenue(S.venue),
  rid = (k) => (folded() ? `@${S.rows.get(k)?.base}` : k);
/** a title over cells that hold a figure and a scale: what the scale sets it against stands over the scale */
const keyed = (t, vs, as = '') => `<span class="tri hd${as}"><b>${t}</b><em>${vs}</em></span>`;
// id, title, class, share of the width, what it means
const COLS = {
  market: [
    ['base', 'Market', '', 15.43],
    ['mid', 'Price', 'r', 7.37],
    ['ch5', '5m', 'r', 4.78],
    ['ch1h', '1h', 'r', 9.76],
    ['ch24', '24h', 'r', 9.76],
    ['spread', 'Spread', 'r', 5.12, 'Best ask minus best bid, in basis points'],
    ['depth', 'Depth ±1%', 'r', 8.74, 'Resting liquidity within 1% of the mid, both sides. The bar is the bid share.'],
    ['basis', 'Basis', 'r', 4.64, 'Mark versus oracle, in basis points. Sorting ranks by size, above or below.'],
    ['rate1h', 'Funding', 'r', 5.87, 'Per hour. Jupiter shows its long borrow fee.'],
    ['oi', 'Open interest', 'r', 10.24],
    ['vol24', 'Volume 24h', 'r', 7.65],
    ['net', 'Taker flow', '', 10.64],
  ],
  asset: [
    ['base', 'Asset', '', 13.5],
    ['mid', 'Price', 'r', 7, 'On the DEX that leads it'],
    ['ch5', '5m', 'r', 4.7],
    ['ch1h', '1h', 'r', 5],
    ['ch24', '24h', 'r', 8.5],
    [
      'vol24',
      keyed('Volume 24h', '<u>vs </u><i>a </i>usual<i> day</i>'),
      'r',
      11,
      'Every DEX added up. The scale and the figure after it: against the middle day of its last month',
    ],
    [
      'oi',
      'Open interest',
      'r',
      9.5,
      'Every DEX added up, and its change over a day once the effect of the price is taken off',
    ],
    [
      'rate1h',
      keyed('Funding <span class="funit">/h</span>', '<i>vs </i>usual', ' f'),
      'r',
      9.5,
      'Average, weighted by open interest. The scale: where it stands in its last three weeks. Orange: longs pay more than usual. Blue: shorts do. White: far less than usual',
    ],
    [
      'range',
      'Lowest to highest',
      'r',
      12,
      'The DEX where funding is lowest, and the one where it is highest, among those with 0.1% of the open interest or more',
    ],
    [
      'big',
      'Large accounts',
      '',
      9.5,
      'What the accounts of Hyperliquid with half a million dollars open or more hold of it',
    ],
    [
      'read',
      'What is going on',
      '',
      9.5,
      'Who moves the price: positions that open are a full mark, positions that close a hollow one',
    ],
    [
      'where',
      'Largest share',
      '',
      8.6,
      'The DEX with the most of its open interest, and how much of it. The bar is all of it, by DEX: those of Solana are one part, in purple',
    ],
    ['net', 'Taker flow', '', 10.6],
  ],
};
const colsNow = () => COLS[folded() ? 'asset' : 'market'];
const SORT = {
  base: (r) => r.base,
  mid: (r) => r.mid,
  ch5: (r) => r.ch5,
  ch1h: (r) => r.ch1h,
  ch24: (r) => r.ch24,
  spread: (r) => r.spread,
  depth: (r) => r.depth,
  basis: (r) => (r.basis == null ? null : Math.abs(r.basis)),
  rate1h: (r) => r.rate1h,
  oi: (r) => r.oi ?? (r.vol24 ? r.vol24 / 1e3 : null),
  vol24: (r) => r.vol24,
  net: (r) => (r.L ? r.flow?.net : flowOf(r)?.net),
};
// the same for a line that stands for an asset (its figures: coins.js, and COINS for what the server knows of it)
const READ_AT = {
  'longs-in': 7,
  'shorts-out': 6,
  more: 5,
  same: 4,
  quiet: 3,
  fewer: 2,
  'longs-out': 1,
  'shorts-in': 0,
};
const ASORTS = {
  ...SORT,
  base: (f) => f.base,
  mid: (f) => f.px,
  range: (f) => f.range,
  where: (f) => split(f.rs, 'oi', { fold: S.venue !== 'solana' })[0]?.share,
  big: (f) => {
    const w = COINS.m.get(f.base)?.wh;
    return w ? w.long / (w.long + w.short) : null;
  },
  read: (f) => {
    const c = COINS.m.get(f.base);
    return c?.read ? READ_AT[c.read] + Math.min(0.9, Math.abs(c.oiC || 0)) : null;
  },
};
/** the lines of the table for the filters set, in order: market keys, or "@SOL" for an asset */
function filtered() {
  const A = folded(),
    pass = (r) =>
      inScope(r.venue, S.venue) &&
      (!S.group || (S.group === '*' ? FAV.has(r.base) : r.group === S.group)) &&
      (!S.cat || r.cat === S.cat) &&
      matches(A ? { ...r, venue: '' } : r, S.q);
  const list = (
    A
      ? basesOf()
          .filter((b) => marketsOf(b).some(pass))
          .map((b) => figOf(b))
      : oiRows().filter(pass)
  ).map((r) => ({ id: A ? `@${r.base}` : r.k, r }));
  const G = A ? ASORTS : SORT,
    f = G[S.sort.key] || G.oi,
    dir = S.sort.dir;
  return list
    .map((o) => {
      o.v = f(o.r);
      return o;
    })
    .sort((a, b) => {
      const x = a.v,
        y = b.v;
      if (x == null && y == null) return a.id.localeCompare(b.id);
      if (x == null) return 1;
      if (y == null) return -1;
      return typeof x === 'string' ? x.localeCompare(y) * -dir : (x - y) * dir;
    });
}
const rowEls = new Map();
// only the rows on screen are redrawn as prices move; a row off screen is marked stale and redrawn when it scrolls in
const rowVis = new Set();
const rowIO = new IntersectionObserver(
  (es) => {
    let stale = false;
    for (const e of es) {
      const k = e.target._id;
      if (e.isIntersecting) {
        rowVis.add(k);
        if (e.target._stale) stale = true;
      } else rowVis.delete(k);
    }
    if (stale && S.view === 'markets') {
      dirty.rows.add('__vis');
      schedule();
    }
  },
  { rootMargin: '300px 0px' },
);
let order = [],
  flowMax = 1;
const nc = (why) => `<span class="nil" data-tip="${esc(why)}">--</span>`;
const sparkCell = (spark, v) =>
  `<span class="cw">${spark?.length > 1 ? sparkSVG(spark, 52, 20, v) : ''}<span class="p ${cls(v)}">${pct(v)}</span></span>`;
// lengths go by the square root: next to Bitcoin the others would be a dot
const flowCell = (f) =>
  f?.n
    ? `<span class="flow"><span class="fbar"><i class="b" style="width:${Math.sqrt(f.b / flowMax) * 50}%"></i><i class="s" style="width:${Math.sqrt(f.s / flowMax) * 50}%"></i></span><span class="n ${cls(f.net)}">${usd(f.net, { sign: true })}</span></span>`
    : '<span class="nil">--</span>';
/** the change beside an open interest: positions opened or closed over some hours. What the price did to their value is left out: it is not somebody coming in or leaving */
/* every row keeps the place of that figure, so the amounts stand in one column; a change under half a percent is said, dimmed: a bare place was taken for a figure that is missing */
const oiMove = (v, h) =>
  v == null
    ? ' <span class="oim"></span>'
    : ` <span class="oim ${Math.abs(v) >= 0.005 ? cls(v, 1) : 'calm'}" data-tip="${h === 1 ? 'Positions, against an hour ago' : `Positions, against ${h} hours ago`}.&#10;The price&#39;s own move is left out">${pct(v, 1)}</span>`;
/** who holds how much, as one stacked bar and the largest name; the rest is in its tooltip */
function whereCell(rs, f = 'oi') {
  const parts = split(rs, f, { fold: S.venue !== 'solana' });
  if (!parts.length) return '<span class="nil">--</span>';
  const top = parts[0],
    w = Math.max(...parts.map((p) => p.name.length));
  return `<span class="wsit" data-tip="${esc(parts.map((p) => `${p.name.padEnd(w)}  ${usd(p.v).padStart(8)}  ${(p.share * 100).toFixed(p.share < 0.1 ? 1 : 0).padStart(4)}%`).join('\n'))}">${shareBar(parts.map((p) => [p.share, p.color]))}${vdot(top.id === 'solana' ? 'dex' : top.id)}<span>${(top.share * 100).toFixed(0)}%</span></span>`;
}
/** the line of an asset, every venue picked added up */
function cellsA(f) {
  const L = f.L,
    sp = sparkOf(f.base),
    c = COINS.m.get(f.base),
    side = (r) =>
      `<span class="fr">${vdot(r.venue)}<span style="color:${fhText(r.rate1h)}">${rate(r.rate1h)}</span></span>`;
  return [
    `<span class="mks">${mk(L, { venue: false })}${kindTag(L)}${star(f.base, true)}</span>`,
    `<span class="price">${px(f.px)}</span>`,
    `<span class="${cls(f.ch5)}">${pct(f.ch5)}</span>`,
    `<span class="${cls(f.ch1h)}">${pct(f.ch1h)}</span>`,
    sparkCell(sp.s24, f.ch24),
    INS.volCell(f.vol24, c?.u),
    f.oi > 0 ? `${usd(f.oi)}${oiMove(c?.oiC, c?.readH)}` : '<span class="nil">--</span>',
    f.rate1h != null ? INS.fundCell(f.rate1h, c?.fr) : '<span class="nil">--</span>',
    f.range != null
      ? `<span class="frs" data-tip="${esc(`${VN(f.lo.venue)} ${rate(f.lo.rate1h)}\n${VN(f.hi.venue)} ${rate(f.hi.rate1h)}`)}">${side(f.lo)}${side(f.hi)}</span>`
      : f.lo
        ? `<span class="frs">${side(f.lo)}</span>`
        : '<span class="nil">--</span>',
    INS.bigCell(c?.wh),
    INS.readCell(c),
    whereCell(f.rs),
    flowCell(f.flow),
  ];
}
/** its price has not come for two minutes, or its venue has stopped answering: what is shown is the last one it gave */
const oldPx = (r) => VM.get(r.venue)?.state === 'stale' || (r.ts > 0 && Date.now() - r.ts > 120_000);
function cells(r) {
  const meta = venueMeta(r.venue),
    f = flowOf(r),
    sp = S.sparks[r.k] || {},
    sides = meta?.covers?.flow;
  return [
    `<span class="mks">${mk(r)}${star(r.base, true)}</span>`,
    oldPx(r)
      ? `<span class="price was" data-tip="The last price ${VN(r.venue)} gave${r.ts > 0 ? `, at ${hm(r.ts)} UTC` : ''}">${px(r.mid)}</span>`
      : `<span class="price">${px(r.mid)}</span>`,
    `<span class="${cls(r.ch5)}">${pct(r.ch5)}</span>`,
    sparkCell(sp.s1h, r.ch1h),
    sparkCell(sp.s24, r.ch24),
    r.spread != null
      ? spr(r.spread)
      : meta?.covers?.book
        ? '<span class="nil">--</span>'
        : nc('Pool DEX: no order book'),
    r.depth != null
      ? `<span class="dep">${r.depthPartial ? '≥' : ''}${usd(r.depth)}${r.imb != null ? `<span class="ibar" data-tip="${(r.imb * 100).toFixed(0)}% of it is bids${r.depthPartial ? '\nThe DEX publishes 10 levels, so this is a floor' : ''}"><i style="width:${r.imb * 100}%"></i></span>` : ''}</span>`
      : '<span class="nil">--</span>',
    r.basis != null
      ? `<span class="${Math.abs(r.basis) > 0.002 ? 'far' : ''}">${gapText(r.basis, '')}</span>`
      : '<span class="nil">--</span>',
    r.rate1h != null
      ? isBorrow(r)
        ? `<span class="borrow" data-tip="Long borrow fee per hour (pool DEX)">${rate(r.rate1h)}</span>`
        : rate(r.rate1h)
      : '<span class="nil">--</span>',
    r.oi != null ? `${usd(r.oi)}${oiMove(r.oiCh1h, 1)}` : nc('Not known yet'),
    usd(r.vol24),
    meta && !sides ? nc(`${meta.name}: its trades are only read for the markets you open`) : flowCell(f),
  ];
}
/** the head of the table and the widths, for a line per asset or per market */
let headFor = '';
function drawHead() {
  const C = colsNow(),
    key = folded() ? 'asset' : 'market',
    t = $('#mktTable');
  if (headFor === key) return;
  headFor = key;
  t.dataset.by = key;
  for (const el of rowEls.values()) {
    rowIO.unobserve(el);
    el.remove();
  }
  rowEls.clear();
  rowVis.clear();
  order = [];
  if (xp.el?.closest('#mktBody')) closeXp();
  t.querySelector('colgroup').innerHTML = C.map(([id, , , w]) => `<col class="c-${id}" style="width:${w}%">`).join('');
  t.tHead.innerHTML = `<tr>${C.map(([id, l, c, , tip]) => `<th class="${c} c-${id}" data-sort="${id}" tabindex="0"${id === 'oi' ? ' data-sh="OI"' : ''}${tip ? ` data-tip="${esc(tip)}"` : ''}>${l}</th>`).join('')}</tr>`;
  $('#mktRest').rows[0].cells[0].colSpan = C.length;
  applyFunit();
  applyColSet();
}
// the price flash on a tick, restarted without forcing the page to lay itself out again
const FLASH_REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
let FLASH_C = null; // the theme's flash colours, read once per theme
function flash(td, dir) {
  if (FLASH_REDUCED || !td.animate) return;
  if (!FLASH_C) {
    const cs = getComputedStyle(document.documentElement);
    FLASH_C = [
      cs.getPropertyValue('--up-soft').trim() || 'rgba(66,224,94,.28)',
      cs.getPropertyValue('--dn-soft').trim() || 'rgba(255,95,95,.28)',
    ];
  }
  td.getAnimations().forEach((a) => a.cancel());
  td.animate([{ backgroundColor: dir > 0 ? FLASH_C[0] : FLASH_C[1] }, { backgroundColor: 'transparent' }], {
    duration: 700,
  });
}
// the first screenful is drawn at once and a second one just after; the rows below are drawn when the reader gets near them
// and taken away again when the reader goes back up. An empty row keeps their height, so the scroll bar never changes.
// With all 425 rows in the page every price tick cost twice as much.
const ROWS_KEPT = 110;
let rowLim = 50,
  rowGrow = 0,
  rowTrim = 0,
  rowScan = 0;
const shownRows = () => (rowLim < order.length ? order.slice(0, rowLim) : order);
function restRows() {
  // the height of the rows that are not drawn
  const body = $('#mktBody'),
    rest = $('#mktRest'),
    left = order.length - rowLim,
    n = Math.min(rowLim, order.length);
  rest.hidden = left <= 0;
  if (left <= 0) return 0;
  const h = (body.offsetHeight - (xp.el?.parentNode === body ? xp.el.offsetHeight : 0)) / n;
  if (h > 0) rest.rows[0].cells[0].style.height = `${Math.round(left * h)}px`;
  return h;
}
function growRows(n = ROWS_KEPT - rowLim) {
  rowGrow = 0;
  if (S.view !== 'markets' || rowLim >= order.length || !(n > 0)) return;
  const more = order.slice(rowLim, rowLim + n),
    frag = document.createDocumentFragment();
  rowLim += n;
  const at = S.open && rid(S.open);
  for (const k of more) {
    drawRow(k, true);
    const el = rowEls.get(k);
    if (el) {
      frag.appendChild(el);
      if (k === at && xp.el) frag.appendChild(xp.el);
    }
  }
  $('#mktBody').appendChild(frag);
  restRows();
}
function scanRows() {
  rowScan = 0;
  if (S.view !== 'markets' || !order.length) return;
  if (rowLim < order.length) {
    const h = rowEls.get(order[0])?.offsetHeight || 28,
      near = innerHeight + 900 - $('#mktRest').getBoundingClientRect().top;
    if (near > 0) growRows(Math.max(60, Math.ceil(near / h)));
  }
  clearTimeout(rowTrim);
  if (rowLim > ROWS_KEPT + 40) rowTrim = setTimeout(trimRows, 1500);
}
function trimRows() {
  if (S.view !== 'markets') return;
  const body = $('#mktBody'),
    h = rowEls.get(order[0])?.offsetHeight || 28,
    seen = Math.ceil((innerHeight - body.getBoundingClientRect().top) / h);
  const keep = Math.max(ROWS_KEPT, seen + 70, S.open ? order.indexOf(rid(S.open)) + 20 : 0);
  if (keep >= Math.min(rowLim, order.length) - 40) return;
  for (const k of order.slice(keep, rowLim)) rowEls.get(k)?.remove();
  rowLim = keep;
  restRows();
}
document.addEventListener(
  'scroll',
  () => {
    if (S.view === 'markets') rowScan ||= requestAnimationFrame(scanRows);
  },
  { capture: true, passive: true },
);
function drawRow(k, reorder) {
  const A = k[0] === '@',
    moved = A ? dirty.as.has(k.slice(1)) : dirty.rows.has(k),
    f = A ? figOf(k.slice(1)) : null,
    r = A ? f?.L : S.rows.get(k);
  if (!r) return;
  let el = rowEls.get(k);
  if (!el) {
    el = document.createElement('tr');
    el.className = 'mrow';
    el._id = k;
    el.innerHTML = colsNow()
      .map(([id, , c]) => `<td class="${c} c-${id}"></td>`)
      .join('');
    el._c = [];
    rowEls.set(k, el);
    rowIO.observe(el);
  }
  if (el.dataset.k !== r.k) el.dataset.k = r.k;
  const due = reorder || !el._c.length || el._stale || moved || dirty.sparks || dirty.pulse;
  if (!due) return;
  if (!reorder && el._c.length && !rowVis.has(k)) {
    el._stale = true;
    return;
  }
  el._stale = false;
  const cs = A ? cellsA(f) : cells(r);
  for (let i = 0; i < cs.length; i++)
    if (el._c[i] !== cs[i]) {
      el.children[i].innerHTML = cs[i];
      el._c[i] = cs[i];
    }
  if (r._dir && moved) {
    if (rowVis.has(k)) flash(el.children[1], r._dir);
    r._dir = 0;
  }
  el.classList.toggle('open', !!S.open && k === rid(S.open));
}
function renderTable(reorder) {
  const body = $('#mktBody');
  drawHead();
  if (reorder || !order.length) {
    order = filtered().map((x) => x.id);
    if (S.open && xp.el?.closest('#mktBody') && !order.includes(rid(S.open))) closeXp(); // a filter hid the open market

    for (const el of rowEls.values()) el._c = [];
  }
  // the flow bars share one scale, refreshed every second (rows don't re-sort on their own)
  if (reorder || dirty.pulse || flowMax === 1)
    flowMax = Math.max(
      1,
      ...order.map((k) => {
        const f = k[0] === '@' ? figOf(k.slice(1))?.flow : flowOf(S.rows.get(k) || {});
        return Math.max(f?.b || 0, f?.s || 0);
      }),
    );
  for (const k of shownRows()) drawRow(k, reorder);
  if (reorder) {
    const frag = document.createDocumentFragment();
    const at = S.open && rid(S.open);
    for (const k of shownRows()) {
      const el = rowEls.get(k);
      if (!el) continue;
      frag.appendChild(el);
      if (k === at && xp.el) frag.appendChild(xp.el);
    }
    body.replaceChildren(frag);
    $('#mktTable').setAttribute('aria-rowcount', order.length + 1);
    restRows();
    if (rowLim < Math.min(order.length, ROWS_KEPT) && !rowGrow) rowGrow = setTimeout(growRows, 60);
    rowScan ||= requestAnimationFrame(scanRows);
    if (!order.length)
      body.innerHTML = `<tr class="empty"><td colspan="${colsNow().length}">${S.rows.size ? 'No market matches these filters. <button class="pillbtn accent" data-clearf>Clear filters</button>' : 'Connecting to the DEXs…'}</td></tr>`;
    const N = (v) => v.toLocaleString('en-US'),
      of = folded()
        ? basesOf().filter((b) => marketsOf(b).some((r) => inScope(r.venue, S.venue))).length
        : oiRows().filter((r) => inScope(r.venue, S.venue)).length,
      what = folded() ? 'assets' : 'markets';
    $('#countLbl').textContent = order.length === of ? `${N(of)} ${what}` : `${N(order.length)} of ${N(of)} ${what}`;
    $$('#mktTable th[data-sort]').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.sort === S.sort.key);
      th.classList.toggle('asc', S.sort.dir > 0);
      if (th.dataset.sort === S.sort.key) th.setAttribute('aria-sort', S.sort.dir > 0 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
    $('#mktTable th.c-net').textContent = `Taker flow, ${S.win}m`;
    $('#resort').hidden = true;
  }
}
// rows never move on their own; when the live order drifts from the shown order, offer to update it
setInterval(() => {
  if (S.view !== 'markets' || S.kind === 'spot' || !order.length) return;
  const now = filtered().map((x) => x.id);
  let moved = 0;
  for (let i = 0; i < Math.min(30, now.length); i++) if (now[i] !== order[i]) moved++;
  $('#resort').hidden = moved < 2;
}, 3000);
$('#resort').onclick = () => {
  dirty.order = true;
  schedule();
};

// ------------------------------------------------------------------ inline market (opens under its row)
const xp = { el: null, k: null, chart: null, tf: localStorage.getItem('sl:xtf') || '1h', lastMid: null };
// a market with few trades since the page opened: its last ones are fetched once, so the list is never empty while waiting for the next
const askedTrades = new Set();
async function firstTrades(r) {
  if (!r || askedTrades.has(r.k) || tradesFor(r.k).length >= 20 || !(r.x || venueMeta(r.venue)?.covers?.flow)) return;
  askedTrades.add(r.k);
  const ts = await fetch(`/api/trades?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}`)
    .then((x) => x.json())
    .catch(() => null);
  if (!Array.isArray(ts) || !ts.length) return;
  ts.forEach(tradeOne);
  const id = (t) => `${t.t}:${t.p}:${t.q}`,
    seen = new Set(tradesFor(r.k).map(id));
  const more = ts.filter((t) => !seen.has(id(t))).map((t) => ({ ...t, base: r.base })),
    to = r.x ? 'xtrades' : 'trades';
  S[to] = S[to].concat(more).sort((x, y) => y.t - x.t);
  dirty.trades = true;
  schedule();
}
function tradesFor(k, n = 60) {
  const r = S.rows.get(k);
  if (!r) return [];
  return (r.x ? S.xtrades : S.trades).filter((t) => t.venue === r.venue && t.sym === r.sym).slice(0, n);
}
function closeXp() {
  const was = xp.stock && xp.row;
  $('#view-stocks').classList.remove('opened');
  if (was)
    setTimeout(() => {
      if (!xp.stock && was.isConnected) was.scrollIntoView({ block: 'nearest' });
    }, 280);
  xp.chart?.destroy();
  xp.el?.remove();
  (xp.row || rowEls.get(S.open))?.classList.remove('open', 'sel');
  Object.assign(xp, { el: null, k: null, chart: null, lastMid: null, row: null, stock: null, shown: null });
  S.open = null;
  sendFocus();
}
function openXp(k, { toggle = true, after = null, cols = colsNow().length, stock = null } = {}) {
  if (toggle && S.open === k) {
    closeXp();
    return;
  }
  const at = (after || rowEls.get(rid(k)))?.getBoundingClientRect().top;
  closeXp();
  const r = S.rows.get(k);
  if (!r) return;
  S.open = k;
  xp.k = k;
  const tr = document.createElement('tr');
  tr.className = 'xrow';
  const pool = !venueMeta(r.venue)?.covers?.book; // a pool has neither book nor trades to show: the chart takes the width
  tr.innerHTML = `<td colspan="${cols}"><div class="xp">
    <div class="xp-head">${logo(r)}<div class="xp-title"><b>${esc(r.base)}</b>${r.name && r.name !== r.base ? `<span class="sub">${esc(r.name)}</span>` : ''}<span class="xp-v">${vdot(r.venue)}${VN(r.venue)}</span></div>
      <span class="xp-px" id="xMid">--</span><span id="xCh"></span>
      <span class="grow"></span>
      <div class="seg small" id="xTf">${MAIN_TFS.map((t) => `<button data-tf="${t}" class="${t === xp.tf ? 'on' : ''}">${t}</button>`).join('')}</div>${layerTools()}
      <button class="pillbtn tb" id="xChart" data-tip="The large chart: order book, trades, up to four charts">${ic('expand')}<span>Full chart</span></button><button class="pillbtn tb" id="xCoin" data-tip="${esc(r.base)} on every DEX: books, costs, history">${ic('assets')}<span><span class="wd">${esc(r.base)} </span>page</span></button><button class="pillbtn tb" id="xAlert" data-alerts data-tip="Alert me about ${esc(r.base)}">${ic('bellplus')}<span>Alert</span></button>
      ${tradeBtn(r, VN(r.venue), `Trade<span class="on-v"> on ${VN(r.venue)}</span>`)}
      <button class="ticon" id="xClose" aria-label="Close" data-tip="Close (Esc)">${ic('x')}</button>
    </div>
    <div class="xp-body${pool ? ' solo' : ''}">
      <div class="card xp-chart" id="xChartHost"><div class="xp-legend" id="xLegend"></div></div>
      <div class="card flush"><div class="sect-h"><span class="lbl">Order book</span><span class="sub" id="xBookMeta"></span></div><canvas class="depth" id="xDepth"></canvas><div class="book" id="xBook"><div class="note">Waiting for the book…</div></div></div>
      <div class="card flush"><div class="sect-h"><span class="lbl">Trades</span><span class="sub" id="xTradeMeta"></span></div><div class="trades" id="xTrades"></div></div>
    </div>
    ${stock ? '<div class="xp-stock" id="xStock"></div>' : ''}
    <div class="card xp-cross" id="xCross"></div>
    <div class="xp-figs" id="xFigs"></div>
  </div></td>`;
  xp.el = tr;
  const row = after || rowEls.get(rid(k));
  row?.after(tr);
  row?.classList.add('open');
  xp.row = row;
  xp.stock = stock;
  $('#view-stocks').classList.toggle('opened', !!stock);
  fitXp();
  seeXp(at);
  xp.chart = tvChart($('#xChartHost'), { legend: $('#xLegend'), note: null, compact: true });
  chartMenu($('#xChartHost'), () => xp);
  xp.chart.load(r, xp.tf).then(() => {
    xp.chart?.tick(S.rows.get(k), true);
    liqFor(xp.chart, k, xp.tf);
    AL.sync();
  });
  $('#xTf').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    xp.tf = b.dataset.tf;
    localStorage.setItem('sl:xtf', xp.tf);
    $$('#xTf button').forEach((x) => x.classList.toggle('on', x === b));
    xp.chart.load(S.rows.get(k), xp.tf).then(() => liqFor(xp.chart, k, xp.tf));
  };
  $('#xChart').onclick = () => openChart(k);
  $('#xCoin').onclick = () => openCoin(r.base);
  $('#xAlert').onclick = (e) => AL.toggle(e.currentTarget);
  $('#xClose').onclick = () => closeXp();
  sendFocus();
  if (!S.books.has(k))
    fetch(`/api/book?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}`)
      .then((x) => x.json())
      .then((b) => {
        if (b?.bids) {
          S.putBook(k, { k, ...b });
          dirty.book = true;
          schedule();
        }
      })
      .catch(() => {});
  firstTrades(r);
  updateXp(true);
}
// as wide as what is visible of its table, however wide the table is and whatever sits beside it. data-w names the widths it is under, for the
// styles: CSS container queries around the chart made Chrome loop for ever in layout.
/** as little scrolling as brings its chart and its book in sight, its own row never above the top. `at`: where the row was, before another market closed above it */
function seeXp(at) {
  const body = xp.el?.querySelector('.xp-body'),
    row = xp.row,
    behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  if (!body || !row) return;
  if (innerWidth <= 760) return row.scrollIntoView({ block: 'start', behavior });
  let box = xp.el.closest('.tablecard');
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)))
    box = box.parentElement;
  const fold = xp.stock ? $('#view-stocks .sk-p').offsetHeight : 0,
    all = !box || box === document.documentElement || box === document.body,
    v = all ? { top: 0, height: innerHeight } : box.getBoundingClientRect(),
    sc = all ? document.scrollingElement : box,
    jump = at == null ? 0 : row.getBoundingClientRect().top - at;
  if (Math.abs(jump) > 1) sc.scrollTop += jump;
  const top = row.getBoundingClientRect().top - v.top - (all ? 8 : row.closest('table').tHead?.offsetHeight || 0),
    over = body.getBoundingClientRect().bottom - v.top - v.height - fold + 8;
  const by = top < 0 ? top : over > 0 ? Math.min(over, top) : 0;
  if (by) sc.scrollBy({ top: by, behavior });
}
function fitXp() {
  const w = Math.min(xp.el?.closest('.tablecard')?.clientWidth || 0, innerWidth),
    x = w && xp.el.querySelector('.xp');
  if (!x) return;
  x.style.width = `${w}px`;
  x.dataset.w = [1330, 1230, 1150, 940, 620].filter((n) => w <= n).join(' ');
  xp.lines = Math.max(5, Math.floor(($('#xBook').clientHeight - 22) / 32)) || 6; // as many lines a side as the book has room for, so both sides show
}
window.addEventListener('resize', fitXp);
function updateXp(force) {
  const r = S.rows.get(xp.k);
  if (!r || !xp.el?.isConnected) return;
  if (force || dirty.rows.has(r.k)) {
    const m = $('#xMid');
    if (xp.lastMid != null && r.mid !== xp.lastMid) {
      m.classList.remove('tick-up', 'tick-dn');
      void m.offsetWidth;
      m.classList.add(r.mid > xp.lastMid ? 'tick-up' : 'tick-dn');
    }
    xp.lastMid = r.mid;
    m.textContent = px(r.mid);
    $('#xCh').innerHTML = `<span class="${cls(r.ch24)}">${pct(r.ch24)}</span> <span class="sub">24h</span>`;
    xp.chart?.tick(r);
    renderFigs(r);
    renderCross(r);
    if (xp.stock) {
      const s = STK.rows.find((x) => x.base === xp.stock.base) || xp.stock;
      putIn(
        $('#xStock'),
        stockCards(s, {
          state: mstat(s.quote)[0],
          today: todayOf(s),
          day: shareDay([s.quote]),
          cap: capFmt,
          daysTo,
          fund: s.cat === 'Indices' || s.cat === 'ETFs',
        }),
      );
    }
  }
  if (dirty.book || force) renderBookInto($('#xBook'), S.books.get(r.k), xp.lines, $('#xBookMeta'), $('#xDepth'), r);
  if (dirty.trades || force) renderTradesInto($('#xTrades'), tradesFor(r.k, 3000), r, $('#xTradeMeta'));
}
// what the server knows of every asset (what is usual, who moves it, its large accounts), and all there is on the large accounts of one
const BIG = new Map(),
  COINS = { m: new Map(), at: 0, mute: false },
  LIQT = { d: null };
const loadLiqT = () =>
  fetch('/api/liqtotals')
    .then((x) => x.json())
    .then((d) => {
      LIQT.d = d;
    })
    .catch(() => {});
loadLiqT();
setInterval(loadLiqT, 60_000);
/** both sides of the large accounts of Hyperliquid for one asset, with the prices at which they are liquidated; asked again every minute it is looked at */
function bigOf(base, done) {
  const h = BIG.get(base);
  if (!h || Date.now() - h.at > 60_000) {
    BIG.set(base, { at: Date.now(), d: h?.d || null });
    fetch(`/api/whales?base=${encodeURIComponent(base)}`)
      .then((x) => x.json())
      .then((d) => {
        BIG.set(base, { at: Date.now(), d: d?.long ? d : null });
        done?.();
        dirty.pulse = true;
        schedule();
      })
      .catch(() => {});
  }
  return h?.d || null;
}
async function loadCoins() {
  const d = await fetch('/api/coins')
    .then((x) => x.json())
    .catch(() => null);
  if (d) {
    COINS.m = new Map(d.map((c) => [c.base, c]));
    COINS.at = Date.now();
    // who moves the price is read from four hours of our own record: a server just started has none, and an empty column says nothing
    const mute = d.filter((c) => c.read).length < d.length * 0.2;
    if (mute !== COINS.mute) {
      COINS.mute = mute;
      fitCols();
    }
    for (const b of COINS.m.keys()) dirty.as.add(b);
    schedule();
  }
}
loadCoins();
setInterval(loadCoins, 60_000);
// the figures under an opened market
function renderFigs(r) {
  const meta = venueMeta(r.venue),
    w = COINS.m.get(r.base)?.wh,
    host = $('#xFigs');
  const cards = marketCards(r, {
    tint: fhText,
    borrow: isBorrow(r),
    flow: !!meta?.covers?.flow,
    book: !!meta?.covers?.book,
    coin: COINS.m.get(r.base),
    mcap: S.refs?.coins?.[r.base]?.cg,
    long:
      r.venue === 'hyperliquid' && w
        ? [
            'Large accounts long',
            w.long / (w.long + w.short),
            `Of what the accounts with half a million dollars open or more hold of it on Hyperliquid: ${usd(w.long)} long, ${usd(w.short)} short`,
          ]
        : null,
  });
  if (host.children.length !== cards.length)
    host.innerHTML = cards.map((h) => `<div class="xf${h.includes('cs-card wide') ? ' wide' : ''}"></div>`).join('');
  cards.forEach((h, i) => putIn(host.children[i], h));
}
function renderCross(r) {
  // the venues picked on the page, largest first; the eight largest unless all of them are asked for
  const all = marketsOf(r.base).sort((a, b) => (b.oi || b.vol24 / 1e3 || 0) - (a.oi || a.vol24 / 1e3 || 0)),
    mine = isVenue(S.venue) ? all : all.filter((x) => inScope(x.venue, S.venue)),
    full = ALLV.has(r.base) || all.length <= 9,
    same = full ? all : mine.slice(0, 8);
  if (!same.some((x) => x.k === r.k)) same.push(r);
  const shown = same.filter((x) => venueMeta(x.venue)?.covers?.book).map((x) => x.k);
  if (shown.join() !== (xp.shown || []).join()) {
    xp.shown = shown;
    sendFocus();
  }
  // each price is set against the leading one at one moment (gapRaw), and the middle of those gaps is the zero here
  const ref = refOf(figOf(r.base, '')),
    gaps = new Map(same.map((x) => [x.k, gapRaw(x)])),
    known = [...gaps.values()].filter((g) => g != null).sort((x, y) => x - y),
    mid = known[known.length >> 1] ?? null;
  // a stock: against the share, through the leading perp, whose distance from it was measured at one moment
  const sh = xp.stock && STK.rows.find((x) => x.base === xp.stock.base),
    prem = sh ? premNow(sh, figOf(r.base, '')?.px) : null,
    share = prem != null,
    Q = BOOKS.costs(r.base, same);
  putIn(
    $('#xCross'),
    `<table class="xv"><thead><tr><th>${esc(r.base)} on each DEX</th><th>Price</th><th${share && pairOf(sh.quote) != null ? ` data-tip="At ${hm(sh.quote.t)} UTC, when ${theShare(r.base)} last traded"` : ''}>Versus ${share ? theShare(r.base) : 'median'}</th><th>Spread</th><th>Depth ±1%</th><th>Funding ${FUNIT_LABEL[FUNIT.u]}</th><th>Open interest</th><th>Volume 24h</th><th>Net buys 5m</th><th data-tip="All in, for the time held: what the spread costs at this size, the fees in and out, and funding at its rate of now. Set the side, the size and the time on the coin's page.">${Q.title}</th></tr></thead><tbody>${same
      .map((x) => {
        const g = gaps.get(x.k),
          d = g == null ? null : share ? (1 + prem) * (1 + g) - 1 : (1 + g) / (1 + mid) - 1,
          c = Q.m.get(x.k);
        return `<tr data-k="${esc(x.k)}" class="${x.k === r.k ? 'me' : ''}"><td>${vdot(x.venue)} ${VN(x.venue)}${arrow(x.venue, x, VN(x.venue))}</td><td>${px(priceBy(x, ref))}</td><td class="${Math.abs(d || 0) > 0.0005 && (share || Math.abs(gapRef(x) || 0) > 0.0005) ? 'far' : ''}">${gapText(d)}</td><td>${x.spread != null ? `${spr(x.spread)} bps` : '--'}</td><td>${x.depth != null ? usd(x.depth) : '--'}</td><td class="${isBorrow(x) ? 'borrow' : ''}">${rate(x.rate1h)}</td><td>${usd(x.oi)}</td><td>${usd(x.vol24)}</td><td class="${cls(x.f5?.net)}">${x.f5?.n ? usd(x.f5.net, { sign: true }) : '--'}</td><td class="${x.k === Q.best ? 'best' : c?.total < 0 ? 'up' : ''}"${x.k === Q.best ? ' data-tip="The cheapest right now"' : ''}>${BOOKS.costText(c)}</td></tr>`;
      })
      .join(
        '',
      )}</tbody></table>${full && all.length <= 9 ? '' : `<button type="button" class="allv" data-allv="${esc(r.base)}">${full ? 'Show the largest only' : `Show all ${all.length} markets`}</button>`}`,
  );
}
const ALLV = new Set(); // assets whose every venue is listed, not only the largest
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-allv]');
  if (!b) return;
  const k = b.dataset.allv;
  if (ALLV.has(k)) ALLV.delete(k);
  else ALLV.add(k);
  const r = S.rows.get(xp.k);
  if (r) renderCross(r);
});
S.bookCame = (base) => {
  const r = S.rows.get(xp.k);
  if (r?.base === base && xp.el?.isConnected) renderCross(r);
};
// step: prices are added up on multiples of it (none: each price as the venue sends it)
function renderBookInto(el, b, depth, metaEl, canvas, r, step) {
  if (!el) return;
  if (canvas) canvas.classList.toggle('empty', !b || !b.bids?.length);
  if (!b || !b.bids?.length) {
    el.innerHTML = `<div class="note">${r && !venueMeta(r.venue)?.covers?.book ? noBookSays(r.venue, VN(r.venue)) : 'Waiting for the book…'}</div>`;
    if (metaEl) metaEl.textContent = '';
    if (canvas) canvas2d(canvas);
    return;
  }
  if (b.rx && Date.now() - b.rx > 300_000) {
    el.innerHTML = `<div class="note">No new book from ${r ? VN(r.venue) : 'this DEX'} for ${dur(Date.now() - b.rx)}.</div>`;
    if (metaEl) metaEl.textContent = '';
    canvas?.classList.add('empty');
    return;
  }
  const asks = step ? grouped(b.asks, step, 'ask', depth) : b.asks.slice(0, depth),
    bids = step ? grouped(b.bids, step, 'bid', depth) : b.bids.slice(0, depth),
    dec = step ? decsOf(step) : (DEC.get(b.k) ?? decsOf(b.bids[0][0])),
    at = (p, d = dec) => (d > 12 ? px(p) : fixed(p, d));
  let c = 0;
  const cA = asks.map((l) => (c += l[2] ?? l[0] * l[1]));
  c = 0;
  const cB = bids.map((l) => (c += l[2] ?? l[0] * l[1]));
  const max = Math.max(cA[cA.length - 1] || 0, cB[cB.length - 1] || 0, 1);
  const lv = (l, cum, side) =>
    `<div class="lvl ${side}"><i style="width:${(cum / max) * 92}%"></i><span class="${side === 'ask' ? 'dn' : 'up'}">${at(l[0])}</span><span>${qty(l[1])}</span><span class="sub">${usd(cum)}</span></div>`;
  const [bb, ba] = b.top || [b.bids[0][0], b.asks[0][0]];
  el.innerHTML =
    asks
      .map((l, i) => lv(l, cA[i], 'ask'))
      .reverse()
      .join('') +
    `<div class="mid"><span>${at((bb + ba) / 2, Math.min(12, Math.max(decsOf(bb), decsOf(ba)) + 1))}</span><span class="sub">${spr((ba - bb) / ((ba + bb) / 2))} bps spread${metaEl === null && b.rx ? ` · ${ms(Math.max(0, Date.now() - b.rx))}` : ''}</span></div>` +
    bids.map((l, i) => lv(l, cB[i], 'bid')).join('');
  if (metaEl) metaEl.textContent = b.rx ? `${ms(Date.now() - b.rx)} ago` : '';
  if (canvas)
    drawDepth(
      canvas,
      step
        ? {
            bids: b.bids.filter((l) => l[0] >= bids[bids.length - 1][0] - 1e-12),
            asks: b.asks.filter((l) => l[0] <= asks[asks.length - 1][0] + 1e-12),
          }
        : { bids: b.bids.slice(0, 40), asks: b.asks.slice(0, 40) },
    );
}
const REACH = [1, 2, 5, 10, 20, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000].map((x) => x / 1e5);
/** what rests on each side of the middle, as far on one side as on the other: the book that reaches less far decides, so that the two totals compare */
function drawDepth(c, b) {
  if (!c.clientWidth) return;
  const { g, w, h } = canvas2d(c),
    { bids, asks } = b,
    mid = (bids[0][0] + asks[0][0]) / 2,
    far = [mid - bids.at(-1)[0], asks.at(-1)[0] - mid],
    reach = (Math.min(...far.filter((x) => x > (asks[0][0] - bids[0][0]) * 0.51)) || Math.max(...far)) / mid,
    // a round distance, so that two readings compare: the largest both sides reach, kept until they pass the next one clearly
    fit = REACH.findLast((x) => x <= reach * 1.000001) || reach,
    held = c._reach && c._reach <= reach && fit > c._reach && reach < fit * 1.15 ? c._reach : fit,
    span = (c._reach = held) * mid;
  const sum = (l, dir) => {
      let v = 0;
      const out = [];
      for (const [p, q] of l) if (Math.abs(p - mid) <= span * 1.000001) out.push([p, (v += p * q)]);
      if (out.length) out.push([mid + dir * span, v]); // flat to the edge
      return out;
    },
    pb = sum(bids, -1),
    pa = sum(asks, 1),
    cb = pb.at(-1)?.[1] || 0,
    ca = pa.at(-1)?.[1] || 0,
    max = Math.max(cb, ca, 1);
  const X = (p) => w / 2 + ((p - mid) / span) * (w / 2),
    Y = (v) => h - 1 - (v / max) * (h - 21); // the two totals are written above the curve
  const area = (pts, col, soft) => {
    if (!pts.length) return;
    const walk = () =>
      pts.forEach(([p, v], i) => {
        if (i) g.lineTo(X(p), Y(pts[i - 1][1]));
        g.lineTo(X(p), Y(v));
      });
    g.beginPath();
    g.moveTo(X(pts[0][0]), h);
    walk();
    g.lineTo(X(pts.at(-1)[0]), h);
    g.closePath();
    g.fillStyle = soft;
    g.fill();
    g.strokeStyle = col;
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(X(pts[0][0]), h);
    walk();
    g.stroke();
  };
  area(pb, cv('--up'), cv('--up-soft'));
  area(pa, cv('--dn'), cv('--dn-soft'));
  g.fillStyle = cv('--line2');
  g.fillRect(w / 2, 18, 1, h - 18);
  g.fillStyle = cv('--fg2');
  g.textAlign = 'left';
  g.fillText(usd(cb), 12, 12);
  g.textAlign = 'right';
  g.fillText(usd(ca), w - 12, 12);
  g.fillStyle = cv('--muted');
  g.textAlign = 'center';
  g.fillText(`within ${bpsPc((span / mid) * 1e4)}`, w / 2, 12);
}
// every venue's trades of one asset, newest first. On a busy asset only the larger ones: the floor that leaves about a hundred a minute
const FLOOR = { base: '', at: 0, v: 0 };
function tradesAll(base) {
  const is = (t) => t.base === base,
    l = [...S.xtrades.filter(is), ...S.trades.filter(is)].sort((a, b) => b.t - a.t),
    t = Date.now();
  if (FLOOR.base !== base || t - FLOOR.at > 5000) {
    const m = l.filter((x) => t - x.t < 60_000),
      secs = Math.min(60, Math.max(5, (t - (m[m.length - 1]?.t || t)) / 1000)),
      most = (100 * secs) / 60;
    Object.assign(FLOOR, {
      base,
      at: t,
      v: [0, 1e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5].find((f) => m.filter((x) => x.usd >= f).length <= most) ?? 5e5,
    });
  }
  return FLOOR.v ? l.filter((x) => x.usd >= FLOOR.v) : l;
}
/** a venue that shows nobody its trades. An exchange says them for the market on screen (big), a venue of Solana all the time (flow) */
const noTrades = (id) => {
  const c = venueMeta(id)?.covers;
  return !!c && !c.flow && !c.big;
};
function renderTradesInto(el, list, r, metaEl, venues = false) {
  if (!el) return;
  if (!list.length) {
    el.innerHTML = `<div class="note">${r && noTrades(r.venue) ? `${VN(r.venue)} has no public trade stream.` : 'Waiting for trades…'}</div>`;
    if (metaEl) metaEl.textContent = '';
    return;
  }
  const seen = list.slice(0, 40),
    big = Math.max(...seen.map((t) => t.usd)) * 0.5;
  el.innerHTML = seen
    .map(
      (t) =>
        `<div class="tr${venues ? ' v' : ''}${t.usd >= big && t.usd > 1000 ? ' big' : ''}${t.liq ? ' liq' : ''}"><span class="sub">${venues ? vdot(t.venue) : ''}${hms(t.t)}</span><span class="${t.side === 'buy' ? 'up' : 'dn'}">${pxOf(`${t.venue}:${t.sym}`, t.p)}</span><span>${usd(t.usd)}</span></div>`,
    )
    .join('');
  if (metaEl) {
    const n = list.filter((t) => Date.now() - t.t < 60000).length;
    metaEl.textContent =
      venues && FLOOR.v
        ? `over ${usd(FLOOR.v).replace(/\.0+(?=[KMB])/, '')} · ${n} a minute`
        : `${n.toLocaleString('en-US')} in the last minute`;
  }
}

// ------------------------------------------------------------------ trades
const tapeQueue = [];
function onTrades(list, old = false) {
  // old: trades from before the page was open, shown but not counted
  const chart = (t) => {
    if (old) return;
    xp.chart?.trade(t);
    if (S.view === 'coin') COIN.chart?.trade(t);
    for (const p of tv.panes) p.chart.trade(t);
  };
  // outside Solana come the trades of the markets open on the page, and every forced close: neither counts in the tape's own totals
  const more = list.filter((t) => t.x);
  if (more.length) {
    list = list.filter((t) => !t.x);
    const seen = more.filter((t) => !t.liq && !t.big);
    for (const t of more)
      if (t.big) toTape(t);
      else if (t.liq) {
        inTime(S.liqs, t);
        if (S.view === 'flow' && S.tapeF.side === 'liq' && !S.tapeF.hold) tapeQueue.push(t);
      } else chart(t);
    if (seen.length) {
      S.xtrades = seen.reverse().concat(S.xtrades);
      if (S.xtrades.length > 3000) S.xtrades.length = 3000;
    }
    AL.trades(more.filter((t) => !t.big));
    if (S.liqs.length > 400) S.liqs.length = 400;
    dirty.trades = true;
    schedule();
    if (!list.length) return;
  }
  for (const t of list) {
    const k = `${t.venue}:${t.sym}`;
    if (!(seenT.get(k) >= t.t)) seenT.set(k, t.t);
    if (t.liq) S.liqs.unshift(t);
    toTape(t, old);
    chart(t);
  }
  AL.trades(list);
  if (!old) {
    const st = window.__start,
      l = list.map((t) => [t.venue, t.usd]);
    if (st && !st.over) st.came(l);
  }
  S.trades = list.slice().reverse().concat(S.trades);
  if (S.trades.length > 4000) S.trades.length = 4000;
  if (S.liqs.length > 400) S.liqs.length = 400;
  dirty.trades = true;
  schedule();
}
/** a new trade takes its place by the clock: venues are not equally fast to say it */
function inTime(list, t) {
  let i = 0;
  while (i < 400 && i < list.length && list[i].t > t.t) i++;
  if (i) list.splice(i, 0, t);
  else list.unshift(t);
}
/** what the account of an order did with it, and what it holds now (server/who.mjs) */
const didSay = (t) => {
  const d = t.did;
  if (!d) return '';
  const it = `<i class="${d.side === 'long' ? 'up' : 'dn'}">${d.side}</i>`;
  return d.kind === 'opened'
    ? `opened a ${it}`
    : d.kind === 'closed'
      ? `closed its ${it}`
      : d.kind === 'turned'
        ? `turned ${it}, ${usd(d.usd)}`
        : `${d.kind === 'added' ? 'added to' : 'cut'} its ${it}, now ${usd(d.usd)}`;
};
/** the account of an order, where the DEX says it: a press opens it. Lighter numbers its accounts, and has no page for them */
const whoBtn = (t) =>
  isWallet(t.a)
    ? `<button type="button" class="tp-w" data-w="${esc(t.a)}">${esc(nameOf(t.a))}</button>`
    : t.a != null && t.did
      ? `<span class="tp-w">account ${esc(t.a)}</span>`
      : '';
const orderId = (t) => `${t.venue}|${t.sym}|${t.t}|${t.side}`;
/** the Tape's own list: every trade of the Solana venues and the large orders of the exchanges. Those of $10K or more are added up by asset and by venue */
function toTape(t, old = false) {
  inTime(S.tape, t);
  if (S.tape.length > 5000) S.tape.length = 4000;
  if (!S.tapeF.hold) {
    tapeQueue.push(t);
    if (tapeQueue.length > 4000) tapeQueue.splice(0, tapeQueue.length - 4000);
  }
  if (old || t.usd < 10_000 || t.t < S.big.from || S.big.seen?.has(orderId(t))) return;
  const B = S.big,
    id = `${t.venue}|${t.base}`;
  let x = B.by.get(id);
  if (!x) B.by.set(id, (x = { venue: t.venue, base: t.base, b: 0, s: 0, n: 0 }));
  x[t.side === 'buy' ? 'b' : 's'] += t.usd;
  x.n++;
  B.n++;
  if (B.top.length < 40 || t.usd > B.top.at(-1).usd) {
    B.top.push(t);
    B.top.sort((p, q) => q.usd - p.usd);
    if (B.top.length > 40) B.top.length = 40;
  }
}
const rowOf = (t) =>
  S.rows.get(`${t.venue}:${t.sym}`) || { logo: false, ...S.assets?.[t.base], base: t.base, venue: t.venue, sym: t.sym };
function tapePass(t) {
  const f = S.tapeF,
    q = f.q.trim().toUpperCase();
  return (
    (!f.side || (f.side === 'liq' ? t.liq : t.side === f.side)) &&
    inScope(t.venue, S.venue) &&
    t.usd >= f.min &&
    (!q || t.base.includes(q) || t.sym.toUpperCase().includes(q))
  );
}
// the eye should land on the orders that matter: large ones carry their side's tint, dust steps back
/** the length of the size bars, one scale from zero for every row: a round figure just over the largest one listed, so that it seldom changes */
const tapeScale = (rows) => {
  const m = Math.max(1, ...rows.map((t) => t.usd)),
    p = 10 ** Math.floor(Math.log10(m)),
    top = [1, 2, 5, 10].find((k) => k * p >= m) * p;
  $('#tapeBody').style.setProperty('--z', (64 / top).toPrecision(4));
};
const tapeRow = (t, fresh) =>
  `<tr class="${fresh ? 'fresh' : ''}${t.usd >= 100_000 || (t.liq && (S.tapeF.side !== 'liq' || t.usd >= 10_000)) ? ` big${t.usd >= 1e6 ? ' huge' : ''} ${t.side}` : t.usd < 10 ? ' dust' : ''}" data-k="${esc(t.venue + ':' + t.sym)}"><td class="sub"${t.lag != null ? ` data-tip="It reached Prism in ${ms(t.lag)}"` : ''}>${hms(t.t)}</td><td>${mk(rowOf(t))}</td><td class="side-${t.side}">${t.liq ? `${t.side === 'buy' ? 'Short' : 'Long'}<span class="lqd"> liquidated</span>` : t.side === 'buy' ? 'Buy' : 'Sell'}${t.n > 1 ? ` <span class="sub" data-tip="${t.liq ? `Closed in ${t.n} pieces at once` : `${t.n} trades at the same instant, added up`}">${t.n} fills</span>` : ''}</td><td class="r tp-z"><i style="--u:${Math.round(t.usd)}"></i>${usd(t.usd)}</td><td class="r">${px(t.p)}</td><td class="tp-who">${whoBtn(t)}${t.did ? `<span>${didSay(t)}</span>` : ''}</td><td class="r sub">${qty(t.q)}</td></tr>`;
// 120 rows are drawn and more as you scroll down; on a phone 40, so that what stands under the list can be reached. While you read further down the list stays still and new trades wait behind a button
const TAPE_ROWS = matchMedia('(max-width: 899px)').matches ? 40 : 120,
  TP = {
    lim: TAPE_ROWS,
    rows: [],
    sc: $('#tapeBody').closest('.tablecard'),
    all: () => (S.tapeF.side === 'liq' ? S.liqs : S.tape).filter(tapePass),
  };
function renderTape(full) {
  const body = $('#tapeBody'),
    pill = $('#tapeNew');
  if (full || !body.children.length || body.querySelector('.empty')) {
    const rows = (TP.rows = TP.all().slice(0, TP.lim));
    tapeScale(rows);
    tapeQueue.length = 0;
    pill.hidden = true;
    body.innerHTML = rows.length
      ? rows.map((t) => tapeRow(t, false)).join('')
      : `<tr class="empty"><td colspan="7">${S.tape.length ? (S.tapeF.q.trim() ? `Nothing matches “${esc(S.tapeF.q.trim())}” yet.` : S.venue && noTrades(S.venue) ? `${VN(S.venue)} has no public trade stream.` : 'No trades match these filters yet.') : 'Listening for the first trades…'}</td></tr>`;
  } else if (tapeQueue.length && TP.sc.scrollTop > 40) {
    const n = tapeQueue.filter(tapePass).length;
    if (n) {
      pill.hidden = false;
      pill.lastElementChild.textContent = `${n.toLocaleString('en-US')} new trade${n > 1 ? 's' : ''}`;
    }
  } else if (tapeQueue.length) {
    const add = tapeQueue
      .splice(0)
      .filter(tapePass)
      .slice(-TP.lim)
      .sort((x, y) => y.t - x.t);
    pill.hidden = true;
    // nearly all go on top in one piece; one that was told late goes under those that happened after it
    for (let i = 0; add.length && i < TP.lim; i++) {
      const next = TP.rows[i];
      let n = 0;
      while (n < add.length && (!next || add[n].t >= next.t)) n++;
      if (!n) continue;
      const some = add.splice(0, n),
        html = some.map((t) => tapeRow(t, true)).join(''),
        at = body.children[i];
      if (at) at.insertAdjacentHTML('beforebegin', html);
      else body.insertAdjacentHTML('beforeend', html);
      TP.rows.splice(i, 0, ...some);
      i += n;
    }
    if (TP.rows.length > TP.lim) TP.rows.length = TP.lim;
    while (body.children.length > TP.lim) body.lastElementChild.remove();
    tapeScale(TP.rows);
  }
  renderFlowSide();
}
// the liquidations of the last hour are there when the page opens, not only the ones that happen while it is open
async function loadLiqs() {
  const list = await fetch('/api/liqs?all=1')
    .then((x) => x.json())
    .catch(() => null);
  if (!Array.isArray(list)) return;
  list.forEach(tradeOne);
  const last = Math.max(0, ...list.map((t) => t.t)); // the server's list says it all up to its last one: what came to this page since goes on top
  S.liqs = [...S.liqs.filter((t) => t.t > last), ...list.filter((t) => t.t > Date.now() - 6 * 3600_000)]
    .sort((x, y) => y.t - x.t)
    .slice(0, 400);
  renderFlowSide(true);
  if (S.view === 'flow' && S.tapeF.side === 'liq') renderTape(true);
}
// the large orders of the last ten minutes, and their sums since the server listens to them (an hour at most): the Tape does not start empty.
// Asked each time it opens: nothing of them reaches the page while it shows something else
let ordersAt = 0;
async function loadOrders() {
  if (Date.now() - ordersAt < 3000) return;
  ordersAt = Date.now();
  const d = await fetch('/api/orders')
      .then((x) => x.json())
      .catch(() => null),
    list = d?.list;
  if (!list) return Object.assign(S.big, { ok: true, from: Date.now(), by: new Map(), n: 0 });
  list.forEach(tradeOne);
  d.top.forEach(tradeOne);
  Object.assign(S.big, {
    ok: true,
    from: d.since,
    top: d.top,
    n: d.sums.reduce((s, x) => s + x[4], 0),
    by: new Map(d.sums.map(([venue, base, b, s, n]) => [`${venue}|${base}`, { venue, base, b, s, n }])),
    seen: new Set(list.map(orderId)),
  });
  renderFlowSide(true);
  const have = new Set(S.tape.filter((t) => t.x).map(orderId)),
    old = list.filter((t) => !have.has(orderId(t)));
  if (!old.length) return;
  S.tape = [...S.tape, ...old].sort((x, y) => y.t - x.t).slice(0, 5000);
  if (S.view === 'flow') renderTape(true);
}
/** what the account of a large order did, known half a second after the order */
function whoIs(d) {
  const id = orderId(d),
    same = (t) => orderId(t) === id && (t.a == null || t.a === d.a),
    t = S.tape.slice(0, 600).find(same),
    b = S.big.top.find(same);
  for (const x of [t, b]) if (x) Object.assign(x, { a: d.a, did: d.did });
  const i = t ? TP.rows.indexOf(t) : -1,
    el = i >= 0 && $('#tapeBody').children[i];
  if (el) el.querySelector('.tp-who').innerHTML = `${whoBtn(t)}<span>${didSay(t)}</span>`;
  if (b) renderFlowSide();
}
let sideAt = 0;
const TPG = { b: null },
  tapePage = () =>
    (TPG.b ||= createTape({
      $,
      putIn,
      logo: (b) => {
        const r = anyOf(b);
        return r ? logo(r) : monogram(b);
      },
      icon: vdot,
      name: VN,
      inks: () => ({ up: cv('--up'), dn: cv('--dn') }),
      open: (k) => coinOf(k),
      asset: (b) => openCoin(b),
      wallet: (w) => openWallet(w),
      who: (t) => [whoBtn(t), didSay(t)],
    }));
/** the large orders since the server listens to them, an hour at most, over the DEXs picked (tape.js) */
function renderFlowSide(now) {
  if (S.view !== 'flow' || (!now && Date.now() - sideAt < 1000)) return;
  sideAt = Date.now();
  const B = S.big,
    here = (x) => inScope(x.venue, S.venue),
    liq = { l: 0, s: 0 };
  for (const [id, x] of Object.entries(S.vs || {}))
    if (inScope(id, S.venue)) {
      liq.l += x.liqL || 0;
      liq.s += x.liqS || 0;
    }
  tapePage().orders({
    ok: B.ok,
    from: B.from,
    by: [...B.by.values()].filter(here),
    top: B.top.filter(here),
    liqs: S.liqs.filter(here),
    liq,
  });
}

// ------------------------------------------------------------------ across venues, funding carry
// click a header to sort, again to reverse, a third time to go back to the page's own order (when it has one)
function sortHead(sel, st, key, draw, own, up = []) {
  $$(`${sel} th[data-s]`).forEach((th) => {
    th.tabIndex = 0;
    th.onclick = () => {
      const k = th.dataset.s,
        first = ['base', 'venue', 'next', ...up].includes(k) ? 1 : -1;
      if (st.key !== k) {
        st.key = k;
        st.dir = first;
      } else if (st.dir === first || !own) st.dir = -st.dir;
      else st.key = null;
      keepUI(key, { key: st.key, dir: st.dir });
      draw();
    };
  });
}
function sortMark(sel, st) {
  $$(`${sel} th[data-s]`).forEach((th) => {
    const on = th.dataset.s === st.key;
    th.classList.toggle('sorted', on);
    th.classList.toggle('asc', on && st.dir > 0);
    if (on) th.setAttribute('aria-sort', st.dir > 0 ? 'ascending' : 'descending');
    else th.removeAttribute('aria-sort');
  });
}
const sortBy = (list, st, get) => {
  const f = get[st.key];
  if (!f) return list;
  return list.sort((a, b) => {
    const x = f(a),
      y = f(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return st.dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
  });
};
const CSORT = { key: null, dir: -1, ...UI.csort, ...(UI.csort?.key === 'spread' && { key: 'year' }) },
  KSORT = { key: null, dir: -1, ...UI.ksort };
const median = (a) => {
  const s = a.filter(Number.isFinite).sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const TPL = document.createElement('tbody');
/** rows = one HTML string per row. Rows are matched by data-k or data-b, and only the cells that changed are replaced: logos are not loaded again, a selection stays */
function putRows(body, rows) {
  const have = body._rows || new Map(),
    next = new Map(),
    past = (e) => {
      while (e?.classList.contains('xrow')) e = e.nextElementSibling;
      return e;
    };
  if (!body._rows) body.replaceChildren();
  let at = past(body.firstElementChild),
    n = 0;
  for (const h of rows) {
    let id = /data-[kb]="([^"]*)"/.exec(h)?.[1] ?? /^<tr data-v="([^"]*)"/.exec(h)?.[1] ?? `#${n++}`;
    if (next.has(id)) id = `${id}#${n++}`;
    let x = have.get(id);
    have.delete(id);
    if (x && x.el.parentNode !== body) x = null;
    if (!x) {
      TPL.innerHTML = h;
      x = { h, el: TPL.firstElementChild };
    } else if (x.h !== h) {
      TPL.innerHTML = h;
      const nu = TPL.firstElementChild,
        p = [...x.el.children],
        q = [...nu.children];
      x.h = h;
      if (p.length === q.length) {
        for (let i = 0; i < p.length; i++) if (p[i].outerHTML !== q[i].outerHTML) p[i].replaceWith(q[i]);
        if (x.el.className !== nu.className) x.el.className = nu.className;
      } else {
        if (at === x.el) at = nu;
        x.el.replaceWith(nu);
        x.el = nu;
      }
    }
    next.set(id, x);
    if (x.el === at) at = past(at.nextElementSibling);
    else body.insertBefore(x.el, at);
  }
  for (const x of have.values()) x.el.remove();
  body._rows = next;
}
// ---------- Compare: the same position on every DEX (compare.js), then every asset (matrix.js) ----------
const CMPH = {
  esc,
  px,
  usd,
  pct,
  rate,
  gapText,
  borrow: isBorrow,
  fee: (r) => feeFor(r),
  name: VN,
  icon: vdot,
  star,
  heat: (v) => fhColor(v, 'transparent', 0.14, 0.4),
  ink: (v) => fhText(v),
  mark: (f) => mk(anyOf(f.base), { venue: false, name: false }),
  ref: (f) => (f._ref?.v === rowsV ? f._ref.r : (f._ref = { v: rowsV, r: refOf(f) }).r),
  gap: gapRef,
  raw: gapRaw,
  /** the usual distance of its DEX from the one that leads this asset; null when one of the two has too few assets to tell */
  level: (r) => {
    const L = refOf(figOf(r.base, '')),
      known = (x) => x.venue === 'hyperliquid' || LEVEL.m.has(levelKey(x)),
      g = (1 + levelOf(r)) / (1 + levelOf(L)) - 1;
    return r.k === L.k ? 0 : known(r) && known(L) ? g : null;
  },
  far: farOf,
  live: (r) => (venueMeta(r.venue)?.state ?? 'live') === 'live',
  leadName: (r) => VN(refOf(figOf(r.base, '')).venue),
  get per() {
    return { h: 'an hour', '8h': 'for 8 hours', yr: 'a year' }[FUNIT.u];
  },
};
const CMP = createCompare({
  $,
  putIn,
  putRows,
  UI,
  keepUI,
  H: CMPH,
  row: (k) => S.rows.get(k),
  scope: () => S.venue,
  single: () => (isVenue(S.venue) ? S.venue : ''),
  find: () => $('#assetSearch').value.trim(),
  logo: (b) => coinMark(b),
  icon: vdot,
  VN,
  ink: (n) => cv(n),
  price: (b) => figOf(b, '')?.px,
  priceOf: (r) => priceBy(r, refOf(figOf(r.base, ''))),
  levels: () =>
    [...LEVEL.m]
      .filter(([k]) => k.endsWith('|true') && inScope(k.split('|')[0], isVenue(S.venue) ? '' : S.venue))
      .map(([k, g]) => [k.split('|')[0], g])
      .sort((a, b) => a[1] - b[1]),
  coin: (b) => COINS.m.get(b),
  ready: settled,
  openCoin: (b, trade) => {
    if (trade) BOOKS.trade(trade);
    openCoin(b);
  },
  openChart: (k) => openChart(k),
  list: ({ kind }) => {
    const q = $('#assetSearch').value.trim(),
      one = isVenue(S.venue),
      out = [];
    for (const b of basesOf()) {
      const f = figOf(b, one ? '' : S.venue);
      if (!f || (kind && f.L.group !== kind) || (one && !f.rs.some((r) => r.venue === S.venue))) continue;
      if (q ? !fitsAsset(q, f.L) : f.n < 2 && !one) continue;
      out.push(f);
    }
    return out.sort((a, b) => FAV.has(b.base) - FAV.has(a.base) || b.oi - a.oi);
  },
});
// ------------------------------------------------------------------ funding units and the funding heatmap
function applyFunit() {
  $$('.funitSeg button').forEach((b) => b.classList.toggle('on', b.dataset.u === FUNIT.u));
  $$('.funit').forEach((e) => {
    e.textContent = FUNIT_LABEL[FUNIT.u];
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.funitSeg button, .fd-u');
  if (!b) return;
  FUNIT.u = b.dataset.u || { h: '8h', '8h': 'yr', yr: 'h' }[FUNIT.u]; // the unit of the Funding lists goes to the next one
  localStorage.setItem('sl:funit', FUNIT.u);
  applyFunit();
  dirty.order = dirty.pulse = true;
  schedule();
  if (S.view === 'carry') loadFlips();
});
applyFunit();
const FH = { h: +UI.fh || 72, d: null, at: 0 };
segSet('#fhSpan', 'h', FH.h);
// funding colour against what is normal: most venues charge a standard +0.00125%/h, so that is grey;
// orange = longs pay more than normal (deeper as it rises), blue = below normal or shorts pay
const F_HI = 0.00002,
  F_CAP = 0.00005; // normal: from 0 to +0.002%/h (about 17% a year)
const fhKind = (v) => (v == null ? null : v < -5e-7 ? 'short' : v > F_HI ? 'long' : 'normal');
function fhColor(v, normal = 'rgba(255,255,255,.08)', low = 0.32, more = 0.66) {
  const k = fhKind(v);
  if (!k) return 'transparent';
  if (k === 'normal') return normal;
  const t = Math.min(1, (k === 'short' ? -v : v - F_HI) / F_CAP),
    a = (low + Math.pow(t, 0.7) * more).toFixed(2);
  return k === 'long' ? `rgba(255,149,0,${a})` : `rgba(10,132,255,${a})`;
}
const fhText = (v) => ({ long: 'var(--pay-l)', short: 'var(--pay-s)', normal: 'var(--fg2)' })[fhKind(v)] || '';
const PAYERS = createPayers({
  $,
  putIn,
  logo: (b) => markOf(b),
  open: (b) => openCoin(b),
  picked: (b) => FDG.picked(b),
  usual: (b) => (b ? COINS.m.get(b)?.fr : STATE.d?.fund),
  more: (b) =>
    fetch(`/api/fundheat?h=${FH.h}&base=${encodeURIComponent(b)}`)
      .then((x) => x.json())
      .then((d) => d.rows[0])
      .catch(() => null),
  light: (b) => {
    for (const e of $$('#fdLists .lit')) e.classList.remove('lit');
    if (b) for (const e of $$(`#fdLists [data-b="${CSS.escape(b)}"]`)) e.classList.add('lit');
  },
});
async function loadFheat(force) {
  if (!force && FH.d && Date.now() - FH.at < 120_000) return;
  // the last span you picked wins
  const h = FH.h,
    d = await fetch(`/api/fundheat?h=${h}`)
      .then((x) => x.json())
      .catch(() => null);
  if (h !== FH.h || !d?.rows.length) return;
  FH.d = { ...d, h };
  FH.at = Date.now();
  PAYERS.past(FH.d);
}
setInterval(() => {
  if (S.view === 'carry' && !document.hidden) loadFheat();
}, 5000); // the hours again every two minutes
$('#fhSpan')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-h]');
  if (!b) return;
  FH.h = +b.dataset.h;
  keepUI('fh', FH.h);
  $$('#fhSpan button').forEach((x) => x.classList.toggle('on', x === b));
  loadFheat(true);
});
// ------------------------------------------------------------------ Signals: what stands out, every asset, RSI, who leads
const TABS = ['signals', 'table', 'rsi', 'lead'],
  tabNow = () => TABS.find((t) => t === localStorage.getItem('sl:scrTab')) || 'signals',
  SCR = {
    tab: tabNow(),
    d: null,
    rs: null,
    days: UI.rsd || 1,
    timer: null,
    sort: 'rank',
    dir: -1,
    f: localStorage.getItem('sl:scrf') || 'all',
  };
// one-click screens: each keeps the coins that match and sorts by the number that matters for it
const SCREENS = [
  ['all', 'All', null, null],
  ['longspay', 'Longs pay a lot', (c) => c.fund > 2.5e-5, 'fund'],
  ['shortspay', 'Shorts pay', (c) => c.fund < 0, 'fund'],
  ['wide', 'Moved more than usual', (c) => c.dayX > 1, 'dayX'],
  ['busy', 'Trades more than usual', (c) => c.volX > 1.3, 'volX'],
  ['oiup', 'Positions building', (c) => c.oiCh24 > 0.08, 'oiCh24'],
  ['oidown', 'Positions leaving', (c) => c.oiCh24 < -0.08, 'oiCh24'],
  ['buying', 'Takers buying', (c) => c.cvdOi > 0.02, 'cvdOi'],
  ['selling', 'Takers selling', (c) => c.cvdOi < -0.02, 'cvdOi'],
  ['ownway', 'Moving on its own', (c) => c.cBtc != null && Math.abs(c.cBtc) < 0.35 && Math.abs(c.ch24) > 0.02, 'ch24'],
  ['wild', 'Most volatile', (c) => c.rv24 != null, 'rv24'],
];
// the same price and 24 h change as on every other page: those of the market that leads the asset
function fixScreener(d) {
  for (const c of d?.rows || []) {
    const f = figOf(c.base, '');
    if (f?.px > 0) c.px = f.px;
    if (f?.ch24 != null) {
      if (c.ret24 != null && c.ch24 != null) c.ret24 += f.ch24 - c.ch24;
      c.ch24 = f.ch24;
    }
    c.dayX = c.u?.day && c.ch24 != null ? Math.abs(c.ch24) / c.u.day : null;
    c.volX = c.u?.volX ?? null;
    c.rank = (c.score || 0) * Math.min(1, Math.max(0.15, Math.log10((c.oi || 1) / 1e5) / 1.5));
  }
  return d;
}
function scrSort() {
  const s = SCREENS.find((x) => x[0] === SCR.f);
  SCR.sort = s?.[3] || 'rank';
  SCR.dir = ['shortspay', 'oidown', 'selling'].includes(SCR.f) ? 1 : -1;
}
scrSort();
function scrRows() {
  const d = SCR.d,
    scr = SCREENS.find((x) => x[0] === SCR.f) || SCREENS[0],
    sk = SCR.sort;
  if (!d) return [];
  return [...(scr[2] ? d.rows.filter(scr[2]) : d.rows)].sort((a, b) => {
    if (sk === 'base') return SCR.dir * a.base.localeCompare(b.base);
    const x = a[sk],
      y = b[sk];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return SCR.dir * (x - y);
  });
}
async function loadScreener() {
  clearTimeout(SCR.timer);
  [SCR.d, SCR.rs] = await Promise.all([
    fetch('/api/screener')
      .then((x) => x.json())
      .then(fixScreener)
      .catch(() => SCR.d),
    fetch(`/api/relstrength?days=${SCR.days}`)
      .then((x) => x.json())
      .catch(() => SCR.rs),
  ]);
  renderScreener();
  if (S.view === 'screener') SCR.timer = setTimeout(loadScreener, 60_000);
}
const coinMark = (b) => {
    const r = marketsOf(b)[0];
    return r ? logo(r) : monogram(b);
  },
  AFTER = new Map();
const SIG = createSignals({
  $,
  putIn,
  UI,
  keepUI,
  now: () => NOW,
  coin: (b) => COINS.m.get(b),
  pays: fundOf,
  price: (b) => figOf(b, '')?.px,
  ch1: (b) => figOf(b, '')?.ch1h,
  rows: (b) => marketsOf(b),
  gap: gapRef,
  unit: (b) => unitOf(b),
  big: (b, done) => bigOf(b, done),
  hist: (b) =>
    fetch(`/api/coinhist?base=${encodeURIComponent(b)}&want=oi`)
      .then((x) => x.json())
      .catch(() => null),
  VN,
  icon: vdot,
  face: (s) => NOW.face(s),
  logo: coinMark,
  day: (b, way) => {
    const l = sparkOf(b).s24;
    return l?.length > 1 ? sparkSVG(l, 96, 22, way) : '';
  },
  ink: (n) => cv(n),
  openCoin: (b) => openCoin(b),
  openChart: (k) => openChart(k),
  openWallet: (w) => openWallet(w),
  alert: (k, el) => AL.openFor(k, el),
  past: (b, kind, ch1) => {
    const id = `${b}|${kind}`,
      h = AFTER.get(id);
    if (h && Date.now() - h.at < (/burst|whales|big/.test(kind) ? 15_000 : 300_000)) return h.p;
    const p = fetch(`/api/past?base=${encodeURIComponent(b)}&kind=${kind}${ch1 == null ? '' : `&ch1=${ch1}`}`)
      .then((x) => x.json())
      .catch(() => null);
    AFTER.set(id, { at: Date.now(), p });
    return p;
  },
});
/** the top of the three other tabs: a sentence, what it is about, and up to five figures */
const sgBand = (h1, p, figs) => putIn($('#sgSum'), `<div class="sm-h"><h1>${h1}</h1><p>${p}</p></div>${figs.join('')}`),
  sgFig = (l, b, under) => INS.figure(l, b ? esc(b) : '--', under, '', '', b ? `data-b="${esc(b)}"` : '');
$('#sgSum').addEventListener('click', (e) => {
  const b = e.target.closest('[data-b]');
  if (b) openCoin(b.dataset.b);
});
function renderRsiMap() {
  const d = SCR.d;
  if (!d?.rows) return;
  const f = rsiMap($('#rsiMap'), d.rows, { mark: coinMark, esc });
  if (!f) return;
  const L = d.rows
      .filter((c) => c.rsi != null && c.group !== 'FX')
      .sort((a, b) => b.oi - a.oi)
      .slice(0, 40)
      .sort((a, b) => b.rsi - a.rsi),
    hi = L[0],
    lo = L.at(-1),
    was = (c) => (c?.rsi24 == null ? '' : `${Math.round(c.rsi24)} a day ago`),
    names = (l) =>
      l
        .slice(0, 3)
        .map((c) => c.base)
        .join(', ');
  sgBand(
    f.up.length && f.down.length
      ? `${f.up.length} of ${f.n} large assets are overbought, ${f.down.length} oversold.`
      : f.up.length
        ? `${f.up.length} of ${f.n} large assets ${f.up.length > 1 ? 'are' : 'is'} overbought, none oversold.`
        : f.down.length
          ? `${f.down.length} of ${f.n} large assets ${f.down.length > 1 ? 'are' : 'is'} oversold, none overbought.`
          : `None of the ${f.n} largest assets is overbought or oversold.`,
    'RSI sets the rises of the last fourteen hours against the falls. Each tail starts where the asset stood a day ago.',
    [
      INS.figure('Overbought', f.up.length, f.up.length ? esc(names(f.up)) : 'none over 70'),
      INS.figure('Oversold', f.down.length, f.down.length ? esc(names(f.down)) : 'none under 30'),
      INS.figure(
        'In the middle',
        f.now == null ? '--' : f.now.toFixed(0),
        f.was == null ? '' : `${f.was.toFixed(0)} a day ago`,
      ),
      sgFig('Highest', hi?.base, `<b class="nm">${Math.round(hi?.rsi || 0)}</b> ${was(hi)}`),
      sgFig('Lowest', lo?.base, `<b class="nm">${Math.round(lo?.rsi || 0)}</b> ${was(lo)}`),
    ],
  );
}
function renderRS() {
  const per = { 7: 3, 30: 12 }[SCR.days] || 1,
    f = SCR.rs?.length ? leaders($('#rsChart'), SCR.rs, { mark: coinMark, esc, pct, per }) : null;
  if (!f) return;
  const span = { 7: 'a week', 30: 'a month' }[SCR.days] || 'a day',
    by = (v) => `<i class="${cls(v, 1)}">${pct(v, 1)}</i> in ${span}`;
  sgBand(
    `${esc(f.first.c.base)} leads with ${pct(f.first.v, 1)}, ${esc(f.last.c.base)} is last with ${pct(f.last.v, 1)}.`,
    `The ${f.n} largest assets by open interest, each from 0% ${span} ago.`,
    [
      sgFig('First', f.first.c.base, by(f.first.v)),
      sgFig('Last', f.last.c.base, by(f.last.v)),
      INS.figure('Apart', pct(f.first.v - f.last.v, 1).replace('+', ''), 'from the first to the last'),
      f.btc == null ? INS.figure('Bitcoin', '--') : sgFig('Bitcoin', 'BTC', by(f.btc)),
      INS.figure(
        'Ahead of Bitcoin',
        f.ahead == null ? '--' : `${f.ahead}<small>of ${f.n - 1}</small>`,
        `of the largest, over ${span}`,
      ),
    ],
  );
}
for (const id of ['#rsiMap', '#rsChart'])
  $(id)?.addEventListener('click', (e) => {
    const g = e.target.closest('[data-b]');
    if (g) openCoin(g.dataset.b);
  });
let scrW = innerWidth,
  scrH = innerHeight;
window.addEventListener('resize', () => {
  if (S.view !== 'screener' || (innerWidth === scrW && Math.abs(innerHeight - scrH) < 60)) return;
  scrW = innerWidth;
  scrH = innerHeight;
  if (SCR.tab === 'rsi') renderRsiMap();
  if (SCR.tab === 'lead') renderRS();
});
function scrTab(t) {
  SCR.tab = t;
  localStorage.setItem('sl:scrTab', t);
  $('.sgp').dataset.tab = t;
  $$('#scrTab button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  $$('#view-screener .tab').forEach((x) => {
    x.hidden = x.dataset.tab !== t;
  });
  $$('#view-screener .sg-o').forEach((x) => {
    x.hidden = x.dataset.for !== t;
  });
  if (t === 'signals') {
    NOW.compute();
    SIG.paint();
  } else renderScreener();
}
$('#scrTab').addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]');
  if (b) scrTab(b.dataset.t);
});
$('#rsDays').addEventListener('click', (e) => {
  const b = e.target.closest('[data-d]');
  if (!b) return;
  SCR.days = +b.dataset.d;
  keepUI('rsd', SCR.days);
  daysOn();
  loadScreener();
});
const daysOn = () => $$('#rsDays button').forEach((x) => x.classList.toggle('on', +x.dataset.d === SCR.days));
daysOn();
/** how an asset goes with Bitcoin, from the correlation of their hours and by how much */
const withBtc = (c) =>
  c.base === 'BTC'
    ? '<span class="nil w">itself</span>'
    : c.cBtc == null
      ? '<span class="nil">--</span>'
      : `<span class="w" data-tip="${esc(`Correlation ${c.cBtc.toFixed(2)} over 24 hours${Math.abs(c.cBtc) >= 0.35 ? `\nIt moves ${Math.abs(c.bBtc).toFixed(1)}% when Bitcoin moves 1%` : ''}`)}">${c.cBtc >= 0.7 ? 'follows' : c.cBtc >= 0.35 ? 'partly' : c.cBtc > -0.35 ? 'on its own' : 'against'}</span>${Math.abs(c.cBtc) >= 0.35 && c.bBtc != null ? `<em>${Math.abs(c.bBtc).toFixed(1)}×</em>` : '<em></em>'}`;
function renderScreener() {
  if (S.view !== 'screener') return;
  if (SCR.tab === 'lead') renderRS();
  if (SCR.tab === 'rsi') renderRsiMap();
  const d = SCR.d;
  if (!d?.rows || SCR.tab !== 'table') return;
  const nil = '<span class="nil">--</span>',
    heat = (z, cl, txt) => {
      const a = z == null || !Number.isFinite(z) ? 0 : Math.min(0.3, Math.max(0, (Math.abs(z) - 1.4) * 0.12));
      return `<td class="r ${cl}${a > 0.03 ? ' hot' : ''}"${a > 0.03 ? ` style="--h:${(a * 100).toFixed(0)}%;--i:var(--${z > 0 ? 'up' : 'dn'})"` : ''}>${txt}</td>`;
    };
  // a column nearly empty says nothing: it shows once a fifth of the assets have their day of history
  const has = (k) => d.rows.filter((c) => c[k] != null).length > d.rows.length * 0.2,
    T = $('#scrTable');
  T.classList.toggle('no-cvd', !has('cvdOi'));
  T.classList.toggle('no-oi', !has('oiCh24'));
  const n = (f) => d.rows.filter(f).length,
    on = SCREENS.filter(([k, , f]) => k === 'all' || n(f));
  if (!on.some(([k]) => k === SCR.f)) {
    SCR.f = 'all';
    scrSort();
  }
  putIn(
    $('#scrScreens'),
    on
      .map(
        ([k, l, f]) =>
          `<button type="button" data-f="${k}" class="${k === SCR.f ? 'on' : ''}">${l}${f ? `<span class="n">${n(f)}</span>` : ''}</button>`,
      )
      .join(''),
  );
  $$('#scrTable th[data-s]').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.s === SCR.sort);
    th.classList.toggle('asc', SCR.dir > 0);
  });
  putRows(
    $('#scrBody'),
    scrRows()
      .slice(0, 140)
      .map((c) => {
        const r = marketsOf(c.base)[0],
          u = c.u;
        return `<tr class="mrow" data-b="${esc(c.base)}"><td>${r ? mk(r, { venue: false, name: false }) + kindTag(r) : esc(c.base)} <span class="sub w">${c.venues} DEX${c.venues > 1 ? 's' : ''}</span></td><td class="r">${px(c.px)}</td>${heat(c.z.ch24, '', `<span class="${cls(c.ch24)}">${pct(c.ch24)}</span>`)}<td class="r c-dx">${c.dayX == null ? nil : `<span class="tri f"><b>${INS.times(c.dayX)}</b>${INS.scaleX(c.dayX, { tip: `It usually ends a day ${pct(u.day).replace('+', '')} away, up or down` })}</span>`}</td>${heat(c.z.ret24, 'c-ret', pct(c.ret24))}<td class="r">${INS.fundCell(c.fund, c.fr, fhText(c.fund))}</td>${heat(c.z.basis, 'c-bas', c.basis == null ? nil : pct(c.basis))}<td class="r c-vx">${u?.volX == null ? nil : `<span class="tri f"><b>${INS.times(u.volX)}</b>${INS.scaleX(u.volX, { tip: INS.volTip(u) })}</span>`}</td><td class="r c-rv">${c.rv24 == null ? nil : `${(c.rv24 * 100).toFixed(0)}%`}</td>${heat(c.z.cvdOi, 'c-cvd', c.cvdOi == null ? nil : pct(c.cvdOi, 1))}${heat(c.z.oiCh24, 'c-oi', c.oiCh24 == null ? nil : pct(c.oiCh24, 1))}<td class="r c-btc">${withBtc(c)}</td><td class="r">${usd(c.oi)}</td></tr>`;
      })
      .concat(
        scrRows().length ? [] : ['<tr class="empty"><td colspan="13">Nothing fits this screen right now.</td></tr>'],
      ),
  );
  const big = d.rows.filter((c) => c.oi >= 1e6),
    top = (f) => big.filter((c) => f(c) != null).sort((a, b) => f(b) - f(a))[0],
    F = top((c) => Math.abs(c.fund)),
    M = top((c) => (c.ch24 == null ? null : Math.abs(c.ch24))),
    V = top((c) => (c.vol24 / (c.volX || 1) > 2e5 ? c.volX : null)),
    W = top((c) => c.rv24),
    O = top((c) => (c.basis == null ? null : Math.abs(c.basis))),
    far = n((c) => c.score >= 2.5),
    calm = n((c) => c.dayX != null && c.dayX <= 1),
    of = n((c) => c.dayX != null);
  sgBand(
    `${calm} of ${of} assets moved less than they usually do.`,
    `${far} stand far from the others on at least one figure; the first lines are those. A lit cell is far from the other assets, the scales are against the asset itself.`,
    [
      sgFig('Largest move', M?.base, M ? `<i class="${cls(M.ch24, 1)}">${pct(M.ch24, 1)}</i> in a day` : ''),
      sgFig(
        'Highest funding',
        F?.base,
        F ? `${F.fund > 0 ? 'longs' : 'shorts'} pay ${apr(Math.abs(F.fund)).replace('+', '')} a year` : '',
      ),
      sgFig('Busiest', V?.base, V ? `${INS.times(V.volX)} its usual day` : ''),
      sgFig('Most volatile', W?.base, W ? `${(W.rv24 * 100).toFixed(0)}% a year` : ''),
      sgFig(
        'Furthest from its index',
        O?.base,
        O ? `${pct(Math.abs(O.basis)).replace('+', '')} ${O.basis > 0 ? 'above' : 'below'}` : '',
      ),
    ],
  );
}
$('#scrScreens').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  SCR.f = b.dataset.f;
  localStorage.setItem('sl:scrf', SCR.f);
  scrSort();
  renderScreener();
  $('#scrTable').parentNode.scrollTop = 0;
});
$('#scrTable thead')?.addEventListener('click', (e) => {
  const th = e.target.closest('th[data-s]');
  if (!th) return;
  const k = th.dataset.s;
  SCR.dir = SCR.sort === k ? -SCR.dir : k === 'base' ? 1 : -1;
  SCR.sort = k;
  renderScreener();
});
$('#scrBody')?.addEventListener('click', (e) => {
  const el = e.target.closest('[data-b]');
  if (el) openCoin(el.dataset.b);
});
// ------------------------------------------------------------------ column sets for the market table, remembered
// what a column needs in px (words, figures, margins) above 1560, 1400, 1200 and 1000 px, and under: the letters and the small curves shrink with the page
const NEED = {
  base: [240, 215, 207, 200, 200],
  market: [268, 244, 236, 224, 224],
  mid: [90, 90, 78, 74, 74],
  ch5: [65, 65, 54, 46, 46],
  ch1h: [66, 66, 58, 54, 54],
  ch24: [135, 121, 62, 58, 58],
  spread: [60, 60, 50, 50, 50],
  depth: [122, 114, 102, 93, 93],
  basis: [58, 58, 46, 39, 39],
  rate1h: [150, 150, 122, 116, 106],
  range: [186, 186, 172, 158, 158],
  oi: [124, 121, 108, 99, 99],
  where: [108, 108, 107, 106, 106],
  vol24: [198, 198, 172, 160, 112],
  net: [152, 136, 131, 129, 117],
  big: [158, 158, 130, 124, 112],
  read: [142, 142, 124, 116, 116],
};
// a line for each market of each DEX keeps its plain figures
const NEEDM = { ch1h: [134, 120, 62, 58, 58], rate1h: [80, 80, 68, 59, 59], vol24: [87, 87, 77, 77, 77] };
// each set: the columns it leaves out, then the first to go when the page is too narrow for the others
const COLSETS = {
    all: [
      ['ch5', 'range', 'net'],
      ['where', 'basis', 'spread', 'ch1h', 'depth', 'big', 'read'],
    ],
    trade: [
      ['spread', 'depth', 'basis', 'range', 'where', 'big', 'read'],
      ['rate1h', 'ch5', 'ch1h'],
    ],
    liq: [
      ['ch5', 'ch1h', 'net', 'big', 'read'],
      ['ch24', 'basis', 'where', 'spread', 'range'],
    ],
  },
  COLSETM = { all: [[], ['basis', 'spread', 'ch5', 'depth', 'ch1h']] };
let colSet = 'all',
  colW = 0;
/** the columns shown always share the whole width: each has what it needs, the rest is given by weight */
function fitCols() {
  const t = $('#mktTable'),
    W = $('#mktWrap').clientWidth,
    C = colsNow();
  if (!W || !t.querySelector('col')) return;
  colW = W;
  if (innerWidth <= 760) {
    t.dataset.off = '';
    return;
  } // a phone has its own four columns
  const i = [1560, 1400, 1200, 1000].filter((x) => innerWidth <= x).length,
    A = folded(),
    need = (id) => ((!A && NEEDM[id]) || NEED[id === 'base' && !A ? 'market' : id])[i] + 6,
    [out, first] = (!A && COLSETM[colSet]) || COLSETS[colSet],
    off = new Set(COINS.mute ? [...out, 'read'] : out),
    sum = () => C.reduce((a, [id]) => a + (off.has(id) ? 0 : need(id)), 0);
  for (const id of first) {
    if (sum() <= W) break;
    off.add(id);
  }
  const on = C.filter(([id]) => !off.has(id)),
    rest = Math.max(0, W - sum()),
    all = on.reduce((a, c) => a + c[3], 0);
  t.dataset.off = [...off].join(' ');
  for (const [id, , , w] of on)
    t.querySelector(`col.c-${id}`).style.width = `${((100 * (need(id) + (rest * w) / all)) / W).toFixed(3)}%`;
}
new ResizeObserver(() => {
  if ($('#mktWrap').clientWidth !== colW) fitCols();
}).observe($('#mktWrap'));
function applyColSet(cs) {
  cs = cs || localStorage.getItem('sl:cols');
  if (!COLSETS[cs]) cs = 'all';
  const A = folded();
  colSet = cs;
  fitCols();
  $('#colSeg').innerHTML = [
    ['all', A ? 'What is going on' : 'Every column'],
    ['trade', 'Trading: price moves and taker flow'],
    ['liq', A ? 'Funding: where it is lowest and highest' : 'Liquidity: spread, depth, basis'],
  ]
    .map(([id, l]) => `<button type="button" data-cs="${id}" class="${id === cs ? 'on' : ''}">${l}</button>`)
    .join('');
  $$('#bySeg button').forEach((b) => b.classList.toggle('on', b.dataset.by === S.by));
  $('#byWrap').hidden = isVenue(S.venue);
  $('#winL').hidden = $('#winSeg').hidden = A ? cs !== 'trade' : cs === 'liq';
}
$('#colSeg')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cs]');
  if (!b) return;
  localStorage.setItem('sl:cols', b.dataset.cs);
  applyColSet(b.dataset.cs);
  const th = $(`#mktTable th.c-${S.sort.key}`);
  if (th && !th.offsetWidth) {
    S.sort = { key: 'oi', dir: -1 };
    savePrefs();
    dirty.order = true;
    schedule();
  } /* never sorted by a hidden column */
});
const CH = { d: null, at: 0 };
async function loadFlips() {
  const d = await fetch('/api/fundflips')
    .then((x) => x.json())
    .catch(() => null);
  if (Array.isArray(d)) CH.flips = d;
  if (S.view === 'carry') FDG.paint();
}
const FDG = createFunding({
  $,
  UI,
  keepUI,
  putIn,
  openCoin,
  coins: () =>
    [...COINS.m.values()].map((c) => {
      const now = fundOf(c.base);
      return now == null ? c : { ...c, fund: now };
    }),
  state: () => STATE.d?.fund,
  flips: () => CH.flips || [],
  pairs: topPairs,
  mark: (b) => markOf(b),
  finder: assetFinder,
  rates: (b) =>
    marketsOf(b)
      .filter((r) => r.rate1h != null && talks(r) && !isBorrow(r) && r.oi >= 1e5)
      .sort((x, y) => y.rate1h - x.rate1h),
  venue: (v) => `<span>${vdot(v)}${VN(v)}</span>`,
  per: () => FUNIT_LABEL[FUNIT.u],
  payers: PAYERS,
  moded: (v) => {
    if (v === 'pairs') renderCarry();
    else loadFheat();
  },
});
// one trade's fee as a fraction: what the venue publishes, or your own rate everywhere once you type one (a comma works;
// anything that is not 0 to 5 is marked and the last good one stays in use; empty goes back to the published ones)
let FEE = Number.isFinite(UI.myFee) ? UI.myFee : null;
const ownFee = () => (FEE == null ? null : FEE / 100),
  feeOf = (venue, group, said) => ownFee() ?? said ?? takerFee(venue, group) ?? 0.0005,
  feeFor = (r) => feeOf(r.venue, r.group, r.fee);
if ($('#carryFee')) $('#carryFee').value = FEE ?? '';
function setFee(text) {
  const t = String(text).trim().replace(',', '.').replace(/%$/, ''),
    v = t === '' ? null : Number(t),
    ok = v === null || (v >= 0 && v <= 5);
  if (ok) {
    FEE = v;
    keepUI('myFee', v);
  }
  return ok;
}
$('#carryFee')?.addEventListener('input', (e) => {
  const ok = setFee(e.target.value);
  e.target.classList.toggle('bad', !ok);
  e.target.setAttribute('aria-invalid', String(!ok));
  if (ok) renderCarry();
});
$('#carryFee')?.addEventListener('blur', (e) => {
  e.target.value = FEE ?? '';
  e.target.classList.remove('bad');
  e.target.removeAttribute('aria-invalid');
});
// what each market of the pairs on screen paid over the last seven days, hour by hour: asked for once, then again every twenty minutes
const PAST7 = { m: new Map(), on: false };
async function loadPairPast(keys) {
  const t = Date.now(),
    old = (x) => !x || t - x.at > (x.l ? 1_200_000 : x.l === null ? 300_000 : 4000),
    due = [...new Set(keys)].filter((k) => old(PAST7.m.get(k))).slice(0, 40);
  if (PAST7.on || !due.length) return;
  PAST7.on = true;
  const d = await fetch(`/api/fundhist?k=${due.map(encodeURIComponent).join(',')}`)
    .then((x) => x.json())
    .catch(() => null);
  PAST7.on = false;
  for (const k of due) PAST7.m.set(k, { at: Date.now(), l: d?.markets?.[k], from: d?.hours?.[0] }); // undefined: still being read, asked again in a few seconds
  if (S.view === 'carry') {
    if (FDG.mode_ === 'pairs') renderCarry();
    FDG.paint();
  }
}
// a pair's last 7 days: share of hours it paid, and what it earned (short minus long, hour by hour)
function carryRecord(L, Sh) {
  const a = PAST7.m.get(L.k),
    b = PAST7.m.get(Sh.k);
  if (a?.l === null || b?.l === null) return null;
  if (!a?.l || !b?.l) return undefined;
  const off = (a.from - b.from) / 3600;
  let n = 0,
    pos = 0,
    sum = 0;
  for (let i = 0; i < a.l.length; i++) {
    const x = a.l[i],
      y = b.l[i + off];
    if (x == null || y == null) continue;
    const d = y - x;
    n++;
    sum += d;
    if (d > 0) pos++;
  }
  return n >= 24 ? { held: pos / n, earned: sum * (168 / n), hours: n } : null;
}
const CARRY = {
  get n() {
    return innerWidth < 761 ? 14 : 60;
  },
  all: !!UI.carryAll,
};
$('#carryMore').onclick = () => {
  CARRY.all = !CARRY.all;
  keepUI('carryAll', CARRY.all);
  renderCarry();
  if (!CARRY.all) $('#view-carry .page').scrollTop = 0;
};
const hoursText = (h) => (h < 1 ? 'under an hour' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);
/** the two prices of a pair: half a percent apart or more, it weighs as much as the funding */
const gapCell = (g) => {
  if (g == null) return '<td class="r"><span class="nil">--</span></td>';
  const far = Math.abs(g) >= 0.005;
  return `<td class="r${far ? ` ${cls(g)}` : ''}"${far ? ` data-tip="The short is sold ${pct(Math.abs(g), 1).replace('+', '')} ${g > 0 ? 'above' : 'below'} what the long costs: ${g > 0 ? 'earned' : 'lost'} if the two prices meet again${Math.abs(g) >= 0.04 ? '. This far apart, deposits are usually closed on one of them' : ''}"` : ''}>${gapText(g)}</td>`;
};
const feeTip = (c) => {
  const f = (r) => `${VN(r.venue)} takes ${+(feeFor(r) * 100).toFixed(4)}% of each trade`;
  return `${f(c.L)}, ${f(c.Sh)}. In and out on both, the spread of right now pays them back in ${hoursText(c.back)}`;
};
/** the same asset on two DEXs: long where funding is lowest, short where it is highest, the widest gap first. min: open on both sides · mine: one DEX that must be in it · scope: the DEXs looked at */
function pairsOf(min, mine, scope) {
  const out = [];
  for (const base of basesOf()) {
    // one venue picked: the pairs with one side there. A market too small for the filter never hides a larger one of the same asset
    const rs = marketsOf(base).filter(
        (r) => r.rate1h != null && r.mid > 0 && talks(r) && (!min || r.oi >= min) && (mine || inScope(r.venue, scope)),
      ),
      shorts = rs.filter((r) => !isBorrow(r));
    if (rs.length < 2 || !shorts.length) continue;
    const L = rs.reduce((x, r) => (r.rate1h < x.rate1h ? r : x)),
      Sh = shorts.reduce((x, r) => (r.rate1h > x.rate1h ? r : x));
    let pair = [L, Sh];
    if (mine && L.venue !== mine && Sh.venue !== mine) {
      const here = rs.filter((r) => r.venue === mine),
        l = [...here.map((r) => [r, Sh]), ...here.filter((r) => !isBorrow(r)).map((r) => [L, r])].filter(
          ([x, y]) => x.venue !== y.venue,
        );
      if (!l.length) continue;
      pair = l.reduce((x, y) => (y[1].rate1h - y[0].rate1h > x[1].rate1h - x[0].rate1h ? y : x));
    }
    const [l, h] = pair;
    if (l.venue === h.venue || !(h.rate1h > l.rate1h)) continue;
    out.push({
      base,
      L: l,
      Sh: h,
      spread: h.rate1h - l.rate1h,
      gap: gapOf(h, l),
      thinOi: Math.min(l.oi ?? Infinity, h.oi ?? Infinity),
    });
  }
  // in and out on both venues: four trades, each at its venue's own fee; back = hours of today's spread that pay for them
  for (const c of out) {
    if (!Number.isFinite(c.thinOi)) c.thinOi = null;
    c.fees = 2 * (feeFor(c.L) + feeFor(c.Sh));
    c.back = c.fees / c.spread;
    c.h = carryRecord(c.L, c.Sh);
    c.net = c.h ? c.h.earned - c.fees : null;
  }
  return out.sort((a, b) => b.spread - a.spread);
}
/** the few beside the picture, with what they paid over the last week */
function topPairs() {
  if (Date.now() - topPairs.at < 900 && topPairs.l?.length) return topPairs.l;
  topPairs.at = Date.now();
  const l = pairsOf(1e6, null, '');
  loadPairPast(l.slice(0, 9).flatMap((c) => [c.L.k, c.Sh.k]));
  return (topPairs.l = l);
}
function renderCarry() {
  const min = +$('#carryMin .on').dataset.min,
    mine = isVenue(S.venue) ? S.venue : null,
    out = pairsOf(min, mine, S.venue);
  sortMark('#carryTable', CSORT);
  sortBy(out, CSORT, {
    base: (c) => c.base,
    long: (c) => c.L.rate1h,
    short: (c) => c.Sh.rate1h,
    year: (c) => c.spread,
    held: (c) => c.h?.held,
    earned: (c) => c.h?.earned,
    fees: (c) => c.fees,
    net: (c) => c.net,
    gap: (c) => c.gap,
    oi: (c) => c.thinOi,
  });
  const lim = CARRY.all || out.length <= CARRY.n + 3 ? out.length : CARRY.n;
  loadPairPast(out.slice(0, lim).flatMap((c) => [c.L.k, c.Sh.k]));
  {
    const m = $('#carryMore');
    m.hidden = out.length <= CARRY.n + 3;
    m.querySelector('span').textContent = CARRY.all ? 'Show fewer' : `Show all ${out.length} pairs`;
  }
  const soon = '<span class="nil w">reading…</span>',
    dash = '<td class="r"><span class="nil">--</span></td>';
  /** why a pair has no week behind it: one of its DEXs keeps no past rates, or its markets opened less than a day ago */
  const none = (c) => {
    const r = [c.L, c.Sh].find((x) => PAST7.m.get(x.k)?.l === null);
    return `<span class="nil w" data-tip="${r ? `${VN(r.venue)} gives its funding of right now, not of the days before` : 'Fewer than 24 hours with both rates'}">${r ? 'no past rates' : 'too new'}</span>`;
  };
  const pairs = out.slice(0, lim).map((c) => {
    const h = c.h,
      net = c.net;
    return `<tr class="mrow" data-k="${esc(c.Sh.k)}"><td>${mk(c.Sh, { venue: false })}</td>
    <td>${vdot(c.L.venue)} ${VN(c.L.venue)}${arrow(c.L.venue, c.L, VN(c.L.venue))}</td><td class="r"${isBorrow(c.L) ? ` data-tip="${VN(c.L.venue)}: the fee a long pays to borrow, per hour"` : ''}>${isBorrow(c.L) ? `<span class="borrow">${rate(c.L.rate1h)}</span><span class="sub"> borrow</span>` : rate(c.L.rate1h)}</td>
    <td>${vdot(c.Sh.venue)} ${VN(c.Sh.venue)}${arrow(c.Sh.venue, c.Sh, VN(c.Sh.venue))}</td><td class="r">${rate(c.Sh.rate1h)}</td>
    <td class="r up" style="font-weight:600">${apr(c.spread)}</td>${h ? `<td class="r ${h.held >= 0.7 ? 'up' : h.held < 0.4 ? 'dn' : ''}" data-tip="${h.hours} hours with both rates">${(h.held * 100).toFixed(0)}%</td><td class="r ${cls(h.earned)}">${pct(h.earned, 2)}</td>` : `<td class="r">${h === undefined ? soon : none(c)}</td>${dash}`}
    <td class="r" data-tip="${feeTip(c)}">${(c.fees * 100).toFixed(2)}%</td>${h ? `<td class="r ${cls(net)}" style="font-weight:600">${pct(net, 2)}</td>` : dash}
    ${gapCell(c.gap)}<td class="r">${usd(c.thinOi)}</td></tr>`;
  });
  putRows(
    $('#carryBody'),
    pairs.length
      ? pairs
      : [
          `<tr class="empty"><td colspan="12">${!settled() ? 'Loading funding on every DEX…' : mine && venueMeta(mine)?.rateKind === 'borrow' ? `${VN(mine)} charges a borrowing fee, not funding: there is no pair to show.` : mine && ![...S.rows.values()].some((r) => r.venue === mine && r.rate1h != null) ? `${VN(mine)} does not publish its funding: there is no pair to show.` : `No asset has two markets${min ? ` with over ${usd(min).replace(/\.0+(?=[KMB])/, '')} of open interest` : ''}${mine ? `, one of them on ${VN(mine)},` : S.venue ? ' among these DEXs' : ''} right now.`}</td></tr>`,
        ],
  );
}

// ------------------------------------------------------------------ map: every market as a tile
const mapPrefs = { size: 'oi', color: 'ch24', group: 'cat', scale: 'lin', grp: 'all', ...UI.map };
if (mapPrefs.scale === 'bal') mapPrefs.scale = 'lin'; // kept from before areas were in proportion
for (const [id, k] of [
  ['#mapSize', 'size'],
  ['#mapColor', 'color'],
  ['#mapGroup', 'group'],
  ['#mapScale', 'scale'],
  ['#mapGrp', 'grp'],
])
  segSet(id, 'v', mapPrefs[k]);
// one tile per asset over the venues picked: the figures every other page shows for it
function mapAssets(val) {
  const out = [];
  for (const b of basesOf()) {
    const f = figOf(b);
    if (!f) continue;
    const rs = f.rs.filter((r) => val(r) > 0).sort((x, y) => val(y) - val(x)),
      v = rs.reduce((n, r) => n + val(r), 0);
    if (!(v > 0)) continue;
    const flow = rs.filter((r) => r.f5);
    out.push({
      ...f.L,
      base: b,
      venues: rs,
      v,
      mid: f.px,
      ch5: f.ch5,
      ch1h: f.ch1h,
      ch24: f.ch24,
      usual: f.ch24 != null && usualDay(b) ? f.ch24 / usualDay(b) : null,
      rate1h: f.rate1h,
      f5: flow.length ? { net: flow.reduce((n, r) => n + (r.f5.net || 0), 0) } : null,
    });
  }
  return out;
}
const mapVal = (r) => (mapPrefs.size === 'oi' ? (r.oi ?? (r.vol24 || 0) / 20) : r.vol24) || 0;
/** what the map shows, in its boxes, largest first; most: only the largest ones, for an image */
function mapGroups(most, by = mapPrefs.group) {
  const val = mapVal;
  // by category: one tile per coin; by venue: each venue's own markets (a coin appears once per venue box)
  const items =
    by === 'venue'
      ? oiRows()
          .filter(
            (r) => val(r) > 0 && inScope(r.venue, S.venue) && (mapPrefs.grp === 'all' || r.group === mapPrefs.grp),
          )
          .sort((a, b) => val(b) - val(a))
          .slice(0, 420)
          .map((r) => ({
            ...r,
            v: val(r),
            venues: [r],
            usual: r.ch24 != null && usualDay(r.base) ? r.ch24 / usualDay(r.base) : null,
          }))
      : mapAssets(val);
  // softened: tile area by the square root of the value, so the largest stay largest and more of the small ones can be read
  let shown = items.filter((it) => mapPrefs.grp === 'all' || (it.group || it.venues?.[0]?.group) === mapPrefs.grp);
  if (most) shown = shown.sort((a, b) => b.v - a.v).slice(0, most);
  for (const it of shown) it.a = mapPrefs.scale === 'soft' ? Math.sqrt(it.v) : it.v;
  const gk = (r) => (by === 'venue' ? VN(r.venue) : r.cat);
  const groups = new Map();
  for (const it of shown) {
    const g = gk(it);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
  const gl = [...groups.entries()]
    .map(([g, rs]) => ({
      g,
      rs: rs.sort((a, b) => b.v - a.v),
      real: rs.reduce((a, r) => a + r.v, 0),
      v: rs.reduce((a, r) => a + r.a, 0),
      exact: mapPrefs.scale !== 'soft',
    }))
    .sort((a, b) => b.v - a.v);
  return { shown, gl, tot: gl.reduce((a, g) => a + g.real, 0), all: items.reduce((a, r) => a + r.v, 0) };
}
const usualDay = (b) => COINS.m.get(b)?.u?.day || null,
  MPG = { draw: null };
/** the light, the tiles and the sentence are map.js; a click on a box opens Markets on that kind of asset */
function renderMap() {
  if ($('#view-map').hidden) return;
  MPG.draw ||= createMap({
    $,
    putIn,
    logo,
    name: VN,
    // funding has its own two colours, on every page: orange where longs pay, blue where shorts do
    inks: (k) => (k === 'rate1h' ? { up: cv('--pay-s'), dn: cv('--pay-l') } : { up: cv('--up'), dn: cv('--dn') }),
    usual: usualDay,
    open: (k) => coinOf(k),
    asset: (b) => openCoin(b),
    more: (g) => {
      const v = S.venues.find((x) => VN(x.id) === g),
        group = Object.entries(S.groups || {}).find(([, l]) => l.includes(g))?.[0];
      if (v) setScope(v.id);
      else if (group) {
        S.group = group;
        S.cat = g;
        savePrefs();
        buildCats();
      }
      setView('markets');
      dirty.order = true;
      schedule();
    },
  });
  const m = mapGroups();
  MPG.draw({ ...m, scope: S.venue }, mapPrefs, mapPrefs.group === 'venue' ? mapGroups(0, 'cat') : m); // the sentence is about kinds of assets, however the tiles are set out
}
for (const [id, k] of [
  ['#mapSize', 'size'],
  ['#mapColor', 'color'],
  ['#mapGroup', 'group'],
  ['#mapScale', 'scale'],
  ['#mapGrp', 'grp'],
])
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$(`${id} button`).forEach((x) => x.classList.toggle('on', x === b));
    mapPrefs[k] = b.dataset.v;
    keepUI('map', mapPrefs);
    renderMap();
  });

// alerts live in alerts.js; the market they start from is the one you are looking at
const AL = createAlerts({
  S,
  matches,
  esc,
  logo,
  vdot,
  VN,
  openChart: (k) => openChart(k),
  openWallet: (w) => openWallet(w),
  whales: () => S.onWhales?.(),
  context: () =>
    (S.view === 'chart'
      ? S.rows.get(tv.panes[tv.active]?.k || S.chartSel)
      : S.view === 'coin'
        ? S.rows.get(COIN.src?.k) || coinRows(COIN.base)[0]
        : null) ||
    S.rows.get(S.open) ||
    topRows().find((r) => r.base === 'SOL') ||
    topRows()[0],
  charts: () =>
    typeof tv === 'undefined'
      ? []
      : [...tv.panes.map((p) => [p.chart, p.k]), [xp.chart, xp.k], [COIN.chart, COIN.src?.k]],
});
for (const b of $$('[data-alerts]')) b.onclick = () => AL.toggle(b);
// "Right now": sentences on Perps and the Screener, read from the stream and the server's summaries
S.venueIcon = (v) => `/venues/${VENUE_ICON[v]}`;
const NOW = createNow({
  S,
  esc,
  fav: FAV,
  logo,
  VN,
  AL,
  gap: (r) => gapRef(r),
  prem: (s, p) => premNow(s, p),
  openCoin: (b) => openCoin(b),
  page: () => {
    if (SCR.tab === 'signals') SIG.paint();
  },
  show: (id) => {
    localStorage.setItem('sl:scrTab', 'signals');
    setView('screener');
    if (id) SIG.show(id);
  },
  moves: (e) => {
    const m = movesOf(e).filter((b) => BY.has(b));
    return m.length ? `tends to move ${m.join(', ')}` : '';
  },
});
{
  const t = setInterval(() => {
    if (!settled() || !S.venues.length) return;
    clearInterval(t);
    setTimeout(NOW.start, 400);
  }, 120);
}

// ------------------------------------------------------------------ chart view: one to four charts at once, laid out to fit the screen
// Each pane keeps its own market and timeframe. The pane you click is the active one: the toolbar, the order book,
// the trades and the watchlist follow it. Fit keeps that count, hides non-chart panels and reshapes the grid.
const tv = { panes: [], active: +(localStorage.getItem('sl:pact') || 0), chart: null, loaded: null, shape: '' };
const MAX_CHARTS = 4,
  fourAtMost = (l) => (+l > MAX_CHARTS ? String(MAX_CHARTS) : l);
S.layout = fourAtMost(localStorage.getItem('sl:layout') || '1');
// linked charts: crosshair on (the same moment on every chart), scrolling and zoom and one timeframe for all are options
S.repaintBook = () => {
  dirty.book = dirty.trades = true;
  schedule();
};
S.sync = Object.assign({ cross: true, range: false, tf: false }, stored('sl:sync', {}));
function linkPane(p) {
  p.chart.onCross((t) => {
    if (!S.sync.cross || tv.panes.length < 2) return;
    for (const q of tv.panes) if (q !== p && !q.el.hidden) q.chart.crossAt(t);
  });
  p.chart.onRange((r) => {
    if (tv.user === p && Date.now() - tv.userAt < 1500) {
      p.z = p.chart.zoom;
      clearTimeout(tv.zt);
      tv.zt = setTimeout(savePanes, 800);
    }
    // only a chart you are scrolling or zooming leads; a chart loading or reshaping never moves the others
    if (!S.sync.range || tv.panes.length < 2 || tv.user !== p || Date.now() - tv.userAt > 1500) return;
    for (const q of tv.panes) if (q !== p) q.chart.setTimeRange(r);
  });
}
function allTf(tf) {
  tv.panes.forEach((q, i) => {
    if (q.tf === tf) return;
    q.tf = tf;
    q.z = null;
    setTimeout(() => loadPane(q), i * 250);
  });
  savePanes();
}
// one chart full size inside the grid, the others kept as they are; the same button or Esc brings the grid back
function maxPane(p) {
  tv.max = tv.max === p ? null : p;
  const g = $('#tvGrid');
  g.classList.toggle('maxed', !!tv.max);
  tv.panes.forEach((q) => {
    q.el.classList.toggle('max', q === tv.max);
    const b = q.el.querySelector('.pmax');
    if (b) {
      b.innerHTML = ic(q === tv.max ? 'shrink' : 'expand');
      b.dataset.tip = q === tv.max ? 'Back to all charts (Esc)' : 'This chart full size';
    }
  });
  if (p) activate(tv.panes.indexOf(p));
}
const savedPanes = () => stored('sl:panes', []);
function savePanes() {
  const cur = tv.panes.map((p) => ({
    k: p.k,
    tf: p.tf,
    ...(p.all ? { all: true } : {}),
    ...(p.chart.zoom ? { z: p.chart.zoom } : p.z ? { z: p.z } : {}),
  }));
  localStorage.setItem('sl:panes', JSON.stringify(cur.concat(savedPanes().slice(cur.length)).slice(0, MAX_CHARTS)));
  localStorage.setItem('sl:pact', tv.active);
  // the address carries the charts on screen, so a copied link opens the same layout
  if (S.view === 'chart' && cur.length) {
    const q = new URLSearchParams(location.search),
      cv = cur.map((x) => `${x.k}~${x.tf}${x.all ? '~all' : ''}`).join(',');
    q.set('c', cv);
    rememberOwn(cv);
    if (S.layout !== String(cur.length)) q.set('l', S.layout);
    else q.delete('l');
    history.replaceState(
      null,
      '',
      `/chart?${q.toString().replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%7E/g, '~')}`,
    );
  }
}
// links this browser wrote itself (the address keeps up with the charts): an old one coming back from the address bar's
// history must not replace the newer saved layout; a link from someone else does
function rememberOwn(cv) {
  try {
    const a = stored('sl:ownc', []).filter((x) => x !== cv);
    a.push(cv);
    localStorage.setItem('sl:ownc', JSON.stringify(a.slice(-40)));
  } catch {
    /* storage full */
  }
}
// a link with charts in it (/chart?c=venue:SYM~tf,...&l=layout) replaces the saved layout once
{
  const q = new URLSearchParams(location.search),
    c = q.get('c');
  const own = stored('sl:ownc', []).includes(c);
  if (location.pathname.startsWith('/chart') && c && !own) {
    const ps = c
      .split(',')
      .map((x) => {
        const [k, tf, mode] = x.split('~');
        return { k, all: mode === 'all', tf: TFS.includes(tf) ? tf : '1h' };
      })
      .filter((x) => x.k.includes(':'))
      .slice(0, MAX_CHARTS);
    if (ps.length) {
      const l = q.get('l'),
        n = ps.length;
      S.layout = ['1', '2', '3', '4', 'fit'].includes(l) ? l : String(n);
      localStorage.setItem('sl:layout', S.layout);
      if (S.layout === 'fit') localStorage.setItem('sl:fitCount', n);
      localStorage.setItem('sl:panes', JSON.stringify(ps));
      localStorage.setItem('sl:pact', '0');
      tv.active = 0;
      S.chartSel = ps[0].k;
      S.tf = ps[0].tf;
      localStorage.setItem('sl:chart', S.chartSel);
      localStorage.setItem('sl:tf', S.tf);
    }
  }
}
const topRows = () => oiRows().sort((a, b) => (b.oi || 0) - (a.oi || 0));
function paneCount() {
  if (S.layout !== 'fit') return Math.max(1, Math.min(MAX_CHARTS, +S.layout || 1));
  // Fit is a chart-only view, not an automatic chart-count picker. Keep the number that was on screen
  // when it was entered, including after a reload or an M-key round trip through the single-chart view.
  return Math.max(
    1,
    Math.min(MAX_CHARTS, +localStorage.getItem('sl:fitCount') || tv.panes.length || savedPanes().length || 1),
  );
}
// the grid shape: columns x rows whose cells come closest to a wide chart (1.6:1), the last chart spans any empty cells
function arrange() {
  const g = $('#tvGrid'),
    n = tv.panes.length,
    W = g.clientWidth || 900,
    H = g.clientHeight || 600;
  let best = { c: 1, r: n, empty: 0, s: Infinity };
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c),
      empty = c * r - n;
    if (empty >= c) continue;
    const s = Math.abs(Math.log(W / c / (H / r) / 1.6)) + empty * 0.3;
    if (s < best.s) best = { c, r, empty, s };
  }
  const shape = `${best.c}x${best.r}:${n}`;
  if (shape === tv.shape) return;
  tv.shape = shape;
  g.style.gridTemplateColumns = `repeat(${best.c}, minmax(0, 1fr))`;
  g.style.gridTemplateRows = `repeat(${best.r}, minmax(0, 1fr))`;
  tv.panes.forEach((p, i) => {
    p.el.style.gridColumn = i === n - 1 && best.empty ? `span ${best.empty + 1}` : '';
  });
  g.classList.toggle('multi', n > 1);
}
function makePane(spec) {
  const el = document.createElement('div');
  el.className = 'tv-pane';
  el.innerHTML =
    '<div class="tv-legend"></div><button class="pmax" data-tip="This chart full size">' +
    ic('expand') +
    '</button><div class="tv-chart"></div>';
  $('#tvGrid').append(el);
  const p = { k: spec.k, all: !!spec.all, tf: spec.tf || S.tf, z: spec.z || null, el, chart: null, loaded: null };
  const chartEl = el.querySelector('.tv-chart');
  p.chart = tvChart(chartEl, { legend: el.querySelector('.tv-legend'), focus: sendFocus });
  el.addEventListener('pointerdown', () => activate(tv.panes.indexOf(p)), true);
  chartMenu(chartEl, () => {
    activate(tv.panes.indexOf(p));
    return p;
  });
  el.addEventListener('pointerenter', () => {
    tv.hover = p;
  });
  const touch = () => {
    tv.user = p;
    tv.userAt = Date.now();
  };
  el.addEventListener('pointerdown', touch, true);
  el.addEventListener(
    'pointermove',
    (e) => {
      if (e.buttons) touch();
    },
    true,
  );
  el.addEventListener('wheel', touch, { capture: true, passive: true });
  el.querySelector('.pmax').onclick = (e) => {
    e.stopPropagation();
    maxPane(p);
  };
  linkPane(p);
  return p;
}
const CHART_CONTEXT = { pane: null, price: null, op: null };
function closeChartContext() {
  $('#chartContext').hidden = true;
  CHART_CONTEXT.pane = null;
}
/** the menu of a chart, at the level pointed at: with the right button, or a finger held still (an iPhone says nothing of it by itself). who: the chart and its market */
function chartMenu(el, who) {
  const at = (x, y) => {
      const p = who();
      if (p?.chart) openChartContext(p, p.chart.priceAt(y), x, y);
    },
    menu = $('#chartContext');
  let held = 0,
    from = null;
  const drop = () => {
    clearTimeout(held);
    from = null;
  };
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    drop();
    at(e.clientX, e.clientY);
  });
  el.addEventListener(
    'pointerdown',
    (e) => {
      const second = !!from;
      drop();
      if (second || e.pointerType !== 'touch' || rulerOn() || drawOn()) return;
      from = [e.clientX, e.clientY];
      held = setTimeout(() => {
        const [x, y] = from;
        from = null;
        at(x, y);
        menu.inert = true;
        const free = () =>
          setTimeout(() => {
            menu.inert = false;
          }, 80);
        for (const n of ['pointerup', 'pointercancel']) addEventListener(n, free, { once: true });
      }, 550); // the finger that opened it presses nothing in it
    },
    true,
  );
  el.addEventListener(
    'pointermove',
    (e) => {
      if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 8) drop();
    },
    true,
  );
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, drop, true);
}
function openChartContext(p, price, x, y) {
  const r = S.rows.get(p?.k);
  if (!r || !Number.isFinite(price) || !(price > 0)) return;
  const op = price >= r.mid ? 'above' : 'below',
    menu = $('#chartContext');
  Object.assign(CHART_CONTEXT, { pane: p, price: +price.toPrecision(10), op });
  $('#chartContextMarket').textContent = `${r.base} · ${VN(r.venue)}`;
  $('#chartContextPrice').textContent = px(price);
  $('#chartContextAdd').textContent = `Alert at ${px(price)} (${pct(price / r.mid - 1)})`;
  CHART_CONTEXT.line = p.chart.lineNear(y);
  $('#chartContextLine').textContent =
    CHART_CONTEXT.line == null ? 'Draw a line here' : `Remove the line at ${px(CHART_CONTEXT.line)}`;
  menu.hidden = false;
  menu.style.left = '0px';
  menu.style.top = '0px';
  requestAnimationFrame(() => {
    const box = menu.getBoundingClientRect(),
      gap = 8;
    menu.style.left = `${Math.max(gap, Math.min(innerWidth - box.width - gap, x))}px`;
    menu.style.top = `${Math.max(gap, Math.min(innerHeight - box.height - gap, y))}px`;
  });
}
$('#chartContextAdd').onclick = () => {
  const p = CHART_CONTEXT.pane,
    r = S.rows.get(p?.k);
  if (r) AL.addPrice(r, CHART_CONTEXT.price);
  closeChartContext();
};
$('#chartContextLine').onclick = () => {
  const c = CHART_CONTEXT.pane?.chart;
  if (CHART_CONTEXT.line != null) undoLines(c, () => c.removeLine(CHART_CONTEXT.line), 'Line removed');
  else c?.addLine(CHART_CONTEXT.price);
  closeChartContext();
};
function undoLines(c, fn, msg) {
  if (!c) return;
  const was = c.lines;
  fn();
  if (JSON.stringify(was) !== JSON.stringify(c.lines))
    AL.note(msg, 'Undo', () => {
      c.lines = was;
    });
  else toast('No lines on this chart yet');
}
$('#chartContextManage').onclick = () => {
  closeChartContext();
  AL.open();
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#chartContext')) closeChartContext();
});
// add or remove panes to match the layout; new panes take their saved market, or the next biggest coin not on screen
function setPanes(want, all) {
  const n = paneCount(),
    fresh = [];
  let saved = savedPanes().map((x) => {
    const r = x && !S.rows.has(x.k) && elsewhere(x.k);
    return r ? { k: r.k, tf: x.tf } : x;
  });
  if (tv.max) maxPane(tv.max);
  if (n === 1 && tv.panes.length > 1)
    localStorage.setItem(
      'sl:set',
      JSON.stringify({
        p: tv.panes.map((p) => ({ k: p.k, tf: p.tf, all: p.all, ...(p.chart.zoom ? { z: p.chart.zoom } : {}) })),
        a: tv.active,
      }),
    );
  // back from one chart to several: the same set, each in its place, with the chart you kept as it is now
  if (n > 1 && tv.panes.length === 1) {
    const set = stored('sl:set', null);
    if (set?.p?.length > 1) {
      const one = tv.panes[0],
        at = Math.min(set.a, n - 1),
        specs = set.p.filter((x) => S.rows.has(x.k));
      saved = [...specs, ...saved.slice(specs.length)];
      tv.panes = [];
      for (let i = 0; i < Math.min(n, Math.max(specs.length, at + 1)); i++) {
        if (i === at || !specs[i]) {
          if (!tv.panes.includes(one)) tv.panes.push(one);
          continue;
        }
        const p = makePane(specs[i]);
        tv.panes.push(p);
        fresh.push(p);
      }
      if (!tv.panes.includes(one)) tv.panes.push(one);
      $('#tvGrid').append(...tv.panes.map((p) => p.el));
      tv.active = tv.panes.indexOf(one);
    }
  }
  if (tv.panes.length > n) {
    // fewer charts: the active one stays, with the first others in their order
    const act = tv.panes[tv.active],
      keep = new Set([act, ...tv.panes.filter((p) => p !== act)].slice(0, n));
    for (const p of tv.panes)
      if (!keep.has(p)) {
        p.chart.destroy();
        p.el.remove();
      }
    tv.panes = tv.panes.filter((p) => keep.has(p));
    tv.active = Math.max(0, tv.panes.indexOf(act));
  }
  if (tv.active >= n) tv.active = 0;
  while (tv.panes.length < n) {
    const i = tv.panes.length,
      sv = saved[i] && S.rows.has(saved[i].k) ? saved[i] : null;
    let spec =
      i === tv.active && want && S.rows.has(want) ? { k: want, tf: S.tf, all: all ?? (sv?.k === want && sv.all) } : sv;
    if (!spec) {
      const used = new Set([
        ...tv.panes.map((x) => S.rows.get(x.k)?.base),
        ...saved.slice(i + 1, n).map((x) => S.rows.get(x?.k)?.base),
      ]);
      const MAJ = ['SOL', 'BTC', 'ETH', 'HYPE', 'XRP', 'ZEC'],
        pool = topRows(),
        r =
          MAJ.map((b) => !used.has(b) && lead(pool.filter((x) => x.base === b))).find(Boolean) ||
          pool.find((x) => !used.has(x.base)) ||
          pool[0];
      spec = { k: r?.k || S.chartSel, tf: S.tf };
    }
    if (S.sync.tf) spec = { ...spec, tf: S.tf };
    const p = makePane(spec);
    tv.panes.push(p);
    fresh.push(p);
  }
  tv.shape = '';
  arrange();
  activate(tv.active, true);
  fresh.forEach((p, i) => setTimeout(() => loadPane(p), i * 250));
  savePanes();
  sendFocus();
  layoutUI();
}
function activate(i, force) {
  const p = tv.panes[i];
  if (!p || (!force && i === tv.active)) return;
  tv.active = i;
  tv.chart = p.chart;
  tv.loaded = p.loaded;
  S.chartSel = p.k;
  S.tf = p.tf;
  localStorage.setItem('sl:chart', p.k);
  localStorage.setItem('sl:tf', p.tf);
  localStorage.setItem('sl:pact', i);
  tv.panes.forEach((x, j) => x.el.classList.toggle('on', j === i));
  const r = S.rows.get(p.k);
  if (!r) return;
  $('#tvSym').innerHTML = p.all ? mk({ ...r, name: 'All DEXs' }, { venue: false }) : mk(r);
  $('#tvMarketBtn').setAttribute(
    'aria-label',
    `Change active chart market · ${r.base} on ${p.all ? 'All DEXs' : VN(r.venue)}`,
  );
  $('#tvTrade').href = goUrl(r.venue, r);
  $('#tvTrade').dataset.tip = `Trade ${r.base} on ${VN(r.venue)}`;
  $('#tvTradeMore').dataset.trade = r.k;
  tfUI(p.tf);
  if (!S.books.has(r.k))
    fetch(`/api/book?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}`)
      .then((x) => x.json())
      .then((b) => {
        if (b?.bids) {
          S.putBook(r.k, { k: r.k, ...b });
          dirty.book = true;
          schedule();
        }
      })
      .catch(() => {});
  for (const x of BOOKS.all(r) ? oiRows().filter((o) => o.base === r.base) : [r]) firstTrades(x);
  renderWatchlist(true);
  if ($('#tvMarket').classList.contains('open')) renderMarketPicker();
  loadNews();
  DEEP.paint();
  sendFocus();
  dirty.rows.add(r.k);
  dirty.book = dirty.trades = true;
  schedule();
}
// the real liquidation prices of the large accounts in a chart's asset, while that layer is on
async function realLiqs(ch, base) {
  if (!ch) return;
  const d =
    LAYERS.topliq && base
      ? await fetch(`/api/whales?base=${encodeURIComponent(base)}`)
          .then((x) => x.json())
          .catch(() => null)
      : null;
  if (!base || ch.cur?.base === base) ch.setReal(d);
}
const realAll = () => {
  if (S.view === 'chart') for (const p of tv.panes) realLiqs(p.chart, S.rows.get(p.k)?.base);
  if (S.view === 'coin') realLiqs(COIN.chart, COIN.base);
};
setInterval(() => {
  if (LAYERS.topliq && !document.hidden) realAll();
}, 60_000);
/** where the large accounts wait to buy and to sell, on each large chart (the page of an asset has them with the rest, bigOf) */
async function waitsFor(ch, base) {
  if (!ch || !base || !LAYERS.waits) return;
  const d = await fetch(`/api/waits?base=${encodeURIComponent(base)}`)
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null);
  for (const w of [...(d?.buy || []), ...(d?.sell || [])])
    Object.assign(w, { who: named(w.a) || firmOf(w.a), n: nameOf(w.a, w.n) });
  if (d && ch.cur?.base === base) ch.setWaits(d, openWallet);
}
const waitsAll = () => {
  if (S.view === 'chart') for (const p of tv.panes) waitsFor(p.chart, S.rows.get(p.k)?.base);
  if (S.view === 'coin') waitsFor(COIN.chart, COIN.base);
};
setInterval(() => {
  if (!document.hidden) waitsAll();
}, 45_000);
async function loadPane(p) {
  const r = S.rows.get(p.k);
  if (!r || !tv.panes.includes(p)) return;
  p.loaded = r.k;
  if (tv.panes[tv.active] === p) tv.loaded = r.k;
  const n = (p.n = (p.n || 0) + 1);
  await p.chart.load(p.all ? allDexs(r) : r, p.tf);
  if (p.n !== n || !tv.panes.includes(p)) return;
  p.chart.tick(S.rows.get(r.k), true);
  p.chart.tickAll(chartRow);
  sendFocus();
  if (p.z) p.chart.zoomTo(p.z);
  paneLiq(p);
  realLiqs(p.chart, r.base);
  waitsFor(p.chart, r.base);
  p.chart.setEvents(chartEvents(r));
  AL.sync();
  p.chart.setBubbles(S.bubbles, tradesFor(r.k).slice().reverse());
  p.chart.overlay(S.compare ? oiRows().filter((x) => x.base === r.base && x.k !== r.k) : []);
}
function destroyPanes() {
  for (const p of tv.panes) {
    p.chart.destroy();
    p.el.remove();
  }
  tv.panes = [];
  tv.chart = null;
  tv.loaded = null;
  tv.shape = '';
}
let tvBuilt = false;
function tfUI(tf) {
  $$('#tvTf [data-tf]').forEach((x) => x.classList.toggle('on', x.dataset.tf === tf));
  const m = $('#tvTf .tfm');
  if (m) {
    const ex = !MAIN_TFS.includes(tf);
    m.innerHTML = `${ex ? tf : ''}${ic('down')}`;
    m.classList.toggle('on', ex);
  }
}
window.addEventListener('pagehide', () => {
  if (tv.panes.length) savePanes();
});
const LAYOUT_OPTS = [
  ['1', 'One chart'],
  ['2', 'Two charts'],
  ['3', 'Three charts'],
  ['4', 'Four charts'],
  ['fit', 'Charts only'],
];
// an icon for each layout, drawn like the others: a frame and the lines that split it
const LAYOUT_LINES = { 1: '', 2: 'M12 4.5v15', 3: 'M3 12h18M12 4.5V12', 4: 'M12 4.5v15M3 12h18' };
const layoutGlyph = (l) =>
  `<svg class="lg" viewBox="0 0 24 24" aria-hidden="true">${l === 'fit' ? '<path d="M3 8.5V7a2.5 2.5 0 0 1 2.5-2.5H7M17 4.5h1.5A2.5 2.5 0 0 1 21 7v1.5M21 15.5V17a2.5 2.5 0 0 1-2.5 2.5H17M7 19.5H5.5A2.5 2.5 0 0 1 3 17v-1.5"/>' : `<rect x="3" y="4.5" width="18" height="15" rx="2.5"/>${LAYOUT_LINES[l] ? `<path d="${LAYOUT_LINES[l]}"/>` : ''}`}</svg>`;
function layoutUI() {
  const n = tv.panes.length || paneCount(),
    b = $('#tvLayout > button');
  if (!b) return;
  const fit = S.layout === 'fit';
  $('#view-chart .tv')?.classList.toggle('fit-only', fit);
  if (!fit && innerWidth > 1180) $('.tv').classList.remove('peek');
  b.innerHTML = `${layoutGlyph(fit ? 'fit' : n === 1 ? '4' : String(n))}<span>${n === 1 ? 'Layout' : fit ? `Charts only · ${n}` : `${n} charts`}</span>${ic('down')}`;
  b.classList.toggle('on', n > 1);
  $$('#tvLayout [data-l]').forEach((x) => x.classList.toggle('on', x.dataset.l === (fit ? 'fit' : String(n))));
  b.dataset.tip = fit
    ? `Charts only · ${n} chart${n === 1 ? '' : 's'} · choose another layout to exit`
    : 'Choose how many charts are on screen';
  b.setAttribute('aria-label', b.dataset.tip);
  $$('#tvLayout [data-l]').forEach((x) => x.classList.toggle('on', x.dataset.l === S.layout));
}
const LAY = createLayouts({
  esc,
  ic,
  say: toast,
  put: putLayout,
  now: () => ({ fit: S.layout === 'fit', panes: tv.panes.map((p) => ({ k: p.k, tf: p.tf, all: p.all })) }),
});
/** a menu that would leave the screen by a side is brought back 8 px from it; one opened low keeps to what is left of the screen and scrolls */
function keepIn(m) {
  m.style.translate = m.style.maxHeight = '';
  if (getComputedStyle(m).position === 'fixed') return;
  /* on a phone it comes from the bottom, at its own size */ const b = m.getBoundingClientRect(),
    d = b.right > innerWidth - 8 ? innerWidth - 8 - b.right : b.left < 8 ? 8 - b.left : 0,
    room = innerHeight - 38 - b.top;
  if (d) m.style.translate = `${Math.round(d)}px 0`;
  if (b.height > room) {
    m.style.maxHeight = `${Math.max(180, room)}px`;
    m.style.overflowY = 'auto';
  }
}
// opens or closes one of the toolbar's menus; its tooltip steps aside
function menuFlip(box) {
  const on = box.classList.toggle('open'),
    m = box.querySelector('.dd-menu');
  box.querySelector('button').setAttribute('aria-expanded', String(on));
  $('#tipcard').hidden = true;
  if (on && m) keepIn(m);
  return on;
}
// one line of a menu with a box to tick: what it is, what it means, and its colour on the chart
const tickRow = (attr, on, label, note, color) =>
  `<label><input type="checkbox" ${attr} ${on ? 'checked' : ''}><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span>${color ? `<i style="background:${color}"></i>` : ''}</label>`;
function ensureTv() {
  if (tvBuilt) return;
  tvBuilt = true;
  // the main timeframes as buttons; the others (3m, 30m, 2h, 12h, 1w) in a small menu that shows the one in use
  const extra = TFS.filter((t) => !MAIN_TFS.includes(t));
  $('#tvTf').innerHTML =
    MAIN_TFS.map((t) => `<button data-tf="${t}">${t}</button>`).join('') +
    `<span class="dd pick tfMore"><button class="tfm" aria-haspopup="true" aria-expanded="false" aria-label="More timeframes" data-tip="More timeframes ([ and ] step through all)"></button><div class="dd-menu">${extra.map((t) => `<button data-tf="${t}">${t.replace(/^(\d+)([mhdw])$/, (_, n, u) => `${n} ${{ m: 'minute', h: 'hour', d: 'day', w: 'week' }[u]}${n > 1 ? 's' : ''}`)}</button>`).join('')}</div></span>`;
  tfUI(S.tf);
  $('#tvTf').onclick = (e) => {
    if (e.target.closest('.tfm')) {
      e.stopPropagation();
      menuFlip($('#tvTf .tfMore'));
      return;
    }
    const b = e.target.closest('[data-tf]');
    if (!b) return;
    $('#tvTf .tfMore').classList.remove('open');
    S.tf = b.dataset.tf;
    localStorage.setItem('sl:tf', S.tf);
    tfUI(S.tf);
    loadTv(true);
    if (S.sync.tf) allTf(S.tf);
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#tvTf .tfMore')) $('#tvTf .tfMore')?.classList.remove('open');
  });
  $('#tvLayout').innerHTML =
    `<button class="pillbtn" aria-haspopup="true" aria-expanded="false"></button><div class="dd-menu">${LAYOUT_OPTS.map(([l, t]) => `<button data-l="${l}">${layoutGlyph(l)}<span>${t}</span></button>`).join('')}<div class="mnh">Move together</div>${[
      ['cross', 'Crosshair'],
      ['range', 'Scrolling and zoom'],
      ['tf', 'Timeframe'],
    ]
      .map(([k, t]) => tickRow(`data-sync="${k}"`, S.sync[k], t))
      .join(
        '',
      )}<div class="mnh">On this chart</div>${tickRow('data-cmp', S.compare, 'Compare DEXs', 'its price on the others, as lines')}</div>`;
  LAY.mount($('#tvLayout .dd-menu'), $('#tvLayout > button'));
  $('#tvLayout .dd-menu').addEventListener('change', (e) => {
    if ('cmp' in e.target.dataset) return setCompare(e.target.checked);
    const k = e.target.dataset.sync;
    if (!k) return;
    S.sync[k] = e.target.checked;
    localStorage.setItem('sl:sync', JSON.stringify(S.sync));
    if (k === 'tf' && S.sync.tf) allTf(S.tf);
    if (k === 'cross' && !S.sync.cross) tv.panes.forEach((q) => q.chart.crossAt(null));
  });
  $('#tvLayout > button').onclick = (e) => {
    e.stopPropagation();
    menuFlip($('#tvLayout'));
  };
  $('#tvLayout .dd-menu').onclick = (e) => {
    const b = e.target.closest('[data-l]');
    if (!b) return;
    $('#tvLayout').classList.remove('open');
    if (b.dataset.l === 'fit') localStorage.setItem('sl:fitCount', Math.max(1, tv.panes.length));
    S.layout = b.dataset.l;
    localStorage.setItem('sl:layout', S.layout);
    if (S.layout !== '1') localStorage.setItem('sl:multi', S.layout);
    setPanes();
  };
  document.addEventListener('click', (e) => {
    if (!$('#tvLayout').contains(e.target)) $('#tvLayout').classList.remove('open');
  });
  layoutUI();
  // The grid follows the window, but the chosen chart count never changes as the window is resized.
  new ResizeObserver(() => {
    if (tv.panes.length) arrange();
  }).observe($('#tvGrid'));
}
function setCompare(on) {
  S.compare = on;
  localStorage.setItem('sl:compare', on ? '1' : '0');
  const x = $('[data-cmp]');
  if (x) x.checked = on;
  applyCompare();
}
// ------------------------------------------------------------------ share: the view as a clean image, ready for X
const FB7 = [...Array(7)].map((_, i) => 6 + 6 * i);
// The share image: the view staged as a lit screen. Its own colours glow behind it, a hero line in Prism's face,
// the mark, a quiet footer that tags @onraxyz (and the sharer). 2x resolution; 16:9 or 4:5.
function shareFrame(img, title, sub, { hero = '', heroSub = '', heroCol = '#fff', side = null } = {}) {
  const fmt = SHARE.fmt || '16x9',
    K = 2,
    W = 1600,
    H = fmt === '4x5' ? 2000 : 900,
    c = document.createElement('canvas');
  c.width = W * K;
  c.height = H * K;
  const g = c.getContext('2d');
  g.scale(K, K);
  const IF = (w, px) => `${w} ${px}px 'Prism Dot', 'Instrument Sans', sans-serif`,
    MF = (px) => `${px}px 'Geist Mono', monospace`;
  // ground: near-black with one soft light from above
  const bg = g.createRadialGradient(W / 2, H * 0.32, 40, W / 2, H * 0.42, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#17171c');
  bg.addColorStop(0.55, '#0b0b0d');
  bg.addColorStop(1, '#040405');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // layout: header, hero, the card, footer
  const pad = 64,
    headH = 64,
    sideW = side && fmt === '16x9' ? 400 : 0,
    heroH = sideW ? 0 : hero ? (fmt === '4x5' ? 170 : 116) : 30,
    footH = 70;
  const ax = pad + sideW,
    ay = pad + headH + heroH,
    aw = W - 2 * pad - sideW,
    ah = H - ay - footH - 24;
  const k = Math.min(aw / img.width, ah / img.height),
    w = img.width * k,
    h = img.height * k,
    x = ax + (aw - w) / 2,
    y = ay + (fmt === '4x5' ? 0 : (ah - h) / 2);
  // glow: the view itself, blurred and faint, behind the card
  cardGlow(g, img, x - 40, y - 30, w + 80, h + 60, 0.55);
  // the card: shadow, rounded clip, hairline border
  const r = 16,
    rr = (X, Y, Ww, Hh) => {
      g.beginPath();
      g.roundRect(X, Y, Ww, Hh, r);
    };
  g.save();
  g.shadowColor = 'rgba(0,0,0,.75)';
  g.shadowBlur = 60;
  g.shadowOffsetY = 24;
  rr(x, y, w, h);
  g.fillStyle = '#000';
  g.fill();
  g.restore();
  g.save();
  rr(x, y, w, h);
  g.clip();
  g.drawImage(img, x, y, w, h);
  const sheen = g.createLinearGradient(0, y, 0, y + h * 0.35);
  sheen.addColorStop(0, 'rgba(255,255,255,.05)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sheen;
  g.fillRect(x, y, w, h * 0.35);
  g.restore();
  rr(x + 0.5, y + 0.5, w - 1, h - 1);
  g.strokeStyle = 'rgba(255,255,255,.10)';
  g.lineWidth = 1;
  g.stroke();
  // header: the mark and the name
  g.save();
  g.translate(pad, pad - 6);
  g.scale(44 / 48, 44 / 48);
  for (let i = 0; i < 6; i++) {
    g.globalAlpha = 0.35 + i * 0.13;
    g.fillStyle = '#ececec';
    g.beginPath();
    g.moveTo(24, 7);
    g.lineTo(FB7[i] + 0.5, 40);
    g.lineTo(FB7[i + 1] - 0.5, 40);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;
  g.fillStyle = '#ececec';
  g.font = IF(500, 34);
  g.textBaseline = 'alphabetic';
  g.fillText('Prism', pad + 54, pad + 26);
  // 4:5 with figures: they fill the space under the card as a grid of large stats
  if (side && fmt === '4x5') {
    const rows = side.rows,
      cols = 2,
      gx = (W - 2 * pad) / cols;
    let yy = y + h + 90;
    g.fillStyle = 'rgba(255,255,255,.10)';
    g.fillRect(pad, yy - 46, W - 2 * pad, 1);
    rows.forEach(([k, v, col], i) => {
      const xx = pad + (i % cols) * gx,
        ry = yy + Math.floor(i / cols) * 130;
      g.fillStyle = '#8f8f96';
      g.font = MF(18);
      g.fillText(k.toUpperCase(), xx, ry);
      g.fillStyle = col || '#ececec';
      g.font = IF(500, 52);
      g.fillText(v, xx, ry + 62);
    });
  }
  // side column (charts in 16:9): the coin, its price and change, then its figures
  if (sideW) {
    let yy = pad + headH + 70;
    drawLogo(g, side.big, pad, yy - 56, 58);
    g.fillStyle = '#fff';
    g.font = IF(500, 72);
    g.fillText(side.big, pad + 74, yy);
    yy += 64;
    g.font = IF(500, 52);
    g.fillText(side.price, pad, yy);
    yy += 54;
    g.fillStyle = side.col;
    g.font = IF(500, 40);
    g.fillText(side.change, pad, yy);
    yy += 46;
    g.fillStyle = 'rgba(255,255,255,.10)';
    g.fillRect(pad, yy, sideW - 60, 1);
    yy += 36;
    for (const [k, v, col] of side.rows) {
      g.fillStyle = '#8f8f96';
      g.font = MF(15);
      g.fillText(k.toUpperCase(), pad, yy);
      g.fillStyle = col || '#e8e8e8';
      g.font = MF(20);
      g.fillText(v, pad, yy + 26);
      yy += 64;
    }
  } else
    // hero line and subtitle
    if (hero) {
      const hy = pad + headH + (fmt === '4x5' ? 92 : 62);
      const most = fmt === '4x5' ? 76 : 56,
        under = fmt === '4x5' ? 32 : 23,
        wide = W - 2 * pad;
      g.font = IF(500, most);
      const need = g.measureText(title).width + (heroSub ? g.measureText(heroSub).width + 22 : 0),
        fs = Math.min(most, (wide / need) * most);
      g.font = IF(500, fs);
      g.fillStyle = '#fff';
      g.fillText(title, pad, hy);
      if (heroSub) {
        const tw = g.measureText(title).width;
        g.fillStyle = heroCol;
        g.fillText(heroSub, pad + tw + 22, hy);
      }
      g.fillStyle = '#9a9aa2';
      g.font = IF(400, under);
      g.font = IF(400, Math.min(under, (wide / Math.max(1, g.measureText(sub).width)) * under));
      g.fillText(sub, pad, hy + (fmt === '4x5' ? 54 : 37));
    } else {
      g.fillStyle = '#8f8f96';
      g.font = MF(16);
      g.fillText(`${title}${sub ? ` · ${sub}` : ''}`, pad, pad + headH + 14);
    }
  // footer
  const me = (localStorage.getItem('sl:handle') || '').replace(/^@/, '').trim(),
    fy = H - pad + 18;
  g.fillStyle = '#d8d8d8';
  g.font = IF(500, 20);
  g.fillText(TAGLINE, pad, fy);
  g.textAlign = 'right';
  g.fillStyle = '#8f8f96';
  g.font = MF(15);
  g.fillText(`${me ? `shared by @${me} · ` : ''}Prism by @onraxyz · ${stampNow()}`, W - pad, fy);
  g.textAlign = 'left';
  // a still, fine grain over everything
  const n = g.createImageData(256, 256);
  for (let i = 0; i < n.data.length; i += 4) {
    const v = ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) * 255;
    n.data[i] = n.data[i + 1] = n.data[i + 2] = v;
    n.data[i + 3] = 10;
  }
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  tile.getContext('2d').putImageData(n, 0, 0);
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, 0, W, H);
  return c;
}
// ------------------------------------------------------------------ chart share cards: five designs on the same data
// side (stats column), headline (one sentence that says what matters), bleed (the chart edge to edge), story (tall,
// for phones). Prediction markets have their own page and stay off the cards.
const SHARE_DESIGNS = [
  ['headline', 'Headline'],
  ['side', 'Side'],
  ['bleed', 'Full bleed'],
  ['story', 'Story'],
];
const SCF = (w, px) => `${w} ${px}px 'Prism Dot', 'Instrument Sans', sans-serif`,
  SCM = (px) => `${px}px 'Geist Mono', monospace`;
const UPC = '#42e05e',
  DNC = '#ff5f5f',
  MUTC = '#8f8f96';
function scCanvas(W, H) {
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const bg = g.createRadialGradient(W / 2, H * 0.3, 40, W / 2, H * 0.42, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#17171c');
  bg.addColorStop(0.55, '#0b0b0d');
  bg.addColorStop(1, '#040405');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  return { c, g };
}
function scMark(g, x, y, s = 44, text = true) {
  g.save();
  g.translate(x, y);
  g.scale(s / 48, s / 48);
  for (let i = 0; i < 6; i++) {
    g.globalAlpha = 0.35 + i * 0.13;
    g.fillStyle = '#ececec';
    g.beginPath();
    g.moveTo(24, 7);
    g.lineTo(FB7[i] + 0.5, 40);
    g.lineTo(FB7[i + 1] - 0.5, 40);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;
  if (text) {
    g.fillStyle = '#ececec';
    g.font = SCF(500, s * 0.77);
    g.fillText('Prism', x + s * 1.23, y + s * 0.73);
  }
}
function scCard(g, img, x, y, w, h, glow = true) {
  if (glow) cardGlow(g, img, x - 40, y - 30, w + 80, h + 60, 0.5);
  const rr = () => {
    g.beginPath();
    g.roundRect(x, y, w, h, 16);
  };
  g.save();
  g.shadowColor = 'rgba(0,0,0,.75)';
  g.shadowBlur = 60;
  g.shadowOffsetY = 24;
  rr();
  g.fillStyle = '#000';
  g.fill();
  g.restore();
  g.save();
  rr();
  g.clip();
  g.drawImage(img, x, y, w, h);
  g.restore();
  g.beginPath();
  g.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 16);
  g.strokeStyle = 'rgba(255,255,255,.10)';
  g.lineWidth = 1;
  g.stroke();
}
function scGrain(g, W, H) {
  const n = g.createImageData(256, 256);
  for (let i = 0; i < n.data.length; i += 4) {
    const v = ((((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1) * 255;
    n.data[i] = n.data[i + 1] = n.data[i + 2] = v;
    n.data[i + 3] = 10;
  }
  const t = document.createElement('canvas');
  t.width = t.height = 256;
  t.getContext('2d').putImageData(n, 0, 0);
  g.fillStyle = g.createPattern(t, 'repeat');
  g.fillRect(0, 0, W, H);
}
function scFooter(g, W, y, pad, line = true, k = 1) {
  // k: larger on the tall card, which is read on a phone
  const me = (localStorage.getItem('sl:handle') || '').replace(/^@/, '').trim();
  if (line) {
    g.fillStyle = '#d8d8d8';
    g.font = SCF(500, 20 * k);
    g.fillText(TAGLINE, pad, y);
  }
  g.textAlign = 'right';
  g.fillStyle = MUTC;
  g.font = SCM(15 * k);
  g.fillText(`${me ? `shared by @${me} · ` : ''}Prism by @onraxyz · ${stampNow()}`, W - pad, y);
  g.textAlign = 'left';
}
// the price inside its 24-hour range: a line from low to high, a mark where it trades now
function scRange(g, x, y, w, rg, now, fs = 14) {
  if (!rg || !(rg.hi > rg.lo)) return y;
  const k = Math.max(0, Math.min(1, (now - rg.lo) / (rg.hi - rg.lo)));
  g.fillStyle = 'rgba(255,255,255,.14)';
  g.fillRect(x, y, w, 4);
  g.fillStyle = '#ececec';
  g.fillRect(x + k * w - 2, y - 7, 4, 18);
  g.font = SCM(fs);
  g.fillStyle = MUTC;
  g.fillText(`24h low ${px(rg.lo)}`, x, y + fs + 18);
  g.textAlign = 'right';
  g.fillText(`high ${px(rg.hi)}`, x + w, y + fs + 18);
  g.textAlign = 'left';
  return y + 40;
}
const scChange = (ch) => (ch == null ? '' : `${ch >= 0 ? '+' : '−'}${Math.abs(ch * 100).toFixed(2)}%`);
function scInsight(I) {
  const L = I.liq,
    n = (x, side) =>
      x ? `${usd(x.usd)} of ${side} would be liquidated at ${px(x.price)} (${pct(x.price / I.price - 1)})` : null;
  const far = (x) => Math.abs(x.price / I.price - 1),
    all = L
      ? [
          ...(L.longs || []).map((x) => ({ ...x, side: 'longs' })),
          ...(L.shorts || []).map((x) => ({ ...x, side: 'shorts' })),
        ].filter((x) => far(x) < 0.2)
      : [],
    top = Math.max(...all.map((x) => x.usd)),
    best = all.filter((x) => x.usd >= top * 0.5).sort((a, b) => far(a) - far(b))[0];
  return n(best, best?.side) || `Open interest ${usd(I.oi)} · funding ${rate(I.fund)}${FUNIT_LABEL[FUNIT.u]}`;
}
const SC_SIZE = {
  side: [1600, 900, 1072, 678],
  headline: [1600, 900, 1472, 480],
  bleed: [1600, 900, 1600, 900],
  story: [1600, 2000, 1440, 930],
};
function shareCard(design, sn, I) {
  const [W, H] = SC_SIZE[design] || SC_SIZE.side,
    pad = 64,
    { c, g } = scCanvas(W, H),
    img = sn.canvas,
    chc = I.ch >= 0 ? UPC : DNC;
  if (design === 'headline') {
    scMark(g, pad, pad - 6);
    g.font = SCF(500, 62);
    g.fillStyle = '#fff';
    g.fillText(`${I.base} ${px(I.price)}`, pad, 186);
    const tw = g.measureText(`${I.base} ${px(I.price)}`).width;
    g.fillStyle = chc;
    g.fillText(`${scChange(I.ch)} in 24h`, pad + tw + 24, 186);
    g.font = SCF(400, 32);
    g.fillStyle = '#d0d0d6';
    g.fillText(scInsight(I), pad, 238);
    scCard(g, img, pad, 274, W - 2 * pad, 480);
    const stats = [
      [`Funding ${FUNIT_LABEL[FUNIT.u]}`, rate(I.fund)],
      ['Open interest', usd(I.oi)],
      ['Volume 24h', usd(I.vol)],
      ['Venue', `${VN(I.venue)} · ${I.tf}`],
    ];
    let x = pad;
    for (const [k, v] of stats) {
      g.font = SCM(16);
      g.fillStyle = MUTC;
      g.fillText(k.toUpperCase(), x, 800);
      g.font = SCM(26);
      g.fillStyle = '#ececec';
      g.fillText(v, x, 834);
      x += 300;
    }
    scFooter(g, W, H - 26, pad, false);
  } else if (design === 'bleed') {
    g.drawImage(img, 0, 0, W, H);
    const top = g.createLinearGradient(0, 0, 0, 260);
    top.addColorStop(0, 'rgba(0,0,0,.92)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, 260);
    const bot = g.createLinearGradient(0, H - 200, 0, H);
    bot.addColorStop(0, 'rgba(0,0,0,0)');
    bot.addColorStop(1, 'rgba(0,0,0,.94)');
    g.fillStyle = bot;
    g.fillRect(0, H - 200, W, 200);
    drawLogo(g, I.base, pad, 52, 56);
    g.font = SCF(500, 64);
    g.fillStyle = '#fff';
    g.fillText(I.base, pad + 72, 102);
    g.font = SCF(500, 40);
    g.fillText(px(I.price), pad, 160);
    const tw = g.measureText(px(I.price)).width;
    g.fillStyle = chc;
    g.fillText(`${scChange(I.ch)} in 24h`, pad + tw + 20, 160);
    scMark(g, W - pad - 190, 54, 40);
    scFooter(g, W, H - 36, pad, false);
  } else if (design === 'story') {
    const P = 80;
    scMark(g, P, P - 10, 52);
    drawLogo(g, I.base, P, 190, 96);
    g.font = SCF(500, 110);
    g.fillStyle = '#fff';
    g.fillText(I.base, P + 120, 278);
    g.font = SCF(500, 88);
    g.fillText(px(I.price), P, 400);
    g.font = SCF(500, 56);
    g.fillStyle = chc;
    g.fillText(`${scChange(I.ch)} in 24h`, P, 476);
    scRange(g, P, 518, W - 2 * P, I.range, I.price, 26);
    scCard(g, img, P, 620, W - 2 * P, 930);
    const st = [
      [`Funding ${FUNIT_LABEL[FUNIT.u]}`, rate(I.fund)],
      ['Open interest', usd(I.oi)],
      ['Volume 24h', usd(I.vol)],
      ['Venue', `${VN(I.venue)} · ${I.tf}`],
    ];
    st.forEach(([k, v], i) => {
      const x = P + (i % 2) * ((W - 2 * P) / 2),
        y = 1632 + Math.floor(i / 2) * 112;
      g.font = SCM(20);
      g.fillStyle = MUTC;
      g.fillText(k.toUpperCase(), x, y);
      g.font = SCF(500, 48);
      g.fillStyle = '#ececec';
      g.fillText(v, x, y + 56);
    });
    scFooter(g, W, H - 54, P, true, 1.4);
  } else {
    // side: the coin, its day range and figures down the left, the chart card on the right
    scMark(g, pad, pad - 6);
    let y = 190;
    drawLogo(g, I.base, pad, y - 56, 58);
    g.fillStyle = '#fff';
    g.font = SCF(500, 72);
    g.fillText(I.base, pad + 74, y);
    y += 62;
    g.font = SCF(500, 50);
    g.fillText(px(I.price), pad, y);
    y += 50;
    g.fillStyle = chc;
    g.font = SCF(500, 38);
    g.fillText(`${scChange(I.ch)} in 24h`, pad, y);
    y = scRange(g, pad, y + 30, 340, I.range, I.price) + 46;
    for (const [k, v, col] of [
      [`Funding ${FUNIT_LABEL[FUNIT.u]}`, rate(I.fund), I.fund > 0 ? '#ff9f0a' : '#5e8bff'],
      ['Open interest', usd(I.oi)],
      ['Volume 24h', usd(I.vol)],
      ['Venue', `${VN(I.venue)} · ${I.tf}`],
    ]) {
      g.fillStyle = MUTC;
      g.font = SCM(14);
      g.fillText(k.toUpperCase(), pad, y);
      g.fillStyle = col || '#e8e8e8';
      g.font = SCM(20);
      g.fillText(v, pad, y + 26);
      y += 58;
    }
    scCard(g, img, pad + 400, (H - 678) / 2 - 14, 1072, 678);
    scFooter(g, W, H - 34, pad);
  }
  scGrain(g, W, H);
  return c;
}
function postText(I) {
  // the card in words: price and day, the liquidation line
  const ins = scInsight(I);
  return [`$${I.base} ${px(I.price)}, ${scChange(I.ch)} in 24h.`, ins.startsWith('Open interest') ? null : `${ins}.`]
    .filter(Boolean)
    .join(' ');
}
async function shareChartCard() {
  const r = S.rows.get(S.chartSel);
  if (!r || !tv.chart) return;
  const d = SHARE.design || 'headline',
    [, , cw, chh] = SC_SIZE[d] || SC_SIZE.headline;
  const sn = await renderShareChart(tv.chart, r, tv.chart.tf, { w: cw, h: chh });
  await loadLogos([r.base]);
  const I = {
    base: r.base,
    name: r.name,
    price: r.mid,
    ch: r.ch24,
    fund: r.rate1h,
    oi: r.oi,
    vol: r.vol24,
    venue: r.venue,
    tf: tv.chart.tf,
    range: sn.range,
    liq: sn.liq,
  };
  shareCanvas(() => shareCard(d, sn, I), 'chart', postText(I), `/coin/${r.base}`);
}
async function shareCanvas(c, name, text = '', path = '') {
  SHARE.redraw = typeof c === 'function' ? c : null;
  SHARE.c = SHARE.redraw ? SHARE.redraw() : c;
  SHARE.name = name;
  SHARE.text = text;
  SHARE.path = path;
  openShareMenu();
}
const SHARE = {
  c: null,
  name: '',
  text: '',
  redraw: null,
  fmt: localStorage.getItem('sl:shfmt') || '16x9',
  design: ['headline', 'side', 'bleed', 'story'].includes(localStorage.getItem('sl:shdesign'))
    ? localStorage.getItem('sl:shdesign')
    : 'headline',
};
// the address other people can open: on the Mac that runs Prism, its public link instead of localhost ('' when there is none)
const HERE = /^(localhost|127\.|\[::1\])/.test(location.hostname);
let OUTSIDE = HERE ? null : location.origin;
const learnLink = () => {
  if (OUTSIDE === null) {
    OUTSIDE = '';
    fetch('/api/link')
      .then((x) => (x.ok ? x.json() : null))
      .then((d) => {
        OUTSIDE = d?.url || '';
      })
      .catch(() => {});
  }
};
function openShareMenu() {
  learnLink();
  let m = $('#shareMenu');
  if (!m) {
    m = document.createElement('div');
    m.id = 'shareMenu';
    document.body.append(m);
    m.addEventListener('click', async (e) => {
      const dz = e.target.closest('[data-d]');
      if (dz) {
        SHARE.design = dz.dataset.d;
        localStorage.setItem('sl:shdesign', SHARE.design);
        return whileMaking(shareChartCard);
      }
      const f = e.target.closest('[data-f]');
      if (f) {
        SHARE.fmt = f.dataset.f;
        localStorage.setItem('sl:shfmt', SHARE.fmt);
        if (SHARE.name === 'chart') return whileMaking(shareChartCard);
        if (SHARE.name.startsWith('coin-')) return whileMaking(() => shareCoin(SHARE.name.slice(5)));
        if (SHARE.redraw) SHARE.c = SHARE.redraw();
        openShareMenu();
        return;
      }
      const b = e.target.closest('[data-a]');
      if (!b) {
        if (e.target === m) m.hidden = true;
        return;
      }
      const a = b.dataset.a;
      if (a === 'x')
        postImage(
          `${SHARE.text ? `${SHARE.text}\n\n` : ''}via Prism by @onraxyz${OUTSIDE ? ` ${OUTSIDE}${SHARE.path || ''}` : ''}`,
        );
      if (a === 'copy')
        copyImage().then((ok) => {
          if (!ok) saveImage();
          toast(ok ? 'Image copied' : 'Image downloaded');
        });
      if (a === 'link') {
        const u = `${OUTSIDE || location.origin}${location.pathname}${S.view === 'chart' ? location.search : ''}`;
        navigator.clipboard.writeText(u).then(
          () => toast(OUTSIDE ? 'Link copied' : 'Link copied. It only opens on this computer'),
          () => toast(u),
        );
      }
      if (a === 'dl') {
        saveImage();
        toast('Image downloaded');
      }
      if (a !== 'none') m.hidden = true;
    });
    m.addEventListener('input', (e) => {
      if (e.target.id === 'shHandle') {
        localStorage.setItem('sl:handle', e.target.value.replace(/^@/, '').trim());
        if (SHARE.redraw) {
          SHARE.c = SHARE.redraw();
          m.querySelector('img').src = cardUrl();
        }
      }
    });
  }
  m.innerHTML = `<div class="sh-box"><img src="${cardUrl()}"><div class="sh-row"><button class="pillbtn on" data-a="x">${bySheet() ? 'Share' : 'Post on X'}</button><button class="pillbtn" data-a="copy">Copy image</button><button class="pillbtn" data-a="link">Copy link</button><button class="pillbtn" data-a="dl">Download</button><span class="grow"></span>${SHARE.name === 'chart' ? `<span class="seg sh-fmt">${SHARE_DESIGNS.map(([k, l]) => `<button data-d="${k}" class="${(SHARE.design || 'headline') === k ? 'on' : ''}">${l}</button>`).join('')}</span>` : ''}<span class="seg sh-fmt" ${SHARE.name === 'chart' ? 'hidden' : ''}><button data-f="16x9" class="${(SHARE.fmt || '16x9') === '16x9' ? 'on' : ''}">16:9</button><button data-f="4x5" class="${SHARE.fmt === '4x5' ? 'on' : ''}">4:5</button></span><button class="pillbtn" data-a="close">Close</button></div>
    <div class="sh-row sub"><label>Your X handle, printed on the image <input id="shHandle" class="field" placeholder="@you (optional)" value="${esc(localStorage.getItem('sl:handle') || '')}"></label><span>Posts tag <a href="https://x.com/onraxyz" target="_blank" rel="noopener">@onraxyz</a> and link Prism</span></div></div>`;
  m.hidden = false;
}
function dataURLtoBlob(u) {
  const [h, d] = u.split(','),
    bin = atob(d),
    a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: h.slice(5, h.indexOf(';')) });
}
// the picture is ready before a button is pressed: Safari copies, shares and opens a window only inside the click itself
/** the card on screen as a file, and its address */
function cardUrl() {
  SHARE.png = dataURLtoBlob(SHARE.c.toDataURL('image/png'));
  SHARE.jpg = null;
  if (SHARE.url) URL.revokeObjectURL(SHARE.url);
  return (SHARE.url = URL.createObjectURL(SHARE.png));
}
/** the lighter one, for files: X takes five megabytes at most from a phone */
const cardJpg = () => (SHARE.jpg ||= dataURLtoBlob(SHARE.c.toDataURL('image/jpeg', 0.92))),
  jpgFile = (x, name = 'prism.jpg') => new File([x], name, { type: 'image/jpeg' });
/** a phone shares by its own sheet: the image and the words go to X together */
const bySheet = () => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [jpgFile('')] });
/** true once the image is on the clipboard */
async function copyImage() {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': SHARE.png })]);
    return true;
  } catch {
    return false; /* blocked, or not a safe address */
  }
}
function saveImage() {
  const a = document.createElement('a'),
    url = URL.createObjectURL(cardJpg());
  a.href = url;
  a.download = `prism-${SHARE.name}-${Date.now()}.jpg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function postImage(text) {
  if (bySheet())
    try {
      return await navigator.share({ files: [jpgFile(cardJpg(), `prism-${SHARE.name}.jpg`)], text });
    } catch (e) {
      if (e.name === 'AbortError') return; /* closed by the person; anything else: the other way */
    }
  const open = () => window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}`, '_blank', 'noopener'),
    safari = typeof GestureEvent !== 'undefined',
    copy = copyImage();
  if (safari) open();
  const ok = await copy;
  if (!safari) open(); // Chrome copies only while the page is in front: there the copy ends first
  if (!ok) saveImage();
  toast(ok ? 'Image copied: paste it into the post' : 'Image downloaded: add it to the post');
}
// coin logos for share images: loaded once, drawn as a circle; a coin without a logo gets its monogram
const LOGO_IMG = new Map();
function loadLogos(bases) {
  const all = [...new Set(bases)],
    most = 2500 + 90 * all.filter((b) => !LOGO_IMG.has(b)).length; // many at once take longer
  return Promise.all(
    all.map((b) => {
      if (LOGO_IMG.has(b)) return null;
      const r = [...S.rows.values()].find((x) => x.base === b);
      const src = logoSrc(b, r?.logo);
      if (!src) {
        LOGO_IMG.set(b, null);
        return null;
      }
      return new Promise((res) => {
        const im = new Image();
        im.onload = () => {
          LOGO_IMG.set(b, im);
          res();
        };
        im.onerror = () => {
          LOGO_IMG.set(b, null);
          res();
        };
        im.src = src;
        setTimeout(res, most);
      });
    }),
  );
}
function drawLogo(g, base, x, y, d) {
  // x, y = top-left of a d x d square
  const im = LOGO_IMG.get(base);
  g.save();
  g.beginPath();
  g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  g.clip();
  if (im) {
    g.fillStyle = ON_LIGHT.has(base) ? '#f2f2f2' : '#1c1d21';
    g.fillRect(x, y, d, d);
    g.drawImage(im, x, y, d, d);
  } else {
    g.fillStyle = `hsl(${hue(base)} 42% 46%)`;
    g.fillRect(x, y, d, d);
    g.fillStyle = '#fff';
    g.font = `600 ${Math.round(d * 0.34)}px 'Geist Mono', monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(base.slice(0, 3), x + d / 2, y + d / 2 + 1);
  }
  g.restore();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
}
const tone = (v) =>
  v == null || !Number.isFinite(v) || Math.abs(v) < 5e-5 ? '#e0e0e0' : v > 0 ? '#42e05e' : '#ff5f5f';
async function shareScreen() {
  const d = SCR.d;
  if (!d) return;
  const list = scrRows().slice(0, 18),
    scr = SCREENS.find((x) => x[0] === SCR.f) || SCREENS[0],
    own = scr[0] !== 'all';
  if (!list.length) return toast('Nothing fits this screen right now');
  await loadLogos(list.map((c) => c.base));
  const rows = list.map((c) => [
    [c.base],
    [px(c.px)],
    [pct(c.ch24), tone(c.ch24)],
    [INS.times(c.dayX)],
    [rate(c.fund), c.fund > 2.5e-5 ? '#ff9f0a' : c.fund < 0 ? '#4da3ff' : ''],
    [INS.times(c.volX)],
    [c.rv24 == null ? '--' : `${(c.rv24 * 100).toFixed(0)}%`],
    [usd(c.oi)],
  ]);
  const t = () =>
    tableCard(
      [
        ['Asset', 18],
        ['Price', 14],
        ['24h', 11],
        ['Move, of usual', 13],
        [`Funding ${FUNIT_LABEL[FUNIT.u]}`, 13],
        ['Volume, of usual', 13],
        ['Volatility', 10],
        ['Open interest', 13],
      ],
      rows,
      tallCard(),
      drawLogo,
    );
  shareCanvas(
    () =>
      shareFrame(
        t(),
        own ? scr[1] : 'Far from the others',
        own
          ? `${d.rows.filter(scr[2]).length} of ${d.rows.length} assets`
          : 'every asset, by how far its figures are from the rest',
        { hero: true },
      ),
    'screener',
    `${own ? scr[1] : 'What stands out right now'}: ${list
      .slice(0, 3)
      .map((c) => `$${c.base}`)
      .join(', ')}`,
    '/signals',
  );
}
/** the logos of the DEXs, ready to be painted on an image */
const ICON_IMG = new Map();
const loadIcons = (l) =>
  Promise.all(
    [...new Set(l)]
      .filter((v) => VENUE_ICON[v] && !ICON_IMG.has(v))
      .map((v) => {
        const im = new Image();
        im.src = `/venues/${VENUE_ICON[v]}`;
        return im.decode().then(
          () => ICON_IMG.set(v, im),
          () => {},
        );
      }),
  );
function drawIcon(g, venue, x, y, d) {
  const im = ICON_IMG.get(venue);
  g.save();
  g.beginPath();
  if (im) g.roundRect(x, y, d, d, d * 0.22);
  else g.arc(x + d / 2, y + d / 2, d / 3, 0, 7);
  g.clip();
  g.fillStyle = VENUE_COLOR[venue] || '#888';
  if (im) g.drawImage(im, x, y, d, d);
  else g.fillRect(x, y, d, d);
  g.restore();
}
/** the signal picked on its page: the sentence, its picture, and what followed the last times */
async function shareSignal() {
  const o = SIG.what,
    s = o?.s,
    pic = o?.pic;
  if (!s?.base || !pic) return dailyCard();
  await Promise.all([loadLogos([s.base]), pic.form === 'dexs' && loadIcons(pic.bars.map((b) => b.venue))]);
  const c = COINS.m.get(s.base) || {},
    F = figOf(s.base, ''),
    notes = [
      ['Open interest', usd(F?.oi)],
      ['Traded in 24h', usd(F?.vol24)],
      [
        'Funding',
        `${rate(F?.rate1h)} ${{ '8h': 'every 8 hours', yr: 'a year' }[FUNIT.u] || 'an hour'}`,
        F?.rate1h > 2.5e-5 ? '#ff9f0a' : F?.rate1h < 0 ? '#4da3ff' : '',
      ],
      ...(c.u?.volX ? [['Volume, of a usual day', INS.times(c.u.volX)]] : []),
      ['24h', pct(F?.ch24), tone(F?.ch24)],
    ];
  const what = s.detail.replace(/^./, (x) => x.toUpperCase()),
    did =
      o.note?.n > 1
        ? ` The last ${o.note.n} times, the price was up a day later ${o.note.up === o.note.n ? 'every time' : o.note.up ? `${o.note.up} times` : 'not once'}.`
        : '';
  shareCanvas(
    () =>
      shareFrame(
        signalCard(
          {
            base: s.base,
            pic,
            now: F?.px ?? o.P?.hours?.at(-1)[1],
            ch24: F?.ch24,
            after: o.note?.n > 1 ? o.note : null,
            fig: s.fig || pct(F?.ch24),
            figOf: s.short ? s.short.replace(/^./, (x) => x.toUpperCase()) : '',
            notes,
            pct,
            logo: drawLogo,
            icon: drawIcon,
            px,
          },
          tallCard(),
        ),
        s.title,
        what,
        { hero: true },
      ),
    'signal',
    `${s.title.replace(s.base, `$${s.base}`)}.${did}`,
    '/signals',
  );
}
/** who leads: the lines of the page, as a table of where each stood along the way */
async function shareLeaders() {
  const l = (SCR.rs || []).filter((c) => c.pts?.length > 4).sort((a, b) => b.pts.at(-1) - a.pts.at(-1));
  if (l.length < 3) return dailyCard();
  await loadLogos(l.map((c) => c.base));
  const span = { 7: '7 days', 30: '30 days' }[SCR.days] || '24 hours',
    at = (c, k) => c.pts[Math.round((c.pts.length - 1) * k)],
    cell = (v) => [pct(v, 1), tone(v)],
    ago = { 7: ['5 days ago', '3 days ago', 'yesterday'], 30: ['3 weeks ago', '2 weeks ago', 'last week'] }[
      SCR.days
    ] || ['18h ago', '12h ago', '6h ago'];
  const t = () =>
    tableCard(
      [['Asset', 24], ...ago.map((x) => [x, 18]), ['Now', 22]],
      l.map((c) => [[c.base], cell(at(c, 0.25)), cell(at(c, 0.5)), cell(at(c, 0.75)), cell(c.pts.at(-1))]),
      tallCard(),
      drawLogo,
    );
  shareCanvas(
    () =>
      shareFrame(
        t(),
        `${l[0].base} leads with ${pct(l[0].pts.at(-1), 1)}`,
        `the ${l.length} largest assets by open interest, each from 0% ${span} ago`,
        { hero: true },
      ),
    'leaders',
    `Over ${span}, $${l[0].base} leads with ${pct(l[0].pts.at(-1), 1)}, $${l.at(-1).base} is last with ${pct(l.at(-1).pts.at(-1), 1)}.`,
    '/signals',
  );
}
/** a weekend call: right, wrong, or null when the share opened where it had closed, for there was nothing to call. Under 0.1% nothing moved (as in stockstudies.mjs) */
const rightCall = (w) => {
    const way = (x) => (Math.abs(x) < 0.001 ? 0 : Math.sign(x));
    return way(w.was) ? way(w.said) === way(w.was) : null;
  },
  callsOf = (d) => d.weekends.filter((w) => rightCall(w) != null).length;
async function shareWeekends() {
  const d = STU.d;
  if (!d?.weekends?.length) return;
  const sm = d.summary,
    last = d.weekends[0].mon,
    n = callsOf(d),
    wk = d.weekends.filter((w) => w.mon === last).slice(0, 18);
  await loadLogos(wk.map((w) => w.base));
  // headline card: the record, then last weekend's calls
  const t = () =>
    tableCard(
      [
        ['Stock', 24],
        ['Perp said', 19],
        ['Open was', 19],
        ['Miss', 19],
        ['Right way', 19],
      ],
      wk.map((w) => {
        const ok = rightCall(w);
        return [
          [w.base],
          [pct(w.said), tone(w.said)],
          [pct(w.was), tone(w.was)],
          [pct(Math.abs(w.miss)).replace('+', '')],
          ok == null ? ['flat', '#8f8f96'] : ok ? ['yes', '#42e05e'] : ['no', '#ff5f5f'],
        ];
      }),
      tallCard(),
      drawLogo,
    );
  shareCanvas(
    () =>
      shareFrame(
        t(),
        `${Math.round(sm.rightWay * 100)}% of the time,`,
        `${n} calls · typical miss ${(sm.medianMiss * 100).toFixed(2)}% · read at 20:00 in New York the evening before · below: last weekend, ${dayName(last)}`,
        { hero: true, heroSub: 'Sunday’s perp called the open', heroCol: '#8f8f96' },
      ),
    'weekends',
    `Stock perps trade all weekend. By Sunday evening they had the direction of Monday's open right ${Math.round(sm.rightWay * 100)}% of the time (${n} calls).`,
  );
}
// ------------------------------------------------------------------ the daily card: the market today in one image
async function dailyCard() {
  const J = (u) =>
    fetch(u)
      .then((x) => x.json())
      .catch(() => null);
  const [scr, flips, big] = await Promise.all([
    J('/api/screener').then(fixScreener),
    J('/api/fundflips'),
    J('/api/whales'),
  ]);
  const { oi, vol24: vol } = headOf('');
  const coins = (scr?.rows || []).filter((c) => c.oi > 1e6 && c.ch24 != null && c.group !== 'FX');
  const up = [...coins].sort((a, b) => b.ch24 - a.ch24).slice(0, 4),
    dn = [...coins].sort((a, b) => a.ch24 - b.ch24).slice(0, 4);
  const seen = new Set(),
    near = (big?.near || [])
      .map((x) => ({ ...x, dist: x.liq / (figOf(x.base, '')?.px || NaN) - 1 }))
      .filter((x) => x.usd >= 1e6 && Number.isFinite(x.dist) && (x.side === 'long' ? x.dist < 0 : x.dist > 0))
      .sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist))
      .filter((x) => !seen.has(x.base) && seen.add(x.base))
      .slice(0, 4);
  await loadLogos(
    [...up, ...dn]
      .map((x) => x.base)
      .concat(
        (flips || []).slice(0, 4).map((f) => f.base),
        near.map((x) => x.base),
      ),
  );
  const panels = [
    ['Leading, 24h', up.map((x) => [x.base, pct(x.ch24, 1), tone(x.ch24)])],
    ['Lagging, 24h', dn.map((x) => [x.base, pct(x.ch24, 1), tone(x.ch24)])],
    [
      'Funding just flipped',
      (flips || [])
        .slice(0, 4)
        .map((f) => [f.base, f.now > 0 ? 'longs pay now' : 'shorts pay now', f.now > 0 ? '#ff9f0a' : '#4da3ff']),
    ],
    [
      'Closest to liquidation',
      near.map((x) => [
        x.base,
        `${usd(x.usd)} ${x.side}, ${Math.abs(x.dist) < 0.001 ? '<0.1' : (Math.abs(x.dist) * 100).toFixed(1)}% away`,
        x.side === 'long' ? UPC : DNC,
      ]),
    ],
  ];
  // four panels that fill the card at its real size: two by two on a wide image, one under the other on a tall one
  const draw = () => {
    const tall = SHARE.fmt === '4x5',
      W = 1472,
      H = tall ? 1608 : 562,
      cols = tall ? 1 : 2,
      gap = 24,
      gw = (W - gap * (cols - 1)) / cols,
      n = panels.length / cols,
      gh = (H - gap * (n - 1)) / n,
      u = tall ? 1.42 : 1;
    const c = document.createElement('canvas');
    c.width = W * 2;
    c.height = H * 2;
    const g = c.getContext('2d'),
      F = (px) => `500 ${px * u}px 'Instrument Sans', sans-serif`;
    g.scale(2, 2);
    g.fillStyle = '#070708';
    g.fillRect(0, 0, W, H);
    panels.forEach(([title, lines], k) => {
      const x = (k % cols) * (gw + gap),
        y = Math.floor(k / cols) * (gh + gap),
        p = 26 * u;
      g.fillStyle = 'rgba(255,255,255,.035)';
      g.beginPath();
      g.roundRect(x + 0.5, y + 0.5, gw - 1, gh - 1, 14);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.07)';
      g.stroke();
      g.fillStyle = '#9a9aa2';
      g.font = F(20);
      g.fillText(title, x + p, y + 38 * u);
      lines.forEach(([a, b, col], i) => {
        const yy = y + (90 + i * 52) * u;
        drawLogo(g, a, x + p, yy - 26 * u, 32 * u);
        g.font = F(32);
        g.fillStyle = '#ececec';
        g.fillText(a, x + p + 44 * u, yy);
        g.fillStyle = col || '#ececec';
        g.textAlign = 'right';
        g.fillText(b, x + gw - p, yy);
        g.textAlign = 'left';
        if (i) {
          g.fillStyle = 'rgba(255,255,255,.06)';
          g.fillRect(x + p, yy - 37 * u, gw - 2 * p, 1);
        }
      });
      if (!lines.length) {
        g.fillStyle = '#6a6a70';
        g.font = F(24);
        g.fillText('nothing right now', x + p, y + 90 * u);
      }
    });
    return c;
  };
  const day = new Date().toUTCString().slice(0, 16);
  const sub = `${day} · ${usd(oi)} open interest · ${usd(vol)} traded in 24h`;
  const lead = up[0] ? `$${up[0].base} ${pct(up[0].ch24, 1)}` : '';
  shareCanvas(
    () => shareFrame(draw(), 'Today on Prism', sub, { hero: true }),
    'daily',
    `Perps today: ${usd(oi)} of open interest, ${usd(vol)} traded.${lead ? ` Leading: ${lead}.` : ''}${
      flips?.length
        ? ` Funding flipped on ${flips
            .slice(0, 3)
            .map((f) => `$${f.base}`)
            .join(', ')}.`
        : ''
    }`,
  );
}
// share images get their own chart, drawn at the exact size of the card (sharp, larger type, nothing squeezed), with the
// same market, timeframe, layers, zoom, trend lines and ruler as the chart on screen
// the last 24 hours' low and high, for a chart whose own candles are longer or do not reach back that far
async function dayOf(r) {
  const d = candlesOne(
      r.k,
      await fetch(`/api/candles?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}&tf=15m&limit=120`)
        .then((x) => x.json())
        .catch(() => null),
    ),
    t = Date.now() / 1000 - 86_400,
    all = d?.candles || [],
    l = all.filter((c) => c.time >= t);
  return l.length && all[0].time <= t
    ? { lo: Math.min(...l.map((c) => c.low)), hi: Math.max(...l.map((c) => c.high)) }
    : null;
}
async function renderShareChart(src, r, tf, size) {
  const fmt = SHARE.fmt || localStorage.getItem('sl:shfmt') || '16x9',
    w = size?.w || (fmt === '4x5' ? 1472 : 1072),
    h = size?.h || (fmt === '4x5' ? 1110 : 678);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:${-w - 100}px;top:0;width:${w}px;height:${h}px;background:#000;pointer-events:none`;
  document.body.append(host);
  // cards are always black: the chart reads the dark palette while it is built, nothing on screen changes
  const root = document.documentElement,
    was = root.dataset.theme;
  root.dataset.theme = 'dark';
  let ch;
  try {
    ch = tvChart(host, { legend: null, note: null, big: true });
  } finally {
    root.dataset.theme = was;
  }
  try {
    await ch.load(src?.cur?.venue === 'all' ? allDexs(r) : r, tf);
    ch.tick(r, true); // the last price of the chart is the one written on the picture
    const liqD = mapOne(
      r.k,
      await fetch(`/api/liqmap?k=${encodeURIComponent(r.k)}&tf=${tf}`)
        .then((x) => x.json())
        .catch(() => null),
    );
    if ((LAYERS.heat || LAYERS.levels) && liqD?.cells) ch.setLiq(liqD);
    ch.setEvents(chartEvents(r));
    await new Promise((res) => setTimeout(res, 350));
    if (src?.visibleRange) ch.visibleRange = src.visibleRange;
    if (src?.rulerPts) ch.rulerPts = src.rulerPts;
    await new Promise((res) => setTimeout(res, 450));
    return { ...ch.snapshot(), range: ch.dayRange || (await dayOf(r)), liq: liqD?.top || null };
  } finally {
    ch.setRuler(false);
    ch.destroy();
    host.remove();
  }
}
// one Share button for every page: the image of the page you are on, and the day's card for the pages that have none of their own
const ownShare = () =>
  ({
    coin: COIN.base && (() => shareCoin(COIN.base)),
    chart: shareChartCard,
    carry: shareFheat,
    map: shareMap,
    predictions: !!PM.board?.picture(1, 351).length && sharePredict,
    screener: { table: shareScreen, signals: SIG.what?.s?.base && SIG.what.P && shareSignal, lead: shareLeaders }[
      SCR.tab
    ],
    stocks: STU.mode === 'wk' ? shareWeekends : STU.mode === 'list' && shareStocks,
    when: shareWhen,
    // one's own wallet is in no image and in no link
    positions: POS.wallet.a ? !isMine(POS.wallet.a) && !!POS.wallet.told() && shareWallet : !!POS.told() && shareEdge,
    flow: shareTape,
    assets: !S.open && !!CMP.told() && shareCompare,
    markets: S.kind === 'spot' && shareSpot,
  })[S.view] || null;
$('#topShare')?.addEventListener('pointerenter', (e) => {
  e.currentTarget.dataset.tip =
    ownShare() || S.open ? 'Share this page as an image' : "Share today's market as an image";
});
$('#topShare')?.addEventListener('click', () => {
  const v = S.view;
  if ((v === 'markets' || v === 'map' || v === 'assets') && S.open) {
    const r = S.rows.get(S.open);
    if (r)
      return (
        openCoin(r.base),
        whileMaking(async () => {
          for (let i = 0; i < 60 && !(COIN.base === r.base && COIN.chart); i++)
            await new Promise((z) => setTimeout(z, 100));
          await new Promise((z) => setTimeout(z, 400));
          await shareCoin(r.base);
        })
      );
  }
  whileMaking(ownShare() || dailyCard);
});
function toast(msg, ms = 2200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
  return t;
}
// an image takes a few seconds: the note stays until it is there, and a second click does not start another one
let making = false;
async function whileMaking(f) {
  if (making) return;
  making = true;
  const t = toast('Making the image…', 30_000);
  try {
    await f();
  } catch {
    toast('The image could not be made. Try again.');
  } finally {
    making = false;
    t.remove();
  }
}
/** when an image was made, printed on it. The demo says what it is: nobody must take it for the market */
const stampNow = () =>
  window.DEMO ? `DEMO, prices of ${window.DEMO}` : `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const tallCard = () => SHARE.fmt === '4x5';
async function shareFheat() {
  const d = PAYERS.told();
  if (!d.l.length) return dailyCard();
  await loadLogos(d.l.map((r) => r.base));
  const [head, rest] = payHead(d.l, $('#fdSum h1')?.textContent.replace(/\.$/, '') || 'Who pays to hold a perp');
  shareCanvas(
    () =>
      shareFrame(
        payCard(d, tallCard(), { logo: drawLogo }),
        head,
        `${rest ? `${rest} · ` : ''}what holding a $10,000 position costs a day, now`,
        { hero: true },
      ),
    'funding',
    'Who pays to hold a perp across the best DEXs',
  );
}
/** Compare: the asset picked, DEX by DEX, as the page reads it */
async function shareCompare() {
  const d = CMP.told();
  shareCanvas(
    () => {
      const n = tallCard() ? d.rows.length : Math.min(11, d.rows.length); // what the wide image has room for
      return shareFrame(
        tableCard(d.cols, d.rows.slice(0, n), tallCard()),
        d.title,
        `${d.sub}${n < d.rows.length ? `. ${n} of ${d.rows.length} shown` : ''}`,
        { hero: true },
      );
    },
    `compare-${d.base.toLowerCase()}`,
    d.title,
    '/compare',
  );
}
async function shareSpot() {
  const l = SPOTS.lines();
  if (!l.length) return dailyCard();
  await loadLogos(l.slice(0, 18).map((x) => x.base));
  const sum = l.reduce((a, x) => a + x.vol, 0),
    [x] = l;
  const t = () =>
    tableCard(
      [
        ['Asset', 24],
        ['Price', 16],
        ['24h', 13],
        ['Spot volume 24h', 17],
        ['Perp volume 24h', 17],
        ['Perp vs spot', 13],
      ],
      l.map((x) => [
        [x.base],
        [px(x.px)],
        [pct(x.ch24), tone(x.ch24)],
        [usd(x.vol)],
        [x.pvol ? usd(x.pvol) : '--'],
        [gapText(x.basis)],
      ]),
      tallCard(),
      drawLogo,
    );
  shareCanvas(
    () =>
      shareFrame(t(), 'Spot next to the perps', `${l.length} assets · ${usd(sum)} of spot in 24h · 1 bps = 0.01%`, {
        hero: true,
      }),
    'spot',
    `$${x.base}: ${usd(x.vol)} of spot and ${usd(x.pvol)} of perps traded in 24 hours.`,
    '/spot',
  );
}
/** the sentence of the page and its bars, every stock against its last close */
async function shareStocks() {
  const d = SK.b?.told();
  if (!d?.rows.length) return dailyCard();
  await loadLogos(d.rows.map((r) => r.base));
  const far = [...d.rows]
    .filter((r) => r.listed)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
    .slice(0, 3)
    .map((r) => `$${r.base} ${pct(r.v, 1)}`)
    .join(', ');
  shareCanvas(
    () =>
      shareFrame(
        stocksCard(d.rows, tallCard(), { logo: drawLogo, pct, up: UPC, dn: DNC }),
        d.title,
        `${d.text} · perps now against that close, the extremes and the largest`,
        { hero: true },
      ),
    'stocks',
    `${d.title}. ${d.text}: ${far}.`,
    '/stocks',
  );
}
async function sharePredict() {
  const now = () => PM.board?.picture(8, tallCard() ? 351 : 312) || [],
    l = now();
  if (!l.length) return dailyCard();
  await loadLogos(l.map((x) => x.base));
  // the words of the post: for the first three assets, the outcome people agree on least
  const said = l
    .slice(0, 3)
    .map((x) => {
      const r = x.ribs.reduce((a, b) => (Math.abs(b.odds - 0.5) < Math.abs(a.odds - 0.5) ? b : a));
      return `$${x.base} ${r.say} ${x.when} ${Math.round(r.odds * 100)}%`;
    })
    .join(', ');
  shareCanvas(
    () =>
      shareFrame(
        oddsCard(now(), tallCard(), { logo: drawLogo, price: px, change: pct, tone }),
        PM.board.title() || 'What people bet on',
        'the chance of each price by its date · long line = the price now, short line = yesterday · odds by Polymarket',
        { hero: true },
      ),
    'predictions',
    `Odds on Polymarket: ${said}.`,
    '/predictions',
  );
}
/** the week beside the hours */
async function shareWeek() {
  const d = WEEK?.week();
  if (!d?.days.length) return dailyCard();
  const [title, what] =
      d.page < 0
        ? [
            'The week in numbers',
            d.days.some((x) => x.ev.some((e) => e.out && e.exp))
              ? 'what came out, exp = what was expected'
              : 'what came out',
          ]
        : [d.page ? 'The week after' : 'The week ahead', 'exp = what economists expect'],
    big = d.days.flatMap((x) =>
      x.ev.filter((e) => e.impact === 'high').map((e) => `${e.title} on ${x.name.slice(0, 3)}`),
    );
  await loadLogos(d.days.flatMap((x) => x.rep));
  shareCanvas(
    () =>
      shareFrame(weekCard(d.days, tallCard(), { logo: drawLogo }), title, `${d.span} · hours in UTC · ${what}`, {
        hero: true,
      }),
    'week',
    `${title}, ${d.span}.${big.length ? ` ${big.slice(0, 3).join(', ')}.` : ''}`,
    '/when',
  );
}
/** the hours and the days of the When page, in UTC: whoever looks at a picture is anywhere */
async function shareWhen() {
  const g = WHEN.cur;
  if (!g) return dailyCard();
  const top = (l) => l.indexOf(Math.max(...l)),
    low = (l) => l.indexOf(Math.min(...l)),
    who =
      WHEN.base ||
      { Crypto: 'crypto', Stocks: 'stocks', Commodities: 'commodities', Currencies: 'currencies' }[WHEN.who],
    a = top(g.hours),
    b = low(g.hours),
    d = top(g.utc),
    hh = (h) => `${String(h).padStart(2, '0')}:00`,
    INK = {
      asia: ['Asia', '#5e8bff'],
      europe: ['Europe', '#2fb8a6'],
      us: ['US', '#f2b84b'],
      after: ['Night', '#8e8e93'],
    };
  const said = `most at ${hh(a)} UTC, ${INS.times(g.hours[a])} an average hour, least at ${hh(b)}`;
  if (WHEN.base) await loadLogos([WHEN.base]);
  shareCanvas(
    () =>
      shareFrame(
        clockCard(
          { hours: g.hours, days: [1, 2, 3, 4, 5, 6, 0].map((i) => g.utc[i]), sess: (h) => INK[WHEN.sess(h)] },
          tallCard(),
        ),
        `When ${who} ${WHEN.grammar}`,
        `${said} · ${WEEKDAY[d]} is the busiest day · a month of hours`,
        { hero: true },
      ),
    'when',
    `${WHEN.base ? `$${who}` : who[0].toUpperCase() + who.slice(1)} ${WHEN.grammar} ${said}. The busiest day is ${WEEKDAY[d]}.`,
    '/when',
  );
}
/** the wallet opened on Positions: what it holds, and its profit since its first day */
async function shareWallet() {
  const d = POS.wallet.told();
  if (!d) return dailyCard();
  await loadLogos([d.base]);
  shareCanvas(
    () =>
      shareFrame(walletCard(d, tallCard(), { logo: drawLogo, money: usd, up: UPC, dn: DNC }), d.title, d.text, {
        hero: true,
      }),
    'wallet',
    d.post,
    pathTo(d.w.a),
  );
}
/** where the large accounts are liquidated, on the asset picked on Positions */
async function shareEdge() {
  const d = POS.told();
  if (!d) return dailyCard();
  await loadLogos([d.base]);
  shareCanvas(
    () =>
      shareFrame(
        edgeCard(d, tallCard(), { logo: drawLogo, price: px, money: usd, up: UPC, dn: DNC }),
        d.title,
        d.text,
        { hero: true },
      ),
    'positions',
    d.post,
    '/positions',
  );
}
/** the sentence of the Tape, its hour and what the large orders buy and sell */
async function shareTape() {
  const d = TPG.b?.told();
  if (!d?.F.length || d.T.length < 4) return dailyCard();
  await loadLogos([...d.T.slice(0, 40).map((t) => t.base), ...d.A.slice(0, 12).map((r) => r.base)]);
  const [t] = d.T;
  shareCanvas(
    () =>
      shareFrame(
        tapeCard(d, tallCard(), { logo: drawLogo, money: usd, hm, up: UPC, dn: DNC }),
        d.title,
        `${d.text} · the bars are every trade, bought above, sold below`,
        { hero: true },
      ),
    'orders',
    `${d.title}. ${d.text}. The largest: ${usd(t.usd)} of $${t.base} ${t.side === 'buy' ? 'bought' : 'sold'}.`,
    '/tape',
  );
}
/** the sentence of the page, and its tiles; the most that can be read in that frame */
async function shareMap() {
  const k = mapPrefs.color,
    m = mapGroups(0, 'cat'),
    R = readMap(m.gl, m.shown, m.tot, k, mapPrefs.size);
  if (!R.V.length) return dailyCard();
  await loadLogos(
    [...m.shown]
      .sort((a, b) => b.v - a.v)
      .slice(0, 50)
      .map((r) => r.base),
  );
  const title = R.title.replace(/\.$/, ''),
    about =
      k === 'usual'
        ? 'each asset against its own usual day'
        : k === 'net'
          ? 'bought minus sold, the last five minutes'
          : k === 'rate1h'
            ? 'funding a year · orange: longs pay, blue: shorts do'
            : R.text.replace(/ Those that.*$/, '').replace(/\.$/, '');
  shareCanvas(
    () =>
      shareFrame(
        mapCard(mapPrefs.group === 'venue' ? mapGroups().gl : m.gl, tallCard(), {
          k,
          say: (v) => tileSay(v, k),
          logo: drawLogo,
          money: usd,
          up: k === 'rate1h' ? '#4da3ff' : UPC,
          dn: k === 'rate1h' ? '#ff9f0a' : DNC,
        }),
        title,
        `${about} · the larger the tile, the more ${R.money}`,
        { hero: true },
      ),
    'map',
    `${title}. ${usd(m.tot)} of ${R.money} in one picture.`,
    '/map',
  );
}
// liquidation map on the chart: fetched for the market and timeframe on screen, refreshed every minute
S.liq = localStorage.getItem('sl:liq') === '1';
S.compare = localStorage.getItem('sl:compare') === '1';
S.bubbles = localStorage.getItem('sl:bubbles') === '1';
async function loadLiq() {
  if (!tv.panes.length) return;
  tv.panes.forEach(paneLiq);
}
async function paneLiq(p) {
  if (!(LAYERS.heat || LAYERS.levels)) {
    p.chart.setLiq(null);
    return;
  }
  const k = p.k,
    tf = p.tf;
  const d = mapOne(
    k,
    await fetch(`/api/liqmap?k=${encodeURIComponent(k)}&tf=${tf}`)
      .then((x) => x.json())
      .catch(() => null),
  );
  if ((LAYERS.heat || LAYERS.levels) && k === p.k && tf === p.tf && tv.panes.includes(p)) p.chart.setLiq(d);
}
const flipLiq = () => {
  const on = !(LAYERS.heat || LAYERS.levels);
  setLayer('heat', on);
  setLayer('levels', on);
  syncLayerUI();
  loadLiq();
  if (on && xp.chart && S.open) liqFor(xp.chart, S.open, xp.tf);
};
setInterval(() => {
  if (S.view === 'chart' && !document.hidden && (LAYERS.heat || LAYERS.levels)) loadLiq();
}, 60_000);
$('#wlSearch').oninput = () => renderWatchlist(true);
/** A saved or shared chart whose market is no longer there: the same asset where it leads, else SOL. */
function elsewhere(k) {
  const b = String(k || '')
    .replace(/^[^:]*:/, '')
    .replace(/(\.US)?([-_]?(USDC?|USDT|PERP|SWAP))+$/i, '');
  return lead([...S.rows.values()].filter((r) => r.base === b));
}
const standIn = (k) => elsewhere(k) || S.rows.get('pacifica:SOL') || topRows()[0];
async function loadTv(force) {
  const want = S.chartSel,
    all = tv.nextAll;
  delete tv.nextAll;
  ensureTv();
  if (!tv.panes.length) {
    setPanes(want, all);
    return;
  }
  const p = tv.panes[tv.active],
    r = S.rows.get(want) || (want ? standIn(want) : S.rows.get(p.k) || topRows()[0]);
  if (!r || (!force && p.loaded === r.k && p.tf === S.tf)) return;
  if (p.k !== r.k || p.tf !== S.tf) p.z = null;
  p.all = all ?? (p.k === r.k && p.all);
  p.k = r.k;
  p.tf = S.tf;
  savePanes();
  activate(tv.active, true);
  await loadPane(p);
}
function applyCompare() {
  for (const p of tv.panes) {
    const r = S.rows.get(p.k);
    if (r) p.chart.overlay(S.compare ? oiRows().filter((x) => x.base === r.base && x.k !== r.k) : []);
  }
}
function chartFrame() {
  if (!tv.chart) return;
  const r = S.rows.get(S.chartSel);
  for (const p of tv.panes) {
    const x = dirty.rows.has(p.k) && S.rows.get(p.k);
    if (x) p.chart.tick(x);
    if (p.all) p.chart.tickAll(chartRow);
  }
  if (r && dirty.rows.has(r.k)) {
    document.title = `${r.base} ${px(r.mid)} · Prism`;
    const put = (has, text) => (has != null && Number.isFinite(has) ? `<span>${text}</span>` : ''); // a figure the venue does not give is left out
    $('#tvFoot').innerHTML =
      (tv.panes[tv.active]?.all ? `<span>${esc(VN(r.venue))}</span>` : '') +
      put(r.bid, `Bid <b>${pxOf(r.k, r.bid)}</b> · Ask <b>${pxOf(r.k, r.ask)}</b>`) +
      put(r.spread, `Spread <b>${spr(r.spread)} bps</b>`) +
      put(r.basis, `Basis <b>${gapText(r.basis)}</b>`) +
      put(r.rate1h, `${isBorrow(r) ? 'Borrow' : 'Funding'} <b>${rate(r.rate1h)}</b>${FUNIT_LABEL[FUNIT.u]}`) +
      put(r.oi, `OI <b>${usd(r.oi)}</b>`) +
      put(r.vol24, `Volume 24h <b>${usd(r.vol24)}</b>`) +
      (tv.panes.length > 1 ? '<span class="grow"></span><span>Click a chart to make it the active one</span>' : '');
  }
  for (const k of dirty.rows) {
    const x = S.rows.get(k);
    if (x) for (const p of tv.panes) p.chart.overlayTick(x);
  }
  if (dirty.book && !(r && BOOKS.chart(r, $('#tvBook'), $('#tvDepth'))))
    renderBookInto(
      $('#tvBook'),
      S.books.get(S.chartSel),
      BOOKS.rows($('#tvBook')),
      null,
      $('#tvDepth'),
      r,
      BOOKS.step(r, S.books.get(S.chartSel)),
    );
  if (dirty.trades && NEWS.low === 'trades') {
    const all = r && BOOKS.all(r);
    renderTradesInto($('#tvTrades'), all ? tradesAll(r.base) : tradesFor(S.chartSel, 3000), r, $('#tvTradeMeta'), all);
  }
  renderWatchlist(false);
}
// One line per coin, on the venue you are charting when the coin trades there, else on the order book with the most open interest.
// `more` holds the coin's other venues: for the coin on the chart, and for a search that leaves three coins or fewer.
const openSize = (r) => r.oi || r.vol24 / 1e3 || 0;
function chartCoins(text, kind) {
  const by = new Map(),
    cur = S.rows.get(S.chartSel),
    first = (r) => (r === cur ? 3 : r.venue === cur?.venue ? 2 : venueMeta(r.venue)?.covers?.book ? 1 : 0);
  for (const r of oiRows())
    if ((!kind || r.group === kind) && matches(r, text)) {
      const rs = by.get(r.base);
      if (rs) rs.push(r);
      else by.set(r.base, [r]);
    }
  const few = !!text?.trim() && by.size <= 3;
  return [...by.values()]
    .map((rs) => {
      rs.sort((a, b) => first(b) - first(a) || openSize(b) - openSize(a));
      return { r: rs[0], more: few || rs[0] === cur ? rs.slice(1) : [], size: rs.reduce((n, r) => n + openSize(r), 0) };
    })
    .sort((a, b) => FAV.has(b.r.base) - FAV.has(a.r.base) || b.size - a.size);
}
const venueGap = (r, head, unit = ' bps') => {
  const d = gapBy(r, head);
  return `<span${d?.far ? ' class="far"' : ''}${d?.tip ? ` data-tip="${esc(d.tip)}"` : ''}>${gapText(d?.g, unit)}</span>`;
};
// The assets beside a chart, the largest first. Beside the large chart a row is a market and a click charts it; beside the page of an asset a click opens
// that asset's page. Each DEX's own price of the asset on the chart stood under this list until 30 December 2026: a second list in the same column read as
// clutter, and those prices are on the asset's page, in "Where it trades" and "On each DEX"
let wlOf = 0,
  crOf = 0; // how many markets each list was drawn from: the others arrive a moment after those of Solana
const listRow = (r, on) =>
    `<div class="wl-row${on ? ' on' : ''}" data-k="${esc(r.k)}" data-coin="${esc(r.base)}"><span class="mks">${mk(r, { name: false })}${star(r.base)}</span><span class="px"><b>${px(r.mid)}</b><span class="${cls(r.ch24, 1)}">${pct(r.ch24, 1)}</span></span></div>`,
  listTick = (body) => {
    for (const el of body.children) {
      if (!dirty.rows.has(el.dataset.k)) continue;
      const r = S.rows.get(el.dataset.k);
      if (!r) continue;
      const [p, c] = el.querySelector('.px').children;
      p.textContent = px(r.mid);
      c.textContent = pct(r.ch24, 1);
      c.className = cls(r.ch24, 1);
    }
  };
function renderWatchlist(full) {
  const body = $('#wlBody');
  if (full || wlOf !== S.rows.size || !body.children.length) {
    wlOf = S.rows.size;
    body.innerHTML =
      chartCoins($('#wlSearch').value)
        .map(({ r }) => listRow(r, r.k === S.chartSel))
        .join('') || '<div class="note">No market matches this search.</div>';
    return;
  }
  listTick(body);
}
/** the same list beside the page of an asset, in a window wide enough for it */
function renderCoinRail(full) {
  const body = $('#crBody');
  if (!body.offsetParent) return; // a narrow window, or the list put away
  if (full || crOf !== S.rows.size || !body.children.length) {
    crOf = S.rows.size;
    body.innerHTML =
      chartCoins($('#crSearch').value)
        .map(({ r }) => listRow(r, r.base === COIN.base))
        .join('') || '<div class="note">No asset matches this search.</div>';
    body.querySelector('.wl-row.on')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  listTick(body);
}

// The active pane's market picker stays available in chart-only Fit, with asset-kind filters and search.
const CHART_KINDS = [
  ['', 'All'],
  ['Crypto', 'Crypto'],
  ['Stocks', 'Stocks'],
  ['Commodities', 'Commodities'],
  ['FX', 'FX'],
];
let chartKind = localStorage.getItem('sl:chartKind') || '';
function renderMarketPicker() {
  const kinds = $('#tvKinds'),
    list = $('#tvMarketList');
  if (!kinds || !list) return;
  kinds.innerHTML = CHART_KINDS.map(
    ([k, label]) => `<button type="button" data-kind="${k}" class="${chartKind === k ? 'on' : ''}">${label}</button>`,
  ).join('');
  const coins = chartCoins($('#tvMarketSearch').value, chartKind).slice(0, 100);
  list.innerHTML =
    coins
      .map(
        ({ r, more }) =>
          `<button class="tv-pick${r.k === S.chartSel && !tv.panes[tv.active]?.all ? ' on' : ''}" type="button" data-k="${esc(r.k)}">${mk(r, { name: false })}<span class="pick-px"><b>${px(r.mid)}</b><span class="${cls(r.ch24, 1)}">${pct(r.ch24, 1)}</span></span></button>` +
          (more.length
            ? `<button class="tv-pick sub${r.k === S.chartSel && tv.panes[tv.active]?.all ? ' on' : ''}" type="button" data-all data-k="${esc(r.k)}">All DEXs<span>Volume-weighted candles</span></button>`
            : '') +
          more
            .map(
              (x) =>
                `<button class="tv-pick sub" type="button" data-k="${esc(x.k)}"><span class="mks">${vdot(x.venue)}${VN(x.venue)}</span><span class="pick-px"><b>${px(priceBy(x, r))}</b>${venueGap(x, r)}</span></button>`,
            )
            .join(''),
      )
      .join('') || '<div class="tv-pick-empty">No market matches this search.</div>';
}
function marketPickerOpen(open = true) {
  const box = $('#tvMarket'),
    button = $('#tvMarketBtn');
  if (!box) return;
  box.classList.toggle('open', open);
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    renderMarketPicker();
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#tvMarketSearch').focus(), 0);
  }
}
function pickChartMarket(k, all = false) {
  if (!S.rows.has(k)) return;
  tv.nextAll = all;
  S.chartSel = k;
  marketPickerOpen(false);
  loadTv(true);
}
$('#tvMarketBtn').onclick = (e) => {
  e.stopPropagation();
  marketPickerOpen(!$('#tvMarket').classList.contains('open'));
};
$('#tvMarketSearch').oninput = renderMarketPicker;
$('#tvMarketForm').onsubmit = (e) => {
  e.preventDefault();
  const first = $('#tvMarketList [data-k]');
  if (first) pickChartMarket(first.dataset.k);
};
$('#tvKinds').onclick = (e) => {
  const b = e.target.closest('[data-kind]');
  if (!b) return;
  e.stopPropagation();
  chartKind = b.dataset.kind;
  localStorage.setItem('sl:chartKind', chartKind);
  renderMarketPicker();
};
$('#tvMarketList').onclick = (e) => {
  const b = e.target.closest('[data-k]');
  if (b) pickChartMarket(b.dataset.k, b.hasAttribute('data-all'));
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('#tvMarket')) marketPickerOpen(false);
});

// ---------- headlines: beside the chart, under the order book, and on the asset's page ----------
// The server reads those of the largest assets ahead of time, so the list is there when the asset is. Each one says what the price did since.
const NEWS = {
  cache: new Map(),
  asked: new Map(),
  bars: new Map(),
  low: UI.low === 'news' ? 'news' : 'trades',
  all: false,
};
const newsAge = (t) => {
  const m = Math.max(1, Math.round((Date.now() - t) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
/** asks for the headlines of an asset ('' for the feed of the largest ones), at most every two minutes; done() when they are here */
async function newsOf(base, done) {
  const h = NEWS.cache.get(base),
    t = NEWS.asked.get(base) || 0;
  if (Date.now() - t < (h ? 120_000 : 9000)) return;
  NEWS.asked.set(base, Date.now());
  const d = await fetch(base ? `/api/news?base=${encodeURIComponent(base)}` : '/api/news?all=1')
    .then((x) => x.json())
    .catch(() => null);
  if (!d?.articles) return done?.();
  NEWS.cache.set(base, { at: Date.now(), d });
  if (d.fresh === false)
    setTimeout(() => {
      NEWS.asked.set(base, 0);
      newsOf(base, done);
    }, 3500);
  done?.(); // an old list was shown while the server reads a new one
}
/** one headline: the title, when, who says it, and the asset's move since it came out; the hour after it instead, when that hour moved far */
function newsRow({ a, hour, big }, i, base) {
  const b = a.base || base,
    now = figOf(b, '')?.px,
    mv = a.px && now ? now / a.px - 1 : null,
    said = big
      ? `<em class="${cls(hour, 1)}" data-tip="${esc(b)} in the hour after it came out">${pct(hour, 1)}<small>in the hour after</small></em>`
      : mv == null
        ? ''
        : `<em class="${cls(mv, 1)}" data-tip="${esc(b)} since it came out: ${px(a.px)} to ${px(now)}">${pct(mv, 1)}<small>since</small></em>`;
  return `<a class="nw-r" data-i="${i}" data-t="${a.at}" href="${esc(a.url)}" target="_blank" rel="noopener">${a.base ? coinMark(a.base) : ''}<b>${esc(a.title)}</b><span><i>${newsAge(a.at)}</i><q>${esc(a.domain || '')}</q>${said}</span></a>`;
}
/** the price while these headlines came out, asked once a minute; done() when it is here */
function newsBars(r, list, done) {
  const R = reach(list),
    id = `${r.k}|${R.tf}`,
    h = NEWS.bars.get(id) || { asked: 0, bars: null };
  if (Date.now() - h.asked > 60_000) {
    h.asked = Date.now();
    NEWS.bars.set(id, h);
    fetch(`/api/candles?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}&tf=${R.tf}&limit=${R.limit}`)
      .then((x) => x.json())
      .then((d) => {
        const l = candlesOne(r.k, d)?.candles;
        if (!l?.length) return;
        h.bars = l;
        h.at = Date.now();
        done?.();
      })
      .catch(() => {});
  }
  return { ...R, ...h };
}
/** r: the market whose price is drawn over the list, none for the feed of every asset · all: every headline of the line, when the list shows only the first of them */
function newsInto(el, list, base, r, done, all = list) {
  const P = r && all.length > 1 ? newsBars(r, all, done) : null,
    sig = `${base}|${list.map((a) => a.url).join()}|${P?.at || 0}|${el.clientWidth}`;
  if (el._sig === sig && (Date.now() - el._at < 15_000 || el.matches(':hover'))) return;
  el._sig = sig;
  el._at = Date.now();
  const F = followed(all, P?.bars),
    wide = el.clientWidth > 600,
    low = !wide && el.clientHeight < 240, // a short list: the line takes less of it, and leaves with the scroll
    line = P?.bars
      ? priceLine(F, P.bars, { w: el.clientWidth - (wide ? 32 : 24), h: wide ? 96 : low ? 40 : 60, from: P.from })
      : '';
  putIn(
    el,
    `${line ? `<div class="nw-p${low ? ' low' : ''}">${line}<span><i>${Math.round((Date.now() - P.from) / 3600000)}h ago</i><i>a dot is a headline</i><i>now</i></span></div>` : ''}${F.slice(
      0,
      list.length,
    )
      .map((f, i) => newsRow(f, i, base))
      .join(
        '',
      )}<p class="nw-by">Found by Google News and <a href="https://www.gdeltproject.org/" target="_blank" rel="noopener">GDELT</a></p>`,
  );
}
// a headline pointed at shows its dot on the line, and its moment on the chart; a dot shows its headline
for (const el of [$('#tvNewsList'), $('#coinNewsList')]) {
  const show = (i, from) => {
    if (el._i === i) return;
    el._i = i;
    for (const x of el.querySelectorAll('[data-i]')) x.classList.toggle('hot', i != null && x.dataset.i === i);
    const row = i == null ? null : el.querySelector(`.nw-r[data-i="${i}"]`);
    if (from === 'g' && row && el.scrollHeight > el.clientHeight)
      el.scrollTop +=
        row.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        (el.querySelector('.nw-p')?.offsetHeight || 0);
    if (el.id === 'tvNewsList' && !NEWS.all) tv.panes[tv.active]?.chart.crossAt(row ? row.dataset.t / 1000 : null);
  };
  el.addEventListener('pointerover', (e) => {
    const x = e.target.closest('[data-i]');
    show(x?.dataset.i ?? null, x?.tagName);
  });
  el.addEventListener('pointerleave', () => show(null));
}
const newsNote = (base, d) => (d ? `No headline about ${esc(base)} in the last four days.` : 'Reading the headlines…');
const recentNews = (base) =>
  (NEWS.cache.get(base)?.d.articles || []).filter((a) => Date.now() - a.at < 12 * 3600_000).length;
function renderLow() {
  const r = activeChartRow(),
    base = NEWS.all ? '' : r?.base,
    on = NEWS.low === 'news',
    list = $('#tvNewsList');
  $('#tvTrades').hidden = on;
  list.hidden = !on;
  $$('#tvLow [data-low]').forEach((b) => {
    const x = b.dataset.low === NEWS.low;
    b.classList.toggle('on', x);
    b.setAttribute('aria-pressed', String(x));
  });
  if (r) putIn($('#tvNewsN'), recentNews(r.base) ? String(recentNews(r.base)) : '');
  if (!on || !r) return;
  putIn(
    $('#tvTradeMeta'),
    `<span class="seg small" role="group" aria-label="Whose headlines"><button type="button" data-nw="" class="${NEWS.all ? '' : 'on'}">${esc(r.base)}</button><button type="button" data-nw="1" class="${NEWS.all ? 'on' : ''}">All</button></span>`,
  );
  const d = NEWS.cache.get(base)?.d;
  if (d?.articles.length) newsInto(list, d.articles, base, base && r, renderLow);
  else {
    list._sig = '';
    putIn(list, `<div class="note">${d && !base ? 'No headline yet.' : newsNote(base, d)}</div>`);
  }
}
const loadNews = () => {
  const r = activeChartRow();
  if (!r) return;
  newsOf(r.base, renderLow);
  if (NEWS.all) newsOf('', renderLow);
  renderLow();
};
const activeChartRow = () => S.rows.get(tv.panes[tv.active]?.k || S.chartSel);
function lowTab(t) {
  NEWS.low = t;
  keepUI('low', t);
  if (t === 'trades') {
    $('#tvTradeMeta')._h = null;
    $('#tvTradeMeta').textContent = '';
    dirty.trades = true;
    schedule();
  } else if ($('.tv').classList.contains('fit-only') || getComputedStyle($('.tv-side')).display === 'none') peek(true);
  loadNews();
}
$('#tvLow').onclick = (e) => {
  const b = e.target.closest('[data-low]');
  if (b) lowTab(b.dataset.low);
};
$('#tvTradeMeta').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nw]');
  if (!b) return;
  NEWS.all = !!b.dataset.nw;
  loadNews();
});
setInterval(() => {
  if (S.view === 'chart' && !document.hidden) loadNews();
}, 15_000);
/** the side column over the chart, where there is no room for it beside: charts only, a narrow window */
function peek(on = !$('.tv').classList.contains('peek')) {
  if (on && S.deep && innerWidth <= 1180) DEEP.open(false);
  $('.tv').classList.toggle('peek', on);
  $('#tvPeek').setAttribute('aria-expanded', String(on));
  Object.assign(dirty, { book: true, trades: true });
  schedule();
}
$('#tvPeek').onclick = () => peek();
// the list of markets can be put away: the chart takes its place, and the name above the chart still picks a market
function listShown(on) {
  $('.tv').classList.toggle('nolist', !on);
  $('#view-coin').classList.toggle('norail', !on); // one setting for the list beside the large chart and beside the page of an asset
  keepUI('list', on);
  $('#wlShow').hidden = on;
  $('#crShow').hidden = on;
  if (on) renderCoinRail(true);
}
$('#wlHide').innerHTML = ic('right');
$('#wlHide').onclick = () => listShown(false);
$('#crHide').innerHTML = ic('right');
$('#crHide').onclick = () => listShown(false);
$('.coin-hero').prepend(
  Object.assign(document.createElement('button'), {
    type: 'button',
    id: 'crShow',
    className: 'iconbtn',
    hidden: true,
    ariaLabel: 'Show the list of assets',
    innerHTML: ic('menu'),
    onclick: () => listShown(true),
  }),
);
$('#crSearch').oninput = () => renderCoinRail(true);
$('#crBody').onclick = (e) => {
  const row = e.target.closest('.wl-row');
  if (row && row.dataset.coin !== COIN.base) openCoin(row.dataset.coin);
};
// back from the large chart to the page of its asset, where "Chart" in the menu opens again from then on
$('#tvOverview').onclick = () => {
  const b = S.rows.get(S.chartSel)?.base;
  if (!b) return;
  keepUI('chart', 'asset');
  openCoin(b);
};
$('.tv-bar').prepend(
  Object.assign(document.createElement('button'), {
    type: 'button',
    id: 'wlShow',
    className: 'iconbtn',
    hidden: true,
    innerHTML: ic('menu'),
    onclick: () => {
      listShown(true);
      if (getComputedStyle($('.wl')).display === 'none') {
        DEEP.open(false);
        peek(false);
      }
    },
  }),
);
$('#wlShow').setAttribute('aria-label', 'Show the list of markets');
$('#wlShow').dataset.tip = 'Show the list of markets';
if (UI.list === false) listShown(false);

// ------------------------------------------------------------------ prediction markets: their own page
// Polymarket, read by the server: the questions every few minutes, their odds and the bets every few seconds while this page is open. predict.js draws them
const PM = {
  f: localStorage.getItem('sl:pmf') || '',
  read: 0,
  empty: 0,
  since: 0,
  last: null,
  timer: null,
  board: null,
  names: new Map(),
};
$$('#pmGroup button').forEach((x) => x.classList.toggle('on', x.dataset.v === PM.f));
const pmPrice = (base) => {
  const rs = base ? coinRows(base) : [];
  if (!rs.length) return null;
  const m = rs
      .map((r) => r.mid)
      .filter((x) => x > 0)
      .sort((a, b) => a - b),
    oi = rs.reduce((a, r) => a + (r.oi || 0), 0);
  return m.length
    ? {
        px: m[m.length >> 1],
        ch: oi ? rs.reduce((a, r) => a + (r.ch24 || 0) * (r.oi || 0), 0) / oi : null,
        name: rs[0].name,
      }
    : null;
};
/** the asset a question is about, when it is traded here: the ticker between brackets, else a word that is its name */
const pmNamed = (t) => {
  if (!PM.names.has(t)) {
    const w =
        t.match(/\(([A-Z0-9]{1,7})\)/)?.[1] || t.split(/[^A-Za-z0-9&]+/).find((w) => w.length > 3 && coinNamed(w)),
      b = w && coinNamed(w);
    if (!settled()) return b || null;
    PM.names.set(t, b || null);
  }
  return PM.names.get(t);
};
const pmBoard = () =>
  (PM.board ||= createPredictions($('#pmBody'), {
    band: $('#pmSum'),
    price: pmPrice,
    group: (b) => coinRows(b)[0]?.group,
    named: pmNamed,
    icon: (n) => ic(n),
    go: (slug) => `/go/polymarket?sym=${encodeURIComponent(slug)}`,
    logo: (b) => {
      const r = coinRows(b)[0];
      return r ? logo(r) : '';
    },
    sortHead,
    sortMark,
    sortBy,
    sort: UI.pmsort,
    inks: () => ({ up: cv('--up'), dn: cv('--dn'), mid: cv('--muted') }),
    week: (id) =>
      fetch(`/api/predictions/week?id=${encodeURIComponent(id)}`)
        .then((x) => x.json())
        .then((x) => x.h),
    past: async (base) => {
      const r = figOf(base, '')?.L || coinRows(base)[0];
      if (!r) return [];
      const l = await fetch(`/api/candles?venue=${r.venue}&sym=${encodeURIComponent(r.sym)}&tf=1h&limit=168`).then(
        (x) => x.json(),
      );
      return (Array.isArray(l) ? l : l.candles || l.bars || [])
        .map((b) => [b.time * 1000, b.close])
        .filter((b) => b[1] > 0);
    },
    pick: UI.pmPick,
    keep: (p) => keepUI('pmPick', p),
  }));
async function pmRead(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw Error('Polymarket unavailable');
  return r.json();
}
async function loadPredictions() {
  clearTimeout(PM.timer);
  if (S.view !== 'predictions') return;
  const B = pmBoard();
  let wait = 4000;
  try {
    if (document.hidden) wait = 1500;
    else {
      const l = PM.read ? await pmRead(`/api/predictions/live?since=${PM.since}`) : null;
      if (!l || l.q !== PM.read) {
        const d = await pmRead('/api/predictions');
        PM.read = d.at;
        PM.since = l?.at || d.now || Date.now();
        if (!d.at) wait = 2500;
        PM.last = d;
        B.filter(PM.f, $('#pmSearch').value.trim().toLowerCase());
        B.set(d);
        if (!d.at && ++PM.empty >= 4) B.unavailable();
        if (d.at) PM.empty = 0;
      } else {
        PM.since = l.at;
        B.live(l);
      }
    }
  } catch {
    B.unavailable();
    wait = 8000;
  }
  clearTimeout(PM.timer);
  if (!window.DEMO || !PM.read) PM.timer = setTimeout(loadPredictions, wait);
}
const renderPredictions = () => {
  PM.names.clear();
  if (PM.last) pmBoard().set(PM.last);
};
setInterval(() => {
  if (S.view === 'predictions' && !document.hidden) PM.board?.tick();
}, 1000);
$('#pmGroup')?.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  PM.f = b.dataset.v;
  localStorage.setItem('sl:pmf', PM.f);
  pmBoard().filter(PM.f, $('#pmSearch').value.trim().toLowerCase());
});
$('#pmSearch')?.addEventListener('input', (e) => pmBoard().filter(PM.f, e.target.value.trim().toLowerCase()));
function openChart(k, all = false) {
  tv.nextAll = all;
  S.chartSel = k;
  setView('chart');
}
/** "Chart" in the menu is one asset: its chart with everything the DEXs say about it, the page a click on an asset opens anywhere.
 *  The large chart, with the order book and the trades beside it and up to four charts at once, is one click further (Full chart).
 *  It opens first again when that is where one left it */
function openAsset() {
  const base = COIN.last || S.rows.get(S.chartSel)?.base || localStorage.getItem('sl:lastCoin') || 'BTC';
  if (UI.chart === 'full' || !coinRows(base).length) return setView('chart');
  openCoin(base);
}
/** a page by its name in the menu */
const goView = (v) => (v === 'chart' ? openAsset() : setView(v));
// every venue's order book as one: the coin page's picture and trade cost, and "All venues" on Chart
const SPOTS = createSpot({
  perpsOf,
  S,
  $,
  esc,
  VN,
  vdot,
  figOf,
  openCoin: (b) => openCoin(b),
  putRows,
  sortHead,
  sortMark,
  sortBy,
  UI,
  mcap: (b) => S.refs?.coins?.[b]?.cg,
  pass: (r) =>
    (!S.group || (S.group === '*' ? FAV.has(r.base) : r.group === S.group)) &&
    (!S.cat || r.cat === S.cat) &&
    matches({ ...r, venue: '', sym: r.base }, S.q),
  name: (L) => `<span class="mks">${mk(L, { venue: false })}${kindTag(L)}${star(L.base)}</span>`,
  spark: (b, v) => {
    const l = sparkOf(b).s24;
    return l?.length > 1 ? sparkSVG(l, 52, 20, v) : '';
  },
});
SPOTS.onFirst = () => buildCats();
const BOOKS = createBooks({
  S,
  VN,
  vdot,
  far: (r) => farOf(r),
  coinRows: (b) => coinRows(b),
  venueMeta,
  isBorrow,
  css: (n) => cv(n),
  UI,
  keepUI,
  fee: feeOf,
  ownFee,
  setFee: (t) => setFee(t),
  openChart: (k) => openChart(k),
  openDeep: (k) => {
    openChart(k);
    DEEP.open(true);
  },
  focus: () => sendFocus(),
});
// a click on the order book: how deep each venue is, ranked
const DEEP = createDeep({
  S,
  VN,
  vdot,
  css: (n) => cv(n),
  UI,
  keepUI,
  books: BOOKS,
  row: () => activeChartRow(),
  pick: (k) => pickChartMarket(k),
  moved: () => {
    if (S.deep && innerWidth <= 1180) peek(false);
    S.repaintBook?.();
    sendFocus();
  },
}); // a narrow window has room for one of the two
setInterval(() => {
  if (S.view === 'chart' && S.deep && !document.hidden && !S.paused) DEEP.paint();
}, 350);
$('#tvDeepBtn').onclick = () => DEEP.toggle();
$('#tvDepth').onclick = () => DEEP.toggle();
$('#tvBook').addEventListener('click', () => {
  if (!getSelection().toString()) DEEP.toggle();
});
// ------------------------------------------------------------------ chart layers and the ruler, the same on every chart
const LAYER_DEFS = [
  ['Your wallets', [['mine', 'Your positions', 'their entry and their liquidation']]],
  ['Whales', [['waits', 'Whale orders', 'large buy and sell orders not filled yet, on Hyperliquid']]],
  [
    'Liquidations',
    [
      ['heat', 'Heatmap', 'estimated, on candles under 12 hours'],
      ['smooth', 'Blurred heatmap'],
      ['levels', 'Bars on the right edge', 'estimated, every open position'],
      ['topliq', 'Bars of the large accounts', 'their real prices, $500K and more on Hyperliquid'],
    ],
  ],
  [
    'Levels and times',
    [
      ['keylv', 'Key levels', 'high and low of yesterday and last week, today’s open'],
      ['events', 'Economic events'],
      ['hours', 'Market hours', 'on stocks and FX'],
    ],
  ],
  [
    'Text on the chart',
    [
      ['legend', 'Prices and indicators'],
      ['legLiq', 'Largest liquidation levels'],
    ],
  ],
];
const indSaved = () =>
  new Set(
    stored(
      'ind',
      INDICATORS.filter((i) => i.on).map((i) => i.id),
    ),
  );
const layerOn = (k) => (k === 'vp' || k === 'vol' ? indSaved().has(k) : !!LAYERS[k]);
// everything a chart can show, in one menu: indicators on the left, what comes from the market on the right. Drawn again each time it opens: colours follow the theme
const lookMenu = () => {
  const saved = indSaved(),
    all = (S.view === 'coin' ? COIN.chart : tv.chart)?.cur?.venue === 'all',
    rows = (under) =>
      INDICATORS.filter((i) => !!i.under === under)
        .map((i) => {
          const note = all && i.id === 'oi' ? 'hourly dollars across recorded DEXs' : i.note;
          return tickRow(`data-ind="${i.id}"`, saved.has(i.id), i.label, note, indColor(i.id));
        })
        .join('');
  return `<div><div class="mnh">On the price</div>${rows(false)}<div class="mnh">Under the chart</div>${rows(true)}</div><div>${LAYER_DEFS.map(([g, list]) => `<div class="mnh">${g}</div>${list.map(([k, l, note]) => tickRow(`data-layer="${k}"`, layerOn(k), l, note)).join('')}`).join('')}</div>`;
};
const layerTools = () =>
  `<div class="dd layersDD"><button class="pillbtn tb" aria-haspopup="true" aria-expanded="false" data-tip="What the chart shows">${ic('ind')}<span>Indicators</span></button><div class="dd-menu look"></div></div><div class="dd drawDD toolset"><button class="pillbtn tb" aria-haspopup="true" aria-expanded="false" data-tip="Ruler and lines">${ic('pencil')}<span>Draw</span></button><div class="dd-menu"><button type="button" class="rulerBtn">${ic('ruler')}<span>Ruler<small>drag: move, bars and time</small></span><kbd>R</kbd></button><button type="button" class="drawBtn">${ic('line')}<span>Trend line<small>drag: kept on this market</small></span><kbd>D</kbd></button><button type="button" class="hlineBtn">${ic('hline')}<span>Price line<small>point at the chart, then the key</small></span><kbd>H</kbd></button><button type="button" class="clearDrawBtn">${ic('trash')}<span>Clear the lines</span></button></div></div>`;
function syncLayerUI() {
  $$('[data-layer]').forEach((i) => {
    i.checked = layerOn(i.dataset.layer);
  });
  $$('.rulerBtn').forEach((b) => b.classList.toggle('on', rulerOn()));
  $$('.drawBtn').forEach((b) => b.classList.toggle('on', drawOn()));
  const t = rulerOn() ? 'Ruler' : drawOn() ? 'Trend line' : '';
  $$('.drawDD > button').forEach((b) => {
    b.classList.toggle('on', !!t);
    b.querySelector('span').textContent = t || 'Draw';
  });
}
document.addEventListener('click', (e) => {
  const dd = e.target.closest('.layersDD > button, .drawDD > button');
  if (dd) {
    e.stopPropagation();
    const box = dd.parentElement;
    $$('.layersDD, .drawDD').forEach((x) => {
      if (x !== box) x.classList.remove('open');
    });
    if (box.classList.contains('layersDD')) box.querySelector('.dd-menu').innerHTML = lookMenu();
    menuFlip(box);
    syncLayerUI();
    return;
  }
  if (!e.target.closest('.layersDD, .drawDD') || e.target.closest('.drawDD .dd-menu'))
    $$('.layersDD, .drawDD').forEach((x) => x.classList.remove('open'));
  if (e.target.closest('.hlineBtn')) toast('Point at the chart, then press H');
  if (e.target.closest('.rulerBtn')) {
    setRulerAll(!rulerOn());
    syncLayerUI();
  }
  if (e.target.closest('.drawBtn')) {
    setDrawAll(!drawOn());
    syncLayerUI();
  }
  if (e.target.closest('.clearDrawBtn')) {
    const box = e.target.closest('.xp') ? xp.chart : e.target.closest('#view-coin') ? COIN.chart : tv.chart;
    undoLines(box, () => box.clearLines(), 'Lines cleared');
    box?.clearRuler?.();
  }
});
document.addEventListener('change', (e) => {
  const n = e.target.closest('[data-ind]');
  if (n) return setIndAll($$('[data-ind]:checked', n.closest('.dd-menu')).map((x) => x.dataset.ind));
  const i = e.target.closest('[data-layer]');
  if (!i) return;
  setLayer(i.dataset.layer, i.checked);
  syncLayerUI();
  if (i.dataset.layer === 'topliq') realAll();
  if (i.dataset.layer === 'waits') waitsAll();
  if ((i.dataset.layer === 'heat' || i.dataset.layer === 'levels') && i.checked) {
    loadLiq();
    if (xp.chart && S.open) liqFor(xp.chart, S.open, xp.tf);
  }
});
$('#tvTools').innerHTML = layerTools();
window.addEventListener('prism:tool', syncLayerUI); // a tool switched itself off after one use
// the estimated liquidation map for any chart (fetched when either liquidation layer is on)
async function liqFor(ch, k, tf) {
  if (!ch || !(LAYERS.heat || LAYERS.levels)) return;
  const d = mapOne(
    k,
    await fetch(`/api/liqmap?k=${encodeURIComponent(k)}&tf=${tf}`)
      .then((x) => x.json())
      .catch(() => null),
  );
  if (d?.cells && ch.cur?.k === k && ch.tf === tf) ch.setLiq(d);
}
// ------------------------------------------------------------------ coin page: one coin across every venue, at /coin/BASE
const COIN = { tf: localStorage.getItem('sl:ctf') || '1h', base: null, chart: null, liq: null, timer: null, tt: null };
/** a row on any page opens its coin's page; back returns to where you were */
function coinOf(k) {
  const b = S.rows.get(k)?.base || S.trades.find((t) => `${t.venue}:${t.sym}` === k)?.base;
  if (b) openCoin(b);
}
function openCoin(base) {
  // the same coin page again (a refresh, a deep link) keeps its entry; another coin is a new one
  const same = location.pathname === `/coin/${encodeURIComponent(base)}`,
    was = NAV.restoring;
  if (same) NAV.restoring = true;
  const other = COIN.base !== base;
  COIN.base = base;
  COIN.last = base; // the asset last looked at, here or on the large chart: "Chart" in the menu opens it again
  localStorage.setItem('sl:lastCoin', base);
  setView('coin');
  if (other) $('.coin-page').scrollTop = 0;
  NAV.restoring = was;
  history.replaceState(null, '', `/coin/${encodeURIComponent(base)}${location.search}`);
  localStorage.setItem('sl:lastView', `coin/${base}`); // replaces the /coin entry setView just added
  COIN.chart ??= makeCoinChart();
  if (other) {
    COIN.liq = null;
    COIN.src = null;
    COIN.selected = '';
    COIN.covered = null;
    BOOKS.open(base);
    sendFocus();
    $$('#crBody .wl-row').forEach((el) => el.classList.toggle('on', el.dataset.coin === base));
    $('#crBody .wl-row.on')?.scrollIntoView({ block: 'nearest' });
  }
  const top = coinRows(base)[0];
  if (!top) return;
  loadCoinChart(base);
  loadCoins();
  if (top.group === 'Stocks') {
    if (Date.now() - STK.at > 60_000) loadStocks();
    loadShare();
  }
  renderCoin();
  clearInterval(COIN.timer);
  COIN.timer = setInterval(() => {
    if (S.view !== 'coin') clearInterval(COIN.timer);
    else if (!document.hidden && !S.paused) renderCoin();
  }, 1000);
}
chartMenu($('#coinChart'), () => ({ k: COIN.src?.k, chart: COIN.chart }));
function makeCoinChart() {
  return tvChart($('#coinChart'), { legend: $('#coinLegend'), focus: sendFocus });
}
function chartRow(k) {
  const r = S.rows.get(k);
  return r && talks(r) ? r : null;
}
function chooseDex(k) {
  COIN.selected = k;
  loadCoinChart(COIN.base);
  renderCoin();
  $('#coinSource').focus({ preventScroll: true });
  $('.coin-left').scrollIntoView({ block: 'nearest' });
}
async function loadCoinChart(base) {
  const n = (COIN.n = (COIN.n || 0) + 1),
    rows = coinRows(base),
    src = rows.find((r) => r.k === COIN.selected) || lead(rows, talks) || rows[0];
  if (!src) return;
  COIN.src = src;
  if (COIN.selected !== src.k) COIN.selected = '';
  const got = await COIN.chart.load(COIN.selected ? src : allDexs(src), COIN.tf);
  if (COIN.n !== n || COIN.base !== base) return;
  COIN.covered = got?.total;
  sendFocus();
  putIn($('#coinTrade'), tradeBtn(src, VN(src.venue)));
  COIN.chart.tick(S.rows.get(src.k), true);
  COIN.chart.tickAll(chartRow);
  AL.sync();
  COIN.chart.setEvents(chartEvents(src));
  coinLiq();
  realLiqs(COIN.chart, base);
  waitsFor(COIN.chart, base);
}
async function coinLiq() {
  const src = COIN.src,
    n = COIN.n;
  if (!src) return;
  const d = mapOne(
    src.k,
    await fetch(`/api/liqmap?k=${encodeURIComponent(src.k)}&tf=${COIN.tf}`)
      .then((x) => x.json())
      .catch(() => null),
  );
  if (COIN.n === n && COIN.base === src.base && d?.cells) {
    COIN.liq = d;
    COIN.chart.setLiq(d);
    renderCoin();
  }
}
setInterval(() => {
  if (S.view === 'coin' && !document.hidden) coinLiq();
}, 60_000);
setInterval(() => {
  if (S.view === 'coin' && !document.hidden && !S.paused) loadShare();
}, 30_000);
// the last candle moves with the market
function coinFrame() {
  const r = COIN.src?.base === COIN.base && dirty.rows.has(COIN.src?.k) && S.rows.get(COIN.src.k);
  if (r) COIN.chart.tick(r);
  COIN.chart?.tickAll(chartRow);
  renderCoinRail(false);
}
const coinRows = (base) => marketsOf(base).sort((a, b) => (b.oi || 0) - (a.oi || 0) || (b.vol24 || 0) - (a.vol24 || 0));
function renderCoin() {
  const base = COIN.base,
    rs = coinRows(base);
  if (!base || !rs.length) return;
  const L = lead(rs, talks) || rs[0],
    F = figOf(base, ''),
    med = one(L),
    k = COINS.m.get(base) || {},
    w = bigOf(base, () => {
      if (S.view === 'coin' && COIN.base === base) renderCoin();
    }),
    sp = SPOT.of.get(base)?.rows || [],
    spv = sp.reduce((a, r) => a + (r.vol24 || 0), 0),
    at = [...new Set(sp.map((r) => (r.venue === 'dex' ? 'DEXs' : VN(r.venue))))],
    on = at.length > 2 ? `${at.length} places` : at.join(' and ');
  const t = tintOf(base, logoSrc(base, L.logo), () => {
      if (S.view === 'coin') renderCoin();
    }),
    hero = $('.coin-hero'),
    tv0 = tintVars(t);
  if (hero._t !== tv0) {
    hero._t = tv0;
    hero.style.cssText = tv0;
  }
  const about = CHIST.about(base),
    was = F?.ch24 != null && med ? med - med / (1 + F.ch24) : null,
    dec = (px(med).split('.')[1] || '').length,
    coin = L.group === 'Crypto',
    more = [
      L.name && L.name !== base ? L.name : '',
      about || '',
      `Perp on ${F?.n || 0} DEX${F?.n === 1 ? '' : 's'}${on ? `, spot on ${on}` : ''}`,
    ]
      .filter(Boolean)
      .join('\n');
  // one line: who it is and its price. A coin is known by its ticker, anything else also says its name; the rest is one hover away
  putIn(
    $('#coinHero'),
    `${logo(L)}<h1 data-tip="${esc(more)}">${esc(base)}</h1>${!coin && L.name && L.name !== base ? `<span class="ch-nm">${esc(L.name)}</span>` : ''}${star(base)}<b class="ch-p" data-tip="The perp on ${VN(L.venue)}, the market that leads">${px(med)}</b><span class="ch-d ${cls(F?.ch24)}"${was == null ? '' : ` data-tip="${was < 0 ? '−' : '+'}${Math.abs(was).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })} in 24 hours"`}>${pct(F?.ch24)}</span>`,
  );
  if (S.view === 'coin') document.title = `${base} ${px(med)} · Prism`;
  const stk = L.group === 'Stocks' ? STK.rows.find((x) => x.base === base) : null;
  if (S.view === 'coin') credit(coin ? 'coin' : stk ? 'share' : '');
  putIn($('#coinLine'), coinLine({ base, L, F, med, k, spv, stk }));
  coinRange(base, L);
  renderBrief(base, med);
  renderCoinNews();
  if (COIN.actFor !== base) {
    COIN.actFor = base;
    $('#coinAct').innerHTML =
      `<select id="coinSource" class="pillbtn" aria-label="Chart source" data-tip="Each price is weighted by dollars traded in that candle. Up to six busy DEXs. The count shows how many supplied prices."></select><div class="seg small" id="coinTf">${MAIN_TFS.map((t) => `<button data-tf="${t}" class="${t === COIN.tf ? 'on' : ''}">${t}</button>`).join('')}</div><span class="grow"></span>${layerTools()}<button class="pillbtn tb" id="coinAlert" data-alerts data-tip="Tell me when it gets to a price">${ic('bellplus')}<span>Alert</span></button><button class="pillbtn tb" id="coinChartBtn" data-tip="The large chart: order book, trades, up to four charts">${ic('expand')}<span>Full chart</span></button><span id="coinTrade"></span>`;
    $('#coinSource').onchange = (e) => chooseDex(e.target.value);
    $('#coinTf').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      COIN.tf = b.dataset.tf;
      localStorage.setItem('sl:ctf', COIN.tf);
      $$('#coinTf button').forEach((x) => x.classList.toggle('on', x === b));
      loadCoinChart(COIN.base);
    };
    $('#coinAlert').onclick = (e) => AL.toggle(e.currentTarget);
    $('#coinChartBtn').onclick = () => {
      keepUI('chart', 'full'); // "Chart" in the menu opens the large chart from now on, until Overview is asked for there
      openChart((COIN.src || L).k, !COIN.selected);
    };
  }
  chartChoices($('#coinSource'), rs, COIN.selected, VN);
  $('#coinAll').setAttribute('aria-pressed', String(!COIN.selected));
  // The first snapshot can arrive before the markets outside Solana.
  if (COIN.selected && !rs.some((r) => r.k === COIN.selected)) loadCoinChart(base);
  if (!COIN.selected && COIN.covered && COIN.covered < new Set(rs.map((r) => r.venue)).size && settled()) {
    COIN.covered = null;
    COIN.chart.refill();
  }
  putIn(
    $('#coinSide'),
    readCard(k, med, F?.rate1h, F?.ch24) +
      (stk?.quote ? listedCard(stk, med) : '') +
      bigCard(w, med, rs, VN) +
      moveCard(w),
  );
  fitRail();
  // each venue, then the spot market
  $('#coinVenRef').textContent = `Choose a DEX to chart it · gaps from ${VN(L.venue)}`;
  CHIST.load(base);
  loadPast(base, rs);
  loadSpot(base);
  showVenues($('#coinVenBody'), rs, {
    vdot,
    VN,
    gap: (r) => gapBy(r, L),
    price: (r) => priceBy(r, L),
    avg: (r) => PAST.avg.get(r.k),
    borrow: isBorrow,
    tint: fhText,
    noSpread,
    lead: L.k,
    selected: COIN.selected,
    out: (r) => arrow(r.venue, r, VN(r.venue)),
  });
  $('#coinSpot').hidden = !sp.length;
  if (sp.length) {
    $('#coinSpotTitle').textContent =
      L.group === 'Stocks' ? `${base} shares, sold as tokens` : `${base} itself, on the spot market`;
    putIn($('#coinSpotBody'), spotRows(sp, { VN, icon: vdot }));
  }
}
/** on a wide window the right column is as tall as the chart and never scrolls: its least useful lines leave until the others fit */
function fitRail() {
  const el = $('#coinSide'),
    share = [...el.querySelectorAll('.cs-r')],
    list = [...share.slice(2).reverse(), el.querySelector('.ag-r.two'), el.querySelector('.ag-p')].filter(Boolean);
  const sig = `${innerWidth}|${el.clientHeight}|${el.childElementCount}|${share.length}|${el.querySelectorAll('.ag-r').length}|${Math.round((el.querySelector('.ag-p')?.textContent.length || 0) / 10)}`;
  if (el._fit === sig) {
    if (el._cut && !el.querySelector('.gone')) for (const x of list.slice(0, el._cut)) x.classList.add('gone');
    return;
  }
  for (const x of el.querySelectorAll('.gone')) x.classList.remove('gone');
  el._fit = sig;
  el._cut = 0;
  if (innerWidth < 900) return;
  while (el._cut < list.length && el.scrollHeight > el.clientHeight) {
    list[el._cut++].classList.add('gone');
  }
}
/** the listed share behind a stock's perp, in four lines */
function listedCard(s, perp) {
  const q = s.quote,
    today = todayOf(s),
    e = s.earnings,
    off = premNow(s, perp),
    then = pairOf(q) != null; // the two prices of one minute, or the last trade against the perp of now
  return card(
    `${isIndex(s.base) ? 'The index' : 'The share'}<span class="sub">${esc([mstat(q)[0], s.facts?.industry].filter(Boolean).join(' · '))}</span>`,
    line(
      then || tradedAt(q)
        ? `Last price, ${hm(q.t)} UTC`
        : shareDay([q]) === 'Today'
          ? 'Last price'
          : `Last price, ${shareDay([q])}`,
      `${px(q.last)}${today != null ? ` <small class="${cls(today)}">${pct(today)}</small>` : ''}`,
    ) +
      (off != null
        ? line(
            then ? `Perp at ${hm(q.t)}` : 'Perp now',
            `${px(q.last * (1 + off))} <small class="${Math.abs(off) > 0.002 ? cls(off) : ''}">${pct(off)}</small>`,
          )
        : '') +
      (s.facts?.mcap ? line('Market cap', capFmt(s.facts.mcap)) : '') +
      (e
        ? line(
            'Next report',
            `${new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} <small>${daysTo(e.date) <= 0 ? 'today' : `in ${daysTo(e.date)} days`}</small>`,
          )
        : ''),
  );
}
// what each venue paid over the last seven days, asked for the markets on the page; those still on their way come with the next call
const PAST = { base: null, at: 0, avg: new Map() };
async function loadPast(base, rs) {
  if (PAST.base === base && Date.now() - PAST.at < (PAST.miss ? 8000 : 900_000)) return;
  const other = PAST.base !== base;
  Object.assign(PAST, { base, at: Date.now() });
  if (other) PAST.avg = new Map();
  const ks = rs.filter((r) => !isBorrow(r) && r.oi > 0).map((r) => r.k),
    d = await fetch(`/api/fundhist?k=${encodeURIComponent(ks.join(','))}`)
      .then((x) => x.json())
      .catch(() => null);
  if (PAST.base !== base || !d?.markets) {
    PAST.miss = true;
    return;
  }
  for (const [k, l] of Object.entries(d.markets)) {
    const v = (l || []).filter((x) => x != null);
    if (v.length >= 24) PAST.avg.set(k, v.reduce((a, b) => a + b, 0) / v.length);
  }
  PAST.miss = ks.some((k) => !(k in d.markets));
}
// the spot markets of an asset, read again every fifteen seconds while its page is open
const SPOT = { of: new Map(), all: null, at: 0 };
async function loadSpot(base) {
  const h = SPOT.of.get(base);
  if (h && Date.now() - h.at < 15_000) return;
  SPOT.of.set(base, { rows: h?.rows || [], at: Date.now() });
  const d = await fetch(`/api/spot?base=${encodeURIComponent(base)}`)
    .then((x) => x.json())
    .catch(() => null);
  if (Array.isArray(d)) SPOT.of.set(base, { rows: d, at: Date.now() });
}
// ---------- everything about an asset, on one line of figures ----------
/** a label and its figure, one after the other on one line; what gives the figure a size is in its hover. The first ones matter most: a narrow window shows fewer */
function coinLine({ base, L, F, med, k, spv, stk }) {
  const out = [],
    add = (label, value, sub = '', o = {}) =>
      out.push(
        `<div data-tip="${esc([sub, o.tip].filter(Boolean).join('\n') || label)}"${o.cl ? ` class="${o.cl}"` : ''}>${label ? `<span${o.s ? ` data-s="${o.s}"` : ''}>${label}</span>` : ''}<b${o.c ? ` style="color:${o.c}"` : ''}>${value}</b>${o.d || ''}</div>`,
      ),
    x1 = (v) => `${v >= 10 ? Math.round(v) : v.toFixed(1)}×`;
  const g = COIN.range?.base === base ? COIN.range : null,
    cg = S.refs?.coins?.[base]?.cg,
    e = stk?.earnings,
    off = stk?.quote ? premNow(stk, med) : null,
    o24 = k.oiCh24 != null && Math.abs(k.oiCh24) < 3 ? k.oiCh24 : null;
  if (g?.hi > g?.lo) {
    const lo = Math.min(g.lo, med),
      hi = Math.max(g.hi, med);
    add(
      '',
      `<u>${px(lo)}</u><i class="rg"><i style="left:${(((med - lo) / (hi - lo)) * 100).toFixed(1)}%"></i></i><u>${px(hi)}</u>`,
      `Low and high of the last 24 hours on ${VN(L.venue)}`,
      { cl: 'rgc' },
    );
  }
  add('Open interest', usd(F?.oi), o24 != null ? `${pct(o24, 1)} in 24 hours` : '', {
    s: 'OI',
    d: o24 != null ? `<em class="${cls(o24, 1)}">${pct(o24, 1)}</em>` : '',
    tip: `Every open perp position, one side counted, over every DEX${o24 != null ? `.\n${pct(o24, 1)}: positions against 24 hours ago, the price\'s own move left out` : ''}`,
  });
  add('Volume 24h', usd(F?.vol24), F?.oi > 0 && F.vol24 != null ? `${x1(F.vol24 / F.oi)} the open interest` : '', {
    s: 'Vol',
    tip: 'What the perps traded, over every DEX',
  });
  if (F?.rate1h != null) {
    const day = Math.abs(F.rate1h) * 24 * 1e4;
    add(`Funding ${FUNIT_LABEL[FUNIT.u]}`, rate(F.rate1h), day < 0.005 ? '' : `$${day.toFixed(2)} a day on $10K`, {
      s: 'Funding',
      c: fhText(F.rate1h),
      tip: 'What longs pay shorts, the average of every DEX weighted by open interest. Below zero, shorts pay',
    });
  }
  if (off != null)
    add(
      isIndex(base) ? 'vs index' : 'vs share',
      pct(off, 2),
      `${isIndex(base) ? 'The index' : 'The share'}: ${px(stk.quote.last)}, ${pairOf(stk.quote) != null ? `at ${hm(stk.quote.t)} UTC\nThe perp in that minute` : 'its last price\nThe perp now'}: ${px(stk.quote.last * (1 + off))}`,
      {
        tip: `The perp against ${theShare(base)} itself${isIndex(base) ? '' : ', on its exchange'}`,
      },
    );
  if (e && daysTo(e.date) >= 0)
    add(
      'Next report',
      new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      daysTo(e.date) === 0 ? 'Today' : `In ${daysTo(e.date)} day${daysTo(e.date) === 1 ? '' : 's'}`,
    );
  if (k.cvd24 != null)
    add(
      'Bought minus sold, 24h',
      usd(k.cvd24, { sign: true }),
      k.cvdOi != null ? `${pct(Math.abs(k.cvdOi), 1).replace(/^\+/, '')} of the open interest` : '',
      {
        s: 'Net buys',
        c: k.cvd24 > 0 ? 'var(--up)' : k.cvd24 < 0 ? 'var(--dn)' : '',
        tip: 'Market buys minus market sells over 24 hours, on the DEXs that publish their trades',
      },
    );
  if (spv)
    add('Spot volume', usd(spv), F?.vol24 > 0 ? `${x1(spv / F.vol24)} the perps` : '', {
      s: 'Spot vol',
      tip: 'The thing itself changing hands in 24 hours: every token listed at the bottom of the page',
    });
  if (cg?.mcap)
    add('Market cap', usd(cg.mcap), `Number ${cg.rank} of all cryptocurrencies`, {
      tip: 'All its coins at today’s price (CoinGecko)',
    });
  else if (stk?.facts?.mcap) add('Market cap', capFmt(stk.facts.mcap), esc(stk.facts.industry || ''));
  if (k.rv24 != null)
    add('Volatility', `${(k.rv24 * 100).toFixed(0)}%`, `${((k.rv24 / Math.sqrt(365)) * 100).toFixed(1)}% a day`, {
      tip: 'Realized volatility a year, from hourly moves over 24 hours',
    });
  if (base !== 'BTC' && k.bBtc != null)
    add('Beta to BTC', k.bBtc.toFixed(2), k.cBtc != null ? `Correlation ${k.cBtc.toFixed(2)}` : '', {
      s: 'Beta',
      tip: 'How much it moves when BTC moves 1%, over the last 24 hours',
    });
  return out.join('');
}
// the low and the high of the last 24 hours on the leading market, read again every five minutes
async function coinRange(base, L) {
  const g = COIN.range;
  if (g?.base === base && Date.now() - g.at < (g.hi ? 300_000 : 30_000)) return;
  COIN.range = { ...(g?.base === base ? g : {}), base, at: Date.now() };
  const d = await dayOf(L);
  if (d && COIN.range?.base === base) Object.assign(COIN.range, d);
}
// what is written about it, with its move since each headline
function renderCoinNews() {
  const base = COIN.base,
    box = $('#coinNews');
  if (S.view !== 'coin' || !base) return;
  newsOf(base, renderCoinNews);
  const l = NEWS.cache.get(base)?.d.articles || [];
  box.hidden = !l.length;
  if (!l.length) return;
  const all = COIN.newsAll === base;
  $('#coinNewsT').textContent = `${base} in the news`;
  $('#coinNewsAll').hidden = l.length <= 6;
  $('#coinNewsAll').textContent = all ? 'Fewer' : `All ${l.length}`;
  $('#coinNewsAll').setAttribute('aria-expanded', String(all));
  newsInto($('#coinNewsList'), all ? l : l.slice(0, 6), base, figOf(base, '')?.L, renderCoinNews, l);
}
$('#coinNewsAll').onclick = () => {
  COIN.newsAll = COIN.newsAll === COIN.base ? null : COIN.base;
  renderCoinNews();
};
// the asset in a few sentences, for the post that goes with its card: the move and who is behind it, what holding costs, what the large accounts hold, the next habit
function renderBrief(base, med) {
  const D = NOW.data;
  const list = coinBrief(
    base,
    {
      rows: base === 'BTC' ? marketsOf(base) : [...marketsOf(base), ...marketsOf('BTC')],
      venues: S.venues,
      coins: D.coins.length ? D.coins : [...COINS.m.values()],
      when: D.when,
      stocks: STK.rows.length ? STK.rows : D.stocks,
      prem: premNow,
      now: Date.now(),
      vname: VN,
    },
    { usd, px, pct, rate },
    { large: bigOf(base) },
  );
  COIN.brief = { base, list: list.map((s) => s.text) };
}
// under the chart: how much is open, what holding it costs, what is bought beyond what is sold, and the hours at which it moves
const CHIST = createHist({
  $,
  putIn,
  ink: (n) => cv(n),
  tint: fhText,
  coin: (b) => COINS.m.get(b),
  pays: (b) => figOf(b, '')?.rate1h,
  unit: (b) => unitOf(b),
  lends: (b) => coinRows(b).every(isBorrow),
  takes: (b) => coinRows(b).some((r) => venueMeta(r.venue)?.covers?.flow),
  sol: (b) => new Set(coinRows(b).flatMap((r) => (VENUE_KIND[r.venue] === 'solana' && r.oi > 0 ? [r.venue] : []))).size,
  per: () => FUNIT_LABEL[FUNIT.u],
  done: () => {
    if (S.view === 'coin') renderCoin();
  },
});
/** what is counted when positions are not counted in dollars */
function unitOf(base) {
  const g = anyOf(base)?.group;
  return g === 'Crypto' ? base : g === 'Stocks' && !isIndex(base) ? 'shares' : 'contracts';
}
$('#coinAll').onclick = () => chooseDex('');
$('#coinVenBody')?.addEventListener('click', (e) => {
  if (e.target.closest('a')) return;
  const tr = e.target.closest('[data-k]');
  if (tr) chooseDex(tr.dataset.k);
});
// a coin's post: its price, then the lines of its summary that fit in a post with the link
const coinPost = (base, price) => {
  let t = `$${base} ${px(price)}.`;
  for (const s of COIN.brief?.base === base ? COIN.brief.list : []) if (t.length + s.length < 220) t += ` ${s}`;
  return t;
};
async function shareCoin(base) {
  const top = (COIN.src?.base === base && S.rows.get(COIN.src.k)) || lead(coinRows(base), talks);
  if (!top || !COIN.chart) return;
  const sn = await renderShareChart(COIN.chart, top, COIN.chart.tf);
  await loadLogos([base]);
  const F = figOf(base, ''),
    k = COINS.m.get(base) || {},
    ch = F?.ch24,
    fd = F?.rate1h;
  shareCanvas(
    () =>
      shareFrame(sn.canvas, `${base} ${px(top.mid)}`, `open interest ${usd(F.oi)} on ${F.n} DEX${F.n > 1 ? 's' : ''}`, {
        hero: true,
        heroSub: pct(ch),
        heroCol: ch >= 0 ? '#42e05e' : '#ff5f5f',
        side: {
          big: base,
          price: px(top.mid),
          change: `${pct(ch)} in 24h`,
          col: ch >= 0 ? '#42e05e' : '#ff5f5f',
          rows: [
            [`Funding ${FUNIT_LABEL[FUNIT.u]}`, rate(fd), fd > F_HI ? '#ff9f0a' : fd < 0 ? '#4da3ff' : '#e8e8e8'],
            ['Open interest', usd(F.oi)],
            ...(k.oiCh24 != null && Math.abs(k.oiCh24) < 3
              ? [['Open interest, 24h', pct(k.oiCh24, 1), tone(k.oiCh24)]]
              : []),
            ['Volume 24h', usd(F.vol24)],
            ...(k.cvd24 != null ? [['Bought minus sold, 24h', usd(k.cvd24, { sign: true }), tone(k.cvd24)]] : []),
          ],
        },
      }),
    `coin-${base}`,
    coinPost(base, top.mid),
    `/coin/${base}`,
  );
}

// ------------------------------------------------------------------ positions: the large accounts (positions.js)
const POS = createPositions({
  finder: assetFinder,
  $,
  UI,
  keepUI,
  sortHead,
  sortMark,
  sortBy,
  putIn,
  putRows,
  openCoin,
  moved: (a) => goUrl2(pathTo(a)),
  ours: (a) => openOurs(a),
  ink: (n) => cv(n),
  whales: AL.followed,
  groupOf: (b) => marketsOf(b)[0]?.group || COINS.m.get(b)?.group || '',
  price: (b) => one(lead(marketsOf(b), talks)),
  mark: (b) => {
    const r = marketsOf(b)[0];
    return r ? logo(r) : monogram(b);
  },
  name: (b) => {
    const r = marketsOf(b)[0];
    return r
      ? `${mk(r, { venue: false })}${kindTag(r)}`
      : `<span class="mk">${monogram(b)}<span class="t"><b>${esc(b)}</b></span></span>`;
  },
});
S.onWhales = () => S.view === 'positions' && POS.whales();
window.addEventListener('prism:wallets', () => {
  // a wallet was named: every list that shows it says so
  if (S.view === 'positions') {
    if (isMine(new URLSearchParams(location.search).get('w'))) history.replaceState(null, '', '/positions'); // just said to be one's own: no longer in the address
    POS.named();
  }
  if (S.view === 'flow') renderTape(true);
  waitsAll();
});
// ------------------------------------------------------------------ your wallets: one's own accounts, by their public address (mywallets.js), and their lines on the charts (mylines.js)
LAYERS.mine ??= true;
const MYW = createMyWallets({
  $,
  UI,
  keepUI,
  putIn,
  openCoin,
  AL,
  ink: (n) => cv(n),
  icon: vdot,
  name: VN,
  mark: (b) => (anyOf(b) ? logo(anyOf(b)) : monogram(b)),
  row: (k) => S.rows.get(k),
  rowsOf: (b) => marketsOf(b),
  answers: talks,
  fair: (r) => talks(r) && !isBorrow(r),
  day: (b) => usualDay(b),
  where: () => (S.view === 'wallets' ? 'wallets' : LAYERS.mine && /^(chart|coin)$/.test(S.view) ? 'chart' : ''),
  busy: () => S.paused,
  redraw: () => S.view !== 'wallets' && setLayer('mine', !!LAYERS.mine),
});
OVER.draw = createLines({ of: MYW.of, on: () => LAYERS.mine, ink: (n) => cv(n) });
/** one's own, from anywhere: on the page that puts no address in a link */
function openOurs(w) {
  setView('wallets');
  MYW.show(w);
}
/** one of the whales, from anywhere */
function openWallet(w) {
  if (isMine(w)) return openOurs(w);
  if (S.view !== 'positions') setView('positions');
  POS.wallet.open(w);
}
setInterval(() => {
  if (S.view === 'positions' && !document.hidden && !S.paused) POS.load();
}, 10_000);

// ------------------------------------------------------------------ when: the hours and the days of each asset, what is open, what is coming (when.js, week.js)
const SES = { data: null, at: 0 };
const dur = (ms) => {
  if (ms == null) return '--';
  const m = Math.max(0, Math.round(ms / 60000)),
    d = Math.floor(m / 1440),
    h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
async function loadSessions() {
  if (Date.now() - SES.at < 25_000) return;
  SES.at = Date.now();
  try {
    SES.data = await fetch('/api/sessions').then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  } catch {
    SES.at = Date.now() - 22_000; /* next tick */
  }
}
// ------------------------------------------------------------------ the world around: calendar, fear & greed, prediction odds
S.macro = null;
async function loadMacro() {
  try {
    S.macro = await (await fetch('/api/macro')).json();
  } catch {
    return;
  }
  const f = S.macro?.fng?.now;
  $('#fngLbl').innerHTML = f ? `fear & greed <b>${f.v}</b> ${esc(f.label.toLowerCase())}, Alternative.me` : '';
  for (const p of tv.panes) p.chart.setEvents(chartEvents(S.rows.get(p.k)));
  if (S.view === 'when') renderMacro();
}
loadMacro();
setInterval(loadMacro, 120_000);
// the events that move a market: US releases for everything, plus the currencies of an FX pair
function chartEvents(r) {
  const ev = S.macro?.events || [];
  const ccy = r?.group === 'FX' ? [r.base.slice(0, 3), r.base.slice(3, 6)] : [];
  return ev.filter(
    (e) => e.impact === 'high' && (e.country === 'USD' || ccy.includes(e.country) || (r?.group === 'Crypto' && false)),
  );
}
// ------------------------------------------------------------------ the economic calendar, in a column beside the hours
let WEEK = null;
const markOf = (b) => {
  const r = anyOf(b);
  return r ? logo(r) : monogram(b);
};
const week = () =>
  (WEEK ||= createWeek(
    { grid: $('#week'), nav: $('#weekNav'), read: $('#weekRead'), sub: $('#calSub') },
    { esc, dur, icon: ic, has: (b) => !!anyOf(b), open: openCoin, logo: markOf, tall: true, local: true },
  ));
const renderMacro = () =>
  week().set({ ev: S.macro?.events || [], notes: SES.data?.clock?.notes || [], reports: SES.data?.reports || [] });
const WHEN = createWhen({
  $,
  finder: assetFinder,
  UI,
  keepUI,
  sortHead,
  sortMark,
  sortBy,
  putIn,
  putRows,
  openCoin,
  dur,
  clock: () => SES.data?.clock || null,
  ink: (n) => cv(n),
  mark: markOf,
  name: (b) => {
    const r = marketsOf(b)[0];
    return r
      ? `${mk(r, { venue: false })}${kindTag(r)}`
      : `<span class="mk">${monogram(b)}<span class="t"><b>${esc(b)}</b></span></span>`;
  },
});
async function paintWhen() {
  WHEN.wait();
  await loadSessions();
  if (S.view !== 'when') return;
  WHEN.load();
  renderMacro();
}
setInterval(() => {
  if (S.view === 'when' && !document.hidden && !S.paused) paintWhen();
}, 20_000);
$('#weekShare').addEventListener('click', () => whileMaking(shareWeek));

// ------------------------------------------------------------------ speed: message rates sampled each second
const MSG = new Map(); // venue → [rate, …] last 120 s
function sampleMsgs(vs) {
  for (const v of vs || []) {
    const a = MSG.get(v.id) || [];
    a.push(v.msgRate || 0);
    if (a.length > 120) a.shift();
    MSG.set(v.id, a);
  }
}

// ------------------------------------------------------------------ network
function renderNetwork() {
  renderCompare();
  if (DX.mode_ !== 'feeds') return;
  const was = S.net || {},
    old = was.slotAt > 0 && Date.now() - was.slotAt > NET_OLD,
    n = old ? {} : was;
  const last = n.perf?.[n.perf.length - 1],
    ep = n.epoch;
  const lam = (x) =>
    x == null
      ? '--'
      : x >= 1e6
        ? `${(x / 1e6).toFixed(2)}M`
        : x >= 1e3
          ? `${(x / 1e3).toFixed(1)}K`
          : `${Math.round(x)}`;
  const t = (k, v, s, extra = '') =>
    `<div class="card"><div class="lbl">${k}</div><div class="fig">${v}</div><div class="sub">${s}</div>${extra}</div>`;
  const slotsPerSec = last ? 1000 / last.slotMs : null;
  $('#netPulse').innerHTML = [
    t(
      'Slot',
      `<span id="slotBig">${n.slot ? n.slot.toLocaleString() : '--'}</span>`,
      slotsPerSec ? `${slotsPerSec.toFixed(1)} slots a second` : old ? `no answer since ${hm(was.slotAt)} UTC` : '',
    ),
    t(
      'Transactions a second',
      last ? Math.round(last.tps).toLocaleString() : '--',
      last ? 'average of the last minute' : '',
    ),
    t('Slot time', last ? `${Math.round(last.slotMs)} ms` : '--', last ? 'average of the last minute' : ''),
    t(
      'Epoch',
      ep ? ep.epoch : '--',
      ep
        ? `${((ep.slotIndex / ep.slotsInEpoch) * 100).toFixed(1)}% done · ${Math.round(((ep.slotsInEpoch - ep.slotIndex) * (last?.slotMs || 400)) / 3.6e6)}h left`
        : '',
      ep ? `<div class="ebar"><i style="width:${(ep.slotIndex / ep.slotsInEpoch) * 100}%"></i></div>` : '',
    ),
    t(
      'Jito tip, median',
      n.tips ? `${lam(n.tips.p50 * 1e9)}` : '--',
      n.tips ? `lamports · p95 ${lam(n.tips.p95 * 1e9)}` : '',
    ),
    t('RPC round trip', ms(n.rpcP50), `p95 ${ms(n.rpcP95)} · public endpoint`),
    t(
      'DEXs live',
      `${S.venues.filter(isLive).length} / ${S.venues.length}`,
      `${Math.round(S.venues.reduce((a, v) => a + (v.msgRate || 0), 0)).toLocaleString()} messages a second in total`,
    ),
  ].join('');
  const maxLag = Math.max(1000, ...S.venues.map((v) => v.lagP95 || 0));
  $('#venueBody').innerHTML = S.venues
    .map((v) => {
      const c = v.covers || {},
        rates = MSG.get(v.id) || [];
      const chips = [
        [
          c.flow || c.big,
          c.big ? 'Large trades' : 'Trades',
          c.big ? 'Trades of $10K and more; all of them for the market on screen' : '',
        ],
        [c.flow || v.liqs, 'Liquidations'],
        [c.book, 'Books'],
        [c.oi, 'OI'],
        [c.candles, 'Candles', c.candles === 'trades' ? 'Built from trades' : ''],
      ]
        .map(
          ([on, l, tip]) => `<span class="chip2 ${on ? 'on' : ''}"${on && tip ? ` data-tip="${tip}"` : ''}>${l}</span>`,
        )
        .join('');
      const lagBar =
        v.lagP50 == null
          ? '<span class="nil">--</span>'
          : `<span class="lagbar"><i style="left:0;width:${(v.lagP50 / maxLag) * 100}%"></i><i class="p95" style="left:${(v.lagP50 / maxLag) * 100}%;width:${(((v.lagP95 || v.lagP50) - v.lagP50) / maxLag) * 100}%"></i></span><span class="lagt">${ms(v.lagP50)} <span class="sub">p95 ${ms(v.lagP95)}</span></span>`;
      return `<tr><td><span data-tip="${esc(`${v.design}\n${v.method || ''}`)}">${vdot(v.id)}<a href="${goUrl(v.id)}" target="_blank" rel="noopener"><b>${esc(v.name)}</b></a></span></td>
      <td>${quietFeed(v) ? `<span class="led stale"></span><span data-tip="Prices still come every few seconds. Its trades and order books have not arrived for ${dur(v.wsAge)}: they are missing from the Tape and from the cost of a trade until the feed is back.">No live trades</span>` : `<span class="led ${v.state}"></span>${v.state === 'live' ? 'Live' : v.state === 'stale' ? 'Stale' : 'Connecting'}`}${v.error ? ` <span class="dn" data-tip="${esc(v.error)}">!</span>` : ''}</td>
      <td class="r">${v.totals ? '--' : v.markets}</td>
      <td class="r">${v.msgRate ? Math.round(v.msgRate).toLocaleString() : '<span class="nil w">REST</span>'}</td>
      <td>${rates.some((x) => x) ? sparkSVG(rates, 120, 14) : '<span class="nil w">polled</span>'}</td>
      <td class="r">${ms(v.rttP50)}</td>
      <td>${lagBar}</td>
      <td class="r">${ms(v.bookLagP50)}</td>
      <td class="r">${(v.trades || 0).toLocaleString()}</td>
      <td>${chips}</td></tr>`;
    })
    .join('');
  const perf = n.perf || [];
  drawSeries(
    $('#tpsCanvas'),
    perf.map((p) => [p.t, p.tps]),
    '--up',
    (v) => Math.round(v).toLocaleString(),
  );
  drawSeries(
    $('#slotCanvas'),
    perf.map((p) => [p.t, p.slotMs]),
    '--yellow',
    (v) => `${Math.round(v)} ms`,
  );
}
function drawSeries(c, rows, col, fmt) {
  if (!c?.clientWidth || rows.length < 2) return;
  const { g, w, h } = canvas2d(c);
  const L = 58,
    R = 8,
    T = 10,
    B = 20,
    cw = w - L - R,
    ch = h - T - B;
  const vals = rows.map((r) => r[1]);
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pad = (hi - lo) * 0.1 || 1;
  lo -= pad;
  hi += pad;
  const X = (i) => L + (i / (rows.length - 1)) * cw,
    Y = (v) => T + ch - ((v - lo) / (hi - lo)) * ch;
  g.textAlign = 'right';
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3;
    g.fillStyle = cv('--line');
    g.fillRect(L, Math.round(Y(v)), cw, 1);
    g.fillStyle = cv('--muted');
    g.fillText(fmt(v), L - 8, Y(v) + 4);
  }
  g.strokeStyle = cv(col);
  g.lineWidth = 1.25;
  g.lineJoin = 'round';
  g.beginPath();
  rows.forEach((r, i) => {
    i ? g.lineTo(X(i), Y(r[1])) : g.moveTo(X(i), Y(r[1]));
  });
  g.stroke();
  g.textAlign = 'center';
  g.fillStyle = cv('--muted');
  rows.forEach((r, i) => {
    if (i % 10 === 0) g.fillText(hm(r[0] * 1000), X(i), h - 4);
  });
}

// ------------------------------------------------------------------ search palette + tooltips
const pal = { list: [], i: 0 };
function openPalette() {
  $('#palette').hidden = false;
  $('#palInput').value = '';
  pal.i = 0;
  renderPalette();
  $('#palInput').focus();
}
function closePalette() {
  $('#palette').hidden = true;
  $('#palInput').blur();
}
/** every asset once, with what is open on all its DEXs: what every search looks in */
/** "Find an asset" in a field. x: finder.js, its list with only { base, oi } */
function assetFinder(input, x) {
  const named = (a) => {
    const r = anyOf(a.base);
    return { ...a, name: r?.name, cat: r?.cat, group: r?.group };
  };
  return createFinder(input, {
    ...x,
    list: () => x.list().map(named),
    mark: (a) =>
      `${markOf(a.base)}<b>${esc(a.base)}</b>${a.name && a.name.toUpperCase() !== a.base ? `<em>${esc(a.name)}</em>` : ''}`,
    tag: (a) => {
      const r = anyOf(a.base);
      return r ? kindTag(r, true) : '';
    },
  });
}
const assetList = () =>
  basesOf().map((b) => {
    const f = figOf(b, '');
    return { base: b, name: f.L.name, cat: f.L.cat, group: f.L.group, oi: f.oi };
  });
function renderPalette() {
  const typed = $('#palInput').value,
    q = typed.trim().toUpperCase(),
    all = assetList(),
    size = (a, b) => b.oi - a.oi;
  if (!q) {
    // nothing typed: what was starred, then the largest
    const mine = all.filter((a) => FAV.has(a.base)).sort(size);
    pal.list = [...mine, ...all.filter((a) => !FAV.has(a.base)).sort(size)].slice(0, 12).map((a) => foundCoin(a.base));
  } else {
    // an asset is one line, however many DEXs trade it
    const found = findAssets(q, all),
      sure = found.filter((a) => fitsAsset(q, a) > 2),
      exact = found.length && fitsAsset(q, found[0]) === 6,
      cats = findCats(q, all).slice(0, 4),
      // pages, things to do, words and named layouts
      rest = findRest(q, { layouts: LAY.list() }),
      more = rest.sure || !found.length ? (exact ? rest.named : rest.list) : [],
      coins = (sure.length ? sure : cats.length ? found.slice(0, 8) : found).slice(0, 12).map((a) => foundCoin(a.base)),
      // "funding" is the page before anything else, "sp" is the S&P before the page called Spot
      named = more.filter((x) => x.page && q.length > 2 && x.l.toUpperCase().startsWith(q)),
      left = more.filter((x) => !named.includes(x));
    pal.list = exact
      ? [
          coins[0],
          { cmd: { kind: 'funding', coin: coins[0].coin }, r: coins[0].r },
          ...named,
          ...coins.slice(1),
          ...left,
        ]
      : [
          ...named,
          ...(sure.length ? coins : []),
          ...cats.map((c) => ({ cats: c })),
          ...(sure.length ? [] : coins),
          ...left,
        ];
    // with the name of a DEX beside it, its market there
    const ws = q.split(/\s+/);
    if (ws.length > 1 && !found.length)
      pal.list.unshift(
        ...oiRows()
          .filter((r) => matches(r, q))
          .sort((a, b) => (b.oi || 0) - (a.oi || 0))
          .slice(0, 8),
      );
  }
  // the address of a wallet, alone or in a link
  const wallet = typed.match(/0x[0-9a-f]{40}(?![0-9a-f])/i)?.[0];
  if (wallet) pal.list = [{ wallet: wallet.toLowerCase() }];
  // a line that asks for something: a chart at a timeframe, a price alert, the cost of a trade
  const cmd =
    q &&
    parseCommand(typed, {
      tfs: TFS,
      level: parseLevel,
      find: coinNamed,
      price: (b) => {
        const r = coinRows(b)[0];
        return r ? r.mid : null;
      },
    });
  if (cmd) pal.list = [{ cmd, r: coinRows(cmd.coin)[0] }, ...pal.list];
  pal.i = Math.min(pal.i, Math.max(0, pal.list.length - 1));
  const none = !pal.list.length;
  const say = none && (q ? nothing(typed) : 'Connecting to the DEXs…');
  if (none) pal.list = findRest('wallet').actions.concat(findRest('help').actions);
  $('#palList').innerHTML =
    (say ? `<div class="pal-none" role="status">${esc(say)}</div>` : '') + pal.list.map(palRow).join('');
  $('#palList .on')?.scrollIntoView({ block: 'nearest' });
}
/** an asset, all its markets in one line */
function foundCoin(b) {
  const rs = coinRows(b);
  return { coin: b, r: rs[0], oi: rs.reduce((s, r) => s + (r.oi || 0), 0), n: rs.length };
}
/** one answer of the search */
function palRow(r, i) {
  const at = (c, html) => `<div class="pal-row ${c}${i === pal.i ? ' on' : ''}" data-i="${i}">${html}</div>`,
    key = (k) => `<span class="sub k">${k || ''}</span>`,
    figs = (x, oi) =>
      `<span class="${cls(x.ch24, 1)}">${pct(x.ch24, 1)}</span><span class="sub k">${usd(oi)} OI</span>`;
  if (r.cmd) return cmdRow(r, i);
  if (r.wallet)
    return at(
      'pal-page pal-cmd',
      `<b>${ic('search')}Open wallet ${esc(nameOf(r.wallet))}</b><span class="sub">${isMine(r.wallet) ? 'yours' : 'on Hyperliquid'}</span>`,
    );
  if (r.page) return at('pal-page', `<b>${r.l}</b><span class="sub">page</span><span></span>${key(r.key)}`);
  if (r.act) return at('pal-page pal-cmd', `<b>${ic(r.icon)}${r.l}</b>${key(r.key)}`);
  if (r.layout)
    return at(
      'pal-page pal-cmd',
      `<b>${ic('map')}${esc(r.layout.n)}</b><span class="sub">your layout, ${r.layout.p.length} chart${r.layout.p.length > 1 ? 's' : ''}</span>`,
    );
  if (r.cats)
    return at(
      'pal-page pal-cmd',
      `<b>${ic('map')}${esc(catName(r.cats.cat))}</b><span class="sub">${r.cats.n} ${r.cats.group === 'Stocks' && !['Indices', 'ETFs'].includes(r.cats.cat) ? (r.cats.n > 1 ? 'stocks' : 'stock') : r.cats.n > 1 ? 'assets' : 'asset'} on Markets</span>`,
    );
  if (r.word)
    return at(
      'pal-page pal-word',
      `<span><b>${r.l}</b><small>${esc(r.say)}</small></span><span class="sub">see it on ${PAGES.find((p) => p[0] === r.go)[1]}</span>`,
    );
  if (r.coin)
    return at(
      'pal-coin',
      `<span class="mks">${mk(r.r, { venue: false })}${r.r.name && r.r.name.toUpperCase() !== r.coin ? `<em>${esc(r.r.name)}</em>` : ''}${kindTag(r.r, true)}</span><span>${px(figOf(r.coin, '')?.px ?? r.r.mid)}</span>${figs(r.r, r.oi)}`,
    );
  return at('', `${mk(r)}<span>${px(r.mid)}</span>${figs(r, r.oi)}`);
}
/** one of the things the search can do */
function runAction(act) {
  if (act === 'alert') return AL.open();
  if (act === 'theme') return $('#themeToggle').click();
  if (act === 'share') return $('#topShare').click();
  if (act === 'settings') return SETS.open();
  if (act === 'help') return keysOpen(true);
  if (act === 'cost') return runCommand({ kind: 'cost', coin: 'BTC', long: true, usd: 1e4 });
  if (act === 'wallet') {
    goView('positions');
    $('#psView [data-v="whales"]').click(); // the field is above the list of whales
    return $('#psFind input').focus();
  }
  const n = act.slice(-1); // charts1, charts2, charts4
  S.layout = n;
  localStorage.setItem('sl:layout', n);
  if (n !== '1') localStorage.setItem('sl:multi', n);
  if (S.view === 'chart') setPanes();
  else {
    setView('chart'); // the charts as they were left: openChart would make of "All DEXs" one DEX
    if (tv.panes.length && tv.panes.length !== +n) setPanes();
  }
}
/** the charts kept under a name, in place of those on screen */
function putLayout(x) {
  const n = String(x.p.length);
  S.layout = x.fit ? 'fit' : n;
  localStorage.setItem('sl:layout', S.layout);
  localStorage.setItem('sl:fitCount', n);
  localStorage.setItem('sl:panes', JSON.stringify(x.p));
  localStorage.removeItem('sl:set'); // the set kept for the M key was another
  destroyPanes();
  tv.active = 0;
  S.chartSel = x.p[0].k;
  S.tf = x.p[0].tf;
  closeMenus();
  if (S.view === 'chart') setPanes();
  else openChart(S.chartSel, x.p[0].all === true);
}
/** the coin a word names: its ticker, or its full name */
function coinNamed(w) {
  const a = findAssets(w, assetList())[0];
  return a && fitsAsset(w, a) === 6 ? a.base : null;
}
/** what an asset costs to hold for a day, all its DEXs together */
function fundSay(b) {
  const h = figOf(b, '')?.rate1h;
  if (h == null) return 'not published';
  const day = Math.abs(h) * 24 * 1e4;
  return day < 0.005 ? 'nobody pays now' : `${h > 0 ? 'longs pay' : 'shorts pay'} $${day.toFixed(2)} a day on $10K`;
}
const cmdRow = ({ cmd: c, r }, i) => {
  if (c.kind === 'funding')
    return `<div class="pal-row pal-page pal-cmd${i === pal.i ? ' on' : ''}" data-i="${i}"><b>${ic('funding')}${esc(c.coin)} funding</b><span class="sub">${fundSay(c.coin)}</span></div>`;
  const now = r.mid,
    [icon, t, sub] =
      c.kind === 'chart'
        ? ['chart', `${c.coin} chart, ${c.tf}`, `on ${VN(r.venue)}`]
        : c.kind === 'alert'
          ? ['bellplus', `Alert when ${c.coin} reaches ${px(c.value)}`, `${pct(c.value / now - 1, 1)} from ${px(now)}`]
          : [
              'book',
              `Cost of ${c.usd ? `a ${usd(c.usd).replace(/\.0+(?=[KMB]|$)/, '')}` : 'a'} ${c.long ? 'long' : 'short'} on ${c.coin}`,
              'on every DEX',
            ];
  return `<div class="pal-row pal-page pal-cmd${i === pal.i ? ' on' : ''}" data-i="${i}"><b>${ic(icon)}${esc(t)}</b><span class="sub">${esc(sub)}</span></div>`;
};
function runCommand(c) {
  const r = coinRows(c.coin)[0];
  if (!r) return;
  if (c.kind === 'alert') return AL.addPrice(r, c.value);
  if (c.kind === 'chart') {
    S.tf = c.tf;
    localStorage.setItem('sl:tf', c.tf);
    return openChart(r.k);
  }
  openCoin(c.coin);
  if (c.kind === 'funding') return void setTimeout(() => $('#coinHist').scrollIntoView({ block: 'start' }), 60);
  BOOKS.ask(c.long, c.usd);
  setTimeout(() => $('#coinBook').scrollIntoView({ block: 'start' }), 60);
}
function pickPalette(chart) {
  const r = pal.list[pal.i];
  if (!r) return;
  closePalette();
  if (r.cmd) return runCommand(r.cmd);
  if (r.wallet) return openWallet(r.wallet);
  if (r.act) return runAction(r.act);
  if (r.layout) return putLayout(r.layout);
  if (r.word) return goView(r.go);
  if (r.cats) return openCat(r.cats);
  if (r.page) return r.page === 'alerts' ? AL.open() : goView(r.page);
  if (r.coin) return chart ? openChart(r.r.k) : openCoin(r.coin);
  if (chart || S.view === 'chart') openChart(r.k);
  else {
    if (S.view !== 'markets') setView('markets');
    showInTable(r.k);
  }
}
/** Markets with only the assets of a category */
function openCat({ cat, group }) {
  S.group = group;
  S.cat = cat;
  S.q = $('#search').value = '';
  savePrefs();
  buildCats();
  setView('markets');
  Object.assign(dirty, { order: true, pulse: true });
  schedule();
}
function showInTable(k) {
  const r = S.rows.get(k);
  if (!r) return;
  if (!order.includes(rid(k))) {
    S.venue = '';
    S.group = '';
    S.cat = '';
    S.q = '';
    $('#search').value = '';
    buildCats();
    buildVenues();
    renderTable(true);
  }
  const id = rid(k);
  if (!rowEls.get(id)?.isConnected) {
    rowLim = Math.max(rowLim, order.indexOf(id) + 60);
    renderTable(true);
  }
  openXp(k, { toggle: false });
  rowEls.get(id)?.scrollIntoView({ block: 'start', behavior: FLASH_REDUCED ? 'auto' : 'smooth' });
}
createTips($('#tipcard'));

// ------------------------------------------------------------------ views, theme, wiring
// where you were on each page: the scroll of every scrolled box in it, put back when you return (coin pages start at the top)
const SCROLLS = new Map();
function keepScroll(v) {
  const el = $(`#view-${v}`);
  if (!el || v === 'coin') return;
  SCROLLS.set(
    v,
    [...el.querySelectorAll('*')]
      .filter((x) => x.scrollTop > 0 || x.scrollLeft > 0)
      .map((x) => [x, x.scrollTop, x.scrollLeft]),
  );
}
function putScroll(v) {
  const list = SCROLLS.get(v);
  if (!list) return;
  requestAnimationFrame(() => {
    for (const [x, t, l] of list)
      if (x.isConnected) {
        x.scrollTop = t;
        x.scrollLeft = l;
      }
  });
}
const PAGE_TITLE = {
  map: 'Map',
  positions: 'Whales',
  wallets: 'Your wallets',
  assets: 'Compare',
  carry: 'Funding',
  stocks: 'Stocks',
  predictions: 'Prediction markets',
  when: 'When',
  flow: 'Tape',
  chart: 'Chart',
  network: 'DEXs',
  screener: 'Signals',
};
// whose figures a page shows beside those of the DEXs: some of them ask to be named close by, and it is only fair for the others
const GECKO = ['Logos and market caps', ['CoinGecko', 'https://www.coingecko.com']], // the logos are on every row; a market cap shows once a row is opened
  SHARES = ['Shares', ['Nasdaq', 'https://www.nasdaq.com'], ['Yahoo Finance', 'https://finance.yahoo.com']],
  LENT = {
    markets: GECKO,
    coin: GECKO,
    share: SHARES,
    stocks: SHARES,
    network: ['Past weeks', ['DefiLlama', 'https://defillama.com']],
    when: ['Calendar', ['Forex Factory', 'https://www.forexfactory.com/calendar']],
    predictions: ['Odds', ['Polymarket', 'https://polymarket.com']],
  };
function credit(page) {
  const [what, ...who] = LENT[page] || [];
  putIn(
    $('#srcLbl'),
    what
      ? `${what} by ${who.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(' and ')}`
      : '',
  );
}
function setView(v) {
  if (v === 'spot') {
    S.kind = 'spot';
    savePrefs();
    v = 'markets';
    buildVenues();
    buildCats();
  }
  document.documentElement.dataset.view = v;
  if (S.view && S.view !== v) keepScroll(S.view);
  if (S.view === 'chart' && v !== 'chart') {
    tv.left = Date.now();
    const b = S.rows.get(S.chartSel)?.base;
    if (b) {
      COIN.last = b;
      localStorage.setItem('sl:lastCoin', b);
    }
  }
  if (xp.el && !xp.el.closest(`#view-${v}`)) closeXp();
  S.view = v;
  setPath(v);
  credit(v);
  // the page of an asset is what "Chart" opens: it is lit in the menu there too
  $$('.nav button').forEach((b) =>
    b.classList.toggle('on', b.dataset.view === v || (v === 'coin' && b.dataset.view === 'chart')),
  );
  {
    const n = $('.nav'),
      on = $('.nav button.on');
    if (n && on && n.scrollWidth > n.clientWidth)
      n.scrollLeft = on.offsetLeft - n.offsetLeft - (n.clientWidth - on.offsetWidth) / 2;
  } // a phone's tab bar shows the open page
  $$('.view').forEach((el) => {
    el.hidden = el.id !== `view-${v}`;
  });
  {
    const m = $('.nav .nm.on');
    $('#moreBtn').classList.toggle('on', !!m);
    $('#moreBtn span').textContent = m ? m.querySelector('b').textContent : 'More';
  }
  document.title = PAGE_TITLE[v] ? `${PAGE_TITLE[v]} · Prism` : `Prism · ${TAGLINE.replace('.', '').replace('E', 'e')}`;
  putScroll(v);
  {
    const q = new URLSearchParams(location.search);
    if (v !== 'chart') {
      q.delete('c');
      q.delete('l');
    }
    if (v !== 'positions') q.delete('w');
    else if (POS.wallet.a && POS.own && !NAV.restoring && !isMine(POS.wallet.a)) q.set('w', POS.wallet.a);
    const qs = q.toString();
    goUrl2(pathOf(v) + (qs ? `?${qs.replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%7E/g, '~')}` : ''));
  }
  if (v === 'chart' && tv.panes.length) savePanes();
  localStorage.setItem('sl:lastView', v);
  if (v === 'chart' && (S.rows.has(S.chartSel) || settled())) {
    loadTv(true);
    if (Date.now() - (tv.left || Infinity) > 60_000) refill();
  } // back after a while: the other charts of the page catch up too
  if (v === 'flow') {
    renderTape(true);
    loadLiqs();
    loadOrders();
  }
  if (v === 'stocks') {
    loadStocks();
    loadStudies();
  }
  if (v === 'predictions') loadPredictions();
  if (v === 'positions') {
    const w = (new URLSearchParams(location.search).get('w') || '').toLowerCase();
    if (isMine(w)) {
      history.replaceState(null, '', '/positions');
      return openOurs(w);
    }
    if (/^0x[0-9a-f]{40}$/.test(w)) POS.wallet.open(w);
    else if (NAV.restoring && POS.own) POS.wallet.close(false);
    POS.load();
  }
  if (v === 'wallets') MYW.open();
  if (v === 'when') paintWhen();
  if (v === 'carry') {
    $('#carryFee').value = FEE ?? '';
    loadFheat();
    loadFlips();
    if (Date.now() - COINS.at > 20_000) loadCoins();
  }
  if (v === 'screener') {
    loadScreener();
    scrTab(tabNow());
  }
  if (v === 'markets') {
    NOW.paint();
    drawKind();
  }
  if (S.pick !== S.venue || v === 'markets') buildVenues();
  sendFocus();
  Object.assign(dirty, { pulse: true, net: true, order: true, book: true, trades: true, sparks: true });
  for (const k of S.rows.keys()) dirty.rows.add(k);
  schedule();
}
/** The venue menu, the same on every page that has one: everything, those of Solana, or one of them. */
function buildVenues() {
  const opt = (id, l, note) =>
    `<button type="button" data-v="${id}" class="${S.venue === id ? 'on' : ''}" aria-pressed="${S.venue === id}">${isVenue(id) ? vdot(id) : ''}<span>${l}${note ? `<small>${note}</small>` : ''}</span></button>`;
  // on: the venues listed under their kind; the spot table has its own
  const menu = (on, note) =>
    `<div class="vm-g">${SCOPES.map(([id, l, n]) => opt(id, l, id ? n : note)).join('')}</div>${Object.entries(
      KIND_NAME,
    )
      .map(([kind, l]) => {
        const vs = on.filter((id) => VENUE_KIND[id] === kind);
        return vs.length
          ? `<div class="pk">${l}</div><div class="vm-g vs">${vs.map((id) => opt(id, VN(id))).join('')}</div>`
          : '';
      })
      .join('')}`;
  const html = menu([...PERPS], `${PERPS.size} together`),
    spot = menu(
      [...PERPS, ...[...SPOT_ON].filter((id) => !PERPS.has(id))].filter((id) => SPOT_ON.has(id)),
      `${SPOT_ON.size} places together`,
    );
  for (const dd of $$('.vdd')) {
    putIn(dd.querySelector('.dd-menu'), S.kind === 'spot' && dd.closest('#mktFilters') ? spot : html);
    putIn(dd.querySelector('.pickb span'), isVenue(S.venue) ? `${vdot(S.venue)}${VN(S.venue)}` : scopeName(S.venue));
    dd.querySelector('.pickb').classList.toggle('set', !!S.venue);
  }
}
buildVenues();
/** other venues, or another line per asset or market: the whole page is about something else */
function setScope(v) {
  S.venue = v;
  if (xp.el && !xp.el.closest('#mktBody')) closeXp();
  savePrefs();
  buildVenues();
  buildCats();
  if (S.view === 'flow') renderTape(true);
  Object.assign(dirty, { order: true, pulse: true });
  schedule();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.vdd [data-v]');
  if (b) setScope(b.dataset.v);
});
function segClick(sel, fn) {
  $(sel).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$(`${sel} button`).forEach((x) => x.classList.toggle('on', x === b));
    fn(b);
  });
}
$$('#winSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.win === S.win));
segClick('#winSeg', (b) => {
  S.win = +b.dataset.win;
  savePrefs();
  Object.assign(dirty, { order: true, pulse: true });
  schedule();
});
const keepTape = () => keepUI('tape', { side: S.tapeF.side, min: S.tapeF.min });
segSet('#tapeSide', 'side', S.tapeF.side);
segSet('#tapeMin', 'min', S.tapeF.min);
segClick('#tapeSide', (b) => {
  S.tapeF.side = b.dataset.side;
  keepTape();
  renderTape(true);
});
segClick('#tapeMin', (b) => {
  S.tapeF.min = +b.dataset.min;
  keepTape();
  renderTape(true);
});
segSet('#carryMin', 'min', UI.carryMin);
sortHead('#carryTable', CSORT, 'csort', () => renderCarry(), true);
segClick('#carryMin', (b) => {
  keepUI('carryMin', b.dataset.min);
  renderCarry();
});
$('#search').oninput = (e) => {
  S.q = e.target.value;
  dirty.order = true;
  schedule();
};
$('#assetSearch').oninput = () => CMP.paint();
addEventListener('resize', () => {
  if (S.view === 'assets') CMP.paint();
});
TP.sc.addEventListener(
  'scroll',
  () => {
    if (TP.sc.scrollTop <= 40) {
      if (TP.lim > TAPE_ROWS) {
        TP.lim = TAPE_ROWS;
        while ($('#tapeBody').children.length > TAPE_ROWS) $('#tapeBody').lastElementChild.remove();
        TP.rows.length = Math.min(TP.rows.length, TAPE_ROWS);
      }
      if (tapeQueue.length) renderTape();
      return;
    }
    if (TP.sc.scrollHeight - TP.sc.scrollTop - TP.sc.clientHeight > 600 || !TP.rows.length) return;
    const all = TP.all(),
      i = all.indexOf(TP.rows[TP.rows.length - 1]),
      more = i < 0 ? [] : all.slice(i + 1, i + 201);
    if (!more.length) return;
    $('#tapeBody').insertAdjacentHTML('beforeend', more.map((t) => tapeRow(t, false)).join(''));
    TP.rows.push(...more);
    TP.lim = TP.rows.length;
  },
  { passive: true },
);
$('#tapeNew').onclick = () => {
  TP.sc.scrollTop = 0;
  renderTape();
};
$('#tapeSearch').oninput = (e) => {
  S.tapeF.q = e.target.value;
  renderTape(true);
};
$('#tapePause').onclick = (e) => {
  S.tapeF.hold = !S.tapeF.hold;
  e.target.textContent = S.tapeF.hold ? 'Resume' : 'Hold';
  e.target.classList.toggle('on', S.tapeF.hold);
  if (!S.tapeF.hold) renderTape(true);
};
$('#mktTable').tHead.addEventListener('click', (e) => {
  const k = e.target.closest('th[data-sort]')?.dataset.sort;
  if (!k) return;
  S.sort = { key: k, dir: S.sort.key === k ? -S.sort.dir : k === 'base' ? 1 : -1 };
  savePrefs();
  dirty.order = true;
  schedule();
});
$('#mktTable').tHead.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.sort) {
    e.preventDefault();
    e.stopPropagation();
    e.target.click();
  }
});
$('#bySeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-by]');
  if (!b) return;
  S.by = b.dataset.by;
  savePrefs();
  buildCats();
  dirty.order = true;
  schedule();
});
/** the first page lists perps, or the spot market of the same assets */
function setKind(k) {
  if (S.kind !== k) {
    closeXp();
    S.kind = k;
    savePrefs();
    if (S.view === 'markets') history.replaceState(null, '', pathOf('markets') + location.search);
  }
  drawKind();
  buildVenues();
  buildCats();
  dirty.order = true;
  schedule();
}
function drawKind() {
  const spot = S.kind === 'spot';
  segSet('#kindSeg', 'k', S.kind);
  $('#mktTable').hidden = spot;
  $('#spotTable').hidden = !spot;
  $('#viewDD').hidden = spot;
  if (spot) {
    $('#resort').hidden = true;
    SPOTS.load();
  }
}
$('#kindSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setKind(b.dataset.k);
});
function clearFilters() {
  S.group = '';
  S.cat = '';
  S.q = '';
  $('#search').value = '';
  setScope('');
}
$('#mktBody').addEventListener('click', (e) => {
  if (e.target.closest('[data-clearf]')) return clearFilters();
  // another venue of the same asset: in place when the line stands for the asset, else at its own line
  if (e.target.closest('.xrow')) {
    const x = e.target.closest('.xv tr[data-k]');
    if (x && x.dataset.k !== S.open) {
      if (folded()) openXp(x.dataset.k, { after: xp.row, toggle: false });
      else showInTable(x.dataset.k);
    }
    return;
  }
  const tr = e.target.closest('tr.mrow');
  if (!tr) return;
  if (tr === xp.row) closeXp();
  else openXp(tr.dataset.k, { toggle: false });
});
for (const id of ['#carryBody', '#tapeBody'])
  $(id).addEventListener('click', (e) => {
    const w = e.target.closest('[data-w]');
    if (w) return openWallet(w.dataset.w);
    const el = e.target.closest('[data-k]');
    if (el) coinOf(el.dataset.k);
  });
$('#wlBody').onclick = (e) => {
  const row = e.target.closest('.wl-row');
  if (row && row.dataset.k !== S.chartSel) {
    S.chartSel = row.dataset.k;
    tv.nextAll = false;
    loadTv(true);
    $('.wl-body .wl-row.on')?.scrollIntoView({ block: 'nearest' });
  }
};
$$('.nav button').forEach((b) => (b.onclick = () => goView(b.dataset.view)));
// ⌘-click, ctrl-click or a middle click on a page name or a coin opens it in a new tab, like a link
function newTabTarget(e) {
  const nb = e.target.closest('.nav button[data-view]');
  if (nb) return pathOf(nb.dataset.view);
  const c = e.target.closest(
    '#rsiMap [data-b], #rsChart [data-b], #scrBody [data-b], #pmBody [data-b], #fdLists [data-b]',
  );
  const kr = e.target.closest(
      '#carryBody [data-k], #tapeBody [data-k], #bigTrades [data-k], #liqList [data-k], #map [data-k], #mktBody tr.mrow[data-k], #assetBody tr.mrow[data-k], #wlBody [data-k], #crBody [data-k], #coinVenBody [data-k]',
    ),
    kb = kr && S.rows.get(kr.dataset.k)?.base;
  if (kb) return `/coin/${encodeURIComponent(kb)}`;
  if (c) return `/coin/${encodeURIComponent(c.dataset.b)}`;
  return null;
}
document.addEventListener(
  'click',
  (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const u = newTabTarget(e);
    if (u) {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.open(u, '_blank', 'noopener');
    }
  },
  true,
);
document.addEventListener(
  'auxclick',
  (e) => {
    if (e.button !== 1) return;
    const u = newTabTarget(e);
    if (u) {
      e.preventDefault();
      window.open(u, '_blank', 'noopener');
    }
  },
  true,
);
$('#cmdkBtn').onclick = openPalette;
$('#palInput').oninput = () => {
  pal.i = 0;
  renderPalette();
};
$('#palette .pal-foot').onclick = (e) => {
  const t = e.target.closest('button')?.textContent;
  if (!t) return;
  $('#palInput').value = t;
  pal.i = 0;
  renderPalette();
  $('#palInput').focus();
};
$('#palList').onclick = (e) => {
  const r = e.target.closest('.pal-row');
  if (r) {
    pal.i = +r.dataset.i;
    pickPalette(e.shiftKey);
  }
};
$('#palette').onclick = (e) => {
  if (e.target.id === 'palette') closePalette();
};

function themeWord() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#themeToggle b').textContent = dark ? 'Light theme' : 'Dark theme';
  $('#themeToggle .ic').outerHTML = ic(dark ? 'sun' : 'moon');
}
themeWord();
function applyTheme(t) {
  if (!['dark', 'light'].includes(t)) t = 'dark';
  localStorage.setItem('sl:theme', t);
  const changed = document.documentElement.dataset.theme !== t;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]').content = t === 'light' ? '#f7f7f5' : '#000000';
  FLASH_C = null;
  themeWord();
  $$('[data-theme-set]').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === t));
  if (!changed) return;
  // charts read the palette when built: rebuild the open ones
  if (tv.panes.length) {
    destroyPanes();
    if (S.view === 'chart') loadTv(true);
  }
  if (COIN.chart) {
    COIN.n++;
    COIN.chart.destroy();
    COIN.chart = null;
    if (S.view === 'coin') {
      COIN.chart = makeCoinChart();
      loadCoinChart(COIN.base);
    }
  }
  if (S.open) openXp(S.open, { toggle: false });
  Object.assign(dirty, { pulse: true, net: true, book: true, order: true });
  schedule();
}
$$('[data-theme-set]').forEach((b) => (b.onclick = () => applyTheme(b.dataset.themeSet)));
$('#themeToggle').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$$('[data-theme-set]').forEach((b) =>
  b.classList.toggle('on', b.dataset.themeSet === document.documentElement.dataset.theme),
);
$$('[data-goto]').forEach(
  (a) =>
    (a.onclick = (e) => {
      e.preventDefault();
      goView(a.dataset.goto);
    }),
);

let keysFrom = null; // what had the focus before Help
const keysOpen = (v) => {
  if (v) keysFrom = document.activeElement;
  $('#keys').hidden = !v;
  if (v) $('#keysClose').focus();
  else keysFrom?.focus?.();
};
const SETS = createSettings({ esc });
$('#setsBtn').onclick = () => SETS.open();
// the four things of the first visit, and of Help
const FIRST = createFirst({
  before: $('#sum'),
  run: (id) => {
    if (id === 'cost' || id === 'wallet') return runAction(id);
    if (id === 'alert') return AL.open({ k: coinRows('ETH')[0]?.k, metric: 'price' });
    POS.pick('BTC');
    goView('positions');
  },
});
fillHelp($('#keys'), { first: FIRST, close: () => keysOpen(false), esc });
$('#keysBtn').onclick = () => keysOpen(true);
const LINKS = createMyLinks({
  VN,
  vdot,
  heard: (l) => {
    heardLinks(l);
    if (S.view === 'network') renderCompare();
  },
});
$('#linksBtn').onclick = () => LINKS.open();
$('#keysClose').onclick = () => keysOpen(false);
$('#keys').onclick = (e) => {
  if (e.target.id === 'keys') keysOpen(false);
};
// menus: opening one closes the others, Escape closes whichever is open
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-costs]');
  if (c) {
    closeMenus();
    const base = c.dataset.costs;
    if (S.view !== 'coin' || COIN.base !== base) openCoin(base);
    return void setTimeout(() => $('#coinBook').scrollIntoView({ block: 'start', behavior: 'smooth' }), 400);
  }
  if (e.target.closest('.trm a')) return void closeMenus();
  const b = e.target.closest('[data-trade]'),
    r = b && S.rows.get(b.dataset.trade);
  if (!r) return;
  const dd = b.parentElement,
    on = !dd.classList.contains('open');
  dd.classList.toggle('open', on);
  b.setAttribute('aria-expanded', String(on));
  if (!on) return;
  $('#tipcard').hidden = true;
  const m = dd.querySelector('.trm');
  m.innerHTML = tradeMenu(
    marketsOf(r.base).filter((x) => x.mid > 0),
    {
      k: r.k,
      VN,
      vdot,
      far: farOf,
      fee: feeFor,
      impact: (x) => poolImpact(x.venue, x.base, 1e4),
      borrow: isBorrow,
      tint: fhText,
    },
  );
  keepIn(m);
});
function closeMenus(but) {
  let n = 0;
  for (const x of $$('.dd.open'))
    if (!but || !(x === but || x.contains(but))) {
      x.classList.remove('open');
      x.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
      n++;
    }
  return n;
}
document.addEventListener(
  'click',
  (e) => {
    closeMenus(e.target.closest('.dd') || document.createElement('i'));
  },
  true,
);
// Tab was the last thing used to move: then Space and Enter belong to the focused button, not to the shortcuts
let byTab = false;
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Tab') byTab = true;
  },
  true,
);
window.addEventListener(
  'pointerdown',
  () => {
    byTab = false;
  },
  true,
);
$$('.grid th[data-s]').forEach((th) => {
  th.tabIndex = 0;
  th.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      th.click();
    }
  });
});
document.addEventListener('keydown', (e) => {
  if (SETS.isOpen) {
    if (e.key === 'Escape') SETS.close();
    return;
  }
  if (LINKS.isOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      LINKS.close();
    }
    return;
  }
  if (!$('#keys').hidden) {
    if (e.key === 'Escape' || e.key === '?') {
      e.preventDefault();
      keysOpen(false);
    }
    return;
  }
  if (e.key === '?' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) {
    e.preventDefault();
    keysOpen(true);
    return;
  }
  if (!$('#palette').hidden) {
    if (e.key === 'Escape') closePalette();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      pal.i = Math.max(0, Math.min(pal.list.length - 1, pal.i + (e.key === 'ArrowDown' ? 1 : -1)));
      renderPalette();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pickPalette(e.shiftKey);
    }
    return;
  }
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (e.key === 'Escape') {
    const f = document.activeElement;
    if (!$('#chartContext').hidden) closeChartContext();
    else if ($('#shareMenu') && !$('#shareMenu').hidden) $('#shareMenu').hidden = true;
    else if (AL.isOpen()) AL.close();
    else if (closeMenus()) f?.blur?.();
    else if (rulerOn() || drawOn()) {
      setRulerAll(false);
      setDrawAll(false);
      syncLayerUI();
    } else if (f?.closest?.('#chat')) chatOpen(false);
    else if (typing) {
      if (f.type === 'search' && f.value) {
        e.preventDefault();
        f.value = '';
        f.dispatchEvent(new Event('input', { bubbles: true }));
      } else f.blur();
    } else if (!$('#chat').hidden) chatOpen(false);
    else if (S.view === 'chart' && $('.tv').classList.contains('peek')) peek(false);
    else if (S.view === 'chart' && S.deep) DEEP.open(false);
    else if (S.view === 'chart' && tv.max) maxPane(tv.max);
    else if (S.open) closeXp();
    else if (VEN.open) closeVenue();
    return;
  }
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
    e.preventDefault();
    openPalette();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (
    (e.key === ' ' || e.key === 'Enter') &&
    byTab &&
    document.activeElement?.closest('button, a, summary, [tabindex]')
  )
    return;
  const views = ['markets', 'chart', 'positions', 'carry', 'stocks', 'when', 'map', 'flow', 'assets', 'network'];
  if (/^[0-9]$/.test(e.key)) {
    goView(views[(+e.key + 9) % 10]);
    e.preventDefault();
  } else if (e.key === 's' || e.key === 'S') setView('screener');
  else if (e.key === 'p' || e.key === 'P') setView('predictions');
  else if (e.key === 'y' || e.key === 'Y') setView('wallets');
  else if ((e.key === 'c' || e.key === 'C') && CHAT.on) {
    e.preventDefault();
    chatOpen($('#chat').hidden);
  } else if (e.key === 't' || e.key === 'T')
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  else if (e.key === 'w' || e.key === 'W') {
    S.win = S.win === 5 ? 30 : 5;
    savePrefs();
    $$('#winSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.win === S.win));
    Object.assign(dirty, { order: true, pulse: true });
    schedule();
  } else if (e.key === 'f' || e.key === 'F') {
    if (S.view === 'chart' && S.layout === 'fit') {
      e.preventDefault();
      marketPickerOpen(true);
    } else {
      const id = {
        markets: '#search',
        assets: '#assetSearch',
        flow: '#tapeSearch',
        chart: '#wlSearch',
        stocks: '#stkSearch',
        predictions: '#pmSearch',
      }[S.view];
      if (id) {
        e.preventDefault();
        $(id).focus();
        $(id).select();
      }
    }
  } else if ((e.key === 'u' || e.key === 'U') && S.view === 'markets') {
    dirty.order = true;
    schedule();
  } else if ((e.key === 'v' || e.key === 'V') && S.view === 'chart') setCompare(!S.compare);
  else if (e.key === 'a' || e.key === 'A') {
    e.preventDefault();
    AL.toggle();
  } else if ((e.key === 'n' || e.key === 'N') && S.view === 'chart') lowTab(NEWS.low === 'news' ? 'trades' : 'news');
  else if ((e.key === 'o' || e.key === 'O') && S.view === 'chart') DEEP.toggle();
  else if ((e.key === 'l' || e.key === 'L') && S.view === 'chart') flipLiq();
  else if ((e.key === 'm' || e.key === 'M') && S.view === 'chart') {
    if (S.layout !== '1') localStorage.setItem('sl:multi', S.layout);
    S.layout = S.layout === '1' ? fourAtMost(localStorage.getItem('sl:multi') || '4') : '1';
    localStorage.setItem('sl:layout', S.layout);
    setPanes();
  } else if (e.key === 'r' || e.key === 'R') {
    setRulerAll(!rulerOn());
    syncLayerUI();
  } else if (e.key === 'd' || e.key === 'D') {
    setDrawAll(!drawOn());
    syncLayerUI();
  } else if ((e.key === '[' || e.key === ']') && S.view === 'coin') {
    const i = MAIN_TFS.indexOf(COIN.tf);
    $(
      `#coinTf button[data-tf="${MAIN_TFS[Math.max(0, Math.min(MAIN_TFS.length - 1, i + (e.key === ']' ? 1 : -1)))]}"]`,
    )?.click();
  } else if (e.key === 'Enter' && S.view === 'coin') $('#coinChartBtn')?.click();
  else if (e.key === 'b' || e.key === 'B') {
    const b =
      S.rows.get(document.activeElement?.dataset?.k)?.base ||
      (S.view === 'coin' ? COIN.base : S.rows.get(S.view === 'chart' ? S.chartSel : S.open)?.base);
    if (b) {
      setStar(b);
      toast(FAV.has(b) ? `${b} starred` : `${b}: star removed`);
    }
  } else if ((e.key === '[' || e.key === ']') && S.view === 'chart') {
    const i = TFS.indexOf(S.tf),
      n = TFS[Math.max(0, Math.min(TFS.length - 1, i + (e.key === ']' ? 1 : -1)))];
    $(`#tvTf button[data-tf="${n}"]`)?.click();
  } else if (e.key === ' ') {
    e.preventDefault();
    S.paused = !S.paused;
    $('#pausedLbl').hidden = !S.paused;
    if (!S.paused) {
      Object.assign(dirty, { pulse: true });
      schedule();
    }
  } else if ((e.key === 'h' || e.key === 'H') && S.view === 'chart') {
    const p = tv.panes.includes(tv.hover) ? tv.hover : tv.panes[tv.active];
    if (p) {
      activate(tv.panes.indexOf(p));
      if (!p.chart.addLine()) toast('Point at the chart first, then press H');
    }
  } else if ((e.key === 'j' || e.key === 'k') && S.view === 'coin') {
    // the next asset of the list, as beside the large chart (the arrows scroll this page)
    const l = chartCoins($('#crSearch').value),
      i = l.findIndex((c) => c.r.base === COIN.base),
      n = l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'j' ? 1 : -1)))];
    if (n && n.r.base !== COIN.base) openCoin(n.r.base);
  } else if (
    (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') &&
    (S.view === 'markets' || S.view === 'chart')
  ) {
    e.preventDefault();
    const down = e.key === 'ArrowDown' || e.key === 'j';
    if (S.view === 'markets') {
      const i = S.open ? order.indexOf(rid(S.open)) : -1;
      const n = order[Math.max(0, Math.min(order.length - 1, i < 0 ? 0 : i + (down ? 1 : -1)))];
      if (n) {
        if (!rowEls.get(n)?.isConnected) {
          rowLim = Math.max(rowLim, order.indexOf(n) + 60);
          renderTable(true);
        }
        openXp(rowEls.get(n).dataset.k, { toggle: false });
        rowEls.get(n)?.scrollIntoView({ block: 'start' });
      }
    } else {
      const l = chartCoins($('#wlSearch').value),
        b = S.rows.get(S.chartSel)?.base,
        i = l.findIndex((c) => c.r.base === b),
        n = l[Math.max(0, Math.min(l.length - 1, i + (down ? 1 : -1)))];
      if (n && n.r.base !== b) {
        S.chartSel = n.r.k;
        loadTv(true);
        $('.wl-body .wl-row.on')?.scrollIntoView({ block: 'nearest' });
      }
    }
  } else if (e.key === 'Enter' && S.view === 'markets' && S.open) openChart(S.open);
});
window.addEventListener('resize', () => {
  Object.assign(dirty, { pulse: true, net: true, book: true });
  schedule();
});

// ------------------------------------------------------------------ stocks
// against the last close: the server keeps the price each share closed at and where its perp went since (stocks.js draws it)
const SINCE = { d: null, at: 0, px: new Map() },
  SK = { b: null },
  WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const stocksPage = () =>
  (SK.b ||= createStocks({
    $,
    putIn,
    dur,
    spark: sparkSVG,
    logo: (b) => {
      const r = anyOf(b);
      return r ? logo(r) : monogram(b);
    },
    inks: () => ({ up: cv('--up'), dn: cv('--dn') }),
    open: (b) => openCoin(b),
    lit: (b) => {
      for (const tr of $$('#stkBody tr.lit')) tr.classList.remove('lit');
      if (b) $(`#stkBody tr[data-b="${CSS.escape(b)}"]`)?.classList.add('lit');
    },
  }));
async function loadSince() {
  if (Date.now() - SINCE.at < 60_000) return;
  SINCE.at = Date.now();
  const d = await fetch('/api/stocks/since')
    .then((x) => x.json())
    .catch(() => null);
  if (d?.from && Object.keys(d.rows).length) SINCE.d = d;
  if (!d?.at) SINCE.at = Date.now() - 55_000;
  if (S.view === 'stocks') renderStocks();
}
/** every stock against the last price its share closed at; before an IPO there is none, so against its own perp at that hour */
const sinceClose = (all) =>
  !SINCE.d
    ? []
    : all
        .map((s) => {
          const r = SINCE.d.rows[s.base],
            a = anyOf(s.base),
            q = s.quote;
          return r?.ref > 0 && s.f.px
            ? {
                base: s.base,
                name: (a?.name || q?.name || s.base).replace(/,? Inc\.?$/, ''),
                cat: a?.cat || 'Other stocks',
                v: s.f.px / r.ref - 1,
                listed: !r.perp,
                px: s.f.px,
                last: r.ref,
                oi: s.f.oi || 0,
                city: q?.home && q.home.city !== 'New York' ? q.home.city : '',
              }
            : null;
        })
        .filter(Boolean);
const STK = { at: 0, rows: [], sel: null, timer: 0, cat: UI.stkCat || '' };
async function loadStocks() {
  clearTimeout(STK.timer);
  try {
    const d = await (await fetch('/api/stocks')).json();
    STK.rows = d.rows;
    STK.at = d.at;
    if (STK.one) putShare(STK.one);
  } catch {
    /* keep the last */
  }
  await Promise.all([loadSessions(), loadSince()]); // the market clock of the When page, so both always agree
  if (S.view === 'stocks') {
    renderStocks();
    STK.timer = setTimeout(loadStocks, SES.data && SINCE.d ? 30_000 : 4000);
  }
}
/** the share behind the page that is open: read again first, then every half minute */
async function loadShare(base = COIN.base) {
  if (coinRows(base)[0]?.group !== 'Stocks') return;
  loadSessions();
  const d = await fetch(`/api/share?base=${encodeURIComponent(base)}`)
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null);
  if (d?.row) {
    STK.one = d.row;
    putShare(d.row);
  }
}
const putShare = (row) => {
  const i = STK.rows.findIndex((x) => x.base === row.base);
  if (i < 0) STK.rows.push(row);
  else if ((row.quote?.at || 0) >= (STK.rows[i].quote?.at || 0)) STK.rows[i] = row;
};
/** how far the perp is from the share: at the minute the share last traded while its market works (shareGap in format.js), the perp of now against its last price once it is shut */
const premNow = (s, p) => shareGap(s?.quote, p);
// the share against its last regular close: Nasdaq's own change after 16:00 only counts the after-hours part
const todayOf = (s) => {
  const q = s.quote,
    f = s.facts;
  if (q?.last == null) return null;
  if (/^(Open|Pre-market)$/.test(mstat(q)[0]) || !f?.prevClose || Date.now() - f.at > 86400_000) return q.chg ?? null;
  return q.last / f.prevClose - 1;
};
/** the last day a share traded, on the calendar of its own market: "2026-12-24" */
const zoneOf = (q) => (q?.home && q.home.city !== 'New York' ? 'UTC' : 'America/New_York'); // Asia trades within one day of London's calendar
const tradeDay = (q) => {
  if (q?.home) return q.t ? new Date(q.t).toLocaleDateString('en-CA', { timeZone: zoneOf(q) }) : null;
  const d = Date.parse(`${/^\w{3} \d{1,2}, \d{4}/.exec(q?.ts || '')?.[0]} UTC`);
  return d > 0 ? new Date(d).toISOString().slice(0, 10) : null;
};
/** the day that change is of: "Today" while its market works, the name of its last day when it does not ("Thu" on a weekend) */
const shareDay = (l) => {
  const q = l.filter(tradeDay).sort((a, b) => tradeDay(b).localeCompare(tradeDay(a)))[0],
    day = tradeDay(q);
  return !day || day === new Date().toLocaleDateString('en-CA', { timeZone: zoneOf(q) })
    ? 'Today'
    : WEEKDAY[new Date(`${day}T12:00:00Z`).getUTCDay()].slice(0, 3);
};
const mstat = (q) => {
  if (q?.home) return q.status === 'Open' ? ['Open', 'up'] : ['Closed', 'muted'];
  const ph = SES.data?.clock?.us?.phase || q?.status;
  if (q && ph)
    return ph === 'Open'
      ? ['Open', 'up']
      : ph === 'Pre-market'
        ? ['Pre-market', 'warn']
        : ph === 'After hours'
          ? ['After hours', 'warn']
          : ph === 'Overnight'
            ? ['Overnight', 'muted']
            : ['Closed', 'muted'];
  return q ? ['Closed', 'muted'] : ['--', ''];
};
const capFmt = (v) => usd(v);
const dayName = (d) => new Date(`${d}T12:00:00Z`).toUTCString().slice(0, 11).replace(',', '');
const daysTo = (d) =>
  Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(new Date().toISOString().slice(0, 10))) / 86400_000);
// ------------------------------------------------------------------ stock studies: earnings reactions and weekend calls
const STU = { d: null, at: 0, mode: UI.stu || 'list' };
segSet('#stkMode', 'm', STU.mode);
function stuMode(m) {
  STU.mode = m;
  keepUI('stu', m);
  segSet('#stkMode', 'm', m);
  if (m === 'list') renderStudies();
  else loadStudies();
}
async function loadStudies() {
  if (STU.d && Date.now() - STU.at < 600_000) return renderStudies();
  STU.d = await fetch('/api/studies')
    .then((x) => x.json())
    .catch(() => null);
  STU.at = Date.now();
  renderStudies();
  if (S.view === 'stocks') renderStocks();
}
function renderStudies() {
  const d = STU.d,
    m = STU.mode;
  $('#stkTable').hidden = m !== 'list';
  $('#stuEarn').hidden = m !== 'earn';
  $('#stuWk').hidden = m !== 'wk';
  if (!d || m === 'list') return;
  const rowOf = (b) => [...S.rows.values()].find((x) => x.base === b),
    nm = (b) => {
      const r = rowOf(b);
      return r ? mk(r, { venue: false, name: false }) : esc(b);
    };
  const sm = d.summary,
    sq = ($('#stkSearch').value || '').trim().toLowerCase(),
    hit = (x) =>
      (!STK.cat || catOf(x.base) === STK.cat) &&
      (!sq ||
        stkFits(sq, x.base) ||
        (STK.rows.find((s) => s.base === x.base)?.quote?.name || '').toLowerCase().includes(sq)),
    none = sq ? `Nothing matches “${esc(sq)}”.` : '';
  if (!d.at) {
    $('#stuEarnBody').innerHTML = $('#stuWkBody').innerHTML =
      '<tr><td colspan="7" class="sub">Computing (about two minutes after a start).</td></tr>';
    return;
  }
  $('#stuEarnSub').textContent =
    `How much of the gap at the open after a report was in the perp by 09:00 in New York, half an hour before. ${sm.earnings === 1 ? 'One report' : `${sm.earnings} reports`} on record${sm.medianCalled != null ? `${sm.earnings > 1 ? ', typically' : ':'} ${(sm.medianCalled * 100).toFixed(0)}%` : ''}.`;
  $('#stuEarnBody').innerHTML =
    d.earnings
      .filter(hit)
      .map(
        (e) =>
          `<tr><td>${nm(e.base)}</td><td>${dayName(e.date)}</td><td class="r ${cls(e.surprise)}">${e.surprise == null ? '--' : `${e.surprise > 0 ? '+' : ''}${(+e.surprise).toFixed(1)}%`}</td><td class="r ${cls(e.shareGap)}">${pct(e.shareGap)}</td><td class="r ${cls(e.perpOvernight)}">${pct(e.perpOvernight)}</td><td class="r">${e.called == null ? '<span class="nil w">flat open</span>' : `${(e.called * 100).toFixed(0)}%`}</td><td class="r ${cls(e.shareMove)}">${pct(e.shareMove)}</td></tr>`,
      )
      .join('') ||
    `<tr class="empty"><td colspan="7">${none || "No report yet inside the perps' price history."}</td></tr>`;
  $('#stuWkSub').textContent =
    `The perp at 20:00 in New York the evening before the open, when no share trades yet, against where the share opened.${sm.rightWay != null ? ` ${(sm.rightWay * 100).toFixed(0)}% of ${callsOf(d)} calls in the right direction.` : ''}`;
  $('#stuWkBody').innerHTML =
    d.weekends
      .filter(hit)
      .map((w) => {
        const ok = rightCall(w);
        return `<tr><td>${nm(w.base)}</td><td class="w">${dayName(w.fri)} → ${dayName(w.mon)}</td><td class="r ${cls(w.said)}">${pct(w.said)}</td><td class="r ${cls(w.was)}">${pct(w.was)}</td><td class="r">${pct(Math.abs(w.miss)).replace('+', '')}</td><td>${ok == null ? '<span class="nil w">flat</span>' : ok ? '<span class="up w">yes</span>' : '<span class="dn w">no</span>'}</td></tr>`;
      })
      .join('') ||
    `<tr class="empty"><td colspan="6">${none || "No weekend inside the perps' price history yet."}</td></tr>`;
}
$('#stkMode')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-m]');
  if (b) stuMode(b.dataset.m);
});
// one line per share: what it costs on Nasdaq, the perp of the exchange that leads, and its most traded token on the spot markets
function stockRows() {
  const D = STK.rows
    .filter((s) => !s.quote?.home)
    .map((s) => tradeDay(s.quote))
    .filter(Boolean)
    .sort()
    .at(-1); // the day the column of changes is of
  return STK.rows
    .map((s) => {
      const f = figOf(s.base, '');
      if (!f) return null;
      const t = s.tokens?.[0],
        prem = premNow(s, f.px);
      const tprem = t?.basis != null && prem != null ? (1 + prem) / (1 + t.basis) - 1 : null,
        last = s.quote?.last; // the prices shown are those of the moment the share was read, so a line adds up
      return {
        ...s,
        f,
        prem,
        t,
        tprem,
        today: tradeDay(s.quote) < D ? null : todayOf(s),
        ppx: prem != null ? last * (1 + prem) : f.px,
        tpx: tprem != null ? last * (1 + tprem) : t?.px,
        tvol: (s.tokens || []).reduce((x, y) => x + (y.vol24 || 0), 0),
      };
    })
    .filter(Boolean);
}
const catOf = (b) => anyOf(b)?.cat || 'Other stocks',
  stkFits = (q, b) => !!fitsAsset(q, anyOf(b) || { base: b });
/** the shares that pass the search and the category, in the order picked */
function stkShown(all = stockRows()) {
  const q = ($('#stkSearch').value || '').trim().toLowerCase(),
    rows = all.filter(
      (s) =>
        (!STK.cat || catOf(s.base) === STK.cat) &&
        (!q ||
          stkFits(q, s.base) ||
          (s.quote?.name || '').toLowerCase().includes(q) ||
          (s.facts?.sector || '').toLowerCase().includes(q)),
    );
  return sortBy(rows, KSORT, {
    base: (s) => s.base,
    last: (s) => s.quote?.last,
    today: (s) => s.today,
    perp: (s) => s.f.px,
    prem: (s) => s.prem,
    tok: (s) => s.tpx,
    tprem: (s) => s.tprem,
    oi: (s) => s.f.oi,
    next: (s) => s.earnings?.date,
  });
}
/** how the last weekends went: one mark a stock, full when the perps had the direction of the next open right, hollow when they had it wrong */
function renderWeeks() {
  const el = $('#skWeeks'),
    d = STU.d,
    W = d?.weekends;
  if (!W?.length) {
    if (el.firstChild) putIn(el, '');
    return;
  }
  const by = new Map();
  for (const w of W) if (rightCall(w) != null) by.set(w.mon, [...(by.get(w.mon) || []), w]);
  const how = (w) => (rightCall(w) ? 0 : 1),
    most = Math.max(...[...by.values()].map((l) => l.length)),
    sm = d.summary,
    short = (x) => new Date(`${x}T12:00:00Z`).toUTCString().slice(5, 11).replace(/^0/, ''),
    // the weekend that has just been: the open it is set against comes with the prices of the day, once Wall Street has closed
    today = Date.parse(`${new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })}T12:00:00Z`),
    nth = new Date(today).getUTCDay(),
    monday = new Date(today - (nth - 1) * 864e5).toISOString().slice(0, 10),
    due = nth > 0 && nth < 6 && ![...by.keys()].some((x) => x >= monday);
  // every weekend the score counts
  const rows = [...by]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([mon, l]) => {
      const n = l.length,
        ok = l.filter((w) => !how(w)).length;
      return `<div class="sk-w"><span>${short(mon)}</span><div style="grid-template-columns:repeat(${most},minmax(0,1fr))">${l
        .sort((a, b) => how(a) - how(b) || Math.abs(b.was) - Math.abs(a.was))
        .map(
          (w) =>
            `<i class="${['ok', 'no'][how(w)]}" data-tip="${esc(`${w.base}\nPerps said ${pct(w.said)}\nIt opened ${pct(w.was)}`)}"></i>`,
        )
        .join('')}</div><b>${ok} of ${n}</b></div>`;
    });
  if (due) rows.unshift(`<div class="sk-w"><span>${short(monday)}</span><em>counted after the close</em></div>`);
  putIn(
    el,
    `<div class="sk-c"><b>Sunday’s perps called Monday</b><span><b>${Math.round(sm.rightWay * 100)}% right</b></span></div>${rows.join('')}<p>Read on Sunday at 20:00 in New York, when no share trades yet. A hollow mark is a stock its perp had wrong. A typical share opened ${pct(sm.medianGap).replace('+', '')} away from its last close, ${pct(sm.medianMiss).replace('+', '')} away from its perp.</p>`,
  );
}
/** the price of a share at home, and what the perp beside it is: "1,178,000 KRW in Seoul, closed" */
const homeTip = (q) =>
  q
    ? ` data-tip="${esc([q.home?.ccy ? `${q.home.px.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${q.home.ccy} in ${q.home.city}, ${q.status === 'Open' ? 'open' : 'closed'}` : '', pairOf(q) != null ? `Last traded at ${hm(q.t)} UTC. The perp beside it is the one of that minute` : 'Its last price. The perp beside it is the one of now'].filter(Boolean).join('\n'))}"`
    : '';
function renderStocks() {
  const q = ($('#stkSearch').value || '').trim().toLowerCase(),
    all = stockRows(),
    open = xp.stock && xp.el?.isConnected ? xp.stock.base : null;
  // the categories there are, the fullest first. One that has gone is no longer a choice
  const many = new Map();
  for (const s of all) many.set(catOf(s.base), (many.get(catOf(s.base)) || 0) + 1);
  if (STK.cat && all.length && !many.has(STK.cat)) STK.cat = '';
  putIn(
    $('#stkCat'),
    [['', all.length], ...[...many].sort((a, b) => b[1] - a[1])]
      .map(
        ([c, n]) =>
          `<button type="button" data-c="${esc(c)}" class="${c === STK.cat ? 'on' : ''}" aria-pressed="${c === STK.cat}">${c ? esc(catName(c)) : 'All'}<small>${n}</small></button>`,
      )
      .join(''),
  );
  let rows = stkShown(all);
  if (open) {
    const at = new Map([...$('#stkBody').children].filter((x) => x.dataset.b).map((x, i) => [x.dataset.b, i]));
    rows = rows.filter((s) => at.has(s.base)).sort((a, b) => at.get(a.base) - at.get(b.base));
  } // a row is open: the prices go on, the order waits
  stocksPage().paint({
    rows: sinceClose(all),
    us: SES.data?.clock?.us,
    line: (b) => SINCE.d?.rows[b]?.v,
    study: STU.d,
    shut: SINCE.d ? (SINCE.d.open - SINCE.d.from) / 3600_000 : 0,
  });
  renderWeeks();
  sortMark('#stkTable', KSORT);
  const said = shareDay(all.map((s) => s.quote).filter((q) => !q?.home));
  $('#stkTable th[data-s="today"]').textContent = said;
  // one scale for both columns, from zero to the largest gap listed; a gap too small to be seen on it has no bar
  const nil = '<span class="nil">--</span>',
    wide = Math.max(0.01, ...rows.flatMap((s) => [Math.abs(s.prem || 0), Math.abs(s.tprem || 0)])),
    off = (v) =>
      v == null
        ? nil
        : `<span class="dv ${v >= 0 ? 'p' : 'n'}">${Math.abs(v) / wide < 0.04 ? '' : `<i style="width:${((Math.abs(v) / wide) * 50).toFixed(1)}%"></i>`}</span><span class="${Math.abs(v) > 0.005 ? 'far' : ''}">${pct(v, 2)}</span>`;
  const lines = rows.map((s) => {
    const { f, t } = s,
      r = f.L,
      e = s.earnings,
      name = anyOf(s.base)?.name,
      firm = name && name !== s.base ? name.replace(/,? Inc\.?( Common Stock)?$/, '') : '',
      city = s.quote?.home && s.quote.home.city !== 'New York' ? s.quote.home.city : '',
      day = shareDay([s.quote]),
      at = tradedAt(s.quote),
      when = at ? `${at}<i> UTC</i>` : day !== said && s.quote?.last ? day : ''; // the hour of the last trade, or its day
    const tip =
      f.rs
        .slice(0, 12)
        .map((x) => {
          const g = gapRef(x);
          return `${VN(x.venue)}  ${px(s.prem != null && g != null ? s.ppx * (1 + gapRaw(x)) : x.mid)}${s.prem != null && g != null ? `  ${pct((1 + s.prem) * (1 + gapRaw(x)) - 1, 2)}` : ''}  OI ${usd(x.oi)}`;
        })
        .join('\n') + (f.rs.length > 12 ? `\nand ${f.rs.length - 12} more` : '');
    const ttip = (s.tokens || [])
      .map((x) => `${x.token} on ${VN(x.venue)}  ${px(x.px * (s.tpx / t.px))}  ${usd(x.vol24)} a day`)
      .join('\n');
    return `<tr data-b="${esc(s.base)}"${open === s.base ? ' class="open"' : ''}>
      <td><span class="stk-n">${mk(anyOf(s.base) || r, { venue: false, name: false })}<span class="sub">${esc(firm)}${city ? `<span class="ct">${firm ? ', ' : ''}${esc(city)}</span>` : ''}</span></span></td>
      <td class="r"${homeTip(s.quote)}><span class="pa">${when ? `<small class="sub at">${when}</small>` : ''}${s.quote?.last != null ? px(s.quote.last) : nil}</span></td>
      <td class="r ${cls(s.today)}">${s.today != null ? pct(s.today) : nil}</td>
      <td class="r" data-tip="${esc(tip)}">${vdot(r.venue)} ${px(s.ppx)}</td>
      <td class="r prm">${off(s.prem)}</td>
      <td class="r"${t ? ` data-tip="${esc(ttip)}"` : ''}>${t ? `${vdot(t.venue)} ${px(s.tpx)}` : nil}</td>
      <td class="r prm">${off(s.tprem)}</td>
      <td class="r">${usd(f.oi)}</td>
      <td>${e ? `${dayName(e.date)} <span class="sub"><span class="dd">${daysTo(e.date) === 0 ? 'today' : `in ${daysTo(e.date)}d`}</span><span class="tm">${e.time === 'before the open' ? ', before the open' : e.time === 'after the close' ? ', after the close' : ''}</span></span>` : nil}</td></tr>`;
  });
  putRows(
    $('#stkBody'),
    lines.length
      ? lines
      : [
          `<tr class="empty"><td colspan="9">${q ? `Nothing matches “${esc(q)}”.` : STK.rows.length && settled() ? 'No stock perps with open interest yet.' : 'Loading stocks…'}</td></tr>`,
        ],
  );
  // a perp that moved lights up for a moment
  for (const s of rows) {
    const p = s.ppx,
      was = SINCE.px.get(s.base);
    SINCE.px.set(s.base, p);
    if (was && p && was !== p) {
      const td = $('#stkBody')._rows?.get(s.base)?.el.children[3];
      if (td) flash(td, p - was);
    }
  }
  renderStockCal();
}
const eps = (x) => (Number.isFinite(x) ? `${x < 0 ? '−' : ''}$${Math.abs(x).toFixed(2)}` : '--');
function renderStockCal() {
  // coming up (next two months), then what reported in the last six weeks, each with the company's logo; one grid so columns line up
  const lg = (s) => {
    const r = S.rows.get(s.perps?.[0]?.k);
    return r ? logo(r) : monogram(s.base);
  };
  const mdy = (x) => {
    const m = /^(\d+)\/(\d+)\/(\d+)$/.exec(x || '');
    return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
  };
  const short = (d) => new Date(`${d}T00:00:00Z`).toUTCString().slice(5, 11);
  // what is typed above filters the reports too
  const q = ($('#stkSearch').value || '').trim().toLowerCase(),
    asked = (s) => (!STK.cat || catOf(s.base) === STK.cat) && (!q || stkFits(q, s.base));
  const up = STK.rows
    .filter((s) => s.earnings && asked(s))
    .sort((a, b) => a.earnings.date.localeCompare(b.earnings.date));
  const cutoff = new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10);
  const done = STK.rows
    .map((s) => ({ s, h: s.history?.[0], d: mdy(s.history?.[0]?.date) }))
    .filter((x) => x.d && x.d >= cutoff && asked(x.s))
    .sort((a, b) => b.d.localeCompare(a.d));
  let html = up.length
    ? '<div class="cal-sec cal-g soon"><b>Next reports</b><span class="r">EPS expected</span><span class="r">a year ago</span></div>'
    : '';
  html += up
    .map((s) => {
      const e = s.earnings,
        n = daysTo(e.date);
      return `<div class="cal-r cal-g soon" data-b="${esc(s.base)}">${lg(s)}<b>${esc(s.base)}</b><span class="sub"><span>${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : dayName(e.date)}</span> ${e.time === 'before the open' ? 'before open' : e.time === 'after the close' ? 'after close' : ''}</span><span class="r">${eps(e.est)}</span><span class="r sub">${eps(e.lastYear)}</span></div>`;
    })
    .join('');
  if (done.length)
    html +=
      '<div class="cal-sec cal-g past"><b>Reported</b><span class="r">EPS<span class="wd"> vs expected</span></span><span class="r">surprise</span></div>' +
      done
        .map(
          ({ s, h, d }) =>
            `<div class="cal-r cal-g past" data-b="${esc(s.base)}">${lg(s)}<b>${esc(s.base)}</b><span class="sub">${short(d)}</span><span class="r">${eps(h.eps)} <span class="sub">vs ${eps(h.est)}</span></span><span class="r ${h.surprise == null ? '' : h.surprise >= 0 ? 'up' : 'dn'}">${h.surprise == null ? '--' : `${h.surprise >= 0 ? '+' : ''}${(+h.surprise).toFixed(1)}%`}</span></div>`,
        )
        .join('');
  $('#stkCal').innerHTML =
    html ||
    `<div class="sub pad">${STK.rows.length ? (q ? 'No report in the next two months for what you typed.' : 'No reports scheduled in the next two months.') : 'Loading the calendar…'}</div>`;
}
$('#stkBody').addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'touch') SK.b?.heat(e.target.closest('tr[data-b]')?.dataset.b || null);
});
$('#stkBody').addEventListener('pointerleave', () => SK.b?.heat(null));
$('#stkBody').addEventListener('click', (e) => {
  if (e.target.closest('.xrow')) {
    const x = e.target.closest('.xv tr[data-k]');
    if (x && x.dataset.k !== S.open) openXp(x.dataset.k, { after: xp.row, cols: 9, toggle: false, stock: xp.stock });
    return;
  }
  const tr = e.target.closest('tr[data-b]');
  if (!tr) return;
  const s = STK.rows.find((x) => x.base === tr.dataset.b),
    k = s && figOf(s.base, '')?.L.k;
  if (!k) return;
  STK.sel = s.base;
  openXp(k, { after: tr, cols: 9, stock: s });
});
$('#stkCal').addEventListener('click', (e) => {
  const r = e.target.closest('[data-b]');
  if (!r) return;
  if (STU.mode !== 'list') stuMode('list');
  if ($('#stkSearch').value && !$(`#stkBody tr[data-b="${CSS.escape(r.dataset.b)}"]`)) {
    $('#stkSearch').value = '';
    userStocks();
  }
  const tr = $(`#stkBody tr[data-b="${CSS.escape(r.dataset.b)}"]`);
  if (tr) {
    if (xp.stock?.base !== r.dataset.b) tr.click();
    tr.scrollIntoView({ block: 'start' });
  }
});
const userStocks = () => {
  closeXp();
  renderStocks();
  renderStudies();
};
$('#stkSearch').oninput = userStocks;
$('#stkCat').addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (!b) return;
  STK.cat = b.dataset.c === STK.cat ? '' : b.dataset.c;
  keepUI('stkCat', STK.cat);
  userStocks();
  $('#stkCat .on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
});
// The kinds are wider than their row on most screens. It fades at the side where more of them wait, and a mouse wheel moves it sideways: a trackpad already did.
{
  const c = $('#stkCat'),
    ends = () => {
      const more = `${c.scrollLeft > 1 ? 'l' : ''}${c.scrollLeft + c.clientWidth < c.scrollWidth - 1 ? 'r' : ''}`;
      if (c.dataset.more !== more) c.dataset.more = more;
    };
  c.addEventListener('scroll', ends, { passive: true });
  new ResizeObserver(ends).observe(c);
  new MutationObserver(ends).observe(c, { childList: true });
  c.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const to = Math.max(0, Math.min(c.scrollWidth - c.clientWidth, c.scrollLeft + e.deltaY));
      if (to === c.scrollLeft) return; // at its end, or nothing to move: the page scrolls on
      e.preventDefault();
      c.scrollLeft = to;
    },
    { passive: false },
  );
}
sortHead('#stkTable', KSORT, 'ksort', userStocks, true);

// ------------------------------------------------------------------ the DEXs, side by side (dexs.js)
const VSORT = { key: null, dir: -1, ...UI.vsort },
  VEN = { b: UI.venCoin || 'BTC' };
/** Every DEX or only Solana's: the choice every page shares. A single DEX picked elsewhere is no filter here */
const venGroup = () => (isVenue(S.pick) ? '' : S.pick || '');
/** the markets of the asset compared: their books are read while the page is open */
const venueKeys = () =>
  S.view === 'network' && DX.mode_ === 'figures'
    ? marketsOf(VEN.b)
        .filter((r) => venueMeta(r.venue)?.covers?.book && inScope(r.venue, venGroup()))
        .map((r) => r.k)
    : [];
function venueFigures(scope = '') {
  const by = new Map(),
    own = new Map();
  for (const r of oiRows()) {
    if (!inScope(r.venue, scope)) continue;
    const x = by.get(r.venue) || { n: 0, oi: 0, vol: 0, lev: 0 };
    x.n++;
    x.oi += r.oi;
    x.vol += r.vol24 || 0;
    x.lev = Math.max(x.lev, r.maxLev || 0);
    by.set(r.venue, x);
  }
  for (const r of marketsOf(VEN.b)) if (r.mid > 0 && !((own.get(r.venue)?.oi || 0) > (r.oi || 0))) own.set(r.venue, r);
  return S.venues
    .filter((v) => by.has(v.id))
    .map((v) => {
      const x = by.get(v.id),
        c = own.get(v.id);
      return {
        v,
        ...x,
        lev: x.lev || null,
        turn: x.oi > 0 ? x.vol / x.oi : null,
        c,
        fee: c ? feeFor(c) : null,
        spread: c?.spread ?? null,
        depth: c?.depth ?? null,
        fund: c && !isBorrow(c) ? (c.rate1h ?? null) : null,
      };
    })
    .sort((a, b) => b.oi - a.oi);
}
/** what a market order loses, a buy and a sell averaged: the fee, and the way through the book as it is now. from: the book is not here yet, or a pool does not say what size costs.
 *  spread: the one of that book */
function orderCost(r, usd) {
  const fee = feeFor(r) * usd;
  if (!venueMeta(r.venue)?.covers?.book) {
    if (r.spread != null) return { v: fee + (r.spread / 2) * usd };
    const i = poolImpact(r.venue, r.base, usd);
    return i == null ? { v: fee, from: true } : { v: fee + (i / 1e4) * usd };
  }
  const b = S.books.get(r.k);
  if (!b?.bids?.length || !b.asks?.length || Date.now() - b.at > 60_000)
    return r.spread != null ? { v: fee + (r.spread / 2) * usd, from: true } : null;
  const u = fill(side(b, 'ask', r.venue), usd, 'ask'),
    d = fill(side(b, 'bid', r.venue), usd, 'bid');
  const [lo, hi] = b.top || [b.bids[0][0], b.asks[0][0]],
    spread = (hi - lo) / ((hi + lo) / 2); // of this very book, so that the two columns say one moment
  return u.short || d.short ? { short: true, spread } : { v: fee + ((u.bps + d.bps) / 2e4) * usd, spread };
}
const V_UP = ['fee', 'spread', 'cost']; // the lowest is the best: it comes first
const DX = createDexs({
  $,
  UI,
  keepUI,
  putIn,
  putRows,
  icon: vdot,
  logo,
  ink: () => venueInks(document.documentElement.dataset.theme === 'light'),
  tint: fhText,
  per: () => FUNIT_LABEL[FUNIT.u],
  noSpread,
  figures: () => venueFigures(venGroup()),
  whole: venGroup,
  coin: () => VEN.b,
  cost: orderCost,
  hist: () => fetch('/api/dexhist').then((r) => r.json()),
  state: () => NOW.data.state,
  spark: sparkSVG,
  sorted: (F) => {
    sortMark('#vCmp', VSORT);
    return sortBy([...F], VSORT, {
      venue: (f) => f.v.name,
      cost: (f) => (f.cost?.from ? null : f.cost?.v),
      ...Object.fromEntries(
        ['oi', 'grow', 'vol', 'turn', 'n', 'lev', 'fee', 'spread', 'depth', 'fund'].map((k) => [k, (f) => f[k]]),
      ),
    });
  },
  rows: (id) => oiRows().filter((r) => r.venue === id),
  of: marketsOf,
  borrow: isBorrow,
  links: (id, r, name) => openLink(id, r, name) + joinLink(id, name),
  openChart,
  markets: (id) => {
    S.by = 'market';
    setScope(id);
    setView('markets');
  },
  moded: () => {
    sendFocus();
    renderNetwork();
  },
});
function renderCompare() {
  if (!S.venues.length) return DX.paint();
  sendFocus();
  const scope = venGroup(),
    n = (s) => S.venues.filter((v) => inScope(v.id, s)).length,
    near = [
      ...new Set(
        ['BTC', 'ETH', 'SOL', S.rows.get(S.chartSel)?.base, COIN.base, VEN.b].filter(
          (b) => b && marketsOf(b).length > 1,
        ),
      ),
    ].slice(0, 5);
  if (!near.includes(VEN.b) && marketsOf(VEN.b).length) near.push(VEN.b);
  putIn(
    $('#venGrp'),
    SCOPES.map(
      ([id, l]) =>
        `<button type="button" data-v="${id}" class="${scope === id ? 'on' : ''}" aria-pressed="${scope === id}">${id ? l : 'All'} <span class="sub">${n(id)}</span></button>`,
    ).join(''),
  );
  putIn(
    $('#venCoin'),
    near
      .map(
        (b) =>
          `<button type="button" data-b="${esc(b)}" class="${b === VEN.b ? 'on' : ''}" aria-pressed="${b === VEN.b}">${esc(b)}</button>`,
      )
      .join(''),
  );
  putIn($('#venPaid'), paid());
  DX.paint();
}
sortHead('#vCmp', VSORT, 'vsort', renderCompare, true, V_UP);
$('#venGrp').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v]');
  if (b) {
    setScope(b.dataset.v);
    DX.paint(true);
    renderCompare();
  }
});
$('#venCoin').addEventListener('click', (e) => {
  const b = e.target.closest('[data-b]');
  if (b) {
    VEN.b = b.dataset.b;
    keepUI('venCoin', VEN.b);
    sendFocus();
    renderCompare();
  }
});

// ------------------------------------------------------------------ chat: only when the server opens one (PRISM_CHAT=1)
const CHAT = { on: false, msgs: [], unread: 0, model: 'rules' };
const chatName = () => localStorage.getItem('sl:chatName') || '';
$('#chatName').value = chatName();
function chatLog(d) {
  CHAT.on = true;
  $('#chatBtn').hidden = $('#chatKey').hidden = false;
  CHAT.model = d.model;
  CHAT.msgs = d.msgs || [];
  renderChat(true);
}
function chatAdd(m) {
  CHAT.msgs.push(m);
  if (CHAT.msgs.length > 200) CHAT.msgs.shift();
  if ($('#chat').hidden && m.name !== chatName()) CHAT.unread++;
  renderChat();
}
function chatDel(d) {
  CHAT.msgs = CHAT.msgs.filter((m) => m.id !== d.id);
  renderChat();
}
function chatOpen(v) {
  $('#chat').hidden = !v;
  $('#chatBtn').classList.toggle('on', v);
  if (v) {
    CHAT.unread = 0;
    renderChat(true);
    (chatName() ? $('#chatText') : $('#chatName')).focus();
  }
  badge();
}
function badge() {
  const b = $('#chatN');
  b.hidden = !CHAT.unread;
  b.textContent = CHAT.unread > 99 ? '99+' : CHAT.unread;
  $('#toolDot').hidden = !CHAT.unread;
}
function renderChat(jump) {
  badge();
  if ($('#chat').hidden) return;
  const list = $('#chatList'),
    near = jump || list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  $('#chatRules').textContent =
    `Talk markets, not people. No links, @handles, insults, hate, threats, scams, pump calls or personal details. One message every 5s; messages disappear after 24h.${CHAT.model === 'claude' ? ' Every message is checked by Claude before it posts.' : ''}`;
  list.innerHTML = CHAT.msgs.length
    ? CHAT.msgs
        .map(
          (m) =>
            `<div class="cm" data-id="${m.id}"><span class="ct">${hm(m.t)}</span><b style="color:hsl(${hue(m.name)} 55% ${document.documentElement.dataset.theme === 'light' ? 38 : 66}%)">${esc(m.name)}</b><span class="cmx">${esc(m.text)}</span><button class="crep" data-tip="Report: three reports hide a message for everyone">report</button></div>`,
        )
        .join('')
    : '<div class="sub chat-empty">No messages yet. Say what you see in the markets.</div>';
  if (near) list.scrollTop = list.scrollHeight;
}
$('#chatBtn').onclick = () => chatOpen($('#chat').hidden);
$('#chatClose').onclick = () => chatOpen(false);
$('#chatList').addEventListener('click', async (e) => {
  const b = e.target.closest('.crep');
  if (!b) return;
  const id = b.closest('.cm').dataset.id;
  b.disabled = true;
  b.textContent = 'reported';
  fetch('/api/chat/report', { method: 'POST', body: JSON.stringify({ id }) }).catch(() => {});
});
$('#chatForm').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('#chatName').value.trim(),
    text = $('#chatText').value.trim(),
    err = $('#chatErr');
  if (!text) return;
  localStorage.setItem('sl:chatName', name);
  err.textContent = '';
  $('#chatText').disabled = true;
  try {
    const r = await (await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ name, text }) })).json();
    if (r.ok) $('#chatText').value = '';
    else err.textContent = r.error;
  } catch {
    err.textContent = 'Could not reach the server.';
  }
  $('#chatText').disabled = false;
  $('#chatText').focus();
};
$('#chatName').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('#chatText').focus();
  }
});
$('#chatText').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    $('#chatForm').requestSubmit();
  }
});

// ------------------------------------------------------------------ the top bar: its menus, More (the other pages) and tools (chat, theme, shortcuts), and the mark
for (const dd of $$('#moreDD, #toolDD, .vdd, #viewDD, #mapDD, #psDex, #tvStep')) {
  const btn = dd.querySelector('button'),
    items = () => [...dd.querySelectorAll('.dd-menu :is(button, a)')].filter((x) => x.offsetWidth);
  const set = (v) => {
    dd.classList.toggle('open', v);
    btn.setAttribute('aria-expanded', String(v));
    if (v) {
      $('#tipcard').hidden = true;
      keepIn(dd.querySelector('.dd-menu'));
    }
  };
  btn.onclick = () => set(!dd.classList.contains('open'));
  dd.querySelector('.dd-menu').addEventListener('click', (e) => {
    if (e.target.closest('button, a')) set(false);
  });
  dd.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    if (!dd.classList.contains('open')) set(true);
    const l = items(),
      n = l.indexOf(document.activeElement);
    l[(n + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus();
  });
}
const MARK =
  '<svg class="mark" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 7 L6.50 40 L11.50 40 Z" fill="currentColor" opacity="0.35"/><path d="M24 7 L12.50 40 L17.50 40 Z" fill="currentColor" opacity="0.48"/><path d="M24 7 L18.50 40 L23.50 40 Z" fill="currentColor" opacity="0.61"/><path d="M24 7 L24.50 40 L29.50 40 Z" fill="currentColor" opacity="0.74"/><path d="M24 7 L30.50 40 L35.50 40 Z" fill="currentColor" opacity="0.87"/><path d="M24 7 L36.50 40 L41.50 40 Z" fill="currentColor" opacity="1.00"/></svg>';
$('#brandName').innerHTML = `${MARK}<span>Prism</span>`;
const coinPath = /^\/coin\/([^/]+)/.exec(location.pathname),
  chartOf = /^\/chart\/([^/]+)/.exec(location.pathname);
let initial = location.pathname === '/' ? '' : coinPath ? 'coin' : viewOf(location.pathname);
if (initial === null) {
  history.replaceState(null, '', '/');
  initial = 'markets';
} // an address that names no page: home
// opening Prism at its plain address (typed, bookmarked, the prism command) goes back to the page you were last on;
// a click on the Prism name inside the app still goes home
{
  const last = localStorage.getItem('sl:lastView'),
    inApp = document.referrer && new URL(document.referrer).origin === location.origin;
  if (!initial && !location.search && last && last !== 'markets' && !inApp) {
    initial = last;
    if (last.startsWith('coin/')) history.replaceState(null, '', `/${last}`);
  }
}
// "Chart" opened by its plain address is the page of the asset last looked at. An address that names its markets,
// or the large chart when that is where it was left, opens the large chart
if (initial === 'chart' && !chartOf && !/[?&]c=/.test(location.search) && UI.chart !== 'full')
  initial = `coin/${localStorage.getItem('sl:lastCoin') || 'BTC'}`;
if (VIEWS.includes(initial)) setView(initial);
else drawKind();
// a coin link waits for that coin's first prices (saying so), and gives up with a message if no venue lists it
const coinGo = coinPath || /^coin\/([^/]+)/.exec(initial);
if (coinGo) {
  const want = decodeURIComponent(coinGo[1]).toUpperCase(),
    t0 = Date.now();
  let said = false;
  const here = location.pathname;
  const go = () => {
    if (location.pathname !== here) return; // gone to another page meanwhile
    if (coinRows(want).length) return openCoin(want);
    if (!said && Date.now() - t0 > 1200) {
      said = true;
      toast(`Loading ${want} across every DEX…`);
    }
    if (Date.now() - t0 > 20_000 && S.rows.size > 50) {
      toast(`No perp named ${want} on the DEXs here`);
      history.replaceState(null, '', '/');
      setView('markets');
      return;
    }
    setTimeout(go, 500);
  };
  go();
}
// /chart/BTC is the chart of that asset, on the market that leads it
if (chartOf) {
  const want = decodeURIComponent(chartOf[1]).toUpperCase(),
    t0 = Date.now(),
    go = () => {
      const r = figOf(want, '')?.L;
      if (r) return openChart(r.k);
      if (Date.now() - t0 < 20_000) setTimeout(go, 200);
      else toast(`No perp named ${want} on the DEXs here`);
    };
  go();
}
createRows();
connect();
// back and forward (trackpad swipe, mouse buttons, ⌘[ ⌘]): show the page the address now names, without adding an entry
NAV.ready = true;
window.addEventListener('popstate', () => {
  NAV.restoring = true;
  try {
    const m = /^\/coin\/([^/]+)/.exec(location.pathname),
      v = viewOf(location.pathname);
    if (m) {
      const b = decodeURIComponent(m[1]).toUpperCase();
      if (coinRows(b).length) openCoin(b);
    } else if (v) {
      if (v === 'markets') S.kind = /^\/spot\b/.test(location.pathname) ? 'spot' : 'perp';
      setView(v);
      if (v === 'markets') {
        buildVenues();
        buildCats();
      }
    }
  } finally {
    NAV.restoring = false;
  }
});
// header propositions: the market names they list open the market
