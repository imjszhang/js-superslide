import fs from "node:fs";
import path from "node:path";
import { listFilesRecursive, listVerifyPngs } from "./sandbox.js";

export function stageOrderIndex(stage) {
  const order = ["stage1", "stage2", "stage3", "stage4", "stage4-fix", "build"];
  const idx = order.indexOf(stage);
  if (idx === -1) throw new Error(`Invalid stage "${stage}". Expected one of: ${order.join(", ")}`);
  return stage === "stage4-fix" ? 3 : idx;
}

export function extractLastJsonBlock(text) {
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

export function evaluateStage1Verdict(parsed) {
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
      buckets.set(key, {
        id: safeId,
        scope: key,
        kind: meta.kind,
        allowedFiles: mappedFiles,
        items: [],
        images: new Set(),
        defaultPngs: meta.defaultPngs,
      });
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
