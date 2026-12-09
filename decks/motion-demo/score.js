/**
 * Continuous 118 BPM procedural score for `decks/motion-demo`.
 * Designed to pair with sidechain ducking (`impact`/`sub`) and high-passed UI clicks.
 */

export const SCORE = {
  bpm: 118,
  continuous: true,
  continuousCue: "master",
  cues: {
    master(m, bar, t, b, meta = {}) {
      const id = meta.sceneId || "opening";
      const lb = meta.localBar ?? bar;
      const e = b * 0.5;

      switch (id) {
        case "opening": {
          // Sparse editorial pulse with warm low pad
          const prog = [
            [62, [57, 62, 69]],
            [64, [57, 64, 69]],
          ][lb % 2];
          m.pad(t, prog[1], b * 3.8, 0.08, 950);
          m.piano(t, prog[0], b * 1.4, 0.12);
          m.piano(t + b * 2.5, prog[0] + 7, b * 1.1, 0.08);
          break;
        }
        case "chase": {
          // Crisp rhythmic plucks + light kick/hat groove
          const chord = [
            [38, [62, 66, 69, 74]],
            [36, [60, 64, 67, 72]],
          ][lb % 2];
          m.bass(t, chord[0] + 12, b * 1.8, 0.18);
          m.bass(t + b * 2, chord[0] + 12, b * 1.8, 0.16);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.34);
            m.hat(t + i * b + e, 0.07, false);
            m.pluck(t + i * b, chord[1][i], 0.32, 0.12, 2200);
          }
          break;
        }
        case "camera": {
          // Deep sub + sustained pad so sidechain ducking on impact/sub is unmistakable
          const prog = [
            [38, [62, 69, 74, 78]],
            [33, [57, 64, 69, 73]],
          ][lb % 2];
          m.sub(t, prog[0], b * 3.8, 0.28);
          m.pad(t, prog[1], b * 3.9, 0.11, 1600);
          for (let i = 0; i < 4; i++) {
            m.kick(t + i * b, 0.38);
            m.hat(t + i * b + e, 0.09, i === 3);
          }
          break;
        }
        case "resolve":
        default: {
          // Calm open resolve
          m.pad(t, [62, 66, 69, 74], b * 3.9, 0.07, 1000);
          m.piano(t, 69, b * 2.2, 0.10);
          m.bell(t + b * 2, 74, 0.07, 2.0);
          break;
        }
      }
    },
  },
};
