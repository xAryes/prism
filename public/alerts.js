// Alerts: kept in this browser, checked against the live stream while a Prism tab is open. One panel for every page.
// With Telegram connected (telegram.js) the same list is also checked by the server, and rings in the chat when Prism is closed.
// Six kinds: a wallet somebody follows (its star on Whales; it rings on what that wallet does), a price level, a move of X% in a window, a funding rate, open interest, and single liquidations over a size.
// Several tabs share one list (localStorage): a change in one shows in the others, and only one tab rings per crossing.
import { px, usd, pct, pxDecimals, FUNIT, FUNIT_LABEL, stored as read } from '/format.js';
import { ic } from '/icons.js';
import { keptOne } from '/unit.js';
import {
  WINS,
  COOL,
  LIQ_COOL,
  parseLevel,
  valueOf as val,
  met,
  lastOf,
  alike,
  level,
  sayAlert,
  sayMove,
  shortOf,
  told,
  walletIn,
} from '/alertwords.js';
import { createTelegram } from '/telegram.js';
import { named } from '/mine.js';

const KEY = 'sl:alerts',
  LAST = 'sl:alertLast',
  KINDS = [
    ['price', 'Price'],
    ['move', 'Move'],
    ['funding', 'Funding'],
    ['oi', 'Open interest'],
    ['liq', 'Liquidation'],
  ];
const fUnit = () => (FUNIT.u === '8h' ? 8 : FUNIT.u === 'yr' ? 8760 : 1);

