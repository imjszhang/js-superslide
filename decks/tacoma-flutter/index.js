import { mountDeck } from "superslide";
import { s01Collapse } from "./scenes/s01-collapse.js";
import { s02Myth } from "./scenes/s02-myth.js";
import { s03Mismatch } from "./scenes/s03-mismatch.js";
import { s04Flutter } from "./scenes/s04-flutter.js";
import { s05Redesign } from "./scenes/s05-redesign.js";
import { transitions } from "./transitions.js";
import { makeAudio } from "./score.js";

mountDeck({
  scenes: [s01Collapse, s02Myth, s03Mismatch, s04Flutter, s05Redesign],
  transitions,
  makeAudio,
  hud: "auto",
  loadingText: "Preparing Tacoma Narrows Bridge model",
});
