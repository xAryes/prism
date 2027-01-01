// Only the public lists below. Never save an unfiltered stream, even temporarily: hello includes the owner's settings.
import { writeFileSync } from 'node:fs';
import { packDemo } from './pack-demo.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { combine } from '../server/onechart.mjs';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Usage: node tools/record-demo.mjs PORT');
const get = (route) =>
  fetch('http://127.0.0.1:' + port + '/api/' + route, {
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  });
const events = {},
  ticks = [];
// Sample real changes for ten seconds. Keep only quotes for markets already in the snapshot.
async function record() {
  const r = await get('stream');
  if (!r.ok) throw Error('Cannot read the Prism stream');
  let buffer = '',
    start;
  for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
    buffer += part;
    let end;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const message = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const [head, line] = message.split('\n'),
        name = head.slice(7);
      if (!['rows', 'xrows', 'pulse', 'sparks', 'refs', 'trades'].includes(name)) continue;
      if (!events[name]) {
        events[name] = JSON.parse(line.slice(6));
        start ??= Date.now();
      } else if (name === 'rows' || name === 'xrows') {
        const d = JSON.parse(line.slice(6));
        if (d.full) continue;
        const sec = Math.floor((Date.now() - start) / 1000);
        if (sec >= 10) return;
        const tick = (ticks[sec] ??= { rows: {}, xrows: {} });
        for (const { k, mid, bid, ask } of d.rows) if (mid > 0) tick[name][k] = { k, mid, bid, ask };
      }
    }
  }
  throw Error('The stream closed before the recording finished.');
}
await record();
const { rows, xrows, pulse } = events;
if (!rows.rows.length || !xrows.rows.length || !ticks.length) throw Error('Wait for prices, then try again.');
for (const v of pulse.venues) {
  delete v.error;
  delete v.url;
}
const markets = [...rows.rows, ...xrows.rows.map((r) => ({ ...r, venue: r.k.split(':')[0] }))];
const routes = [
  'groups',
  'state',
  'coins',
  'sessions',
  'macro',
  'whales',
  'orders',
  'liqs?all=1',
  'liqtotals',
  'fundflips',
  'fundheat?h=24',
  'fundheat?h=72',
  'fundheat?h=168',
  'fundheat?h=336',
  'screener',
  'relstrength?days=1',
  'relstrength?days=7',
  'relstrength?days=30',
  'dexhist',
  'stocks',
  'stocks/since',
  'studies',
  'when',
  'spot',
  'predictions',
];
const chartParts = new Map();
for (const base of ['BTC', 'ETH', 'SOL', 'NVDA', 'HYPE']) {
  const list = markets.filter((m) => m.base === base && m.vol24 > 0);
  routes.push(
    'whales?base=' + base,
    'when?base=' + base,
    'coinhist?base=' + base,
    'waits?base=' + base,
    'spot?base=' + base,
  );
  const parts = [];
  for (const venue of ['hyperliquid', 'aster', 'lighter']) {
    const m = list.find((r) => r.venue === venue);
    if (!m) continue;
    const market = 'venue=' + m.venue + '&sym=' + encodeURIComponent(m.k.slice(m.venue.length + 1));
    const candles = 'candles?' + market + '&tf=1h&limit=300';
    parts.push([m, candles]);
    routes.push(candles, 'book?' + market);
    if (venue === 'hyperliquid') routes.push('trades?' + market);
  }
  chartParts.set(base, { parts, total: new Set(list.map((m) => m.venue)).size });
}
const answers = {};
for (const route of routes) {
  await wait(400);
  if (
    !/^[a-z]+(\/[a-z]+)?(\?|$)/.test(route) ||
    /^(?:chat|debug|link|click|telegram|health|stream|focus)|[?&]f=/.test(route)
  )
    throw Error('Only public market routes are allowed.');
  const r = await get(route);
  if (!r.ok) {
    if (/^(?:book|trades|candles|spot)\?/.test(route)) {
      console.warn('Skipped', route.split('?')[0], r.status);
      continue;
    }
    throw Error(route.split('?')[0] + ' returned ' + r.status);
  }
  const value = await r.json();
  if (route === 'whales') {
    // The first two public whales and the example chosen by Your wallets. Never ask for favourites.
    const example = value.who.find((w) => w.n1 > 2 && w.n1 < 9 && w.p?.off);
    for (const w of new Set([...value.who.slice(0, 2), example]))
      if (/^0x[0-9a-f]{40}$/i.test(w?.a)) routes.push('wallet?a=' + w.a);
  }
  answers[route] = value;
}
// Build the same combined chart locally, so the recorder works against a server from before that route existed.
for (const [base, { parts, total }] of chartParts) {
  const chart = combine(
    parts.map(([m, key]) => [m, answers[key]]),
    total,
    300,
  );
  if (!chart.candles.length) throw Error('Missing candles for ' + base);
  answers['candles?venue=all&sym=' + base + '&tf=1h'] = chart;
}
const bytes = packDemo({ at: rows.t, events, ticks, answers });
console.log(bytes.length, 'bytes');
writeFileSync(new URL('../demo/market.json.br', import.meta.url), bytes);
