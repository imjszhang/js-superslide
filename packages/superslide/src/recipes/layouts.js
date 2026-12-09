/**
 * High-level Agent-friendly Scene Recipes:
 * - createTitleScene: Hero title + kicker + subtitle + optional SelectBox highlight
 * - createStatementScene: Multi-beat kinetic editorial statements
 * - createSplitScene: Interactive draggable split-screen comparison
 * - createGalleryScene: Live 3D perspective showcase of captured previous slide snapshots
 */

import * as THREE from "three";
import { clamp, ease, lerp, invLerp } from "../math.js";
import { resolveTheme } from "./themes.js";
import { createBackdropPass, createEdgeTrigger } from "./helpers.js";
import { GLSL_COLOR } from "../glsl.js";

/**
 * Hero Title Slide recipe.
 */
export function createTitleScene({
  id,
  title,
  kicker = "",
  headline,
  subtitle = "",
  theme = "editorialDark",
  backdrop = "aurora",
  enterWith = "fade",
  selectHeadline = false,
  notes = [],
  beats = null,
} = {}) {
  const th = resolveTheme(theme);
  const sceneBeats = beats || [
    { dur: 2.0, hold: 3.5 },
    ...(subtitle ? [{ dur: 1.8, hold: 4.0 }] : []),
  ];

  return {
    id,
    title: title || headline,
    enterWith,
    hud: th.hud,
    beats: sceneBeats,
    notes,
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: th.bgA,
        colorB: th.bgB,
        accent: th.accent,
      });
      const ov = ctx.overlay();
      const cues = createEdgeTrigger();

      const kickerTb = kicker
        ? ctx.text(kicker, {
            x: 140,
            y: 235,
            size: 28,
            font: "monoMed",
            color: th.accent,
            tracking: 0.14,
          })
        : null;

      const headTb = ctx.text(headline, {
        x: 140,
        y: 500,
        size: 118,
        font: "displayBold",
        color: th.ink,
        valign: "middle",
        leading: 1.08,
        tracking: -0.03,
        maxWidth: 1620,
      });

      const subTb = subtitle
        ? ctx.text(subtitle, {
            x: 144,
            y: 740,
            size: 38,
            font: "text",
            color: th.muted,
            leading: 1.4,
            maxWidth: 1240,
          })
        : null;

      const box = selectHeadline
        ? new ctx.SelectBox({ color: th.accent, handle: 8, line: 2.2, glow: 0.25 })
        : null;

      if (kickerTb) ov.add(kickerTb);
      ov.add(headTb);
      if (subTb) ov.add(subTb);
      if (box) ov.add(box);

      return {
        carry() {
          return { target: headTb, pad: 28, radius: 16, color: th.accent };
        },
        enter() {
          cues.reset();
        },
        update(s) {
          const p0 = s.p[0];
          const p1 = s.n > 1 ? s.p[1] : p0;
          if (kickerTb) {
            kickerTb.show(clamp(p0 * 1.6), { style: "fade", by: "glyph", stagger: 0.35 });
          }
          headTb.show(clamp(p0 * 1.15), { style: "rise", by: "word", stagger: 0.42 });
          if (subTb) {
            const sp = s.n > 1 ? p1 : invLerp(0.35, 1.0, p0);
            subTb.show(sp, { style: "blur", by: "line", stagger: 0.35 });
          }
          if (box) {
            const bt = s.n > 1 ? p1 : invLerp(0.55, 1.0, p0);
            cues.once("sel", bt > 0.05, () => ctx.sfx("select", { gain: 0.6 }), s);
            box.around(headTb, 24).appear(bt);
          }
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
      };
    },
  };
}

/**
 * Multi-beat Editorial Statement Slide recipe.
 * Each item in `statements`: { kicker?, text, sub?, style?, accentWord? }
 */
