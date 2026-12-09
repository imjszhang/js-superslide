/**
 * Generic cross-scene Carry protocol & continuous single-take GPU transitions:
 * - resolveCarryRect(slot, s, side, view, fallback): normalizes scene `carry` hook output
 *   (plain rect, TextBlock, Rect primitive, or anchor) into top-down virtual + bottom-up UV space.
 * - carryFromText(textBlock, pad, extra): convenience helper to expose a TextBlock as a carry spec.
 * - morphRect ("morph-rect"): lifts & morphs a rounded region from scene A onto scene B's carry rect.
 * - zoomThrough ("zoom-through"): exponential camera dolly plunging directly through scene A's carry window into scene B.
 * - iris ("iris"): aspect-corrected radial aperture growing organically out of scene A's carry anchor.
 */

import * as THREE from "three";
import { GLSL_COLOR, GLSL_SDF } from "../glsl.js";
import { clamp, ease, hexToRgb } from "../math.js";
import { invRange, smoother } from "./helpers.js";

const DEFAULT_VIEW = { x0: 0, y0: 0, w: 1920, h: 1080 };
const DEFAULT_RECT = { x: 460, y: 280, w: 1000, h: 520, radius: 18 };

function normalizeColor(col) {
  if (!col) return null;
  if (typeof col === "string") return hexToRgb(col);
  if (Array.isArray(col) && col.length >= 3) {
    return [Number(col[0]) || 0, Number(col[1]) || 0, Number(col[2]) || 0];
  }
  return null;
}

function unwrapCarryRaw(raw) {
  if (!raw || typeof raw !== "object") return null;
  let target = raw;
  let pad = raw.pad;
  const radius = raw.radius;
  const color = normalizeColor(raw.color);

  if (raw.target && typeof raw.target === "object") {
    target = raw.target;
  }

  // TextBlock instance
  if (target.box && typeof target.x === "number" && typeof target.y === "number") {
    const p = pad ?? 24;
    const b = target.box;
    return {
      x: target.x + b.x - p,
      y: target.y + b.y - p * 0.6,
      w: Math.max(8, b.w + p * 2),
      h: Math.max(8, b.h + p * 1.2),
      radius: radius ?? 16,
      color,
    };
  }

  // Rect primitive instance
  const uR = target.mat?.uniforms?.uR?.value;
  if (uR && typeof uR.x === "number" && typeof uR.z === "number") {
    const p = pad ?? 0;
    return {
      x: uR.x - p,
      y: uR.y - p,
      w: Math.max(8, uR.z + p * 2),
      h: Math.max(8, uR.w + p * 2),
      radius: radius ?? 12,
      color,
    };
  }

  // Plain rect { x, y, w, h }
  if (
    typeof target.x === "number" &&
    typeof target.y === "number" &&
    typeof target.w === "number" &&
    typeof target.h === "number"
  ) {
    const p = pad ?? 0;
    return {
      x: target.x - p,
      y: target.y - p,
      w: Math.max(8, target.w + p * 2),
      h: Math.max(8, target.h + p * 2),
      radius: radius ?? 16,
      color,
    };
  }

  // Center-anchor shorthand { cx, cy, r? }
  if (typeof target.cx === "number" && typeof target.cy === "number") {
    const r = Math.max(4, target.r ?? 60);
    return {
      x: target.cx - r,
      y: target.cy - r,
      w: r * 2,
      h: r * 2,
      radius: radius ?? r,
      color,
    };
  }

  return null;
}

function toCarrySpec(rect, view, hasHook) {
  const v = view && view.w > 0 && view.h > 0 ? view : DEFAULT_VIEW;
  const x = rect.x;
  const y = rect.y;
  const w = Math.max(8, rect.w);
  const h = Math.max(8, rect.h);
  const u0 = (x - v.x0) / v.w;
  const u1 = (x + w - v.x0) / v.w;
  const vTop = 1 - (y - v.y0) / v.h;
  const vBot = 1 - (y + h - v.y0) / v.h;
  const uvW = Math.max(0.01, u1 - u0);
  const uvH = Math.max(0.01, vTop - vBot);
  return {
    x,
    y,
    w,
    h,
    uv: [u0, vBot, uvW, uvH],
    center: [u0 + uvW * 0.5, vBot + uvH * 0.5],
    radius: clamp((rect.radius ?? 16) / v.h, 0, 0.5),
    color: rect.color || null,
    hasHook,
  };
}

/**
 * Convenience builder returning a carry descriptor around a `TextBlock`.
 */
export function carryFromText(textBlock, pad = 24, extra = {}) {
  return { target: textBlock, pad, ...extra };
}

