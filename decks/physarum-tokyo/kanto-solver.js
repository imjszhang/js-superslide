/**
 * Deterministic Greater Tokyo geography field and Tero-Nakagaki (Science, 2010)
 * Physarum polycephalum adaptive conductance network solver:
 *   dD/dt = f(|Q|) - r * D,   f(Q) = Q^mu / (1 + Q^mu)
 *
 * Zero CanvasTexture dependencies — packs terrain/photophobic barrier/arrival fields
 * and network footprint halos directly into RGBA Uint8Arrays for WebGL2 DataTextures.
 */
import { clamp, seededRandom, smoothRange } from "superslide";

export const AGAR_RADIUS = 5.38;
export const FIELD_EXTENT = 5.55; // maps [-FIELD_EXTENT, FIELD_EXTENT] -> UV [0, 1]

// Simple deterministic 2D smooth value noise + fBm for coastline organic coastline warp
function h2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = h2(ix, iz);
  const b = h2(ix + 1, iz);
  const c = h2(ix, iz + 1);
  const d = h2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, oct = 4) {
  let s = 0;
  let a = 0.5;
  let px = x;
  let pz = z;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(px, pz);
    const nx = px * 1.64 - pz * 1.22 + 3.17;
    const nz = px * 1.22 + pz * 1.64 + 7.43;
    px = nx;
    pz = nz;
    a *= 0.5;
  }
  return s;
}

function ellipseDist(x, z, cx, cz, rx, rz, ang = 0) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const dx = x - cx;
  const dz = z - cz;
  const lx = (dx * ca - dz * sa) / rx;
  const lz = (dx * sa + dz * ca) / rz;
  return Math.hypot(lx, lz);
}

/**
 * Geographic approximation of the Kanto Plain centered near Tokyo (0.04, 0.42).
 * +x = East, -z = North. Returns { elev, water, barrier }.
 */
export function evalKantoTerrain(x, z) {
  const wx = x + (fbm(x * 0.68 + 4.1, z * 0.68 - 2.3, 4) - 0.5) * 0.46;
  const wz = z + (fbm(x * 0.68 - 6.7, z * 0.68 + 5.2, 4) - 0.5) * 0.46;

  // Signed landness (>0 = land, <0 = sea)
  let land = 1.0;

  // Tokyo Bay carving north-northeast toward Tokyo (0.04, 0.42) & Chiba (1.42, 0.72)
  const bayMain = ellipseDist(wx, wz, 0.34, 1.48, 0.56, 1.02, -0.34);
  const bayInner = ellipseDist(wx, wz, 0.56, 0.88, 0.42, 0.46, 0.25);
  const bayMouth = ellipseDist(wx, wz, 0.08, 2.55, 0.44, 0.92, 0.10);
  land = Math.min(land, (bayMain - 1.0) * 1.45);
  land = Math.min(land, (bayInner - 1.0) * 1.30);
  land = Math.min(land, (bayMouth - 1.0) * 1.45);

  // Sagami Bay to the southwest of Miura peninsula & Yokohama
  const sagami = ellipseDist(wx, wz, -1.32, 3.68, 1.56, 1.42, 0.14);
  land = Math.min(land, (sagami - 1.0) * 1.65);

  // Pacific Ocean southeast of Boso peninsula and east of Kujukuri / Ibaraki coast
  const eastCoast = 2.96 + 0.58 * Math.exp(-Math.pow((wz - 0.32) / 0.85, 2)) - Math.max(0, wz - 0.7) * 0.62 - Math.max(0, -wz - 1.8) * 0.24;
  land = Math.min(land, (eastCoast - wx) * 0.82);

  // Southern Pacific dropoff below Boso tip & Izu edge
  const southCoast = 3.45 - Math.max(0, wx - 1.0) * 0.52;
  land = Math.min(land, (southCoast - wz) * 0.85);

  // Preserve Miura peninsula & southern Boso peninsula cleanly
  const bosoSpine = ellipseDist(wx, wz, 1.46, 2.08, 0.82, 1.42, 0.24);
  if (bosoSpine < 1.15 && bayMain > 0.78) {
    land = Math.max(land, (1.0 - bosoSpine) * 0.88);
  }
  const miura = ellipseDist(wx, wz, -0.48, 2.18, 0.30, 0.62, -0.10);
  if (miura < 1.05 && bayMouth > 0.62) {
    land = Math.max(land, (1.0 - miura) * 0.72);
  }
  const choshiSpur = ellipseDist(wx, wz, 3.22, 0.34, 0.78, 0.44, 0.04);
  if (choshiSpur < 1.08) {
    land = Math.max(land, (1.0 - choshiSpur) * 0.68);
  }

  const water = 1.0 - smoothRange(-0.22, 0.22, land);

  // Continuous serrated inland mountain wall boxing the west, northwest, and north of the Kanto Plain
  const rx = x + (fbm(x * 0.88 + 11.2, z * 0.88 + 1.8, 4) - 0.5) * 0.62;
  const rz = z + (fbm(x * 0.88 - 3.9, z * 0.88 - 8.4, 4) - 0.5) * 0.62;
  const rOct1 = 1.0 - Math.abs(fbm(x * 1.15 + 2.1, z * 1.15 - 4.6, 4) * 2.0 - 1.0);
  const rOct2 = 1.0 - Math.abs(fbm(x * 2.45 - 5.3, z * 2.45 + 3.2, 3) * 2.0 - 1.0);
  const ridgeTex = 0.62 + 0.42 * rOct1 * rOct1 + 0.24 * rOct2;

  // Smooth curved alpine amphitheater boundary sweeping SW (Hakone/Tanzawa) -> W (Chichibu) -> NW (Haruna) -> N (Nikko) -> NNE (Abukuma)
  const westWall = smoothRange(-1.82, -3.28, rx + rz * 0.14 - 0.34 * Math.sin(rz * 0.85));
  const swWall = smoothRange(2.38, 3.65, Math.hypot((rx + 0.95) * 0.98, (rz - 0.35) * 0.82)) * smoothRange(0.2, -1.6, rx) * smoothRange(-0.4, 2.2, rz);
  const nwCorner = smoothRange(2.55, 3.92, Math.hypot((rx + 0.35) * 0.92, (rz + 0.18) * 0.92)) * smoothRange(0.9, -1.8, rx) * smoothRange(0.5, -2.0, rz);
  const northWall = smoothRange(-2.98, -4.42, rz - rx * 0.10 + 0.28 * Math.cos(rx * 0.92)) * smoothRange(2.8, 0.2, rx);
  const nneWall = smoothRange(-3.12, -4.48, rz + (rx - 1.4) * 0.28) * smoothRange(0.4, 2.3, rx);

  let mtn = Math.max(westWall * 1.05, swWall * 1.04, nwCorner * 1.08, northWall * 1.02, nneWall * 0.90);
  // Subtle isolated Mt. Tsukuba & low Boso upland relief (kept below barrier cutoff)
  mtn = Math.max(mtn, Math.pow(clamp(1.0 - ellipseDist(rx, rz, 1.72, -1.96, 0.44, 0.38, 0.1)), 2.2) * 0.28);
  mtn = Math.max(mtn, Math.pow(clamp(1.0 - ellipseDist(rx, rz, 1.56, 2.52, 0.46, 0.54, 0.2)), 2.2) * 0.22);

  // Carve subtle plain river valleys so the inland light projection feels organic and cartographic
  const valley = smoothRange(0.2, 0.95, mtn) * (0.82 + 0.28 * fbm(x * 1.85 - 2.4, z * 1.85 + 6.1, 3));
  const elev = clamp(mtn * ridgeTex * valley * (1.0 - water * 0.96), 0, 1);

  // Crisp optical photophobic illumination stencil over bay/ocean water and surrounding mountain rim
  const mtnLight = smoothRange(0.24, 0.62, elev);
  const bayLight = smoothRange(0.36, 0.76, water);
  const barrier = clamp(Math.max(mtnLight * 1.0, bayLight * 0.94), 0, 1);

  return { elev, water, barrier, land };
}

