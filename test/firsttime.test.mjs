// What helps somebody who opens Prism for the first time: the search, the words, the settings file, named layouts, the version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRest, fits, nearAssets, nothing, typos, PAGES } from '../public/search.js';
import { WORDS, wordIn, dotted } from '../public/words.js';
import { pack, unpack, isOurs, WALLETS } from '../public/settingsfile.js';
import { clean, nameOf, withOne } from '../public/layouts.js';
import { printOf } from '../server/version.mjs';

test('the search finds a page, a thing to do and a word', () => {
  assert.equal(findRest('open interest').words[0].word, 'oi');
  assert.equal(findRest('funding').pages[0].page, 'carry');
  assert.equal(findRest('funding').words[0].word, 'funding');
  for (const [q, act] of [
    ['new alert', 'alert'],
    ['light theme', 'theme'],
    ['dark mode', 'theme'],
    ['four charts', 'charts4'],
    ['4 charts', 'charts4'],
    ['export', 'settings'],
    ['help', 'help'],
  ])
    assert.equal(findRest(q).actions[0]?.act, act, q);
  assert.equal(findRest('liquidation').list[0].word, 'liq');
  assert.deepEqual(findRest('sol').named, []);
  assert.equal(findRest('majors', { layouts: [{ n: 'Majors', p: [] }] }).layouts[0].layout.n, 'Majors');
});
test('it forgives a mistake, and only when nothing is right', () => {
  assert.equal(findRest('fundign').pages[0].page, 'carry');
  assert.equal(findRest('liqudation').words[0].word, 'liq');
  assert.equal(findRest('fundign').sure, false);
  assert.ok(findRest('whale').pages.every((p) => p.page === 'positions'));
  const list = [
    ['BTC', 'Bitcoin'],
    ['ETH', 'Ethereum'],
    ['NVDA', 'NVIDIA'],
    ['SUI', 'Sui'],
    ['SOL', 'Solana'],
  ];
  assert.deepEqual(nearAssets('bitcion', list), ['BTC']);
  assert.deepEqual(nearAssets('etherum', list), ['ETH']);
  assert.deepEqual(nearAssets('nvida', list), ['NVDA']);
  assert.deepEqual(nearAssets('sul', list), []); // three letters have no room for a mistake
  assert.equal(typos('abcd', 'abdc'), 1);
  assert.equal(fits('s', 'Spot'), 0);
});
test('nothing found says why', () => {
  assert.match(nothing('0x12'), /42 characters, this has 4/);
  assert.match(nothing('zzzz'), /zzzz/);
  assert.match(nothing('So11111111111111111111111111111111111111112'), /Hyperliquid/);
});
test('a word is known in every way a page writes it, and has one short sentence', () => {
  for (const [l, w] of [
    ['Open interest', 'oi'],
    ['Funding /h', 'funding'],
    ['Liquidated, 1h', 'liq'],
    ['Liquidated, 12 min', 'liq'],
    ['Depth ±1%', 'depth'],
    ['Taker flow, 5m', 'flow'],
    ['Large accounts', 'whale'],
  ])
    assert.equal(wordIn(l), w, l);
  for (const l of ['Price', '', null, 'Funding paid', 'Volume, 24h', 'constructor'])
    assert.equal(wordIn(l), null, String(l));
  assert.equal(dotted('Price'), '');
  for (const [id, [, say, go]] of Object.entries(WORDS)) {
    assert.ok(say.length < 125 && say.endsWith('.'), id);
    assert.ok(
      PAGES.some((p) => p[0] === go),
      id,
    );
  }
});

const ME = `0x${'a'.repeat(40)}`,
  KEPT = {
    'sl:fav': '["BTC","ETH"]',
    'sl:theme': 'light',
    'sl:alerts': JSON.stringify([{ id: 'a1', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1e5 }]),
    'sl:tg': '{"d":"secret"}',
    'sl:chatName': 'someone',
    [WALLETS]: JSON.stringify([ME]),
    'hl:hyperliquid:BTC': '[50000]',
    'tl:hyperliquid:BTC': '[[1,2,3,4]]',
    other: '1',
  };
