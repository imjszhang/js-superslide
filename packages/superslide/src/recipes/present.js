/**
 * Presentation-first Layer 2 Scene Recipes for AI-agent decks:
 * - createMetricScene: KPI count-up cards + optional metric bars + SelectBox accent focus
 * - createTimelineScene: Multi-beat horizontal milestone progression (forward & reverse)
 * - createGridScene: Adaptive 2-6 capability/architecture grid with focus lock-on
 * - createSpotlightScene: Annotated code/spec card with beat-synced SelectBox line highlight
 */

import { clamp, ease, hexToRgb, invLerp, lerp } from "../math.js";
import { fontCss } from "../fonts.js";
import { spring } from "../motion.js";
import { resolveTheme } from "./themes.js";
import { createBackdropPass, createEdgeTrigger } from "./helpers.js";

function rgbToHexLocal(r, g, b) {
  const ch = (v) =>
    Math.round(clamp(v) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

function mixHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const k = clamp(t);
  return rgbToHexLocal(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
}

function lumaHex(hex) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Derive crisp opaque surface tokens (card fill, border, track, code canvas)
 * from any theme token set without translucent gray washout.
 */
export function deriveSurfacePalette(theme) {
  const th = resolveTheme(theme);
  const isLight = lumaHex(th.bgA) > 0.5;
  return {
    theme: th,
    isLight,
    cardBg: isLight ? "#ffffff" : mixHex(th.bgB, th.ink, 0.06),
    cardBorder: isLight ? mixHex(th.bgB, th.ink, 0.16) : mixHex(th.bgB, th.ink, 0.18),
    trackBg: isLight ? mixHex(th.bgB, th.ink, 0.14) : mixHex(th.bgB, th.ink, 0.14),
    codeBg: isLight ? "#ffffff" : mixHex(th.bgA, "#05070c", 0.35),
    codeHeaderBg: isLight ? mixHex(th.bgA, th.bgB, 0.65) : mixHex(th.bgB, "#000000", 0.25),
    codeComment: isLight ? mixHex(th.muted, th.bgA, 0.12) : th.muted,
    codeKeyword: th.accent,
    codeString: isLight ? "#0f766e" : mixHex(th.accent, "#6ee7b7", 0.45),
    codeNumber: isLight ? "#b45309" : "#fbbf24",
    codeText: th.ink,
  };
}

/**
 * Deterministically format a metric readout at progress `p in [0, 1]`.
 * Accepts numeric `{ value, from?, prefix?, suffix?, decimals?, comma? }`
 * or literal string `{ value: "Zero" }`.
 */
export function formatMetricValue(metric, progress = 1) {
  const p = clamp(progress);
  const prefix = metric?.prefix || "";
  const suffix = metric?.suffix || "";
  if (typeof metric?.value === "string") {
    return `${prefix}${metric.value}${suffix}`;
  }
  const from = typeof metric?.from === "number" ? metric.from : 0;
  const target = typeof metric?.value === "number" ? metric.value : 0;
  const val = lerp(from, target, p);
  const decimals = Number.isFinite(metric?.decimals)
    ? Math.max(0, metric.decimals)
    : Number.isInteger(target) && Number.isInteger(from)
      ? 0
      : 1;
  const fixed = val.toFixed(decimals);
  let body = fixed;
  if (metric?.comma !== false && Math.abs(val) >= 1000) {
    const [intPart, decPart] = fixed.split(".");
    const formattedInt = Number(intPart).toLocaleString("en-US");
    body = decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
  }
  return `${prefix}${body}${suffix}`;
}

/**
 * Compute non-overlapping grid rectangles inside the 1920x1080 safe frame.
 */
export function computeGridRects(
  count,
  { columns = null, x = 130, y = 310, w = 1660, h = 600, gapX = 32, gapY = 28 } = {}
) {
  const n = Math.max(1, count);
  const cols = columns || (n <= 2 ? n : n === 4 ? 2 : 3);
  const rows = Math.ceil(n / cols);
  const cw = (w - gapX * (cols - 1)) / cols;
  const ch = (h - gapY * (rows - 1)) / rows;
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    out.push({
      x: x + col * (cw + gapX),
      y: y + row * (ch + gapY),
      w: cw,
      h: ch,
      col,
      row,
    });
  }
  return out;
}

/**
 * Compute horizontal timeline card rectangles + aligned spine node centers.
 */
export function computeTimelineRects(
  count,
  { x = 130, y = 390, w = 1660, h = 470, gap = 28, nodeOffsetY = 64 } = {}
) {
  const n = Math.max(1, count);
  const cw = (w - gap * (n - 1)) / n;
  const out = [];
  for (let i = 0; i < n; i++) {
    const rx = x + i * (cw + gap);
    out.push({
      x: rx,
      y,
      w: cw,
      h,
      nodeX: rx + cw * 0.5,
      nodeY: y - nodeOffsetY,
    });
  }
  return out;
}

function makeCardFrame(ctx, ov, pal, { x, y, w, h, order = 2, accentBar = true, barH = 4 }) {
  const bg = new ctx.Rect({ x, y, w, h, color: pal.cardBg, order });
  const bTop = new ctx.Rect({ x, y, w, h: 1.5, color: pal.cardBorder, order: order + 1 });
  const bBot = new ctx.Rect({ x, y: y + h - 1.5, w, h: 1.5, color: pal.cardBorder, order: order + 1 });
  const bL = new ctx.Rect({ x, y, w: 1.5, h, color: pal.cardBorder, order: order + 1 });
  const bR = new ctx.Rect({ x: x + w - 1.5, y, w: 1.5, h, color: pal.cardBorder, order: order + 1 });
  const parts = [bg, bTop, bBot, bL, bR];
  let bar = null;
  if (accentBar) {
    bar = new ctx.Rect({ x, y, w, h: barH, color: pal.theme.accent, order: order + 2 });
    parts.push(bar);
  }
  for (const r of parts) ov.add(r);
  return {
    parts,
    bar,
    setAlpha(a) {
      for (const r of parts) r.alpha(a);
    },
    setYOffset(dy) {
      bg.set(x, y + dy, w, h);
      bTop.set(x, y + dy, w, 1.5);
      bBot.set(x, y + dy + h - 1.5, w, 1.5);
      bL.set(x, y + dy, 1.5, h);
      bR.set(x + w - 1.5, y + dy, 1.5, h);
      if (bar) bar.set(x, y + dy, w, barH);
    },
    dispose() {
      for (const r of parts) r.dispose();
    },
  };
}

function addHeaderTexts(ctx, ov, pal, { kicker = "", headline = "", subtitle = "", x = 130, headY = 165, maxWidth = 1580 }) {
  const kickerTb = kicker
    ? ctx.text(kicker, {
        x,
        y: headY - 56,
        size: 24,
        font: "monoMed",
        color: pal.theme.accent,
        tracking: 0.14,
        maxWidth,
      })
    : null;
  const headTb = headline
    ? ctx.text(headline, {
        x,
        y: headY,
        size: 72,
        font: "displayBold",
        color: pal.theme.ink,
        leading: 1.1,
        tracking: -0.025,
        maxWidth,
      })
    : null;
  const subTb = subtitle
    ? ctx.text(subtitle, {
        x,
        y: 942,
        size: 30,
        font: "text",
        color: pal.theme.muted,
        maxWidth,
      })
    : null;
  if (kickerTb) ov.add(kickerTb);
  if (headTb) ov.add(headTb);
  if (subTb) ov.add(subTb);
  return { kickerTb, headTb, subTb };
}

function updateHeaderTexts({ kickerTb, headTb, subTb }, p0, p1 = p0) {
  if (kickerTb) kickerTb.show(clamp(p0 * 1.6), { style: "fade", by: "glyph", stagger: 0.3 });
  if (headTb) headTb.show(clamp(p0 * 1.2), { style: "rise", by: "word", stagger: 0.35 });
  if (subTb) subTb.show(invLerp(0.35, 1, p1), { style: "fade", by: "line", stagger: 0.25 });
}

/**
 * KPI / Benchmark Metric Cards slide with animated count-up and Beat 1 accent focus.
 */
export function createMetricScene({
  id,
  title,
  kicker = "",
  headline = "Key Metrics",
  subtitle = "",
  metrics = [],
  theme = "editorialDark",
  backdrop = "radial",
  enterWith = "morph-rect",
  notes = [],
} = {}) {
  const pal = deriveSurfacePalette(theme);
  const itemsData = metrics.length ? metrics.slice(0, 4) : [{ value: "0", label: "Metric" }];
  const focusIdx = Math.max(
    0,
    itemsData.findIndex((m) => m.accent)
  );

  return {
    id,
    title: title || headline,
    enterWith,
    hud: pal.theme.hud,
    beats: [
      { dur: 2.1, hold: 3.5 },
      { dur: 1.4, hold: 4.0 },
    ],
    notes,
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: pal.theme.bgA,
        colorB: pal.theme.bgB,
        accent: pal.theme.accent,
      });
      const ov = ctx.overlay();
      const cues = createEdgeTrigger();
      const header = addHeaderTexts(ctx, ov, pal, { kicker, headline, subtitle });

      const rects = computeGridRects(itemsData.length, {
        columns: itemsData.length,
        x: 130,
        y: 320,
        w: 1660,
        h: 540,
        gapX: 30,
      });

      const cards = itemsData.map((m, idx) => {
        const r = rects[idx];
        const frame = makeCardFrame(ctx, ov, pal, {
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          order: 2,
          accentBar: Boolean(m.accent || idx === focusIdx),
        });
        const padX = Math.min(44, r.w * 0.1);
        const innerW = r.w - padX * 2;
        const targetStr = formatMetricValue(m, 1);
        const maxByWidth = Math.floor(innerW / Math.max(2.6, targetStr.length * 0.98));
        const valSize = clamp(Math.min(Math.round(r.w * 0.175), maxByWidth), 40, 96);

        const labelTb = ctx.text(m.label || "", {
          x: r.x + padX,
          y: r.y + 44,
          size: 28,
          font: "textBold",
          color: pal.theme.muted,
          maxWidth: innerW,
        });
        const valY = r.y + 144;
        const valTb = ctx.text(formatMetricValue(m, 0), {
          x: r.x + padX,
          y: valY,
          size: valSize,
          font: "displayBold",
          color: m.accent || idx === focusIdx ? pal.theme.accent : pal.theme.ink,
          tracking: -0.03,
          maxWidth: innerW,
        });
        const detailTb = m.detail
          ? ctx.text(m.detail, {
              x: r.x + padX,
              y: r.y + r.h - 140,
              size: 26,
              font: "text",
              color: pal.theme.muted,
              leading: 1.4,
              maxWidth: innerW,
            })
          : null;

        let barTrack = null;
        let barFill = null;
        if (typeof m.bar === "number") {
          const by = Math.max(r.y + 308, valY + valSize * 1.25 + 26);
          barTrack = new ctx.Rect({ x: r.x + padX, y: by, w: innerW, h: 10, color: pal.trackBg, order: 5 });
          barFill = new ctx.Rect({
            x: r.x + padX,
            y: by,
            w: 4,
            h: 10,
            color: pal.theme.accent,
            order: 6,
          });
          ov.add(barTrack, barFill);
        }

        ov.add(labelTb, valTb);
        if (detailTb) ov.add(detailTb);

        return { m, r, frame, labelTb, valTb, valY, valSize, detailTb, barTrack, barFill, padX, innerW, lastStr: "" };
      });

      const box = new ctx.SelectBox({ color: pal.theme.accent, handle: 8, line: 2.2, glow: 0.28 });
      ov.add(box);

      return {
        carry() {
          const fr = rects[focusIdx];
          return { x: fr.x, y: fr.y, w: fr.w, h: fr.h, radius: 14, color: pal.theme.accent };
        },
        enter() {
          cues.reset();
        },
        update(s) {
          const p0 = s.p[0];
          const p1 = s.p[1];
          updateHeaderTexts(header, p0, p0);

          cards.forEach((c, idx) => {
            const delay = idx * 0.12;
            const local = clamp((p0 - delay) / Math.max(1e-4, 1 - delay));
            const spr = spring(local * 1.1, 0.72, 16);
            const dy = (1 - spr) * 34;
            const focusDim = idx === focusIdx ? 1 : lerp(1, 0.62, ease.io3(p1));
            const cardA = clamp(local * 2.5) * focusDim;

            c.frame.setAlpha(cardA);
            c.frame.setYOffset(dy);

            const countU = ease.out3(local);
            const nextStr = formatMetricValue(c.m, countU);
            if (nextStr !== c.lastStr) {
              c.lastStr = nextStr;
              c.valTb.set(nextStr);
            }
            c.labelTb.y = c.r.y + 44 + dy;
            c.labelTb.alpha = cardA;
            c.labelTb.show(clamp(local * 1.8), { style: "fade" });

            c.valTb.y = c.valY + dy;
            c.valTb.alpha = cardA;
            c.valTb.show(clamp(local * 2.2), { style: "fade" });

            if (c.detailTb) {
              c.detailTb.y = c.r.y + c.r.h - 140 + dy;
              c.detailTb.alpha = cardA;
              c.detailTb.show(invLerp(0.3, 1, local), { style: "fade", by: "line", stagger: 0.2 });
            }
            if (c.barTrack && c.barFill) {
              const valBottom = c.valY + Math.max(c.valTb.box?.h || 0, c.valSize * 1.15);
              const by = Math.max(c.r.y + 308, valBottom + 26) + dy;
              const targetW = Math.max(6, c.innerW * clamp(c.m.bar) * countU);
              c.barTrack.set(c.r.x + c.padX, by, c.innerW, 10).alpha(cardA);
              c.barFill.set(c.r.x + c.padX, by, targetW, 10).alpha(cardA);
            }
          });

          const fr = rects[focusIdx];
          cues.once("metric_focus", p1 > 0.08, () => ctx.sfx("select", { gain: 0.5 }), s);
          box.set(fr.x - 10, fr.y - 10, fr.w + 20, fr.h + 20).appear(p1);
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
        dispose() {
          bg.dispose();
          for (const c of cards) {
            c.frame.dispose();
            if (c.barTrack) c.barTrack.dispose();
            if (c.barFill) c.barFill.dispose();
          }
          box.dispose();
          ov.dispose();
        },
      };
    },
  };
}

