// Phoenix and Bulk send the whole book of a market at every change: all of them together were four fifths of what this server took in. So a book is followed
// while a page shows it or an alert waits for its price. While a page is open, each of the others is looked at for an instant twice a minute, which is
// enough for its spread and its depth: its price comes from a lighter feed.
const GRACE = 20_000, // once no page shows it any more: going back and forth between two markets keeps both
  LATE = 6000;

/** on(sym), off(sym): begin and stop to receive the whole book of a market · every: ms between two looks at the same one */
export function looks({ on, off, every = 30_000, grace = GRACE, late = LATE }) {
  const held = new Map(), // market → followed until then
    seen = new Map(); // market → looked at since then
  let syms = [],
    open = false,
    next = 0,
    due = 0;
  const drop = (s) => {
      held.delete(s);
      seen.delete(s);
      off(s);
    },
    look = (s) => {
      if (held.has(s) || seen.has(s)) return;
      seen.set(s, Date.now());
      on(s);
    },
    step = Math.min(250, every / 4);
  setInterval(() => {
    const t = Date.now();
    for (const [s, until] of held) if (t > until) drop(s);
    for (const [s, since] of seen) if (t - since > late) drop(s);
    if (!open || !syms.length) return;
    // spread over the half minute, so that they never come all at once
    for (due += (step * syms.length) / every; due >= 1; due--) look(syms[next++ % syms.length]);
  }, step).unref();
  return {
    /** the markets of the DEX: one that left is no longer asked for */
    list(l) {
      const s = new Set(l);
      for (const k of [...held.keys(), ...seen.keys()]) if (!s.has(k)) drop(k);
      syms = l;
    },
    /** shown: the markets to follow · some: is a page open */
    want(shown, some) {
      const until = Date.now() + grace;
      for (const s of shown) {
        if (!syms.includes(s)) continue;
        if (!held.has(s) && !seen.delete(s)) on(s);
        held.set(s, until);
      }
      if (some && !open) syms.forEach(look); // the first page finds them all: it takes a second
      open = some;
    },
    /** A book has come: true when it is followed, false when it was a look, which is over; null when nobody asked for it. */
    came(s) {
      if (held.has(s)) return true;
      if (!seen.has(s)) return null;
      drop(s);
      return false;
    },
    /** a new connection knows nothing of what was asked on the last one */
    again() {
      const t = Date.now();
      for (const s of seen.keys()) seen.set(s, t);
      for (const s of [...held.keys(), ...seen.keys()]) on(s);
    },
  };
}