// Exactly 36 oat flakes: index 0 = Tokyo, indices 1..35 = surrounding Greater Tokyo geographic positions
export const CITY_NODES = [
  // 0: Central inoculation hub
  { x: 0.04, z: 0.40, hub: 1.0, size: 1.32 }, // Tokyo
  // Inner metro collar (1..5)
  { x: -0.58, z: 0.30, hub: 0.72, size: 1.06 }, // Shinjuku / west core
  { x: -0.28, z: 0.98, hub: 0.68, size: 0.98 }, // Kawasaki / Shinagawa
  { x: -0.34, z: -0.30, hub: 0.66, size: 0.96 }, // Ikebukuro / Akabane
  { x: 0.38, z: -0.22, hub: 0.64, size: 0.95 }, // Kita-Senju / Ueno
  { x: 0.88, z: 0.34, hub: 0.68, size: 0.98 }, // Funabashi
  // South / Southwest / Shonan (6..11)
  { x: -0.70, z: 1.58, hub: 0.82, size: 1.14 }, // Yokohama
  { x: -0.48, z: 2.34, hub: 0.54, size: 0.90 }, // Yokosuka
  { x: -1.30, z: 1.98, hub: 0.60, size: 0.92 }, // Fujisawa / Kamakura
  { x: -1.96, z: 2.12, hub: 0.52, size: 0.88 }, // Hiratsuka
  { x: -1.72, z: 1.44, hub: 0.56, size: 0.90 }, // Atsugi
  { x: -1.24, z: 0.94, hub: 0.62, size: 0.96 }, // Machida
  // West / Tama (12..16)
  { x: -1.34, z: 0.24, hub: 0.64, size: 0.96 }, // Tachikawa
  { x: -2.04, z: 0.38, hub: 0.74, size: 1.05 }, // Hachioji
  { x: -2.42, z: -0.28, hub: 0.48, size: 0.85 }, // Ome
  { x: -1.28, z: -0.46, hub: 0.56, size: 0.90 }, // Tokorozawa
  { x: -1.90, z: -0.92, hub: 0.48, size: 0.86 }, // Hanno
  // Northwest / Saitama / Gunma (17..22)
  { x: -0.46, z: -1.06, hub: 0.80, size: 1.12 }, // Omiya / Saitama
  { x: -1.22, z: -1.16, hub: 0.60, size: 0.92 }, // Kawagoe
  { x: 0.24, z: -1.22, hub: 0.58, size: 0.90 }, // Kasukabe / Kuki
  { x: -1.42, z: -1.88, hub: 0.52, size: 0.88 }, // Higashimatsuyama
  { x: -1.26, z: -2.58, hub: 0.66, size: 0.98 }, // Kumagaya
  { x: -2.14, z: -3.02, hub: 0.62, size: 0.96 }, // Takasaki / Honjo
  // North / Tochigi (23..26)
  { x: -0.14, z: -2.08, hub: 0.58, size: 0.92 }, // Koga
  { x: 0.16, z: -2.84, hub: 0.60, size: 0.94 }, // Oyama
  { x: -0.66, z: -3.14, hub: 0.50, size: 0.86 }, // Tochigi / Sano
  { x: 0.28, z: -3.60, hub: 0.72, size: 1.06 }, // Utsunomiya
  // Northeast / Ibaraki (27..30)
  { x: 1.02, z: -0.46, hub: 0.68, size: 0.98 }, // Kashiwa
  { x: 1.32, z: -1.28, hub: 0.60, size: 0.94 }, // Tsukuba
  { x: 2.04, z: -1.42, hub: 0.58, size: 0.92 }, // Tsuchiura
  { x: 2.38, z: -2.58, hub: 0.72, size: 1.06 }, // Mito
  // East / Chiba / Boso (31..35)
  { x: 1.46, z: 0.66, hub: 0.78, size: 1.10 }, // Chiba
  { x: 2.36, z: 0.14, hub: 0.66, size: 0.98 }, // Narita
  { x: 3.44, z: 0.34, hub: 0.62, size: 0.96 }, // Choshi
  { x: 1.88, z: 1.62, hub: 0.56, size: 0.90 }, // Mobara
  { x: 1.04, z: 1.98, hub: 0.58, size: 0.92 }, // Kisarazu / Boso west
];

