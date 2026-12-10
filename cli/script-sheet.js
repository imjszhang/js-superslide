/**
 * Topic- and style-neutral narrative script exporter & structural oracle.
 *
 * Emits a plain-Markdown `script-sheet.md` that exposes a deck's bare argument
 * chain (screen copy, beat cadence, folio/page arc, optional `narrative` turn
 * metadata, spoken `notes[]`, and silent/active audio cues) so a human or
 * read-only Narrative Critic can judge story craft independently of graphics.
 */

import fs from "node:fs";
import path from "node:path";

const STAGE_DIR_RE = /[（(][^）)\n]{2,120}[）)]/;
const SEQUENTIAL_FOLIO_RE = /^0*(\d+)[A-Za-z]?$/;

/**
 * Pure structural checks on deck narrative cadence (zero LLM calls, zero topic bias).
 * Multi-scene cadence warnings activate on decks with >= 4 scenes so compact 1–3
 * scene lookdev slices remain unaffected.
 */
export function analyzeDeckNarrative(scenesMeta = [], { scoreSummary = null } = {}) {
  const beatCounts = [];
  const activeDurations = [];
  const folioArc = [];
  const polarityArc = [];
  const handoffChain = [];
  const continuityModes = new Set();
  const callbacks = [];
  const pivots = [];
  let totalBeats = 0;
  let delayedBeats = 0;
  let notedBeats = 0;
  let stageDirectionCount = 0;
  let declaredNarrativeScenes = 0;
  let missingTurnCount = 0;
  let missingHandoffCount = 0;
  let maxPolarityStreak = 0;
  let curPolarityStreak = 0;
  let prevPolarity = null;
  let estDurationSec = 0;
  let screenLineCount = 0;

  for (let i = 0; i < scenesMeta.length; i++) {
    const sc = scenesMeta[i];
    const beats = Array.isArray(sc.beats) ? sc.beats : [];
    const notes = Array.isArray(sc.notes) ? sc.notes : [];
    const nv = sc.narrative && typeof sc.narrative === "object" ? sc.narrative : null;
    beatCounts.push(beats.length);

    if (nv) {
      declaredNarrativeScenes++;
      if (nv.callback) callbacks.push({ id: sc.id, text: nv.callback });
      if (nv.role === "pivot" || nv.role === "complication" || nv.role === "tension" || nv.role === "tradeoff") {
        pivots.push({ id: sc.id, role: nv.role });
      }
    }
    const rawPol = sc.polarity || nv?.polarity || null;
    const normPol = typeof rawPol === "string" && rawPol.trim() ? rawPol.trim().toLowerCase() : null;
    polarityArc.push(normPol);
    if (normPol) {
      if (normPol === prevPolarity) curPolarityStreak++;
      else {
        prevPolarity = normPol;
        curPolarityStreak = 1;
      }
      if (curPolarityStreak > maxPolarityStreak) maxPolarityStreak = curPolarityStreak;
    } else {
      prevPolarity = null;
      curPolarityStreak = 0;
    }

    if (i > 0) {
      const handoff = nv?.handoff || null;
      const continuity =
        typeof nv?.continuity === "string" && nv.continuity.trim()
          ? nv.continuity.trim().toLowerCase()
          : null;
      if (continuity) continuityModes.add(continuity);
      handoffChain.push({
        from: scenesMeta[i - 1].id,
        to: sc.id,
        enterWith: sc.enterWith || "fade",
        continuity,
        handoff,
      });
      if (declaredNarrativeScenes > 0) {
        const turn = nv?.connector || nv?.turn || nv?.because;
        if (!turn) missingTurnCount++;
        if (!handoff && !continuity) missingHandoffCount++;
      }
    }

    for (let b = 0; b < beats.length; b++) {
      const beat = beats[b] || {};
      totalBeats++;
      const delay = Number(beat.delay || 0);
      if (delay > 0) delayedBeats++;
      const dur = Number(beat.dur || 0);
      if (dur > 0) activeDurations.push(dur);
      estDurationSec += delay + dur + Number(beat.hold ?? 2);
      const pageVal = beat.page ?? `${i + 1}`;
      folioArc.push(String(pageVal));
      const note = typeof notes[b] === "string" ? notes[b].trim() : "";
      if (note.length > 0) {
        notedBeats++;
        if (STAGE_DIR_RE.test(note)) stageDirectionCount++;
      }
    }

    const lines = collectSceneScreenLines(sc);
    screenLineCount += lines.length;
  }

  const minBeats = beatCounts.length ? Math.min(...beatCounts) : 0;
  const maxBeats = beatCounts.length ? Math.max(...beatCounts) : 0;
  const beatCountSpread = maxBeats - minBeats;
  const notesCoverage = totalBeats > 0 ? Number((notedBeats / totalBeats).toFixed(3)) : 1;
  const minActiveDur = activeDurations.length ? Math.min(...activeDurations) : 0;
  const maxActiveDur = activeDurations.length ? Math.max(...activeDurations) : 0;
  const durationRatio =
    minActiveDur > 0.01 ? Number((maxActiveDur / minActiveDur).toFixed(2)) : null;

  const folioMechanical =
    folioArc.length >= 4 &&
    folioArc.every((label) => SEQUENTIAL_FOLIO_RE.test(label.trim()));

  const issues = [];
  if (scenesMeta.length >= 4 && maxBeats <= 2) {
    issues.push({
      level: "WARN",
      code: "UNIFORM_TWO_BEAT",
      detail: `Every scene has <= 2 beats (${beatCounts.join("/")}) — reserve 3–4 beat escalating proof ladders for key turning points instead of repeating enter -> headline.`,
    });
  } else if (scenesMeta.length >= 5 && beatCountSpread === 0) {
    issues.push({
      level: "WARN",
      code: "FLAT_BEAT_COUNT",
      detail: `All ${scenesMeta.length} scenes share the exact same beat count (${minBeats}) — vary scene depth between sharp breathers and multi-step arguments.`,
    });
  }

  if (scenesMeta.length >= 4 && notesCoverage < 0.7) {
    issues.push({
      level: "WARN",
      code: "MISSING_NOTES",
      detail: `Only ${notedBeats}/${totalBeats} beats (${Math.round(notesCoverage * 100)}%) include spoken notes[] / pacing cues.`,
    });
  }

  if (declaredNarrativeScenes > 0 && missingTurnCount > 0) {
    issues.push({
      level: "WARN",
      code: "UNCONNECTED_TURNS",
      detail: `${missingTurnCount} transition(s) omit narrative.connector / turn linking why the next scene must follow the previous one.`,
    });
  }

  if (scenesMeta.length >= 5 && durationRatio !== null && durationRatio < 1.8) {
    issues.push({
      level: "WARN",
      code: "DURATION_RANGE_NARROW",
      detail: `Beat active durations sit in a narrow band (${minActiveDur.toFixed(1)}s–${maxActiveDur.toFixed(1)}s, ratio=${durationRatio}x < 1.8x) — mix quick punches with sustained unfolds.`,
    });
  }

  if (
    scoreSummary &&
    scenesMeta.length >= 4 &&
    scoreSummary.hasScore &&
    scoreSummary.silentScenes.length === 0
  ) {
    issues.push({
      level: "INFO",
      code: "NO_SILENT_CUE",
      detail:
        'Score plays continuously across every scene (no `null` / `"silence"` entry in `score.map`) — optional: use a stripped drop or intentional silence if the genre benefits from acoustic contrast.',
    });
  }

  if (scenesMeta.length >= 4 && declaredNarrativeScenes > 0 && callbacks.length === 0) {
    issues.push({
      level: "INFO",
      code: "MISSING_CALLBACK",
      detail:
        "No scene declares `narrative.callback` — optional: revisit or transform an opening question, axis, metric, object, rhyme, or folio in the closing act.",
    });
  }

  if (scenesMeta.length >= 4 && declaredNarrativeScenes > 0 && missingHandoffCount > 0) {
    issues.push({
      level: "INFO",
      code: "MISSING_HANDOFF",
      detail: `${missingHandoffCount} transition(s) omit \`narrative.continuity\` (\`object | axis | portal | rhyme\`) and \`narrative.handoff\` describing how adjacent scenes link visually.`,
    });
  }

  if (scenesMeta.length >= 4 && maxPolarityStreak >= 3) {
    issues.push({
      level: "INFO",
      code: "POLARITY_STREAK",
      detail: `${maxPolarityStreak} consecutive scenes share the same declared \`polarity\` (${polarityArc.map((p) => p || "?").join(" → ")}) — consider a tonal or density contrast shift if unintentional.`,
    });
  }

  if (scenesMeta.length >= 4 && totalBeats >= 8 && delayedBeats === 0) {
    issues.push({
      level: "INFO",
      code: "NO_VISUAL_DELAY",
      detail:
        "All beats use `delay: 0` — optional: `deck.js` supports native `beat.delay` when visual-first breathing serves the scene's energy (fine to omit in brisk keynote runs).",
    });
  }

  const warnCount = issues.filter((x) => x.level === "WARN").length;
  return {
    status: warnCount > 0 ? "WARN" : "PASS",
    sceneCount: scenesMeta.length,
    totalBeats,
    delayedBeats,
    estDurationSec: Number(estDurationSec.toFixed(1)),
    beatCounts,
    beatCountSpread,
    minBeats,
    maxBeats,
    durationRatio,
    notesCoverage,
    notedBeats,
    stageDirectionCount,
    screenLineCount,
    folioMechanical,
    folioArc,
    polarityArc,
    maxPolarityStreak,
    handoffChain,
    continuityModes: [...continuityModes],
    callbacks,
    pivots,
    declaredNarrativeScenes,
    silentScenes: scoreSummary?.silentScenes || [],
    warnings: issues.filter((x) => x.level === "WARN").map((x) => `[${x.code}] ${x.detail}`),
    issues,
  };
}

