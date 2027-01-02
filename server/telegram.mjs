// Telegram: the alerts of Prism in a chat, whether a page is open or not.
// The bot belongs to whoever runs this server. Its token is given once, from this machine (or in PRISM_TELEGRAM_TOKEN), and kept in
// .cache/telegram.json, which only its owner can read; it is never sent to a page nor written in the log.
// A browser asks for a link, good for ten minutes; the person presses Start in Telegram, then Yes; from then on that browser and that chat share one list
// of alerts, and a change on one side shows on the other. The list is checked here every second against the markets the pages see.
// What reaches a chat is written here, never by a page: a link can be sent to somebody else, and a page can say anything.
// A token cannot come with open code: whoever reads it can write to every chat. So one Prism runs Prism's bot, and a Prism that has no bot of its own
// passes on what its pages ask (PRISM_TELEGRAM_HOME says to whom). The list is then kept and watched there, also when this machine is off.
// In the chat: "SOL" gives its price, "SOL 65" or "NVDA +3%" sets an alert. In a group: /p SOL, /alert SOL 65, by its admins.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { markets, find, row, leadOf, quoted, isFresh, onTrade } from './store.mjs';
import { nameOf, classify } from './taxonomy.mjs';
import { movesOf, star } from './whales.mjs';
import { assetStats } from './combined.mjs';
import { pricePicture } from './alertpic.mjs';
import { px, usd, pct, rateIn, pxDecimals, esc, FUNIT_LABEL } from '../public/format.js';
import {
  WINS,
  COOL,
  LIQ_COOL,
  parseLevel,
  valueOf,
  met,
  lastOf,
  sayAlert,
  told,
  alike,
  bare,
  walletIn,
} from '../public/alertwords.js';
import { rowOne, tradeOne } from '../public/unit.js';
import { ROOT, inData, BOT_HOME } from './config.mjs';

const FILE = inData('telegram.json');
const API = process.env.PRISM_TELEGRAM_API || 'https://api.telegram.org';
const MAX_CHATS = 10_000,
  MAX_ALERTS = 100,
  CODE_MS = 600_000,
  MAX_CODES = 200_000,
  MAX_SETS = 300,
  MAX_WHALES = 20, // wallets one chat may follow: this server reads two hundred for everybody
  LATE = 15 * 60_000;
const S = { token: null, bot: null, offset: 0, chats: {} }; // chats: id → { id, who, list, v, on, unit, devices: { id: when }, last: { alert: [value, when] } }
const codes = new Map(),
  asking = new Map(),
  asked = new Map(),
  homes = new Map(); // links waiting for Start, then for a yes; the link of each browser that waits; who asked for one, and when; the chat of each browser
const drop = (code) => {
  const x = codes.get(code);
  if (!x) return;
  codes.delete(code);
  if (asking.get(x.d) === code) asking.delete(x.d);
};
let getCandles = null,
  link = () => null,
  trouble = null,
  refused = false,
  hearing = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- what is kept ----------
let saveT = 0,
  writing = false,
  fromEnv = false; // the token came with PRISM_TELEGRAM_TOKEN: it is not written down, so taking the variable away takes the bot away
const kept = () => JSON.stringify(fromEnv ? { ...S, token: null } : S);
/** soon, and without holding the server while the disk writes: with many chats the file is long. The more chats, the less often */
function save() {
  saveT ||= setTimeout(write, Math.min(10_000, 800 + 20 * Object.keys(S.chats).length));
}
async function write() {
  saveT = 0;
  if (writing) return save();
  writing = true;
  try {
    const tmp = `${FILE}.tmp`;
    await fs.promises.writeFile(tmp, kept(), { mode: 0o600 });
    await fs.promises.rename(tmp, FILE);
  } catch (e) {
    console.warn('[telegram] not saved:', e.code || e.message);
  }
  writing = false;
}
/** at once: a token, a chat that joins */
function saveNow() {
  clearTimeout(saveT);
  saveT = 0;
  try {
    const tmp = `${FILE}.new`;
    fs.writeFileSync(tmp, kept(), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  } catch (e) {
    console.warn('[telegram] not saved:', e.code || e.message);
  }
}
function load() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    for (const k of Object.keys(S)) if (d[k] != null) S[k] = d[k];
    fs.chmodSync(FILE, 0o600);
    for (const c of Object.values(S.chats)) for (const d of Object.keys(c.devices)) homes.set(d, c.id);
  } catch {
    /* first run */
  }
  if (process.env.PRISM_TELEGRAM_TOKEN) {
    S.token = process.env.PRISM_TELEGRAM_TOKEN.trim();
    fromEnv = true;
  }
  if (!S.token) S.bot = null; // a bot nobody listens to is no bot
}

// ---------- talking to Telegram ----------
/** One question. The address holds the token: it never goes into an error or the log. */
async function call(method, body = {}, { ms = 20_000, token = S.token, signal } = {}) {
  const form = body instanceof FormData;
  let r;
  try {
    r = await fetch(`${API}/bot${token}/${method}`, {
      method: 'POST',
      body: form ? body : JSON.stringify(body),
      headers: form ? {} : { 'content-type': 'application/json' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms),
    });
  } catch (e) {
    throw Object.assign(new Error(signal?.aborted ? 'stopped' : 'no answer'), { code: 0 });
  }
  const d = await r.json().catch(() => null);
  if (d?.ok) return d.result;
  throw Object.assign(new Error(d?.description || `status ${r.status}`), {
    code: d?.error_code || r.status,
    wait: d?.parameters?.retry_after,
  });
}
// Each chat has a line of its own: its messages keep their order, and nobody waits for somebody else's chat. Telegram takes about thirty messages a second from
// one bot: RATE stays under it. Without a network everything waits, a quarter of an hour at most.
const RATE = 24,
  HANDS = 12,
  lines = new Map(),
  full = []; // full: the last chats Telegram found too fast
let flying = 0,
  nextT = 0,
  fullT = 0,
  downT = 0,
  fails = 0,
  failedT = 0,
  goT = 0;
// Telegram takes about a message a second in a chat and twenty a minute in a group. Each chat is held under both here, so that none is refused for its own
// speed: a refusal then says something of the bot as a whole. Without it, two chats made to talk a lot paused everybody's alerts.
const GROUP_MIN = 19,
  WAITING = 60,
  pace = new Map(); // chat → { at: not before, sent: when its messages of the last minute left }
