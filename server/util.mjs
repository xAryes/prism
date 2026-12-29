// Small shared helpers: timed fetch with latency tracking, symbol normalisation, asset classes.

// Node's fetch keeps one HTTP/2 connection for each site. When it dies without a word (the network changed, the Mac slept), all
// that is asked after waits on it until its time is up, for hours: GM Trade and the Solana network stood still that way once.
// Over HTTP/1.1 a request that runs out of time takes its connection with it, and the next one opens another (tools/qa/deadline.mjs checks it).
{
  new Headers(); // loads Node's own client
  const at = Symbol.for('undici.globalDispatcher.2'),
    Agent = globalThis[at]?.constructor; // older versions of Node do not have it, nor HTTP/2 by default
  if (Agent?.name === 'Agent')
    globalThis[at] = new Agent({
      allowH2: false,
      connect: { timeout: 10_000 },
      keepAliveTimeout: 15_000,
      keepAliveMaxTimeout: 60_000,
    });
}

export const now = () => Date.now();
export const sec = () => Math.floor(Date.now() / 1000);
export const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
/** The hours of a market from its first trade or its first move on: some DEXs fill the weeks before it opened with one flat price. l: [[start, price, dollars traded, …], …], oldest first */
export const sinceOpening = (l) => {
  let i = 0;
  while (i < l.length - 1 && !(l[i][2] > 0) && l[i][1] === l[i + 1][1]) i++;
  return i ? l.slice(i) : l;
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Run fn every ms, but never a second round on top of one still on its way: on a busy machine or a slow API they pile up. */
export function every(ms, fn, fail = () => {}) {
  let since = 0;
  return setInterval(async () => {
    if (since && Date.now() - since < 60_000) return; /* after a minute it is lost: start again */
    const t = (since = Date.now());
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      if (since === t) since = 0;
    }
  }, ms);
}

// Per-host request pacing. Public venue APIs rate-limit by IP, so every call goes through a queue:
// interactive requests (chart, book) jump ahead of background ones (history backfill), and a 429 pauses the host.
const RATE = {
  'fapi.asterdex.com': 12,
  'mainnet.zklighter.elliot.ai': 4,
  'edgex-prod-v2.edgex.exchange': 5,
  'api.starknet.extended.exchange': 10,
  'archive.prod.nado.xyz': 6,
  'api.pacifica.fi': 4,
  'perp-api.phoenix.trade': 2,
  'tradingapi.bullet.xyz': 15,
  'perps-api.jup.ag': 6,
  'lite-api.jup.ag': 0.4,
  'market-data.grvt.io': 10,
  'gateway.prod.nado.xyz': 10,
  'gmx.squids.live': 5,
}; // lite-api: five calls every ten seconds at most
// Phoenix takes about one request a second, and some fifteen more in a hurry (measured on 25 December 2026): what runs in the background goes slower, so that the hurry is left to charts
const CALM = { 'perp-api.phoenix.trade': 0.8 };
const hosts = new Map();
export const laneState = () =>
  Object.fromEntries(
    [...hosts].map(([k, h]) => [
      k,
      {
        queued: h.q.length,
        gap: Math.round(h.gap),
        left: h.left,
        resetIn: h.resetAt ? Math.round((h.resetAt - Date.now()) / 1000) : null,
        prios: h.q.map((j) => j.prio).join(''),
      },
    ]),
  );
function lane(host) {
  let h = hosts.get(host);
  if (!h) {
    const gap = 1000 / (RATE[host] || 8);
    h = {
      q: [],
      next: 0,
      gap,
      best: gap,
      slowT: 0,
      calm: CALM[host] ? 1000 / CALM[host] : 0,
      backT: 0,
      timer: null,
      left: null,
      resetAt: 0,
    };
    hosts.set(host, h);
  }
  return h;
}
function pump(h) {
  if (h.timer || !h.q.length) return;
  const wait = Math.max(0, h.next - Date.now());
  h.timer = setTimeout(() => {
    h.timer = null;
    h.q.sort((a, b) => a.prio - b.prio);
    // Credit budgets (IETF RateLimit header): background work waits while the budget is low,
    // everything waits when it is nearly spent. Interactive requests keep the reserve.
    if (h.left != null && Date.now() < h.resetAt) {
      const floor = h.q[0].prio >= 2 ? 500 : h.q[0].prio >= 1 ? 320 : 0; // background always leaves room for a chart or book request
      if (h.left < floor) {
        h.next = h.resetAt + 200;
        h.budgetWait = h.q[0].prio;
        h.lastGo = h.lastGo || 0;
        return pump(h);
      }
    }
    if (h.calm && h.q[0].prio >= 1) {
      const at = h.backT + Math.max(h.calm, h.gap);
      if (Date.now() < at) {
        h.next = at;
        h.budgetWait = h.q[0].prio;
        return pump(h);
      }
      h.backT = Date.now();
    }
    const job = h.q.shift();
    h.budgetWait = null;
    h.lastGo = Date.now();
    h.next = Date.now() + h.gap;
    job.run();
    pump(h);
  }, wait);
}
const slot = (host, prio) =>
  new Promise((run) => {
    const h = lane(host);
    h.q.push({ prio, run });
    // a more urgent request should not sit behind a background job that is waiting out the budget
    if (h.timer && h.budgetWait != null && prio < h.budgetWait) {
      clearTimeout(h.timer);
      h.timer = null;
      h.budgetWait = null;
      h.next = Math.max(Date.now(), (h.lastGo || 0) + h.gap);
    }
    pump(h);
  });

