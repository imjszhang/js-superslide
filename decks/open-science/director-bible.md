# Director's Bible — `open-science` ("Optical Specimen Bench")

## 0. Shared Visual & Acoustic World
- **Concept**: **"The Transparent Apparatus (可透视的科学)"** — Cinema transitions cleanly from darkfield immersion microscopy (`#061015`, luminous fluorophore cyan `#3de4cb`, sodium amber `#eba042`) into sunlit warm archival cotton-vellum (`#f2ede3`, carmine vermilion `#c84b31`, mineral teal `#157a74`) as closed black-box science opens to physical light.
- **Typography**: `cjkSerif` / `Newsreader` (`96–176px` hero statements) paired with `GeistMono` (`24–26px` optical stage coordinates & HUD). Minimum `scaleRatio >= 3.5×`.
- **Hard Anti-PPT Constraint**: **ZERO prose paragraphs on screen**. Maximum **18–25 CJK chars** on any slide; every explanation lives in spoken `notes[]`. Full-bleed **100%** physical 3D stages (`ctx.stage()`) & GLSL optical chambers.

---

## 1. Six-Scene Visual Script & Beat Cadence

| # | Scene ID | File | Enter Transition | Beats (`delay / dur / hold`) | Max Screen Copy |
|---|---|---|---|---|---|
| 1 | `lens` | `scenes/s01-lens.js` | `fade` | B0: `0 / 3.4 / 1.8` · B1: `0.5 / 4.2 / 4.2` | `PLATE 01 · λ = 546 nm` / `看不见过程，只剩断言。` / `可透视的科学` |
| 2 | `slits` | `scenes/s02-slits.js` | `glass-peel` (`1.65s`, 3D peel + shadow) | B0: `0.4 / 3.0 / 1.6` · B1: `0.4 / 4.6 / 4.2` | `02 · APERTURE` / `打开三道孔径` / `100% COHERENCE` |
| 3 | `culture` | `scenes/s03-culture.js` | `lens-plunge` (`1.55s`, 3D concave lens dive) | B0: `0.4 / 3.2 / 1.8` · B1: `0.4 / 5.2 / 4.6` | `03 · GRAY-SCOTT` / `在开放中自组织` |
| 4 | `lattice` | `scenes/s04-lattice.js` | `portal-in` (`3.0s`, 3D slide zoom-out) | B0: `0.4 / 4.0 / 2.0` · B1: `0.4 / 5.6 / 4.8` | `04 · PROVENANCE` / `可溯源的证据晶格` |
| 5 | `scale` | `scenes/s05-scale.js` | `prism-louvre` (`1.75s`, 12 optical louvres) | B0: `0.5 / 3.4 / 2.0` · B1: `0.4 / 4.6 / 4.6` | `05 · SCALE` / `3.4×` `−62%` `+48%` / `开放数据复用` |
| 6 | `light` | `scenes/s06-light.js` | `vellum-turn` (`1.70s`, 3D vellum page curl) | B0: `0.4 / 3.4 / 1.6` · B1: `0.5 / 4.8 / 5.5` | `把科学交还给光。` / `可阅读 · 可运行 · 可生长` |

---

## 2. Silent-Film Staging & One-Take Handoff Contracts

1. **`s01-lens.js` (`lens`) → `glass-peel` → `s02-slits.js` (`slits`)**:
   - **Action (`lens`)**: 3D darkfield obsidian shutter slabs cover a precision glass optical condenser stage (`ctx.stage({ ibl: "darkfield", shadows: true, depthTexture: true })`). Beat 0 slowly slides & tilts open a heavy bevelled shutter revealing cyan caustics + vernier glass rings underneath as shallow DoF racks into crisp focus. Beat 1 locks onto the exposed optical plate while `"可透视的科学"` resolves over clean dark negative space.
   - **Handoff**: Right edge peels diagonally forward & away in 3D via `glass-peel`, casting a moving directional shadow directly onto `s02-slits` darkfield wave chamber.
2. **`s02-slits.js` (`slits`) → `lens-plunge` → `s03-culture.js` (`culture`)**:
   - **Action (`slits`)**: Full-bleed darkfield wave optics (`gfx.pass`). Coherent amber plane wave sweeps from left onto a vertical barrier with 3 mechanical shutters (`x = 0.34`), radiating turquoise-gold Huygens-Fresnel fringes across the entire right `66%` canvas. Dragging horizontally controls slit opening in real time (`pointer()` + `audio.param("hum")`). Concise headline (`打开三道孔径`) sits cleanly in the calm upper-left dark corner; tiny slit markers align with the 3 slits.
   - **Handoff**: `carry` locks onto central focal zone `(x: 1120, y: 240, w: 620, h: 600)`; `lens-plunge` bends the frame radially forward with convex specular rim & depth shadow straight over `s03-culture`'s 3D Petri lens.
3. **`s03-culture.js` (`culture`) → `portal-in` → `s04-lattice.js` (`lattice`)**:
   - **Action (`culture`)**: 3D microscope macro stage (`ctx.stage`) framing a physical beveled glass & brass Petri dish across center-right full canvas, textured with live `ctx.gfx.pingPong()` Gray-Scott Turing coral morphogenesis. Beat 0 shows one isolated center colony; Beat 1 injects 6 asymmetric catalytic seeds expanding into lush branching coral labyrinths (`pointer()` adds drops). Minimal title at bottom-left (`在开放中自组织`).
   - **Handoff**: `s04-lattice` implements `portal.in(s)` projecting `s03-culture` onto the luminous central glass specimen slide (`cam` Beat 0 starts tight on that exact slide so `seamOutDiff <= 0.14`, then smoothly pulls back through the crystal lattice!).
4. **`s04-lattice.js` (`lattice`) → `prism-louvre` → `s05-scale.js` (`scale`)**:
   - **Action (`lattice`)**: 180 `InstancedMesh` crystal polyhedra, glowing provenance bonds, exponential fog, and orbital macro camera pull-back revealing citation pulses racing across verified clusters, while DoF shifts smoothly across foreground & core.
   - **Handoff**: `prism-louvre` splits outgoing darkfield into 12 vertical lit optical glass louvres rotating cleanly to expose `s05-scale`'s sunlit architectural cotton-vellum monolith relief, bridging dark ↔ light polarity gracefully without a jarring flash.
5. **`s05-scale.js` (`scale`) → `vellum-turn` → `s06-light.js` (`light`)**:
   - **Action (`scale`)**: Sunlit 3D cotton-vellum ground plane (`ctx.stage({ ibl: "gallery", shadows: true })`). Beat 0 extrudes a bold terracotta monolith casting crisp long shadows (`3.4×` giant Newsreader serif + `"跨学科数据复用"`). Beat 1 pulls wider to reveal companion mineral-teal monoliths (`−62%` 复现排障, `+48%` 引用增益). Zero flat white PPT rectangles!
   - **Handoff**: `vellum-turn` physically curls and turns the warm cotton-vellum sheet over with subtle crease shadow onto `s06-light`.
6. **`s06-light.js` (`light`)**:
   - **Action**: Real extruded 3D flint-glass triangular prism floating above textured archival vellum (`ctx.stage({ ibl: "warm", shadows: true })`), refracting an incoming amber ray into an animated continuous optical dispersion spectrum fan swept across the vellum surface. Giant `"把科学交还给光。"` + `"可阅读 · 可运行 · 可生长"` settle cleanly into complete stillness.
