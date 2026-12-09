/**
 * Closing Finale Slide:
 * - Entered via "line" transition (vertical squash into glowing horizontal string -> unfold)
 * - Pays subtle homage to The Last Boring Slide with a clean SelectBox & 1-degree closing tilt!
 */

import * as THREE from "three";
import { clamp, ease, invLerp } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

export const finale = {
  id: "finale",
  title: "Ready for Agents",
  enterWith: "line",
  hud: { color: "#68707d", font: "monoMed", alpha: 0.85 },
  beats: [
    { dur: 2.0, hold: 3.5 },
    { dur: 3.2, hold: 6.0 },
  ],
  notes: [
    "通过 line（光弦折叠）转场回到极简纯净的收尾画面。",
    "第二拍用 SelectBox 框住核心口号，并微微倾斜一度，向原版 The Last Boring Slide 致敬。",
  ],
  create(ctx) {
    const rt = ctx.gfx.target({});
    const bgOv = ctx.overlay();
    const fgOv = ctx.overlay();
    const cues = createEdgeTrigger();

    const bg = new ctx.Rect({ color: "#f6f5f1", order: -10 });
    const title = ctx.text("Ready for your next Agent deck.", {
      x: 960,
      y: 485,
      size: 80,
      font: "displayBold",
      color: "#111318",
      align: "center",
      valign: "middle",
      tracking: -0.03,
    });
    const sub = ctx.text("npm run build -- --thumbs  ·  npm run verify", {
      x: 960,
      y: 625,
      size: 32,
      font: "monoMed",
      color: "#5b6475",
      align: "center",
      valign: "middle",
    });
    bgOv.add(bg, title, sub);

    const box = new ctx.SelectBox({
      color: "#2b5cff",
      handle: 9,
      line: 2.4,
      knob: true,
    });
    fgOv.add(box);

    const tiltPass = ctx.gfx.pass(
      `uniform sampler2D tA; uniform float uAng, uScale;
       void main(){
         float asp = uRes.x / max(uRes.y, 1.);
         vec2 p = (vUv - .5) * vec2(asp, 1.);
         float c = cos(uAng), s = sin(uAng);
         p = mat2(c, -s, s, c) * p / uScale;
         vec2 uv = p / vec2(asp, 1.) + .5;
         if(any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))){
           o = vec4(.07, .08, .11, 1.);
         } else {
           o = texture(tA, uv);
         }
       }`,
      { tA: null, uAng: 0, uScale: 1 }
    );

    let tilt = 0;

    return {
      enter() {
        cues.reset();
      },
      update(s) {
        const v = ctx.view;
        bg.set(v.x0, v.y0, v.w, v.h);
        title.show(s.p[0], { style: "rise", by: "word", stagger: 0.35 });
        sub.show(invLerp(0.35, 1, s.p[0]), { style: "fade", by: "glyph", stagger: 0.2 });

        const p1 = s.p[1];
        cues.once("sel", p1 > 0.05, () => ctx.sfx("select", { gain: 0.6 }), s);
        const selAppear = ease.outBack(clamp(p1 * 2.5), 2.0);
        const tiltK = ease.io4(invLerp(0.45, 1.0, p1));
        tilt = tiltK;
        const ang = (-tiltK * Math.PI) / 180;
        const sc = 1 - 0.035 * tiltK;

        tiltPass.u.uAng.value = ang;
        tiltPass.u.uScale.value = sc;

        const pad = 28;
        const bx = title.x + title.box.x - pad;
        const by = title.y + title.box.y - pad * 0.7;
        const bw = title.box.w + pad * 2;
        const bh = title.box.h + pad * 1.4;

        // Scale box with the 1-degree slide tilt
        const cx = 960;
        const cy = 540;
        box
          .set(
            cx + (bx - cx) * sc,
            cy + (by - cy) * sc,
            bw * sc,
            bh * sc,
            -ang
          )
          .alpha(clamp(p1 * 4))
          .size(Math.max(0.05, selAppear));
      },
      render(out) {
        if (tilt <= 0.001) {
          bgOv.render(out);
          fgOv.render(out);
          return;
        }
        bgOv.render(rt);
        tiltPass.u.tA.value = rt.texture;
        tiltPass.render(out);
        fgOv.render(out);
      },
    };
  },
};
