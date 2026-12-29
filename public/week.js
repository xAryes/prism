// The week: what is released and what came out, the days Wall Street is shut, the companies that report. Seven days side by side, or in a column (o.tall): the days
// follow each other and those with nothing are left out. o.local: in the hours of whoever looks; the picture that is shared stays in UTC.
import { esc } from '/format.js';
const DAY = 86400_000,
  FLAG = { USD: 'US', EUR: 'EU', GBP: 'UK', JPY: 'JP', CNY: 'CN', AUD: 'AU', CAD: 'CA', CHF: 'CH', NZD: 'NZ' };
export const flag = (c) => FLAG[c] || esc(c);
const EXPLAIN = [
  [
    /core pce|pce price/i,
    'PCE prices: the Fed’s preferred inflation gauge. Hotter than expected tends to lift the dollar and yields and weigh on stocks and crypto.',
  ],
  [
    /cpi|consumer price/i,
    'Consumer prices: inflation. A hotter print usually lifts that currency and yields; for the US it tends to weigh on stocks and crypto.',
  ],
  [/ppi|producer price/i, 'Producer prices: inflation at the factory gate, often a lead on consumer prices.'],
  [
    /non-?farm|employment change|payroll/i,
    'Jobs added. For the US, the biggest monthly release for the dollar: a strong number pushes rate cuts further away.',
  ],
  [/hourly earnings/i, 'Pay rises. Fast wage growth keeps inflation up and rate cuts away.'],
  [/jolts/i, 'Jobs on offer. Fewer openings point to a cooler labour market and earlier rate cuts.'],
  [
    /unemployment|jobless|claims/i,
    'Labour market. Rising unemployment or claims point to a slowing economy and earlier rate cuts.',
  ],
  [
    /minutes|summary of opinions/i,
    'What the central bankers said to each other at their last meeting. Markets look for hints about the next rate move.',
  ],
  [
    /fomc|federal funds|fed interest|fed chair|powell/i,
    'The Fed. Rate decisions and guidance move every market: dollar, yields, stocks, gold and crypto.',
  ],
  [
    /rate statement|interest rate|cash rate|bank rate|policy rate|refinancing|deposit facility|monetary policy/i,
    'A central bank rate decision. Moves that currency first, then everything priced in it.',
  ],
  [
    /speaks|testifies|press conference/i,
    'A central banker speaking. Markets listen for hints about the next rate move.',
  ],
  [/pmi|ism\b/i, 'Purchasing managers’ survey: above 50 means activity is growing. A surprise moves that currency.'],
  [/gdp/i, 'Economic growth for the quarter. A big surprise moves that currency and stock indices.'],
  [/retail sales|personal spending/i, 'Consumer spending. Strong sales support the currency and push rate cuts out.'],
  [/confidence|sentiment|expectations/i, 'How consumers or businesses feel. Soft data, usually a smaller mover.'],
  [/crude oil/i, 'Oil held in US tanks. A bigger build than expected weighs on the oil price.'],
  [/home sales|building permits|housing starts/i, 'Housing. The part of the economy that feels interest rates first.'],
  [/trade balance|current account/i, 'Exports minus imports. Usually a small mover.'],
];
/** what moves markets first: a high impact, the US before the others, and among those the few that everybody waits for */
export const weight = (e) =>
  (e.impact === 'high' ? 0 : 10) +
  (e.country === 'USD' ? 0 : 4) -
  (/non-?farm (employment|payroll)|^(core )?cpi|pce price|federal funds|fomc (statement|meeting minutes)|rate statement|fed chair/i.test(
    e.title,
  ) && !/adp/i.test(e.title)
    ? 2
    : 0);
const MOVES = {
    USD: ['BTC', 'SP500', 'GOLD'],
    EUR: ['EURUSD'],
    GBP: ['GBPUSD'],
    JPY: ['USDJPY'],
    AUD: ['AUDUSD'],
    CAD: ['USDCAD'],
    CHF: ['USDCHF'],
    NZD: ['NZDUSD'],
    CNY: ['BTC', 'AUDUSD'],
  },
  OIL = /crude oil/i;
