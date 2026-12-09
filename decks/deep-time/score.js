export const SCORE = {
  bpm: 74,
  bars: 8,
  loop: true,
  rootMidi: 45, // A2 warm austere tonal anchor
  chords: [
    [0, 7, 12, 19],
    [0, 7, 14, 19],
    [-4, 3, 7, 14],
    [-2, 5, 9, 16],
  ],
  pad: { gain: 0.24, cutoff: 760, warmth: 0.72 },
  pulse: { gain: 0.08, subdiv: 2, decay: 0.14 },
  shimmer: { gain: 0.05 },
};
