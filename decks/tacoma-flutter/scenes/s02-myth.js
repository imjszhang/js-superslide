/**
 * Scene 2 — The Famous Textbook Answer
 * Medium: "tactile" (sunlit curved archival open physics textbook spread, Direction A)
 *
 * Verified Layer 1A facts strictly preserved:
 * - Undergraduate physics textbooks blamed elementary linear forced resonance — claiming periodic wind
 *   gusts or Kármán vortex shedding matched the bridge's natural torsional frequency
 * - That explanation stakes everything on one strict test: the wind's external rhythm had to match
 *   the bridge's twist (1:1 synchronized lock)
 * - Zero invented textbook titles, authors, edition counts, quotes, aerodynamic constants, equations,
 *   dimensionless numbers, or angle degrees
 * - Uses 1 high-DPI createSurfaceTexture (2560x1760) for crisp static archival copperplate borders,
 *   hairline grid, and abstract ruled column strokes; all live resonance waves, oscillating H-deck
 *   schematic, helical coil springs, and paper-tooth-modulated vermilion editorial pencil test marks
 *   are rendered at infinite analytical resolution in GLSL ES 3.00.
 * - Clearly labeled Modeled / illustrative
 */

import * as THREE from "three";
import {
  TAU,
  clamp,
  lerp,
  ease,
  smoothRange,
  GLSL_MATH,
  GLSL_MEDIUM,
  GLSL_MATERIALS,
  mergeGeometries,
  createParametricSurface,
  computeCreaseAO,
  extrudeBeveled,
  latheSmooth,
  createSurfaceTexture,
} from "superslide";

const PAGE_W = 3.88;
const PAGE_H = 5.12;
const BOARD_PAD = 0.21;
const BOARD_H = 0.095;
const SPINE_Y = 0.145;
const BOOK_YAW = 0.092;
const BOOK_POS_X = -0.32;
const BOOK_POS_Z = 0.34;

/**
 * Arched Smyth-sewn open cotton-rag leaf profile `u in [0, 1]` from central spine gutter to fore-edge.
 */
function evalBookProfileY(u) {
  const s = smoothRange(0.0, 0.30, u);
  return SPINE_Y + 0.56 * s + 0.165 * Math.sin(u * Math.PI) - 0.19 * u * u;
}

const BOOK_PROFILE_GLSL = `
const float S2_PAGE_W = ${PAGE_W.toFixed(3)};
const float S2_PAGE_H = ${PAGE_H.toFixed(3)};
const float S2_SPINE_Y = ${SPINE_Y.toFixed(3)};

float bookProfileY(float u) {
  float s = smoothstep(0.0, 0.30, u);
  return S2_SPINE_Y + 0.56 * s + 0.165 * sin(u * 3.14159265) - 0.19 * u * u;
}

vec3 evalTurningLeafPos(float u, float v, float turnProg) {
  float env = sin(turnProg * 3.14159265);
  // Natural heavy cotton-rag flexible lower-fore-edge corner peel ahead of the upper spine edge
  float theta = clamp(turnProg * 3.14159265 + (v - 0.48) * 0.42 * env - u * 0.34 * env, 0.0, 3.14159265);
  float r = u * S2_PAGE_W;
  float seatLift = bookProfileY(u) - S2_SPINE_Y;
  float cs = cos(theta);
  float sn = sin(theta);
  float arch = sin(u * 3.14159265);
  float liftY = seatLift * (cs * cs) + arch * 0.46 * sn * (0.68 + 0.32 * (1.0 - v));
  float curlX = -arch * 0.52 * sn * (0.58 + 0.42 * (1.0 - v));
  return vec3(r * cs + curlX, S2_SPINE_Y + r * sn + liftY + 0.016, (v - 0.5) * S2_PAGE_H);
}
`;

/**
 * Shared GLSL analytical copperplate micro-ink & cotton-rag-tooth vermilion drafting pencil layer.
 * Left page UV `lp in [0,1]^2` (x=0 outer left edge, x=1 inner spine, y=0 top head, y=1 bottom foot).
 * Right page UV `rp in [0,1]^2` (x=0 inner spine, x=1 outer right edge, y=0 top head, y=1 bottom foot).
 */
