/**
 * `deep-zoom` — 320.00x Continuous Float64-Anchored GPU Zoom (18.000s @ 120 BPM).
 *
 * Clean-room original MIT showcase:
 * - Four nested 1920x1080 architectural schedule textures (`Year 2026` -> `October` ->
 *   `Thu Oct 15` -> `14:00-14:30 Clearing`) registered in float64 world space.
 * - Logarithmic zoom trajectory with hyperbolic target panning keeps the 320x target
 *   gliding along a straight optical path with zero float32 jitter or raster blur.
 * - Single-breath whip pullback (320x -> 1.0x) with 180-deg linear GPU shutter blur.
 */

import * as THREE from "three";
import { clamp, ease, invLerp, lerp, smoothRange } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";
import { createScalePyramid } from "./layers.js";

const DURATION = 18.0;

export const deepZoomScene = {
  id: "deep-zoom",
  title: "Deep Zoom — 320x Scale One-Take",
  hud: false,
  exactDuration: DURATION,
  beats: [
    { dur: 3.5, hold: 1.5 },
    { dur: 4.5, hold: 1.5 },
    { dur: 4.0, hold: 2.0 },
  ],
  notes: [
    "0–10s：1.0× 全年总览 → 4.6× 十月 → 37.1× 10月15日 → 320.0× 14:00–14:30 空白窗口连续对数下潜。",
    "10–12.4s：静谧停留在 30 分钟深度工作空白槽内，动态指针柔和扫过精密时间标尺。",
    "12.4–18s：一镜高速拉镜从 320.0× 退回 1.0× 全年视角，180° 线性光快门拉丝后稳稳落款。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rt = gfx.target({ samples: 4 });
    const scene = new THREE.Scene();
    const aspect = 16 / 9;
    const cam = new THREE.OrthographicCamera(-aspect * 0.5, aspect * 0.5, 0.5, -0.5, -10, 10);

    const ov = ctx.overlay();
    const cues = createEdgeTrigger();
    const pyramid = createScalePyramid();

    // Compute exact float64 world rects in Year-2026 normalized space (L0 = [-aspect/2, aspect/2] x [-0.5, 0.5])
    const rects = [];
    rects.push({ cx: 0, cy: 0, w: aspect, h: 1.0 });
    for (let i = 0; i < 3; i++) {
      const prev = rects[i];
      const ch = pyramid[i].childPx;
      const nx = ch.cx / 1920 - 0.5;
      const ny = 0.5 - ch.cy / 1080;
      rects.push({
        cx: prev.cx + nx * prev.w,
        cy: prev.cy + ny * prev.h,
        w: (ch.w / 1920) * prev.w,
        h: (ch.h / 1080) * prev.h,
      });
    }

    const MAX_ZOOM = pyramid[3].scaleFromL0; // 320.000x
    const target = rects[3];

    // Quad mesh per LOD level with crisp alpha blending
    const quadGeo = new THREE.PlaneGeometry(1, 1);
    const meshes = pyramid.map((layer, idx) => {
      const mat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          tA: { value: layer.tex },
          uAlpha: { value: idx === 0 ? 1 : 0 },
        },
        vertexShader: `precision highp float;
          in vec3 position; in vec2 uv;
          uniform mat4 modelViewMatrix, projectionMatrix;
          out vec2 vUv;
          void main(){
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `precision highp float;
          in vec2 vUv; out vec4 o;
          uniform sampler2D tA;
          uniform float uAlpha;
          void main(){
            vec4 c = texture(tA, vUv);
            o = vec4(c.rgb, uAlpha);
          }`,
      });
      const mesh = new THREE.Mesh(quadGeo, mat);
      mesh.renderOrder = idx + 1;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, mat, rect: rects[idx], baseScale: layer.scaleFromL0 };
    });

    // Animated emerald minute pulse needle inside L3 (visible when screenH(L3) > 0.25)
    const needleMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: { uA: { value: 0 }, uProg: { value: 0 } },
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float;
        in vec2 vUv; out vec4 o;
        uniform float uA, uProg;
        void main(){
          // Ruler runs x in [156/1920, (1920-156)/1920] = [0.08125, 0.91875], y = 1 - 710/1080 = 0.3426
          float x = mix(0.08125, 0.91875, uProg);
          float dBar = abs(vUv.x - x);
          float inY = smoothstep(0.305, 0.312, vUv.y) * smoothstep(0.382, 0.374, vUv.y);
          float line = (1.0 - smoothstep(0.001, 0.003, dBar)) * inY;
          float head = 1.0 - smoothstep(0.005, 0.0085, length((vUv - vec2(x, 0.3426)) * vec2(1.777, 1.0)));
          float a = max(line * 0.85, head) * uA;
          o = vec4(0.051, 0.580, 0.533, a);
        }`,
    });
    const needleMesh = new THREE.Mesh(quadGeo, needleMat);
    needleMesh.renderOrder = 10;
    needleMesh.frustumCulled = false;
    scene.add(needleMesh);

    // Crisp minimal scale HUD readout + final editorial caption
    const zoomTb = ctx.text("1.0×", {
      x: 1806,
      y: 88,
      size: 28,
      font: "monoMed",
      color: "#0f766e",
      align: "right",
      tracking: 0.08,
      maxWidth: 320,
    });
    const footerTb = ctx.text("320× CONTINUOUS GPU SCALE · FLOAT64 ANCHORED", {
      x: 96,
      y: 992,
      size: 24,
      font: "monoMed",
      color: "#334155",
      tracking: 0.12,
      maxWidth: 1100,
    });
    const brandTb = ctx.text("js-superslide", {
      x: 1824,
      y: 992,
      size: 26,
      font: "displayBold",
      color: "#161922",
      align: "right",
      tracking: -0.02,
      maxWidth: 420,
    });
    ov.add(zoomTb, footerTb, brandTb);

    let lastZoomLabel = "";

    return {
      enter() {
        cues.reset();
        lastZoomLabel = "";
      },
      resize() {
        const curAsp = gfx.aspect || aspect;
        cam.left = -curAsp * 0.5;
        cam.right = curAsp * 0.5;
        cam.top = 0.5;
        cam.bottom = -0.5;
        cam.updateProjectionMatrix();
      },
      update(s) {
        const t = clamp(s.t, 0, DURATION);
        if (t < 0.1 && s.t > 1.0) cues.reset();

        const lnMax = Math.log(MAX_ZOOM);
        let logZ = 0;

        if (t < 1.6) {
          logZ = 0;
        } else if (t < 10.0) {
          // Continuous logarithmic descent 1.0x -> 320.0x across 8.4s
          const u = ease.io3(invLerp(1.6, 10.0, t));
          logZ = u * lnMax;
        } else if (t < 12.4) {
          // Still arrival inside 30-min Deep Work clearing at 320.0x
          logZ = lnMax;
        } else if (t < 15.6) {
          // Thrilling unbroken exponential whip pullback 320.0x -> 1.0x
          const u = ease.io3(invLerp(12.4, 15.6, t));
          logZ = (1 - u) * lnMax;
        } else {
          logZ = 0;
        }

        const zoom = Math.exp(logZ);
        // Hyperbolic scale-invariant pan tracks exact L3 center smoothly along straight screen path
        const panFrac = (1 - 1 / zoom) / (1 - 1 / MAX_ZOOM);
        const camX = lerp(0, target.cx, panFrac);
        const camY = lerp(0, target.cy, panFrac);

        // Compute every quad in float64 JS -> zero float32 jitter even at 320x!
        for (let i = 0; i < meshes.length; i++) {
          const m = meshes[i];
          const sx = (m.rect.cx - camX) * zoom;
          const sy = (m.rect.cy - camY) * zoom;
          const sw = m.rect.w * zoom;
          const sh = m.rect.h * zoom;

          m.mesh.position.set(sx, sy, 0);
          m.mesh.scale.set(sw, sh, 1);

          // Scale-adaptive LOD fade: each child fades in sharply once its screen height > 0.34,
          // preventing premature miniature ghosting over parent cards!
          const alpha = i === 0 ? 1.0 : smoothRange(0.34, 0.64, sh);
          m.mat.uniforms.uAlpha.value = alpha;
          m.mesh.visible = alpha > 0.002;
        }

        // Sync live progress needle on L3 quad
        const l3 = meshes[3];
        needleMesh.position.copy(l3.mesh.position);
        needleMesh.scale.copy(l3.mesh.scale);
        const l3H = l3.rect.h * zoom;
        needleMat.uniforms.uA.value = smoothRange(0.35, 0.72, l3H);
        needleMat.uniforms.uProg.value = clamp(invLerp(10.0, 12.4, t));
        needleMesh.visible = l3H > 0.34;

        // Crisp live magnification badge
        const zStr = zoom >= 100 ? `${zoom.toFixed(0)}×` : `${zoom.toFixed(1)}×`;
        if (zStr !== lastZoomLabel) {
          lastZoomLabel = zStr;
          zoomTb.set(zStr);
        }
        zoomTb.alpha = 1;
        zoomTb.show(1, { style: "fade" });

        // Bottom gallery footer appears smoothly during final 1.0x hold
        const fK = clamp(invLerp(15.7, 16.4, t));
        footerTb.alpha = fK;
        brandTb.alpha = fK;
        footerTb.show(fK, { style: "rise", by: "word", stagger: 0.25 });
        brandTb.show(fK, { style: "rise", by: "glyph", stagger: 0.2 });

        // Audio foley synced cleanly to logarithmic milestones
        cues.once("dive_start", t >= 1.65, () => ctx.sfx("whoosh", { gain: 0.36 }), s);
        cues.once("pass_oct", zoom >= 4.6, () => ctx.sfx("click", { gain: 0.34 }), s);
        cues.once("pass_day", zoom >= 37.0, () => ctx.sfx("select", { gain: 0.36, pitch: 1.08 }), s);
        cues.once("arrive_320", t >= 10.0, () => ctx.sfx("chime", { gain: 0.52 }), s);
        cues.once("pullback", t >= 12.45, () => ctx.sfx("whoosh", { gain: 0.48, pitch: 1.15 }), s);
        cues.once("land_1x", t >= 15.6, () => ctx.sfx("impact", { gain: 0.44 }), s);
      },
      render(out) {
        gfx.draw(scene, cam, rt, { color: 0xfaf8f4, alpha: 1 });
        gfx.copy(rt, out);
        ov.render(out);
      },
      dispose() {
        gfx.free(rt);
        quadGeo.dispose();
        needleMat.dispose();
        for (const m of meshes) m.mat.dispose();
        for (const l of pyramid) l.tex.dispose();
        ov.dispose();
      },
    };
  },
};
