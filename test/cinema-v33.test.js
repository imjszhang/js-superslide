import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import {
  createStage,
  createPortalCompositor,
  createDepthTransition,
  createLiveTransition,
  createSurfaceTransition,
  portalIn,
  portalOut,
  computeCreaseAO,
  extrudeBeveled,
  latheSmooth,
  seatOn,
  evalDirector,
  ease,
  GLSL_MATERIALS,
  GLSL_MEDIUM,
} from "../packages/superslide/src/index.js";
import { analyzeBoundaryContinuity } from "../cli/oracle.js";

function makeMockCtx(aspect = 16 / 9) {
  const passes = [];
  const targets = [];
  const postCalls = [];
  const copies = [];
  const gfx = {
    aspect,
    owner: "v33-test",
    renderer: { capabilities: { isWebGL2: true }, maxSamples: 4 },
    target(opts = {}) {
      const rt = {
        opts,
        width: opts.w || 1280,
        height: opts.h || 720,
        texture: { id: `tex_${targets.length}`, anisotropy: 1 },
        depthTexture: opts.depthTexture ? { id: `depth_${targets.length}` } : null,
        freed: false,
      };
      targets.push(rt);
      return rt;
    },
    free(rt) {
      if (rt) rt.freed = true;
    },
    pass(frag, uniforms = {}, opts = {}) {
      const u = { uRes: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 } };
      for (const [k, v] of Object.entries(uniforms)) {
        u[k] = v && typeof v === "object" && "value" in v ? v : { value: v };
      }
      const p = { frag, u, opts, renders: 0, disposed: false, render() { p.renders++; }, dispose() { p.disposed = true; } };
      passes.push(p);
      return p;
    },
    copy(src, dst) {
      copies.push({ src, dst });
    },
    draw() {},
    post(src, dst, opts) {
      postCalls.push({ src, dst, opts });
    },
  };
  return { ctx: { gfx, view: { x0: 0, y0: 0, w: 1920, h: 1080 } }, passes, targets, postCalls, copies };
}

function makeSolidRgb(r, g, b, count = 48) {
  const rgb = new Array(count * 3);
  for (let i = 0; i < count; i++) {
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
  }
  return { rgb, lumaMean: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
}

function makeLBracketGeometry({ indexed = true } = {}) {
  // Two orthogonal quads meeting along x = 0 with normals (+Y on floor z in [-1,1], x in [0,1];
  // +X on wall y in [0,1], z in [-1,1]) forming a 90-degree concave crease along (0, 0, z).
  const positions = [
    // floor (normal +Y): (0,0,-1), (0,0,1), (1,0,1), (1,0,-1)
    0, 0, -1,
    0, 0, 1,
    1, 0, 1,
    1, 0, -1,
    // wall (normal +X): (0,0,-1), (0,1,-1), (0,1,1), (0,0,1)
    0, 0, -1,
    0, 1, -1,
    0, 1, 1,
    0, 0, 1,
    // degenerate zero-area triangle touching crease
    0, 0, 0,
    0, 0, 0,
    0, 0, 0,
  ];
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return indexed ? geo : geo.toNonIndexed();
}

test("Cinema v3.3: evalDirector enter/exit ramps are optional, continuous, and stateless", () => {
  const beats = [
    { delay: 0, dur: 4, hold: 2 },
    { delay: 0, dur: 4, hold: 2 },
  ];
  const shots = [
    { beat: 0, at: 0, pos: [0, 2, 8], target: [0, 0, 0], fov: 36, roll: 0 },
    { beat: 1, at: 2, pos: [2, 3, 6], target: [0, 0.5, 0], fov: 40, roll: 0.05 },
  ];
  const sMid = { beat: 0, t: 1.5, at: () => 1.5, enter: 1, exit: 0 };
  const base = evalDirector(sMid, shots, { beats });
  const same = evalDirector(sMid, shots, {
    beats,
    enter: { pos: [0, 0, 2], target: [0, 0, -2], fov: 28 },
    exit: { offsetPos: [0, 0, -4], offsetFov: -8 },
  });
  assert.deepEqual(same, base);

  // Absolute enter shot matches exactly at enter=0 and rejoins base at enter=1
  const enterShot = { pos: [-3, 1, 2], target: [0, 1, -1], fov: 28, roll: -0.1, ease: ease.lin };
  const atEnter0 = evalDirector({ ...sMid, enter: 0 }, shots, { beats, enter: enterShot });
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(atEnter0.pos[i] - enterShot.pos[i]) < 1e-6);
    assert.ok(Math.abs(atEnter0.target[i] - enterShot.target[i]) < 1e-6);
  }
  assert.ok(Math.abs(atEnter0.fov - 28) < 1e-6);
  assert.ok(Math.abs(atEnter0.roll + 0.1) < 1e-6);

  const atEnterHalf = evalDirector({ ...sMid, enter: 0.5 }, shots, { beats, enter: enterShot });
  assert.ok(Math.abs(atEnterHalf.fov - (28 + base.fov) * 0.5) < 1e-6);

  // Relative exit offset matches base at exit=0 and offset target at exit=1 (reversible/stateless)
  const exitOffset = { offsetPos: [1, -0.5, -3], offsetTarget: [0, 0.25, 0], offsetFov: -6, ease: ease.lin };
  const atExit1a = evalDirector({ ...sMid, exit: 1 }, shots, { beats, exit: exitOffset });
  const atExit0 = evalDirector({ ...sMid, exit: 0 }, shots, { beats, exit: exitOffset });
  const atExit1b = evalDirector({ ...sMid, exit: 1 }, shots, { beats, exit: exitOffset });
  assert.deepEqual(atExit0, base);
  assert.deepEqual(atExit1a, atExit1b);
  assert.ok(Math.abs(atExit1a.pos[2] - (base.pos[2] - 3)) < 1e-6);
  assert.ok(Math.abs(atExit1a.fov - (base.fov - 6)) < 1e-6);
});

