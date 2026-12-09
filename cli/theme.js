/**
 * Zero-dependency image-to-theme extractor for SuperSlide (`superslide theme-from-image`).
 *
 * Uses ffmpeg to decode any image format (PNG/JPG/WebP/BMP) to compact RGB24 samples,
 * runs deterministic farthest-first seeded K-means clustering in pure Node,
 * and enforces WCAG 2.1 contrast ratios for `ink`, `muted`, and `accent`.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findFfmpegBinary } from "./oracle.js";

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function rgbToHex([r, g, b]) {
  return (
    "#" +
    [r, g, b]
      .map((c) => clampByte(c).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function rgbToHsl([r, g, b]) {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h / 6) * 360, s, l];
}

export function hslToRgb([h, s, l]) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp01(s);
  const ln = clamp01(l);
  if (sn === 0) {
    const v = clampByte(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t) => {
    let u = t;
    if (u < 0) u += 1;
    if (u > 1) u -= 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [
    clampByte(hue2rgb(hn + 1 / 3) * 255),
    clampByte(hue2rgb(hn) * 255),
    clampByte(hue2rgb(hn - 1 / 3) * 255),
  ];
}

/** WCAG 2.1 relative luminance for 8-bit sRGB triples. */
export function relativeLuminance([r, g, b]) {
  const lin = (v) => {
    const s = clampByte(v) / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.1 contrast ratio in `[1, 21]`. */
export function contrastRatio(rgbA, rgbB) {
  const la = relativeLuminance(rgbA);
  const lb = relativeLuminance(rgbB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function minContrastAgainst(fg, bgs) {
  let best = Infinity;
  for (const bg of bgs) {
    const cr = contrastRatio(fg, bg);
    if (cr < best) best = cr;
  }
  return best;
}

/**
 * Adjust HSL lightness deterministically until `fgRgb` achieves `minRatio` contrast
 * against every background in `backgrounds`.
 */
export function ensureContrast(fgRgb, backgrounds, minRatio = 4.5, preferLight = true) {
  const bgs = Array.isArray(backgrounds[0]) ? backgrounds : [backgrounds];
  if (minContrastAgainst(fgRgb, bgs) >= minRatio) return fgRgb.map(clampByte);

  const [h, s, l0] = rgbToHsl(fgRgb);
  let lo = preferLight ? l0 : 0;
  let hi = preferLight ? 1 : l0;
  const extreme = hslToRgb([h, s * 0.65, preferLight ? 1 : 0]);
  if (minContrastAgainst(extreme, bgs) < minRatio) {
    const whiteCr = minContrastAgainst([255, 255, 255], bgs);
    const blackCr = minContrastAgainst([0, 0, 0], bgs);
    return whiteCr >= blackCr ? [250, 251, 253] : [14, 16, 20];
  }

  let result = extreme;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const cand = hslToRgb([h, s, mid]);
    if (minContrastAgainst(cand, bgs) >= minRatio) {
      result = cand;
      if (preferLight) hi = mid;
      else lo = mid;
    } else {
      if (preferLight) lo = mid;
      else hi = mid;
    }
  }
  return result;
}

function distSq(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

/**
 * Deterministic farthest-first seeded K-means clustering over raw RGB24 bytes.
 * Returns clusters sorted by weight descending: `[{ rgb, hex, weight, lum, hue, sat, light }]`.
 */
export function extractPaletteFromRgb(rgbBytes, { k = 6, maxIter = 16 } = {}) {
  const totalPixels = Math.floor(rgbBytes.length / 3);
  if (totalPixels === 0) {
    throw new Error("Cannot extract palette from empty RGB buffer.");
  }
  const stride = Math.max(1, Math.floor(totalPixels / 4096));
  const pts = [];
  for (let i = 0; i < totalPixels; i += stride) {
    const o = i * 3;
    pts.push([rgbBytes[o], rgbBytes[o + 1], rgbBytes[o + 2]]);
  }

  const targetK = Math.max(1, Math.min(k, pts.length));
  // Deterministic initial seed: pixel closest to global mean RGB
  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (const p of pts) {
    mr += p[0];
    mg += p[1];
    mb += p[2];
  }
  const mean = [mr / pts.length, mg / pts.length, mb / pts.length];
  let seedIdx = 0;
  let minD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = distSq(pts[i], mean);
    if (d < minD) {
      minD = d;
      seedIdx = i;
    }
  }

  const centers = [pts[seedIdx].slice()];
  while (centers.length < targetK) {
    let farIdx = -1;
    let farDist = 0;
    for (let i = 0; i < pts.length; i++) {
      let nearest = Infinity;
      for (const c of centers) {
        const d = distSq(pts[i], c);
        if (d < nearest) nearest = d;
      }
      if (nearest > farDist) {
        farDist = nearest;
        farIdx = i;
      }
    }
    if (farIdx < 0 || farDist < 4) break;
    centers.push(pts[farIdx].slice());
  }

  const assign = new Int32Array(pts.length);
  const cCount = centers.length;
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    const sumR = new Float64Array(cCount);
    const sumG = new Float64Array(cCount);
    const sumB = new Float64Array(cCount);
    const cnt = new Int32Array(cCount);

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < cCount; c++) {
        const d = distSq(p, centers[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assign[i] !== best) {
        assign[i] = best;
        changed = true;
      }
      sumR[best] += p[0];
      sumG[best] += p[1];
      sumB[best] += p[2];
      cnt[best]++;
    }

    for (let c = 0; c < cCount; c++) {
      if (cnt[c] > 0) {
        centers[c][0] = sumR[c] / cnt[c];
        centers[c][1] = sumG[c] / cnt[c];
        centers[c][2] = sumB[c] / cnt[c];
      }
    }
    if (!changed) break;
  }

  const counts = new Int32Array(cCount);
  for (let i = 0; i < assign.length; i++) counts[assign[i]]++;

  const clusters = [];
  for (let c = 0; c < cCount; c++) {
    if (counts[c] === 0) continue;
    const rgb = centers[c].map(clampByte);
    const [hue, sat, light] = rgbToHsl(rgb);
    clusters.push({
      rgb,
      hex: rgbToHex(rgb),
      weight: Number((counts[c] / pts.length).toFixed(4)),
      lum: Number(relativeLuminance(rgb).toFixed(4)),
      hue,
      sat,
      light,
    });
  }
  clusters.sort((a, b) => b.weight - a.weight);
  return clusters;
}

/**
 * Derive a complete SuperSlide theme token object from raw RGB24 image bytes.
 */
export function buildThemeFromRgb(rgbBytes, { mode = "auto", name = "extracted" } = {}) {
  const clusters = extractPaletteFromRgb(rgbBytes, { k: 6 });
  const meanLum = clusters.reduce((acc, c) => acc + c.lum * c.weight, 0);
  const normalizedMode = String(mode || "auto").toLowerCase();
  const isLight =
    normalizedMode === "light"
      ? true
      : normalizedMode === "dark"
        ? false
        : meanLum > 0.42;

  const dominant = clusters[0];
  let bgBase = dominant;
  for (const c of clusters) {
    if (isLight && c.lum > bgBase.lum && c.weight >= 0.08) bgBase = c;
    if (!isLight && c.lum < bgBase.lum && c.weight >= 0.08) bgBase = c;
  }
  const [bh, bs, bl] = rgbToHsl(bgBase.rgb);
  const bgA = isLight
    ? hslToRgb([bh, Math.min(bs, 0.24), Math.max(0.91, Math.min(0.97, bl))])
    : hslToRgb([bh, Math.min(bs, 0.42), Math.max(0.04, Math.min(0.09, bl))]);
  const bgB = isLight
    ? hslToRgb([bh, Math.min(bs + 0.04, 0.28), Math.max(0.84, Math.min(0.92, bl - 0.05))])
    : hslToRgb([bh, Math.min(bs + 0.08, 0.5), Math.max(0.1, Math.min(0.17, bl + 0.07))]);

  let accentCluster = clusters[0];
  let bestScore = -1;
  for (const c of clusters) {
    const score = c.sat * Math.sqrt(Math.max(0.02, c.weight)) * (1 - Math.abs(c.light - 0.5) * 0.9);
    if (score > bestScore) {
      bestScore = score;
      accentCluster = c;
    }
  }
  const rawAccent =
    accentCluster.sat >= 0.14
      ? hslToRgb([accentCluster.hue, Math.max(0.55, Math.min(0.92, accentCluster.sat)), isLight ? 0.44 : 0.62])
      : hslToRgb([220, 0.78, isLight ? 0.45 : 0.64]);

  const bgs = [bgA, bgB];
  const ink = ensureContrast(isLight ? hslToRgb([bh, 0.12, 0.1]) : hslToRgb([bh, 0.18, 0.96]), bgs, 7.0, !isLight);
  const muted = ensureContrast(isLight ? hslToRgb([bh, 0.1, 0.36]) : hslToRgb([bh, 0.18, 0.7]), bgs, 4.5, !isLight);
  const accent = ensureContrast(rawAccent, bgs, 3.8, !isLight);

  const theme = {
    bgA: rgbToHex(bgA),
    bgB: rgbToHex(bgB),
    ink: rgbToHex(ink),
    muted: rgbToHex(muted),
    accent: rgbToHex(accent),
    hud: {
      color: rgbToHex(muted),
      font: "monoMed",
      alpha: isLight ? 0.8 : 0.78,
    },
    post: isLight
      ? {
          exposure: 1.0,
          bloom: 0,
          tone: "none",
          contrast: 1.02,
          saturation: 1.0,
          vignette: 0.09,
          grain: 0.014,
        }
      : {
          exposure: 1.06,
          bloom: 0.4,
          threshold: 0.86,
          tone: "agx",
          contrast: 1.05,
          saturation: 1.06,
          vignette: 0.3,
          grain: 0.018,
        },
  };

  return {
    name,
    mode: isLight ? "light" : "dark",
    meanLuminance: Number(meanLum.toFixed(3)),
    palette: clusters.map((c) => c.hex),
    contrast: {
      ink: Number(minContrastAgainst(ink, bgs).toFixed(2)),
      muted: Number(minContrastAgainst(muted, bgs).toFixed(2)),
      accent: Number(minContrastAgainst(accent, bgs).toFixed(2)),
    },
    theme,
  };
}

function toJsIdent(raw) {
  const cleaned = String(raw || "extractedTheme")
    .replace(/[^a-zA-Z0-9_$]+(.)/g, (_, ch) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9_$]/g, "");
  if (!cleaned) return "extractedTheme";
  return /^[0-9]/.test(cleaned) ? "_" + cleaned : cleaned;
}

/**
 * Decode `imagePath` using ffmpeg (96x96 RGB24) and derive a SuperSlide theme.
 */
export function runThemeFromImage(imagePath, { mode = "auto", name = null, outPath = null } = {}) {
  const absImg = path.resolve(imagePath);
  if (!fs.existsSync(absImg)) {
    throw new Error(`Image file not found: ${absImg}`);
  }
  const ffmpegBin = findFfmpegBinary();
  const rgb = execFileSync(
    ffmpegBin,
    ["-v", "error", "-i", absImg, "-frames:v", "1", "-vf", "scale=96:96:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
    { maxBuffer: 2 * 1024 * 1024 }
  );
  const themeName = name || toJsIdent(path.basename(absImg, path.extname(absImg)));
  const result = buildThemeFromRgb(rgb, { mode, name: themeName });

  let writtenPath = null;
  if (outPath) {
    writtenPath = path.resolve(outPath);
    fs.mkdirSync(path.dirname(writtenPath), { recursive: true });
    const ext = path.extname(writtenPath).toLowerCase();
    const content =
      ext === ".js" || ext === ".mjs"
        ? `export const ${toJsIdent(themeName)} = ${JSON.stringify(result.theme, null, 2)};\n`
        : JSON.stringify(result, null, 2) + "\n";
    fs.writeFileSync(writtenPath, content, "utf8");
  }

  return { ...result, imagePath: absImg, outPath: writtenPath };
}
