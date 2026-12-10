/**
 * AIPOCH Open-Science Sprint 2026 — 《别只交一份 PDF》
 * Full 5-scene deck (`19` beats, `157.2s`, 4 custom depth-aware physical transitions):
 *   s01-request -> crease-tear -> s02-vanishing -> dawn-beam -> s03-capsule
 *   -> shutter-blackout -> s04-honesty -> sheet-lift -> s05-sprint.
 */

import { mountDeck, createSynthAudio, DEFAULT_FONT_FACES } from "superslide";
import { SCORE } from "./score.js";
import { TRANSITIONS } from "./transitions.js";
import { s01Request } from "./scenes/s01-request.js";
import { s02Vanishing } from "./scenes/s02-vanishing.js";
import { s03Capsule } from "./scenes/s03-capsule.js";
import { s04Honesty } from "./scenes/s04-honesty.js";
import { s05Sprint } from "./scenes/s05-sprint.js";

const DECK_FONT_FACES = [
  ...DEFAULT_FONT_FACES,
  ["DeckCJK", "deck-cjk-sans.woff2", { weight: "100 900" }],
  ["DeckCJKSerif", "deck-cjk-serif.woff2", { weight: "200 900" }],
];

mountDeck({
  scenes: [s01Request, s02Vanishing, s03Capsule, s04Honesty, s05Sprint],
  transitions: TRANSITIONS,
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
  loadingText: "AIPOCH Open-Science Sprint 2026",
});