/**
 * Multi-beat Horizontal Timeline / Roadmap slide (1 beat per milestone, reversible).
 */
export function createTimelineScene({
  id,
  title,
  kicker = "",
  headline = "Roadmap",
  subtitle = "",
  steps = [],
  theme = "swissLight",
  backdrop = "grid",
  enterWith = "fade",
  notes = [],
} = {}) {
  const pal = deriveSurfacePalette(theme);
  const list = steps.length ? steps.slice(0, 5) : [{ tag: "01", title: "Step 1", body: "" }];
  const beats = list.map((st, idx) => ({
    dur: st.dur ?? (idx === 0 ? 1.8 : 1.35),
    hold: st.hold ?? 3.4,
    page: st.page,
  }));

  return {
    id,
    title: title || headline,
    enterWith,
    hud: pal.theme.hud,
    beats,
    notes: notes.length ? notes : list.map((st) => st.note || ""),
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: pal.theme.bgA,
        colorB: pal.theme.bgB,
        accent: pal.theme.accent,
      });
      const ov = ctx.overlay();
      const cues = createEdgeTrigger();
      const header = addHeaderTexts(ctx, ov, pal, { kicker, headline, subtitle });

      const rects = computeTimelineRects(list.length, {
        x: 130,
        y: 380,
        w: 1660,
        h: 470,
        gap: 26,
        nodeOffsetY: 54,
      });

      // Horizontal spine track & animated progress fill
      const xStart = rects[0].nodeX;
      const xEnd = rects[rects.length - 1].nodeX;
      const spineY = rects[0].nodeY;
      const spineBg = new ctx.Rect({
        x: xStart,
        y: spineY - 2,
        w: Math.max(4, xEnd - xStart),
        h: 4,
        color: pal.trackBg,
        order: 3,
      });
      const spineFill = new ctx.Rect({
        x: xStart,
        y: spineY - 2,
        w: 4,
        h: 4,
        color: pal.theme.accent,
        order: 4,
      });
      ov.add(spineBg, spineFill);

      const nodes = list.map((st, idx) => {
        const r = rects[idx];
        const frame = makeCardFrame(ctx, ov, pal, {
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          order: 2,
          accentBar: true,
        });
        const nodeDot = new ctx.Rect({
          x: r.nodeX - 9,
          y: r.nodeY - 9,
          w: 18,
          h: 18,
          color: pal.theme.accent,
          order: 5,
        });
        ov.add(nodeDot);

        const padX = Math.min(34, r.w * 0.1);
        const innerW = r.w - padX * 2;
        const tagTb = ctx.text(st.tag || String(idx + 1).padStart(2, "0"), {
          x: r.x + padX,
          y: r.y + 40,
          size: 24,
          font: "monoMed",
          color: pal.theme.accent,
          tracking: 0.12,
          maxWidth: innerW,
        });
        const titleTb = ctx.text(st.title || "", {
          x: r.x + padX,
          y: r.y + 102,
          size: clamp(Math.round(r.w * 0.115), 32, 46),
          font: "displayBold",
          color: pal.theme.ink,
          leading: 1.15,
          maxWidth: innerW,
        });
        const bodyTb = st.body
          ? ctx.text(st.body, {
              x: r.x + padX,
              y: r.y + 225,
              size: 25,
              font: "text",
              color: pal.theme.muted,
              leading: 1.45,
              maxWidth: innerW,
            })
          : null;

        ov.add(tagTb, titleTb);
        if (bodyTb) ov.add(bodyTb);
        return { r, frame, nodeDot, tagTb, titleTb, bodyTb };
      });

      const box = new ctx.SelectBox({ color: pal.theme.accent, handle: 7, line: 2.2, glow: 0.25 });
      ov.add(box);

      let lastActiveIdx = 0;

      return {
        carry(s) {
          const idx = Math.min(nodes.length - 1, Math.max(0, s?.beat ?? 0));
          const r = rects[idx];
          return { x: r.x, y: r.y, w: r.w, h: r.h, radius: 12, color: pal.theme.accent };
        },
        enter() {
          cues.reset();
        },
        update(s) {
          const p0 = s.p[0];
          updateHeaderTexts(header, p0, p0);

          let activePos = 0;
          for (let i = 1; i < nodes.length; i++) {
            activePos += ease.io3(s.p[i]);
          }
          lastActiveIdx = Math.min(nodes.length - 1, Math.round(activePos));

          const activeX =
            nodes.length > 1
              ? lerp(xStart, xEnd, activePos / (nodes.length - 1))
              : xStart;
          const baseAlpha = clamp(p0 * 1.8);
          spineBg.alpha(baseAlpha);
          spineFill.set(xStart, spineY - 2, Math.max(4, activeX - xStart), 4).alpha(baseAlpha);

          nodes.forEach((n, idx) => {
            const dist = Math.abs(idx - activePos);
            const focus = clamp(1 - dist);
            const reached = idx <= activePos + 0.05;
            const cardA = baseAlpha * (focus * 0.42 + (reached ? 0.58 : 0.34));
            const reveal = reached ? clamp((p0 - idx * 0.08) * 2.2) : 0.55;

            n.frame.setAlpha(cardA);
            n.nodeDot
              .color(reached ? pal.theme.accent : pal.trackBg)
              .alpha(baseAlpha * (focus * 0.35 + 0.65));

            n.tagTb.alpha = cardA;
            n.tagTb.show(clamp(reveal + 0.3), { style: "fade" });
            n.titleTb.alpha = cardA;
            n.titleTb.show(clamp(reveal + 0.3), { style: "fade", by: "word", stagger: 0.25 });
            if (n.bodyTb) {
              n.bodyTb.alpha = cardA;
              n.bodyTb.show(clamp(reveal + 0.25), { style: "fade", by: "line", stagger: 0.2 });
            }
          });

          // Smooth reversible interpolation across milestone card rects
          const lo = Math.floor(activePos);
          const hi = Math.min(nodes.length - 1, lo + 1);
          const f = activePos - lo;
          const rA = rects[lo];
          const rB = rects[hi];
          const bx = lerp(rA.x, rB.x, f);
          const by = lerp(rA.y, rB.y, f);
          const bw = lerp(rA.w, rB.w, f);
          const bh = lerp(rA.h, rB.h, f);

          for (let i = 1; i < nodes.length; i++) {
            cues.once(`step_${i}`, s.p[i] > 0.1, () => ctx.sfx("click", { gain: 0.45, pitch: 1 + i * 0.04 }), s);
          }

          box.set(bx - 8, by - 8, bw + 16, bh + 16).appear(clamp(p0 * 1.5));
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
        dispose() {
          bg.dispose();
          spineBg.dispose();
          spineFill.dispose();
          for (const n of nodes) {
            n.frame.dispose();
            n.nodeDot.dispose();
          }
          box.dispose();
          ov.dispose();
        },
      };
    },
  };
}

