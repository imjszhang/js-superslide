/**
 * Scene 05 · `sprint` (`medium: "graphic"`, `polarity: "light"`, `role: "callback"`, `connector: "SO"`)
 *
 * Tactile museum cotton-rag bookend closing & 1:1 coordinate callback to Scene 01 — ZERO 3D CanvasTextures:
 *   - Shares S01's exact laid cold-press cotton-rag fiber relief, swaying botanical right-window dapple,
 *     journal double header rules, registration crops, and two-column ghost letterpress grid
 *   - B0 (`72 H`, delay 1.0s): exact S01 Data Availability band — a crisp pressed mineral-teal letterpress
 *     strikethrough sweeps across "Data available upon reasonable request.", stamping "-> .science"
 *   - B1 (`12.20`, delay 0.2s): flat cotton page scores & opens into a raised tactile bifold archival dossier
 *     resting above a sunlit linen drafting plane with soft oblique drop shadow & blind-debossed constellation seal
 *   - B2 (`500`, fast 1.4s/2.8s beat): turns focus across the valley spine onto the right spread folio
 *   - B3 (`1`, delay 0.4s): resolves into open warm sunlit cotton-rag breathing space anchored top-left by the
 *     official `assets/aipoch-icon-dark.png` (blended via THREE.Texture inside GLSL with paper grain — no CanvasTexture);
 *     bottom-right folio returns from `1,792` quietly home to `1`.
 */

import * as THREE from "three";
import {
  clamp,
  ease,
  lerp,
  smoothRange,
  Overlay,
  GLSL_MATH,
} from "superslide";
import { crispFade, editorialRise, loadDeckImage } from "../lookdev.js";

