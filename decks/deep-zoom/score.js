/**
 * 120 BPM Score (18.000s = 9 bars) for `decks/deep-zoom`.
 *
 * - Bar 0–4 (0–10s, 1x -> 320x descent): Pulsing marimba & soft glass harmonic arpeggio ascending smoothly.
 * - Bar 5 (10–12s, inside 14:00-14:30 Deep Work slot): Luminous serene Ebmaj9 pad + soft breathy chime.
 * - Bar 6–7 (12–16s, 320x -> 1x whip pullback): Kinetic lift + 4-on-floor pulse pulling cleanly to 1.0x.
 * - Bar 8 (16–18s): Settled architectural gallery chord across final hold.
 */

export const SCORE = {
  bpm: 120,
  continuous: true,
  continuousCue: "master",
  cues: {
    master(m, bar, t, b) {
      const e = b * 0.5;
      switch (bar) {
        case 0: {
          m.piano(t, 63, b * 1.8, 0.12);
          m.pluck(t + b * 1.5, 75, 0.16, 0.09, 2200);
          m.pluck(t + b * 2.5, 77, 0.16, 0.09, 2300);
          m.hat(t + b * 3, 0.04, false);
          break;
        }
        case 1:
        case 2:
        case 3:
        case 4: {
          // 2.00–10.00s: smooth continuous scale descent with gently rising harmonic sheen
          const chords = [
            [39, [63, 67, 70, 74]], // Ebmaj7
            [44, [68, 72, 75, 79]], // Abmaj7
            [41, [65, 68, 72, 75]], // Fm7
            [46, [70, 74, 77, 81]], // Bbmaj7
          ];
          const [root, chord] = chords[bar - 1];
          m.sub(t, root, b * 3.8, 0.24);
          m.pad(t, chord, b * 3.85, 0.15, 1900 + bar * 220);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.42);
            m.pluck(t + i * b, chord[i] + 12, 0.18, 0.11, 2500 + bar * 180);
            m.hat(t + i * b + e, 0.05, i === 3);
          }
          break;
        }
        case 5: {
          // 10.00–12.00s: luminous still clearing inside 14:00–14:30
          m.pad(t, [63, 67, 70, 74, 79], b * 3.9, 0.21, 2200);
          m.piano(t, 79, b * 2.2, 0.15);
          m.piano(t + b * 2, 82, b * 1.8, 0.13);
          break;
        }
        case 6:
        case 7: {
          // 12.00–16.00s: whip pullback 320x -> 1x kinetic lift
          const sub = bar === 6 ? 39 : 46;
          const ch = bar === 6 ? [63, 67, 70, 74] : [70, 74, 77, 82];
          m.sub(t, sub, b * 3.8, 0.32);
          m.bass(t, sub + 12, b * 1.8, 0.24);
          m.bass(t + b * 2, sub + 12, b * 1.8, 0.24);
          m.pad(t, ch, b * 3.8, 0.18, 2600);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, bar === 7 && i === 3 ? 0.72 : 0.58);
            m.pluck(t + i * b, ch[i] + 12, 0.17, 0.13, 3100);
            m.hat(t + i * b + e, 0.075, bar === 7 && i === 2);
          }
          m.clap(t + b, 0.22);
          m.clap(t + b * 3, 0.25);
          break;
        }
        case 8:
        default: {
          // 16.00–18.00s: clean 1.0x Year overview landing resolve
          m.sub(t, 39, b * 3.5, 0.24);
          m.kick(t, 0.62);
          m.pad(t, [63, 67, 70, 74], b * 3.5, 0.14, 1700);
          m.piano(t, 75, b * 2.8, 0.14);
          break;
        }
      }
    },
  },
};