/**
 * Adaptive 2-6 Card Capability Grid slide with Beat 1 SelectBox focus lock-on.
 */
export function createGridScene({
  id,
  title,
  kicker = "",
  headline = "Capabilities",
  subtitle = "",
  cards = [],
  columns = null,
  focusIndex = -1,
  theme = "editorialDark",
  backdrop = "aurora",
  enterWith = "morph-rect",
  notes = [],
} = {}) {
  const pal = deriveSurfacePalette(theme);
  const items = cards.length ? cards.slice(0, 6) : [{ title: "Card", body: "" }];
  const accentedIdx = items.findIndex((c) => c.accent);
  const targetIdx = focusIndex >= 0 ? Math.min(items.length - 1, focusIndex) : accentedIdx >= 0 ? accentedIdx : 0;

  return {
    id,
    title: title || headline,
    enterWith,
    hud: pal.theme.hud,
    beats: [
      { dur: 2.0, hold: 3.5 },
      { dur: 1.4, hold: 4.0 },
    ],
    notes,
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: pal.theme.bgA,
        colorB: pal.theme.bgB,
        accent: pal.theme.accent,
      });
      const ov = ctx.overlay();
      const cues = createEdgeTrigger();
      const header = addHeaderTexts(ctx, ov, pal, { kicker, headline, subtitle });

      const rects = computeGridRects(items.length, {
        columns,
        x: 130,
        y: 280,
        w: 1660,
        h: 615,
        gapX: 28,
        gapY: 26,
      });

      const cells = items.map((card, idx) => {
        const r = rects[idx];
        const frame = makeCardFrame(ctx, ov, pal, {
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          order: 2,
          accentBar: Boolean(card.accent || idx === targetIdx),
        });
        const padX = Math.min(38, r.w * 0.08);
        const innerW = r.w - padX * 2;
        const compact = r.h < 320;

        const tagTb = card.tag
          ? ctx.text(card.tag, {
              x: r.x + padX,
              y: r.y + (compact ? 32 : 44),
              size: 22,
              font: "monoMed",
              color: pal.theme.accent,
              tracking: 0.12,
              maxWidth: innerW,
            })
          : null;
        const titleTb = ctx.text(card.title || "", {
          x: r.x + padX,
          y: r.y + (card.tag ? (compact ? 74 : 96) : compact ? 38 : 48),
          size: compact ? 36 : 44,
          font: "displayBold",
          color: pal.theme.ink,
          leading: 1.15,
          maxWidth: innerW,
        });
        const bodyTb = card.body
          ? ctx.text(card.body, {
              x: r.x + padX,
              y: r.y + (card.tag ? (compact ? 148 : 196) : compact ? 114 : 148),
              size: compact ? 24 : 27,
              font: "text",
              color: pal.theme.muted,
              leading: 1.42,
              maxWidth: innerW,
            })
          : null;

        if (tagTb) ov.add(tagTb);
        ov.add(titleTb);
        if (bodyTb) ov.add(bodyTb);
        return { r, frame, tagTb, titleTb, bodyTb, compact, hasTag: Boolean(card.tag) };
      });

      const box = new ctx.SelectBox({ color: pal.theme.accent, handle: 8, line: 2.2, glow: 0.28 });
      ov.add(box);

      return {
        carry() {
          const fr = rects[targetIdx];
          return { x: fr.x, y: fr.y, w: fr.w, h: fr.h, radius: 14, color: pal.theme.accent };
        },
        enter() {
          cues.reset();
        },
        update(s) {
          const p0 = s.p[0];
          const p1 = s.p[1];
          updateHeaderTexts(header, p0, p0);

          cells.forEach((c, idx) => {
            const delay = idx * 0.08;
            const local = clamp((p0 - delay) / Math.max(1e-4, 1 - delay));
            const spr = spring(local * 1.1, 0.72, 17);
            const dy = (1 - spr) * 28;
            const focusDim = idx === targetIdx ? 1 : lerp(1, 0.56, ease.io3(p1));
            const a = clamp(local * 2.4) * focusDim;

            c.frame.setAlpha(a);
            c.frame.setYOffset(dy);

            if (c.tagTb) {
              c.tagTb.y = c.r.y + (c.compact ? 32 : 44) + dy;
              c.tagTb.alpha = a;
              c.tagTb.show(clamp(local * 1.8), { style: "fade" });
            }
            c.titleTb.y = c.r.y + (c.hasTag ? (c.compact ? 74 : 96) : c.compact ? 38 : 48) + dy;
            c.titleTb.alpha = a;
            c.titleTb.show(clamp(local * 1.6), { style: "fade", by: "word", stagger: 0.25 });

            if (c.bodyTb) {
              c.bodyTb.y = c.r.y + (c.hasTag ? (c.compact ? 148 : 196) : c.compact ? 114 : 148) + dy;
              c.bodyTb.alpha = a;
              c.bodyTb.show(invLerp(0.25, 1, local), { style: "fade", by: "line", stagger: 0.2 });
            }
          });

          const fr = rects[targetIdx];
          cues.once("grid_focus", p1 > 0.08, () => ctx.sfx("select", { gain: 0.5 }), s);
          box.set(fr.x - 9, fr.y - 9, fr.w + 18, fr.h + 18).appear(p1);
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
        dispose() {
          bg.dispose();
          for (const c of cells) c.frame.dispose();
          box.dispose();
          ov.dispose();
        },
      };
    },
  };
}