const INK_OVERLAY_GLSL = `
float sdSeg2(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

float sdBox2(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0);
}

// Crisp animated Fig. 1 schematic on left page: marching periodic wavefront + spring-mounted H-section rocker
void evalLeftLiveInk(vec2 lp, float phase, float markAmt, out float blackInk, out float vermInk) {
  blackInk = 0.0;
  vermInk = 0.0;
  vec2 fMin = vec2(0.145, 0.335);
  vec2 fMax = vec2(0.865, 0.705);
  vec2 q = (lp - fMin) / (fMax - fMin); // [0, 1]^2 inside Fig. 1 frame
  float asp = (0.72 * S2_PAGE_W) / (0.37 * S2_PAGE_H); // ~1.475
  vec2 c = vec2((q.x - 0.56) * asp, 0.5 - q.y);
  // Compute screen-space derivatives in uniform control flow BEFORE early return to prevent quad-edge halo lines
  float px = clamp(max(fwidth(c.x), fwidth(c.y)) * 1.15, 0.0014, 0.012);
  if (lp.x < fMin.x || lp.x > fMax.x || lp.y < fMin.y || lp.y > fMax.y) return;

  // Miniature 8:39 solid H-section cross-section tilting in exact synchronized phase with the incoming periodic wave
  float theta = 0.25 * sin(phase);
  float cs = cos(-theta), sn = sin(-theta);
  vec2 hq = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  float hw = 0.33;
  float hh = hw * (8.0 / 39.0);
  float dGirder = sdBox2(vec2(abs(hq.x) - hw, hq.y), vec2(0.019, hh));
  float dFlange = sdBox2(vec2(abs(hq.x) - hw, abs(hq.y) - hh), vec2(0.036, 0.011));
  float dDeck = sdBox2(hq, vec2(hw, 0.017));
  float dH = min(dDeck, min(dGirder, dFlange));
  float hFill = 1.0 - smoothstep(-px * 0.4, px * 0.7, dH);
  float pivotRing = 1.0 - smoothstep(0.004, 0.004 + px, abs(length(c) - 0.030));
  float pivotDot = 1.0 - smoothstep(0.011, 0.011 + px, length(c));
  blackInk = max(blackInk, max(hFill * 0.94, max(pivotRing, pivotDot)));

  // Twin copperplate zig-zag helical support springs anchoring the H-section tips to lower ground datum (y = -0.34)
  float fcs = cos(theta), fsn = sin(theta);
  for (int sIdx = 0; sIdx < 2; sIdx++) {
    float sgn = sIdx == 0 ? -1.0 : 1.0;
    vec2 topPt = vec2(sgn * hw * fcs, sgn * hw * fsn - hh * 0.65);
    vec2 botPt = vec2(sgn * hw, -0.355);
    vec2 span = topPt - botPt;
    float sLen = length(span);
    vec2 dir = span / max(sLen, 1e-4);
    vec2 perp = vec2(-dir.y, dir.x);
    vec2 rel = c - botPt;
    float uS = dot(rel, dir) / max(sLen, 1e-4);
    float vS = dot(rel, perp);
    if (uS >= -0.02 && uS <= 1.02 && abs(vS) < 0.068) {
      float lead = smoothstep(0.09, 0.17, uS) * (1.0 - smoothstep(0.83, 0.91, uS));
      float tri = (abs(fract((uS - 0.12) * 7.8) * 2.0 - 1.0) * 2.0 - 1.0) * 0.038 * lead;
      float dSp = abs(vS - tri) * 0.56;
      blackInk = max(blackInk, (1.0 - smoothstep(0.0028, 0.0028 + px * 0.9, dSp)) * 0.86);
    }
    // Pin seat bead connecting spring cleanly into lower girder flange
    blackInk = max(blackInk, (1.0 - smoothstep(0.012, 0.012 + px, length(c - topPt))) * 0.92);
  }

  // Stylized idealized periodic external wind wavefront vertical pulses marching steadily left -> right
  if (q.x > 0.05 && q.x < 0.305) {
    float wx = q.x * 16.5 - phase * 0.52;
    float f = abs(fract(wx) - 0.5) * 2.0;
    float envY = smoothstep(0.16, 0.34, q.y) * smoothstep(0.84, 0.66, q.y);
    float envX = smoothstep(0.05, 0.11, q.x) * smoothstep(0.305, 0.255, q.x);
    float ripple = sin((q.y - 0.5) * 14.0) * 0.035;
    float dWave = abs(fract(wx + ripple) - 0.5) / 16.5 * asp;
    float stroke = (1.0 - smoothstep(0.0034, 0.0034 + px, dWave)) * envY * envX;
    blackInk = max(blackInk, stroke * 0.72);
    // Tiny horizontal forcing arrow shaft + triangular chevron pointing at the windward girder edge
    float aY = 0.08 * sin(phase);
    float dShaft = sdSeg2(c, vec2(-0.68, aY), vec2(-0.46, aY));
    float dHeadA = sdSeg2(c, vec2(-0.46, aY), vec2(-0.505, aY + 0.026));
    float dHeadB = sdSeg2(c, vec2(-0.46, aY), vec2(-0.505, aY - 0.026));
    float arrow = 1.0 - smoothstep(0.0042, 0.0042 + px, min(dShaft, min(dHeadA, dHeadB)));
    blackInk = max(blackInk, arrow * 0.90);
  }

  // Subtle vermilion editorial match-arc accent appearing around the oscillating rocker tips in Beat 1
  if (markAmt > 0.01) {
    float rC = length(c);
    float ang = atan(c.y, abs(c.x));
    float arcReveal = smoothstep(0.18, 0.72, markAmt);
    float dArc = abs(rC - (hw + 0.085));
    float inSpan = smoothstep(0.42 * arcReveal + 0.02, 0.38 * arcReveal, abs(ang));
    float arcInk = (1.0 - smoothstep(0.0048, 0.0048 + px * 1.1, dArc)) * inSpan * smoothstep(0.18, 0.38, markAmt);
    vermInk = max(vermInk, arcInk * 0.88);
  }
}

float s2RespEnv(float x, float asp) {
  return mix(0.085, 0.405, pow(max(clamp(x / asp, 0.0, 1.0), 1e-4), 0.76));
}

float s2DriverY(float x, float kFreq, float phase) {
  return 0.155 * sin(x * kFreq - phase);
}

float s2RespY(float x, float asp, float kFreq, float phase) {
  return s2RespEnv(x, asp) * sin(x * kFreq - phase);
}

// Distance & closest segment parameter t in [0, 1]
vec2 sdSegParam(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-7), 0.0, 1.0);
  return vec2(length(pa - ba * h), h);
}

// Analytical synchronized 1:1 linear forced resonance waves in true isotropic page-aspect space
// (multi-segment Euclidean SDF + arc-length dashing eliminates steep-slope pinching & crest chevron bloating)
void evalRightLiveInk(vec2 rp, float drawProg, float phase, float markAmt, out float blackInk, out float slateInk, out float vermInk) {
  blackInk = 0.0;
  slateInk = 0.0;
  vermInk = 0.0;
  vec2 fMin = vec2(0.115, 0.255);
  vec2 fMax = vec2(0.895, 0.725);
  vec2 q = (rp - fMin) / (fMax - fMin);
  float asp = (0.78 * S2_PAGE_W) / (0.47 * S2_PAGE_H); // ~1.258
  // True isotropic physical coordinates: x in [0, asp], y in [-0.5, 0.5]
  vec2 p = vec2(q.x * asp, 0.5 - q.y);
  // Uniform control-flow fwidth avoids boundary-quad derivative spike artifacts
  float px = clamp(max(fwidth(p.x), fwidth(p.y)) * 0.95, 0.0008, 0.0085);
  if (rp.x < fMin.x - 0.04 || rp.x > fMax.x + 0.04 || rp.y < fMin.y - 0.06 || rp.y > fMax.y + 0.11) return;

  float cycles = 3.5;
  float kFreq = (cycles * 6.2831853) / asp;
  float xMax = clamp(drawProg, 0.0, 1.0) * asp;
  float inBox = step(0.0, q.x) * step(q.x, 1.0) * step(-0.51, p.y) * step(p.y, 0.51);
  float drawn = smoothstep(drawProg + 0.012, drawProg - 0.006, q.x) * inBox;

  if (drawn > 0.001 && xMax > 0.002) {
    // Exact local multi-segment Euclidean distance bracketing p.x across +-0.042 isotropic units
    float h = 0.0084;
    float distD = 1e4;
    float distR = 1e4;
    float bestXR = clamp(p.x, 0.0, xMax);
    float xPrev = clamp(p.x - 5.0 * h, 0.0, xMax);
    vec2 prevD = vec2(xPrev, s2DriverY(xPrev, kFreq, phase));
    vec2 prevR = vec2(xPrev, s2RespY(xPrev, asp, kFreq, phase));
    for (int i = -4; i <= 5; i++) {
      float xCur = clamp(p.x + float(i) * h, 0.0, xMax);
      vec2 curD = vec2(xCur, s2DriverY(xCur, kFreq, phase));
      vec2 curR = vec2(xCur, s2RespY(xCur, asp, kFreq, phase));
      if (xCur > xPrev + 1e-6) {
        distD = min(distD, sdSeg2(p, prevD, curD));
        vec2 sr = sdSegParam(p, prevR, curR);
        if (sr.x < distR) {
          distR = sr.x;
          bestXR = mix(xPrev, xCur, sr.y);
        }
      }
      xPrev = xCur;
      prevD = curD;
      prevR = curR;
    }

    // 1. Idealized steady-amplitude external periodic forcing driver (crisp deep iron-gall black ink)
    blackInk = max(blackInk, (1.0 - smoothstep(0.0040, 0.0040 + px * 0.95, distD)) * drawn * 0.96);

    // 2. Growing 1:1 bridge twist response curve with true uniform arc-length engraved dashing
    if (distR < 0.018) {
      float sArc = 0.0;
      const int ARC_STEPS = 56;
      float dsX = bestXR / float(ARC_STEPS);
      float ya = s2RespY(0.0, asp, kFreq, phase);
      for (int j = 1; j <= ARC_STEPS; j++) {
        float xb = dsX * float(j);
        float yb = s2RespY(xb, asp, kFreq, phase);
        sArc += length(vec2(dsX, yb - ya));
        ya = yb;
      }
      float dashPer = 0.044;
      float dashDuty = 0.58;
      float uDash = fract(sArc / dashPer) * dashPer;
      float dGap = max(uDash - dashPer * dashDuty, 0.0);
      float dLead = max(dashPer * 0.02 - uDash, 0.0);
      float dashMask = (1.0 - smoothstep(0.0, px * 1.15, dGap)) * (1.0 - smoothstep(0.0, px * 1.15, dLead));
      // Smoothly taper tail join at period wrap
      dashMask = max(dashMask, smoothstep(dashPer - px * 1.15, dashPer, uDash));
      float curveMask = 1.0 - smoothstep(0.0042, 0.0042 + px * 0.95, distR);
      slateInk = max(slateInk, curveMask * dashMask * drawn * 0.94);
    }

    // Subtle translucent slate wash tinting the swelling in-phase amplitude envelope gap
    float yD0 = s2DriverY(p.x, kFreq, phase);
    float yR0 = s2RespY(p.x, asp, kFreq, phase);
    float lo = min(yD0, yR0);
    float hi = max(yD0, yR0);
    slateInk = max(slateInk, step(lo, p.y) * step(p.y, hi) * drawn * 0.085);

    // 3. Delicate hairline dotted vertical phase-lock guides at each aligned positive crest
    for (int k = 0; k < 4; k++) {
      float peakX = ((float(k) + 0.25) * 6.2831853 + phase) / kFreq;
      if (peakX > 0.03 && peakX < xMax - 0.01) {
        float envK = s2RespEnv(peakX, asp);
        float dotPat = step(0.46, fract(p.y * 32.0));
        float guide = (1.0 - smoothstep(0.0018, 0.0018 + px * 0.85, abs(p.x - peakX)))
                    * step(0.0, p.y) * step(p.y, envK) * dotPat;
        blackInk = max(blackInk, guide * 0.38);
      }
    }

    // Crisp solid pen beads capping the live tracing tips of both waves during Beat 0 draw-in
    float tipX = clamp(drawProg, 0.01, 0.995) * asp;
    float tipFade = smoothstep(0.0, 0.08, drawProg);
    float tipD = length(p - vec2(tipX, s2DriverY(tipX, kFreq, phase)));
    float tipR = length(p - vec2(tipX, s2RespY(tipX, asp, kFreq, phase)));
    blackInk = max(blackInk, (1.0 - smoothstep(0.012, 0.012 + px, tipD)) * tipFade);
    slateInk = max(slateInk, (1.0 - smoothstep(0.013, 0.013 + px, tipR)) * tipFade);
  }

  // 4. Beat 1: Refined isotropic vermilion red-pencil drafting calipers, crest loop & double wavelength bar
  if (markAmt > 0.005) {
    float period = 6.2831853 / kFreq;
    float pLock = phase;

    // Sequential crisp fine vertical phase-lock drafting ticks linking aligned driver & response crests
    for (int k = 0; k < 4; k++) {
      float peakX = ((float(k) + 0.25) * 6.2831853 + pLock) / kFreq;
      if (peakX < 0.04 || peakX > asp - 0.03) continue;
      float segReveal = smoothstep(float(k) * 0.11, float(k) * 0.11 + 0.14, markAmt);
      if (segReveal <= 0.001) continue;
      float envK = s2RespEnv(peakX, asp);
      float yTop = max(envK, 0.155) + 0.028;
      float yCur = mix(yTop, -0.008, segReveal);
      float wobble = sin(p.y * 34.0 + float(k) * 2.7) * 0.0009;
      float dV = sdSeg2(p + vec2(wobble, 0.0), vec2(peakX, yTop), vec2(peakX, yCur));
      float bar = 1.0 - smoothstep(0.0024, 0.0024 + px * 0.9, dV);
      // True circular precision pencil registration pins & slim serif ticks sitting on both crests
      float capD = 1.0 - smoothstep(0.0024, 0.0024 + px * 0.9, sdSeg2(p, vec2(peakX - 0.024, 0.155), vec2(peakX + 0.024, 0.155)));
      float capR = 1.0 - smoothstep(0.0024, 0.0024 + px * 0.9, sdSeg2(p, vec2(peakX - 0.024, envK), vec2(peakX + 0.024, envK)));
      float ringD = 1.0 - smoothstep(0.0026, 0.0026 + px * 0.85, abs(length(p - vec2(peakX, 0.155)) - 0.0155));
      float ringR = 1.0 - smoothstep(0.0026, 0.0026 + px * 0.85, abs(length(p - vec2(peakX, envK)) - 0.0155));
      float caps = max(max(capD * smoothstep(0.45, 0.75, segReveal), capR), max(ringD * smoothstep(0.45, 0.78, segReveal), ringR));
      vermInk = max(vermInk, max(bar * 0.88, caps * 0.96));
    }

    // Refined gradient-normalized double-pass elliptical drafting loop ringing the 3rd aligned crest pair
    float loopProg = smoothstep(0.36, 0.74, markAmt);
    if (loopProg > 0.001) {
      float peakFocusX = (2.25 * 6.2831853 + pLock) / kFreq;
      float envFocus = s2RespEnv(peakFocusX, asp);
      vec2 lc = vec2(peakFocusX, (0.155 + envFocus) * 0.5);
      vec2 lRad = vec2(0.118, (envFocus - 0.155) * 0.5 + 0.072);
      vec2 rel = (p - lc) / lRad;
      float ang = atan(rel.y, rel.x);
      float uAng = fract((ang - 1.15) / -6.2831853);
      float handR = 1.0 + 0.022 * sin(ang * 3.0 + 0.6) + 0.012 * cos(ang * 2.0 - 0.9);
      float invGrad = 1.0 / max(length(rel / max(lRad, vec2(1e-4))), 1e-3);
      float dEll = abs(length(rel) - handR) * invGrad;
      float drawnL = smoothstep(loopProg + 0.025, loopProg - 0.012, uAng);
      vec2 rel2 = rel - vec2(0.020, -0.018);
      float invGrad2 = 1.0 / max(length(rel2 / max(lRad, vec2(1e-4))), 1e-3);
      float dEll2 = abs(length(rel2) - handR * 1.045) * invGrad2;
      float drawnL2 = smoothstep(loopProg, loopProg - 0.035, uAng + 0.72) * smoothstep(0.66, 0.96, loopProg);
      float strokeL = max((1.0 - smoothstep(0.0038, 0.0038 + px * 0.95, dEll)) * drawnL,
                          (1.0 - smoothstep(0.0027, 0.0027 + px * 0.9, dEll2)) * drawnL2 * 0.68);
      vermInk = max(vermInk, strokeL * 0.96);
    }

    // Crisp double vermilion editorial wavelength span brace beneath Fig. 2 [xPeak1 .. xPeak2]
    float lineProg = smoothstep(0.60, 0.98, markAmt);
    if (lineProg > 0.001) {
      float xA = (1.25 * 6.2831853 + pLock) / kFreq;
      float xB = xA + period;
      float xEnd = mix(xA, xB, lineProg);
      float yU1 = -0.556;
      float yU2 = -0.580;
      float w1 = sin(p.x * 18.0) * 0.0010;
      float w2 = cos(p.x * 16.0 + 1.1) * 0.0009;
      float s1 = 1.0 - smoothstep(0.0036, 0.0036 + px * 0.95, sdSeg2(p + vec2(0.0, w1), vec2(xA, yU1), vec2(xEnd, yU1)));
      float xEnd2 = mix(xA + 0.014, xB - 0.008, smoothstep(0.24, 1.0, lineProg));
      float s2 = (1.0 - smoothstep(0.0026, 0.0026 + px * 0.9, sdSeg2(p + vec2(0.0, w2), vec2(xA + 0.014, yU2), vec2(xEnd2, yU2))))
               * smoothstep(0.22, 0.36, lineProg);
      float tL = 1.0 - smoothstep(0.0028, 0.0028 + px * 0.9, sdSeg2(p, vec2(xA, yU1 + 0.034), vec2(xA, yU2 - 0.014)));
      float tR = (1.0 - smoothstep(0.0028, 0.0028 + px * 0.9, sdSeg2(p, vec2(xB, yU1 + 0.034), vec2(xB, yU2 - 0.014))))
               * smoothstep(0.86, 1.0, lineProg);
      float mx = (xA + xB) * 0.5;
      float eqShow = smoothstep(0.45, 0.72, lineProg);
      float eqA = 1.0 - smoothstep(0.0030, 0.0030 + px * 0.85, sdSeg2(p, vec2(mx - 0.026, yU1 + 0.052), vec2(mx + 0.026, yU1 + 0.052)));
      float eqB = 1.0 - smoothstep(0.0030, 0.0030 + px * 0.85, sdSeg2(p, vec2(mx - 0.026, yU1 + 0.032), vec2(mx + 0.026, yU1 + 0.032)));
      vermInk = max(vermInk, max(max(s1, s2 * 0.84), max(max(tL, tR), max(eqA, eqB) * eqShow)));
    }
  }
}
`;

