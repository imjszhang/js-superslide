/**
 * Procedural Web Audio Score — Tacoma Narrows Bridge (1940)
 * Dynamic five-chapter acoustic arc synced identically across live playback and offline export:
 *   - collapse ("strait"):      Brooding D-minor coastal drone, hollow glass bell harmonics & sparse low pulse.
 *   - myth ("monograph"):       Crisp, poised symmetric 1:1 chamber-piano textbook clockwork ostinato.
 *   - mismatch (null):          Intentional stark forensic silence — exposing the ~1 Hz ≠ 0.2 Hz frequency mismatch
 *                               accompanied solely by whisper-dry acoustic cursor ticks emitted by the scene.
 *   - flutter ("aeroelastic"):  Slowly escalating dark harmonic tension, pulsing sub bass & taut metallic overtones
 *                               layered with continuous reactive wind / hum / tension parameters.
 *   - redesign ("openAir"):     Resolved luminous D-major / Lydian airy piano & suspended open-fifth daylight glow.
 */

import { createSynthAudio } from "superslide";

export const score = {
  bpm: 96,
  map: {
    collapse: "strait",
    myth: "monograph",
    mismatch: null, // Intentional forensic silence for the 5× frequency mismatch refutation
    flutter: "aeroelastic",
    redesign: "openAir",
  },
  cues: {
    // Scene 1: brooding Pacific Northwest maritime stillness & deep cable tension (D minor, sparse)
    strait(m, bar, t, beat) {
      const root = bar % 4 === 3 ? 34 : 38; // D2 -> Bb1 turn
      if (bar % 2 === 0) {
        m.drone(t, root, beat * 7.6, 0.11, 460);
      }
      m.sub(t, root - 12, beat * 3.4, 0.24);
      const bellNotes = [69, 65, 64, 62]; // A4, F4, E4, D4
      if (bar % 2 === 0) {
        m.bell(t + beat * 0.5, bellNotes[(bar >> 1) % bellNotes.length], 0.065, 3.4);
      }
      if (bar % 4 === 1) {
        m.piano(t + beat * 2.5, 57, 2.2, 0.085);
      }
      if (bar % 4 === 2) {
        m.piano(t + beat * 3.0, 62, 2.4, 0.075);
      }
    },

    // Scene 2: crisp, tidy symmetric 1:1 classroom piano & gentle metronomic pulse (D minor -> F major)
    monograph(m, bar, t, beat) {
      const chords = [
        [50, 57, 62, 65], // Dm
        [48, 55, 60, 64], // C
        [46, 53, 58, 62], // Bb
        [45, 52, 57, 61], // A
      ];
      const ch = chords[bar % chords.length];
      m.bass(t, ch[0] - 12, beat * 1.8, 0.14);
      m.bass(t + beat * 2, ch[1] - 12, beat * 1.6, 0.11);
      for (let i = 0; i < 4; i++) {
        const note = ch[i % ch.length];
        m.piano(t + i * beat, note, beat * 0.92, i === 0 ? 0.135 : 0.095);
        m.pluck(t + (i + 0.5) * beat, note + 12, 0.18, 0.045, 1900);
        m.hat(t + i * beat, i === 0 ? 0.055 : 0.032, false);
      }
    },

    // Scene 4: slow menacing aeroelastic buildup intensifying bar by bar (negative aerodynamic damping)
    aeroelastic(m, bar, t, beat) {
      const intensity = Math.min(1, bar / 6);
      const cutoff = 380 + intensity * 1250;
      const root = bar % 4 === 2 ? 39 : 38; // D2 rubbing tight against Eb2 minor-second strain
      m.sub(t, root - 12, beat * 1.85, 0.28 + intensity * 0.14);
      m.sub(t + beat * 2.0, 26, beat * 1.65, 0.22 + intensity * 0.12);
      m.kick(t, 0.34 + intensity * 0.28);
      if (intensity > 0.32) {
        m.kick(t + beat * 2.5, 0.24 + intensity * 0.20);
      }
      if (bar % 2 === 0) {
        const cluster = intensity > 0.5 ? [50, 56, 57, 63] : [50, 57, 62];
        m.pad(t, cluster, beat * 7.8, 0.055 + intensity * 0.055, cutoff);
      }
      // Subtle metallic optical-steel harmonic pings echoing cyclic negative damping injection
      const pingSteps = intensity > 0.45 ? [0, 1.5, 3.0] : [0, 2.0];
      for (const st of pingSteps) {
        m.fm(t + st * beat, st === 0 ? 50 : 62 + (bar % 2), 2.41, 1.6 + intensity * 1.8, 0.55, 0.04 + intensity * 0.045);
      }
      if (bar === 4 || bar === 6) {
        m.riser(t, beat * 3.8, 0.075);
      }
    },

    // Scene 5: radiant open sunlit D-major / Lydian resolution (calm, expansive, unhurried closing breath)
    openAir(m, bar, t, beat) {
      const voicings = [
        [50, 57, 62, 66, 69], // Dmaj
        [47, 54, 59, 64, 66], // Bm9
        [43, 50, 57, 62, 66], // Gmaj9
        [45, 52, 57, 61, 64], // A
      ];
      const v = voicings[bar % voicings.length];
      if (bar % 2 === 0) {
        m.pad(t, v.slice(0, 4), beat * 7.8, 0.068, 1380);
      }
      m.piano(t, v[0], beat * 3.6, 0.125);
      m.piano(t + beat * 1.0, v[2], beat * 2.8, 0.105);
      m.piano(t + beat * 2.0, v[3], beat * 2.6, 0.11);
      m.piano(t + beat * 3.0, v[4], beat * 2.4, 0.088);
      if (bar % 2 === 0) {
        m.bell(t, v[4] + 12, 0.052, 3.8);
      }
    },
  },
};

export function makeAudio() {
  return createSynthAudio({
    score,
    masterGain: 0.72,
    musicGain: 0.36,
    ducking: true,
    uiHighpassHz: 240,
  });
}