function drawCodeCardTexture(ctx, pal, { filename, code, w, h }) {
  const { canvas, ctx: g, tex } = ctx.createCanvasTexture(w, h);
  const lines = String(code || "").split("\n");
  const headerH = 54;
  const padTop = headerH + 26;
  const padBot = 24;
  const availH = h - padTop - padBot;
  const lineH = clamp(Math.floor(availH / Math.max(lines.length, 6)), 26, 40);
  const fontSize = Math.round(lineH * 0.58);

  // Opaque card fill & border
  g.fillStyle = pal.codeBg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = pal.codeHeaderBg;
  g.fillRect(0, 0, w, headerH);

  g.strokeStyle = pal.cardBorder;
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.beginPath();
  g.moveTo(0, headerH);
  g.lineTo(w, headerH);
  g.stroke();

  // Header macOS dots & filename
  const dots = ["#e5534b", "#d29922", "#3fb950"];
  dots.forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(28 + i * 20, headerH * 0.5, 6, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = pal.theme.muted;
  g.font = fontCss("monoMed", 20);
  g.textBaseline = "middle";
  g.fillText(filename || "scene.js", 104, headerH * 0.5 + 1);

  // Code lines with lightweight syntax tinting
  const codeFont = fontCss("mono", fontSize);
  const gutterX = 64;
  const textX = 88;
  g.textBaseline = "alphabetic";
  const kwRe = /\b(import|from|export|const|let|return|async|await|new|if|else)\b/g;

  lines.forEach((line, idx) => {
    const baseY = padTop + idx * lineH + fontSize * 0.95;
    // Line number
    g.fillStyle = pal.codeComment;
    g.font = fontCss("mono", Math.max(14, fontSize - 3));
    const numStr = String(idx + 1).padStart(2, " ");
    g.fillText(numStr, gutterX - g.measureText(numStr).width, baseY);

    g.font = codeFont;
    const trim = line.trimStart();
    if (trim.startsWith("//") || trim.startsWith("/*")) {
      g.fillStyle = pal.codeComment;
      g.fillText(line, textX, baseY);
      return;
    }

    // Tokenize keywords, quoted strings, and plain code runs
    let cx = textX;
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"' || line[i] === "'" || line[i] === "`") {
        const q = line[i];
        let j = i + 1;
        while (j < line.length && line[j] !== q) {
          if (line[j] === "\\") j++;
          j++;
        }
        const tok = line.slice(i, Math.min(line.length, j + 1));
        g.fillStyle = pal.codeString;
        g.fillText(tok, cx, baseY);
        cx += g.measureText(tok).width;
        i = j + 1;
        continue;
      }
      if (/[A-Za-z_$]/.test(line[i])) {
        let j = i + 1;
        while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j++;
        const word = line.slice(i, j);
        kwRe.lastIndex = 0;
        g.fillStyle = kwRe.test(word) ? pal.codeKeyword : pal.codeText;
        g.fillText(word, cx, baseY);
        cx += g.measureText(word).width;
        i = j;
        continue;
      }
      if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z0-9_$]/.test(line[i - 1]))) {
        let j = i + 1;
        while (j < line.length && /[0-9.]/.test(line[j])) j++;
        const num = line.slice(i, j);
        g.fillStyle = pal.codeNumber;
        g.fillText(num, cx, baseY);
        cx += g.measureText(num).width;
        i = j;
        continue;
      }
      let j = i + 1;
      while (j < line.length && !/[A-Za-z0-9_$"'\`]/.test(line[j])) j++;
      const chunk = line.slice(i, j);
      g.fillStyle = pal.codeText;
      g.fillText(chunk, cx, baseY);
      cx += g.measureText(chunk).width;
      i = j;
    }
  });

  tex.needsUpdate = true;
  return {
    tex,
    lineRect(startLine, endLine, cardX, cardY) {
      const s0 = Math.max(1, startLine) - 1;
      const e0 = Math.max(s0, (endLine ?? startLine) - 1);
      const ry = cardY + padTop + s0 * lineH - Math.round(lineH * 0.16);
      const rh = (e0 - s0 + 1) * lineH + Math.round(lineH * 0.34);
      return { x: cardX + 18, y: ry, w: w - 36, h: rh };
    },
    dispose() {
      tex.dispose();
    },
  };
}

