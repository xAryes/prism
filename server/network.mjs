// Solana network speed: slot, TPS, slot time, epoch, priority fees (RPC) and Jito tip floor.
import { now, every } from './util.mjs';

const RPC = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
export const net = {
  rpc: RPC.replace(/api-key=[^&]+/, 'api-key=…'),
  slot: null,
  slotAt: 0,
  epoch: null,
  perf: [],
  fees: null,
  tips: null,
  rpcMs: [],
  error: null,
  updated: 0,
};

async function rpc(method, params = []) {
  const t0 = performance.now();
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(10000),
  });
  const j = await res.json();
  net.rpcMs.push(performance.now() - t0);
  if (net.rpcMs.length > 30) net.rpcMs.shift();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

const pct = (arr, q) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

async function fast() {
  try {
    net.slot = await rpc('getSlot', [{ commitment: 'processed' }]);
    net.slotAt = now();
    net.error = null;
  } catch (e) {
    net.error = e.message;
  }
}

async function slow() {
  try {
    const [perf, epoch, fees] = await Promise.all([
      rpc('getRecentPerformanceSamples', [60]),
      rpc('getEpochInfo'),
      // fees paid to lock the accounts perp traders contend for: Jupiter Perps, Phoenix SOL market, Jupiter aggregator
      rpc('getRecentPrioritizationFees', [
        [
          'PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu',
          '71Si24E4uc3oCaPbPZTozC1ptSNNqygjjebxSmErSsC2',
          'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
        ],
      ]),
    ]);
    net.perf = perf
      .map((p) => ({
        t: 0,
        slot: p.slot,
        tps: p.numTransactions / p.samplePeriodSecs,
        nonVote: p.numNonVoteTransactions / p.samplePeriodSecs,
        slotMs: (p.samplePeriodSecs * 1000) / p.numSlots,
      }))
      .reverse();
    // samples are 60s apart, newest last
    const tNow = Math.floor(now() / 1000);
    net.perf.forEach((p, i) => {
      p.t = tNow - (net.perf.length - 1 - i) * 60;
    });
    net.epoch = epoch;
    const f = fees.map((x) => x.prioritizationFee);
    const nz = f.filter((x) => x > 0);
    net.fees = {
      n: f.length,
      nonZeroShare: f.length ? nz.length / f.length : null,
      p50: pct(nz, 0.5),
      p75: pct(nz, 0.75),
      p90: pct(nz, 0.9),
      max: nz.length ? Math.max(...nz) : 0,
    };
    net.updated = now();
    net.error = null;
  } catch (e) {
    net.error = e.message;
  }
  try {
    const r = await fetch('https://bundles.jito.wtf/api/v1/bundles/tip_floor', { signal: AbortSignal.timeout(8000) });
    const [t] = await r.json();
    net.tips = {
      p25: t.landed_tips_25th_percentile,
      p50: t.landed_tips_50th_percentile,
      p75: t.landed_tips_75th_percentile,
      p95: t.landed_tips_95th_percentile,
      p99: t.landed_tips_99th_percentile,
      ema50: t.ema_landed_tips_50th_percentile,
      time: t.time,
    };
  } catch {
    /* tips are optional */
  }
}

export function startNetwork() {
  fast();
  slow();
  every(2000, fast);
  every(30_000, slow);
}

export function networkSummary() {
  return { ...net, rpcP50: pct(net.rpcMs, 0.5), rpcP95: pct(net.rpcMs, 0.95), rpcMs: undefined };
}
