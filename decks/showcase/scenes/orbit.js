/**
 * Custom 3D Escape-Hatch Scene:
 * - Demonstrates native Three.js + HDR Bloom + AgX tone mapping via gfx.post()
 * - Demonstrates TextBlock.in3D() inside a 3D scene
 * - Demonstrates portal.in(s) hook so the "portal-in" transition lands seamlessly
 *   onto a floating 3D monolith screen inside the scene!
 */

import * as THREE from "three";
import { clamp, ease, lerp, prng, GLSL_NOISE } from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

export const orbit = {
  id: "orbit",
  title: "3D Escape Hatch & Portal",
  enterWith: "portal-in",
  hud: { color: "#b6c7ea", font: "monoMed", alpha: 0.8 },
  beats: [
    { dur: 2.8, delay: 0.6, hold: 3.5 },
    { dur: 3.0, hold: 4.0 },
  ],
  notes: [
    "通过 portal-in 单应性转场，上一页直接飞入 3D 空间中的悬浮屏幕；底层完全开放 Three.js 场景与 6 级 HDR Bloom + AgX 色调映射。",
    "第二拍镜头拉远，展示 3D 空间排印（TextBlock.in3D）与程序化粒子星环。",
  ],
  create(ctx) {
    const { gfx, view } = ctx;
    const rtHdr = gfx.target({ samples: 4, depth: true });
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(44, gfx.aspect, 0.1, 120);
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    // Floating monolith screen (portal landing surface)
    const screenW = 3.2;
    const screenH = 1.8;
    const screenGeo = new THREE.PlaneGeometry(screenW, screenH);
    const screenMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTime: { value: 0 }, uGlow: { value: 1 } },
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader:
        "precision highp float;\n" +
        GLSL_NOISE +
        `
        in vec2 vUv; out vec4 o;
        uniform float uTime, uGlow;
        void main(){
          vec2 p = vUv - .5;
          float n = fbm(vUv * 4.5 + vec2(uTime * .25, -uTime * .15));
          vec3 base = mix(vec3(.02, .05, .14), vec3(.08, .22, .55), n);
          float edge = smoothstep(.03, .0, min(min(vUv.x, 1.-vUv.x), min(vUv.y, 1.-vUv.y)));
          vec3 rim = vec3(.55, 1.35, 2.8) * edge * uGlow;
          float grid = smoothstep(.96, 1., max(abs(sin(vUv.x * 31.4)), abs(sin(vUv.y * 18.8))));
          o = vec4(base + rim + vec3(.12, .25, .6) * grid * .35, 1.);
        }`,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0.25, 0);
    scene.add(screenMesh);

    // 1,600 HDR glowing orbital particles
    const COUNT = 1600;
    const rand = prng(42);
    const baseGeo = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    const aOrbit = new Float32Array(COUNT * 4);
    const aCol = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const r = 2.4 + Math.pow(rand(), 0.7) * 5.2;
      const ang = rand() * Math.PI * 2;
      const y = (rand() - 0.5) * 1.4 * (1 - (r - 2.4) / 7);
      const sz = 0.02 + rand() * 0.055;
      aOrbit.set([r, ang, y, sz], i * 4);
      const hot = rand();
      aCol.set(
        hot > 0.75 ? [2.8, 1.4, 0.5] : [0.55, 1.25, 3.0],
        i * 3
      );
    }
    geo.setAttribute("aOrbit", new THREE.InstancedBufferAttribute(aOrbit, 4));
    geo.setAttribute("aCol", new THREE.InstancedBufferAttribute(aCol, 3));
    geo.instanceCount = COUNT;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);

    const partMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
      vertexShader: `precision highp float;
        in vec3 position;
        in vec4 aOrbit;
        in vec3 aCol;
        uniform mat4 viewMatrix, projectionMatrix;
        uniform float uTime, uOpen;
        out vec2 vQ; out vec3 vC;
        void main(){
          float r = aOrbit.x * mix(.55, 1.15, uOpen);
          float a = aOrbit.y + uTime * (.18 / max(r * .3, .5));
          vec3 center = vec3(cos(a) * r, aOrbit.z + sin(a * 2. + uTime) * .18, sin(a) * r);
          vec4 mv = viewMatrix * vec4(center, 1.);
          mv.xy += position.xy * aOrbit.w * mix(.6, 1.4, uOpen);
          vQ = position.xy * 2.;
          vC = aCol;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `precision highp float;
        in vec2 vQ; in vec3 vC; out vec4 o;
        void main(){
          float d = dot(vQ, vQ);
          if(d > 1.) discard;
          float k = exp(-d * 3.8);
          o = vec4(vC * k, k);
        }`,
    });
    const particles = new THREE.Mesh(geo, partMat);
    particles.frustumCulled = false;
    scene.add(particles);

    // 3D Typography mounted inside the 3D scene
    const badge3d = ctx.text("HDR + AgX + 6-MIP BLOOM", {
      size: 64,
      font: "monoMed",
      color: "#a8d2ff",
      align: "center",
      valign: "middle",
    });
    const badgeNode = badge3d.in3D(0.0022, { gain: 1.8 });
    badgeNode.position.set(0, -1.15, 0.3);
    scene.add(badgeNode);

    // 2D overlay editorial caption
    const titleTb = ctx.text("原生 Three.js 与 HDR 后期管线", {
      x: 120,
      y: 120,
      size: 64,
      font: "displayBold",
      color: "#f4f7ff",
      tracking: -0.02,
    });
    const descTb = ctx.text(
      "上一页经由 portal-in 单应性矩阵无缝落入 3D 屏幕；任意场景可随时使用全精度半浮点 FBO 与电影级色调映射。",
      {
        x: 120,
        y: 930,
        size: 30,
        font: "text",
        color: "#b8c7e6",
        maxWidth: 1120,
        leading: 1.4,
      }
    );
    ov.add(titleTb, descTb);

    // Portal corners of the monolith in local space
    const localCorners = [
      new THREE.Vector3(-screenW / 2, screenH / 2, 0.01),
      new THREE.Vector3(screenW / 2, screenH / 2, 0.01),
      new THREE.Vector3(screenW / 2, -screenH / 2, 0.01),
      new THREE.Vector3(-screenW / 2, -screenH / 2, 0.01),
    ];

    function syncCamera(s) {
      cam.aspect = gfx.aspect;
      cam.updateProjectionMatrix();
      const ent = ease.io3(s.enter);
      const p1 = ease.io3(s.p[1]);
      const dist = lerp(2.2, lerp(5.4, 7.6, p1), ent);
      const yaw = lerp(0, 0.32 * p1, ent) + s.mouse.x * 0.14;
      const pitch = lerp(0, 0.18 + 0.14 * p1, ent) - s.mouse.y * 0.08;
      cam.position.set(
        Math.sin(yaw) * dist,
        0.25 + Math.sin(pitch) * dist * 0.65,
        Math.cos(yaw) * dist
      );
      cam.lookAt(0, 0.1, 0);
      cam.updateMatrixWorld();
      screenMesh.rotation.y = Math.sin(s.t * 0.45) * 0.06 * ent;
      screenMesh.updateMatrixWorld();
    }

    return {
      portal: {
        in(s) {
          syncCamera(s);
          const pts = localCorners.map((pt) => {
            const w = pt.clone().applyMatrix4(screenMesh.matrixWorld).project(cam);
            return [w.x, w.y];
          });
          return {
            c: pts,
            a: 1 - ease.in3(clamp((s.enter - 0.72) / 0.28)),
            shade: 1,
          };
        },
      },
      enter() {
        cues.reset();
      },
      resize() {
        cam.aspect = gfx.aspect;
        cam.updateProjectionMatrix();
      },
      update(s) {
        syncCamera(s);
        screenMat.uniforms.uTime.value = s.t;
        partMat.uniforms.uTime.value = s.t;
        partMat.uniforms.uOpen.value = ease.out3(s.p[0]) * 0.6 + ease.io3(s.p[1]) * 0.4;

        cues.once("chime", s.p[0] > 0.15, () => ctx.sfx("chime", { gain: 0.5 }), s);
        badge3d.show(ease.out3(s.p[1]), { style: "track", by: "glyph", stagger: 0.45 });
        titleTb.show(s.p[0], { style: "rise", by: "word", stagger: 0.35 });
        descTb.show(clamp(s.p[0] * 1.4 - 0.25), { style: "fade", by: "line", stagger: 0.3 });
      },
      render(out, s) {
        gfx.draw(scene, cam, rtHdr, { color: 0x050914, alpha: 1 });
        gfx.post(rtHdr, out, {
          exposure: 1.08,
          bloom: 0.65,
          threshold: 0.85,
          tone: "agx",
          contrast: 1.05,
          saturation: 1.08,
          vignette: 0.32,
          grain: 0.02,
          time: s.t,
        });
        ov.render(out);
      },
    };
  },
};
