// Under the chart of an asset: how much is open, what holding it costs, what is bought beyond what is sold, and the hours at which it moves.
// Four pictures of pics.js, each with its figure above it and what its colours mean under it.
import { esc, pct, qty, rate, usd } from './format.js';
import { times } from './insight.js';
import { DAY, HOUR, hourly, painter, seat } from './pics.js';
import { fundPic, sincePic } from './signalpic.js';

const IDS = ['oi', 'fund', 'net', 'when'],
  WEEK = 7 * DAY,
  two = (h) => String(h).padStart(2, '0');

/** What was bought beyond what was sold, hour by hour: those who take the price on offer are counted. net: that of /api/coinhist */
export function netPic(net) {
  if (!(net?.bars?.length > 5)) return null;
  return {
    form: 'bars',
    title: 'Bought minus sold',
    key: [
      ['more bought', 0],
      ['more sold', 1],
    ],
    inks: ['--up', '--dn'],
    list: hourly(net.bars, (x) => x[1] - x[2]),
    span: HOUR,
    many: 'sum',
    lit: 24,
    fmt: (v) => usd(v, { sign: true }),
    tell: (x) => (x.v ? `${usd(Math.abs(x.v))} more ${x.v < 0 ? 'sold' : 'bought'}` : 'as much bought as sold'),
  };
}
/** How far each hour of the day moves it, against its average hour, in UTC like the chart above. w: /api/when?base= · now: the hour it is */
const DAILY = [...Array(24).keys()],
  clock = (h) => `${two(h)}:00`;
export function whenPic(w, now) {
  if (!w?.hours?.some((h) => h.n > 6)) return null;
  const list = DAILY.map((h) => ({ t: h * HOUR, h, v: w.hours[h].size || 0, on: h === now ? 1 : 0.62 })),
    marks = [0, 6, 12, 18].filter((h) => Math.abs(h - now) > 3).map((h) => [h, clock(h)]);
  return {
    form: 'bars',
    title: 'When it moves',
    inks: ['--fg', '--fg'],
    list,
    span: HOUR,
    fmt: times,
    guides: [{ v: 1, says: '1×' }],
    ticks: [...marks, [now, 'now', '--fg']],
    tell: ({ h, v }) =>
      `${clock(h)} to ${clock((h + 1) % 24)} UTC: ${times(v)}, ${pct(v * w.hour, 2).replace('+', '')}, up on ${w.hours[h].up} of ${w.hours[h].n} days`,
  };
}

