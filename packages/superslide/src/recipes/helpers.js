/**
 * Choreography and shader backdrop helpers for agent-authored slides.
 */

import * as THREE from "three";
import { hexToRgb } from "../math.js";
import { GLSL_NOISE, GLSL_COLOR } from "../glsl.js";

/**
 * Edge-triggered cue helper (ideal for firing SFX once when a beat crosses a threshold).
 * Automatically resets when scene enters or when scrubbing backward.
 */
export function createEdgeTrigger() {
  const fired = new Set();
  return {
    reset() {
      fired.clear();
    },
    once(key, condition, fn, s) {
      if (!condition) {
        if (s && s.dir < 0) fired.delete(key);
        return false;
      }
      if (fired.has(key)) return false;
      fired.add(key);
      if (fn) fn();
      return true;
    },
  };
}

/**
 * Create a fast GPU procedural backdrop shader pass.
 * Styles: "gradient" | "radial" | "grid" | "aurora"
 */
export function createBackdropPass(
  gfx,
  {
    style = "radial",
    colorA = "#0b0e14",
    colorB = "#182133",
    accent = "#4d7cff",
    grain = 0.025,
    gridScale = 24,
  } = {}
) {
  const mode =
    style === "grid" ? 2 : style === "aurora" ? 3 : style === "gradient" ? 0 : 1;

  const pass = gfx.pass(
    GLSL_NOISE +
      GLSL_COLOR +
      `
    uniform vec3 uA, uB, uAcc;
    uniform vec2 uMouse;
    uniform float uMode, uGrain, uGrid;
    void main(){
      vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
      vec2 p = (vUv - .5) * asp;
      vec3 a = toLin(uA), b = toLin(uB), acc = toLin(uAcc);
      vec3 c;
      if(uMode < .5){
        float g = clamp(vUv.y + .06 * uMouse.y, 0., 1.);
        c = mix(a, b, smoothstep(0., 1., g));
      } else if(uMode < 1.5){
        vec2 m = vec2(uMouse.x, uMouse.y) * .12;
        float r = length((vUv - .5 - m) * asp);
        c = mix(b, a, smoothstep(.05, 1.05, r));
        c += acc * .06 * exp(-r * 2.4);
      } else if(uMode < 2.5){
        float r = length(p);
        c = mix(b, a, smoothstep(.1, 1.2, r));
        vec2 g = abs(fract(p * uGrid * .5 - .5) - .5) / max(fwidth(p * uGrid * .5), vec2(1e-4));
        float line = 1. - min(min(g.x, g.y), 1.);
        c += mix(b, acc, .35) * line * .14 * smoothstep(1.25, .15, r);
      } else {
        float t = uTime * .18;
        float n1 = fbm(p * 1.4 + vec2(t, -t * .6) + uMouse * .15);
        float n2 = fbm(p * 2.4 - vec2(t * .8, t * .4) + n1 * 1.1);
        c = mix(a, b, smoothstep(.2, .85, n1));
        c += acc * .22 * smoothstep(.45, .95, n2) * smoothstep(1.2, .1, length(p));
      }
      if(uGrain > 0.){
        float gn = hash13(vec3(gl_FragCoord.xy, fract(uTime * 3.1) * 71.)) - .5;
        c += gn * uGrain * .25;
      }
      o = vec4(toSrgb(max(c, 0.)), 1.);
    }`,
    {
      uA: new THREE.Vector3(...hexToRgb(colorA)),
      uB: new THREE.Vector3(...hexToRgb(colorB)),
      uAcc: new THREE.Vector3(...hexToRgb(accent)),
      uMouse: new THREE.Vector2(),
      uMode: mode,
      uGrain: grain,
      uGrid: gridScale,
    }
  );

  return {
    pass,
    render(out, s) {
      pass.u.uTime.value = s ? s.t : 0;
      if (s && s.mouse) pass.u.uMouse.value.set(s.mouse.x, s.mouse.y);
      pass.render(out);
    },
    dispose() {
      pass.dispose();
    },
  };
}
