/**
 * Open Science — 可透视的科学 (`decks/open-science`)
 *
 * 100% Full-Bleed One-Take Optical Specimen Cinema:
 * - Darkfield Immersion Microscopy (Scenes 01-04) -> Sunlit Archival Cotton-Vellum (Scenes 05-06)
 * - Lit & Shadowed 3D Surface Transitions: `glass-peel`, `lens-plunge`, `prism-louvre`, `vellum-turn`
 *   plus 3D camera-matched `portal-in` continuity.
 */

import { mountDeck, createSynthAudio } from "superslide";
import { OPEN_SCIENCE_TRANSITIONS } from "./transitions.js";
import { SCORE } from "./score.js";
import { s01Lens } from "./scenes/s01-lens.js";
import { s02Slits } from "./scenes/s02-slits.js";
import { s03Culture } from "./scenes/s03-culture.js";
import { s04Lattice } from "./scenes/s04-lattice.js";
import { s05Scale } from "./scenes/s05-scale.js";
import { s06Light } from "./scenes/s06-light.js";

mountDeck({
  scenes: [
    s01Lens,
    s02Slits,
    s03Culture,
    s04Lattice,
    s05Scale,
    s06Light,
  ],
  transitions: OPEN_SCIENCE_TRANSITIONS,
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.72,
      musicGain: 0.32,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  loadingText: "Calibrating Optical Specimen Bench",
});
