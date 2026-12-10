# SuperSlide Cinema v3.3 Craft Standards & Anchored Rubric

These standards replace one-size-fits-all 3D diorama checklists with **medium-aware art direction**, **unified physical rendering**, and **anchored side-by-side visual evaluation**.

---

## 1. The Four Visual Medium Modes

Declare `medium` directly on each scene definition (`export const myScene = { id, medium, ... }`):

| `medium` | Visual Character | Craft Priority | Oracle Lighting Rule |
|---|---|---|---|
| **`"graphic"`** | Bold editorial / Swiss typography, crisp geometric primitives, color bars, kinetic data posters, massive clean breathing space | Type scale contrast, razor anti-aliasing, micro paper/ink tooth, decisive asymmetry, kinetic timing | Exempt from `FLAT_LIGHTING` when `dynamicRange ≥ 0.55` (high-key white or deep black graphic plates are encouraged!) |
| **`"tactile"`** | Close-up curved physical sheet, paper fold, glass plate, optical disc, woven/brushed object with real directional lighting & soft penumbra shadow | Fiber/anisotropic grain (`mAnisoGrain`), curved surface normal shading, crisp floating shadow layering, real perspective distortion | Standard key-vs-shadow range (`lumaStd ≥ 0.135`, `p05..p95 ≥ 0.42`) |
| **`"architectural"`** | Austere minimalist room, threshold, courtyard wall, monolith interior bathed in raking directional light | Extreme negative-space restraint, dramatic hard/soft sunlight shadow shapes, contact SSAO (`post.ao ≥ 0.45`), non-uniform material micro-roughness | Strong raking light ratio, crisp warm highlight vs. cool bounce shadow |
| **`"world"`** | Macro-to-planetary spectacle — thousands of instanced forms, vast ocean/terrain, volumetric raymarched cavity, deep-space monolith | True sense of awe and scale, silhouette intricacy (`createInstancedField` / `mergeGeometries` / raymarching), atmospheric perspective, specular richness, live reflection | High dynamic range, deep blacks or luminous aerial sky, zero grey overcast haze |

**Anti-Monotony Principle**: Alternate **density** (minimal breather ↔ dense intricacy) and **polarity** (high-key paper/daylight ↔ dramatic darkfield/dusk). Never stack 3+ consecutive mid-density, mid-tone 3/4-angle 3D dioramas (`MEDIUM_MONOTONY`).

---

## 2. Cinema v3.3 Unified Rendering Cookbooks

### A. Unified Shadow + SSAO + High-Density Instanced World (Zero Boilerplate)
```js
import * as THREE from "three";
import { GLSL_MATH, createInstancedField, seededRandom } from "superslide";

const stage = ctx.stage({
  fov: 34,
  near: 0.25,
  far: 240,
  ibl: "none", // stage.material() uses analytic _smEnvRadiance; skip PMREM baking
  shadow: { size: 2048, extent: 32, near: 1, far: 120, dir: [0.65, 0.36, -0.68], dist: 48, bias: 0.0007, radius: 2.0 },
  fog: { color: 0xc9d4df, density: 0.011 },
  samples: 4,
  aa: "fxaa",
});
stage.setLight({
  dir: [0.65, 0.36, -0.68],
  color: [1.0, 0.88, 0.72],
  intensity: 3.1,
  sky: [0.36, 0.50, 0.72],
  ground: [0.28, 0.23, 0.19],
  rim: [0.95, 0.80, 0.62],
});

const uReveal = { value: 0 };
const DISPLACE_GLSL = `
  vInst = aInstA;
  float rise = clamp((uReveal - aInstA.w * 0.55) / 0.45, 0.0, 1.0);
  pos.y *= mix(0.05, 1.0, rise * rise * (3.0 - 2.0 * rise));
