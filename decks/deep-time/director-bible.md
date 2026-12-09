# Director's Bible · `deep-time` (Cinema v2 3-Scene Benchmark Slice)

## 1. Medium Rhythm Table

| # | Scene ID | `medium` | Polarity | Density | Screen Copy | `notes[]` Role |
|---|---|---|---|---|---|---|
| 1 | `axis` | `graphic` | Light (warm ivory stock `#f3efe7`, obsidian `#111317`, vermilion `#d9381e`) | Minimal (`~78%` quiet negative space) | `One second.` / `4,540.0 Ma` rolling tabular readout | Explains compressing Earth's 4.54 billion years into a single optical shutter beat. |
| 2 | `strata` | `world` | Dark pre-dawn indigo → blazing backlit golden-amber horizon | Dense (3,200 beveled hexagonal basalt columns + mirror caldera + volumetric sun shafts) | `Weight turns` / `dust to stone.` | Describes slow deposition and volcanic crystallization rising across geological epochs. |
| 3 | `fold` | `tactile` | Light raking studio cotton-rag folio suspended over deep slate drafting bed | Balanced (crisp matching topographic contours + vermilion transect + hovering strip) | `We only stand` / `on the last millimeter.` | Connects the exact 3D caldera elevation field compressed flat onto a human archival sheet. |

## 2. One Extraordinary Mechanic + One Irreversible Temporal Event

1. **`axis` (`graphic`)**
   - *Mechanic*: Infinitely sharp GLSL derivative (`aaLine`) Swiss meridian & logarithmic calibration plate with isotropic archival paper tooth, bundled `Unb` / `Geist` / `GeistMono` typography, a live mechanical `drawRollingCounter` odometer (`0.001 → 4,540.0 Ma`), and an asymmetric architectural aperture frame wired to host Scene 2's live GPU render target.
   - *Temporal Event (`0s → 4.6s`)*: Opens nearly sealed behind an obsidian focal-plane curtain split by a glowing vermilion hairline; the shutter snaps dramatically across the frame revealing warm ivory stock, crisp logarithmic scale ticks unfurl from the meridian, giant asymmetric display type arrives tightly, and the rolling geological clock surges exponentially across four orders of magnitude into its calm hold.
2. **`strata` (`world`)**
   - *Mechanic*: Single-draw-call `createInstancedField` of **3,200 chamfer-capped hexagonal basalt columns** (`mergeGeometries`) shaded with `stage.material()` (triplanar volcanic grain, Voronoi micro-fractures, glossy wet meniscus band near `y = 0`, 2048² PCF soft shadow pass, half-res bilateral SSAO `post.ao = 0.68`), mirrored in a **real planar reflection sea (`stage.reflection()`)** with sparkling multi-octave horizon glints, beneath a dynamic Rayleigh-Mie sky, cloud strata, and half-res volumetric crepuscular rays.
   - *Temporal Event (`0s → 5.6s`)*: Starts gazing across a dark, brooding, almost submerged mirror caldera before dawn; cascading radial uplift raises towering canyon walls of 3,200 hexagonal columns from beneath the waterline while `stage.setLight()` swings the sun upward past the canyon mouth, transforming the entire world from dark slate-indigo to blazing amber-gold rim-lit splendor.
3. **`fold` (`tactile`)**
   - *Mechanic*: High-subdivision `120×72` parametric heavy cotton-rag archival sheet (`createParametricSurface`) with real undulating curl waves, shadowed onto a matte dark slate drafting bed via `stage.shadow` + `post.ao`, printed with a razor-sharp 2048×1152 anisotropically filtered topographic contour map derived from **Scene 2's exact heightfield equation**, silk-vs-matte ink roughness contrast, cotton fiber normal grain (`mAnisoGrain`), backlit ridge translucency (`s.sss`), and a physically offset elevated callout slip casting a real soft penumbra shadow.
   - *Temporal Event (`0s → 5.0s`)*: Enters tightly arched/rolled across the sunlit bed in steep raking chiaroscuro; unfurls gracefully flat in a sweeping diagonal wave as camera rises into an editorial three-quarter macro angle, the animated vermilion elevation transect traces cleanly across the canyon crest, the hairline scale ruler stamps `+412 m`, and the elevated slip glides gently into crisp floating rest.

## 3. Physical Transition Plan (`A -> B`)

| Boundary | Transition | Mechanism |
|---|---|---|
| `axis → strata` | `shutter-portal` (`createLiveTransition`, `host: "A"`, `dur: 1.75s`) | Scene 2 renders live into `s.liveTarget` straight inside the crisp rectangular aperture framed inside Scene 1's Swiss graphic plate; the aperture expands cleanly from its right-hand editorial column to fill the exact `16:9` viewport while the paper frame and headline accelerate outward in crisp parallax. Zero double-exposure ghosting. |
| `strata → fold` | `depth-rift` (`createDepthTransition`, `needsDepth: true`, `dur: 1.65s`) | Driven by Scene 2's real linear depth buffer (`depthNormA`). Foreground basalt pillars rush outward and peel off in crisp terraced depth layers receding toward the blazing horizon, each active elevation contour lit by a narrow warm-amber razor rim uncovering Scene 3's tactile cotton folio underneath. |
