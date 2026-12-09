# js-superslide

A modular **WebGL2 / Three.js GPU presentation engine** and **single-file HTML builder** extracted and engineered for AI agents.

Every slide renders on a single fullscreen `<canvas id="stage">` with instanced GPU typography (Latin + CJK + custom per-glyph hooks), cinematic 6-mip Bloom + AgX/ACES post-processing, `gfx.pingPong()` simulation buffers, 6 neutral spatial transitions + `createShaderTransition` / `createCompositeTransition` factories, procedural zero-asset Web Audio with custom transition Foley & sidechain ducking, presenter chrome, and a built-in headless Chrome verification & legibility loop.

---

## Prerequisites

- **Node.js ≥ 22** (uses built-in `WebSocket` for headless Chrome DevTools Protocol)
- **Google Chrome / Chromium** (required for `verify`, `capture`, and `export`; override path via `CHROME_PATH`)
- **ffmpeg** *(optional)* — required only for `export` / `verify-video` to encode or audit H.264 MP4 + AAC audio (override path via `FFMPEG_PATH`)

---

## Quick Start

```bash
npm install

# 1. Start live dev server (add ?quick to skip initial shader warm-up)
npm run dev

# 2. Run automated headless Chrome verification (PNG screenshots + shader error check + strict text legibility audit)
node cli/superslide.js verify decks/showcase --gpu --strict

# 3. Capture slide overview thumbnails & build a zero-dependency single-file HTML presentation
node cli/superslide.js build decks/showcase --thumbs

# 4. Author with Layer 2 recipes (title, metrics, grid, timeline, code spotlight, carry transitions)
node cli/superslide.js verify decks/recipes-demo --gpu --strict
node cli/superslide.js build decks/recipes-demo --thumbs --out dist/recipes-demo.html

# 5. Export a deterministic 1080p MP4 with 180° GPU linear shutter blur & Oracle verification (requires ffmpeg)
node cli/superslide.js export decks/showcase --gpu --shutter 180 --workers 4 --frame-format jpeg --verify

# 6. Extract a WCAG-checked theme directly from an image or product screenshot
node cli/superslide.js theme-from-image shot.png --out decks/my-talk/theme.js

# 7. Scaffold a brand-new deck
node cli/superslide.js new my-talk
```

The built artifact lands in `dist/<deck>.html` — a single self-contained HTML file that runs completely offline in any WebGL2 browser.

---

## Sample Decks

### Interactive Presentations (Presenter-Paced, Reversible, Single-File HTML)
- [`decks/showcase/`](decks/showcase/index.js) — Flagship 7-slide interactive showcase exercising Three.js 3D stages, interactive drag split-screen, `portal-in` / `zoom-through` / `iris` neutral transitions, bespoke `createShaderTransition` transitions (`prism-wipe`, `horizon-sweep`), and `ctx.snapshots` gallery.
- [`decks/recipes-demo/`](decks/recipes-demo/index.js) — 5-slide CJK + English presentation composed purely with Layer 2 recipes (`Title`, `Metric`, `Grid`, `Timeline`, `Spotlight`) and `morph-rect` / `zoom-through` / `iris` Carry transitions.

### Engine Capability & Single-Take Stress Studies
- [`decks/motion-demo/`](decks/motion-demo/index.js) — Multi-beat showcase of deterministic `spring`, `chase`, `cameraTrack`, and `SelectBox.chase` physics.
- [`decks/launch-film/`](decks/launch-film/index.js) & [`decks/launch-film-viral/`](decks/launch-film-viral/index.js) — High-tempo continuous score + seamless circular-loop launch film studies.
- [`decks/domino-mosaic/`](decks/domino-mosaic/index.js), [`decks/one-dot/`](decks/one-dot/index.js), [`decks/deep-zoom/`](decks/deep-zoom/index.js) — WebGL2/Three.js GPU stress studies (10,048 instanced 3D tiles, pure analytical GLSL SDF morphing, and 320× float64-anchored continuous scale zoom).

---

## Project Layout

