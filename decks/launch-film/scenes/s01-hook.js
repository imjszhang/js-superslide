/**
 * Act 01 — Hook (`ember` mood):
 * - Opens on a dead-clean statement that lands with damped spring squash-and-stretch.
 * - Beat 1 lifts the headline and draws a glowing terminal prompt bar typing
 *   `superslide new launch-film` with tactile high-passed key ticks.
 * - Exposes `carry.out()` locked onto the exact prompt bar so `morph-rect`
 *   physically lifts the command bar into Act 02's first card.
 */

import { clamp, ease, handFloat, invLerp, spring, springVel, GLSL_COLOR, GLSL_HASH } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

const CMD = "superslide new launch-film";
const BAR = { x: 440, y: 612, w: 1040, h: 112 };

function drawPromptChrome(c, w, h, glowAmt) {
  c.clearRect(0, 0, w, h);
  const r = 18;
  c.save();
  c.beginPath();
  c.roundRect(4, 4, w - 8, h - 8, r);
  const bg = c.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "rgba(26, 17, 13, 0.94)");
  bg.addColorStop(1, "rgba(17, 12, 10, 0.96)");
  c.fillStyle = bg;
  c.fill();

  // Warm inner highlight along the top lip
  const topGlow = c.createLinearGradient(0, 4, 0, 38);
  topGlow.addColorStop(0, `rgba(255, 118, 56, ${0.14 + glowAmt * 0.08})`);
  topGlow.addColorStop(1, "rgba(255, 118, 56, 0)");
  c.fillStyle = topGlow;
  c.fill();

  c.lineWidth = 2.2;
  c.strokeStyle = `rgba(255, 107, 43, ${0.55 + glowAmt * 0.35})`;
  c.stroke();

  // Subtle status dot on far right
  c.beginPath();
  c.arc(w - 42, h * 0.5, 5, 0, Math.PI * 2);
  c.fillStyle = "#ff6b2b";
  c.fill();
  c.restore();
}

