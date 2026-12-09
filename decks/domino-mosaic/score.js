/**
 * 120 BPM Score (18.000s = 9 bars @ 2.00s/bar) for `decks/domino-mosaic`.
 *
 * - Bar 0–1 (0–4s): Accelerating woody marimba clicks tracking the 48-tile lead-in curve.
 * - Bar 2 (4.000s): Sub + kick downbeat as the chain reaction strikes the 100x100 ivory field.
 * - Bar 2–5 (4–12s): Rolling kinetic percussive shimmer expanding with the radial wave front.
 * - Bar 6–7 (12–16s): Warm Cmaj9 -> Fmaj7#11 pad & high felt piano bloom as the Bauhaus mosaic locks in.
 * - Bar 8 (16–18s): Serene sustained harmonic chime + smooth release across the gallery hold.
 */

export const SCORE = {
  bpm: 120,
  continuous: true,
  continuousCue: "master",
  cues: {
    master(m, bar, t, b) {
      const e = b * 0.5;
      const s16 = b * 0.25;

      switch (bar) {
        case 0: {
          m.piano(t, 60, b * 1.8, 0.12);
          m.pluck(t + b * 1.5, 72, 0.14, 0.11, 2200);
          m.pluck(t + b * 2.5, 74, 0.14, 0.11, 2400);
          m.pluck(t + b * 3.25, 76, 0.12, 0.12, 2600);
          m.hat(t + b * 2, 0.04, false);
          break;
        }
        case 1: {
          // 2.00–4.00s: accelerating domino ticks into 4.000s impact
          const notes = [72, 74, 76, 79, 81, 84, 86, 88];
          for (let i = 0; i < 8; i++) {
            const dt = i * e;
            m.pluck(t + dt, notes[i], 0.11, 0.08 + i * 0.012, 2500 + i * 160);
            if (i >= 4) m.hat(t + dt + s16, 0.045, false);
          }
          break;
        }
        case 2:
        case 3:
        case 4:
        case 5: {
          // 4.00–12.00s: full chain-reaction momentum across the 100x100 mosaic
          const chords = [
            [36, [60, 64, 67, 71, 74]], // Cmaj9
            [33, [57, 60, 64, 67, 71]], // Am9
            [29, [53, 57, 60, 64, 69]], // Fmaj9
            [31, [55, 59, 62, 67, 71]], // G6
          ];
          const [root, chord] = chords[bar - 2];
          m.sub(t, root, b * 3.8, 0.34);
          m.bass(t, root + 12, b * 1.8, 0.25);
          m.bass(t + b * 2, root + 12, b * 1.8, 0.24);
          m.pad(t, chord.slice(0, 4), b * 3.85, 0.16, 2300);

          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, i === 0 && bar === 2 ? 0.78 : 0.64);
            m.hat(t + i * b + e, 0.09, i === 3 && bar === 5);
            m.pluck(t + i * b, chord[i % 4] + 12, 0.18, 0.13, 3000);
            m.pluck(t + i * b + e, chord[(i + 2) % 4] + 12, 0.14, 0.09, 2700);
          }
          m.clap(t + b, 0.22);
          m.clap(t + b * 3, 0.24);
          break;
        }
        case 6: {
          // 12.00–14.00s: final outer corners snap into place -> triumphant Cmaj9 resolve
          m.sub(t, 36, b * 3.8, 0.28);
          m.kick(t, 0.68);
          m.pad(t, [60, 64, 67, 71], b * 3.8, 0.2, 2600);
          m.piano(t, 72, b * 1.6, 0.16);
          m.piano(t + b * 1.5, 76, b * 1.6, 0.14);
          m.piano(t + b * 2.5, 79, b * 1.5, 0.14);
          m.hat(t + b * 2, 0.08, true);
          break;
        }
        case 7: {
          // 14.00–16.00s: Fmaj7#11 shimmer as camera levels overhead
          m.pad(t, [60, 65, 69, 71], b * 3.9, 0.17, 2100);
          m.piano(t, 65, b * 1.8, 0.13);
          m.piano(t + b * 2, 71, b * 1.6, 0.12);
          m.pluck(t + b * 3, 84, 0.25, 0.09, 2400);
          break;
        }
        case 8:
        default: {
          // 16.00–18.00s: clean gallery hold with warm resolved Cmaj7
          m.pad(t, [60, 64, 67, 71], b * 3.6, 0.11, 1400);
          m.piano(t, 72, b * 3.2, 0.12);
          break;
        }
      }
    },
  },
};
