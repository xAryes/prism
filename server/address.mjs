// Solana addresses without a library: base58 both ways, and the address a program derives for one of its accounts.
import { createHash } from 'node:crypto';

const ABC = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function toBase58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`),
    s = '';
  for (; n > 0n; n /= 58n) s = ABC[Number(n % 58n)] + s;
  for (const b of bytes) {
    if (b) break;
    s = `1${s}`;
  }
  return s;
}

/** the 32 bytes of an address */
export function fromBase58(s) {
  let n = 0n;
  for (const c of s) {
    const i = ABC.indexOf(c);
    if (i < 0) throw new Error(`not an address: ${s}`);
    n = n * 58n + BigInt(i);
  }
  const hex = n.toString(16).padStart(64, '0');
  if (hex.length > 64) throw new Error(`not an address: ${s}`);
  return Buffer.from(hex, 'hex');
}

const P = 2n ** 255n - 19n,
  D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const mod = (n) => ((n % P) + P) % P;
function pow(n, e) {
  let r = 1n;
  for (; e > 0n; e >>= 1n) {
    if (e & 1n) r = (r * n) % P;
    n = (n * n) % P;
  }
  return r;
}
/** Is it a point of ed25519, so an address somebody could hold the key of? y is one when (y² - 1) / (d·y² + 1) is a square. */
export function onCurve(bytes) {
  const b = Buffer.from(bytes).reverse();
  b[0] &= 127;
  const y = BigInt(`0x${b.toString('hex')}`);
  if (y >= P) return false;
  const y2 = (y * y) % P;
  return pow(mod((y2 - 1n) * (D * y2 + 1n)), (P - 1n) / 2n) !== P - 1n;
}

/** The account a program keeps under these seeds: the first hash, counting down from 255, that is not somebody's address. */
export function programAddress(seeds, program) {
  for (let bump = 255; bump >= 0; bump--) {
    const h = createHash('sha256');
    for (const s of seeds) h.update(s);
    const a = h
      .update(Buffer.from([bump]))
      .update(program)
      .update('ProgramDerivedAddress')
      .digest();
    if (!onCurve(a)) return a;
  }
  throw new Error('no address for these seeds');
}
