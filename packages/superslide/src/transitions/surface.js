/**
 * Physical 3D Surface Transition Base (`createSurfaceTransition`):
 *
 * Instead of flat 2D UV masks, renders outgoing slide `tA` onto a real 3D subdivided
 * perspective surface with author-defined GLSL deformation, automatic finite-difference
 * 3D surface normals, directional key lighting, Blinn-Phong specular highlights, Fresnel rim,
 * distinct backface material, AND an exact geometric shadow cast onto incoming slide `tB`.
 */

import * as THREE from "three";
import { GLSL_COLOR, GLSL_NOISE, GLSL_OPTICS } from "../glsl.js";
import { resolveCarryRect } from "./carry.js";
import { createCompositeTransition } from "./custom.js";

const DEFAULT_SURFACE_DEFORM = `
void deform(inout vec3 pos, vec2 uv, float p, float asp, vec4 carryA, vec4 carryB, out float alpha) {
  float k = smoothstep(0.0, 1.0, p);
  float peel = smoothstep(0.0, 1.0, clamp((k * 1.45 - (1.0 - uv.x)) * 1.6, 0.0, 1.0));
  pos.z += peel * 0.65;
  pos.x -= peel * 0.25 * asp;
  alpha = 1.0 - smoothstep(0.75, 1.0, k);
}
`;

function buildUniformDecls(uniforms) {
  let decl = "";
  const map = {};
  for (const key in uniforms) {
    const val = uniforms[key];
    const raw = val && typeof val === "object" && "value" in val ? val.value : val;
    if (Array.isArray(raw)) {
      if (raw.length === 2) decl += `uniform vec2 ${key};\n`;
      else if (raw.length === 3) decl += `uniform vec3 ${key};\n`;
      else if (raw.length === 4) decl += `uniform vec4 ${key};\n`;
    } else if (raw instanceof THREE.Vector2) {
      decl += `uniform vec2 ${key};\n`;
    } else if (raw instanceof THREE.Vector3) {
      decl += `uniform vec3 ${key};\n`;
    } else if (raw instanceof THREE.Vector4) {
      decl += `uniform vec4 ${key};\n`;
    } else {
      decl += `uniform float ${key};\n`;
    }
    map[key] = val && typeof val === "object" && "value" in val ? val : { value: val };
  }
  return { decl, map };
}

/**
 * Create a lit, shadowed 3D deformed surface transition wrapping `createCompositeTransition`.
 */
