/**
 * Portal transitions ("portal-in" and "portal-out"):
 * Projects the outgoing/incoming slide smoothly onto a 4-corner quad inside the
 * target/source 3D scene via scene.portal.in(s) / scene.portal.out(s),
 * or gracefully falls back to a 3D perspective flight.
 */

import {
  smooth,
  invRange,
  createPortalCompositor,
  defaultFlipQuad,
} from "./helpers.js";

const FULL_QUAD = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

export const portalIn = {
  kind: "portal",
  dur: 3.2,
  create(ctx) {
    const comp = createPortalCompositor(ctx);
    return {
      render({ A, B, p, out, b, sb }) {
        if (p <= 0) return ctx.gfx.copy(A, out);
        if (p >= 1) return ctx.gfx.copy(B, out);
        const hook = b && b.inst && b.inst.portal && b.inst.portal.in;
        let spec = null;
        if (hook) {
          try {
            spec = hook.call(b.inst.portal, sb);
          } catch (err) {
            if (!comp.warned) {
              comp.warned = true;
              console.error("[superslide] portal.in", err);
            }
            spec = { c: FULL_QUAD, a: 1 - smooth(p) };
          }
        } else {
          const k = smooth(invRange(p, 0, 0.95));
          spec = {
            c: defaultFlipQuad(ctx.gfx.aspect, k),
            a: 1 - smooth(invRange(p, 0.72, 0.97)),
            shade: 1,
          };
        }
        comp.draw(B, A, spec, out);
      },
    };
  },
};

export const portalOut = {
  kind: "portal",
  dur: 2.8,
  create(ctx) {
    const comp = createPortalCompositor(ctx);
    return {
      render({ A, B, p, out, a, sa }) {
        if (p <= 0) return ctx.gfx.copy(A, out);
        if (p >= 1) return ctx.gfx.copy(B, out);
        const hook = a && a.inst && a.inst.portal && a.inst.portal.out;
        let spec = null;
        if (hook) {
          try {
            spec = hook.call(a.inst.portal, sa);
          } catch (err) {
            if (!comp.warned) {
              comp.warned = true;
              console.error("[superslide] portal.out", err);
            }
            spec = { c: FULL_QUAD, a: smooth(p) };
          }
        } else {
          const k = smooth(invRange(p, 0.02, 0.99));
          spec = {
            c: defaultFlipQuad(ctx.gfx.aspect, 1 - k),
            a: smooth(invRange(p, 0.02, 0.3)),
            shade: 1,
          };
        }
        comp.draw(A, B, spec, out);
      },
    };
  },
};
