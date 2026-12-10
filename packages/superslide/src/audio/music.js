/**
 * Procedural music engine for SuperSlide — pure code, no samples.
 *
 * A score is plain JS:
 *   { bpm, map?: { sceneId: cueName }, cues: { name(m, bar, t, beatSec) { ...schedule one bar... } } }
 * Each cue schedules one bar at a time through the voice helpers in `m`
 * (kick, hat, clap, pluck, pad, bass, bell, drone, riser, impact, sub).
 *
 * The same code drives two contexts:
 *   - live playback (AudioContext, look-ahead scheduler that follows the current scene), and
 *   - offline rendering (OfflineAudioContext) for MP4 export — bit-identical arrangement.
 */

import { makeReverbIR } from "./dsp.js";

const noiseCache = new WeakMap();
function noiseBuffer(ac) {
  let b = noiseCache.get(ac);
  if (b) return b;
  const len = Math.floor(ac.sampleRate * 2);
  b = ac.createBuffer(1, len, ac.sampleRate);
  const d = b.getChannelData(0);
  let s = 1234567;
  for (let i = 0; i < len; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    d[i] = ((s >>> 0) / 4294967296) * 2 - 1;
  }
  noiseCache.set(ac, b);
  return b;
}

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Voice helpers bound to a context and an output bus (dry) + reverb send. */
export function createVoices(ac, dry, wet) {
  const env = (g, t, a, peak, d, sustain = 0, rel = 0.05, end = null) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + Math.max(a, 0.002));
    if (end === null) {
      g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
    } else {
      g.gain.setTargetAtTime(Math.max(sustain, 0.0001), t + a, d / 3);
      g.gain.setTargetAtTime(0.0001, end, rel / 3);
    }
  };
  const route = (node, wetAmt = 0) => {
    node.connect(dry);
    if (wet && wetAmt > 0) {
      const s = ac.createGain();
      s.gain.value = wetAmt;
      node.connect(s);
      s.connect(wet);
    }
  };
  const osc = (type, f, t0, t1) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    o.start(t0);
    o.stop(t1 + 0.05);
    return o;
  };

  return {
    kick(t, g = 0.9) {
      const o = osc("sine", 140, t, t + 0.5);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
      const a = ac.createGain();
      env(a, t, 0.002, g, 0.42);
      o.connect(a);
      route(a, 0.03);
    },
    sub(t, m, dur, g = 0.4) {
      const o = osc("sine", mtof(m), t, t + dur + 0.3);
      const a = ac.createGain();
      env(a, t, 0.02, g, dur * 0.4, g * 0.7, 0.25, t + dur);
      o.connect(a);
      route(a, 0);
    },
    hat(t, g = 0.18, open = false) {
      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7200;
      const a = ac.createGain();
      env(a, t, 0.001, g, open ? 0.22 : 0.045);
      n.connect(hp);
      hp.connect(a);
      route(a, 0.08);
      n.start(t, (t * 0.618) % 1.4);
      n.stop(t + 0.3);
    },
    clap(t, g = 0.35) {
      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1700;
      bp.Q.value = 0.9;
      const a = ac.createGain();
      env(a, t, 0.002, g, 0.18);
      n.connect(bp);
      bp.connect(a);
      route(a, 0.35);
      n.start(t, 0.3);
      n.stop(t + 0.35);
    },
    pluck(t, m, dur = 0.4, g = 0.22, bright = 2600) {
      const f = mtof(m);
      const o1 = osc("triangle", f, t, t + dur + 0.4);
      const o2 = osc("sawtooth", f * 1.003, t, t + dur + 0.4);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(bright, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(300, bright * 0.18), t + dur);
      const mix = ac.createGain();
      mix.gain.value = 0.5;
      o2.connect(mix);
      const a = ac.createGain();
      env(a, t, 0.004, g, dur);
      o1.connect(lp);
      mix.connect(lp);
      lp.connect(a);
      route(a, 0.3);
    },
    pad(t, notes, dur, g = 0.08, cutoff = 1100) {
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(cutoff * 0.6, t);
      lp.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.5);
      lp.frequency.linearRampToValueAtTime(cutoff * 0.7, t + dur);
      const a = ac.createGain();
      env(a, t, Math.min(1.2, dur * 0.35), g, 0.5, g * 0.85, Math.min(1.6, dur * 0.4), t + dur);
      lp.connect(a);
      for (const m of notes) {
        for (const det of [-6, 6]) {
          const o = osc("sawtooth", mtof(m), t, t + dur + 1.8);
          o.detune.value = det;
          o.connect(lp);
        }
      }
      route(a, 0.55);
    },
    bass(t, m, dur, g = 0.28) {
      const f = mtof(m);
      const o = osc("triangle", f, t, t + dur + 0.2);
      const o2 = osc("sine", f / 2, t, t + dur + 0.2);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 520;
      const a = ac.createGain();
      env(a, t, 0.008, g, dur * 0.6, g * 0.55, 0.08, t + dur);
      o.connect(lp);
      o2.connect(lp);
      lp.connect(a);
      route(a, 0.05);
    },
    bell(t, m, g = 0.12, decay = 2.6) {
      const f = mtof(m);
      const carrier = osc("sine", f, t, t + decay);
      const mod = osc("sine", f * 3.5, t, t + decay);
      const mg = ac.createGain();
      mg.gain.setValueAtTime(f * 1.4, t);
      mg.gain.exponentialRampToValueAtTime(1, t + decay * 0.7);
      mod.connect(mg);
      mg.connect(carrier.frequency);
      const a = ac.createGain();
      env(a, t, 0.003, g, decay);
      carrier.connect(a);
      route(a, 0.6);
    },
    piano(t, m, dur = 1.6, g = 0.2) {
      const f = mtof(m);
      const o1 = osc("triangle", f, t, t + dur + 0.5);
      const o2 = osc("sine", f * 2, t, t + dur + 0.3);
      const o2g = ac.createGain();
      o2g.gain.setValueAtTime(0.28, t);
      o2g.gain.exponentialRampToValueAtTime(0.02, t + Math.min(dur * 0.4, 0.35));
      o2.connect(o2g);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(Math.min(4800, f * 7), t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(420, f * 1.8), t + Math.min(dur, 1.4));
      const a = ac.createGain();
      env(a, t, 0.005, g, dur * 0.75, g * 0.18, 0.35, t + dur);
      o1.connect(lp);
      o2g.connect(lp);
      lp.connect(a);
      route(a, 0.45);
    },
    drone(t, m, dur, g = 0.1, open = 600) {
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(180, t);
      lp.frequency.linearRampToValueAtTime(open, t + dur);
      const a = ac.createGain();
      env(a, t, Math.min(2, dur * 0.4), g, 1, g, 1.2, t + dur);
      lp.connect(a);
      for (const [mm, type] of [[m, "sawtooth"], [m + 7, "sawtooth"], [m - 12, "sine"]]) {
        const o = osc(type, mtof(mm), t, t + dur + 1.4);
        o.detune.value = (mm % 2 ? 4 : -4);
        o.connect(lp);
      }
      route(a, 0.45);
    },
    riser(t, dur, g = 0.12) {
      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      n.loop = true;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 3;
      bp.frequency.setValueAtTime(300, t);
      bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const a = ac.createGain();
      a.gain.setValueAtTime(0.0001, t);
      a.gain.exponentialRampToValueAtTime(g, t + dur);
      a.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
      n.connect(bp);
      bp.connect(a);
      route(a, 0.4);
      n.start(t);
      n.stop(t + dur + 0.1);
    },
    impact(t, g = 0.6) {
      const o = osc("sine", 70, t, t + 1.6);
      o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
      const a = ac.createGain();
      env(a, t, 0.003, g, 1.4);
      o.connect(a);
      route(a, 0.5);
      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1400;
      const b = ac.createGain();
      env(b, t, 0.001, g * 0.5, 0.35);
      n.connect(lp);
      lp.connect(b);
      route(b, 0.6);
      n.start(t);
      n.stop(t + 0.5);
    },
    snare(t, g = 0.42, tight = false) {
      const body = osc("triangle", 195, t, t + 0.16);
      body.frequency.exponentialRampToValueAtTime(110, t + 0.08);
      const bg = ac.createGain();
      env(bg, t, 0.002, g * 0.55, 0.12);
      body.connect(bg);
      route(bg, 0.12);

      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1400;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = tight ? 3400 : 2600;
      bp.Q.value = 0.7;
      const ng = ac.createGain();
      env(ng, t, 0.001, g * 0.85, tight ? 0.09 : 0.17);
      n.connect(hp);
      hp.connect(bp);
      bp.connect(ng);
      route(ng, tight ? 0.18 : 0.32);
      n.start(t, (t * 0.317) % 1.2);
      n.stop(t + 0.25);
    },
    tom(t, f0 = 160, f1 = 78, g = 0.38) {
      const o = osc("sine", f0, t, t + 0.28);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.18);
      const a = ac.createGain();
      env(a, t, 0.003, g, 0.22);
      o.connect(a);
      route(a, 0.18);
    },
    crash(t, g = 0.24, dur = 1.6) {
      const n = ac.createBufferSource();
      n.buffer = noiseBuffer(ac);
      const hp = ac.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 4600;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 7800;
      bp.Q.value = 0.45;
      const a = ac.createGain();
      env(a, t, 0.004, g, dur);
      n.connect(hp);
      hp.connect(bp);
      bp.connect(a);
      route(a, 0.52);
      n.start(t, 0.15);
      n.stop(t + dur + 0.1);
    },
    marimba(t, m, g = 0.2, dur = 0.28, pan = 0) {
      const f = mtof(m);
      const o1 = osc("sine", f, t, t + dur + 0.08);
      const o2 = osc("sine", f * 4, t, t + 0.04);
      const o2g = ac.createGain();
      env(o2g, t, 0.001, 0.25, 0.032);
      o2.connect(o2g);
      const a = ac.createGain();
      env(a, t, 0.002, g, dur);
      o1.connect(a);
      o2g.connect(a);
      if (pan && typeof ac.createStereoPanner === "function") {
        const p = ac.createStereoPanner();
        p.pan.value = pan;
        a.connect(p);
        route(p, 0.28);
      } else {
        route(a, 0.28);
      }
    },
    arp(t, m, dur = 0.16, g = 0.16, bright = 3600, pan = 0) {
      const f = mtof(m);
      const o = osc("sawtooth", f, t, t + dur + 0.06);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 3.2;
      lp.frequency.setValueAtTime(bright, t);
      lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 1.6), t + dur);
      const a = ac.createGain();
      env(a, t, 0.002, g, dur);
      o.connect(lp);
      lp.connect(a);
      if (pan && typeof ac.createStereoPanner === "function") {
        const p = ac.createStereoPanner();
        p.pan.value = pan;
        a.connect(p);
        route(p, 0.22);
      } else {
        route(a, 0.22);
      }
    },
    lead(t, m, dur = 0.55, g = 0.16, cutoff = 3200) {
      const f = mtof(m);
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 1.6;
      lp.frequency.setValueAtTime(cutoff * 0.55, t);
      lp.frequency.linearRampToValueAtTime(cutoff, t + Math.min(0.08, dur * 0.25));
      lp.frequency.exponentialRampToValueAtTime(Math.max(600, cutoff * 0.45), t + dur);
      const a = ac.createGain();
      env(a, t, 0.012, g, dur * 0.5, g * 0.72, 0.14, t + dur);
      lp.connect(a);
      for (const det of [-8, 0, 8]) {
        const o = osc("sawtooth", f, t, t + dur + 0.2);
        o.detune.value = det;
        o.connect(lp);
      }
      route(a, 0.42);
    },
    brass(t, notes, dur = 0.45, g = 0.14, bright = 2400) {
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 1.2;
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.exponentialRampToValueAtTime(bright, t + Math.min(0.07, dur * 0.3));
      lp.frequency.exponentialRampToValueAtTime(750, t + dur);
      const a = ac.createGain();
      env(a, t, 0.015, g, dur * 0.45, g * 0.78, 0.16, t + dur);
      lp.connect(a);
      for (const m of notes) {
        for (const det of [-5, 5]) {
          const o = osc("sawtooth", mtof(m), t, t + dur + 0.22);
          o.detune.value = det;
          o.connect(lp);
        }
      }
      route(a, 0.38);
    },
    fm(t, m, ratio = 2.0, modIdx = 2.2, dur = 0.65, g = 0.13) {
      const f = mtof(m);
      const c = osc("sine", f, t, t + dur + 0.1);
      const mod = osc("sine", f * ratio, t, t + dur + 0.1);
      const mg = ac.createGain();
      mg.gain.setValueAtTime(f * modIdx, t);
      mg.gain.exponentialRampToValueAtTime(2, t + dur);
      mod.connect(mg);
      mg.connect(c.frequency);
      const a = ac.createGain();
      env(a, t, 0.002, g, dur);
      c.connect(a);
      route(a, 0.46);
    },
  };
}

