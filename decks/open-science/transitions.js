/**
 * Custom depth-aware physical transitions for AIPOCH Open-Science Sprint 2026.
 *
 * Stage 3 full 4-transition physical chain (`5.4s` total):
 *   - `crease-tear` (1.2s): S01 (`request`) -> S02 (`vanishing`)
 *     Continues S01 B2's exact torn vertical deckle seam (`baseL = 0.465`, `baseR = 0.768`),
 *     peeling both cotton-rag halves smoothly off-frame with lifted edge curl, exposed pulp rim,
 *     and tight soft shadows falling onto the depth-parallaxed 1,792-sheet obsidian archive.
 *   - `dawn-beam` (1.6s): S02 (`vanishing`) -> S03 (`capsule`)
 *     Diagonal morning window-light front sweeping upper-right -> lower-left along S03's linear
 *     depth relief, carrying a thin warm Tyndall diffraction ribbon with sharp non-ghost boundary.
 *   - `shutter-blackout` (1.1s): S03 (`capsule`) -> S04 (`honesty`)
 *     Twin heavy horizontal anodized darkroom shutter blades snap shut over S03's warm sunlit window,
 *     hold a razor-thin cold optical slit hairline, then open onto S04's depth-parallaxed cold lightbox.
 *   - `sheet-lift` (1.5s): S04 (`honesty`) -> S05 (`sprint`)
 *     Archival cotton inspection sheet curls cleanly upward off S04's darkroom light table under natural
 *     window daylight, casting a soft lifting shadow until settling flat into S05's 1:1 S01 page frame.
 */

import { createDepthTransition, GLSL_MATH } from "superslide";

