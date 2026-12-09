/**
 * Procedural SoundPack for SuperSlide decks & transitions.
 * Zero audio files required — every SFX is deterministically synthesized on demand.
 */

import { clamp, lerp } from "../math.js";
import {
  xorshift,
  allocBuffer,
  SVF,
  addPartial,
  addSweep,
  addNoiseBurst,
  addCrinkle,
  finalizeChannels,
} from "./dsp.js";
import { BASE_HZ, harm } from "./pads.js";

export { BASE_HZ, harm };

const SR = 48000;
const TAU = Math.PI * 2;
const expDec = (u, k) => Math.exp(-k * u);
const smoother = (u) => {
  const x = clamp(u, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const DEFAULT_SOUND_PACK = {
  /** Soft tactile mechanical click / advance */
  click(seed = 1) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.11, 1, SR);
    addPartial(b, 1250 + rng() * 60, 0.5, 0.028, { atk: 0.0008, sr: SR });
    addPartial(b, 560, 0.5, 0.035, { atk: 0.001, sr: SR });
    addNoiseBurst(b, rng, 0, 0.006, "lp", () => 4200, () => 0.7, (u) => 0.4 * (1 - u), { sr: SR });
    addNoiseBurst(b, rng, 0.052, 0.004, "bp", () => 2600, () => 1, (u) => 0.22 * (1 - u), { sr: SR });
    addPartial(b, 1500, 0.14, 0.02, { at: 0.052, sr: SR });
    finalizeChannels([b], 0.52, { sr: SR });
    return { ch: [b], sr: SR, room: 0.12, jit: 0.02 };
  },

  /** Crisp UI selection box snap */
  select(seed = 2) {
    const [L, R] = allocBuffer(0.62, 2, SR);
    const note = (at, hz, amp, pan) => {
      for (const [buf, w, det] of [
        [L, 1 - pan, 1],
        [R, pan, 1.0016],
      ]) {
        addPartial(buf, hz * det, amp * w, 0.42, { at, atk: 0.004, sr: SR });
        addPartial(buf, hz * 2 * det, amp * 0.16 * w, 0.2, { at, atk: 0.003, sr: SR });
        addPartial(buf, hz * 2.756 * det, amp * 0.1 * w, 0.09, { at, atk: 0.002, sr: SR });
        addPartial(buf, hz * 0.5 * det, amp * 0.18 * w, 0.3, { at, atk: 0.01, sr: SR });
      }
    };
    note(0, harm(24), 0.75, 0.4);
    note(0.072, harm(33), 1.0, 0.62);
    for (const ch of [L, R]) {
      addSweep(ch, 0.05, 0.16, () => harm(33) * 1.5, (u) => 0.05 * Math.pow(Math.sin(Math.PI * u), 2) * u, { sr: SR });
    }
    finalizeChannels([L, R], 0.55, { fade: 0.03, sr: SR });
    return { ch: [L, R], sr: SR, room: 0.1, hall: 0.22, jit: 0 };
  },

  /** Soft mechanical keystroke / typewriter tick */
  type(seed = 3) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.16, 1, SR);
    const f = 165 + rng() * 50;
    addPartial(b, f, 0.9, 0.07, { atk: 0.0012, sr: SR });
    addPartial(b, f * 2.63, 0.3, 0.035, { sr: SR });
    addPartial(b, 1180 + rng() * 300, 0.13, 0.02, { at: 0.001, sr: SR });
    addNoiseBurst(b, rng, 0, 0.016, "bp", () => 1500 + (seed % 6) * 90, () => 0.8, (u) => 0.55 * expDec(u, 5), { sr: SR });
    const bounce = 0.058 + rng() * 0.018;
    addNoiseBurst(b, rng, bounce, 0.01, "bp", () => 2300, () => 0.9, (u) => 0.2 * expDec(u, 5), { sr: SR });
    addPartial(b, f * 1.5, 0.16, 0.04, { at: bounce, atk: 0.001, sr: SR });
    finalizeChannels([b], 0.42, { sr: SR });
    return { ch: [b], sr: SR, room: 0.2, jit: 0.04 };
  },

  /** Subtle page turn / back cue */
  page(seed = 4) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.18, 1, SR);
    addNoiseBurst(
      b,
      rng,
      0,
      0.16,
      "bp",
      (u) => 800 + 1600 * Math.sin(u * Math.PI),
      () => 1.6,
      (u) => Math.sin(u * Math.PI) * 0.65,
      { sr: SR }
    );
    finalizeChannels([b], 0.42, { sr: SR });
    return { ch: [b], sr: SR, room: 0.2, jit: 0.06 };
  },

  /** Airy stereo transition whoosh */
  whoosh(seed = 5) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(0.95, 2, SR);
    const peakPos = 0.46 + rng() * 0.1;
    const env = (u) => {
      const k = u < peakPos ? smoother(u / peakPos) : smoother((1 - u) / (1 - peakPos));
      return k * k;
    };
    const freq = (u) =>
      260 +
      1500 * Math.pow(u < peakPos ? smoother(u / peakPos) : smoother((1 - u) / (1 - peakPos)), 1.6) *
        (u < peakPos ? 1 : 0.8) +
      200 * u;
    addNoiseBurst(L, rng, 0, 0.9, "bp", freq, () => 0.8, (u) => env(u) * (1.25 - u * 0.9), { sr: SR });
    addNoiseBurst(R, rng, 0.015, 0.9, "bp", (u) => freq(u) * 1.05, () => 0.8, (u) => env(u) * (0.45 + u * 0.9), { sr: SR });
    for (const ch of [L, R]) {
      addNoiseBurst(ch, rng, 0, 0.9, "lp", (u) => 160 + 160 * env(u), () => 0.7, (u) => env(u) * 0.7, { sr: SR });
    }
    finalizeChannels([L, R], 0.56, { fade: 0.02, sr: SR });
    return { ch: [L, R], sr: SR, room: 0.1, hall: 0.12, jit: 0.05 };
  },

  /** Warm harmonic reveal chime */
  chime(seed = 6) {
    const [b] = allocBuffer(1.4, 1, SR);
    const base = 440;
    addPartial(b, base, 0.6, 1.1, { atk: 0.004, sr: SR });
    addPartial(b, base * 1.5, 0.35, 0.9, { at: 0.01, atk: 0.004, sr: SR });
    addPartial(b, base * 2.0, 0.2, 0.7, { at: 0.02, atk: 0.003, sr: SR });
    finalizeChannels([b], 0.52, { sr: SR });
    return { ch: [b], sr: SR, hall: 0.55, jit: 0 };
  },

  /** Deep cinematic sub-bass swell */
  sub(seed = 7) {
    const [b] = allocBuffer(2.0, 1, SR);
    addSweep(
      b,
      0,
      1.95,
      (u) => harm(1) * (1 + 0.5 * Math.pow(Math.sin(Math.PI * u), 2) * 0.3),
      (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.55)), 2),
      { sr: SR }
    );
    addSweep(b, 0, 1.95, () => harm(2), (u) => 0.4 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 2), { sr: SR });
    addSweep(b, 0, 1.95, () => harm(3), (u) => 0.12 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.65)), 2), { sr: SR });
    finalizeChannels([b], 0.74, { fade: 0.2, sr: SR });
    return { ch: [b], sr: SR, hall: 0.2, jit: 0 };
  },

  /** Punchy impact accent */
  impact(seed = 8) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.42, 1, SR);
    addSweep(b, 0, 0.25, (u) => 140 * Math.pow(0.32, u), (u) => Math.pow(1 - u, 2), { sr: SR });
    addNoiseBurst(b, rng, 0, 0.14, "lp", (u) => 2200 * (1 - u) + 300, () => 0.9, (u) => (1 - u) * 0.7, { sr: SR });
    finalizeChannels([b], 0.75, { sr: SR });
    return { ch: [b], sr: SR, hall: 0.3, jit: 0.03 };
  },

  /** Crisp clock/meter tick */
  tick(seed = 9) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.09, 1, SR);
    addPartial(b, 2350 * (1 + rng() * 0.05), 0.5, 0.022, { atk: 0.0005, sr: SR });
    addPartial(b, 3900 * (1 + rng() * 0.05), 0.26, 0.014, { sr: SR });
    addPartial(b, 1020, 0.34, 0.03, { atk: 0.0008, sr: SR });
    addNoiseBurst(b, rng, 0, 0.003, "lp", () => 5200, () => 0.7, (u) => 0.5 * (1 - u), { sr: SR });
    finalizeChannels([b], 0.44, { sr: SR });
    return { ch: [b], sr: SR, room: 0.25, jit: 0.03 };
  },

  /** Soft backspace / delete thump */
  delete(seed = 10) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.13, 1, SR);
    addSweep(
      b,
      0,
      0.085,
      (u) => lerp(165, 62, Math.sqrt(u)),
      (u) => 0.9 * Math.min(1, u * 40) * (u < 0.8 ? expDec(u, 1.6) : expDec(u, 1.6) * (1 - u) * 5),
      { sr: SR }
    );
    addNoiseBurst(b, rng, 0, 0.03, "lp", (u) => lerp(2600, 500, u), () => 0.7, (u) => 0.5 * expDec(u, 4), { sr: SR });
    addNoiseBurst(b, rng, 0.074, 0.008, "bp", () => 900, () => 1, (u) => 0.3 * (1 - u), { sr: SR });
    finalizeChannels([b], 0.52, { fade: 0.012, sr: SR });
    return { ch: [b], sr: SR, room: 0, jit: 0.02 };
  },

  /** Bubble pop */
  pop(seed = 11) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.12, 1, SR);
    addSweep(b, 0, 0.07, (u) => 230 + 520 * u * u + rng() * 0.5, (u) => expDec(u, 3) * Math.min(1, u * 14) * (1 - u), { sr: SR });
    addNoiseBurst(b, rng, 0, 0.006, "bp", () => 900, () => 0.8, (u) => 0.22 * (1 - u), { sr: SR });
    finalizeChannels([b], 0.48, { fade: 0.01, sr: SR });
    return { ch: [b], sr: SR, room: 0.2, jit: 0.08 };
  },

  /** Sharp snap / latch */
  snap(seed = 12) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.14, 1, SR);
    addNoiseBurst(b, rng, 0, 0.012, "bp", () => 2100, () => 0.7, (u) => expDec(u, 4), { sr: SR });
    addPartial(b, 880 + rng() * 120, 0.42, 0.032, { atk: 0.0006, sr: SR });
    addPartial(b, 1640 + rng() * 200, 0.26, 0.022, { sr: SR });
    addNoiseBurst(b, rng, 0.004, 0.06, "bp", () => 1300, () => 0.9, (u) => 0.2 * expDec(u, 5), { sr: SR });
    finalizeChannels([b], 0.56, { sr: SR });
    return { ch: [b], sr: SR, room: 0.3, jit: 0.05 };
  },

  /** Wooden domino clack (supports rapid cascades via gap: 0.004) */
  domino(seed = 13) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.12, 1, SR);
    const k = 1 + (rng() - 0.5) * 0.08;
    addPartial(b, 1480 * k, 0.5, 0.03, { atk: 0.0004, sr: SR });
    addPartial(b, 2270 * k, 0.26, 0.02, { sr: SR });
    addPartial(b, 3620 * k, 0.1, 0.012, { sr: SR });
    addPartial(b, 395 * k, 0.55, 0.045, { atk: 0.0012, sr: SR });
    addPartial(b, 236 * k, 0.3, 0.05, { atk: 0.002, sr: SR });
    addNoiseBurst(b, rng, 0, 0.005, "bp", () => 2600, () => 0.7, (u) => 0.5 * (1 - u), { sr: SR });
    finalizeChannels([b], 0.56, { sr: SR });
    return { ch: [b], sr: SR, room: 0.18, hall: 0.03, jit: 0.05, gap: 0.004 };
  },

  /** Low dull thud */
  thud(seed = 14) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.6, 1, SR);
    addSweep(b, 0, 0.5, (u) => 44 + 40 * expDec(u, 14), (u) => expDec(u, 6) * Math.min(1, u * 90), { sr: SR });
    addPartial(b, 118 + rng() * 12, 0.4, 0.16, { atk: 0.003, sr: SR });
    addPartial(b, 205 + rng() * 20, 0.2, 0.09, { atk: 0.002, sr: SR });
    addNoiseBurst(b, rng, 0, 0.07, "lp", (u) => lerp(1400, 200, u), () => 0.7, (u) => 0.5 * expDec(u, 4), { sr: SR });
    finalizeChannels([b], 0.68, { sr: SR });
    return { ch: [b], sr: SR, room: 0.25, hall: 0.05, jit: 0.04 };
  },

  /** Crisp paper rustle */
  paper(seed = 15) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.5, 1, SR);
    addCrinkle(b, rng, 0, 0.34 + 0.1 * rng(), 260, (u) => Math.pow(u, 1.5), 1.0, 1500, 6500, { sr: SR });
    addNoiseBurst(
      b,
      rng,
      0,
      0.24,
      "bp",
      (u) => 2300 + 900 * Math.sin(u * 9 + seed),
      () => 0.7,
      (u) => 0.07 * Math.sin(Math.PI * Math.pow(u, 0.6)) * (0.6 + 0.4 * Math.sin(u * 47 + seed)),
      { sr: SR }
    );
    finalizeChannels([b], 0.48, { fade: 0.06, sr: SR });
    return { ch: [b], sr: SR, room: 0.25, jit: 0.08 };
  },

  /** Heavy card slam with sub weight and paper scatter */
  slam(seed = 16) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(2.6, 2, SR);
    for (const [ch, det] of [
      [L, 1],
      [R, 1.004],
    ]) {
      addSweep(ch, 0, 1.9, (u) => (38 + 70 * expDec(u, 34)) * det, (u) => 1.1 * expDec(u, 4) * Math.min(1, u * 400), { sr: SR });
      addPartial(ch, 98 * det, 0.7, 0.6, { atk: 0.002, sr: SR });
      addPartial(ch, 161 * det, 0.5, 0.42, { atk: 0.002, sr: SR });
      addPartial(ch, 247 * det, 0.32, 0.3, { atk: 0.0015, sr: SR });
      addPartial(ch, 392 * det, 0.12, 0.16, { sr: SR });
      addNoiseBurst(ch, rng, 0, 0.16, "lp", (u) => 500 + 3000 * expDec(u, 5), () => 0.6, (u) => 0.85 * expDec(u, 4.5) * Math.min(1, u * 120), { sr: SR });
      addNoiseBurst(ch, rng, 0.02, 2.3, "lp", (u) => 110 + 900 * expDec(u, 7), () => 0.6, (u) => 0.5 * expDec(u, 3.6), { sr: SR });
      addCrinkle(ch, rng, 0.05, 0.8, 130, (u) => Math.pow(u, 1.2), 0.12, 1200, 4200, { sr: SR });
      for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * 1.3);
    }
    finalizeChannels([L, R], 0.82, { fade: 0.3, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.4, room: 0.2, jit: 0.02 };
  },

  /** Wood / paper hinge creak */
  creak(seed = 17) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(1.3, 1, SR);
    const exc = new Float32Array(b.length);
    let pos = 0.02;
    const f0 = 34 + rng() * 22;
    const f1 = f0 * (1.5 + rng());
    while (pos < 1.1) {
      const u = pos / 1.1;
      const rate = lerp(f0, f1, Math.sin(u * Math.PI * (0.6 + 0.4 * rng()))) * (1 + 0.12 * Math.sin(u * 23));
      const amp = Math.sin(Math.PI * Math.min(1, u * 1.02)) * (0.5 + 0.5 * rng());
      const idx = Math.floor(pos * SR);
      for (let d = 0; d < 40 && idx + d < exc.length; d++) {
        exc[idx + d] += amp * (rng() * 2 - 1) * 0.4 + (d < 14 ? amp : 0);
      }
      pos += (1 / rate) * (0.85 + 0.3 * rng());
    }
    const modes = [
      [new SVF(310 + rng() * 60, 14, SR), 1],
      [new SVF(540 + rng() * 90, 18, SR), 0.9],
      [new SVF(890 + rng() * 120, 16, SR), 0.6],
      [new SVF(1380 + rng() * 150, 14, SR), 0.35],
      [new SVF(2300, 8, SR), 0.16],
    ];
    for (let i = 0; i < b.length; i++) {
      let sum = 0;
      for (const [svf, w] of modes) {
        svf.step(exc[i]);
        sum += svf.bp * w;
      }
      b[i] = sum;
    }
    finalizeChannels([b], 0.5, { fade: 0.05, sr: SR });
    return { ch: [b], sr: SR, room: 0.35, hall: 0.12, jit: 0.1 };
  },

  /** Water droplet */
  drip(seed = 18) {
    const [b] = allocBuffer(0.32, 1, SR);
    const f = 620 + (seed % 5) * 130;
    addPartial(b, 1900, 0.12, 0.01, { sr: SR });
    addSweep(b, 0.012, 0.2, (u) => f * (1 + 0.75 * u * u), (u) => expDec(u, 4.4) * Math.min(1, u * 22) * (u > 0.9 ? (1 - u) * 10 : 1), { sr: SR });
    addSweep(b, 0.1, 0.14, (u) => f * 1.7 * (1 + 0.5 * u * u), (u) => 0.26 * expDec(u, 5) * Math.min(1, u * 20) * (u > 0.9 ? (1 - u) * 10 : 1), { sr: SR });
    finalizeChannels([b], 0.48, { sr: SR });
    return { ch: [b], sr: SR, room: 0.1, hall: 0.3, jit: 0.08 };
  },

  /** Rolling ocean/surf wave */
  wave(seed = 19) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(3.6, 2, SR);
    const env = (u) => (u < 0.38 ? Math.pow(smoother(u / 0.38), 1.6) : Math.pow(1 - (u - 0.38) / 0.62, 2.1));
    for (const [ch, off] of [
      [L, 0],
      [R, 0.04],
    ]) {
      addNoiseBurst(ch, rng, off, 3.5, "lp", (u) => 180 + 1500 * env(u), () => 0.6, env, { sr: SR });
      addNoiseBurst(
        ch,
        rng,
        off + 0.25,
        3.2,
        "bp",
        (u) => 3600 - 1300 * u,
        () => 0.7,
        (u) => 0.16 * Math.pow(env(u), 1.4) * (0.7 + 0.3 * Math.sin(u * 60 + off * 40)),
        { sr: SR }
      );
      addNoiseBurst(ch, rng, 0, 3.3, "lp", () => 130, () => 0.7, (u) => 0.9 * env(u), { sr: SR });
    }
    finalizeChannels([L, R], 0.56, { fade: 0.2, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.12, jit: 0.06 };
  },

  /** Water splash */
  splash(seed = 20) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(1.3, 2, SR);
    for (const [ch, off] of [
      [L, 0],
      [R, 0.012],
    ]) {
      addNoiseBurst(ch, rng, off, 0.5, "lp", (u) => 300 + 2600 * expDec(u, 4), () => 0.6, (u) => 0.9 * expDec(u, 5) * Math.min(1, u * 40), { sr: SR });
      addNoiseBurst(ch, rng, off + 0.03, 1.1, "bp", (u) => 3200 - 1400 * u, () => 0.7, (u) => 0.22 * expDec(u, 3) * Math.min(1, u * 12), { sr: SR });
      addSweep(ch, 0.02, 0.2, (u) => 120 + 200 * u * u, (u) => 0.6 * expDec(u, 3) * Math.min(1, u * 14) * (1 - u), { sr: SR });
    }
    finalizeChannels([L, R], 0.58, { fade: 0.2, sr: SR });
    return { ch: [L, R], sr: SR, room: 0.15, hall: 0.25, jit: 0.05 };
  },

  /** Shepard-like rising tension swell */
  riser(seed = 21) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(2.4, 2, SR);
    for (const [ch, det] of [
      [L, 1],
      [R, 1.004],
    ]) {
      for (let s = 0; s < 5; s++) {
        addSweep(
          ch,
          0,
          2.3,
          (u) => harm(4) * det * Math.pow(2, (s + u * 1.2) % 5) * (1 + 0.002 * s),
          (u) => {
            const r = ((s + u * 1.2) % 5) / 5;
            return (0.22 * Math.pow(Math.sin(Math.PI * r), 2) * Math.pow(u, 1.7) * (u > 0.97 ? (1 - u) / 0.03 : 1)) / (1 + r * 2.4);
          },
          { sr: SR }
        );
      }
      addNoiseBurst(
        ch,
        rng,
        0,
        2.3,
        "bp",
        (u) => 300 * Math.pow(9, u),
        () => 1.1,
        (u) => 0.2 * Math.pow(u, 2.4) * (u > 0.97 ? (1 - u) / 0.03 : 1),
        { sr: SR }
      );
    }
    finalizeChannels([L, R], 0.58, { sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.25, jit: 0 };
  },

  /** Deep cinematic boom */
  boom(seed = 22) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(2.4, 2, SR);
    for (const [ch, det] of [
      [L, 1],
      [R, 1.003],
    ]) {
      addSweep(ch, 0, 2.3, (u) => (36.7 + 46 * expDec(u, 40)) * det, (u) => expDec(u, 3.1) * Math.min(1, u * 240), { sr: SR });
      addSweep(ch, 0, 1.2, (u) => (73.4 + 30 * expDec(u, 22)) * det, (u) => 0.62 * expDec(u, 4.2) * Math.min(1, u * 160), { sr: SR });
      addPartial(ch, harm(3) * det, 0.34, 0.7, { atk: 0.012, sr: SR });
      addPartial(ch, harm(4.5) * det, 0.16, 0.45, { atk: 0.01, sr: SR });
      addNoiseBurst(ch, rng, 0, 1.9, "lp", (u) => 90 + 560 * expDec(u, 6), () => 0.6, (u) => 0.8 * expDec(u, 3.4), { sr: SR });
      addNoiseBurst(ch, rng, 0, 0.1, "lp", (u) => lerp(1700, 300, u), () => 0.7, (u) => 0.3 * expDec(u, 3), { sr: SR });
      for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * 1.7);
    }
    finalizeChannels([L, R], 0.8, { fade: 0.2, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.3, jit: 0.03 };
  },

  /** Luminous high harmonic shimmer */
  shimmer(seed = 23) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(2.2, 2, SR);
    const ratios = [16, 18, 20, 22, 24, 27, 30, 32, 33, 36, 40, 44, 48];
    for (let i = 0; i < 46; i++) {
      const f = harm(ratios[Math.floor(rng() * ratios.length)] * (rng() < 0.25 ? 2 : 1));
      const at = Math.pow(rng(), 1.4) * 1.25;
      const amp = (0.2 + rng() * 0.5) * (700 / (f + 400));
      const pan = rng();
      const dur = 0.5 + rng() * 0.5;
      const ph = rng() * TAU;
      addPartial(L, f * (1 + (rng() - 0.5) * 0.002), amp * (1 - pan), dur, { at, atk: 0.006, ph, sr: SR });
      addPartial(R, f * (1 + (rng() - 0.5) * 0.002), amp * pan, dur, { at, atk: 0.006, ph, sr: SR });
    }
    finalizeChannels([L, R], 0.46, { fade: 0.3, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.6, jit: 0 };
  },

  /** Resonant stereo tubular bell */
  bell(seed = 24) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(4.2, 2, SR);
    const base = harm(16);
    const partials = [
      [0.5, 0.3, 3.6],
      [1, 0.9, 3.2],
      [1.499, 0.22, 2],
      [2, 0.4, 2.1],
      [2.756, 0.18, 1.1],
      [4.07, 0.1, 0.7],
      [5.43, 0.05, 0.35],
    ];
    for (const [r, amp, dec] of partials) {
      for (const ch of [L, R]) {
        addPartial(ch, base * r * (1 + (rng() - 0.5) * 0.0016), amp, dec, { atk: 0.003, ph: rng() * 0.6, sr: SR });
      }
    }
    finalizeChannels([L, R], 0.52, { fade: 0.4, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.45, jit: 0 };
  },

  /** Smooth octave rise chord */
  rise(seed = 25) {
    const rng = xorshift(seed);
    const [L, R] = allocBuffer(0.95, 2, SR);
    const glide = (u) => Math.pow(2, smoother(u));
    for (const [h, amp] of [
      [6, 0.6],
      [8, 0.5],
      [12, 0.4],
      [16, 0.16],
    ]) {
      for (const [ch, det] of [
        [L, 0.9985],
        [R, 1.0015],
      ]) {
        addSweep(ch, 0, 0.9, (u) => harm(h) * det * glide(u), (u) => amp * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 2), {
          ph: rng() * TAU,
          sr: SR,
        });
      }
    }
    for (const ch of [L, R]) {
      addNoiseBurst(ch, rng, 0, 0.9, "bp", (u) => 500 + 2500 * u, () => 1, (u) => 0.05 * Math.pow(Math.sin(Math.PI * u), 2), { sr: SR });
    }
    finalizeChannels([L, R], 0.5, { fade: 0.05, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.3, jit: 0 };
  },

  /** Split-flap mechanical tile flip */
  _flap(seed = 26) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.09, 1, SR);
    const k = 1 + (rng() - 0.5) * 0.25;
    addNoiseBurst(b, rng, 0, 0.006, "bp", () => 2500 * k, () => 0.8, (u) => 0.8 * (1 - u), { sr: SR });
    addPartial(b, 760 * k, 0.36, 0.022, { atk: 0.0005, sr: SR });
    addPartial(b, 1720 * k, 0.26, 0.014, { sr: SR });
    const t2 = 0.016 + 0.008 * rng();
    addNoiseBurst(b, rng, t2, 0.005, "bp", () => 1700 * k, () => 0.8, (u) => 0.5 * (1 - u), { sr: SR });
    addPartial(b, 310 * k, 0.22, 0.03, { at: 0.017, atk: 0.001, sr: SR });
    finalizeChannels([b], 0.42, { sr: SR });
    return { ch: [b], sr: SR, room: 0.2, jit: 0.1, gap: 0 };
  },

  /** Crisp origami paper crease fold */
  _crease(seed = 27) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.46, 1, SR);
    const v = seed % 5;
    addCrinkle(b, rng, 0, 0.2, 420, (u) => 1 - Math.pow(1 - u, 0.6), 0.9, 1800, 6200, { sr: SR });
    addNoiseBurst(b, rng, 0, 0.19, "bp", (u) => 1500 + 2900 * u, () => 0.9, (u) => 0.34 * Math.pow(u, 1.3), { sr: SR });
    addNoiseBurst(b, rng, 0.188, 0.012, "bp", () => 2400 + v * 120, () => 0.7, (u) => 1.3 * expDec(u, 3), { sr: SR });
    addPartial(b, 640 + v * 40, 0.4, 0.04, { at: 0.188, atk: 0.001, sr: SR });
    addNoiseBurst(b, rng, 0.2, 0.12, "bp", () => 1500, () => 0.8, (u) => 0.16 * expDec(u, 4), { sr: SR });
    finalizeChannels([b], 0.52, { fade: 0.06, sr: SR });
    return { ch: [b], sr: SR, room: 0.3, jit: 0.05 };
  },

  /** Boat / paper water plop */
  _plop(seed = 28) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.8, 1, SR);
    addSweep(b, 0, 0.2, (u) => 108 + 240 * u * u, (u) => expDec(u, 2.6) * Math.min(1, u * 14) * (1 - u), { sr: SR });
    addSweep(b, 0.03, 0.16, (u) => 300 * (1 + 1.1 * u * u), (u) => 0.5 * expDec(u, 4) * Math.min(1, u * 14) * (1 - u), { sr: SR });
    addNoiseBurst(b, rng, 0, 0.5, "lp", (u) => 900 * expDec(u, 2) + 200, () => 0.7, (u) => 0.5 * expDec(u, 5), { sr: SR });
    addNoiseBurst(
      b,
      rng,
      0.05,
      0.55,
      "bp",
      (u) => 2400 - 900 * u,
      () => 0.7,
      (u) => 0.12 * Math.pow(Math.sin(Math.PI * Math.sqrt(u)), 2) * (0.6 + 0.4 * Math.sin(u * 70)),
      { sr: SR }
    );
    finalizeChannels([b], 0.58, { fade: 0.1, sr: SR });
    return { ch: [b], sr: SR, room: 0.15, hall: 0.3, jit: 0.03 };
  },

  /** Light paper flutter / page flick */
  _page(seed = 29) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.11, 1, SR);
    addNoiseBurst(b, rng, 0, 0.05, "bp", (u) => 1400 + 2400 * (1 - u), () => 0.8, (u) => 0.7 * expDec(u, 3.4) * Math.min(1, u * 8), { sr: SR });
    addCrinkle(b, rng, 0, 0.05, 40, (u) => u * u, 0.5, 1500, 6500, { sr: SR });
    addPartial(b, 420 + (seed % 5) * 25, 0.16, 0.03, { atk: 0.001, sr: SR });
    finalizeChannels([b], 0.4, { fade: 0.03, sr: SR });
    return { ch: [b], sr: SR, room: 0.2, jit: 0.12, gap: 0 };
  },

  /** Deep resonant groan */
  _groan(seed = 30) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(3.6, 1, SR);
    const exc = new Float32Array(b.length);
    const base = 38 + (seed % 4) * 7 + rng() * 6;
    const durSamples = Math.floor(3.2 * SR);
    let ph = 0;
    let env = 0;
    for (let i = 0; i < durSamples; i++) {
      const u = i / durSamples;
      const rate = base * (1 + 0.22 * Math.sin(u * 3.1 + seed) + 0.05 * Math.sin(u * 19));
      ph += rate / SR;
      if (ph > 1) {
        ph -= 1 + (rng() - 0.5) * 0.12;
        env = 1;
      }
      env *= 0.985;
      exc[i] =
        (env + (rng() - 0.5) * 0.06 * env) *
        Math.pow(Math.sin(Math.PI * u), 1.2) *
        (0.65 + 0.35 * Math.sin(u * 11 + seed * 2));
    }
    const modes = [
      [new SVF(92 + (seed % 4) * 8, 9, SR), 1.2],
      [new SVF(176 + (seed % 4) * 14, 12, SR), 1],
      [new SVF(287 + (seed % 4) * 11, 15, SR), 0.7],
      [new SVF(463, 15, SR), 0.4],
      [new SVF(720, 14, SR), 0.18],
    ];
    for (let i = 0; i < b.length; i++) {
      let sum = 0;
      for (const [svf, w] of modes) {
        svf.step(exc[i]);
        sum += svf.bp * w;
      }
      b[i] = Math.tanh(sum * 1.5);
    }
    finalizeChannels([b], 0.52, { fade: 0.3, sr: SR });
    return { ch: [b], sr: SR, hall: 0.4, room: 0.1, jit: 0.08 };
  },

  /** Organic bird/spark chirp cluster */
  _chirp(seed = 31) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(1.1, 1, SR);
    let t = 0.01;
    const count = 1 + Math.floor(rng() * 4) + (seed % 3);
    const base = 1700 + rng() * 1300;
    for (let i = 0; i < count && t < 0.85; i++) {
      const dur = 0.045 + rng() * 0.09;
      const f0 = base * (0.85 + rng() * 0.4);
      const f1 = base * (0.85 + rng() * 0.45);
      const arc = (rng() - 0.4) * 500;
      const fm = rng() < 0.3 ? 120 : 0;
      addSweep(
        b,
        t,
        dur,
        (u) => lerp(f0, f1, u) + arc * Math.sin(Math.PI * u) + fm * Math.sin(u * 60),
        (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 1.5) * (0.6 + 0.4 * rng()),
        { sr: SR }
      );
      t += dur + 0.03 + rng() * 0.1;
    }
    finalizeChannels([b], 0.38, { sr: SR });
    return { ch: [b], sr: SR, hall: 0.4, room: 0.1, jit: 0.1 };
  },

  /** Karplus-Strong plucked string tuned to D4 (harm(8)) */
  pluck(seed = 32) {
    const rng = xorshift(seed);
    const freq = harm(8);
    const [b] = allocBuffer(2.0, 1, SR);
    const delayF = SR / freq - 0.5;
    const delayN = Math.max(4, Math.floor(delayF));
    const frac = delayF - delayN;
    const ringLen = delayN + 1;
    const ring = new Float32Array(ringLen);
    let lp = 0;
    for (let i = 0; i < ringLen; i++) {
      lp += (rng() * 2 - 1 - lp) * 0.42;
      ring[i] = lp;
    }
    const comb = Math.max(1, Math.floor(delayN * 0.19));
    const snap = ring.slice();
    for (let i = 0; i < ringLen; i++) {
      ring[i] = snap[i] - 0.85 * snap[(i + comb) % ringLen];
    }
    let idx = 0;
    let filt = 0;
    const decay = Math.exp(-6.91 / (freq * 2.2));
    const damp = 0.36;
    for (let i = 0; i < b.length; i++) {
      const y0 = ring[idx];
      const y1 = ring[(idx + 1) % ringLen];
      filt = (y0 + (y1 - y0) * (1 - frac)) * (1 - damp) + filt * damp;
      b[i] = y0;
      ring[idx] = filt * decay;
      idx = (idx + 1) % ringLen;
    }
    const body = new SVF(210, 1.6, SR);
    const smooth = new SVF(3600, 0.6, SR);
    for (let i = 0; i < b.length; i++) {
      body.step(b[i]);
      b[i] = smooth.step(b[i] + body.bp * 0.7).lp * Math.min(1, i / 40);
    }
    finalizeChannels([b], 0.55, { fade: 0.3, sr: SR });
    return { ch: [b], sr: SR, room: 0.25, hall: 0.2, jit: 0.02 };
  },

  /** Warm wooden marimba bar tuned to D4 (harm(8)) */
  marimba(seed = 33) {
    const rng = xorshift(seed);
    const freq = harm(8);
    const [b] = allocBuffer(1.5, 1, SR);
    const dec = clamp(520 / freq, 0.35, 1.5);
    addPartial(b, freq, 0.9, dec, { atk: 0.002, sr: SR });
    addPartial(b, freq * 3.932, 0.16, dec * 0.28, { atk: 0.001, sr: SR });
    addPartial(b, freq * 9.24, 0.05, dec * 0.09, { sr: SR });
    addPartial(b, freq * 2, 0.03, dec * 0.5, { atk: 0.003, sr: SR });
    addNoiseBurst(b, rng, 0, 0.014, "lp", () => 1400, () => 0.7, (u) => 0.16 * expDec(u, 4), { sr: SR });
    finalizeChannels([b], 0.55, { fade: 0.2, sr: SR });
    return { ch: [b], sr: SR, room: 0.2, hall: 0.25, jit: 0.02 };
  },

  /** Stereo resonant glass tone tuned to D5 (harm(12)) */
  glass(seed = 34) {
    const rng = xorshift(seed);
    const freq = harm(12);
    const [L, R] = allocBuffer(3.2, 2, SR);
    const modes = [
      [1, 0.9, 2.8],
      [2.003, 0.13, 1.6],
      [2.756, 0.1, 0.8],
      [5.404, 0.03, 0.35],
    ];
    for (const [r, amp, dec] of modes) {
      for (const ch of [L, R]) {
        addPartial(ch, freq * r * (1 + (rng() - 0.5) * 0.0012), amp, dec, { atk: 0.012, ph: rng() * 0.5, sr: SR });
      }
    }
    finalizeChannels([L, R], 0.52, { fade: 0.6, sr: SR });
    return { ch: [L, R], sr: SR, hall: 0.4, jit: 0 };
  },
};
