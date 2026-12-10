/**
 * Depth-Aware & Live-World 3D Transition Factories:
 * - createDepthTransition(): requests linear depth textures from both stages so transitions
 *   can peel, refract, scatter, or parallax-split along real 3D depth layers instead of flat wipes.
 * - createLiveTransition(): renders the peer scene first and injects its live texture (`s.liveTarget`,
 *   `s.transP`) straight into the host scene's 3D geometry (apertures, frames, mirrors, folded sheets)
 *   for genuine physical one-take handoffs with zero mid-frame ghosting.
 */

import * as THREE from "three";
import { resolveCarryRect } from "./carry.js";

let fallbackDepthTex = null;
function getFallbackDepthTex() {
  if (fallbackDepthTex) return fallbackDepthTex;
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  fallbackDepthTex = tex;
  return tex;
}

const DEPTH_TRANSITION_HEADER = `
uniform sampler2D tA, tB, tDepthA, tDepthB;
uniform float p, uAsp, uHasDepthA, uHasDepthB, uProbeFlatDepth;
uniform float uNearA, uFarA, uNearB, uFarB;
uniform vec4 uCarryA, uCarryB;

float _dtLin(float raw, float n, float f) {
  float zNdc = raw * 2.0 - 1.0;
  return (2.0 * n * f) / max(1e-4, f + n - zNdc * (f - n));
}
float depthLinA(vec2 uv) {
  if (uProbeFlatDepth > 0.5) return sqrt(max(uNearA, 1e-3) * max(uFarA, uNearA + 0.1));
  if (uHasDepthA < 0.5) return uFarA;
  return _dtLin(texture(tDepthA, clamp(uv, 0.0, 1.0)).r, uNearA, uFarA);
}
float depthLinB(vec2 uv) {
  if (uProbeFlatDepth > 0.5) return sqrt(max(uNearB, 1e-3) * max(uFarB, uNearB + 0.1));
  if (uHasDepthB < 0.5) return uFarB;
  return _dtLin(texture(tDepthB, clamp(uv, 0.0, 1.0)).r, uNearB, uFarB);
}
float depthNormA(vec2 uv) {
  if (uProbeFlatDepth > 0.5) return 0.5;
  if (uHasDepthA < 0.5) return 1.0;
  float z = depthLinA(uv);
  return clamp((log(max(z, uNearA)) - log(max(uNearA, 1e-3))) / max(1e-3, log(max(uFarA, uNearA + 0.1)) - log(max(uNearA, 1e-3))), 0.0, 1.0);
}
float dtIgn(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
float depthNormB(vec2 uv) {
  if (uProbeFlatDepth > 0.5) return 0.5;
  if (uHasDepthB < 0.5) return 1.0;
  float z = depthLinB(uv);
  return clamp((log(max(z, uNearB)) - log(max(uNearB, 1e-3))) / max(1e-3, log(max(uFarB, uNearB + 0.1)) - log(max(uNearB, 1e-3))), 0.0, 1.0);
}
`;

const DEPTH_FIELD_COMPOSITORS = `
// 4-tap rotated-grid supersampled binary cutoff mask for clean anti-aliased depth edges
float dtMaskAA(vec2 uv, float thresh, float spreadPx) {
  vec2 px = (1.0 / max(uRes, vec2(1.0))) * spreadPx;
  float m0 = step(thresh, depthField(uv + vec2( 0.375,  0.125) * px));
  float m1 = step(thresh, depthField(uv + vec2(-0.125,  0.375) * px));
  float m2 = step(thresh, depthField(uv + vec2(-0.375, -0.125) * px));
  float m3 = step(thresh, depthField(uv + vec2( 0.125, -0.375) * px));
  return (m0 + m1 + m2 + m3) * 0.25;
}
// 12-tap IGN-jittered directional drop shadow thrown by the surviving layer onto the revealed layer
float dtSoftShadow(vec2 uv, float thresh, vec2 dirNorm, float maxDistPx, float maxSpreadPx) {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float ign = dtIgn(gl_FragCoord.xy);
  float acc = 0.0;
  float wTot = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = (float(i) + ign) / 12.0;
    float dPx = mix(2.0, maxDistPx, fi);
    float spPx = mix(1.0, maxSpreadPx, fi);
    float ang = float(i) * 2.39996323 + ign * 6.2831853;
    vec2 ofs = dirNorm * dPx + vec2(cos(ang), sin(ang)) * spPx;
    float w = 1.0 - fi * 0.72;
    acc += step(thresh, depthField(uv + ofs * px)) * w;
    wTot += w;
  }
  return acc / max(wTot, 1e-4);
}
// Smooth 8-tap dual-ring screen-space boundary glow (strictly hugs cleavage edges, never fills flat-Z slabs)
float dtRimGlow(vec2 uv, float thresh, float innerPx, float outerPx) {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float ring = 0.0;
  for (int j = 0; j < 8; j++) {
    float a = float(j) * 0.78539816;
    vec2 o1 = vec2(cos(a), sin(a)) * innerPx * px;
    vec2 o2 = vec2(cos(a + 0.3927), sin(a + 0.3927)) * outerPx * px;
    ring += step(thresh, depthField(uv + o1)) * 0.65 + step(thresh, depthField(uv + o2)) * 0.35;
  }
  ring *= 0.125;
  return smoothstep(0.06, 0.48, 1.0 - abs(ring * 2.0 - 1.0));
}
`;

