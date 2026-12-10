/**
 * First-class 3D Cinema Stage (`ctx.stage(opts)`):
 * - Decoupled HDR 4x hardware MSAA color target + lazy non-MSAA linear depth target (DoF, SSAO, depth transitions)
 * - Managed orthographic soft shadow pass (`shadow: { size, extent, dir, target, dist, bias, radius }`)
 *   automatically synced to `stage.sharedUniforms` for both custom GLSL and `stage.material()`
 * - Unified GLSL 300 es physical material factory (`stage.material(hooks, opts)`) with metallic-roughness GGX,
 *   analytic horizon/sky/ground specular reflection response, Vogel-disk PCF soft shadows, backlit SSS, and haze
 * - Lazy planar reflection helper (`stage.reflection({ planeY, scale })`) for water, glass, and mirror planes
 * - Procedural offline PMREM Studio IBL presets (`"darkfield" | "studio" | "gallery" | "warm"`) that
 *   populate `scene.environment` for native `MeshStandardMaterial` / `MeshPhysicalMaterial`; pass
 *   `ibl: "none"` (or `"void"`) when shading exclusively with `stage.material()` (which uses analytic
 *   `_smEnvRadiance`) to skip unneeded PMREM baking
 */

import * as THREE from "three";
import { projectRect } from "./primitives.js";
import { seededRandom } from "./geo.js";
import { GLSL_ATMOS } from "./glsl.js";
import { clamp, ease } from "./math.js";
import { evalDirector, handFloat } from "./motion.js";

const ENV_STYLE_MAP = {
  natural: 0,
  darkroom: 1,
  studio: 2,
  window: 3,
};

const GOBO_STYLE_MAP = {
  none: 0,
  window: 1,
  blinds: 2,
  arch: 3,
  canopy: 4,
  slit: 5,
  cone: 6,
  crevasse: 7,
};

const IBL_PRESETS = {
  darkfield: {
    bg: 0x050c10,
    panels: [
      { pos: [4, 5, 4], scale: [6, 4, 1], color: 0xe6f7f5, intensity: 3.4 },
      { pos: [-5, 2, -3], scale: [5, 3, 1], color: 0x38d9c0, intensity: 2.8 },
      { pos: [0, -4, 2], scale: [8, 4, 1], color: 0x0f272e, intensity: 1.1 },
      { pos: [3, -2, -5], scale: [4, 3, 1], color: 0xe59a3c, intensity: 1.5 },
    ],
  },
  studio: {
    bg: 0x16191e,
    panels: [
      { pos: [4, 6, 4], scale: [7, 5, 1], color: 0xffffff, intensity: 4.2 },
      { pos: [-5, 3, 2], scale: [6, 4, 1], color: 0xcbe4ff, intensity: 2.2 },
      { pos: [0, 7, -4], scale: [8, 3, 1], color: 0xffeedd, intensity: 2.6 },
    ],
  },
  gallery: {
    bg: 0xdfd8ca,
    panels: [
      { pos: [5, 7, 5], scale: [8, 5, 1], color: 0xfff8ec, intensity: 4.4 },
      { pos: [-6, 4, 3], scale: [7, 5, 1], color: 0xebe6dd, intensity: 2.8 },
      { pos: [0, -4, 0], scale: [12, 12, 1], color: 0xd6cebf, intensity: 1.6 },
    ],
  },
  warm: {
    bg: 0x261d17,
    panels: [
      { pos: [5, 6, 4], scale: [7, 5, 1], color: 0xffe4bd, intensity: 4.5 },
      { pos: [-5, 3, -2], scale: [6, 4, 1], color: 0xd99058, intensity: 2.4 },
      { pos: [0, 5, -5], scale: [7, 3, 1], color: 0xf4eee1, intensity: 2.1 },
    ],
  },
  void: null,
  none: null,
};

let fallbackWhiteTex = null;
function getFallbackWhiteTex() {
  if (fallbackWhiteTex) return fallbackWhiteTex;
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  fallbackWhiteTex = tex;
  return tex;
}

function setColorOrVec(target, val) {
  if (val == null) return;
  if (Array.isArray(val)) {
    target.setRGB(val[0] ?? 1, val[1] ?? 1, val[2] ?? 1, THREE.LinearSRGBColorSpace);
  } else if (val.isColor) {
    target.copy(val);
  } else {
    target.set(val);
  }
}

function bakeProceduralIBL(renderer, presetName) {
  const cfg = IBL_PRESETS[presetName];
  if (!cfg || typeof THREE.PMREMGenerator !== "function") return null;
  let pmrem = null;
  let envRT = null;
  const disposables = [];
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    if (typeof pmrem.compileEquirectangularShader === "function") {
      pmrem.compileEquirectangularShader();
    }
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(cfg.bg);
    const boxGeo = new THREE.BoxGeometry(1, 1, 0.15);
    disposables.push(boxGeo);
    for (const p of cfg.panels) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.intensity),
      });
      disposables.push(mat);
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(...p.pos);
      m.scale.set(...p.scale);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }
    envRT = pmrem.fromScene(envScene, 0.04);
    for (const d of disposables) d.dispose();
    pmrem.dispose();
    return envRT;
  } catch {
    for (const d of disposables) {
      try {
        d.dispose();
      } catch {}
    }
    try {
      pmrem?.dispose();
    } catch {}
    try {
      envRT?.dispose();
    } catch {}
    return null;
  }
}

const STAGE_GOBO_GLSL = `
float _smIgn(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float _smHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float _smNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_smHash(i), _smHash(i + vec2(1.0, 0.0)), u.x),
    mix(_smHash(i + vec2(0.0, 1.0)), _smHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float stageGobo(vec3 worldPos, vec3 L) {
  if (uGoboType < 0.5) return 1.0;
  vec3 Ln = normalize(L);
  float rayDist = 0.0;
  float nLen = length(uGoboRefPlane.xyz);
  if (nLen > 1e-3 && uGoboOrganic.z > 1e-4) {
    vec3 pn = uGoboRefPlane.xyz / nLen;
    float denom = dot(Ln, pn);
    if (abs(denom) > 1e-4) {
      float tHit = (uGoboRefPlane.w / nLen - dot(worldPos, pn)) / denom;
      rayDist = clamp(tHit, 0.0, 28.0);
    }
  }
  vec3 upRef = abs(Ln.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 rt = normalize(cross(upRef, Ln));
  vec3 up = cross(Ln, rt);
  vec2 guv = vec2(dot(worldPos, rt), dot(worldPos, up)) * uGoboParams.x + uGoboOffset;
  float bar = uGoboParams.y;
  float soft = clamp(max(0.004, uGoboParams.z) + rayDist * max(0.0, uGoboOrganic.z), 0.004, 0.36);
  float str = clamp(uGoboParams.w, 0.0, 1.0);
  float mask = 1.0;
  if (uGoboType < 1.5) {
    vec2 f = abs(fract(guv) - 0.5);
    mask = smoothstep(bar, bar + soft, f.x) * smoothstep(bar, bar + soft, f.y);
  } else if (uGoboType < 2.5) {
    float fy = abs(fract(guv.y * 2.4) - 0.5);
    mask = smoothstep(bar * 1.6, bar * 1.6 + soft, fy);
  } else if (uGoboType < 3.5) {
    vec2 f = vec2(fract(guv.x) - 0.5, fract(guv.y * 0.5));
    float side = smoothstep(bar * 1.5, bar * 1.5 + soft, 0.5 - abs(f.x));
    float archTop = 1.0 - smoothstep(0.32 - bar, 0.32 - bar + soft, length(vec2(f.x, max(0.0, f.y - 0.55))));
    mask = side * archTop * smoothstep(0.02, 0.06, f.y);
  } else if (uGoboType < 4.5) {
    float sw = uTime * uGoboOrganic.w;
    vec2 cp = guv * 2.8 + vec2(sin(sw + guv.y * 1.3), cos(sw * 0.78 + guv.x * 1.1)) * 0.14;
    float n = _smNoise(cp) * 0.62 + _smNoise(cp * 2.28 + vec2(3.1, 1.7)) * 0.38;
    mask = smoothstep(0.42 - soft, 0.58 + soft, n);
  } else if (uGoboType < 5.5) {
    float wSlit = max(0.02, bar * 1.8 + soft * 1.4);
    mask = exp(-pow(guv.x / wSlit, 2.0));
  } else if (uGoboType < 6.5) {
    float rad = max(0.02, bar * 3.0);
    mask = 1.0 - smoothstep(rad, rad + soft * 2.8, length(guv));
  } else {
    float warp = (_smNoise(vec2(guv.y * 1.9, 1.3)) - 0.5) * 0.42 + (_smNoise(vec2(guv.y * 5.2, 4.7)) - 0.5) * 0.14;
    float wHalf = max(0.03, bar * 2.2) * (0.7 + 0.6 * _smNoise(vec2(guv.y * 1.1 + 2.0, 0.5)));
    mask = 1.0 - smoothstep(wHalf, wHalf + soft * 1.8, abs(guv.x + warp));
  }
  if (uGoboOrganic.x > 1e-4 && abs(uGoboType - 4.0) > 0.5) {
    float sw = uTime * uGoboOrganic.w;
    vec2 fp = guv * max(0.15, uGoboOrganic.y);
    fp += vec2(
      sin(sw * 0.92 + fp.y * 1.45) * 0.16 + sin(sw * 1.73 - fp.x * 0.8) * 0.05,
      cos(sw * 0.74 + fp.x * 1.25) * 0.12
    );
    float lf = _smNoise(fp * 2.1) * 0.58 + _smNoise(fp * 4.7 + vec2(2.7, -1.9)) * 0.42;
    float leafSoft = clamp(0.12 + rayDist * max(0.0, uGoboOrganic.z) * 0.85, 0.08, 0.34);
    float dapple = smoothstep(0.45 - leafSoft, 0.58 + leafSoft, lf);
    mask *= mix(1.0, dapple, clamp(uGoboOrganic.x, 0.0, 1.0));
  }
  return mix(1.0, mask, str);
}
`;

