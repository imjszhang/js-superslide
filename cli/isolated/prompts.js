import path from "node:path";

const NO_RECURSION_LINE =
  "You are already running inside a staged sandbox spawned by `superslide run` — do NOT invoke `superslide run` recursively.";

export function buildStage1AuthorPrompt({ stagedDir, skillPath, narrativeDocPath, stagedPromptPath, stagedSourceFiles, planPath }) {
  return [
    `You are executing **Stage 1 ONLY** of the SuperSlide authoring workflow inside the isolated workspace \`${stagedDir}\`.`,
    NO_RECURSION_LINE,
    `Read these exact files first via \`read_file\`:`,
    `- ${skillPath}`,
    `- ${narrativeDocPath}`,
    `- ${stagedPromptPath}`,
    ...stagedSourceFiles.map((f) => `- ${f}`),
    ``,
    `Rules for this isolated run:`,
    `1. Stay strictly inside \`${stagedDir}\`. Do NOT modify \`packages/\`, \`cli/\`, \`skills/\`, \`docs/\`, \`input/\`, or \`package.json\`.`,
    `2. Execute **Stage 1 ONLY**: write \`${planPath}\` directly (do NOT create any \`.js\` scene files yet, and do NOT run \`superslide run\`, \`new\`, \`verify\`, or \`build\`).`,
    `3. Do NOT run any inner subagent — the host orchestrator immediately runs a separate physically isolated read-only Blind Narrative Critic on your \`plan.md\` plus the verbatim prompt and raw sources.`,
    `4. If you believe the prompt is ambiguous or lacks verifiable sources, do not fabricate facts — explain what is missing and end your final message with \`STATUS: BLOCKED\`.`,
    `5. In \`plan.md\`, fulfill the 4 Stage 1 deliverable goals in \`narrative.md\` in whatever clean Markdown layout communicates best, including a brief recommendation and candidate Stage 2 Hero Scene. Leave Gate & Decision ready to be recorded.`,
  ].join("\n");
}

export function buildStage1CriticPrompt({ criticFiles }) {
  return [
    `You are the **zero-context, read-only Stage 1 Blind Narrative Critic**.`,
    `Read ALL of these exact files via \`read_file\` (do NOT attempt to run shell commands or write files):`,
    ...criticFiles.map((f) => `- ${f}`),
    ``,
    `Apply Section 2 (**Stage 1 Gate — 5 Binary Pass/Fail Criteria**) of \`narrative.md\` strictly to \`plan.md\` against the verbatim \`prompt.txt\`, \`sources/\`, and \`workspace-inventory.txt\`.`,
    `Remember: Stage 1 uses binary \`PASS\` / \`FAIL\` only — do NOT impose numeric 8.0/8.2 thresholds or penalize free-form Markdown layout, optional enums omitted, or genre-native scene counts.`,
    ``,
    `End your response with a single fenced \`\`\`json code block using this exact schema:`,
    `\`\`\`json`,
    `{`,
    `  "verdict": "PASS",`,
    `  "checks": {`,
    `    "grounded_and_sourced": { "status": "PASS", "note": "..." },`,
    `    "causal_and_non_shufflable": { "status": "PASS", "note": "..." },`,
    `    "mode_appropriate_copy": { "status": "PASS", "note": "..." },`,
    `    "visual_proof_and_divergence": { "status": "PASS", "note": "..." },`,
    `    "unlocked_scope_discipline": { "status": "PASS", "note": "..." }`,
    `  },`,
    `  "fixes_required": [],`,
    `  "summary": "1-2 sentence synthesis"`,
    `}`,
    `\`\`\``,
  ].join("\n");
}

