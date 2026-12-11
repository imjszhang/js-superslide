/**
 * Scene 1 — Steady Wind, Broken Span
 * Medium: "world" (backlit wide coastal maritime expanse, Direction A — Corrected Textbook & Smoke Tunnel)
 *
 * Verified Layer 1A facts strictly preserved:
 * - Original Tacoma Narrows Bridge ("Galloping Gertie"), Puget Sound, Washington State
 * - Opened July 1, 1940 · Collapsed November 7, 1940 (just over four months later)
 * - Closed to traffic around 10:00 AM after shifting from vertical "galloping" into severe torsional twisting
 * - Main central span tore loose around 11:10 AM and plunged 190 feet into Puget Sound
 * - Steady wind of ~42 mph (commonly cited 40-42 mph) — NOT periodic wind gusts pulsing at its natural frequency
 * - Zero invented casualties, quotes, designer names, costs, rankings, tower heights, cable diameters,
 *   component slip triggers, twist angle degrees, or historical weather claims
 * - Clearly labeled Modeled / illustrative (0 CanvasTexture / createSurfaceTexture calls)
 */

import * as THREE from "three";
import {
  TAU,
  clamp,
  lerp,
  ease,
  smoothRange,
  cameraShake,
  GLSL_MATH,
  GLSL_MEDIUM,
  mergeGeometries,
  createInstancedField,
  createParametricSurface,
  computeCreaseAO,
  seededRandom,
} from "superslide";

const WATER_Y = 0.0;
const DECK_Y = 5.6; // Dramatic elevation showcasing the 190-ft drop above deep mirrored water
const TOWER_X = 20.5; // Main central span = 41.0 world units (keeps both towers framed in every beat)
const ANCHOR_X = 39.5; // Outer side spans terminate inside concrete cable anchorages
const TOWER_TOP = 14.8; // Graceful twin-shaft steel suspension proportions (no unverified height claimed)
const CABLE_Z = 1.06;
const DECK_W = 1.92;
const DECK_HALF_W = DECK_W * 0.5;
const GIRDER_H = 0.30;
const GAP_HALF_X = 10.4; // Severed central span drop section [-10.4, +10.4]
const SAG_INTACT = TOWER_TOP - (DECK_Y + 0.44);
const SAG_RECOIL = SAG_INTACT - 2.25; // Unloaded central cable rises authentically once dead load drops

/**
 * Push an oriented flat quad (p00 -> p10 -> p11, p00 -> p11 -> p01) into raw geometry arrays.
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
 * Push a flat triangle into raw geometry arrays.
 */
function pushTri(pos, nrm, uv, a, b, c, nx, ny, nz) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uv.push(a[0], a[1], b[0], b[1], c[0], c[1]);
}

/**
 * Build a chamfered beam oriented along the X span axis, subdivided uniformly in X
 * so vertex-shader vertical galloping and helical twisting stay crisp under glancing backlight.
 */
function makeBeamX(x0, x1, cy, cz, h, d, segX = 16, chamfer = 0.012, caps = true) {
  const hh = h * 0.5;
  const hd = d * 0.5;
  const c = Math.max(0.002, Math.min(chamfer, hh * 0.4, hd * 0.4));
  const y0 = cy - hh;
  const y1 = cy + hh;
  const z0 = cz - hd;
  const z1 = cz + hd;
  // CCW in YZ looking down +X: tangent (0, dy, dz) x (-1, 0, 0) = (0, -dz, dy)
  const ring = [
    [y1 - c, z0],
    [y1, z0 + c],
    [y1, z1 - c],
    [y1 - c, z1],
    [y0 + c, z1],
    [y0, z1 - c],
    [y0, z0 + c],
    [y0 + c, z0],
  ];
  const n = ring.length;
  const steps = Math.max(1, Math.floor(segX));
  const pos = [];
  const nrm = [];
  const uv = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dy = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dy, dz) || 1;
    const ny = dz / len;
    const nz = -dy / len;
    const u0 = i / n;
    const u1 = (i + 1) / n;
    for (let s = 0; s < steps; s++) {
      const f0 = s / steps;
      const f1 = (s + 1) / steps;
      const xa = lerp(x0, x1, f0);
      const xb = lerp(x0, x1, f1);
      pushQuad(
        pos, nrm, uv,
        [xa, a[0], a[1]],
        [xa, b[0], b[1]],
        [xb, b[0], b[1]],
        [xb, a[0], a[1]],
        0, ny, nz,
        f0, f1, u0, u1
      );
    }
  }
  if (caps) {
    const cr = [x1, cy, cz];
    const cl = [x0, cy, cz];
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      pushTri(pos, nrm, uv, cr, [x1, a[0], a[1]], [x1, b[0], b[1]], 1, 0, 0);
      pushTri(pos, nrm, uv, cl, [x0, b[0], b[1]], [x0, a[0], a[1]], -1, 0, 0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Convenience chamfered column/box centered at (cx, cy, cz) with dimensions (w, h, d).
 */
function makeBox(cx, cy, cz, w, h, d, chamfer = 0.018) {
  const geo = makeBeamX(cx - w * 0.5, cx + w * 0.5, cy, cz, h, d, 1, chamfer, true);
  return geo;
}

/**
 * Build a flat-shaded convex hexahedral steel plate with crisp untapered shear faces.
 * Front (-Z) corners: b0, b1, t1, t0; back (+Z) corners: B0, B1, T1, T0.
 */
function makeHexPlate(b0, b1, t1, t0, B0, B1, T1, T0) {
  const pos = [];
  const nrm = [];
  const uv = [];
  const face = (a, b, c, d) => {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    pushQuad(pos, nrm, uv, a, b, c, d, nx, ny, nz, 0, 1, 0, 1);
  };
  face(B0, B1, T1, T0); // +Z
  face(b1, b0, t0, t1); // -Z
  face(B1, b1, t1, T1); // +X sheared cut face
  face(b0, B0, T0, t0); // -X root face
  face(T0, T1, t1, t0); // +Y
  face(b0, b1, B1, B0); // -Y
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Build a detailed segment of the original 1940 twin solid H-plate girder deck spanning [x0, x1]
 * centered vertically on local y = 0 (mounted at world y = DECK_Y via shader deformation).
 */
function buildDeckSegmentGeo(x0, x1, segX, { jaggedLeft = false, jaggedRight = false } = {}) {
  const parts = [];
  const len = x1 - x0;
  const hh = GIRDER_H * 0.5;
  const webZ = DECK_HALF_W - 0.05;

  // Solid edge stiffening plate girders (web + projecting upper/lower flange plates + subtle parapet rails)
  for (const side of [-1, 1]) {
    const gz = side * webZ;
    parts.push(makeBeamX(x0, x1, 0, gz, GIRDER_H, 0.064, segX, 0.008));
    parts.push(makeBeamX(x0, x1, hh, gz, 0.044, 0.142, segX, 0.007));
    parts.push(makeBeamX(x0, x1, -hh, gz, 0.044, 0.142, segX, 0.007));
    // Slim inner curb & top twin rail thread
    parts.push(makeBeamX(x0, x1, 0.05, side * (webZ - 0.16), 0.055, 0.17, Math.max(4, segX >> 1), 0.006));
    parts.push(makeBeamX(x0, x1, hh + 0.095, gz, 0.018, 0.022, Math.max(4, segX >> 1), 0.004));
  }

  // Two-lane central roadway slab + longitudinal stiffening keel stringers visible during torsion
  parts.push(makeBeamX(x0, x1, 0.018, 0, 0.088, webZ * 2 - 0.06, segX, 0.008));
  parts.push(makeBeamX(x0, x1, 0.066, 0, 0.012, 0.048, Math.max(4, segX >> 1), 0.003));
  for (const sz of [-0.52, 0.0, 0.52]) {
    parts.push(makeBeamX(x0, x1, -0.085, sz, 0.105, 0.036, Math.max(4, segX >> 1), 0.004));
  }

  // Transverse vertical web stiffeners, floor beams & slender vertical railing stanchions
  const bayCount = Math.max(3, Math.round(len / 0.86));
  for (let b = 0; b <= bayCount; b++) {
    const bx = lerp(x0 + 0.12, x1 - 0.12, b / bayCount);
    parts.push(makeBox(bx, -0.075, 0, 0.045, 0.155, webZ * 2 - 0.06, 0.004));
    for (const side of [-1, 1]) {
      parts.push(makeBox(bx, 0, side * (webZ + 0.04), 0.034, GIRDER_H - 0.02, 0.055, 0.004));
      parts.push(makeBox(bx, hh + 0.048, side * webZ, 0.022, 0.095, 0.022, 0.003));
    }
  }

  // Crisp angular, constant-thickness twisted plate-girder shear wreckage (no tapered organic claws)
  const addPlateGirderWreckage = (edgeX, dir, variant) => {
    const isAlt = variant === "R";
    const sgn = isAlt ? -1 : 1;
    const placePart = (geo, ox, oy, oz, rx = 0, ry = 0, rz = 0) => {
      if (rx) geo.rotateX(rx);
      if (ry) geo.rotateY(ry);
      if (rz) geo.rotateZ(rz);
      geo.translate(ox, oy, oz);
      if (dir < 0) {
        geo.scale(-1, 1, 1);
        const pAttr = geo.getAttribute("position");
        const nAttr = geo.getAttribute("normal");
        for (let i = 0; i < pAttr.count; i += 3) {
          for (const attr of [pAttr, nAttr]) {
            const bx = attr.getX(i + 1), by = attr.getY(i + 1), bz = attr.getZ(i + 1);
            attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2));
            attr.setXYZ(i + 2, bx, by, bz);
          }
        }
      }
      geo.translate(edgeX, 0, 0);
      parts.push(geo);
    };

    const addShearedWeb = (gz, xTop, xBot, yTop, yBot, thick, buckleZ, stiffX) => {
      const ht = thick * 0.5;
      const web = makeHexPlate(
        [-0.04, yBot, -ht],
        [xBot, yBot, -ht + buckleZ],
        [xTop, yTop, -ht - buckleZ * 0.65],
        [-0.04, yTop, -ht],
        [-0.04, yBot, ht],
        [xBot, yBot, ht + buckleZ],
        [xTop, yTop, ht - buckleZ * 0.65],
        [-0.04, yTop, ht]
      );
      placePart(web, 0, 0, gz);
      if (stiffX > 0.08) {
        const tFrac = clamp(stiffX / Math.max(xTop, xBot, 0.1), 0, 1);
        const stH = (yTop - yBot) * 0.96;
        const stCy = (yTop + yBot) * 0.5;
        const st = makeBox(0, stCy, 0, 0.042, stH, thick + 0.068, 0.003);
        placePart(st, stiffX, 0, gz + buckleZ * tFrac * 0.35, buckleZ * 0.85, 0, 0);
      }
    };

    const addKinkedStrip = (ox, oy, oz, lenA, lenB, h, d, pitchA, pitchB, rollA, rollB, yawB) => {
      const segA = makeBeamX(-0.04, lenA, 0, 0, h, d, 1, 0.003, true);
      placePart(segA, ox, oy, oz, rollA, 0, pitchA);
      if (lenB > 0.05) {
        const kx = ox + Math.cos(pitchA) * (lenA - 0.02);
        const ky = oy + Math.sin(pitchA) * (lenA - 0.02);
        const segB = makeBeamX(-0.02, lenB, 0, 0, h, d, 1, 0.003, true);
        placePart(segB, kx, ky, oz, rollB, yawB, pitchB);
      }
    };

    // 1. Staggered guillotine-sheared near & far stiffening girder solid webs + exposed vertical stiffeners
    addShearedWeb(webZ, isAlt ? 0.92 : 0.68, isAlt ? 0.54 : 1.06, hh, -hh, 0.066, 0.055 * sgn, isAlt ? 0.48 : 0.58);
    addShearedWeb(-webZ, isAlt ? 0.56 : 0.98, isAlt ? 1.02 : 0.62, hh, -hh, 0.066, -0.052 * sgn, isAlt ? 0.52 : 0.60);

    // Secondary crisp rectangular torn web corner flap hinged along a single diagonal fold
    const flapA = makeHexPlate(
      [0, -0.15, -0.028],
      [0.44, -0.15, -0.028],
      [0.26, 0.04, -0.028],
      [0, 0.06, -0.028],
      [0, -0.15, 0.028],
      [0.44, -0.15, 0.028],
      [0.26, 0.04, 0.028],
      [0, 0.06, 0.028]
    );
    placePart(flapA, isAlt ? 0.52 : 0.68, -0.02, isAlt ? -webZ : webZ, 0.24 * sgn, -0.16 * sgn, -0.58);

    const flapB = makeBox(0.19, 0, 0, 0.38, 0.14, 0.052, 0.003);
    placePart(flapB, isAlt ? 0.58 : 0.56, 0.04, isAlt ? webZ : -webZ, -0.22 * sgn, 0.18 * sgn, -0.24);

    // 2. Heavy untapered upper & lower girder flange straps creased sharply at distinct angular elbows
    addKinkedStrip(0, hh, webZ, isAlt ? 0.88 : 0.58, isAlt ? 0.32 : 0.28, 0.046, 0.146, isAlt ? -0.08 : 0.06, isAlt ? -0.44 : 0.24, 0.12 * sgn, 0.28 * sgn, 0.14 * sgn);
    addKinkedStrip(0, -hh, webZ, isAlt ? 0.54 : 0.72, isAlt ? 0.58 : 0.54, 0.046, 0.146, -0.14, isAlt ? -0.96 : -0.78, -0.10 * sgn, -0.36 * sgn, -0.18 * sgn);
    addKinkedStrip(0, hh, -webZ, isAlt ? 0.50 : 0.84, isAlt ? 0.34 : 0.36, 0.046, 0.146, isAlt ? 0.04 : -0.10, isAlt ? -0.36 : -0.56, -0.14 * sgn, -0.30 * sgn, -0.12 * sgn);
    addKinkedStrip(0, -hh, -webZ, isAlt ? 0.74 : 0.48, isAlt ? 0.48 : 0.66, 0.046, 0.146, -0.18, isAlt ? -0.72 : -1.08, 0.14 * sgn, 0.38 * sgn, 0.20 * sgn);

    // 3. Staggered jagged rectilinear fractured roadway deck slab plates (full structural slab thickness)
    const addDeckChunk = (zA, zB, xA, xB, oy, rx, ry, rz) => {
      const slab = makeHexPlate(
        [-0.04, -0.046, zA],
        [xA, -0.046, zA],
        [xA - 0.04, 0.046, zA],
        [-0.04, 0.046, zA],
        [-0.04, -0.046, zB],
        [xB, -0.046, zB],
        [xB - 0.04, 0.046, zB],
        [-0.04, 0.046, zB]
      );
      placePart(slab, 0, oy, 0, rx, ry, rz);
    };
    addDeckChunk(-webZ + 0.06, -0.04, isAlt ? 0.52 : 0.88, isAlt ? 0.76 : 0.62, 0.015, 0.06 * sgn, 0.02, isAlt ? -0.12 : -0.18);
    addDeckChunk(0.02, webZ - 0.06, isAlt ? 0.78 : 0.66, isAlt ? 0.48 : 0.94, -0.03, 0.24 * sgn, -0.05 * sgn, isAlt ? -0.44 : -0.38);

    // 4. Skewed exposed transverse built-up I-profile floor beam framing the ruptured girder hollow
    const fbLen = webZ * 2 - 0.02;
    const fbX = isAlt ? 0.56 : 0.62;
    const fbRoll = -0.17 * sgn;
    const fbYaw = 0.24 * sgn;
    placePart(makeBox(0, 0, 0, 0.044, 0.165, fbLen, 0.003), fbX, -0.14, 0, fbRoll, fbYaw, -0.26);
    placePart(makeBox(0, 0.082, 0, 0.108, 0.028, fbLen + 0.04, 0.003), fbX, -0.14, 0, fbRoll, fbYaw, -0.26);
    placePart(makeBox(0, -0.082, 0, 0.108, 0.028, fbLen + 0.04, 0.003), fbX, -0.14, 0, fbRoll, fbYaw, -0.26);

    // 5. Short blunt-sheared, kinked constant-height longitudinal keel stringer beams
    addKinkedStrip(0, -0.10, -0.50, isAlt ? 0.82 : 0.56, isAlt ? 0.34 : 0.46, 0.098, 0.042, -0.12, -0.64, 0.16 * sgn, 0.30 * sgn, 0.10 * sgn);
    addKinkedStrip(0, -0.09, 0.04, isAlt ? 0.50 : 0.74, 0.0, 0.096, 0.042, -0.28, -0.28, -0.18 * sgn, -0.18 * sgn, 0);
    addKinkedStrip(0, -0.11, 0.50, isAlt ? 0.46 : 0.64, isAlt ? 0.52 : 0.40, 0.098, 0.042, -0.20, -0.84, -0.14 * sgn, -0.26 * sgn, -0.14 * sgn);

    // 6. Snapped rigid parapet stanchion & sharply creased straight top guardrail segment
    placePart(makeBox(0, 0.05, 0, 0.024, 0.11, 0.024, 0.002), isAlt ? 0.62 : 0.46, hh, webZ, 0.18 * sgn, 0, -0.34);
    addKinkedStrip(0, hh + 0.095, webZ, isAlt ? 0.64 : 0.46, 0.36, 0.022, 0.024, -0.10, -0.88, 0, 0, 0.22 * sgn);
    addKinkedStrip(0, hh + 0.095, -webZ, isAlt ? 0.42 : 0.68, 0.32, 0.022, 0.024, 0.06, -0.72, 0, 0, -0.20 * sgn);
  };
  if (jaggedLeft) addPlateGirderWreckage(x0, -1, jaggedLeft === true ? "R" : jaggedLeft);
  if (jaggedRight) addPlateGirderWreckage(x1, 1, jaggedRight === true ? "L" : jaggedRight);

  const geo = mergeGeometries(parts, { disposeInputs: true });
  computeCreaseAO(geo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.92 });
  return geo;
}

/**
 * Build a towering tapered stepped cruciform Art Deco twin-shaft steel suspension tower
 * plus separate stepped concrete caisson pier pedestal rooted beneath WATER_Y.
 */
