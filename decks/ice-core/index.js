import { mountDeck } from "superslide";
import { s02BubbleSeal } from "./scenes/s02-bubble-seal.js";
import { makeIceCoreAudio } from "./score.js";

// Stage 2 Hero Slice: mount flagship 4-beat optical scene (`bubble-seal`) standalone before authoring remaining scenes.
mountDeck({
  scenes: [s02BubbleSeal],
  transitions: {},
  makeAudio: makeIceCoreAudio,
  hud: "auto",
  loadingText: "Drilling to EPICA Dome C",
});
