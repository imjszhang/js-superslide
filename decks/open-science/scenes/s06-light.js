/**
 * Scene 06 — `light` ("把科学交还给光。" — Chiaroscuro Sunlit Arched-Window Museum Prism Gallery Hall)
 *
 * Multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Crisp pale morning cerulean-ivory sky pouring through two soaring recessed arched gallery windows (`GLSL_ATMOS`)
 *  - Pass 2: Explicit 2048×2048 orthographic morning sun shadow map projecting razor-clear arched window muntins,
 *            monumental limestone plinth & beveled glass prism shadows across the gallery plaster wall & stone floor
 *  - Pass 3: True mirrored GPU planar reflection (`reflRt`) glazed across the sunlit honed cream-limestone gallery floor
 *  - Pass 4: Hardware 4× MSAA architectural daylight museum gallery hall with custom GLSL3 shaders:
 *            hand-troweled warm lime-plaster walls bathed in bold chiaroscuro (deep warm espresso-taupe shade pierced
 *            by bright diagonal morning arched-window light patches & carved neoclassical wainscoted paneling),
 *            twin soaring deeply splayed arched windows framed in dark cast-bronze muntins & arched tracery,
 *            stepped chamfered travertine pedestal inlaid with a recessed 1024×512 serif bronze plaque (`OPEN SPECTRUM`),
 *            sculptural thick beveled optical crown-glass equilateral prism rendered in two custom dispersive Fresnel passes
 *            (interior back-facet caustics + polished glass front facets catching sharp studio window glints & bevel rims),
 *            AND a 100% physically continuous optical light path: collimated golden sunbeam pouring directly from the
 *            upper-left arched window into the prism entry facet -> glowing refracted bridge bending *inside* the glass ->
 *            continuous expanding polychromatic dispersion fan (`spectralDispersion`) exiting directly from the right
 *            prism facet and painting a live textured spectral light band across the warm plaster back gallery wall
 *  - Pass 5: Half-res subtle diagonal sunlit window god-rays (`shaftsRt`) + drifting luminous gallery dust motes +
 *            `gfx.post()` (Bloom, delicate warm Kodak-style film Halation, AgX, FXAA 3.11)
 *  - Clean bare chrome-free closing manifesto resting on the calm bright sunlit lower limestone gallery floor band
 */

import * as THREE from "three";
import {
  GLSL_ATMOS,
  GLSL_COLOR,
  GLSL_OPTICS,
  GLSL_SURFACE,
  clamp,
  cue,
  ease,
  handFloat,
  lerp,
  prng,
} from "superslide";

const SKY_FRAG =
  GLSL_COLOR +
  GLSL_ATMOS +
  `
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uSunDir;
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 vp = uInvProj * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(vp.xyz / max(vp.w, 1e-4), 0.0)).xyz);
  vec3 zenith = toLin(vec3(0.56, 0.76, 0.94)) * 1.15;
  vec3 horizon = toLin(vec3(1.00, 0.94, 0.82)) * 1.65;
  vec3 sunCol = vec3(3.4, 2.85, 2.10);
  vec3 sky = skyRadiance(vec3(rd.x, max(rd.y, 0.0), rd.z), normalize(uSunDir), zenith, horizon, sunCol);
  o = vec4(max(sky, vec3(0.0)), 1.0);
}
`;

const WORLD_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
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
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vShadowCoord = uSunMatrix * vec4(wp.xyz, 1.0);
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

// Smooth museum Roman lime-plaster gallery walls, carved dado trim, travertine pedestal & cast-bronze architectural moldings
const GALLERY_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_OPTICS +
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
uniform vec3 uBaseColor;
uniform float uMatType; // 0=back/side lime plaster wall, 1=carved limestone pedestal/trim, 2=antique dark bronze, 3=window glowing sky glass
uniform float uFanProg;
uniform float uSpread;
uniform float uTime;
uniform float uClipY;

// Evaluate realistic twin tall arched-window sunlit projection pattern sweeping diagonally across back wall
float archedWindowLight(vec2 p) {
  float lit = 0.0;
  for (int i = 0; i < 2; i++) {
    float cx = i == 0 ? -3.35 : -0.15;
    vec2 q = vec2(p.x - cx, p.y - 2.45);
    float hw = 0.92;
    float inRect = (1.0 - smoothstep(hw - 0.08, hw + 0.08, abs(q.x))) * smoothstep(-1.42, -1.24, q.y) * (1.0 - smoothstep(1.22, 1.38, q.y));
    float dArch = length(vec2(q.x, q.y - 1.25));
    float inArch = 1.0 - smoothstep(hw - 0.08, hw + 0.08, dArch);
    float win = max(inRect, inArch * step(1.20, q.y));
    // Crisp dark cast-bronze cross muntin shadows slicing softly across the bright golden light patch
    float mv = smoothstep(0.032, 0.078, abs(q.x));
    float mh1 = smoothstep(0.032, 0.078, abs(q.y + 0.15));
    float mh2 = smoothstep(0.032, 0.078, abs(q.y - 1.25));
    lit = max(lit, win * mv * mh1 * mh2);
  }
  return lit;
}

