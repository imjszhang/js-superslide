/**
 * Modular Web Audio runtime for SuperSlide.
 * - createNoopAudio(): zero-overhead silent implementation
 * - createSynthAudio({ pack, score }): procedural SFX + reverb mixer + 13-transition Foley + param modulation + music
 * - renderAudioMix(...): offline OfflineAudioContext render for MP4 export
 */

import { clamp, lerp } from "../math.js";
import { makeReverbIR, makeRoomIR } from "./dsp.js";
import { BASE_HZ, harm, PAD_LIBRARY, getPadData } from "./pads.js";
import { DEFAULT_SOUND_PACK } from "./pack.js";
import { createMusicBus, createMusicPlayer, renderScoreInto } from "./music.js";
import {
  TRANSITION_FOLEY_NAMES,
  TRANSITION_DUCK_CUES,
  scheduleTransitionFoley,
} from "./foley.js";
import {
  BUILTIN_PARAM_LAYERS,
  createParamController,
  renderParamEventsInto,
} from "./params.js";

export const DEFAULT_DUCK_PROFILES = {
  impact: { depth: 0.48, attack: 0.012, hold: 0.05, release: 0.28 },
  sub: { depth: 0.5, attack: 0.015, hold: 0.08, release: 0.34 },
  whoosh: { depth: 0.62, attack: 0.03, hold: 0.06, release: 0.26 },
  boom: { depth: 0.42, attack: 0.012, hold: 0.08, release: 0.36 },
  slam: { depth: 0.44, attack: 0.01, hold: 0.06, release: 0.34 },
};

export const UI_HIGHPASS_SFX = new Set([
  "click",
  "select",
  "type",
  "page",
  "chime",
  "tick",
  "delete",
  "pop",
  "snap",
  "paper",
  "_flap",
  "_page",
]);

function evalDuckEnvelope(state, t) {
  const env = state?.env;
  if (!env || t >= env.tEnd) return 1;
  if (t <= env.tStart) return env.valStart;
  if (t < env.tDip) {
    return lerp(env.valStart, env.depth, (t - env.tStart) / Math.max(1e-6, env.tDip - env.tStart));
  }
  if (t <= env.tHoldEnd) return env.depth;
  return lerp(env.depth, 1, (t - env.tHoldEnd) / Math.max(1e-6, env.tEnd - env.tHoldEnd));
}

/**
 * Schedule click-free sidechain ducking on a music bus GainNode's AudioParam.
 * Tracks the active envelope in `state` so overlapping ducks smoothly continue
 * from the current gain instead of jumping back to 1.0.
 */
export function scheduleDuck(gainParam, atTime, opts = {}, state = null) {
  if (!gainParam) return;
  const depth = clamp(opts.depth ?? 0.52, 0.1, 1);
  const attack = Math.max(0.005, opts.attack ?? 0.015);
  const hold = Math.max(0, opts.hold ?? 0.04);
  const release = Math.max(0.04, opts.release ?? 0.26);

  const tDip = atTime + attack;
  const tHoldEnd = tDip + hold;
  const tEnd = tHoldEnd + release;
  const valStart = state ? evalDuckEnvelope(state, atTime) : 1;

  if (typeof gainParam.cancelScheduledValues === "function") {
    gainParam.cancelScheduledValues(atTime);
  }
  gainParam.setValueAtTime(valStart, atTime);
  gainParam.linearRampToValueAtTime(depth, tDip);
  if (hold > 0) gainParam.setValueAtTime(depth, tHoldEnd);
  gainParam.linearRampToValueAtTime(1, tEnd);

  if (state) {
    state.duckEnd = tEnd;
    state.env = { tStart: atTime, valStart, tDip, depth, tHoldEnd, tEnd };
  }
}

function resolveDuckProfile(name, opts) {
  if (opts?.duck === false) return null;
  if (opts?.duck && typeof opts.duck === "object") return opts.duck;
  return DEFAULT_DUCK_PROFILES[name] || null;
}

