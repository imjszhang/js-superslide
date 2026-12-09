import { mountDeck, createSynthAudio } from "superslide";
import { intro } from "./scenes/intro.js";
import { typography } from "./scenes/typography.js";
import { orbit } from "./scenes/orbit.js";
import { horizon } from "./scenes/horizon.js";
import { compare } from "./scenes/compare.js";
import { gallery } from "./scenes/gallery.js";
import { finale } from "./scenes/finale.js";

mountDeck({
  scenes: [intro, typography, orbit, horizon, compare, gallery, finale],
  makeAudio: () => createSynthAudio(),
  loadingText: "Opening SuperSlide Showcase",
});
