/**
 * Transition Foley Scheduler for neutral spatial transitions + custom user transitions.
 * Context-agnostic: runs identically on live AudioContext and offline OfflineAudioContext.
 */

import { clamp } from "../math.js";
import { xorshift } from "./dsp.js";
import { PAD_LIBRARY, harm } from "./pads.js";

export const TRANSITION_FOLEY_NAMES = [
  "fade",
  "portal-in",
  "portal-out",
  "morph-rect",
  "zoom-through",
  "iris",
];

export const TRANSITION_DUCK_CUES = {
  "portal-in": {
    normTime: 0.12,
    profile: { depth: 0.58, attack: 0.02, hold: 0.06, release: 0.3 },
  },
  "zoom-through": {
    normTime: 0.14,
    profile: { depth: 0.55, attack: 0.02, hold: 0.06, release: 0.3 },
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
  { name = "fade", dur = 2, reverse = false, t0 = (ctx.currentTime ?? 0) + 0.015, seed = 1, foley = null } = {}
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
  } else if (foley) {
    if (typeof foley === "function") {
      foley(
        { noiseSweep, tonalSweep, hitAt, harm, scheduleDuck: helpers?.scheduleDuck },
        { dur: r, reverse, t0, rng }
      );
    } else if (typeof foley === "object") {
      const {
        pad = "pink",
        filter = "bandpass",
        q = 0.9,
        freq = [300, 1400, 420],
        gain = 0.24,
        pan = null,
        tone = null,
        hits = [],
        duck = null,
      } = foley;

      if (pad) {
        const f0 = freq[0] ?? 300;
        const f1 = freq[1] ?? f0;
        const f2 = freq[2] ?? f0;
        noiseSweep(
          pad,
          filter,
          [[0, 0], [0.45, gain], [1, 0]],
          [[0, f0], [0.5, f1], [1, f2]],
          { q, pan }
        );
      }

      if (tone) {
        const tPad = tone.pad || "warm";
        const tHz = tone.freq || harm(tone.harm ?? 6);
        const tg = tone.gain ?? 0.14;
        tonalSweep(
          tPad,
          tHz,
          [[0, 0], [0.4, tg], [0.85, tg * 0.9], [1.15, 0]],
          { lp: tone.lp, gl: tone.gl, pan: tone.pan ?? 0 }
        );
      }

      for (const item of hits) {
        if (!item?.sfx) continue;
        hitAt(item.sfx, item.at ?? 0.5, {
          g: item.gain ?? 0.5,
          rate: item.rate ?? 1,
          pan: item.pan ?? 0,
          bus: item.bus || "mid",
        });
      }

      if (duck && helpers?.scheduleDuck) {
        helpers.scheduleDuck(
          Math.max(t0, startAt(duck.at ?? 0.25)),
          duck.profile || duck
        );
      }
    }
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
