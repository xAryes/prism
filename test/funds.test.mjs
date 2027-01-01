import test from 'node:test';
import assert from 'node:assert/strict';
import { FUNDS, firmOf, firmTip } from '../public/funds.js';
import { nameOf } from '../public/mine.js';

test('every firm has whole addresses in small letters, each once, and says where its name comes from', () => {
  assert.equal(new Set(FUNDS).size, FUNDS.length);
  for (const a of FUNDS) {
    assert.match(a, /^0x[0-9a-f]{40}$/);
    assert.match(firmTip(a), /from |gave itself/);
  }
});
test('a known firm goes by its name, any other wallet by the two ends of its address', () => {
  const w = FUNDS.find((a) => firmOf(a) === 'Wintermute');
  assert.equal(nameOf(w.toUpperCase().replace('0X', '0x')), 'Wintermute');
  assert.equal(nameOf('0x1111111111111111111111111111111111111111'), '0x1111…1111');
  assert.equal(firmTip('0x1111111111111111111111111111111111111111'), '');
});
