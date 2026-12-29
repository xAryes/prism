// The colour of an asset's line: the colour of its logo, so a line and its name are read together. Two assets close in colour never
// share a chart: the smaller one takes the free colour that is furthest from all the others.
const LOGO = {
  BTC: '#f7931a',
  ETH: '#6f8cff',
  SOL: '#a65bff',
  XRP: '#9aa7b5',
  BNB: '#f3ba2f',
  HYPE: '#7ef0d8',
  ZEC: '#f4c02c',
  DOGE: '#c9ab3a',
  SUI: '#4da2ff',
  NEAR: '#00d68a',
  AAVE: '#9b8cf2',
  LINK: '#3d6bff',
  TRX: '#ff3b3b',
  ADA: '#2f6bff',
  AVAX: '#e84142',
  LTC: '#4f7fd0',
  UNI: '#ff4fa0',
  PEPE: '#4c9a43',
  PUMP: '#59d39b',
  TAO: '#b9c0c8',
  ENA: '#8f9aa6',
  LIT: '#8fa3ff',
  ASTER: '#e7b98a',
  WLD: '#b9c0c8',
  TON: '#2aa3ef',
  DOT: '#e6007a',
  XMR: '#ff6a1f',
  BONK: '#f79a26',
  WIF: '#c58a5c',
  JUP: '#7ad66a',
  GOLD: '#e8c25a',
  XAUT: '#d9b34a',
  PAXG: '#e5cf6a',
  SILVER: '#b8c2cc',
  COPPER: '#c9764a',
  WTIOIL: '#8d7a63',
  BRENTOIL: '#5f93c9',
  NATGAS: '#5fb3e6',
  SP500: '#e5484d',
  NDX: '#16a0c4',
  SPY: '#d8555a',
  QQQ: '#4b62ff',
  SOXL: '#5a78a8',
  NVDA: '#76b900',
  TSLA: '#e82127',
  AAPL: '#a7adb5',
  MSFT: '#2aa5e8',
  GOOGL: '#4f8df5',
  AMZN: '#ff9900',
  META: '#2f7dff',
  MSTR: '#e0453a',
  COIN: '#2f6bff',
  HOOD: '#00c805',
  CRCL: '#7fa8ff',
  MU: '#7a52e0',
  INTC: '#1f9be0',
  AMD: '#3aa86b',
  SNDK: '#e23b3b',
  SKHYNIX: '#f0592a',
  SAMSUNG: '#4a63e0',
  ANT: '#d98a6c',
  SPCX: '#aab3bd',
  OPENAI: '#8ea89e',
};
const SPARE = [
  '#bf5af2',
  '#ff5c8a',
  '#30b0c7',
  '#34c759',
  '#5e8bff',
  '#ffd60a',
  '#e0662f',
  '#9aa7b5',
  '#2fa596',
  '#ff6961',
];
const lab = (hex) => {
  // OKLab: distances there are close to what the eye sees
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b),
    m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b),
    s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
};
const far = (a, b) => Math.hypot((a[0] - b[0]) * 0.7, a[1] - b[1], a[2] - b[2]);
/** one colour for each asset, in the order given (the largest first): first those that can keep the colour of their logo, then the others */
export function huesOf(bases, apart = 0.085) {
  const used = [],
    out = bases.map(() => null),
    near = (h) => Math.min(9, ...used.map((u) => far(lab(h), u))),
    take = (i, c) => {
      used.push(lab(c));
      out[i] = c;
    };
  bases.forEach((b, i) => {
    if (LOGO[b] && near(LOGO[b]) >= apart) take(i, LOGO[b]);
  });
  bases.forEach((b, i) => {
    if (!out[i]) take(i, [...SPARE].sort((x, y) => near(y) - near(x))[0]);
  });
  return out;
}
