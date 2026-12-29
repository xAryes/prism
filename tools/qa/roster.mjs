// A venue opens one market and closes another while the server runs: Pacifica's own reader against a made-up exchange on this machine. Nothing is asked of the real one.
//   node tools/qa/roster.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const W = fileURLToPath(new URL('../../server/', import.meta.url)),
  D = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-roster-'));
process.chdir(D);
fs.mkdirSync('.cache');
fs.cpSync(W, `${D}/server`, { recursive: true });
fs.symlinkSync(path.join(W, '../public'), `${D}/public`); // the server shares a few files with the page
fs.copyFileSync(path.join(W, '../package.json'), `${D}/package.json`);
const id = 'pacifica';
let list = ['SOL', 'BTC', 'ETH', 'OLD'],
  cut = false;
const asked = [];
const got = [];
const srv = http.createServer((q, r) => {
  asked.push(q.url);
  const l = cut ? ['SOL'] : list;
  r.setHeader('content-type', 'application/json');
  r.end(
    JSON.stringify({
      data:
        q.url === '/info'
          ? l.map((symbol) => ({ symbol, max_leverage: 10, instrument_type: 'perpetual' }))
          : l.map((symbol, i) => ({
              symbol,
              mark: `${100 + i}`,
              mid: `${100 + i}`,
              oracle: '100',
              open_interest: '50',
              volume_24h: '1000',
              funding: '0.00001',
            })),
    }),
  );
});
srv.on('upgrade', (q, s) => {
  const k = crypto
    .createHash('sha1')
    .update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  s.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${k}\r\n\r\n`,
  );
  let buf = Buffer.alloc(0);
  s.on('error', () => {});
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 6) return;
      let n = buf[1] & 127,
        o = 2;
      if (n === 126) {
        n = buf.readUInt16BE(2);
        o = 4;
      }
      if (buf.length < o + 4 + n) return;
      const m = buf.subarray(o, o + 4),
        p = Buffer.from(buf.subarray(o + 4, o + 4 + n));
      for (let i = 0; i < p.length; i++) p[i] ^= m[i % 4];
      if ((buf[0] & 15) === 1) {
        const j = JSON.parse(p.toString());
        if (j.method === 'subscribe') got.push(`${j.params.source}:${j.params.symbol || '*'}`);
      }
      buf = buf.subarray(o + 4 + n);
    }
  });
});
await new Promise((r) => srv.listen(0, r)); // any free port
const at = `localhost:${srv.address().port}`;
const f = `${D}/server/venues/pacifica.mjs`;
fs.writeFileSync(
  f,
  fs
    .readFileSync(f, 'utf8')
    .replaceAll('https://api.pacifica.fi/api/v1', `http://${at}`)
    .replaceAll('wss://ws.pacifica.fi/ws', `ws://${at}/ws`)
    .replace('5 * 60_000', '1500'),
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (n, c, x = '') => {
  console.log(c ? 'ok  ' : 'FAIL', n, x);
  if (!c) bad++;
};
const AT = pathToFileURL(`${D}/server/`).href,
  ST = await import(`${AT}store.mjs`),
  M = await import(`${AT}venues/pacifica.mjs`),
  s = new ST.VenueStatus(M.meta);
ST.venues.set(id, s);
await M.start(s);
await wait(900);
const names = () =>
  [...ST.markets.values()]
    .filter((m) => m.venue === id)
    .map((m) => m.sym)
    .sort()
    .join(' ');
ok('four markets at the start', names() === 'BTC ETH OLD SOL', names());
ok(
  'all four followed on both sockets',
  ['trades', 'bbo', 'book'].every((c) => ['SOL', 'BTC', 'ETH', 'OLD'].every((m) => got.includes(`${c}:${m}`))),
  `${got.length} subscriptions`,
);
ok('nothing has left', ST.gone().length === 0);
got.length = 0;
list = ['SOL', 'BTC', 'ETH', 'NEW'];
await wait(3200);
ok('the new one is there, the closed one is not', names() === 'BTC ETH NEW SOL', names());
ok('only the new one is asked for, once', got.sort().join() === 'bbo:NEW,book:NEW,trades:NEW', got.join(' '));
const g = ST.gone();
ok('the pages are told', g.length === 1 && g[0].endsWith(':OLD'), g.join());
ok(
  'a late price of the closed one does not bring it back',
  ST.upsert(id, 'OLD', { mark: 5 }) === null && names() === 'BTC ETH NEW SOL',
);
got.length = 0;
cut = true;
await wait(2500);
ok('a list cut short is not believed', names() === 'BTC ETH NEW SOL', names());
cut = false;
await wait(2000);
ok('and nothing is asked again after it', got.length === 0, got.join(' '));
list = ['SOL', 'BTC', 'ETH', 'NEW', 'OLD'];
await wait(2500);
ok('the closed one can open again', names() === 'BTC ETH NEW OLD SOL' && got.includes('trades:OLD'), got.join(' '));
process.chdir(os.tmpdir()); // Windows keeps the folder one stands in
fs.rmSync(D, { recursive: true, force: true });
console.log(bad ? `${bad} failed` : '\nall ok');
process.exit(bad ? 1 : 0);
