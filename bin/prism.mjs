#!/usr/bin/env node
// npx github:xAryes/prism: starts Prism on this machine and opens it in the browser.
import '../server/node.mjs';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as util from 'node:util';

const HELP = `prism [options]

  -p, --port <n>    port to listen on (3800, or the next free one)
      --host <ip>   who can reach it: 127.0.0.1 is this machine only, 0.0.0.0 is everybody
  -d, --data <dir>  where it writes what it has seen (~/.prism)
      --demo        replay recorded prices offline (default port 3860)
      --no-open     do not open the browser
  -v, --version
  -h, --help

It asks public addresses only: no account, no key, nothing to sign.`;

let o;
try {
  o = util.parseArgs({
    options: {
      port: { type: 'string', short: 'p' },
      host: { type: 'string' },
      data: { type: 'string', short: 'd' },
      'no-open': { type: 'boolean' },
      demo: { type: 'boolean' },
      project: { type: 'boolean' },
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

const host = o.host || (o.demo ? '127.0.0.1' : process.env.HOST || '127.0.0.1'),
  first = Number(o.port || process.env.PORT || (o.demo ? 3860 : 3800)),
  at = (port) => `http://localhost:${port}`;
const free = (port) =>
  new Promise((ok, no) => {
    const s = net.createServer();
    s.once('error', (e) => (e.code === 'EADDRINUSE' ? ok(false) : no(e))).listen(port, host, () =>
      s.close(() => ok(true)),
    );
  });
/** a Prism already running there? A busy one can take seconds to say so, and a second one would ask the DEXs twice from one address */
const mine = (port) =>
  fetch(`${at(port)}/api/health`, { signal: AbortSignal.timeout(10_000), redirect: 'error' })
    .then((r) => r.json())
    .then(
      (j) => !!j.venues && !!j.demo === !!o.demo,
      () => false,
    );
function show(port) {
  if (o['no-open']) return;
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

function fail(message) {
  console.error(message);
  process.exit(1);
}
if (!Number.isInteger(first) || first < 1 || first > 65535) fail('Choose a port from 1 to 65535 with --port.');
let port = first;
try {
  if (!(await free(port))) {
    if (['127.0.0.1', 'localhost', '0.0.0.0'].includes(host) && (await mine(port))) {
      console.log(`Prism${o.demo ? ' demo' : ''} is already running: ${at(port)}`);
      show(port);
      process.exit(0);
    }
    // in a checkout both would write to one data folder
    if (o.port || process.env.PORT || (o.project && !o.demo))
      fail(`Port ${first} is taken. Try --port ${first === 65535 ? 3900 : first + 1}.`);
    do {
      if (++port > first + 50) fail('No free port nearby. Choose one with --port.');
    } while (!(await free(port)));
    console.log(`Port ${first} is taken. Using ${port} instead.`);
  }
  if (o.demo) {
    const { demo } = await import('../demo/server.mjs');
    await demo(port, host);
  } else {
    process.env.PORT = String(port);
    process.env.HOST = host;
    const folder =
      o.data || process.env.PRISM_DATA || (o.project ? path.join(root, '.cache') : path.join(os.homedir(), '.prism'));
    process.env.PRISM_DATA = path.resolve(folder);
    const fresh = !fs.existsSync(process.env.PRISM_DATA);
    const { ready } = await import('../server/index.mjs');
    await ready;
    console.log('Waiting for the first prices. Each DEX appears as it answers.');
    if (fresh) console.log('On the first start, the history fills in over about an hour, largest markets first.');
    const { venues } = await import('../server/store.mjs');
    let last = 0,
      seconds = 0;
    const progress = setInterval(() => {
      seconds += 5;
      const live = [...venues.values()].filter((v) => v.summary().state === 'live').length;
      if (live !== last) console.log(`${live} of ${venues.size} DEXs answering.`);
      if (!live && seconds === 15)
        console.log(
          'No prices yet. Check your connection. Prism will retry. To explore offline, run npm run demo in a checkout or use --demo.',
        );
      last = live;
      if ((live && live === venues.size) || seconds >= 60) clearInterval(progress);
    }, 5000);
  }
  console.log('Ctrl+C stops it.');
  show(port);
} catch (e) {
  fail(
    ['EACCES', 'EPERM', 'ENOTDIR', 'EEXIST'].includes(e.code) && e.path
      ? 'Cannot use the data folder. Choose a writable directory with --data "path to folder".'
      : e.message,
  );
}
