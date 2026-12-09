import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeDeckRhythm,
  computeFrameEnergy,
  buildEnergyMap,
  analyzePcm16Stereo,
  parseWavPcm16,
  evaluateVideoOracle,
  computeRgbDiff,
  analyzeSceneCraft,
  analyzeBoundaryContinuity,
} from "../cli/oracle.js";

test("analyzeDeckRhythm warns on uniform all-fade decks and passes varied decks", () => {
  const flatDeck = [
    { id: "s1", enterWith: "fade", beats: [{ dur: 2, hold: 2 }] },
    { id: "s2", enterWith: "fade", beats: [{ dur: 2, hold: 2 }] },
    { id: "s3", enterWith: "fade", beats: [{ dur: 2, hold: 2 }] },
    { id: "s4", enterWith: "fade", beats: [{ dur: 2, hold: 2 }] },
  ];
  const rFlat = analyzeDeckRhythm(flatDeck);
  assert.equal(rFlat.status, "WARN");
  assert.equal(rFlat.beatCv, 0);
  assert.equal(rFlat.nonFadeRatio, 0);
  assert.equal(rFlat.maxConsecutiveFades, 3);
  assert.equal(rFlat.customTransitionCount, 0);
  assert.deepEqual(rFlat.customTransitions, []);
  assert.equal(rFlat.warnings.length, 2);

  const dynamicDeck = [
    { id: "s1", enterWith: "fade", beats: [{ dur: 0.8, hold: 0.4 }] },
    { id: "s2", enterWith: "morph-rect", beats: [{ dur: 1.5, hold: 3.2 }] },
    { id: "s3", enterWith: "portal-in", beats: [{ dur: 1.0, hold: 0.6 }, { dur: 2.2, hold: 4.0 }] },
    { id: "s4", enterWith: "prism-wipe", beats: [{ dur: 1.4, hold: 2.8 }] },
  ];
  const rDyn = analyzeDeckRhythm(dynamicDeck);
  assert.equal(rDyn.status, "PASS");
  assert.ok(rDyn.beatCv >= 0.25);
  assert.equal(rDyn.nonFadeRatio, 1);
  assert.equal(rDyn.customTransitionCount, 1);
  assert.deepEqual(rDyn.customTransitions, ["prism-wipe"]);
  assert.equal(rDyn.warnings.length, 0);

  // When registeredTransitions is supplied, unregistered names warn and don't count as custom
  const rReg = analyzeDeckRhythm(dynamicDeck, {
    registeredTransitions: ["fade", "morph-rect", "portal-in"],
  });
  assert.equal(rReg.status, "WARN");
  assert.equal(rReg.customTransitionCount, 0);
  assert.deepEqual(rReg.unregisteredTransitions, ["prism-wipe"]);
  assert.ok(rReg.warnings.some((w) => w.includes('Unregistered transition "prism-wipe"')));
});

test("computeFrameEnergy and buildEnergyMap measure stillness and bursts accurately", () => {
  const diffs = [];
  // 45 still frames (1.5s @ 30fps)
  for (let i = 0; i < 45; i++) diffs.push(0.1);
  // Rapid motion burst
  diffs.push(12, 2, 14, 1, 11);
  // 10 moderate frames
  for (let i = 0; i < 10; i++) diffs.push(3.0);

  const energy = computeFrameEnergy(diffs, 30);
  assert.equal(energy.frameCount, 61);
  assert.equal(energy.stillRatio, 0.75);
  assert.equal(energy.longestQuietSec, 1.5);
  assert.equal(energy.peakDiff, 14);
  assert.equal(energy.bursts.length, 1);
  assert.equal(energy.bursts[0], 1.5);

  const map = buildEnergyMap(diffs, 30);
  assert.ok(map.includes("0.0s |"));
  assert.ok(map.length > 10);
});

