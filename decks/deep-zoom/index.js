import { mountDeck, createSynthAudio } from "superslide";
import { SCORE } from "./score.js";
import { deepZoomScene } from "./scene.js";

mountDeck({
  scenes: [deepZoomScene],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.76,
      musicGain: 0.42,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.85,
    }),
  hud: false,
  loadingText: "Indexing 320x float64 scale pyramid",
});
