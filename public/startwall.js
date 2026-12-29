// The light of the start screen: Bitcoin's last day seen through ribbed glass, one rib and one colour for each DEX. Drawn cell by
// cell with an 8×8 ordered dither. It runs in a worker when the browser has one, so it stays smooth while the app loads.
// It keeps moving for as long as the screen is there: the glass sways, a trade on a venue makes its ribs flare, the pointer lifts those under it.
import { BAYER, clamp, in3, mix, out3, shades } from './light.js';
export const LEAVE = 420,
  RISE = 520,
  STEP = 24,
  WAIT = 0.24; // ms: the exit, one rib lighting up, the delay from one rib to the next · what a venue that has not answered shows of its light

/** w, h: size in cells · colours: one [r, g, b] a rib, left to right · line: prices, oldest first · light: the light theme · head: row of the header's bottom line */
export function wall(canvas, { w, h, colours, line, light, head }) {
  const g = canvas.getContext('2d'),
    n = colours.length,
    rib = new Uint8Array(w),
    u = new Float32Array(w),
    yi = new Int32Array(w),
    gain = new Float32Array(w),
    fall = new Float32Array(h * 3);
  const img = g.createImageData(w, h),
    px = new Uint32Array(img.data.buffer),
    pal = new Uint32Array(n * 5),
    on = new Float64Array(n).fill(Infinity);
  const flare = new Float32Array(n),
    lift = new Float32Array(n),
    mouse = { x: 0.5, k: 0, to: 0 };
  let was = 0; // what a trade adds to a rib, what the pointer adds, where the pointer is
  colours.forEach((c, i) => pal.set(shades(c, light), i * 5));
  for (let x = 0; x < w; x++) {
    rib[x] = Math.min(n - 1, Math.floor((x / w) * n));
    u[x] = (x / w) * n - rib[x];
  }
  const lo = Math.min(...line),
    hi = Math.max(...line),
    at = (f) => {
      const p = clamp(f) * (line.length - 1),
        i = Math.floor(p),
        a = line[i],
        b = line[Math.min(line.length - 1, i + 1)];
      return (mix(a, b, p - i) - lo) / (hi - lo || 1);
    };

  /** one picture: t ms since the start, q 0 → 1 while it leaves */
  function draw(t, q = 0) {
    const e = in3(q),
      bend = mix(-1.7, 1, out3(q * 1.6)),
      top = h * 0.55,
      low = h * 0.74,
      L1 = mix(h * 0.052, 0.3, Math.sqrt(e)),
      L2 = mix(h * 0.014, 0.3, e),
      foot = h * 0.9,
      dt = Math.min(80, Math.max(0, t - was));
    was = t;
    for (let d = -h; d < h * 2; d++)
      fall[d + h] =
        d < 0
          ? Math.exp(d / L2)
          : 0.42 * (1 - e) * Math.exp(-((d / (L1 * 2.7)) ** 2)) + (1 - 0.42 * (1 - e)) * Math.exp(-d / L1);
    // a trade's flare dies out in a third of a second; the ribs near the pointer follow it with a little weight
    const slow = 1 - Math.exp(-dt / 140),
      die = Math.exp(-dt / 330);
    mouse.k += (mouse.to - mouse.k) * slow;
    for (let r = 0; r < n; r++) {
      flare[r] *= die;
      lift[r] += (mouse.k * Math.exp(-((((r + 0.5) / n - mouse.x) / 0.075) ** 2)) - lift[r]) * slow;
    }
    const glint = ((t / 7400) % 1) * 1.5 - 0.25;
    let y0 = h,
      y1 = 0;
    for (let x = 0; x < w; x++) {
      const r = rib[x],
        live = out3((t - on[r]) / RISE),
        wait = out3((t - 350 - r * STEP) / 900),
        a = Math.max(live, wait),
        f = (r + 0.5 + (u[x] - 0.5) * bend + Math.sin(t / 900 + r * 0.7) * 0.05 * (1 - e)) / n,
        up = (Math.sin(t / 2300 + r * 0.42) * 0.011 + flare[r] * 0.018 + lift[r] * 0.036) * h * a;
      yi[x] = Math.round(mix(mix(low + h * 0.3, low - at(f) * (low - top), a) - up, head, e));
      if (yi[x] < y0) y0 = yi[x];
      if (yi[x] > y1) y1 = yi[x];
      const flute = 0.4 + 0.6 * Math.sin(Math.PI * u[x]) ** 0.7 + (u[x] > 0.07 && u[x] < 0.11 ? 0.3 : 0); // round glass: darker at the joints, one thin reflection
      gain[x] = mix(
        Math.max(live, wait * WAIT) *
          flute *
          (0.86 + 0.14 * Math.sin(t / 620 + x * 0.045)) *
          (1 + flare[r] * 0.95 + lift[r] * 0.7 + 0.32 * Math.exp(-(((x / w - glint) / 0.045) ** 2))),
        1,
        e,
      );
    }
    // only the rows the light can reach are worked out: nothing shows ten widths above the line, nor under the names
    const from = Math.max(0, Math.floor(y0 - L2 * 7 - 2)),
      to = q ? h : Math.min(h, Math.ceil(foot) + 1);
    px.fill(0);
    for (let y = from, i = from * w; y < to; y++) {
      const by = (y & 7) << 3,
        dim = q ? 1 : clamp((foot - y) / (h * 0.1)); // it dies out above the names
      for (let x = 0; x < w; x++, i++) {
        const v = fall[Math.max(0, Math.min(h * 3 - 1, y - yi[x] + h))] * gain[x] * dim * 4.4;
        if (v < 0.02) continue;
        let k = v | 0;
        if (v - k > BAYER[by + (x & 7)]) k++;
        px[i] = pal[rib[x] * 5 + (k > 4 ? 4 : k)];
      }
    }
    g.putImageData(img, 0, 0);
  }
  return {
    draw,
    lit: (i, t) => {
      if (on[i] === Infinity) on[i] = t;
    },
    flare: (i, k) => {
      flare[i] = Math.min(1.1, flare[i] + k);
    },
    point: (x) => {
      if (x == null) mouse.to = 0;
      else {
        if (mouse.k < 0.02) mouse.x = x;
        mouse.x += (x - mouse.x) * 0.5;
        mouse.to = 1;
      }
    },
    ribs: n,
  };
}

