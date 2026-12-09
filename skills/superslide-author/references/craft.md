# SuperSlide Craft & Direction Standards

These guidelines help agents **invent domain-native motion worlds** rather than assembling generic animated slide templates.

---

## 1. Orthogonal Design Axes (Combine Across Axes, Not From One Template)

Before writing a line of scene code, make independent choices across these 5 axes so the deck belongs exclusively to its subject:

| Axis | Examples of Distinct Choices (Pick or Invent) |
|---|---|
| **1. Physical Medium & Surface** | Microscope darkfield slide · Translucent drafting vellum · Phosphor CRT oscilloscope · Matte ceramic relief · Optical glass bench · Letterpress cotton stock · Lithography mask |
| **2. Spatial Camera & Depth** | Locked orthographic specimen view · Shallow-DOF macro push · Parallax glass layers · Orbital inspection rig · Isometric architectural cut |
| **3. Custom Glyph Kinematics** | Optical de-blur rack focus · Spring overshoot settle · Staggered type-register snap · Horizontal shear drift · Radial scale bloom (`TextBlock.show(p, { style: fn })`) |
| **4. Custom Transition Physics** | Chromatic prism wipe · Depth-plane rack dissolve · Scanline shutter sweep · Thermal/ink diffusion · Aperture iris · Spatial 3D `portal-in` (`createShaderTransition` / `createCompositeTransition`) |
| **5. Acoustic Palette** | Tactile mechanical (`tick`, `click`, `snap`, `_flap`) · Organic paper/air (`paper`, `_page`, `wind`) · Fluid/glass (`drip`, `wave`, `glass`, `water`) · Tense harmonic (`sub`, `boom`, `riser`, `tension`, `hum`) |

---

## 2. Minimal Composable Primitives Cookbook

### A. Custom Domain Transition (`createShaderTransition` + Declarative Foley)
Use `tA`, `tB`, `p`, `uAsp`, `uCarryA`, `uCarryB`, `uTime`, `vUv` directly — never redeclare `uRes` or `uTime`:

```js
import { createShaderTransition, GLSL_COLOR } from "superslide";

export const focusRack = createShaderTransition({
  dur: 1.35,
  frag:
    GLSL_COLOR +
    `
    void main() {
      float k = smoothstep(0.0, 1.0, p);
      float blur = sin(3.14159265 * k) * 0.012;
      vec3 a = vec3(0.0);
      vec3 b = vec3(0.0);
      for (int i = -2; i <= 2; i++) {
        vec2 off = vec2(float(i) * blur / uAsp, float(i) * blur * 0.5);
        a += toLin(texture(tA, clamp(vUv + off, 0.0, 1.0)).rgb);
        b += toLin(texture(tB, clamp(vUv - off, 0.0, 1.0)).rgb);
      }
      o = vec4(toSrgb(clamp(mix(a, b, k) * 0.2, 0.0, 1.0)), 1.0);
    }`,
  foley: {
    pad: "air",
    filter: "bandpass",
    freq: [320, 1600, 420],
    gain: 0.18,
    hits: [{ sfx: "tick", at: 0.78, gain: 0.35, bus: "wet" }],
  },
});
```

### B. Iterative GPU Simulation (`gfx.pingPong()`)
Use `pingPong()` for reaction-diffusion, trails, ripples, or thermal diffusion inside any scene:

```js
const sim = ctx.gfx.pingPong({ scale: 0.5 });
sim.clear(0, 1);

// Inside render(out, s):
simPass.u.tPrev.value = sim.texture;
simPass.u.uTime.value = s.t;
simPass.render(sim.write);
sim.swap();
displayPass.u.tSim.value = sim.texture;
displayPass.render(out);
```

