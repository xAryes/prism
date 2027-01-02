// The page's side of Telegram (public/telegram.js) against answers that come late, half or not at all. No browser and no server: the page's own code, with
// a localStorage and a fetch that exist only here. Each question the page asks is held until the test answers it, so the order of the answers is the test's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// a page imports "/format.js": here that is public/format.js
const PUBLIC = pathToFileURL(`${path.resolve(import.meta.dirname, '..', 'public')}/`).href;
register(
  `data:text/javascript,${encodeURIComponent(
    `export const resolve = (s, c, next) => next(s.startsWith('/') && c.parentURL?.startsWith(${JSON.stringify(PUBLIC)}) ? new URL('.' + s, ${JSON.stringify(PUBLIC)}).href : s, c);`,
  )}`,
);
const mem = new Map();
Object.assign(globalThis, {
  window: { addEventListener() {} },
  document: { hidden: false, addEventListener() {} },
  localStorage: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  },
  matchMedia: () => ({ matches: false }),
  innerWidth: 1440,
});
const { createTelegram } = await import('../public/telegram.js');

const D = 'b'.repeat(32),
  alert = (i) => ({
    id: `al${String(i).padStart(5, '0')}`,
    k: 'hyperliquid:SOL',
    metric: 'price',
    op: 'above',
    value: 100 + i,
    active: true,
    createdAt: 1,
  }),
  flush = async () => {
    for (let i = 0; i < 8; i++) await new Promise(setImmediate);
  };
/** a page: what it kept, its alerts, and every question it asks, held until answered */
async function page(
  t,
  { kept = { d: D, linked: true, on: true, who: 'me', v: 1, base: {}, own: [] }, alerts = [] } = {},
) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  mem.clear();
  if (kept) mem.set('sl:tg', JSON.stringify(kept));
  const P = { list: alerts, notes: [], asked: [] };
  globalThis.fetch = (url, o) =>
    new Promise((ok, no) => {
      P.asked.push({
        ...JSON.parse(o.body),
        answer: async (r, code = 200) => {
          ok({ ok: code < 400, status: code, json: async () => r });
          await flush();
        },
        lose: async () => {
          no(new Error('no network'));
          await flush();
        },
      });
    });
  P.tg = createTelegram({
    list: () => P.list,
    put: (l) => (P.list = l),
    show() {},
    note: (text, label, act) => P.notes.push({ text, label, act }),
    esc: (s) => s,
  });
  P.kept = () => JSON.parse(mem.get('sl:tg') || '{}');
  /** the next question of that kind, not yet taken */
  P.next = async (act) => {
    await flush();
    const q = P.asked.find((x) => x.act === act && !x.taken);
    assert.ok(q, `the page asked no ${act} (it asked ${P.asked.map((x) => x.act).join(', ') || 'nothing'})`);
    q.taken = true;
    return q;
  };
  P.pass = async (ms) => {
    t.mock.timers.tick(ms);
    await flush();
  };
  return P;
}
const there = (v, list, more = {}) => ({ linked: true, on: true, who: 'me', v, ...(list ? { list } : {}), ...more });

test('a late answer does not bring back a chat that left', async (t) => {
  const two = [alert(1), alert(2)],
    P = await page(t, { alerts: two });
  const held = await P.next('sync'); // asked when the page opened, and slow to come back
  P.tg.toggle();
  await (await P.next('switch')).answer(there(1, null, { on: false }));
  assert.equal(P.notes.at(-1).label, 'Disconnect');
  P.notes.at(-1).act();
  await (await P.next('leave')).answer({ linked: false });
  assert.equal(P.notes.at(-1).text, 'Telegram disconnected');
  await held.answer(there(2, [alert(1)]));
  assert.equal(P.kept().linked, false);
  assert.equal(P.list.length, 2);
});

test('an older answer does not undo a switch', async (t) => {
  const P = await page(t);
  await (await P.next('sync')).answer(there(1));
  P.tg.look();
  const old = await P.next('state');
  P.tg.toggle();
  await (await P.next('switch')).answer(there(1, null, { on: false }));
  assert.equal(P.tg.on, false);
  await old.answer(there(1));
  assert.equal(P.tg.on, false);
});

