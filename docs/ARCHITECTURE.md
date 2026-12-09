# SuperSlide Engine Architecture

This document explains the three-layer architecture inspired by "The Last Boring Slide" and adapted for autonomous AI agent slide authoring.

---

## 1. Three-Layer Design + Verification Loop

```mermaid
flowchart TD
    L3["Layer 3: CLI & Agent Self-Check Loop<br/>dev / verify (CDP screenshots + shader check + perf) / capture / build single-file HTML / export MP4"]
    L2["Layer 2: Agent Recipes & Themes<br/>createTitleScene / createStatementScene / createSplitScene / createGalleryScene / THEMES / backdrops"]
    L1["Layer 1: SuperSlide Core Runtime<br/>gfx (WebGL2 + 6-mip Bloom + AgX) · TextBlock (GPU instanced + CJK) · Deck State Machine · 10 Transitions · Audio DSP"]

    L3 --> L2
    L2 --> L1
    L3 -. "Escape hatch: custom Three.js / GLSL" .-> L1
```

### Why Three Layers?

In the original presentation, 13 bespoke slides contained ~546 KB of handcrafted 3D scenes and GLSL shaders while the core runtime was only ~39 KB. Asking an AI agent to author 50 KB of GLSL per slide from scratch is slow and error-prone. Splitting the system cleanly solves both problems:

1. **Layer 1 (`superslide`)** provides rock-solid GPU infrastructure: VRAM parking, shader pre-warming (`warmAll`), adaptive resolution scaling (`1.0 → 0.84 → 0.70 → 0.58`), instanced GPU typography, 10 spatial GPU transitions, procedural Web Audio, and a deterministic headless test API.
2. **Layer 2 (`superslide/recipes`)** gives agents high-leverage, editorial-grade slide builders and curated themes for 80% of slides—while keeping full access to raw Three.js, `gfx.pass()`, and `gfx.post()` for hero/climax slides.
3. **Layer 3 (`cli/`)** closes the visual feedback loop: an agent writes a deck, runs `node cli/superslide.js verify decks/<name>`, inspects the rendered PNG screenshots and JSON report (JS/WebGL errors + GPU ms/frame), fixes visual issues, ships a single offline `.html` file via `build --thumbs`, or renders a deterministic MP4 with procedural audio via `export`.

---

## 2. Scene Contract

Every slide is a plain object implementing the Scene interface:

```js
export const mySlide = {
  id: "my-slide",           // URL hash ID and snapshot key
  title: "Slide Title",     // Shown in overview grid & presenter notes window
  enterWith: "portal-in",   // Any key from BUILTIN_TRANSITIONS or custom transitions
  hud: { color: "#ffffff", font: "monoMed", alpha: 0.75 }, // or false to hide
  beats: [
    { dur: 2.5, delay: 0, hold: 3.5, page: "1" },
    { dur: 3.0, hold: 4.0, page: "2" },
  ],
  notes: ["Beat 1 speaker notes", "Beat 2 speaker notes"],

  create(ctx) {
    // ctx: { THREE, gfx, view, type, audio, mouse, Rect, SelectBox, rectOf,
    //        createCanvasTexture, createTextSDF, overlay, text, sfx, asset,
    //        snapshots, deck, headless }
    return {
      async init() {},      // Optional async setup (e.g. loading textures)
      enter(s) {},          // Called when entering this scene
      exit(s) {},           // Called when leaving this scene
      resize() {},          // Called on viewport resize or un-park
      update(s) {},         // Per-frame state update (s.t, s.dt, s.beat, s.p[i], s.at(i), s.k(i, t0, t1, ease))
      render(out, s) {},    // Render scene into target `out` (WebGLRenderTarget)

      // Optional spatial/interactive hooks:
      pointer(type, px, py, s) {}, // Return true on "down" to capture drag without advancing slide
      page(s) {},                  // Dynamic HUD page label override
      anchor(s) {},                // { x, y, size, angle } landing target for "fold" transition
      portal: {
        in(s) {},                  // { c: [tl,tr,br,bl], a, shade } clip-space quad for "portal-in"
        out(s) {},                 // { c: [tl,tr,br,bl], a, shade } clip-space quad for "portal-out"
      },
    };
  },
};
```

---

## 3. Built-in Transitions (`superslide/transitions`)

| Name | Duration | Visual Effect | Scene Protocol |
|---|---:|---|---|
| `fade` | 0.7s | Smooth crossfade | None |
| `portal-in` | 3.2s | Outgoing slide projects onto a 3D quad inside incoming slide (homography + mipmap AA) | Optional `incoming.portal.in(s)` (falls back to 3D flip) |
| `portal-out` | 2.8s | Incoming slide emerges from a 3D quad inside outgoing slide | Optional `outgoing.portal.out(s)` (falls back to 3D flip) |
| `fold` | 3.4s | Outgoing slide folds into a 3D origami paper boat with cast shadow and flies into place | Optional `incoming.anchor(s)` |
| `wash` | 2.6s | Wave washes over glass and drains into rivulets, beads, sliders, and foam | None |
| `flaps` | 2.6s | Split-flap departure board flip across grid tiles | None |
| `slam` | 1.9s | Heavy card slam onto surface with camera shake and dust ring | None |
| `daybreak` | 3.4s | Luminous bokeh light particles dissolving into the next slide | None |
| `line` | 2.4s | Vertical squash into a single glowing string, then unfold into the next slide | None |
| `tear` | 2.8s | Paper tears vertically down center with curling flaps, flying shreds, and soft shadow | None |

---

## 4. Key Decouplings From the Reference HTML

Compared to the original "The Last Boring Slide" presentation, the extracted engine decouples and generalizes:

1. **CJK Typography & Line Wrapping**: `TextBlock._layout()` now tokenizes CJK characters individually while obeying Chinese/Japanese line-start punctuation rules, and all font presets include system CJK fallbacks (`PingFang SC`, `Hiragino Sans GB`, `Noto Sans CJK SC`, `Microsoft YaHei`).
2. **Configurable Fonts & HUD**: Fonts can be extended or replaced per deck; HUD page numbers default cleanly to `1..N` and can be customized or disabled (`hud: false`).
3. **Decoupled Audio Runtime**: Separated generic DSP synthesis (`dsp.js`) and Web Audio mixer (`audio/index.js`) from the deck-specific sound pack (`pack.js`), removing hardcoded scene names.
4. **Native Headless CDP Tooling**: `cli/headless.js` talks directly to local Chrome over Node 24's built-in `WebSocket` using `?headless&px=1` and `window.__deck.test.{seek, trans, perf}`—requiring zero external Playwright browser downloads.
