/**
 * Continuous scene audio parameter modulation (`audio.param(name, value)`).
 * Provides 5 built-in ambient/tension procedural layers (`wind`, `water`, `hum`,
 * `tension`, `speed`) that run smoothly in live playback and offline WAV export.
 */

import { clamp } from "../math.js";
import { PAD_LIBRARY, harm } from "./pads.js";
import { stopSafe } from "./foley.js";

const TAU = Math.PI * 2;

export const BUILTIN_PARAM_LAYERS = {
  wind: {
    voices: [
      { id: "a", pad: "pink", f: 1, lp: 600, hp: 160, pan: -0.3, drift: 0.4 },
      { id: "b", pad: "pink", f: 1.3, lp: 1200, hp: 420, pan: 0.35, drift: 0.6 },
      { id: "c", pad: "brown", f: 1, lp: 260, drift: 0.5 },
    ],
    eval(v, t) {
      const w = 0.75 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1);
      return {
        a: { gain: 0.34 * v * w, lp: 260 + 900 * v * w },
        b: { gain: 0.2 * v * v * w, lp: 700 + 2200 * v * w },
        c: { gain: 0.3 * v },
      };
    },
  },
  water: {
    voices: [
      { id: "a", pad: "brown", f: 1, lp: 480, drift: 0.4 },
      { id: "b", pad: "pink", f: 1, lp: 900, hp: 150, pan: 0.25, drift: 0.6 },
      { id: "c", pad: "hiss", f: 1, lp: 5200, pan: -0.3, drift: 0.8 },
    ],
    eval(v, t) {
      const w = 0.7 + 0.3 * Math.sin(t * 0.8);
      return {
        a: { gain: 0.52 * v * w, lp: 260 + 460 * v * w },
        b: { gain: 0.3 * v * w },
        c: { gain: 0.07 * v * v * w },
      };
    },
  },
  hum: {
    voices: [
      { id: "a", pad: "hum", f: harm(3), lp: 900, drift: 0.06 },
      { id: "b", pad: "low", f: harm(2), lp: 200, drift: 0.1 },
    ],
    eval(v) {
      return {
        a: { gain: 0.09 * v },
        b: { gain: 0.22 * v },
      };
    },
  },
  tension: {
    voices: [
      { id: "a", pad: "solo", f: harm(12), lp: 1800, pan: -0.35, drift: 0.3 },
      { id: "b", pad: "solo", f: harm(12) * 1.06, lp: 1800, pan: 0.35, drift: 0.4 },
      { id: "c", pad: "low", f: harm(1) * 1.5, lp: 180, drift: 0.4 },
    ],
    eval(v) {
      const bend = Math.pow(2, (v * 2.2) / 12);
      const cut = 900 + 2600 * v;
      return {
        a: { gain: 0.07 * v * v, freq: harm(12) * bend, lp: cut },
        b: { gain: 0.055 * v * v * v, freq: harm(12) * 1.06 * bend * bend, lp: cut },
        c: { gain: 0.4 * v },
      };
    },
  },
  speed: {
    voices: [
      { id: "a", pad: "pink", f: 1, lp: 900, hp: 120, drift: 0.15 },
      { id: "b", pad: "pink", f: 1.5, lp: 3000, hp: 700, pan: 0.3, drift: 0.25 },
      { id: "c", pad: "brown", f: 1, lp: 160, drift: 0.2 },
    ],
    eval(v) {
      return {
        a: { gain: 0.22 * v, lp: 220 + 2200 * v },
        b: { gain: 0.13 * v * v, lp: 1500 + 4500 * v },
        c: { gain: 0.45 * v },
      };
    },
  },
};

function setTarget(param, val, now, tc = 0.15) {
  if (!param) return;
  if (typeof param.setTargetAtTime === "function") {
    param.setTargetAtTime(val, now, Math.max(0.01, tc));
  } else {
    param.value = val;
  }
}

function setValueAt(param, val, t) {
  if (!param) return;
  if (typeof param.setValueAtTime === "function") {
    param.setValueAtTime(val, t);
  } else {
    param.value = val;
  }
}

function rampTo(param, val, t) {
  if (!param) return;
  if (typeof param.linearRampToValueAtTime === "function") {
    param.linearRampToValueAtTime(val, t);
  } else {
    param.value = val;
  }
}