export function buildStage1RevisePrompt({ planPath, round, narrativeDocPath, stagedPromptPath, stagedSourceFiles, parsed, rawText, deckDir }) {
  return [
    `Your Stage 1 plan \`${planPath}\` received **FAIL** on round ${round} of the isolated read-only Blind Narrative Critic gate.`,
    NO_RECURSION_LINE,
    `Read \`${planPath}\`, \`${narrativeDocPath}\`, \`${stagedPromptPath}\`, and raw sources:`,
    ...stagedSourceFiles.map((f) => `- ${f}`),
    ``,
    `Critic feedback:`,
    "```json",
    JSON.stringify(parsed ?? { raw: String(rawText || "").slice(-3000) }, null, 2),
    "```",
    ``,
    `Revise ONLY \`${planPath}\` to resolve every failed item (remove any premature \`.js\` file under \`${deckDir}\` if one was created). Do NOT touch engine/cli/skills/input files, and do NOT write scene code yet.`,
  ].join("\n");
}

export function buildStage2HeroPrompt({ stagedDir, skillPath, craftDocPath, planPath, deckDir, slug }) {
  return [
    `You are executing **Stage 2 (Hero Scene Slice ONLY)** of the SuperSlide authoring workflow inside the isolated workspace \`${stagedDir}\`.`,
    NO_RECURSION_LINE,
    `Read these exact files first via \`read_file\`:`,
    `- ${skillPath}`,
    `- ${craftDocPath}`,
    `- ${planPath}`,
    ``,
    `Task:`,
    `1. Using the approved/recommended **Layer 1B** direction from \`plan.md\` as a starting compass (and strictly preserving **Layer 1A**'s verified facts, scope boundaries, causal logic, and copy discipline), build **ONLY the 1 Stage 2 Hero Scene** first under \`${deckDir}/scenes/\`.`,
    `2. Create minimal \`${deckDir}/deck.config.js\` (\`title\`, \`entry: "index.js"\`, \`inlineFonts: true\`) and \`${deckDir}/index.js\` mounting **only that single Hero Scene** with \`transitions: {}\` (an object map, NOT an array).`,
    `3. In \`plan.md\`, update the **Gate & Decision** line if needed to clearly name the selected Layer 1B direction and Hero Scene (do NOT weaken or alter Layer 1A verified facts or Do-Not-Invent boundaries).`,
    `4. Follow the Cinema v3.3 quality bar and API contracts in \`SKILL.md\` and \`craft.md\` (synchronous \`create(ctx)\`, inline \`beats: [...]\` on exported scene descriptors, literal strings directly in \`ctx.text("...")\`, \`narrative\` metadata + non-redundant \`notes[]\`, strong 0s -> final temporal evolution, and zero paste-on signage plaques).`,
    `5. **Do NOT launch Chrome or run \`superslide run\` / \`verify\` / \`build\`, \`node\`, or \`git\`** — this isolated workspace is not a git repository, the sandbox may block \`node\`, and the host orchestrator automatically runs \`node cli/superslide.js verify decks/${slug} --gpu --strict\` on native GPU immediately after your turn.`,
    `6. Do NOT modify \`packages/\`, \`cli/\`, \`skills/\`, \`docs/\`, \`input/\`, or \`package.json\`.`,
  ].join("\n");
}

export function buildStage2FixPrompt({ slug, feedback, deckDir }) {
  return [
    `Host GPU verification for your **Stage 2 Hero Scene** (\`decks/${slug}\`) flagged issues or warnings.`,
    NO_RECURSION_LINE,
    ``,
    feedback,
    ``,
    `Inspect the rendered PNG(s), \`scene-*-evo.png\`, and 200% zoomed \`crop200-*.png\` via \`read_file\`, fix all errors, legibility failures/warnings, and craft warnings while raising visual materiality/contrast/motion quality inside \`${deckDir}\`.`,
    `Do NOT build the other scenes yet (stay on the single Hero Scene), do NOT run headless Chrome / \`superslide run\` / \`verify\` / \`build\` / \`node\` / \`git\`, and do NOT modify files outside \`${deckDir}\`.`,
  ].join("\n");
}