/** Music bus: dry -> glue compressor -> sidechain duck -> out, plus a long procedural hall. */
export function createMusicBus(ac, out, gain = 0.5) {
  const bus = ac.createGain();
  bus.gain.value = gain;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 3;
  comp.attack.value = 0.01;
  comp.release.value = 0.25;
  const duck = ac.createGain();
  duck.gain.value = 1;
  bus.connect(comp);
  comp.connect(duck);
  duck.connect(out);
  const conv = ac.createConvolver();
  const ir = makeReverbIR(2.8, { sr: ac.sampleRate, damp: 2.2, seed: 11 });
  const buf = ac.createBuffer(ir.ch.length, ir.ch[0].length, ir.sr);
  ir.ch.forEach((c, i) => buf.copyToChannel(c, i));
  conv.buffer = buf;
  const wet = ac.createGain();
  wet.gain.value = 0.62 * gain;
  wet.connect(conv);
  conv.connect(comp);
  return { bus, wet, duck };
}

export function resolveCue(score, sceneId) {
  if (!score || !score.cues) return null;
  if (score.map && Object.prototype.hasOwnProperty.call(score.map, sceneId)) {
    const mapped = score.map[sceneId];
    return mapped === null || mapped === false || mapped === "silence" || mapped === ""
      ? null
      : mapped;
  }
  if (score.cues[sceneId]) return sceneId;
  return score.defaultCue || null;
}

