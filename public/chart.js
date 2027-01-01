// The chart: candles + volume, overlays (EMA, Bollinger, VWAP), RSI / MACD panes,
// other venues overlaid on the same scale, horizontal lines, and live updates from the trade stream.
import {
  createChart,
  createSeriesMarkers,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
} from '/vendor/lightweight-charts.mjs';
import { ema, bollinger, vwap, rsi, macd, INDICATORS, indColor } from '/indicators.js';
import { esc, px, pxDecimals, pct, gapText, VENUE_COLOR, venueInks, VENUE_SHORT, usd, stored } from '/format.js';
import { liveBlend, samples } from '/blend.js';
import { candlesOne, keptOne, unitOf } from '/unit.js';
import { isLevel, isTrend } from '/settingsfile.js';

export const TFS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '12h', '1d', '1w'];
export const MAIN_TFS = ['1m', '5m', '15m', '1h', '4h', '1d']; // as buttons; the others sit in a small menu next to them
const STEP = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '12h': 43200,
  '1d': 86400,
  '1w': 604800,
};
const venueLabel = (m) => (m.venue === 'all' ? 'All DEXs' : VENUE_SHORT[m.venue] || m.venue);
export const allDexs = (r) => ({ ...r, venue: 'all', sym: r.base });
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function baseOptions() {
  return {
    autoSize: true,
    layout: {
      background: { color: 'transparent' },
      textColor: css('--muted') || '#767676',
      fontFamily: "'Geist Mono', ui-monospace, monospace",
      fontSize: 11,
      panes: { separatorColor: css('--line2') || '#2a2a2a', separatorHoverColor: '#444', enableResize: true },
      attributionLogo: false, // no mark on the charts: the line and the link the library's licence asks for are in the menu (index.html, .hd-made)
    },
    grid: { vertLines: { color: css('--line') || '#1c2128' }, horzLines: { color: css('--line') || '#1c2128' } },
    rightPriceScale: { borderColor: css('--line2') || '#2a2a2a', entireTextOnly: true }, // a price that would be cut at an edge is left out
    timeScale: { borderColor: css('--line2') || '#2a2a2a', timeVisible: true, secondsVisible: false, rightOffset: 6 },
    crosshair: {
      mode: 0,
      vertLine: { color: css('--dim'), style: 2, labelBackgroundColor: css('--label') || '#2a2a2a' },
      horzLine: { color: css('--dim'), style: 2, labelBackgroundColor: css('--label') || '#2a2a2a' },
    },
    localization: { timeFormatter: (t) => new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ') + ' UTC' },
  };
}

const line = (color, width = 1.5) => ({
  color,
  lineWidth: width,
  priceLineVisible: false,
  lastValueVisible: false,
  crosshairMarkerVisible: false,
});

// Candles with no trading (open = high = low = close, no volume, same price as the one before) are dropped:
// a stock perp whose home market is shut, or a market before it listed, would otherwise draw long flat lines.
// The time axis then skips those hours, as stock charts do outside the session.
function alive(list, next) {
  const out = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    const flat = c.open === c.high && c.high === c.low && c.low === c.close && !(c.volume > 0);
    if (flat && (!prev || prev.close === c.close)) continue;
    out.push(c);
  }
  // a leading run that matches the newer page's first price is also dead air
  if (next)
    while (
      out.length &&
      out[out.length - 1].close === next.open &&
      out[out.length - 1].open === out[out.length - 1].close &&
      !(out[out.length - 1].volume > 0)
    )
      out.pop();
  return out;
}
// candles already fetched are shown at once for two minutes (theme switch, reopening a market, toggling a timeframe back), then
// brought up to now; the sixty charts asked for last are kept
const CANDLE_CACHE = new Map();
function keepCandles(k, r) {
  if (!r.candles?.length) return;
  CANDLE_CACHE.delete(k);
  CANDLE_CACHE.set(k, { at: Date.now(), r });
  if (CANDLE_CACHE.size > 60) CANDLE_CACHE.delete(CANDLE_CACHE.keys().next().value);
}