function buildSuspensionTowerGeos() {
  const steelParts = [];
  const pierParts = [];

  // Articulated stepped concrete caisson marine pier with lower battered skirt, pilasters & crisp cornice reveals
  pierParts.push(makeBox(0, -0.35, 0, 3.88, 1.35, 5.50, 0.08)); // battered intertidal base footing ledge
  pierParts.push(makeBox(0, 0.34, 0, 3.24, 2.08, 4.78, 0.05));  // recessed central caisson drum body
  // Intermediate horizontal concrete course bands framing deep shadowed reveals
  pierParts.push(makeBox(0, 0.78, 0, 3.38, 0.12, 4.94, 0.02));
  pierParts.push(makeBox(0, 1.18, 0, 3.64, 0.21, 5.22, 0.032)); // projecting beveled belt-course molding
  pierParts.push(makeBox(0, 1.04, 0, 3.26, 0.09, 4.82, 0.015)); // sharp recessed shadow drip throat
  pierParts.push(makeBox(0, 1.40, 0, 2.82, 0.46, 4.28, 0.045)); // upper distribution plinth
  pierParts.push(makeBox(0, 1.66, 0, 3.16, 0.15, 4.62, 0.024)); // crisp overhanging coping drip-cap
  // Proud stepped Art Deco structural relief buttress pilasters catching sharp diagonal shadow planes
  for (const px of [-1.24, -0.43, 0.43, 1.24]) {
    pierParts.push(makeBox(px, 0.56, 0, 0.38, 1.68, 5.14, 0.02));
    pierParts.push(makeBox(px, 0.58, 0, 0.22, 1.62, 5.26, 0.015));
  }
  for (const pz of [-1.52, 0.0, 1.52]) {
    pierParts.push(makeBox(0, 0.56, pz, 3.58, 1.68, 0.40, 0.02));
    pierParts.push(makeBox(0, 0.58, pz, 3.70, 1.62, 0.22, 0.015));
  }
  // Twin waterline marine fender waler collar bands encircling the caisson splash zone
  pierParts.push(makeBox(0, 0.24, 0, 3.84, 0.13, 5.46, 0.018));
  pierParts.push(makeBox(0, 0.50, 0, 3.80, 0.11, 5.42, 0.018));
  for (const side of [-1, 1]) {
    pierParts.push(makeBox(0, 1.72, side * CABLE_Z, 1.94, 0.24, 1.90, 0.03));
    pierParts.push(makeBox(0, 1.84, side * CABLE_Z, 1.72, 0.10, 1.68, 0.018));
    // Crisp faceted octagonal nose cutwaters with belt ring & pyramidal ice/current-breaker cap hoods
    const cw = new THREE.CylinderGeometry(1.16, 1.46, 2.62, 8);
    cw.rotateY(Math.PI / 8);
    cw.translate(0, 0.02, side * 2.24);
    pierParts.push(cw);
    const cwBelt = new THREE.CylinderGeometry(1.30, 1.32, 0.18, 8);
    cwBelt.rotateY(Math.PI / 8);
    cwBelt.translate(0, 1.22, side * 2.24);
    pierParts.push(cwBelt);
    const cwCap = new THREE.ConeGeometry(1.28, 0.56, 8);
    cwCap.rotateY(Math.PI / 8);
    cwCap.translate(0, 1.59, side * 2.24);
    pierParts.push(cwCap);
    // Vertical perimeter fender bumper piles along tidal flank
    for (const fx of [-1.52, -0.76, 0.0, 0.76, 1.52]) {
      pierParts.push(makeBox(fx, 0.20, side * 2.70, 0.14, 0.94, 0.16, 0.012));
    }
  }

  // Twin stepped cruciform steel vertical tower legs (z = +/- CABLE_Z)
  const tiers = [
    { y0: 1.86, y1: 5.05, wx: 1.06, wz: 0.94, finX: 1.34, finZ: 1.22 },
    { y0: 5.05, y1: 8.65, wx: 0.90, wz: 0.80, finX: 1.15, finZ: 1.05 },
    { y0: 8.65, y1: 12.05, wx: 0.76, wz: 0.68, finX: 0.98, finZ: 0.89 },
    { y0: 12.05, y1: TOWER_TOP - 0.18, wx: 0.64, wz: 0.58, finX: 0.83, finZ: 0.77 },
  ];

  for (const side of [-1, 1]) {
    const lz = side * CABLE_Z;
    // Heavy bolted steel base shoe flange plates & rising structural anchor gusset fins
    steelParts.push(makeBox(0, 1.94, lz, 1.62, 0.18, 1.54, 0.018));
    steelParts.push(makeBox(0, 2.12, lz, 1.44, 0.22, 1.36, 0.016));
    for (const gx of [-0.62, -0.24, 0.24, 0.62]) {
      steelParts.push(makeBox(gx, 2.42, lz, 0.07, 0.68, 1.44, 0.006));
    }
    for (const gz of [-0.54, 0.54]) {
      steelParts.push(makeBox(0, 2.38, lz + gz, 1.48, 0.58, 0.065, 0.006));
    }

    for (const t of tiers) {
      const h = t.y1 - t.y0;
      const cy = (t.y0 + t.y1) * 0.5;
      // Cruciform overlapping cellular plates + flanking outer vertical Art Deco rib flanges framing shadowed flutes
      steelParts.push(makeBox(0, cy, lz, t.wx, h, t.wz, 0.016));
      steelParts.push(makeBox(0, cy, lz, t.finX, h, t.wz * 0.42, 0.012));
      steelParts.push(makeBox(0, cy, lz, t.wx * 0.42, h, t.finZ, 0.012));
      for (const rs of [-1, 1]) {
        steelParts.push(makeBox(rs * (t.wx * 0.44), cy, lz, 0.10, h, t.wz + 0.13, 0.008));
        steelParts.push(makeBox(0, cy, lz + rs * (t.wz * 0.44), t.wx + 0.13, h, 0.10, 0.008));
      }
      // Mid-tier horizontal riveted field-splice flange ring for monumental plate scale
      steelParts.push(makeBox(0, cy, lz, t.finX + 0.07, 0.095, t.finZ + 0.07, 0.01));
      // Crisp double-stepped setback collar band molding at each tier shoulder
      steelParts.push(makeBox(0, t.y1 - 0.09, lz, t.finX + 0.06, 0.08, t.finZ + 0.06, 0.01));
      steelParts.push(makeBox(0, t.y1, lz, t.finX + 0.13, 0.14, t.finZ + 0.13, 0.012));
    }

    // Cantilevered deck-level girder bearing bracket consoles flanking +/-X at roadway seat
    for (const bx of [-1, 1]) {
      steelParts.push(makeBox(bx * 0.72, 5.18, lz, 0.42, 0.24, 0.54, 0.01));
      const br = makeBox(0, 0, 0, 0.14, 0.62, 0.42, 0.008);
      br.rotateZ(bx * 0.62);
      br.translate(bx * 0.64, 4.92, lz);
      steelParts.push(br);
    }

    // Cast-steel curved suspension cable saddle crowning each tower leg
    const saddleBase = makeBox(0, TOWER_TOP - 0.08, lz, 1.32, 0.24, 0.84, 0.02);
    steelParts.push(saddleBase);
    const saddleArc = new THREE.CylinderGeometry(0.46, 0.46, 0.46, 20, 1, false, 0, Math.PI);
    saddleArc.rotateX(Math.PI * 0.5);
    saddleArc.scale(1.40, 0.68, 1.0);
    saddleArc.translate(0, TOWER_TOP - 0.06, lz);
    steelParts.push(saddleArc);
    for (const sf of [-0.27, 0.27]) {
      steelParts.push(makeBox(0, TOWER_TOP + 0.14, lz + sf, 1.06, 0.25, 0.08, 0.01));
    }
  }

  // Horizontal cross-braced portal struts tying twin shafts (1 below roadway, deck seat, 3 above roadway)
  const struts = [
    { y: 3.30, h: 0.58, d: 0.56 },
    { y: 5.12, h: 0.44, d: 0.68 }, // Deck bearing girder seat
    { y: 8.45, h: 0.56, d: 0.52 },
    { y: 11.45, h: 0.54, d: 0.48 },
    { y: 14.05, h: 0.66, d: 0.46 },
  ];
  const innerSpan = CABLE_Z * 2 - 0.55;
  for (const st of struts) {
    steelParts.push(makeBox(0, st.y, 0, st.d, st.h, innerSpan, 0.014));
    steelParts.push(makeBox(0, st.y + st.h * 0.5, 0, st.d + 0.18, 0.10, innerSpan + 0.14, 0.01));
    steelParts.push(makeBox(0, st.y - st.h * 0.5, 0, st.d + 0.18, 0.10, innerSpan + 0.14, 0.01));
    // Pronounced vertical cellular stiffener ribs along strut faces
    for (const rz of [-0.62, -0.21, 0.21, 0.62]) {
      steelParts.push(makeBox(0, st.y, rz, st.d + 0.14, st.h - 0.06, 0.068, 0.006));
    }
    // Crisp angled Art Deco portal corner knee braces
    for (const side of [-1, 1]) {
      const kb = makeBox(0, 0, 0, st.d * 0.68, 0.78, 0.20, 0.01);
      kb.rotateX(side * 0.72);
      kb.translate(0, st.y - st.h * 0.62, side * (innerSpan * 0.5 - 0.18));
      steelParts.push(kb);
    }
  }
  // Slender aviation warning beacon pedestal anchoring the top lantern to the crown portal strut
  steelParts.push(makeBox(0, TOWER_TOP - 0.18, 0, 0.24, 0.46, 0.24, 0.01));
  steelParts.push(makeBox(0, TOWER_TOP + 0.18, 0, 0.09, 0.44, 0.09, 0.006));

  // Diagonal K-bracing struts below the roadway seat for authentic silhouette openwork
  for (const side of [-1, 1]) {
    const diag = makeBox(0, 0, 0, 0.26, 1.94, 0.18, 0.008);
    diag.rotateX(side * 0.46);
    diag.translate(0, 4.44, side * 0.40);
    steelParts.push(diag);
  }

  const steelGeo = mergeGeometries(steelParts, { disposeInputs: true });
  computeCreaseAO(steelGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.94 });

  const pierGeo = mergeGeometries(pierParts, { disposeInputs: true });
  computeCreaseAO(pierGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.92 });

  return { steelGeo, pierGeo };
}

/**
 * Build heavy stepped monolithic concrete cable anchorage abutment block flanking each headland.
 */
function buildAnchorageGeo() {
  const parts = [
    makeBox(0, 3.0, 0, 5.2, 6.8, 4.2, 0.14),
    makeBox(-0.6, 5.1, 0, 3.4, 2.8, 3.4, 0.10),
    makeBox(1.8, 2.4, 0, 2.4, 5.6, 4.8, 0.12),
    makeBox(0, 5.95, -CABLE_Z, 4.4, 0.95, 0.78, 0.06),
    makeBox(0, 5.95, CABLE_Z, 4.4, 0.95, 0.78, 0.06),
  ];
  const geo = mergeGeometries(parts, { disposeInputs: true });
  computeCreaseAO(geo, { minAngle: 0.18, maxAngle: 2.04, strength: 0.84 });
  return geo;
}

/**
 * Build parametric main suspension cable tube (`u in [0, 1]` mapped across `x in [x0, x1]`, `v` around circumference).
 * Vertex position encodes `(x, angleRad, zSign)` so exact live sag recoil and torsional pull deform in GLSL.
 */
function buildCableTubeGeo(x0, x1, zSign, radius = 0.115, segU = 96, segV = 10) {
  return createParametricSurface(
    segU,
    segV,
    (u, v) => {
      const x = lerp(x0, x1, u);
      const ang = v * TAU;
      return [x, Math.sin(ang) * radius, zSign * CABLE_Z + Math.cos(ang) * radius];
    },
    { wrapV: true, flipWinding: true }
  );
}

/**
 * Deterministic elevation field for flanking sculpted glacial coastal headlands (shared by terrain mesh & conifer spires).
 */
function evalHeadlandY(side, u, v, p1, p2, p3) {
  const xDist = lerp(28.4, 158.0, Math.pow(u, 1.22));
  const x = side * xDist;
  const z = lerp(-44.0, 28.0, v);
  // Subtle coastal cove/promontory warp breaks any straight monotonous shoreline ramp edge
  const cove = Math.sin(z * 0.14 + p1) * 0.014 + Math.cos(z * 0.31 - p2) * 0.007;
  const uEff = clamp(u + cove * (1.0 - u), 0.0, 1.0);
  const shoreRamp = smoothRange(0.0, 0.18, uEff);
  const frontFall = smoothRange(0.0, 0.24, 1 - v) * smoothRange(0.0, 0.22, v);
  const bluff =
    Math.pow(shoreRamp, 0.46) *
    (8.6 + 11.4 * smoothRange(0.08, 0.74, uEff)) *
    (0.28 + 0.72 * Math.pow(frontFall, 0.48));
  // Layered basalt rock cliff benches, cross-cut erosion gullies & craggy Pacific Northwest spur ridges
  const warpX = x + Math.sin(z * 0.11 + p2) * 3.6 + Math.cos(z * 0.27 + p3) * 1.3;
  const warpZ = z + Math.cos(x * 0.09 - p1) * 3.1;
  const ridgeA = (1.0 - Math.abs(Math.sin(warpX * 0.062 + p1 + warpZ * 0.044))) * 3.1 - 1.1;
  const ridgeB = (1.0 - Math.abs(Math.sin(warpX * 0.175 + p2 - warpZ * 0.128))) * 1.55 - 0.55;
  const ridgeC = (1.0 - Math.abs(Math.cos(x * 0.41 + p3 + z * 0.34))) * 0.92 - 0.42;
  const gully = -Math.pow(Math.max(0.0, Math.sin(z * 0.21 + x * 0.07 + p3)), 3.0) * 1.45;
  const benchRaw = (bluff + ridgeA * 0.75) * 0.88 + Math.sin(z * 0.19 + p1) * 0.45;
  const terrace = (Math.sin(benchRaw * 1.65) + 0.35 * Math.sin(benchRaw * 3.3)) * 0.38;
  const crag =
    (1.0 - Math.abs(Math.sin(x * 0.96 - z * 1.14 + p2))) * 0.58 +
    (Math.cos(x * 2.15 + z * 1.72 + p1) * 0.5 + 0.5) * 0.34;
  const roadCut =
    Math.exp(-Math.pow((z - 0.0) / 2.95, 2)) *
    smoothRange(0.03, 0.15, uEff) *
    (1 - smoothRange(0.30, 0.56, uEff));
  let y = -1.9 + bluff + (ridgeA + ridgeB + ridgeC + gully + terrace + crag) * shoreRamp * frontFall;
  y = lerp(y, DECK_Y - 0.45, roadCut * 0.90);
  if (u < 0.016 || v < 0.018 || v > 0.982) y = -2.3;
  return { x, y, z, roadCut, shoreRamp, frontFall };
}

/**
 * Build sculpted glacial coastal headland mesh (rugged Puget Sound bluff profile) and return conifer & basalt outcrop specs.
 */
function buildHeadlandGeo(side, seed) {
  const rng = seededRandom(seed);
  const segU = 112;
  const segV = 48;
  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const p3 = rng() * TAU;
  const geo = createParametricSurface(
    segU,
    segV,
    (u, v) => {
      const h = evalHeadlandY(side, u, v, p1, p2, p3);
      return [h.x, h.y, h.z];
    },
    { flipWinding: side < 0 }
  );
  const trees = [];
  const totalAttempts = 620;
  for (let i = 0; i < totalAttempts; i++) {
    // Bias density heavily into the framed near-shore ridge crests and terraced slopes so silhouettes stay rich even zoomed in
    const isNearBand = i < 420;
    const u = isNearBand
      ? lerp(0.022, 0.25, Math.pow(rng(), 0.86))
      : lerp(0.22, 0.50, Math.pow(rng(), 0.82));
    const v = lerp(0.09, 0.81, rng());
    const h = evalHeadlandY(side, u, v, p1, p2, p3);
    if (h.y < 0.92 || h.roadCut > 0.26) continue;
    if (Math.abs(h.x) < 29.1) continue;
    if (Math.abs(h.z) < 2.35 && h.y > DECK_Y - 1.8 && h.y < DECK_Y + 2.4) continue;
    if (Math.abs(Math.abs(h.x) - ANCHOR_X) < 3.6 && Math.abs(h.z) < 3.4) continue;
    // Cluster dense evergreen stands along crest lines & mid-bluff pockets with crisp exposed basalt clearings
    const grove = 0.5 + 0.5 * Math.sin(h.x * 0.31 + p1) * Math.cos(h.z * 0.26 - p2);
    const crestBoost = smoothRange(4.0, 9.2, h.y);
    if (grove < 0.20 && crestBoost < 0.45 && rng() < 0.58) continue;
    const tallSkew = Math.pow(rng(), 1.12);
    const shoreScale = 0.72 + 0.56 * smoothRange(0.025, 0.22, u) + 0.24 * crestBoost;
    const height = lerp(1.55, 5.15, tallSkew) * shoreScale;
    const baseR = lerp(0.56, 1.24, rng()) * (0.76 + 0.38 * tallSkew) * (0.86 + 0.22 * shoreScale);
    trees.push({
      x: h.x,
      y: h.y - 0.34,
      z: h.z,
      h: height,
      rx: baseR * lerp(0.84, 1.20, rng()),
      rz: baseR * lerp(0.84, 1.20, rng()),
      rot: rng() * TAU,
      tiltX: (rng() - 0.5) * 0.085,
      tiltZ: -lerp(0.022, 0.115, rng()), // Consistent leeward rightward lean echoing steady ~42 mph wind
      variant: Math.floor(rng() * 3),
      shade: rng(),
    });
  }
  const rocks = [];
  for (let i = 0; i < 110; i++) {
    const isShore = i < 52;
    const u = isShore ? lerp(0.008, 0.068, Math.pow(rng(), 0.9)) : lerp(0.042, 0.25, Math.pow(rng(), 0.85));
    const v = lerp(0.14, 0.82, rng());
    const h = evalHeadlandY(side, u, v, p1, p2, p3);
    if (h.roadCut > 0.24) continue;
    if (Math.abs(Math.abs(h.x) - ANCHOR_X) < 3.4 && Math.abs(h.z) < 3.2) continue;
    if (isShore && (h.y < -0.55 || h.y > 2.25)) continue;
    if (!isShore && h.y < 1.35) continue;
    const sc = isShore ? lerp(0.78, 2.25, Math.pow(rng(), 1.18)) : lerp(0.85, 2.55, Math.pow(rng(), 1.25));
    rocks.push({
      x: h.x,
      y: h.y - sc * (isShore ? 0.26 : 0.34),
      z: h.z,
      sx: sc * lerp(0.95, 1.65, rng()),
      sy: sc * lerp(0.42, 0.96, rng()),
      sz: sc * lerp(0.85, 1.55, rng()),
      rx: (rng() - 0.5) * 0.32,
      ry: rng() * TAU,
      rz: side * lerp(0.08, 0.34, rng()),
      variant: i % 2,
      shade: rng(),
    });
  }
  return { geo, trees, rocks };
}

/**
 * Build flat-faceted watertight dark basalt cliff outcrop / intertidal coastal boulder geometry.
 */
