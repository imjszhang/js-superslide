/**
 * Default lightweight procedural SoundPack for SuperSlide decks.
 * Zero audio files required — every SFX is synthesized on demand in <1ms.
 */

import {
  xorshift,
  allocBuffer,
  addPartial,
  addSweep,
  addNoiseBurst,
  finalizeChannels,
} from "./dsp.js";

export const DEFAULT_SOUND_PACK = {
  /** Soft tactile mechanical click / advance */
  click(seed = 1) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.08);
    addPartial(b, 180 + rng() * 40, 0.7, 0.03, { atk: 0.001 });
    addNoiseBurst(b, rng, 0, 0.025, "bp", () => 2400 + rng() * 600, () => 2.5, (u) => (1 - u) * 0.45);
    finalizeChannels([b], 0.55);
    return { ch: [b], sr: 48000, room: 0.15 };
  },

  /** Crisp UI selection box snap */
  select(seed = 2) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.14);
    addPartial(b, 587.3, 0.6, 0.07, { atk: 0.001 });
    addPartial(b, 880.0, 0.45, 0.09, { at: 0.012, atk: 0.001 });
    addNoiseBurst(b, rng, 0, 0.02, "hp", () => 3500, () => 1.2, (u) => (1 - u) * 0.25);
    finalizeChannels([b], 0.55);
    return { ch: [b], sr: 48000, room: 0.2 };
  },

  /** Soft keystroke / typewriter tick */
  type(seed = 3) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.055);
    addNoiseBurst(b, rng, 0, 0.018, "bp", () => 3000 + rng() * 1400, () => 3, (u) => (1 - u) * 0.7);
    addPartial(b, 260 + rng() * 90, 0.35, 0.02, { atk: 0.0005 });
    finalizeChannels([b], 0.42);
    return { ch: [b], sr: 48000, room: 0.1 };
  },

  /** Subtle page turn / back cue */
  page(seed = 4) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.18);
    addNoiseBurst(
      b,
      rng,
      0,
      0.16,
      "bp",
      (u) => 800 + 1600 * Math.sin(u * Math.PI),
      () => 1.6,
      (u) => Math.sin(u * Math.PI) * 0.65
    );
    finalizeChannels([b], 0.4);
    return { ch: [b], sr: 48000, room: 0.2 };
  },

  /** Airy transition whoosh */
  whoosh(seed = 5) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.55);
    addNoiseBurst(
      b,
      rng,
      0,
      0.52,
      "bp",
      (u) => 300 + 1800 * Math.pow(Math.sin(u * Math.PI), 1.4),
      () => 1.2,
      (u) => Math.sin(u * Math.PI) * 0.8
    );
    finalizeChannels([b], 0.5);
    return { ch: [b], sr: 48000, hall: 0.35 };
  },

  /** Warm harmonic reveal chime */
  chime(seed = 6) {
    const [b] = allocBuffer(1.4);
    const base = 440;
    addPartial(b, base, 0.6, 1.1, { atk: 0.004 });
    addPartial(b, base * 1.5, 0.35, 0.9, { at: 0.01, atk: 0.004 });
    addPartial(b, base * 2.0, 0.2, 0.7, { at: 0.02, atk: 0.003 });
    finalizeChannels([b], 0.48);
    return { ch: [b], sr: 48000, hall: 0.55 };
  },

  /** Deep cinematic sub-bass impact */
  sub(seed = 7) {
    const [b] = allocBuffer(1.1);
    addSweep(
      b,
      0,
      0.95,
      (u) => 92 * Math.pow(0.45, u),
      (u) => Math.pow(1 - u, 1.6) * Math.min(1, u * 40)
    );
    finalizeChannels([b], 0.72);
    return { ch: [b], sr: 48000, hall: 0.25 };
  },

  /** Paper tear / slam accent */
  impact(seed = 8) {
    const rng = xorshift(seed);
    const [b] = allocBuffer(0.42);
    addSweep(b, 0, 0.25, (u) => 140 * Math.pow(0.32, u), (u) => Math.pow(1 - u, 2));
    addNoiseBurst(b, rng, 0, 0.14, "lp", (u) => 2200 * (1 - u) + 300, () => 0.9, (u) => (1 - u) * 0.7);
    finalizeChannels([b], 0.75);
    return { ch: [b], sr: 48000, hall: 0.3 };
  },
};
