// Which version of the page this server gives out: a short print of what is in public/. An open tab hears it at each connection
// and says so when it is no longer its own.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const KEEP_MS = 10_000,
  known = new Map(); // folder → { at, v }

/** files: [name, content], in any order */
export function printOf(files) {
  const h = crypto.createHash('sha1');
  for (const [name, body] of [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
    h.update(`${name}\0`).update(body).update('\0');
  return h.digest('hex').slice(0, 12);
}
/** the page, its scripts and its styles; '' when the folder cannot be read */
export function versionOf(dir, now = Date.now()) {
  const was = known.get(dir);
  if (was && now - was.at < KEEP_MS) return was.v;
  let v = '';
  try {
    v = printOf(
      fs
        .readdirSync(dir)
        .filter((f) => /\.(js|css|html)$/.test(f))
        .map((f) => [f, fs.readFileSync(path.join(dir, f))]),
    );
  } catch {
    /* an update is being written: the next connection tells it */
  }
  known.set(dir, { at: now, v });
  return v;
}
