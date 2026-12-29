// A Prism that many people share, behind a proxy: who is the owner, how much each visitor may ask, how many pages they may open.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

let S, F; // behind a proxy that adds the visitor's address; behind Cloudflare's tunnel
before(async () => {
  [S, F] = await Promise.all([
    serve({ TRUST_PROXY: '1', ADMIN_TOKEN: 'a long word' }),
    serve({ TRUST_PROXY: 'cloudflare', ADMIN_TOKEN: 'a long word' }),
  ]);
});
after(() => Promise.all([S.stop(), F.stop()]));
const links = (s, headers) => s.ask('/api/links', { method: 'POST', body: '{}', headers });

test('behind a proxy, being on this machine does not make an owner', async () => {
  assert.equal((await links(S, { origin: S.home })).code, 403);
  assert.equal((await S.ask('/api/clicks')).code, 403);
  assert.equal((await S.ask('/api/clicks?token=wrong')).code, 403);
  assert.equal((await S.ask('/api/clicks?token=a%20long%20word')).code, 200);
  const r = await S.ask('/api/stream', { open: true });
  r.close();
  assert.equal(JSON.parse(/^data: (.*)$/m.exec(r.text)[1]).tg.here, undefined);
});
test('behind the tunnel, the owner is who comes without it', async () => {
  assert.equal((await links(F, { origin: F.home })).code, 200);
  assert.equal((await links(F, { origin: F.home, 'cf-connecting-ip': '1.2.3.4' })).code, 403);
  assert.equal((await F.ask('/api/clicks', { headers: { 'cf-ray': 'x' } })).code, 403);
});
test('each visitor has a purse, known by the address the proxy saw', async () => {
  const from = (ip, i) =>
      S.ask('/api/health', { headers: { 'x-forwarded-for': `${i % 250}.${i % 7}.9.9, ${ip}` } }).then((r) => r.code),
    l = await Promise.all(Array.from({ length: 380 }, (_, i) => from('5.6.7.8', i)));
  assert.ok(l.filter((c) => c === 200).length >= 300);
  assert.ok(l.includes(429), 'the addresses the visitor writes in front change nothing');
  assert.equal(await from('5.6.7.9', 0), 200, 'the others are not kept waiting');
});
test('an IPv6 visitor is a network, not one address of it', async () => {
  const l = await Promise.all(
    Array.from({ length: 380 }, (_, i) =>
      F.ask('/api/health', { headers: { 'cf-connecting-ip': `2001:db8:1:2::${i.toString(16)}` } }).then((r) => r.code),
    ),
  );
  assert.ok(l.includes(429));
  assert.equal((await F.ask('/api/health', { headers: { 'cf-connecting-ip': '2001:db8:1:3::1' } })).code, 200);
});
test('twenty-four pages for a visitor, and a place again when one closes', async () => {
  const open = (ip) => S.ask('/api/stream', { open: true, headers: { 'x-forwarded-for': ip } }),
    l = await Promise.all(Array.from({ length: 24 }, () => open('9.9.9.9')));
  assert.ok(l.every((r) => r.code === 200));
  assert.equal((await S.ask('/api/stream', { headers: { 'x-forwarded-for': '9.9.9.9' } })).code, 429);
  const other = await open('9.9.9.10');
  assert.equal(other.code, 200);
  other.close();
  l[0].close();
  await new Promise((ok) => setTimeout(ok, 200));
  const again = await open('9.9.9.9');
  assert.equal(again.code, 200);
  for (const r of [...l, again]) r.close();
});
