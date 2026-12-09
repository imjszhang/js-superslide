# js-superslide

A modular **WebGL2 / Three.js GPU presentation engine** and **single-file HTML builder** extracted and engineered for AI agents.

Every slide renders on a single fullscreen `<canvas id="stage">` with instanced GPU typography (Latin + CJK), cinematic 6-mip Bloom + AgX/ACES post-processing, 10 spatial GPU transitions, procedural zero-asset Web Audio, presenter chrome, and a built-in headless Chrome verification loop.

---

## Prerequisites

- **Node.js ≥ 22** (uses built-in `WebSocket` for headless Chrome DevTools Protocol)
- **Google Chrome / Chromium** (required for `verify`, `capture`, and `export`; override path via `CHROME_PATH`)
- **ffmpeg** *(optional)* — required only for `export` to encode H.264 MP4 + AAC audio (override path via `FFMPEG_PATH`)

---

## Quick Start

```bash
npm install

# 1. Start live dev server (add ?quick to skip initial shader warm-up)
npm run dev

# 2. Run automated headless Chrome verification (PNG screenshots + shader error check + GPU ms/frame)
npm run verify

# 3. Capture slide overview thumbnails & build a zero-dependency single-file HTML presentation
node cli/superslide.js build decks/showcase --thumbs

# 4. Export a deterministic 1080p MP4 with procedural audio track (requires ffmpeg)
node cli/superslide.js export decks/showcase

# 5. Scaffold a brand-new deck
node cli/superslide.js new my-talk
```

The built artifact lands in `dist/showcase.html` — a single self-contained HTML file that runs completely offline in any WebGL2 browser.

---

## Project Layout

```text
js-superslide/
├── packages/superslide/        # Core GPU presentation engine ("superslide")
│   ├── fonts/                  # Bundled open-source fonts (Unbounded, Geist, Newsreader, Anton, JBMono, Pixel)
│   └── src/
│       ├── index.js            # Public barrel export
│       ├── math.js             # Easing curves, Mulberry32 PRNG, damping, color helpers
│       ├── glsl.js             # GLSL 300 es library (hash, noise, fbm, SDF, sRGB, blackbody)
│       ├── gfx.js              # WebGL2 renderer, managed FBOs, VRAM parking, Bloom + AgX post(), present()
│       ├── fonts.js            # Configurable font registry + automatic CJK fallback stack
│       ├── text.js             # Instanced GPU TextBlock (rich spans, CJK wrap, 28-tap blur, 7 presets, .in3D())
│       ├── viewport.js         # Virtual 1920×1080 responsive orthographic viewport & Overlay
│       ├── primitives.js       # Rect, SelectBox, projectRect (rectOf), createCanvasTexture, createTextSDF
│       ├── deck.js             # Scene/Beat state machine, warmAll, adaptive quality, snapshots, headless test API
│       ├── ui.js               # Presenter controls (notes, popup notes, overview grid, help, URL hash)
│       ├── boot.js             # mountDeck() entrypoint
│       ├── audio/              # Procedural Web Audio DSP, score synthesizer & zero-asset sound pack
│       ├── transitions/        # All 10 GPU transitions (fade, portal-in/out, fold, wash, flaps, slam, daybreak, line, tear)
│       └── recipes/            # Layer 2 agent-friendly slide factories, themes & shader backdrops
├── cli/
│   ├── superslide.js           # Unified CLI: dev | build | capture | verify | export | new
│   ├── bundle.js               # esbuild + single-file HTML inliner
│   ├── dev-server.js           # On-the-fly esbuild dev server
│   ├── export.js               # Deterministic MP4 + procedural audio exporter (CDP + ffmpeg)
│   ├── headless.js             # Native Chrome DevTools Protocol (CDP) verifier & thumbnail capturer
│   └── template.html           # Zero-chrome presentation shell
├── decks/showcase/             # 7-slide showcase deck exercising all layers & transitions
├── docs/ARCHITECTURE.md        # Detailed architectural blueprint & extraction notes
├── skills/superslide-author/   # Agent Skill for authoring SuperSlide decks
├── CHANGELOG.md                # Release notes
└── LICENSE                     # MIT License
```

---

## Presenter Shortcuts

| Key | Action |
|---|---|
| `→` / `Space` / `Enter` / Click | Advance beat or slide |
| `←` / `Backspace` / Right-click | Previous beat or slide (reverses transitions) |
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
