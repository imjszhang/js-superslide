# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Anti-Aliased Stage, Physical Atmosphere/Surface GLSL & Diegetic Surface Text (`stage.js`, `gfx.js`, `glsl.js`, `primitives.js`, `deck.js`)**:
  - Decoupled hardware `4× MSAA` color target (`stage.rt`, `depthTexture: false`) from a lazy separate non-MSAA depth target (`stage.depthRt`, allocated only when `aperture > 1e-4` or `forceDepth: true`), plus optional `prePost(rt, depthTex)` hook for linear-HDR compositing (e.g., volumetric sun shafts).
  - Upgraded `gfx.post()` with opt-in perceptual-luma **FXAA 3.11** (`aa: "fxaa"`, enabled by default in `stage.render()`) and wide-mip warm crimson-amber **physical film halation**.
  - Added self-contained, collision-free `GLSL_ATMOS` (`skyRadiance`, `cloudLayer`, `aerialPerspective`, `sunShaftScatter`) and `GLSL_SURFACE` (`paperGrain`, `stoneGrain`, `waterRipples`, `perturbNormal2`, `sampleShadowPCF`, `hemiBounceLight`) libraries.
  - Added `createSurfaceTexture()` (mipmapped + anisotropic Canvas2D texture handle) and `drawEngravedText()` for diegetic typography integrated onto custom GLSL 3D surfaces, also exposed on `ctx`.
- **3D Surface & Portal Transition Refinements + `decks/open-science` Cinema Benchmark (`transitions/surface.js`, `transitions/helpers.js`, `decks/open-science/`)**:
  - Updated `createSurfaceTransition()` so specular/Fresnel curl lighting applies strictly to actively bending/tilting geometry (preserving clean dark black levels on flat frames) with translucent frosted backfaces.
  - Extended `createPortalCompositor()` with optional feathered circular aperture masking (`circle`, `circleCenter`, golden rim glow) for concentric optical portal handoffs.
  - Rebuilt all 6 scenes (`s01-lens`..`s06-light`) and 4 custom 3D surface transitions in `decks/open-science/` using pure custom GLSL3 shaders, `GLSL_ATMOS`/`GLSL_SURFACE`, real GPU planar reflections, 2048×2048 shadows, and GPU Gray-Scott morphogenesis (strict GPU verify `PASS`, `One-Take Continuity 100/100`, Blind Critic `8.4/10 PASS` across all 8 axes with `0/5` vetoes).
- **Lighting Contrast & Palette Diversity Oracle Checks + Calibrated Cinema Blind Critic (`cli/oracle.js`, `deck.js`, `skills/superslide-author/`)**:
  - Extended `deck.test.sampleFrame()` with `p05Luma`, `p95Luma`, `satMean`, and `hueDeg`; added `FLAT_LIGHTING` (`lumaStd < 0.135` or `p05..p95 < 0.42`) and `PALETTE_MONOTONY` (3+ consecutive chromatic scenes near the same hue/luminance) diagnostics to `analyzeSceneCraft()`.
  - Added Stage 2.5 Hero Shot Lookdev Gate and the 5-veto / 8-axis (`>= 8.2/10`) calibrated Blind Visual Critic rubric to `skills/superslide-author/`.
- **Cinema 3D Stage, DoF Optics & Physical Surface Transitions (`stage.js`, `gfx.js`, `glsl.js`, `transitions/surface.js`, `motion.js`)**:
  - `ctx.stage(opts)` (`createStage`): First-class 3D stage with procedural offline PMREM Studio IBL presets (`darkfield`, `studio`, `gallery`, `warm`, `void`), soft-shadow 3-point lighting, exponential fog, WebGL2-safe `depthTexture` FBOs, `.look()`, `.projectQuad()`, and `.projectBox()`.
  - Golden-angle 12-tap Poisson bokeh Depth-of-Field (`aperture`, `focusDist`, `maxBlur`, `depth`) in `gfx.post()` and `PCFSoftShadowMap` renderer shadows.
  - `createSurfaceTransition`: Lit, shadowed 3D deformed surface transition base with automatic finite-difference surface normals, specular/Fresnel highlights, backface tint, single-hit cast shadow, and linked scene choreography.
  - `GLSL_OPTICS` (`fresnelSchlick`, `intersectPlane`, `chromaticSample`, `spectralDispersion`, `softRectShadow`) and second-based timeline `cue()` / `timelineWindow()` helpers.
- **Filmstrip Craft & One-Take Boundary Continuity Oracle (`cli/oracle.js`, `cli/headless.js`, `deck.js`, `text.js`)**:
  - 6-frame per-scene motion filmstrips (`scene-XX-*-strip.png`) and 6-frame One-Take boundary seam strips (`seam-XX-*-strip.png`).
  - `analyzeSceneCraft` (`PROSE_OVERLOAD`, `FLAT_TYPE_SCALE`, `PPT_SPLIT_MONOTONY`, `STAGNANT_SCENE`) and `analyzeBoundaryContinuity` (`SEAM_POP_IN`, `SEAM_POP_OUT`, `STAGNANT_TRANSITION`, `ABRUPT_MID_CUT`, `MISSING_CARRY_HOOK`, `INVALID_PORTAL_QUAD`, `POLARITY_SHOCK`, `REVERSE_ERROR`, 0–100 continuity score).
  - Honored `tr.def.linked ?? (trName !== "fade")` in `deck.js` so custom transitions run linked outgoing/incoming choreography (`s.exit` / `s.enter`) seamlessly across boundaries.
