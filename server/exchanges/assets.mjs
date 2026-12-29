// Which asset is this contract about? Exchanges write the same thing in many ways (XBT, 1000PEPE, NVDASTOCK, CL) and sometimes give two things
// the same ticker (DASH the coin, DoorDash the share). The ticker is cleaned first; then the price settles it: contracts about the same asset
// trade at the same price everywhere, so one that sits more than 8% away from the others is about something else. One exception: a coin whose
// deposits are closed trades at a price of its own on each exchange, for millions a day.
const ALIAS = {
  XBT: 'BTC',
  ZKSYNC: 'ZK',
  PUMPFUN: 'PUMP',
  SKYAI1: 'SKYAI',
  LUNA2: 'LUNA',
  RNDR: 'RENDER',
  BEAMX: 'BEAM',
  TONCOIN: 'GRAM',
  TON: 'GRAM',
  NEIROCTO: 'NEIRO',
  NEIROETH: 'NEIROETH',
  LIGHTER: 'LIT',
  VARIATIONAL: 'VAR',
  SPX6900: 'SPX',
  XAU: 'GOLD',
  XAG: 'SILVER',
  XPT: 'PLATINUM',
  XPD: 'PALLADIUM',
  XCU: 'COPPER',
  HG: 'COPPER',
  XAL: 'ALUMINIUM',
  ALUMINUM: 'ALUMINIUM',
  XNI: 'NICKEL',
  XPB: 'LEAD',
  CL: 'WTIOIL',
  WTI: 'WTIOIL',
  USOIL: 'WTIOIL',
  OILWTI: 'WTIOIL',
  XTI: 'WTIOIL',
  BZ: 'BRENTOIL',
  BRENT: 'BRENTOIL',
  UKOIL: 'BRENTOIL',
  OILBRENT: 'BRENTOIL',
  XBR: 'BRENTOIL',
  NG: 'NATGAS',
  NGAS: 'NATGAS',
  XNG: 'NATGAS',
  HO: 'HEATOIL',
  HEATINGOIL: 'HEATOIL',
  XZN: 'ZINC',
  NAS100: 'NDX',
  NDX100: 'NDX',
  NASDAQ100: 'NDX',
  US100: 'NDX',
  XYZ100: 'NDX',
  TECH100m: 'NDX',
  SPX500m: 'SP500',
  SPX500: 'SP500',
  US500: 'SP500',
  JPN225: 'JP225',
  NIKKEI225: 'JP225',
  US2000: 'RUT',
  RUSSELL2000: 'RUT',
  US30: 'DJI',
  DOWJONES: 'DJI',
  NVIDIA: 'NVDA',
  ANTHROPIC: 'ANT',
  ANTHROP: 'ANT',
  ANTH: 'ANT',
  SPACEX: 'SPCX',
  OAI: 'OPENAI',
  SKHX: 'SKHYNIX',
  SMSN: 'SAMSUNG',
  TSMC: 'TSM',
  GOOG: 'GOOGL',
  GIGADEVICE: 'GIGADEV',
  MOONSHOTAI: 'MOONSHOT',
  EUR: 'EURUSD',
  GBP: 'GBPUSD',
  JPY: 'USDJPY',
  CHF: 'USDCHF',
  KRW: 'USDKRW',
  AUD: 'AUDUSD',
};
/** The same company, another of its shares: GigaDevice is listed in Shanghai and, some 6% lower, in Hong Kong. edgeX's contract follows the second */
const OTHER = { 'edgex:GIGADEV': 'GIGADEVHK' };
// dollars themselves, and currencies quoted against the dollar the other way round
const NOT = new Set('USDC USDT USDE USDS FDUSD DAI USD1 PYUSD TUSD RLUSD TRY BRL MXN CNH INR ZAR SGD'.split(' '));
/** "1000PEPE" → { t: "PEPE", mult: 1000 } · "NVDASTOCK" → NVDA · null for a contract quoted in something else than dollars */
export function clean(raw, cls) {
  let t = String(raw || ''),
    mult = 1,
    m;
  if ((/HKD$/.test(t) && t.length > 4) || NOT.has(t)) return null;
  if (cls !== 'c' && /STOCK$/.test(t) && t.length > 6) t = t.slice(0, -5);
  if (cls !== 'c' && /^(SKHYNIX|SAMSUNG|HYUNDAI)USD$/.test(t)) t = t.slice(0, -3);
  if ((m = /^K(PEPE|BONK|SHIB|FLOKI|LUNC|NEIRO|DOGS|XEC|BOME|SATS)$/.exec(t))) return { t: m[1], mult: 1000 }; // GRVT writes the k of a thousand as a capital: KAITO and KAS are coins of their own
  if (cls !== 's' && (m = /^(1000000|100000|10000|1000|1M|k)([A-Z0-9]{2,})$/.exec(t))) {
    t = m[2];
    mult = m[1] === 'k' ? 1000 : m[1] === '1M' ? 1e6 : +m[1];
  } else if (cls === 'c' && (m = /^([A-Z]{3,})1000$/.exec(t))) {
    t = m[1];
    mult = 1000;
  }
  return { t: ALIAS[t] || t, mult };
}
// two currencies side by side are a currency pair, whatever drawer the exchange keeps it in
const CUR = 'EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY|CNH|CNY|MXN|KRW|BRL|INR|TRY|ZAR|SGD|HKD|SEK|NOK',
  PAIR = new RegExp(`^(?:${CUR})(?:${CUR})$`);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const near = (a, b, by = 0.08) => a > 0 && b > 0 && Math.abs(Math.log(a / b)) < by;
