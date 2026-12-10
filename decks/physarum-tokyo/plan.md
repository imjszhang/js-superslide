# No Brain, One Network — How a Single Cell Rebuilt Tokyo's Rail Map

## 1. Subject, Delivery Mode & Fact Boundary

- **Deck ID**: `physarum-tokyo` (`decks/physarum-tokyo/`)
- **Delivery Mode**: `standalone` (self-explanatory from bare screen copy alone; zero hidden presenter notes required)
- **Language & Typography**: Concise English using bundled engine presets (`Newsreader` `serif` / `serifIt` + `GeistMono` `mono` / `monoMed`; zero external fonts)
- **Audience & Takeaway**: General science, design, and engineering viewers. Leave convinced that resilient, city-scale network design can emerge from a single local feedback rule—without central planning, and only by trading extra length for backup loops.
- **Core Thesis (with Tension)**: Without neurons or a blueprint, a single slime mold cell recreated a transport web comparable to Greater Tokyo's rail network in ~26 hours—not by finding the shortest possible tree (which snaps when one link breaks), but by pruning idle veins while keeping redundant high-flux loops alive.
- **Planned Runtime (Full 5-Scene Deck)**: ~88 s across 5 scenes, 15 beats, spanning all 4 visual media (`graphic` · `tactile` · `world` · `architectural` · `graphic`).
- **Verified Facts (Source Guardrail)**:
  - Organism: *Physarum polycephalum* — single giant multinucleate acellular slime mold plasmodium; vivid yellow-amber branching tubular network; no brain, no neurons, no central blueprint.
  - Study: A. Tero, T. Nakagaki et al., *Science* **327**, 439–442 (January 2010), Hokkaido University / University of Oxford.
  - Arena: 36 oat flakes on moist agar laid out in the geography of Tokyo and 35 surrounding Greater Tokyo cities, bounded by coastline and Pacific Bay, with bright illumination over inland mountain barriers and water (photophobic avoidance raises effective travel cost).
  - Dynamics & Timeline: Inoculated at Tokyo; dense exploratory plasmodial sheet expands outward to engulf all flakes; within ~26 hours, redundant low-flux filaments thin and retract while high-flux tubes carrying rhythmic bidirectional cytoplasmic shuttle streaming (reversing roughly every 1–2 minutes) thicken into main arteries.
  - Finding: Comparable to the real Greater Tokyo rail network in combined cost (total length), transport efficiency, and fault tolerance (retains backup loops against single-link cuts rather than collapsing to a brittle minimum spanning tree).
  - Local Adaptation Rule: Tube conductivity strengthens nonlinearly with flow flux and decays when idle: `dD/dt = f(|Q|) - rD`.
- **Explicit Do-Not-Invent List**: No fabricated network km totals, efficiency percentages, percentage improvement over human rail, oat flake weights, dish diameter in cm, lux values, incubation temperature, intermediate hour timestamps not stated in the study summary (use phase labels `0 h`, `Expansion`, `Pruning`, `~26 h`), or unverified station-by-station labels/ridership figures.

---

## 2. Unifying Threads

- **Setup → Payoff Callback**: Scene 1 opens on a single amber node labeled `TOKYO` surrounded by 35 hairline rings on archival ivory vellum, briefly shadowed by a bare brittle tree. Scene 5 returns to the exact same `TOKYO` + 35-ring concentric geometry inverted to deep charcoal ink—now locked into the settled redundant loop web earned inside the agar dish.
- **Folio Arc**: Quiet top-right phase markers progress `PLATE I` → `36 NODES` → `0 H` / `~26 H` → `dD/dt` → `PLATE V`.
- **Audio & Silence Arc**: `s01-hook` opens in **silence (`null`)**; `s02-arena` brings a low dry condenser hum + crisp placement ticks; `s03-dish` swells with an organic oscillating darkfield bed paired to bidirectional shuttle rhythm; `s04-rule` strips back to sparse rhythmic pulse and drops to a hard mute on the fault-blade cut; `s05-payoff` resolves to **pure silence (`null`)** on the closing line.

---

## 3. 30-Second Bare Screen-Copy Read-Through (Standalone — Zero Notes)

1. **OPEN (`s01-hook`)**: `No brain. No blueprint.` → `In 2010, a single yellow cell rebuilt Tokyo's rail map.` *(Tero et al. · Science 327, 439–442 · Jan 2010)*
2. **↳ HOW (`s02-arena`)**: `Thirty-six oat flakes on moist agar.` → `Tokyo at the center. Thirty-five surrounding cities.` → `Bright light bars mountains and bay.`
3. **↳ THEN (`s03-dish` ★ Hero)**: `One cell starts at Tokyo.` → `First, it floods everywhere light allows.` → `Idle veins retreat. Busy highways swell.` → `~26 hours. Tokyo's rail web.`
4. **↳ WHY (`s04-rule`)**: `No leader directs the traffic.` → `dD/dt = f(|Q|) − rD` → `Cut one link. A minimal tree splits.` → `Extra loops cost length—and stay connected.`
5. **↳ THEREFORE (`s05-payoff`)**: `Cost, speed, resilience—balanced from below.` → `Local rules match human rail design.` → `Intelligence need not live in a head.`