function applyFadeEnvelope(param, t0, fadeIn, t1, fadeOut) {
  if (fadeIn <= 0) {
    param.setValueAtTime(1, t0);
  } else {
    const fi = Math.max(0.015, fadeIn);
    param.setValueAtTime(0.0001, t0);
    param.linearRampToValueAtTime(1, t0 + fi);
  }
  if (isFinite(t1)) {
    const startOut = Math.max(t0 + Math.max(0, fadeIn), t1);
    param.setValueAtTime(1, startOut);
    if (fadeOut > 0) {
      param.linearRampToValueAtTime(0.0001, startOut + Math.max(0.05, fadeOut));
    }
  }
}

/** Schedule bars of `cue` between t0 and t1 into matched dry + wet segment gains. */
export function scheduleSegment(
  ac,
  musicBus,
  score,
  cueName,
  t0,
  t1 = Infinity,
  { fadeIn = 0.55, fadeOut = 1.4, fromBar = 0 } = {},
) {
  const cue = score.cues[cueName];
  if (!cue) return null;
  const seg = ac.createGain();
  const segWet = ac.createGain();
  applyFadeEnvelope(seg.gain, t0, fadeIn, t1, fadeOut);
  applyFadeEnvelope(segWet.gain, t0, fadeIn, t1, fadeOut);
  seg.connect(musicBus.bus);
  segWet.connect(musicBus.wet);
  const voices = createVoices(ac, seg, segWet);
  const beat = 60 / score.bpm;
  const barDur = beat * 4;
  return { cueName, seg, segWet, voices, cue, t0, bar: fromBar, beat, barDur, firstFade: true };
}

