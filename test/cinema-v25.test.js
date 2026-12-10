import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as THREE from "three";
import {
  createStage,
  createDepthTransition,
  createInstancedField,
  createParametricSurface,
  createSurfaceRibbon,
  GLSL_MEDIUM,
  GLSL_OPTICS,
  GLSL_MATERIALS,
  catmullRom,
  staggeredCue,
  beatTimeline,
  ballisticBounce,
  dampedPendulum,
  evalDirector,
  DEFAULT_FONT_PRESETS,
  fontCss,
} from "../packages/superslide/src/index.js";
import { extractCharsFromSource, extractDeckCharacters, buildDeckFontSubsets } from "../cli/font-subset.js";
import { analyzeSceneCraft } from "../cli/oracle.js";

function makeMockCtx() {
  const targets = [];
  const draws = [];
  const postCalls = [];
  const passes = [];
  const gfx = {
    aspect: 16 / 9,
    owner: "test",
    target(opts = {}) {
      const rt = {
        opts,
        width: opts.w || 1280,
        height: opts.h || 720,
        texture: { id: `tex_${targets.length}` },
        depthTexture: opts.depthTexture ? { id: `depth_${targets.length}` } : null,
        freed: false,
      };
      targets.push(rt);
      return rt;
    },
    free(rt) {
      rt.freed = true;
    },
    draw(scene, cam, rt, opts) {
      draws.push({ scene, cam, rt, opts });
    },
    post(src, out, opts) {
      postCalls.push({ src, out, opts });
    },
    copy(src, out) {
      postCalls.push({ copy: true, src, out });
    },
    pass(frag, uniforms = {}) {
      const u = { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) } };
      for (const [k, v] of Object.entries(uniforms)) {
        u[k] = v && typeof v === "object" && "value" in v ? v : { value: v };
      }
      const p = { frag, u, render() {}, dispose() {} };
      passes.push(p);
      return p;
    },
  };
  return { ctx: { gfx, view: { w: 1920, h: 1080 } }, draws, postCalls, passes };
}

test("stage exposes Kaplanyan specularAA, height-stratified dual-tint fog, cameraBasis, auto-uniform decls, and managed shafts", () => {
  const { ctx, postCalls } = makeMockCtx();
  const stg = createStage(ctx, {
    fov: 40,
    near: 0.2,
    far: 200,
    ibl: "void",
    specularAA: 0.65,
    fog: { color: 0x101c30, density: 0.012, height: 0.08, base: 0.5, sunColor: 0xffb870, sunExp: 9, sunStrength: 0.5 },
  });

  assert.equal(stg.sharedUniforms.uSpecularAA.value, 0.65);
  assert.equal(stg.sharedUniforms.uFogHeight.value, 0.08);
  assert.equal(stg.sharedUniforms.uFogBase.value, 0.5);
  assert.equal(stg.sharedUniforms.uHasFogSun.value, 1);

  const mat = stg.material({
    specularAA: 0.85,
    uniforms: { uAmount: 0.5, uTint: new THREE.Vector3(1, 0.5, 0.2) },
    surface: `s.albedo = uTint * uAmount;`,
  });
  assert.equal(mat.uniforms.uSpecularAA.value, 0.85);
  assert.ok(mat.fragmentShader.includes("uniform float uAmount;"));
  assert.ok(mat.fragmentShader.includes("uniform vec3 uTint;"));
  assert.ok(mat.fragmentShader.includes("dFdx(Gnorm)"));
  assert.ok(mat.fragmentShader.includes("uFogHeight"));

  stg.look({ x: 0, y: 2, z: 10, target: [0, 2, -20] });
  const targetU = {
    uFw: { value: new THREE.Vector3() },
    uRt: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
    uTan: { value: 0 },
    uAsp: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
  };
  const basis = stg.cameraBasis(stg.cam, targetU);
  assert.ok(basis.forward.z < -0.99);
  assert.ok(targetU.uRt.value.x > 0.99);
  assert.equal(targetU.uCamPos.value.z, 10);

  stg.setLight({ dir: [0, 0.12, -1], fogHeight: 0.14, fogSunExp: 12, specularAA: 0.4 });
  assert.equal(stg.sharedUniforms.uFogHeight.value, 0.14);
  assert.equal(stg.sharedUniforms.uFogSunExp.value, 12);

  const state = { t: 0.5 };
  stg.render({ id: "out" }, state, {
    shafts: { strength: 0.4, decay: 0.93, falloff: 2.4 },
  });
  assert.ok(state._depth?.texture, "managed shafts should automatically request depth pass");
  assert.ok(postCalls[0].opts.shafts.strength > 0.35);
  assert.equal(postCalls[0].opts.shafts.sunUv.length, 2);
  stg.dispose();
});