/**
 * Resolve a scene slot's `carry` protocol (`carry(s, side)`, `carry.out(s)`/`carry.in(s)`,
 * or static object) into normalized virtual and WebGL bottom-up UV coordinates.
 */
export function resolveCarryRect(slot, s, side = "out", view = DEFAULT_VIEW, fallback = DEFAULT_RECT) {
  const inst = slot && slot.inst ? slot.inst : slot;
  const hook = inst && inst.carry;
  let raw = null;
  if (hook) {
    try {
      if (typeof hook === "function") {
        raw = hook.call(inst, s, side);
      } else if (typeof hook[side] === "function") {
        raw = hook[side].call(hook, s);
      } else if (hook[side] && typeof hook[side] === "object") {
        raw = hook[side];
      } else if (typeof hook === "object") {
        raw = hook;
      }
    } catch {
      raw = null;
    }
  }
  const parsed = unwrapCarryRaw(raw);
  if (parsed) return toCarrySpec(parsed, view, true);
  const fb = unwrapCarryRaw(fallback) || DEFAULT_RECT;
  return toCarrySpec(fb, view, false);
}

/**
 * Compute maximum aspect-normalized distance from a UV center `[cx, cy]` to the 4 viewport corners.
 */
export function maxCornerDistance(center, aspect = 16 / 9) {
  const [cx, cy] = center;
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  let best = 0;
  for (const [ux, uy] of corners) {
    const d = Math.hypot((ux - cx) * aspect, uy - cy);
    if (d > best) best = d;
  }
  return best;
}

/**
 * `morph-rect` transition: lifts a rounded region from outgoing scene A's `carry.out`
 * rect and morphs it cleanly into incoming scene B's `carry.in` rect with soft shadow
 * and specular edge accent.
 */
export const morphRect = {
  dur: 1.45,
  create(ctx) {
    const pass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_SDF +
        `
      uniform sampler2D tA, tB;
      uniform vec4 uRectA, uRectB;
      uniform vec3 uRim;
      uniform float uP, uAsp, uRadA, uRadB;

      vec3 sampleBox(sampler2D tex, vec4 r, vec2 localUv){
        vec2 uv = clamp(r.xy + localUv * r.zw, vec2(0.0005), vec2(0.9995));
        return toLin(clamp(texture(tex, uv).rgb, 0., 1.));
      }

      void main(){
        float k = uP < .5 ? 8. * uP*uP*uP*uP : 1. - pow(-2. * uP + 2., 4.) * .5;
        float arc = sin(k * 3.14159265);
        vec4 cur = mix(uRectA, uRectB, k);
        // Subtle lift breathing mid-flight
        vec2 boost = cur.zw * (0.03 * arc);
        cur.xy -= boost * 0.5;
        cur.zw += boost;

        vec2 c = cur.xy + cur.zw * 0.5;
        vec2 halfSz = cur.zw * 0.5;
        vec2 asp = vec2(uAsp, 1.0);
        float rad = min(mix(uRadA, uRadB, k), min(halfSz.x * uAsp, halfSz.y));
        float d = sdRound2((vUv - c) * asp, halfSz * asp, rad);
        float px = 1.0 / max(uRes.y, 1.0);
        float mask = 1.0 - smoothstep(-px * 0.9, px * 0.9, d);

        // Background crossfade in linear light with slight grounding depth behind lifted rect
        float bgFade = smoothstep(0.18, 0.82, k);
        vec3 bgA = toLin(clamp(texture(tA, vUv).rgb, 0., 1.));
        vec3 bgB = toLin(clamp(texture(tB, vUv).rgb, 0., 1.));
        vec3 bg = mix(bgA, bgB, bgFade) * (1.0 - 0.14 * arc);

        // Soft analytic cast shadow under the morphing card
        vec2 shOffset = vec2(0.0, -0.014 * arc);
        float dSh = sdRound2((vUv - c - shOffset) * asp, halfSz * asp, rad);
        float shadow = exp(-max(dSh, 0.0) * 18.0) * 0.42 * arc;
        bg *= (1.0 - shadow * (1.0 - mask));

        // Morphed interior mapped smoothly from rectA -> rectB
        vec2 localUv = (vUv - cur.xy) / max(cur.zw, vec2(1e-4));
        float inFade = smoothstep(0.24, 0.76, k);
        vec3 fg = mix(sampleBox(tA, uRectA, localUv), sampleBox(tB, uRectB, localUv), inFade);

        // Delicate rim highlight peaking mid-flight, zero at endpoints
        float rim = exp(-abs(d) / max(px * 2.6, 0.002)) * arc;
        vec3 col = mix(bg, fg, mask) + uRim * rim * 0.65;
        o = vec4(toSrgb(clamp(col, 0., 1.)), 1.);
      }`,
      {
        tA: null,
        tB: null,
        uRectA: new THREE.Vector4(0.24, 0.26, 0.52, 0.48),
        uRectB: new THREE.Vector4(0.24, 0.26, 0.52, 0.48),
        uRim: new THREE.Vector3(0.45, 0.68, 1.0),
        uP: 0,
        uAsp: 16 / 9,
        uRadA: 0.016,
        uRadB: 0.016,
      }
    );

    return {
      render({ A, B, p, out, a, b, sa, sb }) {
        if (p <= 0.0005) return ctx.gfx.copy(A, out);
        if (p >= 0.9995) return ctx.gfx.copy(B, out);
        const rA = resolveCarryRect(a, sa, "out", ctx.view);
        const rB = resolveCarryRect(b, sb, "in", ctx.view);
        const rim = rB.color || rA.color || [0.55, 0.72, 1.0];
        pass.u.tA.value = A.texture;
        pass.u.tB.value = B.texture;
        pass.u.uRectA.value.set(...rA.uv);
        pass.u.uRectB.value.set(...rB.uv);
        pass.u.uRim.value.set(...rim);
        pass.u.uP.value = p;
        pass.u.uAsp.value = ctx.gfx.aspect;
        pass.u.uRadA.value = rA.radius;
        pass.u.uRadB.value = rB.radius;
        pass.render(out);
      },
    };
  },
};