test('two presses on the switch: sent one after the other, the last one decides', async (t) => {
  const P = await page(t);
  await (await P.next('sync')).answer(there(1));
  P.tg.toggle();
  P.tg.toggle();
  const first = await P.next('switch');
  assert.equal(first.on, false);
  assert.equal(P.asked.filter((x) => x.act === 'switch').length, 1); // the second waits for the first
  await first.answer(there(1, null, { on: false }));
  const second = await P.next('switch');
  assert.equal(second.on, true);
  await second.answer(there(1));
  assert.equal(P.tg.on, true);
});

test('a disconnect is said only once the other side has let go', async (t) => {
  const P = await page(t);
  await (await P.next('sync')).answer(there(1));
  P.tg.toggle();
  await (await P.next('switch')).answer(there(1, null, { on: false }));
  P.notes.findLast((n) => n.label === 'Disconnect').act();
  await (await P.next('leave')).answer({ ...there(1, null, { on: false }), error: 'Not now.' });
  assert.equal(P.notes.at(-1).text, 'Not now.');
  assert.equal(P.kept().linked, true);
  P.notes.findLast((n) => n.label === 'Disconnect').act();
  await (await P.next('leave')).answer({ error: 'Prism’s bot does not answer. Try again.' }, 502);
  assert.equal(P.notes.at(-1).text, 'Prism’s bot does not answer. Try again.');
  assert.equal(P.kept().linked, true);
});

test('an answer that is not one disconnects nothing, and after a minute the panel says so', async (t) => {
  const P = await page(t, { alerts: [alert(1)] });
  await (await P.next('sync')).answer({ error: 'Unknown.' });
  assert.equal(P.kept().linked, true);
  await P.pass(20_000);
  await (await P.next('sync')).answer({});
  assert.equal(P.kept().linked, true);
  assert.equal(P.tg.trouble, '');
  await P.pass(20_000);
  await (await P.next('sync')).answer({ error: 'Prism’s bot does not answer. Try again.' }, 502);
  assert.equal(P.kept().linked, true);
  assert.equal(P.list.length, 1);
  assert.equal(P.tg.trouble, 'Prism’s bot does not answer.');
  await P.pass(20_000);
  await (await P.next('sync')).answer(there(2, [alert(1)]));
  assert.equal(P.tg.trouble, '');
});

test('a list said to have changed, and not given, is not taken for read', async (t) => {
  const P = await page(t, { alerts: [alert(1)] });
  await (await P.next('sync')).answer(there(5));
  assert.equal(P.kept().v, 1);
});

test('more alerts than one question holds: none is lost, the rest follows', async (t) => {
  const all = Array.from({ length: 650 }, (_, i) => alert(i)),
    P = await page(t, { alerts: all, kept: { d: D, linked: true, on: true, who: 'me', v: -1, base: {}, own: [] } });
  // the other side as the server is: a hundred alerts at most, three hundred looked at in one question, each one refused named
  const home = [];
  const answer = async (q) => {
    const refused = [];
    for (const o of q.ops) {
      if (o.rm) continue;
      if (home.length < 100) home.push(o.set);
      else refused.push(o.set.id);
    }
    await q.answer(there(2, q.v === 2 ? null : home, { refused }));
  };
  const sizes = [];
  for (let i = 0; i < 3; i++) {
    const q = await P.next('sync');
    sizes.push(q.ops.length);
    await answer(q);
    await P.pass(300);
  }
  assert.deepEqual(sizes, [300, 300, 50]);
  assert.equal(P.list.length, 650);
  assert.equal(new Set(P.list.map((a) => a.id)).size, 650);
  assert.equal(P.kept().own.length, 550);
  await P.pass(20_000);
  assert.equal((await P.next('sync')).ops.length, 0);
});

