/**
 * Transition Foley Scheduler for all 13 SuperSlide transitions (10 spatial + 3 carry).
 * Context-agnostic: runs identically on live AudioContext and offline OfflineAudioContext.
 */

import { clamp, lerp } from "../math.js";
import { xorshift } from "./dsp.js";
import { PAD_LIBRARY, harm } from "./pads.js";

export const TRANSITION_FOLEY_NAMES = [
  "fade",
  "portal-in",
  "portal-out",
  "fold",
  "wash",
  "flaps",
  "slam",
  "daybreak",
  "line",
  "tear",
  "morph-rect",
  "zoom-through",
  "iris",
];

export const TRANSITION_DUCK_CUES = {
  slam: {
    normTime: 0.285,
    profile: { depth: 0.44, attack: 0.01, hold: 0.06, release: 0.34 },
  },
  tear: {
    normTime: 0.56,
    profile: { depth: 0.52, attack: 0.015, hold: 0.05, release: 0.28 },
  },
  "portal-in": {
    normTime: 0.12,
    profile: { depth: 0.58, attack: 0.02, hold: 0.06, release: 0.3 },
  },
  "zoom-through": {
    normTime: 0.14,
    profile: { depth: 0.55, attack: 0.02, hold: 0.06, release: 0.3 },
  },
  daybreak: {
    normTime: 0.3,
    profile: { depth: 0.54, attack: 0.025, hold: 0.08, release: 0.36 },
  },
};

export function scheduleCurve(param, t0, dur, points, exp = false) {
  if (!param || !points || !points.length) return;
  const val0 = exp ? Math.max(1e-4, points[0][1]) : points[0][1];
  let lastT = t0 + points[0][0] * dur;
  if (typeof param.setValueAtTime === "function") {
    param.setValueAtTime(val0, lastT);
    for (let i = 1; i < points.length; i++) {
      const t = Math.max(lastT, t0 + points[i][0] * dur);
      lastT = t;
      if (exp && typeof param.exponentialRampToValueAtTime === "function") {
        param.exponentialRampToValueAtTime(Math.max(1e-4, points[i][1]), t);
      } else if (typeof param.linearRampToValueAtTime === "function") {
        param.linearRampToValueAtTime(points[i][1], t);
      }
    }
  } else {
    param.value = val0;
  }
}

export function stopSafe(src, t) {
  if (!src || typeof src.stop !== "function") return;
  try {
    src.stop(t);
  } catch {}
}

function createTransitionGroup(ctx, buses, { gain = 1, mid = 0.2, wet = 0.6 } = {}) {
  const g = (v = 1) => {
    const node = ctx.createGain();
    node.gain.value = v;
    return node;
  };
  const out = g(gain);
  const send = g(gain);
  const dry = g(1);
  const midNode = g(1);
  const wetNode = g(1);
  const midSend = g(mid);
  const wetSend = g(wet);

  if (buses?.trBus) out.connect(buses.trBus);
  if (buses?.hallSend) send.connect(buses.hallSend);

  dry.connect(out);
  midNode.connect(out);
  wetNode.connect(out);
  midNode.connect(midSend);
  wetNode.connect(wetSend);
  midSend.connect(send);
  wetSend.connect(send);

  const nodes = [out, send, dry, midNode, wetNode, midSend, wetSend];

  return {
    dry,
    mid: midNode,
    wet: wetNode,
    out,
    send,
    fade(fadeSec = 0.5, now = ctx.currentTime ?? 0) {
      const d = Math.max(0.01, fadeSec);
      for (const param of [out.gain, send.gain]) {
        try {
          if (typeof param.cancelScheduledValues === "function") {
            const cur = param.value ?? 1;
            param.cancelScheduledValues(now);
            param.setValueAtTime(cur, now);
            param.linearRampToValueAtTime(0, now + d);
          } else {
            param.value = 0;
          }
        } catch {}
      }
    },
    free() {
      for (const n of nodes) {
        try {
          if (typeof n.disconnect === "function") n.disconnect();
        } catch {}
      }
    },
  };
}