test('the settings file carries what is a setting, never a secret, and wallets only when asked', () => {
  const t = JSON.stringify(pack(KEPT));
  for (const no of ['secret', 'someone', ME, 'other']) assert.ok(!t.includes(no), no);
  assert.ok(JSON.stringify(pack(KEPT, { own: true })).includes(ME));
  const back = unpack(t);
  assert.equal(back.keys['sl:theme'], 'light');
  assert.equal(back.keys['hl:hyperliquid:BTC'], '[50000]');
  assert.equal(back.has, '2 stars, 1 alert, 2 drawn lines');
  const full = JSON.stringify(pack(KEPT, { own: true }));
  assert.equal(unpack(full).keys[WALLETS], undefined);
  assert.equal(unpack(full).own, true);
  assert.ok(unpack(full, { own: true }).keys[WALLETS]);
});
test('nothing in the file says which wallets are one’s own', () => {
  const kept = {
    ...KEPT,
    'sl:walletNames': JSON.stringify({ [ME]: 'Main' }),
    'sl:walletAlerts': JSON.stringify({ liq9: { a: ME, base: 'BTC', side: 'long', x: 0.1 } }),
    'sl:alerts': JSON.stringify([
      { id: 'liq9', k: 'hyperliquid:BTC', metric: 'price', op: 'below', value: 4e4 },
      { id: 'w1', k: `wallet:${ME}`, metric: 'whale', value: 0 },
      { id: 'a1', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1e5 },
    ]),
  };
  const d = pack(kept);
  assert.ok(!JSON.stringify(d).includes(ME) && !JSON.stringify(d).includes('Main'));
  assert.deepEqual(
    d.settings['sl:alerts'].map((a) => a.id),
    ['a1'],
  );
  const all = unpack(JSON.stringify(pack(kept, { own: true })), { own: true });
  assert.equal(JSON.parse(all.keys['sl:walletNames'])[ME], 'Main');
  assert.equal(JSON.parse(all.keys['sl:alerts']).length, 3);
});
test('a settings file is not trusted', () => {
  const of = (settings) => unpack(JSON.stringify({ prism: 'settings', v: 1, settings }));
  for (const x of ['', 'x', '[]', 'null', '{}', '{"prism":"settings"}', '{"prism":"settings","v":1,"settings":{}}'])
    assert.ok(unpack(x).why, x);
  assert.match(unpack('{"prism":"settings","v":2,"settings":{}}').why, /newer/);
  assert.ok(of({ 'sl:tg': { d: 'x' }, 'sl:nope': '1', __proto__x: 1 }).why);
  const bad = of({
    'sl:theme': '"><img>',
    'sl:fav': ['BTC', '<img src=x>', 7],
    'sl:alerts': [
      { id: 'a', k: 'hyperliquid:BTC', metric: 'price', value: 'x' },
      { id: '<b>', k: 'hyperliquid:BTC', metric: 'price', value: 1 },
      { id: 'ok', k: 'hyperliquid:BTC', metric: 'price', value: 1, said: '<script>' },
    ],
    'hl:hyperliquid:BTC': ['x'],
    'sl:ui': JSON.parse('{"__proto__":{"a":1},"ok":1,"b":"<i>"}'),
  });
  assert.equal(bad.keys['sl:theme'], undefined);
  assert.equal(bad.keys['sl:fav'], '["BTC"]');
  assert.deepEqual(JSON.parse(bad.keys['sl:alerts']), [{ id: 'ok', k: 'hyperliquid:BTC', metric: 'price', value: 1 }]);
  assert.equal(bad.keys['hl:hyperliquid:BTC'], undefined);
  assert.equal(bad.keys['sl:ui'], '{"ok":1}');
  assert.ok(!isOurs('other') && isOurs('sl:tg') && isOurs('tl:aster:BTC'));
});
test('charts kept under a name', () => {
  const p = [{ k: 'hyperliquid:BTC', tf: '1h', z: { a: 1 } }];
  assert.equal(nameOf('  <b>my  "set" '), 'bmy set');
  const l = withOne([], 'Majors', p);
  assert.deepEqual(l, [{ n: 'Majors', fit: false, p: [{ k: 'hyperliquid:BTC', tf: '1h' }] }]);
  assert.equal(withOne(l, 'majors', [...p, { k: 'aster:ETH', tf: '4h', all: true }])[0].p.length, 2);
  assert.equal(withOne(l, ' ', p), l);
  assert.deepEqual(clean([{ n: 'x', p: [{ k: 'bad', tf: '1h' }] }, null, 4]), []);
  assert.deepEqual(clean('x'), []);
});
test('the version changes with the page, not with the order of its files', () => {
  assert.equal(
    printOf([
      ['a', '1'],
      ['b', '2'],
    ]),
    printOf([
      ['b', '2'],
      ['a', '1'],
    ]),
  );
  assert.notEqual(printOf([['a', '1']]), printOf([['a', '2']]));
});
