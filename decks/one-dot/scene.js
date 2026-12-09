/**
 * `one-dot` — Pure Mathematical SDF Morph One-Take (16.000s @ 120 BPM).
 *
 * Clean-room original MIT showcase:
 * One vermilion point enters onto archival paper, morphs into a blinking caret,
 * expands into a focus-chasing pill menu, winds up as a precision dial ring,
 * unfurls into a live analytical damped spring waveform, then arcs up to land
 * with millimeter precision as the tittle atop the `i` in `superslide`.
 */

import * as THREE from "three";
import {
  chase,
  clamp,
  ease,
  fontCss,
  invLerp,
  lerp,
  ring,
  spring,
  springVel,
} from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

const DURATION = 16.0;

/**
 * Render `superslide` onto an opaque black mask canvas, detect exact centroid
 * of the `i`'s upper tittle dot, erase that dot cleanly, and return its exact
 * coordinates in aspect-normalized SDF space (`h = 1.0`).
 */
function createWordmarkMask() {
  const W = 1920;
  const H = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");

  g.fillStyle = "#000000";
  g.fillRect(0, 0, W, H);

  g.font = fontCss("textBold", 178);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = "#ffffff";

  const word = "superslide";
  const mAll = g.measureText(word);
  const startX = (W - mAll.width) * 0.5;
  const baseY = 532;
  g.fillText(word, startX, baseY);

  // Isolate exact kerning-aware span of `i` via "supersl" .. "supersli"
  const wToL = g.measureText("supersl").width;
  const wToI = g.measureText("supersli").width;
  const xCenter = startX + (wToL + wToI) * 0.5;
  const iSpan = Math.max(12, wToI - wToL);
  const scanX0 = Math.max(0, Math.floor(startX + wToL + 2));
  const scanX1 = Math.min(W, Math.ceil(startX + wToI - 2));
  const scanY0 = Math.max(0, Math.floor(baseY - 200));
  const scanY1 = Math.min(H, Math.ceil(baseY - 40));

  const img = g.getImageData(scanX0, scanY0, scanX1 - scanX0, scanY1 - scanY0);
  const data = img.data;
  const sw = scanX1 - scanX0;
  const sh = scanY1 - scanY0;

  // Scan ONLY a tight center strip around xCenter so neighbors (`l`, `d`) can never bleed in
  const stripX0 = Math.max(0, Math.floor(xCenter - scanX0 - 3));
  const stripX1 = Math.min(sw, Math.ceil(xCenter - scanX0 + 3));
  const rowBright = new Float32Array(sh);
  for (let y = 0; y < sh; y++) {
    let sum = 0;
    for (let x = stripX0; x < stripX1; x++) {
      sum += data[(y * sw + x) * 4];
    }
    rowBright[y] = sum / Math.max(1, stripX1 - stripX0);
  }

  let dotTop = -1;
  let dotBot = -1;
  for (let y = 0; y < sh; y++) {
    if (dotTop < 0 && rowBright[y] > 40) dotTop = y;
    else if (dotTop >= 0 && dotBot < 0 && rowBright[y] < 18 && y > dotTop + 4) {
      dotBot = y;
      break;
    }
  }

  // Fallback geometric position
  let dotPxX = xCenter;
  let dotPxY = baseY - 122;
  let dotRadiusPx = 11;

  if (dotTop >= 0 && dotBot > dotTop) {
    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    const localX0 = Math.max(0, Math.floor(xCenter - scanX0 - iSpan * 0.45));
    const localX1 = Math.min(sw, Math.ceil(xCenter - scanX0 + iSpan * 0.45));
    for (let y = dotTop; y < dotBot; y++) {
      for (let x = localX0; x < localX1; x++) {
        const v = data[(y * sw + x) * 4];
        if (v > 24) {
          sumW += v;
          sumX += x * v;
          sumY += y * v;
        }
      }
    }
    if (sumW > 0) {
      dotPxX = scanX0 + sumX / sumW;
      dotPxY = scanY0 + sumY / sumW;

      // Measure exact half-width of the erased `i` dot at 50% ink threshold (`v >= 128`)
      let peakRowW = 0;
      for (let y = dotTop; y < dotBot; y++) {
        let rowCount = 0;
        for (let x = localX0; x < localX1; x++) {
          if (data[(y * sw + x) * 4] >= 128) rowCount++;
        }
        if (rowCount > peakRowW) peakRowW = rowCount;
      }
      dotRadiusPx = peakRowW > 0 ? Math.max(7, Math.min(13, peakRowW * 0.54)) : 10.5;

      // Erase ONLY the original dot box cleanly with black mask
      g.fillStyle = "#000000";
      g.fillRect(scanX0, scanY0 + Math.max(0, dotTop - 3), sw, dotBot - dotTop + 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;

  // Convert pixel coordinates into GLSL SDF aspect-normalized space (origin center, H = 1.0)
  return {
    tex,
    dotX: (dotPxX - W * 0.5) / H,
    dotY: (H * 0.5 - dotPxY) / H,
    dotR: dotRadiusPx / H,
    dispose() {
      tex.dispose();
    },
  };
}

export const oneDotScene = {
  id: "one-dot",
  title: "One Dot — Pure SDF Motion",
  hud: false,
  exactDuration: DURATION,
  beats: [
    { dur: 2.5, hold: 1.5 },
    { dur: 4.0, hold: 1.5 },
    { dur: 3.5, hold: 2.0 },
  ],
  notes: [
    "0–5.2s：单个朱红圆点落下并弹性形变为输入光标，再横向展开为带焦距追踪的胶囊菜单。",
    "5.2–11.2s：菜单收拢成精密刻度圆环旋转蓄力，随后展开成实时解析阻尼弹簧曲线。",
    "11.2–16s：圆点沿抛物线跃起，毫米级精准落定在 superslide 字母 i 正上方作为点睛之笔。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rt = gfx.target();
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();
    const wordMask = createWordmarkMask();

    const sdfPass = gfx.pass(
      `
      uniform sampler2D tWord;
      uniform vec2 uDotPos;
      uniform vec2 uDotScale;
      uniform float uDotAlpha;
      uniform float uCaretA;
      uniform float uPillA;
      uniform vec2 uPillHalf;
      uniform float uPillFocusX;
      uniform float uRingA;
      uniform float uRingAngle;
      uniform float uWaveA;
      uniform float uWaveProg;
      uniform float uWordAlpha;

      float sdCircle(vec2 p, float r){ return length(p) - r; }
      float sdRoundBox(vec2 p, vec2 b, float r){
        vec2 q = abs(p) - b + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }
      float sdSegment(vec2 p, vec2 a, vec2 b){
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
        return length(pa - ba * h);
      }
      float springCurveY(float x){
        float s = clamp((x + 0.44) / 0.88, 0.0, 1.0);
        return 0.145 * exp(-2.8 * s) * cos(23.5 * s);
      }

      void main(){
        vec2 asp = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
        vec2 p = (vUv - 0.5) * asp;
        float px = 1.35 / max(uRes.y, 1.0);

        // Warm archival paper + whisper-subtle baseline rule
        vec3 col = mix(vec3(0.968, 0.955, 0.930), vec3(0.935, 0.918, 0.888), length(p) * 0.42);
        vec3 ink = vec3(0.082, 0.094, 0.125);
        vec3 vermilion = vec3(0.878, 0.228, 0.149);

        // Micro crosshair tick marks in wide margins for technical calibration feel
        float edgeMask = smoothstep(0.32, 0.36, max(abs(p.x) - 0.36, abs(p.y) - 0.10));
        float cross = min(abs(p.x), abs(p.y));
        if (edgeMask > 0.0) {
          col = mix(col, ink, (1.0 - smoothstep(0.0, px * 1.4, cross)) * 0.055);
        }

        // Act 2: Carbon ink pill bar + 3 crisp internal slots + traveling vermilion focus capsule
        if (uPillA > 0.001) {
          float dPill = sdRoundBox(p, uPillHalf, min(uPillHalf.x, uPillHalf.y));
          float aPill = 1.0 - smoothstep(-px, px, dPill);
          col = mix(col, ink, aPill * uPillA);

          // Traveling highlight capsule inside pill
          float dFocus = sdRoundBox(p - vec2(uPillFocusX, 0.0), vec2(0.072, 0.036), 0.036);
          float aFocus = 1.0 - smoothstep(-px, px, dFocus);
          col = mix(col, vermilion, aFocus * uPillA * smoothstep(0.18, 0.48, uPillHalf.x));

          // Three crisp slot markers inside pill
          for (int i = -1; i <= 1; i++) {
            float sx = float(i) * 0.16;
            float dSlot = sdRoundBox(p - vec2(sx, 0.0), vec2(0.032, 0.008), 0.004);
            float aSlot = 1.0 - smoothstep(-px, px, dSlot);
            col = mix(col, vec3(0.968, 0.955, 0.930), aSlot * uPillA * 0.92 * smoothstep(0.20, 0.42, uPillHalf.x));
          }
        }

        // Act 3: Precision dial ring + 24 radial ticks + orbiting arc
        if (uRingA > 0.001) {
          float R = 0.145;
          float dBaseRing = abs(sdCircle(p, R)) - 0.0045;
          col = mix(col, ink, (1.0 - smoothstep(-px, px, dBaseRing)) * 0.18 * uRingA);

          float ang = atan(p.y, p.x);
          float relAng = fract((uRingAngle - ang) / 6.2831853);
          float arcMask = smoothstep(0.55, 0.0, relAng);
          float dArc = abs(sdCircle(p, R)) - (0.006 + 0.004 * (1.0 - relAng));
          col = mix(col, vermilion, (1.0 - smoothstep(-px, px, dArc)) * arcMask * uRingA);

          // Fine 24 ticks
          float sector = mod(ang + 0.1308997, 0.2617994) - 0.1308997;
          vec2 tp = vec2(cos(sector), sin(sector)) * length(p);
          float dTick = sdSegment(tp, vec2(R + 0.022, 0.0), vec2(R + 0.034, 0.0)) - 0.0018;
          col = mix(col, ink, (1.0 - smoothstep(-px, px, dTick)) * 0.32 * uRingA);
        }

        // Act 4: Analytical damped spring waveform rendered via 48 SDF segments
        if (uWaveA > 0.001) {
          // Subtle horizontal zero-axis
          float dAxis = sdSegment(p, vec2(-0.46, 0.0), vec2(0.46, 0.0)) - 0.0012;
          col = mix(col, ink, (1.0 - smoothstep(-px, px, dAxis)) * 0.20 * uWaveA);

          float maxX = mix(-0.44, 0.44, uWaveProg);
          float dCurve = 1e5;
          const int SEGS = 48;
          float dx = 0.88 / float(SEGS);
          for (int i = 0; i < SEGS; i++) {
            float x0 = -0.44 + float(i) * dx;
            float x1 = min(maxX, x0 + dx);
            if (x0 < maxX) {
              vec2 a = vec2(x0, springCurveY(x0));
              vec2 b = vec2(x1, springCurveY(x1));
              dCurve = min(dCurve, sdSegment(p, a, b));
            }
          }
          dCurve -= 0.0048;
          col = mix(col, ink, (1.0 - smoothstep(-px, px, dCurve)) * uWaveA);
        }

        // Act 5–6: Crisp wordmark mask "superslide" (with original i dot cleanly erased)
        if (uWordAlpha > 0.001) {
          float wMask = texture(tWord, vUv).r;
          col = mix(col, ink, wMask * uWordAlpha);
        }

        // Morphable primary entity: vermilion dot <-> tall cursor caret
        if (uDotAlpha > 0.001) {
          vec2 sc = max(uDotScale, vec2(0.002));
          vec2 q = (p - uDotPos) / sc;
          float dBall = sdCircle(q, 1.0) * min(sc.x, sc.y);
          float dCaret = sdRoundBox(p - uDotPos, vec2(0.0065, 0.072), 0.004);
          float dMain = mix(dBall, dCaret, uCaretA);
          float aMain = 1.0 - smoothstep(-px, px, dMain);
          vec3 mainCol = mix(vermilion, ink, uCaretA * 0.85);
          col = mix(col, mainCol, aMain * uDotAlpha);
        }

        o = vec4(col, 1.0);
      }`,
      {
        tWord: wordMask.tex,
        uDotPos: new THREE.Vector2(0, 0),
        uDotScale: new THREE.Vector2(0.048, 0.048),
        uDotAlpha: 1,
        uCaretA: 0,
        uPillA: 0,
        uPillHalf: new THREE.Vector2(0.01, 0.06),
        uPillFocusX: -0.16,
        uRingA: 0,
        uRingAngle: 0,
        uWaveA: 0,
        uWaveProg: 1,
        uWordAlpha: 0,
      }
    );

    // Crisp Swiss TextBlocks for subtle contextual beats & strict legibility verification
    const caretWordTb = ctx.text("MOTION", {
      x: 825,
      y: 540,
      size: 62,
      font: "textBold",
      color: "#151820",
      valign: "middle",
      tracking: 0.06,
      maxWidth: 420,
    });
    const formulaTb = ctx.text("ZETA = 0.28 · OMEGA = 23.5 · ANALYTICAL SPRING", {
      x: 960,
      y: 790,
      size: 24,
      font: "monoMed",
      color: "#3f4451",
      align: "center",
      tracking: 0.14,
      maxWidth: 1100,
    });
    const subtitleTb = ctx.text("ONE POINT · PURE MATH · ZERO CUTS", {
      x: 960,
      y: 665,
      size: 26,
      font: "monoMed",
      color: "#434856",
      align: "center",
      tracking: 0.18,
      maxWidth: 960,
    });
    ov.add(caretWordTb, formulaTb, subtitleTb);

    return {
      enter() {
        cues.reset();
      },
      update(s) {
        const t = clamp(s.t, 0, DURATION);
        if (t < 0.1 && s.t > 1.0) cues.reset();

        const u = sdfPass.u;
        u.uDotAlpha.value = 1;
        u.uCaretA.value = 0;
        u.uPillA.value = 0;
        u.uRingA.value = 0;
        u.uWaveA.value = 0;
        u.uWordAlpha.value = 0;

        caretWordTb.alpha = 0;
        formulaTb.alpha = 0;
        subtitleTb.alpha = 0;

        // ---------------------------------------------------------------------
        // ACT 1 (0.0–2.6s): Point Drops -> Caret + Word
        // ---------------------------------------------------------------------
        if (t < 2.6) {
          const dropK = t >= 0.35 ? spring(t - 0.35, 0.52, 16) : 0;
          const dropV = t >= 0.35 ? springVel(t - 0.35, 0.52, 16) : 0;
          const stretch = clamp(Math.abs(dropV) * 0.045, 0, 0.32);

          const caretK = clamp(invLerp(1.15, 1.45, t));
          const slideLeft = ease.io3(invLerp(1.30, 1.65, t));
          const posX = lerp(0.0, -0.175, slideLeft);
          const posY = lerp(t < 0.35 ? 0.0 : 0.42, 0.0, dropK);

          u.uDotPos.value.set(posX, posY);
          const baseR = t < 0.35 ? lerp(0.022, 0.048, ease.out2(invLerp(0.0, 0.35, t))) : 0.048;
          u.uDotScale.value.set(baseR / (1 + stretch * 0.5), baseR * (1 + stretch));
          u.uCaretA.value = caretK * (1 - clamp(invLerp(2.35, 2.58, t)));
          u.uDotAlpha.value = 1;

          if (t >= 1.45) {
            const wIn = clamp(invLerp(1.45, 1.95, t));
            const wOut = clamp(invLerp(2.30, 2.55, t));
            caretWordTb.alpha = 1 - wOut;
            caretWordTb.show(wIn, { style: "fade", by: "glyph", stagger: 0.4 });
          }

          cues.once("dot_drop", t >= 0.36, () => ctx.sfx("impact", { gain: 0.35 }), s);
          cues.once("dot_caret", t >= 1.45, () => ctx.sfx("click", { gain: 0.38 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // ACT 2 (2.6–5.2s): Caret Expands -> Focus-Chasing Pill Menu
        // ---------------------------------------------------------------------
        if (t < 5.2) {
          const openK = spring(t - 2.6, 0.65, 18);
          const closeK = t >= 4.78 ? ease.io3(invLerp(4.78, 5.18, t)) : 0;
          const openAmt = clamp(openK * (1 - closeK));

          u.uDotAlpha.value = 1 - clamp(openAmt * 3.0);
          u.uDotPos.value.set(0, 0);
          u.uDotScale.value.set(0.042, 0.042);

          u.uPillA.value = clamp(invLerp(2.60, 2.65, t)) * (1 - clamp(invLerp(5.08, 5.20, t)));
          u.uPillHalf.value.set(lerp(0.045, 0.26, openAmt), lerp(0.045, 0.058, openAmt));
          u.uPillFocusX.value = chase(
            t,
            [
              [2.60, -0.16],
              [3.20, 0.0],
              [3.85, 0.16],
              [4.45, 0.0],
            ],
            { zeta: 0.56, omega: 20 }
          );

          cues.once("pill_1", t >= 3.20, () => ctx.sfx("select", { gain: 0.42, pitch: 1.0 }), s);
          cues.once("pill_2", t >= 3.85, () => ctx.sfx("select", { gain: 0.44, pitch: 1.08 }), s);
          cues.once("pill_3", t >= 4.45, () => ctx.sfx("select", { gain: 0.46, pitch: 1.15 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // ACT 3 (5.2–8.0s): Pill Contracts -> Precision Kinetic Ring Dial
        // ---------------------------------------------------------------------
        if (t < 8.0) {
          const ringIn = clamp(invLerp(5.2, 5.55, t));
          const ringOut = clamp(invLerp(7.72, 8.0, t));
          u.uRingA.value = ringIn * (1 - ringOut);
          const spinU = invLerp(5.2, 8.0, t);
          u.uRingAngle.value = spinU * spinU * 18.0 + 0.6;

          // Center seed dot pulses crisply inside dial
          const pulse = 0.032 + 0.012 * Math.sin(spinU * Math.PI * 5.0) * (1 - ringOut);
          u.uDotPos.value.set(0, 0);
          u.uDotScale.value.set(pulse, pulse);
          u.uDotAlpha.value = 1;

          cues.once("dial_in", t >= 5.25, () => ctx.sfx("whoosh", { gain: 0.36 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // ACT 4 (8.0–11.2s): Dial -> Live Analytical Damped Spring Curve
        // ---------------------------------------------------------------------
        if (t < 11.2) {
          const waveIn = clamp(invLerp(8.0, 8.35, t));
          const waveOut = clamp(invLerp(10.85, 11.2, t));
          u.uWaveA.value = waveIn * (1 - waveOut);

          const drawU = ease.out2(invLerp(8.0, 9.1, t));
          u.uWaveProg.value = drawU * (1 - clamp(invLerp(10.8, 11.2, t)) * 0.95);

          // Bead physically travels along analytical spring(s) from x = -0.44 -> +0.44
          const rideU = ease.io3(invLerp(8.15, 10.65, t));
          const bx = lerp(-0.44, 0.44, rideU);
          const bs = clamp((bx + 0.44) / 0.88, 0, 1);
          const by = 0.145 * Math.exp(-2.8 * bs) * Math.cos(23.5 * bs) * (1 - waveOut);

          u.uDotPos.value.set(bx, by);
          u.uDotScale.value.set(0.030, 0.030);
          u.uDotAlpha.value = 1;

          const fIn = clamp(invLerp(8.35, 8.85, t));
          formulaTb.alpha = (1 - waveOut) * fIn;
          formulaTb.show(fIn, { style: "fade", by: "glyph", stagger: 0.25 });

          cues.once("wave_unfurl", t >= 8.0, () => ctx.sfx("chime", { gain: 0.42 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // ACT 5 & 6 (11.2–16.0s): Parabolic Leap -> Tittle atop `i` in `superslide`
        // ---------------------------------------------------------------------
        u.uWordAlpha.value = ease.io3(invLerp(11.35, 12.1, t));

        const leapU = ease.io3(invLerp(11.25, 12.55, t));
        const startX = 0.44;
        const startY = 0.0;
        const targetX = wordMask.dotX;
        const targetY = wordMask.dotY;

        // Clean high parabolic leap peaking above the `superslide` ascenders
        const arcH = 0.26 * Math.sin(Math.PI * clamp(leapU));
        const bounce = t >= 12.55 ? 0.014 * Math.abs(ring(t - 12.55, 12, 34)) : 0;

        const px = lerp(startX, targetX, leapU);
        const py = lerp(startY, targetY, leapU) + arcH + bounce;
        const rad = lerp(0.028, wordMask.dotR, ease.out2(leapU));

        u.uDotPos.value.set(px, py);
        u.uDotScale.value.set(rad, rad);
        u.uDotAlpha.value = 1;

        if (t >= 12.75) {
          const subK = clamp(invLerp(12.75, 13.35, t));
          subtitleTb.alpha = subK;
          subtitleTb.show(subK, { style: "rise", by: "word", stagger: 0.35 });
        }

        cues.once("bead_leap", t >= 11.25, () => ctx.sfx("whoosh", { gain: 0.38, pitch: 1.15 }), s);
        cues.once(
          "tittle_land",
          t >= 12.55,
          () => {
            ctx.sfx("chime", { gain: 0.55 });
            ctx.sfx("impact", { gain: 0.32 });
          },
          s
        );
      },
      render(out, s) {
        sdfPass.render(rt);
        gfx.copy(rt, out);
        ov.render(out);
      },
      dispose() {
        gfx.free(rt);
        sdfPass.dispose();
        wordMask.dispose();
        ov.dispose();
      },
    };
  },
};
