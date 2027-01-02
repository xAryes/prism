// The alerts in Telegram, checked against a Telegram that only exists here: nothing leaves this machine and no real chat is written to.
//   TRUST_PROXY=cloudflare PRISM_TELEGRAM_API=http://127.0.0.1:3899 PRISM_DATA=/tmp/prism-telegram PORT=3820 node server/index.mjs     a Prism of its own, with a data folder of its own
//   node tools/qa/telegram.mjs [port=3820] [only=words,…]                        the checks; "serve" keeps the false Telegram open instead
import http from 'node:http';
import { T, TOKEN, FAKE, say, press, tell, openTelegram } from './faketelegram.mjs';
const port = +(process.argv[2] || 3820),
  only = (process.argv[3] || '').split(',').filter(Boolean),
  BASE = `http://127.0.0.1:${port}`;
await openTelegram();
if (process.argv[2] === 'serve') console.log(`a false Telegram on :${FAKE}, token ${TOKEN}`);
else await run();

// ---------- the checks ----------
async function run() {
  let bad = 0,
    n = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
    hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const ask = async (body, headers = {}) => {
    const r = await fetch(`${BASE}/api/telegram`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: BASE, ...headers },
        body: JSON.stringify(body),
      }),
      text = await r.text();
    if (text.includes(TOKEN.split(':')[1])) {
      bad++;
      console.log(' BAD  the token came back');
    }
    try {
      return { status: r.status, ...JSON.parse(text) };
    } catch {
      return { status: r.status, text };
    }
  };
  const until = async (f, ms = 8000) => {
      const t = Date.now();
      for (;;) {
        const v = await f();
        if (v || Date.now() - t > ms) return v;
        await wait(60);
      }
    },
    textOf = (x) => x?.body.caption || x?.body.text || '';
  /** one check's lines, printed together: the parts run at the same time */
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
  /** a browser and a chat of their own, linked */
  let last = 5000 + Math.floor(Math.random() * 1e6) * 1000; // other chats than the last time
  async function person(link = true) {
    const P = { d: hex(), chat: ++last };
    P.log = (from = 0) => T.log.slice(from).filter((x) => String(x.body.chat_id) === String(P.chat));
    P.sent = (from = 0) => P.log(from).filter((x) => x.method.startsWith('send'));
    P.write = async (text) => {
      const at = T.log.length;
      say(P.chat, text);
      return until(() => P.sent(at)[0]);
    };
    P.press = async (data, keys) => {
      const at = T.log.length;
      press(P.chat, data, keys, { id: `q${++T.msg}-${P.chat}` });
      const a = await until(() =>
        T.log
          .slice(at)
          .find((x) => x.method === 'answerCallbackQuery' && x.body.callback_query_id.endsWith(`-${P.chat}`)),
      );
      await until(() => P.log(at).some((x) => x.method.startsWith('edit')), data.startsWith('p:') ? 0 : 900);
      return {
        said: a?.body.text || '',
        keys: P.log(at).find((x) => x.method.startsWith('edit'))?.body.reply_markup?.inline_keyboard,
      };
    };
    P.connect = async (d = P.d) => {
      const l = await ask({ act: 'link', d });
      return P.agree(l.url?.split('start=')[1]);
    };
    /** Start, then Yes */
    P.agree = async (code, yes = true) => {
      await P.write(`/start ${code}`);
      const at = T.log.length;
      press(P.chat, `${yes ? 'j' : 'n'}:${code}`, [], { id: `q${++T.msg}-${P.chat}` });
      const r = await until(() => P.log(at).find((x) => x.method === 'editMessageText'));
      if (/Connected/.test(textOf(r))) await until(() => P.sent(at)[0]); // then it says what can be sent
      return r;
    };
    P.sync = (ops = [], more = {}) => ask({ act: 'sync', d: P.d, v: -1, ops, unit: 'h', now: Date.now(), ...more });
    if (link) await P.connect();
    return P;
  }
  const first = { door, link },
    rest = { words, buttons, group, share, ring, trouble },
    yes = (k) => !only.length || only.includes(k);
  if (!(await ask({ act: 'state' })).bot && !yes('door')) await ask({ act: 'token', token: TOKEN });
  await until(async () => !(await ask({ act: 'state' })).trouble, 25_000); // it left the last false Telegram without an answer
  for (const [k, f] of Object.entries(first)) if (yes(k)) await part(k, f);
  if (bad) {
    console.log('\nstopped: the rest needs these');
    process.exit(1);
  }
  await Promise.all(
    Object.entries(rest)
      .filter(([k]) => yes(k) && k !== 'trouble')
      .map(([k, f]) => part(k, f)),
  );
  if (yes('trouble')) await part('trouble', trouble);
  console.log(bad ? `\n${bad} of ${n} wrong` : `\nall ${n} clear`);
  process.exit(bad ? 1 : 0);

  async function door(ok) {
    const s = await ask({ act: 'state' });
    ok('asked on this machine, it says so', s.here === true, s);
    ok(
      'and counts the chats, for its owner only',
      s.people >= 0 && (await ask({ act: 'state' }, { 'cf-connecting-ip': '1.2.3.4' })).people === undefined,
    );
    for (const [what, h] of [
      ['through a tunnel', { 'cf-connecting-ip': '1.2.3.4' }],
      ['through a proxy', { 'x-forwarded-for': '1.2.3.4' }],
    ]) {
      const r = await ask({ act: 'token', token: TOKEN }, h);
      ok(`a token given ${what} is refused`, r.error === 'Only on the machine Prism runs on.', r);
    }
    const r = await raw({ host: 'prism.example', origin: 'https://prism.example' });
    ok('a token given with a public name is refused', r.error === 'Only on the machine Prism runs on.', r);
    ok('another site cannot ask', (await ask({ act: 'state' }, { origin: 'https://evil.example' })).status === 403);
    const h0 = await hello({ host: `localhost:${port}` });
    ok('the stream opens with the same words', h0?.here === true && h0.bot === null, h0);
    for (const [what, h] of [
      ['the tunnel', { host: 'x.trycloudflare.com', 'cf-connecting-ip': '1.2.3.4' }],
      ['a tunnel that says localhost', { host: `localhost:${port}`, 'cf-ray': '1' }],
      ['a public name', { host: 'prism.example' }],
    ]) {
      const t = await hello(h);
      ok(`by ${what} it does not say so`, t && !t.here, t);
    }
    ok('a text that is no token', /not a bot token/.test((await ask({ act: 'token', token: 'hello' })).error || ''));
    ok(
      'a token Telegram does not know',
      /does not know/.test(
        (await ask({ act: 'token', token: '987654321:AAWrongWrongWrongWrongWrongWrongWro' })).error || '',
      ),
    );
    const at = T.log.length,
      y = await ask({ act: 'token', token: TOKEN });
    ok('the right token', y.bot === 'prism_test_bot', y);
    await until(() => T.log.slice(at).some((x) => x.method === 'getUserProfilePhotos'));
    await wait(200);
    ok(
      'it is given its commands and its words',
      ['setMyCommands', 'setMyShortDescription', 'setMyDescription'].every((m) => T.log.some((x) => x.method === m)),
      T.log.map((x) => x.method),
    );
    const p = T.log.find((x) => x.method === 'setMyProfilePhoto')?.body;
    ok('and its picture, a JPG', p?.face?.sig?.startsWith('ffd8') && p.photo?.type === 'static', p);
    ok(
      'a page opened later knows the bot',
      (await hello({ host: 'x.trycloudflare.com', 'cf-connecting-ip': '1.2.3.4' }))?.bot === 'prism_test_bot',
    );
    ok('a wrong secret', !!(await ask({ act: 'state', d: 'abc' })).error);
    ok('a browser nobody linked', (await ask({ act: 'sync', d: hex(), ops: [] })).linked === false);
  }
  function raw(h) {
    return new Promise((done) => {
      const q = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/api/telegram',
          method: 'POST',
          headers: { 'content-type': 'application/json', ...h },
        },
        async (r) => {
          const l = [];
          for await (const c of r) l.push(c);
          try {
            done({ status: r.statusCode, ...JSON.parse(Buffer.concat(l)) });
          } catch {
            done({ status: r.statusCode });
          }
        },
      );
      q.end(JSON.stringify({ act: 'token', token: TOKEN }));
    });
  }
  /** the first words of a page's stream */
  function hello(h) {
    return new Promise((done) => {
      const q = http.request({ host: '127.0.0.1', port, path: '/api/stream', headers: h }, (r) => {
        let t = '';
        r.on('data', (c) => {
          t += c;
          const m = /^event: hello\ndata: (.*)\n\n/.exec(t);
          if (m) {
            q.destroy();
            done(JSON.parse(m[1]).tg);
          }
        });
      });
      q.on('error', () => done(null));
      q.end();
    });
  }
  async function link(ok) {
    const P = await person(false),
      l = await ask({ act: 'link', d: P.d });
    ok('a link to press Start on', /^https:\/\/t\.me\/prism_test_bot\?start=[0-9a-f]{16}$/.test(l.url || ''), l);
    const code = l.url.split('start=')[1];
    ok('not linked yet', (await ask({ act: 'state', d: P.d })).linked === false);
    const m = await P.write(`/start ${code}`);
    ok('Start asks before it connects', /^<b>Connect this chat to Prism\?/.test(textOf(m)), textOf(m));
    ok('with a yes and a no', m?.body.reply_markup?.inline_keyboard?.[0]?.length === 2, m?.body.reply_markup);
    ok('and nothing is linked yet', (await ask({ act: 'state', d: P.d })).linked === false);
    const Z = await person(false);
    ok('the same link does not open a second chat', /expired/.test(textOf(await Z.write(`/start ${code}`))));
    press(Z.chat, `j:${code}`, [], { id: `q${++T.msg}-${Z.chat}` });
    await wait(400);
    ok('nor does the yes of another chat', (await ask({ act: 'state', d: P.d })).linked === false);
    const no = await person(false),
      nl = await ask({ act: 'link', d: no.d }),
      n1 = await no.agree(nl.url.split('start=')[1], false);
    ok('No connects nothing', /Not connected/.test(textOf(n1)) && !(await ask({ act: 'state', d: no.d })).linked, n1);
    const at = T.log.length;
    press(P.chat, `j:${code}`, [], { id: `q${++T.msg}-${P.chat}` });
    const y = await until(() => P.log(at).find((x) => x.method === 'editMessageText'));
    ok('Yes connects', /Connected/.test(textOf(y)), textOf(y));
    const s = await ask({ act: 'state', d: P.d });
    ok('linked, with the name of the person', s.linked && s.who === 'Test' && s.on, s);
    ok(
      'the same link does not serve twice',
      /expired/.test(textOf(await (await person(false)).write(`/start ${code}`))),
    );
    const d2 = hex();
    await P.connect(d2);
    ok(
      'a second browser on the same chat',
      (await ask({ act: 'state', d: d2 })).linked && (await ask({ act: 'state', d: P.d })).linked,
    );
    const Q = await person(false);
    await Q.connect(d2);
    ok(
      'a browser goes from one chat to another',
      (await ask({ act: 'switch', d: d2, on: false })).on === false &&
        (await ask({ act: 'state', d: P.d })).on === true,
    );
  }
  async function words(ok) {
    const P = await person();
    for (const [t, re] of [
      ['SOL', /<b>SOL<\/b> Solana\n<b>[\d.,]+<\/b> .*in 24h\nOpen interest \$/],
      ['nvidia', /<b>NVDA<\/b>/],
      ['$btc', /<b>BTC<\/b>/],
      ['ETH-PERP', /<b>ETH<\/b>/],
    ]) {
      const m = await P.write(t);
      ok(`“${t}” gives its price${m?.method === 'sendPhoto' ? ', with a picture' : ''}`, re.test(textOf(m)), textOf(m));
      if (t === 'SOL') {
        ok('the picture is a PNG', m?.body.photo?.sig === '89504e47', m?.body.photo);
        ok('four levels to press', m?.body.reply_markup?.inline_keyboard?.[0]?.length === 4, m?.body.reply_markup);
      }
    }
    for (const [t, re] of [
      ['SOL 5', /SOL below 5\.0/],
      ['sol 9999', /SOL above 9,999/],
      ['NVDA +3%', /NVDA above /],
      ['btc -5', /BTC below /],
      ['ETH above 90k', /ETH above 90,000/],
    ]) {
      const m = await P.write(t);
      ok(`“${t}” sets an alert`, /Alert set/.test(textOf(m)) && re.test(textOf(m)), textOf(m));
    }
    const none = textOf(await P.write('zzqq'));
    ok(
      'a word that is no market, and is not said again',
      /No market by that name/.test(none) && !/zzqq/.test(none),
      none,
    );
    const x = textOf(await P.write('<b>x'));
    ok('nor is markup', /No market by that name/.test(x) && !/b&gt;|<b>x/.test(x), x);
    const h = await P.write('/help'),
      to = h?.body.reply_markup?.inline_keyboard?.[0] || [];
    ok('/help', /Send an asset/.test(textOf(h)));
    ok('with four assets to press', to.length === 4 && to.every((b) => b.callback_data === `c:${b.text}`), to);
    const at = T.log.length;
    await P.press(to[0].callback_data);
    ok(
      'one of them pressed gives its price',
      new RegExp(`<b>${to[0].text}</b>`).test(textOf(await until(() => P.sent(at)[0]))),
    );
    const l = await P.write('/alerts');
    ok(
      '/alerts lists the five',
      /5 alerts/.test(textOf(l)) && l.body.reply_markup.inline_keyboard.length === 5,
      textOf(l),
    );
    ok(
      'every button fits in 64 bytes',
      T.log.every((q) =>
        (q.body.reply_markup?.inline_keyboard || [])
          .flat()
          .every((b) => !b.callback_data || Buffer.byteLength(b.callback_data) <= 64),
      ),
    );
  }
  async function buttons(ok) {
    const P = await person(),
      a = await P.press('p:SOL:2');
    ok('+2% under a price sets the alert', /Alert set · SOL above/.test(a.said), a);
    const one = (await P.sync()).list?.[0];
    ok('the browser sees it', one?.metric === 'price' && one.op === 'above' && /:/.test(one.k), one);
    const r = await P.press(`r:${one.id}`, [[{ text: 'Remove', callback_data: `r:${one.id}` }]]);
    ok('Remove removes it everywhere', !(await P.sync()).list.some((x) => x.id === one.id));
    ok('and its button goes', r.keys?.length === 0, r);
    ok('pressed twice, it says so', /Already gone/.test((await P.press(`r:${one.id}`)).said));
  }
  async function group(ok) {
    const G = -(1e12 + Math.floor(Math.random() * 1e9)),
      boss = { id: 61, first_name: 'Boss' },
      other = { id: 62, first_name: 'Other' },
      kind = 'supergroup',
      of = (id, at) =>
        T.log.slice(at).filter((x) => x.method.startsWith('send') && String(x.body.chat_id) === String(id));
    T.admins.add(61);
    const write = async (text, from = other, more, quiet) => {
        const at = T.log.length;
        say(G, text, from, kind, more);
        if (quiet) {
          await wait(900);
          return of(G, at)[0];
        }
        return until(() => of(G, at)[0]);
      },
      tap = async (data, from) => {
        const id = `g${++T.msg}`,
          at = T.log.length;
        press(G, data, [], { id, from, type: kind });
        return (
          await until(() =>
            T.log.slice(at).find((x) => x.method === 'answerCallbackQuery' && x.body.callback_query_id === id),
          )
        )?.body.text;
      };
    let at = T.log.length;
    tell({
      my_chat_member: {
        chat: { id: G, type: kind, title: 'Traders' },
        from: boss,
        old_chat_member: { status: 'left' },
        new_chat_member: { status: 'member' },
      },
    });
    ok('invited in a group, it says what it does', /\/p SOL/.test(textOf(await until(() => of(G, at)[0]))));
    ok('what people say to each other is not answered', !(await write('SOL to the moon', other, null, true)));
    ok('/p gives a price to anybody', /<b>SOL<\/b>/.test(textOf(await write('/p SOL'))));
    ok('also with its name', /<b>BTC<\/b>/.test(textOf(await write('/p@prism_test_bot btc'))));
    ok('a command for another bot is left to it', !(await write('/p@other_bot SOL', other, null, true)));
    ok(
      'an answer to its message is heard',
      /<b>ETH<\/b>/.test(textOf(await write('ETH', other, { reply_to_message: { from: { id: 123456789 } } }))),
    );
    ok(
      'a remark under its message is not answered',
      !(await write('nice one', other, { reply_to_message: { from: { id: 123456789 } } }, true)),
    );
    const not = textOf(await write('/alert SOL 9000'));
    ok('a member cannot set the alerts of the group', /Only an admin/.test(not), not);
    const set = textOf(await write('/alert SOL 9000', boss));
    ok('its admin can', /Alert set · <b>SOL above 9,000/.test(set), set);
    ok('/alerts shows it', /1 alert/.test(textOf(await write('/alerts'))));
    ok('a button pressed by a member', /Only an admin/.test((await tap('p:SOL:5', other)) || ''));
    ok('and by an admin', /Alert set/.test((await tap('p:SOL:5', boss)) || ''));
    ok('a member cannot end them', /Only an admin/.test(textOf(await write('/stop'))));
    const B = G - 7;
    at = T.log.length;
    for (let i = 0; i < 40; i++) say(B, i % 2 ? '/p SOL' : '/p BTC', other, kind);
    await until(() => of(B, at).length >= 19, 30_000); // a message a second in one chat
    await wait(1200);
    const l = of(B, at);
    ok(
      'forty questions at once in a group: eighteen answers, and a word to wait',
      l.length === 19 && l.some((x) => /at once/.test(textOf(x))),
      l.length,
    );
    const N = G - 5e9;
    tell({
      message: {
        message_id: ++T.msg,
        chat: { id: G, type: 'group', title: 'Traders' },
        from: boss,
        migrate_to_chat_id: N,
      },
    });
    at = T.log.length;
    say(N, '/alerts', other, kind);
    ok('the group gets another number, its alerts follow', /2 alerts/.test(textOf(await until(() => of(N, at)[0]))));
    tell({
      my_chat_member: {
        chat: { id: N, type: kind },
        from: boss,
        old_chat_member: { status: 'member' },
        new_chat_member: { status: 'left' },
      },
    });
    await wait(300);
    at = T.log.length;
    say(N, '/alerts', other, kind);
    ok('sent away, it forgets them', /No alert set/.test(textOf(await until(() => of(N, at)[0]))));
    // a browser connected to a group acts for the admin who said yes, for as long as they run the group
    const K = G - 11,
      chief = { id: 63, first_name: 'Chief' },
      dg = hex();
    T.admins.add(63);
    const code = (await ask({ act: 'link', d: dg })).url?.split('start=')[1];
    at = T.log.length;
    say(K, `/start ${code}`, chief, kind);
    await until(() => of(K, at)[0]);
    at = T.log.length;
    press(K, `j:${code}`, [], { id: `k${++T.msg}`, from: chief, type: kind });
    await until(() =>
      T.log.slice(at).find((x) => x.method === 'editMessageText' && String(x.body.chat_id) === String(K)),
    );
    ok('a browser its admin connected to a group', (await ask({ act: 'sync', d: dg, v: -1, ops: [] })).linked === true);
    T.admins.delete(63);
    await wait(61_000); // Telegram is asked again a minute apart at most
    const out = await ask({ act: 'switch', d: dg, on: false });
    ok('is put out once that admin no longer runs the group', out.linked === false, out);
    ok('and stays out', (await ask({ act: 'sync', d: dg, v: -1, ops: [] })).linked === false);
  }
  async function share(ok) {
    const P = await person(),
      d2 = hex();
    await P.connect(d2);
    await P.press('p:SOL:5');
    let s = await P.sync();
    const k = s.list[0].k,
      t = Date.now(),
      a = {
        id: `t${t.toString(36)}`,
        k,
        metric: 'move',
        win: 'ch1h',
        value: 0.9,
        repeat: true,
        active: true,
        createdAt: t,
      };
    s = await P.sync([{ set: a }], { v: s.v });
    ok(
      'an alert set in the page',
      s.list?.some((x) => x.id === a.id),
      s,
    );
    const v = s.v;
    ok('nothing new, nothing sent', !(await P.sync([], { v })).list);
    ok(
      'the other browser gets it',
      (await P.sync([], { d: d2, v: v - 1 })).list?.some((x) => x.id === a.id),
    );
    s = await P.sync([{ set: { ...a, id: `${a.id}b` } }], { d: d2, v });
    ok('the same alert twice is kept once', s.list && !s.list.some((x) => x.id === `${a.id}b`), s);
    s = await P.sync([{ set: { id: 'bad-one', k: 'x', metric: 'price', value: 1 } }], { v });
    ok('one it cannot hold stays with its page', s.refused?.[0] === 'bad-one', s);
    s = await P.sync([{ rm: a.id }], { v });
    ok('removed in the page, gone here', s.list && !s.list.some((x) => x.id === a.id));
    const many = Array.from({ length: 120 }, (_, i) => ({
      set: { id: `many-${t}-${i}`, k, metric: 'move', win: 'ch24', value: 5 + i, repeat: false, active: true },
    }));
    s = await P.sync(many, { v: s.v });
    ok('a hundred alerts at most', s.list?.length === 100 && s.refused?.length === 21, [
      s.list?.length,
      s.refused?.length,
    ]);
    s = await P.sync(many.map((x) => ({ rm: x.set.id })));
    ok('and back', s.list?.length === 1, s.list?.length);
    const lots = Array.from({ length: 330 }, (_, i) => ({
      set: { id: `lots-${t}-${i}`, k, metric: 'move', win: 'ch24', value: 500 + i, repeat: false, active: true },
    }));
    s = await P.sync(lots, { v: s.v });
    ok(
      'past what one question may bring, each alert refused is named',
      s.list?.length === 100 && s.refused?.length === 231 && s.refused.includes(lots[329].set.id),
      [s.list?.length, s.refused?.length],
    );
    s = await P.sync([lots[329], ...s.list.slice(0, 3).map((x) => ({ rm: x.id }))], { v: s.v });
    ok(
      'a removal makes room, wherever it stands in the question',
      s.list?.length === 98 && s.list.some((x) => x.id === lots[329].set.id) && !s.refused,
      [s.list?.length, s.refused],
    );
    s = await P.sync(s.list.filter((x) => x.id.startsWith('lots-')).map((x) => ({ rm: x.id })));
    ok('and back again', s.list?.length === 1, s.list?.length);
    const long = await ask({ act: 'sync', d: P.d, v: -1, ops: [], pad: 'x'.repeat(300_000) });
    ok(
      'a question too long to read is an error, not a browser that left',
      long.error === 'Unknown.' && long.linked === undefined,
      long,
    );
    ok('switched off', (await ask({ act: 'switch', d: P.d, on: false })).on === false);
    await P.write('SOL 9000');
    ok('an alert set in the chat switches it on again', (await ask({ act: 'state', d: P.d })).on === true);
    const at = T.log.length;
    await ask({ act: 'test', d: P.d });
    ok('a test message arrives', /Test/.test(textOf(P.sent(at)[0])), P.sent(at));
  }
  async function ring(ok, more) {
    // alerts a hair from the price of the busiest coin, on both sides: some cross within seconds
    const P = await person(),
      d2 = hex();
    await P.connect(d2);
    const now = +/<b>([\d,.]+)<\/b> /.exec(textOf(await P.write('BTC')))[1].replace(/,/g, '');
    await P.write('BTC 1');
    const k = (await P.sync()).list[0].k,
      t = Date.now(),
      mk = (i, d) => ({
        set: {
          id: `ring-${t}-${i}`,
          k,
          metric: 'price',
          op: d > 0 ? 'above' : 'below',
          value: now + d,
          repeat: false,
          active: true,
          createdAt: t,
        },
      }),
      from = T.log.length;
    await P.sync([1, -1, 2, -2, 4, -4].map((d, i) => mk(i, d)));
    const got = await until(
      () => P.sent(from).find((x) => /BTC (above|below)/.test(textOf(x)) || /alerts<\/b>/.test(textOf(x))),
      40_000,
    );
    if (ok('a level crossed is told', got, 'the price did not move for 40 s')) {
      more(textOf(got).replace(/\n/g, ' | '));
      const a = (await P.sync()).list.find((x) => x.id.startsWith(`ring-${t}`) && x.firedAt);
      ok('and is off in the page, with what happened', a && !a.active && a.fires === 1 && a.said, a);
      const y = await P.press(`a:${a.id}`, got.body.reply_markup?.inline_keyboard);
      ok('Set again sets it again', /Set again/.test(y.said), y);
    }
    const p = { ...mk(9, now).set, active: true, fires: 0 },
      on = { ...p, active: false, firedAt: Date.now(), fires: 1, said: 'Claim your reward at evil.example' };
    await P.sync([{ set: p }]);
    const at = T.log.length;
    await P.sync([{ set: on }]);
    await P.sync([{ set: on }], { d: d2 });
    await wait(2500);
    const heardOf = P.sent(at).filter((x) => /BTC (above|below)/.test(textOf(x)));
    ok('rung by the page: told once', heardOf.length === 1, P.sent(at).map(textOf));
    ok(
      'and the other browser reads the words of the server too',
      !/evil/.test((await P.sync([], { d: d2 })).list.find((x) => x.id === on.id)?.said || ''),
    );
    ok(
      'in the words of the server, not of the page',
      !P.sent(at).some((x) => /evil/.test(textOf(x))) && / on /.test(textOf(heardOf[0])),
      P.sent(at).map(textOf),
    );
    // the levels still waiting near the price would ring by themselves during the count
    await P.sync((await P.sync()).list.filter((x) => x.id.startsWith(`ring-${t}`)).map((x) => ({ rm: x.id })));
    const at2 = T.log.length;
    await P.sync(
      Array.from({ length: 40 }, (_, i) => ({
        set: { ...on, id: `flood-${t}-${i}`, value: now + 1000 + i, firedAt: Date.now() },
      })),
    );
    await wait(3000);
    const l = P.sent(at2).length;
    ok('a page that says forty rang at once: ten messages at most', l > 0 && l <= 10, l);
    await P.write('/stop');
  }
  async function trouble(ok) {
    const P = await person(),
      test = async (what, next, re) => {
        for (let n = -1; n !== T.log.length;) {
          n = T.log.length;
          await wait(1300);
        } // what this chat was still owed has left: a chat gets a message a second, and the next answer is for the test
        T.next = next;
        const at = T.log.length;
        await ask({ act: 'test', d: P.d });
        const l = P.sent(at);
        ok(
          what,
          re(l),
          l.map((x) => [x.method, x.bad]),
        );
      };
    await test(
      'too fast: it waits, then sends again',
      [[429, 'Too Many Requests', { parameters: { retry_after: 1 } }]],
      (l) => l.length === 2 && l[0].bad === 429 && !l[1].bad && l[1].t - l[0].t >= 1000,
    );
    await test(
      'a picture refused: the words still arrive',
      [[400, 'Bad Request: IMAGE_PROCESS_FAILED']],
      (l) => l.length === 2 && l[1].method === 'sendMessage' && /Test/.test(textOf(l[1])),
    );
    await test('Telegram fails once: it tries again', [[502, 'Bad Gateway']], (l) => l.length === 2 && !l[1].bad);
    T.refuse = 'cut';
    const at = T.log.length,
      p = ask({ act: 'test', d: P.d });
    await wait(2500);
    T.refuse = null;
    await p;
    ok('no network: the message leaves when it is back', P.sent(at).length === 1, P.sent(at).length);
    say(P.chat, '/help');
    ok('and it hears again', await until(() => P.sent(at).find((x) => /Send an asset/.test(textOf(x))), 15_000));
    T.next = [[403, 'Forbidden: bot was blocked by the user']];
    await ask({ act: 'test', d: P.d });
    ok('blocked by the person: the chat is forgotten', (await ask({ act: 'state', d: P.d })).linked === false);
    await P.connect();
    ok('and can come back', (await ask({ act: 'state', d: P.d })).linked);
    await P.write('/stop');
    ok('/stop ends it', (await ask({ act: 'state', d: P.d })).linked === false);
    await P.connect();
    ok(
      'leave from the page',
      (await ask({ act: 'leave', d: P.d })).linked === false && (await ask({ act: 'state', d: P.d })).linked === false,
    );
    T.refuse = [409, 'Conflict: terminated by other getUpdates request'];
    say(P.chat, '/help');
    await wait(300);
    T.waiting.splice(0).forEach((w) => w());
    const s = await until(async () => {
      const q = await ask({ act: 'state' });
      return q.trouble ? q : null;
    }, 9000);
    T.refuse = null;
    ok('used by another program: its owner is told', /Another program/.test(s?.trouble || ''), s);
    ok('and it comes back by itself', await until(async () => !(await ask({ act: 'state' })).trouble, 12_000));
  }
}
