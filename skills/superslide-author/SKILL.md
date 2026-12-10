---
name: superslide-author
description: Author, visually verify, and build cinema-grade GPU single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide (Cinema v2.5)

Use this workflow to build **original, cinema-grade, zero-dependency single-file HTML presentations** with `js-superslide`.
Read [references/narrative.md](references/narrative.md) for the **One-Page `plan.md` & Narrative Rules** (`standalone` vs. `keynote` delivery, `But / Therefore` causal spine, 3–4 beat proof ladders, proof-by-seeing, audio/silence arc, and the **Blind Narrative Critic** 5-veto rubric) and [references/craft.md](references/craft.md) for the **4 Visual Medium Modes**, Cinema v2.5 cookbooks, and the **Anchored Pairwise Blind Visual Critic** rubric (5 craft vetoes + relative 9.5/10 calibration).

---

## 0. First Principles (Creative Freedom + Cinema Bar)

1. **Original Visuals, Grounded Subject**: Separate *aesthetic imitation* from *factual context*:
   - **Never clone visual/narrative templates**: Do **not** inspect `inbox/` or prior `decks/` during authoring to copy layouts, color schemes, shaders, camera tricks, or signature closing gimmicks. Anchor reference frames are strictly restricted to the **read-only Blind Visual Critic** in Stage 4 as a pure craft-quality scale (`9.5/10`).
   - **Always ground the real subject first**: Never treat a short deck name or proper noun (e.g., `"open-science"`, `"atlas"`, `"q4-launch"`) as a generic encyclopedia topic without verifying what specific product, project, paper, event, organization, or URL the user means.
2. **Mix Visual Media — Abolish the "Every Page Is a 3D Diorama" Trap**:
   - Declare `medium` on every scene: `"graphic"` (crisp editorial/Swiss typography, razor shapes, generous negative space), `"tactile"` (close-up curved paper, glass, linen, printed artifact with soft cast shadow), `"architectural"` (austere light-and-shadow space, dramatic sunlight cuts, extreme restraint), or `"world"` (macro-to-planetary high-density instanced field or raymarched/procedural shader spectacle).
   - **Never** force sky horizons, mountains, water pools, or tiny figurine people onto `"graphic"`, `"tactile"`, or cosmic/minimal scenes. Contrast minimal breathing pages against intricate high-density spectacle (`MEDIUM_MONOTONY` flags 3+ consecutive scenes locked in the same polarity + visual density bucket).
3. **One Extraordinary Visual Mechanic + One Irreversible Temporal Event**:
   - Spend **80%** of each scene's engineering complexity on **one** unmistakable visual/optical/geometric spectacle — remove decorative filler props.
   - Avoid sparse primitive stacking (`BoxGeometry` / `CylinderGeometry` rooms), repetitive procedural brick/tile seam grids, and lathe/sphere chess-piece humanoid silhouettes. Build genuine geometric density with `geo.js` (`createInstancedField`, `mergeGeometries`, `createParametricSurface`) or continuous pure-GLSL raymarching/SDF/optical fields.
   - Give every scene a dramatic **0s → 6s temporal transformation** (structure unfurling, folding, collapsing, scaling across orders of magnitude, lighting polarity sweeping, real-time kinetic data surging) — never a frozen painting with 5% camera drift (`STATIC_WALLPAPER`).
4. **Restrained Editorial Typography — Zero Paste-On Plaques**:
   - Keep screen copy sharp and confident (`≤ 25` CJK chars / `≤ 15` words per beat); move explanations to `notes[]`.
   - Always resolve font **preset keys** (`display`, `displayBold`, `text`, `textMed`, `textBold`, `mono`, `monoMed`, `serif`, `serifIt`, `pixel`, plus `cjk`, `cjkMed`, `cjkBold`, `cjkDisplay`, `cjkSerif`, `cjkSerifBold` — backed by bundled `Unbounded`, `Geist`, `Geist Mono`, `Newsreader`, `Anton`, `JetBrains Mono`, `Pixel`, and optional deck `DeckCJK` subsets) consistently via `ctx.text({ font })` or `fontCss(preset, size)`. Never slap big rectangular signage plaques onto 3D geometry, and keep `CanvasTexture` usage minimal (the reference uses only ~2 `CanvasTexture`s across 13 scenes): let pure GLSL/3D geometry + short 2D copy carry each scene rather than 3D text-plaque flowcharts or repetitive corner-bracket cards.
   - Integrate numerals directly into the composition only where architecturally native (minimal giant surface numeral, `drawRollingCounter` kinetic readout, or `drawScaleRuler` hairline callout).
