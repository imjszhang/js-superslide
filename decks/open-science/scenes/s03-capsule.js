/**
 * Scene 03 · `capsule` (`medium: "tactile"`, Stage 2 Flagship Hero — Cinema v3.1)
 *
 * Real-world sunlit architectural research atelier — ZERO 3D CanvasTexture plaques,
 * ZERO dark-void sci-fi emissive glow. Showcases Cinema v3.0 + v3.1 physical optics:
 *   1. `stage.sky()` HDR daylight morning-to-golden-hour cloud sky outside a recessed oak mullion window
 *      + fixed-frame distance-softened `gobo: "window"` with swaying exterior foliage dapple + 3-way warm oak bounce
 *   2. `stage.volumetrics()` half-res IGN-dithered 3D volumetric Tyndall light curtain locked to `uShadowMap` & `stageGobo()`
 *      + `stage.dust({ goboLit: true })` optical CoC energy-conserving golden motes synced to director rack-focus
 *   3. `GLSL_MATERIALS` non-emissive tactile surfaces (`surfPlaster`, `surfWood`, `surfPaper`, `surfBrushedMetal`)
 *   4. Native 2-pass screen-space refraction (`userData.refractive = true` + `refractBack`) on thick
 *      chamfered clear crown-glass archival seal lids with machined brass barrel hinges & beveled security screen
 *   5. `stage.director()` Catmull-Rom 4-shot cinema spline camera rig with auto rack-focus DoF
 *      + `beatTimeline`, `staggeredCue`, `ballisticBounce`, and `cameraShake` physical motion
 *   6. `stage.worldText()` lit, gobo-shaded, shadow-receiving serif archival typography printed directly
 *      onto the cotton folio cover beneath the refracting crown-glass block
 */

import * as THREE from "three";
import {
  ballisticBounce,
  beatTimeline,
  cameraShake,
  clamp,
  damp,
  ease,
  lerp,
  smoothRange,
  spring,
  staggeredCue,
  Overlay,
  GLSL_MATH,
  GLSL_MATERIALS,
  GLSL_MEDIUM,
  GLSL_OPTICS,
  createInstancedField,
  mergeGeometries,
  seededRandom,
} from "superslide";
import { beatSpan, crispFade, editorialRise } from "../lookdev.js";

const EASEL_TILT = 0.39; // ~22.3 deg architect drafting pitch for crisp ink readability & zero 3d-angle squash

function wireStageUniforms(stg, extra = {}) {
  const out = {};
  for (const [k, v] of Object.entries(stg.sharedUniforms)) out[k] = v;
  for (const [k, v] of Object.entries(extra)) {
    out[k] = v && typeof v === "object" && "value" in v ? v : { value: v };
  }
  return out;
}

/** Heavy chamfered rectangular block extruded symmetrically with crisp 45-deg optical bevels. */
function buildChamferSlabGeo(w, h, d, bevel = 0.035, cornerR = 0.04) {
  const hw = w * 0.5 - bevel;
  const hd = d * 0.5 - bevel;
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
    depth: Math.max(0.004, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
  // Normalize planar top UVs to [0, 1] across (x, z) for clean paper/fiber mapping
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getZ(i) / d + 0.5);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Architectural reading wedge plinth seated flush on desk `y = 0`, top sloped by `EASEL_TILT`. */
function buildReadingCradleGeo(w = 1.94, d = 1.56, frontH = 0.08, tilt = EASEL_TILT) {
  const backH = frontH + Math.tan(tilt) * d;
  const shape = new THREE.Shape();
  const hd = d * 0.5;
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(hd, frontH);
  shape.lineTo(-hd, backH);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: w - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.rotateY(-Math.PI * 0.5);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** Machined brushed-brass side clamp rail with twin turned knurled thumbscrews. */
function buildClampBarGeo(d = 1.48) {
  const bar = buildChamferSlabGeo(0.145, 0.245, d, 0.018, 0.02);
  const lip = buildChamferSlabGeo(0.20, 0.042, d - 0.06, 0.008, 0.012);
  lip.translate(0.028, 0.225, 0);

  const knobProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.036, 0.045),
    new THREE.Vector2(0.062, 0.055),
    new THREE.Vector2(0.062, 0.105),
    new THREE.Vector2(0.048, 0.118),
    new THREE.Vector2(0.0, 0.118),
  ];
  const knobA = new THREE.LatheGeometry(knobProfile, 20);
  knobA.translate(0.0, 0.245, -0.44);
  const knobB = new THREE.LatheGeometry(knobProfile, 20);
  knobB.translate(0.0, 0.245, 0.44);

  return mergeGeometries([bar, lip, knobA, knobB], { disposeInputs: true });
}

/** Recessed sunlit atelier rear wall leaving a large right-side window opening (`x: 1.55 .. 6.2`). */
function buildAtelierRoom(stg, plasterMat, frameWoodMat) {
  const group = new THREE.Group();
  const wallZ = -3.45;
  const wallThick = 0.28;

  const addBox = (w, h, d, x, y, z, mat, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // Left expansive cream lime-plaster wall canvas (quiet ground behind editorial ink headline)
  addBox(12.2, 7.6, wallThick, -4.55, 3.3, wallZ, plasterMat, false);
  // Lower sill wall beneath right tall window
  addBox(6.8, 1.38, wallThick, 4.95, 0.20, wallZ, plasterMat, false);
  // Upper lintel header above window
  addBox(6.8, 2.2, wallThick, 4.95, 5.45, wallZ, plasterMat, false);
  // Far right vertical return pier
  addBox(4.0, 7.6, wallThick, 8.2, 3.3, wallZ, plasterMat, false);
  // Subtle angled left side enclosure wall to keep bounce & frame edge enclosed
  const sideWall = addBox(0.28, 7.6, 12.0, -6.2, 3.3, 1.5, plasterMat, false);
  sideWall.receiveShadow = true;

  // Slender architectural warm-oak wainscot ledge & structural pilaster tucked clean left of headline
  addBox(13.8, 0.08, 0.14, -5.35, 0.89, wallZ + 0.16, frameWoodMat, true);
  addBox(0.20, 7.2, 0.22, -5.05, 3.3, wallZ + 0.18, frameWoodMat, true);

  // Deep oak window jambs & sill (`x = 1.55 .. 6.2, y = 0.89 .. 4.35`)
  const winL = 1.55;
  const winR = 6.20;
  const winB = 0.89;
  const winT = 4.35;
  const winW = winR - winL;
  const winH = winT - winB;
  const winCx = (winL + winR) * 0.5;
  const winCy = (winB + winT) * 0.5;

  addBox(winW + 0.28, 0.11, 0.44, winCx, winB + 0.03, wallZ + 0.08, frameWoodMat, true);
  addBox(winW + 0.24, 0.12, 0.36, winCx, winT - 0.04, wallZ + 0.02, frameWoodMat, true);
  addBox(0.14, winH, 0.38, winL + 0.06, winCy, wallZ + 0.03, frameWoodMat, true);
  addBox(0.14, winH, 0.38, winR - 0.06, winCy, wallZ + 0.03, frameWoodMat, true);

  // Fine atelier window mullions (vertical + horizontal) framing drifting live sky clouds
  for (let i = 1; i <= 3; i++) {
    const mx = lerp(winL, winR, i / 4);
    addBox(0.055, winH, 0.12, mx, winCy, wallZ - 0.02, frameWoodMat, true);
  }
  for (let j = 1; j <= 2; j++) {
    const my = lerp(winB, winT, j / 3);
    addBox(winW, 0.055, 0.12, winCx, my, wallZ - 0.02, frameWoodMat, true);
  }

  stg.add(group);
  return {
    group,
    dispose() {
      group.traverse((o) => {
        if (o.isMesh) o.geometry.dispose();
      });
    },
  };
}

/** Paired machined brass rear barrel-hinge bases bolted onto the titanium plate behind the dossier (`y = 0.112, z = -0.665`). */
function buildHingeBaseGeo() {
  const parts = [];
  for (const cx of [-0.50, 0.50]) {
    const foot = buildChamferSlabGeo(0.24, 0.022, 0.10, 0.004, 0.006);
    foot.translate(cx, 0.036, -0.64);
    const riserL = new THREE.BoxGeometry(0.064, 0.072, 0.052);
    riserL.translate(cx - 0.074, 0.078, -0.664);
    const riserR = new THREE.BoxGeometry(0.064, 0.072, 0.052);
    riserR.translate(cx + 0.074, 0.078, -0.664);
    const knuckL = new THREE.CylinderGeometry(0.028, 0.028, 0.066, 16);
    knuckL.rotateZ(Math.PI * 0.5);
    knuckL.translate(cx - 0.074, 0.112, -0.664);
    const knuckR = new THREE.CylinderGeometry(0.028, 0.028, 0.066, 16);
    knuckR.rotateZ(Math.PI * 0.5);
    knuckR.translate(cx + 0.074, 0.112, -0.664);
    const pin = new THREE.CylinderGeometry(0.015, 0.015, 0.242, 12);
    pin.rotateZ(Math.PI * 0.5);
    pin.translate(cx, 0.112, -0.664);
    parts.push(foot, riserL, riserR, knuckL, knuckR, pin);
  }
  return mergeGeometries(parts, { disposeInputs: true });
}

/** Paired center hinge knuckles + brass glass clamping saddles attached inside `glassPivot` (`origin = hinge pin`). */
function buildHingeLeafGeo() {
  const parts = [];
  for (const cx of [-0.50, 0.50]) {
    const centerKnuck = new THREE.CylinderGeometry(0.030, 0.030, 0.076, 16);
    centerKnuck.rotateZ(Math.PI * 0.5);
    centerKnuck.translate(cx, 0.0, -0.004);
    const spine = new THREE.BoxGeometry(0.112, 0.184, 0.026);
    spine.translate(cx, 0.088, 0.008);
    const botStrap = buildChamferSlabGeo(0.118, 0.020, 0.145, 0.004, 0.006);
    botStrap.translate(cx, -0.006, 0.068);
    const topStrap = buildChamferSlabGeo(0.118, 0.020, 0.145, 0.004, 0.006);
    topStrap.translate(cx, 0.168, 0.068);
    const capScrew = new THREE.CylinderGeometry(0.018, 0.018, 0.014, 12);
    capScrew.translate(cx, 0.188, 0.088);
    parts.push(centerKnuck, spine, botStrap, topStrap, capScrew);
  }
  return mergeGeometries(parts, { disposeInputs: true });
}

/** Two-tone credential token geometry: tall outer machined brass collar + recessed vermilion enamel core + index lug. */
function buildKeyTokenGeo() {
  const outer = new THREE.TorusGeometry(0.125, 0.030, 14, 28);
  outer.rotateX(Math.PI * 0.5);
  const core = new THREE.CylinderGeometry(0.104, 0.104, 0.038, 28);
  const notch = new THREE.BoxGeometry(0.086, 0.046, 0.040);
  notch.translate(0.124, 0, 0);
  return mergeGeometries([outer, core, notch], { disposeInputs: true });
}

/** Graceful flat-crowned brass drafting ribbon sweeping gently across the sunlit front oak apron from original to Fork. */
function buildBrassArcGeo() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.018, 0.68),
    new THREE.Vector3(0.32, 0.018, 1.06),
    new THREE.Vector3(0.68, 0.018, 1.06),
    new THREE.Vector3(1.0, 0.018, 0.68),
  ]);
  return new THREE.TubeGeometry(curve, 64, 0.018, 12, false);
}

