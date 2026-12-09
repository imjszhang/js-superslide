/**
 * Act 02 — Engine Cards (`morph-rect` in -> `zoom-through` out):
 * - Act 01's command bar morphs directly into the left `01 / PHYSICS` card.
 * - One persistent `SelectBox.chase` snaps Left (`01`) -> Right (`02`) -> Center Hero (`03`),
 *   giving wide horizontal motion that showcases 180-degree linear-light shutter blur.
 * - Each card renders an authentic Canvas2D diagram; the Center Hero card mirrors
 *   Act 03's deep dusk aperture tunnel for a seamless `zoom-through` match-cut.
 */

import { chase, clamp, invLerp, spring, GLSL_COLOR, GLSL_HASH } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

const CARDS = [
  {
    id: "physics",
    num: "01 / PHYSICS",
    title: "Damped Springs",
    desc: "Stateless f(t) springs, analytical velocity, and continuous chase.",
    x: 130,
    y: 312,
    w: 480,
    h: 458,
    accent: "#ff6b2b",
    bg: "#131015",
  },
  {
    id: "audio",
    num: "02 / AUDIO MIX",
    title: "Auto Ducking",
    desc: "Smooth -5 dB dip under hits plus 240 Hz high-pass on UI foley.",
    x: 1310,
    y: 312,
    w: 480,
    h: 458,
    accent: "#3be3c4",
    bg: "#0e151d",
  },
  {
    id: "stage",
    num: "03 / WEBGL2 STAGE",
    title: "HDR + 180° Shutter",
    desc: "Native Three.js, AgX Bloom, and GPU linear-light motion blur.",
    x: 660,
    y: 286,
    w: 600,
    h: 510,
    accent: "#6ea0ff",
    bg: "#0b1124",
    hero: true,
  },
];

function drawCardShell(c, w, h, bgHex, accentHex, hero) {
  c.clearRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.roundRect(2, 2, w - 4, h - 4, 16);
  c.fillStyle = bgHex;
  c.fill();
  const topTint = c.createLinearGradient(0, 0, 0, 120);
  topTint.addColorStop(0, hero ? "rgba(110, 160, 255, 0.14)" : "rgba(255, 255, 255, 0.04)");
  topTint.addColorStop(1, "rgba(0, 0, 0, 0)");
  c.fillStyle = topTint;
  c.fill();
  c.lineWidth = 1.6;
  c.strokeStyle = hero ? "rgba(110, 160, 255, 0.34)" : "rgba(255, 255, 255, 0.11)";
  c.stroke();

  // Subtle accent bar at top left
  c.fillStyle = accentHex;
  c.beginPath();
  c.roundRect(34, 28, 42, 3.5, 2);
  c.fill();
  c.restore();
}

function drawSpringPlot(c, w, h, phase) {
  c.clearRect(0, 0, w, h);
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#141016");
  bg.addColorStop(1, "#0b090d");
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(1, 1, w - 2, h - 2, 10);
  c.fill();
  c.lineWidth = 1;
  c.strokeStyle = "#2b2024";
  c.stroke();

  const padX = 22;
  const baseY = h - 30;
  const targetY = 48;

  // Target equilibrium dashed line
  c.save();
  c.setLineDash([5, 5]);
  c.strokeStyle = "rgba(255, 160, 120, 0.3)";
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(padX, targetY);
  c.lineTo(w - padX, targetY);
  c.stroke();
  c.restore();

  // Underdamped spring curve
  const spanW = w - padX * 2;
  const steps = 90;
  c.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const val = spring(u * 0.95, 0.44, 17);
    const x = padX + u * spanW;
    const y = baseY - val * (baseY - targetY);
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.strokeStyle = "#ff6b2b";
  c.lineWidth = 3;
  c.stroke();

  // Animated glowing tracer dot
  const tu = (phase * 0.42) % 1;
  const tv = spring(tu * 0.95, 0.44, 17);
  const dx = padX + tu * spanW;
  const dy = baseY - tv * (baseY - targetY);
  c.beginPath();
  c.arc(dx, dy, 11, 0, Math.PI * 2);
  c.fillStyle = "rgba(255, 107, 43, 0.28)";
  c.fill();
  c.beginPath();
  c.arc(dx, dy, 5, 0, Math.PI * 2);
  c.fillStyle = "#ffd6c2";
  c.fill();
}

