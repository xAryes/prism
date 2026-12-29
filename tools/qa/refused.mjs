// A venue that says "too many, wait two seconds" must be left alone for two seconds, by charts too: against a server of this machine that starts counting again
// each time it is asked too early. Nothing leaves this machine.      node tools/qa/refused.mjs
import http from 'node:http';
import { getJSON } from '../../server/util.mjs';
let until = 0,
  early = 0,
  asked = 0,
  given = 0;
const WAIT = 2000;
const s = http.createServer((q, r) => {
  const t = Date.now();
  asked++;
  if (t < until) {
    early++;
    until = t + WAIT;
    r.writeHead(429, { 'retry-after': '2' });
    return r.end('{"error":"rate_limited"}');
  }
  if (++given % 6 === 0) {
    until = t + WAIT;
    r.writeHead(429, { 'retry-after': '2' });
    return r.end('{"error":"rate_limited"}');
  }
  r.end('{"ok":true}');
});
await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${s.address().port}`,
  t0 = Date.now();
// what pages ask at once: mostly charts and books, with a little of the background
const jobs = Array.from({ length: 14 }, (_, i) =>
    getJSON(`${at}/${i}`, { prio: i % 5 ? 0 : 2 }).then(
      () => 1,
      () => 0,
    ),
  ),
  got = (await Promise.all(jobs)).reduce((a, x) => a + x, 0),
  secs = (Date.now() - t0) / 1000;
const ok = got === 14 && early <= 4;
console.log(
  `${ok ? '  ok ' : ' BAD '} ${got} of 14 answered in ${secs.toFixed(1)} s, ${asked} asked, ${early} of them too early`,
);
process.exit(ok ? 0 : 1);
