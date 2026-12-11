import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveCue } from "../packages/superslide/src/audio/music.js";
import { buildSceneCheckpoints, buildEvoPlan } from "../cli/headless.js";
import {
  analyzeDeckNarrative,
  renderScriptSheetMarkdown,
  extractStaticDeckScript,
} from "../cli/script-sheet.js";
import { renderPlanTemplate, scaffoldNewDeck } from "../cli/superslide.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("resolveCue allows explicit silence entries to override defaultCue", () => {
  const score = {
    defaultCue: "main",
    map: {
      intro: null,
      pause: false,
      outro: "silence",
      blank: "",
      act2: "drive",
    },
    cues: {
      main() {},
      drive() {},
      intro() {},
    },
  };
  assert.equal(resolveCue(score, "intro"), null);
  assert.equal(resolveCue(score, "pause"), null);
  assert.equal(resolveCue(score, "outro"), null);
  assert.equal(resolveCue(score, "blank"), null);
  assert.equal(resolveCue(score, "act2"), "drive");
  assert.equal(resolveCue(score, "unmapped"), "main");
});

test("buildSceneCheckpoints and buildEvoPlan cover every settled beat for 1..6 beat scenes", () => {
  const mkScene = (n) => ({
    id: `s${n}`,
    beats: Array.from({ length: n }, (_, i) => ({ dur: 2 + i * 0.5, delay: 0.2, hold: 1.5 })),
  });

  const evo2 = buildEvoPlan(mkScene(2));
  assert.equal(evo2.cols, 2);
  assert.equal(evo2.rows, 2);
  assert.deepEqual(
    evo2.checkpoints.map((c) => c.label),
    ["B0 15%", "B0 HOLD", "B1 25%", "B1 HOLD"]
  );

  const evo3 = buildEvoPlan(mkScene(3));
  assert.deepEqual(
    evo3.checkpoints.map((c) => c.label),
    ["B0 20%", "B0 HOLD", "B1 HOLD", "B2 HOLD"]
  );

  const evo4 = buildEvoPlan(mkScene(4));
  assert.deepEqual(
    evo4.checkpoints.map((c) => c.label),
    ["B0 HOLD", "B1 HOLD", "B2 HOLD", "B3 HOLD"]
  );

  const evo5 = buildEvoPlan(mkScene(5));
  assert.equal(evo5.cols, 3);
  assert.equal(evo5.rows, 2);
  assert.equal(evo5.checkpoints.length, 5);
  assert.equal(evo5.checkpoints[4].label, "B4 HOLD");

  assert.equal(buildSceneCheckpoints(mkScene(4)).length, 6);
  assert.ok(buildSceneCheckpoints(mkScene(4)).some((c) => c.label === "B1 HOLD"));
});

test("analyzeDeckNarrative flags uniform 2-beat brochures on >=4 scenes and passes varied causal decks", () => {
  const brochure = Array.from({ length: 6 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `Slide ${i + 1}`,
    beats: [
      { dur: 3.4, delay: 0.2, hold: 1.8, page: `0${i + 1}` },
      { dur: 4.4, delay: 0.3, hold: 4.0, page: `0${i + 1}A` },
    ],
    notes: i < 2 ? ["Desc A", "Desc B"] : [],
  }));
  const resBad = analyzeDeckNarrative(brochure, {
    scoreSummary: { hasScore: true, silentScenes: [], sceneCueMap: {} },
  });
  assert.equal(resBad.status, "WARN");
  const codes = new Set(resBad.issues.map((x) => x.code));
  assert.ok(codes.has("UNIFORM_TWO_BEAT"));
  assert.ok(codes.has("MISSING_NOTES"));
  assert.ok(codes.has("DURATION_RANGE_NARROW"));
  assert.ok(codes.has("NO_SILENT_CUE"));
  assert.equal(resBad.folioMechanical, true);

  const varied = [
    {
      id: "open",
      title: "Hook",
      narrative: { role: "setup", claim: "Looks solid." },
      beats: [
        { dur: 1.0, hold: 3.0, page: "100%" },
        { dur: 2.5, hold: 2.5, page: "100%" },
      ],
      notes: ["Start plain. (Pause two seconds.)", "Now look at the footnote."],
    },
    {
      id: "crack",
      title: "Crack",
      narrative: { role: "tension", connector: "BUT", claim: "Most data stays locked." },
      beats: [
        { dur: 2.0, hold: 2.0, page: "1,792" },
        { dur: 3.2, hold: 2.5, page: "254" },
        { dur: 5.5, hold: 4.0, page: "123" },
      ],
      notes: ["Baseline.", "First drop.", "Only 123 replied with usable files."],
    },
    {
      id: "proof",
      title: "Proof",
      narrative: { role: "evidence", connector: "THEREFORE", claim: "Replication drops." },
      beats: [
        { dur: 2.2, hold: 2.0, page: "193" },
        { dur: 3.0, hold: 2.0, page: "50" },
        { dur: 4.5, hold: 3.0, page: "−85%" },
        { dur: 6.2, hold: 4.5, page: "15%" },
      ],
      notes: ["Start.", "Block.", "Shrink.", "Hold. (Wait.)"],
    },
    {
      id: "close",
      title: "Return",
      narrative: { role: "callback", connector: "SO", callback: "Returns to footnote." },
      beats: [
        { dur: 1.5, hold: 2.5, page: "1" },
        { dur: 4.0, hold: 5.0, page: "OPEN" },
      ],
      notes: ["Same line.", "Different ending."],
    },
  ];
  const resGood = analyzeDeckNarrative(varied, {
    scoreSummary: { hasScore: true, silentScenes: ["open"], sceneCueMap: { open: null } },
  });
  assert.equal(resGood.status, "PASS");
  assert.equal(resGood.stageDirectionCount, 2);
  assert.equal(resGood.folioMechanical, false);

  const md = renderScriptSheetMarkdown({ title: "Demo Essay", scenesMeta: varied, narrative: resGood });
  assert.match(md, /Bare Screen-Copy Read-Through/);
  assert.match(md, /Standalone Bare-Screen Test/);
  assert.match(md, /↳ BUT/);
  assert.match(md, /100% → 100% → 1,792/);
});

