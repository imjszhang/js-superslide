/**
 * Scene 04 · `honesty` (`medium: "architectural"`, `polarity: "dark"`, `role: "pivot"`, `connector: "BUT"`)
 *
 * Emotional pivot shattering "AI fully automates verification" — ZERO 3D CanvasTextures:
 *   - Cold-white archival photographic inspection darkroom with honed black-slate bench (`stage.reflection()`)
 *   - Recessed machined gunmetal-aluminum dual-bay calibration lightbox tilted `0.26 rad`:
 *       1. UPPER BAY (Benchmark Scale): strictly separated by a raised titanium bulkhead crossbar
 *          - B0 (`36/37`, delay 1.2s): 37-frame perforated scientific contact-film strip (36 luminous backlit, 1 darkened)
 *          - B1 (`—`, delay 0.3s, 0.9s SLAM, Raw: 0): dead audio silence; heavy beveled anodized black-steel shutter blade
 *            rides twin brushed-steel guide rods & slams left, covering 53.70% in PURE UNLABELED DARKNESS, halting at 46.30%
 *          - B2 (`46.30%`): continuous backlit proportion light band (no integer discretization, no UNAVAILABLE on score gap);
 *            two whisper-dim recessed aluminum reference hair-ticks sit on the bezel at 52.10% and 69.05%
 *       2. LOWER BAY (Provenance Audit — physically isolated below titanium bulkhead):
 *          - B3 (`AUDIT`, delay 0.5s, interactive `pointer()`): 5 recessed inspection glass wells wake independently —
 *            3 verified evidentiary frames (mineral-teal witness dot) & 2 dark unverified empty blanks marked `UNAVAILABLE`
 *            via lit `stage.worldText()` (never fabricated or lit up even beneath the sweeping overhead slit loupe lamp).
 */

import * as THREE from "three";
import {
  cameraShake,
  clamp,
  damp,
  ease,
  lerp,
  smoothRange,
  Overlay,
  GLSL_MATH,
  GLSL_MATERIALS,
  GLSL_OPTICS,
} from "superslide";
import { crispFade, editorialRise } from "../lookdev.js";

const TABLE_TILT = 0.25; // ~14.3 deg museum inspection light-table tilt for crisp parallax & readable glass plane
const BAND_W = 4.68;
const BAND_H = 0.96;
const BAND_Z = -0.38;
const ASTA_RATIO = 0.463; // AstaBench SUPER-Expert 46.30% (45 tasks, continuous score ratio — never rounded to integer tasks)
const SWE_RATIO = 0.521;  // SWE-bench Science 52.10% (62/119) quiet bezel tick
const TB_RATIO = 0.6905;  // TB-Science 0.1 69.05% (145/210) quiet bezel tick

const PROV_W = 4.68;
const PROV_H = 0.64;
const PROV_Z = 0.66;

function buildChamferBlock(w, h, d, bevel = 0.022, cornerR = 0.026) {
  const b = Math.min(bevel, w * 0.25, h * 0.25, d * 0.25);
  const hw = w * 0.5 - b;
  const hd = d * 0.5 - b;
  const r = Math.min(cornerR, hw * 0.4, hd * 0.4);
  const sh = new THREE.Shape();
  sh.moveTo(-hw + r, -hd);
  sh.lineTo(hw - r, -hd);
  sh.quadraticCurveTo(hw, -hd, hw, -hd + r);
  sh.lineTo(hw, hd - r);
  sh.quadraticCurveTo(hw, hd, hw - r, hd);
  sh.lineTo(-hw + r, hd);
  sh.quadraticCurveTo(-hw, hd, -hw, hd - r);
  sh.lineTo(-hw, -hd + r);
  sh.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  sh.closePath();

  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: Math.max(0.004, h - b * 2),
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
  geo.computeVertexNormals();
  return geo;
}