/**
 * Single high-DPI (2560x1760) copperplate archival textbook spread texture.
 * Left half (0..1280): Plate frame, abstract typeset line blocks & Fig. 1 abutment schematic.
 * Right half (1280..2560): Plate frame, hairline millimetric chart grid & Fig. 2 legend labels.
 * Contains ZERO invented textbook titles, authors, quotes, equations, or numeric constants.
 */
function buildSpreadTexture() {
  return createSurfaceTexture({
    width: 3840,
    height: 2640,
    bg: "#ffffff",
    srgb: true,
    mipmaps: true,
    anisotropy: 16,
    draw(c2d, { fontCss }) {
      const width = 2560;
      const height = 1760;
      c2d.save();
      c2d.scale(1.5, 1.5);
      const pw = width * 0.5; // 1280 per page
      c2d.fillStyle = "#ffffff";
      c2d.fillRect(0, 0, width, height);

      const inkStrong = "rgba(15, 22, 33, 0.96)";
      const inkMid = "rgba(28, 37, 50, 0.78)";
      const inkSoft = "rgba(44, 54, 68, 0.28)";
      const inkGrid = "rgba(56, 68, 84, 0.16)";
      const inkBar = "rgba(28, 35, 46, 0.23)";

      // Helper to paint crisp abstract letterpress horizontal line bars (no fake prose or invented quotes)
      const drawTypesetBlock = (x, y, w, lines, gap, lastFrac = 0.62, indentFirst = true) => {
        c2d.fillStyle = inkBar;
        for (let i = 0; i < lines; i++) {
          const ind = indentFirst && i === 0 ? 34 : 0;
          const jitter = ((i * 37) % 11) * 3.5;
          const lw = i === lines - 1 ? w * lastFrac : w - ind - jitter;
          const ly = y + i * gap;
          c2d.fillRect(x + ind, ly, Math.max(40, lw), 7.5);
        }
      };

      const drawPageFrame = (ox, headerText, pageFolio, isLeft) => {
        const padL = isLeft ? 124 : 96;
        const padR = isLeft ? 96 : 124;
        const padT = 112;
        const padB = 118;
        const fw = pw - padL - padR;
        const fh = height - padT - padB;

        // Delicate classic double-hairline engraved monograph border
        c2d.strokeStyle = "rgba(28, 36, 48, 0.34)";
        c2d.lineWidth = 2.0;
        c2d.strokeRect(ox + padL, padT, fw, fh);
        c2d.strokeStyle = "rgba(28, 36, 48, 0.18)";
        c2d.lineWidth = 1.2;
        c2d.strokeRect(ox + padL + 8, padT + 8, fw - 16, fh - 16);

        // Running monograph plate header + outer page numeral
        c2d.fillStyle = inkMid;
        c2d.font = fontCss("mono", 24);
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        c2d.fillText(headerText, ox + padL + fw * 0.5, padT + 46);

        c2d.fillStyle = inkSoft;
        c2d.font = fontCss("serif", 22);
        c2d.textAlign = isLeft ? "left" : "right";
        c2d.fillText(pageFolio, isLeft ? ox + padL + 28 : ox + padL + fw - 28, padT + 46);

        c2d.strokeStyle = "rgba(28, 36, 48, 0.42)";
        c2d.lineWidth = 1.6;
        c2d.beginPath();
        c2d.moveTo(ox + padL + 28, padT + 74);
        c2d.lineTo(ox + padL + fw - 28, padT + 74);
        c2d.stroke();
      };

      // ── LEFT PAGE: Plate I · Idealized Spring-H-Section Driven Schematic ───────────────
      drawPageFrame(0, "PLATE I  ·  PERIODIC FORCING", "ii", true);

      // Clean decorative chapter heading hairline band & abstract monograph typesetting columns
      c2d.fillStyle = inkStrong;
      c2d.fillRect(186, 260, 420, 16);
      c2d.fillStyle = "rgba(28, 36, 48, 0.34)";
      c2d.fillRect(186, 294, 240, 8);
      drawTypesetBlock(186, 358, 920, 6, 30, 0.74, true);

      // Fig. 1 aperture box matching GLSL fMin=(0.145, 0.335), fMax=(0.865, 0.705)
      const lfx = Math.round(pw * 0.145);
      const lfy = Math.round(height * 0.335);
      const lfw = Math.round(pw * 0.72);
      const lfh = Math.round(height * 0.37);
      c2d.fillStyle = "rgba(182, 168, 144, 0.08)";
      c2d.fillRect(lfx, lfy, lfw, lfh);
      c2d.strokeStyle = inkMid;
      c2d.lineWidth = 2.2;
      c2d.strokeRect(lfx, lfy, lfw, lfh);

      // Faint subtle hairline drafting datum lines inside Fig. 1
      const lMidY = lfy + lfh * 0.5;
      const lBaseY = lfy + lfh * 0.855;
      c2d.save();
      c2d.setLineDash([7, 7]);
      c2d.strokeStyle = inkSoft;
      c2d.lineWidth = 1.6;
      c2d.beginPath();
      c2d.moveTo(lfx + 32, lMidY);
      c2d.lineTo(lfx + lfw - 32, lMidY);
      c2d.stroke();
      c2d.restore();

      // Engraved rigid abutment baseline + crisp 45-degree copperplate ground hatching beneath twin helical springs
      const gX0 = lfx + lfw * 0.29;
      const gX1 = lfx + lfw * 0.83;
      c2d.strokeStyle = inkStrong;
      c2d.lineWidth = 3.0;
      c2d.beginPath();
      c2d.moveTo(gX0, lBaseY);
      c2d.lineTo(gX1, lBaseY);
      c2d.stroke();
      c2d.strokeStyle = inkMid;
      c2d.lineWidth = 1.6;
      for (let hx = gX0 + 8; hx <= gX1 - 6; hx += 18) {
        c2d.beginPath();
        c2d.moveTo(hx, lBaseY);
        c2d.lineTo(hx - 16, lBaseY + 22);
        c2d.stroke();
      }

      // Micro engraving tags inside Fig. 1 (plain grounded English labels only)
      c2d.fillStyle = inkMid;
      c2d.font = fontCss("mono", 19);
      c2d.textAlign = "left";
      c2d.fillText("PERIODIC INPUT", lfx + 32, lfy + 42);
      c2d.textAlign = "center";
      c2d.fillText("RIGID SUPPORT MODEL", (gX0 + gX1) * 0.5, lBaseY + 48);
      c2d.fillStyle = inkStrong;
      c2d.font = fontCss("serifIt", 24);
      c2d.fillText("Fig. 1 — Idealized driven torsional section", lfx + lfw * 0.5, lfy + lfh + 44);

      drawTypesetBlock(186, 1344, 434, 6, 30, 0.80, false);
      drawTypesetBlock(672, 1344, 434, 6, 30, 0.52, true);

      // ── RIGHT PAGE: Plate II · Synchronized 1:1 Forced Resonance Graph Aperture ────────
      const rox = pw;
      drawPageFrame(rox, "PLATE II  ·  FORCED RESONANCE", "iii", false);

      c2d.fillStyle = inkStrong;
      c2d.font = fontCss("serif", 36);
      c2d.textAlign = "left";
      c2d.fillText("Elementary linear resonance", rox + 148, 294);
      c2d.fillStyle = inkMid;
      c2d.font = fontCss("serifIt", 25);
      c2d.fillText("Assumed 1:1 match between external driver and deck twist", rox + 148, 338);

      // Abstract tight lead lines above Fig. 2
      drawTypesetBlock(rox + 148, 376, 992, 2, 26, 0.72, false);

      // Fig. 2 chart aperture matching GLSL fMin=(0.115, 0.255), fMax=(0.895, 0.725)
      const rfx = rox + Math.round(pw * 0.115);
      const rfy = Math.round(height * 0.255);
      const rfw = Math.round(pw * 0.78);
      const rfh = Math.round(height * 0.47);
      c2d.fillStyle = "rgba(182, 168, 144, 0.065)";
      c2d.fillRect(rfx, rfy, rfw, rfh);

      // Precision fine engraved graph ruling (28 horizontal sub-divisions = 8 per cycle, 12 vertical)
      c2d.strokeStyle = inkGrid;
      c2d.lineWidth = 1.25;
      for (let i = 1; i < 28; i++) {
        const gx = rfx + (rfw * i) / 28;
        c2d.beginPath();
        c2d.moveTo(gx, rfy);
        c2d.lineTo(gx, rfy + rfh);
        c2d.stroke();
      }
      for (let j = 1; j < 10; j++) {
        const gy = rfy + (rfh * j) / 10;
        c2d.beginPath();
        c2d.moveTo(rfx, gy);
        c2d.lineTo(rfx + rfw, gy);
        c2d.stroke();
      }

      // Outer engraved frame + central horizontal elapsed-time equilibrium axis + subtle arrowhead
      c2d.strokeStyle = inkMid;
      c2d.lineWidth = 2.4;
      c2d.strokeRect(rfx, rfy, rfw, rfh);

      const rMidY = rfy + rfh * 0.5;
      c2d.strokeStyle = inkStrong;
      c2d.lineWidth = 2.4;
      c2d.beginPath();
      c2d.moveTo(rfx, rMidY);
      c2d.lineTo(rfx + rfw + 16, rMidY);
      c2d.stroke();
      c2d.beginPath();
      c2d.moveTo(rfx + rfw + 18, rMidY);
      c2d.lineTo(rfx + rfw + 4, rMidY - 7);
      c2d.lineTo(rfx + rfw + 4, rMidY + 7);
      c2d.closePath();
      c2d.fillStyle = inkStrong;
      c2d.fill();

      // Axis hairline witness tick pips along lower edge
      for (let k = 0; k <= 14; k++) {
        const tx = rfx + (rfw * k) / 14;
        const tall = k % 2 === 0 ? 12 : 6;
        c2d.beginPath();
        c2d.moveTo(tx, rfy + rfh);
        c2d.lineTo(tx, rfy + rfh + tall);
        c2d.stroke();
      }

      // Clean minimal engraved line legend inside upper-left aperture margin
      c2d.strokeStyle = inkStrong;
      c2d.lineWidth = 3.6;
      c2d.beginPath();
      c2d.moveTo(rfx + 28, rfy + 42);
      c2d.lineTo(rfx + 76, rfy + 42);
      c2d.stroke();
      c2d.fillStyle = inkStrong;
      c2d.font = fontCss("mono", 21);
      c2d.textAlign = "left";
      c2d.textBaseline = "middle";
      c2d.fillText("WIND / VORTEX DRIVER", rfx + 90, rfy + 42);

      c2d.save();
      c2d.setLineDash([8, 6]);
      c2d.strokeStyle = "rgba(52, 68, 90, 0.90)";
      c2d.lineWidth = 3.6;
      c2d.beginPath();
      c2d.moveTo(rfx + 28, rfy + 78);
      c2d.lineTo(rfx + 76, rfy + 78);
      c2d.stroke();
      c2d.restore();
      c2d.fillStyle = "rgba(42, 56, 76, 0.88)";
      c2d.fillText("BRIDGE TWIST (1:1)", rfx + 90, rfy + 78);

      // Subtle axis caption positioned comfortably below the Beat 1 vermilion double wavelength underline
      c2d.fillStyle = inkMid;
      c2d.font = fontCss("serifIt", 24);
      c2d.textAlign = "right";
      c2d.fillText("time", rfx + rfw + 14, rMidY + 32);

      c2d.fillStyle = inkStrong;
      c2d.textAlign = "center";
      c2d.font = fontCss("serifIt", 26);
      c2d.fillText("Fig. 2 — Synchronized external forcing vs. twist amplitude (illustrative)", rfx + rfw * 0.5, rfy + rfh + 108);

      drawTypesetBlock(rox + 148, 1442, 470, 4, 29, 0.78, false);
      drawTypesetBlock(rox + 670, 1442, 470, 4, 29, 0.58, true);

      // Fine soft vertical warm-grey engraving gutter vignette close to book crease (x = 1280)
      const gut = c2d.createLinearGradient(pw - 76, 0, pw + 76, 0);
      gut.addColorStop(0, "rgba(38, 32, 24, 0.0)");
      gut.addColorStop(0.5, "rgba(28, 22, 16, 0.24)");
      gut.addColorStop(1, "rgba(38, 32, 24, 0.0)");
      c2d.fillStyle = gut;
      c2d.fillRect(pw - 76, 0, 152, height);
      c2d.restore();
    },
  });
}