/**
 * `zoom-through` transition: exponential forward dolly diving straight through
 * outgoing scene A's `carry.out` rectangle until incoming scene B fills the frame.
 */
export const zoomThrough = {
  dur: 1.55,
  create(ctx) {
    const pass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_SDF +
        `
      uniform sampler2D tA, tB;
      uniform vec4 uWin;
      uniform vec3 uRim;
      uniform float uP, uK, uAsp, uRad, uScaleEnd;

      void main(){
        float uScale = pow(uScaleEnd, uK);
        vec2 wc = uWin.xy + uWin.zw * 0.5;
        vec2 wh = uWin.zw * 0.5;
        float denom = max(1e-4, 1.0 - 1.0 / uScaleEnd);
        float centerT = (1.0 - 1.0 / uScale) / denom;
        vec2 curC = mix(vec2(0.5), wc, centerT);

        vec2 uvA = curC + (vUv - 0.5) / uScale;
        vec2 asp = vec2(uAsp, 1.0);
        float rad = min(uRad, min(wh.x * uAsp, wh.y));
        float dScreen = sdRound2((uvA - wc) * asp, wh * asp, rad) * uScale;
        float px = 1.0 / max(uRes.y, 1.0);
        float inside = 1.0 - smoothstep(-px * 0.9, px * 0.9, dScreen);

        vec3 cA = toLin(clamp(texture(tA, clamp(uvA, vec2(0.), vec2(1.))).rgb, 0., 1.));
        // Subtle plunge darkening on outer walls as they rush past the camera
        float wallDim = 1.0 - 0.35 * smoothstep(0.25, 0.95, uK);

        // Incoming scene B stays strictly inside [0, 1] UVs (>= 1.0 zoom settling cleanly to 1.0)
        vec2 winScreenC = 0.5 + (wc - curC) * uScale;
        float bScale = mix(1.14, 1.0, smoothstep(0.05, 1.0, uK));
        vec2 uvB = clamp(winScreenC + (vUv - winScreenC) / bScale, vec2(0.001), vec2(0.999));
        vec3 cB = toLin(clamp(texture(tB, uvB).rgb, 0., 1.));

        float revealB = smoothstep(0.06, 0.44, uP);
        vec3 portalCol = mix(cA, cB, revealB);
        float rimFade = smoothstep(0.0, 0.14, uP) * (1.0 - smoothstep(0.76, 0.98, uP));
        float rim = exp(-abs(dScreen) / max(px * 2.8, 0.0022)) * rimFade;

        vec3 col = mix(cA * wallDim, portalCol, inside) + uRim * rim * 0.72;
        o = vec4(toSrgb(clamp(col, 0., 1.)), 1.);
      }`,
      {
        tA: null,
        tB: null,
        uWin: new THREE.Vector4(0.28, 0.28, 0.44, 0.44),
        uRim: new THREE.Vector3(0.45, 0.68, 1.0),
        uP: 0,
        uK: 0,
        uAsp: 16 / 9,
        uRad: 0.016,
        uScaleEnd: 3.2,
      }
    );

    return {
      render({ A, B, p, out, a, b, sa, sb }) {
        if (p <= 0.0005) return ctx.gfx.copy(A, out);
        if (p >= 0.9995) return ctx.gfx.copy(B, out);
        const rA = resolveCarryRect(a, sa, "out", ctx.view, {
          x: 560,
          y: 315,
          w: 800,
          h: 450,
          radius: 18,
        });
        const rB = resolveCarryRect(b, sb, "in", ctx.view);
        const scaleEnd = Math.min(
          16,
          Math.max(1 / Math.max(rA.uv[2], 0.08), 1 / Math.max(rA.uv[3], 0.08)) * 1.18
        );
        const rim = rA.color || rB.color || [0.55, 0.72, 1.0];
        pass.u.tA.value = A.texture;
        pass.u.tB.value = B.texture;
        pass.u.uWin.value.set(...rA.uv);
        pass.u.uRim.value.set(...rim);
        pass.u.uP.value = p;
        pass.u.uK.value = ease.io3(invRange(p, 0, 1));
        pass.u.uAsp.value = ctx.gfx.aspect;
        pass.u.uRad.value = rA.radius;
        pass.u.uScaleEnd.value = scaleEnd;
        pass.render(out);
      },
    };
  },
};

