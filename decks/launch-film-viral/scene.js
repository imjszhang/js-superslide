/**
 * `js-superslide` Launch Film — Viral Remake Playbook Edition (`24.000s` @ 120 BPM).
 *
 * Strictly implements the 5 Iron Laws from `viral-remake-playbook`:
 * 1. MAYA 70/30 + Code-Medium Superiority: opens with an instantly recognizable boring PPT card,
 *    then shatters physical limits with 1,296 GPU instanced Swiss print cards bending into a 360° tunnel.
 * 2. Single-Peak Compression: 0–9s stays pure white gallery + B&W `2->4->9` grid (zero color/sub),
 *    followed by `▮ AI` takeover, `一 -> 亿` glitch, and a true 170ms acoustic/motion vacuum before 12.000s drop.
 * 3. Swiss High-Fashion Typography & Show, Don't Tell: zero cyber neon, zero corner tech labels.
 * 4. 4/4 Strong-Beat Sync & Cut on Action: 9.000s spin cut, 12.000s drop, 19.000s hero breakout, 21.500s cursor wipe.
 * 5. Iceberg Reversal & Bit-Identical 3D Flip Loop: `AI 做 PPT` -> cursor rewrites into `js-superslide`,
 *    then flips 180° back into the boring PPT card seamlessly at 24.000s == 0.000s.
 */

import * as THREE from "three";
import {
  cameraShake,
  clamp,
  ease,
  invLerp,
  lerp,
  prng,
  spring,
  GLSL_COLOR,
} from "superslide";
import { createEdgeTrigger } from "superslide/recipes";
import {
  createBoringSlideTexture,
  createBrandCardTexture,
  createEditorialAtlas,
} from "./atlas.js";

const DURATION = 24.0;
const ioSine = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x));

function makeCardGeo(w = 1, h = 1) {
  return new THREE.PlaneGeometry(w, h, 1, 1);
}

