import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { assertDeckEditScope, ensureDir, nowIso, snapshotDeckFiles } from "./sandbox.js";

export function runHostCommand(cmd, args, { cwd, timeoutMs = 10 * 60_000, logFile = null } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5000).unref();
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (logFile) {
        ensureDir(path.dirname(logFile));
        fs.writeFileSync(
          logFile,
          `# cmd: ${cmd} ${args.join(" ")}\n# cwd: ${cwd}\n# code: ${code} signal: ${signal} timedOut: ${timedOut}\n\n--- STDOUT ---\n${stdout}\n\n--- STDERR ---\n${stderr}\n`,
          "utf8"
        );
      }
      resolve({
        ok: code === 0 && !timedOut,
        code,
        signal,
        timedOut,
        stdout,
        stderr,
        elapsedSec: Number(((Date.now() - started) / 1000).toFixed(1)),
      });
    });
  });
}

export async function checkJsFilesSyntax(deckDir, relFiles, stagedDir, runCmd = runHostCommand) {
  const unique = [
    ...new Set((relFiles || []).map((f) => f.replace(/^\.\//, "").split(path.sep).join("/"))),
  ]
    .filter((f) => f.endsWith(".js"))
    .sort();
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
    `4. **Do NOT run \`node\`, \`git\`, or \`superslide run\`** (sandbox blocks \`node\` and there is no git repo). Stay lean: read only the reported line ranges, apply minimal \`edit_file\` fixes, and finish immediately.`,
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
    throw new Error(
      `Syntax error in ${failures.map((f) => f.rel).join(", ")} after ${stepId} (after ${retriesUsed} syntax retr${retriesUsed === 1 ? "y" : "ies"}):\n${detail}`
    );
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
      (priorError.includes("Edit scope violation") || /protected|tamper|integrity violation/i.test(priorError))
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
