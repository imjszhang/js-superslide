/**
 * Scene 02 · `vanishing` (`medium: "world"`, `polarity: "dark"`)
 *
 * Physical continuation of Scene 01's torn PDF sheet — ZERO 3D CanvasTextures:
 *   - Exact 1,792 curved archival paper sheets (56 × 32; 1,791 instanced + 1 shadow-casting hero survivor)
 *     carrying procedural letterpress micro-lines matching Scene 01's journal end-page grammar
 *   - Honed dark obsidian-slate floor with live planar mirror reflection (`stage.reflection()`)
 *   - Overhead cold `crevasse` gobo + volumetric rift (`stage.volumetrics()`) & gobo-lit CoC archival dust
 *   - B0 (`1,792`): 1.5s silent scale arrival -> 1,792 BMC open-access papers promising data on request
 *   - B1 (`254`): sweeping extinction wave drops 1,538 (~85.8%) sheets flat edge-on -> 254 replied (14%)
 *   - B2 (`123`): second slower drop takes 131 more -> 123 delivered reusable data (6.8%)
 *   - B3 (`6.8%`): intimate curved push down onto the ONE lone surviving cotton sheet catching a rising
 *     diagonal warm morning dawn-cone (`stage.volumetrics({ mode: "cone" })`), launching `dawn-beam` into S03
 */

import * as THREE from "three";
import {
  clamp,
  ease,
  lerp,
  smoothRange,
  Overlay,
  GLSL_MATH,
  GLSL_MATERIALS,
  GLSL_OPTICS,
  createInstancedField,
  createParametricSurface,
  seededRandom,
} from "superslide";
import { crispFade, editorialRise } from "../lookdev.js";

const COLS = 56;
const ROWS = 32; // 56 * 32 = 1,792 exact BMC open-access papers (Gabelica et al., 2022)
const TOTAL_PAPERS = COLS * ROWS;
const HERO_COL = 31;
const HERO_ROW = 18;
const SPACING_X = 0.42;
const SPACING_Z = 0.48;

function gridToWorld(col, row, randX = 0, randZ = 0) {
  const x = (col - (COLS - 1) * 0.5) * SPACING_X + randX;
  const z = (row - (ROWS - 1) * 0.5) * SPACING_Z + randZ;
  return [x, z];
}

const [HERO_X, HERO_Z] = gridToWorld(HERO_COL, HERO_ROW, 0, 0);

/** Gently bowed A4-proportioned archival journal sheet anchored at its lower edge (`y: 0 .. h`). */
function buildArchivalSheetGeo(w = 0.25, h = 0.355) {
  return createParametricSurface(6, 10, (u, v) => {
    const lx = (u - 0.5) * w;
    const ly = v * h;
    const bow = Math.sin(v * Math.PI) * 0.018 + (u - 0.5) * (u - 0.5) * 0.095 * v;
    const ripple = Math.sin(v * Math.PI * 2.0) * 0.0045 * (u - 0.5);
    return [lx, ly, bow + ripple];
  });
}

