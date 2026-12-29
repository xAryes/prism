// The live stream as a WebSocket, for pages opened over plain HTTP (this machine, a local network). There a browser keeps six connections to a host for all
// its tabs, and an EventSource holds one as long as it lives: with six tabs of Prism open nothing answered any more, in any of them. A WebSocket is not
// counted among the six. Pages only listen here; what they ask goes by ordinary requests.
import crypto from 'node:crypto';

/** one text message as a server sends it: whole, not masked */
function frame(text) {
  const b = Buffer.from(text),
    n = b.length,
    h = Buffer.alloc(n < 126 ? 2 : n < 65_536 ? 4 : 10);
  h[0] = 0x81;
  if (n < 126) h[1] = n;
  else if (n < 65_536) {
    h[1] = 126;
    h.writeUInt16BE(n, 2);
  } else {
    h[1] = 127;
    h.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([h, b]);
}
/** answers the browser's handshake: gives what writes to it, or null when it was no WebSocket */
export function accept(req, sock) {
  const key = req.headers['sec-websocket-key'];
  if (!key || !/^websocket$/i.test(req.headers.upgrade || '') || req.headers['sec-websocket-version'] !== '13') {
    sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  sock.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`,
  );
  sock.setNoDelay(true);
  sock.setTimeout(0);
  sock.on('data', (d) => {
    if ((d[0] & 15) === 8) sock.end(Buffer.from([0x88, 0]));
  }); // the one thing a page says here: goodbye
  return (text) => sock.write(frame(text));
}
