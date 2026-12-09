/**
 * Scene 05 — `scale` ("开放的尺度。" — Sunlit Open Archive Sanctuary Hero Shot)
 *
 * Full multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Physical Rayleigh/Mie late-afternoon sky + silver-lined cumulus deck (`GLSL_ATMOS`)
 *  - Pass 2: Explicit 2048×2048 orthographic sun shadow map with alpha-tested foliage cards (`sampleShadowPCF`)
 *  - Pass 3: True mirrored GPU planar reflection pass (`reflRt`) reflecting monuments, colonnade warmth,
 *            lacy leaf foliage, curved coastal town + terracotta roofs, craggy limestone mountains,
 *            sailboat, birds, and billowy clouds verbatim into the animated mirror bay
 *  - Pass 4: Hardware 4× MSAA 3D world (`ctx.stage`) with custom GLSL3 micro-surface shaders (`GLSL_SURFACE`):
 *            per-block varied travertine masonry with beveled joints & cornice drip patina, recessed
 *            joint-free honed inscription tablets carrying 1536×1536 chiseled bronze serif numerals,
 *            uninterrupted fluted backlit alabaster daylight wings, deep recessed colonnades with warm
 *            amber arched reading-hall windows spilling bounce glow onto terrace steps, uniquely seeded
 *            branching cypress & olive trees built from layered alpha-cutout botanical leaf-sprig cards,
 *            articulated human scale figures casting grounded shadows, curved bay quay with dusk-lit
 *            hillside village, distant craggy stratified Dolomite-style ridges, gliding sailboat with wake
 *  - Pass 5: Restraint-tuned volumetric golden afternoon sun shafts + `gfx.post()`
 *            (selective Poisson DoF, 6-mip Bloom, warm Kodak-style film Halation, AgX, FXAA 3.11)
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
import { opticalFocus, vernierSnap } from "../lookdev.js";

const SKY_FRAG =
  GLSL_COLOR +
  GLSL_ATMOS +
  `
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunCol;
uniform float uCloudShift;
uniform float uQuietTitle;

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 viewPos = uInvProj * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(viewPos.xyz / max(viewPos.w, 1e-4), 0.0)).xyz);
  vec3 s = normalize(uSunDir);
  vec3 sunHorizonDir = normalize(vec3(-0.78, 0.22, -0.58));

  float elev = clamp(rd.y, 0.0, 1.0);
  vec3 midAzure = toLin(vec3(0.19, 0.45, 0.77));
  vec3 sky = mix(uHorizon, midAzure, smoothstep(0.0, 0.26, elev));
  sky = mix(sky, uZenith, smoothstep(0.20, 0.72, elev));

  // Warm golden-hour solar scatter belt sweeping across the western horizon
  float mu = max(dot(rd, sunHorizonDir), 0.0);
  float horizonGlow = exp(-abs(rd.y - 0.008) * 10.5);
  float g = 0.72;
  float mie = (1.0 - g * g) / (4.0 * 3.14159265 * pow(max(1.0 + g * g - 2.0 * g * mu, 0.03), 1.5));
  sky += uSunCol * (mie * 0.085 + pow(mu, 5.5) * 0.34 * (0.30 + 0.70 * horizonGlow));
  sky += vec3(1.22, 0.88, 0.50) * horizonGlow * 0.38 * (0.28 + 0.72 * pow(mu, 1.8));

  // Gentle protective deep cerulean gradient strictly behind the upper-left headline & subtitle
  float titleZone = smoothstep(0.08, 0.28, rd.y) * smoothstep(0.26, -0.34, ndc.x) * uQuietTitle;
  sky = mix(sky, toLin(vec3(0.038, 0.175, 0.46)), titleZone * 0.68);

  // Subtle high backlit wispy cirrus arcs (kept out of title zone)
  if (rd.y > 0.02) {
    float cDist = 115.0 / sqrt(rd.y * rd.y + 0.032);
    vec2 cUv = rd.xz * cDist * 0.0046 + vec2(uCloudShift * 0.65, 1.8);
    float cn = _atFbm(cUv * vec2(1.05, 2.3) + _atFbm(cUv * 0.8) * 0.85);
    float ca = smoothstep(0.57, 0.85, cn) * smoothstep(0.06, 0.26, rd.y) * (1.0 - smoothstep(0.42, 0.74, rd.y));
    vec3 cCol = mix(vec3(1.16, 1.08, 0.96), vec3(1.56, 1.24, 0.82), pow(mu, 2.0));
    sky = mix(sky, cCol, ca * 0.36 * (1.0 - titleZone * 0.94));
  }

  // Sculpted crisp backlit afternoon cumulus bank with warm golden crowns & deep cool bases
  if (rd.y > 0.002) {
    float dist = 56.0 / sqrt(rd.y * rd.y + 0.018);
    vec2 cp = (rd.xz * dist + vec2(38.0 + uCloudShift * 26.0, -22.0 + uCloudShift * 6.0)) * 0.0098;
    vec2 warp = vec2(_atFbm(cp * 0.65 + vec2(1.2, 0.5)), _atFbm(cp * 0.65 + vec2(5.7, 2.9)));
    float n1 = _atFbm(cp + warp * 0.78);
    float n2 = _atFbm(cp * 2.55 + warp * 0.42);
    float n3 = _atFbm(cp * 5.4 - warp * 0.25);
    float billow = n1 * 0.64 + n2 * 0.26 + n3 * 0.10;
    float dens = smoothstep(0.47, 0.66, billow);

    vec2 towardSun = normalize(vec2(-0.88, -0.35)) * 0.16;
    float occ1 = _atFbm(cp + towardSun + warp * 0.70);
    float occ2 = _atFbm(cp + towardSun * 2.3 + warp * 0.60);
    float crest = clamp(0.50 + (n1 - occ1) * 2.85 + (n1 - occ2) * 1.45 - smoothstep(0.50, 0.82, occ1) * 0.48, 0.0, 1.0);
    float crispRim = smoothstep(0.48, 0.92, crest) * smoothstep(0.95, 0.20, dens) * (0.68 + 1.05 * pow(mu, 2.0));

    vec3 cShadow = toLin(vec3(0.20, 0.32, 0.52)) * 0.58;
    vec3 cMid = toLin(vec3(0.76, 0.80, 0.88)) * 0.98;
    vec3 cLit = vec3(1.74, 1.50, 1.14);
    vec3 cCol = mix(cShadow, cMid, smoothstep(0.0, 0.44, crest));
    cCol = mix(cCol, cLit, smoothstep(0.34, 0.90, crest));
    cCol += vec3(1.92, 1.44, 0.82) * crispRim;

    float bandFade = smoothstep(0.006, 0.075, rd.y) * (1.0 - smoothstep(0.24, 0.43, rd.y));
    float keepTitleClean = 1.0 - smoothstep(0.065, 0.19, rd.y) * smoothstep(0.28, -0.22, ndc.x) * 0.98 * uQuietTitle;
    sky = mix(sky, cCol, clamp(dens * bandFade * keepTitleClean * 0.95, 0.0, 0.96));
  }

  // Luminous golden-mist cushion behind distant alpine mountain valleys
  float lowHaze = exp(-abs(rd.y - 0.004) * 30.0);
  sky = mix(sky, mix(uHorizon * 1.05, vec3(1.48, 1.18, 0.76), pow(mu, 1.9) * 0.72), lowHaze * 0.56);

  o = vec4(max(sky, vec3(0.0)), 1.0);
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
out vec3 vLocalPos;
out vec3 vWorldN;
out vec2 vUv;
out vec4 vShadowCoord;
out vec4 vClipPos;
out vec3 vTint;

void main() {
  mat4 worldMat = modelMatrix;
  vTint = vec3(1.0);
  #ifdef USE_INSTANCING
    worldMat = modelMatrix * instanceMatrix;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
  #endif
  vec4 wp = worldMat * vec4(position, 1.0);
  vec3 wn = normalize(mat3(worldMat) * normal);
  vWorldPos = wp.xyz;
  vLocalPos = position;
  vWorldN = wn;
  vUv = uv;
  vShadowCoord = uSunMatrix * vec4(wp.xyz + wn * 0.06, 1.0);
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

const STONE_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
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
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform vec3 uBaseColor;
uniform vec2 uTileSize;
uniform float uRough;
uniform float uFogStart;
uniform float uFogDensity;
uniform float uCausticAmt;
uniform float uWindowMode;
uniform float uColonnadeMode;
uniform float uGlowPower;
uniform float uLanternCenters[3];
uniform float uLanternGains[3];
uniform float uCloudSweepX;
uniform float uClipY;
uniform float uTime;

// Rich per-block ashlar travertine with subtle warm/cool block diversity & beveled directional seam normal
void travertineAshlar(vec2 p, vec2 tile, out vec3 toneShift, out float grainVal, out vec2 bevelSlope, out float seamMask) {
  vec2 safeT = max(tile, vec2(0.05));
  vec2 gp = p / safeT;
  float row = floor(gp.y);
  gp.x += mod(row, 2.0) * 0.5 + (_sfHash(vec2(row, 3.1)) - 0.5) * 0.16;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);

  float edgeL = f.x * safeT.x;
  float edgeR = (1.0 - f.x) * safeT.x;
  float edgeB = f.y * safeT.y;
  float edgeT = (1.0 - f.y) * safeT.y;
  float dEdge = min(min(edgeL, edgeR), min(edgeB, edgeT));
  float fw = max(length(fwidth(p)) * 0.80, 0.007);
  seamMask = 1.0 - smoothstep(0.005, 0.005 + fw + 0.012, dEdge);

  float bevelW = 0.055 + fw;
  float bx = (1.0 - smoothstep(0.005, bevelW, edgeL)) - (1.0 - smoothstep(0.005, bevelW, edgeR));
  float by = (1.0 - smoothstep(0.005, bevelW, edgeB)) - (1.0 - smoothstep(0.005, bevelW, edgeT));
  bevelSlope = vec2(bx, by) * (1.0 - seamMask * 0.6);

  // Per-block ivory / warm buff / cool limestone tonal diversity
  float h1 = _sfHash(cell);
  float h2 = _sfHash(cell + vec2(17.3, 41.7));
  vec3 warmStone = vec3(1.10, 1.03, 0.92);
  vec3 coolStone = vec3(0.90, 0.93, 0.98);
  toneShift = mix(coolStone, warmStone, h1) * (0.86 + h2 * 0.28);

  float strata = (_sfFbm(vec2(p.x * 0.42 + cell.y * 4.3 + h1 * 9.0, p.y * 3.8 + _sfNoise(p * 1.6) * 0.4)) - 0.5) * 0.24;
  float pores = smoothstep(0.69, 0.88, _sfNoise(vec2(p.x * 13.0 + h2 * 5.0, p.y * 34.0))) * -0.17;
  float micro = (_sfNoise(p * 22.0) - 0.5) * 0.07;
  grainVal = clamp(0.86 + strata + pores + micro - seamMask * 0.34, 0.20, 1.14);
}

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.04) discard;

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 absN = abs(N);

  vec2 stUv = absN.y > 0.72
    ? vWorldPos.xz
    : (absN.x > absN.z ? vWorldPos.zy : vWorldPos.xy);

  vec3 blockTint;
  float grain;
  vec2 bev;
  float seam;
  if (uWindowMode > 0.5) {
    // Fine-grain Mediterranean lime plaster / stucco for distant coastal village (zero oversized bricks!)
    float stucco = _sfFbm(stUv * 1.45) * 0.65 + _sfNoise(stUv * 7.5) * 0.35;
    float baseAge = smoothstep(0.0, 1.35, vWorldPos.y - 0.3);
    blockTint = mix(vec3(0.86, 0.84, 0.80), vec3(1.04, 1.02, 0.98), baseAge);
    grain = clamp(0.82 + (stucco - 0.5) * 0.22, 0.62, 1.04);
    bev = vec2(0.0);
    seam = 0.0;
  } else {
    travertineAshlar(stUv, uTileSize, blockTint, grain, bev, seam);
  }

  // Subtle vertical rainwater patina staining beneath overhanging cornices
  float macro = (_sfFbm(vec2(vWorldPos.x * 0.13 + vWorldPos.z * 0.10, vWorldPos.y * 0.24)) - 0.5) * 0.16;
  float streakNoise = _sfFbm(vec2(stUv.x * 2.15, stUv.y * 0.26));
  float corniceDrip =
    exp(-max(0.0, 15.1 - vWorldPos.y) * 0.95) * step(vWorldPos.y, 15.20) +
    exp(-max(0.0, 11.3 - vWorldPos.y) * 1.00) * step(vWorldPos.y, 11.40) +
    exp(-max(0.0,  8.8 - vWorldPos.y) * 1.05) * step(vWorldPos.y,  8.90) +
    exp(-max(0.0,  4.2 - vWorldPos.y) * 1.00) * step(vWorldPos.y,  4.28);
  float patina = 1.0 - clamp(corniceDrip * (0.38 + 0.62 * streakNoise) * 0.32 * (1.0 - absN.y) * step(uWindowMode, 0.5), 0.0, 0.36);

  vec3 up = absN.y < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, N));
  vec3 B = cross(N, T);
  vec3 bumpedN = perturbNormal2(N, stUv, 2.3, 0.072 * (1.0 - seam * 0.5));
  bumpedN = normalize(bumpedN + T * bev.x * 0.24 - B * bev.y * 0.24);

  vec3 albedo = uBaseColor * vTint * blockTint * clamp(grain + macro, 0.24, 1.16) * patina;
  float roughBreak = _sfFbm(stUv * 0.85);
  float rough = clamp(uRough + (roughBreak - 0.5) * 0.26 + seam * 0.22 + (1.0 - grain) * 0.14, 0.18, 0.96);
  float f0 = 0.04;
  vec3 emissive = vec3(0.0);

  // Human-scale tall recessed Mediterranean villa windows with stone sills, sky glint & sparse warm lamps
  if (uWindowMode > 0.5 && absN.y < 0.55) {
    float sideCoord = absN.x > absN.z ? vWorldPos.z : vWorldPos.x;
    float wy = fract(vWorldPos.y * 1.08);
    float wx = fract(sideCoord * 1.48);
    vec2 wCell = vec2(floor(sideCoord * 1.48), floor(vWorldPos.y * 1.08));
    float win = smoothstep(0.24, 0.29, wy) * (1.0 - smoothstep(0.74, 0.79, wy))
              * smoothstep(0.28, 0.33, wx) * (1.0 - smoothstep(0.68, 0.73, wx))
              * step(0.85, vWorldPos.y);
    float sill = smoothstep(0.18, 0.22, wy) * (1.0 - smoothstep(0.24, 0.27, wy))
               * smoothstep(0.23, 0.27, wx) * (1.0 - smoothstep(0.73, 0.77, wx))
               * step(0.85, vWorldPos.y);
    float lintel = smoothstep(0.78, 0.80, wy) * (1.0 - smoothstep(0.84, 0.87, wy))
                 * smoothstep(0.27, 0.31, wx) * (1.0 - smoothstep(0.69, 0.73, wx))
                 * step(0.85, vWorldPos.y);
    float existMask = step(0.18, _sfHash(wCell * 1.7 + floor(vWorldPos.xz * 0.35)));
    win *= existMask;
    sill *= existMask;
    lintel *= existMask;
    float litProb = step(0.86, _sfHash(wCell + floor(vWorldPos.xz * 0.25)));
    vec3 skyTint = mix(toLin(vec3(0.04, 0.08, 0.14)), toLin(vec3(0.22, 0.36, 0.52)), wy * 0.65);
    albedo = mix(albedo, skyTint, win * 0.94);
    albedo = mix(albedo, toLin(vec3(0.92, 0.88, 0.82)), sill * 0.65);
    albedo *= 1.0 - lintel * 0.42;
    rough = mix(rough, 0.08, win);
    f0 = mix(f0, 0.22, win);
    emissive += vec3(2.4, 1.32, 0.42) * win * litProb * (0.45 + 0.55 * (1.0 - max(dot(N, L), 0.0))) * 0.72;
  }

  // Deep architectural ground-floor archive interior with arched mullions & warm hearth glow
  if (uColonnadeMode > 0.5 && absN.y < 0.6) {
    float bayX = fract(vUv.x * 4.0) * 2.0 - 1.0;
    float bayY = vUv.y;
    float archCenterY = 0.62;
    float inRect = step(abs(bayX), 0.56) * step(0.10, bayY) * step(bayY, archCenterY);
    float inArch = step(length(vec2(bayX / 0.56, (bayY - archCenterY) / 0.26)), 1.0) * step(archCenterY, bayY);
    float opening = clamp(inRect + inArch, 0.0, 1.0);
    // Fine dark bronze arched reading-hall window mullions framing glowing amber interior glass
    float vMullion = mix(0.10, 1.0, smoothstep(0.035, 0.065, abs(bayX)));
    float hMullion1 = mix(0.14, 1.0, smoothstep(0.018, 0.034, abs(bayY - 0.36)));
    float hMullion2 = mix(0.10, 1.0, smoothstep(0.018, 0.034, abs(bayY - 0.62)));
    float depthGrad = mix(1.18, 0.38, bayY) * (0.65 + 0.35 * (1.0 - bayX * bayX));
    float frameShadow = smoothstep(0.56, 0.38, abs(bayX));
    vec3 warmHearth = mix(vec3(2.9, 1.42, 0.36), vec3(1.1, 0.46, 0.12), bayY);
    emissive += warmHearth * opening * vMullion * hMullion1 * hMullion2 * depthGrad * frameShadow * uGlowPower;
    // Soft deep charcoal coffered wall surrounding arched reading windows
    albedo *= 0.28;
  }

  // Pronounced darkened glossy wet capillary band hugging the plinth waterline (y = 0..0.72 m)
  float wet = 1.0 - smoothstep(0.02, 0.74, vWorldPos.y);
  float wetWave = 1.0 - smoothstep(0.0, 0.15, vWorldPos.y + sin(vWorldPos.x * 3.8 + uTime * 2.0) * 0.022);
  albedo *= mix(1.0, 0.20, wet * 0.95);
  rough = mix(rough, 0.06, wet);
  f0 = mix(f0, 0.18, wet);

  // Plinth contact occlusion + colonnade soffit occlusion + ashlar mortar shadow
  float hAo = mix(0.28, 1.0, smoothstep(-0.04, 2.8, vWorldPos.y));
  float loggiaCeil = 1.0 - 0.42 * exp(-max(0.0, 4.22 - vWorldPos.y) * 2.8) * step(vWorldPos.y, 4.24);
  float ao = clamp(hAo * loggiaCeil * (1.0 - seam * 0.54), 0.12, 1.0);

  // Sweeping Beat-0 dramatic cloud-break shadow clearing left -> right across the sanctuary
  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float sunCloudMask = mix(0.24, 1.0, cloudBreak);

  float slopeBias = max(0.0014 * (1.0 - max(dot(N, L), 0.0)), 0.0005);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, slopeBias, 2.2) * sunCloudMask;

  vec3 col = hemiBounceLight(
    bumpedN, L, V, albedo,
    uSunCol, uSkyCol, uGroundCol,
    rough, f0, ao, 0.0, vec3(0.0), shadow
  ) + emissive;

  // Warm golden reading-hall light pools spilling outward onto terrace plinth pavers & front stairs
  if (uCausticAmt > 0.05 && vWorldPos.y > 0.02 && vWorldPos.y < 4.5) {
    float yBand = 1.0 - smoothstep(1.05, 4.35, vWorldPos.y);
    for (int i = 0; i < 3; i++) {
      float cx = uLanternCenters[i];
      float cz = i == 0 ? -1.1 : (i == 1 ? -5.2 : -9.0);
      float d2 = dot(vWorldPos.xz - vec2(cx, cz), vWorldPos.xz - vec2(cx, cz));
      float pool = exp(-d2 * 0.075) * yBand * uLanternGains[i];
      float facingPool = absN.y > 0.5 ? 1.0 : 0.42;
      col += vec3(1.55, 0.78, 0.24) * albedo * pool * facingPool * 0.95;
    }
  }

  // Upward shimmering golden water caustics grazing shaded lower stone courses
  if (uCausticAmt > 0.01 && absN.y < 0.65 && vWorldPos.y > 0.0 && vWorldPos.y < 6.8) {
    float cFade = (1.0 - smoothstep(0.6, 6.6, vWorldPos.y)) * smoothstep(0.0, 0.42, vWorldPos.y);
    float nA = _sfFbm(vWorldPos.xz * 0.95 + vec2(uTime * 0.45, vWorldPos.y * 0.4));
    float nB = _sfFbm(vWorldPos.xz * 1.45 - vec2(uTime * 0.35, -vWorldPos.y * 0.35));
    float caust = pow(clamp(1.0 - abs(nA - nB) * 5.2, 0.0, 1.0), 3.0);
    col += vec3(1.28, 0.92, 0.52) * albedo * caust * cFade * uCausticAmt * 0.55;
  }

  // Keep dark hairline sparkle foam lip right where stone base meets reflecting harbor
  col += vec3(1.18, 1.14, 1.06) * wetWave * 0.26 * step(uWindowMode, 0.5);

  float fres = pow(1.0 - max(dot(bumpedN, V), 0.0), 4.2);
  col += mix(uSkyCol * 0.36, uSunCol * 0.24, clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0)) * fres * (0.08 + 0.36 * wet);

  float dist = max(0.0, length(vWorldPos - uCamPos) - uFogStart);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), uFogDensity);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Smooth joint-free recessed honed limestone tablet bearing high-res chiseled inlaid brushed-bronze serif numerals
const TABLET_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
out vec4 o;

uniform sampler2D tShadow;
uniform sampler2D tLabel;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform vec3 uTabletColor;
uniform vec3 uBronzeInk;
uniform float uReveal;
uniform float uCloudSweepX;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.04) discard;

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 T = normalize(cross(up, N));
  vec3 B = cross(N, T);

  // Subtle honed seamless travertine mineral grain (ZERO brick mortar joints crossing glyphs!)
  float vein = _sfFbm(vec2(vWorldPos.x * 0.65, vWorldPos.y * 2.4 + _sfNoise(vWorldPos.xy * 1.5) * 0.38));
  float pulp = paperGrain(vWorldPos.xy * 0.68);
  float honed = clamp(0.88 + (vein - 0.5) * 0.12 + (pulp - 0.5) * 0.09, 0.72, 1.04);

  // Soft physical beveled recess frame darkening top & left edges (matching upper-left raking sun!)
  float padX = 0.055;
  float padY = 0.055;
  float dLeft = smoothstep(0.0, padX, vUv.x);
  float dRight = smoothstep(0.0, padX, 1.0 - vUv.x);
  float dTop = smoothstep(0.0, padY, 1.0 - vUv.y);
  float dBot = smoothstep(0.0, padY, vUv.y);
  float recessShadow = mix(0.46, 1.0, dLeft) * mix(0.48, 1.0, dTop);
  float recessCatch = (1.0 - smoothstep(0.0, 0.026, 1.0 - vUv.x)) + (1.0 - smoothstep(0.0, 0.026, vUv.y));
  float innerBorder = (1.0 - smoothstep(0.004, 0.011, abs(min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)) - 0.058)));

  // Crisp 2048×2048 multi-tap gradient for genuine extruded inlaid brushed-bronze bevel lighting
  vec2 px = vec2(1.0) / vec2(textureSize(tLabel, 0)) * 2.6;
  float aC = texture(tLabel, vUv).a;
  float aL = texture(tLabel, vUv - vec2(px.x, 0.0)).a;
  float aR = texture(tLabel, vUv + vec2(px.x, 0.0)).a;
  float aD = texture(tLabel, vUv - vec2(0.0, px.y)).a;
  float aU = texture(tLabel, vUv + vec2(0.0, px.y)).a;

  // Tight diagonal contact shadow cast lower-right by raised inlaid bronze letters (matching upper-left sun)
  float dropMask = texture(tLabel, clamp(vUv + vec2(-px.x * 3.0, px.y * 3.0), 0.0, 1.0)).a;

  float wipe = smoothstep(0.0, 0.20, uReveal * 1.20 - (vUv.x * 0.45 + (1.0 - vUv.y) * 0.55));
  float ink = smoothstep(0.28, 0.72, aC) * wipe;
  float glyphShadow = clamp(dropMask * (1.0 - ink) * wipe, 0.0, 1.0);
  vec2 bevelG = vec2(aR - aL, aU - aD) * wipe;

  vec3 bumpedN = perturbNormal2(N, vWorldPos.xy, 3.2, 0.022 * (1.0 - ink * 0.9));
  bumpedN = normalize(bumpedN - T * bevelG.x * 0.92 + B * bevelG.y * 0.92);

  vec3 stoneAlb = uTabletColor * mix(honed, 0.94, ink * 0.85);
  vec3 warmLip = vec3(1.24, 1.12, 0.90);
  // Gleaming brushed dark-bronze metallic specular rim strictly along upper-left sunward glyph facets
  float rimSpec = clamp((bevelG.x * 0.82 - bevelG.y * 0.72) * 2.35, 0.0, 1.0) * aC * wipe;
  float brushMetal = 0.92 + 0.12 * sin(vWorldPos.y * 42.0 + vWorldPos.x * 16.0);
  vec3 bronzeAlb = uBronzeInk * brushMetal + toLin(vec3(0.88, 0.68, 0.36)) * rimSpec * 1.95;

  vec3 albedo = mix(stoneAlb, toLin(vec3(0.56, 0.42, 0.22)), innerBorder * 0.86);
  albedo = mix(albedo, bronzeAlb, ink);
  albedo += stoneAlb * warmLip * clamp(recessCatch, 0.0, 1.0) * 0.38;

  float rough = mix(0.60 + (1.0 - pulp) * 0.14, 0.19, max(ink, innerBorder * 0.85));
  float f0 = mix(0.045, 0.52, max(ink, innerBorder * 0.85));
  float ao = clamp(recessShadow * (1.0 - glyphShadow * 0.76) * (1.0 - ink * 0.18), 0.10, 1.0);

  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0011, 2.0) * mix(0.24, 1.0, cloudBreak);

  vec3 col = hemiBounceLight(
    bumpedN, L, V, albedo,
    uSunCol, uSkyCol, uGroundCol,
    rough, f0, ao, 0.0, vec3(0.0), shadow
  );

  // Subtle metallic grazing highlight catching sunlight along upper-left edge of every bronze glyph
  col += vec3(1.75, 1.30, 0.68) * rimSpec * 0.68 * (0.28 + 0.72 * shadow);

  float dist = max(0.0, length(vWorldPos - uCamPos) - 34.0);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), 0.0024);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Clean, uninterrupted tall fluted translucent veined alabaster-glass daylight wing (zero horizontal banding!)
const ALABASTER_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
out vec4 o;

uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uCloudSweepX;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.04) discard;

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  float fluteFreq = 18.0;
  float flute = sin(vUv.x * 3.14159265 * fluteFreq);
  float fluteGrad = cos(vUv.x * 3.14159265 * fluteFreq);
  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
  N = normalize(N + T * fluteGrad * 0.28);

  float vein = _sfFbm(vec2(vWorldPos.x * 0.72 + vWorldPos.z * 0.72, vWorldPos.y * 0.26 + _sfNoise(vWorldPos.xy * 1.1) * 0.45));
  vec3 albedo = toLin(mix(vec3(0.95, 0.90, 0.80), vec3(0.80, 0.71, 0.58), smoothstep(0.28, 0.78, vein)));
  vec3 sssCol = vec3(0.92, 0.58, 0.22) * (0.62 + 0.38 * (1.0 - vein));

  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float shadow = mix(0.28, 1.0, cloudBreak);

  vec3 col = hemiBounceLight(
    N, L, V, albedo,
    uSunCol * 0.52, uSkyCol * 0.88, uGroundCol,
    0.26, 0.055, 0.86 + flute * 0.11, 0.14 * shadow, sssCol, shadow
  );

  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  vec3 skyR = skyRadiance(reflect(-V, N), L, toLin(vec3(0.05, 0.21, 0.52)), uFogCol, vec3(1.25, 0.96, 0.62));
  col += skyR * fres * 0.28;
  col *= mix(0.80, 1.08, smoothstep(2.0, 16.0, vWorldPos.y));

  float dist = max(0.0, length(vWorldPos - uCamPos) - 34.0);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), 0.0024);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const BRONZE_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec4 vShadowCoord;
out vec4 o;

uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform vec3 uBaseColor;
uniform float uCloudSweepX;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.04) discard;

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float brush = (_sfNoise(vec2(vWorldPos.x * 20.0, vWorldPos.y * 5.0)) - 0.5) * 0.16;
  vec3 metalCol = uBaseColor * (0.9 + brush);
  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.001, 1.8) * mix(0.24, 1.0, cloudBreak);
  float ndl = max(dot(N, L), 0.0);
  float ndh = max(dot(N, H), 0.0);
  float fres = 0.22 + 0.78 * pow(1.0 - max(dot(N, V), 0.0), 3.6);

  vec3 refl = skyRadiance(reflect(-V, N), L, toLin(vec3(0.06, 0.23, 0.52)), uFogCol, vec3(1.35, 1.02, 0.65));
  vec3 col = metalCol * (mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) * 0.45 + uSunCol * ndl * shadow * 0.52);
  col += metalCol * pow(ndh, 42.0) * uSunCol * 3.1 * shadow;
  col += refl * metalCol * fres * 0.52;
  // Crisp warm solar shoulder rim on articulated dark figures & railings
  col += vec3(1.15, 0.85, 0.48) * pow(1.0 - max(dot(N, V), 0.0), 3.2) * max(dot(N, L) + 0.35, 0.0) * 0.18 * shadow;

  float dist = max(0.0, length(vWorldPos - uCamPos) - 34.0);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), 0.0024);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Alpha-tested botanical foliage card vertex shader with subtle continuous breeze flutter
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
  mat4 worldMat = modelMatrix * instanceMatrix;
  vec3 lp = position;
  float seed = worldMat[3].x * 1.7 + worldMat[3].z * 2.3 + worldMat[3].y * 0.9;
  float sway = sin(uTime * 1.65 + seed) * 0.048 * (uv.y);
  lp.x += sway;
  lp.z += cos(uTime * 1.25 + seed * 1.3) * 0.032 * (uv.y);
  vec4 wp = worldMat * vec4(lp, 1.0);
  // Blend card normal gently upward/outward like spherical botanical crown lighting
  vec3 rawN = normalize(mat3(worldMat) * normal);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mix(rawN, vec3(0.0, 1.0, 0.0), 0.38));
  vUv = uv;
  vTint = instanceColor;
  vShadowCoord = uSunMatrix * vec4(wp.xyz + vWorldN * 0.08, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const LEAF_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
in vec3 vTint;
out vec4 o;

uniform sampler2D tSprig;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uCloudSweepX;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.04) discard;
  vec4 tex = texture(tSprig, vUv);
  if (tex.a < 0.44) discard;

  vec3 N = normalize(gl_FrontFacing ? vWorldN : -vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  float leafTone = tex.r; // subtle per-leaf brightness baked inside procedural botanical texture
  vec3 deepPine = toLin(vec3(0.032, 0.092, 0.052));
  vec3 midOlive = toLin(vec3(0.105, 0.208, 0.096));
  vec3 tipGold = toLin(vec3(0.285, 0.395, 0.145));
  vec3 base = mix(deepPine, midOlive, smoothstep(0.16, 0.62, leafTone));
  base = mix(base, tipGold, smoothstep(0.56, 0.94, leafTone)) * vTint;

  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0018, 2.0) * mix(0.28, 1.0, cloudBreak);
  float crownAo = mix(0.36, 1.0, clamp(vUv.y * 0.62 + tex.g * 0.56, 0.0, 1.0));

  float wrapSun = clamp(dot(N, L) * 0.60 + 0.44, 0.0, 1.0);
  vec3 direct = base * uSunCol * 0.48 * wrapSun * shadow;
  vec3 amb = base * mix(uGroundCol * 0.72, uSkyCol * 0.82, N.y * 0.5 + 0.5) * crownAo;
  float backlit = pow(clamp(dot(V, -L), 0.0, 1.0), 2.2) * 0.45 + wrapSun * 0.55;
  vec3 trans = toLin(vec3(0.38, 0.54, 0.16)) * uSunCol * 0.085 * backlit * tex.g * shadow;

  vec3 col = direct + amb + trans;
  float dist = max(0.0, length(vWorldPos - uCamPos) - 32.0);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), 0.0038);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Craggy stratified alpine limestone ridges with crisp matching 3/4 golden-hour sunlit faces vs cool cobalt shadows
const MOUNTAIN_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
out vec4 o;

uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.1) discard;

  // Crisp fractured geological plane normals blended with smooth interpolated ridge normal
  vec3 faceN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
  vec3 N = normalize(mix(normalize(vWorldN), faceN, 0.38));
  vec3 L = normalize(uSunDir);

  float warp = _sfFbm(vWorldPos.xz * 0.026) * 2.8;
  float strata = _sfFbm(vec2(vWorldPos.x * 0.032 + warp * 0.18, vWorldPos.y * 0.46 + warp));
  float ledge = smoothstep(0.56, 0.86, fract(vWorldPos.y * 0.32 + strata * 1.4));
  float crag = _sfFbm(vWorldPos.xz * 0.14 + vWorldPos.y * 0.12) - 0.5;
  N = normalize(N + vec3((strata - 0.5) * 0.58 + crag * 0.38, ledge * 0.24, (crag - 0.1) * 0.48));

  float slope = clamp(N.y, 0.0, 1.0);
  float elev = smoothstep(3.0, 23.0, vWorldPos.y + (strata - 0.5) * 5.0);
  vec3 pineBelt = toLin(vec3(0.085, 0.148, 0.118));
  vec3 darkSlate = toLin(vec3(0.30, 0.31, 0.33));
  vec3 paleDolomite = toLin(vec3(0.84, 0.79, 0.71));
  vec3 chalkSnow = toLin(vec3(0.96, 0.94, 0.91));

  vec3 rock = mix(darkSlate, paleDolomite, smoothstep(0.24, 0.78, strata));
  vec3 albedo = mix(rock, pineBelt, smoothstep(0.48, 0.80, slope) * (1.0 - elev * 0.88));
  albedo = mix(albedo, chalkSnow, smoothstep(0.55, 0.92, elev) * clamp(ledge * 0.55 + smoothstep(0.52, 0.82, slope) * 0.75, 0.0, 1.0));

  float ndl = max(dot(N, L), 0.0);
  vec3 coolShadow = toLin(vec3(0.14, 0.28, 0.50)) * 0.66;
  vec3 col = albedo * (coolShadow + uSunCol * 0.40 * ndl);

  float dist = max(0.0, length(vWorldPos - uCamPos) - 34.0);
  // Extra delicate mist behind right distance so Tower 3 separates cleanly from shoreline ridge
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.44, 1.16, 0.80), 0.0049);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Full-world planar mirror reflecting bay water with isotropic capillary micro-ripples & sailboat wake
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
uniform vec3 uFogCol;
uniform vec2 uBoatPos;
uniform float uCloudSweepX;
uniform float uTime;

vec2 rot2D(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float bayShoreDist(vec2 xz) {
  // Smooth organic curved bay matching the stepped coastal stone embankment
  float shoreZ = -26.5 + 0.0038 * xz.x * xz.x + sin(xz.x * 0.075) * 2.2 + cos(xz.x * 0.16) * 0.85;
  return xz.y - shoreZ;
}

float islandFootprint(vec2 xz) {
  vec2 p0 = rot2D(xz - vec2( 2.0,  -3.2), -0.24);
  vec2 p1 = rot2D(xz - vec2(10.6,  -7.2), -0.27);
  vec2 p2 = rot2D(xz - vec2(17.3, -10.1), -0.29);
  vec2 pb = rot2D(xz - vec2(9.8,  -6.8), -0.42);
  vec2 q0 = abs(p0) - vec2(4.78, 4.14);
  vec2 q1 = abs(p1) - vec2(4.32, 3.78);
  vec2 q2 = abs(p2) - vec2(4.08, 3.60);
  vec2 qb = abs(pb) - vec2(8.2, 1.48);
  float d0 = length(max(q0, 0.0)) + min(max(q0.x, q0.y), 0.0);
  float d1 = length(max(q1, 0.0)) + min(max(q1.x, q1.y), 0.0);
  float d2 = length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0);
  float db = length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0);
  return min(min(min(d0, d1), d2), db);
}

// Isotropic multi-octave capillary + broad swell slope (zero parallel diagonal grid streaks!)
vec2 organicWaterSlope(vec2 xz, float t) {
  float e = 0.07;
  vec2 pA = xz * vec2(0.32, 0.56) + vec2(t * 0.34, t * 0.14);
  vec2 pB = rot2D(xz, 1.12) * vec2(0.68, 1.05) + vec2(-t * 0.42, t * 0.28);
  vec2 pC = rot2D(xz, -0.74) * vec2(1.75, 2.55) + vec2(t * 0.68, -t * 0.52);
  float h0 = _sfFbm(pA) * 0.56 + _sfFbm(pB) * 0.28 + _sfNoise(pC) * 0.16;
  float hx = _sfFbm(pA + vec2(e * 0.32, 0.0)) * 0.56 + _sfFbm(pB + rot2D(vec2(e, 0.0), 1.12) * vec2(0.68, 1.05)) * 0.28 + _sfNoise(pC + rot2D(vec2(e, 0.0), -0.74) * vec2(1.75, 2.55)) * 0.16;
  float hz = _sfFbm(pA + vec2(0.0, e * 0.56)) * 0.56 + _sfFbm(pB + rot2D(vec2(0.0, e), 1.12) * vec2(0.68, 1.05)) * 0.28 + _sfNoise(pC + rot2D(vec2(0.0, e), -0.74) * vec2(1.75, 2.55)) * 0.16;
  return vec2(hx - h0, hz - h0) / e;
}

void main() {
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float dist = length(vWorldPos - uCamPos);

  float atten = mix(1.0, 0.22, smoothstep(10.0, 82.0, dist));
  vec2 slope = organicWaterSlope(vWorldPos.xz, uTime) * 0.14 * atten;

  // Pronounced crisp expanding Kelvin V-wake ribbon trailing smoothly behind the gliding sunlit sailboat
  vec2 relB = vWorldPos.xz - uBoatPos;
  float wakeFoam = 0.0;
  if (relB.x < 0.3 && relB.x > -24.0) {
    float back = max(0.0, -relB.x);
    float arm = abs(abs(relB.y) - back * 0.25);
    float env = exp(-back * 0.075) * smoothstep(0.0, 0.45, back);
    float wave = cos(arm * 6.2 - uTime * 3.6);
    float band = exp(-arm * arm / (0.18 + back * 0.055)) * env;
    float centerTrail = exp(-relB.y * relB.y / (0.16 + back * 0.025)) * exp(-back * 0.14) * smoothstep(0.0, 0.35, back);
    slope.y += wave * band * 0.12 * sign(relB.y);
    wakeFoam = clamp((smoothstep(0.20, 0.88, wave * 0.5 + 0.5) * band * 1.05 + centerTrail * 0.58), 0.0, 0.92);
  }

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y * 1.45));
  float ndv = max(dot(N, V), 0.02);
  float fres = clamp(0.07 + 0.93 * pow(1.0 - ndv, 3.8), 0.07, 0.96);

  // Sample true GPU mirrored planar reflection of the ENTIRE 3D scene & sky
  vec2 screenUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 reflUv = vec2(screenUv.x, 1.0 - screenUv.y);
  vec2 distort = vec2(slope.x * 0.15, slope.y * 0.28) * mix(1.0, 0.35, smoothstep(12.0, 72.0, dist));
  // Subtle horizontal 3-tap tap softens jagged high-contrast reflection crests naturally
  vec3 r0 = texture(tRefl, clamp(reflUv + distort, 0.004, 0.996)).rgb;
  vec3 r1 = texture(tRefl, clamp(reflUv + distort + vec2(0.0022, 0.0), 0.004, 0.996)).rgb;
  vec3 r2 = texture(tRefl, clamp(reflUv + distort - vec2(0.0022, 0.0), 0.004, 0.996)).rgb;
  // Lift deep shadow troughs subtly into optical sky-bounced indigo-umber (prevents crushed jet-black reflection clipping)
  vec3 rawRefl = r0 * 0.5 + (r1 + r2) * 0.25;
  vec3 reflCol = max(rawRefl, toLin(vec3(0.055, 0.088, 0.142))) * 0.90;

  // Deep jewel sapphire-emerald coastal water absorption with sunlit shallow limestone shelf near plinths
  float dIsland = islandFootprint(vWorldPos.xz);
  float dBay = bayShoreDist(vWorldPos.xz);
  float dShore = min(dIsland, dBay);
  float shallow = exp(-max(dShore, 0.0) * 0.42);
  float nC1 = _sfFbm(vWorldPos.xz * 0.9 + slope * 3.0 + uTime * 0.28);
  float nC2 = _sfFbm(vWorldPos.xz * 1.35 - slope * 2.5 - uTime * 0.22);
  float caust = pow(clamp(1.0 - abs(nC1 - nC2) * 5.0, 0.0, 1.0), 2.8);
  vec3 deepWater = toLin(vec3(0.010, 0.056, 0.118));
  vec3 shallowWater = toLin(vec3(0.068, 0.235, 0.268)) + vec3(0.68, 0.60, 0.38) * caust * 0.42;
  vec3 bodyCol = mix(deepWater, shallowWater, shallow * 0.80);

  float cloudBreak = smoothstep(uCloudSweepX + 18.0, uCloudSweepX - 4.0, vWorldPos.x - vWorldPos.z * 0.32);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0012, 2.5) * mix(0.32, 1.0, cloudBreak);
  bodyCol *= mix(0.36, 1.0, shadow);

  // Subtle fine capillary sunlit wave glitter toward western afternoon sky glow
  vec3 sunGlintDir = normalize(vec3(-0.74, 0.24, -0.62));
  vec3 H1 = normalize(sunGlintDir + V);
  vec3 H2 = normalize(L + V);
  float sparkle = pow(max(dot(N, H1), 0.0), 280.0) * 7.2 + pow(max(dot(N, H1), 0.0), 36.0) * 0.34;
  sparkle += pow(max(dot(N, H2), 0.0), 180.0) * 2.2 * shadow;
  vec3 glitter = vec3(1.55, 1.18, 0.68) * sparkle * mix(0.35, 1.0, shadow);

  // Rich darkened contact shadow & crisp lively white harbor foam meniscus lapping along island foundation plinths
  float contactAo = smoothstep(0.0, 0.78, max(dShore, 0.0));
  float foamNoise = _sfNoise(vWorldPos.xz * 3.4 + vec2(uTime * 0.8, -uTime * 0.5));
  float meniscus = (1.0 - smoothstep(0.0, 0.36 + foamNoise * 0.20, max(dShore, 0.0))) * step(-0.12, dShore);
  meniscus *= 0.55 + 0.45 * foamNoise;

  vec3 col = mix(bodyCol, reflCol, fres * 0.78 + 0.12) + glitter;
  col *= mix(0.46, 1.0, contactAo);
  col += vec3(1.28, 1.22, 1.14) * clamp(meniscus * 0.68 + wakeFoam, 0.0, 0.95) * (0.48 + 0.52 * shadow);

  col = aerialPerspective(col, max(0.0, dist - 28.0), vWorldPos - uCamPos, sunGlintDir, uFogCol, vec3(1.42, 1.15, 0.80), 0.0040);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const SAIL_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vLocalPos;
in vec3 vWorldN;
out vec4 o;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uBaseColor;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  // Curved wind-filled sail billow normal giving warm sunlit luff vs soft cool cerulean leech fold
  float billow = clamp((vLocalPos.x + 1.0) * 0.5, 0.0, 1.0);
  vec3 N = normalize(vec3(mix(-0.78, 0.62, billow), 0.18 + (vLocalPos.y - 1.2) * 0.08, 0.68));
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float seam = 1.0 - smoothstep(0.0, 0.04, abs(fract(vLocalPos.y * 1.4) - 0.5)) * 0.08;
  vec3 coolFold = toLin(vec3(0.38, 0.56, 0.80)) * 0.62;
  vec3 col = uBaseColor * seam * (coolFold + uSunCol * 0.36 * ndl);
  float dist = max(0.0, length(vWorldPos - uCamPos) - 28.0);
  col = aerialPerspective(col, dist, vWorldPos - uCamPos, normalize(vec3(-0.78, 0.22, -0.58)), uFogCol, vec3(1.42, 1.15, 0.80), 0.0040);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const BIRD_VERT = `precision highp float;
in vec3 position;
in mat4 instanceMatrix;
in vec3 instanceColor;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;
out float vShade;
out vec3 vWorldPos;
void main() {
  vec3 p = position;
  float phase = instanceColor.r * 18.0 + uTime * (4.6 + instanceColor.g * 2.2);
  float flap = sin(phase) * abs(p.x) * 0.56;
  p.y += flap;
  vShade = 0.5 + 0.5 * clamp(flap * 2.6, -1.0, 1.0);
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const BIRD_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  `
in float vShade;
in vec3 vWorldPos;
out vec4 o;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < 0.0) discard;
  vec3 col = mix(toLin(vec3(0.06, 0.10, 0.16)), toLin(vec3(0.32, 0.36, 0.42)), vShade * 0.48);
  o = vec4(col, 1.0);
}
`;

const SHAFTS_FRAG =
  GLSL_ATMOS +
  `
uniform vec2 uSunUv;
uniform float uStrength;
void main() {
  float asp = uRes.x / max(uRes.y, 1.0);
  float radial = pow(sunShaftScatter(vUv, uSunUv, asp, 0.48), 1.65);
  float diag = vUv.x * 0.54 + vUv.y * 0.86;
  float b1 = exp(-pow((diag - 0.72) * 8.4, 2.0));
  float b2 = exp(-pow((diag - 0.98) * 9.8, 2.0)) * 0.68;
  float env = smoothstep(0.14, 0.48, vUv.y) * smoothstep(0.92, 0.24, vUv.x);
  float s = (radial * 0.22 + (b1 + b2) * 0.068 * env) * uStrength;
  float skyProtect = 1.0 - smoothstep(0.54, 0.84, vUv.y) * smoothstep(0.54, 0.02, vUv.x) * 0.96;
  o = vec4(max(vec3(1.42, 0.98, 0.48) * s * skyProtect, vec3(0.0)), 1.0);
}
`;

const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tShafts;
void main() {
  o = vec4(texture(tScene, vUv).rgb + texture(tShafts, vUv).rgb, 1.0);
}
`;

function smooth01(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function bayShoreZ(x) {
  return -26.5 + 0.0038 * x * x + Math.sin(x * 0.075) * 2.2 + Math.cos(x * 0.16) * 0.85;
}

// Craggy, broad, domain-warped stratified Dolomite limestone massif geometry (zero pinched sine horns)
function buildAlpineMassifGeo({ radiusZ, width, height, baseY, seed, segX = 220, segZ = 30, depth = 46 }) {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;

  const h2 = (x, z) => {
    const s = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const n2 = (x, z) => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    return lerp(lerp(h2(ix, iz), h2(ix + 1, iz), ux), lerp(h2(ix, iz + 1), h2(ix + 1, iz + 1), ux), uz);
  };
  const fbmCpu = (x, z) => {
    let s = 0;
    let a = 0.5;
    let f = 1;
    for (let i = 0; i < 4; i++) {
      s += n2(x * f, z * f) * a;
      f *= 2.03;
      a *= 0.5;
    }
    return s;
  };
  const dolomite = (x, z) => {
    const wx = (fbmCpu(x * 0.65 + 2.1, z * 0.65 - 1.4) - 0.5) * 1.45;
    const wz = (fbmCpu(x * 0.65 - 4.2, z * 0.65 + 3.3) - 0.5) * 1.15;
    const px = x + wx;
    const pz = z + wz;
    let sum = 0;
    let amp = 0.52;
    let freq = 0.85;
    for (let i = 0; i < 6; i++) {
      const r = 1 - Math.abs(n2(px * freq, pz * freq) * 2 - 1);
      // Soft shoulder terrace flattening removes artificial needle spikes while preserving crags
      const crag = Math.pow(r, 1.32);
      sum += crag * amp;
      freq *= 2.14;
      amp *= 0.49;
    }
    // Broad geological escarpment terracing
    const stepped = sum - 0.045 * Math.sin(sum * 20.0);
    return clamp(Math.pow(stepped, 1.12), 0, 1.05);
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const zn = (z + depth * 0.5) / depth;
    const ridgeEnv = Math.sin(Math.pow(clamp(zn, 0, 1), 0.78) * Math.PI);
    const edgeEnv = smooth01(-width * 0.5, -width * 0.25, x) * (1 - smooth01(width * 0.25, width * 0.5, x));
    const broadSaddle = 1 - 0.42 * Math.exp(-Math.pow((x + 18) / 38, 2));
    const rightOpen = 1 - 0.58 * Math.exp(-Math.pow((x - 42) / 18, 2));
    const hVal = dolomite(x * 0.015 + seed * 2.7, z * 0.024 - seed * 1.9);
    const curveZ = z + radiusZ + x * x * 0.0018;
    const y = baseY + Math.min(hVal, 0.86) * height * ridgeEnv * edgeEnv * broadSaddle * rightOpen;
    pos.setXYZ(i, x, y, curveZ);
  }
  geo.computeVertexNormals();
  return geo;
}

// Curved natural stone bay shoreline strip + recessed step embankment
function buildCurvedBayShoreGeo(width = 230, depth = 46, segX = 120) {
  const geo = new THREE.PlaneGeometry(width, depth, segX, 4);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const zLocal = pos.getZ(i); // -depth/2 (back) .. +depth/2 (water edge)
    const tFront = (zLocal + depth * 0.5) / depth; // 0 = far back, 1 = water edge
    const edgeZ = bayShoreZ(x);
    const wz = lerp(edgeZ - depth, edgeZ + 0.65, tFront);
    // Natural stepped coastal stone embankment sloping sharply beneath water at front row
    const wy = tFront > 0.92 ? -0.45 : tFront > 0.78 ? 0.34 : lerp(1.45, 0.42, tFront / 0.78);
    pos.setXYZ(i, x, wy, wz);
  }
  geo.computeVertexNormals();
  return geo;
}

// High-resolution procedural botanical leaf/frond sprig alpha texture (airy gaps so real sky peeks through!)
function createBotanicalSprigTexture(ctx) {
  const r = prng(9041);
  return ctx.createSurfaceTexture({
    width: 512,
    height: 512,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 4,
    flipY: true,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.52;

      // Delicate dark branching inner twigs
      c2d.strokeStyle = "rgba(42, 48, 30, 0.92)";
      c2d.lineWidth = 4;
      for (let b = 0; b < 7; b++) {
        const ang = -Math.PI * 0.5 + (b - 3) * 0.36 + (r() - 0.5) * 0.14;
        const len = 135 + r() * 68;
        c2d.beginPath();
        c2d.moveTo(cx, cy + 128);
        c2d.quadraticCurveTo(cx + Math.cos(ang) * len * 0.4, cy + 30, cx + Math.cos(ang) * len, cy - Math.sin(Math.abs(ang)) * 18 - len * 0.55);
        c2d.stroke();
      }

      // 170 individually fanned pointed cypress/olive leaves with authentic negative space gaps around edges
      for (let i = 0; i < 175; i++) {
        const ring = Math.pow(r(), 0.64);
        const ang = r() * Math.PI * 2;
        const rx = 188 * ring * (0.78 + 0.28 * Math.sin(ang * 3.0));
        const ry = 205 * ring;
        const lx = cx + Math.cos(ang) * rx;
        const ly = cy + Math.sin(ang) * ry;
        const leafAng = ang + (r() - 0.5) * 0.95;
        const len = lerp(34, 17, ring) * (0.75 + r() * 0.55);
        const wid = len * (0.28 + r() * 0.16);
        const tone = Math.round(clamp(lerp(52, 245, ring * 0.72 + (1 - ly / height) * 0.34 + (r() - 0.5) * 0.28), 28, 255));
        const edgeLight = Math.round(clamp(ring * 225 + (1 - ly / height) * 55, 20, 255));
        c2d.save();
        c2d.translate(lx, ly);
        c2d.rotate(leafAng);
        c2d.fillStyle = `rgb(${tone}, ${edgeLight}, 90)`;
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

function createTabletInscriptionTexture(ctx, { numeral, label, numPx, labelPx, labelTrack = 16 }) {
  return ctx.createSurfaceTexture({
    width: 2048,
    height: 2048,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 16,
    flipY: true,
    draw(c2d, { width, height, drawEngravedText }) {
      c2d.clearRect(0, 0, width, height);
      const s = width / 1536;

      c2d.fillStyle = "rgba(255,255,255,0.88)";
      c2d.fillRect(width * 0.16, height * 0.145, width * 0.68, 9 * s);
      c2d.fillRect(width * 0.16, height * 0.855, width * 0.68, 9 * s);

      drawEngravedText(c2d, {
        text: numeral,
        x: width * 0.5,
        y: height * 0.425,
        font: `800 ${Math.round(numPx * s)}px 'Georgia', 'Times New Roman', serif`,
        color: "#ffffff",
        tracking: Math.round(-4 * s),
        bevelColor: null,
        depthColor: null,
      });

      // Bold solid sans-serif stroke prevents thin CJK serifs from collapsing into soft smudges on distant towers at 720p
      const lFont = `800 ${Math.round(labelPx * s)}px 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Heiti SC', sans-serif`;
      c2d.save();
      c2d.font = lFont;
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.strokeStyle = "#ffffff";
      c2d.lineWidth = Math.max(4, Math.round(labelPx * s * 0.032));
      c2d.lineJoin = "round";
      c2d.fillStyle = "#ffffff";
      const chars = Array.from(label);
      const trackPx = Math.round(labelTrack * s);
      const widths = chars.map((ch) => c2d.measureText(ch).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + trackPx * Math.max(0, chars.length - 1);
      let cx = width * 0.5 - totalW * 0.5;
      const cy = height * 0.708;
      for (let i = 0; i < chars.length; i++) {
        c2d.strokeText(chars[i], cx + widths[i] * 0.5, cy);
        c2d.fillText(chars[i], cx + widths[i] * 0.5, cy);
        cx += widths[i] + trackPx;
      }
      c2d.restore();
    },
  });
}

function createCrossedCardGeo() {
  // Single compact 2-card crossed sprig quad (16 verts total -> blazing fast with 1800 instances)
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const angles = [0, Math.PI * 0.36, -Math.PI * 0.36];
  for (let i = 0; i < angles.length; i++) {
    const c = Math.cos(angles[i]);
    const s = Math.sin(angles[i]);
    const base = i * 4;
    const hw = 0.56;
    const hh = 0.62;
    const pts = [
      [-hw * c, -hh, -hw * s, 0, 0],
      [ hw * c, -hh,  hw * s, 1, 0],
      [ hw * c,  hh,  hw * s, 1, 1],
      [-hw * c,  hh, -hw * s, 0, 1],
    ];
    for (const [x, y, z, u, v] of pts) {
      positions.push(x, y, z);
      normals.push(-s, 0.35, c);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function createBirdWingGeo() {
  const g = new THREE.BufferGeometry();
  const verts = new Float32Array([
    -0.56, 0.09, 0.08,  0.0, 0.0, -0.10,  0.0, 0.0, 0.10,
     0.0,  0.0, -0.10,  0.56, 0.09, 0.08, 0.0, 0.0, 0.10,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  return g;
}

export const s05Scale = {
  id: "scale",
  title: "Empirical Calibration",
  enterWith: "prism-louvre",
  hud: false,
  beats: [
    { dur: 3.6, delay: 0.4, hold: 1.8, page: "05" },
    { dur: 4.8, delay: 0.3, hold: 4.5, page: "05A" },
  ],
  notes: [
    "当云影散开、阳光斜掠过整座公共知识广场，跨学科实证的尺度便刻在真实建筑之上——开放数据集的跨领域复用倍率跃升至三点四倍。",
    "随着三座阅览廊依次亮起暖灯，复现排障耗时下降百分之六十二，同行引用增益提升百分之四十八：透明的秩序，让每一次验证都汇入持久的公共地标。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (item) => {
      disposables.push(item);
      return item;
    };
    const rand = prng(202655);

    const stage = ctx.stage({
      fov: 35,
      near: 0.4,
      far: 350,
      ibl: "void",
      shadows: false,
      depthTexture: true,
      depthScale: 0.75,
      samples: 4,
      aa: "fxaa",
    });

    const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
    const reflRt = ctx.gfx.target({ scale: 0.55, depth: true, samples: 0, type: THREE.HalfFloatType });
    const shaftsRt = ctx.gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    const compRt = ctx.gfx.target({ scale: 1, type: THREE.HalfFloatType });

    const depthOverrideMat = track(new THREE.MeshDepthMaterial());
    const reflCam = new THREE.PerspectiveCamera(35, ctx.gfx.aspect || 16 / 9, 0.4, 350);
    const sunCam = new THREE.OrthographicCamera(-36, 36, 30, -20, 4, 145);
    const sunMatrix = new THREE.Matrix4();

    // Dramatic golden-hour 3/4 front-left raking cross-light (skims travertine bevels, ignites towns & ridges!)
    const sunDir = new THREE.Vector3(-0.82, 0.29, 0.49).normalize();

    const zenithLin = new THREE.Color().setRGB(0.036, 0.18, 0.50).convertSRGBToLinear();
    const horizonLin = new THREE.Color().setRGB(0.86, 0.90, 0.95).convertSRGBToLinear();
    const sunColLin = new THREE.Vector3(4.95, 3.55, 1.98);
    const skyColLin = new THREE.Color().setRGB(0.36, 0.59, 0.90).convertSRGBToLinear().multiplyScalar(0.58);
    const groundColLin = new THREE.Color().setRGB(0.88, 0.62, 0.34).convertSRGBToLinear().multiplyScalar(0.30);
    const fogColLin = new THREE.Color().setRGB(0.68, 0.80, 0.92).convertSRGBToLinear();

    const shared = {
      tShadow: { value: shadowRt.depthTexture },
      tRefl: { value: reflRt.texture },
      uSunMatrix: { value: sunMatrix },
      uSunDir: { value: sunDir.clone() },
      uCamPos: { value: new THREE.Vector3() },
      uSunCol: { value: sunColLin },
      uSkyCol: { value: skyColLin },
      uGroundCol: { value: groundColLin },
      uFogCol: { value: fogColLin },
      uZenith: { value: zenithLin },
      uHorizon: { value: horizonLin },
      uLanternCenters: { value: [2.0, 10.6, 17.9] },
      uLanternGains: { value: [0.35, 0.20, 0.15] },
      uCloudSweepX: { value: 36.0 },
      uCloudShift: { value: 0.0 },
      uQuietTitle: { value: 1.0 },
      uClipY: { value: 0.0 },
      uBoatPos: { value: new THREE.Vector2(-15.5, -13.5) },
      uTime: { value: 0 },
    };

    const skyPass = track(
      ctx.gfx.pass(SKY_FRAG, {
        uSunDir: shared.uSunDir,
        uCamPos: shared.uCamPos,
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uZenith: shared.uZenith,
        uHorizon: shared.uHorizon,
        uSunCol: { value: new THREE.Vector3(1.58, 1.18, 0.68) },
        uCloudShift: shared.uCloudShift,
        uQuietTitle: shared.uQuietTitle,
      })
    );

    const shaftsPass = track(
      ctx.gfx.pass(SHAFTS_FRAG, {
        uSunUv: { value: new THREE.Vector2(0.02, 0.38) },
        uStrength: { value: 0.36 },
      })
    );

    const compositePass = track(
      ctx.gfx.pass(COMPOSITE_FRAG, {
        tScene: null,
        tShafts: shaftsRt.texture,
      })
    );

    const makeStoneMat = (hex, tileX, tileY, rough = 0.72, extra = {}) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: STONE_FRAG,
          defines: extra.defines || {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uSkyCol: shared.uSkyCol,
            uGroundCol: shared.uGroundCol,
            uFogCol: shared.uFogCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uTileSize: { value: new THREE.Vector2(tileX, tileY) },
            uRough: { value: rough },
            uFogStart: { value: extra.fogStart ?? 36.0 },
            uFogDensity: { value: extra.fogDensity ?? 0.0024 },
            uCausticAmt: { value: extra.causticAmt ?? 0.45 },
            uWindowMode: { value: extra.windowMode ? 1 : 0 },
            uColonnadeMode: { value: extra.colonnadeMode ? 1 : 0 },
            uGlowPower: { value: extra.glowPower ?? 0.0 },
            uLanternCenters: shared.uLanternCenters,
            uLanternGains: shared.uLanternGains,
            uCloudSweepX: shared.uCloudSweepX,
            uClipY: shared.uClipY,
            uTime: shared.uTime,
          },
        })
      );

    const travertineMat = makeStoneMat(0xefe6d7, 2.05, 0.88, 0.70, { causticAmt: 0.48 });
    const plinthStoneMat = makeStoneMat(0xdad0be, 2.4, 0.66, 0.74, { causticAmt: 0.58 });
    const quayShoreMat = makeStoneMat(0xcac0ae, 3.2, 1.0, 0.82, { fogStart: 28.0, fogDensity: 0.0044, causticAmt: 0.0 });
    const cityInstMat = makeStoneMat(0xf4ecde, 2.8, 1.4, 0.80, {
      fogStart: 18.0,
      fogDensity: 0.0072,
      causticAmt: 0.0,
      windowMode: true,
      defines: { USE_INSTANCING: "", USE_INSTANCING_COLOR: "" },
    });
    const roofMat = makeStoneMat(0xb44f30, 2.2, 2.2, 0.86, {
      fogStart: 18.0,
      fogDensity: 0.0072,
      causticAmt: 0.0,
      defines: { USE_INSTANCING: "" },
    });
    const darkAtticMat = makeStoneMat(0x0b121b, 1.8, 0.8, 0.92, { causticAmt: 0.0 });
    const colonnadeMats = [0, 1, 2].map(() =>
      makeStoneMat(0x161d26, 1.8, 0.8, 0.90, { causticAmt: 0.0, colonnadeMode: true, glowPower: 1.0 })
    );

    const alabasterMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: ALABASTER_FRAG,
        uniforms: {
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uSkyCol: shared.uSkyCol,
          uGroundCol: shared.uGroundCol,
          uFogCol: shared.uFogCol,
          uCloudSweepX: shared.uCloudSweepX,
          uClipY: shared.uClipY,
        },
      })
    );

    const makeBronzeMat = (hex, instanced = false) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: BRONZE_FRAG,
          defines: instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uSkyCol: shared.uSkyCol,
            uGroundCol: shared.uGroundCol,
            uFogCol: shared.uFogCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uCloudSweepX: shared.uCloudSweepX,
            uClipY: shared.uClipY,
          },
        })
      );

    const bronzeMat = makeBronzeMat(0x6e5128, false);
    const bronzeInstMat = makeBronzeMat(0x664a24, true);
    const trunkInstMat = makeBronzeMat(0x3b2a1c, true);
    const figureInstMat = makeBronzeMat(0x1a222c, true);

    const sprigTex = track(createBotanicalSprigTexture(ctx));
    const leafInstMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: LEAF_VERT,
        fragmentShader: LEAF_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          tSprig: { value: sprigTex.tex },
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uSkyCol: shared.uSkyCol,
          uGroundCol: shared.uGroundCol,
          uFogCol: shared.uFogCol,
          uCloudSweepX: shared.uCloudSweepX,
          uClipY: shared.uClipY,
          uTime: shared.uTime,
        },
      })
    );

    const mountainMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: MOUNTAIN_FRAG,
        uniforms: {
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uSkyCol: shared.uSkyCol,
          uFogCol: shared.uFogCol,
          uClipY: shared.uClipY,
        },
      })
    );

    const waterMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: WATER_FRAG,
        uniforms: {
          tRefl: shared.tRefl,
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uFogCol: shared.uFogCol,
          uBoatPos: shared.uBoatPos,
          uCloudSweepX: shared.uCloudSweepX,
          uTime: shared.uTime,
        },
      })
    );

    const sailMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: SAIL_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uSkyCol: shared.uSkyCol,
          uFogCol: shared.uFogCol,
          uBaseColor: { value: new THREE.Color(0xfdf8ee) },
          uClipY: shared.uClipY,
        },
      })
    );

    const shadowGroup = new THREE.Group();
    const worldBgGroup = new THREE.Group();
    stage.add(shadowGroup, worldBgGroup);

    // 1. Background: Three craggy, stratified alpine limestone mountain massifs
    worldBgGroup.add(
      new THREE.Mesh(track(buildAlpineMassifGeo({ radiusZ: -78, width: 250, height: 17, baseY: -0.6, seed: 2.3 })), mountainMat),
      new THREE.Mesh(track(buildAlpineMassifGeo({ radiusZ: -116, width: 320, height: 29, baseY: -0.4, seed: 6.1 })), mountainMat),
      new THREE.Mesh(track(buildAlpineMassifGeo({ radiusZ: -162, width: 410, height: 42, baseY: -0.2, seed: 11.4 })), mountainMat)
    );

    // Organic curved coastal stone bay embankment (replaces ruler-flat horizontal line!)
    worldBgGroup.add(new THREE.Mesh(track(buildCurvedBayShoreGeo(250, 48, 128)), quayShoreMat));

    // 2. Curved sunlit coastal archive town following bay topography (kept sparser & hazier behind Tower 3!)
    const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
    const cityMatrices = [];
    const cityColors = [];
    const roofMatrices = [];
    const citySwatches = [0xf6efe2, 0xebe0cf, 0xdfd5c5, 0xf9f4ec, 0xe4dacb];
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    for (let i = 0; i < 420; i++) {
      const x = lerp(-86, 94, rand());
      // Open quiet bay water/mist corridor gently behind Tower 3 (x ~ 22..38) for crisp silhouette separation
      if (x > 21 && x < 37 && rand() < 0.62) continue;
      const shore = bayShoreZ(x);
      const backDepth = Math.pow(rand(), 0.90) * 38;
      const z = shore - 2.6 - backDepth;
      const slopeY = lerp(0.32, 3.6, Math.pow(backDepth / 38, 1.15));
      const w = 2.4 + rand() * 2.9;
      const d = 2.2 + rand() * 2.6;
      const h = Math.min(w * 1.12, 1.4 + Math.pow(rand(), 1.55) * 3.1);
      const yaw = (rand() - 0.5) * 0.28 + Math.atan2(0.0076 * x, 1) * 0.45;
      dummy.position.set(x, slopeY + h * 0.5, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      cityMatrices.push(dummy.matrix.clone());
      const stuccoSwatches = [0xf7f0e4, 0xefe3ce, 0xe8d5b8, 0xf2e8d8, 0xe2c7a8, 0xd8a68a];
      cityColors.push(stuccoSwatches[Math.floor(rand() * stuccoSwatches.length)]);
      // True overhanging pitched hip terracotta tile roof on almost every hillside villa
      if (rand() < 0.82) {
        const roofH = 0.62 + rand() * 0.52;
        dummy.position.set(x, slopeY + h + roofH * 0.48, z);
        dummy.rotation.set(0, yaw + Math.PI * 0.25, 0);
        dummy.scale.set(w * 0.80, roofH, d * 0.80);
        dummy.updateMatrix();
        roofMatrices.push(dummy.matrix.clone());
      }
    }
    const cityMesh = new THREE.InstancedMesh(unitBox, cityInstMat, cityMatrices.length);
    cityMatrices.forEach((m, i) => {
      cityMesh.setMatrixAt(i, m);
      tmpCol.setHex(cityColors[i]);
      cityMesh.setColorAt(i, tmpCol);
    });
    cityMesh.instanceMatrix.needsUpdate = true;
    cityMesh.instanceColor.needsUpdate = true;
    const hipRoofGeo = track(new THREE.ConeGeometry(1.0, 1.0, 4));
    const roofInst = new THREE.InstancedMesh(hipRoofGeo, roofMat, Math.max(1, roofMatrices.length));
    roofMatrices.forEach((m, i) => roofInst.setMatrixAt(i, m));
    roofInst.instanceMatrix.needsUpdate = true;
    worldBgGroup.add(cityMesh, roofInst);

    // 3. Connecting ceremonial travertine bridge causeway + bronze balustrade bollards + rear stone jetty
    const causewayGroup = new THREE.Group();
    causewayGroup.position.set(10.0, 0, -7.0);
    causewayGroup.rotation.y = 0.43;
    const cwDeck = new THREE.Mesh(unitBox, plinthStoneMat);
    cwDeck.scale.set(22.5, 0.90, 3.1);
    cwDeck.position.set(0, 0.24, 0);
    causewayGroup.add(cwDeck);
    shadowGroup.add(causewayGroup);

    // Low slender stone rear walkway jetty anchoring the island triad back into the coastal town
    const jetty = new THREE.Mesh(unitBox, plinthStoneMat);
    jetty.scale.set(2.4, 0.65, 22.0);
    jetty.position.set(8.2, 0.14, -18.8);
    jetty.rotation.y = -0.14;
    shadowGroup.add(jetty);

    // 4. Three towering monumental travertine & translucent alabaster archive pavilions
    const louverMatrices = [];
    const trunkMatrices = [];
    const leafCards = [];
    const figParts = [];
    const tabletMats = [];
    const worldTmp = new THREE.Matrix4();

    // Uniquely seeded branching botanical tree builder using airy crossed alpha-cutout leaf cards
    const addBotanicalTree = (parentWorld, tx, baseY, tz, height, radius, kind, seedVal, allowShadow) => {
      const tr = prng(seedVal);
      const leanX = (tr() - 0.5) * 0.14;
      const leanZ = (tr() - 0.5) * 0.14;
      const trunkH = kind === "cypress" ? height * 0.36 : height * 0.52;
      dummy.position.set(tx + leanX * trunkH * 0.5, baseY + trunkH * 0.5, tz + leanZ * trunkH * 0.5);
      dummy.rotation.set(leanZ, tr() * Math.PI, -leanX);
      dummy.scale.set(radius * 0.18, trunkH, radius * 0.18);
      dummy.updateMatrix();
      worldTmp.multiplyMatrices(parentWorld, dummy.matrix);
      trunkMatrices.push(worldTmp.clone());

      const cardCount = kind === "cypress" ? (allowShadow ? 34 : 7) : allowShadow ? 26 : 6;
      for (let k = 0; k < cardCount; k++) {
        const frac = k / Math.max(1, cardCount - 1);
        let lx, ly, lz, sc;
        if (kind === "cypress") {
          ly = baseY + trunkH * 0.58 + frac * height * 0.84;
          const taper = Math.sin(Math.pow(frac, 0.58) * Math.PI) * (1.0 - frac * 0.24);
          const ang = k * 2.39996 + tr() * 0.65;
          const distR = taper * radius * (0.24 + tr() * 0.42);
          lx = tx + leanX * (ly - baseY) + Math.cos(ang) * distR;
          lz = tz + leanZ * (ly - baseY) + Math.sin(ang) * distR;
          sc = radius * (0.48 + taper * 0.68) * (0.76 + tr() * 0.44);
        } else {
          // Asymmetric branching coastal stone-pine / olive canopy with sky gaps
          const branchIdx = k % 3;
          const bAng = branchIdx * 2.1 + tr() * 0.4;
          const bDist = radius * (0.28 + tr() * 0.58) * Math.sqrt(frac);
          lx = tx + Math.cos(bAng) * bDist + (tr() - 0.5) * radius * 0.35;
          lz = tz + Math.sin(bAng) * bDist + (tr() - 0.5) * radius * 0.35;
          ly = baseY + trunkH * 0.88 + Math.sin(frac * Math.PI * 0.85) * height * 0.42 + (tr() - 0.5) * 0.24;
          sc = radius * (0.64 + (1 - frac * 0.35) * 0.42) * (0.8 + tr() * 0.38);
        }
        dummy.position.set(lx, ly, lz);
        dummy.rotation.set((tr() - 0.5) * 0.45, tr() * Math.PI * 2, (tr() - 0.5) * 0.45);
        dummy.scale.set(sc * (1.02 + tr() * 0.32), sc * (kind === "cypress" ? 1.36 : 0.98), sc * (1.02 + tr() * 0.32));
        dummy.updateMatrix();
        worldTmp.multiplyMatrices(parentWorld, dummy.matrix);
        const shade = lerp(0.54, 1.30, frac * 0.72 + tr() * 0.28);
        leafCards.push({ mat: worldTmp.clone(), shade, warm: 0.90 + tr() * 0.22 });
      }
    };

    // Articulated miniature human scale figure (two slightly stepped legs + tapered coat torso + head)
    const addHumanFigure = (parentWorld, fx, baseY, fz, yaw, scaleH, stride) => {
      const fg = new THREE.Object3D();
      fg.position.set(fx, baseY, fz);
      fg.rotation.y = yaw;
      fg.updateMatrix();
      const baseM = new THREE.Matrix4().multiplyMatrices(parentWorld, fg.matrix);
      const pushPart = (px, py, pz, sx, sy, sz, rx = 0) => {
        dummy.position.set(px, py * scaleH, pz);
        dummy.rotation.set(rx, 0, 0);
        dummy.scale.set(sx * scaleH, sy * scaleH, sz * scaleH);
        dummy.updateMatrix();
        worldTmp.multiplyMatrices(baseM, dummy.matrix);
        figParts.push(worldTmp.clone());
      };
      // Left & right legs in relaxed standing or gentle walking stride
      pushPart(-0.068, 0.24, -stride * 0.06, 0.062, 0.48, 0.068,  stride * 0.22);
      pushPart( 0.068, 0.24,  stride * 0.06, 0.062, 0.48, 0.068, -stride * 0.22);
      // Tapered torso/coat & subtle shoulder breadth
      pushPart(0, 0.64, 0, 0.23, 0.39, 0.12, 0.03);
      // Distinct head above slender neck pause
      pushPart(0, 0.93, 0.01, 0.115, 0.13, 0.115, 0);
    };

    const specs = [
      {
        x: 2.0,
        z: -3.2,
        yaw: 0.24,
        w: 6.3,
        d: 5.0,
        h: 16.4,
        numeral: "3.4×",
        label: "跨学科复用",
        numPx: 438,
        labelPx: 148,
        inkHex: 0x16120e,
        tabletColor: 0xf4ece0,
        trees: [
          [-3.72, 1.36,  2.72, 4.15, 0.64, "cypress", 101],
          [-2.92, 1.36,  3.02, 2.15, 0.88, "olive",   102],
          [ 3.46, 1.36,  2.26, 2.85, 0.56, "cypress", 103],
        ],
        figs: [
          [-0.96, 1.06, 3.12,  0.35, 1.04, 0.0],
          [-0.52, 1.06, 3.18, -0.45, 0.96, 0.2],
          [ 1.72, 1.06, 3.06, -0.20, 1.01, 0.9],
        ],
      },
      {
        x: 10.6,
        z: -7.2,
        yaw: 0.27,
        w: 5.6,
        d: 4.4,
        h: 12.6,
        numeral: "−62%",
        label: "复现耗时",
        numPx: 472,
        labelPx: 238,
        labelTrack: 18,
        inkHex: 0x12191c,
        tabletColor: 0xf3ebe0,
        trees: [
          [-3.22, 1.36,  2.54, 2.25, 0.82, "olive",   201],
          [ 3.18, 1.36,  1.95, 3.65, 0.58, "cypress", 202],
        ],
        figs: [
          [-0.58, 1.06, 2.78,  0.25, 1.00, 0.7],
          [-0.12, 1.06, 2.86, -0.35, 0.95, 0.0],
        ],
      },
      {
        x: 17.3,
        z: -10.1,
        yaw: 0.29,
        w: 5.2,
        d: 4.1,
        h: 10.1,
        numeral: "+48%",
        label: "引用增益",
        numPx: 518,
        labelPx: 282,
        labelTrack: 14,
        inkHex: 0x151411,
        tabletColor: 0xf4ece1,
        trees: [
          [-2.96, 1.36,  2.28, 3.25, 0.54, "cypress", 301],
          [ 2.88, 1.36,  1.88, 1.95, 0.76, "olive",   302],
        ],
        figs: [[0.48, 1.06, 2.58, -0.3, 0.98, 0.4]],
      },
    ];

    const addBox = (parent, mat, w, h, d, x, y, z) => {
      const m = new THREE.Mesh(unitBox, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };

    const towerRiseGroups = [];
    for (let idx = 0; idx < specs.length; idx++) {
      const sp = specs[idx];
      const g = new THREE.Group();
      g.position.set(sp.x, 0, sp.z);
      g.rotation.y = sp.yaw;

      // Grounded wet-line dark harbor granite skirt + stepped travertine island foundation (stays permanently anchored at y=0 during tower emergence!)
      const riseG = new THREE.Group();
      g.add(riseG);
      towerRiseGroups.push({ group: riseG, pivotY: 4.76 });
      addBox(g, plinthStoneMat, sp.w + 3.2, 0.72, sp.d + 3.2, 0, 0.16, 0);
      addBox(g, darkAtticMat, sp.w + 3.26, 0.24, sp.d + 3.26, 0, 0.04, 0); // unmistakable dark damp harbor tide band hugging waterline
      addBox(g, travertineMat, sp.w + 2.2, 0.56, sp.d + 2.2, 0, 0.74, 0);
      addBox(g, bronzeMat, sp.w + 2.26, 0.08, sp.d + 2.26, 0, 1.04, 0);

      // Ceremonial monumental front stair flight
      for (let st = 0; st < 5; st++) {
        addBox(g, travertineMat, sp.w * 0.56, 0.20, 1.92 - st * 0.34, 0.14, 0.08 + st * 0.19, sp.d * 0.5 + 1.06 - st * 0.14);
      }

      // Low framed travertine planters matching each tower's unique asymmetric tree layout
      addBox(g, plinthStoneMat, 1.72, 0.34, 1.32, -sp.w * 0.5 - 0.18, 1.21, sp.d * 0.5 + 0.30);
      addBox(g, plinthStoneMat, 1.32, 0.32, 1.32,  sp.w * 0.5 + 0.28, 1.20, sp.d * 0.5 - 0.12);

      // Recessed ground-floor colonnade loggia with arched bronze-mullioned warm reading-hall wall
      const loggiaH = 3.16;
      const loggiaY = 1.06 + loggiaH * 0.5;
      addBox(g, colonnadeMats[idx], sp.w * 0.78, loggiaH, sp.d * 0.68, 0.0, loggiaY, -0.26);
      const pierCount = 5;
      for (let pi = 0; pi < pierCount; pi++) {
        const px = lerp(-sp.w * 0.44, sp.w * 0.44, pi / (pierCount - 1));
        addBox(g, travertineMat, 0.40, loggiaH, 0.50, px, loggiaY, sp.d * 0.43);
        addBox(g, bronzeMat, 0.46, 0.09, 0.56, px, 1.11, sp.d * 0.43);
        addBox(g, bronzeMat, 0.46, 0.09, 0.56, px, 1.06 + loggiaH - 0.06, sp.d * 0.43);
      }
      for (let si = 1; si <= 2; si++) {
        const sz = lerp(sp.d * 0.36, -sp.d * 0.36, si / 3);
        addBox(g, travertineMat, 0.44, loggiaH, 0.44, -sp.w * 0.43, loggiaY, sz);
      }

      // Overhanging bold belt cornice casting real diagonal shadow downward across the colonnade
      const shaftBase = 1.06 + loggiaH;
      addBox(g, travertineMat, sp.w + 0.52, 0.46, sp.d + 0.56, 0, shaftBase + 0.23, 0);
      addBox(g, bronzeMat, sp.w + 0.58, 0.10, sp.d + 0.62, 0, shaftBase + 0.50, 0);

      // Main soaring ashlar travertine archive shaft mounted inside riseG for staggered B0 architectural emergence
      const shaftH = sp.h - shaftBase - 1.32;
      const shaftMidY = shaftBase + 0.54 + shaftH * 0.5;
      addBox(riseG, travertineMat, sp.w, shaftH, sp.d, 0, shaftMidY, 0);

      // Flush stepped western ashlar travertine pilaster/buttress (replaces detached smooth tan vertical fin that read as an unmapped flank)
      addBox(riseG, travertineMat, 0.72, shaftH * 0.96, sp.d * 0.84, -sp.w * 0.5 - 0.30, shaftBase + 0.54 + shaftH * 0.48, -0.06);
      addBox(riseG, bronzeMat, 0.78, 0.10, sp.d * 0.90, -sp.w * 0.5 - 0.30, shaftBase + 0.54 + shaftH * 0.96 + 0.05, -0.06);

      // Framed recessed joint-free honed limestone inscription tablet enlarged generously on receding towers for crisp 720p legibility
      const tabScale = idx === 0 ? 0.78 : idx === 1 ? 0.85 : 0.90;
      const tabW = sp.w * tabScale;
      const tabH = Math.min(shaftH * (idx === 2 ? 0.74 : 0.62), sp.w * tabScale);
      const tabY = shaftMidY + shaftH * 0.08;
      const frameZ = sp.d * 0.5 + 0.04;
      const barT = 0.12;
      addBox(riseG, bronzeMat, tabW + barT * 2, barT, 0.09, 0, tabY + tabH * 0.5 + barT * 0.5, frameZ);
      addBox(riseG, bronzeMat, tabW + barT * 2, barT, 0.09, 0, tabY - tabH * 0.5 - barT * 0.5, frameZ);
      addBox(riseG, bronzeMat, barT, tabH, 0.09, -tabW * 0.5 - barT * 0.5, tabY, frameZ);
      addBox(riseG, bronzeMat, barT, tabH, 0.09,  tabW * 0.5 + barT * 0.5, tabY, frameZ);

      const tabletTex = track(createTabletInscriptionTexture(ctx, sp));
      const tabletMat = track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: TABLET_FRAG,
          uniforms: {
            tShadow: shared.tShadow,
            tLabel: { value: tabletTex.tex },
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uSkyCol: shared.uSkyCol,
            uGroundCol: shared.uGroundCol,
            uFogCol: shared.uFogCol,
            uTabletColor: { value: new THREE.Color(sp.tabletColor) },
            uBronzeInk: { value: new THREE.Color(sp.inkHex) },
            uReveal: { value: 1 },
            uCloudSweepX: shared.uCloudSweepX,
            uClipY: shared.uClipY,
          },
        })
      );
      tabletMats.push(tabletMat);
      const tabletMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(tabW, tabH)), tabletMat);
      tabletMesh.position.set(0, tabY, sp.d * 0.5 + 0.024);
      riseG.add(tabletMesh);

      // Recessed upper attic bronze-louvered lantern gallery moving upward in lockstep with each rising pavilion shaft
      const crownY = shaftBase + 0.54 + shaftH;
      addBox(riseG, darkAtticMat, sp.w * 0.88, 0.72, sp.d * 0.88, 0, crownY + 0.36, 0);
      addBox(riseG, travertineMat, sp.w + 0.54, 0.44, sp.d + 0.56, 0, crownY + 0.94, 0);
      addBox(riseG, bronzeMat, sp.w + 0.60, 0.10, sp.d + 0.62, 0, crownY + 1.19, 0);
      addBox(riseG, travertineMat, sp.w * 0.62, 0.40, sp.d * 0.58, -0.10, crownY + 1.40, -0.10);

      g.updateMatrixWorld(true);

      const louverN = idx === 0 ? 10 : idx === 1 ? 8 : 7;
      for (let li = 0; li < louverN; li++) {
        const lx = lerp(-sp.w * 0.41, sp.w * 0.41, li / (louverN - 1));
        addBox(riseG, bronzeMat, 0.095, 0.74, 0.16, lx, crownY + 0.36, sp.d * 0.455);
      }

      // Unique mooring bollards hugging plinth corners for waterfront narrative detail
      for (const [bx, bz] of [[-sp.w * 0.5 - 0.92, sp.d * 0.5 + 0.92], [sp.w * 0.5 + 0.92, sp.d * 0.5 + 0.92]]) {
        dummy.position.set(bx, 1.24, bz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.14, 0.36, 0.14);
        dummy.updateMatrix();
        worldTmp.multiplyMatrices(g.matrixWorld, dummy.matrix);
        louverMatrices.push(worldTmp.clone());
      }

      // Unique non-cloned airy botanical trees per island
      for (const [tx, ty, tz, th, trad, kind, tSeed] of sp.trees) {
        addBotanicalTree(g.matrixWorld, tx, ty, tz, th, trad, kind, tSeed, true);
      }

      // Articulated miniature human scale silhouettes standing on the sunlit front apron
      for (const [fx, fy, fz, fyaw, fh, fstride] of sp.figs) {
        addHumanFigure(g.matrixWorld, fx, fy, fz, fyaw, fh, fstride);
      }

      shadowGroup.add(g);
    }

    // Properly scaled distant coastal olive/cypress garden trees along the curved bay promenade (<= 1.0× building height!)
    const identityMat = new THREE.Matrix4();
    for (let i = 0; i < 82; i++) {
      const sx = lerp(-68, 74, rand());
      if (sx > 22 && sx < 36 && rand() < 0.7) continue;
      const sz = bayShoreZ(sx) - 0.9 - rand() * 14.0;
      const isCyp = rand() < 0.48;
      const sh = isCyp ? 1.65 + rand() * 1.45 : 1.15 + rand() * 0.85;
      addBotanicalTree(identityMat, sx, 0.34, sz, sh, isCyp ? 0.38 : 0.68, isCyp ? "cypress" : "olive", 700 + i, false);
    }

    const louverInst = new THREE.InstancedMesh(unitBox, bronzeInstMat, louverMatrices.length);
    louverMatrices.forEach((m, i) => louverInst.setMatrixAt(i, m));
    louverInst.instanceMatrix.needsUpdate = true;
    shadowGroup.add(louverInst);

    const trunkGeo = track(new THREE.CylinderGeometry(0.55, 1.0, 1.0, 7));
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkInstMat, trunkMatrices.length);
    trunkMatrices.forEach((m, i) => trunkInst.setMatrixAt(i, m));
    trunkInst.instanceMatrix.needsUpdate = true;
    shadowGroup.add(trunkInst);

    const leafCardGeo = track(createCrossedCardGeo());
    const leafInst = new THREE.InstancedMesh(leafCardGeo, leafInstMat, leafCards.length);
    leafCards.forEach((c, i) => {
      leafInst.setMatrixAt(i, c.mat);
      tmpCol.setRGB(c.shade * c.warm, c.shade, c.shade * (2 - c.warm) * 0.92);
      leafInst.setColorAt(i, tmpCol);
    });
    leafInst.instanceMatrix.needsUpdate = true;
    leafInst.instanceColor.needsUpdate = true;
    // Place alpha-tested botanical foliage in worldBgGroup or render with alpha-tested depth material for lacy shadows!
    const leafDepthMat = track(
      new THREE.MeshDepthMaterial({ map: sprigTex.tex, alphaTest: 0.44, side: THREE.DoubleSide })
    );
    leafInst.customDepthMaterial = leafDepthMat;
    worldBgGroup.add(leafInst);

    const figInst = new THREE.InstancedMesh(unitBox, figureInstMat, figParts.length);
    figParts.forEach((m, i) => figInst.setMatrixAt(i, m));
    figInst.instanceMatrix.needsUpdate = true;
    shadowGroup.add(figInst);

    // 5. Delicate gliding sunlit sailboat cruising across the calm left-mid bay (living scale anchor!)
    const boatGroup = new THREE.Group();
    const hull = new THREE.Mesh(unitBox, bronzeMat);
    hull.scale.set(2.35, 0.28, 0.62);
    hull.position.set(0, 0.08, 0);
    const mast = new THREE.Mesh(unitBox, bronzeMat);
    mast.scale.set(0.055, 2.85, 0.055);
    mast.position.set(0.10, 1.56, 0);
    const mainSailGeo = track(new THREE.BufferGeometry());
    mainSailGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0.06, 0.36, 0.0, -1.08, 0.40, 0.14, 0.06, 2.94, 0.02], 3)
    );
    mainSailGeo.computeVertexNormals();
    const jibSailGeo = track(new THREE.BufferGeometry());
    jibSailGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([0.16, 0.38, 0.0, 1.12, 0.34, 0.10, 0.14, 2.52, 0.01], 3)
    );
    jibSailGeo.computeVertexNormals();
    const boom = new THREE.Mesh(unitBox, bronzeMat);
    boom.scale.set(1.24, 0.045, 0.045);
    boom.position.set(-0.50, 0.36, 0.04);
    boatGroup.add(hull, mast, boom, new THREE.Mesh(mainSailGeo, sailMat), new THREE.Mesh(jibSailGeo, sailMat));
    boatGroup.position.set(-15.5, 0, -13.2);
    worldBgGroup.add(boatGroup);

    // 6. Full-bleed planar-reflecting mirror bay water plane
    const waterGeo = track(new THREE.PlaneGeometry(270, 180, 1, 1));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(2, 0.0, 32);
    stage.add(waterMesh);

    // 7. Distant animated gliding bird flock arcing gracefully across the bright sky valley
    const birdCount = 18;
    const birdInst = new THREE.InstancedMesh(track(createBirdWingGeo()), track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: BIRD_VERT,
        fragmentShader: BIRD_FRAG,
        side: THREE.DoubleSide,
        uniforms: { uTime: shared.uTime, uClipY: shared.uClipY },
      })
    ), birdCount);
    const birdBase = [];
    for (let i = 0; i < birdCount; i++) {
      const spread = (i / birdCount - 0.5) * 14;
      birdBase.push({
        x: -14.5 + spread + (rand() - 0.5) * 2.6,
        y: 8.6 + Math.sin(i * 0.85) * 1.7 + (rand() - 0.5) * 1.1,
        z: -18 - rand() * 11,
        sc: 0.40 + rand() * 0.24,
        speed: 0.62 + rand() * 0.28,
        bank: (rand() - 0.5) * 0.30,
      });
      tmpCol.setRGB(rand(), rand(), 0.5);
      birdInst.setColorAt(i, tmpCol);
    }
    birdInst.instanceColor.needsUpdate = true;
    worldBgGroup.add(birdInst);

    // 8. Bare, restrained editorial serif title resting cleanly in protected deep cerulean upper-left sky
    const overlay = ctx.overlay();
    const headline = track(
      ctx.text("开放的尺度。", {
        x: 124,
        y: 112,
        size: 94,
        font: "cjkSerif",
        color: "#fdfbf6",
        tracking: 0.02,
      })
    );
    const subtitle = track(
      ctx.text("三项跨学科实证 · 真实尺度校准", {
        x: 128,
        y: 230,
        size: 26,
        font: "textMed",
        color: "#eef5fc",
        tracking: 0.11,
      })
    );
    overlay.add(headline, subtitle);

    const sunScreenVec = new THREE.Vector3();
    let curTarget = [2.6, 5.4, -4.6];
    const heroBoundsPts = [
      new THREE.Vector3(-2.0, 1.5, -3.2),
      new THREE.Vector3(5.6, 1.5, -3.2),
      new THREE.Vector3(5.6, 16.5, -3.2),
      new THREE.Vector3(-2.0, 16.5, -3.2),
    ];

    function updateSunShadow() {
      sunCam.position.copy(shared.uSunDir.value).multiplyScalar(68).add(new THREE.Vector3(8, 4, -6));
      sunCam.lookAt(8, 4, -6);
      sunCam.updateMatrixWorld(true);
      sunCam.updateProjectionMatrix();
      sunMatrix.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    }
    updateSunShadow();

    return {
      carry: () => stage.projectBox(heroBoundsPts),

      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 3.5, ease.io3);
        const p1 = cue(s, 1, 0.0, 4.5, ease.io3);
        const totalP = clamp(p0 * 0.56 + p1 * 0.44);
        const settle = 1 - cue(s, 1, 3.4, 1.2, ease.io3);
        const animTime = s.t * (0.55 + 0.45 * settle);
        shared.uTime.value = animTime;

        // Visible golden-hour cloud-break light wake rolling left -> right across Tower 1 -> 2 -> 3 in Beat 0!
        shared.uCloudSweepX.value = lerp(-12.0, 48.0, ease.io3(clamp(p0 * 1.15)));
        shared.uCloudShift.value = totalP * 0.46 + animTime * 0.015;

        // Slightly more frontal golden-hour raking azimuth keeps Tower 1's shadow clear of Tower 2's `−62%` bronze inscription
        const sunAz = lerp(-0.74, -0.60, totalP);
        const sunEl = lerp(0.28, 0.34, totalP);
        shared.uSunDir.value.set(sunAz, sunEl, Math.sqrt(Math.max(0.05, 1 - sunAz * sunAz - sunEl * sunEl))).normalize();
        updateSunShadow();

        // Sweeping lateral tracking arc + capped dolly giving regal ~7.5% sky headroom above Tower 1 AND ~35% mirror bay!
        const camX = lerp(-19.8, -4.0, ease.io3(totalP));
        const camY = lerp(2.7, 5.9, ease.io3(totalP));
        const camZ = lerp(49.5, 42.6, ease.io3(totalP));
        const tgtX = lerp(5.4, 2.0, ease.io3(totalP));
        const tgtY = lerp(7.0, 6.35, ease.io3(totalP));
        curTarget = [tgtX, tgtY, -4.4];
        const hf = handFloat(s.t, { ampX: 2.6, ampY: 1.8, speed: 0.58, weight: settle * (1 - qOut), seed: 5 });

        stage.look({
          x: camX,
          y: camY,
          z: camZ,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.30 * settle, 0.16 * settle],
          float: hf,
        });

        shared.uCamPos.value.copy(stage.cam.position);
        skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);

        sunScreenVec.copy(stage.cam.position).add(new THREE.Vector3(-90, 28, -70)).project(stage.cam);
        shaftsPass.u.uSunUv.value.set(
          clamp(sunScreenVec.x * 0.5 + 0.5, -0.35, 0.38),
          clamp(sunScreenVec.y * 0.5 + 0.5, 0.16, 0.64)
        );
        shaftsPass.u.uStrength.value = lerp(0.18, 0.42, p0) * lerp(1.0, 0.84, p1) * (1 - qOut * 0.6);

        // Staggered architectural pavilion shafts telescoping upward cleanly from the belt cornice (y=4.76) without intruding into the open arched colonnade
        for (let ti = 0; ti < towerRiseGroups.length; ti++) {
          const rp = ease.out4(cue(s, 0, ti * 0.34, 2.35, ease.lin));
          const tr = towerRiseGroups[ti];
          const scY = lerp(0.28, 1.0, rp);
          tr.group.scale.y = scY;
          tr.group.position.y = tr.pivotY * (1.0 - scY);
        }

        // Staggered bronze inlaid inscription reveals synchronized with the rolling golden cloud-break light
        tabletMats[0].uniforms.uReveal.value = lerp(0.32, 1.0, cue(s, 0, 0.08, 1.65, ease.out3));
        tabletMats[1].uniforms.uReveal.value = lerp(0.10, 1.0, cue(s, 0, 0.62, 1.75, ease.out3));
        tabletMats[2].uniforms.uReveal.value = lerp(0.05, 1.0, cue(s, 0, 1.18, 1.75, ease.out3));

        // Sequential warm golden reading-hall lantern ignition cascading distinctly across Beat 1 (reflected in bay!)
        const g0 = lerp(0.14, 1.52, cue(s, 0, 2.1, 1.5, ease.io3));
        const g1 = lerp(0.06, 1.48, cue(s, 1, 0.15, 1.7, ease.io3));
        const g2 = lerp(0.04, 1.44, cue(s, 1, 1.05, 1.8, ease.io3));
        colonnadeMats[0].uniforms.uGlowPower.value = g0;
        colonnadeMats[1].uniforms.uGlowPower.value = g1;
        colonnadeMats[2].uniforms.uGlowPower.value = g2;
        shared.uLanternGains.value[0] = g0;
        shared.uLanternGains.value[1] = g1;
        shared.uLanternGains.value[2] = g2;

        // Visible calm cruise of the tiny sunlit sailboat expanding its V-wake across the open left bay
        const boatX = lerp(-21.2, -10.8, totalP) + animTime * 0.14;
        const boatZ = -13.0 + Math.sin(totalP * 2.2) * 0.45;
        boatGroup.position.set(boatX, 0.0, boatZ);
        boatGroup.rotation.set(Math.sin(animTime * 1.4) * 0.03, 0.04, Math.cos(animTime * 1.1) * 0.04);
        shared.uBoatPos.value.set(boatX, boatZ);

        // Sweeping flock of distant birds traversing the sunlit sky corridor
        for (let i = 0; i < birdCount; i++) {
          const b = birdBase[i];
          const bx = b.x + totalP * 11.5 * b.speed + animTime * 0.35;
          const by = b.y + totalP * 1.8 + Math.sin(animTime * 0.8 + i) * 0.32;
          dummy.position.set(bx, by, b.z);
          dummy.rotation.set(0.06, 0.22, b.bank + Math.sin(animTime * 0.95 + i) * 0.12);
          dummy.scale.setScalar(b.sc);
          dummy.updateMatrix();
          birdInst.setMatrixAt(i, dummy.matrix);
        }
        birdInst.instanceMatrix.needsUpdate = true;

        // Cohesive masked editorial rise decoupled cleanly from prism-louvre / vellum-turn transition warping
        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        headline.show(cue(s, 0, 0.0, 1.25, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.10, 1.20, ease.out3) * inGate, { style: "rise", by: "line", q: qText });
      },

      render(out, s) {
        // Pass 2: Explicit orthographic sun shadow depth map
        const prevBg = worldBgGroup.visible;
        const prevWater = waterMesh.visible;
        const prevOverride = stage.scene.overrideMaterial;
        worldBgGroup.visible = false;
        waterMesh.visible = false;
        stage.scene.overrideMaterial = depthOverrideMat;
        try {
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: true, clearDepth: true });
          // Also stamp alpha-tested lacy foliage canopy shadows directly into the same shadow depth buffer
          stage.scene.overrideMaterial = null;
          worldBgGroup.visible = true;
          const savedVis = worldBgGroup.children.map((ch) => ch.visible);
          worldBgGroup.children.forEach((ch) => {
            ch.visible = ch === leafInst;
          });
          leafInst.material = leafDepthMat;
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: false, clearDepth: false });
          leafInst.material = leafInstMat;
          worldBgGroup.children.forEach((ch, i) => {
            ch.visible = savedVis[i];
          });
        } finally {
          stage.scene.overrideMaterial = prevOverride;
          worldBgGroup.visible = prevBg;
          waterMesh.visible = prevWater;
        }

        // Pass 3: True mirrored GPU planar reflection pass (captures ALL towns, mountains, foliage, towers & sky!)
        reflCam.fov = stage.cam.fov;
        reflCam.aspect = stage.cam.aspect;
        reflCam.near = stage.cam.near;
        reflCam.far = stage.cam.far;
        reflCam.position.set(stage.cam.position.x, -stage.cam.position.y, stage.cam.position.z);
        reflCam.up.set(0, 1, 0);
        reflCam.lookAt(curTarget[0], -curTarget[1], curTarget[2]);
        reflCam.updateProjectionMatrix();
        reflCam.updateMatrixWorld(true);

        shared.uClipY.value = 1.0;
        shared.uQuietTitle.value = 0.0;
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
          shared.uQuietTitle.value = 1.0;
          shared.uCamPos.value.copy(stage.cam.position);
          skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
          skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        }

        // Pass 4 & 5: True 4× MSAA main world + restrained HDR shafts + selective DoF / Halation / AgX / FXAA
        stage.render(out, s, {
          bgPass: skyPass,
          prePost(colorRt) {
            shaftsPass.u.uTime.value = shared.uTime.value;
            shaftsPass.render(shaftsRt);
            compositePass.u.tScene.value = colorRt.texture;
            compositePass.render(compRt);
            return compRt;
          },
          post: {
            exposure: 1.08,
            bloom: 0.25,
            threshold: 0.94,
            radius: 0.82,
            halation: 0.42,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.24,
            saturation: 1.13,
            vignette: 0.22,
            grain: 0.014,
            aperture: 0.06,
            focusDist: 42.5,
            maxBlur: 0.0022,
          },
        });
        overlay.render(out);
      },

      dispose() {
        ctx.gfx.free(shadowRt);
        ctx.gfx.free(reflRt);
        ctx.gfx.free(shaftsRt);
        ctx.gfx.free(compRt);
        stage.dispose();
        for (const d of disposables) {
          if (d && typeof d.dispose === "function") d.dispose();
        }
      },
    };
  },
};
