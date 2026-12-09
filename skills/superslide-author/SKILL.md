---
name: superslide-author
description: Author, visually verify, and build GPU-powered single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide for AI Agents

Use this workflow to invent **domain-native**, GPU-rendered, zero-dependency single-file HTML presentations with `js-superslide`.
Read [references/craft.md](references/craft.md) for orthogonal design axes, composable primitive skeletons, rhythm/continuity standards, and audio mixing discipline before authoring scenes.

---

## 0. Anti-Cloning Policy (Hard Rules)

1. **Do NOT inspect `inbox/` or other business `decks/`** (`showcase`, `aipoch-*`, `open-science-*`, etc.) to copy layout, scene order, or visual motifs when creating a new deck. Read only the engine API, this skill, and user-provided topic materials.
2. **Do NOT default to the `#2b5cff` `SelectBox` blue frame** unless the topic itself is a software/editor UI. Use `ctx.FocusMarker` (`"corners"` | `"underline"` | `"crosshair"` | `"spotlight"` | `"frame"`) or domain-native lighting, depth, and typography cues.
3. **Do NOT clone legacy deck archetypes** (`office -> tower -> boat -> dominoes -> pile`) or build wall-to-wall Layer 2 Recipe decks. Every new topic must derive its own spatial world, motion physics, and custom transitions.

---

## 1. End-to-End Authoring Workflow

### Phase 0 · Domain Visual Grammar Spec (Before Coding)
For any new deck, propose **2–3 genuinely distinct physical worlds** derived from the topic (never palette swaps of the same template), each declaring 5 axes:
1. **Physical Medium & Material**: If this subject were a real object or optical medium, what is it? (e.g. microscope slide, drafting vellum, CRT oscilloscope, ceramic relief, optical prism, letterpress print)
2. **Kinematics**: What physical inertia governs motion? (e.g. damped mechanical detents, viscous fluid drift, optical rack-focus, magnetic snap)
3. **Signature Custom Transitions**: 1–2 bespoke transitions authored in `decks/<name>/transitions.js` via `createShaderTransition()` / `createCompositeTransition()` with matching `foley`.
4. **Focus & Typography Grammar**: Non-Figma focus language (`FocusMarker` style or optical lighting) + custom color palette (or `theme-from-image`) + custom `TextBlock.show(p, { style: fn })` glyph kinetics.
5. **Acoustic Palette**: Curated subset from the 34-SFX bank, 17 PADsynth textures, and `audio.param()` continuous ambient layers.

#### Novelty Budget (Mandatory for Every New Deck)
- **Custom transitions ≥ 1–2**: Defined in `decks/<name>/transitions.js` and registered via `mountDeck({ transitions })`. Built-in neutral transitions (`fade`, `morph-rect`, `zoom-through`, `iris`, `portal-in`, `portal-out`) serve only as supporting connective tissue.
- **Native Layer 1 custom scenes ≥ 50%**: At least half of all slides must be authored directly with `gfx.pass()`, `gfx.pingPong()`, Three.js 3D, or procedural Canvas2D textures. Never place **3 consecutive** Layer 2 Recipe slides.
- **Bespoke kinetic/interactive mechanism ≥ 1**: At least one custom `TextBlock.show(p, { style: fn })`, live `gfx.pingPong()` simulation field, or topic-specific `pointer()` interaction.

Wait for concept selection when working interactively, or pick the strongest concept when asked to execute end-to-end.

### Phase 1 · Beat Sheet & Rhythm Contract
Before writing scene code, sketch a **beat sheet** (`sceneId · beats[] · dur/hold · what moves · what rests · what carries`):
- **Contrast beat and hold durations**: Mix punchy kinetic beats (`dur: 0.9–1.5s`) with calm reading holds (`hold: 2.5–5.0s`). Equal-length beats flatten pacing (`beatCV < 0.25` triggers a `verify` warning).
- **Schedule stillness windows**: Smoothly ramp `handFloat(..., { weight })` toward `0` and finish glyph motion during holds so key statements register cleanly.
- **Design cross-boundary carry**: Declare `carry(s, side)` for `morph-rect` / `zoom-through` / `iris` / custom shaders (`uCarryA`, `uCarryB`), or `portal.in(s)` / `portal.out(s)` for 3D quad continuity.

### Phase 2 · Scaffold & Author
1. **Scaffold a deck**
   ```bash
   node cli/superslide.js new <deck-name>
   ```
   This creates `decks/<deck-name>/{deck.config.js, index.js, transitions.js, scenes/{cover.js, stage.js}, assets/}` wired with a custom `createShaderTransition` starter and `FocusMarker`.
