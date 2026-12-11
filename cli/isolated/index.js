import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { plan, probe, run } from "js-agent-runtime";
import {
  REPO_ROOT,
  assertDeckEditScope,
  assertOutsideRepo,
  assertProtectedUnchanged,
  computeProtectedSnapshots,
  createFreshRunRoot,
  diffDeckSnapshots,
  ensureDir,
  getRunsBaseDir,
  hashTreeWithSymlinks,
  isValidBaselineSnapshot,
  listDeckJsFiles,
  listFilesRecursive,
  listVerifyPngs,
  makeLogger,
  nextUniqueSubdir,
  nowIso,
  prepareStage1CriticWorkspace,
  prepareStage4CriticWorkspace,
  resolveRunRoot,
  snapshotDeckFiles,
  stageWorkspace,
  validateSlug,
} from "./sandbox.js";
import {
  buildFixClustersFromCritique,
  canCopyBackToRepo,
  checkVerifyStrictA4,
  describeVerifyScopes,
  evaluateStage1Verdict,
  evaluateStage4Verdict,
  extractLastJsonBlock,
  resolveSceneFileMap,
  stageOrderIndex,
} from "./routing.js";
import {
  buildSyntaxRetryPrompt,
  checkJsFilesSyntax,
  reconcileLegacyFixProgress,
  repairJsSyntaxWithRetries,
  runHostCommand,
} from "./recovery.js";
import {
  buildStage1AuthorPrompt,
  buildStage1CriticPrompt,
  buildStage1RevisePrompt,
  buildStage2FixPrompt,
  buildStage2HeroPrompt,
  buildStage3FixPrompt,
  buildStage3Part1Prompt,
  buildStage3Part2Prompt,
  buildStage4ClusterFixPrompt,
  buildStage4CriticPrompt,
} from "./prompts.js";

export {
  REPO_ROOT,
  assertDeckEditScope,
  assertOutsideRepo,
  assertProtectedUnchanged,
  buildFixClustersFromCritique,
  buildSyntaxRetryPrompt,
  canCopyBackToRepo,
  checkJsFilesSyntax,
  checkVerifyStrictA4,
  computeProtectedSnapshots,
  createFreshRunRoot,
  describeVerifyScopes,
  diffDeckSnapshots,
  evaluateStage1Verdict,
  evaluateStage4Verdict,
  getRunsBaseDir,
  hashTreeWithSymlinks,
  isValidBaselineSnapshot,
  listVerifyPngs,
  prepareStage1CriticWorkspace,
  prepareStage4CriticWorkspace,
  reconcileLegacyFixProgress,
  repairJsSyntaxWithRetries,
  resolveRunRoot,
  resolveSceneFileMap,
  snapshotDeckFiles,
  stageWorkspace,
  validateSlug,
};

export const DEFAULT_EXECUTABLES = {
  antigravity: "agy",
  codex: "codex",
  "claude-code": "claude",
};

export const DEFAULT_RUNTIME_CONFIG = {
  adapter: "antigravity",
  auth: "agy-login",
  model: "gemini-4-neon-xhigh",
  effort: "xhigh",
  authorPermission: "workspace-write",
  criticPermission: "read-only",
};

const BOOLEAN_FLAGS = new Set([
  "auto",
  "pause-after-stage1",
  "no-copy-back",
  "force-copy-back",
  "no-resume-fix-clusters",
  "html-only",
  "force",
  "help",
]);

const REPEATABLE_FLAGS = new Set(["source"]);
const VALUE_FLAGS = new Set([
  "brief",
  "slug",
  "title",
  "prompt",
  "run-root",
  "from",
  "stop-after",
  "decision",
  "adapter",
  "executable",
  "auth",
  "model",
  "effort",
  "author-permission",
  "critic-permission",
  "max-s1-rounds",
  "max-s2-fix",
  "max-s3-fix",
  "max-s4-rounds",
  "min-visual-mean",
  "min-narrative-mean",
  "confirm-ceiling",
  "max-fix-total-input",
  "max-fix-session-input",
  "max-fix-session-turns",
  "max-syntax-retries",
  "allowed-files",
]);
const KNOWN_FLAGS = new Set([...BOOLEAN_FLAGS, ...REPEATABLE_FLAGS, ...VALUE_FLAGS]);
const SUBCOMMANDS = new Set(["list", "status", "resume", "adopt"]);

export function parseIsolatedArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "-h") {
      flags.help = true;
      continue;
    }
    if (tok.startsWith("-") && !tok.startsWith("--")) {
      throw new Error(`Unknown short flag "${tok}". Run "node cli/superslide.js run --help" for usage.`);
    }
    if (!tok.startsWith("--")) {
      pos.push(tok);
      continue;
    }
    const eq = tok.indexOf("=");
    if (eq > 0) {
      const key = tok.slice(2, eq);
      const val = tok.slice(eq + 1);
      if (!KNOWN_FLAGS.has(key)) {
        throw new Error(`Unknown flag "--${key}". Run "node cli/superslide.js run --help" for usage.`);
      }
      if (BOOLEAN_FLAGS.has(key)) {
        throw new Error(`Boolean flag "--${key}" does not take a value.`);
      }
      if (REPEATABLE_FLAGS.has(key)) {
        (flags[key] ||= []).push(val);
      } else {
        flags[key] = val;
      }
      continue;
    }
    const key = tok.slice(2);
    if (!KNOWN_FLAGS.has(key)) {
      throw new Error(`Unknown flag "--${key}". Run "node cli/superslide.js run --help" for usage.`);
    }
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new Error(`Flag "--${key}" requires a value.`);
    }
    if (REPEATABLE_FLAGS.has(key)) {
      (flags[key] ||= []).push(next);
    } else {
      flags[key] = next;
    }
    i++;
  }
  return { pos, flags };
}

