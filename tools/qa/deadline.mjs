// A connection that dies without a word: a local site behind a tunnel that stops passing bytes on the connections already open and lets new
// ones through. With the settings of server/util.mjs one request is lost, then everything answers again, live feeds included.
//   node tools/qa/deadline.mjs          with them
//   node tools/qa/deadline.mjs raw      with Node's own: every request after the cut runs out of time
import http2 from 'node:http2';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
process.removeAllListeners('warning');
process.on('warning', () => {}); // the certificate is made here, for this test
const raw = process.argv[2] === 'raw';
if (!raw) await import('../../server/util.mjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deadline-')),
  at = (f) => path.join(dir, f);
execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    at('k'),
    '-out',
    at('c'),
    '-days',
    '1',
    '-subj',
    '/CN=localhost',
  ],
  { stdio: 'ignore' },
);
const site = http2.createSecureServer(
  { key: fs.readFileSync(at('k')), cert: fs.readFileSync(at('c')), allowHTTP1: true },
  (q, r) => r.end('{"ok":true}'),
);
fs.rmSync(dir, { recursive: true });
site.on('upgrade', (q, s) => {
  s.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto
      .createHash('sha1')
      .update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')}\r\n\r\n`,
  );
  s.write(Buffer.from([0x81, 2, 0x68, 0x69]));
});
await new Promise((ok) => site.listen(0, ok));
const dead = new Set(),
  all = new Set();
const tunnel = net.createServer((a) => {
  const b = net.connect(site.address().port),
    me = {};
  all.add(me);
  a.on('data', (d) => dead.has(me) || b.write(d));
  b.on('data', (d) => dead.has(me) || a.write(d));
  for (const x of [a, b]) {
    x.on('error', () => {});
    x.on('close', () => {
      if (!dead.has(me)) {
        a.destroy();
        b.destroy();
      }
    });
  }
});
await new Promise((ok) => tunnel.listen(0, ok));
const url = `https://localhost:${tunnel.address().port}/`,
  get = async () => {
    try {
      return (await (await fetch(url, { signal: AbortSignal.timeout(700) })).json()).ok ? 'answer' : '?';
    } catch (e) {
      return e.name;
    }
  };
const feed = () =>
  new Promise((ok) => {
    const w = new WebSocket(url.replace('https', 'wss')),
      t = setTimeout(() => ok('never opened'), 1500);
    w.onmessage = (e) => {
      clearTimeout(t);
      ok(`says ${e.data}`);
      w.close();
    };
    w.onerror = () => {
      clearTimeout(t);
      ok('error');
    };
  });
const run = async (l) => {
  const out = [];
  for (let i = 0; i < 4; i++) out.push(await get());
  const f = await feed();
  console.log(l.padEnd(14), out.join(', '), '| feed', f);
  return { lost: out.filter((x) => x !== 'answer').length, f };
};
const a = await run('before');
all.forEach((x) => dead.add(x));
const b = await run('the line dies'),
  c = await run('after');
const good = !a.lost && b.lost <= 1 && !c.lost && c.f === 'says hi';
console.log(raw ? 'Node as it comes' : good ? 'PASS' : 'FAILED');
process.exit(raw || good ? 0 : 1);
