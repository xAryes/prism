// Serves this checkout's public/ on its own port, with the data (API, stream, logos) taken from a running Prism.
//   node tools/qa/preview.mjs [port=3812] [data=3800]
// Chat posts are refused, so a test can never write into the live chat. What the alerts say to Telegram and the owner's links pass, but never to the live server.
import http from 'node:http';
import { page } from '../../demo/public.mjs';
const port = +(process.argv[2] || 3812),
  up = +(process.argv[3] || 3800);
/** What a page of this address says of itself, said as a page of the server the data comes from: it answers to its own pages only. */
const own = (h) => {
  const mine = new RegExp(`^https?://(localhost|127\\.0\\.0\\.1):${port}(?=/|$)`),
    as = `http://localhost:${up}`;
  return {
    ...h,
    host: `localhost:${up}`,
    ...(h.origin ? { origin: h.origin.replace(mine, as) } : {}),
    ...(h.referer ? { referer: h.referer.replace(mine, as) } : {}),
  };
};
/** index.html with what the server puts in it for the start screen: Bitcoin's last day and the DEXs that answer */
const index = async (s, html) => {
  const from = await fetch(`http://127.0.0.1:${up}/`, { signal: AbortSignal.timeout(1500) })
      .then((r) => r.text())
      .catch(() => ''),
    day = /<script type="application\/json" id="start-data">[^<]*<\/script>/.exec(from)?.[0] || '';
  s.end(html.replace('<head>', () => `<head>${day}`));
};
http
  .createServer((q, s) => {
    const p = q.url.split('?')[0];
    if (q.method !== 'GET' && !(['/api/telegram', '/api/links'].includes(p) && ![3800, 3801].includes(up))) {
      s.writeHead(403);
      return s.end('{"error":"preview: read only"}');
    }
    if (page(q, s, index)) return;
    const r = http.request(
      {
        host: '127.0.0.1',
        port: up,
        method: q.method,
        path: q.url,
        headers: own(q.headers),
      },
      (x) => {
        s.writeHead(x.statusCode, x.headers);
        x.pipe(s);
      },
    );
    r.on('error', () => {
      if (!s.headersSent) s.writeHead(502);
      s.end();
    });
    s.on('close', () => r.destroy());
    q.pipe(r);
  })
  .on('upgrade', (q, sock) => {
    // the live stream, a WebSocket over plain HTTP
    const r = http.request({
      host: '127.0.0.1',
      port: up,
      path: q.url,
      headers: own(q.headers),
    });
    sock.on('error', () => sock.destroy());
    sock.on('close', () => r.destroy());
    r.on('upgrade', (x, far, head) => {
      sock.write(
        `HTTP/1.1 101 Switching Protocols\r\n${Object.entries(x.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n')}\r\n\r\n`,
      );
      if (head.length) sock.write(head);
      far.on('error', () => sock.destroy());
      far.on('close', () => sock.destroy());
      sock.on('close', () => far.destroy());
      far.pipe(sock);
      sock.pipe(far);
    });
    r.on('response', () => sock.destroy());
    r.on('error', () => sock.destroy());
    r.end();
  })
  .listen(port, '127.0.0.1', () => console.log(`preview http://localhost:${port} (data from :${up})`));
