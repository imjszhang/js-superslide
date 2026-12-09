# SuperSlide Cinema Craft & Direction Standards

These guidelines anchor every SuperSlide production to **cinema film-still / Apple Keynote visual quality** with bespoke multi-pass GLSL worlds and One-Take boundary continuity.

---

## 1. Hard Craft Standards (Oracle + Review)

1. **Full Physical Worlds, Not Void Toys**: Build three spatial depth bands on every major scene — foreground tactile anchor, midground hero with true human/architectural scale cues (stairs, mullions, trees, horizon birds, ripples, dust motes), and background landscape/sky with `aerialPerspective`.
2. **Zero Bare Plastic Primitives**: Do not ship smooth, untextured `MeshStandardMaterial` / `MeshPhysicalMaterial` cylinders, boxes, tori, or extrusions as finished hero objects. Write `RawShaderMaterial` shaders combining `GLSL_SURFACE` micro-grain, directional warm sun vs. cool sky/bounce GI (`hemiBounceLight`), explicit Vogel-disk soft PCF shadows (`sampleShadowPCF`), height/contact AO, and backlit subsurface translucency where physically appropriate.
3. **Lighting Contrast & Palette Diversity**:
   - Crisp dynamic range and tonal contrast (`dynamicRange >= 0.78`, `lumaStd >= 0.14`, `p05..p95 >= 0.42`; `FLAT_LIGHTING` warns below threshold). Favor raking side-back light (`45°–135°` off camera axis) over flat front lighting.
   - Vary natural spectra and light/dark polarity across acts (`PALETTE_MONOTONY` warns on 3+ consecutive chromatic scenes locked within `40°` hue and similar luminance).
4. **Screen Copy & Spatial Typography**:
   - ≤ 25 CJK chars or ≤ 18 words per beat (`PROSE_OVERLOAD` above 65 chars / 4 lines). Move prose into `notes[]`.
   - Maintain clear typographic contrast (`scaleRatio >= 3.0×`; `FLAT_TYPE_SCALE` below `2.2×`) and no consecutive left-column PPT splits (`PPT_SPLIT_MONOTONY`).
   - Do **not** stamp repetitive `01 · TAG · SUBTAG` micro-headers or corner-bracket HUD overlays across scenes. Put numerals, dimensions, dates, or captions directly onto 3D surfaces with `ctx.createSurfaceTexture()`.
5. **Anti-Aliasing & Performance Budget**:
   - Use `ctx.stage({ samples: 4, depthTexture: true, aa: "fxaa" })` for crisp, jagged-free silhouettes even when DoF is enabled.
   - Keep every scene offline (zero remote URLs), single-file HTML `<= 2.5 MB`, and 1280×720 GPU frame time `<= 6.0 ms`.

---

## 2. Calibrated Zero-Source-Code Blind Visual Critic Rubric

The Blind Critic must inspect **only rendered PNGs** (`scene-*.png`, `scene-*-strip.png`, `seam-*-strip.png`, and a 200% silhouette/text crop) plus `verify-report.json` — **zero `.js` source files**. Anchor scores directly to theatrical animation / cinema film stills / flagship keynote cinematography (**NOT** ordinary HTML/WebGL slides).

### Five Hard Auto-FAIL Vetoes (ANY single hit = immediate `Verdict: FAIL`)
1. **VETO-1 · Aliasing or Geometry Glitch**: Visible jagged/stair-stepped 3D silhouettes (including in 200% crop), z-fighting, clipping, floating detached parts, or garbled glyphs.
2. **VETO-2 · Plastic Tutorial Materials**: Smooth, uniform CG-plastic hero surfaces lacking micro-grain, seams/weathering, contact shadows, specular variation, or bounce lighting.
3. **VETO-3 · Isolated Object in a Void**: Hero floating in an empty solid/gradient void or bare flat board without midground context, distant horizon/sky, scale cues, and aerial depth.
4. **VETO-4 · Muddy Flat Lighting or Cliché Palette**: Overcast low-contrast grey light scenes lacking warm highlight vs. cool shadow separation, or 3+ consecutive dark scenes stuck in generic cyan-orange sci-fi glow.
5. **VETO-5 · HUD Chrome / Text Collision**: Repetitive `01 · TAG` headers or sci-fi corner-bracket boxes stamped onto scenes, or floating typography slicing across luminous beams / busy focal silhouettes.