/**
 * Build curved stacked multi-leaf side-wall block geometry (top head edge, bottom foot edge,
 * and outer concave fore-edge skirt) supporting either side (`side = -1` left, `+1` right).
 */
function buildPageBlockSidesGeo(side) {
  const parts = [];
  const halfH = PAGE_H * 0.5;
  const segU = 42;
  const baseY = BOARD_H - 0.005;

  // Front foot edge (z = +halfH) & back head edge (z = -halfH)
  for (const zSign of [-1, 1]) {
    const z = zSign * halfH;
    const strip = createParametricSurface(
      segU,
      4,
      (u, v) => {
        const x = side * u * PAGE_W;
        const topY = evalBookProfileY(u);
        const y = lerp(baseY, topY, v);
        // Subtle authentic parabolic hollow pullback along fore-edge stack depth
        const recess = (1 - Math.sin(v * Math.PI)) * 0.018 * u;
        return [x - side * recess, y, z];
      },
      { flipWinding: side * zSign > 0 }
    );
    parts.push(strip);
  }

  // Outer vertical deckled fore-edge wall (x = side * PAGE_W)
  const topForeY = evalBookProfileY(1.0);
  const fore = createParametricSurface(
    8,
    12,
    (u, v) => {
      const z = lerp(-halfH, halfH, v);
      const y = lerp(baseY, topForeY, u);
      const scoop = Math.sin(u * Math.PI) * -0.055;
      return [side * (PAGE_W + scoop), y, z];
    },
    { flipWinding: side > 0 }
  );
  parts.push(fore);

  return mergeGeometries(parts, { disposeInputs: true });
}

/**
 * Build hardcover buckram binder boards (left board, right board, and rounded ribbed cloth spine bridge).
 */
function buildHardcoverBoardsGeo() {
  const parts = [];
  const bw = PAGE_W + BOARD_PAD;
  const bh = PAGE_H + BOARD_PAD * 2;
  const r = 0.08;

  const makeBoardShape = (x0, x1, z0, z1) => {
    const s = new THREE.Shape();
    s.moveTo(x0 + r, z0);
    s.lineTo(x1 - r, z0);
    s.quadraticCurveTo(x1, z0, x1, z0 + r);
    s.lineTo(x1, z1 - r);
    s.quadraticCurveTo(x1, z1, x1 - r, z1);
    s.lineTo(x0 + r, z1);
    s.quadraticCurveTo(x0, z1, x0, z1 - r);
    s.lineTo(x0, z0 + r);
    s.quadraticCurveTo(x0, z0, x0 + r, z0);
    return s;
  };

  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -bw : 0.09;
    const x1 = side < 0 ? -0.09 : bw;
    const bGeo = extrudeBeveled(makeBoardShape(x0, x1, -bh * 0.5, bh * 0.5), {
      depth: BOARD_H - 0.02,
      bevel: 0.012,
      bevelSegments: 2,
      curveSegments: 8,
      rotateX: -Math.PI * 0.5,
      center: false,
      groundY: true,
      creaseAO: false,
    });
    parts.push(bGeo);
  }

  // Flexible rounded cloth spine backing strip joining left & right boards tightly under the gutter
  const spineGeo = createParametricSurface(16, 4, (u, v) => {
    const x = lerp(-0.18, 0.18, u);
    const z = lerp(-bh * 0.5, bh * 0.5, v);
    const y = 0.055 + Math.cos((u * 2 - 1) * Math.PI * 0.5) * 0.055;
    return [x, y, z];
  });
  parts.push(spineGeo);

  const merged = mergeGeometries(parts, { disposeInputs: true });
  computeCreaseAO(merged, { minAngle: 0.16, maxAngle: 2.04, strength: 0.88 });
  return merged;
}

/**
 * Build gracefully draped crimson silk ribbon bookmark trailing out of the foot spine hollow onto the desk.
 */
function buildBookmarkRibbonGeo() {
  const halfH = PAGE_H * 0.5;
  const segU = 56;
  const segV = 4;
  return createParametricSurface(segU, segV, (u, v) => {
    const width = lerp(0.115, 0.145, u);
    // Inverted-V woven fishtail notch cut cleanly into the ribbon tail tip (u -> 1)
    const across = v * 2 - 1;
    const notch = smoothRange(0.88, 1.0, u) * (1 - Math.abs(across)) * 0.19;
    const ut = Math.max(0, u - notch * 0.09);

    let cx, cy, cz;
    if (ut < 0.24) {
      const f = ut / 0.24;
      cx = Math.sin(f * Math.PI) * 0.04;
      cz = lerp(halfH - 0.35, halfH + 0.08, f);
      cy = lerp(SPINE_Y + 0.024, 0.068, Math.pow(f, 1.8));
    } else {
      const f = (ut - 0.24) / 0.76;
      cx = -Math.pow(f, 1.15) * 1.18 - Math.sin(f * Math.PI * 1.65) * 0.24;
      cz = halfH + 0.08 + f * 1.62;
      cy = 0.011 + Math.sin(f * Math.PI * 2.2) * 0.008 * (1 - f);
    }
    const tx = ut < 0.24 ? 0.08 : -0.68 - Math.cos(((ut - 0.24) / 0.76) * Math.PI * 1.65) * 0.35;
    const tz = 1.0;
    const len = Math.hypot(tx, tz) || 1;
    const px = tz / len;
    const pz = -tx / len;
    return [cx + px * across * width * 0.5, cy, cz + pz * across * width * 0.5];
  });
}

/**
 * Build a beveled brushed-brass drafting straightedge scale seated flush at y = 0.
 */
function buildBrassRulerGeo(length = 5.55, width = 0.44, height = 0.058) {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(width * 0.46, height * 0.28);
  shape.lineTo(width * 0.14, height);
  shape.lineTo(-width * 0.44, height);
  shape.lineTo(-width * 0.5, height * 0.78);
  shape.closePath();
  const geo = extrudeBeveled(shape, {
    depth: length,
    bevel: 0.004,
    bevelSegments: 2,
    rotateX: 0,
    center: true,
    groundY: true,
    creaseAO: true,
  });
  return geo;
}

/**
 * Build a precision hexagonal vermilion-lacquered editorial drafting pencil whose sharpened tip
 * sits cleanly at local origin `(0, 0, 0)` pointing along `-X` (barrel extending along `+X`).
 */
