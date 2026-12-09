import { mountDeck, createSynthAudio } from "superslide";
import { SCORE } from "./score.js";
import { opening } from "./scenes/s01-opening.js";
import { chaseScene } from "./scenes/s02-chase.js";
import { cameraScene } from "./scenes/s03-camera.js";
import { resolve } from "./scenes/s04-resolve.js";

mountDeck({
  scenes: [opening, chaseScene, cameraScene, resolve],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.72,
      musicGain: 0.34,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  hud: { color: "#9eb2d4", font: "monoMed", alpha: 0.75 },
  loadingText: "Preparing Motion & Audio Craft Demo",
});
