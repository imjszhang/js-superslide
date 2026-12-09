---
name: superslide-author
description: Author, visually verify, and build GPU-powered single-file HTML presentations using the js-superslide engine. Use whenever the user asks to create a SuperSlide deck, cinematic WebGL2 presentation, or interactive slide deck in this repository.
---

# SuperSlide Authoring Guide for AI Agents

Use this workflow to invent **domain-native, cinema-grade**, GPU-rendered, zero-dependency single-file HTML presentations with `js-superslide`.
Read [references/craft.md](references/craft.md) for orthogonal design axes, `ctx.stage()` / `createSurfaceTransition()` cookbooks, Anti-PPT red lines, One-Take continuity rules, and audio discipline before authoring scenes.

---

## 0. Hard Creative & Anti-Cloning Policy

1. **Do NOT inspect `inbox/` or other business `decks/`** (`showcase`, `aipoch-*`, `open-science-*`, etc.) to copy layout, scene order, or visual motifs when creating a new deck. Read only the engine API, this skill, and user-provided topic materials.
2. **Do NOT build "PPT with WebGL wallpaper"**:
   - **Zero screen prose**: Never put explanations or multi-sentence paragraphs on slides. Keep screen copy minimal (`≤ 25` CJK chars / `≤ 18` words per beat) and put full narration in `notes[]`.
   - **Full-bleed 100% visual stage**: Never repeat consecutive `left-text / right-diagram` split layouts (`PPT_SPLIT_MONOTONY`). Fill the frame with lit 3D worlds (`ctx.stage()`) or deep procedural optics shaders, placing oversized `96–180px` headlines + `24–28px` micro-annotations in clean negative space (`scaleRatio ≥ 3.0×`).
   - **Show, Don't Tell (`cue()` + `delay`)**: Mix `dur: 2.5–6.5s` physical world transformations with `delay` so lighting, 3D geometry, or GPU fields act *before* the punchline headline settles.
3. **Do NOT default to the `#2b5cff` `SelectBox` blue frame** unless the topic itself is a software/editor UI. Use `ctx.FocusMarker` (`"corners"` | `"underline"` | `"crosshair"` | `"spotlight"` | `"frame"`) or physical stage lighting/depth cues.
4. **Physical 3D transitions & One-Take continuity**:
   - Prefer **`createSurfaceTransition()`** (real 3D surface deformation with normals, specular highlights, backface material, and cast shadows) or **`portal-in` / `portal-out`** with `stage.projectQuad()` over flat 2D UV fades/wipes.
   - Every adjacent scene pair `A -> B` must honor a **One-Take Handoff Contract** (verified by `One-Take Continuity` seam strips & `seamInDiff`/`seamOutDiff` checks).

---

## 1. Four-Stage Studio Production Workflow

**Never write all scenes in one crammed single turn.** Execute these 4 isolated stages cleanly:

### Stage 1 · Director's Bible (`decks/<name>/director-bible.md` — Zero Code)
Define 2–3 distinct physical worlds and lock the winning concept before coding:
1. **World & Material Grammar**: Medium, light rig (`ibl`: `"darkfield"` / `"studio"` / `"gallery"` / `"warm"`), typography pair, acoustic signature.
2. **Screen Copy vs. `notes[]` Split**: Every beat lists exact screen glyphs (`≤ 20` CJK chars / `≤ 15` words) separately from spoken `notes[]`.
3. **Silent-Film Action Script**: What happens visually across seconds `0..6s` if text is turned off? What scale or physical state transforms?
4. **One-Take Handoff Table (`A -> B`)**: For every scene boundary, specify which element/camera motion triggers which transition (`createSurfaceTransition` / `portal-in` / `morph-rect` / `zoom-through`) and what seamlessly takes over at `B` beat 0.

### Stage 2 · Lookdev Pilot Gate (Hero Shot + Signature 3D Transition)
- Scaffold `decks/<name>/` with `node cli/superslide.js new <deck-name>`.
- Author shared palette/fonts (`lookdev.js`), signature `createSurfaceTransition()` transitions (`transitions.js`), music score (`score.js`), and **only Scene 1 + Scene 2** first.
- Run `node cli/superslide.js verify decks/<name> --gpu --strict`, visually inspect `scene-01-*-strip.png`, `scene-02-*-strip.png`, and `seam-01-*-strip.png` via `read_file`, and confirm lighting, DoF, type hierarchy, and zero-pop `seamIn`/`seamOut` before fanning out.

### Stage 3 · Per-Shot Isolated Subagents
- Once Lookdev is locked, delegate remaining Layer 1 custom scenes (`300–500` lines each) in parallel to **independent shot-engineer subagents** (`invoke_subagent`), each reading `director-bible.md` + `lookdev.js` and owning only its own `scenes/sXX-*.js` file.
- Never place 3 consecutive Layer 2 Recipe slides; keep ≥ 50–80% native Layer 1 custom scenes (`ctx.stage()`, `ctx.gfx.pingPong()`, custom shaders, `Three.js`).

### Stage 4 · Assembly, Oracle Verification & Blind Critic Gate
1. Wire all scenes into `decks/<name>/index.js` and tune beat pacing (`beatCV >= 0.25`, `customTr >= 2`).
2. Run mandatory strict GPU verification:
   ```bash
   node cli/superslide.js verify decks/<name> --gpu --strict
   ```
   Confirm `passed === true`:
   - `errors.length === 0` (zero JS/WebGL/GLSL errors)
   - `legibility.failCount === 0`
   - `craft.status === "PASS"` (zero `PROSE_OVERLOAD`, `FLAT_TYPE_SCALE`, `PPT_SPLIT_MONOTONY`, `STAGNANT_SCENE`)
   - `continuity.failCount === 0` (`One-Take Continuity avgScore >= 85/100`, `seamInDiff <= 0.14`, `seamOutDiff <= 0.14`, valid `portal` quads & `carry` hooks).
