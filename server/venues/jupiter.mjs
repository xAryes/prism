// Jupiter Perps: pool-backed (JLP), oracle price, hourly borrow fee instead of funding. Three markets.
import { getJSON, num, rpcCall, every } from '../util.mjs';
import { upsert } from '../store.mjs';

const API = 'https://perps-api.jup.ag/v1';
const MINTS = {
  SOL: 'So11111111111111111111111111111111111111112',
  ETH: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs',
  BTC: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh',
};
export const meta = {
  id: 'jupiter',
  name: 'Jupiter',
  design: 'Pool (JLP), oracle price',
  rateKind: 'borrow',
  url: 'https://jup.ag/perps',
  covers: { flow: false, oi: true, candles: false, book: false },
  method:
    'Pool venue: no order book and no public trade stream. The rate column shows the long borrow fee per hour. Open interest is read on-chain from the custody accounts every 30s: longs = locked tokens × price, shorts = globalShortSizes. The pool takes the other side of each, so both count.',
};

let status;

async function poll() {
  await Promise.all(
    Object.entries(MINTS).map(async ([sym, mint]) => {
      const [st, pool] = await Promise.all([
        getJSON(`${API}/market-stats?mint=${mint}`, { status }),
        getJSON(`${API}/pool-info?mint=${mint}`, { status }).catch(() => null),
      ]);
      const px = num(st.price);
      upsert('jupiter', sym, {
        mid: px,
        mark: px, // oracle-priced pool: mark is the oracle, so no basis
        ch24: num(st.priceChange24H) != null ? num(st.priceChange24H) / 100 : undefined,
        vol24: num(st.volume),
        rate1h: pool ? num(pool.longBorrowRatePercent) / 100 : undefined,
        pool: pool
          ? {
              longUtil: num(pool.longUtilizationPercent),
              shortUtil: num(pool.shortUtilizationPercent),
              longLiq: num(pool.longAvailableLiquidity),
              shortLiq: num(pool.shortAvailableLiquidity),
              shortBorrow: num(pool.shortBorrowRatePercent) / 100,
              openFee: num(pool.openFeePercent) / 100,
            }
          : undefined,
        maxLev: 250,
      });
    }),
  );
  status.markets = 3;
  status.ok();
}

// Custody accounts (Jupiter Perps program). Layout from Jupiter's published IDL: assets start at byte 214.
const CUSTODY = {
  SOL: '7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz',
  ETH: 'AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn',
  BTC: '5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm',
};
async function pollOi() {
  const res = await rpcCall('getMultipleAccounts', [Object.values(CUSTODY), { encoding: 'base64' }]);
  Object.keys(CUSTODY).forEach((sym, i) => {
    const a = res.value[i];
    if (!a) return;
    const d = Buffer.from(a.data[0], 'base64'),
      dec = d[104],
      u = (o) => Number(d.readBigUInt64LE(o));
    const locked = u(230) / 10 ** dec,
      shortUsd = u(246) / 1e6;
    const m = upsert('jupiter', sym, {});
    const px = m.mid ?? m.mark;
    if (!px) return;
    const longUsd = locked * px;
    upsert('jupiter', sym, { oiLong: longUsd, oiShort: shortUsd, oi: longUsd + shortUsd });
  });
}

export async function start(s) {
  status = s;
  await poll();
  pollOi().catch((e) => status.fail(e));
  every(30_000, pollOi, (e) => status.fail(e));
  every(5000, poll, (e) => status.fail(e));
}