function drawDuckPlot(c, w, h, phase) {
  c.clearRect(0, 0, w, h);
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b141c");
  bg.addColorStop(1, "#070c12");
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(1, 1, w - 2, h - 2, 10);
  c.fill();
  c.lineWidth = 1;
  c.strokeStyle = "#182d38";
  c.stroke();

  const bars = 32;
  const padX = 20;
  const gap = (w - padX * 2) / bars;
  const midY = h * 0.58;
  const hitPos = 0.34;

  for (let i = 0; i < bars; i++) {
    const u = i / (bars - 1);
    const dt = u - hitPos;
    const duck = dt >= 0 && dt < 0.36 ? 1 - 0.56 * Math.exp(-dt * 9.5) : 1;
    const wave = 0.48 + 0.35 * Math.abs(Math.sin(i * 1.15 + phase * 3.0));
    const bh = (h * 0.52) * wave * duck;
    c.fillStyle = dt >= -0.02 && dt <= 0.03 ? "#ff8c5a" : "rgba(59, 227, 196, 0.72)";
    c.beginPath();
    c.roundRect(padX + i * gap + 1.5, midY - bh * 0.5, Math.max(3, gap - 4), bh, 2);
    c.fill();
  }

  // Smooth sidechain gain envelope overlay curve
  c.beginPath();
  for (let i = 0; i <= 80; i++) {
    const u = i / 80;
    const dt = u - hitPos;
    const duck = dt >= 0 && dt < 0.42 ? 1 - 0.58 * Math.exp(-dt * 8.5) : 1;
    const x = padX + u * (w - padX * 2);
    const y = 26 + (1 - duck) * 58;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.strokeStyle = "#b9fff1";
  c.lineWidth = 2.2;
  c.stroke();
}

function drawStagePreview(c, w, h, phase) {
  c.clearRect(0, 0, w, h);
  const bg = c.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.62);
  bg.addColorStop(0, "#1c2d5e");
  bg.addColorStop(0.55, "#0b1228");
  bg.addColorStop(1, "#060914");
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(0, 0, w, h, 12);
  c.fill();

  // Receding aperture frames mirroring Act 03's 3D corridor
  const cx = w * 0.5;
  const cy = h * 0.5;
  for (let i = 0; i < 5; i++) {
    const f = 0.9 - i * 0.145;
    const fw = w * f * 0.86;
    const fh = h * f * 0.82;
    const rot = Math.sin(phase * 0.9 + i * 0.35) * 0.025;
    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.strokeStyle = `rgba(118, 170, 255, ${0.18 + i * 0.14})`;
    c.lineWidth = 1.6 + i * 0.2;
    c.strokeRect(-fw * 0.5, -fh * 0.5, fw, fh);
    c.restore();
  }

  // Radiant warm amber-white core preview
  const pulse = 1 + 0.08 * Math.sin(phase * 4.2);
  const glow = c.createRadialGradient(cx, cy, 2, cx, cy, 42 * pulse);
  glow.addColorStop(0, "rgba(255, 240, 224, 0.98)");
  glow.addColorStop(0.32, "rgba(255, 128, 64, 0.65)");
  glow.addColorStop(1, "rgba(110, 160, 255, 0)");
  c.fillStyle = glow;
  c.beginPath();
  c.arc(cx, cy, 42 * pulse, 0, Math.PI * 2);
  c.fill();
}