export function createStatementScene({
  id,
  title,
  statements = [],
  theme = "swissLight",
  backdrop = "radial",
  enterWith = "fade",
  notes = [],
} = {}) {
  const th = resolveTheme(theme);
  const beats = statements.map((st) => ({
    dur: st.dur ?? 2.2,
    hold: st.hold ?? 3.5,
    delay: st.delay ?? 0,
    page: st.page,
  }));

  return {
    id,
    title,
    enterWith,
    hud: th.hud,
    beats,
    notes: notes.length ? notes : statements.map((st) => st.note || ""),
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: backdrop,
        colorA: th.bgA,
        colorB: th.bgB,
        accent: th.accent,
      });
      const ov = ctx.overlay();

      const items = statements.map((st) => {
        const kicker = st.kicker
          ? ctx.text(st.kicker, {
              x: 160,
              y: 260,
              size: 26,
              font: "monoMed",
              color: th.accent,
              tracking: 0.12,
            })
          : null;
        const main = ctx.text(st.text, {
          x: 160,
          y: 520,
          size: st.size || 92,
          font: st.font || "display",
          color: th.ink,
          valign: "middle",
          leading: 1.18,
          tracking: -0.02,
          maxWidth: 1600,
        });
        const sub = st.sub
          ? ctx.text(st.sub, {
              x: 164,
              y: 780,
              size: 34,
              font: "text",
              color: th.muted,
              leading: 1.38,
              maxWidth: 1500,
            })
          : null;
        if (kicker) ov.add(kicker);
        ov.add(main);
        if (sub) ov.add(sub);
        return { st, kicker, main, sub };
      });

      return {
        carry(s) {
          if (!items.length) return null;
          const idx = Math.min(items.length - 1, Math.max(0, s?.beat ?? 0));
          return { target: items[idx].main, pad: 26, radius: 16, color: th.accent };
        },
        update(s) {
          items.forEach((it, idx) => {
            const pIn = s.p[idx];
            const pOut = idx + 1 < items.length ? clamp(s.p[idx + 1] * 2.2) : 0;
            const style = it.st.style || "rise";
            if (it.kicker) {
              it.kicker.show(clamp(pIn * 1.6), { style: "fade", q: pOut, by: "glyph", stagger: 0.25 });
            }
            it.main.show(pIn, { style, q: pOut, by: it.st.by || "word", stagger: 0.4 });
            if (it.sub) {
              it.sub.show(invLerp(0.35, 1, pIn), {
                style: "blur",
                q: pOut,
                by: "line",
                stagger: 0.3,
              });
            }
          });
        },
        render(out, s) {
          bg.render(out, s);
          ov.render(out);
        },
      };
    },
  };
}

/**
 * Interactive Split-Screen Comparison Slide (inspired by "Two aims" / futures).
 * Users can drag the vertical divider directly on the canvas without advancing slides.
 */
