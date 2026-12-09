import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as THREE from "three";
import {
  createStage,
  createDepthTransition,
  createSurfaceRibbon,
  GLSL_MEDIUM,
  DEFAULT_FONT_PRESETS,
  fontCss,
} from "../packages/superslide/src/index.js";
import { extractCharsFromSource, extractDeckCharacters, buildDeckFontSubsets } from "../cli/font-subset.js";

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
