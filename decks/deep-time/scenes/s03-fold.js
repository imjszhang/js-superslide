/**
 * Scene 03 · `fold` (`medium: "tactile"`)
 * Sculptural 120x72 undulating heavy cotton-rag archival folio suspended above a dark matte
 * slate drafting table in low raking warm studio light. Its 2048x1152 contour lines are isolated
 * via marching squares directly from Scene 2's exact `calderaHeight(x, z)` function, accented by
 * a live GLSL vermilion transect line, silk-vs-matte ink roughness contrast, backlit cotton SSS,
 * native PCF soft shadow + SSAO, and a physically offset elevated caption strip casting real shadow.
 */

import * as THREE from "three";
import {
  clamp,
  cue,
  ease,
  lerp,
  GLSL_MATH,
  createParametricSurface,
  createSurfaceTexture,
} from "superslide";
import { calderaHeight } from "../field.js";

const SHEET_W = 14.2;
const SHEET_D = 8.4;

function sheetElevation(u, v, curl, waveTime) {
  const diag = u * 0.80 + (1 - v) * 0.20;
  const ra = Math.max(0, 0.92 - diag) * curl * 2.75;
  const cl = Math.min(ra, 2.35);
  const liftRoll = (1 - Math.cos(cl)) * 3.15 * curl;
  const shiftX = (Math.sin(cl) - cl) * 1.95 * curl + curl * 2.1;
  // Pronounced heavy 400 gsm cotton wave even at hold so low raking studio light carves luminous ridges vs cool valleys
  const settleWave =
    Math.sin(u * Math.PI * 2.25 + v * 1.18 - 0.62) * (0.50 + curl * 0.36) +
    Math.cos(v * Math.PI * 1.48 - u * 0.85) * (0.20 + curl * 0.16) +
    Math.sin(u * Math.PI * 3.4 - v * 1.9 + waveTime * 0.45) * 0.025;
  const cornerLift = Math.pow(Math.max(0, 1 - u) * v, 2.2) * 0.72;
  const x = (u - 0.5) * SHEET_W + shiftX;
  const z = (v - 0.5) * SHEET_D;
  const y = 0.94 + liftRoll + cornerLift + settleWave * (0.28 + 0.72 * Math.sin(u * Math.PI));
  return [x, y, z];
}