const cache = new Map();
/** fetch JSON with pacing, a timeout, optional short cache, and one retry after a 429. Records latency on the venue. */
/** host → when its last answer began to come: the moment its figures are of, however long the rest of it takes */
export const headAt = new Map();
/** patient: a long list over a slow line is read as long as it keeps coming; the timeout then counts the silence, three minutes at most in all
 *  body: what is asked, for those that want it posted */
export async function getJSON(
  url,
  { status, timeout = 12000, headers, prio = 1, ttl = 0, patient = false, body } = {},
) {
  const posted = body === undefined ? null : JSON.stringify(body),
    kept = posted ? `${url} ${posted}` : url;
  if (ttl) {
    const c = cache.get(kept);
    if (c && c.exp > Date.now()) return c.val;
  }
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    await slot(host, prio);
    const t0 = performance.now();
    const ctl = new AbortController();
    let timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        ...(posted ? { method: 'POST', body: posted } : {}),
        headers: {
          'user-agent': 'perps-terminal/1.0',
          accept: 'application/json',
          ...(posted ? { 'content-type': 'application/json' } : {}),
          ...headers,
        },
      });
      headAt.set(host, Date.now());
      const rl = res.headers.get('ratelimit')?.match(/r=(\d+).*?t=(\d+)/);
      if (rl) {
        const h = lane(host);
        h.left = +rl[1];
        h.resetAt = Date.now() + +rl[2] * 1000;
      }
      const ra = +res.headers.get('retry-after');
      if (res.status === 429 && attempt < 3) {
        const h = lane(host),
          t = Date.now();
        h.left = -1;
        h.resetAt = t + (ra || (rl ? +rl[2] : 4 * (attempt + 1))) * 1000;
        if (t - h.slowT > 1500) {
          h.slowT = t;
          h.gap = Math.min(h.gap * 1.5, Math.max(2500, h.best));
        }
        continue;
      } // below every floor: a chart waits too, asking again at once would only be refused again
      const h = lane(host);
      if (h.gap > h.best) h.gap = Math.max(h.best, h.gap * 0.985); // slower after a refusal, back to its pace answer by answer
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split('?')[0]}`);
      let json;
      if (patient) {
        const dec = new TextDecoder();
        let s = '';
        for await (const part of res.body) {
          s += dec.decode(part, { stream: true });
          clearTimeout(timer);
          timer = setTimeout(() => ctl.abort(), Math.max(1000, Math.min(timeout, 180_000 - (performance.now() - t0))));
        }
        json = JSON.parse(s + dec.decode());
      } else json = await res.json();
      if (status) status.rtt(performance.now() - t0);
      if (ttl) {
        cache.set(kept, { val: json, exp: Date.now() + ttl });
        if (cache.size > 500) cache.delete(cache.keys().next().value);
      }
      return json;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Run async jobs with a concurrency cap. */
export async function pool(items, n, fn) {
  const q = [...items];
  const workers = Array.from({ length: Math.min(n, q.length) }, async () => {
    while (q.length) {
      const it = q.shift();
      try {
        await fn(it);
      } catch {
        /* per-item failure is fine */
      }
    }
  });
  await Promise.all(workers);
}

/** One question to a socket, opened for it and closed after. take(message) gives the answer, undefined while it is not complete. */
export const askSocket = (url, send, take, ms = 8000) =>
  new Promise((ok, no) => {
    let over = false;
    const ws = new WebSocket(url),
      end = (f, x) => {
        if (over) return;
        over = true;
        clearTimeout(t);
        try {
          ws.close();
        } catch {
          /* closed already */
        }
        f(x);
      },
      t = setTimeout(() => end(no, new Error(`no answer ${new URL(url).host}`)), ms);
    ws.onopen = () => ws.send(JSON.stringify(send));
    ws.onerror = ws.onclose = () => end(no, new Error(`closed ${new URL(url).host}`));
    ws.onmessage = (e) => {
      let a;
      try {
        a = take(JSON.parse(e.data));
      } catch {
        return;
      }
      if (a !== undefined) end(ok, a);
    };
  });

// Same coin, different tickers across venues. Grouping key for the cross-venue view.
const ALIAS = {
  SPACEX: 'SPCX',
  XAU: 'GOLD',
  XAG: 'SILVER',
  CL: 'WTIOIL',
  WTI: 'WTIOIL',
  NGAS: 'NATGAS',
  US500: 'SP500',
  US100: 'NDX',
  BRENT: 'BRENTOIL',
  TON: 'GRAM', // Toncoin became Gram in 2026; GM Trade still lists the old ticker
};

/** "kBONK" → { base: "BONK", mult: 1000 }, "SOL-PERP" → { base: "SOL", mult: 1 } */
export function normalise(raw) {
  let s = String(raw)
    .replace(/\.US$/i, '')
    .replace(/-(USD|PERP|USDC|USDT)$/i, '');
  let mult = 1;
  const k = s.match(/^k([A-Z0-9]+)$/);
  const m = s.match(/^1000([A-Z0-9]+)$/);
  if (k) {
    s = k[1];
    mult = 1000;
  } else if (m) {
    s = m[1];
    mult = 1000;
  }
  return { base: ALIAS[s] || s, mult };
}

/** JSON-RPC call to the Solana RPC (SOLANA_RPC, else the public endpoint). */
export const RPC_URL = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
export async function rpcCall(method, params) {
  const r = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