export function resolveExecutable(bin, { envPath = process.env.PATH || "", platform = process.platform } = {}) {
  const raw = String(bin || "").trim();
  if (!raw) return raw;
  if (raw.includes("/") || raw.includes("\\")) {
    return path.resolve(raw);
  }
  const dirs = String(envPath).split(path.delimiter).filter(Boolean);
  const exts =
    platform === "win32"
      ? String(process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, raw.endsWith(ext) ? raw : `${raw}${ext}`);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (platform !== "win32") fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        // continue scanning PATH
      }
    }
  }
  return raw;
}

export function loadBriefFromFlags(flags, { cwd = process.cwd() } = {}) {
  const hasInline = Boolean(flags.slug || flags.prompt || flags.title || flags.source?.length);
  if (flags.brief && hasInline) {
    throw new Error("Cannot combine --brief with --slug, --prompt, --title, or --source. Use either --brief <file.json> or inline flags.");
  }
  if (flags.brief) {
    const abs = path.resolve(cwd, flags.brief);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`Brief file not found: ${abs}`);
    }
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    const slug = validateSlug(parsed?.slug, "brief.slug");
    const prompt = String(parsed?.prompt ?? "").trim();
    if (!prompt) throw new Error(`Brief file "${abs}" requires a non-empty "prompt" string.`);
    const rawSources = parsed?.sources ?? {};
    if (typeof rawSources !== "object" || rawSources === null || Array.isArray(rawSources)) {
      throw new Error(`Brief file "${abs}" field "sources" must be an object mapping filename to text.`);
    }
    const sources = {};
    for (const [k, v] of Object.entries(rawSources)) {
      const base = path.basename(k);
      if (!base || base === "." || base === "..") {
        throw new Error(`Invalid source key "${k}" in brief file "${abs}".`);
      }
      if (Object.prototype.hasOwnProperty.call(sources, base)) {
        throw new Error(`Duplicate source filename "${base}" in brief file "${abs}".`);
      }
      sources[base] = String(v);
    }
    return {
      ...parsed,
      slug,
      title: String(parsed?.title || slug).trim() || slug,
      prompt,
      sources,
    };
  }

  if (!flags.slug || !flags.prompt) {
    throw new Error("Provide --brief <file.json> or both --slug <name> and --prompt <text>.");
  }
  const slug = validateSlug(flags.slug, "--slug");
  const prompt = String(flags.prompt).trim();
  if (!prompt) throw new Error("--prompt must be a non-empty string.");
  const title = String(flags.title || slug).trim() || slug;
  const sources = {};
  const seenOrigin = new Map();
  for (const rawPath of flags.source || []) {
    const abs = path.resolve(cwd, rawPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`Source file not found: ${abs}`);
    }
    const base = path.basename(abs);
    if (seenOrigin.has(base)) {
      throw new Error(
        `Duplicate --source filename "${base}" (${seenOrigin.get(base)} vs. ${abs}). Rename one source file so input/sources/ entries do not collide.`
      );
    }
    seenOrigin.set(base, abs);
    sources[base] = fs.readFileSync(abs, "utf8");
  }
  return { slug, title, prompt, sources };
}

function pickNumber(flagVal, savedVal, fallback, name) {
  const raw = flagVal !== undefined ? flagVal : savedVal !== undefined ? savedVal : fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value for --${name}: "${raw}".`);
  }
  return num;
}

export function resolveRunConfig(
  flags,
  savedConfig = null,
  { envPath = process.env.PATH || "", platform = process.platform } = {}
) {
  const saved = savedConfig && typeof savedConfig === "object" ? savedConfig : null;
  const adapter = flags.adapter ?? saved?.adapter ?? DEFAULT_RUNTIME_CONFIG.adapter;
  const adapterChanged = Boolean(flags.adapter && saved?.adapter && flags.adapter !== saved.adapter);
  const rawExecutable =
    flags.executable ??
    (!adapterChanged ? saved?.executable : undefined) ??
    DEFAULT_EXECUTABLES[adapter] ??
    adapter;
  const executable = resolveExecutable(rawExecutable, { envPath, platform });
  const auth = flags.auth ?? saved?.auth ?? DEFAULT_RUNTIME_CONFIG.auth;
  const model = flags.model ?? saved?.model ?? DEFAULT_RUNTIME_CONFIG.model;
  const effort =
    flags.effort === "none"
      ? undefined
      : flags.effort !== undefined
        ? flags.effort
        : saved && Object.prototype.hasOwnProperty.call(saved, "effort")
          ? saved.effort
          : DEFAULT_RUNTIME_CONFIG.effort;
  const authorPermission = flags["author-permission"] ?? saved?.authorPermission ?? DEFAULT_RUNTIME_CONFIG.authorPermission;
  const criticPermission = flags["critic-permission"] ?? saved?.criticPermission ?? DEFAULT_RUNTIME_CONFIG.criticPermission;
  const autoMode = flags["pause-after-stage1"]
    ? false
    : flags.auto
      ? true
      : typeof saved?.autoMode === "boolean"
        ? saved.autoMode
        : true;
  const maxS1Rounds = pickNumber(flags["max-s1-rounds"], saved?.maxS1Rounds, 2, "max-s1-rounds");
  const maxS2Fix = pickNumber(flags["max-s2-fix"], saved?.maxS2Fix, 2, "max-s2-fix");
  const maxS3Fix = pickNumber(flags["max-s3-fix"], saved?.maxS3Fix, 2, "max-s3-fix");
  const maxS4Rounds = pickNumber(flags["max-s4-rounds"], saved?.maxS4Rounds, 2, "max-s4-rounds");
  const minVisualMean = pickNumber(flags["min-visual-mean"], saved?.minVisualMean, 8.2, "min-visual-mean");
  const minNarrativeMean = pickNumber(flags["min-narrative-mean"], saved?.minNarrativeMean, 8.2, "min-narrative-mean");
  const confirmCeiling = pickNumber(flags["confirm-ceiling"], saved?.confirmCeiling, 8.4, "confirm-ceiling");
  const maxFixTotalInput = pickNumber(flags["max-fix-total-input"], saved?.maxFixTotalInput, 2_000_000, "max-fix-total-input");
  const maxFixSessionInput = pickNumber(flags["max-fix-session-input"], saved?.maxFixSessionInput, 1_000_000, "max-fix-session-input");
  const maxFixSessionTurns = pickNumber(flags["max-fix-session-turns"], saved?.maxFixSessionTurns, 25, "max-fix-session-turns");
  const maxSyntaxRetries = Math.max(
    0,
    pickNumber(flags["max-syntax-retries"], saved?.maxSyntaxRetries, 2, "max-syntax-retries")
  );
  const resumeFixClusters = flags["no-resume-fix-clusters"]
    ? false
    : typeof saved?.resumeFixClusters === "boolean"
      ? saved.resumeFixClusters
      : true;
  const globalAllowedFiles =
    flags["allowed-files"] !== undefined
      ? String(flags["allowed-files"]).split(",").map((s) => s.trim()).filter(Boolean)
      : saved?.globalAllowedFiles ?? null;

  return {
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
}

export function getFfmpegBin(env = process.env) {
  const custom = env.FFMPEG_PATH && String(env.FFMPEG_PATH).trim();
  return custom || "ffmpeg";
}

function hasFfmpeg(env = process.env) {
  try {
    execFileSync(getFfmpegBin(env), ["-version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

export function generateZoomCrops(verifyDir, log = () => {}, { env = process.env } = {}) {
  if (!hasFfmpeg(env) || !fs.existsSync(verifyDir)) return [];
  const ffmpeg = getFfmpegBin(env);
  const scenePngs = fs
    .readdirSync(verifyDir)
    .filter((f) => /^scene-\d+.*\.png$/i.test(f) && !/-evo\.png$/i.test(f) && !/-strip\.png$/i.test(f))
    .sort();
  const created = [];
  for (const file of scenePngs) {
    const src = path.join(verifyDir, file);
    const dst = path.join(verifyDir, `crop200-${file}`);
    try {
      execFileSync(
        ffmpeg,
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
    return {
      exists: false,
      passed: false,
      summary: "verify-report.json missing",
      craftWarnings: [],
      contIssues: [],
      legibilityIssues: [],
      narrativeWarnings: [],
      rhythmWarnings: [],
      errors: ["verify-report.json missing"],
      canvasTextureCount: 0,
    };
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

function appendHostNoteToPlan(planPath, heading, bodyLines) {
  const cur = fs.readFileSync(planPath, "utf8").trimEnd();
  const block = `\n\n---\n\n### ${heading}\n${bodyLines.join("\n")}\n`;
  fs.writeFileSync(planPath, cur + block, "utf8");
}