### C. Custom Per-Glyph Kinematics + Theme-Agnostic `FocusMarker`
```js
// Custom kinetic typography without being limited to the 7 presets:
headline.show(s.p[0], {
  by: "glyph",
  stagger: 0.4,
  style(g, out, { tin, ei, eo }) {
    out.dy = (1 - ei) * 28 - eo * 24;
    out.blur = (1 - ei + eo) * g.size * 0.22;
    out.alpha = tin * (1 - eo);
  },
});

// Theme-agnostic focus ("corners" | "underline" | "crosshair" | "spotlight" | "frame"):
const focus = new ctx.FocusMarker({ style: "crosshair", color: accentHex, corner: 22 });
focus.chase(s.p[1], [
  { t: 0, target: blockA, pad: 18 },
  { t: 0.5, target: blockB, pad: 18 },
]).alpha(ease.out3(clamp(s.p[1] * 3)));
```

### D. Procedural Audio Texture Index
- **UI & Mechanical**: `click`, `tick`, `select`, `delete`, `pop`, `snap`, `domino`, `_flap`, `type`
- **Tactile & Organic**: `paper`, `_crease`, `_page`, `creak`, `_groan`, `_chirp`
- **Liquid & Air**: `whoosh`, `drip`, `wave`, `splash`, `_plop`
- **Cinematic & Harmonic**: `sub`, `impact`, `thud`, `boom`, `riser`, `rise`, `shimmer`, `bell`, `chime`
- **Melodic Instruments (D-scale)**: `pluck`, `marimba`, `glass`
- **Continuous Layers (`ctx.audio.param(name, 0..1, { hold })`)**: `"wind"`, `"water"`, `"hum"`, `"tension"`, `"speed"`

---

## 3. Rhythm, Stillness & Neutral Visual Continuity

- **Contrast beat durations**: Mix fast kinetic accents (`0.8–1.4s`) with generous reading holds (`2.5–5.0s`). Avoid uniform `dur: 2.0, hold: 2.0` across every scene.
- **Let reads settle**: Motion earns attention; stillness lets meaning register. Smoothly ramp `handFloat(t, { weight })` toward `0` while key copy is held still for reading.
- **Use deterministic physics**:
  - Snappy arrivals & focus jumps: `spring(tau, 0.58, 22)` or `FocusMarker.chase(...)`.
  - Heavy landings: `spring(tau, 0.52, 16)` paired with `cameraShake(t, t0, ...)` and `ctx.sfx("impact")`.
  - Camera anticipations: `cameraTrack(t, keys)` with `lead` so the camera moves slightly ahead of beat focus.
- **Boundary Continuity**:
  - **Element carry (`morph-rect` / `zoom-through` / `iris` / custom shader `uCarryA` & `uCarryB`)**: Expose `carry(s, side)` so the focal region morphs or dives continuously across cuts.
  - **Spatial portal carry (`portal-in` / `portal-out`)**: Project the outgoing slide onto an actual 3D surface inside the incoming scene (`portal.in(s)`), syncing `cam.aspect` and `cam.updateProjectionMatrix()` before computing clip-space corners.

---

## 4. Composition, Legibility & Audio Mixing Discipline

- **Respect the 1920×1080 safe frame**: Keep primary titles and body copy inside `x ∈ [120, 1800]`, `y ∈ [110, 960]` with `maxWidth` set on multi-line blocks. Leave generous negative space (`≥ 35–50%` open canvas on editorial slides) instead of filling every corner.
- **3D text readability**: Keep `TextBlock.in3D()` cameras nearly front-facing during reading holds so projected em height stays crisp and well above thumbnail size.
- **No decorative clutter**: Do not invent stock clip-art motifs (confetti particles, floating gears, generic lightbulbs, coin stacks). Express concepts through typography, spatial geometry, shader fields, and real data/canvas textures.
- **Keep UI SFX out of the sub-bass**: `createSynthAudio({ score, uiHighpassHz: 240 })` automatically high-passes light UI cues when a `score` is present so they stay crisp.
- **Duck music under heavy hits**: `ducking: true` (default) dips `musicBus.duck` during `impact`, `sub`, `whoosh`, `boom`, and heavy transition cues.
- **Respect headroom**: Stagger stacked `impact` / `sub` calls by `≥ 0.04s` or adjust `gain` so the exported WAV stays cleanly below clipping (`maxPeak: 0.86`, `≤ -1.3 dBFS`).
