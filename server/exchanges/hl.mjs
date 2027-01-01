// Every question to Hyperliquid goes through here. It counts what each one costs (1,200 a minute for one address): a chart or a book somebody opens is
// answered at once, what runs in the background waits for its turn and leaves the last quarter of the minute to them.
const URL_ = 'https://api.hyperliquid.xyz/info',
  FULL = 1100,
  RATE = FULL / 60_000,
  SPARE = [0, 120, 300, 300]; // what must be left before a question of each order of urgency goes
const LIGHT = new Set(['l2Book', 'allMids', 'clearinghouseState', 'spotClearinghouseState', 'exchangeStatus']);
/** what a question costs, its answer's length included */
export const costOf = (b) =>
  LIGHT.has(b.type)
    ? 2
    : b.type === 'candleSnapshot'
      ? 20 + Math.ceil(Math.min(5000, (b.req.endTime - b.req.startTime) / STEP[b.req.interval]) / 60)
      : b.type === 'fundingHistory'
        ? 20 + Math.ceil(Math.min(500, (Date.now() - b.startTime) / 3600_000) / 20)
        : b.type === 'userFills'
          ? 120
          : 20;
const STEP = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '4h': 14400e3, '1d': 86400e3 };
let left = FULL,
  at = Date.now(),
  timer = null,
  on = 0,
  closed = 0,
  spent = [0, 0, 0, 0],
  since = 0;
const wait = [];
const fill = () => {
  const t = Date.now();
  left = Math.min(FULL, left + (t - at) * RATE);
  at = t;
};
function pump() {
  timer = null;
  fill();
  while (wait.length && Date.now() >= closed) {
    // what runs in the background and what comes last share the minute between them, so that neither waits an hour behind the other
    if (Date.now() - since > 60_000) {
      since = Date.now();
      spent = [0, 0, 0, 0];
    }
    const last = wait[0].prio === 2 && spent[3] <= spent[2] ? wait.findIndex((y) => y.prio === 3) : -1,
      i = Math.max(0, last);
    const x = wait[i];
    if (left < x.cost + SPARE[x.prio] || (x.prio > 1 && on >= 4)) break;
    wait.splice(i, 1);
    left -= x.cost;
    spent[x.prio] += x.cost;
    on++;
    go(x)
      .then(x.ok, x.no)
      .finally(() => {
        on--;
        pump();
      });
  }
  if (wait.length && !timer) timer = setTimeout(pump, 150);
}
async function go(x) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(x.body),
    signal: AbortSignal.timeout(12_000),
  });
  if (r.status === 429) {
    left = 0;
    closed = Date.now() + 5000;
  } // the count was wrong: everything stops for five seconds
  if (!r.ok) throw new Error(`HTTP ${r.status} hyperliquid`);
  return r.json();
}
/** prio 0: somebody waits for it · 1: a list · 2: in the background · 3: last, with half of what is left */
export const hl = (body, prio = 1) =>
  new Promise((ok, no) => {
    const c = costOf(body),
      x = { body, prio, cost: c > 0 ? c : 100, ok, no }; // a cost that is no number would stop the count for good
    let i = wait.length;
    while (i && wait[i - 1].prio > prio) i--;
    wait.splice(i, 0, x);
    if (!timer || prio < 2) {
      clearTimeout(timer);
      pump();
    }
  });
export const hlState = () => {
  fill();
  return { left: Math.round(left), waiting: wait.length };
};
