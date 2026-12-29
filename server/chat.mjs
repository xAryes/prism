// Chat: one public room shown next to the markets.
// Every message passes two checks before anyone sees it:
//  1. local rules, always on: length, slow mode, no links or contact details, no scam phrasing, a word list for slurs and threats;
//  2. Claude, when ANTHROPIC_API_KEY is set: one short classification per message (hate, harassment, threats, self-harm, scams, doxxing).
// Three reports from different people hide a message for everyone.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { inData } from './config.mjs';

const SAVE = inData('chat.json');
const KEEP = 200,
  MAX_LEN = 240,
  GAP_MS = 5000,
  PER_MIN = 6,
  PER_MIN_ALL = 120,
  REPORTS_TO_HIDE = 3,
  TTL_MS = 24 * 3600_000;

let log = [];
try {
  log = JSON.parse(fs.readFileSync(SAVE, 'utf8'))
    .filter((m) => Date.now() - m.t < TTL_MS)
    .slice(-KEEP);
} catch {
  /* first run */
}
let saveT;
const save = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      fs.writeFileSync(SAVE, JSON.stringify(log), { mode: 0o600 });
    } catch {
      /* best effort */
    }
  }, 500);
};

// ---------- local rules ----------
// Text is folded before matching so spacing, accents, repeated letters and digit swaps don't get past the list.
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };
const fold = (s) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[0134578@$!]/g, (c) => LEET[c])
    .replace(/[^a-z\s]/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');
const squash = (s) => s.replace(/\s+/g, '');

// stems of slurs; matched inside the squashed text, so they are kept long enough not to hit ordinary words
const SLURS = [
  'nigger',
  'nigga',
  'faggot',
  'fagot',
  'chink',
  'spic',
  'kike',
  'gook',
  'wetback',
  'raghead',
  'towelhead',
  'sandnigger',
  'tranny',
  'retard',
  'coon',
  'paki',
  'beaner',
  'kaffir',
  'gypsy scum',
  'subhuman',
];
const SHORT_SLURS = new Set(['fag', 'spic', 'kike', 'coon', 'chink', 'gook', 'paki']); // only as whole words
const THREATS = [
  /\bkys\b/,
  /\bkill (your|ur) ?self\b/,
  /\b(i|ill|i will|gonna|going to) (kill|shoot|stab|find|hurt) (you|u|him|her|them)\b/,
  /\bhope (you|u) die\b/,
  /\b(bomb|shoot up|attack) (the|a) (school|office|mosque|church|synagogue)\b/,
  /\bheil hitler\b/,
  /\bgas the\b/,
  /\b1488\b/,
];
// insults aimed at someone, sexual content, harm instructions, market manipulation, impersonation
const ABUSE = [
  /\b(you|u|ur|youre|you are|hes|shes|they are|theyre|(that|this) (guy|dude|girl|person|man|woman|dev|team) is)\s+(a |an |such a |so )?(retard\w*|idiot|moron|stupid|dumb\w*|loser|clown|trash|garbage|scum|pig|dog|bitch|cunt|whore|slut|fag\w*)\b/,
  /\b(fuck|screw)\s+(you|u|off|him|her|them|this guy)\b/,
  /\b(stfu|gtfo|kys|neck yourself|die in a)\b/,
  /\b(cunt|whore|slut|bitch|motherfucker)\b/,
];
const SEXUAL = [/\b(porn|nude|nudes|onlyfans|sex ?tape|dick ?pic|blowjob|cum|horny|xxx|nsfw)\b/];
const DANGER = [
  /\b(how to )?(make|build|buy|cook)\s+(a )?(bomb|explosive|meth|fentanyl|gun|ghost gun|weapon|poison)\b/,
  /\b(swat|dox|doxx|leak (his|her|their) (address|info))\b/,
];
const SELFHARM = [/\b(suicide|self ?harm|cut myself|end it all|kill myself|want to die)\b/];
const HATE = [
  /\b(all|those|these|fucking|filthy|dirty)\s+(jews|muslims|christians|blacks|whites|asians|arabs|mexicans|indians|chinese|gays|trans|immigrants)\b/,
  /\b(white power|white genocide|race war|great replacement|gas (them|the)|hitler was right|holocaust (was fake|never happened))\b/,
];
const MANIP = [
  /\b(pump (it|this)|lets pump|we pump|coordinated (buy|pump)|everyone buy|buy now or|last chance to buy|100x guaranteed|next 100x|cant lose|can't lose|free money|insider (info|tip))\b/,
  /\b(official|admin|moderator|support team)\b.*\b(dm|message|contact|verify)\b/,
];
const HANDLE = /(^|\s)@[a-z0-9_]{2,}/i;
const RESERVED =
  /^((admin|mod|moderator|support|official|prism|system|team|staff|binance|bybit|coinbase|anthropic|claude)\w*|(hyperliquid|aster|lighter|edgex|variational|grvt|extended|nado|gmx|phoenix|gm_?trade|jupiter|pacifica|bulk|bullet)[\d_]*)$/i;
const SCAMS = [
  /seed ?phrase/,
  /private ?key/,
  /\bdm me\b/,
  /\bclaim (your|the) (airdrop|reward)/,
  /\bconnect (your )?wallet\b/,
  /\bsend (me )?\d+ ?(sol|usdc|usdt)\b/,
  /\bguaranteed (profit|returns?)\b/,
  /\bdouble your\b/,
];
const LINK =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|fi|gg|net|org|app|trade|exchange|me|co|ly|to|sh|so|link|site)\b|t\.me|discord\.gg|bit\.ly)/i;
const CONTACT = /([\w.+-]+@[\w-]+\.[\w.]+)|(\+?\d[\d\s().-]{8,}\d)/;
const ADDRESS = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b|\b0x[a-fA-F0-9]{40}\b/;

