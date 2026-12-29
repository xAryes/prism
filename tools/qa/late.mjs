// A venue that is late after a start, or down, must not read as positions closing. Offline, in a folder of its own.
//   node tools/qa/late.mjs          the record knows what each venue held
//   node tools/qa/late.mjs first    first start after an update: it does not, so nothing is compared until every venue has answered
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const R = new URL('../../server/', import.meta.url).href,
  first = process.argv[2] === 'first';
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'prism-late-')));
fs.mkdirSync('.cache');
process.env.PRISM_DATA = path.resolve('.cache');
globalThis.fetch = async () => {
  throw new Error('offline');
};
globalThis.WebSocket = class {
  addEventListener() {}
  close() {}
  send() {}
};
let bad = 0;
const ok = (c, ...m) => {
    if (!c) bad++;
    console.log(c ? 'ok  ' : 'FAIL', ...m);
  },
  pc = (x) => (x == null ? 'none' : `${(x * 100).toFixed(1)}%`);
const real = Date.now,
  t0 = Math.floor(real() / 1000),
  five = Math.floor(t0 / 300) * 300,
  hr = Math.floor(t0 / 3600) * 3600;
let shift = 0;
Date.now = () => real() + shift;
const st = globalThis.setTimeout,
  timers = [];
globalThis.setInterval = (f, ms) => {
  timers.push([f, ms]);
  return 0;
};
globalThis.setTimeout = (f, ms, ...a) => (ms >= 1000 ? 0 : st(f, ms, ...a));
// four Solana venues held forty million dollars of SOL all day; longs were paid until three hours ago and pay since
const HELD = { phoenix: 14e6, bulk: 6e6, pacifica: 5e6, jupiter: 15e6 },
  hours = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [hr - i * 3600, i < 3 ? 2e-5 : -2e-5]));
const s5 = Array.from({ length: 300 }, (_, i) => [
    five - (300 - i) * 300,
    60 + (i % 7) * 0.01,
    40e6 + i * 10,
    1000,
    900,
  ]),
  vo = Object.fromEntries(Object.entries(HELD).map(([v, x]) => [v, [five - 300, x]]));
fs.writeFileSync(
  '.cache/analytics.json',
  JSON.stringify({
    oi2: true,
    bullet8: true,
    s5: { SOL: s5 },
    oh: {},
    liq: {},
    fv: { SOL: { phoenix: hours, bulk: hours, pacifica: hours, jupiter: hours } },
    ...(first ? {} : { vo: { SOL: vo } }),
  }),
);
const { markets, venues } = await import(R + 'store.mjs'),
  an = await import(R + 'analytics.mjs'),
  all = await import(R + 'combined.mjs');
const add = (v, base = 'SOL', oi = HELD[v], px = 60) =>
  markets.set(`${v}:${base}`, {
    k: `${v}:${base}`,
    venue: v,
    sym: base,
    base,
    mult: 1,
    group: 'Crypto',
    cat: 'Majors',
    oi,
    mid: px,
    mark: px,
    oracle: px,
    rate1h: 1e-5,
    ts: Date.now(),
    vol24: 1e6,
    flow: new Map(),
    hist: [],
    h24: [],
    oiHist: [],
  });
for (const v of Object.keys(HELD))
  venues.set(v, { id: v, rateKind: v === 'jupiter' ? 'borrow' : 'funding', covers: { oi: true } });
const sol = () => {
  shift += 61_000;
  for (const m of markets.values()) m.ts = Date.now();
  return all.assetStats().find((c) => c.base === 'SOL');
}; // a minute on: nothing is read from memory
add('phoenix');
add('bulk');
let c = sol();
if (first) {
  ok(c.oiCh24 == null, 'first start after an update, two venues late: no change is given', pc(c.oiCh24));
  add('pacifica');
  add('jupiter');
  c = sol();
  ok(Math.abs(c.oiCh24) < 0.01, 'every venue in: the change is back', pc(c.oiCh24));
} else {
  ok(c.oi === 20e6, 'the total shown is what answers now', c.oi);
  ok(Math.abs(c.oiCh24) < 0.01, 'two venues late: open interest did not fall', pc(c.oiCh24));
  an.startAnalytics({ ask: false });
  const snap = timers.find((x) => x[1] === 300_000)[0],
    last = () => an.REC.s5.SOL.at(-1);
  shift += 6 * 60_000;
  for (const m of markets.values()) m.ts = Date.now();
  for (let i = 0; i < 25; i++) add('phoenix', `X${i}`, 1e5, 1);
  snap();
  ok(Math.abs(last()[2] - 40e6) < 1e5, 'the record keeps no cliff while they are late', last()[2]);
  add('pacifica');
  add('jupiter');
  shift += 300_000;
  markets.get('jupiter:SOL').oi = 9e6;
  for (const m of markets.values()) m.ts = Date.now();
  snap();
  ok(Math.abs(last()[2] - 34e6) < 1e5, 'they answer again: their own figure is used, a real fall shows', last()[2]);
  c = sol();
  ok(Math.abs(c.oiCh24 + 0.15) < 0.01, 'and in the change over a day', pc(c.oiCh24));
}
console.log(bad ? `${bad} FAIL` : 'all ok');
process.exit(bad ? 1 : 0);