function buildTopographicTexture() {
  const cols = 256;
  const rows = 148;
  const grid = new Float32Array((cols + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const wz = lerp(-76, 16, v);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const wx = lerp(-48, 48, u);
      const base = calderaHeight(wx, wz);
      // Extend delicate upper-plateau ridge undulations past the sheer eastern escarpment so the entire folio reads like authentic Swisstopo cartography
      const eastRidge =
        base > 8
          ? (Math.sin(wx * 0.16 + wz * 0.09) * 1.9 +
              Math.cos(wx * 0.27 - wz * 0.19) * 1.35 +
              Math.sin(wx * 0.44 + wz * 0.36) * 0.75) *
            clamp((base - 8) / 8, 0, 1)
          : 0;
      grid[j * (cols + 1) + i] = base + eastRidge;
    }
  }

  return createSurfaceTexture({
    width: 4096,
    height: 2304,
    bg: "#faf7f1",
    srgb: true,
    mipmaps: true,
    anisotropy: 16,
    draw(c2d, { width, height, fontCss, drawScaleRuler }) {
      const padX = 188;
      const padY = 160;
      const mapW = width - padX * 2;
      const mapH = height - padY * 2;

      // Crisp Swiss double neatline border with perimeter degree ticks
      c2d.strokeStyle = "rgba(16, 18, 22, 0.62)";
      c2d.lineWidth = 3.2;
      c2d.strokeRect(padX, padY, mapW, mapH);
      c2d.strokeStyle = "rgba(16, 18, 22, 0.24)";
      c2d.lineWidth = 1.8;
      c2d.strokeRect(padX - 14, padY - 14, mapW + 28, mapH + 28);
      for (let gx = 1; gx < 12; gx++) {
        const tx = padX + (gx / 12) * mapW;
        c2d.beginPath();
        c2d.moveTo(tx, padY - 14);
        c2d.lineTo(tx, padY);
        c2d.moveTo(tx, padY + mapH);
        c2d.lineTo(tx, padY + mapH + 14);
        c2d.stroke();
      }
      for (let gy = 1; gy < 7; gy++) {
        const ty = padY + (gy / 7) * mapH;
        c2d.beginPath();
        c2d.moveTo(padX - 14, ty);
        c2d.lineTo(padX, ty);
        c2d.moveTo(padX + mapW, ty);
        c2d.lineTo(padX + mapW + 14, ty);
        c2d.stroke();
      }

      // Subtle cool slate bathymetric tint strictly across the submerged mirror caldera corridor
      const cellW = mapW / cols;
      const cellH = mapH / rows;
      c2d.fillStyle = "rgba(24, 38, 56, 0.055)";
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          if (grid[j * (cols + 1) + i] <= 0) {
            c2d.fillRect(padX + i * cellW, padY + j * cellH, cellW + 1.0, cellH + 1.0);
          }
        }
      }

      // Crisp precision coordinate graticule crosses
      c2d.strokeStyle = "rgba(18, 22, 28, 0.24)";
      c2d.lineWidth = 2.0;
      for (let gy = 1; gy < 7; gy++) {
        for (let gx = 1; gx < 12; gx++) {
          const cx = padX + (gx / 12) * mapW;
          const cy = padY + (gy / 7) * mapH;
          c2d.beginPath();
          c2d.moveTo(cx - 14, cy);
          c2d.lineTo(cx + 14, cy);
          c2d.moveTo(cx, cy - 14);
          c2d.lineTo(cx, cy + 14);
          c2d.stroke();
        }
      }

      // High-resolution 4K marching-squares isolines with strong index vs. intermediate weight hierarchy
      const levels = [];
      for (let k = 0; k < 34; k++) {
        levels.push(0.05 + k * 0.88);
      }

      c2d.lineCap = "round";
      c2d.lineJoin = "round";
      const interp = (a, b, lv) => clamp((lv - a) / (b - a || 1e-6), 0, 1);

      for (let li = 0; li < levels.length; li++) {
        const lv = levels[li];
        const isShore = li === 0;
        const isIndex = li > 0 && li % 4 === 0;
        c2d.beginPath();
        for (let j = 0; j < rows; j++) {
          const y0 = padY + j * cellH;
          const y1 = y0 + cellH;
          const row0 = j * (cols + 1);
          const row1 = row0 + (cols + 1);
          for (let i = 0; i < cols; i++) {
            const v0 = grid[row0 + i];
            const v1 = grid[row0 + i + 1];
            const v2 = grid[row1 + i + 1];
            const v3 = grid[row1 + i];
            const mask =
              (v0 >= lv ? 1 : 0) |
              (v1 >= lv ? 2 : 0) |
              (v2 >= lv ? 4 : 0) |
              (v3 >= lv ? 8 : 0);
            if (mask === 0 || mask === 15) continue;
            const x0 = padX + i * cellW;
            const x1 = x0 + cellW;
            const pts = [];
            if ((v0 >= lv) !== (v1 >= lv)) pts.push([x0 + interp(v0, v1, lv) * cellW, y0]);
            if ((v1 >= lv) !== (v2 >= lv)) pts.push([x1, y0 + interp(v1, v2, lv) * cellH]);
            if ((v2 >= lv) !== (v3 >= lv)) pts.push([x0 + interp(v3, v2, lv) * cellW, y1]);
            if ((v3 >= lv) !== (v0 >= lv)) pts.push([x0, y0 + interp(v0, v3, lv) * cellH]);
            if (pts.length >= 2) {
              c2d.moveTo(pts[0][0], pts[0][1]);
              c2d.lineTo(pts[1][0], pts[1][1]);
            }
            if (pts.length === 4) {
              c2d.moveTo(pts[2][0], pts[2][1]);
              c2d.lineTo(pts[3][0], pts[3][1]);
            }
          }
        }
        if (isShore) {
          c2d.strokeStyle = "#0c0f14";
          c2d.lineWidth = 6.2;
        } else if (isIndex) {
          c2d.strokeStyle = "rgba(14, 17, 22, 0.90)";
          c2d.lineWidth = 4.4;
        } else {
          c2d.strokeStyle = "rgba(38, 44, 52, 0.42)";
          c2d.lineWidth = 1.9;
        }
        c2d.stroke();
      }

      // Pinpoint sentinel stack survey target ring right at (x = 5.9, z = -23.0)
      const su = (5.9 + 48) / 96;
      const sv = (-23.0 + 76) / 92;
      const sx = padX + su * mapW;
      const sy = padY + sv * mapH;
      c2d.strokeStyle = "#d13219";
      c2d.lineWidth = 6.0;
      c2d.beginPath();
      c2d.arc(sx, sy, 42, 0, Math.PI * 2);
      c2d.stroke();
      c2d.fillStyle = "#d13219";
      c2d.beginPath();
      c2d.arc(sx, sy, 11, 0, Math.PI * 2);
      c2d.fill();

      // Crisp legible inline contour spot-elevation labels at 4K scale with clean ivory knockout halos
      const stampElev = (txt, ux, uy) => {
        const ex = padX + ux * mapW;
        const ey = padY + uy * mapH;
        c2d.font = fontCss("monoMed", 44);
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        const tw = c2d.measureText(txt).width;
        c2d.fillStyle = "#faf7f1";
        c2d.fillRect(ex - tw * 0.5 - 16, ey - 24, tw + 32, 48);
        c2d.fillStyle = "#12161d";
        c2d.fillText(txt, ex, ey);
      };
      stampElev("120 m", 0.31, 0.27);
      stampElev("360 m", 0.79, 0.44);
      stampElev("0 m", 0.49, 0.73);

      // Bold legible 4K architectural margin indices
      c2d.fillStyle = "rgba(14, 17, 22, 0.88)";
      c2d.font = fontCss("monoMed", 48);
      c2d.textAlign = "left";
      c2d.textBaseline = "bottom";
      c2d.fillText("SHEET 03  /  CALDERA RELIEF", padX, padY - 34);
      c2d.textAlign = "right";
      c2d.fillText("63.40° N   19.04° W", padX + mapW, padY - 34);

      // Properly proportioned `412 m` numeral seated inside a clean crisp ivory knockout halo (zero contour slash-through!)
      c2d.save();
      c2d.translate(padX + 92, padY + mapH - 116);
      c2d.scale(0.84, 1.0);
      c2d.font = fontCss("textBold", 218);
      const nw = c2d.measureText("412 m").width;
      c2d.fillStyle = "#faf7f1";
      c2d.fillRect(-34, -204, nw + 68, 242);
      c2d.fillStyle = "#0f1217";
      c2d.textAlign = "left";
      c2d.textBaseline = "alphabetic";
      c2d.fillText("412 m", 0, 0);
      c2d.restore();

      // Inset 4K calibration ruler seated over a subtle clean knockout pad well clear of the bottom-right HUD
      const rx = padX + mapW - 860;
      const ry = padY + mapH - 134;
      c2d.fillStyle = "#faf7f1";
      c2d.fillRect(rx - 36, ry - 44, 752, 132);
      drawScaleRuler(c2d, {
        x: rx,
        y: ry,
        length: 680,
        majorTicks: 4,
        minorPerMajor: 4,
        tickSize: 28,
        lineWidth: 3.6,
        color: "rgba(14, 17, 22, 0.86)",
        label: "100 METRES",
        labelOffset: 54,
        preset: "monoMed",
        labelSize: 34,
      });
    },
  });
}