/**
 * `iris` transition: aspect-corrected radial aperture growing organically out of
 * outgoing scene A's carry anchor (or incoming scene B's anchor / canvas center).
 */
export const iris = {
  dur: 1.35,
  create(ctx) {
    const pass = ctx.gfx.pass(
      GLSL_COLOR +
        `
      uniform sampler2D tA, tB;
      uniform vec2 uCenter;
      uniform vec3 uRim;
      uniform float uP, uAsp, uMaxR;

      void main(){
        vec2 q = (vUv - uCenter) * vec2(uAsp, 1.0);
        float dist = length(q);
        float rad = mix(0.0, uMaxR, uP);
        float d = dist - rad;
        float px = 1.0 / max(uRes.y, 1.0);
        float mask = 1.0 - smoothstep(-px * 1.2, px * 1.2, d);
        float edge = sin(uP * 3.14159265);

        // Subtle outward refractive push right along the advancing lip in scene A
        float lens = exp(-abs(d) * 32.0) * edge;
        vec2 dir = normalize(q + vec2(1e-5)) / vec2(uAsp, 1.0);
        vec2 uvA = clamp(vUv + dir * lens * 0.018, vec2(0.), vec2(1.));
        vec3 cA = toLin(clamp(texture(tA, uvA).rgb, 0., 1.));

        // Subtle settling pull-back inside incoming scene B (keeps UVs strictly within [0, 1])
        float bScale = mix(1.06, 1.0, smoothstep(0.0, 1.0, uP));
        vec2 uvB = clamp(uCenter + (vUv - uCenter) / bScale, vec2(0.001), vec2(0.999));
        vec3 cB = toLin(clamp(texture(tB, uvB).rgb, 0., 1.));

        float rim = exp(-abs(d) / max(px * 2.5, 0.002)) * edge;
        vec3 col = mix(cA, cB, mask) + uRim * rim * 0.58;
        o = vec4(toSrgb(clamp(col, 0., 1.)), 1.);
      }`,
      {
        tA: null,
        tB: null,
        uCenter: new THREE.Vector2(0.5, 0.5),
        uRim: new THREE.Vector3(0.55, 0.72, 1.0),
        uP: 0,
        uAsp: 16 / 9,
        uMaxR: 1.2,
      }
    );

    return {
      render({ A, B, p, out, a, b, sa, sb }) {
        if (p <= 0.0005) return ctx.gfx.copy(A, out);
        if (p >= 0.9995) return ctx.gfx.copy(B, out);
        const rA = resolveCarryRect(a, sa, "out", ctx.view, { cx: 960, cy: 540, r: 40 });
        const rB = resolveCarryRect(b, sb, "in", ctx.view, { cx: 960, cy: 540, r: 40 });
        const chosen = rA.hasHook ? rA : rB.hasHook ? rB : rA;
        const asp = ctx.gfx.aspect;
        const maxR = maxCornerDistance(chosen.center, asp) + 0.04;
        const rim = chosen.color || rB.color || [0.55, 0.72, 1.0];
        pass.u.tA.value = A.texture;
        pass.u.tB.value = B.texture;
        pass.u.uCenter.value.set(chosen.center[0], chosen.center[1]);
        pass.u.uRim.value.set(...rim);
        pass.u.uP.value = smoother(p);
        pass.u.uAsp.value = asp;
        pass.u.uMaxR.value = maxR;
        pass.render(out);
      },
    };
  },
};
