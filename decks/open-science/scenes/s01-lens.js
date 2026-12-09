/**
 * Scene 01 — `lens` ("可透视的科学。" — Sunlit Chiaroscuro Observatory Rotunda)
 *
 * Multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Physical afternoon cerulean sky + sunlit silver-lined clouds visible through the opening dome slit
 *  - Pass 2: Explicit 2048×2048 orthographic sun shadow map slicing diagonally through the dome shutters
 *  - Pass 3: True mirrored GPU planar reflection (`reflRt`) glazed across the polished inlaid marble meridian floor
 *  - Pass 4: Hardware 4× MSAA 3D rotunda interior with custom GLSL3 shaders:
 *            ribbed coffered dome shell, animated sliding bronze shutters, fluted warm-limestone drum pilasters,
 *            two-tier dark walnut archive bookcases packed with leather-bound folios & warm gallery sconces,
 *            wrought-bronze mezzanine balcony balustrade, articulated rolling observer steps & scale figures,
 *            2048×2048 inlaid brass azimuth compass & meridian plaque floor, and a towering ivory-and-brass
 *            equatorial refractor telescope with coated anti-reflective glass objective angled toward the sky
 *  - Pass 5: Half-res volumetric golden afternoon cathedral light shaft streaming through the dome slit
 *            + drifting glowing sunlit dust motes + `gfx.post()` (Bloom, warm film Halation, AgX, FXAA 3.11)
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
  vec3 zenith = toLin(vec3(0.06, 0.25, 0.60));
  vec3 horizon = toLin(vec3(0.84, 0.90, 0.96));
  // Omit hard solar disc inside the narrow arched dome slit so no crisp circle ever clips against dark dome ceiling during B0 slew
  vec3 skyDir = normalize(vec3(uSunDir.x, -0.35, uSunDir.z));
  vec3 sunCol = vec3(1.85, 1.48, 1.02);
  vec3 col = skyRadiance(rd, skyDir, zenith, horizon, sunCol);
  vec4 clouds = cloudLayer(vec3(10.0, 0.0, 10.0), rd, uSunDir, 56.0, uTime * 1.4 + 4.0, 0.56);
  // Subtle warm diffuse solar skylight haze glowing softly along the slit margin
  float mieSoft = pow(max(dot(rd, normalize(uSunDir)), 0.0), 4.0) * 0.28;
  col += vec3(1.18, 0.98, 0.72) * mieSoft;
  // Deepen zenith cobalt slightly inside skylight opening so sky reads richly blue beside golden sun shaft
  col = mix(col, toLin(vec3(0.06, 0.28, 0.68)), smoothstep(0.28, 0.72, rd.y) * 0.45);
  col = mix(col, clouds.rgb * 1.18, clouds.a * 0.82);
  o = vec4(max(col * 0.96, vec3(0.0)), 1.0);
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
out vec4 vClipPos;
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
  vShadowCoord = uSunMatrix * vec4(wp.xyz + wn * 0.045, 1.0);
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

// Architectural warm limestone, coffered dome iron/timber, and antique walnut shader with live warm sconce spill
const ARCH_FRAG =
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
uniform float uMode; // 0=limestone ashlar, 1=coffered vault, 2=walnut wood, 3=bookshelf bay, 4=cream enamel
uniform float uOpenFrac;
uniform float uClipY;

// Compute clean golden sunlight slit opening mask entering through the rotating observatory shutter
float slitSunlight(vec3 wp, vec3 sunDir, float openFrac) {
  // Trace ray from surface point toward sun up to hemisphere shell r = 16.0 centered at (0, 9.8, 0)
  vec3 c = vec3(0.0, 9.8, 0.0);
  vec3 oc = wp - c;
  float b = dot(oc, sunDir);
  float disc = b * b - (dot(oc, oc) - 16.2 * 16.2);
  if (disc < 0.0) return 0.0;
  float t = -b + sqrt(disc);
  vec3 hit = wp + sunDir * max(t, 0.0);
  if (hit.y < 10.6) return 0.0;
  // Rotate around dome azimuth so slit faces sun azimuth (-0.52, -0.85)
  float ca = cos(0.46), sa = sin(0.46);
  float rx = hit.x * ca - hit.z * sa;
  float rz = hit.x * sa + hit.z * ca;
  if (rz > 6.5) return 0.0;
  float halfW = mix(0.65, 3.85, openFrac);
  float edge = 1.0 - smoothstep(halfW - 0.32, halfW + 0.24, abs(rx));
  float sill = smoothstep(10.6, 11.4, hit.y);
  return edge * sill;
}

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;

  vec3 N = normalize(gl_FrontFacing ? vWorldN : -vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 absN = abs(N);
  vec2 stUv = absN.y > 0.72 ? vWorldPos.xz : (absN.x > absN.z ? vWorldPos.zy : vWorldPos.xy);

  vec3 albedo = uBaseColor * vTint;
  float rough = uRough;
  float f0 = 0.04;
  float ao = 1.0;
  vec3 emissive = vec3(0.0);

  if (uMode < 0.5) {
    // Warm aged travertine-limestone rotunda masonry with subtle per-block shift
    float ang = atan(vWorldPos.x, vWorldPos.z);
    vec2 cylUv = vec2(ang * 14.5, vWorldPos.y);
    float seam = 0.0;
    float g = stoneGrain(length(vWorldPos.xz) > 12.2 ? cylUv : stUv, uTileSize, seam);
    float macro = (_sfFbm(cylUv * 0.22) - 0.5) * 0.18;
    albedo *= clamp(g + macro, 0.28, 1.15);
    N = perturbNormal2(N, length(vWorldPos.xz) > 12.2 ? cylUv : stUv, 1.8, 0.06);
    rough = clamp(uRough + seam * 0.22 + (1.0 - g) * 0.14, 0.25, 0.96);
    ao *= 1.0 - seam * 0.45;
  } else if (uMode < 1.5) {
    // Deep recessed coffered neoclassical bronze-slate dome ceiling panels
    float ang = atan(vWorldPos.x, vWorldPos.z);
    float elev = asin(clamp((vWorldPos.y - 9.8) / 15.8, 0.0, 1.0));
    vec2 cg = vec2(ang * 24.0 / 6.2831853, elev * 7.5 / 1.5707963);
    vec2 cf = fract(cg);
    float rib = max(1.0 - smoothstep(0.07, 0.13, min(cf.x, 1.0 - cf.x)), 1.0 - smoothstep(0.09, 0.16, min(cf.y, 1.0 - cf.y)));
    float innerStep = max(1.0 - smoothstep(0.18, 0.23, min(cf.x, 1.0 - cf.x)), 1.0 - smoothstep(0.21, 0.26, min(cf.y, 1.0 - cf.y)));
    float panelGrain = 0.88 + (_sfFbm(cg * 4.5) - 0.5) * 0.22;
    vec3 recessCol = albedo * 0.46;
    vec3 ribCol = albedo * vec3(1.38, 1.24, 1.06);
    albedo = mix(mix(recessCol, albedo * 0.82, innerStep), ribCol, rib) * panelGrain;
    rough = mix(0.78, 0.46, rib);
    f0 = mix(0.04, 0.16, rib);
    ao = mix(0.45, 1.0, rib * 0.7 + innerStep * 0.3);
  } else if (uMode < 2.5) {
    // Rich hand-rubbed dark observatory walnut timber with longitudinal grain streaks
    float ring = _sfFbm(vec2(stUv.x * 1.4, stUv.y * 8.5 + _sfNoise(stUv * 2.2) * 0.9));
    float stripe = sin(stUv.y * 28.0 + ring * 9.0) * 0.5 + 0.5;
    albedo *= 0.66 + 0.38 * ring + 0.12 * stripe;
    rough = mix(0.34, 0.56, 1.0 - stripe);
    f0 = 0.055;
  } else if (uMode < 3.5) {
    // Rich antique scientific library folio spines packed along recessed curved shelves
    float ang = atan(vWorldPos.x, vWorldPos.z);
    vec2 buv = vec2(ang * 15.0 * 4.8, vWorldPos.y * 1.65);
    float shelfRow = fract(buv.y);
    float shelfBoard = 1.0 - smoothstep(0.06, 0.12, shelfRow);
    float bId = floor(buv.x);
    float rId = floor(buv.y);
    float h1 = _sfHash(vec2(bId, rId * 7.3));
    float h2 = _sfHash(vec2(bId * 3.1, rId * 11.7));
    float bHeight = 0.62 + h1 * 0.28;
    float gap = 1.0 - smoothstep(0.04, 0.11, min(fract(buv.x), 1.0 - fract(buv.x)));
    float isBook = step(shelfRow, bHeight) * (1.0 - shelfBoard) * (1.0 - gap);
    vec3 leatherA = toLin(vec3(0.32, 0.12, 0.08)); // oxblood folio
    vec3 leatherB = toLin(vec3(0.11, 0.17, 0.20)); // slate cloth
    vec3 leatherC = toLin(vec3(0.42, 0.30, 0.16)); // calfskin ochre
    vec3 leatherD = toLin(vec3(0.17, 0.22, 0.13)); // botanical moss
    vec3 spine = h2 < 0.28 ? leatherA : (h2 < 0.54 ? leatherB : (h2 < 0.80 ? leatherC : leatherD));
    float goldBand = smoothstep(0.92, 0.98, sin(shelfRow * 24.0 + h1 * 6.0)) * step(0.45, h1);
    spine = mix(spine, toLin(vec3(0.76, 0.58, 0.26)), goldBand * 0.72);
    vec3 shelfWood = toLin(vec3(0.14, 0.085, 0.048));
    vec3 cavity = toLin(vec3(0.018, 0.014, 0.012));
    albedo = mix(cavity, spine * (0.72 + 0.45 * h1), isBook);
    albedo = mix(albedo, shelfWood, shelfBoard);
    rough = mix(0.88, 0.46, isBook);
    ao = mix(0.28, 1.0, shelfBoard * 0.7 + isBook * smoothstep(0.08, 0.45, shelfRow));
  } else {
    // Satin lacquered creamy-ivory brass-era optical refractor enamel tube
    float sheenN = (_sfNoise(stUv * 12.0) - 0.5) * 0.04;
    albedo = toLin(vec3(0.95, 0.90, 0.80)) * (0.96 + sheenN);
    rough = 0.26 + sheenN * 0.6;
    f0 = 0.065;
  }

  float floorAo = mix(0.42, 1.0, smoothstep(0.0, 2.2, vWorldPos.y));
  ao *= floorAo;

  float shadowPcf = sampleShadowPCF(tShadow, vShadowCoord, 0.0012, 2.6);
  float slit = slitSunlight(vWorldPos, L, uOpenFrac);
  // Use unperturbed geometric normal vWorldN.y so bumped vertical cylinder edges never speckle across the threshold
  float onPodiumTop = (uMode < 0.5 && vWorldPos.y > 0.05 && vWorldPos.y < 0.75 && abs(normalize(vWorldN).y) > 0.85 && length(vWorldPos.xz - vec2(-2.6, -1.6)) < 3.6) ? 1.0 : 0.0;
  float podiumTame = mix(1.0, 0.06, onPodiumTop);
  float directShadow = shadowPcf * podiumTame * (uMode > 3.5 || length(vWorldPos.xz) < 11.8 ? max(slit, smoothstep(8.2, 12.6, vWorldPos.y) * 0.35) : slit);

  // Balanced cool cerulean vault bounce contrasted with rich warm golden floor bounce
  vec3 skyVault = toLin(vec3(0.28, 0.36, 0.48)) * mix(0.20, 0.42, uOpenFrac);
  vec3 warmBounce = toLin(vec3(0.76, 0.48, 0.22)) * mix(0.22, 0.56, uOpenFrac);

  vec3 col = hemiBounceLight(
    N, L, V, albedo,
    uSunCol, skyVault, warmBounce,
    rough, f0, ao, 0.0, vec3(0.0), directShadow
  );
  // Rich satin pearl-ivory lacquered metal anisotropy across the refractor tube (blue open-skylight reflection stripe + warm brass floor bounce)
  if (uMode > 3.5) {
    vec3 keyCyl = normalize(vec3(0.76, 0.36, 0.54));
    vec3 skyCyl = normalize(vec3(-0.34, 0.86, -0.38));
    float ndlCyl = max(dot(N, keyCyl), 0.0);
    float sideShade = pow(clamp(dot(N, keyCyl) * 0.5 + 0.5, 0.0, 1.0), 1.85);
    vec3 hCyl = normalize(keyCyl + V);
    vec3 hSky = normalize(skyCyl + V);
    float microLacq = (_sfNoise(vec2(vWorldPos.x * 38.0 + vWorldPos.z * 38.0, vWorldPos.y * 10.0)) - 0.5) * 0.06;
    float rivetRing = smoothstep(0.95, 0.99, abs(sin(vWorldPos.y * 8.4))) * 0.14;
    float lacquerSpec = pow(max(dot(N, hCyl), 0.0), 130.0) * 2.25 + pow(max(dot(N, hCyl), 0.0), 26.0) * 0.32;
    float skyStreak = pow(max(dot(N, hSky), 0.0), 42.0) * 0.65 * uOpenFrac;
    float rimWarm = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    vec3 bellyCol = toLin(vec3(0.18, 0.16, 0.21));
    vec3 crownCol = toLin(vec3(0.96, 0.85, 0.68));
    col = col * 0.20 + albedo * (1.0 + microLacq - rivetRing) * mix(bellyCol, crownCol, sideShade) * (0.30 + 0.86 * ndlCyl);
    col += vec3(1.55, 1.34, 1.00) * lacquerSpec + vec3(0.56, 0.78, 1.08) * skyStreak + vec3(1.18, 0.88, 0.50) * rimWarm * 0.34;
  }
  // Lift leather-bound archive bookshelves with stronger warm overhang shadow depth & crisp specular book-spine foil glints
  if (uMode > 2.5 && uMode < 3.5) {
    float shelfRow = fract(vWorldPos.y * 1.65);
    float underShelfAO = smoothstep(0.98, 0.66, shelfRow) * 0.58 + 0.42; // deep realistic cast crevice under each protruding 3D walnut shelf
    float bayVar = 0.78 + 0.42 * _sfNoise(vec2(atan(vWorldPos.x, vWorldPos.z) * 14.0, floor(vWorldPos.y * 1.65)));
    float spineCurve = 0.76 + 0.34 * sin(fract(atan(vWorldPos.x, vWorldPos.z) * 15.0 * 4.8) * 3.14159265);
    col += albedo * toLin(vec3(0.76, 0.48, 0.25)) * 1.05 * bayVar * underShelfAO * spineCurve * mix(0.65, 1.0, uOpenFrac);
  }
  if (uMode < 0.5 && length(vWorldPos.xz) > 10.5 && vWorldPos.y < 10.5) {
    // Rich warm localized up/down candlelit sconce wall-wash halos anchored onto each limestone pilaster right behind its bronze bracket
    float aP = atan(vWorldPos.x, vWorldPos.z);
    float dAng = abs(fract(aP * 12.0 / 6.2831853 + 0.5) - 0.5) * 6.2831853 / 12.0 * 15.0;
    float wLo = exp(-(dAng * dAng * 1.45 + pow(vWorldPos.y - 4.15, 2.0) * 0.85));
    float wHi = exp(-(dAng * dAng * 1.45 + pow(vWorldPos.y - 8.60, 2.0) * 0.85)) * (vWorldPos.x > 4.5 ? 0.12 : 0.88);
    col += albedo * vec3(1.65, 0.94, 0.34) * (wLo + wHi) * 0.72;
    if (vWorldPos.y < 6.0) col += albedo * toLin(vec3(0.52, 0.34, 0.20)) * 0.34;
  }
  if (onPodiumTop > 0.5) {
    // Carved aged radial travertine plinth step with recessed radial joints — strictly below bloom threshold (eliminates clipped cream disc!)
    vec2 dp = vWorldPos.xz - vec2(-2.6, -1.6);
    float pr = length(dp);
    float pa = atan(dp.y, dp.x);
    float pSeam = 1.0 - smoothstep(0.012, 0.032, abs(sin(pa * 6.0)) * pr);
    float pierContact = smoothstep(1.16, 1.88, pr) * 0.52 + 0.48;
    float pGrain = 0.86 + 0.26 * _sfFbm(dp * 2.8);
    col = toLin(vec3(0.38, 0.30, 0.22)) * pGrain * pierContact * (1.0 - pSeam * 0.42);
  }
  // Rich upward warm marble-floor & cerulean skylight bounce illuminating curved coffered dome vault ribs
  if (uMode > 0.5 && uMode < 1.5) {
    float nearSlit = exp(-pow((vWorldPos.x + 2.0) * 0.12, 2.0)) * smoothstep(4.0, -14.0, vWorldPos.z);
    vec3 vaultGlow = mix(toLin(vec3(0.46, 0.34, 0.24)), toLin(vec3(0.48, 0.60, 0.78)), nearSlit * 0.52) * mix(0.50, 1.28, uOpenFrac);
    col += albedo * vaultGlow * (0.62 + 0.38 * ao);
  }

  // Subtle warm practical brass wall sconces spaced evenly around lower & mezzanine drum gallery
  float rWall = length(vWorldPos.xz);
  if (rWall > 8.5 && vWorldPos.y < 11.2) {
    float ang = atan(vWorldPos.x, vWorldPos.z);
    float sector = abs(fract(ang * 12.0 / 6.2831853 + 0.5) - 0.5) * 6.2831853 / 12.0 * rWall;
    float dy1 = vWorldPos.y - 3.9;
    float dy2 = vWorldPos.y - 8.4;
    float glow1 = exp(-(sector * sector * 0.38 + dy1 * dy1 * 0.34));
    float glow2 = exp(-(sector * sector * 0.42 + dy2 * dy2 * 0.40)) * 0.72;
    // Mute sconces slightly inside far-right upper headline vault so copy stays calm and legible
    float quietRight = 1.0 - smoothstep(4.0, 12.5, vWorldPos.x) * smoothstep(5.5, 10.5, vWorldPos.y) * 0.65;
    col += vec3(1.65, 0.88, 0.28) * albedo * (glow1 + glow2) * 1.45 * quietRight;
  }

  // Gentle depth haze darkening far upper dome corners for rich cathedral scale
  float dist = length(vWorldPos - uCamPos);
  float haze = 1.0 - exp(-max(0.0, dist - 8.0) * 0.022);
  vec3 indoorAir = toLin(vec3(0.14, 0.12, 0.11)) * mix(0.35, 0.85, uOpenFrac);
  col = mix(col, indoorAir, haze * 0.42);
  // Subtle extra calm chiaroscuro shading strictly behind upper-right title while keeping coffered ribs softly legible
  float rVault = smoothstep(5.5, 14.5, vWorldPos.x) * smoothstep(9.2, 15.8, vWorldPos.y);
  col *= 1.0 - rVault * 0.28;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Brushed antique equatorial brass & warm gallery sconce globes
const BRASS_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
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
uniform vec3 uBaseColor;
uniform float uEmissive;
uniform float uOpenFrac;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
    if (uEmissive > 0.5) {
    // Soft warm opal-amber wall sconce globe instead of harsh blown-out pure white circle sticker
    vec3 N = normalize(vWorldN);
    vec3 V = normalize(uCamPos - vWorldPos);
    float core = pow(max(dot(N, V), 0.0), 0.85);
    o = vec4(mix(vec3(1.15, 0.52, 0.14), vec3(2.25, 1.38, 0.56), core), 1.0);
    return;
  }
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float brush = (_sfNoise(vec2(vWorldPos.x * 26.0 + vWorldPos.z * 26.0, vWorldPos.y * 8.0)) - 0.5) * 0.18;
  float patina = _sfFbm(vWorldPos.xy * 2.2 + vWorldPos.z * 1.9);
  vec3 metal = uBaseColor * (0.80 + brush + patina * 0.24);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.0) * mix(0.24, 1.0, uOpenFrac);
  // Tone down distant perimeter cornice rails so they read as refined antique brushed brass, never neon bloom lines
  float rHoriz = length(vWorldPos.xz);
  float railCalm = mix(1.0, 0.28, smoothstep(7.5, 13.0, rHoriz));
  float ndl = max(dot(N, L), 0.0);
  float ndh = max(dot(N, H), 0.0);
  float fres = 0.24 + 0.76 * pow(1.0 - max(dot(N, V), 0.0), 3.6);

  vec3 reflDir = reflect(-V, N);
  vec3 skyTint = mix(toLin(vec3(0.24, 0.16, 0.09)), toLin(vec3(0.55, 0.72, 0.92)), smoothstep(0.15, 0.78, reflDir.y) * uOpenFrac);
  vec3 col = metal * (toLin(vec3(0.20, 0.15, 0.10)) + uSunCol * ndl * shadow * 0.48 * railCalm);
  col += metal * (pow(ndh, 62.0) * 2.8 + pow(ndh, 16.0) * 0.42) * uSunCol * shadow * railCalm;
  col += metal * skyTint * fres * (0.78 * railCalm + 0.18);
  // Warm subtle rim glint separating instruments cleanly from walnut archive shelving
  col += vec3(1.18, 0.84, 0.42) * pow(1.0 - max(dot(N, V), 0.0), 3.6) * 0.18 * railCalm;
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Multi-coated astronomical crown-glass objective lens shader
const LENS_GLASS_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_ATMOS +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
out vec4 o;

uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform float uOpenFrac;
uniform float uClipY;

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.08 + 0.92 * pow(1.0 - ndv, 3.2);
  float r = length(vUv - 0.5) * 2.0;

  vec3 rdR = reflect(-V, N);
  vec3 skyR = skyRadiance(rdR, L, toLin(vec3(0.05, 0.24, 0.58)), toLin(vec3(0.84, 0.90, 0.96)), vec3(2.2, 1.68, 0.98));
  // Subtle magnesium-fluoride emerald-sapphire optical anti-reflective coating tint
  vec3 coat = mix(toLin(vec3(0.04, 0.16, 0.28)), toLin(vec3(0.16, 0.46, 0.48)), smoothstep(0.15, 0.92, r));
  vec3 interiorDepth = toLin(vec3(0.015, 0.028, 0.045)) * (1.0 - r * 0.45);
  // Crisp dual curved skylight window reflection glint sweeping over convex doublet face
  float spec1 = pow(max(dot(N, H), 0.0), 220.0) * 9.5;
  float spec2 = pow(max(dot(N, normalize(vec3(-0.35, 0.88, 0.32) + V)), 0.0), 46.0) * 1.35 * uOpenFrac;
  vec3 col = mix(interiorDepth, coat * 0.48 + skyR * 0.72 * uOpenFrac, fres);
  col += vec3(1.55, 1.32, 0.96) * spec1 + vec3(0.75, 0.96, 1.18) * spec2;
  col += coat * smoothstep(0.82, 0.98, r) * 0.45;
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Polished veined dark-slate & ivory marble meridian observatory floor with 2048×2048 inlaid brass azimuth dial + real planar reflection
const FLOOR_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
in vec4 vShadowCoord;
in vec4 vClipPos;
out vec4 o;

uniform sampler2D tDial;
uniform sampler2D tRefl;
uniform sampler2D tShadow;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uSunCol;
uniform float uOpenFrac;

float floorSlitMask(vec3 wp, vec3 sunDir, float openFrac) {
  vec3 c = vec3(0.0, 9.8, 0.0);
  vec3 oc = wp - c;
  float b = dot(oc, sunDir);
  float disc = b * b - (dot(oc, oc) - 16.2 * 16.2);
  if (disc < 0.0) return 0.0;
  vec3 hit = wp + sunDir * max(-b + sqrt(disc), 0.0);
  float ca = cos(0.46), sa = sin(0.46);
  float rx = hit.x * ca - hit.z * sa;
  float rz = hit.x * sa + hit.z * ca;
  if (rz > 6.5) return 0.0;
  float halfW = mix(0.65, 3.85, openFrac);
  return (1.0 - smoothstep(halfW - 0.38, halfW + 0.32, abs(rx))) * smoothstep(10.6, 11.4, hit.y);
}

void main() {
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float r = length(vWorldPos.xz);

  // Subtle veined Nero Marquina charcoal & sunlit ivory Travertine concentric inlay slabs
  float veinA = _sfFbm(vWorldPos.xz * 0.42 + vec2(_sfFbm(vWorldPos.xz * 0.85) * 1.8));
  float veinLine = smoothstep(0.46, 0.50, veinA) * (1.0 - smoothstep(0.50, 0.54, veinA));
  float ang = atan(vWorldPos.z, vWorldPos.x);
  float radialSeam = 1.0 - smoothstep(0.008, 0.022, abs(sin(ang * 12.0)) * r);
  float ringSeam = 1.0 - smoothstep(0.012, 0.030, abs(fract(r * 0.32) - 0.5) * 3.12);
  float seam = max(radialSeam, ringSeam) * smoothstep(2.2, 2.8, r);

  float ivoryRing = smoothstep(6.1, 6.2, r) * (1.0 - smoothstep(9.3, 9.4, r));
  vec3 darkMarble = toLin(mix(vec3(0.075, 0.088, 0.105), vec3(0.145, 0.155, 0.172), veinA)) + toLin(vec3(0.55, 0.48, 0.38)) * veinLine * 0.32;
  vec3 paleMarble = toLin(mix(vec3(0.68, 0.63, 0.55), vec3(0.84, 0.79, 0.70), veinA)) - toLin(vec3(0.18, 0.15, 0.12)) * veinLine * 0.35;
  vec3 stoneAlb = mix(darkMarble, paleMarble, ivoryRing) * (1.0 - seam * 0.52);

  // High-res inlaid brushed-brass meridian compass rose & degree numerals
  vec2 dialUv = vWorldPos.xz / 24.0 + 0.5;
  float brassMask = (dialUv.x > 0.0 && dialUv.x < 1.0 && dialUv.y > 0.0 && dialUv.y < 1.0)
    ? texture(tDial, dialUv).a : 0.0;
  vec3 brassAlb = toLin(vec3(0.84, 0.65, 0.32)) * (0.86 + 0.24 * veinA);

  vec3 albedo = mix(stoneAlb, brassAlb, brassMask * 0.94);
  float rough = mix(0.24 + (1.0 - veinA) * 0.14 + seam * 0.45, 0.16, brassMask);
  float f0 = mix(0.05, 0.48, brassMask);
  float pierAo = smoothstep(1.3, 4.4, length(vWorldPos.xz - vec2(-2.6, -1.6)));
  float wallAo = smoothstep(15.6, 12.2, r);
  float ao = clamp(pierAo * wallAo * (1.0 - seam * 0.35), 0.18, 1.0);

  float slit = floorSlitMask(vWorldPos, L, uOpenFrac);
  float shadow = sampleShadowPCF(tShadow, vShadowCoord, 0.0009, 2.8) * slit;

  vec3 skyVault = toLin(vec3(0.18, 0.32, 0.54)) * mix(0.14, 0.38, uOpenFrac);
  vec3 warmFill = toLin(vec3(0.45, 0.28, 0.14)) * mix(0.12, 0.28, uOpenFrac);

  vec3 col = hemiBounceLight(
    N, L, V, albedo,
    uSunCol * 0.76, skyVault, warmFill,
    rough, f0, ao, 0.0, vec3(0.0), shadow
  );

  // Broad warm golden bounce spill immediately framing the dazzling sunbeam patch on the floor
  float softPatch = floorSlitMask(vWorldPos, normalize(L + vec3(0.06, -0.02, 0.04)), uOpenFrac + 0.26);
  col += vec3(0.75, 0.46, 0.20) * albedo * softPatch * 0.28;

  // Glossy Fresnel planar mirror reflection glazed subtly across honed marble floor
  vec2 sUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 rUv = vec2(sUv.x, 1.0 - sUv.y);
  vec2 micro = vec2(veinA - 0.5, _sfNoise(vWorldPos.xz * 2.6) - 0.5) * 0.0045;
  vec3 reflA = texture(tRefl, clamp(rUv + micro, 0.004, 0.996)).rgb;
  vec3 reflB = texture(tRefl, clamp(rUv - micro + vec2(0.004, 0.0), 0.004, 0.996)).rgb;
  vec3 reflC = texture(tRefl, clamp(rUv + vec2(-0.004, 0.003), 0.004, 0.996)).rgb;
  vec3 reflCol = (reflA * 0.45 + reflB * 0.28 + reflC * 0.27);
  float fres = clamp(0.06 + 0.62 * pow(1.0 - max(dot(N, V), 0.0), 3.4), 0.06, 0.68);
  col += reflCol * fres * mix(0.46, 0.24, ivoryRing) * (1.0 - seam * 0.8) * pierAo;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Diagonal volumetric afternoon cathedral sunlight shaft pouring cleanly from upper-left dome slit across refractor onto floor
const SHAFT_FRAG =
  GLSL_ATMOS +
  `
uniform float uOpenFrac;
uniform float uShiftX;
void main() {
  // Slanted cathedral shaft anchored physically straight out of the sunlit open dome shutter slit
  vec2 origin = vec2(0.41 + uShiftX, 1.04);
  vec2 dir = normalize(vec2(0.18, -0.984));
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 d = vUv - origin;
  float along = dot(d, dir);
  float across = dot(d, perp);
  if (along < 0.0) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float halfW = mix(0.022, 0.115, uOpenFrac) + along * 0.14;
  float envAcross = 1.0 - smoothstep(halfW * 0.20, halfW, abs(across));
  float envAlong = smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(0.72, 1.16, along));
  float rib1 = 0.72 + 0.28 * sin(across * 42.0 / (0.65 + along) + uTime * 0.18);
  float rib2 = 0.80 + 0.20 * cos(across * 70.0 / (0.65 + along) - 1.2);
  float dust = 0.82 + 0.18 * _atNoise(vec2(across * 9.0, along * 4.5 - uTime * 0.08));
  float s = envAcross * envAlong * rib1 * rib2 * dust * mix(0.09, 0.24, uOpenFrac);
  float protectRight = 1.0 - smoothstep(0.56, 0.76, vUv.x) * smoothstep(0.58, 0.86, vUv.y);
  vec3 col = mix(vec3(1.52, 1.18, 0.68), vec3(1.24, 0.82, 0.36), along) * s * protectRight;
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tShafts;
void main() {
  o = vec4(texture(tScene, vUv).rgb + texture(tShafts, vUv).rgb, 1.0);
}
`;

const DUST_VERT = `precision highp float;
in vec3 position;
in float aSeed;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;
uniform float uResY;
out float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.28 + aSeed * 17.0) * 0.42;
  p.y += cos(uTime * 0.24 + aSeed * 23.0) * 0.28 - uTime * 0.06;
  p.y = mod(p.y, 13.0) + 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 1.0);
  gl_PointSize = clamp((1.5 + fract(aSeed * 9.1) * 2.8) * (uResY / 720.0) * (10.5 / dist), 1.4, 5.8);
  // Sparkle predominantly inside the blazing golden sunlit column
  float beamCenter = lerpBeam(p.y);
  float inBeam = exp(-pow((p.x - beamCenter) * 0.26, 2.0) - pow((p.z + 1.4) * 0.22, 2.0));
  vAlpha = inBeam * (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.9 + aSeed * 41.0)));
  gl_Position = projectionMatrix * mv;
}
`.replace(
  "float beamCenter = lerpBeam(p.y);",
  "float beamCenter = mix(1.8, -5.2, clamp(p.y / 14.0, 0.0, 1.0));"
);

const DUST_FRAG = `precision highp float;
in float vAlpha;
out vec4 o;
uniform float uGain;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = exp(-d * d * 4.8) * smoothstep(1.0, 0.3, d);
  o = vec4(vec3(1.95, 1.48, 0.82), glow * vAlpha * uGain);
}
`;

// Slotted hemispherical observatory dome mesh (leaving clean open arc aligned to local -Z)
function buildSlottedDomeGeo(radius = 15.8, slitHalfWidth = 3.9, segU = 96, segV = 34) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let iv = 0; iv <= segV; iv++) {
    const phi = (iv / segV) * (Math.PI * 0.495); // 0 = base ring, pi/2 = zenith
    const y = Math.sin(phi) * radius;
    const rr = Math.cos(phi) * radius;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2; // 0 = +Z, pi = -Z
      const x = Math.sin(theta) * rr;
      const z = Math.cos(theta) * rr;
      positions.push(x, y, z);
      const nx = -x / radius;
      const ny = -y / radius;
      const nz = -z / radius;
      normals.push(nx, ny, nz);
      uvs.push(u, iv / segV);
    }
  }
  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      const mx = (positions[a * 3] + positions[d * 3]) * 0.5;
      const mz = (positions[a * 3 + 2] + positions[d * 3 + 2]) * 0.5;
      if (mz < 5.6 && Math.abs(mx) < slitHalfWidth) continue;
      indices.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

// Curved sliding dome shutter leaf tracing the upper meridian curve of the rotunda dome
function buildShutterLeafGeo(radius = 15.35, width = 4.15) {
  const segV = 28;
  const segU = 4;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    const ang = lerp(-0.04, Math.PI * 0.56, t);
    const y = Math.sin(ang) * radius;
    const z = -Math.cos(ang) * radius;
    for (let iu = 0; iu <= segU; iu++) {
      const s = iu / segU;
      const x = (s - 0.5) * width;
      positions.push(x, y, z);
      uvs.push(s, t);
    }
  }
  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// 2048×2048 inlaid brass azimuth compass rose & meridian dial texture flush in marble floor
function createMeridianDialTexture(ctx) {
  return ctx.createSurfaceTexture({
    width: 2048,
    height: 2048,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 16,
    flipY: false,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5 - (2.6 / 24) * width;
      const cy = height * 0.5 - (1.6 / 24) * height;
      const pxPerM = width / 24;

      c2d.strokeStyle = "#ffffff";
      c2d.fillStyle = "#ffffff";

      // Concentric inlaid brass meridian rings
      for (const [radM, lw] of [
        [2.9, 10],
        [3.25, 4],
        [5.35, 9],
        [6.18, 14],
        [7.75, 5],
        [9.35, 13],
      ]) {
        c2d.lineWidth = lw;
        c2d.beginPath();
        c2d.arc(cx, cy, radM * pxPerM, 0, Math.PI * 2);
        c2d.stroke();
      }

      // Degree vernier graduations around the grand 6.18 m & 7.75 m rings
      for (let deg = 0; deg < 360; deg += 2) {
        const a = (deg * Math.PI) / 180;
        const isMajor = deg % 30 === 0;
        const isMid = deg % 10 === 0;
        const r0 = (isMajor ? 5.38 : isMid ? 5.74 : 5.96) * pxPerM;
        const r1 = 6.18 * pxPerM;
        c2d.lineWidth = isMajor ? 8 : isMid ? 4.5 : 2.2;
        c2d.beginPath();
        c2d.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c2d.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c2d.stroke();
      }

      // Long cardinal meridian hairline inlay rays
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        c2d.lineWidth = i % 2 === 0 ? 7 : 3;
        c2d.beginPath();
        c2d.moveTo(cx + Math.cos(a) * 3.25 * pxPerM, cy + Math.sin(a) * 3.25 * pxPerM);
        c2d.lineTo(cx + Math.cos(a) * 9.35 * pxPerM, cy + Math.sin(a) * 9.35 * pxPerM);
        c2d.stroke();
      }

      // Crisp engraved serif azimuth degree numerals inlaid in the pale marble outer ring
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      const labels = [
        [0, "090°"],
        [30, "120°"],
        [60, "150°"],
        [90, "180°"],
        [120, "210°"],
        [150, "240°"],
        [180, "270°"],
        [270, "000°"],
      ];
      for (const [deg, txt] of labels) {
        const a = (deg * Math.PI) / 180;
        const rr = 7.02 * pxPerM;
        c2d.save();
        c2d.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        c2d.rotate(a - Math.PI * 0.5);
        c2d.font = "700 48px 'Newsreader', 'Georgia', serif";
        c2d.fillText(txt, 0, 0);
        c2d.restore();
      }

      // Diegetic bronze-inlaid motto curved across front-facing illuminated meridian apron
      const phrase = "MERIDIAN · OPEN APERTURE";
      c2d.font = "700 40px 'Newsreader', 'Georgia', serif";
      const rTxt = 8.56 * pxPerM;
      const startA = Math.PI * 0.5 + 0.42;
      const stepA = -0.84 / (phrase.length - 1);
      for (let i = 0; i < phrase.length; i++) {
        const a = startA + i * stepA;
        c2d.save();
        c2d.translate(cx + Math.cos(a) * rTxt, cy + Math.sin(a) * rTxt);
        c2d.rotate(a - Math.PI * 0.5);
        c2d.fillText(phrase[i], 0, 0);
        c2d.restore();
      }
    },
  });
}

export const s01Lens = {
  id: "lens",
  title: "Open Observatory",
  enterWith: "fade",
  hud: false,
  beats: [
    { dur: 3.4, delay: 0.0, hold: 1.8, page: "01" },
    { dur: 4.2, delay: 0.5, hold: 4.2, page: "01A" },
  ],
  notes: [
    "科学曾被关在厚重的象牙塔与付费墙穹顶之下。当我们亲手摇开青铜天窗，午后的阳光才第一次毫无遮挡地倾泻到公共子午线上。",
    "这不仅是一次出版方式的改变，而是让每一具镜头、每一卷记录都面向世界敞开——一种真正可透视的科学。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };
    const rand = prng(202601);

    const stage = ctx.stage({
      fov: 38,
      near: 0.25,
      far: 120,
      ibl: "void",
      shadows: false,
      depthTexture: true,
      depthScale: 0.75,
      samples: 4,
      aa: "fxaa",
    });

    const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
    const reflRt = ctx.gfx.target({ scale: 0.5, depth: true, samples: 0, type: THREE.HalfFloatType });
    const shaftsRt = ctx.gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    const compRt = ctx.gfx.target({ scale: 1, type: THREE.HalfFloatType });
    const depthOverrideMat = track(new THREE.MeshDepthMaterial());

    const reflCam = new THREE.PerspectiveCamera(38, ctx.gfx.aspect || 16 / 9, 0.25, 120);
    const sunCam = new THREE.OrthographicCamera(-17, 17, 17, -17, 2, 65);
    const sunMatrix = new THREE.Matrix4();
    const sunDir = new THREE.Vector3(-0.44, 0.68, -0.59).normalize();

    const shared = {
      tShadow: { value: shadowRt.depthTexture },
      tRefl: { value: reflRt.texture },
      uSunMatrix: { value: sunMatrix },
      uSunDir: { value: sunDir.clone() },
      uCamPos: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3(4.65, 3.35, 1.88) },
      uOpenFrac: { value: 0.35 },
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
    const shaftsPass = track(
      ctx.gfx.pass(SHAFT_FRAG, {
        uOpenFrac: shared.uOpenFrac,
        uShiftX: { value: 0.0 },
      })
    );
    const compPass = track(
      ctx.gfx.pass(COMPOSITE_FRAG, {
        tScene: null,
        tShafts: shaftsRt.texture,
      })
    );

    const makeArchMat = (hex, mode, rough = 0.72, tile = [1.8, 0.9], extra = {}) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: ARCH_FRAG,
          side: extra.side ?? THREE.FrontSide,
          defines: extra.instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uTileSize: { value: new THREE.Vector2(tile[0], tile[1]) },
            uRough: { value: rough },
            uMode: { value: mode },
            uOpenFrac: shared.uOpenFrac,
            uClipY: shared.uClipY,
          },
        })
      );

    const stoneWallMat = makeArchMat(0x8e7f6d, 0, 0.78, [2.1, 0.95], { side: THREE.BackSide });
    const stoneSolidMat = makeArchMat(0xa59681, 0, 0.72, [1.5, 0.72]);
    const stoneInstMat = makeArchMat(0xa0907b, 0, 0.74, [1.5, 0.72], { instanced: true });
    const domeMat = makeArchMat(0x52483e, 1, 0.56, [2, 2], { side: THREE.DoubleSide });
    const walnutMat = makeArchMat(0x3a2415, 2, 0.44, [1.4, 1.4]);
    const walnutInstMat = makeArchMat(0x5c3c24, 2, 0.36, [1.4, 1.4], { instanced: true });
    const booksMat = makeArchMat(0x5a4636, 3, 0.68, [1, 1], { side: THREE.BackSide });
    const enamelMat = makeArchMat(0xede5d6, 4, 0.24, [1, 1]);

    const makeBrassMat = (hex, instanced = false, emissive = 0, side = THREE.FrontSide) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: BRASS_FRAG,
          side,
          defines: instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uEmissive: { value: emissive },
            uOpenFrac: shared.uOpenFrac,
            uClipY: shared.uClipY,
          },
        })
      );

    const brassMat = makeBrassMat(0xc59a50, false);
    const darkBronzeMat = makeBrassMat(0x463a2c, false, 0, THREE.DoubleSide);
    const bronzeInstMat = makeBrassMat(0x524231, true);
    const figMat = makeBrassMat(0x23201e, false);
    const sconceBulbMat = makeBrassMat(0xffd28a, true, 1);

    const lensGlassMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: LENS_GLASS_FRAG,
        uniforms: {
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uOpenFrac: shared.uOpenFrac,
          uClipY: shared.uClipY,
        },
      })
    );

    const dialTex = track(createMeridianDialTexture(ctx));
    const floorMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: FLOOR_FRAG,
        uniforms: {
          tDial: { value: dialTex.tex },
          tRefl: shared.tRefl,
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uOpenFrac: shared.uOpenFrac,
        },
      })
    );

    const rotundaGroup = new THREE.Group();
    const casterGroup = new THREE.Group();
    stage.add(rotundaGroup, casterGroup);

    const unitBox = track(new THREE.BoxGeometry(1, 1, 1));
    const dummy = new THREE.Object3D();

    // 1. Cylindrical rotunda limestone drum & recessed two-tier library bookshelf lining
    const drum = new THREE.Mesh(track(new THREE.CylinderGeometry(15.85, 15.85, 11.4, 72, 1, true)), stoneWallMat);
    drum.position.y = 5.7;
    rotundaGroup.add(drum);

    const lowerBooks = new THREE.Mesh(track(new THREE.CylinderGeometry(15.42, 15.42, 4.9, 64, 1, true)), booksMat);
    lowerBooks.position.y = 2.95;
    const upperBooks = new THREE.Mesh(track(new THREE.CylinderGeometry(15.42, 15.42, 3.6, 64, 1, true)), booksMat);
    upperBooks.position.y = 8.15;
    rotundaGroup.add(lowerBooks, upperBooks);

    // Dark walnut wainscoting base dado, mezzanine balcony ring & classical entablature cornice
    const addRing = (rOut, h, y, mat, seg = 64) => {
      const m = new THREE.Mesh(track(new THREE.TorusGeometry(rOut, h, 12, seg)), mat);
      m.rotation.x = Math.PI * 0.5;
      m.position.y = y;
      rotundaGroup.add(m);
      return m;
    };
    addRing(15.35, 0.52, 0.32, walnutMat);
    addRing(14.55, 0.34, 5.78, stoneSolidMat);
    addRing(13.82, 0.08, 6.92, brassMat); // mezzanine top rail
    addRing(15.05, 0.54, 10.18, stoneSolidMat); // grand drum ring beam
    addRing(14.88, 0.16, 10.68, brassMat); // rotating dome azimuth gear track

    // Mezzanine cantilevered stone gallery soffit
    const mezGeo = track(new THREE.RingGeometry(13.65, 15.85, 72));
    mezGeo.rotateX(Math.PI * 0.5);
    const mezFloor = new THREE.Mesh(mezGeo, walnutMat);
    mezFloor.position.y = 5.65;
    rotundaGroup.add(mezFloor);

    // Instanced fluted stone pilasters, vertical walnut bay mullions, balcony balusters & warm wall sconces
    const pilasterMats = [];
    const mullionMats = [];
    const balusterMats = [];
    const bulbMats = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rP = 15.18;
      dummy.position.set(Math.sin(a) * rP, 5.1, Math.cos(a) * rP);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(0.92, 10.2, 0.72);
      dummy.updateMatrix();
      pilasterMats.push(dummy.matrix.clone());

      // Mid-bay walnut dividers & proud horizontal shelf lips kept safely at r=15.22 (behind camera orbit r<=14.2 so no foreground post ever enters frame!)
      const am = a + Math.PI / 12;
      dummy.position.set(Math.sin(am) * 15.22, 5.1, Math.cos(am) * 15.22);
      dummy.rotation.set(0, am, 0);
      dummy.scale.set(0.24, 9.6, 0.54);
      dummy.updateMatrix();
      mullionMats.push(dummy.matrix.clone());
      for (const shY of [1.22, 2.44, 3.66, 4.86, 6.72, 7.92, 9.12]) {
        dummy.position.set(Math.sin(am) * 15.20, shY, Math.cos(am) * 15.20);
        dummy.rotation.set(0, am, 0);
        dummy.scale.set(3.40, 0.16, 0.62);
        dummy.updateMatrix();
        mullionMats.push(dummy.matrix.clone());
      }

      // Warm glowing brass-bracketed wall sconces (dark-bronze backplate + slender arm cradling each opal glass globe)
      for (const sy of [4.1, 8.55]) {
        const sx = Math.sin(a) * 14.58;
        const sz = Math.cos(a) * 14.58;
        if (sx > 5.0 && sy > 6.5) continue;
        // Brass mounting backplate flush against limestone drum pilaster
        dummy.position.set(Math.sin(a) * 14.88, sy - 0.16, Math.cos(a) * 14.88);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(0.24, 0.58, 0.08);
        dummy.updateMatrix();
        balusterMats.push(dummy.matrix.clone());
        // Horizontal bracket cup supporting the opal globe
        dummy.position.set(Math.sin(a) * 14.70, sy - 0.15, Math.cos(a) * 14.70);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(0.22, 0.10, 0.34);
        dummy.updateMatrix();
        balusterMats.push(dummy.matrix.clone());
        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.15);
        dummy.updateMatrix();
        bulbMats.push(dummy.matrix.clone());
      }
    }
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * 13.82, 6.38, Math.cos(a) * 13.82);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(0.055, 1.06, 0.055);
      dummy.updateMatrix();
      balusterMats.push(dummy.matrix.clone());
    }
    const mkInst = (geo, mat, arr, parent) => {
      const inst = new THREE.InstancedMesh(geo, mat, arr.length);
      arr.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
      return inst;
    };
    mkInst(unitBox, stoneInstMat, pilasterMats, rotundaGroup);
    mkInst(unitBox, walnutInstMat, mullionMats, rotundaGroup);
    mkInst(unitBox, bronzeInstMat, balusterMats, casterGroup);
    mkInst(track(new THREE.SphereGeometry(1, 10, 10)), sconceBulbMat, bulbMats, rotundaGroup);

    // Two slender antique rolling brass library ladders leaning gracefully against rear archive bays for sculptural foreground/midground depth
    for (const [angL, leanSign] of [[Math.PI + 0.38, 1], [Math.PI - 0.72, -1]]) {
      const ladG = new THREE.Group();
      ladG.position.set(Math.sin(angL) * 14.35, 0, Math.cos(angL) * 14.35);
      ladG.rotation.y = angL + Math.PI;
      ladG.rotation.x = -0.14;
      ladG.rotation.z = leanSign * 0.03;
      for (const rx of [-0.26, 0.26]) {
        const rail = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.036, 5.75, 10)), brassMat);
        rail.position.set(rx, 2.86, 0);
        ladG.add(rail);
      }
      for (let r = 0; r < 11; r++) {
        const rung = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8)), brassMat);
        rung.rotation.z = Math.PI * 0.5;
        rung.position.set(0, 0.52 + r * 0.48, 0);
        ladG.add(rung);
      }
      rotundaGroup.add(ladG);
    }

    // 2. Coffered rotating dome shell with animated split sliding bronze shutter leaves
    const domeGroup = new THREE.Group();
    domeGroup.position.y = 9.8;
    domeGroup.rotation.y = 0.46; // align vertical open slit directly to sunlit northwest afternoon sky!
    domeGroup.add(new THREE.Mesh(track(buildSlottedDomeGeo(15.85, 3.85)), domeMat));

    // Heavy arch girder cheeks framing both edges of the grand open skylight slit
    for (const side of [-1, 1]) {
      const archGeo = track(new THREE.TorusGeometry(15.55, 0.28, 12, 48, Math.PI * 0.58));
      const arch = new THREE.Mesh(archGeo, darkBronzeMat);
      arch.rotation.y = Math.PI * 0.5;
      arch.position.x = side * 3.88;
      domeGroup.add(arch);
    }

    const shutterGeo = track(buildShutterLeafGeo(15.25, 4.05));
    const shutterL = new THREE.Mesh(shutterGeo, darkBronzeMat);
    const shutterR = new THREE.Mesh(shutterGeo, darkBronzeMat);
    domeGroup.add(shutterL, shutterR);
    casterGroup.add(domeGroup);

    // 3. Towering Hero Classical Equatorial Refractor Telescope anchored on stepped travertine-and-walnut meridian pier
    const scopeRoot = new THREE.Group();
    scopeRoot.position.set(-2.6, 0, -1.6);

    const addCyl = (parent, rT, rB, h, y, mat, seg = 36) => {
      const m = new THREE.Mesh(track(new THREE.CylinderGeometry(rT, rB, h, seg)), mat);
      m.position.y = y;
      parent.add(m);
      return m;
    };
    // Circular stepped limestone podium & bronze collar rings
    addCyl(scopeRoot, 2.38, 2.58, 0.28, 0.14, stoneSolidMat, 48);
    addCyl(scopeRoot, 1.98, 2.15, 0.26, 0.41, stoneSolidMat, 48);
    // Use dark patinated antique bronze for the wide horizontal collar cap (eliminates bright clipped cream-gold specular disc!)
    addCyl(scopeRoot, 2.02, 2.02, 0.06, 0.55, darkBronzeMat, 48);
    const collarTrim = new THREE.Mesh(track(new THREE.TorusGeometry(2.02, 0.038, 10, 56)), brassMat);
    collarTrim.rotation.x = Math.PI * 0.5;
    collarTrim.position.y = 0.58;
    scopeRoot.add(collarTrim);
    // Tapered neoclassical fluted masonry equatorial column with raised brushed-brass astragal molding bands & walnut collar
    addCyl(scopeRoot, 0.92, 1.24, 3.85, 2.48, stoneSolidMat, 28);
    addCyl(scopeRoot, 1.26, 1.32, 0.16, 0.63, darkBronzeMat, 40);
    addCyl(scopeRoot, 1.06, 1.10, 0.22, 1.24, brassMat, 36);
    addCyl(scopeRoot, 1.03, 1.05, 0.10, 2.55, brassMat, 36);
    addCyl(scopeRoot, 0.97, 0.99, 0.10, 3.68, brassMat, 36);
    addCyl(scopeRoot, 0.98, 0.98, 0.42, 4.42, walnutMat, 32);
    addCyl(scopeRoot, 1.12, 0.96, 0.24, 4.72, brassMat, 36);
    addCyl(scopeRoot, 0.62, 0.84, 0.85, 5.22, darkBronzeMat, 28);

    // German equatorial fork head, setting circle graduated brass rings & mahogany/brass counterweight assembly
    const eqHead = new THREE.Group();
    eqHead.position.set(0, 5.88, 0);
    eqHead.rotation.y = 0.44;

    const polarAxis = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.32, 2.35, 24)), darkBronzeMat);
    polarAxis.rotation.x = Math.PI * 0.28;
    eqHead.add(polarAxis);

    const raCircle = new THREE.Mesh(track(new THREE.TorusGeometry(0.92, 0.055, 12, 48)), brassMat);
    raCircle.rotation.x = Math.PI * 0.78;
    raCircle.position.set(0, -0.35, 0.42);
    eqHead.add(raCircle);

    const decShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 3.1, 20)), brassMat);
    decShaft.rotation.z = Math.PI * 0.5;
    decShaft.position.set(-0.2, 0.35, -0.2);
    eqHead.add(decShaft);

    // Brass counterweight stack balancing the long optical tube on right side of pier
    for (const [cx, cr] of [[0.92, 0.46], [1.22, 0.42]]) {
      const cw = new THREE.Mesh(track(new THREE.CylinderGeometry(cr, cr, 0.22, 28)), brassMat);
      cw.rotation.z = Math.PI * 0.5;
      cw.position.set(cx, 0.35, -0.2);
      eqHead.add(cw);
    }

    // Declination pivot holding the soaring ivory-enameled & brushed-brass classical refractor tube
    const tubePivot = new THREE.Group();
    tubePivot.position.set(-1.02, 0.38, -0.2);

    const cradle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 1.65, 32)), brassMat);
    cradle.rotation.x = Math.PI * 0.5;
    tubePivot.add(cradle);

    const mainTubeFront = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.50, 5.8, 40)), enamelMat);
    mainTubeFront.rotation.x = Math.PI * 0.5;
    mainTubeFront.position.z = -3.1;
    tubePivot.add(mainTubeFront);

    const mainTubeRear = new THREE.Mesh(track(new THREE.CylinderGeometry(0.50, 0.34, 3.6, 36)), enamelMat);
    mainTubeRear.rotation.x = Math.PI * 0.5;
    mainTubeRear.position.z = 2.2;
    tubePivot.add(mainTubeRear);

    // Decorative machined brass reinforcing rings along the optical barrel
    for (const [tz, tr, th] of [[-5.85, 0.62, 0.38], [-4.2, 0.565, 0.12], [-1.9, 0.535, 0.14], [1.6, 0.47, 0.12], [3.85, 0.36, 0.24]]) {
      const ring = new THREE.Mesh(track(new THREE.CylinderGeometry(tr, tr, th, 40)), brassMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.z = tz;
      tubePivot.add(ring);
    }

    // Flared brass dew shield + gleaming recessed coated crown-glass objective doublet facing upward
    const dewShield = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 0.61, 1.35, 44, 1, true)), brassMat);
    dewShield.rotation.x = Math.PI * 0.5;
    dewShield.position.z = -6.55;
    tubePivot.add(dewShield);

    const objLens = new THREE.Mesh(track(new THREE.SphereGeometry(0.95, 36, 20, 0, Math.PI * 2, 0, 0.62)), lensGlassMat);
    objLens.rotation.x = -Math.PI * 0.5;
    objLens.position.z = -5.45;
    tubePivot.add(objLens);

    // Brass focuser barrel, eyepiece & delicate spoked brass handwheel at rear
    const focuser = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.24, 1.15, 24)), brassMat);
    focuser.rotation.x = Math.PI * 0.5;
    focuser.position.z = 4.45;
    const eyeWheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.52, 0.032, 10, 36)), brassMat);
    eyeWheel.position.z = 3.92;
    tubePivot.add(focuser, eyeWheel);

    // Parallel brass finder scope mounted cleanly on twin brass bracket collars
    const finder = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.09, 3.2, 20)), brassMat);
    finder.rotation.x = Math.PI * 0.5;
    finder.position.set(0.56, 0.50, -0.4);
    for (const fz of [-1.45, 0.72]) {
      const strut = new THREE.Mesh(unitBox, brassMat);
      strut.scale.set(0.08, 0.48, 0.08);
      strut.position.set(0.36, 0.34, fz);
      strut.rotation.z = -0.68;
      tubePivot.add(strut);
    }
    tubePivot.add(finder);

    eqHead.add(tubePivot);
    scopeRoot.add(eqHead);
    casterGroup.add(scopeRoot);

    // 4. Two gracefully sculpted miniature astronomer figures in long coats gazing up at the refractor
    const astro1 = createScholarFigure(figMat, disposables, { height: 1.76, gazePitch: -0.26, armRaise: 0.52 });
    astro1.position.set(1.85, 0, 2.55);
    astro1.rotation.y = 0.68;
    const astro2 = createScholarFigure(figMat, disposables, { height: 1.66, gazePitch: -0.18, armRaise: 0.0 });
    astro2.position.set(2.78, 0, 2.98);
    astro2.rotation.y = 0.46;
    casterGroup.add(astro1, astro2);

    // 5. Polished inlaid dark-and-ivory veined marble meridian floor
    const floorGeo = track(new THREE.CircleGeometry(16.1, 72));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    stage.add(floorMesh);

    // 6. Floating glowing golden sunlit dust motes inside the diagonal cathedral beam
    const dustCount = 110;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = lerp(-6.5, 4.5, rand());
      dustPos[i * 3 + 1] = lerp(0.8, 13.5, rand());
      dustPos[i * 3 + 2] = lerp(-6.2, 4.2, rand());
      dustSeed[i] = rand();
    }
    const dustGeo = track(new THREE.BufferGeometry());
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeed, 1));
    const dustMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: DUST_VERT,
        fragmentShader: DUST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: shared.uTime, uResY: { value: 720 }, uGain: { value: 0.72 } },
      })
    );
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    rotundaGroup.add(dustPoints);

    // 7. Bare, chrome-free editorial typography nestled quietly in the deep shadowed right-upper dome vault
    const overlay = ctx.overlay();
    const headline = track(
      ctx.text("可透视的科学。", {
        x: 1796,
        y: 72,
        align: "right",
        size: 74,
        font: "cjkSerif",
        color: "#fdf9f0",
        tracking: 0.02,
      })
    );
    const subtitle = track(
      ctx.text("当穹顶向所有人敞开", {
        x: 1790,
        y: 156,
        align: "right",
        size: 21,
        font: "textMed",
        color: "#e9dcc7",
        tracking: 0.14,
      })
    );
    overlay.add(headline, subtitle);

    let curTarget = [-0.6, 5.2, -2.4];
    const carryPts = [
      new THREE.Vector3(-4.8, 2.2, -3.5),
      new THREE.Vector3(0.4, 2.2, -0.5),
      new THREE.Vector3(0.4, 9.6, -0.5),
      new THREE.Vector3(-4.8, 9.6, -3.5),
    ];

    function updateSun() {
      sunCam.position.copy(shared.uSunDir.value).multiplyScalar(28).add(new THREE.Vector3(-1, 5, -1));
      sunCam.lookAt(-1, 5, -1);
      sunCam.updateMatrixWorld(true);
      sunCam.updateProjectionMatrix();
      sunMatrix.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    }
    updateSun();

    let firedShutterSfx = false;
    let firedChimeSfx = false;

    return {
      carry: () => stage.projectBox(carryPts),
      enter() {
        firedShutterSfx = false;
        firedChimeSfx = false;
      },
      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 3.3, ease.io3);
        const p1 = cue(s, 1, 0.0, 4.0, ease.io3);
        const totalP = clamp(p0 * 0.56 + p1 * 0.44);
        const settle = 1 - cue(s, 1, 3.1, 1.1, ease.io3);
        const animTime = s.t * (0.5 + 0.5 * settle);
        shared.uTime.value = animTime;

        // Physically slide heavy observatory dome shutters wide open across Beat 0 -> early Beat 1
        const openFrac = lerp(0.18, 1.0, ease.io3(clamp(p0 * 0.78 + p1 * 0.22)));
        shared.uOpenFrac.value = openFrac;
        const slideOffset = lerp(2.15, 6.25, openFrac);
        shutterL.position.x = -slideOffset;
        shutterR.position.x = slideOffset;

        // Heroic diagonal 3/4 elevation slew so the brass equatorial refractor reads as an iconic leaning silhouette through B1 HOLD (never edge-on vertical)
        tubePivot.rotation.x = lerp(0.52, 0.82, ease.io3(totalP));
        eqHead.rotation.y = lerp(0.86, 1.18, ease.io3(totalP));

        // Sweeping slight sunbeam travel accompanying the cranking dome skylight
        shared.uSunDir.value.set(lerp(-0.48, -0.40, totalP), lerp(0.64, 0.70, totalP), -0.60).normalize();
        updateSun();

        // Keep camera radius strictly <= 14.2m (clear of all r=14.9m shelf lips & r=15.2m vertical dividers across entire sweep)
        const camX = lerp(6.2, 4.0, ease.io3(totalP));
        const camY = lerp(3.55, 4.25, ease.io3(totalP));
        const camZ = lerp(12.2, 13.6, ease.io3(totalP));
        curTarget = [lerp(-0.9, 0.08, ease.io3(totalP)), lerp(4.82, 5.20, ease.io3(totalP)), -2.6];
        const hf = handFloat(s.t, { ampX: 2.2, ampY: 1.6, speed: 0.52, weight: settle * (1 - qOut), seed: 1 });

        stage.look({
          x: camX,
          y: camY,
          z: camZ,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.28 * settle, 0.16 * settle],
          float: hf,
        });

        shared.uCamPos.value.copy(stage.cam.position);
        skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        shaftsPass.u.uShiftX.value = lerp(-0.04, 0.02, totalP);
        dustMat.uniforms.uResY.value = ctx.gfx.H || 720;
        dustMat.uniforms.uGain.value = lerp(0.28, 0.86, openFrac) * (1 - qOut);

        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        headline.show(cue(s, 0, 0.08, 1.35, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.12, 1.25, ease.out3) * inGate, { style: "rise", by: "line", q: qText });

        if (s.p[0] > 0.10 && !firedShutterSfx) {
          firedShutterSfx = true;
          ctx.sfx("snap", { gain: 0.24, rate: 0.72 });
        }
        if (s.p[1] > 0.25 && !firedChimeSfx) {
          firedChimeSfx = true;
          ctx.sfx("glass", { gain: 0.22, pitch: 0.94 });
        }
        ctx.audio.param("hum", 0.24 * openFrac * (1 - qOut), { hold: 0.1 });
      },

      render(out, s) {
        // Pass 2: Explicit orthographic sun shadow map
        const prevFloor = floorMesh.visible;
        const prevRot = rotundaGroup.visible;
        const prevOverride = stage.scene.overrideMaterial;
        floorMesh.visible = false;
        rotundaGroup.visible = false;
        stage.scene.overrideMaterial = depthOverrideMat;
        try {
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: true, clearDepth: true });
        } finally {
          stage.scene.overrideMaterial = prevOverride;
          floorMesh.visible = prevFloor;
          rotundaGroup.visible = prevRot;
        }

        // Pass 3: Mirrored planar reflection for honed dark-marble meridian floor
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
        floorMesh.visible = false;
        dustPoints.visible = false;
        try {
          skyPass.render(reflRt);
          ctx.gfx.draw(stage.scene, reflCam, reflRt, { clear: false, clearDepth: true });
        } finally {
          floorMesh.visible = true;
          dustPoints.visible = true;
          shared.uClipY.value = 0.0;
          shared.uCamPos.value.copy(stage.cam.position);
          skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
          skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        }

        // Pass 4 & 5: 4× MSAA rotunda hall + volumetric diagonal golden shaft + AgX / Halation / FXAA
        stage.render(out, s, {
          bgPass: skyPass,
          prePost(colorRt) {
            shaftsPass.u.uTime.value = shared.uTime.value;
            shaftsPass.render(shaftsRt);
            compPass.u.tScene.value = colorRt.texture;
            compPass.render(compRt);
            return compRt;
          },
          post: {
            exposure: 1.08,
            bloom: 0.28,
            threshold: 0.92,
            radius: 0.85,
            halation: 0.48,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.18,
            saturation: 1.10,
            vignette: 0.28,
            grain: 0.017,
            aperture: 0.0,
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
