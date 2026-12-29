// "Right now": the sentences from signals.js, kept fresh. A short row on Markets, the whole of them on the Signals page (signalpage.js), and,
// when asked, a card in the corner for a strong new one. Also what changed since the last visit and markets that were not there before.
// Everything is worked out in the page from the live stream plus the server's own summaries; nothing is sent anywhere.
import { findSignals, linesOf, pickRow, coinsOf, FAMILIES } from '/signals.js';
import { usd, px, pct, rate, hm, FUNIT, stored as read } from '/format.js';
import { ic } from '/icons.js';

const FMT = { usd, px, pct, rate, per: () => ({ '8h': 'every 8 hours', yr: 'a year' })[FUNIT.u] || 'an hour' },
  LEAVE = 'sl:leave',
  KNOWN = 'sl:known',
  FRESH = 'sl:fresh',
  DAY = 86_400_000;
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or off: only the memory between visits is lost */
  }
};
const J = (u) =>
  fetch(u)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

/** page: paints the Signals page after each reading; show(id): opens it on that signal */
export function createNow({ S, esc, fav, logo, VN, openCoin, AL, moves, gap, prem, page, show }) {
  const $ = (s) => document.querySelector(s),
    el = (h) => {
      const t = document.createElement('template');
      t.innerHTML = h.trim();
      return t.content.firstChild;
    };
  const D = { coins: [], large: null, flips: [], stocks: [], when: null };
  const st = {
    list: [],
    shown: [],
    first: new Map(),
    hold: new Map(),
    told: new Map(),
    lastTold: 0,
    born: null,
    tell: localStorage.getItem('sl:sigTell') === '1',
    since: null,
    fresh: [],
  };

  // ---------- data ----------
  async function fast() {
    const [coins, large] = await Promise.all([J('/api/coins'), J('/api/whales')]);
    if (Array.isArray(coins)) D.coins = coins;
    if (large?.rows) D.large = large;
    compute();
  }
  async function slow() {
    const [flips, stocks] = await Promise.all([J('/api/fundflips'), J('/api/stocks')]);
    if (Array.isArray(flips)) D.flips = flips;
    if (stocks?.rows) D.stocks = stocks.rows;
    compute();
  }
  async function habits() {
    const p = await J('/api/when');
    if (p?.rows?.length) {
      D.when = p;
      compute();
    }
  }
  const awake = () => !document.hidden || st.tell,
    wanted = () => S.view === 'markets' || S.view === 'screener' || S.view === 'coin' || st.tell;

  // ---------- what was there last time ----------
  let left = read(LEAVE, null),
    saved = false;
  function leave() {
    if (!saved || !S.rows.size) return;
    const p = {};
    for (const c of coinsOf(S.rows.values(), S.venues).values()) if (c.oi > 1e6) p[c.base] = +c.px.toPrecision(7);
    if (p.BTC) write(LEAVE, { at: Date.now(), p });
  }
  function since(from = left) {
    const now = Date.now();
    if (!from?.p?.BTC || now - from.at < 45 * 60_000 || now - from.at > 7 * DAY) return null;
    const C = coinsOf(S.rows.values(), S.venues),
      ch = (b) => (C.get(b) && from.p[b] ? C.get(b).px / from.p[b] - 1 : null),
      t = new Date(from.at),
      days = Math.floor(now / DAY) - Math.floor(from.at / DAY);
    const when =
      days === 0
        ? hm(from.at)
        : days === 1
          ? `yesterday ${hm(from.at)}`
          : t.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    const head = ['BTC', 'ETH', 'SOL']
        .map((b) => [b, ch(b)])
        .filter(([, v]) => v != null)
        .slice(0, 2),
      far = [...C.values()]
        .filter((c) => c.oi > 5e6 && c.group !== 'FX' && !['BTC', 'ETH', 'SOL'].includes(c.base))
        .map((c) => [c.base, ch(c.base), c.top])
        .filter(([, v]) => v != null && Math.abs(v) < 1)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 2);
    if (!head.length || !far.length) return null;
    return {
      id: 'since',
      family: 'time',
      kind: 'since',
      base: null,
      k: far[0][2].k,
      go: far[0][0],
      score: 100,
      icon: 'since',
      title: `Since ${when}: ${head.map(([b, v]) => `${b} ${pct(v, 1)}`).join(', ')}`,
      detail: `biggest moves: ${far.map(([b, v]) => `${b} ${pct(v, 1)}`).join(', ')}`,
      x: true,
    };
  }
  function lookBack() {
    // the first rows of this visit against the last ones of the previous visit
    saved = true;
    st.since = since();
    const known = read(KNOWN, []),
      keys = [...S.rows.values()].filter((r) => r.oi > 0),
      now = Date.now();
    let fresh = read(FRESH, []).filter((m) => now - m.t < 2 * DAY);
    if (known.length) {
      const old = new Set(known),
        bases = new Set(known.map((k) => k.split('|')[1])),
        venues = new Set(known.map((k) => k.split(':')[0])),
        add = new Map();
      for (const r of keys) {
        if (old.has(`${r.k}|${r.base}`) || !venues.has(r.venue)) continue;
        const m = add.get(r.base) || { base: r.base, k: r.k, venues: [], t: now, also: bases.has(r.base) };
        m.venues.push(r.venue);
        add.set(r.base, m);
      }
      if (add.size <= 12) fresh = [...add.values(), ...fresh.filter((m) => !add.has(m.base))]; // more than that is a feed coming back, not new listings
      write(FRESH, fresh);
    }
    write(KNOWN, [...new Set([...known, ...keys.map((r) => `${r.k}|${r.base}`)])].slice(-6000));
    st.fresh = fresh;
    leave();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      leave();
      left = read(LEAVE, null);
    } else if (saved) {
      const s = since();
      if (s) {
        st.since = s;
      }
      compute();
    }
  });
  window.addEventListener('pagehide', leave);

  // ---------- working it out ----------
  const bar = (s) => (s.fav ? 45 : 58); // from this score a signal is strong; less is asked of a starred coin
  function compute() {
    if (!S.rows.size || !S.venues.length) return;
    if (!saved) lookBack();
    const now = Date.now(),
      all = findSignals(
        {
          rows: [...S.rows.values()],
          venues: S.venues,
          gap,
          prem,
          events: S.macro?.events,
          big: S.big.top,
          fresh: st.fresh,
          now,
          vname: VN,
          moves,
          ...D,
        },
        FMT,
      );
    // a price gap counts once it has lasted, so a single late quote never shows
    for (const s of all)
      if (s.hold) {
        const h = st.hold.get(s.id);
        if (!h) st.hold.set(s.id, { t: now, last: now });
        else h.last = now;
      }
    for (const [id, h] of st.hold) if (now - h.last > 20_000) st.hold.delete(id);
    st.list = all.filter((s) => !s.hold || now - st.hold.get(s.id).t >= s.hold);
    // your starred coins weigh a little more
    if (fav.size) {
      for (const s of st.list)
        if (s.base && fav.has(s.base)) {
          s.fav = true;
          s.score = Math.min(100, s.score + 12);
        }
      st.list.sort((a, b) => b.score - a.score);
    }
    // when each one became strong. While the page is still filling, nearly strong counts too: what you can already see never rings
    const near = !st.born || now - st.born < 20_000 ? 10 : 0;
    for (const s of st.list) {
      if (s.score < bar(s) - near) continue;
      const f = st.first.get(s.id);
      if (f) f.last = now;
      else st.first.set(s.id, { t: s.hold ? st.hold.get(s.id).t : now, last: now });
    } // a gap dates from when it was first seen, not from when it had lasted long enough
    for (const [id, f] of st.first) if (now - f.last > 600_000) st.first.delete(id);
    paint();
    if (st.tell) tell(now);
  }
  // a card for a signal that has just become strong; slow facts (positions, habits) never ring, nor does anything that was
  // there 20 seconds after the first summaries came in
  const SLOW = new Set(['lean', 'solo', 'hour', 'since']);
  function tell(now) {
    if (!st.born || now - st.born < 20_000 || now - st.lastTold < 60_000) return;
    const s = st.list.find((x) => {
      const f = st.first.get(x.id);
      return (
        x.score >= bar(x) &&
        f &&
        !SLOW.has(x.kind) &&
        f.t - st.born > 20_000 &&
        now - f.t < 30_000 &&
        now - (st.told.get(x.id) || 0) > 3_600_000
      );
    });
    if (!s) return;
    st.told.set(s.id, now);
    st.lastTold = now;
    AL.tell({
      id: `sig-${s.id}`,
      row: S.rows.get(s.k),
      icon: icon(s),
      title: s.title,
      said: s.detail,
      open: () => go(s),
    });
  }

  // ---------- on screen ----------
  const FAM = Object.fromEntries(FAMILIES.map(([k, l, i]) => [k, { l, i }]));
  const icon = (s) => s.icon || FAM[s.family]?.i || 'dot';
  const own = (s) => (s.base && (S.rows.get(s.k) || [...S.rows.values()].find((x) => x.base === s.base))) || null;
  const face = (s) => {
    const r = own(s);
    return r
      ? logo(r)
      : s.venue
        ? `<img class="logo" src="${S.venueIcon(s.venue)}" alt="">`
        : `<span class="sg-ic">${ic(icon(s))}</span>`;
  };
  const text = (s, title = s.title, detail = s.detail) =>
    `<b>${esc(title)}${s.fav ? ic('star', 'fv') : ''}</b><small class="${s.tone || ''}">${own(s) || s.venue ? ic(icon(s)) : ''}<span>${esc(detail)}</span></small>`;
  // on the first page a line too long for its card loses its last clause, never half a word; the whole of it is in the hint and in the full list
  const pen = document.createElement('canvas').getContext('2d'),
    // as the page writes it: all its figures have the same width, and its letters stand a little closer
    inkOf = (t, weight, size, close) => {
      pen.font = `${weight} ${size}px 'Instrument Sans'`;
      return (
        pen.measureText(t.replace(/\d/g, '')).width +
        (t.match(/\d/g)?.length || 0) * size * 0.6 -
        t.length * size * close +
        1
      );
    };
  /** a narrow card says less, never half of it: first without its hours, then without its last part */
  const trim = (t, w) => {
    const wide = () => inkOf(t, 400, 13, 0.006) > w;
    for (const [a, b] of [
      [' at this time of day', ''],
      [' in an hour', ''],
      [' bought and ', ' bought · '],
    ])
      if (wide()) t = t.replace(a, b);
    while (wide()) {
      const at = Math.max(t.lastIndexOf(', '), t.lastIndexOf('; '), t.lastIndexOf(': '));
      if (at < 1) break;
      t = t.slice(0, at);
    }
    return t;
  };
  const short = (s, w) => {
    const fits = (t) => inkOf(t, 600, 14, 0.018) <= w - (s.fav ? 18 : 0),
      tight = s.title
        .replace(' an hour', '/h')
        .replace(' every 8 hours', '/8h')
        .replace(' a year', '/yr')
        .replace(/ net$/, ''),
      d = trim(s.detail, w - (own(s) || s.venue ? 18 : 0));
    return {
      html: text(s, fits(s.title) ? s.title : fits(tight) || !s.short || !s.base ? tight : `${s.base} ${s.short}`, d),
      tip: d === s.detail ? '' : `${s.title}: ${s.detail}`,
    };
  };
  const go = (s) => (s.kind === 'since' ? openCoin(s.go) : show?.(s.id));
  /** keep the same nodes while the same signals are up: only their words change, so a click never lands on a replaced card */
  function sync(host, list, make, fill) {
    const have = new Map([...host.children].filter((n) => n.dataset.id).map((n) => [n.dataset.id, n]));
    let at = host.firstElementChild;
    for (const s of list) {
      let n = have.get(s.id);
      if (n) {
        fill(n, s);
        have.delete(s.id);
      } else n = make(s);
      if (n !== at) host.insertBefore(n, at);
      else at = at.nextElementSibling;
    }
    for (const n of have.values()) n.remove();
  }
  const put = (n, html) => {
    if (n._h !== html) {
      n._h = html;
      n.innerHTML = html;
    }
  };
  function paintRow() {
    const host = $('#now');
    if (!host || S.view !== 'markets') return;
    const W = window.innerWidth,
      n = W >= 1640 ? 4 : W >= 1080 ? 3 : W >= 700 ? 2 : 4;
    const list = [...(st.since ? [st.since] : []), ...pickRow(st.list, st.shown, n - (st.since ? 1 : 0))];
    st.shown = list.map((s) => s.id);
    host.classList.toggle('none', !list.length);
    if (!host.querySelector('.sg-row'))
      host.innerHTML = `<div class="sg-row"></div><button type="button" class="sg-all"><span></span>${ic('right')}</button>`;
    const box = host.querySelector('.sg-row').clientWidth,
      room = (W < 700 ? box * 0.84 : box / Math.max(1, list.length)) - 67; // less the picture, its gap and the padding
    const say = (x, s) => {
      const t = short(s, room),
        go = x.querySelector('.sg-go');
      put(x.querySelector('.sg-t'), t.html);
      if (t.tip) go.dataset.tip = t.tip;
      else delete go.dataset.tip;
    };
    sync(
      host.querySelector('.sg-row'),
      list,
      (s) => {
        const x = el(
          `<div class="sg" data-id="${esc(s.id)}"><button type="button" class="sg-go"><span class="sg-f">${face(s)}</span><span class="sg-t"></span></button>${s.x ? `<button type="button" class="sg-x" aria-label="Dismiss">${ic('x')}</button>` : ''}</div>`,
        );
        say(x, s);
        return x;
      },
      say,
    );
    const c = host.querySelector('.sg-all'),
      m = linesOf(st.list).length;
    put(c.firstElementChild, `All ${m}`);
    c.setAttribute('aria-label', `Everything that stands out: ${m} assets`);
  }
  function paint() {
    paintRow();
    if (S.view === 'screener') page?.();
  }

  // ---------- clicks ----------
  document.addEventListener('click', (e) => {
    if (e.target.closest('.sg-all')) return show?.('');
    const n = e.target.closest('.sg');
    if (!n) return;
    const id = n.dataset.id,
      s = id === 'since' ? st.since : st.list.find((x) => x.id === id);
    if (!s) return;
    if (e.target.closest('.sg-x')) {
      st.since = null;
      left = null;
      return paint();
    }
    if (e.target.closest('.sg-go')) go(s);
  });
  const sw = $('#sigTell'),
    swUI = () => sw?.setAttribute('aria-checked', String(st.tell));
  swUI();
  sw?.addEventListener('click', () => {
    st.tell = !st.tell;
    localStorage.setItem('sl:sigTell', st.tell ? '1' : '0');
    st.lastTold = 0;
    swUI();
    AL.note(st.tell ? 'On: a card will show up when something new and strong appears' : 'Off');
  });
  let wide = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth !== wide) {
      wide = window.innerWidth;
      paint();
    }
  });

  // ---------- rhythm: words every 5 s, summaries every minute, the slow ones every five ----------
  function start() {
    if (st.go) return;
    st.go = true;
    Promise.all([fast(), slow()]).then(() => {
      st.born = Date.now();
    });
    setTimeout(habits, 2500);
    setInterval(() => {
      if (awake() && wanted()) compute();
    }, 5000);
    setInterval(() => {
      if (awake() && wanted()) fast();
    }, 60_000);
    setInterval(() => {
      if (awake() && wanted()) slow();
    }, 300_000);
    setInterval(habits, 3_600_000);
    setInterval(() => {
      if (!document.hidden) leave();
    }, 60_000);
  }
  return {
    start,
    paint,
    compute,
    data: D,
    get list() {
      return st.list;
    },
    get since() {
      return st.since;
    },
    face,
  };
}
