import { createSynthAudio, mountDeck } from "superslide";
import { s03Dish } from "./s03-dish.js";
import { PHYSARUM_SCORE } from "./score.js";

mountDeck({
  scenes: [s03Dish],
  transitions: {},
  hud: "auto",
  loadingText: "Culturing Physarum plate",
  makeAudio: () =>
    createSynthAudio({
      score: PHYSARUM_SCORE,
      masterGain: 0.72,
      musicGain: 0.34,
    }),
});
