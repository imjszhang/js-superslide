# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
  - `dev` — on-the-fly `esbuild` HTTP dev server.
  - `build` — zero-dependency single-file offline HTML bundler with inlined fonts & assets.
  - `capture` — headless Chrome CDP thumbnail generator for the slide overview grid.
  - `verify` — automated headless Chrome verification loop capturing scene & transition PNGs, checking JS/WebGL/shader console errors, and measuring per-scene GPU ms/frame.
  - `export` — deterministic frame-by-frame H.264 MP4 + 48kHz stereo WAV/AAC audio exporter via `ffmpeg`.
  - `new` — starter deck scaffolding command.
- **Showcase & Authoring Skill**:
  - 7-slide `decks/showcase` reference presentation exercising Layer 1, Layer 2, and GPU transitions.
  - `skills/superslide-author/SKILL.md` for autonomous AI agent slide authoring.