export function localCheck(text) {
  const raw = text,
    f = fold(raw),
    sq = squash(f);
  if (LINK.test(raw)) return 'Links are not allowed.';
  if (CONTACT.test(raw)) return 'No emails or phone numbers.';
  if (ADDRESS.test(raw)) return 'No wallet addresses.';
  for (const w of f.split(/\s+/)) if (SHORT_SLURS.has(w)) return 'That language is not allowed here.';
  for (const s of SLURS) if (s.length > 4 && sq.includes(squash(s))) return 'That language is not allowed here.';
  for (const r of THREATS) if (r.test(f)) return 'Threats and calls to harm are not allowed.';
  const low = raw.toLowerCase().replace(/[’']/g, '');
  for (const r of SCAMS) if (r.test(f) || r.test(low)) return 'That looks like a scam. Not allowed.';
  for (const r of ABUSE) if (r.test(f) || r.test(low)) return 'No insults. Talk about the markets, not people.';
  for (const r of HATE) if (r.test(f) || r.test(low)) return 'Hate is not allowed here.';
  for (const r of SEXUAL) if (r.test(f) || r.test(low)) return 'Not that kind of chat.';
  for (const r of SELFHARM)
    if (r.test(f) || r.test(low))
      return 'Not posted. If you are struggling, please talk to someone you trust or a local helpline.';
  for (const r of DANGER) if (r.test(f) || r.test(low)) return 'Weapons, drugs and doxxing are not allowed.';
  for (const r of MANIP) if (r.test(low)) return 'No pump calls, guarantees or impersonation.';
  if (HANDLE.test(raw)) return 'No @handles.';
  if (/(.)\1{7,}/.test(raw) || /(\b\w+\b)(\s+\1\b){3,}/i.test(raw)) return 'No spam.';
  if ((raw.match(/\p{Extended_Pictographic}/gu) || []).length > 6) return 'Easy on the emoji.';
  const letters = raw.replace(/[^A-Za-z]/g, '');
  if (letters.length > 12 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.8) return 'Easy on the caps.';
  return null;
}

// ---------- Claude check ----------
// Anthropic's library is the only package Prism can use, and it is not installed with it: npm install @anthropic-ai/sdk
let Anthropic = null;
if (process.env.ANTHROPIC_API_KEY)
  Anthropic = await import('@anthropic-ai/sdk').then(
    (m) => m.default,
    () => {
      console.warn(
        '[chat] ANTHROPIC_API_KEY is set but the library is missing: npm install @anthropic-ai/sdk. Until then, the local rules only.',
      );
      return null;
    },
  );
const client = Anthropic && new Anthropic();
const SYSTEM = `You moderate a public chat on a live dashboard of perpetual futures. Traders talk about prices, positions, venues, funding and news. Banter, swearing that isn't aimed at a person, strong market opinions and calling a trade dumb are fine.
Block a message only if it contains: hate or slurs against a group (race, ethnicity, religion, gender, sexuality, disability, nationality); harassment or insults aimed at a specific person; threats or calls for violence; encouragement of self-harm or suicide; sexual content; scams, phishing or requests for keys, seed phrases or funds; personal information about someone (doxxing); instructions for weapons, drugs or other dangerous acts; or coordinated pump-and-dump calls.
When unsure whether something is aimed at a person or group, block it. Give the reason in under ten words, addressed to the sender.`;
const SCHEMA = {
  type: 'object',
  properties: { allow: { type: 'boolean' }, reason: { type: 'string' } },
  required: ['allow', 'reason'],
  additionalProperties: false,
};

async function claudeCheck(text) {
  if (!client) return { allow: true, by: 'rules' };
  try {
    const r = await client.messages.create(
      {
        model: 'claude-opus-5-5',
        max_tokens: 1024,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: `Message:\n<message>${text}</message>` }],
      },
      { timeout: 15_000, maxRetries: 1 },
    );
    // a declined request means the message itself tripped a safety classifier: treat it as blocked
    if (r.stop_reason === 'refusal') return { allow: false, reason: 'Not allowed here.', by: 'claude' };
    const out = JSON.parse(r.content.find((b) => b.type === 'text')?.text || '{}');
    return { allow: out.allow !== false, reason: out.reason, by: 'claude' };
  } catch (e) {
    // the local rules already passed; if the model is unreachable the message goes through on those alone
    if (e instanceof Anthropic.APIError || e instanceof SyntaxError)
      console.warn('[chat] claude check failed:', e.message);
    return { allow: true, by: 'rules' };
  }
}