function collectSceneScreenLines(sc) {
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const clean = String(raw || "")
      .replace(/\\n/g, " / ")
      .replace(/\s*\n\s*/g, " / ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  if (Array.isArray(sc.beatScreenTexts)) {
    for (const list of sc.beatScreenTexts) {
      if (Array.isArray(list)) list.forEach(push);
    }
  }
  if (Array.isArray(sc.screenTexts)) {
    sc.screenTexts.forEach(push);
  }
  return out;
}

function formatFolioPreview(arc) {
  if (!arc.length) return "(none)";
  if (arc.length <= 16) return arc.join(" → ");
  return [...arc.slice(0, 8), "…", ...arc.slice(-6)].join(" → ");
}

/**
 * Render a pure-Markdown script sheet suitable for table reads and blind Narrative Critic review.
 */
export function renderScriptSheetMarkdown({
  title = "",
  deckDir = "",
  sourceMode = "runtime",
  scenesMeta = [],
  narrative = null,
  rhythm = null,
  scoreSummary = null,
  canvasTextureCount = null,
} = {}) {
  const nav = narrative || analyzeDeckNarrative(scenesMeta, { scoreSummary });
  const heading = title || (deckDir ? path.basename(deckDir) : "SuperSlide Deck");
  const lines = [];

  lines.push(`# Script Sheet — ${heading}`);
  lines.push("");
  lines.push(
    `- **Scenes**: ${nav.sceneCount} · **Beats**: ${nav.totalBeats} (${nav.beatCounts.join(" / ") || "0"}) · **Est. Active+Hold**: ~${Math.round(nav.estDurationSec)}s · **Source**: ${sourceMode}`
  );
  if (deckDir) {
    const hasPlan = fs.existsSync(path.join(deckDir, "plan.md"));
    const hasBrief = fs.existsSync(path.join(deckDir, "brief.md"));
    const hasScript = fs.existsSync(path.join(deckDir, "script.md"));
    if (hasPlan) {
      lines.push("- **Planning Doc**: `plan.md` (found)");
    } else if (hasBrief || hasScript) {
      lines.push(
        `- **Planning Docs (legacy)**: \`brief.md\` (${hasBrief ? "found" : "missing"}) · \`script.md\` (${hasScript ? "found" : "missing"})`
      );
    } else {
      lines.push("- **Planning Doc**: `plan.md` (missing)");
    }
  }
  if (typeof canvasTextureCount === "number") {
    const texWarn =
      canvasTextureCount > 8
        ? " *(WARN: heavy 3D texture/plaque count — prefer pure GLSL/geometry + 2D overlay)*"
        : "";
    lines.push(`- **3D CanvasTexture Calls**: ${canvasTextureCount}${texWarn}`);
  }
  if (rhythm) {
    const cvStr = rhythm.beatCv === null || rhythm.beatCv === undefined ? "n/a" : rhythm.beatCv.toFixed(2);
    lines.push(
      `- **Rhythm**: ${rhythm.status} (beatCV=${cvStr}, nonFade=${Math.round((rhythm.nonFadeRatio ?? 1) * 100)}%, customTr=${rhythm.customTransitionCount ?? 0})`
    );
  }
  lines.push(
    `- **Narrative Check**: **${nav.status}** · notes coverage ${nav.notedBeats}/${nav.totalBeats} (${Math.round(nav.notesCoverage * 100)}%) · pacing/stage cues: ${nav.stageDirectionCount} · beat dur ratio: ${nav.durationRatio ?? "n/a"}×`
  );
  lines.push(
    `- **Folio / Page Arc**${nav.folioMechanical ? " *(sequential)*" : " *(custom)*"}: \`${formatFolioPreview(nav.folioArc)}\``
  );
  if (scenesMeta.length >= 2) {
    const handoffParts = [scenesMeta[0].id];
    for (const h of nav.handoffChain || []) {
      const head = h.continuity ? `${h.enterWith} (${h.continuity})` : h.enterWith;
      const label = h.handoff ? `${head}: ${h.handoff}` : head;
      handoffParts.push(`─[${label}]→ ${h.to}`);
    }
    lines.push(`- **Visual Handoff Chain**: ${handoffParts.join(" ")}`);
  }
  if (scenesMeta.length) {
    const polAudioParts = scenesMeta.map((sc, idx) => {
      const med = sc.medium || "?";
      const pol = nav.polarityArc?.[idx] || sc.polarity || sc.narrative?.polarity || "?";
      const cueInfo = scoreSummary?.sceneCueMap?.[sc.id];
      const aud = !scoreSummary?.hasScore
        ? null
        : cueInfo === null
          ? "silence"
          : cueInfo || "default";
      return `\`${sc.id}\` (${aud ? `${med}/${pol}/${aud}` : `${med}/${pol}`})`;
    });
    lines.push(`- **Polarity & Audio Arc**: ${polAudioParts.join(" → ")}`);
  }
  const contSummary =
    Array.isArray(nav.continuityModes) && nav.continuityModes.length
      ? ` · continuity: ${nav.continuityModes.join(", ")}`
      : "";
  lines.push(
    `- **Breathing & Threads**: visual-first \`delay > 0\` on ${nav.delayedBeats ?? 0}/${nav.totalBeats} beats · callbacks: ${(nav.callbacks || []).length} · tension/pivot scenes: ${(nav.pivots || []).length}${contSummary}`
  );
  if (scoreSummary?.hasScore) {
    const silentLabel = scoreSummary.silentScenes.length
      ? scoreSummary.silentScenes.join(", ")
      : "none (continuous score)";
    lines.push(`- **Audio Score**: present · silent scenes: ${silentLabel}`);
  }
  if (nav.issues.length) {
    lines.push("");
    for (const iss of nav.issues) {
      lines.push(`> **[${iss.level}] \`${iss.code}\`**: ${iss.detail}`);
    }
  }

  lines.push("");
  lines.push("## 1. Bare Screen-Copy Read-Through (Standalone Test — Zero Visuals, Zero notes[])");
  lines.push("");
  lines.push(
    "_Read straight down in 30 seconds without looking at notes[] or visuals. For standalone/promo decks, the subject, stakes, and CTA must already be crystal clear here._"
  );
  lines.push("");
  for (let i = 0; i < scenesMeta.length; i++) {
    const sc = scenesMeta[i];
    const conn = sc.narrative?.connector || sc.narrative?.turn || "";
    const prefix = i === 0 ? "OPEN" : conn ? `↳ ${conn.toUpperCase()}` : "↳";
    const copy = collectSceneScreenLines(sc);
    const copyStr = copy.length ? copy.map((t) => `“${t}”`).join("  ·  ") : "_(visual-only / dynamic canvas text)_";
    lines.push(`${i + 1}. **${prefix}** \`${sc.id}\` (${sc.title || sc.id}): ${copyStr}`);
  }

  lines.push("");
  lines.push("## 2. Beat-by-Beat Script, Transitions & Staging Notes");
  for (let i = 0; i < scenesMeta.length; i++) {
    const sc = scenesMeta[i];
    const beats = Array.isArray(sc.beats) ? sc.beats : [];
    const notes = Array.isArray(sc.notes) ? sc.notes : [];
    const nv = sc.narrative && typeof sc.narrative === "object" ? sc.narrative : null;
    const med = sc.medium ? ` · medium=\`${sc.medium}\`` : "";
    const polVal = sc.polarity || nv?.polarity;
    const polTag = polVal ? ` · polarity=\`${polVal}\`` : "";
    const cueInfo = scoreSummary?.sceneCueMap?.[sc.id];
    const audioTag =
      cueInfo === undefined ? "" : cueInfo === null ? " · audio=`silence`" : ` · audio=\`${cueInfo}\``;

    lines.push("");
    lines.push(
      `### Scene ${String(i + 1).padStart(2, "0")} · \`${sc.id}\` — ${sc.title || sc.id}`
    );
    lines.push(
      `_enter=\`${sc.enterWith || "fade"}\`${med}${polTag} · beats=${beats.length}${audioTag}_`
    );
    if (nv) {
      const metaBits = [
        nv.role && `role: ${nv.role}`,
        (nv.connector || nv.turn) && `turn: ${nv.connector || nv.turn}`,
        nv.continuity && `continuity: ${nv.continuity}`,
        nv.proof && `proof: ${nv.proof}`,
        nv.handoff && `handoff: ${nv.handoff}`,
        nv.question && `question: ${nv.question}`,
        nv.claim && `claim: ${nv.claim}`,
        nv.evidence && `evidence: ${nv.evidence}`,
        nv.source && `source: ${nv.source}`,
        nv.callback && `callback: ${nv.callback}`,
      ].filter(Boolean);
      if (metaBits.length) {
        lines.push(`- **Narrative**: ${metaBits.join(" | ")}`);
      }
    }
    if (Array.isArray(sc.screenTexts) && sc.screenTexts.length && !sc.beatScreenTexts) {
      lines.push(
        `- **Declared Screen Strings**: ${collectSceneScreenLines(sc).map((t) => `“${t}”`).join(" · ")}`
      );
    }

    lines.push("");
    lines.push("| Beat | Folio | Timing (`delay + dur / hold`) | Screen Copy | Spoken `notes[]` & Pacing Cues |");
    lines.push("|---|---:|---|---|---|");
    for (let b = 0; b < beats.length; b++) {
      const beat = beats[b] || {};
      const pageVal = beat.page ?? `${i + 1}`;
      const timing = `${beat.delay || 0}s + ${beat.dur || 0}s / ${beat.hold ?? 2}s`;
      const bTexts = Array.isArray(sc.beatScreenTexts?.[b]) ? sc.beatScreenTexts[b] : [];
      const bTextStr = bTexts.length
        ? bTexts
            .map((t) => String(t).replace(/\s*\n\s*/g, " / ").replace(/\|/g, "\\|"))
            .join("<br>")
        : "—";
      const noteRaw = typeof notes[b] === "string" ? notes[b].trim() : "";
      const noteStr = noteRaw
        ? noteRaw.replace(/\r?\n/g, "<br>").replace(/\|/g, "\\|")
        : "_(empty)_";
      lines.push(`| B${b} | \`${pageVal}\` | ${timing} | ${bTextStr} | ${noteStr} |`);
    }
  }

  lines.push("");
  lines.push("## 3. Narrative Review Gate Checklist");
  lines.push("- [ ] **Grounding Test (`VETO-UNGROUNDED`)**: Matches `plan.md` (Layer 1A, or legacy `brief.md`) entity/audience/CTA; zero fabricated specs, metrics, dates, or quotes.");
  lines.push("- [ ] **Shuffle Test (`VETO-SHUFFLABLE`)**: Reordering middle scenes breaks causal logic.");
  lines.push("- [ ] **Brochure Test (`VETO-BROCHURE`)**: Concrete subject, stakes, turning point, and honest sourced/scoped anchors — zero hollow slogan lists.");
  lines.push("- [ ] **Metaphor Proof Test (`VETO-DECOR-METAPHOR`)**: Each visual device proves or scales the claim rather than decorating it.");
  lines.push("- [ ] **VO Tension Test (`VETO-REDUNDANT-VO`)**: Spoken `notes[]` add insight, evidence, caveat, or intentional silence instead of narrating visible motion.");
  lines.push("- [ ] **Standalone Bare-Screen Test**: For standalone HTML decks (no live speaker), Section 1 alone is self-explanatory without opening hidden `notes[]`.");
  lines.push("- [ ] **Callback & Closing Test**: An opening image, question, rule, or folio returns transformed by the finale.");
  lines.push("");
  return lines.join("\n");
}

