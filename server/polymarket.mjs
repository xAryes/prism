// Polymarket, public and keyless, for the Predictions page:
//  - the questions, every five minutes: the price questions of the assets with the most open interest, then the busiest on the Fed, the economy, crypto and stocks
//  - their odds every six seconds (the middle between the best buyer and the best seller) and the bets as they settle (under a minute behind), only while somebody has the page open
//  - the week of one outcome, when it is asked for
import { num, sec, sleep } from './util.mjs';

const GAMMA = 'https://gamma-api.polymarket.com',
  BOOKS = 'https://clob.polymarket.com',
  FEED = 'https://data-api.polymarket.com/v2';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const ask = async (url, body) => {
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 80)}`);
  return r.json();
};
/** what the page reads: coins [{ base, name, oi, events }], macro [{ group, …event }], an event { title, slug, end, vol24, markets: [{ id, q, yes, was, vol, thin }] }, was: its odds a day ago, thin: nobody quotes it right now */
const P = { at: 0, coins: [], macro: [], bets: [], evs: [], look: 0, odds: 0, fed: 0, from: 0, n: 0 };
const OUT = new Map(),
  TOK = new Map(); // outcome id → { m, yes: token, at: when its odds last moved } · token → [outcome id, 1 it happens | -1 it does not]
const LAST = new Map(); // what each asset and each subject gave the last time it answered: one failed request does not empty a card

/** One outcome of a question. Null when it is settled, and when nobody quotes it: 20 points or more between buyers and sellers and not a trade in a day is not a price. */
function outcome(m) {
  let p, t;
  try {
    p = JSON.parse(m.outcomePrices || '[]');
    t = JSON.parse(m.clobTokenIds || '[]');
  } catch {
    return null;
  }
  const yes = num(p[0]),
    ch = num(m.oneDayPriceChange),
    vol = num(m.volume24hr) || 0;
  if (m.active === false || m.closed || !(yes > 0.005 && yes < 0.995) || (!(num(m.spread) <= 0.2) && !vol)) return null;
  const id = String(m.id),
    had = OUT.get(id),
    live = had && Date.now() - had.read < 60_000,
    x = {
      id,
      q: (m.groupItemTitle || m.question || '').trim(),
      yes: live ? had.m.yes : yes,
      was: ch == null ? null : +(yes - ch).toFixed(4),
      vol: Math.round(vol),
      ...(live && had.m.thin ? { thin: true } : {}),
    };
  return { x, o: { m: x, yes: t[0], no: t[1], at: had?.at || 0, read: had?.read || 0 } };
}
function event(e) {
  const ms = (e.markets || []).map(outcome).filter(Boolean);
  return ms.length
    ? {
        id: String(e.id),
        ev: { title: e.title, slug: e.slug, end: e.endDate, vol24: num(e.volume24hr), markets: ms.map((y) => y.x) },
        outs: ms.map((y) => y.o),
      }
    : null;
}
// price questions only (hit, above, below, close, reach, market cap); five-minute up-or-down markets are noise, and one that ends within three hours is over
const PRICE = /price|\bhit\b|above|below|close|reach|market cap/i,
  NOISE = /up or down|penalty|export|board|resign|lawsuit|tariff|ban\b|ceo\b|shipment|airdrop/i,
  word = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function ofAsset({ base, name }) {
  const q = (name || base).split(/[ ,(]/)[0],
    re = new RegExp(`\\b(${word(q)}|${word(base)})\\b`, 'i');
  const r = await ask(`${GAMMA}/public-search?q=${encodeURIComponent(q)}&limit_per_type=12&events_status=active`);
  return (r.events || [])
    .filter(
      (e) =>
        !e.closed &&
        re.test(e.title) &&
        PRICE.test(e.title) &&
        !NOISE.test(e.title) &&
        Date.parse(e.endDate) > Date.now() + 3 * 3600_000,
    )
    .map(event)
    .filter(Boolean)
    .sort((a, b) => (b.ev.vol24 || 0) - (a.ev.vol24 || 0))
    .slice(0, 6);
}
const TAGS = [
  ['fed', 'Fed'],
  ['economy', 'Economy'],
  ['crypto', 'Crypto'],
  ['stocks', 'Stocks'],
];
const ofTag = async (tag) =>
  (await ask(`${GAMMA}/events?active=true&closed=false&tag_slug=${tag}&order=volume24hr&ascending=false&limit=9`))
    .filter((e) => Date.parse(e.endDate) > Date.now() + 3600_000)
    .map(event)
    .filter(Boolean);

let asking = false;
async function questions(assets) {
  if (asking) return;
  asking = true;
  try {
    const list = assets(),
      jobs = [
        ...list.map((a) => [`a:${a.base}`, () => ofAsset(a)]),
        ...TAGS.map(([tag]) => [`t:${tag}`, () => ofTag(tag)]),
      ];
    if (!list.length) return;
    const keep = async ([k, f]) => {
      try {
        LAST.set(k, { at: Date.now(), l: await f() });
      } catch (e) {
        if (Date.now() - (LAST.get(k)?.at || 0) > 1800_000) LAST.delete(k);
        console.warn(`[polymarket] ${k}: ${e.message}`);
      }
    };
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (jobs.length) {
          await keep(jobs.shift());
          await sleep(200);
        }
      }),
    ); // four at a time
    const fresh = new Map(),
      said = new Set(),
      vols = new Map(),
      read = (k) =>
        (LAST.get(k)?.l || []).map((y) => {
          for (const o of y.outs) fresh.set(o.m.id, o);
          vols.set(y.id, y.ev.vol24 || 0);
          return y.ev;
        });
    const coins = list.map((a) => ({ ...a, events: read(`a:${a.base}`) })).filter((c) => c.events.length),
      macro = TAGS.flatMap(([tag, group]) =>
        read(`t:${tag}`)
          .filter((e) => !said.has(e.slug) && said.add(e.slug))
          .map((e) => ({ group, ...e })),
      );
    OUT.clear();
    TOK.clear();
    for (const [id, o] of fresh) {
      OUT.set(id, o);
      if (o.yes) TOK.set(o.yes, [id, 1]);
      if (o.no) TOK.set(o.no, [id, -1]);
    }
    Object.assign(P, {
      at: Date.now(),
      evs: [...vols].sort((a, b) => b[1] - a[1]).map((x) => x[0]),
      coins,
      macro: macro.sort((a, b) => (b.vol24 || 0) - (a.vol24 || 0)),
    });
  } finally {
    asking = false;
  }
}
/** the best buyer and the best seller of every outcome still open, 240 at a time. Too far apart (20 points), the last odds stay; with no trade in a day besides, it has none */
async function odds() {
  P.odds = Date.now();
  const L = [...OUT.values()].filter((o) => o.yes && o.m.yes > 0.008 && o.m.yes < 0.992);
  for (let i = 0; i < L.length; i += 240) {
    const part = L.slice(i, i + 240),
      d = await ask(
        `${BOOKS}/prices`,
        part.flatMap((o) => ['BUY', 'SELL'].map((side) => ({ token_id: o.yes, side }))),
      ),
      t = Date.now();
    for (const { m, o, x } of part.map((o) => ({ o, m: o.m, x: d[o.yes] }))) {
      if (!x) continue;
      const bid = num(x.BUY) || 0,
        sell = num(x.SELL) || 1,
        far = sell - bid > 0.2 || sell <= bid,
        y = +((bid + sell) / 2).toFixed(4),
        thin = far && !m.vol;
      o.read = t;
      if (thin !== !!m.thin) {
        m.thin = thin || undefined;
        o.at = t;
      }
      if (!far && Math.abs(y - m.yes) >= 0.0009) {
        m.yes = y;
        o.at = t;
      }
    }
  }
}
const SEEN = new Map();
/** The bets of $10 and more, newest first: { t, id, usd, for: 1 it happens | -1 it does not, p: the odds it was made at, rx }. The twenty busiest questions every
 *  time, the others one time in four. An answer is kept five minutes under the same address: the time, which the feed does not read, makes a new one. */
async function bets() {
  P.fed = Date.now();
  const all = P.n++ % 4 === 0,
    first = !P.from,
    oldest = first ? sec() - 3 * 3600 : P.from - 240,
    got = [];
  for (let i = 0; i < P.evs.length && (all || !i); i += 20)
    got.push(
      ...((
        await ask(
          `${FEED}/trades?limit=${first ? 80 : 40}&taker_only=true&filter_type=CASH&filter_amount=10&start=${sec()}&event_id=${P.evs.slice(i, i + 20).join(',')}`,
        )
      ).data || []),
    );
  const rx = Date.now(),
    one = new Map();
  for (const x of got.sort((a, b) => a.timestamp - b.timestamp)) {
    const k = `${x.transaction_hash}|${x.token_id}|${x.size}|${x.price}|${x.proxy_wallet}`,
      to = TOK.get(x.token_id);
    if (SEEN.has(k) || !to || x.timestamp < oldest) continue;
    SEEN.set(k, rx);
    const way = (x.side === 'BUY' ? 1 : -1) * to[1],
      g = `${to[0]}|${way}|${Math.floor(x.timestamp / 4)}`,
      had = one.get(g),
      usd = x.size * x.price; // one order filled against several people is one bet
    if (had) had.usd += usd;
    else one.set(g, { t: x.timestamp * 1000, id: to[0], usd, for: way, p: to[1] > 0 ? x.price : 1 - x.price, rx });
    P.from = Math.max(P.from, x.timestamp);
  }
  P.bets = [
    ...[...one.values()].reverse().map((b) => ({ ...b, usd: Math.round(b.usd), p: +b.p.toFixed(3) })),
    ...P.bets,
  ]
    .sort((a, b) => b.t - a.t)
    .slice(0, 120);
  P.from ||= sec() - 60;
  for (const [k, t] of SEEN) if (rx - t > 3600_000) SEEN.delete(k);
}
const WEEK = new Map();
/** one outcome's odds over seven days, hour by hour: [[t, odds], …] */
export async function weekOf(id) {
  const o = OUT.get(id),
    had = WEEK.get(id);
  if (had && Date.now() - had.at < 240_000) return had.h;
  if (!o?.yes) return null;
  const d = await ask(`${FEED}/prices-history?token_id=${o.yes}&interval=1w&bucket_seconds=3600&limit=200`),
    h = (d.data || []).map((x) => [x.timestamp * 1000, +x.price.toFixed(4)]);
  WEEK.set(id, { at: Date.now(), h });
  if (WEEK.size > 200) WEEK.delete(WEEK.keys().next().value);
  return h;
}
export const predictions = () => {
  P.look = Date.now();
  return { at: P.at, now: Date.now(), coins: P.coins, macro: P.macro, bets: P.bets };
};
/** what moved since then: { at, q: when the questions were last read, odds: { id: yes, or null when nobody quotes it }, bets } */
export const predictionsSince = (t) => {
  P.look = Date.now();
  return {
    at: Date.now(),
    q: P.at,
    odds: Object.fromEntries([...OUT.values()].filter((o) => o.at > t).map((o) => [o.m.id, o.m.thin ? null : o.m.yes])),
    bets: P.bets.filter((b) => b.rx > t),
  };
};

/** assets: () → [{ base, name, oi }], the ones to look for */
export function startPolymarket(assets) {
  const say = (what) => (e) => console.warn(`[polymarket] ${what}: ${e.message}`),
    busy = {},
    once = (k, f) => {
      if (!busy[k]) {
        busy[k] = 1;
        f()
          .catch(say(k))
          .finally(() => {
            busy[k] = 0;
          });
      }
    };
  const round = () => questions(assets).then(bets).catch(say('questions'));
  const first = setInterval(() => {
    if (P.at) clearInterval(first);
    else round();
  }, 15_000);
  setInterval(round, 5 * 60_000);
  setInterval(() => {
    const t = Date.now();
    if (!P.at || t - P.look > 25_000) return;
    if (t - P.odds > 6000) once('odds', odds);
    if (t - P.fed > 12_000) once('bets', bets);
  }, 1000);
}
