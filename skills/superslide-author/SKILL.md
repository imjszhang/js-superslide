---
name: superslide-author
description: Author, visually verify, and build GPU-powered single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide for AI Agents

Use this workflow to create high-craft, GPU-rendered, zero-dependency single-file HTML presentations with `js-superslide`.
Read [references/craft.md](references/craft.md) for rhythm, continuity/carry, text legibility, and audio mixing standards before authoring custom scenes.

## 1. End-to-End Authoring Workflow

### Phase 0 · Concept Proposal (Before Coding)
For any new deck, propose **2–3 distinct visual concepts** instead of jumping straight into default recipe cards:
- **Core visual metaphor**: what spatial world or physical surface holds the presentation?
- **Theme / Look**: pick from `THEMES` (`editorialDark`, `swissLight`, `cinemaWarm`, `blueprint`, `paper`, `ember`, `dusk`), derive one from a product screenshot (`node cli/superslide.js theme-from-image shot.png`), or define a cohesive deck palette & lighting mood.
- **Carry thread**: what survives across scene boundaries (`morph-rect` / `zoom-through` / `iris` via `scene.carry(s)`, `portal-in`/`portal-out` target quads, `fold` landing `anchor`, `SelectBox.chase` visual lock-on, or a persistent spatial motif)?

Wait for concept selection when working interactively, or pick the strongest concept when asked to execute end-to-end.

### Phase 1 · Beat Sheet & Rhythm Contract
Before writing scene code, sketch a **beat sheet** (`sceneId · beats[] · dur/hold · what moves · what rests · what carries`):
- **Vary beat and hold durations**: contrast punchy action beats (`dur: 0.9–1.6s`) with calm reading holds (`hold: 2.5–5.0s`). Equal-length beats make even WebGL slides feel like a slideshow.
- **Include stillness windows**: let `handFloat` settle (`weight -> 0`) and text finish settling during reading holds so important statements land cleanly.
- **Declare boundary carry**: every transition should feel earned—use `portal-in`/`portal-out` with `portal.in(s)` / `portal.out(s)` or `fold` with `anchor(s)` for continuous camera/object carry, and reserve `fade` / `line` for deliberate breath or chapter breaks.

### Phase 2 · Scaffold & Author
1. **Scaffold a deck**
   ```bash
   node cli/superslide.js new <deck-name>
   ```
   This creates `decks/<deck-name>/{deck.config.js, index.js, scenes/, assets/}`.

2. **Author scenes under `decks/<deck-name>/scenes/`** and register them in `decks/<deck-name>/index.js`:
   - Use **Layer 2 Recipes** (`createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`) for clean typographic, narrative, comparison, and recap slides.
   - Use **Layer 1 Custom Scenes** (Three.js 3D, GLSL `gfx.pass()`, `gfx.post()` Bloom + AgX, `TextBlock.in3D()`, `motion.js` primitives, `SelectBox.chase`) for hero/climax slides.
   - Use deterministic `f(t)` motion functions (`spring`, `chase`, `cameraTrack`, `cameraShake`, `handFloat`) instead of stateful frame accumulators so `deck.test.seek()` and `export` remain 100% deterministic.

### Phase 3 · Mandatory Headless Visual & Oracle Verification Loop
```bash
node cli/superslide.js verify decks/<deck-name> --strict
```
- Read `decks/<deck-name>/.superslide-verify/verify-report.json`.
- Ensure `passed === true` (zero JS exceptions, zero WebGL/GLSL shader compile errors, and under `--strict` zero legibility `FAIL` items).
- Review automated `legibility` results (2D safe frame, rendered em height, HUD overlap, 3D perspective squash) and `rhythm` diagnostics (beat duration CV and transition diversity).
- Check per-scene `perfMs` (target `< 16ms` on hardware GPU; pass `--gpu` to use hardware WebGL on macOS Metal).
- **Visually inspect EVERY generated PNG screenshot** (`scene-XX-*.png` and `trans-XX-*.png`) using `read_file`:
  - Verify high contrast between foreground text and shader backdrop.
  - Verify CJK + English line breaks look balanced without awkward orphan lines.
  - Fix any layout, contrast, or transition defects and re-run `verify` until spotless.

### Phase 4 · Build & Optional Video Export
```bash
node cli/superslide.js build decks/<deck-name> --thumbs
# Optional deterministic MP4 + linear-light 180° shutter motion blur + parallel workers + audio Oracle check:
node cli/superslide.js export decks/<deck-name> --out dist/<deck-name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify
# Extract a WCAG-checked theme directly from a screenshot or key art:
node cli/superslide.js theme-from-image shot.png --out decks/<deck-name>/theme.js
# Or inspect any existing exported MP4:
node cli/superslide.js verify-video dist/<deck-name>.mp4
```
Use `--frame-format png` for lossless intermediate frames, `--shutter 0` to disable motion blur, or `--no-adaptive` to disable single-sample still-hold optimization. Deliver `dist/<deck-name>.html` (and `dist/<deck-name>.mp4` if requested).

