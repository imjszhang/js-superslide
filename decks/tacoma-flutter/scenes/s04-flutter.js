/**
 * Scene 4 (Stage 2 Hero Scene) — Self-Excited Torsional Flutter
 * Medium: "architectural" (dark optical smoke-tunnel bay, Direction A + optional C two-mode probe)
 *
 * Verified Layer 1A facts strictly preserved:
 * - Main span: 2,800 ft (853 m); total length: 5,000 ft; deck width: 39 ft (two lanes)
 * - Stiffening girders: 8 ft deep solid H-shaped plate girders (exact 8:39 cross-section built here)
 * - Depth-to-span ratio: 1:350 (exact 1:350 retracting overhead reference strip in Beat 1)
 * - Steady wind: ~42 mph (commonly cited 40-42 mph), NOT periodic gusts
 * - Self-excited torsional aeroelastic flutter at ~0.2 Hz (~12 cycles/min) via negative aerodynamic
 *   damping (deck's own twist shifts steady wind forces in phase to feed energy inward)
 * - Amplitude grew until structural yielding, buckling, and main-span failure
 * - Optional interactive comparison toggles between steady-wind flutter and modeled ~1 Hz external
 *   forcing (matching estimated ~1 Hz vortex shedding frequency against the 8-ft solid girders)
 * - No unverified angle degrees are printed anywhere (goniometer bezel carries pure witness ticks)
 * - Clearly labeled Modeled / illustrative
 */

import * as THREE from "three";
import {
  TAU,
  clamp,
  lerp,
  damp,
  ease,
  smoothRange,
  hexToRgb,
  cameraShake,
  GLSL_MATH,
  GLSL_MEDIUM,
  GLSL_MATERIALS,
  mergeGeometries,
  createInstancedField,
  createParametricSurface,
  computeCreaseAO,
  extrudeBeveled,
  latheSmooth,
  seatOn,
  createSurfaceTexture,
  seededRandom,
} from "superslide";

const FLOOR_Y = -2.65;
const CEIL_Y = 3.32;
const WALL_Z = -3.72;
const SPEC_Z0 = -3.55;
const SPEC_Z1 = 1.95;
const SPEC_LEN = SPEC_Z1 - SPEC_Z0;
const HALF_W = 2.16; // 39 ft -> 4.32 world units
const HALF_H = (HALF_W * 8) / 39; // exact 8:39 proportion -> 0.4431
const RAKE_X = -5.45;
const NOZZLE_TIP_X = -4.98;

/**
 * Push a flat-shaded quad (v00 -> v10 -> v11, v00 -> v11 -> v01) into raw float buffers.
 */
function pushQuad(pos, nrm, uv, p00, p10, p11, p01, nx, ny, nz, u0, u1, v0, v1) {
  pos.push(
    p00[0], p00[1], p00[2],
    p10[0], p10[1], p10[2],
    p11[0], p11[1], p11[2],
    p00[0], p00[1], p00[2],
    p11[0], p11[1], p11[2],
    p01[0], p01[1], p01[2]
  );
  for (let i = 0; i < 6; i++) nrm.push(nx, ny, nz);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/**
 * Push a single flat-shaded triangle into raw float buffers.
 */
function pushTri(pos, nrm, uv, a, b, c, nx, ny, nz) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uv.push(a[0], a[1], b[0], b[1], c[0], c[1]);
}

/**
 * Build an axis-aligned chamfered rectangular beam along Z, uniformly subdivided in Z
 * so vertex-shader helical Saint-Venant torsion and plastic flange buckling deform smoothly
 * with crisp 45-degree specular highlight bevels and verified outward CCW winding.
 */
