---
name: superslide-author
description: Author, visually verify, and build GPU-powered single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide for AI Agents

Use this workflow to invent **domain-native, cinema-still-grade**, GPU-rendered, zero-dependency single-file HTML presentations with `js-superslide`.
Read [references/craft.md](references/craft.md) for orthogonal design axes, custom GLSL atmosphere/surface shading cookbooks (`GLSL_ATMOS`, `GLSL_SURFACE`, `createSurfaceTexture`), `ctx.stage()` / `createSurfaceTransition()` usage, Anti-Plastic red lines, One-Take continuity rules, and the 5-veto Blind Visual Critic rubric.

---

## 0. Hard Creative, Anti-Plastic & Anti-Cloning Policy

1. **Do NOT inspect `inbox/` or other business `decks/`** (`showcase`, `aipoch-*`, `open-science-*`, etc.) to copy layout, scene order, or visual motifs when creating a new deck. Read only the engine API, this skill, and user-provided topic materials.
2. **NO bare "plastic primitive in a void" 3D**:
   - **Ban untextured stock `MeshStandardMaterial` / `MeshPhysicalMaterial` primitives floating over flat color gradients.** Author bespoke GLSL 300 es `RawShaderMaterial` shaders reusing `GLSL_ATMOS` and `GLSL_SURFACE` (micro-surface grain, block/fiber texture, water ripples, Vogel-disk soft PCF shadows, warm/cool hemisphere + ground-bounce GI, AO, and backlit subsurface translucency).
   - **Three-layer world depth on every major scene**: foreground tactile anchor/details + midground hero architecture/world with genuine scale cues + background horizon/landscape/physical Rayleigh-Mie sky & clouds with `aerialPerspective`.
   - **Intentional light ratio & palette shifts**: Avoid muddy overcast light scenes (`FLAT_LIGHTING`: keep `lumaStd >= 0.14`, `p05..p95 >= 0.42` with crisp warm sunlit faces against cool sky-lit shadows) and never lock 3+ consecutive scenes into the same cyan-orange/dark-teal sci-fi tint (`PALETTE_MONOTONY`).
3. **Zero screen prose & zero repetitive HUD chrome**:
   - Keep screen copy minimal (`≤ 25` CJK chars / `≤ 18` words per beat); move explanations to `notes[]`.
   - Never repeat consecutive `left-text / right-diagram` splits (`PPT_SPLIT_MONOTONY`).
   - **Drop mechanical `01 · CATEGORY · TAG` corner headers and corner-bracket `FocusMarker` boxes.** Do not default to the `#2b5cff` `SelectBox` blue frame unless the topic itself is a software UI.
   - **Diegetic 3D surface typography**: On at least **50% of scenes**, integrate key numerals, scales, labels, or dates directly onto 3D physical surfaces via `ctx.createSurfaceTexture()` + `drawEngravedText()` so typography receives real perspective, surface grain, shading, shadow, and haze.
   - **Show, Don't Tell (`cue()` + `delay`)**: Mix `dur: 2.5–6.5s` physical world motion with calm reading holds.
4. **Physical 3D transitions & One-Take continuity**:
   - Prefer `createSurfaceTransition()` or `portal-in` / `portal-out` with `stage.projectQuad()` over flat 2D UV fades/wipes.
   - Every adjacent pair `A -> B` must satisfy the One-Take Handoff Contract (`seamInDiff <= 0.14`, `seamOutDiff <= 0.14`).

---

## 1. Studio Production Workflow (with Hero Shot Gate)

**Never write all scenes in one crammed single turn.** Execute these isolated stages strictly in order:

### Stage 1 · Director's Bible (`decks/<name>/director-bible.md` — Zero Code)
1. **World & Lighting Diversity Plan**: Give each act a genuinely distinct physical world, color spectrum, and lighting polarity (e.g., golden raking afternoon sun, dusk maritime horizon, crisp architectural daylight, chiaroscuro interior bounce — never 4 identical dark-teal rooms).
2. **Screen Copy vs. `notes[]` & Diegetic Text Map**: List exact floating sky/negative-space headlines separately from 3D surface-engraved labels (`createSurfaceTexture`) and spoken `notes[]`.
3. **Silent-Film Action Script**: What physically moves and transforms across seconds `0..6s` if text is hidden?
4. **One-Take Handoff Table (`A -> B`)**: Specify carry hook / portal quad / transition physics and beat-0 takeover for every boundary.

