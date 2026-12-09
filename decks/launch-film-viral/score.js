/**
 * 120 BPM Circular-Loop Score (`24.000s` = 12 bars @ 2.00s/bar) for `decks/launch-film-viral`.
 *
 * Strictly obeys `viral-remake-playbook` acoustic dynamics:
 * - Bar 0–1 (0–4s): Sparse high-register piano + crisp clock ticks; resolves cleanly from Bar 11 wrap.
 * - Bar 2–3 (4–8s, 2->4->9 B&W pre-climax): ZERO kick, ZERO bass, ZERO sub; dry marimba-like plucks + light hats.
 * - Bar 4 (8–10s): Accelerating ticks into 9.000s Cut-on-Action; Bar 4.5–5.0 drops into stark dark stillness.
 * - Bar 5 (10–12s): Sharp glitch accent at 10.50s, then ALL voices finish by 11.75s -> true 170ms vacuum [11.83, 12.00].
 * - Bar 6–8 (12–18s, Climax): Full sub + bass + 4-on-floor kick + lush pad + claps + upper piano (>= 2.5x RMS vs Bar 3).
 * - Bar 9 (18–20s): 18.00–19.00s accelerating 32nd-note snare roll driving straight INTO 19.000s downbeat (no early stop!).
 * - Bar 10–11 (20–24s): Sparse airy resolve + 23.00–23.75s A7sus4 & open hat ringing past 24.000s to wrap modulo 24.000s into 0.000s!
 */

