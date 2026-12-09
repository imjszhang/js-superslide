import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  createStage,
  createDepthTransition,
  createLiveTransition,
  mergeGeometries,
  createInstancedField,
  createParametricSurface,
  seededRandom,
  GLSL_MATH,
} from "../packages/superslide/src/index.js";
import { analyzeSceneCraft, analyzeBoundaryContinuity } from "../cli/oracle.js";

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
      draws.push({ scene, cam, rt, opts, override: scene.overrideMaterial });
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
      const p = {
        frag,
        u,
        renders: [],
        disposed: false,
        render(out) {
          p.renders.push(out);
        },
        dispose() {
          p.disposed = true;
        },
      };
      passes.push(p);
      return p;
    },
  };
  return { ctx: { gfx, view: { w: 1920, h: 1080 } }, targets, draws, postCalls, passes };
}

test("stage exposes managed shadow pass, sharedUniforms, physical material factory, reflection, and depth publishing", () => {
  const { ctx, draws, postCalls } = makeMockCtx();
  const stage = createStage(ctx, {
    fov: 35,
    near: 0.2,
    far: 120,
    ibl: "void",
    shadow: { size: 2048, extent: 20, dir: [1, 2, 1], bias: 0.0007, radius: 2.2 },
  });

  const mat = stage.material({
    instanced: true,
    extraFrag: GLSL_MATH,
    surface: `
      s.albedo = vec3(0.8, 0.78, 0.72);
      s.roughness = 0.42;
      s.metallic = 0.15;
    `,
    uniforms: { uTint: new THREE.Color(0xffffff) },
  });
  assert.equal(mat.glslVersion, THREE.GLSL3);
  assert.equal(mat.uniforms.uSunDir, stage.sharedUniforms.uSunDir);
  assert.equal(mat.uniforms.uShadowMap, stage.sharedUniforms.uShadowMap);
  assert.ok(mat.vertexShader.includes("in mat4 instanceMatrix;"));
  assert.ok(mat.fragmentShader.includes("stageShade"));

  stage.setLight({ dir: [0, 1, 1], color: 0xffeedd, intensity: 3.0, fogDensity: 0.015 });
  assert.equal(stage.sharedUniforms.uFogDensity.value, 0.015);

  const refl = stage.reflection({ planeY: 0, scale: 0.5 });
  refl.render([], null);
  assert.ok(refl.uReflMap.value);

  const state = { t: 1.2, _wantDepth: false };
  const out = { id: "out" };
  stage.render(out, state, { post: { ao: 0.6, aoRadius: 0.9 } });
  // Auto shadow draw + main draw + depth draw (because post.ao > 0) + reflection draw = 4 draws
  assert.equal(draws.length, 4);
  assert.ok(state._depth && state._depth.texture, "depth texture should be published on state");
  assert.equal(state._depth.near, 0.2);
  assert.equal(postCalls[0].opts.ao, 0.6);
  assert.equal(postCalls[0].opts.camFov, 35);

  stage.dispose();
  assert.equal(stage.rt.freed, true);
  assert.equal(stage.shadowRt.freed, true);
  assert.equal(stage.depthRt.freed, true);
});

test("geo helpers merge geometries, build deterministic instanced fields, and evaluate parametric surfaces", () => {
  const b1 = new THREE.BoxGeometry(1, 1, 1);
  const b2 = new THREE.CylinderGeometry(0.4, 0.4, 2, 8);
  const m = new THREE.Matrix4().makeTranslation(0, 2, 0);
  const merged = mergeGeometries([b1, { geo: b2, matrix: m }], { disposeInputs: true });
  assert.ok(merged.getAttribute("position").count > 36);
  assert.ok(merged.getAttribute("normal"));
  assert.ok(merged.getAttribute("uv"));

  const rng = seededRandom(42);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial();
  const field = createInstancedField(
    unit,
    mat,
    25,
    (i, c, api) => {
      if (i % 5 === 0) return false;
      api.pos(rng() * 10, 0, rng() * 10).scale(1, 1 + rng() * 4, 1).attr("aInstA", c, rng(), 0.5, 0.2, 1);
    },
    { extraAttrs: { aInstA: 4 } }
  );
  assert.equal(field.count, 20);
  assert.ok(field.geometry.getAttribute("aInstA"));

  const surf = createParametricSurface(8, 6, (u, v) => [(u - 0.5) * 10, Math.sin(u * Math.PI), (v - 0.5) * 10]);
  assert.equal(surf.getAttribute("position").count, 9 * 7);
  assert.ok(surf.getAttribute("normal"));
  merged.dispose();
  unit.dispose();
  field.geometry.dispose();
  mat.dispose();
  surf.dispose();
});

