# SuperSlide Engine Architecture (Cinema v3.3)

This document explains the layered runtime, CLI verification, and authoring architecture of **`js-superslide`** — an offline, single-file WebGL2 presentation engine designed around custom GLSL shaders, procedural geometry, and AI-assisted production.

---

## 1. Layered Runtime, Verification & Isolated Studio Loop

```mermaid
flowchart TD
    L4["Isolated Studio Orchestrator (cli/isolated/ · superslide run)<br/>External staged workspace (no decks/inbox/.git/cli-isolated) · SHA-256 protection · Read-only zero-.js blind critics · Schema-driven fix_groups · Syntax retry & checkpoints · Gated copy-back"]
    L3["Layer 3: CLI & Self-Check Loop<br/>dev / script / subset-fonts / verify (--previz | --strict, scene-*-evo.png, One-Take Continuity, Script Sheet) / build single-file HTML / export (180 deg shutter MP4 + Oracle)"]
    L2["Layer 2: Optional Lightweight Recipes & Themes<br/>Title, Statement, Split, Gallery, Metric, Timeline, Grid, Spotlight / 7 THEMES + theme-from-image / backdrops / motion.js"]
    L1["Layer 1: SuperSlide Core Runtime (Cinema v3.3 Flagship Path)<br/>gfx (WebGL2 + SSAO + Shafts + DoF + 6-mip Bloom + Halation + AgX) · stage (Shadow/SpecularAA/Fog/Reflection/PMREM IBL) · geo.js · GLSL_MATH/MEDIUM · TextBlock · Transitions (Live/Depth/Surface + 6 Neutral) · Audio DSP"]

    L4 -. "Host GPU verify & build" .-> L3
    L3 --> L2
    L2 --> L1
    L3 -. "Flagship & Cinema v3.3 path" .-> L1
```

### Architectural Layers

1. **Layer 1 (`superslide`)** is the primary Cinema v3.3 runtime: `ctx.stage()` (decoupled 4× MSAA HDR + linear depth, managed 2048px soft shadows synced to `stage.material()`, Kaplanyan `specularAA`, `env` softbox/window reflection presets, `gobo` architectural light-cookie projection + 3-way warm ground bounce, height-stratified dual-tint fog, volumetric sun `shafts`, native two-pass screen-space refraction via `userData.refractive = true` / `uBackMap` / `uBackBlurMap`, `stage.sky()`, `stage.dust()`, `stage.reflection()`, declarative `stage.director()` spline camera rig with auto-DoF, `stage.worldText()` shadowed in-world text, and procedural PMREM IBL for native Three.js materials), `gfx` (managed FBOs, `bakeTexture()`, `pingPong()`, 6-mip Bloom + Halation + AgX + 12-tap Golden-Angle Poisson DoF + GPU linear shutter), `geo.js` (`createInstancedField`, `mergeGeometries`, `createParametricSurface`, `createSurfaceRibbon`), `GLSL_MATERIALS` / `GLSL_MATH` / `GLSL_MEDIUM` / `GLSL_ATMOS` / `GLSL_OPTICS`, `TextBlock` (CJK line-wrap, custom glyph callbacks, `in3D()`, `inStage()`, legibility telemetry), transitions (`createLiveTransition`, `createDepthTransition`, `createSurfaceTransition`, `createShaderTransition`, `createCompositeTransition`, and 6 built-in neutral transitions), adaptive HUD (`hud: "auto"`), procedural Web Audio (`audio.param()`, `null` silence overrides, ducking & transition Foley), and deterministic `motion.js` (`catmullRom`, `staggeredCue`, `beatTimeline`, `ballisticBounce`, `dampedPendulum`, `evalDirector`, `spring`, `chase`, `cameraTrack`, `cue`).
2. **Layer 2 (`superslide/recipes`)** is an **optional lightweight utility layer** for rapid structured decks and quick theme scaffolding (`recipes-demo`). Cinema v3.3 flagship visual essays author directly on Layer 1 per `skills/superslide-author/SKILL.md`.
3. **Layer 3 (`cli/`)** closes the verification loop: `verify` renders beat-aligned evolution contact sheets (**`scene-*-evo.png`**), **6-frame One-Take boundary seam strips (`seam-*-strip.png`)**, shader/legibility checks, Anti-PPT craft telemetry, `One-Take Continuity` seam scoring, and runtime `.superslide-verify/script-sheet.md` extraction; `script` exports static deck scripts; `subset-fonts` subsets `.woff2` CJK glyph payloads; `build --thumbs` emits offline single-file `.html`; `export --verify` renders 180° shutter MP4s.
4. **Isolated Studio Mode (`cli/isolated/`, invoked via `node cli/superslide.js run`)** layers reproducible multi-stage agent orchestration on top of Layer 3 using `js-agent-runtime`. It stages a clean copy of the engine, CLI (excluding `cli/isolated/` so staged authors cannot read critic prompt wrappers or invoke `run` recursively), and `skills/superslide-author/` (excluding `references/isolated-runner.md`) strictly outside the repo (`~/.cache/js-superslide/runs` by default, overridable via `SUPERSLIDE_RUNS_DIR`), runs host-side native GPU `verify` / `build`, routes schema-driven Stage 4 `fix_groups` into edit-scoped fix sessions with syntax retries and checkpoint resume, evaluates outputs with separate `read-only` zero-`.js` blind critics, and gates copy-back on passing both Stage 4 and strict A4 verification (`list` / `status` / `resume` / `adopt`).