export const SCORE = {
  bpm: 120,
  continuous: true,
  continuousCue: "master",
  loop: true,
  loopTail: 2.2,
  cues: {
    master(m, bar, t, b) {
      const e = b * 0.5;
      const s16 = b * 0.25;
      const s32 = b * 0.125;

      switch (bar) {
        case 0: {
          // 0.000s: receives wrapped A7sus4 + open hat from Bar 11; opens with crisp pulse + Dm9 felt piano
          m.kick(t, 0.34);
          m.piano(t, 62, b * 1.4, 0.13);
          m.piano(t + b * 1.5, 69, b * 0.9, 0.09);
          m.hat(t + e, 0.045, false);
          m.hat(t + b * 2.5, 0.055, false);
          m.piano(t + b * 3, 72, b * 0.9, 0.1);
          break;
        }
        case 1: {
          // 2.00–4.00s: human prompt enters at 3.00s (Bar 1.5)
          m.piano(t, 65, b * 1.2, 0.11);
          m.hat(t + b, 0.05, false);
          m.pluck(t + b * 2, 74, 0.22, 0.12, 2400);
          m.piano(t + b * 3, 69, b * 0.85, 0.1);
          break;
        }
        case 2:
        case 3: {
          // 4.00–8.00s: Pre-climax starvation (2 -> 4 -> 9) — ZERO kick, ZERO bass, ZERO sub!
          const pattern = bar === 2 ? [69, 74, 72, 76] : [74, 77, 81, 84];
          for (let i = 0; i < 4; i++) {
            m.pluck(t + i * b, pattern[i], 0.18, 0.11, 2600);
            m.hat(t + i * b + e, 0.04, false);
            if (bar === 3) {
              m.pluck(t + i * b + e, pattern[i] - 12, 0.12, 0.06, 1900);
            }
          }
          break;
        }
        case 4: {
          // 8.00–9.00s: accelerating high ticks into 9.000s Cut-on-Action (NO sub/bass), then dry dark stillness
          for (let i = 0; i < 4; i++) {
            m.pluck(t + i * s16, 74 + i * 2, 0.11, 0.09 + i * 0.015, 2900);
          }
          m.hat(t + b * 1.5, 0.055, false);
          // 9.000s AI takeover: tight dry low pulse (minimal reverb so Bar 5 vacuum reaches <-50 dBFS)
          m.bass(t + b * 2, 38, b * 0.65, 0.16);
          m.hat(t + b * 3, 0.04, false);
          break;
        }
        case 5: {
          // 10.00–12.00s: dry 10.50s glitch snap, then strict silence from 11.75–12.00s (170ms+ vacuum)
          m.hat(t, 0.035, false);
          m.kick(t + b, 0.28);
          m.hat(t + b, 0.09, false);
          // Short dry 11.00–11.50s staccato double-tick, decaying completely before 11.80s
          m.hat(t + b * 2, 0.04, false);
          m.hat(t + b * 2.5, 0.05, false);
          break;
        }
        case 6:
        case 7:
        case 8: {
          // 12.00–18.00s: Single-Peak Climax — full 4-on-floor sub, bass, pad, clap, bright upper harmony!
          const prog = [
            [38, [62, 69, 74, 76]], // Dm9
            [34, [58, 65, 69, 74]], // Bbmaj7
            [36, [60, 67, 72, 76]], // C6/9
          ][bar - 6];
          const [subRoot, chord] = prog;
          m.sub(t, subRoot, b * 3.85, 0.42);
          m.bass(t, subRoot + 12, b * 1.8, 0.34);
          m.bass(t + b * 2, subRoot + 12, b * 1.8, 0.32);
          m.pad(t, chord, b * 3.9, 0.2, 2600);
          m.piano(t, chord[3] + 12, b * 1.5, 0.16);
          m.piano(t + b * 2, chord[2] + 12, b * 1.5, 0.14);

          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.85);
            m.hat(t + i * b + e, 0.15, i === 3);
            m.pluck(t + i * b, chord[i] + 12, 0.26, 0.17, 3400);
            m.pluck(t + i * b + e, chord[(i + 2) % 4] + 12, 0.18, 0.11, 2800);
          }
          m.clap(t + b, 0.36);
          m.clap(t + b * 3, 0.42);
          break;
        }
        case 9: {
          // 18.00–19.00s: accelerating 32nd-note snare roll driving STRAIGHT into 19.000s downbeat (Cut on Action!)
          m.sub(t, 38, b * 1.9, 0.34);
          m.pad(t, [62, 69, 74, 76], b * 1.9, 0.16, 2400);
          m.kick(t, 0.72);
          m.kick(t + b, 0.76);
          for (let i = 0; i < 16; i++) {
            const gain = 0.08 + (i / 15) * 0.28;
            m.snare(t + i * s32, gain, true);
          }
          // 19.000s exact downbeat release: warm Dm9 sub + felt chord
          m.kick(t + b * 2, 0.62);
          m.sub(t + b * 2, 38, b * 1.8, 0.24);
          m.piano(t + b * 2, 62, b * 1.7, 0.14);
          m.hat(t + b * 3, 0.07, false);
          break;
        }
        case 10: {
          // 20.00–22.00s: Reversal on pure white canvas (21.50s cursor rewrite)
          m.piano(t, 65, b * 1.5, 0.11);
          m.hat(t + b, 0.045, false);
          m.pluck(t + b * 2, 74, 0.2, 0.09, 2200);
          m.clap(t + b * 3, 0.18); // 21.50s crisp cursor snap
          break;
        }
        case 11:
        default: {
          // 22.00–24.00s: 3D card flip & dominant A7sus4 + open hat ringing PAST 24.000s into 0.000s!
          m.piano(t, 64, b * 1.4, 0.1);
          m.hat(t + b, 0.05, false);
          // 23.00s dominant A7sus4 chord + 23.75s open hi-hat crossing the 24.000s boundary cleanly
          m.pad(t + b * 2, [57, 64, 69, 74], b * 2.2, 0.11, 1500);
          m.piano(t + b * 2, 69, b * 2.1, 0.13);
          m.clap(t + b * 3, 0.16);
          m.hat(t + b * 3 + e, 0.14, true);
          break;
        }
      }
    },
  },
};
