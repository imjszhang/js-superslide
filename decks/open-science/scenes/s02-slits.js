/**
 * Scene 02 — `slits` ("打开三道孔径。" — Sun-Drenched Limestone Cloister & Wave Interference Aqueduct)
 *
 * Multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Crisp bright morning alpine azure sky + high wispy clouds (`GLSL_ATMOS`)
 *  - Pass 2: Explicit 2048×2048 orthographic sun shadow map capturing dark cedar pergola rafter stripes,
 *            basalt sluice piers, rising brushed-bronze weir gates, arcade colonnade & lacy olive foliage
 *  - Pass 3: True mirrored GPU planar reflection (`reflRt`) reflected into physically displaced 3-slit waves
 *  - Pass 4: Hardware 4× MSAA 3D sunlit courtyard with custom GLSL3 shaders:
 *            160×112 vertex-displaced three-aperture wave interference water surface with analytical gradient
 *            normals, emerald-turquoise depth absorption, refracted submerged travertine tiles illuminated by
 *            live constructive-interference caustics & sparkling HDR morning sun crests; sculpted dark-basalt
 *            hydraulic barrier with 3 rising animated bronze sluice gates crowned by recessed honed-limestone
 *            1024×512 plaques inlaid with crisp serif `数据` · `代码` · `协议`; pale Mediterranean lime-plaster
 *            cloister wall with arched gallery bays, dark weathered cedar overhead pergola, and uniquely seeded
 *            sunlit alpha-cutout olive trees framing the terrace edge
 *  - Pass 5: `gfx.post()` (Bloom, delicate warm Halation, AgX, FXAA 3.11)
 */

import * as THREE from "three";
import {
  GLSL_ATMOS,
  GLSL_COLOR,
  GLSL_SURFACE,
  clamp,
  cue,
  ease,
  handFloat,
  lerp,
  prng,
} from "superslide";
import { createScholarFigure } from "../lookdev.js";