2. **Author scenes under `decks/<deck-name>/scenes/`** and register custom transitions in `decks/<deck-name>/transitions.js`:
   - **Layer 1 Custom Scenes (≥ 50%)**: `ctx.gfx.pass()`, `ctx.gfx.pingPong()`, Three.js 3D + `ctx.gfx.post()` Bloom/AgX, `TextBlock.in3D()`, custom `TextBlock.show(p, { style: fn })`, `FocusMarker`, `motion.js` deterministic physics.
   - **Layer 2 Recipes (Supporting Information Slides)**: `createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`, `createMetricScene`, `createTimelineScene`, `createGridScene`, `createSpotlightScene` for structured/dense data slides.
   - Keep `update(s)` purely functional in `s.t` and `s.p[i]` so reverse navigation, `deck.test.seek()`, and `export` remain 100% deterministic.

### Phase 3 · Mandatory Headless Visual & Oracle Verification Loop
```bash
node cli/superslide.js verify decks/<deck-name> --gpu --strict
```
- Inspect `decks/<deck-name>/.superslide-verify/verify-report.json`.
- Confirm `passed === true` (zero JS exceptions, zero WebGL/GLSL shader compile errors, zero `--strict` legibility `FAIL`s).
- Review `legibility` telemetry (2D safe frame, min em size, HUD overlap, 3D perspective squash) and `rhythm` diagnostics (`beatCv`, `nonFadeRatio`, `customTransitionCount`).
- Target `< 16ms` per-scene `perfMs` under `--gpu`.
- **Visually inspect EVERY generated PNG screenshot** (`scene-XX-*.png` and `trans-XX-*.png`) via `read_file`: verify contrast over shaders/bloom, CJK + English line breaks, and clean transition blends. Fix issues and re-run until spotless.

### Phase 4 · Build & Optional Video Export
```bash
node cli/superslide.js build decks/<deck-name> --thumbs --gpu
# Deterministic MP4 with 180° GPU linear shutter blur & Audio/Video Oracle:
node cli/superslide.js export decks/<deck-name> --out dist/<deck-name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify
# Extract WCAG-checked palette from key art or screenshot:
node cli/superslide.js theme-from-image shot.png --out decks/<deck-name>/theme.js
# Inspect any existing MP4:
node cli/superslide.js verify-video dist/<deck-name>.mp4
```

---

## 2. API Quick Reference

### Mount a Deck (`decks/<name>/index.js`)
```js
import { mountDeck, createSynthAudio } from "superslide";
import { CUSTOM_TRANSITIONS } from "./transitions.js";
import { cover } from "./scenes/cover.js";
import { stage } from "./scenes/stage.js";

mountDeck({
  scenes: [cover, stage],
  transitions: CUSTOM_TRANSITIONS,
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,       // optional continuous or per-scene score
      masterGain: 0.72,
      musicGain: 0.34,
      ducking: true,      // sidechain-duck music on impact / sub / whoosh / boom
      uiHighpassHz: 240,  // keep UI SFX out of music low-end
      maxPeak: 0.86,      // WAV export headroom cap
    }),
  hud: true,              // set false to hide bottom-right page counter
});
```

### Neutral Built-in Transitions & Custom Factories (`"superslide"` or `"superslide/transitions"`)
- **6 Neutral Built-ins**: `"fade"`, `"morph-rect"`, `"zoom-through"`, `"iris"`, `"portal-in"`, `"portal-out"`.
- **`createShaderTransition({ dur, frag, uniforms, onFrame, defines, foley })`**:
  - `frag` receives built-ins `vUv`, `uRes`, `uTime`, `o` (from `gfx.pass`) plus `tA`, `tB`, `p`, `uAsp`, `uCarryA`, `uCarryB` (`vec4(u0, v0, uvW, uvH)`).
  - `foley`: either declarative `{ pad, filter, q, freq: [f0, f1, f2], gain, pan, tone: { pad, harm, gain }, hits: [{ sfx, at, gain, rate, pan, bus }], duck: { at, profile } }` or function `(tools, meta) => void`.
- **`createCompositeTransition({ dur, setup, render, start, dispose, foley })`**: multi-pass / Three.js 3D custom transitions with automatic `p <= 0` / `p >= 1` fast-paths.
- **Carry & Portal Scene Hooks**:
  - `carry(s, side)` or `carry: { out(s), in(s) }` → `{ x, y, w, h, radius?, color? }`, `{ cx, cy, r? }`, `TextBlock`, `Rect`, or `carryFromText(tb, pad)`.
  - `portal: { in(s), out(s) }` → `{ c: [tl, tr, br, bl], a, shade }` in clip-space `[-1, 1]`.
  - `pointer(type, px, py, s)` → return `true` on `"down"` to capture pointer drag.

### Physics Motion & Camera Primitives (`"superslide"` or `"superslide/motion"`)
All pure functions of time `t`:
- `spring(tau, zeta = 0.65, omega = 18)` / `springVel(...)` / `springSettle(...)`
- `ring(tau, decay = 8, omega = 24)`
- `chase(t, keys, { zeta = 0.65, omega = 20, delay = 0 } = {})`
- `cameraShake(t, t0, { ampX, ampY, ampRot, decay, freq, seed } = {})` → `{ x, y, rot }`
- `handFloat(t, { ampX, ampY, ampRot, speed, weight, seed } = {})` → `{ x, y, rot }` (`0` when `weight <= 0`)
- `cameraTrack(t, keys, { defaultEase } = {})` → `{ x, y, z, zoom, rot }`