test("Cinema v3.3: fitCameraToRect covers flush across aspect ratios and bindPortal handles rect, circle, and near-plane safety", () => {
  for (const aspect of [16 / 9, 4 / 3]) {
    const { ctx } = makeMockCtx(aspect);
    const stg = createStage(ctx, { ibl: "none", shadow: false, fov: 40 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 3));
    plane.position.set(1, 0.5, -2);
    plane.rotation.y = 0.25;
    plane.updateMatrixWorld(true);

    const fit = stg.fitCameraToRect(plane, { aspect, fov: 40, mode: "cover" });
    const testCam = new THREE.PerspectiveCamera(fit.fov, aspect, 0.1, 100);
    testCam.position.set(...fit.pos);
    testCam.lookAt(...fit.target);
    testCam.updateMatrixWorld(true);
    const xs = [];
    const ys = [];
    for (const c of fit.corners) {
      const p = c.clone().applyMatrix4(plane.matrixWorld).project(testCam);
      xs.push(Math.abs(p.x));
      ys.push(Math.abs(p.y));
    }
    // Cover mode must reach or exceed [-1, 1] on both axes, hugging at least one tightly at 1.0
    assert.ok(Math.min(...xs) >= 1 - 1e-4, `aspect ${aspect}: min |x| = ${Math.min(...xs)}`);
    assert.ok(Math.min(...ys) >= 1 - 1e-4, `aspect ${aspect}: min |y| = ${Math.min(...ys)}`);
    assert.ok(Math.min(Math.min(...xs), Math.min(...ys)) <= 1 + 1e-4);

    // Rect portal flush at enter=0 and projected inward at enter=0.35
    stg.cam.position.set(1, 0.5, 6);
    stg.cam.lookAt(1, 0.5, -2);
    stg.cam.fov = 40;
    const hookRect = stg.bindPortal(plane, { side: "in", shape: "rect" });
    const startSpec = hookRect({ enter: 0 });
    assert.deepEqual(startSpec.c, [[-1, 1], [1, 1], [1, -1], [-1, -1]]);
    assert.equal(startSpec.a, 1);
    assert.equal(startSpec.circle, 0);

    const midSpec = hookRect({ enter: 0.35 });
    assert.ok(Math.abs(midSpec.c[0][0]) < 1, "rect portal should shrink inward onto projected 3D plane");
    assert.equal(midSpec.circle, 0);

    // Circle portal starts flush (circle=0) and transitions to circular mask (circle=1)
    const hookCircle = stg.bindPortal(plane, { side: "in", shape: "circle", rimColor: [0.4, 0.8, 1.0], rimStrength: 0.35 });
    assert.equal(hookCircle({ enter: 0 }).circle, 0);
    const midCircle = hookCircle({ enter: 0.35 });
    assert.equal(midCircle.circle, 1);
    assert.deepEqual(midCircle.rimColor, [0.4, 0.8, 1.0]);
    assert.equal(midCircle.rimStrength, 0.35);

    // Behind-camera guard prevents flipped/NaN quad when camera passes plane
    stg.cam.position.set(1, 0.5, -2.5);
    stg.cam.lookAt(1, 0.5, -10);
    stg.cam.fov = 40;
    const behindSpec = hookCircle({ enter: 0.25 });
    assert.deepEqual(behindSpec.c, [[-1, 1], [1, 1], [1, -1], [-1, -1]]);
    assert.equal(behindSpec.circle, 0);
    for (const [x, y] of behindSpec.c) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    }
    stg.dispose();
  }
});

