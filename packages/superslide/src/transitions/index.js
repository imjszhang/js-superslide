/**
 * Built-in Neutral GPU Transition Library (6 spatial primitives + custom transition factories).
 */

import { fade } from "./fade.js";
import { portalIn, portalOut } from "./portal.js";
import {
  morphRect,
  zoomThrough,
  iris,
  resolveCarryRect,
  carryFromText,
  maxCornerDistance,
} from "./carry.js";
import { createShaderTransition, createCompositeTransition } from "./custom.js";
import { createSurfaceTransition } from "./surface.js";
import { createDepthTransition, createLiveTransition } from "./depth.js";

export {
  fade,
  portalIn,
  portalOut,
  morphRect,
  zoomThrough,
  iris,
  resolveCarryRect,
  carryFromText,
  maxCornerDistance,
  createShaderTransition,
  createCompositeTransition,
  createSurfaceTransition,
  createDepthTransition,
  createLiveTransition,
};

export * from "./helpers.js";

export const BUILTIN_TRANSITIONS = {
  fade,
  "portal-in": portalIn,
  "portal-out": portalOut,
  "morph-rect": morphRect,
  "zoom-through": zoomThrough,
  iris,
};
