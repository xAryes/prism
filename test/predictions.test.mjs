// The bars of the Predictions page: a figure over each one, and a short line where it stood yesterday.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { since, stand } from '../public/predict.js';

test('the line of yesterday never crosses the figure of a bar', () => {
  let over = 0;
  for (let len = 0; len <= 40; len += 0.13)
    for (let old = 0; old <= 40; old += 0.13) {
      const was = since(len, old);
      if (was == null) continue;
      const foot = stand(len, old, 7) + 0.8; // the figure takes five cells from there
      assert.ok(
        was <= foot || was - 1 >= foot + 4.5,
        `a bar of ${len.toFixed(2)}, ${old.toFixed(2)} yesterday: line at ${was}, figure from ${foot}`,
      );
      if (was > len && foot > was) over++;
    }
  assert.ok(over > 1000, 'it does stand on the line when the line is just over the bar');
});
test('a change too small to be seen draws no line, and the figure stays on its bar', () => {
  assert.equal(since(10, 12), null);
  assert.equal(stand(10, 12, 7), 10);
  assert.equal(since(10, 13), 13);
  assert.equal(stand(10, 13, 7), 13);
  assert.equal(stand(10, 30, 7), 10, 'a line far above leaves room for the figure under it');
});
