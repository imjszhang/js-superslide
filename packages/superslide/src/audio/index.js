/**
 * Modular Web Audio runtime for SuperSlide.
 * - createNoopAudio(): zero-overhead silent implementation
 * - createSynthAudio({ pack, score }): procedural SFX + reverb mixer + transition foley + music
 * - renderAudioMix(...): offline OfflineAudioContext render for MP4 export
 */

import { clamp } from "../math.js";
import { makeReverbIR } from "./dsp.js";
import { DEFAULT_SOUND_PACK } from "./pack.js";
import { createMusicBus, createMusicPlayer, renderScoreInto } from "./music.js";

export function createNoopAudio() {
  return {
    quiet: false,
    hasScore: false,
    score: null,
    pack: DEFAULT_SOUND_PACK,
    masterGain: 0.65,
    musicGain: 0.24,
    _onHit: null,
    unlock() {},
    mute() {},
    emit() {},
    hit() {},
    param() {},
    update() {},
  };
}

export function createSynthAudio({
  pack = DEFAULT_SOUND_PACK,
  score = null,
  masterGain = 0.75,
  musicGain = 0.42,
} = {}) {
  const mergedPack = { ...DEFAULT_SOUND_PACK, ...pack };
  let ctx = null;
  let master = null;
  let dryBus = null;
  let hallSend = null;
  let musicBus = null;
  let muted = false;
  const cache = new Map();
  const lastHit = new Map();
  let lastSceneId = "";

  function ensureContext() {
    if (ctx) return ctx;
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx({ latencyHint: "interactive" });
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

    // Lightweight procedural convolution hall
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

    if (score) {
      musicBus = createMusicBus(ctx, master, musicGain);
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
    const entry = { buf, hall: data.hall || 0, room: data.room || 0 };
    cache.set(key, entry);
    return entry;
  }

  const api = {
    quiet: false,
    hasScore: !!score,
    score,
    pack: mergedPack,
    masterGain,
    musicGain,
    _onHit: null,

    unlock() {
      const c = ensureContext();
      if (c && c.state !== "running" && c.state !== "closed") {
        c.resume().then(() => {
          if (musicPlayer && lastSceneId) musicPlayer.update(lastSceneId, muted);
        }).catch(() => {});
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
      const now = c.currentTime;
      const prev = lastHit.get(name) ?? -1;
      if (now - prev < (opts.gap ?? 0.025)) return;
      lastHit.set(name, now);

      const variant = Math.floor(Math.random() * 3);
      const entry = getBuffer(name, variant);
      if (!entry) return;

      const src = c.createBufferSource();
      src.buffer = entry.buf;

      let rate = opts.pitch ?? 1;
      if (rate < 0) rate = Math.pow(2, rate / 12);
      rate = clamp(rate, 0.25, 4) * (0.97 + Math.random() * 0.06);
      src.playbackRate.value = rate;

      const gainNode = c.createGain();
      gainNode.gain.value = clamp(opts.gain ?? 1, 0, 1.5);

      src.connect(gainNode);
      if (typeof c.createStereoPanner === "function" && opts.pan) {
        const panner = c.createStereoPanner();
        panner.pan.value = clamp(opts.pan, -1, 1);
        gainNode.connect(panner);
        panner.connect(dryBus);
        if (hallSend && (entry.hall || entry.room)) {
          const s = c.createGain();
          s.gain.value = entry.hall || entry.room * 0.5;
          panner.connect(s);
          s.connect(hallSend);
        }
      } else {
        gainNode.connect(dryBus);
        if (hallSend && (entry.hall || entry.room)) {
          const s = c.createGain();
          s.gain.value = entry.hall || entry.room * 0.5;
          gainNode.connect(s);
          s.connect(hallSend);
        }
      }
      src.start(now);
    },

    emit(event, payload = {}) {
      if (api.quiet || muted) return;
      if (event === "transition") {
        const name = payload.name || "fade";
        if (name === "slam" || name === "tear") {
          api.hit("impact", { gain: 0.65 });
        } else if (name === "daybreak") {
          api.hit("chime", { gain: 0.55 });
        } else if (name !== "fade") {
          api.hit("whoosh", { gain: 0.55 });
        }
      } else if (event === "beat") {
        api.hit("click", { gain: 0.45 });
      } else if (event === "back") {
        api.hit("page", { gain: 0.45, pitch: 0.85 });
      }
    },

    param() {
      // Reserved for continuous scene audio modulation (wind, tension, speed, etc.)
    },

    update(dt, state = {}) {
      if (state.scene) lastSceneId = state.scene;
      if (musicPlayer && state.scene) {
        musicPlayer.update(state.scene, muted);
      }
    },
  };

  return api;
}

/**
 * Offline render of soundtrack + recorded SFX events into a stereo 16-bit PCM WAV Uint8Array.
 * Used in Chrome during `superslide export`.
 */
export async function renderAudioMix({
  pack = DEFAULT_SOUND_PACK,
  score = null,
  timeline = [],
  sfxEvents = [],
  duration = 1,
  masterGain = 0.65,
  musicGain = 0.24,
  sr = 48000,
} = {}) {
  const totalSec = Math.max(0.5, duration);
  const length = Math.ceil(totalSec * sr);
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

  if (score && timeline.length) {
    const musicBus = createMusicBus(ac, master, musicGain);
    renderScoreInto(ac, musicBus, score, timeline, totalSec);
  }

  const mergedPack = { ...DEFAULT_SOUND_PACK, ...pack };
  const bufCache = new Map();
  const lastHitByName = new Map();
  const getBuf = (name, variant) => {
    const k = `${name}:${variant}`;
    if (bufCache.has(k)) return bufCache.get(k);
    const fn = mergedPack[name];
    if (!fn) return null;
    const data = fn(variant + 1);
    const buf = ac.createBuffer(data.ch.length, data.ch[0].length, data.sr);
    data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
    const entry = { buf, hall: data.hall || 0, room: data.room || 0 };
    bufCache.set(k, entry);
    return entry;
  };

  for (let i = 0; i < sfxEvents.length; i++) {
    const { t, name, opts = {} } = sfxEvents[i];
    if (t < 0 || t >= totalSec) continue;
    const prev = lastHitByName.get(name) ?? -1;
    if (t - prev < (opts.gap ?? 0.025)) continue;
    lastHitByName.set(name, t);

    const variant = i % 3;
    const entry = getBuf(name, variant);
    if (!entry) continue;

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
    tail.connect(dryBus);
    if (hallSend && (entry.hall || entry.room)) {
      const s = ac.createGain();
      s.gain.value = entry.hall || entry.room * 0.5;
      tail.connect(s);
      s.connect(hallSend);
    }
    src.start(t);
  }

  const rendered = await ac.startRendering();
  const L = rendered.getChannelData(0);
  const R = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : L;
  return encodeWavStereo16(L, R, sr);
}

function encodeWavStereo16(left, right, sr) {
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
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(left[i]);
    const b = Math.abs(right[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const scale = peak > 0.86 ? 0.86 / peak : 1;
  let off = 44;
  for (let i = 0; i < n; i++) {
    const ls = Math.max(-1, Math.min(1, left[i] * scale));
    const rs = Math.max(-1, Math.min(1, right[i] * scale));
    v.setInt16(off, ls < 0 ? ls * 0x8000 : ls * 0x7fff, true);
    v.setInt16(off + 2, rs < 0 ? rs * 0x8000 : rs * 0x7fff, true);
    off += 4;
  }
  return new Uint8Array(buf);
}

export * from "./dsp.js";
export { DEFAULT_SOUND_PACK } from "./pack.js";
export { createMusicBus, createMusicPlayer, renderScoreInto } from "./music.js";