---

## 4. Scene-by-Scene Visual Concept Table (Zero 3D Text Plaques)

| ID & Role | Medium / Polarity | Beats (`dur+hold`) | Physical / Optical Proof Mechanic | Transition In | Audio Cue |
|---|---|---|---|---|---|
| `s01-hook`<br>*setup* | `graphic`<br>`light` (ivory vellum) | 2 (`3.0s`, `5.8s`) | Black concentric transit ticks fracture outward into amber filaments radiating from the single central `TOKYO` dot amidst wide vellum negative space. | Initial fade from black | `null` (silence) |
| `s02-arena`<br>*tension* | `tactile`<br>`mid` (daylight glass on basalt) | 3 (`2.8s`, `6.0s`, `4.2s`) | Curved translucent acetate Kanto coastline mask lowers onto pale agar under raking daylight with soft PCF shadow; 36 sculpted oat flakes bounce into place; stark optical light stencil locks onto western mountains and Tokyo Bay. | `createDepthTransition` (`coast-peel` along depth field) | `condenser` (low hum + ticks) |
| `s03-dish` ★<br>*evidence*<br>**(Stage 2 Slice)** | `world`<br>`dark` (darkfield macro lab bench) | 4 (`2.4s`, `7.8s`, `4.2s`, `10.0s`) | Real deterministic Kirchhoff conductance relaxation solver (`dD/dt = f(\|Q\|) - rD`) on a dense curved planar graph across 36 Greater Tokyo oat flakes inside a two-pass refractive borosilicate petri dish & wet agar meniscus. B0: macro close-up on inoculated Tokyo oat flake; B1: cold volumetric photophobic barrier beams activate as a ruffled translucent plasmodial fan & ~460+ curved veins flood habitable Kanto; B2: irreversible retraction leaves glistening ghost slime sheaths while swollen wet amber arteries carry reversing bidirectional shuttle pulses; B3: commanding editorial dish frame + **interactive `pointer()` link cut** that instantaneously re-solves flow and reroutes cytoplasmic pulses around surviving backup loops. | `createDepthTransition` (`iris-condenser` darkfield plunge) | `shuttle` (pulsing organic pad + `water`/`hum` beds) |
| `s04-rule`<br>*mechanism / complication* | `architectural`<br>`light` (sunlit matte plaster wall) | 4 (`2.4s`, `5.2s`, `6.8s`, `4.4s`) | Twin relief slabs carved in raking diagonal skylight: shortest Minimum Spanning Tree (left) vs. feedback loop network (right). A hard physical shadow blade cuts one core trunk on both—amber pigment drains dead across half the minimal tree while continuing smoothly around the backup ring on the right. | `createLiveTransition` (`host: "A"`, glass-slit aperture crossing) | `metronome` (dry pulse; silent hit on cut) |
| `s05-payoff`<br>*callback* | `graphic`<br>`dark` (archival charcoal ink) | 3 (`4.2s`, `2.6s`, `7.4s`) | Callback to Scene 1's concentric `TOKYO` + 35-ring plate inverted to charcoal; settled loop network renders as razor amber hairline with qualitative proportional balance bars comparing total length, travel efficiency, and intact resilience under cut. | `createDepthTransition` (`relief-collapse` polarity flip) | Fades to `null` (silence) |

### Stage 2 Hero Slice Notes (`s03-dish`)
- **B0 (`0 H`)**: `One cell starts at Tokyo.` / `Physarum polycephalum · 36 oat flakes on agar` — *VO*: "No nervous system, no map—just a single giant cell sharing thousands of nuclei, set onto a wet oat flake marking Tokyo. Thirty-five unlinked flakes wait across the agar plate."
- **B1 (`EXPANSION`)**: `First, it floods everywhere light allows.` / `Photophobic fan avoids bright mountains and bay` — *VO*: "In the Hokkaido and Oxford study published in Science in January 2010, researchers used bright light to mimic inland mountain barriers and water. Because Physarum avoids strong light, its advancing yellow sheet bends naturally around Tokyo Bay and the highlands."
- **B2 (`PRUNING`)**: `Idle veins retreat. Busy highways swell.` / `Shuttle flow reverses every 1–2 minutes` — *VO*: "Once flakes are engulfed, the cell trims its own excess. Rhythmic shuttle streaming drives cytoplasm back and forth roughly every one to two minutes; high-flux channels widen while idle filaments thin and retract into faint slime trails. (Pause. Let the outer fan vanish.)"
- **B3 (`~26 H`)**: `~26 hours. Tokyo's rail web.` / `Tero et al., Science 2010 · Click a vein to cut` — *VO*: "Within roughly twenty-six hours, the settled arteries match the logic of Greater Tokyo's railways across length, efficiency, and fault tolerance. Notice the surviving rings—click any thick link to sever it and watch flow immediately reroute instead of severing the city. (Hold quietly.)"
