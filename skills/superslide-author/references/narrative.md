# SuperSlide Visual-Essay Narrative Craft & Blind Script Rubric

High visual craft (`8.5+/10`) still fails as a presentation if it strings together ornamental spectacles dressed in hollow slogans. This reference defines **topic- and style-neutral** screenwriting rules so every deck reads like a tight, surprising essay-film *before* a single shader is written.

---

## 0. Context Intake, Delivery Mode & `plan.md` Grounding

A razor-sharp essay about the *wrong* subject—or one that only makes sense when a hidden speaker reads `notes[]` aloud—still fails. Before writing any scene code, lock **one 1-page `decks/<name>/plan.md`** (combining subject truth, delivery mode, bare screen copy, and visual concepts; legacy decks with separate `brief.md` / `script.md` remain supported):

1. **Identity & Links**: exact project/brand name, casing, tagline, URL, repository, preprint/paper, or event date.
2. **Delivery Mode (`standalone` vs. `keynote`), Audience & CTA**:
   - **`standalone`**: viewers open the HTML/video directly without a live presenter. Anchor the real subject/domain right away using a **subtle identity mark** (quiet corner header/stamp) and a **recognizable everyday artifact** — do **NOT** spoil your punchline, slogan, or event billboard in Scene 1 Beat 0 before the audience feels the tension. Keep the full bare screen sequence readable in 30 seconds without opening hidden `notes[]`.
   - **`keynote`**: a live speaker delivers `notes[]`; screen lines may stay more elliptical while `notes[]` hold caveats and pacing subtext.
3. **Real Sources & Fact Boundary (Do-Not-Invent List)**: list sources actually read and facts verified, plus facts omitted or forbidden to invent (benchmarks, user counts, pricing, dates).

> **`plan.md` / `brief.md` is a truth guardrail (never fabricate or drift off-subject), NOT a spec checklist to dump onto screen**: keep on-screen text sparse, scannable, and self-explanatory on its own even when hidden `notes[]` are not displayed. For product / project / research-paper decks, anchor the story in the real tension first (*why the old workflow breaks*) or open with a sharp `standalone` hook tied directly to the subject, then let the project's **verifiable mechanism** enter cleanly—candid about boundaries so it never collapses into ad copy (`VETO-BROCHURE`).

---

## 1. Six Universal Pillars of Visual-Essay Storytelling

1. **`But / Therefore` Causal Spine (Never `And Then` Brochures)**
   - Every scene after Scene 1 must exist to answer a tension, objection, or question left open by the immediately preceding scene.
   - Connect every pair of scenes in one word (`BUT`, `WHY`, `THEREFORE`, `MEANWHILE`, `UNTIL`, `SO`, `CALLBACK`). If the only honest link is `AND ALSO`, merge, re-order, or cut one scene.
   - **Physical Visual Handoff (`handoff`)**: causal words alone are not enough if five scenes jump across five unrelated 3D metaphors. For every scene cut (`Scene N → N+1`), specify a concrete **`handoff`** stating which physical object, crease, axis, beam, or frame element from the outgoing scene physically becomes the starting premise of the incoming scene (`<outgoing anchor> → <transition> → <incoming subject>`).
   - Include at least **one genuine turning point / complication** (a hidden cost, counter-example, failure mode, misconception, or unresolved human choice) — pair it with a clear **tonal / polarity inversion** (avoid running 3+ consecutive scenes at identical luminance polarity) so the climax bites instead of flattening into praise.

2. **Escalating Multi-Beat Proof Ladders (`3–4` Beats Where the Argument Lives)**
   - Break out of the monotonous `2-Beat` rut (`B0: object animates in` → `B1: camera pulls out + headline appears`).
   - On core argument scenes, build **3 to 4 causal beats** where each click *breaks the frame* established by the previous one:
     - **Baseline** (familiar human scale or conventional assumption)
     - **Contrast / Shift** (first unsettling comparison or real measurement)
     - **Scale-Break / Flip** (the assumption snaps — geometry overflows, collapses, splits, or reverses)
     - **Stillness / Knife Line** (minimal caption lands; hold quietly so the audience completes the thought)
   - **Visual-First Delay & Sparse Breathing Beats**: `deck.js` natively supports per-beat `delay` and `hold` (`{ delay, dur, hold, page }`). After major scene transitions, give key opening beats a **`delay` of `0.8s–2.0s`** so space, lighting, and physics register *before* headlines enter, and let knife-line endings breathe (`hold: 5s–8s`). Across multi-scene decks (`≥ 4` scenes), include at least **one pure-visual (0-word) or razor-sparse (2–5 word) breathing beat** instead of firing a 2-line caption at `delay: 0` on every click.
   - Alternate scene length and beat `dur` boldly (sharp `0.6s–1.8s` punches contrasted with sustained `6s–14s` reveals). `verify` automatically renders all settled beats in `scene-*-evo.png` (2×2 for 1–4 beats, 3×2 for 5+ beats).

