#!/usr/bin/env node
/**
 * Isolated end-to-end SuperSlide workflow runner powered by `js-agent-runtime`.
 *
 * Isolates:
 *   - Author runs inside `<runRoot>/staged/` (NO historical `decks/`, NO `inbox/`, NO `.git/`).
 *   - Engine, CLI, skill docs, and frozen `input/` are hashed via `snapshotDirectory()` before and
 *     after every Author turn to assert zero tampering.
 *   - Stage 1 Critic runs in `<runRoot>/critic-s1-rN/` (`read-only`) with ONLY the verbatim user
 *     request, frozen sources, `plan.md`, and `narrative.md`.
 *   - Stage 4 Critic runs in `<runRoot>/critic-s4-rN/` (`read-only`) with zero `.js` files — ONLY
 *     `plan.md`, `script-sheet.md`, `verify-report.json`, screenshots/evos/seam strips/200% crops,
 *     `craft.md`, and `narrative.md`.
 *   - Host Node executes `superslide verify --gpu --strict` and `superslide build --thumbs --gpu`
 *     directly so headless Chrome uses native GPU outside CLI shell sandboxes.
 *
 * Usage:
 *   node scripts/run-isolated-deck.mjs --brief path/to/brief.json [--auto | --pause-after-stage1]
 *   node scripts/run-isolated-deck.mjs --run-root /tmp/ss-iso-... --from stage2 [--decision "..."]
 */

import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { plan, probe, run, snapshotDirectory } from "js-agent-runtime";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = fs.realpathSync(path.resolve(__dirname, ".."));

const BOOLEAN_FLAGS = new Set([
  "auto",
  "pause-after-stage1",
  "no-copy-back",
  "force-copy-back",
  "no-resume-fix-clusters",
  "help",
]);

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith("--")) continue;
    const eq = tok.indexOf("=");
    if (eq > 0) {
      flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      continue;
    }
    const key = tok.slice(2);
    const next = argv[i + 1];
    if (!BOOLEAN_FLAGS.has(key) && next && !next.startsWith("--")) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

function nowIso() {
  return new Date().toISOString();
}

function makeLogger(logPath) {
  return (msg) => {
    const line = `[${nowIso()}] ${msg}`;
    console.log(line);
    fs.appendFileSync(logPath, line + "\n", "utf8");
  };
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function copyTreeClean(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true });
}

function cloneNodeModules(src, dst, log) {
  if (fs.existsSync(dst)) return;
  if (process.platform === "darwin") {
    try {
      execFileSync("cp", ["-cR", src, dst], { stdio: "pipe" });
      log("Cloned node_modules via APFS copy-on-write (cp -cR).");
      return;
    } catch {
      fs.rmSync(dst, { recursive: true, force: true });
      log("APFS clone unavailable; falling back to fs.cpSync for node_modules.");
    }
  }
  fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true });
}

function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

export function listVerifyPngs(verifyDir) {
  return listFilesRecursive(verifyDir).filter(
    (f) => f.endsWith(".png") && !/^scene-.*-strip\.png$/i.test(path.basename(f))
  );
}

export function hashTreeWithSymlinks(rootDir) {
  const hash = crypto.createHash("sha256");
  let files = 0;
  let symlinks = 0;
  function walk(dir, relPrefix) {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        symlinks++;
        const target = fs.readlinkSync(full);
        hash.update(`L\0${rel}\0${target}\0`);
      } else if (entry.isDirectory()) {
        hash.update(`D\0${rel}\0`);
        walk(full, rel);
      } else if (entry.isFile()) {
        files++;
        const digest = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
        hash.update(`F\0${rel}\0${digest}\0`);
      } else {
        hash.update(`O\0${rel}\0`);
      }
    }
  }
  walk(rootDir, "");
  return { files, symlinks, sha256: hash.digest("hex") };
}

export async function computeProtectedSnapshots(stagedDir, { repoRoot = null, hostInputDir = null } = {}) {
  const targets = ["packages", "cli", "skills", "input", "docs"];
  const snaps = {};
  for (const rel of targets) {
    const full = path.join(stagedDir, rel);
    if (fs.existsSync(full)) {
      const snap = await snapshotDirectory(full);
      if (typeof snap?.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(snap.sha256)) {
        throw new Error(`Invalid snapshot digest for "${rel}"`);
      }
      snaps[rel] = JSON.stringify(snap);
    }
  }
  const nmDir = path.join(stagedDir, "node_modules");
  if (fs.existsSync(nmDir)) {
    const nmHash = hashTreeWithSymlinks(nmDir);
    const ssLink = path.join(nmDir, "superslide");
    let superslideResolvedInside = null;
    if (fs.existsSync(ssLink) || (() => { try { fs.lstatSync(ssLink); return true; } catch { return false; } })()) {
      const rawTarget = fs.lstatSync(ssLink).isSymbolicLink() ? fs.readlinkSync(ssLink) : null;
      const resolved = fs.realpathSync(ssLink);
      const expected = fs.realpathSync(path.join(stagedDir, "packages", "superslide"));
      superslideResolvedInside = { rawTarget, matchesStagedPackage: resolved === expected };
      if (!superslideResolvedInside.matchesStagedPackage) {
        throw new Error(`node_modules/superslide resolves outside staged/packages/superslide: ${resolved}`);
      }
    }
    snaps["node_modules"] = JSON.stringify({ ...nmHash, superslide: superslideResolvedInside });
  }
  snaps["package.json"] = fs.readFileSync(path.join(stagedDir, "package.json"), "utf8");
  if (repoRoot) {
    for (const [rel, refDir] of [
      ["packages", path.join(repoRoot, "packages")],
      ["cli", path.join(repoRoot, "cli")],
      ["skills", path.join(repoRoot, "skills")],
      ["docs", path.join(repoRoot, "docs")],
      ...(hostInputDir ? [["input", hostInputDir]] : []),
    ]) {
      if (fs.existsSync(refDir) && snaps[rel]) {
        const refSnap = await snapshotDirectory(refDir);
        const stagedSha = JSON.parse(snaps[rel]).sha256;
        if (stagedSha !== refSnap.sha256) {
          throw new Error(`Cannot upgrade baseline: staged "${rel}" already differs from trusted source "${refDir}"`);
        }
      }
    }
    const repoNm = path.join(repoRoot, "node_modules");
    if (fs.existsSync(repoNm) && fs.existsSync(nmDir)) {
      const stagedNmSha = JSON.parse(snaps["node_modules"]).sha256;
      const repoNmSha = hashTreeWithSymlinks(repoNm).sha256;
      if (stagedNmSha !== repoNmSha) {
        throw new Error(`Cannot upgrade baseline: staged "node_modules" already differs from repo "${repoNm}"`);
      }
    }
    const repoPkg = fs.readFileSync(path.join(repoRoot, "package.json"), "utf8");
    if (snaps["package.json"] !== repoPkg) {
      throw new Error(`Cannot upgrade baseline: staged "package.json" already differs from repo`);
    }
  }
  return snaps;
}

export function isValidBaselineSnapshot(baseline) {
  if (!baseline || typeof baseline !== "object") return false;
  for (const rel of ["packages", "cli", "skills", "input", "docs", "node_modules"]) {
    if (typeof baseline[rel] !== "string") return false;
    try {
      const parsed = JSON.parse(baseline[rel]);
      if (typeof parsed?.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(parsed.sha256)) return false;
    } catch {
      return false;
    }
  }
  return typeof baseline["package.json"] === "string" && baseline["package.json"].length > 0;
}

export async function assertProtectedUnchanged(stagedDir, baseline, label) {
  const current = await computeProtectedSnapshots(stagedDir);
  const allKeys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const k of allKeys) {
    if (current[k] !== baseline[k]) {
      throw new Error(`Isolation integrity violation after ${label}: "${k}" was modified inside staged workspace!`);
    }
  }
}

export function snapshotDeckFiles(deckDir) {
  const map = {};
  for (const full of listFilesRecursive(deckDir)) {
    const rel = path.relative(deckDir, full).split(path.sep).join("/");
    if (rel === ".superslide-verify" || rel.startsWith(".superslide-verify/")) continue;
    map[rel] = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
  }
  return map;
}

export function diffDeckSnapshots(before, after) {
  const changed = [];
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const rel of [...allKeys].sort()) {
    if (before[rel] !== after[rel]) {
      const kind = !(rel in before) ? "added" : !(rel in after) ? "deleted" : "modified";
      changed.push({ rel, kind });
    }
  }
  return changed;
}