/** plays it: live(i) lights a rib, flare(i, k) makes it flash, point(x) follows the pointer, leave() sends it up to the header's line, then calls cut */
export function play(canvas, opt, cut) {
  const W = wall(canvas, opt),
    T0 = performance.now(),
    raf = globalThis.requestAnimationFrame
      ? (f) => requestAnimationFrame(f)
      : (f) => setTimeout(() => f(performance.now()), 16);
  let gone = null,
    held = null,
    stop = false,
    odd = 0;
  // every frame while it lights up, leaves or is played with; one in two once it only sways
  let busy = T0 + 3200;
  const wake = (ms) => {
    busy = Math.max(busy, performance.now() + ms);
  };
  const frame = () => {
    if (stop) return;
    const now = performance.now();
    if (gone == null && now > busy && (odd ^= 1)) return raf(frame);
    const t = held ?? now - T0,
      q = gone == null ? 0 : (now - gone) / LEAVE;
    W.draw(t, Math.min(1, q));
    if (q >= 1) {
      stop = true;
      cut();
      return;
    }
    raf(frame);
  };
  raf(frame);
  return {
    live: (i) => W.lit(i, Math.max(performance.now() - T0, i * STEP)),
    flare: (i, k) => {
      W.flare(i, k);
      wake(500);
    },
    point: (x) => {
      W.point(x);
      wake(700);
    },
    leave: () => {
      gone ??= performance.now();
    },
    seek: (t, q = 0) => {
      stop = true;
      for (let i = 0; i < W.ribs; i++) W.lit(i, i * STEP);
      W.draw(t, q);
    },
    stop: () => {
      stop = true;
    },
  };
}

// in a worker: the same, by messages
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let p = null;
  globalThis.onmessage = ({ data: m }) => {
    if (m.canvas) p = play(m.canvas, m.opt, () => postMessage('cut'));
    else if (m.live) m.live.forEach((i) => p?.live(i));
    else if (m.flare) m.flare.forEach(([i, k]) => p?.flare(i, k));
    else if ('point' in m) p?.point(m.point);
    else if (m.leave) p?.leave();
    else if (m.seek) p?.seek(...m.seek);
  };
}
