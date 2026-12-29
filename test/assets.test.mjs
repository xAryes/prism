// Which asset is this contract about? The same thing has many names, and two things can share one.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, identify } from '../server/exchanges/assets.mjs';
import { lead, sum } from '../public/coins.js';

test('a ticker is cleaned', () => {
  assert.deepEqual(clean('1000PEPE', 'c'), { t: 'PEPE', mult: 1000 });
  assert.deepEqual(clean('kBONK', 'c'), { t: 'BONK', mult: 1000 });
  assert.deepEqual(clean('XBT', 'c'), { t: 'BTC', mult: 1 });
  assert.deepEqual(clean('NVDASTOCK', 's'), { t: 'NVDA', mult: 1 });
  assert.deepEqual(clean('KAITO', 'c'), { t: 'KAITO', mult: 1 }); // its K is not a thousand
  assert.equal(clean('USDC', 'c'), null);
});
test('the price settles what the ticker does not', () => {
  const all = identify(
    new Map([
      ['hyperliquid', [{ t: 'DASH', cls: 'c', px: 40, vol: 9e6, oi: 5e6 }]],
      [
        'aster',
        [
          { t: 'DASH', px: 40.2, vol: 2e6, oi: 1e6 },
          { t: 'DASH', cls: 's', px: 210, vol: 1e6, oi: 1e6 },
        ],
      ],
    ]),
  );
  assert.deepEqual([...all.keys()].sort(), ['DASH', 'DASH.US']);
  assert.deepEqual(
    all
      .get('DASH')
      .rows.map((r) => r.venue)
      .sort(),
    ['aster', 'hyperliquid'],
  );
  assert.equal(all.get('DASH.US').rows.length, 1);
});
test('a contract on a thousand coins is brought back to one', () => {
  const pepe = identify(
    new Map([
      ['aster', [{ t: '1000PEPE', cls: 'c', px: 0.012, vol: 1e6 }]],
      ['hyperliquid', [{ t: 'kPEPE', cls: 'c', px: 0.01201, vol: 5e6 }]],
    ]),
  ).get('PEPE');
  assert.equal(pepe.rows.length, 2);
  assert.ok(Math.abs(pepe.px - 0.000012005) < 1e-9);
});
test('the DEX whose price stands for an asset', () => {
  const at = (venue, oi, more) => ({ venue, k: venue, mid: 100, oi, vol24: 0, ...more });
  assert.equal(lead([at('aster', 5e6), at('hyperliquid', 9e6)]).venue, 'hyperliquid');
  assert.equal(lead([at('aster', 5e8), at('hyperliquid', 1e6)]).venue, 'aster'); // too small there to say the price
  assert.equal(lead([at('jupiter', 9e6), at('phoenix', 1e6, { spread: 0.0001 })]).venue, 'phoenix'); // a book before a pool
  assert.equal(lead([at('hyperliquid', 9e6, { mid: null })]), null);
});
test('the sum of an asset is the sum of its markets', () => {
  const s = sum([
    { venue: 'hyperliquid', mid: 100, oi: 6e6, vol24: 1e6, rate1h: 0.0001 },
    { venue: 'aster', mid: 101, oi: 2e6, vol24: 3e6, rate1h: -0.0001 },
  ]);
  assert.equal(s.oi, 8e6);
  assert.equal(s.vol24 ?? s.vol, 4e6);
});