export function createDepthTransition({
  dur = 1.55,
  linked = true,
  field = null,
  frag,
  uniforms = {},
  onFrame = null,
  defines = {},
  foley = null,
} = {}) {
  if (typeof frag !== "string" || !frag.trim()) {
    throw new Error("createDepthTransition requires a GLSL fragment shader body (`frag`).");
  }
  const fieldBlock = typeof field === "string" && field.trim() ? `${field}\n${DEPTH_FIELD_COMPOSITORS}\n` : "";

  return {
    kind: "depth",
    dur,
    linked,
    needsDepth: true,
    foley,
    create(ctx) {
      const fb = getFallbackDepthTex();
      const pass = ctx.gfx.pass(
        DEPTH_TRANSITION_HEADER + fieldBlock + frag,
        {
          tA: null,
          tB: null,
          tDepthA: fb,
          tDepthB: fb,
          p: 0,
          uAsp: 1,
          uHasDepthA: 0,
          uHasDepthB: 0,
          uProbeFlatDepth: 0,
          uNearA: 0.1,
          uFarA: 80,
          uNearB: 0.1,
          uFarB: 80,
          uCarryA: new THREE.Vector4(0.25, 0.25, 0.5, 0.5),
          uCarryB: new THREE.Vector4(0.25, 0.25, 0.5, 0.5),
          ...uniforms,
        },
        { defines }
      );

      return {
        render(frame) {
          const {
            A,
            B,
            depthA = null,
            depthB = null,
            nearA = 0.1,
            farA = 80,
            nearB = 0.1,
            farB = 80,
            p,
            out,
            a,
            b,
            sa,
            sb,
            time = 0,
            probeFlatDepth = false,
          } = frame;
          if (p <= 0) return ctx.gfx.copy(A, out);
          if (p >= 1) return ctx.gfx.copy(B, out);

          const u = pass.u;
          u.tA.value = A.texture;
          u.tB.value = B.texture;
          u.tDepthA.value = depthA || fb;
          u.tDepthB.value = depthB || fb;
          u.uHasDepthA.value = depthA ? 1 : 0;
          u.uHasDepthB.value = depthB ? 1 : 0;
          u.uProbeFlatDepth.value = probeFlatDepth ? 1 : 0;
          u.uNearA.value = nearA;
          u.uFarA.value = farA;
          u.uNearB.value = nearB;
          u.uFarB.value = farB;
          u.p.value = p;
          u.uAsp.value = ctx.gfx.aspect;
          u.uTime.value = time || 0;

          const cA = resolveCarryRect(a, sa, "out", ctx.view);
          const cB = resolveCarryRect(b, sb, "in", ctx.view);
          u.uCarryA.value.set(...cA.uv);
          u.uCarryB.value.set(...cB.uv);

          if (onFrame) {
            onFrame(u, {
              ...frame,
              gfx: ctx.gfx,
              view: ctx.view,
              carryA: cA,
              carryB: cB,
            });
          }
          pass.render(out);
        },
        dispose() {
          pass.dispose();
        },
      };
    },
  };
}

export function createLiveTransition({
  dur = 1.65,
  linked = true,
  host = "A",
  needsDepth = false,
  handoffStart = 0.985,
  foley = null,
} = {}) {
  const hostIsB = host === "B";
  const seamStart = Math.max(0.9, Math.min(0.999, handoffStart));

  return {
    kind: "live",
    dur,
    linked,
    needsDepth,
    liveB: !hostIsB,
    liveA: hostIsB,
    foley,
    create(ctx) {
      const seamPass = ctx.gfx.pass(
        `
        uniform sampler2D tHost, tPeer;
        uniform float uMix;
        void main() {
          o = mix(texture(tHost, vUv), texture(tPeer, vUv), uMix);
        }`,
        { tHost: null, tPeer: null, uMix: 0 }
      );

      return {
        render({ A, B, p, out }) {
          if (p <= 0) return ctx.gfx.copy(A, out);
          if (p >= 1) return ctx.gfx.copy(B, out);
          const hostRt = hostIsB ? B : A;
          const peerRt = hostIsB ? A : B;
          const t = hostIsB ? 1 - p : p;
          if (t <= seamStart) {
            return ctx.gfx.copy(hostRt, out);
          }
          const k = (t - seamStart) / Math.max(1e-4, 1 - seamStart);
          seamPass.u.tHost.value = hostRt.texture;
          seamPass.u.tPeer.value = peerRt.texture;
          seamPass.u.uMix.value = k * k * (3 - 2 * k);
          seamPass.render(out);
        },
        dispose() {
          seamPass.dispose();
        },
      };
    },
  };
}