test("Cinema v3.3: createPortalCompositor defaults to neutral rimStrength=0 and honors custom rimColor/rimStrength", () => {
  const { ctx, passes } = makeMockCtx();
  const comp = createPortalCompositor(ctx);
  const compPass = passes.find((p) => p.u.uRimStrength !== undefined);
  assert.ok(compPass, "portal compositor should expose uRimStrength and uRimColor");
  assert.ok(!compPass.frag.includes("1.15,.82,.42"), "hardcoded warm gold rim glow must be removed");

  const baseRt = ctx.gfx.target();
  const topRt = ctx.gfx.target();
  const outRt = ctx.gfx.target();
  const quad = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
  comp.draw(baseRt, topRt, { c: quad, a: 1, circle: 1 }, outRt);
  assert.equal(compPass.u.uRimStrength.value, 0);
  assert.deepEqual(compPass.u.uRimColor.value.toArray(), [1, 1, 1]);

  comp.draw(baseRt, topRt, { c: quad, a: 0.9, circle: 1, rimColor: [0.2, 0.7, 0.95], rimStrength: 0.45 }, outRt);
  assert.equal(compPass.u.uRimStrength.value, 0.45);
  assert.ok(Math.abs(compPass.u.uRimColor.value.x - 0.2) < 1e-6);
  assert.ok(Math.abs(compPass.u.uRimColor.value.y - 0.7) < 1e-6);
  assert.ok(Math.abs(compPass.u.uRimColor.value.z - 0.95) < 1e-6);
});

test("Cinema v3.3: stage.material injects collision-safe vLocal/vLocalNormal/aCrease->vCavity and GLSL exports triplanar + contact AO helpers", () => {
  const { ctx, postCalls } = makeMockCtx();
  const stg = createStage(ctx, { ibl: "none", shadow: false });
  const matDefault = stg.material({ surface: "s.albedo = vec3(vCavity);" });
  assert.match(matDefault.vertexShader, /\bin float aCrease;/);
  assert.match(matDefault.vertexShader, /\bout vec3 vLocal;/);
  assert.match(matDefault.vertexShader, /\bout vec3 vLocalNormal;/);
  assert.match(matDefault.vertexShader, /\bout float vCavity;/);
  assert.match(matDefault.fragmentShader, /s\.ao = vCavity;/);

  // User declaring custom vLocal must not trigger duplicate GLSL declaration
  const matCustom = stg.material({
    varyings: "out vec3 vLocal;",
    displace: "vLocal = pos * 2.0;",
    surface: "s.albedo = vLocal;",
  });
  assert.equal((matCustom.vertexShader.match(/\bout vec3 vLocal;/g) || []).length, 1);
  assert.equal((matCustom.fragmentShader.match(/\bin vec3 vLocal;/g) || []).length, 1);

  // aoContact forwards cleanly through stage.render post options
  const outRt = ctx.gfx.target();
  stg.render(outRt, { t: 0 }, { post: { ao: 0.5, aoContact: 0 } });
  assert.equal(postCalls.at(-1).opts.aoContact, 0);

  // GLSL exports preserve planar vec2 functions and add blended Tri variants + optional contact AO
  for (const fn of [
    "void surfPaper(vec2",
    "void surfWood(vec2",
    "void surfStone(vec2",
    "void surfBrushedMetal(vec2",
    "void surfPaperTri(vec3 p, vec3 pN,",
    "void surfWoodTri(vec3 p, vec3 pN,",
    "void surfStoneTri(vec3 p, vec3 pN,",
    "void surfBrushedMetalTri(vec3 p, vec3 pN,",
  ]) {
    assert.ok(GLSL_MATERIALS.includes(fn), `GLSL_MATERIALS missing ${fn}`);
  }
  for (const fn of ["float contactPlaneAO(", "float contactAabbAO(", "float contactDiscAO("]) {
    assert.ok(GLSL_MEDIUM.includes(fn), `GLSL_MEDIUM missing ${fn}`);
  }
  const gfxSrc = fs.readFileSync(new URL("../packages/superslide/src/gfx.js", import.meta.url), "utf8");
  assert.ok(gfxSrc.includes("uContact") && gfxSrc.includes("aoContact = 0.55"));
  stg.dispose();
});