---

## 2. API Quick Reference

### Mount a Deck (`decks/<name>/index.js`)
```js
import { mountDeck, createSynthAudio } from "superslide";
import { s1 } from "./scenes/s1.js";
import { s2 } from "./scenes/s2.js";

mountDeck({
  scenes: [s1, s2],
  makeAudio: () =>
    createSynthAudio({
      score: SCORE,       // optional continuous or per-scene score
      masterGain: 0.72,
      musicGain: 0.34,
      ducking: true,      // sidechain-duck music on impact / sub / whoosh
      uiHighpassHz: 240,  // keep UI clicks/selects out of music low-end
      maxPeak: 0.86,      // WAV export headroom cap
    }),
  hud: true,              // set false to hide bottom-right page counter
});
```

### Physics Motion & Camera Primitives (`import { ... } from "superslide"` or `"superslide/motion"`)
All functions are pure functions of time `t`:
- `spring(tau, zeta = 0.65, omega = 18)` — analytical second-order step response (underdamped `< 1`, critical `= 1`, overdamped `> 1`)
- `springVel(tau, zeta = 0.65, omega = 18)` — exact time derivative for squash & stretch or velocity accents
- `springSettle(zeta = 0.65, omega = 18, eps = 0.01, maxSec = 20)` — seconds until within `eps` of rest
- `ring(tau, decay = 8, omega = 24)` — damped sinusoidal micro-ringing
- `chase(t, keys, { zeta = 0.65, omega = 20, delay = 0 } = {})` — closed-form spring superposition across scalar or numeric-array keyframes (`[[t, v], ...]` or `[{ t, v }, ...]`)
- `cameraShake(t, t0, { ampX = 14, ampY = 10, ampRot = 0.008, decay = 9, freq = 26, seed = 1 } = {})` → `{ x, y, rot }`
- `handFloat(t, { ampX = 6, ampY = 4, ampRot = 0.0025, speed = 1, weight = 1, seed = 0 } = {})` → `{ x, y, rot }` (exact zeros when `weight <= 0`)
- `cameraTrack(t, keys, { defaultEase = ease.io3 } = {})` — keyframed `{ t, x, y, z?, zoom?, rot?, ease?, lead? }` → `{ x, y, z, zoom, rot }`

### Layer 2 Recipes (`import { ... } from "superslide/recipes"`)
- `THEMES`: `"editorialDark" | "swissLight" | "cinemaWarm" | "blueprint" | "paper" | "ember" | "dusk"`
- `createTitleScene({ id, title, kicker, headline, subtitle, theme, backdrop, enterWith, selectHeadline, notes })`
  - `backdrop`: `"aurora" | "radial" | "gradient" | "grid"`
- `createStatementScene({ id, title, statements: [{ kicker, text, sub, style, by, dur, note }], theme, backdrop, enterWith })`
- `createSplitScene({ id, title, leftTitle, leftBody, rightTitle, rightBody, leftRender?, rightRender?, leftTheme, rightTheme, initialSplit, enterWith, notes })`
- `createGalleryScene({ id, title, headline, subtitle, slideIds, theme, enterWith, notes })`
- `createMetricScene({ id, title, kicker, headline, subtitle, metrics: [{ value, from?, prefix?, suffix?, decimals?, label, detail?, bar?, accent? }], theme, backdrop, enterWith, notes })`
- `createTimelineScene({ id, title, kicker, headline, subtitle, steps: [{ tag?, title, body?, note?, dur?, hold? }], theme, backdrop, enterWith, notes })`
- `createGridScene({ id, title, kicker, headline, subtitle, cards: [{ tag?, title, body?, accent? }], columns?, focusIndex?, theme, backdrop, enterWith, notes })`
- `createSpotlightScene({ id, title, kicker, headline, filename?, code, callouts: [{ title, body, lines: [start, end], note? }], theme, backdrop, enterWith, notes })`
- `createBackdropPass(gfx, { style, colorA, colorB, accent, grain, gridScale })`
- `createEdgeTrigger()` → `{ reset(), once(key, cond, fn, s) }`

### Layer 1 Custom Scene Essentials (`import { ... } from "superslide"`)

