/**
 * AIPOCH Open-Science Sprint 2026 — Stage 2 Hero Scene Slice (`capsule`)
 * Single-scene visual benchmark prior to completing the remaining 4 scenes.
 */

import { mountDeck, createSynthAudio, DEFAULT_FONT_FACES } from "superslide";
import { SCORE } from "./score.js";
import { s03Capsule } from "./scenes/s03-capsule.js";

const DECK_FONT_FACES = [
  ...DEFAULT_FONT_FACES,
  ["DeckCJK", "deck-cjk-sans.woff2", { weight: "100 900" }],
  ["DeckCJKSerif", "deck-cjk-serif.woff2", { weight: "200 900" }],
];

mountDeck({
  scenes: [s03Capsule],
  transitions: [],
  fonts: { faces: DECK_FONT_FACES },
  hud: {
    color: "auto",
    lightColor: "#f2efe8",
    darkColor: "#17191c",
    threshold: 0.45,
    font: "monoMed",
    alpha: 0.72,
  },
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.72,
      musicGain: 0.34,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  loadingText: "AIPOCH Open-Science · .science Capsule",
});