function buildSlipTexture() {
  // Ultra-crisp high-DPI pure museum-white elevated index slip tightly trimmed to label width (zero dead right tail)
  return createSurfaceTexture({
    width: 1440,
    height: 240,
    bg: "#ffffff",
    srgb: true,
    mipmaps: true,
    anisotropy: 16,
    draw(c2d, { width, height, fontCss }) {
      c2d.strokeStyle = "rgba(14, 17, 22, 0.22)";
      c2d.lineWidth = 4;
      c2d.strokeRect(2, 2, width - 4, height - 4);
      c2d.fillStyle = "#d93218";
      c2d.fillRect(0, 0, 22, height);
      c2d.fillStyle = "#0b0d11";
      c2d.font = fontCss("textBold", 82);
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.fillText("Holocene crust: 0.0003%", width * 0.508, height * 0.52);
    },
  });
}

const SHEET_DEFORM_GLSL = `
vec3 evalSheet(vec2 uv, float curl, float wt) {
  float diag = uv.x * 0.80 + (1.0 - uv.y) * 0.20;
  float ra = max(0.0, 0.92 - diag) * curl * 2.75;
  float cl = min(ra, 2.35);
  float liftRoll = (1.0 - cos(cl)) * 3.15 * curl;
  float shiftX = (sin(cl) - cl) * 1.95 * curl + curl * 2.1;
  float settleWave =
    sin(uv.x * 7.0686 + uv.y * 1.18 - 0.62) * (0.50 + curl * 0.36) +
    cos(uv.y * 4.6496 - uv.x * 0.85) * (0.20 + curl * 0.16) +
    sin(uv.x * 10.6814 - uv.y * 1.9 + wt * 0.45) * 0.025;
  float cornerLift = pow(max(0.0, 1.0 - uv.x) * uv.y, 2.2) * 0.72;
  float x = (uv.x - 0.5) * 14.2 + shiftX;
  float z = (uv.y - 0.5) * 8.4;
  float y = 0.94 + liftRoll + cornerLift + settleWave * (0.28 + 0.72 * sin(uv.x * 3.14159265));
  return vec3(x, y, z);
}
`;

