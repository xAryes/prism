// Which whole books are asked of a DEX that sends nothing lighter: those a page shows all the time, the others one look at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { looks } from '../server/venues/looks.mjs';

const made = (o = {}) => {
  const on = new Set(),
    n = new Map(),
    L = looks({
      on: (s) => {
        assert.ok(!on.has(s) || o.twice, `${s} asked twice`);
        on.add(s);
        n.set(s, (n.get(s) || 0) + 1);
      },
      off: (s) => {
        assert.ok(on.delete(s), `${s} stopped twice`);
      },
      every: 400,
      grace: 120,
      late: 90,
      ...o,
    });
  L.list(['A', 'B', 'C', 'D']);
  return { on, n, L };
};
test('nobody looks: nothing is asked', async () => {
  const { n, L } = made();
  L.want([], false);
  await wait(450);
  assert.equal(n.size, 0);
  assert.equal(L.came('A'), null);
});
test('the first page: every book once, then the one on screen alone', () => {
  const { on, L } = made();
  L.want(['B'], true);
  assert.deepEqual([...on].sort(), ['A', 'B', 'C', 'D']);
  assert.deepEqual(
    ['A', 'B', 'C', 'D'].map((s) => L.came(s)),
    [false, true, false, false],
  );
  assert.deepEqual([...on], ['B']);
  assert.equal(L.came('A'), null, 'one that comes after its look is nobody’s');
  assert.equal(L.came('B'), true);
});
test('the others are looked at again, each in its turn', async () => {
  const { on, n, L } = made();
  L.want([], true);
  for (const s of [...on]) L.came(s);
  const from = performance.now(),
    past = () => performance.now() - from;
  while (past() < 900) {
    await wait(10);
    assert.ok(on.size <= 2, 'not all at once');
    for (const s of [...on]) L.came(s);
  }
  /* counted against the time that went by: a wait of 10 ms lasts longer on Windows, or on a busy machine */
  const most = 2 + past() / 400;
  for (const s of ['A', 'B', 'C', 'D']) assert.ok(n.get(s) >= 2 && n.get(s) <= most, `${s}: ${n.get(s)}`);
});
test('a book no page shows is followed a little longer, then no more; one that never comes is let go', async () => {
  const { on, L } = made({ every: 60_000 });
  L.want(['A'], true);
  for (const s of ['B', 'C']) L.came(s);
  assert.deepEqual([...on].sort(), ['A', 'D']);
  await wait(100);
  L.want(['A'], true);
  await wait(300);
  assert.deepEqual([...on], []);
});
test('a market looked at when a page opens it is not asked twice', () => {
  const { n, L } = made();
  L.want([], true);
  L.want(['C'], true);
  assert.equal(n.get('C'), 1);
  assert.equal(L.came('C'), true);
});
test('a new connection is told again, and a market that closed is forgotten', () => {
  const { on, n, L } = made({ twice: true });
  L.want(['A', 'B', 'Z'], true);
  assert.ok(!on.has('Z'), 'the DEX does not have it');
  for (const s of ['C', 'D']) L.came(s);
  L.again();
  assert.equal(n.get('A'), 2);
  assert.equal(n.get('C'), 1);
  L.list(['A', 'C', 'D']);
  assert.deepEqual([...on], ['A']);
});