### Typography (`ctx.text(content, opts)`)
- `content`: plain string OR rich spans `[{ t: "Hello " }, { t: "World", color: "#...", font: "displayBold" }]`.
- `font` presets: `display`, `displayBold`, `text`, `textMed`, `textBold`, `mono`, `monoMed`, `serif`, `serifIt`, `anton`, `jb`, `pixel`, `arial`, `arialBold`, `cjk`, `cjkBold`, `cjkSerif`.
- Read-only counts: `tb.glyphCount`, `tb.lineCount`, `tb.wordCount`.
- Animation: `tb.show(pIn, { style, q: pOut, stagger, by: "glyph"|"word"|"line", seed, easeIn, easeOut })`:
  - Built-in styles: `"rise"`, `"blur"`, `"type"`, `"fade"`, `"scatter"`, `"track"`, `"drop"`.
  - **Custom per-glyph callback**: pass `style(g, out, { tin, tout, ei, eo, idx, total, p, q, seed, box })` to mutate `out.{ dx, dy, scale, sx, sy, rot, skew, alpha, blur, clip, r, g, b }`.
- 3D placement: `const node = tb.in3D(0.0025, { gain: 1.5 }); scene.add(node);`

### Graphics, Simulation & Focus Primitives (`ctx.gfx`, `ctx.FocusMarker`)
- `ctx.gfx.target({ samples, depth, mips, scale })` — auto-resized & VRAM-parked FBO.
- `ctx.gfx.pingPong({ scale, w, h, type, filter, wrap, depth })` → `{ read, write, texture, swap(), clear(color, alpha), dispose() }` for iterative GPU simulation.
- `ctx.gfx.pass(fragBody, uniformsInit)` — GLSL 300 es fullscreen pass (`vUv`, `uRes`, `uTime`, `o` auto-prepended).
- `ctx.gfx.draw(scene, cam, rt, { clear, clearDepth, color, alpha })`
- `ctx.gfx.post(rt, out, { exposure, bloom, threshold, radius, tone: "agx"|"aces", contrast, saturation, vignette, grain, ca, halation, lift, gain, time })`
- `new ctx.FocusMarker({ style: "corners"|"underline"|"crosshair"|"spotlight"|"frame", color, line, corner, radius, glow, fill })` — theme-agnostic focus primitive with `.around()`, `.appear()`, `.chase()`, `.style()`, `.dispose()`.
- `new ctx.Rect(...)`, `new ctx.SelectBox(...)` (reserve for software/editor UI metaphors), `ctx.rectOf(pts, cam, ctx.view)`, `ctx.createCanvasTexture(w, h)`, `ctx.createTextSDF(...)`.

### Procedural Audio (`ctx.sfx`, `ctx.audio.param`)
- `ctx.sfx(name, { gain, pitch, pan, duck, highpass })` — 34 built-in procedural SFX (mechanical, paper/physical, water, harmonic/optical, low-end impacts, Karplus-Strong `pluck` / `marimba` / `glass`).
- `ctx.audio.param("wind" | "water" | "hum" | "tension" | "speed", value, { hold })` — continuous PADsynth ambient/tension modulation in both live playback and offline MP4 export.

### Layer 2 Recipes (`import { ... } from "superslide/recipes"`)
Use sparingly for dense information slides (never >2 consecutive recipe slides):
`createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`, `createMetricScene`, `createTimelineScene`, `createGridScene`, `createSpotlightScene`, `THEMES`, `createBackdropPass`, `createEdgeTrigger`.

---

## 3. Common Pitfalls to Avoid

1. **GLSL precision & headers**:
   - Inside `gfx.pass()` and `createShaderTransition()`, `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` are already prepended automatically — never duplicate them.
   - Inside raw `new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3 })`, ALWAYS put `"precision highp float;\n"` **before** prepending `GLSL_NOISE` / `GLSL_COLOR` / `GLSL_SDF`.
2. **Writing sRGB into `gfx.post()`**: `gfx.post()` expects **linear HDR** input and applies `toSrgb()` at the end. Render 2D `Overlay` text **after** `gfx.post(rtHdr, out, ...)` so UI/text stays razor-sharp and color-accurate.
3. **Forgetting `cam.aspect = ctx.gfx.aspect; cam.updateProjectionMatrix()`**: Always update 3D camera aspect in `resize()` and before projecting portal corners.
4. **Clearing depth over a shader backdrop**: When drawing a 3D `scene` over a fullscreen `pass()` into a depth FBO, ALWAYS pass `{ clear: false, clearDepth: true }` to `ctx.gfx.draw(...)`.
5. **Text overflow & HUD collisions**: Keep primary typography inside `x: 120..1800`, `y: 110..960`, avoid the bottom-right HUD zone `[1780..1920, 990..1080]`, and always set `maxWidth` on multi-line blocks.
