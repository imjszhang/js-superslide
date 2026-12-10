#!/usr/bin/env node
/**
 * SuperSlide CLI
 *
 * Commands:
 *   superslide dev <deckDir> [--port 4173]
 *   superslide build <deckDir> [--out dist/deck.html] [--thumbs] [--no-minify] [--gpu]
 *   superslide capture <deckDir> [--out <deckDir>/assets] [--gpu]
 *   superslide verify <deckDir> [--out <dir>] [--width 1280] [--height 720] [--gpu] [--previz] [--strict]
 *   superslide script <deckDir> [--out path]
 *   superslide subset-fonts <deckDir> [--write]
 *   superslide export <deckDir> [--out dist/deck.mp4] [--width 1920] [--height 1080] [--fps 30]
 *   superslide verify-video <video.mp4> [--out report.json] [--max-peak-db -1.3]
 *   superslide theme-from-image <image> [--mode auto|dark|light] [--name myTheme] [--out theme.js|theme.json]
 *   superslide new <deckName>
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSingleFileHtml, loadDeckConfig, REPO_ROOT } from "./bundle.js";
import { buildDeckFontSubsets, extractDeckCharacters, detectSubsetBackend } from "./font-subset.js";
import { startDevServer } from "./dev-server.js";
import { runCapture, runVerify } from "./headless.js";
import { runExport } from "./export.js";
import { runVerifyVideo, formatVideoOracleReport } from "./oracle.js";
import { extractStaticDeckScript, renderScriptSheetMarkdown } from "./script-sheet.js";
import { runThemeFromImage } from "./theme.js";

const [, , cmd, ...rest] = process.argv;

const BOOLEAN_FLAGS = new Set([
  "gpu",
  "thumbs",
  "no-minify",
  "strict",
  "previz",
  "write",
  "verify",
  "no-adaptive",
  "help",
]);

function parseFlags(args) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
        continue;
      }
      const k = a.slice(2);
      const next = args[i + 1];
      if (!BOOLEAN_FLAGS.has(k) && next && !next.startsWith("--")) {
        flags[k] = next;
        i++;
      } else {
        flags[k] = true;
      }
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function printHelp() {
  console.log(`SuperSlide CLI

Usage:
  node cli/superslide.js dev <deckDir> [--port 4173]
  node cli/superslide.js build <deckDir> [--out dist/deck.html] [--thumbs] [--no-minify] [--gpu]
  node cli/superslide.js capture <deckDir> [--out <deckDir>/assets] [--gpu]
  node cli/superslide.js verify <deckDir> [--out <dir>] [--width 1280] [--height 720] [--gpu] [--previz] [--strict]
  node cli/superslide.js script <deckDir> [--out path]
  node cli/superslide.js subset-fonts <deckDir> [--write]
  node cli/superslide.js export <deckDir> [--out dist/deck.mp4] [--width 1920] [--height 1080] [--fps 30] [--crf 17] [--gpu] [--shutter 180] [--samples 6] [--no-adaptive] [--frame-format png|jpeg] [--jpeg-quality 92] [--workers 1] [--verify] [--max-peak-db -1.3]
  node cli/superslide.js verify-video <video.mp4> [--out report.json] [--max-peak-db -1.3]
  node cli/superslide.js theme-from-image <image> [--mode auto|dark|light] [--name myTheme] [--out theme.js|theme.json]
  node cli/superslide.js new <deckName>
`);
}

export function renderPlanTemplate(name) {
  return `# ${name} — Stage 1 Plan (\`decks/${name}/plan.md\`)

> **Stage 1 Scope:** Lock facts, causal logic, and bare screen-copy intent in **Layer 1A** while keeping **Layer 1B** as divergent visual hypotheses *(Layer 1A / 1B are sections of this plan, distinct from the engine's core runtime vs. recipes layers)*. Keep any scaffolded \`scenes/cover.js\` / \`transitions.js\` strictly as runnable smoke placeholders until Stage 1 passes the Blind Narrative Critic gate and sign-off, then replace them starting in Stage 2.

---

## Layer 1A · Hard Narrative & Truth Contract *(Locked after Stage 1 sign-off)*

### 1. Brief, Delivery Mode & Truth Boundary

- **Identity & Links:** <!-- Exact project/brand/topic name, casing, tagline, URL, repo, paper, or event date -->
- **Delivery Mode:** \`standalone\` | \`keynote\` <!-- standalone: bare 30s screen copy must stand alone; keynote: live speaker voices nuance in notes[] -->
- **Audience & Desired Shift / CTA:** <!-- Who watches, what belief/action should change -->
- **Tension Pattern(s):** \`expectation-vs-reality\` | \`scale-or-mechanism-reveal\` | \`mystery-to-root-cause\` | \`constraint-tradeoff-choice\` | \`thesis-counterexample-synthesis\`
- **Target Runtime Band & Scale:** <!-- ~60–90 s → 3–4 scenes / 8–12 beats · ~2–3 min → 4–6 scenes / 13–22 beats · ~3–5 min → 6–8 scenes / 20–30 beats -->

#### Verified Facts & Sources
- <!-- Source-verified facts, exact figures, measurement conditions, and dates -->

#### Explicit Do-Not-Invent List
- <!-- Forbidden claims, unverified comparative benchmarks, fabricated counts/dates/pricing, or synthetic demo boundaries -->

---

### 2. Cohesive Threads *(World-Agnostic)*

- **Setup → Payoff Anchor(s):** <!-- Early question, anomaly, metric/axis, or motif revisited and transformed in the final scene -->
- **Optional Corner Folio Arc:** <!-- State/ratio/time marker progression (or omit if sequential) -->
- **Acoustic Energy Arc:** <!-- High-level contrast only: drive / drop / silence / release — no synth code -->

---

### 3. 30-Second Bare Screen-Copy Read-Through *(Zero Visuals, Zero \`notes[]\`)*

1. **OPEN · \`s01-open\`**
   - <!-- Draft bare screen line(s) establishing tension or anomaly without upfront billboard slogans -->
2. **↳ BUT / WHY / THEREFORE · \`s02-turn\`**
   - <!-- Causal escalation answering or complicating Scene 1 -->
3. **↳ SO · \`s03-close\`**
   - <!-- Resolution, tradeoff synthesis, or earned payoff + CTA -->

---

### 4. Causal & Information Spine Table

> **Hard Prohibition inside Layer 1A:** Do **not** include engine APIs, GLSL/shader names, lighting/mesh coordinates, concrete prop dimensions, or \`0.1s\` micro-timing schedules.

| Scene ID | Connector | Role | Core Claim / Open Question | Proof Grammar | Beat Count & Pacing Roles | Draft Screen Lines *(intent + copy budget ≤ 25 CJK / ≤ 15 words per beat)* | \`notes[]\` Direction & Source / Caveat |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| \`s01-open\` | — *(OPEN)* | \`tension\` | **Claim:** ... **Opens:** ... | \`primary-artifact\` | **2–3 beats:** \`punch → turn\` | <!-- Draft copy budget --> | <!-- Non-redundant VO + source/caveat --> |
| \`s02-turn\` | \`BUT\` | \`mechanism\` | **Claim:** ... **Opens:** ... | \`mechanism-test\` | **3–4 beats:** \`unfold → turn → hold\` | <!-- Draft copy budget --> | <!-- Non-redundant VO + source/caveat --> |
| \`s03-close\` | \`SO\` | \`callback\` | **Claim:** ... | \`juxtaposition-cut\` | **2–3 beats:** \`punch → breath → hold\` | <!-- Draft copy budget --> | <!-- Non-redundant VO + source/caveat --> |

<!-- Valid Roles: setup | tension | complication | mechanism | evidence | pivot | tradeoff | choice | callback -->
<!-- Valid Proof Grammars: scale-shift | mechanism-test | juxtaposition-cut | interactive-probe | primary-artifact -->
<!-- Valid Pacing Roles: punch | unfold | turn | breath | hold -->

---

## Layer 1B · Visual Direction Space *(Soft Hypotheses — 2–3 Distinct Concept Cards)*

> **Lookdev Discovery Right:** Only **Layer 1A** locks at Stage 1 sign-off. The selected Layer 1B direction is a **starting compass, not a binding blueprint** — during Stage 2 (Hero Slice) and Stage 3 (Remaining Scenes), concrete visual objects, staging layouts, continuity carriers, and exact timings may be upgraded or replaced whenever real GPU renders reveal a sharper solution, provided Layer 1A's facts, causal spine, proof logic, and delivery legibility stay intact (sync a brief revision note back to \`plan.md\`).

### Direction A · *Working Title*
- **Territory, \`medium\` Blend & Polarity Arc:** <!-- Distinct material/aesthetic quadrant (vary opacity, organic vs. machined, finish, and flat vs. volumetric — never repeat a material family across cards); medium blend from graphic / tactile / architectural / world; e.g., dark → dark → light -->
- **Primary Continuity Primitive (\`axis\` | \`portal\` | \`rhyme\` | \`object\`):** <!-- One sentence describing the overarching cross-scene seam grammar (reserve portal for true aperture/viewport crossings); defer cut-by-cut transition scripts until Stage 2–3 -->
- **Per-Scene One-Line Proof Twists:**
  - \`s01-open\`: <!-- One core focal device or transformation only (no side-by-side prop clutter; zero APIs, shaders, or sub-second timings) -->
  - \`s02-turn\`: <!-- One core focal device or transformation only -->
  - \`s03-close\`: <!-- One core focal device or transformation only -->
- **Optional Signature Interaction:** <!-- 1 line (or None) -->
- **Main Creative Risk:** <!-- 1 line -->

### Direction B · *Working Title*
- **Territory, \`medium\` Blend & Polarity Arc:** <!-- Distinct territory, different opening polarity (at least one direction opens dark or mid) and non-mechanical polarity shape -->
- **Primary Continuity Primitive (\`axis\` | \`portal\` | \`rhyme\` | \`object\`):** <!-- Different continuity primitive from Direction A in one sentence -->
- **Per-Scene One-Line Proof Twists:**
  - \`s01-open\`: <!-- One core focal device or transformation only -->
  - \`s02-turn\`: <!-- One core focal device or transformation only -->
  - \`s03-close\`: <!-- One core focal device or transformation only -->
- **Optional Signature Interaction:** <!-- 1 line (or None) -->
- **Main Creative Risk:** <!-- 1 line -->

<!-- Optional Direction C · *Working Title*: add a third genuinely distinct territory card using the same 4-item format when helpful. -->

---

### Recommendation & Stage 1 Sign-Off

<!-- 2-sentence recommendation naming which direction (or hybrid) best fits the brief's energy and audience, plus the candidate Stage 2 Hero Scene. -->

**Stage 1 Gate (Vet → Sign-Off):** First run the zero-context **Blind Narrative Critic** gate (\`0/5\` vetoes, mean \`≥ 8.2\`, min \`≥ 8.0\`, 4 bare-screen gut-checks) and fix any fail; **then** confirm **Layer 1A** and choose a direction (or hybrid) from **Layer 1B** before replacing the placeholder scaffold in Stage 2. *(In autonomous/headless runs, pick the strongest vetted direction here with a brief rationale and note your self-audit if no subagent tool is available.)*
`;
}

export function scaffoldNewDeck(name, { decksDir = path.join(REPO_ROOT, "decks") } = {}) {
  const dir = path.join(decksDir, name);
  if (fs.existsSync(dir)) {
    throw new Error(`Deck directory already exists: ${dir}`);
  }
  fs.mkdirSync(path.join(dir, "scenes"), { recursive: true });
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });

  fs.writeFileSync(
    path.join(dir, "deck.config.js"),
    `export default {
  title: ${JSON.stringify(name)},
  entry: "index.js",
  inlineFonts: true,
};
`
  );

  fs.writeFileSync(path.join(dir, "plan.md"), renderPlanTemplate(name));

  fs.writeFileSync(
    path.join(dir, "transitions.js"),
    `import { createSurfaceTransition } from "superslide";

/**
 * Runnable smoke placeholder transition emitted by \`superslide new\`.
 * Replace in Stage 2–3 with motion physics derived from your vetted \`plan.md\`.
 */