export function buildStage3Part1Prompt({ stagedDir, skillPath, craftDocPath, narrativeDocPath, planPath, existingFiles, heroPngs, deckDir }) {
  return [
    `You are executing **Stage 3 · Pass 1 of 2 (Next 2 Scenes)** inside the isolated workspace \`${stagedDir}\`.`,
    NO_RECURSION_LINE,
    `Read these files via \`read_file\` first so the new scenes match or surpass your verified Hero Scene:`,
    `- ${skillPath}`,
    `- ${craftDocPath}`,
    `- ${narrativeDocPath}`,
    `- ${planPath}`,
    ...existingFiles.map((f) => `- ${f}`),
    ...heroPngs.map((f) => `- ${f}`),
    ``,
    `Task (incremental 2-scene pass — do NOT rush all remaining scenes yet):`,
    `1. Author the **first 2 unbuilt scenes** from \`${planPath}\` under \`${deckDir}/scenes/\` (leave the remaining scenes, full \`transitions.js\`, and \`score.js\` for Pass 2).`,
    `2. Strictly honor **Layer 1A** (verified facts, Do-Not-Invent boundary, \`Modeled / illustrative\` disclosures, causal spine, standalone bare-screen clarity) and exercise **Lookdev Discovery Right** per \`SKILL.md\` / \`narrative.md\` / \`craft.md\`, alternating visual \`medium\` and polarity/density.`,
    `3. Inline \`beats: [...]\` directly on exported scene descriptors, populate \`narrative\` metadata and non-redundant \`notes[]\` matching \`beats.length\`, pass literal strings directly to \`ctx.text("...")\`, and keep raw 3D \`CanvasTexture\` / \`createSurfaceTexture\` calls disciplined (budget \`≤ 8\` across the finished deck).`,
    `4. Temporarily mount the Hero Scene plus these 2 new scenes in narrative order inside \`${deckDir}/index.js\` (using \`transitions: {}\` for now) so the host can verify them on GPU right after this turn.`,
    `5. **Do NOT launch Chrome or run \`superslide run\` / \`verify\` / \`build\`, \`node\`, or \`git\`** — the host runs GPU verify right after your turn. Do NOT modify files outside \`${deckDir}\`.`,
  ].join("\n");
}

export function buildStage3Part2Prompt({ stagedDir, skillPath, craftDocPath, narrativeDocPath, planPath, existingFiles, p1Pngs, p1Summary, deckDir }) {
  return [
    `You are executing **Stage 3 · Pass 2 of 2 (Remaining Scenes, Physical Transitions & Audio Score)** inside the isolated workspace \`${stagedDir}\`.`,
    NO_RECURSION_LINE,
    `Read these files via \`read_file\` first (including rendered screenshots from Pass 1 for cohesion and any issues to clean up):`,
    `- ${skillPath}`,
    `- ${craftDocPath}`,
    `- ${narrativeDocPath}`,
    `- ${planPath}`,
    ...existingFiles.map((f) => `- ${f}`),
    ...p1Pngs.map((f) => `- ${f}`),
    ``,
    `Pass 1 verify snapshot: ${p1Summary.summary}`,
    ...(p1Summary.errors.length ? ["Pass 1 errors to fix:", ...p1Summary.errors.map((e) => `- ${e}`)] : []),
    ...(p1Summary.legibilityIssues.length ? ["Pass 1 legibility issues to fix:", ...p1Summary.legibilityIssues.map((e) => `- ${e}`)] : []),
    ...(p1Summary.craftWarnings.length ? ["Pass 1 craft warnings to fix:", ...p1Summary.craftWarnings.map((e) => `- ${e}`)] : []),
    ``,
    `Task:`,
    `1. Build **all remaining unbuilt scenes** planned in \`${planPath}\` under \`${deckDir}/scenes/\`, fixing any Pass 1 issues noted above while ensuring \`≥ 3\` distinct visual \`medium\` values across \`4+\` scenes, varied polarity/density, and varied beat depth (\`beatCV ≥ 0.25\`) per \`SKILL.md\`, \`craft.md\`, and \`narrative.md\`.`,
    `2. Preserve **Layer 1A** strictly and append a brief Lookdev Discovery Right note to \`plan.md\` summarizing any meaningful visual upgrades over Layer 1B.`,
    `3. Author \`${deckDir}/transitions.js\` (physical transitions matching each cut, targeting \`seamInDiff ≤ 0.14\`, \`seamOutDiff ≤ 0.14\`, low mid-frame ghosting, and zero fake 2D depth wipes), \`${deckDir}/score.js\` (dynamic Web Audio / intentional silence), and update \`${deckDir}/index.js\` to mount all scenes in final narrative order.`,
    `4. Inline \`beats: [...]\` directly on exported scene descriptors, populate \`narrative\` metadata and non-redundant \`notes[]\` matching \`beats.length\`, pass literal strings directly to \`ctx.text("...")\`, and keep total 3D \`CanvasTexture\` / \`createSurfaceTexture\` calls disciplined (\`≤ 8\` across the deck).`,
    `5. **Do NOT launch Chrome or run \`superslide run\` / \`verify\` / \`build\`, \`node\`, or \`git\`** — the host orchestrator runs strict GPU verification right after your turn. Do NOT modify files outside \`${deckDir}\`.`,
  ].join("\n");
}

