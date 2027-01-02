// A market can have a price before its open interest was ever read: Aster gives its list first, then the open interest of each market, one at a time.
// An alert on such a market once stopped the server every second, and again at each start: the row of a market must never need what it may not have yet.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upsertX, find, row } from '../server/store.mjs';

test('a market with a price and no open interest yet has a row', () => {
  upsertX('aster', 'QAUSDT', { base: 'QA', mult: 1 }, { mid: 1.5, mark: 1.5, ts: Date.now() });
  const m = find('aster:QAUSDT');
  assert.equal(m.oiHist, undefined); // as the reader leaves it
  const r = row(m);
  assert.equal(r.k, 'aster:QAUSDT');
  assert.equal(r.mid, 1.5);
  assert.equal(r.oi, null);
});
