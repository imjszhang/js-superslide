/**
 * Layer 2 — Agent-friendly recipes, themes, and helpers.
 */

export { THEMES, resolveTheme } from "./themes.js";
export { createEdgeTrigger, createBackdropPass } from "./helpers.js";
export {
  createTitleScene,
  createStatementScene,
  createSplitScene,
  createGalleryScene,
} from "./layouts.js";
export {
  deriveSurfacePalette,
  formatMetricValue,
  computeGridRects,
  computeTimelineRects,
  createMetricScene,
  createTimelineScene,
  createGridScene,
  createSpotlightScene,
} from "./present.js";