/** Complete tactile archival `.science` dossier assembly grounded flush on `y = 0`. */
function createDossierRig(
  stg,
  { cradleMat, brassMat, titaniumMat, folioMat, coverMat, glassMat, labelBlock, badgeBlock }
) {
  const root = new THREE.Group();

  // Wide solid drafting cradle (2.22m) so brass clamps ride physically on the wood when unlocked — zero floating bars
  const cradleGeo = buildReadingCradleGeo(2.22, 1.60, 0.08, EASEL_TILT);
  const cradle = new THREE.Mesh(cradleGeo, cradleMat);
  cradle.castShadow = true;
  cradle.receiveShadow = true;
  root.add(cradle);

  // Brass corner registration pins anchored on top face of the tilted reading cradle
  const deckGroup = new THREE.Group();
  const midH = 0.08 + Math.tan(EASEL_TILT) * (1.60 * 0.5) + 0.022;
  deckGroup.position.set(0, midH, 0);
  deckGroup.rotation.x = EASEL_TILT;
  root.add(deckGroup);

  // Twin recessed titanium slide rods mounted straight onto the sloped cradle top beneath left/right clamps
  const guideGeo = new THREE.CylinderGeometry(0.014, 0.014, 2.14, 10);
  guideGeo.rotateZ(Math.PI * 0.5);
  const guideA = new THREE.Mesh(guideGeo, titaniumMat);
  guideA.position.set(0, 0.014, -0.44);
  const guideB = new THREE.Mesh(guideGeo, titaniumMat);
  guideB.position.set(0, 0.014, 0.44);
  deckGroup.add(guideA, guideB);

  const plateGeo = buildChamferSlabGeo(1.74, 0.042, 1.36, 0.012, 0.028);
  const plateMesh = new THREE.Mesh(plateGeo, titaniumMat);
  plateMesh.castShadow = true;
  plateMesh.receiveShadow = true;
  deckGroup.add(plateMesh);

  const folioGeo = buildChamferSlabGeo(1.66, 0.032, 1.28, 0.008, 0.018);
  const folioMesh = new THREE.Mesh(folioGeo, folioMat);
  folioMesh.position.y = 0.042;
  folioMesh.castShadow = true;
  folioMesh.receiveShadow = true;
  deckGroup.add(folioMesh);

  const coverGroup = new THREE.Group();
  coverGroup.position.y = 0.074;
  deckGroup.add(coverGroup);

  const coverGeo = buildChamferSlabGeo(1.60, 0.034, 1.22, 0.008, 0.014);
  const coverMesh = new THREE.Mesh(coverGeo, coverMat);
  coverMesh.castShadow = true;
  coverMesh.receiveShadow = true;
  coverGroup.add(coverMesh);

  // 4 subtle machined brass corner rivets pinning the cotton cover sheet
  const rivetGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.016, 16);
  const rivetPositions = [
    [-0.68, 0.036, -0.49],
    [0.68, 0.036, -0.49],
    [-0.68, 0.036, 0.49],
    [0.68, 0.036, 0.49],
  ];
  for (const [rx, ry, rz] of rivetPositions) {
    const rv = new THREE.Mesh(rivetGeo, brassMat);
    rv.position.set(rx, ry, rz);
    rv.castShadow = true;
    coverGroup.add(rv);
  }

  // Real shadowed, gobo-lit 3D world ink printed cleanly inside the double engraved cotton border rule
  if (labelBlock) {
    const lg = labelBlock.inStage(stg, 0.0041, { shadowWeight: 0.78, fogWeight: 0.9, polygonOffset: true, renderOrder: 2 });
    lg.rotation.x = -Math.PI * 0.5;
    lg.position.set(0, 0.038, -0.05);
    coverGroup.add(lg);
  }
  if (badgeBlock) {
    const bg = badgeBlock.inStage(stg, 0.0033, { shadowWeight: 0.78, fogWeight: 0.9, polygonOffset: true, renderOrder: 2 });
    bg.rotation.x = -Math.PI * 0.5;
    bg.position.set(0, 0.038, 0.295);
    coverGroup.add(bg);
  }

  // Twin machined brass rear barrel-hinge knuckles bolted straight onto the baseplate
  const hingeBaseGeo = buildHingeBaseGeo();
  const hingeBase = new THREE.Mesh(hingeBaseGeo, brassMat);
  hingeBase.castShadow = true;
  hingeBase.receiveShadow = true;
  deckGroup.add(hingeBase);

  // Thick beveled clear crown-glass archival seal lid pivoted physically on the rear brass barrel hinges
  const glassPivot = new THREE.Group();
  glassPivot.position.set(0, 0.112, -0.664);
  deckGroup.add(glassPivot);

  const hingeLeafGeo = buildHingeLeafGeo();
  const hingeLeaf = new THREE.Mesh(hingeLeafGeo, brassMat);
  hingeLeaf.castShadow = true;
  hingeLeaf.receiveShadow = true;
  glassPivot.add(hingeLeaf);

  const glassGeo = buildChamferSlabGeo(1.72, 0.175, 1.34, 0.034, 0.036);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, 0, 0.664);
  glassMesh.userData.refractive = true;
  glassMesh.userData.noShadow = true;
  glassPivot.add(glassMesh);

  // Twin machined brass side clamp bars
  const clampGeo = buildClampBarGeo(1.42);
  const clampL = new THREE.Mesh(clampGeo, brassMat);
  clampL.position.set(-0.87, 0.02, 0);
  clampL.castShadow = true;
  clampL.receiveShadow = true;
  deckGroup.add(clampL);

  const clampR = new THREE.Mesh(clampGeo, brassMat);
  clampR.rotation.y = Math.PI;
  clampR.position.set(0.87, 0.02, 0);
  clampR.castShadow = true;
  clampR.receiveShadow = true;
  deckGroup.add(clampR);

  return {
    root,
    deckGroup,
    plateMesh,
    folioMesh,
    coverGroup,
    glassPivot,
    glassMesh,
    hingeBase,
    hingeLeaf,
    clampL,
    clampR,
    dispose() {
      cradleGeo.dispose();
      guideGeo.dispose();
      plateGeo.dispose();
      folioGeo.dispose();
      coverGeo.dispose();
      rivetGeo.dispose();
      hingeBaseGeo.dispose();
      hingeLeafGeo.dispose();
      glassGeo.dispose();
      clampGeo.dispose();
    },
  };
}

