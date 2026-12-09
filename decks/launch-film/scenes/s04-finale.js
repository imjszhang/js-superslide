/**
 * Act 04 — Paper Resolve (`iris` radial aperture out of Act 03's warm core):
 * - Opens abruptly from dark HDR energy into serene warm archival `paper`.
 * - Crisp `js-superslide` wordmark settles cleanly via `spring`; a single vermilion
 *   `SelectBox.chase` glides down to frame the repository URL and holds dead still.
 */

import { clamp, ease, invLerp, spring } from "superslide";
import { createBackdropPass, createEdgeTrigger, resolveTheme } from "superslide/recipes";

export const finaleScene = {
  id: "finale",
  title: "js-superslide",
  enterWith: "iris",
  hud: false,
  beats: [{ dur: 1.35, delay: 0.45, hold: 2.6 }],
  notes: [
    "从 3D 光核通过 iris 径向展开为暖纸极简浅色画布，SelectBox.chase 定格仓库地址并留足安静收尾。",
  ],
  create(ctx) {
    const th = resolveTheme("paper");
    const backdrop = createBackdropPass(ctx.gfx, {
      style: "radial",
      colorA: th.bgB,
      colorB: th.bgA,
      accent: th.accent,
      grain: 0.014,
    });
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const tick = new ctx.Rect({ x: 936, y: 318, w: 48, h: 4, color: th.accent, order: 2 });

    const kicker = ctx.text("ONE HTML FILE   ·   ONE COMMAND   ·   MIT", {
      x: 960,
      y: 368,
      size: 23,
      font: "monoMed",
      color: th.accent,
      align: "center",
      valign: "middle",
      tracking: 0.16,
    });

    const wordmark = ctx.text("js-superslide", {
      x: 960,
      y: 492,
      size: 132,
      font: "displayBold",
      color: th.ink,
      align: "center",
      valign: "middle",
      tracking: -0.04,
    });

    const tagline = ctx.text("Motion-film craft for GPU presentations.", {
      x: 960,
      y: 604,
      size: 36,
      font: "text",
      color: th.muted,
      align: "center",
      valign: "middle",
    });

    const repo = ctx.text("github.com/imjszhang/js-superslide", {
      x: 960,
      y: 716,
      size: 30,
      font: "monoMed",
      color: "#221f1a",
      align: "center",
      valign: "middle",
      tracking: 0.01,
    });

    const lockBox = new ctx.SelectBox({
      color: th.accent,
      handle: 8,
      line: 2.4,
      knob: true,
      glow: 0.12,
    });

    ov.add(tick, kicker, wordmark, tagline, repo, lockBox);

    return {
      carry: {
        in() {
          return { cx: 960, cy: 492, r: 40, color: th.accent };
        },
      },
      enter() {
        cues.reset();
      },
      update(s) {
        const p = s.p[0];
        const k = spring(Math.max(0, p * 1.4), 0.76, 17);
        const tickW = 52 * ease.out3(clamp(p * 2.4));
        tick.set(960 - tickW * 0.5, 318, Math.max(2, tickW), 4).alpha(clamp(p * 2.6));

        kicker.show(clamp(p * 2.0), { style: "fade" });
        wordmark.y = 492 + (1 - k) * 28;
        wordmark.show(clamp(p * 1.25), { style: "rise", by: "glyph", stagger: 0.24 });
        tagline.show(invLerp(0.28, 0.82, p), { style: "fade" });
        repo.show(invLerp(0.42, 0.92, p), { style: "fade" });

        // Crisp hop from wordmark down onto repository URL, then complete stillness
        const hopT = s.since(0) - 0.45;
        lockBox
          .chase(
            Math.max(0, hopT),
            [
              { t: 0, target: wordmark, pad: 24 },
              { t: 0.88, target: repo, pad: 20 },
            ],
            { zeta: 0.66, omega: 20, glowBase: 0.1, glowPulse: 0.32 }
          )
          .alpha(ease.out3(invLerp(0.18, 0.55, p)));

        cues.once("lock", hopT >= 0.88, () => ctx.sfx("select", { gain: 0.44, pitch: 0.96 }), s);
      },
      render(out, s) {
        backdrop.render(out, s);
        ov.render(out);
      },
    };
  },
};
