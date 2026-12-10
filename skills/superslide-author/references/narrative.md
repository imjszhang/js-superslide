# SuperSlide Visual-Essay Narrative Primitives & Blind Script Rubric

High visual craft (`8.5+/10`) still fails as a presentation if it strings together ornamental spectacles dressed in hollow slogans — and a rigid single-genre story template fails just as badly by flattening a product keynote, an incident postmortem, and a math proof into the same five-act documentary. This reference defines **genre-, topic-, and style-neutral Stage 1 primitives**, separates **locked narrative truth** from **fluid visual exploration**, and enforces quality strictly through universal invariants.

---

## 0. Context Intake, Delivery Mode & Truth Guardrail

Before writing any scene code, produce **`decks/<name>/plan.md`** (combining subject truth, delivery mode, bare causal spine, and divergent visual directions; legacy decks with separate `brief.md` / `script.md` remain supported):

1. **Identity & Links**: exact project/brand/topic name, casing, tagline, URL, repository, preprint/paper, incident ID, or event date.
2. **Delivery Mode (`standalone` vs. `keynote`), Audience & Outcome**:
   - **`standalone`**: viewers open the HTML/video directly with no live presenter. Anchor the real subject/domain early (e.g., via a quiet identity stamp, date/context line, or concrete domain anomaly) without turning Beat 0 into an upfront ad billboard before the viewer feels the tension. The full bare screen-copy chain MUST remain self-explanatory in 30 seconds without opening hidden `notes[]`.
   - **`keynote`**: a live speaker paces and voices the deck. Screen copy can stay tighter, faster, and punchier while `notes[]` hold spoken commentary, nuance, caveats, and pacing cues.
3. **Real Sources & Fact Boundary (Do-Not-Invent List)**: list sources actually inspected and facts verified, plus facts explicitly omitted or forbidden to fabricate (benchmarks, user counts, root causes, timestamps, pricing, dates, citations). When a deck relies on a synthetic, fictional, or illustrative teaching scenario (or synthetic datasets/phantoms), label it explicitly as `synthetic` and forbid inventing real-world brands, vendor specs, comparative benchmarks, or patient/customer data.

> **`plan.md` is a truth guardrail and structural compass — NOT a spec sheet to dump onto screen, and NOT a frozen shader/geometry work order.** Keep on-screen text sparse and scannable; let factual precision, candid boundaries, and real tradeoffs build authority (`VETO-BROCHURE`).

---

## 1. Genre- & Style-Neutral Stage 1 Primitives

Never force every deck into one archetype (e.g., always opening on a slow silent printed page, always running a single unbroken physical object across 5 scenes, or always inserting solemn pauses). Compose organically from these **neutral, co-equal primitives**:

### A. Tension Patterns *(why the viewer keeps clicking — pick or blend)*
- `expectation-vs-reality` — a familiar promise, habit, or metric meets contradicting evidence.
- `scale-or-mechanism-reveal` — an opaque system or macroscopic outcome opens to expose the hidden engine beneath.
- `mystery-to-root-cause` — a concrete anomaly or failure traces backward through clues and ruled-out suspects to its real trigger.
- `constraint-tradeoff-choice` — competing hard limits show why naïve solutions break, earning a deliberate design choice and honest tradeoff.
- `thesis-counterexample-synthesis` — an intuitive rule gets stress-tested by a counterexample until a tighter principle emerges.

### B. Continuity Primitives (`continuity` + `handoff`) — *4 co-equal cross-scene links*
Cross-scene coherence does **not** require carrying the same physical object from first frame to last. Declare whichever neutral link native to the story joins `Scene N → Scene N+1` (you may mix primitives within one deck):
1. **`object`** — a single tangible artifact transforms in form, quantity, or state across scenes.
2. **`axis`** — a shared timeline, UTC clock, depth meter, probability bar, or coordinate axis persists steadily while the surrounding world swaps.
3. **`portal`** — the camera genuinely passes through an aperture, lens, window, cut, or viewport from one layer or scale directly into the next *(reserve `portal` for true spatial openings — do not use it as a generic label for ordinary cuts or wipes)*.
4. **`rhyme`** — distinct subjects connect via a matching kinetic vector, directional sweep, light-polarity inversion, or compositional mirror.

