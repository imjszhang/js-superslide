---
name: superslide-author
description: Author, visually verify, and build cinema-grade GPU single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide (Cinema v2)

Use this workflow to build **original, cinema-grade, zero-dependency single-file HTML presentations** with `js-superslide`.
Read [references/craft.md](references/craft.md) for the **4 Visual Medium Modes**, unified rendering cookbooks (`stage.shadow`, `stage.material()`, `stage.reflection()`, `post.ao`, `GLSL_MATH`, `geo.js`, `createDepthTransition`, `createLiveTransition`), and the **Anchored Pairwise Blind Visual Critic** rubric (5 craft vetoes + relative 9.5/10 calibration).

---

## 0. First Principles (Creative Freedom + Cinema Bar)

1. **Original Concept, Never Cloned**: Do **not** inspect `inbox/` or prior `decks/` during **authoring** (Stage 1–3) to imitate topics, layouts, color schemes, or motifs. Anchor reference frames are strictly restricted to the **read-only Blind Visual Critic** in Stage 4 as a pure craft-quality scale (`9.5/10`), never as design templates.
2. **Mix Visual Media — Abolish the "Every Page Is a 3D Diorama" Trap**:
   - Declare `medium` on every scene: `"graphic"` (crisp editorial/Swiss typography, razor shapes, generous negative space), `"tactile"` (close-up curved paper, glass, linen, printed artifact with soft cast shadow), `"architectural"` (austere light-and-shadow space, dramatic sunlight cuts, extreme restraint), or `"world"` (macro-to-planetary high-density instanced field or raymarched/procedural shader spectacle).
   - **Never** force sky horizons, mountains, water pools, or tiny figurine people onto `"graphic"`, `"tactile"`, or cosmic/minimal scenes. Contrast minimal breathing pages against intricate high-density spectacle (`MEDIUM_MONOTONY` flags 3+ consecutive scenes locked in the same polarity + visual density bucket).
3. **One Extraordinary Visual Mechanic + One Irreversible Temporal Event**:
   - Spend **80%** of each scene's engineering complexity on **one** unmistakable visual/optical/geometric spectacle — remove decorative filler props.
   - Avoid sparse primitive stacking (`BoxGeometry` / `CylinderGeometry` rooms), repetitive procedural brick/tile seam grids, and lathe/sphere chess-piece humanoid silhouettes. Build genuine geometric density with `geo.js` (`createInstancedField`, `mergeGeometries`, `createParametricSurface`) or continuous pure-GLSL raymarching/SDF/optical fields.
   - Give every scene a dramatic **0s → 6s temporal transformation** (structure unfurling, folding, collapsing, scaling across orders of magnitude, lighting polarity sweeping, real-time kinetic data surging) — never a frozen painting with 5% camera drift (`STATIC_WALLPAPER`).
4. **Restrained Editorial Typography — Zero Paste-On Plaques**:
   - Keep screen copy sharp and confident (`≤ 25` CJK chars / `≤ 15` words per beat); move explanations to `notes[]`.
   - Always resolve bundled fonts (`Geist`, `GeistMono`, `Unb`, `Anton`, `Newsreader`, `JBMono`) consistently via `ctx.text()` or `fontCss()` inside `createSurfaceTexture()`. Never slap big white-box black-text signage plaques onto 3D geometry, and do not stamp mechanical `01 · CATEGORY` corner headers or repetitive corner-bracket boxes across scenes.
   - Integrate numerals directly into the composition only where architecturally native (minimal giant surface numeral, `drawRollingCounter` kinetic readout, or `drawScaleRuler` hairline callout).