const FINALE_FRAG = `
${GLSL_MATH}
uniform float uAsp;
uniform float uStageT;
uniform float uJournalVis;
uniform float uStrikeP;
uniform float uStampHalo;
uniform float uFolioOpen;
uniform float uSpreadFocus;
uniform float uB3Resolve;
uniform float uHasIcon;
uniform float uIconAlpha;
uniform sampler2D uIconTex;

float paperHeight(vec2 p, vec2 uv) {
  float macro = mFbm2(p * 3.1 + vec2(1.4, -0.8), 3);
  float laid = sin(uv.y * 560.0 + mNoise2(p * 18.0) * 1.9) * 0.16;
  float chain = exp(-pow((fract(uv.x * 26.0) - 0.5) * 18.0, 2.0)) * 0.09;
  float tooth = mAnisoGrain(p * 34.0, vec2(2.4, 1.0), 0.38) * 0.42;
  float fine = mNoise2(p * 140.0 + vec2(3.1, 8.7)) * 0.24;
  return macro * 0.55 + tooth + fine + laid + chain;
}

float ghostTextBand(vec2 uv, float x0, float x1, float y0, float y1, float rows, float seed) {
  if (uv.x < x0 || uv.x > x1 || uv.y < y0 || uv.y > y1) return 0.0;
  float fy = (y1 - uv.y) / max(1e-4, y1 - y0) * rows;
  float rowIdx = floor(fy);
  float rowF = fract(fy);
  float inkV = smoothstep(0.18, 0.28, rowF) * (1.0 - smoothstep(0.50, 0.60, rowF));
  float paraBreak = step(0.14, mHash21(vec2(rowIdx * 1.13, seed + 2.1)));
  float nextBreak = step(0.14, mHash21(vec2((rowIdx + 1.0) * 1.13, seed + 2.1)));
  float lineLen = nextBreak < 0.5
    ? mix(0.32, 0.64, mHash21(vec2(rowIdx * 2.7, seed + 5.4)))
    : mix(0.84, 1.0, mHash21(vec2(rowIdx * 3.1, seed + 7.9)));
  float fx = (uv.x - x0) / max(1e-4, x1 - x0);
  if (fx > lineLen) return 0.0;
  float wx = fx * 15.5 + mHash21(vec2(rowIdx, seed)) * 9.0;
  float wordCell = floor(wx);
  float wordF = fract(wx);
  float isSpace = step(0.18, mHash21(vec2(wordCell, rowIdx + seed * 3.7)));
  float wordEdge = smoothstep(0.0, 0.08, wordF) * (1.0 - smoothstep(0.84, 0.96, wordF));
  float strokeTex = 0.78 + 0.22 * mNoise2(vec2(fx * 190.0, rowIdx * 4.3 + seed));
  return inkV * paraBreak * isSpace * wordEdge * strokeTex;
}

// Blind-debossed dot-constellation botanical ring echoing official AIPOCH Open-Science emblem (letterpress recess)
float blindSeal(vec2 uv, vec2 center, float radius) {
  vec2 q = (uv - center) * vec2(uAsp, 1.0);
  float r = length(q) / radius;
  if (r < 0.34 || r > 1.24) return 0.0;
  float ang = atan(q.y, q.x);
  float acc = 0.0;
  for (int ring = 0; ring < 3; ring++) {
    float fr = float(ring);
    float rTgt = 0.56 + fr * 0.21;
    float count = 16.0 + fr * 8.0;
    float ph = fr * 0.42;
    float aCell = floor((ang + 3.14159265 + ph) / 6.2831853 * count);
    float aCtr = (aCell + 0.5) / count * 6.2831853 - 3.14159265 - ph;
    float jitterR = (mHash21(vec2(aCell, fr * 7.1 + 1.3)) - 0.5) * 0.095;
    float dotR = mix(0.022, 0.044, mHash21(vec2(aCell * 2.3, fr * 5.7 + 4.2)));
    vec2 pDot = vec2(cos(aCtr), sin(aCtr)) * (rTgt + jitterR);
    vec2 d = q / radius - pDot;
    float dist = length(d);
    // Directional pressed rim shading (dark upper-right recess shadow, warm lower-left catch gleam)
    float bevel = clamp(dot(normalize(d + 1e-4), normalize(vec2(0.76, 0.65))), -1.0, 1.0);
    float rim = smoothstep(dotR * 1.45, dotR * 0.85, dist) * smoothstep(dotR * 0.2, dotR * 0.9, dist);
    float dish = 1.0 - smoothstep(dotR * 0.65, dotR * 1.05, dist);
    acc += (-dish * 0.42 + rim * bevel * 0.55);
  }
  return clamp(acc, -0.7, 0.7);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 applyWindowDaylight(vec3 base, vec2 uv, float warmth) {
  float sway = uStageT * 0.24;
  float diag = (uv.x - 0.46) * 0.86 + (uv.y - 0.48) * 0.54;
  float lightGrad = 0.76 + 0.46 * smoothstep(-0.62, 0.58, diag);
  vec2 dUv = vec2(uv.x * 2.1 + uv.y * 0.60, uv.y * 1.68 - uv.x * 0.36);
  dUv += vec2(sin(sway + dUv.y * 1.3) * 0.068, cos(sway * 0.76 + dUv.x * 1.1) * 0.052);
  float foliage = mNoise2(dUv * 1.82) * 0.58 + mNoise2(dUv * 3.85 + 2.1) * 0.28 + mNoise2(dUv * 7.6 - 1.4) * 0.14;
  float dapple = smoothstep(0.30, 0.72, foliage);
  float paneX = smoothstep(0.028, 0.130, abs(fract((uv.x * 0.88 + uv.y * 0.28) * 1.36 - 0.12) - 0.5));
  float paneY = smoothstep(0.024, 0.120, abs(fract((uv.y * 0.92 - uv.x * 0.24) * 1.14 + 0.18) - 0.5));
  float winMask = paneX * paneY * mix(0.46, 1.0, dapple);
  float sunWeight = smoothstep(0.06, 0.88, uv.x * 0.82 + uv.y * 0.24);
  float sunShade = mix(0.80, 1.15, winMask * sunWeight + (1.0 - sunWeight) * 0.40);
  vec3 warmPeak = mix(vec3(1.06, 1.01, 0.92), vec3(1.11, 1.02, 0.86), warmth);
  vec3 tint = mix(vec3(0.92, 0.94, 0.98), warmPeak, winMask * sunWeight);
  return base * lightGrad * sunShade * tint;
}

void main() {
  vec2 uv = vUv;
  vec2 p = uv * vec2(uAsp, 1.0);
  float hC = paperHeight(p, uv);
  float hX = paperHeight(p + vec2(0.0022, 0.0), uv + vec2(0.0022 / max(uAsp, 1.0), 0.0));
  float hY = paperHeight(p + vec2(0.0, 0.0022), uv + vec2(0.0, 0.0022));
  float relief = clamp(((hC - hX) * 0.78 + (hC - hY) * 0.62) * 1.92, -0.14, 0.14);
  float speck = smoothstep(0.948, 0.992, mNoise2(p * 128.0 + vec2(7.3, 2.9)));
  float linen = smoothstep(0.962, 0.996, mNoise2(vec2(p.x * 210.0 + p.y * 55.0, p.y * 42.0)));

  // Warm sunlit stone-linen drafting table (B1/B2) deepening irreversibly into smoked honey-walnut atelier desk in B3 (echoing S03!)
  float deskWeave = (mAnisoGrain(p * 52.0, vec2(1.0, 3.2), 0.28) + mAnisoGrain(p * 52.0, vec2(3.2, 1.0), 0.28)) * 0.5 - 0.5;
  float woodGrain = sin((p.x * 16.0 + mFbm2(p * vec2(1.8, 0.7), 3) * 3.8) * 3.14159) * 0.5 + 0.5;
  float plankSeam = aaLine(fract(p.y * 2.4 + 0.2) - 0.5, 0.006);
  vec3 linenBase = vec3(1.12, 1.03, 0.89) * (1.0 + deskWeave * 0.068 + (hC - 0.56) * 0.05);
  vec3 oakBase = mix(vec3(0.46, 0.36, 0.26), vec3(0.64, 0.52, 0.38), woodGrain) * (1.0 - plankSeam * 0.26 + deskWeave * 0.03);
  vec3 tableCol = mix(linenBase, oakBase, uB3Resolve);
  tableCol = applyWindowDaylight(tableCol, uv, uB3Resolve * 0.75 + 0.25);

  // Irreversible artifact shape evolution:
  //   B0: full-bleed flat S01 journal sheet (half 0.56x0.56)
  //   B1/B2: open wide bifold sprint archival spread (half 0.448x0.398)
  //   B3: ONE finished clothbound .science cotton monograph seated boldly at left-center atop sunlit honey-oak desk
  float sheetActive = max(uFolioOpen, uB3Resolve);
  float folioShiftX = mix(0.012, -0.014, uSpreadFocus) * uFolioOpen;
  vec2 spreadHalf = mix(vec2(0.56, 0.56), vec2(0.448, 0.398), uFolioOpen);
  vec2 spreadCtr = vec2(0.50 + folioShiftX, 0.50);
  vec2 bookHalf = vec2(0.322, 0.398);
  vec2 bookCtr = vec2(0.378, 0.50);
  vec2 fHalf = mix(spreadHalf, bookHalf, uB3Resolve);
  vec2 fCtr = mix(spreadCtr, bookCtr, uB3Resolve);
  vec2 dBox = (uv - fCtr) / fHalf;

  // Gentle organic curl arch raising each folio wing softly around its central stitched valley crease
  float spineX = uv.x - fCtr.x;
  float wingU = clamp(abs(spineX) / max(fHalf.x, 1e-4), 0.0, 1.0);
  float archLift = sin(wingU * 3.14159265) * 0.012 * uFolioOpen;
  vec2 pUv = uv + vec2(0.0, archLift * (uv.y - 0.5) * 1.6);

  float deckle = (mNoise2(vec2(uv.y * 38.0, 2.7)) + mNoise2(vec2(uv.x * 38.0, 6.1)) - 1.0) * 0.0018 * sheetActive;
  float sdFolio = sdRoundBox(uv - fCtr, fHalf, 0.002) + deckle;
  float inFolio = 1.0 - smoothstep(-0.0014, 0.0014, sdFolio);

  // Subtle brass drafting datum inlay & faint right-side open oak surface shadow cast by the finished monograph
  if (uB3Resolve > 0.01) {
    float brassRail = aaLine(uv.y - 0.102, 0.0008) * step(fCtr.x + fHalf.x + 0.03, uv.x) * step(uv.x, 0.94);
    float brassRailT = aaLine(uv.y - 0.898, 0.0008) * step(fCtr.x + fHalf.x + 0.03, uv.x) * step(uv.x, 0.94);
    tableCol = mix(tableCol, vec3(1.18, 0.96, 0.62), (brassRail + brassRailT) * 0.42 * uB3Resolve);
  }

  // Stacked paper-block right page-edges thickness peeking softly along the bottom/right trim in B3
  float shScale = mix(1.0, 1.45, uB3Resolve);
  float sdSh1 = sdRoundBox(uv - fCtr + vec2(0.014, 0.018) * sheetActive * shScale, fHalf * 0.998, 0.004);
  float sdSh2 = sdRoundBox(uv - fCtr + vec2(0.034, 0.040) * sheetActive * shScale, fHalf * 0.994, 0.012);
  float shDrop = (1.0 - smoothstep(-0.004, 0.018, sdSh1)) * mix(0.26, 0.44, uB3Resolve)
               + (1.0 - smoothstep(-0.008, 0.056, sdSh2)) * mix(0.16, 0.28, uB3Resolve);
  tableCol *= 1.0 - shDrop * sheetActive;

  // Archival museum cotton-rag sheet matching S01 linearly
  vec3 stock = vec3(1.58, 1.46, 1.26);
  stock *= 1.0 + (hC - 0.56) * 0.088 + relief * 0.40;
  stock = mix(stock, vec3(0.76, 0.68, 0.57), speck * 0.18 + linen * 0.10);
  vec3 col = applyWindowDaylight(stock, pUv, uB3Resolve * 0.78 + 0.18);

  vec3 inkCol = vec3(0.085, 0.082, 0.076);
  vec3 tealInk = vec3(0.055, 0.355, 0.298);

  // Exact S01 journal layout echoed in B0 (and resolving quietly into minimalist trim hairlines in B3)
  float topRule = aaLine(pUv.y - 0.872, 0.00085) * step(0.068, pUv.x) * step(pUv.x, 0.932);
  float topSub = aaLine(pUv.y - 0.865, 0.00045) * step(0.068, pUv.x) * step(pUv.x, 0.932) * 0.55;
  float botRule = aaLine(pUv.y - 0.095, 0.00075) * step(0.068, pUv.x) * step(pUv.x, 0.932);
  vec2 cr = abs(pUv - 0.5);
  float cropH = aaLine(cr.y - 0.435, 0.0006) * step(0.452, cr.x) * step(cr.x, 0.472);
  float cropV = aaLine(cr.x - 0.462, 0.0006) * step(0.422, cr.y) * step(cr.y, 0.448);

  float colL = ghostTextBand(pUv, 0.145, 0.472, 0.655, 0.822, 8.0, 1.7);
  float colR = ghostTextBand(pUv, 0.528, 0.855, 0.655, 0.822, 8.0, 8.3);
  float footL = ghostTextBand(pUv, 0.145, 0.472, 0.175, 0.325, 6.0, 15.1);
  float footR = ghostTextBand(pUv, 0.528, 0.855, 0.175, 0.325, 6.0, 22.9);
  float bandTop = aaLine(pUv.y - 0.608, 0.0009) * step(0.145, pUv.x) * step(pUv.x, 0.855);
  float bandBot = aaLine(pUv.y - 0.426, 0.0009) * step(0.145, pUv.x) * step(pUv.x, 0.855);
  float tabAccent = smoothstep(0.003, 0.0, abs(pUv.x - 0.50) - 0.028) * smoothstep(0.0022, 0.0, abs(pUv.y - 0.576) - 0.0018);

  float trimKeep = uJournalVis;
  col = mix(col, inkCol, clamp((footL + footR) * 0.19 * uJournalVis + (colL + colR) * 0.07 * uJournalVis + (topRule + topSub * 0.7 + botRule + cropH + cropV) * 0.38 * trimKeep + (bandTop + bandBot) * 0.44 * uJournalVis, 0.0, 0.72));
  col = mix(col, tealInk, tabAccent * 0.85 * uJournalVis);

  // B0 pressed mineral-teal letterpress strikethrough slashing across the original quote at y_px = 508 (uv.y = 0.5296)
  if (uStrikeP > 0.001 && uJournalVis > 0.01) {
    float sx0 = 0.326;
    float sx1 = mix(sx0, 0.674, uStrikeP);
    float sy = 0.5296 + (mNoise2(vec2(pUv.x * 48.0, 3.3)) - 0.5) * 0.0008;
    float inSeg = smoothstep(sx0 - 0.002, sx0 + 0.002, pUv.x) * (1.0 - smoothstep(sx1 - 0.002, sx1 + 0.002, pUv.x));
    float stroke = aaLine(pUv.y - sy, 0.0020) * inSeg;
    float inkTex = 0.84 + 0.16 * mNoise2(vec2(pUv.x * 160.0, pUv.y * 80.0));
    col = mix(col, tealInk, stroke * inkTex * 0.94 * uJournalVis);
    // Faint pressed deboss ivory-teal paper tint around the imprinted ".science" stamp below the struck quote
    float stampBox = smoothstep(0.095, 0.075, abs(pUv.x - 0.50)) * smoothstep(0.032, 0.020, abs(pUv.y - 0.464));
    col *= 1.0 - stampBox * 0.032 * uStampHalo * uJournalVis;
  }

  // B1 / B2 raised bifold spine valley crease, stitched binding thread ticks, and delicate opposing page trim rules
  if (uFolioOpen > 0.005) {
    float valley = exp(-pow(spineX * 26.0, 2.0));
    float slopeShade = exp(-pow((spineX - 0.018) * 14.0, 2.0)) * 0.095 - exp(-pow((spineX + 0.022) * 14.0, 2.0)) * 0.115;
    col *= 1.0 - valley * 0.24 * uFolioOpen + slopeShade * uFolioOpen;
    // Crisp linen saddle-stitch thread marks running down the spine fold
    float stitch = smoothstep(0.0014, 0.0004, abs(spineX)) * smoothstep(0.28, 0.42, fract(uv.y * 9.0)) * (1.0 - smoothstep(0.72, 0.86, fract(uv.y * 9.0)))
                 * step(abs(uv.y - fCtr.y), fHalf.y * 0.84);
    col = mix(col, vec3(0.42, 0.37, 0.30), stitch * 0.46 * uFolioOpen);
    // Fine inner archival border hairlines framing left & right folio spreads (no heavy UI boxes)
    float lRuleTop = aaLine(uv.y - (fCtr.y + fHalf.y - 0.068), 0.00075) * step(fCtr.x - fHalf.x + 0.048, uv.x) * step(uv.x, fCtr.x - 0.048);
    float lRuleBot = aaLine(uv.y - (fCtr.y - fHalf.y + 0.068), 0.00075) * step(fCtr.x - fHalf.x + 0.048, uv.x) * step(uv.x, fCtr.x - 0.048);
    float rRuleTop = aaLine(uv.y - (fCtr.y + fHalf.y - 0.068), 0.00075) * step(fCtr.x + 0.048, uv.x) * step(uv.x, fCtr.x + fHalf.x - 0.048);
    float rRuleBot = aaLine(uv.y - (fCtr.y - fHalf.y + 0.068), 0.00075) * step(fCtr.x + 0.048, uv.x) * step(uv.x, fCtr.x + fHalf.x - 0.048);
    // Quiet engraved mineral-teal horizontal accent bar beneath active spread header
    float lAccent = smoothstep(0.0018, 0.0, abs(uv.y - 0.576) - 0.0014) * step(0.103, uv.x) * step(uv.x, 0.168) * (1.0 - uSpreadFocus);
    float rAccent = smoothstep(0.0018, 0.0, abs(uv.y - 0.726) - 0.0014) * step(0.540, uv.x) * step(uv.x, 0.605) * uSpreadFocus;
    // Two hairline track dividers resting unobtrusively on the active left page in B1
    float trackTick = aaLine(uv.y - 0.510, 0.00065) * step(0.103, uv.x) * step(uv.x, 0.395) * (1.0 - uSpreadFocus) * 0.28;
    // Blind-debossed dot-constellation archival emblem on the quiet opposite page
    vec2 sealCtr = mix(vec2(fCtr.x + fHalf.x * 0.52, 0.50), vec2(fCtr.x - fHalf.x * 0.52, 0.50), smoothstep(0.15, 0.85, uSpreadFocus));
    float seal = blindSeal(pUv, sealCtr, 0.222);
    col *= 1.0 + seal * 0.34 * uFolioOpen;
    // Ghost monograph micro-lines resting below the blind-debossed seal
    float sFootX0 = sealCtr.x - 0.115;
    float sFootX1 = sealCtr.x + 0.115;
    float sFoot = ghostTextBand(pUv, sFootX0, sFootX1, 0.205, 0.260, 2.0, 41.3);
    col = mix(col, inkCol, clamp((lRuleTop + lRuleBot + rRuleTop + rRuleBot) * 0.30 + trackTick + sFoot * 0.18, 0.0, 0.6) * uFolioOpen);
    col = mix(col, tealInk, clamp(lAccent + rAccent, 0.0, 1.0) * 0.86 * uFolioOpen);
    // Warm crisp highlight along cut right/top bevel edges of the thick cotton dossier sheet
    float cutRim = smoothstep(0.0045, 0.0, abs(sdFolio));
    col += vec3(0.24, 0.21, 0.16) * cutRim * smoothstep(-0.2, 0.6, dBox.x + dBox.y) * uFolioOpen;
  }

  // B3 finished standalone clothbound .science cotton monograph: mineral-teal linen spine band, pressed hinge crease & grand blind-debossed crest
  if (uB3Resolve > 0.005) {
    float leftEdge = fCtr.x - fHalf.x;
    float rightEdge = fCtr.x + fHalf.x;
    float inSpineCloth = 1.0 - smoothstep(leftEdge + 0.025, leftEdge + 0.027, uv.x);
    float clothTex = 0.92 + 0.08 * deskWeave * 2.5;
    vec3 clothCol = applyWindowDaylight(vec3(0.072, 0.305, 0.258) * clothTex, uv, 0.35);
    col = mix(col, clothCol, inSpineCloth * uB3Resolve);
    // Crisp debossed French-joint bookbinding hinge groove running vertically beside the teal cloth spine
    float grooveX = uv.x - (leftEdge + 0.035);
    float hingeGroove = exp(-grooveX * grooveX * 42000.0) * 0.22 - exp(-(grooveX - 0.003) * (grooveX - 0.003) * 42000.0) * 0.10;
    col *= 1.0 - hingeGroove * uB3Resolve;
    // Fine stacked cotton page block edge striation along the right trim
    float pageEdge = smoothstep(rightEdge - 0.011, rightEdge - 0.009, uv.x);
    float leaves = 0.86 + 0.14 * sin(uv.x * 1650.0);
    col = mix(col, col * vec3(0.92, 0.89, 0.84) * leaves, pageEdge * uB3Resolve);
    // Blind-debossed dot-constellation archival emblem pressed quietly across the lower-right side of the sunlit cover
    float sealBig = blindSeal(pUv, vec2(0.575, 0.485), 0.215);
    col *= 1.0 + sealBig * 0.32 * uB3Resolve;
    float ruleEnd = smoothstep(0.0018, 0.0, abs(pUv.y - 0.488) - 0.0012) * step(0.103, pUv.x) * step(pUv.x, 0.242);
    col = mix(col, tealInk, ruleEnd * 0.88 * uB3Resolve);
    float coverTrimT = aaLine(uv.y - (fCtr.y + fHalf.y - 0.048), 0.00075) * step(leftEdge + 0.048, uv.x) * step(uv.x, rightEdge - 0.036);
    float coverTrimB = aaLine(uv.y - (fCtr.y - fHalf.y + 0.048), 0.00075) * step(leftEdge + 0.048, uv.x) * step(uv.x, rightEdge - 0.036);
    col = mix(col, inkCol, (coverTrimT + coverTrimB) * 0.28 * uB3Resolve);
    // Warm top/right paper-board cut rim specular highlight
    float rimCut = smoothstep(0.0042, 0.0, abs(sdFolio));
    col += vec3(0.28, 0.24, 0.18) * rimCut * smoothstep(-0.2, 0.6, dBox.x + dBox.y) * uB3Resolve;
  }

  // Official assets/aipoch-icon-dark.png composited via explicit mip LOD (zero 2x2 branch-edge mip seam)
  if (uHasIcon > 0.5 && uIconAlpha > 0.004) {
    vec2 pxPos = vec2(uv.x * 1920.0, (1.0 - uv.y) * 1080.0);
    vec2 iUv = (pxPos - vec2(196.0, 268.0)) / 78.0;
    if (iUv.x > 0.02 && iUv.x < 0.98 && iUv.y > 0.02 && iUv.y < 0.98) {
      vec4 ic = textureLod(uIconTex, vec2(iUv.x, 1.0 - iUv.y), 3.7);
      vec3 icLin = pow(max(ic.rgb, vec3(0.0)), vec3(2.2)) * (0.94 + relief * 0.35);
      float inkCov = ic.a * smoothstep(0.92, 0.52, ic.r);
      col = mix(col, icLin * 0.82, inkCov * uIconAlpha);
    }
  }

  vec3 outCol = mix(tableCol, col, mix(1.0, inFolio, sheetActive));
  o = vec4(max(outCol, vec3(0.0)), 1.0);
}
`;