### C. Proof Grammars (`proof`) — *deductive logic only (zero shaders/APIs in Stage 1)*
Specify *how a muted viewer understands why the claim is true* using a deductive mode — save the concrete 3D/GLSL realization for Stage 2–3:
- `scale-shift` — make magnitude, drop-off, ratio, or compounding unmistakable by direct spatial/temporal scaling.
- `mechanism-test` — show a system executing, filtering, colliding, routing, or isolating a boundary condition.
- `juxtaposition-cut` — split, mask, align, or overlay two states side-by-side to expose a hidden gap, latency, or asymmetry.
- `interactive-probe` — let the viewer perturb a parameter, reveal a witness, or scrub a threshold to watch an invariant hold or fail.
- `primary-artifact` — let an authentic record, equation, trace, quote, specimen, or live output speak directly before commentary.

### D. Beat Pacing Roles & Runtime-to-Scale Band *(avoid fake `0.1s` Stage 1 schedules)*
Match total scene and beat count organically to the speaking/viewing runtime instead of inflating short pieces into dense 6-scene arcs:
- **`~60–90 s`** *(lightning keynote, teaser, pitch)*: typically **`3–4` scenes, `8–12` beats** (room to punch hard and breathe live — avoid cramming 18–20 beats into 90 seconds).
- **`~2–3 min`** *(visual essay, postmortem, paper/product explainer)*: typically **`4–6` scenes, `13–22` beats**.
- **`~3–5 min`** *(deep-dive talk)*: typically **`6–8` scenes, `20–30` beats**.

Tag beats with functional pacing roles tuned to the deck's actual genre and energy:
- `punch` — brisk, sharp hit or cut.
- `unfold` — stepped escalation revealing structure or layers.
- `turn` — abrupt reversal, fault injection, objection, or frame break.
- `breath` — sparse (0–5 word) visual pause or quiet drop when weight/arrival calls for it.
- `hold` — sustained frame for digesting a payoff, proof, or interactive probe.

---

## 2. Six Universal Pillars of Visual Storytelling

1. **`But / Therefore` Causal Spine (Never `And Then` Brochures)**
   - Every scene after Scene 1 must answer a question, tension, objection, or constraint left open by the immediately preceding scene.
   - Connect adjacent scenes with a directional link (`WHY`, `BUT`, `THEREFORE`, `HOWEVER`, `MEANWHILE`, `UNTIL`, `SO`, `CALLBACK`). If the only honest link is `AND ALSO`, merge, reorder, or cut one scene.
   - Pair every cut with one of the **4 Continuity Primitives (`object | axis | portal | rhyme`)** so world transitions feel intentional rather than disconnected slides.
   - Include at least **one genuine complication, tradeoff, counterexample, or turning point** — and shape tonal/luminance polarity dramatically rather than mechanically. Only avoid **3+ consecutive** scenes locked in the exact same polarity/density bucket: intentional **2-scene pressure holds** (e.g., `dark → dark → light` compression-and-release, or `mid → dark → dark → light`) and `dark` or `mid` openings are often far stronger than robotic `light → mid → dark → light → dark → light` ping-pong alternation.

2. **Varying Scene Depth & Multi-Beat Proof Ladders**
   - Avoid the monotonous `2-Beat` rut (`B0: object appears` → `B1: camera pulls back + headline`).
   - On core proof scenes, build **3–4+ escalating beats** where each step *reframes* the previous one (e.g., baseline → contrast/anomaly → break/flip → synthesis/landing), contrasted against shorter 1–2 beat punches where momentum demands speed.
   - Match entry breathing and beat contrast to the genre: `deck.js` natively supports per-beat `delay` and `hold` (`{ delay, dur, hold, page }`). Use visual-first `delay` (`0.6–2.0s`) and sparse/0-word `breath` beats wherever space, awe, or shock should land before copy; tighten or drop delays during rapid-fire `punch` runs or brisk `keynote` peaks.