/**
 * Interactive Code / Spec Spotlight slide:
 * Left procedural code card + right callouts + smooth reversible SelectBox line highlight.
 */
export function createSpotlightScene({
  id,
  title,
  kicker = "",
  headline = "Architecture",
  filename = "scene.js",
  code = "",
  callouts = [],
  theme = "dusk",
  backdrop = "radial",
  enterWith = "morph-rect",
  notes = [],
} = {}) {
  const pal = deriveSurfacePalette(theme);
  const items = callouts.length
    ? callouts
    : [{ title: "Overview", body: "", lines: [1, 1] }];
  const beats = items.map((c, idx) => ({
    dur: c.dur ?? (idx === 0 ? 1.8 : 1.3),
    hold: c.hold ?? 3.6,
    page: c.page,
  }));

  return {
    id,
    title: title || headline,
    enterWith,
    hud: pal.theme.hud,
    beats,
    notes: notes.length ? notes : items.map((c) => c.note || ""),
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: pal.theme.bgA,
        colorB: pal.theme.bgB,
        accent: pal.theme.accent,
      });
      const ov = ctx.overlay();
      const cues = createEdgeTrigger();
      const header = addHeaderTexts(ctx, ov, pal, { kicker, headline });

      const cardX = 130;
      const cardY = 275;
      const cardW = 1010;
      const cardH = 665;
      const codeCanvas = drawCodeCardTexture(ctx, pal, { filename, code, w: cardW, h: cardH });
      const codeRect = new ctx.Rect({
        x: cardX,
        y: cardY,
        w: cardW,
        h: cardH,
        tex: codeCanvas.tex,
        order: 2,
      });
      ov.add(codeRect);

      const calloutBlocks = items.map((c, idx) => {
        const tag = `${String(idx + 1).padStart(2, "0")} / ${String(items.length).padStart(2, "0")}`;
        const counterTb = ctx.text(tag, {
          x: 1200,
          y: 330,
          size: 24,
          font: "monoMed",
          color: pal.theme.accent,
          tracking: 0.14,
          maxWidth: 590,
        });
        const titleTb = ctx.text(c.title || "", {
          x: 1200,
          y: 390,
          size: 46,
          font: "displayBold",
          color: pal.theme.ink,
          leading: 1.15,
          maxWidth: 590,
        });
        const bodyTb = ctx.text(c.body || "", {
          x: 1200,
          y: 525,
          size: 30,
          font: "text",
          color: pal.theme.muted,
          leading: 1.48,
          maxWidth: 590,
        });
        ov.add(counterTb, titleTb, bodyTb);

        const [l0, l1] = Array.isArray(c.lines) ? c.lines : [1, 1];
        return {
          counterTb,
          titleTb,
          bodyTb,
          rect: codeCanvas.lineRect(l0, l1, cardX, cardY),
        };
      });

      const box = new ctx.SelectBox({
        color: pal.theme.accent,
        handle: 7,
        line: 2.2,
        knob: false,
        glow: 0.3,
        fill: 0.08,
      });
      ov.add(box);

      return {
        carry() {
          return { x: cardX, y: cardY, w: cardW, h: cardH, radius: 14, color: pal.theme.accent };
        },
        enter() {
          cues.reset();
        },
        update(s) {
          const p0 = s.p[0];
          updateHeaderTexts(header, p0, p0);

          const cardSpr = spring(clamp(p0 * 1.15), 0.78, 16);
          codeRect.set(cardX, cardY + (1 - cardSpr) * 24, cardW, cardH).alpha(clamp(p0 * 2.2));

          let activePos = 0;
          for (let i = 1; i < calloutBlocks.length; i++) {
            activePos += ease.io3(s.p[i]);
          }

          calloutBlocks.forEach((b, idx) => {
            const vis = clamp(1 - Math.abs(idx - activePos) * 1.35) * clamp(p0 * 2);
            b.counterTb.alpha = vis;
            b.titleTb.alpha = vis;
            b.bodyTb.alpha = vis;
            if (vis > 0.01) {
              b.counterTb.show(1, { style: "fade" });
              b.titleTb.show(clamp(p0 * 1.5), { style: "fade", by: "word", stagger: 0.25 });
              b.bodyTb.show(clamp(p0 * 1.3), { style: "fade", by: "line", stagger: 0.2 });
            } else {
              b.counterTb.show(0);
              b.titleTb.show(0);
              b.bodyTb.show(0);
            }
          });

          const lo = Math.floor(activePos);
          const hi = Math.min(calloutBlocks.length - 1, lo + 1);
          const f = activePos - lo;
          const rA = calloutBlocks[lo].rect;
          const rB = calloutBlocks[hi].rect;
          const lx = lerp(rA.x, rB.x, f);
          const ly = lerp(rA.y, rB.y, f);
          const lw = lerp(rA.w, rB.w, f);
          const lh = lerp(rA.h, rB.h, f);

          for (let i = 1; i < calloutBlocks.length; i++) {
            cues.once(`spot_${i}`, s.p[i] > 0.1, () => ctx.sfx("select", { gain: 0.45, pitch: 1 + i * 0.05 }), s);
          }

          box.set(lx, ly + (1 - cardSpr) * 24, lw, lh).appear(clamp(p0 * 1.6));
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
        dispose() {
          bg.dispose();
          codeRect.dispose();
          codeCanvas.dispose();
          box.dispose();
          ov.dispose();
        },
      };
    },
  };
}