test("Cinema v3.3: computeCreaseAO marks concave seams (indexed and split), ignores convex box corners, and handles degenerate faces", () => {
  for (const indexed of [true, false]) {
    const geo = makeLBracketGeometry({ indexed });
    computeCreaseAO(geo);
    const pos = geo.getAttribute("position");
    const crease = geo.getAttribute("aCrease");
    assert.ok(crease, "aCrease attribute must be attached");
    let seamMax = 0;
    let outerMax = 0;
    for (let i = 0; i < pos.count; i++) {
      const v = crease.getX(i);
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, "aCrease must be finite in [0, 1]");
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4 && Math.abs(z) > 0.5) seamMax = Math.max(seamMax, v);
      if (x > 0.5 || y > 0.5) outerMax = Math.max(outerMax, v);
    }
    assert.ok(seamMax > 0.5, `indexed=${indexed}: expected concave seam crease > 0.5, got ${seamMax}`);
    assert.equal(outerMax, 0, `indexed=${indexed}: expected flat outer corners = 0, got ${outerMax}`);
    geo.dispose();
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  computeCreaseAO(box);
  const bc = box.getAttribute("aCrease");
  for (let i = 0; i < bc.count; i++) {
    assert.equal(bc.getX(i), 0, "convex box vertices must remain uncreased (0)");
  }
  box.dispose();

  // extrudeBeveled & latheSmooth thin wrappers ground Y at 0 and attach aCrease
  const sh = new THREE.Shape([
    new THREE.Vector2(-0.5, -0.5),
    new THREE.Vector2(0.5, -0.5),
    new THREE.Vector2(0.5, 0.0),
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.0, 0.5),
    new THREE.Vector2(-0.5, 0.5),
  ]);
  const ext = extrudeBeveled(sh, { depth: 0.3, bevel: 0.01 });
  assert.ok(Math.abs(ext.boundingBox.min.y) < 1e-5);
  assert.ok(ext.getAttribute("aCrease"));
  ext.dispose();

  const lathe = latheSmooth([[0.2, 1.0], [0.5, 1.2], [0.25, 1.5], [0.45, 1.9]]);
  assert.ok(Math.abs(lathe.boundingBox.min.y) < 1e-5);
  assert.ok(lathe.getAttribute("aCrease"));
  lathe.dispose();
});

test("Cinema v3.3: seatOn aligns flush in world space across scaled and rotated nested groups", () => {
  const root = new THREE.Group();
  const support = new THREE.Mesh(new THREE.BoxGeometry(2, 0.4, 2));
  support.position.set(1.5, 0.8, -0.5); // world top y = 1.0
  root.add(support);

  const parent = new THREE.Group();
  parent.position.set(-2, 0.3, 1);
  parent.scale.set(2, 1.5, 0.5);
  parent.rotation.set(0.1, 0.4, -0.05);
  root.add(parent);

  const child = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.4));
  child.position.set(3, 5, -2);
  parent.add(child);

  seatOn(child, support, { face: "+y", alignX: "center", alignZ: "center", inset: 0.02 });
  const cBox = new THREE.Box3().setFromObject(child);
  const sBox = new THREE.Box3().setFromObject(support);
  assert.ok(Math.abs(cBox.min.y - (sBox.max.y - 0.02)) < 1e-5, `min.y=${cBox.min.y}, expected=${sBox.max.y - 0.02}`);
  assert.ok(Math.abs((cBox.min.x + cBox.max.x) * 0.5 - (sBox.min.x + sBox.max.x) * 0.5) < 1e-5);
  assert.ok(Math.abs((cBox.min.z + cBox.max.z) * 0.5 - (sBox.min.z + sBox.max.z) * 0.5) < 1e-5);
});

