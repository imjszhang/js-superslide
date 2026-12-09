import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  GLSL_OPTICS,
  GLSL_ATMOS,
  GLSL_SURFACE,
  createStage,
  createSurfaceTransition,
  createSurfaceTexture,
  drawEngravedText,
  cue,
  timelineWindow,
  ease,
} from "../packages/superslide/src/index.js";

test("GLSL_OPTICS exposes physical optics shader helpers", () => {
  for (const fn of [
    "fresnelSchlick",
    "intersectPlane",
    "chromaticSample",
    "spectralDispersion",
    "softRectShadow",
  ]) {
    assert.ok(GLSL_OPTICS.includes(fn), `missing ${fn} in GLSL_OPTICS`);
  }
});

test("GLSL_ATMOS and GLSL_SURFACE expose neutral physical shading libraries", () => {
  for (const fn of ["skyRadiance", "cloudLayer", "aerialPerspective", "sunShaftScatter"]) {
    assert.ok(GLSL_ATMOS.includes(fn), `missing ${fn} in GLSL_ATMOS`);
  }
  for (const fn of [
    "paperGrain",
    "stoneGrain",
    "waterRipples",
    "perturbNormal2",
    "sampleShadowPCF",
    "hemiBounceLight",
  ]) {
    assert.ok(GLSL_SURFACE.includes(fn), `missing ${fn} in GLSL_SURFACE`);
  }
  assert.equal(typeof createSurfaceTexture, "function");
  assert.equal(typeof drawEngravedText, "function");
});

test("timelineWindow and cue compute deterministic beat-relative second windows", () => {
  assert.equal(timelineWindow(0.4, 0.5, 2.0), 0);
  assert.equal(timelineWindow(2.5, 0.5, 2.0), 1);
  assert.equal(timelineWindow(1.5, 0.5, 2.0, ease.lin), 0.5);

  const mockState = { at: (i) => (i === 1 ? 1.8 : 0.4) };
  assert.equal(cue(mockState, 1, 0.8, 2.0, ease.lin), 0.5);
  assert.equal(cue(mockState, 0, 0.5, 1.0, ease.lin), 0);
});

test("createStage keeps 4x MSAA color separate from lazy non-MSAA DoF depth target", () => {
  const targetOpts = [];
  const postCalls = [];
  const drawCalls = [];
  const freed = [];

  const fakeCtx = {
    view: { x0: 0, y0: 0, w: 1920, h: 1080 },
    gfx: {
      aspect: 16 / 9,
      owner: "slot-0",
      r: null,
      target(o) {
        targetOpts.push({ ...o, owner: this.owner });
        return {
          id: o.depthTexture ? "stage-depth-rt" : "stage-color-rt",
          depthTexture: o.depthTexture ? { id: "depth-tex" } : null,
        };
      },
      free(rt) {
        freed.push(rt.id);
      },
      draw(scene, cam, rt, opts) {
        drawCalls.push({ scene, cam, rt, opts, override: Boolean(scene.overrideMaterial) });
      },
      post(rt, out, opts) {
        postCalls.push({ rt, out, opts });
      },
    },
  };

  const stage = createStage(fakeCtx, {
    fov: 40,
    near: 0.2,
    far: 50,
    depthTexture: true,
    samples: 4,
    fog: { color: 0x050c10, density: 0.04 },
  });

  // Main color FBO retains 4x MSAA with depthTexture disabled (WebGL2 rule)
  assert.equal(targetOpts.length, 1);
  assert.equal(targetOpts[0].depthTexture, false);
  assert.equal(targetOpts[0].samples, 4);
  assert.equal(stage.depthRt, null);
  assert.ok(stage.scene.fog);

  stage.look({ x: 1, y: 2, z: 5, target: [0, 0, 0], mouse: { x: 0.5, y: 0 }, parallax: [0.2, 0] });
  assert.ok(Math.abs(stage.cam.position.x - 1.1) < 1e-6);

  const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.MeshBasicMaterial());
  const portal = stage.projectQuad(quadMesh, [
    new THREE.Vector3(-1, 0.5, 0),
    new THREE.Vector3(1, 0.5, 0),
    new THREE.Vector3(1, -0.5, 0),
    new THREE.Vector3(-1, -0.5, 0),
  ]);
  assert.equal(portal.c.length, 4);

  const outRt = { id: "out" };
  // Without DoF aperture, extra depth pass is skipped
  stage.render(outRt, { t: 1.0 }, { post: { aperture: 0 } });
  assert.equal(drawCalls.length, 1);
  assert.equal(targetOpts.length, 1);
  assert.equal(postCalls[0].opts.depth, null);
  assert.equal(postCalls[0].opts.aa, "fxaa");

  // With DoF aperture > 0, lazy non-MSAA depth target is allocated under original owner
  stage.render(outRt, { t: 2.5 }, { post: { aperture: 0.45, focusDist: 5.0 } });
  assert.equal(targetOpts.length, 2);
  assert.equal(targetOpts[1].depthTexture, true);
  assert.equal(targetOpts[1].samples, 0);
  assert.equal(targetOpts[1].owner, "slot-0");
  assert.equal(drawCalls.length, 3);
  assert.equal(drawCalls[2].override, true);
  assert.equal(stage.scene.overrideMaterial, null);
  assert.deepEqual(postCalls[1].opts.depth, { id: "depth-tex" });
  assert.equal(postCalls[1].opts.aperture, 0.45);
  assert.equal(postCalls[1].opts.camNear, 0.2);

  stage.dispose();
  assert.deepEqual(freed, ["stage-color-rt", "stage-depth-rt"]);
});