const UPPER_GLASS_SURFACE = `
  vec2 guv = clamp(vLocalUv, 0.0, 1.0);
  // Subtle micro-frosted opal milk-glass crystal diffusion grain
  float opal = (mFbm2(guv * vec2(18.0, 6.0), 3) - 0.5) * 0.032 + (mNoise2(guv * vec2(140.0, 48.0)) - 0.5) * 0.016;
  // Soft physical edge-falloff from recessed cold-cathode museum fluorescent tubes seated beneath diffuser
  float tubeGlow = (0.76 + 0.24 * sin(guv.y * 3.14159265)) * (0.86 + 0.14 * sin(guv.x * 3.14159265));
  float innerBevelAO = smoothstep(0.0, 0.038, guv.x) * smoothstep(0.0, 0.038, 1.0 - guv.x)
                     * smoothstep(0.0, 0.085, guv.y) * smoothstep(0.0, 0.085, 1.0 - guv.y);

  // Mode A (B0): 37 perforated archival contact-film frames (36 luminous verified backlit, 1 darkened)
  float fX = guv.x * 37.0;
  float idx = floor(clamp(fX, 0.0, 36.0));
  float cx = fract(fX);
  float cy = guv.y;
  float inFrame = smoothstep(0.06, 0.14, cx) * (1.0 - smoothstep(0.86, 0.94, cx))
                * smoothstep(0.14, 0.18, cy) * (1.0 - smoothstep(0.82, 0.86, cy));
  // 35mm contact-sheet sprocket holes along narrow upper & lower matte leader borders
  float spX = abs(fract(guv.x * 74.0) - 0.5);
  float spTop = smoothstep(0.24, 0.14, spX) * step(0.885, cy) * step(cy, 0.945);
  float spBot = smoothstep(0.24, 0.14, spX) * step(0.055, cy) * step(cy, 0.115);
  float sprocket = max(spTop, spBot);
  // Subtle miniature double-column editorial & signal micro-density inside each lit film frame
  float rBand = smoothstep(0.24, 0.42, fract(cy * 16.0)) * (1.0 - smoothstep(0.62, 0.78, fract(cy * 16.0)));
  float colMask = step(0.08, abs(cx - 0.5)) * step(0.24, cx) * step(cx, 0.76) * step(0.26, cy) * step(cy, 0.74);
  float rowOn = step(0.20, mHash21(vec2(idx * 1.7, floor(cy * 16.0) + 3.1)));
  float tealPip = step(abs(cx - 0.5), 0.16) * step(abs(cy - 0.50), 0.022);
  float filmInk = colMask * rBand * rowOn * 0.24;
  float isDimCell = step(35.5, idx); // frame #37 (1 of 37 darkened)
  float cellGain = mix(0.86 + 0.14 * mHash21(vec2(idx, 9.4)), 0.045, isDimCell);
  vec3 filmBase = mix(vec3(0.032, 0.038, 0.048), vec3(1.48, 1.56, 1.66) * cellGain, inFrame);
  filmBase *= 1.0 - filmInk * (1.0 - isDimCell);
  filmBase = mix(filmBase, vec3(0.16, 0.68, 0.60), tealPip * inFrame * (1.0 - isDimCell) * 0.72);
  filmBase += vec3(0.58, 0.66, 0.76) * sprocket * 0.55;

  // Mode B (B1-B3): continuous calibrated proportion opal light band (ZERO integer discretization on AstaBench 46.30%)
  float tick10 = aaLine(fract(guv.x * 10.0 + 0.5) - 0.5, 0.022) * step(cy, 0.14);
  float tick5 = aaLine(fract(guv.x * 20.0 + 0.5) - 0.5, 0.028) * step(cy, 0.085) * 0.65;
  float tick1 = aaLine(fract(guv.x * 100.0 + 0.5) - 0.5, 0.06) * step(cy, 0.045) * 0.35;
  float fineTopTick = aaLine(fract(guv.x * 10.0 + 0.5) - 0.5, 0.022) * step(0.91, cy) * 0.45;
  float rulerInk = clamp(tick10 + tick5 + tick1 + fineTopTick, 0.0, 0.72);
  float horizonGuide = aaLine(cy - 0.50, 0.004) * 0.16;
  // Subtle mineral hairline calibration notch seated precisely at 46.30%
  float mark46 = aaLine(guv.x - ${ASTA_RATIO.toFixed(4)}, 0.0016);
  vec3 contBand = vec3(1.56, 1.62, 1.70) * (0.94 + 0.06 * smoothstep(0.0, ${ASTA_RATIO.toFixed(4)}, guv.x));
  contBand *= 1.0 - rulerInk * 0.46 - horizonGuide;
  contBand = mix(contBand, vec3(0.14, 0.56, 0.50), mark46 * 0.72);

  // Switch cleanly behind the approaching shutter edge as it slams left across B1
  float contMask = max(uContMix, step(uShutterU, guv.x));
  vec3 panel = mix(filmBase, contBand, clamp(contMask, 0.0, 1.0));
  panel *= (tubeGlow + opal) * mix(0.45, 1.0, innerBevelAO);

  // Crisp real occlusion shadow hugging the left beveled knife-edge of the heavy steel shutter gate
  float distBlade = uShutterU - guv.x;
  float underBlade = step(0.0, -distBlade);
  float edgeShadow = 1.0 - 0.84 * exp(-max(0.0, distBlade) * 34.0);
  panel *= mix(edgeShadow, 0.0, underBlade);

  // Subtle horizontal breathing dimming in B3 so viewer eye shifts gently downward onto the independent Provenance bay
  panel *= mix(1.0, 0.42, uProvDim);

  s.albedo = vec3(0.14, 0.16, 0.19);
  s.roughness = 0.24;
  s.emissive = max(panel, vec3(0.0)) * uUpperPower;
`;

const PROV_GLASS_SURFACE = `
  vec2 puv = clamp(vLocalUv, 0.0, 1.0);
  // 5 physically framed inspection wells inside the isolated lower Provenance bay:
  // Slots 0, 1, 3 = verified evidentiary logs (mineral-teal witness dot)
  // Slots 2, 4    = honestly unverified dark empty blanks (NEVER fabricated even under bright roving inspection slit)
  float sx = puv.x * 5.0;
  float slot = floor(clamp(sx, 0.0, 4.0));
  float fx = fract(sx);
  float fy = puv.y;
  float isBlank = step(1.5, slot) * step(slot, 2.5) + step(3.5, slot);
  float inWell = smoothstep(0.032, 0.058, fx) * (1.0 - smoothstep(0.942, 0.968, fx))
               * smoothstep(0.09, 0.14, fy) * (1.0 - smoothstep(0.86, 0.91, fy));
  float wellBorder = (smoothstep(0.024, 0.036, fx) * (1.0 - smoothstep(0.964, 0.976, fx))
                   * smoothstep(0.07, 0.10, fy) * (1.0 - smoothstep(0.90, 0.93, fy))) - inWell;

  // Roving interactive slit-scanner spotlight intensity sweeping horizontally at uScanU in [0, 1]
  float dScan = abs(puv.x - uScanU);
  float slitCore = exp(-dScan * dScan * 62.0);
  float slitWide = exp(-dScan * dScan * 9.5);
  float scanBoost = 0.48 + 0.52 * slitWide + 0.85 * slitCore;

  // Verified slide internal abstract archival hash/execution ledger lines (0 CanvasTextures)
  float inText = step(0.14, fx) * step(fx, 0.86) * step(0.18, fy) * step(fy, 0.68);
  float rIdx = floor(fy * 12.0);
  float rF = fract(fy * 12.0);
  float rBar = smoothstep(0.24, 0.38, rF) * (1.0 - smoothstep(0.58, 0.72, rF));
  float lineLen = mix(0.42, 0.86, mHash21(vec2(rIdx * 1.9, slot * 4.3 + 2.1)));
  float traceInk = inText * rBar * step(fx - 0.14, lineLen * 0.72) * 0.34;
  float headerRule = aaLine(fy - 0.74, 0.012) * step(0.14, fx) * step(fx, 0.86) * 0.46;
  float dotD = length(vec2((fx - 0.19) * 1.46, fy - 0.805));
  float tealDot = 1.0 - smoothstep(0.032, 0.048, dotD);

  float frost = 0.95 + 0.05 * mNoise2(puv * vec2(96.0, 28.0));
  vec3 verifiedCol = vec3(0.76, 0.85, 0.94) * frost * scanBoost;
  verifiedCol *= 1.0 - clamp(traceInk + headerRule, 0.0, 0.72);
  verifiedCol = mix(verifiedCol, vec3(0.16, 0.96, 0.82) * (0.9 + 0.7 * slitCore), tealDot);

  // Unverified blank recess: faint cold grazing diagonal glass reflection only — inner chamber stays honestly void
  float diagHatch = smoothstep(0.04, 0.0, abs(fract((fx * 1.46 - fy) * 9.0) - 0.5) - 0.01) * 0.035;
  float blankRim = (1.0 - smoothstep(0.058, 0.12, fx) * smoothstep(0.058, 0.12, 1.0 - fx)
                        * smoothstep(0.14, 0.24, fy) * smoothstep(0.14, 0.24, 1.0 - fy));
  vec3 blankCol = vec3(0.022, 0.026, 0.034) + vec3(0.055, 0.068, 0.084) * (blankRim * 0.7 + diagHatch) * (0.45 + 0.55 * slitCore);

  // Crisp cool-white vertical glass reflection line traveling smoothly across slot bezels
  float glassSheen = exp(-dScan * dScan * 520.0) * 0.18;
  vec3 wellCol = mix(verifiedCol, blankCol, clamp(isBlank, 0.0, 1.0));
  vec3 dividerCol = vec3(0.016, 0.020, 0.026) + vec3(0.08, 0.095, 0.115) * clamp(wellBorder, 0.0, 1.0) * (0.4 + 0.9 * slitCore);
  vec3 finalEm = (mix(dividerCol, wellCol, inWell) + vec3(0.78, 0.88, 1.0) * glassSheen * inWell * mix(1.0, 0.35, clamp(isBlank, 0.0, 1.0))) * uProvPower;

  // Faint metallic resting sheen even before B3 illuminates the Provenance tray
  s.albedo = vec3(0.024, 0.028, 0.035);
  s.roughness = 0.22;
  s.metallic = 0.12;
  s.emissive = max(finalEm, vec3(0.0));
`;