`;

const mat = stage.material({
  instanced: true,
  attributes: "in vec4 aInstA;",
  varyings: "out vec4 vInst;",
  extraFrag: GLSL_MATH,
  uniforms: { uReveal },
  displace: DISPLACE_GLSL,
  surface: `
    float grain = mTriplanarFbm(vWorld, vNormal, 0.45);
    float fine = mNoise3(vWorld * 5.2);
    s.albedo = mix(vec3(0.68, 0.69, 0.72), vec3(0.88, 0.85, 0.80), vInst.x) * (0.86 + grain * 0.24 + (fine - 0.5) * 0.06);
    s.roughness = clamp(0.46 + (grain - 0.5) * 0.28, 0.18, 0.92);
    s.metallic = step(0.88, vInst.y) * 0.65;
    s.normal = mPerturbNormal3(vWorld, vNormal, 2.4, 0.08);
    s.ao = smoothstep(0.0, 1.8, vWorld.y) * 0.55 + 0.45;
  `,
});

// Vertex-displaced instanced meshes must write matching depth in BOTH shadow & camera depth passes:
const cityDepthMat = new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3,
  uniforms: { uReveal },
  vertexShader: `precision highp float;
    in vec3 position; in mat4 instanceMatrix; in vec4 aInstA;
    uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
    uniform float uReveal;
    out vec4 vInst;
    void main() {
      vec3 pos = position;
      ${DISPLACE_GLSL}
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
    }`,
  fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
});

const rng = seededRandom(17);
const unit = new THREE.BoxGeometry(1, 1, 1);
unit.translate(0, 0.5, 0);
const city = createInstancedField(unit, mat, 1800, (i, c, api) => {
  const x = (rng() - 0.5) * 84;
  const z = (rng() - 0.5) * 84;
  api.pos(x, 0, z).scale(0.6 + rng() * 1.6, 0.8 + Math.pow(rng(), 2.8) * 14, 0.6 + rng() * 1.6).attr("aInstA", c, rng(), rng(), 0, rng());
});
city.userData.customDepth = true;
stage.add(city);

// Inside render(out, s):
const drawCityDepth = (targetRt, cam) => {
  const prev = city.material;
  city.material = cityDepthMat;
  try {
    ctx.gfx.draw(city, cam, targetRt, { clear: false, clearDepth: false });
  } finally {
    city.material = prev;
  }
};
stage.render(out, s, {
  bgPass: skyPass,
  onCustomDepth: drawCityDepth,
  post: { ao: 0.62, aoRadius: 1.4, aoBias: 0.07, exposure: 1.04, bloom: 0.24, threshold: 0.96, halation: 0.28, tone: "agx", aa: "fxaa", contrast: 1.08, vignette: 0.18, grain: 0.016 },
});
```

### B. Live-World 3D Crossing Transition (`createLiveTransition`)
```js
// transitions.js
import { createLiveTransition } from "superslide";
export const enterAperture = createLiveTransition({ dur: 1.65, linked: true, host: "A", handoffStart: 0.985 });

// Inside outgoing Scene A render(out, s):
// Bind `s.liveTarget` (live rendered texture of Scene B!) onto the real 3D window/frame/sheet inside Scene A,
// and drive Scene A's camera toward that 3D opening using `s.transP` (0 -> 1) until it fills the viewport cleanly.
```

### C. Depth-Layer Peel Transition (`createDepthTransition`)
```js
import { createDepthTransition } from "superslide";
export const depthThreshold = createDepthTransition({
  dur: 1.5,
  linked: true,
  frag: `
    void main() {
      float zA = depthNormA(vUv);
      float k = p * p * (3.0 - 2.0 * p);
      vec2 uvA = (vUv - 0.5) * mix(1.0, 0.82, k * (1.0 - zA)) + 0.5;
      float edge = smoothstep(k - 0.035, k + 0.015, zA);
      vec3 col = mix(texture(tB, vUv).rgb, texture(tA, clamp(uvA, 0.0, 1.0)).rgb, edge);
      float rim = exp(-pow((zA - k) * 34.0, 2.0)) * sin(p * 3.14159) * 0.45;
      o = vec4(col + vec3(0.95, 0.86, 0.72) * rim, 1.0);
    }
  `,
});
```

---

## 3. Automated Oracle Checks (`cli/oracle.js`)

