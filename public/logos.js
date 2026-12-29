// Coin logos. Phoenix's CDN has one for every coin it lists (served by /logo/<coin>); the others are files in public/logos.
// Token logos there come from CoinGecko, matched by price; flags from circle-flags (MIT); Samsung from simple-icons (CC0); metals, energy and index badges are ours.
const PNG =
  '2Z APE APT ASTER AVNT BCH BERA BOME CC DOT EDGE GMX GRAM HBAR ICP KAITO KMNO LDO MELANIA MNT OP PAXG PENDLE PENGU PIPPIN PYTH SEI STRK TIA TRUMP USELESS VAR W WIF WLFI XMR XTEN ZK ZORA';
const SVG = 'BNC BRENTOIL DRAM NATGAS NDX NZDUSD PALLADIUM PLATINUM SAMSUNG SP500 UNITREE URNM USDMXN';
const LOCAL = new Map([
  ...PNG.split(' ').map((b) => [b, `/logos/${b}.png`]),
  ...SVG.split(' ').map((b) => [b, `/logos/${b}.svg`]),
  // the same thing under another name
  ['TON', '/logos/GRAM.png'],
  ['NGAS', '/logos/NATGAS.svg'],
  ['WTI', '/logo/WTIOIL'],
  ['SKHYNIX', '/logo/SKHY'],
]);
// a black drawing on nothing needs a light ground; a picture that is one black disc at this size says less than its letters
export const ON_LIGHT = new Set(['GALA', 'AR', 'BIGTIME', 'BLESS', 'CFX', 'DYM']),
  BLANK = new Set(['FARTCOIN']);
/** The picture for a coin, or null when there is none (the app then draws its letters). */
export const logoSrc = (base, listed) =>
  BLANK.has(base) ? null : LOCAL.get(base) || (listed ? `/logo/${encodeURIComponent(base)}` : null);