function createUiHighpass(ac, dest, hz) {
  if (!hz || hz <= 0 || typeof ac.createBiquadFilter !== "function") return null;
  const hp = ac.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = hz;
  hp.Q.value = 0.707;
  hp.connect(dest);
  return hp;
}

export function createNoopAudio() {
  return {
    quiet: false,
    hasScore: false,
    score: null,
    pack: DEFAULT_SOUND_PACK,
    masterGain: 0.65,
    musicGain: 0.24,
    ducking: true,
    uiHighpassHz: 240,
    maxPeak: 0.86,
    _onHit: null,
    _onEmit: null,
    _onParam: null,
    unlock() {},
    mute() {},
    emit() {},
    hit() {},
    param() {},
    getParam: () => 0,
    update() {},
  };
}

export function createSynthAudio({
  pack = DEFAULT_SOUND_PACK,
  score = null,
  masterGain = 0.75,
  musicGain = 0.42,
  ducking = true,
  uiHighpassHz = 240,
  maxPeak = 0.86,
  paramLayers = BUILTIN_PARAM_LAYERS,
  onParam = null,
  context = null,
} = {}) {
  const mergedPack = { ...DEFAULT_SOUND_PACK, ...pack };
  let ctx = null;
  let master = null;
  let dryBus = null;
  let uiDryBus = null;
  let hallSend = null;
  let roomSend = null;
  let trBus = null;
  let bedBus = null;
  let musicBus = null;
  let muted = false;
  const cache = new Map();
  const padBufCache = new Map();
  const lastHit = new Map();
  const lastVariant = new Map();
  const activeTransitions = [];
  const duckState = { duckEnd: -1, env: null };
  let lastSceneId = "";
  let trCounter = 0;

  function ensureContext() {
    if (ctx) return ctx;
    if (context) {
      ctx = context;
    } else {
      if (typeof window === "undefined") return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx({ latencyHint: "interactive" });
    }

    master = ctx.createGain();
    master.gain.value = muted ? 0 : masterGain;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    master.connect(limiter);
    limiter.connect(ctx.destination);

    dryBus = ctx.createGain();
    dryBus.connect(master);

    trBus = ctx.createGain();
    trBus.gain.value = 0.78;
    trBus.connect(master);

    bedBus = ctx.createGain();
    bedBus.gain.value = 0.68;
    bedBus.connect(master);

    // Lightweight procedural convolution hall + room
    try {
      const conv = ctx.createConvolver();
      const ir = makeReverbIR(1.6, { sr: ctx.sampleRate });
      const buf = ctx.createBuffer(ir.ch.length, ir.ch[0].length, ir.sr);
      ir.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
      conv.buffer = buf;
      hallSend = ctx.createGain();
      hallSend.gain.value = 0.35;
      hallSend.connect(conv);
      conv.connect(master);
    } catch {
      hallSend = null;
    }

    try {
      const roomConv = ctx.createConvolver();
      const ir = makeRoomIR(0.55, { sr: ctx.sampleRate });
      const buf = ctx.createBuffer(ir.ch.length, ir.ch[0].length, ir.sr);
      ir.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
      roomConv.buffer = buf;
      roomSend = ctx.createGain();
      roomSend.gain.value = 0.28;
      roomSend.connect(roomConv);
      roomConv.connect(master);
    } catch {
      roomSend = null;
    }

    if (score) {
      musicBus = createMusicBus(ctx, master, musicGain);
      uiDryBus = createUiHighpass(ctx, dryBus, uiHighpassHz);
    }
    return ctx;
  }

  const musicPlayer = score ? createMusicPlayer(() => ctx, () => musicBus, score) : null;

  function getBuffer(name, variant = 0) {
    const key = `${name}:${variant}`;
    if (cache.has(key)) return cache.get(key);
    const fn = mergedPack[name];
    if (!fn || !ctx) return null;
    const data = fn(variant + 1);
    const buf = ctx.createBuffer(data.ch.length, data.ch[0].length, data.sr);
    data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
    const entry = {
      buf,
      hall: data.hall || 0,
      room: data.room || 0,
      gap: data.gap,
      jit: data.jit,
    };
    cache.set(key, entry);
    return entry;
  }

  function getPadBuffer(name) {
    if (padBufCache.has(name)) return padBufCache.get(name);
    if (!ctx) return null;
    const data = getPadData(name);
    if (!data) return null;
    const buf = ctx.createBuffer(data.ch.length, data.ch[0].length, data.sr);
    data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
    padBufCache.set(name, buf);
    return buf;
  }

  const paramCtrl = createParamController({
    getContext: () => ctx,
    getBus: () => bedBus,
    getPadBuffer,
    layers: paramLayers,
  });

  if (context) ensureContext();

  const api = {
    quiet: false,
    hasScore: !!score,
    score,
    pack: mergedPack,
    masterGain,
    musicGain,
    ducking,
    uiHighpassHz,
    maxPeak,
    _onHit: null,
    _onEmit: null,
    _onParam: null,

    unlock() {
      const c = ensureContext();
      if (c && c.state !== "running" && c.state !== "closed") {
        c.resume()
          .then(() => {
            if (musicPlayer && lastSceneId) musicPlayer.update(lastSceneId, muted);
          })
          .catch(() => {});
      }
    },

    mute(val) {
      muted = !!val;
      if (master && ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(muted ? 0 : masterGain, ctx.currentTime, 0.05);
      }
    },

    hit(name, opts = {}) {
      if (api.quiet || muted) return;
      if (api._onHit) api._onHit(name, opts);
      const c = ensureContext();
      if (!c || c.state !== "running") return;

      let variant = opts.v ?? Math.floor(Math.random() * 3);
      if (opts.v == null && lastVariant.get(name) === variant) {
        variant = (variant + 1) % 3;
      }
      const entry = getBuffer(name, variant);
      if (!entry) return;

      const now = c.currentTime;
      const prev = lastHit.get(name) ?? -1;
      const gap = opts.gap ?? entry.gap ?? 0.025;
      if (prev >= 0 && now - prev < gap) return;
      lastHit.set(name, now);
      lastVariant.set(name, variant);

      const src = c.createBufferSource();
      src.buffer = entry.buf;

      let rate = opts.pitch ?? 1;
      if (rate < 0) rate = Math.pow(2, rate / 12);
      const jit = opts.jit ?? entry.jit ?? 0.03;
      rate = clamp(rate, 0.25, 4) * (1 + (Math.random() * 2 - 1) * jit);
      src.playbackRate.value = rate;

      const gainNode = c.createGain();
      gainNode.gain.value = clamp(opts.gain ?? 1, 0, 1.5);

      const useUiHighpass = Boolean(uiDryBus && (opts.highpass ?? UI_HIGHPASS_SFX.has(name)));
      const targetDry = useUiHighpass ? uiDryBus : dryBus;

      src.connect(gainNode);
      let tail = gainNode;
      if (typeof c.createStereoPanner === "function" && opts.pan) {
        const panner = c.createStereoPanner();
        panner.pan.value = clamp(opts.pan, -1, 1);
        gainNode.connect(panner);
        tail = panner;
      }
      tail.connect(targetDry);

      if (hallSend && entry.hall) {
        const s = c.createGain();
        s.gain.value = entry.hall;
        tail.connect(s);
        s.connect(hallSend);
      }
      if (entry.room) {
        const sendTarget = roomSend || hallSend;
        if (sendTarget) {
          const s = c.createGain();
          s.gain.value = roomSend ? entry.room : entry.room * 0.5;
          tail.connect(s);
          s.connect(sendTarget);
        }
      }

      if (ducking && musicBus?.duck) {
        const duckProfile = resolveDuckProfile(name, opts);
        if (duckProfile) {
          scheduleDuck(musicBus.duck.gain, now, duckProfile, duckState);
        }
      }
      src.start(now);
    },

    emit(event, payload = {}) {
      if (api.quiet || muted) return;
      if (api._onEmit) api._onEmit(event, payload);

      if (event === "transition") {
        const c = ensureContext();
        if (!c || c.state !== "running") return;
        for (const tr of activeTransitions) tr.fade(0.5, c.currentTime);
        const handle = scheduleTransitionFoley(
          c,
          { trBus, hallSend, roomSend },
          {
            getPadBuffer,
            getSfxBuffer: getBuffer,
            scheduleDuck:
              ducking && musicBus?.duck
                ? (atTime, profile) => scheduleDuck(musicBus.duck.gain, atTime, profile, duckState)
                : null,
          },
          {
            name: payload.name || "fade",
            dur: payload.dur ?? 1.5,
            reverse: !!payload.reverse,
            t0: c.currentTime + 0.015,
            seed: ++trCounter * 37,
            foley: payload.foley || null,
          }
        );
        if (handle) activeTransitions.push(handle);
      } else if (event === "beat") {
        if (ctx && ctx.state === "running") {
          for (const tr of activeTransitions) {
            if (ctx.currentTime < tr.t1 - 0.35) tr.fade(0.8, ctx.currentTime);
          }
        }
        api.hit("click", { gain: 0.45 });
      } else if (event === "back") {
        const backKey = mergedPack._page ? "_page" : "page";
        api.hit(backKey, { gain: 0.45, pitch: 0.85 });
      }
    },

    param(name, value, opts = {}) {
      if (api.quiet || muted) return;
      if (api._onParam) api._onParam(name, value, opts);
      paramCtrl.set(name, value, opts);
      if (onParam) onParam(name, value, opts);
    },

    getParam(name) {
      return paramCtrl.get(name);
    },

    update(dt = 0.016, state = {}) {
      if (state.scene && lastSceneId && state.scene !== lastSceneId) {
        paramCtrl.resetTargets();
      }
      if (state.scene) lastSceneId = state.scene;
      paramCtrl.update(dt || 0.016);

      if (ctx && activeTransitions.length) {
        const now = ctx.currentTime;
        for (let i = activeTransitions.length - 1; i >= 0; i--) {
          if (now > activeTransitions[i].end) {
            activeTransitions[i].free();
            activeTransitions.splice(i, 1);
          }
        }
      }

      if (musicPlayer && state.scene) {
        musicPlayer.update(state.scene, muted);
      }
    },
  };

  return api;
}

