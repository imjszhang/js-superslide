/**
 * Scene 5 — 1950: Letting the Wind Through
 * Medium: "architectural" (sunlit daylight architectural elevation cutaway pavilion, Direction A)
 *
 * Verified Layer 1A facts strictly preserved:
 * - Replacement bridge opened in 1950 (no unverified opening month/day claimed)
 * - Replaced the shallow 8-foot solid plate girders with deep, open-air 33-foot stiffening Warren trusses
 *   (built here at exact verified 8 : 33 physical depth scale = 0.48 : 1.98 world units!)
 * - Paired with aerodynamic deck slots so wind could pass freely through the structure instead of coupling
 *   into catastrophic torsional flutter
 * - No unverified 1950 lane counts (zero lane stripes on 1950 deck), roadway width, main span length,
 *   calculated 1950 depth-to-span ratio, or absolutist immunity claims
 * - Closing paradox callback, frequency diagnostic test (~1 Hz ≠ 0.2 Hz), and full citation:
 *   K. Yusuf Billah & Robert H. Scanlan (1991), "Resonance, Tacoma Narrows bridge failure, and undergraduate
 *   physics textbooks," American Journal of Physics
 * - Zero CanvasTexture / createSurfaceTexture calls (all surface craft in analytical GLSL ES 3.00)
 * - Clearly labeled Modeled / illustrative
 * - Interactive inspection: click left (1940 solid deck) or right (1950 open Warren truss) to glide closer;
 *   click center band to return to balanced side-by-side elevation
 */

import * as THREE from "three";
import {
  TAU,
  clamp,
  lerp,
  damp,
  ease,
  smoothRange,
  GLSL_MATH,
  GLSL_MEDIUM,
  GLSL_MATERIALS,
  mergeGeometries,
  createInstancedField,
  computeCreaseAO,
  extrudeBeveled,
  latheSmooth,
} from "superslide";

const FLOOR_Y = -2.42;
const CEIL_Y = 3.68;
const DECK_Y = 0.62;
const H_1940 = 0.48; // 8-ft solid plate girder depth (exact reference scale)
const H_1950 = (H_1940 * 33) / 8; // 33-ft open-air stiffening Warren truss depth = 1.98 units (exact 8:33)
const W_1940 = (H_1940 * 39) / 8; // 39-ft 1940 deck width = 2.34 units (exact 8:39)
const W_1950 = 2.52; // Illustrative architectural cutaway depth (no historical 1950 width claimed)
const LEN_1940 = 4.10;
const LEN_1950 = 4.65;
const X_1940 = -2.92;
const X_1950 = 2.58;
const SPEC_YAW = 0.44; // Sleek 3/4 architectural cutaway yaw exposing BOTH open web bays AND top deck slots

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

function pushTri(pos, nrm, uv, a, b, c, nx, ny, nz) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uv.push(a[0], a[1], b[0], b[1], c[0], c[1]);
}

function makeBeamZ(cx, cy, w, h, z0, z1, chamfer = 0.01, segZ = 1) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const c = Math.max(0.002, Math.min(chamfer, hw * 0.4, hh * 0.4));
  const x0 = cx - hw, x1 = cx + hw;
  const y0 = cy - hh, y1 = cy + hh;
  const ring = [
    [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1],
    [x0 + c, y1], [x0, y1 - c], [x0, y0 + c], [x0 + c, y0],
  ];
  const n = ring.length;
  const steps = Math.max(1, Math.floor(segZ));
  const pos = [], nrm = [], uv = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    for (let s = 0; s < steps; s++) {
      const f0 = s / steps;
      const f1 = (s + 1) / steps;
      const za = lerp(z0, z1, f0);
      const zb = lerp(z0, z1, f1);
      pushQuad(
        pos, nrm, uv,
        [a[0], a[1], za], [b[0], b[1], za], [b[0], b[1], zb], [a[0], a[1], zb],
        dy / len, -dx / len, 0,
        i / n, (i + 1) / n, f0, f1
      );
    }
  }
  const cf = [cx, cy, z1], cb = [cx, cy, z0];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    pushTri(pos, nrm, uv, cf, [a[0], a[1], z1], [b[0], b[1], z1], 0, 0, 1);
    pushTri(pos, nrm, uv, cb, [b[0], b[1], z0], [a[0], a[1], z0], 0, 0, -1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

function makeBox(cx, cy, cz, w, h, d, chamfer = 0.01) {
  return makeBeamZ(cx, cy, w, h, cz - d * 0.5, cz + d * 0.5, chamfer);
}

/**
 * Build a chamfered structural steel strut connecting arbitrary 3D endpoints `a` and `b`.
 */
function makeStrut(a, b, w, h, chamfer = 0.008) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const geo = makeBeamZ(0, 0, w, h, -len * 0.5, len * 0.5, chamfer);
  const mid = new THREE.Vector3().addVectors(va, vb).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

/**
 * Build a beveled steel trapezoidal gusset plate seated flat in the YZ truss plane at `xPlane`.
 */
function makeGussetYZ(xPlane, cy, cz, halfZ, height, dirY, thick = 0.022) {
  const s = new THREE.Shape();
  const topHalf = halfZ * 0.44;
  if (dirY > 0) {
    s.moveTo(-halfZ, 0);
    s.lineTo(halfZ, 0);
    s.lineTo(topHalf, height);
    s.lineTo(-topHalf, height);
  } else {
    s.moveTo(-topHalf, -height);
    s.lineTo(topHalf, -height);
    s.lineTo(halfZ, 0);
    s.lineTo(-halfZ, 0);
  }
  s.closePath();
  const geo = extrudeBeveled(s, {
    depth: Math.max(0.006, thick - 0.004),
    bevel: 0.002,
    bevelSegments: 1,
    rotateX: 0,
    center: false,
    groundY: false,
    creaseAO: false,
  });
  geo.rotateY(Math.PI * 0.5);
  geo.translate(xPlane - thick * 0.5, cy, cz);
  return geo;
}

/**
 * Build the 1940 shallow 8-ft solid H-shaped plate girder reference specimen (local y=0 centered on deck axis).
 * Exact 8:39 depth-to-width ratio, solid closed unslotted roadway deck, exterior web stiffeners & machined front cap.
 */
function build1940SpecimenGeos() {
  const parts = [];
  const capParts = [];
  const halfW = W_1940 * 0.5;
  const halfH = H_1940 * 0.5;
  const halfL = LEN_1940 * 0.5;
  const webX = halfW - 0.055;

  for (const side of [-1, 1]) {
    const gx = side * webX;
    // Subdivided solid opaque 8-ft vertical stiffening plate web + double flange plates (carries residual Scene 4 buckle wave)
    parts.push(makeBeamZ(gx, 0, 0.052, H_1940 - 0.07, -halfL, halfL, 0.006, 28));
    parts.push(makeBeamZ(gx, halfH - 0.024, 0.145, 0.046, -halfL, halfL, 0.006, 28));
    parts.push(makeBeamZ(gx, -(halfH - 0.024), 0.145, 0.046, -halfL, halfL, 0.006, 28));
    // Inner sidewalk curbs & twin slim parapet rail bars
    parts.push(makeBeamZ(side * (webX - 0.14), 0.048, 0.19, 0.046, -halfL, halfL, 0.005));
    parts.push(makeBeamZ(side * (webX - 0.21), 0.148, 0.016, 0.015, -halfL, halfL, 0.003));
    parts.push(makeBeamZ(side * (webX - 0.21), 0.208, 0.018, 0.016, -halfL, halfL, 0.003));
    // Front cut-face cap bars highlighting the blunt closed H silhouette
    capParts.push(makeBeamZ(gx, 0, 0.058, H_1940 - 0.04, halfL - 0.004, halfL + 0.016, 0.004));
    capParts.push(makeBeamZ(gx, halfH - 0.022, 0.152, 0.050, halfL - 0.004, halfL + 0.016, 0.004));
    capParts.push(makeBeamZ(gx, -(halfH - 0.022), 0.152, 0.050, halfL - 0.004, halfL + 0.016, 0.004));
  }

  // Solid, completely unslotted two-lane roadway slab trapping steady wind in upper/lower pockets
  parts.push(makeBeamZ(0, 0.006, webX * 2 - 0.04, 0.068, -halfL, halfL, 0.006));
  parts.push(makeBeamZ(0, 0.044, 0.036, 0.010, -halfL, halfL, 0.003));
  capParts.push(makeBeamZ(0, 0.006, webX * 2 - 0.02, 0.074, halfL - 0.004, halfL + 0.016, 0.004));
  for (const sx of [-0.66, -0.22, 0.22, 0.66]) {
    parts.push(makeBeamZ(sx, -0.092, 0.026, 0.12, -halfL, halfL, 0.003));
    capParts.push(makeBeamZ(sx, -0.092, 0.030, 0.125, halfL - 0.004, halfL + 0.016, 0.003));
  }

  const bays = 10;
  for (let i = 0; i <= bays; i++) {
    const bz = lerp(-halfL + 0.14, halfL - 0.14, i / bays);
    parts.push(makeBox(0, -0.105, bz, webX * 2 - 0.06, 0.16, 0.028, 0.004));
    for (const side of [-1, 1]) {
      parts.push(makeBox(side * (webX + 0.042), 0, bz, 0.048, H_1940 - 0.05, 0.022, 0.003));
      parts.push(makeBox(side * (webX - 0.21), 0.135, bz, 0.018, 0.16, 0.018, 0.003));
    }
  }

  const steelGeo = mergeGeometries(parts, { disposeInputs: true });
  computeCreaseAO(steelGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.90 });
  const capGeo = mergeGeometries(capParts, { disposeInputs: true });
  return { steelGeo, capGeo };
}

/**
 * Build the monumental 1950 deep open-air 33-ft stiffening Warren truss assembly separated into
 * mechanically articulated sub-geometries (bottom chord, unfolding diagonal web, top chord + open floor trusses,
 * and horizontally parting roadway ribbons revealing open-air longitudinal aerodynamic deck slots).
 * Local origin y = 0 sits at the BOTTOM chord centerline; top chord sits at y = +H_1950.
 */