/** the same coin all the same: both sides trade millions a day, less than a factor of two apart */
const apart = (r, px, rows) =>
  r.vol >= 5e6 &&
  near(r.unit, px, Math.LN2) &&
  rows.reduce((s, x) => s + (near(x.unit, px) ? x.vol || 0 : 0), 0) >= 5e6;
/** The price most of the money agrees on: of the prices quoted, the one with the most volume within 8% of it. */
function agreed(rows) {
  let best = null,
    w = -1;
  for (const r of rows) {
    let v = 0;
    for (const x of rows) if (near(x.unit, r.unit)) v += (x.vol || 0) + 1;
    if (v > w) {
      w = v;
      best = r.unit;
    }
  }
  return best;
}
/** lists: Map venue → items. known(t): { cls, px } of what Prism already calls this ticker (px: its price on the Solana venues), or null.
 *  → Map base → { base, cls, px, rows: [{ venue, ...item, mult, unit }] }, one contract for each exchange (the most traded one) */
export function identify(lists, known = () => null) {
  const flagged = new Map(),
    loose = [];
  const put = (k, row) => {
    if (!flagged.has(k)) flagged.set(k, []);
    flagged.get(k).push(row);
  };
  for (const [venue, list] of lists)
    for (const x of list) {
      if (!(x.px > 0)) continue;
      const c = clean(OTHER[`${venue}:${x.t}`] || x.t, x.cls);
      if (!c) continue;
      const row = { ...x, venue, tick: c.t, mult: c.mult, unit: x.px / c.mult },
        cls = PAIR.test(c.t) ? 'f' : x.cls;
      if (cls) put(`${cls}:${c.t}`, row);
      else loose.push(row);
    }
  const ref = new Map([...flagged].map(([k, rows]) => [k, agreed(rows)]));
  for (const r of loose) {
    // no class given: the asset of that ticker whose price fits
    let k = null;
    // a share in token form carries an x at the end (NVDAX): it is the share, when the price is the share's
    if (
      /^[A-Z]{2,}X$/.test(r.tick) &&
      near(r.unit, ref.get(`s:${r.tick.slice(0, -1)}`) || 0) &&
      !near(r.unit, ref.get(`s:${r.tick}`) || ref.get(`c:${r.tick}`) || 0)
    ) {
      r.tick = r.tick.slice(0, -1);
      put(`s:${r.tick}`, r);
      continue;
    }
    for (const cls of ['s', 'c', 'm', 'f']) {
      const p = ref.get(`${cls}:${r.tick}`);
      if (!p) continue;
      if (near(r.unit, p) || (cls === 'c' && apart(r, p, flagged.get(`c:${r.tick}`) || []))) {
        k = `${cls}:${r.tick}`;
        break;
      }
      if (r.mult > 1 && near(r.px, p)) {
        r.mult = 1;
        r.unit = r.px;
        k = `${cls}:${r.tick}`;
        break;
      }
    }
    const share = /^\w+:/.test(r.sym) || r.stock;
    if (!k && share && ref.has(`s:${r.tick}`) && !ref.has(`c:${r.tick}`)) k = `s:${r.tick}`; // a share for sure: the price with the most money behind it is settled below, all of them together
    if (!k) {
      if (['s', 'c', 'm', 'f'].some((cls) => ref.has(`${cls}:${r.tick}`))) continue;
      /* that ticker, another price: not the same thing, left out */ const cls =
        known(r.tick)?.cls || (share ? 's' : 'c');
      k = `${cls}:${r.tick}`;
    }
    put(k, r);
    if (!ref.has(k)) ref.set(k, r.unit);
  }
  // one ticker at one price under two labels (gold tokens, a currency filed under stocks) is one asset: the larger group keeps its label
  for (const t of new Set([...flagged.keys()].map((k) => k.slice(2)))) {
    const ks = ['c', 's', 'm', 'f'].map((c) => `${c}:${t}`).filter((k) => flagged.has(k));
    if (ks.length < 2) continue;
    ks.sort((a, b) => flagged.get(b).length - flagged.get(a).length);
    for (let i = 0; i < ks.length; i++)
      for (let j = i + 1; j < ks.length; j++) {
        const a = flagged.get(ks[i]),
          b = flagged.get(ks[j]);
        if (a && b && near(agreed(a), agreed(b), 0.04)) {
          a.push(...b);
          flagged.delete(ks[j]);
        }
      }
  }
  const by = new Map(); // ticker → its assets
  for (const [k, rows] of flagged) {
    const [cls, t] = k.split(':'),
      px = agreed(rows),
      fit = rows.filter((r) => near(r.unit, px) || (cls === 'c' && apart(r, px, rows))),
      one = new Map();
    for (const r of fit) {
      const o = one.get(r.venue);
      if (!o || (r.vol || 0) > (o.vol || 0)) one.set(r.venue, r);
    }
    if (!by.has(t)) by.set(t, []);
    by.get(t).push({ base: t, cls, px: median([...one.values()].map((r) => r.unit)), rows: [...one.values()] });
  }
  const out = new Map();
  for (const [t, list] of by) {
    // two assets, one ticker: the plain name goes to the one Prism already calls that way (same price on the Solana venues), else to the
    // most traded; the other gets an ending that says what it is. A ticker Prism uses for something else is never given away
    const own = known(t),
      size = (a) => a.rows.reduce((s, r) => s + (r.oi || 0) + (r.vol || 0), 0),
      mine = (a) => (own?.px ? near(a.px, own.px) : own?.cls === a.cls);
    list.sort((a, b) => mine(b) - mine(a) || size(b) - size(a));
    list.forEach((a, i) => {
      if (i || (own?.px && !mine(a))) {
        if (a.cls === 'm' || a.cls === 'f') return;
        a.base = `${t}.${a.cls === 'c' ? 'C' : 'US'}`;
      }
      if (!out.has(a.base)) out.set(a.base, a);
    }); // a pair quoted the other way round is left out
  }
  return out;
}