### Stage 2 · Lookdev Foundation (`lookdev.js`, `transitions.js`, `score.js`)
- Scaffold `decks/<name>/` with `node cli/superslide.js new <deck-name>`.
- Author shared palette/font helpers (`lookdev.js`), domain-native `createSurfaceTransition()` definitions (`transitions.js`), and circular `score.js`.

### Stage 2.5 · Hero Shot Lookdev Gate (MANDATORY — 1 Flagship Scene First)
- Before writing the remaining scenes, craft **1 flagship scene** at full multi-pass cinema depth (`3+` render passes/FBOs: sky/clouds, orthographic soft shadow map, `4× MSAA` custom GLSL world, optional volumetric shafts + `gfx.post` with `aa: "fxaa"`, physical `halation`, `tone: "agx"`).
- Verify with `node cli/superslide.js verify decks/<name> --gpu --strict` (`perf <= 6.0 ms`, `FLAT_LIGHTING` absent, `0 errors`), save a **200% zoomed edge crop** to confirm zero aliasing, and run the **Calibrated Blind Visual Critic** (5 vetoes clear, all 8 axes `>= 8.2 / 10`). Lock visual quality here before proceeding.

### Stage 3 · Focused Shot Craft (1–2 Scenes per Pass)
- Build remaining Layer 1 custom scenes matching the locked Hero Shot's shader density, anti-aliasing, micro-texture, environmental scale, and lighting ratio (avoid dumping 5 thin 1-FBO scenes in a single shot).

### Stage 4 · Assembly, Oracle Verification & Blind Critic Gate
1. Wire all scenes into `decks/<name>/index.js` and tune beat pacing (`beatCV >= 0.25`, `customTr >= 2`).
2. Run strict GPU verification:
   ```bash
   node cli/superslide.js verify decks/<name> --gpu --strict
   ```
   Confirm `passed === true`, `errors.length === 0`, `legibility.failCount === 0`, `craft.status === "PASS"` (zero `PROSE_OVERLOAD`, `FLAT_TYPE_SCALE`, `PPT_SPLIT_MONOTONY`, `STAGNANT_SCENE`, `FLAT_LIGHTING`, `PALETTE_MONOTONY`), and `continuity.failCount === 0` (`avgScore >= 85/100`).
3. **Zero-Source-Code Blind Visual Critic Gate**: Invoke a read-only `research` subagent instructing it **never to read any `.js` files** — inspect only `scene-*.png`, `scene-*-strip.png`, `seam-*-strip.png`, a 200% silhouette/text crop, and `verify-report.json`. Score 1–10 against the **cinema film-still / Apple Keynote bar** in [references/craft.md](references/craft.md) (8 axes `>= 8.2 / 10` AND **0 of 5 auto-FAIL vetoes triggered**). Iterate until passed.
4. Build offline single-file HTML (`<= 2.5 MB`, zero external assets) and optional MP4 export:
   ```bash
   node cli/superslide.js build decks/<name> --thumbs --gpu
   node cli/superslide.js export decks/<name> --out dist/<name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify
   ```

---

## 2. Engine API Quick Reference

### 3D Cinema Stage (`ctx.stage(opts)`) — 4× MSAA + Lazy DoF Depth
- `const stage = ctx.stage({ fov: 38, near: 0.1, far: 180, ibl: "void"|"darkfield"|"studio"|"gallery"|"warm", fog, shadows: false|true, depthTexture: true, depthScale: 1, samples: 4, aa: "fxaa" })`
  - **Decoupled AA + Depth**: Main color FBO `stage.rt` stays **4× hardware MSAA** (`depthTexture: false`). A separate non-MSAA depth target (`stage.depthRt`) is allocated and drawn lazily **only** when `depthTexture: true` and `post.aperture > 1e-4` (or `forceDepth: true`).
