// Open positions outside Hyperliquid. Only the public EVM address goes to the page.
// An index on Lighter identifies one subaccount, never a wallet on another DEX.
import { getJSON, every } from './util.mjs';
import { xm } from './store.mjs';
import { GMX_POOL } from './exchanges/tape.mjs';

const minute = 60_000,
  minimum = 100_000,
  large = 500_000,
  address = (a) => (/^0x[0-9a-f]{40}$/i.test(a) && !/^0x0+$/i.test(a) ? a.toLowerCase() : null),
  amount = (x) => ((typeof x === 'number' || (typeof x === 'string' && x.trim())) && Number.isFinite(+x) ? +x : null);

function position(venue, a, m, side, usd, entry, pnl, liq, at) {
  if (!a || !m?.base || !(m.mult > 0) || !(usd >= minimum) || !(entry > 0)) return null;
  const mark = m.mark ?? m.mid,
    off = liq > 0 && mark > 0 ? liq / mark - 1 : null,
    past = off != null && (side === 'long' ? off >= 0 : off <= 0);
  return {
    venue,
    a,
    n: `${a.slice(0, 6)}…${a.slice(-4)}`,
    at,
    base: m.base,
    side,
    usd: Math.round(usd),
    e: entry / m.mult,
    pnl: pnl == null ? null : Math.round(pnl),
    liq: liq > 0 ? liq / m.mult : null,
    off: past ? null : off,
    past: past || undefined,
  };
}

// Envio holds snapshots too. Only current Arbitrum positions, in dollars with 30 decimals.
const url = 'https://gmx-io-628c7d7.dedicated.hyperindex.xyz/v1/graphql',
  query = `{ Position(where: {chainId: {_eq: 42161}, isSnapshot: {_eq: false}, sizeInUsd: {_gte: "${BigInt(minimum) * 10n ** 30n}"}},
    order_by: {sizeInUsd: desc}, limit: 500) { account market isLong sizeInUsd entryPrice unrealizedPnl } }`;

export function gmxPositions(rows, tokens, pools, markets, at) {
  const decimals = new Map();
  for (const { symbol, decimals: d } of tokens) {
    if (decimals.has(symbol) && decimals.get(symbol) !== d) decimals.set(symbol, null);
    else decimals.set(symbol, d);
  }
  const out = [];
  for (const x of rows) {
    const sym = pools.get(String(x.market).toLowerCase()),
      d = decimals.get(sym);
    if (!Number.isInteger(d) || typeof x.isLong !== 'boolean') continue;
    const profit = amount(x.unrealizedPnl),
      p = position(
        'gmx',
        address(x.account),
        markets.get(`gmx:${sym}`),
        x.isLong ? 'long' : 'short',
        amount(x.sizeInUsd) / 1e30,
        amount(x.entryPrice) / 10 ** (30 - d),
        profit == null ? null : profit / 1e30,
        null,
        at,
      );
    if (p) out.push(p);
  }
  return out;
}

export function lighterPositions(account, markets, at) {
  const out = [];
  for (const x of account.positions) {
    const m = markets.get(`lighter:${x.symbol}`);
    if (!m || m.id !== x.market_id || ![1, -1].includes(x.sign) || !(amount(x.position) > 0)) continue;
    const p = position(
      'lighter',
      address(account.l1_address),
      m,
      x.sign === 1 ? 'long' : 'short',
      Math.abs(amount(x.position_value)),
      amount(x.avg_entry_price),
      amount(x.unrealized_pnl),
      amount(x.liquidation_price),
      at,
    );
    if (p) out.push(p);
  }
  return out;
}

// A trade only puts its taker in the queue. Count only what the account read confirms.
const candidates = new Map(),
  seen = new Map(),
  held = new Map();
export function noteLighter(t) {
  const size = t.did?.usd ?? t.usd;
  if (!Number.isSafeInteger(t.a) || t.a < 0 || size < large || seen.has(t.a)) return;
  candidates.set(t.a, { size, at: t.t });
  if (candidates.size > 200) candidates.delete(candidates.keys().next().value);
}

let gmx = [],
  gmxAt = 0,
  lighterAt = 0;
async function readGMX() {
  const { tokens } = await getJSON('https://arbitrum-api.gmxinfra.io/tokens', { prio: 3, ttl: 6 * 60 * minute });
  const r = await getJSON(url, { prio: 3, body: { query } });
  if (r.errors || !Array.isArray(r.data?.Position)) return;
  const at = Date.now();
  gmx = gmxPositions(r.data.Position, tokens, GMX_POOL, xm, at);
  gmxAt = at;
}

async function readLighter(now) {
  for (const [id, at] of seen) if (now - at > 5 * minute) seen.delete(id);
  for (const [id, x] of candidates) if (now - x.at > 10 * minute) candidates.delete(id);
  for (const [id, l] of held) if (now - l[0].at > 20 * minute) held.delete(id);
  // Give an older holding another look even if it has stopped trading.
  const old = [...held].find(([id, l]) => !seen.has(id) && now - l[0].at > 12 * minute);
  const id = old?.[0] ?? [...candidates].sort((a, b) => b[1].size - a[1].size)[0]?.[0];
  if (id == null) return;
  candidates.delete(id);
  seen.set(id, now);
  const r = await getJSON(`https://mainnet.zklighter.elliot.ai/api/v1/account?by=index&value=${id}`, { prio: 3 });
  const x = r.accounts?.find((a) => a.index === id);
  if (!Array.isArray(x?.positions)) return;
  const at = Date.now(),
    positions = lighterPositions(x, xm, at);
  held.delete(id);
  if (positions.length) held.set(id, positions);
  lighterAt = at;
}

export function largePositions(list) {
  const sums = new Map();
  for (const p of list) sums.set(p.a, (sums.get(p.a) || 0) + p.usd);
  return list.filter((p) => sums.get(p.a) >= large);
}

export function otherWhales(now = Date.now()) {
  return {
    gmx: { at: gmxAt, pos: now - gmxAt <= 30 * minute ? largePositions(gmx) : [] },
    lighter: { at: lighterAt, pos: largePositions([...held.values()].flat().filter((p) => now - p.at <= 20 * minute)) },
  };
}

export function startOtherWhales(viewers) {
  let gm = 0,
    lt = 0;
  every(5000, async () => {
    const now = Date.now(),
      live = viewers();
    if (GMX_POOL.size && now - gm >= (live ? 2 : 20) * minute) {
      gm = now;
      await readGMX().catch(() => {});
    }
    if (now - lt >= (live ? 20_000 : 5 * minute)) {
      lt = now;
      await readLighter(now);
    }
  });
}
