/**
 * SuperSlide Engine — Public API Barrel
 */

export * from "./math.js";
export * from "./motion.js";
export * from "./glsl.js";
export * from "./geo.js";
export * from "./fonts.js";
export { createGfx } from "./gfx.js";
export { createStage } from "./stage.js";
export { createTypography } from "./text.js";
export { createViewport, Overlay } from "./viewport.js";
export {
  Rect,
  SelectBox,
  FocusMarker,
  SELECT_COLOR,
  projectRect,
  createCanvasTexture,
  createSurfaceTexture,
  drawEngravedText,
  drawRollingCounter,
  drawScaleRuler,
  createTextSDF,
} from "./primitives.js";
export { createDeck } from "./deck.js";
export { attachPresenterUI } from "./ui.js";
export { mountDeck } from "./boot.js";
export * from "./transitions/index.js";
export * from "./audio/index.js";
export * from "./recipes/index.js";
