/**
 * 3D Lit & Shadowed Domain Transitions for `open-science` (`createSurfaceTransition`):
 * Evenly distributed across p = 0.02 -> 0.25 -> 0.50 -> 0.75 -> 0.98 with luminous edge lighting.
 */

import { createSurfaceTransition } from "superslide";

export const glassPeel = createSurfaceTransition({
  dur: 1.65,
  linked: true,
  gridX: 68,
  gridY: 36,
  fov: 36,
  lightDir: [-0.25, 0.55, 0.85],
  ambient: 0.56,
  specStrength: 0.96,
  fresnel: 0.78,
  shadowStrength: 0.42,
  shadowOffset: [0.036, -0.044],
  backfaceTint: [0.38, 0.56, 0.58],
  deform: `
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      float proj = clamp(uv.x * 0.88 + uv.y * 0.12, 0.0, 1.0);
      float hinge = mix(1.06, -0.28, p);
      float d = max(0.0, proj - hinge) * 2.0 * asp;
      float bendFade = 1.0;
      if (d > 0.0) {
        float R = mix(0.88, 0.48, p);
        float maxAng = 1.48;
        float theta = min(maxAng, d / max(0.14, R));
        float curlX = R * sin(theta);
        float curlZ = R * (1.0 - cos(theta));
        pos.x += (curlX - d) * 0.85;
        pos.y += (curlX - d) * 0.07;
        pos.z += curlZ * 0.85;
        // Dissolve gracefully as the refracted glass curl reaches edge-on (< 90 deg) so no flat cardboard strip ever shows
        bendFade = 1.0 - smoothstep(0.65, 1.42, theta);
      }
      alpha = bendFade * (1.0 - smoothstep(0.76, 1.0, p));
    }
  `,
  foley: {
    pad: "air",
    filter: "bandpass",
    q: 1.25,
    freq: [320, 1850, 440],
    gain: 0.21,
    pan: [[0, -0.25], [1, 0.25]],
    tone: { pad: "glass", harm: 10, gain: 0.09 },
    hits: [
      { sfx: "tick", at: 0.12, gain: 0.34, rate: 1.1, bus: "dry" },
      { sfx: "glass", at: 0.72, gain: 0.26, pitch: 1.08, bus: "wet" },
    ],
  },
});

export const lensPlunge = createSurfaceTransition({
  dur: 1.65,
  linked: true,
  gridX: 60,
  gridY: 34,
  fov: 36,
  ambient: 0.44,
  specStrength: 0.68,
  fresnel: 0.50,
  shadowStrength: 0.40,
  shadowOffset: [0.024, -0.03],
  backfaceTint: [0.64, 0.77, 0.74],
  deform: `
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      vec2 center = mix(vec2(0.54, 0.48), carryB.xy + carryB.zw * 0.5, 0.35);
      vec2 d = (uv - center) * vec2(asp, 1.0);
      float rad = length(d) + 1e-4;
      vec2 dir = d / rad;
      // Exact screen corner radius is ~1.08, so sweep 0.02 -> 1.24 moves evenly across all 0..1 segments!
      float sweep = mix(0.02, 1.24, p);
      float petalLift = clamp((sweep - rad) * 1.6, 0.0, 1.0);
      float s = petalLift * petalLift * (3.0 - 2.0 * petalLift);
      // Forward camera-plunge magnification on the outgoing frame synchronized with the expanding circular basin iris
      pos.xy *= 1.0 + p * 0.24;
      pos.xy += dir * s * (0.42 + 0.46 * p);
      pos.z += sin(s * 2.2) * 0.58 + p * 0.22;
      float cut = smoothstep(sweep - 0.16, sweep + 0.06, rad);
      alpha = cut * (1.0 - smoothstep(0.84, 1.0, p));
    }
  `,
  foley: {
    pad: "pink",
    filter: "lowpass",
    q: 0.8,
    freq: [260, 1550, 380],
    gain: 0.22,
    tone: { pad: "warm", harm: 6, gain: 0.1 },
    hits: [
      { sfx: "drip", at: 0.28, gain: 0.34, bus: "wet" },
      { sfx: "tick", at: 0.82, gain: 0.32, rate: 0.96, bus: "dry" },
    ],
  },
});

