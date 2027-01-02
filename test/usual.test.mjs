// What is said to be usual, high or low: each figure is set against the asset's own month, and nothing is said while that month is not known.
import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usualOf, daysOf, wholeMonth, dayVols, readOf, whenOf, sameSide } from '../server/usual.mjs';
import { callTime, nextRound } from '../server/stockstudies.mjs';
import { headline, band, wordX, readCell, paying, sents } from '../public/insight.js';
import { middle } from '../public/format.js';
import { payHead, seatPay } from '../public/payers.js';
import { nought } from '../public/stocks.js';

const H = 3600,
  now = Math.floor(Date.now() / 1000 / H) * H;
let n = 0;
/** A market with its hours, [start, price, dollars traded], oldest first. days: how many · vol(d): dollars traded each hour of day d, 0 being the day that has just ended */
const market = (days, vol = () => 10, px = () => 100) => ({
  k: `test:${n++}`,
  venue: 'hyperliquid',
  x: 1,
  mid: 100,
  oi: 1e6,
  hours: Array.from({ length: days * 24 }, (_, i) => {
    const h = days * 24 - i,
      d = Math.floor((h - 1) / 24);
    return [now - h * H, px(d), vol(d)];
  }),
});

test('a day of half the usual volume is said to be low', () => {
  const u = usualOf([market(31, (d) => (d === 0 ? 5 : 10))], 100, 0.01);
  assert.equal(u.volX, 0.5);
  assert.equal(u.volP, 0);
  assert.equal(wordX(u.volX), 'low');
});
test('the days a signal shows are those its figure was worked out from', () => {
  const m = [market(31, (d) => (d === 0 ? 260 : 10))],
    { days, usual } = daysOf(m);
  assert.equal(days.length, 30);
  assert.deepEqual(days.at(-1), [now, 6240]);
  assert.equal(usual, 240);
  assert.equal(days.at(-1)[1] / usual, usualOf(m, 100, 0.01).volX);
  assert.equal(daysOf([market(9)]), null);
});
test('under ten days of hours, nothing is said to be usual', () => {
  assert.equal(usualOf([market(9)], 100, 0.01), null);
  assert.equal(usualOf([{ k: 'test:new', oi: 1e6, hours: [] }], 100, 0.01), null);
});
test('the volume of all the assets is counted over whole months only', () => {
  const whole = market(31, (d) => (d === 0 ? 20 : 10)),
    short = market(12, () => 1000);
  assert.ok(wholeMonth(whole));
  assert.equal(wholeMonth(short), null);
  const v = dayVols([whole, short]);
  assert.equal(v[0], 480);
  assert.equal(v[1], 240);
  assert.deepEqual(dayVols([short]), []);
});
test('who moves the price: from how far it went and how positions changed', () => {
  const read = (ch, held, h) => readOf(ch, held, 0.03, h).read;
  assert.equal(read(0.05, 0.1), 'longs-in');
  assert.equal(read(0.05, -0.1), 'shorts-out');
  assert.equal(read(-0.05, 0.1), 'shorts-in');
  assert.equal(read(-0.05, -0.1), 'longs-out');
  assert.equal(read(0.05, 0.001), 'same');
  assert.equal(read(0.001, 0.2), 'more');
  assert.equal(read(0.001, -0.2), 'fewer');
  assert.equal(read(0.001, 0.001), 'quiet');
  assert.equal(readCell({ read: null }), '<span class="nil">--</span>');
});
test('the sentence of the first page says nothing of a volume it cannot judge yet', () => {
  const s = { up: { n: 100, up: 4 } };
  assert.equal(headline(s)[0], 'Almost every coin falls.');
  assert.equal(headline({ ...s, vol: { x: 0.4, p: 0.05, n: 28 } })[0], 'Almost every coin falls on low volume.');
  assert.equal(headline({ ...s, vol: { x: 1, p: 0.5, n: 28 } })[0], 'Almost every coin falls.');
  assert.equal(headline({}), null);
});
test('the words about funding are about the side the figure shows', () => {
  const q = { now: 2e-6, p: 0.5, lo: 0, mid: 2e-6, hi: 4e-6, h: 504 },
    page = (state, fund) =>
      band(
        state && { up: { n: 10, up: 5 }, fund: q },
        { n: 5, base: 5, vol24: 1, oi: 1, fund },
        { spark: () => '', per: '/h', liq: false },
      );
  assert.match(page(true, -3e-6), /\+0.0002%<small>.*longs pay as usual/);
  assert.match(page(false, -3e-6), /−0.0003%<small>.*−2.6% a year/);
  assert.doesNotMatch(page(false, -3e-6), /ongs pay/);
});
test('a rate is not said to be high when the DEXs whose hours are kept pay the other way', () => {
  const q = { p: 0.91, now: 5.8e-5, mid: 6e-6 };
  assert.equal(sameSide(q, 4e-5), q);
  assert.equal(sameSide(q, -8e-5), null);
  assert.equal(sameSide({ ...q, now: -2e-5 }, -8e-5).p, 0.91);
  assert.equal(sameSide(null, -8e-5), null);
});
test('one small asset that pays a hundred times more does not turn the rate of the whole market', () => {
  const l = [
    [1e-5, 2e9],
    [1.2e-5, 1e9],
    [-2e-3, 15e6],
    [2e-5, 3e8],
  ];
  assert.ok(l.reduce((s, x) => s + x[0] * x[1], 0) / l.reduce((s, x) => s + x[1], 0) < 5e-6);
  assert.equal(middle(l), 1e-5);
  assert.equal(middle([...l, [null, 1e12], [3, 0]]), 1e-5);
  assert.equal(middle([]), null);
});
test('a week is cut at the midnights of whoever reads it', () => {
  let px = 100,
    turn = 0;
  // still but for one hour a week, Sunday 20:00 UTC, which is already Monday seven hours ahead
  const hours = Array.from({ length: 35 * 24 }, (_, i) => {
    const t = now - (35 * 24 - i) * H,
      d = new Date(t * 1000);
    if (d.getUTCDay() === 0 && d.getUTCHours() === 20) px *= turn++ % 2 ? 1 / 1.05 : 1.05;
    return [t, px * (i % 2 ? 1.001 : 1), 10];
  });
  const ms = [{ k: 'test:week', venue: 'hyperliquid', x: 1, mid: 100, oi: 1e6, hours }],
    most = (l) => l.indexOf(l.reduce((a, b) => (b.size > a.size ? b : a))),
    w = whenOf(ms, 7);
  assert.equal(most(w.week), 0);
  assert.equal(most(w.local), 1);
  assert.equal(whenOf(ms).local, undefined);
});
test('a weekend call is read the evening before the open, when shares begin to trade again overnight', () => {
  const when = (open) => new Date(callTime(open) * 1000).toISOString().slice(0, 16);
  assert.equal(when('2026-12-28'), '2026-12-28T01:00'); // Sunday 20:00 in New York, in winter
  assert.equal(when('2026-07-06'), '2026-07-06T00:00'); // and in summer
  assert.equal(when('2027-01-19'), '2027-01-19T01:00'); // the Monday was a holiday: that evening
  assert.equal(when('2027-03-15'), '2027-03-15T00:00'); // the clocks changed that Sunday
});
test('the open of the week is asked for each hour from the evening of New York until it is there', () => {
  const at = (iso) => Date.parse(iso),
    left = (iso, mon) => nextRound(at(iso), { at: at(iso), weekends: mon ? [{ mon }] : [] }) / 3600_000;
  assert.equal(left('2026-12-28T15:00:00Z', '2026-12-21'), 6); // Monday morning: too early
  assert.equal(left('2026-12-28T23:00:00Z', '2026-12-21'), 1); // Monday evening, not counted yet
  assert.equal(left('2026-12-28T23:00:00Z', '2026-12-28'), 6); // counted
  assert.equal(left('2026-12-27T23:00:00Z', '2026-12-21'), 6); // Sunday: nothing opened
  assert.equal(left('2027-01-19T23:00:00Z', '2027-01-11'), 1); // the Monday was a holiday, the open came on Tuesday
  assert.equal(left('2027-01-19T23:00:00Z', '2027-01-19'), 6);
});
test('the image of the Funding page says first what its longest bar says', () => {
  const l = [
      { base: 'GPRO', fund: 4.8e-4 },
      { base: 'BTC', fund: 1.1e-5 },
      { base: 'KORU', fund: -2.143e-3 },
    ],
    said = 'Longs pay about as usual';
  assert.deepEqual(payHead(l, said), ['KORU shorts pay $514 a day on $10,000', 'overall, longs pay about as usual']);
  assert.equal(payHead(l.slice(0, 2), said)[0], 'GPRO longs pay $115 a day on $10,000');
  assert.deepEqual(payHead(l.slice(1, 2), said), [said, null]);
});
test('the words of a side of the Funding picture never cover a name of the other side', () => {
  // from the longs that pay the most to the shorts that do, as on 29 December and turned the other way round
  const day = [114, 13, 3, 2.9, 2.6, 2.4, 1.7, 0.08, -1, -2.6, -3.5, -30, -41],
    sets = [
      day,
      day.map((v) => -v).reverse(),
      day.slice(0, 8),
      day.slice(8),
      [114, -1],
      [1, -114],
      [5, 4, 3, -3, -4, -5],
    ];
  let said = 0;
  for (const s of sets)
    for (const W of [360, 460, 820, 1100])
      for (const H of [130, 170, 210, 245, 320, 480]) {
        const S = seatPay(
            s.map((v) => ({ fund: v / 24e4 })),
            W,
            H,
            {},
          ),
          where = `${s} in ${W} × ${H}`;
        for (const [k, p] of Object.entries(S.side)) {
          if (!p) continue;
          said++;
          const [l, r] = k === 'up' ? [p.x, p.x + 161] : [p.x - 161, p.x];
          for (const b of S.bars) {
            if (b.down === (k === 'dn')) continue;
            const y = b.down ? S.y0 - S.logo - 24 : S.y0;
            assert.ok(b.x + 20 < l || b.x - 20 > r || y + S.logo + 24 <= p.y + 1 || y >= p.y + 45, `${k}: ${where}`);
          }
        }
        for (const b of S.bars) assert.ok(b.y > 0 && b.y < H, `a bar leaves the picture: ${where}`);
      }
  assert.ok(said > 100);
});
test('a figure written as zero is on neither side', () => {
  assert.deepEqual(['$0.00', '0.0%', '−0.00%', '$0.29', '−0.05%', '$514'].map(nought), [
    true,
    true,
    true,
    false,
    false,
    false,
  ]);
});