export function assertDeckEditScope(before, after, allowedRelFiles, label) {
  const allowed = new Set(allowedRelFiles.map((f) => f.replace(/^\.\//, "").split(path.sep).join("/")));
  const changed = diffDeckSnapshots(before, after);
  const violations = changed.filter((c) => !allowed.has(c.rel));
  if (violations.length > 0) {
    throw new Error(
      `Edit scope violation after ${label}: disallowed file change(s): ${violations.map((v) => `${v.kind}:${v.rel}`).join(", ")} (allowed: ${[...allowed].join(", ")})`
    );
  }
  return changed;
}

export async function checkJsFilesSyntax(deckDir, relFiles, stagedDir, runCmd = runHostCommand) {
  const unique = [...new Set((relFiles || []).map((f) => f.replace(/^\.\//, "").split(path.sep).join("/")))].filter((f) => f.endsWith(".js")).sort();
  const failures = [];
  for (const rel of unique) {
    const absPath = path.join(deckDir, rel);
    if (!fs.existsSync(absPath)) continue;
    const res = await runCmd(process.execPath, ["--check", absPath], { cwd: stagedDir, timeoutMs: 30_000 });
    if (!res.ok) {
      failures.push({ rel, absPath, stderr: String(res.stderr || res.stdout || "Syntax check failed").trim() });
    }
  }
  return failures;
}

export function buildSyntaxRetryPrompt({ deckDir, stepId, attempt, maxAttempts, failures }) {
  const rels = failures.map((f) => f.rel);
  const diagnostics = failures.flatMap((f) => [
    `### ${f.rel}`,
    "```text",
    f.stderr.slice(0, 2000),
    "```",
  ]);
  return [
    `Host \`node --check\` reported JavaScript syntax error(s) after **\`${stepId}\`** (syntax retry ${attempt}/${maxAttempts}).`,
    ``,
    `Strict scope contract (enforced mechanically by the host immediately after your turn):`,
    `1. You may edit **ONLY** these failing file(s):`,
    ...rels.map((f) => `   - ${path.join(deckDir, f)}`),
    `   Any modification to any other file will abort the run.`,
    `2. Fix **ONLY** JavaScript syntax errors so \`node --check\` passes. Do NOT alter visual layout, shaders, logic semantics, Layer 1A facts, or unrelated lines.`,
    `3. Because \`node --check\` reports only the first \`SyntaxError\` per file, inspect nearby / recently edited code in the same file for any repeated identical syntax typos (e.g., \`obj.prop: val;\` instead of \`obj.prop = val;\`) and fix them in this same pass.`,
    `4. **Do NOT run \`node\` or \`git\`** (sandbox blocks \`node\` and there is no git repo). Stay lean: read only the reported line ranges, apply minimal \`edit_file\` fixes, and finish immediately.`,
    ``,
    `Exact host \`node --check\` output:`,
    ...diagnostics,
  ].join("\n");
}

export async function repairJsSyntaxWithRetries({
  deckDir,
  stagedDir,
  stepId,
  candidateRelFiles,
  maxSyntaxRetries = 2,
  startingAttempt = 0,
  runSyntaxCheck = (rels) => checkJsFilesSyntax(deckDir, rels, stagedDir),
  invokeRetry,
  assertProtected = async () => {},
  onAttemptUpdate = () => {},
  log = () => {},
}) {
  let failures = await runSyntaxCheck(candidateRelFiles);
  let retriesUsed = 0;
  let retryInputTokens = 0;
  let retryTurns = 0;
  const touchedFiles = new Set();

  for (let i = 1; i <= maxSyntaxRetries && failures.length > 0; i++) {
    const attempt = startingAttempt + i;
    const maxAttempts = startingAttempt + maxSyntaxRetries;
    const failingRels = failures.map((f) => f.rel);
    const retryStepId = `${stepId}-syntax-r${attempt}`;
    log(`[${stepId}] Host node --check failed for [${failingRels.join(", ")}]; running scoped syntax retry ${i}/${maxSyntaxRetries} (${retryStepId})...`);

    const beforeRetry = snapshotDeckFiles(deckDir);
    const prompt = buildSyntaxRetryPrompt({ deckDir, stepId, attempt, maxAttempts, failures });
    const record = await invokeRetry({ stepId: retryStepId, prompt, failingRels, attempt, failures });
    await assertProtected(retryStepId);
    const afterRetry = snapshotDeckFiles(deckDir);
    const retryChanged = assertDeckEditScope(beforeRetry, afterRetry, failingRels, retryStepId);
    for (const c of retryChanged) touchedFiles.add(c.rel);

    retriesUsed++;
    const stepIn = record?.usage?.inputTokens ?? 0;
    const stepTurns = record?.modelTurns ?? 0;
    retryInputTokens += stepIn;
    retryTurns += stepTurns;

    failures = await runSyntaxCheck([...new Set([...candidateRelFiles, ...failingRels])]);
    onAttemptUpdate({
      retryStepId,
      attempt,
      stepInputTokens: stepIn,
      stepTurns,
      touchedFiles: [...touchedFiles],
      remainingFailingFiles: failures.map((f) => f.rel),
    });
  }

  if (failures.length > 0) {
    const detail = failures.map((f) => `${f.rel}:\n${f.stderr}`).join("\n\n");
    throw new Error(`Syntax error in ${failures.map((f) => f.rel).join(", ")} after ${stepId} (after ${retriesUsed} syntax retr${retriesUsed === 1 ? "y" : "ies"}):\n${detail}`);
  }

  return { retriesUsed, retryInputTokens, retryTurns, touchedFiles: [...touchedFiles] };
}

export function reconcileLegacyFixProgress({
  summary,
  clusters,
  fixTag,
  critiqueRound,
  syntaxErrorsByFile = new Map(),
  priorError = "",
}) {
  const empty = { critiqueRound: String(critiqueRound || ""), completed: {}, pendingSyntax: {} };
  const steps = Array.isArray(summary?.steps) ? summary.steps : [];
  const criticStepId = `04-stage4-critic-${critiqueRound}`;
  let criticIdx = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]?.stepId === criticStepId) {
      criticIdx = i;
      break;
    }
  }
  if (criticIdx < 0) return empty;

  const afterCritic = steps.slice(criticIdx + 1);
  const matched = [];
  for (const cluster of clusters) {
    const stepId = `04-stage4-fix-${fixTag}-${cluster.id}`;
    if (
      priorError.includes(stepId) &&
      (priorError.includes("Edit scope violation") || /protected|tamper/i.test(priorError))
    ) {
      throw new Error(`Cannot resume legacy fix progress for "${stepId}" after prior integrity/scope failure: ${priorError}`);
    }
    let lastMainIdx = -1;
    for (let i = 0; i < afterCritic.length; i++) {
      if (afterCritic[i]?.stepId === stepId && afterCritic[i]?.status === "completed") {
        lastMainIdx = i;
      }
    }
    if (lastMainIdx < 0) continue;
    const retrySteps = afterCritic
      .slice(lastMainIdx + 1)
      .filter((st) => typeof st?.stepId === "string" && st.stepId.startsWith(`${stepId}-syntax-r`) && st.status === "completed");
    matched.push({ cluster, stepId, lastMainIdx, mainStep: afterCritic[lastMainIdx], retrySteps });
  }
  if (!matched.length) return empty;

  // Attribute any currently syntax-broken JS file to the latest completed cluster permitted to edit it.
  const brokenOwnerByFile = new Map();
  for (const rel of syntaxErrorsByFile.keys()) {
    let owner = null;
    for (const m of matched) {
      if (m.cluster.allowedFiles.includes(rel)) {
        if (!owner || m.lastMainIdx > owner.lastMainIdx) owner = m;
      }
    }
    if (owner) brokenOwnerByFile.set(rel, owner.cluster.id);
  }

  const maxMainIdx = Math.max(...matched.map((m) => m.lastMainIdx));
  const completed = {};
  const pendingSyntax = {};
  for (const m of matched) {
    const ownedBroken = m.cluster.allowedFiles.filter(
      (f) => f.endsWith(".js") && brokenOwnerByFile.get(f) === m.cluster.id
    );
    const totalIn =
      (m.mainStep.usage?.inputTokens ?? 0) +
      m.retrySteps.reduce((acc, st) => acc + (st.usage?.inputTokens ?? 0), 0);
    const totalTurns =
      (m.mainStep.modelTurns ?? 0) +
      m.retrySteps.reduce((acc, st) => acc + (st.modelTurns ?? 0), 0);
    const syntaxRetries = m.retrySteps.length;
    if (ownedBroken.length > 0) {
      pendingSyntax[m.cluster.id] = {
        stepId: m.stepId,
        cluster: m.cluster.id,
        scope: m.cluster.scope,
        changed: [...m.cluster.allowedFiles],
        failingFiles: ownedBroken,
        imageCount: (m.cluster.images || []).length,
        modelTurns: totalTurns,
        inputTokens: totalIn,
        syntaxRetries,
        inferredFromSteps: true,
        updatedAt: nowIso(),
      };
      continue;
    }
    // If this was the final step before an unexplained post-step failure, leave it uncompleted so it re-runs.
    if (m.lastMainIdx === maxMainIdx && priorError.includes(`after ${m.stepId}`)) {
      continue;
    }
    completed[m.cluster.id] = {
      stepId: m.stepId,
      cluster: m.cluster.id,
      scope: m.cluster.scope,
      changed: [...m.cluster.allowedFiles],
      imageCount: (m.cluster.images || []).length,
      modelTurns: totalTurns,
      inputTokens: totalIn,
      syntaxRetries,
      inferredFromSteps: true,
      completedAt: nowIso(),
    };
  }
  return { critiqueRound: String(critiqueRound || ""), completed, pendingSyntax };
}

function extractLastJsonBlock(text) {
  const raw = String(text || "");
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  const candidates = [];
  for (const m of raw.matchAll(fenceRe)) {
    candidates.push(m[1].trim());
  }
  for (let i = candidates.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(candidates[i]);
    } catch {
      // keep searching earlier fenced blocks
    }
  }
  // Fallback: try parsing the last brace-delimited object in the response
  const lastClose = raw.lastIndexOf("}");
  if (lastClose > 0) {
    for (let start = raw.indexOf("{"); start >= 0 && start < lastClose; start = raw.indexOf("{", start + 1)) {
      try {
        return JSON.parse(raw.slice(start, lastClose + 1));
      } catch {
        // continue
      }
    }
  }
  return null;
}

function runHostCommand(cmd, args, { cwd, timeoutMs = 10 * 60_000, logFile = null } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 4000).unref();
    }, timeoutMs);
    timer.unref();
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (logFile) {
        fs.writeFileSync(logFile, `CMD: ${cmd} ${args.join(" ")}\nCODE: ${code} SIGNAL: ${signal} TIMED_OUT: ${timedOut}\n\n--- STDOUT ---\n${stdout}\n\n--- STDERR ---\n${stderr}\n`, "utf8");
      }
      resolve({
        ok: !timedOut && code === 0,
        code,
        signal,
        timedOut,
        elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1)),
        stdout,
        stderr,
      });
    });
  });
}

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function generateZoomCrops(verifyDir, log) {
  if (!hasFfmpeg() || !fs.existsSync(verifyDir)) return [];
  const scenePngs = fs
    .readdirSync(verifyDir)
    .filter((f) => /^scene-\d+.*\.png$/i.test(f) && !/-evo\.png$/i.test(f) && !/-strip\.png$/i.test(f))
    .sort();
  const created = [];
  for (const file of scenePngs) {
    const src = path.join(verifyDir, file);
    const outName = `crop200-${file}`;
    const dst = path.join(verifyDir, outName);
    try {
      // 200% nearest-neighbor zoomed center crop for anti-aliasing / typography / silhouette inspection
      execFileSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", src, "-vf", "crop=iw/2:ih/2:iw/4:ih/4,scale=iw*2:ih*2:flags=neighbor", dst],
        { stdio: "pipe" }
      );
      created.push(dst);
    } catch (err) {
      log(`WARN: failed 200% crop for ${file}: ${err.message}`);
    }
  }
  return created;
}

function summarizeVerifyReport(verifyDir) {
  const reportPath = path.join(verifyDir, "verify-report.json");
  if (!fs.existsSync(reportPath)) {
    return { exists: false, passed: false, summary: "verify-report.json missing", craftWarnings: [], contWarnings: [], legibilityIssues: [], narrativeWarnings: [], rhythmWarnings: [], errors: ["verify-report.json missing"], canvasTextureCount: 0 };
  }
  const r = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  const legibilityIssues = [];
  for (const sc of r.scenes || []) {
    for (const iss of sc.legibility?.issues || []) {
      legibilityIssues.push(`${sc.id} [${iss.level}] ${iss.code}: "${iss.text}" — ${iss.detail}`);
    }
  }
  const craftWarnings = r.craft?.warnings || [];
  const contIssues = (r.continuity?.issues || []).map((i) => `${i.boundary} (${i.transition}) [${i.level}] ${i.code}: ${i.detail}`);
  const narrativeWarnings = r.narrative?.warnings || [];
  const rhythmWarnings = r.rhythm?.warnings || [];
  const errors = r.errors || [];
  const canvasTextureCount = r.canvasTextureCount ?? 0;
  const summary = [
    `passed=${r.passed}`,
    `scenes=${(r.scenes || []).length}`,
    `errors=${errors.length}`,
    `legibility=${r.legibility?.status}(fail=${r.legibility?.failCount ?? 0},warn=${r.legibility?.warnCount ?? 0})`,
    `craftWarns=${craftWarnings.length}`,
    `continuity=${r.continuity?.status ?? "n/a"}(avg=${r.continuity?.avgScore ?? "n/a"},fail=${r.continuity?.failCount ?? 0},warn=${r.continuity?.warnCount ?? 0})`,
    `rhythm=${r.rhythm?.status ?? "n/a"}(cv=${r.rhythm?.beatCv ?? "n/a"})`,
    `narrative=${r.narrative?.status ?? "n/a"}`,
    `canvasTex=${canvasTextureCount}`,
  ].join(" | ");
  return {
    exists: true,
    passed: Boolean(r.passed),
    report: r,
    summary,
    errors,
    legibilityIssues,
    craftWarnings,
    contIssues,
    narrativeWarnings,
    rhythmWarnings,
    canvasTextureCount,
  };
}

function buildTarget({ name, adapter, executable, permission, auth, model, effort }) {
  const backend = { auth, model };
  if (effort && (adapter === "antigravity" || adapter === "codex" || (adapter === "claude-code" && auth === "api-key"))) {
    backend.reasoningEffort = effort;
  }
  return {
    name,
    harness: { adapter, executable, permission },
    backend,
  };
}

function nextUniqueSubdir(parent, baseName) {
  let candidate = path.join(parent, baseName);
  let idx = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(parent, `${baseName}-try${idx}`);
    idx++;
  }
  return candidate;
}

