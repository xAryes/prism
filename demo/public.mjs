// The checkout's static files, shared by the offline demo and the live preview.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

export function page(req, res, index) {
  let p;
  try {
    p = decodeURIComponent(req.url.split('?')[0]);
    if (p.includes('\0')) throw Error('invalid path');
  } catch {
    res.writeHead(400).end();
    return true;
  }
  const f = path.resolve(root, '.' + p);
  if (
    f.startsWith(root + path.sep) &&
    fs.existsSync(f) &&
    fs.statSync(f, { throwIfNoEntry: false })?.isFile() &&
    f !== path.join(root, 'index.html')
  ) {
    res.writeHead(200, {
      'content-type': TYPES[path.extname(f)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    fs.createReadStream(f)
      .on('error', () => res.destroy())
      .pipe(res);
    return true;
  }
  if (p === '/index.html' || (!path.extname(p) && !/^\/(api|logo|go)\//.test(p))) {
    res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
    index(res, fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
    return true;
  }
  return false;
}
