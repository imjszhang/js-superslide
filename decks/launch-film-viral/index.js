import { mountDeck, createSynthAudio } from "superslide";
import { SCORE } from "./score.js";
import { viralLaunchScene } from "./scene.js";

mountDeck({
  scenes: [viralLaunchScene],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.76,
      musicGain: 0.44,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  hud: false,
  loadingText: "Opening js-superslide",
});