test("analyzeDeckNarrative leaves compact 3-scene lookdev slice clean", () => {
  const info = extractStaticDeckScript(path.join(REPO_ROOT, "decks/deep-time"));
  assert.equal(info.scenesMeta.length, 3);
  assert.equal(info.narrative.status, "PASS");
});

test("extractStaticDeckScript counts CanvasTexture calls and renderScriptSheetMarkdown reports plan.md and >8 plaque warnings", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-plan-"));
  try {
    fs.mkdirSync(path.join(tmp, "scenes"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "plan.md"), "# Plan\n", "utf8");
    fs.writeFileSync(path.join(tmp, "deck.config.js"), `export default { title: "Lean Test", entry: "index.js" };\n`, "utf8");
    const makeCalls = (n) =>
      Array.from({ length: n }, () => "createSurfaceTexture({})").join("\n    ");
    fs.writeFileSync(
      path.join(tmp, "scenes", "s01-a.js"),
      `export const s01 = { id: "a", beats: [{ dur: 1.5, hold: 2.0, page: "A" }], notes: ["N1"], create() { ${makeCalls(5)} return {}; } };\n`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "scenes", "s02-b.js"),
      `export const s02 = { id: "b", beats: [{ dur: 2.5, hold: 3.0, page: "B" }], notes: ["N2"], create() { ${makeCalls(5)} const t = new THREE.CanvasTexture(c); return {}; } };\n`,
      "utf8"
    );

    const info = extractStaticDeckScript(tmp);
    assert.equal(info.scenesMeta[0].canvasTextureCalls, 5);
    assert.equal(info.scenesMeta[1].canvasTextureCalls, 6);
    assert.equal(info.canvasTextureCount, 11);

    const md = renderScriptSheetMarkdown({
      title: info.title,
      deckDir: info.deckDir,
      sourceMode: "static",
      scenesMeta: info.scenesMeta,
      narrative: info.narrative,
      scoreSummary: info.scoreSummary,
      canvasTextureCount: info.canvasTextureCount,
    });
    assert.match(md, /\*\*Planning Doc\*\*: `plan\.md` \(found\)/);
    assert.match(md, /\*\*3D CanvasTexture Calls\*\*: 11 \*\(WARN:/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("analyzeDeckNarrative surfaces visual handoff, polarity streaks, callback absence, and visual-first delay advisories", () => {
  const flatScenes = [
    { id: "a", medium: "graphic", narrative: { role: "setup", polarity: "light" }, beats: [{ dur: 1.5, hold: 2 }, { dur: 2.0, hold: 2 }], notes: ["n1", "n2"] },
    { id: "b", medium: "tactile", enterWith: "cut", narrative: { role: "mechanism", polarity: "light", connector: "SO" }, beats: [{ dur: 2.5, hold: 2 }, { dur: 3.0, hold: 2 }], notes: ["n3", "n4"] },
    { id: "c", medium: "architectural", enterWith: "cut", narrative: { role: "evidence", polarity: "light", connector: "AND" }, beats: [{ dur: 2.0, hold: 2 }, { dur: 3.5, hold: 2 }], notes: ["n5", "n6"] },
    { id: "d", medium: "world", enterWith: "cut", narrative: { role: "choice", polarity: "dark", connector: "SO" }, beats: [{ dur: 3.0, hold: 3 }, { dur: 5.0, hold: 4 }], notes: ["n7", "n8"] },
  ];
  const resFlat = analyzeDeckNarrative(flatScenes);
  const infoCodes = new Set(resFlat.issues.filter((x) => x.level === "INFO").map((x) => x.code));
  assert.ok(infoCodes.has("MISSING_CALLBACK"));
  assert.ok(infoCodes.has("MISSING_HANDOFF"));
  assert.ok(infoCodes.has("POLARITY_STREAK"));
  assert.ok(infoCodes.has("NO_VISUAL_DELAY"));
  assert.equal(resFlat.maxPolarityStreak, 3);
  assert.equal(resFlat.delayedBeats, 0);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-handoff-"));
  try {
    fs.mkdirSync(path.join(tmp, "scenes"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "scenes", "s01-open.js"),
      `export const s01 = { id: "open", medium: "graphic", narrative: { role: "setup", polarity: "light", callback: "Plants PDF line" }, beats: [{ delay: 1.0, dur: 1.5, hold: 2.5, page: "PDF" }], notes: ["(Pause)"], create() { return {}; } };\n`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "scenes", "s02-drop.js"),
      `export const s02 = { id: "drop", medium: "world", enterWith: "crease-tear", narrative: { role: "tension", polarity: "dark", connector: "BUT", handoff: "Torn PDF sheet multiplies into 1,792 archived sheets" }, beats: [{ delay: 1.2, dur: 3.0, hold: 3.0, page: "1,792" }], notes: ["Evidence"], create() { return {}; } };\n`,
      "utf8"
    );
    const info = extractStaticDeckScript(tmp);
    assert.equal(info.scenesMeta[0].narrative.polarity, "light");
    assert.equal(info.scenesMeta[1].narrative.handoff, "Torn PDF sheet multiplies into 1,792 archived sheets");
    assert.equal(info.narrative.delayedBeats, 2);
    const md = renderScriptSheetMarkdown({ scenesMeta: info.scenesMeta, narrative: info.narrative });
    assert.match(md, /\*\*Visual Handoff Chain\*\*: open ─\[crease-tear: Torn PDF sheet multiplies into 1,792 archived sheets\]→ drop/);
    assert.match(md, /\*\*Polarity & Audio Arc\*\*: `open` \(graphic\/light\) → `drop` \(world\/dark\)/);
    assert.match(md, /visual-first `delay > 0` on 2\/2 beats · callbacks: 1 · tension\/pivot scenes: 1/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("analyzeDeckNarrative and static extractor support genre-neutral continuity and proof primitives", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-neutral-prim-"));
  try {
    fs.mkdirSync(path.join(tmp, "scenes"), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, "scenes", "s01-alert.js"),
      `export const s01 = { id: "alert", medium: "graphic", narrative: { role: "setup", polarity: "dark", proof: "primary-artifact", callback: "02:14 UTC spike" }, beats: [{ dur: 1.2, hold: 1.5, page: "02:11" }], notes: ["(Crisp entry.)"], create() { return {}; } };\n`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "scenes", "s02-trace.js"),
      `export const s02 = { id: "trace", medium: "world", enterWith: "axis-cut", narrative: { role: "complication", polarity: "mid", connector: "WHY", continuity: "axis", proof: "mechanism-test", handoff: "UTC axis persists into BGP graph" }, beats: [{ dur: 2.0, hold: 2.0, page: "02:14" }], notes: ["Root trigger."], create() { return {}; } };\n`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "scenes", "s03-zoom.js"),
      `export const s03 = { id: "zoom", medium: "architectural", enterWith: "lens-in", narrative: { role: "pivot", polarity: "dark", connector: "BUT", continuity: "portal", proof: "juxtaposition-cut" }, beats: [{ dur: 1.8, hold: 1.8, page: "02:19" }], notes: ["Canary skipped."], create() { return {}; } };\n`,
      "utf8"
    );
    fs.writeFileSync(
      path.join(tmp, "scenes", "s04-close.js"),
      `export const s04 = { id: "close", medium: "graphic", enterWith: "sweep", narrative: { role: "callback", polarity: "light", connector: "SO", continuity: "rhyme", proof: "interactive-probe" }, beats: [{ dur: 2.4, hold: 2.5, page: "02:58" }], notes: ["Hard guard."], create() { return {}; } };\n`,
      "utf8"
    );
    const info = extractStaticDeckScript(tmp);
    assert.equal(info.scenesMeta[1].narrative.continuity, "axis");
    assert.equal(info.scenesMeta[1].narrative.proof, "mechanism-test");
    assert.deepEqual(info.narrative.continuityModes, ["axis", "portal", "rhyme"]);
    assert.ok(!info.narrative.issues.some((x) => x.code === "MISSING_HANDOFF"));
    const md = renderScriptSheetMarkdown({ scenesMeta: info.scenesMeta, narrative: info.narrative });
    assert.match(md, /alert ─\[axis-cut \(axis\): UTC axis persists into BGP graph\]→ trace ─\[lens-in \(portal\)\]→ zoom ─\[sweep \(rhyme\)\]→ close/);
    assert.match(md, /continuity: axis, portal, rhyme/);
    assert.match(md, /proof: mechanism-test/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("renderPlanTemplate and scaffoldNewDeck generate minimal decoupled Stage 1 plan.md and marked smoke placeholders", () => {
  const plan = renderPlanTemplate("demo-talk");
  assert.match(plan, /# demo-talk — Stage 1 Plan \(`decks\/demo-talk\/plan\.md`\)/);
  assert.match(plan, /Layer 1A/);
  assert.match(plan, /Layer 1B/);
  assert.match(plan, /Truth Boundary & Delivery Mode/);
  assert.match(plan, /Do-Not-Invent/);
  assert.match(plan, /Causal Spine & Copy Intent/);
  assert.match(plan, /Lookdev Discovery Right/);
  assert.match(plan, /1 primary direction if the user already specified/);
  assert.match(plan, /5 binary `PASS`\/`FAIL` checks against verbatim prompt \+ raw sources \+ this plan/);
  assert.match(plan, /Sign-Off & Selection/);
  assert.match(plan, /Stage 2–3 Revision Notes/);
  assert.match(plan, /scenes\/cover\.js.*scenes\/stage\.js.*transitions\.js.*index\.js/);
  assert.doesNotMatch(
    plan,
    /ibl:|CanvasTexture|surface-peel|FocusMarker|InstancedMesh|stage\.volumetrics|8\.2|8\.0/i
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-new-deck-"));
  try {
    scaffoldNewDeck("demo-talk", { decksDir: tmp });
    const deckDir = path.join(tmp, "demo-talk");
    const planOnDisk = fs.readFileSync(path.join(deckDir, "plan.md"), "utf8");
    assert.equal(planOnDisk, plan);

    const info = extractStaticDeckScript(deckDir);
    const md = renderScriptSheetMarkdown({
      title: info.title,
      deckDir: info.deckDir,
      sourceMode: "static",
      scenesMeta: info.scenesMeta,
      narrative: info.narrative,
      scoreSummary: info.scoreSummary,
      canvasTextureCount: info.canvasTextureCount,
    });
    assert.match(md, /\*\*Planning Doc\*\*: `plan\.md` \(found\)/);
    assert.match(md, /VETO-UNGROUNDED.*`plan\.md` \(Layer 1A, or legacy `brief\.md`\)/);
    assert.doesNotMatch(md, /Matches `brief\.md`/);

    const coverSrc = fs.readFileSync(path.join(deckDir, "scenes", "cover.js"), "utf8");
    assert.doesNotMatch(coverSrc, /01 · CINEMA STAGE|<= 22-40|Opening Layer 1 scene|FocusMarker/);
    assert.match(coverSrc, /DRAFT PLACEHOLDER/);
    assert.match(coverSrc, /<= 25 CJK chars \/ <= 15 words/);

    const stageSrc = fs.readFileSync(path.join(deckDir, "scenes", "stage.js"), "utf8");
    assert.match(stageSrc, /smoke placeholder/i);
    assert.match(stageSrc, /DRAFT PLACEHOLDER/);
    assert.doesNotMatch(stageSrc, /02 · NATIVE 3D STAGE|Entered via 3D surface-peel|Beat 2 orbits the camera/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("analyzeDeckNarrative counts tradeoff role inside pivots alongside tension/complication/pivot", () => {
  const scenes = [
    { id: "s1", narrative: { role: "setup", polarity: "dark" }, beats: [{ dur: 1.2, hold: 1.5 }], notes: ["n1"] },
    { id: "s2", narrative: { role: "mechanism", polarity: "dark", connector: "THEREFORE" }, beats: [{ dur: 2.0, hold: 2.0 }], notes: ["n2"] },
    { id: "s3", narrative: { role: "tradeoff", polarity: "mid", connector: "BUT" }, beats: [{ dur: 1.8, hold: 2.2 }], notes: ["n3"] },
    { id: "s4", narrative: { role: "callback", polarity: "light", connector: "SO" }, beats: [{ dur: 1.5, hold: 2.5 }], notes: ["n4"] },
  ];
  const res = analyzeDeckNarrative(scenes);
  assert.deepEqual(res.pivots, [{ id: "s3", role: "tradeoff" }]);
});
