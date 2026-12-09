# SuperSlide Engine Architecture

This document explains the three-layer architecture inspired by "The Last Boring Slide" and engineered for autonomous AI agent authoring of **interactive, single-file WebGL2 presentations**.

---

## 1. Three-Layer Design + Verification Loop

```mermaid
flowchart TD
    L3["Layer 3: CLI & Self-Check Loop<br/>dev / verify --strict (CDP + shader + legibility audit) / capture / build single-file HTML / export (180 deg shutter + Oracle)"]
    L2["Layer 2: Presentation Recipes, Themes & Physics<br/>Title, Statement, Split, Gallery, Metric, Timeline, Grid, Spotlight / 7 THEMES + theme-from-image / backdrops / motion.js"]
    L1["Layer 1: SuperSlide Core Runtime<br/>gfx (WebGL2 + 6-mip Bloom + AgX + pingPong + linear shutter) · TextBlock (CJK + custom glyph fn + in3D + inspect) · Deck State Machine · 6 Neutral Transitions + Custom Factories · Audio DSP"]

    L3 --> L2
    L2 --> L1
    L3 -. "Escape hatch: custom Three.js / GLSL" .-> L1
```

### Why Three Layers?

1. **Layer 1 (`superslide`)** provides rock-solid GPU infrastructure: managed FBOs, `pingPong()` simulation targets & VRAM parking, shader pre-warming (`warmAll`), adaptive resolution scaling (`1.0 → 0.84 → 0.70 → 0.58`), GPU instanced typography with CJK line-wrapping, custom `show()` glyph callbacks & automated legibility telemetry, 6 neutral spatial transitions plus `createShaderTransition` / `createCompositeTransition` custom transition factories, theme-agnostic `FocusMarker`, deterministic `f(t)` physics (`motion.js`), procedural Web Audio with sidechain ducking & custom transition Foley, and linear-light GPU shutter accumulation.
2. **Layer 2 (`superslide/recipes`)** gives AI agents 8 reversible presentation builders (`createTitleScene`, `createStatementScene`, `createSplitScene`, `createGalleryScene`, `createMetricScene`, `createTimelineScene`, `createGridScene`, `createSpotlightScene`), 7 curated themes (`THEMES`), and procedural GLSL backdrops—covering ~80% of slides cleanly while leaving Layer 1 open as a raw Three.js / GLSL escape hatch.
3. **Layer 3 (`cli/`)** closes the verification loop: `verify --strict` catches JS/WebGL/shader errors plus 2D/3D text legibility & safe-frame defects, `build --thumbs` emits a zero-dependency offline single-file `.html`, and `export --verify` renders multi-worker MP4s with real 180° shutter motion blur and automated audio/motion Oracle checks.

---

## 2. Scene Contract

Every slide implements the reversible Scene contract:

```js
export const mySlide = {
  id: "my-slide",           // URL hash ID and snapshot key
  title: "Slide Title",     // Shown in overview grid & presenter notes window
  enterWith: "morph-rect",  // Any key from BUILTIN_TRANSITIONS (6 neutral) or custom deck transitions
  hud: { color: "#ffffff", font: "monoMed", alpha: 0.75 }, // or false to hide
  beats: [
    { dur: 2.2, delay: 0, hold: 3.5, page: "1" },
    { dur: 1.6, hold: 4.0, page: "2" },
  ],
  notes: ["Beat 1 speaker notes", "Beat 2 speaker notes"],

  create(ctx) {
    // ctx: { THREE, gfx, view, type, audio, mouse, Rect, SelectBox, FocusMarker, rectOf,
    //        createCanvasTexture, createTextSDF, overlay, text, sfx, asset,
    //        snapshots, deck, headless }
    return {
      async init() {},      // Optional async setup
      enter(s) {},          // Called when entering scene
      exit(s) {},           // Called when leaving scene
      resize() {},          // Called on resize or un-park
      update(s) {},         // Pure f(t)/s.p[i] update (supports forward & reverse)
      render(out, s) {},    // Render scene into `out` (WebGLRenderTarget)
      dispose() {},         // Clean up FBOs, geometries, materials, textures, overlay

      // Optional spatial & interactive hooks:
      pointer(type, px, py, s) {}, // Return true on "down" to capture drag
      page(s) {},                  // Dynamic HUD page label override
      carry(s, side) {},           // Element rect/circle for morph-rect / zoom-through / iris / custom shader transitions
      portal: {
        in(s) {},                  // { c: [tl,tr,br,bl], a, shade } clip-space quad
        out(s) {},
      },
    };
  },
};
```

---

## 3. Built-in Neutral Transitions & Custom Factories (`superslide/transitions`)

| Name | Duration | Visual Effect | Scene Protocol |
|---|---:|---|---|
| `fade` | 0.7s | Smooth crossfade | None |
| `morph-rect` | 1.35s | GPU rounded-rect SDF portal carries focal element between slides | Optional `carry(s)` hook (built into all 8 recipes) |
| `zoom-through` | 1.45s | Exponential dive into outgoing focus card opening cleanly onto incoming slide | Optional `carry(s)` hook |
| `iris` | 1.4s | Radial iris wipe anchored on scene focal target | Optional `carry(s)` hook |
| `portal-in` | 3.2s | Outgoing slide projects onto a 3D quad inside incoming slide (homography + mipmap AA) | Optional `incoming.portal.in(s)` |
| `portal-out` | 2.8s | Incoming slide emerges from a 3D quad inside outgoing slide | Optional `outgoing.portal.out(s)` |

### Custom Theme-Specific Transitions
Use `createShaderTransition({ dur, frag, uniforms, onFrame, foley })` or `createCompositeTransition({ dur, setup, render, start, dispose, foley })` and register them via `mountDeck({ scenes, transitions: { "my-tr": myTr } })`. Custom transitions automatically receive `tA`, `tB`, `p`, `uAsp`, `uCarryA`, `uCarryB`, and declarative or programmatic `foley`.

---

## 4. Key Architectural Foundations

1. **CJK Typography & Automated Legibility Gate**: `TextBlock._layout()` tokenizes CJK characters individually while obeying Chinese/Japanese line-start punctuation rules; `TextBlock.inspect()` + `verify --strict` enforce safe-frame margins, minimum legible glyph size, HUD avoidance, and 3D squash limits.
2. **Configurable Fonts & Themes**: Fonts can be extended per deck; 7 curated `THEMES` (`editorialDark`, `swissLight`, `cinemaWarm`, `blueprint`, `paper`, `ember`, `dusk`) plus `superslide theme-from-image` WCAG palette extraction.
3. **Decoupled Procedural Audio & Ducking**: Generic DSP synthesis (`dsp.js`), sidechain `createMusicBus`/`scheduleDuck`, 240 Hz UI highpass filtering, seam-free circular `score.loop` wrapping, and deterministic `OfflineAudioContext` WAV rendering.
4. **Zero-Dependency Headless CDP & Video Oracle**: `cli/headless.js`, `cli/export.js`, and `cli/oracle.js` talk directly to local Chrome over Node's built-in `WebSocket`, supporting multi-worker JPEG/PNG range export, linear-light 180° shutter motion blur, rhythm diversity analysis, and PCM peak/clipping verification.