test('funding is "usual" only near its middle value: the page prints both figures', () => {
  const q = (now, mid, p = 0.5) => paying({ now: now / 8760, mid: mid / 8760, p });
  assert.equal(q(0.085, 0.087), 'usual');
  assert.equal(q(0.055, 0.087), 'low'); // 5.5% against 8.7% was said "about as usual"
  assert.equal(q(0.102, 0.08), 'high'); // and so was 10.2% against 8.0%
  assert.equal(q(0.09, 0.087, 0.9), 'high'); // its rank still speaks first
  assert.equal(q(0.004, 0.087), 'zero');
});

test('a header’s second line is cut between its sentences, never inside a mark', () => {
  const l = (h) => sents(h).split('</span> <span>').length;
  assert.equal(
    sents('82 of 83 stocks trade below their last close. Crypto stocks fall most: down 4.6%. Over 5 weekends, 66%.'),
    '<span>82 of 83 stocks trade below their last close.</span> <span>Crypto stocks fall most: down 4.6%.</span> <span>Over 5 weekends, 66%.</span>',
  );
  assert.equal(
    l('Bitcoin is down 5.2% in 24 hours, 2.4× its usual move. Across all assets, longs pay 5.4% a year.'),
    2,
  );
  assert.equal(
    sents('They pay <b title="One. Two">5.5% a year. Really</b>, yes. $5M moved.'),
    '<span>They pay <b title="One. Two">5.5% a year. Really</b>, yes.</span> <span>$5M moved.</span>',
  );
  assert.equal(sents('Estimates from Polymarket, 08:18 UTC.'), '<span>Estimates from Polymarket, 08:18 UTC.</span>');
  assert.equal(sents(''), '');
});