function makeChamferedBeamZ(cx, cy, w, h, z0, z1, segZ = 32, chamfer = 0.008, caps = true) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const c = Math.max(0.001, Math.min(chamfer, hw * 0.42, hh * 0.42));
  const x0 = cx - hw;
  const x1 = cx + hw;
  const y0 = cy - hh;
  const y1 = cy + hh;

  const ring = [
    [x1 - c, y0],
    [x1, y0 + c],
    [x1, y1 - c],
    [x1 - c, y1],
    [x0 + c, y1],
    [x0, y1 - c],
    [x0, y0 + c],
    [x0 + c, y0],
  ];
  const nSides = ring.length;
  const nzSteps = Math.max(1, Math.floor(segZ));
  const pos = [];
  const nrm = [];
  const uv = [];

  for (let i = 0; i < nSides; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % nSides];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // CCW edge tangent (dx, dy, 0) x (0, 0, +1) = (dy, -dx, 0) outward
    const nx = dy / len;
    const ny = -dx / len;
    const u0 = i / nSides;
    const u1 = (i + 1) / nSides;
    for (let s = 0; s < nzSteps; s++) {
      const f0 = s / nzSteps;
      const f1 = (s + 1) / nzSteps;
      const za = lerp(z0, z1, f0);
      const zb = lerp(z0, z1, f1);
      pushQuad(
        pos, nrm, uv,
        [a[0], a[1], za],
        [b[0], b[1], za],
        [b[0], b[1], zb],
        [a[0], a[1], zb],
        nx, ny, 0,
        u0, u1, f0, f1
      );
    }
  }

  if (caps) {
    const cf = [cx, cy, z1];
    const cb = [cx, cy, z0];
    for (let i = 0; i < nSides; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % nSides];
      pushTri(pos, nrm, uv, cf, [a[0], a[1], z1], [b[0], b[1], z1], 0, 0, 1);
      pushTri(pos, nrm, uv, cb, [b[0], b[1], z0], [a[0], a[1], z0], 0, 0, -1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Build a chamfered transverse bar spanning X (for under-deck floor beams & flange ribs).
 */
function makeChamferedBeamX(x0, x1, cy, cz, h, d, segX = 12, chamfer = 0.006) {
  const geo = makeChamferedBeamZ(0, cy, d, h, x0, x1, segX, chamfer, true);
  geo.rotateY(Math.PI * 0.5);
  geo.translate(0, 0, cz);
  return geo;
}

/**
 * Build a chamfered vertical member spanning Y (for plate-girder web stiffeners & rail posts).
 */
function makeChamferedBeamY(cx, y0, y1, cz, w, d, segY = 4, chamfer = 0.005) {
  const geo = makeChamferedBeamZ(0, 0, w, d, y0, y1, segY, chamfer, true);
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(cx, 0, cz);
  return geo;
}

/**
 * Build a smoothly shaded elliptical-section continuous rail along Z so foreshortened
 * curb guardrails avoid hard flat-chamfer specular stair-stepping under helical torsion.
 */
function makeSmoothRailZ(cx, cy, rx, ry, z0, z1, segZ = 72, segR = 10) {
  const nzSteps = Math.max(1, Math.floor(segZ));
  const pos = [];
  const nrm = [];
  const uv = [];
  const ring = [];
  for (let i = 0; i < segR; i++) {
    const a = (i / segR) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const invLen = 1 / (Math.hypot(ca / rx, sa / ry) || 1);
    ring.push({ x: cx + ca * rx, y: cy + sa * ry, nx: (ca / rx) * invLen, ny: (sa / ry) * invLen });
  }
  for (let i = 0; i < segR; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % segR];
    const u0 = i / segR;
    const u1 = (i + 1) / segR;
    for (let s = 0; s < nzSteps; s++) {
      const f0 = s / nzSteps;
      const f1 = (s + 1) / nzSteps;
      const za = lerp(z0, z1, f0);
      const zb = lerp(z0, z1, f1);
      pos.push(
        a.x, a.y, za, b.x, b.y, za, b.x, b.y, zb,
        a.x, a.y, za, b.x, b.y, zb, a.x, a.y, zb
      );
      nrm.push(
        a.nx, a.ny, 0, b.nx, b.ny, 0, b.nx, b.ny, 0,
        a.nx, a.ny, 0, b.nx, b.ny, 0, a.nx, a.ny, 0
      );
      uv.push(u0, f0, u1, f0, u1, f1, u0, f0, u1, f1, u0, f1);
    }
    pushTri(pos, nrm, uv, [cx, cy, z1], [a.x, a.y, z1], [b.x, b.y, z1], 0, 0, 1);
    pushTri(pos, nrm, uv, [cx, cy, z0], [b.x, b.y, z0], [a.x, a.y, z0], 0, 0, -1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Build an extruded triangular structural corner knee-brace gusset in XY centered on cz.
 */
function makeKneeGusset(xCorner, yCorner, dx, dy, cz, thick = 0.024) {
  const shape = new THREE.Shape();
  const ax = xCorner;
  const ay = yCorner;
  const bx = xCorner + dx;
  const by = yCorner;
  const cx = xCorner;
  const cy = yCorner + dy;
  // Ensure CCW winding in XY
  const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  shape.moveTo(ax, ay);
  if (cross >= 0) {
    shape.lineTo(bx, by);
    shape.lineTo(cx, cy);
  } else {
    shape.lineTo(cx, cy);
    shape.lineTo(bx, by);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thick - 0.006),
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, cz - (thick - 0.006) * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Assemble the complete high-density built-up 1940 solid H-section bridge specimen geometry
 * (exact 8:39 girder depth-to-width ratio) plus raw machined front H cut-face.
 */
function buildHeroDeckGeometries() {
  const parts = [];
  const segZ = 72;
  const webX = 2.06;

  // Left & right 8-ft solid stiffening plate girders (built-up web + double cover flanges + clip angles)
  for (const side of [-1, 1]) {
    const gx = side * webX;
    // Solid plate web
    parts.push(makeChamferedBeamZ(gx, 0, 0.068, HALF_H * 2 - 0.11, SPEC_Z0, SPEC_Z1, segZ, 0.006));
    // Upper & lower main flange plates + outer cover plates + recessed web-to-flange clip angles
    for (const vSign of [-1, 1]) {
      parts.push(makeChamferedBeamZ(gx, vSign * (HALF_H - 0.042), 0.215, 0.038, SPEC_Z0, SPEC_Z1, segZ, 0.007));
      parts.push(makeChamferedBeamZ(gx, vSign * (HALF_H - 0.012), 0.172, 0.025, SPEC_Z0, SPEC_Z1, segZ, 0.006));
      parts.push(makeChamferedBeamZ(gx, vSign * (HALF_H - 0.082), 0.142, 0.044, SPEC_Z0, SPEC_Z1, segZ, 0.006));
    }
    // Mid-height longitudinal flange seam angle strip tying roadway deck into outer plate face
    parts.push(makeChamferedBeamZ(gx + side * 0.042, 0.0, 0.032, 0.082, SPEC_Z0, SPEC_Z1, segZ, 0.005));

    // Inner raised inspection curb & sidewalk shelf
    parts.push(makeChamferedBeamZ(side * 1.875, 0.072, 0.305, 0.062, SPEC_Z0, SPEC_Z1, segZ, 0.007));
    parts.push(makeChamferedBeamZ(side * 1.732, 0.084, 0.044, 0.078, SPEC_Z0, SPEC_Z1, segZ, 0.006));

    // Twin continuous smoothly shaded steel curb guardrail bars (suppress sub-pixel facet aliasing)
    parts.push(makeSmoothRailZ(side * 1.742, 0.215, 0.017, 0.0155, SPEC_Z0, SPEC_Z1, segZ, 10));
    parts.push(makeSmoothRailZ(side * 1.742, 0.305, 0.019, 0.0175, SPEC_Z0, SPEC_Z1, segZ, 10));
  }

  // Central horizontal two-lane roadway deck plate (subdivided along Z)
  parts.push(makeChamferedBeamZ(0, 0.0, webX * 2 - 0.06, 0.092, SPEC_Z0, SPEC_Z1, segZ, 0.008));
  // Subtle machined centerline dividing cleat (marks two-lane roadway geometry cleanly)
  parts.push(makeChamferedBeamZ(0, 0.050, 0.058, 0.014, SPEC_Z0, SPEC_Z1, segZ, 0.004));
  // Subtle deck soffit longitudinal stiffening flange lips
  for (const sx of [-1.24, -0.44, 0.44, 1.24]) {
    parts.push(makeChamferedBeamZ(sx, -0.125, 0.034, 0.165, SPEC_Z0, SPEC_Z1, segZ, 0.004));
    parts.push(makeChamferedBeamZ(sx, -0.212, 0.096, 0.024, SPEC_Z0, SPEC_Z1, segZ, 0.004));
  }

  // Rear torsion diaphragm flange box anchoring the girder cleanly into the central drive spindle
  parts.push(makeChamferedBeamZ(0, 0.0, webX * 1.94, 0.62, SPEC_Z0, SPEC_Z0 + 0.26, 2, 0.012));

  // 14 transverse bays: exterior + interior vertical girder web stiffeners, floor beams, knee gussets, rail posts
  const bayCount = 14;
  for (let b = 0; b < bayCount; b++) {
    const f = b / (bayCount - 1);
    const bz = lerp(SPEC_Z0 + 0.30, SPEC_Z1 - 0.18, f);
    const isSplice = b === 4 || b === 9;
    const ribD = isSplice ? 0.048 : 0.028;

    for (const side of [-1, 1]) {
      const gx = side * webX;
      // Exterior full-height vertical plate stiffener
      parts.push(makeChamferedBeamY(gx + side * 0.064, -(HALF_H - 0.058), HALF_H - 0.058, bz, 0.072, ribD, 6, 0.004));
      // Interior full-height vertical plate stiffener
      parts.push(makeChamferedBeamY(gx - side * 0.062, -(HALF_H - 0.058), HALF_H - 0.058, bz, 0.068, ribD, 6, 0.004));
      // Wide vertical splice strap plate on two structural field-joint bays
      if (isSplice) {
        parts.push(makeChamferedBeamY(gx + side * 0.040, -(HALF_H - 0.098), HALF_H - 0.098, bz, 0.016, 0.135, 6, 0.003));
      }
      // Guardrail vertical stanchion post seated into curb (smooth round profile avoids foreshortened shimmer)
      const railPost = new THREE.CylinderGeometry(0.0165, 0.0165, 0.214, 10, 2, false);
      railPost.translate(side * 1.742, 0.205, bz);
      parts.push(railPost);
      // Upper sidewalk-to-girder corner gusset brace
      parts.push(makeKneeGusset(gx - side * 0.036, 0.10, -side * 0.22, 0.24, bz, 0.022));
      // Lower floor-beam haunch corner gusset brace
      parts.push(makeKneeGusset(gx - side * 0.036, -0.048, -side * 0.30, -0.28, bz, 0.024));
    }

    // Deep transverse under-deck floor beam + bottom tension flange
    parts.push(makeChamferedBeamX(-(webX - 0.04), webX - 0.04, -0.165, bz, 0.24, 0.036, 12, 0.004));
    parts.push(makeChamferedBeamX(-(webX - 0.04), webX - 0.04, -0.292, bz, 0.028, 0.108, 12, 0.005));
  }

  const deckGeo = mergeGeometries(parts, { disposeInputs: true });
  computeCreaseAO(deckGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.92, power: 1.1 });

  // Gleaming raw-machined foreground H-profile cut face sitting flush at z = SPEC_Z1
  const capParts = [];
  const capZ0 = SPEC_Z1 - 0.014;
  const capZ1 = SPEC_Z1 + 0.019;
  for (const side of [-1, 1]) {
    const gx = side * webX;
    capParts.push(makeChamferedBeamZ(gx, 0, 0.072, HALF_H * 2 - 0.07, capZ0, capZ1, 1, 0.005));
    capParts.push(makeChamferedBeamZ(gx, HALF_H - 0.026, 0.219, 0.057, capZ0, capZ1, 1, 0.005));
    capParts.push(makeChamferedBeamZ(gx, -(HALF_H - 0.026), 0.219, 0.057, capZ0, capZ1, 1, 0.005));
  }
  capParts.push(makeChamferedBeamZ(0, 0, webX * 2 - 0.04, 0.098, capZ0, capZ1, 1, 0.005));
  for (const sx of [-1.24, -0.44, 0.44, 1.24]) {
    capParts.push(makeChamferedBeamZ(sx, -0.125, 0.038, 0.168, capZ0, capZ1, 1, 0.004));
    capParts.push(makeChamferedBeamZ(sx, -0.212, 0.098, 0.026, capZ0, capZ1, 1, 0.004));
  }
  const capGeo = mergeGeometries(capParts, { disposeInputs: true });

  // Oxidized-brass axial torsion balance rosette (front pivot pin marking the nodal twist axis)
  // + stepped rear drive spindle joining cleanly into the circular bulkhead bearing housing
  const hubParts = [];
  const frontRosette = latheSmooth(
    [
      [0.0, 0.0],
      [0.162, 0.0],
      [0.168, 0.014],
      [0.161, 0.026],
      [0.148, 0.035],
      [0.136, 0.0375],
      [0.104, 0.0385],
      [0.097, 0.047],
      [0.091, 0.056],
      [0.082, 0.061],
      [0.056, 0.064],
      [0.048, 0.059],
      [0.042, 0.052],
      [0.0, 0.052],
    ],
    { segments: 64, groundY: true, creaseAO: false }
  );
  frontRosette.rotateX(Math.PI * 0.5);
  frontRosette.translate(0, 0, SPEC_Z1 + 0.014);
  hubParts.push(frontRosette);

  // Rear cylindrical stepped bronze gimbal flange & heavy torsion shaft extending behind z = WALL_Z
  const rearSpindle = latheSmooth(
    [
      [0.0, 0.0],
      [0.24, 0.0],
      [0.24, 0.46],
      [0.31, 0.50],
      [0.31, 0.62],
      [0.44, 0.68],
      [0.44, 0.84],
      [0.52, 0.88],
      [0.52, 1.06],
      [0.0, 1.06],
    ],
    { segments: 48, groundY: true, creaseAO: false }
  );
  rearSpindle.rotateX(Math.PI * 0.5);
  rearSpindle.translate(0, 0, WALL_Z - 0.48);
  hubParts.push(rearSpindle);

  // 8 recessed socket bolts ringing the front pivot rosette
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TAU;
    const bolt = new THREE.CylinderGeometry(0.010, 0.010, 0.015, 6);
    bolt.rotateX(Math.PI * 0.5);
    bolt.translate(Math.cos(ang) * 0.126, Math.sin(ang) * 0.126, SPEC_Z1 + 0.050);
    hubParts.push(bolt);
  }
  // Precision axial datum bar across the front rosette cap rotating directly with the cut-face chord
  const datumKey = makeChamferedBeamX(-0.082, 0.082, 0.0, SPEC_Z1 + 0.070, 0.012, 0.012, 2, 0.003);
  hubParts.push(datumKey);
  const brassGeo = mergeGeometries(hubParts, { disposeInputs: true });
  computeCreaseAO(brassGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.85 });

  return { deckGeo, capGeo, brassGeo };
}

/**
 * Populate instanced structural button-head domed rivets seated strictly on girder flanges & stiffeners.
 */
function buildRivetSpecs() {
  const specs = [];
  const webX = 2.06;
  const rowsZ = 42;

  for (const side of [-1, 1]) {
    const gx = side * webX;
    for (let i = 0; i < rowsZ; i++) {
      const rz = lerp(SPEC_Z0 + 0.16, SPEC_Z1 - 0.15, i / (rowsZ - 1));
      // Outer clip-angle double rivet rows (facing +/-X)
      for (const ry of [HALF_H - 0.072, HALF_H - 0.102, -(HALF_H - 0.072), -(HALF_H - 0.102), 0.022, -0.022]) {
        const px = Math.abs(ry) < 0.04 ? gx + side * 0.058 : gx + side * 0.071;
        specs.push({ x: px, y: ry, z: rz, rx: 0, ry: 0, rz: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, s: 1.0 });
      }
      // Top & bottom outer flange cover-plate rows (facing +/-Y)
      for (const ox of [-0.058, 0.058]) {
        specs.push({ x: gx + ox, y: HALF_H, z: rz, rx: 0, ry: 0, rz: 0, s: 0.92 });
        specs.push({ x: gx + ox, y: -HALF_H, z: rz, rx: Math.PI, ry: 0, rz: 0, s: 0.92 });
      }
      // Inner girder flange upper rows caught in 3/4 glancing light
      if (i % 2 === 0) {
        specs.push({
          x: gx - side * 0.071,
          y: HALF_H - 0.082,
          z: rz,
          rx: 0,
          ry: 0,
          rz: side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          s: 0.95,
        });
      }
    }

    // Vertical web-stiffener & splice flange rivets across 14 bays
    for (let b = 0; b < 14; b++) {
      const bz = lerp(SPEC_Z0 + 0.30, SPEC_Z1 - 0.18, b / 13);
      for (let k = 0; k < 7; k++) {
        const ry = lerp(-(HALF_H - 0.145), HALF_H - 0.145, k / 6);
        specs.push({
          x: gx + side * 0.099,
          y: ry,
          z: bz,
          rx: 0,
          ry: 0,
          rz: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
          s: 0.84,
        });
      }
    }
  }
  return specs;
}

/**
 * Shared GLSL helical Saint-Venant torsion + irreversible plastic flange buckling displacement.
 * `dp` and `dn` live in H-section deck space (`z in [SPEC_Z0, SPEC_Z1]`).
 */
const DEFORM_FN_GLSL = `
float applyFlutterDeform(inout vec3 dp, inout vec3 dn) {
  float uz = clamp((dp.z - (${SPEC_Z0.toFixed(3)})) / (${SPEC_LEN.toFixed(3)}), 0.0, 1.0);
  float uzPow = pow(max(uz, 1e-4), 1.18);
  float phi = uTwistBase + uTwistSpan * uzPow;
  float dphiDz = uTwistSpan * 1.18 * pow(max(uz, 1e-3), 0.18) / (${SPEC_LEN.toFixed(3)});

  // Disciplined thin-plate steel local flange buckling + diagonal tension-field web oil-canning.
  // Confined strictly to the outer stiffening plate girders (leaving curbs & guardrails crisp)
  // Taper asymptotically to exact zero displacement & slope well behind the machined front collar.
  float duBand = (uz - 0.54) / 0.24;
  float capCalmRaw = smoothstep(0.955, 0.62, uz);
  float capCalm = capCalmRaw * capCalmRaw;
  float band = exp(-duBand * duBand) * smoothstep(0.16, 0.40, uz) * capCalm;
  float buckleAmt = uBuckle * band;
  float ax = abs(dp.x);
  float ay = abs(dp.y);
  float edgeX = smoothstep(1.88, 2.04, ax);
  float edgeY = smoothstep(0.18, 0.425, ay);
  float webMask = smoothstep(1.98, 2.06, ax) * (1.0 - smoothstep(0.32, 0.41, ay));
  float sgnX = dp.x >= 0.0 ? 1.0 : -1.0;
  float sgnY = dp.y >= 0.0 ? 1.0 : -1.0;
  // Smooth heavy-plate compression-flange buckle waveform (avoids tight corrugated ripples near the cut-cap)
  float phaseF = uz * 19.0 + sgnX * 1.4 + sgnY * 0.85;
  float rawF = sin(phaseF);
  float waveF = rawF + 0.12 * sin(phaseF * 2.0);
  float dWaveF = cos(phaseF) + 0.24 * cos(phaseF * 2.0);
  float phaseW = uz * 16.0 + dp.y * 10.5 * sgnX;

  float bx = waveF * 0.018 * buckleAmt * edgeX * edgeY
           + sin(phaseW) * 0.010 * buckleAmt * webMask;
  float by = cos(phaseF - 0.42) * 0.013 * buckleAmt * edgeX * edgeY * sgnY;
  // Restrained outward flange plastic hinge deflection centered mid-span behind the machined collar
  float duBow = (uz - 0.56) / 0.14;
  float bow = exp(-duBow * duBow) * uBuckle * edgeX * edgeY * capCalm;
  bx += sgnX * bow * 0.013;
  by -= sgnY * bow * 0.008;
  // Subtle rigid-edge flange warp carried lightly into the machined cut lip for cohesive torsion feel
  float tipWarp = smoothstep(0.76, 1.0, uz) * uBuckle * edgeX * edgeY;
  bx += sgnX * sgnY * tipWarp * 0.005;

  // Calibrated normal tilt matching actual steel plate fold slope without harsh corrugated contrast
  float dbxDz = dWaveF * 0.018 * (19.0 / ${SPEC_LEN.toFixed(3)}) * buckleAmt * edgeX * edgeY
              + cos(phaseW) * 0.010 * (16.0 / ${SPEC_LEN.toFixed(3)}) * buckleAmt * webMask;
  float dbyDz = -sin(phaseF - 0.42) * 0.013 * (19.0 / ${SPEC_LEN.toFixed(3)}) * buckleAmt * edgeX * edgeY * sgnY;
  dn = normalize(dn + vec3(0.0, 0.0, -(dn.x * dbxDz + dn.y * dbyDz) * 0.32));

  dp.x += bx;
  dp.y += by;

  // Apply helical torsional rotation around the longitudinal Z nodal axis
  float cs = cos(phi);
  float sn = sin(phi);
  float rx = dp.x * cs - dp.y * sn;
  float ry = dp.x * sn + dp.y * cs;

  // Rotate normal and include small helical twist shear term along Z
  float nrx = dn.x * cs - dn.y * sn;
  float nry = dn.x * sn + dn.y * cs;
  float nrz = dn.z - (-ry * nrx + rx * nry) * dphiDz;
  dp.x = rx;
  dp.y = ry;
  dn = normalize(vec3(nrx, nry, nrz));

  // Crisp localized hinge-crease strain scalar concentrated strictly on peak buckled steel folds
  float foldBase = abs(rawF);
  float foldPeak = pow(max(foldBase, 1e-4), 2.4) * step(0.001, foldBase) * band;
  float webBase = abs(sin(phaseW));
  float webDiag = pow(max(webBase, 1e-4), 3.0) * step(0.001, webBase) * band * webMask * 0.65;
  return clamp(((foldPeak * 0.85 + bow * 1.15) * edgeX * edgeY + webDiag) * uBuckle, 0.0, 1.0);
}
`;

/**
 * Shared analytic blunt-H potential deflection + phase-locked Lamb-Oseen cavity vortex mapping.
 * Keeps upstream wind strictly ruler-straight for x < leX - 1.05 to prove steady airflow on mute.
 */
const AIRFLOW_FN_GLSL = `
vec3 evalAirflow(float x, float y0, float zPlane, out float crowding, out float vortEnergy) {
  float uz = clamp((zPlane - (${SPEC_Z0.toFixed(3)})) / (${SPEC_LEN.toFixed(3)}), 0.0, 1.0);
  float phi = uTwistBase + uTwistSpan * pow(max(uz, 1e-4), 1.18);
  float cs = cos(phi);
  float sn = sin(phi);
  float hw = ${HALF_W.toFixed(3)};
  float hh = ${HALF_H.toFixed(3)};

  float leX = -hw * cs;
  float leY = -hw * sn;
  float teX = hw * cs;
  float teY = hw * sn;
  float xLo = min(leX, teX) - 0.14;
  float xHi = max(leX, teX) + 0.14;

  // Clamp upstream strictly flat/laminar from the brass nozzle tips to the approach zone
  float approach = smoothstep(xLo - 1.12, xLo + 0.08, x);
  float deckFrac = clamp((x - leX) / max(teX - leX, 0.25), 0.0, 1.0);
  float chordY = mix(leY, teY, deckFrac);
  float halfThick = hh / max(cs, 0.55) + 0.095;
  float chordBand = smoothstep(xLo - 1.05, xLo + 0.05, x) * (1.0 - 0.30 * smoothstep(xHi + 0.15, xHi + 4.8, x));

  // Dividing stagnation streamline pinned to the blunt windward wall height
  float yStag = leY * (0.82 + 0.12 * uCoupling);
  float dy = y0 - yStag;
  float sgn = dy >= 0.0 ? 1.0 : -1.0;

  // Smooth potential wrap displacing incoming layers tightly above/below the tilted H profile
  float shiftCenter = mix(yStag, chordY, smoothstep(xLo - 0.35, xHi + 0.10, x));
  float clearance = halfThick * (0.96 + 0.28 * uSep + 0.22 * uCoupling) * chordBand;
  float wrapped = shiftCenter + sgn * sqrt(dy * dy + clearance * clearance);
  float y = mix(y0, wrapped, approach);

  // Measure high-shear streamline crowding skimming the blunt upper & lower plate edges
  float distEdge = abs(abs(dy) - 0.18);
  crowding = approach * exp(-distEdge * 2.2) * (1.0 - 0.52 * smoothstep(xHi + 0.6, xHi + 5.2, x));

  float dxPos = max(0.0, x - xLo);
  float wakeEnv = smoothstep(xLo - 0.06, xLo + 0.52, x);
  float farWake = smoothstep(xHi - 0.25, xHi + 2.8, x);
  float dyNormNear = dy / (1.05 + 0.26 * dxPos);
  float bandNear = exp(-dyNormNear * dyNormNear);
  vec2 disp = vec2(0.0);
  vortEnergy = 0.0;

  // Mode A: Self-excited steady-wind flutter — coherent phase-locked vortices inside H pockets & wake
  float flutterStr = (0.12 * uSep + 0.92 * uCoupling + 0.44 * uBuckle) * (1.0 - uForcedMode);
  if (flutterStr > 0.002 && wakeEnv > 0.001) {
    float spanShift = (zPlane + 0.4) * 0.22;
    float conv = uFlowT * 1.48 - spanShift;
    float spacing = 2.08;
    float dirSgn = uOmegaDir;

    for (int k = 0; k < 5; k++) {
      float age = fract(conv / spacing - float(k) * 0.2);
      float vx = xLo + 0.34 + age * (spacing * 5.0);
      float vChord = clamp((vx - leX) / max(teX - leX, 0.25), 0.0, 1.0);
      float baseVy = mix(leY, teY, vChord);
      // Alternate coherent eddies across upper & lower blunt H-section faces, amplified on driving side
      float rowSign = mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0;
      float driving = 0.68 + 0.58 * clamp(rowSign * dirSgn * (vChord * 1.5 - 0.45), -0.4, 1.0);
      float archLift = rowSign * (halfThick + 0.26 + 0.20 * sin(age * 3.14159) + age * 0.40 * uBuckle);
      float vy = baseVy + archLift;
      // Broad soft Lamb-Oseen cores with smooth tangential saturation prevent rigid wire-loop coiling
      float rc = 0.56 + age * 0.96;
      vec2 rel = vec2(x - vx, y - vy);
      float r2 = dot(rel, rel);
      float birth = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.72, 1.0, age));
      float core = exp(-r2 / max(rc * rc, 0.08));
      float swirl = rowSign * (-0.78) * driving * birth * core * flutterStr;
      vec2 vKick = vec2(-rel.y, rel.x) * swirl * (0.62 + 0.28 * uBuckle);
      disp += vKick / (1.0 + length(vKick) * 0.64);
      // Warm optical torque-transfer energy glow strictly around driving cavity vortices
      float cavityZone = 1.0 - smoothstep(xHi + 0.8, xHi + 3.5, vx);
      vortEnergy += core * birth * max(driving - 0.45, 0.0) * (0.45 + 0.85 * cavityZone);
    }

    // Large smooth low-frequency trailing billow roll synced to deck pitch with slight sheet-depth diffusion
    float sheetDiff = sin(dxPos * 1.85 - uFlowT * 2.65 + zPlane * 1.75 + y0 * 1.65) * 0.075 * farWake * flutterStr;
    float billow = sin(dxPos * 1.12 - uFlowT * 2.10 + spanShift + dirSgn * 0.6)
                 * (0.14 + 0.48 * farWake) * bandNear * flutterStr + sheetDiff;
    float curlX = cos(dxPos * 1.12 - uFlowT * 2.10 + spanShift) * 0.12 * farWake * sgn * flutterStr;
    disp += vec2(curlX, billow);
  }

  // Mode B (interactive ~1 Hz toggle): fast compact alternating Karman shedding ripples (~5x tighter)
  if (uForcedMode > 0.002 && wakeEnv > 0.001) {
    float kPhase = dxPos * 4.95 - uFlowT * 10.6 + zPlane * 0.45;
    float dyNormK = dy / (0.92 + 0.14 * dxPos);
    float kEnv = smoothstep(xLo + 0.15, xHi + 0.55, x) * exp(-dyNormK * dyNormK);
    float rippleY = sin(kPhase) * 0.19 * kEnv * uForcedMode;
    float rippleX = cos(kPhase) * 0.08 * sgn * kEnv * uForcedMode;
    disp += vec2(rippleX, rippleY);
    vortEnergy += 0.35 * kEnv * (0.5 + 0.5 * sin(kPhase));
  }

  vec2 outPos = vec2(x, y) + disp * wakeEnv;

  // Gentle soft push keeping filaments cleanly above the cast-iron bedplate & inside ceiling plenum
  float floorPad = ${FLOOR_Y.toFixed(3)} + 0.14;
  float ceilPad = ${CEIL_Y.toFixed(3)} - 0.18;
  outPos.y = clamp(outPos.y, floorPad, ceilPad);

  // Subtle spanwise optical curtain breathing for downstream 3D depth relief
  float outZ = zPlane + sin(dxPos * 1.45 - uFlowT * 2.4 + y0 * 2.3) * 0.14 * farWake * flutterStr;
  vortEnergy = clamp(vortEnergy * (0.72 + 0.35 * uBuckle), 0.0, 1.35);
  return vec3(outPos.x, outPos.y, outZ);
}

// Signed distance to the live rotated blunt H-section cross-section (masks vapor curtains cleanly)
float sdRotatedH(vec2 p, float phi) {
  float cs = cos(-phi);
  float sn = sin(-phi);
  vec2 q = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
  vec2 qL = abs(vec2(abs(q.x) - 2.06, q.y)) - vec2(0.115, ${HALF_H.toFixed(3)});
  float dGirder = length(max(qL, vec2(0.0))) + min(max(qL.x, qL.y), 0.0);
  vec2 qD = abs(q - vec2(0.0, 0.01)) - vec2(2.04, 0.068);
  float dDeck = length(max(qD, vec2(0.0))) + min(max(qD.x, qD.y), 0.0);
  return min(dGirder, dDeck);
}
`;

/**
 * Build 87 high-resolution continuous ribbon streaklines (29 nozzle rows x 3 staggered Z light sheets)
 * merged into a single non-depth-writing draw call.
 */
function buildSmokeFilamentsGeo() {
  const rows = 29;
  const planes = [
    { z: 1.08, weight: 0.92 },
    { z: -0.28, weight: 1.05 },
    { z: -1.68, weight: 0.72 },
  ];
  const segX = 144;
  const xStart = NOZZLE_TIP_X;
  const xEnd = 7.35;
  const count = rows * planes.length;
  const vertsPerRibbon = (segX + 1) * 2;
  const trisPerRibbon = segX * 2;

  const positions = new Float32Array(count * vertsPerRibbon * 3);
  const normals = new Float32Array(count * vertsPerRibbon * 3);
  const uvs = new Float32Array(count * vertsPerRibbon * 2);
  const meta = new Float32Array(count * vertsPerRibbon * 4); // (y0, zPlane, sideSign, weight)
  const indices = new Uint32Array(count * trisPerRibbon * 3);

  let vOff = 0;
  let uOff = 0;
  let mOff = 0;
  let iOff = 0;
  let baseVert = 0;

  for (let pi = 0; pi < planes.length; pi++) {
    const pl = planes[pi];
    for (let r = 0; r < rows; r++) {
      const rf = r / (rows - 1);
      const y0 = lerp(-1.89, 1.89, rf);
      // Slight radial brightness falloff near top/bottom nozzle rows so the ribbon curtain feels collimated
      const edgeFade = Math.sin(clamp(rf, 0.02, 0.98) * Math.PI);
      const w = pl.weight * (0.48 + 0.52 * Math.pow(edgeFade, 0.45));
      for (let s = 0; s <= segX; s++) {
        const u = s / segX;
        const x = lerp(xStart, xEnd, u);
        for (let side = -1; side <= 1; side += 2) {
          positions[vOff++] = x;
          positions[vOff++] = y0;
          positions[vOff++] = pl.z;
          normals[vOff - 3] = 0;
          normals[vOff - 2] = 0;
          normals[vOff - 1] = 1;
          uvs[uOff++] = u;
          uvs[uOff++] = side * 0.5 + 0.5;
          meta[mOff++] = y0;
          meta[mOff++] = pl.z;
          meta[mOff++] = side;
          meta[mOff++] = w;
        }
        if (s < segX) {
          const a = baseVert + s * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices[iOff++] = a;
          indices[iOff++] = c;
          indices[iOff++] = b;
          indices[iOff++] = b;
          indices[iOff++] = c;
          indices[iOff++] = d;
        }
      }
      baseVert += vertsPerRibbon;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(1.0, 0, 0), 12);
  return geo;
}

/**
 * Build a tapered curved crescent torque-arrow ribbon in the XY plane around radius `r`.
 * `u in [0, 1]` runs from razor needle tail to sculpted chevron arrowhead tip (+CCW).
 */
function buildTorqueArcGeo(radius = 2.38, arcSpan = 0.64, segU = 48) {
  return createParametricSurface(segU, 4, (u, v) => {
    const centered = v * 2 - 1;
    const headStart = 0.72;
    let halfW;
    if (u < headStart) {
      const f = u / headStart;
      halfW = 0.006 + 0.038 * Math.pow(f, 0.85);
    } else {
      const f = (u - headStart) / (1 - headStart);
      halfW = lerp(0.124, 0.0, Math.pow(f, 0.90));
    }
    const ang = (u - 0.5) * arcSpan;
    const rr = radius + centered * halfW;
    return [Math.cos(ang) * rr, Math.sin(ang) * rr, 0];
  });
}

/**
 * Build the recessed rear monolithic bulkhead with a genuine cut-out circular collimator opening.
 */
function buildBulkheadWallGeo() {
  const wallW = 28;
  const wallH = 11.5;
  const shape = new THREE.Shape();
  shape.moveTo(-wallW * 0.5, -wallH * 0.5);
  shape.lineTo(wallW * 0.5, -wallH * 0.5);
  shape.lineTo(wallW * 0.5, wallH * 0.5);
  shape.lineTo(-wallW * 0.5, wallH * 0.5);
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, 2.86, 0, TAU, true);
  shape.holes.push(hole);

  const geo = extrudeBeveled(shape, {
    depth: 0.48,
    bevel: 0.032,
    bevelSegments: 2,
    curveSegments: 80,
    rotateX: 0,
    center: true,
    groundY: false,
    creaseAO: true,
  });
  geo.translate(0, 0, WALL_Z - 0.18);
  return geo;
}

/**
 * Build the single precision high-DPI optical goniometer witness-tick bezel texture.
 * Strictly pure hairline radial graduations — ZERO historical twist-angle degree numerals.
 */
function buildGoniometerTickTexture() {
  return createSurfaceTexture({
    width: 1536,
    height: 1536,
    bg: null,
    srgb: true,
    mipmaps: true,
    anisotropy: 8,
    draw(c2d, { width, height }) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const rOuter = width * 0.486;
      c2d.clearRect(0, 0, width, height);

      // Subtle machined concentric brass track grooves
      c2d.strokeStyle = "rgba(236, 212, 168, 0.52)";
      c2d.lineWidth = 2.4;
      for (const rf of [0.992, 0.902, 0.876]) {
        c2d.beginPath();
        c2d.arc(cx, cy, rOuter * rf, 0, TAU);
        c2d.stroke();
      }

      // 360 hairline optical graduations (1-deg minor, 5-deg medium, 15-deg major, 90-deg datum bars)
      for (let d = 0; d < 360; d++) {
        const a = (d * Math.PI) / 180;
        const isCardinal = d % 90 === 0;
        const isMajor = d % 15 === 0;
        const isMed = d % 5 === 0;
        const r0 = rOuter * 0.880;
        const r1 = rOuter * (isCardinal ? 0.988 : isMajor ? 0.972 : isMed ? 0.944 : 0.916);
        c2d.strokeStyle = isCardinal
          ? "rgba(255, 246, 228, 0.98)"
          : isMajor
            ? "rgba(246, 228, 194, 0.92)"
            : isMed
              ? "rgba(224, 204, 168, 0.64)"
              : "rgba(192, 174, 144, 0.34)";
        c2d.lineWidth = isCardinal ? 5.2 : isMajor ? 3.4 : isMed ? 2.1 : 1.15;
        c2d.beginPath();
        c2d.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c2d.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c2d.stroke();
      }

      // Twin fine diamond witness indices along the horizontal zero datum (left & right)
      c2d.fillStyle = "rgba(244, 232, 208, 0.92)";
      for (const sgn of [-1, 1]) {
        const rx = cx + sgn * rOuter * 0.864;
        c2d.beginPath();
        c2d.moveTo(rx + sgn * 14, cy);
        c2d.lineTo(rx, cy - 7);
        c2d.lineTo(rx - sgn * 10, cy);
        c2d.lineTo(rx, cy + 7);
        c2d.closePath();
        c2d.fill();
      }
    },
  });
}

/**
 * Build symmetric streamlined vertical airfoil injector mast spanning floor to ceiling.
 */
function buildSmokeRakeMastGeo() {
  const chord = 0.44;
  const maxHalfT = 0.068;
  const pts = [];
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = f * chord;
    const yt =
      5 *
      (maxHalfT * 2) *
      (0.2969 * Math.sqrt(Math.max(f, 0)) -
        0.126 * f -
        0.3516 * f * f +
        0.2843 * f * f * f -
        0.1015 * f * f * f * f);
    pts.push([x - chord * 0.38, yt]);
  }
  for (let i = n - 1; i >= 1; i--) {
    pts.push([pts[i][0], -pts[i][1]]);
  }
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const height = CEIL_Y - FLOOR_Y;
  const mast = extrudeBeveled(shape, {
    depth: height,
    bevel: 0.008,
    bevelSegments: 2,
    rotateX: -Math.PI * 0.5,
    center: true,
    groundY: true,
    creaseAO: false,
  });

  // Grounded bolted floor flange collar + ceiling gland collar
  const collar = latheSmooth(
    [
      [0.0, 0.0],
      [0.34, 0.0],
      [0.34, 0.055],
      [0.24, 0.095],
      [0.21, 0.22],
      [0.0, 0.22],
    ],
    { segments: 32, groundY: true, creaseAO: false }
  );
  const topCollar = collar.clone();
  topCollar.rotateX(Math.PI);
  topCollar.translate(0, height, 0);

  const merged = mergeGeometries([mast, collar, topCollar], { disposeInputs: true });
  computeCreaseAO(merged, { minAngle: 0.14, maxAngle: 2.04, strength: 0.9 });
  return merged;
}