function unquoteJsLiteral(raw) {
  if (!raw || raw.length < 2) return "";
  const q = raw[0];
  const inner = raw.slice(1, -1);
  if (q === '"') {
    try {
      return JSON.parse(raw);
    } catch {
      return inner;
    }
  }
  return inner
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\`/g, "`")
    .replace(/\\\\/g, "\\");
}

function extractBalancedBlock(src, openIdx, openCh, closeCh) {
  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (lineComment) {
      if (ch === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === "*" && next === "/") {
        blockComment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && next === "/") {
      lineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      blockComment = true;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) return src.slice(openIdx, i + 1);
    }
  }
  return null;
}

function parsePropString(src, key) {
  const re = new RegExp(`\\b${key}\\s*:\\s*("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`)`);
  const m = src.match(re);
  return m ? unquoteJsLiteral(m[1]) : null;
}

function parsePropArrayBlock(src, key) {
  const re = new RegExp(`\\b${key}\\s*:\\s*\\[`);
  const m = re.exec(src);
  if (!m) return null;
  return extractBalancedBlock(src, m.index + m[0].length - 1, "[", "]");
}

function parsePropObjectBlock(src, key) {
  const re = new RegExp(`\\b${key}\\s*:\\s*\\{`);
  const m = re.exec(src);
  if (!m) return null;
  return extractBalancedBlock(src, m.index + m[0].length - 1, "{", "}");
}

function parseStaticScore(deckDir) {
  const scorePath = path.join(deckDir, "score.js");
  if (!fs.existsSync(scorePath)) {
    return { hasScore: false, silentScenes: [], sceneCueMap: {} };
  }
  const src = fs.readFileSync(scorePath, "utf8");
  const mapBlock = parsePropObjectBlock(src, "map");
  const sceneCueMap = {};
  const silentScenes = [];
  if (mapBlock) {
    const entryRe = /(["']?[\w-]+["']?)\s*:\s*(null|false|"[^"]*"|'[^']*')/g;
    for (const m of mapBlock.matchAll(entryRe)) {
      const k = m[1].replace(/^["']|["']$/g, "");
      const rawV = m[2];
      const val =
        rawV === "null" || rawV === "false"
          ? null
          : unquoteJsLiteral(rawV);
      const normalized = val === null || val === "" || val === "silence" ? null : val;
      sceneCueMap[k] = normalized;
      if (normalized === null) silentScenes.push(k);
    }
  }
  return { hasScore: true, silentScenes, sceneCueMap };
}

function resolveOrderedSceneFiles(deckDir) {
  const indexPath = path.join(deckDir, "index.js");
  if (fs.existsSync(indexPath)) {
    const src = fs.readFileSync(indexPath, "utf8");
    const imports = new Map();
    const impRe = /import\s+\{\s*([^}]+)\s*\}\s+from\s+["'](\.[^"']+)["']/g;
    for (const m of src.matchAll(impRe)) {
      const rel = m[2];
      for (const spec of m[1].split(",")) {
        const parts = spec.trim().split(/\s+as\s+/);
        const local = (parts[1] || parts[0] || "").trim();
        if (local) imports.set(local, path.resolve(deckDir, rel));
      }
    }
    const arrBlock = parsePropArrayBlock(src, "scenes");
    if (arrBlock) {
      const ids = arrBlock
        .slice(1, -1)
        .split(",")
        .map((x) => x.replace(/\/\/.*$/gm, "").trim())
        .filter(Boolean);
      const files = ids.map((id) => imports.get(id)).filter((p) => p && fs.existsSync(p));
      if (files.length) return files;
    }
  }
  const scenesDir = path.join(deckDir, "scenes");
  if (!fs.existsSync(scenesDir)) return [];
  return fs
    .readdirSync(scenesDir)
    .filter((f) => f.endsWith(".js"))
    .sort()
    .map((f) => path.join(scenesDir, f));
}

function parseSceneFileStatic(filePath) {
  const src = fs.readFileSync(filePath, "utf8");
  const id = parsePropString(src, "id") || path.basename(filePath, ".js");
  const title = parsePropString(src, "title") || id;
  const medium = parsePropString(src, "medium");
  const enterWith = parsePropString(src, "enterWith") || "fade";

  const beats = [];
  const beatsBlock = parsePropArrayBlock(src, "beats");
  if (beatsBlock) {
    let i = 1;
    while (i < beatsBlock.length - 1) {
      if (beatsBlock[i] === "{") {
        const obj = extractBalancedBlock(beatsBlock, i, "{", "}");
        if (!obj) break;
        const num = (k, fallback) => {
          const m = obj.match(new RegExp(`\\b${k}\\s*:\\s*([0-9]+(?:\\.[0-9]+)?)`));
          return m ? Number(m[1]) : fallback;
        };
        const page = parsePropString(obj, "page");
        beats.push({
          dur: num("dur", 0),
          delay: num("delay", 0),
          hold: num("hold", 2),
          ...(page !== null ? { page } : {}),
        });
        i += obj.length;
      } else {
        i++;
      }
    }
  }

  const notes = [];
  const notesBlock = parsePropArrayBlock(src, "notes");
  if (notesBlock) {
    const litRe = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g;
    for (const m of notesBlock.matchAll(litRe)) {
      notes.push(unquoteJsLiteral(m[1]));
    }
  }

  let narrative = null;
  const navBlock = parsePropObjectBlock(src, "narrative");
  if (navBlock) {
    narrative = {};
    for (const k of ["role", "polarity", "connector", "turn", "because", "continuity", "proof", "handoff", "question", "claim", "evidence", "source", "callback"]) {
      const v = parsePropString(navBlock, k);
      if (v !== null) narrative[k] = v;
    }
  }

  const screenTexts = [];
  const textCallRe = /ctx\.text\(\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g;
  for (const m of src.matchAll(textCallRe)) {
    screenTexts.push(unquoteJsLiteral(m[1]));
  }
  const engraveRe = /drawEngravedText\([^,]+,\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g;
  for (const m of src.matchAll(engraveRe)) {
    screenTexts.push(unquoteJsLiteral(m[1]));
  }

  const canvasTextureCalls = (
    src.match(/\b(?:createSurfaceTexture|createCanvasTexture)\s*\(|new\s+THREE\.CanvasTexture\s*\(/g) || []
  ).length;

  return { id, title, medium, enterWith, beats, notes, narrative, screenTexts, canvasTextureCalls };
}

/**
 * Statically inspect a deck folder (no browser required) and return parsed metadata + narrative audit.
 */
export function extractStaticDeckScript(deckDir) {
  const absDir = path.resolve(deckDir);
  let title = path.basename(absDir);
  const cfgPath = path.join(absDir, "deck.config.js");
  if (fs.existsSync(cfgPath)) {
    const parsed = parsePropString(fs.readFileSync(cfgPath, "utf8"), "title");
    if (parsed) title = parsed;
  }
  const files = resolveOrderedSceneFiles(absDir);
  const scenesMeta = files.map(parseSceneFileStatic);
  const scoreSummary = parseStaticScore(absDir);
  const narrative = analyzeDeckNarrative(scenesMeta, { scoreSummary });
  const canvasTextureCount = scenesMeta.reduce((acc, s) => acc + (s.canvasTextureCalls || 0), 0);
  return { deckDir: absDir, title, scenesMeta, scoreSummary, narrative, canvasTextureCount };
}
