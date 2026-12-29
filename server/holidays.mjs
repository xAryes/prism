// The days Wall Street and the CME are shut, by the exchanges' own rules. The published calendar (sessions.mjs) stops at the end of a year:
// what it does not reach yet is written here in its own shape, so a holiday is never shown as a working day.
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10),
  wdOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
const step = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Easter Sunday (Gregorian calendar) */
function easter(y) {
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100,
    d = b >> 2,
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = c >> 2,
    k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  return iso(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
/** A year of New York dates: { shut: Map(date → name), early: the days that end at 13:00, full: those when the CME is shut too } */
export function holidays(y) {
  const nth = (m, wd, n) => {
    const f = new Date(Date.UTC(y, m, 1)).getUTCDay();
    return iso(y, m, 1 + ((wd - f + 7) % 7) + 7 * (n - 1));
  };
  const last = (m, wd) => {
    const e = new Date(Date.UTC(y, m + 1, 0));
    return iso(y, m, e.getUTCDate() - ((e.getUTCDay() - wd + 7) % 7));
  };
  const near = (m, d) => {
    const x = iso(y, m, d),
      w = wdOf(x);
    return w === 6 ? step(x, -1) : w === 0 ? step(x, 1) : x;
  }; // on a Saturday it is taken on the Friday, on a Sunday on the Monday
  const good = step(easter(y), -2),
    xmas = near(11, 25),
    thanks = nth(10, 4, 4),
    ny = iso(y, 0, 1);
  const shut = new Map([
    [nth(0, 1, 3), 'Martin Luther King Jr. Day'],
    [nth(1, 1, 3), 'Presidents’ Day'],
    [good, 'Good Friday'],
    [last(4, 1), 'Memorial Day'],
    [near(5, 19), 'Juneteenth'],
    [near(6, 4), 'Independence Day'],
    [nth(8, 1, 1), 'Labor Day'],
    [thanks, 'Thanksgiving'],
    [xmas, 'Christmas'],
  ]);
  const full = new Set([good, xmas]);
  if (wdOf(ny) !== 6) {
    const x = near(0, 1);
    shut.set(x, 'New Year’s Day');
    full.add(x);
  } // New Year's Day on a Saturday is not made up for
  const early = [step(thanks, 1), iso(y, 11, 24), iso(y, 6, 3)].filter(
    (d) => ![0, 6].includes(wdOf(d)) && !shut.has(d),
  );
  return { shut, early, full };
}
const on = (start, end) => ({ start: `${start}:00`, end: `${end}:00` }),
  ALL = [on('00:00', '12:00'), on('12:00', '00:00')];
const NIGHT = on('00:00', '04:00'),
  PRE = [on('04:00', '09:30')];
/** Adds to a published calendar the holidays after its last one, three years ahead. kind: 'us' (shares) or 'cme' (metals, energy) */
export function fillHolidays(cal, kind, from) {
  const o = (cal.date_overrides ||= {}),
    end = from || Object.keys(o).sort().at(-1) || new Date().toISOString().slice(0, 10),
    put = (d, v) => {
      if (d > end) o[d] = v;
    };
  for (let y = +end.slice(0, 4); y < +end.slice(0, 4) + 3; y++) {
    const { shut, early, full } = holidays(y),
      fri = (d) => wdOf(d) === 5;
    for (const d of shut.keys()) {
      const eve = step(d, -1);
      if (kind === 'us') {
        if (![0, 6].includes(wdOf(eve)))
          put(eve, {
            CASH_SESSION: [on('09:30', '16:00')],
            INTERNAL: [on('20:00', '00:00')],
            OVERNIGHT: [NIGHT],
            POST_MARKET: [on('16:00', '20:00')],
            PRE_MARKET: PRE,
          });
        else put(eve, { INTERNAL: ALL });
        put(d, fri(d) ? { INTERNAL: ALL } : { INTERNAL: [on('00:00', '20:00')], OVERNIGHT: [on('20:00', '00:00')] });
      } else if (full.has(d)) {
        if (![0, 6].includes(wdOf(eve)))
          put(eve, { active_hours: [on('00:00', '17:00')], inactive_hours: [on('17:00', '00:00')] });
        else put(eve, { active_hours: [], inactive_hours: ALL });
        put(
          d,
          fri(d)
            ? { active_hours: [], inactive_hours: ALL }
            : { active_hours: [on('18:00', '00:00')], inactive_hours: [on('00:00', '18:00')] },
        );
      } else
        put(
          d,
          fri(d)
            ? { active_hours: [on('00:00', '13:00')], inactive_hours: [on('13:00', '00:00')] }
            : { active_hours: [on('00:00', '14:30'), on('18:00', '00:00')], inactive_hours: [on('14:30', '18:00')] },
        );
    }
    for (const d of early) {
      if (kind === 'us')
        put(d, {
          CASH_SESSION: [on('09:30', '13:00')],
          INTERNAL: [on('13:00', '00:00')],
          OVERNIGHT: [NIGHT],
          PRE_MARKET: PRE,
        });
      else if (!/-07-/.test(d)) {
        const t = /-12-/.test(d) ? '13:45' : '14:45';
        put(d, { active_hours: [on('00:00', t)], inactive_hours: [on(t, '00:00')] });
      }
    }
  }
  return cal;
}
