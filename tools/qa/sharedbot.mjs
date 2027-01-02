// A Prism without a bot uses the bot of another (PRISM_TELEGRAM_HOME). Checked with three Prisms of this checkout started here, a Telegram that only exists on this
// machine, and a Prism that answers whatever it is told to. Nothing leaves this machine, and no real chat is written to.
//   node tools/qa/sharedbot.mjs [data=3800]      data: a Prism already running, which gives the prices; without one the words in the chat are not checked
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..'),
  data = +(process.argv[2] || 3800),
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  free = () =>
    new Promise((ok) => {
      const s = net.createServer().listen(0, '127.0.0.1', () => {
        const p = s.address().port;
        s.close(() => ok(p));
      });
    });
process.env.FAKE = String(await free()); // a false Telegram of its own: another check may hold the usual port
const { T, TOKEN, FAKE, say, press, openTelegram } = await import('./faketelegram.mjs');
await openTelegram();

// ---------- a Prism that says what it is told to ----------
const H = { next: null, asked: [] }; // next: the answer to the next question: an object, a text, or 'cut'
const told = http.createServer(async (q, s) => {
  const l = [];
  for await (const c of q) l.push(c);
  H.asked.push({
    url: q.url,
    via: q.headers['x-prism-via'],
    origin: q.headers.origin,
    body: JSON.parse(Buffer.concat(l).toString() || '{}'),
  });
  const a = H.next;
  if (a === 'cut') return q.socket.destroy();
  s.writeHead(200, { 'content-type': typeof a === 'string' ? 'text/html' : 'application/json' });
  s.end(typeof a === 'string' ? a : JSON.stringify(a));
});
await new Promise((r) => told.listen(0, '127.0.0.1', r));

// ---------- the three Prisms ----------
const folders = [],
  running = [];