export const viralLaunchScene = {
  id: "viral-launch",
  title: "js-superslide — Viral Remake",
  hud: false,
  exactDuration: DURATION,
  beats: [
    { dur: 1.5, hold: 1.5 },
    { dur: 2.5, hold: 1.5 },
    { dur: 7.0, hold: 1.5 },
    { dur: 6.0, hold: 1.0 },
  ],
  notes: [
    "0–5s：无聊蓝条 PPT 开场锚点 → 人类指令「这页太无聊，重做」与「还不够，多来几页」。",
    "5–9s：纯白画廊 + 纯黑白 2→4→9 瑞士网格式蓄压（零彩、零低频），加速旋转 Cut-on-Action 切入黑幕。",
    "9–12s：▮ AI 接管打出「要么，再多 [一→亿] 点？」，结尾 170ms 绝对静默真空。",
    "12–24s：1,296 张高定色卡 360° 曲面隧道爆发 → 英雄卡撞飞 ∞ 满屏反问 → 光标逆转 js-superslide 并 180° 翻卡闭环回第 0 帧。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rtHdr = gfx.target({ samples: 4, depth: true });
    const rtLight = gfx.target({ samples: 4, depth: true });
    const scene3d = new THREE.Scene();
    const emptyScene = new THREE.Scene();
    const cam3d = new THREE.PerspectiveCamera(42, gfx.aspect, 0.1, 120);

    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    // Textures (all procedural Canvas2D, zero external assets)
    const boring = createBoringSlideTexture(960, 540);
    const brand = createBrandCardTexture(960, 540);
    const atlas = createEditorialAtlas();

    // Subtle white gallery background with Swiss architectural hairline grid
    const galleryBg = gfx.pass(
      `uniform float uGridA;
       void main(){
         vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
         vec2 p = (vUv - .5) * asp;
         vec2 g = abs(fract(p * 4.0 - .5) - .5) / max(fwidth(p * 4.0), vec2(1e-4));
         float line = 1.0 - min(min(g.x, g.y), 1.0);
         vec3 col = vec3(1.0) - vec3(0.055) * line * uGridA;
         o = vec4(col, 1.0);
       }`,
      { uGridA: 1 }
    );

    // Subtle obsidian background for 3D tunnel
    const cosmosBg = gfx.pass(
      `void main(){
         vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
         float r = length((vUv - .5) * asp);
         vec3 ctr = vec3(0.016, 0.018, 0.025);
         vec3 edge = vec3(0.004, 0.005, 0.008);
         o = vec4(mix(ctr, edge, smoothstep(0.15, 1.25, r)), 1.0);
       }`
    );

    // -------------------------------------------------------------------------
    // Reversible 3D A/B Hero Card (used at 0–5s & 22.5–24.0s on pure white)
    // -------------------------------------------------------------------------
    const cardW = 2.4;
    const cardH = 1.35;
    const abScene = new THREE.Scene();
    const abCam = new THREE.PerspectiveCamera(36, gfx.aspect, 0.1, 40);
    abCam.position.set(0, 0, 4.15);
    abCam.lookAt(0, 0, 0);

    // Soft cast shadow beneath the 3D card on white paper
    const shadowMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      uniforms: { uA: { value: 0.22 }, uStretch: { value: 1 } },
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `precision highp float;
        in vec2 vUv; out vec4 o;
        uniform float uA, uStretch;
        void main(){
          vec2 p = (vUv - .5) * 2.0;
          vec2 d = abs(p) * vec2(uStretch, 1.0);
          float box = length(max(d - vec2(0.56, 0.54), 0.0));
          float edgeFade = smoothstep(1.0, 0.72, max(abs(p.x), abs(p.y)));
          float sh = exp(-box * 7.5) * edgeFade * uA;
          o = vec4(0.0, 0.0, 0.0, sh);
        }`,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(cardW * 1.48, cardH * 1.56), shadowMat);
    shadowPlane.position.set(0, -0.055, -0.18);
    abScene.add(shadowPlane);

    const makeFaceMat = (tex) =>
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.FrontSide,
        uniforms: {
          tA: { value: tex },
          tAlt: { value: atlas.tex },
          uAlt: { value: 0 },
          uSat: { value: 1 },
          uGlint: { value: 0 },
        },
        vertexShader: `precision highp float;
          in vec3 position; in vec2 uv;
          uniform mat4 modelViewMatrix, projectionMatrix;
          out vec2 vUv;
          void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `precision highp float;
          in vec2 vUv; out vec4 o;
          uniform sampler2D tA, tAlt;
          uniform float uAlt, uSat, uGlint;
          void main(){
            vec3 c0 = texture(tA, vUv).rgb;
            vec2 atlasUv = vec2(vUv.x / 4.0, 0.5 + vUv.y / 2.0);
            vec3 c1 = texture(tAlt, atlasUv).rgb;
            vec3 col = mix(c0, c1, uAlt);
            float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = mix(vec3(l), col, uSat);
            col = mix(col, vec3(0.91, 0.27, 0.11), uGlint);
            o = vec4(col, 1.0);
          }`,
      });

    const cardGroup = new THREE.Group();
    const frontMat = makeFaceMat(boring.tex);
    const backMat = makeFaceMat(brand.tex);
    const frontMesh = new THREE.Mesh(makeCardGeo(cardW, cardH), frontMat);
    const backMesh = new THREE.Mesh(makeCardGeo(cardW, cardH), backMat);
    backMesh.rotation.y = Math.PI;
    cardGroup.add(frontMesh, backMesh);
    abScene.add(cardGroup);

    // -------------------------------------------------------------------------
    // 1,296 GPU Instanced Swiss Print Cards (handles 2 -> 4 -> 9 B&W & 1296 360° Tunnel)
    // -------------------------------------------------------------------------
    const GRID = 36;
    const TOTAL = GRID * GRID; // 1,296
    const rand = prng(8801);
    const basePlane = makeCardGeo(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = basePlane.index;
    instGeo.attributes.position = basePlane.attributes.position;
    instGeo.attributes.uv = basePlane.attributes.uv;

    const aGrid = new Float32Array(TOTAL * 4); // colNorm, rowNorm, texIdx, phase
    const aPre = new Float32Array(TOTAL * 4);  // activeIn9, preX, preY, preScale
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const idx = r * GRID + c;
        const texIdx = Math.floor(rand() * 8);
        const phase = rand() * Math.PI * 2;
        aGrid.set([c / (GRID - 1) - 0.5, r / (GRID - 1) - 0.5, texIdx, phase], idx * 4);
        aPre.set([0, 0, 0, 1], idx * 4);
      }
    }
    // Center 9 indices in the 36x36 grid form the clean 1->2->4->9 pre-climax cards
    const preSlots = [];
    for (let pr = 0; pr < 3; pr++) {
      for (let pc = 0; pc < 3; pc++) {
        const gr = 16 + pr;
        const gc = 16 + pc;
        const idx = gr * GRID + gc;
        preSlots.push({ idx, pc, pr });
        // Curated non-repeating B&W editorial cards for the 3x3 grid
        aGrid[idx * 4 + 2] = (pr * 3 + pc) % 8;
      }
    }
    instGeo.setAttribute("aGrid", new THREE.InstancedBufferAttribute(aGrid, 4));
    instGeo.setAttribute("aPre", new THREE.InstancedBufferAttribute(aPre, 4));
    instGeo.instanceCount = TOTAL;
    instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 120);

    const instMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: {
        tAtlas: { value: atlas.tex },
        uTime: { value: 0 },
        uClimax: { value: 0 },     // 0 = pre-climax 2/4/9 grid, 1 = 1296 tunnel
        uBend: { value: 0 },       // 0 = flat wall, 1 = full 360° cylindrical tunnel
        uSat: { value: 0 },        // 0 = pure B&W Simultaneous Contrast, 1 = full Pantone
        uLinear: { value: 0 },     // 0 = sRGB white gallery, 1 = linear HDR cosmos
        uPreSpin: { value: 0 },    // synchronized 9-grid spin angle
        uPreScale: { value: 0.72 },
        uTunnelZ: { value: 0 },
        uWave: { value: 0 },
      },
      vertexShader: `precision highp float;
        in vec3 position;
        in vec2 uv;
        in vec4 aGrid;
        in vec4 aPre;
        uniform mat4 modelViewMatrix, projectionMatrix;
        uniform float uTime, uClimax, uBend, uPreSpin, uPreScale, uTunnelZ, uWave;
        out vec2 vLocalUv;
        out float vTexA, vTexB, vFade, vFlipSide;

        void main(){
          float gx = aGrid.x;
          float gy = aGrid.y;
          float texIdx = aGrid.z;
          float ph = aGrid.w;

          // Pre-climax 2 / 4 / 9 centered flat layout
          float isPre = aPre.x;
          vec3 pPre = vec3(aPre.y, aPre.z, 0.0);
          float preSz = aPre.w * uPreScale;

          // Climax 36x36 wall -> single continuous curvature equation -> 360° cylinder tunnel!
          float tunnelRadius = 5.4;
          float wallW = 2.0 * 3.14159265 * tunnelRadius; // matches circumference seamlessly!
          float wallH = 18.5;
          float flatX = gx * wallW;
          float flatY = gy * wallH;
          float flatZ = -4.2 + uTunnelZ;

          float theta = gx * 2.0 * 3.14159265 * max(uBend, 0.001);
          float rCur = mix(800.0, tunnelRadius, uBend);
          float cylX = sin(theta) * tunnelRadius;
          float cylZ = (1.0 - cos(theta)) * tunnelRadius * uBend - 4.2 + uTunnelZ;
          // Wrap tunnel seamlessly as camera flies forward across full vertical + depth span
          float zLoop = mod(flatY + uTunnelZ * 1.25 + wallH * 0.5, wallH) - wallH * 0.5;
          float cardZ = mix(flatZ, -zLoop * 1.05 - 1.2, uBend);
          float cardY = mix(flatY, gy * 8.4 + sin(theta * 2.0 + uTime * 1.1) * 0.3, uBend);
          vec3 pCli = vec3(mix(flatX, cylX, uBend), cardY, mix(flatZ, cardZ + (cylZ - flatZ) * 0.65, uBend));

          vec3 center = mix(pPre, pCli, uClimax);
          float sz = mix(preSz, 0.84, uClimax);

          // Card orientation: tangent to cylinder in tunnel mode + rhythmic flip wave
          float waveAng = uWave * sin(gx * 9.0 + gy * 11.0 + uTime * 3.2 + ph);
          float rotY = mix(uPreSpin, -theta * uBend + waveAng, uClimax);
          float cR = cos(rotY), sR = sin(rotY);

          vec3 local = vec3(position.x * sz, position.y * sz, 0.0);
          vec3 rotated = vec3(local.x * cR, local.y, -local.x * sR);
          vec3 world = center + rotated;

          float distFade = mix(isPre, 1.0, uClimax);
          vFade = distFade * step(0.01, sz);
          vLocalUv = uv;
          vFlipSide = step(0.0, cR);
          vTexA = texIdx;
          vTexB = mod(texIdx + 3.0, 8.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader:
        "precision highp float;\n" +
        GLSL_COLOR +
        `
        in vec2 vLocalUv;
        in float vTexA, vTexB, vFade, vFlipSide;
        out vec4 o;
        uniform sampler2D tAtlas;
        uniform float uSat, uLinear;

        vec3 sampleCell(float id, vec2 uv){
          float col = mod(id, 4.0);
          float row = floor(id / 4.0);
          vec2 cellUv = vec2((col + uv.x) / 4.0, (1.0 - row + uv.y - 1.0) / 2.0 + 0.5);
          // row 0 is top of canvas (flipY=true -> v in [0.5, 1.0]); row 1 is bottom (v in [0.0, 0.5])
          float vBase = row < 0.5 ? 0.5 : 0.0;
          return texture(tAtlas, vec2((col + uv.x) * 0.25, vBase + uv.y * 0.5)).rgb;
        }

        void main(){
          if(vFade < 0.01) discard;
          vec2 uv = vFlipSide > 0.5 ? vLocalUv : vec2(1.0 - vLocalUv.x, vLocalUv.y);
          float id = vFlipSide > 0.5 ? vTexA : vTexB;
          vec3 col = sampleCell(id, uv);
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          // High-contrast monochrome print look when uSat == 0
          vec3 mono = vec3(smoothstep(0.06, 0.94, lum));
          col = mix(mono, col, uSat);
          if(uLinear > 0.5) col = toLin(clamp(col, 0., 1.));
          o = vec4(col, vFade);
        }`,
    });

    const instMesh = new THREE.Mesh(instGeo, instMat);
    instMesh.frustumCulled = false;
    scene3d.add(instMesh);

    // -------------------------------------------------------------------------
    // Hero Breakout Card (18.00–19.00s rushes straight toward camera, fills 100% at 19.000s)
    // -------------------------------------------------------------------------
    const heroTex = (() => {
      const c = document.createElement("canvas");
      c.width = 960;
      c.height = 540;
      const g = c.getContext("2d");
      g.fillStyle = "#0b0c0f";
      g.fillRect(0, 0, 960, 540);
      g.strokeStyle = "rgba(255,255,255,0.16)";
      g.lineWidth = 2;
      g.strokeRect(28, 28, 904, 484);
      ["#e8451c", "#f2b705", "#1e52e8"].forEach((hex, i) => {
        g.fillStyle = hex;
        g.fillRect(68 + i * 28, 64, 18, 56);
      });
      g.fillStyle = "#ffffff";
      g.font = '700 44px "Geist", "Helvetica Neue", Arial, sans-serif';
      g.fillText("AI", 170, 108);
      const tex = new THREE.CanvasTexture(c);
      tex.flipY = true;
      tex.needsUpdate = true;
      return tex;
    })();
    const heroMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { tA: { value: heroTex } },
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader:
        "precision highp float;\n" +
        GLSL_COLOR +
        `in vec2 vUv; out vec4 o; uniform sampler2D tA;
         void main(){ o = vec4(toLin(texture(tA, vUv).rgb), 1.0); }`,
    });
    const heroCard = new THREE.Mesh(makeCardGeo(2.8, 1.575), heroMat);
    heroCard.visible = false;
    scene3d.add(heroCard);

    // -------------------------------------------------------------------------
    // Crisp 2D Swiss Overlay Elements (Identity Chips, Dialogues, Counter, Cursor)
    // -------------------------------------------------------------------------
    const humanChipSq = new ctx.Rect({ x: 140, y: 314, w: 24, h: 24, color: "#0b0c0f", order: 12 }).alpha(0);
    const humanChipLabel = ctx.text("我", {
      x: 178,
      y: 326,
      size: 28,
      font: "cjkBold",
      color: "#0b0c0f",
      valign: "middle",
    });

    const humanLine = ctx.text("这页太无聊，重做", {
      x: 140,
      y: 448,
      size: 72,
      font: "cjkBold",
      color: "#0b0c0f",
      valign: "middle",
      maxWidth: 720,
    });
    const humanLine2 = ctx.text("还不够，多来几页", {
      x: 140,
      y: 448,
      size: 72,
      font: "cjkBold",
      color: "#0b0c0f",
      valign: "middle",
      maxWidth: 720,
    });

    const selBox = new ctx.SelectBox({
      color: "#e8451c",
      handle: 9,
      line: 2.6,
      knob: false,
      glow: 0.08,
    });

    // Top-right minimal page counter (knocked off screen at 18.50s)
    const countTb = ctx.text("1 页", {
      x: 1810,
      y: 92,
      size: 32,
      font: "cjkBold",
      color: "#0b0c0f",
      align: "right",
      valign: "middle",
    });

    // Mirror 3-stripe `▮ AI` identity badge (top-left)
    const aiStripe1 = new ctx.Rect({ x: 140, y: 84, w: 10, h: 36, color: "#e8451c", order: 12 }).alpha(0);
    const aiStripe2 = new ctx.Rect({ x: 155, y: 84, w: 10, h: 36, color: "#f2b705", order: 12 }).alpha(0);
    const aiStripe3 = new ctx.Rect({ x: 170, y: 84, w: 10, h: 36, color: "#1e52e8", order: 12 }).alpha(0);
    const aiChipLabel = ctx.text("AI", {
      x: 196,
      y: 102,
      size: 32,
      font: "displayBold",
      color: "#ffffff",
      valign: "middle",
    });

    // Act 3 (`9.00–12.00s`) AI takeover lines + flat Pantone swatch tile `一 -> 亿`
    const aiTakePre = ctx.text("要么，再多", {
      x: 848,
      y: 540,
      size: 88,
      font: "cjkBold",
      color: "#ffffff",
      align: "right",
      valign: "middle",
    });
    const aiTileBg = new ctx.Rect({ x: 874, y: 472, w: 136, h: 136, color: "#20232b", order: 8 }).alpha(0);
    const aiTileGlyphA = ctx.text("一", {
      x: 942,
      y: 540,
      size: 88,
      font: "cjkBold",
      color: "#ffffff",
      align: "center",
      valign: "middle",
    });
    aiTileGlyphA.mesh.renderOrder = 14;
    const aiTileGlyphB = ctx.text("亿", {
      x: 942,
      y: 540,
      size: 88,
      font: "cjkBold",
      color: "#ffffff",
      align: "center",
      valign: "middle",
    });
    aiTileGlyphB.mesh.renderOrder = 14;
    const aiTakePost = ctx.text("点？", {
      x: 1036,
      y: 540,
      size: 88,
      font: "cjkBold",
      color: "#ffffff",
      align: "left",
      valign: "middle",
    });

    // Act 5 (`19.00–22.50s`) Callback & Reversal
    const aiEnough = ctx.text("现在够了吗？", {
      x: 960,
      y: 540,
      size: 96,
      font: "cjkBold",
      color: "#ffffff",
      align: "center",
      valign: "middle",
    });

    const aiSmug = ctx.text("AI   做   PPT", {
      x: 960,
      y: 540,
      size: 98,
      font: "cjkBold",
      color: "#0b0c0f",
      align: "center",
      valign: "middle",
    });
    const brandFinal = ctx.text("js-superslide", {
      x: 960,
      y: 540,
      size: 112,
      font: "displayBold",
      color: "#0b0c0f",
      align: "center",
      valign: "middle",
      tracking: -0.035,
    });
    const cursorBar = new ctx.Rect({ x: 520, y: 470, w: 14, h: 140, color: "#e8451c", order: 15 }).alpha(0);

    ov.add(
      humanChipSq,
      humanChipLabel,
      humanLine,
      humanLine2,
      selBox,
      countTb,
      aiStripe1,
      aiStripe2,
      aiStripe3,
      aiChipLabel,
      aiTakePre,
      aiTileBg,
      aiTileGlyphA,
      aiTileGlyphB,
      aiTakePost,
      aiEnough,
      aiSmug,
      brandFinal,
      cursorBar
    );

    const hideAllOverlay = () => {
      humanChipSq.alpha(0);
      humanChipLabel.mesh.visible = false;
      humanLine.mesh.visible = false;
      humanLine2.mesh.visible = false;
      selBox.alpha(0);
      countTb.mesh.visible = false;
      aiStripe1.alpha(0);
      aiStripe2.alpha(0);
      aiStripe3.alpha(0);
      aiChipLabel.mesh.visible = false;
      aiTakePre.mesh.visible = false;
      aiTileBg.alpha(0);
      aiTileGlyphA.mesh.visible = false;
      aiTileGlyphB.mesh.visible = false;
      aiTakePost.mesh.visible = false;
      aiEnough.mesh.visible = false;
      aiSmug.mesh.visible = false;
      brandFinal.mesh.visible = false;
      cursorBar.alpha(0);
    };

    const setPreGridLayout = (count) => {
      const arr = instGeo.attributes.aPre.array;
      for (let i = 0; i < TOTAL; i++) arr[i * 4] = 0;

      if (count === 2) {
        const xs = [-0.95, 0.95];
        for (let k = 0; k < 2; k++) {
          const i = preSlots[k].idx * 4;
          arr[i] = 1;
          arr[i + 1] = xs[k];
          arr[i + 2] = 0;
          arr[i + 3] = 1.52;
        }
      } else if (count === 4) {
        const coords = [
          [-0.78, 0.56],
          [0.78, 0.56],
          [-0.78, -0.56],
          [0.78, -0.56],
        ];
        for (let k = 0; k < 4; k++) {
          const i = preSlots[k].idx * 4;
          arr[i] = 1;
          arr[i + 1] = coords[k][0];
          arr[i + 2] = coords[k][1];
          arr[i + 3] = 0.96;
        }
      } else if (count === 9) {
        for (let k = 0; k < 9; k++) {
          const { idx, pc, pr } = preSlots[k];
          const i = idx * 4;
          arr[i] = 1;
          arr[i + 1] = (pc - 1) * 0.92;
          arr[i + 2] = (1 - pr) * 0.72;
          arr[i + 3] = 0.62;
        }
      }
      instGeo.attributes.aPre.needsUpdate = true;
    };

    let lastGridCount = -1;
    let lastCountText = "";
    let renderMode = "white-ab"; // "white-ab" | "white-grid" | "dark-hdr" | "dark-solid"

    return {
      enter() {
        cues.reset();
        lastGridCount = -1;
      },
      resize() {
        abCam.aspect = gfx.aspect;
        abCam.updateProjectionMatrix();
        cam3d.aspect = gfx.aspect;
        cam3d.updateProjectionMatrix();
      },
      update(s) {
        const t = ((s.t % DURATION) + DURATION) % DURATION;
        // Reset edge triggers cleanly on wrap
        if (t < 0.2 && s.t > 1.0) cues.reset();
        hideAllOverlay();

        abCam.aspect = gfx.aspect;
        abCam.updateProjectionMatrix();
        cam3d.aspect = gfx.aspect;
        cam3d.updateProjectionMatrix();

        // ---------------------------------------------------------------------
        // PHASE 1: 0.00–5.00s — MAYA Boring PPT Card + Human Prompt
        // ---------------------------------------------------------------------
        if (t < 5.0) {
          renderMode = "white-ab";
          galleryBg.u.uGridA.value = 1.0;

          const moveK = t >= 1.5 ? spring(t - 1.5, 0.72, 16) : 0;
          const cardX = lerp(0, 0.78, moveK);
          const cardSc = lerp(1.0, 0.68, moveK);
          cardGroup.position.set(cardX, 0, 0);
          cardGroup.rotation.set(0, 0, 0);
          cardGroup.scale.setScalar(cardSc);
          shadowPlane.position.set(cardX, -0.055 * cardSc, -0.18);
          shadowPlane.scale.setScalar(cardSc);
          shadowMat.uniforms.uA.value = 0.2;
          shadowMat.uniforms.uStretch.value = 1;

          // Wipe card from dull boring blue -> clean Swiss monochrome at t = 3.00s (snappy 120ms switch)
          const swapK = t >= 3.0 ? clamp((t - 3.0) / 0.12) : 0;
          frontMat.uniforms.uAlt.value = swapK;
          frontMat.uniforms.uSat.value = 1 - swapK;
          frontMat.uniforms.uGlint.value = 0;

          if (t >= 1.5) {
            const hIn = clamp((t - 1.5) / 0.32);
            const hOut = t >= 4.78 ? clamp((t - 4.78) / 0.22) : 0;
            humanChipSq.alpha(hIn * (1 - hOut));
            humanChipLabel.alpha = hIn * (1 - hOut);
            humanChipLabel.show(1, { style: "fade" });

            if (t < 4.0) {
              humanLine.alpha = 1;
              humanLine.show(hIn, { style: "rise", by: "word", stagger: 0.25 });
            } else {
              const p2 = clamp((t - 4.0) / 0.3);
              humanLine2.alpha = 1 - hOut;
              humanLine2.show(p2, { style: "rise", by: "word", stagger: 0.25 });
            }
          }

          if (t >= 3.0) {
            const selT = clamp((t - 3.0) / 0.35);
            const fadeOut = 1 - clamp((t - 4.78) / 0.22);
            selBox
              .set(1122, 355, 676, 370)
              .alpha(clamp(selT * 3) * fadeOut)
              .size(Math.max(0.1, ease.outBack(selT, 1.8)));

            if (lastCountText !== "1 页") {
              lastCountText = "1 页";
              countTb.set("1 页");
            }
            countTb.style({ color: "#0b0c0f" });
            countTb.alpha = clamp((t - 3.0) / 0.25);
            countTb.show(1, { style: "fade" });
          }

          cues.once("s1_pop", t >= 1.5, () => ctx.sfx("click", { gain: 0.55 }), s);
          cues.once("s1_sel", t >= 3.0, () => ctx.sfx("select", { gain: 0.65 }), s);
          cues.once("s1_more", t >= 4.0, () => ctx.sfx("click", { gain: 0.55, pitch: 1.08 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // PHASE 2: 5.00–9.00s — Powers of Ten B&W Pre-Climax (2 -> 4 -> 9)
        // ---------------------------------------------------------------------
        if (t < 9.0) {
          renderMode = "white-grid";
          galleryBg.u.uGridA.value = 1.0;

          const count = t < 6.0 ? 2 : t < 7.0 ? 4 : 9;
          const label = `${count} 页`;
          if (count !== lastGridCount) {
            setPreGridLayout(count);
            lastGridCount = count;
          }
          if (lastCountText !== label) {
            lastCountText = label;
            countTb.set(label);
          }
          countTb.style({ color: "#0b0c0f" });
          countTb.alpha = 1;
          countTb.show(1, { style: "fade" });

          const stepStart = count === 2 ? 5.0 : count === 4 ? 6.0 : 7.0;
          const popScale = spring(t - stepStart, 0.62, 22);

          // 7.50–9.00s: accelerate 9 cards into 9.000s peak velocity Cut on Action!
          const spinU = t >= 7.5 ? clamp((t - 7.5) / 1.5) : 0;
          const spinAng = spinU > 0 ? Math.PI * 2 * ease.in3(spinU) : 0;

          cam3d.position.set(0, 0, lerp(4.2, 3.65, spinU));
          cam3d.lookAt(0, 0, 0);
          cam3d.updateMatrixWorld();

          instMat.uniforms.uTime.value = t;
          instMat.uniforms.uClimax.value = 0;
          instMat.uniforms.uBend.value = 0;
          instMat.uniforms.uSat.value = 0; // Pure B&W Simultaneous Contrast!
          instMat.uniforms.uLinear.value = 0;
          instMat.uniforms.uPreSpin.value = spinAng;
          instMat.uniforms.uPreScale.value = 0.55 + 0.45 * popScale;
          heroCard.visible = false;

          cues.once("p2_2", t >= 5.0, () => ctx.sfx("select", { gain: 0.58, pitch: 1.0 }), s);
          cues.once("p2_4", t >= 6.0, () => ctx.sfx("select", { gain: 0.62, pitch: 1.12 }), s);
          cues.once("p2_9", t >= 7.0, () => ctx.sfx("select", { gain: 0.68, pitch: 1.26 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // PHASE 3: 9.00–12.00s — `▮ AI` Takeover + Glitch (`一 -> 亿`) + 170ms Vacuum
        // ---------------------------------------------------------------------
        if (t < 12.0) {
          renderMode = "dark-solid";
          const isGlitch = t >= 10.5;
          const isVacuum = t >= 11.83;

          // Identity chip `▮ AI`
          const aiIn = clamp((t - 9.0) / 0.22);
          aiStripe1.alpha(aiIn);
          aiStripe2.alpha(aiIn);
          aiStripe3.alpha(aiIn);
          aiChipLabel.style({ color: "#ffffff" });
          aiChipLabel.alpha = aiIn;
          aiChipLabel.show(1, { style: "fade" });

          const sh = isGlitch ? cameraShake(t, 10.5, { ampX: 16, ampY: 11, decay: 14, freq: 38, seed: 3 }) : { x: 0, y: 0 };
          const vacScale = isVacuum ? lerp(1.0, 0.91, ease.in2((t - 11.83) / 0.17)) : 1.0;

          aiTakePre.x = 848 + sh.x;
          aiTakePre.y = 540 + sh.y;
          aiTakePre.scale = vacScale;
          aiTakePre.show(clamp((t - 9.0) / 0.25), { style: "rise", by: "word", stagger: 0.2 });

          aiTileBg
            .color(isGlitch ? "#e8451c" : "#22252e")
            .set(874 + sh.x, 472 + sh.y, 136 * vacScale, 136 * vacScale)
            .alpha(aiIn);

          if (!isGlitch) {
            aiTileGlyphA.x = 942 + sh.x;
            aiTileGlyphA.y = 540 + sh.y;
            aiTileGlyphA.scale = vacScale;
            aiTileGlyphA.show(aiIn, { style: "fade" });
          } else {
            aiTileGlyphB.x = 942 + sh.x;
            aiTileGlyphB.y = 540 + sh.y;
            aiTileGlyphB.scale = vacScale * (1 + 0.12 * Math.exp(-10 * (t - 10.5)));
            aiTileGlyphB.show(1, { style: "fade" });
          }

          aiTakePost.x = 1036 + sh.x;
          aiTakePost.y = 540 + sh.y;
          aiTakePost.scale = vacScale;
          aiTakePost.show(clamp((t - 9.12) / 0.25), { style: "fade" });

          cues.once("p3_take", t >= 9.0, () => ctx.sfx("impact", { gain: 0.56 }), s);
          cues.once("p3_glitch", t >= 10.5, () => {
            ctx.sfx("click", { gain: 0.72, pitch: 0.74 });
            ctx.sfx("type", { gain: 0.62, pitch: 1.38 });
          }, s);
          return;
        }

        // ---------------------------------------------------------------------
        // PHASE 4: 12.00–19.00s — 1,296-Card 360° Curved Tunnel + Hero Breakout
        // ---------------------------------------------------------------------
        if (t < 19.0) {
          renderMode = "dark-hdr";
          const ct = t - 12.0; // 0..7s inside climax

          const bend = ioSine(invLerp(0.4, 2.8, ct));
          const flyZ = ct * 1.65;
          const shake = cameraShake(t, 12.0, { ampX: 0.14, ampY: 0.1, ampRot: 0.015, decay: 6.5, freq: 26, seed: 9 });

          cam3d.position.set(shake.x, Math.sin(ct * 1.1) * 0.24 + shake.y, lerp(7.8, 2.35, bend));
          cam3d.lookAt(Math.sin(ct * 0.45) * 0.7 * bend, 0.2 * bend, -4.5);
          cam3d.rotation.z += shake.rot + Math.sin(ct * 0.7) * 0.035 * bend;
          cam3d.updateMatrixWorld();

          instMat.uniforms.uTime.value = t;
          instMat.uniforms.uClimax.value = 1;
          instMat.uniforms.uBend.value = bend;
          instMat.uniforms.uSat.value = 1; // Full Pantone Color Explosion!
          instMat.uniforms.uLinear.value = 1;
          instMat.uniforms.uPreSpin.value = 0;
          instMat.uniforms.uPreScale.value = 1;
          instMat.uniforms.uTunnelZ.value = flyZ;
          instMat.uniforms.uWave.value = 0.85;

          // Identity badge stays understated top-left
          aiStripe1.alpha(0.85);
          aiStripe2.alpha(0.85);
          aiStripe3.alpha(0.85);
          aiChipLabel.style({ color: "#ffffff" });
          aiChipLabel.alpha = 0.85;
          aiChipLabel.show(1, { style: "fade" });

          // Exponential counter: 9 -> 64 -> 512 -> 1,024+ -> ∞ 款
          const cText =
            ct < 0.8 ? "64 页" : ct < 1.8 ? "512 页" : ct < 3.0 ? "1,024+ 页" : "∞ 页";
          if (lastCountText !== cText) {
            lastCountText = cText;
            countTb.set(cText);
          }
          countTb.style({ color: "#ffffff" });

          // Physical 4th-Wall Hero Card Breakout (18.00–19.00s)
          if (t >= 18.0) {
            const bt = clamp((t - 18.0) / 1.0);
            const rush = ease.in3(bt);
            heroCard.visible = true;
            // Start deep in tunnel, rush directly in front of camera lens by 19.000s
            const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam3d.quaternion);
            const dist = lerp(7.0, 0.45, rush);
            heroCard.position.copy(cam3d.position).addScaledVector(camDir, dist);
            heroCard.quaternion.copy(cam3d.quaternion);
            heroCard.scale.setScalar(lerp(0.65, 2.2, rush));

            // At 18.50s, hero card collides with & knocks `∞ 页` counter off-screen!
            if (t >= 18.5) {
              const kt = clamp((t - 18.5) / 0.45);
              countTb.x = 1810 + kt * 360;
              countTb.y = 92 - kt * 280;
              countTb.rotation = kt * 1.4;
              countTb.alpha = 1 - kt;
            } else {
              countTb.x = 1810;
              countTb.y = 92;
              countTb.rotation = 0;
              countTb.alpha = 1;
            }
          } else {
            heroCard.visible = false;
            countTb.x = 1810;
            countTb.y = 92;
            countTb.rotation = 0;
            countTb.alpha = 1;
          }
          countTb.show(1, { style: "fade" });

          cues.once("p4_drop", t >= 12.0, () => {
            ctx.sfx("impact", { gain: 0.85 });
            ctx.sfx("sub", { gain: 0.72 });
          }, s);
          cues.once("p4_break", t >= 18.5, () => ctx.sfx("whoosh", { gain: 0.65 }), s);
          return;
        }

        // ---------------------------------------------------------------------
        // PHASE 5: 19.00–24.00s — Callback, Reversal & Exact 180° 3D Flip Loop
        // ---------------------------------------------------------------------
        if (t < 20.5) {
          renderMode = "dark-solid";
          aiStripe1.alpha(1);
          aiStripe2.alpha(1);
          aiStripe3.alpha(1);
          aiChipLabel.style({ color: "#ffffff" });
          aiChipLabel.alpha = 1;
          aiChipLabel.show(1, { style: "fade" });

          const sh = cameraShake(t, 19.0, { ampX: 12, ampY: 9, decay: 11, freq: 24, seed: 4 });
          aiEnough.x = 960 + sh.x;
          aiEnough.y = 540 + sh.y;
          aiEnough.show(clamp((t - 19.0) / 0.25), { style: "rise", by: "word", stagger: 0.2 });

          cues.once("p5_land", t >= 19.0, () => {
            ctx.sfx("impact", { gain: 0.72 });
            ctx.sfx("sub", { gain: 0.52 });
          }, s);
          return;
        }

        if (t < 22.5) {
          renderMode = "white-solid";
          galleryBg.u.uGridA.value = 1.0;

          if (t < 21.5) {
            aiStripe1.alpha(1);
            aiStripe2.alpha(1);
            aiStripe3.alpha(1);
            aiChipLabel.style({ color: "#0b0c0f" });
            aiChipLabel.alpha = 1;
            aiChipLabel.show(1, { style: "fade" });
            aiSmug.show(clamp((t - 20.5) / 0.25), { style: "rise", by: "word", stagger: 0.2 });
          } else {
            // 21.500s: Vermilion vertical cursor shoots left-to-right rewriting into `js-superslide`!
            const wk = spring(t - 21.5, 0.72, 20);
            const curX = lerp(420, 1410, clamp(wk));
            cursorBar.set(curX, 466, 14, 148).alpha(1 - clamp((t - 22.35) / 0.15));

            if (t < 21.66) {
              aiSmug.show(1 - clamp((t - 21.5) / 0.16), { style: "fade" });
            } else {
              brandFinal.show(clamp((t - 21.62) / 0.28), { style: "rise", by: "glyph", stagger: 0.25 });
            }
          }

          cues.once("p5_rewrite", t >= 21.5, () => {
            ctx.sfx("select", { gain: 0.68, pitch: 1.1 });
            ctx.sfx("impact", { gain: 0.48 });
          }, s);
          return;
        }

        // 22.50–24.00s: Condense onto B-side Brand Card -> 180° 3D Flip back to Boring A-side == Frame 0!
        renderMode = "white-ab";
        galleryBg.u.uGridA.value = 1.0;

        // Condense full-width white canvas -> exact 960x540 B-side card, then flip 180° (PI -> 0) onto A-side == Frame 0!
        const condK = ioSine(invLerp(22.5, 22.85, t));
        const flipK = ioSine(invLerp(22.85, 23.9, t));
        const rotY = Math.PI * (1.0 - flipK);
        const scalePre = lerp(2.0, 1.0, condK);

        cardGroup.position.set(0, 0, 0);
        cardGroup.rotation.set(0, rotY, 0);
        cardGroup.scale.setScalar(scalePre);

        frontMat.uniforms.uAlt.value = 0;
        frontMat.uniforms.uSat.value = 1;
        backMat.uniforms.uAlt.value = 0;
        backMat.uniforms.uSat.value = 1;

        // Gilded vermilion edge glint peaking at 90° (flipK == 0.5 -> t == 23.375s)
        const glint = Math.exp(-Math.pow((flipK - 0.5) * 14, 2)) * 0.72;
        frontMat.uniforms.uGlint.value = glint;
        backMat.uniforms.uGlint.value = glint;

        shadowPlane.position.set(0, -0.055 * scalePre, -0.18);
        shadowPlane.scale.setScalar(scalePre);
        shadowMat.uniforms.uA.value = lerp(0.0, 0.2, condK);
        // Shadow narrows cleanly as card passes edge-on 90°
        shadowMat.uniforms.uStretch.value = 1.0 / Math.max(0.22, Math.abs(Math.cos(rotY)));

        cues.once("p5_flip", t >= 22.85, () => ctx.sfx("whoosh", { gain: 0.45, pitch: 1.15 }), s);
      },
      render(out, s) {
        if (renderMode === "dark-solid") {
          gfx.draw(emptyScene, abCam, out, { color: 0x0b0c0f, alpha: 1 });
          ov.render(out);
          return;
        }
        if (renderMode === "white-solid") {
          galleryBg.render(out);
          ov.render(out);
          return;
        }
        if (renderMode === "white-ab") {
          galleryBg.render(rtLight);
          gfx.draw(abScene, abCam, rtLight, { clear: false, clearDepth: true });
          gfx.copy(rtLight, out);
          ov.render(out);
          return;
        }
        if (renderMode === "white-grid") {
          galleryBg.render(rtLight);
          gfx.draw(scene3d, cam3d, rtLight, { clear: false, clearDepth: true });
          gfx.copy(rtLight, out);
          ov.render(out);
          return;
        }

        // "dark-hdr": 1,296-card 360° tunnel + hero breakout through 6-mip AgX Bloom
        cosmosBg.render(rtHdr);
        gfx.draw(scene3d, cam3d, rtHdr, { clear: false, clearDepth: true });
        gfx.post(rtHdr, out, {
          exposure: 1.05,
          bloom: 0.28,
          threshold: 0.9,
          tone: "agx",
          contrast: 1.04,
          saturation: 1.04,
          vignette: 0.22,
          grain: 0.012,
          time: s.t,
        });
        ov.render(out);
      },
    };
  },
};