| Code | What It Catches | Gate Action |
|---|---|---|
| `STATIC_WALLPAPER` | Tiny uniform camera drift with `endToEndDiff < 0.085` and 4×4 `peakCellDiff < 0.17` | Redesign temporal arc in Stage 2/3 (`--previz` if blocking) |
| `MEDIUM_MONOTONY` | 3+ consecutive scenes locked in identical `(medium, polarity, quietRatio)` bucket | Re-sequence polarity, breathing room, or visual medium |
| `FLAT_LIGHTING` | Low-contrast overcast frame (`lumaStd < 0.135` or `p05..p95 < 0.42`; exempts crisp `medium: "graphic"` with `dynamicRange ≥ 0.55`) | Increase raking key/shadow split & tone curve |
| `PALETTE_MONOTONY` | 3+ consecutive chromatic scenes within `40°` hue and `0.25` luma | Shift light temperature / spectral polarity |
| `FLAT_GHOST_TRANSITION` | At `p = 0.50`, `> 36%` of changed pixels (`> 58%` for `createLiveTransition`) sit on a flat linear crossfade band between A and B | Switch to `createLiveTransition`, `createSurfaceTransition`, crisp `createDepthTransition`, or hard-occluded 3D carrier |
| `SHALLOW_DEPTH_WIPE` | `createDepthTransition` barely reacts to scene depth at `p = 0.50` (`depthEffectDiff < 0.025`, skipped when neither side publishes depth) | Make linear depth genuinely partition foreground/background silhouettes, or switch to `createSurfaceTransition` / `createLiveTransition` / `portal-in` / `portal-out` |
| `DECLARED_PORTAL_UNWIRED` | Scene declares `narrative.continuity: "portal"` without a valid 3D `portal` quad, `createLiveTransition`, `carry()` anchor, or meaningful depth separation | Wire a real spatial crossing or update `narrative.continuity` to `object`, `axis`, or `rhyme` |
| `SEAM_POP_IN / OUT` | Discontinuity `> 0.14` at transition entry (`0.02`) or exit (`0.98`) | Hard FAIL in `--strict` mode; align exit/enter states |
| `PROSE_OVERLOAD / FLAT_TYPE_SCALE / PPT_SPLIT_MONOTONY` | Slide prose (`> 65` non-space chars excluding short `≤ 10`-char numeric/unit axis ticks, or `≥ 4` lines), weak headline hierarchy (`< 2.2×`), repeated left-column split | Trim copy to `notes[]` and sharpen type hierarchy |
| `Rhythm [WARN]` (`beatCV < 0.25`) | Uniform beat pacing across a scene's `dur + hold` intervals (default `hold = 2s`) | Vary tension/reveal/release durations so `beatCV ≥ 0.25` |
| `small-text` (`px < 20`) | Any visible 2D `Overlay` or 3D `worldText` glyph rendered below `20px` virtual em-height (`< 14px` fails `--strict`) | Keep micro-labels & ticks `≥ 20px` |
| `UNIFORM_TWO_BEAT / FLAT_BEAT_COUNT / MISSING_NOTES / DURATION_RANGE_NARROW` | Structural narrative warnings emitted by `cli/script-sheet.js` on decks with `≥ 4` scenes (e.g., every scene stuck at `≤ 2` beats, missing `notes[]`, narrow beat duration ratio) | Expand key proof scenes to 3–4 escalating beats, vary pacing, populate non-redundant `notes[]` (see [narrative.md](narrative.md)) |
| `3D CanvasTexture calls > 8` *(advisory)* | Excessive 3D `CanvasTexture` / `createSurfaceTexture` count across scenes reported by `cli/script-sheet.js` & `verify` | Replace 3D signboard decals/architecture cards with pure GLSL/geometry + clean 2D overlay text (`VETO-PLAQUE`) |

> **Paired Narrative Gate**: Visual craft scores alone do not ship a deck. Stage 4 pairs the 5 visual vetoes / 7 visual axes below with the **5 narrative vetoes / 5 narrative axes** in [references/narrative.md](narrative.md), graded against `decks/<name>/plan.md` (or legacy `brief.md`) and `.superslide-verify/script-sheet.md` (checking Section 1 standalone bare-screen clarity as well).

---

## 4. Anchored Pairwise Blind Visual Critic Rubric