async function prism(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-shared-')),
    port = await free(),
    said = [];
  folders.push(dir);
  const p = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: port,
      HOST: '127.0.0.1',
      PRISM_DATA: dir,
      PRISM_FROM: `http://127.0.0.1:${data}`,
      PRISM_OFFLINE: '',
      PRISM_CHAT: '',
      ADMIN_TOKEN: '',
      TRUST_PROXY: '',
      PRISM_TELEGRAM_TOKEN: '',
      PRISM_TELEGRAM_HOME: '',
      PRISM_TELEGRAM_API: `http://127.0.0.1:${FAKE}`,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.push(p);
  p.stderr.on('data', (d) => said.push(String(d)));
  await new Promise((ok, no) => {
    p.stdout.on('data', (d) => /http:\/\/localhost/.test(d) && ok());
    p.on('exit', (c) => no(new Error(`a Prism stopped (${c})\n${said.join('')}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  /** a question of a page of that Prism: open on its machine, or elsewhere (visitor) */
  const ask = async (body, { visitor = false, headers = {} } = {}) => {
    const r = await fetch(`${base}/api/telegram`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: base,
          ...(visitor ? { 'x-forwarded-for': '203.0.113.7' } : {}),
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      text = await r.text();
    if (text.includes(TOKEN.split(':')[1])) throw new Error('the token came back');
    try {
      return { status: r.status, ...JSON.parse(text) };
    } catch {
      return { status: r.status, text };
    }
  };
  /** what the live stream says of the bot when a page opens */
  const hello = () =>
    new Promise((done) => {
      const q = http.get(`${base}/api/stream`, { headers: { host: `127.0.0.1:${port}` } }, (r) => {
        let t = '';
        r.on('data', (c) => {
          t += c;
          const m = /^event: hello\ndata: (.*)\n\n/m.exec(t);
          if (m) {
            q.destroy();
            done(JSON.parse(m[1]).tg);
          }
        });
      });
      q.on('error', () => done(null));
      setTimeout(() => (q.destroy(), done(null)), 4000);
    });
  return { port, base, dir, ask, hello };
}
/** they write what they hold as they stop: their folders go once they are gone */
const stop = async () => {
  await Promise.all(running.map((p) => new Promise((r) => (p.exitCode != null ? r() : (p.once('exit', r), p.kill())))));
  told.close();
  for (const d of folders) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};

let bad = 0,
  n = 0;
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''),
  until = async (f, ms = 8000) => {
    const t = Date.now();
    for (;;) {
      const v = await f();
      if (v || Date.now() - t > ms) return v;
      await wait(60);
    }
  },
  textOf = (x) => x?.body.caption || x?.body.text || '';
const part = async (name, f) => {
  const lines = [],
    ok = (what, yes, more = '') => {
      n++;
      if (!yes) bad++;
      lines.push(
        `${yes ? '  ok ' : ' BAD '} ${what}${yes || more === '' ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more).slice(0, 400)}`}`,
      );
      return yes;
    };
  try {
    await f(ok, (t) => lines.push(`       ${t}`));
  } catch (e) {
    ok(`${name} stopped`, false, e.stack);
  }
  console.log([name, ...lines].join('\n'));
};

try {
  const [home, lost] = await Promise.all([
    prism({ PRISM_TELEGRAM_TOKEN: TOKEN, TRUST_PROXY: 'cloudflare' }), // the one that runs the bot, as on a server
    prism({ PRISM_TELEGRAM_HOME: `http://127.0.0.1:${told.address().port}/` }), // one whose bot's Prism says anything
  ]);
  const mine = await prism({ PRISM_TELEGRAM_HOME: home.base }); // one at home, without a bot
  await until(async () => (await home.ask({ act: 'state' })).bot === 'prism_test_bot', 20_000);

  let last = 7000 + Math.floor(Math.random() * 1e6) * 1000;
  const person = () => {
    const P = { d: hex(), chat: ++last };
    P.log = (from = 0) => T.log.slice(from).filter((x) => String(x.body.chat_id) === String(P.chat));
    P.sent = (from = 0) => P.log(from).filter((x) => x.method.startsWith('send'));
    P.write = async (text) => {
      const at = T.log.length;
      say(P.chat, text);
      return until(() => P.sent(at)[0]);
    };
    return P;
  };

  await part('before anybody presses Connect', async (ok) => {
    const s = await mine.ask({ act: 'state' });
    ok('it says the bot is not its own', s.shared === true && s.linked === false && s.bot === null, s);
    ok('and that its owner asks', s.here === true, s);
    ok(
      'to a visitor it says the same, without the owner',
      (await mine.ask({ act: 'state' }, { visitor: true })).here === undefined,
    );
    const h = await mine.hello();
    ok('the stream opens with the same words', h?.shared === true && h.here === true, h);
    ok(
      'the Prism that runs the bot does not say so of itself',
      (await home.ask({ act: 'state' })).shared === undefined,
    );
    const at = H.asked.length;
    await lost.ask({ act: 'state' });
    await lost.hello();
    ok('nothing was asked elsewhere', H.asked.length === at, H.asked.slice(at));
    ok('a wrong secret is refused here', !!(await lost.ask({ act: 'state', d: 'abc' })).error && H.asked.length === at);
    const t = await lost.ask({ act: 'token', token: 'hello' });
    ok('a token is never passed on', /not a bot token/.test(t.error || '') && H.asked.length === at, t);
    ok(
      'nor taken from a visitor',
      (await lost.ask({ act: 'token', token: TOKEN }, { visitor: true })).error ===
        'Only on the machine Prism runs on.',
    );
  });

  await part('a person connects', async (ok, note) => {
    const P = person(),
      l = await mine.ask({ act: 'link', d: P.d });
    ok(
      'a link to the bot of the other Prism',
      /^https:\/\/t\.me\/prism_test_bot\?start=[0-9a-f]{16}$/.test(l.url || ''),
      l,
    );
    const code = l.url?.split('start=')[1];
    ok('not linked yet', (await mine.ask({ act: 'state', d: P.d })).linked === false);
    const m = await P.write(`/start ${code}`);
    ok('Start asks before it connects', /^<b>Connect this chat to Prism\?/.test(textOf(m)), textOf(m));
    const at = T.log.length;
    press(P.chat, `j:${code}`, [], { id: `q${++T.msg}-${P.chat}` });
    const y = await until(() => P.log(at).find((x) => x.method === 'editMessageText'));
    ok('Yes connects', /Connected/.test(textOf(y)), textOf(y));
    const s = await mine.ask({ act: 'state', d: P.d });
    ok(
      'linked, with the name of the person and of the bot',
      s.linked && s.who === 'Test' && s.on && s.bot === 'prism_test_bot',
      s,
    );
    ok('still not its own', s.shared === true && s.people === undefined, s);
    ok('the other Prism knows this browser', (await home.ask({ act: 'state', d: P.d })).linked === true);
    const kept = path.join(mine.dir, 'telegram.json');
    ok(
      'nothing of it is kept here',
      !fs.existsSync(kept) || !Object.keys(JSON.parse(fs.readFileSync(kept, 'utf8')).chats || {}).length,
    );
    const a = {
      id: `qa-${hex().slice(0, 8)}`,
      k: 'hyperliquid:BTC',
      metric: 'price',
      op: 'above',
      value: 9_000_000,
      active: true,
      createdAt: Date.now(),
    };
    const r = await mine.ask({ act: 'sync', d: P.d, v: -1, ops: [{ set: a }], unit: 'h', now: Date.now() });
    ok(
      'an alert set in the page is kept by the other Prism',
      r.list?.some((x) => x.id === a.id),
      r,
    );
    ok(
      'where it is watched',
      (await home.ask({ act: 'sync', d: P.d, v: -1, ops: [], unit: 'h', now: Date.now() })).list?.some(
        (x) => x.id === a.id,
      ),
    );
    const t0 = T.log.length,
      t = await mine.ask({ act: 'test', d: P.d });
    ok(
      'a test message arrives',
      t.ok === true && !!(await until(() => P.sent(t0).find((x) => /Test/.test(textOf(x))))),
      t,
    ); // among the others: a chat gets a message a second
    const price = await until(async () => {
      const x = await P.write('BTC');
      return /<b>BTC<\/b>/.test(textOf(x)) ? x : (await wait(1500), null);
    }, 25_000);
    if (!price) note(`no prices: the Prism at :${data} does not give any, the words in the chat were not checked`);
    else {
      ok('the chat gives a price', true);
      const set = await P.write('BTC 9999999');
      ok('an alert set in the chat', /Alert set/.test(textOf(set)), textOf(set));
      const s2 = await mine.ask({ act: 'sync', d: P.d, v: r.v, ops: [], unit: 'h', now: Date.now() });
      ok('shows in the page', s2.list?.length === 2, s2.list?.length);
    }
    ok('switched off', (await mine.ask({ act: 'switch', d: P.d, on: false })).on === false);
    ok('and on', (await mine.ask({ act: 'switch', d: P.d, on: true })).on === true);
    ok(
      'leave from the page',
      (await mine.ask({ act: 'leave', d: P.d })).linked === false &&
        (await home.ask({ act: 'state', d: P.d })).linked === false,
    );
  });

  await part('what the other Prism answers is not believed whole', async (ok) => {
    const d = hex(),
      good = { id: 'qa-good-1', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1, active: true },
      far = (next, body = { act: 'state', d }, o) => ((H.next = next), lost.ask(body, o));
    ok('a page of words', (await far('<html>hello</html>')).status === 502);
    ok('an empty answer', (await far({})).status === 502);
    ok('neither yes nor no', (await far({ linked: 'yes' })).status === 502);
    ok('no answer at all', (await far('cut')).status === 502);
    const bad1 = await far({ error: 'Not a browser of Prism.' }, { act: 'sync', d, ops: [] });
    ok('a refusal is not a chat that left', bad1.status === 502 && bad1.linked === undefined, bad1);
    const link = (url) => far({ url, until: Date.now() + 600_000 }, { act: 'link', d });
    ok('a link that is a script', (await link('javascript:alert(1)')).status === 502);
    ok('a link to another site', (await link('https://evil.example/?start=abc')).status === 502);
    ok('a link with more in it', (await link('https://t.me/good_bot?start=abc"><b>')).status === 502);
    const l = await link('https://t.me/good_bot?start=abc123');
    ok(
      'a link to a bot passes, and names it',
      l.status === 200 && l.url === 'https://t.me/good_bot?start=abc123' && l.bot === 'good_bot',
      l,
    );
    ok(
      'too many tries is said as it is',
      (await far({ error: 'Too many tries. Wait a little.' }, { act: 'link', d })).error ===
        'Too many tries. Wait a little.',
    );
    const s = await far(
      {
        bot: 'good_bot',
        here: true,
        people: 12,
        linked: true,
        on: 1,
        who: '<b>x</b>'.repeat(30),
        v: 3,
        trouble: 't'.repeat(500),
        list: [good],
        secret: 'zzz',
      },
      { act: 'sync', d, ops: [], v: -1 },
      { visitor: true },
    );
    ok('a name is cut', s.who?.length === 40 && s.trouble?.length === 120, s);
    ok(
      'what is for the owner of that Prism stays there',
      s.here === undefined && s.people === undefined && s.secret === undefined,
      s,
    );
    ok('its list comes through', s.list?.length === 1 && s.list[0].id === good.id, s.list);
    // the page drops what a list no longer holds: a list is taken whole, or the answer is no answer
    const sync = (more, ops = []) =>
      far({ linked: true, on: true, who: 'x', v: 3, ...more }, { act: 'sync', d, ops, v: 2 });
    ok(
      'a list with an alert that is not one is refused whole',
      (await sync({ list: [good, { id: 'x' }] })).status === 502,
    );
    ok('so is a list that is not a list', (await sync({ list: 'junk' })).status === 502);
    ok(
      'and one longer than a chat can hold',
      (await sync({ list: Array.from({ length: 101 }, (_, i) => ({ ...good, id: `qa-good-${i}` })) })).status === 502,
    );
    ok('a list that changed and is not given', (await sync({})).status === 502);
    ok(
      'more refused than was sent',
      (await sync({ list: [good], refused: ['a', 'b'] }, [{ set: good }])).status === 502,
    );
    ok('connected, without saying which list', (await sync({ v: 'three', list: [good] })).status === 502);
    const kept = await far({ linked: true, on: false, who: 'x', v: 3, error: 'Not now.' }, { act: 'leave', d });
    ok(
      'a disconnect it refuses is passed on as refused',
      kept.status === 200 && kept.linked === true && kept.error === 'Not now.',
      kept,
    );
    const at = H.asked.length;
    await far({ linked: false }, { act: 'sync', d, ops: [], v: 1, unit: 'h', now: 5, token: 'zzz', extra: 1 });
    const q = H.asked[at];
    ok(
      'it asks in its own name, and says so',
      q?.via === '1' && q.origin === undefined && q.url === '/api/telegram',
      q,
    );
    ok(
      'with nothing more than the question',
      JSON.stringify(Object.keys(q?.body || {}).sort()) === '["act","d","now","ops","unit","v"]',
      q?.body,
    );
    const loop = await lost.ask({ act: 'state', d }, { headers: { 'x-prism-via': '1' } });
    ok('a question passed on once is not passed on again', loop.status === 502 && H.asked.length === at + 1, loop);
    ok('a chat that left is told', (await far({ linked: false })).linked === false);
  });
} catch (e) {
  bad++;
  console.log(` BAD  the check stopped\n${e.stack}`);
}
await stop();
console.log(bad ? `\n${bad} of ${n} wrong` : `\nall ${n} clear`);
process.exit(bad ? 1 : 0);
