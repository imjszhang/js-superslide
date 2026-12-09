---
name: superslide-author
description: Author, visually verify, and build GPU-powered single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide for AI Agents

Use this workflow to create high-craft, GPU-rendered, zero-dependency single-file HTML presentations with `js-superslide`.

## 1. End-to-End Authoring Workflow

1. **Scaffold a deck**
   ```bash
   node cli/superslide.js new <deck-name>
   ```
   This creates `decks/<deck-name>/{deck.config.js, index.js, scenes/, assets/}`.

2. **Plan the narrative & visual rhythm first**
   - Aim for **6–12 scenes**, each with **1–3 beats** and clear speaker notes (`notes[]`).
   - Alternate visual density and pacing:
     - Use **Layer 2 Recipes** (`createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`) for clean typographic, narrative, comparison, and recap slides.
     - Use **Layer 1 Custom Scenes** (Three.js 3D, GLSL `gfx.pass()`, `gfx.post()` Bloom + AgX, `TextBlock.in3D()`, `SelectBox`) for 2–3 signature hero/climax slides.
   - Choose transitions (`enterWith`) deliberately to match narrative meaning—don't spam heavy transitions on every single slide:
     - Quiet cut / rhythm: `fade`, `line`
     - Spatial zoom / reveal: `portal-in`, `portal-out`
     - Thematic physical shifts: `fold`, `wash`, `flaps`, `slam`, `daybreak`, `tear`

3. **Author scenes under `decks/<deck-name>/scenes/`** and register them in `decks/<deck-name>/index.js`.

4. **Mandatory Headless Visual Verification Loop**
   ```bash
   node cli/superslide.js verify decks/<deck-name>
   ```
   - Read `decks/<deck-name>/.superslide-verify/verify-report.json`.
   - Ensure `passed === true` (zero JS exceptions and zero WebGL/GLSL shader compile errors).
   - Check per-scene `perfMs` (target `< 16ms` on hardware GPU; software SwiftShader headless runs slower, watch for extreme outliers).
   - **Visually inspect EVERY generated PNG screenshot** (`scene-XX-*.png` and `trans-XX-*.png`) using `read_file`:
     - Verify text never clips off the `1920×1080` safe frame (`x ∈ [110, 1810]`, `y ∈ [100, 960]`).
     - Verify high contrast between foreground text and shader backdrop.
     - Verify CJK + English line breaks look balanced without awkward orphan lines.
     - Fix any layout, contrast, or transition defects and re-run `verify` until spotless.

5. **Build the final single-file offline HTML (and optional MP4 video)**
   ```bash
   node cli/superslide.js build decks/<deck-name> --thumbs
   # Optional: deterministic 1080p MP4 with procedural soundtrack (requires ffmpeg)
   node cli/superslide.js export decks/<deck-name>
   ```
   Deliver `dist/<deck-name>.html` (and `dist/<deck-name>.mp4` if exported).

---

## 2. API Quick Reference

### Mount a Deck (`decks/<name>/index.js`)
```js
import { mountDeck, createSynthAudio } from "superslide";
import { s1 } from "./scenes/s1.js";
import { s2 } from "./scenes/s2.js";

mountDeck({
  scenes: [s1, s2],
  makeAudio: () => createSynthAudio(), // omit for silent deck
  hud: true,                           // set false to hide bottom-right page counter
});
```

### Layer 2 Recipes (`import { ... } from "superslide/recipes"`)
- `THEMES`: `"editorialDark" | "swissLight" | "cinemaWarm" | "blueprint"`
- `createTitleScene({ id, title, kicker, headline, subtitle, theme, backdrop, enterWith, selectHeadline, notes })`
  - `backdrop`: `"aurora" | "radial" | "gradient" | "grid"`
- `createStatementScene({ id, title, statements: [{ kicker, text, sub, style, by, dur, note }], theme, backdrop, enterWith })`
- `createSplitScene({ id, title, leftTitle, leftBody, rightTitle, rightBody, leftRender?, rightRender?, leftTheme, rightTheme, initialSplit, enterWith, notes })`
- `createGalleryScene({ id, title, headline, subtitle, slideIds, theme, enterWith, notes })`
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
- `new ctx.SelectBox({ color, handle, line, knob, glow, fill })` → `.around(tb, pad).appear(t)` or `.set(x, y, w, h, rot)`
- `ctx.rectOf(vec3Array, cam, ctx.view)` → `{ x, y, w, h }` in 2D virtual coords
- `ctx.createCanvasTexture(w, h)` → `{ canvas, ctx, tex }` for procedural 2D charts/diagrams
- `ctx.sfx("click" | "select" | "type" | "page" | "whoosh" | "chime" | "sub" | "impact", { gain, pitch, pan })`

#### Spatial Transition Hooks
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
