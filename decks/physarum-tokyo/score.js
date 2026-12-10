/**
 * Procedural audio score for "physarum-tokyo".
 * Intentional null silences frame the planned opening (s01-hook) and closing (s05-payoff);
 * s03-dish breathes in slow reversible harmonic intervals mirroring cytoplasmic shuttle streaming.
 */
export const PHYSARUM_SCORE = {
  bpm: 64,
  defaultCue: null,
  map: {
    "s01-hook": null,
    "s02-arena": "condenser",
    "s03-dish": "shuttle",
    "s04-rule": "metronome",
    "s05-payoff": null,
  },
  cues: {
    condenser(m, bar, t, b) {
      if (bar % 2 === 0) {
        m.drone(t, 45, b * 7.8, 0.055, 340);
      }
      if (bar % 4 === 1) {
        m.bell(t + b * 2, 69, 0.045, 3.2);
      }
    },
    shuttle(m, bar, t, b) {
      // Alternate rising and returning fifths to echo bidirectional shuttle flow
      const phase = bar % 4;
      const root = phase < 2 ? 43 : 45;
      const fifth = phase < 2 ? 62 : 64;
      if (bar % 2 === 0) {
        m.drone(t, root, b * 7.6, 0.072, phase === 0 ? 480 : 310);
        m.sub(t, root - 12, b * 6.5, 0.14);
      }
      if (phase === 0) {
        m.bell(t + b * 0.5, fifth, 0.052, 3.6);
        m.piano(t + b * 2.5, 59, 2.2, 0.068);
      } else if (phase === 2) {
        m.bell(t + b * 1.0, 67, 0.048, 3.8);
        m.piano(t + b * 3.0, 57, 2.4, 0.062);
      }
    },
    metronome(m, bar, t, b) {
      for (let i = 0; i < 4; i++) {
        m.hat(t + i * b, i === 0 ? 0.042 : 0.02, false);
      }
      if (bar % 2 === 0) {
        m.piano(t, 52, 1.4, 0.07);
      }
    },
  },
};
