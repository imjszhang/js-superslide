/**
 * Built-in GPU Transition Library (all 10 transitions from SuperSlide).
 */

import { fade } from "./fade.js";
import { portalIn, portalOut } from "./portal.js";
import { fold } from "./fold.js";
import { wash } from "./wash.js";
import { flaps } from "./flaps.js";
import { slam } from "./slam.js";
import { daybreak } from "./daybreak.js";
import { line } from "./line.js";
import { tear } from "./tear.js";

export {
  fade,
  portalIn,
  portalOut,
  fold,
  wash,
  flaps,
  slam,
  daybreak,
  line,
  tear,
};

export * from "./helpers.js";

export const BUILTIN_TRANSITIONS = {
  fade,
  "portal-in": portalIn,
  "portal-out": portalOut,
  fold,
  wash,
  flaps,
  slam,
  daybreak,
  line,
  tear,
};