export function scheduleBarsUntil(state, until, getSceneMeta = null) {
  while (state.t0 + state.bar * state.barDur < until) {
    const t = state.t0 + state.bar * state.barDur;
    const meta = getSceneMeta ? getSceneMeta(state.bar, t) : undefined;
    state.cue(state.voices, state.bar, t, state.beat, meta);
    state.bar++;
  }
}

/**
 * Live look-ahead music player driven on each frame while deck runs.
 * Automatically tracks scene changes and crossfades cues cleanly.
 */
export function createMusicPlayer(getCtx, getBus, score) {
  let active = null;
  let startedOnce = false;
  let liveSceneId = null;
  let liveSceneBarStart = 0;

  const fadeOutActive = (ac, dur = 1.1) => {
    if (!active) return;
    const now = ac.currentTime;
    for (const g of [active.seg.gain, active.segWet.gain]) {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0.0001, now + dur);
    }
    const old = active;
    active = null;
    setTimeout(() => {
      try {
        old.seg.disconnect();
        old.segWet.disconnect();
      } catch {
        // Ignore already-closed context
      }
    }, Math.ceil((dur + 0.3) * 1000));
  };

  return {
    update(sceneId, muted) {
      if (!score) return;
      const ac = getCtx();
      const bus = getBus();
      if (!ac || !bus || ac.state !== "running" || muted) return;

      if (score.continuous) {
        const cueName = score.continuousCue || "master";
        if (!active) {
          const now = ac.currentTime;
          liveSceneId = sceneId;
          liveSceneBarStart = 0;
          active = scheduleSegment(ac, bus, score, cueName, now + 0.02, Infinity, {
            fadeIn: 0.04,
          });
        } else if (sceneId !== liveSceneId) {
          liveSceneId = sceneId;
          liveSceneBarStart = active.bar;
        }
        if (active) {
          scheduleBarsUntil(active, ac.currentTime + 0.32, (bar) => ({
            sceneId: liveSceneId,
            localBar: Math.max(0, bar - liveSceneBarStart),
          }));
        }
        return;
      }

      const cueName = resolveCue(score, sceneId);
      if (!cueName) {
        if (active) fadeOutActive(ac, 0.9);
        return;
      }

      if (!active || active.cueName !== cueName) {
        const now = ac.currentTime;
        const first = !startedOnce;
        startedOnce = true;
        if (active) fadeOutActive(ac, 1.0);
        active = scheduleSegment(ac, bus, score, cueName, now + 0.03, Infinity, {
          fadeIn: first ? 0.08 : 0.45,
        });
      }

      if (active) {
        scheduleBarsUntil(active, ac.currentTime + 0.45);
      }
    },
    stop() {
      const ac = getCtx();
      if (ac && active) fadeOutActive(ac, 0.4);
      active = null;
    },
  };
}