export const creaseTear = createDepthTransition({
  dur: 1.2,
  linked: true,
  foley: "paper",
  frag: `
${GLSL_MATH}

float deckleEdge(float y, float seed) {
  float n1 = (mNoise2(vec2(y * 7.5, seed + 1.3)) - 0.5) * 0.017;
  float n2 = (mNoise2(vec2(y * 23.0, seed + 4.7)) - 0.5) * 0.0068;
  float n3 = (mNoise2(vec2(y * 68.0, seed + 9.2)) - 0.5) * 0.0024;
  float n4 = (mNoise2(vec2(y * 165.0, seed + 14.8)) - 0.5) * 0.0009;
  return n1 + n2 + n3 + n4;
}

void main() {
  vec2 uv = vUv;
  float e = p * p * p * (p * (p * 6.0 - 15.0) + 10.0);
  float eo = 1.0 - pow(1.0 - p, 3.0);

  // Matches s01-request settled B2 tear coordinates (uTear = ease.io3(0.92) -> eTear ~= 1.0)
  float baseL = 0.465 + deckleEdge(uv.y, 3.1);
  float baseR = 0.768 + deckleEdge(uv.y, 7.9);

  float shiftL = smoothstep(0.0, 0.955, e) * 0.515;
  float shiftR = smoothstep(0.0, 0.945, e) * 0.285;
  float curL = baseL - shiftL;
  float curR = baseR + shiftR;

  // Incoming 3D obsidian archive gently pulls forward with subtle depth parallax through the tear
  vec2 pivot = vec2(0.58, 0.50);
  float dB = depthNormB(uv);
  float bScale = mix(0.955, 1.0, eo);
  vec2 uvB = (uv - pivot) * (bScale - (1.0 - dB) * (1.0 - e) * 0.016) + pivot;
  vec3 colB = texture(tB, clamp(uvB, 0.001, 0.999)).rgb;

  // Blend pre-opened dark chasm verbatim from S01 at p <= 0.025 into crisp live S02 well before mid-frame
  float chasmReveal = smoothstep(0.025, 0.21, p);
  vec3 gapBase = mix(texture(tA, uv).rgb, colB, chasmReveal);

  // Crisp soft cast shadows falling from both departing lifted cotton edges onto the dark vault
  float shFade = (1.0 - smoothstep(0.84, 0.97, p));
  float shL = 1.0 - 0.74 * exp(-max(0.0, uv.x - curL) * 42.0) * smoothstep(-0.04, 0.06, curL) * shFade;
  float shR = 1.0 - 0.68 * exp(-max(0.0, curR - uv.x) * 42.0) * smoothstep(1.04, 0.94, curR) * shFade;
  vec3 colGap = gapBase * shL * shR;

  float leftMask = 1.0 - smoothstep(curL - 0.0024, curL + 0.0018, uv.x);
  float rightMask = smoothstep(curR - 0.0018, curR + 0.0024, uv.x);
  float paperMask = clamp(leftMask + rightMask, 0.0, 1.0);

  if (paperMask <= 0.001) {
    o = vec4(colGap, 1.0);
    return;
  }

  bool isLeft = leftMask >= rightMask;
  float distEdge = isLeft ? max(0.0, curL - uv.x) : max(0.0, uv.x - curR);
  float curlAmt = sin(p * 3.14159265) * 0.85;
  float curl = exp(-distEdge * 16.0) * curlAmt;

  vec2 srcUv = isLeft
    ? vec2(clamp(uv.x + shiftL, 0.001, max(0.002, baseL - 0.0035)), clamp((uv.y - 0.5) * (1.0 - curl * 0.020) + 0.5, 0.001, 0.999))
    : vec2(clamp(uv.x - shiftR, min(0.998, baseR + 0.0035), 0.999), clamp((uv.y - 0.5) * (1.0 - curl * 0.020) + 0.5, 0.001, 0.999));

  vec3 colPaper = texture(tA, srcUv).rgb;
  // Subtle raking curl shade & crisp warm-ivory cellulose pulp gleam along the tearing margin
  float shade = isLeft ? (1.0 + curl * 0.14) : (1.0 - curl * 0.12 + exp(-distEdge * 95.0) * curlAmt * 0.10);
  colPaper *= shade;
  float fiber = 0.68 + 0.32 * mNoise2(vec2(uv.y * 145.0, isLeft ? 1.4 : 6.2));
  float rim = smoothstep(0.0072, 0.0005, distEdge) * smoothstep(0.02, 0.16, p) * shFade * fiber;
  colPaper = mix(colPaper, isLeft ? vec3(0.98, 0.955, 0.905) : vec3(0.87, 0.84, 0.78), rim * 0.72);

  o = vec4(mix(colGap, colPaper, paperMask), 1.0);
}
`,
});

export const dawnBeam = createDepthTransition({
  dur: 1.6,
  linked: true,
  foley: "whoosh",
  frag: `
${GLSL_MATH}

void main() {
  vec2 uv = vUv;
  float e = p * p * p * (p * (p * 6.0 - 15.0) + 10.0);
  float env = smoothstep(0.03, 0.15, p) * (1.0 - smoothstep(0.85, 0.97, p));

  // Subtle coupled optical drift: S02 yields softly down-left as S03's sunlit oak atelier settles forward
  float dA = depthNormA(uv);
  float dB = depthNormB(uv);
  vec2 uvA = (uv - vec2(0.72, 0.68)) * mix(1.0, 0.968, e) + vec2(0.72, 0.68)
           + vec2(-0.018, -0.008) * e * (0.65 + 0.35 * (1.0 - dA));
  vec2 uvB = (uv - vec2(0.56, 0.48)) * mix(1.028, 1.0, e) + vec2(0.56, 0.48)
           + vec2(0.016, 0.006) * (1.0 - e) * (0.60 + 0.40 * (1.0 - dB));

  vec3 colA = texture(tA, clamp(uvA, 0.001, 0.999)).rgb;
  vec3 colB = texture(tB, clamp(uvB, 0.001, 0.999)).rgb;

  // Diagonal morning shutter front running upper-right -> lower-left, bent by real incoming 3D depth
  float proj = (1.0 - uv.x) * 0.74 + (1.0 - uv.y) * 0.26;
  float relB = uHasDepthB > 0.5 ? (dB - 0.5) * 0.090 : 0.0;
  float barWave = (mNoise2(vec2((uv.x - uv.y) * 4.2, 2.7)) - 0.5) * 0.022;
  float coord = proj + relB + barWave;

  float cut = mix(-0.14, 1.14, e);
  float d = coord - cut;

  // Razor-clean optical shutter front keeps mid-frame ghost ratio minimal
  float reveal = 1.0 - smoothstep(-0.016, 0.016, d);

  // Subtle warm pre-illumination kissing the dark vault just ahead of the arriving window sunlight
  float preWarm = exp(-max(d, 0.0) * 16.0) * step(0.0, d) * env;
  colA += vec3(0.42, 0.28, 0.14) * preWarm * (0.35 + 0.65 * (1.0 - dA));

  vec3 col = mix(colA, colB, reveal);

  // Thin luminous ivory-gold Tyndall diffraction ribbon strictly hugging the advancing light front
  float ribbonCore = exp(-d * d * 1250.0) * env;
  float ribbonHalo = exp(-d * d * 160.0) * env;
  col += vec3(1.0, 0.93, 0.78) * ribbonCore * 0.36 + vec3(1.0, 0.84, 0.58) * ribbonHalo * 0.14;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`,
});

