import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snapshotDirectory } from "js-agent-runtime";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = fs.realpathSync(path.resolve(__dirname, "..", ".."));

export const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

export const STAGED_CLI_EXCLUDES = ["isolated"];
export const STAGED_SKILL_AUTHOR_EXCLUDES = ["references/isolated-runner.md"];

export function getRunsBaseDir(env = process.env) {
  const custom = env.SUPERSLIDE_RUNS_DIR && String(env.SUPERSLIDE_RUNS_DIR).trim();
  if (!custom) return path.join(os.homedir(), ".cache", "js-superslide", "runs");
  if (custom === "~") return os.homedir();
  if (custom.startsWith("~/") || custom.startsWith("~\\")) {
    return path.join(os.homedir(), custom.slice(2));
  }
  return path.resolve(custom);
}

export function validateSlug(slug, label = "slug") {
  const val = String(slug ?? "").trim();
  if (!val || !SLUG_RE.test(val)) {
    throw new Error(
      `Invalid ${label} "${slug}". Must be a single lowercase identifier matching ${SLUG_RE} (no slashes, spaces, uppercase, or "..").`
    );
  }
  return val;
}

export function nowIso() {
  return new Date().toISOString();
}

export function makeLogger(logPath) {
  return (msg) => {
    const line = `[${nowIso()}] ${msg}`;
    console.log(line);
    fs.appendFileSync(logPath, line + "\n", "utf8");
  };
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function nextUniqueSubdir(parent, baseName) {
  let candidate = path.join(parent, baseName);
  let idx = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(parent, `${baseName}-try${idx}`);
    idx++;
  }
  return candidate;
}

function createExcludeFilter(rootDir, excludedRelPaths = []) {
  if (!excludedRelPaths.length) return undefined;
  const resolvedRoot = path.resolve(rootDir);
  const normalized = excludedRelPaths.map((rel) => rel.replace(/^\/+|\/+$/g, ""));
  return (src) => {
    const rel = path.relative(resolvedRoot, path.resolve(src)).split(path.sep).join("/");
    if (!rel || rel === ".") return true;
    return !normalized.some((ex) => rel === ex || rel.startsWith(`${ex}/`));
  };
}

export function copyTreeClean(src, dst, { exclude = [] } = {}) {
  fs.rmSync(dst, { recursive: true, force: true });
  const filter = createExcludeFilter(src, exclude);
  fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true, ...(filter ? { filter } : {}) });
}

export function copyProtectedReference(repoRoot, rel, dstDir, hostInputDir = null) {
  if (rel === "packages") {
    const src = path.join(repoRoot, "packages");
    if (!fs.existsSync(src)) return false;
    copyTreeClean(src, dstDir);
    return true;
  }
  if (rel === "cli") {
    const src = path.join(repoRoot, "cli");
    if (!fs.existsSync(src)) return false;
    copyTreeClean(src, dstDir, { exclude: STAGED_CLI_EXCLUDES });
    return true;
  }
  if (rel === "skills") {
    const src = path.join(repoRoot, "skills", "superslide-author");
    if (!fs.existsSync(src)) return false;
    ensureDir(dstDir);
    copyTreeClean(src, path.join(dstDir, "superslide-author"), {
      exclude: STAGED_SKILL_AUTHOR_EXCLUDES,
    });
    return true;
  }
  if (rel === "docs") {
    const archSrc = path.join(repoRoot, "docs", "ARCHITECTURE.md");
    if (!fs.existsSync(archSrc)) return false;
    ensureDir(dstDir);
    fs.copyFileSync(archSrc, path.join(dstDir, "ARCHITECTURE.md"));
    return true;
  }
  if (rel === "input" && hostInputDir && fs.existsSync(hostInputDir)) {
    copyTreeClean(hostInputDir, dstDir);
    return true;
  }
  return false;
}

