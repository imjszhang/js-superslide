/**
 * Physical Cinema v2 transitions for `deep-time`:
 * - `shutter-portal`: Live-world nested crossing (`createLiveTransition`, host = Scene A) —
 *   Scene 2 renders live directly inside Scene 1's architectural aperture frame as it opens full-bleed.
 * - `depth-rift`: True depth-stratified geological peel (`createDepthTransition`) —
 *   foreground basalt cliffs peel back in crisp receding depth slices from camera to horizon.
 */

import { createLiveTransition, createDepthTransition } from "superslide";

export const shutterPortal = createLiveTransition({
  dur: 1.75,
  linked: true,
  host: "A",
  handoffStart: 0.985,
  foley: {
    pad: "air",
    filter: "bandpass",
    q: 1.35,
    freq: [220, 1420, 340],
    gain: 0.22,
    tone: { pad: "warm", harm: 6, gain: 0.09 },
    hits: [
      { sfx: "tick", at: 0.06, gain: 0.42, rate: 0.92, bus: "dry" },
      { sfx: "thud", at: 0.88, gain: 0.34, rate: 0.78, bus: "wet" },
    ],
  },
});

export const depthRift = createDepthTransition({
  dur: 1.65,
  linked: true,
  frag: `
    float sm3(float x) {
      float t = clamp(x, 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }
    float riftField(vec2 uv) {
      float zLin = depthLinA(uv);
      float isSky = step(320.0, zLin);
      float zNorm = mix(clamp((zLin - 7.5) / 68.0, 0.0, 0.88), 0.93 - uv.y * 0.04, isSky);
      // Organic sweeping diagonal & elevation curvature eliminates ruler-straight flat-Z waterline slices and whole-pillar locks
      float sweep = (1.0 - uv.x) * 0.16 + uv.y * 0.24 - abs(uv.x - 0.52) * 0.14;
      float wave = sin(uv.x * 7.8 + uv.y * 4.6) * 0.042 + cos(uv.x * 16.5 - uv.y * 9.8) * 0.016;
      return clamp(zNorm * 0.70 + sweep + wave + 0.08, 0.0, 1.0);
    }
    void main() {
      float k = sm3(p);
      float thresh = mix(-0.04, 1.06, pow(k, 0.90));
      vec2 px = 1.0 / max(uRes, vec2(1.0));

      // 4-tap rotated-grid supersampled depth mask for buttery anti-aliased silhouette cutout edges
      float m0 = step(thresh, riftField(vUv + vec2( 0.375,  0.125) * px * 1.5));
      float m1 = step(thresh, riftField(vUv + vec2(-0.125,  0.375) * px * 1.5));
      float m2 = step(thresh, riftField(vUv + vec2(-0.375, -0.125) * px * 1.5));
      float m3 = step(thresh, riftField(vUv + vec2( 0.125, -0.375) * px * 1.5));
      float keepA = (m0 + m1 + m2 + m3) * 0.25;

      // Smooth 8-tap radial gradient contour gives a silky anti-aliased copper cleavage glow (zero 1px stair-stepping)
      float rimEnv = sin(k * 3.14159);
      float ringAvg = 0.0;
      for (int j = 0; j < 8; j++) {
        float a = float(j) * 0.78539816;
        vec2 o1 = vec2(cos(a), sin(a)) * 2.6 * px;
        vec2 o2 = vec2(cos(a + 0.39), sin(a + 0.39)) * 4.8 * px;
        ringAvg += step(thresh, riftField(vUv + o1)) * 0.65 + step(thresh, riftField(vUv + o2)) * 0.35;
      }
      ringAvg /= 8.0;
      float edgeContour = smoothstep(0.06, 0.48, 1.0 - abs(ringAvg * 2.0 - 1.0)) * rimEnv;

      // Smooth 12-tap jittered directional drop shadow (eliminates discrete onion-skin shadow banding)
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float sh = 0.0;
      float wTot = 0.0;
      for (int i = 0; i < 12; i++) {
        float fi = (float(i) + ign) / 12.0;
        float distPx = mix(2.0, 28.0, fi);
        float spread = mix(1.0, 7.5, fi);
        float ang = float(i) * 2.39996323 + ign * 6.2831853;
        vec2 ofs = vec2(-0.56, 0.83) * distPx + vec2(cos(ang), sin(ang)) * spread;
        float w = 1.0 - fi * 0.72;
        sh += step(thresh, riftField(vUv + ofs * px)) * w;
        wTot += w;
      }
      float dropShadow = (1.0 - keepA) * (sh / max(wTot, 1e-4)) * rimEnv * 0.42;

      // Clean inward-safe parallax zoom on Scene A (avoids far-left edge clamp smearing)
      float zLin = depthLinA(vUv);
      float zNorm = clamp((zLin - 7.5) / 68.0, 0.0, 1.0);
      float zoomA = 1.0 + k * (0.14 - zNorm * 0.08);
      vec2 uvA = (vUv - vec2(0.5, 0.48)) / zoomA + vec2(0.5, 0.48);
      vec2 uvB = (vUv - 0.5) / mix(1.04, 1.0, k) + 0.5;

      vec3 colA = texture(tA, clamp(uvA, vec2(0.002), vec2(0.998))).rgb;
      vec3 colB = texture(tB, clamp(uvB, vec2(0.002), vec2(0.998))).rgb;
      colB *= 1.0 - dropShadow;

      vec3 col = mix(colB, colA, keepA) + vec3(0.92, 0.38, 0.18) * edgeContour * 0.78;
      o = vec4(col, 1.0);
    }
  `,
  foley: {
    pad: "pink",
    filter: "lowpass",
    q: 0.95,
    freq: [180, 1280, 420],
    gain: 0.24,
    pan: [[0, -0.18], [1, 0.18]],
    hits: [
      { sfx: "thud", at: 0.12, gain: 0.36, rate: 0.72, bus: "wet" },
      { sfx: "paper", at: 0.68, gain: 0.38, rate: 1.02, bus: "dry" },
    ],
  },
});

export const DEEP_TIME_TRANSITIONS = {
  "shutter-portal": shutterPortal,
  "depth-rift": depthRift,
};