---

## 2. Scene Contract

Every slide implements the reversible Scene contract:

```js
export const mySlide = {
  id: "my-slide",             // URL hash ID and snapshot key
  title: "Slide Title",       // Shown in overview grid & presenter notes window
  medium: "architectural",    // "graphic" | "tactile" | "architectural" | "world"
  livePreview: "next",        // Optional: "next" | "prev" | "<id>" | { target, beat, t, live }
  enterWith: "depth-portal",  // Key from BUILTIN_TRANSITIONS (6) or custom deck transitions
  hud: { color: "auto", font: "monoMed", alpha: 0.72 }, // or "#ffffff" | false
  narrative: {                // Optional metadata for script-sheet.md export
    role: "pivot",
    polarity: "dark",
    connector: "BUT",
    continuity: "axis",
    proof: "juxtaposition-cut",
    handoff: "...",
    question: "...",
    claim: "...",
    evidence: "...",
    source: "...",
    callback: "...",
  },
  beats: [
    { dur: 2.2, delay: 0, hold: 3.5, page: "1" },
    { dur: 1.6, delay: 0.2, hold: 4.0, page: "2" },
  ],
  notes: ["Beat 1 speaker notes", "Beat 2 speaker notes"],

  create(ctx) {
    // Synchronous! `ctx` provides: { THREE, gfx, view, type, audio, mouse, Rect, SelectBox,
    // FocusMarker, rectOf, projectRect, createCanvasTexture, createSurfaceTexture,
    // drawEngravedText, createTextSDF, SELECT, headless, assets, overlay, stage, text, sfx,
    // asset, snapshots, deck } (NO ctx.pointer — return pointer() below!)
    return {
      async init() {},        // Optional async setup
      enter(s) {},            // Called when entering scene
      exit(s) {},             // Called when leaving scene
      resize() {},            // Called on resize or un-park
      update(s) {},           // Pure f(t)/s.p[i] update (s.at, s.k, s.since, s.enter, s.exit)
      render(out, s) {},      // Render scene into `out` (read s.liveTarget, s.transP, s.isPreview here)
      dispose() {},           // Clean up FBOs, geometries, materials, textures, overlay

      // Optional spatial & interactive hooks:
      pointer(kind, px, py, s) {}, // px in 0..1920, py in 0..1080; return true on "down" to capture drag
      page(s) {},                  // Dynamic HUD page label override
      carry(s, side) {},           // Element rect/circle for morph-rect / zoom-through / iris / custom transitions
      portal: {
        in(s) {},                  // { c: [tl,tr,br,bl], a, shade } clip-space quad
        out(s) {},
      },
    };
  },
};
```

