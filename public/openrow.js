// What opens under a row of a table (Perps, Stocks): the figures of one market in short groups, and for a stock the share behind it
// with its last reports. Everything here returns HTML; app.js places it.
import { esc, px, pct, usd, rate, gapText, spr, apr, cls, FUNIT } from '/format.js';

export const card = (title, body, more = '') =>
  `<div class="cs-card ${more}"><div class="cs-t">${title}</div>${body}</div>`;
/** one figure and its name; a value in words is set in the words' face */
export const line = (label, value, c = '', tip = '') =>
  `<div class="cs-r"${tip ? ` data-tip="${esc(tip)}"` : ''}><span class="sub">${label}</span><b class="${/\d|--/.test(String(value).replace(/<[^>]+>/g, '')) ? c : `w ${c}`}">${value}</b></div>`;
/** a share from 0 to 1 as a thin two-colour bar; `one` draws the first part alone, on a plain track */
const bar = (f, one = false) =>
  Number.isFinite(f)
    ? `<div class="cs-bar${one ? ' one' : ''}"><i style="width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%"></i></div>`
    : '';
const signed = (v) => usd(v, { sign: true });
/** three figures, for narrow columns: $188B, $36.0B, $5.65M */
const brief = (v) => {
  const [n, u] = v >= 1e12 ? [1e12, 'T'] : v >= 1e9 ? [1e9, 'B'] : v >= 1e6 ? [1e6, 'M'] : [1, ''];
  return n === 1 ? usd(v) : `$${v / n >= 100 ? Math.round(v / n) : (v / n).toPrecision(3)}${u}`;
};
const share = (v) => `${(v * 100).toFixed(0)}%`;
/** the time left until funding is paid: every h hours (UTC) */
const toPay = (h) => {
  const n = h * 3600,
    s = n - (Math.floor(Date.now() / 1000) % n),
    H = Math.floor(s / 3600),
    M = Math.floor(s / 60) % 60,
    S = String(s % 60).padStart(2, '0');
  return H ? `${H}:${String(M).padStart(2, '0')}:${S}` : `${M}:${S}`;
};

/** The figures of one market, as cards. x: { borrow, flow, book, coin (its 24 h figures over every venue), mcap (CoinGecko), long: [who, share] } */
export function marketCards(r, { borrow, flow, book, coin, mcap, tint, long } = {}) {
  const every = r.x ? (r.fh ?? 8) : 1,
    f5 = r.f5,
    f30 = r.f30,
    sides = (r.oiLong || 0) + (r.oiShort || 0),
    day = r.rate1h == null ? null : Math.abs(r.rate1h) * 24 * 1e4,
    tone = (v) => (borrow || v == null ? '' : `<span style="color:${tint(v)}">`),
    end = (v) => (tone(v) ? '</span>' : '');
  return [
    card(
      'Price',
      line('Mark', px(r.mark)) +
        (r.oracle ? line('Oracle', px(r.oracle)) : '') +
        (r.basis == null
          ? ''
          : line('Basis', gapText(r.basis), Math.abs(r.basis) > 0.002 ? cls(r.basis) : '', 'Mark against oracle')) +
        line('5 minutes', pct(r.ch5), cls(r.ch5)) +
        line('1 hour', pct(r.ch1h), cls(r.ch1h)) +
        (mcap?.mcap ? line('Market cap', `${brief(mcap.mcap)} <small>#${mcap.rank}</small>`) : ''),
    ),
    card(
      'Liquidity',
      book
        ? line('Spread', r.spread != null ? `${spr(r.spread)} bps` : '--') +
            line(
              'Depth ±1%',
              r.depth != null ? `${r.depthPartial ? '≥' : ''}${usd(r.depth)}` : '--',
              '',
              'Resting orders within 1% of the price, both sides',
            ) +
            (r.imb != null ? line('Bids, share', share(r.imb)) + bar(r.imb) : '') +
            (r.maxLev ? line('Highest leverage', `${r.maxLev}×`) : '')
        : line('Order book', 'none') +
            (r.pool?.longUtil != null
              ? line('Longs use', `${r.pool.longUtil.toFixed(1)}% of the pool`) + bar(r.pool.longUtil / 100, true)
              : '') +
            (r.maxLev ? line('Highest leverage', `${r.maxLev}×`) : ''),
    ),
    card(
      borrow ? 'Borrow fee' : 'Funding',
      r.rate1h == null
        ? line('Rate', 'not published')
        : line(
            { h: 'An hour', '8h': '8 hours', yr: 'A year' }[FUNIT.u],
            tone(r.rate1h) + rate(r.rate1h) + end(r.rate1h),
          ) +
            (FUNIT.u === 'yr' ? '' : line('A year', tone(r.rate1h) + apr(r.rate1h) + end(r.rate1h))) +
            (borrow
              ? ''
              : (every
                  ? line('Pays in', toPay(every), '', every === 1 ? 'Paid every hour' : `Paid every ${every} hours`)
                  : line('Paid', 'all the time')) +
                (r.next1h != null ? line('Next rate', tone(r.next1h) + rate(r.next1h) + end(r.next1h)) : '')) +
            line('$10K for a day', day < 0.005 ? 'nothing' : day < 100 ? `$${day.toFixed(2)}` : usd(day)) +
            (borrow || day < 0.005 ? '' : line('Paid by', r.rate1h > 0 ? 'longs' : 'shorts')),
    ),
    card(
      'Open interest',
      line('Open now', usd(r.oi)) +
        line('Change, 1 hour', r.oiCh1h != null ? pct(r.oiCh1h) : '--', cls(r.oiCh1h)) +
        (r.oiLong != null && sides > 0
          ? line('Longs', share(r.oiLong / sides), '', `${usd(r.oiLong)} long against ${usd(r.oiShort)} short`) +
            bar(r.oiLong / sides)
          : long
            ? line(long[0], share(long[1]), '', long[2]) + bar(long[1])
            : '') +
        line('Volume 24h', usd(r.vol24)) +
        line(
          'Volume / OI',
          r.oi ? `${(r.vol24 / r.oi).toFixed(1)}×` : '--',
          '',
          'How many times the open interest changed hands in 24 hours',
        ),
    ),
    card(
      'Takers',
      (flow || f5?.n
        ? line('Net, 5 min', f5?.n ? signed(f5.net) : '--', cls(f5?.net), 'Market buys minus market sells') +
          (f5?.buy != null ? line('Buyers, 5 min', share(f5.buy)) + bar(f5.buy) : '') +
          line('Net, 30 min', f30?.n ? signed(f30.net) : '--', cls(f30?.net)) +
          (flow ? line('Liquidated, 30 min', usd(f30?.liq || 0)) : '')
        : r.x
          ? ''
          : line('Trades', 'not published')) +
        (coin?.cvd24 != null
          ? line(
              'Net, 24 hours',
              signed(coin.cvd24),
              cls(coin.cvd24),
              `Market buys minus market sells of ${esc(r.base)}, on every DEX that says its trades`,
            )
          : ''),
    ),
  ];
}