export function createAlerts({
  S,
  matches,
  esc,
  logo,
  vdot,
  VN,
  context,
  openChart,
  openWallet,
  charts,
  whales = () => {},
}) {
  const el = (h) => {
    const t = document.createElement('template');
    t.innerHTML = h.trim();
    return t.content.firstChild;
  };
  const load = () =>
    read(KEY, [])
      .filter((a) => a && a.id && Number.isFinite(a.value))
      .map((a) => ({ active: true, ...a }));
  const st = {
    list: load(),
    last: new Map(Object.entries(read(LAST, {}).v || {})),
    lastAt: read(LAST, {}).at || 0,
    seen: new Set(),
    notify: localStorage.getItem('sl:alertNotify') === '1',
    sound: localStorage.getItem('sl:alertSound') !== '0',
    timer: 0,
    frame: 0,
    anchor: null,
    wh: null, // the wallets followed, as the server last told them: { at, list, moves }
    whAt: 0,
  };
  for (const a of st.list) if (Number.isFinite(a.last) && !st.last.has(a.id)) st.last.set(a.id, a.last); // alerts made before the last values moved to their own key
  const F = { k: null, metric: 'price', win: 'ch1h', scope: 'coin', repeat: false, text: '', edit: null, q: null };
  const row = (a) => S.rows.get(a.k),
    name = (a) => (a.metric === 'liq' && a.scope === 'any' ? 'Any market' : row(a)?.base || a.k.split(':')[1] || a.k),
    say = (a, verb = '') => (named(walletIn(a)) ? `Whale ${named(walletIn(a))}` : sayAlert(a, name(a), verb));

  // ---------- storage ----------
  function store() {
    localStorage.setItem(KEY, JSON.stringify(st.list.map(({ last, ...a }) => a)));
    sync();
    paint();
  }
  function save() {
    store();
    TG.soon();
  }
  /** the list as the chat knows it; what only this browser knows, seen or not, stays. What rang there a moment ago and not here is shown here too */
  function put(l) {
    const mine = new Map(st.list.map((a) => [a.id, a])),
      rang = [];
    st.list = l.map((a) => {
      const m = mine.get(a.id);
      if (m === a) return a;
      const r = (a.fires || 0) > (m?.fires || 0),
        n = { active: true, ...a, unseen: r || (!!m?.unseen && m.firedAt === a.firedAt) };
      if (r && Date.now() - a.firedAt < 60_000) rang.push(n);
      return n;
    });
    store();
    for (const a of rang) announce(a, row(a), say(a), a.op === 'below');
  }
  function saveLast() {
    clearTimeout(st.timer);
    st.timer = 0;
    const ids = new Set(st.list.map((a) => a.id));
    localStorage.setItem(
      LAST,
      JSON.stringify({ at: Date.now(), v: Object.fromEntries([...st.last].filter(([id]) => ids.has(id))) }),
    );
  }
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      st.list = load();
      sync();
      paint();
    }
    if (e.key === 'sl:alertSound') {
      st.sound = e.newValue !== '0';
      paint();
    }
    if (e.key === 'sl:alertNotify') {
      st.notify = e.newValue === '1';
      paint();
    }
  });
  window.addEventListener('pagehide', () => {
    if (st.list.length) saveLast();
  });
  function sync() {
    for (const [c, k] of charts())
      c?.setAlerts(
        st.list.filter((a) => a.k === k && a.metric === 'price' && a.active),
        hooks,
      );
  }
  const hooks = {
    move: (id, v) => {
      const a = st.list.find((x) => x.id === id),
        r = a && row(a);
      if (!r) return;
      a.value = +v.toFixed(pxDecimals(v));
      a.op = a.value >= val(r, a) ? 'above' : 'below';
      st.last.set(id, val(r, a));
      save();
      note(`Alert moved · ${say(a)}`);
    },
    remove: (id) => remove(id),
  };

  // ---------- sound ----------
  let audio = null;
  function prime() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    try {
      audio ||= new A();
      if (audio.state === 'suspended') audio.resume();
    } catch {
      /* the cards still show */
    }
  }
  for (const ev of ['pointerdown', 'keydown'])
    document.addEventListener(
      ev,
      () => {
        if (st.sound && st.list.length) prime();
      },
      { passive: true },
    );
  function play(kind, down, force) {
    if (!st.sound && !force) return;
    prime();
    if (!audio) return;
    const now = audio.currentTime + 0.015,
      notes = kind === 'set' ? [440, 554.37] : down ? [659.25, 523.25, 392] : [523.25, 659.25, 783.99],
      gap = kind === 'set' ? 0.07 : 0.11,
      len = kind === 'set' ? 0.18 : 0.42,
      vol = kind === 'set' ? 0.02 : 0.07;
    notes.forEach((f, i) => {
      const t = now + i * gap,
        o = audio.createOscillator(),
        g = audio.createGain();
      o.type = i === 1 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g);
      g.connect(audio.destination);
      o.start(t);
      o.stop(t + len + 0.02);
    });
  }

  // ---------- checking ----------
  function check(r) {
    if (!st.list.length || TG.held) return;
    let touched = false;
    for (const a of st.list) {
      if (a.k !== r.k || a.metric === 'liq') continue;
      const v = val(r, a);
      if (!Number.isFinite(v)) continue;
      if (a.metric === 'price') {
        const p = keptOne(a.k, a.value, v);
        if (p !== a.value) {
          a.value = p;
          st.last.delete(a.id);
          setTimeout(save);
        }
      } // set when this market was still written by the thousand
      const had = st.last.has(a.id),
        before = st.last.get(a.id),
        away = !st.seen.has(a.id) && had && Date.now() - st.lastAt > 60_000;
      st.seen.add(a.id);
      st.last.set(a.id, lastOf(a, before, v));
      touched = true;
      if (a.active && had && !met(a, before) && met(a, v) && !(a.repeat && a.firedAt && Date.now() - a.firedAt < COOL))
        fire(a, r, { v, away });
    }
    if (touched && !st.timer) st.timer = setTimeout(saveLast, 10_000);
    if (touched && isOpen() && !st.frame)
      st.frame = requestAnimationFrame(() => {
        st.frame = 0;
        tick();
      });
  }
  function trades(list) {
    if (!st.list.some((a) => a.active && a.metric === 'liq')) return;
    const last = list.reduce((m, t) => Math.max(m, t.t), 0); // the newest trade's own time: what the page is given when it connects can be hours old
    for (const t of list)
      if (t.liq && last - t.t < 60_000)
        for (const a of st.list) {
          if (!a.active || a.metric !== 'liq' || t.usd < a.value) continue;
          const r = S.rows.get(`${t.venue}:${t.sym}`),
            base = t.base || r?.base;
          if (a.scope === 'any' || (a.scope === 'coin' ? base === name(a) : a.k === `${t.venue}:${t.sym}`))
            if (!(a.firedAt && Date.now() - a.firedAt < LIQ_COOL)) fire(a, r || row(a), { t });
        }
  }
  // ---------- the wallets somebody follows ----------
  const HEAR = 100_000,
    followed = () => st.list.filter((a) => a.metric === 'whale'),
    whale = (w) => followed().find((a) => walletIn(a) === w);
  /** what they hold and what they did, asked every 45 seconds while there is one; the server reads each of them every minute */
  async function hear() {
    const l = followed();
    if (!l.length) {
      st.wh = null;
      return;
    }
    st.whAt = Date.now();
    const d = await fetch(`/api/whales?f=${l.map(walletIn).join(',')}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!d?.list) return;
    st.wh = d;
    const skew = Date.now() - d.at; // the clock of the server and the one of this browser
    if (!TG.held)
      for (const a of followed()) {
        const from = Math.max(st.last.get(a.id) || 0, a.firedAt || 0, a.createdAt || 0),
          news = d.moves.filter((m) => m.a === walletIn(a) && m.t + skew > from);
        if (!news.length || (a.firedAt && Date.now() - a.firedAt < COOL)) continue;
        st.last.set(a.id, Math.max(...news.map((m) => m.t)) + skew);
        fire(a, null, { moves: news, away: Date.now() - (news[0].t + skew) > 300_000 });
      }
    whales();
  }
  setInterval(() => {
    if (Date.now() - st.whAt > 45_000) hear();
  }, 5000);
  /** the star of a wallet: on, off */
  function follow(w) {
    const had = whale(w);
    if (had) return remove(had.id);
    if (followed().length >= 40) return note('Forty wallets at most.');
    st.list.unshift({
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      k: `wallet:${w}`,
      metric: 'whale',
      value: HEAR,
      repeat: true,
      active: true,
      createdAt: Date.now(),
    });
    save();
    prime();
    play('set');
    note(`Following ${shortOf(w)}. It rings when this wallet moves $100K or more, or a tenth of what it is worth.`);
    hear();
  }

  // another tab may have rung first, or removed the alert: the stored copy decides
  function fire(a, r, { v, t, away, moves } = {}) {
    const kept = read(KEY, []).find((x) => x.id === a.id);
    if (!kept || (kept.firedAt && kept.firedAt !== a.firedAt && Date.now() - kept.firedAt < 10_000)) {
      st.list = load();
      sync();
      paint();
      return;
    }
    a.firedAt = Date.now();
    a.fires = (a.fires || 0) + 1;
    a.unseen = true;
    if (!a.repeat) a.active = false;
    a.said = told(a, r, { v, t, away, moves });
    save();
    saveLast();
    announce(
      a,
      r,
      t ? `${t.base || r?.base} liquidation, ${usd(t.usd)}` : say(a),
      a.metric === 'move' ? v < 0 : t ? t.side === 'sell' : a.op === 'below',
    );
  }
  function announce(a, r, title, down) {
    play('fire', down);
    card(a, r, title);
    if (document.hidden) flag(title);
    if (st.notify && window.Notification?.permission === 'granted') {
      try {
        const n = new Notification(title, { body: a.said, tag: a.id, icon: '/prism.svg' });
        n.onclick = () => {
          window.focus();
          if (a.metric === 'whale') openWallet(walletIn(a));
          else if (r) openChart(r.k);
          n.close();
        };
      } catch {
        /* the card still shows */
      }
    }
  }
  // the tab's title carries the news while you are on another tab
  let kept = null;
  function flag(t) {
    if (kept == null) kept = document.title;
    document.title = `● ${t}`;
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && kept != null) {
      document.title = kept;
      kept = null;
    }
  });

  // ---------- cards and notes ----------
  const stack = el('<div class="al-cards" role="status" aria-live="polite"></div>');
  document.body.append(stack);
  function card(a, r, title) {
    stack.querySelector(`[data-id="${a.id}"]`)?.remove();
    const c = el(
      `<div class="al-card" data-id="${esc(a.id)}">${r ? logo(r) : ''}<div class="al-ct"><b>${esc(title)}</b><span>${esc(a.said)}</span></div><button class="al-x" type="button" aria-label="Dismiss">${ic('x')}</button><div class="al-ca"><button class="pillbtn accent" type="button" data-go>${a.metric === 'whale' ? 'See this whale' : 'Open chart'}</button>${a.repeat ? '' : '<button class="pillbtn" type="button" data-again>Set again</button>'}</div></div>`,
    );
    c.onclick = (e) => {
      if (e.target.closest('[data-go]') && a.metric === 'whale') openWallet(walletIn(a));
      else if (e.target.closest('[data-go]') && r) openChart(r.k);
      else if (e.target.closest('[data-again]')) rearm(a.id);
      else if (!e.target.closest('.al-x')) return;
      seen(a.id);
      c.remove();
    };
    stack.prepend(c);
    while (stack.children.length > 3) stack.lastChild.remove();
  }
  /** a card that is not one of your alerts: a new signal from the Screener */
  function tell({ id, row: r, icon, title, said, open: go }) {
    stack.querySelector(`[data-id="${id}"]`)?.remove();
    const c = el(
      `<div class="al-card" data-id="${esc(id)}">${r ? logo(r) : `<span class="sg-ic">${ic(icon)}</span>`}<div class="al-ct"><b>${esc(title)}</b><span>${esc(said)}</span></div><button class="al-x" type="button" aria-label="Dismiss">${ic('x')}</button><div class="al-ca"><button class="pillbtn accent" type="button" data-go>Open</button></div></div>`,
    );
    c.onclick = (e) => {
      if (e.target.closest('[data-go]')) go();
      else if (!e.target.closest('.al-x')) return;
      c.remove();
    };
    stack.prepend(c);
    while (stack.children.length > 3) stack.lastChild.remove();
    setTimeout(() => c.remove(), 45_000);
  }
  let noteT = 0;
  function note(msg, action, fn) {
    document.querySelector('.al-note')?.remove();
    clearTimeout(noteT);
    const n = el(
      `<div class="toast al-note" role="status"><span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}</div>`,
    );
    if (action)
      n.querySelector('button').onclick = () => {
        n.remove();
        fn();
      };
    document.body.append(n);
    noteT = setTimeout(() => n.remove(), action ? 6000 : 2600);
  }

  // ---------- changes ----------
  function add(r, spec, quiet) {
    const a = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      k: r.k,
      repeat: false,
      active: true,
      createdAt: Date.now(),
      ...spec,
    };
    if (a.metric === 'price') a.value = +a.value.toFixed(pxDecimals(a.value));
    const same = st.list.find((x) => alike(x, a));
    if (same) {
      Object.assign(same, { active: true, firedAt: null, unseen: false, repeat: a.repeat });
      st.list = [same, ...st.list.filter((x) => x !== same)];
    } else st.list.unshift(a);
    const v = val(r, a);
    if (Number.isFinite(v)) st.last.set((same || a).id, v);
    st.seen.add((same || a).id);
    save();
    saveLast();
    play('set');
    if (!quiet) note(`Alert set · ${say(a)}`);
    return same || a;
  }
  function addPrice(r, value) {
    return add(r, { metric: 'price', op: value >= r.mid ? 'above' : 'below', value });
  }
  function remove(id) {
    const i = st.list.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [a] = st.list.splice(i, 1);
    if (F.edit === id) {
      F.edit = null;
      F.text = '';
      form();
    }
    save();
    note(`Removed · ${say(a)}`, 'Undo', () => {
      st.list.splice(Math.min(i, st.list.length), 0, a);
      save();
    });
  }
  function rearm(id) {
    const a = st.list.find((x) => x.id === id),
      r = a && row(a);
    if (!a) return;
    const v = val(r, a);
    if (a.metric !== 'liq' && !Number.isFinite(v)) return note('No live value for this market right now');
    // ring the next time it reaches the level, from whichever side it is on now
    if (a.op) a.op = a.value >= v ? 'above' : 'below';
    Object.assign(a, { active: true, firedAt: null, unseen: false });
    if (Number.isFinite(v)) st.last.set(a.id, v);
    save();
    play('set');
    note(`Alert set · ${say(a)}`);
  }
  /** the level of an alert that follows something else: the liquidation of a position (mywallets.js). Should the price be past it already, it rings at the next one */
  function setLevel(id, v) {
    const a = st.list.find((x) => x.id === id);
    if (!a) return;
    a.value = +v.toFixed(pxDecimals(v));
    st.last.set(id, a.op === 'below' ? a.value * 2 : 0);
    save();
  }
  function seen(id) {
    let n = 0;
    for (const a of st.list)
      if (a.unseen && (!id || a.id === id)) {
        a.unseen = false;
        n++;
      }
    if (n) save();
  }

  // ---------- panel ----------
  const box = el(`<div class="al-panel" id="alertPanel" role="dialog" aria-label="Alerts" hidden>
    <div class="al-h"><button class="al-x" type="button" data-back aria-label="Back to the alerts" hidden>${ic('right')}</button><b>Alerts</b><span class="sub"></span><button class="al-x" type="button" data-close aria-label="Close alerts">${ic('x')}</button></div>
    <div id="alTg"></div>
    <button type="button" class="al-tg" id="alTgGo" hidden><span><b>Get these on your phone</b>Telegram, with Prism closed too</span><i>Connect</i></button>
    <form id="alForm" autocomplete="off"></form>
    <div class="al-list" id="alList"></div>
    <div class="al-f"><button type="button" class="al-sw" role="switch" id="alSound">Sound</button><button type="button" class="al-sw" role="switch" id="alNotify">Desktop</button><button type="button" class="al-sw" role="switch" id="alTele" hidden>Telegram</button><span class="grow"></span><button type="button" class="pillbtn" id="alTest">Test</button></div>
  </div>`);
  document.body.append(box);
  const q = (s) => box.querySelector(s),
    isOpen = () => !box.hidden;
  q('#alNotify').hidden = !window.Notification || matchMedia('(pointer: coarse)').matches; // a phone's browser shows none from a page
  // Telegram: connecting takes the panel's place, then gives it back
  const TG = createTelegram({ list: () => st.list, put, note, esc, show: () => ways() });
  let drawn = '';
  function ways() {
    const s = TG.step(),
      sub = q('.al-h .sub'),
      said = q('#alTg .al-say');
    box.classList.toggle('connecting', !!s);
    q('[data-back]').hidden = !s;
    q('.al-h b').textContent = s ? s.title : 'Alerts';
    const n = TG.people,
      all = n ? ` · ${n} ${n > 1 ? 'chats' : 'chat'}` : '',
      to = TG.chat ? `<a href="${esc(TG.chat)}" target="_blank" rel="noopener noreferrer">Telegram</a>` : 'Telegram',
      html = s
        ? ''
        : esc(TG.trouble) ||
          (TG.on ? `ring here and on ${to}${all}` : `ring while Prism is open${all && `${all} on ${to}`}`);
    if (st.sub !== html) {
      st.sub = html;
      sub.innerHTML = html;
    }
    sub.classList.toggle('bad', !s && !!TG.trouble);
    for (const [id, v] of [
      ['#alSound', st.sound],
      ['#alNotify', st.notify],
      ['#alTele', TG.on],
    ])
      q(id).setAttribute('aria-checked', String(v));
    q('#alTele').hidden = !TG.shown || !TG.linked;
    q('#alTgGo').hidden = !!s || !TG.shown || TG.linked;
    q('#alTele').title = TG.on && TG.who ? `Connected to ${TG.who}` : '';
    if ((s?.key || '') !== drawn) {
      drawn = s?.key || '';
      q('#alTg').innerHTML = s ? `${s.html}<div class="al-say" role="status"></div>` : '';
      if (s && isOpen()) q('#tgToken')?.focus();
    }
    const w = s && (said?.isConnected ? said : q('#alTg .al-say'));
    if (w) {
      w.textContent = s.said;
      w.classList.toggle('bad', s.bad);
      w.classList.toggle('waiting', !!s.wait);
    }
  }
  function place() {
    const b = st.anchor?.isConnected && st.anchor.getBoundingClientRect();
    if (innerWidth <= 760) {
      box.style.cssText = '';
      return;
    }
    const w = box.offsetWidth,
      right = b && b.width ? b.right : innerWidth - 12,
      top = b && b.width ? b.bottom + 6 : 90;
    box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, right - w))}px`;
    box.style.top = `${top}px`;
    box.style.maxHeight = `${innerHeight - top - 12}px`;
  }
  function open(o = {}) {
    if (o.anchor) st.anchor = o.anchor;
    else if (!isOpen()) st.anchor = [...document.querySelectorAll('[data-alerts]')].find((x) => x.offsetWidth) || null;
    Object.assign(F, {
      k: o.k || context()?.k || F.k,
      metric: o.metric || F.metric,
      text: o.text || '',
      edit: null,
      q: null,
      repeat: (o.metric || F.metric) === 'liq',
    });
    stack.replaceChildren();
    document.querySelector('#tipcard')?.setAttribute('hidden', ''); // the panel lists what the cards said
    box.hidden = false;
    TG.look();
    for (const b of document.querySelectorAll('[data-alerts]')) b.setAttribute('aria-expanded', 'true');
    form();
    paint();
    place();
    if (!matchMedia('(pointer: coarse)').matches) q('#alValue')?.focus();
  }
  function close() {
    if (!isOpen()) return;
    const inside = box.contains(document.activeElement);
    box.hidden = true;
    TG.back();
    seen();
    for (const b of document.querySelectorAll('[data-alerts]')) b.setAttribute('aria-expanded', 'false');
    if (inside) st.anchor?.focus?.();
  }
  const toggle = (anchor) => (isOpen() ? close() : open({ anchor }));
  const target = () => S.rows.get(F.k);
  /** what the form says right now: { spec } when it can be added, else { why } */
  function read1() {
    const r = target();
    if (!r) return { why: 'Pick a market.' };
    const m = F.metric,
      now = val(r, { metric: m, win: F.win }),
      t = F.text.trim();
    if (m !== 'liq' && !Number.isFinite(now)) return { why: `${VN(r.venue)} does not publish this for ${r.base}.` };
    let v = parseLevel(t, m === 'price' || m === 'oi' ? now : null);
    if (m === 'move') {
      v = Math.abs(parseLevel(t.replace('%', ''))) / 100;
    }
    if (m === 'funding') {
      v = parseLevel(t.replace('%', '')) / 100 / fUnit();
    }
    if (!t) return { why: '' };
    if (!Number.isFinite(v) || (m !== 'funding' && v <= 0))
      return { why: m === 'price' ? 'Type a price, or a change such as +2%.' : 'Type a number.' };
    if (m === 'move')
      return Math.abs(now) >= v
        ? { why: `${r.base} already moved ${pct(now)} in ${WINS[F.win]}. Pick a larger move.` }
        : { spec: { metric: m, win: F.win, value: v } };
    if (m === 'liq') return { spec: { metric: m, scope: F.scope, value: v } };
    if (m === 'price') v = +v.toFixed(pxDecimals(v));
    if (v === now) return { why: 'That is the value right now.' };
    return { spec: { metric: m, op: v > now ? 'above' : 'below', value: v } };
  }
  const HINT = {
    price: 'Type a price or pick a change. Above or below is worked out for you.',
    move: 'Rings on a move of this size, up or down.',
    funding: 'Type a rate. Above or below is worked out for you.',
    oi: 'Type an amount or pick a change.',
    liq: 'Rings on a single liquidation of at least this size.',
  };
  const CHIPS = {
    price: ['−5%', '−2%', '−1%', '+1%', '+2%', '+5%'],
    oi: ['−10%', '−5%', '+5%', '+10%'],
    move: ['1%', '2%', '3%', '5%', '10%'],
    funding: ['0'],
    liq: ['$10K', '$50K', '$100K', '$500K'],
  };
  function form() {
    const r = target(),
      m = F.metric,
      seg = (id, list, on) =>
        `<div class="seg small" data-seg="${id}">${list.map(([v, t]) => `<button type="button" data-v="${v}" class="${v === on ? 'on' : ''}" aria-pressed="${v === on}">${t}</button>`).join('')}</div>`;
    q('#alForm').innerHTML = `${
      F.q == null
        ? `<button type="button" class="al-mk" id="alMk" aria-label="Change market">${r ? `${logo(r)}<b>${esc(r.base)}</b><span>${vdot(r.venue)}${VN(r.venue)}</span>` : 'Pick a market'}<i>Change</i><em id="alNow"></em></button>`
        : `<input class="field full" id="alQ" type="search" placeholder="Find a market: SOL, TSLA, gold…" aria-label="Find a market" value="${esc(F.q)}"><div class="al-pick" id="alPick"></div>`
    }
      ${F.edit ? '' : seg('metric', KINDS, m)}
      ${m === 'move' ? seg('win', Object.entries(WINS), F.win) : ''}${
        m === 'liq'
          ? seg(
              'scope',
              [
                ['coin', `${esc(r?.base || '')}, every DEX`],
                ['market', r ? VN(r.venue) : ''],
                ['any', 'Any market'],
              ],
              F.scope,
            )
          : ''
      }
      <div class="al-in"><input class="field" id="alValue" inputmode="${m === 'price' || m === 'oi' ? 'text' : 'decimal'}" aria-label="Level" placeholder="${{ price: 'Price, or +2%', move: 'Move in %', funding: `% ${FUNIT_LABEL[FUNIT.u]}`, oi: '$5M, or +10%', liq: 'Size, e.g. $100K' }[m]}" value="${esc(F.text)}">
        <button class="pillbtn accent" type="submit">${F.edit ? 'Save' : 'Set alert'}</button></div>
      <div class="al-chips">${CHIPS[m].map((c) => `<button type="button" data-chip="${c}">${m === 'funding' ? 'When it changes sign' : c}</button>`).join('')}</div>
      <div class="al-say" id="alSay"></div>
      <label class="al-rep"><input type="checkbox" id="alRep" ${F.repeat ? 'checked' : ''}>${m === 'liq' ? 'Ring every time' : 'Ring every time, at most once every 5 minutes'}</label>`;
    if (F.q != null) pick();
    tick();
  }
  function pick() {
    const s = F.q.trim().toLowerCase(),
      hit = (r) => {
        const b = r.base.toLowerCase(),
          n = (r.name || '').toLowerCase();
        return !s
          ? 1
          : b === s
            ? 4
            : b.startsWith(s)
              ? 3
              : n.startsWith(s)
                ? 2
                : n.includes(s) || matches(r, s)
                  ? 1
                  : 0;
      };
    const l = [...S.rows.values()]
      .filter((r) => r.oi > 0)
      .map((r) => [hit(r), r])
      .filter(([h]) => h)
      .sort((a, b) => b[0] - a[0] || b[1].oi - a[1].oi)
      .slice(0, 7);
    q('#alPick').innerHTML = l.length
      ? l
          .map(
            ([, r], i) =>
              `<button type="button" data-pick="${esc(r.k)}" class="${i === 0 && s ? 'on' : ''}">${logo(r)}<b>${esc(r.base)}</b><span>${vdot(r.venue)}${VN(r.venue)}</span><em>${px(r.mid)}</em></button>`,
          )
          .join('')
      : '<div class="al-none">No market matches.</div>';
  }
  // live figures only: never touches what you are typing
  function tick() {
    const r = target(),
      now = q('#alNow');
    if (now && r)
      now.textContent =
        F.metric === 'move'
          ? `${pct(r[F.win])} in ${WINS[F.win]}`
          : F.metric === 'liq'
            ? ''
            : level({ metric: F.metric }, val(r, { metric: F.metric }));
    const { spec, why } = read1(),
      s = q('#alSay'),
      b = q('#alForm [type=submit]');
    if (s) {
      const d =
        spec && r && (spec.metric === 'price' || spec.metric === 'oi')
          ? ` · ${pct(spec.value / val(r, spec) - 1)} from now`
          : '';
      const text = spec
        ? `Rings ${spec.metric === 'liq' ? 'on ' : 'when '}${say({ k: F.k, ...spec }, 'goes ').replace(/^Any/, 'any')}${d}`
        : why || HINT[F.metric];
      if (s.textContent !== text) s.textContent = text;
      s.classList.toggle('bad', !spec && !!why);
    }
    if (b) b.disabled = !spec;
    for (const a of st.list) {
      const n = q(`#alList [data-id="${a.id}"] .al-far`);
      if (n) {
        const t = far(a);
        if (n.textContent !== t) n.textContent = t;
      }
    }
  }
  const ago = (t) => {
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1
      ? 'just now'
      : m < 60
        ? `${m} min ago`
        : m < 1440
          ? `${Math.round(m / 60)} h ago`
          : `${Math.round(m / 1440)} d ago`;
  };
  function far(a) {
    if (a.metric === 'whale') {
      const m = st.wh?.moves.find((x) => x.a === walletIn(a));
      return m ? `${sayMove(m)} · ${ago(m.t)}` : 'Rings on its next large move';
    }
    if (!a.active) return `Rang ${ago(a.firedAt || a.createdAt)}${a.said ? ` · ${a.said}` : ''}`;
    const again =
      a.repeat && a.fires
        ? ` · rang ${a.fires === 1 ? 'once' : `${a.fires} times`}, last ${ago(a.firedAt || a.createdAt)}`
        : a.repeat && a.metric !== 'liq'
          ? ' · every time'
          : '';
    if (a.metric === 'liq') return `Watching${again}`;
    const v = val(row(a), a);
    if (!Number.isFinite(v)) return `Waiting for live data${again}`;
    if (a.metric === 'move') return `${pct(v)} so far${again}`;
    return `Now ${level(a, v)}${a.metric === 'price' || a.metric === 'oi' ? ` · ${(Math.abs(a.value / v - 1) * 100).toFixed(2)}% away` : ''}${again}`;
  }
  function paint() {
    whales();
    const on = st.list.filter((a) => a.active).length,
      un = st.list.filter((a) => a.unseen).length;
    for (const b of document.querySelectorAll('[data-alerts] b')) {
      b.textContent = un || on || '';
      b.classList.toggle('new', un > 0);
      b.setAttribute('aria-label', un ? `${un} rang` : on ? `${on} set` : '');
    }
    if (!isOpen()) return;
    const item = (a) =>
      `<div class="al-row${a.active ? '' : ' off'}${a.unseen ? ' new' : ''}" data-id="${esc(a.id)}"><button type="button" class="al-go" data-go aria-label="Open ${esc(a.metric === 'whale' ? say(a) : `${name(a)} on the chart`)}">${a.metric === 'whale' ? `<span class="al-any al-wh">${ic('star')}</span>` : row(a) && a.scope !== 'any' ? logo(row(a)) : '<span class="al-any"></span>'}<span class="al-tx"><b>${esc(say(a))}${a.metric !== 'liq' && row(a) ? ` <span>${VN(row(a).venue)}</span>` : ''}</b><span class="al-far">${esc(far(a))}</span></span></button>${a.metric === 'whale' ? '' : a.active ? '<button type="button" data-edit>Edit</button>' : '<button type="button" data-again>Set again</button>'}<button type="button" class="al-x" data-rm aria-label="Remove: ${esc(say(a))}">${ic('x')}</button></div>`;
    const act = st.list.filter((a) => a.active),
      off = st.list.filter((a) => !a.active).sort((a, b) => (b.firedAt || 0) - (a.firedAt || 0)),
      l = q('#alList'),
      top = l.scrollTop;
    l.innerHTML =
      (off.length
        ? `<div class="al-g">Rang<button type="button" data-clear>Clear</button></div>${off.map(item).join('')}`
        : '') + (act.length ? `<div class="al-g">Watching</div>${act.map(item).join('')}` : '') ||
      '<div class="al-none">No alerts yet. Type a price above, or ' +
        (matchMedia('(pointer: coarse)').matches ? 'hold a finger on a chart' : 'right-click a chart') +
        ' at the level you want.</div>';
    l.scrollTop = top;
    ways();
  }
  box.addEventListener('input', (e) => {
    if (e.target.id === 'tgToken' && /\d{5,16}:[\w-]{30,60}/.test(e.target.value)) TG.save(e.target.value);
    if (e.target.id === 'alValue') {
      F.text = e.target.value;
      tick();
    }
    if (e.target.id === 'alQ') {
      F.q = e.target.value;
      pick();
    }
    if (e.target.id === 'alRep') F.repeat = e.target.checked;
  });
  function choose(k) {
    F.k = k;
    F.q = null;
    F.text = '';
    form();
    q('#alValue').focus();
  }
  box.addEventListener('keydown', (e) => {
    if (e.target.id !== 'alQ') return;
    const l = [...q('#alPick').querySelectorAll('button')],
      i = l.findIndex((x) => x.classList.contains('on'));
    if (e.key === 'Enter') {
      e.preventDefault();
      const b = l[Math.max(0, i)];
      if (b) choose(b.dataset.pick);
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      l.forEach((x, j) => x.classList.toggle('on', j === n));
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      F.q = null;
      form();
      q('#alMk').focus();
    }
  });
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'tgForm') return void TG.save(q('#tgToken').value);
    const { spec } = read1(),
      r = target();
    if (!spec || !r) return;
    if (F.edit) {
      const a = st.list.find((x) => x.id === F.edit);
      if (a) {
        Object.assign(a, spec, { k: r.k, repeat: F.repeat, active: true });
        const v = val(r, a);
        if (Number.isFinite(v)) st.last.set(a.id, v);
        note(`Alert changed · ${say(a)}`);
      }
      F.edit = null;
      save();
    } else add(r, { ...spec, repeat: F.repeat });
    F.text = '';
    form();
    q('#alValue').focus();
  });
  box.addEventListener('click', async (e) => {
    e.stopPropagation();
    const t = e.target,
      at = (s) => t.closest(s),
      id = at('[data-id]')?.dataset.id,
      a = st.list.find((x) => x.id === id);
    if (at('[data-close]')) close();
    else if (at('[data-back]')) TG.back();
    else if (at('[data-own]')) TG.own();
    else if (at('#alTele') || at('#alTgGo')) TG.toggle();
    else if (at('#tgPaste')) {
      const text = await navigator.clipboard?.readText?.().catch(() => null);
      if (text == null) return q('#tgToken')?.focus(); // the browser keeps its clipboard: pasted by hand
      if (q('#tgToken')) q('#tgToken').value = text.replace(/\s+/g, ' ');
      TG.save(text);
    } else if (at('#alMk')) {
      F.q = '';
      form();
      q('#alQ').focus();
    } else if (at('[data-pick]')) choose(at('[data-pick]').dataset.pick);
    else if (at('[data-seg] button')) {
      const b = at('button'),
        s = b.parentElement.dataset.seg;
      if (F[s] === b.dataset.v) return;
      F[s] = b.dataset.v;
      if (s === 'metric') {
        F.text = '';
        F.repeat = F.metric === 'liq';
      }
      form();
      q('#alValue').focus();
    } else if (at('[data-chip]')) {
      const c = at('[data-chip]').dataset.chip,
        r = target(),
        v = parseLevel(c, F.metric === 'price' || F.metric === 'oi' ? val(r, { metric: F.metric }) : null);
      F.text = F.metric === 'price' && Number.isFinite(v) ? v.toFixed(pxDecimals(v)) : c;
      q('#alValue').value = F.text;
      tick();
      q('#alValue').focus();
    } else if (at('[data-clear]')) {
      const gone = st.list.filter((x) => !x.active);
      st.list = st.list.filter((x) => x.active);
      save();
      note(`Cleared ${gone.length}`, 'Undo', () => {
        st.list.push(...gone);
        save();
      });
    } else if (a && at('[data-rm]')) remove(id);
    else if (a && at('[data-again]')) rearm(id);
    else if (a && at('[data-edit]')) {
      Object.assign(F, {
        edit: id,
        k: a.k,
        metric: a.metric,
        win: a.win || F.win,
        scope: a.scope || F.scope,
        repeat: !!a.repeat,
        q: null,
        text:
          a.metric === 'price'
            ? String(a.value)
            : a.metric === 'move'
              ? `${+(a.value * 100).toFixed(3)}%`
              : a.metric === 'funding'
                ? String(+(a.value * 100 * fUnit()).toFixed(6))
                : usd(a.value),
      });
      form();
      q('#alValue').focus();
      q('#alValue').select();
    } else if (a && at('[data-go]')) {
      close();
      if (a.metric === 'whale') openWallet(walletIn(a));
      else if (a.scope !== 'any' && row(a)) openChart(a.k);
    } else if (at('#alSound')) {
      st.sound = !st.sound;
      localStorage.setItem('sl:alertSound', st.sound ? '1' : '0');
      paint();
      if (st.sound) play('set');
    } else if (at('#alTest')) {
      play('fire', false, true);
      if (TG.on) TG.test();
    } else if (at('#alNotify')) {
      if (st.notify) st.notify = false;
      else {
        const p =
          Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        st.notify = p === 'granted';
        if (!st.notify) note("Notifications are blocked for this site. Allow them in the browser's site settings.");
      }
      localStorage.setItem('sl:alertNotify', st.notify ? '1' : '0');
      paint();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (isOpen() && !e.target.closest('#alertPanel, [data-alerts], .al-note, .al-cards')) close();
  });
  window.addEventListener('resize', () => {
    if (isOpen()) place();
  });
  setInterval(() => {
    if (isOpen()) tick();
  }, 1000);
  paint();
  /** the panel, ready for one market, next to the button that asked for it */
  function openFor(k, anchor) {
    if (isOpen()) close();
    st.anchor = anchor || null;
    open({ k });
  }
  hear();
  return {
    note,
    tell,
    /** the wallets somebody follows. said: { list, moves } of them, null before the first answer; wallets: their addresses */
    followed: {
      follow,
      follows: (w) => !!whale(w),
      get said() {
        return st.wh;
      },
      get wallets() {
        return followed().map(walletIn);
      },
    },
    check,
    trades,
    addPrice,
    add,
    remove,
    setLevel,
    open,
    openFor,
    close,
    toggle,
    sync,
    isOpen,
    bot: TG.bot,
    get list() {
      return st.list;
    },
  };
}