---

## 3. Custom Transition Factories & Built-in Primitives (`superslide`)

### Cinema v3.3 Custom Transition Factories (Primary Path)
- `createLiveTransition({ dur, linked, host: "A" | "B", handoffStart, foley })` — renders the peer scene live into `s.liveTarget` inside the host's 3D world (`livePreview: "next" | "prev"`) so transitions physically cross worlds (`seamInDiff ≈ 0`).
- `createDepthTransition({ dur, linked, field, frag, uniforms, onFrame, foley })` — exposes linear `depthLinA/B`, `depthNormA/B`, and automatic `dtMaskAA`, `dtSoftShadow`, `dtRimGlow` when `depthField(vec2 uv)` is defined.
- `createSurfaceTransition({ dur, deform, specStrength, shadowStrength, backfaceTint, foley })` — renders outgoing `tA` onto a 3D deformed mesh with finite-difference normals, key light, specular, Fresnel, and shadow cast onto `tB`.
- `createShaderTransition` / `createCompositeTransition` — lower-level fullscreen composite/shader transition builders; register custom deck transitions via `mountDeck({ scenes, transitions: { "my-tr": myTr } })`.

### Built-in Neutral Primitives (`BUILTIN_TRANSITIONS`)

| Name | Duration | Visual Effect | Scene Protocol |
|---|---:|---|---|
| `fade` | 0.7s | Smooth crossfade | None |
| `morph-rect` | 1.35s | GPU rounded-rect SDF portal carries focal element between slides | Optional `carry(s)` hook |
| `zoom-through` | 1.45s | Exponential dive into outgoing focus card opening cleanly onto incoming slide | Optional `carry(s)` hook |
| `iris` | 1.4s | Radial iris wipe anchored on scene focal target | Optional `carry(s)` hook |
| `portal-in` | 3.2s | Outgoing slide projects onto a 3D quad inside incoming slide (homography + mipmap AA) | Optional `incoming.portal.in(s)` |
| `portal-out` | 2.8s | Incoming slide emerges from a 3D quad inside outgoing slide | Optional `outgoing.portal.out(s)` |

---

## 4. Key Architectural Foundations

1. **CJK Typography & Automated Legibility Gate**: `TextBlock._layout()` tokenizes CJK characters individually while obeying Chinese/Japanese line-start punctuation rules; `TextBlock.inspect()` + `verify --strict` enforce safe-frame margins, minimum legible glyph size, HUD avoidance, and 3D squash limits.
2. **Configurable Fonts & Subsetting**: Fonts can be extended per deck (including `subset-font` CJK subsetting via `fontSubsets` / `superslide subset-fonts`); 7 curated `THEMES` (`editorialDark`, `swissLight`, `cinemaWarm`, `blueprint`, `paper`, `ember`, `dusk`) plus `superslide theme-from-image` WCAG palette extraction.
3. **Decoupled Procedural Audio & Ducking**: Generic DSP synthesis (`dsp.js`), sidechain `createMusicBus`/`scheduleDuck`, 240 Hz UI highpass filtering, seam-free circular `score.loop` wrapping, continuous `audio.param()`, explicit `null` per-scene silence overrides, and deterministic `OfflineAudioContext` WAV rendering.
4. **Zero-Dependency Headless CDP, Script & Video Oracle**: `cli/headless.js`, `cli/script-sheet.js`, `cli/export.js`, and `cli/oracle.js` talk directly to local Chrome over Node's built-in `WebSocket`, generating beat-aligned `scene-*-evo.png` quads, `seam-*-strip.png` transition boundary strips, runtime `script-sheet.md` exports, multi-worker 180° shutter MP4s, rhythm/craft/continuity audits, and PCM peak verification.
