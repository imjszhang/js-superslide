#!/usr/bin/env node
/**
 * Compatibility shim — isolated orchestration now lives in `cli/isolated/`
 * and is exposed as `node cli/superslide.js run [list|status|resume|adopt]`.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIsolatedDeck } from "../cli/isolated/index.js";

export {
  assertDeckEditScope,
  assertProtectedUnchanged,
  buildFixClustersFromCritique,
  buildSyntaxRetryPrompt,
  canCopyBackToRepo,
  checkJsFilesSyntax,
  checkVerifyStrictA4,
  computeProtectedSnapshots,
  describeVerifyScopes,
  diffDeckSnapshots,
  evaluateStage4Verdict,
  hashTreeWithSymlinks,
  isValidBaselineSnapshot,
  listVerifyPngs,
  reconcileLegacyFixProgress,
  repairJsSyntaxWithRetries,
  resolveSceneFileMap,
  snapshotDeckFiles,
} from "../cli/isolated/index.js";

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runIsolatedDeck(process.argv.slice(2), { legacyMode: true }).catch((err) => {
    console.error(`Error: ${err?.message || err}`);
    process.exit(1);
  });
}
