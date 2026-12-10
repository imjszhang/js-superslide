/**
 * Restrained silence-and-tension acoustic architecture for
 * AIPOCH Open-Science Sprint 2026 (96 BPM, sparse C-minor -> Eb-major resolve).
 *
 * - S01 `request`: explicit dead silence (`null`).
 * - S02 `vanishing`: explicit dead silence (`null`) — dry clicks & tension hum only.
 * - S03 `capsule`: crisp dry interlocking clockwork pulse as `.science` locks together.
 * - S04 `honesty`: stripped dry calibration ticks (zero salesmanship over benchmarks).
 * - S05 `sprint`: silent opening bars before resolved harmonic horizon pulse.
 */

const LOCK_NOTES = [60, 67, 63, 70, 62, 67, 63, 72];
const SPRINT_CHORDS = [
  [51, 58, 65, 67], // Ebmaj9
  [48, 55, 62, 67], // Cm9
  [44, 51, 58, 67], // Abmaj7(13)
  [46, 53, 60, 67], // Bb13sus4
];

export const SCORE = {
  bpm: 96,
  defaultCue: null,
  map: {
    request: null,
    vanishing: null,
    capsule: "pulseLock",
    honesty: "dryTick",
    sprint: "horizon",
  },
  cues: {
    pulseLock(m, bar, t, b) {
      const root = bar % 4 < 2 ? 48 : 44;
      m.sub(t, root - 12, b * 1.8, 0.14);
      for (let i = 0; i < 4; i++) {
        const n = LOCK_NOTES[(bar * 2 + i) % LOCK_NOTES.length];
        m.pluck(t + b * i, n, 0.24, i === 0 ? 0.105 : 0.062, 1650);
      }
      if (bar % 2 === 1) {
        m.bell(t + b * 2.5, 79, 0.036, 1.9);
      }
    },

    dryTick(m, bar, t, b, ctx) {
      // S04 B1 (`7.8s–10.8s` at 96 BPM -> bar 3 = `7.5s–10.0s`, beat 0 of bar 4 = `10.0s`): dead silence across shutter slam
      const localBar = ctx?.localBar ?? bar;
      if (localBar === 3) return;
      if (localBar !== 4) {
        m.hat(t, 0.025, 0.018);
      }
      m.hat(t + b * 2, 0.02, 0.015);
      if (localBar % 2 === 0 && localBar !== 4) {
        m.sub(t, 36, b * 1.1, 0.085);
        m.pluck(t + b, 60, 0.16, 0.048, 1100);
      } else {
        m.pluck(t + b * 3, 58, 0.16, 0.042, 950);
      }
    },

    horizon(m, bar, t, b, ctx) {
      const localBar = ctx?.localBar ?? bar;
      if (localBar < 3) return;
      const chord = SPRINT_CHORDS[(localBar - 3) % 4];
      const swell = Math.min(1, (localBar - 2) / 2);
      m.pad(t, chord, b * 4, 0.048 * swell, 1450);
      m.piano(t, chord[0] + 12, b * 2.8, 0.14 * swell);
      m.piano(t + b * 2, chord[2] + 12, b * 2.2, 0.105 * swell);
      if (localBar % 2 === 1) {
        m.bell(t + b * 3, chord[3] + 12, 0.048 * swell, 2.8);
      }
    },
  },
};
