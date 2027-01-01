// What people type: a level for an alert, a line in the search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel, met, sayAlert, told } from '../public/alertwords.js';
import { parseCommand } from '../public/command.js';

test('a level in every way people write it', () => {
  const is = (text, value, base) =>
    assert.ok(Math.abs(parseLevel(text, base) - value) < 1e-9, `${text} → ${parseLevel(text, base)}`);
  is('59.4', 59.4);
  is('59,4', 59.4);
  is('1,515.3', 1515.3);
  is('1,515', 1515);
  is('$5M', 5e6);
  is('250k', 250_000);
  is('+2%', 102, 100);
  is('−3%', 97, 100);
  for (const x of ['', 'abc', '5x', '+2%']) assert.ok(Number.isNaN(parseLevel(x)), x);
});
test('an alert rings on its level, not before', () => {
  assert.ok(met({ metric: 'price', op: 'above', value: 100 }, 100));
  assert.ok(!met({ metric: 'price', op: 'above', value: 100 }, 99.99));
  assert.ok(met({ metric: 'price', op: 'below', value: 100 }, 99));
  assert.ok(met({ metric: 'move', value: 0.03 }, -0.031));
});
test('an alert says what it is and what happened', () => {
  assert.equal(sayAlert({ metric: 'price', op: 'above', value: 65 }, 'SOL'), 'SOL above 65.000');
  assert.equal(sayAlert({ metric: 'move', win: 'ch1h', value: 0.03 }, 'NVDA'), 'NVDA moves 3% in 1 hour');
  assert.equal(sayAlert({ metric: 'liq', scope: 'any', value: 5e5 }, ''), 'Any liquidation over $500K');
  assert.equal(
    told({ metric: 'liq' }, null, { t: { side: 'sell', venue: 'hyperliquid', usd: 1_200_000, p: 59.4 } }),
    'Long liquidated on Hyperliquid · $1.20M at 59.400',
  );
});
test('a line typed in the search', () => {
  const names = { sol: 'SOL', btc: 'BTC', eth: 'ETH' },
    prices = { SOL: 100, BTC: 60_000, ETH: 1500 },
    say = (t) =>
      parseCommand(t, {
        find: (w) => names[w.toLowerCase()] || null,
        price: (c) => prices[c],
        level: parseLevel,
        tfs: ['5m', '1h', '4h', '1d'],
      });
  assert.deepEqual(say('sol 4h'), { kind: 'chart', coin: 'SOL', tf: '4h' });
  assert.deepEqual(say('btc 50k'), { kind: 'alert', coin: 'BTC', value: 50_000 });
  assert.deepEqual(say('sol +5%'), { kind: 'alert', coin: 'SOL', value: 105 });
  assert.deepEqual(say('eth > 2,000'), { kind: 'alert', coin: 'ETH', value: 2000 });
  assert.deepEqual(say('long sol 10k'), { kind: 'cost', coin: 'SOL', long: true, usd: 10_000 });
  assert.deepEqual(say('short btc'), { kind: 'cost', coin: 'BTC', long: false, usd: null });
  assert.deepEqual(say('sol funding'), { kind: 'funding', coin: 'SOL' });
  assert.deepEqual(say('funding eth'), { kind: 'funding', coin: 'ETH' });
  assert.equal(say('sol'), null);
  assert.equal(say('sol 1'), null); // a hundred times under its price: not an alert somebody means
});