const STAGE_MAT_LIGHTING = `
struct Surface {
  vec3 albedo;
  float roughness;
  float metallic;
  vec3 normal;
  vec3 emissive;
  float ao;
  float sss;
  vec3 sssCol;
  float thickness;
  float alpha;
};
` + STAGE_GOBO_GLSL + `

float stageShadow(vec4 sc, float ndl) {
  if (uHasShadow < 0.5) return 1.0;
  vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
  if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z >= 0.999) {
    return 1.0;
  }
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float slopeBias = uShadowBias * (1.0 + (1.0 - clamp(ndl, 0.0, 1.0)) * 2.4);
  float rot = _smHash(gl_FragCoord.xy) * 6.2831853;
  float lit = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * uShadowRadius;
    float a = float(i) * 2.39996323 + rot;
    vec2 ofs = vec2(cos(a), sin(a)) * r * texel;
    float dVal = texture(uShadowMap, proj.xy + ofs).r;
    lit += proj.z - slopeBias <= dVal ? 1.0 : 0.0;
  }
  return lit / 12.0;
}

vec3 _smEnvRadiance(vec3 rd, float rough) {
  vec3 d = normalize(rd);
  float elev = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horiz = mix(uSkyCol, uSunCol * 0.42, 0.24) * 1.15;
  vec3 skyGrad = d.y >= 0.0
    ? mix(horiz, uSkyCol, pow(clamp(d.y, 0.0, 1.0), mix(0.55, 1.1, rough)))
    : mix(horiz * 0.65, uGroundCol, pow(clamp(-d.y, 0.0, 1.0), 0.65));
  float mu = max(dot(d, uSunDir), 0.0);
  float sunExp = mix(96.0, 4.0, rough * rough);
  vec3 sunLobe = uSunCol * pow(mu, sunExp) * mix(0.45, 0.08, rough);
  if (uEnvStyle < 0.5) {
    return mix(skyGrad + sunLobe, mix(uGroundCol, uSkyCol, elev), rough * 0.48) * uEnvIntensity;
  }
  float rClamped = clamp(rough, 0.0, 1.0);
  float sharpEdge = mix(0.085, 0.38, sqrt(rClamped));
  if (uEnvStyle < 1.5) {
    vec3 baseCol = mix(uGroundCol * 0.42, uSkyCol * 0.16, elev);
    float topStrip = smoothstep(0.40 - sharpEdge, 0.58 + sharpEdge, d.y) * exp(-pow(d.x / (0.58 + sharpEdge * 0.8), 2.0));
    float leftRimStrip = exp(-pow((d.x + 0.68) / (0.16 + sharpEdge * 0.65), 2.0)) * smoothstep(-0.30, 0.24 + sharpEdge * 0.3, d.y);
    float rightKeyStrip = exp(-pow((d.x - 0.72) / (0.15 + sharpEdge * 0.65), 2.0)) * exp(-pow((d.y - 0.16) / (0.28 + sharpEdge * 0.65), 2.0));
    float negFill = mix(0.24, 1.0, smoothstep(0.01, 0.20 + sharpEdge, abs(d.y - 0.01)));
    vec3 col = baseCol * negFill
      + mix(vec3(1.0), uSunCol, 0.38) * topStrip * mix(1.35, 0.28, rClamped)
      + uRimCol * leftRimStrip * mix(1.55, 0.32, rClamped)
      + uSunCol * rightKeyStrip * mix(1.25, 0.24, rClamped)
      + sunLobe * 0.85;
    return max(col, vec3(0.0)) * uEnvIntensity;
  }
  if (uEnvStyle < 2.5) {
    float ceilBox = smoothstep(0.30 - sharpEdge, 0.50 + sharpEdge, d.y);
    float sideCards = exp(-pow((abs(d.x) - 0.78) / (0.20 + sharpEdge * 0.7), 2.0));
    vec3 col = mix(uGroundCol * 0.85, uSkyCol * 0.48, elev)
      + (uSkyCol + vec3(0.45)) * ceilBox * mix(1.45, 0.42, rClamped)
      + mix(uRimCol, uSunCol, d.x * 0.5 + 0.5) * sideCards * mix(1.10, 0.26, rClamped)
      + sunLobe;
    return max(col, vec3(0.0)) * uEnvIntensity;
  }
  float winPaneX = smoothstep(0.04, 0.08 + sharpEdge, abs(fract(d.x * 3.5) - 0.5));
  float winPaneY = smoothstep(0.04, 0.08 + sharpEdge, abs(fract(d.y * 2.5) - 0.5));
  float winMask = smoothstep(0.30 + sharpEdge, 0.05, abs(d.x - 0.52)) * smoothstep(-0.08, 0.15, d.y) * smoothstep(0.76, 0.42, d.y);
  vec3 col = mix(uGroundCol * 0.5, uSkyCol * 0.28, elev)
    + uSunCol * winMask * winPaneX * winPaneY * mix(1.85, 0.36, rough)
    + uRimCol * smoothstep(-0.2, -0.7, d.x) * 0.35
    + sunLobe * 0.65;
  return max(col, vec3(0.0)) * uEnvIntensity;
}

vec3 stageFog(vec3 col, vec3 worldPos) {
  if (uFogDensity <= 1e-5) return col;
  vec3 toFrag = worldPos - uCamPos;
  float dist = length(toFrag);
  vec3 rd = toFrag / max(dist, 1e-4);
  float fogAmt;
  if (uFogHeight > 1e-4) {
    float b = uFogHeight;
    float y0 = clamp(abs(uCamPos.y - uFogBase), 0.0, 180.0);
    float y1 = clamp(max(worldPos.y - uFogBase, 0.0), 0.0, 180.0);
    float dy = y1 - y0;
    float integral = abs(dy * b) < 1e-3
      ? exp(-y0 * b)
      : (exp(-y0 * b) - exp(-y1 * b)) / (dy * b);
    fogAmt = clamp(1.0 - exp(-dist * uFogDensity * clamp(integral, 0.0, 4.0)), 0.0, 0.95);
  } else {
    fogAmt = clamp(1.0 - exp(-pow(dist * uFogDensity, 1.18)), 0.0, 0.96);
  }
  float mu = max(dot(rd, normalize(uSunDir)), 0.0);
  vec3 mieCol = uHasFogSun > 0.5 ? uFogSunCol : uSunCol * 0.55;
  vec3 fogCol = mix(uFogCol, mieCol, pow(mu, max(uFogSunExp, 1.0)) * uFogSunStrength);
  return mix(col, fogCol, fogAmt);
}

vec3 stageShade(Surface s, vec3 worldPos, vec3 geomNormal, vec4 shadowCoord) {
  vec3 N = normalize(s.normal);
  vec3 Gnorm = normalize(geomNormal);
  vec3 V = normalize(uCamPos - worldPos);
  vec3 L = normalize(uSunDir);
  if (dot(N, V) < 0.0) N = -N;
  vec3 H = normalize(L + V);
  float rough = clamp(s.roughness, 0.04, 0.99);
  // Kaplanyan/Hill geometric + surface-normal specular anti-aliasing suppresses sub-pixel glint shimmer
  // while leaving crisp flat reflections and rich micro-relief fully intact.
  if (uSpecularAA > 1e-4) {
    vec3 dGdx = dFdx(Gnorm);
    vec3 dGdy = dFdy(Gnorm);
    vec3 dNdx = dFdx(N);
    vec3 dNdy = dFdy(N);
    float gVar = max(dot(dGdx, dGdx), dot(dGdy, dGdy));
    float nVar = max(dot(dNdx, dNdx), dot(dNdy, dNdy));
    float kRough2 = min(2.0 * max(gVar, nVar) * uSpecularAA, 0.34);
    rough = sqrt(clamp(rough * rough + kRough2, 0.0016, 0.9801));
  }
  float metal = clamp(s.metallic, 0.0, 1.0);
  float ndl = max(dot(N, L), 0.0);
  float ndv = max(dot(N, V), 1e-4);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);

  float sh = stageShadow(shadowCoord, ndl) * stageGobo(worldPos, L);
  vec3 F0 = mix(vec3(0.04), s.albedo, metal);
  float a = rough * rough;
  float a2 = max(a * a, 1e-4);
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(3.14159265 * denom * denom, 1e-5);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);

  vec3 specDirect = (D * G * F) / max(4.0 * ndv * ndl, 1e-4) * uSunCol * ndl * sh;
  vec3 diffDirect = s.albedo * (1.0 - metal) * (vec3(1.0) - F) * (ndl / 3.14159265) * uSunCol * sh;

  // 3-way cinema diffuse irradiance: cool sky fill + subtle ground hemi + directional sunlit bounce
  float hemi = N.y * 0.5 + 0.5;
  float oppSun = clamp(dot(N, -normalize(vec3(L.x, 0.01, L.z))) * 0.5 + 0.5, 0.0, 1.0);
  float bounceMask = clamp(0.5 - 0.5 * N.y, 0.0, 1.0) * (0.45 + 0.55 * oppSun);
  vec3 irrad = mix(uGroundCol * (0.76 + 0.42 * oppSun), uSkyCol, hemi) + uBounceCol * uBounceStrength * bounceMask;
  vec3 diffAmb = s.albedo * (1.0 - metal) * irrad * s.ao;

  // Analytic environment specular reflection with roughness-damped Schlick Fresnel
  vec3 R = reflect(-V, N);
  vec3 Fenv = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
  float specOcc = clamp(pow(ndv + s.ao, exp2(-16.0 * rough - 1.0)) - 1.0 + s.ao, 0.0, 1.0);
  vec3 specAmb = _smEnvRadiance(R, rough) * Fenv * specOcc;

  // Subtle opposing rim sheen
  float rimMask = pow(1.0 - ndv, 3.6) * clamp(dot(N, -L) * 0.5 + 0.55, 0.0, 1.0);
  vec3 rim = uRimCol * rimMask * (1.0 - rough * 0.65) * s.ao * 0.32;

  // Backlit subsurface scattering modulated by transmission thickness and soft shadow mask
  vec3 trans = vec3(0.0);
  if (s.sss > 1e-4) {
    float backLobe = pow(clamp(dot(V, -normalize(L + N * 0.35)), 0.0, 1.0), 3.0);
    float wrapBack = clamp((dot(-N, L) + 0.45) / 1.45, 0.0, 1.0);
    float thick = clamp(s.thickness, 0.0, 2.0);
    float sssVis = mix(0.28, 1.0, sh);
    trans = s.sssCol * (s.sss * thick * sssVis) * (backLobe * 0.72 + wrapBack * 0.28) * uSunCol;
  }

  vec3 col = max(diffDirect + specDirect + diffAmb + specAmb + rim + trans + s.emissive, vec3(0.0));
  return stageFog(col, worldPos);
}
vec3 stageShade(Surface s, vec3 worldPos, vec4 shadowCoord) {
  return stageShade(s, worldPos, s.normal, shadowCoord);
}
`;

/**
 * Create a cinema-grade Three.js stage managed by `ctx.gfx`.
 */