/**
 * Fold stereo tail samples `[totalSamples, raw.length)` additively back into
 * `[0, totalSamples)` modulo `totalSamples` for seamless circular audio loops.
 */
export function foldCircularStereo(rawL, rawR, totalSamples) {
  const n = Math.max(1, Math.floor(totalSamples));
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  const copyLen = Math.min(n, rawL.length);
  for (let i = 0; i < copyLen; i++) {
    outL[i] = rawL[i];
    outR[i] = rawR[i];
  }
  for (let i = n; i < rawL.length; i++) {
    const dst = i % n;
    outL[dst] += rawL[i];
    outR[dst] += rawR[i];
  }
  return { L: outL, R: outR };
}

/**
 * Offline render of soundtrack + transition Foley + param layers + recorded SFX events
 * into a stereo 16-bit PCM WAV Uint8Array. Used in Chrome during `superslide export`.
 */
export async function renderAudioMix({
  pack = DEFAULT_SOUND_PACK,
  score = null,
  timeline = [],
  sfxEvents = [],
  transitionEvents = [],
  paramEvents = [],
  paramLayers = BUILTIN_PARAM_LAYERS,
  duration = 1,
  masterGain = 0.65,
  musicGain = 0.24,
  sr = 48000,
  ducking = true,
  uiHighpassHz = 240,
  maxPeak = 0.86,
} = {}) {
  const totalSec = Math.max(0.5, duration);
  const totalSamples = Math.round(totalSec * sr);
  const isLoop = Boolean(score?.loop);
  const tailSec = isLoop ? Math.max(0.5, score?.loopTail ?? 2.5) : 0;
  const length = isLoop ? Math.ceil((totalSec + tailSec) * sr) : totalSamples;
  const ac = new OfflineAudioContext(2, length, sr);

  const master = ac.createGain();
  master.gain.value = masterGain;
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.14;
  master.connect(limiter);
  limiter.connect(ac.destination);

  const dryBus = ac.createGain();
  dryBus.connect(master);
  const uiDryBus = score ? createUiHighpass(ac, dryBus, uiHighpassHz) : null;

  let hallSend = null;
  try {
    const conv = ac.createConvolver();
    const ir = makeReverbIR(1.6, { sr });
    const irBuf = ac.createBuffer(ir.ch.length, ir.ch[0].length, ir.sr);
    ir.ch.forEach((c, idx) => irBuf.copyToChannel(c, idx));
    conv.buffer = irBuf;
    hallSend = ac.createGain();
    hallSend.gain.value = 0.35;
    hallSend.connect(conv);
    conv.connect(master);
  } catch {
    hallSend = null;
  }

  let roomSend = null;
  if (transitionEvents.length > 0) {
    try {
      const roomConv = ac.createConvolver();
      const ir = makeRoomIR(0.55, { sr });
      const irBuf = ac.createBuffer(ir.ch.length, ir.ch[0].length, ir.sr);
      ir.ch.forEach((c, idx) => irBuf.copyToChannel(c, idx));
      roomConv.buffer = irBuf;
      roomSend = ac.createGain();
      roomSend.gain.value = 0.28;
      roomSend.connect(roomConv);
      roomConv.connect(master);
    } catch {
      roomSend = null;
    }
  }

  let musicBus = null;
  if (score && timeline.length) {
    musicBus = createMusicBus(ac, master, musicGain);
    renderScoreInto(ac, musicBus, score, timeline, totalSec);
  }

  const mergedPack = { ...DEFAULT_SOUND_PACK, ...pack };
  const bufCache = new Map();
  const padBufCache = new Map();
  const lastHitByName = new Map();
  const duckState = { duckEnd: -1, env: null };

  const getBuf = (name, variant) => {
    const k = `${name}:${variant}`;
    if (bufCache.has(k)) return bufCache.get(k);
    const fn = mergedPack[name];
    if (!fn) return null;
    const data = fn(variant + 1);
    const buf = ac.createBuffer(data.ch.length, data.ch[0].length, data.sr);
    data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
    const entry = {
      buf,
      hall: data.hall || 0,
      room: data.room || 0,
      gap: data.gap,
    };
    bufCache.set(k, entry);
    return entry;
  };

  const getPadBuffer = (name) => {
    if (padBufCache.has(name)) return padBufCache.get(name);
    const data = getPadData(name);
    if (!data) return null;
    const buf = ac.createBuffer(data.ch.length, data.ch[0].length, data.sr);
    data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
    padBufCache.set(name, buf);
    return buf;
  };

  if (transitionEvents.length > 0) {
    const trBus = ac.createGain();
    trBus.gain.value = 0.78;
    trBus.connect(master);
    for (let i = 0; i < transitionEvents.length; i++) {
      const ev = transitionEvents[i];
      if (!ev || ev.t < 0 || ev.t >= totalSec) continue;
      scheduleTransitionFoley(
        ac,
        { trBus, hallSend, roomSend },
        {
          getPadBuffer,
          getSfxBuffer: getBuf,
          scheduleDuck:
            ducking && musicBus?.duck
              ? (atTime, profile) => scheduleDuck(musicBus.duck.gain, atTime, profile, duckState)
              : null,
        },
        {
          name: ev.name || "fade",
          dur: ev.dur ?? 1.5,
          reverse: !!ev.reverse,
          t0: ev.t,
          seed: 101 + i * 37,
          foley: ev.foley || null,
        }
      );
    }
  }

  if (paramEvents.length > 0) {
    const bedBus = ac.createGain();
    bedBus.gain.value = 0.68;
    bedBus.connect(master);
    renderParamEventsInto(ac, bedBus, getPadBuffer, paramEvents, totalSec, paramLayers);
  }

  const sortedEvents = [...sfxEvents].sort((a, b) => a.t - b.t);
  for (let i = 0; i < sortedEvents.length; i++) {
    const { t, name, opts = {} } = sortedEvents[i];
    if (t < 0 || t >= totalSec) continue;

    const variant = opts.v ?? (i % 3);
    const entry = getBuf(name, variant);
    if (!entry) continue;

    const prev = lastHitByName.get(name) ?? -1;
    const gap = opts.gap ?? entry.gap ?? 0.025;
    if (prev >= 0 && t - prev < gap) continue;
    lastHitByName.set(name, t);

    const src = ac.createBufferSource();
    src.buffer = entry.buf;
    let rate = opts.pitch ?? 1;
    if (rate < 0) rate = Math.pow(2, rate / 12);
    rate = clamp(rate, 0.25, 4);
    src.playbackRate.value = rate;

    const g = ac.createGain();
    g.gain.value = clamp(opts.gain ?? 1, 0, 1.5);
    src.connect(g);
    let tail = g;
    if (typeof ac.createStereoPanner === "function" && opts.pan) {
      const p = ac.createStereoPanner();
      p.pan.value = clamp(opts.pan, -1, 1);
      g.connect(p);
      tail = p;
    }
    const useUiHighpass = Boolean(uiDryBus && (opts.highpass ?? UI_HIGHPASS_SFX.has(name)));
    tail.connect(useUiHighpass ? uiDryBus : dryBus);
    if (hallSend && (entry.hall || entry.room)) {
      const s = ac.createGain();
      s.gain.value = entry.hall || entry.room * 0.5;
      tail.connect(s);
      s.connect(hallSend);
    }

    if (ducking && musicBus?.duck) {
      const duckProfile = resolveDuckProfile(name, opts);
      if (duckProfile) {
        scheduleDuck(musicBus.duck.gain, t, duckProfile, duckState);
      }
    }
    src.start(t);
  }

  const rendered = await ac.startRendering();
  const rawL = rendered.getChannelData(0);
  const rawR = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : rawL;
  if (isLoop) {
    const { L, R } = foldCircularStereo(rawL, rawR, totalSamples);
    return encodeWavStereo16(L, R, sr, maxPeak);
  }
  return encodeWavStereo16(rawL, rawR, sr, maxPeak);
}