test("GLSL_MEDIUM exports wave, sparkle, absorption, contact depth, and height fog helpers", () => {
  for (const fn of ["filteredWaveGrad", "sparkleGlint", "beerAbsorb", "linearDepthOf", "contactEdge", "heightFogFactor"]) {
    assert.ok(GLSL_MEDIUM.includes(fn), `missing ${fn} in GLSL_MEDIUM`);
  }
});

test("createSurfaceRibbon conforms to camber arc and custom parametric surface with normalOffset", () => {
  const arched = createSurfaceRibbon({ width: 10, height: 1.5, segU: 16, segV: 4, arc: 0.8 });
  assert.equal(arched.getAttribute("position").count, 17 * 5);
  assert.ok(arched.getAttribute("normal"));

  const lifted = createSurfaceRibbon({
    segU: 8,
    segV: 4,
    evalPoint: (u, v) => [(u - 0.5) * 6, 1.0, (v - 0.5) * 2],
    normalOffset: 0.5,
  });
  const pos = lifted.getAttribute("position");
  assert.ok(Math.abs(Math.abs(pos.getY(0) - 1.0) - 0.5) < 1e-4);
  arched.dispose();
  lifted.dispose();
});

test("createDepthTransition injects dtMaskAA, dtSoftShadow, and dtRimGlow when field snippet is provided", () => {
  const { ctx, passes } = makeMockCtx();
  const tr = createDepthTransition({
    dur: 1.4,
    field: `float depthField(vec2 uv) { return depthNormA(uv); }`,
    frag: `void main() { float m = dtMaskAA(vUv, p, 1.5); o = vec4(vec3(m), 1.0); }`,
  });
  const inst = tr.create(ctx);
  assert.ok(passes[0].frag.includes("float dtMaskAA("));
  assert.ok(passes[0].frag.includes("float dtSoftShadow("));
  assert.ok(passes[0].frag.includes("float dtRimGlow("));
  inst.dispose();
});

