/**
 * Scene 01 · `request` (`medium: "graphic"`, `polarity: "light"`)
 *
 * Spoiler-free everyday-artifact opening aligned with `plan.md` v2.1:
 *   - Pure GLSL tactile museum cotton-rag academic journal final page (0 CanvasTextures)
 *   - Subtle swaying right-side window daylight & double-column letterpress micro-lines
 *   - B0 (`PDF`): 1.2s silent visual arrival -> "Data available upon reasonable request."
 *   - B1 (`···`): 2-word minimal breather ("No reply.") after a lone graphite pulse dies with zero echo
 *   - B2 (`—`): vertical fibrous deckle crease tears open into dark obsidian archive -> "别只交一份 PDF。"
 *     (exact torn seam `x = 0.62 + deckle(uv.y)` hands straight into `crease-tear` `1.2s`)
 */

import {
  clamp,
  ease,
  lerp,
  smoothRange,
  Overlay,
  GLSL_MATH,
} from "superslide";
import { crispFade, editorialRise } from "../lookdev.js";

const PAPER_FRAG = `
${GLSL_MATH}
uniform float uAsp;
uniform float uStageT;
uniform float uGhostLine;
uniform float uPulseP;
uniform float uPulseVis;
uniform float uTear;
uniform float uB0Fade;
uniform float uBandVis;

float deckleEdge(float y, float seed) {
  float n1 = (mNoise2(vec2(y * 7.5, seed + 1.3)) - 0.5) * 0.017;
  float n2 = (mNoise2(vec2(y * 23.0, seed + 4.7)) - 0.5) * 0.0068;
  float n3 = (mNoise2(vec2(y * 68.0, seed + 9.2)) - 0.5) * 0.0024;
  float n4 = (mNoise2(vec2(y * 165.0, seed + 14.8)) - 0.5) * 0.0009;
  return n1 + n2 + n3 + n4;
}

float ghostTextBand(vec2 uv, float x0, float x1, float y0, float y1, float rows, float seed) {
  if (uv.x < x0 || uv.x > x1 || uv.y < y0 || uv.y > y1) return 0.0;
  float fy = (y1 - uv.y) / max(1e-4, y1 - y0) * rows;
  float rowIdx = floor(fy);
  float rowF = fract(fy);
  // Crisp thin printed x-height band inside each baseline leading row
  float inkV = smoothstep(0.18, 0.28, rowF) * (1.0 - smoothstep(0.50, 0.60, rowF));
  // Paragraph breaks every ~4-5 rows with shorter ragged last line
  float paraBreak = step(0.14, mHash21(vec2(rowIdx * 1.13, seed + 2.1)));
  float nextBreak = step(0.14, mHash21(vec2((rowIdx + 1.0) * 1.13, seed + 2.1)));
  float lineLen = nextBreak < 0.5
    ? mix(0.32, 0.64, mHash21(vec2(rowIdx * 2.7, seed + 5.4)))
    : mix(0.84, 1.0, mHash21(vec2(rowIdx * 3.1, seed + 7.9)));
  float fx = (uv.x - x0) / max(1e-4, x1 - x0);
  if (fx > lineLen) return 0.0;
  // Variable word breaks & subtle serif modulation (abstract editorial ghost type — never illegible fake glyphs)
  float wx = fx * 15.5 + mHash21(vec2(rowIdx, seed)) * 9.0;
  float wordCell = floor(wx);
  float wordF = fract(wx);
  float isSpace = step(0.18, mHash21(vec2(wordCell, rowIdx + seed * 3.7)));
  float wordEdge = smoothstep(0.0, 0.08, wordF) * (1.0 - smoothstep(0.84, 0.96, wordF));
  float strokeTex = 0.78 + 0.22 * mNoise2(vec2(fx * 190.0, rowIdx * 4.3 + seed));
  return inkV * paraBreak * isSpace * wordEdge * strokeTex;
}

float paperHeight(vec2 p, vec2 uv) {
  float macro = mFbm2(p * 3.1 + vec2(1.4, -0.8), 3);
  float laid = sin(uv.y * 560.0 + mNoise2(p * 18.0) * 1.9) * 0.16;
  float chain = exp(-pow((fract(uv.x * 26.0) - 0.5) * 18.0, 2.0)) * 0.09;
  float tooth = mAnisoGrain(p * 34.0, vec2(2.4, 1.0), 0.38) * 0.42;
  float fine = mNoise2(p * 140.0 + vec2(3.1, 8.7)) * 0.24;
  return macro * 0.55 + tooth + fine + laid + chain;
}

vec3 renderCottonPage(vec2 uv, float curlShade) {
  vec2 p = uv * vec2(uAsp, 1.0);
  // Multi-scale archival cold-press cotton-rag fibers with raking diagonal micro-relief (linear, calibrated for AgX)
  float hC = paperHeight(p, uv);
  float hX = paperHeight(p + vec2(0.0022, 0.0), uv + vec2(0.0022 / max(uAsp, 1.0), 0.0));
  float hY = paperHeight(p + vec2(0.0, 0.0022), uv + vec2(0.0, 0.0022));
  float relief = clamp(((hC - hX) * 0.78 + (hC - hY) * 0.62) * 1.95, -0.14, 0.14);
  float speck = smoothstep(0.948, 0.992, mNoise2(p * 128.0 + vec2(7.3, 2.9)));
  float linen = smoothstep(0.962, 0.996, mNoise2(vec2(p.x * 210.0 + p.y * 55.0, p.y * 42.0)));

  vec3 stock = vec3(1.56, 1.44, 1.24);
  stock *= 1.0 + (hC - 0.56) * 0.09 + relief * 0.42;
  stock = mix(stock, vec3(0.76, 0.68, 0.57), speck * 0.19 + linen * 0.11);

  // Expressive oblique right-window morning light + soft swaying botanical dapple (foreshadowing S03 oak atelier)
  float sway = uStageT * 0.26;
  float diag = (uv.x - 0.48) * 0.86 + (uv.y - 0.48) * 0.56;
  float lightGrad = 0.74 + 0.48 * smoothstep(-0.62, 0.58, diag);
  vec2 dUv = vec2(uv.x * 2.15 + uv.y * 0.62, uv.y * 1.72 - uv.x * 0.38);
  dUv += vec2(sin(sway + dUv.y * 1.35) * 0.07, cos(sway * 0.80 + dUv.x * 1.15) * 0.055);
  float foliage = mNoise2(dUv * 1.85) * 0.58 + mNoise2(dUv * 3.9 + 2.1) * 0.28 + mNoise2(dUv * 7.8 - 1.4) * 0.14;
  float dapple = smoothstep(0.30, 0.72, foliage);
  float paneX = smoothstep(0.028, 0.125, abs(fract((uv.x * 0.88 + uv.y * 0.28) * 1.38 - 0.12) - 0.5));
  float paneY = smoothstep(0.024, 0.115, abs(fract((uv.y * 0.92 - uv.x * 0.24) * 1.15 + 0.18) - 0.5));
  float winMask = paneX * paneY * mix(0.42, 1.0, dapple);
  float sunWeight = smoothstep(0.04, 0.86, uv.x * 0.82 + uv.y * 0.26);
  float sunShade = mix(0.76, 1.16, winMask * sunWeight + (1.0 - sunWeight) * 0.36);
  vec3 tint = mix(vec3(0.90, 0.93, 0.98), vec3(1.06, 1.01, 0.92), winMask * sunWeight);
  vec3 col = stock * lightGrad * sunShade * tint;

  // Journal margins, hairline top running rule, corner tick marks, and quiet footer datum
  float editorialVis = mix(0.28, 1.0, uB0Fade);
  float topRule = aaLine(uv.y - 0.872, 0.00085) * step(0.068, uv.x) * step(uv.x, 0.932);
  float topSub = aaLine(uv.y - 0.865, 0.00045) * step(0.068, uv.x) * step(uv.x, 0.932) * 0.55;
  float botRule = aaLine(uv.y - 0.095, 0.00075) * step(0.068, uv.x) * step(uv.x, 0.932);
  // Subtle registration crop hairlines outside outer journal trim
  vec2 cr = abs(uv - 0.5);
  float cropH = aaLine(cr.y - 0.435, 0.0006) * step(0.452, cr.x) * step(cr.x, 0.472);
  float cropV = aaLine(cr.x - 0.462, 0.0006) * step(0.422, cr.y) * step(cr.y, 0.448);

  // Preceding academic journal two-column ghost text (Methods / References block above statement)
  float colL = ghostTextBand(uv, 0.145, 0.472, 0.655, 0.822, 8.0, 1.7);
  float colR = ghostTextBand(uv, 0.528, 0.855, 0.655, 0.822, 8.0, 8.3);
  // Faint trailing column footnotes & DOI/license micro-bars beneath statement band
  float footL = ghostTextBand(uv, 0.145, 0.472, 0.175, 0.325, 6.0, 15.1);
  float footR = ghostTextBand(uv, 0.528, 0.855, 0.175, 0.325, 6.0, 22.9);
  float colGutterRule = aaLine(uv.x - 0.50, 0.00045) * (step(0.655, uv.y) * step(uv.y, 0.822) + step(0.175, uv.y) * step(uv.y, 0.325)) * 0.35;

  // Quiet Data Availability editorial frame band around centered quote (y = 0.5185 -> px 520)
  float bandTop = aaLine(uv.y - 0.608, 0.0009) * step(0.145, uv.x) * step(uv.x, 0.855);
  float bandBot = aaLine(uv.y - 0.426, 0.0009) * step(0.145, uv.x) * step(uv.x, 0.855);
  // Short engraved section-label ink bar + muted mineral-teal archival tab above quote
  float tabAccent = smoothstep(0.003, 0.0, abs(uv.x - 0.50) - 0.028) * smoothstep(0.0022, 0.0, abs(uv.y - 0.576) - 0.0018);
  // Subtle running-head abstract line on top-left balancing right identity stamp
  float runHeadL = ghostTextBand(uv, 0.068, 0.245, 0.902, 0.930, 1.0, 31.4);

  // Subtle pressed-paper recess tint inside Data Availability box (clears out in B2)
  float inBand = step(0.145, uv.x) * step(uv.x, 0.855) * step(0.426, uv.y) * step(uv.y, 0.608);
  col *= 1.0 - inBand * 0.036 * uBandVis;

  vec3 inkCol = vec3(0.085, 0.082, 0.076);
  vec3 tealRule = vec3(0.07, 0.36, 0.31);
  float ghostAmt = (colL + colR) * 0.30 + (footL + footR) * 0.21 + runHeadL * 0.34;
  float frameAmt = (topRule * 1.25 + topSub * 0.85 + botRule) * 0.44 + (cropH + cropV) * 0.38 + colGutterRule * 1.25;
  float boxAmt = (bandTop + bandBot) * 0.48 * uBandVis;
  col = mix(col, inkCol, clamp(ghostAmt * editorialVis + frameAmt * mix(0.38, 1.0, editorialVis) + boxAmt, 0.0, 0.78));
  col = mix(col, tealRule, tabAccent * 0.88 * uBandVis);

  // Subtle debossed fold crease resting quietly along x = 0.62 before tearing open in B2
  float seamBase = 0.62 + deckleEdge(uv.y, 3.1) * clamp(uTear * 3.0, 0.15, 1.0);
  float dCrease = uv.x - seamBase;
  float foldShade = exp(-dCrease * dCrease * 5200.0) * sign(dCrease) * (0.018 + 0.075 * smoothstep(0.0, 0.25, uTear));
  col *= 1.0 + foldShade;

  // B1: Faint faded carbon residue of the uninstalled quote + hairline graphite pulse dying without echo
  if (uGhostLine > 0.001) {
    float barMask = smoothstep(0.28, 0.22, abs(uv.x - 0.50)) * exp(-pow((uv.y - 0.5185) * 92.0, 2.0));
    float barGrain = 0.55 + 0.45 * mNoise2(vec2(uv.x * 140.0, uv.y * 80.0));
    col = mix(col, vec3(0.38, 0.36, 0.33), barMask * barGrain * 0.048 * uGhostLine);
  }
  if (uPulseVis > 0.001) {
    float xStart = 0.175;
    float xEnd = 0.825;
    float headX = mix(xStart, xEnd, uPulseP);
    float py = 0.470;
    float track = aaLine(uv.y - py, 0.00055) * step(xStart, uv.x) * step(uv.x, xEnd) * 0.14;
    float trail = step(xStart, uv.x) * step(uv.x, headX) * exp(-(headX - uv.x) * 9.5) * aaLine(uv.y - py, 0.0016);
    float tip = exp(-length(vec2((uv.x - headX) * uAsp, uv.y - py)) * 125.0);
    // Faint damped contact flash at right boundary rule (zero returning echo)
    float endTap = exp(-length(vec2((uv.x - xEnd) * uAsp, uv.y - py)) * 52.0) * smoothstep(0.86, 0.99, uPulseP) * (1.0 - smoothstep(0.99, 1.0, uPulseP) * 0.5);
    col = mix(col, vec3(0.20, 0.22, 0.24), clamp((track + trail * 0.72 + tip * 0.88 + endTap * 0.45) * uPulseVis, 0.0, 0.85));
  }

  // Gentle 3D paper curl illumination along lifted torn edges
  col *= curlShade;
  return col;
}

vec3 renderAbyssPreview(vec2 uv) {
  // Deep cold obsidian vault atmosphere matched directly to darkened S02 B0 (zero synthetic orthographic dashes)
  vec3 topCol = vec3(0.010, 0.016, 0.028);
  vec3 midCol = vec3(0.020, 0.030, 0.048);
  vec3 botCol = vec3(0.004, 0.006, 0.011);
  float horizon = exp(-pow((uv.y - 0.66) * 4.4, 2.0));
  vec3 col = mix(botCol, topCol, smoothstep(0.05, 0.96, uv.y)) + midCol * horizon * 0.85;
  // Tight cold architectural crevasse atmospheric bloom down the center rift
  float shaft = exp(-pow((uv.x - 0.61) * 7.2, 2.0)) * smoothstep(0.08, 0.92, uv.y);
  float mist = 0.82 + 0.18 * mFbm2(vec2(uv.x * 5.0, uv.y * 3.4 - uStageT * 0.04), 3);
  col += vec3(0.048, 0.068, 0.098) * shaft * mist;
  return col;
}

void main() {
  vec2 uv = vUv;
  float eTear = uTear * uTear * (3.0 - 2.0 * uTear);
  float seamL = 0.62 - eTear * 0.155 + deckleEdge(uv.y, 3.1);
  float seamR = 0.62 + eTear * 0.148 + deckleEdge(uv.y, 7.9);

  if (eTear < 0.001) {
    o = vec4(renderCottonPage(uv, 1.0), 1.0);
    return;
  }

  float inGap = smoothstep(seamL - 0.0022, seamL + 0.0016, uv.x) * (1.0 - smoothstep(seamR - 0.0016, seamR + 0.0022, uv.x));
  vec3 abyss = renderAbyssPreview(uv);
  // Crisp soft cast shadows falling from both lifted torn cotton edges into the dark chasm
  float shL = 1.0 - 0.78 * exp(-max(0.0, uv.x - seamL) * 44.0);
  float shR = 1.0 - 0.72 * exp(-max(0.0, seamR - uv.x) * 44.0);
  abyss *= shL * shR;

  bool isLeft = uv.x < 0.5 * (seamL + seamR);
  float shift = isLeft ? eTear * 0.155 : -eTear * 0.148;
  float distEdge = isLeft ? max(0.0, seamL - uv.x) : max(0.0, uv.x - seamR);
  // Subtle perspective upward curl near the torn border
  float curl = exp(-distEdge * 15.0) * eTear;
  vec2 pUv = vec2(
    clamp(uv.x + shift * (1.0 - curl * 0.14), 0.001, 0.999),
    clamp((uv.y - 0.5) * (1.0 - curl * 0.022) + 0.5, 0.001, 0.999)
  );
  // Left curled lip catches crisp cool-warm rim gleam; right lip turns subtly into raking shadow
  float curlShade = isLeft
    ? 1.0 + curl * 0.16 - exp(-distEdge * 80.0) * eTear * 0.08
    : 1.0 - curl * 0.12 + exp(-distEdge * 95.0) * eTear * 0.12;
  vec3 paper = renderCottonPage(pUv, curlShade);

  // Exposed thick fibrous white-cream torn inner cellulose bevel edge with feathery fiber breakup
  float fiberCoarse = mNoise2(vec2(uv.y * 62.0, isLeft ? 2.1 : 8.4));
  float fiberFine = mNoise2(vec2(uv.y * 210.0, isLeft ? 1.4 : 6.2));
  float rimWidth = (0.0085 + 0.0075 * fiberCoarse) * smoothstep(0.0, 0.16, eTear);
  float pulpRim = smoothstep(rimWidth, 0.0006, distEdge) * (0.62 + 0.38 * fiberFine);
  float innerStep = smoothstep(rimWidth * 1.38, rimWidth * 0.85, distEdge) * smoothstep(rimWidth * 0.45, rimWidth * 0.92, distEdge);
  paper *= 1.0 - innerStep * 0.14 * smoothstep(0.0, 0.2, eTear);
  vec3 pulpCol = isLeft ? vec3(1.92, 1.85, 1.70) : vec3(1.22, 1.15, 1.03);
  paper = mix(paper, pulpCol, clamp(pulpRim * 0.88, 0.0, 0.94));

  vec3 col = mix(paper, abyss, inGap);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const s01Request = {
  id: "request",
  title: "那句客套话",
  medium: "graphic",
  enterWith: "fade",
  hud: { color: "auto", font: "monoMed", alpha: 0.72 },
  narrative: {
    role: "setup",
    polarity: "light",
    question: "一篇论文发完后，它承诺的数据真的拿得到吗？",
    claim: "学术论文常以一句客套的数据可用声明结束交付，而点击之后往往只有沉默。",
    evidence: "中性学术期刊末页 Data Availability Statement 日常印刷物证。",
    source: "常见学术出版数据声明惯例（见下幕 Gabelica et al., 2022 实证核查）",
    callback: "埋设论文末页 Data available upon reasonable request. 坐标与 PDF 版式，在 Scene 05 原位划去并翻印为 .science",
  },
  beats: [
    { delay: 1.2, dur: 2.6, hold: 4.6, page: "PDF" },
    { delay: 0.4, dur: 1.0, hold: 2.4, page: "···" },
    { delay: 0.2, dur: 2.8, hold: 2.0, page: "—" },
  ],
  notes: [
    "（静默两秒，等观众自己读完。）发过论文的人，几乎都写过这一句。",
    "你真的按它发过邮件吗？（停一拍。）",
    "结论进了 PDF，过程却留在了那台早晚会换掉的电脑里。",
  ],

  create(ctx) {
    const rt = ctx.gfx.target({ depth: false, samples: 0 });
    const paperPass = ctx.gfx.pass(PAPER_FRAG, {
      uAsp: ctx.gfx.aspect || 16 / 9,
      uStageT: 0,
      uGhostLine: 0,
      uPulseP: 0,
      uPulseVis: 0,
      uTear: 0,
      uB0Fade: 1,
      uBandVis: 1,
    });

    const ov = new Overlay(ctx.gfx, ctx.view);

    // B0 (`Raw: 60` total; completely unmounted on entry to B1 so text.inspect() never accumulates)
    const stampHead = ov.add(ctx.text("AIPOCH Open-Science · 2026", {
      x: 1790, y: 86, size: 21, font: "monoMed", color: "#58524a",
      align: "right", valign: "top", tracking: 0.04,
    }));
    const quoteText = ov.add(ctx.text("“Data available upon reasonable request.”", {
      x: 960, y: 520, size: 56, font: "serifIt", color: "#151412",
      align: "center", valign: "middle", tracking: -0.01,
    }));

    // B1 (`Raw: 8` — minimal 2-word breathing beat)
    const noReplyText = ov.add(ctx.text("No reply.", {
      x: 960, y: 520, size: 46, font: "serifIt", color: "#4b453d",
      align: "center", valign: "middle", tracking: 0.01,
    }));

    // B2 (`Raw: 9` — grounded solidly on the sunlit left cotton half clear of the x=0.62 tear)
    const knifeText = ov.add(ctx.text("别只交一份 PDF。", {
      x: 118, y: 520, size: 74, font: "cjkBold", color: "#151412",
      align: "left", valign: "middle", tracking: -0.015,
    }));

    let pulseSfx = false;
    let tearSfx = false;

    return {
      update(s) {
        const p0 = s.p[0] || 0;
        const p1 = s.p[1] || 0;
        const p2 = s.p[2] || 0;
        const since1 = s._since?.[1] ?? (s.beat >= 1 ? 30 : 0);
        const since2 = s._since?.[2] ?? (s.beat >= 2 ? 30 : 0);

        const sceneExit = s.exit ? clamp(s.exit * 4.5, 0, 1) : 0;

        // Subtle dry Foley inside intentional score silence (`score.map.request = null`)
        if (s.beat === 1 && since1 > 0.08 && !pulseSfx) {
          pulseSfx = true;
          ctx.audio?.sfx?.("tick", { gain: 0.16 });
        }
        if (s.beat === 2 && since2 > 0.22 && !tearSfx) {
          tearSfx = true;
          ctx.audio?.sfx?.("paper", { gain: 0.28 });
        }

        // B0: visual-first 1.2s arrival on bare sunlit cotton journal page (`p0` stays 0 during delay)
        const b0Out = s.beat >= 1 ? smoothRange(0.0, 0.24, since1) : 0;
        const b0StampIn = ease.out2(clamp(p0 * 2.2, 0, 1));
        const b0QuoteIn = ease.out3(clamp(p0 * 1.45, 0, 1));
        if (b0Out >= 0.99 || b0QuoteIn <= 0.002) {
          stampHead.show(0);
          quoteText.show(0);
        } else {
          stampHead.show(b0StampIn, { q: Math.max(b0Out, sceneExit), style: crispFade(6) });
          quoteText.show(b0QuoteIn, { by: "word", stagger: 0.22, q: Math.max(b0Out, sceneExit), style: editorialRise(14, 2.2) });
        }

        // B1: hairline request pulse fires left-to-right and dies dead on right rule, then "No reply."
        const b1Out = s.beat >= 2 ? smoothRange(0.0, 0.22, since2) : 0;
        const pulseProg = s.beat === 1 ? ease.out2(smoothRange(0.04, 0.68, since1)) : s.beat > 1 ? 1 : 0;
        const pulseFade = s.beat === 1
          ? smoothRange(0.02, 0.10, since1) * (1 - smoothRange(0.72, 1.55, since1))
          : 0;
        if (b1Out >= 0.99 || p1 <= 0.002) {
          noReplyText.show(0);
        } else {
          noReplyText.show(clamp(p1 * 1.35, 0, 1), { q: Math.max(b1Out, sceneExit), style: crispFade(8) });
        }

        // B2: fibrous vertical fold tear rips open toward dark archive vault as knife line settles
        const tearOpen = s.beat < 2 ? 0 : ease.io3(clamp(p2 * 0.92, 0, 1));
        const b2In = clamp((p2 - 0.16) / 0.58, 0, 1);
        if (b2In <= 0.002) {
          knifeText.show(0);
        } else {
          knifeText.show(b2In, { by: "line", q: sceneExit, style: editorialRise(18, 3.0) });
        }

        paperPass.u.uAsp.value = ctx.gfx.aspect || 16 / 9;
        paperPass.u.uStageT.value = s.t || 0;
        paperPass.u.uB0Fade.value = lerp(1.0, 0.42, smoothRange(0.0, 0.45, since1));
        paperPass.u.uBandVis.value = (1.0 - smoothRange(0.0, 0.28, since2)) * lerp(1.0, 0.55, smoothRange(0.0, 0.45, since1));
        paperPass.u.uGhostLine.value = s.beat === 1 ? smoothRange(0.10, 0.35, since1) * (1 - b1Out) : 0;
        paperPass.u.uPulseP.value = pulseProg;
        paperPass.u.uPulseVis.value = pulseFade;
        paperPass.u.uTear.value = tearOpen;
      },

      render(out, s) {
        if (s && typeof s === "object") s._depth = null;
        paperPass.render(rt, false);
        ctx.gfx.post(rt, out, {
          exposure: 1.05,
          bloom: 0.06,
          threshold: 1.08,
          halation: 0.05,
          tone: "agx",
          aa: "none",
          contrast: 1.11,
          saturation: 1.04,
          vignette: 0.17,
          grain: 0.015,
          time: s?.t || 0,
        });
        ov.render(out);
      },

      dispose() {
        ctx.gfx.free(rt);
        paperPass.dispose();
        for (const t of [stampHead, quoteText, noReplyText, knifeText]) t.dispose();
      },
    };
  },
};