function buildRockOutcropGeo(seed) {
  const base = new THREE.IcosahedronGeometry(1.0, 1);
  const geo = base.toNonIndexed();
  base.dispose();
  const pos = geo.getAttribute("position");
  const p1 = seed * 1.71;
  const p2 = seed * 3.13;
  const p3 = seed * 5.29;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nA = Math.sin(x * 2.4 + p1) * Math.cos(z * 2.1 - p2);
    const nB = Math.cos(y * 3.3 + x * 1.8 + p3);
    const nC = Math.sin((x - z) * 4.2 + y * 2.7 + p2);
    const r = 0.86 + nA * 0.22 + nB * 0.14 + nC * 0.08;
    x *= r;
    z *= r;
    y *= r;
    // Shear slightly into stepped Pacific Northwest volcanic ledge planes
    x += y * 0.18 * Math.sin(p1);
    if (y > 0.38) y = 0.38 + (y - 0.38) * 0.44;
    if (y < -0.45) y = -0.45 + (y + 0.45) * 0.32;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Push a closed volumetric irregular conifer bough wedge jutting outward from a trunk node.
 */
function makeConiferBough(length, width, thick, droop, tipLift) {
  const hw = width * 0.5;
  const ht = thick * 0.5;
  const midX = length * 0.54;
  const midY = -droop;
  const tipY = -droop * 0.72 + tipLift;
  const root = [0, 0, 0];
  const mL = [midX, midY - ht * 0.15, -hw];
  const mR = [midX, midY - ht * 0.15, hw];
  const mT = [midX * 0.88, midY + ht, 0];
  const mB = [midX * 0.92, midY - ht * 0.85, 0];
  const tip = [length, tipY, (tipLift - droop) * 0.18];
  const pos = [];
  const nrm = [];
  const uv = [];
  const tri = (a, b, c) => {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    pushTri(pos, nrm, uv, a, b, c, nx / len, ny / len, nz / len);
  };
  tri(root, mT, mL);
  tri(root, mR, mT);
  tri(root, mL, mB);
  tri(root, mB, mR);
  tri(mL, mT, tip);
  tri(mT, mR, tip);
  tri(mB, mL, tip);
  tri(mR, mB, tip);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Build asymmetric irregular Pacific Northwest evergreen silhouette variants (Douglas fir, coastal cedar, windswept spruce)
 * using staggered jagged branch bough whorls with airy vertical sky notches instead of stacked cones.
 */
function buildConiferSilhouetteGeo(variant, seed) {
  const rng = seededRandom(seed);
  const parts = [];
  const crownStart = variant === 0 ? 0.20 : variant === 1 ? 0.12 : 0.17;
  const whorls = variant === 0 ? 11 : variant === 1 ? 10 : 9;
  const crookX = (rng() - 0.5) * 0.08;
  const crookZ = (rng() - 0.5) * 0.08;

  // Slender slightly tapered crooked dark trunk
  const trunk = new THREE.CylinderGeometry(0.032, 0.112, 0.98, 5);
  trunk.translate(crookX * 0.3, 0.49, crookZ * 0.3);
  trunk.rotateZ(crookX * 0.45);
  parts.push(trunk);

  let yawCursor = rng() * TAU;
  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1);
    // Uneven vertical tier spacing creates natural dark-vs-mist negative-space gaps
    const wy = clamp(lerp(crownStart, 0.94, Math.pow(f, 0.92)) + (rng() - 0.5) * 0.042, 0.10, 0.95);
    const env =
      (variant === 0
        ? Math.pow(1.0 - f * 0.85, 0.80) * (0.86 + 0.36 * Math.sin(f * 3.2 + 0.35)) // tall ragged Douglas fir
        : variant === 1
          ? Math.pow(1.0 - f * 0.81, 0.64) * 1.16                                   // broad full drooping western cedar
          : Math.pow(1.0 - f * 0.79, 0.88) * (0.80 + 0.44 * (1.0 - Math.abs(f - 0.36)))) * 1.14; // irregular windswept coastal spruce
    const boughCount = f > 0.84 ? 3 : 5 + (w + variant) % 2;
    yawCursor += 0.95 + rng() * 0.7;
    for (let b = 0; b < boughCount; b++) {
      // Drop occasional isolated branch on taller spires for authentic wind-broken asymmetry
      if (variant !== 1 && w > 1 && w < whorls - 2 && rng() < 0.16) continue;
      const yaw = yawCursor + (b / boughCount) * TAU + (rng() - 0.5) * 0.48;
      const windBias = 1.0 + Math.cos(yaw) * (variant === 2 ? 0.34 : 0.16);
      const bLen = env * lerp(0.62, 1.28, rng()) * windBias;
      const bWid = bLen * lerp(0.50, 0.82, rng());
      const bThk = lerp(0.095, 0.19, 1.0 - f * 0.62) * lerp(0.82, 1.26, rng());
      const droop = bLen * lerp(variant === 1 ? 0.28 : 0.12, variant === 1 ? 0.44 : 0.32, 1.0 - f) * (f > 0.74 ? 0.35 : 1.0);
      const tipLift = f > 0.62 ? bLen * lerp(0.08, 0.24, rng()) : bLen * lerp(-0.04, 0.12, rng());
      const bg = makeConiferBough(bLen, bWid, bThk, droop, tipLift);
      bg.rotateX((rng() - 0.5) * 0.28);
      bg.rotateY(yaw);
      bg.translate(
        crookX * wy + (rng() - 0.5) * 0.07,
        wy + (rng() - 0.5) * 0.032,
        crookZ * wy + (rng() - 0.5) * 0.07
      );
      parts.push(bg);
    }
  }
  // Slender uneven tufted spire leader crowning the tip
  const leaderH = lerp(0.14, 0.24, rng());
  const leader = makeConiferBough(leaderH, leaderH * 0.58, leaderH * 0.46, 0.01, 0.015);
  leader.rotateZ(Math.PI * 0.5 + (rng() - 0.5) * 0.16);
  leader.rotateY(rng() * TAU);
  leader.translate(crookX, 0.90, crookZ);
  parts.push(leader);
  return mergeGeometries(parts, { disposeInputs: true });
}

/**
 * Build receding misty mountain/island strait ridge silhouette with rugged ridged crags & micro-serrated timberline.
 */
function buildDistantRidgeGeo(zDepth, halfW, baseH, peakH, seed, segX = 240) {
  const p1 = seed * 1.73;
  const p2 = seed * 3.19;
  const p3 = seed * 5.87;
  return createParametricSurface(segX, 3, (u, v) => {
    const x = lerp(-halfW, halfW, u);
    const nx = u * 2 - 1;
    // Open central fjord notch directly behind the severed bridge gap so luminous horizon pours through
    const notch = 0.24 + 0.76 * smoothRange(0.05, 0.56, Math.abs(nx));
    const r1 = 1.0 - Math.abs(Math.sin(nx * 4.8 + p1));
    const r2 = 1.0 - Math.abs(Math.cos(nx * 10.7 + p2));
    const r3 = 1.0 - Math.abs(Math.sin(nx * 23.8 + p3));
    const r4 = 0.5 + 0.5 * Math.cos(nx * 53.0 + p1 * 2.4);
    const spires = (1.0 - Math.abs(Math.sin(nx * 138.0 + p2 * 1.9))) * 0.038 +
                   (0.5 + 0.5 * Math.sin(nx * 244.0 + p3)) * 0.018;
    const macro = 0.26 + 0.34 * Math.pow(r1, 1.35) + 0.21 * Math.pow(r2, 1.5) + 0.11 * r3 + 0.045 * r4 + spires;
    const edgeFade = smoothRange(0.0, 0.09, u) * smoothRange(0.0, 0.09, 1 - u);
    const crestY = Math.max(-0.4, (baseH + peakH * macro * notch) * edgeFade);
    const y = lerp(-1.2, crestY, 1 - v);
    const z = zDepth + v * 6.5;
    return [x, y, z];
  });
}

/**
 * Build 62 long horizontal steady-wind mist ribbons (layered translucent vapor veils + crisp backlit drift filaments)
 * gliding strictly left -> right across the severed strait gap without vertical oscillation or pulsing gusts.
 */
