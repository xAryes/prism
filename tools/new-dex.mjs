// A list reader for a DEX outside Solana. Resolve and validate every edit before writing the first one.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const id = process.argv[2]?.toLowerCase();
const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (
  !/^[a-z][a-z0-9]{1,23}$/.test(id || '') ||
  id in Object.prototype ||
  ['dex', 'solana', 'all', 'spot', 'polymarket'].includes(id)
)
  fail('Usage: npm run new-dex example (2–24 letters and digits, starting with a letter)');
const name = id[0].toUpperCase() + id.slice(1);
const files = new Map();
function read(file) {
  return files.get(file) ?? fs.readFileSync(path.join(root, file), 'utf8');
}
function insert(file, marker, text) {
  const src = read(file);
  if (src.split(marker).length !== 2) fail('Could not locate ' + marker + ' in ' + file + '. No files changed.');
  files.set(
    file,
    src.replace(marker, () => marker + text),
  );
}
const index = 'server/exchanges/index.mjs',
  test = 'test/' + id + '.test.mjs';
if (
  read('public/format.js').includes("['" + id + "',") ||
  fs.existsSync(path.join(root, test)) ||
  Object.hasOwn(JSON.parse(read('referrals.json')), id)
)
  fail(id + ' already exists. No files changed.');
const todo = 'TODO(' + id + ')';
insert(
  'public/format.js',
  'export const VENUES = [',
  `
  ['${id}', '${name}', '', '${id}.svg', '', 'dex'], // ${todo} dark and light colours, add the logo to public/venues/`,
);
insert(
  'server/referrals.mjs',
  'export const SITE = {',
  `
  ${id}: { home: '', perp: (sym) => '', who: 'none' }, // ${todo} site and market URLs, check referral terms`,
);
insert('referrals.json', '{', `\n  "${id}": "",`);
insert('server/dexhist.mjs', 'export const NAMES = {', `\n  ${id}: [], // ${todo} DefiLlama name`);
insert(
  'server/util.mjs',
  'const RATE = {',
  `\n  '${id}.invalid': 1, // ${todo} replace with the host and its request budget`,
);
insert(
  'docs/data.md',
  '## What each DEX does its own way',
  `\n\n**${name}.** ${todo} Public API, funding interval, open interest and volume units.`,
);
insert(
  index,
  'export const EXCHANGES = {',
  `
  ${id}: {
    live: 30,
    idle: 300,
    meta: dex({name: '${name}', url: '', design: '', covers: {oi:true, book:false, candles:false, flow:false, big:false}}),
    poll: async () => {
      const url = ''; // ${todo} list URL, venue metadata, polling interval and coverage
      if (!url) throw Error('Set the ${name} market list URL');
      return parse.${id}(await j(url));
    },
  },`,
);
insert(index, 'const FEE = {', ` ${id}: null, // ${todo} taker fee as a fraction, or remove if each market gives it\n`);
insert(
  'server/exchanges/lists.mjs',
  'export const parse = {',
  `
  ${id}(list) {
    // ${todo} map actual fields and units. Keep missing figures null.
    return list.map(x => ({
      sym: x.symbol, t: x.base, q: x.quote, cls: null, px: num(x.mark),
      bid: num(x.bid), ask: num(x.ask), f1h: num(x.hourlyRate), every: 1,
      oi: num(x.openUsd), vol: num(x.volumeUsd),
    }));
  },`,
);
for (const [file, table, what] of [
  ['rest', 'rest', 'candles, book and trades'],
  ['feeds', 'FEEDS', 'live book'],
  ['tape', 'HELLO', 'trade subscription'],
  ['history', 'FUND', 'funding history'],
]) {
  insert(
    'server/exchanges/' + file + '.mjs',
    'const ' + table + ' = {',
    `\n  // ${todo} ${id}: ${what} if available. Match meta.covers.`,
  );
}
for (const file of ['public/coins.js', 'server/store.mjs']) {
  const marker = read(file).match(/export const LEADS = \[[^\]]+/)?.[0];
  if (!marker) fail('Cannot find LEADS in ' + file);
  insert(file, marker, `, '${id}'`);
}
insert(
  'tools/qa/compare-dex.mjs',
  'const raw = {',
  `
  ${id}: (d,x) => {
    const s=d.find(r=>r.symbol===x.sym); // ${todo} raw fields and units, before Prism converts them
    return [s.mark,s.hourlyRate,s.openUsd,s.volumeUsd];
  },`,
);
const checklist = [...files.keys()];
files.set(
  test,
  `import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../server/exchanges/lists.mjs';

test('${name} reader is complete', () => {
  const missing = [];
  for (const file of ${JSON.stringify(checklist)}) {
    const src = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    for (const line of src.split('\\n')) if (line.includes('${todo}')) missing.push(file + ' ' + line.trim());
  }
  assert.equal(missing.length, 0, missing.join('\\n'));
});

test('${name} converts a public market to dollars and hourly funding', () => {
  // Replace with a small public response and independently checked values.
  const sample = [];
  assert.ok(sample.length, 'Add a market to ${test} and check its price, hourly funding, open interest and volume.');
  const [row] = parse.${id}(sample);
  assert.ok(row.px > 0 && [row.f1h, row.oi, row.vol].every(Number.isFinite));
});
`,
);
for (const [file, src] of files) fs.writeFileSync(path.join(root, file), src);
console.log('Created the ' + name + ' list reader. Search for ' + todo + ' and fill in:');
for (const [file, src] of files)
  if (file !== test)
    for (const line of src.split('\n'))
      if (line.includes(todo)) console.log('  ' + file + '  ' + line.split(todo)[1].trim());
console.log('Set the same price priority in both LEADS lists. Add a sample in ' + test + '.');
console.log('Run npm test, then node tools/qa/compare-dex.mjs ' + id + ' and check the DEX page.');
