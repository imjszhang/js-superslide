import { mountDeck, createSynthAudio } from "superslide";
import { SCORE } from "./score.js";
import { hookScene } from "./scenes/s01-hook.js";
import { engineScene } from "./scenes/s02-engine.js";
import { stageScene } from "./scenes/s03-stage.js";
import { finaleScene } from "./scenes/s04-finale.js";

mountDeck({
  scenes: [hookScene, engineScene, stageScene, finaleScene],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.72,
      musicGain: 0.34,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  hud: false,
  loadingText: "Opening js-superslide",
});