function buildWindStreaksGeo(rng) {
  const veilCount = 20;
  const filamentCount = 42;
  const count = veilCount + filamentCount;
  const segX = 28;
  const xMin = -72;
  const xMax = 72;
  const vpr = (segX + 1) * 2;
  const tpr = segX * 2;
  const pos = new Float32Array(count * vpr * 3);
  const nrm = new Float32Array(count * vpr * 3);
  const uv = new Float32Array(count * vpr * 2);
  const meta = new Float32Array(count * vpr * 4); // (speed, phase, alphaWeight, signedAcross)
  const metaB = new Float32Array(count * vpr * 2); // (kind: 0 filament / 1 soft mist veil, seed)
  const idx = new Uint32Array(count * tpr * 3);

  const zLayers = [-12.5, -4.6, -1.1, 1.9, 5.2, 8.8];
  let vo = 0, uo = 0, mo = 0, mbo = 0, io = 0, bv = 0;
  for (let r = 0; r < count; r++) {
    const isVeil = r < veilCount;
    const rf = isVeil ? r / (veilCount - 1) : (r - veilCount) / (filamentCount - 1);
    // Concentrate laminar wind mist across the open severed span gap (y = 0.85 .. 10.6), cleanly beneath headline band
    const y0 = isVeil
      ? lerp(0.95, 10.1, rf) + (rng() - 0.5) * 0.28
      : lerp(1.15, 10.55, rf) + (rng() - 0.5) * 0.16;
    const layer = isVeil ? r % 4 : (r * 5) % zLayers.length;
    const z0 = isVeil ? [-11.8, -3.4, 2.2, 6.6][layer] : zLayers[layer];
    const speed = 1.0 + (rng() - 0.5) * 0.14; // Uniform steady ~42 mph laminar translation
    const phase = rng() * 12.0;
    const seed = rng() * 20.0;
    const gapBand = Math.exp(-Math.pow((y0 - (DECK_Y + 0.15)) / 4.35, 2));
    const depthW = Math.abs(z0) < 6.0 ? 1.0 : 0.72;
    const weight = (0.44 + 0.56 * gapBand) * depthW * lerp(0.78, 1.15, rng());
    const halfH = isVeil
      ? lerp(0.28, 0.62, rng()) * (z0 < -6.0 ? 1.32 : 1.0)
      : lerp(0.068, 0.148, rng()) * (z0 < -6.0 ? 1.28 : 1.0);
    for (let s = 0; s <= segX; s++) {
      const u = s / segX;
      const x = lerp(xMin, xMax, u);
      for (const side of [-1, 1]) {
        pos[vo++] = x;
        pos[vo++] = y0 + side * halfH;
        pos[vo++] = z0;
        nrm[vo - 3] = 0;
        nrm[vo - 2] = 0;
        nrm[vo - 1] = 1;
        uv[uo++] = u;
        uv[uo++] = side * 0.5 + 0.5;
        meta[mo++] = speed;
        meta[mo++] = phase;
        meta[mo++] = weight;
        meta[mo++] = side;
        metaB[mbo++] = isVeil ? 1.0 : 0.0;
        metaB[mbo++] = seed;
      }
      if (s < segX) {
        const a = bv + s * 2;
        idx[io++] = a;
        idx[io++] = a + 2;
        idx[io++] = a + 1;
        idx[io++] = a + 1;
        idx[io++] = a + 2;
        idx[io++] = a + 3;
      }
    }
    bv += vpr;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
  geo.setAttribute("aMetaB", new THREE.BufferAttribute(metaB, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/**
 * Overlay screen-space raw shader quad using virtual 1920x1080 coordinates (y = 0 top).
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

/**
 * Shared GLSL bridge kinematics linking deck spans, recoiling main cables, and suspender ropes tightly.
 */
const BRIDGE_MATH_GLSL = `
const float S1_TOWER_X = ${TOWER_X.toFixed(3)};
const float S1_ANCHOR_X = ${ANCHOR_X.toFixed(3)};
const float S1_DECK_Y = ${DECK_Y.toFixed(3)};
const float S1_TOP_Y = ${TOWER_TOP.toFixed(3)};
const float S1_CABLE_Z = ${CABLE_Z.toFixed(3)};
const float S1_SAG_INTACT = ${SAG_INTACT.toFixed(3)};
const float S1_SAG_RECOIL = ${SAG_RECOIL.toFixed(3)};

float evalSpanEnvelope(float x) {
  float ax = clamp(abs(x) / S1_TOWER_X, 0.0, 1.0);
  return sin((1.0 - ax) * 1.5707963);
}

void evalMainDeckMotion(float x, out float dy, out float twist) {
  float u = clamp((x + S1_TOWER_X) / (2.0 * S1_TOWER_X), 0.0, 1.0);
  float env = sin(u * 3.14159265);
  // Beat 0: smooth 3-lobe vertical longitudinal galloping oscillation
  float gallop = (sin(u * 3.14159265 * 3.0) * 0.72 * sin(uMotionT * 2.15)
                + sin(u * 3.14159265 * 2.0) * 0.56 * cos(uMotionT * 1.68)) * uGallop;
  // Beat 1: severe antisymmetric torsional corkscrew mode with stationary midspan node
  float tWave = sin(u * 3.14159265 * 2.0) * (0.34 + 0.66 * sin(uMotionT * 2.55 + 0.92));
  twist = tWave * uTwist * 0.86 * (0.25 + 0.75 * env);
  // Restrained elastic cantilever droop on surviving stubs once the center span breaks loose
  float nearCut = smoothstep(S1_TOWER_X - 2.0, ${(GAP_HALF_X + 0.18).toFixed(2)}, abs(x));
  float stubSag = -0.28 * nearCut * nearCut * uStubDroop;
  dy = gallop * env + stubSag;
}

void evalStubTipHinge(float x, out float dropY, out float twistOff) {
  // Signed distance from shear seam (negative = wreckage projecting into severed gap stays on straight bent tangent)
  float cutDist = abs(x) - ${(GAP_HALF_X + 0.18).toFixed(2)};
  float h = clamp((1.16 - cutDist) / 1.16, 0.0, 2.35);
  float knuckle = h * smoothstep(0.0, 0.20, h);
  dropY = -0.24 * knuckle * uStubDroop;
  twistOff = (x < 0.0 ? 0.18 : -0.21) * min(knuckle, 1.42) * uStubDroop;
}

float evalCableY(float x, float zSign) {
  float ax = abs(x);
  if (ax <= S1_TOWER_X) {
    float r = ax / S1_TOWER_X;
    float sag = mix(S1_SAG_INTACT, S1_SAG_RECOIL, uRecoil);
    // Faint vertical sway in unison with intact galloping & antisymmetric torsion
    float dy = 0.0, tw = 0.0;
    evalMainDeckMotion(x, dy, tw);
    float livePull = (dy * 0.82 + zSign * sin(tw) * S1_CABLE_Z * 0.82) * (1.0 - uRecoil * 0.88);
    float recoilBounce = sin(uRecoilWave * 8.5) * exp(-uRecoilWave * 2.6) * (1.0 - r * r) * 0.55;
    float breeze = sin(uMotionT * 0.95 + x * 0.14 + zSign) * 0.045 * (1.0 - r * r) * uRecoil;
    return S1_TOP_Y - sag * (1.0 - r * r) + livePull + recoilBounce + breeze;
  }
  float t = clamp((ax - S1_TOWER_X) / (S1_ANCHOR_X - S1_TOWER_X), 0.0, 1.0);
  float endY = S1_DECK_Y - 0.15;
  float linY = mix(S1_TOP_Y, endY, t);
  float sideSag = mix(1.45, 2.08, uRecoil) * t * (1.0 - t) * 4.0;
  return linY - sideSag;
}
`;

export const s01Collapse = {
  id: "collapse",
  title: "Steady Wind, Broken Span",
  medium: "world",
  hud: "auto",
  narrative: {
    role: "setup",
    polarity: "dark",
    continuity: "axis",
    proof: "scale-shift",
    handoff:
      "The ruler-straight horizontal steady-wind ribbons pouring calmly through the severed 1940 gap pivot directly into the horizontal external forcing wave engraved in the textbook spread.",
    question:
      "How did a steady ~42 mph wind — with no periodic wind gusts pulsing at its natural frequency — tear the Tacoma Narrows Bridge apart?",
    claim:
      "Just over four months after opening, the original 1940 Tacoma Narrows Bridge shifted from vertical galloping into severe twisting and plunged 190 feet in a steady ~42 mph wind.",
    evidence:
      "Opened July 1, 1940 · collapsed November 7, 1940 · closed ~10:00 AM · central span tore loose ~11:10 AM · 190-foot plunge · steady ~42 mph wind.",
    source:
      "input/sources/facts.md; Billah & Scanlan (1991), American Journal of Physics (modeled / illustrative procedural scene, not archival 1940 film).",
    callback:
      "Plants the opening steady-wind paradox answered directly by the 1950 open-truss redesign in Scene 5.",
  },
  // Varied beat intervals: [5.55, 3.50, 7.20]s — stately open, abrupt rupture, haunting silent hold
  beats: [
    { delay: 0.45, dur: 3.0, hold: 2.1, page: "01", label: "1940 span galloping" },
    { delay: 0.12, dur: 2.38, hold: 1.0, page: "01", label: "Twist & central-span plunge" },
    { delay: 0.3, dur: 2.4, hold: 4.5, page: "01", label: "Steady ~42 mph wind paradox" },
  ],
  notes: [
    "In service from July 1 to November 7, 1940, the original Tacoma Narrows Bridge ('Galloping Gertie') spanned Puget Sound for just over four months. The lighting contrast, backlit coastal horizon, and mist streaks are illustrative art-direction choices — this is a modeled procedural simulation rather than archival 1940 film, and no unverified historical weather report, paint finish, tower height, or cable diameter is claimed.",
    "Both 10:00 AM (roadway closed after vertical 'galloping' shifted into severe twisting) and 11:10 AM (main central span tearing loose and plunging 190 feet into Puget Sound) are approximate times, roughly 70 minutes apart. The verified source records the shift into torsion without attributing a single component failure or reporting exact twist angles in degrees; casualties and eyewitness stories are outside the source boundary and intentionally omitted.",
    "Wind on November 7 blew steadily at approximately 42 mph (commonly cited around 40–42 mph) — not as periodic gusts pulsing at the bridge's natural frequency. Hold on the paradox of unbroken straight horizontal airflow meeting a violent rhythmic collapse before inspecting the famous textbook explanation next. (Pause quietly after 'How?'.)",
  ],

  create(ctx) {
    const rng = seededRandom(19401107);
    const disposables = [];
    const trackGeo = (g) => {
      disposables.push(g);
      return g;
    };

    // Shared deterministic simulation uniforms
    const uGallop = { value: 0.85 };
    const uTwist = { value: 0.0 };
    const uRecoil = { value: 0.0 };
    const uRecoilWave = { value: 0.0 };
    const uStubDroop = { value: 0.0 };
    const uSnapProg = { value: 0.0 };
    const uDropL = { value: 0.0 };
    const uDropR = { value: 0.0 };
    const uSplashAge = { value: 0.0 };
    const uSplashPeak = { value: 0.0 };
    const uSparkAmt = { value: 0.0 };
    const uDrama = { value: 0.0 };
    const uMotionT = { value: 0.0 };
    const uWindT = { value: 0.0 };
    const uWindAlpha = { value: 1.0 };
    const uWindB2 = { value: 0.0 };

    const sunDir = [-0.21, 0.148, -0.966];

    const stage = ctx.stage({
      fov: 36,
      near: 0.4,
      far: 360,
      ibl: "none",
      env: "natural",
      envIntensity: 1.25,
      bounceColor: 0x3b4d63,
      bounceStrength: 0.28,
      shadow: {
        size: 2048,
        extent: 44,
        near: 4,
        far: 120,
        dir: [-0.22, 0.42, -0.88],
        target: [0, 4.5, 0],
        dist: 58,
        bias: 0.0009,
        radius: 2.0,
        auto: true,
      },
      fog: {
        color: 0x1e2c3b,
        density: 0.0052,
        height: 0.068,
        base: WATER_Y,
        sunColor: 0xeed9bc,
        sunExp: 5.2,
        sunStrength: 0.72,
      },
      samples: 4,
      aa: "fxaa",
    });

    stage.setLight({
      dir: sunDir,
      color: [1.0, 0.89, 0.74],
      intensity: 3.35,
      sky: [0.24, 0.35, 0.49],
      ground: [0.09, 0.13, 0.18],
      rim: [0.98, 0.86, 0.70],
    });

    // ── 1. Dramatic Backlit Pacific Northwest Dawn-Slit Sky Pass ───────────────────────────
    const bgPass = ctx.gfx.pass(
      `${GLSL_MATH}
       uniform vec3 uFw, uRt, uUp, uSunDir;
       uniform float uTan, uAsp, uWindT, uDrama;
       void main() {
         vec2 ndc = vUv * 2.0 - 1.0;
         vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
         float elev = clamp(rd.y, -0.05, 1.0);
         float sDot = max(dot(rd, normalize(uSunDir)), 0.0);

         // Evolving marine mood: bright hazy silver-amber morning (B0) -> stark cool slate-indigo storm break (B2)
         vec3 zenithCol = mix(vec3(0.038, 0.058, 0.082), vec3(0.008, 0.019, 0.042), uDrama);
         vec3 midCol = mix(vec3(0.155, 0.195, 0.232), vec3(0.034, 0.068, 0.120), uDrama);
         vec3 horizCol = mix(vec3(0.92, 0.85, 0.74), vec3(0.75, 0.82, 0.88), uDrama * 0.76);

         vec3 col = mix(horizCol, midCol, smoothstep(0.0, mix(0.17, 0.155, uDrama), elev));
         col = mix(col, zenithCol, smoothstep(mix(0.11, 0.095, uDrama), mix(0.46, 0.40, uDrama), elev));

         // Focused bright backlit strait glow directly behind the severed central span
         float lowBand = exp(-pow(max(elev - 0.018, 0.0) / mix(0.082, 0.080, uDrama), 1.68));
         float horizBeam = pow(sDot, mix(3.8, 4.8, uDrama)) * lowBand;
         float sunHalo = pow(sDot, 22.0) * smoothstep(-0.01, 0.08, elev);
         float sunCore = pow(sDot, 160.0) * smoothstep(0.0, 0.05, elev);
         vec3 beamTint = mix(vec3(1.06, 0.89, 0.65), vec3(0.84, 0.91, 0.98), uDrama * 0.72);
         vec3 coreTint = mix(vec3(1.62, 1.40, 1.08), vec3(1.38, 1.45, 1.54), uDrama * 0.65);
         col += beamTint * (horizBeam * (0.76 + 0.24 * uDrama) + sunHalo * 0.64);
         col += coreTint * sunCore * 0.88;

         // Sculpted fast-sheared horizontal stratus cloud deck drifting steadily left -> right
         if (rd.y > 0.012) {
           float dist = 16.0 / (rd.y + 0.065);
           vec2 cp = rd.xz * dist * vec2(0.036, 0.095);
           cp.x -= uWindT * 0.085;
           float w = mWarpFbm(cp * 0.9 + vec2(1.4, -0.6), 0.72);
           float deck = mFbm2(vec2(cp.x * 1.35 + w * 0.65, cp.y * 2.15 - w * 0.3), 5);
           float stratus = smoothstep(mix(0.40, 0.30, uDrama), mix(0.78, 0.69, uDrama), deck) * smoothstep(0.036, 0.145, elev) * (1.0 - smoothstep(0.55, 0.92, elev));
           // Darker storm bellies above, bright gilded-to-silver backlit cloud seams hovering near the horizon break
           vec2 cpSun = cp + vec2(0.06, 0.22);
           float dSun = mFbm2(vec2(cpSun.x * 1.35 + w * 0.65, cpSun.y * 2.15), 4);
           float silverRim = clamp((deck - dSun) * 2.6 + 0.28, 0.0, 1.0) * lowBand;
           vec3 cloudDark = mix(vec3(0.058, 0.078, 0.100), vec3(0.011, 0.025, 0.049), uDrama);
           vec3 cloudRim = mix(vec3(1.14, 0.95, 0.70), vec3(0.88, 0.94, 1.02), uDrama * 0.72) * (0.46 + 0.88 * pow(sDot, 3.0));
           vec3 cloudCol = mix(cloudDark, cloudRim, clamp(silverRim * 0.90, 0.0, 1.0));
           col = mix(col, cloudCol, stratus * mix(0.76, 0.90, uDrama));
         }

         // Soft atmospheric cooling below horizon (fallback edge safety)
         if (rd.y < 0.0) {
           col = mix(horizCol * 0.45, vec3(0.018, 0.032, 0.052), smoothstep(0.0, -0.05, rd.y));
         }
         o = vec4(col, 1.0);
       }`,
      {
        uFw: new THREE.Vector3(0, 0, -1),
        uRt: new THREE.Vector3(1, 0, 0),
        uUp: new THREE.Vector3(0, 1, 0),
        uSunDir: new THREE.Vector3(...sunDir),
        uTan: 0.32,
        uAsp: 16 / 9,
        uWindT,
        uDrama,
      }
    );

    // ── 2. Puget Sound Planar Mirror Water with Wind Chop & Collapse Impact Shock-Rings ───
    const refl = stage.reflection({ planeY: WATER_Y, scale: 0.5 });
    const waterGeo = trackGeo(new THREE.PlaneGeometry(460, 380, 1, 1));
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM,
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uWindT,
        uSplashAge,
        uSplashPeak,
        uDrama,
      },
      shade: `
        vec2 xz = vWorld.xz;
        float camDist = length(uCamPos - vWorld);
        // Multi-directional sharp-crested Puget Sound ~42 mph wind chop (distinct wave slopes & broken glint blades)
        mat2 rotA = mat2(0.88, 0.47, -0.47, 0.88);
        mat2 rotB = mat2(0.81, -0.59, 0.59, 0.81);
        vec2 driftA = vec2(xz.x - uWindT * 1.65, xz.y * 1.38);
        vec2 driftB = rotA * vec2(xz.x - uWindT * 2.15, xz.y * 1.68);
        vec2 driftC = rotB * vec2(xz.x - uWindT * 2.75, xz.y * 2.12);
        vec2 gWave = filteredWaveGrad(driftA, uWindT * 0.92, camDist, 0.38) * 0.88;
        vec2 gCross = (transpose(rotA) * filteredWaveGrad(driftB, uWindT * 1.28, camDist, 0.84)) * 0.68;
        vec2 gFacet = (transpose(rotB) * filteredWaveGrad(driftC, uWindT * 1.76, camDist, 1.66)) * 0.54;

        // Steep asymmetric trochoidal crossing wind-swell ribs cleanly attenuated toward horizon to avoid aliasing
        vec2 gRidge = vec2(0.0);
        float swellEnv = smoothstep(195.0, 18.0, camDist);
        float midEnv = smoothstep(138.0, 14.0, camDist);
        float wPh1 = dot(xz, vec2(0.24, 1.18)) - uWindT * 1.85 + mNoise2(xz * 0.16) * 2.1;
        float wPh2 = dot(xz, vec2(-0.31, 1.54)) - uWindT * 2.25 + mNoise2(xz * 0.23 + 4.3) * 1.9;
        float wPh3 = dot(xz, vec2(0.48, 2.42)) - uWindT * 2.95 + mNoise2(xz * 0.36 - 2.7) * 1.7;
        float wPh4 = dot(xz, vec2(-0.56, 3.28)) - uWindT * 3.55 + mNoise2(xz * 0.52 + 8.1) * 1.5;
        gRidge += vec2(0.24, 1.18) * cos(wPh1) * (1.0 + 0.58 * sin(wPh1)) * 0.042 * swellEnv;
        gRidge += vec2(-0.31, 1.54) * cos(wPh2) * (1.0 + 0.54 * sin(wPh2)) * 0.032 * swellEnv;
        gRidge += vec2(0.48, 2.42) * cos(wPh3) * (1.0 + 0.52 * sin(wPh3)) * 0.024 * midEnv;
        gRidge += vec2(-0.56, 3.28) * cos(wPh4) * (1.0 + 0.48 * sin(wPh4)) * 0.017 * midEnv;

        // High-frequency crisp directional capillary wavelet facets carving sparkling backlit micro-ledges
        float capFade = smoothstep(130.0, 14.0, camDist);
        vec2 cp1 = vec2(xz.x * 1.05 - uWindT * 1.95, xz.y * 3.05);
        float c0 = mNoise2(cp1);
        float cx = mNoise2(cp1 + vec2(0.14, 0.0));
        float cz = mNoise2(cp1 + vec2(0.0, 0.14));
        vec2 gCap = vec2(cx - c0, (cz - c0) * 1.65) * 0.48 * capFade;
        vec2 cp2 = rotA * vec2(xz.x * 2.35 - uWindT * 2.75, xz.y * 4.85);
        float f0 = mNoise2(cp2);
        vec2 gMicro = vec2(mNoise2(cp2 + vec2(0.16, 0.0)) - f0, (mNoise2(cp2 + vec2(0.0, 0.16)) - f0) * 1.35) * 0.34 * smoothstep(88.0, 12.0, camDist);
        vec2 grad = gWave + gCross + gFacet + gRidge + gCap + gMicro;

        // Expanding organically broken impact swells & lacy backlit foam rings radiated by the twin fallen span halves
        float foam = 0.0;
        float ringWarp = (mFbm2(vec2(xz.x * 0.11 - uWindT * 0.18, xz.y * 0.18), 3) - 0.5) * 4.4;
        if (uSplashAge > 0.002) {
          float age = uSplashAge;
          vec2 centers[2];
          centers[0] = vec2(-4.4, 0.15);
          centers[1] = vec2(5.1, -0.25);
          for (int i = 0; i < 2; i++) {
            float localAge = max(0.0, age - float(i) * 0.10);
            if (localAge <= 0.001) continue;
            vec2 rel = (xz - centers[i]) * vec2(0.76, 1.32);
            float dist = length(rel) + ringWarp * smoothstep(2.0, 18.0, length(rel));
            vec2 rDir = rel / max(length(rel), 0.08);
            float frontR = 2.6 + localAge * 17.5;
            float behind = smoothstep(frontR + 2.2, frontR - 1.4, dist);
            float tailEnv = exp(-max(0.0, frontR - dist) / (4.4 + localAge * 3.8));
            float fadeT = exp(-localAge * 0.62) * smoothstep(0.0, 0.09, localAge);
            float chopBreak = 0.42 + 0.58 * mNoise2(xz * 0.42 - vec2(uWindT * 0.65, 0.0));
            float ringWave = sin((frontR - dist) * 1.65) * chopBreak;
            grad += rDir * ringWave * behind * tailEnv * fadeT * 0.30;

            float fNoise = mFbm2(vec2(xz.x * 0.42 - uWindT * 0.38, xz.y * 0.78), 4);
            float leadRing = exp(-pow((dist - frontR) / (0.85 + localAge * 0.65), 2.0)) * smoothstep(0.26, 0.82, fNoise);
            float secRing = exp(-pow((dist - frontR * 0.68) / (1.05 + localAge * 0.58), 2.0)) * smoothstep(0.32, 0.86, fNoise) * 0.62;
            float thirdRing = exp(-pow((dist - frontR * 0.40) / (1.15 + localAge * 0.48), 2.0)) * smoothstep(0.38, 0.88, fNoise) * 0.36;
            float boilCore = exp(-(dist * dist) / (26.0 + localAge * 24.0)) * smoothstep(0.28, 0.80, fNoise) * exp(-localAge * 0.60);
            foam += (leadRing * 0.88 + secRing + thirdRing + boilCore * 1.15) * fadeT;
          }
        }

        // Grounded broken sea-foam collars & leeward tidal swirl tails hugging both concrete tower caisson piers
        float surfN = mFbm2(xz * 1.15 - vec2(uWindT * 0.85, 0.0), 4);
        for (int p = 0; p < 2; p++) {
          float px = p == 0 ? -${TOWER_X.toFixed(2)} : ${TOWER_X.toFixed(2)};
          vec2 dPier = xz - vec2(px, 0.0);
          vec2 pr = (dPier - vec2(0.18, 0.0)) * vec2(0.45, 0.28);
          float pd = length(pr) + (surfN - 0.5) * 0.24;
          float innerCollar = exp(-pow((pd - 1.06) / 0.16, 2.0)) * smoothstep(0.24, 0.72, surfN);
          float outerRipple = exp(-pow((pd - 1.38) / 0.19, 2.0)) * smoothstep(0.40, 0.82, surfN) * 0.48;
          // Subtle current drift lace trailing downstream rightward off each pier flank
          float wakeX = smoothstep(0.5, 2.2, dPier.x) * exp(-max(0.0, dPier.x - 1.4) * 0.18);
          float wakeZ = exp(-pow(abs(dPier.y) - 1.45 - max(0.0, dPier.x) * 0.12, 2.0) / 0.95);
          float wakeTail = wakeX * wakeZ * smoothstep(0.38, 0.82, surfN) * 0.36;
          foam += innerCollar * 0.74 + outerRipple + wakeTail;
        }
        // Subtle lacy whitecap shoreline breakup along flanking coastal headland beaches
        float shoreEdge = abs(xz.x) - (29.0 + abs(xz.y + 4.0) * 0.16 + (surfN - 0.5) * 2.8);
        float shoreBand = exp(-pow(shoreEdge / 1.15, 2.0)) * smoothstep(-36.0, -10.0, xz.y) * smoothstep(26.0, 4.0, xz.y);
        foam += shoreBand * smoothstep(0.34, 0.80, surfN) * 0.58;
        // Sparse wind-sheared backlit micro-whitecap flecks catching the steepest wind-chop crests
        float crestWind = smoothstep(0.19, 0.34, length(grad) + max(0.0, grad.y) * 0.28);
        float steepCap = crestWind * smoothstep(0.58, 0.86, surfN) * smoothstep(115.0, 20.0, camDist);
        foam += steepCap * 0.32;
        foam = clamp(foam, 0.0, 1.0);

        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 V = normalize(uCamPos - vWorld);
        vec3 L = normalize(uSunDir);
        float ndv = max(dot(N, V), 0.001);
        float fres = clamp(0.024 + 0.952 * pow(1.0 - ndv, 4.45), 0.024, 0.97);

        // Crisp planar reflection displaced strongly along foreshortened wave slopes to carve dark trough bars across sun path
        vec4 rp = uReflMatrix * vec4(vWorld, 1.0);
        vec2 ruv = rp.xy / max(rp.w, 1e-4);
        vec2 distAmt = vec2(grad.x * 0.072, grad.y * 0.168) * (1.0 / (1.0 + camDist * 0.0105));
        vec2 uv0 = clamp(ruv + distAmt, vec2(0.002), vec2(0.998));
        vec3 reflCol = texture(uReflMap, uv0).rgb * 0.72;
        reflCol += texture(uReflMap, clamp(uv0 + vec2(0.0018, 0.0032), vec2(0.002), vec2(0.998))).rgb * 0.14;
        reflCol += texture(uReflMap, clamp(uv0 - vec2(0.0018, 0.0028), vec2(0.002), vec2(0.998))).rgb * 0.14;
        // Rich chiaroscuro contrast between shadowed wave faces turned cameraward and dawn-lit crest backs
        float waveShade = clamp(0.76 + (-grad.y) * 1.15, 0.46, 1.24);
        reflCol *= mix(0.66, 0.96, smoothstep(14.0, 96.0, camDist)) * mix(1.0, waveShade, smoothstep(160.0, 20.0, camDist) * 0.72);

        // Deep cold Puget Sound pelagic indigo body + subtle cool scatter near sun angle
        vec3 deepCol = mix(vec3(0.015, 0.026, 0.037), vec3(0.005, 0.014, 0.029), uDrama);
        vec3 shallowScatter = vec3(0.026, 0.060, 0.088) * pow(max(dot(-V, L), 0.0), 4.0) * (0.36 + 0.18 * uDrama);
        vec3 waterCol = mix(deepCol + shallowScatter, reflCol, fres);

        // Crisp micro-faceted dual-lobe backlit solar sparkle slicing sharply straight under the central gap
        float glint = sparkleGlint(N, L, V, camDist, 104.0, 580.0);
        vec3 Hsun = normalize(L + V);
        float microSpark = pow(max(dot(N, Hsun), 0.0), 680.0) * smoothstep(142.0, 18.0, camDist) * 1.95;
        float crestRim = pow(max(dot(N, Hsun), 0.0), 110.0) * smoothstep(0.04, 0.24, -grad.y) * smoothstep(145.0, 18.0, camDist) * 0.52;
        vec3 sunCol = mix(vec3(1.08, 0.90, 0.67), vec3(0.84, 0.91, 0.98), uDrama * 0.70);
        waterCol += sunCol * (glint * (0.58 + 0.24 * uDrama) + microSpark + crestRim);

        // Crisp subtle cross-wind streak mottling across mid-strait sheen
        float slick = smoothstep(0.32, 0.78, mAnisoGrain(xz * 0.17 - vec2(uWindT * 0.16, 0.0), vec2(14.0, 1.0), 0.30));
        waterCol *= (0.82 + 0.28 * slick);

        // Luminous sky-lit saltwater impact foam & wakes
        vec3 foamCol = mix(vec3(0.36, 0.46, 0.58), vec3(1.06, 0.98, 0.89), 0.52 + 0.48 * pow(max(dot(vec3(0.0, 1.0, 0.0), normalize(L + V)), 0.0), 1.8));
        waterCol = mix(waterCol, foamCol, foam * 0.86);

        // Grounding dark contact occlusion directly adjacent to the two concrete caisson piers
        float pAO = contactDiscAO(vWorld, vec3(-${TOWER_X.toFixed(2)}, 0.0, 0.0), vec3(0.0, 1.0, 0.0), 2.5, 2.8, 0.68)
                  * contactDiscAO(vWorld, vec3(${TOWER_X.toFixed(2)}, 0.0, 0.0), vec3(0.0, 1.0, 0.0), 2.5, 2.8, 0.68);
        waterCol *= pAO;

        // Subtle atmospheric horizon dissolve into mist slit
        float hFog = smoothstep(78.0, 240.0, camDist);
        float sunFwd = pow(max(dot(-V, L), 0.0), 3.0);
        vec3 hWarm = mix(vec3(0.68, 0.67, 0.64), vec3(0.90, 0.82, 0.70), sunFwd);
        vec3 hCool = mix(vec3(0.42, 0.52, 0.62), vec3(0.75, 0.82, 0.88), sunFwd);
        vec3 horizonTint = mix(hWarm, hCool, uDrama * 0.78);
        waterCol = mix(stageFog(waterCol, vWorld), horizonTint, hFog * 0.92);
        o = vec4(waterCol, 1.0);
      `,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(0, WATER_Y, -46);
    waterMesh.userData.noShadow = true;
    stage.add(waterMesh);

    // ── 3. Sculpted Puget Sound Headlands & Layered Misty Background Fjord Ridges ─────────
    const headlandMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        float gA = mTriplanarFbm(vWorld, vNormal, 0.085);
        float gB = mTriplanarFbm(vWorld, vNormal, 0.31);
        float gC = mTriplanarFbm(vWorld, vNormal, 0.92);
        float crack = 1.0 - smoothstep(0.0, 0.14, abs(sin((vWorld.x + vWorld.z * 0.8) * 1.45 + gB * 4.2)));
        float strata = smoothstep(0.22, 0.82, sin(vWorld.y * 2.65 + gA * 4.1 + gB * 1.4) * 0.5 + 0.5);
        float ledgeDark = 1.0 - smoothstep(0.02, 0.18, abs(fract(vWorld.y * 0.62 + gA * 0.55) - 0.5));
        float wet = 1.0 - smoothstep(0.0, 1.65 + (gB - 0.5) * 0.45, vWorld.y);
        float slope = 1.0 - max(vNormal.y, 0.0);
        float steep = smoothstep(0.26, 0.64, slope + (gB - 0.5) * 0.34 + (gC - 0.5) * 0.14);
        float scree = smoothstep(0.18, 0.52, gB) * (1.0 - smoothstep(0.4, 4.6, vWorld.y)) * (1.0 - wet * 0.5);
        vec3 basalt = vec3(0.028, 0.036, 0.044) * (0.58 + gA * 0.44 + strata * 0.28 + (gC - 0.5) * 0.20);
        basalt *= (1.0 - crack * 0.42 - ledgeDark * 0.30);
        vec3 mossDuff = mix(vec3(0.011, 0.024, 0.022), vec3(0.026, 0.036, 0.028), gB);
        vec3 bracken = vec3(0.042, 0.039, 0.030) * (0.72 + gC * 0.46);
        vec3 veg = mix(mossDuff, bracken, smoothstep(0.56, 0.84, gA * 0.65 + gC * 0.35) * 0.48);
        vec3 col = mix(veg, basalt, steep);
        col = mix(col, vec3(0.046, 0.050, 0.054) * (0.68 + gC * 0.52), scree * 0.58);
        // Shadowed under-grove mottling matching Puget Sound timber slopes
        float canopyShadow = 0.58 + 0.42 * smoothstep(0.28, 0.76, mTriplanarFbm(vWorld + vec3(11.3, 0.0, 5.7), vNormal, 0.22));
        col *= mix(canopyShadow, 1.0, steep * 0.72) * (1.0 - wet * 0.62);
        s.albedo = col;
        s.roughness = mix(clamp(0.90 + (gC - 0.5) * 0.14 - steep * 0.08, 0.62, 0.98), 0.17, wet);
        vec3 nCoarse = mPerturbNormal3(vWorld, vNormal, 0.52, 0.34);
        s.normal = mPerturbNormal3(vWorld, nCoarse, 1.85, 0.24);
        s.ao = (smoothstep(-0.3, 4.6, vWorld.y) * 0.46 + 0.54) * (1.0 - crack * 0.26 - ledgeDark * 0.20);
      `,
    });
    const headDataL = buildHeadlandGeo(-1, 11);
    const headDataR = buildHeadlandGeo(1, 29);
    const headL = new THREE.Mesh(trackGeo(headDataL.geo), headlandMat);
    const headR = new THREE.Mesh(trackGeo(headDataR.geo), headlandMat);
    headL.userData.noShadow = headR.userData.noShadow = true;
    stage.add(headL, headR);

    // Instanced faceted dark coastal basalt rock outcrops & intertidal boulders breaking up both headlands
    const allRocks = [...headDataL.rocks, ...headDataR.rocks];
    const rockMat = stage.material({
      instanced: true,
      extraFrag: GLSL_MATH,
      attributes: "in float aShade;",
      varyings: "out float vShade;",
      displace: "vShade = aShade;",
      surface: `
        float g = mTriplanarFbm(vWorld, vNormal, 0.85);
        float wet = 1.0 - smoothstep(-0.1, 1.35 + (g - 0.5) * 0.3, vWorld.y);
        float topMoss = smoothstep(0.58, 0.90, vNormal.y) * smoothstep(1.6, 3.8, vWorld.y) * smoothstep(0.32, 0.76, g);
        vec3 stone = vec3(0.026, 0.033, 0.041) * (0.64 + vShade * 0.42 + g * 0.32);
        vec3 moss = vec3(0.015, 0.029, 0.024) * (0.72 + g * 0.40);
        s.albedo = mix(stone, moss, topMoss * 0.65) * (1.0 - wet * 0.64);
        s.roughness = mix(0.86, 0.16, wet);
        s.normal = mPerturbNormal3(vWorld, vNormal, 2.4, 0.16);
        float facetAO = 0.58 + 0.42 * smoothstep(-0.35, 0.78, vNormal.y);
        s.ao = facetAO * (0.56 + 0.44 * smoothstep(-0.2, 2.0, vWorld.y));
      `,
    });
    for (let rv = 0; rv < 2; rv++) {
      const bucket = allRocks.filter((r) => r.variant === rv);
      if (bucket.length === 0) continue;
      const rGeo = trackGeo(buildRockOutcropGeo(71 + rv * 53));
      const rField = createInstancedField(
        rGeo,
        rockMat,
        bucket.length,
        (i, c, api) => {
          const r = bucket[i];
          api.pos(r.x, r.y, r.z).rot(r.rx, r.ry, r.rz).scale(r.sx, r.sy, r.sz).attr("aShade", c, r.shade);
        },
        { extraAttrs: { aShade: 1 }, castShadow: false, receiveShadow: false }
      );
      rField.userData.noShadow = true;
      stage.add(rField);
    }

    // Three instanced asymmetric irregular Pacific Northwest evergreen silhouette variants crowning both bluffs
    const allTrees = [...headDataL.trees, ...headDataR.trees];
    const coniferMat = stage.material({
      instanced: true,
      attributes: "in float aShade;",
      varyings: "out float vShade; out float vCrownH; out float vCrownRad;",
      displace: "vShade = aShade; vCrownH = clamp(pos.y, 0.0, 1.0); vCrownRad = clamp(length(pos.xz), 0.0, 1.2);",
      surface: `
        vec3 deepPine = vec3(0.008, 0.018, 0.022);
        vec3 coastalFir = vec3(0.022, 0.041, 0.039);
        float tipLift = 0.56 + 0.44 * smoothstep(0.08, 0.94, vCrownH) * (0.72 + 0.28 * vCrownRad);
        s.albedo = mix(deepPine, coastalFir, vShade) * tipLift;
        s.roughness = 0.93;
        s.ao = 0.34 + 0.66 * smoothstep(0.08, 0.92, vCrownH) * (0.62 + 0.38 * smoothstep(0.12, 0.9, vCrownRad));
      `,
    });
    for (let v = 0; v < 3; v++) {
      const bucket = allTrees.filter((t) => t.variant === v);
      if (bucket.length === 0) continue;
      const vGeo = trackGeo(buildConiferSilhouetteGeo(v, 307 + v * 131));
      const field = createInstancedField(
        vGeo,
        coniferMat,
        bucket.length,
        (i, c, api) => {
          const t = bucket[i];
          api.pos(t.x, t.y, t.z).rot(t.tiltX, t.rot, t.tiltZ).scale(t.rx, t.h, t.rz).attr("aShade", c, t.shade);
        },
        { extraAttrs: { aShade: 1 }, castShadow: false, receiveShadow: false }
      );
      field.userData.noShadow = true;
      stage.add(field);
    }

    const ridgeConfigs = [
      { z: -78, w: 185, base: 1.6, peak: 11.8, seed: 2.1, tint: [0.055, 0.082, 0.108], mist: 0.46 },
      { z: -134, w: 255, base: 2.8, peak: 18.5, seed: 5.4, tint: [0.115, 0.148, 0.182], mist: 0.68 },
      { z: -206, w: 340, base: 4.5, peak: 26.0, seed: 8.9, tint: [0.22, 0.255, 0.29], mist: 0.84 },
    ];
    for (const rc of ridgeConfigs) {
      const rGeo = trackGeo(buildDistantRidgeGeo(rc.z, rc.w, rc.base, rc.peak, rc.seed));
      const rMat = stage.material({
        extraFrag: GLSL_MATH,
        uniforms: {
          uTint: { value: new THREE.Vector3(...rc.tint) },
          uMist: { value: rc.mist },
          uDrama: uDrama,
        },
        shade: `
          float tex = mFbm2(vWorld.xy * 0.11, 3);
          float hFade = smoothstep(-0.2, 8.5, vWorld.y);
          vec3 V = normalize(vWorld - uCamPos);
          float sGlow = pow(max(dot(V, normalize(uSunDir)), 0.0), 4.0);
          vec3 hazeWarm = mix(vec3(0.56, 0.58, 0.60), vec3(0.92, 0.83, 0.70), 0.38 + 0.54 * sGlow);
          vec3 hazeCool = mix(vec3(0.30, 0.40, 0.52), vec3(0.75, 0.82, 0.88), 0.32 + 0.58 * sGlow);
          vec3 hazeCol = mix(hazeWarm, hazeCool, uDrama * 0.78);
          vec3 body = uTint * mix(vec3(1.06, 1.00, 0.94), vec3(0.70, 0.83, 0.98), uDrama) * (0.82 + tex * 0.32) * (0.78 + 0.22 * hFade);
          vec3 col = mix(body, hazeCol, clamp(uMist + (1.0 - hFade) * 0.28 + sGlow * 0.18, 0.0, 0.94));
          // Delicate crisp silver backlit ridge rim separating layered fjord depth planes
          float topMask = smoothstep(0.32, 0.0, vUv.y);
          col += vec3(0.55, 0.50, 0.44) * topMask * sGlow * (1.0 - uMist * 0.65) * 0.28;
          o = vec4(col, 1.0);
        `,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.userData.noShadow = true;
      stage.add(rMesh);
    }

    // ── 4. Twin Cruciform Steel Suspension Towers, Caisson Piers & Concrete Anchorages ────
    const { steelGeo, pierGeo } = buildSuspensionTowerGeos();
    trackGeo(steelGeo);
    trackGeo(pierGeo);
    const anchorGeo = trackGeo(buildAnchorageGeo());

    const steelStaticMat = stage.material({
      extraFrag: GLSL_MATH,
      specularAA: 0.78,
      surface: `
        float g = mTriplanarFbm(vWorld, vNormal, 0.55);
        float fine = mNoise3(vWorld * 5.2);
        float isVert = 1.0 - smoothstep(0.72, 0.94, abs(vNormal.y));
        // Crisp horizontal riveted plate-lift field-splice seams & delicate beveled shoulder normals
        float liftU = fract(vWorld.y * 0.62);
        float liftSeam = (1.0 - smoothstep(0.018, 0.052, abs(liftU - 0.5))) * isVert;
        float liftLip = (smoothstep(0.45, 0.49, liftU) - smoothstep(0.51, 0.55, liftU)) * isVert;
        float rivetBand = (1.0 - smoothstep(0.045, 0.095, abs(liftU - 0.5))) * isVert;
        float streak = smoothstep(0.42, 0.84, mAnisoGrain(vec2((vWorld.x + vWorld.z) * 3.4, vWorld.y * 0.36), vec2(1.0, 16.0), 0.22)) * isVert;
        float underShade = 1.0 - smoothstep(-0.15, -0.78, vNormal.y) * 0.44;
        float baseDamp = 1.0 - smoothstep(1.8, 3.3, vWorld.y);
        vec3 painted = vec3(0.072, 0.094, 0.118) * (0.88 + g * 0.18 + (fine - 0.5) * 0.04);
        painted *= (1.0 - liftSeam * 0.42 - streak * 0.14 - baseDamp * 0.24) * underShade;
        painted += vec3(0.028, 0.034, 0.040) * rivetBand * (0.4 + 0.6 * fine);
        s.albedo = painted;
        s.roughness = clamp(0.32 + (g - 0.5) * 0.14 + liftSeam * 0.24 + streak * 0.08 - baseDamp * 0.08, 0.18, 0.68);
        s.metallic = 0.84;
        vec3 pN = mPerturbNormal3(vWorld, vNormal, 4.6, 0.018);
        s.normal = normalize(pN + vec3(0.0, liftLip * 0.26, 0.0));
        s.ao = pow(clamp(vCavity, 0.0, 1.0), 1.50) * (0.48 + 0.52 * smoothstep(1.6, 5.6, vWorld.y));
      `,
    });

    const concreteMat = stage.material({
      extraFrag: GLSL_MATH,
      specularAA: 0.64,
      surface: `
        float g = mTriplanarFbm(vWorld, vNormal, 0.48);
        float fine = mNoise3(vWorld * 6.2) - 0.5;
        float isVert = 1.0 - smoothstep(0.72, 0.94, abs(vNormal.y));
        // Crisp horizontal board-formwork lift seams, vertical panel tie joints & beveled normal lip highlights
        float liftU = fract(vWorld.y * 2.55);
        float liftSeam = (1.0 - smoothstep(0.022, 0.078, abs(liftU - 0.5))) * isVert;
        float liftLip = (smoothstep(0.42, 0.48, liftU) - smoothstep(0.52, 0.58, liftU)) * isVert;
        float panelU = fract((vWorld.x + vWorld.z) * 1.18);
        float panelSeam = (1.0 - smoothstep(0.018, 0.055, abs(panelU - 0.5))) * isVert;
        float streak = smoothstep(0.34, 0.80, mAnisoGrain(vec2((vWorld.x + vWorld.z) * 2.1, vWorld.y * 0.45), vec2(1.0, 14.0), 0.26)) * isVert;
        float underShade = 1.0 - smoothstep(-0.12, -0.72, vNormal.y) * 0.48;
        float topRim = smoothstep(0.68, 0.96, vNormal.y) * 0.14;
        float wet = 1.0 - smoothstep(-0.02, 0.88, vWorld.y + (g - 0.5) * 0.22);
        float saltLine = exp(-pow((vWorld.y - 0.98 + (g - 0.5) * 0.14) / 0.13, 2.0)) * 0.24;
        vec3 dryCol = vec3(0.168, 0.180, 0.192) * (0.84 + g * 0.24 + fine * 0.08 + topRim);
        dryCol *= (1.0 - liftSeam * 0.42 - panelSeam * 0.24 - streak * 0.22) * underShade;
        dryCol += vec3(0.15, 0.16, 0.162) * saltLine;
        s.albedo = mix(dryCol, dryCol * vec3(0.24, 0.30, 0.29), wet * 0.88);
        s.roughness = mix(clamp(0.86 + (g - 0.5) * 0.12 + liftSeam * 0.10, 0.64, 0.97), 0.14, wet);
        vec3 pN = mPerturbNormal3(vWorld, vNormal, 2.2, 0.09);
        s.normal = normalize(pN + vec3(0.0, liftLip * 0.30, 0.0));
        s.ao = pow(clamp(vCavity, 0.0, 1.0), 1.55) * (0.64 + 0.36 * smoothstep(0.0, 1.45, vWorld.y));
      `,
    });

    const beaconGeo = trackGeo(new THREE.SphereGeometry(0.13, 12, 12));
    const beaconMat = stage.material({
      uniforms: { uMotionT },
      shade: `
        float pulse = 0.72 + 0.28 * sin(uMotionT * 1.9 + vWorld.x * 0.2);
        o = vec4(vec3(2.8, 0.78, 0.36) * pulse, 1.0);
      `,
    });

    for (const side of [-1, 1]) {
      const tx = side * TOWER_X;
      const tMesh = new THREE.Mesh(steelGeo, steelStaticMat);
      tMesh.position.set(tx, 0, 0);
      const pMesh = new THREE.Mesh(pierGeo, concreteMat);
      pMesh.position.set(tx, 0, 0);
      const bMesh = new THREE.Mesh(beaconGeo, beaconMat);
      bMesh.position.set(tx, TOWER_TOP + 0.42, 0);
      bMesh.userData.noShadow = true;
      stage.add(tMesh, pMesh, bMesh);

      const aMesh = new THREE.Mesh(anchorGeo, concreteMat);
      aMesh.position.set(side * ANCHOR_X, 0, 0);
      if (side < 0) aMesh.rotation.y = Math.PI;
      stage.add(aMesh);
    }

    // ── 5. Built-Up Steel H-Girder Deck (Side Spans + Intact Stubs + Severed Plunging Halves)
    const sideDeckL = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(-ANCHOR_X, -TOWER_X, 18)), steelStaticMat);
    sideDeckL.position.y = DECK_Y;
    const sideDeckR = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(TOWER_X, ANCHOR_X, 18)), steelStaticMat);
    sideDeckR.position.y = DECK_Y;
    stage.add(sideDeckL, sideDeckR);

    const makeDeckDynMat = (modeTag) =>
      stage.material({
        extraVert: BRIDGE_MATH_GLSL,
        extraFrag: GLSL_MATH,
        uniforms: {
          uGallop,
          uTwist,
          uStubDroop,
          uRecoil,
          uRecoilWave,
          uDrop: modeTag === "fallL" ? uDropL : modeTag === "fallR" ? uDropR : { value: 0 },
          uMotionT,
          uSnapProg,
        },
        varyings: "out float vShearGlow; out float vDeckLocalZ;",
        specularAA: 0.76,
        displace: `
          vDeckLocalZ = abs(pos.z);
          float dy = 0.0;
          float tw = 0.0;
          evalMainDeckMotion(pos.x, dy, tw);
          ${
            modeTag === "stub"
              ? `
            float cutDist = abs(pos.x) - ${(GAP_HALF_X + 0.18).toFixed(2)};
            vShearGlow = (1.0 - smoothstep(-0.25, 0.48, cutDist)) * uStubDroop;
            float tipDrop = 0.0;
            float tipTwist = 0.0;
            evalStubTipHinge(pos.x, tipDrop, tipTwist);
            tw += tipTwist;
            float cs = cos(tw), sn = sin(tw);
            vec2 yz = vec2(pos.y * cs - pos.z * sn, pos.y * sn + pos.z * cs);
            vec2 nyz = vec2(nrm.y * cs - nrm.z * sn, nrm.y * sn + nrm.z * cs);
            pos.y = S1_DECK_Y + dy + yz.x + tipDrop;
            pos.z = yz.y;
            nrm = normalize(vec3(nrm.x, nyz.x, nyz.y));
          `
              : modeTag === "fallL"
                ? `
            float fd = uDrop;
            float cs = cos(tw), sn = sin(tw);
            vec2 yz = vec2(pos.y * cs - pos.z * sn, pos.y * sn + pos.z * cs);
            vec2 nyz = vec2(nrm.y * cs - nrm.z * sn, nrm.y * sn + nrm.z * cs);
            vec3 lp = vec3(pos.x, dy + yz.x, yz.y);
            vec3 ln = normalize(vec3(nrm.x, nyz.x, nyz.y));
            // Hinge & tumble violently nose-down near center fracture line toward Puget Sound
            vec3 piv = vec3(-4.8, 0.0, 0.0);
            vec3 rel = lp - piv;
            float pitchZ = -fd * 0.68;
            float rollX = fd * 1.38;
            float cz = cos(pitchZ), sz = sin(pitchZ);
            rel.xy = vec2(rel.x * cz - rel.y * sz, rel.x * sz + rel.y * cz);
            ln.xy = vec2(ln.x * cz - ln.y * sz, ln.x * sz + ln.y * cz);
            float cx = cos(rollX), sx = sin(rollX);
            rel.yz = vec2(rel.y * cx - rel.z * sx, rel.y * sx + rel.z * cx);
            ln.yz = vec2(ln.y * cx - ln.z * sx, ln.y * sx + ln.z * cx);
            pos = piv + rel + vec3(fd * 1.15, S1_DECK_Y - fd * fd * 11.8, fd * 0.35);
            nrm = normalize(ln);
            vShearGlow = (1.0 - smoothstep(0.0, 1.10, min(abs(lp.x + ${(GAP_HALF_X + 0.18).toFixed(2)}), abs(lp.x - 0.15)))) * smoothstep(0.0, 0.18, fd);
          `
                : `
            float fd = uDrop;
            float cs = cos(tw), sn = sin(tw);
            vec2 yz = vec2(pos.y * cs - pos.z * sn, pos.y * sn + pos.z * cs);
            vec2 nyz = vec2(nrm.y * cs - nrm.z * sn, nrm.y * sn + nrm.z * cs);
            vec3 lp = vec3(pos.x, dy + yz.x, yz.y);
            vec3 ln = normalize(vec3(nrm.x, nyz.x, nyz.y));
            vec3 piv = vec3(5.2, 0.0, 0.0);
            vec3 rel = lp - piv;
            float pitchZ = fd * 0.56;
            float rollX = -fd * 1.52;
            float cz = cos(pitchZ), sz = sin(pitchZ);
            rel.xy = vec2(rel.x * cz - rel.y * sz, rel.x * sz + rel.y * cz);
            ln.xy = vec2(ln.x * cz - ln.y * sz, ln.x * sz + ln.y * cz);
            float cx = cos(rollX), sx = sin(rollX);
            rel.yz = vec2(rel.y * cx - rel.z * sx, rel.y * sx + rel.z * cx);
            ln.yz = vec2(ln.y * cx - ln.z * sx, ln.y * sx + ln.z * cx);
            pos = piv + rel + vec3(fd * 1.45, S1_DECK_Y - fd * fd * 11.4, -fd * 0.30);
            nrm = normalize(ln);
            vShearGlow = (1.0 - smoothstep(0.0, 1.10, min(abs(lp.x - ${(GAP_HALF_X + 0.18).toFixed(2)}), abs(lp.x - 0.15)))) * smoothstep(0.0, 0.18, fd);
          `
          }
        `,
        surface: `
          float g = mTriplanarFbm(vWorld, vNormal, 0.58);
          float road = smoothstep(0.76, 0.94, abs(vNormal.y)) * (1.0 - smoothstep(0.68, 0.84, vDeckLocalZ));
          float underShade = 1.0 - smoothstep(-0.15, -0.78, vNormal.y) * 0.45;
          vec3 steel = vec3(0.068, 0.090, 0.114) * (0.86 + g * 0.22) * underShade;
          vec3 asphalt = vec3(0.135, 0.152, 0.172) * (0.84 + g * 0.24) * underShade;
          s.albedo = mix(steel, asphalt, road * 0.62);
          // Restrict bright raw-torn metallic steel sheen strictly to sheared cross-section edges
          float freshEdge = vShearGlow * smoothstep(0.46, 0.88, abs(vNormal.x));
          s.albedo = mix(s.albedo, vec3(0.62, 0.66, 0.72), freshEdge * 0.78);
          s.roughness = mix(mix(clamp(0.30 + (g - 0.5) * 0.16, 0.16, 0.62), 0.64, road * 0.55), 0.20, freshEdge * 0.85);
          s.metallic = mix(mix(0.84, 0.20, road * 0.74), 0.94, freshEdge * 0.85);
          s.ao = pow(clamp(vCavity, 0.0, 1.0), 1.45);
          s.emissive = vec3(0.88, 0.28, 0.12) * vShearGlow * smoothstep(0.08, 0.35, uSnapProg) * (1.0 - smoothstep(0.55, 1.0, uSnapProg)) * 1.1;
        `,
      });

    const stubDeckMat = makeDeckDynMat("stub");
    const fallMatL = makeDeckDynMat("fallL");
    const fallMatR = makeDeckDynMat("fallR");

    // Seamless unbroken main central span rendered exclusively prior to collapse detachment in B1
    const cutX = GAP_HALF_X + 0.18;
    const intactSpan = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(-TOWER_X, TOWER_X, 96)), stubDeckMat);
    const stubL = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(-TOWER_X, -cutX, 26, { jaggedRight: "L" })), stubDeckMat);
    const stubR = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(cutX, TOWER_X, 26, { jaggedLeft: "R" })), stubDeckMat);
    const fallL = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(-cutX, 0.15, 32, { jaggedLeft: "R", jaggedRight: "L" })), fallMatL);
    const fallR = new THREE.Mesh(trackGeo(buildDeckSegmentGeo(0.15, cutX, 32, { jaggedLeft: "R", jaggedRight: "L" })), fallMatR);
    stubL.visible = stubR.visible = fallL.visible = fallR.visible = false;
    for (const m of [intactSpan, stubL, stubR, fallL, fallR]) {
      m.frustumCulled = false;
      m.userData.noShadow = true; // Sub-pixel slender deck cast shadow is negligible at wide scale; avoids mismatch jitter
      m.userData.customDepth = true; // Displaced depth written accurately in drawCustomDepth for trans-01
      stage.add(m);
    }

    // ── 6. Swept Main Suspension Cables (Dynamic Parabolic Sag Recoil Post-Collapse) ──────
    const cableMat = stage.material({
      extraVert: BRIDGE_MATH_GLSL,
      extraFrag: GLSL_MATH,
      specularAA: 0.90,
      uniforms: { uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT },
      displace: `
        float zSign = pos.z >= 0.0 ? 1.0 : -1.0;
        float rOffY = pos.y;
        float rOffZ = pos.z - zSign * S1_CABLE_Z;
        float cy = evalCableY(pos.x, zSign);
        float cyN = evalCableY(pos.x + 0.18, zSign);
        float slope = atan(cyN - cy, 0.18);
        float cs = cos(slope), sn = sin(slope);
        pos.y = cy + rOffY * cs;
        pos.x -= rOffY * sn;
        pos.z = zSign * S1_CABLE_Z + rOffZ;
        nrm = normalize(vec3(-nrm.y * sn, nrm.y * cs, nrm.z));
      `,
      surface: `
        float band = 0.90 + 0.10 * sin(vWorld.x * 16.0);
        s.albedo = vec3(0.092, 0.114, 0.140) * band;
        s.roughness = 0.28;
        s.metallic = 0.88;
      `,
    });
    const cMainMeshes = [];
    for (const zSign of [-1, 1]) {
      const cMain = new THREE.Mesh(trackGeo(buildCableTubeGeo(-ANCHOR_X, ANCHOR_X, zSign, 0.120, 148, 14)), cableMat);
      cMain.frustumCulled = false;
      cMain.userData.noShadow = true;
      cMain.userData.customDepth = true;
      stage.add(cMain);
      cMainMeshes.push(cMain);
    }

    // Matching vertex-displaced depth shaders so trans-01 (strait-depth-part) receives pure solid bridge silhouettes
    const stubDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT },
      vertexShader: `precision highp float;
        in vec3 position;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT;
        ${BRIDGE_MATH_GLSL}
        void main() {
          vec3 pos = position;
          float dy = 0.0, tw = 0.0;
          evalMainDeckMotion(pos.x, dy, tw);
          float tipDrop = 0.0, tipTwist = 0.0;
          evalStubTipHinge(pos.x, tipDrop, tipTwist);
          tw += tipTwist;
          float cs = cos(tw), sn = sin(tw);
          vec2 yz = vec2(pos.y * cs - pos.z * sn, pos.y * sn + pos.z * cs);
          pos.y = S1_DECK_Y + dy + yz.x + tipDrop;
          pos.z = yz.y;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });
    const cableDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT },
      vertexShader: `precision highp float;
        in vec3 position;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT;
        ${BRIDGE_MATH_GLSL}
        void main() {
          vec3 pos = position;
          float zSign = pos.z >= 0.0 ? 1.0 : -1.0;
          float rOffY = pos.y * 1.15;
          float rOffZ = pos.z - zSign * S1_CABLE_Z;
          float cy = evalCableY(pos.x, zSign);
          float cyN = evalCableY(pos.x + 0.18, zSign);
          float slope = atan(cyN - cy, 0.18);
          pos.y = cy + rOffY * cos(slope);
          pos.x -= rOffY * sin(slope);
          pos.z = zSign * S1_CABLE_Z + rOffZ;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });
    disposables.push(stubDepthMat, cableDepthMat);

    const drawCustomDepth = (targetRt, activeCam) => {
      for (const [m, dMat] of [
        [intactSpan, stubDepthMat],
        [stubL, stubDepthMat],
        [stubR, stubDepthMat],
        [cMainMeshes[0], cableDepthMat],
        [cMainMeshes[1], cableDepthMat],
      ]) {
        if (!m.visible) continue;
        const prev = m.material;
        m.material = dMat;
        try {
          ctx.gfx.draw(m, activeCam, targetRt, { clear: false, clearDepth: false });
        } finally {
          m.material = prev;
        }
      }
      // Transparent wind streak ribbons, splash curtain quads, drops & fine ropes intentionally excluded
    };

    // ── 7. Instanced Suspender Wire Cables (Inextensible Varied Drape, Frayed Sub-Strands & Smooth Perceptual AA)
    const uRopeCamPos = { value: new THREE.Vector3(0, 6.5, 50) };
    const ropeUnit = trackGeo(new THREE.PlaneGeometry(2.0, 1.0, 1, 44));
    ropeUnit.translate(0, -0.5, 0); // pos.x in [-1, +1] across ribbon width, -pos.y in [0, 1] top -> bottom

    const ropeMat = stage.material(
      {
        instanced: true,
        attributes: "in vec4 aInstA; in vec4 aInstB; in vec4 aInstC;",
        // aInstA: (rx, zSign, snapOrd, remLenWorld)
        // aInstB: (windTilt, waveAmp, waveFreq, phase)
        // aInstC: (branchStart [-1 primary | 0..1 frayed sub-strand], splayTilt, splayZ, subLenWorld)
        varyings: "out vec4 vRope; out vec4 vRopeMeta;",
        extraVert: `
          ${BRIDGE_MATH_GLSL}
          vec3 evalParentLoose(float rx, float zSign, float topY, float remLen, vec4 b, float f, float snapped) {
            vec3 p = vec3(rx, topY - 0.03, zSign * S1_CABLE_Z);
            const int STEPS = 14;
            float ds = f / float(STEPS);
            float windTilt = b.x;
            float waveAmp = b.y;
            float waveFreq = b.z;
            float phase = b.w;
            float lashEnv = sin(snapped * 3.14159265) * 0.62;
            float spd = 1.9 + fract(phase * 0.618034) * 1.65;
            float drapePow = mix(1.42, 0.72, clamp((windTilt - 0.18) / 0.92, 0.0, 1.0));
            for (int i = 0; i < STEPS; i++) {
              float s = (float(i) + 0.5) * ds;
              // Stiff exit straight beneath cast-steel cable clamp before transitioning into slack wind-loaded curve
              float flex = smoothstep(0.0, 0.38, s);
              float sway = sin(s * waveFreq - uWindT * spd + phase);
              float kink = sin(s * (waveFreq * 1.88) + phase * 2.17) * 0.44;
              float tipWhip = pow(s, 2.3) * (0.30 * sin(phase * 3.1 + uWindT * (spd * 0.86)) + 0.14 * windTilt);
              float angX = windTilt * pow(max(s, 1e-4), drapePow) * flex
                         + waveAmp * (sway * 0.66 + kink * 0.54) * pow(max(s, 1e-4), 0.84)
                         + tipWhip
                         + lashEnv * sin(phase * 1.7 + s * 3.9) * s;
              angX = clamp(angX, -0.52, 1.38);
              float angZ = (cos(s * (waveFreq * 0.90) - uWindT * (spd * 0.76) + phase * 1.43) * 0.25
                         + sin(phase * 2.71) * 0.17) * flex;
              vec3 dir = normalize(vec3(sin(angX), -cos(angX) * cos(angZ), sin(angZ)));
              p += dir * (remLen * ds);
            }
            return p;
          }

          vec3 evalStrandCenter(float rx, float zSign, float topY, float remLen, vec4 b, vec4 c, float f, float snapped) {
            float br = c.x;
            float splayTilt = c.y;
            float splayZ = c.z;
            float subLen = c.w;
            vec3 p = evalParentLoose(rx, zSign, topY, remLen, b, br, snapped);
            vec3 pNext = evalParentLoose(rx, zSign, topY, remLen, b, min(1.0, br + 0.045), snapped);
            vec3 t0 = normalize(pNext - p + vec3(0.0, -1e-4, 0.0));
            float baseX = atan(t0.x, max(-t0.y, 0.14));
            float baseZ = asin(clamp(t0.z, -0.72, 0.72));
            const int SSTEPS = 6;
            float ds = f / float(SSTEPS);
            float ph = b.w * 1.9 + splayTilt * 5.3;
            for (int i = 0; i < SSTEPS; i++) {
              float s = (float(i) + 0.5) * ds;
              float curl = sin(s * 6.4 - uWindT * 3.6 + ph) * 0.24 * s;
              float ax = clamp(baseX + splayTilt * pow(max(s, 1e-4), 0.76) + 0.14 * s + curl, -0.85, 1.48);
              float az = clamp(baseZ + splayZ * s + cos(s * 5.1 + ph) * 0.16 * s, -0.95, 0.95);
              vec3 dir = normalize(vec3(sin(ax), -cos(ax) * cos(az), sin(az)));
              p += dir * (subLen * ds);
            }
            return p;
          }

          vec3 evalRopeCenter(vec4 a, vec4 b, vec4 c, float f, out float isSnapped, out float strandVis) {
            float rx = a.x;
            float zSign = a.y;
            float snapOrd = a.z;
            float remLen = a.w;
            float topY = evalCableY(rx, zSign);
            isSnapped = (abs(rx) <= S1_TOWER_X && snapOrd >= 0.0) ? smoothstep(snapOrd, snapOrd + 0.14, uSnapProg) : 0.0;
            if (c.x >= 0.0) {
              strandVis = smoothstep(0.32, 0.92, isSnapped);
              return evalStrandCenter(rx, zSign, topY, remLen, b, c, f, isSnapped);
            }
            strandVis = 1.0;
            vec3 topP = vec3(rx, topY - 0.03, zSign * S1_CABLE_Z);
            vec3 botP;
            if (abs(rx) > S1_TOWER_X) {
              botP = vec3(rx, S1_DECK_Y + 0.08, zSign * S1_CABLE_Z);
            } else {
              float dy = 0.0, tw = 0.0;
              evalMainDeckMotion(rx, dy, tw);
              if (snapOrd < 0.0) {
                float tipDrop = 0.0, tipTwist = 0.0;
                evalStubTipHinge(rx, tipDrop, tipTwist);
                dy += tipDrop;
                tw += tipTwist;
              }
              float ey = S1_DECK_Y + dy + zSign * sin(tw) * (S1_CABLE_Z - 0.12);
              float ez = zSign * cos(tw) * (S1_CABLE_Z - 0.12);
              botP = vec3(rx, ey, ez);
            }
            vec3 tautP = mix(topP, botP, f);
            if (isSnapped > 0.001) {
              vec3 looseP = evalParentLoose(rx, zSign, topY, remLen, b, f, isSnapped);
              return mix(tautP, looseP, isSnapped);
            }
            return tautP;
          }
        `,
        uniforms: { uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT, uWindT, uSnapProg, uRopeCamPos },
        displace: `
          float sideSign = pos.x;
          float frac = clamp(-pos.y, 0.0, 1.0);
          float isStrand = aInstC.x >= 0.0 ? 1.0 : 0.0;
          float isSnapped = 0.0;
          float strandVis = 1.0;
          if (isStrand > 0.5 && uSnapProg <= aInstA.z + 0.03) {
            pos = vec3(0.0, -100.0, 0.0);
            nrm = vec3(0.0, 1.0, 0.0);
            vRope = vec4(0.0);
            vRopeMeta = vec4(aInstA.y, aInstB.w, 1.0, 0.0);
          } else {
            float dummyA = 0.0, dummyB = 0.0;
            vec3 p = evalRopeCenter(aInstA, aInstB, aInstC, frac, isSnapped, strandVis);
            vec3 pA = evalRopeCenter(aInstA, aInstB, aInstC, max(0.0, frac - 0.022), dummyA, dummyB);
            vec3 pB = evalRopeCenter(aInstA, aInstB, aInstC, min(1.0, frac + 0.022), dummyA, dummyB);
            vec3 tang = normalize(pB - pA + vec3(0.0, -1e-4, 0.0));
            vec3 toCamVec = uRopeCamPos - p;
            float distCam = max(length(toCamVec), 0.1);
            vec3 toCam = toCamVec / distCam;
            vec3 ctv = cross(tang, toCam);
            vec3 sideV = length(ctv) > 1e-4 ? normalize(ctv) : vec3(1.0, 0.0, 0.0);
            float frayT = smoothstep(0.66, 1.0, frac);
            float snappedPrimaryR = mix(0.028, 0.020, frac) * mix(1.0, 0.34, frayT);
            float primaryR = mix(0.031, snappedPrimaryR, isSnapped);
            float strandR = mix(0.014, 0.004, pow(max(frac, 1e-4), 0.80));
            float coreR = mix(primaryR, strandR, isStrand);
            float quadR = max(coreR * 4.4, distCam * 0.0048);
            pos = p + sideV * (sideSign * quadR);
            nrm = toCam;
            vRope = vec4(sideSign * quadR, coreR, frac, isSnapped);
            vRopeMeta = vec4(aInstA.y, aInstB.w, isStrand, strandVis);
          }
        `,
        shade: `
          float strandVis = vRopeMeta.w;
          if (strandVis < 0.004) discard;
          float across = vRope.x;
          float coreR = vRope.y;
          float frac = vRope.z;
          float isSnapped = vRope.w;
          float nearRow = step(0.0, vRopeMeta.x);
          float phase = vRopeMeta.y;
          float isStrand = vRopeMeta.z;

          // Isotropic Euclidean screen-space pixel width + energy-conserving cubic AA apron (zero stair-stepping on HDR sky)
          float px = max(length(vec2(dFdx(across), dFdy(across))), 1e-4);
          float distPx = abs(across) / px;
          float rawHalfPx = coreR / px;
          float minHalfPx = isStrand > 0.5 ? 0.62 : mix(0.76, 0.68, isSnapped);
          float halfPx = max(rawHalfPx, minHalfPx);
          float aaPad = isStrand > 0.5 ? 1.22 : mix(1.02, 1.32, isSnapped);
          float tAA = clamp((distPx - (halfPx - aaPad * 0.48)) / (aaPad * 1.56), 0.0, 1.0);
          float cov = 1.0 - tAA * tAA * (3.0 - 2.0 * tAA);
          float thinFade = clamp(rawHalfPx / minHalfPx, isStrand > 0.5 ? 0.18 : 0.32, 1.0);
          cov *= isStrand > 0.5 ? thinFade * 0.80 : mix(1.0, thinFade * 0.94, isSnapped);
          cov *= strandVis;

          // Feathered frayed taper instead of blunt bar ends
          if (isStrand > 0.5) {
            cov *= smoothstep(0.0, 0.12, frac) * (1.0 - smoothstep(0.38, 1.0, frac));
          } else {
            float tipFade = 1.0 - smoothstep(0.82, 1.0, frac);
            float frayJitter = 0.78 + 0.22 * sin(frac * 58.0 + phase * 11.3);
            cov *= mix(1.0, tipFade * mix(1.0, frayJitter, smoothstep(0.70, 0.96, frac)), isSnapped);
          }
          if (cov < 0.004) discard;

          float cyl = clamp(across / max(coreR, px * minHalfPx), -1.0, 1.0);
          float rim = pow(abs(cyl), 2.1);
          vec3 coreCol = mix(vec3(0.112, 0.134, 0.162), vec3(0.048, 0.066, 0.088), nearRow);
          vec3 rimCol = mix(vec3(0.28, 0.31, 0.35), vec3(0.34, 0.34, 0.35), nearRow);
          vec3 col = mix(coreCol, rimCol, rim * 0.38);
          float gapGlow = exp(-pow(vWorld.x / 18.0, 2.0)) * (1.0 - nearRow * 0.45);
          col = mix(col, vec3(0.24, 0.26, 0.29), gapGlow * 0.16);
          col = stageFog(col, vWorld);
          o = vec4(col * cov, cov);
        `,
      },
      {
        transparent: true,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }
    );

    const bandAnchors = [];
    const ropeList = [];
    let snapIdx = 0;
    for (let x = -ANCHOR_X + 2.4; x <= ANCHOR_X - 2.4; x += 1.52) {
      if (Math.abs(Math.abs(x) - TOWER_X) < 1.25) continue;
      const inDrop = Math.abs(x) < GAP_HALF_X - 0.15;
      // Ropes rupture outward sequentially starting near mid-left shear seam
      const ord = inDrop ? clamp(0.02 + Math.abs(x + 1.4) / (GAP_HALF_X + 2.0) * 0.42 + rng() * 0.08, 0.0, 0.72) : -1.0;
      for (const zSign of [-1, 1]) {
        bandAnchors.push({ x, zSign });
        if (!inDrop) {
          ropeList.push({
            x, zSign, ord: -1.0, remLen: 2.0,
            windTilt: 0, waveAmp: 0, waveFreq: 4.0, phase: 0,
            branchStart: -1.0, splayTilt: 0, splayZ: 0, subLen: 0,
          });
          continue;
        }
        // Varied physical archetypes: short torn stubs, steep weighted droopers, S-draped cables, and windswept whipping tails
        const nearGauge = x < -6.4;
        const nearRightStub = x > 6.8;
        const roll = (snapIdx * 0.37 + rng() * 0.63) % 1.0;
        snapIdx++;
        let remLen;
        let windTilt;
        let waveAmp;
        let waveFreq;
        if (roll < 0.22) {
          remLen = lerp(0.58, 1.38, rng());
          windTilt = lerp(0.18, 0.48, rng());
          waveAmp = lerp(0.12, 0.28, rng()) * (rng() < 0.5 ? -1 : 1);
          waveFreq = lerp(4.8, 7.6, rng());
        } else if (roll < 0.56) {
          remLen = nearGauge ? lerp(1.45, 2.55, rng()) : nearRightStub ? lerp(1.75, 3.35, rng()) : lerp(2.25, 4.45, rng());
          windTilt = lerp(0.15, 0.42, rng());
          waveAmp = lerp(0.14, 0.34, rng()) * (rng() < 0.5 ? -1 : 1);
          waveFreq = lerp(3.4, 5.8, rng());
        } else if (roll < 0.84) {
          remLen = nearGauge ? lerp(1.35, 2.60, rng()) : lerp(1.75, 3.65, rng());
          windTilt = lerp(0.42, 0.78, rng());
          waveAmp = lerp(0.24, 0.48, rng()) * (rng() < 0.5 ? -1 : 1);
          waveFreq = lerp(4.2, 6.8, rng());
        } else {
          remLen = nearGauge ? lerp(1.55, 2.75, rng()) : lerp(2.45, 4.35, rng());
          windTilt = lerp(0.76, 1.12, rng());
          waveAmp = lerp(0.26, 0.54, rng()) * (rng() < 0.5 ? -1 : 1);
          waveFreq = lerp(4.6, 7.4, rng());
        }
        const phase = rng() * TAU;
        ropeList.push({
          x, zSign, ord, remLen,
          windTilt, waveAmp, waveFreq, phase,
          branchStart: -1.0, splayTilt: 0, splayZ: 0, subLen: 0,
        });
        // Add 2-3 fine splayed unlaid wire sub-strands fanning asymmetrically off each frayed snapped cable tip
        const frayCount = remLen < 1.25 ? 2 : 3;
        for (let f = 0; f < frayCount; f++) {
          const spread = frayCount === 2 ? (f === 0 ? -1 : 1) : f - 1;
          const branchStart = clamp(lerp(0.62, 0.85, rng()) - Math.abs(spread) * 0.04, 0.56, 0.88);
          const splayTilt = spread * lerp(0.24, 0.52, rng()) + (rng() - 0.38) * 0.18;
          const splayZ = (rng() - 0.5) * 0.56;
          const subLen = clamp(remLen * lerp(0.20, 0.36, rng()), 0.34, 1.08);
          ropeList.push({
            x, zSign, ord, remLen,
            windTilt, waveAmp, waveFreq, phase,
            branchStart, splayTilt, splayZ, subLen,
          });
        }
      }
    }
    const ropeField = createInstancedField(
      ropeUnit,
      ropeMat,
      ropeList.length,
      (i, c, api) => {
        const r = ropeList[i];
        api
          .attr("aInstA", c, r.x, r.zSign, r.ord, r.remLen)
          .attr("aInstB", c, r.windTilt, r.waveAmp, r.waveFreq, r.phase)
          .attr("aInstC", c, r.branchStart, r.splayTilt, r.splayZ, r.subLen);
      },
      { extraAttrs: { aInstA: 4, aInstB: 4, aInstC: 4 }, castShadow: false, receiveShadow: false }
    );
    ropeField.frustumCulled = false;
    ropeField.userData.noShadow = true;
    ropeField.userData.customDepth = true;
    ropeField.renderOrder = 2;
    stage.add(ropeField);

    // Compact cast-steel cable clamp collar bands anchoring every suspender socket around the main cables
    const bandGeo = trackGeo(new THREE.CylinderGeometry(0.154, 0.154, 0.130, 10, 1, false));
    bandGeo.rotateZ(Math.PI * 0.5);
    const bandMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      extraVert: BRIDGE_MATH_GLSL,
      specularAA: 0.78,
      uniforms: { uGallop, uTwist, uStubDroop, uRecoil, uRecoilWave, uMotionT },
      displace: `
        float rx = aInstA.x;
        float zSign = aInstA.y;
        float cy = evalCableY(rx, zSign);
        float cyN = evalCableY(rx + 0.18, zSign);
        float slope = atan(cyN - cy, 0.18);
        float cs = cos(slope), sn = sin(slope);
        vec2 rxy = vec2(pos.x * cs - pos.y * sn, pos.x * sn + pos.y * cs);
        vec2 nxy = vec2(nrm.x * cs - nrm.y * sn, nrm.x * sn + nrm.y * cs);
        pos = vec3(rx + rxy.x, cy + rxy.y, zSign * S1_CABLE_Z + pos.z);
        nrm = normalize(vec3(nxy.x, nxy.y, nrm.z));
      `,
      surface: `
        s.albedo = vec3(0.068, 0.086, 0.108);
        s.roughness = 0.34;
        s.metallic = 0.86;
      `,
    });
    const bandField = createInstancedField(
      bandGeo,
      bandMat,
      bandAnchors.length,
      (i, c, api) => {
        const r = bandAnchors[i];
        api.attr("aInstA", c, r.x, r.zSign, 0, 0);
      },
      { extraAttrs: { aInstA: 4 }, castShadow: false, receiveShadow: false }
    );
    bandField.frustumCulled = false;
    bandField.userData.noShadow = true;
    bandField.userData.customDepth = true;
    stage.add(bandField);

    // ── 8. Backlit Saltwater Collapse Splash Veil + Airborne Spray Droplets ───────────────
    const sprayCurtainGeo = trackGeo(new THREE.PlaneGeometry(34.0, 12.5, 1, 1));
    sprayCurtainGeo.translate(0, 6.0, 0);
    const sprayMat = stage.material(
      {
        extraFrag: GLSL_MATH,
        uniforms: { uSplashAge, uSplashPeak, uWindT },
        shade: `
          if (uSplashPeak < 0.003) discard;
          float age = uSplashAge;
          vec2 uv = vUv;
          float driftX = age * 0.075;
          vec2 p = vec2((uv.x - 0.5) * 4.4 - driftX * 3.0, uv.y * 2.5 - age * 0.34);
          float warp = mWarpFbm(p * 1.15 + vec2(vWorld.z * 0.37, 0.0), 0.92);
          float billow = mFbm2(vec2(p.x * 1.85 + warp * 0.85, p.y * 2.65), 5);
          // Twin soaring fan-plumes erupting from the left & right tumbling deck impacts, dispersing down into wind-blown mist
          float maxH = mix(0.88, 0.30, smoothstep(0.28, 2.2, age));
          float xA = (uv.x - (0.37 + driftX * 0.45)) / (0.14 + age * 0.085);
          float xB = (uv.x - (0.64 + driftX * 0.45)) / (0.14 + age * 0.085);
          float twin = max(exp(-xA * xA), exp(-xB * xB) * 0.94);
          float riseEnv = smoothstep(0.0, 0.14, uv.y) * (1.0 - smoothstep(maxH * 0.24, maxH, uv.y));
          float wisps = smoothstep(0.30, 0.78, billow) * twin * riseEnv;
          float baseMist = exp(-uv.y * 5.2) * twin * (0.45 + 0.55 * billow) * 0.75;
          float density = (wisps * 0.68 + baseMist) * uSplashPeak;
          if (density < 0.004) discard;
          // Silver-amber rimmed backlit coastal spray matching the piercing horizon light slit
          vec3 col = mix(vec3(0.62, 0.71, 0.79), vec3(1.22, 1.12, 0.98), clamp(uv.y * 0.85 + billow * 0.45, 0.0, 1.0));
          o = vec4(col * density, clamp(density, 0.0, 0.88));
        `,
      },
      { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending }
    );
    for (const [sz, sc] of [[-1.6, 0.96], [0.2, 1.04], [1.9, 0.88]]) {
      const sm = new THREE.Mesh(sprayCurtainGeo, sprayMat);
      sm.position.set(0.3, -0.15, sz);
      sm.scale.set(sc, 1.0, 1.0);
      sm.userData.noShadow = true;
      sm.userData.customDepth = true;
      sm.renderOrder = 3;
      stage.add(sm);
    }

    // Glittering ballistic saltwater spray flecks arcing off the impact zone & drifting rightward in steady wind
    const dropGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    const dropMat = stage.material(
      {
        instanced: true,
        attributes: "in vec4 aInstA; in vec4 aInstB;", // (ox, oz, delay, scale), (vx, vy, vz, kind)
        varyings: "out vec2 vDropInfo;",
        uniforms: { uSplashAge, uSplashPeak, uSparkAmt },
        displace: `
          float isSpark = aInstB.w;
          float t = isSpark > 0.5 ? uSparkAmt * 1.45 - aInstA.z * 0.45 : uSplashAge * 1.75 - aInstA.z;
          float alive = step(0.0, t) * (1.0 - smoothstep(isSpark > 0.5 ? 0.65 : 1.85, isSpark > 0.5 ? 1.0 : 2.5, t));
          if (isSpark > 0.5 ? uSparkAmt < 0.001 : uSplashAge < 0.001) alive = 0.0;
          vec3 origin = isSpark > 0.5
            ? vec3(aInstA.x, ${(DECK_Y + 0.05).toFixed(3)}, aInstA.y)
            : vec3(aInstA.x, 0.15, aInstA.y);
          float g = isSpark > 0.5 ? 8.4 : 7.8;
          vec3 vel = aInstB.xyz;
          vec3 p = origin + vec3(vel.x * t + t * t * 1.45, vel.y * t - 0.5 * g * t * t, vel.z * t);
          if (p.y < -0.5) alive = 0.0;
          pos = p + pos * aInstA.w * alive * (isSpark > 0.5 ? 0.62 : 1.0);
          vDropInfo = vec2(isSpark, alive);
        `,
        shade: `
          if (vDropInfo.y < 0.02) discard;
          vec3 spray = vec3(1.18, 1.12, 1.02) * 0.58;
          vec3 spark = vec3(2.4, 0.72, 0.28) * 1.45;
          vec3 col = mix(spray, spark, step(0.5, vDropInfo.x));
          float a = vDropInfo.y * mix(0.62, 0.95, step(0.5, vDropInfo.x));
          o = vec4(col * a, a);
        `,
      },
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }
    );
    const dropField = createInstancedField(
      dropGeo,
      dropMat,
      190,
      (i, c, api) => {
        const isSpark = i >= 150 ? 1.0 : 0.0;
        if (isSpark > 0.5) {
          const seamPick = i % 3 === 0 ? -GAP_HALF_X : i % 3 === 1 ? GAP_HALF_X : 0.15;
          api
            .attr("aInstA", c, seamPick + (rng() - 0.5) * 0.6, (rng() - 0.5) * 1.8, rng(), 0.45 + rng() * 0.65)
            .attr("aInstB", c, (rng() - 0.25) * 5.8, 1.6 + rng() * 4.4, (rng() - 0.5) * 2.8, 1.0);
        } else {
          const lobe = i % 2 === 0 ? -4.0 : 4.2;
          api
            .attr("aInstA", c, lobe + (rng() - 0.5) * 9.5, (rng() - 0.5) * 2.8, rng() * 0.35, 0.55 + rng() * 1.15)
            .attr("aInstB", c, (rng() - 0.2) * 4.6, 5.2 + rng() * 6.8, (rng() - 0.5) * 3.4, 0.0);
        }
      },
      { extraAttrs: { aInstA: 4, aInstB: 4 }, castShadow: false, receiveShadow: false }
    );
    dropField.frustumCulled = false;
    dropField.userData.noShadow = true;
    dropField.userData.customDepth = true;
    stage.add(dropField);

    // ── 9. Ruler-Straight Horizontal Steady-Wind Mist Ribbons (Left -> Right, Backlit Dual-Tone)
    const windGeo = trackGeo(buildWindStreaksGeo(rng));
    const windMat = stage.material(
      {
        extraFrag: GLSL_MATH,
        attributes: "in vec4 aMeta; in vec2 aMetaB;",
        varyings: "out vec4 vWInfo; out vec2 vWKind;",
        uniforms: { uWindT, uWindAlpha, uWindB2 },
        displace: `
          vWInfo = aMeta;
          vWKind = aMetaB;
        `,
        shade: `
          float speed = vWInfo.x;
          float phase = vWInfo.y;
          float weight = vWInfo.z;
          float sAcross = vWInfo.w; // -1 bottom edge .. +1 sunlit upper rim
          float across = abs(sAcross);
          float isVeil = vWKind.x;
          float seed = vWKind.y;

          // Long unbroken laminar sea-mist streaks drifting steadily left -> right (no pulsing gusts)
          float driftU = vUv.x * mix(2.35, 1.55, isVeil) - uWindT * 0.24 * speed + phase;
          float wispy = mFbm2(vec2(driftU * 3.2, sAcross * mix(1.35, 2.2, isVeil) + seed), 3);
          float longRibbon = smoothstep(mix(0.14, 0.18, isVeil), mix(0.62, 0.68, isVeil), sin(driftU * 6.2831853) * 0.5 + 0.5);
          float subFiber = mix(0.62 + 0.38 * exp(-pow((sAcross - 0.22) * 3.8, 2.0)), 0.55 + 0.45 * wispy, isVeil);
          float vFade = smoothstep(1.0, 0.72, across);
          float core = (isVeil > 0.5
            ? exp(-across * across * 3.1) * (0.48 + 0.52 * wispy)
            : exp(-across * across * 4.4) * (0.72 + 0.28 * wispy)) * vFade;
          float edgeX = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
          // Read strongest across the luminous open severed strait gap in B2 while trailing smoothly past the towers
          float inGap = exp(-pow(vWorld.x / 20.5, 2.0));
          float beatGain = mix(0.28, 1.0, uWindB2);
          float baseOp = isVeil > 0.5 ? 0.22 : 0.36;
          float a = core * (0.24 + 0.76 * longRibbon) * subFiber * edgeX * (0.58 + 0.66 * inGap) * weight * uWindAlpha * beatGain * baseOp;
          a = clamp(a, 0.0, 0.48);
          if (a < 0.003) discard;

          // Translucent cool backlit mist belly contrasting against the blazing pale horizon gap,
          // paired with a soft sunlit pearlescent upper crest that gleams past dark steel towers & ridges
          float rimGrad = smoothstep(-0.32, 0.68, sAcross + (wispy - 0.5) * 0.22);
          vec3 shadowMist = mix(vec3(0.46, 0.55, 0.64), vec3(0.18, 0.27, 0.38), inGap * (0.55 + 0.45 * uWindB2));
          vec3 litMist = mix(vec3(0.96, 0.94, 0.90), vec3(1.16, 1.19, 1.22), uWindB2);
          vec3 col = mix(shadowMist, litMist, rimGrad * mix(0.64, 0.48, inGap));
          o = vec4(col * a, a);
        `,
      },
      {
        transparent: true,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }
    );
    const windMesh = new THREE.Mesh(windGeo, windMat);
    windMesh.frustumCulled = false;
    windMesh.userData.noShadow = true;
    windMesh.userData.customDepth = true;
    windMesh.renderOrder = 4;
    stage.add(windMesh);

    // Subtle atmospheric sunlit sea-spray airborne motes drifting strictly horizontally rightward
    const dust = stage.dust({
      count: 180,
      bounds: [86, 16, 36],
      center: [0, 7.4, -2],
      size: 0.075,
      color: 0xeae4d8,
      opacity: 0.26,
      drift: 0.24,
      seed: 1940,
      cocStrength: 2.0,
      maxPointPx: 9,
      energyBoost: 1.5,
    });

    // ── 10. Declarative 3-Beat Cinema Camera Director ─────────────────────────────────────
    const director = stage.director(
      [
        // B0: High expansive establishing vista framing the full intact bridge, wide glittering sound & conifer headlands
        { beat: 0, at: 0.0, pos: [-10.2, 10.6, 67.5], target: [0.0, 6.2, 0.0], fov: 40.6, roll: 0.0, ease: ease.out3 },
        { beat: 0, at: 2.7, pos: [-7.8, 9.6, 63.0], target: [0.0, 6.2, 0.0], fov: 40.0, roll: 0.0, ease: ease.io3 },
        // B1: Sweeping crane dive pushing forward & across onto the twisting central span as it snaps & plunges
        { beat: 1, at: 1.35, pos: [4.6, 6.4, 46.8], target: [0.0, 5.6, 0.0], fov: 38.6, roll: -0.011, ease: ease.io3 },
        { beat: 1, at: 2.38, pos: [5.4, 5.1, 43.8], target: [0.2, 5.5, 0.0], fov: 38.8, roll: -0.014, ease: ease.out3 },
        // B2: Monumental low-angle push-in gazing upward from near water level through the stark severed gap & mist ribbons
        { beat: 2, at: 2.4, pos: [2.4, 4.2, 44.6], target: [0.0, 7.6, 0.0], fov: 39.2, roll: 0.0, ease: ease.out3 },
      ],
      {
        beats: s01Collapse.beats,
        spline: true,
        hand: { ampX: 0.045, ampY: 0.024, ampRot: 0.0008, speed: 0.34 },
      }
    );

    // ── 11. 2D Editorial Overlay: Soft Edge Scrims, Pixel-Locked 190-ft Datum & Typography ─
    const ov = ctx.overlay();

    // Subtle feathered marine zenith & foreground bottom scrim ensuring razor text contrast (no card boxes)
    const scrim = makeOverlayShaderQuad(
      `void main() {
        float topBand = smoothstep(0.39, 0.0, vUv.y) * 0.78;
        float botBand = smoothstep(0.75, 0.98, vUv.y) * 0.68;
        float a = clamp(max(topBand, botBand), 0.0, 0.82);
        vec3 col = vec3(0.012, 0.024, 0.042);
        o = vec4(col * a, a);
      }`,
      {},
      1
    );
    scrim.set(0, 0, 1920, 1080);
    ov.add(scrim.mesh);

    // Delicate 1px vertical hairline witness gauge measuring the 190-ft drop beside the left sheared stub lip
    const uGaugeAlpha = { value: 0 };
    const uGaugeTopY = { value: 600 };
    const uGaugeBotY = { value: 780 };
    const uGaugeX = { value: 720 };
    const dropGauge = makeOverlayShaderQuad(
      `uniform float uGaugeAlpha, uGaugeTopY, uGaugeBotY, uGaugeX;
       void main() {
         if (uGaugeAlpha < 0.003) discard;
         vec2 px = vUv * vec2(1920.0, 1080.0);
         float midY = (uGaugeTopY + uGaugeBotY) * 0.5;
         float inY = step(uGaugeTopY, px.y) * step(px.y, uGaugeBotY);
         // Whisper-soft feathered dark slate contrast aura behind the hairline and "190 ft" readout (zero box)
         vec2 lp = (px - vec2(uGaugeX + 44.0, midY)) / vec2(68.0, 30.0);
         float labelHalo = exp(-dot(lp, lp) * 1.35) * 0.46;
         float lineShadow = exp(-pow((px.x - uGaugeX) / 4.5, 2.0)) * smoothstep(uGaugeTopY - 8.0, uGaugeTopY + 4.0, px.y) * smoothstep(uGaugeBotY + 8.0, uGaugeBotY - 4.0, px.y) * 0.42;
         // Hairline vertical drop rule with delicate subtle dash cadence
         float dash = smoothstep(0.28, 0.52, sin((px.y - uGaugeTopY) * 0.48) * 0.5 + 0.5);
         float line = smoothstep(1.35, 0.30, abs(px.x - uGaugeX)) * inY * (0.48 + 0.52 * dash);
         // Crisp horizontal top stub datum & bottom waterline serif cross-ticks
         float capW = smoothstep(11.5, 8.5, abs(px.x - uGaugeX));
         float capTop = smoothstep(1.5, 0.35, abs(px.y - uGaugeTopY)) * capW;
         float capBot = smoothstep(1.5, 0.35, abs(px.y - uGaugeBotY)) * capW;
         // Subtle editorial vermilion pinprick marking the sheared deck height datum
         float pin = smoothstep(4.2, 1.5, length(px - vec2(uGaugeX, uGaugeTopY)));
         float darkA = max(labelHalo, lineShadow);
         float inkA = clamp(max(max(line * 0.90, max(capTop, capBot)), pin), 0.0, 1.0);
         vec3 slate = vec3(0.015, 0.028, 0.046);
         vec3 ivory = vec3(0.96, 0.93, 0.87);
         vec3 verm = vec3(0.95, 0.36, 0.22);
         vec3 inkCol = mix(ivory, verm, pin);
         float a = clamp(darkA + inkA * (1.0 - darkA), 0.0, 1.0) * uGaugeAlpha;
         vec3 premul = (slate * darkA * (1.0 - inkA) + inkCol * inkA) * uGaugeAlpha;
         o = vec4(premul, a);
       }`,
      { uGaugeAlpha, uGaugeTopY, uGaugeBotY, uGaugeX },
      3
    );
    dropGauge.set(0, 0, 1920, 1080);
    ov.add(dropGauge.mesh);

    // Literal GPU text blocks — centered monumental Newsreader serif contrasting Scene 4's top-left anchor
    const tB0Kicker = ctx.text("Galloping Gertie · Puget Sound, Washington State", {
      x: 960,
      y: 98,
      size: 25,
      font: "serifIt",
      color: "#e2d6c1",
      align: "center",
      tracking: 0.008,
      leading: 1.1,
    });
    const tB0Head = ctx.text("Tacoma Narrows Bridge", {
      x: 960,
      y: 134,
      size: 84,
      font: "serif",
      color: "#f5efe5",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB0Sub = ctx.text("Opened July 1, 1940 · Collapsed November 7, 1940", {
      x: 960,
      y: 230,
      size: 24,
      font: "text",
      color: "#dce5ee",
      align: "center",
      tracking: 0.006,
      leading: 1.2,
    });

    const tB1Head = ctx.text("Galloping turned to twist", {
      x: 960,
      y: 102,
      size: 80,
      font: "serif",
      color: "#f5efe5",
      align: "center",
      tracking: -0.02,
      leading: 1.0,
    });
    const tB1Sub = ctx.text("Closed ~10:00 AM · span tore loose ~11:10 AM, plunging 190 ft", {
      x: 960,
      y: 196,
      size: 24,
      font: "text",
      color: "#dce5ee",
      align: "center",
      tracking: 0.004,
      leading: 1.2,
    });

    // Beat 2 final hold: 16 + 20 + 20 + 5 = 61 non-space prose chars (safely <= 65), 4.3x scale ratio
    const tB2Head = ctx.text("Steady ~42 mph wind", {
      x: 960,
      y: 100,
      size: 86,
      font: "serif",
      color: "#f5efe5",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB2Sub = ctx.text("No periodic gusts. How?", {
      x: 960,
      y: 200,
      size: 26,
      font: "text",
      color: "#e0e8f0",
      align: "center",
      tracking: 0.005,
      leading: 1.2,
    });

    const tModel = ctx.text("Modeled / illustrative", {
      x: 112,
      y: 944,
      size: 20,
      font: "mono",
      color: "#d4dce6",
      tracking: 0.04,
      leading: 1.0,
    });
    const tWindFlow = ctx.text("~42 mph →", {
      x: 112,
      y: 892,
      size: 20,
      font: "monoMed",
      color: "#eef3f8",
      tracking: 0.04,
      leading: 1.0,
    });
    const tClock10 = ctx.text("~10:00 AM", {
      x: 1732,
      y: 944,
      size: 20,
      font: "monoMed",
      color: "#e4ebf2",
      align: "right",
      tracking: 0.05,
      leading: 1.0,
    });
    const tClock11 = ctx.text("~11:10 AM", {
      x: 1732,
      y: 944,
      size: 20,
      font: "monoMed",
      color: "#f28466",
      align: "right",
      tracking: 0.05,
      leading: 1.0,
    });
    const tDrop = ctx.text("190 ft", {
      x: 738,
      y: 668,
      size: 20,
      font: "monoMed",
      color: "#f7f2e8",
      tracking: 0.04,
      leading: 1.0,
    });

    const allTexts = [
      tB0Kicker, tB0Head, tB0Sub,
      tB1Head, tB1Sub,
      tB2Head, tB2Sub,
      tModel, tWindFlow, tClock10, tClock11, tDrop,
    ];
    ov.add(...allTexts);

    const setSimpleText = (blk, alpha) => {
      blk.alpha = clamp(alpha);
      blk.mesh.visible = blk.alpha > 0.004;
    };

    const projVec = new THREE.Vector3();
    const projectToVirtual = (wx, wy, wz) => {
      projVec.set(wx, wy, wz).project(stage.cam);
      return [(projVec.x * 0.5 + 0.5) * 1920, (0.5 - projVec.y * 0.5) * 1080];
    };

    let snapSfxFired = false;

    return {
      enter() {
        snapSfxFired = false;
      },

      update(s) {
        const p0 = s.p[0];
        const p1 = s.p[1];
        const p2 = s.p[2];

        uMotionT.value = s.t + p0 * 1.8 + p1 * 1.6;
        uWindT.value = s.t * 1.45 + p0 * 2.2 + p1 * 1.6 + p2 * 2.0;
        uWindAlpha.value = lerp(0.58, 1.08, smoothRange(0.0, 0.7, p0) * 0.55 + smoothRange(0.0, 0.8, p2) * 0.45);
        uWindB2.value = ease.io3(smoothRange(0.08, 0.82, p2));

        // Phase kinematics: vertical galloping (B0) -> severe antisymmetric twisting (early B1) -> rupture & plunge
        const snapStart = 0.42;
        const snapRaw = clamp((p1 - snapStart) / (1.0 - snapStart), 0, 1);
        const snapSettled = clamp(snapRaw + p2 * 1.2, 0, 1);
        const twistBuild = ease.io3(smoothRange(0.0, 0.44, p1));

        uGallop.value = lerp(0.68, 1.08, ease.out2(p0)) * (1 - twistBuild * 0.92);
        uTwist.value = twistBuild * (1 - ease.out3(clamp(snapRaw * 1.15 + p2, 0, 1)) * 0.90);
        uSnapProg.value = clamp(snapRaw * 1.08 + p2 * 1.2, 0, 1);
        uRecoil.value = ease.out3(smoothRange(0.05, 0.72, snapSettled));
        uRecoilWave.value = Math.max(0, (p1 - snapStart) * 2.4 + p2 * 2.4 + (s.beat >= 2 ? s.at(2) * 0.45 : 0));
        uStubDroop.value = ease.out4(smoothRange(0.02, 0.58, snapSettled));

        // Swap cleanly from seamless unbroken main span (B0 & early twisting B1) to severed stubs + plunging halves
        const isBroken = p1 > snapStart || p2 > 0;
        const dL = clamp((p1 - 0.43) / 0.45 + p2 * 1.4, 0, 1.4);
        const dR = clamp((p1 - 0.50) / 0.45 + p2 * 1.4, 0, 1.4);
        uDropL.value = dL;
        uDropR.value = dR;
        intactSpan.visible = !isBroken;
        stubL.visible = isBroken;
        stubR.visible = isBroken;
        fallL.visible = isBroken && dL < 1.12;
        fallR.visible = isBroken && dR < 1.12;

        // Towering backlit saltwater splash erupts as the central girder impacts at p1 ~ 0.70, settling across B2
        const b1Local = s.beat > 1 ? 3.4 : s.at(1);
        const b2Local = s.beat >= 2 ? s.at(2) : 0;
        const impactTimeline = p1 > 0.66 || p2 > 0 ? Math.max(0, (p1 - 0.66) * 2.3 + Math.max(0, b1Local - 2.38) * 0.25 + b2Local * 0.28) : 0;
        uSplashAge.value = impactTimeline;
        const risePlume = smoothRange(0.0, 0.24, impactTimeline);
        const calmPlume = 1.0 - smoothRange(0.45, 2.55, impactTimeline) * 0.78;
        uSplashPeak.value = risePlume * calmPlume;

        uSparkAmt.value = snapRaw > 0.001 && p2 < 0.35 ? clamp(snapRaw * 1.6, 0, 1.2) : 0;
        uDrama.value = clamp(ease.io3(p1) * 0.78 + ease.out2(p2) * 0.22, 0, 1);

        // Shift horizon light from warm pale morning haze (B0) into a crisp cool slate-silver storm break (B2)
        const dMood = uDrama.value;
        const sx = lerp(-0.21, 0.06, dMood);
        const sy = lerp(0.148, 0.122, dMood);
        const sz = lerp(-0.966, -0.991, dMood);
        const sLen = Math.hypot(sx, sy, sz) || 1;
        const liveSun = [sx / sLen, sy / sLen, sz / sLen];
        bgPass.u.uSunDir.value.set(liveSun[0], liveSun[1], liveSun[2]);
        stage.setLight({
          dir: liveSun,
          color: [lerp(1.04, 0.88, dMood), lerp(0.90, 0.93, dMood), lerp(0.72, 1.00, dMood)],
          intensity: lerp(3.25, 3.75, dMood),
          sky: [lerp(0.28, 0.16, dMood), lerp(0.36, 0.28, dMood), lerp(0.46, 0.44, dMood)],
          ground: [lerp(0.11, 0.06, dMood), lerp(0.13, 0.10, dMood), lerp(0.16, 0.16, dMood)],
          rim: [lerp(1.04, 0.86, dMood), lerp(0.89, 0.93, dMood), lerp(0.70, 1.02, dMood)],
        });
        dust.setOpacity(lerp(0.20, 0.32, dMood));

        // Subtle tactile low-frequency rumble exactly when the central span snaps free & strikes water
        const snapShake =
          p1 > 0.42 && p1 < 0.96
            ? cameraShake(p1 - 0.42, 0.0, { ampX: 0.14, ampY: 0.12, ampRot: 0.0028, freq: 18, decay: 5.5 })
            : { x: 0, y: 0, rot: 0 };
        const mx = (s.mouse?.x || 0) * 0.65;
        const my = (s.mouse?.y || 0) * 0.32;
        director.update(s, {
          shake: snapShake,
          offsetPos: [mx, my, 0],
          offsetTarget: [mx * 0.2, my * 0.18, 0],
        });
        stage.cam.updateMatrixWorld();

        // Pixel-lock the vertical 190-ft witness drop line cleanly beside the left sheared stub lip (away from center glare)
        const [gxTop, gyTop] = projectToVirtual(-(GAP_HALF_X - 1.9), DECK_Y - 0.12, 0.0);
        const [, gyBot] = projectToVirtual(-(GAP_HALF_X - 1.9), WATER_Y + 0.12, 0.0);
        const gaugeX = clamp(gxTop, 420, 1500);
        const gaugeTop = clamp(gyTop, 360, 740);
        const gaugeBot = clamp(Math.max(gyBot, gaugeTop + 56), gaugeTop + 56, 892);
        // Fade overlay HUD swiftly off at transition start so strait-depth-part parts clean 3D architecture
        const exitFade = 1.0 - smoothRange(0.05, 0.30, s.exit || 0);
        const gaugeVis = smoothRange(0.22, 0.78, p2) * exitFade;
        uGaugeX.value = gaugeX;
        uGaugeTopY.value = gaugeTop;
        uGaugeBotY.value = gaugeBot;
        uGaugeAlpha.value = gaugeVis * 0.96;
        tDrop.x = gaugeX + 16;
        tDrop.y = (gaugeTop + gaugeBot) * 0.5 - 10;
        tDrop.mesh.position.set(tDrop.x, tDrop.y, 0);
        setSimpleText(tDrop, gaugeVis * 0.98);

        // Reactive coastal Puget Sound wind & surge acoustic beds (quietened softly after rupture on "How?")
        if (!s.isPreview && ctx.audio) {
          const quietTail = 1.0 - smoothRange(0.25, 0.95, p2) * 0.42;
          ctx.audio.param("wind", lerp(0.50, 0.68, twistBuild) * quietTail);
          ctx.audio.param("water", (0.28 + uSplashPeak.value * 0.54) * quietTail);
          ctx.audio.param("tension", clamp(twistBuild * 0.62 * (1.0 - smoothRange(0.0, 0.6, p2)), 0, 0.65));
          ctx.audio.param("hum", 0.0);
          if (snapRaw > 0.06 && !snapSfxFired) {
            snapSfxFired = true;
            ctx.sfx("impact", { gain: 0.52 });
          } else if (snapRaw < 0.01) {
            snapSfxFired = false;
          }
        }

        // Editorial typography beats — strict single visible headline group per beat
        const b0In = smoothRange(0.0, 0.64, p0);
        const b0Out = smoothRange(0.0, 0.40, p1);
        tB0Kicker.alpha = exitFade;
        tB0Head.alpha = exitFade;
        tB0Sub.alpha = exitFade;
        tB0Kicker.show(smoothRange(0.0, 0.70, b0In), { q: b0Out, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3, easeOut: ease.in3 });
        tB0Head.show(b0In, { q: b0Out, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4, easeOut: ease.in3 });
        tB0Sub.show(smoothRange(0.20, 0.90, b0In), { q: smoothRange(0.0, 0.76, b0Out), style: "fade", by: "word", stagger: 0.14, easeIn: ease.out3, easeOut: ease.in3 });

        const b1In = smoothRange(0.24, 0.78, p1);
        const b1Out = smoothRange(0.0, 0.38, p2);
        tB1Head.alpha = exitFade;
        tB1Sub.alpha = exitFade;
        tB1Head.show(b1In, { q: b1Out, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4, easeOut: ease.in3 });
        tB1Sub.show(smoothRange(0.18, 0.86, b1In), { q: smoothRange(0.0, 0.72, b1Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });

        const b2In = smoothRange(0.24, 0.80, p2);
        tB2Head.alpha = exitFade;
        tB2Sub.alpha = exitFade;
        tB2Head.show(b2In, { q: 0, style: "rise", by: "word", stagger: 0.26, easeIn: ease.out4 });
        tB2Sub.show(smoothRange(0.26, 0.92, b2In), { q: 0, style: "fade", by: "word", stagger: 0.20, easeIn: ease.out3 });

        setSimpleText(tModel, smoothRange(0.14, 0.70, p0) * 0.88 * exitFade);
        setSimpleText(tWindFlow, smoothRange(0.32, 0.82, p0) * (1 - smoothRange(0.0, 0.34, p2)) * 0.92 * exitFade);
        setSimpleText(tClock10, smoothRange(0.08, 0.32, p1) * (1 - smoothRange(0.42, 0.62, p1)) * 0.92 * exitFade);
        setSimpleText(tClock11, smoothRange(0.46, 0.68, p1) * (1 - smoothRange(0.0, 0.38, p2)) * 0.96 * exitFade);

        stage.sharedUniforms.uTime.value = s.t;
      },

      render(out, s) {
        stage.cameraBasis(stage.cam, bgPass.u);
        stage.updateShadow();
        refl.render([waterMesh, dropField], (targetRt, rCam) => {
          uRopeCamPos.value.copy(rCam.position);
          stage.cameraBasis(rCam, bgPass.u);
          bgPass.render(targetRt);
        });
        uRopeCamPos.value.copy(stage.cam.position);
        stage.cameraBasis(stage.cam, bgPass.u);

        stage.render(out, s, {
          bgPass,
          onCustomDepth: drawCustomDepth,
          post: {
            ao: 0.38,
            aoRadius: 1.6,
            aoBias: 0.08,
            aoContact: 0.50,
            exposure: lerp(1.13, 0.96, uDrama.value),
            bloom: lerp(0.26, 0.21, uDrama.value),
            threshold: 0.96,
            halation: lerp(0.22, 0.16, uDrama.value),
            tone: "agx",
            aa: "fxaa",
            contrast: lerp(1.08, 1.22, uDrama.value),
            saturation: lerp(0.96, 1.12, uDrama.value),
            vignette: lerp(0.22, 0.32, uDrama.value),
            grain: 0.013,
            ca: 0.0005,
            time: s.t,
          },
        });
        ov.render(out);
      },

      resize() {
        stage.resize();
      },

      dispose() {
        scrim.dispose();
        dropGauge.dispose();
        bgPass.dispose();
        for (const t of allTexts) t.dispose?.();
        for (const d of disposables) d.dispose?.();
        stage.dispose();
      },
    };
  },
};