export const engineScene = {
  id: "engine",
  title: "One Engine",
  enterWith: "morph-rect",
  hud: false,
  beats: [
    { dur: 0.75, hold: 0.55 },
    { dur: 0.75, hold: 0.55 },
    { dur: 0.85, hold: 1.05 },
  ],
  notes: [
    "第一拍聚焦 01 / Physics 二阶阻尼弹簧曲线。",
    "第二拍 SelectBox 横跨画幅跃迁至 02 / Audio Mix，展现 180° 线性快门运动模糊。",
    "第三拍锁定居中 03 / WebGL2 Stage 主卡，准备通过 zoom-through 直穿进入 3D 舞台。",
  ],
  create(ctx) {
    const bgPass = ctx.gfx.pass(
      GLSL_COLOR +
        GLSL_HASH +
        `
      void main(){
        vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
        vec2 p = (vUv - .5) * asp;
        vec3 a = toLin(vec3(.028, .036, .064));
        vec3 b = toLin(vec3(.062, .084, .145));
        float r = length(p);
        vec3 col = mix(b, a, smoothstep(.08, 1.18, r));
        vec2 g = abs(fract(p * 5.0 - .5) - .5) / max(fwidth(p * 5.0), vec2(1e-4));
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        col += vec3(.14, .24, .46) * line * .14 * smoothstep(1.22, .12, r);
        float gn = hash13(vec3(gl_FragCoord.xy, fract(uTime * 3.1) * 73.)) - .5;
        col += gn * .0038;
        o = vec4(toSrgb(max(col, 0.)), 1.);
      }`
    );

    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const kicker = ctx.text("ONE ENGINE   ·   ZERO EXTERNAL DEPENDENCIES", {
      x: 130,
      y: 112,
      size: 24,
      font: "monoMed",
      color: "#8eb3ff",
      tracking: 0.14,
    });
    const heading = ctx.text("Built like a motion film.", {
      x: 130,
      y: 168,
      size: 68,
      font: "displayBold",
      color: "#f4f7ff",
      tracking: -0.028,
    });
    ov.add(kicker, heading);

    const cardObjs = CARDS.map((spec) => {
      const shell = ctx.createCanvasTexture(spec.w * 2, spec.h * 2);
      shell.ctx.scale(2, 2);
      drawCardShell(shell.ctx, spec.w, spec.h, spec.bg, spec.accent, spec.hero);
      shell.tex.needsUpdate = true;
      const shellRect = new ctx.Rect({
        x: spec.x,
        y: spec.y,
        w: spec.w,
        h: spec.h,
        tex: shell.tex,
        order: spec.hero ? 3 : 2,
      });

      const plotW = spec.w - 68;
      const plotH = spec.hero ? 204 : 168;
      const plot = ctx.createCanvasTexture(plotW * 2, plotH * 2);
      plot.ctx.scale(2, 2);
      const plotRect = new ctx.Rect({
        x: spec.x + 34,
        y: spec.y + spec.h - plotH - 34,
        w: plotW,
        h: plotH,
        tex: plot.tex,
        order: spec.hero ? 4 : 3,
      });

      const numTb = ctx.text(spec.num, {
        x: spec.x + 34,
        y: spec.y + 54,
        size: 21,
        font: "monoMed",
        color: spec.accent,
        tracking: 0.12,
      });
      const titleTb = ctx.text(spec.title, {
        x: spec.x + 34,
        y: spec.y + 98,
        size: spec.hero ? 40 : 30,
        font: "displayBold",
        color: "#f5f8ff",
        tracking: -0.02,
        maxWidth: spec.w - 68,
      });
      const descTb = ctx.text(spec.desc, {
        x: spec.x + 34,
        y: spec.y + (spec.hero ? 164 : 154),
        size: 24,
        font: "text",
        color: "#aab9d6",
        leading: 1.4,
        maxWidth: spec.w - 68,
      });

      ov.add(shellRect, plotRect, numTb, titleTb, descTb);
      return { spec, shellRect, plot, plotW, plotH, plotRect, numTb, titleTb, descTb };
    });

    const railBg = new ctx.Rect({ x: 130, y: 882, w: 1660, h: 4, color: "#1c2740", order: 2 });
    const railThumb = new ctx.Rect({ x: 130, y: 882, w: 480, h: 4, color: "#ff6b2b", order: 3 });
    ov.add(railBg, railThumb);

    const focusBox = new ctx.SelectBox({
      color: "#ff6b2b",
      handle: 9,
      line: 2.8,
      knob: false,
      glow: 0.26,
      fill: 0.04,
    });
    ov.add(focusBox);

    const chaseKeys = [
      { t: 0, target: CARDS[0], pad: 10 },
      { t: 10, target: CARDS[1], pad: 10 },
      { t: 20, target: CARDS[2], pad: 10 },
    ];
    const railKeys = [
      [0, [CARDS[0].x, CARDS[0].w]],
      [10, [CARDS[1].x, CARDS[1].w]],
      [20, [CARDS[2].x, CARDS[2].w]],
    ];

    return {
      carry: {
        in() {
          const c = CARDS[0];
          return { x: c.x, y: c.y, w: c.w, h: c.h, radius: 16, color: c.accent };
        },
        out() {
          const c = CARDS[2];
          return { x: c.x + 34, y: c.y + c.h - 238, w: c.w - 68, h: 204, radius: 12, color: c.accent };
        },
      },
      enter() {
        cues.reset();
      },
      update(s) {
        bgPass.u.uTime.value = s.t;
        const p0 = s.p[0];
        kicker.show(clamp(p0 * 2.0), { style: "fade" });
        heading.show(clamp(p0 * 1.5), { style: "rise", by: "word", stagger: 0.25 });

        // Live crisp Canvas2D micro-visuals inside each card
        drawSpringPlot(cardObjs[0].plot.ctx, cardObjs[0].plotW, cardObjs[0].plotH, s.t);
        cardObjs[0].plot.tex.needsUpdate = true;
        drawDuckPlot(cardObjs[1].plot.ctx, cardObjs[1].plotW, cardObjs[1].plotH, s.t);
        cardObjs[1].plot.tex.needsUpdate = true;
        drawStagePreview(cardObjs[2].plot.ctx, cardObjs[2].plotW, cardObjs[2].plotH, s.t);
        cardObjs[2].plot.tex.needsUpdate = true;

        const vt = s.beat === 0 ? p0 : s.beat === 1 ? 10 + s.since(1) : 20 + s.since(2);
        const activeColor = CARDS[Math.min(2, s.beat)].accent;

        focusBox
          .color(activeColor)
          .chase(vt, chaseKeys, {
            zeta: 0.56,
            omega: 22,
            glowBase: 0.26,
            glowPulse: 0.72,
            pulseDecay: 6.2,
          })
          .alpha(clamp(p0 * 3.2));

        const [rx, rw] = chase(vt, railKeys, { zeta: 0.6, omega: 20 });
        railBg.alpha(clamp(p0 * 2.4));
        railThumb.color(activeColor).set(rx, 882, Math.max(8, rw), 4).alpha(clamp(p0 * 2.6));

        cues.once("s0", s.beat >= 0 && p0 > 0.12, () => ctx.sfx("select", { gain: 0.52, pitch: 1.0 }), s);
        cues.once("s1", s.beat >= 1 && s.since(1) > 0.01, () => ctx.sfx("select", { gain: 0.6, pitch: 1.12 }), s);
        cues.once("s2", s.beat >= 2 && s.since(2) > 0.01, () => ctx.sfx("select", { gain: 0.68, pitch: 1.24 }), s);

        for (let i = 0; i < cardObjs.length; i++) {
          const obj = cardObjs[i];
          const isFocused = s.beat === i;
          const reveal = clamp(p0 * 2.2 - i * 0.14);
          obj.shellRect.alpha(reveal * (isFocused ? 1 : 0.72));
          obj.plotRect.alpha(reveal * (isFocused ? 1 : 0.58));
          obj.numTb.alpha = isFocused ? 1 : 0.55;
          obj.numTb.show(reveal, { style: "fade" });
          obj.titleTb.alpha = isFocused ? 1 : 0.68;
          obj.titleTb.show(reveal, { style: "fade" });
          obj.descTb.alpha = isFocused ? 0.96 : 0.56;
          obj.descTb.show(invLerp(0.1, 0.85, reveal), { style: "fade" });
        }
      },
      render(out) {
        bgPass.render(out);
        ov.render(out);
      },
    };
  },
};
