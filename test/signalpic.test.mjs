// The pictures of the signals: they fit whatever width they are given, they leave no hour out in silence, and what they are about is always in them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apart, cut, few, hourly, seat } from '../public/pics.js';
import { openPic, pictureOf, sincePic } from '../public/signalpic.js';

const H = 3600,
  now = 1_798_470_000, // 28 Dec 2026, 15:00 UTC
  week = Array.from({ length: 168 }, (_, i) => ({ t: now - (167 - i) * H, v: Math.sin(i / 9) / 1000 }));

test('bars fit the width they have, from a phone to a wide screen, and the last one is now', () => {
  for (const W of [180, 255, 360, 520, 700, 980, 1400]) {
    const c = cut(week, W, { many: 'mean', live: true });
    assert.ok(c.step * c.F.length <= W, `${W} px: ${c.step * c.F.length}`);
    assert.ok(c.step >= 9, `${W} px: bars of ${c.step} px`);
    assert.equal(c.F.at(-1).v, week.at(-1).v);
    assert.equal(c.F.at(-1).to, now + H);
    assert.equal(
      c.F.reduce((a, f) => a + f.n, 0),
      168,
    );
  }
});

test('hours are put together by the clock, so a day starts where a bar starts', () => {
  const c = cut(week, 520, { many: 'mean' });
  assert.ok(c.by > 1);
  for (const f of c.F.slice(1)) assert.equal((f.from / H) % c.by, 0);
});

test('an hour nobody read stays empty', () => {
  const pts = [
    [now - 5 * H, 100, 10],
    [now - 4 * H, 110, 11],
    [now + 1200, 150, 15],
  ];
  assert.deepEqual(
    hourly(pts, (x) => x[2]).map((x) => x.v),
    [10, 11, null, null, null, 15],
  );
  assert.deepEqual(hourly([]), []);
});

test('open interest: in coins when all of it is known in coins, and against the reading a day before', () => {
  const pts = Array.from({ length: 40 }, (_, i) => [now - (39 - i) * H, 1000 + i, 10 + i]),
    p = openPic({ on: 'A', pts }, { unit: 'X' });
  assert.equal(p.is, 49);
  assert.equal(p.was, 25);
  assert.match(p.guides[0].says, /^a day ago/);
  const q = openPic({ on: 'A', pts: pts.map((x, i) => (i ? x : [x[0], x[1], null])) }, { unit: 'X' });
  assert.equal(q.is, 1039, 'one reading without coins: all of them in dollars');
  const late = openPic({ on: 'A', pts: pts.filter((x) => Math.abs(x[0] - now + 24 * H) > 5 * H) }, { unit: 'X' });
  assert.match(late.guides[0].says, /^(18|30) h ago/, 'nobody read it a day ago');
});

test('open interest against a day ago: a quiet market looks quiet, an hour nobody read stays empty', () => {
  const pts = Array.from({ length: 40 }, (_, i) => [now - (39 - i) * H, 1000, 100 + (i === 20 ? 0.5 : 0)]).filter(
      (_, i) => i !== 30,
    ),
    p = sincePic({ on: 'A', pts }, { unit: 'X' });
  assert.equal(p.least, 0.01);
  assert.equal(p.list.find((x) => x.t === Math.floor((now - 9 * H) / H) * H).v, null);
  assert.ok(Math.max(...p.list.map((x) => Math.abs(x.v || 0))) < 0.006);
});

test('the DEXs a signal is about are never the ones left out', () => {
  const l = Array.from({ length: 14 }, (_, i) => ({ k: i, on: i === 6 || i === 7 })),
    f = few(l, 5);
  assert.equal(f.length, 5);
  assert.deepEqual(
    f.map((x) => x.k),
    [0, 1, 6, 7, 13],
  );
  assert.equal(few(l, 20).length, 14);
});

test('labels in a column do not cover each other nor leave it', () => {
  const l = apart([{ y: 50 }, { y: 52 }, { y: 53 }, { y: 198 }], 15, 8, 192),
    y = l.map((x) => x.y).sort((a, b) => a - b);
  for (let i = 1; i < y.length; i++) assert.ok(y[i] - y[i - 1] > 14.5, y.join(' '));
  assert.ok(y[0] >= 7.5 && y.at(-1) <= 192.5);
  // too high and too low at once: each comes back in, one does not push the other out
  assert.deepEqual(
    apart([{ y: 2 }, { y: 199 }], 15, 8, 192).map((x) => x.y),
    [8, 192],
  );
});

test('funding: longs above, shorts below, the figure of now beside the last bar', () => {
  const s = { kind: 'fund', base: 'X', value: -0.0004, title: 'X shorts pay' },
    P = { hours: week.map((x) => [x.t, 100, 1]), fund: week.map((x) => x.v) },
    p = pictureOf(s, { P, c: { fr: { lo: -0.0001, hi: 0.0002 } }, now: 100, pays: -0.0005 });
  assert.equal(p.list.at(-1).v, -0.0005);
  assert.match(p.ends[0].says, /^now −0\.05/);
  assert.equal(p.ends[0].ink, '--pay-s');
  const S = seat(p, 640, 220);
  assert.ok(S.wide <= 640);
  assert.ok(S.words.some((w) => w.t === 'usual'));
  for (const w of S.words) assert.ok(w.x >= 0 && w.x <= 640 && w.y >= 0 && w.y <= 220, `${w.t} at ${w.x}, ${w.y}`);
});

test('nothing is drawn while what the picture needs is not there', () => {
  for (const kind of ['fund', 'busy', 'oi', 'burst', 'edge', 'lean', 'rsi', 'move'])
    assert.equal(pictureOf({ kind, base: 'X', value: 1, title: '' }, { P: null }), null, kind);
});
