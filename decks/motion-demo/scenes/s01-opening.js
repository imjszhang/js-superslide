/**
 * Scene 01 — Opening:
 * - Demonstrates `spring`, `springVel` (subtle squash-and-stretch settle),
 *   and `handFloat` whose `weight` smoothly decays to 0 during the reading hold.
 */

import { clamp, ease, handFloat, invLerp, spring, springVel } from "superslide";
import { createBackdropPass, createEdgeTrigger } from "superslide/recipes";

export const opening = {
  id: "opening",
  title: "Physics & Rest",
  hud: { color: "#8ba0c4", font: "monoMed", alpha: 0.75 },
  beats: [
    { dur: 1.5, delay: 0.1, hold: 2.1 },
  ],
  notes: [
    "开场展示二阶阻尼弹簧（spring / springVel）入场与静止期自动归零的手持浮动（handFloat）。",
  ],
  create(ctx) {
    const backdrop = createBackdropPass(ctx.gfx, {
      style: "radial",
      colorA: "#070b14",
      colorB: "#101b33",
      accent: "#3b82f6",
      grain: 0.025,
    });
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const kicker = ctx.text("01 / PHYSICS MOTION + DUCKING", {
      x: 160,
      y: 250,
      size: 24,
      font: "monoMed",
      color: "#7aa7ff",
      tracking: 0.14,
    });

    const headline = ctx.text("Every Beat Carries\nInto the Next.", {
      x: 160,
      y: 340,
      size: 108,
      font: "displayBold",
      color: "#f4f7ff",
      leading: 1.06,
      tracking: -0.03,
      maxWidth: 1480,
    });

    const subtitle = ctx.text(
      "Stateless f(t) springs, spring-chased focus frames, lead-timed 3D cameras, and sidechain-ducked procedural audio.",
      {
        x: 160,
        y: 650,
        size: 32,
        font: "text",
        color: "#b4c3de",
        leading: 1.45,
        maxWidth: 1120,
      }
    );

    const pill = new ctx.Rect({
      x: 160,
      y: 800,
      w: 0,
      h: 4,
      color: "#4f8cff",
    });

    ov.add(pill, kicker, headline, subtitle);

    return {
      enter() {
        cues.reset();
      },
      update(s) {
        const tau = Math.max(0, s.t - 0.12);
        const k = spring(tau, 0.58, 17);
        const vel = springVel(tau, 0.58, 17);
        const squash = clamp(vel * 0.012, -0.04, 0.06);

        // Handheld breathing eases to exact zero during reading hold
        const holdWeight = 1 - ease.io3(invLerp(1.1, 1.85, s.t));
        const hf = handFloat(s.t, { ampX: 8, ampY: 5, weight: holdWeight, seed: 3 });

        cues.once("click1", s.p[0] > 0.08, () => ctx.sfx("click", { gain: 0.5 }), s);
        cues.once("chime1", s.p[0] > 0.45, () => ctx.sfx("chime", { gain: 0.35 }), s);

        kicker.show(clamp(s.p[0] * 1.8), { style: "fade", by: "glyph", stagger: 0.25 });
        headline.x = 160 + hf.x;
        headline.y = 340 + (1 - k) * 44 + hf.y;
        headline.show(clamp(s.p[0] * 1.35), { style: "rise", by: "word", stagger: 0.3 });
        headline.mesh.scale.set(1 - squash * 0.4, 1 + squash, 1);

        subtitle.x = 160 + hf.x * 0.5;
        subtitle.y = 650 + hf.y * 0.5;
        subtitle.show(invLerp(0.32, 0.95, s.p[0]), { style: "fade", by: "line", stagger: 0.25 });

        const barW = 420 * spring(Math.max(0, s.t - 0.45), 0.72, 14);
        pill.set(160 + hf.x * 0.4, 790 + hf.y * 0.4, Math.max(2, barW), 4).alpha(clamp(s.p[0] * 2));
      },
      render(out, s) {
        backdrop.render(out, s);
        ov.render(out);
      },
    };
  },
};
