/**
 * First-class 3D Cinema Stage (`ctx.stage(opts)`):
 * - Decoupled HDR 4x hardware MSAA color target + lazy non-MSAA linear depth target (DoF, SSAO, depth transitions)
 * - Managed orthographic soft shadow pass (`shadow: { size, extent, dir, target, dist, bias, radius }`)
 *   automatically synced to `stage.sharedUniforms` for both custom GLSL and `stage.material()`
 * - Unified GLSL 300 es physical material factory (`stage.material(hooks, opts)`) with metallic-roughness GGX,
 *   analytic horizon/sky/ground specular reflection response, Vogel-disk PCF soft shadows, backlit SSS, and haze
 * - Lazy planar reflection helper (`stage.reflection({ planeY, scale })`) for water, glass, and mirror planes
 * - Procedural offline PMREM Studio IBL presets ("darkfield" | "studio" | "gallery" | "warm" | "void")
 */

import * as THREE from "three";
import { projectRect } from "./primitives.js";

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
  float alpha;
};

float _smHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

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
  return mix(skyGrad + sunLobe, mix(uGroundCol, uSkyCol, elev), rough * 0.48);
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

  float sh = stageShadow(shadowCoord, ndl);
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

  // Hemisphere diffuse irradiance + warm anti-sun ground bounce
  float hemi = N.y * 0.5 + 0.5;
  float oppSun = clamp(dot(N, -normalize(vec3(L.x, 0.01, L.z))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 irrad = mix(uGroundCol * (0.76 + 0.42 * oppSun), uSkyCol, hemi);
  vec3 diffAmb = s.albedo * (1.0 - metal) * irrad * s.ao;

  // Analytic environment specular reflection with roughness-damped Schlick Fresnel
  vec3 R = reflect(-V, N);
  vec3 Fenv = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
  float specOcc = clamp(pow(ndv + s.ao, exp2(-16.0 * rough - 1.0)) - 1.0 + s.ao, 0.0, 1.0);
  vec3 specAmb = _smEnvRadiance(R, rough) * Fenv * specOcc;

  // Subtle opposing rim sheen
  float rimMask = pow(1.0 - ndv, 3.6) * clamp(dot(N, -L) * 0.5 + 0.55, 0.0, 1.0);
  vec3 rim = uRimCol * rimMask * (1.0 - rough * 0.65) * s.ao * 0.32;

  // Backlit subsurface scattering
  vec3 trans = vec3(0.0);
  if (s.sss > 1e-4) {
    float backLobe = pow(clamp(dot(V, -normalize(L + N * 0.35)), 0.0, 1.0), 3.0);
    float wrapBack = clamp((dot(-N, L) + 0.45) / 1.45, 0.0, 1.0);
    trans = s.sssCol * s.sss * (backLobe * 0.72 + wrapBack * 0.28) * uSunCol;
  }

  vec3 col = max(diffDirect + specDirect + diffAmb + specAmb + rim + trans + s.emissive, vec3(0.0));
  if (uFogDensity > 1e-5) {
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
    float mu = max(dot(rd, L), 0.0);
    vec3 mieCol = uHasFogSun > 0.5 ? uFogSunCol : uSunCol * 0.55;
    vec3 fogCol = mix(uFogCol, mieCol, pow(mu, max(uFogSunExp, 1.0)) * uFogSunStrength);
    col = mix(col, fogCol, fogAmt);
  }
  return col;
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

  const initSunDir = new THREE.Vector3(...(shadowCfg?.dir || keyPos)).normalize();
  const initSunCol = new THREE.Color().set(keyColor).multiplyScalar(keyIntensity);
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
  if (ibl && ibl !== "void" && ctx.gfx.r) {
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
        setColorOrVec(sharedUniforms.uSunCol.value, color);
        if (typeof intensity === "number") sharedUniforms.uSunCol.value.multiplyScalar(intensity);
        keyLight.color.copy(sharedUniforms.uSunCol.value);
      } else if (typeof intensity === "number") {
        keyLight.intensity = intensity;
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

      const hidden = [];
      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.visible) return;
        const skip =
          obj.userData?.noShadow === true ||
          (obj.material?.transparent === true && obj.userData?.castShadow !== true);
        if (skip) {
          hidden.push(obj);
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
          onCustomDepth(sRt, shadowCam);
        }
      } finally {
        scene.overrideMaterial = prevOverride;
        scene.background = prevBg;
        for (const obj of hidden) obj.visible = true;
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

      const vert = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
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
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

      const frag = `precision highp float;
precision highp sampler2D;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec4 vShadowCoord;
${varyings ? varyings.replace(/\bout\b/g, "in") : ""}
uniform vec3 uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol;
uniform sampler2D uShadowMap;
uniform float uShadowBias, uShadowRadius, uHasShadow;
uniform vec3 uFogCol, uFogSunCol, uCamPos;
uniform float uFogDensity, uFogHeight, uFogBase, uHasFogSun, uFogSunExp, uFogSunStrength, uSpecularAA, uTime;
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
  s.ao = 1.0;
  s.sss = 0.0;
  s.sssCol = vec3(1.0);
  s.alpha = 1.0;
  ${surface}
  vec3 lit = stageShade(s, vWorld, vNormal, vShadowCoord);
  o = vec4(lit, s.alpha);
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
          sharedUniforms.uCamPos.value.copy(reflCam.position);
          try {
            if (typeof bgPass === "function") {
              bgPass(reflRt, reflCam);
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: false, clearDepth: true });
            } else if (bgPass) {
              if (bgPass.u?.uCamPos) bgPass.u.uCamPos.value.copy(reflCam.position);
              bgPass.render(reflRt);
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: false, clearDepth: true });
            } else {
              ctx.gfx.draw(scene, reflCam, reflRt, { clear: true, clearDepth: true });
            }
          } finally {
            sharedUniforms.uCamPos.value.copy(savedCamPos);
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

    render(out, s, { bgPass = null, post = {}, prePost = null, shafts = null, forceDepth = false, onCustomDepth = null } = {}) {
      sharedUniforms.uCamPos.value.copy(cam.position);
      sharedUniforms.uTime.value = s?.t || 0;
      if (shadowCfg && shadowCfg.auto && !shadowUpdatedThisRender) {
        stage.updateShadow({ onCustomDepth });
      }
      shadowUpdatedThisRender = false;

      if (bgPass) {
        bgPass.render(rt);
        ctx.gfx.draw(scene, cam, rt, { clear: false, clearDepth: true });
      } else {
        ctx.gfx.draw(scene, cam, rt, { clear: true, clearDepth: true });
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

      const wantDepth = Boolean(
        depthTexture &&
          (forceDepth ||
            s?._wantDepth === true ||
            resolvedShafts !== null ||
            (post.aperture ?? 0) > 1e-4 ||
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

      const postSrc = typeof prePost === "function" ? prePost(rt, depthTex) || rt : rt;
      ctx.gfx.post(postSrc, out, {
        depth: depthTex,
        camNear: cam.near,
        camFar: cam.far,
        camFov: cam.fov / Math.max(1e-4, cam.zoom),
        shafts: resolvedShafts,
        aa,
        time: s?.t || 0,
        ...post,
      });
    },

    dispose() {
      ctx.gfx.free(rt);
      if (rtDepth) ctx.gfx.free(rtDepth);
      if (depthMat) depthMat.dispose();
      if (rtShadow) ctx.gfx.free(rtShadow);
      if (shadowDepthMat) shadowDepthMat.dispose();
      if (envRT) envRT.dispose();
      for (const m of ownedMaterials) m.dispose();
      for (const r of ownedReflections) r.dispose();
      keyLight.shadow?.map?.dispose();
    },
  };

  return stage;
}
