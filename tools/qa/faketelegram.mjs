// A Telegram that only exists on this machine, for the checks of the bot (telegram.mjs, crowd.mjs). It keeps what the bot sends, and says what people write and press.
import http from 'node:http';
export const FAKE = +(process.env.FAKE || 3899),
  TOKEN = ['123456789', 'AAFakeFakeFakeFakeFakeFakeFakeFakeFak'].join(':'); // in two pieces: whole, it looks like a real one to those who search code for secrets
/** log: what the bot asked; next, refuse: what it answers instead; lag: how long an answer takes, in ms; rate: the messages a second it takes from a bot before "Too Many Requests"; full: chats that take nothing until then; admins: who runs the groups */
export const T = {
  log: [],
  updates: [],
  id: Math.floor((Date.now() - 1.79e12) / 10),
  msg: 1,
  waiting: [],
  next: [],
  refuse: null,
  photos: 0,
  admins: new Set(),
  files: new Map(),
  lag: 0,
  rate: Infinity,
  sent: [],
  full: new Map(),
  refused: 0,
};
const readBody = async (q) => {
    const l = [];
    for await (const c of q) l.push(c);
    return Buffer.concat(l);
  },
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** fields of a multipart form: text as it is, files as their size and first bytes */
function fields(buf, type) {
  const b = /boundary=(.+)$/.exec(type)?.[1];
  if (!b) return JSON.parse(buf.toString() || '{}');
  const out = {};
  let at = 0;
  const mark = Buffer.from(`--${b}`);
  while ((at = buf.indexOf(mark, at)) >= 0) {
    at += mark.length;
    const h = buf.indexOf('\r\n\r\n', at),
      end = buf.indexOf(mark, h);
    if (h < 0 || end < 0) break;
    const head = buf.subarray(at, h).toString(),
      name = /name="([^"]+)"/.exec(head)?.[1],
      body = buf.subarray(h + 4, end - 2);
    out[name] = /filename=/.test(head)
      ? { file: body.length, sig: body.subarray(0, 4).toString('hex') }
      : body.toString().replace(/\r/g, '');
  }
  for (const k of ['reply_markup', 'photo'])
    if (typeof out[k] === 'string')
      try {
        out[k] = JSON.parse(out[k]);
      } catch {
        /* text */
      }
  return out;
}
const flush = () => {
  while (T.waiting.length && T.updates.length) {
    const w = T.waiting.shift();
    w();
  }
};
export const tell = (u) => {
    T.updates.push({ update_id: ++T.id, ...u });
    flush();
  },
  room = (chat, type = 'private') => ({ id: chat, type, ...(type === 'private' ? {} : { title: 'Traders' }) });
export const say = (chat, text, from = { id: chat, first_name: 'Test' }, type, more) =>
  tell({
    message: { message_id: ++T.msg, date: (Date.now() / 1000) | 0, chat: room(chat, type), from, text, ...more },
  });
export const press = (chat, data, keys, { id = String(++T.msg), from = { id: chat, first_name: 'Test' }, type } = {}) =>
  tell({
    callback_query: {
      id,
      from,
      data,
      message: { message_id: 7, chat: room(chat, type), reply_markup: { inline_keyboard: keys || [] } },
    },
  });
const server = http.createServer(async (q, s) => {
  if (q.url.startsWith('/_')) {
    const b = JSON.parse((await readBody(q)).toString() || '{}');
    if (q.url === '/_say') say(b.chat, b.text, b.from, b.type);
    if (q.url === '/_press') press(b.chat, b.data, b.keys, b);
    s.end(JSON.stringify(q.url === '/_log' ? T.log : { ok: true }));
    return;
  }
  const [, token, method] = /^\/bot([^/]+)\/(\w+)/.exec(q.url) || [],
    body = fields(await readBody(q), q.headers['content-type'] || ''),
    out = (code, d) => {
      s.writeHead(code, { 'content-type': 'application/json' });
      s.end(JSON.stringify(d));
    };
  const no = (code, description, more) => out(code, { ok: false, error_code: code, description, ...more }),
    yes = (result) => out(200, { ok: true, result }),
    sends = method?.startsWith('send');
  if (T.refuse) return T.refuse === 'cut' ? q.socket.destroy() : no(...T.refuse);
  if (token !== TOKEN) return no(401, 'Unauthorized');
  if (method === 'getMe')
    return yes({ id: 123456789, is_bot: true, first_name: 'Prism Test', username: 'prism_test_bot' });
  if (method === 'getUpdates') {
    const give = () => {
      T.updates = T.updates.filter((u) => u.update_id >= (body.offset || 0));
      return yes(T.updates.slice(0, 100));
    };
    T.updates = T.updates.filter((u) => u.update_id >= (body.offset || 0));
    if (T.updates.length) return give();
    const t = setTimeout(
        () => {
          T.waiting = T.waiting.filter((w) => w !== go);
          yes([]);
        },
        Math.min(50, body.timeout || 0) * 1000,
      ),
      go = () => {
        clearTimeout(t);
        give();
      };
    T.waiting.push(go);
    s.on('close', () => {
      clearTimeout(t);
      T.waiting = T.waiting.filter((w) => w !== go);
    });
    return;
  }
  const t = Date.now();
  let bad = sends || method.startsWith('answer') || method.startsWith('edit') ? T.next.shift() : null;
  if (sends && !bad) {
    T.sent = T.sent.filter((v) => t - v < 1000);
    const until = T.full.get(String(body.chat_id)) || 0;
    if (until > t)
      bad = [429, 'Too Many Requests: retry after', { parameters: { retry_after: Math.ceil((until - t) / 1000) } }];
    else if (T.sent.length >= T.rate)
      bad = [429, 'Too Many Requests: retry after 3', { parameters: { retry_after: 3 } }];
    else T.sent.push(t);
  }
  const again = method === 'sendPhoto' && typeof body.photo === 'string' ? body.photo : null;
  if (again && !bad) {
    if (T.files.has(again)) body.photo = { ...T.files.get(again), again: true };
    else bad = [400, 'Bad Request: wrong file identifier/HTTP URL specified'];
  }
  if (T.lag) await wait(T.lag * (0.7 + Math.random() * 0.6));
  if (bad?.[0] === 429) T.refused++;
  T.log.push({ t: Date.now(), method, body, bad: bad?.[0] });
  if (bad) return no(...bad);
  if (method === 'getChatMember') return yes({ status: T.admins.has(+body.user_id) ? 'administrator' : 'member' });
  if (method === 'getUserProfilePhotos') return yes({ total_count: T.photos, photos: [] });
  if (method === 'setMyProfilePhoto') T.photos = 1;
  if (method.startsWith('getMy')) return yes({ short_description: '', description: '' });
  if (method === 'sendPhoto') {
    const id = again || `F${++T.msg}`;
    T.files.set(id, body.photo);
    return yes({
      message_id: ++T.msg,
      photo: [
        { file_id: `${id}`, width: 90 },
        { file_id: id, width: 1200 },
      ],
    });
  }
  return yes(sends ? { message_id: ++T.msg } : true);
});
export const openTelegram = () => new Promise((r) => server.listen(FAKE, '127.0.0.1', r));