/** o: { $, putIn, ink(name), coin(base) → its line of /api/coins, pays(base): its funding now, unit(base), lends(base): it only trades against pools, which lend, takes(base): one of its DEXs says who took, per(): the unit of a rate, sol(base): on how many DEXs of Solana it is, done(): its history is there } */
export function createHist(o) {
  const host = o.$('#coinHist'),
    art = painter(o),
    st = { base: null, d: null, when: null, at: 0, S: {}, pic: {}, hot: {}, raf: 0 };
  host.innerHTML = IDS.map(
    (id) =>
      `<div class="ch-card" data-id="${id}"><div class="ch-t"></div><div class="sp"><canvas aria-hidden="true"></canvas><div class="sp-o"></div></div><p class="sub" hidden></p><div class="ch-f sub"></div></div>`,
  ).join('');
  const part = (id, s) => host.querySelector(`[data-id="${id}"] ${s}`);

  /** what each one says: its title, its figure, its picture, or why there is none */
  function told() {
    const b = st.base,
      d = st.d || {},
      c = o.coin(b),
      all = (x) => (x.share == null || x.share > 0.995 ? '' : `, ${Math.round(x.share * 100)}% of what is open`),
      // those of Solana come as one line, and are counted one by one
      dexs = (x) => x.venues.reduce((s, v) => s + (v === 'solana' ? o.sol(b) || 1 : 1), 0),
      many = (x) => (dexs(x) > 1 ? `on ${dexs(x)} DEXs` : `on ${x.on}`),
      tip = (x) => (x ? `${x.on[0].toUpperCase()}${x.on.slice(1)}` : ''),
      reading = !st.d;
    const oi = sincePic(d.oi, { unit: o.unit(b) }),
      whole = c?.oiCh24 != null && Math.abs(c.oiCh24) < 3 && oi?.ago === 'a day ago' && !(d.oi.share < 0.95),
      since = whole ? c.oiCh24 : oi && oi.is / oi.was - 1, // on a part of its DEXs, the figure is the one of the picture
      heard = d.net?.part; // the part of its trading that is heard: a DEX with a sliver of it says nothing of the asset
    if (whole) Object.assign(oi.list.at(-1), { v: since, open: oi.was * (1 + since) }); // its last bar is the figure above it
    const f = hourly(d.fund?.pts).slice(-WEEK / HOUR),
      pays = o.pays(b);
    if (f.length && pays != null) f.at(-1).v = pays; // it ends on the rate of now, the one at the top of the page
    const w = whenPic(st.when, new Date().getUTCHours()),
      best = w && w.list.reduce((a, x) => (x.v > a.v ? x : a));
    return {
      oi: {
        title: 'Open interest',
        tip: tip(d.oi),
        fig: oi
          ? `${pct(since, 1)} <small>${oi.ago === 'a day ago' ? 'in 24h' : `in ${oi.ago.replace(' ago', '')}`}</small>`
          : '',
        pic: oi,
        none: 'It is written down from the moment Prism starts: a few hours are needed.',
        foot: oi ? [`${oi.unit ? `${qty(oi.is)} ${esc(oi.unit)}` : usd(oi.is)} ${many(d.oi)}${all(d.oi)}`] : [],
      },
      fund: {
        title: `Funding <small>${o.per()}</small>`,
        tip: tip(d.fund),
        fig: pays == null ? '' : `<span style="color:${o.tint(pays)}">${rate(pays)}</span>`,
        pic: f.length > 5 ? fundPic(f, c?.fr) : null,
        none: o.lends(b)
          ? 'It trades against a pool: a fee for borrowing, no funding between longs and shorts.'
          : 'A few hours of history are needed.',
      },
      net: {
        title: `Bought minus sold${d.net?.venues.length === 1 ? ` <small>on ${esc(d.net.on)}</small>` : ''}`,
        tip: 'What is bought beyond what is sold by those who take the price on offer: every trade has two sides, theirs is the one in a hurry',
        // the figure beside the asset's name counts the 24 hours up to now; the hours of this picture are read every few minutes. One page showed both,
        // $62M apart during a fast hour: the title takes the same figure as the name, and the picture's own total only while that one is not known
        fig: ((v) =>
          v != null
            ? `<span class="${v > 0 ? 'up' : 'dn'}">${usd(v, { sign: true })}</span> <small>in 24h</small>`
            : '')(c?.cvd24 ?? d.net?.day),
        pic: heard < 0.05 ? null : netPic(d.net),
        none:
          heard < 0.05
            ? `A day of trades is needed. Until then only ${d.net.on} says it, with ${heard < 0.001 ? 'under 0.1' : (heard * 100).toFixed(1)}% of its trading.`
            : o.takes(b)
              ? 'A few hours of trades are needed.'
              : 'No DEX that lists it says which side was in a hurry.',
        foot: d.net
          ? [
              null,
              `${d.net.venues.length > 1 ? `${many(d.net)}, ` : ''}${heard == null ? '' : `${Math.round(heard * 100)}% of its trading`}`,
            ]
          : [],
      },
      when: {
        title: 'When it moves',
        tip: 'The average size of its move at each hour of the day, up or down',
        fig: best ? `<small>most at</small> ${clock(best.h)}<small>, ${times(best.v)}</small>` : '',
        pic: w,
        none: 'It needs a week of hours: they are being read, or the market is new.',
        foot: w ? ['UTC, 1× is its average hour', `${st.when.days} days`] : [],
      },
      reading,
    };
  }
  /** the colours in words, or what is said of the bar pointed at */
  function foot(id, t) {
    const p = t.pic,
      hot = st.hot[id],
      say =
        p && hot != null && st.S[id]
          ? `<b>${esc(st.S[id].tell(hot))}</b>`
          : t.foot?.[0] ||
            p?.key
              ?.map(([w, i]) => `<i style="color:var(${p.inks[i]})">${w}</i><u> ${['above', 'below'][i]}</u>`)
              .join(', ') ||
            '';
    o.putIn(
      part(id, '.ch-f'),
      `<span>${say}</span>${p && hot == null && t.foot?.[1] ? `<span>${esc(t.foot[1])}</span>` : ''}`,
    );
  }
  function paint() {
    st.raf = 0;
    if (!st.base || !host.offsetParent) return;
    const T = (st.T = told());
    for (const id of IDS) {
      const t = T[id],
        box = part(id, '.sp'),
        none = part(id, 'p');
      o.putIn(
        part(id, '.ch-t'),
        `<span${t.tip ? ` data-tip="${esc(t.tip)}"` : ''}>${t.title}</span><span class="ch-v">${t.pic ? t.fig : ''}</span>`,
      );
      none.hidden = !!t.pic || T.reading;
      none.textContent = t.none;
      box.hidden = !t.pic && !T.reading;
      st.S[id] = t.pic && box.clientWidth > 60 ? seat(t.pic, box.clientWidth, box.clientHeight, { foot: 17 }) : null;
      if (!box.hidden) {
        art.light(box, st.S[id], st.hot[id]);
        o.putIn(box.lastElementChild, st.S[id] ? art.words(st.S[id]) : '');
      }
      foot(id, t);
    }
  }
  const wake = () => {
    st.raf ||= requestAnimationFrame(paint);
  };
  for (const id of IDS) {
    const box = part(id, '.sp'),
      to = (i) => {
        if (i === st.hot[id]) return;
        st.hot[id] = i;
        if (!st.S[id]) return;
        art.light(box, st.S[id], i);
        foot(id, st.T[id]);
      };
    box.addEventListener('pointermove', (e) => to(st.S[id]?.at(e.clientX - box.getBoundingClientRect().left) ?? null));
    box.addEventListener('pointerleave', () => to(null));
    new ResizeObserver(wake).observe(box);
  }
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const J = (u) =>
    fetch(u)
      .then((x) => x.json())
      .catch(() => null);
  return {
    /** asked for each time the page is painted: read again every two minutes, sooner while the server is still reading the past */
    load(base) {
      const wait = st.d?.base === base && (st.d.hourly || []).length < 6 ? 20_000 : 120_000;
      if (st.base === base && Date.now() - st.at < wait) return wake();
      const q = encodeURIComponent(base),
        mine = (f) => (d) => {
          if (st.base !== base) return; // another one was opened meanwhile
          f(d);
          wake();
        };
      if (st.base !== base) {
        st.d = st.when = null; // nothing of the one before stays under this one's name
        st.hot = {};
        J(`/api/when?base=${q}`).then(mine((d) => (st.when = d?.hours ? d : null)));
      }
      st.base = base;
      st.at = Date.now();
      wake();
      J(`/api/coinhist?base=${q}`).then(
        mine((d) => {
          st.d = d || st.d;
          o.done();
        }),
      );
    },
    about: (base) => (st.base === base && st.d?.about) || '',
  };
}
