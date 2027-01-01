import test from 'node:test';
import assert from 'node:assert/strict';
import { CATS, catTag, findAssets, findCats, fitsAsset } from '../public/kinds.js';
import { GROUPS, classify, nameOf } from '../server/taxonomy.mjs';

const list = Object.entries({
  BTC: 9, ETH: 8, SOL: 7, HYPE: 6, SP500: 5, SPCX: 4, SPY: 3, NDX: 5, NVDA: 5, AMD: 2, MU: 2, CHIP: 1, GOLD: 5, XAUT: 1, PAXG: 1, WTIOIL: 3, BRENTOIL: 2, DOGE: 2, PEPE: 1, BOME: 0.1, PURRDAT: 1, MSTR: 2, TSLA: 2, JPM: 1, LLY: 1, EURUSD: 3, USDJPY: 2, ANT: 5, AAPL: 2, DRAM: 2, SUI: 1,
}).map(([base, oi]) => ({ base, oi, name: nameOf(base), ...classify(base) })); // prettier-ignore
const got = (q) => findAssets(q, list).map((a) => a.base);

test('what people type finds the asset first, once, whatever it is called', () => {
  for (const [q, first] of Object.entries({
    btc: 'BTC',
    bitcoin: 'BTC',
    sol: 'SOL',
    solana: 'SOL',
    nvidia: 'NVDA',
    apple: 'AAPL',
    tesla: 'TSLA',
    gold: 'GOLD',
    xau: 'GOLD',
    oil: 'WTIOIL',
    nasdaq: 'NDX',
    's&p': 'SP500',
    's&p 500': 'SP500',
    'sp 500': 'SP500',
    euro: 'EURUSD',
    yen: 'USDJPY',
    hyperliquid: 'HYPE',
    claude: 'ANT',
    anthropic: 'ANT',
    'eli lilly': 'LLY',
    microstrategy: 'MSTR',
    jpmorgan: 'JPM',
  }))
    // prettier-ignore
    assert.equal(got(q)[0], first, q);
  assert.deepEqual(got('sp').slice(0, 3), ['SP500', 'SPCX', 'SPY']);
  assert.equal(new Set(got('s')).size, got('s').length);
  assert.ok(!got('hyper').includes('BTC'));
});
test('a category finds all its assets, and a word that is no asset finds nothing', () => {
  assert.deepEqual(got('chips'), ['NVDA', 'AMD', 'MU']);
  assert.deepEqual(got('memes'), ['DOGE', 'PEPE', 'BOME']);
  assert.deepEqual(findCats('meme coins', list).map((c) => [c.cat, c.n]), [['Memes', 3]]); // prettier-ignore
  assert.deepEqual(findCats('ipo', list).map((c) => c.cat), ['Recent IPOs']); // prettier-ignore
  assert.deepEqual(got('zzzzqq'), []);
  assert.deepEqual(got(''), []);
});
test('a typing mistake is forgiven only when nothing else answers', () => {
  assert.equal(got('nvdia')[0], 'NVDA');
  assert.equal(got('bitcion')[0], 'BTC');
  assert.equal(fitsAsset('sui', { base: 'SOL' }), 0);
});
test('every category of the server has its words, and the stocks are where people look for them', () => {
  for (const c of Object.values(GROUPS).flat()) assert.ok(CATS[c], c);
  for (const [b, tag] of Object.entries({ NVDA: 'Chips', DRAM: 'ETF', SPY: 'ETF', SP500: 'Index', TSLA: 'Consumer', JPM: 'Finance', LLY: 'Health', CRWV: 'AI infra', MSTR: 'Crypto stock', OPENAI: 'Pre-IPO', ANT: 'New IPO', RKLB: 'Industry' })) assert.equal(catTag(classify(b).cat), tag, b); // prettier-ignore
});
