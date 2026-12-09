/**
 * Scene 04 — Zoom-Through & Calm Resolve:
 * - Entered via `zoom-through` neutral transition.
 * - Settles with a calm `SelectBox.chase` lock onto the closing CTA and a quiet reading hold.
 */

import { clamp, ease, invLerp, spring } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

export const resolve = {
  id: "resolve",
  title: "Quiet Resolve",
  enterWith: "zoom-through",
  hud: { color: "#68707d", font: "monoMed", alpha: 0.8 },
  beats: [{ dur: 1.5, delay: 1.5, hold: 2.2 }],
  notes: [
    "通过 zoom-through 转场承接上一个 3D 场景，并在安静的高对比浅色画布上用 SelectBox.chase 定格收尾。",
  ],
  create(ctx) {
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const bg = new ctx.Rect({ color: "#f6f5f1", order: -10 });
    const kicker = ctx.text("04 / CRAFTED IN ONE FILE", {
      x: 960,
      y: 350,
      size: 24,
      font: "monoMed",
      color: "#2b5cff",
      align: "center",
      valign: "middle",
      tracking: 0.14,
    });
    const title = ctx.text("Deterministic Motion.\nZero-Asset Audio.", {
      x: 960,
      y: 495,
      size: 84,
      font: "displayBold",
      color: "#111318",
      align: "center",
      valign: "middle",
      leading: 1.12,
      tracking: -0.03,
    });
    const cta = ctx.text("node cli/superslide.js verify decks/motion-demo", {
      x: 960,
      y: 675,
      size: 30,
      font: "monoMed",
      color: "#434c5e",
      align: "center",
      valign: "middle",
    });

    const box = new ctx.SelectBox({
      color: "#2b5cff",
      handle: 8,
      line: 2.4,
      knob: true,
      glow: 0.15,
    });

    ov.add(bg, kicker, title, cta, box);

    return {
      anchor(s) {
        return {
          x: 960,
          y: 210 - Math.sin((s?.t || 0) * 1.6) * 4,
          size: 210,
          angle: Math.sin((s?.t || 0) * 1.1) * 0.025,
        };
      },
      enter() {
        cues.reset();
      },
      update(s) {
        const v = ctx.view;
        bg.set(v.x0, v.y0, v.w, v.h);

        const k = spring(Math.max(0, s.p[0] * 1.8), 0.72, 16);
        kicker.show(clamp(s.p[0] * 2), { style: "fade" });
        title.y = 495 + (1 - k) * 26;
        title.show(s.p[0], { style: "rise", by: "word", stagger: 0.3 });
        cta.show(invLerp(0.35, 0.95, s.p[0]), { style: "fade" });

        // SelectBox hops smoothly from title onto CTA command as the scene resolves
        box
          .chase(
            s.p[0],
            [
              { t: 0, target: title, pad: 24 },
              { t: 0.65, target: cta, pad: 20 },
            ],
            { zeta: 0.64, omega: 18, glowPulse: 0.35 }
          )
          .alpha(ease.out3(clamp(s.p[0] * 2.2)));

        cues.once("lock", s.p[0] >= 0.65, () => ctx.sfx("select", { gain: 0.45 }), s);
      },
      render(out) {
        ov.render(out);
      },
    };
  },
};