async function runHostVerify(stagedDir, slug, verifyDir, logFile, log, env = process.env) {
  fs.rmSync(verifyDir, { recursive: true, force: true });
  log(`[host-verify] Running: node cli/superslide.js verify decks/${slug} --gpu --strict --out ${verifyDir}`);
  const proc = await runHostCommand(
    process.execPath,
    ["cli/superslide.js", "verify", `decks/${slug}`, "--gpu", "--strict", "--out", verifyDir],
    { cwd: stagedDir, timeoutMs: 8 * 60_000, logFile }
  );
  const crops = generateZoomCrops(verifyDir, log, { env });
  const info = summarizeVerifyReport(verifyDir);
  log(`[host-verify] exit=${proc.code} elapsed=${proc.elapsedSec}s crops=${crops.length} | ${info.summary}`);
  return { proc, info, crops };
}

function formatVerifyFeedback(verifyRes, verifyDir) {
  const { proc, info } = verifyRes;
  const lines = [`Host verify command exited with code ${proc.code} (${info.summary}).`];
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

function fmtScore(val) {
  return typeof val === "number" && Number.isFinite(val) ? val.toFixed(2) : "n/a";
}

function readSummaryReadOnly(runRoot) {
  const summaryPath = path.join(runRoot, "summary.json");
  if (!fs.existsSync(summaryPath)) {
    throw new Error(`No summary.json found in isolated run directory: ${runRoot}`);
  }
  return JSON.parse(fs.readFileSync(summaryPath, "utf8"));
}

export function listIsolatedRuns({ runsBaseDir = getRunsBaseDir(), repoRoot = REPO_ROOT } = {}) {
  const canonicalBase = assertOutsideRepo(runsBaseDir, repoRoot, "runs directory");
  if (!fs.existsSync(canonicalBase)) return [];
  const entries = [];
  for (const dirent of fs.readdirSync(canonicalBase, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const runRoot = path.join(canonicalBase, dirent.name);
    const summaryPath = path.join(runRoot, "summary.json");
    const briefPath = path.join(runRoot, "brief.json");
    if (!fs.existsSync(summaryPath) && !fs.existsSync(briefPath)) continue;
    let summary = null;
    let brief = null;
    try {
      if (fs.existsSync(summaryPath)) summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
    } catch {
      continue;
    }
    try {
      if (!summary && fs.existsSync(briefPath)) brief = JSON.parse(fs.readFileSync(briefPath, "utf8"));
    } catch {
      continue;
    }
    const lastS4 = Array.isArray(summary?.stage4Verdicts) && summary.stage4Verdicts.length
      ? summary.stage4Verdicts[summary.stage4Verdicts.length - 1]
      : null;
    const startedAt = summary?.startedAt || fs.statSync(runRoot).mtime.toISOString();
    entries.push({
      runId: dirent.name,
      runRoot,
      slug: summary?.slug || brief?.slug || dirent.name,
      status: summary?.status || "initialized",
      startedAt,
      visualMean: lastS4?.visualMean ?? null,
      narrativeMean: lastS4?.narrativeMean ?? null,
      stage4Round: lastS4?.round ?? null,
    });
  }
  entries.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  return entries;
}

export function formatRunStatus(runRoot) {
  const s = readSummaryReadOnly(runRoot);
  const steps = Array.isArray(s.steps) ? s.steps : [];
  let totalSec = 0;
  let totalIn = 0;
  let totalOut = 0;
  let totalThink = 0;
  let totalCache = 0;
  for (const st of steps) {
    totalSec += Number(st.elapsedSec || 0);
    const u = st.usage || {};
    totalIn += Number(u.inputTokens || 0);
    totalOut += Number(u.outputTokens || 0);
    totalThink += Number(u.reasoningTokens || 0);
    totalCache += Number(u.cachedInputTokens || 0);
  }
  const s1List = (s.stage1Verdicts || []).map((v) => `r${v.round}:${v.pass ? "PASS" : "FAIL"}`);
  const s4List = (s.stage4Verdicts || []).map(
    (v) => `${v.round}:${v.pass ? "PASS" : "FAIL"}(${fmtScore(v.visualMean)}/${fmtScore(v.narrativeMean)})`
  );
  const lastVerify = Array.isArray(s.verifyHistory) && s.verifyHistory.length
    ? s.verifyHistory[s.verifyHistory.length - 1]
    : null;
  const cfg = s.config || {};
  const stagedHtml = s.outputs?.stagedHtml || (s.slug ? path.join(runRoot, "staged", "dist", `${s.slug}.html`) : null);
  const htmlExists = Boolean(stagedHtml && fs.existsSync(stagedHtml));
  const htmlKb = htmlExists ? `${(fs.statSync(stagedHtml).size / 1024).toFixed(1)} KB` : "not built";
  const progressEntries = Object.entries(s.stage4FixProgress || {}).map(
    ([tag, p]) => `${tag}(done=${Object.keys(p?.completed || {}).length},pendingSyntax=${Object.keys(p?.pendingSyntax || {}).length})`
  );

  const lines = [
    `Run:       ${path.basename(runRoot)}`,
    `Slug:      ${s.slug || "?"}${s.title && s.title !== s.slug ? ` (${s.title})` : ""}`,
    `Root:      ${runRoot}`,
    `Status:    ${s.status || "unknown"}${s.stage4Passed === true ? " (stage4=PASS)" : s.stage4Passed === false ? " (stage4=FAIL)" : ""}`,
    `Runtime:   adapter=${cfg.adapter || "?"} model=${cfg.model || "?"} effort=${cfg.effort ?? "none"} auto=${cfg.autoMode ?? "?"}`,
    `Stage 1:   ${s1List.length ? s1List.join(" · ") : "not run"}`,
    `Stage 4:   ${s4List.length ? s4List.join(" · ") : "not run"}`,
    `Verify:    ${lastVerify ? `[${lastVerify.stage}] ${lastVerify.summary}` : "not run"}`,
    `A4 Gate:   ${s.a4Check ? `${s.a4Check.pass ? "PASS" : "FAIL"}${s.a4Check.failures?.length ? ` (${s.a4Check.failures.join("; ")})` : ""}` : "not evaluated"}`,
    ...(progressEntries.length ? [`Fix Ckpt:  ${progressEntries.join(" · ")}`] : []),
    `Copy-Back: ${s.copyBackGate ? `${s.copyBackGate.allowed ? "ALLOWED" : "BLOCKED"} — ${s.copyBackGate.reason}` : "not evaluated"}`,
    `HTML:      ${htmlExists ? `${stagedHtml} (${htmlKb})` : "not built"}`,
    ...(s.outputs?.repoDeckDir ? [`Repo Deck: ${s.outputs.repoDeckDir}`] : []),
    ...(s.outputs?.repoHtml ? [`Repo HTML: ${s.outputs.repoHtml}`] : []),
    `Totals:    ${steps.length} step(s), ${(totalSec / 60).toFixed(1)} min, in=${totalIn.toLocaleString("en-US")} out=${totalOut.toLocaleString("en-US")} think=${totalThink.toLocaleString("en-US")} cache=${totalCache.toLocaleString("en-US")}`,
    ...(s.error ? [`Error:     ${String(s.error).split("\n")[0]}`] : []),
  ];
  return lines.join("\n");
}

export function adoptIsolatedRun(runRoot, { htmlOnly = false, force = false, repoRoot = REPO_ROOT } = {}) {
  if (htmlOnly && force) {
    throw new Error("Cannot combine --html-only with --force. Use --html-only for preview HTML only, or --force for full deck adoption.");
  }
  const s = readSummaryReadOnly(runRoot);
  const slug = validateSlug(s.slug, "summary.slug");
  const stagedDeckDir = path.join(runRoot, "staged", "decks", slug);
  const stagedHtml = path.join(runRoot, "staged", "dist", `${slug}.html`);
  const repoDeckDir = path.join(repoRoot, "decks", slug);
  const repoDistDir = path.join(repoRoot, "dist");
  const repoHtml = path.join(repoDistDir, `${slug}.html`);
  const passedGate = Boolean(s.stage4Passed) && Boolean(s.a4Check?.pass);

  if (htmlOnly) {
    if (!fs.existsSync(stagedHtml) || !fs.statSync(stagedHtml).isFile()) {
      throw new Error(`Staged HTML artifact not found: ${stagedHtml}`);
    }
    ensureDir(repoDistDir);
    fs.copyFileSync(stagedHtml, repoHtml);
    const bytes = fs.statSync(repoHtml).size;
    return {
      mode: "html-only",
      slug,
      passedGate,
      repoHtml,
      repoDeckDir: null,
      bytes,
      warning: passedGate ? null : "Preview only: this run did not pass both Stage 4 blind critic and A4 strict verify gates.",
    };
  }

  if (!passedGate && !force) {
    const reasons = [];
    if (!s.stage4Passed) reasons.push("Stage 4 blind critic did not pass");
    if (!s.a4Check?.pass) reasons.push(`A4 strict verify did not pass${s.a4Check?.failures?.length ? ` (${s.a4Check.failures.join(", ")})` : ""}`);
    throw new Error(
      `Refusing to adopt "${slug}": ${reasons.join("; ")}. Use --html-only to copy only dist/${slug}.html for preview, or --force to adopt decks/${slug} anyway.`
    );
  }
  if (fs.existsSync(repoDeckDir) && !force) {
    throw new Error(
      `Refusing to overwrite existing deck at ${repoDeckDir}. Pass --force to replace it.`
    );
  }
  if (!fs.existsSync(stagedDeckDir) || !fs.statSync(stagedDeckDir).isDirectory()) {
    throw new Error(`Staged deck directory not found: ${stagedDeckDir}`);
  }
  if (!fs.existsSync(stagedHtml) || !fs.statSync(stagedHtml).isFile()) {
    throw new Error(`Staged HTML artifact not found: ${stagedHtml}`);
  }

  fs.rmSync(repoDeckDir, { recursive: true, force: true });
  fs.cpSync(stagedDeckDir, repoDeckDir, {
    recursive: true,
    filter: (src) => path.basename(src) !== ".superslide-verify",
  });
  ensureDir(repoDistDir);
  fs.copyFileSync(stagedHtml, repoHtml);
  const bytes = fs.statSync(repoHtml).size;
  return {
    mode: force && !passedGate ? "forced" : "verified",
    slug,
    passedGate,
    repoHtml,
    repoDeckDir,
    bytes,
    warning: passedGate ? null : "Adopted via --force despite failing Stage 4 and/or A4 verification gate.",
  };
}

export function getIsolatedHelpText(subcmd = null) {
  if (subcmd === "list") {
    return [
      "Usage: node cli/superslide.js run list",
      "",
      "Lists isolated SuperSlide runs stored in SUPERSLIDE_RUNS_DIR (default: ~/.cache/js-superslide/runs).",
    ].join("\n");
  }
  if (subcmd === "status") {
    return [
      "Usage: node cli/superslide.js run status <runId|runRoot>",
      "",
      "Prints a read-only summary (status, Stage 1/4 verdicts, A4 gate, fix checkpoints, tokens, HTML path).",
    ].join("\n");
  }
  if (subcmd === "resume") {
    return [
      "Usage: node cli/superslide.js run resume <runId|runRoot> [options]",
      "",
      "Inherits runtime flags from summary.config; pass flags to override:",
      "  --from <stage1|stage2|stage3|stage4|stage4-fix|build>",
      "  --stop-after <stage1|stage2|stage3|stage4|build>",
      '  --decision "<Layer 1A lock & direction choice note>"',
      "  --max-s4-rounds <n>  --max-syntax-retries <n>  --no-resume-fix-clusters",
      "  --adapter <name>  --executable <bin|path>  --auth <mode>  --model <id>  --effort <level|none>",
      "  --no-copy-back  --force-copy-back",
    ].join("\n");
  }
  if (subcmd === "adopt") {
    return [
      "Usage: node cli/superslide.js run adopt <runId|runRoot> [--html-only] [--force]",
      "",
      "Copies verified outputs from a staged run into the repo (never mutates staged/).",
      "  (default)    Requires stage4Passed && a4Check.pass and refuses to overwrite an existing decks/<slug>.",
      "  --html-only  Copies only staged/dist/<slug>.html -> dist/<slug>.html (preview; leaves decks/ untouched).",
      "  --force      Overrides gate checks and replaces any existing decks/<slug>.",
    ].join("\n");
  }
  return [
    "Isolated SuperSlide Studio Runner (default mode: full autonomous --auto)",
    "",
    "Usage:",
    '  node cli/superslide.js run --slug <name> --prompt "<text>" [--title "<title>"] [--source <file>...] [options]',
    "  node cli/superslide.js run --brief <brief.json> [options]",
    "  node cli/superslide.js run list",
    "  node cli/superslide.js run status <runId|runRoot>",
    "  node cli/superslide.js run resume <runId|runRoot> [options]",
    "  node cli/superslide.js run adopt <runId|runRoot> [--html-only] [--force]",
    "",
    "Options:",
    "  --auto                      Run Stages 1-4 and build automatically (default)",
    "  --pause-after-stage1        Stop after Stage 1 PASS awaiting human direction sign-off",
    "  --run-root <dir>            Explicit run directory (must live outside the repo root)",
    "  --from <stage>              stage1 | stage2 | stage3 | stage4 | stage4-fix | build",
    "  --stop-after <stage>        stage1 | stage2 | stage3 | stage4 | build",
    "  --adapter <name>            Runtime adapter (default: antigravity)",
    "  --executable <bin|path>     Agent CLI executable (resolved via host PATH; default by adapter)",
    "  --auth <mode>               Auth mode (default: agy-login)",
    "  --model <id>                Model identifier (default: gemini-4-neon-xhigh)",
    "  --effort <level|none>       Reasoning effort (default: xhigh)",
    "  --max-s1-rounds <n>         Max Stage 1 blind critic rounds (default: 2)",
    "  --max-s2-fix <n>            Max Stage 2 verify fix rounds (default: 2)",
    "  --max-s3-fix <n>            Max Stage 3 verify fix rounds (default: 2)",
    "  --max-s4-rounds <n>         Max Stage 4 blind critic rounds (default: 2)",
    "  --min-visual-mean <n>       Stage 4 visual mean threshold (default: 8.2)",
    "  --min-narrative-mean <n>    Stage 4 narrative mean threshold (default: 8.2)",
    "  --confirm-ceiling <n>       Close-pass confirmation critic ceiling (default: 8.4)",
    "  --max-fix-total-input <n>   Max cumulative Stage 4 fix input tokens (default: 2000000)",
    "  --max-fix-session-input <n> Max input tokens per fix cluster session (default: 1000000)",
    "  --max-fix-session-turns <n> Max model turns per fix cluster session (default: 25)",
    "  --max-syntax-retries <n>    Scoped host node --check retries per fix cluster (default: 2)",
    "  --no-resume-fix-clusters    Ignore saved Stage 4 fix-cluster checkpoints",
    "  --allowed-files <csv>       Restrict Stage 4 edits to listed deck-relative files",
    "  --author-permission <mode>  Author sandbox permission (default: workspace-write)",
    "  --critic-permission <mode>  Critic sandbox permission (default: read-only)",
    "  --no-copy-back              Keep outputs strictly inside staged/",
    "  --force-copy-back           Copy back into repo even if Stage 4 / A4 gates fail",
    "",
    "Environment:",
    "  SUPERSLIDE_RUNS_DIR         Base folder for isolated runs (default: ~/.cache/js-superslide/runs)",
    "  FFMPEG_PATH                 Override ffmpeg binary for 200% zoom verification crops",
  ].join("\n");
}

async function executeWorkflow({ fresh, runRoot, briefInput, flags, env, repoRoot }) {
  const brief = fresh
    ? briefInput
    : JSON.parse(fs.readFileSync(path.join(runRoot, "brief.json"), "utf8"));
  const slug = validateSlug(brief?.slug, "brief.slug");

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

  const cfg = resolveRunConfig(flags, fresh ? null : summary.config, { envPath: env.PATH || "" });
  const {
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
  } = cfg;

  const fromStage = flags.from || "stage1";
  const stopStage = flags["stop-after"] || "build";
  if (stopStage === "stage4-fix") {
    throw new Error('--stop-after does not accept "stage4-fix"; use "stage4" or "build".');
  }
  const fromIdx = stageOrderIndex(fromStage);
  const startWithStage4Fix = fromStage === "stage4-fix";
  const stopIdx = stageOrderIndex(stopStage);
  if (fromIdx > stopIdx) {
    throw new Error(`Invalid stage range: --from "${fromStage}" comes after --stop-after "${stopStage}".`);
  }
  summary.config = cfg;

  const authorTarget = buildTarget({ name: "author", adapter, executable, permission: authorPermission, auth, model, effort });
  const criticTarget = buildTarget({ name: "blind-critic", adapter, executable, permission: criticPermission, auth, model, effort });

  let stagedDir;
  let hostInputDir;
  let baseline;
  if (fresh) {
    ({ stagedDir, hostInputDir, baseline } = await stageWorkspace(runRoot, brief, log, { repoRoot }));
  } else {
    stagedDir = path.join(runRoot, "staged");
    hostInputDir = path.join(runRoot, "input");
    baseline = JSON.parse(fs.readFileSync(path.join(runRoot, "baseline-snapshots.json"), "utf8"));
    if (!isValidBaselineSnapshot(baseline)) {
      baseline = await computeProtectedSnapshots(stagedDir, { repoRoot, hostInputDir });
      fs.writeFileSync(path.join(runRoot, "baseline-snapshots.json"), JSON.stringify(baseline), "utf8");
      log("Rebuilt & upgraded protected baseline snapshot with verified SHA-256 digests.");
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
    // STAGE 1: Decoupled plan.md + Read-Only Zero-Context Blind Critic
    if (fromIdx <= 0 && stopIdx >= 0) {
      log("--- STAGE 1: Author plan.md & 5 Binary Pass/Fail Blind Gate ---");
      const s1Prompt = buildStage1AuthorPrompt({
        stagedDir,
        skillPath,
        narrativeDocPath,
        stagedPromptPath,
        stagedSourceFiles,
        planPath,
      });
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
        saveSummary();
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
        const { criticWs, criticFiles } = prepareStage1CriticWorkspace({
          runRoot,
          round,
          hostInputDir,
          planPath,
          narrativeDocPath,
          deckDir,
          slug,
        });
        const criticPrompt = buildStage1CriticPrompt({ criticFiles });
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
        saveSummary();
        log(`[stage1-gate-r${round}] pass=${evalRes.pass} — ${evalRes.reason}`);

        if (evalRes.pass) {
          s1Passed = true;
          appendHostNoteToPlan(planPath, `Stage 1 Gate Result (Round ${round} · Host-Recorded)`, [
            `- Verdict: **PASS** (5/5 binary criteria verified by isolated read-only Blind Narrative Critic; model: \`${cRes.responseModel ?? model}\`)`,
            `- Summary: ${parsed.summary || "All 5 checks passed."}`,
            ...(autoMode
              ? [
                  `- Mode: **Autonomous (\`--auto\`)** — Layer 1A locked; proceed with the recommended Layer 1B direction and Stage 2 Hero Scene (record exact selection note when starting Stage 2).`,
                ]
              : []),
          ]);
          break;
        }

        if (round < maxS1Rounds) {
          const fixPrompt = buildStage1RevisePrompt({
            planPath,
            round,
            narrativeDocPath,
            stagedPromptPath,
            stagedSourceFiles,
            parsed,
            rawText: cRes.text,
            deckDir,
          });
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
        saveSummary();
        log(`Pausing after Stage 1 PASS. Inspect: ${planPath}`);
        log(`Resume with: node cli/superslide.js run resume ${runRoot} --from stage2 --decision "<chosen direction & Layer 1A lock confirmation>"`);
        return;
      }
    }

    // STAGE 2: Hero Scene Slice + Host GPU Verify Loop
    if (fromIdx <= 1 && stopIdx >= 1) {
      log("--- STAGE 2: Hero Scene Slice ---");
      const s2Prompt = buildStage2HeroPrompt({ stagedDir, skillPath, craftDocPath, planPath, deckDir, slug });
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

      let v2 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage2-r1.log"), log, env);
      summary.verifyHistory.push({ stage: "stage2", round: 1, ok: v2.proc.ok, summary: v2.info.summary });
      saveSummary();

      for (let fix = 1; fix <= maxS2Fix && needsStage2Fix(v2); fix++) {
        const feedback = formatVerifyFeedback(v2, verifyDir);
        const fixPrompt = buildStage2FixPrompt({ slug, feedback, deckDir });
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

        v2 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage2-r${fix + 1}.log`), log, env);
        summary.verifyHistory.push({ stage: "stage2", round: fix + 1, ok: v2.proc.ok, summary: v2.info.summary });
        saveSummary();
      }

      if (!v2.proc.ok || !v2.info.passed) {
        throw new Error(`Stage 2 Hero Scene failed strict GPU verification: ${v2.info.summary}`);
      }
      if (stopIdx === 1) {
        summary.status = "stopped_after_stage2";
        summary.finishedAt = nowIso();
        saveSummary();
        return;
      }
    }

    // STAGE 3: Complete Deck in 2 Incremental Passes + Transitions & Score
    if (fromIdx <= 2 && stopIdx >= 2) {
      log("--- STAGE 3: Complete Deck (2 Incremental Passes), Transitions & Score ---");
      const existingBeforeP1 = listFilesRecursive(deckDir).filter((f) => !f.includes(".superslide-verify"));
      const heroPngs = listVerifyPngs(verifyDir);

      if (listDeckJsFiles(path.join(deckDir, "scenes")).length <= 2) {
        const s3Part1Prompt = buildStage3Part1Prompt({
          stagedDir,
          skillPath,
          craftDocPath,
          narrativeDocPath,
          planPath,
          existingFiles: existingBeforeP1,
          heroPngs,
          deckDir,
        });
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

        const v3p1 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage3-part1.log"), log, env);
        summary.verifyHistory.push({ stage: "stage3-part1", round: 1, ok: v3p1.proc.ok, summary: v3p1.info.summary });
        saveSummary();
      } else {
        log("[stage3] Detected > 2 scene files already present; skipping Pass 1 and continuing with Pass 2.");
      }

      const existingBeforeP2 = listFilesRecursive(deckDir).filter((f) => !f.includes(".superslide-verify"));
      const p1Pngs = listVerifyPngs(verifyDir);
      const p1Summary = summarizeVerifyReport(verifyDir);
      const s3Part2Prompt = buildStage3Part2Prompt({
        stagedDir,
        skillPath,
        craftDocPath,
        narrativeDocPath,
        planPath,
        existingFiles: existingBeforeP2,
        p1Pngs,
        p1Summary,
        deckDir,
      });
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

      let v3 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage3-r1.log"), log, env);
      summary.verifyHistory.push({ stage: "stage3", round: 1, ok: v3.proc.ok, summary: v3.info.summary });
      saveSummary();

      for (let fix = 1; fix <= maxS3Fix && needsStage3Fix(v3); fix++) {
        const feedback = formatVerifyFeedback(v3, verifyDir);
        const fixPrompt = buildStage3FixPrompt({ slug, fix, maxS3Fix, feedback, deckDir });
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

        v3 = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage3-r${fix + 1}.log`), log, env);
        summary.verifyHistory.push({ stage: "stage3", round: fix + 1, ok: v3.proc.ok, summary: v3.info.summary });
        saveSummary();
      }

      if (!v3.proc.ok || !v3.info.passed) {
        throw new Error(`Stage 3 full deck failed strict GPU verification: ${v3.info.summary}`);
      }
      if (stopIdx === 2) {
        summary.status = "stopped_after_stage3";
        summary.finishedAt = nowIso();
        saveSummary();
        return;
      }
    }

    // STAGE 4: Clustered Targeted Fixes + Physically Isolated Blind Critic
    let latestVerifyRes = null;
    if (fromIdx <= 3 && stopIdx >= 3) {
      log("--- STAGE 4: Paired Blind Visual + Narrative Critic (Zero Source Code) ---");
      if (!fs.existsSync(path.join(verifyDir, "verify-report.json"))) {
        latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, "verify-stage4-pre.log"), log, env);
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
          Object.values(progress.pendingSyntax).flatMap((p) => (Array.isArray(p?.failingFiles) ? p.failingFiles : []))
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

          const doneEntry = progress.completed[cluster.id];
          if (doneEntry) {
            const unownedJs = clusterAllowed.filter((f) => f.endsWith(".js") && !pendingOwnedFiles.has(f));
            const unexpectedFails = await checkJsFilesSyntax(deckDir, unownedJs, stagedDir);
            if (unexpectedFails.length === 0) {
              const prevIn = doneEntry.inputTokens ?? 0;
              roundFixInputTotal += prevIn;
              fixBudgetLog.push({
                ...doneEntry,
                cumulativeInputTokens: roundFixInputTotal,
                withinBudget:
                  prevIn <= maxFixSessionInput &&
                  (doneEntry.modelTurns ?? 0) <= maxFixSessionTurns &&
                  roundFixInputTotal <= maxFixTotalInput,
                resumed: true,
              });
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
            const clusterPrompt = buildStage4ClusterFixPrompt({
              stagedDir,
              deckDir,
              cluster,
              clusterAllowed,
              clusterImages,
              maxFixSessionTurns,
              maxFixSessionInput,
            });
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
        const { criticWs, criticDocs, criticPngs } = prepareStage4CriticWorkspace({
          runRoot,
          criticLabel,
          hostInputDir,
          planPath,
          craftDocPath,
          narrativeDocPath,
          verifyDir,
        });
        const { scopes: validScopes } = describeVerifyScopes(verifyDir);
        const criticPrompt = buildStage4CriticPrompt({
          criticDocs,
          criticPngs,
          validScopeKeys: validScopes.map((s) => s.scope),
          minVisualMean,
          minNarrativeMean,
        });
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
        summary.stage4Verdicts.push({ round: criticLabel, ...evalRes, parsed });
        saveSummary();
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
        latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage4-after-fix-${fixTag}.log`), log, env);
        const a4 = checkVerifyStrictA4(latestVerifyRes);
        summary.verifyHistory.push({ stage: `stage4-fix-${fixTag}`, ok: latestVerifyRes.proc.ok, a4Pass: a4.pass, a4Failures: a4.failures, summary: latestVerifyRes.info.summary });
        saveSummary();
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
          latestVerifyRes = await runHostVerify(stagedDir, slug, verifyDir, path.join(hostLogsDir, `verify-stage4-after-fix-${nextTag}.log`), log, env);
          const a4 = checkVerifyStrictA4(latestVerifyRes);
          summary.verifyHistory.push({ stage: `stage4-fix-${nextTag}`, ok: latestVerifyRes.proc.ok, a4Pass: a4.pass, a4Failures: a4.failures, summary: latestVerifyRes.info.summary });
          saveSummary();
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
      saveSummary();
      if (stopIdx === 3) {
        if (summary.status === "running") summary.status = "stopped_after_stage4";
        summary.finishedAt = nowIso();
        saveSummary();
        return;
      }
    }

    // BUILD & GATED COPY BACK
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
      saveSummary();

      if (copyGate.allowed) {
        const adopted = adoptIsolatedRun(runRoot, { force: true, repoRoot });
        summary.outputs.repoDeckDir = adopted.repoDeckDir;
        summary.outputs.repoHtml = adopted.repoHtml;
        summary.outputs.copiedBackAt = nowIso();
        log(`Copied artifacts to ${adopted.repoDeckDir} and ${adopted.repoHtml} (${(htmlBytes / 1024).toFixed(1)} KB).`);
      } else {
        log(`Copy-back BLOCKED (${copyGate.reason}${a4Check.failures.length ? `; A4: ${a4Check.failures.join(", ")}` : ""}). Repo files left untouched; inspect staged output at ${stagedHtml}.`);
      }
    }

    if (summary.status === "running") summary.status = "completed";
    summary.finishedAt = nowIso();
    saveSummary();
    log(`=== DONE status=${summary.status} ===`);
  } catch (err) {
    summary.status = "failed";
    summary.error = err.message;
    summary.finishedAt = nowIso();
    saveSummary();
    log(`=== FAILED: ${err.message} ===`);
    process.exitCode = 1;
  }
}

export async function runIsolatedDeck(argv, { legacyMode = false, env = process.env, cwd = process.cwd(), repoRoot = REPO_ROOT } = {}) {
  const tokens = Array.isArray(argv) ? argv : [];
  if (tokens.length === 0) {
    console.log(getIsolatedHelpText());
    return;
  }
  const subcmd = !legacyMode && SUBCOMMANDS.has(tokens[0]) ? tokens[0] : null;
  const { pos, flags } = parseIsolatedArgs(subcmd ? tokens.slice(1) : tokens);

  if (flags.help) {
    console.log(getIsolatedHelpText(subcmd));
    return;
  }

  const runsBaseDir = getRunsBaseDir(env);

  const pickSingleTarget = (cmdName) => {
    if (pos.length > 1) {
      throw new Error(`Unexpected extra argument "${pos[1]}" for "run ${cmdName}".`);
    }
    if (pos[0] && flags["run-root"]) {
      throw new Error(`Pass either <runId|runRoot> or --run-root to "run ${cmdName}", not both.`);
    }
    return pos[0] || flags["run-root"];
  };

  if (subcmd === "list") {
    if (pos.length > 0) {
      throw new Error(`Unexpected argument "${pos[0]}" for "run list".`);
    }
    const runs = listIsolatedRuns({ runsBaseDir, repoRoot });
    if (!runs.length) {
      console.log(`No isolated runs found in ${runsBaseDir}.`);
      return;
    }
    for (const r of runs) {
      const score = r.stage4Round ? `s4-${r.stage4Round}=${fmtScore(r.visualMean)}/${fmtScore(r.narrativeMean)}` : "s4=n/a";
      console.log(`${r.runId}  ${r.slug}  ${r.status}  ${score}  ${r.startedAt}`);
    }
    return;
  }

  if (subcmd === "status") {
    const target = pickSingleTarget("status");
    const runRoot = resolveRunRoot(target, { runsBaseDir, repoRoot, mustExist: true });
    console.log(formatRunStatus(runRoot));
    return;
  }

  if (subcmd === "adopt") {
    const target = pickSingleTarget("adopt");
    const runRoot = resolveRunRoot(target, { runsBaseDir, repoRoot, mustExist: true });
    const res = adoptIsolatedRun(runRoot, {
      htmlOnly: Boolean(flags["html-only"]),
      force: Boolean(flags.force),
      repoRoot,
    });
    if (res.warning) console.warn(`WARN: ${res.warning}`);
    if (res.mode === "html-only") {
      console.log(`Copied preview HTML to ${res.repoHtml} (${(res.bytes / 1024).toFixed(1)} KB). Repo decks/ left untouched.`);
    } else {
      console.log(`Adopted "${res.slug}" (${res.mode}) to ${res.repoDeckDir} and ${res.repoHtml} (${(res.bytes / 1024).toFixed(1)} KB).`);
    }
    return;
  }

  if (subcmd === "resume") {
    const target = pickSingleTarget("resume");
    const runRoot = resolveRunRoot(target, { runsBaseDir, repoRoot, mustExist: true });
    await executeWorkflow({ fresh: false, runRoot, briefInput: null, flags, env, repoRoot });
    return;
  }

  if (pos.length > 0 && !legacyMode) {
    throw new Error(`Unknown "run" subcommand or unexpected argument "${pos[0]}". Run "node cli/superslide.js run --help" for usage.`);
  }

  const explicitRoot = flags["run-root"] ? String(flags["run-root"]) : null;
  const hasBriefInputs = Boolean(flags.brief || flags.slug || flags.prompt || flags.title || flags.source?.length);
  if (explicitRoot && !hasBriefInputs) {
    const runRoot = resolveRunRoot(explicitRoot, { runsBaseDir, repoRoot, mustExist: true });
    if (!fs.existsSync(path.join(runRoot, "brief.json"))) {
      throw new Error(`Existing run directory is missing brief.json: ${runRoot}`);
    }
    await executeWorkflow({ fresh: false, runRoot, briefInput: null, flags, env, repoRoot });
    return;
  }

  const briefInput = loadBriefFromFlags(flags, { cwd });
  const runRoot = createFreshRunRoot(briefInput.slug, { explicitRunRoot: explicitRoot, runsBaseDir, repoRoot });
  await executeWorkflow({ fresh: true, runRoot, briefInput, flags, env, repoRoot });
}
