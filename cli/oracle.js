/**
 * Zero-dependency Quality Oracle for SuperSlide.
 *
 * Pure analyzers (unit-testable without ffmpeg/Chrome):
 * - analyzeDeckRhythm(scenesMeta)
 * - computeFrameEnergy(diffs, fps, opts)
 * - buildEnergyMap(diffs, fps, opts)
 * - createPcm16Analyzer(sampleRate, opts) / analyzePcm16Stereo(samples, sampleRate, opts)
 * - parseWavPcm16(buffer)
 * - evaluateVideoOracle({ videoPath, fps, diffs, audio, renderMeta, ... })
 *
 * End-to-end CLI entrypoint:
 * - runVerifyVideo(videoPath, opts)
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const ENERGY_GLYPHS = " .:-=+*#%@";

export function findFfmpegBinary() {
  const candidates = [
    process.env.FFMPEG_PATH,
    "/opt/homebrew/bin/ffmpeg",
    "/Users/jszhang/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const resolved = execFileSync("which", ["ffmpeg"], { encoding: "utf8" }).trim();
    if (resolved && fs.existsSync(resolved)) return resolved;
  } catch {}
  throw new Error(
    "ffmpeg binary not found. Install ffmpeg or set FFMPEG_PATH environment variable."
  );
}

function findFfprobeBinary(ffmpegBin) {
  const sibling = path.join(path.dirname(ffmpegBin), "ffprobe");
  if (fs.existsSync(sibling)) return sibling;
  try {
    const resolved = execFileSync("which", ["ffprobe"], { encoding: "utf8" }).trim();
    if (resolved && fs.existsSync(resolved)) return resolved;
  } catch {}
  return null;
}

function coeffVar(values) {
  if (!values || values.length < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean <= 1e-9) return 0;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance) / mean;
}

const BUILTIN_NEUTRAL_TRANSITIONS = new Set([
  "fade",
  "portal-in",
  "portal-out",
  "morph-rect",
  "zoom-through",
  "iris",
]);

/**
 * Static deck rhythm and transition variety analysis.
 * Flags uniform beat durations (slideshow cadence) and all-fade decks as advisory WARNs,
 * and reports custom theme-specific transitions.
 */
export function analyzeDeckRhythm(scenesMeta = [], { registeredTransitions = null } = {}) {
  const regSet = Array.isArray(registeredTransitions) ? new Set(registeredTransitions) : null;
  const beatDurations = [];
  const sceneDurations = [];
  const transitionCounts = {};
  const customSet = new Set();
  const unregisteredSet = new Set();
  let customTransitionCount = 0;
  let nonFadeCount = 0;
  let maxConsecutiveFades = 0;
  let fadeStreak = 0;

  for (let i = 0; i < scenesMeta.length; i++) {
    const sc = scenesMeta[i];
    const beats = Array.isArray(sc.beats) ? sc.beats : [];
    let sceneTotal = 0;
    for (const b of beats) {
      const dur = Number(b.delay || 0) + Number(b.dur || 0) + Number(b.hold ?? 2);
      const rounded = Number(dur.toFixed(2));
      beatDurations.push(rounded);
      sceneTotal += dur;
    }
    sceneDurations.push(Number(sceneTotal.toFixed(2)));

    if (i > 0) {
      const tr = sc.enterWith || "fade";
      transitionCounts[tr] = (transitionCounts[tr] || 0) + 1;
      const isUnregistered = regSet !== null && !regSet.has(tr);
      if (isUnregistered) {
        unregisteredSet.add(tr);
        fadeStreak++;
        if (fadeStreak > maxConsecutiveFades) maxConsecutiveFades = fadeStreak;
      } else {
        if (!BUILTIN_NEUTRAL_TRANSITIONS.has(tr)) {
          customSet.add(tr);
          customTransitionCount++;
        }
        if (tr === "fade") {
          fadeStreak++;
          if (fadeStreak > maxConsecutiveFades) maxConsecutiveFades = fadeStreak;
        } else {
          fadeStreak = 0;
          nonFadeCount++;
        }
      }
    }
  }

  const transTotal = Math.max(0, scenesMeta.length - 1);
  const nonFadeRatio = transTotal > 0 ? Number((nonFadeCount / transTotal).toFixed(3)) : 1;
  const rawBeatCv = coeffVar(beatDurations);
  const rawSceneCv = coeffVar(sceneDurations);
  const beatCv = rawBeatCv === null ? null : Number(rawBeatCv.toFixed(3));
  const sceneCv = rawSceneCv === null ? null : Number(rawSceneCv.toFixed(3));

  const warnings = [];
  if (beatDurations.length >= 4 && beatCv !== null && beatCv < 0.25) {
    warnings.push(
      `Uniform beat cadence (CV=${beatCv.toFixed(2)} < 0.25) — vary beat durations and holds for stronger pacing.`
    );
  }
  if (scenesMeta.length >= 4 && nonFadeRatio === 0) {
    warnings.push("All scene transitions use 'fade' — consider spatial carry transitions.");
  }
  for (const missing of [...unregisteredSet].sort()) {
    warnings.push(
      `Unregistered transition "${missing}" falls back to "fade" — register it in mountDeck({ transitions }).`
    );
  }

  return {
    status: warnings.length ? "WARN" : "PASS",
    beatCount: beatDurations.length,
    beatDurations,
    beatCv,
    sceneDurations,
    sceneCv,
    transitionCounts,
    customTransitions: [...customSet].sort(),
    customTransitionCount,
    unregisteredTransitions: [...unregisteredSet].sort(),
    nonFadeRatio,
    maxConsecutiveFades,
    warnings,
  };
}

/**
 * Compute mean normalized absolute RGB difference in [0, 1] between two flat [r,g,b,...] buffers.
 */
export function computeRgbDiff(rgbA, rgbB) {
  if (!rgbA || !rgbB || !rgbA.length || rgbA.length !== rgbB.length) return 0;
  let sum = 0;
  for (let i = 0; i < rgbA.length; i++) {
    sum += Math.abs(rgbA[i] - rgbB[i]);
  }
  return Number((sum / (rgbA.length * 255)).toFixed(4));
}