test('a change waiting for the next question is not undone by the list that comes back', async (t) => {
  // 301 alerts the other side holds as they were; here all of them were changed: the last one waits for the second question
  const old = Array.from({ length: 301 }, (_, i) => alert(i)),
    mine = old.map((a) => ({ ...a, value: a.value + 0.5 })),
    sig = (a) =>
      JSON.stringify(
        [
          'id',
          'k',
          'metric',
          'op',
          'value',
          'win',
          'scope',
          'on',
          'of',
          'repeat',
          'active',
          'createdAt',
          'firedAt',
          'fires',
          'said',
        ].map((k) => (k === 'repeat' ? !!a[k] : k === 'active' ? a[k] !== false : (a[k] ?? null))),
      ),
    P = await page(t, {
      alerts: mine,
      kept: {
        d: D,
        linked: true,
        on: true,
        who: 'me',
        v: 1,
        base: Object.fromEntries(old.map((a) => [a.id, sig(a)])),
        own: [],
      },
    });
  const q = await P.next('sync');
  assert.equal(q.ops.length, 300);
  await q.answer(there(2, [...mine.slice(0, 300), old[300]]));
  assert.equal(P.list.find((a) => a.id === old[300].id).value, mine[300].value);
  await P.pass(300);
  const q2 = await P.next('sync');
  assert.deepEqual(
    q2.ops.map((o) => o.set?.id),
    [old[300].id],
  );
});

test('removals past one question follow too, and nothing removed comes back', async (t) => {
  const base = Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [alert(i).id, 'x'])),
    P = await page(t, { kept: { d: D, linked: true, on: true, who: 'me', v: 1, base, own: [] } });
  const q = await P.next('sync');
  assert.ok(q.ops.length > 3000 && q.ops.length < 6000, `${q.ops.length} removals in the first question`);
  assert.ok(JSON.stringify(q).length < 90_000);
  await q.answer(there(2, [alert(5999)])); // one of those still to remove is still held there
  assert.equal(P.list.length, 0);
  await P.pass(300);
  const q2 = await P.next('sync');
  assert.deepEqual(
    q2.ops.map((o) => o.rm),
    [alert(5999).id],
  );
});

test('a question stays under what the server reads, however long the alerts', async (t) => {
  const all = Array.from({ length: 300 }, (_, i) => ({ ...alert(i), firedAt: 5, fires: 2, said: 's'.repeat(200) })),
    P = await page(t, { alerts: all, kept: { d: D, linked: true, on: true, who: 'me', v: -1, base: {}, own: [] } });
  const home = [];
  let asked = 0;
  for (let i = 0; i < 4 && home.length < 300; i++) {
    const q = await P.next('sync');
    asked++;
    assert.ok(JSON.stringify(q).length < 90_000, `${JSON.stringify(q).length} characters in one question`);
    home.push(...q.ops.map((o) => o.set));
    await q.answer(there(2 + i, [...home].slice(0, 100), { refused: home.slice(100).map((a) => a.id) }));
    await P.pass(300);
  }
  assert.equal(home.length, 300);
  assert.ok(asked > 1);
  assert.equal(P.list.length, 300);
});

test('choosing a bot of one’s own gives up the link that was waiting', async (t) => {
  const P = await page(t, { kept: null });
  P.tg.bot({ bot: null, here: true, shared: true });
  P.tg.toggle();
  await (
    await P.next('link')
  ).answer({ bot: 'prism_bot', url: 'https://t.me/prism_bot?start=abc', until: Date.now() + 600_000 });
  assert.match(P.tg.step().key, /^start https/);
  await P.pass(1500);
  const poll = await P.next('state');
  P.tg.own();
  await poll.answer(there(0));
  assert.equal(P.tg.step().key, 'bot');
  assert.ok(!P.kept().linked);
  await P.pass(3000);
  assert.deepEqual(
    P.asked.map((x) => x.act),
    ['link', 'state'],
  );
});

test('a yes in Telegram connects: the list is sent, and a test message asked for', async (t) => {
  const P = await page(t, { kept: null, alerts: [alert(1)] });
  P.tg.bot({ bot: 'prism_bot', here: false, shared: true });
  P.tg.toggle();
  await (
    await P.next('link')
  ).answer({ bot: 'prism_bot', url: 'https://t.me/prism_bot?start=abc', until: Date.now() + 600_000 });
  await P.pass(1500);
  await (await P.next('state')).answer({ bot: 'prism_bot', shared: true, linked: false });
  await P.pass(1500);
  await (await P.next('state')).answer({ bot: 'prism_bot', shared: true, ...there(0) });
  assert.equal(P.kept().linked, true);
  assert.equal(P.notes.at(-1).text, 'Telegram connected to me. A test message is on its way');
  const q = await P.next('sync');
  assert.equal(q.ops.length, 1);
  await P.next('test');
});