test("Cinema v3.3: transition kind metadata and oracle positive/negative boundary diagnostics", () => {
  assert.equal(portalIn.kind, "portal");
  assert.equal(portalOut.kind, "portal");
  assert.equal(createDepthTransition({ frag: "void main(){ o = vec4(1.0); }" }).kind, "depth");
  assert.equal(createLiveTransition({}).kind, "live");
  assert.equal(createSurfaceTransition({}).kind, "surface");

  const aEnd = makeSolidRgb(20, 30, 40);
  const bStart = makeSolidRgb(200, 210, 220);
  const p25 = makeSolidRgb(30, 120, 200);
  const p50 = makeSolidRgb(40, 180, 140);
  const p75 = makeSolidRgb(160, 190, 210);
  const baseSamples = { aEnd, p02: aEnd, p25, p50, p75, p98: bStart, bStart };

  // Positive: shallow depth wipe + unwired portal continuity emit WARN (never FAIL)
  const shallowReport = analyzeBoundaryContinuity([
    {
      from: "s01",
      to: "s02",
      transition: "fake-lens",
      transitionKind: "depth",
      declaredContinuity: "portal",
      hasDepth: true,
      dur: 1.0,
      linked: true,
      samples: {
        ...baseSamples,
        p50Flat: makeSolidRgb(41, 180, 140),
        plateAStart: aEnd,
        plateAEnd: aEnd,
        plateBStart: bStart,
        plateBEnd: bStart,
      },
    },
  ]);
  assert.equal(shallowReport.failCount, 0);
  const codes = shallowReport.issues.map((i) => i.code);
  assert.ok(codes.includes("SHALLOW_DEPTH_WIPE"));
  assert.ok(codes.includes("DECLARED_PORTAL_UNWIRED"));
  assert.match(shallowReport.issues.find((i) => i.code === "SHALLOW_DEPTH_WIPE").detail, /nearly static/i);

  // Negative anti-overfitting cases: zero warnings & 100/100 across all legitimate patterns
  const cleanReport = analyzeBoundaryContinuity([
    // 1. Both scenes flat 2D (no depth buffer)
    {
      from: "g1",
      to: "g2",
      transition: "flat-depth",
      transitionKind: "depth",
      hasDepth: false,
      dur: 1.2,
      linked: true,
      samples: { ...baseSamples, p50Flat: null },
    },
    // 2. Genuine 3D surface transition (e.g., fold/tear/flaps) even with static raw plates
    {
      from: "s2",
      to: "s3",
      transition: "fold-sheet",
      transitionKind: "surface",
      declaredContinuity: "rhyme",
      dur: 1.4,
      linked: true,
      samples: { ...baseSamples, plateAStart: aEnd, plateAEnd: aEnd, plateBStart: bStart, plateBEnd: bStart },
    },
    // 3. Live 3D transition with portal continuity
    {
      from: "s3",
      to: "s4",
      transition: "live-bore",
      transitionKind: "live",
      declaredContinuity: "portal",
      dur: 1.5,
      linked: true,
      samples: baseSamples,
    },
    // 4. Single-side stationary portal-out (like reference pile -> questions)
    {
      from: "s4",
      to: "s5",
      transition: "portal-out",
      transitionKind: "portal",
      declaredContinuity: "portal",
      portal: { hasPortal: true, validQuad: true, inViewport: true },
      dur: 1.8,
      linked: true,
      samples: { ...baseSamples, plateAStart: aEnd, plateAEnd: p50, plateBStart: bStart, plateBEnd: bStart },
    },
    // 5. object / axis continuity without carry() hook (3D match cut)
    {
      from: "s5",
      to: "s6",
      transition: "match-cut",
      transitionKind: "shader",
      declaredContinuity: "object",
      hasCarryA: false,
      hasCarryB: false,
      dur: 1.2,
      linked: true,
      samples: baseSamples,
    },
    // 6. Genuine depth transition where depth strongly alters p=0.50 mask
    {
      from: "s6",
      to: "s7",
      transition: "real-peel",
      transitionKind: "depth",
      declaredContinuity: "portal",
      hasDepth: true,
      dur: 1.3,
      linked: true,
      samples: { ...baseSamples, p50Flat: makeSolidRgb(190, 60, 40) },
    },
  ]);
  assert.equal(cleanReport.failCount, 0);
  assert.equal(cleanReport.warnCount, 0, `Unexpected warnings: ${JSON.stringify(cleanReport.issues)}`);
  assert.equal(cleanReport.avgScore, 100);
});