function summarizeSampleTone(sample) {
  if (!sample) {
    return {
      lumaMean: null,
      lumaStd: null,
      dynamicRange: null,
      p05Luma: null,
      p95Luma: null,
      effectiveRange: null,
      satMean: null,
      hueDeg: null,
      edgeDensity: null,
      quietRatio: null,
    };
  }
  let {
    lumaMean = null,
    lumaStd = null,
    dynamicRange = null,
    p05Luma = null,
    p95Luma = null,
    satMean = null,
    hueDeg = undefined,
    edgeDensity = null,
    quietRatio = null,
  } = sample;
  const rgb = sample.rgb;
  const w = sample.w || 0;
  const h = sample.h || 0;
  const hasGrid = w >= 16 && h >= 16 && Array.isArray(rgb) && rgb.length >= w * h * 3;
  const needTone =
    Array.isArray(rgb) &&
    rgb.length >= 3 &&
    (p05Luma === null ||
      p95Luma === null ||
      satMean === null ||
      hueDeg === undefined ||
      lumaMean === null ||
      lumaStd === null);
  let lumGrid = null;
  if (needTone || (hasGrid && (edgeDensity === null || quietRatio === null))) {
    const nPx = hasGrid ? w * h : Math.floor(rgb.length / 3);
    const lumas = new Float32Array(nPx);
    if (hasGrid) lumGrid = new Float32Array(nPx);
    let sum = 0;
    let sumSq = 0;
    let satSum = 0;
    let cosH = 0;
    let sinH = 0;
    let hw = 0;
    for (let i = 0; i < nPx; i++) {
      const rn = rgb[i * 3] / 255;
      const gn = rgb[i * 3 + 1] / 255;
      const bn = rgb[i * 3 + 2] / 255;
      const lum = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
      lumas[i] = lum;
      if (lumGrid) lumGrid[i] = lum;
      if (needTone) {
        sum += lum;
        sumSq += lum * lum;
        const mx = Math.max(rn, gn, bn);
        const mn = Math.min(rn, gn, bn);
        const d = mx - mn;
        if (mx > 1e-4) satSum += d / mx;
        if (d > 0.04) {
          let h6 = 0;
          if (mx === rn) h6 = ((gn - bn) / d) % 6;
          else if (mx === gn) h6 = (bn - rn) / d + 2;
          else h6 = (rn - gn) / d + 4;
          const rad = (h6 * Math.PI) / 3;
          cosH += d * Math.cos(rad);
          sinH += d * Math.sin(rad);
          hw += d;
        }
      }
    }
    if (needTone) {
      lumas.sort();
      const minL = lumas[0];
      const maxL = lumas[nPx - 1];
      if (p05Luma === null) p05Luma = Number(lumas[Math.floor((nPx - 1) * 0.05)].toFixed(4));
      if (p95Luma === null) p95Luma = Number(lumas[Math.floor((nPx - 1) * 0.95)].toFixed(4));
      if (lumaMean === null) lumaMean = Number((sum / nPx).toFixed(4));
      if (lumaStd === null) lumaStd = Number(Math.sqrt(Math.max(0, sumSq / nPx - (sum / nPx) ** 2)).toFixed(4));
      if (dynamicRange === null) dynamicRange = Number((maxL - minL).toFixed(4));
      if (satMean === null) satMean = Number((satSum / nPx).toFixed(4));
      if (hueDeg === undefined) {
        hueDeg = hw / nPx > 0.025 ? Number((((Math.atan2(sinH, cosH) * 180) / Math.PI + 360) % 360).toFixed(1)) : null;
      }
    }
    if (lumGrid && (edgeDensity === null || quietRatio === null)) {
      let edges = 0;
      let quiet = 0;
      const total = (w - 2) * (h - 2);
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          const gx = Math.abs(lumGrid[i + 1] - lumGrid[i - 1]);
          const gy = Math.abs(lumGrid[i + w] - lumGrid[i - w]);
          const g = gx + gy;
          if (g > 0.11) edges++;
          else if (g < 0.026) quiet++;
        }
      }
      edgeDensity = Number((edges / Math.max(1, total)).toFixed(4));
      quietRatio = Number((quiet / Math.max(1, total)).toFixed(4));
    }
  }
  const effectiveRange =
    p05Luma !== null && p95Luma !== null ? Number((p95Luma - p05Luma).toFixed(4)) : dynamicRange;
  return {
    lumaMean,
    lumaStd,
    dynamicRange,
    p05Luma,
    p95Luma,
    effectiveRange,
    satMean,
    hueDeg: hueDeg ?? null,
    edgeDensity,
    quietRatio,
  };
}

function computeGridEvolution(sampleA, sampleB, cols = 8, rows = 4) {
  if (!sampleA || !sampleB) return null;
  const w = sampleA.w || 0;
  const h = sampleA.h || 0;
  if (w < 16 || h < 16 || sampleB.w !== w || sampleB.h !== h) return null;
  const a = sampleA.rgb;
  const b = sampleB.rgb;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < w * h * 3 || b.length < w * h * 3) return null;
  // Compare box-averaged macro region colors so tiny camera jitter over high-frequency noise
  // cannot masquerade as meaningful structural or lighting evolution.
  const cells = [];
  for (let ry = 0; ry < rows; ry++) {
    const y0 = Math.floor((ry * h) / rows);
    const y1 = Math.floor(((ry + 1) * h) / rows);
    for (let cx = 0; cx < cols; cx++) {
      const x0 = Math.floor((cx * w) / cols);
      const x1 = Math.floor(((cx + 1) * w) / cols);
      let ar = 0, ag = 0, ab = 0, br = 0, bg = 0, bb = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 3;
          ar += a[i]; ag += a[i + 1]; ab += a[i + 2];
          br += b[i]; bg += b[i + 1]; bb += b[i + 2];
          n++;
        }
      }
      if (!n) {
        cells.push(0);
      } else {
        const d = (Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb)) / (n * 3 * 255);
        cells.push(d);
      }
    }
  }
  const peakCellDiff = Number(Math.max(...cells).toFixed(4));
  const meanCellDiff = Number((cells.reduce((s, v) => s + v, 0) / cells.length).toFixed(4));
  const blockCv = coeffVar(cells);
  return { endToEndDiff: meanCellDiff, peakCellDiff, blockCv };
}