// ---------- the share behind a stock perp ----------
const day = (d, year) => {
  const t = new Date(`${d}T12:00:00Z`).toUTCString();
  return year ? t.slice(5, 16) : t.slice(0, 11).replace(',', '');
};
const mdy = (s) => {
  const m = /^(\d+)\/(\d+)\/(\d+)$/.exec(s || '');
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
};
const money = (v) => (Number.isFinite(v) ? `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}` : '--');
/** s: one row of /api/stocks. x: { state (Open, Pre-market…), today, day (the name of the day that change is of), cap (formats a market cap), daysTo, fund (an ETF) } */
export function stockCards(s, { state, today, day: said = 'Today', cap, daysTo, fund }) {
  const q = s.quote,
    f = s.facts || {},
    [hi, lo] = String(f.range52 || '')
      .replace(/[$,]/g, '')
      .split('/')
      .map(Number),
    last = q?.last;
  const given = (v) => v && v !== 'N/A',
    target = Number(f.target) || null;
  // Nasdaq's notices are mostly adverts for its ratings; the one that matters is the day the dividend is detached
  const ex = (q?.events || []).map((n) => /^Ex-Dividend Date\s*:\s*(\w{3} \d{1,2}, \d{4})$/.exec(n)?.[1]).find(Boolean);
  if (!q) return card('The share', '<div class="sub">No listed share to compare with.</div>');
  const range =
    hi > lo && last
      ? `<div class="cs-r"><span class="sub">52 weeks</span><b>${px(lo)} to ${px(hi)}</b></div><div class="cs-bar at"><i style="left:${(Math.max(0, Math.min(1, (last - lo) / (hi - lo))) * 100).toFixed(1)}%"></i></div>`
      : '';
  const shareCard = card(
    `${esc((q.name || s.base).replace(/,? (Inc|Corporation|Corp|Ltd|plc)\.?( Common Stock)?$/i, ''))}<span class="sub">${esc([state, f.industry || f.sector].filter(Boolean).join(' · '))}</span>`,
    line('Share', last != null ? px(last) : '--') +
      line(said, today != null ? pct(today) : '--', cls(today)) +
      line('Last close', f.prevClose != null ? px(f.prevClose) : '--') +
      range +
      (target && last
        ? line('Analysts’ 1-year target', `${px(target)} <small>${pct(target / last - 1, 0)}</small>`)
        : '') +
      line('Market cap', cap(f.mcap)) +
      (given(f.yield) ? line('Dividend yield', esc(f.yield)) : '') +
      (ex ? line('Next ex-dividend day', day(new Date(`${ex} UTC`).toISOString().slice(0, 10))) : ''),
  );
  const e = s.earnings,
    h = s.history || [],
    big = Math.max(5, ...h.map((x) => Math.abs(x.surprise || 0)));
  const next = e
    ? `next ${day(e.date)}${e.time === 'before the open' || e.time === 'after the close' ? `, ${e.time}` : ''}, ${daysTo(e.date) === 0 ? 'today' : `in ${daysTo(e.date)} days`}${e.est != null ? ` · expected ${money(e.est)} a share${e.lastYear != null ? `, ${money(e.lastYear)} a year ago` : ''}` : ''}`
    : fund
      ? ''
      : 'no date published yet';
  const table = h.length
    ? `<table class="xe"><thead><tr><th>Quarter</th><th>Reported</th><th class="r">Per share</th><th class="r">Expected</th><th class="r">Surprise</th></tr></thead><tbody>${h.map((x) => `<tr><td>${esc(x.q)}</td><td>${mdy(x.date) ? day(mdy(x.date), true) : esc(x.date)}</td><td class="r">${money(x.eps)}</td><td class="r sub">${money(x.est)}</td><td class="r"><span class="${cls(x.surprise)}">${x.surprise != null ? `${x.surprise > 0 ? '+' : x.surprise < 0 ? '−' : ''}${Math.abs(x.surprise).toFixed(1)}%` : '--'}</span><i class="xe-b ${x.surprise >= 0 ? 'up' : 'dn'}"><u style="width:${((Math.abs(x.surprise || 0) / big) * 100).toFixed(0)}%"></u></i></td></tr>`).join('')}</tbody></table>`
    : `<div class="sub">${fund ? 'A fund: it does not report earnings.' : 'No report on record yet.'}</div>`;
  return shareCard + card(`Earnings${next ? `<span class="sub">${next}</span>` : ''}`, table, 'wide');
}
