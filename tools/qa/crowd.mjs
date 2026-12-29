// One bot, many people: does each of them have a conversation of their own, and is nobody kept waiting by the others? Against the false Telegram, set to answer and to
// refuse like the real one: a tenth of a second per call, thirty messages a second at most.
//   the test server is started as for telegram.mjs           node tools/qa/crowd.mjs [port=3820] [people=200] [only=ask,lists,ring,flood,full]
//   everybody joins first, whatever is asked for: the rest needs them
import { T, TOKEN, say, press, openTelegram } from './faketelegram.mjs';
const port = +(process.argv[2] || 3820),
  N = +(process.argv[3] || 200),
  only = (process.argv[4] || '').split(',').filter(Boolean),
  BASE = `http://127.0.0.1:${port}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  until = async (f, ms) => {
    const t = Date.now();
    for (;;) {
      const v = await f();
      if (v || Date.now() - t > ms) return v;
      await wait(40);
    }
  };
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''),
  textOf = (x) => x?.body.caption || x?.body.text || '';
const ask = async (body, ip = '') =>
  (
    await fetch(`${BASE}/api/telegram`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: BASE,
        ...(ip ? { 'cf-connecting-ip': ip } : {}),
      },
      body: JSON.stringify(body),
    })
  ).json();
let bad = 0;
const ok = (what, yes, more = '') => {
  if (!yes) bad++;
  console.log(
    `${yes ? '  ok ' : ' BAD '} ${what}${more === '' ? '' : `  ${typeof more === 'string' ? more : JSON.stringify(more).slice(0, 300)}`}`,
  );
};
const sec = (ms) => `${(ms / 1000).toFixed(1)} s`,
  spread = (t0, l) => {
    const a = l.map((x) => x.t - t0).sort((x, y) => x - y);
    return a.length ? `half within ${sec(a[a.length >> 1])}, the last after ${sec(a.at(-1))}` : 'nothing came';
  };
const mine = (P, from) =>
    T.log.slice(from).filter((x) => x.method.startsWith('send') && !x.bad && String(x.body.chat_id) === String(P.chat)),
  yes = (k) => !only.length || only.includes(k);
await openTelegram();
if (!(await ask({ act: 'state' })).bot) await ask({ act: 'token', token: TOKEN });
T.lag = 100;
T.rate = 30;
const base = 700_000 + Math.floor(Math.random() * 1e5) * 1000,
  people = Array.from({ length: N }, (_, i) => ({
    i,
    chat: base + i,
    d: hex(),
    ip: `10.0.${i >> 8}.${i & 255}`,
    name: `P${i}`,
  }));
/** all of them at the same time; resolves when each has had `each` messages, or after ms */
async function all(what, f, { ms = 30_000, each = 1, of = people } = {}) {
  const from = T.log.length,
    t0 = Date.now();
  T.refused = 0;
  of.forEach(f);
  await until(() => of.every((P) => mine(P, from).length >= each), ms);
  const got = of.map((P) => mine(P, from)),
    n = got.filter((l) => l.length === each).length;
  ok(
    `${what}: ${n} of ${of.length} have their answer`,
    n === of.length,
    `${spread(t0, got.flat())}${T.refused ? `, ${T.refused} refused as too fast` : ''}`,
  );
  return { got, from, t0 };
}

{
  const links = await Promise.all(people.map((P) => ask({ act: 'link', d: P.d }, P.ip)));
  ok('a link each', new Set(links.map((l) => l.url)).size === N);
  const code = (P) => links[P.i].url?.split('start=')[1],
    q = await all('Start, pressed by everybody', (P) =>
      say(P.chat, `/start ${code(P)}`, { id: P.chat, first_name: P.name }),
    );
  ok(
    'each one is asked first',
    q.got.every((l) => /Connect this chat/.test(textOf(l[0]))),
  );
  const from = T.log.length,
    r = await all('Yes, pressed by everybody', (P) =>
      press(P.chat, `j:${code(P)}`, [], { from: { id: P.chat, first_name: P.name } }),
    );
  ok(
    'each one is told in their own chat',
    r.got.every((l) => /Send an asset/.test(textOf(l[0]))) &&
      people.every((P) =>
        T.log
          .slice(from)
          .some(
            (x) =>
              x.method === 'editMessageText' &&
              String(x.body.chat_id) === String(P.chat) &&
              /Connected/.test(textOf(x)),
          ),
      ),
  );
  const s = await Promise.all(people.map((P) => ask({ act: 'state', d: P.d }, P.ip)));
  ok(
    'each browser has its own person',
    s.every((x, i) => x.linked && x.who === `P${i}`),
  );
}
if (yes('ask')) {
  const of = ['SOL', 'BTC', 'ETH', 'NVDA', 'HYPE', 'XRP', 'DOGE', 'TSLA', 'SUI', 'AAPL'],
    r = await all('a price, asked by everybody', (P) =>
      say(P.chat, of[P.i % of.length], { id: P.chat, first_name: P.name }),
    );
  ok(
    'each one has the asset they asked for',
    r.got.every(
      (l, i) => new RegExp(`<b>${of[i % of.length]}</b>`).test(textOf(l[0])) || /No (live|market)/.test(textOf(l[0])),
    ),
  );
  const pics = T.log.slice(r.from).filter((x) => x.method === 'sendPhoto' && !x.bad);
  ok(
    'the pictures',
    pics.length > N / 2,
    `${pics.length} sent, ${pics.filter((x) => !x.body.photo.again).length} of them carried up, ${Math.round(pics.reduce((a, x) => a + (x.body.photo.again ? 0 : x.body.photo.file), 0) / 1024)} KB`,
  );
}
if (yes('lists')) {
  await all('an alert each, all at the same time', (P) =>
    say(P.chat, `SOL ${1000 + P.i}`, { id: P.chat, first_name: P.name }),
  );
  const l = await Promise.all(people.map((P) => ask({ act: 'sync', d: P.d, v: -1, ops: [], now: Date.now() }, P.ip)));
  ok(
    'each browser sees its own, and no other',
    l.every((x, i) => x.list?.length === 1 && x.list[0].value === 1000 + i),
    l.find((x, i) => x.list?.length !== 1 || x.list[0].value !== 1000 + i) || '',
  );
  await all('/alerts', (P) => say(P.chat, '/alerts', { id: P.chat, first_name: P.name }));
}
if (yes('ring')) {
  // everybody waits for the same two levels, a hair above and a hair below the price of the busiest coin: they ring in the same second
  const from0 = T.log.length;
  say(base, 'BTC');
  await until(() => mine({ chat: base }, from0).length, 9000);
  const now = +/<b>([\d,.]+)<\/b> /.exec(textOf(mine({ chat: base }, from0)[0]))[1].replace(/,/g, ''),
    at = T.log.length;
  say(base, 'BTC 1');
  await until(() => mine({ chat: base }, at).length, 9000);
  const k = (await ask({ act: 'sync', d: people[0].d, v: -1, ops: [], now: Date.now() })).list[0].k,
    id = `ring-${Date.now()}`,
    from = T.log.length;
  T.refused = 0;
  await Promise.all(
    people.map((P) =>
      ask(
        {
          act: 'sync',
          d: P.d,
          v: -1,
          now: Date.now(),
          ops: [1, -1].map((d) => ({
            set: {
              id: `${id}-${d}`,
              k,
              metric: 'price',
              op: d > 0 ? 'above' : 'below',
              value: now + 3 * d,
              active: true,
            },
          })),
        },
        P.ip,
      ),
    ),
  );
  const rang = (P) => mine(P, from).filter((x) => /BTC (above|below)/.test(textOf(x)));
  await until(() => people.some((P) => rang(P).length), 40_000);
  const t0 = T.log.slice(from).find((x) => /BTC (above|below)/.test(textOf(x)))?.t;
  await until(() => people.every((P) => rang(P).length), 40_000);
  const got = people.map(rang),
    pics = T.log.slice(from).filter((x) => x.method === 'sendPhoto' && !x.bad);
  ok(
    `the same alert, for everybody: ${got.filter((l) => l.length >= 1).length} of ${N} were told`,
    got.every((l) => l.length >= 1 && l.length <= 2),
    `after the first one, ${spread(t0 || 0, got.map((l) => l[0]).filter(Boolean))}${T.refused ? `, ${T.refused} refused as too fast` : ''}`,
  );
  ok(
    'one picture for all',
    pics.length,
    `${pics.length} sent, ${pics.filter((x) => !x.body.photo.again).length} carried up`,
  );
  await Promise.all(
    people.map((P) =>
      ask({ act: 'sync', d: P.d, v: -1, now: Date.now(), ops: [1, -1].map((d) => ({ rm: `${id}-${d}` })) }, P.ip),
    ),
  );
  await wait(1500);
}
if (yes('flood')) {
  const F = { chat: base - 1 },
    others = people.slice(0, 20),
    from = T.log.length;
  for (let i = 0; i < 150; i++) say(F.chat, i % 2 ? 'SOL' : 'BTC');
  await wait(300);
  await all(
    'while somebody writes 150 times at once, twenty others ask',
    (P) => say(P.chat, 'ETH', { id: P.chat, first_name: P.name }),
    { of: others, ms: 40_000 },
  );
  await wait(2000);
  const l = mine(F, from);
  ok(
    'and that one is asked to slow down',
    l.length <= 35 && l.some((x) => /at once/.test(textOf(x))),
    `${l.length} answers`,
  );
}
if (yes('full')) {
  const X = people[0],
    others = people.slice(1, 21),
    from = T.log.length;
  T.full.set(String(X.chat), Date.now() + 9000);
  say(X.chat, 'SOL');
  await wait(300);
  await all(
    'while Telegram refuses one chat for nine seconds, twenty others ask',
    (P) => say(P.chat, 'ETH', { id: P.chat, first_name: P.name }),
    { of: others, ms: 20_000 },
  );
  ok('that one gets its answer afterwards', await until(() => mine(X, from).length === 1, 12_000));
  T.full.clear();
}
await Promise.all(people.map((P) => ask({ act: 'leave', d: P.d }, P.ip)));
people.forEach((P) => say(P.chat, '/stop'));
await wait(1500);
console.log(bad ? `\n${bad} wrong` : '\nall clear');
process.exit(bad ? 1 : 0);