function build1950WarrenTrussGeos() {
  const botParts = [];
  const diagParts = [];
  const topParts = [];
  const boltSpecs = [];

  const trussX = W_1950 * 0.5 - 0.09;
  const halfL = LEN_1950 * 0.5;
  const hChord = 0.115;
  const wChord = 0.118;
  const innerH = H_1950;
  const numBays = 4; // 4 full bold triangular Warren cycles -> spacious crystal-clear sky apertures!
  const bayLen = LEN_1950 / numBays;

  for (const side of [-1, 1]) {
    const tx = side * trussX;
    // Heavy built-up chamfered box bottom & top longitudinal chords with flange cover lips
    botParts.push(makeBeamZ(tx, 0, wChord, hChord, -halfL - 0.06, halfL + 0.06, 0.010));
    botParts.push(makeBeamZ(tx, hChord * 0.5, wChord + 0.042, 0.024, -halfL - 0.06, halfL + 0.06, 0.005));
    botParts.push(makeBeamZ(tx, -hChord * 0.5, wChord + 0.042, 0.024, -halfL - 0.06, halfL + 0.06, 0.005));

    topParts.push(makeBeamZ(tx, 0, wChord, hChord, -halfL - 0.06, halfL + 0.06, 0.010));
    topParts.push(makeBeamZ(tx, hChord * 0.5, wChord + 0.044, 0.026, -halfL - 0.06, halfL + 0.06, 0.005));
    topParts.push(makeBeamZ(tx, -hChord * 0.5, wChord + 0.044, 0.026, -halfL - 0.06, halfL + 0.06, 0.005));

    // Sleek open horizontal edge guardrails crowning the top chord (zero solid wind baffle!)
    topParts.push(makeBeamZ(tx, 0.155, 0.020, 0.018, -halfL - 0.04, halfL + 0.04, 0.004));
    topParts.push(makeBeamZ(tx, 0.245, 0.024, 0.020, -halfL - 0.04, halfL + 0.04, 0.004));

    // Authentic Warren truss alternating diagonal struts + vertical mid-panel sub-posts + gusset plates
    for (let b = 0; b < numBays; b++) {
      const z0 = -halfL + b * bayLen;
      const zMid = z0 + bayLen * 0.5;
      const z1 = z0 + bayLen;

      // Built-up twin-flange Warren ascending & descending diagonals forming wide airy open triangles
      diagParts.push(makeStrut([tx, 0, z0], [tx, innerH, zMid], 0.072, 0.088, 0.008));
      diagParts.push(makeStrut([tx, 0, z0], [tx, innerH, zMid], 0.098, 0.026, 0.004));
      diagParts.push(makeStrut([tx, innerH, zMid], [tx, 0, z1], 0.072, 0.088, 0.008));
      diagParts.push(makeStrut([tx, innerH, zMid], [tx, 0, z1], 0.098, 0.026, 0.004));

      // Slender intermediate vertical steel hangers subdividing upper panel load cleanly
      diagParts.push(makeStrut([tx, 0, z0], [tx, innerH, z0], 0.042, 0.046, 0.005));
      if (b === numBays - 1) {
        diagParts.push(makeStrut([tx, 0, z1], [tx, innerH, z1], 0.048, 0.056, 0.006));
      }

      // Sculpted beveled twin-face gusset plates locking chord panel nodes (bottom at z0/z1, top at zMid)
      for (const faceOff of [-wChord * 0.52, wChord * 0.52]) {
        botParts.push(makeGussetYZ(tx + faceOff, 0.01, z0, 0.22, 0.25, 1, 0.016));
        if (b === numBays - 1) {
          botParts.push(makeGussetYZ(tx + faceOff, 0.01, z1, 0.22, 0.25, 1, 0.016));
        }
        topParts.push(makeGussetYZ(tx + faceOff, -0.01, zMid, 0.24, 0.26, -1, 0.016));
      }

      // Instanced structural button-head rivets decorating outer bottom & top gusset plates
      const outX = tx + side * (wChord * 0.52 + 0.010);
      for (const [rz, ry] of [
        [-0.14, 0.06], [-0.05, 0.06], [0.05, 0.06], [0.14, 0.06],
        [-0.09, 0.14], [0.0, 0.14], [0.09, 0.14],
        [-0.04, 0.20], [0.04, 0.20],
      ]) {
        boltSpecs.push({ x: outX, y: ry, z: z0 + rz, side, top: false });
        boltSpecs.push({ x: outX, y: -ry, z: zMid + rz, side, top: true });
      }
    }

    // Slender vertical railing posts seated neatly along top chord
    for (let r = 0; r <= 12; r++) {
      const rz = lerp(-halfL, halfL, r / 12);
      topParts.push(makeBox(tx, 0.155, rz, 0.020, 0.20, 0.020, 0.003));
    }
  }

  // Open transverse lateral wind-bracing X-diagonals along bottom chord plane & sway portal X-frames
  for (let b = 0; b < numBays; b++) {
    const z0 = -halfL + b * bayLen;
    const zMid = z0 + bayLen * 0.5;
    const z1 = z0 + bayLen;

    // Bottom horizontal transverse strut + crisp open X-bracing diagonals letting updrafts sail right through
    botParts.push(makeStrut([-trussX, 0, z0], [trussX, 0, z0], 0.058, 0.056, 0.006));
    botParts.push(makeStrut([-trussX, 0, z0], [trussX, 0, z1], 0.036, 0.032, 0.004));
    botParts.push(makeStrut([trussX, 0, z0], [-trussX, 0, z1], 0.036, 0.032, 0.004));
    if (b === numBays - 1) {
      botParts.push(makeStrut([-trussX, 0, z1], [trussX, 0, z1], 0.058, 0.056, 0.006));
    }

    // Open-web transverse under-deck cross-truss frames seated underneath top deck plane
    for (const tz of b === numBays - 1 ? [z0, zMid, z1] : [z0, zMid]) {
      topParts.push(makeStrut([-trussX, -0.05, tz], [trussX, -0.05, tz], 0.044, 0.046, 0.005));
      topParts.push(makeStrut([-trussX, -0.34, tz], [trussX, -0.34, tz], 0.038, 0.038, 0.004));
      const subs = 4;
      for (let s = 0; s < subs; s++) {
        const xa = lerp(-trussX, trussX, s / subs);
        const xb = lerp(-trussX, trussX, (s + 1) / subs);
        const ya = s % 2 === 0 ? -0.05 : -0.34;
        const yb = s % 2 === 0 ? -0.34 : -0.05;
        topParts.push(makeStrut([xa, ya, tz], [xb, yb, tz], 0.026, 0.024, 0.003));
      }
    }

    // Delicate interior diagonal sway cross-bracing rods at interior bays (leaving the front opening razor legible!)
    if (b === 1 || b === 3) {
      diagParts.push(makeStrut([-trussX, 0.04, z0], [trussX, innerH - 0.34, z0], 0.028, 0.028, 0.003));
      diagParts.push(makeStrut([trussX, 0.04, z0], [-trussX, innerH - 0.34, z0], 0.028, 0.028, 0.003));
    }
  }

  // Front raw-machined cutaway chord end-caps
  const capParts = [];
  for (const side of [-1, 1]) {
    capParts.push(makeBeamZ(side * trussX, 0, wChord + 0.012, hChord + 0.010, halfL + 0.054, halfL + 0.072, 0.004));
  }

  // Build reusable single longitudinal deck-surface strip (zero painted lane markings — obeys Layer 1A!)
  const stripGeo = makeBeamZ(0, 0.052, 0.34, 0.052, -halfL - 0.04, halfL + 0.04, 0.006);
  computeCreaseAO(stripGeo, { minAngle: 0.18, maxAngle: 2.04, strength: 0.72 });

  const botGeo = mergeGeometries(botParts, { disposeInputs: true });
  computeCreaseAO(botGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.90 });
  const diagGeo = mergeGeometries(diagParts, { disposeInputs: true });
  computeCreaseAO(diagGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.88 });
  const topGeo = mergeGeometries(topParts, { disposeInputs: true });
  computeCreaseAO(topGeo, { minAngle: 0.14, maxAngle: 2.04, strength: 0.90 });
  const chordCapGeo = mergeGeometries(capParts, { disposeInputs: true });

  return { botGeo, diagGeo, topGeo, chordCapGeo, stripGeo, boltSpecs, trussX, halfL };
}

/**
 * Build a refined stepped machined-bronze gallery mounting stanchion rising flush from FLOOR_Y to `topY`.
 */
function buildPedestalGeo(topY, rBase = 0.24, rStem = 0.072) {
  const h = Math.max(0.2, topY - FLOOR_Y);
  const pts = [
    [0.0, 0.0],
    [rBase, 0.0],
    [rBase, 0.045],
    [rBase * 0.78, 0.085],
    [rBase * 0.62, 0.14],
    [rStem * 1.32, 0.26],
    [rStem, 0.42],
    [rStem, h - 0.14],
    [rStem * 1.48, h - 0.06],
    [rStem * 1.56, h],
    [0.0, h],
  ];
  const geo = latheSmooth(pts, { segments: 32, groundY: true, creaseAO: true });
  geo.translate(0, FLOOR_Y, 0);
  return geo;
}

/**
 * Build curved horizontal laminar/separated airflow ribbon streams traversing either the 1940 solid bay
 * or the 1950 open-air Warren truss bay (left -> right across world +X).
 */
