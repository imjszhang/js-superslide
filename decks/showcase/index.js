import {
  mountDeck,
  createSynthAudio,
  createShaderTransition,
  GLSL_COLOR,
} from "superslide";
import { intro } from "./scenes/intro.js";
import { typography } from "./scenes/typography.js";
import { orbit } from "./scenes/orbit.js";
import { horizon } from "./scenes/horizon.js";
import { compare } from "./scenes/compare.js";
import { gallery } from "./scenes/gallery.js";
import { finale } from "./scenes/finale.js";

const prismWipe = createShaderTransition({
  dur: 1.35,
  frag:
    GLSL_COLOR +
    `
    void main() {
      float k = smoothstep(0.0, 1.0, p);
      float edge = mix(-0.18, 1.18, k);
      float d = (vUv.x - edge) * uAsp;
      float band = exp(-d * d * 48.0) * sin(3.14159265 * k);
      float split = 0.014 * band;
      vec3 a = vec3(
        toLin(texture(tA, clamp(vUv - vec2(split, 0.0), 0.0, 1.0)).rgb).r,
        toLin(texture(tA, vUv).rgb).g,
        toLin(texture(tA, clamp(vUv + vec2(split, 0.0), 0.0, 1.0)).rgb).b
      );
      vec3 b = vec3(
        toLin(texture(tB, clamp(vUv + vec2(split, 0.0), 0.0, 1.0)).rgb).r,
        toLin(texture(tB, vUv).rgb).g,
        toLin(texture(tB, clamp(vUv - vec2(split, 0.0), 0.0, 1.0)).rgb).b
      );
      float m = smoothstep(edge + 0.09, edge - 0.09, vUv.x);
      vec3 col = mix(a, b, m) + vec3(0.45, 0.72, 1.0) * band * 0.18;
      o = vec4(toSrgb(clamp(col, 0.0, 1.0)), 1.0);
    }`,
  foley: {
    pad: "pink",
    filter: "bandpass",
    freq: [360, 1900, 480],
    gain: 0.22,
    pan: [[0, -0.35], [1, 0.35]],
    tone: { pad: "glass", harm: 12, gain: 0.08 },
    hits: [{ sfx: "select", at: 0.72, gain: 0.32, bus: "wet" }],
  },
});

const horizonSweep = createShaderTransition({
  dur: 1.5,
  frag:
    GLSL_COLOR +
    `
    void main() {
      float k = smoothstep(0.0, 1.0, p);
      float sweep = mix(1.15, -0.15, k);
      float dy = vUv.y - sweep;
      float band = exp(-dy * dy * 42.0) * sin(3.14159265 * k);
      vec3 a = toLin(texture(tA, vUv + vec2(0.0, band * 0.012)).rgb);
      vec3 b = toLin(texture(tB, vUv - vec2(0.0, band * 0.012)).rgb);
      float m = smoothstep(sweep - 0.12, sweep + 0.12, vUv.y);
      vec3 col = mix(a, b, m) + vec3(1.0, 0.62, 0.28) * band * 0.28;
      o = vec4(toSrgb(clamp(col, 0.0, 1.0)), 1.0);
    }`,
  foley: {
    pad: "brown",
    filter: "lowpass",
    freq: [140, 720, 220],
    gain: 0.28,
    tone: { pad: "warm", harm: 4, gain: 0.14 },
    hits: [{ sfx: "chime", at: 0.65, gain: 0.3, bus: "wet" }],
  },
});

mountDeck({
  scenes: [intro, typography, orbit, horizon, compare, gallery, finale],
  transitions: {
    "prism-wipe": prismWipe,
    "horizon-sweep": horizonSweep,
  },
  makeAudio: () => createSynthAudio(),
  loadingText: "Opening SuperSlide Showcase",
});
