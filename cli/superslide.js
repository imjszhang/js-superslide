#!/usr/bin/env node
/**
 * SuperSlide CLI
 *
 * Commands:
 *   superslide dev <deckDir> [--port 4173]
 *   superslide build <deckDir> [--out dist/deck.html] [--thumbs] [--no-minify]
 *   superslide capture <deckDir> [--out <deckDir>/assets]
 *   superslide verify <deckDir> [--out <dir>] [--width 1280] [--height 720]
 *   superslide export <deckDir> [--out dist/deck.mp4] [--width 1920] [--height 1080] [--fps 30]
 *   superslide new <deckName>
 */

import fs from "node:fs";
import path from "node:path";
import { buildSingleFileHtml, REPO_ROOT } from "./bundle.js";
import { startDevServer } from "./dev-server.js";
import { runCapture, runVerify } from "./headless.js";
import { runExport } from "./export.js";
import { runVerifyVideo, formatVideoOracleReport } from "./oracle.js";
import { runThemeFromImage } from "./theme.js";

const [, , cmd, ...rest] = process.argv;

const BOOLEAN_FLAGS = new Set([
  "gpu",
  "thumbs",
  "no-minify",
  "strict",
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
  node cli/superslide.js verify <deckDir> [--out <dir>] [--width 1280] [--height 720] [--gpu] [--strict]
  node cli/superslide.js export <deckDir> [--out dist/deck.mp4] [--width 1920] [--height 1080] [--fps 30] [--crf 17] [--gpu] [--shutter 180] [--samples 6] [--no-adaptive] [--frame-format png|jpeg] [--jpeg-quality 92] [--workers 1] [--verify] [--max-peak-db -1.3]
  node cli/superslide.js verify-video <video.mp4> [--out report.json] [--max-peak-db -1.3]
  node cli/superslide.js theme-from-image <image> [--mode auto|dark|light] [--name myTheme] [--out theme.js|theme.json]
  node cli/superslide.js new <deckName>
`);
}

function scaffoldNewDeck(name) {
  const dir = path.join(REPO_ROOT, "decks", name);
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
};\n`
  );

  fs.writeFileSync(
    path.join(dir, "transitions.js"),
    `import { createShaderTransition, GLSL_COLOR } from "superslide";

/**
 * Domain-specific transitions for ${name}.
 * Replace or extend this with motion physics derived from your deck's visual medium.
 */
export const customSweep = createShaderTransition({
  dur: 1.35,
  frag:
    GLSL_COLOR +
    \`
    void main() {
      float k = smoothstep(0.0, 1.0, p);
      float edge = mix(-0.15, 1.15, k);
      float d = (vUv.x - edge) * uAsp;
      float band = exp(-d * d * 42.0) * sin(3.14159265 * k);
      vec3 a = toLin(texture(tA, vUv - vec2(band * 0.008, 0.0)).rgb);
      vec3 b = toLin(texture(tB, vUv + vec2(band * 0.008, 0.0)).rgb);
      float m = smoothstep(edge + 0.1, edge - 0.1, vUv.x);
      vec3 col = mix(a, b, m) + vec3(0.95, 0.65, 0.25) * band * 0.22;
      o = vec4(toSrgb(clamp(col, 0.0, 1.0)), 1.0);
    }\`,
  foley: {
    pad: "air",
    filter: "bandpass",
    freq: [280, 1400, 420],
    gain: 0.2,
    hits: [{ sfx: "tick", at: 0.78, gain: 0.35, bus: "wet" }],
  },
});

export const CUSTOM_TRANSITIONS = {
  "custom-sweep": customSweep,
};
`
  );

  fs.writeFileSync(
    path.join(dir, "scenes", "cover.js"),
    `import { clamp, ease, GLSL_COLOR, GLSL_NOISE } from "superslide";

export const cover = {
  id: "cover",
  title: ${JSON.stringify(name)},
  enterWith: "fade",
  hud: { color: "#94a3b8", font: "monoMed", alpha: 0.8 },
  beats: [{ dur: 1.8, hold: 3.6 }],
  notes: [
    "Opening custom Layer 1 scene. Replace this placeholder surface with your domain visual world.",
  ],
  create(ctx) {
    const bgPass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_NOISE +
        \`
        void main() {
          float asp = uRes.x / max(uRes.y, 1.0);
          vec2 d = (vUv - 0.5) * vec2(asp, 1.0);
          float r = length(d);
          vec3 col = mix(vec3(0.06, 0.055, 0.05), vec3(0.015, 0.014, 0.013), smoothstep(0.0, 0.9, r));
          col += vec3(0.95, 0.62, 0.2) * exp(-r * 3.8) * 0.08;
          col += (hash12(gl_FragCoord.xy + fract(uTime) * 31.0) - 0.5) * 0.015;
          o = vec4(toSrgb(clamp(col, 0.0, 1.0)), 1.0);
        }\`,
      {}
    );

    const ov = ctx.overlay();
    const kicker = ctx.text("DOMAIN VISUAL WORLD · CUSTOM DECK", {
      x: 960,
      y: 320,
      size: 24,
      font: "monoMed",
      color: "#f59e0b",
      align: "center",
      valign: "middle",
      tracking: 0.14,
    });
    const headline = ctx.text(${JSON.stringify(name + ".\nInvent Your Medium.")}, {
      x: 960,
      y: 495,
      size: 84,
      font: "displayBold",
      color: "#f8fafc",
      align: "center",
      valign: "middle",
      leading: 1.12,
      maxWidth: 1400,
    });
    const subtitle = ctx.text(
      "Edit transitions.js and scenes/ to craft domain-native shaders, motion, and audio.",
      {
        x: 960,
        y: 710,
        size: 30,
        font: "text",
        color: "#cbd5e1",
        align: "center",
        valign: "middle",
        maxWidth: 1200,
      }
    );
    const marker = new ctx.FocusMarker({
      style: "corners",
      color: "#f59e0b",
      corner: 24,
      line: 2.4,
    });
    ov.add(kicker, headline, subtitle, marker);

    return {
      carry: () => headline,
      update(s) {
        bgPass.u.uTime.value = s.t;
        kicker.show(clamp(s.p[0] * 1.8), { style: "fade" });
        headline.show(s.p[0], {
          by: "glyph",
          stagger: 0.35,
          style(g, out, { tin, ei, eo }) {
            out.dy = (1 - ei) * 36 - eo * 28;
            out.blur = (1 - ei + eo) * g.size * 0.18;
            out.alpha = tin * (1 - eo);
          },
        });
        subtitle.show(clamp(s.p[0] * 1.4 - 0.35), { style: "fade", by: "word", stagger: 0.25 });
        marker.around(headline, 28).appear(ease.out3(clamp((s.p[0] - 0.35) * 2.0)));
      },
      render(out) {
        bgPass.render(out);
        ov.render(out);
      },
      dispose() {
        bgPass.dispose();
        marker.dispose();
      },
    };
  },
};
`
  );

  fs.writeFileSync(
    path.join(dir, "scenes", "stage.js"),
    `import { clamp, ease, invLerp, spring } from "superslide";

export const stage = {
  id: "stage",
  title: "Spatial Stage",
  enterWith: "custom-sweep",
  hud: { color: "#94a3b8", font: "monoMed", alpha: 0.8 },
  beats: [
    { dur: 1.0, hold: 1.4 },
    { dur: 1.6, hold: 3.8 },
  ],
  notes: [
    "Entered via custom-sweep from transitions.js. Demonstrates FocusMarker.chase across elements.",
  ],
  create(ctx) {
    const bgPass = ctx.gfx.pass(
      \`
      void main() {
        vec3 col = mix(vec3(0.03, 0.04, 0.07), vec3(0.015, 0.02, 0.035), vUv.y);
        o = vec4(col, 1.0);
      }\`,
      {}
    );

    const ov = ctx.overlay();
    const heading = ctx.text("Build Beyond Templates", {
      x: 180,
      y: 220,
      size: 64,
      font: "displayBold",
      color: "#f8fafc",
      maxWidth: 1300,
    });
    const itemA = ctx.text("01 / Custom Shader Transitions", {
      x: 180,
      y: 440,
      size: 38,
      font: "textMed",
      color: "#e2e8f0",
      maxWidth: 900,
    });
    const itemB = ctx.text("02 / Deterministic Physics & Audio", {
      x: 180,
      y: 570,
      size: 38,
      font: "textMed",
      color: "#e2e8f0",
      maxWidth: 900,
    });
    const marker = new ctx.FocusMarker({
      style: "underline",
      color: "#38bdf8",
      line: 3.0,
    });
    ov.add(heading, itemA, itemB, marker);

    return {
      carry: () => itemA,
      update(s) {
        const k0 = spring(Math.max(0, s.p[0] * 1.6), 0.72, 16);
        heading.y = 220 + (1 - k0) * 24;
        heading.show(s.p[0], { style: "rise", by: "word", stagger: 0.3 });
        itemA.show(invLerp(0.25, 0.9, s.p[0]), { style: "fade" });
        itemB.show(invLerp(0.45, 1.0, s.p[0]), { style: "fade" });

        marker
          .chase(s.p[1], [
            { t: 0, target: itemA, pad: 12 },
            { t: 0.55, target: itemB, pad: 12 },
          ])
          .alpha(ease.out3(clamp(s.p[0] * 1.8 - 0.3)));
      },
      render(out) {
        bgPass.render(out);
        ov.render(out);
      },
      dispose() {
        bgPass.dispose();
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
    });
    console.log(`\nSuperSlide Verification Report (${report.passed ? "PASS" : "FAIL"})`);
    console.log(`Report JSON: ${reportPath}`);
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
      console.log(
        `  [${st}] #${sc.index} ${sc.id.padEnd(12)} | enter=${sc.enterWith.padEnd(10)} | beats=${sc.beats} | perf=${sc.perfMs}ms${legInfo} | ${path.basename(sc.screenshot)}`
      );
      if (sc.legibility?.issues?.length) {
        for (const iss of sc.legibility.issues) {
          console.log(`         [${iss.level}] ${iss.code}: "${iss.text}" — ${iss.detail}`);
        }
      }
    }
    console.log("\nTransitions:");
    for (const tr of report.transitions) {
      const st = tr.newErrors.length ? "FAIL" : "OK  ";
      console.log(
        `  [${st}] ${tr.from} -> ${tr.to} (${tr.transition}) | ${path.basename(tr.screenshot)}`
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
    if (!report.passed) {
      if (report.errors.length) {
        console.error("\nErrors detected:\n  - " + report.errors.join("\n  - "));
      }
      if (report.strict && report.legibility.failCount > 0) {
        console.error(`\nStrict legibility gate failed (${report.legibility.failCount} FAIL issue(s)).`);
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

main()
  .then(() => {
    if (cmd !== "dev") process.exit(process.exitCode || 0);
  })
  .catch((err) => {
    console.error(err.stack || err.message || err);
    process.exit(1);
  });