function spawnVoice(ac, dest, getPadBuffer, spec, startTime, seedOffset = 0) {
  const buf = getPadBuffer(spec.pad);
  if (!buf) return null;
  const refHz = PAD_LIBRARY[spec.pad]?.f || 1;

  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.playbackRate.value = spec.f / refHz;

  const nodes = [src];
  let head = src;
  let lpFilter = null;
  let hpFilter = null;

  if (spec.lp) {
    lpFilter = ac.createBiquadFilter();
    lpFilter.type = "lowpass";
    lpFilter.frequency.value = spec.lp;
    lpFilter.Q.value = spec.q ?? 0.6;
    head.connect(lpFilter);
    head = lpFilter;
    nodes.push(lpFilter);
  }
  if (spec.hp) {
    hpFilter = ac.createBiquadFilter();
    hpFilter.type = "highpass";
    hpFilter.frequency.value = spec.hp;
    hpFilter.Q.value = 0.5;
    head.connect(hpFilter);
    head = hpFilter;
    nodes.push(hpFilter);
  }

  const gainNode = ac.createGain();
  gainNode.gain.value = 0;
  head.connect(gainNode);
  head = gainNode;
  nodes.push(gainNode);

  const driftGain = ac.createGain();
  driftGain.gain.value = 1;
  head.connect(driftGain);
  head = driftGain;
  nodes.push(driftGain);

  if (spec.pan && typeof ac.createStereoPanner === "function") {
    const panner = ac.createStereoPanner();
    panner.pan.value = clamp(spec.pan, -1, 1);
    head.connect(panner);
    head = panner;
    nodes.push(panner);
  }
  head.connect(dest);

  const dur = buf.duration || 2;
  const off = ((seedOffset * 0.6180339) % 1) * dur;
  src.start(startTime, off);

  return {
    id: spec.id,
    refHz,
    drift: spec.drift ?? 0.2,
    ph: (seedOffset * 2.17) % TAU,
    sp: 0.14 + ((seedOffset * 0.37) % 0.2),
    src,
    gain: gainNode,
    driftGain,
    lp: lpFilter,
    hp: hpFilter,
    nodes,
    dead: false,
  };
}

function killVoice(voice, now, fadeSec = 0.35, disconnectNow = false) {
  if (!voice || voice.dead) return;
  voice.dead = true;
  try {
    if (typeof voice.gain.gain.cancelScheduledValues === "function") {
      voice.gain.gain.cancelScheduledValues(now);
    }
    setTarget(voice.gain.gain, 0, now, Math.max(0.02, fadeSec / 4));
  } catch {}
  stopSafe(voice.src, now + fadeSec);
  const cleanup = () => {
    for (const n of voice.nodes) {
      try {
        if (typeof n.disconnect === "function") n.disconnect();
      } catch {}
    }
  };
  if (disconnectNow) {
    cleanup();
  } else {
    voice.src.onended = cleanup;
  }
}

export function createParamController({
  getContext,
  getBus,
  getPadBuffer,
  layers = BUILTIN_PARAM_LAYERS,
} = {}) {
  const customLayers = { ...layers };
  const state = new Map();
  let clock = 0;

  return {
    register(name, layerDef) {
      if (name && layerDef) customLayers[name] = layerDef;
    },

    set(name, value, { hold = 0.6 } = {}) {
      const clamped = clamp(+value || 0, 0, 1);
      const entry = state.get(name) || {
        v: 0,
        to: 0,
        at: -1,
        hold: 0.6,
        lastEvalT: -1,
        live: null,
      };
      entry.to = clamped;
      entry.at = clock;
      entry.hold = Math.max(0.05, hold);
      state.set(name, entry);
      return entry.v;
    },

    get(name) {
      return state.get(name)?.v ?? 0;
    },

    resetTargets() {
      for (const entry of state.values()) {
        entry.to = 0;
      }
    },

    update(dt = 0.016) {
      const step = Math.max(0, dt || 0);
      clock += step;

      const ac = getContext?.();
      const bus = getBus?.();
      const canRun = Boolean(ac && bus && (!ac.state || ac.state === "running"));
      const acNow = ac?.currentTime ?? clock;

      for (const [name, entry] of state.entries()) {
        const layer = customLayers[name];
        const active = entry.to > 0.001 && clock - entry.at <= entry.hold;
        const target = active ? entry.to : 0;
        const tau = active ? 0.12 : 0.4;
        const alpha = step > 0 ? 1 - Math.exp(-step / tau) : 1;
        entry.v += (target - entry.v) * alpha;

        if (!layer) continue;

        if (entry.v > 0.004 && !entry.live && canRun) {
          const groupGain = ac.createGain();
          groupGain.gain.value = 0.74;
          groupGain.connect(bus);
          const voices = {};
          layer.voices.forEach((spec, idx) => {
            const v = spawnVoice(ac, groupGain, getPadBuffer, spec, acNow, idx + 1);
            if (v) voices[spec.id] = v;
          });
          entry.live = { groupGain, voices };
          entry.lastEvalT = -1;
        }

        if (entry.live) {
          if (entry.lastEvalT < 0 || clock - entry.lastEvalT >= 0.045) {
            entry.lastEvalT = clock;
            const mod = layer.eval(entry.v, acNow);
            for (const [vid, voice] of Object.entries(entry.live.voices)) {
              const p = mod[vid];
              if (p) {
                setTarget(voice.gain.gain, p.gain ?? 0, acNow, 0.18);
                if (p.lp !== undefined && voice.lp) {
                  setTarget(voice.lp.frequency, clamp(p.lp, 40, 18000), acNow, 0.2);
                }
                if (p.freq !== undefined) {
                  setTarget(voice.src.playbackRate, clamp(p.freq / voice.refHz, 0.15, 6), acNow, 0.18);
                }
              }
              if (voice.drift) {
                const lfo =
                  1 +
                  voice.drift *
                    (0.65 * Math.sin(acNow * voice.sp * TAU + voice.ph) +
                      0.35 * Math.sin(acNow * voice.sp * 2.71 * TAU + voice.ph * 2));
                setTarget(voice.driftGain.gain, Math.max(0.1, lfo), acNow, 0.25);
              }
            }
          }

          if (entry.v < 0.002 && !active) {
            const live = entry.live;
            entry.live = null;
            for (const voice of Object.values(live.voices)) {
              killVoice(voice, acNow, 0.35, false);
            }
            setTarget(live.groupGain.gain, 0, acNow, 0.08);
          }
        }
      }
    },

    stopAll() {
      const ac = getContext?.();
      const acNow = ac?.currentTime ?? clock;
      for (const entry of state.values()) {
        entry.to = 0;
        entry.v = 0;
        if (entry.live) {
          for (const voice of Object.values(entry.live.voices)) {
            killVoice(voice, acNow, 0.05, true);
          }
          try {
            if (typeof entry.live.groupGain.disconnect === "function") {
              entry.live.groupGain.disconnect();
            }
          } catch {}
          entry.live = null;
        }
      }
    },
  };
}

