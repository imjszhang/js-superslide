/**
 * Procedural Ocean Horizon Scene:
 * - Entered via custom `createShaderTransition` ("horizon-sweep").
 * - Showcases a linear-HDR GLSL sunset sea shader combined with crisp Overlay typography.
 */

import * as THREE from "three";
import { clamp, GLSL_NOISE, GLSL_COLOR } from "superslide";

export const horizon = {
  id: "horizon",
  title: "Custom Shader Transition",
  enterWith: "horizon-sweep",
  hud: { color: "#f6ebd8", font: "monoMed", alpha: 0.8 },
  beats: [{ dur: 2.6, delay: 0.6, hold: 4.0 }],
  notes: [
    "上一页通过 createShaderTransition 自定义的 horizon-sweep 暖色地平线扫光转场进入，演示如何按主题发明专属转场。",
  ],
  create(ctx) {
    const seaPass = ctx.gfx.pass(
      GLSL_NOISE +
        GLSL_COLOR +
        `
      uniform vec2 uMouse;
      uniform float uBoat;
      void main(){
        vec2 uv = vUv;
        float h = .46 + .02 * uMouse.y;
        vec3 skyTop = vec3(.04, .09, .18);
        vec3 skyHor = vec3(.86, .52, .26);
        vec3 col;
        if(uv.y >= h){
          float k = clamp((uv.y - h) / (1. - h), 0., 1.);
          col = mix(skyHor, skyTop, pow(k, .58));
          vec2 sunP = (uv - vec2(.5 + uMouse.x * .04, h + .07)) * vec2(uRes.x / max(uRes.y, 1.), 1.);
          float sun = exp(-length(sunP) * 9.5) * 1.15 + smoothstep(.055, .048, length(sunP)) * 1.4;
          col += vec3(1., .82, .52) * sun;
        } else {
          float depth = clamp((h - uv.y) / h, 0., 1.);
          float z = .18 / max(depth + .025, .025);
          vec2 wp = vec2((uv.x - .5) * z * 1.6, z - uTime * .9);
          float w = fbm(wp * 1.4) - .5;
          vec3 deep = vec3(.02, .06, .12);
          vec3 refl = mix(vec3(.07, .16, .24), skyHor * .9, exp(-depth * 3.2));
          float glint = pow(max(0., 1. - abs(uv.x - .5 - uMouse.x * .04 - w * .12) * (5. + depth * 12.)), 4.);
          col = mix(refl, deep, pow(depth, .7)) + vec3(1., .76, .45) * glint * (.55 + .45 * smoothstep(.0, .25, w));
        }
        // Subtle stylized paper boat silhouette on the sea after fold lands
        vec2 bp = (uv - vec2(.5, .37 + sin(uTime * 1.8) * .005)) * vec2(uRes.x / max(uRes.y, 1.), 1.);
        float hull = step(abs(bp.x), .085 - max(0., -bp.y) * 1.4) * step(-.03, bp.y) * step(bp.y, .002);
        float sail = step(abs(bp.x), .055 - max(0., bp.y) * .85) * step(.0, bp.y) * step(bp.y, .062);
        float boat = clamp(hull + sail, 0., 1.) * uBoat;
        vec3 boatCol = mix(vec3(.88, .85, .80), vec3(.98, .92, .82), step(0., bp.x));
        col = mix(col, boatCol, boat);
        o = vec4(toSrgb(clamp(col, 0., 1.)), 1.);
      }`,
      { uMouse: new THREE.Vector2(), uBoat: 0 }
    );

    const ov = ctx.overlay();
    const kicker = ctx.text("03 / CUSTOM TRANSITION FACTORY", {
      x: 130,
      y: 130,
      size: 26,
      font: "monoMed",
      color: "#ffd199",
      tracking: 0.12,
    });
    const head = ctx.text("转场不是固定模板，\n而是每个主题自创的视觉语法。", {
      x: 130,
      y: 230,
      size: 74,
      font: "displayBold",
      color: "#fff8ee",
      leading: 1.18,
      maxWidth: 1400,
    });
    const note = ctx.text(
      "createShaderTransition() 让模型用几行 GLSL + 声明式 Foley 即可为当前主题发明专属转场。",
      {
        x: 130,
        y: 940,
        size: 30,
        font: "text",
        color: "#e6d8c3",
        maxWidth: 1200,
      }
    );
    ov.add(kicker, head, note);

    return {
      update(s) {
        seaPass.u.uTime.value = s.t;
        seaPass.u.uMouse.value.set(s.mouse.x, s.mouse.y);
        seaPass.u.uBoat.value = 0;
        kicker.show(clamp(s.p[0] * 1.6), { style: "fade", by: "glyph", stagger: 0.25 });
        head.show(s.p[0], { style: "rise", by: "word", stagger: 0.35 });
        note.show(clamp(s.p[0] * 1.4 - 0.3), { style: "blur", by: "line", stagger: 0.3 });
      },
      render(out) {
        seaPass.render(out);
        ov.render(out);
      },
    };
  },
};
