# SuperSlide Narrative Contract & Blind Critic Rubric

High visual craft (`8.5+/10`) still fails as a presentation if it strings together ornamental spectacles dressed in hollow slogans — and rigid templates fail just as badly by forcing different genres into the same outline format. This document defines the **minimal Stage 1 contract** (deliverable goals + binary verification gate, leaving structure and prose style to the author), separates **locked narrative truth (Layer 1A)** from **fluid visual exploration (Layer 1B)**, and defines the **Stage 4 Blind Narrative Critic rubric**.

---

## 1. Stage 1 Contract: Deliverable Goals (`decks/<name>/plan.md`)

Write **`decks/<name>/plan.md`** before writing production scene code. You may create `plan.md` directly without running `superslide new` (legacy decks with separate `brief.md` / `script.md` remain supported). **Use whatever Markdown layout communicates most clearly** (tables, lists, or tight prose — no need to duplicate the same draft lines across multiple sections).

*(Terminology note: **Layer 1A / 1B** here refer solely to the two sections of `plan.md`, distinct from `docs/ARCHITECTURE.md`'s Layer 1 core runtime vs. Layer 2 recipes.)*

> **Ambiguous or Unsourced Input — Stop First:** If the prompt is ambiguous (e.g., a bare project name or proper noun) or lacks verifiable sources for a real subject, **pause and ask the user for clarification or materials**. Never fabricate claims and never silently downgrade a real subject into a `synthetic` scenario. In autonomous/headless runs with no live user, proceed only if the brief supplies usable source facts or explicitly asks for a `synthetic` / illustrative scenario; otherwise stop and report what is missing.

`decks/<name>/plan.md` needs to fulfill **four goals**:

1. **Layer 1A · Truth Boundary & Delivery Mode** *(locked after Stage 1 sign-off)*
   - Exact subject identity/links, audience, and desired shift/CTA.
   - Delivery mode:
     - **`standalone`**: viewers open the HTML/video with no live presenter; the bare draft screen copy must stand on its own without hidden `notes[]`.
     - **`keynote`**: a live speaker voices nuance, caveats, and transitions in `notes[]`; screen copy can stay tighter and more telegraphic.
   - Verified facts with sources (if using a fictional, teaching, or synthetic benchmark scenario, label it explicitly as `synthetic`), plus an explicit **Do-Not-Invent** boundary.
2. **Layer 1A · Readable Causal Spine & Copy Intent** *(locked after Stage 1 sign-off)*
   - Ordered per-scene core claim/turn and draft screen-copy intent that can be read straight through from open to close without seeing code or graphics, plus `notes[]` direction where context, caveats, tradeoffs, or spoken links belong.
   - Match scene/beat volume organically to the target runtime and energy. Include extra thread notes (e.g., corner folio progression or acoustic energy arc) only when they materially carry the story.
3. **Layer 1B · Visual Direction Hypotheses** *(starting compass, not a binding blueprint)*
   - Visual concept(s) serving the **same Layer 1A contract**, showing each direction's visual world/territory and how key scenes visually *prove* (not merely decorate) their claims — plus a brief recommendation and candidate Stage 2 Hero Scene.
   - **How many directions:**
     - User has **not** specified a visual style → propose **2–3 genuinely distinct directions** (meaningful differences in visual world or proof mechanism, not recolors).
     - User **already specified** a clear visual style or world → develop **1 primary direction** (add at most 1 alternative only when a real creative tradeoff warrants choosing).
   - Keep Layer 1B lightweight and exploratory; leave engine APIs, shaders, concrete geometry dimensions, cut-by-cut transition scripting, and micro-timings for Stage 2–3.
4. **Gate & Decision Record** *(2–3 lines inside `plan.md`)*
   - Stage 1 Gate outcome (`PASS` / revised items) and the final sign-off decision (Layer 1A locked, chosen or hybridized Layer 1B direction, candidate Stage 2 Hero Scene).

> **Stage 2–3 Lookdev Discovery Right:** Only **Layer 1A** locks at Stage 1 sign-off. Once real GPU frames render in Stage 2 (Hero Slice) and Stage 3 (Remaining Scenes), freely upgrade, simplify, or replace any scene's concrete visual object, layout, continuity carrier, transition mechanism, or beat timing whenever a stronger discovery emerges — as long as Layer 1A's facts, causal logic, proof intent, and delivery legibility remain intact (append a brief revision note back to `plan.md`).

---

## 2. Stage 1 Gate (5 Binary Pass/Fail Criteria)

Before presenting `plan.md` for user sign-off (and before authoring production scene code), run a **zero-context, read-only `research` subagent** — zero `.js` files read, no prior authoring rationale pasted in, zero `decks/` or `inbox/` inspection — and pass it:
- The **verbatim user request**
- Key **raw source materials / excerpts** (or source file paths; legacy `brief.md` if separate)
- **`decks/<name>/plan.md`**

*(If no independent read-only subagent tool exists, run the exact same 5 checks explicitly as a brief self-audit note in `plan.md`.)*

Stage 1 uses **binary `PASS` / `FAIL`** criteria — no numeric `8.0 / 8.2` score threshold at the outline stage (anchored scoring runs in Stage 4). **All 5 must `PASS`:**

| # | Criterion | `PASS` Condition |
|---|---|---|
| 1 | **Grounded & Sourced** | Matches the verbatim user request and provided sources with no dropped core entity/CTA and no fabricated or scope-distorted numbers, benchmarks, dates, or citations. Ambiguous or unsourced real subjects were flagged to ask the user rather than guessed or silently labeled `synthetic`. |
| 2 | **Causal & Non-Shufflable** | Swapping two middle scenes breaks logical progression (`But / Why / Therefore`, not a flat `And also` list). Contains at least one genuine tension, complication, counterexample, or tradeoff. The ending answers, pays off, or transforms the opening. |
| 3 | **Mode-Appropriate Copy** | For **`standalone`**, draft screen copy read alone (without `notes[]` or visuals) clearly delivers subject, turns, and payoff/CTA. For **`keynote`**, screen copy stays concise and — paired with `notes[]` direction — delivers complete logic and caveats without planning `notes[]` as play-by-play narration of visible motion. |
| 4 | **Visual Proof & Real Divergence** | Proposed visual direction(s) (especially any recommended option) *demonstrate, contrast, scale, or test* core claims rather than decorating them with theme clichés. When multiple directions are proposed, they represent genuinely distinct visual worlds or proof mechanisms rather than recolored variants. |
| 5 | **Unlocked Scope Discipline** | Layer 1A stays decoupled from a specific visual design or engine implementation. No production scene code has been authored yet, and `plan.md` does not wastefully script cut-by-cut transitions, engine APIs, shaders, or sub-second micro-timings for unchosen directions. |

- **On `FAIL`:** Revise `plan.md` and re-verify the failed criterion/criteria until all 5 return `PASS`.
- **Sign-Off:** Present the vetted `plan.md` to the user to confirm **Layer 1A** and select (or hybridize) a direction from **Layer 1B**, then log the decision briefly in `plan.md` and start Stage 2. *(In autonomous/headless runs with no live user, choose the strongest vetted direction, record a brief rationale in `plan.md`, and proceed to Stage 2.)*

---

## 3. Optional Vocabulary & Storytelling Heuristics

*Everything in this section is **optional craft inspiration** — not required headings, enums, or quotas for Stage 1.*

- **Tension patterns**: `expectation-vs-reality`, `scale-or-mechanism-reveal`, `mystery-to-root-cause`, `constraint-tradeoff-choice`, `thesis-counterexample-synthesis`.
- **Cross-scene continuity links (`continuity`)**: `object` (a tangible artifact transforms), `axis` (shared clock/scale/coordinate persists), `portal` (camera passes through a true spatial aperture/viewport — not an ordinary cut/wipe), `rhyme` (matching vector, silhouette mirror, or polarity inversion).
- **Deductive proof grammars (`proof`)**: `scale-shift`, `mechanism-test`, `juxtaposition-cut`, `interactive-probe`, `primary-artifact` (mute test: without slogans, does the visual transformation show *why* the claim holds?).
- **Beat pacing roles**: `punch`, `unfold`, `turn`, `breath`, `hold`. Rough scale intuition (adjust freely for genre): `~60–90 s` often fits ~3–4 scenes, `~2–3 min` ~4–6 scenes, `~3–5 min` ~6–8 scenes.
- **High-leverage storytelling habits**:
  - Vary scene depth (contrast brisk 1–2 beat punches with multi-step 3–4+ beat proof ladders instead of repeating `enter → headline`).
  - Shape luminance polarity dramatically rather than mechanically (intentional 2-scene holds like `dark → dark → light` often beat ping-pong alternation; Stage 4 flags 3+ consecutive scenes stuck in the same polarity/density bucket).
  - Keep screen copy sharp and concrete (`≤ 25` CJK chars / `≤ 15` words per beat as a default discipline); preserve exact significant figures and measurement scope; put non-redundant context, caveats, and pacing cues (e.g., `(Beat.)`) into `notes[]`.
  - Contrast audio energy across the deck (`map: { sceneId: null }` or `"silence"` in `score.js` for intentional stillness, plus continuous `audio.param(...)` beds where fitting — silence is an option, not a tax on high-energy keynotes).
  - Use `pointer(kind, px, py, s)` interaction when the viewer's gesture embodies the thesis; skip decorative hover flourishes.

---

## 4. Optional Scene `narrative` Metadata Contract (Stage 2–4)

Declare an optional plain-object `narrative` field on each scene so `node cli/superslide.js script <deckDir>` and `verify` (`.superslide-verify/script-sheet.md`) expose the live argument chain:

```js
export const s02Scene = {
  id: "example",
  title: "Short scene title",
  medium: "architectural",
  enterWith: "axis-cut",
  narrative: {
    role: "complication",       // setup | tension | complication | mechanism | evidence | pivot | tradeoff | choice | callback
    polarity: "dark",           // light | mid | dark
    connector: "BUT",           // directional link from the previous scene (omit on Scene 1)
    continuity: "axis",         // object | axis | portal | rhyme (reserve portal for true apertures/viewports)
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

## 5. Stage 4 Blind Narrative Critic Rubric (Finished Deck Gate)

In Stage 4, pass the zero-context, read-only `research` subagent (zero `.js` files inspected) `.superslide-verify/script-sheet.md`, `decks/<name>/plan.md` (legacy `brief.md` if separate), and the rendered screenshots/`scene-*-evo.png` quads. Check compliance with **Layer 1A's locked truth and causal contract** while welcoming legitimate Stage 2–3 Lookdev Discovery Right upgrades from Layer 1B.

**Anti-Overfitting Guardrail:** Do *not* penalize a deck for choosing `axis`, `portal`, or `rhyme` over a single continuous `object`, using brisk pacing or continuous evolving audio in a high-energy `keynote` (instead of slow silence), or organically choosing `3`, `4`, `6`, or `7` scenes instead of `5`.

### Five Hard Auto-FAIL Narrative Vetoes (ANY single hit = `Verdict: FAIL`)
1. **`VETO-UNGROUNDED` · Wrong Subject / Unverified Claims**: Deck substitutes a generic textbook essay for the user's specific product/project/`plan.md`, drops essential entity identity or outcome/CTA, or fabricates capabilities, benchmarks, timestamps, user counts, pricing, dates, or citations unsupported by verified sources.
2. **`VETO-SHUFFLABLE` · Shuffle-Proof Brochure List**: Removing scene numbers and shuffling two or more middle scenes leaves the deck just as coherent because chapters are parallel talking points (`And also…`) rather than a directional causal chain (`But / Why / Therefore…`).
3. **`VETO-BROCHURE` · Hollow Slogan / Spec Dump / Unanchored Praise**: Screen copy leans on abstract adjective-heavy slogans, dumps raw spec lists onto screen, hides real tradeoffs/tensions behind one-note praise, or — for **`standalone` decks** — puts essential framing/causal links exclusively inside hidden `notes[]` so the bare screen read-through cannot stand alone.
4. **`VETO-DECOR-METAPHOR` · Ornamental Pseudo-Metaphor**: Two or more core scenes rely on decorative topic-flavored visuals (or 3D text-signboard boxes) that merely *accompany* a claim instead of demonstrating, contrasting, scaling, or testing it visually.
5. **`VETO-REDUNDANT-VO` · Play-by-Play Narration**: Spoken `notes[]` routinely summarize what the animation is already visibly doing (or become the sole carrier of basic slide continuity in a `standalone` deck), rather than adding context, caveats, tradeoffs, or purposeful pacing directions.

### Five Narrative Axes (`0` vetoes, EVERY axis `≥ 8.0 / 10`, Mean `≥ 8.2 / 10`)
1. **Causal Spine & Stakes**: Inevitable directional progression, compelling genre-appropriate opening hook, and at least one sharp, earned turning point, complication, or tradeoff.
2. **Pacing & Beat Architecture**: Purposeful variation in scene depth and beat energy matched to the genre — avoiding repetitive `enter → headline` monotony.
3. **Proof-by-Seeing & Grounded Honesty**: Visual staging genuinely tests or demonstrates each claim (zero plaque crutch); facts/metrics carry accurate scope and candid boundaries.
4. **Voice, Economy & Acoustic Contrast**: Crisp, direct, concrete human language; clean separation between bare screen copy and `notes[]`; purposeful acoustic energy contrast fitting the genre.
5. **Structural Cohesion & Payoff**: Intentional cross-scene continuity and meaningful setup → payoff transformation.