export const s04Honesty = {
  id: "honesty",
  title: "灯箱下的另一半",
  medium: "architectural",
  enterWith: "shutter-blackout",
  hud: { color: "auto", font: "monoMed", alpha: 0.72 },
  narrative: {
    role: "pivot",
    polarity: "dark",
    connector: "BUT",
    handoff: "Scene 03 暖窗关闸瞬间，摊开的 .science 证据页抽离为背光透射片，滑入冷白暗房灯箱槽位",
    question: "有了 .science 工作台，前沿论文复现就能放心交给 AI 兜底吗？",
    claim: "不能只报最高分：CORE-Bench-Hard 本地自测做到 36/37（含重测 97.30%），但更难的 AstaBench SUPER-Expert 仅 46.30%；无法核验的证据必须如实标为 UNAVAILABLE，查证与审批须留在本地由人把关。",
    evidence: "CORE-Bench-Hard 36/37 (97.30%，含重测)；AstaBench SUPER-Expert 46.30% (45 tasks)；SWE-bench Science 52.10% (62/119)；TB-Science 0.1 69.05% (145/210)。2026.08–12 本地自测、跨模型/指标/任务集、未针对 v1.4.3 全部重跑。",
    source: "aipoch.com/benchmark/open-science (2026.08–12 本地自测) · github.com/aipoch/open-science 诚实原则",
  },
  beats: [
    { delay: 1.2, dur: 2.4, hold: 4.2, page: "36/37" },
    { delay: 0.3, dur: 0.9, hold: 1.8, page: "—" },
    { delay: 0.2, dur: 4.2, hold: 5.6, page: "46.30%" },
    { delay: 0.5, dur: 5.6, hold: 6.8, page: "AUDIT" },
  ],
  notes: [
    "在复现已发表结果的本地自测里，我们做到 36/37，含重测 97.30%。（停一拍，压低声音。）",
    "（滴答骤停，纯静默。）",
    "但不能只报最高分。更难的 AstaBench 只有 46.30%，SWE-bench Science 52.10%，TB-Science 0.1 为 69.05%。",
    "无法核验的证据必须如实标灰。验证记录也仅覆盖发送方检查，远端模型和联网搜索仍会出本机——所以人不能离场。",
  ],

  create(ctx) {
    const stg = ctx.stage({
      fov: 35,
      near: 0.12,
      far: 60,
      ibl: "none",
      env: "darkroom",
      envIntensity: 0.28,
      gobo: {
        type: "slit",
        scale: 0.18,
        bar: 0.14,
        softness: 0.08,
        strength: 0.88,
        offset: [0.0, 0.0],
        plane: [0, 1, 0, 5.2],
        penumbra: 0.014,
        organic: 0.0,
        sway: 0.0,
      },
      bounceColor: 0x3b4d63,
      bounceStrength: 0.14,
      shadow: {
        size: 2048,
        extent: 4.8,
        near: 0.5,
        far: 18,
        dir: [0.42, 0.82, -0.38],
        target: [0.0, 0.35, 0.0],
        dist: 9.0,
        bias: 0.0004,
        radius: 2.2,
        auto: false,
      },
      fog: {
        color: 0x020306,
        density: 0.020,
        height: 0.28,
        base: 0.0,
        sunColor: 0x4b627d,
        sunExp: 6.0,
        sunStrength: 0.10,
      },
      specularAA: 0.88,
      depthTexture: true,
      samples: 4,
      aa: "fxaa",
    });

    const refl = stg.reflection({ planeY: 0, scale: 0.45 });

    // Overhead taut vertical cold-white darkroom slit light veil (never milky)
    const slitVol = stg.volumetrics({
      boundsMin: [-3.4, 0.08, -2.0],
      boundsMax: [3.4, 4.2, 2.2],
      steps: 18,
      density: 0.0062,
      noiseScale: 0.55,
      noiseSpeed: 0.04,
      color: 0x9ab8db,
      colorMixSun: 0.32,
      phasePower: 2.4,
      phaseFloor: 0.32,
      shadowTest: false,
      scale: 0.5,
      fade: 0.85,
      blurRadius: 1.4,
    });

    // B3 localized roving inspection loupe slit-cone gliding horizontally across the isolated Provenance tray
    const scanOrigin = new THREE.Vector3(0.0, 2.05, 0.72);
    const scanDir = new THREE.Vector3(0.0, -1.0, 0.08).normalize();
    const scanVol = stg.volumetrics({
      mode: "cone",
      origin: [scanOrigin.x, scanOrigin.y, scanOrigin.z],
      dir: [scanDir.x, scanDir.y, scanDir.z],
      coneAngle: 0.24,
      coneSoftness: 0.16,
      range: 3.4,
      boundsMin: [-2.85, 0.12, -0.35],
      boundsMax: [2.85, 2.30, 1.95],
      steps: 20,
      density: 0.0,
      noiseScale: 1.4,
      noiseSpeed: 0.09,
      color: 0xcce0f7,
      colorMixSun: 0.18,
      phasePower: 2.6,
      phaseFloor: 0.34,
      shadowTest: false,
      scale: 0.5,
      fade: 0.0,
      blurRadius: 1.25,
    });

    const dust = stg.dust({
      count: 460,
      bounds: [7.6, 3.0, 5.2],
      center: [0.0, 1.25, 0.15],
      size: 0.011,
      color: 0xd2e2f5,
      opacity: 0.42,
      drift: 0.09,
      seed: 20260463,
      goboLit: true,
      shadowTest: false,
      shadowFloor: 0.08,
      cocStrength: 3.8,
      maxPointPx: 20,
      energyBoost: 1.9,
    });

    // Uniforms driving film -> continuous proportion transition, steel shutter position & B3 Provenance loupe
    const uShutterU = { value: 1.02 };
    const uContMix = { value: 0.0 };
    const uUpperPower = { value: 1.0 };
    const uProvDim = { value: 0.0 };
    const uProvPower = { value: 0.0 };
    const uScanU = { value: 0.50 }; // starts centered right over empty unverified slot #2 (0.40..0.60)

    // Honed matte-black anodized darkroom inspection bench with live planar reflection & cool vertical lightbox bounce
    const benchMat = stg.material({
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uShutterU,
        uProvPower,
        uScanU,
      },
      extraFrag: GLSL_MATERIALS + GLSL_OPTICS + GLSL_MATH,
      surface: `
        vec2 p = vWorld.xz;
        surfStone(p * 0.72, vec3(0.014, 0.017, 0.022), vec2(2.2, 2.2), vNormal, s.albedo, s.roughness, s.normal);
        s.roughness = clamp(s.roughness * 0.42, 0.12, 0.34);
        float seam = max(aaLine(fract(p.x * 0.5 + 0.5) - 0.5, 0.008), aaLine(fract(p.y * 0.5 + 0.5) - 0.5, 0.008));
        s.albedo *= 1.0 - seam * 0.45 * smoothstep(10.0, 2.0, length(p));

        vec4 rc = uReflMatrix * vec4(vWorld, 1.0);
        vec2 rUv = clamp(rc.xy / max(rc.w, 1e-4), 0.002, 0.998);
        vec2 jit = vec2(s.normal.x, s.normal.z) * 0.016;
        vec3 reflCol = texture(uReflMap, clamp(rUv + jit, 0.002, 0.998)).rgb;
        vec3 V = normalize(uCamPos - vWorld);
        float fres = fresnelSchlick(max(dot(V, s.normal), 0.0), 0.05);
        float reflAmt = clamp(fres * (1.0 - s.roughness) * 0.84 + 0.10, 0.0, 0.66) * smoothstep(13.0, 2.0, length(p));

        // Physical asymmetric glow pool spilling off the unmasked left portion of the lightbox onto the wet-honed dark bench
        float litRightX = -${(BAND_W * 0.5).toFixed(3)} + uShutterU * ${BAND_W.toFixed(3)};
        float clampedX = clamp(p.x, -${(BAND_W * 0.5).toFixed(3)}, litRightX);
        float dSpill = length(vec2((p.x - clampedX) * 0.72, (p.y - 1.38) * 1.15));
        vec3 spill = vec3(0.11, 0.15, 0.21) * exp(-dSpill * dSpill * 0.95) * smoothstep(-0.05, 0.35, uShutterU);
        float scanX = (uScanU - 0.5) * ${PROV_W.toFixed(3)};
        float dScan = length(vec2((p.x - scanX) * 1.1, (p.y - 1.62) * 1.35));
        spill += vec3(0.14, 0.19, 0.26) * exp(-dScan * dScan * 1.8) * uProvPower;

        s.emissive = reflCol * reflAmt + spill;
        s.ao = smoothstep(14.0, 2.8, length(p)) * 0.78 + 0.22;
      `,
    });
    const benchGeo = new THREE.CircleGeometry(22, 64);
    benchGeo.rotateX(-Math.PI * 0.5);
    const benchMesh = new THREE.Mesh(benchGeo, benchMat);
    benchMesh.receiveShadow = true;
    benchMesh.userData.noShadow = true;
    stg.add(benchMesh);

    // Subtle deep matte vertical acoustic-slat rear darkroom wall far behind chassis (catches crisp faint grazing slit light)
    const wallMat = stg.material({
      extraFrag: GLSL_MATERIALS + GLSL_MATH,
      surface: `
        float ribs = 0.5 + 0.5 * cos(vWorld.x * 24.0);
        s.albedo = vec3(0.015, 0.018, 0.024) * (0.68 + 0.32 * ribs);
        s.roughness = 0.78;
        s.metallic = 0.14;
        float topFade = smoothstep(5.4, 0.6, vWorld.y);
        s.ao = topFade * smoothstep(8.5, 1.4, abs(vWorld.x)) * 0.65 + 0.12;
      `,
    });
    const wallGeo = new THREE.PlaneGeometry(24, 10);
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.position.set(0, 4.4, -3.9);
    wallMesh.receiveShadow = true;
    wallMesh.userData.noShadow = true;
    stg.add(wallMesh);

    // Tactile machined metals (fwidth-bandlimited brushed finishes via Cinema v3.2 GLSL_MATERIALS)
    const chassisMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfBrushedMetal(vWorld.xz * 2.4 + vWorld.xy * 0.6, vec3(0.085, 0.094, 0.108), vec2(18.0, 2.4), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness + 0.10, 0.24, 0.44);
        s.metallic = 0.80;
      `,
    });
    const titaniumBarMat = stg.material({
      extraFrag: GLSL_MATERIALS + GLSL_MATH,
      surface: `
        surfBrushedMetal(vWorld.xz * 4.2, vec3(0.20, 0.22, 0.25), vec2(26.0, 3.0), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness, 0.18, 0.32);
        // Whisper-dim etched benchmark reference hair-ticks along upper front bezel right at 46.30%, 52.10% and 69.05%
        float u = vWorld.x / ${BAND_W.toFixed(4)} + 0.5;
        float isFrontBand = step(0.0, u) * step(u, 1.0) * step(0.45, vNormal.y);
        float t46 = aaLine(u - ${ASTA_RATIO.toFixed(4)}, 0.0022) * isFrontBand;
        float t52 = aaLine(u - ${SWE_RATIO.toFixed(4)}, 0.0017) * isFrontBand;
        float t69 = aaLine(u - ${TB_RATIO.toFixed(4)}, 0.0017) * isFrontBand;
        float tSub = aaLine(fract(u * 20.0 + 0.5) - 0.5, 0.032) * isFrontBand * 0.22;
        s.albedo = mix(s.albedo, vec3(0.62, 0.68, 0.75), clamp(tSub + (t52 + t69) * 0.65, 0.0, 0.85));
        s.emissive = vec3(0.18, 0.62, 0.55) * t46 * 0.68 + vec3(0.32, 0.38, 0.48) * (t52 + t69) * 0.34;
        s.metallic = 0.88;
      `,
    });
    const chromeRailMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfBrushedMetal(vWorld.xy * 8.0, vec3(0.62, 0.66, 0.72), vec2(32.0, 3.2), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness * 0.65, 0.10, 0.22);
        s.metallic = 0.96;
      `,
    });
    // Heavy blackened-steel masking shutter blade: PURE opaque dark anodized finish (ZERO text / labels on score gap)
    const shutterBladeMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfBrushedMetal(vWorld.xz * 3.6, vec3(0.028, 0.032, 0.039), vec2(22.0, 2.8), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness + 0.08, 0.22, 0.38);
        s.metallic = 0.86;
      `,
    });
    const brassNeedleMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfBrushedMetal(vWorld.xz * 6.0, vec3(0.80, 0.62, 0.32), vec2(4.0, 28.0), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness * 0.75, 0.14, 0.26);
        s.metallic = 0.94;
      `,
    });

    const disposables = [benchGeo, wallGeo];
    const track = (g) => { disposables.push(g); return g; };

    // Architectural lightbox plinth & tilted chassis assembly (`front z = +1.14` tilts down to world `y = 0.24`)
    const tableRoot = new THREE.Group();
    tableRoot.position.set(0, 0.52, 0.14);
    tableRoot.rotation.x = TABLE_TILT;
    stg.add(tableRoot);

    // Low recessed dark support pedestal seated strictly underneath the tilted tray (top y = 0.20 < tray bottom) + rear wedge risers
    const plinthGeo = track(buildChamferBlock(4.86, 0.20, 1.88, 0.026, 0.036));
    const plinth = new THREE.Mesh(plinthGeo, chassisMat);
    plinth.position.set(0, 0, -0.06);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    stg.add(plinth);
    const riserGeo = track(buildChamferBlock(4.72, 0.36, 0.56, 0.02, 0.024));
    const riser = new THREE.Mesh(riserGeo, chassisMat);
    riser.position.set(0, 0.14, -0.68);
    riser.castShadow = true;
    riser.receiveShadow = true;
    stg.add(riser);

    // Outer perimeter bezel rails framing recessed upper benchmark & lower provenance bays
    const baseTrayGeo = track(buildChamferBlock(5.36, 0.16, 2.52, 0.024, 0.036));
    const baseTray = new THREE.Mesh(baseTrayGeo, chassisMat);
    baseTray.position.set(0, -0.14, 0.06);
    baseTray.castShadow = true;
    baseTray.receiveShadow = true;
    tableRoot.add(baseTray);

    const frameTopGeo = track(buildChamferBlock(5.36, 0.088, 0.28, 0.016, 0.02));
    const frameTop = new THREE.Mesh(frameTopGeo, chassisMat);
    frameTop.position.set(0, 0.0, -1.04);
    frameTop.castShadow = true;
    frameTop.receiveShadow = true;
    tableRoot.add(frameTop);

    const frameBotGeo = track(buildChamferBlock(5.36, 0.088, 0.24, 0.016, 0.02));
    const frameBot = new THREE.Mesh(frameBotGeo, chassisMat);
    frameBot.position.set(0, 0.0, 1.14);
    frameBot.castShadow = true;
    frameBot.receiveShadow = true;
    tableRoot.add(frameBot);

    const frameSideGeo = track(buildChamferBlock(0.32, 0.092, 2.46, 0.016, 0.02));
    const frameL = new THREE.Mesh(frameSideGeo, chassisMat);
    frameL.position.set(-2.52, 0.0, 0.06);
    frameL.castShadow = true;
    frameL.receiveShadow = true;
    tableRoot.add(frameL);

    // Wider matte-black right pocket housing the parked steel shutter blade outside the upper bay at B0
    const pocketGeo = track(buildChamferBlock(0.42, 0.092, 2.46, 0.016, 0.02));
    const frameR = new THREE.Mesh(pocketGeo, chassisMat);
    frameR.position.set(2.56, 0.0, 0.06);
    frameR.castShadow = true;
    frameR.receiveShadow = true;
    tableRoot.add(frameR);

    // Thick solid raised titanium-steel bulkhead crossbar physically dividing Benchmark Scale (top) vs Provenance Audit (bottom)
    const bulkheadGeo = track(buildChamferBlock(4.92, 0.118, 0.18, 0.016, 0.01));
    const bulkhead = new THREE.Mesh(bulkheadGeo, titaniumBarMat);
    bulkhead.position.set(0, 0.008, 0.21);
    bulkhead.castShadow = true;
    bulkhead.receiveShadow = true;
    tableRoot.add(bulkhead);

    // UPPER BAY frosted milk-glass optical panel (37 contact-film frames -> continuous proportion band)
    const upperGeo = track(new THREE.PlaneGeometry(BAND_W, BAND_H));
    upperGeo.rotateX(-Math.PI * 0.5);
    const upperMat = stg.material({
      varyings: "out vec2 vLocalUv;",
      uniforms: { uShutterU, uContMix, uUpperPower, uProvDim },
      displace: `vLocalUv = vec2(pos.x / ${BAND_W.toFixed(4)} + 0.5, 0.5 - pos.z / ${BAND_H.toFixed(4)});`,
      extraFrag: GLSL_MATH,
      surface: UPPER_GLASS_SURFACE,
    });
    const upperPanel = new THREE.Mesh(upperGeo, upperMat);
    upperPanel.position.set(0, 0.024, BAND_Z);
    upperPanel.receiveShadow = true;
    upperPanel.userData.noShadow = true;
    tableRoot.add(upperPanel);

    // Twin precision horizontal brushed-steel guide rods & end pillow blocks supporting the motorized shutter gate
    const railGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 5.18, 16));
    railGeo.rotateZ(Math.PI * 0.5);
    for (const rz of [-0.90, 0.14]) {
      const rail = new THREE.Mesh(railGeo, chromeRailMat);
      rail.position.set(0.06, 0.105, rz);
      rail.castShadow = true;
      tableRoot.add(rail);
    }
    const blockGeo = track(buildChamferBlock(0.09, 0.09, 0.09, 0.012, 0.012));
    for (const bx of [-2.46, 2.52]) {
      for (const bz of [-0.90, 0.14]) {
        const blk = new THREE.Mesh(blockGeo, titaniumBarMat);
        blk.position.set(bx, 0.06, bz);
        blk.castShadow = true;
        tableRoot.add(blk);
      }
    }

    // Motorized heavy anodized black-steel masking shutter blade (left edge tracks `uShutterU * BAND_W - BAND_W/2`)
    const bladeW = BAND_W * (1.0 - ASTA_RATIO) + 0.14; // cleanly seals full right 53.70% with zero light leak
    const shutterGroup = new THREE.Group();
    tableRoot.add(shutterGroup);

    const bladeGeo = track(buildChamferBlock(bladeW, 0.062, BAND_H + 0.08, 0.010, 0.008));
    const bladeMesh = new THREE.Mesh(bladeGeo, shutterBladeMat);
    bladeMesh.position.set(bladeW * 0.5, 0.044, BAND_Z);
    bladeMesh.castShadow = true;
    bladeMesh.receiveShadow = true;
    shutterGroup.add(bladeMesh);

    // Recessed vertical stiffening rib channels machined subtly across upper steel shutter back
    const ribGeo = track(buildChamferBlock(0.032, 0.018, BAND_H + 0.02, 0.004, 0.004));
    for (const rx of [0.16, 0.62, 1.18, 1.74, 2.26]) {
      const rib = new THREE.Mesh(ribGeo, chassisMat);
      rib.position.set(rx, 0.100, BAND_Z);
      rib.castShadow = true;
      shutterGroup.add(rib);
    }

    // Twin linear bearing runner sleeves hugging the chrome rails + fine machined brass calibration index edge at x = 0
    const collarGeo = track(buildChamferBlock(0.18, 0.068, 0.095, 0.010, 0.014));
    for (const cz of [-0.90, 0.14]) {
      const collar = new THREE.Mesh(collarGeo, titaniumBarMat);
      collar.position.set(0.09, 0.072, cz);
      collar.castShadow = true;
      shutterGroup.add(collar);
    }
    const knifeGeo = track(buildChamferBlock(0.020, 0.074, BAND_H + 0.12, 0.004, 0.002));
    const knifeEdge = new THREE.Mesh(knifeGeo, brassNeedleMat);
    knifeEdge.position.set(0.008, 0.040, BAND_Z);
    knifeEdge.castShadow = true;
    shutterGroup.add(knifeEdge);

    // LOWER BAY isolated Provenance inspection tray (5 wells: 3 verified, 2 honest dark empty blanks)
    const provGeo = track(new THREE.PlaneGeometry(PROV_W, PROV_H));
    provGeo.rotateX(-Math.PI * 0.5);
    const provMat = stg.material({
      varyings: "out vec2 vLocalUv;",
      uniforms: { uProvPower, uScanU },
      displace: `vLocalUv = vec2(pos.x / ${PROV_W.toFixed(4)} + 0.5, 0.5 - pos.z / ${PROV_H.toFixed(4)});`,
      extraFrag: GLSL_MATH,
      surface: PROV_GLASS_SURFACE,
    });
    const provPanel = new THREE.Mesh(provGeo, provMat);
    provPanel.position.set(0, 0.024, PROV_Z);
    provPanel.receiveShadow = true;
    provPanel.userData.noShadow = true;
    tableRoot.add(provPanel);

    // Physical milled metallic divider fins rising cleanly between the 5 lower Provenance wells
    const finGeo = track(buildChamferBlock(0.036, 0.042, PROV_H + 0.04, 0.005, 0.003));
    for (let k = 1; k < 5; k++) {
      const fx = -PROV_W * 0.5 + (k / 5) * PROV_W;
      const fin = new THREE.Mesh(finGeo, chassisMat);
      fin.position.set(fx, 0.018, PROV_Z);
      fin.castShadow = true;
      tableRoot.add(fin);
    }

    // Engraved world-space label resting strictly inside center empty dark Provenance slot #2 (`UNAVAILABLE`, 0 CanvasTextures)
    const unavailLabel = ctx.text("UNAVAILABLE", {
      font: "monoMed",
      size: 32,
      color: "#b4c1d2",
      tracking: 0.06,
      align: "center",
      valign: "middle",
      raster: 2.0,
    });
    const unavailNode = unavailLabel.in3D(0.0026);
    unavailNode.position.set(0.0, 0.038, PROV_Z);
    unavailNode.rotation.x = -Math.PI * 0.5;
    tableRoot.add(unavailNode);

    // Overhead dark-aluminum inspection slit-lamp carriage rail (carries physical sliding lamp head synced to `pointer()`)
    const gantryRailGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 5.4, 16));
    gantryRailGeo.rotateZ(Math.PI * 0.5);
    const gantryRail = new THREE.Mesh(gantryRailGeo, chassisMat);
    gantryRail.position.set(0, 2.08, 0.56);
    stg.add(gantryRail);

    const lampHead = new THREE.Group();
    lampHead.position.set(0, 2.02, 0.64);
    stg.add(lampHead);
    const hoodGeo = track(buildChamferBlock(0.46, 0.10, 0.22, 0.014, 0.018));
    const hoodMesh = new THREE.Mesh(hoodGeo, titaniumBarMat);
    lampHead.add(hoodMesh);

    // Subtle 4-shot darkroom architectural director choreography
    const director = stg.director(
      [
        // B0: Balanced low architectural establishing shot over the glowing 37-frame perforated contact-film strip
        { beat: 0, at: 0.0, pos: [-0.36, 2.72, 4.92], target: [0.0, 0.42, 0.02], focus: [0.0, 0.48, -0.18], fov: 36, roll: 0.0, aperture: 0.26, maxBlur: 0.0044 },
        { beat: 0, at: 6.2, pos: [0.08, 2.56, 4.62], target: [0.0, 0.42, -0.02], focus: [0.0, 0.48, -0.22], fov: 35, roll: 0.0, aperture: 0.28, maxBlur: 0.0046, ease: ease.out3 },
        // B1: Tight brisk axial push tracking the violent horizontal black-steel shutter slam stopping dead on 46.30%
        { beat: 1, at: 0.35, pos: [0.22, 2.34, 4.18], target: [0.08, 0.44, -0.16], focus: [-0.17, 0.48, -0.22], fov: 34, roll: 0.0, aperture: 0.30, maxBlur: 0.0046 },
        { beat: 1, at: 2.2, pos: [-0.14, 2.38, 4.30], target: [-0.04, 0.44, -0.14], focus: [-0.17, 0.48, -0.22], fov: 34, roll: 0.0, aperture: 0.30, maxBlur: 0.0046 },
        // B2: Wide solemn pullback revealing the sheer dead weight of the unlabeled 53.70% dark steel blade
        { beat: 2, at: 2.0, pos: [-0.54, 2.62, 4.92], target: [0.0, 0.42, -0.06], focus: [-0.12, 0.48, -0.18], fov: 36, roll: 0.004, aperture: 0.26, maxBlur: 0.0044 },
        { beat: 2, at: 8.6, pos: [0.02, 2.66, 4.98], target: [0.0, 0.42, 0.02], focus: [0.0, 0.48, 0.0], fov: 36, roll: 0.0, aperture: 0.26, maxBlur: 0.0044 },
        // B3: Lower tilted shift centering both bays while bringing the isolated lower Provenance audit slots forward
        { beat: 3, at: 2.2, pos: [0.28, 2.48, 4.66], target: [0.0, 0.38, 0.28], focus: [0.0, 0.36, 0.68], fov: 35, roll: 0.0, aperture: 0.32, maxBlur: 0.0048 },
        { beat: 3, at: 10.6, pos: [0.0, 2.42, 4.52], target: [0.0, 0.38, 0.32], focus: [0.0, 0.36, 0.68], fov: 35, roll: 0.0, aperture: 0.32, maxBlur: 0.0048 },
      ],
      {
        beats: s04Honesty.beats,
        spline: true,
        hand: { ampX: 0.012, ampY: 0.009, ampRot: 0.0007, speed: 0.38, weight: 0.48, seed: 37 },
      }
    );

    // Centered top darkroom editorial typography (alternates cleanly against S03 left column & S05 left rail)
    const ov = new Overlay(ctx.gfx, ctx.view);
    const cBright = "#eef3fa";
    const cMid = "#c2cedc";
    const cDim = "#8f9cad";

    // B0 (`Raw: 42`, delay: 1.2s)
    const b0Num = ov.add(ctx.text("36 / 37", {
      x: 960, y: 74, size: 74, font: "monoBold", color: cBright,
      align: "center", valign: "top", tracking: -0.02,
    }));
    const b0Head = ov.add(ctx.text("论文复现，能交给 AI 兜底？", {
      x: 960, y: 162, size: 40, font: "cjkBold", color: "#dfe6f0",
      align: "center", valign: "top",
    }));
    const b0Cite = ov.add(ctx.text("CORE-Bench-Hard 本地自测（含重测）", {
      x: 960, y: 222, size: 20, font: "cjk", color: cDim,
      align: "center", valign: "top", tracking: 0.03,
    }));

    // B1 (`Raw: 0` — ZERO text, pure silent mechanical shutter slam!)

    // B2 (`Raw: 63`, 56 / 19 = 2.95x >= 2.2x)
    const b2Head = ov.add(ctx.text("前沿复现，仅 46.30%", {
      x: 960, y: 80, size: 56, font: "cjkBold", color: cBright,
      align: "center", valign: "top",
    }));
    const b2Sub = ov.add(ctx.text("AstaBench SUPER-Expert", {
      x: 960, y: 160, size: 22, font: "monoMed", color: cMid,
      align: "center", valign: "top", tracking: 0.04,
    }));
    const b2Scope = ov.add(ctx.text("26.08–12 自测 · 跨模型/指标/任务 · 非全量 v1.4.3", {
      x: 960, y: 198, size: 19, font: "cjk", color: cDim,
      align: "center", valign: "top", tracking: 0.02,
    }));

    // B3 (`Raw: 33` overlay + `UNAVAILABLE` worldText inside isolated Provenance blank well; scale ratio ~2.45x >= 2.2x)
    const b3Head = ov.add(ctx.text("无法核验的，标为 UNAVAILABLE。\n查证与审批，留在本地归你。", {
      x: 960, y: 78, size: 54, font: "cjkBold", color: cBright,
      align: "center", valign: "top", leading: 1.22,
    }));

    const clearGroup = (arr) => arr.forEach((t) => t.show(0));
    let userScan = false;
    let scanTarget = 0.50;
    let scanSmooth = 0.50;
    let lastT = 0;
    let slamStartSfx = false;
    let slamHitSfx = false;
    let provOnSfx = false;

    const cSunCold = new THREE.Color(0xc5daf2);
    const cSkyDark = new THREE.Color(0x0c131e);
    const cGndDark = new THREE.Color(0x030508);

    return {
      pointer(kind, px, _py, s) {
        if (s.beat < 3) return false;
        const nx = clamp((px / 1920 - 0.14) / 0.72, 0.05, 0.95);
        if (kind === "down") {
          userScan = true;
          scanTarget = nx;
          ctx.audio?.sfx?.("tick", { gain: 0.14 });
          return true;
        }
        if (kind === "move") {
          userScan = true;
          scanTarget = nx;
          return false;
        }
        return false;
      },

      update(s) {
        const t = s.t || 0;
        const dt = clamp(t - lastT || 1 / 60, 0.001, 0.05);
        lastT = t;

        const p0 = s.p[0] || 0;
        const p1 = s.p[1] || 0;
        const p2 = s.p[2] || 0;
        const p3 = s.p[3] || 0;
        const since1 = s._since?.[1] ?? (s.beat >= 1 ? 30 : 0);
        const since2 = s._since?.[2] ?? (s.beat >= 2 ? 30 : 0);
        const since3 = s._since?.[3] ?? (s.beat >= 3 ? 30 : 0);
        const sceneExit = s.exit ? clamp(s.exit * 4.5, 0, 1) : 0;

        // Weighted rapid steel shutter slam in B1 stopping dead on 46.30% (`0.4630`) with imperceptible mechanical rebound
        let slam = 0;
        if (s.beat === 1) {
          const core = ease.in3(clamp(p1 / 0.90, 0, 1));
          const seat = p1 > 0.90 ? Math.sin(((p1 - 0.90) / 0.10) * Math.PI) * 0.0045 : 0;
          slam = clamp(core - seat, 0, 1);
        } else if (s.beat > 1) {
          slam = 1;
        }

        if (s.beat === 1 && p1 > 0.03 && !slamStartSfx) {
          slamStartSfx = true;
          ctx.audio?.sfx?.("whoosh", { gain: 0.14 });
        }
        if (s.beat === 1 && p1 >= 0.89 && !slamHitSfx) {
          slamHitSfx = true;
          ctx.audio?.sfx?.("thud", { gain: 0.42 });
          ctx.audio?.sfx?.("tick", { gain: 0.24 });
        }
        if (s.beat === 3 && since3 > 0.18 && !provOnSfx) {
          provOnSfx = true;
          ctx.audio?.sfx?.("tick", { gain: 0.15 });
        }

        // Parked just clear right of upper bay at B0 (1.015) -> clamped hard on 0.4630 from end of B1 onward
        const shutterU = lerp(1.018, ASTA_RATIO, slam);
        uShutterU.value = shutterU;
        shutterGroup.position.x = -BAND_W * 0.5 + shutterU * BAND_W;
        uContMix.value = s.beat < 1 ? 0 : s.beat > 1 ? 1 : smoothRange(0.74, 0.94, p1);
        uUpperPower.value = smoothRange(0.0, 0.55, s._since?.[0] ?? 30) * 1.05;

        // B3 physically independent Provenance inspection tray ignition & roving slit scanner
        const provOn = s.beat < 3 ? 0 : ease.out3(smoothRange(0.0, 0.72, since3));
        uProvPower.value = provOn;
        uProvDim.value = provOn * 0.86;

        // At settled static render (p3 === 1 and !userScan), rest slit light cleanly framing empty center slot #2 (`UNAVAILABLE`)
        const autoScan = p3 >= 0.999 ? 0.50 : 0.50 + Math.sin(t * 0.48) * 0.34;
        const tgt = userScan ? scanTarget : autoScan;
        scanSmooth = p3 >= 0.999 && !userScan ? 0.50 : damp(scanSmooth, tgt, 6.5, dt);
        uScanU.value = scanSmooth;
        const lampX = (scanSmooth - 0.5) * PROV_W;
        lampHead.position.x = lampX;
        scanOrigin.set(lampX, 1.98, 0.66);
        scanVol.set({
          origin: [scanOrigin.x, scanOrigin.y, scanOrigin.z],
          density: provOn * 0.024,
          fade: provOn,
        });

        // Subtle crisp in-world `UNAVAILABLE` etching exclusively inside empty unverified Provenance slot #2
        unavailLabel.show(provOn > 0.04 ? provOn : 0, { style: crispFade(0) });

        director.update(s);
        // Micro camera impulse strictly upon heavy steel shutter latch impact in B1 (`since1 = 0.3 + 0.9*0.9 = 1.11s`)
        if (s.beat === 1 && since1 >= 1.11 && since1 < 2.2) {
          const shk = cameraShake(since1, 1.11, {
            ampX: 0.042,
            ampY: 0.026,
            ampRot: 0.002,
            decay: 11,
            freq: 28,
            seed: 46,
          });
          const cam = stg.cam || stg.camera;
          if (cam) {
            cam.position.x += shk.x;
            cam.position.y += shk.y;
          }
        }

        stg.setLight({
          dir: [0.38, 0.84, -0.38],
          color: cSunCold,
          intensity: lerp(1.18, 0.94, slam),
          sky: cSkyDark,
          ground: cGndDark,
          rim: cSunCold,
          fogColor: 0x020306,
          fogDensity: 0.019,
          fogSunColor: 0x455a74,
        });
        slitVol.set({
          density: lerp(0.0068, 0.0034, slam * 0.6 + provOn * 0.4),
          fade: lerp(0.86, 0.42, provOn),
        });
        dust.setOpacity(lerp(0.38, 0.52, provOn));

        // B0 copy (waits through 1.2s delay via p0)
        const o0 = Math.max(s.beat >= 1 ? smoothRange(0.0, 0.16, since1) : 0, sceneExit);
        if (p0 <= 0.002 || o0 >= 0.99) clearGroup([b0Num, b0Head, b0Cite]);
        else {
          b0Num.show(clamp(p0 * 1.9, 0, 1), { q: o0, style: crispFade(8) });
          b0Head.show(clamp((p0 - 0.14) * 1.7, 0, 1), { q: o0, style: editorialRise(16, 2.8) });
          b0Cite.show(clamp((p0 - 0.30) * 1.9, 0, 1), { q: o0, style: crispFade(6) });
        }

        // B1: deliberately ZERO text blocks (silent pure-visual mechanical shutter slam breather)

        // B2 copy (`前沿复现，仅 46.30%` + scope disclosure)
        const o2 = Math.max(s.beat >= 3 ? smoothRange(0.0, 0.32, since3) : 0, sceneExit);
        if (s.beat < 2 || p2 <= 0.002 || o2 >= 0.99) clearGroup([b2Head, b2Sub, b2Scope]);
        else {
          b2Head.show(clamp(p2 * 2.0, 0, 1), { q: o2, style: editorialRise(16, 2.8) });
          b2Sub.show(clamp((p2 - 0.16) * 2.2, 0, 1), { q: o2, style: crispFade(6) });
          b2Scope.show(clamp((p2 - 0.28) * 2.4, 0, 1), { q: o2, style: crispFade(6) });
        }

        // B3 copy (waits through 0.5s delay via p3)
        if (s.beat < 3 || p3 <= 0.002 || sceneExit >= 0.99) {
          b3Head.show(0);
        } else {
          b3Head.show(clamp(p3 * 2.2, 0, 1), { by: "line", stagger: 0.18, q: sceneExit, style: editorialRise(18, 3.0) });
        }
      },

      render(out, s) {
        stg.updateShadow();
        refl.render([benchMesh]);
        stg.render(out, s, {
          clearColor: 0x020306,
          clearAlpha: 1,
          forceDepth: true,
          post: {
            ao: 0.62,
            aoRadius: 0.55,
            aoBias: 0.026,
            exposure: 1.0,
            bloom: 0.22,
            threshold: 0.92,
            halation: 0.18,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.22,
            saturation: 1.04,
            vignette: 0.34,
            grain: 0.015,
            time: s?.t || 0,
          },
        });
        ov.render(out);
      },

      dispose() {
        stg.dispose();
        for (const g of disposables) g.dispose();
        for (const t of [unavailLabel, b0Num, b0Head, b0Cite, b2Head, b2Sub, b2Scope, b3Head]) {
          t.dispose();
        }
      },
    };
  },
};
