import * as THREE from "three";

/**
 * Shared visual tokens & procedural micro-geometry helpers for
 * AIPOCH Open-Science Sprint 2026 (`《别只交一份 PDF》`).
 * Palette derived directly from official `assets/aipoch-icon.png`.
 */
export const PALETTE = {
  // Archival cotton paper studio (S01, S05, S07)
  paper: "#f2efe8",
  paperWarm: "#e7e1d5",
  paperHex: 0xf2efe8,
  ink: "#17191c",
  inkSoft: "#3c4149",
  inkMuted: "#686e78",
  inkRule: "rgba(23, 25, 28, 0.16)",

  // Travertine architectural plaza (S03)
  stone: "#dcd6cb",
  stoneHex: 0xdcd6cb,

  // Matte obsidian & carbon hardware stages (S02, S04, S06)
  obsidian: "#0a0d12",
  obsidianHex: 0x0a0d12,
  slate: "#141922",
  slateHex: 0x141922,
  lightInk: "#f3f0e9",
  lightSoft: "#c5cbd4",
  lightMuted: "#848d9b",

  // Functional accent semantics (strictly meaningful, never filler neon)
  vermilion: "#c93e25",
  vermilionBright: "#e4573d",
  vermilionHex: 0xc93e25,
  amber: "#e8a043",
  amberHex: 0xe8a043,
  teal: "#27c2ad",
  tealDeep: "#147b6e",
  tealHex: 0x27c2ad,
};

/**
 * Chamfered rectangular prism geometry (centered in X/Z, resting on Y = 0 if anchorBottom).
 * Produces smooth angled specular rims that pair cleanly with stage.material({ specularAA }).
 */
export function createBeveledBoxGeo(w = 1, h = 1, d = 1, bevel = 0.06, anchorBottom = true) {
  const b = Math.min(bevel, w * 0.28, d * 0.28, h * 0.28);
  const hw = w * 0.5 - b;
  const hd = d * 0.5 - b;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd - b);
  shape.lineTo(hw, -hd - b);
  shape.lineTo(hw + b, -hd);
  shape.lineTo(hw + b, hd);
  shape.lineTo(hw, hd + b);
  shape.lineTo(-hw, hd + b);
  shape.lineTo(-hw - b, hd);
  shape.lineTo(-hw - b, -hd);
  shape.closePath();

  const depth = Math.max(0.004, h - b * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const cy = anchorBottom ? -bb.min.y : -(bb.min.y + bb.max.y) * 0.5;
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, cy, -(bb.min.z + bb.max.z) * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Load an image from `window.__ASSETS` (offline bundle) or `assets/<name>` (dev server).
 */
export function loadDeckImage(name) {
  const inlined = typeof window !== "undefined" && window.__ASSETS && window.__ASSETS[name];
  const src = inlined || `assets/${name}`;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Crisp upward editorial rise per-line / per-word with subtle focus settle.
 */
export function editorialRise(dist = 22, blurPx = 4.5) {
  return (g, out, { ei, eo, tin }) => {
    out.dy = (1 - ei) * dist - eo * (dist * 0.65);
    out.blur = (1 - ei) * blurPx + eo * (blurPx * 0.8);
    out.alpha = Math.min(1, tin * 2.1) * (1 - eo);
  };
}

/**
 * Clean zero-blur snap reveal for monospaced annotations and data footnotes.
 */
export function crispFade(dist = 10) {
  return (g, out, { ei, eo, tin }) => {
    out.dy = (1 - ei) * dist - eo * (dist * 0.5);
    out.alpha = Math.min(1, tin * 2.5) * (1 - eo);
  };
}

/**
 * Helper: rounded rectangle path on a 2D canvas context.
 */
export function roundRectPath(c, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rad);
  c.lineTo(x, y + rad);
  c.quadraticCurveTo(x, y, x + rad, y);
  c.closePath();
}

/**
 * Helper: beat-active visibility curve in [0, 1] (`inSec` attack on `beatStart`,
 * smoothly exits on `beatEnd` across `outSec`).
 */
export function beatSpan(s, beatStart, beatEnd, inSec = 0.85, outSec = 0.45, inDelay = 0.08) {
  const aIn =
    s.beat < beatStart
      ? 0
      : s.beat > beatStart
        ? 1
        : Math.max(0, Math.min(1, (s.at(beatStart) - inDelay) / Math.max(0.01, inSec)));
  const eIn = 1 - Math.pow(1 - aIn, 3);
  if (beatEnd === null || beatEnd === undefined) {
    const exit = s.exit ? Math.max(0, Math.min(1, s.exit * 4.2)) : 0;
    return { v: eIn * (1 - exit), enter: eIn, exit };
  }
  const aOut =
    s.beat < beatEnd
      ? 0
      : s.beat > beatEnd
        ? 1
        : Math.max(0, Math.min(1, s.at(beatEnd) / Math.max(0.01, outSec)));
  const eOut = aOut * aOut * (3 - 2 * aOut);
  const sceneExit = s.exit ? Math.max(0, Math.min(1, s.exit * 4.2)) : 0;
  const exit = Math.max(eOut, sceneExit);
  return { v: eIn * (1 - exit), enter: eIn, exit };
}

/**
 * Shared warm archival cotton-paper procedural GLSL helper (used in S01, S05, S07
 * for seamless tactile material continuity across light-polarity bookends).
 */
export const GLSL_PAPER_STOCK = `
vec3 samplePaperStock(vec2 uv, float asp, vec3 baseLin) {
  vec2 p = uv * vec2(asp, 1.0);
  float tooth = mAnisoGrain(p * 18.0, vec2(2.4, 1.0), 0.25) - 0.5;
  float fiber = mFbm2(p * 42.0, 3) - 0.5;
  float macro = mFbm2(p * 3.2 + vec2(1.7, -0.9), 3) - 0.5;
  vec2 d = (uv - vec2(0.46, 0.54)) * vec2(asp * 0.72, 1.0);
  float raking = 1.0 + (0.5 - uv.x) * 0.055 + (uv.y - 0.5) * 0.04 - dot(d, d) * 0.085;
  return baseLin * (raking + macro * 0.026 + tooth * 0.022 + fiber * 0.015);
}
`;
