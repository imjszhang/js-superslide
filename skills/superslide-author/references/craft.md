# SuperSlide Craft & Direction Standards

These guidelines keep GPU presentations feeling like cohesive, cinema-grade motion pieces rather than animated slide templates.

---

## 1. Rhythm & Stillness

- **Contrast beat durations**: Mix fast kinetic accents (`0.8–1.4s`) with generous reading holds (`2.5–5.0s`). Avoid uniform `dur: 2.0, hold: 2.0` across every scene.
- **Let reads settle**: Motion earns attention; stillness lets meaning register. When using `handFloat(t, { weight })`, smoothly ramp `weight` toward `0` while key copy is held still for reading.
- **Use deterministic physics, not arbitrary smoothstep everywhere**:
  - Snappy arrivals & focus jumps: `spring(tau, 0.58, 22)` or `SelectBox.chase(...)`.
  - Heavy landings: `spring(tau, 0.52, 16)` paired with `cameraShake(t, t0, ...)` and `ctx.sfx("impact")`.
  - Camera anticipations: `cameraTrack(t, keys)` with `lead` so the camera begins moving slightly ahead of the beat focus.

---

## 2. Visual Continuity (Carry Across Boundaries)

A transition feels stitched together when it simply hides Scene A behind an effect and reveals Scene B. Design what **survives** the boundary:

1. **Spatial portal carry (`portal-in` / `portal-out`)**: Project the outgoing slide onto an actual 3D surface inside the incoming scene (`portal.in(s)`), or dive out of a framed window (`portal.out(s)`). Always sync `cam.aspect` and `cam.updateProjectionMatrix()` before computing clip-space corners.
2. **Physical anchor carry (`fold`)**: Fold the outgoing slide into a paper plane that lands squarely at `anchor(s) -> { x, y, size, angle }` inside the incoming composition.
3. **Focus carry inside a scene (`SelectBox.chase`)**: Instead of fading boxes in and out around every bullet, keep **one** `SelectBox` alive and let `.chase(t, keyframes)` spring-hop cleanly from element to element, guiding the viewer's eye without cuts.

---

## 3. Composition, Legibility & Anti-Cliché Rules

- **Respect the 1920×1080 safe frame**: Keep primary titles and body copy inside `x ∈ [120, 1800]`, `y ∈ [110, 960]` with `maxWidth` set on multi-line blocks. Leave generous negative space (`≥ 35–50%` open canvas on editorial slides) instead of filling every corner.
- **3D text readability**: When placing `TextBlock.in3D()` in perspective scenes, keep the camera viewing angle nearly front-facing during the reading hold and ensure the projected height stays crisp and well above thumbnail size.
- **No decorative clutter**: Do not invent stock clip-art motifs (confetti particles, floating gears, generic lightbulbs, coin stacks). Express concepts through typography, spatial geometry, shader fields, and real data/canvas textures.
- **Verify visually**: Always inspect every PNG produced by `node cli/superslide.js verify decks/<name>` via `read_file`. Check contrast over bright Bloom areas and confirm `Overlay` text renders *after* `gfx.post()`.

---

## 4. Audio Mixing & Low-End Discipline

When pairing a continuous or per-scene `SCORE` with procedural `ctx.sfx(...)`:

- **Keep UI SFX out of the sub-bass**: `createSynthAudio({ score, uiHighpassHz: 240 })` automatically high-passes light UI cues (`click`, `select`, `type`, `page`, `chime`) when a `score` is present so they stay crisp and never muddy the music's bassline.
- **Duck music under heavy hits**: `ducking: true` (default) automatically dips `musicBus.duck` during `impact`, `sub`, and `whoosh` hits and recovers smoothly, preserving punch in both live playback and `superslide export` MP4 renders.
- **Respect headroom**: Avoid triggering stacked `impact` / `sub` calls at the exact same millisecond; stagger dense cues by `≥ 0.04s` or adjust `gain` so the exported WAV stays well below clipping (`maxPeak: 0.86`, `≤ -1.3 dBFS`).
