# js-superslide

A modular **WebGL2 / Three.js Cinema v3.3 presentation engine** and **single-file HTML builder** extracted and engineered for AI agents.

Every slide renders on a single fullscreen `<canvas id="stage">` with unified 3D shadow/reflection/IBL stages, procedural GLSL & instanced geometry helpers, GPU typography (Latin + automatic CJK subsetting via `subset-font`), cinematic SSAO + depth shafts + DoF + 6-mip Bloom + Halation + AgX post-processing, `createLiveTransition` / `createDepthTransition` / `createSurfaceTransition` factories, adaptive `hud: "auto"` contrast probing, procedural zero-asset Web Audio (explicit `null` silence, `audio.param()`, transition Foley & sidechain ducking), presenter chrome, and a built-in headless Chrome verification & narrative script loop.

---

## Prerequisites

- **Node.js ≥ 22** (uses built-in `WebSocket` for headless Chrome DevTools Protocol)
- **Google Chrome / Chromium** (required for `verify`, `capture`, and `export`; override path via `CHROME_PATH`)
- **ffmpeg** *(optional)* — required for `export` / `verify-video` H.264 MP4 + AAC audio encoding/auditing, and used when available for 200% zoom verification crops during `superslide run` (override path via `FFMPEG_PATH`)

---

## Quick Start

```bash
npm install

# 1. Start live dev server (add ?quick to skip initial shader warm-up)
npm run dev

# 2. Fast previz & narrative script check during scene blocking
node cli/superslide.js script decks/showcase
node cli/superslide.js verify decks/showcase --gpu --previz

# 3. Full automated headless Chrome verification (evo quads, One-Take seam strips, shader/legibility/craft audit, runtime script-sheet.md)
node cli/superslide.js verify decks/showcase --gpu --strict

# 4. Capture slide overview thumbnails & build a zero-dependency single-file HTML presentation
node cli/superslide.js build decks/showcase --thumbs --gpu

# 5. Extract deck-specific CJK .woff2 subsets (when using custom CJK fonts)
node cli/superslide.js subset-fonts decks/my-deck --write

# 6. Author simple structured slides with optional Layer 2 recipes
node cli/superslide.js verify decks/recipes-demo --gpu --strict
node cli/superslide.js build decks/recipes-demo --thumbs --out dist/recipes-demo.html

# 7. Export a deterministic 1080p MP4 with 180° GPU linear shutter blur & Oracle verification (requires ffmpeg)
node cli/superslide.js export decks/showcase --gpu --shutter 180 --workers 4 --frame-format jpeg --verify

# 8. Extract a WCAG-checked theme directly from an image or product screenshot
node cli/superslide.js theme-from-image shot.png --out decks/my-talk/theme.js

# 9. Scaffold a brand-new deck
node cli/superslide.js new my-talk

# 10. Run the isolated 4-stage AI studio workflow (default: full auto; stores runs in ~/.cache/js-superslide/runs)
node cli/superslide.js run --slug my-talk --prompt "Build a standalone visual essay on ..." --source facts.md
node cli/superslide.js run status <runId|runRoot>
node cli/superslide.js run adopt <runId|runRoot> --html-only
```

The built artifact lands in `dist/<deck>.html` — a single self-contained HTML file that runs completely offline in any WebGL2 browser. For isolated-mode options (`--brief`, `--pause-after-stage1`, `list`, `resume`, `adopt`, `SUPERSLIDE_RUNS_DIR`), run `node cli/superslide.js run --help` or see [`skills/superslide-author/references/isolated-runner.md`](skills/superslide-author/references/isolated-runner.md).

---

## Sample Decks