export const shutterBlackout = createDepthTransition({
  dur: 1.1,
  linked: true,
  foley: "thud",
  frag: `
${GLSL_MATH}

void main() {
  vec2 uv = vUv;
  float closeEnd = 0.34;
  float openStart = 0.39;
  float dy = abs(uv.y - 0.5);

  bool isClosing = p < closeEnd;
  bool isOpening = p > openStart;
  float halfGap = 0.0;
  float cProg = 0.0;
  float oProg = 0.0;

  if (isClosing) {
    float t = clamp(p / closeEnd, 0.0, 1.0);
    cProg = t * t * (3.0 - 2.0 * t);
    halfGap = mix(0.535, 0.0, cProg);
  } else if (isOpening) {
    float t = clamp((p - openStart) / (1.0 - openStart), 0.0, 1.0);
    oProg = 1.0 - pow(1.0 - t, 3.0);
    halfGap = mix(0.0, 0.535, oProg);
  }

  float inBlade = smoothstep(halfGap - 0.0018, halfGap + 0.0018, dy);
  float distOpen = max(0.0, halfGap - dy);
  float distBlade = max(0.0, dy - halfGap);

  vec3 viewCol = vec3(0.012, 0.015, 0.020);
  if (isClosing) {
    float dA = depthNormA(uv);
    float sA = mix(1.0, 1.028, cProg);
    vec2 uvA = (uv - 0.5) * (sA - (1.0 - dA) * cProg * 0.012) + 0.5;
    viewCol = texture(tA, clamp(uvA, 0.001, 0.999)).rgb;
    float sh = 1.0 - 0.72 * exp(-distOpen * 34.0) * smoothstep(0.02, 0.14, p);
    viewCol *= sh * mix(1.0, 0.52, cProg * cProg);
  } else if (isOpening) {
    float dB = depthNormB(uv);
    float sB = mix(0.958, 1.0, oProg);
    vec2 uvB = (uv - 0.5) * (sB - (1.0 - dB) * (1.0 - oProg) * 0.018) + 0.5;
    viewCol = texture(tB, clamp(uvB, 0.001, 0.999)).rgb;
    float sh = 1.0 - 0.78 * exp(-distOpen * 36.0) * (1.0 - smoothstep(0.86, 0.98, p));
    viewCol *= sh;
  }

  // Brushed anodized darkroom steel shutter jaw with thin machined bevel gleam strictly at aperture lip
  float brush = (mAnisoGrain(vec2(uv.x * uAsp * 22.0, uv.y * 90.0), vec2(5.5, 1.0), 0.22) - 0.5) * 0.018;
  float groove = exp(-pow(fract(distBlade * 18.0) - 0.5, 2.0) * 180.0) * 0.006;
  vec3 bladeCol = vec3(0.020, 0.023, 0.029) + vec3(brush - groove);
  float lipBevel = exp(-distBlade * 240.0) * smoothstep(0.018, 0.08, p) * (1.0 - smoothstep(0.92, 0.985, p));
  vec3 lipTint = isOpening ? vec3(0.42, 0.50, 0.60) : vec3(0.36, 0.31, 0.25);
  bladeCol += lipTint * lipBevel * 0.65;

  vec3 col = mix(viewCol, bladeCol, inBlade);

  // Brief razor-thin cold optical slit hairline flashing calmly right as the shutter reaches seal
  float sealEnv = smoothstep(closeEnd - 0.04, closeEnd, p) * (1.0 - smoothstep(openStart, openStart + 0.05, p));
  float slitLine = exp(-dy * dy * 46000.0) * sealEnv;
  col += vec3(0.68, 0.80, 0.94) * slitLine * 0.55;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`,
});

