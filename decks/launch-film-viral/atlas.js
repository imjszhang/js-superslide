/**
 * Swiss Editorial Print Card Atlas & Reversible A/B Card Textures for `decks/launch-film-viral`.
 *
 * Strictly follows `viral-remake-playbook` visual grammar:
 * - Zero cyber-neon gradients, zero glowing pills, zero blurred glass popups.
 * - Pure #FFFFFF gallery stock, matte #0B0C0F obsidian print ink, and flat Pantone swatches.
 */

import * as THREE from "three";

const CJK_SANS = '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
const SWISS_SANS = '"Geist", "Inter", "Helvetica Neue", Arial, sans-serif';
const SWISS_MONO = '"JetBrains Mono", "SF Mono", Menlo, monospace';

function makeCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.flipY = true;
  return { canvas, ctx, tex };
}

/**
 * A-Side (0.00s & 24.00s): Dull corporate-blue PPT card (MAYA 70% familiarity hook).
 */
export function createBoringSlideTexture(w = 960, h = 540) {
  const { canvas, ctx, tex } = makeCanvas(w, h);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  // Subtle dull corporate header bar
  ctx.fillStyle = "#2b5c9e";
  ctx.fillRect(0, 0, w, 108);

  ctx.fillStyle = "#ffffff";
  ctx.font = `600 34px ${CJK_SANS}`;
  ctx.textBaseline = "middle";
  ctx.fillText("Q4 核心业务复盘汇报", 56, 55);

  // Thin dull gray divider
  ctx.fillStyle = "#d8dce3";
  ctx.fillRect(56, 152, w - 112, 2);

  // Three cliché boring bullet points
  const bullets = [
    "持续推进核心业务高质量发展",
    "全面提升跨团队协同交付效率",
    "聚焦关键抓手实现年度新突破",
  ];
  ctx.font = `400 28px ${CJK_SANS}`;
  bullets.forEach((line, i) => {
    const y = 224 + i * 76;
    ctx.fillStyle = "#2b5c9e";
    ctx.fillRect(58, y - 5, 10, 10);
    ctx.fillStyle = "#2c3340";
    ctx.fillText(line, 90, y);
  });

  // Dull gray footer line & page number
  ctx.fillStyle = "#e6e9ef";
  ctx.fillRect(56, h - 68, w - 112, 1.5);
  ctx.fillStyle = "#7b8494";
  ctx.font = `500 18px ${SWISS_MONO}`;
  ctx.textAlign = "right";
  ctx.fillText("1", w - 56, h - 38);

  // Crisp 1px architectural card border
  ctx.strokeStyle = "#d4d8df";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  tex.needsUpdate = true;
  return { canvas, tex };
}

/**
 * B-Side (22.00s -> 23.25s flip): Clean Swiss white card carrying `js-superslide` + vermilion cursor `|`.
 */
export function createBrandCardTexture(w = 960, h = 540) {
  const { canvas, ctx, tex } = makeCanvas(w, h);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  // Faint architectural registration hairlines
  ctx.strokeStyle = "rgba(11, 12, 15, 0.08)";
  ctx.lineWidth = 1;
  ctx.strokeRect(36, 36, w - 72, h - 72);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0b0c0f";
  ctx.font = `700 56px ${SWISS_SANS}`;
  ctx.fillText("js-superslide", w * 0.5 - 10, h * 0.5);

  // Flat Pantone vermilion cursor bar right after wordmark
  const tw = ctx.measureText("js-superslide").width;
  ctx.fillStyle = "#e8451c";
  ctx.fillRect(w * 0.5 - 10 + tw * 0.5 + 10, h * 0.5 - 32, 8, 64);

  ctx.strokeStyle = "#d6d7dc";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  tex.needsUpdate = true;
  return { canvas, tex };
}

/**
 * Draw 8 distinct Swiss high-fashion print cards into a 4x2 (2048x1024) texture atlas:
 * 4 families matching `viral-remake-playbook`:
 * - Pantone Flat Color-Block Cards (0, 1, 4, 5)
 * - Matte Obsidian Invert Cards (2, 6)
 * - Pure Swiss Gallery White Cards (3)
 * - Duotone Architectural Split Card (7)
 */