/** the assets a release tends to move */
export const movesOf = (e) => (OIL.test(e.title) ? ['WTIOIL', 'BRENTOIL'] : MOVES[e.country] || []);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const midnight = (t) => Math.floor(t / DAY) * DAY,
  iso = (t) => new Date(t).toISOString().slice(0, 10),
  hour = (t) => new Date(t).toISOString().slice(11, 16),
  dm = (t) => {
    const d = new Date(t);
    return `${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
  };
const key = (e) => `${e.t}|${e.country}|${e.title}`,
  BARS = '<i></i><i></i><i></i>';

const two = (n) => String(n).padStart(2, '0');
/** host: { grid, nav, read, sub }. o: { esc, dur, logo(base), has(base), open(base), icon(name), tall, local } */
export function createWeek(host, o) {
  const N = o.tall ? 14 : 7; // a column has the room for two weeks
  const T = o.local
    ? {
        day: (t, i = 0) => {
          const d = new Date(t);
          return +new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
        },
        iso: (t) => {
          const d = new Date(t);
          return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
        },
        hour: (t) => {
          const d = new Date(t);
          return `${two(d.getHours())}:${two(d.getMinutes())}`;
        },
        wd: (t) => new Date(t).getDay(),
        date: (t) => new Date(t).getDate(),
        dm: (t) => {
          const d = new Date(t);
          return `${d.getDate()} ${MO[d.getMonth()]}`;
        },
      }
    : {
        day: (t, i = 0) => midnight(t) + i * DAY,
        iso,
        hour,
        wd: (t) => new Date(t).getUTCDay(),
        date: (t) => new Date(t).getUTCDate(),
        dm,
      };
  const st = { ev: [], notes: [], reports: [], page: 0, open: null, all: false, sig: '' },
    { esc, dur } = o;
  const said = (e) =>
    [
      e.forecast && `<span>exp <b>${esc(e.forecast)}</b></span>`,
      e.previous && `<span>last <b>${esc(e.previous)}</b></span>`,
    ]
      .filter(Boolean)
      .join('');
  // one release with two figures: the source does not name them
  const pair = (v) =>
    / and /.test(v || '')
      ? ' data-tip="Two figures for one release: over a year, and over a month or a quarter.&#10;The source does not say which is which. The larger is nearly always the year’s"'
      : '';
  const nums = (e, now) =>
    e.actual
      ? `<span class="wk-v"><b>${esc(e.actual)}</b>${e.forecast ? `<i>exp ${esc(e.forecast)}</i>` : ''}</span>`
      : e.forecast
        ? `<span class="wk-v"><i>exp ${esc(e.forecast)}</i></span>`
        : e.previous && e.t > now
          ? `<span class="wk-v"${pair(e.previous)}><i>last ${esc(e.previous)}</i></span>`
          : '';
  function row(e, now, next) {
    const k = key(e);
    return `<button type="button" class="wk-e${e.t < now ? ' past' : ''}${e === next ? ' next' : ''}${st.open === k ? ' on' : ''}" data-e="${esc(k)}" aria-expanded="${st.open === k}"><span class="t">${T.hour(e.t)}</span><span class="imp ${esc(e.impact)}" aria-label="${esc(e.impact)} impact">${BARS}</span><span class="c">${flag(e.country)}</span><b class="ti">${esc(e.title)}</b>${nums(e, now)}</button>`;
  }
  function draw() {
    const now = Date.now(),
      d0 = T.day(now),
      from = T.day(now, st.page * N),
      next = st.ev.find((e) => e.t > now && e.impact === 'high') || st.ev.find((e) => e.t > now),
      wide = !o.tall && matchMedia('(min-width: 1101px)').matches,
      weekOf = (e) => Math.floor(Math.round((T.day(e.t) - d0) / DAY) / N);
    const lo = Math.min(0, ...st.ev.map(weekOf)),
      hi = Math.max(0, ...st.ev.map(weekOf));
    if (st.page < lo || st.page > hi) {
      st.page = 0;
      return draw();
    }
    let most = 0;
    const cols = Array.from({ length: N }, (_, i) => {
      const t = T.day(from, i),
        d = T.iso(t),
        ev = st.ev.filter((e) => T.day(e.t) === t),
        notes = st.notes.filter((n) => n.date === d),
        rep = st.reports.filter((r) => r.date === d),
        today = t === d0,
        empty = !ev.length && !notes.length && !rep.length;
      most = Math.max(most, ev.length);
      const shown =
        st.all || !wide
          ? ev
          : (() => {
              const l = [...ev].sort((a, b) => weight(a) - weight(b) || a.t - b.t).slice(0, ev.length > 5 ? 4 : 5);
              return ev.filter((e) => l.includes(e));
            })(); // too many for the box: the heavy ones first
      return {
        empty: empty && !today,
        html: `<section class="wk-d${today ? ' today' : ''}${T.day(t, 1) <= now ? ' gone' : ''}${empty ? ' none' : ''}"><h3>${WD[T.wd(t)]} ${i && !o.tall && T.date(t) !== 1 ? T.date(t) : T.dm(t)}${today ? ' <span class="tdy">Today</span>' : ''}</h3>
        ${notes.map((n) => `<div class="wk-n" data-tip="${esc(n.why || n.text)}">${esc(n.shut ? 'Wall Street is shut' : n.text.replace(/^US cash session closes early, /, 'Wall Street closes early, '))}</div>`).join('')}
        ${shown.map((e) => row(e, now, next)).join('')}${shown.length < ev.length ? `<button type="button" class="wk-m" data-all>${ev.length - shown.length} more</button>` : ''}
        ${
          rep.length
            ? `<div class="wk-r"><span>Reports</span>${rep
                .slice(0, 10)
                .map(
                  (r) =>
                    `<button type="button" data-b="${esc(r.base)}" data-tip="${esc(`${r.base} reports${r.time && r.time !== 'time not set' ? ` ${r.time}` : ''}`)}">${o.logo(r.base)}</button>`,
                )
                .join('')}${rep.length > 10 ? `<span>+${rep.length - 10}</span>` : ''}</div>`
            : ''
        }
        ${empty && today ? '<p class="wk-0">Nothing scheduled</p>' : ''}</section>`,
      };
    });
    const html = cols.map((c) => c.html).join('');
    host.grid.style.gridTemplateColumns = wide
      ? cols.map((c) => (c.empty ? 'minmax(74px, .38fr)' : 'minmax(0, 1fr)')).join(' ')
      : '';
    if (html !== st.sig) {
      st.sig = html;
      const f = host.grid.contains(document.activeElement) ? document.activeElement.dataset.e : null;
      host.grid.innerHTML = html;
      if (f) host.grid.querySelector(`[data-e="${CSS.escape(f)}"]`)?.focus({ preventScroll: true });
    }
    host.sub.innerHTML = next
      ? `${o.tall ? 'Next' : 'next'}: <b>${esc(next.title)}</b> (${flag(next.country)}) in ${dur(next.t - now)}`
      : 'high and medium impact';
    host.nav.innerHTML =
      lo === hi
        ? ''
        : `<button type="button" class="icb" data-w="-1" aria-label="A week earlier" ${st.page <= lo ? 'disabled' : ''}>${o.icon('left')}</button><button type="button" class="wk-w" data-w="0" ${st.page ? 'data-tip="Back to today"' : 'disabled'}>${T.dm(from)} to ${T.dm(T.day(from, N - 1))}</button><button type="button" class="icb" data-w="1" aria-label="A week later" ${st.page >= hi ? 'disabled' : ''}>${o.icon('right')}</button>`;
    host.grid.classList.toggle('all', st.all);
    reading(now);
  }
  function reading(now) {
    const e = st.open && st.ev.find((x) => key(x) === st.open);
    host.read.hidden = !e;
    if (!e) {
      host.read.dataset.k = '';
      host.read.innerHTML = '';
      return;
    }
    const local = o.local
        ? ''
        : new Date(e.t).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
      why =
        EXPLAIN.find(([re]) => re.test(e.title))?.[1] ||
        'A scheduled release. A result far from what was expected is what moves prices.',
      on = movesOf(e).filter(o.has);
    const html = `<div class="wk-h"><b>${esc(e.title)}</b><span class="sub">${flag(e.country)}, ${WD[T.wd(e.t)]} ${T.hour(e.t)}${local ? ` UTC, ${esc(local)} your time` : `, ${hour(e.t)} UTC`}</span><span class="wk-f">${e.actual ? `<span>came in at <b>${esc(e.actual)}</b></span>` : `<span>${e.t > now ? `in ${dur(e.t - now)}` : 'released'}</span>`}${said(e)}</span></div><p>${esc(why)}</p>${on.length ? `<div class="wk-g">${on.map((b) => `<button type="button" class="pillbtn" data-b="${esc(b)}">${o.logo(b)} ${esc(b)}</button>`).join('')}</div>` : ''}<button type="button" class="icb wk-x" aria-label="Close">${o.icon('x')}</button>`;
    if (host.read.dataset.k !== html) {
      host.read.dataset.k = html;
      host.read.innerHTML = html;
    }
  }
  const click = (e) => {
    const b = e.target.closest('[data-b]');
    if (b) {
      o.open(b.dataset.b);
      return;
    }
    const w = e.target.closest('[data-w]');
    if (w) {
      st.page = +w.dataset.w ? st.page + +w.dataset.w : 0;
      st.open = null;
      st.all = false;
      draw();
      return;
    }
    if (e.target.closest('[data-all]')) {
      st.all = true;
      draw();
      return;
    }
    const v = e.target.closest('[data-e]');
    if (v) {
      st.open = st.open === v.dataset.e ? null : v.dataset.e;
      draw();
      if (st.open) host.read.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (e.target.closest('.wk-x')) {
      const k = st.open;
      st.open = null;
      draw();
      host.grid.querySelector(`[data-e="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
    }
  };
  for (const el of [host.grid, host.nav, host.read]) el.addEventListener('click', click);
  let w = 0;
  new ResizeObserver(() => {
    const n = host.grid.clientWidth;
    if (n && Math.abs(n - w) > 8) {
      w = n;
      draw();
    }
  }).observe(host.grid);
  /** the week on screen, for its picture: only the days with something on them */
  const week = () => {
    const now = Date.now(),
      from = midnight(now) + st.page * N * DAY,
      days = Array.from({ length: 7 }, (_, i) => {
        const t = from + i * DAY,
          d = iso(t),
          n = st.notes.find((x) => x.date === d);
        return {
          name: `${WD[new Date(t).getUTCDay()]} ${dm(t)}`,
          note: n ? (n.shut ? 'Wall Street is shut' : 'Wall Street closes early') : '',
          ev: st.ev
            .filter((e) => midnight(e.t) === t)
            .map((e) => ({
              hour: hour(e.t),
              impact: e.impact,
              w: weight(e),
              c: flag(e.country),
              title: e.title,
              out: e.actual || '',
              exp: e.forecast || '',
              last: e.previous || '',
            })),
          rep: st.reports.filter((r) => r.date === d).map((r) => r.base),
        };
      }).filter((d) => d.note || d.ev.length || d.rep.length);
    return { page: st.page, span: `${dm(from)} to ${dm(from + 6 * DAY)}`, days };
  };
  return {
    week,
    set(d) {
      Object.assign(st, d);
      if (host.grid.clientWidth) draw();
    },
  };
}