### Interactive Presentations (Presenter-Paced, Reversible, Single-File HTML)
- [`decks/deep-time/`](decks/deep-time/index.js) — **Cinema v2.5 flagship visual essay** exercising `ctx.stage()` soft shadows & Kaplanyan `specularAA`, `GLSL_MEDIUM` ocean waves/glints, volumetric `shafts`, `createInstancedField`, `createSurfaceRibbon`, live peer previews, and depth/surface transitions.
- [`decks/showcase/`](decks/showcase/index.js) — 7-slide interactive showcase exercising Three.js 3D stages, interactive drag split-screen, `portal-in` / `zoom-through` / `iris` neutral transitions, bespoke `createShaderTransition` transitions (`prism-wipe`, `horizon-sweep`), and `ctx.snapshots` gallery.
- [`decks/recipes-demo/`](decks/recipes-demo/index.js) — 5-slide CJK + English deck demonstrating optional Layer 2 recipes (`Title`, `Metric`, `Grid`, `Timeline`, `Spotlight`) and `morph-rect` / `zoom-through` / `iris` Carry transitions.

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
│       ├── glsl.js             # GLSL 300 es library (GLSL_MATH, GLSL_MEDIUM, GLSL_ATMOS, GLSL_OPTICS, SDF, hash, noise, sRGB)
│       ├── geo.js              # High-density geometry helpers (createInstancedField, mergeGeometries, createParametricSurface, createSurfaceRibbon)
│       ├── gfx.js              # WebGL2 renderer, FBOs, pingPong(), VRAM parking, SSAO + Shafts + DoF + Bloom + AgX post(), GPU linear shutter accumulator
│       ├── stage.js            # First-class 3D Cinema Stage (`ctx.stage`): managed PCF shadows, specularAA, height fog, reflection(), PMREM IBL presets & DoF integration
│       ├── fonts.js            # Configurable font registry + embedded CJK subset & fallback stack
│       ├── text.js             # Instanced GPU TextBlock (rich spans, CJK wrap, custom show() fn, 28-tap blur, .in3D(), inspect())
│       ├── viewport.js         # Virtual 1920×1080 responsive orthographic viewport & Overlay
│       ├── primitives.js       # Rect, SelectBox, FocusMarker, projectRect, createCanvasTexture, createSurfaceTexture, createTextSDF
│       ├── deck.js             # Scene/Beat state machine, livePreview pre-rendering, adaptive hud: "auto", warmAll, snapshots, shutter export hooks
│       ├── ui.js               # Presenter controls (notes, popup notes, overview grid, help, URL hash)
│       ├── boot.js             # mountDeck() entrypoint
│       ├── audio/              # Procedural Web Audio DSP, PADsynth, 34 SFX, custom transition Foley, audio.param(), null silence, ducking & WAV mix
│       ├── transitions/        # 6 neutral spatial primitives + createLiveTransition, createDepthTransition, createSurfaceTransition, createShader/CompositeTransition
│       └── recipes/            # Optional Layer 2 lightweight recipes (Title, Statement, Split, Gallery, Metric, Timeline, Grid, Spotlight), 7 THEMES & backdrops
├── cli/
│   ├── superslide.js           # Unified CLI: dev | build | capture | verify | script | subset-fonts | export | verify-video | theme-from-image | new | run
│   ├── isolated/               # Isolated js-agent-runtime orchestrator (`superslide run [list|status|resume|adopt]`), sandbox staging, scope routing & syntax recovery
│   ├── bundle.js               # esbuild + single-file HTML & CJK font-subset inliner
│   ├── dev-server.js           # On-the-fly esbuild dev server
│   ├── export.js               # Parallel headless Chrome H.264 MP4 + 180° shutter blur + AAC audio exporter
│   ├── font-subset.js          # CJK glyph extractor & .woff2 subsetter (subset-font / hb-subset / pyftsubset)
│   ├── headless.js             # Native Chrome CDP verifier: scene-*-evo.png quads, One-Take seam strips, legibility audit, runtime script sheet & thumbnails
│   ├── oracle.js               # Rhythm, Anti-PPT craft, One-Take Boundary Continuity, temporal frame energy & WAV Video Oracle
│   ├── script-sheet.js         # Static & runtime Markdown narrative script sheet extractor & structural verifier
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
