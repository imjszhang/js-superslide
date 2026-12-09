/**
 * Procedural 1920x1080 nested scale pyramid textures for `decks/deep-zoom`.
 *
 * Every layer paints an opaque warm daylight paper base (#FAF8F4), returns
 * a mipmapped THREE.CanvasTexture AND the exact 16:9 normalized pixel rectangle
 * where its child layer sits inside it — guaranteeing sub-pixel registration
 * across the entire 320.00x continuous GPU zoom.
 */

import * as THREE from "three";
import { fontCss, prng } from "superslide";

const W = 1920;
const H = 1080;

function makeTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  return tex;
}

function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

export function createScalePyramid() {
  const rand = prng(20261015);
  const layers = [];

  // ---------------------------------------------------------------------------
  // L0: YEAR 2026 (1.0x) -> Child L1: OCTOBER (col=1, row=2)
  // ---------------------------------------------------------------------------
  {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");

    g.fillStyle = "#faf8f4";
    g.fillRect(0, 0, W, H);

    // Header
    g.fillStyle = "#161922";
    g.font = fontCss("displayBold", 54);
    g.textBaseline = "alphabetic";
    g.fillText("2026", 96, 98);

    g.fillStyle = "#626978";
    g.font = fontCss("monoMed", 22);
    g.fillText("ANNUAL CAPACITY · 2,480 SCHEDULED BLOCKS", 336, 92);

    const months = [
      "JAN", "FEB", "MAR", "APR",
      "MAY", "JUN", "JUL", "AUG",
      "SEP", "OCT", "NOV", "DEC",
    ];
    const startX = 96;
    const startY = 148;
    const gapX = 24;
    const gapY = 26;
    const cardW = 414;
    const cardH = (cardW * 9) / 16; // 232.875 exact 16:9!

    let octRect = null;
    for (let m = 0; m < 12; m++) {
      const col = m % 4;
      const row = Math.floor(m / 4);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const isOct = m === 9;

      roundRect(g, x, y, cardW, cardH, 10);
      g.fillStyle = "#ffffff";
      g.fill();
      g.lineWidth = isOct ? 3 : 1.5;
      g.strokeStyle = isOct ? "#0f766e" : "#e3dfd7";
      g.stroke();

      g.fillStyle = isOct ? "#0f766e" : "#181c24";
      g.font = fontCss("monoMed", 20);
      g.fillText(months[m], x + 18, y + 32);

      // Mini 7x5 month heat grid inside each month card
      const gw = (cardW - 36 - 6 * 6) / 7;
      const gh = (cardH - 56 - 4 * 6) / 5;
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 7; k++) {
          const dx = x + 18 + k * (gw + 6);
          const dy = y + 44 + r * (gh + 6);
          const busy = rand() > 0.22;
          const isOct15 = isOct && r === 2 && k === 3;
          g.fillStyle = isOct15
            ? "#0d9488"
            : busy
              ? rand() > 0.55 ? "#94a3b8" : "#cbd5e1"
              : "#efeae2";
          roundRect(g, dx, dy, gw, gh, 2);
          g.fill();
        }
      }

      if (isOct) {
        octRect = { cx: x + cardW * 0.5, cy: y + cardH * 0.5, w: cardW, h: cardH };
      }
    }

    layers.push({ tex: makeTex(c), childPx: octRect, scaleFromL0: 1.0 });
  }

  // ---------------------------------------------------------------------------
  // L1: OCTOBER 2026 (4.638x) -> Child L2: THU OCT 15 (col=3, row=2)
  // ---------------------------------------------------------------------------
  {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");

    g.fillStyle = "#faf8f4";
    g.fillRect(0, 0, W, H);

    g.fillStyle = "#0f766e";
    g.font = fontCss("monoMed", 24);
    g.fillText("2026 / Q4", 84, 78);

    g.fillStyle = "#161922";
    g.font = fontCss("displayBold", 60);
    g.fillText("OCTOBER", 84, 144);

    const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
    const startX = 84;
    const startY = 206;
    const cellW = 240;
    const cellH = (cellW * 9) / 16; // 135 exact 16:9!
    const gap = 12;

    for (let d = 0; d < 7; d++) {
      g.fillStyle = d === 3 ? "#0f766e" : "#64748b";
      g.font = fontCss("monoMed", 22);
      g.fillText(days[d], startX + d * (cellW + gap) + 12, 190);
    }

    let day15Rect = null;
    // Oct 1, 2026 = Thursday (col 3) -> grid index 3 .. 33
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < 7; col++) {
        const idx = r * 7 + col;
        const dayNum = idx - 2; // Oct 1 at idx=3
        const x = startX + col * (cellW + gap);
        const y = startY + r * (cellH + gap);
        const inMonth = dayNum >= 1 && dayNum <= 31;
        const isTarget = dayNum === 15;

        roundRect(g, x, y, cellW, cellH, 8);
        g.fillStyle = inMonth ? "#ffffff" : "#f2efe8";
        g.fill();
        g.lineWidth = isTarget ? 3.5 : 1.5;
        g.strokeStyle = isTarget ? "#0d9488" : "#ded9cf";
        g.stroke();

        if (inMonth) {
          g.fillStyle = isTarget ? "#0f766e" : "#1e293b";
          g.font = fontCss(isTarget ? "textBold" : "monoMed", 22);
          g.fillText(String(dayNum).padStart(2, "0"), x + 14, y + 32);

          // Tiny schedule stripes inside weekday cells
          if (col < 5) {
            const bars = isTarget ? 4 : 3 + Math.floor(rand() * 2);
            for (let b = 0; b < bars; b++) {
              const bx = x + 14;
              const by = y + 48 + b * 19;
              const bw = cellW - 28;
              const isClearing = isTarget && b === 2;
              roundRect(g, bx, by, bw, 13, 3);
              g.fillStyle = isClearing ? "#14b8a6" : "#cbd5e1";
              g.fill();
            }
          }
        }

        if (isTarget) {
          day15Rect = { cx: x + cellW * 0.5, cy: y + cellH * 0.5, w: cellW, h: cellH };
        }
      }
    }

    layers.push({ tex: makeTex(c), childPx: day15Rect, scaleFromL0: W / layers[0].childPx.w });
  }

  // ---------------------------------------------------------------------------
  // L2: THURSDAY, OCT 15 (37.10x) -> Child L3: 14:00-14:30 slot (8.625x -> 320.0x)
  // ---------------------------------------------------------------------------
  {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");

    g.fillStyle = "#faf8f4";
    g.fillRect(0, 0, W, H);

    g.fillStyle = "#0f766e";
    g.font = fontCss("monoMed", 24);
    g.fillText("OCTOBER 2026 · WEEK 42", 180, 74);

    g.fillStyle = "#161922";
    g.font = fontCss("displayBold", 56);
    g.fillText("THURSDAY 15", 180, 138);

    // Dense hourly blocks leaving a single crystal-clear emerald window at 14:00–14:30
    const blocks = [
      { y: 185, h: 98, time: "08:30 – 09:45", title: "Architecture Review · Core", busy: true },
      { y: 295, h: 98, time: "10:00 – 11:15", title: "Design Systems Critique", busy: true },
      { y: 405, h: 120, time: "11:30 – 13:30", title: "Product Sync & Planning", busy: true },
      { y: 540, h: 125.2, time: "14:00 – 14:30", title: "UNSCHEDULED · DEEP WORK", busy: false },
      { y: 680, h: 112, time: "14:45 – 16:15", title: "Sprint Demo Rehearsal", busy: true },
      { y: 805, h: 112, time: "16:30 – 18:00", title: "Launch Readiness Sign-Off", busy: true },
    ];

    const colX = 180;
    const colW = 1560;

    //Exact 16:9 target box inside the 14:00-14:30 clearing row: w = 222.61, h = 125.217 -> 8.625x!
    const slotW = 222.6087;
    const slotH = 125.2174;
    const slotX = colX + colW - slotW - 44;
    const slotY = 540;

    for (const blk of blocks) {
      if (blk.busy) {
        roundRect(g, colX, blk.y, colW, blk.h, 12);
        g.fillStyle = "#e8edf3";
        g.fill();
        g.strokeStyle = "#cbd5e1";
        g.lineWidth = 1.5;
        g.stroke();

        // Left slate bar
        roundRect(g, colX, blk.y, 10, blk.h, 4);
        g.fillStyle = "#64748b";
        g.fill();

        g.fillStyle = "#475569";
        g.font = fontCss("monoMed", 20);
        g.fillText(blk.time, colX + 34, blk.y + 42);

        g.fillStyle = "#1e293b";
        g.font = fontCss("textBold", 28);
        g.fillText(blk.title, colX + 34, blk.y + 80);
      } else {
        // The glowing 14:00–14:30 open ribbon
        roundRect(g, colX, blk.y, colW, blk.h, 12);
        g.fillStyle = "#ecfdf5";
        g.fill();
        g.strokeStyle = "#0d9488";
        g.lineWidth = 3;
        g.stroke();

        g.fillStyle = "#0f766e";
        g.font = fontCss("monoMed", 22);
        g.fillText("14:00 – 14:30 · OPEN CLEARING", colX + 34, blk.y + 48);

        g.fillStyle = "#115e59";
        g.font = fontCss("textBold", 32);
        g.fillText("30 Minutes of Unbroken Focus", colX + 34, blk.y + 92);

        // Nested focal portal card on the right matching L3
        roundRect(g, slotX, slotY + 6, slotW, slotH - 12, 10);
        g.fillStyle = "#f0fdfa";
        g.fill();
        g.strokeStyle = "#0f766e";
        g.lineWidth = 2.5;
        g.stroke();

        g.fillStyle = "#0f766e";
        g.font = fontCss("monoMed", 15);
        g.fillText("ENTER 320x", slotX + 26, slotY + 52);
        g.fillStyle = "#134e4a";
        g.font = fontCss("textBold", 20);
        g.fillText("14:00 — 14:30", slotX + 26, slotY + 82);
      }
    }

    layers.push({
      tex: makeTex(c),
      childPx: { cx: slotX + slotW * 0.5, cy: slotY + slotH * 0.5, w: slotW, h: slotH },
      scaleFromL0: layers[1].scaleFromL0 * (W / layers[1].childPx.w),
    });
  }

  // ---------------------------------------------------------------------------
  // L3: 14:00 — 14:30 DEEP WORK CLEARING (320.0x)
  // ---------------------------------------------------------------------------
  {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");

    g.fillStyle = "#f0fdfa";
    g.fillRect(0, 0, W, H);

    // Subtle crisp frame hairline (with generous top margin so corner HUD sits cleanly inside)
    roundRect(g, 56, 36, W - 112, H - 72, 24);
    g.fillStyle = "#ffffff";
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = "#0f766e";
    g.stroke();

    g.fillStyle = "#0d9488";
    g.font = fontCss("monoMed", 28);
    g.fillText("THU OCT 15 · 320.0x MAGNIFICATION", 156, 178);

    g.fillStyle = "#111827";
    g.font = fontCss("displayBold", 154);
    g.fillText("14:00 — 14:30", 150, 390);

    g.fillStyle = "#0f766e";
    g.font = fontCss("textBold", 46);
    g.fillText("30-Minute Protected Clearing", 156, 478);

    // 5-minute precision architectural ruler (14:00 .. 14:30)
    const rx0 = 156;
    const rx1 = W - 156;
    const ry = 710;
    g.strokeStyle = "#99f6e4";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(rx0, ry);
    g.lineTo(rx1, ry);
    g.stroke();

    const marks = ["14:00", "14:05", "14:10", "14:15", "14:20", "14:25", "14:30"];
    for (let i = 0; i < marks.length; i++) {
      const mx = rx0 + (i / (marks.length - 1)) * (rx1 - rx0);
      g.strokeStyle = "#0f766e";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(mx, ry - 26);
      g.lineTo(mx, ry + 26);
      g.stroke();

      g.fillStyle = "#334155";
      g.font = fontCss("monoMed", 26);
      const tw = g.measureText(marks[i]).width;
      g.fillText(marks[i], mx - tw * 0.5, ry + 72);
    }

    g.fillStyle = "#475569";
    g.font = fontCss("text", 34);
    g.fillText("Float64 camera anchor · multi-LOD GPU scale · zero raster pixelation", 156, 910);

    layers.push({
      tex: makeTex(c),
      childPx: null,
      scaleFromL0: layers[2].scaleFromL0 * (W / layers[2].childPx.w),
    });
  }

  return layers;
}