#### Typography (`ctx.text(content, opts)`)
- `content`: plain string OR rich spans `[{ t: "Hello " }, { t: "World", color: "#4d7cff", font: "displayBold" }]`
- `font` presets: `display`, `displayBold`, `text`, `textMed`, `textBold`, `mono`, `monoMed`, `serif`, `serifIt`, `anton`, `jb`, `pixel`, `arial`, `arialBold`, `cjk`, `cjkBold`, `cjkSerif`
- `opts`: `{ x, y, size, font, color, align: "left"|"center"|"right", valign: "top"|"middle"|"bottom"|"base", leading, tracking, maxWidth, raster }`
- Animation: `tb.show(pIn, { style: "rise"|"blur"|"type"|"fade"|"scatter"|"track"|"drop", q: pOut, stagger: 0.45, by: "glyph"|"word"|"line" })`
- 3D placement: `const node = tb.in3D(0.0025, { gain: 1.5 }); scene.add(node);`

#### Graphics & Post-Processing (`ctx.gfx`)
- `const rt = ctx.gfx.target({ samples: 4, depth: true })` (automatically resized & VRAM-parked when >1 slide away)
- `const pass = ctx.gfx.pass(GLSL_NOISE + "void main(){ ... o = vec4(col, 1.); }", { uFoo: 0 })`
  - Built-in uniforms available in every `pass()`: `vUv`, `uRes`, `uTime`, output `o` (GLSL 300 es).
  - Never write `#version 300 es` or `out vec4 o;` inside `gfx.pass()` — the engine prepends the header automatically!
- `ctx.gfx.draw(scene, cam, rt, { color: 0x050810, alpha: 1 })`
- `ctx.gfx.post(rt, out, { exposure: 1.05, bloom: 0.55, threshold: 0.85, tone: "agx", vignette: 0.3, grain: 0.02, time: s.t })`

#### Primitives & Audio
- `new ctx.Rect({ x, y, w, h, color, tex, order })`
- `new ctx.SelectBox({ color, handle, line, knob, glow, fill })`
  - `.around(tb, pad).appear(t)` or `.set(x, y, w, h, rot)`
  - `.chase(t, keyframes, { pad, zeta, omega, delay, glowBase, glowPulse, pulseDecay })` — spring-tracks across `TextBlock` or `{ x, y, w, h }` targets with arrival glow pulse
- `ctx.rectOf(vec3Array, cam, ctx.view)` → `{ x, y, w, h }` in 2D virtual coords
- `ctx.createCanvasTexture(w, h)` → `{ canvas, ctx, tex }` for procedural 2D charts/diagrams
- `ctx.sfx("click" | "select" | "type" | "page" | "whoosh" | "chime" | "sub" | "impact", { gain, pitch, pan, duck, highpass })`

#### Spatial Transition Hooks
- **For `morph-rect` / `zoom-through` / `iris`**: implement `carry(s, side)` or `carry: { out(s), in(s) }` returning a `{ x, y, w, h, radius?, color? }` virtual rect, `{ cx, cy, r?, color? }` anchor, `TextBlock`, `Rect`, or `{ target, pad?, radius?, color? }` (helper: `carryFromText(tb, pad, extra)`). All 4 Layer 2 recipes provide default `carry()` hooks automatically.
- **For `portal-in`**: implement `portal: { in(s) { return { c: [tl, tr, br, bl], a, shade }; } }` where corners are clip-space `[nx, ny]` in `[-1, 1]`.
- **For `fold`**: implement `anchor(s) { return { x, y, size, angle }; }` in `1920×1080` virtual coords.
- **For interactive drag**: implement `pointer(type, px, py, s)` and return `true` on `"down"` when capturing pointer input.

---

## 3. Common Pitfalls to Avoid

1. **GLSL precision & headers**:
   - Inside `gfx.pass()`, `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` are already prepended automatically—never duplicate them.
   - Inside raw `new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3 })`, ALWAYS put `"precision highp float;\n"` **before** prepending `GLSL_NOISE` / `GLSL_COLOR` / `GLSL_SDF`!
2. **Writing sRGB into `gfx.post()`**: `gfx.post()` expects **linear HDR** input and applies `toSrgb()` at the end. When rendering 2D `Overlay` text, render `ov.render(out)` **after** `gfx.post(rtHdr, out, ...)` so UI/text stays razor-sharp and color-accurate!
3. **Forgetting `cam.aspect = ctx.gfx.aspect; cam.updateProjectionMatrix()`**: Always update 3D camera aspect in `resize()` and before projecting portal corners.
4. **Clearing depth over a shader backdrop**: When rendering a 3D `scene` on top of a fullscreen `pass()` into a depth-enabled FBO, ALWAYS pass `{ clear: false, clearDepth: true }` to `ctx.gfx.draw(scene, cam, rt, { clear: false, clearDepth: true })`—otherwise stale depth values from earlier frames will clip moving 3D meshes!
5. **Text overflow on narrow/wide screens**: Keep key typography inside the `1920×1080` safe box (`x: 120..1800`, `y: 110..960`) and always set `maxWidth` on multi-line body copy.