function buildBayFlowGeo({ rows, yMin, yMax, zPlanes, xStart, xEnd, segX = 110, mode }) {
  const count = rows * zPlanes.length;
  const vpr = (segX + 1) * 2;
  const tpr = segX * 2;
  const pos = new Float32Array(count * vpr * 3);
  const nrm = new Float32Array(count * vpr * 3);
  const uv = new Float32Array(count * vpr * 2);
  const meta = new Float32Array(count * vpr * 4); // (y0, z0, side, weight)
  const idx = new Uint32Array(count * tpr * 3);

  let vo = 0, uo = 0, mo = 0, io = 0, bv = 0;
  for (let pi = 0; pi < zPlanes.length; pi++) {
    const zp = zPlanes[pi];
    for (let r = 0; r < rows; r++) {
      const rf = rows > 1 ? r / (rows - 1) : 0.5;
      const y0 = lerp(yMin, yMax, rf);
      const env = Math.sin(clamp(rf, 0.05, 0.95) * Math.PI);
      const weight = zp.weight * (0.58 + 0.42 * Math.pow(env, 0.4));
      for (let s = 0; s <= segX; s++) {
        const u = s / segX;
        const x = lerp(xStart, xEnd, u);
        for (const side of [-1, 1]) {
          pos[vo++] = x;
          pos[vo++] = y0;
          pos[vo++] = zp.z;
          nrm[vo - 3] = 0;
          nrm[vo - 2] = 0;
          nrm[vo - 1] = 1;
          uv[uo++] = u;
          uv[uo++] = side * 0.5 + 0.5;
          meta[mo++] = y0;
          meta[mo++] = zp.z;
          meta[mo++] = side;
          meta[mo++] = weight * (mode === "open" ? 1.0 : 1.0);
        }
        if (s < segX) {
          const a = bv + s * 2;
          idx[io++] = a; idx[io++] = a + 2; idx[io++] = a + 1;
          idx[io++] = a + 1; idx[io++] = a + 2; idx[io++] = a + 3;
        }
      }
      bv += vpr;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3((xStart + xEnd) * 0.5, 0, 0), 8);
  return geo;
}

/**
 * Build curved legible vertical pressure-equalizing bypass airflow ribbons venting gracefully upward
 * and leeward right through the 1950 bridge's open longitudinal aerodynamic deck slots.
 */
function buildSlotUpdraftGeo(slotXs, halfL) {
  const perSlot = 5;
  const segY = 38;
  const count = slotXs.length * perSlot;
  const vpr = (segY + 1) * 2;
  const tpr = segY * 2;
  const pos = new Float32Array(count * vpr * 3);
  const nrm = new Float32Array(count * vpr * 3);
  const uv = new Float32Array(count * vpr * 2);
  const meta = new Float32Array(count * vpr * 4);
  const idx = new Uint32Array(count * tpr * 3);

  let vo = 0, uo = 0, mo = 0, io = 0, bv = 0;
  for (let si = 0; si < slotXs.length; si++) {
    const sx = slotXs[si];
    const slotW = slotXs.length > 1 ? lerp(0.76, 1.0, si / (slotXs.length - 1)) : 1.0;
    for (let k = 0; k < perSlot; k++) {
      const kf = perSlot > 1 ? k / (perSlot - 1) : 0.5;
      const sz = lerp(-halfL * 0.76, halfL * 0.64, kf);
      const phase = si * 1.65 + k * 0.92;
      const depthW = lerp(0.68, 1.0, kf) * slotW;
      for (let s = 0; s <= segY; s++) {
        const v = s / segY;
        const y = lerp(-0.34, 0.84, v);
        // Swept upward-then-leeward pressure relief plumes curving clearly across the morning sky
        const driftX = Math.pow(v, 1.38) * 0.68;
        const driftZ = -Math.pow(v, 1.50) * 0.08;
        const envW = Math.sin(clamp(v, 0.02, 0.98) * Math.PI);
        const halfW = lerp(0.021, 0.046, Math.pow(envW, 0.45)) * lerp(0.84, 1.32, v);
        for (const side of [-1, 1]) {
          // Orient ribbon width toward the yawed architectural camera to avoid edge-on foreshortening
          pos[vo++] = sx + driftX + side * halfW * 0.96;
          pos[vo++] = y;
          pos[vo++] = sz + driftZ - side * halfW * 0.29;
          nrm[vo - 3] = 0.29; nrm[vo - 2] = 0; nrm[vo - 1] = 0.96;
          uv[uo++] = v;
          uv[uo++] = side * 0.5 + 0.5;
          meta[mo++] = phase;
          meta[mo++] = side;
          meta[mo++] = depthW;
          meta[mo++] = 0.0;
        }
        if (s < segY) {
          const a = bv + s * 2;
          idx[io++] = a; idx[io++] = a + 2; idx[io++] = a + 1;
          idx[io++] = a + 1; idx[io++] = a + 2; idx[io++] = a + 3;
        }
      }
      bv += vpr;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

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

export const s05Redesign = {
  id: "redesign",
  title: "1950: Letting the Wind Through",
  medium: "architectural",
  enterWith: "shutter-daylight-lift",
  hud: "auto",
  narrative: {
    role: "callback",
    polarity: "light",
    connector: "THEREFORE",
    continuity: "object",
    proof: "juxtaposition-cut",
    handoff:
      "The yielded, buckled 8-foot solid H-shaped girder exits Scene 4's dark optical bay straight into open daylight alongside the 1950 replacement's deep, open-air 33-foot Warren truss and aerodynamic deck slots.",
    question:
      "Once self-excited torsional flutter was identified as the real failure mechanism, how did the 1950 replacement redesign fix it?",
    claim:
      "Instead of dodging a nonexistent periodic gust rhythm, the 1950 replacement replaced the shallow 8-foot solid plate girders with deep, open-air 33-foot stiffening Warren trusses and aerodynamic deck slots so wind passed freely through without coupling into catastrophic torsional flutter.",
    evidence:
      "Opened 1950 · 8-ft solid plate girders replaced by 33-ft open-air stiffening Warren trusses · paired with aerodynamic deck slots · ~1 Hz ≠ 0.2 Hz diagnostic test.",
    source:
      "K. Yusuf Billah & Robert H. Scanlan (1991), \"Resonance, Tacoma Narrows bridge failure, and undergraduate physics textbooks,\" American Journal of Physics; input/sources/facts.md (modeled / illustrative architectural comparison).",
    callback:
      "Answers Scene 1's opening steady-wind paradox directly (steady wind never pulsed; a blunt solid deck let twist draw energy from steady airflow) and retires the 8-foot girder tracked since Scene 3.",
  },
  // Grounded 3-beat architectural payoff with serene unhurried closing reading hold: [4.20, 5.45, 7.30]s
  beats: [
    { delay: 0.30, dur: 2.35, hold: 1.55, page: "05", label: "1950 redesigned open cross-section" },
    { delay: 0.14, dur: 3.16, hold: 2.15, page: "05", label: "8-ft solid vs. 33-ft Warren truss" },
    { delay: 0.25, dur: 2.25, hold: 4.80, page: "05", label: "Closing test & Billah & Scanlan 1991" },
  ],
  notes: [
    "Diagnosing the right physics mechanism dictates the engineering remedy: assuming elementary forced resonance focuses attention on an external periodic gust beat that was absent on November 7, whereas diagnosing self-excited aeroelastic flutter points straight to the geometry of the blunt cross-section itself. Only the 1950 opening year is verified in the source — no specific month or day is claimed.",
    "Both sections are shown at the verified 8-foot versus 33-foot depth proportion (4.125× deeper), paired with open-air diagonal Warren truss faces and longitudinal aerodynamic deck slots so steady wind passes straight through rather than organizing into phase-locked overturning torque. To stay strictly within source bounds, the 1950 model omits lane stripes and makes no claims about replacement lane count, roadway width, main span length, or absolutist immunity under every conceivable wind speed.",
    "Steady wind never matched Galloping Gertie's beat — a slender, blunt H-shaped deck allowed its own twist to extract energy continuously from uniform air. The next time the collapse is cited as simple forced resonance, apply the frequency test (~1 Hz estimated vortex shedding ≠ 0.2 Hz observed twist) and consult K. Yusuf Billah and Robert H. Scanlan (1991), 'Resonance, Tacoma Narrows bridge failure, and undergraduate physics textbooks,' American Journal of Physics. (Unhurried closing hold.)",
  ],

  create(ctx) {
    const disposables = [];
    const trackGeo = (g) => {
      disposables.push(g);
      return g;
    };

    const uFlowT = { value: 0 };
    const uTwist1940 = { value: 0 };
    const uDaylight = { value: 0.2 };
    const uOpenFlowAlpha = { value: 0.0 };
    const uOldFade = { value: 0.0 };
    const uSlotFlowAlpha = { value: 0.0 };
    const uTrussAO = { value: 0.0 };
    const uTrussMassAO = { value: 0.0 };

    const stage = ctx.stage({
      fov: 34,
      near: 0.25,
      far: 90,
      ibl: "none",
      env: "window",
      envIntensity: 0.56,
      gobo: {
        type: "window",
        scale: 0.058,
        bar: 0.12,
        softness: 0.32,
        strength: 0.28,
        offset: [0.10, -0.06],
      },
      bounceColor: 0x4f78a4,
      bounceStrength: 0.22,
      shadow: {
        size: 4096,
        extent: 6.6,
        near: 4.5,
        far: 30.0,
        dir: [-0.56, 0.42, 0.71],
        target: [-2.2, -0.7, -0.2],
        dist: 18.0,
        bias: 0.00034,
        radius: 4.0,
        auto: true,
      },
      fog: {
        color: 0xdce2e8,
        density: 0.0030,
        height: 0.34,
        base: FLOOR_Y,
      },
      samples: 4,
      aa: "fxaa",
    });

    stage.setLight({
      dir: [-0.56, 0.42, 0.71],
      color: [1.0, 0.835, 0.625],
      intensity: 2.75,
      sky: [0.11, 0.23, 0.43],
      ground: [0.055, 0.074, 0.106],
      rim: [0.74, 0.88, 1.0],
    });

    // ── 1. Coastal Morning Sky, Layered Puget Sound Headlands & Perspective-Projected Fresnel Water
    const bgPass = ctx.gfx.pass(
      `${GLSL_MATH}
       uniform vec3 uFw, uRt, uUp;
       uniform float uTan, uAsp, uDaylight, uFlowT;

       vec3 evalCoastalSky(float rx, float elev, float day) {
         float t = clamp(elev / 0.112, 0.0, 1.0);
         vec3 horDim = vec3(0.36, 0.42, 0.49);
         vec3 midDim = vec3(0.18, 0.27, 0.38);
         vec3 zenDim = vec3(0.08, 0.15, 0.25);
         vec3 horBright = vec3(0.95, 0.912, 0.828);
         vec3 midBright = vec3(0.49, 0.71, 0.875);
         vec3 zenBright = vec3(0.18, 0.43, 0.71);
         vec3 dimCol = mix(mix(horDim, midDim, smoothstep(0.0, 0.44, t)), zenDim, smoothstep(0.28, 1.0, t));
         vec3 brtCol = mix(mix(horBright, midBright, smoothstep(0.0, 0.44, t)), zenBright, smoothstep(0.26, 1.0, t));
         vec3 c = mix(dimCol, brtCol, day);
         // Soft warm morning scatter aligned with the raking daylight key entering from the left
         vec2 sc = vec2((rx + 0.34) * 1.15, (elev - 0.014) * 7.2);
         c += vec3(0.30, 0.20, 0.08) * exp(-dot(sc, sc) * 1.85) * day;
         // Crisp airy horizon mist cushion keeping bridge steel silhouettes legible
         c = mix(c, mix(vec3(0.40, 0.46, 0.52), vec3(0.96, 0.93, 0.86), day), exp(-elev * 46.0) * 0.48);
         return c;
       }

       float farRidgeHeight(float x) {
         float n1 = 0.5 + 0.5 * sin(x * 5.2 + 0.65);
         float n2 = 0.5 + 0.5 * sin(x * 11.7 - 1.40);
         float n3 = 0.5 + 0.5 * cos(x * 24.5 + 0.90);
         float n4 = mNoise2(vec2(x * 16.0 + 3.2, 1.7));
         float channel = 0.28 + 0.72 * smoothstep(0.02, 0.46, abs(x - 0.03));
         return (0.005 + 0.0115 * n1 + 0.0052 * n2 + 0.0022 * n3 + 0.0042 * n4) * channel;
       }

       float nearRidgeHeight(float x) {
         float leftBluff = smoothstep(0.06, -0.34, x);
         float rightBluff = smoothstep(0.02, 0.42, x);
         float env = max(leftBluff * 0.92, rightBluff * 1.05);
         float prof = 0.58 + 0.24 * sin(x * 8.4 - 0.5) + 0.12 * cos(x * 19.2 + 1.3) + 0.16 * (mNoise2(vec2(x * 28.0, 4.1)) - 0.5);
         return max(0.0, env * 0.022 * prof);
       }

       float waterHeight(vec2 p, float t, float atten) {
         // Broken short-crested Puget Sound coastal chop built from domain-warped oblique wavelets
         const mat2 R1 = mat2( 0.80, -0.60,  0.60,  0.80);
         const mat2 R2 = mat2( 0.58,  0.81, -0.81,  0.58);
         const mat2 R3 = mat2(-0.42,  0.91, -0.91, -0.42);
         vec2 q = vec2(p.x * 1.48, p.y * 0.70);
         vec2 warp = vec2(
           mFbm2(q * 0.17 + vec2(-t * 0.11, t * 0.06), 3) - 0.5,
           mFbm2(q * 0.17 + vec2(4.7 - t * 0.09, -2.3 - t * 0.05), 3) - 0.5
         );
         vec2 qw = q + warp * 2.25;
         // Cross-axis modulation envelopes interrupt every crest into short interlocking diamond facets
         float envA = 0.50 + 0.50 * mNoise2((R1 * q) * vec2(0.28, 0.16) + vec2(-t * 0.08, 1.3));
         float envB = 0.50 + 0.50 * mNoise2((R2 * q) * vec2(0.26, 0.18) + vec2(t * 0.06, -2.1));
         vec2 a = (R1 * qw) * vec2(0.72, 0.36) + vec2(-t * 0.32, t * 0.14);
         vec2 b = (R2 * qw) * vec2(0.88, 0.44) + vec2(-t * 0.40, -t * 0.19);
         float nA = mFbm2(a, 3) - 0.5;
         float nB = mFbm2(b + vec2(3.4, -1.9), 3) - 0.5;
         float ridgeA = (1.0 - abs(mNoise2(a * 1.55 + vec2(warp.y * 0.85, 0.0)) * 2.0 - 1.0)) - 0.5;
         float ridgeB = (1.0 - abs(mNoise2(b * 1.78 + vec2(0.0, warp.x * 0.85)) * 2.0 - 1.0)) - 0.5;
         float h = (nA * envA * 0.60 + nB * envB * 0.54)
                 + (ridgeA * envA * 0.36 + ridgeB * envB * 0.32) * (0.35 + 0.65 * atten);
         // Fine wind-driven wavelet breakup softly attenuated with grazing distance
         vec2 c = (R3 * qw) * vec2(2.05, 1.22) + vec2(-t * 0.72, t * 0.28);
         h += (mFbm2(c, 2) - 0.5) * 0.36 * atten;
         return h * (0.26 + 0.74 * atten);
       }

       void main() {
         vec2 ndc = vUv * 2.0 - 1.0;
         vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
         // Placed squarely across the open glazing mid-band (~55% clear morning sky, ~45% coastal strait)
         float horizY = -0.122;
         float elev = rd.y - horizY;
         float rx = rd.x / max(-rd.z, 0.30);
         vec3 col = evalCoastalSky(rx, max(elev, 0.0), uDaylight);

         float farH = farRidgeHeight(rx);
         float nearH = nearRidgeHeight(rx);

         if (elev > -0.0018) {
           // True perspective sky-plane drifting fair-weather coastal cirrus streaks
           float alt = max(elev, 0.0) + 0.036;
           vec2 sp = vec2(rx / alt * 0.34 - uFlowT * 0.016, 1.0 / alt * 0.24);
           float wWarp = mFbm2(sp * 0.85 + vec2(2.1, -0.7), 3);
           float cirrus = mFbm2(sp * vec2(1.15, 2.65) + vec2(wWarp * 0.85, -wWarp * 0.35), 4);
           float skyFade = smoothstep(0.010, 0.048, elev) * (1.0 - smoothstep(0.092, 0.135, elev));
           float cloudMask = smoothstep(0.50, 0.80, cirrus) * skyFade * 0.38 * uDaylight;
           float sunEdge = smoothstep(0.46, 0.72, cirrus) * exp(-pow((rx + 0.32) * 1.4, 2.0));
           vec3 cloudCol = mix(vec3(0.92, 0.94, 0.96), vec3(1.03, 0.985, 0.915), 0.35 + 0.65 * sunEdge);
           col = mix(col, cloudCol, cloudMask);

           // Distant Olympic silhouette range softened by blue morning atmospheric scatter
           float farMask = 1.0 - smoothstep(farH - 0.0014, farH + 0.0016, elev);
           float farMist = exp(-max(elev, 0.0) * 115.0);
           vec3 farCol = mix(vec3(0.24, 0.32, 0.41), vec3(0.52, 0.64, 0.76), uDaylight);
           farCol = mix(farCol, evalCoastalSky(rx, 0.004, uDaylight), 0.36 + 0.38 * farMist);
           col = mix(col, farCol, farMask * 0.82);

           // Closer forested Puget Sound headland bluffs with gentle left-raking morning slope shading
           float nearMask = 1.0 - smoothstep(nearH - 0.0010, nearH + 0.0012, elev);
           float dSlope = clamp((nearRidgeHeight(rx - 0.006) - nearRidgeHeight(rx + 0.006)) * 120.0, -1.0, 1.0);
           vec3 shadeBluff = mix(vec3(0.11, 0.17, 0.23), vec3(0.23, 0.35, 0.43), uDaylight);
           vec3 litBluff = mix(vec3(0.18, 0.25, 0.31), vec3(0.37, 0.49, 0.55), uDaylight);
           vec3 nearCol = mix(shadeBluff, litBluff, dSlope * 0.5 + 0.5);
           float canopyTex = (mNoise2(vec2(rx * 165.0, elev * 420.0)) - 0.5) * 0.08;
           nearCol *= (1.0 + canopyTex);
           nearCol = mix(nearCol, evalCoastalSky(rx, 0.002, uDaylight), exp(-max(elev, 0.0) * 145.0) * 0.44);
           col = mix(col, nearCol, nearMask * 0.90);
         }

         if (elev < 0.0022) {
           // Flat-plane perspective ray intersection across the coastal strait with horizon-singularity damping
           float viewElev = max(0.0018, -elev);
           float wDist = 1.0 / (viewElev + 0.0085);
           vec2 wp = vec2(rx * wDist * 1.38, wDist * 0.86);
           // Broad oblique wind-gust cat's-paws and tidal slick lanes sweeping across Puget Sound
           vec2 slickP = vec2(wp.x * 0.048 + wp.y * 0.032, -wp.x * 0.024 + wp.y * 0.058);
           float slickN = mFbm2(slickP + vec2(-uFlowT * 0.04, 1.2), 2);
           float slick = mix(0.48, 1.26, slickN);
           float detailAtten = 1.0 / (1.0 + pow(wDist * 0.028, 1.50));
           float amp = 0.086 * slick;
           float eps = 0.14 + wDist * 0.011;
           float hC = waterHeight(wp, uFlowT, detailAtten);
           float hX = waterHeight(wp + vec2(eps, 0.0), uFlowT, detailAtten);
           float hZ = waterHeight(wp + vec2(0.0, eps), uFlowT, detailAtten);
           // Emphasize cross-axis facet tilt over depth slope so grazing reflections stay dappled and broken
           vec3 wn = normalize(vec3((hC - hX) / eps * amp * 2.55, 1.0, (hZ - hC) / eps * amp * 1.48));

           vec3 V = normalize(vec3(rx, -viewElev, -1.0));
           vec3 R = reflect(V, wn);
           float reflElev = max(0.012, R.y * 0.88 + 0.014);
           vec3 reflCol = evalCoastalSky(R.x / max(-R.z, 0.30), reflElev, uDaylight);

           // Soft broken vertical reflection shadow cast onto calm nearshore water beneath flanking headlands
           float reflHead = 1.0 - smoothstep(nearH * 0.65, nearH * 1.45 + 0.008, viewElev - wn.z * 0.042 + wn.x * 0.018);
           vec3 bluffRefl = mix(vec3(0.10, 0.16, 0.22), vec3(0.24, 0.37, 0.46), uDaylight);
           reflCol = mix(reflCol, bluffRefl, reflHead * step(0.002, nearH) * 0.54);

           float ndv = clamp(dot(-V, wn), 0.0, 1.0);
           float fres = clamp(mix(0.16, 0.85, pow(1.0 - ndv, 3.2)) * mix(1.06, 0.88, slickN), 0.10, 0.90);
           float nearDepth = clamp((viewElev - 0.004) / 0.075, 0.0, 1.0);
           vec3 deepWater = mix(
             mix(vec3(0.12, 0.20, 0.28), vec3(0.24, 0.42, 0.54), uDaylight),
             mix(vec3(0.06, 0.13, 0.20), vec3(0.13, 0.29, 0.41), uDaylight),
             pow(nearDepth, 0.72)
           );
           // Subtle organic sunlit trough-to-crest coastal density modulation
           deepWater *= (0.91 + 0.20 * smoothstep(-0.34, 0.36, hC));
           deepWater += vec3(0.04, 0.12, 0.16) * smoothstep(0.06, 0.48, hC) * nearDepth * uDaylight;
           vec3 sea = mix(deepWater, reflCol, fres);

           // Restrained dappled morning solar glint facets biased gently left-of-center toward the raking key
           vec3 sunSkyDir = normalize(vec3(-0.36, 0.16, -1.0));
           float specCore = pow(max(dot(R, sunSkyDir), 0.0), 115.0);
           float specBroad = pow(max(dot(R, sunSkyDir), 0.0), 20.0);
           sea += vec3(1.06, 0.93, 0.72) * (specCore * 0.52 * slick + specBroad * 0.09) * (0.28 + 0.72 * detailAtten) * uDaylight;

           // Atmospheric pale-ivory shoreline mist blending seamlessly at the horizon seam
           float horMist = exp(-viewElev * 132.0);
           sea = mix(sea, evalCoastalSky(rx, 0.003, uDaylight), horMist * 0.74);

           col = mix(col, sea, smoothstep(0.0022, -0.0022, elev));
         }
         o = vec4(col, 1.0);
       }`,
      {
        uFw: new THREE.Vector3(0, 0, -1),
        uRt: new THREE.Vector3(1, 0, 0),
        uUp: new THREE.Vector3(0, 1, 0),
        uTan: 0.31,
        uAsp: 16 / 9,
        uDaylight,
        uFlowT,
      }
    );

    // ── 2. Sunlit Honed-Travertine & Limestone Architectural Elevation Pavilion ──────────
    const csInit = Math.cos(SPEC_YAW);
    const snInit = Math.sin(SPEC_YAW);
    const bayXZ = (ox, lx, lz) => [ox + lx * csInit + lz * snInit, -lx * snInit + lz * csInit];
    const p40A = bayXZ(X_1940, 0, -1.22);
    const p40B = bayXZ(X_1940, 0, 1.22);
    const txInit = W_1950 * 0.5 - 0.09;
    const p50A = bayXZ(X_1950, -txInit, -1.52);
    const p50B = bayXZ(X_1950, -txInit, 1.52);
    const p50C = bayXZ(X_1950, txInit, -1.52);
    const p50D = bayXZ(X_1950, txInit, 1.52);
    const fyStr = FLOOR_Y.toFixed(3);

    const stoneMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM,
      uniforms: { uTrussAO, uTrussMassAO },
      specularAA: 0.74,
      surface: `
        float isFloor = smoothstep(0.7, 0.95, vNormal.y);
        // Honed warm architectural travertine slabs with subtle per-slab quarry variation
        vec2 slabCell = vec2(2.85, 3.40);
        vec2 slabUV = vWorld.xz / slabCell + 0.5;
        vec2 slabId = floor(slabUV);
        vec2 slabF = (fract(slabUV) - 0.5) * slabCell;
        float slabRnd = fract(sin(dot(slabId, vec2(127.1, 311.7))) * 43758.5453) - 0.5;
        float slabWarm = fract(sin(dot(slabId, vec2(269.5, 183.3))) * 43758.5453) - 0.5;

        float fwMax = max(length(fwidth(vWorld.xz)), fwidth(vWorld.y));
        float poreFade = 1.0 - smoothstep(0.018, 0.068, fwMax);
        float microFade = 1.0 - smoothstep(0.008, 0.030, fwMax);
        float macro = mFbm2(vWorld.xz * 0.28 + vWorld.xy * 0.20 + vec2(1.4, -0.8) + slabId * 0.73 * isFloor, 4) - 0.5;
        float veinWarp = mFbm2(vWorld.xz * 0.62 + vWorld.xy * 0.45 + vec2(4.2, 1.9), 3) - 0.5;
        float vein = (mAnisoGrain(vWorld.xz * 1.85 + vWorld.xy * 1.35 + vec2(0.0, veinWarp * 1.15), vec2(11.0, 1.0), 0.22) - 0.5) * (0.35 + 0.65 * poreFade);
        float pore = (mNoise3(vWorld * 19.0) - 0.5) * poreFade;
        float microGrit = (mNoise3(vWorld * 52.0) - 0.5) * microFade;

        // Analytically box-filtered beveled expansion joints (continuous fwidth prevents dashed grazing aliasing)
        vec2 fwSlab = max(fwidth(vWorld.xz), vec2(0.002));
        vec2 fwJoint = fwSlab * 1.48;
        float halfCore = 0.012;
        vec2 dJ = abs(slabF);
        vec2 jCov = (clamp(dJ + 0.5 * fwJoint, -halfCore, halfCore) - clamp(dJ - 0.5 * fwJoint, -halfCore, halfCore)) / fwJoint;
        vec2 fwBevel = fwSlab * 1.80;
        float halfBevel = 0.036;
        vec2 bCov = (clamp(dJ + 0.5 * fwBevel, -halfBevel, halfBevel) - clamp(dJ - 0.5 * fwBevel, -halfBevel, halfBevel)) / fwBevel;
        float jBevel = max(bCov.x, bCov.y) * isFloor;
        float joint = max(jCov.x, jCov.y) * isFloor;
        vec2 jBumpFade = 1.0 - smoothstep(vec2(0.012), vec2(0.042), fwSlab);
        float jointBump = max(jCov.x * jBumpFade.x, jCov.y * jBumpFade.y) * isFloor;
        float bevelBump = max(bCov.x * jBumpFade.x, bCov.y * jBumpFade.y) * isFloor;

        // Analytically filtered horizontal dressed-limestone architectural course reveals on vertical piers & parapet
        float courseD = abs(fract((vWorld.y - (${fyStr})) / 0.68 + 0.5) - 0.5) * 0.68;
        float fwCourseY = max(fwidth(vWorld.y), 0.002);
        float fwCourse = fwCourseY * 1.42;
        float halfCourse = 0.010;
        float cCov = (clamp(courseD + 0.5 * fwCourse, -halfCourse, halfCourse) - clamp(courseD - 0.5 * fwCourse, -halfCourse, halfCourse)) / fwCourse;
        float wallCourse = cCov * (1.0 - isFloor) * smoothstep((${fyStr}) + 0.12, (${fyStr}) + 0.22, vWorld.y);
        float wallCourseBump = wallCourse * (1.0 - smoothstep(0.012, 0.042, fwCourseY));

        vec3 floorBase = (vec3(0.705, 0.646, 0.560) + slabWarm * vec3(0.025, 0.010, -0.022))
                       * (1.0 + slabRnd * 0.060 + macro * 0.092 + vein * 0.064 + pore * 0.038 + microGrit * 0.022);
        vec3 wallBase = vec3(0.558, 0.526, 0.482)
                      * (1.0 + macro * 0.088 + vein * 0.052 + pore * 0.042 + microGrit * 0.024);
        // Subtle architectural plinth shadow rise on vertical parapet & flanking pier faces
        wallBase *= mix(0.80, 1.0, smoothstep((${fyStr}), (${fyStr}) + 0.58, vWorld.y));
        vec3 base = mix(wallBase, floorBase, isFloor);

        // Screen-space derivative analytical micro-relief with distance-filtered grooves to eliminate quad-derivative dashing
        float hVal = macro * 0.34 + vein * 0.38 + pore * 0.20 + microGrit * 0.10 - bevelBump * 0.34 - jointBump * 0.44 - wallCourseBump * 0.28;
        vec3 dPosX = dFdx(vWorld);
        vec3 dPosY = dFdy(vWorld);
        vec3 r1 = cross(dPosY, vNormal);
        vec3 r2 = cross(vNormal, dPosX);
        float det = dot(dPosX, r1);
        if (abs(det) > 1e-8) {
          vec3 surfGrad = sign(det) * (dFdx(hVal) * r1 + dFdy(hVal) * r2);
          s.normal = normalize(abs(det) * vNormal - surfGrad * mix(0.030, 0.024, isFloor));
        }

        // Exact seated contact AO centered directly on the 2 yawed 1940 bronze pedestals
        float ao40A = contactDiscAO(vWorld, vec3(${p40A[0].toFixed(4)}, ${fyStr}, ${p40A[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.21, 0.38, 0.72)
                    * contactDiscAO(vWorld, vec3(${p40A[0].toFixed(4)}, ${fyStr}, ${p40A[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.22, 0.74, 0.32);
        float ao40B = contactDiscAO(vWorld, vec3(${p40B[0].toFixed(4)}, ${fyStr}, ${p40B[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.21, 0.38, 0.72)
                    * contactDiscAO(vWorld, vec3(${p40B[0].toFixed(4)}, ${fyStr}, ${p40B[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.22, 0.74, 0.32);

        // Exact flush-socket hairline seam when empty (B0) -> grounded pedestal AO as the 4 piers deploy (B1/B2)
        float ao50 = 1.0;
        ao50 *= contactDiscAO(vWorld, vec3(${p50A[0].toFixed(4)}, ${fyStr}, ${p50A[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.20, 0.255, 0.28);
        ao50 *= contactDiscAO(vWorld, vec3(${p50B[0].toFixed(4)}, ${fyStr}, ${p50B[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.20, 0.255, 0.28);
        ao50 *= contactDiscAO(vWorld, vec3(${p50C[0].toFixed(4)}, ${fyStr}, ${p50C[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.20, 0.255, 0.28);
        ao50 *= contactDiscAO(vWorld, vec3(${p50D[0].toFixed(4)}, ${fyStr}, ${p50D[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.20, 0.255, 0.28);
        if (uTrussAO > 0.002) {
          float aoPeds = 1.0;
          aoPeds *= contactDiscAO(vWorld, vec3(${p50A[0].toFixed(4)}, ${fyStr}, ${p50A[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.17, 0.36, 0.68 * uTrussAO)
                  * contactDiscAO(vWorld, vec3(${p50A[0].toFixed(4)}, ${fyStr}, ${p50A[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.19, 0.68, 0.30 * uTrussAO);
          aoPeds *= contactDiscAO(vWorld, vec3(${p50B[0].toFixed(4)}, ${fyStr}, ${p50B[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.17, 0.36, 0.68 * uTrussAO)
                  * contactDiscAO(vWorld, vec3(${p50B[0].toFixed(4)}, ${fyStr}, ${p50B[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.19, 0.68, 0.30 * uTrussAO);
          aoPeds *= contactDiscAO(vWorld, vec3(${p50C[0].toFixed(4)}, ${fyStr}, ${p50C[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.17, 0.36, 0.68 * uTrussAO)
                  * contactDiscAO(vWorld, vec3(${p50C[0].toFixed(4)}, ${fyStr}, ${p50C[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.19, 0.68, 0.30 * uTrussAO);
          aoPeds *= contactDiscAO(vWorld, vec3(${p50D[0].toFixed(4)}, ${fyStr}, ${p50D[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.17, 0.36, 0.68 * uTrussAO)
                  * contactDiscAO(vWorld, vec3(${p50D[0].toFixed(4)}, ${fyStr}, ${p50D[1].toFixed(4)}), vec3(0.0, 1.0, 0.0), 0.19, 0.68, 0.30 * uTrussAO);
          ao50 *= aoPeds;
        }
        float aoTrussMass = contactDiscAO(vWorld, vec3(${X_1950.toFixed(2)}, ${fyStr}, 0.0), vec3(0.0, 1.0, 0.0), 0.55, 2.65, 0.22 * uTrussMassAO);

        // Perimeter junction AO along rear parapet sill and flanking gallery wing piers
        float rearWallAO = mix(1.0, contactPlaneAO(vWorld, vec3(0.0, ${fyStr}, -3.99), vec3(0.0, 0.0, 1.0), 1.55, 0.60), isFloor);
        float nearBack = 1.0 - smoothstep(-3.45, -1.85, vWorld.z);
        float sidePierAO = mix(1.0,
          contactPlaneAO(vWorld, vec3(-7.60, ${fyStr}, -4.15), vec3(1.0, 0.0, 0.0), 1.65, 0.42)
          * contactPlaneAO(vWorld, vec3(7.60, ${fyStr}, -4.15), vec3(-1.0, 0.0, 0.0), 1.65, 0.42),
          nearBack * isFloor);

        s.albedo = base * (1.0 - joint * 0.30 - jBevel * 0.045 - wallCourse * 0.16);
        float floorRough = clamp(0.56 + macro * 0.14 + vein * 0.13 + pore * 0.14 + microGrit * 0.08 + joint * 0.30, 0.38, 0.94);
        float wallRough = clamp(0.76 + macro * 0.10 + pore * 0.12 + microGrit * 0.08 + wallCourse * 0.16, 0.58, 0.96);
        s.roughness = mix(wallRough, floorRough, isFloor);
        s.ao = vCavity * ao40A * ao40B * ao50 * aoTrussMass * rearWallAO * sidePierAO;
      `,
    });

    // Terminate interior gallery floor cleanly beneath the rear limestone parapet sill (z = -4.40) so water opens flush beyond the glazing
    const floorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(36, 17.5)), stoneMat);
    floorMesh.rotation.x = -Math.PI * 0.5;
    floorMesh.position.set(0, FLOOR_Y, 4.35);
    floorMesh.userData.noShadow = true;
    stage.add(floorMesh);

    // Architectural window surround: low rear limestone sill curb & flanking wing piers
    const archParts = [
      makeBox(0, FLOOR_Y + 0.34, -4.35, 28, 0.68, 0.72, 0.025), // low sunlit parapet sill
      makeBox(-9.4, 0.65, -4.15, 3.6, 6.8, 1.3, 0.03),          // left flanking gallery wing pier
      makeBox(9.4, 0.65, -4.15, 3.6, 6.8, 1.3, 0.03),           // right flanking gallery wing pier
    ];
    const archGeo = trackGeo(mergeGeometries(archParts, { disposeInputs: true }));
    computeCreaseAO(archGeo, { minAngle: 0.16, maxAngle: 2.04, strength: 0.86 });
    stage.add(new THREE.Mesh(archGeo, stoneMat));

    // Warm-lit honed-limestone upper architectural header fascia with subtle horizontal bedding & recessed shadow reveal
    const lintelBotY = 1.52;
    const lintelMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM,
      uniforms: { uDaylight },
      shade: `
        float isBot = smoothstep(0.5, 0.95, -vNormal.y);
        vec2 fwL = max(fwidth(vWorld.xy), vec2(0.003));
        // Broad quarry mottling + delicate horizontal sedimentary limestone bedding + filtered fine mineral tooth
        float panelOuter = step(7.60, abs(vWorld.x));
        float panelMid = step(5.65, abs(vWorld.x)) * (1.0 - panelOuter);
        float panelSign = vWorld.x < 0.0 ? 1.0 : -1.0;
        float panelTone = panelOuter * (0.014 * panelSign - 0.010) + panelMid * (0.008 * panelSign);
        float textQuiet = mix(0.76, 1.0, smoothstep(2.8, 6.8, abs(vWorld.x)));

        float macro = mFbm2(vWorld.xy * vec2(0.24, 0.46) + vec2(1.4 + panelOuter * 2.1, -0.5), 4) - 0.5;
        float bedWarp = mFbm2(vWorld.xy * vec2(0.34, 0.88) + vec2(3.1, 1.4), 3) - 0.5;
        float bedding = mAnisoGrain(vWorld.xy * vec2(0.52, 2.25) + vec2(0.0, bedWarp * 0.82), vec2(15.0, 1.0), 0.24) - 0.5;
        float poreFade = 1.0 - smoothstep(0.015, 0.055, max(fwL.x, fwL.y));
        float pore = (mNoise2(vWorld.xy * vec2(8.5, 13.0)) - 0.5) * poreFade;
        float fine = (mNoise3(vWorld * 15.0) - 0.5) * poreFade;
        float stoneH = macro * 0.48 + bedding * 0.52 + pore * 0.16;
        float relief = clamp((dFdx(stoneH) * 0.55 - dFdy(stoneH) * 0.65) * 2.2, -0.032, 0.032) * textQuiet;

        // Filtered vertical ashlar expansion reveals aligned over flanking piers (x = ±7.60) & faint bay mullions (x = ±5.65)
        float fwJX = fwL.x * 1.45;
        float jPierL = 1.0 - smoothstep(0.008, 0.016 + fwJX, abs(vWorld.x + 7.60));
        float jPierR = 1.0 - smoothstep(0.008, 0.016 + fwJX, abs(vWorld.x - 7.60));
        float jBayL  = 1.0 - smoothstep(0.005, 0.012 + fwJX, abs(vWorld.x + 5.65));
        float jBayR  = 1.0 - smoothstep(0.005, 0.012 + fwJX, abs(vWorld.x - 5.65));
        float vSeam = max(jPierL, jPierR) * 0.145 + max(jBayL, jBayR) * 0.058;
        // Raking warm morning sunlight catchlight kissing the right-hand bevel lip of each vertical joint
        float lipL = 1.0 - smoothstep(0.006, 0.022 + fwJX, abs(vWorld.x + 7.575));
        float lipR = 1.0 - smoothstep(0.006, 0.022 + fwJX, abs(vWorld.x - 7.625));
        float vCatch = max(lipL, lipR) * 0.032 * (0.45 + 0.55 * uDaylight);

        // Crisp recessed architectural horizontal shadow-reveal reglet crowning the glazing entablature
        float regY = ${(lintelBotY + 0.195).toFixed(3)};
        float fwJY = fwL.y * 1.40;
        float regD = abs(vWorld.y - regY);
        float regGroove = 1.0 - smoothstep(0.011, 0.020 + fwJY, regD);
        float regTopAO = (1.0 - smoothstep(0.0, 0.075, vWorld.y - regY)) * step(regY, vWorld.y) * 0.052;
        float regBotLip = (1.0 - smoothstep(0.006, 0.024 + fwJY, abs(vWorld.y - (regY - 0.028)))) * 0.036;
        float lowerFillet = mix(0.935, 1.0, smoothstep(regY - 0.02, regY + 0.02, vWorld.y));
        float edgeBevel = smoothstep(${lintelBotY.toFixed(2)}, ${(lintelBotY + 0.068).toFixed(2)}, vWorld.y);
        float topCove = mix(0.905, 1.0, smoothstep(4.48, 3.62, vWorld.y));

        // Warm golden morning sunlight grazing across honed cream-limestone from the left into soft cool-stone shade
        float sunAcross = smoothstep(9.8, -9.8, vWorld.x) - 0.5;
        vec3 baseDim = vec3(0.755, 0.718, 0.660);
        vec3 baseBrt = vec3(0.908, 0.852, 0.764);
        vec3 faceCol = mix(baseDim, baseBrt, 0.44 + 0.56 * uDaylight);
        faceCol += sunAcross * vec3(0.098, 0.056, -0.012) * (0.48 + 0.52 * uDaylight);
        // Subtle cool-sky tint creeping softly into the recessed shadow reveal groove
        float grainMod = (macro * 0.068 + bedding * 0.056 + pore * 0.028 + fine * 0.018) * textQuiet;
        faceCol *= (1.0 + panelTone + grainMod + relief - vSeam - regTopAO + vCatch + regBotLip)
                 * lowerFillet * topCove * (0.86 + 0.14 * edgeBevel);
        vec3 regCol = faceCol * vec3(0.46, 0.49, 0.54);
        faceCol = mix(faceCol, regCol, regGroove * 0.82);
        vec3 soffitCol = faceCol * vec3(0.48, 0.56, 0.66);
        o = vec4(mix(faceCol, soffitCol, isBot), 1.0);
      `,
    });
    const lintelMesh = new THREE.Mesh(trackGeo(makeBox(0, lintelBotY + 1.95, -3.88, 30, 3.90, 0.96, 0.020)), lintelMat);
    lintelMesh.userData.noShadow = true;
    stage.add(lintelMesh);

    // Crisp anodized blackened-steel window surround (head reveal cornice, transom, outer jambs, mullions, sill cap & recessed baseboard skirting)
    const trimMat = stage.material({
      extraFrag: GLSL_MATH,
      specularAA: 0.74,
      surface: `
        float fine = mNoise3(vWorld * 18.0) - 0.5;
        s.albedo = vec3(0.018, 0.023, 0.031) * (1.0 + fine * 0.12);
        s.roughness = 0.34;
        s.metallic = 0.80;
        s.ao = vCavity;
      `,
    });
    const sillY = FLOOR_Y + 0.70;
    const winMidY = (sillY + lintelBotY) * 0.5;
    const winSpanH = lintelBotY - sillY + 0.04;
    const trimParts = [
      makeBox(0, sillY, -4.32, 16.0, 0.068, 0.84, 0.012),                       // drip-edged blackened-steel parapet sill cap
      makeBox(0, lintelBotY - 0.022, -3.52, 29.0, 0.048, 0.24, 0.006),          // front entablature drip-edge shadow reveal
      makeBox(0, lintelBotY - 0.032, -4.32, 16.0, 0.072, 0.18, 0.008),          // rear glazing head transom (keeps shutter slot clear)
      makeBox(-7.56, winMidY, -4.32, 0.095, winSpanH, 0.20, 0.008),             // left window perimeter jamb
      makeBox(7.56, winMidY, -4.32, 0.095, winSpanH, 0.20, 0.008),              // right window perimeter jamb
      makeBox(-0.18, winMidY, -4.32, 0.074, winSpanH, 0.16, 0.008),             // central structural window mullion
      makeBox(-5.65, winMidY, -4.32, 0.060, winSpanH, 0.14, 0.008),             // left bay mullion
      makeBox(5.65, winMidY, -4.32, 0.060, winSpanH, 0.14, 0.008),              // right bay mullion
      makeBox(0, FLOOR_Y + 0.032, -3.98, 22.0, 0.064, 0.055, 0.004),            // recessed rear parapet baseboard reveal
      makeBox(-9.4, FLOOR_Y + 0.032, -3.49, 3.64, 0.064, 0.052, 0.004),         // left pier front skirting
      makeBox(9.4, FLOOR_Y + 0.032, -3.49, 3.64, 0.064, 0.052, 0.004),          // right pier front skirting
      makeBox(-7.59, FLOOR_Y + 0.032, -3.74, 0.052, 0.064, 0.56, 0.004),        // left pier return skirting
      makeBox(7.59, FLOOR_Y + 0.032, -3.74, 0.052, 0.064, 0.56, 0.004),         // right pier return skirting
    ];
    stage.add(new THREE.Mesh(trackGeo(mergeGeometries(trimParts, { disposeInputs: true })), trimMat));

    // Tall anodized dark architectural blackout roller-shutter recessed cleanly behind the top lintel fascia
    // (slides upward from Beat 0 -> Beat 1, opening serene Puget Sound daylight across the glazing bay)
    const shutterGeo = trackGeo(makeBox(0, 0, 0, 18.8, 3.85, 0.08, 0.006));
    const shutterMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        // Crisp horizontal recessed industrial louvered architectural blind slats
        float slat = abs(fract(vLocal.y * 4.2) - 0.5);
        float groove = 1.0 - smoothstep(0.04, 0.11, slat);
        float fine = mAnisoGrain(vLocal.xy * 6.0, vec2(18.0, 1.0), 0.12) - 0.5;
        vec3 base = vec3(0.038, 0.052, 0.072) * (1.0 + fine * 0.16);
        s.albedo = base * (1.0 - groove * 0.56);
        s.roughness = mix(0.42, 0.78, groove);
        s.metallic = 0.66;
      `,
    });
    const shutterMesh = new THREE.Mesh(shutterGeo, shutterMat);
    shutterMesh.position.set(0, 0.72, -4.05);
    shutterMesh.userData.noShadow = true;
    stage.add(shutterMesh);

    // Overhead adjustable warm architectural skylight brise-soleil blades tucked high above the headline fascia sightline
    const louverMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        s.albedo = vec3(0.76, 0.73, 0.68);
        s.roughness = 0.72;
      `,
    });
    const louverGeo = trackGeo(makeBox(0, 0, 0, 0.085, 0.36, 9.5, 0.01));
    const louvers = [];
    for (let i = -7; i <= 7; i++) {
      const lm = new THREE.Mesh(louverGeo, louverMat);
      lm.position.set(i * 0.88, CEIL_Y + 0.98, -0.35);
      lm.userData.noShadow = true;
      stage.add(lm);
      louvers.push(lm);
    }

    // Refined shared anodized-bronze pedestal material
    const bronzeMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      specularAA: 0.75,
      surface: `
        vec3 bCol; float bRough, bMet; vec3 bN;
        surfBrushedMetalTri(vLocal * 3.0, vLocalNormal, vec3(0.48, 0.35, 0.19), vec2(1.5, 16.0), vNormal, bCol, bRough, bMet, bN);
        s.albedo = bCol;
        s.roughness = clamp(bRough * 0.82, 0.20, 0.50);
        s.metallic = 0.88;
        s.normal = bN;
        s.ao = vCavity;
      `,
    });

    // Machined raw bright cut-face cap steel material
    const cutCapMat = stage.material({
      extraFrag: GLSL_MATH,
      specularAA: 0.72,
      surface: `
        float mill = mAnisoGrain(vLocal.xy * 42.0, vec2(14.0, 1.0), 0.12) - 0.5;
        s.albedo = vec3(0.80, 0.82, 0.85) * (1.0 + mill * 0.08);
        s.roughness = 0.24;
        s.metallic = 0.92;
      `,
    });

    // ── 3. Left Bay: 1940 Shallow 8-ft Solid H-Section Plate Girder Specimen ──────────────
    const bay1940 = new THREE.Group();
    bay1940.position.set(X_1940, 0, 0);
    bay1940.rotation.y = SPEC_YAW;
    stage.add(bay1940);

    // Twin bronze balance stanchions supporting the oscillating 1940 solid deck specimen
    for (const pz of [-1.22, 1.22]) {
      const ped = new THREE.Mesh(trackGeo(buildPedestalGeo(DECK_Y - 0.14, 0.24, 0.064)), bronzeMat);
      ped.position.set(0, 0, pz);
      bay1940.add(ped);
    }

    const oldPivot = new THREE.Group();
    oldPivot.position.set(0, DECK_Y, 0);
    bay1940.add(oldPivot);

    const oldSteelMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      varyings: "out float vOldBuckle;",
      specularAA: 0.74,
      uniforms: { uOldFade },
      displace: `
        // Subtle residual permanent plastic flange wave echoing Scene 4's final yielded/buckled 1940 girder state
        float uz = clamp((pos.z + ${(LEN_1940 * 0.5).toFixed(3)}) / ${LEN_1940.toFixed(3)}, 0.0, 1.0);
        float capCalm = smoothstep(0.98, 0.84, uz) * smoothstep(0.06, 0.24, uz);
        float edgeX = smoothstep(${(W_1940 * 0.5 - 0.18).toFixed(3)}, ${(W_1940 * 0.5 - 0.055).toFixed(3)}, abs(pos.x));
        float edgeY = smoothstep(0.09, ${(H_1940 * 0.5).toFixed(3)}, abs(pos.y));
        float sgnX = pos.x >= 0.0 ? 1.0 : -1.0;
        float du = (uz - 0.62) / 0.24;
        float env = exp(-du * du) * capCalm * edgeX * edgeY;
        float w = sin(uz * 26.0 + sgnX * 1.3);
        pos.x += w * 0.022 * env;
        pos.y += cos(uz * 26.0) * 0.016 * env;
        nrm = normalize(nrm + vec3(0.0, 0.0, -cos(uz * 26.0 + sgnX * 1.3) * 0.24 * env));
        vOldBuckle = clamp(abs(w) * env * 1.15, 0.0, 1.0);
      `,
      surface: `
        vec3 baseTint = mix(vec3(0.048, 0.072, 0.106), vec3(0.062, 0.080, 0.102), uOldFade);
        vec3 mCol; float mRough, mMet; vec3 mN;
        surfBrushedMetalTri(vLocal * 2.2, vLocalNormal, baseTint, vec2(12.0, 1.8), vNormal, mCol, mRough, mMet, mN);
        float grit = mTriplanarFbm(vLocal * 4.5, vLocalNormal, 1.0) - 0.5;
        float isDeckTop = smoothstep(0.88, 0.99, vLocalNormal.y) * step(abs(vLocal.x), ${(W_1940 * 0.42).toFixed(3)}) * step(0.02, vLocal.y);
        vec3 steelCol = mCol * (1.0 + grit * 0.22);
        // Subtle darkened oxidized mill-scale crease trace matching Scene 4's yielding zone
        steelCol = mix(steelCol, vec3(0.18, 0.065, 0.048), smoothstep(0.28, 0.88, vOldBuckle) * 0.52);
        s.albedo = mix(steelCol, vec3(0.32, 0.33, 0.35) * (1.0 + grit * 0.14), isDeckTop);
        s.roughness = mix(clamp(mRough + 0.10, 0.26, 0.68), 0.84, isDeckTop);
        s.metallic = mix(0.74, 0.04, isDeckTop);
        s.normal = mN;
        s.ao = vCavity;
      `,
    });

    const { steelGeo: oldSteelGeo, capGeo: oldCapGeo } = build1940SpecimenGeos();
    oldPivot.add(
      new THREE.Mesh(trackGeo(oldSteelGeo), oldSteelMat),
      new THREE.Mesh(trackGeo(oldCapGeo), cutCapMat)
    );

    // Small oxidized-bronze front axial pivot cap tying directly back to Scene 4's rosette motif!
    const oldRosette = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.102, 0.046, 28)), bronzeMat);
    oldRosette.rotation.x = Math.PI * 0.5;
    oldRosette.position.set(0, 0.006, LEN_1940 * 0.5 + 0.022);
    oldPivot.add(oldRosette);

    // ── 4. Right Bay: 1950 Monumental Deep 33-ft Open-Air Stiffening Warren Truss ─────────
    const botY1950 = DECK_Y - H_1950; // Shared top roadway datum -> 4.125x deeper truss hangs boldly down!
    const bay1950 = new THREE.Group();
    bay1950.position.set(X_1950, 0, 0);
    bay1950.rotation.y = SPEC_YAW;
    stage.add(bay1950);

    const trussData = build1950WarrenTrussGeos();
    trackGeo(trussData.botGeo);
    trackGeo(trussData.diagGeo);
    trackGeo(trussData.topGeo);
    trackGeo(trussData.chordCapGeo);
    trackGeo(trussData.stripGeo);

    // Flush inlaid machined-bronze collar & dark anodized floor mounting sockets (clean in B0) + four telescoping bronze piers
    const socketCollarGeo = trackGeo(new THREE.CylinderGeometry(0.212, 0.224, 0.011, 32));
    socketCollarGeo.translate(0, FLOOR_Y + 0.0055, 0);
    const socketGeo = trackGeo(new THREE.CylinderGeometry(0.168, 0.172, 0.015, 32));
    socketGeo.translate(0, FLOOR_Y + 0.0075, 0);
    const peds1950 = [];
    for (const sx of [-trussData.trussX, trussData.trussX]) {
      for (const sz of [-1.52, 1.52]) {
        const collar = new THREE.Mesh(socketCollarGeo, bronzeMat);
        collar.position.set(sx, 0, sz);
        collar.userData.noShadow = true;
        bay1950.add(collar);
        const sock = new THREE.Mesh(socketGeo, trimMat);
        sock.position.set(sx, 0, sz);
        sock.userData.noShadow = true;
        bay1950.add(sock);
        const ped = new THREE.Mesh(trackGeo(buildPedestalGeo(botY1950 - 0.04, 0.19, 0.052)), bronzeMat);
        ped.position.set(sx, 0, sz);
        bay1950.add(ped);
        peds1950.push(ped);
      }
    }

    // Crisp architectural matte deep coastal steel-teal finish delivering razor lattice silhouette vs. cerulean-ivory sky
    const trussMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MATERIALS,
      specularAA: 0.78,
      surface: `
        vec3 mCol; float mRough, mMet; vec3 mN;
        surfBrushedMetalTri(vLocal * 2.4, vLocalNormal, vec3(0.044, 0.124, 0.162), vec2(1.8, 12.0), vNormal, mCol, mRough, mMet, mN);
        float micro = mTriplanarFbm(vLocal * 5.0, vLocalNormal, 1.0) - 0.5;
        s.albedo = mCol * (1.0 + micro * 0.16);
        s.roughness = clamp(mRough + 0.02, 0.22, 0.52);
        s.metallic = 0.76;
        s.normal = mN;
        s.ao = vCavity;
      `,
    });

    const boltMat = stage.material({
      instanced: true,
      specularAA: 0.78,
      surface: `
        s.albedo = vec3(0.24, 0.34, 0.38);
        s.roughness = 0.36;
        s.metallic = 0.84;
      `,
    });
    const boltUnit = trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.012, 6));
    boltUnit.rotateZ(Math.PI * 0.5);
    const botBolts = trussData.boltSpecs.filter((b) => !b.top);
    const topBolts = trussData.boltSpecs.filter((b) => b.top);

    const trussRoot = new THREE.Group();
    trussRoot.position.set(0, botY1950, 0);
    bay1950.add(trussRoot);

    const trussBotGroup = new THREE.Group();
    trussBotGroup.add(new THREE.Mesh(trussData.botGeo, trussMat));
    trussBotGroup.add(new THREE.Mesh(trussData.chordCapGeo, cutCapMat));
    trussBotGroup.add(
      createInstancedField(boltUnit, boltMat, botBolts.length, (i, _c, api) => {
        const b = botBolts[i];
        api.pos(b.x, b.y, b.z);
      })
    );
    trussRoot.add(trussBotGroup);

    const trussDiagGroup = new THREE.Group();
    trussDiagGroup.add(new THREE.Mesh(trussData.diagGeo, trussMat));
    trussRoot.add(trussDiagGroup);

    const trussTopGroup = new THREE.Group();
    trussTopGroup.position.set(0, H_1950, 0);
    trussTopGroup.add(new THREE.Mesh(trussData.topGeo, trussMat));
    trussTopGroup.add(new THREE.Mesh(trussData.chordCapGeo, cutCapMat));
    trussTopGroup.add(
      createInstancedField(boltUnit, boltMat, topBolts.length, (i, _c, api) => {
        const b = topBolts[i];
        api.pos(b.x, b.y, b.z);
      })
    );
    trussRoot.add(trussTopGroup);

    // Architectural smooth matte light-stone roadway deck ribbons parting horizontally to expose
    // THREE bright unmistakable open-air longitudinal aerodynamic deck slots (ZERO lane markings!)
    const deckSlabMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        float g = mAnisoGrain(vLocal.xz * 8.0, vec2(1.0, 18.0), 0.14) - 0.5;
        float n = mNoise2(vLocal.xz * 26.0) - 0.5;
        s.albedo = vec3(0.76, 0.734, 0.688) * (1.0 + g * 0.06 + n * 0.04);
        s.roughness = 0.80;
        s.metallic = 0.06;
        s.ao = vCavity;
      `,
    });
    const stripClosedX = [-0.51, -0.17, 0.17, 0.51];
    const stripOpenX = [-0.90, -0.30, 0.30, 0.90]; // Creates three gleaming 0.26-unit open aerodynamic slots at -0.60, 0.0, +0.60!
    const deckStrips = stripClosedX.map((cx) => {
      const m = new THREE.Mesh(trussData.stripGeo, deckSlabMat);
      m.position.x = cx;
      trussTopGroup.add(m);
      return m;
    });

    // Crisp instanced transverse brushed-steel open grating bars bridging the three longitudinal aerodynamic slots
    const slotXs = [-0.60, 0.0, 0.60];
    const barsPerSlot = 38;
    const grateGeo = trackGeo(makeBox(0, 0.062, 0, 0.25, 0.012, 0.018, 0.002));
    const grateMat = stage.material({
      instanced: true,
      surface: `
        s.albedo = vec3(0.46, 0.56, 0.62);
        s.roughness = 0.34;
        s.metallic = 0.86;
      `,
    });
    const slotGrates = createInstancedField(grateGeo, grateMat, slotXs.length * barsPerSlot, (i, _c, api) => {
      const si = Math.floor(i / barsPerSlot);
      const bi = i % barsPerSlot;
      const bz = lerp(-trussData.halfL + 0.04, trussData.halfL - 0.04, bi / (barsPerSlot - 1));
      api.pos(slotXs[si], 0, bz);
    });
    trussTopGroup.add(slotGrates);

    // ── 5. Depth-Sorted Daylight-Legible Airflow Ribbons (Explicit Back-to-Front Alpha Planes)
    // Left bay (1940): rear plane behind rear pedestal (z = -1.42) & primary plane along midspan (z = 0.24, behind front pedestal)
    const oldFlowMat = stage.material(
      {
        attributes: "in vec4 aMeta;",
        varyings: "out vec2 vFuv; out float vTurb; out float vWeight; out float vLocalY; out float vDepthPlane;",
        uniforms: { uFlowT, uTwist1940, uOldFade, uDaylight },
        displace: `
          float y0 = aMeta.x;
          float z0 = aMeta.y;
          float side = aMeta.z;
          vWeight = aMeta.w;
          vFuv = uv;
          vDepthPlane = clamp((z0 + 1.50) / 1.80, 0.0, 1.0);
          float rx = pos.x;
          float ry = y0 - (${DECK_Y.toFixed(2)});
          float sgn = ry >= 0.0 ? 1.0 : -1.0;
          float leX = -1.16;
          float teX = 1.16;
          float hit = smoothstep(leX - 0.64, leX + 0.12, rx);
          float wake = smoothstep(leX - 0.06, leX + 0.56, rx);
          float lee = smoothstep(teX - 0.35, teX + 0.95, rx);
          // Blunt deflection curving airflow cleanly above & below the solid 8-ft girder into flaring separation eddies
          float tiltY = clamp(rx, leX, teX) * sin(uTwist1940);
          float clearH = ${(H_1940 * 0.5 + 0.17).toFixed(3)} * hit + 0.16 * lee * (0.45 + 0.55 * abs(ry));
          float yWrap = (${DECK_Y.toFixed(2)}) + tiltY * hit + sgn * sqrt(ry * ry + clearH * clearH);
          float dyBand = exp(-pow(ry / 0.84, 2.0));
          float dxW = max(0.0, rx - leX);
          float rowSkew = ry * 1.35;
          float phase1 = dxW * 3.05 - uFlowT * 4.2 + z0 * 0.95 + sgn * 0.55;
          float phase2 = dxW * 6.10 - uFlowT * 7.4 - z0 * 0.65 + sgn * 1.45;
          float curlY = sin(phase1 + rowSkew * 0.45) * (0.21 + 0.18 * lee) * wake * dyBand
                      + cos(phase2 - rowSkew * 0.60) * (0.075 + 0.055 * lee) * wake * dyBand;
          float curlX = cos(phase1 + rowSkew * 0.45) * (0.14 + 0.10 * lee) * sgn * wake * dyBand
                      - sin(phase2) * 0.045 * wake * dyBand;
          float halfW = mix(0.019, 0.038, wake * dyBand) * mix(0.84, 1.04, vDepthPlane);
          float finalY = yWrap + curlY + side * halfW;
          pos = vec3(pos.x + curlX, finalY, z0 + sin(dxW * 2.3 - uFlowT * 3.4 + rowSkew) * 0.055 * wake);
          vLocalY = finalY;
          vTurb = clamp(wake * dyBand * (0.72 + 0.28 * abs(sin(dxW * 2.7 - uFlowT * 3.8 + sgn * 0.4))), 0.0, 1.0);
        `,
        shade: `
          float d = abs(vFuv.y - 0.5) * 2.0;
          float core = exp(-d * d * 3.1);
          float halo = exp(-d * d * 1.15) * 0.38;
          float across = clamp(core + halo, 0.0, 1.0);
          float ends = smoothstep(0.0, 0.13, vFuv.x) * (1.0 - smoothstep(0.80, 1.0, vFuv.x));
          float topFade = smoothstep(1.60, 1.24, vLocalY);
          float botFade = smoothstep(${(FLOOR_Y + 0.70).toFixed(2)}, ${(FLOOR_Y + 1.22).toFixed(2)}, vLocalY);
          float pulse = 0.76 + 0.24 * sin(vFuv.x * 22.0 - uFlowT * 5.2 + vDepthPlane * 1.8);
          float dayMask = smoothstep(0.34, 0.88, uDaylight);
          // B0 dark shutter stays luminous ember-vermilion; B1-B2 shifts to deep, high-opacity dark vermilion ink so
          // eddies read consistently across bright sky, coastal water, and the rear bronze leg without neon flare
          vec3 lamCol = mix(vec3(0.11, 0.25, 0.38), vec3(0.022, 0.076, 0.136), dayMask);
          vec3 turbDark = mix(vec3(0.50, 0.12, 0.045), vec3(0.72, 0.15, 0.048), vDepthPlane);
          vec3 turbDay = mix(vec3(0.19, 0.022, 0.006), vec3(0.32, 0.038, 0.007), vDepthPlane);
          turbDay = mix(turbDay * 0.72, turbDay, core);
          vec3 turbCol = mix(turbDark, turbDay, dayMask);
          vec3 col = mix(lamCol, turbCol, smoothstep(0.06, 0.58, vTurb));
          float dim = mix(1.0, 0.94, uOldFade);
          float opBase = mix(mix(0.28, 0.58, vTurb), mix(0.46, 0.88, vTurb), dayMask);
          float a = across * ends * topFade * botFade * pulse * vWeight * opBase * dim;
          if (a < 0.008) discard;
          o = vec4(col, a);
        `,
      },
      { transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide }
    );
    for (const zp of [
      { z: -1.42, weight: 0.60, order: 3 },
      { z: 0.24, weight: 0.98, order: 4 },
    ]) {
      const planeGeo = trackGeo(
        buildBayFlowGeo({
          rows: 9,
          yMin: DECK_Y - 0.84,
          yMax: DECK_Y + 0.62,
          zPlanes: [{ z: zp.z, weight: zp.weight }],
          xStart: -2.28,
          xEnd: 2.18,
          segX: 120,
          mode: "solid",
        })
      );
      const planeMesh = new THREE.Mesh(planeGeo, oldFlowMat);
      planeMesh.userData.noShadow = true;
      planeMesh.userData.customDepth = true;
      planeMesh.renderOrder = zp.order;
      bay1940.add(planeMesh);
    }

    // Right bay (1950): back-to-front sorted saturated slate-teal laminar streamlines sailing through open Warren bays
    const newFlowMat = stage.material(
      {
        attributes: "in vec4 aMeta;",
        varyings: "out vec2 vFuv; out float vWeight; out float vDepthPlane; out float vInsideTruss; out float vRowY;",
        uniforms: { uFlowT, uOpenFlowAlpha },
        displace: `
          float y0 = aMeta.x;
          float z0 = aMeta.y;
          float side = aMeta.z;
          vWeight = aMeta.w;
          vFuv = uv;
          vRowY = y0;
          vDepthPlane = clamp((z0 + 1.65) / 2.15, 0.0, 1.0);
          float rx = pos.x;
          vInsideTruss = smoothstep(-1.40, -0.72, rx) * (1.0 - smoothstep(0.82, 1.50, rx));
          // Ultra-gentle negligible ripple (< 0.012 world units) showing unobstructed laminar pass-through
          float whisper = sin(rx * 2.1 - uFlowT * 4.0 + y0 * 1.5) * 0.011;
          float halfW = mix(0.021, 0.030, vDepthPlane);
          pos = vec3(pos.x, y0 + whisper + side * halfW, z0);
        `,
        shade: `
          if (uOpenFlowAlpha < 0.004) discard;
          float d = abs(vFuv.y - 0.5) * 2.0;
          float core = exp(-d * d * 3.0);
          float halo = exp(-d * d * 1.15) * 0.34;
          float across = clamp(core + halo, 0.0, 1.0);
          float ends = smoothstep(0.0, 0.14, vFuv.x) * (1.0 - smoothstep(0.80, 1.0, vFuv.x));
          float dash = 0.74 + 0.26 * sin(vFuv.x * 18.0 - uFlowT * 5.4 + vWeight * 2.8 + vRowY * 1.1);
          vec3 farCol = vec3(0.014, 0.168, 0.230);
          vec3 nearCol = vec3(0.005, 0.130, 0.192);
          vec3 col = mix(farCol, nearCol, vDepthPlane);
          col = mix(col * 0.76, col, core);
          // Subtle inner-bay filament sheen keeps threads crisp where crossing dark shaded steel chords
          col += vec3(0.012, 0.060, 0.072) * core * core * vInsideTruss * vDepthPlane;
          float a = across * ends * dash * vWeight * 0.88 * uOpenFlowAlpha;
          if (a < 0.008) discard;
          o = vec4(col, a);
        `,
      },
      { transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide }
    );
    for (const zp of [
      { z: -1.58, weight: 0.48, order: 3 },
      { z: -0.56, weight: 0.74, order: 4 },
      { z: 0.46, weight: 0.98, order: 5 },
    ]) {
      const planeGeo = trackGeo(
        buildBayFlowGeo({
          rows: 9,
          yMin: botY1950 + 0.18,
          yMax: DECK_Y - 0.14,
          zPlanes: [{ z: zp.z, weight: zp.weight }],
          xStart: -2.28,
          xEnd: 2.48,
          segX: 84,
          mode: "open",
        })
      );
      const planeMesh = new THREE.Mesh(planeGeo, newFlowMat);
      planeMesh.userData.noShadow = true;
      planeMesh.userData.customDepth = true;
      planeMesh.renderOrder = zp.order;
      bay1950.add(planeMesh);
    }

    // Back-to-front sorted curved rising pressure-relief plumes venting upward & leeward through the 3 open deck slots
    const slotXsSorted = [0.60, 0.0, -0.60];
    const slotFlowMesh = new THREE.Mesh(
      trackGeo(buildSlotUpdraftGeo(slotXsSorted, trussData.halfL)),
      stage.material(
        {
          attributes: "in vec4 aMeta;",
          varyings: "out vec2 vSuv; out float vSph; out float vSdw; out float vLocalY;",
          uniforms: { uFlowT, uSlotFlowAlpha },
          displace: `
            vSuv = uv;
            vSph = aMeta.x;
            vSdw = aMeta.z;
            pos.x += sin(uv.x * 6.28318 - uFlowT * 3.8 + aMeta.x) * 0.022 * smoothstep(0.0, 0.35, uv.x);
            vLocalY = pos.y;
          `,
          shade: `
            if (uSlotFlowAlpha < 0.004) discard;
            float env = smoothstep(0.0, 0.16, vSuv.x) * (1.0 - smoothstep(0.66, 1.0, vSuv.x));
            float topFade = smoothstep(0.88, 0.62, vLocalY);
            float d = abs(vSuv.y - 0.5) * 2.0;
            float core = exp(-d * d * 2.8);
            float halo = exp(-d * d * 1.1) * 0.36;
            float across = clamp(core + halo, 0.0, 1.0);
            float travel = 0.72 + 0.28 * sin(vSuv.x * 11.5 - uFlowT * 5.0 + vSph);
            vec3 col = mix(vec3(0.004, 0.118, 0.178), vec3(0.012, 0.200, 0.258), smoothstep(0.15, 0.88, vSuv.x));
            col = mix(col * 0.76, col, core);
            float a = env * topFade * across * travel * vSdw * 0.86 * uSlotFlowAlpha;
            if (a < 0.008) discard;
            o = vec4(col, a);
          `,
        },
        { transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide }
      )
    );
    slotFlowMesh.position.set(0, DECK_Y, 0);
    slotFlowMesh.userData.noShadow = true;
    slotFlowMesh.userData.customDepth = true;
    slotFlowMesh.renderOrder = 6;
    bay1950.add(slotFlowMesh);

    // Subtle backlit dust motes catching clear morning daylight across the gallery opening
    const dust = stage.dust({
      count: 85,
      bounds: [14.5, 5.8, 7.2],
      center: [0.2, 0.4, 0.0],
      size: 0.022,
      color: 0xfff8ea,
      opacity: 0.22,
      drift: 0.16,
      seed: 1950,
      goboLit: true,
      shadowTest: false,
      cocStrength: 2.4,
      maxPointPx: 8,
      energyBoost: 1.25,
    });

    // ── 6. Declarative 3-Beat Sunlit Architectural Camera Rig ─────────────────────────────
    const director = stage.director(
      [
        // B0: Focused framing on the yielded 1940 solid plate girder with generous lower floor room clear of all citations
        { beat: 0, at: 0.0, pos: [-2.60, 1.66, 10.75], target: [-1.92, -0.34, 0.0], fov: 33.8, roll: 0.0, ease: ease.out3 },
        { beat: 0, at: 2.35, pos: [-1.62, 1.76, 12.10], target: [-1.04, -0.58, 0.0], fov: 33.8, roll: 0.0, ease: ease.io3 },
        // B1: Balanced pull-back framing the exact 8 ft vs. 33 ft comparison with clean outer & floor margins
        { beat: 1, at: 3.16, pos: [0.22, 1.88, 13.95], target: [-0.08, -0.50, 0.0], fov: 34.0, roll: 0.0, ease: ease.io3 },
        // B2: Serene elevated gallery landing hold showcasing both open Warren diagonals & aerodynamic deck slots
        { beat: 2, at: 2.25, pos: [0.54, 2.06, 14.35], target: [0.00, -0.52, 0.0], fov: 33.8, roll: 0.0, ease: ease.out3 },
      ],
      {
        beats: s05Redesign.beats,
        spline: true,
        hand: { ampX: 0.018, ampY: 0.011, ampRot: 0.0004, speed: 0.30 },
      }
    );

    // ── 7. 2D Editorial Overlay: Scale Calipers & Typography (framed cleanly by the real 3D alabaster lintel fascia)
    const ov = ctx.overlay();

    // Precision architectural height-comparison dimension caliper lines (Beat 1: 8 ft vs. 33 ft)
    const uDimAlpha = { value: 0 };
    const uDimL = { value: new THREE.Vector4(260, 420, 490, 0) }; // (x, yTop, yBot)
    const uDimR = { value: new THREE.Vector4(1650, 420, 720, 0) };
    const dimLines = makeOverlayShaderQuad(
      `uniform float uDimAlpha;
       uniform vec4 uDimL, uDimR;
       float drawCaliper(vec2 px, float x, float y0, float y1) {
         float inY = step(y0, px.y) * step(px.y, y1);
         float line = smoothstep(1.35, 0.3, abs(px.x - x)) * inY;
         float cap = smoothstep(11.0, 8.5, abs(px.x - x))
                   * max(smoothstep(1.4, 0.3, abs(px.y - y0)), smoothstep(1.4, 0.3, abs(px.y - y1)));
         return max(line * 0.88, cap);
       }
       void main() {
         if (uDimAlpha < 0.004) discard;
         vec2 px = vUv * vec2(1920.0, 1080.0);
         float cL = drawCaliper(px, uDimL.x, uDimL.y, uDimL.z);
         float cR = drawCaliper(px, uDimR.x, uDimR.y, uDimR.z);
         vec3 colL = vec3(0.66, 0.16, 0.09);
         vec3 colR = vec3(0.08, 0.25, 0.38);
         float a = clamp(max(cL, cR), 0.0, 1.0) * uDimAlpha;
         vec3 col = (colL * cL + colR * cR) * uDimAlpha;
         o = vec4(col, a);
       }`,
      { uDimAlpha, uDimL, uDimR },
      3
    );
    dimLines.set(0, 0, 1920, 1080);
    ov.add(dimLines.mesh);

    // Literal GPU text blocks (centered stack at x=960 -> balanced cleanly inside the real 3D architectural lintel fascia)
    const tB0Kicker = ctx.text("Therefore, redesign the cross-section — not a gust beat", {
      x: 960,
      y: 54,
      size: 23,
      font: "serifIt",
      color: "#8b200e",
      align: "center",
      tracking: 0.006,
      leading: 1.1,
    });
    const tB0Head = ctx.text("1950: Open to the wind", {
      x: 960,
      y: 84,
      size: 72,
      font: "serif",
      color: "#0b111a",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB0Sub = ctx.text("Steady wind never pulsed — so the 1950 replacement opened the deck", {
      x: 960,
      y: 166,
      size: 22,
      font: "text",
      color: "#1b2634",
      align: "center",
      tracking: 0.003,
      leading: 1.2,
    });
    const tB0Paper = ctx.text("K. Yusuf Billah & Robert H. Scanlan (1991), American Journal of Physics", {
      x: 1090,
      y: 948,
      size: 20,
      font: "serifIt",
      color: "#121a24",
      align: "center",
      tracking: 0.003,
      leading: 1.0,
    });

    const tB1Head = ctx.text("8-ft solid → 33-ft open truss", {
      x: 960,
      y: 92,
      size: 70,
      font: "serif",
      color: "#0b111a",
      align: "center",
      tracking: -0.022,
      leading: 1.0,
    });
    const tB1Sub = ctx.text("Open-air Warren trusses and aerodynamic deck slots let steady wind pass freely", {
      x: 960,
      y: 180,
      size: 23,
      font: "text",
      color: "#1b2634",
      align: "center",
      tracking: 0.003,
      leading: 1.2,
    });
    const tB1Cite = ctx.text("Billah & Scanlan (1991), “Resonance, Tacoma Narrows bridge failure, and undergraduate physics textbooks”", {
      x: 1090,
      y: 948,
      size: 20,
      font: "serifIt",
      color: "#121a24",
      align: "center",
      tracking: 0.001,
      leading: 1.0,
    });

    const tDim8 = ctx.text("8 ft", {
      x: 244,
      y: 444,
      size: 21,
      font: "monoMed",
      color: "#9a2614",
      align: "right",
      leading: 1.0,
    });
    const tDim33 = ctx.text("33 ft", {
      x: 1668,
      y: 540,
      size: 21,
      font: "monoMed",
      color: "#113d58",
      align: "left",
      leading: 1.0,
    });

    // Beat 2 final hold prose count: 10 ("~1 Hz ≠ 0.2 Hz") + 16 ("Not gusts — flutter") + 18 ("Billah & Scanlan 1991")
    // + 20 ("Modeled / illustrative") = 64 non-space chars (strictly <= 65; "1940" & "1950" are pure numeric ticks).
    const tB2Head = ctx.text("~1 Hz ≠ 0.2 Hz", {
      x: 960,
      y: 88,
      size: 86,
      font: "serif",
      color: "#0b111a",
      align: "center",
      tracking: -0.018,
      leading: 1.0,
    });
    const tB2Sub = ctx.text("Not gusts — flutter", {
      x: 960,
      y: 188,
      size: 25,
      font: "text",
      color: "#1b2634",
      align: "center",
      tracking: 0.005,
      leading: 1.2,
    });
    const tB2Cite = ctx.text("Billah & Scanlan 1991", {
      x: 960,
      y: 948,
      size: 20,
      font: "serifIt",
      color: "#121a24",
      align: "center",
      tracking: 0.004,
      leading: 1.0,
    });

    const tYear1940 = ctx.text("1940", {
      x: 520,
      y: 864,
      size: 22,
      font: "monoMed",
      color: "#821c0d",
      align: "center",
      tracking: 0.06,
      leading: 1.0,
    });
    const tYear1950 = ctx.text("1950", {
      x: 1350,
      y: 864,
      size: 22,
      font: "monoMed",
      color: "#0d334b",
      align: "center",
      tracking: 0.06,
      leading: 1.0,
    });

    const tModel = ctx.text("Modeled / illustrative", {
      x: 112,
      y: 944,
      size: 20,
      font: "mono",
      color: "#121a24",
      tracking: 0.04,
      leading: 1.0,
    });

    const allTexts = [
      tB0Kicker, tB0Head, tB0Sub, tB0Paper,
      tB1Head, tB1Sub, tB1Cite, tDim8, tDim33,
      tB2Head, tB2Sub, tB2Cite,
      tYear1940, tYear1950, tModel,
    ];
    ov.add(...allTexts);

    const setBlk = (blk, alpha) => {
      blk.alpha = clamp(alpha);
      blk.mesh.visible = blk.alpha > 0.004;
    };

    const projVec = new THREE.Vector3();
    const projectVirt = (wx, wy, wz) => {
      projVec.set(wx, wy, wz).project(stage.cam);
      return [(projVec.x * 0.5 + 0.5) * 1920, (0.5 - projVec.y * 0.5) * 1080];
    };

    // Optional interactive side-by-side focus bias (-1 = inspect 1940 solid, 0 = full comparison, +1 = inspect 1950 truss)
    let focusTarget = 0;
    let focusBias = 0;

    return {
      enter() {
        focusTarget = 0;
        focusBias = 0;
      },

      update(s) {
        const dt = clamp(s.dt || 0.016, 0, 0.05);
        focusBias = lerp(focusBias, focusTarget, damp(5.2, dt));

        const p0 = s.p[0];
        const p1 = s.p[1];
        const p2 = s.p[2];

        uFlowT.value = s.t * 1.15 + p0 * 1.4 + p1 * 2.0 + p2 * 1.6;

        // 1940 solid plate girder keeps rocking torsionally in steady airflow (proving unchanged instability of closed H)
        const rockAmp = lerp(0.32, 0.24, ease.io3(p2));
        const thetaOld = rockAmp * Math.sin(s.t * TAU * 0.2 + 0.95);
        oldPivot.rotation.z = thetaOld;
        uTwist1940.value = thetaOld;

        // Dramatic daylight reveal: tall dark shutter retracts upward into the recessed top lintel pocket
        const daylight = clamp(ease.io3(p0) * 0.34 + ease.out3(smoothRange(0.0, 0.68, p1)) * 0.66, 0.06, 1.0);
        uDaylight.value = daylight;
        shutterMesh.position.y = lerp(-0.08, 3.92, ease.io3(clamp(p0 * 0.24 + smoothRange(0.0, 0.66, p1) * 0.86, 0, 1)));
        shutterMesh.visible = shutterMesh.position.y < 3.78;

        const bladeTilt = lerp(1.24, 0.14, daylight);
        for (let i = 0; i < louvers.length; i++) {
          louvers[i].rotation.z = bladeTilt;
        }

        // Precision telescoping rise of the four bronze seat piers & accordion unfolding of the 1950 33-ft Warren truss
        const trussRise = ease.out4(smoothRange(0.08, 0.70, p1));
        const botAppear = p2 > 0 ? 1.0 : ease.out3(smoothRange(0.0, 0.26, p1));
        for (let i = 0; i < peds1950.length; i++) {
          const ped = peds1950[i];
          const scY = Math.max(0.002, botAppear);
          ped.scale.set(1, scY, 1);
          ped.position.y = FLOOR_Y * (1.0 - scY);
          ped.visible = botAppear > 0.01;
        }
        trussRoot.visible = botAppear > 0.008;
        trussBotGroup.position.y = lerp(-0.54, 0.0, botAppear);
        const diagScale = Math.max(0.008, p2 > 0 ? 1.0 : trussRise);
        trussDiagGroup.scale.set(1, diagScale, 1);
        trussTopGroup.position.y = H_1950 * diagScale + lerp(-0.48, 0.0, botAppear) * (1 - diagScale);

        // Slide top deck ribbons horizontally apart into wide gleaming open-air aerodynamic deck slots
        const slotOpen = p2 > 0 ? 1.0 : ease.io3(smoothRange(0.48, 0.92, p1));
        for (let i = 0; i < deckStrips.length; i++) {
          deckStrips[i].position.x = lerp(stripClosedX[i], stripOpenX[i], slotOpen);
        }
        slotGrates.visible = slotOpen > 0.25;
        slotGrates.scale.set(clamp((slotOpen - 0.20) / 0.80, 0.01, 1.0), 1, 1);

        uOpenFlowAlpha.value = p2 > 0 ? 1.0 : smoothRange(0.42, 0.86, p1);
        uSlotFlowAlpha.value = p2 > 0 ? 1.0 : smoothRange(0.56, 0.92, p1);
        uOldFade.value = ease.io3(p2) * 0.62;
        uTrussAO.value = botAppear;
        uTrussMassAO.value = p2 > 0 ? 1.0 : trussRise;

        // Warm golden raking coastal morning sunlight contrasting cool maritime sky-bounce shadows across honed travertine
        const sunInt = lerp(2.75, 4.35, daylight);
        const shBlend = p2 > 0 ? 1.0 : ease.io3(smoothRange(0.0, 0.22, p1));
        stage.setLight({
          dir: [lerp(-0.56, -0.62, daylight), lerp(0.42, 0.45, daylight), lerp(0.71, 0.64, daylight)],
          color: [1.0, lerp(0.825, 0.858, daylight), lerp(0.605, 0.652, daylight)],
          intensity: sunInt,
          sky: [lerp(0.088, 0.135, daylight), lerp(0.168, 0.265, daylight), lerp(0.315, 0.485, daylight)],
          ground: [lerp(0.048, 0.070, daylight), lerp(0.060, 0.088, daylight), lerp(0.088, 0.126, daylight)],
          envIntensity: lerp(0.40, 0.48, daylight),
          bounceStrength: lerp(0.17, 0.24, daylight),
          shadowExtent: lerp(6.6, 9.4, shBlend),
          shadowTarget: [lerp(-2.2, 0.5, shBlend), -0.7, lerp(-0.2, -0.3, shBlend)],
          shadowBias: 0.00034,
          shadowRadius: lerp(4.0, 3.6, shBlend),
          gobo: {
            type: "window",
            scale: 0.058,
            bar: 0.12,
            softness: 0.32,
            strength: lerp(0.32, 0.20, daylight),
            offset: [lerp(0.14, 0.05, daylight), -0.06],
          },
        });
        dust.setOpacity(lerp(0.08, 0.24, daylight));

        // Gentle airy steady coastal breeze (zero eerie hum or flutter tension!)
        if (!s.isPreview && ctx.audio) {
          ctx.audio.param("wind", lerp(0.18, 0.26, daylight) * (1 - smoothRange(0.5, 1.0, p2) * 0.28));
          ctx.audio.param("water", 0.06 * daylight);
          ctx.audio.param("hum", 0.0);
          ctx.audio.param("tension", 0.0);
        }

        const mx = (s.mouse?.x || 0) * 0.22;
        const my = (s.mouse?.y || 0) * 0.12;
        director.update(s, {
          offsetPos: [mx + focusBias * 2.15, my - Math.abs(focusBias) * 0.18, -Math.abs(focusBias) * 2.35],
          offsetTarget: [mx * 0.24 + focusBias * 2.25, my * 0.16, 0],
        });
        stage.cam.updateMatrixWorld();

        // Stagger incoming overlay fade cleanly until shutter-daylight-lift clears midpoint (zero duplicate bottom captions)
        const enterFade = smoothRange(0.64, 0.92, s.enter ?? 1);
        const csY = Math.cos(SPEC_YAW);
        const snY = Math.sin(SPEC_YAW);
        const projectBay = (ox, lx, ly, lz) =>
          projectVirt(ox + lx * csY + lz * snY, ly, -lx * snY + lz * csY);

        // Project exact outer silhouette edges of BOTH yawed specimens so 8 ft & 33 ft calipers clear all steel diagonals
        const dimVis = smoothRange(0.46, 0.88, p1) * (1 - smoothRange(0.0, 0.34, p2)) * enterFade;
        uDimAlpha.value = dimVis * 0.94;
        const [lxf, lyTopF] = projectBay(X_1940, -W_1940 * 0.5, DECK_Y + H_1940 * 0.5, LEN_1940 * 0.5);
        const [lxb] = projectBay(X_1940, -W_1940 * 0.5, DECK_Y + H_1940 * 0.5, -LEN_1940 * 0.5);
        const [, lyBotF] = projectBay(X_1940, -W_1940 * 0.5, DECK_Y - H_1940 * 0.5, LEN_1940 * 0.5);
        const [rxtf, ryTopF] = projectBay(X_1950, trussData.trussX + 0.09, DECK_Y + 0.06, trussData.halfL + 0.07);
        const [rxbf, ryBotF] = projectBay(X_1950, trussData.trussX + 0.09, botY1950 - 0.06, trussData.halfL + 0.07);
        const [rxtb] = projectBay(X_1950, trussData.trussX + 0.09, DECK_Y + 0.06, -trussData.halfL - 0.07);
        const [pierFrontX] = projectVirt(7.60, (DECK_Y + botY1950) * 0.5, -3.50);
        const cLx = clamp(Math.min(lxf, lxb) - 38, 195, 580);
        const cRx = clamp(Math.max(Math.max(rxtf, rxbf, rxtb) + 38, pierFrontX + 12), 1420, 1760);
        uDimL.value.set(cLx, clamp(lyTopF, 290, 760), clamp(Math.max(lyBotF, lyTopF + 22), 312, 820), 0);
        uDimR.value.set(cRx, clamp(ryTopF, 290, 760), clamp(Math.max(ryBotF, ryTopF + 64), 354, 835), 0);
        tDim8.x = cLx - 16;
        tDim8.y = (uDimL.value.y + uDimL.value.z) * 0.5 - 10;
        tDim8.mesh.position.set(tDim8.x, tDim8.y, 0);
        tDim33.x = cRx + 16;
        tDim33.y = (uDimR.value.y + uDimR.value.z) * 0.5 - 10;
        tDim33.mesh.position.set(tDim33.x, tDim33.y, 0);
        setBlk(tDim8, dimVis * 0.96);
        setBlk(tDim33, dimVis * 0.96);

        // Pin "1940" strictly BELOW its front brass flared base, and "1950" centered in clear open floor between its twin front pedestals
        const [p40x] = projectBay(X_1940, 0, FLOOR_Y, 1.22);
        const [, p40RimY] = projectBay(X_1940, 0.24, FLOOR_Y, 1.48);
        const [p50FLx] = projectBay(X_1950, -trussData.trussX, FLOOR_Y, 1.52);
        const [p50FRx] = projectBay(X_1950, trussData.trussX, FLOOR_Y, 1.52);
        const yearY = clamp(p40RimY + 26, 828, 898);
        tYear1940.x = clamp(p40x, 240, 840);
        tYear1940.y = yearY;
        tYear1940.mesh.position.set(tYear1940.x, tYear1940.y, 0);
        tYear1950.x = clamp((p50FLx + p50FRx) * 0.5, 1180, 1680);
        tYear1950.y = yearY;
        tYear1950.mesh.position.set(tYear1950.x, tYear1950.y, 0);
        setBlk(tYear1940, smoothRange(0.18, 0.72, p0) * 0.92 * enterFade);
        setBlk(tYear1950, smoothRange(0.24, 0.76, p1) * 0.95 * enterFade);

        // Editorial typography beats — strict single visible centered headline group per beat
        const b0In = smoothRange(0.0, 0.62, p0);
        const b0Out = smoothRange(0.0, 0.38, p1);
        tB0Kicker.alpha = enterFade;
        tB0Head.alpha = enterFade;
        tB0Sub.alpha = enterFade;
        tB0Kicker.show(smoothRange(0.0, 0.68, b0In), { q: b0Out, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3, easeOut: ease.in3 });
        tB0Head.show(b0In, { q: b0Out, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4, easeOut: ease.in3 });
        tB0Sub.show(smoothRange(0.20, 0.88, b0In), { q: smoothRange(0.0, 0.72, b0Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });
        setBlk(tB0Paper, smoothRange(0.26, 0.82, p0) * (1 - b0Out) * 0.90 * enterFade);

        const b1In = smoothRange(0.18, 0.74, p1);
        const b1Out = smoothRange(0.0, 0.38, p2);
        tB1Head.alpha = enterFade;
        tB1Sub.alpha = enterFade;
        tB1Head.show(b1In, { q: b1Out, style: "rise", by: "word", stagger: 0.22, easeIn: ease.out4, easeOut: ease.in3 });
        tB1Sub.show(smoothRange(0.18, 0.86, b1In), { q: smoothRange(0.0, 0.72, b1Out), style: "fade", by: "word", stagger: 0.12, easeIn: ease.out3, easeOut: ease.in3 });
        setBlk(tB1Cite, smoothRange(0.24, 0.80, p1) * (1 - b1Out) * 0.90 * enterFade);

        const b2In = smoothRange(0.22, 0.78, p2);
        tB2Head.alpha = enterFade;
        tB2Sub.alpha = enterFade;
        tB2Head.show(b2In, { q: 0, style: "rise", by: "word", stagger: 0.24, easeIn: ease.out4 });
        tB2Sub.show(smoothRange(0.24, 0.90, b2In), { q: 0, style: "fade", by: "word", stagger: 0.16, easeIn: ease.out3 });
        setBlk(tB2Cite, smoothRange(0.32, 0.86, p2) * 0.92 * enterFade);

        setBlk(tModel, smoothRange(0.12, 0.66, p0) * 0.90 * enterFade);
        stage.sharedUniforms.uTime.value = s.t;
      },

      render(out, s) {
        stage.cameraBasis(stage.cam, bgPass.u);
        stage.updateShadow();
        stage.render(out, s, {
          bgPass,
          onCustomDepth: () => {},
          post: {
            ao: 0.72,
            aoRadius: 0.95,
            aoBias: 0.048,
            aoContact: 0.78,
            exposure: 1.00,
            bloom: 0.08,
            threshold: 1.18,
            halation: 0.04,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.22,
            saturation: 1.12,
            vignette: 0.18,
            grain: 0.011,
            ca: 0.00025,
            time: s.t,
          },
        });
        ov.render(out);
      },

      pointer(kind, px, py, s) {
        if (kind !== "down" || (s?.beat ?? 0) < 1) return;
        if (py < 260 || py > 910) return;
        if (px < 720) {
          focusTarget = focusTarget < -0.5 ? 0 : -1;
          ctx.sfx("click", { gain: 0.28 });
        } else if (px > 1200) {
          focusTarget = focusTarget > 0.5 ? 0 : 1;
          ctx.sfx("click", { gain: 0.28 });
        } else {
          focusTarget = 0;
        }
      },

      resize() {
        stage.resize();
      },

      dispose() {
        dimLines.dispose();
        bgPass.dispose();
        for (const t of allTexts) t.dispose?.();
        for (const d of disposables) d.dispose?.();
        stage.dispose();
      },
    };
  },
};
