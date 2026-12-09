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

const [, , cmd, ...rest] = process.argv;

function parseFlags(args) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--")) {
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
  node cli/superslide.js build <deckDir> [--out dist/deck.html] [--thumbs] [--no-minify]
  node cli/superslide.js capture <deckDir> [--out <deckDir>/assets]
  node cli/superslide.js verify <deckDir> [--out <dir>] [--width 1280] [--height 720]
  node cli/superslide.js export <deckDir> [--out dist/deck.mp4] [--width 1920] [--height 1080] [--fps 30] [--crf 17]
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
    path.join(dir, "scenes", "cover.js"),
    `import { createTitleScene } from "superslide/recipes";

export const cover = createTitleScene({
  id: "cover",
  title: "${name}",
  kicker: "SUPERSLIDE DECK",
  headline: "Built for Agents.\\nRendered on GPU.",
  subtitle: "Press Space or → to continue. Press N for speaker notes, O for overview.",
  theme: "editorialDark",
  backdrop: "aurora",
  selectHeadline: true,
  notes: [
    "Opening title slide.",
    "Introduce the topic and advance to the next slide."
  ],
});
`
  );

  fs.writeFileSync(
    path.join(dir, "index.js"),
    `import { mountDeck, createSynthAudio } from "superslide";
import { cover } from "./scenes/cover.js";

mountDeck({
  scenes: [cover],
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
    const res = await runCapture(deckDir, { outDir: flags.out });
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
      await runCapture(deckDir);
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
    });
    console.log(`\nSuperSlide Verification Report (${report.passed ? "PASS" : "FAIL"})`);
    console.log(`Report JSON: ${reportPath}`);
    console.log("\nScenes:");
    for (const sc of report.scenes) {
      const st = sc.newErrors.length ? "FAIL" : "OK  ";
      console.log(
        `  [${st}] #${sc.index} ${sc.id.padEnd(12)} | enter=${sc.enterWith.padEnd(10)} | beats=${sc.beats} | perf=${sc.perfMs}ms | ${path.basename(sc.screenshot)}`
      );
    }
    console.log("\nTransitions:");
    for (const tr of report.transitions) {
      const st = tr.newErrors.length ? "FAIL" : "OK  ";
      console.log(
        `  [${st}] ${tr.from} -> ${tr.to} (${tr.transition}) | ${path.basename(tr.screenshot)}`
      );
    }
    if (!report.passed) {
      console.error("\nErrors detected:\n  - " + report.errors.join("\n  - "));
      process.exitCode = 1;
    }
    return;
  }

  if (cmd === "export") {
    const res = await runExport(deckDir, {
      outPath: flags.out,
      width: Number(flags.width || 1920),
      height: Number(flags.height || 1080),
      fps: Number(flags.fps || 30),
      crf: Number(flags.crf || 17),
      preset: flags.preset || "medium",
      remuxVideo: flags["remux-video"] || null,
    });
    const mb = (res.bytes / (1024 * 1024)).toFixed(2);
    console.log(
      `\nExported MP4: ${res.outPath} (${mb} MB, ${res.frames} frames, ${res.duration.toFixed(2)}s @ ${res.fps}fps)`
    );
    console.log(
      `  Audio: ${res.audio.hasScore ? "procedural score + " : ""}${res.audio.sfxCount} SFX (${(res.audio.bytes / 1024).toFixed(0)} KB WAV)`
    );
    if (res.errors.length) {
      console.error("\nErrors detected during export:\n  - " + res.errors.join("\n  - "));
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