void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;

  if (uMatType > 2.5) {
    // Luminous soft morning daylight glass glowing cleanly behind the recessed left arched museum windows
    float grad = smoothstep(1.0, 6.2, vWorldPos.y);
    vec3 lowGlow = vec3(2.45, 2.08, 1.56);
    vec3 hiSky = vec3(1.42, 1.72, 2.08);
    float hotCore = exp(-pow(length(vWorldPos.yz - vec2(4.25, -0.75)) * 0.62, 2.0));
    vec3 col = mix(lowGlow, hiSky, grad) + vec3(1.65, 1.36, 0.92) * hotCore;
    o = vec4(col, 1.0);
    return;
  }

  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 absN = abs(N);
  vec2 stUv = absN.y > 0.5 ? vWorldPos.xz : (absN.x > 0.5 ? vWorldPos.zy : vWorldPos.xy);

  vec3 albedo = uBaseColor;
  float rough = 0.80;
  float f0 = 0.045;
  float ao = 1.0;

  if (uMatType < 0.5) {
    // Hand-troweled satin Venetian lime-plaster with refined vertical recessed neoclassical wainscoting bays & subtle sheen mottling
    float trowel = _sfFbm(stUv * 0.58);
    float cloudW = _sfFbm(stUv * 1.65 + vec2(trowel * 1.4, -trowel * 0.9));
    float fine = (_sfNoise(stUv * 14.0) - 0.5) * 0.075;
    albedo = uBaseColor * (0.78 + trowel * 0.30 + cloudW * 0.14 + fine);
    rough = clamp(0.66 + (1.0 - cloudW) * 0.26, 0.56, 0.92);
    f0 = 0.055;
    if (absN.z > 0.6) {
      float bay = fract((vWorldPos.x + 3.6) / 3.2);
      float px = smoothstep(0.10, 0.125, bay) * (1.0 - smoothstep(0.875, 0.90, bay));
      float py = smoothstep(1.68, 1.76, vWorldPos.y) * (1.0 - smoothstep(5.45, 5.55, vWorldPos.y));
      float inner = smoothstep(0.125, 0.15, bay) * (1.0 - smoothstep(0.85, 0.875, bay))
                  * smoothstep(1.76, 1.84, vWorldPos.y) * (1.0 - smoothstep(5.37, 5.45, vWorldPos.y));
      float molding = px * py * (1.0 - inner);
      // Lower dado recessed wainscoting panels below y = 1.24m
      float ly = smoothstep(0.42, 0.48, vWorldPos.y) * (1.0 - smoothstep(1.12, 1.18, vWorldPos.y));
      float lInner = smoothstep(0.125, 0.15, bay) * (1.0 - smoothstep(0.85, 0.875, bay)) * smoothstep(0.48, 0.53, vWorldPos.y) * (1.0 - smoothstep(1.07, 1.12, vWorldPos.y));
      float lMold = px * ly * (1.0 - lInner);
      // Subtle recessed warm inner plaster shade separating framed neoclassical panels from stiles
      albedo *= 1.0 - (inner + lInner) * 0.10 - (molding + lMold) * 0.28;
      // Soft dark corner AO grounding pilasters & window return wall
      ao *= smoothstep(-5.65, -4.15, vWorldPos.x) * 0.32 + 0.68;
      ao *= mix(0.56, 1.0, smoothstep(0.0, 1.15, vWorldPos.y));
      ao *= mix(0.64, 1.0, smoothstep(6.6, 5.2, vWorldPos.y));
    } else if (absN.x > 0.6) {
      float dReveal = min(abs(vWorldPos.z + 0.75), abs(vWorldPos.z - 2.65));
      float bounce = (1.0 - smoothstep(0.85, 1.85, dReveal)) * smoothstep(0.8, 5.4, vWorldPos.y);
      albedo *= 1.0 + bounce * 0.24;
    }
    N = perturbNormal2(N, stUv, 3.2, 0.028);
  } else if (uMatType < 1.5) {
    // Smooth honed travertine limestone pedestal & architectural dado/cornice moldings
    float strata = _sfFbm(vec2(stUv.x * 0.9, stUv.y * 2.8));
    float pores = smoothstep(0.72, 0.90, _sfNoise(stUv * 18.0)) * -0.10;
    albedo = uBaseColor * (0.88 + strata * 0.22 + pores);
    rough = 0.48;
    f0 = 0.05;
    ao *= mix(0.62, 1.0, smoothstep(0.0, 0.35, vWorldPos.y));
    N = perturbNormal2(N, stUv, 4.4, 0.014);
  } else {
    // Hand-rubbed dark architectural bronze window mullions, turntable collar & plaque frame
    float brush = (_sfNoise(stUv * 24.0) - 0.5) * 0.14;
    albedo = uBaseColor * (0.88 + brush);
    rough = 0.28;
    f0 = 0.52;
  }

  float shPcf = sampleShadowPCF(tShadow, vShadowCoord, 0.0012, 2.5);
  float shadow = shPcf;
  if (uMatType < 0.5 && absN.z > 0.6) {
    // Rich architectural chiaroscuro on the back wall: velvety deep espresso-taupe shade pierced by glowing arched window patches
    float shift = (uSunDir.x + 0.64) * 3.8;
    float wPatch = archedWindowLight(vWorldPos.xy - vec2(shift, 0.0));
    shadow = wPatch * shPcf;
  }

  vec3 skyCol = toLin(vec3(0.56, 0.62, 0.72)) * 0.52;
  vec3 warmBounce = toLin(vec3(0.88, 0.75, 0.58)) * 0.62;
  vec3 col = hemiBounceLight(N, L, V, albedo, uSunCol, skyCol, warmBounce, rough, f0, ao, 0.0, vec3(0.0), shadow);
  // Lift shadowed neoclassical lime-plaster gallery bays slightly so molded relief & trowel grain stay richly velvety (never ink-crushed)
  if (uMatType < 0.5 && absN.z > 0.6) {
    float wallGrad = mix(0.85, 1.18, smoothstep(6.2, 1.4, vWorldPos.y));
    col += albedo * toLin(vec3(0.46, 0.37, 0.28)) * 0.42 * ao * wallGrad;
  }

  // Subtle ambient scattered chromatic wall bounce behind the bright airborne mid-room spectrum fan (starts far right to prevent oblique parallax disconnect)
  if (uMatType < 2.5 && absN.z > 0.6 && vWorldPos.z < -3.4) {
    float xStart = 2.45;
    float xEnd = mix(xStart + 0.08, 9.6, uFanProg);
    float along = clamp((vWorldPos.x - xStart) / 6.8, 0.0, 1.0);
    float centerY = mix(1.62, 1.04, along);
    float halfH = mix(0.45, 1.05 * uSpread, along);
    float dy = vWorldPos.y - centerY;
    float specT = clamp(0.5 + dy / max(halfH * 2.0, 0.05), 0.0, 1.0);
    float vEnv = 1.0 - smoothstep(0.28, 1.05, abs(dy) / max(halfH, 0.05));
    float hEnv = smoothstep(xStart, xStart + 1.65, vWorldPos.x) * (1.0 - smoothstep(xEnd - 1.15, xEnd + 0.25, vWorldPos.x));
    vec3 specCol = toLin(spectralDispersion(specT));
    float grainMod = 0.86 + 0.28 * _sfFbm(vWorldPos.xy * 2.4);
    float bandStrength = vEnv * hEnv * grainMod * smoothstep(0.22, 0.68, uFanProg);
    col += specCol * mix(0.46, 0.68, smoothstep(0.55, 0.95, specT)) * bandStrength;
  }

  // Rich diamond-shaped sunlit & iridescent rainbow refraction caustic gleaming on top of the pale travertine museum plinth beside the glass prism
  if (uMatType > 0.5 && uMatType < 1.5 && absN.y > 0.72 && vWorldPos.y > 1.32 && vWorldPos.y < 1.50) {
    vec2 dp = vWorldPos.xz - vec2(0.16, -0.58);
    float cPatch = exp(-dot(dp * vec2(1.55, 2.1), dp * vec2(1.55, 2.1)) * 2.2);
    float cSpec = clamp(dp.y * 1.55 + 0.5, 0.0, 1.0);
    col += mix(vec3(2.25, 1.82, 1.18), toLin(spectralDispersion(cSpec)) * 2.15, smoothstep(-0.08, 0.56, dp.x)) * cPatch * 1.15 * uFanProg;
  }

  if (uMatType > 1.5 && uMatType < 2.5) {
    vec3 H = normalize(L + V);
    col += albedo * pow(max(dot(N, H), 0.0), 46.0) * uSunCol * 1.8 * (0.35 + 0.65 * shadow);
  }

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Flush recessed 1024×512 honed-travertine museum plinth inscription tablet (`OPEN SPECTRUM`)
const PLAQUE_FRAG =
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
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float g = paperGrain(vWorldPos.xy * 3.0);
  float aC = texture(tLabel, vUv).a;
  vec2 px = vec2(1.0) / vec2(textureSize(tLabel, 0)) * 2.0;
  float aDrop = texture(tLabel, clamp(vUv + vec2(-px.x, px.y), 0.0, 1.0)).a;
  float ink = smoothstep(0.30, 0.72, aC);
  float border = 1.0 - smoothstep(0.012, 0.026, min(min(vUv.x, 1.0 - vUv.x) * 2.0, min(vUv.y, 1.0 - vUv.y)));
  vec3 stone = toLin(vec3(0.90, 0.85, 0.76)) * (0.90 + g * 0.16);
  vec3 bronze = toLin(vec3(0.24, 0.18, 0.12));
  vec3 rim = toLin(vec3(0.56, 0.42, 0.24));
  vec3 albedo = mix(mix(stone, rim, border * 0.85), bronze, ink);
  float ao = clamp(1.0 - aDrop * (1.0 - ink) * 0.55, 0.35, 1.0);
  float sh = 0.58 + 0.42 * sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.0);
  vec3 col = hemiBounceLight(N, L, V, albedo, uSunCol * 0.72, toLin(vec3(0.56, 0.64, 0.72)) * 0.50, toLin(vec3(0.86, 0.76, 0.60)) * 0.54, mix(0.50, 0.24, ink), mix(0.05, 0.45, ink), ao, 0.0, vec3(0.0), sh);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Sun-drenched pale honed cream-limestone museum gallery floor with subtle GPU planar reflection & luminous lower carpet for crisp dark-ink manifesto
