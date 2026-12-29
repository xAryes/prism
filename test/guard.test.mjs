// The small rules behind the doors: addresses, purses, what a chat accepts, what a question costs.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { netOf, tooMuch } = await import('../server/guard.mjs'),
  { outbound } = await import('../server/referrals.mjs'),
  { hoursFor } = await import('../server/sessions.mjs'),
  chat = await import('../server/chat.mjs');

test('one visitor: an address, or the network of an IPv6 one', () => {
  assert.equal(netOf('1.2.3.4'), '1.2.3.4');
  assert.equal(netOf('::ffff:1.2.3.4'), '::ffff:1.2.3.4');
  assert.equal(netOf('2001:db8:1:2:3:4:5:6'), netOf('2001:0db8:0001:0002::9'));
  assert.notEqual(netOf('2001:db8:1:2::1'), netOf('2001:db8:1:3::1'));
  assert.equal(netOf('2001:db8::1'), '2001:db8:0:0');
});
test('a purse fills again as time goes', () => {
  const who = { headers: { host: 'prism.example' }, socket: { remoteAddress: '7.7.7.7' } },
    t = 1e12;
  let n = 0;
  while (!tooMuch(who, 'out', 1, t) && n < 1000) n++;
  assert.equal(n, 90);
  assert.equal(tooMuch(who, 'out', 1, t + 500), true);
  assert.equal(tooMuch(who, 'out', 1, t + 2000), false);
  assert.equal(tooMuch(who, 'ask', 1, t), false, 'the other purse is another purse');
  n = 0;
  while (!tooMuch(who, 'out', 1, t + 3600_000) && n < 1000) n++;
  assert.equal(n, 90, 'and never holds more than it can');
});
test('a link to a DEX stays on its markets', () => {
  assert.equal(outbound('hyperliquid', { sym: 'xyz:NVDA' }).url, 'https://app.hyperliquid.xyz/trade/xyz:NVDA');
  assert.equal(outbound('hyperliquid', { sym: '../join/X' }).url, 'https://app.hyperliquid.xyz/trade/join/X');
  assert.equal(outbound('constructor'), null);
});
test('the hours of a market: whole, joined, and never more than asked', () => {
  const now = Math.floor(Date.now() / 1000),
    r = hoursFor('FX', now - 60 * 86400, now);
  assert.equal(r.kind, 'fx');
  assert.ok(r.spans[0][0] <= now - 60 * 86400 && r.spans.at(-1)[1] >= now);
  for (let i = 1; i < r.spans.length; i++) {
    assert.equal(r.spans[i][0], r.spans[i - 1][1], 'no gap');
    assert.notEqual(r.spans[i][3], r.spans[i - 1][3], 'two that follow are not the same');
  }
  assert.equal(hoursFor('FX', now, now - 5), null);
  assert.equal(hoursFor('constructor', 0, now), null);
  assert.ok(hoursFor('FX', 0, 1e20).spans.at(-1)[1] < now + 32 * 86400);
});
test('the chat: what it takes, what it refuses, and no address kept', async () => {
  const seen = [];
  chat.startChat((name, m) => seen.push([name, m]));
  const a = await chat.post('1.1.1.1', { name: 'ann', text: 'SOL looks heavy' });
  assert.equal(a.ok, true);
  assert.match((await chat.post('1.1.1.1', { name: 'ann', text: 'again' })).error, /Slow mode/);
  assert.match((await chat.post('1.1.1.2', { name: 'bob', text: 'see evil.example.com' })).error, /Links/);
  assert.match((await chat.post('1.1.1.3', { name: 'admin', text: 'hi' })).error, /another name/);
  assert.deepEqual(Object.keys(a.msg).sort(), ['id', 'name', 't', 'text']);
  for (const ip of ['1.1.1.1', '2.2.2.1', '2.2.2.1', '2.2.2.2']) chat.report(ip, a.msg.id);
  assert.equal(chat.chatHistory().length, 1, 'its writer and the same reader twice do not count');
  assert.equal(chat.report('2.2.2.3', a.msg.id).hidden, true);
  assert.equal(chat.chatHistory().length, 0);
  assert.deepEqual(
    seen.map((x) => x[0]),
    ['chat', 'chatDel'],
  );
  await new Promise((ok) => setTimeout(ok, 700));
  const fs = await import('node:fs'),
    f = `${process.env.PRISM_DATA}/chat.json`;
  assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /1\.1\.1|2\.2\.2/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
});
