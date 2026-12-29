#!/usr/bin/env node
// npx github:xAryes/prism: starts Prism on this machine and opens it in the browser.
import '../server/node.mjs';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';

const HELP = `prism [options]

  -p, --port <n>    port to listen on (3800, or the next free one)
      --host <ip>   who can reach it: 127.0.0.1 is this machine only, 0.0.0.0 is everybody
  -d, --data <dir>  where it writes what it has seen (~/.prism)
      --no-open     do not open the browser
  -v, --version
  -h, --help

It asks public addresses only: no account, no key, nothing to sign.`;

let o;
try {
  o = parseArgs({
    allowNegative: true,
    options: {
      port: { type: 'string', short: 'p' },
      host: { type: 'string' },
      data: { type: 'string', short: 'd' },
      open: { type: 'boolean', default: true },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
  }).values;
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(1);
}
const root = path.resolve(import.meta.dirname, '..');
if (o.help) {
  console.log(HELP);
  process.exit(0);
}
if (o.version) {
  console.log(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
  process.exit(0);
}

const host = o.host || process.env.HOST || '127.0.0.1',
  first = +(o.port || process.env.PORT || 3800),
  at = (port) => `http://localhost:${port}`;
const free = (port) =>
  new Promise((ok) => {
    const s = net.createServer();
    s.once('error', () => ok(false)).listen(port, host, () => s.close(() => ok(true)));
  });
/** a Prism already running there? */
const mine = (port) =>
  fetch(`${at(port)}/api/health`, { signal: AbortSignal.timeout(1500) })
    .then((r) => r.json())
    .then(
      (j) => !!j.venues,
      () => false,
    );
function show(port) {
  if (!o.open) return;
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [at(port)]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', at(port)]]
        : ['xdg-open', [at(port)]];
  spawn(cmd, args, { stdio: 'ignore', detached: true })
    .on('error', () => {}) // no browser on this machine: the address is written above
    .unref();
}

let port = first;
if (!(await free(port))) {
  if (await mine(port)) {
    console.log(`Prism is already running: ${at(port)}`);
    show(port);
    process.exit(0);
  }
  if (o.port) {
    console.error(`Port ${port} is taken.`);
    process.exit(1);
  }
  while (!(await free(++port))) if (port > first + 50) process.exit(1);
}
process.env.PORT = String(port);
process.env.HOST = host;
process.env.PRISM_DATA = path.resolve(o.data || process.env.PRISM_DATA || path.join(os.homedir(), '.prism'));
const fresh = !fs.existsSync(process.env.PRISM_DATA);
const { ready } = await import('../server/index.mjs');
await ready;
if (fresh)
  console.log(
    'First start: prices are there at once. What is usual for each asset comes within the hour, the largest first.',
  );
console.log('Ctrl+C stops it.');
show(port);
