/**
 * Procedural Ocean Horizon Scene:
 * - Entered via the 3D Origami Paper-Boat Fold ("fold") transition!
 * - Implements anchor(s) so the folded paper boat lands exactly onto the sea horizon.
 */

import * as THREE from "three";
import { clamp, ease, GLSL_NOISE, GLSL_COLOR } from "superslide";

export const horizon = {
  id: "horizon",
  title: "Origami Fold & Anchor",
  enterWith: "fold",
  hud: { color: "#f6ebd8", font: "monoMed", alpha: 0.8 },
  beats: [{ dur: 2.6, delay: 1.2, hold: 4.0 }],
  notes: [
    "上一页通过 fold 转场被实时折叠成 3D 纸船，并依靠本页暴露的 anchor() 协议精准降落到海面坐标。",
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
    const kicker = ctx.text("03 / SPATIAL TRANSITION PROTOCOL", {
      x: 130,
      y: 130,
      size: 26,
      font: "monoMed",
      color: "#ffd199",
      tracking: 0.12,
    });
    const head = ctx.text("转场不是特效贴片，\n而是场景之间的空间连续性。", {
      x: 130,
      y: 230,
      size: 74,
      font: "displayBold",
      color: "#fff8ee",
      leading: 1.18,
      maxWidth: 1400,
    });
    const note = ctx.text(
      "fold 转场读取场景暴露的 anchor(s) 坐标，将上一页折叠为真实阴影纸船并精准落位海面。",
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
      anchor(s) {
        return {
          x: 960,
          y: 678 - Math.sin((s?.t || 0) * 1.8) * 5,
          size: 260,
          angle: Math.sin((s?.t || 0) * 1.3) * 0.03,
        };
      },
      update(s) {
        seaPass.u.uTime.value = s.t;
        seaPass.u.uMouse.value.set(s.mouse.x, s.mouse.y);
        seaPass.u.uBoat.value = ease.out3(clamp((s.enter - 0.88) / 0.12));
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