- **4-Stage Studio Production Workflow & `decks/open-science` Cinema Benchmark**:
  - Re-architected `skills/superslide-author/` into a 4-stage pipeline (Director Bible -> Lookdev & 3D Transitions -> Parallel Shot Engineering -> Filmstrip Verification & Zero-Source-Code Blind Visual Critic) and rebuilt `decks/open-science` as a 6-scene 3D optical instrument film.
- **Neutral Programmable Creative Primitives (`transitions/custom.js`, `gfx.js`, `primitives.js`, `text.js`)**:
  - `createShaderTransition` & `createCompositeTransition`: Author domain-specific GLSL or 3D transitions per deck with automatic `uCarryA`/`uCarryB` rect injection and declarative or programmatic audio `foley`.
  - `gfx.pingPong()`: Managed double-buffered simulation FBO pair with automatic resize and VRAM parking.
  - `FocusMarker`: Theme-agnostic focus indicator with 5 non-Figma visual grammars (`corners`, `underline`, `crosshair`, `spotlight`, `frame`) and spring `.chase()`.
  - Custom per-glyph `TextBlock.show(p, { style: fn })` callback and `glyphCount`/`lineCount`/`wordCount` getters.
- **Full Procedural Audio & PADsynth Engine (`packages/superslide/src/audio/`)**:
  - Added 17-texture lazy-cached PADsynth & shaped-noise loop library (`PAD_LIBRARY`, `getPadData`), FFT/crinkle/room-IR DSP primitives (`dsp.js`), and expanded `DEFAULT_SOUND_PACK` to 34 deterministic SFX & D-scale melodic instruments (`pluck`, `marimba`, `glass`).
  - Added context-agnostic multi-track transition Foley (`foley.js`) and continuous `audio.param("wind"|"water"|"hum"|"tension"|"speed")` modulation (`params.js`) across both live playback and `renderAudioMix` offline MP4 export.
- **Authoring Skill Overhaul & CLI Scaffold (`skills/superslide-author/`, `cli/`)**:
  - Rewrote `SKILL.md` and `references/craft.md` around Anti-Cloning rules, Domain Visual Grammar, Orthogonal Design Axes, and a mandatory Novelty Budget.
  - Upgraded `superslide new <deck>` to scaffold custom `transitions.js` (`createShaderTransition`), Layer 1 custom scenes, and `FocusMarker`, and added custom/unregistered transition telemetry to `cli/oracle.js`.
- **Presentation-First Layer 2 Recipes (`packages/superslide/src/recipes/present.js`)**:
  - `createMetricScene`, `createTimelineScene`, `createGridScene`, `createSpotlightScene`, and `decks/recipes-demo`.
- **Deterministic Physics, Shutter Blur, Carry Transitions, Oracle & Tooling**:
  - Stateless physics primitives (`motion.js`), sidechain music ducking, 240 Hz UI highpass, `score.loop` tail wrapping, WAV peak cap (`maxPeak`).
  - 3 neutral Carry transitions (`morph-rect`, `zoom-through`, `iris`), 3 themes (`paper`, `ember`, `dusk`), `theme-from-image`, linear-light GPU shutter accumulator (`--shutter`, `--samples`), parallel export (`--workers`), `TextBlock.inspect()`, and Video/Audio Oracle (`cli/oracle.js`).

### Removed
- Removed the 7 concrete legacy signature transitions (`fold`, `wash`, `flaps`, `slam`, `daybreak`, `line`, `tear`) from `BUILTIN_TRANSITIONS` so the core engine remains 100% style-neutral (`fade`, `portal-in`, `portal-out`, `morph-rect`, `zoom-through`, `iris`).

### Fixed
- Closed lingering HTTP keep-alive sockets in `cli/dev-server.js` and exited non-`dev` CLI commands cleanly in `cli/superslide.js`.

## [0.1.0] - 2026-12-09

### Added
- **Layer 1 Core Engine (`packages/superslide`)**:
  - WebGL2 / Three.js GPU presentation runtime (`gfx.js`) with managed FBOs, VRAM parking, shader pre-warming (`warmAll`), adaptive resolution scaling, and 6-mip Bloom + AgX/ACES post-processing (`post()`).
  - Instanced GPU typography (`text.js`, `fonts.js`) with rich spans, 7 animation presets, 28-tap blur, 3D placement (`.in3D()`), and Latin + CJK tokenization/wrapping with system fallback chains.
  - 10 spatial GPU transitions (`fade`, `portal-in`, `portal-out`, `fold`, `wash`, `flaps`, `slam`, `daybreak`, `line`, `tear`) with optional scene spatial hooks (`portal.in/out`, `anchor`).
  - Procedural Web Audio DSP, SFX sound pack, adaptive score synthesizer, and offline `OfflineAudioContext` mix renderer (`audio/`).
  - Scene/beat state machine (`deck.js`), presenter chrome (`ui.js`: inline/popup speaker notes, overview grid, auto-play, URL hash navigation), and `mountDeck()` entrypoint (`boot.js`).
- **Layer 2 Recipes (`superslide/recipes`)**:
  - Curated visual themes (`editorialDark`, `swissLight`, `cinemaWarm`, `blueprint`), GLSL backdrop passes, and slide factories (`createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`).
- **Layer 3 CLI & Verification (`cli/superslide.js`)**:
  - `dev`, `build`, `capture`, `verify`, `export`, and `new` commands.
- **Showcase & Authoring Skill**:
  - 7-slide `decks/showcase` reference presentation and `skills/superslide-author/SKILL.md`.