const FLOOR_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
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
void main() {
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Honed large-format champagne-ivory limestone gallery slabs with razor architectural brass threshold joints
  vec2 sc = vec2(2.15, 2.15);
  vec2 cell = floor(vWorldPos.xz / sc);
  vec2 f = fract(vWorldPos.xz / sc);
  float seam = 1.0 - smoothstep(0.006, 0.018, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  float tone = 0.93 + 0.11 * _sfHash(cell);
  float vein = _sfFbm(vWorldPos.xz * 0.78);
  vec3 slab = toLin(mix(vec3(0.86, 0.81, 0.72), vec3(0.96, 0.92, 0.85), vein)) * tone;
  vec3 jointCol = toLin(vec3(0.64, 0.57, 0.47));
  vec3 albedo = mix(slab, jointCol, seam * 0.55);

  // Subtle realistic contact AO anchoring pedestal base & rear gallery baseboard
  float pedAo = smoothstep(0.62, 1.95, length(vWorldPos.xz - vec2(-0.42, -0.68)));
  float wallAo = smoothstep(-4.12, -2.55, vWorldPos.z);
  float ao = clamp(pedAo * wallAo, 0.46, 1.0);

  // Generous luminous morning daylight bath across the front-lower gallery floor (z > 0.1) so dark closing typography sings cleanly
  float sunFloor = smoothstep(-2.4, 1.15, vWorldPos.z + (vWorldPos.x + 1.8) * 0.22);
  float frontCarpet = smoothstep(0.55, 2.35, vWorldPos.z);
  float sh = mix(sampleShadowPCF(tShadow, vShadowCoord, 0.001, 2.8) * sunFloor, 0.92, frontCarpet * 0.86);

  vec3 skyCol = toLin(vec3(0.68, 0.74, 0.82)) * 0.56;
  vec3 warmFill = toLin(vec3(0.92, 0.84, 0.70)) * 0.52;
  vec3 col = hemiBounceLight(N, L, V, albedo, uSunCol * 0.64, skyCol, warmFill, 0.30, 0.048, ao, 0.0, vec3(0.0), sh);
  // Subtle reflected chromatic spectral wash spilling softly onto the rear-right sunlit limestone floor beneath the dispersing beam
  float fAlong = clamp((vWorldPos.x - 1.4) / 6.5, 0.0, 1.0);
  float fDepth = exp(-pow((vWorldPos.z + 2.85) * 0.72, 2.0)) * smoothstep(1.2, 2.8, vWorldPos.x) * (1.0 - frontCarpet);
  vec3 fSpec = mix(toLin(vec3(0.28, 0.48, 0.88)), toLin(vec3(0.88, 0.56, 0.28)), clamp((vWorldPos.z + 3.8) * 0.55, 0.0, 1.0));
  col += fSpec * fDepth * (0.28 + 0.22 * fAlong);

  // Restrained satin Fresnel planar mirror reflection (stronger near the pedestal, gently softened under front headline carpet)
  vec2 sUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 rUv = vec2(sUv.x, 1.0 - sUv.y) + vec2(vein - 0.5, _sfNoise(vWorldPos.xz * 2.4) - 0.5) * 0.004;
  vec3 refl = texture(tRefl, clamp(rUv, 0.004, 0.996)).rgb;
  float fres = clamp(0.05 + 0.44 * pow(1.0 - max(dot(N, V), 0.02), 3.4), 0.05, 0.48);
  float calmMask = 1.0 - frontCarpet * 0.72;
  col = mix(col, max(refl, col * 0.42), fres * 0.42 * calmMask * (1.0 - seam * 0.75) * pedAo);

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Sculptural thick beveled optical crown-glass triangular prism shader (dispersive crystal Fresnel + internal caustics + beveled window glints)
const PRISM_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_OPTICS +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
out vec4 o;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uIsFront;
uniform float uFanProg;
uniform float uRayProg;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(vWorldN);
  if (uIsFront < 0.5) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 3.0);

  // Subtle curved dispersion spectrum shimmering along thick beveled crown-glass prism edges
  vec3 R = reflect(-V, N);
  float dispT = clamp(0.5 + dot(R, vec3(0.62, 0.44, -0.32)) * 0.85, 0.0, 1.0);
  vec3 irid = toLin(spectralDispersion(dispT));
  vec3 crownTint = toLin(vec3(0.76, 0.94, 0.96));

  // Crisp twin arched morning window studio softbox reflection bands glazing flat glass faces
  float winBand1 = smoothstep(0.62, 0.84, dot(R, normalize(vec3(-0.78, 0.36, 0.24))));
  float winBand2 = smoothstep(0.78, 0.93, dot(R, normalize(vec3(0.46, 0.62, 0.48))));
  float specSun = pow(max(dot(N, normalize(L + V)), 0.0), 220.0) * 11.5;
  float specEdge = pow(1.0 - ndv, 5.2) * 2.25;

  // Crisp optical refraction flare pinned accurately to entry (-0.61, 2.24) & exit (-0.20, 2.22) facets
  float dEntry = length(vWorldPos - vec3(-0.61, 2.24, -0.57));
  float dExit = length(vWorldPos - vec3(-0.20, 2.22, -0.60));
  float entryGlow = exp(-dEntry * dEntry * 28.0) * smoothstep(0.55, 1.0, uRayProg);
  float exitGlow = exp(-dExit * dExit * 22.0) * smoothstep(0.02, 0.32, uFanProg);
  vec3 exitSpec = toLin(spectralDispersion(clamp(0.5 + (vWorldPos.y - 2.22) * 5.0, 0.0, 1.0)));

  if (uIsFront < 0.5) {
    // High-clarity optical crown glass interior legible across both oblique entry & frontal hero angles
    vec3 innerCol = crownTint * 0.20 + irid * (0.22 + pow(fres, 1.5) * 1.08) * (0.48 + 0.52 * uFanProg);
    innerCol += vec3(1.5, 1.2, 0.72) * entryGlow * 0.72 + exitSpec * exitGlow * 1.25;
    o = vec4(innerCol, clamp(0.11 + pow(fres, 1.2) * 0.32 + (entryGlow + exitGlow) * 0.24, 0.0, 0.56));
  } else {
    float sharpBevel = pow(1.0 - ndv, 6.2);
    float crispFres = pow(1.0 - ndv, 3.2);
    vec3 glassCol = crownTint * (0.12 + crispFres * 0.56);
    glassCol += mix(vec3(1.18, 1.12, 1.02), irid * 1.55, 0.52) * crispFres * 0.82;
    glassCol += vec3(1.22, 1.14, 1.00) * winBand1 * 0.28 + vec3(1.02, 1.22, 1.42) * winBand2 * 0.30;
    glassCol += vec3(1.55, 1.42, 1.18) * (min(specSun, 1.45) + sharpBevel * 0.48);
    glassCol += vec3(1.45, 1.16, 0.68) * entryGlow * 0.78 + exitSpec * exitGlow * 1.32;
    float alpha = clamp(0.12 + crispFres * 0.56 + winBand1 * 0.14 + sharpBevel * 0.34 + (entryGlow + exitGlow) * 0.32, 0.0, 0.80);
    o = vec4(glassCol, alpha);
  }
}
`;

// Volumetric collimated incoming amber-gold sunbeam (`uMode = 0`) + internal glass refraction core (`uMode = 1`)
const BEAM_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_OPTICS +
  GLSL_SURFACE +
  `