test("font-subset extracts unique CJK glyphs deterministically and warns gracefully for missing source fonts", async () => {
  const sample = `
    const a = "可透视的科学。";
    const b = '打开三道孔径 · 3.4×';
    const c = \`科学\\u754c\`;
  `;
  const cjk = extractCharsFromSource(sample, { cjkOnly: true });
  assert.ok(cjk.includes("科"));
  assert.ok(cjk.includes("学"));
  assert.ok(cjk.includes("界"));
  assert.ok(cjk.includes("·"));
  assert.ok(!cjk.includes("a"));
  assert.equal(cjk.indexOf("科"), cjk.lastIndexOf("科"));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-font-"));
  try {
    fs.writeFileSync(path.join(tmp, "scene.js"), sample, "utf8");
    const all = extractDeckCharacters(tmp, { cjkOnly: true, extraText: "光" });
    assert.ok(all.includes("光") && all.includes("学"));
    const res = await buildDeckFontSubsets(tmp, [{ family: "DeckCJK", src: "./missing.otf", weight: 700 }]);
    assert.equal(res.faces.length, 0);
    assert.equal(res.warnings.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  assert.ok(DEFAULT_FONT_PRESETS.cjkDisplay);
  assert.ok(fontCss("cjkDisplay", 96).includes("DeckCJK"));
});

test("stage handles ibl:none, synchronized setLight color/intensity, customDepth in updateShadow, and clearColor", () => {
  const { ctx, draws } = makeMockCtx();
  const customVisDuringDraws = [];
  const skipVisDuringDraws = [];
  const customMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  customMesh.userData.customDepth = true;
  const skipMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  skipMesh.userData.noShadow = true;

  const origDraw = ctx.gfx.draw;
  ctx.gfx.draw = (sc, cam, rt, opts) => {
    customVisDuringDraws.push(customMesh.visible);
    skipVisDuringDraws.push(skipMesh.visible);
    return origDraw(sc, cam, rt, opts);
  };

  const stg = createStage(ctx, {
    ibl: "none",
    keyColor: [1, 1, 1],
    keyIntensity: 2.0,
    shadow: { size: 512, extent: 10 },
  });
  stg.add(customMesh, skipMesh);

  assert.equal(stg.scene.environment, null);

  stg.setLight({ intensity: 4.0 });
  assert.equal(stg.keyLight.intensity, 4.0);
  assert.ok(Math.abs(stg.sharedUniforms.uSunCol.value.r - 4.0) < 1e-5);

  stg.setLight({ color: [1, 0.5, 0.25], intensity: 2.0 });
  assert.ok(Math.abs(stg.keyLight.color.r - 1.0) < 1e-5);
  assert.ok(Math.abs(stg.keyLight.color.g - 0.5) < 1e-5);
  assert.equal(stg.keyLight.intensity, 2.0);
  assert.ok(Math.abs(stg.sharedUniforms.uSunCol.value.r - 2.0) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uSunCol.value.g - 1.0) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uSunCol.value.b - 0.5) < 1e-5);

  let visInsideCustomShadow = null;
  let skipInsideCustomShadow = null;
  stg.updateShadow({
    onCustomDepth() {
      visInsideCustomShadow = customMesh.visible;
      skipInsideCustomShadow = skipMesh.visible;
    },
  });
  assert.equal(customVisDuringDraws[0], false);
  assert.equal(skipVisDuringDraws[0], false);
  assert.equal(visInsideCustomShadow, true);
  assert.equal(skipInsideCustomShadow, false);
  assert.equal(customMesh.visible, true);
  assert.equal(skipMesh.visible, true);

  draws.length = 0;
  stg.render({ id: "out" }, { t: 0.25 }, { clearColor: 0xf1eee7, clearAlpha: 0.9 });
  const mainDraw = draws.find((d) => d.rt === stg.rt);
  assert.equal(mainDraw.opts.color, 0xf1eee7);
  assert.equal(mainDraw.opts.alpha, 0.9);

  customMesh.geometry.dispose();
  customMesh.material.dispose();
  skipMesh.geometry.dispose();
  skipMesh.material.dispose();
  stg.dispose();
});

test("Cinema v2.6: env lighting presets, two-pass refractive render, GLSL_OPTICS helpers, and stage.dust", () => {
  assert.ok(GLSL_OPTICS.includes("studioEnvRadiance("));
  assert.ok(GLSL_OPTICS.includes("refractBack("));

  const { ctx, draws, postCalls } = makeMockCtx();
  ctx.gfx.H = 720;
  const stg = createStage(ctx, {
    ibl: "none",
    env: "darkroom",
    envIntensity: 1.4,
  });

  assert.equal(stg.sharedUniforms.uEnvStyle.value, 1);
  assert.equal(stg.sharedUniforms.uEnvIntensity.value, 1.4);

  const stgMat = stg.material({ surface: `s.albedo = vec3(0.5);` });
  assert.ok(stgMat.fragmentShader.includes("uEnvStyle"));
  assert.ok(stgMat.fragmentShader.includes("uBackMap"));

  stg.setLight({ env: "window", envIntensity: 0.9 });
  assert.equal(stg.sharedUniforms.uEnvStyle.value, 3);
  assert.equal(stg.sharedUniforms.uEnvIntensity.value, 0.9);

  const solidMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  glassMesh.userData.refractive = true;
  const dust = stg.dust({ count: 64, opacity: 0.5 });
  assert.equal(dust.points.isPoints, true);
  assert.equal(dust.points.userData.noShadow, true);

  const passSnapshots = [];
  const origDraw = ctx.gfx.draw;
  ctx.gfx.draw = (sc, cam, rt, opts) => {
    if (rt === stg.rt) {
      passSnapshots.push({
        solid: solidMesh.visible,
        glass: glassMesh.visible,
        dust: dust.points.visible,
        clear: opts?.clear,
      });
    }
    return origDraw(sc, cam, rt, opts);
  };

  stg.add(solidMesh, glassMesh);
  stg.render({ id: "out" }, { t: 0.4 });

  assert.equal(passSnapshots.length, 2);
  assert.deepEqual(passSnapshots[0], { solid: true, glass: false, dust: true, clear: true });
  assert.deepEqual(passSnapshots[1], { solid: false, glass: true, dust: false, clear: false });
  assert.equal(solidMesh.visible, true);
  assert.equal(glassMesh.visible, true);
  assert.equal(dust.points.visible, true);
  assert.equal(stg.sharedUniforms.uHasBack.value, 1);
  assert.ok(postCalls.some((c) => c.copy === true));

  solidMesh.geometry.dispose();
  solidMesh.material.dispose();
  glassMesh.geometry.dispose();
  glassMesh.material.dispose();
  stg.dispose();
});