export const surfacePeel = createSurfaceTransition({
  dur: 1.5,
  fov: 36,
  ambient: 0.38,
  specStrength: 0.36,
  shadowStrength: 0.44,
  backfaceTint: [0.16, 0.19, 0.24],
  deform: \`
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      float k = smoothstep(0.0, 1.0, p);
      float hinge = mix(1.04, -0.36, k);
      float past = max(0.0, uv.x - hinge);
      float R = 0.36;
      float theta = past / R;
      if (past > 0.0) {
        float arc = min(theta, 3.14159265);
        float extra = max(0.0, theta - 3.14159265) * R;
        float xNew = hinge + R * sin(arc) - extra;
        pos.x += (xNew - uv.x) * 2.0 * asp;
        pos.z += R * (1.0 - cos(arc));
      }
      alpha = 1.0 - smoothstep(0.84, 1.0, k);
    }
  \`,
  foley: {
    pad: "air",
    filter: "bandpass",
    freq: [260, 1320, 420],
    gain: 0.2,
    hits: [{ sfx: "tick", at: 0.76, gain: 0.32, bus: "wet" }],
  },
});

export const CUSTOM_TRANSITIONS = {
  "surface-peel": surfacePeel,
};
`
  );

  fs.writeFileSync(
    path.join(dir, "scenes", "cover.js"),
    `/**
 * Runnable smoke placeholder scene emitted by \`superslide new\`.
 * Complete and vet \`plan.md\` first (Stage 1), then replace this file with your Stage 2 Hero Scene.
 */
import { cue, ease, GLSL_COLOR, GLSL_NOISE } from "superslide";

export const cover = {
  id: "cover",
  title: ${JSON.stringify(name)},
  enterWith: "fade",
  hud: { color: "#94a3b8", font: "monoMed", alpha: 0.8 },
  beats: [{ dur: 2.2, hold: 2.0, page: "01" }],
  notes: [
    "Starter placeholder scene. Keep beat screen copy to <= 25 CJK chars / <= 15 words and place spoken nuance in notes[].",
  ],
  create(ctx) {
    const bgPass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_NOISE +
        \`
        uniform float uPulse;
        void main() {
          float asp = uRes.x / max(uRes.y, 1.0);
          vec2 d = (vUv - vec2(0.5 + sin(uTime * 0.35) * 0.06, 0.48)) * vec2(asp, 1.0);
          float r = length(d);
          vec3 col = mix(vec3(0.07, 0.08, 0.11), vec3(0.012, 0.015, 0.022), smoothstep(0.0, 0.95, r));
          float ring = exp(-abs(r - (0.18 + uPulse * 0.28)) * 22.0);
          col += vec3(0.95, 0.62, 0.2) * (exp(-r * 3.4) * 0.10 + ring * 0.22);
          col += (hash12(gl_FragCoord.xy + fract(uTime) * 31.0) - 0.5) * 0.014;
          o = vec4(toSrgb(clamp(col, 0.0, 1.0)), 1.0);
        }\`,
      { uPulse: 0 }
    );

    const ov = ctx.overlay();
    const kicker = ctx.text("DRAFT PLACEHOLDER", {
      x: 960,
      y: 360,
      size: 24,
      font: "monoMed",
      color: "#94a3b8",
      align: "center",
      valign: "middle",
      tracking: 0.14,
    });
    const headline = ctx.text(${JSON.stringify(name)}, {
      x: 960,
      y: 500,
      size: 96,
      font: "displayBold",
      color: "#f8fafc",
      align: "center",
      valign: "middle",
      leading: 1.1,
      maxWidth: 1400,
    });
    ov.add(kicker, headline);

    return {
      carry: () => headline,
      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 2.0, ease.out3);
        bgPass.u.uTime.value = s.t;
        bgPass.u.uPulse.value = p0;
        kicker.show(cue(s, 0, 0.1, 1.0, ease.out3), { style: "fade", q: qOut });
        headline.show(cue(s, 0, 0.2, 1.5, ease.lin), {
          by: "glyph",
          stagger: 0.35,
          q: qOut,
          style(g, out, { tin, ei, eo }) {
            out.dy = (1 - ei) * 36 - eo * 28;
            out.blur = (1 - ei + eo) * g.size * 0.18;
            out.alpha = tin * (1 - eo);
          },
        });
      },
      render(out) {
        bgPass.render(out);
        ov.render(out);
      },
      dispose() {
        bgPass.dispose();
        kicker.dispose();
        headline.dispose();
      },
    };
  },
};
`
  );

  fs.writeFileSync(
    path.join(dir, "scenes", "stage.js"),
    `import * as THREE from "three";
import { clamp, cue, ease, handFloat, lerp } from "superslide";

export const stage = {
  id: "stage",
  title: "Spatial Stage",
  enterWith: "surface-peel",
  hud: { color: "#94a3b8", font: "monoMed", alpha: 0.8 },
  beats: [
    { dur: 2.0, hold: 1.2, page: "02" },
    { dur: 3.4, hold: 4.4, page: "02A" },
  ],
  notes: [
    "Entered via 3D surface-peel from transitions.js onto a lit ctx.stage() with procedural studio IBL and soft shadows.",
    "Beat 2 orbits the camera and shifts focus while FocusMarker frames the spatial thesis.",
  ],
  create(ctx) {
    const stg = ctx.stage({
      fov: 38,
      ibl: "darkfield",
      shadows: true,
      fog: { color: 0x070b10, density: 0.05 },
    });

    const bgPass = ctx.gfx.pass(
      \`
      void main() {
        vec3 col = mix(vec3(0.025, 0.035, 0.055), vec3(0.008, 0.012, 0.02), vUv.y);
        o = vec4(col, 1.0);
      }\`,
      {}
    );

    const floorGeo = new THREE.PlaneGeometry(18, 12);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0d131c, roughness: 0.85, metalness: 0.1 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.25;
    floor.receiveShadow = true;

    const knotGeo = new THREE.TorusKnotGeometry(0.78, 0.24, 128, 24);
    const knotMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.16,
      metalness: 0.25,
      clearcoat: 1.0,
      envMapIntensity: 1.8,
    });
    const knot = new THREE.Mesh(knotGeo, knotMat);
    knot.castShadow = true;
    stg.add(floor, knot);

    const ov = ctx.overlay();
    const kicker = ctx.text("02 · NATIVE 3D STAGE", {
      x: 160,
      y: 130,
      size: 24,
      font: "monoMed",
      color: "#38bdf8",
      tracking: 0.12,
    });
    const heading = ctx.text("Invent Your Medium.", {
      x: 160,
      y: 780,
      size: 84,
      font: "displayBold",
      color: "#f8fafc",
      maxWidth: 1200,
    });
    const marker = new ctx.FocusMarker({
      style: "underline",
      color: "#38bdf8",
      line: 3.0,
    });
    ov.add(kicker, heading, marker);

    return {
      carry: () => heading,
      resize() {
        stg.resize();
      },
      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 1.8, ease.out3);
        const p1 = cue(s, 1, 0.0, 3.0, ease.io3);
        const settle = 1 - cue(s, 1, 2.6, 1.0, ease.io3);

        knot.position.set(lerp(0.6, 1.15, p1), lerp(-0.15, 0.18, p0), 0);
        knot.rotation.set(0.35 + p1 * 0.9, -0.6 + p0 * 0.8 + p1 * 1.4, 0.2);

        stg.look({
          x: lerp(-1.2, 0.85, p1),
          y: lerp(1.3, 0.75, p1),
          z: lerp(5.4, 4.6, p1),
          target: [0.7, 0.0, 0],
          mouse: s.mouse,
          float: handFloat(s.t, { weight: settle * (1 - qOut) }),
        });

        kicker.show(cue(s, 0, 0.15, 1.0, ease.out3), { style: "fade", q: qOut });
        heading.show(cue(s, 0, 0.3, 1.4, ease.out3), { style: "rise", by: "word", stagger: 0.3, q: qOut });
        marker
          .around(heading, 14)
          .appear(cue(s, 1, 0.2, 1.0, ease.out3))
          .alpha(clamp(p1 * 1.8) * (1 - qOut));
      },
      render(out, s) {
        stg.render(out, s, {
          bgPass,
          post: { exposure: 1.08, bloom: 0.22, threshold: 0.85, vignette: 0.22, aperture: 0.24, focusDist: 4.8 },
        });
        ov.render(out);
      },
      dispose() {
        stg.dispose();
        bgPass.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        knotGeo.dispose();
        knotMat.dispose();
        kicker.dispose();
        heading.dispose();
        marker.dispose();
      },
    };
  },
};
`
  );

  fs.writeFileSync(
    path.join(dir, "index.js"),
    `import { mountDeck, createSynthAudio } from "superslide";
import { CUSTOM_TRANSITIONS } from "./transitions.js";
import { cover } from "./scenes/cover.js";
import { stage } from "./scenes/stage.js";

mountDeck({
  scenes: [cover, stage],
  transitions: CUSTOM_TRANSITIONS,
  makeAudio: () => createSynthAudio(),
});
`
  );

  console.log(`Scaffolded new deck at ${dir}`);
}