function computeGeodesicArrival(gridN) {
  const elevArr = new Float32Array(gridN * gridN);
  const waterArr = new Float32Array(gridN * gridN);
  const barArr = new Float32Array(gridN * gridN);
  const dist = new Float32Array(gridN * gridN).fill(1e9);
  const visited = new Uint8Array(gridN * gridN);

  const cellStep = (FIELD_EXTENT * 2) / (gridN - 1);
  for (let j = 0; j < gridN; j++) {
    const z = -FIELD_EXTENT + j * cellStep;
    for (let i = 0; i < gridN; i++) {
      const x = -FIELD_EXTENT + i * cellStep;
      const idx = j * gridN + i;
      const t = evalKantoTerrain(x, z);
      elevArr[idx] = t.elev;
      waterArr[idx] = t.water;
      barArr[idx] = t.barrier;
    }
  }

  // Binary min-heap Dijkstra starting from Tokyo (node 0)
  const heapIdx = new Int32Array(gridN * gridN * 4);
  const heapDist = new Float32Array(gridN * gridN * 4);
  let heapLen = 0;
  const push = (idx, d) => {
    let k = heapLen++;
    heapIdx[k] = idx;
    heapDist[k] = d;
    while (k > 0) {
      const p = (k - 1) >>> 1;
      if (heapDist[p] <= d) break;
      heapIdx[k] = heapIdx[p];
      heapDist[k] = heapDist[p];
      k = p;
    }
    heapIdx[k] = idx;
    heapDist[k] = d;
  };
  const pop = () => {
    const top = heapIdx[0];
    heapLen--;
    const li = heapIdx[heapLen];
    const ld = heapDist[heapLen];
    let k = 0;
    while (true) {
      let l = (k << 1) + 1;
      if (l >= heapLen) break;
      let r = l + 1;
      if (r < heapLen && heapDist[r] < heapDist[l]) l = r;
      if (ld <= heapDist[l]) break;
      heapIdx[k] = heapIdx[l];
      heapDist[k] = heapDist[l];
      k = l;
    }
    heapIdx[k] = li;
    heapDist[k] = ld;
    return top;
  };

  const si = Math.round(((CITY_NODES[0].x + FIELD_EXTENT) / (FIELD_EXTENT * 2)) * (gridN - 1));
  const sj = Math.round(((CITY_NODES[0].z + FIELD_EXTENT) / (FIELD_EXTENT * 2)) * (gridN - 1));
  const startIdx = sj * gridN + si;
  dist[startIdx] = 0;
  push(startIdx, 0);

  const dirs = [
    [-1, 0, 1],
    [1, 0, 1],
    [0, -1, 1],
    [0, 1, 1],
    [-1, -1, 1.4142],
    [1, -1, 1.4142],
    [-1, 1, 1.4142],
    [1, 1, 1.4142],
  ];

  while (heapLen > 0) {
    const cur = pop();
    if (visited[cur]) continue;
    visited[cur] = 1;
    const d0 = dist[cur];
    const cx = cur % gridN;
    const cz = (cur / gridN) | 0;
    const wx = -FIELD_EXTENT + cx * cellStep;
    const wz = -FIELD_EXTENT + cz * cellStep;
    if (wx * wx + wz * wz > AGAR_RADIUS * AGAR_RADIUS * 1.04) continue;

    for (let k = 0; k < 8; k++) {
      const nx = cx + dirs[k][0];
      const nz = cz + dirs[k][1];
      if (nx < 0 || nx >= gridN || nz < 0 || nz >= gridN) continue;
      const ni = nz * gridN + nx;
      if (visited[ni]) continue;
      const bar = barArr[ni];
      const wat = waterArr[ni];
      const px = -FIELD_EXTENT + nx * cellStep;
      const pz = -FIELD_EXTENT + nz * cellStep;
      const jitter = 0.84 + 0.34 * vnoise(px * 2.8 + 9.1, pz * 2.8 - 4.2);
      const speedCost = (1.0 + bar * bar * 7.8 + wat * wat * 26.0) * jitter;
      const nd = d0 + dirs[k][2] * cellStep * speedCost;
      if (nd < dist[ni]) {
        dist[ni] = nd;
        push(ni, nd);
      }
    }
  }

  // Normalize arrival relative to farthest city flake (~0.88 at outermost city)
  let maxCityDist = 1;
  for (const c of CITY_NODES) {
    const ci = clamp(Math.round(((c.x + FIELD_EXTENT) / (FIELD_EXTENT * 2)) * (gridN - 1)), 0, gridN - 1);
    const cj = clamp(Math.round(((c.z + FIELD_EXTENT) / (FIELD_EXTENT * 2)) * (gridN - 1)), 0, gridN - 1);
    maxCityDist = Math.max(maxCityDist, dist[cj * gridN + ci]);
  }
  const invNorm = 0.84 / maxCityDist;

  const arrival = new Float32Array(gridN * gridN);
  const terrainBytes = new Uint8Array(gridN * gridN * 4);
  for (let i = 0; i < gridN * gridN; i++) {
    const a = clamp(dist[i] * invNorm, 0, 1);
    arrival[i] = a;
    const o = i * 4;
    terrainBytes[o] = Math.round(clamp(elevArr[i], 0, 1) * 255);
    terrainBytes[o + 1] = Math.round(clamp(waterArr[i], 0, 1) * 255);
    terrainBytes[o + 2] = Math.round(clamp(barArr[i], 0, 1) * 255);
    terrainBytes[o + 3] = Math.round(a * 255);
  }

  const sampleArrival = (x, z) => {
    const u = clamp((x + FIELD_EXTENT) / (FIELD_EXTENT * 2), 0, 1) * (gridN - 1);
    const v = clamp((z + FIELD_EXTENT) / (FIELD_EXTENT * 2), 0, 1) * (gridN - 1);
    const i0 = Math.min(gridN - 2, Math.floor(u));
    const j0 = Math.min(gridN - 2, Math.floor(v));
    const fx = u - i0;
    const fz = v - j0;
    const a = arrival[j0 * gridN + i0];
    const b = arrival[j0 * gridN + i0 + 1];
    const c = arrival[(j0 + 1) * gridN + i0];
    const d = arrival[(j0 + 1) * gridN + i0 + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };

  return { terrainBytes, gridN, sampleArrival };
}

function solveKirchhoffCG(n, adj, cond, lenEff, src, sink, pOut, maxIter = 58) {
  const b = new Float64Array(n);
  const r = new Float64Array(n);
  const d = new Float64Array(n);
  const ad = new Float64Array(n);
  pOut.fill(0);
  b[src] = 1.0;
  b[sink] = -1.0;

  // Ground sink node tightly via Tikhonov anchor so Laplacian is strictly SPD
  const anchor = 1e-4;
  for (let i = 0; i < n; i++) {
    r[i] = b[i];
    d[i] = r[i];
  }
  let rsOld = 0;
  for (let i = 0; i < n; i++) rsOld += r[i] * r[i];

  for (let it = 0; it < maxIter && rsOld > 1e-11; it++) {
    for (let i = 0; i < n; i++) {
      let sum = (i === sink ? 1.0 : anchor) * d[i];
      const pi = d[i];
      const list = adj[i];
      for (let k = 0; k < list.length; k += 2) {
        const nb = list[k];
        const ei = list[k + 1];
        const g = cond[ei] / lenEff[ei];
        sum += g * (pi - d[nb]);
      }
      ad[i] = sum;
    }
    let denom = 0;
    for (let i = 0; i < n; i++) denom += d[i] * ad[i];
    if (denom <= 1e-18) break;
    const alpha = rsOld / denom;
    let rsNew = 0;
    for (let i = 0; i < n; i++) {
      pOut[i] += alpha * d[i];
      r[i] -= alpha * ad[i];
      rsNew += r[i] * r[i];
    }
    const beta = rsNew / rsOld;
    for (let i = 0; i < n; i++) {
      d[i] = r[i] + beta * d[i];
    }
    rsOld = rsNew;
  }
}

function buildCurvedPolyline(a, b, seed, steps = 10) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1e-4;
  const nx = -dz / len;
  const nz = dx / len;
  const ph1 = seed * 17.31;
  const ph2 = seed * 43.87 + 1.9;
  const amp1 = Math.min(0.20, len * 0.16) * (h2(Math.floor(seed * 97), 13) * 2 - 1);
  const amp2 = Math.min(0.08, len * 0.075) * (h2(Math.floor(seed * 193), 29) * 2 - 1);

  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const env = Math.sin(u * Math.PI);
    let px = a.x + dx * u + nx * env * (amp1 * Math.sin(u * Math.PI + ph1 * 0.12) + amp2 * Math.sin(u * Math.PI * 2.0 + ph2));
    let pz = a.z + dz * u + nz * env * (amp1 * Math.sin(u * Math.PI + ph1 * 0.12) + amp2 * Math.sin(u * Math.PI * 2.0 + ph2));
    // Gently repel interior polyline samples downhill away from open bay water
    if (i > 0 && i < steps) {
      const eps = 0.08;
      const t0 = evalKantoTerrain(px, pz);
      if (t0.barrier > 0.16) {
        const gx = evalKantoTerrain(px + eps, pz).barrier - evalKantoTerrain(px - eps, pz).barrier;
        const gz = evalKantoTerrain(px, pz + eps).barrier - evalKantoTerrain(px, pz - eps).barrier;
        const gl = Math.hypot(gx, gz);
        if (gl > 1e-4) {
          const push = env * t0.barrier * 0.11;
          px -= (gx / gl) * push;
          pz -= (gz / gl) * push;
        }
      }
    }
    pts.push([px, pz]);
  }
  return pts;
}