export function buildStage3FixPrompt({ slug, fix, maxS3Fix, feedback, deckDir }) {
  return [
    `Host strict GPU verification for the full deck (\`decks/${slug}\`) flagged errors or warnings (fix round ${fix}/${maxS3Fix}).`,
    NO_RECURSION_LINE,
    ``,
    feedback,
    ``,
    `Read the relevant PNG frames, seam strips, \`verify-report.json\`, and \`script-sheet.md\`, then resolve all errors, legibility failures/warnings, craft warnings, continuity issues, rhythm warnings, and narrative warnings inside \`${deckDir}\`.`,
    `Do NOT weaken Layer 1A truth/scope boundaries, do NOT launch Chrome / run \`superslide run\` / \`verify\` / \`build\` / \`node\` / \`git\`, and do NOT modify files outside \`${deckDir}\`.`,
  ].join("\n");
}

export function buildStage4ClusterFixPrompt({
  stagedDir,
  deckDir,
  cluster,
  clusterAllowed,
  clusterImages,
  maxFixSessionTurns,
  maxFixSessionInput,
}) {
  return [
    `You are running a **tight, targeted single-cluster Stage 4 fix** inside \`${stagedDir}\` for cluster **\`${cluster.id}\`**.`,
    NO_RECURSION_LINE,
    ``,
    `Strict scope & budget contract (enforced mechanically by the host immediately after your turn):`,
    `1. You may edit **ONLY** these file(s):`,
    ...clusterAllowed.map((f) => `   - ${path.join(deckDir, f)}`),
    `   Any modification to any other file will abort the run.`,
    ...(cluster.kind === "transition"
      ? [`   *(Transition seam fix: edit only the file(s) causing the boundary defect; leave resting scene compositions unchanged.)*`]
      : []),
    `2. Inspect **ONLY** these rendered image(s) (read them together in a single parallel batch via \`read_file\` — do NOT open other PNGs or other scene \`.js\` files):`,
    ...(clusterImages.length ? clusterImages.map((p) => `   - ${p}`) : ["   - (none required)"]),
    `3. **Truth lock:** Do NOT alter Layer 1A facts, numbers, dates, names, on-screen copy meaning, or \`Modeled / illustrative\` labels.`,
    `4. **Do NOT run \`node\`, \`git\`, or \`superslide run\`** (this isolated workspace is not a git repository and the sandbox blocks \`node\`). The host runs \`node --check\` and \`superslide verify --gpu --strict\` right after your turn. If you want a delimiter check, run at most one \`/usr/bin/python3\` snippet.`,
    `5. **Stay lean (target ≤ 10–12 model turns; hard budget ≤ ${maxFixSessionTurns} turns and ≤ ${(maxFixSessionInput / 1e6).toFixed(1)}M uncached input):** locate the exact lines via targeted \`grep\` / line-range \`read_file\` (avoid repeatedly reading full files or \`packages/\`), apply minimal surgical \`edit_file\` updates, and finish promptly.`,
    ``,
    `Observable defects & goals for cluster **\`${cluster.id}\`** (how you implement each fix is up to you):`,
    ...cluster.items.map((it, idx) => `${idx + 1}. ${it}`),
  ].join("\n");
}

