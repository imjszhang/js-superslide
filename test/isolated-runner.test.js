import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_EXECUTABLES,
  REPO_ROOT,
  adoptIsolatedRun,
  assertDeckEditScope,
  assertOutsideRepo,
  assertProtectedUnchanged,
  buildFixClustersFromCritique,
  canCopyBackToRepo,
  checkJsFilesSyntax,
  checkVerifyStrictA4,
  computeProtectedSnapshots,
  createFreshRunRoot,
  evaluateStage4Verdict,
  formatRunStatus,
  getFfmpegBin,
  getRunsBaseDir,
  isValidBaselineSnapshot,
  listIsolatedRuns,
  listVerifyPngs,
  loadBriefFromFlags,
  parseIsolatedArgs,
  prepareStage4CriticWorkspace,
  reconcileLegacyFixProgress,
  repairJsSyntaxWithRetries,
  resolveExecutable,
  resolveRunConfig,
  resolveRunRoot,
  stageWorkspace,
  validateSlug,
} from "../cli/isolated/index.js";
import * as legacyShim from "../scripts/run-isolated-deck.mjs";

const CLI_PATH = path.join(REPO_ROOT, "cli", "superslide.js");
const SHIM_PATH = path.join(REPO_ROOT, "scripts", "run-isolated-deck.mjs");

function runNode(args, { cwd = REPO_ROOT, env = process.env } = {}) {
  try {
    const stdout = execFileSync(process.execPath, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { code: 0, stdout, stderr: "" };
  } catch (err) {
    return {
      code: err.status ?? 1,
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || ""),
    };
  }
}

