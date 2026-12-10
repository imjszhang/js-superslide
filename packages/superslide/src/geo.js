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
 * Bake concave dihedral crease occlusion (`0` = flat/convex, `1` = deep concave seam) into a
 * per-vertex float attribute (`aCrease` by default, consumed automatically as `vCavity = 1 - aCrease`
 * inside `stage.material()`). Matches shared physical edges via quantized vertex welding so split
 * hard-edge meshes (`ExtrudeGeometry`, `mergeGeometries`, non-indexed buffers) are handled cleanly.
 */
export function computeCreaseAO(
  geo,
  {
    minAngle = 0.08,
    maxAngle = Math.PI * 0.65,
    strength = 1.0,
    power = 1.15,
    weldEps = 1e-4,
    attribute = "aCrease",
  } = {}
) {
  const posAttr = geo?.getAttribute?.("position");
  if (!posAttr || posAttr.count === 0) return geo;
  if (minAngle > Math.PI || maxAngle > Math.PI) {
    console.warn(
      `[superslide] computeCreaseAO(): minAngle/maxAngle use radians (0..π), received minAngle=${minAngle}, maxAngle=${maxAngle}. Convert degrees via deg * Math.PI / 180.`
    );
  }

  const vCount = posAttr.count;
  const invEps = 1 / Math.max(1e-7, weldEps);
  const weldMap = new Map();
  const weldId = new Int32Array(vCount);
  const wx = [];
  const wy = [];
  const wz = [];
  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const qx = Math.round(x * invEps);
    const qy = Math.round(y * invEps);
    const qz = Math.round(z * invEps);
    const key = `${qx},${qy},${qz}`;
    let id = weldMap.get(key);
    if (id === undefined) {
      id = wx.length;
      weldMap.set(key, id);
      wx.push(x);
      wy.push(y);
      wz.push(z);
    }
    weldId[i] = id;
  }

  const index = geo.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(vCount / 3);
  const edges = new Map();
  const weldedMax = new Float32Array(wx.length);
  const span = Math.max(1e-4, maxAngle - minAngle);

  const registerEdge = (wa, wb, nx, ny, nz, cx, cy, cz) => {
    if (wa === wb) return;
    const lo = wa < wb ? wa : wb;
    const hi = wa < wb ? wb : wa;
    const key = lo * 4294967296 + hi;
    const prev = edges.get(key);
    if (!prev) {
      edges.set(key, [nx, ny, nz, cx, cy, cz]);
      return;
    }
    const dot = Math.max(-1, Math.min(1, prev[0] * nx + prev[1] * ny + prev[2] * nz));
    const angle = Math.acos(dot);
    if (angle <= minAngle) return;
    // Concave dihedral check: adjacent triangle centroid lies on the positive normal side of prev triangle
    const dx = cx - prev[3];
    const dy = cy - prev[4];
    const dz = cz - prev[5];
    const sideA = dx * prev[0] + dy * prev[1] + dz * prev[2];
    const sideB = -(dx * nx + dy * ny + dz * nz);
    if (sideA + sideB <= 1e-8) return;
    const norm = Math.max(0, Math.min(1, (angle - minAngle) / span));
    const val = Math.max(0, Math.min(1, Math.pow(norm, power) * strength));
    if (val > weldedMax[wa]) weldedMax[wa] = val;
    if (val > weldedMax[wb]) weldedMax[wb] = val;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const w0 = weldId[i0];
    const w1 = weldId[i1];
    const w2 = weldId[i2];
    if (w0 === w1 || w1 === w2 || w2 === w0) continue;

    const e1x = wx[w1] - wx[w0];
    const e1y = wy[w1] - wy[w0];
    const e1z = wz[w1] - wz[w0];
    const e2x = wx[w2] - wx[w0];
    const e2y = wy[w2] - wy[w0];
    const e2z = wz[w2] - wz[w0];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (!(len > 1e-10)) continue;

    const inx = nx / len;
    const iny = ny / len;
    const inz = nz / len;
    const cx = (wx[w0] + wx[w1] + wx[w2]) / 3;
    const cy = (wy[w0] + wy[w1] + wy[w2]) / 3;
    const cz = (wz[w0] + wz[w1] + wz[w2]) / 3;
    registerEdge(w0, w1, inx, iny, inz, cx, cy, cz);
    registerEdge(w1, w2, inx, iny, inz, cx, cy, cz);
    registerEdge(w2, w0, inx, iny, inz, cx, cy, cz);
  }

  const out = new Float32Array(vCount);
  for (let i = 0; i < vCount; i++) {
    out[i] = weldedMax[weldId[i]];
  }
  geo.setAttribute(attribute, new THREE.BufferAttribute(out, 1));
  return geo;
}

/**
 * Thin style-neutral wrapper around `THREE.ExtrudeGeometry` adding centered/grounded local bounds,
 * clean bevels, vertex normals, and optional concave dihedral crease AO (`aCrease`).
 */