in vec2 vUv;
in vec3 vWorldPos;
out vec4 o;
uniform float uProg;
uniform float uMode; // 0 = incoming sunlit amber ray, 1 = internal bent refracting bridge inside glass
uniform float uTime;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  float grow = 1.0 - smoothstep(max(0.0, uProg - 0.08), uProg + 0.02, vUv.x);
  if (uProg < 0.01) discard;
  float d = abs(vUv.y - 0.5) * 2.0;
  float core = exp(-d * d * (uMode > 0.5 ? 10.5 : 22.0));
  float halo = exp(-d * d * (uMode > 0.5 ? 3.2 : 4.6));
  float shimmer = 0.88 + 0.12 * sin(vUv.x * 20.0 - uTime * 2.4);
  if (uMode < 0.5) {
    float endSoft = smoothstep(0.0, 0.05, vUv.x);
    vec3 col = vec3(1.85, 1.32, 0.62) * halo * 0.72 + vec3(3.6, 3.05, 2.10) * core * 1.25 * shimmer;
    o = vec4(col * grow * endSoft, clamp((core * 0.92 + halo * 0.48) * grow * endSoft, 0.0, 1.0));
  } else {
    // Broadens delicately inside the crystal and begins splitting toward red (top, vUv.y=1) -> violet (bottom, vUv.y=0)
    float spreadT = clamp(vUv.y, 0.0, 1.0);
    vec3 tint = mix(vec3(2.6, 2.2, 1.55), toLin(spectralDispersion(spreadT)) * 2.3 + vec3(0.55), smoothstep(0.12, 0.96, vUv.x) * 0.68);
    vec3 col = tint * (core * 0.82 + halo * 0.34) * shimmer;
    o = vec4(col * grow, clamp((core * 0.78 + halo * 0.32) * grow, 0.0, 0.90));
  }
}
`;

// Crisp continuous volumetric polychromatic dispersion spectrum fan expanding directly out of the prism exit face to the gallery wall
const FAN_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_OPTICS +
  GLSL_SURFACE +
  `
in vec2 vUv;
in vec3 vWorldPos;
out vec4 o;
uniform float uFanProg;
uniform float uTime;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  if (uFanProg < 0.01) discard;
  float grow = 1.0 - smoothstep(max(0.0, uFanProg - 0.07), uFanProg + 0.015, vUv.x);
  // Perceptually balanced spectral mapping giving crimson-vermilion & golden amber full dramatic presence beside emerald, sapphire & violet
  float specT = pow(clamp(vUv.y, 0.0, 1.0), 0.76);
  float edgeY = 1.0 - smoothstep(0.30, 0.50, abs(vUv.y - 0.5));
  float startSoft = smoothstep(0.0, 0.010, vUv.x);
  float startWarm = exp(-vUv.x * 11.0);
  float endFeather = 1.0 - smoothstep(0.64, 1.0, vUv.x);
  float dust = 0.84 + 0.16 * _sfFbm(vec2(vUv.x * 6.5 - uTime * 0.18, vUv.y * 8.0));
  vec3 specCol = toLin(spectralDispersion(specT));
  float warmLift = mix(1.0, 1.48, smoothstep(0.52, 0.94, specT)); // boost warm crimson/orange perceived radiance relative to bright linear cyan-green
  float startFade = mix(1.25, 0.54, smoothstep(0.0, 0.90, vUv.x)) * endFeather * startSoft;
  vec3 col = mix(specCol * 1.45 * warmLift, vec3(2.15, 1.92, 1.48), startWarm * 0.44) * dust;
  float alpha = clamp(edgeY * startFade * 0.80 * grow, 0.0, 0.90);
  o = vec4(col, alpha);
}
`;

// Subtle half-res diagonal sunlit morning window god-rays pouring softly into the museum gallery hall
const SHAFT_FRAG =
  GLSL_ATMOS +
  `