test("Cinema v3.0: GLSL_MATERIALS, physics/director motion primitives, gobo + bounce, stage.sky, stage.director, and stage.worldText", () => {
  for (const fn of ["surfPaper(", "surfWood(", "surfPlaster(", "surfStone(", "surfBrushedMetal(", "surfFilmTint("]) {
    assert.ok(GLSL_MATERIALS.includes(fn), `missing ${fn}`);
  }

  // Spline & deterministic choreography/physics
  const mid = catmullRom([0, 0, 0], [0, 0, 10], [4, 2, 6], [6, 2, 2], 0.5);
  assert.equal(mid.length, 3);
  assert.ok(mid[0] > 1.5 && mid[0] < 2.5);
  assert.ok(staggeredCue(0.3, 0, 4, { start: 0, step: 0.2, dur: 0.4 }) > staggeredCue(0.3, 2, 4, { start: 0, step: 0.2, dur: 0.4 }));
  const tl = beatTimeline(0.6, { open: [0, 0.5], lock: { at: 0.4, zeta: 0.7, omega: 16 } });
  assert.equal(tl.open, 1);
  assert.ok(tl.lock > 0 && tl.lock < 1.2);
  const bAir = ballisticBounce(0.1, { pos0: [0, 1.5, 0], vel0: [-2, 0.2, 0], floorY: 0.05 });
  const bRest = ballisticBounce(5.0, { pos0: [0, 1.5, 0], vel0: [-2, 0.2, 0], floorY: 0.05 });
  assert.equal(bAir.air, true);
  assert.ok(bAir.y > 0.5);
  assert.equal(bRest.settled, true);
  assert.equal(bRest.y, 0.05);
  assert.ok(bRest.x < -0.5);
  assert.ok(Math.abs(dampedPendulum(6.0, { angle0: 0.8, damping: 1.5 })) < 0.01);

  // Stage gobo, 3-way bounce, sky, director auto-DoF, and worldText
  const { ctx, postCalls } = makeMockCtx();
  const stg = createStage(ctx, {
    ibl: "none",
    env: "window",
    gobo: { type: "window", scale: 0.42, bar: 0.07, softness: 0.04, strength: 0.9, offset: [0.1, -0.2] },
    bounceColor: 0xd4aa78,
    bounceStrength: 0.5,
  });
  assert.equal(stg.sharedUniforms.uGoboType.value, 1);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboParams.value.x - 0.42) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOffset.value.y - -0.2) < 1e-5);
  assert.equal(stg.sharedUniforms.uBounceStrength.value, 0.5);

  stg.setLight({ gobo: "arch", goboScale: 0.5, bounceStrength: 0.65 });
  assert.equal(stg.sharedUniforms.uGoboType.value, 3);
  assert.equal(stg.sharedUniforms.uGoboParams.value.x, 0.5);
  assert.equal(stg.sharedUniforms.uBounceStrength.value, 0.65);

  const mat = stg.material({ surface: `s.albedo = vec3(0.8);` });
  assert.ok(mat.fragmentShader.includes("stageGobo("));
  assert.ok(mat.fragmentShader.includes("uBounceStrength"));

  const sky = stg.sky({ zenith: 0x3b6ca8, clouds: true, cloudCoverage: 0.4 });
  assert.equal(sky._isSky, true);
  let skyRendered = 0;
  const origSkyRender = sky.render.bind(sky);
  sky.render = (rt, c) => {
    skyRendered++;
    return origSkyRender(rt, c);
  };

  const beats = [{ dur: 3, hold: 3 }, { dur: 4, hold: 4 }];
  const shots = [
    { beat: 0, at: 0, pos: [0, 2, 10], target: [0, 1, 0], fov: 36, aperture: 0.5, logDist: 1 },
    { beat: 1, at: 0, pos: [4, 2, 10], target: [0, 1, 0], fov: 28, aperture: 0.9, logDist: 2 },
  ];
  const evalMid = evalDirector({ beat: 0, at: () => 3 }, shots, { beats });
  assert.ok(Math.abs(evalMid.fov - 32) < 1e-4);
  const dir = stg.director(shots, { beats });
  dir.update({ beat: 1, at: () => 0, t: 6 });
  assert.equal(stg.cam.fov, 28);
  assert.ok(dir.state.focusDist > 18);

  postCalls.length = 0;
  stg.render({ id: "out" }, { t: 6 }, { sky });
  assert.equal(skyRendered, 1);
  const postCall = postCalls.find((c) => !c.copy);
  assert.equal(postCall.opts.aperture, 0.9);
  assert.ok(postCall.opts.focusDist > 18);

  let inStageCalled = false;
  const fakeBlock = {
    inStage(stageRef, scale) {
      inStageCalled = stageRef === stg && scale === 0.01;
      return new THREE.Group();
    },
  };
  const wt = stg.worldText(fakeBlock, { scale: 0.01, pos: [1, 2, 3] });
  assert.equal(inStageCalled, true);
  assert.equal(wt.group.position.x, 1);
  assert.ok(stg.scene.children.includes(wt.group));

  stg.dispose();
});