export const hookScene = {
  id: "hook",
  title: "The Hook",
  hud: false,
  beats: [
    { dur: 0.9, hold: 0.45 },
    { dur: 1.5, hold: 1.55 },
  ],
  notes: [
    "开场反问：演示稿不该像一页页切换的 PPT。",
    "弹出终端命令栏敲下 superslide new launch-film，随后命令栏通过 morph-rect 直接变形为下一页第一张卡片。",
  ],
  create(ctx) {
    const bgPass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_HASH +
        `
      uniform float uPulse;
      void main(){
        vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
        vec2 p = (vUv - .5) * asp;
        vec3 deep = toLin(vec3(.043, .035, .031));
        vec3 warm = toLin(vec3(.135, .078, .052));
        float r = length(p * vec2(.85, 1.15));
        vec3 col = mix(warm, deep, smoothstep(.05, 1.05, r));

        // Soft amber pool rising behind the command bar
        float pool = exp(-length((vUv - vec2(.5, .37)) * asp * vec2(.75, 1.6)) * 2.8);
        col += vec3(.95, .28, .06) * pool * (.06 + .11 * uPulse);

        // Ultra-subtle film grain
        float gn = hash13(vec3(gl_FragCoord.xy, fract(uTime * 3.7) * 89.)) - .5;
        col += gn * .0045;
        o = vec4(toSrgb(max(col, 0.)), 1.);
      }`,
      { uPulse: 0 }
    );

    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const headline = ctx.text("Slides shouldn't feel\nlike slides.", {
      x: 960,
      y: 505,
      size: 112,
      font: "displayBold",
      color: "#faf5f0",
      align: "center",
      valign: "middle",
      leading: 1.07,
      tracking: -0.035,
      maxWidth: 1620,
    });

    const barCanvas = ctx.createCanvasTexture(BAR.w * 2, BAR.h * 2);
    barCanvas.ctx.scale(2, 2);
    drawPromptChrome(barCanvas.ctx, BAR.w, BAR.h, 0.4);
    barCanvas.tex.needsUpdate = true;

    const barRect = new ctx.Rect({
      x: BAR.x,
      y: BAR.y,
      w: BAR.w,
      h: BAR.h,
      tex: barCanvas.tex,
      order: 2,
    }).alpha(0);

    const chevron = ctx.text(">", {
      x: BAR.x + 42,
      y: BAR.y + BAR.h * 0.5,
      size: 36,
      font: "monoMed",
      color: "#ff6b2b",
      valign: "middle",
    });
    chevron.mesh.renderOrder = 6;

    const cmdTb = ctx.text(CMD, {
      x: BAR.x + 86,
      y: BAR.y + BAR.h * 0.5,
      size: 34,
      font: "monoMed",
      color: "#f7efe8",
      valign: "middle",
      tracking: 0.01,
    });
    cmdTb.mesh.renderOrder = 6;

    const cursor = new ctx.Rect({
      x: BAR.x + 90,
      y: BAR.y + 37,
      w: 16,
      h: 38,
      color: "#ff6b2b",
      order: 7,
    }).alpha(0);

    const meta = ctx.text("WebGL2 / Three.js   ·   One continuous HTML take", {
      x: 960,
      y: 786,
      size: 26,
      font: "monoMed",
      color: "#b49f8f",
      align: "center",
      valign: "middle",
      tracking: 0.06,
    });

    ov.add(headline, barRect, chevron, cmdTb, cursor, meta);
    let curBar = { ...BAR };

    return {
      carry: {
        out() {
          return { x: curBar.x, y: curBar.y, w: curBar.w, h: curBar.h, radius: 18, color: "#ff6b2b" };
        },
      },
      enter() {
        cues.reset();
      },
      update(s) {
        bgPass.u.uTime.value = s.t;
        const t0 = Math.max(0, s.t);
        const kHead = spring(t0, 0.58, 19);
        const vHead = springVel(t0, 0.58, 19);
        const squash = clamp(vHead * 0.01, -0.035, 0.055);

        const tBar = s.beat >= 1 ? s.since(1) : 0;
        const kLift = s.beat >= 1 ? spring(tBar, 0.72, 13) : 0;
        const kBar = s.beat >= 1 ? spring(Math.max(0, tBar - 0.05), 0.62, 18) : 0;
        const barAlpha = s.beat >= 1 ? clamp(tBar * 6) : 0;

        // Handheld breathing eases strictly to zero for the final reading hold
        const holdRest = s.beat >= 1 ? 1 - ease.io3(invLerp(1.05, 1.75, tBar)) : 1;
        const hf = handFloat(s.t, { ampX: 7, ampY: 4.5, weight: holdRest, seed: 11 });

        bgPass.u.uPulse.value = kBar;

        // Fade surrounding copy cleanly on morph-rect exit so the command bar carries the eye alone
        const exitFade = 1 - ease.out2(clamp(s.exit * 2.6));
        headline.alpha = exitFade;
        headline.x = 960 + hf.x;
        headline.y = 505 - kLift * 116 + (1 - kHead) * 40 + hf.y;
        headline.show(clamp(s.p[0] * 1.35), { style: "rise", by: "word", stagger: 0.34 });
        headline.mesh.scale.set(1 - squash * 0.38, 1 + squash, 1);

        const bx = BAR.x + hf.x * 0.55;
        const by = BAR.y + (1 - kBar) * 34 + hf.y * 0.55;
        const bw = BAR.w * (0.94 + 0.06 * kBar);
        const bh = BAR.h;
        curBar = { x: bx + (BAR.w - bw) * 0.5, y: by, w: bw, h: bh };

        barRect.set(curBar.x, curBar.y, curBar.w, curBar.h).alpha(barAlpha);
        chevron.x = curBar.x + 42;
        chevron.y = curBar.y + bh * 0.5;
        chevron.show(barAlpha, { style: "fade" });

        // Typewriter progression across ~0.95s
        const typeP = s.beat >= 1 ? clamp((tBar - 0.16) / 0.96) : 0;
        const typedChars = Math.round(typeP * CMD.length);
        cmdTb.x = curBar.x + 86;
        cmdTb.y = curBar.y + bh * 0.5;
        cmdTb.show(typeP, { style: "type", by: "glyph", stagger: 0.96 });

        // Tactile high-passed typing bursts (spaced cleanly, never monotonous)
        for (let step = 0; step < 8; step++) {
          const thresh = 0.04 + step * 0.118;
          cues.once(
            `tk${step}`,
            typeP >= thresh,
            () => ctx.sfx("type", { gain: 0.38 + (step % 2) * 0.08, pitch: 0.95 + (step % 3) * 0.06 }),
            s
          );
        }
        cues.once("enterHit", s.beat >= 1 && tBar >= 1.24, () => {
          ctx.sfx("select", { gain: 0.58, pitch: 1.05 });
        }, s);

        const charW = cmdTb.box.w / CMD.length;
        const curX = cmdTb.x + typedChars * charW + 8;
        const blink = typeP < 1 ? 1 : Math.sin((tBar - 1.12) * 7.5) > -0.2 ? 1 : 0.18;
        cursor.set(curX, curBar.y + 37, 15, 38).alpha(barAlpha * blink);

        const metaP = s.beat >= 1 ? invLerp(0.42, 1.18, tBar) : 0;
        meta.alpha = exitFade;
        meta.y = 786 + hf.y * 0.3;
        meta.show(metaP, { style: "fade" });
      },
      render(out) {
        bgPass.render(out);
        ov.render(out);
      },
    };
  },
};