export const s03Fold = {
  id: "fold",
  title: "We only stand on the last millimeter.",
  medium: "tactile",
  enterWith: "depth-rift",
  hud: { color: "#e8e3d9", font: "mono", alpha: 0.62 },
  beats: [
    { dur: 2.4, hold: 0.4, page: "03" },
    { dur: 2.9, hold: 3.0, page: "4.54 Ga" },
  ],
  notes: [
    "Flattened back onto a single sheet of archival cotton, the entire caldera collapses into millimeter contour hairlines.",
    "All of recorded human history lives inside the final three ten-thousandths of that thickness.",
  ],
  create(ctx) {
    const stg = ctx.stage({
      fov: 31,
      near: 0.3,
      far: 90,
      ibl: "void",
      shadow: {
        size: 2048,
        extent: 12.5,
        near: 1,
        far: 45,
        dir: [-0.74, 0.50, -0.44],
        target: [0, 0.5, 0],
        dist: 18,
        bias: 0.00055,
        radius: 2.6,
        auto: false,
      },
      depthTexture: true,
      samples: 4,
      aa: "fxaa",
    });

    stg.setLight({
      dir: [-0.74, 0.46, -0.49],
      color: [1.0, 0.93, 0.82],
      intensity: 3.15,
      sky: [0.36, 0.41, 0.49],
      ground: [0.22, 0.19, 0.16],
      rim: [0.95, 0.85, 0.72],
    });

    const bgPass = ctx.gfx.pass(
      `
      void main() {
        vec3 c = mix(vec3(0.016, 0.018, 0.022), vec3(0.032, 0.036, 0.044), vUv.y);
        o = vec4(c, 1.0);
      }`,
      {}
    );

    // Velvet-deep matte obsidian-slate gallery table with quiet studio lighting falloff (zero coarse grey wobble)
    const bedGeo = new THREE.PlaneGeometry(52, 38, 1, 1);
    bedGeo.rotateX(-Math.PI / 2);
    const bedMat = stg.material({
      extraFrag: GLSL_MATH,
      surface: `
        float g = mFbm2(vWorld.xz * 0.38, 4);
        float fine = mAnisoGrain(vWorld.xz * 9.5, vec2(2.4, 1.4), 0.20);
        float pool = 0.52 + 0.55 * exp(-dot(vWorld.xz - vec2(-1.2, -0.4), vWorld.xz - vec2(-1.2, -0.4)) * 0.016);
        s.albedo = vec3(0.0055, 0.0068, 0.0092) * pool * (0.90 + g * 0.16 + (fine - 0.5) * 0.05);
        s.roughness = 0.92;
        s.metallic = 0.01;
        s.normal = mPerturbNormal3(vWorld, vNormal, 6.5, 0.008);
      `,
    });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.userData.noShadow = true;
    stg.add(bed);

    const topoSurf = buildTopographicTexture();
    const uCurl = { value: 1.0 };
    const uTransect = { value: 0.0 };

    const sheetGeo = createParametricSurface(124, 74, (u, v) => [(u - 0.5) * SHEET_W, 0, (v - 0.5) * SHEET_D]);
    const sheetMat = stg.material(
      {
        extraVert: SHEET_DEFORM_GLSL,
        extraFrag: GLSL_MATH,
        uniforms: {
          tPrint: topoSurf.tex,
          uCurl,
          uTransect,
        },
        displace: `
          vec3 p0 = evalSheet(tuv, uCurl, uTime);
          vec3 pu = evalSheet(tuv + vec2(0.004, 0.0), uCurl, uTime);
          vec3 pv = evalSheet(tuv + vec2(0.0, 0.004), uCurl, uTime);
          pos = p0;
          nrm = normalize(cross(pv - p0, pu - p0));
        `,
        surface: `
          // Flip V so Canvas2D top aligns cleanly with sheet far edge (v = 0)
          vec2 pUv = vec2(vUv.x, 1.0 - vUv.y);
          vec3 printLin = texture(tPrint, pUv).rgb;
          float inkMask = clamp(1.0 - dot(printLin, vec3(0.333)) * 1.25, 0.0, 1.0);

          // Live razor-sharp vermilion cross-section transect tracing across the sentinel crest row
          float sv = (-23.0 + 76.0) / 92.0;
          float lineV = (160.0 + sv * (2304.0 - 320.0)) / 2304.0;
          float inMapX = step(0.0459, vUv.x) * step(vUv.x, mix(0.0459, 0.9541, uTransect));
          float cutLine = aaLine(vUv.y - lineV, 0.0014) * inMapX;
          vec3 vermLin = vec3(0.68, 0.045, 0.015);
          printLin = mix(printLin, vermLin, cutLine * 0.95);

          // Cold-press 400 gsm cotton-rag fine micro fiber tooth (never coarse bumpy plaster)
          vec2 fCoord = vUv * vec2(58.0, 34.0);
          float grainH = mAnisoGrain(fCoord, vec2(4.6, 1.4), 0.28);
          float grainV = mAnisoGrain(fCoord + 5.7, vec2(1.4, 4.6), 0.28);
          float pulp = mFbm2(vUv * vec2(11.0, 6.5), 4);
          float tooth = (grainH + grainV) * 0.5;
          vec3 cotton = printLin * (0.962 + (pulp - 0.5) * 0.028 + (tooth - 0.5) * 0.038);

          // Backside of curled heavy sheet stays pristine warm unprinted deckle cotton
          if (!gl_FrontFacing) {
            cotton = vec3(0.76, 0.72, 0.65) * (0.92 + (pulp - 0.5) * 0.09);
            inkMask = 0.0;
          }

          // Subtle deckle edge micro-darkening
          float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          cotton *= mix(0.82, 1.0, smoothstep(0.0, 0.008, edge));

          s.albedo = cotton;
          // Graphite ink & vermilion pigment catch a subtle silk sheen against ultra-matte cotton paper
          s.roughness = mix(0.91 - (tooth - 0.5) * 0.08, 0.44, max(inkMask, cutLine));
          s.metallic = 0.0;
          s.normal = mPerturbNormal3(vec3(vUv * 42.0, 0.0), vNormal, 3.6, 0.012);
          s.sss = 0.34;
          s.sssCol = vec3(1.0, 0.87, 0.68);
        `,
      },
      { side: THREE.DoubleSide }
    );

    const sheetDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { uCurl, uTime: stg.sharedUniforms.uTime },
      vertexShader: `precision highp float;
        in vec3 position;
        in vec2 uv;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uCurl, uTime;
        ${SHEET_DEFORM_GLSL}
        void main() {
          vec3 pos = evalSheet(uv, uCurl, uTime);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });

    const sheet = new THREE.Mesh(sheetGeo, sheetMat);
    sheet.userData.customDepth = true;
    stg.add(sheet);

    // Tightly trimmed elevated museum-white index slip casting crisp soft shadow onto undulating contour lines
    const slipSurf = buildSlipTexture();
    const slipGeo = new THREE.BoxGeometry(3.65, 0.045, 0.60);
    const slipMat = stg.material({
      extraFrag: GLSL_MATH,
      uniforms: { tSlip: slipSurf.tex },
      surface: `
        if (vNormal.y > 0.5) {
          vec3 tx = texture(tSlip, vUv).rgb;
          s.albedo = tx;
          s.roughness = 0.74;
          // Non-linear lift boosts pure museum-white cotton surface while preserving pitch jet-black crisp typography
          s.emissive = pow(clamp(tx, 0.0, 1.0), vec3(2.4)) * 0.42;
        } else {
          s.albedo = vec3(0.84, 0.81, 0.76);
          s.roughness = 0.84;
        }
      `,
    });
    const slip = new THREE.Mesh(slipGeo, slipMat);
    stg.add(slip);

    // Right-aligned editorial statement breaks Scene 2's left-aligned rhythm with generous dark obsidian breathing room
    const ov = ctx.overlay();
    const headline = ctx.text("We only stand\non the last millimeter.", {
      x: 1806,
      y: 92,
      size: 64,
      font: "display",
      color: "#f8f5ef",
      align: "right",
      valign: "top",
      leading: 1.07,
      tracking: -0.022,
    });
    ov.add(headline);

    return {
      update(s) {
        const pUnfurl = cue(s, 0, 0.0, 2.35, ease.out4);
        const pSettle = cue(s, 1, 0.0, 2.4, ease.inOut3);
        // Causal choreography: vermilion transect crosses the sentinel bullseye first, THEN the index slip drops into place
        const pCut = cue(s, 1, 0.0, 1.45, ease.inOut3);
        const pSlip = cue(s, 1, 0.96, 1.35, ease.out4);

        const curl = lerp(1.92, 0.06, clamp(pUnfurl * 0.88 + pSettle * 0.12, 0, 1));
        uCurl.value = curl;
        uTransect.value = pCut;

        // Stronger low raking studio side-key light carving bright ivory cotton crests (~0.92) vs cool pearl troughs (~0.38)
        stg.setLight({
          dir: [lerp(-0.92, -0.87, pUnfurl), lerp(0.24, 0.31, pUnfurl), lerp(-0.26, -0.38, pSettle)],
          color: [1.0, 0.955, 0.885],
          intensity: lerp(7.6, 7.1, pUnfurl),
          sky: [0.14, 0.19, 0.29],
          ground: [0.06, 0.06, 0.07],
        });

        // Subtle framing pull-back seats the bottom-right paper edge cleanly inside deep dark slate clear of `4.54 Ga` HUD
        const camX = lerp(-6.2, -0.35, pUnfurl) + lerp(0, 0.38, pSettle) + Math.sin(s.t * 0.32) * 0.05;
        const camY = lerp(3.9, 13.6, pUnfurl) + lerp(0, 0.55, pSettle) + Math.cos(s.t * 0.25) * 0.04;
        const camZ = lerp(8.4, 12.9, pUnfurl) + lerp(0, 0.35, pSettle);
        stg.look({
          x: camX,
          y: camY,
          z: camZ,
          target: [lerp(1.4, 0.22, pUnfurl), lerp(2.15, 0.72, pUnfurl), lerp(0.4, -0.58, pUnfurl)],
        });

        const sv = (-23.0 + 76.0) / 92.0;
        const lineV = (160.0 + sv * (2304.0 - 320.0)) / 2304.0;
        const anchorPt = sheetElevation(0.655, lineV + 0.082, curl, s.t);
        slip.visible = pSlip > 0.01;
        slip.position.set(
          anchorPt[0] + (1 - pSlip) * 0.95,
          anchorPt[1] + lerp(1.35, 0.34, pSlip),
          anchorPt[2] + 0.08
        );
        slip.rotation.set(lerp(0.16, 0.015, pSlip), lerp(-0.14, -0.045, pSlip), lerp(-0.10, 0.01, pSlip));
        slip.scale.setScalar(lerp(0.92, 1.0, pSlip));

        // Delay headline arrival past the `depth-rift` transition window so zero clipped letters appear at p=0.65
        const qHead = cue(s, 0, 1.42, 0.95, ease.out3);
        headline.show(qHead, {
          by: "line",
          stagger: 0.18,
          q: s.exit || 0,
          style(g, gOut, { ei, eo, tin }) {
            gOut.dy = (1 - ei) * 24;
            gOut.alpha = clamp(tin * 1.9, 0, 1) * (1 - eo);
          },
        });
      },

      render(out, s) {
        // Real displacement-matched PCF cast shadow from both curved cotton folio AND hovering index slip
        sheet.userData.noShadow = true;
        stg.updateShadow({
          onCustomDepth(shadowRt, shadowCam) {
            const prevMat = sheet.material;
            sheet.visible = true;
            sheet.material = sheetDepthMat;
            try {
              ctx.gfx.draw(sheet, shadowCam, shadowRt, { clear: false, clearDepth: false });
            } finally {
              sheet.material = prevMat;
            }
          },
        });
        sheet.userData.noShadow = false;

        // Also override `forceDepth` via custom depth shader? Here depth matches flat bed + sheet closely for subtle AO & depth transitions
        stg.render(out, s, {
          bgPass,
          post: {
            ao: 0.0,
            exposure: 1.06,
            bloom: 0.09,
            threshold: 1.10,
            halation: 0.16,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.13,
            saturation: 1.04,
            vignette: 0.24,
            grain: 0.015,
            time: s.t,
          },
        });
        ov.render(out);
      },

      dispose() {
        stg.dispose();
        bgPass.dispose();
        bedGeo.dispose();
        sheetGeo.dispose();
        sheetDepthMat.dispose();
        topoSurf.dispose();
        slipGeo.dispose();
        slipSurf.dispose();
        headline.dispose();
      },
    };
  },
};
