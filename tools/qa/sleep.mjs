// The machine sleeps and wakes: no figure may be worked out from prices of before. A made-up clock and a made-up price, no network.
//   node tools/qa/sleep.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.PRISM_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'prism-sleep-'));
let T = Math.floor(Date.now() / 3600_000) * 3600_000 + 1200_000;
Date.now = () => T;
const S = await import('../../server/store.mjs');
let bad = 0;
const at = (t) => 100 + 10 * Math.sin(t / 9000) + 0.4 * Math.sin(t / 700),
  now = () => T / 1000; // what one coin is worth at second t
const eq = (name, got, want, tol = 0.0006) => {
  const ok = want === null ? got == null : got != null && Math.abs(got - want) <= tol;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got}${ok ? '' : ` instead of ${want}`}`);
};
const DAY = 0.0125; // the day is read between hourly closes: they do not see the 73-minute ripple of the made-up price, one percent of it at most
const move = (s) => at(now()) / at(now() - s) - 1,
  who = { base: 'ZZZ', mult: 1 };
const candles = (step, n) =>
  Array.from({ length: n }, (_, i) => {
    const t = Math.floor(now() / step) * step - (n - 1 - i) * step;
    return { time: t, open: at(t), close: at(Math.min(now(), t + step - 1)) };
  });
for (const id of ['pacifica', 'phoenix'])
  S.venues.set(id, new S.VenueStatus({ id, covers: { flow: true, book: true } }));
const pac = () => S.upsert('pacifica', 'ZZZ', { mid: at(now()), oi: 5e6 * at(now()) }),
  pho = () => S.upsert('phoenix', 'ZZZ', { mid: at(now()) * 1.0001, oi: 9e6 * at(now()) });
const run = (secs) => {
    for (let s = 0; s < secs; s++) {
      T += 1000;
      pac();
      if (s % 5 === 0) pho();
    }
  },
  asleep = (secs) => {
    T += secs * 1000;
    pac();
    pho();
  };
const M = () => S.markets.get('pacifica:ZZZ'),
  P = () => S.markets.get('phoenix:ZZZ'),
  m = () => S.row(M()),
  p = () => S.row(P());

console.log('\n1. at the start, before any candle');
pac();
pho();
for (const [n, r] of [
  ['Pacifica', m()],
  ['Phoenix', p()],
]) {
  eq(`${n} 5m`, r.ch5, null);
  eq(`${n} 1h`, r.ch1h, null);
  eq(`${n} 24h`, r.ch24, null);
}
S.seedHistory(M(), candles(60, 66), candles(3600, 26));
eq('Pacifica 5m from its candles', m().ch5, move(300));
eq('Pacifica 1h', m().ch1h, move(3600));
eq('Pacifica 24h', m().ch24, move(86400), DAY);
S.seedFromPeers();
eq('Phoenix 1h, lent by Pacifica', p().ch1h, move(3600));
eq('Phoenix still misses its own', +S.holed(P(), true), 1);
eq('and has the whole hour', +S.holed(P()), 0);

console.log('\n2. an hour and a half later');
run(5400);
eq('Pacifica 5m', m().ch5, move(300));
eq('Pacifica 30m', m().ch30, move(1800));
eq('Pacifica 1h', m().ch1h, move(3600));
eq('Pacifica open interest 1h, in contracts: none opened', m().oiCh1h, 0, 0.003);
eq('Phoenix 1h', p().ch1h, move(3600));
eq('Phoenix has its own hour now', +S.holed(P(), true), 0);

console.log('\n3. asleep for 40 minutes');
asleep(2400);
eq('Pacifica 5m', m().ch5, null);
eq('Pacifica 30m', m().ch30, null);
eq('Pacifica 1h: read before the sleep', m().ch1h, move(3600));
eq('Phoenix 5m', p().ch5, null);
eq('Phoenix 1h', p().ch1h, move(3600));
eq('the line of the hour is not drawn', S.sparks(M()).s1h.length, 0);
run(330);
eq('five minutes later, Pacifica 5m', m().ch5, move(300));
eq('Pacifica 30m', m().ch30, null);
S.seedHistory(P(), candles(60, 66), null);
S.seedFromPeers();
eq('Phoenix filled from its own candles: no hole left', +S.holed(P(), true), 0);
eq('Pacifica 30m, lent', m().ch30, move(1800));
S.seedHistory(M(), candles(60, 66), null);
eq('Pacifica 30m, its own candles', m().ch30, move(1800));
eq('nothing lent is left', M().hist.filter((x) => x[2]).length, 0);
eq('the line of the hour is back', +(S.sparks(M()).s1h.length > 50), 1);

console.log('\n4. a whole night');
asleep(9 * 3600);
for (const [n, r] of [
  ['Pacifica', m()],
  ['Phoenix', p()],
]) {
  eq(`${n} 5m`, r.ch5, null);
  eq(`${n} 1h`, r.ch1h, null);
}
eq('Pacifica open interest 1h', m().oiCh1h, null);
eq('the day misses hours', +S.dayHoled(M()), 1);
S.seedHistory(M(), candles(60, 66), candles(3600, 26));
S.seedFromPeers();
eq('Pacifica 1h', m().ch1h, move(3600));
eq('Pacifica 24h', m().ch24, move(86400), DAY);
eq('Phoenix 5m', p().ch5, move(300));
eq('Phoenix 1h', p().ch1h, move(3600));

console.log('\n5. a night without anybody to read the candles: the price of 24 hours ago fell in it');
asleep(3 * 3600);
run(120);
T += 22 * 3600_000;
pac();
T += 61_000;
pac();
eq('Pacifica 24h', m().ch24, null);
console.log(bad ? `\n${bad} FAILED` : '\nall ok');
process.exit(bad ? 1 : 0);