function encodeWavStereo16(left, right, sr, maxPeak = 0.86) {
  const n = left.length;
  const dataBytes = n * 4;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  writeStr(36, "data");
  v.setUint32(40, dataBytes, true);
  const peakLimit = clamp(maxPeak, 0.1, 0.99);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Number.isFinite(left[i]) ? Math.abs(left[i]) : 0;
    const b = Number.isFinite(right[i]) ? Math.abs(right[i]) : 0;
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const scale = peak > peakLimit ? peakLimit / peak : 1;
  let off = 44;
  for (let i = 0; i < n; i++) {
    const lRaw = Number.isFinite(left[i]) ? left[i] : 0;
    const rRaw = Number.isFinite(right[i]) ? right[i] : 0;
    const ls = Math.max(-1, Math.min(1, lRaw * scale));
    const rs = Math.max(-1, Math.min(1, rRaw * scale));
    v.setInt16(off, ls < 0 ? ls * 0x8000 : ls * 0x7fff, true);
    v.setInt16(off + 2, rs < 0 ? rs * 0x8000 : rs * 0x7fff, true);
    off += 4;
  }
  return new Uint8Array(buf);
}

export * from "./dsp.js";
export { BASE_HZ, harm, PAD_LIBRARY, getPadData, clearPadCache } from "./pads.js";
export { DEFAULT_SOUND_PACK } from "./pack.js";
export { createMusicBus, createMusicPlayer, renderScoreInto } from "./music.js";
export {
  TRANSITION_FOLEY_NAMES,
  TRANSITION_DUCK_CUES,
  scheduleTransitionFoley,
} from "./foley.js";
export {
  BUILTIN_PARAM_LAYERS,
  createParamController,
  renderParamEventsInto,
} from "./params.js";