test("analyzePcm16Stereo detects clean headroom, clipping, and silence", () => {
  const sr = 8000;
  const frames = 4000;

  const clean = new Int16Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    const v = Math.round(0.7 * 32767 * Math.sin(i * 0.1));
    clean[i * 2] = v;
    clean[i * 2 + 1] = -v;
  }
  const aClean = analyzePcm16Stereo(clean, sr, { maxPeakDb: -1.3 });
  assert.equal(aClean.passed, true);
  assert.equal(aClean.clippedSamples, 0);
  assert.ok(aClean.peakDb < -2.9 && aClean.peakDb > -3.3, `got ${aClean.peakDb}`);

  const clipped = new Int16Array(clean);
  clipped[10] = 32767;
  clipped[11] = -32768;
  const aClip = analyzePcm16Stereo(clipped, sr, { maxPeakDb: -1.3 });
  assert.equal(aClip.passed, false);
  assert.equal(aClip.clippedSamples, 2);

  const silent = new Int16Array(frames * 2);
  const aSilent = analyzePcm16Stereo(silent, sr);
  assert.equal(aSilent.quietRatio, 1);
});

test("parseWavPcm16 decodes standard stereo 16-bit WAV buffers", () => {
  const samples = [1000, -1000, 2500, -2500];
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(48000, 24);
  buf.writeUInt32LE(48000 * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  samples.forEach((s, i) => buf.writeInt16LE(s, 44 + i * 2));

  const parsed = parseWavPcm16(buf);
  assert.equal(parsed.channels, 2);
  assert.equal(parsed.sampleRate, 48000);
  assert.deepEqual(Array.from(parsed.samples), samples);
});

test("evaluateVideoOracle flags clipped audio as FAIL and high-motion unblurred render as WARN", () => {
  const diffs = [...Array(30).fill(0.1), 15, 12, 14, ...Array(30).fill(0.2)];

  const ok = evaluateVideoOracle({
    videoPath: "ok.mp4",
    fps: 30,
    diffs,
    audio: { peakDb: -2.8, clippedSamples: 0, rmsDb: -20, quietRatio: 0.2 },
    renderMeta: { shutterDeg: 180, samples: 6, gpu: true, adaptive: true, fastStillFrames: 30, frames: 64 },
  });
  assert.equal(ok.passed, true);
  assert.ok(ok.legs.every((l) => l.status === "PASS"));

  const badAudio = evaluateVideoOracle({
    videoPath: "clip.mp4",
    fps: 30,
    diffs,
    audio: { peakDb: 0, clippedSamples: 12, rmsDb: -6, quietRatio: 0 },
    renderMeta: { shutterDeg: 0, samples: 1, gpu: false },
  });
  assert.equal(badAudio.passed, false);
  assert.equal(badAudio.legs.find((l) => l.name === "audio").status, "FAIL");
  assert.equal(badAudio.legs.find((l) => l.name === "shutter").status, "WARN");

  const silent = evaluateVideoOracle({ videoPath: "silent.mp4", fps: 30, diffs, audio: null });
  assert.equal(silent.passed, true);
  assert.equal(silent.legs.find((l) => l.name === "audio").status, "SKIP");
});

test("analyzeSceneCraft detects prose overload, flat scale, left-split monotony, and stagnant scenes", () => {
  const mkRgb = (v) => new Array(30).fill(v);
  const pptCraft = analyzeSceneCraft([
    {
      id: "s1",
      legibility: {
        blockCount: 3,
        craft: { totalChars: 92, maxBlockLines: 4, scaleRatio: 1.8, textCentroid: [0.31, 0.5] },
      },
      samples: [
        { lumaMean: 0.1, rgb: mkRgb(20) },
        { lumaMean: 0.1, rgb: mkRgb(20) },
        { lumaMean: 0.1, rgb: mkRgb(20) },
      ],
    },
    {
      id: "s2",
      legibility: {
        blockCount: 2,
        craft: { totalChars: 48, maxBlockLines: 3, scaleRatio: 3.4, textCentroid: [0.29, 0.48] },
      },
      samples: [
        { lumaMean: 0.1, rgb: mkRgb(10) },
        { lumaMean: 0.3, rgb: mkRgb(70) },
        { lumaMean: 0.5, rgb: mkRgb(130) },
      ],
    },
  ]);

  assert.equal(pptCraft.status, "WARN");
  assert.ok(pptCraft.warnings.some((w) => w.includes("heavy screen prose")));
  assert.ok(pptCraft.warnings.some((w) => w.includes("flat typographic scale")));
  assert.ok(pptCraft.warnings.some((w) => w.includes("almost no visual change")));
  assert.ok(pptCraft.warnings.some((w) => w.includes("left-column PPT split")));
  assert.ok(pptCraft.warnings.some((w) => w.includes("flat, low-contrast lighting")));
});

test("analyzeSceneCraft detects flat overcast lighting and 3-scene chromatic palette monotony", () => {
  const flatGrey = [];
  const darkTeal = [];
  for (let i = 0; i < 40; i++) {
    flatGrey.push(190, 188, 182);
    darkTeal.push(12, i % 2 === 0 ? 58 : 165, i % 2 === 0 ? 64 : 172);
  }
  const res = analyzeSceneCraft([
    { id: "c1", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: [{ rgb: flatGrey }, { rgb: darkTeal }] },
    { id: "c2", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: [{ rgb: flatGrey }, { rgb: darkTeal }] },
    { id: "c3", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: [{ rgb: flatGrey }, { rgb: darkTeal }] },
    { id: "c4", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: [{ rgb: darkTeal }, { rgb: flatGrey }] },
  ]);
  assert.ok(res.perScene[2].issues.some((i) => i.code === "PALETTE_MONOTONY"));
  assert.ok(res.perScene[3].issues.some((i) => i.code === "FLAT_LIGHTING"));
  assert.equal(res.perScene[0].issues.some((i) => i.code === "PALETTE_MONOTONY"), false);
});

test("analyzeBoundaryContinuity enforces seamless entry/exit, valid portals, and smooth mid transitions", () => {
  const rgb = (v) => new Array(30).fill(v);
  assert.equal(computeRgbDiff(rgb(0), rgb(255)), 1);

  const smooth = analyzeBoundaryContinuity([
    {
      from: "a",
      to: "b",
      transition: "glass-peel",
      dur: 1.6,
      linked: true,
      hasCarryA: true,
      hasCarryB: true,
      reverseOk: true,
      samples: {
        aEnd: { lumaMean: 0.15, rgb: rgb(30) },
        p02: { lumaMean: 0.16, rgb: rgb(32) },
        p25: { lumaMean: 0.32, rgb: rgb(78) },
        p50: { lumaMean: 0.52, rgb: rgb(130) },
        p75: { lumaMean: 0.72, rgb: rgb(180) },
        p98: { lumaMean: 0.85, rgb: rgb(216) },
        bStart: { lumaMean: 0.86, rgb: rgb(219) },
      },
    },
  ]);
  assert.equal(smooth.status, "PASS");
  assert.equal(smooth.avgScore, 100);

  const broken = analyzeBoundaryContinuity([
    {
      from: "a",
      to: "b",
      transition: "portal-in",
      dur: 2.5,
      linked: true,
      portal: { hasPortal: true, validQuad: false },
      reverseOk: false,
      samples: {
        aEnd: { lumaMean: 0.1, rgb: rgb(20) },
        p02: { lumaMean: 0.8, rgb: rgb(210) },
        p25: { lumaMean: 0.8, rgb: rgb(210) },
        p50: { lumaMean: 0.8, rgb: rgb(210) },
        p75: { lumaMean: 0.8, rgb: rgb(210) },
        p98: { lumaMean: 0.8, rgb: rgb(210) },
        bStart: { lumaMean: 0.2, rgb: rgb(40) },
      },
    },
  ]);
  assert.equal(broken.status, "FAIL");
  assert.equal(broken.failCount, 4);
  assert.ok(broken.issues.some((i) => i.code === "SEAM_POP_IN"));
  assert.ok(broken.issues.some((i) => i.code === "SEAM_POP_OUT"));
  assert.ok(broken.issues.some((i) => i.code === "INVALID_PORTAL_QUAD"));
  assert.ok(broken.issues.some((i) => i.code === "REVERSE_ERROR"));
});