const SKY_FRAG =
  GLSL_COLOR +
  GLSL_ATMOS +
  `
uniform vec3 uSunDir;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 vp = uInvProj * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(vp.xyz / max(vp.w, 1e-4), 0.0)).xyz);
  vec3 col = skyRadiance(
    rd, uSunDir,
    toLin(vec3(0.08, 0.34, 0.62)),
    toLin(vec3(0.76, 0.89, 0.93)),
    vec3(1.8, 1.48, 0.96)
  );
  vec4 cl = cloudLayer(vec3(0.0), rd, uSunDir, 68.0, uTime * 0.9 + 11.0, 0.42);
  col = mix(col, cl.rgb * 1.15, cl.a * 0.68);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const WORLD_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
#ifdef USE_INSTANCING
in mat4 instanceMatrix;
#ifdef USE_INSTANCING_COLOR
in vec3 instanceColor;
#endif
#endif

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uSunMatrix;

out vec3 vWorldPos;
out vec3 vWorldN;
out vec2 vUv;
out vec4 vShadowCoord;
out vec3 vTint;

void main() {
  mat4 wm = modelMatrix;
  vTint = vec3(1.0);
  #ifdef USE_INSTANCING
    wm = modelMatrix * instanceMatrix;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
  #endif
  vec4 wp = wm * vec4(position, 1.0);
  vec3 wn = normalize(mat3(wm) * normal);
  vWorldPos = wp.xyz;
  vWorldN = wn;
  vUv = uv;
  vShadowCoord = uSunMatrix * vec4(wp.xyz + wn * 0.04, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const COURT_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
in vec3 vTint;
out vec4 o;

uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uBaseColor;
uniform vec2 uTileSize;
uniform float uRough;
uniform float uMatType; // 0=travertine coping, 1=carved dark basalt pier, 2=warm lime plaster, 3=dark cedar pergola, 4=brushed bronze
uniform float uClipY;
uniform float uTime;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 absN = abs(N);
  vec2 stUv = absN.y > 0.72 ? vWorldPos.xz : (absN.x > absN.z ? vWorldPos.zy : vWorldPos.xy);

  vec3 albedo = uBaseColor * vTint;
  float rough = uRough;
  float f0 = 0.04;
  float ao = 1.0;

  if (uMatType < 0.5) {
    // Pale sunlit cream-ivory travertine courtyard paving & coping slabs with subtle per-block shift
    vec2 gp = stUv / uTileSize;
    vec2 cell = floor(gp);
    float h = _sfHash(cell);
    float seam = 0.0;
    float g = stoneGrain(stUv, uTileSize, seam);
    albedo *= mix(vec3(0.92, 0.94, 0.96), vec3(1.08, 1.03, 0.95), h) * clamp(g, 0.34, 1.12);
    N = perturbNormal2(N, stUv, 2.4, 0.048 * (1.0 - seam * 0.5));
    rough = clamp(uRough + seam * 0.22 + (1.0 - g) * 0.16, 0.22, 0.94);
    ao *= 1.0 - seam * 0.44;
  } else if (uMatType < 1.5) {
    // Honed charcoal volcanic basalt hydraulic sluice piers with crisp mineral pores & subtle chisel courses
    float seam = 0.0;
    float g = stoneGrain(stUv, uTileSize, seam);
    float specVar = _sfFbm(stUv * 2.2);
    albedo *= clamp(g * 1.06, 0.30, 1.18);
    N = perturbNormal2(N, stUv, 3.6, 0.068);
    rough = clamp(0.42 + (1.0 - specVar) * 0.28 + seam * 0.24, 0.24, 0.90);
    f0 = 0.055;
    ao *= 1.0 - seam * 0.48;
  } else if (uMatType < 2.5) {
    // Smooth sunlit Mediterranean/Japanese lime-plaster courtyard frieze wall
    float plaster = _sfFbm(stUv * 0.65) * 0.62 + paperGrain(stUv * 0.55) * 0.38;
    float trowel = _sfNoise(vec2(stUv.x * 2.8, stUv.y * 1.1 + plaster * 1.8));
    albedo *= clamp(0.84 + (plaster - 0.5) * 0.18 + (trowel - 0.5) * 0.08, 0.65, 1.06);
    N = perturbNormal2(N, stUv, 1.6, 0.026);
    rough = 0.84;
  } else if (uMatType < 3.5) {
    // Weathered dark architectural cedar pergola rafters
    float wood = _sfFbm(vec2(stUv.x * 0.9, stUv.y * 7.5 + _sfNoise(stUv * 1.8)));
    albedo *= 0.68 + wood * 0.48;
    rough = 0.72;
  } else {
    // Machined brushed-bronze vertical sluice weir gates catching sparkling turquoise water bounce
    float brush = (_sfNoise(vec2(stUv.x * 24.0, stUv.y * 4.5)) - 0.5) * 0.18;
    float rib = smoothstep(0.88, 0.98, abs(sin(vWorldPos.y * 9.5)));
    albedo *= (0.88 + brush) * (1.0 - rib * 0.25);
    rough = 0.24;
    f0 = 0.56;
  }

  // Glossy wet waterline capillary darkening & emerald moss whisper at pool edges (y = 0..0.44 m)
  if (uMatType < 1.6 || uMatType > 3.8) {
    float wet = 1.0 - smoothstep(0.0, 0.44, vWorldPos.y);
    float moss = (1.0 - smoothstep(0.0, 0.20, vWorldPos.y)) * smoothstep(0.42, 0.78, _sfFbm(vWorldPos.xz * 2.6 + vWorldPos.y * 4.0)) * step(uMatType, 1.6);
    albedo *= mix(1.0, 0.34, wet * 0.90);
    albedo = mix(albedo, toLin(vec3(0.08, 0.21, 0.14)), moss * 0.55);
    rough = mix(rough, 0.08, wet);
    f0 = mix(f0, 0.14, wet);
  }

  float hAo = mix(0.44, 1.0, smoothstep(-0.02, 1.6, vWorldPos.y));
  ao *= hAo;

  float slopeBias = max(0.0011 * (1.0 - max(dot(N, L), 0.0)), 0.00045);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, slopeBias, 2.1);
  // Prevent cast pergola/wall shadows from crushing the shaded dark slate-teal upper north frieze or sluice piers into dead #020202
  float isNorthFrieze = (uMatType > 1.8 && uMatType < 2.2 && vWorldPos.z < -11.5 && vWorldPos.y > 4.2) ? 1.0 : 0.0;
  float effShadow = mix(shadow, max(shadow, 0.78), isNorthFrieze);
  if (uMatType > 0.6 && uMatType < 1.5) effShadow = max(shadow, 0.34);

  vec3 skyCol = toLin(vec3(0.62, 0.70, 0.82)) * 0.52;
  vec3 warmStoneBounce = mix(toLin(vec3(0.76, 0.70, 0.60)) * 0.44, toLin(vec3(0.28, 0.64, 0.62)) * 0.36, (1.0 - smoothstep(0.0, 1.15, vWorldPos.y)) * 0.65);
  vec3 col = hemiBounceLight(
    N, L, V, albedo,
    uSunCol, skyCol, warmStoneBounce,
    rough, f0, ao, 0.0, vec3(0.0), effShadow
  );
  // Rich warm sunlit cedar pergola timber grain & bevel edge lift
  if (uMatType > 2.6 && uMatType < 3.5) {
    float grainFine = 0.72 + 0.56 * _sfFbm(vec2(vWorldPos.x * 3.8 + vWorldPos.z * 3.8, vWorldPos.y * 14.0));
    float plankStreak = 0.86 + 0.28 * sin(vWorldPos.x * 26.0 + vWorldPos.z * 18.0 + grainFine * 4.0);
    col += toLin(vec3(0.28, 0.175, 0.095)) * grainFine * plankStreak * 0.96;
  }
  // Lift shadowed north slate frieze corner uniformly so no dead black diagonal triangle slices beside the west limestone wall
  if (isNorthFrieze > 0.5) {
    col = max(col, toLin(vec3(0.095, 0.165, 0.195)) * (0.90 + 0.18 * _sfFbm(vWorldPos.xy * 0.52)));
  }
  // Subtle recessed sandstone block relief bounce across sluice pier fronts
  if (uMatType > 0.6 && uMatType < 1.5) {
    float wetBase = 1.0 - smoothstep(0.0, 0.38, vWorldPos.y);
    col += albedo * toLin(vec3(0.36, 0.38, 0.40)) * 0.52 * mix(1.0, 0.45, wetBase);
  }

  // Delicate capillary glint strictly hugging wet rim (y <= 0.36m); zero pasted caustic streaks smearing up dry masonry piers or curbs
  if (uMatType < 1.6 && absN.y < 0.45 && vWorldPos.y > 0.02 && vWorldPos.y < 0.36) {
    float fade = (1.0 - smoothstep(0.08, 0.34, vWorldPos.y)) * smoothstep(0.02, 0.09, vWorldPos.y);
    float c = 0.5 + 0.5 * sin(vWorldPos.z * 5.4 + uTime * 2.1) * cos(vWorldPos.x * 4.8 - uTime * 1.7);
    col += vec3(0.32, 0.72, 0.72) * albedo * c * fade * 0.24;
  }

  // Refined architectural limestone ashlar & stucco paneling on tall cloister walls (uMatType == 2)
  if (uMatType > 1.8 && uMatType < 2.2) {
    float wash = _sfFbm(vWorldPos.xz * 0.48 + vWorldPos.y * 0.52);
    float bayX = fract((vWorldPos.x + 12.4) / 3.8);
    float panelX = smoothstep(0.08, 0.11, bayX) * (1.0 - smoothstep(0.89, 0.92, bayX));
    float panelY = smoothstep(4.65, 4.78, vWorldPos.y) * (1.0 - smoothstep(8.2, 8.35, vWorldPos.y));
    float trimLine = (panelX * panelY) * (1.0 - smoothstep(0.11, 0.135, bayX) * (1.0 - smoothstep(0.865, 0.89, bayX)) * smoothstep(4.78, 4.88, vWorldPos.y) * (1.0 - smoothstep(8.08, 8.2, vWorldPos.y)));
    float eaveAO = smoothstep(4.15, 5.25, vWorldPos.y);
    float topGrad = mix(0.84, 1.12, smoothstep(4.2, 9.6, vWorldPos.y));
    if (vWorldPos.y > 4.2 && vWorldPos.z < -11.5) {
      col *= mix(0.68, 1.0, eaveAO) * topGrad * (0.86 + wash * 0.28);
      col *= 1.0 - trimLine * 0.26;
    } else if (vWorldPos.z < -11.4 && vWorldPos.y <= 3.9) {
      // Recessed warm lantern-lit cloister loggia wall with arched plaster blind-niches & gentle vertical sconce glow
      float nicheX = abs(bayX - 0.5) * 2.0;
      float archDist = length(vec2(nicheX, (vWorldPos.y - 2.38) / 0.72));
      float inRect = (1.0 - smoothstep(0.56, 0.62, nicheX)) * smoothstep(0.82, 0.90, vWorldPos.y) * step(vWorldPos.y, 2.38);
      float inArch = (1.0 - smoothstep(0.56, 0.62, archDist)) * step(2.38, vWorldPos.y);
      float inNiche = max(inRect, inArch);
      float lanternGlow = exp(-(nicheX * nicheX * 4.5 + pow(vWorldPos.y - 2.15, 2.0) * 1.45)) * inNiche;
      col *= 1.0 - inNiche * 0.24;
      col += toLin(vec3(0.76, 0.71, 0.62)) * (0.20 + 0.22 * (1.0 - vWorldPos.y / 4.0)) * (0.86 + wash * 0.26);
      col += vec3(1.12, 0.68, 0.28) * lanternGlow * 0.34;
    } else if (vWorldPos.x < -14.0) {
      // Warm hand-laid sunlit Mediterranean limestone ashlar blocks on the western wing wall (replaces flat blank cyan wall)
      float wSeam = 0.0;
      float wStone = stoneGrain(vec2(vWorldPos.z, vWorldPos.y), vec2(2.2, 0.92), wSeam);
      vec3 warmLimestone = toLin(mix(vec3(0.76, 0.70, 0.60), vec3(0.89, 0.83, 0.72), wash)) * clamp(wStone, 0.72, 1.08) * (1.0 - wSeam * 0.22);
      col = warmLimestone * (toLin(vec3(0.56, 0.62, 0.70)) * 0.52 + uSunCol * 0.26 * shadow);
    }
  }

  // Slight bronze specular sheen when uMatType == 4
  if (uMatType > 3.8) {
    vec3 H = normalize(L + V);
    col += albedo * pow(max(dot(N, H), 0.0), 48.0) * uSunCol * 2.8 * shadow;
  }

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Crisp recessed honed-limestone sluice lintel plaque bearing inlaid dark-bronze `数据` / `代码` / `协议`
const GATE_PLAQUE_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
out vec4 o;

uniform sampler2D tLabel;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform float uOpen;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  float g = paperGrain(vWorldPos.xy * 1.8);
  vec2 px = vec2(1.0) / vec2(textureSize(tLabel, 0)) * 2.2;
  float aC = texture(tLabel, vUv).a;
  float aDrop = texture(tLabel, clamp(vUv + vec2(-px.x * 2.5, px.y * 2.5), 0.0, 1.0)).a;
  float ink = smoothstep(0.28, 0.72, aC);

  float bEdge = 1.0 - smoothstep(0.015, 0.032, min(min(vUv.x, 1.0 - vUv.x) * 2.0, min(vUv.y, 1.0 - vUv.y)));
  vec3 cream = toLin(vec3(0.95, 0.91, 0.84)) * mix(0.84 + g * 0.20, 0.95, ink);
  vec3 darkInk = mix(toLin(vec3(0.22, 0.25, 0.27)), toLin(vec3(0.05, 0.14, 0.16)), uOpen);
  vec3 bronzeRim = toLin(vec3(0.62, 0.45, 0.22));
  vec3 albedo = mix(cream, bronzeRim, bEdge * 0.9);
  albedo = mix(albedo, darkInk, ink);

  float ao = clamp(1.0 - aDrop * (1.0 - ink) * 0.62, 0.22, 1.0);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.0);
  vec3 skyCol = toLin(vec3(0.76, 0.80, 0.86)) * 0.72;
  vec3 bounceCol = toLin(vec3(0.82, 0.76, 0.64)) * 0.58;
  vec3 col = hemiBounceLight(N, L, V, albedo, uSunCol * 0.85, skyCol, bounceCol, mix(0.52, 0.22, ink), mix(0.05, 0.42, ink), ao, 0.0, vec3(0.0), max(shadow, 0.42));
  // Gentle even daylight boost on the carved limestone face so all three engraved bronze plaques ('数据'/'代码'/'协议') read equally crisply
  col += albedo * toLin(vec3(0.62, 0.58, 0.52)) * 0.32 * (1.0 - ink * 0.85);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Shared 3-slit coherent wave height field (vertex displacement + crisp analytic fragment normals + live floor caustics!)
const WAVE_FIELD_GLSL = `
float evalWaveHeight(vec2 xz, float t, vec3 gates) {
  float bx = -2.2;
  // Smooth incoming coherent plane waves entering from the western supply channel (x < bx)
  float planeIn = sin(xz.x * 3.1 - t * 3.8) * 0.088 + sin(xz.x * 6.2 - t * 7.6) * 0.016;
  float crossRip = sin(xz.y * 1.8 + t * 1.4) * 0.012;
  float leftMask = 1.0 - smoothstep(bx - 0.55, bx + 0.15, xz.x);

  // Three physical circular Huygens-Fresnel diffracting wave trains radiating past gates z = -3.8, 0.0, +3.8
  float zSlit[3];
  zSlit[0] = -3.85;
  zSlit[1] =  0.0;
  zSlit[2] =  3.85;
  float gArr[3];
  gArr[0] = gates.x;
  gArr[1] = gates.y;
  gArr[2] = gates.z;

  float diffSum = 0.0;
  float dx = max(0.0, xz.x - bx);
  for (int i = 0; i < 3; i++) {
    vec2 d = xz - vec2(bx - 0.12, zSlit[i]);
    float r = length(d) + 0.35;
    float reach = mix(0.05, 19.5, gArr[i]);
    float front = 1.0 - smoothstep(max(0.0, reach - 2.6), reach + 0.6, r);
    float spread = 0.42 + 0.58 * clamp(dx / r, 0.0, 1.0);
    float atten = 1.0 / sqrt(0.55 + r * 0.28);
    float w = sin(r * 4.05 - t * 4.15) + 0.20 * sin(r * 8.10 - t * 8.30 + 0.45);
    diffSum += w * atten * spread * front * smoothstep(0.0, 0.22, gArr[i]);
  }
  float rightMask = smoothstep(bx - 0.15, bx + 0.65, xz.x);
  return (planeIn * 0.42 + crossRip * 0.55) * leftMask + diffSum * 0.048 * rightMask;
}
`;

const WATER_VERT =
  "precision highp float;\n" +
  `in vec3 position;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uSunMatrix;
