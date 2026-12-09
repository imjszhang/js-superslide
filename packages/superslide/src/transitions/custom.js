/**
 * Custom transition factories for domain-specific scene transitions:
 * - createShaderTransition({ dur, frag, uniforms, onFrame, defines, foley })
 * - createCompositeTransition({ dur, setup, render, start, dispose, foley })
 */

import * as THREE from "three";
import { resolveCarryRect } from "./carry.js";

const TRANSITION_HEADER = `
uniform sampler2D tA, tB;
uniform float p, uAsp;
uniform vec4 uCarryA, uCarryB;
`;

/**
 * Create a custom GLSL 300 es transition with automatic carry-rect uniforms,
 * boundary fast-paths, and optional procedural audio Foley.
 */
export function createShaderTransition({
  dur = 1.4,
  linked = true,
  needsDepth = false,
  liveA = false,
  liveB = false,
  frag,
  uniforms = {},
  onFrame = null,
  defines = {},
  foley = null,
} = {}) {
  if (typeof frag !== "string" || !frag.trim()) {
    throw new Error("createShaderTransition requires a GLSL fragment shader body (`frag`).");
  }

  return {
    dur,
    linked,
    needsDepth,
    liveA,
    liveB,
    foley,
    create(ctx) {
      const pass = ctx.gfx.pass(
        TRANSITION_HEADER + frag,
        {
          tA: null,
          tB: null,
          p: 0,
          uAsp: 1,
          uCarryA: new THREE.Vector4(0.25, 0.25, 0.5, 0.5),
          uCarryB: new THREE.Vector4(0.25, 0.25, 0.5, 0.5),
          ...uniforms,
        },
        { defines }
      );

      return {
        render(frame) {
          const { A, B, p, out, a, b, sa, sb, time = 0 } = frame;
          if (p <= 0) return ctx.gfx.copy(A, out);
          if (p >= 1) return ctx.gfx.copy(B, out);

          const u = pass.u;
          u.tA.value = A.texture;
          u.tB.value = B.texture;
          u.p.value = p;
          u.uAsp.value = ctx.gfx.aspect;
          u.uTime.value = time || 0;

          const cA = resolveCarryRect(a, sa, "out", ctx.view);
          const cB = resolveCarryRect(b, sb, "in", ctx.view);
          u.uCarryA.value.set(...cA.uv);
          u.uCarryB.value.set(...cB.uv);

          if (onFrame) {
            onFrame(u, {
              p,
              A,
              B,
              a,
              b,
              sa,
              sb,
              time,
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

/**
 * Create a multi-pass or Three.js 3D custom transition with automatic
 * boundary fast-paths and optional procedural audio Foley.
 */
export function createCompositeTransition({
  dur = 1.6,
  linked = true,
  needsDepth = false,
  liveA = false,
  liveB = false,
  setup,
  render,
  start = null,
  dispose = null,
  foley = null,
} = {}) {
  if (typeof setup !== "function" || typeof render !== "function") {
    throw new Error("createCompositeTransition requires `setup(ctx)` and `render(state, frame)` functions.");
  }

  return {
    dur,
    linked,
    needsDepth,
    liveA,
    liveB,
    foley,
    create(ctx) {
      const state = setup(ctx);
      return {
        start: start ? () => start(state, ctx) : undefined,
        render(frame) {
          if (frame.p <= 0) return ctx.gfx.copy(frame.A, frame.out);
          if (frame.p >= 1) return ctx.gfx.copy(frame.B, frame.out);
          return render(state, frame);
        },
        dispose: dispose ? () => dispose(state, ctx) : undefined,
      };
    },
  };
}