function rasterizeFootprint(size, edges, capillaries, cities) {
  const buf = new Float32Array(size * size * 4);
  const toGrid = (v) => ((v + FIELD_EXTENT) / (FIELD_EXTENT * 2)) * (size - 1);
  const pxPerUnit = (size - 1) / (FIELD_EXTENT * 2);

  const splatSeg = (x0, z0, x1, z1, rad, chR, chG, chB) => {
    const gx0 = toGrid(x0);
    const gz0 = toGrid(z0);
    const gx1 = toGrid(x1);
    const gz1 = toGrid(z1);
    const gr = Math.max(1.2, rad * pxPerUnit);
    const pad = Math.ceil(gr) + 1;
    const minX = Math.max(0, Math.floor(Math.min(gx0, gx1)) - pad);
    const maxX = Math.min(size - 1, Math.ceil(Math.max(gx0, gx1)) + pad);
    const minZ = Math.max(0, Math.floor(Math.min(gz0, gz1)) - pad);
    const maxZ = Math.min(size - 1, Math.ceil(Math.max(gz0, gz1)) + pad);
    const vx = gx1 - gx0;
    const vz = gz1 - gz0;
    const vv = vx * vx + vz * vz || 1e-6;
    const invR = 1 / gr;

    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const t = clamp(((x - gx0) * vx + (z - gz0) * vz) / vv, 0, 1);
        const dx = x - (gx0 + vx * t);
        const dz = z - (gz0 + vz * t);
        const d = Math.hypot(dx, dz) * invR;
        if (d >= 1) continue;
        const w = (1 - d * d);
        const fall = w * w;
        const o = (z * size + x) * 4;
        if (chR > 0) buf[o] = Math.max(buf[o], fall * chR);
        if (chG > 0) buf[o + 1] = Math.max(buf[o + 1], fall * chG);
        if (chB > 0) buf[o + 2] = Math.max(buf[o + 2], fall * chB);
      }
    }
  };

  for (const e of edges) {
    const pts = e.pts;
    // Razor-crisp thread widths for authentic gossamer retracted extracellular slime sheath traces
    const rExp = 0.024 + e.dExplore * 0.028;
    const rFin = e.dFinal > 0.06 ? 0.075 + Math.pow(e.dFinal, 0.85) * 0.17 : 0;
    const chR = 0.48 + e.dExplore * 0.52;
    const chG = e.dFinal > 0.06 ? clamp(0.16 + e.dFinal * 0.72, 0, 1) : 0;
    const chB = clamp(e.dMid * 0.88, 0, 1);
    for (let i = 0; i < pts.length - 1; i++) {
      splatSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rExp, chR, 0, chB);
      if (rFin > 0) {
        splatSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], rFin, 0, chG, 0);
      }
    }
  }

  for (const c of capillaries) {
    const pts = c.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      splatSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.026, 0.68, 0, 0.16);
    }
  }

  // Oat collar glow aura in alpha channel
  for (const city of cities) {
    const gx = toGrid(city.x);
    const gz = toGrid(city.z);
    const gr = (0.34 * city.size) * pxPerUnit;
    const pad = Math.ceil(gr) + 1;
    const minX = Math.max(0, Math.floor(gx) - pad);
    const maxX = Math.min(size - 1, Math.ceil(gx) + pad);
    const minZ = Math.max(0, Math.floor(gz) - pad);
    const maxZ = Math.min(size - 1, Math.ceil(gz) + pad);
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - gx, z - gz) / gr;
        if (d >= 1) continue;
        const w = Math.pow(1 - d * d, 1.8);
        const o = (z * size + x) * 4 + 3;
        buf[o] = Math.max(buf[o], w * (0.72 + city.hub * 0.28));
      }
    }
  }

  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.round(clamp(buf[i], 0, 1) * 255);
  }
  return out;
}