const SHEET_SURFACE_GLSL = `
  vec2 suv = clamp(vSheetUv, 0.0, 1.0);
  surfPaper(suv * 2.2 + vec2(vMeta.z * 3.7, vMeta.z * 1.9), vec3(0.92, 0.88, 0.80), vNormal, s.albedo, s.roughness, s.normal);
  // Crisp deckle-trimmed border darkening + engraved academic two-column journal layout matching S01 (0 CanvasTextures)
  float edgeX = min(suv.x, 1.0 - suv.x);
  float edgeY = min(suv.y, 1.0 - suv.y);
  float edgeFrame = 1.0 - smoothstep(0.0, 0.036, min(edgeX, edgeY));
  float inMargin = step(0.11, suv.x) * step(suv.x, 0.89);
  float colGap = step(0.045, abs(suv.x - 0.5));
  float topBlk = step(0.585, suv.y) * step(suv.y, 0.845) * inMargin * colGap;
  float botBlk = step(0.145, suv.y) * step(suv.y, 0.345) * inMargin * colGap;
  float rIdx = floor(suv.y * 28.0);
  float rF = fract(suv.y * 28.0);
  float rows = smoothstep(0.22, 0.38, rF) * (1.0 - smoothstep(0.60, 0.76, rF));
  float paraBreak = step(0.14, mHash21(vec2(rIdx * 1.3, vMeta.z * 9.0 + 1.7)));
  float wx = suv.x * 18.0 + mHash21(vec2(rIdx, vMeta.z * 5.0)) * 7.0;
  float wordMask = step(0.18, mHash21(vec2(floor(wx), rIdx + 2.3)));
  float runHead = step(0.895, suv.y) * step(suv.y, 0.916) * (step(0.11, suv.x) * step(suv.x, 0.36) + step(0.68, suv.x) * step(suv.x, 0.89));
  float topRule = (aaLine(suv.y - 0.875, 0.0055) + aaLine(suv.y - 0.865, 0.003) * 0.65) * inMargin;
  float botRule = aaLine(suv.y - 0.095, 0.0045) * inMargin;
  float gutRule = aaLine(suv.x - 0.50, 0.0035) * (step(0.585, suv.y) * step(suv.y, 0.845) + step(0.145, suv.y) * step(suv.y, 0.345)) * 0.45;
  float bandRule = (aaLine(suv.y - 0.545, 0.005) + aaLine(suv.y - 0.392, 0.005)) * inMargin;
  float inBand = inMargin * step(0.392, suv.y) * step(suv.y, 0.545);
  float promiseLine = aaLine(suv.y - 0.462, 0.0085) * step(0.19, suv.x) * step(suv.x, 0.81);
  float promiseSub = aaLine(suv.y - 0.432, 0.005) * step(0.32, suv.x) * step(suv.x, 0.68) * 0.65;
  float ink = clamp(
    (topBlk + botBlk) * rows * paraBreak * wordMask * 0.42
    + runHead * 0.38
    + (topRule + botRule + bandRule + gutRule) * 0.56
    + (promiseLine * 0.68 + promiseSub * 0.42),
    0.0, 0.84
  );
  float tab = step(abs(suv.x - 0.5), 0.085) * step(abs(suv.y - 0.506), 0.0075);

  float alive = vAlive;
  float isHero = vMeta.w;
  vec3 deadCol = vec3(0.020, 0.024, 0.032);
  vec3 stockTint = mix(vec3(0.84, 0.89, 0.97), vec3(1.12, 1.00, 0.82), uDawnMix * isHero);
  vec3 litPaper = s.albedo * stockTint * (1.0 - inBand * 0.06 - edgeFrame * 0.14);
  litPaper = mix(litPaper, vec3(0.075, 0.078, 0.084), ink);
  litPaper = mix(litPaper, vec3(0.08, 0.42, 0.36), tab * 0.86);

  // Overhead sculptural silver crevasse falloff + B3 tight golden dawn window-pane beam exclusively onto the hero
  float radDist = length(vWorld.xz - vec2(${HERO_X.toFixed(3)}, ${HERO_Z.toFixed(3)}));
  float crevasseBand = exp(-pow(vWorld.x * 0.19, 2.0)) * smoothstep(14.5, 1.8, radDist);
  float othersDim = mix(1.0, 0.24, uDawnMix * (1.0 - isHero));

  // Diagonal sunlit morning pane & botanical dapple across the lone hero cotton sheet in B3
  float heroDiag = smoothstep(0.06, 0.94, suv.x * 0.72 + suv.y * 0.52);
  float heroBar = smoothstep(0.03, 0.14, abs(fract(suv.x * 1.35 + suv.y * 0.42 - 0.18) - 0.5));
  float heroBeam = (0.36 + 0.64 * heroDiag * (0.48 + 0.52 * heroBar)) * uDawnMix * isHero;

  s.albedo = mix(deadCol, litPaper, alive * 0.94 + 0.06);
  s.roughness = mix(0.82, 0.76, alive);
  s.sss = mix(0.0, mix(0.32, 0.52, isHero), alive);
  s.sssCol = mix(vec3(0.62, 0.74, 0.90), vec3(1.0, 0.84, 0.58), uDawnMix * isHero);
  s.thickness = 0.78;
  float inkKeep = 1.0 - clamp(ink * 0.86 + tab * 0.55, 0.0, 0.88);
  vec3 coldGlow = mix(vec3(0.035, 0.048, 0.068), vec3(0.28, 0.34, 0.44), crevasseBand * 0.82 + 0.18 * isHero) * othersDim;
  vec3 warmHeroGlow = vec3(1.18, 0.86, 0.48) * heroBeam;
  vec3 printedTint = mix(vec3(1.0), vec3(0.18, 0.62, 0.54), tab * 0.85);
  s.emissive = (coldGlow * (1.0 - 0.65 * uDawnMix * isHero) + warmHeroGlow) * inkKeep * printedTint * (1.0 - edgeFrame * 0.22) * alive;
`;