export const s03Capsule = {
  id: "capsule",
  title: ".science 实重封装与 Fork",
  medium: "tactile",
  enterWith: "dawn-beam",
  hud: { color: "auto", font: "monoMed", alpha: 0.72 },
  narrative: {
    role: "mechanism",
    polarity: "mid",
    connector: "THEREFORE",
    handoff: "Scene 02 暗库中最后 1 份被晨光照亮的幸存纸片，平滑落上暖日光橡木研究长桌",
    question: "怎样把研究过程本身打包成一份别人打得开、却带不走密钥的可移交对象？",
    claim: "AIPOCH Open-Science（本地优先 AI 工作台）把代码、数据、执行与溯源压进单个 .science 包，支持免登录只读验真与一键 Fork 继续跑。",
    evidence: "v1.4.3 / Apache-2.0 / 5,041 Stars / 538 Forks；只读边界隔离模型、API Key 与外部凭证；可写 Fork 副本保留原件不动。",
    source: "github.com/aipoch/open-science (v1.4.3, 2026-12-09) · Ouyang et al. (2026) arXiv:2610.17110 · Zenodo 10.5281/zenodo.22252246",
  },
  beats: [
    { delay: 0.9, dur: 2.6, hold: 2.2, page: "PACK" },
    { delay: 0.0, dur: 3.6, hold: 5.0, page: ".SCIENCE" },
    { delay: 0.0, dur: 3.8, hold: 5.8, page: "READ-ONLY" },
    { delay: 0.0, dur: 3.4, hold: 10.4, page: "FORK" },
  ],
  notes: [
    "开源、本地优先（v1.4.3，5,041 Stars），不是再造聊天框，而是定义一份可移交的研究契约。",
    "把对话分支、文件版本、Python 与 R 执行记录和溯源证据，封成单个文件。",
    "免登录只读追溯；导入绝不复制模型、API Key 或外部凭证，也不授予执行权。（令牌为视觉示意。）",
    "想接着验证时，Fork 出可写副本，接上自己的模型与算力；原记录纹丝不动，也不会静默放行挂起操作。",
  ],

  create(ctx) {
    const stg = ctx.stage({
      fov: 34,
      near: 0.15,
      far: 120,
      ibl: "none",
      env: "window",
      envIntensity: 1.18,
      gobo: {
        type: "window",
        scale: 0.34,
        bar: 0.056,
        softness: 0.018,
        strength: 0.80,
        offset: [0.18, 0.04],
        plane: [0, 0, -1, 3.45],
        penumbra: 0.014,
        organic: 0.48,
        organicScale: 1.18,
        sway: 0.32,
      },
      bounceColor: 0xd8a66e,
      bounceStrength: 0.46,
      shadow: {
        size: 2048,
        extent: 8.4,
        near: 0.5,
        far: 34,
        dir: [0.64, 0.48, -0.60],
        target: [0.0, 0.55, -0.2],
        dist: 14.5,
        bias: 0.00042,
        radius: 2.2,
        auto: false,
      },
      fog: {
        color: 0xe6ded0,
        density: 0.0085,
        height: 0.18,
        base: 0.0,
        sunColor: 0xfff0d6,
        sunExp: 6.0,
        sunStrength: 0.25,
      },
      specularAA: 0.76,
      depthTexture: true,
      samples: 4,
      aa: "fxaa",
    });

    // Pillar 1: HDR luminous Rayleigh/Mie morning-to-golden-hour sky outside window (drives natural mullion light-wrap)
    const sky = stg.sky({
      zenith: 0x6f94be,
      horizon: 0xf4efe4,
      sunColor: 0xfff3dc,
      ground: 0xd0c2ad,
      sunIntensity: 1.85,
      clouds: true,
      cloudCoverage: 0.44,
      cloudHeight: 24,
      cloudSpeed: 1.15,
      gain: 2.2,
    });

    const refl = stg.reflection({ planeY: 0, scale: 0.5 });

    // Pillar 2 (Cinema v3.1): Half-res IGN-dithered 3D volumetric Tyndall light curtain emerging through the right window
    const volumetrics = stg.volumetrics({
      boundsMin: [-5.2, 0.02, -3.42],
      boundsMax: [5.4, 4.18, 3.8],
      steps: 22,
      density: 0.028,
      noiseScale: 0.92,
      noiseSpeed: 0.075,
      color: 0xfff1d8,
      colorMixSun: 0.68,
      phasePower: 2.0,
      phaseFloor: 0.44,
      shadowTest: true,
      scale: 0.5,
      fade: 1.0,
      windowPlane: [0, 0, -1, 3.45],
      windowGlow: 0.40,
      windowColor: 0xfff3dc,
      blurRadius: 1.22,
    });

    // Gobo- and shadow-gated golden dust motes with optical CoC bokeh & inverse-area energy conservation
    const dust = stg.dust({
      count: 1080,
      bounds: [8.4, 3.6, 5.8],
      center: [0.55, 1.55, -0.35],
      size: 0.0135,
      color: 0xfff2d6,
      opacity: 0.88,
      drift: 0.16,
      seed: 314159,
      goboLit: true,
      shadowTest: true,
      shadowFloor: 0.022,
      cocStrength: 4.8,
      maxPointPx: 26,
      energyBoost: 2.65,
    });

    // Pillar 3: Non-emissive tactile physical surfaces via GLSL_MATERIALS
    const plasterMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfPlaster(vWorld, vec3(0.43, 0.38, 0.32), vNormal, s.albedo, s.roughness, s.normal);
        // Physical room-corner AO + inverse-distance indirect skylight wrap radiating off the right window jamb (x = 1.55)
        float distWin = max(0.0, 1.58 - vWorld.x);
        float winFalloff = 1.0 / (1.0 + distWin * distWin * 0.42);
        float winVert = smoothstep(0.45, 1.75, vWorld.y) * smoothstep(4.95, 3.15, vWorld.y);
        float jambWrap = exp(-distWin * 0.98) * winVert;
        float cornerL = smoothstep(-5.8, 1.05, vWorld.x);
        float wainscotCrevice = smoothstep(0.86, 1.32, vWorld.y);
        float topCorner = smoothstep(4.95, 1.85, vWorld.y);
        float floorCorner = smoothstep(0.0, 1.25, vWorld.y);
        s.ao = (0.09 + 0.24 * cornerL + 0.62 * winFalloff) * (0.56 + 0.44 * floorCorner) * (0.60 + 0.40 * topCorner) * (0.74 + 0.26 * wainscotCrevice);
        // Subtle indirect warm bounce hugging the deep window reveal edge (aligned strictly with the physical jamb, zero pasted grid)
        vec3 bounceGlow = mix(vec3(0.86, 0.84, 0.80), uSunCol * 0.42, 0.48);
        s.emissive = bounceGlow * jambWrap * 0.19;
      `,
    });

    const frameWoodMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        vec2 wp = abs(vNormal.z) > 0.5 ? vWorld.xy : vWorld.zy;
        surfWood(wp * 0.9, vec3(0.24, 0.15, 0.09), vec3(0.12, 0.075, 0.042), 0.28, vNormal, s.albedo, s.roughness, s.normal);
      `,
    });

    const uBarrierOp = { value: 0 };
    const uImpactPulse = { value: 0 };
    const uPrimaryGlassOp = { value: 0 };
    const uForkGlassOp = { value: 1 };

    const deskMat = stg.material({
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uBarrierOp,
      },
      extraFrag: GLSL_MATERIALS + GLSL_OPTICS + GLSL_MATH,
      surface: `
        vec2 p = vWorld.xz;
        surfWood(p, vec3(0.42, 0.28, 0.16), vec3(0.20, 0.125, 0.068), 0.56, vNormal, s.albedo, s.roughness, s.normal);
        // Recessed fine inlaid brass slide track guiding the archival cradle
        float railLineA = aaLine(p.y + 0.68, 0.008) * smoothstep(3.6, 2.8, abs(p.x));
        float railLineB = aaLine(p.y - 0.68, 0.008) * smoothstep(3.6, 2.8, abs(p.x));
        float tickMarks = aaLine(fract(p.x * 4.0) - 0.5, 0.025) * smoothstep(0.76, 0.72, abs(p.y)) * smoothstep(0.60, 0.64, abs(p.y)) * smoothstep(3.2, 2.4, abs(p.x));
        float inlay = clamp(railLineA + railLineB + tickMarks * 0.55, 0.0, 1.0);
        // Dark machined slot channel recessed where glass bulkhead rises
        float slot = aaLine(p.x + 0.18 + p.y * 0.14, 0.032) * smoothstep(2.05, 1.85, abs(p.y)) * uBarrierOp;
        s.albedo = mix(s.albedo, vec3(0.68, 0.52, 0.28), inlay * 0.78);
        s.albedo *= (1.0 - slot * 0.85);
        s.metallic = mix(0.0, 0.88, inlay * 0.85);
        s.roughness = mix(s.roughness, 0.24, inlay * 0.8);

        // Subtle satin hand-rubbed oil finish planar reflection (keeps wood unmistakably matte-tactile, not mirrored plastic)
        vec4 rc = uReflMatrix * vec4(vWorld, 1.0);
        vec2 rUv = clamp(rc.xy / max(rc.w, 1e-4), 0.002, 0.998);
        vec2 jit = vec2(s.normal.x, s.normal.z) * 0.04;
        vec3 reflCol = texture(uReflMap, clamp(rUv + jit, 0.002, 0.998)).rgb;
        vec3 V = normalize(uCamPos - vWorld);
        float fres = fresnelSchlick(max(dot(V, s.normal), 0.0), 0.028);
        float reflAmt = fres * (1.0 - s.roughness) * 0.29;
        s.emissive = min(reflCol, vec3(2.4)) * reflAmt;
        s.ao = (smoothstep(-4.8, -1.9, p.y) * 0.42 + 0.58) * (smoothstep(-5.4, -0.6, p.x) * 0.30 + 0.70);
      `,
    });

    const cradleMat = stg.material({
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfWood(vWorld.xz * 1.4, vec3(0.18, 0.125, 0.085), vec3(0.095, 0.065, 0.042), 0.38, vNormal, s.albedo, s.roughness, s.normal);
        s.roughness *= 0.86;
      `,
    });

    const brassMat = stg.material({
      specularAA: 1.02,
      extraFrag: GLSL_MATERIALS,
      surface: `
        surfBrushedMetal(vec2(vWorld.x * 1.8 + vWorld.z, vWorld.y * 2.4), vec3(0.76, 0.58, 0.31), vec2(26.0, 4.0), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        s.roughness = clamp(s.roughness, 0.19, 0.32);
      `,
    });

    const titaniumMat = stg.material({
      extraFrag: GLSL_MATERIALS + GLSL_MATH,
      surface: `
        surfBrushedMetal(vUv * 4.5, vec3(0.24, 0.27, 0.31), vec2(32.0, 5.0), vNormal, s.albedo, s.roughness, s.metallic, s.normal);
        float rule = aaLine(abs(vUv.x - 0.5) - 0.44, 0.004) + aaLine(abs(vUv.y - 0.5) - 0.43, 0.004);
        s.albedo = mix(s.albedo, vec3(0.56, 0.60, 0.65), clamp(rule, 0.0, 1.0) * 0.45);
      `,
    });

    const folioMat = stg.material({
      extraFrag: GLSL_MATERIALS + GLSL_MATH,
      surface: `
        surfPaper(vUv * 2.2, vec3(0.84, 0.87, 0.89), vNormal, s.albedo, s.roughness, s.normal);
        // Subtle ruled notebook ink hairlines drawn purely mathematically (0 CanvasTextures)
        float margin = step(0.12, vUv.x) * step(vUv.x, 0.88) * step(0.16, vUv.y) * step(vUv.y, 0.84);
        float lines = aaLine(fract(vUv.y * 14.0) - 0.5, 0.025) * margin * 0.22;
        float accentCol = aaLine(vUv.x - 0.20, 0.003) * step(0.10, vUv.y) * step(vUv.y, 0.90) * 0.35;
        s.albedo = mix(s.albedo, vec3(0.22, 0.28, 0.36), lines);
        s.albedo = mix(s.albedo, vec3(0.68, 0.24, 0.16), accentCol);
        s.sss = 0.22;
        s.sssCol = vec3(0.96, 0.95, 0.92);
      `,
    });

    const makeCoverMat = (isFork) =>
      stg.material({
        extraFrag: GLSL_MATERIALS + GLSL_MATH,
        surface: `
          vec3 stock = ${isFork ? "vec3(0.95, 0.91, 0.83)" : "vec3(0.92, 0.89, 0.83)"};
          surfPaper(vUv * 2.0, stock, vNormal, s.albedo, s.roughness, s.normal);
          vec2 c = abs(vUv - 0.5);
          // Delicate archival double border rule
          float outX = aaLine(c.x - 0.428, 0.0029) * step(c.y, 0.418);
          float outY = aaLine(c.y - 0.418, 0.0029) * step(c.x, 0.428);
          float inX = aaLine(c.x - 0.402, 0.0018) * step(c.y, 0.390);
          float inY = aaLine(c.y - 0.390, 0.0018) * step(c.x, 0.402);
          // Four crisp mathematical corner (+) optical registration crosshairs
          vec2 cr = abs(c - vec2(0.354, 0.338));
          float crossH = aaLine(cr.y, 0.0020) * step(cr.x, 0.022);
          float crossV = aaLine(cr.x, 0.0020) * step(cr.y, 0.026);
          float crossMarks = clamp(crossH + crossV, 0.0, 1.0);
          // Center folio rule & fine editorial scale ticks along bottom inner margin
          float divider = aaLine(vUv.y - 0.618, 0.0022) * step(c.x, 0.31);
          float divEnd = aaLine(abs(c.x - 0.31), 0.0021) * step(abs(vUv.y - 0.618), 0.012);
          float tickRow = step(0.846, vUv.y) * step(vUv.y, 0.869) * step(c.x, 0.24);
          float ticks = aaLine(fract(vUv.x * 28.0) - 0.5, 0.042) * tickRow * 0.72;
          float majorTick = aaLine(fract(vUv.x * 7.0) - 0.5, 0.026) * step(0.836, vUv.y) * step(vUv.y, 0.869) * step(c.x, 0.24) * 0.88;
          // Refined slim embossed crest stripe near upper rule
          float bar = step(c.x, 0.072) * step(0.196, vUv.y) * step(vUv.y, 0.212);
          vec3 inkRule = ${isFork ? "vec3(0.62, 0.30, 0.08)" : "vec3(0.09, 0.35, 0.31)"};
          float lineInk = clamp(outX + outY + (inX + inY) * 0.66 + crossMarks * 0.84 + divider * 0.78 + divEnd * 0.82 + ticks + majorTick, 0.0, 1.0);
          s.albedo = mix(s.albedo, inkRule, lineInk * 0.72);
          s.albedo = mix(s.albedo, inkRule, bar * 0.90);
          s.sss = 0.24;
          s.sssCol = vec3(1.0, 0.96, 0.88);
        `,
      });

    const primaryCoverMat = makeCoverMat(false);
    const forkCoverMat = makeCoverMat(true);

    // Pillar 3: Clear architectural crown-glass optical seal lid (`userData.refractive = true`, ZERO glow!)
    const makeCrownGlassMat = (uOpacity, coolTint = [0.40, 0.09, 0.13]) =>
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: true,
        side: THREE.FrontSide,
        uniforms: wireStageUniforms(stg, { uGlassOp: uOpacity }),
        vertexShader: `precision highp float;
        in vec3 position;
        in vec3 normal;
        in vec2 uv;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        out vec3 vWorld, vNormal, vViewN, vLocalN;
        out vec2 vUv;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vec3 wn = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
          vNormal = wn;
          vViewN = normalize(mat3(viewMatrix) * wn);
          vLocalN = normalize(normal);
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
        fragmentShader: `precision highp float;
        in vec3 vWorld, vNormal, vViewN, vLocalN;
        in vec2 vUv;
        uniform vec3 uCamPos, uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol;
        uniform sampler2D uBackMap, uBackBlurMap;
        uniform vec2 uBackSize;
        uniform float uHasBack, uEnvStyle, uEnvIntensity, uGlassOp;
        out vec4 o;
        ${GLSL_OPTICS}
        ${GLSL_MEDIUM}
        void main() {
          if (uGlassOp < 0.01) discard;
          vec3 N = normalize(vNormal);
          vec3 V = normalize(uCamPos - vWorld);
          if (dot(N, V) < 0.0) N = -N;
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float ndv = max(dot(N, V), 1e-4);
          float ndh = max(dot(N, H), 0.0);
          float fres = fresnelSchlick(ndv, 0.045);

          // True object-space bevel/side mineral soda-lime glass absorption (stays crystal-clear when hinged wide open!)
          float isEdge = smoothstep(0.92, 0.45, abs(normalize(vLocalN).y));
          float pathLen = mix(0.14, 1.35, clamp(isEdge * 0.8 + (1.0 - ndv) * 0.6, 0.0, 1.0));
          vec3 sigma = vec3(${coolTint[0]}, ${coolTint[1]}, ${coolTint[2]});
          vec3 transTint = beerAbsorb(sigma, pathLen);

          vec3 R = reflect(-V, N);
          vec3 envRefl = studioEnvRadiance(R, mix(0.03, 0.14, isEdge), uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol, uEnvStyle) * uEnvIntensity * 0.58;
          float spec = pow(ndh, 280.0) * 2.2 + pow(ndh, 36.0) * 0.12;
          float edgeRim = pow(1.0 - ndv, 3.0) * (0.28 + isEdge * 0.55);

          if (uHasBack > 0.5) {
            vec2 screenUv = gl_FragCoord.xy / max(uBackSize, vec2(1.0));
            vec3 refr = refractBack(uBackMap, uBackBlurMap, screenUv, normalize(vViewN), mix(0.014, 0.042, isEdge), 0.06, isEdge * 0.18);
            vec3 edgeCol = vec3(0.72, 0.86, 0.82) * edgeRim * 0.48;
            vec3 col = mix(refr * transTint, envRefl, clamp(fres * 0.75 + isEdge * 0.14, 0.0, 0.84))
                     + edgeCol
                     + uSunCol * spec;
            o = vec4(mix(refr, col, uGlassOp), 1.0);
          } else {
            vec3 col = mix(vec3(0.76, 0.84, 0.82), envRefl, fres) + uSunCol * spec * 0.6;
            o = vec4(col, clamp((0.16 + fres * 0.52 + isEdge * 0.35) * uGlassOp, 0.0, 0.85));
          }
        }`,
      });

    const primaryGlassMat = makeCrownGlassMat(uPrimaryGlassOp, [0.46, 0.10, 0.14]);
    const forkGlassMat = makeCrownGlassMat(uForkGlassOp, [0.22, 0.16, 0.28]);

    // Build sunlit architectural room & broad honey-walnut oak worktable
    const room = buildAtelierRoom(stg, plasterMat, frameWoodMat);
    const deskGeo = buildChamferSlabGeo(16.0, 0.24, 9.2, 0.025, 0.03);
    const deskMesh = new THREE.Mesh(deskGeo, deskMat);
    deskMesh.position.set(0, -0.24, -0.2);
    deskMesh.receiveShadow = true;
    deskMesh.userData.noShadow = true;
    stg.add(deskMesh);

    // Pillar 5: Lit, shadowed, gobo-receiving editorial serif archival typography printed onto cotton stock
    const primaryLabel = ctx.text(".science", {
      size: 88,
      font: "serif",
      color: "#171513",
      align: "center",
      valign: "middle",
      tracking: -0.02,
      raster: 2.0,
    });
    const primaryBadge = ctx.text("READ-ONLY", {
      size: 36,
      font: "monoMed",
      color: "#114b42",
      align: "center",
      valign: "middle",
      tracking: 0.11,
      raster: 1.9,
    });
    const forkLabel = ctx.text("Fork", {
      size: 94,
      font: "serif",
      color: "#171513",
      align: "center",
      valign: "middle",
      tracking: -0.015,
      raster: 2.0,
    });
    const forkBadge = ctx.text("WRITABLE", {
      size: 36,
      font: "monoMed",
      color: "#7f3b0e",
      align: "center",
      valign: "middle",
      tracking: 0.11,
      raster: 1.9,
    });

    const primaryRig = createDossierRig(stg, {
      cradleMat,
      brassMat,
      titaniumMat,
      folioMat,
      coverMat: primaryCoverMat,
      glassMat: primaryGlassMat,
      labelBlock: primaryLabel,
      badgeBlock: primaryBadge,
    });
    stg.add(primaryRig.root);

    const forkRig = createDossierRig(stg, {
      cradleMat,
      brassMat,
      titaniumMat,
      folioMat,
      coverMat: forkCoverMat,
      glassMat: forkGlassMat,
      labelBlock: forkLabel,
      badgeBlock: forkBadge,
    });
    forkRig.root.scale.setScalar(0.95);
    forkRig.root.visible = false;
    stg.add(forkRig.root);

    // Slender brass drafting arc tying frozen original -> writable Fork copy on the oak table
    const arcGeo = buildBrassArcGeo();
    const brassArc = new THREE.Mesh(arcGeo, brassMat);
    brassArc.castShadow = true;
    brassArc.visible = false;
    stg.add(brassArc);

    // B2 Vertical Beveled Clear-Glass Security Bulkhead (`userData.refractive = true`) + Dark Gunmetal Frame
    const barrierGroup = new THREE.Group();
    const barrierGlassGeo = buildChamferSlabGeo(0.068, 2.05, 3.85, 0.016, 0.012);
    const barrierGlassMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: true,
      side: THREE.FrontSide,
      uniforms: wireStageUniforms(stg, { uBarrierOp, uImpactPulse }),
      vertexShader: `precision highp float;
      in vec3 position;
      in vec3 normal;
      uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
      out vec3 vWorld, vNormal, vViewN, vLocal;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec3 wn = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
        vNormal = wn;
        vViewN = normalize(mat3(viewMatrix) * wn);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
      fragmentShader: `precision highp float;
      in vec3 vWorld, vNormal, vViewN, vLocal;
      uniform vec3 uCamPos, uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol;
      uniform sampler2D uBackMap, uBackBlurMap;
      uniform vec2 uBackSize;
      uniform float uHasBack, uEnvStyle, uEnvIntensity, uTime, uBarrierOp, uImpactPulse;
      out vec4 o;
      ${GLSL_OPTICS}
      void main() {
        if (uBarrierOp < 0.01) discard;
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uCamPos - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float ndv = max(dot(N, V), 1e-4);
        float fres = fresnelSchlick(ndv, 0.055);
        float edgeBevel = smoothstep(0.03, 0.0, abs(vLocal.y - 2.03)) + smoothstep(0.06, 0.0, 1.925 - abs(vLocal.z));
        edgeBevel = clamp(edgeBevel, 0.0, 1.0);

        float impD = length(vec2(vLocal.y - 0.56, vLocal.z));
        float ripple = (0.5 + 0.5 * sin(impD * 20.0 - uTime * 9.0)) * exp(-impD * 1.9) * uImpactPulse;

        vec3 R = reflect(-V, N);
        vec3 envRefl = studioEnvRadiance(R, 0.04, uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol, uEnvStyle) * uEnvIntensity * 0.52;
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.9;
        vec3 mineralEdge = vec3(0.46, 0.68, 0.63) * edgeBevel * 0.55;

        if (uHasBack > 0.5) {
          vec2 uv = gl_FragCoord.xy / max(uBackSize, vec2(1.0));
          vec3 refr = refractBack(uBackMap, uBackBlurMap, uv, normalize(vViewN), 0.022, 0.05, 0.14);
          vec3 tint = vec3(0.90, 0.95, 0.94);
          vec3 col = mix(refr * tint, envRefl, clamp(fres * 0.68, 0.0, 0.78))
                   + mineralEdge
                   + vec3(0.78, 0.24, 0.16) * ripple * 0.45
                   + uSunCol * spec;
          o = vec4(mix(refr, col, uBarrierOp), 1.0);
        } else {
          o = vec4(mix(vec3(0.76, 0.85, 0.83), envRefl, fres), clamp((0.18 + fres * 0.48) * uBarrierOp, 0.0, 0.82));
        }
      }`,
    });
    const barrierGlass = new THREE.Mesh(barrierGlassGeo, barrierGlassMat);
    barrierGlass.userData.refractive = true;
    barrierGlass.userData.noShadow = true;
    barrierGroup.add(barrierGlass);

    const shoeGeo = buildChamferSlabGeo(0.14, 0.052, 3.92, 0.01, 0.01);
    const shoeMesh = new THREE.Mesh(shoeGeo, titaniumMat);
    shoeMesh.castShadow = true;
    shoeMesh.receiveShadow = true;
    barrierGroup.add(shoeMesh);

    const capRailGeo = buildChamferSlabGeo(0.095, 0.032, 3.88, 0.008, 0.008);
    const capRailMesh = new THREE.Mesh(capRailGeo, brassMat);
    capRailMesh.position.y = 2.04;
    capRailMesh.castShadow = true;
    barrierGroup.add(capRailMesh);

    barrierGroup.position.set(-0.18, 0, 0);
    barrierGroup.rotation.y = -0.14;
    barrierGroup.visible = false;
    stg.add(barrierGroup);

    // 14 Stamped Matte-Vermilion Enamel Credential Tokens (grounded beside dossier in B0, ballisticBounce in B2!)
    const tokRand = seededRandom(20261209);
    const tokSeeds = Array.from({ length: 14 }, (_, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      return {
        restX: -1.58 - col * 0.31 + (tokRand() - 0.5) * 0.10,
        restZ: -0.62 + row * 0.31 + (tokRand() - 0.5) * 0.10,
        restYaw: tokRand() * Math.PI * 2,
        launchAt: 0.06 + i * 0.034,
        flyDur: 0.34 + tokRand() * 0.12,
        hitY: 0.34 + (i % 5) * 0.19 + tokRand() * 0.10,
        hitZ: -0.82 + (i / 13) * 1.62 + (tokRand() - 0.5) * 0.14,
        vxRecoil: -(1.35 + tokRand() * 1.45),
        vyRecoil: 0.55 + tokRand() * 0.95,
        vzRecoil: (tokRand() - 0.5) * 0.90,
        spinX: (tokRand() - 0.5) * 10.0,
        spinZ: (tokRand() - 0.5) * 10.0,
        scale: 0.86 + tokRand() * 0.22,
      };
    });
    const tokenMat = stg.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec3 vLocalTok;",
      displace: "vLocalTok = pos;",
      extraFrag: GLSL_MATERIALS + GLSL_MATH,
      surface: `
        float r = length(vLocalTok.xz);
        float isNotch = step(0.088, vLocalTok.x) * step(abs(vLocalTok.z), 0.025);
        float isCollar = clamp(smoothstep(0.095, 0.103, r) + isNotch, 0.0, 1.0);
        vec3 bAlb, bNrm;
        float bRough, bMetal;
        surfBrushedMetal(vec2(vLocalTok.x * 26.0, vLocalTok.z * 26.0), vec3(0.84, 0.66, 0.34), vec2(22.0, 6.0), vNormal, bAlb, bRough, bMetal, bNrm);
        vec3 waxAlb = vec3(0.75, 0.155, 0.098);
        float grooveA = aaLine(r - 0.097, 0.0048);
        float grooveB = aaLine(r - 0.068, 0.0026);
        float centerPip = 1.0 - smoothstep(0.015, 0.020, r);
        float isBrass = clamp(isCollar + centerPip * 0.92, 0.0, 1.0);
        s.albedo = mix(waxAlb, bAlb, isBrass);
        s.albedo *= (1.0 - clamp(grooveA * 0.74 + grooveB * 0.44, 0.0, 0.78));
        s.metallic = mix(0.05, 0.92, isBrass);
        s.roughness = mix(0.42, clamp(bRough, 0.15, 0.27), isBrass);
        s.normal = normalize(mix(vNormal, bNrm, isBrass));
      `,
    });
    const tokenGeo = buildKeyTokenGeo();
    const tokens = createInstancedField(tokenGeo, tokenMat, 14, (i, _c, api) => {
      api.pos(tokSeeds[i].restX, 0.032, tokSeeds[i].restZ).rot(0, tokSeeds[i].restYaw, 0).attr("aInstA", i, 0, 0, 0);
    });
    tokenGeo.dispose();
    stg.add(tokens);

    // Pillar 4: Bold scale-pull Catmull-Rom 4-shot cinema director track + elevated drafting angle (`squash > 0.65`)
    const director = stg.director(
      [
        // B0: Tight crisp dawn macro angle right over the open cotton dossier & brass guide rails
        { beat: 0, at: 0.0, pos: [1.55, 1.82, 2.95], target: [0.30, 0.48, -0.02], fov: 29, roll: -0.010, aperture: 0.56, maxBlur: 0.0062 },
        { beat: 0, at: 3.4, pos: [1.05, 2.18, 3.68], target: [0.12, 0.56, -0.08], fov: 30, roll: 0.0, aperture: 0.44, maxBlur: 0.0054, ease: ease.out3 },
        // B1: Climbing curved pullback as layers align, glass seals & brass clamps lock shut
        { beat: 1, at: 1.8, pos: [-0.42, 2.52, 4.38], target: [-0.14, 0.62, -0.14], fov: 32, roll: 0.006, aperture: 0.40, maxBlur: 0.0052 },
        { beat: 1, at: 7.4, pos: [0.18, 2.42, 4.78], target: [-0.18, 0.62, -0.14], fov: 33, roll: 0.0, aperture: 0.36, maxBlur: 0.0048 },
        // B2: Wide architectural cross-section tracking vermilion tokens smashing & bouncing off clear glass divider
        { beat: 2, at: 1.2, pos: [-0.72, 2.48, 5.65], target: [-0.10, 0.66, -0.10], fov: 35, roll: -0.005, aperture: 0.30, maxBlur: 0.0045 },
        { beat: 2, at: 7.6, pos: [-0.10, 2.58, 5.48], target: [-0.06, 0.66, -0.10], fov: 34, roll: 0.0, aperture: 0.30, maxBlur: 0.0045 },
        // B3: Broad golden-hour opposite-angle reveal dolly with shallow DoF racking smoothly onto open writable Fork
        { beat: 3, at: 1.6, pos: [-0.52, 2.66, 5.82], target: [0.06, 0.66, 0.06], focus: [-1.06, 0.52, 0.0], fov: 35, roll: 0.004, aperture: 0.46, maxBlur: 0.0054 },
        { beat: 3, at: 5.4, pos: [-0.36, 2.58, 5.68], target: [0.10, 0.66, 0.10], focus: [1.30, 0.52, 0.24], fov: 35, roll: 0.0, aperture: 0.52, maxBlur: 0.0058 },
      ],
      {
        beats: s03Capsule.beats,
        spline: true,
        hand: { ampX: 0.020, ampY: 0.014, ampRot: 0.0012, speed: 0.52, weight: 0.62, seed: 7 },
      }
    );

    // Monumental restrained 2D luminous cream-white editorial typography resting against velvety shaded plaster
    const ov = new Overlay(ctx.gfx, ctx.view);
    const inkColor = "#f5f0e6";
    const metaColor = "#d9d0c0";

    const b0Head = ov.add(ctx.text("所以我们开源了 AI 工作台\nAIPOCH Open-Science。", {
      x: 100, y: 80, size: 58, font: "cjkBold", color: inkColor,
      align: "left", valign: "top", leading: 1.18,
    }));
    const b0Meta = ov.add(ctx.text("Apache-2.0 · 本地优先 · 2026.12", {
      x: 102, y: 234, size: 22, font: "monoMed", color: metaColor,
      align: "left", valign: "top", tracking: 0.04,
    }));

    const b1Head = ov.add(ctx.text("把代码、数据与过程，\n压进一份 .science。", {
      x: 100, y: 80, size: 68, font: "cjkBold", color: inkColor,
      align: "left", valign: "top", leading: 1.16,
    }));

    const b2Head = ov.add(ctx.text("别人点开只读验真，\n带不走你的密钥。", {
      x: 100, y: 80, size: 68, font: "cjkBold", color: inkColor,
      align: "left", valign: "top", leading: 1.16,
    }));

    const b3Head = ov.add(ctx.text("Fork 出可写副本，\n接上你的数据与模型继续跑。", {
      x: 100, y: 80, size: 58, font: "cjkBold", color: inkColor,
      align: "left", valign: "top", leading: 1.18,
    }));

    // Interactive pointer state for B3 Fork separation, lid angle & live rack-focus
    let userTouched = false;
    let ptrTx = 0.68;
    let ptrTy = 0.45;
    let ptrSx = 0.68;
    let ptrSy = 0.45;
    let lockSfx = false;
    let haltSfx = false;
    let forkSfx = false;
    let lastT = 0;

    const cZenMorn = new THREE.Color(0x6d92bc);
    const cZenGold = new THREE.Color(0x9b8c78);
    const cHorMorn = new THREE.Color(0xf4efe4);
    const cHorGold = new THREE.Color(0xffe6bf);
    const cSunMorn = new THREE.Color(0xffeed2);
    const cSunGold = new THREE.Color(0xffbd6c);
    const cSkyFillMorn = new THREE.Color(0x7c8691);
    const cSkyFillGold = new THREE.Color(0x69645e);
    const cVolMorn = new THREE.Color(0xfff1d8);
    const cVolGold = new THREE.Color(0xffdfa8);
    const cGroundMorn = new THREE.Color(0x281c11);
    const cGroundGold = new THREE.Color(0x311d0c);
    const cBounceMorn = new THREE.Color(0xdca96e);
    const cBounceGold = new THREE.Color(0xf0a04c);
    const curZen = new THREE.Color();
    const curHor = new THREE.Color();
    const curSun = new THREE.Color();
    const curSkyFill = new THREE.Color();
    const curVol = new THREE.Color();
    const curGround = new THREE.Color();
    const curBounce = new THREE.Color();
    const curSkyScaled = new THREE.Color();
    const curRimScaled = new THREE.Color();
    const shaftCol = new THREE.Color(0xffe8c2);
    const tokDummy = new THREE.Object3D();

    const showHeadline = (head, span) => {
      if (span.v <= 0.002) {
        head.show(0);
        return;
      }
      head.show(clamp(span.enter, 0, 1), {
        by: "line",
        stagger: 0.16,
        q: span.exit,
        style: editorialRise(20, 3.5),
      });
    };

    return {
      pointer(kind, px, py, s) {
        if (s.beat < 2 && kind === "move") return false;
        const nx = clamp(px / 1920, 0, 1);
        const ny = clamp(py / 1080, 0, 1);
        if (kind === "down") {
          userTouched = true;
          ptrTx = nx;
          ptrTy = ny;
          ctx.audio?.sfx?.("paper", { gain: 0.22 });
          return s.beat >= 3;
        }
        if (kind === "move") {
          userTouched = true;
          ptrTx = nx;
          ptrTy = ny;
          return false;
        }
        return false;
      },

      update(s) {
        const dt = Math.max(0.001, Math.min(0.1, Math.abs(s.t - lastT) || 0.016));
        lastT = s.t;
        const dK = damp(6.5, dt);
        if (!userTouched) {
          ptrTx = 0.68 + Math.sin(s.t * 0.45) * 0.03;
          ptrTy = 0.46 + Math.cos(s.t * 0.36) * 0.025;
        }
        ptrSx = lerp(ptrSx, ptrTx, dK);
        ptrSy = lerp(ptrSy, ptrTy, dK);

        const at1 = s.beat < 1 ? 0 : s.beat > 1 ? 20 : s.at(1);
        const at2 = s.beat < 2 ? 0 : s.beat > 2 ? 20 : s.at(2);
        const at3 = s.beat < 3 ? 0 : s.beat > 3 ? 20 : s.at(3);

        // Staggered physical assembly inside B1 using `beatTimeline` & `staggeredCue`
        const b1 = beatTimeline(at1, {
          glassDrop: [0.85, 1.05, ease.io3],
          glassAlpha: [0.72, 0.55, ease.out2],
          clampSnap: { at: 1.82, zeta: 0.64, omega: 18 },
        });
        const pPlate = s.beat < 1 ? 0 : s.beat > 1 ? 1 : staggeredCue(at1, 0, 3, { start: 0.02, step: 0.20, springOpts: { zeta: 0.72, omega: 13 } });
        const pFolio = s.beat < 1 ? 0 : s.beat > 1 ? 1 : staggeredCue(at1, 1, 3, { start: 0.02, step: 0.20, springOpts: { zeta: 0.72, omega: 13 } });
        const pCover = s.beat < 1 ? 0 : s.beat > 1 ? 1 : staggeredCue(at1, 2, 3, { start: 0.02, step: 0.20, springOpts: { zeta: 0.72, omega: 13 } });

        const b2 = beatTimeline(at2, {
          barrierUp: [0.0, 0.55, ease.out3],
          glide: [0.16, 1.95, ease.io3],
          badgeIn: [1.35, 0.65, ease.out2],
        });
        const b3 = beatTimeline(at3, {
          barrierDown: [0.0, 0.58, ease.io3],
          slideLeft: [0.08, 1.45, ease.io3],
          forkSlide: [0.28, 1.65, ease.out3],
          unclamp: [1.55, 0.72, ease.out3],
          lidLift: [1.85, 1.15, ease.io3],
          golden: [0.0, 2.8, ease.io3],
        });

        // Subtle tactile dry Foley anchored once per beat transition
        if (s.beat === 1 && at1 > 1.86 && !lockSfx) {
          lockSfx = true;
          ctx.audio?.sfx?.("snap", { gain: 0.26 });
          ctx.audio?.sfx?.("thud", { gain: 0.16 });
        }
        if (s.beat === 2 && at2 > 0.52 && !haltSfx) {
          haltSfx = true;
          ctx.audio?.sfx?.("thud", { gain: 0.22 });
          ctx.audio?.sfx?.("tick", { gain: 0.18 });
        }
        if (s.beat === 3 && at3 > 0.35 && !forkSfx) {
          forkSfx = true;
          ctx.audio?.sfx?.("paper", { gain: 0.26 });
        }

        // Primary `.science` archival dossier transform & layer fan-out in B0
        const b2EnterX = s.beat < 2 ? 0.36 : lerp(0.36, -1.24, smoothRange(0.0, 0.22, at2));
        const primX = lerp(b2EnterX, 1.06, b2.glide) - b3.slideLeft * 2.14;
        primaryRig.root.position.set(primX, 0, 0);
        primaryRig.root.rotation.y = lerp(-0.10, -0.02, b1.glassDrop) + b3.slideLeft * 0.08;

        // Open fanned layers resting across the desk in B0 -> smoothly align flush into brass tray in B1
        const fan0 = 1 - clamp(pPlate, 0, 1);
        const fan1 = 1 - clamp(pFolio, 0, 1);
        const fan2 = 1 - clamp(pCover, 0, 1);
        primaryRig.plateMesh.position.set(fan0 * -0.82, fan0 * 0.04, fan0 * -0.14);
        primaryRig.plateMesh.rotation.y = fan0 * 0.16;
        primaryRig.folioMesh.position.set(fan1 * 0.68, 0.042 + fan1 * 0.06, fan1 * 0.18);
        primaryRig.folioMesh.rotation.y = fan1 * -0.19;
        primaryRig.coverGroup.position.set(fan2 * 0.04, 0.074 + fan2 * 0.05, fan2 * -0.02);
        primaryRig.coverGroup.rotation.y = fan2 * 0.05;

        // Thick crown-glass seal lid swings smoothly shut on its rear machined brass barrel hinges
        const gOp = s.beat < 1 ? 0 : s.beat > 1 ? 1 : b1.glassAlpha;
        const gDrop = s.beat < 1 ? 0 : s.beat > 1 ? 1 : b1.glassDrop;
        uPrimaryGlassOp.value = gOp;
        primaryRig.glassPivot.visible = gOp > 0.01;
        primaryRig.glassPivot.position.y = 0.112;
        primaryRig.glassPivot.rotation.x = lerp(-1.18, 0.0, gDrop);

        // Side brass clamp bars glide strictly flush along the sloped cradle guide rods (zero floating)
        const clampP = s.beat < 1 ? 0 : s.beat > 1 ? 1 : clamp(b1.clampSnap, 0, 1.03);
        primaryRig.clampL.position.set(lerp(-1.02, -0.86, clampP), 0.015, 0);
        primaryRig.clampR.position.set(lerp(1.02, 0.86, clampP), 0.015, 0);

        // In-world shadowed printed ink on primary cover
        primaryLabel.show(1, { style: crispFade(0) });
        primaryBadge.show(clamp(b2.badgeIn, 0, 1), { style: crispFade(4) });

        // B2 Vertical Beveled Glass Divider
        const barOp = b2.barrierUp * (1 - b3.barrierDown);
        uBarrierOp.value = barOp;
        barrierGroup.visible = barOp > 0.008;
        if (barrierGroup.visible) {
          barrierGroup.position.y = lerp(-2.12, 0.0, ease.out3(barOp));
        }
        uImpactPulse.value = s.beat === 2 ? Math.exp(-Math.pow((at2 - 0.62) / 0.36, 2)) : 0;

        // 14 Vermilion-Enamel Key Tokens: grounded in B0/B1 -> real `ballisticBounce()` drop off glass wall in B2!
        const tokenFade = 1 - b3.barrierDown;
        tokens.visible = tokenFade > 0.01;
        if (tokens.visible) {
          for (let i = 0; i < 14; i++) {
            const tk = tokSeeds[i];
            let x = tk.restX + (s.beat >= 1 ? -0.18 * clamp(b1.glassDrop, 0, 1) : 0);
            let y = 0.032;
            let z = tk.restZ;
            let rx = 0;
            let ry = tk.restYaw;
            let rz = 0;

            if (s.beat >= 2) {
              const wallX = -0.34 - tk.hitZ * 0.14;
              const tau = at2 - tk.launchAt;
              if (tau > 0 && tau < tk.flyDur) {
                const u = ease.out2(tau / tk.flyDur);
                x = lerp(-2.25, wallX, u);
                y = lerp(0.18, tk.hitY, Math.sin(u * Math.PI * 0.5));
                z = lerp(tk.restZ, tk.hitZ, u);
                rx = u * 2.2;
                ry = tk.restYaw + u * 1.8;
              } else if (tau >= tk.flyDur) {
                const sim = ballisticBounce(tau - tk.flyDur, {
                  pos0: [wallX, tk.hitY, tk.hitZ],
                  vel0: [tk.vxRecoil, tk.vyRecoil, tk.vzRecoil],
                  gravity: 9.2,
                  floorY: 0.032,
                  restitution: 0.44,
                  friction: 3.1,
                  maxBounces: 2,
                });
                x = sim.x - b3.barrierDown * 2.4;
                y = sim.y;
                z = sim.z;
                const spinFade = sim.settled ? 0 : Math.pow(0.45, sim.bounces);
                const tr = tau - tk.flyDur;
                rx = tr * tk.spinX * spinFade;
                rz = tr * tk.spinZ * spinFade;
              } else {
                x = -2.25;
                y = 0.032;
              }
            }
            tokDummy.position.set(x, y, z);
            tokDummy.rotation.set(rx, ry, rz);
            tokDummy.scale.setScalar(tk.scale * tokenFade);
            tokDummy.updateMatrix();
            tokens.setMatrixAt(i, tokDummy.matrix);
          }
          tokens.instanceMatrix.needsUpdate = true;
        }

        // B3 Writable Golden-Hour Fork Dossier + Pivoted Open Clear-Glass Lid
        const showFork = b3.forkSlide > 0.008;
        forkRig.root.visible = showFork;
        brassArc.visible = showFork;
        if (showFork) {
          const spread = lerp(0.84, 1.18, ptrSx);
          const fx = primX + lerp(0.45, 2.48 * spread, b3.forkSlide);
          const fz = lerp(0.0, 0.24, b3.forkSlide);
          forkRig.root.position.set(fx, 0, fz);
          forkRig.root.rotation.y = -0.14 * b3.forkSlide + (ptrSx - 0.5) * 0.14;
          uForkGlassOp.value = smoothRange(0.0, 0.28, b3.forkSlide);

          // Clamps slide smoothly outward ON the widened cradle guide rods while glass lid swings wide open on its brass hinges
          const lidExtra = (0.5 - ptrSy) * 0.24;
          const lidP = clamp(b3.lidLift + lidExtra * b3.lidLift, 0.05, 1.18);
          forkRig.clampL.position.set(lerp(-0.86, -1.03, b3.unclamp), 0.015, 0);
          forkRig.clampR.position.set(lerp(0.86, 1.03, b3.unclamp), 0.015, 0);
          forkRig.glassPivot.position.y = 0.112;
          forkRig.glassPivot.rotation.x = -lidP * 1.18;

          forkLabel.show(smoothRange(0.25, 0.72, b3.forkSlide), { style: crispFade(4) });
          forkBadge.show(smoothRange(0.55, 0.96, b3.lidLift), { style: crispFade(4) });

          const dx = fx - primX;
          const dz = fz;
          brassArc.position.set(primX, 0, 0);
          brassArc.rotation.y = -Math.atan2(dz, Math.max(0.01, dx));
          brassArc.scale.set(Math.hypot(dx, dz), 0.40, 1);
        } else {
          forkLabel.show(0);
          forkBadge.show(0);
        }

        // Pillar 4: Curved Catmull-Rom cinema camera + micro impact shakes + interactive pointer parallax
        const shakeLock = s.beat === 1 ? cameraShake(at1, 1.88, { ampX: 0.036, ampY: 0.028, ampRot: 0.0025, decay: 12, freq: 28, seed: 4 }) : null;
        const shakeHit = s.beat === 2 ? cameraShake(at2, 0.48, { ampX: 0.024, ampY: 0.018, ampRot: 0.0018, decay: 10, freq: 25, seed: 9 }) : null;
        const shake = shakeLock || shakeHit;
        const ptrOff = s.beat >= 3
          ? [(ptrSx - 0.5) * 0.42, (ptrSy - 0.5) * 0.22, 0]
          : [(ptrSx - 0.5) * 0.08, (ptrSy - 0.5) * 0.05, 0];
        const focusOverride =
          s.beat >= 3 && userTouched && forkRig.root.visible
            ? [lerp(primX, forkRig.root.position.x, ptrSx), 0.46, lerp(0, forkRig.root.position.z, ptrSx)]
            : null;
        director.update(s, { shake, offsetPos: ptrOff, focusOverride });

        // Natural sunlight progression: crisp airy warm morning daylight -> rich golden-hour Tyndall curtain
        const wGold = b3.golden;
        curZen.copy(cZenMorn).lerp(cZenGold, wGold);
        curHor.copy(cHorMorn).lerp(cHorGold, wGold);
        curSun.copy(cSunMorn).lerp(cSunGold, wGold);
        curSkyFill.copy(cSkyFillMorn).lerp(cSkyFillGold, wGold);
        curVol.copy(cVolMorn).lerp(cVolGold, wGold);
        curGround.copy(cGroundMorn).lerp(cGroundGold, wGold);
        curBounce.copy(cBounceMorn).lerp(cBounceGold, wGold);
        curSkyScaled.copy(curSkyFill).multiplyScalar(lerp(0.40, 0.34, wGold));
        curRimScaled.copy(curSun).multiplyScalar(0.72);

        stg.setLight({
          dir: [lerp(0.62, 0.78, wGold), lerp(0.48, 0.28, wGold), -0.58],
          color: curSun,
          intensity: lerp(3.35, 4.45, wGold),
          sky: curSkyScaled,
          ground: curGround,
          rim: curRimScaled,
          bounceColor: curBounce,
          bounceStrength: lerp(0.50, 0.66, wGold),
          goboOffset: [0.18, 0.04],
          goboStrength: lerp(0.76, 0.86, wGold),
          goboOrganic: lerp(0.44, 0.54, wGold),
          fogColor: curHor,
          fogSunColor: curSun,
        });
        sky.set({
          zenith: curZen,
          horizon: curHor,
          sunColor: curSun,
          sunIntensity: lerp(1.85, 2.55, wGold),
          cloudCoverage: lerp(0.44, 0.36, wGold),
          gain: lerp(2.15, 2.55, wGold),
        });
        volumetrics.set({
          color: curVol,
          windowColor: curHor,
          density: lerp(0.032, 0.048, wGold),
          windowGlow: lerp(0.36, 0.54, wGold),
        });
        dust.setColor(wGold > 0.4 ? 0xffe4b6 : 0xfff4e0);
        dust.setOpacity(lerp(0.76, 1.05, wGold));
        shaftCol.copy(curSun);

        // Ultra-clean editorial single headlines on the left plaster wall
        const s0 = beatSpan(s, 0, 1, 0.72, 0.40, 0.90);
        showHeadline(b0Head, s0);
        b0Meta.show(s0.v > 0.002 ? clamp((s0.enter - 0.25) / 0.75, 0, 1) : 0, { q: s0.exit, style: crispFade(10) });
        showHeadline(b1Head, beatSpan(s, 1, 2, 0.72, 0.40));
        showHeadline(b2Head, beatSpan(s, 2, 3, 0.72, 0.40));
        showHeadline(b3Head, beatSpan(s, 3, null, 0.72, 0.40));
      },

      render(out, s) {
        stg.updateShadow();
        refl.render([deskMesh], sky);
        stg.render(out, s, {
          sky,
          forceDepth: true,
          shafts: {
            color: shaftCol,
            strength: 0.12,
            decay: 0.93,
            density: 0.88,
            falloff: 2.3,
          },
          post: {
            ao: 0.78,
            aoRadius: 0.85,
            aoBias: 0.038,
            exposure: 1.00,
            bloom: 0.24,
            threshold: 0.96,
            halation: 0.28,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.22,
            saturation: 1.06,
            vignette: 0.30,
            grain: 0.016,
            time: s.t,
          },
        });
        ov.render(out);
      },

      dispose() {
        stg.dispose();
        room.dispose();
        deskGeo.dispose();
        arcGeo.dispose();
        barrierGlassGeo.dispose();
        barrierGlassMat.dispose();
        shoeGeo.dispose();
        capRailGeo.dispose();
        tokens.geometry.dispose();
        primaryGlassMat.dispose();
        forkGlassMat.dispose();
        primaryRig.dispose();
        forkRig.dispose();
        for (const t of [primaryLabel, primaryBadge, forkLabel, forkBadge, b0Head, b0Meta, b1Head, b2Head, b3Head]) {
          t.dispose();
        }
      },
    };
  },
};