async function invokeAgentStep({
  stepId,
  workspace,
  prompt,
  target,
  timeoutMs,
  runRoot,
  summary,
  log,
  probedSet,
}) {
  const runsDir = ensureDir(path.join(runRoot, "runs"));
  const statesDir = ensureDir(path.join(runRoot, "states"));
  const runDir = nextUniqueSubdir(runsDir, stepId);
  const stateDir = nextUniqueSubdir(statesDir, stepId);
  const runId = `${path.basename(runDir)}-${Date.now()}`;

  const execution = plan({
    runId,
    workspace,
    prompt,
    target,
    timeoutMs,
    maxOutputBytes: 67_108_864,
    terminationGraceMs: 5_000,
    stateDir,
  });

  const probeKey = `${target.name}:${target.harness.adapter}:${target.harness.permission}:${target.backend.auth}:${target.backend.model}`;
  if (!probedSet.has(probeKey)) {
    log(`[${stepId}] Probing target "${target.name}" (${target.harness.adapter}/${target.harness.permission}/${target.backend.model})...`);
    const readiness = await probe(execution, { checkExecutable: true, checkLogin: true });
    log(`[${stepId}] Probe ok=${readiness.ok}: ${JSON.stringify(readiness.checks.map((c) => ({ id: c.id, status: c.status, message: c.message })))}`);
    if (!readiness.ok) {
      throw new Error(`Probe failed for target "${target.name}": ${JSON.stringify(readiness.checks)}`);
    }
    probedSet.add(probeKey);
  }

  let toolCalls = 0;
  let lastToolLog = Date.now();
  const completedResponseSteps = new Set();
  const started = Date.now();
  log(`[${stepId}] Starting (${target.harness.permission}, model=${target.backend.model}, timeout=${Math.round(timeoutMs / 1000)}s, workspace=${workspace})...`);

  const result = await run(execution, {
    runDir,
    resolveCredential: (ref) => process.env[ref],
    onEvent(ev) {
      if (ev.type === "raw") {
        const raw = ev.data;
        if (
          raw?.event === "step_update" &&
          raw.step_update?.step_type === "agent_response" &&
          raw.step_update?.state === "DONE"
        ) {
          completedResponseSteps.add(raw.step_update.step_index ?? completedResponseSteps.size);
        }
      }
      if (ev.type === "tool") {
        toolCalls++;
        const now = Date.now();
        if (toolCalls <= 3 || toolCalls % 10 === 0 || now - lastToolLog >= 60_000) {
          lastToolLog = now;
          const elapsed = ((now - started) / 1000).toFixed(0);
          log(`[${stepId}] ... ${elapsed}s elapsed, ${completedResponseSteps.size} turns, ${toolCalls} tool events (latest: ${ev.data?.toolName || "tool"})`);
        }
      }
    },
  });

  const elapsedSec = Number(((Date.now() - started) / 1000).toFixed(1));
  const modelTurns = completedResponseSteps.size;
  const record = {
    stepId,
    runId,
    runDir,
    permission: target.harness.permission,
    requestedModel: target.backend.model,
    responseModel: result.responseModel ?? null,
    sessionId: result.sessionId ?? null,
    status: result.status,
    elapsedSec,
    modelTurns,
    toolCalls,
    usage: result.usage ?? null,
    error: result.error ?? null,
  };
  summary.steps.push(record);
  fs.writeFileSync(path.join(runRoot, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(runDir, "response.md"), String(result.text || ""), "utf8");

  log(
    `[${stepId}] Finished status=${result.status} elapsed=${elapsedSec}s turns=${modelTurns} tools=${toolCalls} model=${result.responseModel ?? "?"} tokens=${result.usage ? `${result.usage.inputTokens}in/${result.usage.outputTokens}out(think=${result.usage.reasoningTokens ?? "?"},cache=${result.usage.cachedInputTokens ?? "?"})` : "n/a"}`
  );
  if (result.status !== "completed") {
    log(`[${stepId}] ERROR: ${JSON.stringify(result.error)}`);
    throw new Error(`Step "${stepId}" ended with status=${result.status}: ${JSON.stringify(result.error)}`);
  }
  return { result, record, runDir };
}

function evaluateStage1Verdict(parsed) {
  if (!parsed || typeof parsed !== "object") {
    return { pass: false, reason: "Critic response did not include a parseable JSON verdict block.", failedKeys: ["parse"] };
  }
  const required = [
    "grounded_and_sourced",
    "causal_and_non_shufflable",
    "mode_appropriate_copy",
    "visual_proof_and_divergence",
    "unlocked_scope_discipline",
  ];
  const checks = parsed.checks || {};
  const failedKeys = [];
  for (const k of required) {
    const st = String(checks[k]?.status || "").toUpperCase();
    if (st !== "PASS") failedKeys.push(k);
  }
  const pass = failedKeys.length === 0 && String(parsed.verdict || "").toUpperCase() === "PASS";
  return {
    pass,
    failedKeys,
    reason: pass ? "All 5 binary Stage 1 criteria PASSED." : `Failed: ${failedKeys.join(", ") || "verdict!=PASS"}`,
  };
}

export function evaluateStage4Verdict(parsed, { minVisualMean = 8.2, minNarrativeMean = 8.2, minAxis = 8.0, confirmCeiling = 8.4 } = {}) {
  if (!parsed || typeof parsed !== "object") {
    return {
      pass: false,
      visualMean: null,
      narrativeMean: null,
      needsConfirm: false,
      reason: "Stage 4 Critic did not return a parseable JSON verdict block.",
    };
  }
  const checkBlock = (blk, label, minMean, expectedCount) => {
    const errs = [];
    if (!blk || typeof blk !== "object") return { errs: [`missing ${label} block`], mean: null };
    const vetoes = Array.isArray(blk.vetoes) ? blk.vetoes.filter(Boolean) : [];
    if (vetoes.length > 0) errs.push(`${label} vetoes: ${vetoes.join(", ")}`);
    const vals = Object.entries(blk.axes || {})
      .map(([k, v]) => [k, Number(v)])
      .filter(([, v]) => Number.isFinite(v));
    if (vals.length === 0) errs.push(`missing ${label} axes`);
    else if (expectedCount && vals.length < expectedCount) {
      errs.push(`${label} axes incomplete (${vals.length}/${expectedCount})`);
    }
    for (const [k, v] of vals) {
      if (v < minAxis) errs.push(`${label}.${k}=${v} < ${minAxis.toFixed(1)}`);
    }
    const mean = vals.length ? Number((vals.reduce((a, [, v]) => a + v, 0) / vals.length).toFixed(3)) : null;
    if (mean === null || mean < minMean) {
      errs.push(`${label}.mean=${mean === null ? "n/a" : mean.toFixed(2)} < ${minMean.toFixed(2)}`);
    }
    return { errs, mean };
  };
  const vis = checkBlock(parsed.visual, "visual", minVisualMean, 7);
  const nav = checkBlock(parsed.narrative, "narrative", minNarrativeMean, 5);
  const errs = [...vis.errs, ...nav.errs];
  if (String(parsed.verdict || "").toUpperCase() !== "PASS") {
    errs.push(`declared verdict=${parsed.verdict}`);
  }
  const pass = errs.length === 0;
  const needsConfirm = pass && vis.mean !== null && vis.mean >= minVisualMean && vis.mean < confirmCeiling;
  return {
    pass,
    visualMean: vis.mean,
    narrativeMean: nav.mean,
    needsConfirm,
    reason: pass
      ? `Visual (${vis.mean.toFixed(2)}) and Narrative (${nav.mean.toFixed(2)}) Blind Critics both PASSED.${needsConfirm ? ` Close visual pass (< ${confirmCeiling.toFixed(1)}): second independent critic required.` : ""}`
      : errs.join("; "),
  };
}

export function checkVerifyStrictA4(verifyRes) {
  const { proc, info } = verifyRes || {};
  const failures = [];
  if (!proc?.ok) failures.push(`exit=${proc?.code ?? "?"}`);
  if (!info?.exists || !info?.passed) failures.push(`passed=${info?.passed ?? false}`);
  if ((info?.errors || []).length > 0) failures.push(`errors=${info.errors.length}`);
  const r = info?.report;
  if ((r?.legibility?.failCount ?? 0) > 0) failures.push(`legibility.fail=${r.legibility.failCount}`);
  if ((r?.legibility?.warnCount ?? 0) > 0) failures.push(`legibility.warn=${r.legibility.warnCount}`);
  if ((info?.craftWarnings || []).length > 0) failures.push(`craftWarns=${info.craftWarnings.length}`);
  if (r?.continuity) {
    if (r.continuity.status !== "PASS") failures.push(`continuity.status=${r.continuity.status}`);
    for (const b of r.continuity.boundaries || []) {
      if (typeof b.seamInDiff === "number" && b.seamInDiff > 0.14) {
        failures.push(`${b.from}->${b.to} seamInDiff=${b.seamInDiff} > 0.14`);
      }
      if (typeof b.seamOutDiff === "number" && b.seamOutDiff > 0.14) {
        failures.push(`${b.from}->${b.to} seamOutDiff=${b.seamOutDiff} > 0.14`);
      }
    }
  }
  if (r?.rhythm && r.rhythm.status !== "PASS") failures.push(`rhythm.status=${r.rhythm.status}`);
  if (r?.narrative && r.narrative.status !== "PASS") failures.push(`narrative.status=${r.narrative.status}`);
  if ((info?.canvasTextureCount ?? 0) > 8) failures.push(`canvasTex=${info.canvasTextureCount} > 8`);
  return { pass: failures.length === 0, failures };
}

export function canCopyBackToRepo({ stage4Passed, a4Passed, noCopyBack = false, forceCopyBack = false }) {
  if (noCopyBack) return { allowed: false, reason: "--no-copy-back flag set" };
  if (forceCopyBack) return { allowed: true, reason: "--force-copy-back flag set" };
  if (!stage4Passed) return { allowed: false, reason: "Stage 4 paired blind critic gate did not pass" };
  if (!a4Passed) return { allowed: false, reason: "Host strict verify (A4) gate did not pass" };
  return { allowed: true, reason: "Stage 4 blind critic (A1/A2) and strict verify (A4) both passed" };
}

function toPosixRel(rootDir, absPath) {
  return path.relative(rootDir, absPath).split(path.sep).join("/");
}

function readIndexSceneFileOrder(deckDir) {
  const indexPath = path.join(deckDir, "index.js");
  if (!fs.existsSync(indexPath)) return [];
  const src = fs.readFileSync(indexPath, "utf8");
  const imports = new Map();
  const namedRe = /import\s+\{([^}]+)\}\s+from\s+["'](\.[^"']+)["']/g;
  for (const m of src.matchAll(namedRe)) {
    const abs = path.resolve(deckDir, m[2]);
    for (const spec of m[1].split(",")) {
      const cleaned = spec.replace(/\/\/.*$/gm, "").trim();
      if (!cleaned) continue;
      const parts = cleaned.split(/\s+as\s+/);
      const local = (parts[1] || parts[0] || "").trim();
      if (local && fs.existsSync(abs)) imports.set(local, toPosixRel(deckDir, abs));
    }
  }
  const defaultRe = /import\s+([A-Za-z_$][\w$]*)\s+from\s+["'](\.[^"']+)["']/g;
  for (const m of src.matchAll(defaultRe)) {
    const abs = path.resolve(deckDir, m[2]);
    if (fs.existsSync(abs)) imports.set(m[1], toPosixRel(deckDir, abs));
  }
  const mScenes = /\bscenes\s*:\s*\[/.exec(src);
  if (!mScenes) return [];
  const start = mScenes.index + mScenes[0].length;
  let depth = 1;
  let end = start;
  while (end < src.length && depth > 0) {
    if (src[end] === "[") depth++;
    else if (src[end] === "]") depth--;
    end++;
  }
  if (depth !== 0) return [];
  const inner = src
    .slice(start, end - 1)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  return inner
    .split(",")
    .map((tok) => tok.trim())
    .filter(Boolean)
    .map((id) => imports.get(id) || null);
}

export function resolveSceneFileMap(deckDir, report) {
  const map = new Map();
  const scenes = Array.isArray(report?.scenes) ? report.scenes : [];
  const orderedFiles = readIndexSceneFileOrder(deckDir);
  if (orderedFiles.length === scenes.length) {
    for (let i = 0; i < scenes.length; i++) {
      if (scenes[i]?.id && orderedFiles[i]) map.set(scenes[i].id, orderedFiles[i]);
    }
  }
  if (map.size < scenes.length) {
    const wanted = new Set(scenes.map((s) => s?.id).filter((id) => id && !map.has(id)));
    for (const full of listFilesRecursive(path.join(deckDir, "scenes")).filter((f) => f.endsWith(".js"))) {
      const src = fs.readFileSync(full, "utf8");
      for (const m of src.matchAll(/\bid\s*:\s*["'`]([^"'`]+)["'`]/g)) {
        if (wanted.has(m[1])) {
          map.set(m[1], toPosixRel(deckDir, full));
          wanted.delete(m[1]);
        }
      }
    }
  }
  return map;
}

export function describeVerifyScopes(verifyDir) {
  const reportPath = path.join(verifyDir, "verify-report.json");
  const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, "utf8")) : null;
  const availablePngs = listVerifyPngs(verifyDir);
  const byBase = new Map(availablePngs.map((p) => [path.basename(p), p]));
  const pickPng = (rawPath) => {
    if (!rawPath) return null;
    return byBase.get(path.basename(rawPath)) || null;
  };

  const scopes = [];
  for (const sc of report?.scenes || []) {
    if (!sc?.id) continue;
    const baseShot = sc.screenshot ? path.basename(sc.screenshot) : null;
    const defaultPngs = [
      pickPng(sc.screenshot),
      pickPng(sc.evo),
      baseShot ? byBase.get(`crop200-${baseShot}`) || null : null,
    ].filter(Boolean);
    scopes.push({
      scope: `scene:${sc.id}`,
      kind: "scene",
      sceneId: sc.id,
      defaultPngs: [...new Set(defaultPngs)],
    });
  }
  for (const tr of report?.transitions || []) {
    if (!tr?.from || !tr?.to) continue;
    const defaultPngs = [pickPng(tr.screenshot), pickPng(tr.seamStrip)].filter(Boolean);
    scopes.push({
      scope: `transition:${tr.from}->${tr.to}`,
      kind: "transition",
      from: tr.from,
      to: tr.to,
      transition: tr.transition || null,
      defaultPngs: [...new Set(defaultPngs)],
    });
  }
  scopes.push({ scope: "deck", kind: "deck", defaultPngs: [] });
  return { report, byBase, scopes };
}

function canonicalizeScopeKey(raw) {
  const trimmed = String(raw || "").trim();
  if (trimmed === "deck") return "deck";
  if (trimmed.startsWith("scene:")) return `scene:${trimmed.slice(6).trim()}`;
  if (trimmed.startsWith("transition:")) {
    const body = trimmed
      .slice(11)
      .replace(/\s*(?:->|→)\s*/g, "->")
      .trim();
    return `transition:${body}`;
  }
  return trimmed;
}

export function buildFixClustersFromCritique(parsed, deckDir, verifyDir, globalAllowedFiles = null) {
  const groups = Array.isArray(parsed?.fix_groups) ? parsed.fix_groups : null;
  if (!groups) {
    return { clusters: [], unknownScopes: [], missingSchema: true };
  }
  const allowedSet = globalAllowedFiles?.length
    ? new Set(globalAllowedFiles.map((f) => f.replace(/^\.\//, "").split(path.sep).join("/")))
    : null;
  const { report, byBase, scopes } = describeVerifyScopes(verifyDir);
  const scopeMap = new Map(scopes.map((s) => [s.scope, s]));
  const sceneFiles = resolveSceneFileMap(deckDir, report);
  const existingRel = (rel) => (rel && fs.existsSync(path.join(deckDir, rel)) ? rel : null);

  const filesForScope = (entry) => {
    if (entry.kind === "scene") {
      return [existingRel(sceneFiles.get(entry.sceneId))].filter(Boolean);
    }
    if (entry.kind === "transition") {
      // Any 3D transition seam spans the transition module plus outgoing (from) and incoming (to) scenes.
      const trFile = existingRel("transitions.js") || existingRel("index.js");
      return [...new Set([trFile, existingRel(sceneFiles.get(entry.from)), existingRel(sceneFiles.get(entry.to))].filter(Boolean))];
    }
    return ["score.js", "index.js", "deck.config.js"].map(existingRel).filter(Boolean);
  };

  const buckets = new Map();
  const unknownScopes = [];
  for (const g of groups) {
    if (!g || typeof g !== "object") continue;
    if (g.blocking === false) continue;
    const defect = String(g.defect || "").trim();
    if (!defect) continue;
    const key = canonicalizeScopeKey(g.scope);
    const meta = scopeMap.get(key);
    if (!meta) {
      unknownScopes.push(String(g.scope || ""));
      continue;
    }
    const mappedFiles = filesForScope(meta).filter((f) => !allowedSet || allowedSet.has(f));
    if (!mappedFiles.length) continue;

    if (!buckets.has(key)) {
      const safeId = key.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
      buckets.set(key, { id: safeId, scope: key, kind: meta.kind, allowedFiles: mappedFiles, items: [], images: new Set(), defaultPngs: meta.defaultPngs });
    }
    const bucket = buckets.get(key);
    bucket.items.push(defect);
    for (const rawPng of Array.isArray(g.evidence_pngs) ? g.evidence_pngs : []) {
      const hit = byBase.get(path.basename(String(rawPng || "")));
      if (hit) bucket.images.add(hit);
    }
  }

  const clusters = [...buckets.values()].map((b) => ({
    id: b.id,
    scope: b.scope,
    kind: b.kind,
    allowedFiles: b.allowedFiles,
    items: b.items,
    images: (b.images.size > 0 ? [...b.images] : b.defaultPngs).sort(),
  }));
  return { clusters, unknownScopes, missingSchema: false };
}

function appendHostNoteToPlan(planPath, heading, bodyLines) {
  const cur = fs.readFileSync(planPath, "utf8").trimEnd();
  const block = `\n\n---\n\n### ${heading}\n${bodyLines.join("\n")}\n`;
  fs.writeFileSync(planPath, cur + block, "utf8");
}

function listDeckJsFiles(deckDir) {
  return listFilesRecursive(deckDir).filter((f) => f.endsWith(".js"));
}

async function stageWorkspace(runRoot, brief, log) {
  const stagedDir = ensureDir(path.join(runRoot, "staged"));
  const hostInputDir = ensureDir(path.join(runRoot, "input"));
  const hostSourcesDir = ensureDir(path.join(hostInputDir, "sources"));
  const stagedInputDir = ensureDir(path.join(stagedDir, "input"));
  const stagedSourcesDir = ensureDir(path.join(stagedInputDir, "sources"));

  fs.writeFileSync(path.join(runRoot, "brief.json"), JSON.stringify(brief, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(hostInputDir, "prompt.txt"), brief.prompt.trim() + "\n", "utf8");
  fs.writeFileSync(path.join(stagedInputDir, "prompt.txt"), brief.prompt.trim() + "\n", "utf8");
  for (const [name, content] of Object.entries(brief.sources || {})) {
    const safe = path.basename(name);
    fs.writeFileSync(path.join(hostSourcesDir, safe), String(content), "utf8");
    fs.writeFileSync(path.join(stagedSourcesDir, safe), String(content), "utf8");
  }

  fs.copyFileSync(path.join(REPO_ROOT, "package.json"), path.join(stagedDir, "package.json"));
  copyTreeClean(path.join(REPO_ROOT, "packages"), path.join(stagedDir, "packages"));
  copyTreeClean(path.join(REPO_ROOT, "cli"), path.join(stagedDir, "cli"));
  ensureDir(path.join(stagedDir, "skills"));
  copyTreeClean(
    path.join(REPO_ROOT, "skills", "superslide-author"),
    path.join(stagedDir, "skills", "superslide-author")
  );
  ensureDir(path.join(stagedDir, "docs"));
  fs.copyFileSync(
    path.join(REPO_ROOT, "docs", "ARCHITECTURE.md"),
    path.join(stagedDir, "docs", "ARCHITECTURE.md")
  );
  ensureDir(path.join(stagedDir, "decks"));
  cloneNodeModules(path.join(REPO_ROOT, "node_modules"), path.join(stagedDir, "node_modules"), log);

  // Sanity assertions: zero historical decks, inbox, or git directory inside staged workspace
  for (const forbidden of ["inbox", ".git"]) {
    if (fs.existsSync(path.join(stagedDir, forbidden))) {
      throw new Error(`Staged workspace unexpectedly contains "${forbidden}"`);
    }
  }
  const existingDecks = fs.readdirSync(path.join(stagedDir, "decks"));
  if (existingDecks.length > 0) {
    throw new Error(`Fresh staged decks/ directory is not empty: ${existingDecks.join(", ")}`);
  }

  const baseline = await computeProtectedSnapshots(stagedDir);
  fs.writeFileSync(path.join(runRoot, "baseline-snapshots.json"), JSON.stringify(baseline), "utf8");
  log(`Staged isolated workspace at ${stagedDir} (zero historical decks/inbox/.git).`);
  return { stagedDir, hostInputDir, baseline };
}

function stageOrderIndex(stage) {
  const order = ["stage1", "stage2", "stage3", "stage4", "stage4-fix", "build"];
  const idx = order.indexOf(stage);
  if (idx === -1) throw new Error(`Invalid stage "${stage}". Expected one of: ${order.join(", ")}`);
  return stage === "stage4-fix" ? 3 : idx;
}

async function runHostVerify(stagedDir, slug, verifyDir, logFile, log) {
  fs.rmSync(verifyDir, { recursive: true, force: true });
  log(`[host-verify] Running: node cli/superslide.js verify decks/${slug} --gpu --strict --out ${verifyDir}`);
  const proc = await runHostCommand(
    process.execPath,
    ["cli/superslide.js", "verify", `decks/${slug}`, "--gpu", "--strict", "--out", verifyDir],
    { cwd: stagedDir, timeoutMs: 8 * 60_000, logFile }
  );
  const crops = generateZoomCrops(verifyDir, log);
  const info = summarizeVerifyReport(verifyDir);
  log(`[host-verify] exit=${proc.code} elapsed=${proc.elapsedSec}s crops=${crops.length} | ${info.summary}`);
  return { proc, info, crops };
}

function formatVerifyFeedback(verifyRes, verifyDir) {
  const { proc, info } = verifyRes;
  const lines = [
    `Host verify command exited with code ${proc.code} (${info.summary}).`,
  ];
  if (info.errors.length) lines.push("", "Errors:", ...info.errors.map((e) => `- ${e}`));
  if (info.legibilityIssues.length) lines.push("", "Legibility issues:", ...info.legibilityIssues.map((e) => `- ${e}`));
  if (info.craftWarnings.length) lines.push("", "Craft warnings:", ...info.craftWarnings.map((e) => `- ${e}`));
  if (info.contIssues.length) lines.push("", "Continuity issues:", ...info.contIssues.map((e) => `- ${e}`));
  if (info.rhythmWarnings.length) lines.push("", "Rhythm warnings:", ...info.rhythmWarnings.map((e) => `- ${e}`));
  if (info.narrativeWarnings.length) lines.push("", "Narrative warnings:", ...info.narrativeWarnings.map((e) => `- ${e}`));
  if (info.canvasTextureCount > 8) lines.push("", `3D CanvasTexture count is ${info.canvasTextureCount} (> 8 advisory).`);
  if (!info.exists) {
    lines.push("", "Tail of verify stderr/stdout:", (proc.stderr + "\n" + proc.stdout).slice(-4000));
  }
  const pngs = listVerifyPngs(verifyDir);
  if (pngs.length) {
    lines.push("", "Rendered images (read ONLY frames relevant to the issues above; scene-*-strip.png omitted):", ...pngs.map((p) => `- ${p}`));
  }
  const sheet = path.join(verifyDir, "script-sheet.md");
  if (fs.existsSync(sheet)) lines.push(`- ${sheet}`);
  const rep = path.join(verifyDir, "verify-report.json");
  if (fs.existsSync(rep)) lines.push(`- ${rep}`);
  return lines.join("\n");
}

function needsStage2Fix(verifyRes) {
  const { proc, info } = verifyRes;
  if (!proc.ok || !info.passed || info.errors.length > 0) return true;
  if (info.legibilityIssues.some((x) => x.includes("[FAIL]") || x.includes("[WARN]"))) return true;
  if (info.craftWarnings.length > 0) return true;
  return false;
}

function needsStage3Fix(verifyRes) {
  if (needsStage2Fix(verifyRes)) return true;
  const { info } = verifyRes;
  if (info.contIssues.length > 0) return true;
  if (info.rhythmWarnings.length > 0) return true;
  if (info.narrativeWarnings.length > 0) return true;
  if (info.canvasTextureCount > 8) return true;
  return false;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help) {
    console.log("Usage: node scripts/run-isolated-deck.mjs --brief <brief.json> [--run-root <dir>] [--from stage1|stage2|stage3|stage4|stage4-fix|build] [--stop-after <stage>] [--auto | --pause-after-stage1] [--decision <text>] [--max-syntax-retries <n>] [--no-resume-fix-clusters] [--adapter antigravity] [--executable agy] [--auth agy-login] [--model gemini-4-neon-xhigh] [--effort xhigh] [--no-copy-back]");
    return;
  }

  let runRoot;
  let brief;
  const fresh = !flags["run-root"];
  if (fresh) {
    if (!flags.brief) throw new Error("Provide --brief <path.json> or --run-root <existing-dir>");
    brief = JSON.parse(fs.readFileSync(path.resolve(flags.brief), "utf8"));
    if (!brief.slug || !brief.prompt) throw new Error("brief.json requires slug and prompt");
    const rawTmp = fs.mkdtempSync(path.join(os.tmpdir(), `ss-iso-${brief.slug}-`));
    runRoot = fs.realpathSync(rawTmp);
  } else {
    runRoot = fs.realpathSync(path.resolve(flags["run-root"]));
    brief = JSON.parse(fs.readFileSync(path.join(runRoot, "brief.json"), "utf8"));
  }

  const slug = brief.slug;
  const log = makeLogger(path.join(runRoot, "progress.log"));
  log(`=== Isolated SuperSlide Run: ${slug} ===`);
  log(`runRoot: ${runRoot}`);

  const summaryPath = path.join(runRoot, "summary.json");
  const summary = fs.existsSync(summaryPath)
    ? JSON.parse(fs.readFileSync(summaryPath, "utf8"))
    : {
        slug,
        title: brief.title || slug,
        runRoot,
        startedAt: nowIso(),
        finishedAt: null,
        status: "running",
        config: {},
        steps: [],
        stage1Verdicts: [],
        verifyHistory: [],
        stage4Verdicts: [],
        stage4FixProgress: {},
        outputs: {},
      };
  if (!summary.stage4FixProgress || typeof summary.stage4FixProgress !== "object") {
    summary.stage4FixProgress = {};
  }
  const priorError = String(summary.error || "");
  const saveSummary = () => fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");

  const adapter = flags.adapter || "antigravity";
  const executable = flags.executable || "agy";
  const auth = flags.auth || "agy-login";
  const model = flags.model || "gemini-4-neon-xhigh";
  const effort = flags.effort === "none" ? undefined : (flags.effort || "xhigh");
  const authorPermission = flags["author-permission"] || "workspace-write";
  const criticPermission = flags["critic-permission"] || "read-only";
  const autoMode = !flags["pause-after-stage1"];
  const fromStage = flags.from || "stage1";
  const fromIdx = stageOrderIndex(fromStage);
  const startWithStage4Fix = fromStage === "stage4-fix";
  const stopIdx = stageOrderIndex(flags["stop-after"] || "build");
  const maxS1Rounds = Number(flags["max-s1-rounds"] || 2);
  const maxS2Fix = Number(flags["max-s2-fix"] || 2);
  const maxS3Fix = Number(flags["max-s3-fix"] || 2);
  const maxS4Rounds = Number(flags["max-s4-rounds"] || 2);
  const minVisualMean = Number(flags["min-visual-mean"] || 8.2);
  const minNarrativeMean = Number(flags["min-narrative-mean"] || 8.2);
  const confirmCeiling = Number(flags["confirm-ceiling"] || 8.4);
  const maxFixTotalInput = Number(flags["max-fix-total-input"] || 2_000_000);
  const maxFixSessionInput = Number(flags["max-fix-session-input"] || 1_000_000);
  const maxFixSessionTurns = Number(flags["max-fix-session-turns"] || 25);
  const maxSyntaxRetries = flags["max-syntax-retries"] !== undefined ? Math.max(0, Number(flags["max-syntax-retries"])) : 2;
  const resumeFixClusters = !flags["no-resume-fix-clusters"];
  const globalAllowedFiles = flags["allowed-files"]
    ? String(flags["allowed-files"]).split(",").map((s) => s.trim()).filter(Boolean)
    : null;

  summary.config = {
    adapter,
    executable,
    auth,
    model,
    effort,
    authorPermission,
    criticPermission,
    autoMode,
    maxS1Rounds,
    maxS2Fix,
    maxS3Fix,
    maxS4Rounds,
    minVisualMean,
    minNarrativeMean,
    confirmCeiling,
    maxFixTotalInput,
    maxFixSessionInput,
    maxFixSessionTurns,
    maxSyntaxRetries,
    resumeFixClusters,
    globalAllowedFiles,
  };

  const authorTarget = buildTarget({ name: "author", adapter, executable, permission: authorPermission, auth, model, effort });
  const criticTarget = buildTarget({ name: "blind-critic", adapter, executable, permission: criticPermission, auth, model, effort });

  let stagedDir;
  let hostInputDir;
  let baseline;
  if (fresh) {
    ({ stagedDir, hostInputDir, baseline } = await stageWorkspace(runRoot, brief, log));
  } else {
    stagedDir = path.join(runRoot, "staged");
    hostInputDir = path.join(runRoot, "input");
    baseline = JSON.parse(fs.readFileSync(path.join(runRoot, "baseline-snapshots.json"), "utf8"));
    if (!isValidBaselineSnapshot(baseline)) {
      baseline = await computeProtectedSnapshots(stagedDir, { repoRoot: REPO_ROOT, hostInputDir });
      fs.writeFileSync(path.join(runRoot, "baseline-snapshots.json"), JSON.stringify(baseline), "utf8");
      log("Rebuilt & upgraded protected baseline snapshot with verified SHA-256 digests for packages/, cli/, skills/, input/, docs/, and node_modules/ (matched against trusted repo/host copies).");
    } else {
      await assertProtectedUnchanged(stagedDir, baseline, "pre-resume-check");
    }
    summary.status = "running";
    summary.error = null;
    log(`Resuming staged workspace at ${stagedDir} from "${fromStage}".`);
  }

  const deckDir = path.join(stagedDir, "decks", slug);
  const planPath = path.join(deckDir, "plan.md");
  const verifyDir = path.join(deckDir, ".superslide-verify");
  const hostLogsDir = ensureDir(path.join(runRoot, "host-logs"));
  const skillPath = path.join(stagedDir, "skills", "superslide-author", "SKILL.md");
  const narrativeDocPath = path.join(stagedDir, "skills", "superslide-author", "references", "narrative.md");
  const craftDocPath = path.join(stagedDir, "skills", "superslide-author", "references", "craft.md");
  const stagedPromptPath = path.join(stagedDir, "input", "prompt.txt");
  const stagedSourceFiles = listFilesRecursive(path.join(stagedDir, "input", "sources"));
  const probedSet = new Set();

  if (flags.decision && fs.existsSync(planPath)) {
    appendHostNoteToPlan(planPath, "User Sign-Off Decision (Recorded by Host)", [
      `- Timestamp: ${nowIso()}`,
      `- Decision: ${flags.decision}`,
    ]);
    log(`Recorded user sign-off decision into ${planPath}.`);
  }

  try {
    // ------------------------------------------------------------------
    // STAGE 1: Decoupled plan.md + Read-Only Zero-Context Blind Critic
    // ------------------------------------------------------------------
    if (fromIdx <= 0 && stopIdx >= 0) {
      log("--- STAGE 1: Author plan.md & 5 Binary Pass/Fail Blind Gate ---");
      const s1Prompt = [
        `You are executing **Stage 1 ONLY** of the SuperSlide authoring workflow inside the isolated workspace \`${stagedDir}\`.`,
        `Read these exact files first via \`read_file\`:`,
        `- ${skillPath}`,
        `- ${narrativeDocPath}`,
        `- ${stagedPromptPath}`,
        ...stagedSourceFiles.map((f) => `- ${f}`),
        ``,
        `Rules for this isolated run:`,
        `1. Stay strictly inside \`${stagedDir}\`. Do NOT modify \`packages/\`, \`cli/\`, \`skills/\`, \`docs/\`, \`input/\`, or \`package.json\`.`,
        `2. Execute **Stage 1 ONLY**: write \`${planPath}\` directly (do NOT create any \`.js\` scene files yet, and do NOT run \`superslide new\`, \`verify\`, or \`build\`).`,
        `3. Do NOT run any inner subagent — the host orchestrator immediately runs a separate physically isolated read-only Blind Narrative Critic on your \`plan.md\` plus the verbatim prompt and raw sources.`,
        `4. If you believe the prompt is ambiguous or lacks verifiable sources, do not fabricate facts — explain what is missing and end your final message with \`STATUS: BLOCKED\`.`,
        `5. In \`plan.md\`, fulfill the 4 Stage 1 deliverable goals in \`narrative.md\` in whatever clean Markdown layout communicates best, including a brief recommendation and candidate Stage 2 Hero Scene. Leave Gate & Decision ready to be recorded.`,
      ].join("\n");

      const { result: s1Res } = await invokeAgentStep({
        stepId: "01-stage1-author",
        workspace: stagedDir,
        prompt: s1Prompt,
        target: authorTarget,
        timeoutMs: 12 * 60_000,
        runRoot,
        summary,
        log,
        probedSet,
      });
      await assertProtectedUnchanged(stagedDir, baseline, "01-stage1-author");

      if (/\bSTATUS:\s*BLOCKED\b/.test(s1Res.text || "") && !fs.existsSync(planPath)) {
        summary.status = "blocked_stage1";
        summary.finishedAt = nowIso();
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        log("Stage 1 Author reported STATUS: BLOCKED without writing plan.md. Stopping cleanly.");
        return;
      }
      if (!fs.existsSync(planPath)) {
        throw new Error(`Stage 1 Author completed without creating ${planPath}`);
      }
      const prematureJs = listDeckJsFiles(deckDir);
      if (prematureJs.length > 0) {
        log(`WARN: Stage 1 emitted premature JS files: ${prematureJs.join(", ")}`);
      }

      let s1Passed = false;
      for (let round = 1; round <= maxS1Rounds; round++) {
        const criticWs = ensureDir(path.join(runRoot, `critic-s1-r${round}`));
        fs.copyFileSync(path.join(hostInputDir, "prompt.txt"), path.join(criticWs, "prompt.txt"));
        copyTreeClean(path.join(hostInputDir, "sources"), path.join(criticWs, "sources"));
        fs.copyFileSync(planPath, path.join(criticWs, "plan.md"));
        fs.copyFileSync(narrativeDocPath, path.join(criticWs, "narrative.md"));
        const deckFilesNote = listDeckJsFiles(deckDir);
        fs.writeFileSync(
          path.join(criticWs, "workspace-inventory.txt"),
          `Production .js files currently in decks/${slug}/: ${deckFilesNote.length === 0 ? "NONE (0 files)" : deckFilesNote.map((f) => path.relative(deckDir, f)).join(", ")}\n`,
          "utf8"
        );
        const criticFiles = listFilesRecursive(criticWs);

        const criticPrompt = [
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

        const { result: cRes } = await invokeAgentStep({
          stepId: `01-stage1-critic-r${round}`,
          workspace: criticWs,
          prompt: criticPrompt,
          target: criticTarget,
          timeoutMs: 8 * 60_000,
          runRoot,
          summary,
          log,
          probedSet,
        });

        const parsed = extractLastJsonBlock(cRes.text);
        const evalRes = evaluateStage1Verdict(parsed);
        summary.stage1Verdicts.push({ round, ...evalRes, parsed });
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        log(`[stage1-gate-r${round}] pass=${evalRes.pass} — ${evalRes.reason}`);

        if (evalRes.pass) {
          s1Passed = true;
          appendHostNoteToPlan(planPath, `Stage 1 Gate Result (Round ${round} · Host-Recorded)`, [
            `- Verdict: **PASS** (5/5 binary criteria verified by isolated read-only Blind Narrative Critic; model: \`${cRes.responseModel ?? model}\`)`,
            `- Summary: ${parsed.summary || "All 5 checks passed."}`,
            ...(autoMode ? [`- Mode: **Autonomous (\`--auto\`)** — Layer 1A locked; proceed with the recommended Layer 1B direction and Stage 2 Hero Scene (record exact selection note when starting Stage 2).`] : []),
          ]);
          break;
        }

        if (round < maxS1Rounds) {
          const fixPrompt = [
            `Your Stage 1 plan \`${planPath}\` received **FAIL** on round ${round} of the isolated read-only Blind Narrative Critic gate.`,
            `Read \`${planPath}\`, \`${narrativeDocPath}\`, \`${stagedPromptPath}\`, and raw sources:`,
            ...stagedSourceFiles.map((f) => `- ${f}`),
            ``,
            `Critic feedback:`,
            "```json",
            JSON.stringify(parsed ?? { raw: cRes.text.slice(-3000) }, null, 2),
            "```",
            ``,
            `Revise ONLY \`${planPath}\` to resolve every failed item (remove any premature \`.js\` file under \`${deckDir}\` if one was created). Do NOT touch engine/cli/skills/input files, and do NOT write scene code yet.`,
          ].join("\n");

          await invokeAgentStep({
            stepId: `01-stage1-revise-r${round}`,
            workspace: stagedDir,
            prompt: fixPrompt,
            target: authorTarget,
            timeoutMs: 10 * 60_000,
            runRoot,
            summary,
            log,
            probedSet,
          });
          await assertProtectedUnchanged(stagedDir, baseline, `01-stage1-revise-r${round}`);
        }
      }

      if (!s1Passed) {
        throw new Error(`Stage 1 Blind Narrative Critic did not pass within ${maxS1Rounds} round(s).`);
      }

      if (!autoMode || stopIdx === 0) {
        summary.status = stopIdx === 0 ? "stopped_after_stage1" : "awaiting_signoff";
        summary.finishedAt = nowIso();
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        log(`Pausing after Stage 1 PASS. Inspect: ${planPath}`);
        log(`Resume with: node scripts/run-isolated-deck.mjs --run-root ${runRoot} --from stage2 --decision "<chosen direction & Layer 1A lock confirmation>"`);
        return;
      }
    }

    // ------------------------------------------------------------------
    // STAGE 2: Hero Scene Slice + Host GPU Verify Loop
    // ------------------------------------------------------------------
    if (fromIdx <= 1 && stopIdx >= 1) {
      log("--- STAGE 2: Hero Scene Slice ---");
      const s2Prompt = [
        `You are executing **Stage 2 (Hero Scene Slice ONLY)** of the SuperSlide authoring workflow inside the isolated workspace \`${stagedDir}\`.`,
        `Read these exact files first via \`read_file\`:`,
        `- ${skillPath}`,
        `- ${craftDocPath}`,
        `- ${planPath}`,
        ``,
        `Task:`,
        `1. Using the approved/recommended **Layer 1B** direction from \`plan.md\` as a starting compass (and strictly preserving **Layer 1A**'s verified facts, scope boundaries, causal logic, and copy discipline), build **ONLY the 1 Stage 2 Hero Scene** first under \`${deckDir}/scenes/\`.`,
        `2. Create minimal \`${deckDir}/deck.config.js\` (\`title\`, \`entry: "index.js"\`, \`inlineFonts: true\`) and \`${deckDir}/index.js\` mounting **only that single Hero Scene** with \`transitions: {}\` (an object map, NOT an array).`,
        `3. In \`plan.md\`, update the **Gate & Decision** line if needed to clearly name the selected Layer 1B direction and Hero Scene (do NOT weaken or alter Layer 1A verified facts or Do-Not-Invent boundaries).`,
        `4. Aim straight for cinema-grade Cinema v3.3 craft (high geometric density or continuous GLSL optical/procedural field, dramatic directional lighting + soft shadows / SSAO / specularAA / height fog as appropriate, strong irreversible 0s -> final temporal evolution across all beats, crisp GPU typography via bundled preset keys, zero paste-on signage plaques, zero \`async create(ctx)\`, native \`narrative\` metadata + non-redundant \`notes[]\`).`,
        `5. **Do NOT launch Chrome or run \`superslide verify\` / \`build\`, \`node\`, or \`git\`** — this isolated workspace is not a git repository, the sandbox may block \`node\`, and the host orchestrator automatically runs \`node cli/superslide.js verify decks/${slug} --gpu --strict\` on native Metal GPU immediately after your turn.`,
        `6. Do NOT modify \`packages/\`, \`cli/\`, \`skills/\`, \`docs/\`, \`input/\`, or \`package.json\`.`,
      ].join("\n");

      await invokeAgentStep({
        stepId: "02-stage2-hero",
        workspace: stagedDir,
        prompt: s2Prompt,
        target: authorTarget,
        timeoutMs: 20 * 60_000,
        runRoot,
        summary,
        log,
        probedSet,
      });
      await assertProtectedUnchanged(stagedDir, baseline, "02-stage2-hero");

      let v2 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage2-r1.log"), log);
      summary.verifyHistory.push({ stage: "stage2", round: 1, ok: v2.proc.ok, summary: v2.info.summary });
      fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");

      for (let fix = 1; fix <= maxS2Fix && needsStage2Fix(v2); fix++) {
        const feedback = formatVerifyFeedback(v2, verifyDir);
        const fixPrompt = [
          `Host GPU verification for your **Stage 2 Hero Scene** (\`decks/${slug}\`) flagged issues or warnings.`,
          ``,
          feedback,
          ``,
          `Inspect the rendered PNG(s), \`scene-*-evo.png\`, and 200% zoomed \`crop200-*.png\` via \`read_file\`, fix all errors, legibility failures/warnings, and craft warnings while raising visual materiality/contrast/motion quality inside \`${deckDir}\`.`,
          `Do NOT build the other scenes yet (stay on the single Hero Scene), do NOT run headless Chrome / \`verify\` / \`build\`, and do NOT modify files outside \`${deckDir}\`.`,
        ].join("\n");

        await invokeAgentStep({
          stepId: `02-stage2-fix-r${fix}`,
          workspace: stagedDir,
          prompt: fixPrompt,
          target: authorTarget,
          timeoutMs: 15 * 60_000,
          runRoot,
          summary,
          log,
          probedSet,
        });
        await assertProtectedUnchanged(stagedDir, baseline, `02-stage2-fix-r${fix}`);

        v2 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage2-r${fix + 1}.log`), log);
        summary.verifyHistory.push({ stage: "stage2", round: fix + 1, ok: v2.proc.ok, summary: v2.info.summary });
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
      }

      if (!v2.proc.ok || !v2.info.passed) {
        throw new Error(`Stage 2 Hero Scene failed strict GPU verification: ${v2.info.summary}`);
      }
      if (stopIdx === 1) {
        summary.status = "stopped_after_stage2";
        summary.finishedAt = nowIso();
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        return;
      }
    }

    // ------------------------------------------------------------------
    // STAGE 3: Complete Deck in 2 Incremental Passes + Transitions & Score
    // ------------------------------------------------------------------
    if (fromIdx <= 2 && stopIdx >= 2) {
      log("--- STAGE 3: Complete Deck (2 Incremental Passes), Transitions & Score ---");
      const existingBeforeP1 = listFilesRecursive(deckDir).filter((f) => !f.includes(".superslide-verify"));
      const heroPngs = listVerifyPngs(verifyDir);

      if (listDeckJsFiles(path.join(deckDir, "scenes")).length <= 2) {
        const s3Part1Prompt = [
          `You are executing **Stage 3 · Pass 1 of 2 (Next 2 Scenes)** inside the isolated workspace \`${stagedDir}\`.`,
          `Read these files via \`read_file\` first so the new scenes match or surpass your verified Hero Scene:`,
          `- ${skillPath}`,
          `- ${craftDocPath}`,
          `- ${narrativeDocPath}`,
          `- ${planPath}`,
          ...existingBeforeP1.map((f) => `- ${f}`),
          ...heroPngs.map((f) => `- ${f}`),
          ``,
          `Task (incremental 2-scene pass — do NOT rush all remaining scenes yet):`,
          `1. Author the **first 2 unbuilt scenes** from \`${planPath}\` under \`${deckDir}/scenes/\` (leave the remaining scenes, full \`transitions.js\`, and \`score.js\` for Pass 2).`,
          `2. Strictly honor **Layer 1A**'s verified facts, Do-Not-Invent boundary, ` + "`Modeled / illustrative`" + ` label discipline, causal spine, and standalone bare-screen clarity. Alternate visual \`medium\` and polarity/density so each scene feels distinct from the Hero Scene and shares one curated editorial/typography world.`,
          `3. You have full **Lookdev Discovery Right** to upgrade concrete visual devices or beat timings over Layer 1B while keeping Layer 1A intact.`,
          `4. Inline \`beats: [...]\` directly on exported scene descriptors, populate \`narrative: { role, polarity, connector, continuity, proof, handoff, question, claim, evidence, source, callback }\` and non-redundant \`notes[]\` matching \`beats.length\`, keep literal strings inside \`ctx.text("...")\`, and keep raw 3D \`CanvasTexture\` / \`createSurfaceTexture\` calls disciplined (budget \`≤ 8\` across the entire finished deck).`,
          `5. Temporarily mount the Hero Scene plus these 2 new scenes in narrative order inside \`${deckDir}/index.js\` (using \`transitions: {}\` for now) so the host can verify them on GPU right after this turn.`,
          `6. **Do NOT launch Chrome or run \`superslide verify\` / \`build\`** — the host runs GPU verify right after your turn. Do NOT modify files outside \`${deckDir}\`.`,
        ].join("\n");

        await invokeAgentStep({
          stepId: "03-stage3-part1",
          workspace: stagedDir,
          prompt: s3Part1Prompt,
          target: authorTarget,
          timeoutMs: 30 * 60_000,
          runRoot,
          summary,
          log,
          probedSet,
        });
        await assertProtectedUnchanged(stagedDir, baseline, "03-stage3-part1");

        const v3p1 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage3-part1.log"), log);
        summary.verifyHistory.push({ stage: "stage3-part1", round: 1, ok: v3p1.proc.ok, summary: v3p1.info.summary });
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
      } else {
        log("[stage3] Detected > 2 scene files already present; skipping Pass 1 and continuing with Pass 2.");
      }

      const existingBeforeP2 = listFilesRecursive(deckDir).filter((f) => !f.includes(".superslide-verify"));
      const p1Pngs = listVerifyPngs(verifyDir);
      const p1Summary = summarizeVerifyReport(verifyDir);
      const s3Part2Prompt = [
        `You are executing **Stage 3 · Pass 2 of 2 (Remaining Scenes, Physical Transitions & Audio Score)** inside the isolated workspace \`${stagedDir}\`.`,
        `Read these files via \`read_file\` first (including rendered screenshots from Pass 1 for cohesion and any issues to clean up):`,
        `- ${skillPath}`,
        `- ${craftDocPath}`,
        `- ${narrativeDocPath}`,
        `- ${planPath}`,
        ...existingBeforeP2.map((f) => `- ${f}`),
        ...p1Pngs.map((f) => `- ${f}`),
        ``,
        `Pass 1 verify snapshot: ${p1Summary.summary}`,
        ...(p1Summary.errors.length ? ["Pass 1 errors to fix:", ...p1Summary.errors.map((e) => `- ${e}`)] : []),
        ...(p1Summary.legibilityIssues.length ? ["Pass 1 legibility issues to fix:", ...p1Summary.legibilityIssues.map((e) => `- ${e}`)] : []),
        ...(p1Summary.craftWarnings.length ? ["Pass 1 craft warnings to fix:", ...p1Summary.craftWarnings.map((e) => `- ${e}`)] : []),
        ``,
        `Task:`,
        `1. Build **all remaining unbuilt scenes** planned in \`${planPath}\` under \`${deckDir}/scenes/\`, and fix any Pass 1 issues noted above. Ensure \`≥ 3\` distinct visual \`medium\` values across \`4+\` scenes (\`graphic\`, \`tactile\`, \`architectural\`, \`world\`), varied polarity/density, and varied beat depth (\`beatCV ≥ 0.25\`).`,
        `2. Strictly preserve **Layer 1A**'s verified facts, Do-Not-Invent boundary, ` + "`Modeled / illustrative`" + ` labels, causal spine, and standalone bare-screen clarity. Append a brief Lookdev Discovery Right revision note to \`plan.md\` summarizing any meaningful visual upgrades over Layer 1B.`,
        `3. Author \`${deckDir}/transitions.js\` with bespoke physical transitions matching each cut's spatial intent (\`portal-in\`/\`portal-out\` + \`stage.bindPortal()\` + \`fitCameraToRect()\`, \`createLiveTransition({ host })\` + \`livePreview\`, \`createSurfaceTransition()\`, or genuine depth-partitioned \`createDepthTransition()\`) targeting \`seamInDiff ≤ 0.14\`, \`seamOutDiff ≤ 0.14\`, low mid-frame ghosting (\`≤ 36%\`, or \`≤ 58%\` for \`live\`), and zero fake 2D depth wipes.`,
        `4. Author \`${deckDir}/score.js\` with dynamic procedural Web Audio contrast (including intentional stripped drop or explicit \`null\` silence entry in \`score.map\` where weight serves the story, plus reactive \`audio.param(...)\` where fitting).`,
        `5. Update \`${deckDir}/index.js\` to mount ALL planned scenes in final narrative order with the \`transitions\` object map and \`makeAudio\`.`,
        `6. Inline \`beats: [...]\` directly on exported scene descriptors, populate \`narrative: { role, polarity, connector, continuity, proof, handoff, question, claim, evidence, source, callback }\` and non-redundant \`notes[]\` matching \`beats.length\`, pass literal strings directly to \`ctx.text("...")\`, and keep total 3D \`CanvasTexture\` / \`createSurfaceTexture\` calls disciplined (\`≤ 8\` total across the deck).`,
        `7. **Do NOT launch Chrome or run \`superslide verify\` / \`build\`** — the host orchestrator runs strict GPU verification right after your turn. Do NOT modify files outside \`${deckDir}\`.`,
      ].join("\n");

      await invokeAgentStep({
        stepId: "03-stage3-part2",
        workspace: stagedDir,
        prompt: s3Part2Prompt,
        target: authorTarget,
        timeoutMs: 30 * 60_000,
        runRoot,
        summary,
        log,
        probedSet,
      });
      await assertProtectedUnchanged(stagedDir, baseline, "03-stage3-part2");

      let v3 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage3-r1.log"), log);
      summary.verifyHistory.push({ stage: "stage3", round: 1, ok: v3.proc.ok, summary: v3.info.summary });
      fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");

      for (let fix = 1; fix <= maxS3Fix && needsStage3Fix(v3); fix++) {
        const feedback = formatVerifyFeedback(v3, verifyDir);
        const fixPrompt = [
          `Host strict GPU verification for the full deck (\`decks/${slug}\`) flagged errors or warnings (fix round ${fix}/${maxS3Fix}).`,
          ``,
          feedback,
          ``,
          `Read the relevant PNG frames, seam strips, \`verify-report.json\`, and \`script-sheet.md\`, then resolve all errors, legibility failures/warnings, craft warnings, continuity issues, rhythm warnings, and narrative warnings inside \`${deckDir}\`.`,
          `Do NOT weaken Layer 1A truth/scope boundaries, do NOT launch Chrome / run \`verify\` / \`build\`, and do NOT modify files outside \`${deckDir}\`.`,
        ].join("\n");

        await invokeAgentStep({
          stepId: `03-stage3-fix-r${fix}`,
          workspace: stagedDir,
          prompt: fixPrompt,
          target: authorTarget,
          timeoutMs: 20 * 60_000,
          runRoot,
          summary,
          log,
          probedSet,
        });
        await assertProtectedUnchanged(stagedDir, baseline, `03-stage3-fix-r${fix}`);

        v3 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage3-r${fix + 1}.log`), log);
        summary.verifyHistory.push({ stage: "stage3", round: fix + 1, ok: v3.proc.ok, summary: v3.info.summary });
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
      }

      if (!v3.proc.ok || !v3.info.passed) {
        throw new Error(`Stage 3 full deck failed strict GPU verification: ${v3.info.summary}`);
      }
      if (stopIdx === 2) {
        summary.status = "stopped_after_stage3";
        summary.finishedAt = nowIso();
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        return;
      }
    }

    // ------------------------------------------------------------------
    // STAGE 4: Clustered Targeted Fixes + Physically Isolated Blind Critic
    // ------------------------------------------------------------------
    let latestVerifyRes = null;
    if (fromIdx <= 3 && stopIdx >= 3) {
      log("--- STAGE 4: Paired Blind Visual + Narrative Critic (Zero Source Code) ---");
      if (!fs.existsSync(path.join(verifyDir, "verify-report.json"))) {
        latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage4-pre.log"), log);
      }

      const preRoundDeckSnap = snapshotDeckFiles(deckDir);
      let roundFixInputTotal = 0;
      const fixBudgetLog = [];

      const runClusteredFixes = async (clusters, fixTag, critiqueRound = "") => {
        if (!clusters.length) {
          log(`[stage4-fix-${fixTag}] No in-scope defect clusters to run.`);
          return { ran: false, budgetExceeded: false };
        }
        const roundKey = String(critiqueRound || "");
        let progress = summary.stage4FixProgress[fixTag];
        if (!resumeFixClusters || (progress && progress.critiqueRound && roundKey && progress.critiqueRound !== roundKey)) {
          progress = { critiqueRound: roundKey, completed: {}, pendingSyntax: {} };
          summary.stage4FixProgress[fixTag] = progress;
          saveSummary();
        } else if (!progress) {
          const allCandidateJs = [...new Set(clusters.flatMap((c) => c.allowedFiles).filter((f) => f.endsWith(".js")))];
          const syntaxFails = await checkJsFilesSyntax(deckDir, allCandidateJs, stagedDir);
          const syntaxErrorsByFile = new Map(syntaxFails.map((f) => [f.rel, f.stderr]));
          progress = reconcileLegacyFixProgress({
            summary,
            clusters,
            fixTag,
            critiqueRound: roundKey,
            syntaxErrorsByFile,
            priorError,
          });
          summary.stage4FixProgress[fixTag] = progress;
          const compCount = Object.keys(progress.completed).length;
          const pendCount = Object.keys(progress.pendingSyntax).length;
          if (compCount > 0 || pendCount > 0) {
            log(`[stage4-fix-${fixTag}] Reconciled interrupted legacy progress from summary.steps: completed=${compCount}, pendingSyntax=${pendCount}.`);
          }
          saveSummary();
        } else {
          if (!progress.completed || typeof progress.completed !== "object") progress.completed = {};
          if (!progress.pendingSyntax || typeof progress.pendingSyntax !== "object") progress.pendingSyntax = {};
        }

        const pendingOwnedFiles = new Set(
          Object.values(progress.pendingSyntax).flatMap((p) => Array.isArray(p?.failingFiles) ? p.failingFiles : [])
        );

        let anyChanged = false;
        let budgetExceeded = false;
        for (const cluster of clusters) {
          const clusterAllowed = cluster.allowedFiles.filter((f) => !globalAllowedFiles || globalAllowedFiles.includes(f));
          if (!clusterAllowed.length) {
            log(`[stage4-fix-${fixTag}-${cluster.id}] Skipping: no files permitted by --allowed-files.`);
            continue;
          }
          const stepId = `04-stage4-fix-${fixTag}-${cluster.id}`;

          // Skip clusters already verified & checkpointed in this fix round (re-checking non-pending JS files).
          const doneEntry = progress.completed[cluster.id];
          if (doneEntry) {
            const unownedJs = clusterAllowed.filter((f) => f.endsWith(".js") && !pendingOwnedFiles.has(f));
            const unexpectedFails = await checkJsFilesSyntax(deckDir, unownedJs, stagedDir);
            if (unexpectedFails.length === 0) {
              const prevIn = doneEntry.inputTokens ?? 0;
              roundFixInputTotal += prevIn;
              const resumedEntry = {
                ...doneEntry,
                cumulativeInputTokens: roundFixInputTotal,
                withinBudget:
                  prevIn <= maxFixSessionInput &&
                  (doneEntry.modelTurns ?? 0) <= maxFixSessionTurns &&
                  roundFixInputTotal <= maxFixTotalInput,
                resumed: true,
              };
              fixBudgetLog.push(resumedEntry);
              if ((doneEntry.changed || []).length > 0) anyChanged = true;
              log(
                `[${stepId}] Resuming: skipping already-completed cluster (turns=${doneEntry.modelTurns ?? "?"} in=${prevIn} syntaxRetries=${doneEntry.syntaxRetries ?? 0} cumIn=${roundFixInputTotal}/${maxFixTotalInput}).`
              );
              continue;
            }
            log(`[${stepId}] Checkpointed cluster has syntax error(s) in [${unexpectedFails.map((f) => f.rel).join(", ")}]; moving to pendingSyntax retry.`);
            delete progress.completed[cluster.id];
            progress.pendingSyntax[cluster.id] = {
              stepId,
              cluster: cluster.id,
              scope: cluster.scope,
              changed: [...new Set([...(doneEntry.changed || []), ...unexpectedFails.map((f) => f.rel)])],
              failingFiles: unexpectedFails.map((f) => f.rel),
              imageCount: doneEntry.imageCount ?? 0,
              modelTurns: doneEntry.modelTurns ?? 0,
              inputTokens: doneEntry.inputTokens ?? 0,
              syntaxRetries: doneEntry.syntaxRetries ?? 0,
              updatedAt: nowIso(),
            };
            saveSummary();
          }

          let pending = progress.pendingSyntax[cluster.id] || null;
          let changedRels;
          let imageCount;
          let baseInputTokens;
          let baseTurns;
          let startingSyntaxAttempt;
          let candidateJsFiles;

          if (pending) {
            changedRels = [...new Set(pending.changed || clusterAllowed)];
            imageCount = pending.imageCount ?? 0;
            baseInputTokens = pending.inputTokens ?? 0;
            baseTurns = pending.modelTurns ?? 0;
            startingSyntaxAttempt = pending.syntaxRetries ?? 0;
            candidateJsFiles = (pending.failingFiles?.length ? pending.failingFiles : changedRels).filter(
              (f) => f.endsWith(".js") && clusterAllowed.includes(f)
            );
            if (changedRels.length > 0) anyChanged = true;
            log(`[${stepId}] Resuming pending syntax check/retry for [${candidateJsFiles.join(", ") || "none"}] (prior in=${baseInputTokens}, syntaxRetries=${startingSyntaxAttempt}).`);
          } else {
            const remaining = maxFixTotalInput - roundFixInputTotal;
            if (remaining < 150_000) {
              log(`[stage4-fix-${fixTag}-${cluster.id}] Skipping: remaining fix input budget ${remaining} < 150000 (used ${roundFixInputTotal}/${maxFixTotalInput}).`);
              budgetExceeded = true;
              break;
            }
            const clusterImages = (cluster.images || [])
              .map((p) => (path.isAbsolute(p) ? p : path.join(verifyDir, p)))
              .filter((p) => fs.existsSync(p) && !/^scene-.*-strip\.png$/i.test(path.basename(p)));

            const beforeCluster = snapshotDeckFiles(deckDir);
            const clusterPrompt = [
              `You are running a **tight, targeted single-cluster Stage 4 fix** inside \`${stagedDir}\` for cluster **\`${cluster.id}\`**.`,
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
              `4. **Do NOT run \`node\` or \`git\`** (this isolated workspace is not a git repository and the sandbox blocks \`node\`). The host runs \`node --check\` and \`superslide verify --gpu --strict\` right after your turn. If you want a delimiter check, run at most one \`/usr/bin/python3\` snippet.`,
              `5. **Stay lean (target ≤ 10–12 model turns; hard budget ≤ ${maxFixSessionTurns} turns and ≤ ${(maxFixSessionInput / 1e6).toFixed(1)}M uncached input):** skip \`update_steps\` overhead, locate the exact lines via targeted \`grep\` / line-range \`read_file\` (avoid repeatedly reading full files or \`packages/\`), apply minimal surgical \`edit_file\` updates, and finish promptly.`,
              ``,
              `Observable defects & goals for cluster **\`${cluster.id}\`** (how you implement each fix is up to you):`,
              ...cluster.items.map((it, idx) => `${idx + 1}. ${it}`),
            ].join("\n");

            const { record } = await invokeAgentStep({
              stepId,
              workspace: stagedDir,
              prompt: clusterPrompt,
              target: authorTarget,
              timeoutMs: 15 * 60_000,
              runRoot,
              summary,
              log,
              probedSet,
            });
            await assertProtectedUnchanged(stagedDir, baseline, stepId);
            const afterCluster = snapshotDeckFiles(deckDir);
            const changed = assertDeckEditScope(beforeCluster, afterCluster, clusterAllowed, stepId);
            changedRels = changed.map((c) => c.rel);
            if (changedRels.length > 0) anyChanged = true;
            imageCount = clusterImages.length;
            baseInputTokens = record.usage?.inputTokens ?? 0;
            baseTurns = record.modelTurns ?? 0;
            startingSyntaxAttempt = 0;
            candidateJsFiles = changed.filter((c) => c.kind !== "deleted" && c.rel.endsWith(".js")).map((c) => c.rel);

            pending = {
              stepId,
              cluster: cluster.id,
              scope: cluster.scope,
              changed: changedRels,
              failingFiles: candidateJsFiles,
              imageCount,
              modelTurns: baseTurns,
              inputTokens: baseInputTokens,
              syntaxRetries: 0,
              updatedAt: nowIso(),
            };
            progress.pendingSyntax[cluster.id] = pending;
            saveSummary();
          }

          // Host syntax check + scoped minimal retry loop on modified JS files (since sandbox blocks node).
          const synRes = await repairJsSyntaxWithRetries({
            deckDir,
            stagedDir,
            stepId,
            candidateRelFiles: candidateJsFiles,
            maxSyntaxRetries,
            startingAttempt: startingSyntaxAttempt,
            invokeRetry: async ({ stepId: retryStepId, prompt }) => {
              const { record: retryRecord } = await invokeAgentStep({
                stepId: retryStepId,
                workspace: stagedDir,
                prompt,
                target: authorTarget,
                timeoutMs: 5 * 60_000,
                runRoot,
                summary,
                log,
                probedSet,
              });
              return retryRecord;
            },
            assertProtected: (retryStepId) => assertProtectedUnchanged(stagedDir, baseline, retryStepId),
            onAttemptUpdate: ({ attempt, stepInputTokens, stepTurns, touchedFiles, remainingFailingFiles }) => {
              pending.changed = [...new Set([...pending.changed, ...touchedFiles])];
              pending.inputTokens += stepInputTokens;
              pending.modelTurns += stepTurns;
              pending.syntaxRetries = attempt;
              pending.failingFiles = remainingFailingFiles;
              pending.updatedAt = nowIso();
              saveSummary();
            },
            log,
          });

          const finalChanged = [...new Set([...changedRels, ...synRes.touchedFiles])];
          if (finalChanged.length > 0) anyChanged = true;
          const usedIn = baseInputTokens + synRes.retryInputTokens;
          const totalTurns = baseTurns + synRes.retryTurns;
          const totalSyntaxRetries = startingSyntaxAttempt + synRes.retriesUsed;
          roundFixInputTotal += usedIn;
          const overSessionIn = usedIn > maxFixSessionInput;
          const overSessionTurns = totalTurns > maxFixSessionTurns;
          const overTotalIn = roundFixInputTotal > maxFixTotalInput;
          const entry = {
            stepId,
            cluster: cluster.id,
            scope: cluster.scope,
            changed: finalChanged,
            imageCount,
            modelTurns: totalTurns,
            inputTokens: usedIn,
            syntaxRetries: totalSyntaxRetries,
            cumulativeInputTokens: roundFixInputTotal,
            withinBudget: !overSessionIn && !overSessionTurns && !overTotalIn,
            completedAt: nowIso(),
          };
          delete progress.pendingSyntax[cluster.id];
          progress.completed[cluster.id] = entry;
          saveSummary();
          fixBudgetLog.push(entry);
          log(
            `[${stepId}] changed=[${entry.changed.join(", ") || "none"}] imgs=${entry.imageCount} turns=${entry.modelTurns}/${maxFixSessionTurns} syntaxRetries=${totalSyntaxRetries} in=${usedIn}/${maxFixSessionInput} cumIn=${roundFixInputTotal}/${maxFixTotalInput} withinBudget=${entry.withinBudget}`
          );
          if (overTotalIn) {
            budgetExceeded = true;
            log(`WARN: Cumulative fix input budget reached (${roundFixInputTotal} > ${maxFixTotalInput}); halting further cluster fixes.`);
            break;
          }
        }
        return { ran: anyChanged, budgetExceeded };
      };

      const runSingleFreshCritic = async (criticLabel) => {
        const criticWs = nextUniqueSubdir(runRoot, `critic-s4-${criticLabel}`);
        ensureDir(criticWs);

        fs.copyFileSync(planPath, path.join(criticWs, "plan.md"));
        fs.copyFileSync(path.join(hostInputDir, "prompt.txt"), path.join(criticWs, "prompt.txt"));
        copyTreeClean(path.join(hostInputDir, "sources"), path.join(criticWs, "sources"));
        fs.copyFileSync(craftDocPath, path.join(criticWs, "craft.md"));
        fs.copyFileSync(narrativeDocPath, path.join(criticWs, "narrative.md"));
        for (const name of ["script-sheet.md", "verify-report.json"]) {
          const p = path.join(verifyDir, name);
          if (fs.existsSync(p)) fs.copyFileSync(p, path.join(criticWs, name));
        }
        for (const srcPng of listVerifyPngs(verifyDir)) {
          fs.copyFileSync(srcPng, path.join(criticWs, path.basename(srcPng)));
        }
        const leakedJs = listFilesRecursive(criticWs).filter((f) => f.endsWith(".js"));
        if (leakedJs.length > 0) {
          throw new Error(`Leaked JS files in Stage 4 blind critic dir: ${leakedJs.join(", ")}`);
        }

        const criticDocs = listFilesRecursive(criticWs).filter((f) => !f.endsWith(".png"));
        const criticPngs = listFilesRecursive(criticWs).filter((f) => f.endsWith(".png"));
        const { scopes: validScopes } = describeVerifyScopes(verifyDir);
        const validScopeKeys = validScopes.map((s) => s.scope);

        const criticPrompt = [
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
          `1. **Visual Craft (` + "`craft.md`" + ` Section 4)**: No external reference thumbnail images are bundled in this isolated run; apply the strict \`9.5/10\` theatrical keynote craft scale candidly without "no bugs = 8.4" inflation. Write a brief "Gap vs. 9.5 Anchor" note per scene before assigning scores. Check all 5 hard auto-FAIL craft vetoes (\`VETO-TOY\`, \`VETO-PLAQUE\`, \`VETO-WALLPAPER\`, \`VETO-FLAT-TRANS\`, \`VETO-ARTIFACT\`) and score all 7 axes.`,
          `2. **Narrative Craft (` + "`narrative.md`" + ` Section 5)**: Grade \`script-sheet.md\` against \`plan.md\` (**Layer 1A** locked truth/causal contract), \`prompt.txt\`, and \`sources/\` (welcome legitimate Stage 2–3 Lookdev Discovery Right visual upgrades from Layer 1B). For \`standalone\`, Section 1 Bare Screen-Copy Read-Through MUST stand alone without hidden \`notes[]\`. Check all 5 hard auto-FAIL narrative vetoes (\`VETO-UNGROUNDED\`, \`VETO-SHUFFLABLE\`, \`VETO-BROCHURE\`, \`VETO-DECOR-METAPHOR\`, \`VETO-REDUNDANT-VO\`) and score all 5 axes.`,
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

        const { result: cRes } = await invokeAgentStep({
          stepId: `04-stage4-critic-${criticLabel}`,
          workspace: criticWs,
          prompt: criticPrompt,
          target: criticTarget,
          timeoutMs: 20 * 60_000,
          runRoot,
          summary,
          log,
          probedSet,
        });

        const parsed = extractLastJsonBlock(cRes.text);
        const evalRes = evaluateStage4Verdict(parsed, { minVisualMean, minNarrativeMean, confirmCeiling });
        const verdictEntry = { round: criticLabel, ...evalRes, parsed };
        summary.stage4Verdicts.push(verdictEntry);
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        log(`[stage4-gate-${criticLabel}] pass=${evalRes.pass} visMean=${evalRes.visualMean ?? "n/a"} navMean=${evalRes.narrativeMean ?? "n/a"} — ${evalRes.reason}`);
        return { cRes, parsed, evalRes };
      };

      const nextRoundBase = summary.stage4Verdicts.filter((v) => !String(v.round).includes("confirm")).length;

      if (startWithStage4Fix) {
        const lastVerdict = summary.stage4Verdicts[summary.stage4Verdicts.length - 1];
        const built = buildFixClustersFromCritique(lastVerdict?.parsed, deckDir, verifyDir, globalAllowedFiles);
        if (built.missingSchema) {
          throw new Error("Last saved Stage 4 verdict does not contain structured `fix_groups`; run `--from stage4` so a fresh blind critic emits structured groups.");
        }
        if (built.unknownScopes.length) {
          log(`WARN: Ignored unrecognized fix_groups scope(s): ${built.unknownScopes.join(", ")}`);
        }
        const initialClusters = built.clusters;
        const fixTag = `r${nextRoundBase + 1}`;
        log(`[stage4-fix] Running initial clustered fix (${fixTag}): ${initialClusters.map((c) => `${c.scope}[${c.allowedFiles.join(",")}|${c.images.length}img]`).join(" · ") || "none"}`);
        await runClusteredFixes(initialClusters, fixTag, String(lastVerdict?.round || ""));
        if (globalAllowedFiles) {
          assertDeckEditScope(preRoundDeckSnap, snapshotDeckFiles(deckDir), globalAllowedFiles, `stage4-fix-${fixTag}-total`);
        }
        latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage4-after-fix-${fixTag}.log`), log);
        const a4 = checkVerifyStrictA4(latestVerifyRes);
        summary.verifyHistory.push({ stage: `stage4-fix-${fixTag}`, ok: latestVerifyRes.proc.ok, a4Pass: a4.pass, a4Failures: a4.failures, summary: latestVerifyRes.info.summary });
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        log(`[stage4-a4-${fixTag}] pass=${a4.pass}${a4.failures.length ? ` — ${a4.failures.join("; ")}` : ""}`);
        if (!latestVerifyRes.proc.ok || !latestVerifyRes.info.passed) {
          throw new Error(`Strict GPU verify failed after clustered fix ${fixTag}: ${latestVerifyRes.info.summary}`);
        }
      }

      let s4Passed = false;
      for (let localRound = 1; localRound <= maxS4Rounds; localRound++) {
        const roundNum = nextRoundBase + localRound;
        const label = `r${roundNum}`;
        const primary = await runSingleFreshCritic(label);
        let activeCritiqueRound = label;

        if (primary.evalRes.pass) {
          if (primary.evalRes.needsConfirm) {
            log(`[stage4-gate-${label}] Visual mean ${primary.evalRes.visualMean} is in [${minVisualMean}, ${confirmCeiling}); running independent confirmation critic (A2)...`);
            const confirm = await runSingleFreshCritic(`${label}-confirm`);
            if (confirm.evalRes.pass) {
              s4Passed = true;
              break;
            }
            log(`[stage4-gate-${label}-confirm] Confirmation critic FAILED: ${confirm.evalRes.reason}`);
            primary.parsed = confirm.parsed;
            primary.evalRes = confirm.evalRes;
            activeCritiqueRound = `${label}-confirm`;
          } else {
            s4Passed = true;
            break;
          }
        }

        if (localRound < maxS4Rounds) {
          const nextTag = `r${roundNum + 1}`;
          const built = buildFixClustersFromCritique(primary.parsed, deckDir, verifyDir, globalAllowedFiles);
          if (built.unknownScopes.length) {
            log(`WARN: Ignored unrecognized fix_groups scope(s): ${built.unknownScopes.join(", ")}`);
          }
          const nextClusters = built.clusters;
          log(`[stage4-fix] Round ${label} failed; derived ${nextClusters.length} cluster(s) for ${nextTag}: ${nextClusters.map((c) => `${c.scope}[${c.allowedFiles.join(",")}|${c.images.length}img]`).join(" · ") || "none"}`);
          const { ran, budgetExceeded } = await runClusteredFixes(nextClusters, nextTag, activeCritiqueRound);
          if (!ran) {
            log(`[stage4-fix] Stopping early: ${budgetExceeded ? "fix token budget exhausted" : "no permitted in-scope fix clusters remained"}.`);
            break;
          }
          if (globalAllowedFiles) {
            assertDeckEditScope(preRoundDeckSnap, snapshotDeckFiles(deckDir), globalAllowedFiles, `stage4-fix-${nextTag}-total`);
          }
          latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage4-after-fix-${nextTag}.log`), log);
          const a4 = checkVerifyStrictA4(latestVerifyRes);
          summary.verifyHistory.push({ stage: `stage4-fix-${nextTag}`, ok: latestVerifyRes.proc.ok, a4Pass: a4.pass, a4Failures: a4.failures, summary: latestVerifyRes.info.summary });
          fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
          log(`[stage4-a4-${nextTag}] pass=${a4.pass}${a4.failures.length ? ` — ${a4.failures.join("; ")}` : ""}`);
          if (!latestVerifyRes.proc.ok || !latestVerifyRes.info.passed) {
            throw new Error(`Strict GPU verify failed after clustered fix ${nextTag}: ${latestVerifyRes.info.summary}`);
          }
        }
      }

      summary.stage4Passed = s4Passed;
      summary.fixBudget = {
        totalUncachedInput: roundFixInputTotal,
        maxFixTotalInput,
        maxFixSessionInput,
        maxFixSessionTurns,
        allWithinBudget: roundFixInputTotal <= maxFixTotalInput && fixBudgetLog.every((e) => e.withinBudget),
        sessions: fixBudgetLog,
      };
      if (globalAllowedFiles) {
        summary.roundChangedFiles = assertDeckEditScope(preRoundDeckSnap, snapshotDeckFiles(deckDir), globalAllowedFiles, "stage4-round-end");
      }

      if (!s4Passed) {
        log(`WARN: Stage 4 Blind Critic did not pass within ${maxS4Rounds} round(s); repo copy-back will be BLOCKED (B4).`);
        summary.status = "completed_critic_below_bar";
      }
      fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
      if (stopIdx === 3) {
        if (summary.status === "running") summary.status = "stopped_after_stage4";
        summary.finishedAt = nowIso();
        fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
        return;
      }
    }

    // ------------------------------------------------------------------
    // BUILD & GATED COPY BACK (B4)
    // ------------------------------------------------------------------
    if (fromIdx <= 4 && stopIdx >= 4) {
      if (!latestVerifyRes) {
        latestVerifyRes = { proc: { ok: true, code: 0 }, info: summarizeVerifyReport(verifyDir) };
      }
      const a4Check = checkVerifyStrictA4(latestVerifyRes);
      const copyGate = canCopyBackToRepo({
        stage4Passed: Boolean(summary.stage4Passed),
        a4Passed: a4Check.pass,
        noCopyBack: Boolean(flags["no-copy-back"]),
        forceCopyBack: Boolean(flags["force-copy-back"]),
      });
      summary.a4Check = a4Check;
      summary.copyBackGate = copyGate;

      log("--- BUILD: Offline Single-File HTML + Thumbnails (inside staged workspace) ---");
      const outRel = `dist/${slug}.html`;
      const buildRes = await runHostCommand(
        process.execPath,
        ["cli/superslide.js", "build", `decks/${slug}`, "--thumbs", "--gpu", "--out", outRel],
        { cwd: stagedDir, timeoutMs: 8 * 60_000, logFile: path.join(hostLogsDir, "build.log") }
      );
      log(`[host-build] exit=${buildRes.code} elapsed=${buildRes.elapsedSec}s`);
      if (!buildRes.ok) {
        throw new Error(`Host build failed:\n${(buildRes.stderr + "\n" + buildRes.stdout).slice(-3000)}`);
      }
      const stagedHtml = path.join(stagedDir, outRel);
      const htmlBytes = fs.statSync(stagedHtml).size;
      summary.outputs.stagedDeckDir = deckDir;
      summary.outputs.stagedHtml = stagedHtml;
      summary.outputs.stagedVerifyDir = verifyDir;
      summary.outputs.htmlBytes = htmlBytes;

      await assertProtectedUnchanged(stagedDir, baseline, "final-build");

      if (copyGate.allowed) {
        const repoDeckDir = path.join(REPO_ROOT, "decks", slug);
        const repoDistDir = ensureDir(path.join(REPO_ROOT, "dist"));
        const repoHtml = path.join(repoDistDir, `${slug}.html`);
        fs.rmSync(repoDeckDir, { recursive: true, force: true });
        fs.cpSync(deckDir, repoDeckDir, {
          recursive: true,
          filter: (src) => path.basename(src) !== ".superslide-verify",
        });
        fs.copyFileSync(stagedHtml, repoHtml);
        summary.outputs.repoDeckDir = repoDeckDir;
        summary.outputs.repoHtml = repoHtml;
        summary.outputs.copiedBackAt = nowIso();
        log(`Copied artifacts to ${repoDeckDir} and ${repoHtml} (${(htmlBytes / 1024).toFixed(1)} KB).`);
      } else {
        log(`Copy-back BLOCKED (${copyGate.reason}${a4Check.failures.length ? `; A4: ${a4Check.failures.join(", ")}` : ""}). Repo files left untouched; inspect staged output at ${stagedHtml}.`);
      }
    }

    if (summary.status === "running") summary.status = "completed";
    summary.finishedAt = nowIso();
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
    log(`=== DONE status=${summary.status} ===`);
  } catch (err) {
    summary.status = "failed";
    summary.error = err.message;
    summary.finishedAt = nowIso();
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
    log(`=== FAILED: ${err.message} ===`);
    process.exitCode = 1;
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  main();
}
