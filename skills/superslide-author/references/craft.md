# SuperSlide Cinema Craft & Direction Standards

These guidelines steer authoring away from generic animated slide decks toward **domain-native 3D visual storytelling with One-Take continuity**.

---

## 1. Anti-PPT Hard Ceilings (Enforced by `verify --strict`)

1. **Screen Copy Budget**: Keep visible copy per slide ≤ 25 CJK chars or ≤ 18 English words (up to 65 chars hard ceiling before `PROSE_OVERLOAD`). Move nuanced reasoning and examples into spoken `notes[]`.
2. **Typographic Scale Contrast**: Maintain `maxFontSize / minFontSize ≥ 3.0×` (`96–180px` focal statement vs `24–28px` vernier labels/HUD) so hierarchy reads instantaneously even at thumbnail scale (`FLAT_TYPE_SCALE` fires below `2.2×`).
3. **No Consecutive Left-Text Splits**: Let 3D stages (`ctx.stage()`), simulations (`gfx.pingPong()`), and shaders occupy **100% of the canvas**, floating concise titles over deliberate negative space rather than repeating left-40% text columns (`PPT_SPLIT_MONOTONY`).
4. **Animate Before You Speak (`cue()` + `delay`)**: Trigger physical geometry/light transformations in the first `0.4–2.5s` of a beat, then let the minimal statement resolve into place—and preserve calm reading holds (`stillness windows`).

---

## 2. Orthogonal Design Axes

Choose independently across all 5 axes before coding:

| Axis | Cinema Choices |
|---|---|
| **1. Physical Medium & Stage** | `ctx.stage({ ibl: "darkfield" \| "gallery" \| "warm" \| "studio" })` · Wet darkfield glass · Sunlit archival vellum · Cast mineral ceramic · Brushed oscilloscope phosphor |
| **2. Optics & Depth** | Shallow-DoF rack focus (`aperture`, `focusDist`) · Exponential aerial fog · Soft shadow key lighting · Macro dolly pull-back |
| **3. Custom Glyph Kinetics** | Optical defocus lock · Micrometer vernier snap · Radial scale bloom (`TextBlock.show(p, { style: fn })`) |
| **4. 3D Surface & Portal Transitions** | `createSurfaceTransition()` with cast shadow & specular normals · `portal-in` / `portal-out` matched 3D camera quad · `carry` focal zoom/morph |
| **5. Acoustic World** | Tactile mechanical (`tick`, `snap`, `type`) · Paper/vellum (`paper`, `_crease`, `_page`) · Fluid/glass (`drip`, `glass`, `water`) · Harmonic score + ducking |

---

## 3. Cinematic Cookbooks

### A. 3D Cinema Stage with Soft Shadows, Studio IBL & Rack-Focus DoF
```js
import { cue, ease, cameraTrack } from "superslide";

const stage = ctx.stage({
  fov: 38,
  ibl: "darkfield",
  shadows: true,
  depthTexture: true,
  fog: { color: 0x050c10, density: 0.04 },
});

// Position hero meshes with `castShadow = true` and `receiveShadow = true`
stage.add(floorMesh, heroMesh);

// Inside update(s): drive physics/camera by seconds via `cue()` & `cameraTrack()`
const reveal = cue(s, 0, 0.3, 2.8, ease.io3);
const camPose = cameraTrack(s.at(0), [
  { t: 0.0, x: 0.2, y: 0.8, z: 3.2 },
  { t: 3.4, x: -0.9, y: 1.5, z: 5.8 },
]);
stage.look({ ...camPose, target: [0, 0, 0], mouse: s.mouse });

// Inside render(out, s): DepthTexture DoF + AgX Bloom automatically wired!
stage.render(out, s, {
  bgPass,
  post: { exposure: 1.1, bloom: 0.36, threshold: 0.78, aperture: 0.42, focusDist: 5.2, maxBlur: 0.014 },
});
```

### B. Physical 3D Lit & Shadowed Transition (`createSurfaceTransition`)
Notice how authoring only a 10-line `deform(...)` yields full 3D perspective curvature, specular highlights, Fresnel rim light, distinct backface shading, and a cast shadow onto `B` automatically:

```js
import { createSurfaceTransition } from "superslide";

export const vellumTurn = createSurfaceTransition({
  dur: 1.65,
  linked: true,
  gridX: 54,
  gridY: 30,
  specStrength: 0.24,
  shadowStrength: 0.48,
  backfaceTint: [0.91, 0.88, 0.82],
  deform: `
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      float k = smoothstep(0.0, 1.0, p);
      float hinge = clamp((k * 1.45 - (1.0 - uv.x)) * 1.25, 0.0, 1.0);
      float ang = hinge * 2.55;
      float r = max(0.0, (1.0 - uv.x) - (1.0 - k * 1.1)) * asp;
      pos.x -= r * (1.0 - cos(ang)) * 0.85;
      pos.z += r * sin(ang) * 0.75;
      alpha = 1.0 - smoothstep(0.78, 1.0, k);
    }
  `,
  foley: {
    pad: "pink",
    filter: "lowpass",
    freq: [260, 1400, 320],
    gain: 0.22,
    hits: [{ sfx: "_page", at: 0.28, gain: 0.36, bus: "wet" }],
  },
});
```

### C. Seamless One-Take Boundary Rules
Every transition boundary `A -> B` is audited by `verify --strict` across `[A_end, p=0.02, 0.25, 0.50, 0.75, 0.98, B_start]`:
- **`seamInDiff ≤ 0.14`**: At `p = 0.02`, the transition surface must stay aligned with `A`'s settled final frame (`createSurfaceTransition` handles camera frustum alignment automatically).
- **`seamOutDiff ≤ 0.14`**: At `p = 0.98`, if `linked: true`, match `B`'s `s.enter` entrance state cleanly (for `portal-in`, keep `B`'s initial beat 0 camera identical to `portal.in(s)`'s camera pose!).
- **Inspect Strips**: Always open `scene-XX-*-strip.png` and `seam-XX-*-strip.png` via `read_file` to judge motion fluidity, lighting depth, and spatial flow rather than looking only at static end frames.
