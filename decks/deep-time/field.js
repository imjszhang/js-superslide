/**
 * Shared deterministic volcanic caldera heightfield sampled identically by:
 * - `s02-strata.js`: 3,200 extruded chamfer-capped hexagonal basalt columns
 * - `s03-fold.js`: engraved topographic isolines printed onto the curved cotton-rag folio
 */

function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x, z) {
  let s = 0;
  let a = 0.5;
  let px = x;
  let pz = z;
  for (let i = 0; i < 4; i++) {
    s += a * smoothNoise(px, pz);
    const nx = px * 0.8 + pz * 0.6;
    const nz = -px * 0.6 + pz * 0.8;
    px = nx * 2.04 + 13.7;
    pz = nz * 2.04 + 29.3;
    a *= 0.5;
  }
  return s;
}

export function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate continuous elevation in world meters across x in [-56, 56], z in [-96, 24].
 * Values <= 0 lie beneath the mirror caldera waterline.
 */
export function calderaHeight(x, z) {
  const curve = Math.sin(z * 0.044 + 0.35) * 4.8 + Math.cos(z * 0.021) * 1.6;
  const dx = x - curve;
  const distC = Math.abs(dx);
  // Wide mirror opening in foreground, dramatic narrowing through mid-canyon gate, breathing again toward horizon
  const neck = 1.0 - 0.30 * Math.exp(-Math.pow((z + 30) / 18, 2));
  const flare = smoothstep(-56, -86, z) * 5.6;
  const bankW = (6.6 + smoothstep(-8, 18, z) * 3.8) * neck + flare;

  const wallT = smoothstep(bankW, bankW + 17.0, distC);
  const steep = Math.pow(wallT, 1.15);
  const nMacro = fbm2(x * 0.058 + 2.1, z * 0.058 - 1.4);
  const nWarp = (fbm2(x * 0.14 + 7.4, z * 0.14 - 5.1) - 0.5) * 4.4;
  const nRidge = 1.0 - Math.abs(fbm2(x * 0.115 - 4.3, z * 0.115 + 6.2) * 2.0 - 1.0);
  // Subtle dramatic asymmetry: soaring cathedral wall on right, lower layered escarpment left for open upper-left sky
  const asym = dx > 0 ? 1.28 : 0.78;
  let h = -1.2 + steep * (10.8 + nMacro * 14.5 + nRidge * nRidge * 8.4) * asym;

  // Low stepped foreground basalt shelf entering lower-left to anchor scale without obstructing sky
  const shelfDist = Math.hypot((x + 12.6 + nWarp * 0.55) * 0.72, (z - 5.4 - nWarp * 0.4) * 0.92);
  const shelf = Math.max(0, 1.0 - shelfDist / 8.6);
  h = Math.max(h, -0.6 + Math.pow(shelf, 1.32) * (3.6 + nMacro * 1.9));

  // Heroic faceted volcanic sentinel sea-stack jutting asymmetrically right of the mirror channel
  const sentDist = Math.hypot((x - 5.9 + nWarp * 0.62) * 0.96, (z + 23.0 - nWarp * 0.52) * 1.24);
  const sentinel = Math.max(0, 1.0 - sentDist / 5.4);
  if (sentinel > 0) {
    h = Math.max(h, -0.4 + Math.pow(sentinel, 0.76) * (13.2 + nRidge * 4.6));
  }

  // Secondary organically fractured jagged headland on left mid-canyon (no circular oval contour artifacts)
  const spurDist = Math.hypot((x + 10.4 + nWarp * 0.95) * 0.72, (z + 41.0 + nWarp * 0.78) * 1.15);
  const spur = Math.max(0, 1.0 - spurDist / 8.8);
  if (spur > 0) {
    h = Math.max(h, -0.4 + Math.pow(spur, 0.88) * (13.4 + nMacro * 5.2 + nRidge * 3.0));
  }

  // Crisp terraced volcanic cooling strata steps
  if (h > 0.1) {
    const stepH = 1.35;
    const band = h / stepH;
    const fl = Math.floor(band);
    const fr = band - fl;
    h = (fl + smoothstep(0.18, 0.82, fr) * 0.72 + fr * 0.28) * stepH;
  }

  // Taper slightly right at extreme camera margin so foreground sightline stays unobstructed
  const nearCut = smoothstep(20.5, 11.5, z);
  return h * nearCut - (1 - nearCut) * 2.0;
}