3. **Proof-by-Seeing (Never Decorative Theme Metaphors)**
   - A scene's primary visual mechanic must *perform the actual deduction, comparison, or failure mode* — not merely borrow aesthetic tropes from the subject's field (e.g., glowing circuits for tech, floating galaxies for ambition, pretty fluid waves for abstract "collaboration").
   - Test: ask *"If a viewer watched this animation muted with only labels and units, would they grasp WHY the claim is true?"* If not, replace the metaphor with a concrete physical diagram, proportional distortion, counter-example, time-scale model, or interactive comparison.

4. **Plainspoken Voice, Grounded Honesty & Non-Redundant `notes[]`**
   - **On-screen copy**: short, concrete, spoken language with zero lyrical bloat, stacked adjectives, or vague abstract noun strings. Give sentences a real subject (*a paper, a patient, a bridge, you, we*). Keep copy sharp (`≤ 25` CJK chars / `≤ 15` words per beat) and make sure the bare screen sequence tells a coherent causal story **even without opening `notes[]`** — reserve dense specs, model names, caveats, and nuance for spoken `notes[]` or subtle footer tags.
   - **Empirical honesty builds tension**: attach real sources/years to key figures, never fabricate statistics, and explicitly separate measured observations from estimates, models, or value judgments.
   - **Non-redundant `notes[]`**: never waste speaker notes describing visible animations (*"As the brass shutter opens and light pours in…"*). Use `notes[]` for what pixels cannot say — context, source precision, counter-arguments, irony, and explicit **parenthetical pacing/performance directions** such as `(Pause. Wait until the bar stops.)` or `（停两秒，先不解释。）`.

5. **Long-Range Setup → Payoff & Unifying Threads**
   - Plant at least **one concrete element** early (an opening question, object, framing grammar, assumption, scale axis, or folio/page sequence) and **bring it back transformed** in the final act so the ending rewrites the meaning of the opening.
   - Even the corner HUD folio (`beat.page` / `page(s)`) can carry a quiet secondary arc (elapsed years, rising odds, remaining count, document stamps, return to baseline) whenever organic to the topic.

6. **Silence / Dissonance Audio Arc & Meaningful Interaction**
   - Avoid playing one pleasant looping BGM bed unchanged from first frame to last. Map intentional silent scenes explicitly in `score.js` via `map: { sceneId: null }` (or `"silence"` — overrides `defaultCue` cleanly in both live playback and offline WAV export), and layer continuous diegetic/tension beds with `audio.param("wind" | "water" | "hum" | "tension" | "speed", v)`.
   - Place **1–2 purposeful moments of interaction** (by returning `pointer(kind, px, py, s)` from `create(ctx)`) only when the viewer's physical gesture embodies the thesis (scrubbing a threshold, holding back a split between two choices, probing an opaque artifact) — skip decorative hover ripples.

---

## 2. Optional Scene `narrative` Metadata Contract

Declare an optional plain-object `narrative` field on each scene so `node cli/superslide.js script <deckDir>` and `verify` (`.superslide-verify/script-sheet.md`) stay synchronized with live code:

```js
export const s02Scene = {
  id: "example",
  title: "Short scene title",
  medium: "graphic",
  enterWith: "cut-through",
  narrative: {
    role: "complication",       // setup | tension | mechanism | evidence | pivot | choice | callback
    polarity: "dark",           // light | mid | dark (helps track tonal/luminance inversion across scenes)
    connector: "BUT",           // causal link from the previous scene (omit on Scene 1)
    handoff: "Last surviving sheet slides into oblique morning light → oak worktable",
    question: "Why doesn't the obvious check catch it?",
    claim: "One concrete falsifiable claim this scene proves.",
    evidence: "Primary number, case, or geometric proof.",
    source: "Author / institution, year (distinguish measured vs. estimate)",
    callback: "Plants / pays off a recurring motif (optional)",
  },
  beats: [ /* 2–4+ intentional beats */ ],
  notes: [ /* non-redundant voiceover + (stage directions) matching beats.length */ ],
  create(ctx) { /* ... */ },
};
```

---

## 3. Stage 1 One-Page Deliverable (`decks/<name>/plan.md`)

Write **`decks/<name>/plan.md`** *before* creating any scene `.js` file, and get user sign-off on it first:

1. **Subject, Delivery Mode & Fact Boundary**: Entity/links · `standalone` or `keynote` · Audience & CTA · Core Thesis (with tension) · Planned Runtime · Verified Facts & Explicit Do-Not-Invent List.
2. **Unifying Threads**: Recurring callback (`Setup` → `Payoff`), optional folio/page arc, and audio/silence arc (`null` where quiet holds land).
3. **30-Second Bare Screen-Copy Read-Through (Standalone Test — Zero Visuals, Zero `notes[]`)**: Numbered list of `OPEN` / `↳ CONNECTOR` exact on-screen lines for the whole deck, readable straight down with zero images and zero hidden `notes[]`.
4. **Scene-by-Scene Visual Concept Table & Spoken `notes[]`**: Compact table per scene listing `Beat`, `Folio`, `Medium / Polarity`, `Timing (delay + dur / hold)`, `Exact On-Screen Copy`, **One Physical/Optical Proof Mechanic (zero 3D text plaques)**, `Transition In & Physical Handoff`, `Spoken notes[] + (Silence/Performance Cues)`, and `Source / Fact Boundary`.

---

## 4. Blind Narrative Critic Rubric (Stage 1 & Stage 4 Gate)

Run a **zero-context, read-only `research` subagent** (zero `.js` files read, no prior authoring rationale pasted in) at:
- **Stage 1 Gate**: grade `decks/<name>/plan.md` (against verified `brief.md` if separate) *before* scaling into Stage 3 scenes. Require it to answer **4 bare-screen reader gut-check questions** before scoring:
  1. *After the first 10 seconds, why do I want to keep clicking? (Real everyday tension shattered, or an upfront ad poster?)*
  2. *If two middle scenes were shuffled without numbers, does the causal & physical handoff chain break immediately?*
  3. *Which single beat makes me stop and rethink (an earned pivot or honest sting), rather than smooth single-note advocacy?*
  4. *Does the closing moment bring back and transform the opening artifact, line, or folio?*
- **Stage 4 Gate**: grade the exported `.superslide-verify/script-sheet.md` alongside `decks/<name>/plan.md` (or legacy `brief.md`) and the rendered screenshots/evos to verify factual integrity, visual-proof alignment, and bare-screen clarity survived production.

### Five Hard Auto-FAIL Narrative Vetoes (ANY single hit = `Verdict: FAIL`)
1. **`VETO-UNGROUNDED` · Wrong Subject / Unverified Claims**: Deck substitutes a generic textbook essay for the user's specific product/project/`plan.md`, drops essential entity identity or purpose/CTA, or fabricates capabilities, benchmarks, star/user counts, pricing, dates, or citations unsupported by verified sources.
2. **`VETO-SHUFFLABLE` · Shuffle-Proof Brochure List**: Removing scene numbers and shuffling two or more middle scenes leaves the deck just as coherent because chapters are parallel talking points (`And also…`) rather than a directional causal chain (`But / Why / Therefore…`).
3. **`VETO-BROCHURE` · Hollow Slogan / Spec Dump / Unanchored Praise**: Screen copy leans on abstract adjective-heavy slogans, dumps raw README spec lists onto screen, or for **`standalone` decks**, hides essential causal links/topic framing exclusively inside hidden `notes[]` so the bare screen read-through fails to make sense on its own.
4. **`VETO-DECOR-METAPHOR` · Ornamental Pseudo-Metaphor**: Two or more core scenes rely on pretty topic-flavored visuals that merely *accompany* a claim instead of physically proving, contrasting, quantifying, or reframing it.
5. **`VETO-REDUNDANT-VO` · Play-by-Play Narration**: Spoken `notes[]` routinely summarize what the animation is already visibly doing (or conversely become the only place where basic slide continuity exists in a `standalone` deck), rather than adding insights, caveats, or deliberate silent holds.

### Five Narrative Axes (`0` vetoes, EVERY axis `≥ 8.0 / 10`, Mean `≥ 8.2 / 10`)
1. **Causal Spine & Stakes**: Inevitable `But / Therefore` progression, compelling opening hook, and at least one sharp, earned mid/late-deck turning point.
2. **Escalating Beat Craft**: Purposeful mix of beat counts (`2–4+`) and durations; key argument scenes climb through clear baseline → contrast → break → settle steps rather than repeating `enter → headline`.
3. **Proof-by-Seeing & Grounded Honesty**: Visual devices embody the logic cleanly; empirical claims carry concrete, accurate anchors and candid boundaries between fact, model, and judgment.
4. **Voice, Restraint & Silence Arc**: Crisp, direct, quotable human language; zero filler clichés; `notes[]` partner dynamically with visuals (including intentional silent stretches and tension release in sound design).
5. **Structural Cohesion & Payoff**: Meaningful callback(s), optional coherent folio/motif thread, and an ending that transforms the audience's reading of the opening instead of trailing off on a generic thank-you/motto.