test("Cinema v3.1: distance-softened organic gobo, stage.volumetrics raymarch + depth + disposal, sky gain, and gobo-lit CoC dust auto-focus", () => {
  const { ctx, postCalls } = makeMockCtx();
  ctx.gfx.H = 1080;
  const stg = createStage(ctx, {
    ibl: "none",
    env: "window",
    gobo: {
      type: "window",
      scale: 0.38,
      bar: 0.07,
      softness: 0.02,
      strength: 0.85,
      plane: [0, 0, -1, 3.45],
      penumbra: 0.016,
      organic: 0.55,
      organicScale: 1.2,
      sway: 0.28,
    },
  });

  assert.ok(Math.abs(stg.sharedUniforms.uGoboRefPlane.value.w - 3.45) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOrganic.value.x - 0.55) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOrganic.value.y - 1.2) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOrganic.value.z - 0.016) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOrganic.value.w - 0.28) < 1e-5);

  stg.setLight({ goboPenumbra: 0.024, goboOrganic: 0.4, goboOrganicScale: 1.5, goboSway: 0.45, goboPlane: [1, 0, 0, 4.0] });
  assert.ok(Math.abs(stg.sharedUniforms.uGoboRefPlane.value.x - 1) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboRefPlane.value.w - 4.0) < 1e-5);
  assert.ok(Math.abs(stg.sharedUniforms.uGoboOrganic.value.z - 0.024) < 1e-5);

  const mat = stg.material({ surface: `s.albedo = vec3(0.7);` });
  assert.ok(mat.fragmentShader.includes("uGoboRefPlane"));
  assert.ok(mat.fragmentShader.includes("uGoboOrganic"));

  const sky = stg.sky({ gain: 2.3 });
  assert.ok(Math.abs(sky.u.uSkyGain.value - 2.3) < 1e-5);
  sky.set({ gain: 2.8 });
  assert.ok(Math.abs(sky.u.uSkyGain.value - 2.8) < 1e-5);

  const vol = stg.volumetrics({
    boundsMin: [-5, 0, -3.4],
    boundsMax: [5, 4, 3.8],
    steps: 20,
    density: 0.03,
    windowPlane: [0, 0, -1, 3.45],
    windowGlow: 0.25,
  });
  assert.equal(vol.rt, null);
  vol.set({ density: 0.036, fade: 0.9 });
  assert.ok(Math.abs(vol.uniforms.uVolDensity.value - 0.036) < 1e-5);

  const dust = stg.dust({ count: 120, goboLit: true, shadowFloor: 0.03, cocStrength: 4.5 });
  assert.equal(dust._autoFocus, true);
  assert.equal(dust.uniforms.uGoboLit.value, 1);
  assert.ok(dust.points.material.vertexShader.includes("stageGobo("));
  assert.ok(dust.points.material.vertexShader.includes("uCocStrength"));
  assert.ok(dust.points.material.vertexShader.includes("uEnergyBoost"));

  const legacyDust = stg.dust({ count: 16 });
  assert.equal(legacyDust.uniforms.uGoboLit.value, 0);
  assert.equal(legacyDust.uniforms.uCocStrength.value, 0);

  const dir = stg.director([{ beat: 0, at: 0, pos: [0, 2, 7], target: [0, 2, 0], fov: 35, aperture: 0 }], {
    beats: [{ dur: 3, hold: 3 }],
  });
  dir.update({ beat: 0, at: () => 0, t: 1.2 });

  stg.render({ id: "out" }, { t: 1.2 });
  assert.ok(stg.depthRt !== null, "active stage.volumetrics() must allocate depth target");
  assert.ok(vol.rt !== null, "active stage.volumetrics() must allocate half-res march target");
  assert.ok(vol.marchPass.frag.includes("stageGobo("));
  assert.ok(vol.applyPass.frag.includes("uVolFade"));
  assert.ok(Math.abs(dust.uniforms.uDustFocus.value - 7.0) < 1e-4, "goboLit dust should auto-sync focus distance from director");
  assert.ok(postCalls.some((c) => !c.copy && c.opts.depth !== null));

  const allocatedVolRt = vol.rt;
  stg.dispose();
  assert.equal(allocatedVolRt.freed, true);
  assert.equal(vol._disposed, true);
});

