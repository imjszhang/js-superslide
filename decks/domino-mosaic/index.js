import { mountDeck, createSynthAudio } from "superslide";
import { SCORE } from "./score.js";
import { dominoMosaicScene } from "./scene.js";

mountDeck({
  scenes: [dominoMosaicScene],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.76,
      musicGain: 0.40,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.85,
    }),
  hud: false,
  loadingText: "Stacking 10,048 ceramic tiles",
});