function buildEditorialPencilGroup(stage, trackGeo) {
  const group = new THREE.Group();
  const radius = 0.058;
  const coneLen = 0.44;
  const leadLen = 0.12;
  const woodLen = coneLen - leadLen;
  const barrelLen = 2.68;
  const ferruleLen = 0.26;
  const eraserLen = 0.18;

  // Vermilion wax-pigment tip cone
  const leadGeo = trackGeo(new THREE.ConeGeometry(radius * (leadLen / coneLen), leadLen, 16));
  leadGeo.rotateZ(Math.PI * 0.5);
  leadGeo.translate(leadLen * 0.5, 0, 0);
  const leadMat = stage.material({
    surface: `
      s.albedo = vec3(0.64, 0.062, 0.024);
      s.roughness = 0.62;
    `,
  });

  // Turned natural shaved basswood cedar collar cone
  const woodGeo = trackGeo(new THREE.CylinderGeometry(radius, radius * (leadLen / coneLen), woodLen, 20));
  woodGeo.rotateZ(-Math.PI * 0.5);
  woodGeo.translate(leadLen + woodLen * 0.5, 0, 0);
  const woodMat = stage.material({
    extraFrag: GLSL_MATH,
    surface: `
      float g = mAnisoGrain(vLocal.xy * 18.0, vec2(12.0, 1.0), 0.22);
      s.albedo = mix(vec3(0.66, 0.49, 0.32), vec3(0.79, 0.63, 0.44), g);
      s.roughness = 0.74;
    `,
  });

  // Sleek 6-faceted hexagonal lacquered editorial vermilion cedar shaft
  const barrelGeo = trackGeo(new THREE.CylinderGeometry(radius, radius, barrelLen, 6));
  barrelGeo.rotateZ(-Math.PI * 0.5);
  barrelGeo.computeVertexNormals();
  const nonIdxBarrel = trackGeo(barrelGeo.toNonIndexed());
  nonIdxBarrel.computeVertexNormals();
  nonIdxBarrel.translate(coneLen + barrelLen * 0.5, 0, 0);
  const barrelMat = stage.material({
    extraFrag: GLSL_MATH,
    surface: `
      float fine = mNoise3(vLocal * 28.0) - 0.5;
      s.albedo = vec3(0.66, 0.068, 0.025) * (0.94 + fine * 0.08);
      s.roughness = 0.26;
      s.metallic = 0.04;
    `,
  });

  // Machined fluted brushed-brass ferrule sleeve
  const ferruleGeo = trackGeo(
    latheSmooth(
      [
        [radius * 0.98, 0],
        [radius * 1.04, 0.02],
        [radius * 1.04, 0.07],
        [radius * 0.99, 0.09],
        [radius * 1.04, 0.11],
        [radius * 1.04, 0.16],
        [radius * 0.99, 0.18],
        [radius * 1.04, 0.20],
        [radius * 1.04, ferruleLen],
        [radius * 0.96, ferruleLen],
      ],
      { segments: 24, groundY: true, creaseAO: false }
    )
  );
  ferruleGeo.rotateZ(-Math.PI * 0.5);
  ferruleGeo.translate(coneLen + barrelLen, 0, 0);
  const ferruleMat = stage.material({
    extraFrag: GLSL_MATERIALS,
    surface: `
      surfBrushedMetal(vLocal.xy * 8.0, vec3(0.76, 0.60, 0.34), vec2(2.0, 18.0), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
    `,
  });

  // Soft muted warm-stone matte archival eraser cap
  const eraserGeo = trackGeo(new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, eraserLen, 20));
  eraserGeo.rotateZ(-Math.PI * 0.5);
  eraserGeo.translate(coneLen + barrelLen + ferruleLen + eraserLen * 0.5, 0, 0);
  const eraserMat = stage.material({
    surface: `
      s.albedo = vec3(0.68, 0.61, 0.54);
      s.roughness = 0.90;
    `,
  });

  group.add(
    new THREE.Mesh(leadGeo, leadMat),
    new THREE.Mesh(woodGeo, woodMat),
    new THREE.Mesh(nonIdxBarrel, barrelMat),
    new THREE.Mesh(ferruleGeo, ferruleMat),
    new THREE.Mesh(eraserGeo, eraserMat)
  );
  return group;
}

/**
 * Overlay screen-space quad using virtual 1920x1080 orthographic coordinates (y = 0 top).
 */
