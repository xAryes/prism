// Reconnecting WebSocket client (Node 22+ global WebSocket) with keepalive and resubscribe.
// A closed event does not always come (the Mac slept, the network dropped, a server that accepts and never answers), so a watchdog
// drops a connection that has not opened after `openMs`, or that has said nothing for `quietMs`, and makes a new one.
import { gunzipSync } from 'node:zlib';
import { now } from './util.mjs';

/** What a message says. Some exchanges send bytes instead of text, and pack them (gzip). */
const words = (d) => {
  if (typeof d === 'string') return d;
  const b = Buffer.from(d);
  return (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString();
};

/** onText: a message that is not JSON ("Ping"), for the exchanges that expect an answer to it */
export function stream({
  url,
  status,
  onOpen,
  onMessage,
  onText,
  ping,
  pingMs = 25000,
  openMs = 15000,
  quietMs = 60000,
}) {
  let ws = null,
    timer,
    retry,
    alive = true,
    backoff = 1000,
    last = now();
  const link = { up: false, since: 0 };
  if (status) (status.links ||= []).push(link);
  // a venue is up when every one of its connections is; since: open without a cut from then on
  const mark = (up) => {
    if (up && !link.up) link.since = now();
    link.up = up;
    if (status) {
      status.wsUp = status.links.every((l) => l.up);
      if (up) status.wsLast = now();
    }
  };
  const again = () => {
    clearInterval(timer);
    clearTimeout(retry);
    mark(false);
    if (!alive) return;
    retry = setTimeout(connect, backoff * (0.8 + Math.random() * 0.4));
    backoff = Math.min(backoff * 2, 30000);
  };
  const drop = (why) => {
    const old = ws;
    ws = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.onerror = () => {};
      try {
        old.close();
      } catch {
        /* never opened */
      }
    }
    if (why) status?.fail(why);
    again();
  };
  function connect() {
    if (!alive) return;
    last = now();
    let s;
    try {
      s = ws = new WebSocket(url);
      s.binaryType = 'arraybuffer';
    } catch (e) {
      status?.fail(e);
      return again();
    }
    s.onopen = () => {
      last = now();
      mark(true);
      onOpen((msg) => s.readyState === 1 && s.send(JSON.stringify(msg)));
      clearInterval(timer);
      if (ping) timer = setInterval(() => s.readyState === 1 && s.send(JSON.stringify(ping)), pingMs);
    };
    s.onmessage = (e) => {
      last = now();
      backoff = 1000;
      if (status) status.wsLast = last; // only a feed that talks resets the wait
      let raw, d;
      try {
        raw = words(e.data);
        d = JSON.parse(raw);
      } catch {
        if (raw) onText?.(raw);
        return;
      }
      try {
        onMessage(d);
      } catch (err) {
        status?.fail(err);
      }
    };
    s.onerror = (e) => status?.fail(e?.message || 'websocket error');
    s.onclose = () => {
      if (s === ws) drop();
    };
  }
  const watch = setInterval(
    () => {
      if (!ws) return;
      const idle = now() - last;
      if (ws.readyState !== 1 ? idle > openMs : idle > quietMs)
        drop(ws.readyState !== 1 ? 'the live feed did not open' : 'the live feed went silent');
    },
    Math.min(5000, openMs / 3, quietMs / 3),
  );
  connect();
  return {
    send: (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg)),
    raw: (text) => ws?.readyState === 1 && ws.send(text), // some exchanges want a bare "ping"
    close: () => {
      alive = false;
      clearInterval(timer);
      clearInterval(watch);
      clearTimeout(retry);
      ws?.close();
    },
  };
}