Unanchored VLM grading suffers from "no bugs = 8.4/10" inflation. The Blind Critic **MUST**:
1. Inspect **zero `.js` source files**.
2. Read the candidate deck's `scene-*.png`, `scene-*-evo.png` (2×2 high-res 640×360/cell motion quad), `trans-*.png`, `seam-*-strip.png`, a **200% zoomed silhouette/text crop**, and `verify-report.json`.
3. Compare each scene **side-by-side** against a **9.5/10 Craft Quality Anchor** for the same medium (evaluating **visual finish, lighting realism, geometric density, typography restraint, and scale drama ONLY** — never rewarding or demanding topic/layout similarity!). When reference thumbnails are extracted for local benchmarking, map:
   - `graphic` → high-contrast Swiss wordmark / bold editorial print anchor
   - `tactile` → curved 3D tactile printed sheet with soft cast penumbra anchor
   - `architectural` → austere sunlit interior with dappled directional light & crisp linework anchor
   - `world` → vast sunlit monolith/cityscape, nocturnal orbital lightfield, ocean specular sunset, or volumetric raymarched cavity anchor
4. Explicitly write **"Gap vs. 9.5 Anchor"** for every scene *before* assigning numbers. Score relative to the anchor (`9.5` = indistinguishable theater/keynote mastery; `8.2` = genuinely approaches anchor bar with minor polish headroom; `6.5` = clean competent WebGL/indie-game look; `≤ 5.0` = primitive mockup / PPT slide).

### Five Hard Auto-FAIL Craft Vetoes (ANY single hit = immediate `Verdict: FAIL`)
1. **`VETO-TOY` · Toy / Primitive-Stacking / Repetitive Grid**: Recognizable loose basic shapes stacked as architecture/props, uniform rule-drawn procedural brick/tile seam lines, flat painted windows lacking depth/density, or simplistic lathe/sphere humanoid chess-piece figurines.
2. **`VETO-PLAQUE` · Paste-On Signage / 3D Flowchart Boxes / Generic Subtitle Chrome**: Large rectangular signage boxes or arrays of beveled 3D boxes stamped with text labels / architecture flowcharts (even with clean materials), repetitive `01 · TAG` headers, or monotonous corner-pasted subtitle typography with unrefined fallback fonts.
3. **`VETO-WALLPAPER` · Static Wallpaper Evolution**: Across the 2×2 high-res `scene-*-evo.png` quad, the world looks nearly identical from start to finish (merely nudging the camera a few percent) with no dramatic structural, optical, scale, or kinetic event.
4. **`VETO-FLAT-TRANS` · Flat 2D Ghost / Soft-Mask Transition**: Mid-transition frames (`trans-*.png` / `seam-*-strip.png`) read as blurry double-exposure crossfades, feathered circular alpha holes, or flat 2D screen slices rather than crisp depth-layered peeling, occlusion, or live 3D entity handoff.
5. **`VETO-ARTIFACT` · Technical or Legibility Defect**: Visible aliasing/jaggies (including in 200% crop), z-fighting, geometry clipping, blown-out clipped glare masking text, floating detached objects lacking contact shadow/AO, or garbled/overlapping glyphs.

### Seven Anchored Axes (`0` vetoes, EVERY axis `≥ 8.0 / 10`, Deck Mean `≥ 8.2 / 10` vs. 9.5 Anchor)
1. **Material & Optical Credibility** (micro-roughness non-uniformity, contact shadow/SSAO grounding, believable specular/reflections/translucency — zero CG plastic)
2. **Geometric Fidelity & Silhouette Complexity** (appropriate to medium: razor precision for `graphic`/`tactile`, intricate high-density detail or seamless continuous shaders for `world`)
3. **Scale, Depth & Lighting Drama** (awe-inspiring scale contrast or austere lighting poetry; decisive warm/cool & light/dark structure)
4. **Art Direction & Editorial Restraint** (single unmistakable visual thesis, courageous negative space, zero filler clutter, genuine medium contrast across the deck)
5. **Typography & Information Craft** (confident font choice/pairing, hierarchy, kerning/alignment, native integration or kinetic data presence)
6. **Motion Drama & Temporal Evolution** (irreversible physical/visual transformation readable across `scene-*-evo.png`, calm final reading hold)
7. **Transition Craft & One-Take Continuity** *(multi-scene review)* (crisp depth separation or live 3D carrier crossing, zero mid-frame mushy ghosting, seamless entry/exit seams)