3. **Zero-Source-Code Blind Critic Review**: Invoke a separate read-only `research` subagent instructing it **not to read any `.js` files** — only inspect `scene-*-strip.png`, `seam-*-strip.png`, final `scene-*.png` shots, and `verify-report.json`. Score 1–10 on Composition, Copy Restraint, 3D Lighting/DoF, Motion Evolution, 3D Transition Tactility, and One-Take Continuity. Rework any scene or transition scoring `< 7/10`, then re-verify.
4. Build single-file HTML & thumbnails (plus optional MP4 export):
   ```bash
   node cli/superslide.js build decks/<name> --thumbs --gpu
   node cli/superslide.js export decks/<name> --out dist/<name>.mp4 --width 1920 --height 1080 --fps 30 --gpu --shutter 180 --samples 6 --frame-format jpeg --workers 4 --verify
   ```

---

## 2. Engine API Quick Reference

### 3D Cinema Stage (`ctx.stage(opts)`) & Depth-of-Field
- `const stage = ctx.stage({ fov: 38, near: 0.1, far: 80, ibl: "darkfield"|"studio"|"gallery"|"warm"|"void", fog: { color, density }, shadows: true, shadowSize: 1024, depthTexture: true })`
  - Auto-creates soft-shadow directional key light, opposing rim light, hemisphere fill, offline PMREM Studio IBL reflections, and HDR depth FBO (`depthTexture: true` forces `samples: 0` per WebGL2 rules).
- `stage.add(...objs)`, `stage.resize()`, `stage.look({ x, y, z, target, mouse, parallax, float, shake, zoom })`
- `stage.projectQuad(mesh, localCorners, { shade })` → clip-space quad for `portal.in(s)` / `portal.out(s)`
- `stage.render(out, s, { bgPass, post: { exposure, bloom, threshold, tone: "agx", aperture, focusDist, maxBlur, vignette, grain, time } })` — drives 12-tap Golden-Angle Poisson DoF directly from `stage.rt.depthTexture` when `aperture > 0`.

### 3D Surface Transitions (`createSurfaceTransition`) & `createShaderTransition`
- **`createSurfaceTransition({ dur, linked: true, gridX, gridY, fov, deform, lightDir, ambient, specStrength, fresnel, shadowStrength, shadowOffset, backfaceTint, uniforms, onFrame, foley })`**:
  - Write a single GLSL `void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha)` function; the engine auto-computes 3D normals, specular & Fresnel rim lighting, backface material, and a matching deformed shadow cast onto incoming `tB`.
- **Neutral Spatial Primitives**: `"fade"`, `"portal-in"`, `"portal-out"`, `"morph-rect"`, `"zoom-through"`, `"iris"`.
- **`createShaderTransition` / `createCompositeTransition`** + **`GLSL_OPTICS`** (`fresnelSchlick`, `intersectPlane`, `chromaticSample`, `spectralDispersion`, `softRectShadow`).

### Timeline, Typography, Simulation & Audio
- **Director's Cues (`"superslide"`)**: `cue(s, beatIdx, startSec, durSec, easeFn)`, `timelineWindow(...)`, `spring(...)`, `chase(...)`, `cameraTrack(...)`, `cameraShake(...)`, `handFloat(...)`.
- **Typography (`ctx.text(content, opts)`)**: Presets (`display`, `displayBold`, `text`, `monoMed`, `serif`, `cjkSerif`, etc.), custom `tb.show(p, { style: (g, out, st) => {} })`, `tb.in3D(scale, { gain })` (render 2D `Overlay` *after* `stage.render(...)`).
- **Simulation & Focus**: `ctx.gfx.pingPong()`, `ctx.gfx.pass()`, `new ctx.FocusMarker({ style })`, `ctx.rectOf(pts, cam, ctx.view)`.
- **Audio**: `ctx.sfx(name, opts)`, `ctx.audio.param("wind"|"water"|"hum"|"tension"|"speed", val, { hold })`, circular `score`.

---

## 3. Common GLSL & WebGL2 Pitfalls

1. **WebGL2 FBO Rule**: Never pass `samples > 0` with `depthTexture: true` (`ctx.stage()` handles this automatically).
2. **GLSL ES 3.00 Reserved Words**: Never use `coherent`, `sample`, `smooth`, `input`, `output`, `filter`, `active`, `common`, `patch` as GLSL variable names.
3. **GLSL Headers**: `gfx.pass()` and `createShaderTransition()` auto-prepend `#version 300 es`, `precision highp float;`, `in vec2 vUv;`, `out vec4 o;`, `uniform vec2 uRes;`, `uniform float uTime;` — never duplicate them. Note `uAsp` is only auto-declared inside transitions, not `gfx.pass()`.
4. **Raw Materials**: In `new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3 })`, put `"precision highp float;\n"` before prepending `GLSL_NOISE` / `GLSL_COLOR` / `GLSL_OPTICS`.
5. **Safe Frame & Contrast**: Keep all overlay text inside `x: 120..1800`, `y: 110..960`, avoid bottom-right HUD `[1780..1920, 990..1080]`, and render 2D `Overlay` after `gfx.post()` / `stage.render()`.
