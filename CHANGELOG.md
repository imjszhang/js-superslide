# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Presentation-First Layer 2 Recipes (`packages/superslide/src/recipes/present.js`)**:
  - `createMetricScene`: Animated KPI count-up cards with deterministic `spring` stagger, optional metric bars, and Beat 1 `SelectBox` accent highlight + `carry()` hook.
  - `createTimelineScene`: Multi-beat reversible horizontal roadmap progression with spine progress fill and `SelectBox` tracking.
  - `createGridScene`: Adaptive 2–6 card capability matrix with Beat 1 focus dimming and `SelectBox` lock-on + `carry()` hook.
  - `createSpotlightScene`: High-DPI procedural code/spec card paired with beat-synced callouts and smooth reversible line-range `SelectBox` highlight.
  - `decks/recipes-demo`: 5-slide interactive CJK + English presentation demonstrating full composition with Layer 2 recipes + Carry transitions.
- **Deterministic Physics & Audio Polish (`motion.js`, `audio/`)**:
  - Added stateless physics primitives (`spring`, `springVel`, `springSettle`, `ring`, `chase`, `cameraShake`, `handFloat`, `cameraTrack`) and `SelectBox.prototype.chase()`.
  - Added sidechain music ducking (`createMusicBus`, `scheduleDuck`, `DEFAULT_DUCK_PROFILES`), 240 Hz UI SFX highpass isolation, `score.loop` tail wrapping, and WAV peak ceiling enforcement (`maxPeak`).
- **GPU Shutter Blur, Carry Transitions, Oracle & Tooling (`gfx.js`, `transitions/carry.js`, `cli/`)**:
  - Added 3 Carry spatial transitions (`morph-rect`, `zoom-through`, `iris`) and default `carry()` hooks across all Layer 2 recipes.
  - Added 3 curated themes (`paper`, `ember`, `dusk`) and `cli/theme.js` (`superslide theme-from-image`).
  - Added linear-light GPU shutter accumulator (`--shutter`, `--samples`) and multi-worker parallel JPEG/PNG export (`--workers`).
  - Added `TextBlock.inspect()` automated legibility audit (`verify --strict`) and `cli/oracle.js` Video/Audio Oracle (`verify --strict`, `export --verify`, `verify-video`).
- **Showcase & Regression Suite (`test/*.test.js`)**:
  - Added capability showcase studies (`motion-demo`, `launch-film`, `launch-film-viral`, `domino-mosaic`, `one-dot`, `deep-zoom`) and Node native unit tests covering physics, audio, carry, shutter, themes, oracle, and presentation recipes.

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