3. **Proof-by-Seeing (Never Decorative Theme Metaphors)**
   - Each scene's proof grammar must *perform the actual deduction, test, or comparison* — never borrow cliché field aesthetics that merely decorate prose (e.g., glowing circuits for "fast software", generic galaxies for "big vision").
   - Mute test: *"If a viewer saw only the kinetic transformation plus minimal labels/units, would they grasp WHY the claim holds?"*

4. **Plainspoken Voice, Grounded Honesty & Channel Separation**
   - **On-screen copy**: concise, direct, concrete language with real subjects (zero hollow adjective stacks or pasted README walls). Keep individual beats scannable (`≤ 25` CJK chars / `≤ 15` words as a default discipline; move dense specs, methodology, and caveats into `notes[]` or compact scope footers).
   - **Empirical honesty builds credibility**: cite real sources/years/timestamps where relevant, preserve exact significant figures and measurement conditions, and distinguish verified measurements from estimates, synthetic demos, or design tradeoffs.
   - **Non-redundant `notes[]`**: never narrate visible animation step-by-step (*"Now the box opens and slides left…"*). Put into `notes[]` what pixels cannot say — context, caveats, tradeoffs, spoken transitions, and brief parenthetical pacing cues (e.g., `(Beat.)`, `(Speed up here.)`, `（停一拍。）`).

5. **Long-Range Setup → Payoff & Cohesive Threads**
   - Plant at least **one anchor** early — a question, anomaly, metric/axis, object, framing rhyme, assumption, or HUD folio sequence — and revisit or transform it in the closing act so the ending rewrites the opening.
   - Use the corner HUD folio (`beat.page`) for an organic secondary arc whenever it genuinely sharpens meaning (elapsed clock time, shrinking ratio, round counter `k`, latency jump, document state, return to baseline).

6. **Dynamic Acoustic Contrast & Purposeful Interaction**
   - Shape audio energy across the deck instead of looping one flat background track at constant intensity from start to finish: contrast full drive, stripped pulses, percussive drops, harmonic shifts, or intentional silence (`map: { sceneId: null }` or `"silence"` in `score.js`, plus continuous `audio.param(...)` beds where diegetic). Silence is a high-impact option when weight or suspension fits — not a mandatory tax on high-energy keynotes.
   - Include **1–2 optional interactions** (returning `pointer(kind, px, py, s)` from `create(ctx)`) only when the viewer's gesture embodies the thesis (probing a randomized test, scrubbing an incident timeline, comparing a tradeoff); skip decorative hover flourishes.

---

## 3. Optional Scene `narrative` Metadata Contract

Declare an optional plain-object `narrative` field on each scene so `node cli/superslide.js script <deckDir>` and `verify` (`.superslide-verify/script-sheet.md`) track the live argument chain:

```js
export const s02Scene = {
  id: "example",
  title: "Short scene title",
  medium: "architectural",
  enterWith: "axis-cut",
  narrative: {
    role: "complication",       // setup | tension | complication | mechanism | evidence | pivot | tradeoff | choice | callback
    polarity: "dark",           // light | mid | dark (tracks tonal contrast across scenes)
    connector: "BUT",           // directional link from the previous scene (omit on Scene 1)
    continuity: "axis",         // object | axis | portal | rhyme (use portal only for true aperture/viewport crossings)
    proof: "juxtaposition-cut", // scale-shift | mechanism-test | juxtaposition-cut | interactive-probe | primary-artifact
    handoff: "Shared UTC clock holds top-center as traffic curve snaps into routing graph",
    question: "Why did automated safeguards fail to stop the cascade?",
    claim: "One concrete falsifiable claim this scene establishes.",
    evidence: "Primary number, case, trace, or logical step.",
    source: "Verified source, date, or benchmark scope (note if synthetic/modeled)",
    callback: "Optional motif, axis, question, or folio planted or paid off here",
  },
  beats: [ /* intentional beats with genre-appropriate dur / delay / hold / page */ ],
  notes: [ /* non-redundant voiceover + (pacing cues) matching beats.length */ ],
  create(ctx) { /* ... */ },
};
```

