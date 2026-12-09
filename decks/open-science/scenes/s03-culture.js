/**
 * Scene 03 — `culture` ("在开放中自组织。" — Sunlit Kyoto / Terracotta Botanical Mineral Spring Basin)
 *
 * Multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Live GPU double-buffered Gray-Scott reaction-diffusion (`ctx.gfx.pingPong()`, 256×256)
 *            deterministically stepped from 17 asymmetric organic nuclei across the basin (420 -> 2200 steps)
 *  - Pass 2: Explicit 2048×2048 orthographic warm morning sun shadow map casting crisp shadows from the
 *            weathered bamboo `shishi-odoshi` spout, stone coping curb, natural river cobbles & overhanging maple boughs
 *  - Pass 3: Hardware 4× MSAA full-bleed enclosed terracotta-and-moss botanical courtyard (zero sky/void leak):
 *            warm sunlit hand-troweled ochre-terracotta plaster garden wall with mossy plinth, cedar coping eaves,
 *            and diagonal dappled maple-canopy shadow gobo; finely proportioned running-bond handmade terracotta &
 *            sandstone pavers laced with sunlit crevice moss; solid closed `LatheGeometry` double-stepped sunken
 *            travertine mineral basin rim; flush 2048×2048 inlaid brushed-bronze engraved meridian bezel
 *            (`VII SEEDS · EMERGENT ORDER · OPEN MORPHOGENESIS`); glistening sunken emerald-aquamarine spring pool
 *            filled with height-field bump-mapped coral-ivory embossed Turing mineral sinter ridges, expanding
 *            concentric bamboo-spout ripple rings, sparkling parabolic water stream & splash droplets; triaxially
 *            sculpted multi-tone river cobbles; gently curled 7-lobed autumn maple leaves resting on stone & drifting
 *            on water; and overhanging silhouetted & backlit autumn maple foliage cards framing the upper corners
 *  - Pass 4: `gfx.post()` (Bloom, warm Kodak-style film Halation, AgX, FXAA 3.11)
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

// Seed 17 organic varied-radius nucleation rings spanning ~70% of the basin for lush Pamukkale-like coral morphogenesis
const RD_INIT_FRAG = `
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float u = 1.0;
  float v = 0.0;

  vec3 seeds[17];
  seeds[0]  = vec3( 0.00,  0.02, 0.056);
  seeds[1]  = vec3(-0.24,  0.14, 0.048);
  seeds[2]  = vec3( 0.23,  0.18, 0.050);
  seeds[3]  = vec3(-0.19, -0.22, 0.049);
  seeds[4]  = vec3( 0.21, -0.19, 0.046);
  seeds[5]  = vec3(-0.02,  0.34, 0.046);
  seeds[6]  = vec3( 0.04, -0.35, 0.047);
  seeds[7]  = vec3(-0.43, -0.04, 0.045);
  seeds[8]  = vec3( 0.42, -0.02, 0.044);
  seeds[9]  = vec3(-0.37,  0.34, 0.042);
  seeds[10] = vec3( 0.38,  0.35, 0.040);
  seeds[11] = vec3(-0.36, -0.37, 0.043);
  seeds[12] = vec3( 0.35, -0.38, 0.041);
  seeds[13] = vec3(-0.16,  0.53, 0.039);
  seeds[14] = vec3( 0.18,  0.51, 0.038);
  seeds[15] = vec3(-0.15, -0.54, 0.039);
  seeds[16] = vec3(-0.56,  0.16, 0.038);

  for (int i = 0; i < 17; i++) {
    vec2 d = p - seeds[i].xy;
    float ang = atan(d.y, d.x);
    float wobble = 1.0 + 0.24 * sin(ang * 3.0 + float(i) * 1.9) + 0.14 * cos(ang * 5.0 - float(i) * 2.7);
    float r = length(d) / (seeds[i].z * wobble);
    if (r < 1.0 && r > 0.22) {
      u = 0.48;
      v = 0.29;
    }
  }
  o = vec4(u, v, 0.0, 1.0);
}
`;

// Double-buffered Gray-Scott reaction-diffusion solver tuned for rich meandering labyrinthine coral-sinter bands
const RD_STEP_FRAG = `
uniform sampler2D tState;
void main() {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  vec2 c = texture(tState, vUv).rg;
  vec2 n = texture(tState, vUv + vec2(0.0, px.y)).rg;
  vec2 s = texture(tState, vUv - vec2(0.0, px.y)).rg;
  vec2 e = texture(tState, vUv + vec2(px.x, 0.0)).rg;
  vec2 w = texture(tState, vUv - vec2(px.x, 0.0)).rg;
  vec2 ne = texture(tState, vUv + px).rg;
  vec2 nw = texture(tState, vUv + vec2(-px.x, px.y)).rg;
  vec2 se = texture(tState, vUv + vec2(px.x, -px.y)).rg;
  vec2 sw = texture(tState, vUv - px).rg;

  vec2 lap = (n + s + e + w) * 0.2 + (ne + nw + se + sw) * 0.05 - c;
  vec2 p = vUv * 2.0 - 1.0;
  float ang = atan(p.y, p.x);
  float r = length(p) + 0.055 * sin(ang * 5.0 + 0.4) * cos(ang * 3.0 - 0.8);
  float u = c.r;
  float v = c.g;
  float uvv = u * v * v;
  // Smooth organic circular nutrient falloff prevents any squared simulation-box outline around the meandering coral
  float feed = mix(0.0368, 0.0265, smoothstep(0.50, 0.84, r));
  float kill = mix(0.0596, 0.0648, smoothstep(0.52, 0.86, r));
  float nu = clamp(u + 0.205 * lap.r - uvv + feed * (1.0 - u), 0.0, 1.0);
  float nv = clamp(v + 0.102 * lap.g + uvv - (feed + kill) * v, 0.0, 1.0);
  nv *= 1.0 - smoothstep(0.76, 0.90, r);
  o = vec4(nu, nv, 0.0, 1.0);
}
`;

const BG_WARM_FRAG =
  GLSL_COLOR +
  GLSL_ATMOS +
  `
void main() {
  // Subtle warm dappled terracotta-amber fallback zenith behind courtyard enclosure
  vec3 bot = toLin(vec3(0.46, 0.28, 0.19));
  vec3 top = toLin(vec3(0.18, 0.11, 0.08));
  o = vec4(mix(bot, top, smoothstep(0.0, 1.0, vUv.y)), 1.0);
}
`;

const WORLD_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
#ifdef USE_INSTANCING
in mat4 instanceMatrix;
in vec3 instanceColor;
out vec3 vInstCol;
#endif
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uSunMatrix;
out vec3 vWorldPos;
out vec3 vWorldN;
out vec2 vUv;
out vec4 vShadowCoord;
out vec4 vClipPos;
void main() {
  mat4 mm = modelMatrix;
  #ifdef USE_INSTANCING
    mm = modelMatrix * instanceMatrix;
    vInstCol = instanceColor;
  #endif
  vec4 wp = mm * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(mm) * normal);
  vUv = uv;
  vShadowCoord = uSunMatrix * vec4(wp.xyz, 1.0);
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

// Shared analytical maple-canopy morning gobo light pattern projecting crisp sunlit courtyard pools & rich cool shade
const CANOPY_GOBO_GLSL = `
float canopySunlight(vec3 wp, float t) {
  vec2 sway = vec2(sin(t * 0.42) * 0.12, cos(t * 0.34) * 0.09);
  vec2 p = wp.xz + vec2(wp.y * 0.58, wp.y * 0.36) + sway;
  float macro = _sfFbm(p * 0.24 + vec2(2.4, -1.7));
  float mid = _sfFbm(p * 0.62 - vec2(1.1, 3.3) + macro * 0.6);
  float fine = _sfNoise(p * 1.45 + mid * 1.1);
  // Generous luminous morning sun opening centered right across the coral mineral basin & lower-right terrace
  float clearing = 1.0 - smoothstep(1.8, 5.4, length(wp.xz - vec2(0.55, 0.35)));
  // Natural deep cool maple-canopy shade bathing the upper-left plaster wall & terrace behind the editorial title
  float titleShade = smoothstep(-0.8, -5.8, wp.x) * smoothstep(-1.0, -5.8, wp.z);
  float rightShade = smoothstep(5.2, 8.8, wp.x) * smoothstep(2.5, -5.5, wp.z) * 0.55;
  float dapple = smoothstep(0.41, 0.66, macro * 0.56 + mid * 0.32 + fine * 0.12);
  // Subtle dramatic diagonal splash of golden sun kissing the far center-right plaster sanctuary wall
  float wallSplash = smoothstep(4.2, 0.2, length(wp.xy - vec2(3.4, 2.35))) * smoothstep(-4.8, -6.2, wp.z);
  return clamp(max(dapple * (1.0 - titleShade * 0.86 - rightShade), max(clearing * 0.96, wallSplash * 0.82)), 0.05, 1.0);
}
`;

// Unified terracotta flagstone courtyard, mossy ochre sanctuary plaster wall, travertine coping, bamboo spout & river cobbles
const GARDEN_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  CANOPY_GOBO_GLSL +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
#ifdef USE_INSTANCING
in vec3 vInstCol;
#endif
out vec4 o;

uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uBaseColor;
uniform float uMatType; // 0=terrace pavers, 1=basin coping travertine, 2=ochre plaster wall, 3=bamboo spout, 4=cedar/twine, 5=river cobble, 6=stone lattice, 7=warm shoji glow
uniform float uTime;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < 0.02) discard;
  if (uMatType > 6.5) {
    // Hushed warm candlelit honey-amber washi shoji glow tucked calmly behind the cedar koushi screen (never stark white stripes!)
    float vG = smoothstep(0.85, 5.2, vWorldPos.y);
    float crossBar = smoothstep(0.92, 0.97, abs(sin(vWorldPos.y * 5.2)));
    vec3 shoji = mix(vec3(0.34, 0.16, 0.052), vec3(0.13, 0.068, 0.026), vG) * (1.0 - crossBar * 0.72);
    o = vec4(shoji * (0.86 + 0.22 * _sfFbm(vWorldPos.xy * 1.4)), 1.0);
    return;
  }
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float rBasin = length(vWorldPos.xz);

  // Carve crisp genuine sunken circular opening in the flagstone floor beneath the LatheGeometry coping rim
  if (uMatType < 0.5 && rBasin < 4.30) discard;

  vec3 albedo = uBaseColor;
  #ifdef USE_INSTANCING
    albedo *= vInstCol;
  #endif
  float rough = 0.72;
  float f0 = 0.042;
  float ao = 1.0;

  if (uMatType < 0.5) {
    // Handmade weathered running-bond rose-terracotta & warm sienna courtyard flagstones laced with mossy crevices
    vec2 sc = vec2(1.18, 0.68);
    float row = floor(vWorldPos.z / sc.y);
    vec2 p = vec2(vWorldPos.x + mod(row, 2.0) * sc.x * 0.5, vWorldPos.z);
    vec2 cell = floor(p / sc);
    vec2 f = fract(p / sc);
    float edge = min(min(f.x, 1.0 - f.x) * (sc.x / sc.y), min(f.y, 1.0 - f.y));
    float wobble = (_sfNoise(vWorldPos.xz * 7.5) - 0.5) * 0.022;
    float grout = 1.0 - smoothstep(0.016, 0.052, edge + wobble);
    float hTile = _sfHash(cell);
    float hWarm = _sfHash(cell + 19.3);
    float clayVar = _sfFbm(vWorldPos.xz * 1.65);
    float micro = (_sfNoise(vWorldPos.xz * 18.0) - 0.5) * 0.07;

    vec3 terraA = toLin(vec3(0.62, 0.34, 0.23));
    vec3 terraB = toLin(vec3(0.50, 0.28, 0.20));
    vec3 terraC = toLin(vec3(0.68, 0.43, 0.29));
    vec3 tileCol = mix(mix(terraA, terraB, hTile), terraC, hWarm * 0.52);
    tileCol *= 0.84 + clayVar * 0.30 + micro;

    // Velvet damp emerald garden moss creeping gently out of paver mortar joints, richest near the mineral basin
    float nearRim = 1.0 - smoothstep(4.35, 7.6, rBasin);
    float mossPatch = smoothstep(0.46, 0.78, _sfFbm(vWorldPos.xz * 1.15 + 3.8) + nearRim * 0.22);
    float mossMask = clamp(grout * (0.45 + 0.55 * mossPatch) + smoothstep(0.66, 0.88, _sfFbm(vWorldPos.xz * 2.1 - 1.4)) * nearRim * 0.58, 0.0, 0.92);
    vec3 groutCol = toLin(vec3(0.14, 0.11, 0.09));
    // Natural muted olive-slate aged garden moss rather than saturated painted green grout lines
    vec3 mossCol = toLin(mix(vec3(0.14, 0.19, 0.11), vec3(0.22, 0.28, 0.15), _sfNoise(vWorldPos.xz * 9.0)));
    float bevel = smoothstep(0.018, 0.095, edge + wobble);
    tileCol *= 0.86 + 0.16 * bevel;

    albedo = mix(tileCol, groutCol, grout * 0.85);
    albedo = mix(albedo, mossCol, mossMask * 0.76);
    // Crisp capillary wet splash sheen apron hugging immediately around the outer stone coping toe & bamboo side
    float splashZone = exp(-pow(length(vWorldPos.xz - vec2(3.6, 0.1)) * 0.42, 2.0)) * 0.78;
    float dampRing = (1.0 - smoothstep(4.42, 5.75, rBasin)) * 0.86;
    float puddleNoise = smoothstep(0.38, 0.76, _sfFbm(vWorldPos.xz * 0.95 + 2.1));
    float wet = clamp(dampRing * (0.65 + 0.35 * puddleNoise) + splashZone, 0.0, 0.94) * (1.0 - mossMask * 0.72);
    albedo *= mix(1.0, 0.46, wet);
    rough = mix(0.72 + mossMask * 0.16, 0.12, wet);
    f0 = mix(0.045, 0.16, wet);
    ao *= smoothstep(4.28, 5.15, rBasin) * 0.52 + 0.48;
    ao *= 1.0 - grout * 0.54;
    ao *= smoothstep(-6.35, -5.05, vWorldPos.z) * 0.55 + 0.45;
    // Strong analytical 3D chamfered brick-edge normal tilt so raking morning sunlight glints crisply along hand-laid terracotta edges
    float bxL = 1.0 - smoothstep(0.02, 0.11, f.x);
    float bxR = 1.0 - smoothstep(0.02, 0.11, 1.0 - f.x);
    float bzD = 1.0 - smoothstep(0.02, 0.14, f.y);
    float bzU = 1.0 - smoothstep(0.02, 0.14, 1.0 - f.y);
    float tileTiltX = (hTile - 0.5) * 0.065;
    float tileTiltZ = (hWarm - 0.5) * 0.065;
    N = normalize(vec3((bxL - bxR) * 0.30 + tileTiltX, 1.0, (bzD - bzU) * 0.30 + tileTiltZ));
    N = perturbNormal2(N, vWorldPos.xz, 4.4, 0.042 * (1.0 - wet * 0.62));
  } else if (uMatType < 1.5) {
    // Solid carved honed warm-limestone & rose-travertine radial coping blocks forming the sunken basin lip
    float ang = atan(vWorldPos.z, vWorldPos.x) + 0.196; // offset mortar joints cleanly away from engraved front bezel letters
    float seg = fract(ang * 16.0 / 6.2831853);
    float seam = 1.0 - smoothstep(0.008, 0.026, min(seg, 1.0 - seg));
    float bId = floor(ang * 16.0 / 6.2831853);
    float bTone = 0.90 + 0.18 * _sfHash(vec2(bId, 4.2));
    float strata = _sfFbm(vec2(ang * 5.0, rBasin * 3.4 + vWorldPos.y * 5.0));
    float pores = smoothstep(0.68, 0.88, _sfNoise(vWorldPos.xz * 14.0)) * -0.14;
    albedo = toLin(mix(vec3(0.68, 0.60, 0.51), vec3(0.84, 0.76, 0.65), strata)) * bTone * (1.0 + pores) * (1.0 - seam * 0.45);
    // Dark glistening wet waterline strictly along the submerged inner stone wall (r < 3.74, y < 0.20)
    float innerWet = (1.0 - smoothstep(3.64, 3.78, rBasin)) * (1.0 - smoothstep(0.02, 0.24, vWorldPos.y));
    float dampFoot = (1.0 - smoothstep(-0.02, 0.12, vWorldPos.y)) * smoothstep(4.15, 4.46, rBasin) * 0.55;
    float wet = clamp(innerWet + dampFoot, 0.0, 0.94);
    float mossLip = innerWet * smoothstep(0.52, 0.82, _sfFbm(vWorldPos.xz * 4.2 + 1.5)) * 0.48;
    albedo = mix(albedo * mix(1.0, 0.36, wet), toLin(vec3(0.09, 0.22, 0.13)), mossLip);
    rough = mix(0.62, 0.10, wet);
    f0 = mix(0.045, 0.14, wet);
    ao *= 1.0 - seam * 0.36;
    N = perturbNormal2(N, vWorldPos.xz + vWorldPos.y, 4.8, 0.024 * (1.0 - wet * 0.7));
  } else if (uMatType < 2.5) {
    // Sun-baked hand-troweled Kyoto juraku ochre-terracotta plaster garden sanctuary wall
    float trowel = _sfFbm(vec2(vWorldPos.x * 0.72, vWorldPos.y * 0.95));
    float straw = smoothstep(0.78, 0.94, _sfNoise(vec2(vWorldPos.x * 26.0 + trowel * 3.0, vWorldPos.y * 12.0))) * 0.10;
    float damp = 1.0 - smoothstep(0.35, 1.55, vWorldPos.y);
    float eaveAo = smoothstep(5.45, 4.05, vWorldPos.y);
    vec3 warmWall = toLin(mix(vec3(0.54, 0.34, 0.23), vec3(0.74, 0.50, 0.34), trowel)) + toLin(vec3(0.62, 0.48, 0.30)) * straw;
    albedo = warmWall * mix(1.0, 0.56, damp * 0.78);
    rough = 0.88;
    ao *= mix(0.52, 1.0, smoothstep(0.30, 1.40, vWorldPos.y)) * mix(0.58, 1.0, eaveAo);
    N = perturbNormal2(N, vWorldPos.xy, 3.2, 0.022);
  } else if (uMatType < 3.5) {
    // Weathered golden-olive bamboo culm with subtle lengthwise fiber striation & dark organic internode rings
    float fibers = (_sfNoise(vec2(vUv.x * 46.0, vUv.y * 4.5)) - 0.5) * 0.14;
    float blotch = _sfFbm(vec2(vUv.x * 6.0, vUv.y * 5.0));
    float node = 1.0 - smoothstep(0.018, 0.055, abs(fract(vUv.y * 4.0) - 0.5));
    albedo = mix(toLin(vec3(0.46, 0.41, 0.21)), toLin(vec3(0.64, 0.54, 0.27)), blotch) * (1.0 + fibers);
    albedo = mix(albedo, toLin(vec3(0.20, 0.16, 0.08)), node * 0.72);
    float wetTip = smoothstep(0.76, 1.0, vUv.y);
    albedo *= mix(1.0, 0.58, wetTip);
    rough = mix(0.36, 0.12, wetTip);
    f0 = 0.06;
  } else if (uMatType < 4.5) {
    // Dark charred yakisugi cedar architectural eaves & black hemp twine lashing
    float grain = _sfFbm(vec2(vWorldPos.x * 4.0 + vWorldPos.z * 4.0, vWorldPos.y * 1.4));
    albedo *= 0.72 + grain * 0.52;
    rough = 0.78;
  } else if (uMatType < 5.5) {
    // Tactile matte-to-damp natural river cobbles with mineral flecking & soft mossy underside
    float fleck = _sfFbm(vWorldPos.xz * 7.5 + vWorldPos.y * 5.2);
    float grain = (_sfNoise(vWorldPos.xz * 24.0 - vWorldPos.y * 17.0) - 0.5) * 0.12;
    albedo *= 0.72 + fleck * 0.54 + grain;
    float damp = 1.0 - smoothstep(0.0, 0.11, vWorldPos.y);
    albedo *= mix(1.0, 0.62, damp * 0.65);
    rough = mix(0.56, 0.26, damp);
    f0 = mix(0.04, 0.075, damp);
    ao *= mix(0.45, 1.0, smoothstep(0.0, 0.14, vWorldPos.y));
  } else {
    // Dressed mossy basalt retaining plinth stone along foot of sanctuary wall
    float seam = 0.0;
    float sg = stoneGrain(vWorldPos.xy + vec2(vWorldPos.z * 0.5, 0.0), vec2(1.45, 0.42), seam);
    albedo *= clamp(sg, 0.42, 1.06) * (1.0 - seam * 0.45);
    rough = 0.78;
    ao *= 1.0 - seam * 0.35;
  }

  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0012, 2.5) * canopySunlight(vWorldPos, uTime);
  vec3 skyCol = toLin(vec3(0.28, 0.42, 0.60)) * 0.42;
  vec3 bounceCol = toLin(vec3(0.58, 0.33, 0.20)) * 0.36;
  vec3 col = hemiBounceLight(N, L, V, albedo, uSunCol, skyCol, bounceCol, rough, f0, ao, 0.0, vec3(0.0), shadow);

  // Subtle translucent emerald-aqua spring light bouncing gently onto the inner travertine rim face
  if (uMatType > 0.5 && uMatType < 1.5 && rBasin < 3.88) {
    float innerFace = (1.0 - smoothstep(3.56, 3.86, rBasin)) * smoothstep(-0.2, 0.26, vWorldPos.y);
    col += vec3(0.18, 0.66, 0.56) * albedo * innerFace * 0.36;
  }

  // Soft depth warmth keeping focus tightly locked on the gleaming living mineral spring basin
  float dist = max(0.0, length(vWorldPos - uCamPos) - 10.5);
  col = mix(col, toLin(vec3(0.26, 0.18, 0.14)), (1.0 - exp(-dist * 0.025)) * 0.32);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Flush inlaid 2048×2048 brushed-bronze compass bezel collar mounted seamlessly atop the flat travertine basin rim
const BEZEL_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  CANOPY_GOBO_GLSL +
  `
in vec3 vWorldPos;
in vec4 vShadowCoord;
out vec4 o;
uniform sampler2D tBezel;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform float uTime;

void main() {
  vec2 uv = vec2(vWorldPos.x, -vWorldPos.z) / 8.85 + 0.5;
  vec4 samp = texture(tBezel, clamp(uv, 0.001, 0.999));
  if (samp.a < 0.02) discard;

  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float brush = (_sfNoise(vec2(atan(vWorldPos.z, vWorldPos.x) * 48.0, length(vWorldPos.xz) * 28.0)) - 0.5) * 0.14;
  vec3 bronze = toLin(vec3(0.32, 0.22, 0.11)) * (0.90 + brush);
  vec3 col = hemiBounceLight(
    N, L, V, bronze,
    uSunCol, toLin(vec3(0.30, 0.44, 0.60)) * 0.44, toLin(vec3(0.45, 0.30, 0.18)) * 0.30,
    0.26, 0.55, 0.92, 0.0, vec3(0.0),
    sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.0) * canopySunlight(vWorldPos, uTime)
  );
  vec3 H = normalize(L + V);
  col += toLin(vec3(0.86, 0.66, 0.34)) * pow(max(dot(N, H), 0.0), 42.0) * 1.45;
  o = vec4(max(col, vec3(0.0)), samp.a * 0.88);
}
`;

// Submerged height-field bump-mapped living coral-ivory Gray-Scott Turing mineral ridges beneath rippling emerald spring water
const POOL_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  CANOPY_GOBO_GLSL +
  `
in vec3 vWorldPos;
in vec2 vUv;
in vec4 vShadowCoord;
in vec4 vClipPos;
out vec4 o;

uniform sampler2D tRD;
uniform sampler2D tRefl;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform float uTime;

void main() {
  vec2 p = vWorldPos.xz / 3.72;
  float r = length(p);
  if (r > 1.0) discard;

  vec2 uv = p * 0.5 + 0.5;
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Expanding concentric acoustic ripples pouring gently outward from the bamboo spring splash point (1.92, 0.08)
  vec2 sp = vWorldPos.xz - vec2(1.92, 0.08);
  float rs = length(sp);
  vec2 spDir = sp / max(rs, 1e-4);
  float ripEnv = exp(-rs * 0.44) * smoothstep(0.02, 0.16, rs);
  float ripWave = cos(rs * 13.5 - uTime * 5.8) * ripEnv * 0.085 + cos(rs * 24.0 - uTime * 8.6) * ripEnv * 0.032;
  vec2 cap = waterRipples(vWorldPos.xz * 1.55, uTime * 0.85) * 0.65;
  vec3 Nw = normalize(vec3(-(spDir.x * ripWave + cap.x), 1.0, -(spDir.y * ripWave + cap.y)));

  // Parallax-refracted UV into the crystal shallow mineral pool bed
  vec2 rUv = clamp(uv - Nw.xz * 0.016, 0.003, 0.997);
  vec2 px = vec2(1.0 / 256.0) * 1.35;
  float radialOrg = 1.0 - smoothstep(0.68, 0.89, r + 0.055 * sin(atan(p.y, p.x) * 5.0) * cos(atan(p.y, p.x) * 3.0));
  float vC = texture(tRD, rUv).g * radialOrg;
  float vL = texture(tRD, rUv - vec2(px.x, 0.0)).g * radialOrg;
  float vR = texture(tRD, rUv + vec2(px.x, 0.0)).g * radialOrg;
  float vD = texture(tRD, rUv - vec2(0.0, px.y)).g * radialOrg;
  float vU = texture(tRD, rUv + vec2(0.0, px.y)).g * radialOrg;

  // Sculpted Pamukkale-style travertine coral mineral sinter terrace elevation
  float ridge = smoothstep(0.075, 0.255, vC);
  float terrace = smoothstep(0.11, 0.20, vC) * 0.55 + smoothstep(0.20, 0.30, vC) * 0.45;
  float grain = _sfFbm(vWorldPos.xz * 5.6);
  vec2 rdGrad = vec2(vR - vL, vU - vD) * 18.5;
  vec3 Nc = normalize(vec3(-rdGrad.x, 1.0, -rdGrad.y));

  // Natural wet Pamukkale travertine-calcite micro-terraced mineral sinter ridges (fine porous banding instead of uniform frosted caulk)
  float calciteBand = 0.82 + 0.18 * sin(vC * 72.0 + grain * 5.2);
  float silicaPore = 0.88 + 0.24 * _sfNoise(vWorldPos.xz * 22.0);
  vec3 deepBed = toLin(mix(vec3(0.006, 0.048, 0.068), vec3(0.018, 0.112, 0.128), grain));
  vec3 rimFloor = toLin(vec3(0.075, 0.21, 0.195));
  vec3 bedCol = mix(deepBed, rimFloor, smoothstep(0.58, 0.99, r) * 0.60);
  vec3 shelfAqua = toLin(vec3(0.095, 0.39, 0.38)) * (0.86 + 0.24 * grain);
  vec3 coralBlush = toLin(vec3(0.76, 0.48, 0.34)) * calciteBand;
  vec3 sinterIvory = toLin(vec3(0.91, 0.84, 0.72)) * calciteBand * silicaPore;

  vec3 mineralAlb = mix(bedCol, shelfAqua, smoothstep(0.025, 0.13, vC) * 0.82);
  mineralAlb = mix(mineralAlb, coralBlush, smoothstep(0.10, 0.19, vC) * (0.48 + 0.34 * grain));
  mineralAlb = mix(mineralAlb, sinterIvory, smoothstep(0.17, 0.285, vC));

  // Delicate internal ambient occlusion lining the steep sides of every meandering sinter ridge
  float slopeAo = clamp(1.0 - length(rdGrad) * 0.14, 0.46, 1.0);
  float rimShadow = smoothstep(1.0, 0.72, r) * 0.62 + 0.38;
  // Soft damped translucent water transmission so the bamboo spout casts a subtle refracted floor shadow rather than pitch-black opaque ink
  float rawShadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0014, 3.6);
  float shadow = mix(0.46, 1.0, rawShadow) * mix(0.26, 1.0, canopySunlight(vWorldPos, uTime));

  vec3 skyCol = toLin(vec3(0.32, 0.54, 0.68)) * 0.58;
  vec3 warmBounce = toLin(vec3(0.62, 0.38, 0.22)) * 0.36;
  vec3 sssTint = toLin(vec3(0.92, 0.64, 0.44));
  vec3 subLit = hemiBounceLight(
    Nc, L, V, mineralAlb,
    uSunCol * mix(0.66, 1.08, terrace), skyCol, warmBounce,
    mix(0.62, 0.34, ridge), 0.045, slopeAo * rimShadow, ridge * 0.20, sssTint, shadow
  );

  // Subtle concentric sunlit ripple caustics fanning around the spout plunge (no fake painted Voronoi spiderweb lines across flat pool)
  float caust = pow(clamp(0.5 + 0.5 * cos(rs * 13.5 - uTime * 5.8), 0.0, 1.0), 4.0) * ripEnv * 0.44;
  float softDapple = _sfFbm(vWorldPos.xz * 2.1 + Nw.xz * 2.4 + vec2(uTime * 0.18, -uTime * 0.12)) * 0.14;
  subLit += vec3(0.58, 1.18, 1.04) * (caust + softDapple) * shadow * (1.0 - ridge * 0.62);

  // TRUE mirrored GPU planar reflection pass (reflRt) warping the golden bamboo spout, inner carved stone rim, warm dappled ochre wall & koushi lantern across the spring ripples!
  vec2 sUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 rBase = vec2(sUv.x, 1.0 - sUv.y) + vec2(Nw.x * 0.068, Nw.z * 0.105);
  vec2 tap = vec2(0.0016, 0.0024);
  vec3 gpuRefl = (
    texture(tRefl, clamp(rBase, 0.004, 0.996)).rgb * 0.54 +
    texture(tRefl, clamp(rBase + tap, 0.004, 0.996)).rgb * 0.23 +
    texture(tRefl, clamp(rBase - tap, 0.004, 0.996)).rgb * 0.23
  );
  // Photographic highlight knee-compression prevents grazing-angle sky/wall Fresnel from washing milky white across B0 15%–B1 25% & seam-02!
  vec3 softRefl = gpuRefl / (vec3(1.0) + gpuRefl * 1.45);
  float fres = clamp(0.08 + 0.64 * pow(1.0 - max(dot(Nw, V), 0.02), 2.95), 0.08, 0.68);
  float waterFilm = mix(0.46, 0.14, smoothstep(0.14, 0.28, vC));
  vec3 col = mix(subLit, softRefl * 0.92, clamp(fres * waterFilm, 0.0, 0.44));
  // Subtle crisp warm highlight tracing concentric bamboo ripple rings while keeping emerging coral seeds punchy against deep emerald water
  float ripSpec = pow(clamp(dot(Nw, normalize(normalize(vec3(0.28, 0.52, -0.80)) + V)), 0.0, 1.0), 160.0) * ripEnv * 1.15;
  col += vec3(1.08, 0.88, 0.66) * ripSpec;

  // Sparkling crisp sun glints dancing across bamboo concentric splash ripples
  vec3 H = normalize(L + V);
  float specTight = pow(max(dot(Nw, H), 0.0), 360.0) * 14.0;
  float specWide = pow(max(dot(Nw, H), 0.0), 48.0) * 0.48;
  col += uSunCol * (specTight + specWide) * shadow * clamp(waterFilm * 1.45, 0.25, 1.0);

  // Delicate frothy aerated bubble rings right where the arcing bamboo stream plunges into the basin
  float foamCore = exp(-rs * rs * 52.0) * 0.92;
  float foamRing1 = exp(-pow((rs - fract(uTime * 0.95) * 0.52) * 26.0, 2.0)) * (1.0 - fract(uTime * 0.95)) * 0.58;
  float foamRing2 = exp(-pow((rs - fract(uTime * 0.95 + 0.5) * 0.52) * 26.0, 2.0)) * (1.0 - fract(uTime * 0.95 + 0.5)) * 0.48;
  float speckFoam = smoothstep(0.54, 0.82, _sfNoise(sp * 24.0 - spDir * uTime * 3.5)) * exp(-rs * 3.6) * 0.52;
  float foam = clamp(foamCore + foamRing1 + foamRing2 + speckFoam, 0.0, 0.95);
  col = mix(col, vec3(1.18, 1.24, 1.20) * (0.48 + 0.52 * shadow), foam);

  // Fine hairline capillary meniscus catchlight hugging the dark wet inner travertine rim wall
  float meniscus = smoothstep(0.968, 0.996, r) * (1.0 - smoothstep(0.996, 1.0, r));
  col += vec3(0.88, 0.96, 0.92) * meniscus * 0.34;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Translucent sparkling parabolic water jet arcing smoothly from bamboo spout into the mineral pool
const STREAM_FRAG =
  "precision highp float;\n" +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
out vec4 o;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
void main() {
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float flow = 0.72 + 0.28 * sin(vUv.x * 38.0 - uTime * 19.0) * _sfNoise(vec2(vUv.x * 16.0 - uTime * 8.0, vUv.y * 8.0));
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float spec = pow(max(dot(N, H), 0.0), 90.0) * 4.5;
  vec3 col = mix(vec3(0.62, 0.90, 0.88), vec3(1.45, 1.48, 1.42), fres * 0.75) * flow + vec3(1.8, 1.65, 1.38) * spec;
  float alpha = clamp(0.42 + fres * 0.46 + flow * 0.14, 0.0, 0.92);
  o = vec4(col, alpha);
}
`;

// Alpha-cutout 7-lobed autumn Japanese maple leaves (scattered on damp pavers, drifting on water & backlit canopy boughs)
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
out vec3 vWorldPos;
out vec3 vWorldN;
out vec2 vUv;
out vec3 vTint;
out vec4 vShadowCoord;
void main() {
  mat4 mm = modelMatrix * instanceMatrix;
  vec4 wp = mm * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(mm) * normal);
  vUv = uv;
  vTint = instanceColor;
  vShadowCoord = uSunMatrix * vec4(wp.xyz, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const LEAF_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  CANOPY_GOBO_GLSL +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec3 vTint;
in vec4 vShadowCoord;
out vec4 o;
uniform sampler2D tLeaf;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform float uTime;
void main() {
  vec4 s = texture(tLeaf, vUv);
  if (s.a < 0.36) discard;
  vec3 N = gl_FrontFacing ? normalize(vWorldN) : -normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 alb = vTint * (0.48 + 0.64 * s.r);
  float isCanopy = step(1.6, vWorldPos.y);
  float sh = isCanopy > 0.5 ? 0.85 : (sampleShadowPCF(tShadow, vShadowCoord, 0.001, 1.8) * canopySunlight(vWorldPos, uTime));
  vec3 col = hemiBounceLight(
    N, L, V, alb,
    uSunCol, toLin(vec3(0.32, 0.44, 0.56)) * 0.44, toLin(vec3(0.55, 0.30, 0.16)) * 0.38,
    0.42, 0.04, 0.92, isCanopy > 0.5 ? 0.42 : 0.14, clamp(vTint * 1.15, 0.0, 1.0), sh
  );
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

function createBezelTexture(ctx) {
  return ctx.createSurfaceTexture({
    width: 2048,
    height: 2048,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 12,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.5;
      c2d.strokeStyle = "rgba(255,255,255,0.92)";
      c2d.fillStyle = "rgba(255,255,255,0.94)";

      for (const [r, lw] of [[862, 5], [882, 2.5], [968, 2.5], [984, 5]]) {
        c2d.lineWidth = lw;
        c2d.beginPath();
        c2d.arc(cx, cy, r, 0, Math.PI * 2);
        c2d.stroke();
      }
      for (let i = 0; i < 144; i++) {
        const a = (i / 144) * Math.PI * 2;
        const major = i % 12 === 0;
        const mid = i % 3 === 0;
        const r0 = major ? 862 : mid ? 870 : 876;
        const r1 = major ? 904 : mid ? 892 : 886;
        c2d.lineWidth = major ? 4.5 : 2.2;
        c2d.beginPath();
        c2d.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c2d.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c2d.stroke();
      }

      const drawArcText = (str, radius, startAngle, stepAngle, flip = false) => {
        c2d.font = "600 32px 'Georgia', 'Times New Roman', serif";
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        const total = (str.length - 1) * stepAngle;
        for (let i = 0; i < str.length; i++) {
          const a = flip ? startAngle + total * 0.5 - i * stepAngle : startAngle - total * 0.5 + i * stepAngle;
          c2d.save();
          c2d.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
          c2d.rotate(a + (flip ? -Math.PI * 0.5 : Math.PI * 0.5));
          c2d.fillText(str[i], 0, 0);
          c2d.restore();
        }
      };
      drawArcText("EMERGENT ORDER  ·  OPEN MORPHOGENESIS", 928, Math.PI * 0.5, 0.036, true);
    },
  });
}

function createMapleLeafTexture(ctx) {
  return ctx.createSurfaceTexture({
    width: 256,
    height: 256,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 8,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.58;
      const lobes = [
        [-1.88, 0.44],
        [-1.24, 0.74],
        [-0.60, 0.90],
        [ 0.00, 1.00],
        [ 0.60, 0.90],
        [ 1.24, 0.74],
        [ 1.88, 0.44],
      ];
      const grad = c2d.createRadialGradient(cx, cy, 8, cx, cy, 112);
      grad.addColorStop(0, "rgb(110,110,110)");
      grad.addColorStop(0.62, "rgb(218,218,218)");
      grad.addColorStop(1, "rgb(255,255,255)");
      c2d.fillStyle = grad;
      c2d.beginPath();
      c2d.moveTo(cx, cy + 16);
      for (let i = 0; i < lobes.length; i++) {
        const [a, len] = lobes[i];
        const aL = a - 0.23;
        const aR = a + 0.23;
        c2d.lineTo(cx + Math.sin(aL) * len * 42, cy - Math.cos(aL) * len * 42);
        c2d.lineTo(cx + Math.sin(a) * len * 105, cy - Math.cos(a) * len * 105);
        c2d.lineTo(cx + Math.sin(aR) * len * 42, cy - Math.cos(aR) * len * 42);
      }
      c2d.closePath();
      c2d.fill();
      c2d.strokeStyle = "rgba(42,20,12,0.68)";
      c2d.lineWidth = 3;
      c2d.beginPath();
      c2d.moveTo(cx, cy + 72);
      c2d.lineTo(cx, cy + 4);
      for (const [a, len] of lobes) {
        c2d.moveTo(cx, cy + 4);
        c2d.lineTo(cx + Math.sin(a) * len * 88, cy - Math.cos(a) * len * 88);
      }
      c2d.stroke();
    },
  });
}

// Sculpt a smoothly subdivided rounded river stone (zero low-poly faceting)
function buildOrganicCobbleGeo() {
  const g = new THREE.IcosahedronGeometry(1.0, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const n = 1.0 + 0.075 * Math.sin(x * 2.1 + z * 1.7) + 0.05 * Math.cos(y * 2.6 - x * 2.0) + 0.03 * Math.sin(z * 2.9 + y * 1.4);
    x *= n * 1.18;
    z *= n * 0.90;
    y = y < 0 ? y * 0.24 : y * n * 0.46; // gently flat-bedded bottom so every pebble rests firmly on pavers
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// Slightly cupped 3D maple leaf quad so petals catch delicate sunlight curvature
function buildCurledLeafGeo() {
  const g = new THREE.PlaneGeometry(1, 1, 3, 3);
  g.rotateX(-Math.PI * 0.5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, (x * x + z * z) * 0.16 - z * 0.04);
  }
  g.computeVertexNormals();
  return g;
}

export const s03Culture = {
  id: "culture",
  title: "Emergent Self-Organization",
  enterWith: "lens-plunge",
  hud: false,
  beats: [
    { dur: 3.2, delay: 0.4, hold: 1.8, page: "03" },
    { dur: 5.2, delay: 0.4, hold: 4.6, page: "03A" },
  ],
  notes: [
    "就像温暖矿泉岩池里自然结晶的图灵纹样，科学从不需要自上而下的单一指挥官。",
    "只要可自由访问的种子遵循公开而简单的规则，无数研究者便会在共享的池水中彼此激发、分叉生长，最终涌现出任何孤立实验室都无法预设的秩序。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };
    const rand = prng(202603);

    const stage = ctx.stage({
      fov: 35,
      near: 0.25,
      far: 90,
      ibl: "void",
      shadows: false,
      depthTexture: false,
      samples: 4,
      aa: "fxaa",
    });

    // Live GPU double-buffered Gray-Scott reaction-diffusion simulation (`256×256` half-float)
    const rd = ctx.gfx.pingPong({ w: 256, h: 256, type: THREE.HalfFloatType, filter: THREE.LinearFilter, wrap: THREE.ClampToEdgeWrapping });
    const rdInitPass = track(ctx.gfx.pass(RD_INIT_FRAG, {}));
    const rdStepPass = track(ctx.gfx.pass(RD_STEP_FRAG, { tState: null }));
    let currentSimSteps = -1;
    let targetSimSteps = 440;

    const resetSim = () => {
      rdInitPass.render(rd.read);
      currentSimSteps = 0;
    };
    const syncSimulationTo = (goal) => {
      const clampedGoal = Math.max(0, Math.min(2650, Math.round(goal)));
      if (currentSimSteps < 0 || clampedGoal < currentSimSteps) resetSim();
      const delta = clampedGoal - currentSimSteps;
      for (let i = 0; i < delta; i++) {
        rdStepPass.u.tState.value = rd.read.texture;
        rdStepPass.render(rd.write);
        rd.swap();
      }
      currentSimSteps = clampedGoal;
    };

    const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
    const reflRt = ctx.gfx.target({ scale: 0.5, depth: true, samples: 0, type: THREE.HalfFloatType });
    const reflCam = new THREE.PerspectiveCamera(35, ctx.gfx.aspect || 16 / 9, 0.25, 90);
    const depthOverrideMat = track(new THREE.MeshDepthMaterial());
    const sunCam = new THREE.OrthographicCamera(-11.5, 11.5, 11.5, -11.5, 2, 42);
    const sunMatrix = new THREE.Matrix4();
    const sunDir = new THREE.Vector3(-0.56, 0.72, 0.41).normalize();

    const shared = {
      tShadow: { value: shadowRt.depthTexture },
      tRefl: { value: reflRt.texture },
      uSunMatrix: { value: sunMatrix },
      uSunDir: { value: sunDir.clone() },
      uCamPos: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3(6.2, 4.45, 2.72) },
      uTime: { value: 0.0 },
      uClipY: { value: 0.0 },
    };

    const bgPass = track(ctx.gfx.pass(BG_WARM_FRAG, {}));

    const makeGardenMat = (hex, type, instanced = false, side = THREE.FrontSide) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: GARDEN_FRAG,
          side,
          defines: instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uMatType: { value: type },
            uTime: shared.uTime,
            uClipY: shared.uClipY,
          },
        })
      );

    const terraceMat = makeGardenMat(0xffffff, 0);
    const copingMat = makeGardenMat(0xffffff, 1);
    const wallMat = makeGardenMat(0xffffff, 2);
    const bambooMat = makeGardenMat(0xffffff, 3);
    const cedarMat = makeGardenMat(0x2d1f16, 4);
    const twineMat = makeGardenMat(0x16120f, 4);
    const cobbleMat = makeGardenMat(0xffffff, 5, true);
    const plinthMat = makeGardenMat(0x524840, 6);
    const shojiMat = makeGardenMat(0xffd2a0, 7);

    const casterGroup = new THREE.Group();
    stage.add(casterGroup);

    // 1. Full-bleed handmade terracotta flagstone sanctuary terrace with genuine circular cutout around the sunken basin
    const floorGeo = track(new THREE.PlaneGeometry(34, 24));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, terraceMat);
    floorMesh.position.set(0, 0.0, 2.4);
    stage.add(floorMesh);

    // 2. Enclosed rear warm sunlit ochre-terracotta plaster garden sanctuary wall (zero black top void!)
    const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
    const addBox = (parent, mat, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(unitBox, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    addBox(casterGroup, plinthMat, 32, 0.72, 0.85, 0, 0.36, -6.25);
    addBox(casterGroup, copingMat, 32, 0.14, 0.98, 0, 0.78, -6.22); // beveled limestone bench ledge
    addBox(casterGroup, wallMat, 32, 7.6, 0.65, 0, 4.4, -6.48);     // seamless warm juraku plaster wall
    // Overhanging dark charred-cedar garden wall coping beam
    addBox(casterGroup, cedarMat, 32, 0.28, 1.35, 0, 5.55, -6.12);
    // Soft warm backlit washi paper glow nested inside the Kyoto cedar koushi screen bay (mirrored subtly in basin pool!)
    addBox(casterGroup, shojiMat, 3.85, 4.28, 0.06, 7.45, 3.10, -6.13);
    for (let i = 0; i < 14; i++) {
      addBox(casterGroup, cedarMat, 0.10, 4.5, 0.14, 5.65 + i * 0.28, 3.12, -6.04);
    }
    addBox(casterGroup, cedarMat, 4.1, 0.16, 0.22, 7.45, 5.26, -6.02);
    addBox(casterGroup, cedarMat, 4.1, 0.16, 0.22, 7.45, 0.92, -6.02);

    // 3. Solid closed-profile LatheGeometry double-stepped travertine basin coping — strictly above/below y=0.0 (ZERO coplanar floor skirt z-fighting!)
    const rimProfile = [
      [3.56, -0.58],
      [3.60,  0.14],
      [3.65,  0.24],
      [3.73,  0.275],
      [4.34,  0.275],
      [4.43,  0.24],
      [4.48,  0.14],
      [4.51,  0.055],
      [4.60,  0.038],
      [4.62, -0.18],
    ].map(([r, y]) => new THREE.Vector2(r, y)).reverse();
    const copingGeo = track(new THREE.LatheGeometry(rimProfile, 96));
    const copingMesh = new THREE.Mesh(copingGeo, copingMat);
    casterGroup.add(copingMesh);

    // Subtle inlaid brushed-bronze botanical compass & serif azimuth ring flush atop the flat coping crown (y = 0.28)
    const bezelTex = track(createBezelTexture(ctx));
    const bezelMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: BEZEL_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          tBezel: { value: bezelTex.tex },
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uTime: shared.uTime,
        },
      })
    );
    const bezelGeo = track(new THREE.RingGeometry(3.71, 4.34, 96));
    bezelGeo.rotateX(-Math.PI * 0.5);
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.position.y = 0.281;
    stage.add(bezelMesh);

    // 4. Sunken luminous emerald-aquamarine mineral spring pool showcasing live Gray-Scott coral-sinter morphogenesis
    const poolMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: POOL_FRAG,
        uniforms: {
          tRD: { value: rd.read.texture },
          tRefl: shared.tRefl,
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uTime: shared.uTime,
        },
      })
    );
    const poolGeo = track(new THREE.CircleGeometry(3.72, 96));
    poolGeo.rotateX(-Math.PI * 0.5);
    const poolMesh = new THREE.Mesh(poolGeo, poolMat);
    poolMesh.position.y = 0.025;
    stage.add(poolMesh);

    // 5. Authentic weathered Kyoto bamboo `shishi-odoshi` spring feeder spout, vertical standpipe, twine lashing & parabolic stream
    const spoutStand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.132, 1.56, 20)), bambooMat);
    spoutStand.position.set(4.12, 0.98, 0.08);
    casterGroup.add(spoutStand);

    const standCollar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.30, 0.18, 16)), plinthMat);
    standCollar.position.set(4.12, 0.34, 0.08);
    casterGroup.add(standCollar);

    // Twin delicate crossed bamboo rest stakes seated solidly *atop* the carved travertine rim (x = 3.84, y = 0.275, never poking into water!)
    for (const [dz, rx] of [[-0.18, 0.17], [0.18, -0.17]]) {
      const stake = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.050, 1.12, 14)), bambooMat);
      stake.position.set(3.84, 0.83, 0.08 + dz);
      stake.rotation.x = rx;
      casterGroup.add(stake);
    }

    const spoutArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.098, 2.38, 20)), bambooMat);
    spoutArm.rotation.z = Math.PI * 0.5 + 0.16;
    spoutArm.position.set(3.16, 1.38, 0.08);
    casterGroup.add(spoutArm);

    // Dark hemp twine lashing wraps securing bamboo pipe joints
    for (const [tx, ty, tr, rz] of [
      [4.06, 1.54, 0.128, 0.45],
      [4.06, 1.54, 0.128, -0.45],
      [3.84, 1.29, 0.098, 0.25],
    ]) {
      const knot = new THREE.Mesh(track(new THREE.TorusGeometry(tr, 0.022, 8, 20)), twineMat);
      knot.position.set(tx, ty, 0.08);
      knot.rotation.y = Math.PI * 0.5;
      knot.rotation.x = rz;
      casterGroup.add(knot);
    }

    // Smooth gravity-accelerated gracefully curving & tapering parabolic water stream from spout mouth to splash ring (1.92, 0.025, 0.08)
    const streamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.04, 1.17, 0.08),
      new THREE.Vector3(1.96, 1.09, 0.08),
      new THREE.Vector3(1.91, 0.86, 0.08),
      new THREE.Vector3(1.90, 0.48, 0.08),
      new THREE.Vector3(1.92, 0.01, 0.08),
    ]);
    const streamGeo = track(new THREE.TubeGeometry(streamCurve, 28, 0.040, 14, false));
    // Taper water stream softly slimmer as it falls under gravity
    const spPos = streamGeo.attributes.position;
    const spUv = streamGeo.attributes.uv;
    const cPt = new THREE.Vector3();
    for (let i = 0; i < spPos.count; i++) {
      const u = clamp(spUv.getX(i), 0, 1);
      streamCurve.getPointAt(u, cPt);
      const scaleR = lerp(0.95, 0.48, Math.pow(u, 0.65));
      spPos.setXYZ(i, cPt.x + (spPos.getX(i) - cPt.x) * scaleR, cPt.y + (spPos.getY(i) - cPt.y) * scaleR, cPt.z + (spPos.getZ(i) - cPt.z) * scaleR);
    }
    streamGeo.computeVertexNormals();
    const streamMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: STREAM_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uSunMatrix: shared.uSunMatrix,
          uCamPos: shared.uCamPos,
          uSunDir: shared.uSunDir,
          uTime: shared.uTime,
        },
      })
    );
    const streamMesh = new THREE.Mesh(streamGeo, streamMat);
    stage.add(streamMesh);

    // Traditional Kyoto bamboo water ladle (hishaku) resting gracefully across the upper-left stone coping rim + sparkling splash beads
    const ladleG = new THREE.Group();
    ladleG.position.set(-2.95, 0.315, -2.72);
    ladleG.rotation.y = 0.72;
    const ladleHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.026, 2.05, 10)), bambooMat);
    ladleHandle.rotation.z = Math.PI * 0.5;
    ladleG.add(ladleHandle);
    const ladleCup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.135, 0.22, 20)), bambooMat);
    ladleCup.position.set(0.88, 0.11, 0);
    ladleG.add(ladleCup);
    casterGroup.add(ladleG);

    const dropGeo = track(new THREE.SphereGeometry(0.024, 8, 8));
    for (let di = 0; di < 12; di++) {
      const da = (di / 12) * Math.PI * 2 + 0.3;
      const dr = 0.09 + (di % 3) * 0.075;
      const dy = 0.055 + ((di * 7) % 5) * 0.042;
      const drop = new THREE.Mesh(dropGeo, streamMat);
      drop.position.set(1.92 + Math.cos(da) * dr, dy, 0.08 + Math.sin(da) * dr);
      drop.scale.set(0.85, 1.35, 0.85);
      stage.add(drop);
    }

    // 6. Organically clustered triaxially sculpted multi-tone river cobbles nestled along natural courtyard rim pockets
    const cobbleGeo = track(buildOrganicCobbleGeo());
    const cobbleSwatches = [
      new THREE.Color(0x6d6861), // pale river granite
      new THREE.Color(0x524c47), // cool charcoal slate
      new THREE.Color(0x7c6e5e), // warm taupe riverstone
      new THREE.Color(0x5c6053), // muted mossy grey-sage
      new THREE.Color(0x887a68), // weathered dry sandstone
    ];
    const clusterCenters = [-2.55, -2.02, -0.78, -0.22, 0.56, 2.25, 2.82];
    const dummy = new THREE.Object3D();
    const cobbleData = [];
    for (let i = 0; i < 115; i++) {
      const ca = clusterCenters[i % clusterCenters.length];
      const ang = ca + (rand() - 0.5) * 0.58;
      const rr = 4.68 + Math.pow(rand(), 1.45) * 2.55;
      const px = Math.cos(ang) * rr;
      const pz = Math.sin(ang) * rr;
      if (pz < -5.45) continue;
      if (Math.abs(px - 4.12) < 0.55 && Math.abs(pz - 0.08) < 0.55) continue;
      const sc = lerp(0.11, 0.34, Math.pow(rand(), 1.65)) * lerp(1.12, 0.72, clamp((rr - 4.68) / 2.4));
      cobbleData.push({ px, pz, sc, ry: rand() * Math.PI * 2, sy: lerp(0.68, 1.15, rand()), col: cobbleSwatches[Math.floor(rand() * cobbleSwatches.length)] });
    }
    const cobbleInst = new THREE.InstancedMesh(cobbleGeo, cobbleMat, cobbleData.length);
    cobbleData.forEach((c, i) => {
      dummy.position.set(c.px, 0.02 * c.sc, c.pz);
      dummy.rotation.set((rand() - 0.5) * 0.14, c.ry, (rand() - 0.5) * 0.14);
      dummy.scale.set(c.sc, c.sc * c.sy, c.sc * lerp(0.84, 1.18, rand()));
      dummy.updateMatrix();
      cobbleInst.setMatrixAt(i, dummy.matrix);
      cobbleInst.setColorAt(i, c.col);
    });
    cobbleInst.instanceMatrix.needsUpdate = true;
    cobbleInst.instanceColor.needsUpdate = true;
    casterGroup.add(cobbleInst);

    // 7. Gently curled 7-lobed vermilion, russet-amber & crimson autumn maple leaves grounded on terrace pavers & drifting on pool (zero floating sticks!)
    const leafTex = track(createMapleLeafTexture(ctx));
    const leafMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: LEAF_VERT,
        fragmentShader: LEAF_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          tLeaf: { value: leafTex.tex },
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uTime: shared.uTime,
        },
      })
    );
    const leafPalette = [
      new THREE.Color(0xc93b1d), // Kyoto crimson momiji
      new THREE.Color(0xde6420), // sunlit vermilion
      new THREE.Color(0xe6952e), // golden amber leaf
      new THREE.Color(0x9b2a19), // deep russet autumn red
    ];
    const groundLeaves = 46;
    const waterLeaves = 7;
    const totalLeaves = groundLeaves + waterLeaves;
    const leafInst = new THREE.InstancedMesh(track(buildCurledLeafGeo()), leafMat, totalLeaves);
    const floatMeta = [];

    for (let i = 0; i < totalLeaves; i++) {
      if (i < groundLeaves) {
        const ang = rand() * Math.PI * 2;
        const rr = 4.72 + rand() * 3.8;
        const lx = Math.cos(ang) * rr;
        const lz = clamp(Math.sin(ang) * rr, -5.5, 5.8);
        const sc = lerp(0.28, 0.48, rand());
        dummy.position.set(lx, 0.022, lz);
        dummy.rotation.set(0.05, rand() * Math.PI * 2, 0.04);
        dummy.scale.setScalar(sc);
      } else {
        const idx = i - groundLeaves;
        const ang = 1.65 + idx * 0.72 + (rand() - 0.5) * 0.25;
        const rr = lerp(2.45, 3.28, rand());
        const sc = lerp(0.28, 0.40, rand());
        const yaw = rand() * Math.PI * 2;
        floatMeta.push({ idx: i, ang, rr, sc, yaw, speed: lerp(0.055, 0.095, rand()) });
        dummy.position.set(Math.cos(ang) * rr, 0.036, Math.sin(ang) * rr);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(sc);
      }
      dummy.updateMatrix();
      leafInst.setMatrixAt(i, dummy.matrix);
      leafInst.setColorAt(i, leafPalette[Math.floor(rand() * leafPalette.length)]);
    }
    leafInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceColor.needsUpdate = true;
    stage.add(leafInst);

    // 9. Bare, chrome-free editorial title resting quietly over the cool maple-shaded upper-left terracotta plaster wall
    const overlay = ctx.overlay();
    const headline = track(
      ctx.text("在开放中自组织。", {
        x: 96,
        y: 72,
        size: 72,
        font: "cjkSerif",
        color: "#fdfaf2",
        tracking: 0.02,
      })
    );
    const subtitle = track(
      ctx.text("无需中心指令的生长", {
        x: 100,
        y: 158,
        size: 21,
        font: "textMed",
        color: "#f4e2c8",
        tracking: 0.14,
      })
    );
    overlay.add(headline, subtitle);

    let curTarget = [0.22, 0.18, -0.58];
    const carryPts = [
      new THREE.Vector3(-3.2, 0.05, -3.2),
      new THREE.Vector3( 3.2, 0.05, -3.2),
      new THREE.Vector3( 3.2, 0.05,  3.2),
      new THREE.Vector3(-3.2, 0.05,  3.2),
    ];

    function updateSun() {
      sunCam.position.copy(shared.uSunDir.value).multiplyScalar(22);
      sunCam.lookAt(0, 0, -0.5);
      sunCam.updateMatrixWorld(true);
      sunCam.updateProjectionMatrix();
      sunMatrix.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    }
    updateSun();

    return {
      carry: () => stage.projectBox(carryPts),
      enter() {
        resetSim();
      },
      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 3.1, ease.io3);
        const p1 = cue(s, 1, 0.0, 4.9, ease.io3);
        const totalP = clamp(p0 * 0.44 + p1 * 0.56);
        const settle = 1 - cue(s, 1, 3.9, 1.1, ease.io3);
        const animT = s.t * (0.45 + 0.55 * settle) + totalP * 3.4;
        shared.uTime.value = animT;

        // Continuous linear-paced Turing coral morphogenesis evolving visibly across BOTH Beat 0 and Beat 1 (zero mid-deck freeze!)
        targetSimSteps = lerp(260, 1420, p0) + lerp(0, 1200, p1);

        // Gently orbit drifting crimson maple leaves along the calm outer current of the spring basin
        for (const f of floatMeta) {
          const a = f.ang + animT * f.speed;
          dummy.position.set(Math.cos(a) * f.rr, 0.036, Math.sin(a) * f.rr);
          dummy.rotation.set(Math.sin(animT * 1.4 + f.idx) * 0.04, f.yaw + animT * 0.12, Math.cos(animT * 1.2 + f.idx) * 0.04);
          dummy.scale.setScalar(f.sc);
          dummy.updateMatrix();
          leafInst.setMatrixAt(f.idx, dummy.matrix);
        }
        leafInst.instanceMatrix.needsUpdate = true;

        shared.uSunDir.value.set(lerp(-0.62, -0.46, totalP), lerp(0.66, 0.75, totalP), lerp(0.42, 0.46, totalP)).normalize();
        updateSun();

        // Balanced three-quarter orbit keeping FULL stone basin rim framed cleanly above bottom edge (zero y=100% clip!)
        const ang = lerp(-0.34, 0.14, ease.io3(totalP));
        const rad = lerp(12.6, 11.45, ease.io3(totalP));
        const camY = lerp(8.35, 7.05, ease.io3(totalP));
        curTarget = [lerp(-0.32, 0.14, ease.io3(totalP)), lerp(0.02, 0.24, ease.io3(totalP)), lerp(-0.12, -0.48, ease.io3(totalP))];
        const hf = handFloat(s.t, { ampX: 1.6, ampY: 1.2, speed: 0.52, weight: settle * (1 - qOut), seed: 3 });

        stage.look({
          x: Math.sin(ang) * rad,
          y: camY,
          z: Math.cos(ang) * rad,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.22 * settle, 0.12 * settle],
          float: hf,
        });
        shared.uCamPos.value.copy(stage.cam.position);

        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        headline.show(cue(s, 0, 0.08, 1.3, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.12, 1.25, ease.out3) * inGate, { style: "rise", by: "line", q: qText });
        ctx.audio.param("water", 0.24 * (0.55 + 0.45 * totalP) * (1 - qOut), { hold: 0.1 });
      },

      render(out, s) {
        syncSimulationTo(targetSimSteps);
        poolMat.uniforms.tRD.value = rd.read.texture;

        const prevOverride = stage.scene.overrideMaterial;
        const prevFloor = floorMesh.visible;
        const prevPool = poolMesh.visible;
        const prevBezel = bezelMesh.visible;
        const prevStream = streamMesh.visible;
        const prevLeaves = leafInst.visible;
        floorMesh.visible = false;
        poolMesh.visible = false;
        bezelMesh.visible = false;
        streamMesh.visible = false;
        leafInst.visible = false; // prevent unmasked square quad shadows under maple leaves; canopySunlight() supplies organic soft dapple
        stage.scene.overrideMaterial = depthOverrideMat;
        try {
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: true, clearDepth: true });
        } finally {
          stage.scene.overrideMaterial = prevOverride;
          floorMesh.visible = prevFloor;
          poolMesh.visible = prevPool;
          bezelMesh.visible = prevBezel;
          streamMesh.visible = prevStream;
          leafInst.visible = prevLeaves;
        }

        // Pass 3: True mirrored GPU planar reflection across water level y = 0.025 (bamboo spout, inner travertine rim, dappled wall & shoji screen)
        const waterY = 0.025;
        reflCam.fov = stage.cam.fov;
        reflCam.aspect = stage.cam.aspect;
        reflCam.position.set(stage.cam.position.x, waterY * 2.0 - stage.cam.position.y, stage.cam.position.z);
        reflCam.up.set(0, 1, 0);
        reflCam.lookAt(curTarget[0], waterY * 2.0 - curTarget[1], curTarget[2]);
        reflCam.updateProjectionMatrix();
        reflCam.updateMatrixWorld(true);

        shared.uClipY.value = 1.0;
        shared.uCamPos.value.copy(reflCam.position);
        poolMesh.visible = false;
        floorMesh.visible = false;
        bezelMesh.visible = false;
        try {
          bgPass.render(reflRt);
          ctx.gfx.draw(stage.scene, reflCam, reflRt, { clear: false, clearDepth: true });
        } finally {
          poolMesh.visible = true;
          floorMesh.visible = true;
          bezelMesh.visible = true;
          shared.uClipY.value = 0.0;
          shared.uCamPos.value.copy(stage.cam.position);
        }

        stage.render(out, s, {
          bgPass,
          post: {
            exposure: 1.06,
            bloom: 0.24,
            threshold: 0.94,
            radius: 0.80,
            halation: 0.34,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.18,
            saturation: 1.12,
            vignette: 0.18,
            grain: 0.014,
            aperture: 0.0,
          },
        });
        overlay.render(out);
      },

      dispose() {
        ctx.gfx.free(rd);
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
