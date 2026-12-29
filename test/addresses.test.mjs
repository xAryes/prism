// Solana addresses. The expected ones were made by @solana/web3.js, which Prism no longer needs.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toBase58, fromBase58, onCurve, programAddress } from '../server/address.mjs';

test('base58 both ways', () => {
  for (const a of [
    'So11111111111111111111111111111111111111112',
    'Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo',
    '11111111111111111111111111111111',
  ])
    assert.equal(toBase58(fromBase58(a)), a);
  assert.throws(() => fromBase58('0OIl'), /not an address/);
});
test('the account a program derives', () => {
  const PROGRAM = fromBase58('Gmso1uvJnLbawvw7yezdfCDcPydwW2s2iqG3w6MDucLo'),
    STORE = fromBase58('CTDLvGGXnoxvqLyTpGzdGLg9pD6JexKxKXSV8tqqo8bN'),
    of = (m) => toBase58(programAddress(['market', STORE, fromBase58(m)], PROGRAM));
  assert.equal(of('So11111111111111111111111111111111111111112'), 'DsmBWKA7kKPUbbD9dTrihHmtV8Mh8G1gFEu2KchvVHFK');
  assert.equal(of('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), 'AzFPSM3f9MKuHNNKQqSEPjhP9VGZk3g2QomQRfoBMEvs');
  assert.equal(onCurve(PROGRAM), true);
});