function makeMixedGhostRgb(aColor, bColor, offLineColor, ghostCount, w = 20, h = 20) {
  const totalCount = w * h;
  const rgb = new Array(totalCount * 3);
  const mid = [
    Math.round((aColor[0] + bColor[0]) * 0.5),
    Math.round((aColor[1] + bColor[1]) * 0.5),
    Math.round((aColor[2] + bColor[2]) * 0.5),
  ];
  let lumaSum = 0;
  for (let i = 0; i < totalCount; i++) {
    const c = i < ghostCount ? mid : offLineColor;
    rgb[i * 3] = c[0];
    rgb[i * 3 + 1] = c[1];
    rgb[i * 3 + 2] = c[2];
    lumaSum += (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  }
  return { w, h, rgb, lumaMean: lumaSum / totalCount };
}

test("Cinema v3.3: computeCreaseAO warns on degree-valued angles (> PI) without NaN and stays silent for radians", () => {
  const warnings = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    const geoRad = makeLBracketGeometry({ indexed: true });
    computeCreaseAO(geoRad, { minAngle: 0.08, maxAngle: 2.04 });
    assert.equal(warnings.length, 0);
    geoRad.dispose();

    const geoDeg = makeLBracketGeometry({ indexed: true });
    computeCreaseAO(geoDeg, { minAngle: 26, maxAngle: 112 });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /radians/i);
    const attr = geoDeg.getAttribute("aCrease");
    for (let i = 0; i < attr.count; i++) {
      assert.ok(Number.isFinite(attr.getX(i)));
    }
    geoDeg.dispose();
  } finally {
    console.warn = origWarn;
  }
});

test("Cinema v3.3: FLAT_GHOST_TRANSITION uses relaxed 0.58 threshold for live transitions while keeping 0.36 for others", () => {
  const aCol = [20, 20, 20];
  const bCol = [220, 220, 220];
  const offLine = [20, 220, 60];
  const aEnd = { w: 20, h: 20, ...makeSolidRgb(...aCol, 400) };
  const bStart = { w: 20, h: 20, ...makeSolidRgb(...bCol, 400) };
  const p25 = { w: 20, h: 20, ...makeSolidRgb(20, 180, 100, 400) };
  const p75 = { w: 20, h: 20, ...makeSolidRgb(120, 220, 140, 400) };
  const p50At39 = makeMixedGhostRgb(aCol, bCol, offLine, 156, 20, 20);
  const p50At75 = makeMixedGhostRgb(aCol, bCol, offLine, 300, 20, 20);

  const report = analyzeBoundaryContinuity([
    {
      from: "a",
      to: "b",
      transition: "live-bore",
      transitionKind: "live",
      dur: 1.5,
      linked: true,
      samples: { aEnd, p02: aEnd, p25, p50: p50At39, p75, p98: bStart, bStart },
    },
    {
      from: "b",
      to: "c",
      transition: "fake-live-fade",
      transitionKind: "live",
      dur: 1.5,
      linked: true,
      samples: { aEnd, p02: aEnd, p25, p50: p50At75, p75, p98: bStart, bStart },
    },
    {
      from: "c",
      to: "d",
      transition: "shader-cross",
      transitionKind: "shader",
      dur: 1.5,
      linked: true,
      samples: { aEnd, p02: aEnd, p25, p50: p50At39, p75, p98: bStart, bStart },
    },
  ]);

  assert.equal(report.boundaries[0].ghostRatio, 0.39);
  assert.equal(report.boundaries[0].issues.some((i) => i.code === "FLAT_GHOST_TRANSITION"), false);
  assert.equal(report.boundaries[1].ghostRatio, 0.75);
  assert.equal(report.boundaries[1].issues.some((i) => i.code === "FLAT_GHOST_TRANSITION"), true);
  assert.equal(report.boundaries[2].ghostRatio, 0.39);
  assert.equal(report.boundaries[2].issues.some((i) => i.code === "FLAT_GHOST_TRANSITION"), true);
});