export function createStage(ctx, opts = {}) {
  const {
    fov = 38,
    near = 0.1,
    far = 80,
    ibl = "darkfield",
    env = "natural",
    envIntensity = 1.0,
    gobo = "none",
    bounceColor = 0xd8b892,
    bounceStrength = 0.0,
    fog = null,
    shadows = true,
    shadow = null,
    shadowSize = 1024,
    shadowExtent = 7,
    keyColor = 0xfff5e6,
    keyIntensity = 2.6,
    keyPos = [5, 7, 6],
    rimColor = 0x5eead4,
    rimIntensity = 1.6,
    rimPos = [-6, 2, -4],
    fillSky = 0x89b4c4,
    fillGround = 0x161a1d,
    fillIntensity = 0.75,
    depthTexture = true,
    depthScale = 1,
    samples = 4,
    aa = "fxaa",
    specularAA = 0.55,
    refractBlur = 1.0,
  } = opts;

  const stageOwner = ctx.gfx.owner ?? null;
  const rt = ctx.gfx.target({
    depth: true,
    depthTexture: false,
    samples,
  });

  let rtDepth = null;
  let depthMat = null;
  function ensureDepthTarget() {
    if (rtDepth) return rtDepth;
    const prevOwner = ctx.gfx.owner;
    ctx.gfx.owner = stageOwner;
    try {
      rtDepth = ctx.gfx.target({
        depth: true,
        depthTexture: true,
        samples: 0,
        scale: depthScale,
      });
    } finally {
      ctx.gfx.owner = prevOwner;
    }
    depthMat = new THREE.MeshDepthMaterial();
    return rtDepth;
  }

  // Managed orthographic shadow pass for custom GLSL / stage.material()
  const shadowCfg =
    shadow && typeof shadow === "object"
      ? {
          size: shadow.size ?? 2048,
          extent: shadow.extent ?? 18,
          near: shadow.near ?? 0.5,
          far: shadow.far ?? 90,
          dist: shadow.dist ?? 32,
          bias: shadow.bias ?? 0.0008,
          radius: shadow.radius ?? 2.0,
          auto: shadow.auto ?? true,
          dir: shadow.dir ?? keyPos,
          target: shadow.target ?? [0, 0, 0],
        }
      : null;

  let rtShadow = null;
  let shadowCam = null;
  let shadowDepthMat = null;
  let shadowUpdatedThisRender = false;
  const shadowTargetVec = new THREE.Vector3(...(shadowCfg?.target || [0, 0, 0]));
  const shadowMatrix = new THREE.Matrix4();

  function ensureShadowPass() {
    if (!shadowCfg) return null;
    if (rtShadow) return rtShadow;
    const prevOwner = ctx.gfx.owner;
    ctx.gfx.owner = stageOwner;
    try {
      rtShadow = ctx.gfx.target({
        w: shadowCfg.size,
        h: shadowCfg.size,
        depth: true,
        depthTexture: true,
        samples: 0,
      });
    } finally {
      ctx.gfx.owner = prevOwner;
    }
    const e = shadowCfg.extent;
    shadowCam = new THREE.OrthographicCamera(-e, e, e, -e, shadowCfg.near, shadowCfg.far);
    shadowDepthMat = new THREE.MeshDepthMaterial();
    sharedUniforms.uShadowMap.value = rtShadow.depthTexture || getFallbackWhiteTex();
    sharedUniforms.uHasShadow.value = rtShadow.depthTexture ? 1 : 0;
    return rtShadow;
  }

  const baseSunColor = new THREE.Color().set(keyColor);
  let sunIntensity = keyIntensity;
  const initSunDir = new THREE.Vector3(...(shadowCfg?.dir || keyPos)).normalize();
  const initSunCol = baseSunColor.clone().multiplyScalar(sunIntensity);
  const initSkyCol = new THREE.Color().set(fillSky).multiplyScalar(fillIntensity);
  const initGroundCol = new THREE.Color().set(fillGround).multiplyScalar(fillIntensity);
  const initRimCol = new THREE.Color().set(rimColor).multiplyScalar(rimIntensity * 0.5);
  const initFogCol = new THREE.Color().set(fog?.color ?? 0x060d11);

  const sharedUniforms = {
    uSunDir: { value: initSunDir },
    uSunCol: { value: initSunCol },
    uSkyCol: { value: initSkyCol },
    uGroundCol: { value: initGroundCol },
    uRimCol: { value: initRimCol },
    uShadowMap: { value: getFallbackWhiteTex() },
    uShadowMatrix: { value: shadowMatrix },
    uShadowBias: { value: shadowCfg?.bias ?? 0.0008 },
    uShadowRadius: { value: shadowCfg?.radius ?? 2.0 },
    uHasShadow: { value: 0 },
    uFogCol: { value: initFogCol },
    uFogDensity: { value: fog?.density ?? 0 },
    uFogHeight: { value: fog?.height ?? 0 },
    uFogBase: { value: fog?.base ?? 0 },
    uFogSunCol: { value: new THREE.Color().set(fog?.sunColor ?? 0xffc88a) },
    uHasFogSun: { value: fog?.sunColor != null ? 1 : 0 },
    uFogSunExp: { value: fog?.sunExp ?? 6.0 },
    uFogSunStrength: { value: fog?.sunStrength ?? 0.42 },
    uSpecularAA: { value: specularAA },
    uEnvStyle: { value: ENV_STYLE_MAP[env] ?? 0 },
    uEnvIntensity: { value: envIntensity },
    uGoboType: { value: typeof gobo === "string" ? (GOBO_STYLE_MAP[gobo] ?? 0) : (GOBO_STYLE_MAP[gobo?.type] ?? 0) },
    uGoboParams: {
      value: new THREE.Vector4(
        gobo?.scale ?? 0.34,
        gobo?.bar ?? 0.08,
        gobo?.softness ?? 0.045,
        gobo?.strength ?? 0.85
      ),
    },
    uGoboOffset: { value: new THREE.Vector2(gobo?.offset?.[0] ?? 0, gobo?.offset?.[1] ?? 0) },
    uGoboRefPlane: {
      value: new THREE.Vector4(
        gobo?.plane?.[0] ?? 0,
        gobo?.plane?.[1] ?? 0,
        gobo?.plane?.[2] ?? 0,
        gobo?.plane?.[3] ?? 0
      ),
    },
    uGoboOrganic: {
      value: new THREE.Vector4(
        gobo?.organic ?? 0,
        gobo?.organicScale ?? 1.35,
        gobo?.penumbra ?? 0,
        gobo?.sway ?? 0.35
      ),
    },
    uBounceCol: { value: new THREE.Color().set(bounceColor) },
    uBounceStrength: { value: bounceStrength },
    uBackMap: { value: getFallbackWhiteTex() },
    uBackBlurMap: { value: getFallbackWhiteTex() },
    uHasBack: { value: 0 },
    uBackSize: { value: new THREE.Vector2(1, 1) },
    uCamPos: { value: new THREE.Vector3(0, 1.2, 6) },
    uTime: { value: 0 },
  };

  const scene = new THREE.Scene();
  if (fog && typeof fog === "object") {
    scene.fog = new THREE.FogExp2(fog.color ?? 0x060d11, fog.density ?? 0.045);
  }

  const cam = new THREE.PerspectiveCamera(fov, ctx.gfx.aspect || 16 / 9, near, far);
  cam.position.set(0, 1.2, 6);
  cam.lookAt(0, 0, 0);

  const keyLight = new THREE.DirectionalLight(keyColor, keyIntensity);
  keyLight.position.set(...keyPos);
  if (shadows && !shadowCfg) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -shadowExtent;
    keyLight.shadow.camera.right = shadowExtent;
    keyLight.shadow.camera.top = shadowExtent;
    keyLight.shadow.camera.bottom = -shadowExtent;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }

  const rimLight = new THREE.DirectionalLight(rimColor, rimIntensity);
  rimLight.position.set(...rimPos);

  const fillLight = new THREE.HemisphereLight(fillSky, fillGround, fillIntensity);
  scene.add(keyLight, rimLight, fillLight);

  let envRT = null;
  if (ibl && ibl !== "void" && ibl !== "none" && ctx.gfx.r) {
    envRT = bakeProceduralIBL(ctx.gfx.r, ibl);
    if (envRT) scene.environment = envRT.texture;
  }

  const tmpVec = new THREE.Vector3();
  const tmpFw = new THREE.Vector3();
  const tmpRt = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpSunW = new THREE.Vector3();
  const tmpSunP = new THREE.Vector3();
  const ownedMaterials = [];
  const ownedReflections = [];
  const ownedDusts = [];
  const ownedSkies = [];
  const ownedVolumetrics = [];
  const directorDof = { active: false, aperture: 0, focusDist: 5, maxBlur: 0.0085 };

  let rtBack = null;
  let rtBackBlurA = null;
  let rtBackBlurB = null;
  let backBlurPass = null;
  function ensureRefractionTargets() {
    if (rtBack) return;
    const prevOwner = ctx.gfx.owner;
    ctx.gfx.owner = stageOwner;
    try {
      rtBack = ctx.gfx.target({ depth: false, scale: 1, type: THREE.HalfFloatType });
      rtBackBlurA = ctx.gfx.target({ depth: false, scale: 0.5, type: THREE.HalfFloatType });
      rtBackBlurB = ctx.gfx.target({ depth: false, scale: 0.5, type: THREE.HalfFloatType });
      backBlurPass = ctx.gfx.pass(
        `uniform sampler2D tA;
         uniform vec2 uDir;
         void main() {
           vec3 c = texture(tA, vUv).rgb * 0.227027;
           c += texture(tA, clamp(vUv + uDir * 1.384615, 0.001, 0.999)).rgb * 0.316216;
           c += texture(tA, clamp(vUv - uDir * 1.384615, 0.001, 0.999)).rgb * 0.316216;
           c += texture(tA, clamp(vUv + uDir * 3.230769, 0.001, 0.999)).rgb * 0.070270;
           c += texture(tA, clamp(vUv - uDir * 3.230769, 0.001, 0.999)).rgb * 0.070270;
           o = vec4(c, 1.0);
         }`,
        { tA: null, uDir: new THREE.Vector2(1 / 640, 0) }
      );
    } finally {
      ctx.gfx.owner = prevOwner;
    }
  }

  const stage = {
    scene,
    cam,
    rt,
    sharedUniforms,
    get depthRt() {
      return rtDepth;
    },
    get shadowRt() {
      return rtShadow;
    },
    keyLight,
    rimLight,
    fillLight,

    add(...objs) {
      scene.add(...objs);
      return stage;
    },

    resize() {
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      cam.updateProjectionMatrix();
      return stage;
    },

    setLight({
      dir = null,
      color = null,
      intensity = null,
      sky = null,
      ground = null,
      rim = null,
      fogColor = null,
      fogDensity = null,
      fogHeight = null,
      fogBase = null,
      fogSunColor = null,
      fogSunExp = null,
      fogSunStrength = null,
      env: nextEnv = null,
      envIntensity: nextEnvIntensity = null,
      gobo: nextGobo = null,
      goboScale: nextGoboScale = null,
      goboBar: nextGoboBar = null,
      goboSoftness: nextGoboSoftness = null,
      goboStrength: nextGoboStrength = null,
      goboOffset: nextGoboOffset = null,
      goboPlane: nextGoboPlane = null,
      goboPenumbra: nextGoboPenumbra = null,
      goboOrganic: nextGoboOrganic = null,
      goboOrganicScale: nextGoboOrganicScale = null,
      goboSway: nextGoboSway = null,
      bounceColor: nextBounceColor = null,
      bounceStrength: nextBounceStrength = null,
      specularAA: nextSpecAA = null,
      shadowExtent: nextExtent = null,
      shadowTarget = null,
      shadowDist = null,
      shadowBias = null,
      shadowRadius = null,
    } = {}) {
      if (dir) {
        sharedUniforms.uSunDir.value.set(dir[0], dir[1], dir[2]).normalize();
        keyLight.position.copy(sharedUniforms.uSunDir.value).multiplyScalar(12);
      }
      if (color != null) {
        setColorOrVec(baseSunColor, color);
      }
      if (typeof intensity === "number") {
        sunIntensity = intensity;
      }
      if (color != null || typeof intensity === "number") {
        sharedUniforms.uSunCol.value.copy(baseSunColor).multiplyScalar(sunIntensity);
        keyLight.color.copy(baseSunColor);
        keyLight.intensity = sunIntensity;
      }
      if (sky != null) setColorOrVec(sharedUniforms.uSkyCol.value, sky);
      if (ground != null) setColorOrVec(sharedUniforms.uGroundCol.value, ground);
      if (rim != null) setColorOrVec(sharedUniforms.uRimCol.value, rim);
      if (fogColor != null) setColorOrVec(sharedUniforms.uFogCol.value, fogColor);
      if (typeof fogDensity === "number") sharedUniforms.uFogDensity.value = fogDensity;
      if (typeof fogHeight === "number") sharedUniforms.uFogHeight.value = fogHeight;
      if (typeof fogBase === "number") sharedUniforms.uFogBase.value = fogBase;
      if (fogSunColor != null) {
        setColorOrVec(sharedUniforms.uFogSunCol.value, fogSunColor);
        sharedUniforms.uHasFogSun.value = 1;
      }
      if (typeof fogSunExp === "number") sharedUniforms.uFogSunExp.value = fogSunExp;
      if (typeof fogSunStrength === "number") sharedUniforms.uFogSunStrength.value = fogSunStrength;
      if (nextEnv != null && nextEnv in ENV_STYLE_MAP) sharedUniforms.uEnvStyle.value = ENV_STYLE_MAP[nextEnv];
      if (typeof nextEnvIntensity === "number") sharedUniforms.uEnvIntensity.value = nextEnvIntensity;
      if (nextGobo != null) {
        if (typeof nextGobo === "string" && nextGobo in GOBO_STYLE_MAP) {
          sharedUniforms.uGoboType.value = GOBO_STYLE_MAP[nextGobo];
        } else if (typeof nextGobo === "object") {
          if (nextGobo.type in GOBO_STYLE_MAP) sharedUniforms.uGoboType.value = GOBO_STYLE_MAP[nextGobo.type];
          if (typeof nextGobo.scale === "number") sharedUniforms.uGoboParams.value.x = nextGobo.scale;
          if (typeof nextGobo.bar === "number") sharedUniforms.uGoboParams.value.y = nextGobo.bar;
          if (typeof nextGobo.softness === "number") sharedUniforms.uGoboParams.value.z = nextGobo.softness;
          if (typeof nextGobo.strength === "number") sharedUniforms.uGoboParams.value.w = nextGobo.strength;
          if (Array.isArray(nextGobo.offset)) sharedUniforms.uGoboOffset.value.set(nextGobo.offset[0] ?? 0, nextGobo.offset[1] ?? 0);
          if (Array.isArray(nextGobo.plane)) {
            sharedUniforms.uGoboRefPlane.value.set(
              nextGobo.plane[0] ?? 0,
              nextGobo.plane[1] ?? 0,
              nextGobo.plane[2] ?? 0,
              nextGobo.plane[3] ?? 0
            );
          }
          if (typeof nextGobo.organic === "number") sharedUniforms.uGoboOrganic.value.x = nextGobo.organic;
          if (typeof nextGobo.organicScale === "number") sharedUniforms.uGoboOrganic.value.y = nextGobo.organicScale;
          if (typeof nextGobo.penumbra === "number") sharedUniforms.uGoboOrganic.value.z = nextGobo.penumbra;
          if (typeof nextGobo.sway === "number") sharedUniforms.uGoboOrganic.value.w = nextGobo.sway;
        }
      }
      if (typeof nextGoboScale === "number") sharedUniforms.uGoboParams.value.x = nextGoboScale;
      if (typeof nextGoboBar === "number") sharedUniforms.uGoboParams.value.y = nextGoboBar;
      if (typeof nextGoboSoftness === "number") sharedUniforms.uGoboParams.value.z = nextGoboSoftness;
      if (typeof nextGoboStrength === "number") sharedUniforms.uGoboParams.value.w = nextGoboStrength;
      if (Array.isArray(nextGoboOffset)) sharedUniforms.uGoboOffset.value.set(nextGoboOffset[0] ?? 0, nextGoboOffset[1] ?? 0);
      if (Array.isArray(nextGoboPlane)) {
        sharedUniforms.uGoboRefPlane.value.set(
          nextGoboPlane[0] ?? 0,
          nextGoboPlane[1] ?? 0,
          nextGoboPlane[2] ?? 0,
          nextGoboPlane[3] ?? 0
        );
      }
      if (typeof nextGoboOrganic === "number") sharedUniforms.uGoboOrganic.value.x = nextGoboOrganic;
      if (typeof nextGoboOrganicScale === "number") sharedUniforms.uGoboOrganic.value.y = nextGoboOrganicScale;
      if (typeof nextGoboPenumbra === "number") sharedUniforms.uGoboOrganic.value.z = nextGoboPenumbra;
      if (typeof nextGoboSway === "number") sharedUniforms.uGoboOrganic.value.w = nextGoboSway;
      if (nextBounceColor != null) setColorOrVec(sharedUniforms.uBounceCol.value, nextBounceColor);
      if (typeof nextBounceStrength === "number") sharedUniforms.uBounceStrength.value = nextBounceStrength;
      if (typeof nextSpecAA === "number") sharedUniforms.uSpecularAA.value = nextSpecAA;
      if (shadowCfg) {
        if (typeof nextExtent === "number") {
          shadowCfg.extent = nextExtent;
          if (shadowCam) {
            shadowCam.left = -nextExtent;
            shadowCam.right = nextExtent;
            shadowCam.top = nextExtent;
            shadowCam.bottom = -nextExtent;
            shadowCam.updateProjectionMatrix();
          }
        }
        if (shadowTarget) shadowTargetVec.set(shadowTarget[0], shadowTarget[1], shadowTarget[2]);
        if (typeof shadowDist === "number") shadowCfg.dist = shadowDist;
      }
      if (typeof shadowBias === "number") sharedUniforms.uShadowBias.value = shadowBias;
      if (typeof shadowRadius === "number") sharedUniforms.uShadowRadius.value = shadowRadius;
      return stage;
    },

    updateShadow({ onCustomDepth = null } = {}) {
      const sRt = ensureShadowPass();
      if (!sRt || !shadowCam) return stage;
      shadowCam.position
        .copy(shadowTargetVec)
        .addScaledVector(sharedUniforms.uSunDir.value, shadowCfg.dist);
      shadowCam.lookAt(shadowTargetVec);
      shadowCam.updateProjectionMatrix();
      shadowCam.updateMatrixWorld(true);
      shadowMatrix.multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
      sharedUniforms.uShadowMap.value = sRt.depthTexture || getFallbackWhiteTex();
      sharedUniforms.uHasShadow.value = sRt.depthTexture ? 1 : 0;

      const hiddenNoShadow = [];
      const hiddenCustomDepth = [];
      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.visible) return;
        const skip =
          obj.userData?.noShadow === true ||
          (obj.material?.transparent === true && obj.userData?.castShadow !== true);
        if (skip) {
          hiddenNoShadow.push(obj);
          obj.visible = false;
        } else if (typeof onCustomDepth === "function" && obj.userData?.customDepth === true) {
          hiddenCustomDepth.push(obj);
          obj.visible = false;
        }
      });
      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      scene.overrideMaterial = shadowDepthMat;
      scene.background = null;
      try {
        ctx.gfx.draw(scene, shadowCam, sRt, { clear: true, clearDepth: true });
        if (typeof onCustomDepth === "function") {
          scene.overrideMaterial = prevOverride;
          for (const obj of hiddenCustomDepth) obj.visible = true;
          hiddenCustomDepth.length = 0;
          onCustomDepth(sRt, shadowCam);
        }
      } finally {
        scene.overrideMaterial = prevOverride;
        scene.background = prevBg;
        for (const obj of hiddenCustomDepth) obj.visible = true;
        for (const obj of hiddenNoShadow) obj.visible = true;
      }
      shadowUpdatedThisRender = true;
      return stage;
    },

    /**
     * Build a GLSL 300 es physical RawShaderMaterial wired automatically into
     * `stage.sharedUniforms` (sun light, soft Vogel-disk PCF shadow, sky/ground IBL, rim, SSS, haze).
     */
    material(hooks = {}, matOpts = {}) {
      const {
        surface = "",
        shade = "",
        displace = "",
        extraVert = "",
        extraFrag = "",
        attributes = "",
        varyings = "",
        instanced = false,
        specularAA: matSpecAA = null,
        uniforms = {},
      } = hooks;

      const mergedUniforms = {};
      for (const [k, ref] of Object.entries(sharedUniforms)) {
        mergedUniforms[k] = ref;
      }
      const inferGlslType = (val) => {
        if (val == null) return "sampler2D";
        if (typeof val === "number" || typeof val === "boolean") return "float";
        if (val.isTexture) return "sampler2D";
        if (val.isVector2) return "vec2";
        if (val.isVector3 || val.isColor) return "vec3";
        if (val.isVector4) return "vec4";
        if (val.isMatrix3) return "mat3";
        if (val.isMatrix4) return "mat4";
        if (Array.isArray(val)) {
          if (val.length === 2) return "vec2";
          if (val.length === 3) return "vec3";
          if (val.length === 4) return "vec4";
        }
        return "float";
      };
      const buildAutoDecls = (existing) => {
        const lines = [];
        for (const [k, raw] of Object.entries(uniforms)) {
          if (k in sharedUniforms) continue;
          const re = new RegExp(`\\buniform\\b[^;]*\\b${k}\\b`);
          if (re.test(existing)) continue;
          const v = raw && typeof raw === "object" && "value" in raw ? raw.value : raw;
          lines.push(`uniform ${inferGlslType(v)} ${k};`);
        }
        return lines.join("\n");
      };
      const autoVertDecls = buildAutoDecls(extraVert);
      const autoFragDecls = buildAutoDecls(extraFrag);
      const userAttrSrc = `${attributes}\n${extraVert}`;
      const userVarySrc = `${varyings}\n${extraVert}\n${extraFrag}`;
      const injectLocal = !/\bvLocal\b/.test(userVarySrc);
      const injectLocalNormal = !/\bvLocalNormal\b/.test(userVarySrc);
      const injectCavity = !/\baCrease\b/.test(userAttrSrc) && !/\bvCavity\b/.test(userVarySrc);

      const vert = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
${injectCavity ? "in float aCrease;" : ""}
${instanced ? "in mat4 instanceMatrix;" : ""}
${attributes}
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uShadowMatrix;
uniform float uTime;
uniform vec3 uCamPos;
${autoVertDecls}
${varyings ? varyings.replace(/\bin\b/g, "out") : ""}
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec4 vShadowCoord;
${injectLocal ? "out vec3 vLocal;" : ""}
${injectLocalNormal ? "out vec3 vLocalNormal;" : ""}
${injectCavity ? "out float vCavity;" : ""}
${extraVert}
void main() {
  vec3 pos = position;
  vec3 nrm = normal;
  vec2 tuv = uv;
  mat4 worldMat = ${instanced ? "modelMatrix * instanceMatrix" : "modelMatrix"};
  ${displace}
  vec4 wp = worldMat * vec4(pos, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(transpose(inverse(mat3(worldMat))) * nrm);
  vUv = tuv;
  vShadowCoord = uShadowMatrix * vec4(wp.xyz + vNormal * 0.03, 1.0);
  ${injectLocal ? "vLocal = pos;" : ""}
  ${injectLocalNormal ? "vLocalNormal = length(nrm) > 1e-6 ? normalize(nrm) : vec3(0.0, 1.0, 0.0);" : ""}
  ${injectCavity ? "vCavity = 1.0 - clamp(aCrease, 0.0, 1.0);" : ""}
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

      const frag = `precision highp float;
precision highp sampler2D;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec4 vShadowCoord;
${injectLocal ? "in vec3 vLocal;" : ""}
${injectLocalNormal ? "in vec3 vLocalNormal;" : ""}
${injectCavity ? "in float vCavity;" : ""}
${varyings ? varyings.replace(/\bout\b/g, "in") : ""}
uniform mat4 viewMatrix;
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol, uBounceCol;
uniform sampler2D uShadowMap;
uniform float uShadowBias, uShadowRadius, uHasShadow, uGoboType, uBounceStrength;
uniform vec4 uGoboParams, uGoboRefPlane, uGoboOrganic;
uniform vec2 uGoboOffset;
uniform vec3 uFogCol, uFogSunCol, uCamPos;
uniform float uFogDensity, uFogHeight, uFogBase, uHasFogSun, uFogSunExp, uFogSunStrength, uSpecularAA, uEnvStyle, uEnvIntensity, uHasBack, uTime;
uniform sampler2D uBackMap, uBackBlurMap;
uniform vec2 uBackSize;
${autoFragDecls}
out vec4 o;
${STAGE_MAT_LIGHTING}
${extraFrag}
void main() {
  Surface s;
  s.albedo = vec3(0.75);
  s.roughness = 0.55;
  s.metallic = 0.0;
  s.normal = normalize(vNormal);
  s.emissive = vec3(0.0);
  s.ao = ${injectCavity ? "vCavity" : "1.0"};
  s.sss = 0.0;
  s.sssCol = vec3(1.0);
  s.thickness = 1.0;
  s.alpha = 1.0;
  ${surface}
  ${shade ? shade : "vec3 lit = stageShade(s, vWorld, vNormal, vShadowCoord);\n  o = vec4(lit, s.alpha);"}
}`;

      if (typeof matSpecAA === "number") {
        mergedUniforms.uSpecularAA = { value: matSpecAA };
      }

      for (const [k, val] of Object.entries(uniforms)) {
        mergedUniforms[k] = val && typeof val === "object" && "value" in val ? val : { value: val };
      }

      const mat = new THREE.RawShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        glslVersion: THREE.GLSL3,
        uniforms: mergedUniforms,
        ...matOpts,
      });
      ownedMaterials.push(mat);
      return mat;
    },

    /**
     * Lazy planar reflection helper for water, glass, or polished floors at y = planeY.
     */
    reflection({ planeY = 0, scale = 0.5 } = {}) {
      const prevOwner = ctx.gfx.owner;
      ctx.gfx.owner = stageOwner;
      let reflRt = null;
      try {
        reflRt = ctx.gfx.target({ depth: true, scale, type: THREE.HalfFloatType });
      } finally {
        ctx.gfx.owner = prevOwner;
      }
      const reflCam = cam.clone();
      const reflMatrix = new THREE.Matrix4();
      const biasMat = new THREE.Matrix4().set(
        0.5, 0, 0, 0.5,
        0, 0.5, 0, 0.5,
        0, 0, 0.5, 0.5,
        0, 0, 0, 1
      );
      const targetPos = new THREE.Vector3();
      const lookDir = new THREE.Vector3();

      const handle = {
        rt: reflRt,
        cam: reflCam,
        uReflMap: { value: reflRt.texture },
        uReflMatrix: { value: reflMatrix },
        planeY,
        render(hideMeshes = [], bgPass = null) {
          const vis = [];
          for (const m of hideMeshes) {
            if (!m) continue;
            vis.push([m, m.visible]);
            m.visible = false;
          }
          cam.getWorldDirection(lookDir);
          targetPos.copy(cam.position).add(lookDir);
          reflCam.fov = cam.fov;
          reflCam.aspect = cam.aspect;
          reflCam.near = cam.near;
          reflCam.far = cam.far;
          reflCam.zoom = cam.zoom;
          reflCam.position.set(cam.position.x, 2 * handle.planeY - cam.position.y, cam.position.z);
          reflCam.up.set(0, 1, 0);
          reflCam.lookAt(targetPos.x, 2 * handle.planeY - targetPos.y, targetPos.z);
          reflCam.updateProjectionMatrix();
          reflCam.updateMatrixWorld(true);
          reflMatrix
            .copy(biasMat)
            .multiply(reflCam.projectionMatrix)
            .multiply(reflCam.matrixWorldInverse);
          const savedCamPos = sharedUniforms.uCamPos.value.clone();
          const savedHasBack = sharedUniforms.uHasBack.value;
          sharedUniforms.uCamPos.value.copy(reflCam.position);
          sharedUniforms.uHasBack.value = 0;
          try {
            if (typeof bgPass === "function") {
              bgPass(reflRt, reflCam);
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: false, clearDepth: true });
            } else if (bgPass) {
              if (bgPass._isSky) {
                bgPass.render(reflRt, reflCam);
              } else {
                if (bgPass.u?.uCamPos) bgPass.u.uCamPos.value.copy(reflCam.position);
                bgPass.render(reflRt);
              }
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: false, clearDepth: true });
            } else {
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: true, clearDepth: true });
            }
          } finally {
            sharedUniforms.uCamPos.value.copy(savedCamPos);
            sharedUniforms.uHasBack.value = savedHasBack;
            for (const [m, was] of vis) m.visible = was;
          }
          handle.uReflMap.value = reflRt.texture;
          return handle;
        },
        dispose() {
          if (reflRt) {
            ctx.gfx.free(reflRt);
            reflRt = null;
          }
        },
      };
      ownedReflections.push(handle);
      return handle;
    },

    look({
      x = 0,
      y = 1.2,
      z = 6,
      target = [0, 0, 0],
      mouse = null,
      parallax = [0.14, 0.1],
      float = null,
      shake = null,
      zoom = 1,
    } = {}) {
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      if (Math.abs(cam.zoom - zoom) > 1e-4) {
        cam.zoom = zoom;
      }
      const px = (mouse?.x || 0) * (parallax[0] || 0) + (float?.x || 0) * 0.015 + (shake?.x || 0) * 0.015;
      const py = (mouse?.y || 0) * (parallax[1] || 0) + (float?.y || 0) * 0.015 + (shake?.y || 0) * 0.015;
      cam.position.set(x + px, y + py, z);
      cam.lookAt(target[0] ?? 0, target[1] ?? 0, target[2] ?? 0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      sharedUniforms.uCamPos.value.copy(cam.position);
      return stage;
    },

    projectQuad(mesh, localCorners, { shade = 0.94 } = {}) {
      mesh.updateMatrixWorld(true);
      cam.aspect = ctx.gfx.aspect || 16 / 9;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      const c = localCorners.map((pt) => {
        tmpVec.copy(pt).applyMatrix4(mesh.matrixWorld).project(cam);
        return [tmpVec.x, tmpVec.y];
      });
      return { c, a: 1, shade };
    },

    /**
     * Compute a camera pose `{ pos, target, fov, dist, halfW, halfH, corners }` facing a 3D planar
     * rectangle (on an `Object3D` or in world space). `mode: "cover"` (default) fills the entire
     * viewport flush with zero border gap; `mode: "contain"` frames the entire rectangle inside view.
     */
    fitCameraToRect(
      target = null,
      {
        rect = null,
        center = null,
        normal = [0, 0, 1],
        up = [0, 1, 0],
        fov: reqFov = null,
        aspect: reqAspect = null,
        pad = 1.0,
        mode = "cover",
      } = {}
    ) {
      const asp = Math.max(0.1, reqAspect || ctx.gfx.aspect || 16 / 9);
      const useFov = Math.max(1, reqFov ?? cam.fov ?? 36);
      const toV3 = (v, fb) =>
        v?.isVector3 ? v.clone() : Array.isArray(v) ? new THREE.Vector3(v[0] ?? fb[0], v[1] ?? fb[1], v[2] ?? fb[2]) : new THREE.Vector3(...fb);

      let localW;
      let localH;
      let localCenter = center ? toV3(center, [0, 0, 0]) : new THREE.Vector3(0, 0, 0);
      if (Array.isArray(rect)) {
        localW = Math.max(1e-4, Number(rect[0]) || 2);
        localH = Math.max(1e-4, Number(rect[1]) || 2 / asp);
      } else if (rect && typeof rect === "object") {
        localW = Math.max(1e-4, Number(rect.w) || 2);
        localH = Math.max(1e-4, Number(rect.h) || 2 / asp);
      } else if (target?.geometry) {
        if (!target.geometry.boundingBox) target.geometry.computeBoundingBox();
        const bb = target.geometry.boundingBox;
        const sz = new THREE.Vector3();
        bb.getSize(sz);
        if (!center) bb.getCenter(localCenter);
        localW = Math.max(1e-4, sz.x || 2);
        localH = Math.max(1e-4, sz.y || sz.z || 2 / asp);
      } else {
        localW = 2;
        localH = 2 / asp;
      }

      const lN = toV3(normal, [0, 0, 1]).normalize();
      let lUpRef = toV3(up, [0, 1, 0]).normalize();
      if (Math.abs(lN.dot(lUpRef)) > 0.995) {
        lUpRef.set(0, 0, lN.y >= 0 ? -1 : 1);
      }
      const lR = new THREE.Vector3().crossVectors(lUpRef, lN).normalize();
      const lU = new THREE.Vector3().crossVectors(lN, lR).normalize();

      const wCenter = localCenter.clone();
      let wR = lR.clone();
      let wU = lU.clone();
      let wN = lN.clone();
      let halfW = localW * 0.5;
      let halfH = localH * 0.5;
      if (target?.isObject3D) {
        target.updateWorldMatrix(true, false);
        const m = target.matrixWorld;
        wCenter.applyMatrix4(m);
        const pR = localCenter.clone().addScaledVector(lR, halfW).applyMatrix4(m).sub(wCenter);
        const pU = localCenter.clone().addScaledVector(lU, halfH).applyMatrix4(m).sub(wCenter);
        halfW = Math.max(1e-4, pR.length());
        halfH = Math.max(1e-4, pU.length());
        wR = pR.normalize();
        wU = pU.normalize();
        wN = new THREE.Vector3().crossVectors(wR, wU).normalize();
      }

      const tanHalf = Math.tan((useFov * Math.PI) / 360);
      const distV = halfH / Math.max(1e-5, tanHalf);
      const distH = halfW / Math.max(1e-5, tanHalf * asp);
      const dist = (mode === "contain" ? Math.max(distV, distH) : Math.min(distV, distH)) * Math.max(0.05, pad);
      const wPos = wCenter.clone().addScaledVector(wN, dist);

      const corners = [
        localCenter.clone().addScaledVector(lR, -localW * 0.5).addScaledVector(lU, localH * 0.5),
        localCenter.clone().addScaledVector(lR, localW * 0.5).addScaledVector(lU, localH * 0.5),
        localCenter.clone().addScaledVector(lR, localW * 0.5).addScaledVector(lU, -localH * 0.5),
        localCenter.clone().addScaledVector(lR, -localW * 0.5).addScaledVector(lU, -localH * 0.5),
      ];

      return {
        pos: [wPos.x, wPos.y, wPos.z],
        target: [wCenter.x, wCenter.y, wCenter.z],
        fov: useFov,
        dist,
        halfW,
        halfH,
        corners,
      };
    },

    /**
     * Build a ready-to-wire `portal.in(s)` or `portal.out(s)` callback bound to a 3D mesh/plane.
     * Supports both rectangular quads (`shape: "rect"`) and circular apertures (`shape: "circle"`),
     * stays flush against `[-1, 1]^2` at the seam endpoint, and guards against behind-camera flips.
     */
    bindPortal(
      target,
      {
        side = "in",
        rect = null,
        corners = null,
        center = null,
        normal = [0, 0, 1],
        up = [0, 1, 0],
        window: win = null,
        fade = null,
        ease: easeFn = ease.io3,
        shape = "rect",
        circle = null,
        circleCenter = [0.5, 0.5],
        rimColor = null,
        rimStrength = 0,
        shade = 1,
      } = {}
    ) {
      const FULL = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ];
      const isIn = side !== "out";
      const [w0, w1] = Array.isArray(win) ? win : isIn ? [0, 0.35] : [0.35, 1];
      const [f0, f1] = Array.isArray(fade) ? fade : isIn ? [0.45, 0.85] : [0.04, 0.38];
      const invR = (x, a, b) => clamp((x - a) / Math.max(1e-5, b - a), 0, 1);
      const sm = (x) => x * x * (3 - 2 * x);
      const vWorldPt = new THREE.Vector3();
      const vViewPt = new THREE.Vector3();
      const toCornerVecs = () => {
        if (Array.isArray(corners) && corners.length === 4) {
          return corners.map((pt) => (pt?.isVector3 ? pt.clone() : new THREE.Vector3(pt[0], pt[1], pt[2] ?? 0)));
        }
        return this.fitCameraToRect(target, { rect, center, normal, up }).corners;
      };
      const evalShade = (t) => {
        if (Array.isArray(shade) && shade.length === 2 && typeof shade[0] === "number" && typeof shade[1] === "number") {
          return shade[0] + (shade[1] - shade[0]) * t;
        }
        return shade;
      };
      const evalCircle = (raw, k) => {
        if (typeof circle === "function") return clamp(circle(raw, k), 0, 1);
        if (typeof circle === "number") return clamp(circle, 0, 1);
        if (shape === "circle") return clamp(isIn ? k : 1 - k, 0, 1);
        return 0;
      };

      return (s) => {
        const raw = clamp(isIn ? (s?.enter ?? 1) : (s?.exit ?? 0), 0, 1);
        if ((isIn && raw <= 0) || (!isIn && raw >= 1)) {
          return {
            c: FULL.map((p) => p.slice()),
            a: 1,
            shade: evalShade(0),
            circle: 0,
            circleCenter,
            rimColor,
            rimStrength,
          };
        }
        const k = clamp((typeof easeFn === "function" ? easeFn : ease.io3)(invR(raw, w0, w1)), 0, 1);
        const alpha = isIn ? 1 - sm(invR(raw, f0, f1)) : sm(invR(raw, f0, f1));

        cam.aspect = ctx.gfx.aspect || 16 / 9;
        cam.updateProjectionMatrix();
        cam.updateWorldMatrix(true, false);
        if (target?.isObject3D) target.updateWorldMatrix(true, false);

        const localPts = toCornerVecs();
        const projected = [];
        let behindCamera = false;
        const nearGuard = Math.max(1e-3, (cam.near || 0.1) * 0.5);
        for (let i = 0; i < 4; i++) {
          vWorldPt.copy(localPts[i]);
          if (target?.isObject3D) vWorldPt.applyMatrix4(target.matrixWorld);
          vViewPt.copy(vWorldPt).applyMatrix4(cam.matrixWorldInverse);
          if (-vViewPt.z <= nearGuard) {
            behindCamera = true;
            break;
          }
          vWorldPt.project(cam);
          if (!Number.isFinite(vWorldPt.x) || !Number.isFinite(vWorldPt.y) || vWorldPt.z > 1.0001) {
            behindCamera = true;
            break;
          }
          projected.push([vWorldPt.x, vWorldPt.y]);
        }

        const c = behindCamera
          ? FULL.map((p) => p.slice())
          : FULL.map((fp, i) => {
              const fromPt = isIn ? fp : projected[i];
              const toPt = isIn ? projected[i] : fp;
              return [fromPt[0] + (toPt[0] - fromPt[0]) * k, fromPt[1] + (toPt[1] - fromPt[1]) * k];
            });

        return {
          c,
          a: alpha,
          shade: evalShade(isIn ? k : 1 - k),
          circle: behindCamera ? 0 : evalCircle(raw, k),
          circleCenter,
          rimColor,
          rimStrength,
        };
      };
    },

    cameraBasis(camera = cam, targetUniforms = null) {
      camera.updateMatrixWorld(false);
      camera.getWorldDirection(tmpFw).normalize();
      tmpRt.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      tmpUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      const tanHalfFov = Math.tan(((camera.fov / Math.max(1e-4, camera.zoom)) * Math.PI) / 360);
      const aspect = camera.aspect || ctx.gfx.aspect || 16 / 9;
      if (targetUniforms) {
        if (targetUniforms.uFw?.value?.copy) targetUniforms.uFw.value.copy(tmpFw);
        if (targetUniforms.uRt?.value?.copy) targetUniforms.uRt.value.copy(tmpRt);
        if (targetUniforms.uUp?.value?.copy) targetUniforms.uUp.value.copy(tmpUp);
        if (targetUniforms.uTan) targetUniforms.uTan.value = tanHalfFov;
        if (targetUniforms.uAsp) targetUniforms.uAsp.value = aspect;
        if (targetUniforms.uCamPos?.value?.copy) targetUniforms.uCamPos.value.copy(camera.position);
      }
      return { forward: tmpFw, right: tmpRt, up: tmpUp, tanHalfFov, aspect };
    },

    projectBox(pts) {
      return projectRect(pts, cam, ctx.view);
    },

    render(
      out,
      s,
      {
        sky = null,
        bgPass = null,
        clearColor = null,
        clearAlpha = 1,
        post = {},
        prePost = null,
        shafts = null,
        forceDepth = false,
        onCustomDepth = null,
      } = {}
    ) {
      const resolvedAperture = post.aperture ?? (directorDof.active ? directorDof.aperture : 0);
      const resolvedFocusDist = post.focusDist ?? (directorDof.active ? directorDof.focusDist : 5.0);
      const resolvedMaxBlur = post.maxBlur ?? (directorDof.active ? directorDof.maxBlur : 0.0085);

      sharedUniforms.uCamPos.value.copy(cam.position);
      sharedUniforms.uTime.value = s?.t || 0;
      for (const d of ownedDusts) {
        d.uniforms.uH.value = ctx.gfx.H || 720;
        if (d._autoFocus) d.uniforms.uDustFocus.value = resolvedFocusDist;
      }
      if (shadowCfg && shadowCfg.auto && !shadowUpdatedThisRender) {
        stage.updateShadow({ onCustomDepth });
      }
      shadowUpdatedThisRender = false;

      const refractiveMeshes = [];
      scene.traverse((obj) => {
        if (obj.isMesh && obj.visible && obj.userData?.refractive === true) {
          refractiveMeshes.push(obj);
          obj.visible = false;
        }
      });

      const activeBg = sky || bgPass;
      if (activeBg) {
        if (activeBg._isSky) activeBg.render(rt, cam);
        else activeBg.render(rt);
        ctx.gfx.draw(scene, cam, rt, { clear: false, clearDepth: true });
      } else {
        ctx.gfx.draw(scene, cam, rt, {
          clear: true,
          clearDepth: true,
          color: clearColor,
          alpha: clearAlpha,
        });
      }

      if (refractiveMeshes.length > 0) {
        ensureRefractionTargets();
        ctx.gfx.copy(rt, rtBack);
        const bw = Math.max(1, rtBackBlurB.width || rtBack.width * 0.5);
        const bh = Math.max(1, rtBackBlurB.height || rtBack.height * 0.5);
        const rScale = Math.max(0.25, refractBlur);
        // Dual-radius separable Gaussian blur yields smooth deep multi-scatter frost (ice/firn/agar/wax) without banding
        backBlurPass.u.tA.value = rtBack.texture;
        backBlurPass.u.uDir.value.set((1.8 * rScale) / bw, 0);
        backBlurPass.render(rtBackBlurA);
        backBlurPass.u.tA.value = rtBackBlurA.texture;
        backBlurPass.u.uDir.value.set(0, (1.8 * rScale) / bh);
        backBlurPass.render(rtBackBlurB);
        backBlurPass.u.tA.value = rtBackBlurB.texture;
        backBlurPass.u.uDir.value.set((4.6 * rScale) / bw, 0);
        backBlurPass.render(rtBackBlurA);
        backBlurPass.u.tA.value = rtBackBlurA.texture;
        backBlurPass.u.uDir.value.set(0, (4.6 * rScale) / bh);
        backBlurPass.render(rtBackBlurB);

        sharedUniforms.uBackMap.value = rtBack.texture;
        sharedUniforms.uBackBlurMap.value = rtBackBlurB.texture;
        sharedUniforms.uHasBack.value = 1;
        sharedUniforms.uBackSize.value.set(rtBack.width, rtBack.height);

        const nonRefractiveHidden = [];
        scene.traverse((obj) => {
          if ((obj.isMesh || obj.isPoints || obj.isLine) && obj.visible && obj.userData?.refractive !== true) {
            nonRefractiveHidden.push(obj);
            obj.visible = false;
          }
        });
        for (const obj of refractiveMeshes) obj.visible = true;
        try {
          ctx.gfx.draw(scene, cam, rt, { clear: false, clearDepth: false });
        } finally {
          for (const obj of nonRefractiveHidden) obj.visible = true;
        }
      } else {
        sharedUniforms.uHasBack.value = 0;
      }

      let resolvedShafts = null;
      if (shafts && (shafts.strength ?? 0) > 1e-4) {
        const sDir = shafts.dir
          ? tmpVec.set(shafts.dir[0] ?? shafts.dir.x, shafts.dir[1] ?? shafts.dir.y, shafts.dir[2] ?? shafts.dir.z).normalize()
          : sharedUniforms.uSunDir.value;
        cam.getWorldDirection(tmpFw).normalize();
        const facing = Math.max(0, Math.min(1, tmpFw.dot(sDir) * 2.2));
        if (facing > 1e-3) {
          tmpSunW.copy(cam.position).addScaledVector(sDir, Math.max(10, cam.far * 0.5));
          tmpSunP.copy(tmpSunW).project(cam);
          resolvedShafts = {
            ...shafts,
            sunUv: [tmpSunP.x * 0.5 + 0.5, tmpSunP.y * 0.5 + 0.5],
            color: shafts.color ?? sharedUniforms.uSunCol.value,
            strength: shafts.strength * facing,
          };
        }
      }

      const activeVolumetrics = ownedVolumetrics.filter(
        (v) => !v._disposed && v.uniforms.uVolFade.value > 1e-4 && (v.uniforms.uVolDensity.value > 1e-5 || v.uniforms.uVolWinGlow.value > 1e-5)
      );

      const wantDepth = Boolean(
        depthTexture &&
          (forceDepth ||
            s?._wantDepth === true ||
            resolvedShafts !== null ||
            activeVolumetrics.length > 0 ||
            resolvedAperture > 1e-4 ||
            (post.ao ?? 0) > 1e-4)
      );
      let depthTex = null;
      if (wantDepth) {
        const dRt = ensureDepthTarget();
        const prevOverride = scene.overrideMaterial;
        const prevBg = scene.background;
        scene.overrideMaterial = depthMat;
        scene.background = null;
        const depthHidden = [];
        if (typeof onCustomDepth === "function") {
          scene.traverse((obj) => {
            if (obj.isMesh && obj.visible && obj.userData?.customDepth === true) {
              depthHidden.push(obj);
              obj.visible = false;
            }
          });
        }
        try {
          ctx.gfx.draw(scene, cam, dRt, { clear: true, clearDepth: true });
          if (typeof onCustomDepth === "function") {
            scene.overrideMaterial = prevOverride;
            for (const obj of depthHidden) obj.visible = true;
            depthHidden.length = 0;
            onCustomDepth(dRt, cam);
          }
        } finally {
          for (const obj of depthHidden) obj.visible = true;
          scene.overrideMaterial = prevOverride;
          scene.background = prevBg;
        }
        depthTex = dRt.depthTexture || null;
      }
      if (s && typeof s === "object") {
        s._depth = depthTex ? { texture: depthTex, near: cam.near, far: cam.far } : null;
      }

      if (activeVolumetrics.length > 0) {
        for (const vol of activeVolumetrics) {
          vol._render(rt, depthTex, cam);
        }
      }

      const postSrc = typeof prePost === "function" ? prePost(rt, depthTex) || rt : rt;
      ctx.gfx.post(postSrc, out, {
        depth: depthTex,
        camNear: cam.near,
        camFar: cam.far,
        camFov: cam.fov / Math.max(1e-4, cam.zoom),
        shafts: resolvedShafts,
        aa,
        time: s?.t || 0,
        aperture: resolvedAperture,
        focusDist: resolvedFocusDist,
        maxBlur: resolvedMaxBlur,
        ...post,
      });
    },

    /**
     * Half-resolution IGN-dithered 3D volumetric raymarch sampling the shared \`stageGobo()\`
     * light field (plus optional managed \`uShadowMap\` visibility for exact architectural occlusion)
     * and compositing additively onto \`stage.rt\` with a 5-tap rotated blur before \`gfx.post()\`.
     */
    volumetrics({
      boundsMin = [-5, 0, -4],
      boundsMax = [5, 4.5, 4],
      steps = 16,
      density = 0.022,
      noiseScale = 1.05,
      noiseSpeed = 0.06,
      color = 0xfff0d6,
      colorMixSun = 0.72,
      phasePower = 2.2,
      phaseFloor = 0.35,
      shadowTest = true,
      scale = 0.5,
      fade = 1.0,
      windowPlane = null,
      windowGlow = 0.0,
      windowColor = 0xfff0d4,
      blurRadius = 1.2,
      mode = "directional",
      origin = [0, 4, 0],
      dir = [0, -1, 0],
      coneAngle = 0.48,
      coneSoftness = 0.24,
      range = 10.0,
      maskGLSL = "",
      uniforms: customUniforms = {},
    } = {}) {
      let volRt = null;
      let marchPass = null;
      let applyPass = null;

      const uVolMin = { value: new THREE.Vector3(boundsMin[0] ?? -5, boundsMin[1] ?? 0, boundsMin[2] ?? -4) };
      const uVolMax = { value: new THREE.Vector3(boundsMax[0] ?? 5, boundsMax[1] ?? 4.5, boundsMax[2] ?? 4) };
      const uVolSteps = { value: Math.max(4, Math.min(32, Math.round(steps))) };
      const uVolDensity = { value: density };
      const uVolNoise = { value: new THREE.Vector2(noiseScale, noiseSpeed) };
      const uVolCol = { value: new THREE.Color().set(color) };
      const uVolMixSun = { value: colorMixSun };
      const uVolPhase = { value: new THREE.Vector2(phasePower, phaseFloor) };
      const uVolShadowTest = { value: shadowTest ? 1 : 0 };
      const uVolFade = { value: fade };
      const uVolWinPlane = {
        value: new THREE.Vector4(
          windowPlane?.[0] ?? 0,
          windowPlane?.[1] ?? 0,
          windowPlane?.[2] ?? 0,
          windowPlane?.[3] ?? 0
        ),
      };
      const uVolWinGlow = { value: windowGlow };
      const uVolWinCol = { value: new THREE.Color().set(windowColor) };
      const uVolBlur = { value: blurRadius };
      const uVolMode = { value: mode === "cone" ? 1 : 0 };
      const uVolOrigin = { value: new THREE.Vector3(origin[0] ?? 0, origin[1] ?? 4, origin[2] ?? 0) };
      const uVolConeDir = { value: new THREE.Vector3(dir[0] ?? 0, dir[1] ?? -1, dir[2] ?? 0).normalize() };
      const uVolConeParams = { value: new THREE.Vector3(Math.cos(coneAngle), Math.cos(Math.max(0.01, coneAngle - coneSoftness)), Math.max(0.25, range)) };
      const uVolTexSize = { value: new THREE.Vector2(640, 360) };
      const uNear = { value: cam.near };
      const uFar = { value: cam.far };
      const uHasDepth = { value: 0 };

      const extraVolUniforms = {};
      const extraVolDecls = [];
      for (const [k, raw] of Object.entries(customUniforms || {})) {
        const ref = raw && typeof raw === "object" && "value" in raw ? raw : { value: raw };
        extraVolUniforms[k] = ref;
        const re = new RegExp(`\\buniform\\b[^;]*\\b${k}\\b`);
        if (!re.test(maskGLSL || "")) {
          const v = ref.value;
          const glslT =
            v == null || v.isTexture
              ? "sampler2D"
              : v.isVector2 || (Array.isArray(v) && v.length === 2)
                ? "vec2"
                : v.isVector3 || v.isColor || (Array.isArray(v) && v.length === 3)
                  ? "vec3"
                  : v.isVector4 || (Array.isArray(v) && v.length === 4)
                    ? "vec4"
                    : v.isMatrix4
                      ? "mat4"
                      : "float";
          extraVolDecls.push(`uniform ${glslT} ${k};`);
        }
      }
      const hasCustomMask = typeof maskGLSL === "string" && maskGLSL.trim().length > 0;

      const ensureVolPasses = () => {
        if (volRt) return;
        const prevOwner = ctx.gfx.owner;
        ctx.gfx.owner = stageOwner;
        try {
          volRt = ctx.gfx.target({ depth: false, scale, samples: 0, type: THREE.HalfFloatType });
          marchPass = ctx.gfx.pass(
            `uniform vec3 uFw, uRt, uUp, uCamPos, uSunDir, uSunCol;
             uniform vec3 uVolMin, uVolMax, uVolCol, uVolWinCol, uVolOrigin, uVolConeDir, uVolConeParams;
             uniform vec2 uGoboOffset, uVolNoise, uVolPhase;
             uniform vec4 uGoboParams, uGoboRefPlane, uGoboOrganic, uVolWinPlane;
             uniform mat4 uShadowMatrix;
             uniform sampler2D uShadowMap, tDepth;
             uniform float uTan, uAsp, uNear, uFar, uHasDepth, uHasShadow, uGoboType, uVolMode;
             uniform float uVolSteps, uVolDensity, uVolMixSun, uVolShadowTest, uVolWinGlow;
             ${extraVolDecls.join("\n")}
             ${STAGE_GOBO_GLSL}
             float _volShadow(vec3 wp) {
               if (uVolShadowTest < 0.5 || uHasShadow < 0.5) return 1.0;
               vec4 sc = uShadowMatrix * vec4(wp, 1.0);
               vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
               if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z >= 0.999) {
                 return 0.0;
               }
               float dv = textureLod(uShadowMap, proj.xy, 0.0).r;
               return proj.z - 0.0012 <= dv ? 1.0 : 0.0;
             }
             ${hasCustomMask ? maskGLSL : ""}
             void main() {
               vec2 ndc = vUv * 2.0 - 1.0;
               vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
               vec3 invRd = 1.0 / mix(rd, vec3(1e-5), lessThan(abs(rd), vec3(1e-5)));
               vec3 tA = (uVolMin - uCamPos) * invRd;
               vec3 tB = (uVolMax - uCamPos) * invRd;
               vec3 tLo = min(tA, tB);
               vec3 tHi = max(tA, tB);
               float t0 = max(max(tLo.x, tLo.y), max(tLo.z, uNear));
               float t1 = min(min(tHi.x, tHi.y), tHi.z);
               if (uHasDepth > 0.5) {
                 float rawD = textureLod(tDepth, vUv, 0.0).r;
                 if (rawD < 0.99995) {
                   float ndcZ = rawD * 2.0 - 1.0;
                   float viewZ = (2.0 * uNear * uFar) / max(uFar + uNear - ndcZ * (uFar - uNear), 1e-4);
                   float rayZ = viewZ / max(dot(rd, uFw), 0.12);
                   t1 = min(t1, rayZ);
                 }
               }
               if (t1 <= t0 + 1e-3) {
                 o = vec4(0.0, 0.0, 0.0, 1.0);
                 return;
               }
               vec3 Ln = normalize(uSunDir);
               vec3 cDir = normalize(uVolConeDir);
               vec3 beamCol = mix(uVolCol, uSunCol, clamp(uVolMixSun, 0.0, 1.0));
               float jit = _smIgn(gl_FragCoord.xy + mod(floor(uTime * 60.0), 64.0) * vec2(5.588238, 3.17));
               int nSteps = int(clamp(uVolSteps, 4.0, 32.0));
               float invN = 1.0 / float(nSteps);
               float wnLen = length(uVolWinPlane.xyz);
               vec3 wn = wnLen > 1e-3 ? uVolWinPlane.xyz / wnLen : vec3(0.0);
               float wd = wnLen > 1e-3 ? uVolWinPlane.w / wnLen : 0.0;
               float wDenom = wnLen > 1e-3 ? dot(Ln, wn) : 0.0;
               vec3 acc = vec3(0.0);
               for (int i = 0; i < 32; i++) {
                 if (i >= nSteps) break;
                 float f0 = (float(i) + jit) * invN;
                 float f1 = (float(i + 1) + jit) * invN;
                 float s0 = mix(f0, f0 * f0, 0.42);
                 float s1 = mix(f1, f1 * f1, 0.42);
                 float tm = t0 + (t1 - t0) * 0.5 * (s0 + s1);
                 float dt = (t1 - t0) * (s1 - s0);
                 vec3 p = uCamPos + rd * tm;
                 vec3 lightDir = Ln;
                 float vis = _volShadow(p);
                 float lit = 0.0;
                 if (uVolMode > 0.5) {
                   vec3 fromOrig = p - uVolOrigin;
                   float dOrig = length(fromOrig);
                   vec3 toP = fromOrig / max(dOrig, 1e-4);
                   lightDir = -toP;
                   float ang = smoothstep(uVolConeParams.x, max(uVolConeParams.y, uVolConeParams.x + 1e-4), dot(toP, cDir));
                   float fall = smoothstep(uVolConeParams.z, 0.0, dOrig) / (1.0 + dOrig * dOrig * 0.18);
                   lit = vis * ang * fall * (uGoboType > 0.5 ? stageGobo(p - uVolOrigin, -cDir) : 1.0);
                 } else {
                   lit = vis > 0.001 ? vis * stageGobo(p, Ln) : 0.0;
                 }
                 ${hasCustomMask ? "if (lit > 0.001) lit *= clamp(volMask(p, lightDir), 0.0, 2.0);" : ""}
                 if (lit > 0.001 && uVolDensity > 1e-5) {
                   float mu = dot(rd, lightDir);
                   float ph = uVolPhase.y + (1.0 - uVolPhase.y) * pow(max(0.5 + 0.5 * mu, 0.0), uVolPhase.x);
                   vec3 fp = p * uVolNoise.x + vec3(-uTime * uVolNoise.y * 0.85, uTime * uVolNoise.y * 0.42, uTime * uVolNoise.y * 0.31);
                   float nA = _smNoise(fp.xy + fp.z * 0.73);
                   float nB = _smNoise(fp.xz * 1.85 - fp.y * 0.61 + vec2(4.1, 2.3));
                   float den = 0.68 + 0.56 * (nA * 0.62 + nB * 0.38);
                   float nearFade = smoothstep(uNear + 0.15, uNear + 1.05, tm);
                   acc += beamCol * (lit * den * ph * uVolDensity * nearFade * dt);
                 }
                 if (uVolWinGlow > 1e-5 && vis > 0.001 && wnLen > 1e-3 && abs(wDenom) > 1e-3) {
                   float distWin = max((wd - dot(p, wn)) / wDenom, 0.0);
                   acc += uVolWinCol * (uVolWinGlow * 0.045 / (1.0 + distWin * distWin * 0.42)) * dt;
                 }
               }
               o = vec4(max(acc, vec3(0.0)), 1.0);
             }`,
            {
              uTime: sharedUniforms.uTime,
              uFw: new THREE.Vector3(0, 0, -1),
              uRt: new THREE.Vector3(1, 0, 0),
              uUp: new THREE.Vector3(0, 1, 0),
              uCamPos: new THREE.Vector3(0, 1.5, 6),
              uTan: 0.3,
              uAsp: 16 / 9,
              uNear,
              uFar,
              uHasDepth,
              tDepth: getFallbackWhiteTex(),
              uSunDir: sharedUniforms.uSunDir,
              uSunCol: sharedUniforms.uSunCol,
              uShadowMap: sharedUniforms.uShadowMap,
              uShadowMatrix: sharedUniforms.uShadowMatrix,
              uHasShadow: sharedUniforms.uHasShadow,
              uGoboType: sharedUniforms.uGoboType,
              uGoboParams: sharedUniforms.uGoboParams,
              uGoboOffset: sharedUniforms.uGoboOffset,
              uGoboRefPlane: sharedUniforms.uGoboRefPlane,
              uGoboOrganic: sharedUniforms.uGoboOrganic,
              uVolMin,
              uVolMax,
              uVolSteps,
              uVolDensity,
              uVolNoise,
              uVolCol,
              uVolMixSun,
              uVolPhase,
              uVolShadowTest,
              uVolWinPlane,
              uVolWinGlow,
              uVolWinCol,
              uVolMode,
              uVolOrigin,
              uVolConeDir,
              uVolConeParams,
              ...extraVolUniforms,
            }
          );
          applyPass = ctx.gfx.pass(
            `uniform sampler2D tVol;
             uniform vec2 uVolTexSize;
             uniform float uVolFade, uVolBlur;
             void main() {
               vec2 px = (uVolBlur / max(uVolTexSize, vec2(1.0)));
               vec3 c = texture(tVol, vUv).rgb * 0.28;
               c += texture(tVol, clamp(vUv + vec2(1.0, 0.333) * px, 0.001, 0.999)).rgb * 0.18;
               c += texture(tVol, clamp(vUv - vec2(1.0, 0.333) * px, 0.001, 0.999)).rgb * 0.18;
               c += texture(tVol, clamp(vUv + vec2(-0.333, 1.0) * px, 0.001, 0.999)).rgb * 0.18;
               c += texture(tVol, clamp(vUv - vec2(-0.333, 1.0) * px, 0.001, 0.999)).rgb * 0.18;
               o = vec4(max(c * uVolFade, vec3(0.0)), 1.0);
             }`,
            {
              tVol: volRt.texture,
              uVolTexSize,
              uVolFade,
              uVolBlur,
            },
            { blending: THREE.AdditiveBlending, transparent: true }
          );
        } finally {
          ctx.gfx.owner = prevOwner;
        }
      };

      const uniforms = {
        uVolMin,
        uVolMax,
        uVolSteps,
        uVolDensity,
        uVolNoise,
        uVolCol,
        uVolMixSun,
        uVolPhase,
        uVolShadowTest,
        uVolFade,
        uVolWinPlane,
        uVolWinGlow,
        uVolWinCol,
        uVolBlur,
        uVolMode,
        uVolOrigin,
        uVolConeDir,
        uVolConeParams,
        ...extraVolUniforms,
      };

      const handle = {
        _disposed: false,
        uniforms,
        get rt() {
          return volRt;
        },
        get marchPass() {
          return marchPass;
        },
        get applyPass() {
          return applyPass;
        },
        _render(targetRt, depthTex, activeCam) {
          ensureVolPasses();
          stage.cameraBasis(activeCam, marchPass.u);
          uNear.value = activeCam.near;
          uFar.value = activeCam.far;
          marchPass.u.tDepth.value = depthTex || getFallbackWhiteTex();
          uHasDepth.value = depthTex ? 1 : 0;
          marchPass.render(volRt, false);
          applyPass.u.tVol.value = volRt.texture;
          uVolTexSize.value.set(volRt.width || 640, volRt.height || 360);
          applyPass.render(targetRt, false);
        },
        set(next = {}) {
          if (Array.isArray(next.boundsMin)) uVolMin.value.set(next.boundsMin[0] ?? 0, next.boundsMin[1] ?? 0, next.boundsMin[2] ?? 0);
          if (Array.isArray(next.boundsMax)) uVolMax.value.set(next.boundsMax[0] ?? 0, next.boundsMax[1] ?? 0, next.boundsMax[2] ?? 0);
          if (typeof next.steps === "number") uVolSteps.value = Math.max(4, Math.min(32, Math.round(next.steps)));
          if (typeof next.density === "number") uVolDensity.value = next.density;
          if (typeof next.noiseScale === "number") uVolNoise.value.x = next.noiseScale;
          if (typeof next.noiseSpeed === "number") uVolNoise.value.y = next.noiseSpeed;
          if (next.color != null) setColorOrVec(uVolCol.value, next.color);
          if (typeof next.colorMixSun === "number") uVolMixSun.value = next.colorMixSun;
          if (typeof next.phasePower === "number") uVolPhase.value.x = next.phasePower;
          if (typeof next.phaseFloor === "number") uVolPhase.value.y = next.phaseFloor;
          if (typeof next.shadowTest === "boolean") uVolShadowTest.value = next.shadowTest ? 1 : 0;
          if (typeof next.fade === "number") uVolFade.value = next.fade;
          if (Array.isArray(next.windowPlane)) {
            uVolWinPlane.value.set(
              next.windowPlane[0] ?? 0,
              next.windowPlane[1] ?? 0,
              next.windowPlane[2] ?? 0,
              next.windowPlane[3] ?? 0
            );
          }
          if (typeof next.windowGlow === "number") uVolWinGlow.value = next.windowGlow;
          if (next.windowColor != null) setColorOrVec(uVolWinCol.value, next.windowColor);
          if (typeof next.blurRadius === "number") uVolBlur.value = next.blurRadius;
          if (next.mode === "cone" || next.mode === "directional") uVolMode.value = next.mode === "cone" ? 1 : 0;
          if (Array.isArray(next.origin)) uVolOrigin.value.set(next.origin[0] ?? 0, next.origin[1] ?? 0, next.origin[2] ?? 0);
          if (Array.isArray(next.dir)) uVolConeDir.value.set(next.dir[0] ?? 0, next.dir[1] ?? -1, next.dir[2] ?? 0).normalize();
          if (typeof next.coneAngle === "number" || typeof next.coneSoftness === "number") {
            const ang = typeof next.coneAngle === "number" ? next.coneAngle : Math.acos(Math.max(-1, Math.min(1, uVolConeParams.value.x)));
            const soft = typeof next.coneSoftness === "number" ? next.coneSoftness : Math.max(0.01, ang - Math.acos(Math.max(-1, Math.min(1, uVolConeParams.value.y))));
            uVolConeParams.value.x = Math.cos(ang);
            uVolConeParams.value.y = Math.cos(Math.max(0.01, ang - soft));
          }
          if (typeof next.range === "number") uVolConeParams.value.z = Math.max(0.25, next.range);
          return handle;
        },
        setFade(v) {
          uVolFade.value = v;
          return handle;
        },
        dispose() {
          if (handle._disposed) return;
          handle._disposed = true;
          if (volRt) {
            ctx.gfx.free(volRt);
            volRt = null;
          }
          if (marchPass) {
            marchPass.dispose();
            marchPass = null;
          }
          if (applyPass) {
            applyPass.dispose();
            applyPass = null;
          }
        },
      };
      ownedVolumetrics.push(handle);
      return handle;
    },

    dust({
      count = 260,
      bounds = [9, 4.2, 7],
      center = [0, 1.8, 0],
      size = 0.042,
      color = 0xffebd0,
      opacity = 0.42,
      drift = 0.22,
      seed = 4096,
      goboLit = false,
      shadowTest = goboLit,
      shadowFloor = 0.03,
      cocStrength = goboLit ? 4.2 : 0,
      focusDist = 0,
      maxPointPx = 26,
      energyBoost = 2.4,
    } = {}) {
      const rand = seededRandom(seed);
      const positions = new Float32Array(count * 3);
      const seeds = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = center[0] + (rand() - 0.5) * bounds[0];
        positions[i * 3 + 1] = center[1] + (rand() - 0.5) * bounds[1];
        positions[i * 3 + 2] = center[2] + (rand() - 0.5) * bounds[2];
        seeds[i * 4] = rand() * Math.PI * 2;
        seeds[i * 4 + 1] = 0.55 + rand() * 0.9;
        seeds[i * 4 + 2] = 0.5 + rand() * 1.1;
        seeds[i * 4 + 3] = 0.35 + rand() * 0.65;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
      const uCol = { value: new THREE.Color().set(color) };
      const uOpacity = { value: opacity };
      const uSize = { value: size };
      const uDrift = { value: drift };
      const uH = { value: ctx.gfx.H || 720 };
      const uGoboLit = { value: goboLit ? 1 : 0 };
      const uShadowTest = { value: shadowTest ? 1 : 0 };
      const uShadowFloor = { value: shadowFloor };
      const uCocStrength = { value: cocStrength };
      const uDustFocus = { value: focusDist > 0 ? focusDist : directorDof.focusDist };
      const uMaxPointPx = { value: maxPointPx };
      const uEnergyBoost = { value: energyBoost };
      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: sharedUniforms.uTime,
          uSunDir: sharedUniforms.uSunDir,
          uSunCol: sharedUniforms.uSunCol,
          uCamPos: sharedUniforms.uCamPos,
          uGoboType: sharedUniforms.uGoboType,
          uGoboParams: sharedUniforms.uGoboParams,
          uGoboOffset: sharedUniforms.uGoboOffset,
          uGoboRefPlane: sharedUniforms.uGoboRefPlane,
          uGoboOrganic: sharedUniforms.uGoboOrganic,
          uShadowMap: sharedUniforms.uShadowMap,
          uShadowMatrix: sharedUniforms.uShadowMatrix,
          uHasShadow: sharedUniforms.uHasShadow,
          uCol,
          uOpacity,
          uSize,
          uDrift,
          uH,
          uGoboLit,
          uShadowTest,
          uShadowFloor,
          uCocStrength,
          uDustFocus,
          uMaxPointPx,
          uEnergyBoost,
        },
        vertexShader: `precision highp float;
        in vec3 position;
        in vec4 aSeed;
        uniform mat4 modelViewMatrix, projectionMatrix, uShadowMatrix;
        uniform sampler2D uShadowMap;
        uniform vec3 uSunDir;
        uniform vec2 uGoboOffset;
        uniform vec4 uGoboParams, uGoboRefPlane, uGoboOrganic;
        uniform float uTime, uSize, uDrift, uH, uGoboType, uHasShadow;
        uniform float uGoboLit, uShadowTest, uShadowFloor, uCocStrength, uDustFocus, uMaxPointPx, uEnergyBoost;
        out vec4 vSeed;
        out vec3 vWorld;
        out float vLit;
        out float vEnergy;
        ${STAGE_GOBO_GLSL}
        void main() {
          float t = uTime * aSeed.y * uDrift + aSeed.x;
          vec3 p = position + vec3(
            sin(t * 0.71 + position.y * 1.2) * 0.18,
            cos(t * 0.53 + position.x * 1.1) * 0.14 + uTime * aSeed.y * 0.03 * uDrift,
            sin(t * 0.63 + position.z * 0.9) * 0.16
          );
          vWorld = p;
          vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = max(0.22, -mv.z);
          float basePx = (uSize * aSeed.z * uH) / max(0.4, d);
          float coc = uCocStrength > 1e-4 ? abs(1.0 / d - 1.0 / max(uDustFocus, 0.25)) * uCocStrength + 1.0 : 1.0;
          float sz = clamp(max(basePx * coc, uCocStrength > 1e-4 ? 1.0 : 1.5), 1.0, uMaxPointPx);
          vEnergy = uCocStrength > 1e-4
            ? min(1.0, (basePx * basePx) / max(sz * sz, 1e-3) * uEnergyBoost + 0.015) * smoothstep(0.18, 0.55, d)
            : 1.0;
          float lit = 1.0;
          if (uGoboLit > 0.5) {
            float g = stageGobo(p, uSunDir);
            float sh = 1.0;
            if (uShadowTest > 0.5 && uHasShadow > 0.5) {
              vec4 sc = uShadowMatrix * vec4(p, 1.0);
              vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
              if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z >= 0.999) {
                sh = 0.0;
              } else {
                float dv = textureLod(uShadowMap, proj.xy, 0.0).r;
                sh = proj.z - 0.0012 <= dv ? 1.0 : 0.0;
              }
            }
            lit = g * sh + uShadowFloor;
          }
          vLit = lit;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = sz;
        }`,
        fragmentShader: `precision highp float;
        in vec4 vSeed;
        in vec3 vWorld;
        in float vLit;
        in float vEnergy;
        uniform vec3 uCamPos, uSunDir, uSunCol, uCol;
        uniform float uOpacity, uTime, uCocStrength;
        out vec4 o;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 > 1.0) discard;
          float softBokeh = uCocStrength > 1e-4 ? smoothstep(1.0, 0.45, sqrt(r2)) : pow(1.0 - r2, 1.85);
          vec3 V = normalize(vWorld - uCamPos);
          float mie = pow(max(dot(V, normalize(uSunDir)), 0.0), 4.0) * 1.65 + 0.35;
          float twinkle = 0.65 + 0.35 * sin(uTime * 1.6 * vSeed.y + vSeed.x * 3.0);
          vec3 tint = mix(uCol, uSunCol, 0.42);
          float a = softBokeh * uOpacity * vSeed.w * twinkle * clamp(mie * 0.65, 0.28, 1.45) * vLit * vEnergy;
          o = uCocStrength > 1e-4 ? vec4(tint * a * 1.5, 1.0) : vec4(tint * a * 1.45, a);
        }`,
      });
      const points = new THREE.Points(geo, mat);
      points.userData.noShadow = true;
      points.frustumCulled = false;
      scene.add(points);
      const handle = {
        _autoFocus: focusDist <= 0,
        points,
        uniforms: mat.uniforms,
        setOpacity(v) {
          uOpacity.value = v;
        },
        setColor(c) {
          setColorOrVec(uCol.value, c);
        },
        setFocus(d) {
          handle._autoFocus = !(d > 0);
          if (d > 0) uDustFocus.value = d;
        },
        dispose() {
          scene.remove(points);
          geo.dispose();
          mat.dispose();
        },
      };
      ownedDusts.push(handle);
      return handle;
    },

    /**
     * Composable Rayleigh/Mie sky & drifting volumetric clouds synced with \`uSunDir\`, \`uTime\`,
     * main camera, and planar mirror reflections (\`refl.render(hide, sky)\`).
     */
    sky({
      zenith = 0x4b7cb8,
      horizon = 0xe8e2d5,
      sunColor = 0xfff0d4,
      ground = 0xc9c1b4,
      sunIntensity = 1.25,
      clouds = true,
      cloudCoverage = 0.44,
      cloudHeight = 42,
      cloudSpeed = 1.0,
      gain = 1.0,
    } = {}) {
      const prevOwner = ctx.gfx.owner;
      ctx.gfx.owner = stageOwner;
      let pass = null;
      try {
        pass = ctx.gfx.pass(
          GLSL_ATMOS +
            `
            uniform vec3 uFw, uRt, uUp, uSunDir, uZenith, uHoriz, uSunColSky, uGroundSky, uCamPos;
            uniform float uTan, uAsp, uCloudsOn, uCloudCov, uCloudH, uCloudSpd, uSunInt, uStageTime, uSkyGain;
            void main() {
              vec2 ndc = vUv * 2.0 - 1.0;
              vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
              vec3 dUp = vec3(rd.x, max(rd.y, 0.001), rd.z);
              vec3 col = skyRadiance(dUp, uSunDir, uZenith, uHoriz, uSunColSky * uSunInt);
              if (uCloudsOn > 0.5 && rd.y > 0.012) {
                vec4 cl = cloudLayer(vec3(uCamPos.x, 0.0, uCamPos.z), dUp, uSunDir, uCloudH, uStageTime * uCloudSpd, uCloudCov);
                col = mix(col, cl.rgb, cl.a);
              }
              if (rd.y < 0.0) {
                col = mix(uHoriz, uGroundSky, smoothstep(0.0, -0.35, rd.y));
              }
              o = vec4(max(col * uSkyGain, vec3(0.0)), 1.0);
            }`,
          {
            uFw: new THREE.Vector3(0, 0, -1),
            uRt: new THREE.Vector3(1, 0, 0),
            uUp: new THREE.Vector3(0, 1, 0),
            uCamPos: new THREE.Vector3(0, 1.5, 6),
            uTan: 0.3,
            uAsp: 16 / 9,
            uSunDir: sharedUniforms.uSunDir,
            uStageTime: sharedUniforms.uTime,
            uZenith: new THREE.Color().set(zenith),
            uHoriz: new THREE.Color().set(horizon),
            uSunColSky: new THREE.Color().set(sunColor),
            uGroundSky: new THREE.Color().set(ground),
            uSunInt: sunIntensity,
            uCloudsOn: clouds ? 1 : 0,
            uCloudCov: cloudCoverage,
            uCloudH: cloudHeight,
            uCloudSpd: cloudSpeed,
            uSkyGain: gain,
          }
        );
      } finally {
        ctx.gfx.owner = prevOwner;
      }
      const handle = {
        _isSky: true,
        pass,
        u: pass.u,
        render(targetRt, activeCam = cam) {
          stage.cameraBasis(activeCam, pass.u);
          pass.render(targetRt);
          return handle;
        },
        set(next = {}) {
          if (next.zenith != null) setColorOrVec(pass.u.uZenith.value, next.zenith);
          if (next.horizon != null) setColorOrVec(pass.u.uHoriz.value, next.horizon);
          if (next.sunColor != null) setColorOrVec(pass.u.uSunColSky.value, next.sunColor);
          if (next.ground != null) setColorOrVec(pass.u.uGroundSky.value, next.ground);
          if (typeof next.sunIntensity === "number") pass.u.uSunInt.value = next.sunIntensity;
          if (typeof next.clouds === "boolean") pass.u.uCloudsOn.value = next.clouds ? 1 : 0;
          if (typeof next.cloudCoverage === "number") pass.u.uCloudCov.value = next.cloudCoverage;
          if (typeof next.cloudHeight === "number") pass.u.uCloudH.value = next.cloudHeight;
          if (typeof next.cloudSpeed === "number") pass.u.uCloudSpd.value = next.cloudSpeed;
          if (typeof next.gain === "number") pass.u.uSkyGain.value = next.gain;
          return handle;
        },
        dispose() {
          pass.dispose();
        },
      };
      ownedSkies.push(handle);
      return handle;
    },

    /**
     * Declarative beat-aware cinema camera rig with Catmull-Rom spline arcs, logarithmic scale pulls,
     * FOV & roll choreography, handheld inertia, and automatic DoF forwarding into \`stage.render()\`.
     */
    director(shots = [], { beats = null, spline = true, hand = null, enter = null, exit = null } = {}) {
      let lastState = null;
      return {
        get state() {
          return lastState;
        },
        update(
          s,
          { shake = null, offsetPos = null, offsetTarget = null, focusOverride = null, apertureOverride = null } = {}
        ) {
          const st = evalDirector(s, shots, { beats, spline, enter, exit });
          const hf = hand ? handFloat(s?.t || 0, hand) : { x: 0, y: 0, rot: 0 };
          const px = st.pos[0] + hf.x + (shake?.x || 0) + (offsetPos?.[0] || 0);
          const py = st.pos[1] + hf.y + (shake?.y || 0) + (offsetPos?.[1] || 0);
          const pz = st.pos[2] + (offsetPos?.[2] || 0);
          const tx = st.target[0] + (offsetTarget?.[0] || 0);
          const ty = st.target[1] + (offsetTarget?.[1] || 0);
          const tz = st.target[2] + (offsetTarget?.[2] || 0);

          cam.aspect = ctx.gfx.aspect || 16 / 9;
          cam.fov = st.fov;
          cam.position.set(px, py, pz);
          cam.lookAt(tx, ty, tz);
          const totalRoll = st.roll + (hf.rot || 0) + (shake?.rot || 0);
          if (Math.abs(totalRoll) > 1e-5) cam.rotateZ(totalRoll);
          cam.updateProjectionMatrix();
          cam.updateMatrixWorld(true);
          sharedUniforms.uCamPos.value.copy(cam.position);

          const fx = focusOverride ? focusOverride[0] : st.focus[0];
          const fy = focusOverride ? focusOverride[1] : st.focus[1];
          const fz = focusOverride ? focusOverride[2] : st.focus[2];
          directorDof.active = true;
          directorDof.aperture = typeof apertureOverride === "number" ? apertureOverride : st.aperture;
          directorDof.focusDist = Math.max(0.25, Math.hypot(px - fx, py - fy, pz - fz));
          directorDof.maxBlur = st.maxBlur;
          lastState = {
            ...st,
            pos: [px, py, pz],
            target: [tx, ty, tz],
            roll: totalRoll,
            aperture: directorDof.aperture,
            focusDist: directorDof.focusDist,
          };
          return lastState;
        },
      };
    },

    /**
     * Attach a \`ctx.text()\` block physically inside the stage with live lighting, gobo, shadow, and fog.
     */
    worldText(block, { scale = 0.008, pos = [0, 0, 0], rot = [0, 0, 0], ...opts } = {}) {
      const group = typeof block.inStage === "function" ? block.inStage(stage, scale, opts) : block.in3D(scale, opts);
      group.position.set(pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
      group.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0);
      scene.add(group);
      return { group, block };
    },

    dispose() {
      ctx.gfx.free(rt);
      if (rtDepth) ctx.gfx.free(rtDepth);
      if (depthMat) depthMat.dispose();
      if (rtShadow) ctx.gfx.free(rtShadow);
      if (shadowDepthMat) shadowDepthMat.dispose();
      if (rtBack) ctx.gfx.free(rtBack);
      if (rtBackBlurA) ctx.gfx.free(rtBackBlurA);
      if (rtBackBlurB) ctx.gfx.free(rtBackBlurB);
      if (backBlurPass) backBlurPass.dispose();
      if (envRT) envRT.dispose();
      for (const m of ownedMaterials) m.dispose();
      for (const r of ownedReflections) r.dispose();
      for (const d of ownedDusts) d.dispose();
      for (const sk of ownedSkies) sk.dispose();
      for (const vol of ownedVolumetrics) vol.dispose();
      keyLight.shadow?.map?.dispose();
    },
  };

  return stage;
}