export function buildPhysarumTokyo(seed = 2010) {
  const rng = seededRandom(seed);
  const { terrainBytes, gridN, sampleArrival } = computeGeodesicArrival(256);

  const nodes = CITY_NODES.map((c, idx) => ({
    id: idx,
    x: c.x,
    z: c.z,
    isCity: true,
    hub: c.hub,
    size: c.size,
    rot: rng() * Math.PI * 2,
    tiltX: (rng() - 0.5) * 0.12,
    tiltZ: (rng() - 0.5) * 0.12,
    arrival: idx === 0 ? 0.0 : sampleArrival(c.x, c.z),
    maxExplore: 0.45,
    maxMid: 0.35,
    maxFinal: 0.40,
  }));

  // Scatter Poisson-disk organic Steiner relay nodes across habitable Kanto plain & soft foothills
  const targetRelays = 162;
  let attempts = 0;
  while (nodes.length < CITY_NODES.length + targetRelays && attempts < 6000) {
    attempts++;
    const ang = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 4.62;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const ter = evalKantoTerrain(x, z);
    if (ter.water > 0.30) continue;
    // Allow sparser stray exploratory foothold nodes on illuminated lower mountain slopes
    if (ter.barrier > 0.36 && rng() > 0.28) continue;
    if (ter.barrier > 0.68) continue;
    const minSep = ter.barrier > 0.28 ? 0.48 : 0.39;
    let ok = true;
    for (let i = 0; i < nodes.length; i++) {
      const dx = nodes[i].x - x;
      const dz = nodes[i].z - z;
      if (dx * dx + dz * dz < minSep * minSep) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    nodes.push({
      id: nodes.length,
      x,
      z,
      isCity: false,
      hub: 0,
      size: 0,
      arrival: sampleArrival(x, z),
      barrier: ter.barrier,
      maxExplore: 0,
      maxMid: 0,
      maxFinal: 0,
    });
  }

  // Restricted Gabriel proximity graph (naturally planar, organic irregular polygons)
  const edges = [];
  const adj = Array.from({ length: nodes.length }, () => []);
  const maxEdgeLen = 1.28;

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > maxEdgeLen * maxEdgeLen) continue;
      const len = Math.sqrt(d2);
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const rad2 = d2 * 0.25 * 1.12; // slightly tighter than pure Gabriel -> rich realistic triangles

      let blocked = false;
      for (let k = 0; k < nodes.length; k++) {
        if (k === i || k === j) continue;
        const kx = nodes[k].x - mx;
        const kz = nodes[k].z - mz;
        if (kx * kx + kz * kz < rad2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Sample terrain barrier & disallow straight crossings across deep Tokyo Bay / ocean
      let maxWater = 0;
      let avgBarrier = 0;
      const samples = 5;
      for (let s = 1; s < samples; s++) {
        const u = s / samples;
        const t = evalKantoTerrain(a.x + dx * u, a.z + dz * u);
        if (t.water > maxWater) maxWater = t.water;
        avgBarrier += t.barrier;
      }
      avgBarrier /= samples - 1;
      if (maxWater > 0.42) continue;

      const ei = edges.length;
      const uNode = a.arrival <= b.arrival ? i : j;
      const vNode = a.arrival <= b.arrival ? j : i;
      const pts = buildCurvedPolyline(nodes[uNode], nodes[vNode], (ei + 1) * 0.137 + rng(), 9);
      const lenEff = len * (1.0 + avgBarrier * avgBarrier * 6.5 + maxWater * 12.0);
      edges.push({
        id: ei,
        u: uNode,
        v: vNode,
        len,
        lenEff,
        barrier: avgBarrier,
        arrivalA: nodes[uNode].arrival,
        arrivalB: nodes[vNode].arrival,
        pts,
        mid: pts[Math.floor(pts.length / 2)],
        dExplore: clamp((0.46 + rng() * 0.52) * (1.0 - avgBarrier * 0.55), 0.16, 1.0),
        dMid: 0,
        dFinal: 0,
        flowMag: 0,
        isOuterStray: avgBarrier > 0.34,
      });
      adj[uNode].push(vNode, ei);
      adj[vNode].push(uNode, ei);
    }
  }

  // Exact Tero-Nakagaki (2010) conductance feedback iteration: dD/dt = Q^mu / (1 + Q^mu) - r * D
  const nEdges = edges.length;
  const cond = new Float64Array(nEdges);
  const lenEff = new Float64Array(nEdges);
  const fluxAcc = new Float64Array(nEdges);
  const pBuf = new Float64Array(nodes.length);

  for (let e = 0; e < nEdges; e++) {
    cond[e] = 0.56 + rng() * 0.24;
    lenEff[e] = edges[e].lenEff;
  }

  // Curated demand pairs: strong Tokyo radial gravity + natural orbital ring corridors between cities
  const demandPairs = [];
  for (let c = 1; c < CITY_NODES.length; c++) {
    demandPairs.push([0, c, 0.72 + CITY_NODES[c].hub * 0.85]);
  }
  const orbitalRings = [
    // Inner Yamanote / metro ring
    [1, 2, 1.15], [2, 6, 0.95], [1, 3, 1.15], [3, 4, 1.15], [4, 5, 1.05], [5, 31, 0.92],
    // Middle Musashino / Ken-O orbital loops
    [6, 8, 0.88], [8, 9, 0.82], [9, 10, 0.80], [10, 11, 0.86], [11, 12, 0.88], [11, 13, 0.82],
    [12, 13, 0.88], [13, 14, 0.72], [13, 15, 0.76], [15, 16, 0.70], [15, 18, 0.84], [18, 17, 0.96],
    [17, 19, 0.92], [19, 27, 0.94], [27, 5, 0.96], [27, 31, 0.82], [27, 28, 0.84], [28, 29, 0.78],
    [29, 30, 0.88], [29, 32, 0.72], [31, 32, 0.90], [32, 33, 0.98], [31, 34, 0.86], [34, 35, 0.90],
    [31, 35, 0.84], [6, 7, 0.94], [7, 8, 0.64],
    // Outer north Kanto cross-corridors
    [18, 20, 0.80], [20, 21, 0.84], [21, 22, 0.98], [21, 25, 0.76], [25, 26, 0.82],
    [25, 24, 0.74], [24, 26, 0.94], [23, 24, 0.86], [19, 23, 0.82], [23, 28, 0.68], [26, 30, 0.76],
    [16, 20, 0.62], [12, 17, 0.70], [1, 12, 0.84], [6, 11, 0.80], [3, 17, 0.88], [4, 27, 0.88],
    [5, 32, 0.72],
  ];
  for (const p of orbitalRings) demandPairs.push(p);

  const mu = 1.72;
  const decayR = 0.51;
  const stepDt = 0.24;
  const totalSteps = 68;

  for (let step = 0; step < totalSteps; step++) {
    fluxAcc.fill(0);
    let totalWeight = 0;
    for (let k = 0; k < demandPairs.length; k++) {
      const [src, sink, weight] = demandPairs[k];
      solveKirchhoffCG(nodes.length, adj, cond, lenEff, src, sink, pBuf, 44);
      totalWeight += weight;
      for (let e = 0; e < nEdges; e++) {
        const edge = edges[e];
        const q = (cond[e] / lenEff[e]) * Math.abs(pBuf[edge.u] - pBuf[edge.v]);
        fluxAcc[e] += q * weight;
      }
    }
    const fluxScale = 24.5 / Math.max(1, totalWeight);
    for (let e = 0; e < nEdges; e++) {
      const q = fluxAcc[e] * fluxScale;
      const qm = Math.pow(q, mu);
      const fQ = qm / (1.0 + qm);
      const nextD = cond[e] + stepDt * (fQ - decayR * cond[e]);
      cond[e] = nextD < 0.002 ? 0.001 : Math.min(2.6, nextD);
    }

    if (step === 15) {
      let maxD = 0.01;
      for (let e = 0; e < nEdges; e++) if (cond[e] > maxD) maxD = cond[e];
      for (let e = 0; e < nEdges; e++) {
        const nm = cond[e] / maxD;
        edges[e].dMid = nm < 0.06 ? 0 : clamp(Math.pow(nm, 0.96), 0, 1);
      }
    }
  }

  let maxFinal = 0.01;
  for (let e = 0; e < nEdges; e++) if (cond[e] > maxFinal) maxFinal = cond[e];
  const rawNorm = new Float32Array(nEdges);
  for (let e = 0; e < nEdges; e++) {
    rawNorm[e] = cond[e] / maxFinal;
    // Strong biological artery hierarchy: bold Tokyo radial trunks + delicate secondary backup loops; ~70% pruned clean
    const n = rawNorm[e];
    edges[e].dFinal = n < 0.145 ? 0 : clamp(0.14 + Math.pow((n - 0.145) / 0.855, 1.18) * 1.12, 0, 1.26);
    edges[e].flowMag = clamp(n, 0, 1);
  }

  // Ensure every one of the 36 oat flakes stays linked to Tokyo along its highest-conductance solved path
  const markReachable = () => {
    const seen = new Uint8Array(nodes.length);
    const stack = [0];
    seen[0] = 1;
    while (stack.length) {
      const u = stack.pop();
      const list = adj[u];
      for (let k = 0; k < list.length; k += 2) {
        const v = list[k];
        const ei = list[k + 1];
        if (!seen[v] && edges[ei].dFinal > 0.05) {
          seen[v] = 1;
          stack.push(v);
        }
      }
    }
    return seen;
  };

  let reachable = markReachable();
  for (let c = 1; c < CITY_NODES.length; c++) {
    if (reachable[c]) continue;
    // Shortest resistive recovery bridge into the connected Tokyo component
    const best = new Float64Array(nodes.length).fill(1e9);
    const prevNode = new Int32Array(nodes.length).fill(-1);
    const prevEdge = new Int32Array(nodes.length).fill(-1);
    const used = new Uint8Array(nodes.length);
    best[c] = 0;
    let targetHit = -1;
    for (let it = 0; it < nodes.length; it++) {
      let u = -1;
      let bd = 1e9;
      for (let i = 0; i < nodes.length; i++) {
        if (!used[i] && best[i] < bd) {
          bd = best[i];
          u = i;
        }
      }
      if (u < 0) break;
      used[u] = 1;
      if (reachable[u]) {
        targetHit = u;
        break;
      }
      const list = adj[u];
      for (let k = 0; k < list.length; k += 2) {
        const v = list[k];
        const ei = list[k + 1];
        const w = edges[ei].lenEff / (rawNorm[ei] + 0.035);
        if (bd + w < best[v]) {
          best[v] = bd + w;
          prevNode[v] = u;
          prevEdge[v] = ei;
        }
      }
    }
    let cur = targetHit;
    while (cur >= 0 && cur !== c) {
      const ei = prevEdge[cur];
      if (ei >= 0) {
        edges[ei].dFinal = Math.max(edges[ei].dFinal, 0.24 + rawNorm[ei] * 0.45);
        edges[ei].flowMag = Math.max(edges[ei].flowMag, 0.22);
      }
      cur = prevNode[cur];
    }
    reachable = markReachable();
  }

  // Strip any tiny disconnected orphan mountain fragments and dangling non-city dead-end stubs
  for (let e = 0; e < nEdges; e++) {
    if (!reachable[edges[e].u] || !reachable[edges[e].v]) {
      edges[e].dFinal = 0;
    }
  }
  for (let pass = 0; pass < 4; pass++) {
    const deg = new Int32Array(nodes.length);
    for (let e = 0; e < nEdges; e++) {
      if (edges[e].dFinal > 0.05) {
        deg[edges[e].u]++;
        deg[edges[e].v]++;
      }
    }
    for (let e = 0; e < nEdges; e++) {
      if (edges[e].dFinal <= 0.05) continue;
      const u = edges[e].u;
      const v = edges[e].v;
      if ((!nodes[u].isCity && deg[u] <= 1) || (!nodes[v].isCity && deg[v] <= 1)) {
        edges[e].dFinal = 0;
      }
    }
  }

  for (let e = 0; e < nEdges; e++) {
    const a = nodes[edges[e].u];
    const b = nodes[edges[e].v];
    a.maxExplore = Math.max(a.maxExplore, edges[e].dExplore);
    b.maxExplore = Math.max(b.maxExplore, edges[e].dExplore);
    a.maxMid = Math.max(a.maxMid, edges[e].dMid);
    b.maxMid = Math.max(b.maxMid, edges[e].dMid);
    a.maxFinal = Math.max(a.maxFinal, edges[e].dFinal);
    b.maxFinal = Math.max(b.maxFinal, edges[e].dFinal);
  }

  // Generate delicate bifurcating exploratory anterior hyphae branching outward during B1 expansion
  const capillaries = [];
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const branches = e.barrier < 0.25 ? 2 : 1;
    for (let b = 0; b < branches; b++) {
      if (rng() > 0.68) continue;
      const pick = 2 + Math.floor(rng() * (e.pts.length - 4));
      const root = e.pts[pick];
      const next = e.pts[pick + 1];
      const tx = next[0] - root[0];
      const tz = next[1] - root[1];
      const baseAng = Math.atan2(tz, tx) + (rng() < 0.5 ? 1 : -1) * (0.48 + rng() * 0.62);
      const totalLen = 0.20 + rng() * 0.34;
      const pts = [[root[0], root[1]]];
      let cx = root[0];
      let cz = root[1];
      let ang = baseAng;
      for (let s = 1; s <= 5; s++) {
        ang += (rng() - 0.5) * 0.55;
        cx += Math.cos(ang) * (totalLen / 5);
        cz += Math.sin(ang) * (totalLen / 5);
        if (Math.hypot(cx, cz) > AGAR_RADIUS - 0.24) break;
        const ter = evalKantoTerrain(cx, cz);
        if (ter.water > 0.44 || ter.barrier > 0.72) break;
        pts.push([cx, cz]);
      }
      if (pts.length < 3) continue;
      const arrA = sampleArrival(pts[0][0], pts[0][1]);
      const arrB = Math.min(1.0, arrA + 0.07 + rng() * 0.06);
      capillaries.push({
        parentEdge: i,
        pts,
        arrivalA: arrA,
        arrivalB: arrB,
        width: 0.26 + rng() * 0.34,
        // Retain whisper-short stub dendrites on the boldest arteries for authentic organic fuzz
        stubKeep: e.dFinal > 0.52 && rng() < 0.30 ? 0.14 : 0.0,
      });
    }
  }

  // Second fine marginal fan ring directly radiating around Tokyo (rich hero macro detail in Beat 0!)
  const tokyo = nodes[0];
  for (let i = 0; i < 34; i++) {
    const baseAng = (i / 34) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const totalLen = 0.30 + rng() * 0.42;
    const pts = [[tokyo.x + Math.cos(baseAng) * 0.08, tokyo.z + Math.sin(baseAng) * 0.08]];
    let cx = pts[0][0];
    let cz = pts[0][1];
    let ang = baseAng;
    for (let s = 1; s <= 6; s++) {
      ang += (rng() - 0.5) * 0.46;
      cx += Math.cos(ang) * (totalLen / 6);
      cz += Math.sin(ang) * (totalLen / 6);
      const ter = evalKantoTerrain(cx, cz);
      if (ter.water > 0.40) break;
      pts.push([cx, cz]);
    }
    if (pts.length >= 3) {
      capillaries.push({
        parentEdge: -1,
        pts,
        arrivalA: 0.0,
        arrivalB: 0.055 + rng() * 0.045,
        width: 0.32 + rng() * 0.36,
        stubKeep: rng() < 0.38 ? 0.24 : 0.0,
      });
    }
  }

  const networkBytes = rasterizeFootprint(512, edges, capillaries, CITY_NODES);

  // Fast interactive single-link cut rerouting using the settled conductance state
  const activeCond = new Float64Array(nEdges);
  const boostOut = new Float32Array(nEdges);
  for (let e = 0; e < nEdges; e++) {
    activeCond[e] = Math.max(0.0005, edges[e].dFinal);
  }

  function solveLinkCut(cutEdgeIdx) {
    boostOut.fill(0);
    if (cutEdgeIdx < 0 || cutEdgeIdx >= nEdges) {
      return { reroutedCount: 0, connected: true, boost: boostOut };
    }
    const target = edges[cutEdgeIdx];
    const saved = activeCond[cutEdgeIdx];
    activeCond[cutEdgeIdx] = 1e-6;
    solveKirchhoffCG(nodes.length, adj, activeCond, lenEff, target.u, target.v, pBuf, 72);
    activeCond[cutEdgeIdx] = saved;

    let maxQ = 1e-5;
    const qTmp = new Float32Array(nEdges);
    for (let e = 0; e < nEdges; e++) {
      if (e === cutEdgeIdx || edges[e].dFinal < 0.08) continue;
      const edge = edges[e];
      const q = (activeCond[e] / lenEff[e]) * Math.abs(pBuf[edge.u] - pBuf[edge.v]);
      qTmp[e] = q;
      if (q > maxQ) maxQ = q;
    }
    let reroutedCount = 0;
    for (let e = 0; e < nEdges; e++) {
      const b = clamp(qTmp[e] / maxQ, 0, 1);
      boostOut[e] = b > 0.12 ? Math.pow(b, 0.72) : 0;
      if (boostOut[e] > 0.28) reroutedCount++;
    }
    return { reroutedCount, connected: reroutedCount >= 2, boost: boostOut };
  }

  function pickActiveEdge(wx, wz, maxDist = 0.36) {
    let best = -1;
    let bestD = maxDist;
    for (let e = 0; e < nEdges; e++) {
      const edge = edges[e];
      if (edge.dFinal < 0.22) continue;
      const pts = edge.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const vx = bx - ax;
        const vz = bz - az;
        const t = clamp(((wx - ax) * vx + (wz - az) * vz) / (vx * vx + vz * vz || 1e-6), 0, 1);
        const d = Math.hypot(wx - (ax + vx * t), wz - (az + vz * t));
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
    }
    return best;
  }

  return {
    nodes,
    cities: nodes.slice(0, CITY_NODES.length),
    edges,
    capillaries,
    terrainBytes,
    terrainSize: gridN,
    networkBytes,
    networkSize: 512,
    solveLinkCut,
    pickActiveEdge,
    sampleArrival,
  };
}