// what is drawn on every chart, one switch for all of them (remembered): liquidation heatmap, liquidation levels on the
// right edge, economic events, market hours; volume profile and volume bars live in each chart's indicator set
export const LAYERS = Object.assign(
  {
    heat: true,
    levels: true,
    events: true,
    hours: true,
    smooth: false,
    legend: true,
    legLiq: true,
    keylv: false,
    topliq: false,
    waits: true,
  },
  stored('sl:layers', {}),
);
const CHARTS = new Set();
/** what another file draws over every chart, on a canvas of its own (mylines.js: your positions) */
export const OVER = { draw: null };
export function setLayer(k, on) {
  if (k === 'vp' || k === 'vol') {
    for (const c of CHARTS) {
      const s2 = new Set(c.ind);
      if (on) s2.add(k);
      else s2.delete(k);
      c.setInd(s2);
    }
    return;
  }
  LAYERS[k] = on;
  localStorage.setItem('sl:layers', JSON.stringify(LAYERS));
  for (const c of CHARTS) c.redraw();
}
/** the indicators of every chart at once */
export function setIndAll(ids) {
  localStorage.setItem('ind', JSON.stringify([...ids]));
  for (const c of CHARTS) c.setInd(new Set(ids));
}
const RULER_ON = { v: false };
export function setRulerAll(on) {
  RULER_ON.v = on;
  if (on) DRAW_ON.v = false;
  for (const c of CHARTS) c.setRuler(on);
}
export const rulerOn = () => RULER_ON.v;
const DRAW_ON = { v: false };
export function setDrawAll(on) {
  DRAW_ON.v = on;
  if (on) RULER_ON.v = false;
  for (const c of CHARTS) c.setDraw(on);
}
export const drawOn = () => DRAW_ON.v;
export function tvChart(host, { legend, note, compact = false, big = false, focus } = {}) {
  let mix = null,
    total = 0,
    borrowed = '';
  function useMix(r) {
    total = r.total || 0;
    const last = r.candles?.at(-1);
    mix = last && r.keys?.length ? liveBlend(r.keys, r.seed, STEP[tf], last.time) : null;
    focus?.();
  }
  let boxW = 900; // the chart's width, kept by the observer below: reading it on every move would force a layout
  // the chart lives in an absolutely positioned layer so its own size can never push the host larger
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const layer = document.createElement('div');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden';
  host.prepend(layer);
  const chart = createChart(layer, baseOptions());
  if (big) chart.applyOptions({ layout: { fontSize: 15 }, timeScale: { rightOffset: 3 } });
  const UP = css('--up') || '#2fcf78',
    DN = css('--dn') || '#ff5872';
  // opening hours of the underlying market (stocks, commodities, FX): full-height bands behind the candles
  const light = document.documentElement.dataset.theme === 'light';
  const hcv = document.createElement('canvas');
  hcv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:0';
  layer.style.zIndex = '1';
  host.prepend(hcv);
  const ACC = css('--yellow') || '#a68bff',
    MUT = css('--muted') || '#767676';
  let hours = null,
    hoursFetched = '';
  const phaseOf = (t) => {
    const sp = hours?.spans;
    if (!sp) return null;
    let lo = 0,
      hi = sp.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (sp[m][1] <= t) lo = m + 1;
      else if (sp[m][0] > t) hi = m - 1;
      else return sp[m];
    }
    return null;
  };
  // x of a place between two bars: the library only knows whole bars and answers 0 for the rest
  const atLg = (i) => {
    const ts = chart.timeScale(),
      a = Math.floor(i),
      x = ts.logicalToCoordinate(a);
    return x == null || a === i ? x : x + (i - a) * (ts.logicalToCoordinate(a + 1) - x);
  };
  // x of any instant, between candles too
  function xOf(t) {
    const n = bars.length;
    if (!n) return null;
    const step = STEPS[tf] || 60;
    let lo = 0,
      hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (bars[m].time <= t) lo = m;
      else hi = m - 1;
    }
    const i = bars[lo].time > t ? (t - bars[0].time) / step : lo + Math.min(1, (t - bars[lo].time) / step);
    return atLg(i);
  }
  let dead = false,
    legW = 0;
  function drawHours() {
    if (dead) return;
    const W = layer.clientWidth,
      H = layer.clientHeight,
      dpr = devicePixelRatio || 1;
    if (hcv.width !== Math.round(W * dpr) || hcv.height !== Math.round(H * dpr)) {
      hcv.width = Math.round(W * dpr);
      hcv.height = Math.round(H * dpr);
      hcv.style.width = `${W}px`;
      hcv.style.height = `${H}px`;
    }
    const g = hcv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const plotW = W - (chart.priceScale('right').width() || 60),
      fullH = H - (chart.timeScale().height() || 26);
    // prices live in the first pane: with indicators under the chart, everything drawn at a price stops where that pane ends
    const plotH = chart.panes().length > 1 ? Math.min(fullH, chart.panes()[0].getHeight()) : fullH;
    if (legend && !compact && legW !== plotW) {
      legW = plotW;
      legend.style.maxWidth = `${Math.max(120, plotW - 16)}px`;
    } // the text stops before the prices of the axis
    liqTop = [];
    if (ind.has('vp') && bars.length) drawVP(g, plotW, plotH);
    if (liq && bars.length && LAYERS.heat) drawLiq(g, plotW, plotH);
    if (bars.length) drawEdge(g, plotW, plotH);
    if (events.length && bars.length && LAYERS.events) drawEvents(g, plotW, plotH);
    else evAt = [];
    if (LAYERS.hours && hours?.spans && bars.length) drawSessions(g, plotW, plotH);
    drawAlerts(plotW, plotH);
    drawTrends(g, plotW, plotH);
    drawRuler(g, plotW, plotH);
    if (compact) return;
    // the corner between the two axes says what clock the hours are on
    g.font = `${big ? 13 : 10}px "Geist Mono", ui-monospace, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = MUT;
    g.fillText('UTC', (plotW + W) / 2, (fullH + H) / 2);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }
  // the hours of the home market: a thin strip along the bottom edge, bright while it is open. Never a line across the candles, and
  // nothing once a day is too narrow to be read (four-hour candles and longer)
  function drawSessions(g, plotW, plotH) {
    const px1 = ((chart.timeScale().options().barSpacing || 6) * 86400) / (STEPS[tf] || 60);
    if (STEPS[tf] >= 14400 || px1 < 60) return;
    const y = plotH - 4;
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    g.fillStyle = ACC;
    for (const [a, b, kind] of hours.spans) {
      if (kind === 'shut' || b < bars[0].time) continue;
      const x0 = xOf(a),
        x1 = xOf(b);
      if (x0 == null || x1 == null || x1 < 0 || x0 > plotW) continue;
      g.globalAlpha = kind === 'open' ? 0.9 : 0.28;
      g.fillRect(x0, y, Math.max(1, x1 - x0), 3);
    }
    g.restore();
  }
  // ---------- economic events (CPI, jobs, Fed...): a small mark on the bottom edge. Its line and its words come when the pointer is on it ----------
  let events = [],
    evAt = [],
    evHot = null;
  function drawEvents(g, plotW, plotH) {
    evAt = [];
    if (STEPS[tf] >= 86400) return; // a candle of a day or a week holds several
    const last = bars[bars.length - 1].time,
      step = STEPS[tf] || 60,
      y = plotH - 12;
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    for (const e of events) {
      const t = e.t / 1000;
      if (t < bars[0].time) continue;
      const x = t <= last + step ? xOf(t) : atLg(bars.length - 1 + (t - last) / step);
      if (x == null || x < 0 || x > plotW) continue;
      const near = evAt.find((q) => Math.abs(q.x - x) < 6);
      if (near) {
        near.l.push(e);
        continue;
      }
      evAt.push({ x, l: [e] });
    }
    g.textBaseline = 'middle';
    for (const [i, { x, l }] of evAt.entries()) {
      const hot = evHot != null && Math.abs(evHot - x) < 1,
        r = hot ? 4.5 : 3.5;
      g.fillStyle = ACC;
      g.globalAlpha = hot || l.some((e) => e.t > Date.now()) ? 1 : 0.6;
      g.beginPath();
      g.moveTo(x, y - r);
      g.lineTo(x + r, y);
      g.lineTo(x, y + r);
      g.lineTo(x - r, y);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
      if (!hot) {
        // with room beside it the mark says what it is, else the pointer asks
        g.font = '10px "Geist Mono", ui-monospace, monospace';
        const t = l[0].title + (l.length > 1 ? `, ${l.length - 1} more` : ''),
          w = g.measureText(t).width;
        // written above the volume bars, which stand on the same line
        if (x + w + 22 < Math.min(plotW - 90, evAt[i + 1]?.x ?? Infinity))
          liqTop.push({ t, w: w + 10, x: x + 7, y, ink: MUT });
        continue;
      }
      g.strokeStyle = ACC;
      g.globalAlpha = 0.6;
      g.setLineDash([1, 3]);
      g.beginPath();
      g.moveTo(Math.round(x) + 0.5, 0);
      g.lineTo(Math.round(x) + 0.5, y - 8);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      g.font = '10px "Geist Mono", ui-monospace, monospace';
      l.slice(0, 4).forEach((e, i, a) => {
        const t = `${e.country} ${e.title}${e.actual ? ` ${e.actual}` : ''}${e.forecast ? `${e.actual ? ', expected' : ' expected'} ${e.forecast}` : ''}`,
          w = g.measureText(t).width + 10;
        liqTop.push({
          t,
          w,
          x: Math.max(4, Math.min(plotW - w - 4, x + 8)),
          y: y - 14 - (a.length - 1 - i) * 15,
          ink: ACC,
        });
      });
    }
    g.restore();
  }
  /** the mark under the pointer, if any: only then does it speak */
  function pointEvents(x) {
    const q =
      x == null
        ? null
        : evAt.find((e) => Math.abs(e.x - x) <= Math.max(5, (chart.timeScale().options().barSpacing || 6) / 2));
    if ((q?.x ?? null) === evHot) return;
    evHot = q?.x ?? null;
    drawHours();
  }
  function setEvents(list) {
    events = list || [];
    drawHours();
    renderLegend();
  }
  // ---------- volume profile: volume traded at each price over the candles on screen ----------
  // Each candle's volume is spread over its own high-low range (not dumped at the close). The point of control (the
  // busiest price) and the value area (the 70% of volume around it) are marked. Pool venues publish no volume: there the
  // profile uses the same coin's volume on the DEX that leads, else on Solana's order books added up, and says so.
  let refVol = null,
    refFor = '',
    refAt = 0,
    vpSource = '',
    vpPOC = null,
    REC = {},
    recFor = '',
    recAt = 0,
    oiNow = null,
    daySeed = null,
    seedFor = '';
  // Three panes come from a record: open interest, funding, and what takers bought less what they sold (CVD). Each is this very market's
  // when its DEX publishes it, else the asset's as a whole: the legend names the source.
  async function loadRec(again) {
    const want = ['oi', 'fund', 'cvd'].filter((x) => ind.has(x));
    if (!cur || compact || !bars.length || !want.length) return;
    const k = `${cur.venue}:${cur.sym}|${tf}|${want}`;
    if (k === recFor && !again) return;
    recFor = k;
    recAt = Date.now();
    const d = await fetch(
      `/api/ind?k=${encodeURIComponent(`${cur.venue}:${cur.sym}`)}&tf=${tf}&want=${want}&n=${Math.min(1500, bars.length + 20)}`,
    )
      .then((x) => (x.ok ? x.json() : null))
      .catch(() => null);
    if (recFor !== k || dead) return;
    if (!d) {
      recAt = Date.now() - 290_000;
      return;
    }
    REC = d;
    drawIndicators();
  }
  /** what an indicator is made of, for the legend: '' when it is this market's own */
  const srcOf = (id) => {
    const r = REC[id];
    return !r || r.own ? '' : r.n > 2 ? `${r.n} DEXs` : r.src;
  };
  // a record is read again every minute on fine candles and every five minutes on the others, like the volume borrowed from another DEX
  const recTick = setInterval(() => {
    if (dead || document.hidden || !cur || loading) return;
    if (Date.now() - recAt > (STEPS[tf] <= 300 ? 60_000 : 300_000)) loadRec(true);
    if (vpSource && Date.now() - refAt > 300_000) loadRefVol(true);
  }, 20_000);
  /** On fine candles the UTC day can start before the first one: what traded until then comes from larger candles. */
  async function loadSeed() {
    if (!cur || !bars.length || !ind.has('vwap') || STEPS[tf] > 300) return;
    const first = bars[0].time,
      day = Math.floor(bars[bars.length - 1].time / 86400),
      k = `${cur.venue}|${cur.sym}|${tf}|${first}`;
    if (first <= day * 86400) {
      daySeed = null;
      return;
    }
    if (seedFor === k) return;
    seedFor = k;
    const wide = tf === '1m' ? '5m' : '15m',
      st = STEP[wide],
      n = Math.ceil((Date.now() / 1000 - day * 86400) / st) + 1,
      r = await fetch(`/api/candles?venue=${cur.venue}&sym=${encodeURIComponent(cur.sym)}&tf=${wide}&limit=${n}`)
        .then((x) => x.json())
        .then((r) => candlesOne(`${cur.venue}:${cur.sym}`, r))
        .catch(() => null);
    if (seedFor !== k || dead) return;
    let usdN = 0,
      coins = 0;
    for (const c of r?.candles || []) {
      if (c.time < day * 86400 || c.time >= first) continue;
      const part = Math.min(1, (first - c.time) / st) * (c.volume || 0),
        tp = (c.high + c.low + c.close) / 3;
      if (tp > 0) {
        usdN += part;
        coins += part / tp;
      }
    }
    if (r?.candles?.length && (r.candles[0].time <= day * 86400 || r.candles.length < n - 1)) {
      daySeed = { day, usd: usdN, coins, before: first };
      drawIndicators();
    } // fewer candles than asked: the market opened today
  }
  async function loadRefVol(again) {
    if (!cur || cur.venue === 'all' || !bars.length) return;
    const k = `${cur.base}|${tf}`;
    if (k === refFor && !again) return;
    refFor = k;
    refAt = Date.now();
    if (!again) refVol = null;
    const withVol = bars.filter((b) => b.volume > 0).length;
    if (withVol > bars.length * 0.3) {
      vpSource = '';
      return;
    }
    const r = await fetch(
      `/api/bookcandles?base=${encodeURIComponent(cur.base)}&tf=${tf}&n=${Math.min(1500, bars.length + 50)}`,
    )
      .then((x) => x.json())
      .catch(() => null);
    if (r?.candles?.length && refFor === k) {
      refVol = new Map(r.candles.map((c) => [c.time, c.volume]));
      vpSource = r.source;
      drawHours();
      renderLegend();
    }
  }
  function drawVP(g, plotW, plotH) {
    const ts = chart.timeScale(),
      rg = ts.getVisibleLogicalRange();
    if (!rg) return;
    const i0 = Math.max(0, Math.floor(rg.from)),
      i1 = Math.min(bars.length - 1, Math.ceil(rg.to));
    if (i1 <= i0) return;
    const top = candles.coordinateToPrice(0),
      bot = candles.coordinateToPrice(plotH);
    if (top == null || bot == null || top <= bot) return;
    // rows of about 9 px; each row splits buying (up candles) and selling (down candles), like a VPVR
    const N = Math.max(24, Math.min(90, Math.round(plotH / 9))),
      step = (top - bot) / N,
      up = new Float64Array(N),
      dn = new Float64Array(N);
    let total = 0;
    for (let i = i0; i <= i1; i++) {
      const b = bars[i],
        v = b.volume > 0 && !refVol ? b.volume : refVol?.get(b.time) || 0;
      if (!v) continue;
      const lo = Math.max(b.low, bot),
        hi = Math.min(b.high, top);
      if (hi < lo) continue;
      const a2 = Math.max(0, Math.floor((lo - bot) / step)),
        z2 = Math.min(N - 1, Math.floor((hi - bot) / step)),
        range = b.high - b.low,
        arr = b.close >= b.open ? up : dn;
      // each row takes the part of the candle that crosses it; what traded off the price scale is not counted
      for (let k = a2; k <= z2; k++) {
        const part = range > 0 ? (v * (Math.min(hi, bot + (k + 1) * step) - Math.max(lo, bot + k * step))) / range : v;
        if (part > 0) {
          arr[k] += part;
          total += part;
        }
      }
    }
    if (!total) return;
    const vol = (k) => up[k] + dn[k];
    let poc = 0;
    for (let k = 1; k < N; k++) if (vol(k) > vol(poc)) poc = k;
    let lo = poc,
      hi = poc,
      inside = vol(poc);
    while (inside < total * 0.7 && (lo > 0 || hi < N - 1)) {
      const d1 = lo > 0 ? vol(lo - 1) : -1,
        u1 = hi < N - 1 ? vol(hi + 1) : -1;
      if (u1 >= d1) inside += vol(++hi);
      else inside += vol(--lo);
    }
    const mx = vol(poc),
      wMax = Math.min(compact ? 70 : 130, plotW * 0.14),
      y = (p) => candles.priceToCoordinate(p);
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    for (let k = 0; k < N; k++) {
      if (!vol(k)) continue;
      const y0 = y(bot + (k + 1) * step),
        y1 = y(bot + k * step);
      if (y0 == null || y1 == null) continue;
      const h = Math.max(1, y1 - y0 - 1.5),
        inVA = k >= lo && k <= hi,
        wu = (up[k] / mx) * wMax,
        wd = (dn[k] / mx) * wMax;
      g.fillStyle = inVA ? 'rgba(48,209,88,.42)' : 'rgba(48,209,88,.16)';
      g.fillRect(0, y0 + 0.75, wu, h);
      g.fillStyle = inVA ? 'rgba(255,69,58,.42)' : 'rgba(255,69,58,.16)';
      g.fillRect(wu, y0 + 0.75, wd, h);
    }
    const pocPx = bot + (poc + 0.5) * step;
    if (vpPOC == null || px(vpPOC) !== px(pocPx)) {
      vpPOC = pocPx;
      setTimeout(() => renderLegend(), 0);
    } /* the legend and the line say the same price */
    const py = y(pocPx);
    if (py != null) {
      g.strokeStyle = 'rgba(255,184,0,.55)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, Math.round(py) + 0.5);
      g.lineTo(plotW, Math.round(py) + 0.5);
      g.stroke();
      if (!compact) {
        g.font = '10px "Geist Mono", ui-monospace, monospace';
        const t = `POC ${px(pocPx)}${vpSource ? ` · ${vpSource} volume` : ''}`,
          tag = {
            t,
            x: wMax + 6,
            y: Math.round(py) - 8,
            w: g.measureText(t).width + 10,
            ink: light ? '#8a5a00' : '#ffb800',
          };
        // along its line, the first place where it hides nothing; when there is none the legend alone says it (a chart without one keeps it behind the candles)
        let at = null;
        for (let x = tag.x; x + tag.w < plotW * 0.66 && at == null; x += 24)
          if (clearOf(x, x + tag.w, py - 16, py)) at = x;
        if (at != null) liqTop.push({ ...tag, x: at });
        else if (!legend || !LAYERS.legend) liqTag(g, tag, light ? 'rgba(247,247,245,.86)' : 'rgba(0,0,0,.65)');
      }
    }
    g.restore();
  }
  // ---------- liquidation map (estimate) ----------
  let liq = null,
    liqCells = null,
    liqTop = []; // liqTop: the labels drawn above the grid and the volume bars
  // dark violet -> violet -> amber -> pale yellow, by intensity
  // a smooth heat ramp: clear -> indigo -> teal -> yellow, intensity also sets the opacity so only real clusters glow
  const HEAT = light
    ? // on a white chart: nothing for weak levels, then violet, teal, amber, red, so only real clusters show
      [
        [0, [120, 100, 220, 0]],
        [0.35, [120, 100, 220, 50]],
        [0.6, [20, 150, 165, 120]],
        [0.82, [235, 150, 20, 175]],
        [1, [215, 60, 30, 215]],
      ]
    : [
        [0, [40, 24, 110, 0]],
        [0.22, [76, 46, 180, 120]],
        [0.5, [32, 172, 180, 190]],
        [0.78, [150, 228, 110, 225]],
        [1, [255, 226, 80, 245]],
      ];
  const heat = (t) => {
    for (let i = 1; i < HEAT.length; i++)
      if (t <= HEAT[i][0]) {
        const [t0, a] = HEAT[i - 1],
          [t1, b] = HEAT[i],
          f = (t - t0) / (t1 - t0);
        return a.map((v, j) => Math.round(v + (b[j] - v) * f));
      }
    return HEAT[HEAT.length - 1][1];
  };
  // the classic look: one cell per candle and price level, dark violet -> violet -> amber -> pale yellow, only real clusters
  // on white the scale runs the other way: weak levels fade into the page, strong ones get darker
  const RAMP = light
    ? [
        [176, 160, 250],
        [146, 116, 242],
        [116, 78, 228],
        [240, 160, 36],
        [208, 88, 0],
      ]
    : [
        [40, 20, 90],
        [120, 70, 220],
        [166, 139, 255],
        [242, 184, 75],
        [255, 240, 170],
      ];
  const ramp = (v) => {
    const x = Math.min(1, Math.max(0, v)) * (RAMP.length - 1),
      i = Math.floor(x),
      f = x - i,
      a = RAMP[i],
      b = RAMP[Math.min(RAMP.length - 1, i + 1)];
    return [0, 1, 2].map((j) => Math.round(a[j] + (b[j] - a[j]) * f));
  };
  /** how strong a cell of the map is, 0 to 1, as a colour: the map and its key both ask here */
  const cellInk = (u) => {
    const [r, gg, bb] = ramp(u);
    return `rgba(${r},${gg},${bb},${(light ? 0.05 + Math.pow(u, 1.2) * 0.74 : 0.16 + Math.pow(u, 1.3) * 0.72).toFixed(3)})`;
  };
  /** the colour of so many dollars at one level: the bars at the edge and the cells of the map beside them say the same amount with the same colour */
  const inkOf = (v) => {
    const s = Math.sqrt(v / (liq?.max || 1)),
      cut = LAYERS.smooth ? (light ? 0.3 : 0.14) : 0.26,
      u = Math.max(0, (s - cut) / (1 - cut));
    return LAYERS.smooth ? heat(Math.pow(u, 0.9)) : ramp(u);
  };
  /** the key of the map: its own colours, from few liquidations to many */
  const liqKey = () => {
    const ink = (u) => {
        if (!LAYERS.smooth) return cellInk(u);
        const [r, gg, bb, al] = heat(Math.pow(u, 0.9));
        return `rgba(${r},${gg},${bb},${(al / 255).toFixed(3)})`;
      },
      words = boxW >= 880;
    return `${words ? ', few ' : ' '}<i class="liqkey" style="background:linear-gradient(90deg,${[0.05, 0.25, 0.5, 0.75, 1].map(ink).join(',')})"></i>${words ? ' many' : ''}`;
  };
  function drawCells(g, plotW, plotH) {
    const { lo, step, bins, times } = liq,
      y = (p) => candles.priceToCoordinate(p),
      spacing = chart.timeScale().options().barSpacing || 6;
    for (let c = 0; c < times.length; c++) {
      const x = xOf(times[c]);
      if (x == null || x < -spacing || x > plotW + spacing) continue;
      for (let b = 0; b < bins; b++) {
        const t = liqCells[c * bins + b] / 255;
        if (t < 0.26) continue;
        const y0 = y(lo + (b + 1) * step),
          y1 = y(lo + b * step);
        if (y0 == null || y1 == null || y1 < 0 || y0 > plotH) continue;
        g.fillStyle = cellInk((t - 0.26) / 0.74);
        g.fillRect(x - spacing / 2, y0, spacing + 0.5, Math.max(1, y1 - y0));
      }
    }
  }
  let liqImg = null,
    liqImgFor = null;
  function liqImage() {
    // the grid as an image (one pixel per candle and price bin), smoothed by the browser when scaled onto the chart
    if (liqImgFor === liqCells) return liqImg;
    const { bins, times } = liq,
      c = document.createElement('canvas');
    c.width = times.length;
    c.height = bins;
    const g2 = c.getContext('2d'),
      im = g2.createImageData(times.length, bins);
    for (let col = 0; col < times.length; col++)
      for (let b = 0; b < bins; b++) {
        const v = liqCells[col * bins + b] / 255,
          cut = light ? 0.3 : 0.14,
          t = v < cut ? 0 : (v - cut) / (1 - cut),
          [r, gg, bb, al] = heat(Math.pow(t, 0.9)),
          o = ((bins - 1 - b) * times.length + col) * 4;
        im.data[o] = r;
        im.data[o + 1] = gg;
        im.data[o + 2] = bb;
        im.data[o + 3] = al;
      }
    g2.putImageData(im, 0, 0);
    liqImg = c;
    liqImgFor = liqCells;
    return c;
  }
  // a label goes above the grid only where it hides no candle and no line; anywhere else it stays behind them
  const liqTag = (g, a, bg) => {
    g.font = '10px "Geist Mono", ui-monospace, monospace';
    g.textBaseline = 'middle';
    if (!a.bare) {
      g.fillStyle = bg;
      g.fillRect(a.x, a.y - 7, a.w, 14);
    }
    g.fillStyle = a.ink;
    g.fillText(a.t, a.x + 5, a.y);
  };
  function clearOf(x0, x1, y0, y1) {
    const ts = chart.timeScale(),
      l0 = ts.coordinateToLogical(x0),
      l1 = ts.coordinateToLogical(x1),
      hi = candles.coordinateToPrice(y0),
      lo = candles.coordinateToPrice(y1);
    if (l0 == null || l1 == null || hi == null || lo == null) return false;
    const lines = Object.entries(indVals)
      .filter(([k, v]) => Array.isArray(v) && !/^(rsi|macd|cvd|oi|fund)/.test(k))
      .map(([, v]) => v); // those drawn over the price
    for (let i = Math.max(0, Math.floor(l0)); i <= Math.min(bars.length - 1, Math.ceil(l1)); i++)
      if ((bars[i].high >= lo && bars[i].low <= hi) || lines.some((v) => v[i] >= lo && v[i] <= hi)) return false;
    return true;
  }
  /** the heat map: where the open positions would be liquidated, candle by candle. Not on candles of twelve hours or more, nor once a level
   * is too thin to be a cell: there it is only a pile of lines */
  function drawLiq(g, plotW, plotH) {
    const { lo, step, bins, times } = liq,
      y = (p) => candles.priceToCoordinate(p),
      xa = xOf(times[0]),
      xb = xOf(times[times.length - 1]),
      ya = y(lo + bins * step),
      yb = y(lo);
    if ((STEPS[tf] || 60) >= 43200 || ya == null || yb == null || (yb - ya) / bins < 2.5) return;
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    if (!LAYERS.smooth) drawCells(g, plotW, plotH);
    else if (xa != null && xb != null) {
      const sp = (xb - xa) / Math.max(1, times.length - 1);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.globalAlpha = 1;
      g.drawImage(liqImage(), xa - sp / 2, ya, xb - xa + sp, yb - ya);
      g.globalAlpha = 1;
    }
    g.restore();
  }
  // what the bars on the right edge stand for: the estimate over every open position, or the real liquidation prices of the large accounts
  let real = null;
  const edgeOf = () =>
    LAYERS.topliq && real
      ? { lo: real.lo, step: real.step, longs: real.longs, shorts: real.shorts, real: true }
      : LAYERS.levels && liq
        ? { lo: liq.lo, step: liq.step, longs: liq.now.longs, shorts: liq.now.shorts }
        : null;
  let edgeSays = null,
    edgeKey = ''; // the largest of each side on screen (else anywhere): the text above the candles names the same two
  /** against the price axis, the longer the more would be liquidated there: violet to amber for the estimate, green (longs) and red (shorts) for the
   * real ones. On a long scale several levels make one bar, never thinner than five pixels */
  function drawEdge(g, plotW, plotH) {
    const D = edgeOf(),
      E =
        D || (liq && LAYERS.heat ? { lo: liq.lo, step: liq.step, longs: liq.now.longs, shorts: liq.now.shorts } : null);
    if (!E) {
      edgeSays = null;
      return;
    }
    const n = E.longs.length,
      y = (p) => candles.priceToCoordinate(p),
      y0 = y(E.lo),
      y1 = y(E.lo + n * E.step);
    if (y0 == null || y1 == null) return;
    const few = Math.max(1, Math.ceil(5 / Math.max(0.05, (y0 - y1) / n))),
      L = [];
    for (let b = 0; b < n; b += few) {
      const to = Math.min(n, b + few),
        x = { a: E.lo + b * E.step, z: E.lo + to * E.step, long: 0, short: 0, pl: 0, ps: 0, one: 0 };
      for (let i = b; i < to; i++) {
        const p = E.lo + (i + 0.5) * E.step;
        x.long += E.longs[i];
        x.short += E.shorts[i];
        x.one = Math.max(x.one, E.longs[i] + E.shorts[i]);
        x.pl += p * E.longs[i];
        x.ps += p * E.shorts[i];
      }
      L.push(x);
    }
    // the estimate is measured against its largest level anywhere; the real ones, few and far apart, against the largest on screen
    const seen = E.real ? L.filter((x) => y(x.a) > 0 && y(x.z) < plotH) : L,
      mx = Math.max(1, ...(seen.length ? seen : L).map((x) => x.long + x.short)),
      wMax = Math.min(compact ? 40 : 76, plotW * 0.09);
    const most = (side) => {
      let best = null,
        far = null;
      for (const q of L) {
        if (!(q[side] > 0)) continue;
        const yy = y((q.a + q.z) / 2);
        if (!far || q[side] > far[side]) far = q;
        if (yy > 0 && yy < plotH && (!best || q[side] > best[side])) best = q;
      }
      const q = best || far;
      return q ? { usd: q[side], price: (side === 'long' ? q.pl : q.ps) / q[side], q } : null;
    };
    const says = { real: !!E.real, long: most('long'), short: most('short') },
      key =
        ['long', 'short']
          .map((k) => (says[k] ? `${says[k].usd.toPrecision(3)}@${says[k].price.toPrecision(5)}` : ''))
          .join() + says.real;
    edgeSays = says;
    if (key !== edgeKey) {
      edgeKey = key;
      if (bars.length)
        queueMicrotask(() => {
          if (!dead) renderLegend();
        });
    }
    if (!D) return;
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    for (const x of L) {
      const sum = x.long + x.short,
        t = sum / mx;
      if (t < 0.03) continue;
      const a = y(x.z),
        z = y(x.a);
      if (a == null || z == null || z < 0 || a > plotH) continue;
      const w = Math.max(2, t * wMax),
        h = Math.max(1, z - a - 1);
      if (E.real) {
        const wl = (w * x.long) / sum;
        g.globalAlpha = 0.45 + 0.5 * t;
        g.fillStyle = UP;
        g.fillRect(plotW - wl, a + 0.5, wl, h);
        g.fillStyle = DN;
        g.fillRect(plotW - w, a + 0.5, w - wl, h);
        g.globalAlpha = 1;
        continue;
      }
      const [r, gg, bb] = inkOf(x.one);
      g.fillStyle = `rgba(${r},${gg},${bb},${(0.55 + 0.4 * t).toFixed(2)})`;
      g.fillRect(plotW - w, a + 0.5, w, h);
    }
    // the largest bar of each side carries its amount and price, when it counts (a tenth of the largest of all) and only where that hides no candle
    const [lx, ly] = legendIn(),
      top = lx > plotW - wMax - 150 ? ly + 10 : 14;
    if (!compact)
      for (const side of ['long', 'short']) {
        const x = says[side],
          p = x?.price,
          yy = x ? y(p) : null;
        if (yy == null || x.usd < mx * 0.1 || yy < top || yy > plotH - 14) continue;
        const t = `${usd(x.usd)} ${side}s liquidated${says.real ? '' : ', est.'} · ${px(p)}`;
        /* the card beside it counts accounts Prism can read: the two must not pass for the same thing */ g.font =
          '10px "Geist Mono", ui-monospace, monospace';
        const tw = g.measureText(t).width,
          tag = {
            t,
            x: plotW - wMax - tw - 16,
            y: yy,
            w: tw + 10,
            ink: side === 'short' ? (light ? '#c41e2a' : '#ff7a7a') : light ? '#0a7a2f' : '#5fe07a',
          };
        if (!clearOf(tag.x, plotW - wMax, yy - 8, yy + 8)) continue;
        liqTop.push(tag);
        g.strokeStyle = tag.ink;
        g.globalAlpha = 0.5;
        g.beginPath();
        g.moveTo(plotW - wMax - 6, Math.round(yy) + 0.5);
        g.lineTo(plotW, Math.round(yy) + 0.5);
        g.stroke();
        g.globalAlpha = 1;
      }
    g.restore();
  }
  // ---------- ruler: drag to measure price change, percent, bars and time (Ruler button or R; Shift-drag any time; Esc clears) ----------
  const ruler = { on: false, a: null, b: null, drag: false };
  // trend lines: drawn by drag when the Line tool is on, kept per market (by time and price, so they survive reloads)
  const draw = { on: false, a: null, b: null, drag: false };
  const tkey = () => `tl:${cur?.venue}:${cur?.sym}`;
  const timeOfLg = (lg) => {
    const n = bars.length,
      step = STEPS[tf] || 60;
    if (!n) return null;
    const i = Math.max(0, Math.min(n - 1, Math.floor(lg)));
    return bars[i].time + (lg - i) * step;
  };
  const lgOfTime = (t) => {
    const n = bars.length,
      step = STEPS[tf] || 60;
    if (!n) return null;
    if (t >= bars[n - 1].time) return n - 1 + (t - bars[n - 1].time) / step;
    let lo = 0,
      hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (bars[m].time <= t) lo = m;
      else hi = m - 1;
    }
    return lo + (t - bars[lo].time) / step;
  };
  const ptAt = (ev) => {
    const r = layer.getBoundingClientRect(),
      x = ev.clientX - r.left,
      yy = ev.clientY - r.top,
      price = candles.coordinateToPrice(yy),
      lg = chart.timeScale().coordinateToLogical(x);
    return price == null || lg == null ? null : { price, lg };
  };
  const onDown = (ev) => {
    if (aDown(ev)) return;
    if (draw.on && !ev.shiftKey && ev.button === 0) {
      const p = ptAt(ev);
      if (!p) return;
      ev.preventDefault();
      ev.stopPropagation();
      draw.a = p;
      draw.b = p;
      draw.drag = true;
      chart.applyOptions({ handleScroll: false, handleScale: false });
      drawHours();
      return;
    }
    if (!(ruler.on || ev.shiftKey) || ev.button !== 0) return;
    const p = ptAt(ev);
    if (!p) return;
    ev.preventDefault();
    ev.stopPropagation();
    ruler.a = p;
    ruler.b = p;
    ruler.drag = true;
    chart.applyOptions({ handleScroll: false, handleScale: false });
    drawHours();
  };
  const onMove = (ev) => {
    if (aMove(ev)) return;
    if (draw.drag) {
      const p = ptAt(ev);
      if (p) {
        draw.b = p;
        drawHours();
      }
      return;
    }
    if (!ruler.drag) return;
    const p = ptAt(ev);
    if (p) {
      ruler.b = p;
      drawHours();
    }
  };
  const onUp = () => {
    if (aUp()) return;
    if (draw.drag) {
      draw.drag = false;
      chart.applyOptions({ handleScroll: true, handleScale: true });
      if (cur && Math.abs(draw.b.lg - draw.a.lg) > 0.5) {
        const arr = tread();
        arr.push([
          timeOfLg(draw.a.lg),
          +draw.a.price.toPrecision(8),
          timeOfLg(draw.b.lg),
          +draw.b.price.toPrecision(8),
        ]);
        localStorage.setItem(tkey(), JSON.stringify(arr));
        setDrawAll(false);
        window.dispatchEvent(new Event('prism:tool'));
      }
      draw.a = draw.b = null;
      drawHours();
      return;
    }
    if (!ruler.drag) return;
    ruler.drag = false;
    chart.applyOptions({ handleScroll: true, handleScale: true });
  };
  const onKey = (ev) => {
    if (ev.key === 'Escape' && ruler.a) {
      ruler.a = ruler.b = null;
      drawHours();
    }
  };
  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener(
    'mousedown',
    (ev) => {
      if (ruler.drag || draw.drag || aDrag) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);
  const durS = (sec) => {
    const m = Math.round(sec / 60);
    return m >= 1440
      ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
      : m >= 60
        ? `${Math.floor(m / 60)}h ${m % 60}m`
        : `${m}m`;
  };
  function drawTrends(g, plotW, plotH) {
    const lines = cur ? tread() : [];
    if (draw.a && draw.b) lines.push([timeOfLg(draw.a.lg), draw.a.price, timeOfLg(draw.b.lg), draw.b.price]);
    if (!lines.length) return;
    const col = css('--yellow') || '#f2e84b';
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = 1.4;
    for (const [t0, p0, t1, p1] of lines) {
      const x0 = atLg(lgOfTime(t0)),
        x1 = atLg(lgOfTime(t1)),
        y0 = candles.priceToCoordinate(p0),
        y1 = candles.priceToCoordinate(p1);
      if ([x0, x1, y0, y1].some((v) => v == null)) continue;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      for (const [x, y2] of [
        [x0, y0],
        [x1, y1],
      ]) {
        g.beginPath();
        g.arc(x, y2, 2.5, 0, 7);
        g.fill();
      }
    }
    g.restore();
  }
  function drawRuler(g, plotW, plotH) {
    if (!ruler.a || !ruler.b) return;
    const x0 = atLg(ruler.a.lg),
      x1 = atLg(ruler.b.lg),
      y0 = candles.priceToCoordinate(ruler.a.price),
      y1 = candles.priceToCoordinate(ruler.b.price);
    if ([x0, x1, y0, y1].some((v) => v == null)) return;
    const dp = ruler.b.price - ruler.a.price,
      pc = dp / ruler.a.price,
      nb = Math.round(ruler.b.lg - ruler.a.lg),
      rgb = dp >= 0 ? '66,224,94' : '255,95,95';
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    g.fillStyle = `rgba(${rgb},.13)`;
    g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    g.strokeStyle = `rgba(${rgb},.9)`;
    g.lineWidth = 1.2;
    const mxX = (x0 + x1) / 2,
      myY = (y0 + y1) / 2;
    g.beginPath();
    g.moveTo(mxX, y0);
    g.lineTo(mxX, y1);
    g.moveTo(x0, myY);
    g.lineTo(x1, myY);
    g.stroke();
    const ah = (x, y2, dx, dy) => {
      g.beginPath();
      g.moveTo(x, y2);
      g.lineTo(x - dx * 6 - dy * 4, y2 - dy * 6 + dx * 4);
      g.lineTo(x - dx * 6 + dy * 4, y2 - dy * 6 - dx * 4);
      g.closePath();
      g.fillStyle = `rgba(${rgb},.95)`;
      g.fill();
    };
    if (Math.abs(y1 - y0) > 12) ah(mxX, y1, 0, Math.sign(y1 - y0));
    if (Math.abs(x1 - x0) > 12) ah(x1, myY, Math.sign(x1 - x0), 0);
    const l1 = `${dp >= 0 ? '+' : '−'}${px(Math.abs(dp))}  (${pct(pc)})`,
      l2 = `${Math.abs(nb)} bars · ${durS(Math.abs(nb) * (STEPS[tf] || 60))}`;
    g.font = '600 12px "Geist Mono", ui-monospace, monospace';
    const w = Math.max(g.measureText(l1).width, g.measureText(l2).width) + 18;
    let bx = mxX - w / 2,
      by = dp >= 0 ? Math.min(y0, y1) - 48 : Math.max(y0, y1) + 8;
    bx = Math.max(4, Math.min(plotW - w - 4, bx));
    by = Math.max(4, Math.min(plotH - 44, by));
    g.fillStyle = `rgba(${rgb},.92)`;
    g.beginPath();
    g.roundRect(bx, by, w, 40, 4);
    g.fill();
    g.fillStyle = '#000';
    g.textBaseline = 'top';
    g.fillText(l1, bx + 9, by + 6);
    g.font = '11px "Geist Mono", ui-monospace, monospace';
    g.fillText(l2, bx + 9, by + 22);
    g.restore();
  }
  function setLiq(d) {
    liq = d && d.cells ? d : null;
    liqCells = liq ? Uint8Array.from(atob(liq.cells), (ch) => ch.charCodeAt(0)) : null;
    drawHours();
    renderLegend();
  }
  /** Where the market is now and when that changes: "closed · opens in 9h 52m". */
  function hoursNow() {
    const now = Date.now() / 1000,
      sp = hours?.spans;
    if (!sp) return null;
    const cur = phaseOf(now);
    if (!cur) return null;
    const next = sp.find((x) => x[0] >= cur[1] && x[2] !== cur[2]);
    const dur = (s) => {
      const m = Math.max(0, Math.round(s / 60));
      return m >= 1440
        ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
        : m >= 60
          ? `${Math.floor(m / 60)}h ${m % 60}m`
          : `${m}m`;
    };
    const verb = cur[2] === 'open' ? 'closes' : next?.[2] === 'open' ? 'opens' : next ? next[3].toLowerCase() : '';
    return {
      kind: cur[2],
      text: `${compact && hours.kind !== 'home' ? '' : `${hours.name}: `}${cur[3].toLowerCase()}${next && hours.kind !== 'home' ? ` · ${verb} in ${dur(cur[1] - now)}` : ''}`,
    };
  }
  async function loadHours() {
    const g = cur?.group;
    if (!bars.length || !['Stocks', 'Commodities', 'FX'].includes(g)) {
      hours = null;
      drawHours();
      return;
    }
    const from = bars[0].time,
      to = Math.floor(Date.now() / 1000) + 86400,
      b = cur.base,
      k = `${g}|${b}|${from}`;
    if (k === hoursFetched) return drawHours();
    hoursFetched = k;
    hours = await fetch(`/api/hours?group=${g}&base=${encodeURIComponent(b || '')}&from=${from}&to=${to}`)
      .then((x) => x.json())
      .catch(() => null);
    drawHours();
    renderLegend();
  }
  const candles = chart.addSeries(CandlestickSeries, {
    upColor: UP,
    downColor: DN,
    borderVisible: false,
    wickUpColor: UP,
    wickDownColor: DN,
    priceLineStyle: 2,
  });
  const volume = chart.addSeries(HistogramSeries, {
    priceScaleId: 'vol',
    priceFormat: { type: 'volume' },
    lastValueVisible: false,
    priceLineVisible: false,
  });
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  const markers = createSeriesMarkers(candles, []);
  let bubbles = false,
    bubbleMin = 5000,
    marks = [];
  const STEPS = STEP;
  function addMark(t) {
    if (!bubbles || t.usd < bubbleMin) return;
    const step = STEPS[tf] || 60;
    const time = Math.floor(t.t / 1000 / step) * step;
    const big = t.usd >= bubbleMin * 10;
    marks.push({
      time,
      position: t.side === 'buy' ? 'belowBar' : 'aboveBar',
      shape: 'circle',
      size: big ? 1.6 : 0.8,
      color: t.side === 'buy' ? UP : DN,
      text: t.usd >= 50000 ? usd(t.usd) : '',
    });
    if (marks.length > 300) marks.shift();
    markers.setMarkers([...marks].sort((a, b) => a.time - b.time));
  }

  let loading = false,
    busy = false;
  // time left in the current candle, on the axis under the price it belongs to: beside the price, inside the chart, it hid the last
  // candles. The library keeps it clear of the other labels of the axis (weeks close Monday 00:00 UTC)
  let timeLeft = '',
    refresh = null;
  const rises = () => !bars.length || bars[bars.length - 1].close >= bars[bars.length - 1].open; // asked before the first candle too
  candles.attachPrimitive({
    attached: (o) => (refresh = o.requestUpdate),
    detached: () => (refresh = null),
    priceAxisViews: () => [
      {
        coordinate: () => (candles.priceToCoordinate(bars[bars.length - 1]?.close) ?? -99) + 15,
        text: () => timeLeft,
        textColor: () => (rises() && !light ? '#000' : '#fff'),
        backColor: () => (rises() ? UP : DN),
        visible: () => !!timeLeft && bars.length > 0 && !ovList.length,
        tickVisible: () => false,
      },
    ],
  });
  const cdTick = setInterval(() => {
    if (dead || !bars.length || compact) return;
    const st = STEP[tf] || 60,
      off = st === 604800 ? 4 * 86400 : 0,
      nowS = Date.now() / 1000,
      left = Math.max(0, Math.floor((nowS - off) / st) * st + off + st - nowS);
    const h = Math.floor(left / 3600),
      m = Math.floor((left % 3600) / 60),
      sec = Math.floor(left % 60),
      p2 = (x) => String(x).padStart(2, '0');
    const t =
      left >= 86400
        ? `${Math.floor(left / 86400)}d ${h % 24}h`
        : h
          ? `${h}:${p2(m)}:${p2(sec)}`
          : `${p2(m)}:${p2(sec)}`;
    timeLeft = t;
    refresh?.();
  }, 1000); // loading: a new market's candles are on the way; busy: the venue sent none
  let cur = null,
    bars = [],
    byMark = false,
    tf = '1m',
    ind = new Set(),
    extra = {},
    overlays = new Map(),
    hlines = [],
    chartAlerts = [],
    reqId = 0,
    ovId = 0,
    ovList = [],
    recalcT = null,
    lastCross = null,
    paneSeats = '',
    paneCount = 1;
  // price alerts: a dashed line with its level and a × on the right; drag the line to move the alert
  let alertHooks = null,
    alertHits = [],
    aDrag = null,
    aHot = null;
  const acv = document.createElement('canvas');
  acv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:2';
  host.append(acv); // above the candles
  function drawAlerts(plotW, plotH) {
    const dpr = devicePixelRatio || 1;
    const top = legend?.offsetHeight ? legend.offsetTop + legend.offsetHeight + 4 : 8;
    const y = (p) => candles.priceToCoordinate(p);
    OVER.draw?.({ host, plotW, plotH, base: bars.length && cur?.base, compact, top, y });
    if (!chartAlerts.length && !liqTop.length && !waits && !acv.width) return;
    if (acv.width !== hcv.width || acv.height !== hcv.height) {
      acv.width = hcv.width;
      acv.height = hcv.height;
      acv.style.width = hcv.style.width;
      acv.style.height = hcv.style.height;
    }
    const g = acv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, acv.width, acv.height);
    if (!bars.length) return;
    g.save();
    g.beginPath();
    g.rect(0, 0, plotW, plotH);
    g.clip();
    alertHits = [];
    drawWaits(g, plotW, plotH);
    for (const a of liqTop) liqTag(g, a, light ? 'rgba(247,247,245,.94)' : 'rgba(0,0,0,.86)');
    g.font = '500 11px "Geist Mono", ui-monospace, monospace';
    g.textBaseline = 'middle';
    const now = bars[bars.length - 1]?.close,
      yNow = candles.priceToCoordinate(now);
    for (const a of chartAlerts) {
      const v = aDrag?.id === a.id ? aDrag.value : a.value,
        yy = candles.priceToCoordinate(v);
      if (yy == null || yy < 1 || yy > plotH - 1) continue;
      const y = Math.round(yy),
        hot = aHot === a.id || aDrag?.id === a.id,
        t = `Alert ${px(v)}${hot && now ? `  ${pct(v / now - 1)}` : ''}`,
        tw = g.measureText(t).width,
        w = tw + 30,
        x = Math.max(4, plotW - w - (Math.abs(y - yNow) < 20 ? 62 : 8));
      g.strokeStyle = ACC;
      g.globalAlpha = hot ? 1 : 0.7;
      g.lineWidth = 1;
      g.setLineDash(hot ? [] : [5, 4]);
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(plotW, y + 0.5);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      g.fillStyle = hot ? ACC : light ? '#e4e4e0' : '#1d1d1d';
      g.beginPath();
      g.roundRect(x, y - 9, w, 18, 3);
      g.fill();
      g.fillStyle = hot ? (light ? '#fff' : '#000') : ACC;
      g.fillText(t, x + 8, y + 1);
      g.fillText('×', x + w - 15, y + 0.5);
      alertHits.push({ id: a.id, y, x0: x, x1: x + w, cx: x + w - 22 });
    }
    g.restore();
  }
  // ---------- where the large accounts wait to buy and to sell: a line from the hour the order was left to now, its size on a label. A press on the label opens the wallet ----------
  let waits = null, // { buy, sell } of /api/waits
    waitHits = [],
    waitHot = null,
    onWallet = null;
  const HALF = 9; // half the height of a label
  function drawWaits(g, plotW, plotH) {
    waitHits = [];
    if (!waits || !LAYERS.waits || compact) return;
    const top = legend?.offsetHeight ? legend.offsetTop + legend.offsetHeight + 4 : 8,
      right = plotW - (edgeOf() ? Math.min(76, plotW * 0.09) : 0) - 10,
      seats = liqTop.map((a) => [a.x, a.x + a.w, a.y]),
      free = (x0, x1, y) => seats.every(([a, b, c]) => x1 < a - 4 || x0 > b + 4 || Math.abs(c - y) > HALF * 2);
    g.textBaseline = 'middle';
    const label = (o, buy, y, text, line) => {
      const key = `${o.a}${o.px}`,
        hot = waitHot === key,
        ink = buy ? UP : DN;
      g.font = '500 11px "Geist Mono", ui-monospace, monospace';
      const t = `${o.who ? `${o.who}: ` : ''}${text}${hot ? `${line == null ? '' : ` at ${px(o.px)}`}${o.who ? '' : `, ${o.n}`}` : ''}`, // a wallet that was given a name goes by it
        w = g.measureText(t).width + 16;
      // along its line, the first place from the right where it hides no candle and no other label
      let x = null,
        at = null; // where it hides a candle, but no other label
      for (let k = right - w; k > plotW * 0.3 && x == null; k -= 24)
        if (free(k, k + w, y)) {
          at ??= k;
          if (clearOf(k, k + w, y - HALF, y + HALF)) x = k;
        }
      x ??= at;
      if (x != null) seats.push([x, x + w, y]);
      if (line != null) {
        g.strokeStyle = ink;
        g.globalAlpha = hot ? 1 : 0.75;
        g.lineWidth = hot ? 2 : 1.5;
        g.beginPath();
        g.moveTo(line, y);
        g.lineTo(plotW, y);
        g.stroke();
        if (x != null && x < line) {
          // the label found its room further back than the order: a thin line leads to it
          g.globalAlpha = 0.4;
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x + w, y);
          g.lineTo(line, y);
          g.stroke();
          g.globalAlpha = 1;
        }
        g.fillStyle = ink;
        g.beginPath();
        g.arc(line, y, 3, 0, 7);
        g.fill();
        g.globalAlpha = 1;
      }
      if (x == null) return; // no room for its label: its line says where it is
      g.fillStyle = hot ? ink : light ? '#fff' : '#0b0b0b';
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.beginPath();
      g.roundRect(x, y - HALF, w, HALF * 2, 4);
      g.fill();
      g.stroke();
      g.fillStyle = hot ? (light ? '#fff' : '#000') : ink;
      g.fillText(t, x + 8, y + 1);
      waitHits.push({ key, a: o.a, x0: x, x1: x + w, y });
    };
    const most = Math.max(...[...waits.buy, ...waits.sell].map((o) => o.usd));
    for (const side of ['buy', 'sell']) {
      const buy = side === 'buy',
        slim = plotW < 480,
        // an order that waits, not a trade: its size and its side. Its price is read on the scale, and on the label under the pointer
        word = (o) => `${usd(o.usd)} ${buy ? 'buy' : 'sell'}${slim ? '' : ' order'}`,
        out = [];
      let shown = 0;
      for (const o of waits[side]) {
        const y = candles.priceToCoordinate(o.px);
        if (y == null || o.usd < most * 0.04) continue; // next to one of $4M, an order of $140K says nothing
        if (y < top || y > plotH - 12) {
          out.push(o);
          continue;
        }
        if (++shown > (slim ? 2 : 4)) break; // a small chart has room for its two largest
        const x = atLg(lgOfTime(o.t / 1000));
        label(o, buy, Math.round(y), word(o), Math.max(0, Math.min(x ?? 0, right)));
      }
      const far = out[0]; // the largest of all is out of sight: it is said at the edge of the chart, with how far it is
      if (far && far === waits[side].find((o) => candles.priceToCoordinate(o.px) != null))
        label(
          far,
          buy,
          buy ? plotH - 14 : top + HALF,
          `${buy ? '↓' : '↑'} ${word(far)} at ${px(far.px)}${slim ? '' : `, ${pct(far.off, 1)}`}`,
          null,
        );
    }
  }
  function setWaits(d) {
    waits = d?.buy?.length || d?.sell?.length ? d : null;
    drawHours();
  }
  const waitAt = (ev) => {
    if (!waitHits.length || !layer.contains(ev.target)) return null;
    const r = layer.getBoundingClientRect(),
      x = ev.clientX - r.left,
      y = ev.clientY - r.top;
    return waitHits.find((h) => x >= h.x0 && x <= h.x1 && Math.abs(y - h.y) <= 11) || null;
  };
  function setAlerts(list, hooks) {
    chartAlerts = (list || []).filter((a) => Number.isFinite(a.value));
    if (hooks) alertHooks = hooks;
    if (aHot && !chartAlerts.some((a) => a.id === aHot)) heat1(null);
    drawHours();
  }
  const alertAt = (ev) => {
    if (compact || !bars.length || (!chartAlerts.length && !hlines.length) || !layer.contains(ev.target)) return null;
    const r = layer.getBoundingClientRect(),
      x = ev.clientX - r.left,
      y = ev.clientY - r.top,
      plotW = r.width - (chart.priceScale('right').width() || 60);
    if (x > plotW) return null;
    const lab = alertHits.find((h) => x >= h.x0 && x <= h.x1 && Math.abs(y - h.y) <= 10);
    if (lab) return { ...lab, close: x >= lab.cx };
    const near = ev.pointerType === 'touch' ? null : alertHits.find((h) => Math.abs(y - h.y) <= 4);
    if (near) return near;
    const l = ev.pointerType === 'touch' ? null : lineAt(y, 4);
    return l ? { id: `h${l.i}`, line: l } : null;
  };
  function heat1(id, close) {
    host.classList.toggle('al-hot', !!id);
    host.classList.toggle('al-del', !!close);
    if (aHot !== id) {
      aHot = id;
      drawHours();
    }
  }
  function aDown(ev) {
    if (ev.button !== 0 || ev.shiftKey || ruler.on || draw.on) return false;
    const w = onWallet && waitAt(ev);
    if (w) {
      ev.preventDefault();
      ev.stopPropagation();
      onWallet(w.a);
      return true;
    }
    const h = alertAt(ev);
    if (!h) return false;
    ev.preventDefault();
    ev.stopPropagation();
    if (h.close) {
      heat1(null);
      alertHooks.remove(h.id);
      aDrag = { id: null };
      return true;
    }
    if (h.line) {
      aDrag = { id: h.id, line: h.line, value: h.line.price, y0: ev.clientY, moved: false };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      return true;
    }
    aDrag = { id: h.id, value: chartAlerts.find((a) => a.id === h.id).value, y0: ev.clientY, moved: false };
    chart.applyOptions({ handleScroll: false, handleScale: false });
    return true;
  }
  function aMove(ev) {
    if (!aDrag) {
      if (!ev.buttons) {
        const w = waitAt(ev)?.key || null;
        if (w !== waitHot) {
          waitHot = w;
          host.classList.toggle('wh-hot', !!w);
          drawHours();
        }
        const h = alertAt(ev);
        if (h || aHot) heat1(h?.id || null, h?.close);
      }
      return false;
    }
    if (aDrag.id && (aDrag.moved || Math.abs(ev.clientY - aDrag.y0) > 2)) {
      const p = candles.coordinateToPrice(ev.clientY - layer.getBoundingClientRect().top);
      if (p > 0) {
        aDrag.moved = true;
        aDrag.value = p;
        if (aDrag.line) hlines[aDrag.line.i]?.applyOptions({ price: p });
        else drawHours();
      }
    }
    return true;
  }
  function aUp() {
    if (!aDrag) return false;
    const d = aDrag;
    aDrag = null;
    chart.applyOptions({ handleScroll: true, handleScale: true });
    if (d.line && d.moved) {
      const arr = hread();
      arr[d.line.i] = +d.value.toFixed(pxDecimals(d.value));
      localStorage.setItem(hkey(), JSON.stringify(arr));
      drawLines();
    } else if (d.id && d.moved) alertHooks?.move(d.id, d.value);
    drawHours();
    return true;
  }
  ind = new Set(
    stored(
      'ind',
      INDICATORS.filter((i) => i.on).map((i) => i.id),
    ),
  );

  // ---------- indicators ----------
  function clearExtra() {
    for (const s of Object.values(extra))
      try {
        chart.removeSeries(s);
      } catch {
        /* removed with its pane */
      }
    extra = {};
  }
  function ensure(id, make) {
    if (!extra[id]) extra[id] = make();
    return extra[id];
  }
  let indVals = {};
  const keep = (id, vals) => {
    indVals[id] = vals;
    return vals;
  };
  const pts = (vals) => bars.map((b, i) => (vals[i] == null ? { time: b.time } : { time: b.time, value: vals[i] }));

  function drawIndicators() {
    indVals = {};
    const closes = bars.map((b) => b.close);
    volume.applyOptions({ visible: ind.has('vol') });
    volume.setData(
      bars.map((b) => ({
        time: b.time,
        value: b.volume || 0,
        color: b.close >= b.open ? 'rgba(66,224,94,.28)' : 'rgba(255,95,95,.28)',
      })),
    );
    const want = new Set();
    for (const [id, n, color] of [
      ['ema20', 20, '#ff9f0a'],
      ['ema50', 50, '#5e5ce6'],
      ['ema200', 200, '#bf5af2'],
    ]) {
      if (!ind.has(id)) continue;
      want.add(id);
      ensure(id, () => chart.addSeries(LineSeries, line(color))).setData(pts(keep(id, ema(closes, n))));
    }
    if (ind.has('bb')) {
      const b = bollinger(closes);
      keep('bbup', b.up);
      keep('bblo', b.lo);
      for (const k of ['up', 'mid', 'lo']) {
        want.add('bb' + k);
        ensure('bb' + k, () =>
          chart.addSeries(LineSeries, { ...line('#8e8e93'), lineStyle: k === 'mid' ? 2 : 0 }),
        ).setData(pts(b[k]));
      }
    }
    if (ind.has('vwap')) {
      want.add('vwap');
      ensure('vwap', () => chart.addSeries(LineSeries, { ...line('#30b0c7'), lineStyle: 1 })).setData(
        pts(
          keep(
            'vwap',
            (STEPS[tf] || 60) < 86400
              ? vwap(bars, daySeed?.before === bars[0]?.time ? daySeed : null)
              : bars.map(() => null),
          ),
        ),
      );
    } /* one candle a day or more: a day's VWAP says nothing */
    // each indicator under the chart has a pane of its own. Some wait for their data, so when the list changes they are all seated again
    const recorded = REC.oi?.recorded ? samples(bars, REC.oi.pts, STEP[tf]) : null;
    const hasOi = recorded ? recorded.some(Number.isFinite) : REC.oi?.pts?.length;
    const flow = REC.cvd?.own ? bars.some((b) => b.buy != null) : REC.cvd?.pts?.length,
      seats = [
        ['cvd', !compact && flow],
        ['oi', !compact && hasOi],
        ['fund', !compact && REC.fund?.pts?.length],
        ['rsi', true],
        ['macd', true],
      ]
        .filter(([id, ready]) => ready && ind.has(id))
        .map(([id]) => id)
        .join();
    if (seats !== paneSeats) {
      paneSeats = seats;
      for (const id of ['cvd', 'oi', 'fund', 'rsi', 'macdh', 'macdl', 'macds'])
        if (extra[id]) {
          try {
            chart.removeSeries(extra[id]);
          } catch {
            /* already gone */
          }
          delete extra[id];
        }
    }
    let pane = 1;
    if (ind.has('cvd') && flow && !compact) {
      // what takers bought less what they sold, added up from the first candle that knows it: from this market's own candles, or from a record
      want.add('cvd');
      const st = STEPS[tf] || 60,
        own = REC.cvd.own,
        l = REC.cvd.pts;
      let j = 0,
        sum = null;
      const vals = bars.map((b) => {
        let v = null;
        if (own) v = b.buy == null ? null : 2 * b.buy - (b.volume || 0);
        else {
          while (j < l.length && l[j][0] < b.time) j++;
          while (j < l.length && l[j][0] < b.time + st) v = (v || 0) + l[j++][1];
        }
        if (v != null) sum = (sum || 0) + v;
        return sum;
      });
      ensure('cvd', () =>
        chart.addSeries(
          LineSeries,
          { ...line(indColor('cvd')), lastValueVisible: true, priceFormat: { type: 'volume' } },
          pane,
        ),
      ).setData(pts(keep('cvd', vals)));
      pane++;
    }
    if (ind.has('oi') && hasOi && !compact) {
      // open interest at the end of each candle; the candle in progress takes the figure of now
      want.add('oi');
      const l = REC.oi.pts,
        st = STEPS[tf] || 60,
        old = Math.max(3600, 2 * REC.oi.step);
      let j = 0;
      const vals =
        recorded ||
        bars.map((b) => {
          while (j < l.length - 1 && l[j + 1][0] <= b.time + st) j++;
          const q = l[j];
          return q[0] <= b.time + st && q[0] >= b.time - old && q[1] > 0 ? q[1] : null;
        });
      if (REC.oi.own && oiNow > 0 && vals.length) vals[vals.length - 1] = oiNow;
      ensure('oi', () =>
        chart.addSeries(
          REC.oi.recorded ? HistogramSeries : LineSeries,
          {
            ...line(indColor('oi')),
            lastValueVisible: !recorded || vals.at(-1) != null,
            priceFormat: { type: 'volume' },
          },
          pane,
        ),
      ).setData(pts(keep('oi', vals)));
      pane++;
    }
    if (ind.has('fund') && REC.fund?.pts?.length && !compact) {
      // funding an hour: orange when longs pay, blue when shorts pay
      // a candle longer than an hour shows the average of its hours
      want.add('fund');
      let j = 0;
      const fundPts = REC.fund.pts,
        wide = (STEPS[tf] || 60) > 3600,
        vals = bars.map((b) => {
          if (wide) {
            let s = 0,
              n = 0;
            while (j < fundPts.length && fundPts[j][0] < b.time) j++;
            for (; j < fundPts.length && fundPts[j][0] < b.time + STEPS[tf]; j++) {
              s += fundPts[j][1];
              n++;
            }
            return n ? s / n : null;
          }
          while (j < fundPts.length - 1 && fundPts[j + 1][0] <= b.time) j++;
          const q = fundPts[j];
          return q[0] <= b.time && q[0] > b.time - 2 * 3600 - (STEPS[tf] || 60) ? q[1] : null;
        });
      keep('fund', vals);
      ensure('fund', () =>
        chart.addSeries(
          HistogramSeries,
          {
            priceLineVisible: false,
            lastValueVisible: true,
            priceFormat: { type: 'custom', minMove: 1e-7, formatter: (v) => `${(v * 100).toFixed(4)}%` },
          },
          pane,
        ),
      ).setData(
        bars.map((b, i) =>
          vals[i] == null
            ? { time: b.time }
            : { time: b.time, value: vals[i], color: vals[i] >= 0 ? 'rgba(255,159,10,.6)' : 'rgba(77,163,255,.6)' },
        ),
      );
      pane++;
    }
    if (ind.has('rsi')) {
      want.add('rsi');
      const s = ensure('rsi', () => {
        const x = chart.addSeries(LineSeries, { ...line('#af52de'), lastValueVisible: true }, pane);
        x.createPriceLine({
          price: 70,
          color: css('--dim') || '#444',
          lineStyle: 2,
          lineWidth: 1,
          axisLabelVisible: false,
        });
        x.createPriceLine({
          price: 30,
          color: css('--dim') || '#444',
          lineStyle: 2,
          lineWidth: 1,
          axisLabelVisible: false,
        });
        return x;
      });
      s.setData(pts(keep('rsi', rsi(closes))));
      pane++;
    }
    if (ind.has('macd')) {
      const m = macd(closes);
      keep('macd', m.line);
      const p = pane;
      want.add('macdh');
      want.add('macdl');
      want.add('macds');
      ensure('macdh', () =>
        chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, p),
      ).setData(
        bars.map((b, i) =>
          m.hist[i] == null
            ? { time: b.time }
            : { time: b.time, value: m.hist[i], color: m.hist[i] >= 0 ? 'rgba(66,224,94,.5)' : 'rgba(255,95,95,.5)' },
        ),
      );
      ensure('macdl', () => chart.addSeries(LineSeries, line('#0a84ff'), p)).setData(pts(m.line));
      ensure('macds', () => chart.addSeries(LineSeries, line('#ff9f0a'), p)).setData(pts(m.signal));
    }
    for (const id of Object.keys(extra))
      if (!want.has(id)) {
        try {
          chart.removeSeries(extra[id]);
        } catch {
          /* */
        }
        delete extra[id];
      }
    const panes = chart.panes();
    // the panels share at most 45% of the height, each the same: the price keeps the rest
    if (panes.length > 1 && panes.length !== paneCount) {
      const n = panes.length - 1,
        each = Math.min(compact ? 0.18 : 0.16, 0.45 / n);
      panes[0].setStretchFactor(1 - each * n);
      for (let i = 1; i <= n; i++) panes[i].setStretchFactor(each);
    }
    paneCount = panes.length;
    renderLegend();
  }
  const scheduleRecalc = () => {
    if (recalcT) return;
    recalcT = setTimeout(() => {
      recalcT = null;
      drawIndicators();
    }, 700);
  };

  // ---------- legend ----------
  let legendBox = null,
    legendAt = 0; // how far it reaches into the plot, right and down. Measured again every other second at most
  function legendIn() {
    if (!legend || big) return [0, 0];
    if (!legendBox || Date.now() - legendAt > 2000) {
      const a = legend.getBoundingClientRect(),
        b = acv.getBoundingClientRect();
      legendBox = [a.right - b.left, a.bottom - b.top];
      legendAt = Date.now();
    }
    return legendBox;
  }
  function renderLegend(b) {
    if (!legend || !cur) return;
    let liqLine = '';
    b = b || bars[bars.length - 1];
    if (!b) {
      if (!loading) {
        legend.style.display = '';
        legend.innerHTML = `<b>${esc(cur.base)}</b> ${esc(venueLabel(cur))} · ${tf} &nbsp; ${cur.venue === 'all' && total && !mix ? 'No volume candles yet' : 'No candles yet'} · trying again`;
      }
      return;
    }
    const ch = b.close / b.open - 1;
    let html = `${compact ? '' : `<b>${esc(cur.base)}</b> ${esc(venueLabel(cur))}${mix ? ` · ${b.n} of ${total} DEX${total === 1 ? '' : 's'}` : borrowed} · `}${tf}${byMark ? ' · mark price' : ''} &nbsp; <span class="nb">O <b>${px(b.open)}</b></span> <span class="nb">H <b>${px(b.high)}</b></span> <span class="nb">L <b>${px(b.low)}</b></span> <span class="nb">C <b class="${ch >= 0 ? 'up' : 'dn'}">${px(b.close)}</b> <span class="${ch >= 0 ? 'up' : 'dn'}">${pct(ch)}</span></span>${compact ? '' : ` &nbsp; <span class="nb">V <b>${usd(b.volume)}</b></span>`}`;
    if (hours) {
      const live = b === bars[bars.length - 1],
        p = phaseOf(b.time),
        n = live ? hoursNow() : null;
      if (n) html += `${compact ? '<br>' : ' &nbsp; '}<span class="hrs ${n.kind}">${n.text}</span>`;
      else if (p)
        html += `${compact ? '<br>' : ' &nbsp; '}<span class="hrs ${p[2]}">${hours.name}: ${p[3].toLowerCase()}</span>`;
    }
    const most = !compact && LAYERS.legLiq ? edgeSays : null;
    if (most?.long || most?.short) {
      const ref = bars[bars.length - 1]?.close,
        f = (x, side, c) =>
          x
            ? `<span class="nb"><span class="${c}">${usd(x.usd)}</span> of ${side} ${boxW < 1060 ? 'at' : `if it ${x.price < ref ? 'falls' : 'rises'} to`} ${px(x.price)}${boxW < 880 ? '' : ` (${pct(x.price / ref - 1, 1)})`}</span>`
            : '';
      const two = [f(most.long, 'longs', 'up'), f(most.short, 'shorts', 'dn')].filter(Boolean).join(' · ');
      liqLine = `<span class="liqleg">${most.real ? `<span class="liqtop">Large accounts, liquidated: ${two}<br></span>` : ''}${!most.real || (liq && LAYERS.heat) ? `Liquidations, estimated${liqKey()}` : ''}${most.real ? '' : `<span class="liqtop">${boxW >= 880 ? '.' : ''} Largest: ${two}</span>`}</span>`;
      html += `<br>${liqLine}`;
    }
    if (busy && bars.length < 2)
      html += '<br><span class="hrs ext">No candles from the DEX yet (it is busy): trying again</span>';
    {
      const nx = events.find((e) => e.t > Date.now());
      if (nx && !compact && nx.t - Date.now() < 86400_000) {
        const m = Math.round((nx.t - Date.now()) / 60000);
        html += `<br><span class="hrs ext">next: ${esc(nx.country)} ${esc(nx.title)} in ${m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`}</span>`;
      }
    }
    // every indicator that is on, with its value at the bar under the cursor
    const i = bars.findIndex((x) => x.time === b.time),
      chips = [];
    for (const d of INDICATORS) {
      if (!ind.has(d.id) || d.id === 'vol') continue;
      const v =
        d.id === 'vp'
          ? vpPOC != null
            ? `POC ${px(vpPOC)}${vpSource ? ` · ${vpSource} volume` : ''}`
            : null
          : d.id === 'bb'
            ? indVals.bbup?.[i] != null
              ? `${px(indVals.bblo[i])} – ${px(indVals.bbup[i])}`
              : null
            : (() => {
                const a = indVals[d.id];
                if (!a) return null;
                let j = Math.min(i < 0 ? a.length - 1 : i, a.length - 1);
                if ((d.id === 'oi' && !REC.oi?.recorded) || d.id === 'fund') while (j > 0 && a[j] == null) j--;
                return a[j];
              })();
      const src = srcOf(d.id);
      chips.push(
        `<span class="ichip"><i style="background:${indColor(d.id)}"></i>${d.label}${src ? ` <span class="src">${esc(src)}</span>` : ''} <b>${v == null ? '--' : typeof v === 'string' ? v : d.id === 'rsi' ? v.toFixed(1) : d.id === 'macd' ? v.toPrecision(3) : d.id === 'oi' || d.id === 'cvd' ? usd(v) : d.id === 'fund' ? `${(v * 100).toFixed(4)}%` : px(v)}</b></span>`,
      );
    }
    if (chips.length && !compact) html += `<br>${chips.join('')}`;
    if (overlays.size) {
      for (const [k, o] of overlays) {
        const last = o.last;
        if (!last) continue;
        const ref = bars[bars.length - 1]?.close || b.close;
        const far = last / ref - 1;
        html += `<br><span style="color:${VENUE_COLOR[o.venue]}">━</span> ${VENUE_SHORT[o.venue]} ${esc(o.sym)} <b>${px(last)}</b> <span class="${far >= 0 ? 'up' : 'dn'}">${gapText(far)}</span>`;
      }
    }
    // chart text can be switched off from Layers: everything, or keep only the liquidation line
    if (!LAYERS.legend) html = LAYERS.legLiq && liqLine ? liqLine : '';
    legend.innerHTML = html;
    legend.style.display = html ? '' : 'none';
  }
  // linked charts: a crosshair moved by the user is reported out; one set from outside is not reported back
  let crossCb = null,
    rangeCb = null,
    quiet = 0;
  chart.timeScale().subscribeVisibleTimeRangeChange((r) => {
    if (!quiet && r && rangeCb) rangeCb(r);
  });
  chart.subscribeCrosshairMove((p) => {
    if (!quiet && crossCb) crossCb(p?.time ?? null);
    lastCross = p?.point ? candles.coordinateToPrice(p.point.y) : null;
    if (evAt.length || evHot != null) pointEvents(p?.point ? p.point.x : null);
    const d = p?.time ? p.seriesData.get(candles) : null;
    renderLegend(d ? bars.find((x) => x.time === d.time) : null);
  });

  // ---------- horizontal lines ----------
  const hkey = () => `hl:${cur?.venue}:${cur?.sym}`,
    hread = () => stored(hkey(), []).filter(isLevel),
    tread = () => stored(tkey(), []).filter(isTrend);
  function lineAt(y, d) {
    let best = null;
    hread().forEach((price, i) => {
      const yy = hlines[i] && candles.priceToCoordinate(price),
        g = yy == null ? 1e9 : Math.abs(yy - y);
      if (g <= d && (!best || g < best.g)) best = { price, i, y: yy, g };
    });
    return best;
  }
  function drawLines() {
    for (const l of hlines) candles.removePriceLine(l);
    hlines = hread().map((p) =>
      candles.createPriceLine({
        price: p,
        color: css('--yellow') || '#f2e84b',
        lineWidth: 1,
        lineStyle: 0,
        axisLabelVisible: true,
        title: '',
      }),
    );
  }
  /** lines drawn when this market was still written by the thousand follow it */
  function keepLines(k, now) {
    const f = (p) => keptOne(k, p, now),
      h = hread(),
      t = tread(),
      h1 = h.map(f),
      t1 = t.map(([a, p, b, q]) => [a, f(p), b, f(q)]);
    if (`${h}|${t}` !== `${h1}|${t1}`) {
      localStorage.setItem(hkey(), JSON.stringify(h1));
      localStorage.setItem(tkey(), JSON.stringify(t1));
    }
  }
  function addLine(price = lastCross) {
    if (price == null || !cur) return false;
    const arr = hread();
    arr.push(+price.toPrecision(8));
    localStorage.setItem(hkey(), JSON.stringify(arr));
    drawLines();
    return true;
  }
  // key levels: the previous day's high and low, today's open, the previous week's high and low (UTC days, weeks from Monday),
  // drawn only when the candles on screen reach back far enough to know them
  let lvl = [];
  function drawLevels() {
    for (const l of lvl)
      try {
        candles.removePriceLine(l);
      } catch {
        /* gone */
      }
    lvl = [];
    if (!LAYERS.keylv || bars.length < 2 || STEP[tf] >= 86400) return;
    const D = 86400,
      t = bars[bars.length - 1].time,
      first = bars[0].time,
      day = Math.floor(t / D) * D,
      wk = Math.floor((t / D - 4) / 7) * 7 * D + 4 * D;
    const hl = (a, b) => {
      let h = -Infinity,
        l = Infinity;
      for (const x of bars)
        if (x.time >= a && x.time < b) {
          if (x.high > h) h = x.high;
          if (x.low < l) l = x.low;
        }
      return Number.isFinite(h) ? [h, l] : null;
    };
    const add = (price, title) =>
      lvl.push(
        candles.createPriceLine({ price, color: MUT, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }),
      );
    if (first <= day - D) {
      const r = hl(day - D, day);
      if (r) {
        add(r[0], 'prev day high');
        add(r[1], 'prev day low');
      }
    }
    const o = bars.find((x) => x.time >= day);
    if (o && first < day) add(o.open, 'day open');
    if (first <= wk - 7 * D) {
      const r = hl(wk - 7 * D, wk);
      if (r) {
        add(r[0], 'prev week high');
        add(r[1], 'prev week low');
      }
    }
  }
  function clearLines() {
    localStorage.removeItem(hkey());
    localStorage.removeItem(tkey());
    drawLines();
    drawHours();
  }

  // ---------- load ----------
  const ask = (m, end) =>
    fetch(
      `/api/candles?venue=${m.venue}&sym=${encodeURIComponent(m.sym)}&tf=${tf}&limit=${compact ? (end ? 300 : 240) : 600}${end ? `&end=${end}` : ''}`,
    )
      .then((x) => x.json())
      .then((r) => candlesOne(`${m.venue}:${m.sym}`, r))
      .catch(() => ({ candles: [] }));
  const clean = (r) => {
    const seen = new Set();
    return alive(
      (r.candles || [])
        .filter((x) => Number.isFinite(x.open) && !seen.has(x.time) && seen.add(x.time))
        .map((x) => ({ ...x }))
        .sort((a, b) => a.time - b.time),
    );
  };
  const cacheKey = (m) => `${m.venue}|${m.sym}|${tf}|${compact ? 240 : 600}`;
  let retryTimer, retries;
  function retryPartial(r) {
    clearTimeout(retryTimer);
    if (!r.partial || !r.candles?.length) return;
    const id = reqId;
    retryTimer = setTimeout(
      () => {
        if (id === reqId && !dead) refill();
      },
      [4000, 12000, 30000][retries++] || 60000,
    );
  }
  async function load(m, newTf = tf) {
    clearTimeout(retryTimer);
    retries = 0;
    // a new market or timeframe starts from an empty chart: the old candles, liquidation map and markers go at once,
    // and live prices wait until the new candles are in (never painted onto the previous market's last candle)
    const switching = !cur || cur.venue !== m.venue || cur.sym !== m.sym || newTf !== tf;
    cur = m;
    tf = newTf;
    const id = ++reqId;
    ovId++;
    if (switching) {
      loading = true;
      mix = null;
      recFor = '';
      REC = {};
      bars = [];
      clearExtra();
      indVals = {};
      try {
        candles.setData([]);
        volume.setData([]);
        markers.setMarkers([]);
      } catch {
        /* not drawn yet */
      }
      liq = null;
      liqCells = null;
      real = null;
      waits = null;
      edgeSays = null;
      edgeKey = '';
      drawHours();
      if (legend) {
        legend.style.display = '';
        legend.innerHTML = `<b>${esc(m.base)}</b> ${esc(venueLabel(m))} · ${tf} &nbsp; <span class="sub">loading…</span>`;
      }
    }
    if (note) note.textContent = 'Loading…';
    const ck = cacheKey(m),
      hit = CANDLE_CACHE.get(ck),
      held = hit && !hit.r.partial && Date.now() - hit.at < 120_000 ? hit : null;
    const r = held ? held.r : await ask(m);
    if (!held) keepCandles(ck, r);
    if (id !== reqId || dead) return;
    bars = clean(r);
    loading = false;
    byMark = !!r.mark;
    borrowed =
      r.source && r.source !== m.k ? ` · candles from ${esc(venueLabel({ venue: r.source.split(':')[0] }))}` : '';
    if (m.venue === 'all') useMix(r);
    // right after a server start the history may not be in yet: a near-empty answer is retried a few seconds later
    // a venue that is rate-limiting answers nothing for a while: try again three times, waiting longer each time
    // a short history is retried three times; an empty one keeps being retried every minute (a short one can be a new market)
    if (bars.length < 20 && ((m.__retried || 0) < 3 || bars.length < 2)) {
      const n = (m.__retried = (m.__retried || 0) + 1);
      busy = n > 1 && bars.length < 2;
      CANDLE_CACHE.delete(ck);
      setTimeout(
        () => {
          if (cur === m && id === reqId && !dead) load(m, tf);
        },
        [4000, 12000, 30000][n - 1] || 60000,
      );
    } else {
      retryPartial(r);
      delete m.__retried;
      busy = false;
    }
    const d = pxDecimals(bars[bars.length - 1]?.close || m.mid || 1);
    const N = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    candles.applyOptions({
      priceFormat: { type: 'custom', minMove: 1 / 10 ** d, formatter: (v) => N.format(v).replace('-', '−') },
    }); // written like every other price on the page
    candles.setData(bars);
    marks = [];
    markers.setMarkers([]);
    drawLevels();
    if (unitOf(`${m.venue}:${m.sym}`) > 1) keepLines(`${m.venue}:${m.sym}`, bars[bars.length - 1]?.close);
    clearExtra();
    REC = {};
    drawIndicators();
    drawLines();
    hours = null;
    hoursFetched = '';
    refFor = '';
    refVol = null;
    vpSource = '';
    vpPOC = null;
    recFor = '';
    REC = {};
    oiNow = null;
    daySeed = null;
    seedFor = '';
    drawHours();
    loadHours();
    loadRefVol();
    loadRec();
    loadSeed();
    dropOverlays();
    ovList = [];
    chart.timeScale().fitContent();
    if (bars.length > 160)
      chart.timeScale().setVisibleLogicalRange({ from: bars.length - (compact ? 120 : 180), to: bars.length + 4 });
    if (note) note.textContent = r.note || (bars.length ? `${bars.length} candles · ${r.source}` : 'No candles yet');
    more = bars.length >= 20;
    paging = false;
    renderLegend();
    if (held && Date.now() - held.at > (big ? 5000 : Math.min(60_000, STEP[tf] * 250))) {
      const up = refill();
      if (big) await up;
    } // shown at once, then brought up to now (a picture waits for it)
    return r;
  }
  /** What was missed (the live feed was cut, the tab slept, another page was open): fetched and merged, the view stays where it was. */
  async function refill(second) {
    if (!cur || loading || dead || !bars.length) return;
    const id = reqId,
      r = await ask(cur);
    if (id !== reqId || dead) return;
    if (r.candles?.length && mix) mix.remember(r, bars.at(-1));
    const got = clean(r);
    if (!got.length) {
      if (!second)
        setTimeout(() => {
          if (id === reqId) refill(true);
        }, 15_000);
      return;
    } // a server that has just started may not have them yet
    retryPartial(r);
    keepCandles(cacheKey(cur), r);
    if (cur.venue === 'all' && got.at(-1).time >= bars.at(-1).time) useMix(r);
    const n = bars.length,
      last = bars[n - 1],
      g = got[got.length - 1],
      rg = chart.timeScale().getVisibleLogicalRange();
    if (!mix && g.time === last.time)
      Object.assign(g, {
        high: Math.max(g.high, last.high),
        low: Math.min(g.low, last.low),
        close: last.close,
        ...((last.volume || 0) > (g.volume || 0) ? { volume: last.volume, buy: last.buy ?? g.buy } : null),
      });
    bars = [...bars.filter((b) => b.time < got[0].time), ...got, ...bars.filter((b) => b.time > g.time)];
    candles.setData(bars);
    drawIndicators();
    loadHours();
    if (ovList.length) overlay(ovList, true);
    const by = rg && rg.to >= n - 1 ? bars.length - n : 0;
    if (rg) chart.timeScale().setVisibleLogicalRange({ from: rg.from + by, to: rg.to + by });
    renderLegend();
  }

  // scrolling to the left edge loads the previous page of candles
  let more = false,
    paging = false;
  async function loadOlder() {
    if (!more || paging || !cur || !bars.length) return;
    paging = true;
    const id = reqId,
      first = bars[0].time;
    if (note) note.textContent = 'Loading older candles…';
    let r = await ask(cur, first);
    if (r.partial && id === reqId && !dead) {
      // An older page has no live updates. Give missing sources one more chance before merging it.
      await new Promise((resolve) => setTimeout(resolve, 4000));
      if (id !== reqId || dead) return;
      const next = await ask(cur, first);
      if (next.keys?.length >= r.keys.length) r = next;
    }
    if (id !== reqId) {
      paging = false;
      return;
    }
    const older = alive(
      (r.candles || []).filter((c) => Number.isFinite(c.open) && c.time < first).sort((a, b) => a.time - b.time),
      bars[0],
    );
    if (!older.length) {
      more = false;
      paging = false;
      if (note) note.textContent = `${bars.length} candles · start of the DEX's history`;
      return;
    }
    const range = chart.timeScale().getVisibleLogicalRange();
    bars = [...older.map((c) => ({ ...c })), ...bars];
    daySeed = null;
    candles.setData(bars);
    drawIndicators();
    loadHours();
    loadSeed();
    if (!REC.cvd?.own) loadRec(true);
    if (range)
      chart.timeScale().setVisibleLogicalRange({ from: range.from + older.length, to: range.to + older.length });
    if (note)
      note.textContent = `${bars.length} candles · ${new Date(bars[0].time * 1000).toISOString().slice(0, 10)} onward`;
    paging = false;
  }
  chart.timeScale().subscribeVisibleLogicalRangeChange((rg) => {
    if (rg && rg.from < 15) loadOlder();
    if (hours || liq || events.length || chartAlerts.length || ind.has('vp')) requestAnimationFrame(drawHours);
  });
  new ResizeObserver((es) => {
    legendBox = null;
    boxW = es[0].contentRect.width || boxW;
    if (hours || liq || real || events.length || chartAlerts.length) drawHours();
  }).observe(layer);
  // the price scale moves on its own (autoscale, drag): keep the map glued to prices
  const liqTick = setInterval(() => {
    if (liq || chartAlerts.length) drawHours();
  }, 400);

  /** Same asset on the other venues, on the same price scale. Again: the lines are brought up to now. */
  function dropOverlay(k) {
    const o = overlays.get(k);
    if (!o) return;
    overlays.delete(k);
    try {
      chart.removeSeries(o.series);
    } catch {
      /* */
    }
  }
  function dropOverlays() {
    for (const k of [...overlays.keys()]) dropOverlay(k);
  }
  async function overlay(others, again) {
    const id = ++ovId;
    ovList = others || [];
    if (!again) dropOverlays();
    if (!ovList.length) {
      renderLegend();
      return;
    }
    await Promise.all(
      ovList.map(async (o) => {
        const r = await ask(o);
        if (id !== ovId || dead || !r?.candles?.length || r.source !== `${o.venue}:${o.sym}`) return; // another market or timeframe since; borrowed charts are skipped
        dropOverlay(o.venue + o.sym);
        const s = chart.addSeries(LineSeries, {
          ...line(venueInks(document.documentElement.dataset.theme === 'light')[o.venue], 1),
          lastValueVisible: true,
          title: VENUE_SHORT[o.venue],
        });
        const data = r.candles.map((c) => ({ time: c.time, value: c.close }));
        const seen = new Set();
        s.setData(data.filter((p) => (seen.has(p.time) ? false : seen.add(p.time))).sort((a, b) => a.time - b.time));
        overlays.set(o.venue + o.sym, { series: s, venue: o.venue, sym: o.sym, last: data[data.length - 1]?.value });
      }),
    );
    renderLegend();
  }

  // ---------- live ----------
  function push(price, usdVol, tMs, side, blended) {
    if (!cur || loading || !Number.isFinite(price)) return;
    const step = STEP[tf];
    const t = blended?.time ?? Math.floor(tMs / 1000 / step) * step;
    const last = bars[bars.length - 1];
    if (last && t < last.time) return;
    if (!last || t > last.time) {
      const o = last && (!blended || t === last.time + step) ? last.close : price,
        b = {
          time: t,
          open: o,
          high: Math.max(o, price),
          low: Math.min(o, price),
          close: price,
          volume: usdVol,
          n: blended?.n,
          buy: last?.buy != null ? (side === 'buy' ? usdVol : 0) : undefined,
        }; // its open is part of its range
      bars.push(b);
      candles.update(b);
      scheduleRecalc();
      if (hours) drawHours();
    } else {
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      last.close = price;
      if (blended) {
        last.volume = blended.volume;
        last.n = blended.n;
      } else last.volume += usdVol;
      if (side === 'buy' && last.buy != null) last.buy += usdVol;
      candles.update(last);
      if (ind.has('vol'))
        volume.update({
          time: last.time,
          value: last.volume,
          color: last.close >= last.open ? 'rgba(66,224,94,.28)' : 'rgba(255,95,95,.28)',
        });
      scheduleRecalc();
    }
    renderLegend();
  }
  function trade(t) {
    if (mix) return mix.trade(t);
    if (cur && t.venue === cur.venue && t.sym === cur.sym) {
      push(byMark ? bars[bars.length - 1]?.close : t.p, t.usd || 0, t.t, t.side);
      addMark(t);
    }
  } // drawn from the mark, a trade only brings its dollars
  function tick(row, loaded) {
    // every row update moves the last candle from the mid, so the chart breathes between trades; a chart that has just loaded takes
    // the price now at once, on the candle in progress only (a market that is shut gets no new one)
    if (!cur || !row || row.venue !== cur.venue || row.sym !== cur.sym || !row.mid) return;
    oiNow = row.oi || null;
    if (loaded && !(bars.length && Math.floor(Date.now() / 1000 / STEP[tf]) * STEP[tf] === bars[bars.length - 1].time))
      return;
    push(row.mid, 0, Date.now());
  }
  function overlayTick(row) {
    const o = overlays.get(row.venue + row.sym);
    if (!o || !row.mid) return;
    const t = Math.floor(Date.now() / 1000 / STEP[tf]) * STEP[tf];
    o.last = row.mid;
    try {
      o.series.update({ time: t, value: o.last });
    } catch {
      /* older than last point */
    }
  }

  const api = {
    get sources() {
      return mix?.keys || [];
    },
    tickAll(get) {
      if (!mix || loading) return;
      const last = bars.at(-1),
        next = mix.read(get, last.close);
      if (!next || next.time + STEP[tf] <= Date.now() / 1000) return;
      if (last.time === next.time && last.volume === next.volume && last.close === next.close && last.n === next.n)
        return;
      push(next.close, next.volume, 0, null, next);
      const hit = CANDLE_CACHE.get(cacheKey(cur));
      if (hit) mix.remember(hit.r, bars.at(-1));
    },
    load,
    refill,
    overlay,
    trade,
    tick,
    overlayTick,
    addLine,
    clearLines,
    lineNear(clientY) {
      const y = clientY - layer.getBoundingClientRect().top,
        h = lineAt(y, 6);
      return h ? h.price : null;
    },
    removeLine(price) {
      const arr = hread();
      const i = arr.indexOf(price);
      if (i >= 0) {
        arr.splice(i, 1);
        localStorage.setItem(hkey(), JSON.stringify(arr));
        drawLines();
      }
    },
    get lines() {
      return { h: hread(), t: tread() };
    },
    set lines(v) {
      localStorage.setItem(hkey(), JSON.stringify(v.h));
      localStorage.setItem(tkey(), JSON.stringify(v.t));
      drawLines();
      drawHours();
    },
    setBubbles(on, seed = []) {
      bubbles = on;
      marks = [];
      if (on) seed.forEach(addMark);
      else markers.setMarkers([]);
    },
    get tf() {
      return tf;
    },
    get cur() {
      return cur;
    },
    get ind() {
      return ind;
    },
    // the chart as one image: candles and panes, plus the drawn overlays (liquidation map, volume profile, sessions, events)
    get tf() {
      return tf;
    },
    snapshot() {
      drawHours();
      const c = chart.takeScreenshot(),
        out = document.createElement('canvas');
      out.width = c.width;
      out.height = c.height;
      const g = out.getContext('2d');
      g.drawImage(c, 0, 0);
      g.drawImage(hcv, 0, 0, c.width, c.height);
      if (acv.width) g.drawImage(acv, 0, 0, c.width, c.height);
      return { canvas: out, title: cur ? `${cur.base} · ${venueLabel(cur)} · ${tf}` : '' };
    },
    setInd(set) {
      ind = set;
      localStorage.setItem('ind', JSON.stringify([...ind]));
      clearExtra();
      drawIndicators();
      refFor = '';
      loadRefVol();
      recFor = '';
      loadRec();
      loadSeed();
      drawHours();
    },
    setLiq,
    /** where the large accounts wait to buy and to sell · open(wallet): what a press on one of them does */
    setWaits(d, open) {
      if (open) onWallet = open;
      setWaits(d);
    },
    setEvents,
    setAlerts,
    get liqOn() {
      return !!liq;
    },
    priceAt(clientY) {
      const p = candles.coordinateToPrice(clientY - layer.getBoundingClientRect().top);
      return Number.isFinite(p) ? p : null;
    },
    onCross(fn) {
      crossCb = fn;
    },
    onRange(fn) {
      rangeCb = fn;
    },
    // show the crosshair at a moment from another chart: the candle that holds that moment on this timeframe
    crossAt(t) {
      if (dead) return;
      quiet++;
      try {
        if (t == null || !bars.length) chart.clearCrosshairPosition();
        else {
          let b = null;
          for (const x of bars) {
            if (x.time > t) break;
            b = x;
          }
          if (b) chart.setCrosshairPosition(b.close, b.time, candles);
          else chart.clearCrosshairPosition();
        }
      } catch {
        /* not drawn yet */
      } finally {
        quiet--;
      }
    },
    setTimeRange(r) {
      if (dead || !r || !bars.length) return;
      quiet++;
      try {
        chart.timeScale().setVisibleRange(r);
      } catch {
        /* outside the data */
      } finally {
        setTimeout(() => quiet--, 0);
      }
    },
    redraw() {
      drawHours();
      renderLegend();
      drawLevels();
    },
    setReal(d) {
      real = d?.levels?.longs ? d.levels : null;
      drawHours();
      renderLegend();
    },
    get rulerPts() {
      return ruler.a && ruler.b ? { a: { ...ruler.a }, b: { ...ruler.b } } : null;
    },
    set rulerPts(v) {
      ruler.a = v?.a || null;
      ruler.b = v?.b || null;
      drawHours();
    },
    get visibleRange() {
      return chart.timeScale().getVisibleLogicalRange();
    },
    get dayRange() {
      const t = bars.length ? bars[bars.length - 1].time - 86400 : 0;
      if (!t || STEP[tf] > 3600 || bars[0].time > t) return null;
      /* longer candles, or too few of them, are not the last 24 hours */ let lo = Infinity,
        hi = -Infinity;
      for (const b of bars)
        if (b.time >= t) {
          lo = Math.min(lo, b.low);
          hi = Math.max(hi, b.high);
        }
      return Number.isFinite(lo) ? { lo, hi } : null;
    },
    // zoom as a number of candles on screen, kept per chart and restored against the newest candle
    get zoom() {
      const r = chart.timeScale().getVisibleLogicalRange();
      return r && bars.length ? Math.max(10, Math.round(Math.min(r.to, bars.length) - Math.max(r.from, 0))) : null;
    },
    zoomTo(z) {
      if (!z || bars.length < 10) return;
      try {
        chart.timeScale().setVisibleLogicalRange({ from: bars.length - Math.min(z, bars.length), to: bars.length + 3 });
      } catch {
        /* not drawn */
      }
    },
    set visibleRange(v) {
      if (v) chart.timeScale().setVisibleLogicalRange(v);
    },
    setRuler(on) {
      ruler.on = on;
      if (on) draw.on = false;
      host.style.cursor = on || draw.on ? 'crosshair' : '';
    },
    setDraw(on) {
      draw.on = on;
      if (on) ruler.on = false;
      host.style.cursor = on || ruler.on ? 'crosshair' : '';
    },
    clearRuler() {
      ruler.a = ruler.b = null;
      drawHours();
    },
    get rulerOn() {
      return ruler.on;
    },
    destroy() {
      dead = true;
      clearInterval(cdTick);
      clearInterval(recTick);
      CHARTS.delete(api);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      clearTimeout(recalcT);
      clearInterval(liqTick);
      chart.remove();
      layer.remove();
      hcv.remove();
      acv.remove();
    },
  };
  CHARTS.add(api);
  if (RULER_ON.v) api.setRuler(true);
  return api;
}
