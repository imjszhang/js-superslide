/**
 * Flagship Hero Scene (Stage 2 Slice): s03-dish
 * "No Brain, One Network: How a Single Cell Rebuilt Tokyo's Rail Map"
 *
 * Darkfield macro optical-bench reconstruction of Tero et al., Science 327, 439–442 (Jan 2010):
 * - Real deterministic Kirchhoff conductance solver (dD/dt = f(|Q|) - rD) across 36 oat flakes
 *   in the geographic layout of Tokyo and 35 surrounding Greater Tokyo cities.
 * - Two-pass refractive moist agar meniscus & double-walled fire-polished borosilicate petri dish.
 * - Dynamic vertex-displaced wet flattened plasmodial tubes with synced PCF depth pass,
 *   seamless flared syncytial Y-junction bosses, sculpted rolled oat flakes + bran crumbs,
 *   advancing ruffled anterior plasmodial fan, and iridescent retracted slime sheath trails.
 * - Projected photophobic light barriers (bay + inland mountains) paired with cone volumetrics.
 * - Beat 3 interactive pointer() inspection & single-link cut triggering live flow rerouting.
 */
import * as THREE from "three";
import {
  GLSL_MATH,
  GLSL_OPTICS,
  clamp,
  createInstancedField,
  createParametricSurface,
  ease,
  lerp,
  mergeGeometries,
  seededRandom,
  smoothRange,
} from "superslide";
import { AGAR_RADIUS, FIELD_EXTENT, buildPhysarumTokyo } from "./kanto-solver.js";

const INV_FIELD_SPAN = 1.0 / (FIELD_EXTENT * 2.0);
const EDGE_TEX_W = 1024;

// Shared deterministic tube vertex inflation chunk used by both lit & custom shadow/depth passes
const TUBE_DISPLACE_GLSL = `
  vec4 eState = vec4(0.0);
  if (aTubeB.z >= 0.0) {
    eState = texelFetch(uEdgeStateTex, ivec2(int(aTubeB.z + 0.5), 0), 0);
  }
  float isCut = eState.r;
  float boost = eState.g;
  float hover = eState.b;

  float arrival = aTubeA.x;
  float dExp = aTubeA.y;
  float dMid = aTubeA.z;
  float dFin = aTubeA.w;
  float axialU = aTubeB.x;
  float thetaN = aTubeB.y;
  float phasePos = aTubeB.w;
  float capWidth = aTubeC.x;
  float isCap = aTubeC.y;
  float endFlare = aTubeC.z;
  float flowMag = aTubeC.w;

  // Geodesic expansion wave radiating smoothly outward from Tokyo around bright barriers
  float grow = smoothstep(arrival - 0.035, arrival + 0.055, uFront);

  // Two-stage relaxation matching the Tero-Nakagaki conductance curve (explore -> prune -> final)
  float dStage1 = mix(dExp, dMid, uPrune);
  float dStage = mix(dStage1, dFin, uSettle);

  // Exploratory capillaries bloom during B1 and retract tip-first into their parent trunk
  if (isCap > 0.5) {
    float retractFront = 1.0 - smoothstep(0.05, 0.78, uPrune * 0.85 + uSettle * 0.35);
    float tipKeep = smoothstep(retractFront + 0.14, retractFront - 0.10, axialU);
    float stub = dFin * (1.0 - axialU);
    dStage = max(dExp * tipKeep * (1.0 - uSettle * 0.92), stub);
  }

  // Bidirectional cytoplasmic shuttle streaming: smooth slow reversing contraction wave (~1-2 min rhythm compressed)
  float shuttlePhase = sin(uTime * 0.42) * 7.4;
  float streamSpeed = mix(1.0, 2.35, boost);
  float peristalsis = sin(phasePos * 6.8 - shuttlePhase * streamSpeed + aTubeB.z * 0.37);
  float pulseGain = 1.0 + peristalsis * (0.065 + flowMag * 0.075 + boost * 0.14) * grow;

  // Interactive Beat 3 single-link severing: pull cut stubs apart cleanly around edge midpoint
  float gapMask = 1.0;
  float stubBulge = 1.0;
  if (isCut > 0.01) {
    float distMid = abs(axialU - 0.5);
    float halfGap = isCut * 0.24;
    gapMask = smoothstep(halfGap, halfGap + 0.095, distMid);
    stubBulge = 1.0 + exp(-pow((distMid - (halfGap + 0.075)) / 0.065, 2.0)) * isCut * 0.52;
  }

  float liveBoost = 1.0 + boost * 0.34 + hover * 0.22;
  float rawAmp = dStage * grow * gapMask;
  float vis = smoothstep(0.014, 0.055, rawAmp);

  float radBase = isCap > 0.5
    ? capWidth * (0.011 + rawAmp * 0.023) * (1.0 - axialU * 0.72)
    : (0.011 + pow(max(rawAmp, 0.0), 1.02) * 0.062) * (1.0 + endFlare * 0.54);

  float halfW = radBase * pulseGain * liveBoost * stubBulge * vis;
  float height = halfW * (isCap > 0.5 ? 0.56 : mix(0.62, 0.88, clamp(dFin, 0.0, 1.0)));

  // Flattened arched dome profile with concave capillary wetting skirts hugging y = 0 agar plane
  float sSide = thetaN * 2.0 - 1.0; // -1 .. +1
  float absS = abs(sSide);
  float ang = sSide * 1.5707963;
  float skirt = smoothstep(0.66, 1.0, absS);
  float lat = sSide * (1.0 + skirt * 0.34) * halfW;
  float arch = pow(max(cos(ang), 0.0), 0.72);
  float elevY = arch * height - skirt * 0.012 - (1.0 - vis) * 0.07;

  // Subtle organic axial pinch irregularity so arteries read like living syncytia, not extruded wire
  float bead = 1.0 + 0.075 * sin(phasePos * 19.0 + axialU * 9.42) * (1.0 - endFlare);
  pos.x += aFrame.x * lat * bead;
  pos.z += aFrame.y * lat * bead;
  pos.y = elevY;

  vec2 latDir = normalize(aFrame.xy + vec2(1e-5, 0.0));
  float nxAmt = sin(ang) * mix(1.0, 0.52, skirt);
  float nyAmt = max(0.14, cos(ang) * 1.28 + skirt * 0.58);
  nrm = normalize(vec3(latDir.x * nxAmt, nyAmt, latDir.y * nxAmt));

  vTubeData = vec4(rawAmp, flowMag, phasePos, axialU);
  vTubeFx = vec4(isCut, boost, hover, vis);
  vSkirt = skirt;
`;

function buildTubeNetworkGeometry(edges, capillaries) {
  const N_RAD = 11;
  let totalVerts = 0;
  let totalIdx = 0;

  for (const e of edges) {
    totalVerts += e.pts.length * N_RAD;
    totalIdx += (e.pts.length - 1) * (N_RAD - 1) * 6;
  }
  for (const c of capillaries) {
    totalVerts += c.pts.length * N_RAD;
    totalIdx += (c.pts.length - 1) * (N_RAD - 1) * 6;
  }

  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const aFrame = new Float32Array(totalVerts * 2);
  const aTubeA = new Float32Array(totalVerts * 4);
  const aTubeB = new Float32Array(totalVerts * 4);
  const aTubeC = new Float32Array(totalVerts * 4);
  const idx = new (totalVerts > 65535 ? Uint32Array : Uint16Array)(totalIdx);

  let vOff = 0;
  let iOff = 0;

  const emitRibbon = (pts, arrA, arrB, dExp, dMid, dFin, edgeId, capWidth, isCap, flowMag) => {
    const baseV = vOff;
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const u = i / (m - 1);
      const p = pts[i];
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(m - 1, i + 1)];
      let tx = pNext[0] - pPrev[0];
      let tz = pNext[1] - pPrev[1];
      const tl = Math.hypot(tx, tz) || 1e-4;
      tx /= tl;
      tz /= tl;
      const nx = -tz;
      const nz = tx;

      const arrival = lerp(arrA, arrB, u);
      const phasePos = arrival * 5.2 + Math.hypot(p[0] - 0.04, p[1] - 0.40) * 0.48;
      const dEnd = Math.min(u, 1 - u);
      const endFlare = isCap ? Math.pow(1 - u, 3.0) * 0.85 : Math.pow(clamp(1 - dEnd / 0.28), 2.1);

      for (let r = 0; r < N_RAD; r++) {
        const thetaN = r / (N_RAD - 1);
        pos[vOff * 3] = p[0];
        pos[vOff * 3 + 1] = 0;
        pos[vOff * 3 + 2] = p[1];
        nrm[vOff * 3 + 1] = 1;
        uv[vOff * 2] = u;
        uv[vOff * 2 + 1] = thetaN;
        aFrame[vOff * 2] = nx;
        aFrame[vOff * 2 + 1] = nz;

        aTubeA[vOff * 4] = arrival;
        aTubeA[vOff * 4 + 1] = dExp;
        aTubeA[vOff * 4 + 2] = dMid;
        aTubeA[vOff * 4 + 3] = dFin;

        aTubeB[vOff * 4] = u;
        aTubeB[vOff * 4 + 1] = thetaN;
        aTubeB[vOff * 4 + 2] = edgeId;
        aTubeB[vOff * 4 + 3] = phasePos;

        aTubeC[vOff * 4] = capWidth;
        aTubeC[vOff * 4 + 1] = isCap;
        aTubeC[vOff * 4 + 2] = endFlare;
        aTubeC[vOff * 4 + 3] = flowMag;
        vOff++;
      }
    }
    for (let i = 0; i < m - 1; i++) {
      for (let r = 0; r < N_RAD - 1; r++) {
        const a = baseV + i * N_RAD + r;
        const b = a + 1;
        const c = a + N_RAD;
        const d = c + 1;
        idx[iOff++] = a;
        idx[iOff++] = b;
        idx[iOff++] = c;
        idx[iOff++] = b;
        idx[iOff++] = d;
        idx[iOff++] = c;
      }
    }
  };

  for (const e of edges) {
    emitRibbon(e.pts, e.arrivalA, e.arrivalB, e.dExplore, e.dMid, e.dFinal, e.id, 1.0, 0.0, e.flowMag);
  }
  for (const c of capillaries) {
    emitRibbon(c.pts, c.arrivalA, c.arrivalB, 0.92, 0.24, c.stubKeep, -1.0, c.width, 1.0, 0.15);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aFrame", new THREE.BufferAttribute(aFrame, 2));
  geo.setAttribute("aTubeA", new THREE.BufferAttribute(aTubeA, 4));
  geo.setAttribute("aTubeB", new THREE.BufferAttribute(aTubeB, 4));
  geo.setAttribute("aTubeC", new THREE.BufferAttribute(aTubeC, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), AGAR_RADIUS + 0.5);
  return geo;
}

/**
 * Sculpted flattened rolled oat flake (Avena sativa) with characteristic deep central crease,
 * gently curled scalloped pressed margin, and fibrous surface undulation.
 */
function buildRolledOatGeometry() {
  return createParametricSurface(
    32,
    18,
    (u, v) => {
      const ang = u * Math.PI * 2;
      const phi = v * Math.PI; // 0 = top pole, PI = bottom pole
      const rho = Math.sin(phi);
      const ySign = Math.cos(phi);

      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Pinched organic oval hull with ragged pressed-mill scalloped rim
      const taper = 1.0 + 0.11 * ca;
      const scallop =
        1.0 +
        0.045 * Math.sin(ang * 3.0 + 0.7) +
        0.032 * Math.cos(ang * 5.0 - 1.1) +
        0.018 * Math.sin(ang * 9.0 + 0.4) * smoothRange(0.45, 1.0, rho);

      const rx = 0.215 * scallop;
      const rz = 0.156 * taper * scallop;
      const x = ca * rho * rx;
      const z = sa * rho * rz;

      const edgeRound = Math.pow(Math.max(0, 1 - rho * rho * 0.94), 0.46);
      const thickness = 0.056 * edgeRound;
      // Gently warped organic longitudinal rolled-oat crease (soft rather than a stark coffee-bean slit)
      const zWarp = z + Math.sin(x * 16.0 + 0.4) * 0.010;
      const creaseMask = Math.exp(-Math.pow(zWarp / 0.036, 2.0)) * (1.0 - smoothRange(0.56, 0.90, Math.abs(ca * rho)));
      const rollerCrimp = Math.sin(x * 42.0 + z * 8.0) * 0.0026 + Math.cos(z * 48.0 - x * 12.0) * 0.0020;
      const lumpy = Math.sin(x * 19.0 + 1.2) * Math.cos(z * 24.0 - 0.6) * 0.0062;
      const bow = (x * x * 0.16 - z * z * 0.08) * 0.32;
      const rimLip = smoothRange(0.72, 0.98, rho) * 0.007;

      let y;
      if (ySign >= 0) {
        y = ySign * thickness - creaseMask * 0.017 + rollerCrimp + lumpy + rimLip + bow;
      } else {
        y = ySign * (thickness * 0.36) + lumpy * 0.22 + bow;
      }
      return [x, y + 0.018, z];
    },
    { wrapU: true, flipWinding: true }
  );
}

