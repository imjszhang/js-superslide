/**
 * Style-neutral geometry batching, high-density GPU instancing, and parametric surface builders.
 * Lets scenes emit thousands of shaded, shadowed instances or detailed composite silhouettes
 * in single draw calls instead of stacking sparse loose Three.js primitives.
 */

import * as THREE from "three";

/**
 * Merge multiple BufferGeometries into a single indexed/non-indexed BufferGeometry sharing
 * `position`, `normal`, `uv`, and optional extra float attributes common to all inputs.
 * Each entry may be a `THREE.BufferGeometry` or `{ geo, matrix }`.
 */
export function mergeGeometries(entries, { disposeInputs = false } = {}) {
  const list = entries
    .filter(Boolean)
    .map((item) => {
      const raw = item.isBufferGeometry ? item : item.geo;
      const g = raw.index ? raw.toNonIndexed() : raw.clone();
      if (item.matrix) g.applyMatrix4(item.matrix);
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      const count = g.getAttribute("position").count;
      if (!g.getAttribute("uv")) {
        g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      return { g, raw, count };
    });

  if (!list.length) {
    throw new Error("mergeGeometries requires at least one BufferGeometry.");
  }

  // Intersect attribute names across all geometries (position/normal/uv guaranteed present)
  const attrNames = Object.keys(list[0].g.attributes).filter((name) =>
    list.every(({ g }) => g.getAttribute(name) && g.getAttribute(name).itemSize === list[0].g.getAttribute(name).itemSize)
  );
  const totalVerts = list.reduce((sum, item) => sum + item.count, 0);
  const out = new THREE.BufferGeometry();

  for (const name of attrNames) {
    const itemSize = list[0].g.getAttribute(name).itemSize;
    const merged = new Float32Array(totalVerts * itemSize);
    let offset = 0;
    for (const { g, count } of list) {
      const attr = g.getAttribute(name);
      const len = count * itemSize;
      if (attr.array.length === len && !attr.isInterleavedBufferAttribute) {
        merged.set(attr.array, offset);
      } else {
        for (let i = 0; i < count; i++) {
          for (let k = 0; k < itemSize; k++) {
            merged[offset + i * itemSize + k] = attr.array[i * itemSize + k];
          }
        }
      }
      offset += len;
    }
    out.setAttribute(name, new THREE.BufferAttribute(merged, itemSize));
  }

  for (const { g, raw } of list) {
    g.dispose();
    if (disposeInputs && raw !== g) raw.dispose();
  }
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Declarative GPU instanced field builder with optional per-instance `vec4` attributes
 * (`aInstA`, `aInstB`, ...). Clones the base geometry so instanced attributes never leak.
 */
export function createInstancedField(
  baseGeo,
  material,
  count,
  populate,
  { extraAttrs = { aInstA: 4 }, frustumCulled = false, castShadow = true, receiveShadow = true } = {}
) {
  const n = Math.max(0, Math.floor(count));
  if (
    n > 1 &&
    material?.isRawShaderMaterial &&
    typeof material.vertexShader === "string" &&
    !/\binstanceMatrix\b/.test(material.vertexShader)
  ) {
    console.warn(
      "[superslide] createInstancedField(): RawShaderMaterial vertexShader lacks `instanceMatrix` — pass `{ instanced: true }` to `stage.material()` or every instance will render stacked at the origin."
    );
  }
  const geo = baseGeo.clone();
  const arrays = {};
  for (const [name, size] of Object.entries(extraAttrs || {})) {
    arrays[name] = new Float32Array(n * size);
  }

  const mesh = new THREE.InstancedMesh(geo, material, n);
  mesh.frustumCulled = frustumCulled;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;

  const dummy = new THREE.Object3D();
  const api = {
    dummy,
    pos(x, y, z) {
      dummy.position.set(x, y, z);
      return api;
    },
    rot(x, y, z, order = "XYZ") {
      dummy.rotation.set(x, y, z, order);
      return api;
    },
    scale(x, y = x, z = x) {
      dummy.scale.set(x, y, z);
      return api;
    },
    attr(name, idx, ...vals) {
      const buf = arrays[name];
      if (!buf) return api;
      const size = extraAttrs[name];
      const base = idx * size;
      for (let k = 0; k < size; k++) buf[base + k] = vals[k] ?? 0;
      return api;
    },
    commit(idx) {
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    },
  };

  let active = n;
  if (typeof populate === "function") {
    let cursor = 0;
    for (let i = 0; i < n; i++) {
      dummy.position.set(0, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      const keep = populate(i, cursor, api);
      if (keep === false) continue;
      dummy.updateMatrix();
      mesh.setMatrixAt(cursor, dummy.matrix);
      cursor++;
    }
    active = cursor;
  }

  mesh.count = active;
  mesh.instanceMatrix.needsUpdate = true;
  for (const [name, size] of Object.entries(extraAttrs || {})) {
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(arrays[name], size));
  }
  return mesh;
}

/**
 * Build a subdivided horizontal or parametric surface mesh `(u, v) in [0, 1]^2 -> [x, y, z]`
 * with automatically computed smooth vertex normals.
 */
export function createParametricSurface(
  segU,
  segV,
  evalPoint,
  { flipWinding = false, wrapU = false, wrapV = false } = {}
) {
  const cols = Math.max(1, Math.floor(segU));
  const rows = Math.max(1, Math.floor(segV));
  const vCount = (cols + 1) * (rows + 1);
  const pos = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  let pOff = 0;
  let uOff = 0;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const pt = evalPoint(u, v);
      pos[pOff++] = pt[0];
      pos[pOff++] = pt[1];
      pos[pOff++] = pt[2];
      uv[uOff++] = u;
      uv[uOff++] = v;
    }
  }
  const indices = new (vCount > 65535 ? Uint32Array : Uint16Array)(cols * rows * 6);
  let k = 0;
  const stride = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (flipWinding) {
        indices[k++] = a;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = d;
        indices[k++] = c;
      } else {
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  if (wrapU || wrapV) {
    const nAttr = geo.getAttribute("normal");
    const stitchPair = (idxA, idxB) => {
      const nx = nAttr.getX(idxA) + nAttr.getX(idxB);
      const ny = nAttr.getY(idxA) + nAttr.getY(idxB);
      const nz = nAttr.getZ(idxA) + nAttr.getZ(idxB);
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        const ix = nx / len;
        const iy = ny / len;
        const iz = nz / len;
        nAttr.setXYZ(idxA, ix, iy, iz);
        nAttr.setXYZ(idxB, ix, iy, iz);
      }
    };
    if (wrapU) {
      for (let j = 0; j <= rows; j++) {
        stitchPair(j * stride, j * stride + cols);
      }
    }
    if (wrapV) {
      for (let i = 0; i <= cols; i++) {
        stitchPair(i, rows * stride + i);
      }
    }
    nAttr.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Build a smooth curved 3D ribbon or arch band for physical in-world typography, banners,
 * architectural fascia strips, or floating paper slips.
 * Supply `evalPoint(u, v)` to conform directly to any host parametric surface (offsetting along
 * its approximate normal via `normalOffset`), or rely on built-in `arc` / `wave` camber.
 */
export function createSurfaceRibbon({
  width = 8,
  height = 1.4,
  segU = 48,
  segV = 8,
  arc = 0,
  wave = 0,
  waveFreq = Math.PI,
  tiltX = 0,
  evalPoint = null,
  normalOffset = 0,
  flipWinding = false,
} = {}) {
  const cosT = Math.cos(tiltX);
  const sinT = Math.sin(tiltX);
  const baseEval =
    typeof evalPoint === "function"
      ? evalPoint
      : (u, v) => {
          const x = (u - 0.5) * width;
          const ly = (0.5 - v) * height;
          const curveZ =
            Math.sin((u - 0.5) * Math.PI) * 0 +
            (arc ? -(Math.pow((u - 0.5) * 2, 2) - 0.5) * arc : 0) +
            (wave ? Math.sin(u * waveFreq) * wave : 0);
          return [x, ly * cosT - curveZ * sinT, ly * sinT + curveZ * cosT];
        };

  if (Math.abs(normalOffset) > 1e-5 && typeof evalPoint === "function") {
    const eps = 1e-3;
    return createParametricSurface(
      segU,
      segV,
      (u, v) => {
        const p0 = baseEval(u, v);
        const pu = baseEval(Math.min(1, u + eps), v);
        const pv = baseEval(u, Math.min(1, v + eps));
        const tux = pu[0] - p0[0], tuy = pu[1] - p0[1], tuz = pu[2] - p0[2];
        const tvx = pv[0] - p0[0], tvy = pv[1] - p0[1], tvz = pv[2] - p0[2];
        let nx = tvy * tuz - tvz * tuy;
        let ny = tvz * tux - tvx * tuz;
        let nz = tvx * tuy - tvy * tux;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        return [p0[0] + nx * normalOffset, p0[1] + ny * normalOffset, p0[2] + nz * normalOffset];
      },
      { flipWinding }
    );
  }
  return createParametricSurface(segU, segV, baseEval, { flipWinding });
}

/**
 * Deterministic fast PRNG (Mulberry32) so procedural high-density fields stay reproducible
 * across real-time playback, Oracle verification, and offline video export.
 */
export function seededRandom(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