test("createSurfaceTransition builds lit + shadowed 3D passes and respects linked + fast-paths", () => {
  const copied = [];
  const drawn = [];
  let freed = null;

  const fakeCtx = {
    view: { x0: 0, y0: 0, w: 1920, h: 1080 },
    gfx: {
      aspect: 16 / 9,
      target(o) {
        return { id: "rt3d", opts: o, texture: "tex-3d" };
      },
      free(rt) {
        freed = rt;
      },
      copy(src, out) {
        copied.push({ src, out });
      },
      draw(scene, cam, out, opts) {
        drawn.push({ childCount: scene.children.length, cam, out, opts });
      },
    },
  };

  const tr = createSurfaceTransition({
    dur: 1.75,
    linked: true,
    uniforms: { uCurl: 0.5 },
    deform: `
      void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
        pos.z += sin(p * 3.14159) * uv.x * uCurl;
        alpha = 1.0 - smoothstep(0.8, 1.0, p);
      }
    `,
    onFrame(u, info) {
      u.uCurl.value = info.p;
    },
    foley: { pad: "air", freq: [200, 1200, 400], gain: 0.2 },
  });

  assert.equal(tr.dur, 1.75);
  assert.equal(tr.linked, true);
  assert.ok(tr.foley);

  const inst = tr.create(fakeCtx);
  const A = { id: "A", texture: "texA" };
  const B = { id: "B", texture: "texB" };
  const out = { id: "out" };
  const a = { inst: { carry: () => ({ x: 100, y: 100, w: 400, h: 300 }) } };
  const b = { inst: { carry: () => ({ x: 600, y: 200, w: 500, h: 400 }) } };

  inst.render({ A, B, p: 0, out, a, b, sa: {}, sb: {}, time: 0 });
  inst.render({ A, B, p: 1, out, a, b, sa: {}, sb: {}, time: 1.75 });
  assert.equal(copied.length, 2);

  inst.render({ A, B, p: 0.5, out, a, b, sa: {}, sb: {}, time: 0.85 });
  // copy B -> rt3d, draw shadow, draw surface, copy rt3d -> out
  assert.equal(drawn.length, 2);
  assert.equal(copied.length, 4);
  assert.strictEqual(drawn[0].opts.clearDepth, true);
  assert.strictEqual(drawn[1].opts.clearDepth, true);

  inst.dispose();
  assert.equal(freed.id, "rt3d");
});
