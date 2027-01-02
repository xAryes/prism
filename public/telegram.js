// Telegram, from the page. Once a person has pressed Start in the bot, this browser and that chat share one list of alerts: what changes here is
// sent there, what changes there comes back here, and an alert reaches the phone when Prism is closed. A browser that never connected sends nothing.
// The bot itself is server/telegram.mjs. It is this machine's own, or Prism's, which another Prism runs (shared): then there is no bot to create, and the
// alerts connected are kept there.
import { stored as read, FUNIT } from '/format.js';
import { bare, sigOf } from '/alertwords.js';
import { qrSvg } from '/qr.js';
import { copyBtn } from '/copy.js';

const KEY = 'sl:tg'; // d: this browser's own secret; linked, on, who; v: the version of the list last seen; base: { alert: what it said then }; own: alerts only this browser holds
const BUSY = 'Prism does not answer. Try again.';
const SETS = 300, // what one question may bring: the server looks at as many alerts, and reads 90,000 characters
  ROOM = 70_000;

export function createTelegram({ list, put, show, note, esc }) {
  const kept = () => read(KEY, null) || {},
    keep = (x) => localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...x }));
  const T = {
    bot: null,
    here: false,
    shared: false,
    people: 0,
    trouble: '',
    step: null,
    url: '',
    until: 0,
    said: '',
    name: `prism_${Math.random().toString(36).slice(2, 7)}_bot`, // a username nobody has: Telegram wants it to end in bot
    drawn: '',
    busy: null,
    again: false,
    soonT: 0,
    waitT: 0,
    held: kept().linked ? Date.now() + 4000 : 0,
    gen: 0,
    fails: 0,
  };
  // An answer tells the connection as it was when it was asked. Whatever changes the connection from here (a switch, a disconnect, another way to connect)
  // moves T.gen on, and an answer asked before is dropped: it would bring back a chat that left, or a switch as it was.
  let line = Promise.resolve();
  /** one change of the connection at a time, in the order they were asked */
  const inLine = (f) => (line = line.then(f, f));
  /** why a question failed, for the line under the title */
  const why = (e) => String(e?.said || BUSY).replace(/ Try again\.$/, '');
  async function ask(act, body = {}) {
    const r = await fetch('/api/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ act, d: kept().d, ...body }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok)
      throw Object.assign(new Error(`status ${r.status}`), { said: (await r.json().catch(() => null))?.error });
    return r.json();
  }
  /** what the server says of itself and of this browser */
  function learn(s) {
    if ('bot' in s) {
      T.bot = s.bot;
      T.here = !!s.here;
      T.shared = !!s.shared;
      T.people = s.people || 0;
    }
    T.trouble = s.trouble || '';
    const K = kept();
    if (s.linked === true) {
      if (!K.linked || K.on !== s.on || K.who !== s.who) keep({ linked: true, on: s.on, who: s.who });
    } else if (s.linked === false && K.linked) keep({ linked: false, on: false, base: {}, own: [], v: -1 }); // a plain no: an error is not one
    show();
  }

  // ---------- one list on both sides ----------
  /** sends what changed here since the last time, takes what changed there; what changes while it is asked stays on top */
  function sync() {
    if (!kept().linked) return null;
    if (T.busy) {
      T.again = true;
      return T.busy;
    }
    return (T.busy = (async () => {
      const g = T.gen,
        K = kept(),
        base = K.base || {},
        sent = list().map(bare),
        was = new Map(sent.map((a) => [a.id, sigOf(a)])),
        sets = sent.filter((a) => base[a.id] !== was.get(a.id)),
        gone = Object.keys(base).filter((id) => !was.has(id)),
        ops = [],
        later = new Set(); // more than one question holds: they go with the next
      let room = ROOM,
        n = 0;
      for (const id of gone) (room -= id.length + 10) > 0 ? ops.push({ rm: id }) : later.add(id);
      for (const a of sets)
        n < SETS && (room -= JSON.stringify(a).length + 10) > 0 ? (n++, ops.push({ set: a })) : later.add(a.id);
      const r = await ask('sync', { v: K.v, ops, unit: FUNIT.u, now: Date.now() });
      if (g !== T.gen) return void (T.again = true); // the connection changed meanwhile: this answer tells the one before
      if (r.error || typeof r.linked !== 'boolean' || (r.linked && !r.list && r.v !== K.v))
        throw Object.assign(new Error('not a whole answer'), { said: r.error }); // nothing is taken from it
      T.fails = 0;
      if (!r.linked) return learn(r);
      const now = list(),
        cur = new Map(now.map((a) => [a.id, sigOf(bare(a))])),
        tried = new Set(ops.map((o) => o.set?.id)),
        own = [...(K.own || []).filter((id) => !tried.has(id)), ...(r.refused || [])].filter((id) => cur.has(id)),
        next = {};
      if (r.list) {
        const there = new Set(r.list.map((a) => a.id)),
          mine = new Map(now.map((a) => [a.id, a])),
          moved = (a) => later.has(a.id) || (cur.has(a.id) && cur.get(a.id) !== was.get(a.id)); // changed here and not said there yet
        put([
          ...now.filter((a) => !there.has(a.id) && (moved(a) || own.includes(a.id))),
          ...r.list
            .filter((a) => (!was.has(a.id) && !later.has(a.id)) || cur.has(a.id))
            .map((a) => (moved(a) ? mine.get(a.id) : a)),
        ]);
        for (const a of r.list) next[a.id] = sigOf(a);
      } else {
        for (const [id, s] of was) if (!later.has(id)) next[id] = s;
        for (const id of later) if (base[id] != null) next[id] = base[id]; // still to say: what was last agreed on stands
      }
      for (const id of own) if (was.has(id)) next[id] = was.get(id);
      keep({ v: r.v, base: next, own });
      learn(r);
      if (later.size) T.again = true;
    })()
      .catch((e) => {
        // asked again in a moment. After a minute of it the panel says so: the alerts may not ring in Telegram meanwhile
        if (++T.fails === 3) {
          T.trouble = why(e);
          show();
        }
      })
      .finally(() => {
        T.busy = null;
        T.held = 0;
        if (T.again) {
          T.again = false;
          soon();
        }
      }));
  }
  function soon() {
    if (!kept().linked) return;
    clearTimeout(T.soonT);
    T.soonT = setTimeout(sync, 300);
  }
  setInterval(() => {
    if (!document.hidden) sync();
  }, 20_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    sync();
    if (T.step === 'start' && !T.url && !T.said) start(); // its link ended behind another tab
  });
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) show();
  });
  sync();

  // ---------- connecting ----------
  const secret = () =>
    [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  async function start() {
    if (!kept().d) keep({ d: secret() });
    const g = ++T.gen;
    Object.assign(T, { step: 'start', url: '', said: '' });
    show();
    const l = await ask('link').catch((e) => ({ error: e.said || BUSY }));
    if (g !== T.gen) return; // another way was chosen meanwhile
    if (l.error) {
      T.said = l.error;
      return show();
    }
    T.url = l.url;
    T.until = l.until;
    show();
    wait();
  }
  /** Start is pressed in another app: asked every second and a half while the link lives, also behind a closed panel */
  function wait() {
    clearTimeout(T.waitT);
    T.waitT = setTimeout(async () => {
      if (!T.url) return;
      if (Date.now() > T.until - 5000) {
        T.url = '';
        if (T.step === 'start' && !document.hidden)
          start(); // a new link while somebody looks at the panel; behind another tab it waits for them
        else show();
        return;
      }
      const g = T.gen,
        s = await ask('state').catch(() => null);
      if (g !== T.gen) return; // another way was chosen meanwhile: this yes is not for it
      if (s?.linked !== true) return wait();
      T.gen++;
      Object.assign(T, { step: null, url: '' });
      keep({ v: -1, base: {}, own: [] });
      learn(s);
      note(`Telegram connected${s.who ? ` to ${s.who}` : ''}. A test message is on its way`); // to whom: a code somebody else scanned first would connect their chat
      sync();
      ask('test').catch(() => {});
    }, 1500);
  }
  /** token: what was pasted, the whole message of BotFather too: the token is found in it */
  async function save(text) {
    const token = String(text || '').match(/\d{5,16}:[\w-]{30,60}/)?.[0];
    if (!token) {
      T.said = String(text || '').trim() ? 'No token in there. It looks like 123456789:AAE…' : 'Nothing to paste yet.';
      return show();
    }
    if (T.saving) return;
    T.saving = true;
    T.said = '';
    show();
    const s = await ask('token', { token }).catch((e) => ({ error: e.said || BUSY }));
    T.saving = false;
    if (s.error) {
      T.said = s.error;
      return show();
    }
    learn(s);
    start();
  }
  /** the step on screen, or nothing */
  function step() {
    const phone = matchMedia('(pointer: coarse)').matches || innerWidth <= 760;
    if (T.step === 'bot')
      return {
        title: 'Create the bot',
        key: 'bot',
        html: `<ol class="tg-b">
        <li><p>Open BotFather, Telegram’s own bot</p><a class="pillbtn accent" href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer">Open BotFather</a></li>
        <li><p>Send it these three, one after the other</p><div class="tg-c">${['/newbot', 'Prism', T.name].map((x) => `<span><code>${x}</code>${copyBtn(x, `Copy ${x}`)}</span>`).join('')}</div></li>
        <li><p>Copy its whole answer and paste it here</p><form class="al-in" id="tgForm" autocomplete="off"><input class="field" id="tgToken" type="password" placeholder="Paste its answer" aria-label="The answer of BotFather, with the token" spellcheck="false"><button class="pillbtn" type="button" id="tgPaste">Paste</button></form></li></ol>`,
        said: T.said || 'You do this once. The token stays on this machine.',
        bad: !!T.said,
      };
    if (T.step === 'start')
      return {
        title: 'Connect Telegram',
        key: `start ${T.url} ${T.shared} ${T.here}`,
        html: `<div class="tg-s">${phone ? '' : `<div class="tg-qr">${T.url ? qrSvg(T.url) : ''}</div>`}<div class="tg-w"><p>${phone ? 'Open the bot, press Start, then Yes.' : 'Scan with your phone, press Start, then Yes.'}</p><a class="pillbtn accent${T.url ? '' : ' off'}" ${T.url ? `href="${esc(T.url)}" target="_blank" rel="noopener noreferrer"` : ''}>Open Telegram</a>${T.url ? copyBtn(T.url, 'Copy the link', 'tg-l') : ''}</div></div>${
          T.shared
            ? `<p class="tg-n">Prism’s bot keeps your alerts, so they ring when this machine is off.${T.here ? '<button type="button" data-own>Use a bot of your own</button>' : ''}</p>`
            : ''
        }`,
        said: T.said || (T.url ? 'Waiting for your yes in Telegram' : ''),
        bad: !!T.said,
        wait: !!T.url && !T.said,
      };
    return null;
  }
  async function toggle() {
    const K = kept();
    if (!K.linked) return T.bot || T.shared ? start() : T.here ? own() : null;
    const on = !K.on,
      g = ++T.gen;
    keep({ on });
    show();
    const s = await inLine(() => ask('switch', { on })).catch((e) => ({ error: e.said || BUSY }));
    if (g !== T.gen) return; // pressed again meanwhile: the last press decides
    if (s.error || typeof s.linked !== 'boolean') {
      keep({ on: !on });
      note(s.error || BUSY);
      return show();
    }
    learn(s);
    if (!s.on && s.linked) note('Telegram is off', 'Disconnect', leave);
  }
  /** the owner's other way: a bot of their own, whose token stays on this machine */
  function own() {
    clearTimeout(T.waitT);
    T.gen++; // the link that was waiting is given up: a yes that comes for it now is not followed
    Object.assign(T, { step: 'bot', url: '', said: '' });
    show();
  }
  async function leave() {
    const g = ++T.gen,
      s = await inLine(() => ask('leave')).catch((e) => ({ error: e.said || BUSY }));
    if (g !== T.gen) return;
    if (s.error || s.linked !== false) return note(s.error || BUSY); // said only once the other side has let go
    learn(s);
    note('Telegram disconnected');
  }

  return {
    bot: (x) => {
      if (x && (x.bot !== T.bot || !!x.here !== T.here || !!x.shared !== T.shared)) {
        T.bot = x.bot;
        T.here = !!x.here;
        T.shared = !!x.shared;
        show();
      }
    },
    soon,
    step,
    toggle,
    save,
    own,
    back: () => {
      T.step = null;
      show();
    },
    look: () => {
      const g = T.gen;
      return ask('state')
        .then((s) => {
          if (g === T.gen) learn(s);
        })
        .catch(() => {
          /* no Telegram on this server */
        });
    },
    test: async () => {
      const r = await ask('test').catch((e) => ({ error: e.said || BUSY }));
      if (r.error) note(r.error);
    },
    get shown() {
      return !!(T.bot || T.shared || T.here || kept().linked);
    },
    get linked() {
      return !!kept().linked;
    },
    get on() {
      const K = kept();
      return !!(K.linked && K.on);
    },
    get who() {
      return kept().who || '';
    },
    get trouble() {
      return T.trouble;
    },
    get chat() {
      return T.bot ? `https://t.me/${T.bot}` : '';
    },
    get people() {
      return T.here ? T.people : 0;
    },
    get held() {
      return T.held > Date.now();
    },
  };
}