/** Offline render of the whole soundtrack for a recorded scene timeline. */
export function renderScoreInto(ac, musicBus, score, timeline, duration) {
  if (score.continuous && timeline.length) {
    const cueName = score.continuousCue || "master";
    const isLoop = Boolean(score.loop);
    const st = scheduleSegment(
      ac,
      musicBus,
      score,
      cueName,
      0,
      isLoop ? Infinity : Math.max(0.5, duration - 0.15),
      isLoop ? { fadeIn: 0, fadeOut: 0 } : { fadeIn: 0.03, fadeOut: 1.2 }
    );
    if (st) {
      // Track exact scene transitions along the unbroken bar clock (lookahead 0.08s aligns bar-edge cuts cleanly)
      let tIdx = 0;
      let sceneStartBar = 0;
      let curScene = timeline[0].scene;
      scheduleBarsUntil(st, isLoop ? duration - 1e-4 : duration + 0.1, (bar, t) => {
        const probeT = t + 0.08;
        while (tIdx + 1 < timeline.length && timeline[tIdx + 1].t <= probeT) {
          tIdx++;
          curScene = timeline[tIdx].scene;
          sceneStartBar = bar;
        }
        return {
          sceneId: curScene,
          localBar: bar - sceneStartBar,
          duration,
        };
      });
    }
    return;
  }

  let i = 0;
  while (i < timeline.length) {
    const tStart = timeline[i].t;
    const cueName = resolveCue(score, timeline[i].scene);
    let j = i + 1;
    while (j < timeline.length && resolveCue(score, timeline[j].scene) === cueName) j++;
    const tEnd = j < timeline.length ? timeline[j].t : duration;
    if (cueName) {
      const isFirst = i === 0;
      const isLast = j >= timeline.length;
      const fadeOut = isLast ? Math.max(0.8, Math.min(2.0, duration - tEnd + 1.4)) : 1.3;
      const st = scheduleSegment(ac, musicBus, score, cueName, tStart, tEnd, {
        fadeIn: isFirst ? 0.04 : 0.55,
        fadeOut,
      });
      if (st) scheduleBarsUntil(st, Math.min(duration + 0.5, tEnd + 0.4));
    }
    i = j;
  }
}