/**
 * Schedule deterministic multi-track transition Foley onto `ctx`.
 */
export function scheduleTransitionFoley(
  ctx,
  buses,
  helpers,
  { name = "fade", dur = 2, reverse = false, t0 = (ctx.currentTime ?? 0) + 0.015, seed = 1 } = {}
) {
  const rng = xorshift(seed);
  const r = Math.max(0.2, dur);
  const group = createTransitionGroup(ctx, buses, { mid: 0.2, wet: 0.6 });
  const activeSources = [];
  const activeNodes = [];
  let extraTail = 4;

  const startAt = (m) => t0 + m * r;

  const noiseSweep = (
    padName,
    filterType,
    gainCurve,
    freqCurve,
    { q = 0.8, pan = null, rate = 1, rateCurve = null, bus = "dry", tail = 0 } = {}
  ) => {
    const buf = helpers?.getPadBuffer?.(padName);
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0;
    src.connect(filter);
    filter.connect(gainNode);

    let tailNode = gainNode;
    if (pan && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      scheduleCurve(panner.pan, t0, r, pan);
      gainNode.connect(panner);
      tailNode = panner;
      activeNodes.push(panner);
    }
    tailNode.connect(group[bus] || group.dry);

    scheduleCurve(gainNode.gain, t0, r, gainCurve);
    scheduleCurve(filter.frequency, t0, r, freqCurve, true);
    if (rateCurve) scheduleCurve(src.playbackRate, t0, r, rateCurve);

    const off = (rng() * (buf.duration || 2) * 0.8) % Math.max(0.05, buf.duration || 2);
    src.start(t0, off);
    const stopTime = t0 + r * gainCurve[gainCurve.length - 1][0] + 0.1 + tail;
    stopSafe(src, stopTime);
    activeSources.push(src);
    activeNodes.push(src, filter, gainNode);
  };

  const tonalSweep = (
    padName,
    hz,
    gainCurve,
    { lp = null, pan = 0, gl = null, bus = "wet" } = {}
  ) => {
    const buf = helpers?.getPadBuffer?.(padName);
    const refHz = PAD_LIBRARY[padName]?.f || harm(6);
    if (!buf) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = hz / refHz;

    let head = src;
    if (lp) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 0.5;
      scheduleCurve(filter.frequency, t0, r, lp, true);
      head.connect(filter);
      head = filter;
      activeNodes.push(filter);
    }

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0;
    head.connect(gainNode);
    head = gainNode;

    if (pan && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      head.connect(panner);
      head = panner;
      activeNodes.push(panner);
    }
    head.connect(group[bus] || group.wet);

    scheduleCurve(gainNode.gain, t0, r, gainCurve);
    if (gl) {
      scheduleCurve(
        src.playbackRate,
        t0,
        r,
        gl.map(([tNorm, mult]) => [tNorm, (hz * mult) / refHz]),
        true
      );
    }

    const off = (rng() * (buf.duration || 2)) % Math.max(0.05, buf.duration || 2);
    src.start(t0, off);
    const stopTime = t0 + r * gainCurve[gainCurve.length - 1][0] + 0.2;
    stopSafe(src, stopTime);
    activeSources.push(src);
    activeNodes.push(src, gainNode);
  };

  const hitAt = (sfxName, normTime, opts = {}) => {
    const variant = opts.v ?? Math.floor(rng() * 3);
    const entry = helpers?.getSfxBuffer?.(sfxName, variant);
    if (!entry?.buf) return;

    const src = ctx.createBufferSource();
    src.buffer = entry.buf;
    src.playbackRate.value = clamp(opts.rate ?? 1, 0.2, 4);

    const gNode = ctx.createGain();
    gNode.gain.value = clamp(opts.g ?? 1, 0, 1.8);
    src.connect(gNode);

    let tail = gNode;
    if (opts.pan && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(opts.pan, -1, 1);
      gNode.connect(panner);
      tail = panner;
      activeNodes.push(panner);
    }

    const busKey = opts.bus || "mid";
    tail.connect(group[busKey] || group.mid);
    if (buses?.roomSend && entry.room) {
      const rs = ctx.createGain();
      rs.gain.value = entry.room;
      tail.connect(rs);
      rs.connect(buses.roomSend);
      activeNodes.push(rs);
    }

    const at = Math.max(t0, startAt(normTime));
    src.start(at);
    activeSources.push(src);
    activeNodes.push(src, gNode);
  };

  if (reverse && name !== "fade") {
    noiseSweep("pink", "bandpass", [[0, 0], [0.6, 0.3], [1, 0]], [[0, 1800], [1, 320]], {
      q: 0.7,
      pan: [[0, 0.3], [1, -0.3]],
    });
    tonalSweep("air", harm(12), [[0, 0], [0.6, 0.14], [1, 0]], {
      gl: [[0, 1.5], [1, 1]],
    });
  } else {
    const duckCue = TRANSITION_DUCK_CUES[name];
    if (duckCue && helpers?.scheduleDuck) {
      helpers.scheduleDuck(Math.max(t0, startAt(duckCue.normTime)), duckCue.profile);
    }

    switch (name) {
      case "portal-in":
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.08, 0.05], [0.34, 0.5], [0.7, 0.16], [1, 0]],
          [[0, 180], [0.3, 900], [0.55, 1500], [1, 420]],
          { q: 0.9, pan: [[0, 0], [0.4, -0.25], [1, 0.2]] }
        );
        noiseSweep(
          "brown",
          "lowpass",
          [[0, 0], [0.25, 0.45], [0.6, 0.2], [1, 0]],
          [[0, 80], [0.3, 300], [1, 90]],
          { q: 0.6 }
        );
        tonalSweep("warm", harm(4), [[0, 0], [0.3, 0.2], [0.8, 0.22], [1.5, 0]], {
          lp: [[0, 200], [0.6, 2600], [1.5, 900]],
          pan: -0.3,
        });
        tonalSweep("strings", harm(6), [[0, 0], [0.45, 0.13], [0.9, 0.14], [1.6, 0]], {
          lp: [[0, 200], [0.7, 3600], [1.6, 900]],
          pan: 0.4,
        });
        tonalSweep("strings", harm(9), [[0, 0], [0.6, 0.06], [1, 0.07], [1.6, 0]], {
          lp: [[0, 300], [0.8, 4200], [1.6, 900]],
          pan: -0.5,
        });
        hitAt("sub", 0.12, { g: 0.5 });
        hitAt("shimmer", 0.5, { g: 0.28, bus: "wet" });
        break;

      case "portal-out":
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.2, 0.1], [0.72, 0.48], [0.94, 0.12], [1, 0]],
          [[0, 300], [0.5, 800], [0.9, 2900], [1, 3200]],
          { q: 1.1, pan: [[0, 0.5], [0.8, 0], [1, 0]] }
        );
        tonalSweep("strings", harm(6), [[0, 0], [0.6, 0.16], [0.93, 0.14], [1.02, 0]], {
          gl: [[0, 0.75], [1, 1.5]],
          lp: [[0, 600], [0.9, 3600]],
          pan: 0.3,
        });
        tonalSweep("strings", harm(4), [[0, 0], [0.6, 0.16], [0.93, 0.12], [1.02, 0]], {
          gl: [[0, 0.75], [1, 1.5]],
          lp: [[0, 500], [0.9, 3000]],
          pan: -0.3,
        });
        tonalSweep("low", harm(2), [[0, 0], [0.5, 0.3], [0.95, 0]], {
          gl: [[0, 1], [1, 1.2]],
        });
        hitAt("pop", 0.955, { g: 0.9, rate: 0.8 });
        hitAt("bell", 0.96, { g: 0.16, rate: 0.75, bus: "wet" });
        break;

      case "fold": {
        const m = (b) => b / 3.4;
        const crease = (b, g, rate, pan, v) =>
          hitAt("_crease", Math.max(0, m(b) - 0.188 / rate / r), { g, rate, pan, bus: "dry", v });
        crease(0.8, 1, 0.92, -0.1, 0);
        crease(1.17, 0.8, 1.06, 0.4, 1);
        crease(1.27, 0.75, 1.12, -0.4, 2);
        crease(1.42, 0.55, 1.22, 0.15, 0);
        crease(1.64, 0.8, 1, 0, 1);
        crease(2.02, 0.9, 0.96, -0.25, 0);
        crease(2.27, 0.95, 1.1, 0.25, 1);
        crease(2.56, 1.05, 1.24, 0, 2);
        noiseSweep(
          "pink",
          "bandpass",
          [
            [0, 0],
            [m(0.45), 0.17],
            [m(0.82), 0.03],
            [m(1.7), 0.04],
            [m(2.6), 0.03],
            [m(2.76), 0.05],
            [m(3.05), 0.2],
            [m(3.2), 0.02],
            [m(3.25), 0],
          ],
          [
            [0, 600],
            [m(0.45), 1500],
            [m(0.8), 800],
            [m(2.7), 1300],
            [m(3.2), 360],
          ],
          { q: 0.9, pan: [[0, -0.3], [m(0.8), 0.2], [1, 0]] }
        );
        for (let b = 0; b < 11; b++) {
          hitAt("paper", m(0.2 + 0.23 * b + 0.08 * rng()), {
            g: 0.14 + 0.12 * rng(),
            rate: 1.05 + 0.4 * rng(),
            pan: rng() - 0.5,
            bus: "dry",
          });
        }
        hitAt("paper", m(2.62), { g: 0.6, rate: 0.85, pan: 0.1, bus: "dry" });
        hitAt("_plop", m(3.19), { g: 1, v: 0 });
        hitAt("wave", m(3.1), { g: 0.55, rate: 1.1 });
        hitAt("drip", m(3.42), { g: 0.5, pan: 0.3, bus: "wet" });
        hitAt("drip", m(3.66), { g: 0.35, pan: -0.35, bus: "wet" });
        break;
      }

      case "wash":
        noiseSweep(
          "brown",
          "lowpass",
          [[0, 0], [0.3, 0.7], [0.5, 1.35], [0.7, 0.7], [1, 0.1], [1.25, 0]],
          [[0, 120], [0.48, 900], [0.8, 260], [1.25, 120]],
          { q: 0.5 }
        );
        noiseSweep(
          "pink",
          "lowpass",
          [[0, 0], [0.25, 0.12], [0.48, 0.62], [0.72, 0.22], [1.2, 0]],
          [[0, 300], [0.46, 3600], [0.75, 1400], [1.2, 400]],
          { q: 0.5, pan: [[0, -0.5], [0.5, 0], [1, 0.5]] }
        );
        noiseSweep(
          "hiss",
          "bandpass",
          [[0, 0], [0.4, 0.03], [0.55, 0.13], [0.8, 0.08], [1.35, 0]],
          [[0, 2400], [0.55, 4200], [1.35, 2200]],
          { q: 0.6, pan: [[0, -0.2], [1.2, 0.5]] }
        );
        for (let m = 0; m < 6; m++) {
          hitAt("drip", 0.7 + 0.09 * m, {
            g: 0.2 + 0.2 * rng(),
            rate: 0.8 + 0.6 * rng(),
            pan: rng() * 1.6 - 0.8,
            bus: "wet",
          });
        }
        hitAt("thud", 0.46, { g: 0.5 });
        tonalSweep("warm", harm(4), [[0, 0], [0.6, 0.12], [1.2, 0]], {
          lp: [[0, 300], [0.6, 1500], [1.2, 300]],
        });
        break;

      case "flaps": {
        const count = Math.min(100, Math.round(45 * r + 16));
        for (let i = 0; i < count; i++) {
          const b = (i + rng() * 0.9) / count;
          const tNorm = 0.08 + 0.82 * b;
          const env = Math.sin(Math.PI * b);
          hitAt("_flap", tNorm, {
            g: (0.45 + 0.95 * env) * (0.5 + 0.5 * rng()),
            rate: 0.8 + 0.45 * rng(),
            pan: clamp(lerp(-0.85, 0.85, b) + (rng() - 0.5) * 0.4, -1, 1),
            bus: rng() < 0.3 ? "mid" : "dry",
          });
        }
        noiseSweep("pink", "bandpass", [[0, 0], [0.4, 0.1], [0.8, 0.06], [1, 0]], [[0, 500], [0.5, 900], [1, 600]], {
          q: 0.7,
          pan: [[0, -0.6], [1, 0.6]],
        });
        hitAt("_flap", 0.95, { g: 1.5, rate: 0.72 });
        hitAt("thud", 0.95, { g: 0.3, rate: 1.3 });
        break;
      }

      case "slam":
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.285 * 0.55, 0.1], [0.285 * 0.97, 0.5], [0.285, 0]],
          [[0, 250], [0.285, 2100]],
          { q: 0.8 }
        );
        tonalSweep("strings", harm(3) * 1.06, [[0, 0], [0.285 * 0.9, 0.2], [0.285, 0]], {
          lp: [[0, 300], [0.285, 2200]],
        });
        tonalSweep("strings", harm(3), [[0, 0], [0.285 * 0.9, 0.2], [0.285, 0]], {
          lp: [[0, 300], [0.285, 2200]],
        });
        hitAt("slam", 0.285, { g: 1.25, bus: "mid", v: 0 });
        hitAt("boom", 0.285, { g: 0.85, bus: "mid" });
        hitAt("slam", 0.285 + 0.02 / r, { g: 0.3, rate: 0.62, bus: "wet", v: 1 });
        noiseSweep(
          "brown",
          "lowpass",
          [[0, 0], [0.285, 0], [0.285 + 0.03, 0.65], [0.6, 0.3], [1.3, 0]],
          [[0, 700], [0.285, 900], [0.5, 240], [1.3, 90]],
          { q: 0.5 }
        );
        for (let g = 0; g < 12; g++) {
          hitAt(rng() < 0.6 ? "_page" : "paper", 0.285 + 0.07 + 0.05 * g + 0.03 * rng(), {
            g: (0.5 - 0.03 * g) * (0.5 + 0.5 * rng()),
            rate: 0.8 + 0.4 * rng(),
            pan: rng() * 1.6 - 0.8,
          });
        }
        extraTail = 6;
        break;

      case "daybreak":
        noiseSweep(
          "pink",
          "lowpass",
          [[0, 0], [0.5, 0.2], [1, 0.06], [1.6, 0]],
          [[0, 200], [0.55, 4200], [1.6, 600]],
          { q: 0.5 }
        );
        [
          ["low", 2, 0.42, 0],
          ["warm", 4, 0.34, -0.2],
          ["warm", 6, 0.26, 0.25],
          ["strings", 8, 0.2, -0.4],
          ["strings", 10, 0.16, 0.45],
          ["choir", 12, 0.12, -0.2],
          ["choir", 9, 0.1, 0.3],
          ["strings", 16, 0.07, 0],
          ["oo", 22, 0.05, 0.4],
        ].forEach(([padName, h, amp, pan], idx) =>
          tonalSweep(
            padName,
            harm(h),
            [[0, 0], [0.18 + 0.04 * idx, amp * 0.25], [0.58 + 0.012 * idx, amp], [1, amp * 0.6], [1.9, 0]],
            { pan, lp: [[0, 250], [0.6, 7500], [1.2, 2600], [1.9, 600]] }
          )
        );
        hitAt("shimmer", 0.46, { g: 1, bus: "wet" });
        hitAt("shimmer", 0.66, { g: 0.6, bus: "wet", rate: 1 });
        hitAt("boom", 0.5, { g: 0.45 });
        hitAt("sub", 0.3, { g: 0.6 });
        extraTail = r * 0.9 + 5;
        break;

      case "line":
        [
          ["organ", 4, 0.3, 0],
          ["strings", 6, 0.22, 0.3],
          ["strings", 9, 0.16, -0.4],
          ["choir", 12, 0.12, 0.2],
          ["organ", 8, 0.18, -0.2],
        ].forEach(([padName, h, amp, pan]) =>
          tonalSweep(padName, harm(h), [[0, 0], [0.05, amp], [0.35, amp * 0.6], [0.8, 0]], {
            pan,
            lp: [[0, 5200], [0.35, 900], [0.8, 120]],
            gl: [[0, 1], [0.3, 1], [0.8, 0.92]],
          })
        );
        noiseSweep("pink", "lowpass", [[0, 0], [0.06, 0.3], [0.4, 0.12], [0.8, 0]], [[0, 5000], [0.8, 130]], {
          q: 0.5,
        });
        tonalSweep("sine", harm(12), [[0, 0], [0.25, 0.02], [0.7, 0.2], [1, 0.17], [1.5, 0]], { bus: "mid" });
        tonalSweep("sine", harm(6), [[0, 0], [0.5, 0.02], [1, 0.07], [1.6, 0]], { bus: "mid" });
        hitAt("sub", 0.05, { g: 0.3, rate: 0.9 });
        hitAt("tick", 0.82, { g: 0.7, rate: 1.3, bus: "wet" });
        break;

      case "tear": {
        const ripEnv = [[0, 0], [0.03, 0.5]];
        for (let b = 1; b < 12; b++) {
          ripEnv.push([0.03 + ((0.56 - 0.05) * b) / 12, (0.36 + (0.3 * b) / 12) * (0.6 + 0.4 * rng())]);
        }
        ripEnv.push([0.56, 0.78], [0.585, 0]);
        noiseSweep("rip", "bandpass", ripEnv, [[0, 1400], [0.28, 2000], [0.56, 2900]], {
          q: 0.45,
          rateCurve: [[0, 0.7], [0.56 * 0.4, 0.85], [0.56 * 0.7, 0.8], [0.56, 1.2]],
          pan: [[0, -0.15], [0.56, 0.15]],
        });
        noiseSweep(
          "rip",
          "lowpass",
          ripEnv.map(([tNorm, v]) => [tNorm, v * 0.5]),
          [[0, 700], [0.56, 1100]],
          { q: 0.5, rateCurve: [[0, 0.4], [0.56, 0.6]] }
        );
        for (let b = 0; b < 6; b++) {
          hitAt("paper", 0.06 + 0.08 * b + 0.03 * rng(), {
            g: 0.3 + 0.2 * rng(),
            rate: 0.85 + 0.3 * rng(),
            pan: rng() - 0.5,
            bus: "dry",
          });
        }
        hitAt("snap", 0.56, { g: 0.9, rate: 0.85 });
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.36, 0.02], [0.68, 0.3], [0.85, 0.12], [1, 0]],
          [[0, 500], [0.36, 500], [0.7, 1500], [1, 420]],
          { q: 0.8, pan: [[0, 0], [0.5, -0.4], [1, 0.4]] }
        );
        for (let b = 0; b < 9; b++) {
          hitAt(rng() < 0.5 ? "paper" : "_page", 0.56 + 0.04 + 0.04 * b + 0.02 * rng(), {
            g: (0.75 - 0.06 * b) * (0.6 + 0.4 * rng()),
            rate: 0.72 + 0.3 * rng(),
            pan: b % 2 ? 0.6 : -0.6,
            bus: "mid",
          });
        }
        break;
      }

      case "morph-rect":
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.22, 0.14], [0.55, 0.24], [0.85, 0.1], [1, 0]],
          [[0, 280], [0.48, 1400], [1, 520]],
          { q: 0.9, pan: [[0, -0.25], [0.6, 0.2], [1, 0]] }
        );
        tonalSweep("warm", harm(6), [[0, 0], [0.35, 0.12], [0.85, 0.14], [1.15, 0]], {
          lp: [[0, 350], [0.6, 1800], [1.15, 650]],
          pan: -0.2,
        });
        tonalSweep("glass", harm(9), [[0, 0], [0.5, 0.06], [0.9, 0.08], [1.2, 0]], {
          lp: [[0, 600], [0.7, 2600], [1.2, 1200]],
          pan: 0.25,
        });
        hitAt("select", 0.84, { g: 0.42, bus: "wet" });
        break;

      case "zoom-through":
        noiseSweep(
          "brown",
          "lowpass",
          [[0, 0], [0.2, 0.25], [0.58, 0.52], [0.85, 0.2], [1, 0]],
          [[0, 90], [0.55, 420], [1, 110]],
          { q: 0.6 }
        );
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.3, 0.12], [0.65, 0.36], [0.95, 0.08], [1, 0]],
          [[0, 220], [0.62, 2200], [1, 480]],
          { q: 0.85, pan: [[0, 0], [0.5, -0.2], [1, 0.15]] }
        );
        tonalSweep("low", harm(2), [[0, 0], [0.35, 0.22], [0.88, 0.16], [1.05, 0]], {
          gl: [[0, 0.85], [0.9, 1.25]],
        });
        tonalSweep("warm", harm(6), [[0, 0], [0.4, 0.14], [0.9, 0.12], [1.15, 0]], {
          gl: [[0, 0.85], [0.9, 1.25]],
          lp: [[0, 320], [0.7, 2600]],
        });
        hitAt("sub", 0.14, { g: 0.45 });
        hitAt("whoosh", 0.58, { g: 0.45, bus: "mid" });
        hitAt("chime", 0.82, { g: 0.35, bus: "wet" });
        break;

      case "iris":
        noiseSweep(
          "pink",
          "bandpass",
          [[0, 0], [0.18, 0.12], [0.52, 0.28], [0.86, 0.12], [1, 0]],
          [[0, 400], [0.5, 2400], [1, 360]],
          { q: 1.5, pan: [[0, 0.2], [0.5, -0.2], [1, 0]] }
        );
        tonalSweep("air", harm(12), [[0, 0], [0.3, 0.12], [0.85, 0.1], [1.15, 0]], {
          lp: [[0, 500], [0.5, 3200], [1.15, 900]],
          pan: -0.2,
        });
        tonalSweep("glass", harm(12), [[0, 0], [0.45, 0.07], [0.92, 0.08], [1.2, 0]], {
          pan: 0.2,
        });
        hitAt("pop", 0.12, { g: 0.45, rate: 0.9 });
        hitAt("tick", 0.86, { g: 0.45, bus: "wet" });
        break;

      case "fade":
      default:
        noiseSweep("pink", "bandpass", [[0, 0], [0.45, 0.14], [1, 0]], [[0, 350], [0.5, 900], [1, 400]], {
          q: 0.7,
        });
        break;
    }
  }

  return {
    end: t0 + r + extraTail,
    t1: t0 + r,
    fade(fadeSec = 0.5, at = ctx.currentTime ?? 0) {
      group.fade(fadeSec, at);
    },
    free() {
      for (const s of activeSources) stopSafe(s, ctx.currentTime ?? 0);
      for (const n of activeNodes) {
        try {
          if (typeof n.disconnect === "function") n.disconnect();
        } catch {}
      }
      group.free();
    },
  };
}