uniform float uTime;
uniform vec3 uGates;
out vec3 vWorldPos;
out vec4 vShadowCoord;
out vec4 vClipPos;
` +
  WAVE_FIELD_GLSL +
  `
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += evalWaveHeight(wp.xz, uTime, uGates);
  vWorldPos = wp.xyz;
  vShadowCoord = uSunMatrix * vec4(wp.xyz, 1.0);
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

const WATER_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec4 vShadowCoord;
in vec4 vClipPos;
out vec4 o;

uniform sampler2D tRefl;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uGates;
uniform float uTime;
` +
  WAVE_FIELD_GLSL +
  `
void main() {
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  float e = 0.045;
  float h0 = evalWaveHeight(vWorldPos.xz, uTime, uGates);
  float hx = evalWaveHeight(vWorldPos.xz + vec2(e, 0.0), uTime, uGates);
  float hz = evalWaveHeight(vWorldPos.xz + vec2(0.0, e), uTime, uGates);
  vec2 waveGrad = vec2(hx - h0, hz - h0) / e;
  // Add crisp micro-capillary surface ripple shimmer so wave troughs feel genuinely wet & fluid
  float microX = (_sfNoise(vWorldPos.xz * 5.2 + vec2(uTime * 1.1, -uTime * 0.6)) - 0.5) * 0.055;
  float microZ = (_sfNoise(vWorldPos.xz * 5.2 + vec2(-uTime * 0.8, uTime * 0.9) + 7.1) - 0.5) * 0.055;
  // Add finer crisp capillary micro-ripple breakup so sunlight breaks into sparkling liquid ribbons instead of flat white mirror diamonds
  vec2 cap = waterRipples(vWorldPos.xz * 2.45, uTime * 1.05) * 0.72 + waterRipples(vWorldPos.xz * 5.8 - 2.3, uTime * 1.45) * 0.34;
  vec3 N = normalize(vec3(-(waveGrad.x * 0.94 + cap.x), 1.0, -(waveGrad.y * 0.94 + cap.y)));

  // Refracted crystal-clear submerged warm honed-travertine flagstones beneath deep emerald-sapphire optical water
  float poolDepth = 1.04 + h0 * 0.95;
  vec2 refrUv = vWorldPos.xz - N.xz * poolDepth * 0.48;
  vec2 tCell = fract(refrUv * 0.72);
  float grout = 1.0 - smoothstep(0.012, 0.036, min(min(tCell.x, 1.0 - tCell.x), min(tCell.y, 1.0 - tCell.y)));
  float tileVar = 0.87 + 0.22 * _sfHash(floor(refrUv * 0.72));
  float grain = 0.93 + 0.14 * _sfFbm(refrUv * 3.2);
  vec3 bedStone = toLin(vec3(0.66, 0.74, 0.69)) * tileVar * grain * (1.0 - grout * 0.34);

  // Delicate razor-crisp sunlight-focused interference floor caustics tracing constructive Huygens arcs clearly across submerged stone
  float ec = 0.095;
  float lap = clamp(-(evalWaveHeight(vWorldPos.xz + vec2(ec, 0.0), uTime, uGates)
                    + evalWaveHeight(vWorldPos.xz - vec2(ec, 0.0), uTime, uGates)
                    + evalWaveHeight(vWorldPos.xz + vec2(0.0, ec), uTime, uGates)
                    + evalWaveHeight(vWorldPos.xz - vec2(0.0, ec), uTime, uGates) - 4.0 * h0) / (ec * ec) * 0.96, 0.0, 2.6);
  float causticArc = pow(smoothstep(0.06, 2.25, lap), 1.45) * 1.12;
  float cA = _sfNoise(refrUv * 3.8 + vec2(uTime * 0.45, -uTime * 0.30));
  float cB = _sfNoise(refrUv * 4.7 - vec2(uTime * 0.35, uTime * 0.42));
  float causticNet = pow(clamp(1.0 - abs(cA - cB) * 6.2, 0.0, 1.0), 3.4) * 0.38;

  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.0);
  float shWater = mix(0.22, 1.0, shadow);
  // Real Beer-Lambert clear Mediterranean pool water absorption keeping rich emerald clarity without clipped white caustic blobs
  float crestMask = smoothstep(-0.045, 0.068, h0);
  vec3 sigma = vec3(1.58, 0.44, 0.36);
  vec3 transmittance = exp(-sigma * (poolDepth * 1.16));
  vec3 bedLit = bedStone * (toLin(vec3(0.16, 0.36, 0.44)) * 0.48 + uSunCol * 0.32 * shWater);
  bedLit += vec3(0.72, 1.32, 1.18) * min(causticArc + causticNet, 1.35) * shadow;
  vec3 deepScatter = toLin(vec3(0.008, 0.095, 0.135)) * (0.38 + 0.62 * shWater);
  vec3 refrCol = mix(deepScatter, bedLit * transmittance, 0.88);
  refrCol += toLin(vec3(0.03, 0.34, 0.36)) * pow(crestMask, 2.0) * shadow * 0.16;

  // SHARP real GPU planar mirror reflection showing warm sunlit arcade arches, scholar & bronze sluice gates softly knee-compressed below highlight clip
  vec2 sUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 rBase = vec2(sUv.x, 1.0 - sUv.y) + vec2(N.x * 0.042, N.z * 0.064);
  vec2 tap = vec2(0.0016, 0.0024);
  vec3 rawRefl = (
    texture(tRefl, clamp(rBase, 0.004, 0.996)).rgb * 0.50 +
    texture(tRefl, clamp(rBase + tap, 0.004, 0.996)).rgb * 0.25 +
    texture(tRefl, clamp(rBase - tap, 0.004, 0.996)).rgb * 0.25
  );
  vec3 softRefl = rawRefl / (vec3(1.0) + rawRefl * 0.95);
  vec3 skyTint = toLin(vec3(0.20, 0.46, 0.66));
  vec3 reflCol = mix(max(softRefl, deepScatter * 0.45), skyTint, 0.08);

  // Authentic Schlick water Fresnel showing clear vertical reflected limestone piers & shadowed arch interiors gliding across interference rings
  float fres = clamp(0.14 + 0.78 * pow(1.0 - max(dot(N, V), 0.03), 2.5), 0.14, 0.88);
  vec3 H = normalize(L + V);
  // High-frequency anisotropic wave-facet glint modulation prevents flat clipped white diamond ovals where H ~ (0,1,0) on wave crests
  float glintTex = smoothstep(0.56, 0.92, _sfNoise(vWorldPos.xz * 14.5 + N.xz * 6.5 + vec2(uTime * 1.8, -uTime * 1.2)));
  float glintFine = smoothstep(0.68, 0.96, _sfNoise(vWorldPos.xz * 31.0 - N.xz * 9.0 - vec2(uTime * 2.4, uTime * 1.9)));
  float sunSlope = pow(max(dot(N, H), 0.0), 120.0);
  float specPin = (pow(max(dot(N, H), 0.0), 420.0) * glintTex * 1.45 + sunSlope * glintFine * 1.85);
  vec3 glitter = min(uSunCol * specPin * 0.42, vec3(0.92, 0.88, 0.78)) * shadow;

  // Crisp subtle white sunlit meniscus foaming where waves slap the basalt barrier & pool wall rim
  float dBarrier = abs(vWorldPos.x + 2.2);
  float inPier = 1.0 - (smoothstep(0.68, 0.90, abs(vWorldPos.z + 3.85)) * 0.0);
  float edgeFoam = (1.0 - smoothstep(0.32, 0.56, dBarrier)) * (0.35 + 0.65 * crestMask) * step(0.85, min(min(abs(vWorldPos.z + 3.85), abs(vWorldPos.z)), abs(vWorldPos.z - 3.85)));
  float borderFoam = 1.0 - smoothstep(0.0, 0.28, min(7.15 - abs(vWorldPos.z), 12.6 - abs(vWorldPos.x - 1.2)));
  float foam = clamp((edgeFoam + borderFoam * 0.65) * 0.36 * inPier, 0.0, 0.55);

  vec3 col = mix(refrCol, reflCol, fres * 0.84) + glitter + vec3(1.18, 1.24, 1.22) * foam * (0.45 + 0.55 * shadow);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const LEAF_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
