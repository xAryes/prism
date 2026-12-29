// Every script is one the machine can read: a name declared twice in public/ stops the whole page, and nothing else here would say so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
const ROOT = path.resolve(import.meta.dirname, '..');
const files = ['bin', 'server', 'public', 'tools', 'test'].flatMap((d) =>
  fs
    .readdirSync(path.join(ROOT, d), { recursive: true })
    .filter((f) => /\.m?js$/.test(f))
    .map((f) => path.join(ROOT, d, f)),
);
const says = (f) =>
  new Promise((ok) => {
    let e = '';
    const p = spawn(process.execPath, ['--check', f], { stdio: ['ignore', 'ignore', 'pipe'] });
    p.stderr.on('data', (d) => (e += d));
    p.on('close', (code) => ok(code ? e.split('\n').slice(0, 5).join('\n') : ''));
  });
test('every script can be read', async () => {
  assert.ok(files.length > 80, `${files.length} files`);
  const rest = [...files],
    bad = [];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let f; (f = rest.pop());) {
        const e = await says(f);
        if (e) bad.push(e);
      }
    }),
  );
  assert.deepEqual(bad, []);
});