```text
js-superslide/
├── packages/superslide/        # Core GPU presentation engine ("superslide")
│   ├── fonts/                  # Bundled open-source fonts (Unbounded, Geist, Newsreader, Anton, JBMono, Pixel)
│   └── src/
│       ├── index.js            # Public barrel export
│       ├── math.js             # Easing curves, Mulberry32 PRNG, damping, color helpers
│       ├── motion.js           # Deterministic physics (spring, springVel, chase, ring, cameraShake, handFloat, cameraTrack, cue, planShutterSteps)
│       ├── glsl.js             # GLSL 300 es library (hash, noise, fbm, SDF, sRGB, blackbody, GLSL_OPTICS)
│       ├── gfx.js              # WebGL2 renderer, FBOs, pingPong(), VRAM parking, Bloom + DoF + AgX post(), GPU linear shutter accumulator
│       ├── stage.js            # First-class 3D Cinema Stage (`ctx.stage`): soft shadows, procedural PMREM Studio IBL presets, fog & DoF integration
│       ├── fonts.js            # Configurable font registry + automatic CJK fallback stack
│       ├── text.js             # Instanced GPU TextBlock (rich spans, CJK wrap, custom show() fn, 28-tap blur, .in3D(), inspect())
│       ├── viewport.js         # Virtual 1920×1080 responsive orthographic viewport & Overlay
│       ├── primitives.js       # Rect, SelectBox, FocusMarker, projectRect, createCanvasTexture, createTextSDF
│       ├── deck.js             # Scene/Beat state machine, warmAll, adaptive quality, snapshots, shutter export hooks
│       ├── ui.js               # Presenter controls (notes, popup notes, overview grid, help, URL hash)
│       ├── boot.js             # mountDeck() entrypoint
│       ├── audio/              # Procedural Web Audio DSP, PADsynth, 34 SFX, custom transition Foley, audio.param(), sidechain ducking & offline mix
│       ├── transitions/        # 6 neutral spatial transitions + createShaderTransition, createCompositeTransition & createSurfaceTransition (3D lit/shadowed surfaces)
│       └── recipes/            # Layer 2 agent recipes (Title, Statement, Split, Gallery, Metric, Timeline, Grid, Spotlight), 7 THEMES & backdrops
├── cli/
│   ├── superslide.js           # Unified CLI: dev | build | capture | verify | export | verify-video | theme-from-image | new
│   ├── bundle.js               # esbuild + single-file HTML inliner
│   ├── dev-server.js           # On-the-fly esbuild dev server
│   ├── export.js               # Parallel headless Chrome H.264 MP4 + 180° shutter blur + AAC audio exporter
│   ├── headless.js             # Native Chrome CDP verifier: 6-frame filmstrips, One-Take seam strips, legibility audit & thumbnail capturer
│   ├── oracle.js               # Rhythm, Anti-PPT craft, One-Take Boundary Continuity, temporal frame energy & WAV Video Oracle
│   ├── theme.js                # K-means color extractor & WCAG-compliant theme builder
│   └── template.html           # Zero-chrome presentation shell
├── decks/                      # Interactive presentations & GPU capability studies
├── test/                       # Node native unit test suite (node --test test/*.test.js)
├── docs/ARCHITECTURE.md        # Detailed architectural blueprint
├── skills/superslide-author/   # Agent Skill & craft specification for autonomous AI authoring
├── CHANGELOG.md                # Release notes
└── LICENSE                     # MIT License
```

---

## Presenter Shortcuts

| Key | Action |
|---|---|
| `→` / `Space` / `Enter` / Click | Advance beat or slide |
| `←` / `Backspace` / Right-click | Previous beat or slide (reverses transitions & beats) |
| `O` | Toggle slide overview grid |
| `N` | Toggle inline speaker notes |
| `P` | Open speaker notes in second window |
| `A` | Toggle auto-play |
| `M` | Mute / unmute procedural audio |
| `F` | Fullscreen |
| `.` or `B` | Toggle black screen |
| `?` or `H` | Keyboard shortcut help |

---

## License & Credits

Released under the [MIT License](LICENSE).

Bundled open-source fonts under `packages/superslide/fonts/`:
- **Unbounded**, **Geist**, **Geist Mono**, **Newsreader**, **Anton**, **JetBrains Mono**, and **Pixel (Silkscreen)** — each distributed under its respective open-source font license (SIL Open Font License).