export function extrudeBeveled(
  shape,
  {
    depth = 0.2,
    bevel = 0.012,
    bevelThickness = bevel,
    bevelSize = bevel,
    bevelSegments = 2,
    curveSegments = 12,
    steps = 1,
    rotateX = -Math.PI * 0.5,
    center = true,
    groundY = true,
    creaseAO = true,
  } = {}
) {
  const bThick = Math.max(0, Math.min(bevelThickness, Math.max(0, depth * 0.48)));
  const bSize = Math.max(0, bevelSize);
  const bevelEnabled = bThick > 1e-5 && bSize > 1e-5 && bevelSegments > 0;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1e-4, bevelEnabled ? depth - bThick * 2 : depth),
    bevelEnabled,
    bevelThickness: bThick,
    bevelSize: bSize,
    bevelSegments,
    curveSegments,
    steps,
  });
  if (Math.abs(rotateX) > 1e-6) geo.rotateX(rotateX);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb && (center || groundY)) {
    const tx = center ? -(bb.min.x + bb.max.x) * 0.5 : 0;
    const ty = groundY ? -bb.min.y : center ? -(bb.min.y + bb.max.y) * 0.5 : 0;
    const tz = center ? -(bb.min.z + bb.max.z) * 0.5 : 0;
    geo.translate(tx, ty, tz);
    geo.computeBoundingBox();
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (creaseAO) computeCreaseAO(geo, typeof creaseAO === "object" ? creaseAO : undefined);
  return geo;
}

/**
 * Thin style-neutral wrapper around `THREE.LatheGeometry` accepting `[r, y]` pairs or `Vector2`s,
 * normalizing base grounding, stitching smooth normals, and baking optional concave `aCrease`.
 */
export function latheSmooth(
  points,
  { segments = 32, phiStart = 0, phiLength = Math.PI * 2, groundY = true, creaseAO = true } = {}
) {
  const pts = (points || []).map((p) => (Array.isArray(p) ? new THREE.Vector2(p[0], p[1]) : p.clone()));
  const geo = new THREE.LatheGeometry(pts, Math.max(3, Math.round(segments)), phiStart, phiLength);
  if (groundY) {
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      geo.translate(0, -geo.boundingBox.min.y, 0);
      geo.computeBoundingBox();
    }
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (creaseAO) computeCreaseAO(geo, typeof creaseAO === "object" ? creaseAO : undefined);
  return geo;
}

const _seatChildBox = new THREE.Box3();
const _seatSupportBox = new THREE.Box3();
const _seatWorldPos = new THREE.Vector3();

/**
 * Seat `obj` flush against `support` (an `Object3D`, `THREE.Box3`, or scalar world Y plane)
 * in world space, accurately accounting for parent scaling, rotation, and nested groups.
 */
export function seatOn(
  obj,
  support,
  { face = "+y", alignX = "keep", alignY = "keep", alignZ = "keep", inset = 0, offset = [0, 0, 0] } = {}
) {
  if (!obj) return obj;
  obj.updateWorldMatrix(true, true);
  _seatChildBox.setFromObject(obj);
  if (_seatChildBox.isEmpty()) return obj;

  let isScalar = false;
  if (typeof support === "number" && Number.isFinite(support)) {
    isScalar = true;
    _seatSupportBox.min.set(-Infinity, support, -Infinity);
    _seatSupportBox.max.set(Infinity, support, Infinity);
  } else if (support?.isBox3) {
    _seatSupportBox.copy(support);
  } else if (support?.isObject3D) {
    support.updateWorldMatrix(true, true);
    _seatSupportBox.setFromObject(support);
  } else {
    return obj;
  }
  if (_seatSupportBox.isEmpty()) return obj;

  const delta = [offset?.[0] ?? 0, offset?.[1] ?? 0, offset?.[2] ?? 0];
  const f = String(face || "+y").toLowerCase();
  if (f === "+y") delta[1] += _seatSupportBox.max.y - inset - _seatChildBox.min.y;
  else if (f === "-y") delta[1] += _seatSupportBox.min.y + inset - _seatChildBox.max.y;
  else if (f === "+x" && !isScalar) delta[0] += _seatSupportBox.max.x - inset - _seatChildBox.min.x;
  else if (f === "-x" && !isScalar) delta[0] += _seatSupportBox.min.x + inset - _seatChildBox.max.x;
  else if (f === "+z" && !isScalar) delta[2] += _seatSupportBox.max.z - inset - _seatChildBox.min.z;
  else if (f === "-z" && !isScalar) delta[2] += _seatSupportBox.min.z + inset - _seatChildBox.max.z;

  const alignAxis = (axis, mode, idx) => {
    if (isScalar || !mode || mode === "keep") return;
    const cMin = _seatChildBox.min[axis];
    const cMax = _seatChildBox.max[axis];
    const sMin = _seatSupportBox.min[axis];
    const sMax = _seatSupportBox.max[axis];
    if (!Number.isFinite(sMin) || !Number.isFinite(sMax)) return;
    if (mode === "center") delta[idx] += (sMin + sMax) * 0.5 - (cMin + cMax) * 0.5;
    else if (mode === "min") delta[idx] += sMin - cMin;
    else if (mode === "max") delta[idx] += sMax - cMax;
  };
  if (f !== "+x" && f !== "-x") alignAxis("x", alignX, 0);
  if (f !== "+y" && f !== "-y") alignAxis("y", alignY, 1);
  if (f !== "+z" && f !== "-z") alignAxis("z", alignZ, 2);

  obj.getWorldPosition(_seatWorldPos);
  _seatWorldPos.x += delta[0];
  _seatWorldPos.y += delta[1];
  _seatWorldPos.z += delta[2];
  if (obj.parent) {
    obj.parent.updateWorldMatrix(true, false);
    obj.parent.worldToLocal(_seatWorldPos);
  }
  obj.position.copy(_seatWorldPos);
  obj.updateWorldMatrix(false, true);
  return obj;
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
