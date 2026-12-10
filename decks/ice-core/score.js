import { createSynthAudio } from "superslide";

/**
 * Sparse polar-acoustic procedural score for the full 5-scene Ice Core arc.
 * Intentional silence is mapped explicitly to `null` on `thin-section`.
 * Continuous `wind`, `hum`, and `tension` parameter beds are driven per scene.
 */
export const ICE_CORE_SCORE = {
  bpm: 56,
  defaultCue: null,
  map: {
    plateau: "plateau",
    "bubble-seal": "bubbleSeal",
    "thin-section": null,
    "vacuum-crack": "vacuum",
    "eight-cycles": "eightCycles",
  },
  cues: {
    plateau(m, bar, t, beat) {
      const barDur = beat * 4;
      if (bar % 4 === 0) {
        m.pad(t, [62, 69, 76], barDur * 3.8, 0.042, 680);
      }
      if (bar % 2 === 1) {
        m.bell(t + beat * 2, bar % 4 === 1 ? 86 : 81, 0.048, 3.6);
      }
    },

    bubbleSeal(m, bar, t, beat) {
      const barDur = beat * 4;
      // Deep glacial chamber bedrock drone (D2 -> C2 slow breathing shift)
      if (bar % 4 === 0) {
        const root = bar % 8 === 0 ? 38 : 36;
        m.drone(t, root, barDur * 3.9, 0.055, 320);
      }
      // Faint upper glass chord voicing
      if (bar % 4 === 2) {
        const chord = bar % 8 === 2 ? [57, 64, 69] : [55, 62, 67];
        m.pad(t, chord, barDur * 2.4, 0.036, 760);
      }
      // Sparse high crystalline pings suggesting pressurized borehole resonance
      const pingNotes = [81, 86, 88, 93, 84, 79];
      if (bar % 2 === 0) {
        m.bell(t + beat * 0.5, pingNotes[bar % pingNotes.length], 0.042, 3.4);
      } else if (bar % 3 === 1) {
        m.bell(t + beat * 2.75, pingNotes[(bar + 2) % pingNotes.length], 0.03, 2.8);
      }
    },

    vacuum(m, bar, t, beat) {
      const barDur = beat * 4;
      if (bar % 2 === 0) {
        m.sub(t, 38, barDur * 1.9, 0.09);
      }
    },

    eightCycles(m, bar, t, beat) {
      // Measured two-note glacial oscillation (bars 0..5), settling cleanly toward hush
      if (bar >= 6) return;
      const motif = [62, 65, 69, 65, 60, 64, 67, 64];
      const base = (bar % 2) * 4;
      for (let i = 0; i < 4; i++) {
        m.piano(t + i * beat, motif[base + i], beat * 1.4, 0.075);
      }
    },
  },
};

export function makeIceCoreAudio() {
  return createSynthAudio({
    score: ICE_CORE_SCORE,
    masterGain: 0.72,
    musicGain: 0.34,
    ducking: true,
  });
}
