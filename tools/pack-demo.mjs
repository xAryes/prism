import { brotliCompressSync, constants } from 'node:zlib';
// Replace both forms, including addresses used as keys. The correspondence lasts only for this recording.
export function packDemo(recording) {
  const aliases = new Map(),
    numbers = new Map();
  for (const order of [...recording.answers.orders.top, ...recording.answers.orders.list]) {
    if (order.venue !== 'lighter' || order.a == null) continue;
    if (!numbers.has(order.a)) numbers.set(order.a, 'demo-' + (numbers.size + 1));
    order.a = numbers.get(order.a);
  }
  const data = JSON.stringify(recording, (k, v) =>
    [
      'links',
      'tg',
      'telegram',
      'chat',
      'clicks',
      'referral',
      'followed',
      'url',
      'link',
      'whoami',
      'chatLog',
      'referrals',
    ].includes(k)
      ? undefined
      : v,
  )
    .replace(/0x[0-9a-f]{40}/gi, (a) => {
      const key = a.toLowerCase();
      if (!aliases.has(key)) aliases.set(key, '0xdec0' + (aliases.size + 1).toString(16).padStart(36, '0'));
      return aliases.get(key);
    })
    .replace(/0x[0-9a-f]{4}…[0-9a-f]{4}/gi, (s) => {
      const found = [...aliases].find(
        ([a]) => a.startsWith(s.slice(0, 6).toLowerCase()) && a.endsWith(s.slice(-4).toLowerCase()),
      );
      return found ? '0xdec0…' + found[1].slice(-4) : 'Demo';
    });
  const bytes = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } });

  if (
    /https?:|0x(?!dec0)[a-f0-9]{4}|"(?:tg|chatLog|referrals|telegram|clicks|links|followed|tokenSecret)":/i.test(data)
  )
    throw Error('Unexpected address or private field. Check the route list.');
  if (bytes.length >= 1800000) throw Error('Too large. Shorten the lists before publishing.');
  return bytes;
}