uniform float uShift;
void main() {
  vec2 origin = vec2(0.06 + uShift, 0.96);
  vec2 dir = normalize(vec2(0.68, -0.73));
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 d = vUv - origin;
  float along = dot(d, dir);
  float across = dot(d, perp);
  if (along < 0.0) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float beam1 = 1.0 - smoothstep(0.04, 0.18 + along * 0.10, abs(across - 0.02));
  float beam2 = 1.0 - smoothstep(0.04, 0.15 + along * 0.09, abs(across + 0.24));
  float envAlong = smoothstep(0.0, 0.10, along) * (1.0 - smoothstep(0.52, 1.02, along));
  float ribs = 0.78 + 0.22 * sin(across * 36.0 + uTime * 0.15);
  float protectBottom = smoothstep(0.24, 0.48, vUv.y);
  float s = (beam1 * 0.9 + beam2 * 0.55) * envAlong * ribs * protectBottom * 0.14;
  o = vec4(vec3(1.55, 1.32, 0.94) * s, 1.0);
}
`;

const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tShafts;
void main() {
  vec3 col = texture(tScene, vUv).rgb + texture(tShafts, vUv).rgb;
  o = vec4(max(col, vec3(0.0)), 1.0);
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
  p.x += sin(uTime * 0.32 + aSeed * 19.0) * 0.24;
  p.y += cos(uTime * 0.26 + aSeed * 13.7) * 0.18;
  p.z += sin(uTime * 0.21 + aSeed * 27.3) * 0.16;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((1.6 + fract(aSeed * 7.3) * 2.6) * (uResY / 720.0) * (7.5 / max(-mv.z, 1.5)), 1.2, 5.2);
  vAlpha = (0.35 + 0.65 * sin(uTime * 1.15 + aSeed * 31.0) * 0.5 + 0.32) * smoothstep(0.75, 1.65, p.y);
}
`;

const DUST_FRAG = `precision highp float;
in float vAlpha;
out vec4 o;
uniform float uGain;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float soft = pow(max(1.0 - d, 0.0), 2.4);
  o = vec4(vec3(1.9, 1.58, 1.08), soft * vAlpha * uGain);
}
`;

function createPlaqueTexture(ctx) {
  return ctx.createSurfaceTexture({
    width: 1024,
    height: 512,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 12,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      c2d.fillStyle = "#ffffff";
      c2d.strokeStyle = "rgba(255,255,255,0.78)";
      c2d.lineWidth = 3;
      c2d.strokeRect(42, 42, width - 84, height - 84);
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      // Bold single-line engraved museum title (no tiny unreadable micro-dot subline at 1280×720)
      c2d.font = "700 84px 'Georgia', 'Times New Roman', serif";
      c2d.fillText("OPEN SPECTRUM", width * 0.5, height * 0.51);
    },
  });
}