function computeGhostBlendRatio(aSample, midSample, bSample) {
  if (!aSample || !midSample || !bSample) return null;
  const w = aSample.w || 0;
  const h = aSample.h || 0;
  if (w < 16 || h < 16 || midSample.w !== w || midSample.h !== h || bSample.w !== w || bSample.h !== h) {
    return null;
  }
  const a = aSample.rgb;
  const m = midSample.rgb;
  const b = bSample.rgb;
  const nPx = w * h;
  if (!Array.isArray(a) || !Array.isArray(m) || !Array.isArray(b) || a.length < nPx * 3) return null;
  let diffCount = 0;
  let ghostCount = 0;
  for (let i = 0; i < nPx; i++) {
    const k = i * 3;
    const ar = a[k] / 255;
    const ag = a[k + 1] / 255;
    const ab = a[k + 2] / 255;
    const mr = m[k] / 255;
    const mg = m[k + 1] / 255;
    const mb = m[k + 2] / 255;
    const br = b[k] / 255;
    const bg = b[k + 1] / 255;
    const bb = b[k + 2] / 255;
    const dr = br - ar;
    const dg = bg - ag;
    const db = bb - ab;
    const lenSq = dr * dr + dg * dg + db * db;
    if (lenSq < 0.025) continue;
    diffCount++;
    const t = ((mr - ar) * dr + (mg - ag) * dg + (mb - ab) * db) / lenSq;
    if (t <= 0.18 || t >= 0.82) continue;
    const rr = mr - (ar + dr * t);
    const rg = mg - (ag + dg * t);
    const rb = mb - (ab + db * t);
    if (rr * rr + rg * rg + rb * rb < 0.018) {
      ghostCount++;
    }
  }
  if (diffCount < 120) return { ghostRatio: 0, diffCount };
  return { ghostRatio: Number((ghostCount / diffCount).toFixed(4)), diffCount };
}

