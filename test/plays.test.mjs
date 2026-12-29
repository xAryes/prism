// The checks of tools/qa that play a bad day on made-up DEXs: each runs in a process and a folder of its own, all at once, with no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const run = (file, ...args) =>
  new Promise((done) => {
    const p = spawn(process.execPath, [fileURLToPath(new URL(`../tools/qa/${file}`, import.meta.url)), ...args]);
    let said = '';
    p.stdout.on('data', (x) => (said += x));
    p.stderr.on('data', (x) => (said += x));
    p.on('close', (code) => done({ code, said }));
  });
test('bad days', { concurrency: true }, async (t) => {
  const plays = [
    ['a connection cut without a word: the reader opens a new one', 'deadline.mjs'],
    ['a DEX that says "wait two seconds" is left alone for two seconds', 'refused.mjs'],
    ['a DEX late after a start does not read as positions closing', 'late.mjs'],
    ['the same on the first start, when nothing is known of the past', 'late.mjs', 'first'],
    ['a machine that sleeps: no change is worked out from prices of before', 'sleep.mjs'],
    ['markets that open and close', 'roster.mjs'],
  ];
  // Node 22 does not wait for them by itself
  await Promise.all(
    plays.map(([what, ...args]) =>
      t.test(what, { timeout: 60_000 }, async () => {
        const { code, said } = await run(...args);
        assert.equal(code, 0, said);
      }),
    ),
  );
});