test("createDepthTransition and createLiveTransition set scheduling flags and clean seam handoffs", () => {
  const { ctx, postCalls, passes } = makeMockCtx();
  const dTr = createDepthTransition({
    dur: 1.5,
    frag: `void main() { o = mix(texture(tA, vUv), texture(tB, vUv), step(depthNormA(vUv), p)); }`,
  });
  assert.equal(dTr.needsDepth, true);
  assert.equal(dTr.linked, true);
  const dInst = dTr.create(ctx);
  const A = { texture: { id: "A" } };
  const B = { texture: { id: "B" } };
  const out = { id: "out" };
  dInst.render({ A, B, depthA: { id: "dA" }, p: 0.5, out, a: {}, b: {}, sa: {}, sb: {} });
  assert.equal(passes[0].u.uHasDepthA.value, 1);
  assert.equal(passes[0].u.uHasDepthB.value, 0);
  dInst.dispose();

  const lTr = createLiveTransition({ dur: 1.7, host: "A", handoffStart: 0.98 });
  assert.equal(lTr.liveB, true);
  assert.equal(lTr.liveA, false);
  const lInst = lTr.create(ctx);
  lInst.render({ A, B, p: 0.5, out });
  assert.equal(postCalls[0].copy, true);
  assert.equal(postCalls[0].src, A);
  lInst.render({ A, B, p: 0.99, out });
  assert.equal(passes[1].renders.length, 1);
  lInst.dispose();
});

test("oracle flags static wallpaper drift, medium monotony, flat ghost transitions, and exempts crisp graphic medium", () => {
  const W = 24;
  const H = 16;
  const makeGrid = (fn) => {
    const rgb = new Array(W * H * 3);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const [r, g, b] = fn(x, y);
        const i = (y * W + x) * 3;
        rgb[i] = r;
        rgb[i + 1] = g;
        rgb[i + 2] = b;
      }
    }
    return { w: W, h: H, rgb };
  };

  // Subtle uniform brightness bump (totalMotion > 0.015 across 5 steps, yet wallpaper-flat end-to-end)
  const driftFrames = [0, 3, 6, 9, 12, 14].map((d) =>
    makeGrid((x, y) => ((x + y) % 2 === 0 ? [35 + d, 42 + d, 50 + d] : [155 + d, 148 + d, 140 + d]))
  );
  // Crisp white Swiss graphic poster with a bold dark wordmark block
  const graphicFrame = makeGrid((x, y) => (x >= 4 && x <= 8 && y >= 6 && y <= 8 ? [12, 14, 18] : [246, 245, 242]));
  const graphicStart = makeGrid((x, y) => (x >= 1 && x <= 22 && y >= 1 && y <= 10 ? [210, 34, 24] : [246, 245, 242]));

  const craft = analyzeSceneCraft([
    { id: "d1", medium: "world", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: driftFrames },
    { id: "d2", medium: "world", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: driftFrames },
    { id: "d3", medium: "world", legibility: { blockCount: 1, craft: { totalChars: 8 } }, samples: driftFrames },
    {
      id: "g1",
      medium: "graphic",
      legibility: { blockCount: 1, craft: { totalChars: 6 } },
      samples: [graphicStart, graphicStart, graphicFrame, graphicFrame],
    },
  ]);

  assert.ok(craft.perScene[0].issues.some((i) => i.code === "STATIC_WALLPAPER"));
  assert.ok(craft.perScene[2].issues.some((i) => i.code === "MEDIUM_MONOTONY"));
  assert.equal(craft.perScene[3].issues.some((i) => i.code === "FLAT_LIGHTING"), false);

  const gridA = makeGrid(() => [20, 30, 50]);
  const gridB = makeGrid(() => [235, 220, 195]);
  const gridGhost = makeGrid(() => [128, 125, 122]);
  const gridCrisp = makeGrid((x) => (x < W / 2 ? [20, 30, 50] : [235, 220, 195]));

  const ghostRes = analyzeBoundaryContinuity([
    {
      from: "a",
      to: "b",
      transition: "soft-dissolve",
      dur: 1.4,
      linked: true,
      reverseOk: true,
      samples: { aEnd: gridA, p02: gridA, p25: gridGhost, p50: gridGhost, p75: gridGhost, p98: gridB, bStart: gridB },
    },
    {
      from: "a",
      to: "b",
      transition: "hard-portal",
      dur: 1.4,
      linked: true,
      reverseOk: true,
      samples: { aEnd: gridA, p02: gridA, p25: gridCrisp, p50: gridCrisp, p75: gridCrisp, p98: gridB, bStart: gridB },
    },
  ]);
  assert.ok(ghostRes.boundaries[0].issues.some((i) => i.code === "FLAT_GHOST_TRANSITION"));
  assert.equal(ghostRes.boundaries[1].issues.some((i) => i.code === "FLAT_GHOST_TRANSITION"), false);
});