function circularHueDiff(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

/**
 * Anti-PPT composition, lighting contrast, palette variety & motion energy analysis across scenes.
 */
export function analyzeSceneCraft(scenesAudit = []) {
  const warnings = [];
  const perScene = [];
  let leftSplitStreak = 0;
  let paletteStreak = 0;
  let prevTone = null;
  let mediumStreak = 0;
  let prevBucket = null;

  for (const item of scenesAudit) {
    const id = item.id || "unknown";
    const medium = item.medium || null;
    const craft = item.legibility?.craft || {};
    const totalChars = craft.totalChars ?? 0;
    const maxBlockLines = craft.maxBlockLines ?? 0;
    const scaleRatio = craft.scaleRatio ?? null;
    const centroid = craft.textCentroid || null;
    const blockCount = item.legibility?.blockCount ?? 0;

    const samples = Array.isArray(item.samples) ? item.samples : [];
    const diffs = [];
    for (let i = 1; i < samples.length; i++) {
      diffs.push(computeRgbDiff(samples[i - 1].rgb, samples[i].rgb));
    }
    const earlyMotion = diffs.length >= 2 ? Number(((diffs[0] + diffs[1]) * 0.5).toFixed(4)) : 0;
    const midMotion = diffs.length >= 4 ? Number(((diffs[2] + diffs[3]) * 0.5).toFixed(4)) : 0;
    const settleMotion = diffs.length >= 5 ? Number(diffs[diffs.length - 1].toFixed(4)) : 0;
    const totalMotion = Number(diffs.reduce((a, b) => a + b, 0).toFixed(4));
    const firstSample = samples[0] || null;
    const endSample = samples[samples.length - 1] || null;
    const gridEvo = samples.length >= 2 ? computeGridEvolution(firstSample, endSample) : null;
    const tone = summarizeSampleTone(endSample);

    const sceneIssues = [];
    const blocks = Array.isArray(item.legibility?.blocks) ? item.legibility.blocks : null;
    const axisTickRe =
      /^[\s~≈<>≤≥±+\-−0-9.,/:×x%°µμ]+(m|cm|mm|km|nm|s|ms|h|hr|hrs|min|yr|yrs|kyr|myr|ppm|ppb|hz|khz|mhz|°c|°f|k|pa|kpa|mpa|bar|g|kg|mg|l|ml|%)?$/i;
    const proseChars = blocks
      ? blocks.reduce((sum, b) => {
          const txt = String(b?.text || "").trim();
          const ch = b?.chars ?? txt.replace(/\s+/g, "").length;
          if (ch <= 10 && axisTickRe.test(txt)) return sum;
          return sum + ch;
        }, 0)
      : totalChars;
    if (proseChars > 65 || maxBlockLines >= 4) {
      const msg = `Scene "${id}" has heavy screen prose (${proseChars} chars, max ${maxBlockLines} lines) — move prose to notes[].`;
      sceneIssues.push({ code: "PROSE_OVERLOAD", detail: msg });
      warnings.push(msg);
    }
    if (blockCount >= 2 && scaleRatio !== null && scaleRatio < 2.2) {
      const msg = `Scene "${id}" has flat typographic scale contrast (${scaleRatio}x < 2.2x).`;
      sceneIssues.push({ code: "FLAT_TYPE_SCALE", detail: msg });
      warnings.push(msg);
    }
    if (samples.length >= 3 && totalMotion < 0.015) {
      const msg = `Scene "${id}" shows almost no visual change across filmstrip (totalMotion=${totalMotion}).`;
      sceneIssues.push({ code: "STAGNANT_SCENE", detail: msg });
      warnings.push(msg);
    } else if (
      samples.length >= 4 &&
      gridEvo &&
      ((gridEvo.endToEndDiff < 0.085 && gridEvo.peakCellDiff < 0.28) ||
        (gridEvo.endToEndDiff < 0.095 && gridEvo.peakCellDiff < 0.19))
    ) {
      const msg = `Scene "${id}" reads like a static wallpaper (endToEndDiff=${gridEvo.endToEndDiff}, peakCellDiff=${gridEvo.peakCellDiff}) — add an irreversible focal or spatial transformation.`;
      sceneIssues.push({ code: "STATIC_WALLPAPER", detail: msg });
      warnings.push(msg);
    }
    const isCrispGraphic = medium === "graphic" && (tone.dynamicRange ?? 0) >= 0.55;
    if (
      !isCrispGraphic &&
      tone.lumaStd !== null &&
      tone.effectiveRange !== null &&
      (tone.lumaStd < 0.135 || tone.effectiveRange < 0.42)
    ) {
      const msg = `Scene "${id}" has flat, low-contrast lighting (lumaStd=${tone.lumaStd}, p05..p95=${tone.effectiveRange}) — sharpen key-vs-shadow light ratio.`;
      sceneIssues.push({ code: "FLAT_LIGHTING", detail: msg });
      warnings.push(msg);
    }

    let visualBucket = null;
    if (tone.lumaMean !== null && tone.quietRatio !== null) {
      const pol = tone.lumaMean < 0.24 ? "dark" : tone.lumaMean > 0.58 ? "light" : "mid";
      const dens = tone.quietRatio >= 0.68 ? "minimal" : tone.quietRatio < 0.34 ? "dense" : "balanced";
      visualBucket = medium ? `${medium}:${pol}:${dens}` : `${pol}:${dens}`;
      if (visualBucket === prevBucket) {
        mediumStreak++;
      } else {
        mediumStreak = 1;
        prevBucket = visualBucket;
      }
      if (mediumStreak >= 3) {
        const msg = `Consecutive uniform visual medium/density streak through scene "${id}" (${mediumStreak} scenes in bucket "${visualBucket}") — contrast negative space, polarity, or medium.`;
        sceneIssues.push({ code: "MEDIUM_MONOTONY", detail: msg });
        warnings.push(msg);
      }
    } else {
      mediumStreak = 0;
      prevBucket = null;
    }

    const isChromatic = tone.satMean !== null && tone.satMean >= 0.14 && tone.hueDeg !== null && tone.lumaMean !== null;
    if (isChromatic) {
      if (
        prevTone &&
        circularHueDiff(tone.hueDeg, prevTone.hueDeg) <= 40 &&
        Math.abs(tone.lumaMean - prevTone.lumaMean) < 0.25
      ) {
        paletteStreak++;
      } else {
        paletteStreak = 1;
      }
      prevTone = tone;
      if (paletteStreak >= 3) {
        const msg = `Consecutive similar palette streak through scene "${id}" (${paletteStreak} scenes near hue ${tone.hueDeg}°, luma ${tone.lumaMean}) — shift lighting spectrum or polarity.`;
        sceneIssues.push({ code: "PALETTE_MONOTONY", detail: msg });
        warnings.push(msg);
      }
    } else {
      paletteStreak = 0;
      prevTone = null;
    }

    if (centroid && centroid[0] < 0.43 && totalChars > 35) {
      leftSplitStreak++;
      if (leftSplitStreak >= 2) {
        const msg = `Consecutive left-column PPT split detected through scene "${id}" (${leftSplitStreak} in a row).`;
        sceneIssues.push({ code: "PPT_SPLIT_MONOTONY", detail: msg });
        warnings.push(msg);
      }
    } else {
      leftSplitStreak = 0;
    }

    perScene.push({
      id,
      medium,
      visualBucket,
      totalChars,
      maxBlockLines,
      scaleRatio,
      textCentroid: centroid,
      textAreaRatio: craft.textAreaRatio ?? 0,
      lumaMean: tone.lumaMean,
      lumaStd: tone.lumaStd,
      dynamicRange: tone.dynamicRange,
      p05Luma: tone.p05Luma,
      p95Luma: tone.p95Luma,
      effectiveRange: tone.effectiveRange,
      satMean: tone.satMean,
      hueDeg: tone.hueDeg,
      edgeDensity: tone.edgeDensity,
      quietRatio: tone.quietRatio,
      motion: {
        earlyMotion,
        midMotion,
        settleMotion,
        totalMotion,
        endToEndDiff: gridEvo?.endToEndDiff ?? null,
        peakCellDiff: gridEvo?.peakCellDiff ?? null,
        blockCv: gridEvo?.blockCv ?? null,
        diffs,
      },
      issues: sceneIssues,
    });
  }

  return {
    status: warnings.length ? "WARN" : "PASS",
    perScene,
    warnings,
  };
}

/**
 * Analyze One-Take spatial & visual boundary continuity across adjacent transitions (A -> B).
 */
export function analyzeBoundaryContinuity(boundaries = []) {
  const results = [];
  const issues = [];
  let failCount = 0;
  let warnCount = 0;
  let scoreSum = 0;

  for (const b of boundaries) {
    const s = b.samples || {};
    const seamInDiff = s.aEnd && s.p02 ? computeRgbDiff(s.aEnd.rgb, s.p02.rgb) : 0;
    const seamOutDiff = s.p98 && s.bStart ? computeRgbDiff(s.p98.rgb, s.bStart.rgb) : 0;
    const midSteps =
      s.p02 && s.p25 && s.p50 && s.p75 && s.p98
        ? [
            computeRgbDiff(s.p02.rgb, s.p25.rgb),
            computeRgbDiff(s.p25.rgb, s.p50.rgb),
            computeRgbDiff(s.p50.rgb, s.p75.rgb),
            computeRgbDiff(s.p75.rgb, s.p98.rgb),
          ]
        : [];
    const totalMid = Number(midSteps.reduce((acc, v) => acc + v, 0).toFixed(4));
    const maxMid = midSteps.length ? Math.max(...midSteps) : 0;
    const maxMidShare = totalMid > 1e-6 ? Number((maxMid / totalMid).toFixed(3)) : 0;
    const lumaJump =
      s.aEnd && s.bStart ? Number(Math.abs(s.bStart.lumaMean - s.aEnd.lumaMean).toFixed(4)) : 0;

    const bIssues = [];
    let score = 100;
    const addIssue = (level, code, detail, penalty) => {
      if (level === "FAIL") failCount++;
      else if (level === "WARN") warnCount++;
      score = Math.max(0, score - penalty);
      const entry = {
        level,
        code,
        boundary: `${b.from} -> ${b.to}`,
        transition: b.transition,
        detail,
      };
      bIssues.push(entry);
      issues.push(entry);
    };

    if (seamInDiff > 0.14) {
      addIssue(
        "FAIL",
        "SEAM_POP_IN",
        `Entrance seam pop (${seamInDiff} > 0.14) between ${b.from} end and ${b.transition}(0.02).`,
        35
      );
    } else if (seamInDiff > 0.06) {
      score -= Math.round((seamInDiff - 0.06) * 80);
    }

    if (seamOutDiff > 0.14) {
      addIssue(
        "FAIL",
        "SEAM_POP_OUT",
        `Exit seam pop (${seamOutDiff} > 0.14) between ${b.transition}(0.98) and ${b.to} start.`,
        35
      );
    } else if (seamOutDiff > 0.06) {
      score -= Math.round((seamOutDiff - 0.06) * 80);
    }

    if (midSteps.length === 4) {
      if (totalMid < 0.03) {
        addIssue("WARN", "STAGNANT_TRANSITION", `Transition ${b.transition} barely changes visually (totalMid=${totalMid}).`, 20);
      } else if (maxMidShare > 0.78 && maxMid > 0.22) {
        addIssue(
          "WARN",
          "ABRUPT_MID_CUT",
          `Transition ${b.transition} concentrates ${Math.round(maxMidShare * 100)}% of change in one step (maxStep=${maxMid}).`,
          18
        );
      }
    }

    if (["morph-rect", "zoom-through", "iris"].includes(b.transition)) {
      if (!b.hasCarryA || !b.hasCarryB) {
        addIssue(
          "WARN",
          "MISSING_CARRY_HOOK",
          `Transition "${b.transition}" lacks explicit carry() hook (hasCarryA=${b.hasCarryA}, hasCarryB=${b.hasCarryB}).`,
          15
        );
      }
    }

    if (b.transition === "portal-in" || b.transition === "portal-out") {
      if (!b.portal?.hasPortal || !b.portal?.validQuad) {
        addIssue(
          "FAIL",
          "INVALID_PORTAL_QUAD",
          `Portal transition "${b.transition}" returned missing or degenerate 3D portal quad.`,
          35
        );
      }
    }

    if (lumaJump > 0.45 && (b.transition === "fade" || Number(b.dur || 0) < 1.0)) {
      addIssue(
        "WARN",
        "POLARITY_SHOCK",
        `Large luminance swing (${lumaJump}) across "${b.transition}" (${b.dur}s) risks harsh flash.`,
        12
      );
    }

    const transitionKind =
      b.transitionKind ||
      (b.transition === "fade"
        ? "fade"
        : b.transition === "portal-in" || b.transition === "portal-out"
          ? "portal"
          : "shader");
    const ghost = computeGhostBlendRatio(s.aEnd, s.p50, s.bStart);
    const ghostMax = transitionKind === "live" ? 0.58 : 0.36;
    if (ghost && ghost.ghostRatio > ghostMax) {
      addIssue(
        "WARN",
        "FLAT_GHOST_TRANSITION",
        `Transition "${b.transition}" shows heavy double-exposure ghost blending at p=0.50 (${Math.round(ghost.ghostRatio * 100)}% > ${Math.round(ghostMax * 100)}% of changed pixels lie on flat linear A->B mix) — use depth-peel, occlusion, or live 3D handoff.`,
        18
      );
    }
    const declaredContinuity = b.declaredContinuity || null;
    const depthEffectDiff =
      s.p50?.rgb && s.p50Flat?.rgb
        ? computeRgbDiff(s.p50.rgb, s.p50Flat.rgb)
        : typeof b.depthEffectDiff === "number"
          ? Number(b.depthEffectDiff.toFixed(4))
          : null;
    const plateMotionA =
      s.plateAStart?.rgb && s.plateAEnd?.rgb
        ? computeRgbDiff(s.plateAStart.rgb, s.plateAEnd.rgb)
        : typeof b.plateMotionA === "number"
          ? Number(b.plateMotionA.toFixed(4))
          : null;
    const plateMotionB =
      s.plateBStart?.rgb && s.plateBEnd?.rgb
        ? computeRgbDiff(s.plateBStart.rgb, s.plateBEnd.rgb)
        : typeof b.plateMotionB === "number"
          ? Number(b.plateMotionB.toFixed(4))
          : null;
    // Calibrated empirically against decorative 0.03-0.08 depth-jitter 2D wipes (0.002-0.019 RGB diff at p=0.50).
    const DEPTH_EFFECT_MIN = 0.025;
    const isShallowDepth =
      transitionKind === "depth" &&
      b.hasDepth !== false &&
      depthEffectDiff !== null &&
      depthEffectDiff < DEPTH_EFFECT_MIN;
    if (isShallowDepth) {
      const bothFrozen =
        plateMotionA !== null &&
        plateMotionB !== null &&
        plateMotionA < 0.01 &&
        plateMotionB < 0.01;
      const frozenNote = bothFrozen
        ? ` Both raw scene plates also stay nearly static (plateA=${plateMotionA}, plateB=${plateMotionB}).`
        : "";
      addIssue(
        "WARN",
        "SHALLOW_DEPTH_WIPE",
        `Depth transition "${b.transition}" barely reacts to scene depth at p=0.50 (depthEffectDiff=${depthEffectDiff} < ${DEPTH_EFFECT_MIN}), behaving like a 2D wipe.${frozenNote}`,
        14
      );
    }

    if (declaredContinuity === "portal") {
      const portalWired =
        Boolean(b.portal?.validQuad) ||
        transitionKind === "live" ||
        Boolean(b.hasCarryA || b.hasCarryB) ||
        (transitionKind === "depth" && (depthEffectDiff === null || depthEffectDiff >= DEPTH_EFFECT_MIN));
      if (!portalWired) {
        addIssue(
          "WARN",
          "DECLARED_PORTAL_UNWIRED",
          `Scene "${b.to}" declares narrative.continuity="portal" but "${b.transition}" lacks a valid 3D portal quad, liveTarget handoff, carry() anchor, or meaningful depth separation.`,
          12
        );
      }
    }

    if (b.reverseOk === false) {
      addIssue("FAIL", "REVERSE_ERROR", `Reverse transition smoke check threw error on ${b.from} <- ${b.to}.`, 30);
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    scoreSum += score;
    results.push({
      from: b.from,
      to: b.to,
      transition: b.transition,
      transitionKind,
      declaredContinuity,
      dur: b.dur,
      linked: Boolean(b.linked),
      seamInDiff,
      seamOutDiff,
      midSteps,
      totalMid,
      ghostRatio: ghost?.ghostRatio ?? null,
      depthEffectDiff,
      plateMotionA,
      plateMotionB,
      maxMidShare,
      lumaJump,
      hasCarryA: Boolean(b.hasCarryA),
      hasCarryB: Boolean(b.hasCarryB),
      centerDist: b.centerDist ?? null,
      areaRatio: b.areaRatio ?? null,
      portal: b.portal || null,
      reverseOk: b.reverseOk !== false,
      score,
      seamStrip: b.seamStrip || null,
      issues: bIssues,
    });
  }

  const avgScore = results.length ? Math.round(scoreSum / results.length) : 100;
  return {
    status: failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS",
    avgScore,
    failCount,
    warnCount,
    boundaries: results,
    issues,
  };
}

/**
 * Render a compact ASCII luminance frame-difference energy map.
 */
export function buildEnergyMap(diffs, fps = 30, { binsPerSec = 4, rowSec = 8, scaleMax = 18 } = {}) {
  if (!diffs || diffs.length === 0) return "(no frame transitions)";
  const step = Math.max(1, Math.round(fps / binsPerSec));
  const bins = [];
  for (let i = 0; i < diffs.length; i += step) {
    let sum = 0;
    let cnt = 0;
    const end = Math.min(diffs.length, i + step);
    for (let j = i; j < end; j++) {
      sum += diffs[j];
      cnt++;
    }
    const avg = cnt ? sum / cnt : 0;
    const norm = Math.max(0, Math.min(1, avg / scaleMax));
    const idx = Math.min(ENERGY_GLYPHS.length - 1, Math.round(norm * (ENERGY_GLYPHS.length - 1)));
    bins.push(ENERGY_GLYPHS[idx]);
  }
  const cols = Math.max(1, Math.round(rowSec * binsPerSec));
  const lines = [];
  for (let i = 0; i < bins.length; i += cols) {
    const t0 = (i / binsPerSec).toFixed(1).padStart(5, " ");
    lines.push(`${t0}s |${bins.slice(i, i + cols).join("")}|`);
  }
  return lines.join("\n");
}

/**
 * Compute stillness, longest reading hold, mean/peak motion, and rapid-burst timestamps
 * from per-frame mean absolute luminance differences (0..255 scale).
 */
export function computeFrameEnergy(
  diffs,
  fps = 30,
  { stillThreshold = 0.5, burstThreshold = 8, burstWindowSec = 1.5, burstMinCount = 3 } = {}
) {
  const n = diffs ? diffs.length : 0;
  const safeFps = Math.max(1, fps);
  if (n === 0) {
    return {
      frameCount: 1,
      durationSec: Number((1 / safeFps).toFixed(2)),
      stillRatio: 1,
      longestQuietSec: Number((1 / safeFps).toFixed(2)),
      meanDiff: 0,
      peakDiff: 0,
      bursts: [],
    };
  }

  let stillCount = 0;
  let curQuiet = 0;
  let maxQuiet = 0;
  let sum = 0;
  let peak = 0;
  const bigFrames = [];

  for (let i = 0; i < n; i++) {
    const d = Number.isFinite(diffs[i]) ? Math.max(0, diffs[i]) : 0;
    sum += d;
    if (d > peak) peak = d;
    if (d < stillThreshold) {
      stillCount++;
      curQuiet++;
      if (curQuiet > maxQuiet) maxQuiet = curQuiet;
    } else {
      curQuiet = 0;
    }
    if (d > burstThreshold) bigFrames.push(i);
  }

  const winFrames = Math.max(1, Math.round(burstWindowSec * safeFps));
  const bursts = [];
  let left = 0;
  for (let right = 0; right < bigFrames.length; right++) {
    while (bigFrames[right] - bigFrames[left] > winFrames) left++;
    if (right - left + 1 >= burstMinCount) {
      const startSec = Number((bigFrames[left] / safeFps).toFixed(2));
      if (!bursts.length || startSec - bursts[bursts.length - 1] >= burstWindowSec) {
        bursts.push(startSec);
      }
    }
  }

  return {
    frameCount: n + 1,
    durationSec: Number(((n + 1) / safeFps).toFixed(2)),
    stillRatio: Number((stillCount / n).toFixed(3)),
    longestQuietSec: Number((maxQuiet / safeFps).toFixed(2)),
    meanDiff: Number((sum / n).toFixed(3)),
    peakDiff: Number(peak.toFixed(3)),
    bursts,
  };
}

/**
 * Streaming stereo 16-bit signed PCM audio metrics collector (constant memory).
 */
export function createPcm16Analyzer(
  sampleRate = 48000,
  { maxPeakDb = -1.3, quietDb = -40, windowSec = 1 / 12 } = {}
) {
  const sr = Math.max(1, sampleRate);
  const winFrames = Math.max(1, Math.round(sr * windowSec));
  let sampleFrames = 0;
  let maxAbs = 0;
  let clippedSamples = 0;
  let sumSqL = 0;
  let sumSqR = 0;
  let winSq = 0;
  let winCount = 0;
  let totalWindows = 0;
  let quietWindows = 0;

  return {
    pushStereoSample(lInt16, rInt16) {
      const l = lInt16 / 32768;
      const r = rInt16 / 32768;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > maxAbs) maxAbs = al;
      if (ar > maxAbs) maxAbs = ar;
      if (al >= 0.999) clippedSamples++;
      if (ar >= 0.999) clippedSamples++;
      sumSqL += l * l;
      sumSqR += r * r;
      winSq += 0.5 * (l * l + r * r);
      winCount++;
      sampleFrames++;
      if (winCount >= winFrames) {
        const rmsDb = 20 * Math.log10(Math.sqrt(winSq / winCount) + 1e-12);
        if (rmsDb < quietDb) quietWindows++;
        totalWindows++;
        winSq = 0;
        winCount = 0;
      }
    },
    finish() {
      if (sampleFrames === 0) return null;
      if (winCount > 0 && totalWindows === 0) {
        const rmsDb = 20 * Math.log10(Math.sqrt(winSq / winCount) + 1e-12);
        if (rmsDb < quietDb) quietWindows++;
        totalWindows++;
      }
      const peakDb = Number((20 * Math.log10(maxAbs + 1e-12)).toFixed(2));
      const rmsLDb = Number((20 * Math.log10(Math.sqrt(sumSqL / sampleFrames) + 1e-12)).toFixed(2));
      const rmsRDb = Number((20 * Math.log10(Math.sqrt(sumSqR / sampleFrames) + 1e-12)).toFixed(2));
      const rmsDb = Number(
        (20 * Math.log10(Math.sqrt((sumSqL + sumSqR) / (2 * sampleFrames)) + 1e-12)).toFixed(2)
      );
      const quietRatio = totalWindows > 0 ? Number((quietWindows / totalWindows).toFixed(3)) : 0;
      const passed = clippedSamples === 0 && peakDb <= maxPeakDb && Number.isFinite(peakDb);
      return {
        passed,
        sampleRate: sr,
        sampleFrames,
        durationSec: Number((sampleFrames / sr).toFixed(2)),
        maxAbs: Number(maxAbs.toFixed(4)),
        peakDb,
        maxPeakDb,
        clippedSamples,
        rmsLDb,
        rmsRDb,
        rmsDb,
        quietRatio,
      };
    },
  };
}

/**
 * Analyze an interleaved stereo Int16Array synchronously.
 */
export function analyzePcm16Stereo(samplesInt16, sampleRate = 48000, opts = {}) {
  const analyzer = createPcm16Analyzer(sampleRate, opts);
  for (let i = 0; i + 1 < samplesInt16.length; i += 2) {
    analyzer.pushStereoSample(samplesInt16[i], samplesInt16[i + 1]);
  }
  return analyzer.finish();
}

/**
 * Parse a standard PCM 16-bit WAV Uint8Array/Buffer into `{ channels, sampleRate, samples }`.
 */
export function parseWavPcm16(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV header");
  }
  let channels = 2;
  let sampleRate = 48000;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const sz = buf.readUInt32LE(off + 4);
    if (id === "fmt " && off + 24 <= buf.length) {
      channels = buf.readUInt16LE(off + 10);
      sampleRate = buf.readUInt32LE(off + 12);
      bitsPerSample = buf.readUInt16LE(off + 22);
    } else if (id === "data") {
      dataStart = off + 8;
      dataSize = Math.min(sz, buf.length - dataStart);
      break;
    }
    off += 8 + sz + (sz % 2);
  }
  if (dataStart < 0) throw new Error("WAV data chunk not found");
  if (bitsPerSample !== 16) throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}`);
  const sampleCount = Math.floor(dataSize / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = buf.readInt16LE(dataStart + i * 2);
  }
  return { channels, sampleRate, samples };
}

export function renderMetaPathFor(videoPath) {
  const abs = path.resolve(videoPath);
  const ext = path.extname(abs);
  return ext ? `${abs.slice(0, -ext.length)}.render.json` : `${abs}.render.json`;
}

export function readRenderMeta(videoPath) {
  const p = renderMetaPathFor(videoPath);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Combine video energy metrics, audio headroom stats, and optional `.render.json` metadata
 * into a structured Oracle verdict. Only FAIL legs fail `passed`.
 */
export function evaluateVideoOracle({
  videoPath = "",
  fps = 30,
  diffs = [],
  audio = null,
  renderMeta = null,
  maxPeakDb = -1.3,
  minStillRatio = 0.1,
  minQuietSec = 0.6,
} = {}) {
  const energy = computeFrameEnergy(diffs, fps);
  const energyMap = buildEnergyMap(diffs, fps);
  const legs = [];

  const restOk = energy.stillRatio >= minStillRatio && energy.longestQuietSec >= minQuietSec;
  legs.push({
    name: "rest",
    status: restOk ? "PASS" : "WARN",
    detail: `still ${(energy.stillRatio * 100).toFixed(1)}% · longest quiet ${energy.longestQuietSec.toFixed(2)}s (target >= ${(minStillRatio * 100).toFixed(0)}%, >= ${minQuietSec}s)`,
  });

  if (audio) {
    const peakOk = audio.peakDb <= maxPeakDb && Number.isFinite(audio.peakDb);
    const clipOk = audio.clippedSamples === 0;
    legs.push({
      name: "audio",
      status: peakOk && clipOk ? "PASS" : "FAIL",
      detail: `peak ${audio.peakDb.toFixed(2)} dBFS (limit <= ${maxPeakDb} dBFS) · clipped ${audio.clippedSamples} · rms ${audio.rmsDb.toFixed(2)} dBFS · quiet ${(audio.quietRatio * 100).toFixed(1)}%`,
    });
  } else {
    legs.push({
      name: "audio",
      status: "SKIP",
      detail: "no audio track detected",
    });
  }

  if (renderMeta) {
    const shutterDeg = Number(renderMeta.shutterDeg ?? 0);
    const samples = Number(renderMeta.samples ?? 1);
    const warnNoBlur = (shutterDeg <= 0 || samples <= 1) && energy.peakDiff > 10;
    legs.push({
      name: "shutter",
      status: warnNoBlur ? "WARN" : "PASS",
      detail: warnNoBlur
        ? `shutter off (${shutterDeg}°, ${samples} sample) while peak frame diff is ${energy.peakDiff.toFixed(2)} (> 10)`
        : `shutter ${shutterDeg}° · ${samples} samples · gl=${renderMeta.gpu ? "gpu" : "auto"}${renderMeta.adaptive ? ` · fastStill ${renderMeta.fastStillFrames ?? 0}/${renderMeta.frames ?? "?"}` : ""}`,
    });
  } else {
    legs.push({
      name: "shutter",
      status: "SKIP",
      detail: "no .render.json sidecar found",
    });
  }

  const passed = legs.every((l) => l.status !== "FAIL");
  return {
    videoPath,
    fps,
    passed,
    legs,
    energy,
    energyMap,
    audio,
    renderMeta,
  };
}

function probeVideoFps(ffmpegBin, videoPath, renderMeta) {
  if (renderMeta && Number(renderMeta.fps) > 0) return Number(renderMeta.fps);
  const ffprobeBin = findFfprobeBinary(ffmpegBin);
  if (ffprobeBin) {
    try {
      const out = execFileSync(
        ffprobeBin,
        [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=r_frame_rate",
          "-of",
          "csv=p=0",
          videoPath,
        ],
        { encoding: "utf8" }
      ).trim();
      const [numStr, denStr] = out.split("/");
      const val = Number(numStr) / Number(denStr || 1);
      if (Number.isFinite(val) && val > 0) return Number(val.toFixed(3));
    } catch {}
  }
  return 30;
}

function streamVideoFrameDiffs(ffmpegBin, videoPath, width = 320, height = 180) {
  return new Promise((resolve, reject) => {
    const frameBytes = width * height;
    let prev = Buffer.allocUnsafe(frameBytes);
    let cur = Buffer.allocUnsafe(frameBytes);
    let filled = 0;
    let hasPrev = false;
    const diffs = [];
    let stderr = "";

    const proc = spawn(
      ffmpegBin,
      [
        "-v",
        "error",
        "-i",
        videoPath,
        "-an",
        "-vf",
        `scale=${width}:${height},format=gray`,
        "-f",
        "rawvideo",
        "pipe:1",
      ],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    proc.stdout.on("data", (chunk) => {
      let off = 0;
      while (off < chunk.length) {
        const take = Math.min(frameBytes - filled, chunk.length - off);
        chunk.copy(cur, filled, off, off + take);
        filled += take;
        off += take;
        if (filled === frameBytes) {
          if (hasPrev) {
            let sum = 0;
            for (let i = 0; i < frameBytes; i++) {
              sum += Math.abs(cur[i] - prev[i]);
            }
            diffs.push(sum / frameBytes);
          }
          const swap = prev;
          prev = cur;
          cur = swap;
          filled = 0;
          hasPrev = true;
        }
      }
    });

    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve(diffs);
      else reject(new Error(`ffmpeg frame decode failed (${code}):\n${stderr.slice(-1000)}`));
    });
  });
}

function streamVideoAudioStats(ffmpegBin, videoPath, opts = {}) {
  return new Promise((resolve, reject) => {
    const sr = 48000;
    const analyzer = createPcm16Analyzer(sr, opts);
    let tail = Buffer.alloc(0);
    let stderr = "";

    const proc = spawn(
      ffmpegBin,
      ["-v", "error", "-i", videoPath, "-vn", "-ac", "2", "-ar", String(sr), "-f", "s16le", "pipe:1"],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    proc.stdout.on("data", (chunk) => {
      const data = tail.length ? Buffer.concat([tail, chunk]) : chunk;
      const aligned = data.length - (data.length % 4);
      for (let i = 0; i < aligned; i += 4) {
        analyzer.pushStereoSample(data.readInt16LE(i), data.readInt16LE(i + 2));
      }
      tail = aligned < data.length ? data.subarray(aligned) : Buffer.alloc(0);
    });

    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0) {
        if (/does not contain any stream|Output file #0 does not contain/i.test(stderr)) {
          resolve(null);
          return;
        }
        resolve(analyzer.finish());
        return;
      }
      resolve(analyzer.finish());
    });
  });
}

/**
 * Inspect an exported MP4 file via ffmpeg (frame energy map, stillness, audio headroom, shutter meta).
 */
export async function runVerifyVideo(
  videoPath,
  { outPath = null, maxPeakDb = -1.3, scaleW = 320, scaleH = 180, minStillRatio = 0.1, minQuietSec = 0.6 } = {}
) {
  const absVideo = path.resolve(videoPath);
  if (!fs.existsSync(absVideo)) {
    throw new Error(`Video file not found: ${absVideo}`);
  }
  const ffmpegBin = findFfmpegBinary();
  const renderMeta = readRenderMeta(absVideo);
  const fps = probeVideoFps(ffmpegBin, absVideo, renderMeta);
  const [diffs, audio] = await Promise.all([
    streamVideoFrameDiffs(ffmpegBin, absVideo, scaleW, scaleH),
    streamVideoAudioStats(ffmpegBin, absVideo, { maxPeakDb }),
  ]);

  const report = evaluateVideoOracle({
    videoPath: absVideo,
    fps,
    diffs,
    audio,
    renderMeta,
    maxPeakDb,
    minStillRatio,
    minQuietSec,
  });

  if (outPath) {
    const absOut = path.resolve(outPath);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, JSON.stringify(report, null, 2), "utf8");
    return { report, reportPath: absOut };
  }
  return { report, reportPath: null };
}

export function formatVideoOracleReport(report) {
  const lines = [
    `\nSuperSlide Video Oracle (${report.passed ? "PASS" : "FAIL"}) — ${path.basename(report.videoPath)}`,
    `Duration: ${report.energy.durationSec.toFixed(2)}s (${report.energy.frameCount} frames @ ${report.fps}fps) · meanDiff=${report.energy.meanDiff.toFixed(2)} · peakDiff=${report.energy.peakDiff.toFixed(2)}`,
    "",
    "Energy Map (4 bins/sec):",
    report.energyMap,
    "",
    "Checks:",
  ];
  for (const l of report.legs) {
    lines.push(`  [${l.status.padEnd(4)}] ${l.name.padEnd(8)} ${l.detail}`);
  }
  return lines.join("\n");
}
