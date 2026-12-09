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
uniform float p, uAsp, uHasDepthA, uHasDepthB;
uniform float uNearA, uFarA, uNearB, uFarB;
uniform vec4 uCarryA, uCarryB;

float _dtLin(float raw, float n, float f) {
  float zNdc = raw * 2.0 - 1.0;
  return (2.0 * n * f) / max(1e-4, f + n - zNdc * (f - n));
}
float depthLinA(vec2 uv) {
  if (uHasDepthA < 0.5) return uFarA;
  return _dtLin(texture(tDepthA, clamp(uv, 0.0, 1.0)).r, uNearA, uFarA);
}
float depthLinB(vec2 uv) {
  if (uHasDepthB < 0.5) return uFarB;
  return _dtLin(texture(tDepthB, clamp(uv, 0.0, 1.0)).r, uNearB, uFarB);
}
float depthNormA(vec2 uv) {
  if (uHasDepthA < 0.5) return 1.0;
  float z = depthLinA(uv);
  return clamp((log(max(z, uNearA)) - log(max(uNearA, 1e-3))) / max(1e-3, log(max(uFarA, uNearA + 0.1)) - log(max(uNearA, 1e-3))), 0.0, 1.0);
}
float depthNormB(vec2 uv) {
  if (uHasDepthB < 0.5) return 1.0;
  float z = depthLinB(uv);
  return clamp((log(max(z, uNearB)) - log(max(uNearB, 1e-3))) / max(1e-3, log(max(uFarB, uNearB + 0.1)) - log(max(uNearB, 1e-3))), 0.0, 1.0);
}
`;

export function createDepthTransition({
  dur = 1.55,
  linked = true,
  frag,
  uniforms = {},
  onFrame = null,
  defines = {},
  foley = null,
} = {}) {
  if (typeof frag !== "string" || !frag.trim()) {
    throw new Error("createDepthTransition requires a GLSL fragment shader body (`frag`).");
  }

  return {
    dur,
    linked,
    needsDepth: true,
    foley,
    create(ctx) {
      const fb = getFallbackDepthTex();
      const pass = ctx.gfx.pass(
        DEPTH_TRANSITION_HEADER + frag,
        {
          tA: null,
          tB: null,
          tDepthA: fb,
          tDepthB: fb,
          p: 0,
          uAsp: 1,
          uHasDepthA: 0,
          uHasDepthB: 0,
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
