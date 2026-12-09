/**
 * Physical Cinema v2.5 transitions for `deep-time`:
 * - `shutter-portal`: Live-world nested crossing (`createLiveTransition`, host = Scene A,
 *   paired with `livePreview: "next"` on `s01-axis` for exact pixel-locked `seamInDiff ≈ 0` handoff).
 * - `depth-rift`: True depth-stratified geological peel using built-in `dtMaskAA`, `dtSoftShadow`,
 *   and `dtRimGlow` compositors from `createDepthTransition({ field, frag })`.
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
  field: `
    float depthField(vec2 uv) {
      float zLin = depthLinA(uv);
      float isSky = step(320.0, zLin);
      float zNorm = mix(clamp((zLin - 7.5) / 68.0, 0.0, 0.88), 0.94 - uv.y * 0.04, isSky);
      // Clean sweeping low-to-high geological front following real basalt depth without narrow dangling spikes
      float sweep = (1.0 - uv.x) * 0.14 + uv.y * 0.32;
      float wave = sin(uv.x * 7.2 + uv.y * 4.2) * 0.045 + cos(uv.x * 14.0 - uv.y * 8.5) * 0.015;
      return clamp(zNorm * 0.62 + sweep + wave + 0.06, 0.0, 1.0);
    }
  `,
  frag: `
    float sm3(float x) {
      float t = clamp(x, 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }
    void main() {
      float k = sm3(p);
      float thresh = mix(-0.04, 1.06, pow(k, 0.90));
      float rimEnv = sin(k * 3.14159);

      float keepA = dtMaskAA(vUv, thresh, 1.5);
      float edgeCore = dtRimGlow(vUv, thresh, 1.3, 2.6) * rimEnv;
      float edgeHalo = dtRimGlow(vUv, thresh, 4.8, 9.6) * rimEnv;
      float dropShadow = (1.0 - keepA) * dtSoftShadow(vUv, thresh, vec2(-0.56, 0.83), 26.0, 7.5) * rimEnv * 0.44;

      float zNorm = clamp((depthLinA(vUv) - 7.5) / 68.0, 0.0, 1.0);
      vec2 uvA = (vUv - vec2(0.5, 0.48)) / (1.0 + k * (0.14 - zNorm * 0.08)) + vec2(0.5, 0.48);
      vec2 uvB = (vUv - 0.5) / mix(1.04, 1.0, k) + 0.5;

      vec3 colA = texture(tA, clamp(uvA, vec2(0.002), vec2(0.998))).rgb;
      vec3 colB = texture(tB, clamp(uvB, vec2(0.002), vec2(0.998))).rgb * (1.0 - dropShadow);
      vec3 rimCol = vec3(1.0, 0.74, 0.46) * edgeCore * 0.46 + vec3(0.88, 0.39, 0.16) * edgeHalo * 0.24;

      o = vec4(mix(colB, colA, keepA) + rimCol, 1.0);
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
