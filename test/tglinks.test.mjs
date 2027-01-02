// A Prism that runs a bot, asked for links by many: the limit counts a network, not each address of it, and the token of the environment is not written down.
// Telegram is a few lines here: it names the bot and has nothing to say.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { serve } from './serve.mjs';

const TOKEN = `123456:${'A'.repeat(35)}`;
let T, S;
const hex = (i) => i.toString(16).padStart(32, '0');
before(async () => {
  T = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const say = (r) =>
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result: r }));
      if (req.url.endsWith('/getMe')) return say({ id: 1, username: 'qa_bot', first_name: 'QA' });
      if (req.url.endsWith('/getUpdates')) return setTimeout(say, 300, []);
      say(true);
    });
  });
  await new Promise((ok) => T.listen(0, '127.0.0.1', ok));
  S = await serve({
    TRUST_PROXY: '1',
    PRISM_TELEGRAM_TOKEN: TOKEN,
    PRISM_TELEGRAM_API: `http://127.0.0.1:${T.address().port}`,
  });
  for (let i = 0; i < 50 && (await tg({ act: 'state' })).bot !== 'qa_bot'; i++) await wait(100);
});
after(async () => {
  await S.stop();
  T.closeAllConnections();
  await new Promise((ok) => T.close(ok));
});
const tg = async (body, from = '203.0.113.9') => {
  const r = await S.ask('/api/telegram', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { origin: S.home, 'content-type': 'application/json', 'x-forwarded-for': from },
  });
  return { code: r.code, ...JSON.parse(r.text) };
};

test('thirty links an hour for a network, whichever of its addresses asks', async () => {
  for (let i = 0; i < 30; i++) {
    const r = await tg({ act: 'link', d: hex(i) }, `2001:db8:1:1::${(i + 1).toString(16)}`);
    assert.match(r.url || '', /^https:\/\/t\.me\/qa_bot\?start=[0-9a-f]{16}$/, `the ${i + 1}th link`);
  }
  assert.match((await tg({ act: 'link', d: hex(99) }, '2001:db8:1:1:ffff::1')).error, /Too many tries/);
  assert.ok((await tg({ act: 'link', d: hex(100) }, '2001:db8:1:2::1')).url, 'another network is not held back');
  assert.ok((await tg({ act: 'link', d: hex(101) }, '198.51.100.4')).url, 'nor another address');
});
test('a browser has one link at a time', async () => {
  const a = await tg({ act: 'link', d: hex(200) }, '198.51.100.5'),
    b = await tg({ act: 'link', d: hex(200) }, '198.51.100.5');
  assert.ok(a.url && b.url && a.url !== b.url);
});
test('the token of the environment is not written in the data folder, and is in no answer', async () => {
  await wait(1500); // what is kept is written a moment after it changes
  const f = path.join(S.data, 'telegram.json');
  if (fs.existsSync(f)) {
    const kept = fs.readFileSync(f, 'utf8');
    assert.ok(!kept.includes(TOKEN.split(':')[1]), 'the token is in telegram.json');
    assert.equal(JSON.parse(kept).bot?.username, 'qa_bot');
  }
  for (const act of ['state', 'link', 'sync', 'test', 'nothing'])
    assert.ok(!JSON.stringify(await tg({ act, d: hex(300) }, '198.51.100.6')).includes(TOKEN.split(':')[1]), act);
});