export function createSplitScene({
  id,
  title,
  leftTitle = "Before",
  leftBody = "",
  rightTitle = "After",
  rightBody = "",
  leftRender = null,
  rightRender = null,
  leftTheme = "cinemaWarm",
  rightTheme = "blueprint",
  initialSplit = 0.5,
  enterWith = "morph-rect",
  notes = [],
} = {}) {
  const thL = resolveTheme(leftTheme);
  const thR = resolveTheme(rightTheme);

  return {
    id,
    title,
    enterWith,
    hud: { color: "#ffffff", font: "monoMed", alpha: 0.8 },
    beats: [
      { dur: 2.4, hold: 4.5 },
      { dur: 2.2, hold: 5.0 },
    ],
    notes,
    create(ctx) {
      const rtL = ctx.gfx.target({});
      const rtR = ctx.gfx.target({});
      const bgL = !leftRender
        ? createBackdropPass(ctx.gfx, {
            style: "aurora",
            colorA: thL.bgA,
            colorB: thL.bgB,
            accent: thL.accent,
          })
        : null;
      const bgR = !rightRender
        ? createBackdropPass(ctx.gfx, {
            style: "grid",
            colorA: thR.bgA,
            colorB: thR.bgB,
            accent: thR.accent,
          })
        : null;

      const ovL = ctx.overlay();
      const ovR = ctx.overlay();
      const tL = ctx.text(leftTitle, {
        x: 140,
        y: 260,
        size: 76,
        font: "displayBold",
        color: thL.ink,
        maxWidth: 760,
      });
      const bL = ctx.text(leftBody, {
        x: 140,
        y: 430,
        size: 36,
        font: "text",
        color: thL.muted,
        leading: 1.45,
        maxWidth: 720,
      });
      ovL.add(tL, bL);

      const tR = ctx.text(rightTitle, {
        x: 1780,
        y: 260,
        size: 76,
        font: "displayBold",
        color: thR.ink,
        align: "right",
        maxWidth: 760,
      });
      const bR = ctx.text(rightBody, {
        x: 1780,
        y: 430,
        size: 36,
        font: "text",
        color: thR.muted,
        align: "right",
        leading: 1.45,
        maxWidth: 720,
      });
      ovR.add(tR, bR);

      const hint = ctx.text("←  Drag divider  →", {
        x: 960,
        y: 990,
        size: 24,
        font: "monoMed",
        color: "#ffffff",
        align: "center",
        valign: "middle",
      });
      const ovHud = ctx.overlay();
      ovHud.add(hint);

      const compPass = ctx.gfx.pass(
        `uniform sampler2D tL, tR; uniform float uSplit; uniform vec2 uPx;
         void main(){
           float d = vUv.x - uSplit;
           float aa = max(fwidth(vUv.x), uPx.x);
           float m = smoothstep(-aa, aa, d);
           vec3 c = mix(texture(tL, vUv).rgb, texture(tR, vUv).rgb, m);
           float line = exp(-pow(abs(d) / max(aa * 2.4, .0016), 2.));
           vec2 hc = (vUv - vec2(uSplit, .5)) * vec2(uRes.x / max(uRes.y, 1.), 1.);
           float ring = smoothstep(.026, .022, length(hc)) - smoothstep(.019, .016, length(hc));
           float dotC = smoothstep(.007, .004, length(hc));
           c = mix(c, vec3(1.), clamp(line * .9 + ring * .95 + dotC, 0., 1.));
           o = vec4(c, 1.);
         }`,
        { tL: null, tR: null, uSplit: initialSplit, uPx: new THREE.Vector2(1 / 1920, 1 / 1080) }
      );

      let split = initialSplit;
      let targetSplit = initialSplit;
      let dragging = false;
      let userMoved = false;

      return {
        enter() {
          dragging = false;
          userMoved = false;
          split = initialSplit;
          targetSplit = initialSplit;
        },
        pointer(type, px) {
          const u = clamp((px - ctx.view.x0) / ctx.view.w, 0.04, 0.96);
          if (type === "down") {
            if (Math.abs(u - split) < 0.08) {
              dragging = true;
              userMoved = true;
              targetSplit = u;
              ctx.sfx("select", { gain: 0.45 });
              return true;
            }
            return false;
          }
          if (type === "move" && dragging) {
            targetSplit = u;
            return true;
          }
          if (type === "up" && dragging) {
            dragging = false;
            return true;
          }
          return false;
        },
        carry() {
          const x = ctx.view.x0 + split * ctx.view.w;
          return {
            x,
            y: ctx.view.y0,
            w: Math.max(8, ctx.view.x1 - x),
            h: ctx.view.h,
            radius: 0,
            color: thR.accent,
          };
        },
        update(s) {
          if (!userMoved) {
            const p1 = ease.io3(s.p[1]);
            targetSplit = lerp(initialSplit, 0.42, p1);
          }
          split += (targetSplit - split) * (1 - Math.exp(-10 * Math.max(s.dt, 1 / 60)));

          tL.show(s.p[0], { style: "rise", by: "word", stagger: 0.35 });
          bL.show(invLerp(0.25, 1, s.p[0]), { style: "fade", by: "line", stagger: 0.25 });
          tR.show(s.p[0], { style: "rise", by: "word", stagger: 0.35 });
          bR.show(invLerp(0.25, 1, s.p[0]), { style: "fade", by: "line", stagger: 0.25 });

          hint.x = ctx.view.x0 + split * ctx.view.w;
          hint.alpha = 0.72 * ease.out3(s.p[0]);
          hint.animate();
        },
        render(out, s) {
          if (leftRender) leftRender(rtL, s);
          else bgL.render(rtL, s);
          ovL.render(rtL);

          if (rightRender) rightRender(rtR, s);
          else bgR.render(rtR, s);
          ovR.render(rtR);

          compPass.u.tL.value = rtL.texture;
          compPass.u.tR.value = rtR.texture;
          compPass.u.uSplit.value = split;
          compPass.u.uPx.value.set(1 / Math.max(1, ctx.gfx.W), 1 / Math.max(1, ctx.gfx.H));
          compPass.render(out);
          ovHud.render(out);
        },
      };
    },
  };
}