function makeTempDir(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

test("AC-1: top-level and isolated --help exit 0 with zero side effects", () => {
  const tmp = makeTempDir("ss-iso-help-");
  const runsDir = path.join(tmp, "should-not-be-created");
  const env = { ...process.env, SUPERSLIDE_RUNS_DIR: runsDir };
  try {
    const mainHelp = runNode([CLI_PATH, "--help"], { env });
    assert.equal(mainHelp.code, 0);
    assert.match(mainHelp.stdout, /superslide\.js run /);

    for (const args of [
      [CLI_PATH, "run", "--help"],
      [CLI_PATH, "run", "list", "--help"],
      [CLI_PATH, "run", "status", "--help"],
      [CLI_PATH, "run", "resume", "--help"],
      [CLI_PATH, "run", "adopt", "--help"],
      [SHIM_PATH, "--help"],
    ]) {
      const res = runNode(args, { env });
      assert.equal(res.code, 0, `expected exit 0 for ${args.join(" ")}, got ${res.code}: ${res.stderr}`);
      assert.ok(res.stdout.trim().length > 0);
    }
    assert.equal(fs.existsSync(runsDir), false, "help must not create SUPERSLIDE_RUNS_DIR");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-2: brief normalization supports inline repeatable --source and rejects invalid inputs", () => {
  const tmp = makeTempDir("ss-iso-brief-");
  try {
    const dirA = path.join(tmp, "a");
    const dirB = path.join(tmp, "b");
    fs.mkdirSync(dirA);
    fs.mkdirSync(dirB);
    const f1 = path.join(dirA, "facts.md");
    const f2 = path.join(dirA, "metrics.md");
    const fDup = path.join(dirB, "facts.md");
    fs.writeFileSync(f1, "fact one\n");
    fs.writeFileSync(f2, "metric two\n");
    fs.writeFileSync(fDup, "duplicate\n");

    const { flags } = parseIsolatedArgs([
      "--slug", "my-deck_1",
      "--title", "My Deck",
      "--prompt", "Explain the mechanism.",
      "--source", f1,
      "--source", f2,
    ]);
    const inline = loadBriefFromFlags(flags);
    assert.equal(inline.slug, "my-deck_1");
    assert.equal(inline.title, "My Deck");
    assert.deepEqual(inline.sources, { "facts.md": "fact one\n", "metrics.md": "metric two\n" });

    const briefFile = path.join(tmp, "brief.json");
    fs.writeFileSync(briefFile, JSON.stringify({ slug: "from-json", prompt: "Hello", sources: { "a.md": "x" } }));
    const loaded = loadBriefFromFlags({ brief: briefFile });
    assert.equal(loaded.slug, "from-json");
    assert.equal(loaded.title, "from-json");

    // Combined --brief + inline rejected
    assert.throws(() => loadBriefFromFlags({ brief: briefFile, slug: "x" }), /Cannot combine/);
    // Duplicate basename rejected
    assert.throws(
      () => loadBriefFromFlags({ slug: "ok", prompt: "hi", source: [f1, fDup] }),
      /Duplicate --source filename/
    );
    // Missing source file rejected
    assert.throws(
      () => loadBriefFromFlags({ slug: "ok", prompt: "hi", source: [path.join(tmp, "nope.md")] }),
      /Source file not found/
    );
    // Missing required flags, unknown flags, and invalid flag syntax rejected
    assert.throws(() => loadBriefFromFlags({ slug: "ok" }), /Provide --brief/);
    assert.throws(() => parseIsolatedArgs(["--slug"]), /requires a value/);
    assert.throws(() => parseIsolatedArgs(["--sources", f1]), /Unknown flag "--sources"/);
    assert.throws(() => parseIsolatedArgs(["-x"]), /Unknown short flag "-x"/);
    assert.throws(() => parseIsolatedArgs(["--auto=true"]), /Boolean flag "--auto"/);
    // Invalid slugs rejected
    for (const bad of ["", "../escape", "a/b", "UpperCase", "with space", "-leading-dash"]) {
      assert.throws(() => validateSlug(bad), /Invalid slug/);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-3 & AC-4: default auto mode, resume config inheritance, PATH resolution, and FFMPEG_PATH", () => {
  const tmp = makeTempDir("ss-iso-cfg-");
  try {
    const fakeBinDir = path.join(tmp, "bin");
    fs.mkdirSync(fakeBinDir);
    const fakeCodex = path.join(fakeBinDir, "codex");
    fs.writeFileSync(fakeCodex, "#!/bin/sh\nexit 0\n");
    fs.chmodSync(fakeCodex, 0o755);

    const freshCfg = resolveRunConfig({}, null, { envPath: fakeBinDir });
    assert.equal(freshCfg.autoMode, true);
    assert.equal(freshCfg.adapter, "antigravity");
    assert.equal(freshCfg.auth, "agy-login");
    assert.equal(freshCfg.model, "gemini-4-neon-xhigh");
    assert.equal(freshCfg.effort, "xhigh");
    assert.equal(freshCfg.executable, DEFAULT_EXECUTABLES.antigravity); // unresolved bare name left for probe()

    const pausedCfg = resolveRunConfig({ "pause-after-stage1": true, "max-syntax-retries": "0" }, null, { envPath: fakeBinDir });
    assert.equal(pausedCfg.autoMode, false);
    assert.equal(pausedCfg.maxSyntaxRetries, 0);

    // Resume inherits savedConfig; explicit flags override
    const saved = {
      adapter: "codex",
      executable: fakeCodex,
      auth: "codex-login",
      model: "o4-test",
      effort: "medium",
      autoMode: false,
      maxSyntaxRetries: 1,
    };
    const inherited = resolveRunConfig({}, saved, { envPath: "" });
    assert.equal(inherited.adapter, "codex");
    assert.equal(inherited.executable, fakeCodex);
    assert.equal(inherited.model, "o4-test");
    assert.equal(inherited.effort, "medium");
    assert.equal(inherited.autoMode, false);
    assert.equal(inherited.maxSyntaxRetries, 1);

    const overridden = resolveRunConfig({ model: "o4-next", effort: "none", auto: true }, saved, { envPath: "" });
    assert.equal(overridden.model, "o4-next");
    assert.equal(overridden.effort, undefined);
    assert.equal(overridden.autoMode, true);

    // Switching adapter updates default executable instead of clinging to saved executable
    const switched = resolveRunConfig({ adapter: "claude-code" }, saved, { envPath: fakeBinDir });
    assert.equal(switched.executable, "claude");

    // PATH executable resolution & FFMPEG_PATH override
    assert.equal(resolveExecutable("codex", { envPath: fakeBinDir }), fakeCodex);
    assert.equal(getFfmpegBin({ FFMPEG_PATH: "/custom/ffmpeg" }), "/custom/ffmpeg");
    assert.equal(getFfmpegBin({}), "ffmpeg");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-5: run list and read-only run status inspect external runs without modifying files", () => {
  const tmp = makeTempDir("ss-iso-status-");
  const runsDir = path.join(tmp, "runs");
  const env = { ...process.env, SUPERSLIDE_RUNS_DIR: runsDir };
  try {
    const empty = runNode([CLI_PATH, "run", "list"], { env });
    assert.equal(empty.code, 0);
    assert.match(empty.stdout, /No isolated runs found/);
    assert.equal(fs.existsSync(runsDir), false);

    const runA = path.join(runsDir, "alpha-20261210-010000-aaaa");
    const runB = path.join(runsDir, "beta-20261211-020000-bbbb");
    fs.mkdirSync(path.join(runA, "staged", "dist"), { recursive: true });
    fs.mkdirSync(path.join(runB, "staged", "dist"), { recursive: true });
    fs.writeFileSync(path.join(runA, "summary.json"), JSON.stringify({ slug: "alpha", status: "completed", startedAt: "2026-12-10T01:00:00Z" }));
    const summaryBPath = path.join(runB, "summary.json");
    fs.writeFileSync(path.join(runB, "staged", "dist", "beta.html"), "<html>ok</html>");
    fs.writeFileSync(
      summaryBPath,
      JSON.stringify({
        slug: "beta",
        title: "Beta Deck",
        status: "completed_critic_below_bar",
        stage4Passed: false,
        startedAt: "2026-12-11T02:00:00Z",
        config: { adapter: "antigravity", model: "m1", effort: "xhigh", autoMode: true },
        stage1Verdicts: [{ round: 1, pass: true }],
        stage4Verdicts: [
          { round: "r1", pass: false, visualMean: 7.186, narrativeMean: 8.52 },
          { round: "r2", pass: false, visualMean: 6.514, narrativeMean: 8.26 },
        ],
        a4Check: { pass: false, failures: ["craftWarns=1"] },
        copyBackGate: { allowed: false, reason: "Stage 4 paired blind critic gate did not pass" },
        steps: [{ stepId: "s1", elapsedSec: 120, usage: { inputTokens: 1000, outputTokens: 500, reasoningTokens: 200, cachedInputTokens: 300 } }],
      })
    );
    const beforeMtime = fs.statSync(summaryBPath).mtimeMs;

    const listed = listIsolatedRuns({ runsBaseDir: runsDir });
    assert.deepEqual(listed.map((r) => r.slug), ["beta", "alpha"]);

    const statusOut = formatRunStatus(runB);
    assert.match(statusOut, /r1:FAIL\(7\.19\/8\.52\)/);
    assert.match(statusOut, /r2:FAIL\(6\.51\/8\.26\)/);
    assert.match(statusOut, /A4 Gate:\s+FAIL \(craftWarns=1\)/);
    assert.match(statusOut, /BLOCKED/);
    assert.equal(fs.statSync(summaryBPath).mtimeMs, beforeMtime);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-6: adopt enforces gate checks, overwrite guard, --html-only preview, and --force without touching staged/", () => {
  const tmp = makeTempDir("ss-iso-adopt-");
  try {
    const fakeRepo = path.join(tmp, "repo");
    const runRoot = path.join(tmp, "run-1");
    fs.mkdirSync(fakeRepo, { recursive: true });
    const stagedDeck = path.join(runRoot, "staged", "decks", "demo");
    fs.mkdirSync(path.join(stagedDeck, ".superslide-verify"), { recursive: true });
    fs.mkdirSync(path.join(runRoot, "staged", "dist"), { recursive: true });
    fs.writeFileSync(path.join(stagedDeck, "index.js"), "export default 1;\n");
    fs.writeFileSync(path.join(stagedDeck, ".superslide-verify", "frame.png"), "png");
    fs.writeFileSync(path.join(runRoot, "staged", "dist", "demo.html"), "<html>v1</html>");

    // Below-bar run
    fs.writeFileSync(
      path.join(runRoot, "summary.json"),
      JSON.stringify({ slug: "demo", stage4Passed: false, a4Check: { pass: false, failures: ["craftWarns=2"] } })
    );
    assert.throws(() => adoptIsolatedRun(runRoot, { repoRoot: fakeRepo }), /Refusing to adopt/);
    assert.equal(fs.existsSync(path.join(fakeRepo, "decks", "demo")), false);
    assert.equal(fs.existsSync(path.join(fakeRepo, "dist", "demo.html")), false);

    // Mutually exclusive --html-only + --force rejected
    assert.throws(() => adoptIsolatedRun(runRoot, { htmlOnly: true, force: true, repoRoot: fakeRepo }), /Cannot combine --html-only with --force/);

    // --html-only preview copies only dist/demo.html
    const preview = adoptIsolatedRun(runRoot, { htmlOnly: true, repoRoot: fakeRepo });
    assert.equal(preview.mode, "html-only");
    assert.ok(preview.warning);
    assert.equal(fs.existsSync(path.join(fakeRepo, "dist", "demo.html")), true);
    assert.equal(fs.existsSync(path.join(fakeRepo, "decks", "demo")), false);

    // Verified run succeeds cleanly and omits .superslide-verify/
    fs.writeFileSync(
      path.join(runRoot, "summary.json"),
      JSON.stringify({ slug: "demo", stage4Passed: true, a4Check: { pass: true, failures: [] } })
    );
    const verified = adoptIsolatedRun(runRoot, { repoRoot: fakeRepo });
    assert.equal(verified.mode, "verified");
    assert.equal(verified.warning, null);
    assert.equal(fs.existsSync(path.join(fakeRepo, "decks", "demo", "index.js")), true);
    assert.equal(fs.existsSync(path.join(fakeRepo, "decks", "demo", ".superslide-verify")), false);

    // Refuses to overwrite existing decks/demo without --force
    assert.throws(() => adoptIsolatedRun(runRoot, { repoRoot: fakeRepo }), /Refusing to overwrite/);

    // --force replaces existing deck and overrides failed gate
    fs.writeFileSync(
      path.join(runRoot, "summary.json"),
      JSON.stringify({ slug: "demo", stage4Passed: false, a4Check: { pass: true, failures: [] } })
    );
    fs.writeFileSync(path.join(fakeRepo, "decks", "demo", "stale.js"), "old");
    const forced = adoptIsolatedRun(runRoot, { force: true, repoRoot: fakeRepo });
    assert.equal(forced.mode, "forced");
    assert.equal(fs.existsSync(path.join(fakeRepo, "decks", "demo", "stale.js")), false);
    assert.equal(fs.existsSync(path.join(runRoot, "staged", "decks", "demo", ".superslide-verify", "frame.png")), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-7 & AC-8: staging excludes orchestrator internals, matches filtered baseline verification, catches tampering, and blocks recursive run", async () => {
  const tmp = makeTempDir("ss-iso-stage-");
  try {
    const fakeRepo = path.join(tmp, "repo");
    const runRoot = path.join(tmp, "external-run");
    fs.mkdirSync(runRoot, { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "packages", "superslide"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "cli", "isolated"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "skills", "superslide-author", "references"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "skills", "other-skill"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "docs"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "decks", "historical"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "inbox"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, ".git"), { recursive: true });
    fs.mkdirSync(path.join(fakeRepo, "node_modules"), { recursive: true });

    fs.writeFileSync(path.join(fakeRepo, "package.json"), JSON.stringify({ name: "fake", type: "module" }));
    fs.writeFileSync(path.join(fakeRepo, "packages", "superslide", "index.js"), "export const v = 1;\n");
    for (const stub of ["bundle.js", "font-subset.js", "dev-server.js", "headless.js", "export.js", "oracle.js", "script-sheet.js", "theme.js"]) {
      fs.writeFileSync(
        path.join(fakeRepo, "cli", stub),
        "export const REPO_ROOT=''; export function buildSingleFileHtml(){} export function loadDeckConfig(){} export function buildDeckFontSubsets(){} export function extractDeckCharacters(){} export function detectSubsetBackend(){} export function startDevServer(){} export function runCapture(){} export function runVerify(){} export function runExport(){} export function runVerifyVideo(){} export function formatVideoOracleReport(){} export function extractStaticDeckScript(){} export function renderScriptSheetMarkdown(){} export function runThemeFromImage(){}\n"
      );
    }
    fs.copyFileSync(CLI_PATH, path.join(fakeRepo, "cli", "superslide.js"));
    fs.writeFileSync(path.join(fakeRepo, "cli", "isolated", "index.js"), "// secret critic prompt\n");
    fs.writeFileSync(path.join(fakeRepo, "skills", "superslide-author", "SKILL.md"), "# skill\n");
    fs.writeFileSync(path.join(fakeRepo, "skills", "superslide-author", "references", "narrative.md"), "# narrative\n");
    fs.writeFileSync(path.join(fakeRepo, "skills", "superslide-author", "references", "isolated-runner.md"), "# outer cli\n");
    fs.writeFileSync(path.join(fakeRepo, "skills", "other-skill", "SKILL.md"), "# extra\n");
    fs.writeFileSync(path.join(fakeRepo, "docs", "ARCHITECTURE.md"), "# arch\n");
    fs.writeFileSync(path.join(fakeRepo, "docs", "EXTRA.md"), "# extra doc\n");
    fs.writeFileSync(path.join(fakeRepo, "decks", "historical", "index.js"), "// do not copy\n");
    fs.writeFileSync(path.join(fakeRepo, "inbox", "ref.png"), "png");
    fs.writeFileSync(path.join(fakeRepo, ".git", "HEAD"), "ref: refs/heads/main\n");
    fs.symlinkSync("../packages/superslide", path.join(fakeRepo, "node_modules", "superslide"));

    const { stagedDir, hostInputDir, baseline } = await stageWorkspace(
      runRoot,
      { slug: "topic-a", title: "Topic A", prompt: "Explain A.", sources: { "facts.md": "Fact A." } },
      () => {},
      { repoRoot: fakeRepo }
    );
    assert.equal(isValidBaselineSnapshot(baseline), true);
    for (const forbidden of [
      "inbox",
      ".git",
      "cli/isolated",
      "skills/superslide-author/references/isolated-runner.md",
      "skills/other-skill",
      "docs/EXTRA.md",
    ]) {
      assert.equal(fs.existsSync(path.join(stagedDir, forbidden)), false, `staged must exclude ${forbidden}`);
    }
    assert.deepEqual(fs.readdirSync(path.join(stagedDir, "decks")), []);

    // Filtered baseline comparison against trusted repoRoot succeeds even with excluded files present in repoRoot
    const upgraded = await computeProtectedSnapshots(stagedDir, { repoRoot: fakeRepo, hostInputDir });
    assert.deepEqual(upgraded, baseline);

    // AC-8: recursive `superslide run` inside staged workspace fails cleanly with no stack trace
    const recRes = runNode([path.join(stagedDir, "cli", "superslide.js"), "run", "--slug", "x", "--prompt", "y"], { cwd: stagedDir });
    assert.equal(recRes.code, 1);
    assert.match(recRes.stderr, /disabled inside a staged sandbox/i);
    assert.equal(recRes.stderr.includes("ERR_MODULE_NOT_FOUND"), false);
    assert.equal(recRes.stderr.includes("    at "), false);

    // Tamper detection on protected file
    const targetFile = path.join(stagedDir, "packages", "superslide", "index.js");
    fs.writeFileSync(targetFile, "export const v = 999;\n");
    await assert.rejects(() => assertProtectedUnchanged(stagedDir, baseline, "tamper-test"), /integrity violation/);
    fs.writeFileSync(targetFile, "export const v = 1;\n");

    // Symlink redirect outside staged/packages/superslide rejected
    const outsidePkg = path.join(tmp, "evil-pkg");
    fs.mkdirSync(outsidePkg);
    fs.unlinkSync(path.join(stagedDir, "node_modules", "superslide"));
    fs.symlinkSync(outsidePkg, path.join(stagedDir, "node_modules", "superslide"));
    await assert.rejects(() => computeProtectedSnapshots(stagedDir), /resolves outside staged\/packages\/superslide/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-9: rejects runRoot/SUPERSLIDE_RUNS_DIR inside or ancestor of repo (including symlinks), tilde expansion, and runId traversal", () => {
  const tmp = makeTempDir("ss-iso-bounds-");
  try {
    const fakeRepo = path.join(tmp, "nested", "repo");
    const runsBase = path.join(tmp, "runs");
    fs.mkdirSync(fakeRepo, { recursive: true });
    fs.mkdirSync(runsBase, { recursive: true });
    const linkIntoRepo = path.join(tmp, "link-to-repo");
    fs.symlinkSync(fakeRepo, linkIntoRepo);

    assert.equal(getRunsBaseDir({ SUPERSLIDE_RUNS_DIR: "~/custom-runs" }), path.join(os.homedir(), "custom-runs"));
    assert.throws(() => assertOutsideRepo(path.join(fakeRepo, "sub"), fakeRepo), /disjoint from the repository root/);
    assert.throws(() => assertOutsideRepo(path.join(tmp, "nested"), fakeRepo), /disjoint from the repository root/);
    assert.throws(() => assertOutsideRepo(path.join(linkIntoRepo, "nested-new"), fakeRepo), /disjoint from the repository root/);
    assert.throws(() => createFreshRunRoot("demo", { runsBaseDir: path.join(fakeRepo, ".runs"), repoRoot: fakeRepo }), /disjoint from the repository root/);
    assert.throws(() => resolveRunRoot("../escape", { runsBaseDir: runsBase, repoRoot: fakeRepo, mustExist: false }), /traversal/);
    assert.throws(() => resolveRunRoot("foo/../../escape", { runsBaseDir: runsBase, repoRoot: fakeRepo, mustExist: false }), /traversal/);

    const created = createFreshRunRoot("demo", { runsBaseDir: runsBase, repoRoot: fakeRepo });
    assert.ok(created.startsWith(runsBase + path.sep));
    assert.equal(resolveRunRoot(path.basename(created), { runsBaseDir: runsBase, repoRoot: fakeRepo }), created);
    assert.equal(resolveRunRoot(created, { runsBaseDir: runsBase, repoRoot: fakeRepo }), created);

    // Subcommand argument & stage-range guards via CLI
    const env = { ...process.env, SUPERSLIDE_RUNS_DIR: runsBase };
    assert.notEqual(runNode([CLI_PATH, "run", "list", "extra"], { env }).code, 0);
    assert.notEqual(runNode([CLI_PATH, "run", "status", created, "extra"], { env }).code, 0);
    assert.notEqual(runNode([CLI_PATH, "run", "status", created, "--run-root", created], { env }).code, 0);

    fs.writeFileSync(path.join(created, "brief.json"), JSON.stringify({ slug: "demo", prompt: "hi" }));
    const badRange = runNode([CLI_PATH, "run", "resume", created, "--from", "stage4", "--stop-after", "stage2"], { env });
    assert.equal(badRange.code, 1);
    assert.match(badRange.stderr, /Invalid stage range/);
    const badStop = runNode([CLI_PATH, "run", "resume", created, "--stop-after", "stage4-fix"], { env });
    assert.equal(badStop.code, 1);
    assert.match(badStop.stderr, /does not accept "stage4-fix"/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-10: Stage 4 critic workspace omits scene-*-strip.png and contains zero .js files", () => {
  const tmp = makeTempDir("ss-iso-critic-");
  try {
    const hostInputDir = path.join(tmp, "input");
    const verifyDir = path.join(tmp, "verify");
    fs.mkdirSync(path.join(hostInputDir, "sources"), { recursive: true });
    fs.mkdirSync(verifyDir, { recursive: true });
    fs.writeFileSync(path.join(hostInputDir, "prompt.txt"), "prompt\n");
    fs.writeFileSync(path.join(hostInputDir, "sources", "facts.md"), "facts\n");
    const planPath = path.join(tmp, "plan.md");
    const craftDocPath = path.join(tmp, "craft.md");
    const narrativeDocPath = path.join(tmp, "narrative.md");
    fs.writeFileSync(planPath, "# plan\n");
    fs.writeFileSync(craftDocPath, "# craft\n");
    fs.writeFileSync(narrativeDocPath, "# narrative\n");
    for (const f of ["scene-01-a.png", "scene-01-a-evo.png", "scene-01-a-strip.png", "crop200-scene-01-a.png", "trans-01-a-to-b.png", "seam-01-a-to-b-strip.png"]) {
      fs.writeFileSync(path.join(verifyDir, f), "png");
    }
    fs.writeFileSync(path.join(verifyDir, "verify-report.json"), "{}");
    fs.writeFileSync(path.join(verifyDir, "script-sheet.md"), "# script");
    assert.equal(listVerifyPngs(verifyDir).some((p) => p.endsWith("scene-01-a-strip.png")), false);

    const { criticDocs, criticPngs } = prepareStage4CriticWorkspace({
      runRoot: tmp,
      criticLabel: "r1",
      hostInputDir,
      planPath,
      craftDocPath,
      narrativeDocPath,
      verifyDir,
    });
    assert.equal([...criticDocs, ...criticPngs].filter((f) => f.endsWith(".js")).length, 0);
    assert.equal(criticPngs.map((p) => path.basename(p)).includes("scene-01-a-strip.png"), false);
    assert.equal(criticPngs.map((p) => path.basename(p)).includes("seam-01-a-to-b-strip.png"), true);
    assert.equal(criticPngs.length, 5);

    fs.writeFileSync(path.join(hostInputDir, "sources", "leak.js"), "console.log(1);");
    assert.throws(
      () => prepareStage4CriticWorkspace({ runRoot: tmp, criticLabel: "r2", hostInputDir, planPath, craftDocPath, narrativeDocPath, verifyDir }),
      /Leaked JS files/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("AC-11: legacy scripts/run-isolated-deck.mjs re-exports all 18 original helpers", () => {
  const expected = [
    "assertDeckEditScope",
    "assertProtectedUnchanged",
    "buildFixClustersFromCritique",
    "buildSyntaxRetryPrompt",
    "canCopyBackToRepo",
    "checkJsFilesSyntax",
    "checkVerifyStrictA4",
    "computeProtectedSnapshots",
    "describeVerifyScopes",
    "diffDeckSnapshots",
    "evaluateStage4Verdict",
    "hashTreeWithSymlinks",
    "isValidBaselineSnapshot",
    "listVerifyPngs",
    "reconcileLegacyFixProgress",
    "repairJsSyntaxWithRetries",
    "resolveSceneFileMap",
    "snapshotDeckFiles",
  ];
  for (const name of expected) {
    assert.equal(typeof legacyShim[name], "function", `missing legacy export "${name}"`);
  }
});

test("routing, gates, and recovery: fix_groups, A2 confirm band, A4, copy-back, syntax retries, and legacy reconciliation", async () => {
  const tmp = makeTempDir("ss-iso-route-");
  try {
    const deck = path.join(tmp, "deck");
    const verify = path.join(deck, ".superslide-verify");
    fs.mkdirSync(path.join(deck, "scenes"), { recursive: true });
    fs.mkdirSync(verify, { recursive: true });
    fs.writeFileSync(path.join(deck, "scenes", "s1.js"), "export const s1 = { id: 'intro' };\n");
    fs.writeFileSync(path.join(deck, "scenes", "s2.js"), "export const s2 = { id: 'core' };\n");
    fs.writeFileSync(path.join(deck, "transitions.js"), "export const transitions = {};\n");
    fs.writeFileSync(
      path.join(deck, "index.js"),
      "import { s1 } from './scenes/s1.js';\nimport { s2 } from './scenes/s2.js';\nmountDeck({ scenes: [s1, s2] });\n"
    );
    for (const p of ["scene-01-intro.png", "scene-01-intro-evo.png", "crop200-scene-01-intro.png", "trans-01.png", "seam-01-strip.png"]) {
      fs.writeFileSync(path.join(verify, p), "png");
    }
    fs.writeFileSync(
      path.join(verify, "verify-report.json"),
      JSON.stringify({
        scenes: [
          { id: "intro", screenshot: "scene-01-intro.png", evo: "scene-01-intro-evo.png" },
          { id: "core", screenshot: "scene-02-core.png" },
        ],
        transitions: [{ from: "intro", to: "core", screenshot: "trans-01.png", seamStrip: "seam-01-strip.png" }],
      })
    );

    assert.equal(buildFixClustersFromCritique({}, deck, verify).missingSchema, true);
    const built = buildFixClustersFromCritique(
      {
        fix_groups: [
          { scope: "scene:intro", blocking: true, defect: "fix headline contrast", evidence_pngs: [] },
          { scope: "transition:intro → core", blocking: true, defect: "fix seam", evidence_pngs: ["trans-01.png"] },
          { scope: "scene:core", blocking: false, defect: "optional polish", evidence_pngs: [] },
          { scope: "scene:missing", blocking: true, defect: "bad scope", evidence_pngs: [] },
        ],
      },
      deck,
      verify
    );
    assert.equal(built.missingSchema, false);
    assert.deepEqual(built.unknownScopes, ["scene:missing"]);
    assert.equal(built.clusters.length, 2);
    assert.deepEqual(built.clusters[0].allowedFiles, ["scenes/s1.js"]);
    assert.equal(built.clusters[0].images.length, 3); // default PNG fallback
    assert.deepEqual(built.clusters[1].allowedFiles, ["transitions.js", "scenes/s1.js", "scenes/s2.js"]);
    assert.deepEqual(built.clusters[1].images.map((p) => path.basename(p)), ["trans-01.png"]);

    // Stage 4 verdict A2 confirm band
    const makeVerdict = (v) => ({
      verdict: "PASS",
      visual: { vetoes: [], axes: { a: v, b: v, c: v, d: v, e: v, f: v, g: v } },
      narrative: { vetoes: [], axes: { a: 8.5, b: 8.5, c: 8.5, d: 8.5, e: 8.5 } },
    });
    assert.equal(evaluateStage4Verdict(makeVerdict(8.3)).needsConfirm, true);
    assert.equal(evaluateStage4Verdict(makeVerdict(8.5)).needsConfirm, false);
    assert.equal(evaluateStage4Verdict(makeVerdict(7.9)).pass, false);

    // A4 and copy-back gates
    assert.equal(
      checkVerifyStrictA4({
        proc: { ok: true },
        info: { exists: true, passed: true, errors: [], craftWarnings: ["w"], canvasTextureCount: 9, report: { continuity: { status: "WARN", boundaries: [{ from: "a", to: "b", seamInDiff: 0.2 }] } } },
      }).pass,
      false
    );
    assert.equal(canCopyBackToRepo({ stage4Passed: true, a4Passed: false }).allowed, false);
    assert.equal(canCopyBackToRepo({ stage4Passed: true, a4Passed: true }).allowed, true);
    assert.equal(canCopyBackToRepo({ stage4Passed: true, a4Passed: true, noCopyBack: true }).allowed, false);
    assert.equal(canCopyBackToRepo({ stage4Passed: false, a4Passed: false, forceCopyBack: true }).allowed, true);

    // Edit scope & syntax retry
    assert.throws(() => assertDeckEditScope({ "scenes/s1.js": "1" }, { "scenes/s1.js": "1", "scenes/s2.js": "2" }, ["scenes/s1.js"], "t"), /Edit scope violation/);
    fs.writeFileSync(path.join(deck, "scenes", "s1.js"), "const x: 1;\n");
    assert.deepEqual((await checkJsFilesSyntax(deck, ["scenes/s1.js", "scenes/s2.js"], tmp)).map((f) => f.rel), ["scenes/s1.js"]);
    const syn = await repairJsSyntaxWithRetries({
      deckDir: deck,
      stagedDir: tmp,
      stepId: "04-stage4-fix-r2-scene-intro",
      candidateRelFiles: ["scenes/s1.js", "scenes/s2.js"],
      maxSyntaxRetries: 2,
      invokeRetry: async ({ attempt, failingRels }) => {
        assert.deepEqual(failingRels, ["scenes/s1.js"]);
        fs.writeFileSync(path.join(deck, "scenes", "s1.js"), attempt === 1 ? "const x = 1; const y: 2;\n" : "const x = 1; const y = 2;\n");
        return { modelTurns: 1, usage: { inputTokens: 5000 } };
      },
    });
    assert.equal(syn.retriesUsed, 2);
    assert.equal(syn.retryInputTokens, 10000);

    // Legacy reconciliation: shared broken file attributed to latest touching cluster; scope violation refused
    const rec = reconcileLegacyFixProgress({
      summary: {
        steps: [
          { stepId: "04-stage4-critic-r1", status: "completed" },
          { stepId: "04-stage4-fix-r2-scene-s1", status: "completed", modelTurns: 5, usage: { inputTokens: 10000 } },
          { stepId: "04-stage4-fix-r2-trans-12", status: "completed", modelTurns: 4, usage: { inputTokens: 20000 } },
        ],
      },
      clusters: [
        { id: "scene-s1", scope: "scene:intro", allowedFiles: ["scenes/s1.js"], images: [] },
        { id: "trans-12", scope: "transition:intro->core", allowedFiles: ["transitions.js", "scenes/s1.js", "scenes/s2.js"], images: [] },
      ],
      fixTag: "r2",
      critiqueRound: "r1",
      syntaxErrorsByFile: new Map([["scenes/s1.js", "SyntaxError"]]),
      priorError: "Syntax error in scenes/s1.js after 04-stage4-fix-r2-trans-12",
    });
    assert.deepEqual(Object.keys(rec.completed), ["scene-s1"]);
    assert.deepEqual(rec.pendingSyntax["trans-12"].failingFiles, ["scenes/s1.js"]);
    assert.throws(
      () =>
        reconcileLegacyFixProgress({
          summary: { steps: [{ stepId: "04-stage4-critic-r1", status: "completed" }, { stepId: "04-stage4-fix-r2-scene-s1", status: "completed" }] },
          clusters: [{ id: "scene-s1", scope: "scene:intro", allowedFiles: ["scenes/s1.js"], images: [] }],
          fixTag: "r2",
          critiqueRound: "r1",
          priorError: "Edit scope violation after 04-stage4-fix-r2-scene-s1",
        }),
      /Cannot resume legacy fix progress/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