export function cloneNodeModules(src, dst, log = () => {}) {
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

export function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

export function listDeckJsFiles(deckDir) {
  return listFilesRecursive(deckDir).filter((f) => f.endsWith(".js"));
}

export function listVerifyPngs(verifyDir) {
  return listFilesRecursive(verifyDir).filter(
    (f) => f.endsWith(".png") && !/^scene-.*-strip\.png$/i.test(path.basename(f))
  );
}

export function resolveCanonicalPath(targetPath) {
  const abs = path.resolve(targetPath);
  const tail = [];
  let cursor = abs;
  while (true) {
    try {
      const real = fs.realpathSync(cursor);
      return tail.length ? path.join(real, ...tail.reverse()) : real;
    } catch {
      const parent = path.dirname(cursor);
      if (parent === cursor) return abs;
      tail.push(path.basename(cursor));
      cursor = parent;
    }
  }
}

export function isPathInside(candidatePath, parentPath) {
  const rel = path.relative(resolveCanonicalPath(parentPath), resolveCanonicalPath(candidatePath));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function assertOutsideRepo(targetPath, repoRoot = REPO_ROOT, label = "runRoot") {
  const canonicalTarget = resolveCanonicalPath(targetPath);
  const canonicalRepo = resolveCanonicalPath(repoRoot);
  if (isPathInside(canonicalTarget, canonicalRepo) || isPathInside(canonicalRepo, canonicalTarget)) {
    throw new Error(
      `Invalid ${label} "${targetPath}" (resolves to "${canonicalTarget}"): must be disjoint from the repository root "${canonicalRepo}" (neither inside nor an ancestor of the repo) to preserve workspace isolation.`
    );
  }
  return canonicalTarget;
}

export function resolveRunRoot(
  idOrPath,
  { runsBaseDir = getRunsBaseDir(), repoRoot = REPO_ROOT, mustExist = true, requireOutsideRepo = true } = {}
) {
  const raw = String(idOrPath ?? "").trim();
  if (!raw) throw new Error("Provide a run ID or path to an isolated run directory.");

  const hasSep = raw.includes("/") || raw.includes("\\");
  const segments = raw.split(/[\\/]+/).filter(Boolean);
  let resolved;

  if (!path.isAbsolute(raw) && !raw.startsWith("./")) {
    if (raw === "." || raw === ".." || segments.includes("..")) {
      throw new Error(`Invalid run ID "${raw}": parent-directory traversal ("..") is not allowed.`);
    }
    if (!hasSep) {
      const canonicalBase = resolveCanonicalPath(runsBaseDir);
      resolved = path.join(canonicalBase, raw);
      if (!isPathInside(resolved, canonicalBase) || resolveCanonicalPath(resolved) === canonicalBase) {
        throw new Error(`Invalid run ID "${raw}": escapes runs directory "${canonicalBase}".`);
      }
    } else {
      resolved = path.resolve(raw);
    }
  } else {
    resolved = path.resolve(raw);
  }

  const canonical = requireOutsideRepo
    ? assertOutsideRepo(resolved, repoRoot, "runRoot")
    : resolveCanonicalPath(resolved);

  if (mustExist) {
    if (!fs.existsSync(canonical) || !fs.statSync(canonical).isDirectory()) {
      throw new Error(`Isolated run directory not found: ${canonical}`);
    }
  }
  return canonical;
}

function formatRunTimestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`;
}

export function createFreshRunRoot(
  slug,
  { explicitRunRoot = null, runsBaseDir = getRunsBaseDir(), repoRoot = REPO_ROOT } = {}
) {
  const safeSlug = validateSlug(slug);
  if (explicitRunRoot) {
    const canonical = assertOutsideRepo(explicitRunRoot, repoRoot, "--run-root");
    if (
      fs.existsSync(path.join(canonical, "summary.json")) ||
      fs.existsSync(path.join(canonical, "staged"))
    ) {
      throw new Error(
        `Target --run-root already contains an isolated run: ${canonical}. Use "superslide run resume" to continue it.`
      );
    }
    ensureDir(canonical);
    return assertOutsideRepo(canonical, repoRoot, "--run-root");
  }
  const canonicalBase = assertOutsideRepo(runsBaseDir, repoRoot, "runs directory");
  ensureDir(canonicalBase);
  const stamp = formatRunTimestamp();
  const suffix = crypto.randomBytes(2).toString("hex");
  const candidate = path.join(canonicalBase, `${safeSlug}-${stamp}-${suffix}`);
  ensureDir(candidate);
  return assertOutsideRepo(candidate, repoRoot, "runRoot");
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
    const tmpRefRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ss-ref-snap-"));
    try {
      for (const rel of targets) {
        if (!snaps[rel]) continue;
        const filteredRef = path.join(tmpRefRoot, rel);
        const copied = copyProtectedReference(repoRoot, rel, filteredRef, hostInputDir);
        if (copied) {
          const refSnap = await snapshotDirectory(filteredRef);
          const stagedSha = JSON.parse(snaps[rel]).sha256;
          if (stagedSha !== refSnap.sha256) {
            throw new Error(`Cannot upgrade baseline: staged "${rel}" already differs from trusted filtered source in "${repoRoot}"`);
          }
        }
      }
    } finally {
      fs.rmSync(tmpRefRoot, { recursive: true, force: true });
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

export async function stageWorkspace(runRoot, brief, log = () => {}, { repoRoot = REPO_ROOT } = {}) {
  validateSlug(brief?.slug);
  assertOutsideRepo(runRoot, repoRoot, "runRoot");

  const stagedDir = ensureDir(path.join(runRoot, "staged"));
  const hostInputDir = ensureDir(path.join(runRoot, "input"));
  const hostSourcesDir = ensureDir(path.join(hostInputDir, "sources"));
  const stagedInputDir = ensureDir(path.join(stagedDir, "input"));
  const stagedSourcesDir = ensureDir(path.join(stagedInputDir, "sources"));

  fs.writeFileSync(path.join(runRoot, "brief.json"), JSON.stringify(brief, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(hostInputDir, "prompt.txt"), brief.prompt.trim() + "\n", "utf8");
  fs.writeFileSync(path.join(stagedInputDir, "prompt.txt"), brief.prompt.trim() + "\n", "utf8");
  const seenNames = new Set();
  for (const [name, content] of Object.entries(brief.sources || {})) {
    const safe = path.basename(name);
    if (!safe || safe === "." || safe === "..") {
      throw new Error(`Invalid source filename "${name}".`);
    }
    if (seenNames.has(safe)) {
      throw new Error(`Duplicate source filename "${safe}" in brief.sources.`);
    }
    seenNames.add(safe);
    fs.writeFileSync(path.join(hostSourcesDir, safe), String(content), "utf8");
    fs.writeFileSync(path.join(stagedSourcesDir, safe), String(content), "utf8");
  }

  fs.copyFileSync(path.join(repoRoot, "package.json"), path.join(stagedDir, "package.json"));
  copyProtectedReference(repoRoot, "packages", path.join(stagedDir, "packages"));
  copyProtectedReference(repoRoot, "cli", path.join(stagedDir, "cli"));
  copyProtectedReference(repoRoot, "skills", path.join(stagedDir, "skills"));
  copyProtectedReference(repoRoot, "docs", path.join(stagedDir, "docs"));
  ensureDir(path.join(stagedDir, "decks"));
  const repoNm = path.join(repoRoot, "node_modules");
  if (fs.existsSync(repoNm)) {
    cloneNodeModules(repoNm, path.join(stagedDir, "node_modules"), log);
  }

  // Sanity assertions: zero historical decks, inbox, git dir, orchestrator code, or outer runner docs inside staged
  const forbiddenPaths = [
    "inbox",
    ".git",
    path.join("cli", "isolated"),
    path.join("skills", "superslide-author", "references", "isolated-runner.md"),
  ];
  for (const forbidden of forbiddenPaths) {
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
  log(`Staged isolated workspace at ${stagedDir} (zero historical decks/inbox/.git/cli-isolated).`);
  return { stagedDir, hostInputDir, baseline };
}

export function prepareStage1CriticWorkspace({
  runRoot,
  round,
  hostInputDir,
  planPath,
  narrativeDocPath,
  deckDir,
  slug,
}) {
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
  return { criticWs, criticFiles: listFilesRecursive(criticWs) };
}

export function prepareStage4CriticWorkspace({
  runRoot,
  criticLabel,
  hostInputDir,
  planPath,
  craftDocPath,
  narrativeDocPath,
  verifyDir,
}) {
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

  const allFiles = listFilesRecursive(criticWs);
  return {
    criticWs,
    criticDocs: allFiles.filter((f) => !f.endsWith(".png")),
    criticPngs: allFiles.filter((f) => f.endsWith(".png")),
  };
}