/**
 * Revolved double-walled fire-polished borosilicate glass petri dish rim.
 */
function buildPetriWallGeometry(rIn = AGAR_RADIUS - 0.01, rOut = AGAR_RADIUS + 0.20, yBot = -0.36, yTop = 0.68) {
  const rMid = (rIn + rOut) * 0.5;
  const halfT = (rOut - rIn) * 0.5;
  const profile = [
    [rOut + 0.02, yBot],
    [rOut, yBot + 0.04],
    [rOut, yTop - halfT * 1.4],
    [rOut - halfT * 0.06, yTop - halfT * 0.72],
    [rMid + halfT * 0.68, yTop - halfT * 0.22],
    [rMid + halfT * 0.25, yTop - halfT * 0.02],
    [rMid - halfT * 0.25, yTop - halfT * 0.02],
    [rMid - halfT * 0.68, yTop - halfT * 0.22],
    [rIn + halfT * 0.06, yTop - halfT * 0.72],
    [rIn, yTop - halfT * 1.4],
    [rIn, 0.22],
    [rIn - 0.015, yBot + 0.02],
    [rIn, yBot],
  ];
  // Compute arc-length parameter table along profile
  const sArr = [0];
  for (let i = 1; i < profile.length; i++) {
    sArr.push(sArr[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  }
  const sMax = sArr[sArr.length - 1];

  return createParametricSurface(
    144,
    28,
    (u, v) => {
      const ang = u * Math.PI * 2;
      const target = v * sMax;
      let k = 0;
      while (k < sArr.length - 2 && sArr[k + 1] < target) k++;
      const f = (target - sArr[k]) / Math.max(1e-5, sArr[k + 1] - sArr[k]);
      const r = lerp(profile[k][0], profile[k + 1][0], f);
      const y = lerp(profile[k][1], profile[k + 1][1], f);
      return [Math.cos(ang) * r, y, Math.sin(ang) * r];
    },
    { wrapU: true, flipWinding: true }
  );
}

/**
 * Stepped dark anodized aluminum microscope condenser stage collar.
 */
function buildStageCollarGeometry() {
  const profile = [
    [AGAR_RADIUS - 0.02, -0.37],
    [AGAR_RADIUS + 0.215, -0.37],
    [AGAR_RADIUS + 0.225, -0.02],
    [AGAR_RADIUS + 0.28, 0.055],
    [AGAR_RADIUS + 0.64, 0.055],
    [AGAR_RADIUS + 0.71, 0.01],
    [AGAR_RADIUS + 0.77, -0.44],
    [AGAR_RADIUS + 0.89, -0.52],
    [AGAR_RADIUS + 0.96, -0.59],
  ];
  return createParametricSurface(
    144,
    24,
    (u, v) => {
      const ang = u * Math.PI * 2;
      const scaled = v * (profile.length - 1);
      const i0 = Math.min(profile.length - 2, Math.floor(scaled));
      const f = scaled - i0;
      const r = lerp(profile[i0][0], profile[i0 + 1][0], f);
      const y = lerp(profile[i0][1], profile[i0 + 1][1], f);
      return [Math.cos(ang) * r, y, Math.sin(ang) * r];
    },
    { wrapU: true, flipWinding: true }
  );
}

/**
 * Twin curved brushed-brass microscope specimen retaining spring clips mounted on the collar.
 */
function buildRetainingClipsGeometry() {
  const entries = [];
  const angles = [-0.56, Math.PI - 0.56];
  for (const ang of angles) {
    const rootMat = new THREE.Matrix4().makeRotationY(ang);

    // Washer + turned knurled thumbscrew stud seated at r = AGAR_RADIUS + 0.46
    const rPost = AGAR_RADIUS + 0.47;
    const washer = new THREE.CylinderGeometry(0.24, 0.26, 0.05, 28);
    entries.push({ geo: washer, matrix: rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(rPost, 0.08, 0)) });

    const screw = new THREE.CylinderGeometry(0.155, 0.165, 0.24, 32);
    entries.push({ geo: screw, matrix: rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(rPost, 0.21, 0)) });

    const cap = new THREE.CylinderGeometry(0.115, 0.155, 0.055, 32);
    entries.push({ geo: cap, matrix: rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(rPost, 0.355, 0)) });

    // Solid closed curved spring-brass leaf arm arching cleanly inward to clamp the glass dish wall
    const segs = 18;
    for (let sIdx = 0; sIdx < segs; sIdx++) {
      const s0 = sIdx / segs;
      const s1 = (sIdx + 1) / segs;
      const sm = (s0 + s1) * 0.5;
      const r0 = lerp(rPost + 0.01, AGAR_RADIUS + 0.22, s0);
      const r1 = lerp(rPost + 0.01, AGAR_RADIUS + 0.22, s1);
      const y0 = lerp(0.18, 0.30, s0) + Math.sin(s0 * Math.PI) * 0.14 + smoothRange(0.80, 1.0, s0) * 0.05;
      const y1 = lerp(0.18, 0.30, s1) + Math.sin(s1 * Math.PI) * 0.14 + smoothRange(0.80, 1.0, s1) * 0.05;
      const dr = r1 - r0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dr, dy) * 1.12;
      const width = lerp(0.24, 0.145, smoothRange(0.15, 0.88, sm));
      const strip = new THREE.BoxGeometry(segLen, 0.032, width);
      const m = rootMat
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation((r0 + r1) * 0.5, (y0 + y1) * 0.5, 0))
        .multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(dy, dr)));
      entries.push({ geo: strip, matrix: m });
    }

    // Small tangent rubber-brass foot resting squarely against the outer wall
    const foot = new THREE.CylinderGeometry(0.068, 0.078, 0.28, 18);
    entries.push({
      geo: foot,
      matrix: rootMat.clone().multiply(new THREE.Matrix4().makeTranslation(AGAR_RADIUS + 0.238, 0.20, 0)),
    });
  }
  return mergeGeometries(entries, { disposeInputs: true });
}

/**
 * Concave circular agar gel top sheet curling gracefully upward at the borosilicate inner glass wall.
 */
function buildAgarMeniscusGeometry() {
  return createParametricSurface(
    144,
    38,
    (u, v) => {
      const ang = u * Math.PI * 2;
      // Concentrate radial rings near the glossy curved perimeter meniscus
      const rNorm = 1.0 - Math.pow(1.0 - v, 1.55);
      const r = rNorm * (AGAR_RADIUS - 0.008);
      const men = smoothRange(0.905, 1.0, rNorm);
      const y = Math.pow(men, 2.35) * 0.285;
      return [Math.cos(ang) * r, y, Math.sin(ang) * r];
    },
    { wrapU: true, flipWinding: true }
  );
}

/**
 * Flared organic junction webbing puddle dome bridging anastomosing vein intersections.
 */
function buildJunctionDomeGeometry() {
  return createParametricSurface(
    16,
    7,
    (u, v) => {
      const ang = u * Math.PI * 2;
      const rho = v;
      const y = Math.pow(Math.max(0, Math.cos(rho * Math.PI * 0.5)), 1.08) * 0.68 - smoothRange(0.75, 1.0, rho) * 0.014;
      const r = rho * (1.0 + 0.34 * smoothRange(0.65, 1.0, rho));
      return [Math.cos(ang) * r, y, Math.sin(ang) * r];
    },
    { wrapU: true, flipWinding: true }
  );
}