/**
 * Helper: overlay screen-space quad using virtual 1920x1080 orthographic coords (y=0 top).
 */
function makeOverlayShaderQuad(fragBody, uniforms = {}, order = 1) {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uR: { value: new THREE.Vector4(0, 0, 1920, 1080) },
      ...uniforms,
    },
    vertexShader: `precision highp float;
      in vec3 position;
      uniform mat4 projectionMatrix;
      uniform vec4 uR;
      out vec2 vUv;
      void main() {
        vUv = position.xy + 0.5;
        vec2 p = uR.xy + vUv * uR.zw;
        gl_Position = projectionMatrix * vec4(p, 0.0, 1.0);
      }`,
    fragmentShader: `precision highp float;
      in vec2 vUv;
      out vec4 o;
      ${fragBody}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return {
    mesh,
    u: mat.uniforms,
    set(x, y, w, h) {
      mat.uniforms.uR.value.set(x, y, w, h);
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}

export const s04Flutter = {
  id: "flutter",
  title: "Self-Excited Torsional Flutter",
  medium: "architectural",
  enterWith: "axis-cut",
  hud: "auto",
  narrative: {
    role: "mechanism",
    polarity: "dark",
    connector: "INSTEAD",
    continuity: "object",
    proof: "mechanism-test",
    handoff:
      "The 8-foot solid edge girder carries straight from the mismatch comparison into the optical smoke tunnel, isolating how its H-shaped cross-section couples with steady airflow.",
    question: "If the steady ~42 mph wind carried no 0.2 Hz beat, what paced and amplified the twist?",
    claim:
      "Because the slender (1:350) bridge used blunt, shallow 8-foot solid H-shaped plate girders, its own twisting motion shifted steady wind forces in phase — feeding energy continuously inward (negative aerodynamic damping) until yielding, buckling, and failure.",
    evidence:
      "2,800 ft (853 m) main span · 5,000 ft total · 39 ft two-lane deck · 8 ft solid H-girders (1:350 ratio) · steady ~42 mph wind · 0.2 Hz observed twist.",
    source:
      "Billah & Scanlan (1991), American Journal of Physics; input/sources/facts.md (all rendered airflow, deformation, and energy curves are modeled / illustrative, not archival 1940 film or telemetry).",
    callback:
      "Turns the 8-foot solid plate girder from a ~1 Hz vortex edge into the self-excited feedback valve replaced in 1950.",
  },
  // Non-uniform beat durations + holds (dur+hold = [3.7, 2.6, 5.3, 7.8], CV = 0.40)
  beats: [
    { delay: 0.35, dur: 2.2, hold: 1.5, page: "04", label: "Slender 1:350 span" },
    { delay: 0.15, dur: 1.45, hold: 1.15, page: "04", label: "Blunt 8-ft solid H-girders" },
    { delay: 0.25, dur: 3.1, hold: 2.2, page: "04", label: "Negative aerodynamic damping" },
    { delay: 0.1, dur: 3.6, hold: 4.2, page: "04", label: "Self-excited flutter & buckling" },
  ],
  notes: [
    "The 39-foot width is the center-to-center roadway carrying two lanes of traffic. Pairing 8-foot-deep girders with a 2,800-foot (853-meter) main span produced a 1:350 depth-to-span ratio — exceptionally slender and flexible compared with previous suspension bridges. Clarify that this smoke-tunnel cutaway and the retracted 1:350 scale strip are modeled illustrations, not archival 1940 film.",
    "Unlike a streamlined airfoil, the vertical face of each 8-foot solid H-shaped plate girder is blunt. Under steady ~42 mph (commonly cited 40–42 mph) wind — with no periodic gusts pulsing at the bridge's natural frequency — incoming streamlines remain flat upstream and separate abruptly off the sharp upper and lower plate edges. Surface finishes represent an illustrative test specimen, not claimed historical alloy or paint.",
    "Negative aerodynamic damping means the airflow stops draining oscillation energy out and begins pumping energy in. As the deck pitches and twists at its observed 0.2 Hz cadence (roughly 12 cycles per minute), the motion reshapes separated wind vortices so the net aerodynamic torque aligns in phase with the twisting direction, supplying positive energy on every cycle without an external periodic driver.",
    "Because the source does not specify an exact collapse twist angle in degrees, the chamber's bronze goniometer bezel carries witness ticks without degree labels, and the lower energy-per-cycle trace is qualitative and illustrative rather than 1940 strain-gauge telemetry. Unchecked amplitude growth progressed to structural yielding, buckling, and main-span failure around 11:10 AM. Optional probe: click ~1 HZ versus STEADY to contrast modeled out-of-sync external ~1 Hz forcing against steady-wind self-excitation. (Hold quietly before cutting to the 1950 redesign.)",
  ],

  create(ctx) {
    // ── Shared simulation uniforms (purely driven from deterministic beat timeline + mode toggle)
    const uTwistBase = { value: 0 };
    const uTwistSpan = { value: 0 };
    const uOmegaDir = { value: 1 };
    const uSep = { value: 0 };
    const uCoupling = { value: 0 };
    const uBuckle = { value: 0 };
    const uForcedMode = { value: 0 };
    const uFlowT = { value: 0 };
    const uStreamReach = { value: 1 };
    const uCollimOpen = { value: 0.35 };
    const uWarmth = { value: 0 };
    const uTorqueAlpha = { value: 0 };
    const uTorquePulse = { value: 0 };
    const uTorqueFlip = { value: 1 };
    const uFleckBurst = { value: 0 };
    const uStripAlpha = { value: 1 };

    // ── Unified Cinema v3.3 stage (Path A: custom GLSL + managed 2048px PCF shadow + optical slit gobo)
    const stage = ctx.stage({
      fov: 35,
      near: 0.25,
      far: 64,
      ibl: "none",
      env: "window",
      envIntensity: 1.5,
      gobo: {
        type: "slit",
        scale: 0.13,
        bar: 0.24,
        softness: 0.12,
        strength: 0.84,
        offset: [0.05, 0.0],
      },
      bounceColor: 0x5c6878,
      bounceStrength: 0.34,
      shadow: {
        size: 2048,
        extent: 8.8,
        near: 1.0,
        far: 28.0,
        dir: [0.16, 0.982, 0.10],
        target: [0, -0.35, -0.8],
        dist: 14.5,
        bias: 0.0007,
        radius: 2.2,
        auto: true,
      },
      fog: {
        color: 0x060a10,
        density: 0.026,
        height: 0.22,
        base: FLOOR_Y,
        sunColor: 0xcbd8e8,
        sunExp: 4.0,
        sunStrength: 0.24,
      },
      samples: 4,
      aa: "fxaa",
    });

    stage.setLight({
      dir: [0.16, 0.982, 0.10],
      color: [0.97, 0.98, 1.0],
      intensity: 3.1,
      sky: [0.22, 0.31, 0.44],
      ground: [0.10, 0.12, 0.16],
      rim: [0.58, 0.78, 0.98],
    });

    // Subtle deep darkroom background gradient behind the chamber edges (zero bare void black)
    const bgPass = ctx.gfx.pass(
      `uniform vec3 uFw, uRt, uUp;
       uniform float uTan, uAsp, uWarmth;
       void main() {
         vec2 ndc = vUv * 2.0 - 1.0;
         vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
         float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
         vec3 coolBot = vec3(0.012, 0.017, 0.024);
         vec3 coolTop = vec3(0.024, 0.035, 0.052);
         vec3 col = mix(coolBot, coolTop, smoothstep(0.18, 0.88, h));
         col += vec3(0.026, 0.009, 0.005) * uWarmth * exp(-dot(ndc - vec2(0.18, 0.04), ndc - vec2(0.18, 0.04)) * 2.2);
         o = vec4(col, 1.0);
       }`,
      {
        uFw: new THREE.Vector3(0, 0, -1),
        uRt: new THREE.Vector3(1, 0, 0),
        uUp: new THREE.Vector3(0, 1, 0),
        uTan: 0.31,
        uAsp: 16 / 9,
        uWarmth,
      }
    );

    const disposables = [];
    const trackGeo = (g) => {
      disposables.push(g);
      return g;
    };

    // ── 1. Architectural Smoke-Tunnel Chamber ─────────────────────────────────────────────
    const wallMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS + GLSL_MEDIUM,
      specularAA: 0.78,
      uniforms: { uCollimOpen, uWarmth },
      surface: `
        vec3 base = vec3(0.036, 0.044, 0.056);
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vLocal * 0.38, vLocalNormal, base, vec2(2.4, 14.0), vNormal, alb, rgh, met, bN);
        float patina = mTriplanarFbm(vLocal * 0.42, vLocalNormal, 0.65);
        s.albedo = alb * (0.68 + patina * 0.48);
        s.roughness = clamp(0.54 + (patina - 0.5) * 0.28, 0.34, 0.86);
        s.metallic = 0.52;
        s.normal = bN;
        // Restrained optical halo wrapping the recessed rear bulkhead perimeter around the port
        float portR = length(vWorld.xy);
        float halo = exp(-max(portR - 2.86, 0.0) * 0.88) * uCollimOpen * smoothstep(2.70, 2.96, portR);
        vec3 haloTint = mix(vec3(0.042, 0.064, 0.096), vec3(0.095, 0.040, 0.026), uWarmth * 0.54);
        s.emissive = haloTint * halo * (0.58 + 0.42 * vCavity);
        // Calm deep shadow pocket behind the left laminar smoke filaments & upper-left headline
        float leftCalm = smoothstep(-2.4, -6.2, vWorld.x);
        float tlQuiet = smoothstep(-0.8, -5.0, vWorld.x) * smoothstep(0.9, 2.85, vWorld.y);
        s.albedo *= mix(1.0, 0.64, leftCalm) * mix(1.0, 0.36, tlQuiet);
        s.emissive *= mix(1.0, 0.16, tlQuiet);
        float flAO = contactPlaneAO(vWorld, vec3(0.0, ${FLOOR_Y.toFixed(3)}, 0.0), vec3(0.0, 1.0, 0.0), 0.85, 0.74);
        float clAO = contactPlaneAO(vWorld, vec3(0.0, ${CEIL_Y.toFixed(3)}, 0.0), vec3(0.0, -1.0, 0.0), 0.78, 0.68);
        s.ao = vCavity * flAO * clAO;
      `,
    });

    const bulkheadGeo = trackGeo(buildBulkheadWallGeo());
    const bulkheadMesh = new THREE.Mesh(bulkheadGeo, wallMat);
    stage.add(bulkheadMesh);

    // Deep vertical structural steel I-ribs framing the rear bulkhead (cleanly trimmed around the port)
    const ribParts = [];
    const portClearR = 3.16;
    for (let i = -10; i <= 10; i++) {
      const rx = i * 1.18;
      if (Math.abs(rx) < portClearR) {
        const yEdge = Math.sqrt(portClearR * portClearR - rx * rx);
        if (CEIL_Y - yEdge > 0.18) {
          ribParts.push(makeChamferedBeamY(rx, yEdge, CEIL_Y + 0.1, WALL_Z + 0.14, 0.11, 0.26, 1, 0.008));
          ribParts.push(makeChamferedBeamY(rx, yEdge, CEIL_Y + 0.1, WALL_Z + 0.27, 0.20, 0.04, 1, 0.006));
        }
        if (yEdge - Math.abs(FLOOR_Y) < 0.0) {
          ribParts.push(makeChamferedBeamY(rx, FLOOR_Y, -yEdge, WALL_Z + 0.14, 0.11, 0.26, 1, 0.008));
        }
      } else {
        ribParts.push(makeChamferedBeamY(rx, FLOOR_Y, CEIL_Y + 0.1, WALL_Z + 0.14, 0.11, 0.26, 1, 0.008));
        ribParts.push(makeChamferedBeamY(rx, FLOOR_Y, CEIL_Y + 0.1, WALL_Z + 0.27, 0.20, 0.04, 1, 0.006));
      }
    }
    // Recessed horizontal bulkhead girder rails (upper plenum header & lower baseboard sill)
    ribParts.push(makeChamferedBeamX(-13, 13, FLOOR_Y + 0.16, WALL_Z + 0.22, 0.32, 0.38, 1, 0.012));
    ribParts.push(makeChamferedBeamX(-13, 13, CEIL_Y - 0.14, WALL_Z + 0.22, 0.28, 0.42, 1, 0.012));
    const ribsGeo = trackGeo(mergeGeometries(ribParts, { disposeInputs: true }));
    computeCreaseAO(ribsGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.92 });
    stage.add(new THREE.Mesh(ribsGeo, wallMat));

    // Machined lathe-turned circular bronze/gunmetal optical collimator bezel barrel
    const bronzeMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS + GLSL_MEDIUM,
      specularAA: 0.98,
      surface: `
        vec3 base = vec3(0.44, 0.34, 0.21);
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vLocal * 0.95, vLocalNormal, base, vec2(12.0, 4.0), vNormal, alb, rgh, met, bN);
        float wear = mTriplanarFbm(vLocal * 1.15, vLocalNormal, 0.62);
        // Subtle moire-free concentric lathe-turn sheen replaces harsh diagonal triplanar bump crossover
        float rRing = length(vLocal.xy) * 44.0;
        float ringFade = 1.0 - smoothstep(0.6, 2.0, fwidth(rRing));
        float lathe = sin(rRing) * 0.032 * ringFade;
        float nSpread = clamp(length(fwidth(vNormal)), 0.0, 1.5);
        s.albedo = mix(base, alb, 0.48) * (0.86 + wear * 0.20 + lathe);
        s.roughness = clamp(0.46 + (wear - 0.5) * 0.14 - lathe * 0.35 + nSpread * 0.34, 0.38, 0.78);
        s.metallic = 0.80;
        s.normal = normalize(mix(vNormal, bN, 0.12));
        s.ao = vCavity;
      `,
    });

    const bezelProfile = [
      [2.64, -0.58],
      [2.64, -0.10],
      [2.665, -0.045],
      [2.695, -0.015],
      [2.71, 0.04],
      [2.71, 0.165],
      [2.74, 0.205],
      [2.785, 0.232],
      [2.835, 0.242],
      [2.955, 0.242],
      [2.988, 0.256],
      [3.018, 0.286],
      [3.052, 0.308],
      [3.208, 0.308],
      [3.242, 0.292],
      [3.268, 0.262],
      [3.28, 0.228],
      [3.28, 0.04],
      [2.88, 0.04],
    ];
    const bezelGeo = trackGeo(latheSmooth(bezelProfile, { segments: 144, groundY: false, creaseAO: true }));
    bezelGeo.rotateX(Math.PI * 0.5);
    bezelGeo.translate(0, 0, WALL_Z + 0.04);
    stage.add(new THREE.Mesh(bezelGeo, bronzeMat));

    // 36 instanced machined hex flange bolts seating the circular optical bezel into the bulkhead
    const boltBase = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 6));
    boltBase.rotateX(Math.PI * 0.5);
    const boltFieldMat = stage.material({
      instanced: true,
      specularAA: 0.92,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vInst;",
      displace: "vInst = aInstA;",
      surface: `
        s.albedo = mix(vec3(0.30, 0.26, 0.20), vec3(0.50, 0.40, 0.26), vInst.x);
        s.roughness = mix(0.42, 0.58, vInst.y);
        s.metallic = 0.80;
      `,
    });
    const rng = seededRandom(1940);
    const bezelBolts = createInstancedField(boltBase, boltFieldMat, 36, (i, c, api) => {
      const a = (i / 36) * TAU;
      api
        .pos(Math.cos(a) * 3.13, Math.sin(a) * 3.13, WALL_Z + 0.355)
        .rot(0, 0, a)
        .attr("aInstA", c, rng(), rng(), 0, 0);
    });
    stage.add(bezelBolts);

    // Dark blackened-bronze recessed backing annulus giving Zeiss-grade contrast under the hairline witness ticks
    const tickBackGeo = trackGeo(new THREE.RingGeometry(2.60, 2.98, 96));
    const tickBackMat = stage.material({
      surface: `
        s.albedo = vec3(0.045, 0.038, 0.032);
        s.roughness = 0.58;
        s.metallic = 0.72;
      `,
    });
    const tickBackMesh = new THREE.Mesh(tickBackGeo, tickBackMat);
    tickBackMesh.position.set(0, 0, WALL_Z + 0.285);
    tickBackMesh.userData.noShadow = true;
    stage.add(tickBackMesh);

    // Engraved circular bronze goniometer radial witness-tick ring (ONLY 1 createSurfaceTexture, ZERO angle numerals)
    const tickTex = buildGoniometerTickTexture();
    const tickRingGeo = trackGeo(new THREE.RingGeometry(2.60, 2.98, 96));
    const tickRingMat = stage.material(
      {
        uniforms: { uTickTex: tickTex.tex, uCollimOpen },
        shade: `
          vec4 tx = texture(uTickTex, vUv);
          if (tx.a < 0.02) discard;
          vec3 ink = tx.rgb * (0.62 + 0.68 * uCollimOpen);
          o = vec4(stageFog(ink, vWorld), tx.a * 0.96);
        `,
      },
      { transparent: true, depthWrite: false }
    );
    const tickRingMesh = new THREE.Mesh(tickRingGeo, tickRingMat);
    tickRingMesh.position.set(0, 0, WALL_Z + 0.295);
    tickRingMesh.userData.noShadow = true;
    tickRingMesh.userData.customDepth = true;
    stage.add(tickRingMesh);

    // Backlit parabolic optical schlieren collimator glass mirror recessed behind the bezel
    const mirrorGeo = trackGeo(new THREE.CircleGeometry(2.70, 96));
    const mirrorMat = stage.material({
      extraFrag: GLSL_MATH,
      uniforms: { uTwistBase, uTwistSpan, uCoupling, uBuckle, uForcedMode, uFlowT, uCollimOpen, uWarmth, uOmegaDir },
      shade: `
        vec2 p = vLocal.xy;
        float r = length(p) / 2.68;
        if (r > 1.0) discard;
        // Parabolic optical mirror vignette (luminous cool-ivory core fading richly into bronze barrel recess)
        float core = pow(max(1e-4, 1.0 - r * r), 0.56);
        float upperLobe = exp(-dot((p - vec2(0.12, 0.72)) * vec2(0.38, 0.44), (p - vec2(0.12, 0.72)) * vec2(0.38, 0.44)));
        float openMask = smoothstep(0.0, 1.0, uCollimOpen);
        float iris = smoothstep(0.26 + 0.78 * openMask, 0.04 + 0.48 * openMask, r);

        // Animated optical knife-edge schlieren density bands (dead flat upstream, swirling downstream)
        float approach = smoothstep(-2.1, -0.9, p.x);
        float lam = (mNoise2(vec2(p.x * 1.15 - uFlowT * 2.4, p.y * 9.5)) - 0.5) * 0.085 * (1.0 - approach * 0.5);
        float turbScale = mix(1.45, 3.8, uForcedMode);
        vec2 sp = vec2(p.x * turbScale - uFlowT * mix(1.65, 6.2, uForcedMode), p.y * turbScale * 1.15);
        float wF = mWarpFbm(sp, mix(1.15, 0.55, uForcedMode) * (0.25 + 0.95 * uCoupling + 0.45 * uBuckle));
        float knife = (wF - 0.48) * approach * (0.14 + 0.46 * uCoupling + 0.24 * uBuckle);

        // Whisper-fine concentric optical ground-glass micro-rings + hairline cross reticle (no numerals)
        float polish = sin(r * 130.0) * 0.008;
        float axH = aaLine(abs(p.y), 0.9) * 0.14;
        float axV = aaLine(abs(p.x), 0.9) * 0.10;
        float ringA = aaLine(abs(r - 0.52), 0.85) * 0.10;
        float ringB = aaLine(abs(r - 0.82), 0.85) * 0.14;
        float reticle = clamp(max(max(axH, axV), max(ringA, ringB)), 0.0, 0.18);

        // Dynamic soft cast silhouette glow from the cantilevered twisting girder directly in front
        float phiMid = uTwistBase + uTwistSpan * 0.52;
        float cs = cos(-phiMid), sn = sin(-phiMid);
        vec2 qp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
        float qpNorm = qp.y / 0.62;
        float barOcc = exp(-qpNorm * qpNorm) * smoothstep(2.48, 1.55, abs(qp.x)) * 0.34;

        vec3 glassCool = mix(vec3(0.08, 0.13, 0.20), vec3(0.62, 0.71, 0.81), clamp(core * 0.76 + upperLobe * 0.34, 0.0, 1.0));
        vec3 glassWarm = mix(vec3(0.14, 0.08, 0.07), vec3(0.76, 0.62, 0.54), clamp(core * 0.72 + upperLobe * 0.36, 0.0, 1.0));
        vec3 col = mix(glassCool, glassWarm, uWarmth * (0.26 + 0.34 * smoothstep(-0.7, 2.1, p.x)));
        col *= (1.0 + lam * 1.15 + knife * 1.08 + polish);
        // Crisp warm optical pressure bloom inside active upper-right & lower-left driven schlieren pockets
        float driveTop = smoothstep(-0.2, 1.9, p.x) * smoothstep(-0.15, 1.45, p.y * uOmegaDir) * core;
        float driveBot = smoothstep(0.2, -1.9, p.x) * smoothstep(-0.15, 1.45, -p.y * uOmegaDir) * core * 0.68;
        col += mix(vec3(0.46, 0.12, 0.045), vec3(0.05, 0.16, 0.28), uForcedMode) * (driveTop + driveBot) * uWarmth * (0.55 + 0.42 * uBuckle);

        col *= (0.34 + 0.70 * iris) * (1.0 - barOcc * 1.12);
        col *= smoothstep(1.01, 0.86, r);
        col = mix(col, col * 0.46, reticle);
        // Subtle dark axial shadow where the heavy bronze spindle enters the collimator hub
        col *= smoothstep(0.20, 0.60, length(p));
        o = vec4(stageFog(max(col, vec3(0.0)), vWorld), 1.0);
      `,
    });
    const mirrorMesh = new THREE.Mesh(mirrorGeo, mirrorMat);
    mirrorMesh.position.set(0, 0, WALL_Z - 0.50);
    mirrorMesh.userData.noShadow = true;
    stage.add(mirrorMesh);

    // Overhead recessed condenser ceiling plenum louvers (dark matte anodized so left headline breathes cleanly)
    const baffleMat = stage.material({
      instanced: true,
      specularAA: 0.78,
      surface: `
        float leftDim = smoothstep(-0.6, -4.8, vWorld.x);
        s.albedo = vec3(0.042, 0.048, 0.058) * mix(1.0, 0.28, leftDim);
        s.roughness = mix(0.62, 0.86, leftDim);
        s.metallic = mix(0.46, 0.18, leftDim);
      `,
    });
    const baffleGeo = trackGeo(makeChamferedBeamZ(0, 0, 0.10, 0.34, -3.5, 3.4, 1, 0.008));
    const baffleInst = createInstancedField(
      baffleGeo,
      baffleMat,
      18,
      (i, _c, api) => {
        const bx = lerp(-6.6, 6.6, i / 17);
        api.pos(bx, CEIL_Y + 0.08, -0.35).rot(0, 0, bx < 0 ? 0.16 : -0.16);
      },
      { extraAttrs: {} }
    );
    stage.add(baffleInst);

    const ceilDeckGeo = trackGeo(new THREE.PlaneGeometry(30, 14));
    ceilDeckGeo.rotateX(Math.PI * 0.5);
    const ceilDeck = new THREE.Mesh(ceilDeckGeo, wallMat);
    ceilDeck.position.set(0, CEIL_Y + 0.18, 0.5);
    ceilDeck.userData.noShadow = true;
    stage.add(ceilDeck);

    const slitLightGeo = trackGeo(new THREE.PlaneGeometry(9.0, 0.66));
    slitLightGeo.rotateX(Math.PI * 0.5);
    const slitLightMat = stage.material({
      uniforms: { uCollimOpen, uWarmth },
      shade: `
        float fx = smoothstep(0.5, 0.36, abs(vUv.x - 0.5));
        float fyNorm = (vUv.y - 0.5) / 0.26;
        float fy = exp(-fyNorm * fyNorm);
        vec3 col = mix(vec3(1.42, 1.58, 1.82), vec3(1.72, 1.56, 1.38), uWarmth * 0.45);
        o = vec4(col * fx * fy * (0.42 + 0.80 * uCollimOpen), 1.0);
      `,
    });
    const slitLight = new THREE.Mesh(slitLightGeo, slitLightMat);
    slitLight.position.set(0.55, CEIL_Y + 0.02, -0.35);
    slitLight.userData.noShadow = true;
    stage.add(slitLight);

    // Left upstream streamlined airfoil smoke-rake injector mast + 29 gleaming tapered brass nozzles
    const rakeGeo = trackGeo(buildSmokeRakeMastGeo());
    const rakeMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS + GLSL_MEDIUM,
      specularAA: 0.7,
      surface: `
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vLocal * 1.4, vLocalNormal, vec3(0.24, 0.28, 0.34), vec2(4.0, 26.0), vNormal, alb, rgh, met, bN);
        float topShade = 1.0 - 0.62 * smoothstep(1.25, 2.75, vWorld.y);
        s.albedo = alb * topShade;
        s.roughness = clamp(rgh * 1.18 + (1.0 - topShade) * 0.28, 0.18, 0.68);
        s.metallic = 0.88;
        s.normal = bN;
        s.ao = vCavity * topShade * contactPlaneAO(vWorld, vec3(0.0, ${FLOOR_Y.toFixed(3)}, 0.0), vec3(0.0, 1.0, 0.0), 0.42, 0.76);
      `,
    });
    const nozzleZPlanes = [1.08, -0.28, -1.68];
    for (const rz of nozzleZPlanes) {
      const rm = new THREE.Mesh(rakeGeo, rakeMat);
      rm.position.set(RAKE_X, 0, rz);
      seatOn(rm, FLOOR_Y);
      stage.add(rm);
    }
    const manifoldTieGeo = trackGeo(makeChamferedBeamZ(RAKE_X - 0.04, 0, 0.11, 0.09, -1.84, 1.24, 1, 0.008));
    const tieBot = new THREE.Mesh(manifoldTieGeo, rakeMat);
    tieBot.position.set(0, FLOOR_Y + 0.14, 0);
    const tieTop = new THREE.Mesh(manifoldTieGeo, rakeMat);
    tieTop.position.set(0, CEIL_Y - 0.14, 0);
    stage.add(tieBot, tieTop);

    const nozzleGeo = trackGeo(
      latheSmooth(
        [
          [0.0, 0.0],
          [0.026, 0.0],
          [0.024, 0.12],
          [0.015, 0.28],
          [0.0095, 0.42],
          [0.0, 0.42],
        ],
        { segments: 12, groundY: true, creaseAO: false }
      )
    );
    nozzleGeo.rotateZ(-Math.PI * 0.5);
    const nozzleMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vInst;",
      displace: "vInst = aInstA;",
      surface: `
        s.albedo = mix(vec3(0.68, 0.52, 0.28), vec3(0.86, 0.70, 0.42), vInst.x);
        s.roughness = 0.20;
        s.metallic = 0.94;
        // Faint illuminated backlit vapor bead kissing the downstream brass emitter tip
        float tip = smoothstep(0.36, 0.42, vLocal.x);
        s.emissive = vec3(0.55, 0.64, 0.74) * tip * 0.42;
      `,
    });
    const nozzleField = createInstancedField(nozzleGeo, nozzleMat, 29 * 3, (i, c, api) => {
      const pi = Math.floor(i / 29);
      const r = i % 29;
      const ny = lerp(-1.89, 1.89, r / 28);
      api.pos(RAKE_X + 0.08, ny, nozzleZPlanes[pi]).attr("aInstA", c, pi === 0 ? 0.85 : pi === 1 ? 1.0 : 0.45, r / 28, 0, 0);
    });
    nozzleField.userData.customDepth = true;
    stage.add(nozzleField);

    // Subtle far-left vertical collimator straightener vanes & far-right curved exhaust turning vanes
    const intakeVaneGeo = trackGeo(new THREE.BoxGeometry(0.34, CEIL_Y - FLOOR_Y, 0.028));
    const intakeVanes = createInstancedField(intakeVaneGeo, boltFieldMat, 14, (i, c, api) => {
      const iz = lerp(-3.4, 2.2, i / 13);
      api.pos(-8.15, (CEIL_Y + FLOOR_Y) * 0.5, iz).attr("aInstA", c, 0.14, 0.62, 0, 0);
    });
    intakeVanes.userData.noShadow = true;
    intakeVanes.userData.customDepth = true;
    stage.add(intakeVanes);

    const turnVaneGeo = trackGeo(
      createParametricSurface(10, 12, (u, v) => {
        const vx = Math.sin(u * Math.PI * 0.48) * 0.78;
        const vz = (1 - Math.cos(u * Math.PI * 0.48)) * 0.78;
        const vy = lerp(FLOOR_Y, CEIL_Y, v);
        return [vx, vy, vz];
      })
    );
    const turnVanes = createInstancedField(turnVaneGeo, boltFieldMat, 6, (i, c, api) => {
      api.pos(7.55 + i * 0.08, 0, lerp(-3.1, 1.6, i / 5)).attr("aInstA", c, 0.18, 0.46, 0, 0);
    });
    turnVanes.userData.noShadow = true;
    turnVanes.userData.customDepth = true;
    stage.add(turnVanes);

    // ── 2. Dark Honed Grooved Cast-Iron Floor with Live Planar Mirror Reflection ──────────
    const refl = stage.reflection({ planeY: FLOOR_Y, scale: 0.5 });
    const floorGeo = trackGeo(new THREE.PlaneGeometry(32, 18));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM,
      specularAA: 0.78,
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uCollimOpen,
        uWarmth,
      },
      shade: `
        // Longitudinal machined cast-iron optical bedplate T-slot grooves (moiré-free fwidth AA)
        float slotPeriod = 0.76;
        float sc = vWorld.z / slotPeriod;
        float sf = abs(fract(sc) - 0.5);
        float fw = max(fwidth(sc), 0.002);
        float inSlot = 1.0 - smoothstep(0.036, 0.036 + fw * 1.4, sf);
        float shoulder = smoothstep(0.032, 0.052 + fw, sf) * (1.0 - smoothstep(0.064, 0.092 + fw * 1.4, sf));
        // Subtle transverse bedplate seam lines
        float tc = vWorld.x / 2.6;
        float tf = abs(fract(tc) - 0.5);
        float tfw = max(fwidth(tc), 0.002);
        float crossSeam = (1.0 - smoothstep(0.005, 0.005 + tfw * 1.4, tf)) * 0.55;

        float oilA = mFbm2(vWorld.xz * 0.48 + vec2(3.1, -1.4), 4);
        float oilB = mNoise2(vWorld.xz * 3.8);
        float brush = mAnisoGrain(vWorld.xz * 1.6, vec2(1.4, 24.0), 0.35);

        float grooveDark = (1.0 - inSlot * 0.78) * (1.0 - crossSeam * 0.45);
        float frontCalm = smoothstep(5.2, 1.8, vWorld.z);
        s.albedo = (vec3(0.042, 0.050, 0.062) * (0.76 + oilA * 0.42 + (brush - 0.5) * 0.12) * grooveDark + vec3(0.024) * shoulder * (0.35 + 0.65 * frontCalm));
        s.roughness = clamp(0.24 + (oilA - 0.5) * 0.24 + (oilB - 0.5) * 0.08 + inSlot * 0.52 + (1.0 - frontCalm) * 0.18, 0.14, 0.88);
        s.metallic = mix(0.68, 0.22, inSlot);
        s.normal = normalize(vec3((oilB - 0.5) * 0.022, 1.0, (brush - 0.5) * 0.028 + (fract(sc) - 0.5) * shoulder * 0.22 * (0.35 + 0.65 * frontCalm)));

        // Grounding contact AO beneath the rear bulkhead seam & smoke-rake mast baseplate
        float wallAO = contactPlaneAO(vWorld, vec3(0.0, 0.0, ${WALL_Z.toFixed(3)}), vec3(0.0, 0.0, 1.0), 1.05, 0.78);
        float rakeAO = contactDiscAO(vWorld, vec3(${RAKE_X.toFixed(3)}, ${FLOOR_Y.toFixed(3)}, 1.08), vec3(0.0, 1.0, 0.0), 0.34, 0.55, 0.86)
                     * contactDiscAO(vWorld, vec3(${RAKE_X.toFixed(3)}, ${FLOOR_Y.toFixed(3)}, -0.28), vec3(0.0, 1.0, 0.0), 0.34, 0.55, 0.86)
                     * contactDiscAO(vWorld, vec3(${RAKE_X.toFixed(3)}, ${FLOOR_Y.toFixed(3)}, -1.68), vec3(0.0, 1.0, 0.0), 0.34, 0.55, 0.86);
        s.ao = wallAO * rakeAO * grooveDark;

        vec3 baseLit = stageShade(s, vWorld, vNormal, vShadowCoord);

        // Soft 5-tap roughness-modulated planar mirror reflection of girder, smoke & collimator mirror
        vec4 rp = uReflMatrix * vec4(vWorld, 1.0);
        vec2 ruv = rp.xy / max(rp.w, 1e-4);
        vec2 blurPx = vec2(0.0022, 0.0046) * (0.55 + s.roughness * 2.1);
        vec2 warpUv = vec2((brush - 0.5) * 0.0025, (oilB - 0.5) * 0.0038);
        vec3 reflCol = texture(uReflMap, clamp(ruv + warpUv, vec2(0.002), vec2(0.998))).rgb * 0.36;
        reflCol += texture(uReflMap, clamp(ruv + warpUv + vec2(blurPx.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.16;
        reflCol += texture(uReflMap, clamp(ruv + warpUv - vec2(blurPx.x, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.16;
        reflCol += texture(uReflMap, clamp(ruv + warpUv + vec2(0.0, blurPx.y), vec2(0.002), vec2(0.998))).rgb * 0.16;
        reflCol += texture(uReflMap, clamp(ruv + warpUv - vec2(0.0, blurPx.y), vec2(0.002), vec2(0.998))).rgb * 0.16;

        vec3 V = normalize(uCamPos - vWorld);
        float ndv = max(dot(s.normal, V), 0.0);
        float fres = 0.07 + 0.52 * pow(max(1.0 - ndv, 1e-4), 3.1);
        float reflWeight = fres * (1.0 - s.roughness * 0.74) * (1.0 - inSlot * 0.88) * wallAO * rakeAO;
        vec3 col = baseLit + stageFog(reflCol * reflWeight * (0.28 + 0.72 * frontCalm), vWorld);
        o = vec4(col, 1.0);
      `,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, FLOOR_Y, 2.5);
    floorMesh.userData.noShadow = true;
    stage.add(floorMesh);

    // ── 3. Hero Machined 1940 Solid H-Section Bridge Deck Specimen (Exact 8:39) ───────────
    const { deckGeo, capGeo, brassGeo } = buildHeroDeckGeometries();
    trackGeo(deckGeo);
    trackGeo(capGeo);
    trackGeo(brassGeo);

    const deckMat = stage.material({
      extraVert: DEFORM_FN_GLSL,
      extraFrag: GLSL_MATH + GLSL_MATERIALS + GLSL_MEDIUM,
      varyings: "out vec3 vRestPos; out vec3 vRestNrm; out float vStrain;",
      specularAA: 1.0,
      uniforms: { uTwistBase, uTwistSpan, uBuckle, uWarmth, uOmegaDir },
      displace: `
        vRestPos = pos;
        vRestNrm = nrm;
        vStrain = applyFlutterDeform(pos, nrm);
      `,
      surface: `
        vec3 steelTint = vec3(0.20, 0.25, 0.31);
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vRestPos * 1.25, vRestNrm, steelTint, vec2(3.5, 24.0), vNormal, alb, rgh, met, bN);
        float mill = mTriplanarFbm(vRestPos * 1.75, vRestNrm, 0.75);
        float micro = mNoise3(vRestPos * 15.0) - 0.5;
        // Crisp chamfer & outer flange edge burnish separating dark gunmetal steel against the backlit mirror
        float railRecede = smoothstep(1.45, -1.85, vRestPos.z);
        float nSpread = clamp(length(fwidth(vNormal)), 0.0, 1.5);
        float capTrans = smoothstep(${(SPEC_Z1 - 1.38).toFixed(3)}, ${(SPEC_Z1 - 0.015).toFixed(3)}, vRestPos.z);
        float capNear = capTrans * capTrans;
        float outerGirder = smoothstep(1.86, 2.04, abs(vRestPos.x));
        float railMask = smoothstep(1.685, 1.716, abs(vRestPos.x))
                       * (1.0 - smoothstep(1.768, 1.798, abs(vRestPos.x)))
                       * smoothstep(0.088, 0.125, vRestPos.y);
        float innerDeckDetail = smoothstep(1.76, 1.82, abs(vRestPos.x))
                              * (1.0 - smoothstep(2.00, 2.06, abs(vRestPos.x)))
                              * smoothstep(0.09, 0.15, vRestPos.y)
                              * (1.0 - smoothstep(0.36, 0.42, vRestPos.y));
        float flangeEdge = smoothstep(0.35, 0.443, abs(vRestPos.y)) * smoothstep(1.94, 2.16, abs(vRestPos.x));
        float roadBand = step(0.036, vRestPos.y) * (1.0 - smoothstep(1.66, 1.72, abs(vRestPos.x)));
        float outerWeb = outerGirder * (1.0 - roadBand) * (1.0 - railMask);
        vec3 roadCol = vec3(0.14, 0.16, 0.19) * (0.82 + mill * 0.34 + micro * 0.08);
        vec3 railCol = vec3(0.13, 0.16, 0.20) * (0.88 + mill * 0.16) * mix(0.92, 0.62, railRecede);
        float edgeSheen = flangeEdge * mix(0.32, 0.11, railRecede) * (1.0 - 0.45 * clamp(nSpread, 0.0, 1.0)) * (1.0 - 0.24 * smoothstep(0.28, 0.86, vStrain));
        vec3 col = mix(alb * (0.74 + mill * 0.44 + micro * 0.05), vec3(0.64, 0.70, 0.78), edgeSheen);
        col = mix(col, roadCol, roadBand * 0.82);
        col = mix(col, railCol, railMask * 0.94);
        col = mix(col, col * 0.76, innerDeckDetail * mix(0.34, 0.68, railRecede));

        // Tempered dark slate mill-scale yield zone tapering smoothly away behind the machined front cut-cap
        float strainCalm = 1.0 - capTrans;
        float yieldZone = smoothstep(0.28, 0.86, vStrain) * strainCalm;
        float sgnS = vRestPos.x >= 0.0 ? 1.0 : -1.0;
        float ludAIn = 0.5 + 0.5 * sin(vRestPos.z * 34.0 + vRestPos.y * 30.0 * sgnS + micro * 1.2);
        float ludBIn = 0.5 + 0.5 * sin(vRestPos.z * 34.0 - vRestPos.y * 30.0 * sgnS - micro * 1.0);
        float ludersA = pow(max(ludAIn, 1e-4), 7.0) * step(0.01, ludAIn);
        float ludersB = pow(max(ludBIn, 1e-4), 8.0) * step(0.01, ludBIn);
        float slipLine = clamp((ludersA + ludersB * 0.65) * smoothstep(0.36, 0.90, vStrain), 0.0, 1.0) * strainCalm;
        float crestIn = smoothstep(0.58, 0.98, vStrain);
        float crestHair = crestIn * crestIn * strainCalm;
        col = mix(col, vec3(0.072, 0.088, 0.112), yieldZone * 0.54);
        col = mix(col, vec3(0.23, 0.11, 0.084), clamp(slipLine * 0.20 + crestHair * 0.09, 0.0, 0.24));
        // Smooth cool machined-steel collar taper into the foreground cut-cap lip (eliminates abrupt brown seam)
        vec3 collarSteel = vec3(0.34, 0.40, 0.47) * (0.90 + mill * 0.14);
        col = mix(col, collarSteel, capNear * outerWeb * 0.72);

        s.albedo = col;
        // Calm satin roughness on foreshortened guardrail stanchions, inner pocket gussets & receding outer web
        float baseRough = clamp(mix(rgh * 1.16 + (mill - 0.5) * 0.18, 0.68 + micro * 0.10, roadBand * 0.76) + yieldZone * 0.08 + outerWeb * mix(0.18, 0.08, capNear) + flangeEdge * railRecede * 0.28, 0.30, 0.90);
        float innerRough = mix(0.66, 0.86, railRecede);
        float railRough = mix(0.78, 0.94, railRecede);
        float targetRough = mix(mix(baseRough, innerRough, innerDeckDetail * 0.86), railRough, railMask);
        s.roughness = clamp(targetRough + nSpread * mix(0.24, 0.42, max(railMask, innerDeckDetail * 0.85)), 0.30, 0.96);
        float baseMetal = mix(mix(0.84, 0.68, yieldZone * 0.45), 0.24, roadBand * 0.80);
        baseMetal = mix(baseMetal, 0.72, outerWeb * (0.38 + 0.24 * capNear));
        s.metallic = mix(mix(baseMetal, 0.36, innerDeckDetail * 0.72), mix(0.20, 0.08, railRecede), railMask);
        s.normal = normalize(mix(bN, vNormal, clamp(railMask * 0.96 + innerDeckDetail * 0.78 + outerWeb * (0.44 + 0.40 * capNear), 0.0, 0.96)));

        // Deep architectural cavity shadowing inside the under-deck floor beams, inner H-girder pockets & cut-cap seam
        float pocketY = 1.0 - smoothstep(0.0, 0.42, abs(vRestPos.y));
        float pocketX = smoothstep(1.45, 2.04, abs(vRestPos.x));
        float rearAO = smoothstep(${SPEC_Z0.toFixed(3)}, ${(SPEC_Z0 + 0.65).toFixed(3)}, vRestPos.z) * 0.48 + 0.52;
        float collarAO = mix(1.0, 0.88, smoothstep(${(SPEC_Z1 - 0.14).toFixed(3)}, ${SPEC_Z1.toFixed(3)}, vRestPos.z));
        s.ao = vCavity * (1.0 - pocketY * pocketX * 0.44) * rearAO * collarAO;

        // Restrained directional rim bounce fading smoothly ahead of the machined cut-cap collar
        float drivingFace = smoothstep(0.1, 2.08, vRestPos.x * uOmegaDir) * smoothstep(0.0, 0.65, vRestPos.y * uOmegaDir + 0.25);
        vec3 yieldGlow = vec3(0.20, 0.072, 0.042) * (slipLine * 0.08 + crestHair * 0.04);
        vec3 vortexBounce = vec3(0.068, 0.028, 0.018) * drivingFace * uWarmth * (1.0 - roadBand * 0.45) * (1.0 - railMask * 0.82) * (1.0 - capTrans * 0.94);
        vec3 collarLift = vec3(0.036, 0.044, 0.054) * capNear * outerWeb;
        s.emissive = yieldGlow + vortexBounce + collarLift;
      `,
    });
    const heroDeck = new THREE.Mesh(deckGeo, deckMat);
    heroDeck.userData.customDepth = true;
    stage.add(heroDeck);

    // Bright precision band-saw machined front H cut-face so the blunt 8:39 H profile commands the eye
    const capMat = stage.material({
      extraVert: DEFORM_FN_GLSL,
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      varyings: "out vec3 vRestPos; out vec3 vRestNrm; out float vStrain;",
      specularAA: 0.76,
      uniforms: { uTwistBase, uTwistSpan, uBuckle, uWarmth },
      displace: `
        vRestPos = pos;
        vRestNrm = nrm;
        vStrain = applyFlutterDeform(pos, nrm);
      `,
      surface: `
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vRestPos * 2.6, vRestNrm, vec3(0.84, 0.88, 0.93), vec2(36.0, 5.0), vNormal, alb, rgh, met, bN);
        // Subtle moire-free machined diagonal tooling sheen across the sawn end-grain face
        float toolCoord = (vRestPos.x * 0.35 + vRestPos.y) * 95.0;
        float toolFade = 1.0 - smoothstep(0.8, 2.4, fwidth(toolCoord));
        float sawGrain = sin(toolCoord) * 0.045 * toolFade;
        float faceSheen = 0.86 + 0.24 * smoothstep(-2.2, 2.2, vRestPos.x + vRestPos.y * 1.4) + sawGrain;
        float frontMask = smoothstep(0.4, 0.95, vRestNrm.z);
        float backBlend = smoothstep(${(SPEC_Z1 - 0.014).toFixed(3)}, ${(SPEC_Z1 + 0.014).toFixed(3)}, vRestPos.z);
        vec3 sideCol = mix(vec3(0.32, 0.38, 0.45), alb * faceSheen * 0.72, backBlend);
        s.albedo = clamp(mix(sideCol, alb * faceSheen, frontMask), 0.0, 0.98);
        s.roughness = clamp(mix(0.44, rgh * 0.78, frontMask), 0.16, 0.48);
        s.metallic = mix(0.76, 0.92, frontMask);
        s.normal = normalize(mix(vNormal, bN, frontMask));
        // Crisp satin-silver grazing lift on the sawn front H cut-face while seating its return lip cleanly into the flange collar
        vec3 rimLift = mix(vec3(0.18, 0.21, 0.25), vec3(0.22, 0.21, 0.20), uWarmth * 0.34) * faceSheen;
        float capStr = smoothstep(0.56, 0.98, vStrain);
        s.emissive = mix(vec3(0.036, 0.044, 0.054), rimLift, clamp(frontMask + backBlend * 0.14, 0.0, 1.0)) + vec3(0.18, 0.072, 0.044) * capStr * capStr * 0.05;
      `,
    });
    const heroCutCap = new THREE.Mesh(capGeo, capMat);
    heroCutCap.userData.customDepth = true;
    stage.add(heroCutCap);

    // Oxidized-brass front nodal pivot rosette + deeper gunmetal-bronze rear torsion drive spindle
    const heroBrassMat = stage.material({
      extraVert: DEFORM_FN_GLSL,
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      varyings: "out vec3 vRestPos; out vec3 vRestNrm;",
      specularAA: 0.98,
      uniforms: { uTwistBase, uTwistSpan, uBuckle },
      displace: `
        vRestPos = pos;
        vRestNrm = nrm;
        applyFlutterDeform(pos, nrm);
      `,
      surface: `
        float isFront = smoothstep(0.5, 1.75, vRestPos.z);
        vec3 baseTone = mix(vec3(0.24, 0.20, 0.15), vec3(0.60, 0.45, 0.24), isFront);
        vec3 alb, bN;
        float rgh, met;
        surfBrushedMetalTri(vRestPos * 2.4, vRestNrm, baseTone, vec2(14.0, 4.0), vNormal, alb, rgh, met, bN);
        float nSpread = clamp(length(fwidth(vNormal)), 0.0, 1.5);
        s.albedo = mix(baseTone, alb, 0.52);
        s.roughness = clamp(mix(0.44, 0.35, isFront) + (rgh - 0.30) * 0.30 + nSpread * 0.28, 0.32, 0.70);
        s.metallic = 0.84;
        s.normal = normalize(mix(vNormal, bN, 0.14));
        s.ao = vCavity;
        s.emissive = vec3(0.042, 0.028, 0.012) * isFront;
      `,
    });
    const heroBrass = new THREE.Mesh(brassGeo, heroBrassMat);
    heroBrass.userData.customDepth = true;
    stage.add(heroBrass);

    // High-density instanced structural domed button-head rivets (~1,200+ instances in 1 draw call)
    const rivetSpecs = buildRivetSpecs();
    const rivetBase = trackGeo(new THREE.SphereGeometry(0.0145, 7, 4, 0, TAU, 0, Math.PI * 0.58));
    const rivetMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vInst; out float vStrain; out float vRestZ;",
      extraVert: DEFORM_FN_GLSL,
      specularAA: 0.96,
      uniforms: { uTwistBase, uTwistSpan, uBuckle },
      displace: `
        vInst = aInstA;
        vec3 dp = (instanceMatrix * vec4(pos, 1.0)).xyz;
        vec3 dn = normalize(mat3(instanceMatrix) * nrm);
        vRestZ = dp.z;
        vStrain = applyFlutterDeform(dp, dn);
        mat4 invInst = inverse(instanceMatrix);
        pos = (invInst * vec4(dp, 1.0)).xyz;
        nrm = normalize(mat3(invInst) * dn);
      `,
      surface: `
        float rivetRecede = smoothstep(1.35, -1.65, vRestZ);
        float capCalmR = 1.0 - smoothstep(${(SPEC_Z1 - 1.30).toFixed(3)}, ${(SPEC_Z1 - 0.05).toFixed(3)}, vRestZ);
        float nSpread = clamp(length(fwidth(vNormal)), 0.0, 1.5);
        vec3 c = mix(vec3(0.32, 0.38, 0.45), vec3(0.54, 0.60, 0.67), vInst.x) * mix(0.95, 0.54, rivetRecede);
        float yldIn = smoothstep(0.52, 0.96, vStrain) * capCalmR;
        float yld = yldIn * yldIn;
        s.albedo = mix(c, vec3(0.28, 0.14, 0.11), yld * 0.18);
        s.roughness = clamp(mix(0.34, 0.50, vInst.y) + rivetRecede * 0.32 + nSpread * 0.24 + yld * 0.08, 0.32, 0.90);
        s.metallic = mix(mix(0.84, 0.46, rivetRecede), 0.64, yld);
        s.emissive = vec3(0.22, 0.080, 0.045) * yld * 0.05;
      `,
    });
    const heroRivets = createInstancedField(rivetBase, rivetMat, rivetSpecs.length, (i, c, api) => {
      const sp = rivetSpecs[i];
      api.pos(sp.x, sp.y, sp.z).rot(sp.rx, sp.ry, sp.rz).scale(sp.s).attr("aInstA", c, rng(), rng(), 0, 0);
    });
    heroRivets.userData.customDepth = true;
    heroRivets.userData.noShadow = true; // tiny 1.4cm rivets keep shadow map crisp while keeping camera depth
    stage.add(heroRivets);

    // Matching vertex-displaced depth shader for exact PCF shadows, SSAO, & volumetric beam occlusion
    const deckDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTwistBase, uTwistSpan, uBuckle },
      vertexShader: `precision highp float;
        in vec3 position;
        in vec3 normal;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uTwistBase, uTwistSpan, uBuckle;
        ${DEFORM_FN_GLSL}
        void main() {
          vec3 pos = position;
          vec3 nrm = normal;
          applyFlutterDeform(pos, nrm);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });
    disposables.push(deckDepthMat);

    const drawCustomDepth = (targetRt, activeCam) => {
      for (const m of [heroDeck, heroCutCap, heroBrass]) {
        if (!m.visible) continue;
        const prev = m.material;
        m.material = deckDepthMat;
        try {
          ctx.gfx.draw(m, activeCam, targetRt, { clear: false, clearDepth: false });
        } finally {
          m.material = prev;
        }
      }
      // Note: transparent smoke filaments, vapor curtains, torque arcs & flecks intentionally omitted
    };

    // ── 4. Beat 0 Retracting Exact 1:350 Full-Span Elevation Proportion Strip ─────────────
    const stripGroup = new THREE.Group();
    const stripLen = 11.2;
    const stripH = stripLen / 350; // exact 0.0320 (8 ft / 2,800 ft = 1:350)
    const stripBarGeo = trackGeo(makeChamferedBeamZ(0, 0, stripLen, stripH, -0.025, 0.025, 2, 0.004));
    const stripSteelMat = stage.material({
      uniforms: { uStripAlpha },
      surface: `
        s.albedo = vec3(0.86, 0.89, 0.94);
        s.roughness = 0.20;
        s.metallic = 0.94;
        s.emissive = vec3(0.32, 0.37, 0.44) * uStripAlpha;
      `,
    });
    const stripBar = new THREE.Mesh(stripBarGeo, stripSteelMat);
    stripGroup.add(stripBar);

    // Delicate vertical micrometer suspension wires anchoring the 1:350 blade into the upper plenum
    const wireGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 4.6, 6));
    wireGeo.translate(0, 2.3, 0);
    const wireL = new THREE.Mesh(wireGeo, stripSteelMat);
    wireL.position.set(-stripLen * 0.5, 0, 0);
    const wireR = new THREE.Mesh(wireGeo, stripSteelMat);
    wireR.position.set(stripLen * 0.5, 0, 0);
    stripGroup.add(wireL, wireR);

    // Tiny vertical brass end-span cleats + center-slice vermilion caliper bracket
    const cleatGeo = trackGeo(makeChamferedBeamY(0, -0.14, 0.14, 0, 0.026, 0.04, 1, 0.004));
    const cleatL = new THREE.Mesh(cleatGeo, bronzeMat);
    cleatL.position.set(-stripLen * 0.5, 0, 0);
    const cleatR = new THREE.Mesh(cleatGeo, bronzeMat);
    cleatR.position.set(stripLen * 0.5, 0, 0);
    stripGroup.add(cleatL, cleatR);

    const calParts = [
      makeChamferedBeamY(-0.125, -0.17, 0.17, 0, 0.025, 0.038, 1, 0.004),
      makeChamferedBeamY(0.125, -0.17, 0.17, 0, 0.025, 0.038, 1, 0.004),
      makeChamferedBeamX(-0.125, 0.125, 0.17, 0, 0.024, 0.038, 1, 0.004),
      makeChamferedBeamX(-0.125, 0.125, -0.17, 0, 0.024, 0.038, 1, 0.004),
    ];
    const calGeo = trackGeo(mergeGeometries(calParts, { disposeInputs: true }));
    const calMat = stage.material({
      surface: `
        s.albedo = vec3(0.94, 0.22, 0.10);
        s.roughness = 0.26;
        s.emissive = vec3(1.18, 0.24, 0.09);
      `,
    });
    const caliper = new THREE.Mesh(calGeo, calMat);
    stripGroup.add(caliper);
    stripGroup.position.set(0, 1.02, 2.38);
    stage.add(stripGroup);

    // ── 5. Multi-Layered Optical Smoke Field (87 Parametric Filaments + 3 Vapor Curtains) ─
    const sharedFlowUniforms = {
      uTwistBase,
      uTwistSpan,
      uOmegaDir,
      uSep,
      uCoupling,
      uBuckle,
      uForcedMode,
      uFlowT,
      uStreamReach,
      uCollimOpen,
      uWarmth,
    };

    const filamentsGeo = trackGeo(buildSmokeFilamentsGeo());
    const filamentsMat = stage.material(
      {
        attributes: "in vec4 aMeta;",
        varyings: "out vec4 vFlowInfo; out float vAcross;",
        extraVert: AIRFLOW_FN_GLSL,
        extraFrag: GLSL_MATH,
        uniforms: sharedFlowUniforms,
        displace: `
          float y0 = aMeta.x;
          float zPlane = aMeta.y;
          float sideSign = aMeta.z;
          float weight = aMeta.w;
          float crowd = 0.0;
          float vEng = 0.0;
          float dx = 0.055;
          vec3 p0 = evalAirflow(pos.x, y0, zPlane, crowd, vEng);
          float c1 = 0.0, e1 = 0.0;
          vec3 p1 = evalAirflow(pos.x + dx, y0, zPlane, c1, e1);
          vec2 tang = normalize(p1.xy - p0.xy + vec2(1e-4, 0.0));
          vec2 perp = vec2(-tang.y, tang.x);

          // Broad soft laminar backlit oil-smoke ribbons expanding naturally off brass nozzles into silky plumes
          float nozzleExpand = smoothstep(${NOZZLE_TIP_X.toFixed(3)}, ${(NOZZLE_TIP_X + 0.72).toFixed(3)}, p0.x);
          float upstreamHalfW = mix(0.044, 0.092, nozzleExpand);
          float spread = smoothstep(-2.45, 4.2, p0.x) * (0.34 + 0.66 * (uSep * 0.34 + uCoupling * 0.82 + uBuckle * 0.46));
          float halfW = mix(upstreamHalfW, 0.172, spread) * (1.0 + vEng * 0.42);
          pos = p0 + vec3(perp * sideSign * halfW, 0.0);
          nrm = vec3(0.0, 0.0, 1.0);
          vAcross = sideSign;
          vFlowInfo = vec4(crowd, vEng, weight, p0.x);
        `,
        shade: `
          float crowd = vFlowInfo.x;
          float vEng = vFlowInfo.y;
          float weight = vFlowInfo.z;
          float wx = vFlowInfo.w;

          // Opening laminar smoke-jet entrance front shooting steadily rightward from brass nozzles
          float reachMask = 1.0 - smoothstep(uStreamReach - 1.15, uStreamReach, wx);
          if (reachMask < 0.002) discard;

          float gaussK = mix(1.42, 1.04, smoothstep(-2.2, 3.8, wx));
          float edgeSoft = smoothstep(1.0, 0.16, abs(vAcross));
          float core = exp(-vAcross * vAcross * gaussK) * edgeSoft;
          float wispy = 0.56 + 0.44 * mFbm2(vec2(vUv.x * 11.5 - uFlowT * 3.1, vAcross * 0.85 + vWorld.y * 1.45 + wx * 0.35), 3);
          float startFade = smoothstep(${NOZZLE_TIP_X.toFixed(3)}, ${(NOZZLE_TIP_X + 0.38).toFixed(3)}, wx);
          float endFade = 1.0 - smoothstep(3.4, 6.7, wx);
          // Keep turbulent plume framed inside the test section so ceiling louvers & bedplate stay sharp and dark
          float yBound = smoothstep(${(FLOOR_Y + 0.18).toFixed(3)}, ${(FLOOR_Y + 0.92).toFixed(3)}, vWorld.y)
                       * smoothstep(${(CEIL_Y - 0.18).toFixed(3)}, ${(CEIL_Y - 1.06).toFixed(3)}, vWorld.y);
          float tlSoft = 1.0 - 0.56 * smoothstep(-1.2, -4.4, wx) * smoothstep(1.28, 2.04, vWorld.y);
          // Balanced luminous exposure for broad backlit vapor ribbons (avoids harsh thin wireframe lines)
          float upstreamBoost = mix(0.44, 0.29, smoothstep(-1.8, 4.4, wx));
          float zSlit = (vWorld.z + 0.25) / 1.95;
          float slitLit = 0.54 + 0.56 * exp(-zSlit * zSlit);

          // Luminous pearl-silver backlit vapor upstream -> bright shear lip -> warm vermilion driving-pocket vortices
          vec3 laminarCol = vec3(0.84, 0.92, 1.00);
          vec3 shearCol = vec3(1.16, 1.23, 1.32);
          vec3 vortexCol = mix(vec3(1.36, 0.30, 0.12), vec3(0.48, 0.78, 1.00), uForcedMode);
          vec3 col = mix(laminarCol, shearCol, clamp(crowd * 0.80, 0.0, 1.0));
          float tintMix = clamp(vEng * mix(uCoupling * 0.70 + uBuckle * 0.26, 0.48, uForcedMode), 0.0, 0.82);
          col = mix(col, vortexCol, tintMix);

          float intensity = core * wispy * startFade * endFade * yBound * tlSoft * reachMask * upstreamBoost * weight * slitLit;
          intensity *= (0.22 + 0.15 * crowd + 0.24 * vEng) * (0.48 + 0.52 * uCollimOpen);
          o = vec4(stageFog(col, vWorld) * intensity, intensity);
        `,
      },
      {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }
    );
    const filamentsMesh = new THREE.Mesh(filamentsGeo, filamentsMat);
    filamentsMesh.userData.noShadow = true;
    filamentsMesh.userData.customDepth = true;
    filamentsMesh.renderOrder = 3;
    stage.add(filamentsMesh);

    // 3 continuous SDF-masked backlit wispy vapor-curtain sheets layering silky depth between filaments
    const curtainGeo = trackGeo(new THREE.PlaneGeometry(12.6, 5.6, 1, 1));
    const curtainMat = stage.material(
      {
        extraFrag: GLSL_MATH + AIRFLOW_FN_GLSL,
        uniforms: sharedFlowUniforms,
        shade: `
          vec2 wp2 = vWorld.xy;
          float zPl = vWorld.z;
          float reach = 1.0 - smoothstep(uStreamReach - 1.4, uStreamReach, wp2.x);
          if (reach < 0.002) discard;

          float uz = clamp((zPl - (${SPEC_Z0.toFixed(3)})) / (${SPEC_LEN.toFixed(3)}), 0.0, 1.0);
          float phi = uTwistBase + uTwistSpan * pow(max(uz, 1e-4), 1.18);
          // Crisp mask excluding vapor bleed directly over the solid steel H cross-section cut
          float dBody = sdRotatedH(wp2, phi);
          float bodyMask = smoothstep(0.01, 0.16, dBody);
          if (bodyMask < 0.002) discard;

          float approach = smoothstep(-2.4, -0.7, wp2.x);
          float turbStr = (0.14 * uSep + 0.88 * uCoupling + 0.50 * uBuckle) * (1.0 - uForcedMode * 0.62);
          float freqY = mix(4.4, 3.6, approach * turbStr);
          vec2 adv = vec2(wp2.x * 0.68 - uFlowT * mix(1.45, 3.6, uForcedMode), wp2.y * 0.82 + zPl * 0.41);
          float warp = mWarpFbm(adv, 1.45 * approach * turbStr);
          float streaks = 0.5 + 0.5 * sin(wp2.y * freqY * 3.14159 + (warp - 0.5) * mix(0.32, 11.5, approach * turbStr));
          float silk = pow(max(streaks, 1e-4), mix(1.65, 1.24, approach * turbStr));
          float billow = smoothstep(0.24, 0.80, mFbm2(adv * 1.40 + vec2(warp * 1.55), 4));

          float maskX = smoothstep(${NOZZLE_TIP_X.toFixed(3)}, -4.15, wp2.x) * (1.0 - smoothstep(3.4, 6.4, wp2.x));
          float maskY = exp(-pow(max(abs(wp2.y), 1e-4) / mix(1.68, 2.02, approach), 3.0));
          // Keep top-left typography corner clean & atmospheric
          float tlClear = 1.0 - 0.90 * smoothstep(-1.0, -4.4, wp2.x) * smoothstep(1.15, 2.45, wp2.y);

          float driveSide = clamp(
            smoothstep(-0.8, 2.3, wp2.x) * smoothstep(-0.4, 1.65, wp2.y * uOmegaDir)
            + smoothstep(0.8, -2.3, wp2.x) * smoothstep(-0.4, 1.65, -wp2.y * uOmegaDir) * 0.65,
            0.0,
            1.0
          );
          float wakeBoost = approach * (0.34 + 1.02 * billow) * turbStr;
          float density = (silk * 0.094 + wakeBoost * (0.048 + 0.068 * silk)) * maskX * maskY * bodyMask * reach * tlClear;
          density *= (0.45 + 0.55 * uCollimOpen);

          vec3 cCool = vec3(0.58, 0.73, 0.89);
          vec3 cWarm = mix(vec3(1.18, 0.28, 0.11), vec3(0.38, 0.72, 0.98), uForcedMode);
          vec3 col = mix(cCool, cWarm, clamp(driveSide * approach * (uCoupling * 0.72 + uBuckle * 0.28), 0.0, 0.80));
          o = vec4(col * density, density);
        `,
      },
      {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }
    );
    for (const cz of [1.26, -0.18, -1.62]) {
      const m = new THREE.Mesh(curtainGeo, curtainMat);
      m.position.set(1.25, 0.05, cz);
      m.userData.noShadow = true;
      m.userData.customDepth = true;
      m.renderOrder = 2;
      stage.add(m);
    }

    // ── 6. Sculpted 3D In-Phase Aerodynamic Torque-Feed Crescent Arcs (single crisp front pair)
    const torqueGroupFront = new THREE.Group();
    const torqueArcGeo = trackGeo(buildTorqueArcGeo(2.41, 0.64, 48));
    const makeTorqueMat = (opacityScale) =>
      stage.material(
        {
          uniforms: { uTorqueAlpha, uTorquePulse, uTorqueFlip, uForcedMode, uFlowT },
          displace: `
            pos.y *= uTorqueFlip;
          `,
          shade: `
            float along = vUv.x;
            float across = abs(vUv.y * 2.0 - 1.0);
            float edge = smoothstep(1.0, 0.76, across);
            float spine = smoothstep(0.62, 0.0, across);
            float tailFade = smoothstep(0.0, 0.28, along);
            // Smooth forward-marching kinetic flux pulse traveling from crescent tail into arrowhead tip
            float wave = 0.84 + 0.28 * sin(along * 12.566 - uFlowT * 6.4);
            float headBoost = smoothstep(0.68, 0.88, along);
            // Deep saturated editorial vermilion in NormalBlending so arrows stay crisp over bright mirror & smoke
            vec3 inPhaseEdge = vec3(0.76, 0.14, 0.055);
            vec3 inPhaseCore = vec3(1.18, 0.30, 0.11);
            vec3 outPhaseEdge = vec3(0.20, 0.46, 0.72);
            vec3 outPhaseCore = vec3(0.48, 0.80, 1.05);
            vec3 col = mix(
              mix(inPhaseEdge, inPhaseCore, spine * 0.75 + headBoost * 0.25),
              mix(outPhaseEdge, outPhaseCore, spine * 0.75 + headBoost * 0.25),
              uForcedMode
            ) * wave;
            float a = edge * tailFade * (0.76 + 0.24 * uTorquePulse) * uTorqueAlpha * ${(opacityScale).toFixed(3)};
            if (a < 0.002) discard;
            o = vec4(col, clamp(a, 0.0, 0.94));
          `,
        },
        {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.NormalBlending,
        }
      );

    const torqueMatF = makeTorqueMat(0.92);
    {
      const aR = new THREE.Mesh(torqueArcGeo, torqueMatF);
      const aL = new THREE.Mesh(torqueArcGeo, torqueMatF);
      aL.rotation.z = Math.PI;
      aR.userData.noShadow = aL.userData.noShadow = true;
      aR.userData.customDepth = aL.userData.customDepth = true;
      aR.renderOrder = aL.renderOrder = 4;
      torqueGroupFront.add(aR, aL);
      torqueGroupFront.position.set(0, 0, SPEC_Z1 + 0.035);
      stage.add(torqueGroupFront);
    }

    // ── 7. Structural Yield Micro-Flecks (restrained atmospheric motes near buckled trailing crest in Beat 3)
    const fleckGeo = trackGeo(new THREE.OctahedronGeometry(0.0115, 0));
    const fleckMat = stage.material(
      {
        instanced: true,
        attributes: "in vec4 aInstA; in vec4 aInstB;",
        varyings: "out float vLife; out float vSeed;",
        extraVert: DEFORM_FN_GLSL,
        uniforms: { uTwistBase, uTwistSpan, uBuckle, uFleckBurst, uFlowT, uForcedMode },
        displace: `
          float activeF = clamp((uFleckBurst - aInstA.w * 0.45) / 0.55, 0.0, 1.0) * (1.0 - uForcedMode);
          float cycle = fract(activeF * 0.85 + uFlowT * 0.14 * aInstB.x);
          float travel = activeF > 0.01 ? mix(activeF, cycle, smoothstep(0.65, 1.0, activeF)) : 0.0;
          vec3 origin = vec3(aInstA.xyz);
          vec3 dummyN = vec3(0.0, 1.0, 0.0);
          applyFlutterDeform(origin, dummyN);
          // Carry subdued mill-scale motes softly within the near leeward wake
          vec3 drift = vec3(
            travel * (0.95 + aInstB.y * 1.75),
            travel * aInstB.z * 0.95 - travel * travel * 0.32 + sin(travel * 8.0 + aInstB.w) * 0.14 * travel,
            cos(travel * 6.5 + aInstB.w) * 0.22 * travel
          );
          float spin = travel * 12.0 + aInstB.w;
          float cs = cos(spin), sn = sin(spin);
          vec3 lp = pos * (0.38 + aInstB.x * 0.48) * vec3(1.35, 0.38, 0.70);
          lp.xy = vec2(lp.x * cs - lp.y * sn, lp.x * sn + lp.y * cs);
          pos = origin + drift + lp;
          vLife = activeF * smoothstep(0.0, 0.10, travel) * (1.0 - smoothstep(0.48, 1.0, travel));
          vSeed = aInstB.y;
        `,
        shade: `
          if (vLife < 0.01) discard;
          vec3 col = mix(vec3(0.62, 0.42, 0.34), vec3(0.76, 0.82, 0.90), vSeed);
          o = vec4(col * vLife * 0.38, vLife * 0.45);
        `,
      },
      {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }
    );
    const fleckField = createInstancedField(
      fleckGeo,
      fleckMat,
      20,
      (i, c, api) => {
        const top = i % 2 === 0 ? 1 : -1;
        api
          .attr("aInstA", c, 2.10, top * (HALF_H - 0.03), lerp(-0.35, 0.95, rng()), rng())
          .attr("aInstB", c, 0.5 + rng() * 0.85, rng(), (rng() - 0.46), rng() * TAU);
      },
      { extraAttrs: { aInstA: 4, aInstB: 4 }, castShadow: false, receiveShadow: false }
    );
    fleckField.userData.noShadow = true;
    fleckField.userData.customDepth = true;
    stage.add(fleckField);

    // ── 8. Overhead Shadow-Occluded Volumetric Optical Light Sheet + Airborne Tracer Dust ─
    const vol = stage.volumetrics({
      mode: "directional",
      boundsMin: [-5.6, FLOOR_Y, -3.2],
      boundsMax: [6.4, CEIL_Y + 0.05, 2.3],
      steps: 18,
      density: 0.030,
      noiseScale: 0.72,
      noiseSpeed: 0.14,
      color: 0xdde8f6,
      colorMixSun: 0.56,
      phasePower: 2.0,
      phaseFloor: 0.52,
      shadowTest: true,
      scale: 0.5,
      fade: 0.85,
      blurRadius: 1.35,
      maskGLSL: `
        float volMask(vec3 p, vec3 L) {
          float mx = smoothstep(-5.6, -4.4, p.x) * (1.0 - smoothstep(4.6, 6.3, p.x));
          float vzNorm = (p.z + 0.35) / 1.95;
          float mz = exp(-vzNorm * vzNorm);
          float my = smoothstep(${FLOOR_Y.toFixed(3)}, ${(FLOOR_Y + 0.55).toFixed(3)}, p.y);
          return mx * mz * (0.45 + 0.55 * my);
        }
      `,
    });

    const dust = stage.dust({
      count: 300,
      bounds: [13.4, 5.4, 4.6],
      center: [0.4, 0.25, -0.35],
      size: 0.030,
      color: 0xe6effa,
      opacity: 0.38,
      drift: 0.30,
      seed: 1940,
      goboLit: true,
      shadowTest: true,
      shadowFloor: 0.04,
      cocStrength: 3.4,
      maxPointPx: 14,
      energyBoost: 1.72,
    });

    // ── 9. Declarative 4-Beat Cinema Camera Director ──────────────────────────────────────
    const director = stage.director(
      [
        // B0: Wide calm establishing optical chamber framing full 1:350 horizontal elevation strip
        { beat: 0, at: 0.0, pos: [0.0, 0.52, 15.1], target: [0.0, 0.12, -0.25], fov: 36.0, roll: 0.0, ease: ease.out3 },
        { beat: 0, at: 2.0, pos: [0.18, 0.26, 13.85], target: [0.04, 0.06, -0.25], fov: 35.0, roll: 0.0, ease: ease.io3 },
        // B1: Tight architectural macro punch-in onto blunt 8-ft windward solid plate girder wall
        { beat: 1, at: 1.4, pos: [-0.72, 0.24, 9.65], target: [-0.22, -0.02, -0.15], fov: 33.0, roll: 0.0, ease: ease.io3 },
        // B2: Starboard-front 3/4 tracking negative aerodynamic damping & torque-feed crescents
        { beat: 2, at: 2.8, pos: [0.96, -0.08, 10.85], target: [0.16, -0.18, -0.22], fov: 34.0, roll: -0.014, ease: ease.io3 },
        // B3: Commanding slightly-low dramatic diagonal framing buckled helical flutter climax
        // with clean dark optical breathing room separating the lower torque crescent from the energy strip
        { beat: 3, at: 3.1, pos: [1.42, -0.34, 11.65], target: [0.22, -0.34, -0.24], fov: 34.5, roll: -0.028, ease: ease.out3 },
      ],
      {
        beats: s04Flutter.beats,
        spline: true,
        hand: { ampX: 0.024, ampY: 0.015, ampRot: 0.0007, speed: 0.42 },
      }
    );

    // ── 10. 2D Editorial Overlay: Seamless Corner Scrims, Energy Trace Shader & Typography ─
    const ov = ctx.overlay();

    // Feather-soft edge vignette behind top-left headline & bottom baseline row (zero hard boxes)
    const scrim = makeOverlayShaderQuad(
      `void main() {
        vec2 tl = (vUv - vec2(0.0, 0.0)) * vec2(1.40, 2.55);
        float topLeft = exp(-dot(tl, tl) * 1.32) * 0.64;
        vec2 bl = (vUv - vec2(0.095, 0.875)) * vec2(3.4, 6.8);
        float botLeft = exp(-dot(bl, bl) * 1.15) * 0.72;
        float botBand = smoothstep(0.74, 0.98, vUv.y) * 0.76;
        float a = clamp(max(topLeft, max(botLeft, botBand)), 0.0, 0.82);
        vec3 col = vec3(0.012, 0.018, 0.028);
        o = vec4(col * a, a);
      }`,
      {},
      1
    );
    scrim.set(0, 0, 1920, 1080);
    ov.add(scrim.mesh);

    // Qualitative modeled energy-per-cycle trace strip (no card box, razor anti-aliased hairline only)
    const uEnergyAlpha = { value: 0 };
    const uEnergyProg = { value: 0 };
    const energyStrip = makeOverlayShaderQuad(
      `uniform float uEnergyAlpha, uEnergyProg, uForcedMode, uFlowT;
       float evalCurve(float x) {
         // Flutter: steady upward ratcheting positive energy injection per torsional cycle
         float env = pow(max(clamp(x, 0.0, 1.0), 1e-4), 1.48) * 0.82 * step(0.001, x);
         float pump = (0.5 - 0.5 * cos(x * 3.14159 * 8.0)) * 0.12 * smoothstep(0.0, 0.22, x);
         float flut = clamp(env + pump, 0.0, 0.94);
         // Modeled ~1 Hz forced comparison: tiny zero-mean ripple canceling out every half-cycle
         float forc = sin(x * 3.14159 * 26.0 - uFlowT * 7.5) * 0.06;
         return mix(flut, forc, uForcedMode);
       }
       void main() {
         if (uEnergyAlpha < 0.002) discard;
         float w = 800.0;
         float h = 68.0;
         vec2 px = vec2(vUv.x * w, (1.0 - vUv.y) * h);
         float baseY = 10.0;
         float spanY = 52.0;

         // Crisp 1px horizontal 0-energy datum hairline + 8 delicate cycle graduation ticks
         float datum = smoothstep(1.3, 0.25, abs(px.y - baseY)) * 0.52;
         float tickX = abs(fract(vUv.x * 8.0 + 0.5) - 0.5) * (w / 8.0);
         float ticks = smoothstep(1.1, 0.2, tickX) * smoothstep(5.0, 1.5, abs(px.y - baseY)) * 0.48;

         // Active drawn curve segment up to uEnergyProg
         float drawn = smoothstep(uEnergyProg + 0.006, uEnergyProg - 0.004, vUv.x);
         float cy = baseY + evalCurve(vUv.x) * spanY;
         float cyNext = baseY + evalCurve(min(1.0, vUv.x + 1.5 / w)) * spanY;
         float slope = (cyNext - cy) / 1.5;
         float dist = abs(px.y - cy) / sqrt(1.0 + slope * slope);
         float stroke = smoothstep(2.55, 0.55, dist) * drawn;

         // Rich soft translucent positive-energy fill between datum and climbing flutter curve
         float above = step(baseY, px.y) * step(px.y, cy) * drawn;
         float below = step(cy, px.y) * step(px.y, baseY) * drawn;
         float grad = clamp((px.y - baseY) / max(cy - baseY, 1.0), 0.0, 1.0);
         float fill = (above * (0.08 + 0.30 * grad) + below * 0.12);

         // Bright pinprick live bead marking current cycle amplitude
         vec2 tip = vec2(uEnergyProg * w, baseY + evalCurve(uEnergyProg) * spanY);
         float dTip = length(px - tip);
         float dotCore = smoothstep(4.6, 1.6, dTip);
         float dotRing = smoothstep(1.6, 0.3, abs(dTip - 8.5)) * (1.0 - uForcedMode) * smoothstep(0.86, 0.98, uEnergyProg);

         vec3 baseInk = vec3(0.78, 0.83, 0.89);
         vec3 curveCol = mix(vec3(0.95, 0.34, 0.19), vec3(0.50, 0.78, 0.98), uForcedMode);
         vec3 col = baseInk * (datum + ticks) + curveCol * (fill + stroke * 1.12 + dotRing * 0.92) + mix(curveCol, vec3(1.0, 0.96, 0.92), 0.72) * dotCore;
         float a = clamp(max(max(datum, ticks), max(fill, max(stroke, max(dotCore, dotRing)))), 0.0, 1.0) * uEnergyAlpha;
         o = vec4(col * uEnergyAlpha, a);
       }`,
      { uEnergyAlpha, uEnergyProg, uForcedMode, uFlowT },
      3
    );
    energyStrip.set(560, 890, 800, 68);
    ov.add(energyStrip.mesh);

    // Delicate 2px underline indicator for the active interactive probe mode (zero box plaque)
    const modeRule = new ctx.Rect({ x: 1506, y: 970, w: 80, h: 2.5, color: "#ee5a3c", order: 6 });
    const modeDivider = new ctx.Rect({ x: 1605, y: 947, w: 1.5, h: 16, color: "#687584", order: 6 });
    ov.add(modeRule, modeDivider);

    // Literal GPU text blocks (all >= 20px, Newsreader serif display + Geist body + GeistMono ticks)
    const tB0Kicker = ctx.text("Instead, steady wind turned self-excited", {
      x: 115,
      y: 94,
      size: 24,
      font: "serifIt",
      color: "#ef7454",
      tracking: 0.006,
      leading: 1.1,
    });
    const tB0Head = ctx.text("1:350", {
      x: 112,
      y: 124,
      size: 80,
      font: "serif",
      color: "#f4efe6",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB0Sub = ctx.text("Depth-to-span ratio · 2,800 ft (853 m) · 39 ft 2-lane · 5,000 ft total", {
      x: 116,
      y: 212,
      size: 22,
      font: "text",
      color: "#dce3ea",
      tracking: 0.004,
      leading: 1.2,
    });

    const tB1Head = ctx.text("8-ft solid H", {
      x: 112,
      y: 104,
      size: 78,
      font: "serif",
      color: "#f4efe6",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB1Sub = ctx.text("Blunt plate girders · steady ~42 mph wind", {
      x: 115,
      y: 192,
      size: 25,
      font: "text",
      color: "#d8dfe6",
      tracking: 0.005,
      leading: 1.2,
    });

    const tB2Kicker = ctx.text("Self-excited aeroelastic feedback", {
      x: 115,
      y: 94,
      size: 24,
      font: "serifIt",
      color: "#ef7454",
      tracking: 0.006,
      leading: 1.1,
    });
    const tB2Head = ctx.text("Negative damping", {
      x: 112,
      y: 124,
      size: 74,
      font: "serif",
      color: "#f4efe6",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB2Sub = ctx.text("Twist shifts steady wind to add energy in phase", {
      x: 115,
      y: 208,
      size: 24,
      font: "text",
      color: "#dce3ea",
      tracking: 0.004,
      leading: 1.2,
    });

    // Beat 3 final hold prose count: 16 ("Torsional flutter") + 15 ("Buckling failure")
    // + 20 ("Modeled / illustrative") + 7 ("+ ENERGY") + 6 ("STEADY") = 64 non-space chars (<= 65)
    const tB3Head = ctx.text("Torsional flutter", {
      x: 112,
      y: 102,
      size: 82,
      font: "serif",
      color: "#f4efe6",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB3Sub = ctx.text("Buckling failure", {
      x: 116,
      y: 194,
      size: 25,
      font: "text",
      color: "#dce3ea",
      tracking: 0.005,
      leading: 1.2,
    });

    const tModel = ctx.text("Modeled / illustrative", {
      x: 112,
      y: 944,
      size: 20,
      font: "mono",
      color: "#ccd5de",
      tracking: 0.04,
      leading: 1.0,
    });

    // Short numeric/unit flow direction ticks seated cleanly inside the darkened bottom-left bedplate pocket
    const tFlowSteady = ctx.text("~42 mph →", {
      x: 112,
      y: 888,
      size: 20,
      font: "monoMed",
      color: "#f4f7fb",
      tracking: 0.04,
      leading: 1.0,
    });
    const tFlowForced = ctx.text("~1 Hz ⇅", {
      x: 112,
      y: 888,
      size: 20,
      font: "monoMed",
      color: "#b4d8f5",
      tracking: 0.04,
      leading: 1.0,
    });
    const tEnergyPos = ctx.text("+ ENERGY", {
      x: 560,
      y: 862,
      size: 20,
      font: "monoMed",
      color: "#f46b4c",
      tracking: 0.05,
      leading: 1.0,
    });
    const tZero = ctx.text("0", {
      x: 534,
      y: 938,
      size: 20,
      font: "mono",
      color: "#cbd4dd",
      leading: 1.0,
    });
    const tFreqTwist = ctx.text("0.2 Hz", {
      x: 1360,
      y: 862,
      size: 20,
      font: "mono",
      color: "#e0e7ee",
      align: "right",
      tracking: 0.04,
      leading: 1.0,
    });
    const tModeSteady = ctx.text("STEADY", {
      x: 1506,
      y: 944,
      size: 20,
      font: "monoMed",
      color: "#f4efe6",
      tracking: 0.06,
      leading: 1.0,
    });
    const tModeForced = ctx.text("~1 HZ", {
      x: 1626,
      y: 944,
      size: 20,
      font: "mono",
      color: "#bac5d0",
      tracking: 0.06,
      leading: 1.0,
    });

    ov.add(
      tB0Kicker, tB0Head, tB0Sub,
      tB1Head, tB1Sub,
      tB2Kicker, tB2Head, tB2Sub,
      tB3Head, tB3Sub,
      tModel,
      tFlowSteady, tFlowForced,
      tEnergyPos, tZero, tFreqTwist,
      tModeSteady, tModeForced
    );

    const allTexts = [
      tB0Kicker, tB0Head, tB0Sub,
      tB1Head, tB1Sub,
      tB2Kicker, tB2Head, tB2Sub,
      tB3Head, tB3Sub,
      tModel,
      tFlowSteady, tFlowForced,
      tEnergyPos, tZero, tFreqTwist,
      tModeSteady, tModeForced,
    ];

    // Interactive probe state (always resets to steady-wind flutter for deterministic playback)
    let forcedTarget = 0;
    let forcedMix = 0;
    let nudgeImpulse = 0;
    let nudgeTime = 0;
    let yieldSfxFired = false;

    const rimCool = [0.56, 0.78, 0.98];
    const rimWarm = [0.92, 0.47, 0.29];
    const rimForced = [0.46, 0.74, 0.98];
    const activeHex = hexToRgb("#f4efe6");
    const idleHex = hexToRgb("#b8c4d0");

    const showHeadlinePair = (head, sub, pIn, pOut, gate = 1) => {
      const aIn = clamp(pIn);
      const aOut = clamp(pOut);
      head.alpha = gate;
      sub.alpha = gate;
      head.show(aIn, { q: aOut, style: "rise", by: "word", stagger: 0.28, easeIn: ease.out4, easeOut: ease.in3 });
      sub.show(smoothRange(0.18, 0.88, aIn), {
        q: smoothRange(0.0, 0.72, aOut),
        style: "fade",
        by: "word",
        stagger: 0.18,
        easeIn: ease.out3,
        easeOut: ease.in3,
      });
    };

    const setSimpleText = (blk, alpha, rgb = null) => {
      blk.alpha = clamp(alpha);
      if (blk.alpha <= 0.004) {
        blk.mesh.visible = false;
        return;
      }
      blk.mesh.visible = true;
      if (rgb) {
        blk.animate((_g, out) => {
          out.r = rgb[0];
          out.g = rgb[1];
          out.b = rgb[2];
          out.alpha = 1;
        });
      }
    };

    return {
      enter() {
        forcedTarget = 0;
        forcedMix = 0;
        nudgeImpulse = 0;
        nudgeTime = 0;
        yieldSfxFired = false;
      },

      update(s) {
        const dt = clamp(s.dt || 0.016, 0, 0.05);
        forcedMix = lerp(forcedMix, forcedTarget, damp(7.5, dt));
        if (nudgeImpulse > 0.001) {
          nudgeTime += dt;
          nudgeImpulse *= Math.exp(-1.15 * dt);
        }

        const p0 = s.p[0];
        const p1 = s.p[1];
        const p2 = s.p[2];
        const p3 = s.p[3];

        const e0 = ease.io3(p0);
        const e1 = ease.io3(p1);
        const e2 = ease.io3(p2);
        const e3 = ease.out3(p3);

        // Optical condenser collimator opens smoothly on scene entry; laminar smoke jets sweep left -> right
        uCollimOpen.value = lerp(0.30, 1.0, ease.out3(clamp(p0 * 1.15 + p1 * 0.5)));
        uStreamReach.value = lerp(-2.6, 8.8, ease.out2(clamp(p0 * 1.12 + p1 * 0.8)));
        uFlowT.value = s.t * 1.18 + p0 * 1.8 + p1 * 1.2 + p2 * 2.1 + p3 * 1.8;

        // Retract the exact 1:350 horizontal elevation strip cleanly overhead as Beat 1 zooms into the H-girder
        const stripDrop = lerp(2.65, 1.04, ease.out4(clamp(p0 * 1.25)));
        const stripExit = ease.in3(clamp(p1 * 1.55));
        stripGroup.position.set(0, lerp(stripDrop, 4.45, stripExit), 2.38);
        stripGroup.visible = stripExit < 0.99;
        uStripAlpha.value = (1 - stripExit) * clamp(p0 * 2.5);

        // Aeroelastic coupling & irreversible structural flange buckling ramp
        const sepVal = clamp(0.18 * e0 + 0.86 * e1, 0, 1);
        const coupVal = clamp(0.08 * e1 + 0.92 * e2, 0, 1);
        const buckleRaw = smoothRange(0.42, 0.94, p3);
        const buckleVal = ease.io3(buckleRaw) * (1 - forcedMix);
        uSep.value = sepVal;
        uCoupling.value = coupVal;
        uBuckle.value = buckleVal;
        uForcedMode.value = forcedMix;
        uFleckBurst.value = smoothRange(0.46, 1.0, p3);

        // Deterministic torsional flutter response (authentic 0.2 Hz oscillation in Beat 2,
        // escalating into an arrested high-strain dramatic buckled culmination on Beat 3's hold:
        // leading left windward edge down, trailing right leeward edge up for baroque diagonal framing!)
        const omega02 = TAU * 0.2;
        // Phase-align the 0.2 Hz Beat 2 oscillation so B2 hold catches the rising CCW stroke
        // (left edge down, right edge up, with both torque arrows forming a true CCW couple matching B3)
        const phaseB2 = s.t * omega02 + p2 * 0.04;
        const freeB1 = 0.075 * e1 * Math.sin(s.t * 1.35 + 0.8);
        const freeB2 = 0.36 * e2 * Math.sin(phaseB2);
        const dFreeB2 = 0.36 * e2 * omega02 * Math.cos(phaseB2);

        // Beat 3 surges smoothly across an overload swing and holds at +0.49 rad with tense slow strain heave
        const swingB3 = Math.sin(p3 * Math.PI * 1.5) * 0.54 * (1 - smoothRange(0.62, 0.96, p3));
        const holdB3 = 0.49 * smoothRange(0.50, 0.92, p3) + 0.036 * Math.sin(s.t * 1.26) * smoothRange(0.75, 1.0, p3);
        const thetaFlutter = lerp(freeB1 + freeB2, swingB3 + holdB3, e3) + nudgeImpulse * Math.sin(nudgeTime * 2.6) * 0.22;

        // Instantaneous angular-velocity direction locking sculpted torque arrows strictly IN phase
        const rawVel = lerp(dFreeB2, 0.95, smoothRange(0.35, 0.85, p3));
        const omegaSign = rawVel >= 0 ? 1 : -1;
        const omegaSpeed = clamp(Math.abs(rawVel) / 0.45, 0.32, 1.0);

        // Optional ~1 Hz external forced mode: tiny rapid out-of-sync jitter (~5x faster than 0.2 Hz)
        const thetaForced = 0.048 * Math.sin(s.t * TAU * 1.0);
        const forceDirForced = Math.sin(s.t * TAU * 1.0 + 1.85) >= 0 ? 1 : -1;

        const twistTotal = lerp(thetaFlutter, thetaForced, forcedMix);
        uTwistBase.value = twistTotal * 0.22;
        uTwistSpan.value = twistTotal * 0.88;
        uOmegaDir.value = lerp(omegaSign, 0.25 * forceDirForced, forcedMix);

        // Sync sculpted front torque-feed crescent arcs with front machined H cut-face rotation
        const frontPhi = uTwistBase.value + uTwistSpan.value;
        torqueGroupFront.rotation.z = frontPhi;
        uTorqueAlpha.value = smoothRange(0.16, 0.65, p2) * lerp(1.0, 0.46, forcedMix);
        uTorquePulse.value = lerp(omegaSpeed, 0.5, forcedMix);
        uTorqueFlip.value = forcedMix > 0.5 ? forceDirForced : omegaSign;

        // Dramatic lighting temperature progression: icy slate-silver calm -> charged vermilion-amber chiaroscuro
        const warmth = clamp(e2 * 0.58 + e3 * 0.42, 0, 1) * (1 - forcedMix);
        uWarmth.value = warmth;
        const rimBase = [
          lerp(rimCool[0], rimWarm[0], warmth),
          lerp(rimCool[1], rimWarm[1], warmth),
          lerp(rimCool[2], rimWarm[2], warmth),
        ];
        stage.setLight({
          intensity: lerp(2.65, 3.65, clamp(e1 * 0.35 + e2 * 0.3 + e3 * 0.35)) * lerp(1.0, 0.88, forcedMix),
          rim: [
            lerp(rimBase[0], rimForced[0], forcedMix),
            lerp(rimBase[1], rimForced[1], forcedMix),
            lerp(rimBase[2], rimForced[2], forcedMix),
          ],
          bounceColor: [
            lerp(0.22, 0.44, warmth * 0.85),
            lerp(0.28, 0.20, warmth * 0.65),
            lerp(0.38, 0.17, warmth * 0.65),
          ],
          bounceStrength: lerp(0.22, 0.34, warmth),
        });
        vol.set({
          density: lerp(0.016, 0.025, clamp(e0 * 0.4 + e2 * 0.35 + e3 * 0.25)),
          fade: lerp(0.48, 0.86, uCollimOpen.value),
        });
        dust.setOpacity(lerp(0.20, 0.36, uCollimOpen.value));

        // Update cinema camera rig + restrained tactile structural shudder right as flanges yield
        const yieldShake =
          forcedMix < 0.3 && p3 > 0.42 && p3 < 0.88
            ? cameraShake(s.at(3), 1.52, { ampX: 0.042, ampY: 0.032, ampRot: 0.0038, freq: 18, decay: 2.9 })
            : { x: 0, y: 0, rot: 0 };
        const mx = (s.mouse?.x || 0) * 0.16;
        const my = (s.mouse?.y || 0) * 0.09;
        director.update(s, {
          shake: yieldShake,
          offsetPos: [mx, my, 0],
          offsetTarget: [mx * 0.22, my * 0.18, 0],
        });

        // Stagger overlay HUD fade cleanly outside axis-cut & shutter-daylight-lift midpoints (zero frozen/clashing chrome)
        const ioFade = smoothRange(0.64, 0.92, s.enter ?? 1) * (1.0 - smoothRange(0.05, 0.30, s.exit || 0));

        // ── Editorial Typography Choreography (strict single active headline/sub pair per beat)
        tB0Kicker.alpha = ioFade;
        tB0Kicker.show(smoothRange(0.0, 0.58, p0), { q: smoothRange(0.0, 0.38, p1), style: "fade", by: "word", stagger: 0.14, easeIn: ease.out3, easeOut: ease.in3 });
        showHeadlinePair(tB0Head, tB0Sub, smoothRange(0.0, 0.62, p0), smoothRange(0.0, 0.42, p1), ioFade);
        showHeadlinePair(tB1Head, tB1Sub, smoothRange(0.28, 0.88, p1), smoothRange(0.0, 0.42, p2), ioFade);
        tB2Kicker.alpha = ioFade;
        tB2Kicker.show(smoothRange(0.14, 0.68, p2), { q: smoothRange(0.0, 0.38, p3), style: "fade", by: "word", stagger: 0.14, easeIn: ease.out3, easeOut: ease.in3 });
        showHeadlinePair(tB2Head, tB2Sub, smoothRange(0.26, 0.82, p2), smoothRange(0.0, 0.42, p3), ioFade);
        showHeadlinePair(tB3Head, tB3Sub, smoothRange(0.28, 0.82, p3), 0, ioFade);

        const modelIn = smoothRange(0.12, 0.72, p0);
        setSimpleText(tModel, modelIn * 0.88 * ioFade);

        const flowIn = smoothRange(0.32, 0.88, p0);
        const flowOutB3 = smoothRange(0.0, 0.38, p3);
        setSimpleText(tFlowSteady, flowIn * (1 - flowOutB3) * (1 - forcedMix) * 0.95 * ioFade);
        setSimpleText(tFlowForced, flowIn * forcedMix * 0.95 * ioFade);

        const energyIn = smoothRange(0.18, 0.74, p2) * ioFade;
        uEnergyAlpha.value = energyIn;
        uEnergyProg.value = clamp(0.10 + 0.50 * e2 + 0.38 * ease.out3(clamp(p3 * 1.1)), 0.05, 0.98);
        setSimpleText(tEnergyPos, energyIn * (1 - forcedMix) * 0.94);
        setSimpleText(tZero, energyIn * 0.82);
        setSimpleText(tFreqTwist, energyIn * (1 - forcedMix) * 0.88);

        // Minimal hairline interactive mode toggle becomes visible once flutter coupling arrives (Beats 2-3)
        const toggleVis = smoothRange(0.38, 0.92, p2) * ioFade;
        setSimpleText(tModeSteady, toggleVis * lerp(0.96, 0.66, forcedMix), forcedMix < 0.5 ? activeHex : idleHex);
        setSimpleText(tModeForced, toggleVis * lerp(0.68, 0.96, forcedMix), forcedMix >= 0.5 ? activeHex : idleHex);
        modeDivider.alpha(toggleVis * 0.52);
        modeRule
          .set(lerp(1506, 1626, forcedMix), 970, lerp(79, 64, forcedMix), 2.5)
          .color(forcedMix < 0.5 ? "#ee5a3c" : "#6eaee0")
          .alpha(toggleVis * 0.96);

        // Reactive steady wind-tunnel airflow, chamber hum & escalating aeroelastic tension
        if (!s.isPreview && ctx.audio) {
          const flutterTension = clamp(0.14 * e0 + 0.20 * e1 + 0.34 * e2 + 0.30 * e3, 0, 0.94);
          ctx.audio.param("wind", lerp(0.34, 0.52, clamp(e0 + e1 * 0.5)));
          ctx.audio.param("water", 0.0);
          ctx.audio.param("hum", lerp(0.26, 0.58, clamp(e1 * 0.5 + e2 * 0.5)));
          ctx.audio.param("tension", lerp(flutterTension, 0.18, forcedMix));
          if (p3 > 0.44 && forcedMix < 0.35 && !yieldSfxFired) {
            yieldSfxFired = true;
            ctx.sfx("sub", { gain: 0.56 });
          } else if (p3 < 0.15) {
            yieldSfxFired = false;
          }
        }

        // Sync volumetric & dust shader time explicitly
        stage.sharedUniforms.uTime.value = s.t;
      },

      render(out, s) {
        stage.cameraBasis(stage.cam, bgPass.u);
        stage.updateShadow({ onCustomDepth: drawCustomDepth });
        refl.render([floorMesh, stripBar, wireL, wireR, cleatL, cleatR, caliper], (targetRt, rCam) => {
          stage.cameraBasis(rCam, bgPass.u);
          bgPass.render(targetRt);
        });
        stage.cameraBasis(stage.cam, bgPass.u);

        stage.render(out, s, {
          bgPass,
          onCustomDepth: drawCustomDepth,
          post: {
            ao: 0.58,
            aoRadius: 1.05,
            aoBias: 0.055,
            aoContact: 0.62,
            exposure: 1.07,
            bloom: 0.20,
            threshold: 1.02,
            halation: 0.16,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.15,
            saturation: 1.08,
            vignette: 0.28,
            grain: 0.013,
            ca: 0.0006,
            time: s.t,
          },
        });
        ov.render(out);
      },

      pointer(kind, px, py, s) {
        if (kind !== "down" || (s?.beat ?? 0) < 2) return;
        // Hit targets matching the minimal bottom-right hairline mode switches (virtual 1920x1080)
        if (py >= 918 && py <= 986 && px >= 1480 && px <= 1604) {
          forcedTarget = 0;
          ctx.sfx("click", { gain: 0.35 });
          return;
        }
        if (py >= 918 && py <= 986 && px >= 1608 && px <= 1720) {
          forcedTarget = 1;
          ctx.sfx("click", { gain: 0.35 });
          return;
        }
        // Clicking the specimen zone triggers either a gentle illustrative pitch perturbation or mode toggle
        if (py >= 280 && py <= 820 && px >= 480 && px <= 1460) {
          nudgeImpulse = 1.0;
          nudgeTime = 0;
        }
      },

      resize() {
        stage.resize();
      },

      dispose() {
        tickTex.dispose();
        scrim.dispose();
        energyStrip.dispose();
        modeRule.dispose();
        modeDivider.dispose();
        bgPass.dispose();
        for (const t of allTexts) t.dispose?.();
        for (const d of disposables) d.dispose?.();
        stage.dispose();
      },
    };
  },
};