export const s02Vanishing = {
  id: "vanishing",
  title: "1,792 份承诺",
  medium: "world",
  enterWith: "crease-tear",
  hud: { color: "auto", font: "monoMed", alpha: 0.72 },
  narrative: {
    role: "tension",
    polarity: "dark",
    connector: "WHY",
    handoff: "Scene 01 裂开的 1 页 PDF 纸片后撤倍增为暗库中 1,792 份悬浮归档纸片",
    question: "这只是个别人的拖延，还是系统性断裂？",
    claim: "在 1,792 篇承诺“经合理请求可提供”的开放获取论文中，约 93.1% 最终未能提供可复用数据。",
    evidence: "1,792 → 254 (14%) 回复 / 1,538 未回 → 123 (6.8%) 提供可复用数据；1,669 篇未提供。",
    source: "Gabelica, Bojčić & Puljak (2022), J. Clin. Epidemiol.; Errington et al. (2021), eLife",
  },
  beats: [
    { delay: 1.5, dur: 2.0, hold: 2.4, page: "1,792" },
    { delay: 0.0, dur: 1.8, hold: 2.4, page: "254" },
    { delay: 0.0, dur: 4.8, hold: 3.2, page: "123" },
    { delay: 0.5, dur: 6.2, hold: 6.8, page: "6.8%" },
  ],
  notes: [
    "2022 年临床流行病学的一项核查，逐一联系了 1,792 篇开放获取论文。",
    "近八成六、1,538 篇连回信都没有，只有 14% 回复。",
    "因为邮箱失效、人员变动、遗失、缺时间或合规限制，最后只拿到 123 篇。",
    "（停两秒。）2021 年肿瘤生物学复现计划也如此：53 篇高影响因子临床前论文的 193 项实验，仅完成 50 项，原始阳性结果中位效应量缩小 85%。",
  ],

  create(ctx) {
    const stg = ctx.stage({
      fov: 38,
      near: 0.12,
      far: 90,
      ibl: "none",
      env: "darkroom",
      envIntensity: 0.22,
      gobo: {
        type: "crevasse",
        scale: 0.14,
        bar: 0.11,
        softness: 0.08,
        strength: 0.94,
        offset: [0.0, 0.0],
        plane: [0, 1, 0, 6.0],
        penumbra: 0.012,
        organic: 0.14,
        organicScale: 0.85,
        sway: 0.14,
      },
      bounceColor: 0x1d293b,
      bounceStrength: 0.07,
      shadow: {
        size: 1024,
        extent: 3.6,
        near: 0.5,
        far: 24,
        dir: [0.68, 0.56, -0.47],
        target: [HERO_X, 0.25, HERO_Z],
        dist: 10,
        bias: 0.0005,
        radius: 2.4,
        auto: false,
      },
      fog: {
        color: 0x020408,
        density: 0.025,
        height: 0.22,
        base: 0.0,
        sunColor: 0x3b5478,
        sunExp: 6.5,
        sunStrength: 0.14,
      },
      specularAA: 0.82,
      depthTexture: true,
      samples: 4,
      aa: "fxaa",
    });

    const refl = stg.reflection({ planeY: 0, scale: 0.45 });

    // Overhead austere cold archival crevasse volumetric skylight (kept taut so darkroom retains velvet black depth)
    const crevasseVol = stg.volumetrics({
      boundsMin: [-6.5, 0.04, -7.8],
      boundsMax: [6.5, 5.2, 6.8],
      steps: 18,
      density: 0.0068,
      noiseScale: 0.44,
      noiseSpeed: 0.045,
      color: 0x6788b5,
      colorMixSun: 0.35,
      phasePower: 2.2,
      phaseFloor: 0.34,
      shadowTest: false,
      scale: 0.5,
      fade: 0.88,
      blurRadius: 1.4,
    });

    // B3 tight localized warm morning dawn-beam cone streaming from upper-right exclusively onto the lone hero sheet
    const dawnVol = stg.volumetrics({
      mode: "cone",
      origin: [HERO_X + 2.35, 2.15, HERO_Z - 1.45],
      dir: [-2.35, -1.92, 1.45],
      coneAngle: 0.23,
      coneSoftness: 0.15,
      range: 5.8,
      boundsMin: [HERO_X - 1.55, 0.01, HERO_Z - 1.55],
      boundsMax: [HERO_X + 2.55, 2.45, HERO_Z + 1.55],
      steps: 22,
      density: 0.0,
      noiseScale: 1.25,
      noiseSpeed: 0.08,
      color: 0xffd18a,
      colorMixSun: 0.20,
      phasePower: 2.4,
      phaseFloor: 0.36,
      shadowTest: false,
      scale: 0.5,
      fade: 0.0,
      blurRadius: 1.35,
      maskGLSL: `
        float volMask(vec3 p, vec3 L) {
          float pane = smoothstep(0.05, 0.19, abs(fract(p.y * 1.65 - p.x * 0.42) - 0.5));
          return (0.42 + 0.58 * pane) * smoothstep(0.0, 0.10, p.y);
        }
      `,
    });

    const dust = stg.dust({
      count: 780,
      bounds: [14.0, 4.0, 11.0],
      center: [HERO_X - 0.4, 1.45, HERO_Z - 0.8],
      size: 0.014,
      color: 0xd8e4f4,
      opacity: 0.56,
      drift: 0.14,
      seed: 20220519,
      goboLit: true,
      shadowTest: false,
      shadowFloor: 0.06,
      cocStrength: 4.2,
      maxPointPx: 22,
      energyBoost: 2.2,
    });

    const uDrop1 = { value: 0 };
    const uDrop2 = { value: 0 };
    const uDawnMix = { value: 0 };

    // Honed dark obsidian-slate archival floor with live mirror reflection + whisper-faint inlaid index grid
    const floorMat = stg.material({
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uDawnMix,
      },
      extraFrag: GLSL_MATERIALS + GLSL_OPTICS + GLSL_MATH,
      surface: `
        vec2 p = vWorld.xz;
        surfStone(p * 0.62, vec3(0.013, 0.016, 0.022), vec2(2.6, 2.6), vNormal, s.albedo, s.roughness, s.normal);
        s.roughness = clamp(s.roughness * 0.44, 0.11, 0.36);
        float gx = aaLine(fract(p.x / ${SPACING_X.toFixed(3)} + 0.5) - 0.5, 0.014);
        float gz = aaLine(fract(p.y / ${SPACING_Z.toFixed(3)} + 0.5) - 0.5, 0.014);
        float gridFade = smoothstep(11.5, 1.6, length(p - vec2(${HERO_X.toFixed(3)}, ${HERO_Z.toFixed(3)})));
        float inlay = max(gx, gz) * gridFade * 0.11;
        s.albedo = mix(s.albedo, vec3(0.14, 0.17, 0.22), inlay);

        // Live planar mirror reflection reflecting surviving upright archival sheets crisply downward
        vec4 rc = uReflMatrix * vec4(vWorld, 1.0);
        vec2 rUv = clamp(rc.xy / max(rc.w, 1e-4), 0.002, 0.998);
        vec2 jit = vec2(s.normal.x, s.normal.z) * 0.018;
        vec3 reflCol = texture(uReflMap, clamp(rUv + jit, 0.002, 0.998)).rgb;
        vec3 V = normalize(uCamPos - vWorld);
        float fres = fresnelSchlick(max(dot(V, s.normal), 0.0), 0.05);
        float reflAmt = clamp(fres * (1.0 - s.roughness) * 0.85 + 0.12, 0.0, 0.68) * smoothstep(17.0, 2.2, length(p));

        // B3 tight sculptural warm diagonal morning window pool carved directly into the dark obsidian floor
        vec2 hp = p - vec2(${HERO_X.toFixed(3)} - 0.12, ${HERO_Z.toFixed(3)} + 0.08);
        vec2 sp = vec2(hp.x * 0.78 - hp.y * 0.62, hp.x * 0.62 + hp.y * 0.78);
        float dawnCore = exp(-dot(sp * vec2(1.18, 2.18), sp * vec2(1.18, 2.18)));
        float dawnSoft = exp(-dot(sp * vec2(0.58, 1.08), sp * vec2(0.58, 1.08))) * 0.14;
        float barX = smoothstep(0.025, 0.105, abs(fract(sp.x * 1.22 + 0.42) - 0.5));
        float barY = smoothstep(0.025, 0.115, abs(fract(sp.y * 1.48 + 0.50) - 0.5));
        float shHero = stageShadow(vShadowCoord, max(dot(s.normal, normalize(uSunDir)), 0.0));
        vec3 warmOakHint = vec3(0.56, 0.37, 0.18) * (dawnCore * (0.28 + 0.72 * barX * barY) + dawnSoft) * uDawnMix * (0.08 + 0.92 * shHero);

        s.emissive = reflCol * reflAmt + warmOakHint;
        s.ao = smoothstep(18.0, 2.4, length(p)) * 0.78 + 0.22;
      `,
    });
    const floorGeo = new THREE.CircleGeometry(30, 64);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    floorMesh.userData.noShadow = true;
    stg.add(floorMesh);

    // Deterministic exact partition of 1,792 papers: 1 hero + 122 survivors (123 total) + 131 replied-no-data (254) + 1,538 no-reply
    // Keep a quiet clearing around the hero survivor so B3 frames ONE solitary unobstructed sunlit paper amidst fallen ghosts
    const rand = seededRandom(20221792);
    const farSlots = [];
    const nearSlots = [];
    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c === HERO_COL && r === HERO_ROW) continue;
        const dc = c - HERO_COL;
        const dr = r - HERO_ROW;
        const nearHero = Math.hypot(dc, dr) < 3.5 || (dr > 0 && dr <= 5 && Math.abs(dc + 0.8) < 2.8);
        if (nearHero) nearSlots.push({ c, r });
        else farSlots.push({ c, r });
      }
    }
    shuffle(farSlots);
    const survivorSlots = farSlots.slice(0, 122);
    const fallenPool = [...farSlots.slice(122), ...nearSlots];
    shuffle(fallenPool);
    const otherSlots = [...survivorSlots, ...fallenPool];

    const sheetGeo = buildArchivalSheetGeo(0.25, 0.355);
    const instSheetMat = stg.material(
      {
        instanced: true,
        attributes: "in vec4 aInstA; in vec4 aInstB;",
        varyings: "out vec4 vMeta; out float vAlive; out vec2 vSheetUv;",
        uniforms: { uDrop1, uDrop2, uDawnMix },
        displace: `
          vSheetUv = vec2(pos.x / 0.25 + 0.5, pos.y / 0.355);
          // aInstA: (tier 0/1/2, waveOrder1 [0..1], waveOrder2 [0..1], phase)
          // aInstB: (baseY, yawJitter, pitchJitter, scaleJitter)
          float tier = aInstA.x;
          float d1 = tier < 0.5 ? smoothstep(aInstA.y * 0.68, aInstA.y * 0.68 + 0.30, uDrop1) : 0.0;
          float d2 = (tier > 0.5 && tier < 1.5) ? smoothstep(aInstA.z * 0.66, aInstA.z * 0.66 + 0.32, uDrop2) : 0.0;
          float fallen = clamp(max(d1, d2), 0.0, 1.0);
          float eFall = fallen * fallen * (3.0 - 2.0 * fallen);
          vAlive = 1.0 - eFall;
          vMeta = vec4(tier, fallen, aInstA.w, 0.0);

          // Relax page bow as fallen sheets settle flat so zero curved waists dip below y = 0
          pos.z *= mix(1.0, 0.16, eFall);
          pos *= aInstB.w;
          float breath = sin(uTime * 0.95 + aInstA.w * 6.2831) * 0.016 * vAlive;
          float swayX = cos(uTime * 0.62 + aInstA.w * 11.3) * 0.042 * vAlive;
          float angX = mix(aInstB.z + swayX, 1.564, eFall);
          float angY = aInstB.y + eFall * (aInstA.w - 0.5) * 1.15;

          float cx = cos(angX), sx = sin(angX);
          pos = vec3(pos.x, pos.y * cx - pos.z * sx, pos.y * sx + pos.z * cx);
          nrm = vec3(nrm.x, nrm.y * cx - nrm.z * sx, nrm.y * sx + nrm.z * cx);

          float cy = cos(angY), sy = sin(angY);
          pos = vec3(pos.x * cy + pos.z * sy, pos.y, -pos.x * sy + pos.z * cy);
          nrm = vec3(nrm.x * cy + nrm.z * sy, nrm.y, -nrm.x * sy + nrm.z * cy);

          pos.y += mix(aInstB.x + breath, 0.011 + aInstA.w * 0.005, eFall);
        `,
        extraFrag: GLSL_MATERIALS + GLSL_MATH,
        surface: SHEET_SURFACE_GLSL,
      },
      { side: THREE.DoubleSide }
    );

    const gridMesh = createInstancedField(
      sheetGeo,
      instSheetMat,
      TOTAL_PAPERS - 1,
      (i, _cursor, api) => {
        const { c, r } = otherSlots[i];
        const tier = i < 122 ? 2 : i < 122 + 131 ? 1 : 0; // exact: 122 (+1 hero = 123), 131 (+123 = 254), 1,538 (= 1,792)
        const rx = (rand() - 0.5) * 0.09;
        const rz = (rand() - 0.5) * 0.09;
        const [wx, wz] = gridToWorld(c, r, rx, rz);
        const distNorm = clamp(Math.hypot(wx - HERO_X, wz - HERO_Z) / 14.5, 0, 1);
        // Extinction ripples inward from periphery toward the surviving core with organic scatter
        const wave1 = clamp((1.0 - distNorm) * 0.72 + rand() * 0.28, 0, 1);
        const wave2 = clamp(((wx + 12.0) / 24.0) * 0.62 + rand() * 0.38, 0, 1);
        const phase = rand();
        const baseY = 0.08 + rand() * 0.14 + (tier === 2 ? 0.03 : 0);
        const yaw = (rand() - 0.5) * 0.24;
        const pitch = -0.06 + (rand() - 0.5) * 0.12;
        const sc = 0.94 + rand() * 0.12;
        api
          .pos(wx, 0, wz)
          .attr("aInstA", i, tier, wave1, wave2, phase)
          .attr("aInstB", i, baseY, yaw, pitch, sc);
      },
      { extraAttrs: { aInstA: 4, aInstB: 4 }, castShadow: false, receiveShadow: false }
    );
    gridMesh.userData.noShadow = true;
    stg.add(gridMesh);

    // The ONE lone shadow-casting hero surviving archival cotton sheet (`#1,792` -> transitions into S03 oak desk)
    const heroMat = stg.material(
      {
        varyings: "out vec4 vMeta; out float vAlive; out vec2 vSheetUv;",
        uniforms: { uDawnMix },
        displace: `
          vSheetUv = vec2(pos.x / 0.25 + 0.5, pos.y / 0.355);
          vMeta = vec4(3.0, 0.0, 0.25, 1.0);
          vAlive = 1.0;
          // Gently pitches back toward S03 drafting easel tilt as morning dawn light sweeps in
          float tilt = mix(-0.04, -0.26, uDawnMix) + sin(uTime * 0.85) * 0.012;
          float c = cos(tilt), sn = sin(tilt);
          pos = vec3(pos.x, pos.y * c - pos.z * sn, pos.y * sn + pos.z * c);
          nrm = vec3(nrm.x, nrm.y * c - nrm.z * sn, nrm.y * sn + nrm.z * c);
        `,
        extraFrag: GLSL_MATERIALS + GLSL_MATH,
        surface: SHEET_SURFACE_GLSL,
      },
      { side: THREE.DoubleSide }
    );
    const heroSheet = new THREE.Mesh(sheetGeo, heroMat);
    heroSheet.scale.setScalar(1.42);
    heroSheet.position.set(HERO_X, 0.12, HERO_Z);
    heroSheet.rotation.y = -0.26;
    heroSheet.castShadow = true;
    heroSheet.receiveShadow = true;
    stg.add(heroSheet);

    // Monumental 4-shot cinema scale plunge: cathedral aerial over 1,792 papers -> intimate dawn macro on lone survivor
    const director = stg.director(
      [
        { beat: 0, at: 0.0, pos: [-2.6, 4.9, 10.6], target: [0.4, 0.25, -0.6], fov: 41, roll: -0.008, aperture: 0.24, maxBlur: 0.0042 },
        { beat: 0, at: 4.5, pos: [-1.4, 3.85, 8.85], target: [0.6, 0.24, -0.2], fov: 39, roll: 0.0, aperture: 0.28, maxBlur: 0.0046, ease: ease.out3 },
        { beat: 1, at: 1.8, pos: [2.1, 3.35, 7.6], target: [0.55, 0.22, 0.0], fov: 38, roll: 0.006, aperture: 0.30, maxBlur: 0.0048 },
        { beat: 1, at: 4.0, pos: [1.55, 3.0, 6.95], target: [0.65, 0.22, 0.1], fov: 37, roll: 0.0, aperture: 0.32, maxBlur: 0.0050 },
        { beat: 2, at: 2.8, pos: [-1.95, 2.25, 5.45], target: [HERO_X - 0.15, 0.26, HERO_Z - 0.1], fov: 35, roll: -0.004, aperture: 0.38, maxBlur: 0.0054 },
        { beat: 2, at: 7.4, pos: [-0.95, 1.55, 3.95], target: [HERO_X - 0.12, 0.28, HERO_Z], fov: 33, roll: 0.0, aperture: 0.44, maxBlur: 0.0058 },
        { beat: 3, at: 3.4, pos: [HERO_X - 0.72, 0.92, HERO_Z + 1.98], target: [HERO_X - 0.04, 0.40, HERO_Z], focus: [HERO_X, 0.34, HERO_Z - 0.06], fov: 31, roll: 0.0, aperture: 0.38, maxBlur: 0.0056 },
        { beat: 3, at: 11.5, pos: [HERO_X - 0.48, 0.78, HERO_Z + 1.56], target: [HERO_X - 0.02, 0.39, HERO_Z], focus: [HERO_X, 0.34, HERO_Z - 0.06], fov: 30, roll: 0.0, aperture: 0.36, maxBlur: 0.0056 },
      ],
      {
        beats: s02Vanishing.beats,
        spline: true,
        hand: { ampX: 0.022, ampY: 0.015, ampRot: 0.0012, speed: 0.46, weight: 0.6, seed: 19 },
      }
    );

    const ov = new Overlay(ctx.gfx, ctx.view);
    const cMain = "#f4f0e8";
    const cSub = "#bcc4d0";
    const cWarm = "#e4c291";

    // Centered monumental documentary staging across the dark upper obsidian vault (contrasts cleanly with S03's left plaster column)
    // B0 (`Raw: 64`, gated by delay: 1.5s via s.p[0])
    const b0Head = ov.add(ctx.text("1,792 篇 BMC 开放获取论文\n承诺“经合理请求可提供”。", {
      x: 960, y: 78, size: 52, font: "cjkBold", color: cMain,
      align: "center", valign: "top", leading: 1.2,
    }));
    const b0Cite = ov.add(ctx.text("Gabelica et al., 2022 · J. Clin. Epidemiol.", {
      x: 960, y: 224, size: 21, font: "monoMed", color: cSub,
      align: "center", valign: "top", tracking: 0.02,
    }));

    // B1 (`Raw: 14`)
    const b1Head = ov.add(ctx.text("254 篇回复了邮件。", {
      x: 960, y: 78, size: 62, font: "cjkBold", color: cMain,
      align: "center", valign: "top",
    }));
    const b1Pct = ov.add(ctx.text("14%", {
      x: 960, y: 168, size: 24, font: "monoMed", color: cSub,
      align: "center", valign: "top", tracking: 0.08,
    }));

    // B2 (`Raw: 17`)
    const b2Head = ov.add(ctx.text("123 篇交出可复用数据。", {
      x: 960, y: 78, size: 62, font: "cjkBold", color: cMain,
      align: "center", valign: "top",
    }));
    const b2Pct = ov.add(ctx.text("6.8%", {
      x: 960, y: 168, size: 24, font: "monoMed", color: cWarm,
      align: "center", valign: "top", tracking: 0.08,
    }));

    // B3 (`Raw: 40`, settled frame: 58 / 21 = 2.76x >= 2.2x)
    const b3Head = ov.add(ctx.text("约 93.1% 未提供可复用数据。", {
      x: 960, y: 78, size: 58, font: "cjkBold", color: cMain,
      align: "center", valign: "top", leading: 1.18,
    }));
    const b3Causes = ov.add(ctx.text("失联 · 遗失 · 未整理 · 合规限制", {
      x: 960, y: 166, size: 23, font: "cjk", color: cSub,
      align: "center", valign: "top", tracking: 0.06,
    }));
    const b3Count = ov.add(ctx.text("1,669 / 1,792", {
      x: 960, y: 208, size: 21, font: "monoMed", color: cWarm,
      align: "center", valign: "top", tracking: 0.08,
    }));

    const cSunCold = new THREE.Color(0x9ab8df);
    const cSunDawn = new THREE.Color(0xffcf88);
    const cCurSun = new THREE.Color();
    const cFogCold = new THREE.Color(0x020408);
    const cFogDawn = new THREE.Color(0x040406);
    const cCurFog = new THREE.Color();
    const cFogSunCold = new THREE.Color(0x3b5478);
    const cFogSunDawn = new THREE.Color(0x966832);
    const cCurFogSun = new THREE.Color();
    const cDustCold = new THREE.Color(0xbfd3ee);
    const cDustDawn = new THREE.Color(0xffe0ad);
    const cCurDust = new THREE.Color();
    const cSkyCold = new THREE.Color(0x09101c);
    const cSkyDawn = new THREE.Color(0x0c0b0e);
    const cCurSky = new THREE.Color();
    const cGndCold = new THREE.Color(0x020305);
    const cGndDawn = new THREE.Color(0x050403);
    const cCurGnd = new THREE.Color();

    const sfxFlags = [false, false, false, false, false];
    const clearGroup = (arr) => arr.forEach((t) => t.show(0));

    return {
      update(s) {
        const p0 = s.p[0] || 0;
        const p1 = s.p[1] || 0;
        const p2 = s.p[2] || 0;
        const p3 = s.p[3] || 0;
        const since1 = s._since?.[1] ?? (s.beat >= 1 ? 30 : 0);
        const since2 = s._since?.[2] ?? (s.beat >= 2 ? 30 : 0);
        const since3 = s._since?.[3] ?? (s.beat >= 3 ? 30 : 0);
        const sceneExit = s.exit ? clamp(s.exit * 4.5, 0, 1) : 0;

        uDrop1.value = s.beat < 1 ? 0 : s.beat > 1 ? 1 : ease.io3(p1);
        uDrop2.value = s.beat < 2 ? 0 : s.beat > 2 ? 1 : ease.io3(p2);
        const dawn = s.beat < 3 ? 0 : ease.io3(smoothRange(0.28, 1.0, p3));
        uDawnMix.value = dawn;

        // Sparse dry mechanical shutter-click Foley inside dead-silent archive (`score.map.vanishing = null`)
        if (s.beat === 1) {
          if (p1 > 0.05 && !sfxFlags[0]) { sfxFlags[0] = true; ctx.audio?.sfx?.("tick", { gain: 0.16 }); }
          if (p1 > 0.30 && !sfxFlags[1]) { sfxFlags[1] = true; ctx.audio?.sfx?.("tick", { gain: 0.13 }); }
          if (p1 > 0.62 && !sfxFlags[2]) { sfxFlags[2] = true; ctx.audio?.sfx?.("thud", { gain: 0.14 }); }
        }
        if (s.beat === 2) {
          if (p2 > 0.12 && !sfxFlags[3]) { sfxFlags[3] = true; ctx.audio?.sfx?.("tick", { gain: 0.12 }); }
          if (p2 > 0.58 && !sfxFlags[4]) { sfxFlags[4] = true; ctx.audio?.sfx?.("tick", { gain: 0.08 }); }
        }

        // Hero sheet floats subtly lower as morning daylight arrives to greet the drafting plane
        heroSheet.position.y = lerp(0.14, 0.09, dawn) + Math.sin((s.t || 0) * 0.78) * 0.008;
        heroSheet.rotation.y = lerp(-0.26, -0.34, dawn);

        director.update(s);

        cCurSun.copy(cSunCold).lerp(cSunDawn, dawn);
        cCurFog.copy(cFogCold).lerp(cFogDawn, dawn);
        cCurFogSun.copy(cFogSunCold).lerp(cFogSunDawn, dawn);
        cCurDust.copy(cDustCold).lerp(cDustDawn, dawn);
        cCurSky.copy(cSkyCold).lerp(cSkyDawn, dawn);
        cCurGnd.copy(cGndCold).lerp(cGndDawn, dawn);
        stg.setLight({
          dir: [lerp(0.14, 0.68, dawn), lerp(0.96, 0.54, dawn), lerp(-0.24, -0.49, dawn)],
          color: cCurSun,
          intensity: lerp(1.55, 0.88, dawn),
          sky: cCurSky,
          ground: cCurGnd,
          rim: cCurSun,
          fogColor: cCurFog,
          fogDensity: lerp(0.025, 0.021, dawn),
          fogSunColor: cCurFogSun,
        });
        crevasseVol.set({
          density: lerp(0.0068, 0.0020, dawn),
          fade: lerp(0.88, 0.34, dawn),
        });
        dawnVol.set({
          density: dawn * 0.028,
          fade: dawn,
        });
        dust.setColor(cCurDust);
        dust.setOpacity(lerp(0.46, 0.86, dawn));

        // B0 copy (waits cleanly through 1.5s visual-first arrival delay via `p0`)
        const o0 = Math.max(s.beat >= 1 ? smoothRange(0.0, 0.35, since1) : 0, sceneExit);
        if (p0 <= 0.002 || o0 >= 0.99) clearGroup([b0Head, b0Cite]);
        else {
          b0Head.show(clamp(p0 * 1.4, 0, 1), { by: "line", stagger: 0.16, q: o0, style: editorialRise(18, 3.0) });
          b0Cite.show(clamp((p0 - 0.25) * 1.6, 0, 1), { q: o0, style: crispFade(8) });
        }

        // B1 copy
        const o1 = Math.max(s.beat >= 2 ? smoothRange(0.0, 0.35, since2) : 0, sceneExit);
        if (s.beat < 1 || p1 <= 0.08 || o1 >= 0.99) clearGroup([b1Head, b1Pct]);
        else {
          b1Head.show(clamp((p1 - 0.08) * 1.7, 0, 1), { by: "line", q: o1, style: editorialRise(18, 3.0) });
          b1Pct.show(clamp((p1 - 0.28) * 1.9, 0, 1), { q: o1, style: crispFade(8) });
        }

        // B2 copy
        const o2 = Math.max(s.beat >= 3 ? smoothRange(0.0, 0.40, since3) : 0, sceneExit);
        if (s.beat < 2 || p2 <= 0.08 || o2 >= 0.99) clearGroup([b2Head, b2Pct]);
        else {
          b2Head.show(clamp((p2 - 0.08) * 2.1, 0, 1), { by: "line", q: o2, style: editorialRise(18, 3.0) });
          b2Pct.show(clamp((p2 - 0.22) * 2.2, 0, 1), { q: o2, style: crispFade(8) });
        }

        // B3 knife line (waits cleanly through 0.5s delay via `p3`)
        if (s.beat < 3 || p3 <= 0.10 || sceneExit >= 0.99) clearGroup([b3Head, b3Causes, b3Count]);
        else {
          b3Head.show(clamp((p3 - 0.10) * 2.4, 0, 1), { by: "line", q: sceneExit, style: editorialRise(20, 3.2) });
          b3Causes.show(clamp((p3 - 0.28) * 2.6, 0, 1), { q: sceneExit, style: crispFade(8) });
          b3Count.show(clamp((p3 - 0.38) * 2.8, 0, 1), { q: sceneExit, style: crispFade(6) });
        }
      },

      render(out, s) {
        stg.updateShadow();
        refl.render([floorMesh]);
        stg.render(out, s, {
          clearColor: 0x020408,
          clearAlpha: 1,
          forceDepth: true,
          post: {
            ao: 0.56,
            aoRadius: 0.62,
            aoBias: 0.030,
            exposure: 1.02,
            bloom: 0.26,
            threshold: 0.86,
            halation: 0.24,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.24,
            saturation: 1.08,
            vignette: 0.36,
            grain: 0.016,
            time: s?.t || 0,
          },
        });
        ov.render(out);
      },

      dispose() {
        stg.dispose();
        floorGeo.dispose();
        sheetGeo.dispose();
        gridMesh.geometry.dispose();
        for (const t of [b0Head, b0Cite, b1Head, b1Pct, b2Head, b2Pct, b3Head, b3Causes, b3Count]) {
          t.dispose();
        }
      },
    };
  },
};