export function buildStage4CriticPrompt({ criticDocs, criticPngs, validScopeKeys, minVisualMean, minNarrativeMean }) {
  return [
    `You are a **zero-context, read-only Paired Blind Visual + Narrative Critic** for Stage 4.`,
    `Zero \`.js\` source files and zero earlier critic reports exist in your workspace. Do NOT attempt shell commands or file writes.`,
    ``,
    `Read these text files via \`read_file\`:`,
    ...criticDocs.map((f) => `- ${f}`),
    ``,
    `Inspect ALL of these rendered PNG images (key frames, \`scene-*-evo.png\` motion quads, \`trans-*.png\`, \`seam-*-strip.png\`, and 200% zoomed \`crop200-*.png\` crops) via \`read_file\`:`,
    ...criticPngs.map((f) => `- ${f}`),
    ``,
    `Grading instructions:`,
    `1. **Visual Craft (\`craft.md\` Section 4)**: Apply the rubric, 5 craft vetoes, and 7 axes candidly (no external reference thumbnails are bundled here). Write a brief "Gap vs. 9.5 Anchor" note per scene before assigning scores.`,
    `2. **Narrative Craft (\`narrative.md\` Section 5)**: Grade \`script-sheet.md\` against \`plan.md\` (Layer 1A locked truth/causal contract), \`prompt.txt\`, and \`sources/\` (honoring Lookdev Discovery Right from Layer 1B). Check all 5 narrative vetoes and 5 axes.`,
    `3. Threshold: **BOTH** sides must have \`0\` vetoes, **every axis \`≥ 8.0\`**, visual mean \`≥ ${minVisualMean.toFixed(1)}\`, and narrative mean \`≥ ${minNarrativeMean.toFixed(1)}\` for \`verdict: "PASS"\`.`,
    `4. **Structured \`fix_groups\`**: For every defect or polish note, pick \`scope\` strictly from this deck's valid scope keys (no prose variants): ${validScopeKeys.map((k) => `\`${k}\``).join(", ")}. Set \`blocking: true\` for any defect driving a veto or sub-threshold axis/mean, and \`blocking: false\` for optional polish. Put the exact PNG basename(s) you relied on in \`evidence_pngs\`.`,
    ``,
    `End with a single fenced \`\`\`json code block:`,
    `\`\`\`json`,
    `{`,
    `  "verdict": "PASS",`,
    `  "visual": {`,
    `    "vetoes": [],`,
    `    "axes": {`,
    `      "material_optics": 8.4,`,
    `      "geometry_silhouette": 8.3,`,
    `      "scale_depth_lighting": 8.5,`,
    `      "art_direction_restraint": 8.4,`,
    `      "typography_info": 8.3,`,
    `      "motion_evolution": 8.4,`,
    `      "transition_continuity": 8.2`,
    `    },`,
    `    "mean": 8.36`,
    `  },`,
    `  "narrative": {`,
    `    "vetoes": [],`,
    `    "axes": {`,
    `      "causal_spine_stakes": 8.5,`,
    `      "pacing_beats": 8.3,`,
    `      "proof_honesty": 8.6,`,
    `      "voice_economy_audio": 8.3,`,
    `      "cohesion_payoff": 8.4`,
    `    },`,
    `    "mean": 8.42`,
    `  },`,
    `  "fix_groups": [`,
    `    {`,
    `      "scope": "${validScopeKeys[0] || "deck"}",`,
    `      "blocking": false,`,
    `      "defect": "observable defect description (describe what is wrong in the render/script, not code edits)",`,
    `      "evidence_pngs": ["exact-basename.png"]`,
    `    }`,
    `  ],`,
    `  "summary": "concise overall judgment"`,
    `}`,
    `\`\`\``,
  ].join("\n");
}
