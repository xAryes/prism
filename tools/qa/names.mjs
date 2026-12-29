// Which assets on the live server have no family or no name, and does every ticker land where it should?
//   node tools/qa/names.mjs [port]     reads the running server's market list (read-only), sorts it with this checkout's rules
import { normalise } from '../../server/util.mjs';
import { classify, learnName, learnClass, nameOf } from '../../server/taxonomy.mjs';

const port = process.argv[2] || 3800,
  rows = new Map();
let known = {};
const SAME = new Set(['DIA', '4']); // called by their ticker   // known: what the server says of the exchanges' assets, family and name
const ctl = new AbortController();
setTimeout(() => ctl.abort(), 4000);
let buf = '';
try {
  const r = await fetch(`http://localhost:${port}/api/stream`, { signal: ctl.signal }),
    dec = new TextDecoder();
  for await (const c of r.body) buf += dec.decode(c, { stream: true });
} catch {
  /* four seconds are enough for the first full list */
}
for (const l of buf.split('\n'))
  if (l.startsWith('data:')) {
    try {
      const d = JSON.parse(l.slice(5));
      if (d.assets) known = { ...known, ...d.assets };
      for (const m of d.rows || []) rows.set(m.k, { ...rows.get(m.k), ...m });
    } catch {
      /* a cut line */
    }
  }
const phx = await fetch('https://perp-api.phoenix.trade/v1/view/exchange/markets')
  .then((r) => r.json())
  .catch(() => []);
for (const m of phx) {
  const b = normalise(m.symbol).base;
  learnName(b, m.metadata?.name);
  learnClass(b, m.metadata?.assetClass, m.metadata?.classifications || []);
}

let bad = 0;
const no = (t) => {
  bad++;
  console.log('  ' + t);
};
const by = new Map();
for (const m of rows.values()) {
  const b = m.base || normalise(m.sym).base;
  if (!by.has(b)) by.set(b, []);
  by.get(b).push(m);
}
console.log(`${rows.size} markets, ${by.size} assets`);
for (const [b, ms] of by) {
  const cat = known[b]?.cat || classify(b).cat,
    one = (m) => m.mid / (m.mult || 1),
    told = ms.filter((m) => m.oi > 1e5 && m.mid),
    px = told.map(one),
    hi = Math.max(...px),
    lo = Math.min(...px);
  if (cat === 'Other') no(`${b}: no family (${ms.map((m) => m.k).join(', ')})`);
  if (!known[b]?.name && !nameOf(b) && !SAME.has(b)) no(`${b}: no name`);
  if (px.length > 1 && hi / lo > (cat === 'Before the IPO' ? 1.12 : 1.03))
    no(
      /* a company without a share has nothing to hold its perps together */ `${b}: venues disagree by ${((hi / lo - 1) * 100).toFixed(1)}% (${told
        .sort((x, y) => one(x) - one(y))
        .map((m) => `${m.k} ${+one(m).toPrecision(6)}`)
        .filter((x, i, l) => i < 3 || i > l.length - 4)
        .join(', ')})`,
    );
}
for (const [raw, base] of [
  ['CL', 'WTIOIL'],
  ['WTI-USD', 'WTIOIL'],
  ['NGAS-USD', 'NATGAS'],
  ['TON', 'GRAM'],
  ['kBONK', 'BONK'],
  ['XAU', 'GOLD'],
  ['SPACEX', 'SPCX'],
])
  if (normalise(raw).base !== base) no(`${raw} reads as ${normalise(raw).base}, not ${base}`);
console.log(bad ? `${bad} to fix` : 'every asset has a family, a name and one price');
process.exit(bad ? 1 : 0);
