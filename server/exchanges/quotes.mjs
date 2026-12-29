// Hyperliquid renews its list of middle prices every twelve seconds only, by asking or by its socket. While somebody looks, the best bid and ask of each
// of its markets come from its socket as they change instead. index.mjs reads them with Aster's, every three seconds: both prices are of one moment.
import { num } from '../util.mjs';
import { stream } from '../ws.mjs';

const Q = new Map(),
  asked = new Set();
let ws = null,
  send = null,
  heard = 0,
  closing = null;
const say = (method, coin) => send?.({ method, subscription: { type: 'bbo', coin } });
function follow(coins) {
  const want = new Set(coins);
  for (const c of want)
    if (!asked.has(c)) {
      asked.add(c);
      say('subscribe', c);
    }
  for (const c of asked)
    if (!want.has(c)) {
      asked.delete(c);
      Q.delete(c);
      say('unsubscribe', c);
    }
}
const shut = () => {
  closing = null;
  ws?.close();
  ws = send = null;
  heard = 0;
  Q.clear();
  asked.clear();
};
/** coins: the markets to follow, or null when nobody looks (the connection closes a minute later). Returns coin → [bid, ask] while the feed talks, else null. */
export function hlQuotes(coins) {
  if (!coins?.length) {
    if (ws) closing ||= setTimeout(shut, 60_000);
  } else {
    clearTimeout(closing);
    closing = null;
    let first = coins;
    if (ws) {
      if (send) follow(coins);
    } else
      ws = stream({
        url: 'wss://api.hyperliquid.xyz/ws',
        ping: { method: 'ping' },
        quietMs: 20_000,
        onOpen: (s) => {
          Q.clear();
          asked.clear();
          send = s;
          follow(first);
        },
        onMessage: (m) => {
          if (m.channel !== 'bbo') return;
          heard = Date.now();
          const [b, a] = m.data.bbo || [],
            bid = num(b?.px),
            ask = num(a?.px);
          if (bid > 0 && ask >= bid) Q.set(m.data.coin, [bid, ask]);
        },
      });
  }
  return Date.now() - heard < 10_000 ? Q : null; // the busiest markets change several times a second: ten seconds of silence is a feed that stopped
}