export function createEditorialAtlas() {
  const W = 2048;
  const H = 1024;
  const CELL = 512;
  const { canvas, ctx, tex } = makeCanvas(W, H);

  const pantoneCards = [
    { bg: "#e8451c", ink: "#ffffff", num: "01", label: "VERMILION 021" },
    { bg: "#1e52e8", ink: "#ffffff", num: "02", label: "COBALT 2728" },
    { bg: "#f2b705", ink: "#0b0c0f", num: "03", label: "CADMIUM 116" },
    { bg: "#0e8f6a", ink: "#ffffff", num: "04", label: "VIRIDIAN 339" },
  ];

  // Helper to paint cell (col, row) where row 0 is top of canvas
  const paintCell = (col, row, drawFn) => {
    ctx.save();
    ctx.translate(col * CELL, row * CELL);
    ctx.beginPath();
    ctx.rect(0, 0, CELL, CELL);
    ctx.clip();
    drawFn(CELL);
    ctx.restore();
  };

  // 4 Flat Pantone Swatch Cards (cols 0 & 1, rows 0 & 1)
  pantoneCards.forEach((p, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    paintCell(col, row, (s) => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, s, s);

      // Top 74% flat solid ink block
      ctx.fillStyle = p.bg;
      ctx.fillRect(16, 16, s - 32, s * 0.72);

      // Bold Swiss numeral + geometric rule inside swatch
      ctx.fillStyle = p.ink;
      ctx.font = `700 132px ${SWISS_SANS}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(p.num, 42, 42);

      ctx.fillRect(42, s * 0.72 - 42, s - 116, 4);

      // Crisp white Pantone footer strip
      ctx.fillStyle = "#0b0c0f";
      ctx.font = `700 28px ${SWISS_MONO}`;
      ctx.textBaseline = "middle";
      ctx.fillText(p.label, 38, s * 0.855);

      ctx.strokeStyle = "#e2e3e8";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, s - 4, s - 4);
    });
  });

  // Cell (2, 0): Matte Obsidian High-Fashion Invert Card A
  paintCell(2, 0, (s) => {
    ctx.fillStyle = "#0b0c0f";
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, s - 56, s - 56);
    ctx.beginPath();
    ctx.moveTo(28, s * 0.56);
    ctx.lineTo(s - 28, s * 0.56);
    ctx.stroke();

    // Flat vermilion square mark + giant white glyph
    ctx.fillStyle = "#e8451c";
    ctx.fillRect(48, 48, 42, 42);

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 116px ${SWISS_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("60", 48, 122);

    ctx.fillStyle = "#d5d8e0";
    ctx.font = `600 28px ${SWISS_MONO}`;
    ctx.fillText("FRAMES / SEC", 48, s * 0.63);
  });

  // Cell (2, 1): Matte Obsidian High-Fashion Invert Card B
  paintCell(2, 1, (s) => {
    ctx.fillStyle = "#0b0c0f";
    ctx.fillRect(0, 0, s, s);

    // Three flat Pantone stripes (matching the `AI` identity mark)
    const stripes = ["#e8451c", "#f2b705", "#1e52e8"];
    stripes.forEach((colHex, i) => {
      ctx.fillStyle = colHex;
      ctx.fillRect(48 + i * 32, 48, 22, 68);
    });

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 108px ${SWISS_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("180°", 48, 168);

    ctx.fillStyle = "#9ea4b3";
    ctx.font = `600 28px ${SWISS_MONO}`;
    ctx.fillText("LINEAR SHUTTER", 48, s - 88);

    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, s - 56, s - 56);
  });

  // Cell (3, 0): Pure Swiss White Exhibition Card
  paintCell(3, 0, (s) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = "rgba(11, 12, 15, 0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, s - 56, s - 56);

    ctx.fillStyle = "#0b0c0f";
    ctx.fillRect(48, 48, s - 96, 10);

    ctx.font = `700 120px ${SWISS_SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("12×", 48, 108);

    ctx.fillStyle = "#e8451c";
    ctx.fillRect(48, s - 130, 56, 56);

    ctx.fillStyle = "#2b2f38";
    ctx.font = `600 26px ${SWISS_MONO}`;
    ctx.fillText("PARALLEL", 124, s - 116);
  });

  // Cell (3, 1): Architectural Duotone Split Card
  paintCell(3, 1, (s) => {
    ctx.fillStyle = "#f4f3ee";
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = "#0b0c0f";
    ctx.fillRect(s * 0.5, 0, s * 0.5, s);

    // Bold vermilion center hairline + split disc
    ctx.fillStyle = "#e8451c";
    ctx.fillRect(s * 0.5 - 3, 0, 6, s);

    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, 118, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fillStyle = "#0b0c0f";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, 118, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.strokeStyle = "#d9dadf";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, s - 4, s - 4);
  });

  tex.needsUpdate = true;
  return { canvas, tex, cols: 4, rows: 2 };
}
