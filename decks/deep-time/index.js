/**
 * Deep Time — Cinema v2 3-Scene Benchmark Slice (`decks/deep-time`)
 * - s01-axis   (`graphic`): Swiss archival shutter poster + rolling geological odometer
 * - s02-strata (`world`):   3,200 shadowed hexagonal basalt columns + planar mirror caldera + volumetric sun shafts
 * - s03-fold   (`tactile`): 120x72 undulating cotton-rag topographic contour folio matching Scene 2's exact heightfield
 */

import { mountDeck, createSynthAudio } from "superslide";
import { DEEP_TIME_TRANSITIONS } from "./transitions.js";
import { SCORE } from "./score.js";
import { s01Axis } from "./scenes/s01-axis.js";
import { s02Strata } from "./scenes/s02-strata.js";
import { s03Fold } from "./scenes/s03-fold.js";

mountDeck({
  scenes: [s01Axis, s02Strata, s03Fold],
  transitions: DEEP_TIME_TRANSITIONS,
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,
      masterGain: 0.72,
      musicGain: 0.30,
      ducking: true,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    }),
  loadingText: "Calibrating Deep Time",
});