in mat4 instanceMatrix;
in vec3 instanceColor;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uSunMatrix;
uniform float uTime;
out vec3 vWorldPos;
out vec3 vWorldN;
out vec2 vUv;
out vec4 vShadowCoord;
out vec3 vTint;
void main() {
  mat4 wm = modelMatrix * instanceMatrix;
  vec3 lp = position;
  float sd = wm[3].x * 1.9 + wm[3].z * 2.1;
  lp.x += sin(uTime * 1.55 + sd) * 0.038 * uv.y;
  vec4 wp = wm * vec4(lp, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mix(normalize(mat3(wm) * normal), vec3(0.0, 1.0, 0.0), 0.42));
  vUv = uv;
  vTint = instanceColor;
  vShadowCoord = uSunMatrix * vec4(wp.xyz + vWorldN * 0.06, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const LEAF_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec3 vTint;
out vec4 o;
uniform sampler2D tSprig;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec4 tx = texture(tSprig, vUv);
  if (tx.a < 0.44) discard;
  vec3 N = normalize(gl_FrontFacing ? vWorldN : -vWorldN);
  float wrap = clamp(dot(N, normalize(uSunDir)) * 0.58 + 0.44, 0.0, 1.0);
  vec3 deep = toLin(vec3(0.06, 0.14, 0.09));
  vec3 silverOlive = toLin(vec3(0.28, 0.39, 0.23));
  vec3 base = mix(deep, silverOlive, smoothstep(0.18, 0.88, tx.r)) * vTint;
  vec3 col = base * (toLin(vec3(0.32, 0.56, 0.78)) * 0.55 + uSunCol * 0.42 * wrap);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

function createOliveSprigTexture(ctx) {
  const r = prng(4402);
  return ctx.createSurfaceTexture({
    width: 512,
    height: 512,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 4,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.52;
      c2d.strokeStyle = "rgba(58,52,38,0.9)";
      c2d.lineWidth = 4;
      for (let b = 0; b < 6; b++) {
        const a = -Math.PI * 0.5 + (b - 2.5) * 0.42;
        c2d.beginPath();
        c2d.moveTo(cx, cy + 120);
        c2d.lineTo(cx + Math.cos(a) * 165, cy + Math.sin(a) * 165);
        c2d.stroke();
      }
      for (let i = 0; i < 160; i++) {
        const ring = Math.pow(r(), 0.65);
        const ang = r() * Math.PI * 2;
        const lx = cx + Math.cos(ang) * 190 * ring;
        const ly = cy + Math.sin(ang) * 190 * ring;
        const len = lerp(36, 18, ring) * (0.8 + r() * 0.45);
        const wid = len * 0.29;
        const tone = Math.round(clamp(lerp(60, 248, ring * 0.72 + (1 - ly / height) * 0.3), 30, 255));
        c2d.save();
        c2d.translate(lx, ly);
        c2d.rotate(ang + (r() - 0.5) * 0.9);
        c2d.fillStyle = `rgb(${tone}, ${tone}, 90)`;
        c2d.beginPath();
        c2d.moveTo(-len * 0.5, 0);
        c2d.quadraticCurveTo(0, -wid, len * 0.5, 0);
        c2d.quadraticCurveTo(0, wid, -len * 0.5, 0);
        c2d.closePath();
        c2d.fill();
        c2d.restore();
      }
    },
  });
}

function createCrossCardGeo() {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i < 3; i++) {
    const a = (i - 1) * 1.08;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const b = i * 4;
    for (const [x, y, z, u, v] of [
      [-0.58 * c, -0.58, -0.58 * s, 0, 0],
      [ 0.58 * c, -0.58,  0.58 * s, 1, 0],
      [ 0.58 * c,  0.58,  0.58 * s, 1, 1],
      [-0.58 * c,  0.58, -0.58 * s, 0, 1],
    ]) {
      pos.push(x, y, z);
      norm.push(-s, 0.4, c);
      uv.push(u, v);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function createGatePlaqueTexture(ctx, text) {
  return ctx.createSurfaceTexture({
    width: 1024,
    height: 512,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 16,
    draw(c2d, { width, height, drawEngravedText }) {
      c2d.clearRect(0, 0, width, height);
      drawEngravedText(c2d, {
        text,
        x: width * 0.5,
        y: height * 0.52,
        font: "900 228px 'Noto Serif SC', 'Songti SC', 'STSong', serif",
        color: "#ffffff",
        tracking: 28,
        bevelColor: null,
        depthColor: null,
      });
    },
  });
}

export const s02Slits = {
  id: "slits",
  title: "Three Coherent Apertures",
  enterWith: "glass-peel",
  hud: false,
  beats: [
    { dur: 3.0, delay: 0.2, hold: 1.6, page: "02" },
    { dur: 4.6, delay: 0.2, hold: 4.2, page: "02A" },
  ],
  notes: [
    "仅有论文结论像被堤坝截断的孤波。当数据、代码与实验协议三道青铜闸门依次升起，原本被隔离的研究便汇入同一片公共水庭。",
    "独立团队的验证彼此叠加、干涉相长——错误在波谷中自动抵消，真知在明亮的焦散波峰上清晰显影。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };
    const rand = prng(202602);

    const stage = ctx.stage({
      fov: 34,
      near: 0.3,
      far: 160,
      ibl: "void",
      shadows: false,
      depthTexture: false,
      samples: 4,
      aa: "fxaa",
    });

    const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
    const reflRt = ctx.gfx.target({ scale: 0.5, depth: true, samples: 0, type: THREE.HalfFloatType });
    const depthOverrideMat = track(new THREE.MeshDepthMaterial());
    const reflCam = new THREE.PerspectiveCamera(34, ctx.gfx.aspect || 16 / 9, 0.3, 160);
    const sunCam = new THREE.OrthographicCamera(-20, 20, 18, -18, 2, 70);
    const sunMatrix = new THREE.Matrix4();

    // Crisp bright morning raking sunlight throwing crisp diagonal cedar pergola stripes across courtyard & basin
    const sunDir = new THREE.Vector3(-0.62, 0.58, 0.52).normalize();

    const shared = {
      tShadow: { value: shadowRt.depthTexture },
      tRefl: { value: reflRt.texture },
      uSunMatrix: { value: sunMatrix },
      uSunDir: { value: sunDir.clone() },
      uCamPos: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3(5.2, 4.35, 3.05) },
      uGates: { value: new THREE.Vector3(0.45, 0.15, 0.0) },
      uClipY: { value: 0.0 },
      uTime: { value: 0.0 },
    };

    const skyPass = track(
      ctx.gfx.pass(SKY_FRAG, {
        uSunDir: shared.uSunDir,
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
      })
    );

    const makeCourtMat = (hex, matType, rough, tile = [2.0, 1.0], instanced = false) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: COURT_FRAG,
          defines: instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uTileSize: { value: new THREE.Vector2(tile[0], tile[1]) },
            uRough: { value: rough },
            uMatType: { value: matType },
            uClipY: shared.uClipY,
            uTime: shared.uTime,
          },
        })
      );

    const travertineMat = makeCourtMat(0xf0e8da, 0, 0.70, [1.8, 1.8]);
    const basaltMat = makeCourtMat(0x7c7871, 1, 0.58, [1.55, 0.68]); // warm dove-grey architectural sandstone piers
    const plasterMat = makeCourtMat(0xede6d9, 2, 0.84, [2.0, 2.0]);
    const deepFriezeMat = makeCourtMat(0x1f3542, 2, 0.86, [2.0, 2.0]); // shaded calm architectural slate-teal backdrop wall for title
    const cedarMat = makeCourtMat(0x3a2618, 3, 0.74, [1.5, 1.5]);
    const cedarInstMat = makeCourtMat(0x3d2819, 3, 0.74, [1.5, 1.5], true);
    const bronzeMat = makeCourtMat(0x9a7842, 4, 0.30, [1.0, 1.0]);

    const waterMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        uniforms: {
          tRefl: shared.tRefl,
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uGates: shared.uGates,
          uTime: shared.uTime,
        },
      })
    );

    const solidGroup = new THREE.Group();
    stage.add(solidGroup);
    const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
    const addBox = (parent, mat, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(unitBox, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };

    // 1. Wide sunlit pale-travertine courtyard coping walkways framing all four sides of the sunken wave basin
    addBox(solidGroup, travertineMat, 32, 0.9, 5.2, 1.2, 0.12, -9.8);  // north promenade
    addBox(solidGroup, travertineMat, 32, 0.9, 5.2, 1.2, 0.12,  9.8);  // south foreground coping
    addBox(solidGroup, travertineMat, 6.0, 0.9, 25, -14.2, 0.12, 0.0); // west terrace
    addBox(solidGroup, travertineMat, 6.4, 0.9, 25,  17.0, 0.12, 0.0); // east terrace
    // Precision bronze datum lip trimming the inner rim of the reflecting wave court
    addBox(solidGroup, bronzeMat, 25.4, 0.07, 0.14, 1.2, 0.59, -7.22);
    addBox(solidGroup, bronzeMat, 25.4, 0.07, 0.14, 1.2, 0.59,  7.22);

    // 2. North & West architectural cloister enclosure walls — tall quiet deep-slate upper frieze sits cleanly behind headline!
    addBox(solidGroup, deepFriezeMat, 40, 13.0, 0.8, 2.0, 6.2, -12.4);
    addBox(solidGroup, plasterMat, 36.0, 3.3, 0.5, 1.5, 2.05, -11.95);
    addBox(solidGroup, travertineMat, 36.0, 0.28, 0.22, 1.5, 0.66, -11.68); // interior dado wainscot plinth
    const archLimestoneMat = makeCourtMat(0xded6c7, 2, 0.62, [4.0, 4.0]); // smooth carved limestone archivolt (zero diagonal ashlar-mortar stipple along curve!)
    for (let i = 0; i < 8; i++) {
      const px = lerp(-12.4, 14.2, i / 7);
      addBox(solidGroup, travertineMat, 0.66, 3.1, 0.88, px, 2.05, -10.85);
      addBox(solidGroup, travertineMat, 0.82, 0.22, 1.04, px, 0.68, -10.85); // stepped column plinth base
      addBox(solidGroup, travertineMat, 0.84, 0.20, 1.06, px, 3.48, -10.85); // carved Tuscan abacus capital
      addBox(solidGroup, bronzeMat, 0.74, 0.08, 0.96, px, 0.58, -10.85);
      addBox(solidGroup, bronzeMat, 0.74, 0.08, 0.96, px, 3.60, -10.85);
      addBox(solidGroup, travertineMat, 0.42, 3.1, 0.28, px, 2.05, -11.72);
      // Graceful carved stone spandrel brackets & brass bracket lantern centered in every cloister arcade bay
      if (i < 7) {
        const nextX = lerp(-12.4, 14.2, (i + 1) / 7);
        const midX = (px + nextX) * 0.5;
        const archHalf = (nextX - px) * 0.5 - 0.24;
        const archMold = new THREE.Mesh(track(new THREE.TorusGeometry(archHalf - 0.02, 0.16, 16, 44, Math.PI)), archLimestoneMat);
        archMold.position.set(midX, 2.52, -10.68); // seated cleanly proud of columns (z=-10.85) & rear wall with zero coplanar z-fighting stipple
        archMold.scale.set(1.0, 0.56, 0.72);
        solidGroup.add(archMold);
        // Hanging antique dark-bronze cloister lantern casting subtle reflected dot in the wave court
        addBox(solidGroup, bronzeMat, 0.04, 0.72, 0.04, midX, 3.18, -11.35);
        addBox(solidGroup, bronzeMat, 0.24, 0.34, 0.24, midX, 2.68, -11.35);
      }
    }
    // Single quiet sculpted scholar standing on the sunlit north travertine promenade gazing into the converging interference crests
    const scholarMat = makeCourtMat(0x2d3238, 3, 0.72, [1, 1]);
    const scholar = createScholarFigure(scholarMat, disposables, { height: 1.72, gazePitch: 0.24, armRaise: 0.0 });
    scholar.position.set(5.6, 0.57, -8.55);
    scholar.rotation.y = Math.PI - 0.42;
    solidGroup.add(scholar);
    addBox(solidGroup, travertineMat, 36, 0.46, 2.0, 1.5, 3.84, -11.35);
    addBox(solidGroup, cedarMat, 36, 0.22, 2.25, 1.5, 4.16, -11.25);
    addBox(solidGroup, bronzeMat, 36, 0.06, 2.34, 1.5, 4.30, -11.20); // crisp upper bronze cornice molding line

    // Sunlit warm cream-limestone western wing wall extended generously past north corner + carved corner pilaster closing any diagonal void seam
    addBox(solidGroup, plasterMat, 1.2, 13.8, 34, -14.8, 6.4, -1.0);
    addBox(solidGroup, travertineMat, 1.35, 13.8, 1.35, -14.1, 6.4, -11.95);
    addBox(solidGroup, travertineMat, 1.3, 0.45, 34, -14.4, 9.6, -1.0);

    // 3. Overhead dark cedar pergola rafters casting iconic rhythmic diagonal morning sunlight stripes across the western wave pool
    const dummy = new THREE.Object3D();
    const rafterMats = [];
    for (let i = 0; i < 13; i++) {
      const rz = lerp(-10.2, 9.8, i / 12);
      dummy.position.set(-10.4, 5.88, rz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(9.4, 0.26, 0.22);
      dummy.updateMatrix();
      rafterMats.push(dummy.matrix.clone());
    }
    const rafterInst = new THREE.InstancedMesh(unitBox, cedarInstMat, rafterMats.length);
    rafterMats.forEach((m, i) => rafterInst.setMatrixAt(i, m));
    rafterInst.instanceMatrix.needsUpdate = true;
    solidGroup.add(rafterInst);
    addBox(solidGroup, cedarMat, 0.34, 0.38, 22, -5.9, 5.62, 0.0);
    addBox(solidGroup, cedarMat, 0.28, 0.34, 22, -10.2, 5.62, 0.0);
    addBox(solidGroup, cedarMat, 0.36, 0.44, 22, -14.22, 5.60, 0.0); // wall ledger beam
    // Grounded dark-cedar pergola corner columns with travertine plinth bases & chamfered knee braces
    for (const pz of [-8.2, 8.2]) {
      addBox(solidGroup, cedarMat, 0.34, 5.12, 0.34, -5.9, 3.04, pz);
      addBox(solidGroup, travertineMat, 0.52, 0.36, 0.52, -5.9, 0.72, pz);
      addBox(solidGroup, bronzeMat, 0.42, 0.07, 0.42, -5.9, 5.44, pz);
      const brace = addBox(solidGroup, cedarMat, 1.15, 0.16, 0.18, -6.38, 5.12, pz);
      brace.rotation.z = 0.72;
    }

    // 4. Sculpted dark-basalt hydraulic three-aperture barrier wall + 3 animated rising brushed-bronze sluice weir gates
    const bx = -2.2;
    const pierSegments = [
      [-7.22, -4.68],
      [-3.02, -0.82],
      [ 0.82,  3.02],
      [ 4.68,  7.22],
    ];
    for (const [z0, z1] of pierSegments) {
      const cz = (z0 + z1) * 0.5;
      const len = z1 - z0;
      addBox(solidGroup, basaltMat, 0.94, 2.55, len, bx, 0.92, cz);
      addBox(solidGroup, bronzeMat, 0.98, 0.07, len + 0.04, bx, 1.56, cz); // riveted bronze hydraulic tie-strap band
      addBox(solidGroup, travertineMat, 1.08, 0.22, len + 0.12, bx, 2.28, cz);
      addBox(solidGroup, bronzeMat, 1.12, 0.07, len + 0.16, bx, 2.41, cz);
      // Chamfered bronze vertical gate guide channels only on interior edges bordering an actual aperture
      if (z0 > -7.0) addBox(solidGroup, bronzeMat, 0.16, 2.6, 0.12, bx, 1.25, z0 + 0.06);
      if (z1 <  7.0) addBox(solidGroup, bronzeMat, 0.16, 2.6, 0.12, bx, 1.25, z1 - 0.06);
    }

    // Overhead basalt & bronze portal lintels + crisp diegetic 1024×512 plaques reading left-to-right `数据` · `代码` · `协议`
    const slitZs = [-3.85, 0.0, 3.85];
    const slitLabels = ["协议", "代码", "数据"];
    const gateWeirs = [];
    const gateWheels = [];
    const gatePlaqueMats = [];
    for (let i = 0; i < 3; i++) {
      const sz = slitZs[i];
      // Twin slender bronze hoist screw rods crowned by spinning spoked horizontal sluice winch handwheels
      addBox(solidGroup, bronzeMat, 0.07, 1.65, 0.07, bx, 2.86, sz - 0.52);
      addBox(solidGroup, bronzeMat, 0.07, 1.65, 0.07, bx, 2.86, sz + 0.52);
      addBox(solidGroup, bronzeMat, 0.16, 0.12, 1.24, bx, 3.31, sz);
      const pair = [];
      for (const wz of [sz - 0.52, sz + 0.52]) {
        const wg = new THREE.Group();
        wg.position.set(bx, 3.68, wz);
        const wheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.032, 10, 24)), bronzeMat);
        wheel.rotation.x = Math.PI * 0.5;
        wg.add(wheel);
        addBox(wg, bronzeMat, 0.44, 0.035, 0.035, 0, 0, 0);
        addBox(wg, bronzeMat, 0.035, 0.035, 0.44, 0, 0, 0);
        solidGroup.add(wg);
        pair.push(wg);
      }
      gateWheels.push(pair);

      // Animated rising bronze sluice weir plate (drops down sealing gap -> hoists cleanly beneath bridge lintel!)
      const weir = addBox(solidGroup, bronzeMat, 0.14, 1.48, 1.62, bx, 0.45, sz);
      gateWeirs.push(weir);

      // Horizontal dark basalt gantry bridge framing each aperture
      addBox(solidGroup, basaltMat, 1.12, 0.96, 1.94, bx, 2.74, sz);
      addBox(solidGroup, bronzeMat, 1.16, 0.07, 2.00, bx, 3.25, sz);

      // Diegetic honed-limestone plaque angled squarely toward camera side (+X face of bridge lintel)
      const pTex = track(createGatePlaqueTexture(ctx, slitLabels[i]));
      const pMat = track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: GATE_PLAQUE_FRAG,
          uniforms: {
            tLabel: { value: pTex.tex },
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uOpen: { value: 1.0 },
            uClipY: shared.uClipY,
          },
        })
      );
      gatePlaqueMats.push(pMat);
      const pMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1.72, 0.80)), pMat);
      pMesh.position.set(bx + 0.575, 2.74, sz);
      pMesh.rotation.y = Math.PI * 0.5;
      solidGroup.add(pMesh);
    }

    // 5. Lush sunlit coastal olive tree with branching crooked boughs inside a raised travertine planter
    addBox(solidGroup, travertineMat, 3.1, 0.64, 2.6, -7.8, 0.86, -8.8);
    const trunk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.24, 2.5, 10)), cedarMat);
    trunk.position.set(-7.8, 2.28, -8.8);
    trunk.rotation.z = 0.09;
    solidGroup.add(trunk);
    for (const [bxO, byO, bzO, rx, rz, len] of [
      [-8.35, 3.55, -8.65, 0.18, 0.56, 1.65],
      [-7.22, 3.68, -8.92, -0.22, -0.52, 1.75],
      [-7.82, 3.78, -8.25, 0.48, 0.12, 1.45],
    ]) {
      const bough = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.11, len, 8)), cedarMat);
      bough.position.set(bxO, byO, bzO);
      bough.rotation.set(rx, 0, rz);
      solidGroup.add(bough);
    }

    const sprigTex = track(createOliveSprigTexture(ctx));
    const leafMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: LEAF_VERT,
        fragmentShader: LEAF_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          tSprig: { value: sprigTex.tex },
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uSunCol: shared.uSunCol,
          uClipY: shared.uClipY,
          uTime: shared.uTime,
        },
      })
    );
    const cardCount = 38;
    const leafInst = new THREE.InstancedMesh(track(createCrossCardGeo()), leafMat, cardCount);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < cardCount; i++) {
      const f = i / (cardCount - 1);
      const ang = i * 2.39996 + rand() * 0.5;
      const rr = Math.sqrt(f) * 1.95;
      dummy.position.set(-7.6 + Math.cos(ang) * rr, 3.6 + Math.sin((1 - f) * Math.PI * 0.6) * 1.35 + (rand() - 0.5) * 0.28, -8.8 + Math.sin(ang) * rr * 0.85);
      dummy.rotation.set((rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4);
      dummy.scale.setScalar(0.92 + rand() * 0.55);
      dummy.updateMatrix();
      leafInst.setMatrixAt(i, dummy.matrix);
      const sh = lerp(0.68, 1.24, 1 - f * 0.45);
      tmpCol.setRGB(sh, sh, sh * 0.95);
      leafInst.setColorAt(i, tmpCol);
    }
    leafInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceColor.needsUpdate = true;
    solidGroup.add(leafInst);

    // 6. High-resolution vertex-displaced three-aperture coherent interference water surface
    const waterGeo = track(new THREE.PlaneGeometry(25.2, 14.35, 160, 112));
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(1.2, 0.0, 0.0);
    stage.add(waterMesh);

    // 7. Bare, chrome-free editorial title nestled crisply over the deep cool shaded slate-teal upper-right cloister band
    const overlay = ctx.overlay();
    const headline = track(
      ctx.text("打开三道孔径。", {
        x: 1796,
        y: 84,
        align: "right",
        size: 80,
        font: "cjkSerif",
        color: "#fbfaf6",
        tracking: 0.02,
      })
    );
    const subtitle = track(
      ctx.text("干涉相长 · 共同验证", {
        x: 1790,
        y: 184,
        align: "right",
        size: 24,
        font: "textMed",
        color: "#cde9e6",
        tracking: 0.14,
      })
    );
    overlay.add(headline, subtitle);

    let curTarget = [1.0, 1.35, -0.8];
    const carryPts = [
      new THREE.Vector3(0.0, 0.0, -3.5),
      new THREE.Vector3(7.2, 0.0, -3.5),
      new THREE.Vector3(7.2, 0.0,  3.5),
      new THREE.Vector3(0.0, 0.0,  3.5),
    ];

    function updateSun() {
      sunCam.position.copy(shared.uSunDir.value).multiplyScalar(28);
      sunCam.lookAt(0, 1, 0);
      sunCam.updateMatrixWorld(true);
      sunCam.updateProjectionMatrix();
      sunMatrix.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    }
    updateSun();

    const gateFired = [false, false, false];

    return {
      carry: () => stage.projectBox(carryPts),
      enter() {
        gateFired.fill(false);
      },
      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 2.9, ease.io3);
        const p1 = cue(s, 1, 0.0, 4.3, ease.io3);
        const totalP = clamp(p0 * 0.48 + p1 * 0.52);
        const settle = 1 - cue(s, 1, 3.2, 1.2, ease.io3);
        shared.uTime.value = s.t * (0.45 + 0.55 * settle) + totalP * 3.8;

        // Full visible sequential hoisting of all three wooden/bronze sluice gates across B0 with dramatic wave release
        const gData = lerp(0.04, 1.0, cue(s, 0, 0.02, 1.55, ease.io3));
        const gCode = lerp(0.00, 1.0, cue(s, 0, 0.72, 1.75, ease.io3));
        const gProto = lerp(0.00, 1.0, cue(s, 0, 1.48, 1.95, ease.io3));
        const gVals = [gProto, gCode, gData];
        shared.uGates.value.set(gProto, gCode, gData);
        for (let i = 0; i < 3; i++) {
          gateWeirs[i].position.y = lerp(0.32, 2.08, gVals[i]);
          gateWheels[i][0].rotation.y = gVals[i] * Math.PI * 5.0;
          gateWheels[i][1].rotation.y = -gVals[i] * Math.PI * 5.0;
          gatePlaqueMats[i].uniforms.uOpen.value = gVals[i];
          if (gVals[i] > 0.35 && !gateFired[i]) {
            gateFired[i] = true;
            ctx.sfx("drip", { gain: 0.24, rate: 0.92 + i * 0.12 });
          }
        }

        // Crisp sweeping morning sunlight shift elongating pergola stripe reflections
        shared.uSunDir.value.set(lerp(-0.68, -0.54, totalP), lerp(0.54, 0.62, totalP), 0.52).normalize();
        updateSun();

        // Active progressive arc in B0 followed by deliberate low push-in gliding smoothly over the shimmering interference court in B1
        const camX = lerp(9.4, 13.8, ease.io3(p0)) + lerp(0.0, -2.4, ease.io3(p1));
        const camY = lerp(8.2, 9.4, ease.io3(p0)) + lerp(0.0, -1.65, ease.io3(p1));
        const camZ = lerp(13.2, 11.8, ease.io3(p0)) + lerp(0.0, -1.4, ease.io3(p1));
        curTarget = [lerp(-0.4, 0.85, ease.io3(totalP)), lerp(2.05, 2.35, ease.io3(totalP)), lerp(-0.6, -1.65, ease.io3(totalP))];
        const hf = handFloat(s.t, { ampX: 1.8, ampY: 1.4, speed: 0.56, weight: settle * (1 - qOut), seed: 2 });

        stage.look({
          x: camX,
          y: camY,
          z: camZ,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.26 * settle, 0.14 * settle],
          float: hf,
        });
        shared.uCamPos.value.copy(stage.cam.position);
        skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);

        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        headline.show(cue(s, 0, 0.05, 1.25, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.10, 1.20, ease.out3) * inGate, { style: "rise", by: "line", q: qText });
        ctx.audio.param("water", 0.32 * ((gProto + gCode + gData) / 3) * (1 - qOut), { hold: 0.1 });
      },

      render(out, s) {
        const prevWater = waterMesh.visible;
        const prevOverride = stage.scene.overrideMaterial;
        waterMesh.visible = false;
        stage.scene.overrideMaterial = depthOverrideMat;
        try {
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: true, clearDepth: true });
        } finally {
          stage.scene.overrideMaterial = prevOverride;
          waterMesh.visible = prevWater;
        }

        reflCam.fov = stage.cam.fov;
        reflCam.aspect = stage.cam.aspect;
        reflCam.position.set(stage.cam.position.x, -stage.cam.position.y, stage.cam.position.z);
        reflCam.up.set(0, 1, 0);
        reflCam.lookAt(curTarget[0], -curTarget[1], curTarget[2]);
        reflCam.updateProjectionMatrix();
        reflCam.updateMatrixWorld(true);

        shared.uClipY.value = 1.0;
        shared.uCamPos.value.copy(reflCam.position);
        skyPass.u.uInvProj.value.copy(reflCam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(reflCam.matrixWorld);
        waterMesh.visible = false;
        try {
          skyPass.render(reflRt);
          ctx.gfx.draw(stage.scene, reflCam, reflRt, { clear: false, clearDepth: true });
        } finally {
          waterMesh.visible = true;
          shared.uClipY.value = 0.0;
          shared.uCamPos.value.copy(stage.cam.position);
          skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
          skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        }

        stage.render(out, s, {
          bgPass: skyPass,
          post: {
            exposure: 1.05,
            bloom: 0.24,
            threshold: 0.96,
            radius: 0.80,
            halation: 0.32,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.18,
            saturation: 1.12,
            vignette: 0.18,
            grain: 0.013,
            aperture: 0.0,
          },
        });
        overlay.render(out);
      },

      dispose() {
        ctx.gfx.free(shadowRt);
        ctx.gfx.free(reflRt);
        stage.dispose();
        for (const d of disposables) {
          if (d && typeof d.dispose === "function") d.dispose();
        }
      },
    };
  },
};
