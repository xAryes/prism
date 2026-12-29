// Classic indicators over OHLCV arrays ({time, open, high, low, close, volume}). Each returns values aligned to the input.

export function sma(xs, n) {
  const out = new Array(xs.length).fill(null);
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i];
    if (i >= n) s -= xs[i - n];
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}
export function ema(xs, n) {
  const out = new Array(xs.length).fill(null);
  const k = 2 / (n + 1);
  let e = null;
  for (let i = 0; i < xs.length; i++) {
    if (e === null) {
      if (i === n - 1) {
        let s = 0;
        for (let j = 0; j < n; j++) s += xs[j];
        e = s / n;
        out[i] = e;
      }
      continue;
    }
    e = xs[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}
export function bollinger(xs, n = 20, k = 2) {
  const mid = sma(xs, n),
    up = [],
    lo = [];
  for (let i = 0; i < xs.length; i++) {
    if (mid[i] == null) {
      up.push(null);
      lo.push(null);
      continue;
    }
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (xs[j] - mid[i]) ** 2;
    const sd = Math.sqrt(v / n);
    up.push(mid[i] + k * sd);
    lo.push(mid[i] - k * sd);
  }
  return { mid, up, lo };
}
/** VWAP of each UTC day: dollars traded ÷ coins traded. Volume here is already dollars, so a candle's coins are its dollars at its
 *  typical price. A day whose start is not on the chart has no VWAP, unless what traded before it is given: seed = { day, usd, coins }. */
export function vwap(cs, seed) {
  const out = [];
  let day = null,
    usd = 0,
    coins = 0,
    whole = false;
  for (const c of cs) {
    const d = Math.floor(c.time / 86400);
    if (d !== day) {
      const known = seed?.day === d;
      whole = day !== null || c.time % 86400 === 0 || known;
      day = d;
      usd = known ? seed.usd : 0;
      coins = known ? seed.coins : 0;
    }
    const tp = (c.high + c.low + c.close) / 3,
      w = c.volume || 0;
    if (tp > 0) {
      usd += w;
      coins += w / tp;
    }
    out.push(whole && coins > 0 ? usd / coins : null);
  }
  return out;
}
export function rsi(xs, n = 14) {
  const out = new Array(xs.length).fill(null);
  let g = 0,
    l = 0;
  for (let i = 1; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1],
      up = Math.max(d, 0),
      dn = Math.max(-d, 0);
    if (i <= n) {
      g += up;
      l += dn;
      if (i === n) {
        g /= n;
        l /= n;
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
      continue;
    }
    g = (g * (n - 1) + up) / n;
    l = (l * (n - 1) + dn) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}
export function macd(xs, f = 12, s = 26, sig = 9) {
  const a = ema(xs, f),
    b = ema(xs, s);
  const line = xs.map((_, i) => (a[i] != null && b[i] != null ? a[i] - b[i] : null));
  const start = line.findIndex((v) => v != null);
  const sigv = new Array(xs.length).fill(null);
  if (start >= 0) {
    const e = ema(line.slice(start), sig);
    e.forEach((v, i) => {
      sigv[start + i] = v;
    });
  }
  return { line, signal: sigv, hist: line.map((v, i) => (v != null && sigv[i] != null ? v - sigv[i] : null)) };
}

export const INDICATORS = [
  { id: 'vol', label: 'Volume', color: '#5a5a5a', on: true },
  { id: 'ema20', label: 'EMA 20', color: '#ff9f0a', on: true },
  { id: 'ema50', label: 'EMA 50', color: '#5e5ce6', on: false },
  { id: 'ema200', label: 'EMA 200', color: '#bf5af2', on: false },
  { id: 'bb', label: 'Bollinger bands', note: '20, 2', color: '#8e8e93', on: false },
  { id: 'vwap', label: 'VWAP', note: 'starts again each UTC day', color: '#30b0c7', on: false },
  {
    id: 'vp',
    label: 'Volume profile',
    note: 'what traded at each price',
    color: '#c8c8d0',
    light: '#8f8f8a',
    on: false,
  },
  {
    id: 'cvd',
    label: 'CVD',
    note: 'bought minus sold by takers, added up',
    under: true,
    color: '#e5e5ea',
    light: '#3d3d3b',
    on: false,
  },
  {
    id: 'oi',
    label: 'Open interest',
    note: 'of this market, in dollars',
    under: true,
    color: '#ffd60a',
    light: '#a87b00',
    on: false,
  },
  { id: 'fund', label: 'Funding', note: 'per hour', under: true, color: '#ff9f0a', on: false },
  { id: 'rsi', label: 'RSI 14', under: true, color: '#af52de', on: false },
  { id: 'macd', label: 'MACD', note: '12, 26, 9', under: true, color: '#7aa7ff', on: false },
];
/** an indicator's colour in the theme on screen: pale lines vanish on a light page */
export const indColor = (id) => {
  const d = INDICATORS.find((x) => x.id === id);
  return (document.documentElement.dataset.theme === 'light' && d.light) || d.color;
};
