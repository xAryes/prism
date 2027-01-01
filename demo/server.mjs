// No live server imports. Only the static pages, a recorded market and the same wire format as Prism.
import http from 'node:http';
import fs from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { accept } from '../server/pagesocket.mjs';
import { page } from './public.mjs';

const { at, events, ticks, answers } = JSON.parse(
  brotliDecompressSync(fs.readFileSync(new URL('./market.json.br', import.meta.url))),
);
const date = new Date(at).toISOString().slice(0, 10);
const venues = Object.fromEntries(events.pulse.venues.map((v) => [v.id, v.state]));
const health = { ok: true, demo: date, venues };
const key = (route) => {
  const u = new URL(route, 'http://localhost/api/');
  // Limit and presentation options do not change which market was recorded.
  for (const k of ['limit', 'tz', 'want', 'on']) u.searchParams.delete(k);
  u.searchParams.sort();
  return u.pathname + u.search;
};
const data = new Map(Object.entries(answers).map(([route, d]) => [key(route), d]));
const books = [];
for (const [route, d] of data)
  if (route.startsWith('/api/book?')) {
    const q = new URLSearchParams(route.split('?')[1]);
    books.push({ ...d, k: q.get('venue') + ':' + q.get('sym') });
  }
const note = 'This detail is outside the recording.';
const empty = {
  focus: { ok: true },
  health,
  venues: events.pulse.venues,
  book: { bids: [], asks: [], note },
  trades: [],
  candles: { candles: [], note },
  whales: { list: [], moves: [] },
  waits: { buy: [], sell: [] },
  spot: { rows: [] },
  hours: [],
  news: { articles: [] },
  'predictions/week': { h: [] },
  fundhist: {},
  fundheat: { rows: [], hours: [] },
  wallet: null,
};
// Rewind even the markets whose price changed only once during the recording.
const rewind = {};
for (const name of ['rows', 'xrows']) {
  const changed = new Set(ticks.flatMap((t) => Object.keys(t?.[name] || {})));
  rewind[name] = events[name].rows
    .filter((r) => changed.has(r.k))
    .map(({ k, mid, bid, ask }) => ({ k, mid, bid, ask }));
}
function stream(out, write) {
  const send = (name, d) => write('event: ' + name + '\ndata: ' + JSON.stringify(d) + '\n\n');
  send('hello', { cid: 'demo' });
  for (const [name, d] of Object.entries(events)) send(name, d);
  let i = 0;
  const step = () => {
    if (out.writableLength > 4e6) return out.destroy();
    const tick = i === ticks.length ? rewind : ticks[i];
    i = (i + 1) % (ticks.length + 1);
    for (const name of ['rows', 'xrows']) {
      const rows = Object.values(tick?.[name] || {});
      if (rows.length) send(name, { part: true, rows });
    }
    for (const b of books) send('book', b);
  };
  step();
  const timer = setInterval(step, 1000);
  out.once('close', () => clearInterval(timer));
}
function index(res, html) {
  const px = answers['candles?venue=hyperliquid&sym=BTC&tf=1h&limit=300']?.candles.slice(-25).map((c) => c.close);
  const start = JSON.stringify({ px, live: Object.keys(venues).filter((id) => venues[id] === 'live') }).replaceAll(
    '<',
    '\\u003c',
  );
  res.end(
    html
      .replace(
        '<head>',
        () => `<head><script type="application/json" id="start-data">${start}</script>
 <script src="/demo.js" data-time="${at}"></script>`,
      )
      .replace(
        '<body>',
        `<body><div id="demo" style="position:sticky;top:0;flex:none;z-index:101;background:#d6c7ff;color:#21173c;font:600 13px/23px 'Instrument Sans',sans-serif;text-align:center">Demo: recorded on ${date}<span id="demo-note"></span></div>`,
      ),
  );
}
function serve(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader(
    'content-security-policy',
    "default-src 'self'; connect-src 'self' ws://localhost:* ws://127.0.0.1:*; font-src 'self' data:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; form-action 'none'; frame-ancestors 'none'",
  );
  if (req.method !== 'GET') return res.writeHead(405).end();
  const u = new URL('http://localhost' + req.url),
    p = u.pathname;
  if (p === '/demo.js')
    return res
      .writeHead(200, { 'content-type': 'text/javascript' })
      .end(fs.readFileSync(new URL('./page.js', import.meta.url)));
  if (page(req, res, index)) return;
  if (p === '/api/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    return stream(res, (t) => res.write(t));
  }
  if (p.startsWith('/api/')) {
    const name = p.slice(5);
    let d = data.get(key(req.url));
    if (!d) {
      res.setHeader('x-demo-missing', '1');
      d = Object.hasOwn(empty, name) ? empty[name] : {};
    }
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(d));
  }
  if (p.startsWith('/go/')) return res.end('Exchange links are off in the offline demo.');
  if (p.startsWith('/logo/')) {
    const label = p
      .slice(6)
      .replace(/[^a-z0-9]/gi, '')
      .slice(0, 2);
    return res
      .writeHead(200, { 'content-type': 'image/svg+xml' })
      .end(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#42404e"/><text x="16" y="21" fill="white" font-family="sans-serif" font-size="14" text-anchor="middle">${label}</text></svg>`,
      );
  }
  res.writeHead(404).end();
}
export function demo(port, host) {
  const server = http.createServer(serve).on('upgrade', (req, sock) => {
    sock.on('error', () => sock.destroy());
    if (req.url !== '/api/stream' || (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host))
      return sock.destroy();
    const write = accept(req, sock);
    if (write) stream(sock, write);
  });
  return new Promise((ok, no) =>
    server.once('error', no).listen(port, host, () => {
      console.log('Demo: recorded on ' + date + ' · http://localhost:' + server.address().port);
      ok(server);
    }),
  );
}
