/**
 * Built-in GPU Transition Library (13 transitions: 10 spatial + 3 carry).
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
import {
  morphRect,
  zoomThrough,
  iris,
  resolveCarryRect,
  carryFromText,
  maxCornerDistance,
} from "./carry.js";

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
  morphRect,
  zoomThrough,
  iris,
  resolveCarryRect,
  carryFromText,
  maxCornerDistance,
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
  "morph-rect": morphRect,
  "zoom-through": zoomThrough,
  iris,
};
