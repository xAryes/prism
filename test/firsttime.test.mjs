// What helps somebody who opens Prism for the first time: the search, the words, the settings file, named layouts, the version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRest, fits, nearAssets, nothing, typos, PAGES } from '../public/search.js';
import { WORDS, wordIn, dotted } from '../public/words.js';
import { pack, unpack, taken, soundUI, isOurs, WALLETS } from '../public/settingsfile.js';
import { readFile } from 'node:fs/promises';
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
      { id: 'ok', k: 'hyperliquid:BTC', metric: 'price', value: 1, op: 'above', said: '<script>' },
    ],
    'hl:hyperliquid:BTC': ['x'],
    'sl:ui': JSON.parse('{"__proto__":{"a":1},"ok":1,"carryAll":true,"venCoin":"<i>"}'),
  });
  assert.equal(bad.keys['sl:theme'], undefined);
  assert.equal(bad.keys['sl:fav'], '["BTC"]');
  assert.deepEqual(JSON.parse(bad.keys['sl:alerts']), [
    { id: 'ok', k: 'hyperliquid:BTC', metric: 'price', value: 1, op: 'above' },
  ]);
  assert.equal(bad.keys['hl:hyperliquid:BTC'], undefined);
  assert.equal(bad.keys['sl:ui'], '{"carryAll":true}');
  assert.ok(!isOurs('other') && isOurs('sl:tg') && isOurs('tl:aster:BTC'));
});
const fileOf = (settings) => JSON.stringify({ prism: 'settings', v: 1, settings });
test('a file with wallets, opened with the box unticked, brings in neither their address nor what follows them', () => {
  const upper = `0x${'B'.repeat(40)}`,
    other = `0x${'c'.repeat(40)}`,
    kept = {
      ...KEPT,
      [WALLETS]: JSON.stringify([ME, upper]),
      'sl:walletAlerts': JSON.stringify({ liq9: { a: ME, base: 'BTC', side: 'long', x: 0.1 } }),
      'sl:ui': JSON.stringify({ mw: { on: ME, sort: 'usd' }, carryAll: true }),
      'sl:alerts': JSON.stringify([
        { id: 'w1', k: `wallet:${ME}`, metric: 'whale', value: 0 },
        { id: 'w2', k: `wallet:${upper.toLowerCase()}`, metric: 'whale', value: 0 },
        { id: 'w3', k: `wallet:${other}`, metric: 'whale', value: 0 },
        { id: 'liq9', k: 'hyperliquid:BTC', metric: 'price', op: 'below', value: 4e4 },
        { id: 'of1', k: 'hyperliquid:BTC', metric: 'price', op: 'below', value: 4e4, of: `${ME}:BTC` },
        { id: 'a1', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1e5 },
      ]),
    },
    file = JSON.stringify(pack(kept, { own: true })),
    f = unpack(file),
    all = JSON.stringify(f.keys).toLowerCase();
  assert.ok(file.includes(ME) && f.own);
  for (const no of [ME, upper.toLowerCase(), 'liq9']) assert.ok(!all.includes(no), no);
  assert.deepEqual(
    JSON.parse(f.keys['sl:alerts']).map((a) => a.id),
    ['w3', 'a1'],
  );
  assert.deepEqual(JSON.parse(f.keys['sl:ui']), { mw: { sort: 'usd' }, carryAll: true });
  assert.deepEqual(pack(kept).settings['sl:ui'], { mw: { sort: 'usd' }, carryAll: true }); // the way out is the same
  assert.ok(!JSON.stringify(pack(kept)).toLowerCase().includes(ME));
  // the wallet picked is one's own also when no list says so
  assert.equal(unpack(fileOf({ 'sl:theme': 'dark', 'sl:ui': { mw: { on: ME } } })).keys['sl:ui'], '{"mw":{}}');
  assert.equal(JSON.parse(unpack(file, { own: true }).keys['sl:ui']).mw.on, ME);
});
test('a file changes only what it holds', () => {
  const only = unpack(fileOf({ 'sl:theme': 'light' }));
  assert.deepEqual(taken(KEPT, only.keys), { 'sl:theme': 'light' });
  assert.equal(only.alerts, 0);
  // no alert, or none that can be read: the alerts here stay, and those of the chat with them
  for (const l of [[], [{ id: 'x' }], 'x', null]) {
    const f = unpack(fileOf({ 'sl:theme': 'light', 'sl:alerts': l }));
    assert.ok(!('sl:alerts' in f.keys) && f.alerts === 0, JSON.stringify(l));
  }
  const one = unpack(
    fileOf({ 'sl:alerts': [{ id: 'n', k: 'hyperliquid:BTC', metric: 'price', op: 'above', value: 1 }] }),
  );
  assert.equal(one.alerts, 1);
  // the choices of the pages go in one by one
  assert.deepEqual(
    JSON.parse(taken({ 'sl:ui': '{"stu":"wk","plan":{"lev":5,"h":8}}' }, { 'sl:ui': '{"plan":{"h":24}}' })['sl:ui']),
    { stu: 'wk', plan: { lev: 5, h: 24 } },
  );
  assert.equal(taken({ 'sl:ui': '{broken' }, { 'sl:ui': '{"stu":"wk"}' })['sl:ui'], '{"stu":"wk"}');
});
test('what stands inside a setting is checked too, in a file and in what the page kept', () => {
  const odd = {
      plan: { usd: null, h: 3, lev: '10', long: true },
      ps: { list: 'missing', view: 'assets', base: '<b>' },
      map: { color: 'constructor', size: 'oi' },
      csort: { key: 'constructor', dir: 1 },
      ksort: { key: 'oi', dir: 7 },
      tape: 4,
      fh: '72',
      myFee: -1,
      vsort: { key: 'oi', dir: -1 },
    },
    right = { plan: { long: true }, ps: { view: 'assets' }, map: { size: 'oi' }, vsort: { key: 'oi', dir: -1 } };
  assert.deepEqual(JSON.parse(unpack(fileOf({ 'sl:ui': odd })).keys['sl:ui']), right);
  assert.deepEqual(soundUI({ ...odd, later: [1] }), { ...right, later: [1] });
  for (const v of [null, 4, 'x', []]) assert.deepEqual(soundUI(v), {});
  const p = unpack(
    fileOf({ 'sl:prefs': { sort: 4, cat: {}, win: 7, kind: 'spot' }, 'sl:layers': { heat: 'x', hours: false } }),
  );
  assert.equal(p.keys['sl:prefs'], '{"kind":"spot"}');
  assert.equal(p.keys['sl:layers'], '{"hours":false}');
});
test('the list of what can be chosen is the one of the pages', async () => {
  const at = (f) => readFile(new URL(`../public/${f}`, import.meta.url), 'utf8'),
    html = await at('index.html'),
    ui = (o) => JSON.parse(unpack(fileOf({ 'sl:ui': { low: 'news', ...o } })).keys['sl:ui']),
    choices = (id, a = 'v') =>
      [
        ...html
          .split(`id="${id}"`)[1]
          .split('</div>')[0]
          .matchAll(new RegExp(`data-${a}="([^"]*)"`, 'g')),
      ].map((m) => m[1]);
  for (const [id, a, of] of [
    ['psList', 'v', (v) => ({ ps: { list: v } })],
    ['psView', 'v', (v) => ({ ps: { view: v } })],
    ['psGroup', 'v', (v) => ({ ps: { group: v } })],
    ['mapColor', 'v', (v) => ({ map: { color: v } })],
    ['mapGrp', 'v', (v) => ({ map: { grp: v } })],
    ['mapSize', 'v', (v) => ({ map: { size: v } })],
    ['mapGroup', 'v', (v) => ({ map: { group: v } })],
    ['mapScale', 'v', (v) => ({ map: { scale: v } })],
    ['mxMetric', 'v', (v) => ({ mx2: v })],
    ['mxHold', 'v', (v) => ({ mxHold: +v })],
    ['mxKind', 'v', (v) => ({ mxKind: v })],
    ['tapeSide', 'side', (v) => ({ tape: { side: v } })],
    ['tapeMin', 'min', (v) => ({ tape: { min: +v } })],
    ['carryMin', 'min', (v) => ({ carryMin: v })],
    ['fhSpan', 'h', (v) => ({ fh: +v })],
    ['rsDays', 'd', (v) => ({ rsd: +v })],
    ['stkMode', 'm', (v) => ({ stu: v })],
    ['whGroup', 'v', (v) => ({ when: { group: v } })],
  ]) {
    const l = choices(id, a);
    assert.ok(l.length > 1, id);
    for (const v of l) assert.deepEqual(ui(of(v)), { low: 'news', ...of(v) }, `${id}: ${v}`);
  }
  // a choice a page keeps and settingsfile.js does not know would be lost in a file: it has to be added to UI there
  const known = (await at('settingsfile.js')).split('const UI = {')[1].split('\n};')[0];
  for (const f of [
    'app.js',
    'coinbook.js',
    'compare.js',
    'deep.js',
    'dexs.js',
    'funding.js',
    'mywallets.js',
    'positions.js',
    'signalpage.js',
    'spot.js',
    'when.js',
  ])
    for (const [, k = '', by] of (await at(f)).matchAll(/keepUI\('(\w+)'|, '(\w+sort)', /g))
      assert.ok(new RegExp(`^  ${k || by}:`, 'm').test(known), `${f}: ${k || by}`);
  const tfs = (await at('chart.js')).match(/TFS = \[([^\]]*)\]/)[1].match(/\w+/g);
  for (const tf of tfs) assert.equal(unpack(fileOf({ 'sl:tf': tf })).keys?.['sl:tf'], tf);
  assert.ok(unpack(fileOf({ 'sl:tf': '77m' })).why);
});
test('a drawn line is one price, or two ends of four figures, and there is a limit to them', async () => {
  const tl = (l) => unpack(fileOf({ 'sl:theme': 'dark', 'tl:hyperliquid:BTC': l })).keys['tl:hyperliquid:BTC'],
    hl = (l) => unpack(fileOf({ 'sl:theme': 'dark', 'hl:hyperliquid:BTC': l })).keys['hl:hyperliquid:BTC'];
  assert.equal(tl([1]), undefined);
  assert.equal(tl([[1, 2, 3]]), undefined);
  assert.equal(tl([1, [1, 2, 3, 4], [1, 2, 3, '4'], [1, 2, 3, null], [1, 2, 3, 4, 5]]), '[[1,2,3,4]]');
  assert.equal(hl([[1, 2, 3, 4], 0, -5, '7', 7]), '[7]');
  assert.equal(JSON.parse(hl(Array(5000).fill(7))).length, 200);
  assert.equal(JSON.parse(tl(Array(5000).fill([1, 2, 3, 4]))).length, 200);
  // the chart reads what is kept through the same two
  const chart = await readFile(new URL('../public/chart.js', import.meta.url), 'utf8');
  assert.equal(chart.match(/stored\([th]key\(\)/g).length, 2);
  assert.match(chart, /stored\(hkey\(\), \[\]\)\.filter\(isLevel\)/);
  assert.match(chart, /stored\(tkey\(\), \[\]\)\.filter\(isTrend\)/);
});
test('a named layout opens its first chart on every DEX when it was kept so', async () => {
  const all = { k: 'hyperliquid:BTC', tf: '1h', all: true },
    [x] = withOne([], 'Everything', [all, { k: 'hyperliquid:ETH', tf: '4h' }]);
  assert.equal(x.p[0].all, true);
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8'),
    body = app.match(/function putLayout\(x\) \{[\s\S]*?\n\}/)[0],
    went = [],
    put = (view) =>
      new Function(
        'x',
        'S',
        'tv',
        'localStorage',
        'destroyPanes',
        'closeMenus',
        'setPanes',
        'openChart',
        `${body}; putLayout(x)`,
      )(
        x,
        { view },
        {},
        { setItem() {}, removeItem() {} },
        () => {},
        () => {},
        () => went.push('panes'),
        (...a) => went.push(a),
      );
  put('markets');
  put('chart');
  assert.deepEqual(went, [['hyperliquid:BTC', true], 'panes']);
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