---

## 4. Stage 1 Deliverable (`decks/<name>/plan.md`): Two Decoupled Layers

Write **`decks/<name>/plan.md`** *before* creating any scene `.js` file, keeping **locked contract** strictly separated from **fluid visual exploration** *(terminology note: **Layer 1A / 1B** here refer solely to the two layers of a Stage 1 `plan.md`, distinct from `docs/ARCHITECTURE.md`'s Layer 1 core runtime vs. Layer 2 recipes)*:

### Layer 1A · Hard Narrative & Truth Contract *(Locked after Stage 1 sign-off)*
1. **Brief, Mode & Truth Boundary**: Identity & links · `standalone` or `keynote` · Audience & desired shift/CTA · Chosen **Tension Pattern(s)** · Target runtime band (e.g., `~90s`, `~2–2.5 min`) · Verified Facts & Explicit **Do-Not-Invent List** (plus clear caveat if working from a synthetic scenario).
2. **Cohesive Threads**: Setup → Payoff anchor(s) · Optional folio arc · Acoustic energy arc (high-level contrast — e.g., drive / drop / silence / release — no synth patch code).
3. **30-Second Bare Screen-Copy Read-Through** *(zero visuals, zero `notes[]`)*: Numbered `OPEN` / `↳ CONNECTOR` lines across the whole deck showing exact draft screen intent. For `standalone`, this section alone must be coherent and compelling.
4. **Causal & Information Spine Table**: Compact table per scene with:
   - `Scene ID` · `Connector` · `Role` · `Core Claim / Question` · **`Proof Grammar`** (`scale-shift` | `mechanism-test` | `juxtaposition-cut` | `interactive-probe` | `primary-artifact`) · `Beat Count & Pacing Roles` (e.g., `3 beats: punch → unfold → turn` — coarse energy only) · `Draft Screen Lines (intent + copy budget)` · `notes[] Direction & Source/Caveat`.

> **Hard Prohibition inside Layer 1A**: Do **NOT** write engine APIs, GLSL/shader names, rendering recipes (`stage.volumetrics`, `surfWood`, `InstancedMesh`, bloom/Ao values), exact lighting rigs, pixel/meter coordinates, concrete prop dimensions, or sub-second (`0.1s`) micro-timing schedules. Keep Layer 1A pure truth, logic, pacing shape, and deductive intent.

### Layer 1B · Visual Direction Space *(Soft Hypotheses — 2–3 Tight, Distinct Concept Cards)*
Propose **2–3 genuinely distinct visual/world directions** capable of proving the **exact same Layer 1A contract** — keep each direction as a **scannable concept card (~6–10 bullets/lines, NOT a verbose transition script for unchosen worlds)** so the whole `plan.md` stays crisp and fast to review (~1–2 pages total).

Anti-convergence rules across the 2–3 directions:
- **Vary the material/aesthetic territory — no house cliché repeats**: separate the 2–3 directions across distinct physical/visual dimensions — such as **opacity/transmission** (opaque matte vs. translucent/refractive), **origin** (organic/fluid/geological vs. precision-machined/architectural), **surface finish** (raw tactile tooth vs. specular gloss), and **spatial form** (flat graphic/photographic plane vs. continuous volumetric space). Never repeat the same material family across multiple cards, and never place paper/print or brass metrology in more than one direction (unless the subject is literally printmaking or horology).
- **Vary opening polarity & rhythm shape**: at least one direction should open on **`dark`** or **`mid`**, and avoid defaulting every option to metronomic `light → mid → dark → light` ping-pong (use intentional 2-scene holds like `dark → dark → light` when tension wants to coil before breaking).
- **Vary primary continuity primitive(s)** across directions (`object` / `axis` / `portal` / `rhyme`).

Each concept card lists **only**:
1. **World, Material Territory & Opening Polarity**: aesthetic feel, `medium` blend (`graphic` / `tactile` / `architectural` / `world`), and concise polarity arc (e.g., `dark → dark → light → mid`).
2. **Primary Continuity Primitive(s)** (`object` / `axis` / `portal` / `rhyme`) in **one sentence** describing the deck's overarching seam grammar — *defer cut-by-cut transition prose until Stage 2–3 lookdev once a direction is actually chosen*.
3. **Compact Per-Scene One-Line Proof Twist**: *one core focal device or irreversible transformation per scene* (metaphor/staging surprise only — avoid packing multiple unrelated side-by-side tabletop props into a single scene, and include zero engine APIs, shaders, or sub-second timing tables).
4. **Optional Signature Interaction** (1 line) + **Main Creative Risk** (1 line).
- End with a 2-sentence recommendation — picking whichever direction truly fits the brief's energy and audience (not reflexively Direction A) — plus one candidate Stage 2 Hero Scene. Run the **Stage 1 Blind Narrative Critic** gate *first* to resolve any veto or structural weakness, then present the vetted `plan.md` for user sign-off (pick or hybridize) before Stage 2.
- **Autonomous / headless runs** *(no live user to pause for)*: select the strongest direction autonomously after vetting, record a brief selection rationale inside `plan.md`, and proceed directly to Stage 2.

> **Explicit Stage 2/3 Lookdev Discovery Right**: Only **Layer 1A** is locked at Stage 1 sign-off. The selected **Layer 1B** direction is a **starting compass, not a binding blueprint**. Once real frames render on GPU in Stage 2 (Hero Slice) and Stage 3 (Remaining Scenes), the author is **explicitly encouraged to upgrade, simplify, or replace** any scene's concrete visual object, staging layout, continuity carrier, transition mechanism, or exact `delay / dur / hold` timings whenever a stronger visual discovery emerges — provided Layer 1A's facts, causal spine, proof logic, and delivery legibility stay intact. Sync a brief revision note back into `plan.md` after verifying.

---

## 5. Blind Narrative Critic Rubric (Stage 1 & Stage 4 Gate)

Run a **zero-context, read-only `research` subagent** (zero `.js` files read, no prior authoring rationale pasted in, zero `decks/` or `inbox/` inspection; in **autonomous / headless environments** where no independent read-only subagent tool exists, execute the exact same 4 gut-checks, 5 vetoes, and 5 axes explicitly as a separate self-audit note in `plan.md` before building) at:
- **Stage 1 Gate**: grade `decks/<name>/plan.md` (against legacy `brief.md` if separate) and fix any fail/weakness **before presenting `plan.md` for user sign-off** (and before writing scene code). Require it to answer **4 genre-neutral bare-screen gut-check questions** before scoring:
  1. *After the opening beat(s), what concrete tension, mystery, anomaly, or constraint compels clicking forward — instead of reading a flat title card or ad billboard?*
  2. *If two middle scenes were shuffled with numbers removed, would the causal spine and continuity plan (`object` / `axis` / `portal` / `rhyme`) break immediately?*
  3. *Which moment forces a genuine shift — a complication, counterexample, root cause, tradeoff, or honest sting — rather than flat single-note advocacy?*
  4. *Does the ending pay off, answer, or transform the opening hook, question, axis, or motif?*
- **Stage 4 Gate**: grade the exported `.superslide-verify/script-sheet.md` alongside `decks/<name>/plan.md` (specifically checking compliance with **Layer 1A's truth & causal contract**, while welcoming legitimate Stage 2/3 visual upgrades from Layer 1B) and the rendered screenshots/evos.

### Critic Anti-Overfitting Guardrail
- **Do NOT penalize** a plan for: choosing `axis`, `portal`, or `rhyme` instead of a single continuous `object`; using brisk energetic pacing or continuous evolving audio in a high-energy `keynote` (instead of slow solemn silence); picking `3`, `4`, `6`, or `7` scenes organically instead of `5`; or leaving shader/API/geometry recipes and exact `0.1s` timings unspecified in Stage 1.
- **DO raise a non-blocking `[PREMATURE_SPEC]` advisory** at Stage 1 if Layer 1A leaks engine APIs, GLSL/shader details, exact pixel/mesh specs, or sub-second micro-timing tables; if Layer 1B's directions collapse into recolors or repeat the same material family (e.g., multiple paper/brass-metrology cards) or over-script cut-by-cut transitions for unchosen directions; or if scene/beat count severely exceeds the stated runtime band (e.g., 18+ beats crammed into a 90s lightning keynote).

### Five Hard Auto-FAIL Narrative Vetoes (ANY single hit = `Verdict: FAIL`)
1. **`VETO-UNGROUNDED` · Wrong Subject / Unverified Claims**: Deck substitutes a generic textbook essay for the user's specific product/project/`plan.md`, drops essential entity identity or outcome/CTA, or fabricates capabilities, benchmarks, timestamps, user counts, pricing, dates, or citations unsupported by verified sources.
2. **`VETO-SHUFFLABLE` · Shuffle-Proof Brochure List**: Removing scene numbers and shuffling two or more middle scenes leaves the deck just as coherent because chapters are parallel talking points (`And also…`) rather than a directional causal chain (`But / Why / Therefore…`).
3. **`VETO-BROCHURE` · Hollow Slogan / Spec Dump / Unanchored Praise**: Screen copy leans on abstract adjective-heavy slogans, dumps raw spec lists onto screen, hides real tradeoffs/tensions behind one-note praise, or — for **`standalone` decks** — puts essential framing/causal links exclusively inside hidden `notes[]` so the bare screen read-through cannot stand alone.
4. **`VETO-DECOR-METAPHOR` · Ornamental Pseudo-Metaphor**: Two or more core scenes rely on decorative topic-flavored visuals (or 3D text-signboard boxes) that merely *accompany* a claim instead of executing a genuine proof grammar (`scale-shift`, `mechanism-test`, `juxtaposition-cut`, `interactive-probe`, or `primary-artifact`).
5. **`VETO-REDUNDANT-VO` · Play-by-Play Narration**: Spoken `notes[]` routinely summarize what the animation is already visibly doing (or become the sole carrier of basic slide continuity in a `standalone` deck), rather than adding context, caveats, tradeoffs, or purposeful pacing directions.

### Five Narrative Axes (`0` vetoes, EVERY axis `≥ 8.0 / 10`, Mean `≥ 8.2 / 10`)
1. **Causal Spine & Stakes**: Inevitable directional progression, compelling genre-appropriate opening hook, and at least one sharp, earned turning point, complication, or tradeoff.
2. **Pacing & Beat Architecture**: Purposeful variation in scene depth and beat pacing roles (`punch` / `unfold` / `turn` / `breath` / `hold`) matched to the genre — avoiding repetitive `enter → headline` monotony.
3. **Proof-by-Seeing & Grounded Honesty**: Chosen proof grammars genuinely test or demonstrate each claim (zero plaque crutch); facts/metrics carry accurate scope and candid boundaries.
4. **Voice, Economy & Acoustic Contrast**: Crisp, direct, concrete human language; clean separation between bare screen copy and `notes[]`; purposeful acoustic energy contrast (drive, drop, texture shift, or silence fitting the genre).
5. **Structural Cohesion & Payoff**: Intentional cross-scene continuity (`object` / `axis` / `portal` / `rhyme`), meaningful setup → payoff transformation, and (at Stage 1) genuinely divergent, non-prescriptive Layer 1B visual directions.