function paced(chat, t) {
  let p = pace.get(chat);
  if (!p) pace.set(chat, (p = { at: 0, sent: [] }));
  while (p.sent.length && t - p.sent[0] > 60_000) p.sent.shift();
  if (pace.size > 4000)
    for (const [k, x] of pace) {
      if (x !== p && x.at < t && !(x.sent.length && t - x.sent.at(-1) < 60_000)) pace.delete(k);
      if (pace.size <= 3000) break;
    }
  return p;
}
const post = (chat, method, body, or) =>
  new Promise((done) => {
    const l = lines.get(chat) || { chat, q: [], busy: false, at: pace.get(chat)?.at || 0 };
    if (l.q.length >= WAITING) return done(null); // a chat that is written to faster than it can be: the newest is let go
    lines.set(chat, l);
    l.q.push({ method, body, or, until: Date.now() + LATE, done });
    go();
  });
function go() {
  clearTimeout(goT);
  const t = Date.now();
  let then = Infinity;
  for (const l of lines.values()) {
    if (l.busy) continue;
    while (l.q.length && (!S.token || t > l.q[0].until)) l.q.shift().done(null);
    if (!l.q.length) {
      lines.delete(l.chat);
      continue;
    }
    const at = Math.max(l.at, nextT, fullT, downT);
    if (at > t) {
      then = Math.min(then, at);
      continue;
    }
    if (flying >= HANDS) break;
    nextT = Math.max(nextT, t - 120) + 1000 / RATE;
    give(l);
  }
  if (then < Infinity) goT = setTimeout(go, Math.max(2, then - Date.now()));
}
async function give(l) {
  const x = l.q[0],
    began = Date.now(),
    end = (r) => {
      l.q.shift();
      x.done(r);
    };
  const p = paced(l.chat, began);
  p.sent.push(began);
  l.at = p.at = Math.max(
    l.at,
    began + 1000,
    +l.chat < 0 && p.sent.length >= GROUP_MIN ? p.sent.at(-GROUP_MIN) + 60_500 : 0,
  );
  l.busy = true;
  flying++;
  lines.delete(l.chat);
  lines.set(l.chat, l); // the next one served is somebody else
  try {
    const r = await call(x.method, typeof x.body === 'function' ? x.body() : x.body);
    fails = 0;
    x.or?.got?.(r);
    end(r);
  } catch (e) {
    const t = Date.now(),
      ms = (e.wait || 2) * 1000 + 250;
    if (e.code === 429) {
      l.at = p.at = t + ms;
      // two chats at once: it is the bot that goes too fast. A chat that was sent a lot in the last minute met its own limit, and says nothing of the others
      if (p.sent.length < 12) {
        if (full.some((y) => y.chat !== l.chat && t - y.t < 1500)) fullT = t + ms;
        full.push({ chat: l.chat, t });
        if (full.length > 20) full.shift();
      }
    } else if (e.code === 403) {
      leave(l.chat);
      for (const y of l.q.splice(0)) y.done(null);
    } // the person blocked the bot
    else if (e.code >= 400 && e.code < 500) {
      if (x.or) Object.assign(x, { method: x.or.method, body: x.or.body, or: null });
      else {
        if (!/not modified/.test(e.message)) console.warn('[telegram]', x.method, e.message);
        end(null);
      }
    } else if (began >= failedT) {
      failedT = t;
      downT = t + Math.min(30_000, 1500 * 2 ** Math.min(5, fails++));
    } // no network, or Telegram is down: one wait for all that failed together
  }
  l.busy = false;
  flying--;
  go();
}
/** text in HTML; pic: { png, id }, id being the name Telegram gave it the first time it was sent; keys: rows of buttons */
function send(chat, text, { pic, keys } = {}) {
  const k = keys?.length ? { inline_keyboard: keys } : null,
    plain = {
      method: 'sendMessage',
      body: {
        chat_id: chat,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...(k ? { reply_markup: k } : {}),
      },
    };
  if (!pic) return post(chat, plain.method, plain.body);
  const body = () => {
    const b = { chat_id: chat, caption: text, parse_mode: 'HTML', ...(k ? { reply_markup: k } : {}) };
    if (pic.id) return { ...b, photo: pic.id };
    const f = new FormData();
    for (const [n, v] of Object.entries(b)) f.set(n, typeof v === 'object' ? JSON.stringify(v) : String(v));
    f.set('photo', new Blob([pic.png], { type: 'image/png' }), 'prism.png');
    return f;
  };
  return post(chat, 'sendPhoto', body, {
    ...plain,
    got: (r) => {
      pic.id ||= r?.photo?.at(-1)?.file_id;
    },
  }); // a picture refused is not an alert lost
}