/**
 * 3D Snapshot Gallery / Recap Slide (inspired by "pile"):
 * Arranges live snapshots from earlier slides in a sweeping 3D arc and highlights them.
 */
export function createGalleryScene({
  id,
  title,
  headline = "Every slide, one system.",
  subtitle = "",
  slideIds = [],
  theme = "editorialDark",
  enterWith = "portal-in",
  notes = [],
} = {}) {
  const th = resolveTheme(theme);

  return {
    id,
    title,
    enterWith,
    hud: th.hud,
    beats: [
      { dur: 3.0, hold: 3.5 },
      { dur: 2.5, hold: 4.5 },
    ],
    notes,
    create(ctx) {
      const bg = createBackdropPass(ctx.gfx, {
        style: "radial",
        colorA: th.bgA,
        colorB: th.bgB,
        accent: th.accent,
      });
      const scene3d = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(42, ctx.gfx.aspect, 0.1, 100);
      const ov = ctx.overlay();

      const head = ctx.text(headline, {
        x: 960,
        y: 165,
        size: 74,
        font: "displayBold",
        color: th.ink,
        align: "center",
        valign: "middle",
        tracking: -0.025,
      });
      const sub = subtitle
        ? ctx.text(subtitle, {
            x: 960,
            y: 940,
            size: 32,
            font: "text",
            color: th.muted,
            align: "center",
            valign: "middle",
          })
        : null;
      const box = new ctx.SelectBox({ color: th.accent, handle: 7, line: 2, glow: 0.35 });
      ov.add(head, box);
      if (sub) ov.add(sub);

      const cardW = 1.6 * 1.28;
      const cardH = 0.9 * 1.28;
      const cardGeo = new THREE.PlaneGeometry(cardW, cardH);
      const cardVert = `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
      const cardFrag =
        "precision highp float;\n" +
        GLSL_COLOR +
        `
        in vec2 vUv; out vec4 o;
        uniform sampler2D tA; uniform float uHas, uIdx, uA, uFocus;
        void main(){
          vec3 c;
          if(uHas > .5){
            c = texture(tA, vUv).rgb;
          } else {
            vec2 g = abs(vUv - .5);
            c = mix(vec3(.12,.15,.22), vec3(.20,.28,.44), vUv.y + .15 * sin(uIdx * 2.1));
            c += vec3(.06) * step(.46, max(g.x, g.y));
          }
          float border = smoothstep(.014, .003, min(min(vUv.x, 1.-vUv.x), min(vUv.y, 1.-vUv.y)));
          vec3 rim = mix(vec3(.55,.70,1.), vec3(.75,.88,1.), uFocus);
          c = mix(c, rim, border * mix(.38, .75, uFocus));
          o = vec4(c, uA);
        }`;

      const loader = new THREE.TextureLoader();
      const ids = slideIds.length ? slideIds : ["s1", "s2", "s3", "s4"];
      const cards = ids.map((sid, idx) => {
        const mat = new THREE.RawShaderMaterial({
          vertexShader: cardVert,
          fragmentShader: cardFrag,
          glslVersion: THREE.GLSL3,
          transparent: true,
          side: THREE.DoubleSide,
          uniforms: {
            tA: { value: null },
            uHas: { value: 0 },
            uIdx: { value: idx },
            uA: { value: 1 },
            uFocus: { value: 0 },
          },
        });
        const mesh = new THREE.Mesh(cardGeo, mat);
        scene3d.add(mesh);

        // Preload thumb-<sid>.jpg as automatic fallback when jumping directly to this slide
        const card = { sid, mesh, mat, thumbTex: null };
        const thumbUrl = ctx.asset("thumb-" + sid + ".jpg");
        if (thumbUrl) {
          loader.load(
            thumbUrl,
            (tex) => {
              tex.colorSpace = THREE.NoColorSpace;
              tex.minFilter = THREE.LinearFilter;
              tex.magFilter = THREE.LinearFilter;
              card.thumbTex = tex;
            },
            undefined,
            () => {}
          );
        }
        return card;
      });

      const rtScene = ctx.gfx.target({ samples: 4, depth: true });
      const cardCorners = [
        new THREE.Vector3(-cardW / 2, cardH / 2, 0),
        new THREE.Vector3(cardW / 2, cardH / 2, 0),
        new THREE.Vector3(cardW / 2, -cardH / 2, 0),
        new THREE.Vector3(-cardW / 2, -cardH / 2, 0),
      ];

      let lastFocusRect = null;

      return {
        carry() {
          if (lastFocusRect) {
            return { ...lastFocusRect, radius: 14, color: th.accent };
          }
          return { target: head, pad: 24, radius: 14, color: th.accent };
        },
        resize() {
          cam.aspect = ctx.gfx.aspect;
          cam.updateProjectionMatrix();
        },
        update(s) {
          cam.aspect = ctx.gfx.aspect;
          cam.updateProjectionMatrix();

          const p0 = ease.out4(s.p[0]);
          const p1 = ease.io3(s.p[1]);

          const camAngle = lerp(-0.22, 0.16, p1) + s.mouse.x * 0.08;
          const camDist = lerp(9.6, 7.3, p0);
          cam.position.set(
            Math.sin(camAngle) * camDist,
            lerp(1.2, 0.25, p0) - s.mouse.y * 0.22,
            Math.cos(camAngle) * camDist
          );
          cam.lookAt(0, -0.08, 0);
          cam.updateMatrixWorld();

          const count = cards.length;
          const focusIdx = Math.floor(count / 2);
          cards.forEach((c, idx) => {
            const snap = ctx.snapshots[c.sid];
            if (snap) {
              c.mat.uniforms.tA.value = snap.texture;
              c.mat.uniforms.uHas.value = 1;
            } else if (c.thumbTex) {
              c.mat.uniforms.tA.value = c.thumbTex;
              c.mat.uniforms.uHas.value = 1;
            }
            const u = count > 1 ? idx / (count - 1) - 0.5 : 0;
            const isFocus = idx === focusIdx;
            const spread = lerp(2.2, 4.4, p0);
            const ang = u * 0.72;
            const popZ = isFocus ? 0.55 * p1 : -0.15 * p1;
            c.mesh.position.set(
              Math.sin(ang) * spread * 1.45,
              -0.12 + Math.sin(s.t * 1.1 + idx) * 0.05 - Math.abs(u) * 0.18,
              Math.cos(ang) * 1.8 - 1.8 + popZ
            );
            c.mesh.rotation.set(0, -ang * 0.85, 0);
            c.mesh.updateMatrixWorld();
            c.mat.uniforms.uA.value = clamp(p0 * 1.45 - idx * 0.08);
            c.mat.uniforms.uFocus.value = isFocus ? p1 : 0;
          });

          head.show(clamp(s.p[0] * 1.3), { style: "rise", by: "word", stagger: 0.35 });
          if (sub) sub.show(s.p[1], { style: "blur", by: "line", stagger: 0.3 });

          // Track the center-most card with a live 3D->2D SelectBox
          const focusCard = cards[focusIdx];
          if (focusCard) {
            const pts = cardCorners.map((pt) => pt.clone().applyMatrix4(focusCard.mesh.matrixWorld));
            const r = ctx.rectOf(pts, cam, ctx.view);
            lastFocusRect = { x: r.x, y: r.y, w: r.w, h: r.h };
            box.set(r.x - 10, r.y - 10, r.w + 20, r.h + 20).appear(s.p[1]);
          }
        },
        render(out, s) {
          bg.render(rtScene, s);
          ctx.gfx.draw(scene3d, cam, rtScene, { clear: false, clearDepth: true });
          ctx.gfx.copy(rtScene, out);
          ov.render(out);
        },
      };
    },
  };
}