export function createSurfaceTransition({
  dur = 1.6,
  linked = true,
  gridX = 48,
  gridY = 27,
  fov = 36,
  deform = DEFAULT_SURFACE_DEFORM,
  lightDir = [0.42, 0.68, 0.88],
  ambient = 0.34,
  specStrength = 0.38,
  fresnel = 0.25,
  shadowStrength = 0.46,
  shadowOffset = [0.032, -0.042],
  backfaceTint = [0.84, 0.82, 0.78],
  uniforms = {},
  onFrame = null,
  foley = null,
} = {}) {
  if (typeof deform !== "string" || !deform.includes("deform")) {
    throw new Error("createSurfaceTransition requires a GLSL `deform(...)` function body.");
  }

  const { decl: customDecl, map: extraUniforms } = buildUniformDecls(uniforms);
  const lVec = new THREE.Vector3(...lightDir).normalize();
  const camZ = 1 / Math.tan((fov * Math.PI) / 360);

  const vertCommon =
    `precision highp float;\n` +
    `in vec3 position;\n` +
    `in vec2 uv;\n` +
    `uniform mat4 modelViewMatrix, projectionMatrix;\n` +
    `uniform float uP, uAsp, uTime;\n` +
    `uniform vec4 uCarryA, uCarryB;\n` +
    customDecl +
    GLSL_NOISE +
    deform;

  const surfaceVert =
    vertCommon +
    `
    out vec2 vUv;
    out vec3 vNormal;
    out vec3 vWorldPos;
    out float vAlpha;
    out float vElev;

    void main() {
      vec3 p0 = vec3(position.x * uAsp, position.y, 0.0);
      float a0 = 1.0;
      deform(p0, uv, uP, uAsp, uCarryA, uCarryB, a0);

      vec2 e = vec2(1.0 / ${Math.max(16, gridX).toFixed(1)}, 1.0 / ${Math.max(9, gridY).toFixed(1)});
      vec2 uvx = min(uv + vec2(e.x, 0.0), vec2(1.0));
      vec2 uvy = min(uv + vec2(0.0, e.y), vec2(1.0));
      vec3 px = vec3((uvx.x * 2.0 - 1.0) * uAsp, uvx.y * 2.0 - 1.0, 0.0);
      vec3 py = vec3((uvy.x * 2.0 - 1.0) * uAsp, uvy.y * 2.0 - 1.0, 0.0);
      float ax = 1.0, ay = 1.0;
      deform(px, uvx, uP, uAsp, uCarryA, uCarryB, ax);
      deform(py, uvy, uP, uAsp, uCarryA, uCarryB, ay);

      vec3 dx = uvx.x > uv.x + 1e-5 ? px - p0 : p0 - px;
      vec3 dy = uvy.y > uv.y + 1e-5 ? py - p0 : p0 - py;
      vec3 n = normalize(cross(dx, dy) + vec3(0.0, 0.0, 1e-5));

      vUv = uv;
      vNormal = n;
      vWorldPos = p0;
      vAlpha = clamp(a0, 0.0, 1.0);
      vElev = abs(p0.z);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
    }`;

  const shadowVert =
    vertCommon +
    `
    uniform vec2 uShadowOffset;
    out float vShadowAlpha;
    void main() {
      vec3 p0 = vec3(position.x * uAsp, position.y, 0.0);
      float a0 = 1.0;
      deform(p0, uv, uP, uAsp, uCarryA, uCarryB, a0);

      vec2 e = vec2(1.0 / ${Math.max(16, gridX).toFixed(1)}, 1.0 / ${Math.max(9, gridY).toFixed(1)});
      vec2 uvx = min(uv + vec2(e.x, 0.0), vec2(1.0));
      vec2 uvy = min(uv + vec2(0.0, e.y), vec2(1.0));
      vec3 px = vec3((uvx.x * 2.0 - 1.0) * uAsp, uvx.y * 2.0 - 1.0, 0.0);
      vec3 py = vec3((uvy.x * 2.0 - 1.0) * uAsp, uvy.y * 2.0 - 1.0, 0.0);
      float ax = 1.0, ay = 1.0;
      deform(px, uvx, uP, uAsp, uCarryA, uCarryB, ax);
      deform(py, uvy, uP, uAsp, uCarryA, uCarryB, ay);
      vec3 dx = uvx.x > uv.x + 1e-5 ? px - p0 : p0 - px;
      vec3 dy = uvy.y > uv.y + 1e-5 ? py - p0 : p0 - py;
      vec3 n = normalize(cross(dx, dy) + vec3(0.0, 0.0, 1e-5));

      float lift = clamp(abs(p0.z) * 1.4, 0.0, 1.0);
      float penumbra = smoothstep(0.012, 0.26, abs(p0.z)) * smoothstep(0.06, 0.78, n.z);
      vec3 pFlat = vec3(
        p0.x + uShadowOffset.x * (0.35 + lift * 1.8),
        p0.y + uShadowOffset.y * (0.35 + lift * 1.8),
        0.0
      );
      vShadowAlpha = a0 * penumbra * clamp(smoothstep(0.005, 0.18, uP) * (1.0 - smoothstep(0.78, 1.0, uP)), 0.0, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pFlat, 1.0);
    }`;

  const surfaceFrag =
    `precision highp float;\n` +
    GLSL_COLOR +
    GLSL_OPTICS +
    `
    uniform sampler2D tA;
    uniform float uP, uAmbient, uSpec, uFresnel;
    uniform vec3 uLightDir, uCamPos, uBackTint;
    in vec2 vUv;
    in vec3 vNormal;
    in vec3 vWorldPos;
    in float vAlpha;
    in float vElev;
    out vec4 o;

    void main() {
      if (vAlpha <= 0.002) discard;
      vec3 rawSrgb = texture(tA, clamp(vUv, 0.0, 1.0)).rgb;
      vec3 baseLin = toLin(rawSrgb);
      vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
      float outAlpha = vAlpha;
      if (!gl_FrontFacing) {
        // Frosted translucent backface retaining subtle tinted luminance from the turning frame (no opaque cardboard slab)
        baseLin = mix(baseLin * 0.56, toLin(uBackTint), 0.38);
        outAlpha *= 0.62;
      }

      vec3 L = normalize(uLightDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 H = normalize(L + V);

      float wrapNdotL = max(dot(N, L) * 0.65 + 0.35, 0.0);
      float refWrap = max(dot(vec3(0.0, 0.0, 1.0), L) * 0.65 + 0.35, 0.25);
      float shade = uAmbient + (1.0 - uAmbient) * (wrapNdotL / refWrap);
      float spec = pow(max(dot(N, H), 0.0), 46.0) * uSpec;
      float rim = fresnelSchlick(max(dot(N, V), 0.0), 0.04) * uFresnel;

      // Restrict sheen, Fresnel & directional curl shading strictly to actively bending/tilting regions so flat frame blacks never wash grey
      float tilt = length(N.xy) + vElev * 1.65 + (!gl_FrontFacing ? 1.0 : 0.0);
      float litMix = clamp(smoothstep(0.0, 0.06, uP) * smoothstep(0.02, 0.32, tilt), 0.0, 1.0);

      vec3 litLin = baseLin * clamp(shade, 0.22, 1.32) + vec3(1.0, 0.95, 0.86) * (spec + rim) * smoothstep(0.04, 0.42, tilt);
      vec3 outCol = mix(rawSrgb, toSrgb(clamp(litLin, 0.0, 1.0)), litMix);

      o = vec4(clamp(outCol, 0.0, 1.0), outAlpha);
    }`;

  const shadowFrag = `precision highp float;
    uniform float uShadowStrength;
    in float vShadowAlpha;
    out vec4 o;
    void main() {
      if (vShadowAlpha <= 0.005) discard;
      o = vec4(0.0, 0.0, 0.0, clamp(vShadowAlpha * uShadowStrength, 0.0, 0.75));
    }`;

  const tr = createCompositeTransition({
    dur,
    foley,
    setup(ctx) {
      const rt3d = ctx.gfx.target({ depth: true });
      const geo = new THREE.PlaneGeometry(2, 2, gridX, gridY);
      const cam = new THREE.PerspectiveCamera(fov, ctx.gfx.aspect || 16 / 9, 0.1, 40);
      cam.position.set(0, 0, camZ);
      cam.lookAt(0, 0, 0);

      const sharedUniforms = {
        tA: { value: null },
        uP: { value: 0 },
        uAsp: { value: ctx.gfx.aspect || 16 / 9 },
        uTime: { value: 0 },
        uCarryA: { value: new THREE.Vector4(0.25, 0.25, 0.5, 0.5) },
        uCarryB: { value: new THREE.Vector4(0.25, 0.25, 0.5, 0.5) },
        uLightDir: { value: lVec.clone() },
        uCamPos: { value: cam.position.clone() },
        uAmbient: { value: ambient },
        uSpec: { value: specStrength },
        uFresnel: { value: fresnel },
        uBackTint: { value: new THREE.Vector3(...backfaceTint) },
        uShadowStrength: { value: shadowStrength },
        uShadowOffset: { value: new THREE.Vector2(...shadowOffset) },
        ...extraUniforms,
      };

      const surfaceMat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: surfaceVert,
        fragmentShader: surfaceFrag,
        uniforms: sharedUniforms,
        side: THREE.DoubleSide,
        transparent: true,
        depthTest: true,
        depthWrite: true,
      });

      const shadowMat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: shadowVert,
        fragmentShader: shadowFrag,
        uniforms: sharedUniforms,
        side: THREE.DoubleSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });

      const sceneShadow = new THREE.Scene();
      sceneShadow.add(new THREE.Mesh(geo, shadowMat));

      const sceneSurface = new THREE.Scene();
      sceneSurface.add(new THREE.Mesh(geo, surfaceMat));

      return { ctx, rt3d, geo, cam, sharedUniforms, surfaceMat, shadowMat, sceneShadow, sceneSurface };
    },
    render(st, frame) {
      const { A, B, p, out, a, b, sa, sb, time = 0 } = frame;
      const gfx = st.ctx.gfx;
      if (p <= 0.0001) return gfx.copy(A, out);
      if (p >= 0.9999) return gfx.copy(B, out);

      const asp = gfx.aspect || 16 / 9;
      st.cam.aspect = asp;
      st.cam.updateProjectionMatrix();

      const u = st.sharedUniforms;
      u.tA.value = A.texture;
      u.uP.value = p;
      u.uAsp.value = asp;
      u.uTime.value = time;

      const cA = resolveCarryRect(a, sa, "out", st.ctx.view);
      const cB = resolveCarryRect(b, sb, "in", st.ctx.view);
      u.uCarryA.value.set(...cA.uv);
      u.uCarryB.value.set(...cB.uv);

      if (onFrame) {
        onFrame(u, { ...frame, gfx, view: st.ctx.view, carryA: cA, carryB: cB });
      }

      gfx.copy(B, st.rt3d);
      gfx.draw(st.sceneShadow, st.cam, st.rt3d, { clear: false, clearDepth: true });
      gfx.draw(st.sceneSurface, st.cam, st.rt3d, { clear: false, clearDepth: true });
      gfx.copy(st.rt3d, out);
    },
    dispose(st) {
      st.ctx.gfx.free(st.rt3d);
      st.geo.dispose();
      st.surfaceMat.dispose();
      st.shadowMat.dispose();
    },
  });

  tr.kind = "surface";
  tr.linked = linked;
  return tr;
}
