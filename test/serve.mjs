// A server for a test: offline, on a free port, with a data folder of its own, and a way to ask it things as anybody would.
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
export async function serve(env = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-test-')),
    port = await new Promise((ok) => {
      const s = net.createServer().listen(0, '127.0.0.1', () => {
        const p = s.address().port;
        s.close(() => ok(p));
      });
    }),
    home = `http://localhost:${port}`,
    said = [];
  const p = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: port,
      PRISM_OFFLINE: '1',
      PRISM_DATA: data,
      PRISM_CHAT: '',
      ADMIN_TOKEN: '',
      TRUST_PROXY: '',
      PRISM_FROM: '',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  p.stderr.on('data', (d) => said.push(String(d)));
  await new Promise((ok, no) => {
    p.stdout.on('data', (d) => /http:\/\/localhost/.test(d) && ok());
    p.on('exit', (c) => no(new Error(`the server stopped (${c})\n${said.join('')}`)));
  });
  /** one request, nothing tidied up on the way: fetch would resolve the ".." itself. A stream is left open: its first words come back, and how to close it */
  const ask = (url, { method = 'GET', headers = {}, body, open = false } = {}) =>
    new Promise((ok, no) => {
      const r = http.request(
        { host: '127.0.0.1', port, path: url, method, headers: { host: `localhost:${port}`, ...headers } },
        (x) => {
          const l = [],
            done = () =>
              ok({
                code: x.statusCode,
                headers: x.headers,
                text: Buffer.concat(l).toString(),
                close: () => r.destroy(),
              });
          x.on('data', (c) => {
            l.push(c);
            if (open && Buffer.concat(l).includes('\n\n')) done();
          });
          x.on('end', done);
          x.on('error', no);
        },
      );
      r.on('error', no);
      r.on('upgrade', (x, sock) => {
        sock.destroy();
        ok({ code: x.statusCode, headers: x.headers, text: '' });
      });
      r.end(body);
    });
  return {
    port,
    home,
    data,
    said,
    ask,
    stop: async () => {
      p.removeAllListeners('exit');
      await new Promise((ok) => p.on('exit', ok).kill());
      fs.rmSync(data, { recursive: true, force: true });
    },
  };
}
export const SOCKET = {
  connection: 'Upgrade',
  upgrade: 'websocket',
  'sec-websocket-version': '13',
  'sec-websocket-key': btoa('the sample nonce'),
};
