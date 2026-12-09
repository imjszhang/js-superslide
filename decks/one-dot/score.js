/**
 * 120 BPM Minimalist Electronic-Acoustic Score (16.000s = 8 bars) for `decks/one-dot`.
 *
 * - Bar 0–1 (0–4s): Clean felt piano drop & tactile pill clicks.
 * - Bar 2–3 (4–8s): Pulsing kalimba ostinato & subtle kinetic dial ticks into 8.000s.
 * - Bar 4–5 (8–12s): Warm EbMaj9 pad + harmonic plucks tracking the damped spring waveform.
 * - Bar 6–7 (12–16s): Crisp open chime resolve at 12.55s as the bead lands atop `i` in `superslide`.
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
          m.kick(t + b * 0.7, 0.34);
          m.piano(t + b * 0.7, 63, b * 1.4, 0.13);
          m.pluck(t + b * 2.3, 75, 0.16, 0.10, 2300);
          m.hat(t + b * 3, 0.04, false);
          break;
        }
        case 1: {
          m.pluck(t + b * 0.5, 72, 0.15, 0.11, 2400);
          m.pluck(t + b * 1.5, 75, 0.15, 0.11, 2500);
          m.pluck(t + b * 2.5, 79, 0.16, 0.12, 2700);
          m.hat(t + b * 3, 0.045, false);
          m.hat(t + b * 3.5, 0.05, false);
          break;
        }
        case 2:
        case 3: {
          // 4.00–8.00s: dial spin accelerating lightly toward 8.000s unfurl
          const notes = bar === 2 ? [63, 67, 70, 74] : [67, 70, 74, 79];
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.44);
            m.pluck(t + i * b, notes[i], 0.17, 0.12, 2600 + bar * 180);
            m.hat(t + i * b + e, 0.055, bar === 3 && i === 3);
          }
          break;
        }
        case 4: {
          // 8.00–10.00s: ring uncoils cleanly into analytical spring wave
          m.sub(t, 39, b * 3.8, 0.30);
          m.bass(t, 51, b * 1.8, 0.22);
          m.pad(t, [63, 67, 70, 74], b * 3.8, 0.19, 2400);
          m.kick(t, 0.65);
          m.piano(t, 75, b * 1.5, 0.15);
          m.pluck(t + b * 1.5, 79, 0.2, 0.12, 2900);
          m.pluck(t + b * 2.5, 74, 0.2, 0.11, 2700);
          m.hat(t + b, 0.06, false);
          m.hat(t + b * 3, 0.06, false);
          break;
        }
        case 5: {
          // 10.00–12.00s: bead rides right & launches into parabolic arc
          m.pad(t, [65, 68, 72, 75], b * 3.5, 0.16, 2200);
          m.kick(t, 0.56);
          m.piano(t + b * 0.5, 79, b * 1.2, 0.13);
          m.pluck(t + b * 2.5, 82, 0.22, 0.13, 3000);
          m.hat(t + b * 3, 0.07, true);
          break;
        }
        case 6: {
          // 12.00–14.00s: 12.55s dot lands right onto `i` in `superslide`!
          m.sub(t + b * 1.1, 39, b * 2.8, 0.28);
          m.kick(t + b * 1.1, 0.62);
          m.pad(t + b * 1.1, [63, 67, 70, 74, 79], b * 3.6, 0.21, 2600);
          m.piano(t + b * 1.1, 75, b * 2.2, 0.16);
          m.piano(t + b * 2.2, 82, b * 1.8, 0.14);
          break;
        }
        case 7:
        default: {
          // 14.00–16.00s: calm sustained archival hold
          m.pad(t, [63, 67, 70, 74], b * 3.5, 0.12, 1500);
          m.piano(t, 79, b * 2.8, 0.11);
          break;
        }
      }
    },
  },
};