export const s05Sprint = {
  id: "sprint",
  title: "交能重跑的证据",
  medium: "graphic",
  enterWith: "sheet-lift",
  hud: { color: "auto", font: "monoMed", alpha: 0.72 },
  narrative: {
    role: "callback",
    polarity: "light",
    connector: "SO",
    handoff: "Scene 04 暗房灯箱上的检验片抬升入明亮自然光，铺平回 Scene 01 论文末页的同一纸面坐标系",
    question: "既然 AI 不能替人兜底，这个冬天你可以从哪一步开始？",
    claim: "加入 AIPOCH Open-Science Sprint 2026（12.20 — 12.22，72h 线上冲刺），不交摘要，交出一份可审阅、可 Fork 的 .science 研究包。",
    evidence: "约 500 名、万元级现金奖池；方向 A 论文复现 / 方向 B MCP 与 SKILL.md 工作流；源码 github.com/aipoch/open-science；报名下载 aipoch.com/open-science；公众号：AIPOCH。",
    source: "AIPOCH Open-Science Sprint 2026 官方公告（aipoch.com/open-science）",
    callback: "原位划去 Scene 01 的 Data available upon reasonable request. 并压印 .science；角标由 1,792 稳稳归回到 1",
  },
  beats: [
    { delay: 1.0, dur: 2.2, hold: 3.8, page: "72 H" },
    { delay: 0.2, dur: 3.6, hold: 4.6, page: "12.20" },
    { delay: 0.0, dur: 1.4, hold: 2.8, page: "500" },
    { delay: 0.4, dur: 3.2, hold: 8.4, page: "1" },
  ],
  notes: [
    "AI 替不了人兜底。这场冲刺不比摘要漂亮，只看谁的证据经得起别人重跑。",
    "12 月 20 至 22 日线上自选课题：复现一篇论文，或搭一条可复用的科研工作流。",
    "可配合导出 Research Film，辅助展示推导过程。",
    "（放慢收轻。）1,792 篇里留下的太少。这个冬天，先从你桌上这一份开始。",
  ],

  create(ctx) {
    const rt = ctx.gfx.target({ depth: false, samples: 0 });
    const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
    dummyTex.needsUpdate = true;
    let iconTex = null;
    let disposed = false;

    const paperPass = ctx.gfx.pass(FINALE_FRAG, {
      uAsp: ctx.gfx.aspect || 16 / 9,
      uStageT: 0,
      uJournalVis: 1,
      uStrikeP: 0,
      uStampHalo: 0,
      uFolioOpen: 0,
      uSpreadFocus: 0,
      uB3Resolve: 0,
      uHasIcon: 0,
      uIconAlpha: 0,
      uIconTex: dummyTex,
    });

    loadDeckImage("aipoch-icon-dark.png").then((img) => {
      if (disposed || !img) return;
      const tex = new THREE.Texture(img);
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(8, ctx.gfx.r?.capabilities?.getMaxAnisotropy?.() || 4);
      tex.needsUpdate = true;
      iconTex = tex;
      paperPass.u.uIconTex.value = tex;
      paperPass.u.uHasIcon.value = 1;
    });

    const ov = new Overlay(ctx.gfx, ctx.view);
    const cInk = "#151412";
    const cSoft = "#4c463d";
    const cMuted = "#777066";
    const cTeal = "#0d5c50";

    // B0 (`Raw: 59` — 1:1 centered callback echoing S01's exact quote band, cleanly unmounted upon B1)
    const b0Head = ov.add(ctx.text("不交摘要，交能重跑的证据。", {
      x: 960, y: 312, size: 58, font: "cjkBold", color: cInk,
      align: "center", valign: "middle", tracking: -0.01,
    }));
    const b0Old = ov.add(ctx.text("“Data available upon reasonable request.”", {
      x: 960, y: 508, size: 42, font: "serifIt", color: cMuted,
      align: "center", valign: "middle", tracking: -0.01,
    }));
    const b0New = ov.add(ctx.text("→ .science", {
      x: 960, y: 580, size: 38, font: "serif", color: cTeal,
      align: "center", valign: "middle", tracking: 0.01,
    }));

    // B1 (`Raw: 58` — sunlit left page of the raised bifold archival dossier spread)
    const b1Title = ov.add(ctx.text("Open-Science\nSprint 2026", {
      x: 196, y: 330, size: 60, font: "serif", color: cInk,
      align: "left", valign: "top", leading: 1.08, tracking: -0.015,
    }));
    const b1Date = ov.add(ctx.text("12.20 — 12.22 · 72h 线上冲刺", {
      x: 198, y: 492, size: 28, font: "cjkBold", color: cTeal,
      align: "left", valign: "top", tracking: 0.01,
    }));
    const b1Track = ov.add(ctx.text("论文复现 · MCP / SKILL.md 工作流", {
      x: 198, y: 560, size: 22, font: "cjk", color: cSoft,
      align: "left", valign: "top", tracking: 0.02,
    }));

    // B2 (`Raw: 62` — crisp fast beat stepping cleanly across the stitched spine onto the right folio spread)
    const b2Scale = ov.add(ctx.text("约 500 名 · 万元级现金奖池", {
      x: 1036, y: 356, size: 46, font: "cjkBold", color: cInk,
      align: "left", valign: "top", tracking: -0.01,
    }));
    const b2Deliver = ov.add(ctx.text("提交可 Fork 的 .science 包", {
      x: 1036, y: 446, size: 28, font: "cjk", color: "#2b2823",
      align: "left", valign: "top",
    }));
    const b2Repo = ov.add(ctx.text("源码：github.com/aipoch/open-science", {
      x: 1036, y: 518, size: 20, font: "monoMed", color: cTeal,
      align: "left", valign: "top", tracking: 0.01,
    }));

    // B3 (`Raw: 52`, settled 64 / 22 = 2.91x >= 2.2x — disciplined left editorial rail inside bound cover beneath official icon)
    const b3Head = ov.add(ctx.text("从你的问题开始，\n交出这一份。", {
      x: 196, y: 382, size: 64, font: "cjkBold", color: cInk,
      align: "left", valign: "top", leading: 1.18, tracking: -0.015,
    }));
    const b3Url = ov.add(ctx.text("报名下载：aipoch.com/open-science", {
      x: 198, y: 598, size: 25, font: "monoMed", color: cTeal,
      align: "left", valign: "top", tracking: 0.01,
    }));
    const b3Wechat = ov.add(ctx.text("公众号：AIPOCH", {
      x: 198, y: 650, size: 22, font: "cjk", color: cSoft,
      align: "left", valign: "top", tracking: 0.04,
    }));

    const clearGroup = (arr) => arr.forEach((t) => t.show(0));
    let strikeSfx = false;
    let folioSfx = false;
    let flipSfx = false;

    return {
      update(s) {
        const p0 = s.p[0] || 0;
        const p1 = s.p[1] || 0;
        const p2 = s.p[2] || 0;
        const p3 = s.p[3] || 0;
        const since1 = s._since?.[1] ?? (s.beat >= 1 ? 30 : 0);
        const since2 = s._since?.[2] ?? (s.beat >= 2 ? 30 : 0);
        const since3 = s._since?.[3] ?? (s.beat >= 3 ? 30 : 0);
        const sceneExit = s.exit ? clamp(s.exit * 4.5, 0, 1) : 0;

        if (s.beat === 0 && p0 > 0.24 && !strikeSfx) {
          strikeSfx = true;
          ctx.audio?.sfx?.("paper", { gain: 0.22 });
        }
        if (s.beat === 1 && since1 > 0.12 && !folioSfx) {
          folioSfx = true;
          ctx.audio?.sfx?.("paper", { gain: 0.28 });
        }
        if (s.beat === 2 && since2 > 0.08 && !flipSfx) {
          flipSfx = true;
          ctx.audio?.sfx?.("tick", { gain: 0.16 });
        }

        const toB1 = s.beat < 1 ? 0 : ease.io3(smoothRange(0.0, 0.95, since1));
        const toB2 = s.beat < 2 ? 0 : ease.io3(smoothRange(0.0, 0.65, since2));
        const toB3 = s.beat < 3 ? 0 : ease.io3(smoothRange(0.0, 1.05, since3));

        paperPass.u.uAsp.value = ctx.gfx.aspect || 16 / 9;
        paperPass.u.uStageT.value = s.t || 0;
        paperPass.u.uJournalVis.value = 1.0 - toB1;
        paperPass.u.uStrikeP.value = ease.out3(clamp((p0 - 0.18) / 0.42, 0, 1));
        paperPass.u.uStampHalo.value = ease.out2(clamp((p0 - 0.44) / 0.34, 0, 1));
        paperPass.u.uFolioOpen.value = toB1 * (1.0 - toB3);
        paperPass.u.uSpreadFocus.value = toB2;
        paperPass.u.uB3Resolve.value = toB3;
        paperPass.u.uIconAlpha.value = s.beat < 3 ? 0 : ease.out3(clamp(p3 * 1.9, 0, 1)) * (1.0 - sceneExit);

        // B0 (`Raw: 59`, delay: 1.0s via p0; unmounted strictly on B1 entry)
        const o0 = Math.max(s.beat >= 1 ? smoothRange(0.0, 0.26, since1) : 0, sceneExit);
        if (p0 <= 0.002 || o0 >= 0.99) clearGroup([b0Head, b0Old, b0New]);
        else {
          b0Old.show(clamp(p0 * 2.6, 0, 1), { q: o0, style: crispFade(0) });
          b0New.show(clamp((p0 - 0.44) * 2.4, 0, 1), { q: o0, style: editorialRise(12, 2.0) });
          b0Head.show(clamp((p0 - 0.52) * 2.4, 0, 1), { q: o0, style: editorialRise(18, 2.8) });
        }

        // B1 (`Raw: 58`, left folio spread)
        const o1 = Math.max(s.beat >= 2 ? smoothRange(0.0, 0.24, since2) : 0, sceneExit);
        if (s.beat < 1 || p1 <= 0.04 || o1 >= 0.99) clearGroup([b1Title, b1Date, b1Track]);
        else {
          b1Title.show(clamp((p1 - 0.04) * 1.9, 0, 1), { by: "line", stagger: 0.16, q: o1, style: editorialRise(18, 2.8) });
          b1Date.show(clamp((p1 - 0.22) * 2.1, 0, 1), { q: o1, style: crispFade(8) });
          b1Track.show(clamp((p1 - 0.34) * 2.2, 0, 1), { q: o1, style: crispFade(8) });
        }

        // B2 (`Raw: 62`, crisp fast beat on right folio spread)
        const o2 = Math.max(s.beat >= 3 ? smoothRange(0.0, 0.26, since3) : 0, sceneExit);
        if (s.beat < 2 || p2 <= 0.02 || o2 >= 0.99) clearGroup([b2Scale, b2Deliver, b2Repo]);
        else {
          b2Scale.show(clamp(p2 * 2.2, 0, 1), { q: o2, style: editorialRise(14, 2.4) });
          b2Deliver.show(clamp((p2 - 0.18) * 2.4, 0, 1), { q: o2, style: crispFade(8) });
          b2Repo.show(clamp((p2 - 0.32) * 2.6, 0, 1), { q: o2, style: crispFade(6) });
        }

        // B3 (`Raw: 52`, quiet sunlit bookend closing anchored under official AIPOCH icon)
        if (s.beat < 3 || p3 <= 0.002 || sceneExit >= 0.99) clearGroup([b3Head, b3Url, b3Wechat]);
        else {
          b3Head.show(clamp(p3 * 1.8, 0, 1), { by: "line", stagger: 0.18, q: sceneExit, style: editorialRise(18, 2.8) });
          b3Url.show(clamp((p3 - 0.26) * 2.1, 0, 1), { q: sceneExit, style: crispFade(8) });
          b3Wechat.show(clamp((p3 - 0.38) * 2.2, 0, 1), { q: sceneExit, style: crispFade(6) });
        }
      },

      render(out, s) {
        if (s && typeof s === "object") s._depth = null;
        paperPass.render(rt, false);
        ctx.gfx.post(rt, out, {
          exposure: 1.04,
          bloom: 0.055,
          threshold: 1.08,
          halation: 0.045,
          tone: "agx",
          aa: "none",
          contrast: 1.10,
          saturation: 1.04,
          vignette: 0.15,
          grain: 0.014,
          time: s?.t || 0,
        });
        ov.render(out);
      },

      dispose() {
        disposed = true;
        ctx.gfx.free(rt);
        paperPass.dispose();
        dummyTex.dispose();
        if (iconTex) iconTex.dispose();
        for (const t of [b0Head, b0Old, b0New, b1Title, b1Date, b1Track, b2Scale, b2Deliver, b2Repo, b3Head, b3Url, b3Wechat]) {
          t.dispose();
        }
      },
    };
  },
};