// ---------- room ----------
const recent = new Map(); // sender → when they wrote, over a minute
let busy = []; // when anybody did
// A sender is a word made from their address and a key drawn at each start: enough to know them again today, and no address is kept.
const KEY = crypto.randomBytes(32),
  who = (ip) => crypto.createHmac('sha256', KEY).update(ip).digest('hex').slice(0, 16);
const nameRe = /^[A-Za-z0-9_]{2,16}$/;
let seq = log.length ? log[log.length - 1].id : 0;
let emit = () => {};

export function startChat(broadcast) {
  emit = broadcast;
  // the room forgets: every message is deleted 24 hours after it was posted, for everyone
  setInterval(() => {
    for (const [k, l] of recent) if (Date.now() - l.at(-1) > 60_000) recent.delete(k);
    const old = log.filter((m) => Date.now() - m.t >= TTL_MS);
    if (!old.length) return;
    log = log.filter((m) => Date.now() - m.t < TTL_MS);
    for (const m of old) if (!m.hidden) emit('chatDel', { id: m.id });
    save();
  }, 60_000);
}
export const chatModel = () => (client ? 'claude' : 'rules');
export const chatHistory = () =>
  log
    .filter((m) => !m.hidden && Date.now() - m.t < TTL_MS)
    .slice(-80)
    .map(pub);
const pub = (m) => ({ id: m.id, t: m.t, name: m.name, text: m.text });

export async function post(ip, body) {
  const name = String(body?.name || '').trim(),
    text = String(body?.text || '')
      .replace(/\s+/g, ' ')
      .trim();
  if (!nameRe.test(name)) return { ok: false, error: 'Pick a name: 2 to 16 letters, digits or _.' };
  if (localCheck(name) || RESERVED.test(name)) return { ok: false, error: 'Pick another name.' };
  if (!text) return { ok: false, error: 'Empty message.' };
  if (text.length > MAX_LEN) return { ok: false, error: `Keep it under ${MAX_LEN} characters.` };
  const now = Date.now(),
    from = who(ip),
    times = (recent.get(from) || []).filter((t) => now - t < 60_000);
  if (times.length && now - times[times.length - 1] < GAP_MS)
    return { ok: false, error: 'Slow mode: one message every 5 seconds.' };
  if (times.length >= PER_MIN) return { ok: false, error: 'Slow mode: wait a minute.' };
  if (log.slice(-20).some((m) => m.from === from && m.text.toLowerCase() === text.toLowerCase()))
    return { ok: false, error: 'Already sent.' };
  const bad = localCheck(text);
  if (bad) return { ok: false, error: bad };
  // counted before Claude reads it: a message it refuses has cost as much as another
  busy = busy.filter((t) => now - t < 60_000);
  if (busy.length >= PER_MIN_ALL) return { ok: false, error: 'The room is busy. Try again in a minute.' };
  busy.push(now);
  recent.set(from, [...times, now]);
  const verdict = await claudeCheck(`${name}: ${text}`);
  if (!verdict.allow) return { ok: false, error: verdict.reason || 'Not allowed here.' };
  const m = { id: ++seq, t: now, name, text, from, by: verdict.by, reports: [] };
  log.push(m);
  if (log.length > KEEP) log = log.slice(-KEEP);
  save();
  emit('chat', pub(m));
  return { ok: true, msg: pub(m) };
}

export function report(ip, id) {
  const m = log.find((x) => x.id === +id);
  if (!m || m.hidden) return { ok: false };
  const by = who(ip);
  if (!m.reports.includes(by) && m.from !== by) m.reports.push(by);
  if (m.reports.length >= REPORTS_TO_HIDE) {
    m.hidden = true;
    emit('chatDel', { id: m.id });
  }
  save();
  return { ok: true, hidden: !!m.hidden };
}