function makeDataTex(bytes, w, h, filter = THREE.LinearFilter) {
  const tex = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = filter;
  tex.magFilter = filter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

const JUNC_DISPLACE_GLSL = `
  float arrival = aInstA.x;
  float dExp = aInstA.y;
  float dMid = aInstA.z;
  float dFin = aInstA.w;
  float grow = smoothstep(arrival - 0.035, arrival + 0.055, uFront);
  float dStage = mix(mix(dExp, dMid, uPrune), dFin, uSettle);
  float isCity = aInstB.x;
  float citySize = aInstB.y;
  float rawAmp = max(dStage * grow, isCity * grow * 0.42);
  float vis = smoothstep(0.016, 0.058, rawAmp);
  float baseR = (0.011 + pow(max(rawAmp, 0.0), 1.02) * 0.074) * (isCity > 0.5 ? 2.15 * citySize : 1.18);
  // Subtle glistening wet golden collar directly around Tokyo right at inoculation (Beat 0)
  if (aInstB.z > 0.5) {
    baseR = max(baseR, mix(0.32, 0.28, uSettle));
    vis = 1.0;
    rawAmp = max(rawAmp, 0.96);
  }
  float pulse = 1.0 + 0.055 * sin(uTime * 0.85 - arrival * 6.0);
  pos.x *= baseR * pulse * vis;
  pos.z *= baseR * pulse * vis;
  pos.y = pos.y * (baseR * (isCity > 0.5 ? 0.19 : 0.78)) * vis - (1.0 - vis) * 0.07;
  vJuncData = vec4(rawAmp, aInstB.w, isCity, vis);
`;

export const s03Dish = {
  id: "s03-dish",
  title: "The Living Plate",
  medium: "world",
  hud: { color: "auto", lightColor: "#e6edf3", darkColor: "#141a20", alpha: 0.62 },
  narrative: {
    role: "evidence",
    connector: "THEN",
    question: "What happens when one brainless cell expands across Tokyo's geography for ~26 hours?",
    claim: "Driven purely by photophobic avoidance and local flow feedback, Physarum prunes a dense exploratory sheet into a looped transport network comparable to Greater Tokyo's rail map.",
    evidence: "36 oat flakes on moist agar; ~26-hour remodeling; bidirectional shuttle flow reversing roughly every 1–2 minutes.",
    source: "A. Tero, T. Nakagaki et al., Science 327, 439–442 (January 2010), Hokkaido University / University of Oxford.",
    callback: "Establishes the settled redundant backup loops revisited as razor archival linework in the closing plate.",
  },
  beats: [
    { dur: 1.4, hold: 1.0, page: "0 H" },
    { dur: 6.2, hold: 1.6, page: "FAN" },
    { dur: 3.1, hold: 1.1, page: "PRUNE" },
    { dur: 7.4, hold: 2.6, page: "~26 H" },
  ],
  notes: [
    "No nervous system, no map—just one giant multinucleate cell placed onto the wet oat flake marking Tokyo. Thirty-five unlinked flakes wait across the agar plate.",
    "In the January 2010 Science study by Atsushi Tero, Toshiyuki Nakagaki, and colleagues at Hokkaido University and Oxford, bright illumination mimicked inland mountains and water. Because Physarum avoids strong light, its advancing yellow sheet routes naturally around Tokyo Bay and the highlands.",
    "Once flakes are engulfed, the plasmodium prunes its excess. Cytoplasmic shuttle streaming reverses rhythmically every one to two minutes: busy channels widen while idle filaments thin and retreat into translucent trails. (Pause. Wait until the outer sheet recedes.)",
    "Within roughly twenty-six hours, the living web matches Greater Tokyo's railways across length, efficiency, and resilience to accidental cuts. Click any thick artery to sever it and watch flow immediately reroute around a surviving backup loop. (Hold quietly.)",
  ],

  create(ctx) {
    const model = buildPhysarumTokyo(2010);
    const terrainTex = makeDataTex(model.terrainBytes, model.terrainSize, model.terrainSize, THREE.LinearFilter);
    const networkTex = makeDataTex(model.networkBytes, model.networkSize, model.networkSize, THREE.LinearFilter);

    const edgeStateBytes = new Uint8Array(EDGE_TEX_W * 4);
    const edgeStateTex = makeDataTex(edgeStateBytes, EDGE_TEX_W, 1, THREE.NearestFilter);
    const edgeCutTarget = new Float32Array(model.edges.length);
    const edgeCutCurr = new Float32Array(model.edges.length);
    const edgeBoostTarget = new Float32Array(model.edges.length);
    const edgeBoostCurr = new Float32Array(model.edges.length);

    let hoveredEdge = -1;
    let cutEdge = -1;
    let cutFlash = 0;
    let cutConnected = true;
    const probeWorld = new THREE.Vector3(0.04, 0.02, 0.40);
    let pointerActive = false;

    const uFront = { value: 0.095 };
    const uPrune = { value: 0.0 };
    const uSettle = { value: 0.0 };
    const uFanAmt = { value: 0.85 };
    const uGhostAmt = { value: 0.0 };
    const uBarrierGlow = { value: 0.28 };
    const uRailGlow = { value: 0.0 };
    const uProbePos = { value: new THREE.Vector4(0.04, 0.40, 0.0, 0.0) }; // x, z, hoverVis, cutFlash
    const uCutMid = { value: new THREE.Vector3(0.04, 0.40, 0.0) }; // x, z, active

    const stage = ctx.stage({
      fov: 32,
      near: 0.25,
      far: 95,
      ibl: "none",
      env: "darkroom",
      envIntensity: 0.42,
      refractBlur: 1.15,
      shadow: {
        size: 2048,
        extent: 6.8,
        near: 8.0,
        far: 32.0,
        dir: [-0.62, 0.46, -0.64],
        target: [0, 0, 0],
        dist: 20,
        bias: 0.0032,
        radius: 1.45,
        auto: true,
      },
      fog: {
        color: 0x020407,
        density: 0.0065,
        height: 0.18,
        base: -0.6,
        sunColor: 0x101c28,
        sunExp: 4.5,
        sunStrength: 0.08,
      },
      samples: 4,
      aa: "fxaa",
    });

    stage.setLight({
      dir: [-0.62, 0.46, -0.64],
      color: [1.0, 0.90, 0.70],
      intensity: 2.65,
      sky: [0.026, 0.044, 0.068],
      ground: [0.007, 0.006, 0.005],
      rim: [0.48, 0.78, 1.0],
      bounceColor: [0.98, 0.56, 0.06],
      bounceStrength: 0.48,
      specularAA: 0.62,
    });

    const director = stage.director(
      [
        // B0: intimate grazing macro plunge onto the central Tokyo rolled oat flake
        {
          beat: 0,
          at: 0.0,
          pos: [-1.14, 1.66, 2.48],
          target: [-0.14, 0.06, 0.44],
          fov: 27,
          focus: [0.04, 0.06, 0.40],
          aperture: 0.0022,
          maxBlur: 0.0074,
        },
        {
          beat: 0,
          at: 1.4,
          pos: [-1.36, 1.92, 2.88],
          target: [-0.16, 0.06, 0.43],
          fov: 27,
          focus: [0.04, 0.06, 0.40],
          aperture: 0.0020,
          maxBlur: 0.0070,
        },
        // B1: sweeping pull-up & western diagonal vista as barrier light and golden fan flood Kanto
        {
          beat: 1,
          at: 3.2,
          pos: [-6.4, 8.9, 12.2],
          target: [-1.18, -0.04, 0.18],
          fov: 32,
          focus: [0.0, 0.0, 0.15],
          aperture: 0.00085,
          maxBlur: 0.0052,
        },
        {
          beat: 1,
          at: 6.2,
          pos: [-8.1, 11.4, 13.0],
          target: [-1.45, -0.06, 0.12],
          fov: 32,
          focus: [-0.1, 0.0, 0.05],
          aperture: 0.00068,
          maxBlur: 0.0046,
        },
        // B2: dramatic sweeping crane swing to eastern raking angle catching retracted gossamer slime trails
        {
          beat: 2,
          at: 3.1,
          pos: [6.2, 10.2, 13.6],
          target: [-1.35, -0.06, 0.16],
          fov: 31,
          focus: [0.0, 0.0, 0.05],
          aperture: 0.00062,
          maxBlur: 0.0044,
        },
        // B3: commanding editorial darkfield portrait, full dish & collar 100% intact right-of-center
        {
          beat: 3,
          at: 4.8,
          pos: [-2.18, 17.8, 12.2],
          target: [-2.22, -0.08, 0.18],
          fov: 32,
          focus: [0.0, 0.0, 0.05],
          aperture: 0.00030,
          maxBlur: 0.0036,
        },
        {
          beat: 3,
          at: 7.4,
          pos: [-2.42, 20.2, 11.4],
          target: [-2.42, -0.08, 0.22],
          fov: 32,
          focus: [0.0, 0.0, 0.05],
          aperture: 0.00022,
          maxBlur: 0.0030,
        },
      ],
      {
        beats: s03Dish.beats,
        spline: true,
        hand: { ampX: 0.012, ampY: 0.009, ampRot: 0.0004, speed: 0.36, weight: 0.55, seed: 2010 },
      }
    );

    // 1. Machined dark obsidian optical microscopy bench
    const benchGeo = new THREE.PlaneGeometry(58, 44, 1, 1);
    benchGeo.rotateX(-Math.PI / 2);
    const benchMat = stage.material({
      extraFrag: GLSL_MATH,
      uniforms: { uBarrierGlow, uFront, uSettle },
      surface: `
        float r = length(vWorld.xz);
        float ang = atan(vWorld.z, vWorld.x);
        float radialBrush = mNoise2(vec2(r * 28.0, ang * 6.0));
        float fineGrain = mFbm2(vWorld.xz * 4.5, 3);
        float latheRing = sin(r * 46.0) * 0.5 + 0.5;
        // Subtle machined vernier deck ring grooves on the optical bench outside the stage collar
        float g1 = aaLine(abs(r - 7.18), 0.010);
        float g2 = aaLine(abs(r - 8.65), 0.008);
        float axisTick = min(aaLine(abs(vWorld.x), 0.007), aaLine(abs(vWorld.z), 0.007));
        float tickMask = smoothstep(6.28, 6.45, r) * (1.0 - smoothstep(8.55, 8.72, r));
        float grooves = max(max(g1, g2) * 0.28, (1.0 - step(0.012, min(abs(vWorld.x), abs(vWorld.z)))) * tickMask * 0.08);
        float degTick = aaLine(abs(fract(ang / 0.26179939 + 0.5) - 0.5) * r * 0.26179939, 0.008)
                      * smoothstep(6.48, 6.54, r) * (1.0 - smoothstep(6.78, 6.84, r));

        float distFade = exp(-max(0.0, r - 6.18) * 0.36);
        vec3 baseCol = mix(vec3(0.0018, 0.0025, 0.0038), vec3(0.011, 0.015, 0.021), distFade);
        baseCol *= 0.86 + radialBrush * 0.22 + (fineGrain - 0.5) * 0.10;
        baseCol += vec3(0.016, 0.022, 0.030) * (grooves + degTick * 0.34) * distFade;
        // Restrained translucent glass caustic spill cradling the outer collar edge
        float dishSpill = exp(-max(0.0, r - 6.24) * 1.12);
        float warmSide = smoothstep(-0.5, 0.85, (vWorld.x * 0.42 + vWorld.z * 0.32) / max(r, 1.0));
        vec3 spillCol = mix(vec3(0.06, 0.19, 0.34) * uBarrierGlow, vec3(0.32, 0.16, 0.012) * (0.25 + 0.75 * uFront), 0.38 + 0.30 * warmSide);
        s.emissive = spillCol * dishSpill * 0.20;
        s.albedo = baseCol;
        s.roughness = clamp(0.76 - distFade * 0.24 + (radialBrush - 0.5) * 0.14, 0.44, 0.92);
        s.metallic = 0.26 * distFade + 0.03;
        s.ao = smoothstep(6.08, 6.72, r) * 0.84 + 0.16;
        float tBump = (latheRing - 0.5) * 0.014 * distFade;
        vec2 rDir = vWorld.xz / max(r, 1e-4);
        s.normal = normalize(vec3(rDir.x * tBump, 1.0, rDir.y * tBump));
      `,
    });
    const benchMesh = new THREE.Mesh(benchGeo, benchMat);
    benchMesh.position.y = -0.58;
    benchMesh.userData.noShadow = true;
    stage.add(benchMesh);

    // 2. Stepped dark anodized aluminum condenser stage collar with engraved polar reticle ticks
    const collarGeo = buildStageCollarGeometry();
    const collarMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        float r = length(vWorld.xz);
        float ang = atan(vWorld.z, vWorld.x);
        float knurl = sin(ang * 240.0) * smoothstep(6.04, 6.10, r) * smoothstep(-0.46, -0.34, vWorld.y);
        float brush = mNoise2(vec2(r * 52.0, ang * 14.0));
        float topDeck = smoothstep(0.038, 0.054, vWorld.y);

        float majStep = 6.2831853 / 36.0;
        float minStep = 6.2831853 / 180.0;
        float dMaj = abs(fract(ang / majStep + 0.5) - 0.5) * r * majStep;
        float dMin = abs(fract(ang / minStep + 0.5) - 0.5) * r * minStep;
        float majTick = aaLine(dMaj, 0.0085) * smoothstep(5.68, 5.71, r) * (1.0 - smoothstep(5.89, 5.92, r));
        float minTick = aaLine(dMin, 0.0055) * smoothstep(5.68, 5.71, r) * (1.0 - smoothstep(5.79, 5.82, r));
        float ticks = max(majTick * 0.92, minTick * 0.42) * topDeck;
        float chamfer = smoothstep(0.015, 0.050, vWorld.y) * (1.0 - topDeck);

        vec3 gunmetal = vec3(0.024, 0.030, 0.038) * (0.84 + brush * 0.30);
        gunmetal = mix(gunmetal, vec3(0.16, 0.19, 0.23), chamfer * 0.56);
        s.albedo = mix(gunmetal, vec3(0.84, 0.74, 0.48), ticks * 0.82);
        s.roughness = clamp(0.36 - chamfer * 0.16 + (brush - 0.5) * 0.12 + ticks * 0.20, 0.16, 0.74);
        s.metallic = mix(0.82, 0.22, ticks);
        s.ao = smoothstep(-0.58, -0.22, vWorld.y) * 0.72 + 0.28;
        vec2 tDir = vec2(-sin(ang), cos(ang));
        s.normal = normalize(vNormal + vec3(tDir.x, 0.0, tDir.y) * knurl * 0.18);
      `,
    });
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    stage.add(collarMesh);

    // 3. Sculpted twin brushed-brass specimen retaining spring clips
    const clipsGeo = buildRetainingClipsGeometry();
    const clipsMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        float grain = mAnisoGrain(vWorld.xz * 18.0, vec2(4.0, 0.8), 0.25);
        float wear = mNoise3(vWorld * 7.5);
        s.albedo = mix(vec3(0.58, 0.41, 0.16), vec3(0.88, 0.70, 0.34), grain * 0.65 + wear * 0.35);
        s.roughness = clamp(0.24 + (grain - 0.5) * 0.12, 0.14, 0.48);
        s.metallic = 0.92;
        s.ao = smoothstep(0.03, 0.24, vWorld.y) * 0.45 + 0.55;
        s.normal = mPerturbNormal3(vWorld, vNormal, 11.0, 0.016);
      `,
    });
    const clipsMesh = new THREE.Mesh(clipsGeo, clipsMat);
    stage.add(clipsMesh);

    // 4. Sub-agar illuminated etched cartographic glass baseplate (Pass 1 opaque — refracted through agar in Pass 2)
    const subPlateGeo = new THREE.CircleGeometry(AGAR_RADIUS + 0.12, 144);
    subPlateGeo.rotateX(-Math.PI / 2);
    const subPlateMat = stage.material({
      extraFrag: GLSL_MATH,
      uniforms: {
        uTerrainTex: { value: terrainTex },
        uNetworkTex: { value: networkTex },
        uFront,
        uPrune,
        uSettle,
        uBarrierGlow,
        uRailGlow,
      },
      surface: `
        vec2 fuv = vWorld.xz * ${INV_FIELD_SPAN.toFixed(6)} + 0.5;
        vec4 ter = texture(uTerrainTex, clamp(fuv, 0.002, 0.998));
        // Subtle lateral optical dispersion on projected photophobic barrier mask edge
        vec2 radialOff = normalize(vWorld.xz + vec2(1e-4)) * 0.0042;
        float barR = texture(uTerrainTex, clamp(fuv + radialOff, 0.002, 0.998)).b;
        float barG = ter.b;
        float barB = texture(uTerrainTex, clamp(fuv - radialOff, 0.002, 0.998)).b;

        float elev = ter.r;
        float water = ter.g;
        float barrier = ter.b;
        float arrival = ter.a;

        // Micro domain-warped grain for infinite frosted glass plate resolution even at 200% zoom
        float frost = mFbm2(vWorld.xz * 6.8, 4);
        float micro = mNoise2(vWorld.xz * 38.0);

        // Compute subtle relief slope gradient on inland mountains for tactile etched hillshade
        float eps = 0.008;
        float eX = texture(uTerrainTex, clamp(fuv + vec2(eps, 0.0), 0.002, 0.998)).r
                 - texture(uTerrainTex, clamp(fuv - vec2(eps, 0.0), 0.002, 0.998)).r;
        float eZ = texture(uTerrainTex, clamp(fuv + vec2(0.0, eps), 0.002, 0.998)).r
                 - texture(uTerrainTex, clamp(fuv - vec2(0.0, eps), 0.002, 0.998)).r;
        float hill = clamp(dot(normalize(vec3(-eX * 4.5, 0.35, -eZ * 4.5)), normalize(uSunDir)), 0.0, 1.0);

        // Refined museum-grade hairline topographic contours & crisp shoreline etched in sub-agar glass
        float fineElev = elev + (frost - 0.5) * 0.016 * smoothstep(0.08, 0.45, elev);
        float cFreq = 5.4;
        float cDist = abs(fract(fineElev * cFreq + 0.5) - 0.5) / max(fwidth(fineElev * cFreq), 0.0025);
        float contour = (1.0 - smoothstep(0.55, 1.55, cDist)) * smoothstep(0.12, 0.30, elev) * (1.0 - water);

        float coastDist = abs(water - 0.50) / max(fwidth(water), 0.002);
        float coastLine = 1.0 - smoothstep(0.75, 1.85, coastDist);
        float coastRim = exp(-pow((water - 0.50) / 0.09, 2.0));

        // Delicate recessed darkfield laboratory caliper grid & concentric radius rings
        float r = length(vWorld.xz);
        float gGrid = max(
          1.0 - smoothstep(0.6, 1.5, abs(fract(vWorld.x * 1.0 + 0.5) - 0.5) / max(fwidth(vWorld.x), 0.002)),
          1.0 - smoothstep(0.6, 1.5, abs(fract(vWorld.z * 1.0 + 0.5) - 0.5) / max(fwidth(vWorld.z), 0.002))
        ) * 0.055;
        float ringDist = abs(fract(r * 0.72 + 0.5) - 0.5) / max(fwidth(r * 0.72), 0.002);
        float calRings = (1.0 - smoothstep(0.6, 1.5, ringDist)) * 0.065 * smoothstep(0.45, 1.6, r);

        vec3 plainCol = mix(vec3(0.0035, 0.0068, 0.0115), vec3(0.0082, 0.0138, 0.0215), frost * 0.72 + hill * 0.28);
        vec3 mtnCol = mix(plainCol, vec3(0.022, 0.044, 0.072), smoothstep(0.14, 0.76, elev)) * (0.72 + hill * 0.58);
        vec3 seaCol = mix(vec3(0.0045, 0.0135, 0.0285), vec3(0.0020, 0.0065, 0.0160), smoothstep(0.48, 0.94, water));
        vec3 baseCol = mix(mtnCol, seaCol, smoothstep(0.43, 0.57, water));
        baseCol += vec3(0.14, 0.28, 0.42) * (contour * 0.28 + coastLine * 0.55 + coastRim * 0.09 + gGrid * 0.72 + calRings * 0.72);
        baseCol *= 0.92 + micro * 0.14;

        // Projected structured glacial cyan-ivory photophobic illumination mask over mountains & water
        float mtnMask = smoothstep(0.22, 0.72, elev);
        float seaMask = smoothstep(0.36, 0.78, water);
        vec3 chromaticBar = vec3(
          smoothstep(0.22, 0.76, barR),
          smoothstep(0.22, 0.76, barG),
          smoothstep(0.22, 0.76, barB)
        );
        float beamNoise = 0.88 + 0.18 * mFbm2(vWorld.xz * 2.1 + vec2(uTime * 0.016, -uTime * 0.012), 3);
        float rimBand = smoothstep(0.10, 0.44, barrier) * (1.0 - smoothstep(0.44, 0.82, barrier));
        // Restrained cool sapphire-ice optical relief so illuminated mountain barriers frame rather than outshout the golden web
        float mtnRelief = 0.40 + 0.46 * smoothstep(0.24, 0.88, elev) + contour * 0.26 + hill * 0.34;
        float seaDepthTone = mix(0.42, 0.19, smoothstep(0.48, 0.96, water));
        vec3 mtnTint = mix(vec3(0.16, 0.44, 0.78), vec3(0.58, 0.80, 0.96), smoothstep(0.36, 0.90, elev) * 0.68 + contour * 0.24);
        vec3 seaTint = mix(vec3(0.20, 0.52, 0.86), vec3(0.07, 0.23, 0.45), smoothstep(0.46, 0.96, water));
        vec3 barTint = mix(seaTint * seaDepthTone, mtnTint * mtnRelief, mtnMask);
        vec3 projLight = chromaticBar * barTint * beamNoise * uBarrierGlow;
        // Crisp optical slide edge highlight along coastline & photophobic threshold
        projLight += vec3(0.50, 0.82, 0.98) * (coastLine * 0.44 + rimBand * 0.09) * uBarrierGlow;

        // Soft warm golden subsurface transillumination glow pooling strictly beneath living arteries
        vec4 net = texture(uNetworkTex, clamp(fuv, 0.002, 0.998));
        float waveVis = smoothstep(arrival - 0.02, arrival + 0.09, uFront);
        float liveFoot = mix(mix(net.r * 0.34, net.b * 0.52, uPrune), pow(net.g, 1.55) * 0.92, uSettle) * waveVis;
        float oatHalo = pow(net.a, 1.5) * waveVis * mix(0.28, 0.46, uSettle);
        vec3 amberSpill = vec3(1.0, 0.42, 0.008) * (liveFoot * 0.34 + oatHalo * 0.26);

        // Focused warm microscope condenser iris pool lighting the central Tokyo inoculation flake in Beat 0 close-up
        float dTok = length(vWorld.xz - vec2(0.04, 0.40));
        float b0Iris = (1.0 - smoothstep(0.10, 0.48, uFront));
        vec3 tokyoSpot = vec3(0.54, 0.40, 0.17) * exp(-dTok * dTok * 0.46) * b0Iris * 0.62;

        // Soft peripheral bevel dark vignette directly beneath the vertical borosilicate wall foot
        float edgeShade = 1.0 - smoothstep(AGAR_RADIUS_F - 0.46, AGAR_RADIUS_F + 0.04, r) * 0.76;
        s.albedo = baseCol * edgeShade;
        s.emissive = (projLight + amberSpill + tokyoSpot + vec3(0.92, 0.56, 0.08) * coastRim * 0.02 * uRailGlow) * edgeShade;
        s.roughness = 0.82 - seaMask * 0.10 + (micro - 0.5) * 0.08;
        s.metallic = 0.02;
        s.ao = edgeShade;
      `.replace(/AGAR_RADIUS_F/g, AGAR_RADIUS.toFixed(3)),
    });
    const subPlateMesh = new THREE.Mesh(subPlateGeo, subPlateMat);
    subPlateMesh.position.y = -0.34;
    subPlateMesh.userData.noShadow = true;
    stage.add(subPlateMesh);

    // 5. Living wet Physarum polycephalum tube network (merged curved flattened anastomosing ribbons + explorer hyphae)
    const tubeGeo = buildTubeNetworkGeometry(model.edges, model.capillaries);
    const tubeMat = stage.material({
      attributes: "in vec2 aFrame; in vec4 aTubeA; in vec4 aTubeB; in vec4 aTubeC;",
      varyings: "out vec4 vTubeData; out vec4 vTubeFx; out float vSkirt;",
      extraFrag: GLSL_MATH,
      uniforms: {
        uEdgeStateTex: { value: edgeStateTex },
        uFront,
        uPrune,
        uSettle,
      },
      displace: TUBE_DISPLACE_GLSL,
      shade: `
        float rawAmp = vTubeData.x;
        float flowMag = vTubeData.y;
        float phasePos = vTubeData.z;
        float axialU = vTubeData.w;
        float isCut = vTubeFx.x;
        float boost = vTubeFx.y;
        float hover = vTubeFx.z;
        float vis = vTubeFx.w;
        if (vis < 0.02) discard;

        // Smooth analytical wet normal without high-frequency PCF acne
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uCamPos - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        vec3 L = normalize(uSunDir);

        float shuttleShift = sin(uTime * 0.42) * 7.4;
        float speedMul = mix(1.0, 2.55, boost);
        float coreWaveA = sin(phasePos * 6.4 - shuttleShift * speedMul) * 0.5 + 0.5;
        float coreWaveB = sin(phasePos * 13.8 - shuttleShift * speedMul * 1.45 + 1.4) * 0.5 + 0.5;
        float granules = mFbm2(vec2(phasePos * 11.0 - shuttleShift * 1.8 * speedMul, vUv.y * 5.0 + vWorld.x * 2.2), 3);
        N = mPerturbNormal3(vWorld, N, 9.5, 0.026);

        float ndl = max(dot(N, L), 0.0);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float wrapL = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
        vec3 H = normalize(L + V);

        float crest = 1.0 - smoothstep(0.0, 0.90, vSkirt);
        float tubeArch = clamp(pow(ndv, 0.65) * 0.55 + crest * 0.45, 0.0, 1.0);
        float thickT = clamp(rawAmp * 0.95 + flowMag * 0.30, 0.0, 1.0);

        // AgX-calibrated vivid cadmium-yellow to molten amber Physarum polycephalum translucency
        vec3 skirtHoney = vec3(0.20, 0.036, 0.0008);
        vec3 bodyAmber = vec3(0.86, 0.36, 0.0025);
        vec3 crestCadmium = vec3(1.18, 0.72, 0.012);
        vec3 lumenGold = vec3(1.55, 1.12, 0.09);

        float packet = pow(coreWaveA, 2.8) * (0.58 + 0.42 * coreWaveB);
        float lumenMask = pow(crest, 2.4) * smoothstep(0.14, 0.76, thickT);

        vec3 baseCol = mix(skirtHoney, bodyAmber, smoothstep(0.02, 0.56, crest));
        baseCol = mix(baseCol, crestCadmium, smoothstep(0.26, 0.92, tubeArch) * (0.62 + 0.38 * granules));
        baseCol = mix(baseCol, lumenGold, lumenMask * (0.16 + 0.56 * packet));

        // Cauterized ruptured tip & boosted golden detour glow on interactive Beat 3 link cut
        float cutTip = isCut * exp(-pow((abs(axialU - 0.5) - (isCut * 0.24 + 0.065)) / 0.055, 2.0));
        vec3 lit = baseCol * (0.36 + 0.88 * wrapL) * mix(0.55, 1.12, crest);

        // Translucent darkfield internal backlit glow focused smoothly inside the thicker rounded lumen core
        float internalGlow = (0.18 + 0.58 * packet * (0.35 + 0.65 * flowMag)) * pow(crest, 1.55) * mix(0.45, 1.28, thickT);
        lit += mix(vec3(0.95, 0.38, 0.004), vec3(1.38, 0.90, 0.04), granules * 0.45 + packet * 0.55) * internalGlow;

        // Dual-lobe wet gelatinous mucus clearcoat highlight (razor micro-sheen giving liquid 3D volume)
        float fres = pow(1.0 - ndv, 3.6);
        float specTight = pow(max(dot(N, H), 0.0), 210.0) * 1.95 * crest;
        float specWet = pow(max(dot(N, H), 0.0), 38.0) * 0.34;
        vec3 envR = _smEnvRadiance(reflect(-V, N), 0.14) * fres * 0.55;
        vec3 amberRim = vec3(1.05, 0.52, 0.02) * pow(1.0 - ndv, 2.2) * crest * 0.22;

        lit += vec3(1.0, 0.94, 0.72) * specTight + vec3(1.0, 0.78, 0.26) * specWet + envR + amberRim;
        lit += vec3(1.45, 1.02, 0.18) * boost * (0.42 + 1.05 * packet);
        lit += vec3(1.05, 0.96, 0.68) * hover * 0.42;
        lit += vec3(1.55, 1.38, 0.92) * cutTip * 1.55;
        lit *= mix(0.76, 1.04, ndl * 0.5 + 0.5);
        o = vec4(stageFog(max(lit, vec3(0.0)), vWorld), 1.0);
      `,
    });
    const tubesMesh = new THREE.Mesh(tubeGeo, tubeMat);
    tubesMesh.frustumCulled = false;
    tubesMesh.userData.customDepth = true;
    stage.add(tubesMesh);

    const tubeDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uEdgeStateTex: { value: edgeStateTex },
        uFront,
        uPrune,
        uSettle,
        uTime: stage.sharedUniforms.uTime,
      },
      vertexShader: `precision highp float;
        in vec3 position; in vec3 normal; in vec2 uv;
        in vec2 aFrame; in vec4 aTubeA; in vec4 aTubeB; in vec4 aTubeC;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform sampler2D uEdgeStateTex;
        uniform float uFront, uPrune, uSettle, uTime;
        out vec4 vTubeData; out vec4 vTubeFx; out float vSkirt;
        void main() {
          vec3 pos = position;
          vec3 nrm = normal;
          ${TUBE_DISPLACE_GLSL}
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float;
        in vec4 vTubeFx;
        out vec4 o;
        void main() {
          if (vTubeFx.w < 0.08) discard;
          o = vec4(1.0);
        }`,
    });

    // 6. Seamless organic flared Y-junction syncytial webbing domes
    const juncBaseGeo = buildJunctionDomeGeometry();
    const juncMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA; in vec4 aInstB;",
      varyings: "out vec4 vJuncData;",
      extraFrag: GLSL_MATH,
      uniforms: { uFront, uPrune, uSettle },
      displace: JUNC_DISPLACE_GLSL,
      shade: `
        if (vJuncData.w < 0.02) discard;
        float rawAmp = vJuncData.x;
        float seed = vJuncData.y;
        vec3 N = mPerturbNormal3(vWorld, normalize(vNormal), 10.0, 0.024);
        vec3 V = normalize(uCamPos - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        vec3 L = normalize(uSunDir);
        float crest = clamp(N.y, 0.0, 1.0);
        float wrapL = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
        float tex = mFbm2(vWorld.xz * 12.0 + vec2(seed * 7.1, -seed * 4.3), 3);
        float pulse = 0.5 + 0.5 * sin(uTime * 0.95 + seed * 6.283);
        vec3 col = mix(vec3(0.22, 0.042, 0.001), vec3(1.08, 0.60, 0.008), smoothstep(0.26, 0.94, crest) * (0.68 + 0.32 * tex));
        float sp = pow(max(dot(N, normalize(L + V)), 0.0), 180.0) * 1.65;
        vec3 lit = col * (0.38 + 0.85 * wrapL) + vec3(1.02, 0.50, 0.008) * (0.18 + 0.24 * pulse) * crest * clamp(rawAmp * 0.85 + 0.15, 0.0, 1.2)
                 + vec3(1.0, 0.92, 0.68) * sp;
        o = vec4(stageFog(max(lit, vec3(0.0)), vWorld), 1.0);
      `,
    });
    const junctionsMesh = createInstancedField(
      juncBaseGeo,
      juncMat,
      model.nodes.length,
      (i, c, api) => {
        const nd = model.nodes[i];
        api
          .pos(nd.x, 0, nd.z)
          .attr("aInstA", c, nd.arrival, nd.maxExplore, nd.maxMid, nd.maxFinal)
          .attr("aInstB", c, nd.isCity ? 1 : 0, nd.size || 1, i === 0 ? 1 : 0, (i * 0.381966) % 1);
      },
      { extraAttrs: { aInstA: 4, aInstB: 4 } }
    );
    juncBaseGeo.dispose();
    junctionsMesh.userData.customDepth = true;
    stage.add(junctionsMesh);

    const juncDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uFront, uPrune, uSettle, uTime: stage.sharedUniforms.uTime },
      vertexShader: `precision highp float;
        in vec3 position; in mat4 instanceMatrix; in vec4 aInstA; in vec4 aInstB;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uFront, uPrune, uSettle, uTime;
        out vec4 vJuncData;
        void main() {
          vec3 pos = position;
          ${JUNC_DISPLACE_GLSL}
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float;
        in vec4 vJuncData; out vec4 o;
        void main() {
          if (vJuncData.w < 0.08) discard;
          o = vec4(1.0);
        }`,
    });

    // 7. 36 sculpted rolled oat flakes (Tokyo = index 0 + 35 surrounding Greater Tokyo cities)
    const oatGeo = buildRolledOatGeometry();
    const oatMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vOatA; out vec3 vLocalPos;",
      extraFrag: GLSL_MATH,
      uniforms: { uFront, uSettle },
      displace: `
        vOatA = aInstA;
        vLocalPos = pos;
      `,
      surface: `
        float arrival = vOatA.x;
        float isTokyo = vOatA.y;
        float seed = vOatA.z;
        float grain = mAnisoGrain(vLocalPos.xz * vec2(32.0, 48.0) + seed * 11.3, vec2(4.2, 0.7), 0.45);
        float flaky = mFbm2(vLocalPos.xz * 42.0 - seed * 6.7, 3);
        float speck = smoothstep(0.68, 0.88, mNoise2(vLocalPos.xz * 92.0 + seed * 23.1));

        // Warm flaky toasted rolled-oat longitudinal crease (organic golden-umber instead of hard dark slit)
        float zWarp = vLocalPos.z + sin(vLocalPos.x * 16.0 + 0.4) * 0.010;
        float furrow = exp(-pow(zWarp / 0.036, 2.0)) * (1.0 - smoothstep(0.09, 0.17, abs(vLocalPos.x)));
        float rimRim = smoothstep(0.11, 0.20, length(vLocalPos.xz * vec2(1.0, 1.32)));

        vec3 oatCream = vec3(0.95, 0.86, 0.67);
        vec3 oatToasted = vec3(0.68, 0.52, 0.30);
        vec3 oatBran = vec3(0.42, 0.29, 0.14);
        vec3 dryCol = mix(oatToasted, oatCream, clamp(grain * 0.52 + flaky * 0.52, 0.0, 1.0));
        dryCol = mix(dryCol, oatBran, furrow * 0.46 + speck * 0.28);
        dryCol = mix(dryCol, vec3(0.98, 0.92, 0.78), rimRim * 0.28);

        // Creeping wet golden Physarum ring enveloping the grain skirt & sneaking into the crease while leaving a creamy flaky oat crown
        float colonized = isTokyo > 0.5 ? 0.94 : smoothstep(arrival - 0.01, arrival + 0.09, uFront);
        float tendrilNoise = mRidge2(vLocalPos.xz * 20.0 + vec2(seed * 9.2, -seed * 5.4), 3);
        float lowRim = 1.0 - smoothstep(0.016, 0.056, vLocalPos.y);
        float slimeCoat = smoothstep(0.38, 0.74, lowRim * 1.0 + furrow * 0.46 + tendrilNoise * 0.46) * colonized;
        slimeCoat *= mix(0.94, 0.22, smoothstep(0.040, 0.070, vLocalPos.y) * (1.0 - furrow * 0.55));

        vec3 slimeCol = mix(vec3(0.90, 0.40, 0.005), vec3(1.18, 0.78, 0.02), tendrilNoise);
        s.albedo = mix(dryCol, slimeCol, slimeCoat * 0.88);
        s.roughness = clamp(mix(0.82 - flaky * 0.10, 0.16 + (1.0 - tendrilNoise) * 0.08, slimeCoat), 0.11, 0.92);
        s.metallic = 0.0;
        s.sss = mix(0.24, 0.85, slimeCoat);
        s.sssCol = mix(vec3(0.92, 0.76, 0.48), vec3(1.05, 0.66, 0.04), slimeCoat);
        s.thickness = 0.72;
        s.ao = clamp(1.0 - furrow * 0.48, 0.42, 1.0) * smoothstep(-0.008, 0.032, vLocalPos.y);
        s.emissive = slimeCol * slimeCoat * (0.28 + isTokyo * 0.18) + dryCol * (1.0 - slimeCoat) * (0.14 + isTokyo * 0.10);
        s.normal = mPerturbNormal3(vLocalPos * 10.0, vNormal, 4.2, mix(0.065, 0.028, slimeCoat));
      `,
    });
    const oatsMesh = createInstancedField(
      oatGeo,
      oatMat,
      model.cities.length,
      (i, c, api) => {
        const city = model.cities[i];
        const sc = city.size * (i === 0 ? 1.12 : 0.89);
        api
          .pos(city.x, 0.002, city.z)
          .rot(city.tiltX * 0.6, city.rot, city.tiltZ * 0.6)
          .scale(sc, sc * (i === 0 ? 1.18 : 1.02), sc)
          .attr("aInstA", c, city.arrival, i === 0 ? 1 : 0, (i * 0.6180339) % 1, sc);
      },
      { extraAttrs: { aInstA: 4 } }
    );
    oatGeo.dispose();
    stage.add(oatsMesh);

    // 8. Fine flaky oat bran crumbs surrounding the 36 rolled oats (high-density macro scale cue)
    const crumbRng = seededRandom(439442);
    const crumbGeo = new THREE.DodecahedronGeometry(0.019, 0);
    crumbGeo.scale(1.35, 0.42, 0.95);
    const crumbMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vCrumb;",
      uniforms: { uFront },
      displace: "vCrumb = aInstA;",
      surface: `
        float wet = smoothstep(vCrumb.x - 0.01, vCrumb.x + 0.08, uFront);
        vec3 dry = mix(vec3(0.46, 0.33, 0.19), vec3(0.84, 0.75, 0.57), vCrumb.y);
        s.albedo = mix(dry, vec3(0.95, 0.72, 0.18), wet * vCrumb.z * 0.65);
        s.roughness = mix(0.86, 0.24, wet * vCrumb.z);
        s.emissive = vec3(0.92, 0.60, 0.08) * wet * vCrumb.z * 0.14;
      `,
    });
    const crumbsMesh = createInstancedField(
      crumbGeo,
      crumbMat,
      540,
      (i, c, api) => {
        const city = i < 72 ? model.cities[0] : model.cities[1 + (i % (model.cities.length - 1))];
        const ang = crumbRng() * Math.PI * 2;
        const rad = (0.14 + Math.pow(crumbRng(), 0.72) * 0.28) * city.size;
        const sc = 0.42 + crumbRng() * 1.15;
        api
          .pos(city.x + Math.cos(ang) * rad, 0.004 + crumbRng() * 0.012, city.z + Math.sin(ang) * rad)
          .rot(crumbRng() * 3, crumbRng() * 6.28, crumbRng() * 3)
          .scale(sc, sc * 0.65, sc * (0.7 + crumbRng() * 0.6))
          .attr("aInstA", c, city.arrival + 0.015, crumbRng(), crumbRng(), 0);
      },
      { extraAttrs: { aInstA: 4 }, castShadow: false }
    );
    crumbGeo.dispose();
    stage.add(crumbsMesh);

    // 9. Pass 2 (renderOrder 1): Two-pass refractive moist agar gel slab with concave capillary meniscus
    const agarGeo = buildAgarMeniscusGeometry();
    const agarMat = stage.material(
      {
        varyings: "out vec3 vCamRt; out vec3 vCamUp; out vec3 vCamFw;",
        displace: `
          vCamRt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vCamUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vCamFw = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        `,
        extraFrag: GLSL_OPTICS + GLSL_MATH,
        uniforms: {
          uTerrainTex: { value: terrainTex },
          uNetworkTex: { value: networkTex },
          uFront,
          uPrune,
          uSettle,
          uBarrierGlow,
        },
        shade: `
          vec3 N0 = normalize(vNormal);
          float r = length(vWorld.xz);
          float rNorm = r / ${AGAR_RADIUS.toFixed(4)};
          float men = smoothstep(0.89, 1.0, rNorm);

          // Ultra-gentle moist gelatinous surface micro-tension warp (zero choppy pool ripples)
          float w1 = mFbm2(vWorld.xz * 2.1 + vec2(0.4, -0.8), 3);
          float w2 = mNoise2(vWorld.xz * 9.5 - vec2(1.7, 2.3));
          float wEps = 0.06;
          float wx = mFbm2((vWorld.xz + vec2(wEps, 0.0)) * 2.1 + vec2(0.4, -0.8), 3) - w1;
          float wz = mFbm2((vWorld.xz + vec2(0.0, wEps)) * 2.1 + vec2(0.4, -0.8), 3) - w1;

          // Keep interior agar refraction normal free of sharp vein gradients so screen-space refractBack never clones Pass 1 foreground tubes
          vec2 fuv = vWorld.xz * ${INV_FIELD_SPAN.toFixed(6)} + 0.5;
          vec4 net = texture(uNetworkTex, clamp(fuv, 0.002, 0.998));
          vec4 ter = texture(uTerrainTex, clamp(fuv, 0.002, 0.998));
          float waveVis = smoothstep(ter.a - 0.02, ter.a + 0.08, uFront);
          vec3 N = normalize(N0 + vec3(-wx * 0.06, 0.0, -wz * 0.06));
          vec3 Nspec = normalize(N0 + vec3(-wx * 0.14, 0.0, -wz * 0.14));

          vec3 V = normalize(uCamPos - vWorld);
          if (dot(N, V) < 0.0) N = -N;
          if (dot(Nspec, V) < 0.0) Nspec = -Nspec;
          vec3 L = normalize(uSunDir);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float ndl = max(dot(N, L), 0.0);

          vec3 viewN = normalize(vec3(dot(vCamRt, N), dot(vCamUp, N), dot(vCamFw, N)));
          vec2 screenUv = gl_FragCoord.xy / max(uBackSize, vec2(1.0));
          float frost = clamp(0.10 + 0.10 * (1.0 - ndv) + 0.06 * w1 + 0.28 * men, 0.06, 0.54);
          // Zero lateral refraction shift directly beside raised yellow foreground veins prevents Pass 1 silhouette bleed
          float nearVein = smoothstep(0.04, 0.42, max(net.g, net.a) * waveVis);
          float refStr = mix(0.0038 * (1.0 - nearVein * 0.95), 0.048, men);
          vec3 backCol = uHasBack > 0.5
            ? refractBack(uBackMap, uBackBlurMap, screenUv, viewN, refStr, mix(0.02, 0.09, men), frost * (1.0 - nearVein * 0.78))
            : vec3(0.01, 0.02, 0.03);

          // Crisp translucent nutrient agar optical absorption preserving rich darkfield black clarity
          float opticalPath = (0.34 + men * 0.38) / max(ndv, 0.32);
          vec3 sigma = vec3(0.32, 0.22, 0.16);
          vec3 trans = backCol * exp(-sigma * opticalPath * 0.55);

          // Steep physical dielectric Fresnel kept cool & restrained across flat interior so ocean barriers stay clean glacial blue
          float fres = 0.008 + 0.88 * pow(1.0 - ndv, 4.6);
          vec3 R = reflect(-V, Nspec);
          vec3 envRaw = _smEnvRadiance(R, mix(0.06, 0.12, w2));
          vec3 envRefl = mix(vec3(dot(envRaw, vec3(0.25, 0.45, 0.30))) * vec3(0.46, 0.70, 0.94), envRaw, men) * (0.28 + men * 1.45);
          vec3 H = normalize(L + V);
          float specTight = pow(max(dot(Nspec, H), 0.0), 340.0) * 1.25;
          float sh = stageShadow(vShadowCoord, ndl);

          // Smooth monotonic subsurface amber bleed beneath active veins (no hollow double-rail outline)
          float rimWave = smoothstep(0.92, 0.995, rNorm);
          vec3 meniscusRing = mix(vec3(0.18, 0.58, 0.86) * (0.28 + 0.68 * uBarrierGlow), vec3(1.0, 0.56, 0.06), 0.34 * uFront);
          float wetPool = pow(net.g, 1.9) * waveVis * uSettle;
          vec3 agarGlow = vec3(1.0, 0.44, 0.01) * wetPool * 0.22;

          // Keep grazing specular tight on the curved wall meniscus so wide beats never wash flat white
          vec3 col = trans + envRefl * fres * mix(0.38, 1.15, men) + uSunCol * specTight * (0.22 + 0.78 * sh) * mix(0.32, 1.0, men)
                   + meniscusRing * rimWave * (0.18 + fres * 0.95) + agarGlow;
          o = vec4(stageFog(max(col, vec3(0.0)), vWorld), 1.0);
        `,
      },
      { transparent: false, depthWrite: true }
    );
    const agarMesh = new THREE.Mesh(agarGeo, agarMat);
    agarGeo.dispose();
    agarMesh.userData.refractive = true;
    agarMesh.userData.noShadow = true;
    agarMesh.renderOrder = 1;
    stage.add(agarMesh);

    // 10. Pass 2 (renderOrder 2): Advancing ruffled anterior plasmodial slime fan sheet & retracted iridescent slime trails
    const fanGeo = new THREE.CircleGeometry(AGAR_RADIUS - 0.04, 128);
    fanGeo.rotateX(-Math.PI / 2);
    const fanMat = stage.material(
      {
        extraFrag: GLSL_MATH,
        uniforms: {
          uTerrainTex: { value: terrainTex },
          uNetworkTex: { value: networkTex },
          uFront,
          uPrune,
          uSettle,
          uFanAmt,
          uGhostAmt,
        },
        shade: `
          vec2 fuv = vWorld.xz * ${INV_FIELD_SPAN.toFixed(6)} + 0.5;
          vec4 ter = texture(uTerrainTex, clamp(fuv, 0.002, 0.998));
          vec4 net = texture(uNetworkTex, clamp(fuv, 0.002, 0.998));
          float water = ter.g;
          float barrier = ter.b;
          float arrival = ter.a;

          // Warp arrival frontier organically into authentic lobose scalloped Physarum foraging fans
          vec2 wp = vWorld.xz * 2.6;
          vec2 warp = vec2(mFbm2(wp + vec2(1.4, -2.1), 3) - 0.5, mFbm2(wp + vec2(6.6, 3.3), 3) - 0.5) * 0.88;
          float scallop = (mFbm2(vWorld.xz * 5.8 + warp * 1.4, 4) - 0.5) * 0.11;
          float fineLobe = (mNoise2(vWorld.xz * 19.0 + warp * 2.2) - 0.5) * 0.032;
          float dFront = uFront - (arrival + scallop + fineLobe);

          float habitable = (1.0 - smoothstep(0.32, 0.52, water)) * (1.0 - smoothstep(0.46, 0.80, barrier));
          float behind = smoothstep(-0.008, 0.045, dFront) * habitable;

          // Iconic ruffled puffy bright lemon-yellow anterior crest band trailing right behind the expanding front
          float crestBand = smoothstep(-0.008, 0.018, dFront) * (1.0 - smoothstep(0.045, 0.24, dFront));
          // Lacy anastomosing fenestration sheet breaking back behind the marching margin
          float laceA = mRidge2(vWorld.xz * 7.8 + warp * 1.85, 3);
          float laceB = mRidge2(vWorld.xz * 16.5 - warp * 1.2, 2);
          float lace = laceA * 0.66 + laceB * 0.34;
          float holes = mVoronoi(vWorld.xz * 6.8 + warp * 0.95).x;
          float fanBody = smoothstep(0.38 - net.r * 0.26, 0.72, lace * 0.78 + smoothstep(0.24, 0.78, holes) * 0.36);

          // Tiny rich organic ruffle apron directly encircling Tokyo right in Beat 0 close-up
          float dTokyo = length(vWorld.xz - vec2(0.04, 0.40));
          float tokyoAngle = atan(vWorld.z - 0.40, vWorld.x - 0.04);
          float tokyoRuffle = 0.46 + 0.11 * sin(tokyoAngle * 7.0 + 0.8) + 0.07 * cos(tokyoAngle * 13.0 - 0.4) + fineLobe * 2.8;
          float tokyoSheet = (1.0 - smoothstep(tokyoRuffle - 0.18, tokyoRuffle, dTokyo))
                           * smoothstep(0.24, 0.68, lace + (1.0 - dTokyo / tokyoRuffle) * 0.42)
                           * (1.0 - smoothstep(0.18, 0.65, uFront));

          // Fenestrate & dissolve the living yellow fan away cleanly during B2->B3 pruning
          float fanDissolve = smoothstep(uPrune * 0.78 + uSettle * 0.45, 0.02 + uPrune * 0.18, 1.0 - lace * 0.55 - net.b * 0.55);
          float livingFan = clamp((crestBand * (0.58 + 0.42 * lace) + behind * fanBody * 0.62) * uFanAmt * (0.22 + 0.78 * fanDissolve) + tokyoSheet * 0.90, 0.0, 1.0);
          livingFan *= smoothstep(0.0, 0.014, uFront + tokyoSheet);

          // Gossamer razor-fine retracted extracellular slime sheath traces strictly hugging abandoned solver veins
          float trailThread = smoothstep(0.10, 0.68, net.r) * (1.0 - smoothstep(0.10, 0.52, net.g));
          float trailBreak = 0.62 + 0.38 * mFbm2(vWorld.xz * 14.0 + vec2(2.1, -1.7), 2);
          float evacuated = trailThread * trailBreak * habitable;
          vec3 V = normalize(uCamPos - vWorld);
          vec3 L = normalize(uSunDir);
          float nEps = 0.025;
          float lx = mRidge2((vWorld.xz + vec2(nEps, 0.0)) * 7.8 + warp * 1.85, 2) - laceA;
          float lz = mRidge2((vWorld.xz + vec2(0.0, nEps)) * 7.8 + warp * 1.85, 2) - laceA;
          vec3 N = normalize(vec3(-lx * 1.15, 1.0, -lz * 1.15));
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 86.0);
          float graze = pow(1.0 - clamp(dot(vec3(0.0, 1.0, 0.0), V), 0.0, 1.0), 1.8);
          float ghostAlpha = evacuated * uGhostAmt * (0.16 + graze * 0.30 + spec * 0.14) * smoothstep(-0.02, 0.12, uFront - arrival);

          // Subtle monotonic warm amber wet glow right beneath active thickened veins
          float collarAlpha = pow(net.g, 2.0) * behind * uSettle * 0.16;

          vec3 fanCol = mix(vec3(0.64, 0.24, 0.002), vec3(1.12, 0.66, 0.012), clamp(lace * 0.74 + crestBand * 0.55 + tokyoSheet * 0.22, 0.0, 1.0));
          fanCol = mix(fanCol, vec3(1.42, 1.02, 0.08), crestBand * smoothstep(0.40, 0.90, lace) * 0.78);
          float ndl = max(dot(N, L), 0.0);
          fanCol = fanCol * (0.46 + 0.74 * ndl) + vec3(1.0, 0.88, 0.42) * spec * 0.65;

          vec3 ghostCol = mix(vec3(0.32, 0.39, 0.44), vec3(0.84, 0.60, 0.20), 0.48 + graze * 0.34);
          vec3 collarCol = vec3(0.96, 0.42, 0.008);

          float totalA = clamp(livingFan * 0.90 + ghostAlpha + collarAlpha, 0.0, 0.94);
          if (totalA < 0.006) discard;
          vec3 outCol = (fanCol * livingFan * 0.90 + ghostCol * ghostAlpha + collarCol * collarAlpha) / max(totalA, 1e-4);
          o = vec4(stageFog(outCol, vWorld), totalA);
        `,
      },
      { transparent: true, depthWrite: false }
    );
    const fanMesh = new THREE.Mesh(fanGeo, fanMat);
    fanGeo.dispose();
    fanMesh.position.y = 0.011;
    fanMesh.userData.refractive = true;
    fanMesh.userData.noShadow = true;
    fanMesh.renderOrder = 2;
    stage.add(fanMesh);

    // 11. Pass 2 (renderOrder 2 & 3): Double-walled fire-polished borosilicate glass petri dish rim
    const dishWallGeo = buildPetriWallGeometry();
    const makeGlassMat = (side, opacityScale) =>
      stage.material(
        {
          varyings: "out vec3 vCamRt; out vec3 vCamUp; out vec3 vCamFw;",
          displace: `
            vCamRt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vCamUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vCamFw = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
          `,
          extraFrag: GLSL_OPTICS + GLSL_MATH,
          uniforms: { uBarrierGlow, uFront },
          shade: `
            vec3 N = normalize(vNormal);
            vec3 V = normalize(uCamPos - vWorld);
            if (!gl_FrontFacing) N = -N;
            vec3 L = normalize(uSunDir);
            float ndv = clamp(dot(N, V), 0.0, 1.0);
            float fres = fresnelSchlick(ndv, 0.048);

            // Top fire-polished beveled lip exhibits signature thick internal emerald-cyan borosilicate edge band
            float lipMask = smoothstep(0.50, 0.68, vWorld.y);
            float microScratch = (mNoise2(vec2(atan(vWorld.z, vWorld.x) * 42.0, vWorld.y * 28.0)) - 0.5) * 0.025;
            N = normalize(N + vec3(0.0, microScratch, 0.0));

            vec3 viewN = normalize(vec3(dot(vCamRt, N), dot(vCamUp, N), dot(vCamFw, N)));
            vec2 screenUv = gl_FragCoord.xy / max(uBackSize, vec2(1.0));
            vec3 refr = uHasBack > 0.5
              ? refractBack(uBackMap, uBackBlurMap, screenUv, viewN, 0.028 + lipMask * 0.045, 0.14, 0.08 + lipMask * 0.18)
              : vec3(0.04, 0.08, 0.10);

            vec3 boroTint = mix(vec3(0.62, 0.88, 0.86), vec3(0.20, 0.68, 0.68), pow(1.0 - ndv, 1.3) * 0.68 + lipMask * 0.65);
            vec3 R = reflect(-V, N);
            vec3 envR = _smEnvRadiance(R, mix(0.04, 0.11, lipMask)) * (0.95 + lipMask * 0.72);

            vec3 H = normalize(L + V);
            float spec1 = pow(max(dot(N, H), 0.0), 380.0) * 2.8;
            float spec2 = pow(max(dot(N, H), 0.0), 56.0) * 0.26;
            vec3 oppL = normalize(vec3(-L.x, 0.38, -L.z));
            float rimSpec = pow(max(dot(N, normalize(oppL + V)), 0.0), 140.0) * 1.05;

            // Signature Schott/borosilicate teal-emerald edge glow piped around the rounded lip with subtle golden warmth
            vec3 edgePipe = vec3(0.18, 0.62, 0.62) * lipMask * (0.28 + 0.38 * uBarrierGlow)
                          + vec3(1.0, 0.58, 0.08) * lipMask * (0.14 + 0.24 * uFront) * pow(1.0 - ndv, 1.8);

            float alpha = clamp((0.14 + fres * 0.72 + lipMask * 0.36) * ${opacityScale.toFixed(2)}, 0.05, 0.92);
            vec3 col = refr * boroTint * 0.62 + envR * (0.22 + fres * 0.88)
                     + uSunCol * (spec1 + spec2) + vec3(0.58, 0.86, 1.0) * rimSpec * (0.42 + 0.58 * uBarrierGlow)
                     + edgePipe;
            o = vec4(stageFog(max(col, vec3(0.0)), vWorld), alpha);
          `,
        },
        { transparent: true, depthWrite: false, side }
      );
    const dishBackMesh = new THREE.Mesh(dishWallGeo, makeGlassMat(THREE.BackSide, 0.56));
    dishBackMesh.userData.refractive = true;
    dishBackMesh.userData.noShadow = true;
    dishBackMesh.renderOrder = 2;
    stage.add(dishBackMesh);

    const dishFrontMesh = new THREE.Mesh(dishWallGeo, makeGlassMat(THREE.FrontSide, 0.96));
    dishFrontMesh.userData.refractive = true;
    dishFrontMesh.userData.noShadow = true;
    dishFrontMesh.renderOrder = 3;
    stage.add(dishFrontMesh);

    // 12. Instanced tiny humid condensation micro-droplets clinging along the inner borosilicate wall
    const dropRng = seededRandom(3272010);
    const dropGeo = new THREE.SphereGeometry(0.022, 10, 8);
    dropGeo.scale(1.0, 0.88, 0.46);
    const dropMat = stage.material(
      {
        instanced: true,
        attributes: "in vec4 aInstA;",
        varyings: "out vec4 vDrop;",
        uniforms: { uFront, uBarrierGlow },
        displace: "vDrop = aInstA;",
        shade: `
          vec3 N = normalize(vNormal);
          vec3 V = normalize(uCamPos - vWorld);
          vec3 L = normalize(uSunDir);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float fres = pow(1.0 - ndv, 2.2);
          float sp = pow(max(dot(N, normalize(L + V)), 0.0), 140.0);
          vec3 tint = mix(vec3(0.68, 0.88, 1.0) * (0.4 + 0.6 * uBarrierGlow), vec3(1.0, 0.80, 0.34), vDrop.x * 0.55 * uFront);
          vec3 col = tint * (0.18 + fres * 0.82) + vec3(1.0, 0.96, 0.88) * sp * 2.2;
          float a = clamp((0.18 + fres * 0.58 + sp * 0.9) * vDrop.y, 0.0, 0.85);
          o = vec4(col, a);
        `,
      },
      { transparent: true, depthWrite: false }
    );
    const dropletsMesh = createInstancedField(
      dropGeo,
      dropMat,
      460,
      (_i, c, api) => {
        const ang = dropRng() * Math.PI * 2;
        const cluster = 0.5 + 0.5 * Math.sin(ang * 3.0 + 1.1) * Math.cos(ang * 5.0 - 0.7);
        if (dropRng() > 0.32 + cluster * 0.68) return false;
        const y = 0.25 + Math.pow(dropRng(), 0.9) * 0.34;
        const r = AGAR_RADIUS - 0.016;
        const sc = 0.36 + Math.pow(dropRng(), 2.2) * 1.35;
        api
          .pos(Math.cos(ang) * r, y, Math.sin(ang) * r)
          .rot(0, -ang + Math.PI * 0.5, 0)
          .scale(sc, sc * (0.85 + dropRng() * 0.3), sc)
          .attr("aInstA", c, dropRng(), 0.45 + dropRng() * 0.45, 0, 0);
      },
      { extraAttrs: { aInstA: 4 }, castShadow: false }
    );
    dropGeo.dispose();
    dropletsMesh.userData.refractive = true;
    dropletsMesh.userData.noShadow = true;
    dropletsMesh.renderOrder = 4;
    stage.add(dropletsMesh);

    // 13. Delicate interactive optical scalpel probe reticle & link-cut micro-flash (visible only on hover/cut in B3)
    const probeGeo = new THREE.PlaneGeometry(AGAR_RADIUS * 2, AGAR_RADIUS * 2, 1, 1);
    probeGeo.rotateX(-Math.PI / 2);
    const probeMat = stage.material(
      {
        uniforms: { uProbePos, uCutMid },
        shade: `
          float dH = length(vWorld.xz - uProbePos.xy);
          float ringH = exp(-pow((dH - 0.28) / 0.012, 2.0)) * uProbePos.z;
          float crossH = (exp(-pow(abs(vWorld.x - uProbePos.x) / 0.007, 2.0)) + exp(-pow(abs(vWorld.z - uProbePos.y) / 0.007, 2.0)))
                       * smoothstep(0.14, 0.20, dH) * (1.0 - smoothstep(0.35, 0.40, dH)) * uProbePos.z * 0.65;

          float dC = length(vWorld.xz - uCutMid.xy);
          float cutRing = exp(-pow((dC - (0.16 + (1.0 - uProbePos.w) * 0.24)) / 0.016, 2.0)) * uProbePos.w;
          float cutMark = exp(-pow((dC - 0.17) / 0.010, 2.0)) * uCutMid.z * 0.55;
          float cutGlow = exp(-dC * dC * 18.0) * uProbePos.w * 0.72;

          float a = clamp(ringH * 0.78 + crossH + cutRing * 0.92 + cutMark + cutGlow, 0.0, 0.95);
          if (a < 0.008) discard;
          vec3 col = vec3(0.96, 0.93, 0.84) * (ringH + crossH)
                   + vec3(1.00, 0.90, 0.58) * (cutRing + cutGlow)
                   + vec3(0.95, 0.58, 0.34) * cutMark;
          o = vec4(col, a);
        `,
      },
      { transparent: true, depthWrite: false }
    );
    const probeMesh = new THREE.Mesh(probeGeo, probeMat);
    probeGeo.dispose();
    probeMesh.position.y = 0.055;
    probeMesh.userData.refractive = true;
    probeMesh.userData.noShadow = true;
    probeMesh.renderOrder = 4;
    stage.add(probeMesh);

    // 14. Overhead volumetric photophobic condenser light curtains targeting Tokyo Bay & western mountains
    const vol = stage.volumetrics({
      mode: "cone",
      origin: [-0.25, 11.8, -0.35],
      dir: [0.02, -1.0, 0.02],
      coneAngle: 0.49,
      coneSoftness: 0.16,
      range: 14.5,
      boundsMin: [-6.0, -0.25, -6.0],
      boundsMax: [6.0, 4.4, 6.0],
      steps: 14,
      density: 0.012,
      noiseScale: 0.72,
      noiseSpeed: 0.04,
      color: 0x9cd0ff,
      colorMixSun: 0.14,
      phasePower: 1.6,
      phaseFloor: 0.58,
      shadowTest: false,
      scale: 0.5,
      blurRadius: 1.35,
      uniforms: {
        uVolTerrain: { value: terrainTex },
      },
      maskGLSL: `
        float volMask(vec3 p, vec3 L) {
          float rr = length(p.xz);
          float inDish = 1.0 - smoothstep(${(AGAR_RADIUS - 0.18).toFixed(2)}, ${(AGAR_RADIUS + 0.04).toFixed(2)}, rr);
          vec2 fuv = p.xz * ${INV_FIELD_SPAN.toFixed(6)} + 0.5;
          float bar = texture(uVolTerrain, clamp(fuv, 0.002, 0.998)).b;
          float hFade = smoothstep(-0.2, 0.18, p.y) * exp(-max(0.0, p.y) * 0.42);
          return inDish * smoothstep(0.24, 0.78, bar) * hFade;
        }
      `,
    });

    // 15. Subtle suspended darkfield lab air motes confined strictly inside the dish beam column
    stage.dust({
      count: 48,
      bounds: [8.4, 3.2, 8.4],
      center: [0, 1.75, 0],
      size: 1.65,
      color: 0xbce0ff,
      opacity: 0.15,
      drift: 0.07,
      goboLit: false,
      shadowTest: false,
      cocStrength: 1.4,
      maxPointPx: 4.5,
    });

    // 16. Restrained 2D editorial typography overlay (Newsreader serif + Geist, ratio >= 2.95x, all >= 20px)
    const ov = ctx.overlay();
    const headY = [132, 126, 126, 382];
    const hBase = { x: 112, font: "serif", color: "#f4efe4", align: "left", valign: "top", leading: 1.06, tracking: -0.02 };
    const hBlocks = [
      ctx.text("One cell starts\nat Tokyo.", { ...hBase, y: headY[0], size: 64 }),
      ctx.text("It floods everywhere\nlight allows.", { ...hBase, y: headY[1], size: 62 }),
      ctx.text("Idle veins retreat.\nHighways swell.", { ...hBase, y: headY[2], size: 62 }),
      ctx.text("~26 hours.\nTokyo’s rail web.", { ...hBase, y: headY[3], size: 66 }),
    ];
    for (const b of hBlocks) {
      b.mesh.visible = false;
      ov.add(b);
    }

    const subBase = { x: 112, size: 21, font: "text", color: "#cad7e3", align: "left", valign: "top", tracking: 0.015 };
    const sub3Default = "Science 2010 · Click a vein to cut";
    const subBlocks = [
      ctx.text("Physarum · 36 oat flakes on agar", { ...subBase, y: headY[0] + hBlocks[0].height + 26 }),
      ctx.text("Light bars mountains and bay", { ...subBase, y: headY[1] + hBlocks[1].height + 26 }),
      ctx.text("Flow reverses every 1–2 min", { ...subBase, y: headY[2] + hBlocks[2].height + 26 }),
      ctx.text("Science 2010 · Click a vein to cut", { ...subBase, y: headY[3] + hBlocks[3].height + 26 }),
    ];
    for (const b of subBlocks) {
      b.mesh.visible = false;
      ov.add(b);
    }

    const accentRule = new ctx.Rect({ x: 112, y: 108, w: 34, h: 2, color: "#ecc248", order: 9 });
    accentRule.alpha(0);
    ov.add(accentRule);

    // Clean projected central inoculation marker used strictly in Beat 0 close-up
    const tokyoLabel = ctx.text("TOKYO", {
      x: 1020,
      y: 520,
      size: 20,
      font: "monoMed",
      color: "#fae39c",
      align: "left",
      valign: "middle",
      tracking: 0.14,
    });
    tokyoLabel.mesh.visible = false;
    ov.add(tokyoLabel);

    const tokyoTick = new ctx.Rect({ x: 960, y: 520, w: 46, h: 1.5, color: "#fae39c", order: 9 });
    tokyoTick.alpha(0);
    ov.add(tokyoTick);

    let lastSub3Mode = "default";
    const setSub3Mode = (mode) => {
      if (mode === lastSub3Mode) return;
      lastSub3Mode = mode;
      if (mode === "rerouted") {
        subBlocks[3].set("Link severed · Flow rerouted via loop");
      } else if (mode === "endpoint") {
        subBlocks[3].set("Spur severed · Click again to heal");
      } else {
        subBlocks[3].set(sub3Default);
      }
    };

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const agarPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPt = new THREE.Vector3();
    const projPt = new THREE.Vector3();

    function applyCut(edgeIdx) {
      cutEdge = edgeIdx;
      edgeCutTarget.fill(0);
      edgeBoostTarget.fill(0);
      if (edgeIdx >= 0) {
        edgeCutTarget[edgeIdx] = 1;
        const res = model.solveLinkCut(edgeIdx);
        cutConnected = res.connected;
        for (let e = 0; e < model.edges.length; e++) {
          edgeBoostTarget[e] = res.boost[e];
        }
        const mid = model.edges[edgeIdx].mid;
        uCutMid.value.set(mid[0], mid[1], 1.0);
        cutFlash = 1.0;
        setSub3Mode(cutConnected ? "rerouted" : "endpoint");
        ctx.sfx("snap", { gain: 0.42, pitch: 1.15 });
      } else {
        uCutMid.value.z = 0.0;
        setSub3Mode("default");
        ctx.sfx("pop", { gain: 0.25, pitch: 0.92 });
      }
    }

    function syncEdgeStateTexture(dt) {
      const k = clamp(1 - Math.exp(-9.5 * Math.max(dt, 0.016)), 0, 1);
      let dirty = false;
      for (let e = 0; e < model.edges.length; e++) {
        const nextC = lerp(edgeCutCurr[e], edgeCutTarget[e], k);
        const nextB = lerp(edgeBoostCurr[e], edgeBoostTarget[e], k);
        const hov = e === hoveredEdge && pointerActive ? 1 : 0;
        const rc = Math.round(clamp(nextC, 0, 1) * 255);
        const rb = Math.round(clamp(nextB, 0, 1) * 255);
        const rh = hov * 255;
        const o = e * 4;
        if (edgeStateBytes[o] !== rc || edgeStateBytes[o + 1] !== rb || edgeStateBytes[o + 2] !== rh) {
          edgeStateBytes[o] = rc;
          edgeStateBytes[o + 1] = rb;
          edgeStateBytes[o + 2] = rh;
          edgeStateBytes[o + 3] = 255;
          dirty = true;
        }
        edgeCutCurr[e] = nextC;
        edgeBoostCurr[e] = nextB;
      }
      if (dirty) edgeStateTex.needsUpdate = true;
    }

    const drawCustomDepth = (targetRt, cam) => {
      const prevT = tubesMesh.material;
      const prevJ = junctionsMesh.material;
      tubesMesh.material = tubeDepthMat;
      junctionsMesh.material = juncDepthMat;
      try {
        ctx.gfx.draw(tubesMesh, cam, targetRt, { clear: false, clearDepth: false });
        ctx.gfx.draw(junctionsMesh, cam, targetRt, { clear: false, clearDepth: false });
      } finally {
        tubesMesh.material = prevT;
        junctionsMesh.material = prevJ;
      }
    };

    const showBeatText = (idx, pIn, pOut) => {
      const hIn = ease.out4(smoothRange(0.0, 0.42, pIn));
      const hOut = ease.in3(smoothRange(0.0, 0.32, pOut));
      const sIn = ease.out3(smoothRange(0.14, 0.56, pIn));
      const sOut = ease.in3(smoothRange(0.0, 0.26, pOut));
      hBlocks[idx].show(hIn, { style: "rise", q: hOut, stagger: 0.28, by: "word" });
      subBlocks[idx].show(sIn, { style: "fade", q: sOut, stagger: 0.14, by: "word" });
    };

    return {
      update(s) {
        const p0 = s.p[0];
        const p1 = s.p[1];
        const p2 = s.p[2];
        const p3 = s.p[3];

        // Clear any interactive cut smoothly if the viewer steps back before Beat 3
        if (s.beat < 3 && (cutEdge >= 0 || pointerActive)) {
          pointerActive = false;
          hoveredEdge = -1;
          if (cutEdge >= 0) {
            cutEdge = -1;
            edgeCutTarget.fill(0);
            edgeBoostTarget.fill(0);
            uCutMid.value.z = 0;
            setSub3Mode("default");
          }
        }

        // Physical time-lapse evolution curves across the 4 causal beats
        const kExp = ease.io3(smoothRange(0.04, 0.92, p1));
        const kPrune = ease.io3(smoothRange(0.0, 0.95, p2));
        const kSettle = ease.out3(smoothRange(0.0, 0.72, p3));

        uFront.value = lerp(0.042, 0.095, ease.out3(p0)) + kExp * 1.04;
        uPrune.value = kPrune;
        uSettle.value = kSettle;
        uFanAmt.value = clamp(
          lerp(0.68, 0.98, smoothRange(0.0, 0.28, p1)) * (1.0 - smoothRange(0.05, 0.86, p2)) * (1.0 - kSettle * 0.95),
          0,
          1
        );
        uGhostAmt.value = smoothRange(0.08, 0.85, p2) * lerp(1.0, 0.74, kSettle);

        // Subtle gradient meniscus ring variable preservation note: rotate key light clear of B1 mirror reflection
        const bGlow01 = lerp(0.16, 1.24, ease.out3(smoothRange(0.0, 0.36, p1)));
        const bGlow12 = lerp(bGlow01, 0.74, ease.io3(p2));
        uBarrierGlow.value = lerp(bGlow12, 0.66, kSettle);
        uRailGlow.value = kSettle;

        // Subtle volumetric overhead condenser curtain peaks over the barrier regions in B1
        const volDens = lerp(
          lerp(lerp(0.002, 0.036, ease.out3(smoothRange(0.0, 0.42, p1))), 0.015, kPrune),
          0.008,
          kSettle
        );
        if (vol && typeof vol.set === "function") {
          vol.set({ density: volDens });
        }

        // Cross-angle raking key light shifted cleanly off B1's camera specular vector so midnight agar never washes white
        const lx = lerp(lerp(lerp(-0.62, 0.80, kExp), 0.72, kPrune), 0.56, kSettle);
        const ly = lerp(lerp(lerp(0.44, 0.48, kExp), 0.36, kPrune), 0.50, kSettle);
        const lz = lerp(lerp(lerp(-0.65, -0.35, kExp), -0.58, kPrune), -0.66, kSettle);
        const sunInt = lerp(lerp(2.75, 2.55, kExp), 3.05, kPrune);
        stage.setLight({
          dir: [lx, ly, lz],
          color: [1.0, lerp(0.90, 0.86, kPrune), lerp(0.70, 0.60, kPrune)],
          intensity: sunInt,
          sky: [0.024, 0.040 + 0.018 * uBarrierGlow.value, 0.064 + 0.032 * uBarrierGlow.value],
          ground: [0.006, 0.0055, 0.0048],
          rim: [0.46, 0.78, 1.0],
          bounceColor: [1.0, 0.54, 0.05],
          bounceStrength: lerp(0.36, 0.62, kExp * (1 - kSettle * 0.22)),
        });

        // Subtle pointer parallax in Beat 3 while keeping the specimen razor steady during clicks
        const offsetPos = s.beat === 3 ? [s.mouse.x * 0.28, -s.mouse.y * 0.16, s.mouse.y * 0.18] : null;
        director.update(s, { offsetPos });

        // Animate interactive cut flash & hover reticle
        cutFlash = Math.max(0, cutFlash - Math.max(s.dt, 0.016) * 1.45);
        const showHover = s.beat === 3 && pointerActive && hoveredEdge >= 0 ? 1.0 : 0.0;
        uProbePos.value.x = lerp(uProbePos.value.x, probeWorld.x, 0.32);
        uProbePos.value.y = lerp(uProbePos.value.y, probeWorld.z, 0.32);
        uProbePos.value.z = lerp(uProbePos.value.z, showHover, 0.25);
        uProbePos.value.w = cutFlash;
        syncEdgeStateTexture(s.dt);

        // Editorial typography transitions synced across the 4 causal beats
        showBeatText(0, p0, p1);
        showBeatText(1, p1, p2);
        showBeatText(2, p2, p3);
        showBeatText(3, p3, 0);

        // Delicate gold hairline bar anchoring smoothly above the active headline
        const ruleY = lerp(
          lerp(lerp(headY[0], headY[1], ease.io3(smoothRange(0, 0.5, p1))), headY[2], ease.io3(smoothRange(0, 0.5, p2))),
          headY[3],
          ease.io3(smoothRange(0, 0.65, p3))
        ) - 22;
        const ruleAlpha = ease.out3(smoothRange(0.0, 0.35, p0)) * 0.88;
        accentRule.set(112, ruleY, 36, 2).alpha(ruleAlpha);

        // Project crisp TOKYO indicator beside central oat flake exclusively during Beat 0 close-up
        const tkIn = ease.out3(smoothRange(0.18, 0.68, p0));
        const tkOut = ease.in3(smoothRange(0.0, 0.16, p1));
        const tkVis = tkIn * (1 - tkOut);
        if (tkVis > 0.01) {
          projPt.set(0.04, 0.10, 0.40).project(stage.cam);
          const [sx, sy] = s.view.fromClip(projPt.x, projPt.y);
          const tx = clamp(sx + 270, 620, 1680);
          const ty = clamp(sy + 128, 180, 860);
          tokyoTick.set(tx - 82, ty, 68, 1.5).alpha(tkVis * 0.72);
          tokyoLabel.x = tx;
          tokyoLabel.y = ty;
          tokyoLabel.show(tkIn, { style: "fade", q: tkOut, stagger: 0.22, by: "glyph" });
        } else {
          tokyoTick.alpha(0);
          tokyoLabel.mesh.visible = false;
        }

        // Reactive ambient lab textures modulated by cytoplasmic oscillation
        const shuttleEnergy = Math.abs(Math.cos(s.t * 0.42));
        ctx.audio.param("hum", lerp(0.14, 0.26, uBarrierGlow.value * 0.7));
        ctx.audio.param("water", kExp * (0.14 + 0.16 * shuttleEnergy) * (1 - kSettle * 0.3));
      },

      render(out, s) {
        stage.render(out, s, {
          clearColor: 0x020407,
          clearAlpha: 1,
          onCustomDepth: drawCustomDepth,
          post: {
            ao: 0.34,
            aoRadius: 0.64,
            aoBias: 0.05,
            exposure: 1.08,
            bloom: 0.25,
            threshold: 0.88,
            halation: 0.26,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.15,
            saturation: 1.24,
            vignette: 0.36,
            grain: 0.0085,
            ca: 0.0005,
            time: s.t,
          },
        });
        ov.render(out);
      },

      pointer(kind, px, py, s) {
        if (s.beat < 3 || s.p[3] < 0.45) return false;
        const [nx, ny] = s.view.toClip(px, py);
        ndc.set(nx, ny);
        raycaster.setFromCamera(ndc, stage.cam);
        const hit = raycaster.ray.intersectPlane(agarPlane, hitPt);
        if (!hit) {
          pointerActive = false;
          hoveredEdge = -1;
          return false;
        }
        const inDish = Math.hypot(hitPt.x, hitPt.z) <= AGAR_RADIUS - 0.08;
        if (!inDish) {
          pointerActive = false;
          hoveredEdge = -1;
          if (kind === "down" && cutEdge >= 0) {
            applyCut(-1);
            return true;
          }
          return false;
        }
        pointerActive = true;
        probeWorld.set(hitPt.x, 0.02, hitPt.z);
        const nearest = model.pickActiveEdge(hitPt.x, hitPt.z, 0.42);
        hoveredEdge = nearest;
        if (kind === "down") {
          if (nearest >= 0) {
            applyCut(nearest === cutEdge ? -1 : nearest);
            return true;
          }
          if (cutEdge >= 0) {
            applyCut(-1);
            return true;
          }
        }
        return false;
      },

      dispose() {
        tubeGeo.dispose();
        tubeDepthMat.dispose();
        juncDepthMat.dispose();
        collarGeo.dispose();
        clipsGeo.dispose();
        subPlateGeo.dispose();
        dishWallGeo.dispose();
        benchGeo.dispose();
        terrainTex.dispose();
        networkTex.dispose();
        edgeStateTex.dispose();
        accentRule.dispose();
        tokyoTick.dispose();
        for (const b of hBlocks) b.dispose();
        for (const b of subBlocks) b.dispose();
        tokyoLabel.dispose();
        stage.dispose();
      },
    };
  },
};
