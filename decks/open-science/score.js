/**
 * Minimalist chamber acoustic-glass score for `open-science` (88 BPM, D-Lydian / Dadd9).
 */

const CHORDS = [
  [50, 57, 64, 66], // Dadd9
  [47, 54, 62, 66], // Bm7
  [43, 50, 59, 64], // Gmaj7(add6)
  [45, 52, 57, 64], // Asus4
];

const ARPS = [
  [62, 66, 69, 76],
  [62, 66, 71, 74],
  [59, 64, 67, 74],
  [61, 64, 69, 73],
];

export const SCORE = {
  bpm: 88,
  defaultCue: "lens",
  map: {
    lens: "lens",
    slits: "slits",
    culture: "culture",
    lattice: "lattice",
    scale: "scale",
    light: "light",
  },
  cues: {
    lens(m, bar, t, b) {
      const chord = CHORDS[bar % 4];
      const arp = ARPS[bar % 4];
      m.pad(t, chord, b * 4, 0.048, 1050);
      m.piano(t, chord[0] + 12, b * 2.4, 0.15);
      m.piano(t + b * 2, arp[1], b * 1.8, 0.12);
      if (bar % 2 === 1) m.bell(t + b * 3, arp[3], 0.06, 2.4);
    },

    slits(m, bar, t, b) {
      const arp = ARPS[bar % 4];
      m.drone(t, 38, b * 4, 0.052, 480);
      for (let i = 0; i < 4; i++) {
        m.pluck(t + b * i, arp[i], 0.42, 0.11, 1850);
      }
    },

    culture(m, bar, t, b) {
      const chord = CHORDS[bar % 4];
      const arp = ARPS[bar % 4];
      m.pad(t, chord, b * 4, 0.055, 1300);
      m.sub(t, chord[0] - 12, b * 2.2, 0.16);
      for (let i = 0; i < 8; i++) {
        const note = arp[i % 4] + (i >= 4 ? 12 : 0);
        m.pluck(t + b * 0.5 * i, note, 0.34, i % 2 === 0 ? 0.12 : 0.075, 2250);
      }
    },

    lattice(m, bar, t, b) {
      const chord = CHORDS[bar % 4];
      const arp = ARPS[bar % 4];
      m.pad(t, chord, b * 4, 0.062, 1550);
      m.sub(t, chord[0] - 12, b * 3.5, 0.19);
      m.piano(t, chord[1], b * 1.8, 0.15);
      m.piano(t + b * 1.5, arp[2], b * 1.5, 0.13);
      m.bell(t + b * 2, arp[3], 0.072, 2.8);
      m.pluck(t + b * 3, arp[0] + 12, 0.5, 0.11, 2550);
    },

    scale(m, bar, t, b) {
      const chord = CHORDS[bar % 4];
      const arp = ARPS[bar % 4];
      m.pad(t, chord, b * 4, 0.05, 1200);
      m.piano(t, chord[0] + 12, b * 2.4, 0.16);
      m.marimba(t + b, arp[1], 0.12);
      m.marimba(t + b * 2.5, arp[2], 0.1);
    },

    light(m, bar, t, b) {
      const chord = CHORDS[0];
      m.pad(t, chord, b * 4, 0.052, 1180);
      m.piano(t, 50, b * 3.4, 0.16);
      m.piano(t + b * 1.5, 66, b * 2.5, 0.12);
      if (bar % 2 === 0) m.bell(t + b * 2.5, 74, 0.065, 3.2);
    },
  },
};