function makeOverlayShaderQuad(fragBody, uniforms = {}, order = 1) {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uR: { value: new THREE.Vector4(0, 0, 1920, 1080) },
      ...uniforms,
    },
    vertexShader: `precision highp float;
      in vec3 position;
      uniform mat4 projectionMatrix;
      uniform vec4 uR;
      out vec2 vUv;
      void main() {
        vUv = position.xy + 0.5;
        vec2 p = uR.xy + vUv * uR.zw;
        gl_Position = projectionMatrix * vec4(p, 0.0, 1.0);
      }`,
    fragmentShader: `precision highp float;
      in vec2 vUv;
      out vec4 o;
      ${fragBody}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return {
    mesh,
    u: mat.uniforms,
    set(x, y, w, h) {
      mat.uniforms.uR.value.set(x, y, w, h);
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}

export const s02Myth = {
  id: "myth",
  title: "The Famous Textbook Answer",
  medium: "tactile",
  enterWith: "strait-depth-part",
  hud: "auto",
  narrative: {
    role: "tension",
    polarity: "light",
    connector: "THE FAMOUS ANSWER",
    continuity: "rhyme",
    proof: "mechanism-test",
    handoff:
      "The horizontal steady-wind stream exiting Scene 1 rhymes directly into the spotless periodic external forcing wave engraved across the sunlit open textbook spread.",
    question:
      "What explanation did undergraduate physics textbooks offer, and what strict condition does it stake everything on?",
    claim:
      "Undergraduate physics textbooks blamed elementary linear forced resonance — claiming periodic wind gusts or Kármán vortex shedding matched the bridge's natural torsional frequency, which requires an exact 1:1 rhythm match.",
    evidence:
      "Elementary linear forced resonance relies on an independent external periodic driver ticking in unison (1:1 phase/frequency match) with the structure's natural torsional mode.",
    source:
      "Billah & Scanlan (1991), American Journal of Physics; input/sources/facts.md (illustrative schematic engraving, not a reproduction of any specific textbook).",
    callback:
      "Establishes the strict 1:1 frequency-match test that Scene 3 falsifies (~1 Hz vortex shedding vs. 0.2 Hz observed twist).",
  },
  // Brisk 2-beat classroom poise contrasting S1's 3-beat epic and S4's 4-beat proof ladder: [3.35, 5.75]s
  beats: [
    { delay: 0.22, dur: 2.08, hold: 1.05, page: "02", label: "Elementary forced resonance myth" },
    { delay: 0.14, dur: 2.46, hold: 3.15, page: "02", label: "Strict 1:1 wind-to-twist test" },
  ],
  notes: [
    "In elementary linear forced resonance, an external periodic driver ticks at a fixed frequency independent of the bridge's own motion and pumps large swings only when synchronized with the structure's natural frequency. Following Billah & Scanlan (1991), this critique addresses the undergraduate physics textbook tradition broadly — this spread is an illustrative schematic rather than a reproduction of any named textbook, author, or edition.",
    "Framing the myth as a single falsifiable requirement prepares the refutation before introducing any nonlinear aerodynamics: if elementary forced resonance drove the failure, either periodic wind gusts or Kármán vortex shedding had to beat at the same rate as the collapsing span's twist. Notice how next we apply that exact clock test directly to the November 7 numbers. (Brief quiet pause.)",
  ],

  create(ctx) {
    const disposables = [];
    const trackGeo = (g) => {
      disposables.push(g);
      return g;
    };

    // Deterministic animation uniforms (plus analytical book-local pencil shadow state)
    const uTurn = { value: 0.18 };
    const uDraw = { value: 0.0 };
    const uPhase = { value: 0.0 };
    const uMark = { value: 0.0 };
    const uPenTip = { value: new THREE.Vector3(3.0, 0.72, 1.1) };
    const uPenDir = { value: new THREE.Vector3(1.0, 0.08, 0.3) };
    const uSunLoc = { value: new THREE.Vector3(-0.56, 0.62, 0.55).normalize() };

    const stage = ctx.stage({
      fov: 33,
      near: 0.2,
      far: 60,
      ibl: "none",
      env: "window",
      envIntensity: 1.12,
      gobo: {
        type: "window",
        scale: 0.072,
        bar: 0.12,
        softness: 0.24,
        strength: 0.38,
        offset: [0.16, -0.06],
      },
      bounceColor: 0xe6d4b5,
      bounceStrength: 0.32,
      shadow: {
        size: 2048,
        extent: 8.6,
        near: 1.0,
        far: 28.0,
        dir: [-0.60, 0.62, 0.50],
        target: [0.0, 0.35, 0.2],
        dist: 14.5,
        bias: 0.00042,
        radius: 1.85,
        auto: true,
      },
      fog: {
        color: 0x1a140f,
        density: 0.011,
        height: 0.45,
        base: 0.0,
      },
      samples: 4,
      aa: "fxaa",
    });

    stage.setLight({
      dir: [-0.60, 0.62, 0.50],
      color: [1.0, 0.945, 0.835],
      intensity: 3.55,
      sky: [0.34, 0.325, 0.295],
      ground: [0.17, 0.135, 0.10],
      rim: [1.0, 0.92, 0.78],
    });

    const bgPass = ctx.gfx.pass(
      `void main() {
         vec3 top = vec3(0.055, 0.044, 0.036);
         vec3 bot = vec3(0.026, 0.020, 0.016);
         o = vec4(mix(bot, top, smoothstep(0.0, 1.0, vUv.y)), 1.0);
       }`,
      {}
    );

    // ── 1. Deep Smoked-Walnut Architectural Library Table (Crisp Chiaroscuro Contrast Frame)
    const deskGeo = trackGeo(new THREE.PlaneGeometry(42, 34));
    deskGeo.rotateX(-Math.PI * 0.5);
    const deskMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM + GLSL_MATERIALS,
      specularAA: 0.72,
      surface: `
        // Wide-plank oil-rubbed matte antique smoked walnut tabletop (soft natural grain, zero metallic slat glare)
        vec3 wCol; float wRough; vec3 wN;
        surfWood(vWorld.xz * vec2(0.24, 0.46) + vec2(1.7, -0.9), vec3(0.088, 0.058, 0.038), vec3(0.040, 0.026, 0.017), 0.96, vNormal, wCol, wRough, wN);
        float macroTone = mFbm2(vWorld.xz * 0.28 + vec2(2.3, -1.5), 3) - 0.5;
        float fineGrain = mAnisoGrain(vWorld.xz * 9.5, vec2(22.0, 1.0), 0.22) - 0.5;
        float vig = smoothstep(4.2, 15.5, length(vWorld.xz * vec2(0.72, 1.05)));
        s.albedo = wCol * (1.0 + macroTone * 0.22 + fineGrain * 0.09) * (1.0 - vig * 0.38);
        s.roughness = clamp(mix(wRough, 0.85, 0.68) + fineGrain * 0.06 + macroTone * 0.06, 0.70, 0.96);
        s.metallic = 0.0;
        s.normal = normalize(mix(vNormal, wN, 0.22));

        // Grounded deep contact AO underneath the angled hardcover book slab & brass straightedge
        float cs = cos(${(-BOOK_YAW).toFixed(4)});
        float sn = sin(${(-BOOK_YAW).toFixed(4)});
        vec2 rel = vWorld.xz - vec2(${BOOK_POS_X.toFixed(3)}, ${BOOK_POS_Z.toFixed(3)});
        vec3 bp = vec3(rel.x * cs - rel.y * sn, vWorld.y, rel.x * sn + rel.y * cs);
        float bw = ${(PAGE_W + BOARD_PAD).toFixed(3)};
        float bh = ${(PAGE_H * 0.5 + BOARD_PAD).toFixed(3)};
        float bookAO = contactAabbAO(bp, vec3(-bw, -0.05, -bh), vec3(bw, 0.28, bh), 0.72, 0.88);
        float rulerAO = contactAabbAO(bp, vec3(-bw - 0.96, -0.02, -2.76), vec3(-bw - 0.50, 0.08, 2.76), 0.28, 0.76);
        s.ao = bookAO * rulerAO;
      `,
    });
    const deskMesh = new THREE.Mesh(deskGeo, deskMat);
    deskMesh.userData.noShadow = true;
    stage.add(deskMesh);

    // ── 2. Tilted Open Smyth-Sewn Hardcover Textbook Assembly ─────────────────────────────
    const bookGroup = new THREE.Group();
    bookGroup.position.set(BOOK_POS_X, 0.0, BOOK_POS_Z);
    bookGroup.rotation.y = BOOK_YAW;
    stage.add(bookGroup);

    const spreadTex = buildSpreadTexture();

    // Woven indigo-charcoal bookbinder's buckram hardcover boards (rich dark anchor framing cream leaves)
    const boardsMesh = new THREE.Mesh(
      trackGeo(buildHardcoverBoardsGeo()),
      stage.material({
        extraFrag: GLSL_MATH,
        specularAA: 0.72,
        surface: `
          float clothX = mAnisoGrain(vLocal.xz * 26.0, vec2(22.0, 1.0), 0.14) - 0.5;
          float clothZ = mAnisoGrain(vLocal.xz * 26.0, vec2(1.0, 22.0), 0.14) - 0.5;
          float mott = mFbm2(vLocal.xz * 1.4, 3) - 0.5;
          vec3 buckram = vec3(0.028, 0.041, 0.062) * (1.0 + mott * 0.22 + (clothX + clothZ) * 0.24);
          // Delicate debossed muted-brass blind fillet line running 0.075 inset from board rim
          float bw = ${(PAGE_W + BOARD_PAD).toFixed(3)};
          float bh = ${(PAGE_H * 0.5 + BOARD_PAD).toFixed(3)};
          float edgeD = min(bw - abs(vLocal.x), bh - abs(vLocal.z));
          float topF = smoothstep(0.75, 0.96, vNormal.y);
          float fillet = (1.0 - smoothstep(0.005, 0.011, abs(edgeD - 0.078))) * topF * step(0.18, abs(vLocal.x));
          s.albedo = mix(buckram, vec3(0.56, 0.44, 0.24), fillet * 0.78);
          s.roughness = mix(clamp(0.76 + (clothX - clothZ) * 0.12, 0.56, 0.92), 0.34, fillet);
          s.metallic = fillet * 0.72;
          s.normal = normalize(vNormal + vec3(clothZ * 0.09, 0.0, clothX * 0.09));
          s.ao = vCavity;
        `,
      })
    );
    bookGroup.add(boardsMesh);

    // Multi-leaf stacked cream parchment page blocks with razor-fine moire-free horizontal sheet strata
    const blockMat = stage.material({
      extraFrag: GLSL_MATH,
      specularAA: 0.75,
      surface: `
        float leafCoord = vLocal.y * 155.0;
        float leafFrac = abs(fract(leafCoord) - 0.5);
        float fw = max(fwidth(leafCoord), 0.02);
        float crease = 1.0 - smoothstep(0.08, 0.12 + fw * 1.2, leafFrac);
        float sheetTint = mNoise2(vec2(floor(leafCoord) * 0.71, vLocal.x * 1.2 + vLocal.z * 0.9));
        float patina = smoothstep(0.08, 0.58, vLocal.y);
        vec3 base = mix(vec3(0.62, 0.55, 0.44), vec3(0.78, 0.72, 0.61), 0.35 + 0.65 * sheetTint);
        s.albedo = base * (1.0 - crease * 0.32 * (1.0 - clamp(fw * 1.6, 0.0, 0.85))) * (0.78 + 0.22 * patina);
        s.roughness = 0.88;
        s.ao = 0.62 + 0.38 * smoothstep(0.08, 0.32, vLocal.y);
      `,
    });
    const leftBlock = new THREE.Mesh(trackGeo(buildPageBlockSidesGeo(-1)), blockMat);
    const rightBlock = new THREE.Mesh(trackGeo(buildPageBlockSidesGeo(1)), blockMat);
    bookGroup.add(leftBlock, rightBlock);

    // Tiny woven striped cream-and-vermilion silk endbands tucked cleanly at top & bottom spine hollow
    const headbandGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.28, 12));
    headbandGeo.rotateZ(Math.PI * 0.5);
    const headbandMat = stage.material({
      surface: `
        float stripe = step(0.5, fract(vLocal.x * 26.0));
        s.albedo = mix(vec3(0.56, 0.09, 0.045), vec3(0.84, 0.77, 0.65), stripe);
        s.roughness = 0.72;
      `,
    });
    for (const zSign of [-1, 1]) {
      const hb = new THREE.Mesh(headbandGeo, headbandMat);
      hb.position.set(0, BOARD_H + 0.032, zSign * (PAGE_H * 0.5 - 0.01));
      bookGroup.add(hb);
    }

    // Seated static base left leaf (visible underneath the turning cream page while it flips leftward)
    const baseLeftGeo = trackGeo(
      createParametricSurface(44, 20, (u, v) => {
        const uSpine = 1 - u; // u=0 outer left margin, u=1 spine gutter
        return [-uSpine * PAGE_W, evalBookProfileY(uSpine), (v - 0.5) * PAGE_H];
      })
    );
    const baseLeftMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      surface: `
        vec3 N = normalize(vNormal);
        vec3 col; float rough; vec3 pN;
        surfPaper(vUv * vec2(7.0, 9.2) + vec2(3.1, 0.7), vec3(0.955, 0.910, 0.822), N, col, rough, pN);
        float uSpine = 1.0 - vUv.x;
        // Faint printed-sheet shadow bleed & soft warm archival page edge tint
        float fox = smoothstep(0.72, 1.0, uSpine) * 0.055;
        float gutterAO = 1.0 - 0.62 * exp(-uSpine * 9.8);
        // Very quiet faint horizontal ghost rule impressions reading as the preceding monograph sheet
        float inCol = step(0.16, vUv.x) * step(vUv.x, 0.85) * step(0.18, vUv.y) * step(vUv.y, 0.82);
        float ghostBar = smoothstep(0.66, 0.76, sin(vUv.y * 165.0) * 0.5 + 0.5) * inCol * 0.085;
        s.albedo = col * (1.0 - fox - ghostBar);
        s.roughness = rough;
        s.normal = pN;
        s.ao = gutterAO;
      `,
    });
    const baseLeftMesh = new THREE.Mesh(baseLeftGeo, baseLeftMat);
    bookGroup.add(baseLeftMesh);

    // Seated hero right spread leaf — carries Plate II copperplate engraving + live GLSL 1:1 waves + vermilion marks
    const rightPageGeo = trackGeo(
      createParametricSurface(64, 32, (u, v) => {
        return [u * PAGE_W, evalBookProfileY(u), (v - 0.5) * PAGE_H];
      })
    );
    const rightPageMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS + BOOK_PROFILE_GLSL + INK_OVERLAY_GLSL,
      specularAA: 0.68,
      uniforms: {
        uSpreadMap: { value: spreadTex.tex },
        uDraw,
        uPhase,
        uMark,
        uPenTip,
        uPenDir,
        uSunLoc,
      },
      surface: `
        vec2 rp = vUv; // x: 0 spine -> 1 outer right edge, y: 0 top -> 1 bottom
        vec3 N = normalize(vNormal);
        vec3 paperCol; float rough; vec3 pN;
        surfPaper(rp * vec2(7.2, 9.5), vec3(0.962, 0.918, 0.830), N, paperCol, rough, pN);

        // Subtle warm archival deckle edge darkening + deep sculpted Smyth-sewn spine gully occlusion
        float edgeWear = smoothstep(0.80, 1.0, max(rp.x, max(rp.y, 1.0 - rp.y))) * 0.048;
        float gutterAO = 1.0 - 0.72 * exp(-rp.x * 8.6);

        // Sample right half [0.5 .. 1.0] of single 3840x2640 copperplate engraving texture (flipY corrected)
        vec2 texUv = vec2(0.5 + rp.x * 0.5, 1.0 - rp.y);
        float plateInk = 1.0 - texture(uSpreadMap, texUv).r;

        // Infinite-resolution analytical synchronized resonance curves & crisp editorial drafting-pencil marks
        float bInk = 0.0, sInk = 0.0, vInk = 0.0;
        evalRightLiveInk(rp, uDraw, uPhase, uMark, bInk, sInk, vInk);

        // Fine high-frequency cotton-rag tooth subtly enriching vermilion drafting lead without spongy splatter
        float ragTooth = mNoise2(rp * vec2(480.0, 620.0)) * 0.65
                       + mAnisoGrain(rp * vec2(150.0, 195.0), vec2(3.8, 1.0), 0.20) * 0.35;
        float waxGrain = smoothstep(0.16, 0.74, ragTooth);
        float vFinal = clamp(vInk * (0.80 + 0.20 * waxGrain), 0.0, 0.96);

        vec3 col = clamp(paperCol * 1.04 * (1.0 - edgeWear), 0.0, 0.985);
        col = mix(col, vec3(0.012, 0.018, 0.029), clamp(plateInk * 0.97, 0.0, 0.97));
        col = mix(col, vec3(0.068, 0.132, 0.228), clamp(sInk, 0.0, 0.94));
        col = mix(col, vec3(0.010, 0.015, 0.025), clamp(bInk, 0.0, 0.98));
        col = mix(col, vec3(0.68, 0.068, 0.024), vFinal);

        // Exact analytical contact-hardening raking cast shadow & tip AO grounding the red drafting pencil on paper
        vec3 ro = vLocal;
        vec3 rd = normalize(uSunLoc);
        vec3 pa = uPenTip;
        vec3 ba = normalize(uPenDir);
        float pLen = 3.55;
        vec3 w0 = ro - pa;
        float bDot = dot(rd, ba);
        float dDot = dot(rd, w0);
        float eDot = dot(ba, w0);
        float denom = max(1.0 - bDot * bDot, 1e-4);
        float sPar = clamp((eDot - bDot * dDot) / denom, 0.0, pLen);
        float tPar = max(0.0, bDot * sPar - dDot);
        sPar = clamp(dot(ro + rd * tPar - pa, ba), 0.0, pLen);
        float rayDist = length((ro + rd * tPar) - (pa + ba * sPar));
        float penR = mix(0.005, 0.058, smoothstep(0.0, 0.44, sPar));
        float soft = 0.006 + tPar * 0.058;
        float rayShad = (1.0 - smoothstep(penR - soft * 0.4, penR + soft, rayDist))
                      * smoothstep(0.0, 0.010, tPar)
                      * (1.0 - smoothstep(2.4, 4.8, tPar));
        float sClose = clamp(dot(ro - pa, ba), 0.0, pLen);
        vec3 ptClose = pa + ba * sClose;
        float hAbove = ptClose.y - ro.y;
        float rClose = mix(0.010, 0.062, smoothstep(0.0, 0.44, sClose));
        float dXZ = length(ro.xz - ptClose.xz);
        float tipAO = (1.0 - smoothstep(rClose * 0.35, rClose * 2.35 + max(0.0, hAbove) * 0.95, dXZ))
                    * exp(-max(0.0, hAbove) * 6.5) * smoothstep(-0.04, 0.004, hAbove);
        float penShad = clamp(max(rayShad * 0.74, tipAO * 0.64), 0.0, 0.78);
        col *= mix(vec3(1.0), vec3(0.36, 0.34, 0.36), penShad);

        s.albedo = col;
        s.roughness = mix(rough, 0.62, max(bInk * 0.5, vFinal * 0.65));
        s.normal = pN;
        s.ao = gutterAO * (1.0 - tipAO * 0.46);
      `,
    });
    const rightPageMesh = new THREE.Mesh(rightPageGeo, rightPageMat);
    bookGroup.add(rightPageMesh);

    // ── 3. Hero Animated 3D Turning Cotton-Rag Leaf (Flips Open to Reveal Plate I & Plate II)
    const turnLeafGeo = trackGeo(
      createParametricSurface(64, 28, (u, v) => [u, 0, v])
    );
    const turnLeafMat = stage.material(
      {
        extraVert: BOOK_PROFILE_GLSL,
        extraFrag: GLSL_MATH + GLSL_MATERIALS + BOOK_PROFILE_GLSL + INK_OVERLAY_GLSL,
        specularAA: 0.68,
        uniforms: {
          uSpreadMap: { value: spreadTex.tex },
          uLeafShadowMat: stage.sharedUniforms.uShadowMatrix,
          uTurn,
          uPhase,
          uMark,
        },
        displace: `
          float u = uv.x;
          float v = uv.y;
          vec3 p = evalTurningLeafPos(u, v, uTurn);
          vec3 pu = evalTurningLeafPos(min(1.0, u + 0.008), v, uTurn) - evalTurningLeafPos(max(0.0, u - 0.008), v, uTurn);
          vec3 pv = evalTurningLeafPos(u, min(1.0, v + 0.008), uTurn) - evalTurningLeafPos(u, max(0.0, v - 0.008), uTurn);
          pos = p;
          nrm = normalize(cross(pv, pu));
        `,
        shade: `
          vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
          float uSpine = vUv.x;
          vec3 paperCol; float rough; vec3 pN;
          vec2 lp = vec2(1.0 - vUv.x, vUv.y); // Unmirrored left page coordinate once settled face-up!

          if (gl_FrontFacing) {
            // Deep indigo-navy woven chapter divider flyleaf with inlaid double brass hairline border:
            // flipping it leftward in Beat 0 produces a dramatic dark-to-ivory sunlit unveiling across the spread!
            float fX = mAnisoGrain(vUv * vec2(96.0, 126.0), vec2(18.0, 1.0), 0.14) - 0.5;
            float fY = mAnisoGrain(vUv * vec2(96.0, 126.0), vec2(1.0, 18.0), 0.14) - 0.5;
            float mott = mFbm2(vUv * vec2(5.2, 6.8), 3) - 0.5;
            vec3 endpaper = vec3(0.032, 0.052, 0.084) * (1.0 + mott * 0.22 + (fX + fY) * 0.20);
            float ed = min(min(vUv.x - 0.085, 0.915 - vUv.x), min(vUv.y - 0.075, 0.925 - vUv.y));
            float ruleOut = 1.0 - smoothstep(0.0018, 0.0042, abs(ed));
            float ruleIn = 1.0 - smoothstep(0.0014, 0.0034, abs(ed - 0.020));
            // Minimal geometric medallion ring & horizontal horizon rule stamped in muted brass foil
            vec2 mc = (vUv - vec2(0.50, 0.44)) * vec2(0.76, 1.0);
            float medRing = 1.0 - smoothstep(0.0022, 0.0048, abs(length(mc) - 0.115));
            float medBar = (1.0 - smoothstep(0.0020, 0.0042, abs(mc.y))) * step(abs(mc.x), 0.16);
            float foil = clamp(max(max(ruleOut, ruleIn * 0.72), max(medRing, medBar * 0.85)), 0.0, 1.0);
            s.albedo = mix(endpaper, vec3(0.76, 0.60, 0.34), foil * 0.88);
            s.roughness = mix(0.84, 0.32, foil);
            s.metallic = foil * 0.78;
            pN = normalize(N + vec3(fY * 0.06, 0.0, fX * 0.06));
          } else {
            // Verso face landing cleanly face-up as Plate I (Fig. 1 driven spring-H-section schematic!)
            surfPaper(lp * vec2(7.2, 9.5), vec3(0.962, 0.918, 0.830), N, paperCol, rough, pN);
            float edgeWear = smoothstep(0.80, 1.0, max(1.0 - lp.x, max(lp.y, 1.0 - lp.y))) * 0.048;
            vec2 texUv = vec2(lp.x * 0.5, 1.0 - lp.y);
            float plateInk = 1.0 - texture(uSpreadMap, texUv).r;
            float bInk = 0.0, vInk = 0.0;
            evalLeftLiveInk(lp, uPhase, uMark, bInk, vInk);
            float ragTooth = mNoise2(lp * vec2(480.0, 620.0)) * 0.65 + 0.35;
            float vFinal = clamp(vInk * (0.80 + 0.20 * smoothstep(0.18, 0.74, ragTooth)), 0.0, 0.95);
            vec3 col = clamp(paperCol * 1.04 * (1.0 - edgeWear), 0.0, 0.985);
            col = mix(col, vec3(0.012, 0.018, 0.029), clamp(plateInk * 0.97, 0.0, 0.97));
            col = mix(col, vec3(0.010, 0.015, 0.025), clamp(bInk, 0.0, 0.98));
            col = mix(col, vec3(0.68, 0.068, 0.024), vFinal);
            s.albedo = col;
            s.roughness = mix(rough, 0.64, max(bInk * 0.45, vFinal * 0.6));
          }
          s.normal = pN;
          float liftCalm = sin(uTurn * 3.14159265);
          s.ao = mix(1.0 - 0.76 * exp(-uSpine * 8.6), 1.0 - 0.26 * exp(-uSpine * 8.0), liftCalm);
          // Warm ivory sunlit subsurface translucency glowing subtly through the cotton-rag verso during turn
          s.sss = (gl_FrontFacing ? 0.14 : 0.48) * (0.20 + 0.80 * liftCalm);
          s.sssCol = vec3(1.0, 0.84, 0.58);
          s.thickness = 0.28;
          vec4 sc = uLeafShadowMat * vec4(vWorld + N * 0.04, 1.0);
          o = vec4(stageShade(s, vWorld, N, sc), 1.0);
        `,
      },
      { side: THREE.DoubleSide }
    );
    const turnLeafMesh = new THREE.Mesh(turnLeafGeo, turnLeafMat);
    turnLeafMesh.frustumCulled = false;
    turnLeafMesh.userData.customDepth = true;
    bookGroup.add(turnLeafMesh);

    // Matching deformed shadow + depth pass shader so the arching page casts a sweeping dynamic shadow!
    const turnDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { uTurn },
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uTurn;
        ${BOOK_PROFILE_GLSL}
        void main() {
          vec3 p = evalTurningLeafPos(uv.x, uv.y, uTurn);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });
    disposables.push(turnDepthMat);

    const drawCustomDepth = (targetRt, activeCam) => {
      if (uTurn.value >= 0.992) return;
      const prev = turnLeafMesh.material;
      turnLeafMesh.material = turnDepthMat;
      try {
        ctx.gfx.draw(turnLeafMesh, activeCam, targetRt, { clear: false, clearDepth: false });
      } finally {
        turnLeafMesh.material = prev;
      }
    };

    // ── 4. Grounded Tactile Studio Instruments: Ribbon Bookmark, Brass Ruler & Vermilion Pencil
    const ribbonMesh = new THREE.Mesh(
      trackGeo(buildBookmarkRibbonGeo()),
      stage.material({
        extraFrag: GLSL_MATH,
        surface: `
          float twill = sin((vUv.x * 190.0 + vUv.y * 28.0) * 3.14159) * 0.5 + 0.5;
          vec3 silk = mix(vec3(0.46, 0.055, 0.028), vec3(0.64, 0.088, 0.042), twill);
          float edgeGold = 1.0 - smoothstep(0.06, 0.14, min(vUv.y, 1.0 - vUv.y));
          s.albedo = mix(silk, vec3(0.72, 0.24, 0.12), edgeGold * 0.45);
          s.roughness = 0.52;
          s.normal = normalize(gl_FrontFacing ? vNormal : -vNormal);
        `,
      }, { side: THREE.DoubleSide })
    );
    bookGroup.add(ribbonMesh);

    const rulerMesh = new THREE.Mesh(
      trackGeo(buildBrassRulerGeo(5.45, 0.44, 0.058)),
      stage.material({
        extraFrag: GLSL_MATH + GLSL_MATERIALS,
        specularAA: 0.78,
        surface: `
          vec3 N = normalize(vNormal);
          surfBrushedMetal(vLocal.xz * 2.4, vec3(0.72, 0.57, 0.34), vec2(1.5, 22.0), N, s.albedo, s.roughness, s.metallic, s.normal);
          // Precision procedural engraved millimeter witness graduations along the right sloped bevel edge (zero numerals)
          float onSlope = smoothstep(0.06, 0.22, vLocal.x) * step(0.02, vLocal.y);
          float tc = (vLocal.z + 2.5) * 10.0;
          float dMinor = abs(fract(tc) - 0.5);
          float dMajor = abs(fract(tc * 0.2) - 0.5) * 5.0;
          float fw = max(fwidth(tc), 0.015);
          float inLen = step(abs(vLocal.z), 2.45);
          float minorLen = step(0.145, vLocal.x);
          float majorLen = step(0.095, vLocal.x);
          float tick = max((1.0 - smoothstep(0.04, 0.05 + fw, dMinor)) * minorLen,
                           (1.0 - smoothstep(0.06, 0.07 + fw, dMajor)) * majorLen) * onSlope * inLen;
          s.albedo = mix(s.albedo, vec3(0.06, 0.05, 0.04), tick * 0.88);
          s.roughness = mix(s.roughness, 0.75, tick);
          s.ao = vCavity;
        `,
      })
    );
    rulerMesh.position.set(-(PAGE_W + BOARD_PAD + 0.72), 0.0, 0.02);
    bookGroup.add(rulerMesh);

    const pencilGroup = buildEditorialPencilGroup(stage, trackGeo);
    bookGroup.add(pencilGroup);

    // Subtle sunlit floating studio paper-fiber dust motes traversing the diagonal window beam
    const dust = stage.dust({
      count: 95,
      bounds: [12.5, 5.2, 8.8],
      center: [0.4, 2.3, 0.1],
      size: 0.024,
      color: 0xfff6e5,
      opacity: 0.24,
      drift: 0.14,
      seed: 1991,
      goboLit: true,
      shadowTest: false,
      cocStrength: 3.0,
      maxPointPx: 9,
      energyBoost: 1.35,
    });

    // ── 5. Declarative 2-Beat Editorial Camera Rig ────────────────────────────────────────
    const director = stage.director(
      [
        // B0: Balanced elevated 3/4 walnut-table view framing the deep indigo flyleaf sweeping open
        { beat: 0, at: 0.0, pos: [-0.95, 7.60, 10.05], target: [0.02, 0.46, -0.60], fov: 33.4, roll: 0.0, ease: ease.out3 },
        { beat: 0, at: 2.08, pos: [-0.38, 7.12, 9.15], target: [0.04, 0.45, -0.68], fov: 33.0, roll: 0.0, ease: ease.io3 },
        // B1: Sweeping diagonal push-in onto Plate II leaving deep smoked-walnut negative space framing top-right ivory type
        { beat: 1, at: 2.46, pos: [1.12, 6.08, 7.38], target: [0.88, 0.44, -0.78], fov: 32.6, roll: 0.008, ease: ease.out3 },
      ],
      {
        beats: s02Myth.beats,
        spline: true,
        hand: { ampX: 0.018, ampY: 0.012, ampRot: 0.0005, speed: 0.34 },
      }
    );

    // ── 6. 2D Editorial Overlay: Feather-Soft Walnut Scrim & Right-Anchored Ivory Type ────
    const ov = ctx.overlay();

    // Subtle smoked-espresso feather behind upper-right ivory headline + faint warm glow under bottom-left cream caption
    const veil = makeOverlayShaderQuad(
      `void main() {
        vec2 tr = (vUv - vec2(0.80, 0.10)) * vec2(1.42, 3.6);
        float topRight = exp(-dot(tr, tr) * 1.15) * 0.42;
        vec3 col = vec3(0.022, 0.016, 0.012);
        o = vec4(col * topRight, topRight);
      }`,
      {},
      1
    );
    veil.set(0, 0, 1920, 1080);
    ov.add(veil.mesh);

    // Right-aligned Newsreader serif typography (luminous ivory over smoked-walnut table top-right margin)
    const tB0Kicker = ctx.text("Undergraduate textbooks blamed", {
      x: 1804,
      y: 96,
      size: 24,
      font: "serifIt",
      color: "#ef7454",
      align: "right",
      tracking: 0.006,
      leading: 1.1,
    });
    const tB0Head = ctx.text("Elementary forced resonance", {
      x: 1804,
      y: 128,
      size: 68,
      font: "serif",
      color: "#f6f0e5",
      align: "right",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB0Sub = ctx.text("Linear claim: gusts or Kármán vortices matched torsional frequency", {
      x: 1804,
      y: 212,
      size: 23,
      font: "text",
      color: "#ddd4c6",
      align: "right",
      tracking: 0.003,
      leading: 1.2,
    });

    // Beat 1 final hold: 13 + 26 + 20 = 59 non-space prose chars (safely <= 65), 4.2x scale ratio
    const tB1Head = ctx.text("One strict test", {
      x: 1804,
      y: 98,
      size: 84,
      font: "serif",
      color: "#f6f0e5",
      align: "right",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB1Sub = ctx.text("External wind must match twist", {
      x: 1804,
      y: 194,
      size: 25,
      font: "text",
      color: "#e2d9cb",
      align: "right",
      tracking: 0.004,
      leading: 1.2,
    });

    const tModel = ctx.text("Modeled / illustrative", {
      x: 248,
      y: 940,
      size: 20,
      font: "mono",
      color: "#151c27",
      tracking: 0.04,
      leading: 1.0,
    });

    const allTexts = [tB0Kicker, tB0Head, tB0Sub, tB1Head, tB1Sub, tModel];
    ov.add(...allTexts);

    let pageSfxFired = false;

    return {
      enter() {
        pageSfxFired = false;
      },

      update(s) {
        const p0 = s.p[0];
        const p1 = s.p[1];

        // Dark indigo chapter flyleaf starts barely lifted (uTurn=0.05) and sweeps dramatically open left across Beat 0
        uTurn.value = lerp(0.05, 1.0, ease.io3(smoothRange(0.0, 0.88, p0)));
        if (!s.isPreview && ctx.audio) {
          ctx.audio.param("wind", 0.0);
          ctx.audio.param("water", 0.0);
          ctx.audio.param("tension", 0.0);
          ctx.audio.param("hum", 0.0);
          if (uTurn.value > 0.14 && !pageSfxFired) {
            pageSfxFired = true;
            ctx.sfx("page", { gain: 0.42 });
          } else if (uTurn.value < 0.08) {
            pageSfxFired = false;
          }
        }
        // Copperplate synchronized resonance waves trace across Plate II right behind the receding turn shadow
        uDraw.value = ease.out3(smoothRange(0.18, 0.96, p0));
        // Gentle crisp synchronized oscillation while Plate II settles, pausing calmly once calipers lock onto crests
        const lockDamp = 1.0 - ease.io3(smoothRange(0.0, 0.24, p1));
        uPhase.value = s.t * 1.45 * lockDamp;
        // Sequential fibrous editorial vermilion calipers, crest oval loop & double wavelength underline
        uMark.value = ease.io3(smoothRange(0.08, 0.90, p1));

        // Choreograph the hexagonal vermilion editorial drafting pencil across the lower wavelength underline in Beat 1
        const restPos = [PAGE_W + 0.68, 0.052, 1.42];
        const restRot = [0.0, -1.16, 0.0];
        const mark = uMark.value;
        // Map Plate II double-underline UV end position cleanly into curved 3D book page space
        const lineP = smoothRange(0.60, 0.98, mark);
        const penEngage = smoothRange(0.04, 0.22, mark);
        const penSettle = smoothRange(0.92, 1.0, p1);
        const uCycleA = 1.25 / 3.5;
        const uCycleB = 2.25 / 3.5;
        const activeRu = lerp(0.115 + 0.78 * 0.42, 0.115 + 0.78 * lerp(uCycleA, uCycleB, lineP), smoothRange(0.45, 0.65, mark));
        const activeRv = lerp(0.40, 0.768, smoothRange(0.45, 0.65, mark));
        const drawX = activeRu * PAGE_W;
        const drawZ = (activeRv - 0.5) * PAGE_H;
        const drawY = evalBookProfileY(activeRu) + 0.018 + (1 - smoothRange(0.55, 0.68, mark)) * 0.22;
        // Grounded resting stop right beside the finished wavelength brace, tip kissing sunlit cotton-rag page
        const finalRu = 0.66;
        const finalRv = 0.73;
        const stopX = finalRu * PAGE_W + 0.10;
        const stopZ = (finalRv - 0.5) * PAGE_H + 0.02;
        const stopY = evalBookProfileY(finalRu) + 0.018;

        const pxMid = lerp(restPos[0], drawX, penEngage);
        const pyMid = lerp(restPos[1], drawY, penEngage) + Math.sin(penEngage * Math.PI) * 0.42;
        const pzMid = lerp(restPos[2], drawZ, penEngage);

        const settleE = ease.io3(penSettle);
        pencilGroup.position.set(
          lerp(pxMid, stopX, settleE),
          lerp(pyMid, stopY, settleE),
          lerp(pzMid, stopZ, settleE)
        );
        const writeTiltZ = lerp(0.0, 0.50, penEngage * (1 - settleE * 0.82));
        const writeYaw = lerp(restRot[1], -0.44, penEngage);
        pencilGroup.rotation.set(0.0, lerp(writeYaw, -0.30, settleE), writeTiltZ);
        pencilGroup.updateMatrix();
        uPenTip.value.copy(pencilGroup.position);
        uPenDir.value.set(1, 0, 0).transformDirection(pencilGroup.matrix).normalize();

        // Warm sunlit morning window illumination sweeping cleanly across the cotton-rag archival spread
        const sunSweep = ease.io3(p1);
        const sdx = lerp(-0.64, -0.48, sunSweep);
        const sdy = lerp(0.64, 0.54, sunSweep);
        const sdz = lerp(0.42, 0.62, sunSweep);
        const csB = Math.cos(-BOOK_YAW);
        const snB = Math.sin(-BOOK_YAW);
        uSunLoc.value.set(sdx * csB + sdz * snB, sdy, -sdx * snB + sdz * csB).normalize();
        stage.setLight({
          dir: [sdx, sdy, sdz],
          intensity: lerp(3.48, 3.88, sunSweep),
          gobo: {
            type: "window",
            scale: 0.072,
            bar: 0.12,
            softness: 0.24,
            strength: lerp(0.36, 0.44, sunSweep),
            offset: [lerp(0.18, 0.08, sunSweep), lerp(-0.06, 0.02, sunSweep)],
          },
        });

        const mx = (s.mouse?.x || 0) * 0.18;
        const my = (s.mouse?.y || 0) * 0.10;
        director.update(s, {
          offsetPos: [mx, my, 0],
          offsetTarget: [mx * 0.25, my * 0.20, 0],
        });

        // Clean transition HUD stagger so neither trans-01 nor trans-02 bakes mid-cut overlay text
        const ioFade = smoothRange(0.64, 0.92, s.enter ?? 1) * (1.0 - smoothRange(0.05, 0.30, s.exit || 0));

        // Strict single active right-aligned editorial headline group per beat
        const b0In = smoothRange(0.04, 0.68, p0);
        const b0Out = smoothRange(0.0, 0.40, p1);
        tB0Kicker.alpha = ioFade;
        tB0Head.alpha = ioFade;
        tB0Sub.alpha = ioFade;
        tB0Kicker.show(smoothRange(0.0, 0.70, b0In), { q: b0Out, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3, easeOut: ease.in3 });
        tB0Head.show(b0In, { q: b0Out, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4, easeOut: ease.in3 });
        tB0Sub.show(smoothRange(0.20, 0.90, b0In), { q: smoothRange(0.0, 0.74, b0Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });

        const b1In = smoothRange(0.26, 0.80, p1);
        tB1Head.alpha = ioFade;
        tB1Sub.alpha = ioFade;
        tB1Head.show(b1In, { q: 0, style: "rise", by: "word", stagger: 0.26, easeIn: ease.out4 });
        tB1Sub.show(smoothRange(0.24, 0.90, b1In), { q: 0, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3 });

        const modelAlpha = smoothRange(0.14, 0.68, p0) * 0.92 * ioFade;
        tModel.alpha = clamp(modelAlpha);
        tModel.mesh.visible = modelAlpha > 0.004;

        stage.sharedUniforms.uTime.value = s.t;
      },

      render(out, s) {
        stage.updateShadow({ onCustomDepth: drawCustomDepth });
        stage.render(out, s, {
          bgPass,
          onCustomDepth: drawCustomDepth,
          post: {
            ao: 0.56,
            aoRadius: 0.85,
            aoBias: 0.042,
            aoContact: 0.66,
            exposure: 1.18,
            bloom: 0.08,
            threshold: 1.24,
            halation: 0.05,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.10,
            saturation: 1.09,
            vignette: 0.14,
            grain: 0.011,
            ca: 0.0003,
            time: s.t,
          },
        });
        ov.render(out);
      },

      resize() {
        stage.resize();
      },

      dispose() {
        spreadTex.dispose();
        veil.dispose();
        bgPass.dispose();
        for (const t of allTexts) t.dispose?.();
        for (const d of disposables) d.dispose?.();
        stage.dispose();
      },
    };
  },
};