### Eight Cinema Axes (ALL axes must score `>= 8.2 / 10` for Hero Shot / final `PASS`)
1. **Silhouette Crispness & Technical Fidelity** (AA edge sharpness, clean shadows, zero shader noise artifacts)
2. **Material Realism & Micro-Surface Tactility** (grain, joints, roughness contrast, reflections, translucency, contact AO)
3. **Environmental Scale & Spatial Depth** (foreground / midground / background layering, aerial perspective, believable scale cues)
4. **Lighting Drama, Color Science & Atmosphere** (raking key light, warm/cool shadow split, HDR bloom & physical halation, volumetric air)
5. **Composition & Negative Space** (clear focal hierarchy, cinematic framing, uncluttered breathing room)
6. **Typography & Diegetic Integration** (restraint, pairing, razor legibility, physical surface-embedded lettering where applicable)
7. **Motion Choreography & Filmstrip Evolution** (organic parallax, light/water/air life, calm hold readability across 6-frame strip)
8. **Transition Tactility & One-Take Continuity** *(full-deck review)* (zero seam pop, physical follow-through across `seam-*-strip.png`)

---

## 3. Multi-Pass Cinema Cookbook

### A. Custom GLSL Sky + Explicit PCF Shadow Map + 4× MSAA World + Diegetic Text
```js
import * as THREE from "three";
import { GLSL_COLOR, GLSL_ATMOS, GLSL_SURFACE, drawEngravedText } from "superslide";

const stage = ctx.stage({
  fov: 36,
  near: 0.2,
  far: 320,
  ibl: "void",
  shadows: false,      // explicit custom shadow RT for RawShaderMaterial
  depthTexture: true,  // allocated lazily ONLY when aperture > 1e-4
  samples: 4,          // true WebGL2 hardware 4× MSAA color buffer
  aa: "fxaa",          // post-tonemap FXAA edge smoothing
});

const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
const shadowMat = new THREE.MeshDepthMaterial();

// Crisp mipmapped engraved inscription sampled inside stone RawShaderMaterial
const plaque = ctx.createSurfaceTexture({
  width: 1024,
  height: 1024,
  bg: null,
  srgb: false, // use RGB/A straight as mask + relief data
  draw(c2d, { width, height }) {
    drawEngravedText(c2d, {
      text: "3.4×",
      x: width * 0.5,
      y: height * 0.45,
      font: "700 240px sans-serif",
      color: "#ffffff",
      bevelColor: null,
      depthColor: null,
    });
  },
});

// Inside skyPass fragment shader: prepend GLSL_COLOR + GLSL_ATMOS
// Inside hero RawShaderMaterial fragment shader: prepend "precision highp float;\n" + GLSL_COLOR + GLSL_ATMOS + GLSL_SURFACE
// Use stoneGrain() / paperGrain() / waterRipples(), sampleShadowPCF(), hemiBounceLight(), and aerialPerspective().

// Inside render(out, s): render shadowRt, optional rtShafts via prePost(), then:
stage.render(out, s, {
  bgPass: skyPass,
  prePost: compositeShafts,
  post: {
    exposure: 1.06,
    bloom: 0.28,
    threshold: 0.95,
    halation: 0.35,
    tone: "agx",
    aa: "fxaa",
    contrast: 1.08,
    saturation: 1.08,
    vignette: 0.22,
    grain: 0.018,
  },
});
```

### B. Seamless One-Take Boundary Rules
Every transition boundary `A -> B` is audited across `[A_end, p=0.02, 0.25, 0.50, 0.75, 0.98, B_start]`:
- **`seamInDiff ≤ 0.14`** and **`seamOutDiff ≤ 0.14`** (`createSurfaceTransition` aligns camera frustum at `p = 0`).
- Honor `linked: true` when coordinating outgoing `s.exit` and incoming `s.enter` motion.
- For `portal-in` / `portal-out`, align `B`'s initial beat-0 camera cleanly with `stage.projectQuad()`.
