/**
 * Scene 03 — Lead Camera, Impact Shake & Sidechain Ducking:
 * - Entered via `portal-in` onto a floating 3D monolith screen.
 * - Driven by `cameraTrack` (with lead anticipation), `cameraShake` on impact,
 *   `handFloat` that settles to zero during reading holds, and `impact` + `sub` SFX
 *   that trigger real-time and offline sidechain ducking on the music bus.
 */

import * as THREE from "three";
import {
  cameraShake,
  cameraTrack,
  clamp,
  ease,
  handFloat,
  invLerp,
  prng,
  GLSL_NOISE,
} from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

export const cameraScene = {
  id: "camera",
  title: "Camera & Mix",
  enterWith: "portal-in",
  hud: { color: "#a8c0e8", font: "monoMed", alpha: 0.8 },
  beats: [
    { dur: 1.6, delay: 0.4, hold: 0.8 },
    { dur: 1.3, hold: 1.9 },
    { dur: 1.2, hold: 1.8 },
  ],
  notes: [
    "通过 portal-in 落入 3D 空间，cameraTrack 提前引导运镜，impact/sub 触发镜头震动与配乐侧链压低（ducking）。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rtHdr = gfx.target({ samples: 4, depth: true });
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(44, gfx.aspect, 0.1, 100);
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    const screenW = 3.2;
    const screenH = 1.8;
    const screenMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTime: { value: 0 }, uShock: { value: 0 } },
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
        uniform float uTime, uShock;
        void main(){
          float n = fbm(vUv * 4.2 + vec2(uTime * .22, -uTime * .14));
          vec3 base = mix(vec3(.02, .04, .11), vec3(.07, .20, .48), n);
          float edge = smoothstep(.032, .0, min(min(vUv.x, 1.-vUv.x), min(vUv.y, 1.-vUv.y)));
          vec3 rim = vec3(.55, 1.25, 2.8) * edge * (1. + uShock * 1.4);
          float ring = smoothstep(.03, .0, abs(length(vUv - .5) - .32 * (1. + uShock * .25)));
          o = vec4(base + rim + vec3(1.1, 1.7, 2.9) * ring * (.25 + uShock * .9), 1.);
        }`,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
    screenMesh.position.set(0, 0.15, 0);
    scene.add(screenMesh);

    // Subtle 3D orbital particles
    const COUNT = 900;
    const rand = prng(77);
    const pBase = new THREE.PlaneGeometry(1, 1);
    const pGeo = new THREE.InstancedBufferGeometry();
    pGeo.index = pBase.index;
    pGeo.attributes.position = pBase.attributes.position;
    const aPos = new Float32Array(COUNT * 4);
    const aCol = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const r = 2.5 + rand() * 4.6;
      const ang = rand() * Math.PI * 2;
      const y = (rand() - 0.5) * 1.3;
      const sz = 0.02 + rand() * 0.04;
      aPos.set([r, ang, y, sz], i * 4);
      aCol.set(rand() > 0.72 ? [2.6, 1.3, 0.5] : [0.55, 1.2, 2.8], i * 3);
    }
    pGeo.setAttribute("aPos", new THREE.InstancedBufferAttribute(aPos, 4));
    pGeo.setAttribute("aCol", new THREE.InstancedBufferAttribute(aCol, 3));
    pGeo.instanceCount = COUNT;
    pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);

    const partMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `precision highp float;
        in vec3 position; in vec4 aPos; in vec3 aCol;
        uniform mat4 modelViewMatrix, projectionMatrix;
        uniform float uTime;
        out vec2 vUv; out vec3 vC;
        void main(){
          vUv = position.xy + .5; vC = aCol;
          float ang = aPos.y + uTime * .18;
          vec3 ctr = vec3(cos(ang)*aPos.x, aPos.z + sin(ang*2.)*.15, sin(ang)*aPos.x);
          vec4 mv = modelViewMatrix * vec4(ctr, 1.);
          mv.xy += position.xy * aPos.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `precision highp float;
        in vec2 vUv; in vec3 vC; out vec4 o;
        void main(){
          float d = length(vUv - .5) * 2.;
          float k = exp(-d * 3.8);
          o = vec4(vC * k, k);
        }`,
    });
    const particles = new THREE.Mesh(pGeo, partMat);
    particles.frustumCulled = false;
    scene.add(particles);

    const badge3d = ctx.text("LEAD CAMERA  ·  IMPACT SHAKE  ·  DUCKING", {
      size: 48,
      font: "monoMed",
      color: "#b7d7ff",
      align: "center",
      valign: "middle",
    });
    const badgeNode = badge3d.in3D(0.0021, { gain: 1.65 });
    badgeNode.position.set(0, -1.08, 0.25);
    scene.add(badgeNode);

    const titleTb = ctx.text("03 / Operated 3D Camera & Sidechain Mix", {
      x: 130,
      y: 115,
      size: 54,
      font: "displayBold",
      color: "#f4f7ff",
      tracking: -0.02,
      maxWidth: 1450,
    });
    const descTb = ctx.text(
      "cameraTrack leads into each stop; impact & sub hits trigger cameraShake while ducking music -5 dB.",
      {
        x: 130,
        y: 940,
        size: 28,
        font: "text",
        color: "#bfd0eb",
        maxWidth: 1300,
      }
    );
    ov.add(titleTb, descTb);

    const localCorners = [
      new THREE.Vector3(-screenW / 2, screenH / 2, 0.01),
      new THREE.Vector3(screenW / 2, screenH / 2, 0.01),
      new THREE.Vector3(screenW / 2, -screenH / 2, 0.01),
      new THREE.Vector3(-screenW / 2, -screenH / 2, 0.01),
    ];

    const camKeys = [
      { t: 0, x: 0, y: 0.15, z: 2.35 },
      { t: 1.75, x: 0.35, y: 0.32, z: 4.9, ease: ease.out3 },
      { t: 10.0, x: 0.35, y: 0.32, z: 4.9 },
      { t: 10.85, lead: 0.72, x: -0.95, y: 0.55, z: 4.4, ease: ease.ioExpo },
      { t: 20.0, x: -0.95, y: 0.55, z: 4.4 },
      { t: 21.1, lead: 0.95, x: 0, y: 0.22, z: 5.8, ease: ease.io3 },
    ];

    function syncCamera(s) {
      cam.aspect = gfx.aspect;
      cam.updateProjectionMatrix();
      const camT =
        s.beat === 0 ? s.t : s.beat === 1 ? 10 + s.since(1) : 20 + s.since(2);
      const track = cameraTrack(camT, camKeys);

      // Hand float settles during reading holds after each beat move
      const holdRest =
        s.beat === 1 ? 1 - ease.io3(invLerp(0.95, 1.55, s.since(1))) : 1;
      const hf = handFloat(s.t, { ampX: 0.055, ampY: 0.035, ampRot: 0.004, weight: holdRest * s.enter, seed: 9 });
      const sh = s.beat >= 1 ? cameraShake(s.since(1), 0.78, { ampX: 0.16, ampY: 0.11, ampRot: 0.016, decay: 8, freq: 28, seed: 5 }) : { x: 0, y: 0, rot: 0 };

      cam.position.set(track.x + hf.x + sh.x, track.y + hf.y + sh.y, track.z);
      cam.lookAt(0, 0.08, 0);
      cam.rotation.z += hf.rot + sh.rot;
      cam.updateMatrixWorld();

      screenMesh.rotation.y = Math.sin(s.t * 0.4) * 0.05 * s.enter;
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
        const shock =
          s.beat >= 1 && s.since(1) >= 0.78
            ? Math.exp(-5 * (s.since(1) - 0.78))
            : 0;
        screenMat.uniforms.uShock.value = shock;
        partMat.uniforms.uTime.value = s.t;

        cues.once("hit", s.beat >= 1 && s.since(1) >= 0.78, () => {
          ctx.sfx("impact", { gain: 0.72 });
        }, s);
        cues.once("sub", s.beat >= 1 && s.since(1) >= 0.83, () => {
          ctx.sfx("sub", { gain: 0.56 });
        }, s);

        badge3d.show(clamp(s.p[0] * 1.4), { style: "track", by: "glyph", stagger: 0.3 });
        titleTb.show(s.p[0], { style: "rise", by: "word", stagger: 0.3 });
        descTb.show(invLerp(0.25, 0.95, s.p[0]), { style: "fade" });
      },
      render(out, s) {
        gfx.draw(scene, cam, rtHdr, { color: 0x050914, alpha: 1 });
        gfx.post(rtHdr, out, {
          exposure: 1.06,
          bloom: 0.58,
          threshold: 0.86,
          tone: "agx",
          contrast: 1.04,
          saturation: 1.06,
          vignette: 0.3,
          grain: 0.02,
          time: s.t,
        });
        ov.render(out);
      },
    };
  },
};