- `stage.render(out, s, { bgPass, prePost, forceDepth, post: { exposure, bloom, threshold, halation, tone: "agx", aa: "fxaa"|"none", aperture, focusDist, maxBlur, contrast, saturation, vignette, grain, time } })`
  - `prePost(rt, depthTex)` lets you composite half-res volumetric sun shafts or screen-space effects in linear HDR right before `gfx.post()`.
  - `halation > 0` drives wide-mip warm crimson-amber Kodak-style HDR highlight halation (runs the bloom pyramid even when `bloom === 0`).

### Physical GLSL 300 es Libraries (`"superslide"`)
- **`GLSL_ATMOS`** (self-contained, collision-free): `skyRadiance(...)`, `cloudLayer(...)`, `aerialPerspective(...)`, `sunShaftScatter(...)`.
- **`GLSL_SURFACE`** (self-contained, collision-free): `paperGrain(...)`, `stoneGrain(p, tileSize, out seam)`, `waterRipples(p, t)`, `perturbNormal2(...)`, `sampleShadowPCF(shadowMap, shadowCoord, bias, radiusTexels)`, `hemiBounceLight(...)`.
- **`GLSL_OPTICS` / `GLSL_COLOR` / `GLSL_NOISE` / `GLSL_SDF` / `GLSL_HASH`**: Fresnel, plane intersection, spectral dispersion, AgX color conversion, FBM noise, SDF shapes.

### Diegetic 3D Surface Textures & Transitions
- **`ctx.createSurfaceTexture({ width, height, bg, srgb, mipmaps, anisotropy, flipY, wrap, draw })`**: Returns `{ canvas, ctx, tex, update(), dispose() }` with mipmapping + 8× anisotropic filtering for crisp angled 3D inscriptions, paper prints, plaques, and architectural signage. Use `drawEngravedText(c2d, opts)` for recessed/beveled relief glyphs.
- **`createSurfaceTransition({ dur, linked: true, gridX, gridY, fov, deform, lightDir, ambient, specStrength, fresnel, shadowStrength, shadowOffset, backfaceTint, uniforms, onFrame, foley })`**
- **`createShaderTransition` / `createCompositeTransition`** and neutral built-ins: `"fade"`, `"portal-in"`, `"portal-out"`, `"morph-rect"`, `"zoom-through"`, `"iris"`.
- **Cues, Text, Audio**: `cue()`, `timelineWindow()`, `spring()`, `chase()`, `cameraTrack()`, `handFloat()`, `ctx.text()` (`.show()`, `.in3D()`), `ctx.sfx()`, `ctx.audio.param()`.

---

## 3. Common GLSL & WebGL2 Pitfalls

1. **WebGL2 FBO Rule**: Never attach `depthTexture: true` directly onto a `samples > 0` render target (use `ctx.stage()`'s decoupled `rt` + lazy `depthRt`).
2. **GLSL ES 3.00 Reserved Words**: Never name GLSL identifiers `coherent`, `sample`, `smooth`, `input`, `output`, `filter`, `active`, `common`, or `patch`.
3. **GLSL Headers**: `gfx.pass()` and `createShaderTransition()` auto-prepend `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` — never duplicate them, and always explicitly declare custom uniforms.
4. **RawShaderMaterial**: Prepend `"precision highp float;\n"` before shader library chunks (`GLSL_ATMOS`, `GLSL_SURFACE`, `GLSL_COLOR`, etc.). For explicit soft shadows in custom `RawShaderMaterial`, render geometry into a `2048×2048` `{ depth: true, depthTexture: true, samples: 0 }` target with `THREE.MeshDepthMaterial` and sample it via `sampleShadowPCF()`.
5. **Safe Frame & Contrast**: Keep floating overlay text inside `x: 120..1800`, `y: 110..960`, avoid bottom-right HUD `[1780..1920, 990..1080]`, and render 2D `Overlay` after `stage.render(...)`.