5. **Physical Transitions — Zero Flat 2D Ghost Wipes**:
   - Prefer **`createLiveTransition({ host: "A" | "B" })`** (renders peer scene live into `s.liveTarget` directly inside the host scene's 3D frame, aperture, sheet, or mirror so the camera physically crosses worlds) or **`createDepthTransition()`** (peels, refracts, or parallax-splits using linear `depthA` / `depthB`).
   - Every transition must pass both seamless boundary handoff (`seamInDiff ≤ 0.14`, `seamOutDiff ≤ 0.14`) and low mid-frame double-exposure ghosting (`FLAT_GHOST_TRANSITION`: `ghostRatio ≤ 0.36`).

---

## 1. Four-Stage Studio Production Workflow

**Never dump an entire finished deck in one single turn.** Run these stages strictly in order:

### Stage 1 · Visual Architecture & Medium Map (`decks/<name>/director-bible.md` — Zero Code)
1. **Medium Rhythm Table**: For each scene, declare `id`, `medium` (`graphic` | `tactile` | `architectural` | `world`), luminance polarity (`dark` | `mid` | `light`), visual density (`minimal` | `balanced` | `dense`), and exact screen copy vs. `notes[]`. Decks with 4+ scenes should span at least **3 distinct media**.
2. **One Mechanic + One Irreversible Event**: State the single rendering technique carrying each scene (e.g., 4,000-instance shadowed field, curved parametric printed sheet, raymarched volumetric cavity, razor Swiss typographic system) and the unmistakable physical change from `t = 0s` to `t = settle`.
3. **Physical Transition Plan (`A -> B`)**: Specify `createLiveTransition` (`liveB` / `liveA` 3D carrier surface), `createDepthTransition` (depth-layer rule), or crisp camera-matched `createSurfaceTransition` / `portal-in`.

### Stage 2 · Previz Motion-First Gate (MANDATORY — Blocking Before Lookdev)
- Build minimal blocking geometry, framing, typography scale, full **0s → settle** camera & temporal transformation choreography, and live transition wiring **before** polishing micro-surface shaders.
- Run fast motion verification:
  ```bash
  node cli/superslide.js verify decks/<name> --gpu --previz
  ```
- Inspect every `scene-*-evo.png` (high-res 2×2 evolution quad, 640×360 per frame) and `trans-*.png` / `seam-*-strip.png`.
- **Gate**: Zero `STATIC_WALLPAPER`, zero `FLAT_GHOST_TRANSITION`, strong composition silhouette, and genuine motion drama across the 4 frames. *If blocking looks dull or static, redesign staging/motion here before doing Lookdev.*

### Stage 3 · Unified-Base Lookdev & Shot Craft (1–2 Scenes per Pass)
- Upgrade scenes from blocking to cinema finish using `ctx.stage({ shadow })`, `stage.material()`, `stage.reflection()`, `post.ao`, `GLSL_MATH`, and `geo.js` instead of writing repetitive custom lighting/shadow boilerplate.
- Lock **1 flagship 3D scene** and inspect its full-res `scene-*.png` + `scene-*-evo.png` + a **200% zoomed silhouette/text crop** before finishing the remaining scenes.

### Stage 4 · Strict GPU Oracle & Anchored Pairwise Blind Critic Gate
1. Run strict GPU verification:
   ```bash
   node cli/superslide.js verify decks/<name> --gpu --strict
   ```
   Confirm `passed === true`, `errors.length === 0`, `legibility.failCount === 0`, `continuity.failCount === 0` (`avgScore ≥ 85`, `ghostRatio ≤ 0.36`), and zero `STATIC_WALLPAPER` / `MEDIUM_MONOTONY` / `FLAT_LIGHTING` / `PALETTE_MONOTONY` warnings.
2. **Anchored Pairwise Blind Visual Critic (Zero Source Code)**:
   - Launch a read-only `research` subagent instructed **never to read any `.js` file** in the deck.
   - Pass it **both** (a) the candidate `scene-*.png`, `scene-*-evo.png`, `trans-*.png`, `seam-*-strip.png`, a 200% edge crop, and `verify-report.json`, **and** (b) the matching medium's **9.5/10 craft anchor image** defined in [references/craft.md](references/craft.md).
   - Require side-by-side relative delta critique against the 9.5 anchor, **0 of 5 auto-FAIL vetoes** (`VETO-TOY`, `VETO-PLAQUE`, `VETO-WALLPAPER`, `VETO-FLAT-TRANS`, `VETO-ARTIFACT`), and deck mean `≥ 8.2 / 10` (every axis `≥ 8.0 / 10` *relative to the 9.5 anchor*).
   - Iterate until passed — never downgrade the rubric.
3. Build offline single-file HTML (zero external URLs) and optional shutter-blurred MP4:
   ```bash
   node cli/superslide.js build decks/<name> --thumbs --gpu
   node cli/superslide.js export decks/<name> --out dist/<name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify
   ```

---

## 2. Cinema v2 Engine API Quick Reference

* **Unified 3D Stage (`ctx.stage(opts)`)**:
  - `shadow: { size: 2048, extent: 20, near: 0.5, far: 90, dir: [x,y,z], target: [0,0,0], dist: 32, bias: 0.0008, radius: 2.0, auto: true }` — managed orthographic PCF shadow pass synced live into `stage.sharedUniforms`.
  - `stage.setLight({ dir, color, intensity, sky, ground, rim, fogColor, fogDensity, shadowExtent, shadowTarget, shadowDist })` — animate lighting & mood dramatically across beats.
  - `stage.material({ surface, displace, extraVert, extraFrag, attributes, varyings, instanced, uniforms }, matOpts)` — GLSL 300 es metallic-roughness GGX + analytic sky/horizon/ground IBL reflection + 12-tap Vogel-disk PCF shadow + backlit SSS + aerial haze. Fill fields on `Surface s` (`albedo`, `roughness`, `metallic`, `normal`, `emissive`, `ao`, `sss`, `sssCol`, `alpha`).
  - `stage.reflection({ planeY: 0, scale: 0.5 })` — planar reflection helper exposing `uReflMap`, `uReflMatrix`, and `.render(hideMeshes, bgPassOrFn)`.
  - `stage.render(out, s, { bgPass, prePost, forceDepth, onCustomDepth, post: { ao, aoRadius, aoBias, aperture, focusDist, maxBlur, exposure, bloom, threshold, halation, tone: "agx", aa: "fxaa", contrast, saturation, vignette, grain, ca, time } })` — `ao > 0` runs half-res depth-reconstructed bilateral SSAO (emissive-guarded) before DoF, bloom, halation, and AgX. Automatically publishes linear depth for depth-aware transitions (`s._wantDepth`).
* **Style-Neutral GLSL Libraries (`"superslide"`)**:
  - `GLSL_MATH` (preferred): `mIgn`, `mNoise2`, `mNoise3`, `mFbm2(p, oct)`, `mRidge2(p, oct)`, `mWarpFbm(p, str)`, `mVoronoi(p)`, `mTriplanarFbm(wp, wn, scale)`, `mPerturbNormal3(wp, wn, scale, str)`, `mAnisoGrain(p, stretch, warp)`, `aaLine(d, hw)`, `aaGrid(coord, hw)`.
  - `GLSL_ATMOS`, `GLSL_OPTICS`, `GLSL_COLOR`, `GLSL_SDF`, `GLSL_HASH`, `GLSL_NOISE` (avoid defaulting to `stoneGrain` brick lines unless mortar masonry is truly essential and deeply weathered).
* **High-Density Geometry (`"superslide"` / `geo.js`)**:
  - `mergeGeometries(entries, { disposeInputs })` — collapse complex multi-part architectural/mechanical silhouettes into one draw call.
  - `createInstancedField(baseGeo, mat, count, (i, cursor, api) => ..., { extraAttrs })` — render thousands of shadowed, varied GPU instances cleanly (`api.pos / rot / scale / attr`).
  - `createParametricSurface(segU, segV, (u, v) => [x, y, z], { flipWinding })` — high-subdivision curved sheets, lenses, landscapes, ribbons with smooth normals.
  - `seededRandom(seed)` — deterministic Mulberry32 PRNG across preview, verification, and MP4 export.
* **Depth & Live-World Transitions (`"superslide"`)**:
  - `createLiveTransition({ dur, linked: true, host: "A" | "B", handoffStart: 0.985, foley })` — renders peer scene first and injects its live texture at `s.liveTarget` + progress `s.transP` straight into the host scene's 3D world.
  - `createDepthTransition({ dur, linked: true, frag, uniforms, onFrame, foley })` — provides `tA, tB, tDepthA, tDepthB`, `depthLinA(uv)`, `depthLinB(uv)`, `depthNormA(uv)`, `depthNormB(uv)`.
  - `createSurfaceTransition`, `createShaderTransition`, `createCompositeTransition` (all accept `needsDepth`, `liveA`, `liveB`, `linked`).
* **Typography & Kinetic Data**:
  - `ctx.text()`, `fontCss(preset, size)`, `createSurfaceTexture({ ..., draw(c2d, { width, height, drawEngravedText, drawRollingCounter, drawScaleRuler, fontCss }) })`, `createTextSDF()`.

---

## 3. WebGL2 / GLSL ES 3.00 Safety Rules

1. Never attach `depthTexture: true` to a `samples > 0` FBO (rely on `ctx.stage()`'s decoupled `rt` + `depthRt`).
2. Never use GLSL ES 3.00 reserved words (`coherent`, `sample`, `smooth`, `input`, `output`, `filter`, `active`, `common`, `patch`).
3. `gfx.pass()`, `createShaderTransition()`, and `createDepthTransition()` auto-prepend `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` — never redeclare them.
4. Safe floating text region: `x: 100..1820`, `y: 95..975`; keep clear of bottom-right HUD `[1780..1920, 990..1080]`. Render 2D `Overlay` after `stage.render(...)`.