export const prismLouvre = createSurfaceTransition({
  dur: 1.95,
  linked: true,
  gridX: 84,
  gridY: 32,
  fov: 36,
  ambient: 0.48,
  specStrength: 0.52,
  fresnel: 0.40,
  shadowStrength: 0.36,
  shadowOffset: [0.028, -0.036],
  backfaceTint: [0.34, 0.46, 0.68],
  deform: `
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      float cols = 14.0;
      float cid = floor(clamp(uv.x, 0.0, 0.9999) * cols);
      float localX = fract(uv.x * cols) - 0.5;
      float order = (cols - 1.0 - cid) / (cols - 1.0);
      float delay = order * 0.56;
      float s = clamp((p - delay) / 0.44, 0.0, 1.0);
      float ss = s * s * (3.0 - 2.0 * s);
      // Cap rotation strictly below pi/2 (1.42 rad) so fluted glass slats turn edge-on and vanish smoothly without flipping to an opaque white edge bar
      float theta = ss * 1.42;
      float slatW = (2.0 * asp) / cols;
      float centerX = ((cid + 0.5) / cols * 2.0 - 1.0) * asp;
      pos.x = centerX + localX * slatW * cos(theta);
      pos.z += sin(theta) * slatW * 0.82 * localX + sin(3.14159 * ss) * 0.14;
      alpha = 1.0 - smoothstep(0.45, 0.92, ss);
    }
  `,
  foley: {
    pad: "air",
    filter: "bandpass",
    q: 1.15,
    freq: [300, 1950, 480],
    gain: 0.2,
    pan: [[0, -0.45], [1, 0.45]],
    tone: { pad: "glass", harm: 8, gain: 0.1 },
    hits: [
      { sfx: "snap", at: 0.22, gain: 0.28, rate: 1.05, bus: "dry" },
      { sfx: "shimmer", at: 0.55, gain: 0.24, bus: "wet" },
    ],
  },
});

export const vellumTurn = createSurfaceTransition({
  dur: 1.80,
  linked: true,
  gridX: 80,
  gridY: 36,
  fov: 36,
  lightDir: [-0.25, 0.55, 0.88],
  ambient: 0.62,
  specStrength: 0.62,
  fresnel: 0.48,
  shadowStrength: 0.44,
  shadowOffset: [0.036, -0.04],
  backfaceTint: [0.76, 0.70, 0.60],
  deform: `
    void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
      // Softly backlit curved turn dissolving cleanly into the morning gallery light before folding past edge-on
      float hinge = mix(1.06, -0.30, p);
      float d = max(0.0, uv.x - hinge) * 2.0 * asp;
      float bendFade = 1.0;
      if (d > 0.0) {
        float R = mix(0.92, 0.50, p);
        float maxAng = 1.50;
        float theta = min(maxAng, d / max(0.14, R));
        float curlX = R * sin(theta);
        float curlZ = R * (1.0 - cos(theta));
        pos.x = ((hinge * 2.0 - 1.0) * asp) + curlX;
        pos.z += curlZ * 0.82;
        pos.y += sin((uv.y - 0.5) * 3.14159) * 0.032 * sin(theta * 0.7);
        bendFade = 1.0 - smoothstep(0.62, 1.44, theta);
      }
      alpha = bendFade * (1.0 - smoothstep(0.76, 1.0, p));
    }
  `,
  foley: {
    pad: "pink",
    filter: "lowpass",
    q: 0.7,
    freq: [240, 1300, 340],
    gain: 0.23,
    tone: { pad: "warm", harm: 6, gain: 0.11 },
    hits: [
      { sfx: "_page", at: 0.26, gain: 0.36, bus: "wet" },
      { sfx: "paper", at: 0.58, gain: 0.26, bus: "mid" },
    ],
  },
});

export const OPEN_SCIENCE_TRANSITIONS = {
  "glass-peel": glassPeel,
  "lens-plunge": lensPlunge,
  "prism-louvre": prismLouvre,
  "vellum-turn": vellumTurn,
};