test("Cinema v3.2: non-window gobos, cone/maskGLSL volumetrics, material shade hook, Gaussian env strips, bandlimited metal, dual-radius refract blur, instanced warning, wrapU stitching, rise clip release, and axis-tick prose exemption", () => {
  // Smooth Gaussian env radiance & fwidth-bandlimited brushed metal
  assert.ok(GLSL_OPTICS.includes("sqrt(rClamped)"));
  assert.ok(GLSL_MATERIALS.includes("fwidth(p * stretch)"));

  // TextBlock rise releases clipping when settled
  const textSrc = fs.readFileSync(path.resolve("packages/superslide/src/text.js"), "utf8");
  assert.ok(textSrc.includes("tin < 0.999 || tout > 0.001 ? 1 : 0"));

  // Non-window gobo modes (slit/cone/crevasse) & material custom shade + stageFog + thickness
  const { ctx, passes } = makeMockCtx();
  const stg = createStage(ctx, { ibl: "none", gobo: { type: "slit", bar: 0.08 }, refractBlur: 1.3 });
  assert.equal(stg.sharedUniforms.uGoboType.value, 5);
  stg.setLight({ gobo: "cone" });
  assert.equal(stg.sharedUniforms.uGoboType.value, 6);
  stg.setLight({ gobo: "crevasse" });
  assert.equal(stg.sharedUniforms.uGoboType.value, 7);

  const customMat = stg.material({
    surface: `s.albedo = vec3(0.2, 0.7, 0.8); s.thickness = 0.6;`,
    shade: `o = vec4(stageFog(s.albedo, vWorld), 0.9);`,
  });
  assert.ok(customMat.fragmentShader.includes("uniform mat4 viewMatrix;"));
  assert.ok(customMat.fragmentShader.includes("vec3 stageFog("));
  assert.ok(customMat.fragmentShader.includes("float thickness;"));
  assert.ok(customMat.fragmentShader.includes("o = vec4(stageFog(s.albedo, vWorld), 0.9);"));
  assert.ok(!customMat.fragmentShader.includes("vec3 lit = stageShade(s, vWorld, vNormal, vShadowCoord);"));

  // Localized cone volumetric + custom maskGLSL & auto-declared uniform
  const vol = stg.volumetrics({
    mode: "cone",
    origin: [0, 5, 0],
    dir: [0, -1, 0],
    coneAngle: 0.45,
    coneSoftness: 0.2,
    range: 12,
    maskGLSL: `float volMask(vec3 p, vec3 L) { return smoothstep(0.0, 2.0, p.y) * uPulse; }`,
    uniforms: { uPulse: 0.85 },
  });
  assert.equal(vol.uniforms.uVolMode.value, 1);
  assert.equal(vol.uniforms.uPulse.value, 0.85);
  vol.set({ mode: "directional", range: 16 });
  assert.equal(vol.uniforms.uVolMode.value, 0);
  assert.equal(vol.uniforms.uVolConeParams.value.z, 16);

  // Dual-radius 4-pass separable refraction blur
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  glass.userData.refractive = true;
  stg.add(glass);
  let blurRenders = 0;
  const origPass = ctx.gfx.pass;
  ctx.gfx.pass = (frag, uniforms, opts) => {
    const p = origPass(frag, uniforms, opts);
    if (frag.includes("0.227027")) {
      const origR = p.render;
      p.render = (...a) => {
        blurRenders++;
        return origR(...a);
      };
    }
    return p;
  };
  stg.render({ id: "out" }, { t: 0.5 });
  assert.equal(blurRenders, 4, "refraction frosted map should run dual-radius (4 separable) Gaussian passes");
  assert.ok(vol.marchPass.frag.includes("uniform float uPulse;"));
  assert.ok(vol.marchPass.frag.includes("volMask(p, lightDir)"));

  // createInstancedField warns loudly when RawShaderMaterial lacks instanceMatrix
  const warned = [];
  const origWarn = console.warn;
  console.warn = (m) => warned.push(String(m));
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const badMat = stg.material({ surface: `s.albedo = vec3(1.0);` });
  const goodMat = stg.material({ instanced: true, surface: `s.albedo = vec3(1.0);` });
  try {
    const mBad = createInstancedField(box, badMat, 8);
    const mGood = createInstancedField(box, goodMat, 8);
    mBad.geometry.dispose();
    mGood.geometry.dispose();
  } finally {
    console.warn = origWarn;
  }
  assert.equal(warned.length, 1);
  assert.ok(warned[0].includes("instanceMatrix"));

  // createParametricSurface wrapU stitches periodic seam normals smoothly on closed deformed cylinder
  const cyl = createParametricSurface(
    16,
    4,
    (u, v) => {
      const a = u * Math.PI * 2;
      const r = 1 + 0.25 * Math.sin(a * 3 + 0.4);
      return [Math.cos(a) * r, v * 2, Math.sin(a) * r];
    },
    { wrapU: true }
  );
  const nAttr = cyl.getAttribute("normal");
  const row2Start = 2 * 17;
  const row2End = row2Start + 16;
  assert.ok(Math.abs(nAttr.getX(row2Start) - nAttr.getX(row2End)) < 1e-5);
  assert.ok(Math.abs(nAttr.getZ(row2Start) - nAttr.getZ(row2End)) < 1e-5);
  cyl.dispose();

  // analyzeSceneCraft exempts compact numeric/unit axis ticks from PROSE_OVERLOAD
  const craftOk = analyzeSceneCraft([
    {
      id: "lab",
      medium: "world",
      legibility: {
        blockCount: 4,
        craft: { totalChars: 71, maxBlockLines: 2, scaleRatio: 3.0 },
        blocks: [
          { text: "Nothing vanished. Ice locked the sky.", chars: 32 },
          { text: "Twenty four hours of pruning.", chars: 25 },
          { text: "0 m", chars: 2 },
          { text: "3,270 m", chars: 6 },
          { text: "420 ppm", chars: 6 },
        ],
      },
      samples: [],
    },
  ]);
  assert.equal(craftOk.perScene[0].issues.some((i) => i.code === "PROSE_OVERLOAD"), false);

  box.dispose();
  glass.geometry.dispose();
  glass.material.dispose();
  assert.ok(passes.length > 0);
  stg.dispose();
});
