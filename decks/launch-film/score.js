/**
 * Continuous 124 BPM procedural score for the `js-superslide` launch film.
 * Arc: sparse ember suspense -> taut kinetic pluck groove -> wide sub-driven 3D stage -> calm paper resolve.
 */

export const SCORE = {
  bpm: 124,
  continuous: true,
  continuousCue: "master",
  cues: {
    master(m, bar, t, b, meta = {}) {
      const id = meta.sceneId || "hook";
      const lb = meta.localBar ?? bar;
      const e = b * 0.5;

      switch (id) {
        case "hook": {
          // Sparse amber suspense: warm felt piano fifths + crisp ticking pulse
          const root = lb % 2 === 0 ? 50 : 48; // D3 -> C3
          m.drone(t, root, b * 3.85, 0.075, 520);
          m.piano(t, root + 12, b * 1.4, 0.13);
          m.piano(t + b * 2, root + 19, b * 1.2, 0.09);
          m.hat(t + b * 1, 0.045, false);
          m.hat(t + b * 3, 0.055, false);
          if (lb >= 1) {
            m.riser(t + b * 2.2, b * 1.75, 0.09);
          }
          break;
        }
        case "engine": {
          // Tight interlocking pluck groove that leaves clean pocket for high-passed UI select clicks
          const chords = [
            [38, [62, 69, 74, 76]], // Dsus2
            [34, [58, 65, 69, 74]], // Bbmaj7
            [36, [60, 67, 72, 74]], // Csus2
          ];
          const [bassNote, notes] = chords[lb % chords.length];
          m.bass(t, bassNote + 12, b * 1.75, 0.2);
          m.bass(t + b * 2, bassNote + 12, b * 1.75, 0.18);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.36);
            m.hat(t + i * b + e, 0.075, i === 3 && lb >= 2);
            m.pluck(t + i * b, notes[i], 0.26, 0.13, 2500);
            m.pluck(t + i * b + e, notes[(i + 1) % 4] - 12, 0.16, 0.06, 1500);
          }
          if (lb >= 2) {
            for (let i = 0; i < 4; i++) {
              m.snare(t + b * 2 + i * e, 0.1 + i * 0.045, true);
            }
          }
          break;
        }
        case "stage": {
          // Expansive dusk HDR drop: sustained sub + lush saw pad so impact/sub sidechain ducking breathes
          const prog = [
            [38, [62, 66, 69, 76]], // Dmaj9
            [33, [57, 64, 69, 73]], // A
            [35, [59, 62, 66, 74]], // Bm7
          ];
          const [subNote, padNotes] = prog[lb % prog.length];
          m.sub(t, subNote, b * 3.85, 0.28);
          m.pad(t, padNotes, b * 3.9, 0.115, 1850);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.4);
            m.hat(t + i * b + e, 0.085, i === 3);
          }
          m.clap(t + b * 1, 0.16);
          m.clap(t + b * 3, 0.19);
          m.piano(t, padNotes[3] + 12, b * 1.5, 0.085);
          break;
        }
        case "finale":
        default: {
          // Drums drop out completely — airy paper stillness with single luminous bell
          if (lb === 0) {
            m.pad(t, [62, 66, 69, 74], b * 3.9, 0.065, 920);
            m.piano(t, 62, b * 2.8, 0.11);
            m.piano(t + b * 0.5, 74, b * 2.4, 0.08);
            m.bell(t + b * 1.5, 81, 0.065, 2.5);
          } else {
            m.pad(t, [62, 69, 74], b * 3.2, 0.03, 680);
          }
          break;
        }
      }
    },
  },
};