5. **Physical Transitions — Zero Flat 2D Ghost Wipes**:
   - Prefer **`createLiveTransition({ host: "A" | "B" })`** (renders peer scene live into `s.liveTarget` directly inside the host scene's 3D frame, aperture, sheet, or mirror so the camera physically crosses worlds) or **`createDepthTransition()`** (peels, refracts, or parallax-splits using linear `depthA` / `depthB`).
   - Every transition must pass both seamless boundary handoff (`seamInDiff ≤ 0.14`, `seamOutDiff ≤ 0.14`) and low mid-frame double-exposure ghosting (`FLAT_GHOST_TRANSITION`: `ghostRatio ≤ 0.36`).

---

## 1. Four-Stage Studio Production Workflow

**Never dump an entire finished deck in one turn — and never write shaders before user sign-off on `plan.md`.** Cut unnecessary multi-doc ceremony and run these 4 stages in order:

### Stage 1 · One-Page `decks/<name>/plan.md` & User Sign-Off (Zero Code)
Before writing any code, produce ONE concise, 1-page **`decks/<name>/plan.md`** (combining subject grounding, bare-screen story flow, and non-plaque visual concepts):
1. **Ground the Real Subject**: Inspect existing deck docs, URLs, repos, papers, or workspace files referenced by the user. If a short name/prompt is ambiguous, retrieve public sources AND ask concise clarifying questions first (exact entity, audience/CTA, delivery mode, guardrails). Record verified facts + explicit Do-Not-Invent omissions. **Never treat `plan.md` as a spec checklist to dump onto screen — it is a truth guardrail.**
2. **Declare Delivery Mode (`standalone` vs. `keynote`)**:
   - **`standalone`** (self-contained HTML/video shared directly to viewers with no live presenter): anchor the real subject early via a **subtle identity mark** + **recognizable everyday artifact** — do **not** spoil your closing slogan or event CTA on Beat 0 before the audience feels the tension. The bare screen copy chain MUST still read self-contained in 30 seconds **without opening hidden `notes[]`**.
   - **`keynote`** (presenter-paced live talk): screen lines may stay even sparser while `notes[]` carry spoken subtext, evidence caveats, and pause cues.
3. **30-Second Bare Screen-Copy Read-Through + Visual Concept Table**:
   - Write the bare screen-copy chain (`OPEN -> BUT / THEREFORE -> NOW`) with zero `notes[]` visible, plus a compact Scene Visual Concept Table specifying `id`, `medium` (`graphic` | `tactile` | `architectural` | `world`), luminance polarity (`dark` | `mid` | `light` — avoid 3+ consecutive identical polarities), beat count & **visual-first `delay + dur / hold` timings** (`delay: 0.8–2.0s` after key transitions so light/space lands before copy; include at least 1 zero-word or 2–5 word breathing beat), **`handoff`** (which outgoing physical anchor becomes the incoming opening object) + custom physical transition (`createLiveTransition` / `createDepthTransition` / `createSurfaceTransition`), recurring deck-wide `folio` / `callback` thread, audio/silence cue (`null` where silent), and **one non-plaque physical/optical proof mechanic per scene**. Reject any scene relying on 3D text-signboard/flowchart boxes or disconnected per-slide metaphors right here before coding.
   - **Hard Gate**: Present `plan.md` to the user for explicit sign-off — and run a zero-context read-only Blind Narrative Critic on `plan.md` (`0/5` vetoes, mean `≥ 8.2`, min `≥ 8.0`, plus the 4 bare-screen reader checks in [references/narrative.md](references/narrative.md)) — before scaling into full-deck production.

### Stage 2 · Hero Scene Slice (Lock 1 Signature Scene First)
- Build **ONLY 1 signature/hardest 3D scene** first — complete multi-beat choreography (`2–4+` beats), `narrative` metadata, `notes[]`, and full Cinema v2.5 lookdev (`ctx.stage()`, `stage.material()`, `GLSL_MATH`, `geo.js`, or bespoke shaders). Never build all scenes blindly at once.
- Verify this single scene thoroughly:
  ```bash
  node cli/superslide.js verify decks/<name> --gpu --strict
  ```
  Inspect `scene-*.png`, `scene-*-evo.png`, and a **200% zoomed edge/text crop** to confirm physical materiality, lighting contrast, clean silhouette, and readable typography before writing the remaining scenes.

### Stage 3 · Complete Deck & Physical Transitions (1–2 Scenes per Pass)
- Author the remaining scenes in `1–2` scene increments, alternating visual medium (`≥ 3` distinct media across `4+` scenes) and polarity/density. Use `node cli/superslide.js script <deckDir>` and `verify --gpu --previz` whenever rapid motion blocking checks are needed before final shading.
- Keep `CanvasTexture` calls minimal across the entire deck (**target `≤ 8` total**, watched automatically by `script`/`verify`): let pure GLSL, instanced geometry, and clean 2D `Overlay` copy carry the message instead of 3D signboard plates.
- Wire physical transitions (`transitions.js`), reactive/silent `score.js` (`map: { id: null }` for silence), and `deck.config.js` `fontSubsets` (`node cli/superslide.js subset-fonts decks/<name> --write`) when bundling CJK fonts.

### Stage 4 · Final Verification, Paired Blind Critique & Real Playback Check
1. Run strict GPU verification:
   ```bash
   node cli/superslide.js verify decks/<name> --gpu --strict
   ```
   `verify --strict` exits non-zero on runtime/shader errors, text legibility failures, and continuity boundary failures (`seamInDiff`/`seamOutDiff` > `0.14`); also inspect and resolve all printed **`Craft [WARN]`** items (`STATIC_WALLPAPER`, `FLAT_LIGHTING`, `PROSE_OVERLOAD`, `MEDIUM_MONOTONY`, `PALETTE_MONOTONY`), `FLAT_GHOST_TRANSITION` (`ghostRatio > 0.36`, `avgScore < 85`), and any `3D CanvasTexture calls > 8` plaque warning rather than shipping with unresolved warnings.
2. **Paired Blind Visual + Narrative Critic Gate (Zero Source Code)**:
   - Launch a read-only `research` subagent instructed **never to read any `.js` file** in the deck.
   - Pass it `scene-*.png`, `scene-*-evo.png`, `trans-*.png`, `seam-*-strip.png`, a 200% edge crop, `verify-report.json`, **`decks/<name>/plan.md`** (or legacy `brief.md`), **`.superslide-verify/script-sheet.md`**, and the matching 9.5/10 craft anchor images from [references/craft.md](references/craft.md).
   - Require BOTH: **0/5 visual vetoes** (mean `≥ 8.2 / 10`, all axes `≥ 8.0`) **AND 0/5 narrative vetoes** (mean `≥ 8.2 / 10`, all axes `≥ 8.0`). For `standalone` decks, **Section 1 Bare Screen-Copy Read-Through** in `script-sheet.md` MUST stand on its own without hidden `notes[]`.
3. **Build & Real Playback Walkthrough**:
   - Build offline single-file HTML (`node cli/superslide.js build decks/<name> --thumbs --gpu`) and optional 180° shutter MP4 (`node cli/superslide.js export decks/<name> --out dist/<name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify`).
   - Verify real end-to-end playback (opening 10s clarity, beat cadence, transition pacing, audio/silence, interactive pointer/keyboard navigation) before handing off to the user.

---

## 2. Cinema v2.5 Engine API Quick Reference

* **Unified 3D Stage (`ctx.stage(opts)`) — Two Explicit Rendering Paths**:
  - **Path A (Cinema v2.5 Default — Custom GLSL & Instanced Worlds)**: Pass `ibl: "none"` (or `"void"`), `shadow: { size: 2048, extent: 20, near: 0.5, far: 90, dir: [x,y,z], target: [0,0,0], dist: 32, bias: 0.0008, radius: 2.0, auto: true }`, `stage.material(...)`, and `stage.setLight(...)`. Setting `shadow: { ... }` disables default Three.js shadow maps and drives the managed orthographic PCF shadow pass synced into `stage.sharedUniforms` (`uSunDir`, `uSunCol`, `uSkyCol`, `uGroundCol`, `uRimCol`, `uShadowMap`, `uShadowMatrix`). For vertex-displaced meshes, set `mesh.userData.customDepth = true` and pass `onCustomDepth(targetRt, camera)` — handled identically in **both** `stage.updateShadow({ onCustomDepth })` and `stage.render(..., { onCustomDepth })` (`noShadow` still skips shadow casting when desired). `stage.render()` also accepts `clearColor` / `clearAlpha` when `!bgPass`.
  - **Path B (Native Three.js Materials & Lights)**: Omit `shadow` (`shadows: true` default) and choose `ibl: "studio" | "gallery" | "warm" | "darkfield"` to bake procedural PMREM `scene.environment` for native `THREE.MeshStandardMaterial` / `MeshPhysicalMaterial` + Three.js lights (`setLight()` updates `keyLight.color` and `keyLight.intensity` synchronously alongside `uSunCol`).
  - `specularAA` (default `0.55`, override per-material) — automatic Kaplanyan geometric + surface-normal variance roughness filtering inside `stageShade()`, allowing crisp micro-relief with zero edge/glint shimmer.
  - `env: "natural" | "darkroom" | "studio" | "window"` & `envIntensity` — analytical studio softbox / window reflection strips in `stage.material()` (and live-switchable via `stage.setLight({ env, envIntensity })`) for crisp high-contrast metallic & glass highlights instead of smooth plastic gradients.
  - **Architectural & Optical Gobo Light Cookies + 3-Way Bounce**: Pass `gobo: "none" | "window" | "blinds" | "arch" | "canopy" | "slit" | "cone" | "crevasse"` (or `{ type, scale, bar, softness, strength, offset, plane, penumbra, organic, organicScale, sway }`), `bounceColor`, and `bounceStrength` to `ctx.stage()` or `stage.setLight()` for sunlit interiors, narrow optical lab slits, radial condenser cones, or jagged skylight crevasses (`stage.worldText()` shares the exact same gobo parameters).
  - **`stage.volumetrics({ boundsMin, boundsMax, steps, density, noiseScale, noiseSpeed, color, colorMixSun, phasePower, phaseFloor, shadowTest, scale, fade, mode, origin, dir, coneAngle, coneSoftness, range, windowPlane, windowGlow, windowColor, blurRadius, maskGLSL, uniforms })`** — half-resolution IGN-dithered 3D volumetric raymarch supporting both `mode: "directional"` (shared `stageGobo()` + optional managed `uShadowMap` occlusion) and `mode: "cone"` (localized spotlight / microscope condenser beam), plus an optional `maskGLSL` snippet defining `float volMask(vec3 p, vec3 L)` with auto-declared `uniforms`. Depth-clamped and composited additively onto `stage.rt` via a 5-tap rotated blur before `gfx.post()`.
  - **`stage.sky({ zenith, horizon, sunColor, ground, sunIntensity, clouds, cloudCoverage, cloudHeight, cloudSpeed, gain })`** — composable Rayleigh/Mie sky & drifting volumetric clouds (`gain > 1` drives linear HDR daylight window light-wrap through AgX/bloom) auto-synced with `uSunDir`, `uTime`, `refl.render(hide, sky)`, and `stage.render(out, s, { sky })`.
  - **`stage.director(shots, { beats, spline, hand })`** — declarative beat-aware Catmull-Rom cinema camera rig (`{ beat, at, pos, target, fov, roll, logDist, focus, aperture, maxBlur, ease }`) with logarithmic scale pulls and automatic `aperture`/`focusDist` forwarding into `stage.render()`.
  - **`stage.worldText(block, { scale, pos, rot, shadowWeight, fogWeight, polygonOffset })`** (backed by `TextBlock.inStage(stage, scale, opts)`) — places GPU-instanced typography physically inside the 3D scene receiving sunlight, gobo cookies, soft PCF shadows, bounce fill, and height fog (remember `verify` checks `_is3D` `px >= 20` and `squash >= 0.45`).
  - **Two-Pass Refraction (`userData.refractive = true`)**: Mark glass/ice/agar/lens meshes with `mesh.userData.refractive = true`; `stage.render()` automatically captures Pass 1 opaque background (`uBackMap`), a dual-radius two-stage Gaussian blurred frost map (`uBackBlurMap`, tuned via `createStage({ refractBlur })`, default `1.0`), `uBackSize`, and `uHasBack` (`1` in Pass 2, `0` inside `refl.render()`) so shaders can sample `refractBack(uBackMap, uBackBlurMap, gl_FragCoord.xy / uBackSize, viewN, strength, dispersion, frost)`.
  - **`stage.dust({ count, bounds, center, size, color, opacity, drift, goboLit, shadowTest, shadowFloor, cocStrength, focusDist, maxPointPx, energyBoost })`** — backlit volumetric dust/air motes (`THREE.Points`) with Mie sun scattering; set `goboLit: true` to gate brightness by `stageGobo()` + shadow map with optical Circle-of-Confusion sizing, inverse-area energy conservation, and automatic `stage.director()` focus-distance syncing.
  - **`ctx.gfx.bakeTexture(fragBody, { w, h, mips, wrap, uniforms })`** — pre-bake high-frequency static procedural textures into mipmapped render targets once at scene `create()`.
  - `fog: { color, density, height, base, sunColor, sunExp, sunStrength }` & `stage.setLight({ dir, color, intensity, sky, ground, rim, fogColor, fogDensity, fogHeight, fogBase, fogSunColor, fogSunExp, fogSunStrength, specularAA, ... })` — analytical height-stratified dual-tint atmospheric perspective keeping peaks crisp above misty valleys.
  - `stage.material({ surface, shade, displace, extraVert, extraFrag, attributes, varyings, instanced, specularAA, uniforms }, matOpts)` — GLSL 300 es metallic-roughness GGX + analytic sky/horizon/ground reflection + PCF shadow + thickness/shadow-modulated backlit SSS (`s.sss`, `s.sssCol`, `s.thickness`) + height haze (`stageFog(col, worldPos)`). Pass optional `shade` to override the final output (`o = vec4(...);`) for custom transmissive/volumetric shaders while still keeping shared uniforms, auto-declarations, `instanced`, and `stageFog()`. Custom keys in `uniforms` are auto-declared in GLSL.
  - `stage.cameraBasis(camera, targetUniforms?)` — fills `uFw`, `uRt`, `uUp`, `uTan`, `uAsp`, `uCamPos` directly for sky/raymarch shaders (including mirrored planar reflection cameras).
  - `stage.reflection({ planeY: 0, scale: 0.5 })` — planar reflection helper exposing `refl.uReflMap` and `refl.uReflMatrix` directly on the returned handle (NOT under `uniforms`), plus `refl.render(hideMeshes, bgPassOrFn)`.
  - `stage.render(out, s, { bgPass, clearColor, clearAlpha, prePost, shafts, forceDepth, onCustomDepth, post: { ao, aoRadius, aoBias, aperture, focusDist, maxBlur, exposure, bloom, threshold, halation, tone: "agx", aa: "fxaa", contrast, saturation, vignette, grain, ca, time } })` — `ao > 0` runs emissive-guarded half-res bilateral SSAO; `shafts: { dir?, color?, strength, decay, density, falloff }` runs automatic half-res depth-occluded volumetric sun shafts before bloom/AgX.
* **Style-Neutral GLSL Libraries (`"superslide"`)**:
  - `GLSL_MATH`: `mIgn`, `mNoise2`, `mNoise3`, `mFbm2(p, oct)`, `mRidge2(p, oct)`, `mWarpFbm(p, str)`, `mVoronoi(p)`, `mTriplanarFbm(wp, wn, scale)`, `mPerturbNormal3(wp, wn, scale, str)`, `mAnisoGrain(p, stretch, warp)`, `aaLine(d, hw)`, `aaGrid(coord, hw)`.
  - `GLSL_MEDIUM`: `filteredWaveGrad(xz, time, camDist, scale)` (distance-bandlimited, moiré-free), `sparkleGlint(N, L, V, camDist, nearExp, farExp)`, `beerAbsorb(sigma, thickness)`, `linearDepthOf(depthTex, uv, near, far)`, `contactEdge(sceneZ, fragZ, range)`, `heightFogFactor(camPos, worldPos, density, heightFalloff, baseY)`.
  - `GLSL_MATERIALS`: non-emissive tactile surface shaders (`_mt`-prefixed internals, combine safely with all chunks) — `surfPaper`, `surfWood`, `surfPlaster`, `surfStone`, `surfBrushedMetal`, `surfFilmTint`. Prefer grounded physical materials + directional light/gobo over glowing dark-void sci-fi props.
  - `GLSL_ATMOS`, `GLSL_OPTICS` (incl. `studioEnvRadiance`, `refractBack`), `GLSL_COLOR`, `GLSL_SDF`, `GLSL_HASH`, `GLSL_NOISE`.
  - **Motion & Deterministic Physics (`"superslide"` / `motion.js`)**: `catmullRom`, `staggeredCue`, `beatTimeline`, `ballisticBounce`, `dampedPendulum`, `evalDirector`, `spring`, `springVel`, `ring`, `chase`, `cameraShake`, `handFloat`, `cameraTrack`, `cue`.
* **High-Density Geometry & Curved Typography (`"superslide"` / `geo.js`)**:
  - `mergeGeometries(entries, { disposeInputs })`, `createInstancedField(baseGeo, mat, count, populate, { extraAttrs })` (always pass `{ instanced: true }` on `stage.material()`), `createParametricSurface(segU, segV, evalPoint, { flipWinding, wrapU, wrapV })` (`wrapU`/`wrapV` stitch periodic normals across closed seams), `createSurfaceRibbon({ width, height, segU, segV, arc, wave, tiltX, evalPoint, normalOffset })`, `seededRandom(seed)`.
* **Live Preview, Adaptive HUD & Depth Transitions (`"superslide"`)**:
  - Scene option `livePreview: "next" | "prev" | "<id>" | { target, beat, t, live }` pre-renders the peer scene straight into `s.liveTarget` even while idle (`s.isPreview === true`), eliminating fake placeholder cavities and yielding pixel-locked `seamInDiff ≈ 0` entries into `createLiveTransition`.
  - Scene or deck option `hud: "auto"` (or `hud: { color: "auto", lightColor, darkColor, threshold, alpha }`) probes bottom-right luminance on GPU and picks contrast-safe ink continuously across scenes and transitions.
  - `createLiveTransition({ dur, linked: true, host: "A" | "B", handoffStart: 0.985, foley })`.
  - `createDepthTransition({ dur, linked: true, field, frag, uniforms, onFrame, foley })` — when `field` defines `float depthField(vec2 uv)`, automatically injects `dtMaskAA(uv, thresh, spreadPx)`, `dtSoftShadow(uv, thresh, dirNorm, maxDistPx, maxSpreadPx)`, and `dtRimGlow(uv, thresh, innerPx, outerPx)`.
* **Narrative Audio, Silence & Script Export**:
  - `score.map`: assign `null`, `false`, or `"silence"` to any `sceneId` to cleanly override `defaultCue` and create intentional silence in both live playback and offline WAV export; layer reactive ambient/tension beds with `audio.param("wind" | "water" | "hum" | "tension" | "speed", value)`.
  - Optional scene `narrative: { role, polarity, connector, handoff, question, claim, evidence, source, callback }` flows automatically into `node cli/superslide.js script <deckDir>` and `.superslide-verify/script-sheet.md` (including top-level Visual Handoff Chain, Polarity & Audio Arc, Folio Arc, and `beat.delay` breathing summary). Use native `beat.delay` (`0.8–2.0s`) after key scene cuts so space registers before text appears.
* **Typography, Kinetic Data & CJK Subsetting**:
  - Presets include `display`, `displayBold`, `text`, `textMed`, `textBold`, `mono`, `monoMed`, `serif`, `serifIt`, `pixel`, `cjk`, `cjkMed`, `cjkBold`, `cjkDisplay`, `cjkSerif`, `cjkSerifBold` (preferring bundled `DeckCJK` / `DeckCJKSerif` subsets when supplied).
  - Add `fontSubsets: [{ family: "DeckCJK", src: "./path/to/font.otf", weight: 700, cjkOnly: true }]` in `deck.config.js` (or run `node cli/superslide.js subset-fonts decks/<name> --write`) to extract only used characters and auto-inline cached `.woff2` subsets into `window.__FONTS` + `window.__FONT_FACES` (supports `subset-font`, `hb-subset`, or `pyftsubset`).
  - Helpers: `ctx.text()`, `fontCss(preset, size)`, `createSurfaceTexture({ ..., draw(c2d, { width, height, drawEngravedText, drawRollingCounter, drawScaleRuler, fontCss }) })`, `createTextSDF()`.
* **Exact Signatures & Common Footguns**:
  - `create(ctx)` MUST be synchronous (never `async create(ctx)` — use an async `init()` hook or `.then(...)` callbacks).
  - `mountDeck({ scenes, transitions: {}, ... })`: `transitions` is an **object map** keyed by `"from->to"` (pass `{}`, NOT `[]`, when mounting a single scene in Stage 2).
  - `ctx.text({ tracking })` is measured in **`em` multipliers** scaled by `size` (e.g., `-0.02` for tight display, `0.08` for tracked mono) — NOT virtual pixels (`-1.2` collapses glyphs onto each other!). Both 2D `Overlay` text **and** 3D `worldText` are checked for rendered em-height `px >= 20` (`< 20` triggers `small-text` warning; `< 14` fails).
  - `new ctx.Rect({ x, y, w, h, color, tex, order })` takes an **options object** (not positional args) with fluent mutators `.set(x, y, w, h)`, `.alpha(a)`, `.color(hex)`, `.texture(tex)`, and `.dispose()`. Add it to an `Overlay` via `ov.add(rect)`.
  - Pointer events: return `pointer(kind, px, py, s)` from `create(ctx)` (`px` in `0..1920`, `py` in `0..1080`) — there is NO `ctx.pointer()`.
  - `createSurfaceTexture()` returns `{ canvas, ctx, tex, width, height, update, dispose }` — bind `.tex` (NOT `.texture`).
  - `stage.reflection()` exposes `refl.uReflMap` and `refl.uReflMatrix` directly on the handle (NOT `refl.uniforms.*`).
  - `smoothstep(x)` in `math.js` takes **1 argument**; use `smoothRange(a, b, x)` for GLSL-style 3-argument smoothing.
  - `ease` keys are `lin`, `in2`/`out2`, `in3`/`out3`/`io3`, `in4`/`out4`/`io4`, `in5`/`out5`, `inExpo`/`outExpo`/`ioExpo` (NOT `ease.inOut3`).
  - `createParametricSurface()` computes outward winding as `dP/dv × dP/du` when `flipWinding: false` (pass `wrapU: true` / `wrapV: true` to stitch closed-seam normals). A horizontal sheet facing `+Y` maps `v = 0` at back (`-Z`) and `v = 1` at front (`+Z`); sample `vec2(vUv.x, 1.0 - vUv.y)` when mapping `CanvasTexture` (`flipY = true`) right-side-up.
  - `GLSL_MATH`: `float mWarpFbm(vec2 p, float str)` (returns `float`, not `vec2`), `mAnisoGrain(vec2 p, vec2 stretch, float warp)`, `aaGrid(vec2 coord, float halfWidthPx)`.
  - Static script extraction (`cli/superslide.js script`): inline `beats: [ ... ]` directly on the exported scene descriptor (avoid top-level `const BEATS` refs) and pass literal strings directly to `ctx.text("...")` (avoid helper loops hiding literals) so every beat and declared line is parsed cleanly.
  - `createLiveTransition({ host: "A" })` + `livePreview: "next"`: always read `s.transP` inside `render(out, s)` (`!s.isPreview && s.transP != null`), NOT `update(s)`.

---

## 3. WebGL2 / GLSL ES 3.00 Safety Rules

1. Never attach `depthTexture: true` to a `samples > 0` FBO (rely on `ctx.stage()`'s decoupled `rt` + `depthRt`).
2. Never use GLSL ES 3.00 reserved words (`coherent`, `sample`, `smooth`, `input`, `output`, `filter`, `active`, `common`, `patch`).
3. `gfx.pass()`, `createShaderTransition()`, and `createDepthTransition()` auto-prepend `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` — never redeclare them.
4. Safe floating text region: `x: 100..1820`, `y: 95..975`; keep clear of bottom-right HUD `[1780..1920, 990..1080]`. Render 2D `Overlay` after `stage.render(...)`.