async function main() {
  const { pos, flags } = parseFlags(rest);

  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
    printHelp();
    return;
  }

  if (cmd === "new") {
    const name = pos[0];
    if (!name) throw new Error("Usage: superslide new <deckName>");
    scaffoldNewDeck(name);
    return;
  }

  if (cmd === "theme-from-image") {
    const imgPath = pos[0];
    if (!imgPath) {
      throw new Error(
        "Usage: superslide theme-from-image <image> [--mode auto|dark|light] [--name myTheme] [--out theme.js|theme.json]"
      );
    }
    const res = runThemeFromImage(imgPath, {
      mode: flags.mode || "auto",
      name: flags.name || null,
      outPath: flags.out || null,
    });
    console.log(`\nExtracted Theme "${res.name}" (${res.mode}, meanLum=${res.meanLuminance})`);
    console.log(`  Palette:  ${res.palette.join("  ")}`);
    console.log(
      `  Contrast: ink=${res.contrast.ink}:1 · muted=${res.contrast.muted}:1 · accent=${res.contrast.accent}:1`
    );
    if (res.outPath) {
      console.log(`  Saved to: ${res.outPath}`);
    } else {
      console.log(`\nexport const ${res.name} = ${JSON.stringify(res.theme, null, 2)};`);
    }
    return;
  }

  if (cmd === "verify-video") {
    const videoPath = pos[0];
    if (!videoPath) throw new Error("Usage: superslide verify-video <video.mp4> [--out report.json] [--max-peak-db -1.3]");
    const maxPeakDb = flags["max-peak-db"] !== undefined ? Number(flags["max-peak-db"]) : -1.3;
    const { report, reportPath } = await runVerifyVideo(videoPath, {
      outPath: flags.out || null,
      maxPeakDb,
    });
    console.log(formatVideoOracleReport(report));
    if (reportPath) console.log(`\nReport JSON: ${reportPath}`);
    if (!report.passed) process.exitCode = 1;
    return;
  }

  const deckDir = pos[0] || "decks/showcase";

  if (cmd === "dev") {
    const port = Number(flags.port || 4173);
    const srv = await startDevServer(deckDir, { port });
    console.log(`SuperSlide dev server running at ${srv.url}`);
    console.log(`  Quick dev (skip shader warm-up): ${srv.url}/?quick`);
    console.log(`  Headless test mode:              ${srv.url}/?headless&px=1`);
    return;
  }

  if (cmd === "capture") {
    const res = await runCapture(deckDir, { outDir: flags.out, gpu: Boolean(flags.gpu) });
    console.log(`Captured ${res.saved.length} slide thumbnails:`);
    for (const p of res.saved) console.log(`  - ${p}`);
    if (res.errors.length) {
      console.error("Errors during capture:", res.errors);
      process.exitCode = 1;
    }
    return;
  }

  if (cmd === "subset-fonts") {
    const targetDir = path.resolve(pos[0] || "decks/showcase");
    const cfg = await loadDeckConfig(targetDir);
    const chars = extractDeckCharacters(targetDir, { cjkOnly: true });
    const backend = await detectSubsetBackend();
    console.log(`Deck "${path.basename(targetDir)}": ${[...chars].length} unique CJK/punct glyphs · backend=${backend?.name || "none"}`);
    if (!cfg.fontSubsets?.length) {
      console.log("  No `fontSubsets` entries configured in deck.config.js.");
      return;
    }
    const res = await buildDeckFontSubsets(targetDir, cfg.fontSubsets, { writeToDeckFonts: Boolean(flags.write) });
    for (const r of res.results) {
      console.log(`  [OK] ${r.family} -> ${r.file} (${(r.bytes / 1024).toFixed(1)} KB, ${r.glyphs} glyphs, ${r.cached ? "cached" : r.backend})`);
    }
    for (const w of res.warnings) console.warn(`  [WARN] ${w}`);
    return;
  }

  if (cmd === "script") {
    const targetDir = path.resolve(pos[0] || "decks/showcase");
    const info = extractStaticDeckScript(targetDir);
    const md = renderScriptSheetMarkdown({
      title: info.title,
      deckDir: info.deckDir,
      sourceMode: "static",
      scenesMeta: info.scenesMeta,
      narrative: info.narrative,
      scoreSummary: info.scoreSummary,
      canvasTextureCount: info.canvasTextureCount,
    });
    if (flags.out) {
      const outPath = path.resolve(flags.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, md, "utf8");
      console.log(`Wrote script sheet: ${outPath}`);
    } else {
      console.log(md);
    }
    return;
  }

  if (cmd === "build") {
    if (flags.thumbs) {
      console.log("Capturing thumbnails via headless Chrome...");
      await runCapture(deckDir, { gpu: Boolean(flags.gpu) });
    }
    const res = await buildSingleFileHtml(deckDir, {
      outPath: flags.out,
      minify: !flags["no-minify"],
    });
    const kb = (res.bytes / 1024).toFixed(1);
    console.log(`Built single-file HTML: ${res.outPath} (${kb} KB)`);
    console.log(`  Inlined fonts: ${res.fontsCount}, assets: ${res.assetsCount}`);
    if (res.subsetFonts?.length) {
      for (const sf of res.subsetFonts) {
        console.log(`  Subset font: ${sf.family} (${sf.file}, ${(sf.bytes / 1024).toFixed(1)} KB, ${sf.glyphs} glyphs)`);
      }
    }
    return;
  }

  if (cmd === "verify") {
    const width = Number(flags.width || 1280);
    const height = Number(flags.height || 720);
    const { report, reportPath } = await runVerify(deckDir, {
      outDir: flags.out,
      width,
      height,
      gpu: Boolean(flags.gpu),
      strict: Boolean(flags.strict),
      previz: Boolean(flags.previz),
    });
    const modeLabel = report.previz ? "PREVIZ " : "";
    console.log(`\nSuperSlide ${modeLabel}Verification Report (${report.passed ? "PASS" : "FAIL"})`);
    console.log(`Report JSON: ${reportPath}`);
    if (report.scriptSheet) {
      console.log(`Script sheet: ${report.scriptSheet}`);
    }
    if (report.glRenderer) {
      console.log(`Renderer: ${report.glRenderer} (mode=${report.gpu ? "gpu" : "auto"})`);
    }
    console.log("\nScenes:");
    for (const sc of report.scenes) {
      const legSt = sc.legibility ? sc.legibility.status : "SKIP";
      const st = sc.newErrors.length || (report.strict && legSt === "FAIL") ? "FAIL" : "OK  ";
      const legInfo = sc.legibility
        ? ` | text=${legSt}(${sc.legibility.blockCount})`
        : "";
      const cInfo = report.craft?.perScene?.find((x) => x.id === sc.id);
      const evoStr =
        cInfo?.motion?.endToEndDiff !== null && cInfo?.motion?.endToEndDiff !== undefined
          ? ` | evo=${cInfo.motion.endToEndDiff}/${cInfo.motion.peakCellDiff}`
          : "";
      const bucketStr = cInfo?.visualBucket ? ` | ${cInfo.visualBucket}` : "";
      const perfStr = sc.perfMs === null ? "skip" : `${sc.perfMs}ms`;
      const stripStr = sc.evo ? ` + ${path.basename(sc.evo)}` : sc.strip ? ` + ${path.basename(sc.strip)}` : "";
      console.log(
        `  [${st}] #${sc.index} ${sc.id.padEnd(12)} | enter=${sc.enterWith.padEnd(14)} | beats=${sc.beats} | perf=${perfStr}${evoStr}${bucketStr}${legInfo} | ${path.basename(sc.screenshot)}${stripStr}`
      );
      if (sc.legibility?.issues?.length) {
        for (const iss of sc.legibility.issues) {
          console.log(`         [${iss.level}] ${iss.code}: "${iss.text}" — ${iss.detail}`);
        }
      }
    }
    console.log("\nTransitions:");
    for (const tr of report.transitions) {
      const bCont = report.continuity?.boundaries?.find(
        (b) => b.from === tr.from && b.to === tr.to
      );
      const hasContFail = bCont?.issues?.some((x) => x.level === "FAIL");
      const st = tr.newErrors.length || (report.strict && hasContFail) ? "FAIL" : "OK  ";
      const ghostStr =
        bCont?.ghostRatio !== null && bCont?.ghostRatio !== undefined
          ? ` ghost=${Math.round(bCont.ghostRatio * 100)}%`
          : "";
      const depthStr =
        bCont?.depthEffectDiff !== null && bCont?.depthEffectDiff !== undefined
          ? ` depthDiff=${bCont.depthEffectDiff}`
          : "";
      const contStr = bCont
        ? ` | seamIn=${bCont.seamInDiff} seamOut=${bCont.seamOutDiff}${ghostStr}${depthStr} score=${bCont.score}/100`
        : "";
      const seamFile = tr.seamStrip ? ` + ${path.basename(tr.seamStrip)}` : "";
      console.log(
        `  [${st}] ${tr.from} -> ${tr.to} (${tr.transition})${contStr} | ${path.basename(tr.screenshot)}${seamFile}`
      );
    }
    if (report.rhythm) {
      const r = report.rhythm;
      const cvStr = r.beatCv === null ? "n/a" : r.beatCv.toFixed(2);
      console.log(
        `\nRhythm [${r.status}]: ${r.beatCount} beats · beatCV=${cvStr} · nonFade=${Math.round(r.nonFadeRatio * 100)}% · customTr=${r.customTransitionCount ?? 0}`
      );
      for (const w of r.warnings) console.log(`  [WARN] ${w}`);
    }
    if (report.narrative) {
      const nv = report.narrative;
      console.log(
        `\nNarrative [${nv.status}]: beats=${nv.beatCounts.join("/")} · durRatio=${nv.durationRatio ?? "n/a"}x · notes=${nv.notedBeats}/${nv.totalBeats} · stageCues=${nv.stageDirectionCount}`
      );
      for (const iss of nv.issues) {
        console.log(`  [${iss.level}] ${iss.code}: ${iss.detail}`);
      }
    }
    if (report.craft) {
      console.log(`\nCraft [${report.craft.status}]:`);
      for (const w of report.craft.warnings) console.log(`  [WARN] ${w}`);
    }
    if (report.continuity) {
      const c = report.continuity;
      console.log(
        `\nOne-Take Continuity [${c.status}]: avgScore=${c.avgScore}/100 · fail=${c.failCount} · warn=${c.warnCount}`
      );
      for (const iss of c.issues) {
        console.log(`  [${iss.level}] ${iss.boundary} (${iss.transition}) ${iss.code}: ${iss.detail}`);
      }
    }
    if (typeof report.canvasTextureCount === "number" && report.canvasTextureCount > 0) {
      const plaqueWarn = report.canvasTextureCount > 8 ? " [WARN: > 8, watch for VETO-PLAQUE]" : "";
      console.log(`\n3D CanvasTexture calls: ${report.canvasTextureCount}${plaqueWarn}`);
    }
    if (!report.passed) {
      if (report.errors.length) {
        console.error("\nErrors detected:\n  - " + report.errors.join("\n  - "));
      }
      if (report.strict && report.legibility.failCount > 0) {
        console.error(`\nStrict legibility gate failed (${report.legibility.failCount} FAIL issue(s)).`);
      }
      if (report.strict && report.continuity?.failCount > 0) {
        console.error(`\nStrict One-Take continuity gate failed (${report.continuity.failCount} FAIL issue(s)).`);
      }
      process.exitCode = 1;
    }
    return;
  }

  if (cmd === "export") {
    const shutterDeg = flags.shutter !== undefined ? Number(flags.shutter) : 180;
    const samples = flags.samples !== undefined ? Number(flags.samples) : 6;
    const maxPeakDb = flags["max-peak-db"] !== undefined ? Number(flags["max-peak-db"]) : -1.3;
    const frameFormat = flags["frame-format"] || "png";
    const jpegQuality = flags["jpeg-quality"] !== undefined ? Number(flags["jpeg-quality"]) : 92;
    const workers = flags.workers !== undefined ? Number(flags.workers) : 1;
    const res = await runExport(deckDir, {
      outPath: flags.out,
      width: Number(flags.width || 1920),
      height: Number(flags.height || 1080),
      fps: Number(flags.fps || 30),
      crf: Number(flags.crf || 17),
      preset: flags.preset || "medium",
      remuxVideo: flags["remux-video"] || null,
      gpu: Boolean(flags.gpu),
      shutterDeg,
      samples,
      adaptive: !flags["no-adaptive"],
      frameFormat,
      jpegQuality,
      workers,
      verify: Boolean(flags.verify),
      maxPeakDb,
    });
    const mb = (res.bytes / (1024 * 1024)).toFixed(2);
    console.log(
      `\nExported MP4: ${res.outPath} (${mb} MB, ${res.frames} frames, ${res.duration.toFixed(2)}s @ ${res.fps}fps in ${res.elapsedSec}s)`
    );
    console.log(
      `  Capture: ${res.frameFormat}${res.frameFormat === "jpeg" ? `(q=${res.jpegQuality})` : ""} · workers=${res.workers} · Shutter: ${res.shutterDeg}° · ${res.samples}x (blurred=${res.sampledFrames}, fastStill=${res.fastStillFrames}, subFrames=${res.totalSubSamples})`
    );
    console.log(
      `  Audio: ${res.audio.hasScore ? "procedural score + " : ""}${res.audio.sfxCount} SFX · ${res.audio.transitionCount || 0} transitions (${(res.audio.bytes / 1024).toFixed(0)} KB WAV)`
    );
    if (res.metaPath) console.log(`  Meta: ${res.metaPath}`);
    if (res.oracle) {
      console.log(formatVideoOracleReport(res.oracle));
      if (!res.oracle.passed) process.exitCode = 1;
    }
    if (res.errors.length) {
      console.error("\nErrors detected during export:\n  - " + res.errors.join("\n  - "));
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  main()
    .then(() => {
      if (cmd !== "dev") process.exit(process.exitCode || 0);
    })
    .catch((err) => {
      console.error(err.stack || err.message || err);
      process.exit(1);
    });
}