/**
 * Offline render of recorded `paramEvents` trajectories onto `ac`.
 */
export function renderParamEventsInto(
  ac,
  bus,
  getPadBuffer,
  paramEvents = [],
  duration = 1,
  layers = BUILTIN_PARAM_LAYERS
) {
  if (!ac || !bus || !paramEvents.length) return;

  const byName = new Map();
  for (const ev of paramEvents) {
    if (!ev || !ev.name || !layers[ev.name]) continue;
    const t = clamp(+ev.t || 0, 0, duration);
    const val = clamp(+ev.value || 0, 0, 1);
    let list = byName.get(ev.name);
    if (!list) {
      list = [];
      byName.set(ev.name, list);
    }
    list.push({ t, value: val });
  }

  for (const [name, events] of byName.entries()) {
    events.sort((a, b) => a.t - b.t);
    const maxVal = events.reduce((m, e) => Math.max(m, e.value), 0);
    if (maxVal <= 0.001) continue;

    const firstActive = events.find((e) => e.value > 0.001) || events[0];
    const startT = Math.max(0, firstActive.t);
    const lastT = events[events.length - 1].t;
    const tailEnd = Math.min(duration + 0.5, lastT + 1.0);
    if (tailEnd <= startT) continue;

    const layer = layers[name];
    const groupGain = ac.createGain();
    groupGain.gain.value = 0.74;
    groupGain.connect(bus);

    const voices = {};
    layer.voices.forEach((spec, idx) => {
      const v = spawnVoice(ac, groupGain, getPadBuffer, spec, startT, idx + 1);
      if (v) voices[spec.id] = v;
    });

    // Build sampled envelope points at ~20 Hz + recorded points for smooth LFO/filter trajectories
    const samples = [];
    let evIdx = 0;
    let curVal = firstActive.value;
    const step = 0.05;
    for (let t = startT; t <= lastT + 1e-6; t += step) {
      while (evIdx < events.length && events[evIdx].t <= t) {
        curVal = events[evIdx].value;
        evIdx++;
      }
      samples.push({ t, v: curVal });
    }
    if (samples[samples.length - 1].t < lastT) {
      samples.push({ t: lastT, v: events[events.length - 1].value });
    }

    for (const voice of Object.values(voices)) {
      setValueAt(voice.gain.gain, 0, startT);
      if (voice.lp) setValueAt(voice.lp.frequency, clamp(voice.lp.frequency.value, 40, 18000), startT);
      setValueAt(voice.src.playbackRate, voice.src.playbackRate.value, startT);
    }

    for (const s of samples) {
      const mod = layer.eval(s.v, s.t);
      for (const [vid, voice] of Object.entries(voices)) {
        const p = mod[vid];
        if (!p) continue;
        rampTo(voice.gain.gain, p.gain ?? 0, s.t);
        if (p.lp !== undefined && voice.lp) {
          rampTo(voice.lp.frequency, clamp(p.lp, 40, 18000), s.t);
        }
        if (p.freq !== undefined) {
          rampTo(voice.src.playbackRate, clamp(p.freq / voice.refHz, 0.15, 6), s.t);
        }
      }
    }

    for (const voice of Object.values(voices)) {
      rampTo(voice.gain.gain, 0, tailEnd);
      stopSafe(voice.src, tailEnd + 0.05);
    }
  }
}
