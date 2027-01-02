// The class of a page belongs to that page alone. The small mark of a signal took the name of the Stocks page once (.sk), and every figure in italics on Stocks
// became a grey block: nothing failed, the page only looked wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC = path.resolve(import.meta.dirname, '..', 'public'),
  html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'),
  pages = [...html.matchAll(/class="page ([\w-]+)"/g)].map((m) => m[1]),
  // Older than this check, and harmless as they are: marks without anything inside, styled only under a parent of their own. Nothing is to be added here.
  SHARED = {
    ps: 'who pays on Funding, <b class="ps"> and <i class="ps">: styled under .fd-t, .fd-row, .fw and .fdr-v only',
  };

test('nothing a script draws takes the class of a page', () => {
  assert.ok(pages.length >= 10, `${pages.length} pages found in index.html`);
  for (const f of fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.js'))) {
    const s = fs.readFileSync(path.join(PUBLIC, f), 'utf8');
    for (const c of pages.filter((c) => !SHARED[c])) {
      const m = new RegExp(`class=\\\\?["'\`]([\\w -]* )?${c}[ "'\`]`).exec(s);
      assert.ok(!m, `${f} gives "${c}", the class of a page, to something else: ${m?.[0]}`);
    }
  }
});
test('and in the page itself it stands once, on that page', () => {
  for (const c of pages)
    assert.equal([...html.matchAll(new RegExp(`class="([\\w -]* )?${c}( [\\w -]*)?"`, 'g'))].length, 1, c);
});
test('a name two things share is not styled by itself', () => {
  for (const f of fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.css'))) {
    const s = fs.readFileSync(path.join(PUBLIC, f), 'utf8');
    for (const c of Object.keys(SHARED)) {
      const m = new RegExp(`(^|[},])\\s*\\.${c}\\s*(,|\\{| (i|b|span|em|dt|dd|small)\\b)`, 'm').exec(s);
      assert.ok(!m, `${f} styles ".${c}" alone: it is a page and a mark at once`);
    }
  }
});