// ---------- the chats and their lists ----------
const newId = () => `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
function chatOf(id, from) {
  const c = S.chats[id];
  if (c) {
    if (from) c.who = whoIs(from);
    return c;
  }
  if (Object.keys(S.chats).length >= MAX_CHATS) return null;
  return (S.chats[id] = {
    id,
    who: from ? whoIs(from) : '',
    list: [],
    v: 1,
    on: true,
    unit: 'h',
    devices: {},
    last: {},
  });
}
const whoIs = (u) => String(u.first_name || u.username || 'Telegram').slice(0, 40),
  chatBy = (d) => S.chats[homes.get(d)];
const changed = (c) => {
  c.v++;
  const ids = new Set(c.list.map((a) => a.id));
  for (const id of Object.keys(c.last)) if (!ids.has(id)) delete c.last[id];
  save();
};
/** a browser and a chat, together or no longer; one that has twenty browsers gives up the oldest */
function join(c, d) {
  part(d);
  const old = Object.keys(c.devices).sort((a, b) => c.devices[a] - c.devices[b]);
  while (old.length > 19) part(old.shift());
  c.devices[d] = Date.now();
  homes.set(d, c.id);
}
function part(d) {
  const c = chatBy(d);
  if (c) {
    delete c.devices[d];
    if (c.by) delete c.by[d];
  }
  homes.delete(d);
}
function leave(id) {
  const c = S.chats[id];
  if (!c) return;
  for (const d of Object.keys(c.devices)) homes.delete(d);
  delete S.chats[id];
  save();
}
/** an alert as a page sends it, or null when it is not one */
function clean(a) {
  if (
    !a ||
    typeof a.id !== 'string' || // a number passes the test below and can then never be removed by its name
    !/^[\w-]{6,40}$/.test(a.id) ||
    a.id in {} || // "constructor": the last values are kept under the id of each alert
    typeof a.k !== 'string' ||
    !(a.metric === 'whale' ? /^wallet:0x[0-9a-f]{40}$/ : /^[a-z]{2,20}:[\w./-]{1,40}$/i).test(a.k) ||
    !Number.isFinite(a.value)
  )
    return null;
  if (
    a.metric === 'move'
      ? !Object.hasOwn(WINS, a.win)
      : a.metric === 'liq'
        ? !['any', 'coin', 'market'].includes(a.scope)
        : a.metric !== 'whale' && (!['price', 'funding', 'oi'].includes(a.metric) || !['above', 'below'].includes(a.op))
  )
    return null;
  const n = (v) => (Number.isFinite(v) ? v : undefined);
  return bare({
    ...a,
    op: ['move', 'liq', 'whale'].includes(a.metric) ? undefined : a.op,
    win: a.metric === 'move' ? a.win : undefined,
    scope: a.metric === 'liq' ? a.scope : undefined,
    on: a.metric === 'price' && a.on === 'mark' ? 'mark' : undefined,
    of: /^[\w-]{1,24}$/.test(a.of || '') ? a.of : undefined,
    repeat: a.metric === 'whale' || !!a.repeat,
    active: a.active !== false,
    createdAt: n(a.createdAt),
    firedAt: n(a.firedAt),
    fires: n(a.fires),
    said: words(a.said),
  });
}
/** What an alert said when it rang, as a page or another Prism tells it: it is shown to the other browsers of the chat. Words and figures only: nothing that reads as an address or a name to write to */
function words(s) {
  const t = s ? String(s).slice(0, 200) : '';
  return t && !/[a-z0-9]\.[a-z]{2,}|\/\/|@|www\./i.test(t) ? t : undefined;
}

// ---------- the markets, as the pages see them ----------
/** a market's row, its price for one coin */
const rowOf = (k) => {
  const m = find(k);
  return m ? rowOne({ ...row(m) }) : null;
};
const listed = (base) => [...markets.values()].filter((m) => m.base === base && m.oi > 0),
  leader = (base) => leadOf(listed(base));
/** "sol", "$SOL", "SOL-PERP", "nvidia" → SOL, NVDA */
function assetOf(text) {
  const t = text.trim().replace(/^[$/#]/, ''),
    up = t.toUpperCase(),
    all = new Set();
  for (const m of markets.values()) if (m.oi > 0) all.add(m.base);
  for (const w of [up, up.replace(/[-/ ]?(PERP|USDC|USDT|USD)$/, '')]) if (all.has(w)) return w;
  const l = t.toLowerCase();
  if (l.length < 3) return null;
  let near = null;
  for (const b of all) {
    const n = String(nameOf(b) || '').toLowerCase();
    if (n === l) return b;
    if (l.length > 3 && n.startsWith(l)) near ||= b;
  }
  return near;
}
const title = (a) =>
  a.metric === 'liq' && a.scope === 'any'
    ? 'Any market'
    : find(a.k)?.base ||
      a.k
        .split(':')[1]
        .replace(/[^\w-]+/g, ' ')
        .slice(0, 20); // a market that is gone: its name, and nothing that could be an address
const say = (a, c, verb) => sayAlert(a, title(a), verb, c.unit);
/** the last hours of a price as light; what is not known within a second and a half is left out. The same one for all who ask within twenty seconds */
const drawn = new Map();
function picture(m, { hours = 24, level = null, up = true } = {}) {
  const t = Date.now(),
    id = `${m.k} ${hours} ${level} ${up}`,
    had = drawn.get(id);
  if (had && t - had.t < 20_000) return had.p;
  for (const [k, x] of drawn) {
    if (t - x.t < 20_000) break;
    drawn.delete(k);
  }
  const p = draw(m, hours, level, up).then((png) => (png ? { png, id: null } : null));
  drawn.delete(id);
  drawn.set(id, { t, p });
  return p;
}
async function draw(m, hours, level, up) {
  try {
    const n = m.mult > 1 ? m.mult : 1,
      [tf, count] = hours <= 2 ? ['1m', hours * 60] : ['5m', hours * 12];
    const from = m.venue !== 'pacifica' ? m : leadOf(listed(m.base).filter((x) => x.venue !== 'pacifica' && quoted(x))); // Pacifica's few candle calls are for the charts
    const got =
        from && getCandles
          ? await Promise.race([getCandles(from.venue, from.sym, tf, count), wait(1500)]).catch(() => null)
          : null,
      k = from?.mult > 1 ? from.mult : 1,
      now = m.mid ?? m.mark;
    const pts =
      got?.candles?.length > 8
        ? got.candles.slice(-count).map((x) => [x.time, x.close / k])
        : (m.hist || []).map(([t, p]) => [t, p / n]);
    if (now > 0) pts.push([Math.floor(Date.now() / 1000), now / n]);
    return pricePicture(pts, { level, up });
  } catch {
    return null;
  }
}
const page = (base) => {
  const l = link();
  return l ? [{ text: `Open ${base}`, url: `${l}/coin/${encodeURIComponent(base)}` }] : [];
};

// ---------- ringing ----------
/** checked: what an alert watches, now and the last time it was looked at */
function round() {
  const t = Date.now(),
    rows = new Map(),
    stars = new Set();
  let any = false;
  for (const c of Object.values(S.chats)) {
    try {
      const rang = [];
      for (const a of c.list) {
        if (a.metric === 'liq') continue;
        if (a.metric === 'whale') {
          const w = walletIn(a),
            l =
              a.active && !(a.firedAt && t - a.firedAt < COOL)
                ? movesOf([w], c.last[a.id]?.[0] ?? a.createdAt ?? t)
                : [];
          stars.add(w);
          if (l.length) {
            c.last[a.id] = [l[0].t, t];
            rang.push([a, null, { moves: l }]);
          }
          continue;
        }
        if (!rows.has(a.k)) {
          const m = find(a.k);
          rows.set(a.k, m && isFresh(m) ? rowOf(a.k) : null);
        }
        const r = rows.get(a.k),
          v = r ? valueOf(r, a) : null;
        if (!Number.isFinite(v)) continue;
        const had = c.last[a.id];
        c.last[a.id] = [lastOf(a, had?.[0], v), t];
        any = true;
        if (a.active && had && !met(a, had[0]) && met(a, v) && !(a.repeat && a.firedAt && t - a.firedAt < COOL))
          rang.push([a, r, { v, away: t - had[1] > 60_000 }]);
      }
      if (rang.length) ring(c, rang);
    } catch (e) {
      failed(c, e);
    }
  }
  star(stars);
  if (any && t - (S.at || 0) > 60_000) {
    S.at = t;
    save();
  } // the last values seen, so that what is crossed during a restart still rings
}
function trade(t0) {
  if (!t0.liq || Date.now() - (t0.t || 0) > 60_000) return;
  let t = null;
  for (const c of Object.values(S.chats)) {
    try {
      const rang = [];
      for (const a of c.list) {
        if (!a.active || a.metric !== 'liq' || t0.usd < a.value || (a.firedAt && Date.now() - a.firedAt < LIQ_COOL))
          continue;
        if (a.scope === 'any' || (a.scope === 'coin' ? t0.base === find(a.k)?.base : a.k === `${t0.venue}:${t0.sym}`))
          rang.push([a, rowOf(`${t0.venue}:${t0.sym}`), { t: (t ||= tradeOne({ ...t0 })) }]);
      }
      if (rang.length) ring(c, rang);
    } catch (e) {
      failed(c, e);
    }
  }
}
/** The alerts of one chat could not be looked at. Both rounds run where nothing else would catch it: one alert on a market half read stopped the server, and again at each start. Said once in ten minutes */
function failed(c, e) {
  if (!often(`failed ${c.id}`, 1, 600_000))
    console.warn('[telegram] the alerts of one chat could not be read:', e?.message);
}
function ring(c, rang) {
  const t = Date.now();
  for (const [a, r, x] of rang) {
    a.firedAt = t;
    a.fires = (a.fires || 0) + 1;
    if (!a.repeat) a.active = false;
    a.said = told(a, r, x, c.unit);
  }
  changed(c);
  if (!c.on) return;
  if (rang.length > 3) {
    // a fast market: one message, not ten. Telegram takes 4,096 characters: a hundred alerts at once go in several
    const l = rang.map(([a]) => `${esc(say(a, c))} · ${esc(a.said)}`);
    for (let i = 0, n = 0; i < l.length; i = n) {
      let size = 0;
      while (n < l.length && (n === i || size + l[n].length < 3600)) size += l[n++].length + 1;
      send(
        c.id,
        `<b>${i || n < l.length ? `${i + 1} to ${n} of ${l.length}` : l.length} alerts</b>\n${l.slice(i, n).join('\n')}`,
      );
    }
    return;
  }
  for (const [a, r, x] of rang) tell(c, a, r, x);
}
const again = (a) =>
  a.repeat
    ? { text: a.metric === 'whale' ? 'Stop following' : 'Stop this alert', callback_data: `r:${a.id}` }
    : { text: 'Set again', callback_data: `a:${a.id}` };
async function tell(c, a, r, x = {}) {
  if (a.metric === 'whale') {
    const l = link();
    return void send(c.id, `<b>${esc(say(a, c))}</b>\n${esc(a.said || '')}`, {
      keys: [[again(a), ...(l ? [{ text: 'See this whale', url: `${l}/positions?w=${walletIn(a)}` }] : [])]],
    });
  }
  const m = find(r?.k || a.k),
    head = x.t ? `${x.t.base || title(a)} liquidation, ${usd(x.t.usd)}` : say(a, c),
    up = x.t ? x.t.side !== 'sell' : a.metric === 'move' ? !(x.v < 0) : a.op !== 'below';
  const pic = m
    ? await picture(m, {
        hours: x.t || (a.metric === 'move' && a.win !== 'ch24') ? 2 : 24,
        level: a.metric === 'price' ? a.value : x.t ? x.t.p : null,
        up,
      })
    : null;
  send(c.id, `<b>${esc(head)}</b>\n${esc(a.said || '')}`, { pic, keys: [[again(a), ...(m ? page(m.base) : [])]] });
}

// ---------- what a person writes in the chat ----------
const HELP =
  'Send an asset for its price: <b>SOL</b>\nAdd a level for an alert: <b>SOL 65</b>, <b>NVDA +3%</b>\n/alerts shows yours, /stop ends them.';
const GROUP =
    'For everybody here:\n<b>/p SOL</b> gives its price\n<b>/alert SOL 65</b> sets an alert\n/alerts shows them, /stop ends them.',
  ADMINS = 'Only an admin of this group can do that.';
/** the three largest assets and the largest stock, to press for who has just arrived */
const first = () => {
  const l = assetStats()
      .filter((x) => x.oi > 0)
      .sort((a, b) => b.oi - a.oi),
    s = l.find((x) => classify(x.base).group === 'Stocks'),
    top = l.filter((x) => x !== s).slice(0, 3);
  return [...top, ...(s ? [s] : [])].map((x) => ({ text: x.base, callback_data: `c:${x.base}` }));
};
const NONE = (id) => `No alert set.\nSend one: <b>${+id < 0 ? '/alert ' : ''}SOL 65</b>`; // a group's number is below zero
const list = (c) => {
  const on = c.list.filter((a) => a.active);
  return on.length
    ? {
        text: `<b>${on.length === 1 ? '1 alert' : `${on.length} alerts`}</b>\n${on.map((a) => `${esc(say(a, c))}${far(a)}`).join('\n')}`,
        keys: on.slice(0, 20).map((a) => [{ text: `Remove ${say(a, c)}`.slice(0, 60), callback_data: `r:${a.id}` }]),
      }
    : { text: NONE(c.id), keys: [] };
};
const far = (a) => {
  const v = valueOf(rowOf(a.k), a);
  return (a.metric === 'price' || a.metric === 'oi') && v > 0
    ? ` · ${(Math.abs(a.value / v - 1) * 100).toFixed(2)}% away`
    : '';
};
/** a price alert on the leading market of an asset */
function setPrice(c, base, value) {
  const m = leader(base),
    r = m && rowOf(m.k);
  if (!(r?.mid > 0) || !(value > 0)) return null;
  value = +value.toFixed(pxDecimals(value));
  const a = {
      id: newId(),
      k: m.k,
      metric: 'price',
      op: value >= r.mid ? 'above' : 'below',
      value,
      repeat: false,
      active: true,
      createdAt: Date.now(),
    },
    same = c.list.find((x) => alike(x, a));
  if (same) Object.assign(same, { active: true, firedAt: undefined });
  else {
    if (c.list.length >= MAX_ALERTS) return null;
    c.list.unshift(a);
  }
  c.last[(same || a).id] = [r.mid, Date.now()];
  c.on = true;
  changed(c);
  return same || a; // set from the chat: it answers in the chat, also when the page had switched it off
}
async function card(chat, base) {
  const m = leader(base),
    s = assetStats().find((x) => x.base === base),
    r = m && rowOf(m.k);
  if (!r || !s) return send(chat, `No live price${listed(base).length ? ` for ${esc(base)}` : ''} right now.`); // a name nobody trades is not repeated: it can come from a button nobody drew
  const name = nameOf(base),
    c = S.chats[chat],
    u = c?.unit || 'h',
    key = (d) => ({ text: `🔔 ${d > 0 ? '+' : '−'}${Math.abs(d)}%`, callback_data: `p:${base}:${d}` });
  const text = `<b>${esc(base)}</b>${name && name !== base ? ` ${esc(name)}` : ''}\n<b>${px(r.mid)}</b>  ${pct(s.ch24)} in 24h\nOpen interest ${usd(s.oi)}${s.fund != null ? ` · funding ${rateIn(s.fund, u)}${FUNIT_LABEL[u]}` : ''}`;
  return send(chat, text, {
    pic: await picture(m, { up: !(s.ch24 < 0) }),
    keys: [[key(-5), key(-2), key(2), key(5)], ...(link() ? [page(base)] : [])],
  });
}
/** what was written, without the bot's name nor the word that only says what follows: "/p@prism_bot SOL" is SOL */
const me = () => String(S.bot?.username).toLowerCase(),
  plain = (t) =>
    t
      .trim()
      .slice(0, 120)
      .replace(/^(\/\w+)@\w+/, '$1')
      .replace(new RegExp(`^@${me()}\\b\\s*`, 'i'), '')
      .replace(/^\/(p|price|alert)\s+(?=\S)/i, '');
/** in a group, is this said to the bot: a command of its own, its name, or an answer to one of its messages */
const toMe = (m) => {
  const t = m.text.trim(),
    to = /^\/\w+@(\w+)/.exec(t)?.[1];
  return to
    ? to.toLowerCase() === me()
    : /^\/(p|price|alert|alerts|stop|help|start)\b/i.test(t) ||
        t.toLowerCase().startsWith(`@${me()}`) ||
        m.reply_to_message?.from?.id === S.bot?.id;
};
/** may this person change the alerts of this chat: their own always, a group's when they run it */
const admins = new Map();
async function may(chat, from, as, age = 300_000) {
  if (chat.type === 'private' || as?.id === chat.id) return true; // the last: an admin who writes in the name of the group
  const k = `${chat.id}:${from?.id}`,
    had = admins.get(k);
  if (had && Date.now() - had.t < age) return had.yes;
  const r = await call('getChatMember', { chat_id: chat.id, user_id: from?.id }).catch(() => null);
  if (!r) return null; // Telegram did not say: neither yes nor no
  const yes = ['creator', 'administrator'].includes(r.status);
  admins.set(k, { yes, t: Date.now() });
  if (admins.size > 5000) admins.delete(admins.keys().next().value);
  return yes;
}
async function heard(m) {
  const chat = m.chat.id,
    group = m.chat.type !== 'private',
    from = group ? { first_name: m.chat.title } : m.from,
    t = plain(m.text),
    start = /^\/start\s+(\w{6,40})$/.exec(t),
    no = () => send(chat, ADMINS);
  if (start) {
    if (!(await may(m.chat, m.from, m.sender_chat))) return no();
    const x = codes.get(start[1]);
    if (!x || x.chat || Date.now() > x.until) return send(chat, OLD);
    x.chat = chat; // the first chat it opens, and no other
    return send(
      chat,
      `<b>Connect ${group ? 'this group' : 'this chat'} to Prism?</b>\nThe browser this link was made in will see the alerts set here and add its own. Say yes only if you have just asked for it.`,
      {
        keys: [
          [
            { text: 'Yes, connect', callback_data: `j:${start[1]}` },
            { text: 'No', callback_data: `n:${start[1]}` },
          ],
        ],
      },
    );
  }
  if (/^\/(start|help|p|price|alert)$/i.test(t) && group) return send(chat, GROUP, { keys: [first()] });
  if (/^\/(start|help|p|price|alert)\b/i.test(t))
    return send(
      chat,
      `${HELP}${chatHas(chat) ? '' : '\n\nTo bring the alerts of your browser here: open Prism, the bell, then Telegram.'}`,
      { keys: [first(), ...(link() ? [[{ text: 'Open Prism', url: link() }]] : [])] },
    );
  if (/^\/stop\b/.test(t)) {
    if (!(await may(m.chat, m.from, m.sender_chat))) return no();
    leave(chat);
    return send(chat, 'Done. Nothing more is sent here. /start to come back.');
  }
  if (/^\/alerts\b/.test(t)) {
    const c = S.chats[chat],
      l = c ? list(c) : { text: NONE(chat) };
    return send(chat, l.text, { keys: l.keys });
  }
  const whole = assetOf(t);
  if (whole) return card(chat, whole);
  const two = /^(.+?)\s+([+\-−–]?\s?[$]?[\d.,]+\s?[kmb]?\s?%?)$/i.exec(t),
    base =
      two &&
      assetOf(two[1].replace(/\s*\b(goes|hits?|reaches|above|below|over|under|at|to)\b\s*$|\s*[@<>=]+\s*$/gi, ''));
  if (!base)
    return group && !/^[/@]/.test(m.text.trim())
      ? null
      : send(chat, `No market by that name here.\n\n${group ? GROUP : HELP}`); // in a group, an answer to the bot may be a remark. The word is not said again: in a group, anybody writes it
  if (!(await may(m.chat, m.from, m.sender_chat))) return no();
  const r = rowOf(leader(base)?.k);
  let lv = two[2].replace(/\s/g, '');
  if (/^[+\-−–][\d.,]+$/.test(lv)) lv += '%';
  const v = parseLevel(lv, r?.mid); // "+3" is three percent
  const c = chatOf(chat, from),
    a = c && setPrice(c, base, v);
  if (!a) return send(chat, c ? 'That level cannot be set.' : FULL);
  return send(chat, `Alert set · <b>${esc(say(a, c))}</b>\nNow ${px(r.mid)}${far(a)}`, {
    keys: [[{ text: 'Remove', callback_data: `r:${a.id}` }]],
  });
}
const OLD = 'This link has expired. Ask Prism for a new one: the bell, then Telegram.',
  FULL = 'This Prism has no room for one more chat.';
/** the answer to "Connect this chat?" */
function agreed(q, code, yes) {
  const chat = q.message.chat.id,
    x = codes.get(code),
    good = x && x.chat === chat && Date.now() < x.until,
    write = (text) =>
      post(chat, 'editMessageText', { chat_id: chat, message_id: q.message.message_id, text, parse_mode: 'HTML' });
  if (!good) {
    tap(q, 'This link has expired');
    return write(OLD);
  }
  drop(code);
  if (!yes) {
    tap(q, 'Not connected');
    return write('Not connected.');
  }
  const c = chatOf(chat, q.message.chat.type === 'private' ? q.from : { first_name: q.message.chat.title });
  if (!c) {
    tap(q, '');
    return write(FULL);
  }
  join(c, x.d);
  if (q.message.chat.type !== 'private') (c.by ||= {})[x.d] = q.from.id; // who said yes for this browser: it acts for them, as long as they run the group
  c.on = true;
  saveNow();
  tap(q, 'Connected');
  write('<b>Connected.</b> The alerts you set in Prism now arrive here, also when it is closed.');
  return send(chat, HELP, { keys: [first()] });
}
const chatHas = (id) => Object.keys(S.chats[id]?.devices || {}).length > 0;
/** a button under a message */
async function pressed(q) {
  const chat = q.message?.chat?.id,
    [what, x, y] = String(q.data || '').split(':'),
    say1 = (text) => tap(q, text);
  if (chat && what === 'c') {
    say1('');
    return card(chat, x);
  }
  if (chat && !(await may(q.message.chat, q.from))) return say1(ADMINS);
  if (chat && (what === 'j' || what === 'n')) return agreed(q, x, what === 'j');
  const c = chat && chatOf(chat, q.message.chat.type === 'private' ? q.from : { first_name: q.message.chat.title });
  if (!c) return say1('');
  const keys = (rows) =>
      post(chat, 'editMessageReplyMarkup', {
        chat_id: chat,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: rows },
      }),
    others = (id) =>
      (q.message.reply_markup?.inline_keyboard || [])
        .map((r) => r.filter((b) => !b.callback_data?.endsWith(`:${id}`)))
        .filter((r) => r.length);
  if (what === 'p') {
    const r = rowOf(leader(x)?.k),
      a = r?.mid > 0 && setPrice(c, x, r.mid * (1 + +y / 100));
    return say1(a ? `Alert set · ${say(a, c)}` : 'No live price right now');
  }
  const a = c.list.find((z) => z.id === x);
  if (what === 'r') {
    if (a) {
      c.list = c.list.filter((z) => z !== a);
      changed(c);
    }
    say1(a ? 'Removed' : 'Already gone');
    return keys(others(x));
  }
  if (what === 'a') {
    if (!a) return say1('This alert was removed');
    const v = valueOf(rowOf(a.k), a);
    if (a.metric !== 'liq' && !Number.isFinite(v)) return say1('No live value for this market right now');
    if (a.op) a.op = a.value >= v ? 'above' : 'below';
    Object.assign(a, { active: true, firedAt: undefined });
    if (Number.isFinite(v)) c.last[a.id] = [v, Date.now()];
    c.on = true;
    changed(c);
    say1(`Set again · ${say(a, c)}`);
    return keys([...others(x), [{ text: 'Remove', callback_data: `r:${a.id}` }]]);
  }
  return say1('');
}

// ---------- listening ----------
// One thing at a time in each chat, many chats at once. Who writes faster than anybody reads is told so once, then has to wait. In a group a bot may write
// twenty times a minute, so it hears a little less than that there.
const turns = new Map(),
  PER_MIN = 30,
  PER_MIN_GROUP = 18,
  SLOW = 'That is a lot at once. Wait a minute.';
function turn(chat, f, over) {
  const t = Date.now(),
    x = turns.get(chat) || { last: Promise.resolve(), at: [], told: 0 };
  turns.set(chat, x);
  x.at = x.at.filter((v) => t - v < 60_000);
  if (x.at.length >= (+chat < 0 ? PER_MIN_GROUP : PER_MIN)) {
    if (t - x.told > 60_000) {
      x.told = t;
      over();
    }
    return;
  }
  x.at.push(t);
  x.last = x.last.then(f).catch((e) => console.warn('[telegram] a message was not understood:', e.message));
}
setInterval(() => {
  const t = Date.now();
  for (const [k, x] of turns) if (t - (x.at.at(-1) || 0) > 60_000) turns.delete(k);
}, 60_000).unref();
/** what a button says when it is pressed: at once, beside the messages */
const tap = (q, text) => call('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
function take(u) {
  const q = u.callback_query,
    m = u.message,
    w = u.my_chat_member,
    at = (q?.message || m || w)?.chat,
    group = /group$/.test(at?.type);
  if (!at || (!group && at.type !== 'private')) return;
  if (q)
    return turn(
      at.id,
      () => pressed(q),
      () => tap(q, SLOW),
    );
  if (w) {
    const now = w.new_chat_member?.status;
    if (now === 'kicked' || now === 'left') leave(at.id);
    else if (group && ['left', 'kicked'].includes(w.old_chat_member?.status))
      turn(
        at.id,
        () => send(at.id, GROUP, { keys: [first()] }),
        () => {},
      );
    return;
  } // blocked, sent away, or invited
  if (m.migrate_to_chat_id) {
    const c = S.chats[at.id];
    if (c) {
      delete S.chats[at.id];
      c.id = m.migrate_to_chat_id;
      S.chats[c.id] = c;
      for (const d of Object.keys(c.devices)) homes.set(d, c.id);
      save();
    }
    return;
  } // a group that grew has another number
  if (m.text && (!group || toMe(m)))
    turn(
      at.id,
      () => heard(m),
      () => send(at.id, SLOW),
    );
}
async function listen() {
  hearing?.abort();
  const mine = (hearing = new AbortController()),
    token = S.token;
  let pause = 1000;
  while (hearing === mine && S.token === token) {
    try {
      const l = await call(
        'getUpdates',
        // after a trouble it does not wait for somebody to write: the page is told at once that all is well again
        {
          offset: S.offset,
          timeout: trouble ? 0 : 50,
          allowed_updates: ['message', 'callback_query', 'my_chat_member'],
        },
        { ms: 65_000, signal: mine.signal },
      );
      trouble = null;
      pause = 1000;
      if (downT) {
        downT = 0;
        fails = 0;
        go();
      }
      if (!l.length && S.offset) {
        S.offset = 0;
        save();
      } // what was heard is confirmed: after a quiet week Telegram numbers its updates anew, perhaps lower
      for (const u of l) {
        S.offset = u.update_id + 1;
        take(u);
      }
      if (l.length) save();
    } catch (e) {
      if (hearing !== mine) return;
      if (e.code === 401 || e.code === 404) {
        refused = true;
        trouble = 'Telegram no longer accepts the token of this bot.';
        console.warn('[telegram] the token is refused');
        return;
      }
      const said = e.code === 409 ? 'Another program is using this bot.' : 'Telegram does not answer.';
      if (trouble !== said) console.warn('[telegram]', said);
      trouble = said;
      await wait(pause);
      pause = Math.min(20_000, pause * 2);
    }
  }
}
/** what the bot shows of itself, where its owner has written nothing */
async function dress() {
  const say = (l, scope) =>
    call('setMyCommands', {
      commands: l.map(([command, description]) => ({ command, description })),
      ...(scope ? { scope: { type: scope } } : {}),
    }).catch(() => {});
  await say([
    ['alerts', 'Your alerts'],
    ['help', 'What you can send here'],
    ['stop', 'Stop writing here'],
  ]);
  await say(
    [
      ['p', 'A price: /p SOL'],
      ['alert', 'An alert: /alert SOL 65'],
      ['alerts', 'The alerts of this group'],
      ['stop', 'End them'],
    ],
    'all_group_chats',
  );
  if (!(await call('getMyShortDescription').catch(() => null))?.short_description)
    await call('setMyShortDescription', {
      short_description: 'Prices and alerts for every perp and stock on Solana, live from Prism.',
    }).catch(() => {});
  if (!(await call('getMyDescription').catch(() => null))?.description)
    await call('setMyDescription', {
      description: 'Send an asset for its price: SOL\nAdd a level for an alert: SOL 65, NVDA +3%',
    }).catch(() => {});
  const has = await call('getUserProfilePhotos', { user_id: S.bot.id, limit: 1 }).catch(() => null);
  if (has?.total_count === 0) {
    const f = new FormData();
    f.set('photo', JSON.stringify({ type: 'static', photo: 'attach://face' }));
    f.set(
      'face',
      new Blob([fs.readFileSync(path.join(ROOT, 'public', 'telegram.jpg'))], { type: 'image/jpeg' }),
      'face.jpg',
    );
    await call('setMyProfilePhoto', f).catch((e) => console.warn('[telegram] no picture:', e.message));
  }
}

// ---------- a bot that lives elsewhere ----------
// Nothing is sent there before somebody presses Connect: a browser has a secret of its own only from then on, and a question without one is answered here.
// What comes back is taken field by field: a page trusts its own server, and this answer was written by another.
const lent = { bot: null }, // the name of that bot, once it has said it
  away = () => !S.token && !!BOT_HOME,
  PASSED = ['state', 'link', 'sync', 'switch', 'test', 'leave'],
  ACTS = [...PASSED, 'token'],
  START = /^https:\/\/t\.me\/(\w{3,40})\?start=[\w-]{1,64}$/,
  SILENT = 'Prism’s bot does not answer. Try again.';
/** down: it could not be asked. Said as such, so that a page does not take a silence for a chat that left */
async function pass(act, d, b, here, via) {
  const mine = { here: here || undefined, shared: true };
  if (via) return { down: 'No bot here.' }; // asked by a Prism that has none either: it is not sent to a third
  if (!PASSED.includes(act)) return { error: 'Unknown.' };
  if (!d) return act === 'state' ? { bot: lent.bot, ...mine, linked: false } : { error: 'No bot here yet.' };
  let r = null;
  try {
    const x = await fetch(`${BOT_HOME}/api/telegram`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-prism-via': '1' },
      body: JSON.stringify({ act, d, v: b.v, ops: b.ops, unit: b.unit, now: b.now, on: b.on }),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error', // followed, a redirect would carry this browser's secret and its alerts to an address of that Prism's choosing
    });
    if (x.ok) {
      // an answer holds a hundred alerts at most: what is longer is not read to its end, whatever it unfolds to
      const l = [];
      let n = 0;
      for await (const part of x.body) {
        n += part.length;
        if (n > 200_000) throw new Error('too long');
        l.push(part);
      }
      r = JSON.parse(Buffer.concat(l).toString());
    }
  } catch {
    /* said below */
  }
  if (!r || typeof r !== 'object') return { down: SILENT };
  const name = typeof r.bot === 'string' ? r.bot : START.exec(r.url || '')?.[1];
  if (/^\w{3,40}$/.test(name || '')) lent.bot = name;
  const out = { bot: lent.bot, ...mine },
    text = (v, n) => (typeof v === 'string' && v ? v.slice(0, n) : undefined);
  out.error = text(r.error, 160);
  if (act === 'link') {
    if (out.error) return out;
    if (!START.test(r.url || '') || !(r.until > 0)) return { down: SILENT };
    return { ...out, url: r.url, until: +r.until };
  }
  if (act === 'test') return { ...out, ok: r.ok === true || undefined };
  if (typeof r.linked !== 'boolean') return { down: SILENT }; // neither yes nor no: the page keeps what it had
  Object.assign(out, { linked: r.linked, trouble: text(r.trouble, 120) });
  if (!r.linked) return out;
  if (!Number.isFinite(r.v)) return { down: SILENT };
  Object.assign(out, { on: !!r.on, who: text(r.who, 40) || '', v: r.v });
  // A list is taken whole or not at all. The page drops what the list no longer holds: an alert left out here, or cut off, would be taken for one removed there.
  if (r.refused != null) {
    if (!Array.isArray(r.refused) || r.refused.length > (Array.isArray(b.ops) ? b.ops.length : 0))
      return { down: SILENT };
    out.refused = r.refused.map((x) => String(x).slice(0, 40));
  }
  if (r.list != null) {
    const l = Array.isArray(r.list) && r.list.length <= MAX_ALERTS ? r.list.map(clean) : [null];
    if (l.some((a) => !a)) return { down: SILENT };
    out.list = l;
  }
  if (act === 'sync' && !out.list && r.v !== b.v) return { down: SILENT }; // it says the list changed and does not give it
  return out;
}

// ---------- what a page asks ----------
/** what any page may know: the bot's name, and whether this visitor is the one who can give it a token */
/** the markets somebody waits for a price or a move of */
export const alertKeys = () =>
  Object.values(S.chats).flatMap((c) =>
    c.on ? c.list.filter((a) => a.active && ['price', 'move'].includes(a.metric)).map((a) => a.k) : [],
  );
export const botOf = (here) => ({
  bot: (!refused && S.bot?.username) || (away() ? lent.bot : null) || null,
  here: here || undefined,
  shared: away() || undefined, // the bot is not this machine's own
});
const state = (d, here) => {
  const c = d && chatBy(d);
  return {
    ...botOf(here),
    ...(here ? { people: Object.keys(S.chats).length } : {}),
    linked: !!c,
    ...(c ? { on: c.on, who: c.who, v: c.v } : {}),
    trouble: (here || c) && trouble ? trouble : undefined,
  };
};
const often = (ip, n, ms) => {
  const t = Date.now(),
    l = (asked.get(ip) || []).filter((x) => t - x < ms);
  l.push(t);
  asked.set(ip, l);
  if (asked.size > 5000) asked.delete(asked.keys().next().value);
  return l.length > n;
};
/** body: { act, d, … }, d: the secret a browser made for itself; here: asked on this machine by its owner; via: asked by another Prism for one of its pages */
export async function telegram({ act, d, ...b } = {}, { here = false, ip = '', via = false } = {}) {
  if (!ACTS.includes(act)) return { error: 'Unknown.' }; // also a body too long to be read: it must not look like a browser that is not connected
  if (d != null && !/^[a-f0-9]{32}$/.test(d)) return { error: 'Not a browser of Prism.' };
  if (away() && act !== 'token') return pass(act, d, b, here, via);
  let c = d && chatBy(d);
  // In a group the browser acts for the admin who said yes, for as long as they run the group: asked again here, a minute apart at most. A silence of Telegram puts nobody out
  if (c && c.id < 0 && ['state', 'sync', 'switch', 'test'].includes(act)) {
    const who = c.by?.[d];
    if (!who || (await may({ id: c.id, type: 'group' }, { id: who }, null, 60_000)) === false) {
      part(d);
      save();
      c = null;
    }
  }
  if (act === 'state') return state(d, here);
  if (act === 'token') {
    if (!here) return { error: 'Only on the machine Prism runs on.' };
    const t = String(b.token || '').trim();
    if (!/^\d{5,16}:[\w-]{30,60}$/.test(t)) return { error: 'That is not a bot token. It looks like 123456789:AAE…' };
    let me;
    try {
      me = await call('getMe', {}, { token: t });
    } catch (e) {
      return {
        error:
          e.code === 401 || e.code === 404
            ? 'Telegram does not know this token.'
            : 'Telegram did not answer. Try again.',
      };
    }
    if (S.bot?.id !== me.id) {
      Object.assign(S, { chats: {}, offset: 0 });
      homes.clear();
    }
    Object.assign(S, { token: t, bot: { id: me.id, username: me.username, name: me.first_name } });
    trouble = null;
    refused = false;
    saveNow();
    console.log(`[telegram] @${me.username} is connected`);
    listen();
    dress().catch(() => {});
    return state(d, here);
  }
  if (act === 'link') {
    if (!S.bot || !d) return { error: 'No bot here yet.' };
    const t = Date.now();
    drop(asking.get(d)); // one link a browser: the one before is given up
    for (const [k, x] of codes) {
      if (t <= x.until) break; // they end in the order they were made
      drop(k);
    }
    // a Prism asks for all its pages from one address: it may ask more often. Whoever says so falsely gains little: a link is sixteen bytes kept ten minutes
    if (often(ip, via ? 240 : 30, 3600_000) || codes.size >= MAX_CODES)
      return { error: 'Too many tries. Wait a little.' };
    const code = crypto.randomBytes(8).toString('hex');
    codes.set(code, { d, until: t + CODE_MS });
    asking.set(d, code);
    return { url: `https://t.me/${S.bot.username}?start=${code}`, until: t + CODE_MS };
  }
  if (!c) return { linked: false };
  if (act === 'sync') {
    if (['h', '8h', 'yr'].includes(b.unit)) c.unit = b.unit;
    const v0 = c.v,
      refused = [],
      gone = new Set(),
      sets = [];
    for (const o of Array.isArray(b.ops) ? b.ops : []) typeof o?.rm === 'string' ? gone.add(o.rm) : sets.push(o?.set);
    const n = c.list.length;
    if (gone.size) c.list = c.list.filter((a) => !gone.has(a.id)); // removals first: they make room
    let moved = c.list.length !== n,
      twice = false;
    for (const [nth, s] of sets.entries()) {
      const a = nth < MAX_SETS ? clean(s) : null; // past what one question may bring: refused aloud, so that the page keeps it instead of taking it for gone
      if (!a) {
        refused.push(String(s?.id).slice(0, 40));
        continue;
      }
      const i = c.list.findIndex((x) => x.id === a.id),
        was = c.list[i];
      if (!was) {
        if (a.active && c.list.some((x) => x.active && alike(x, a))) {
          twice = true;
          continue;
        }
        if (
          c.list.length >= MAX_ALERTS ||
          (a.metric === 'whale' && c.list.filter((x) => x.metric === 'whale').length >= MAX_WHALES)
        ) {
          refused.push(a.id);
          continue;
        }
        c.list.unshift(a);
      } else c.list[i] = a;
      moved = true;
      // it rang in the page before it was seen here (ages by the page's own clock): the message still leaves, once, in the words of this server
      if (
        a.metric !== 'whale' /* this server hears of it first, and has told it */ &&
        (a.fires || 0) > (was?.fires || 0) &&
        b.now - a.firedAt < 60_000 &&
        c.on &&
        !often(`${c.id} rang`, 10, 60_000)
      ) {
        const r = rowOf(a.k),
          v = r ? valueOf(r, a) : null;
        // a market this server does not know is not told: its name would be words of the page's choosing
        if (r) {
          a.said = Number.isFinite(v) ? told(a, r, { v }, c.unit) : undefined; // and the other browsers read what was told here
          tell(c, { ...a, said: a.said || '' }, r, { v });
        }
      }
    }
    if (moved) changed(c);
    c.devices[d] = Date.now();
    return {
      ...state(d, here),
      ...(refused.length ? { refused } : {}),
      ...(moved || twice || b.v !== v0 ? { list: c.list } : {}),
    };
  }
  if (act === 'switch') {
    c.on = !!b.on;
    save();
    return state(d, here);
  }
  if (act === 'test') {
    if (often(`${d}t`, 10, 600_000)) return { error: 'Wait a little.' };
    const m = find(c.list.find((a) => a.active && a.metric !== 'liq')?.k) || leader('SOL');
    const sent = await send(c.id, '<b>Test</b>\nThis is how an alert arrives.', {
      pic: m ? await picture(m, { up: !(m.ch24 < 0) }) : null,
    });
    return sent ? { ok: true } : { error: 'Telegram did not take the message. Try again.' };
  }
  if (act === 'leave') {
    part(d);
    save();
    return { linked: false };
  }
  return { error: 'Unknown.' };
}
/** candles: the server's reader of candles; address: where Prism is on the web, when it is */
export function startTelegram({ candles, address }) {
  getCandles = candles;
  link = address;
  load();
  setInterval(round, 1000).unref();
  onTrade(trade);
  if (S.token)
    (async function begin(pause = 2000) {
      try {
        const me = await call('getMe');
        trouble = null;
        S.bot = { id: me.id, username: me.username, name: me.first_name };
        save();
        console.log(`[telegram] @${me.username} is connected`);
        listen();
      } catch (e) {
        if (e.code === 401 || e.code === 404) {
          refused = true;
          trouble = 'Telegram no longer accepts the token of this bot.';
          return console.warn('[telegram] the token is refused');
        }
        trouble = 'Telegram does not answer.';
        setTimeout(begin, pause, Math.min(30_000, pause * 2)).unref();
      }
    })();
}