export const sheetLift = createDepthTransition({
  dur: 1.5,
  linked: true,
  foley: "paper",
  frag: `
${GLSL_MATH}

void main() {
  vec2 uv = vUv;
  float e = p * p * p * (p * (p * 6.0 - 15.0) + 10.0);
  float env = smoothstep(0.03, 0.14, p) * (1.0 - smoothstep(0.86, 0.97, p));

  float dA = depthNormA(uv);
  float bow = sin(uv.x * 3.14159265) * 0.042 * env;
  float deckle = (mNoise2(vec2(uv.x * 18.0, 3.1)) - 0.5) * 0.0075 * env
               + (mNoise2(vec2(uv.x * 64.0, 9.7)) - 0.5) * 0.0024 * env;
  float reliefA = uHasDepthA > 0.5 ? (1.0 - dA) * 0.036 * env : 0.0;
  float edgeY = mix(-0.10, 1.10, e) + bow + deckle - reliefA;

  float dist = edgeY - uv.y;
  float isSheet = smoothstep(-0.0028, 0.0028, dist);

  // Darkroom lightbox retreats gently downward behind the rising archival cotton sheet
  vec2 uvA = (uv - vec2(0.5, 0.56)) * mix(1.0, 0.962, e) + vec2(0.5, 0.56) + vec2(0.0, -0.022 * e);
  vec3 colA = texture(tA, clamp(uvA, 0.001, 0.999)).rgb;
  float aboveDist = max(0.0, -dist);
  float dropSh = 1.0 - 0.80 * exp(-aboveDist * 28.0) * env;
  float warmBounce = exp(-aboveDist * 7.5) * env * 0.08;
  colA = colA * dropSh + vec3(0.95, 0.88, 0.76) * warmBounce;

  // Lifted cotton page eases upward with subtle cylindrical curl shading hugging the advancing top crest
  float sheetDist = max(0.0, dist);
  float curl = exp(-sheetDist * 13.5) * env;
  vec2 uvB = vec2(
    clamp((uv.x - 0.5) * (1.0 - curl * 0.018) + 0.5, 0.001, 0.999),
    clamp(uv.y - (1.0 - e) * 0.045 * (0.4 + 0.6 * curl), 0.001, 0.999)
  );
  vec3 colB = texture(tB, uvB).rgb;
  // Soft grazing skylight gleam cresting the bowed paper lip + thin bright exposed cellulose edge
  float crestLight = 1.0 + curl * 0.13 - exp(-sheetDist * 68.0) * env * 0.07;
  colB *= crestLight;
  float lipRim = smoothstep(0.0068, 0.0005, sheetDist) * env;
  colB = mix(colB, vec3(0.985, 0.965, 0.92), lipRim * 0.78);

  o = vec4(max(mix(colA, colB, isSheet), vec3(0.0)), 1.0);
}
`,
});

export const TRANSITIONS = {
  "crease-tear": creaseTear,
  "dawn-beam": dawnBeam,
  "shutter-blackout": shutterBlackout,
  "sheet-lift": sheetLift,
};