// Build a clean planar 3D ribbon connecting two vertical cross-sections [aBot, aTop] -> [bBot, bTop]
function buildRibbonQuad(aBot, aTop, bBot, bTop) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([
    ...aBot,
    ...bBot,
    ...bTop,
    ...aBot,
    ...bTop,
    ...aTop,
  ]);
  const uv = new Float32Array([
    0, 0,
    1, 0,
    1, 1,
    0, 0,
    1, 1,
    0, 1,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Build a thick tall gallery wall on the X=0 plane pierced by two semicircular arched windows (oriented along local X=z, Y=y)
function buildArchedWindowWallGeo() {
  const wall = new THREE.Shape();
  wall.moveTo(-5.4, 0);
  wall.lineTo(6.8, 0);
  wall.lineTo(6.8, 7.6);
  wall.lineTo(-5.4, 7.6);
  wall.closePath();

  const winCenters = [-0.75, 2.65];
  const hw = 1.12;
  const sillY = 1.15;
  const springY = 4.15;
  for (const cx of winCenters) {
    const hole = new THREE.Path();
    hole.moveTo(cx - hw, sillY);
    hole.lineTo(cx + hw, sillY);
    hole.lineTo(cx + hw, springY);
    hole.absarc(cx, springY, hw, 0, Math.PI, false);
    hole.closePath();
    wall.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(wall, { depth: 0.34, bevelEnabled: false, curveSegments: 28 });
  g.rotateY(Math.PI * 0.5); // maps shape X -> world -Z, shape Y -> world +Y, depth -> world +X
  return g;
}

export const s06Light = {
  id: "light",
  enterWith: "vellum-turn",
  hud: false,
  beats: [
    { dur: 3.4, delay: 0.4, hold: 1.6, page: "06" },
    { dur: 4.8, delay: 0.5, hold: 5.5, page: "06A" },
  ],
  notes: [
    "当我们把暗盒打开，让一束准直的琥珀光穿过真实的水晶三棱镜，闭合的断言便重新在光学折射中显影。",
    "把科学交还给光：每一份假设都可阅读，每一行代码都可运行，每一项发现都能在公共知识中继续生长。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };
    const rand = prng(202606);

    const stage = ctx.stage({
      fov: 37,
      near: 0.2,
      far: 65,
      ibl: "void",
      shadows: false,
      depthTexture: false,
      samples: 4,
      aa: "fxaa",
    });

    const shadowRt = ctx.gfx.target({ w: 2048, h: 2048, depth: true, depthTexture: true, samples: 0 });
    const reflRt = ctx.gfx.target({ scale: 0.5, depth: true, samples: 0, type: THREE.HalfFloatType });
    const shaftsRt = ctx.gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    const compRt = ctx.gfx.target({ scale: 1, type: THREE.HalfFloatType });
    const depthOverrideMat = track(new THREE.MeshDepthMaterial());

    const reflCam = new THREE.PerspectiveCamera(37, ctx.gfx.aspect || 16 / 9, 0.2, 65);
    const sunCam = new THREE.OrthographicCamera(-9.5, 9.5, 9.5, -9.5, 1, 36);
    const sunMatrix = new THREE.Matrix4();
    const sunDir = new THREE.Vector3(-0.66, 0.56, 0.49).normalize();

    const shared = {
      tShadow: { value: shadowRt.depthTexture },
      tRefl: { value: reflRt.texture },
      uSunMatrix: { value: sunMatrix },
      uSunDir: { value: sunDir.clone() },
      uCamPos: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3(5.6, 4.45, 2.95) },
      uRayProg: { value: 1.0 },
      uInnerProg: { value: 1.0 },
      uFanProg: { value: 1.0 },
      uSpread: { value: 1.0 },
      uTime: { value: 0.0 },
      uClipY: { value: 0.0 },
    };

    const skyPass = track(
      ctx.gfx.pass(SKY_FRAG, {
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uSunDir: shared.uSunDir,
      })
    );
    const shaftsPass = track(ctx.gfx.pass(SHAFT_FRAG, { uShift: { value: 0.0 } }));
    const compPass = track(ctx.gfx.pass(COMPOSITE_FRAG, { tScene: null, tShafts: shaftsRt.texture }));

    const makeGalleryMat = (hex, type, side = THREE.FrontSide) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: GALLERY_FRAG,
          side,
          uniforms: {
            tShadow: shared.tShadow,
            uSunMatrix: shared.uSunMatrix,
            uSunDir: shared.uSunDir,
            uCamPos: shared.uCamPos,
            uSunCol: shared.uSunCol,
            uBaseColor: { value: new THREE.Color(hex) },
            uMatType: { value: type },
            uFanProg: shared.uFanProg,
            uSpread: shared.uSpread,
            uTime: shared.uTime,
            uClipY: shared.uClipY,
          },
        })
      );

    // Rich warm taupe-umber museum lime plaster yields dramatic golden morning chiaroscuro beside bright sunlit floor & window light
    const backWallMat = makeGalleryMat(0x6e5f50, 0);
    const sideWallMat = makeGalleryMat(0x887867, 0);
    const trimStoneMat = makeGalleryMat(0xe2d8c7, 1);
    const pedestalMat = makeGalleryMat(0xe9e1d2, 1);
    const bronzeMat = makeGalleryMat(0x2a231c, 2);
    const winSkyMat = makeGalleryMat(0xffffff, 3);

    const floorMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: FLOOR_FRAG,
        uniforms: {
          tRefl: shared.tRefl,
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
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

    // 1. Honed pale cream-limestone museum gallery floor
    const floorGeo = track(new THREE.PlaneGeometry(28, 22));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(1.5, 0.0, 2.2);
    stage.add(floorMesh);

    // 2. Back architectural museum plaster wall with classical stepped fluted pilasters, stone capitals, dado rail, baseboard & bronze trim
    addBox(solidGroup, backWallMat, 24, 8.2, 0.45, 2.5, 4.1, -4.15);
    addBox(solidGroup, trimStoneMat, 24, 0.34, 0.56, 2.5, 0.17, -4.08);
    addBox(solidGroup, trimStoneMat, 24, 0.16, 0.58, 2.5, 1.32, -4.08);
    addBox(solidGroup, trimStoneMat, 24, 0.38, 0.72, 2.5, 6.45, -4.02);
    addBox(solidGroup, bronzeMat, 24, 0.04, 0.62, 2.5, 1.41, -4.06);
    addBox(solidGroup, bronzeMat, 24, 0.045, 0.54, 2.5, 5.78, -4.02); // slender gallery bronze picture rail
    // Protruding classical pilasters articulating the sunlit Venetian lime-plaster gallery bays into museum-grade architectural relief
    for (const pilX of [-3.6, -0.4, 2.8, 6.0]) {
      addBox(solidGroup, backWallMat, 0.44, 6.1, 0.24, pilX, 3.3, -3.94);
      addBox(solidGroup, trimStoneMat, 0.54, 0.38, 0.34, pilX, 0.19, -3.92);
      addBox(solidGroup, trimStoneMat, 0.52, 0.18, 0.32, pilX, 1.33, -3.92);
      addBox(solidGroup, trimStoneMat, 0.58, 0.22, 0.36, pilX, 5.95, -3.90);
      addBox(solidGroup, bronzeMat, 0.50, 0.04, 0.30, pilX, 5.81, -3.91);
    }
    // Fine brass compass datum border inlaid flush into the pale limestone gallery floor encircling the museum pedestal
    const inlayR = new THREE.Mesh(track(new THREE.RingGeometry(1.56, 1.61, 64)), bronzeMat);
    inlayR.rotation.x = -Math.PI * 0.5;
    inlayR.position.set(-0.42, 0.004, -0.58);
    solidGroup.add(inlayR);
    // Low sculptural brushed weathered-bronze & limestone gallery viewing bench tucked quietly left-rear beneath the sunlit window
    const benchLegMat = makeGalleryMat(0x56483b, 2);
    addBox(solidGroup, trimStoneMat, 0.68, 0.11, 2.15, -4.65, 0.54, -1.55);
    addBox(solidGroup, benchLegMat, 0.56, 0.48, 0.10, -4.65, 0.24, -2.36);
    addBox(solidGroup, benchLegMat, 0.56, 0.48, 0.10, -4.65, 0.24, -0.74);
    // Right distant return wall ensuring seamless enclosure on sweeping frames
    addBox(solidGroup, sideWallMat, 0.45, 8.2, 20, 9.6, 4.1, 2.0);

    // 3. Left sunlit gallery wall pierced by two soaring recessed arched mullioned windows
    const leftWallMesh = new THREE.Mesh(track(buildArchedWindowWallGeo()), sideWallMat);
    leftWallMesh.position.set(-5.72, 0.0, 0.0);
    solidGroup.add(leftWallMesh);

    // Place glowing morning sky glass right inside the recessed arch reveal (x = -5.58) so it stays bright & radiant at grazing B1 HOLD angle (never occluding behind thick wall cheek!)
    const winPane = new THREE.Mesh(track(new THREE.PlaneGeometry(11.5, 6.2)), winSkyMat);
    winPane.rotation.y = Math.PI * 0.5;
    winPane.position.set(-5.62, 3.6, -0.8);
    solidGroup.add(winPane);

    for (const shapeX of [-0.75, 2.65]) {
      const wz = -shapeX;
      addBox(solidGroup, trimStoneMat, 0.72, 0.16, 2.48, -5.42, 1.12, wz);
      addBox(solidGroup, bronzeMat, 0.38, 3.10, 0.11, -5.52, 2.66, wz - 1.11); // solid bronze jamb sealing edge shimmer completely
      addBox(solidGroup, bronzeMat, 0.38, 3.10, 0.11, -5.52, 2.66, wz + 1.11);
      addBox(solidGroup, bronzeMat, 0.14, 4.18, 0.06, -5.50, 3.20, wz);
      addBox(solidGroup, bronzeMat, 0.14, 0.06, 2.24, -5.50, 2.48, wz);
      addBox(solidGroup, bronzeMat, 0.14, 0.07, 2.24, -5.50, 4.15, wz);
      const archTrim = new THREE.Mesh(track(new THREE.TorusGeometry(1.115, 0.052, 10, 36, Math.PI)), bronzeMat);
      archTrim.rotation.y = Math.PI * 0.5;
      archTrim.position.set(-5.50, 4.15, wz);
      solidGroup.add(archTrim);
    }

    // 4. Generously proportioned stepped chamfered honed-travertine museum plinth cradling all three prism corners cleanly inside the rim
    const px = -0.42;
    const pz = -0.58;
    addBox(solidGroup, bronzeMat, 2.02, 0.07, 2.02, px, 0.035, pz);
    addBox(solidGroup, pedestalMat, 1.92, 0.14, 1.92, px, 0.14, pz);
    addBox(solidGroup, pedestalMat, 1.56, 1.06, 1.56, px, 0.74, pz);
    addBox(solidGroup, bronzeMat, 1.66, 0.045, 1.66, px, 1.29, pz);
    addBox(solidGroup, pedestalMat, 1.88, 0.12, 1.88, px, 1.37, pz);
    const turntable = new THREE.Mesh(track(new THREE.CylinderGeometry(0.88, 0.94, 0.09, 56)), bronzeMat);
    turntable.position.set(px, 1.475, pz);
    solidGroup.add(turntable);

    // Flush recessed 1024×512 serif bronze plaque (`OPEN SPECTRUM`) centered cleanly on front plinth face
    const plaqueTex = track(createPlaqueTexture(ctx));
    const plaqueMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: PLAQUE_FRAG,
        uniforms: {
          tLabel: { value: plaqueTex.tex },
          tShadow: shared.tShadow,
          uSunMatrix: shared.uSunMatrix,
          uSunDir: shared.uSunDir,
          uCamPos: shared.uCamPos,
          uSunCol: shared.uSunCol,
          uClipY: shared.uClipY,
        },
      })
    );
    const plaqueMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1.18, 0.46)), plaqueMat);
    plaqueMesh.position.set(px, 0.88, pz + 0.785);
    solidGroup.add(plaqueMesh);

    // 5. Monumental thick beveled upright optical crown-glass equilateral prism seated cleanly above bronze turntable (y = 1.538 > 1.520 -> ZERO z-fighting!)
    const R = 0.68;
    const tri = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * 0.5 + (i * Math.PI * 2) / 3;
      const vx = Math.cos(a) * R;
      const vy = Math.sin(a) * R;
      if (i === 0) tri.moveTo(vx, vy);
      else tri.lineTo(vx, vy);
    }
    tri.closePath();
    const prismGeo = track(
      new THREE.ExtrudeGeometry(tri, {
        depth: 1.56,
        bevelEnabled: true,
        bevelThickness: 0.036,
        bevelSize: 0.028,
        bevelSegments: 4,
      })
    );
    prismGeo.computeBoundingBox();
    const bb = prismGeo.boundingBox;
    prismGeo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);

    const makePrismMat = (isFront) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: PRISM_FRAG,
          transparent: true,
          depthWrite: false,
          side: isFront ? THREE.FrontSide : THREE.BackSide,
          uniforms: {
            uSunMatrix: shared.uSunMatrix,
            uCamPos: shared.uCamPos,
            uSunDir: shared.uSunDir,
            uIsFront: { value: isFront ? 1.0 : 0.0 },
            uFanProg: shared.uFanProg,
            uRayProg: shared.uRayProg,
            uClipY: shared.uClipY,
          },
        })
      );
    const prismGroup = new THREE.Group();
    prismGroup.position.set(px, 1.538, pz);
    const prismBack = new THREE.Mesh(prismGeo, makePrismMat(false));
    const prismFront = new THREE.Mesh(prismGeo, makePrismMat(true));
    // Crisp frosted hairline optical bevel-ridge sketch ensuring unmistakable crystal silhouette even at oblique B0 15% / seam-05 angles
    const edgeGeo = track(new THREE.EdgesGeometry(prismGeo, 36));
    const edgeMat = track(new THREE.LineBasicMaterial({ color: 0xf6efe2, transparent: true, opacity: 0.46, depthWrite: false }));
    const prismEdges = new THREE.LineSegments(edgeGeo, edgeMat);
    prismBack.renderOrder = 3;
    prismFront.renderOrder = 5;
    prismEdges.renderOrder = 6;
    prismGroup.add(prismBack, prismFront, prismEdges);
    stage.add(prismGroup);

    // 6. Physically continuous Snell's-Law 3-segment airborne optical path anchored directly inside entry/exit glass bevels in the mid-room plane (zero wall-dado slicing or oblique parallax gap!)
    const entryPt = [px - 0.16, 2.24, pz];
    const exitPt = [px + 0.16, 2.22, pz];
    const winPt = [-5.50, 2.18, 0.16];

    const makeBeamMat = (mode) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: BEAM_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uSunMatrix: shared.uSunMatrix,
            uProg: mode < 0.5 ? shared.uRayProg : shared.uInnerProg,
            uMode: { value: mode },
            uTime: shared.uTime,
            uClipY: shared.uClipY,
          },
        })
      );

    // Incoming collimated warm morning amber-gold sunbeam straight out of the upper-left arched window into entryPt
    const inBeamMat = makeBeamMat(0);
    const inBeamGeo = track(
      buildRibbonQuad(
        [winPt[0], winPt[1] - 0.16, winPt[2]],
        [winPt[0], winPt[1] + 0.16, winPt[2]],
        [entryPt[0], entryPt[1] - 0.08, entryPt[2]],
        [entryPt[0], entryPt[1] + 0.08, entryPt[2]]
      )
    );
    const inBeam = new THREE.Mesh(inBeamGeo, inBeamMat);
    inBeam.renderOrder = 2;

    // Crossed second plane gives volume across orbital angles without ever thinning away
    const inBeamCross = new THREE.Mesh(
      track(
        buildRibbonQuad(
          [winPt[0], winPt[1], winPt[2] - 0.15],
          [winPt[0], winPt[1], winPt[2] + 0.15],
          [entryPt[0], entryPt[1], entryPt[2] - 0.075],
          [entryPt[0], entryPt[1], entryPt[2] + 0.075]
        )
      ),
      inBeamMat
    );
    inBeamCross.renderOrder = 2;

    // Glowing refracted beam bending visibly inside the crystal glass prism (`entryPt -> exitPt`)
    const innerMat = makeBeamMat(1);
    const innerBeam = new THREE.Mesh(
      track(
        buildRibbonQuad(
          [entryPt[0], entryPt[1] - 0.075, entryPt[2]],
          [entryPt[0], entryPt[1] + 0.075, entryPt[2]],
          [exitPt[0], exitPt[1] - 0.145, exitPt[2]],
          [exitPt[0], exitPt[1] + 0.145, exitPt[2]]
        )
      ),
      innerMat
    );
    innerBeam.renderOrder = 4;

    // Continuous expanding polychromatic dispersion fan exiting directly from exitPt to land squarely on back plaster wall (z = -3.88)
    const fanMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: FAN_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uSunMatrix: shared.uSunMatrix,
          uFanProg: shared.uFanProg,
          uTime: shared.uTime,
          uClipY: shared.uClipY,
        },
      })
    );
    // Anchor origin strictly at exact exitPt (px+0.16, 2.22, pz=-0.58) & sweep through mid-room air to (8.2, 0.65..2.02, -1.95) — far in front of back wall dado rail (z=-3.79), zero depth gap at ANY camera angle!
    const fanGeo = track(
      buildRibbonQuad(
        [exitPt[0] - 0.05, exitPt[1] - 0.048, exitPt[2]],
        [exitPt[0] - 0.05, exitPt[1] + 0.048, exitPt[2]],
        [8.20, 0.62, -1.95],
        [8.20, 2.02, -1.95]
      )
    );
    const fanMesh = new THREE.Mesh(fanGeo, fanMat);
    fanMesh.renderOrder = 6;
    stage.add(inBeam, inBeamCross, innerBeam, fanMesh);

    // 7. Gentle sunlit drifting gallery dust motes hovering along the morning window path
    const dustCount = 120;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = lerp(-4.8, 5.4, rand());
      dustPos[i * 3 + 1] = lerp(1.1, 5.2, rand());
      dustPos[i * 3 + 2] = lerp(-3.4, 2.6, rand());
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
        uniforms: { uTime: shared.uTime, uResY: { value: 720 }, uGain: { value: 0.62 } },
      })
    );
    const dustPts = new THREE.Points(dustGeo, dustMat);
    dustPts.renderOrder = 6;
    stage.add(dustPts);

    // 8. Bare, chrome-free closing manifesto positioned on the bright sunlit cream-limestone lower floor band (ZERO HUD / corner brackets!)
    const overlay = ctx.overlay();
    const manifesto = track(
      ctx.text(
        [
          { t: "把科学交还给", color: "#15191e" },
          { t: "光", color: "#c44426" },
          { t: "。", color: "#15191e" },
        ],
        {
          x: 960,
          y: 834,
          align: "center",
          size: 86,
          font: "cjkSerif",
          maxWidth: 1600,
        }
      )
    );
    const subtitle = track(
      ctx.text("可阅读  ·  可运行  ·  可生长", {
        x: 960,
        y: 944,
        align: "center",
        size: 24,
        font: "textMed",
        color: "#32454a",
        tracking: 0.18,
      })
    );
    overlay.add(manifesto, subtitle);

    let curTarget = [0.22, 1.56, -0.85];
    let firedBeamSfx = false;
    let firedLockSfx = false;

    function updateSun() {
      sunCam.position.copy(shared.uSunDir.value).multiplyScalar(19).add(new THREE.Vector3(0, 2, -1));
      sunCam.lookAt(0, 1.6, -1.0);
      sunCam.updateMatrixWorld(true);
      sunCam.updateProjectionMatrix();
      sunMatrix.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse);
    }
    updateSun();

    return {
      enter() {
        firedBeamSfx = false;
        firedLockSfx = false;
      },
      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 3.2, ease.io3);
        const p1 = cue(s, 1, 0.0, 4.4, ease.io3);
        const totalP = clamp(p0 * 0.45 + p1 * 0.55);
        const holdFade = 1 - cue(s, 1, 3.9, 1.4, ease.io3);
        shared.uTime.value = s.t * (0.45 + 0.55 * holdFade);

        // Seamless overlapped head-to-tail sequential arrival with ZERO gap in B0 55%
        const rayProg = lerp(0.45, 1.0, cue(s, 0, 0.0, 1.15, ease.out3));
        const innerProg = cue(s, 0, 0.92, 0.36, ease.lin);
        const fanProg = cue(s, 0, 1.18, 2.05, ease.out3);
        const spread = lerp(0.52, 1.0, clamp(fanProg * 0.65 + p1 * 0.35));
        shared.uRayProg.value = rayProg * (1 - qOut * 0.85);
        shared.uInnerProg.value = innerProg * (1 - qOut * 0.85);
        shared.uFanProg.value = fanProg * (1 - qOut * 0.85);
        shared.uSpread.value = spread;

        // Subtle alignment micro-turn of the optical prism locking cleanly into dispersion azimuth
        prismGroup.rotation.y = lerp(-0.34, 0.14, ease.io3(totalP));

        // Gentle morning sun sweep gliding arched window light across the warm lime-plaster gallery wall
        shared.uSunDir.value.set(lerp(-0.74, -0.58, totalP), lerp(0.52, 0.59, totalP), lerp(0.42, 0.52, totalP)).normalize();
        updateSun();

        // Serene crane glide opening from left arched-window angle into monumental closing frame with generous clean floor under pedestal
        const camX = lerp(2.55, 0.36, ease.io3(totalP));
        const camY = lerp(3.40, 2.86, ease.io3(totalP));
        const camZ = lerp(7.25, 9.05, ease.io3(totalP));
        curTarget = [lerp(-0.35, 0.22, ease.io3(totalP)), lerp(1.72, 1.12, ease.io3(totalP)), -0.75];
        const hf = handFloat(s.t, { ampX: 1.4, ampY: 1.0, speed: 0.48, weight: holdFade * (1 - qOut), seed: 6 });

        stage.look({
          x: camX,
          y: camY,
          z: camZ,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.18 * holdFade, 0.10 * holdFade],
          float: hf,
        });
        shared.uCamPos.value.copy(stage.cam.position);
        skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        shaftsPass.u.uShift.value = lerp(-0.04, 0.03, totalP);
        dustMat.uniforms.uResY.value = ctx.gfx.H || 720;
        dustMat.uniforms.uGain.value = (0.38 + 0.34 * fanProg) * (1 - qOut);

        // Cohesive line-by-line vertical editorial rise anchored smoothly inside the sunlit pale cream lower floor band
        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        manifesto.show(cue(s, 1, 0.15, 1.45, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.65, 1.30, ease.out3) * inGate, { style: "rise", by: "line", q: qText });

        if (s.p[0] > 0.20 && !firedBeamSfx) {
          firedBeamSfx = true;
          ctx.sfx("glass", { gain: 0.24, pitch: 1.04 });
        }
        if (s.p[1] > 0.35 && !firedLockSfx) {
          firedLockSfx = true;
          ctx.sfx("shimmer", { gain: 0.22, pitch: 1.02 });
        }
        ctx.audio.param("hum", 0.20 * rayProg * holdFade, { hold: 0.1 });
      },

      render(out, s) {
        // Pass 2: Explicit orthographic sun shadow map
        const prevFloor = floorMesh.visible;
        const prevOverride = stage.scene.overrideMaterial;
        const prevBeams = [inBeam.visible, inBeamCross.visible, innerBeam.visible, fanMesh.visible, dustPts.visible, prismGroup.visible];
        floorMesh.visible = false;
        inBeam.visible = inBeamCross.visible = innerBeam.visible = fanMesh.visible = dustPts.visible = prismGroup.visible = false;
        stage.scene.overrideMaterial = depthOverrideMat;
        try {
          ctx.gfx.draw(stage.scene, sunCam, shadowRt, { clear: true, clearDepth: true });
        } finally {
          stage.scene.overrideMaterial = prevOverride;
          floorMesh.visible = prevFloor;
          [inBeam.visible, inBeamCross.visible, innerBeam.visible, fanMesh.visible, dustPts.visible, prismGroup.visible] = prevBeams;
        }

        // Pass 3: True mirrored GPU planar reflection for satin pale-limestone gallery floor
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
        dustPts.visible = false;
        try {
          skyPass.render(reflRt);
          ctx.gfx.draw(stage.scene, reflCam, reflRt, { clear: false, clearDepth: true });
        } finally {
          floorMesh.visible = true;
          dustPts.visible = true;
          shared.uClipY.value = 0.0;
          shared.uCamPos.value.copy(stage.cam.position);
          skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
          skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        }

        // Pass 4 + 5: Hardware 4× MSAA render + additive diagonal sunlit gallery god-rays + cinema post
        shaftsPass.render(shaftsRt);
        stage.render(out, s, {
          bgPass: skyPass,
          prePost(rt) {
            compPass.u.tScene.value = rt.texture;
            compPass.render(compRt);
            return compRt;
          },
          post: {
            exposure: 1.04,
            bloom: 0.28,
            threshold: 0.96,
            radius: 0.84,
            halation: 0.36,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.15,
            saturation: 1.12,
            vignette: 0.14,
            grain: 0.013,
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
