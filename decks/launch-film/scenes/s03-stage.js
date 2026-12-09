/**
 * Act 03 — 3D HDR Stage (`zoom-through` in -> `iris` out from live core center):
 * - Five receding luminous 3D aperture frames match-cut from Act 02's center hero card.
 * - Centerpiece icosahedron cage, dual orbital HDR rings, glowing warm core,
 *   and 1,200 drifting additive embers rendered with 6-mip Bloom + AgX + halation.
 * - Driven by `cameraTrack` (with lead anticipation), `cameraShake` synced to
 *   staggered `impact` + `sub` hits (sidechain-ducking the 124 BPM score), and
 *   `handFloat` settling strictly to zero during the reading hold.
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
  spring,
} from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

function buildApertureFrame(w, h, thickness, material) {
  const group = new THREE.Group();
  const horiz = new THREE.BoxGeometry(w + thickness, thickness, thickness);
  const vert = new THREE.BoxGeometry(thickness, h, thickness);
  const top = new THREE.Mesh(horiz, material);
  top.position.y = h * 0.5;
  const bot = new THREE.Mesh(horiz, material);
  bot.position.y = -h * 0.5;
  const left = new THREE.Mesh(vert, material);
  left.position.x = -w * 0.5;
  const right = new THREE.Mesh(vert, material);
  right.position.x = w * 0.5;
  group.add(top, bot, left, right);
  return group;
}

export const stageScene = {
  id: "stage",
  title: "3D HDR Stage",
  enterWith: "zoom-through",
  hud: false,
  beats: [
    { dur: 0.9, delay: 0.1, hold: 0.55 },
    { dur: 0.95, hold: 1.35 },
    { dur: 0.7, hold: 0.5 },
  ],
  notes: [
    "穿卡进入深邃暮蓝 3D 取景框阵。",
    "第二拍疾速甩镜急停，impact + sub 触发镜头震动与背景音乐侧链压低，揭示 12.4x 并行导出速度。",
    "第三拍推进贴近中心炽热光核，由 iris 转场径向展开进入浅色收尾。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rtHdr = gfx.target({ samples: 4, depth: true });
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(44, gfx.aspect, 0.1, 100);
    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    // Subtle deep dusk vertical gradient backdrop sphere
    const bgPass = ctx.gfx.pass(
      `uniform float uShock;
       void main(){
         vec2 asp = vec2(uRes.x / max(uRes.y, 1.), 1.);
         float r = length((vUv - vec2(.5, .52)) * asp);
         vec3 ctr = vec3(.032, .058, .155) + vec3(.22, .08, .02) * uShock * .45;
         vec3 edge = vec3(.004, .007, .02);
         o = vec4(mix(ctr, edge, smoothstep(.04, 1.12, r)), 1.);
       }`,
      { uShock: 0 }
    );

    // 5 receding glowing architectural aperture frames
    const frames = [];
    for (let i = 0; i < 5; i++) {
      const f = 1 - i * 0.15;
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.32 + i * 0.14, 0.62 + i * 0.16, 1.75 + i * 0.28),
        transparent: true,
        opacity: 0.55 + i * 0.08,
      });
      const frame = buildApertureFrame(4.8 * f, 2.75 * f, 0.022, mat);
      frame.position.set(0, 0.1, 1.4 - i * 1.15);
      scene.add(frame);
      frames.push({ frame, mat, baseZ: 1.4 - i * 1.15 });
    }

    // Centerpiece HDR radiant core + wireframe prism + dual tilted rings
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 0.1, 0);
    scene.add(coreGroup);

    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 1.95, 0.98) });
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.21, 32, 32), coreMat);
    coreGroup.add(coreMesh);

    // Soft radial volumetric halo billboard (avoids hard sphere silhouette edge)
    const haloMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uIntensity: { value: 1.0 } },
      vertexShader: `precision highp float;
        in vec3 position;
        uniform mat4 modelViewMatrix, projectionMatrix;
        out vec2 vUv;
        void main(){
          vUv = position.xy + .5;
          vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
          mv.xy += position.xy * 2.2;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `precision highp float;
        in vec2 vUv;
        out vec4 o;
        uniform float uIntensity;
        void main(){
          float d = length(vUv - .5) * 2.0;
          float inner = exp(-d * d * 11.0) * 1.45;
          float outer = exp(-d * 3.6) * 0.62 * smoothstep(1.0, 0.2, d);
          vec3 col = vec3(1.8, 1.15, 0.72) * inner + vec3(1.55, 0.55, 0.2) * outer;
          o = vec4(col * uIntensity, clamp((inner + outer) * uIntensity, 0., 1.));
        }`,
    });
    const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat);
    haloMesh.frustumCulled = false;
    coreGroup.add(haloMesh);

    const cageMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.85, 1.55, 3.2),
      wireframe: true,
      transparent: true,
      opacity: 0.58,
    });
    const cageMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 1), cageMat);
    coreGroup.add(cageMesh);

    const ringMatA = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.45, 3.4) });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.014, 12, 96), ringMatA);
    ringA.rotation.x = Math.PI * 0.38;
    coreGroup.add(ringA);

    const ringMatB = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.35, 0.55) });
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.011, 12, 96), ringMatB);
    ringB.rotation.set(Math.PI * 0.62, Math.PI * 0.22, 0);
    coreGroup.add(ringB);

    // Expanding shockwave torus triggered on Beat 1 impact
    const waveMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(3.4, 1.75, 0.85),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const waveRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 12, 96), waveMat);
    coreGroup.add(waveRing);

    // 1,200 instanced HDR dust embers
    const COUNT = 1200;
    const rand = prng(2026);
    const pBase = new THREE.PlaneGeometry(1, 1);
    const pGeo = new THREE.InstancedBufferGeometry();
    pGeo.index = pBase.index;
    pGeo.attributes.position = pBase.attributes.position;
    const aPos = new Float32Array(COUNT * 4);
    const aCol = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const r = 1.65 + Math.pow(rand(), 0.72) * 5.2;
      const ang = rand() * Math.PI * 2;
      const z = (rand() - 0.5) * 9.5;
      const sz = 0.018 + rand() * 0.042;
      aPos.set([r, ang, z, sz], i * 4);
      aCol.set(rand() > 0.66 ? [3.2, 1.45, 0.55] : [0.58, 1.3, 3.2], i * 3);
    }
    pGeo.setAttribute("aPos", new THREE.InstancedBufferAttribute(aPos, 4));
    pGeo.setAttribute("aCol", new THREE.InstancedBufferAttribute(aCol, 3));
    pGeo.instanceCount = COUNT;
    pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);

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
          float ang = aPos.y + uTime * .14;
          float z = mod(aPos.z + uTime * .55 + 4.75, 9.5) - 4.75;
          vec3 ctr = vec3(cos(ang) * aPos.x, sin(ang) * aPos.x * .62, z);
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

    // Front-facing 3D typography mounted beneath the sculpture
    const spec3d = ctx.text("180° SHUTTER  ·  AGX HDR  ·  60 FPS", {
      size: 46,
      font: "monoMed",
      color: "#c6deff",
      align: "center",
      valign: "middle",
      tracking: 0.08,
    });
    const specNode = spec3d.in3D(0.0021, { gain: 1.5 });
    specNode.position.set(0, -1.3, 0.0);
    scene.add(specNode);

    // 2D overlay editorial captions (rendered after gfx.post for razor clarity)
    const kicker = ctx.text("03 / CINEMA PIPELINE", {
      x: 130,
      y: 96,
      size: 24,
      font: "monoMed",
      color: "#8eb3ff",
      tracking: 0.15,
    });
    const capA = ctx.text("Linear-light shutter blur on every frame.", {
      x: 960,
      y: 968,
      size: 32,
      font: "textMed",
      color: "#d4e2fa",
      align: "center",
      valign: "middle",
    });
    const capB = ctx.text("12.4× faster parallel export   ·   Built-in quality Oracle", {
      x: 960,
      y: 968,
      size: 32,
      font: "textMed",
      color: "#ffcfb8",
      align: "center",
      valign: "middle",
    });
    ov.add(kicker, capA, capB);

    const camKeys = [
      { t: 0, x: 0, y: 0.1, z: 3.4 },
      { t: 0.95, x: 0.52, y: 0.3, z: 5.55, ease: ease.out3 },
      { t: 10.0, x: 0.52, y: 0.3, z: 5.55 },
      { t: 10.72, lead: 0.64, x: -0.92, y: 0.38, z: 4.75, ease: ease.ioExpo },
      { t: 20.0, x: -0.92, y: 0.38, z: 4.75 },
      { t: 20.68, lead: 0.62, x: 0, y: 0.08, z: 4.85, ease: ease.io3 },
    ];

    const coreWorld = new THREE.Vector3();

    function syncCamera(s) {
      cam.aspect = gfx.aspect;
      cam.updateProjectionMatrix();
      const camT = s.beat === 0 ? s.t : s.beat === 1 ? 10 + s.since(1) : 20 + s.since(2);
      const track = cameraTrack(camT, camKeys);

      // Handheld breathing settles strictly to zero during Beat 1 reading hold
      const holdRest = s.beat === 1 ? 1 - ease.io3(invLerp(0.92, 1.48, s.since(1))) : 0.7;
      const hf = handFloat(s.t, { ampX: 0.048, ampY: 0.032, ampRot: 0.0035, weight: holdRest, seed: 19 });
      const sh =
        s.beat >= 1
          ? cameraShake(s.since(1), 0.72, { ampX: 0.19, ampY: 0.13, ampRot: 0.018, decay: 7.8, freq: 29, seed: 7 })
          : { x: 0, y: 0, rot: 0 };

      cam.position.set(track.x + hf.x + sh.x, track.y + hf.y + sh.y, track.z);
      cam.lookAt(0, 0.05, 0);
      cam.rotation.z += hf.rot + sh.rot;
      cam.updateMatrixWorld();
    }

    let currentShock = 0;

    return {
      carry: {
        out(s) {
          syncCamera(s);
          coreWorld.copy(coreGroup.position).project(cam);
          const [cx, cy] = ctx.view.fromClip(coreWorld.x, coreWorld.y);
          return { cx, cy, r: 44, color: "#ff7a3d" };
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
        const hitDt = s.beat >= 1 ? s.since(1) - 0.72 : -1;
        const shock = hitDt >= 0 ? Math.exp(-4.6 * hitDt) : 0;
        const swell = s.beat >= 2 ? spring(s.since(2), 0.75, 10) : 0;
        currentShock = shock;
        bgPass.u.uShock.value = shock + swell * 0.65;
        partMat.uniforms.uTime.value = s.t;

        frames.forEach(({ frame }, i) => {
          frame.rotation.z = Math.sin(s.t * 0.55 + i * 0.4) * 0.035;
          const sc = 1 + shock * 0.045 * (1 - i * 0.12);
          frame.scale.setScalar(sc);
        });

        const coreScale = 1 + 0.05 * Math.sin(s.t * 3.8) + shock * 0.28 + swell * 0.22;
        coreMesh.scale.setScalar(coreScale);
        haloMesh.scale.setScalar(1 + shock * 0.42 + swell * 0.38);
        haloMat.uniforms.uIntensity.value = 0.85 + shock * 0.75 + swell * 0.5;

        cageMesh.rotation.set(s.t * 0.42, s.t * 0.58, 0);
        ringA.rotation.z = s.t * 0.85;
        ringB.rotation.y = Math.PI * 0.22 - s.t * 0.7;

        if (hitDt >= 0 && hitDt < 1.2) {
          waveRing.scale.setScalar(0.6 + ease.out3(clamp(hitDt / 0.85)) * 3.4);
          waveMat.opacity = (1 - ease.out2(clamp(hitDt / 0.85))) * 0.9;
        } else {
          waveMat.opacity = 0;
        }

        // Staggered impact + sub triggers sidechain music ducking cleanly
        cues.once("impact", s.beat >= 1 && s.since(1) >= 0.72, () => {
          ctx.sfx("impact", { gain: 0.76 });
        }, s);
        cues.once("sub", s.beat >= 1 && s.since(1) >= 0.77, () => {
          ctx.sfx("sub", { gain: 0.58 });
        }, s);

        spec3d.show(clamp(s.p[0] * 1.45), { style: "track", by: "glyph", stagger: 0.28 });
        kicker.show(clamp(s.p[0] * 1.8), { style: "fade" });

        const swapOut = s.beat >= 1 ? invLerp(0.56, 0.72, s.since(1)) : 0;
        const swapIn = s.beat >= 1 ? invLerp(0.7, 0.95, s.since(1)) : 0;
        capA.show(invLerp(0.18, 0.78, s.p[0]), { style: "fade", q: swapOut });
        capB.show(swapIn, { style: "rise", by: "word", stagger: 0.22 });
      },
      render(out, s) {
        bgPass.render(rtHdr);
        gfx.draw(scene, cam, rtHdr, { clear: false, clearDepth: true });
        gfx.post(rtHdr, out, {
          exposure: 1.08 + currentShock * 0.14,
          bloom: 0.62 + currentShock * 0.35,
          threshold: 0.82,
          tone: "agx",
          contrast: 1.06,
          saturation: 1.08,
          vignette: 0.3,
          ca: 0.004 + currentShock * 0.012,
          halation: 0.38,
          grain: 0.016,
          time: s.t,
        });
        ov.render(out);
      },
    };
  },
};
