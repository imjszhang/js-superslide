/**
 * Scene 02 — SelectBox.chase & Rhythm Carry:
 * - Demonstrates one persistent SelectBox spring-chasing across 3 capability cards
 *   with arrival glow pulse and a `chase()`-driven progress bar.
 */

import { chase, clamp, ease, invLerp } from "superslide";
import { createBackdropPass, createEdgeTrigger } from "superslide/recipes";

export const chaseScene = {
  id: "chase",
  title: "SelectBox Chase",
  enterWith: "morph-rect",
  hud: { color: "#8ba0c4", font: "monoMed", alpha: 0.75 },
  beats: [
    { dur: 1.0, hold: 0.7 },
    { dur: 1.0, hold: 0.7 },
    { dur: 1.0, hold: 1.6 },
  ],
  notes: [
    "一个 SelectBox 通过弹簧追随（SelectBox.chase）在三张能力卡片之间连续跃迁，避免淡入淡出的割裂感。",
  ],
  create(ctx) {
    const backdrop = createBackdropPass(ctx.gfx, {
      style: "grid",
      colorA: "#080d18",
      colorB: "#101b30",
      accent: "#3d7bff",
      grain: 0.02,
      gridScale: 10,
    });
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const header = ctx.text("02 / CONTINUOUS FOCUS CARRY", {
      x: 150,
      y: 120,
      size: 24,
      font: "monoMed",
      color: "#7aa7ff",
      tracking: 0.14,
    });

    const title = ctx.text("One Box. Three Beats. Zero Cuts.", {
      x: 150,
      y: 185,
      size: 64,
      font: "displayBold",
      color: "#f4f7ff",
      tracking: -0.025,
    });

    const cardSpecs = [
      {
        num: "01",
        head: "Damped Springs",
        body: "Closed-form underdamped, critical & overdamped curves with analytical velocity.",
        x: 150,
      },
      {
        num: "02",
        head: "Lead Camera",
        body: "Keyframed 3D cameraTrack with lead anticipation, handFloat, and impact shake.",
        x: 710,
      },
      {
        num: "03",
        head: "Clean Headroom",
        body: "Sidechain ducking under impacts plus 240 Hz high-pass separation on UI foley.",
        x: 1270,
      },
    ];

    const cardRects = [];
    const cardTexts = [];
    for (let i = 0; i < cardSpecs.length; i++) {
      const c = cardSpecs[i];
      const bg = new ctx.Rect({
        x: c.x,
        y: 340,
        w: 500,
        h: 410,
        color: "#111a2e",
      });
      const border = new ctx.Rect({
        x: c.x,
        y: 340,
        w: 500,
        h: 4,
        color: "#2b467a",
      });
      const numTb = ctx.text(c.num, {
        x: c.x + 36,
        y: 388,
        size: 28,
        font: "monoMed",
        color: "#6b9eff",
      });
      const headTb = ctx.text(c.head, {
        x: c.x + 36,
        y: 455,
        size: 40,
        font: "displayBold",
        color: "#f5f8ff",
        maxWidth: 428,
      });
      const bodyTb = ctx.text(c.body, {
        x: c.x + 36,
        y: 540,
        size: 25,
        font: "text",
        color: "#a7b7d4",
        leading: 1.48,
        maxWidth: 428,
      });
      cardRects.push({ bg, border, rect: { x: c.x, y: 340, w: 500, h: 410 } });
      cardTexts.push({ numTb, headTb, bodyTb });
      ov.add(bg, border, numTb, headTb, bodyTb);
    }

    const railBg = new ctx.Rect({ x: 150, y: 830, w: 1620, h: 4, color: "#1d2942" });
    const railFill = new ctx.Rect({ x: 150, y: 830, w: 540, h: 4, color: "#4d88ff" });
    ov.add(railBg, railFill);

    const focusBox = new ctx.SelectBox({
      color: "#4d88ff",
      handle: 9,
      line: 2.6,
      knob: false,
      glow: 0.2,
      fill: 0.06,
    });
    ov.add(header, title, focusBox);

    const chaseKeys = [
      { t: 0, target: cardRects[0].rect, pad: 10 },
      { t: 10, target: cardRects[1].rect, pad: 10 },
      { t: 20, target: cardRects[2].rect, pad: 10 },
    ];

    return {
      enter() {
        cues.reset();
      },
      update(s) {
        header.show(clamp(s.p[0] * 1.8), { style: "fade", by: "glyph", stagger: 0.2 });
        title.show(clamp(s.p[0] * 1.4), { style: "rise", by: "word", stagger: 0.3 });

        const vt =
          s.beat === 0 ? s.p[0] : s.beat === 1 ? 10 + s.since(1) : 20 + s.since(2);

        focusBox
          .chase(vt, chaseKeys, {
            zeta: 0.56,
            omega: 22,
            glowBase: 0.22,
            glowPulse: 0.65,
            pulseDecay: 6,
          })
          .alpha(clamp(s.p[0] * 3));

        const railW = chase(
          vt,
          [
            [0, 540],
            [10, 1080],
            [20, 1620],
          ],
          { zeta: 0.65, omega: 18 }
        );
        railFill.set(150, 830, Math.max(4, railW), 4).alpha(clamp(s.p[0] * 2));
        railBg.alpha(clamp(s.p[0] * 2));

        cues.once("b0", s.beat >= 0 && s.p[0] > 0.15, () => ctx.sfx("select", { gain: 0.55 }), s);
        cues.once("b1", s.beat >= 1 && s.since(1) > 0.02, () => ctx.sfx("select", { gain: 0.6, pitch: 1.08 }), s);
        cues.once("b2", s.beat >= 2 && s.since(2) > 0.02, () => ctx.sfx("select", { gain: 0.65, pitch: 1.16 }), s);

        for (let i = 0; i < 3; i++) {
          const active = s.beat === i ? 1 : 0.48;
          const pReveal = i === 0 ? clamp(s.p[0] * 1.5) : clamp(s.p[0] * 1.5 - 0.15 * i);
          cardRects[i].bg.alpha(pReveal * 0.9);
          cardRects[i].border
            .color(s.beat === i ? "#5a96ff" : "#253b66")
            .alpha(pReveal);
          cardTexts[i].numTb.alpha = active;
          cardTexts[i].numTb.show(pReveal, { style: "fade" });
          cardTexts[i].headTb.alpha = s.beat === i ? 1 : 0.72;
          cardTexts[i].headTb.show(pReveal, { style: "rise", by: "word", stagger: 0.2 });
          cardTexts[i].bodyTb.alpha = s.beat === i ? 1 : 0.72;
          cardTexts[i].bodyTb.show(invLerp(0.15, 0.9, pReveal), { style: "fade" });
        }
      },
      render(out, s) {
        backdrop.render(out, s);
        ov.render(out);
      },
    };
  },
};
