// Where Prism listens and where it keeps what it writes down. Each setting is an environment variable, and none is needed.
//   PORT        3800
//   HOST        127.0.0.1: this machine only. 0.0.0.0 opens it to others (a server, a container, a phone on the same Wi-Fi)
//   PRISM_DATA  the folder of what it writes down: open interest and funding hour by hour, your links, your bot. By default .cache, beside this one
//   PRISM_CHAT  1 opens the chat: for a Prism that many people share
//   TRUST_PROXY  to set whenever others reach this Prism through a proxy: 1 behind one that adds the visitor's address at the end of X-Forwarded-For
//                (nginx, Caddy, most hosts), cloudflare behind Cloudflare or its tunnel. With 1, nobody is taken for the owner because of their address
//   ADMIN_TOKEN  the key to the owner's figures from elsewhere: /api/clicks?token=…
//   PRISM_OFFLINE  1 keeps it from asking anybody outside this machine anything: for the tests
//   PRISM_TELEGRAM_HOME  the Prism whose bot this one uses while it has none of its own (telegram.mjs). Empty: each Prism needs a bot of its own
// The others are read where they are used: SOLANA_RPC (venues/gmtrade.mjs), ANTHROPIC_API_KEY (chat.mjs), PRISM_TELEGRAM_TOKEN (telegram.mjs),
// PRISM_FROM and PRISM_OWN (mirror.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = +process.env.PORT || 3800;
export const HOST = process.env.HOST || '127.0.0.1';
export const CHAT = process.env.PRISM_CHAT === '1';
export const PROXY = process.env.TRUST_PROXY || '';
/** The Prism that runs Prism's own bot, for those that have none. Its address becomes the default here the day one is online. */
const home = (process.env.PRISM_TELEGRAM_HOME ?? '').trim().replace(/\/+$/, '');
export const BOT_HOME = /^https?:\/\/[^\s/]+$/.test(home) ? home : '';
const DATA = path.resolve(process.env.PRISM_DATA || path.join(ROOT, '.cache'));
fs.mkdirSync(DATA, { recursive: true });
if (process.env.PRISM_OFFLINE === '1') {
  const ask = globalThis.fetch,
    HERE = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/;
  globalThis.fetch = (u, o) => (HERE.test(String(u?.url || u)) ? ask(u, o) : Promise.reject(new Error('offline'))); // this machine is not anybody
  globalThis.WebSocket = class {
    constructor() {
      throw new Error('offline');
    }
  };
}
/** the path of a file Prism keeps */
export const inData = (name) => path.join(DATA, name);
