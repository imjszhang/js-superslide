/**
 * `domino-mosaic` — 10,048 GPU-Instanced 3D Ceramic Dominoes (18.000s @ 120 BPM).
 *
 * Clean-room original MIT showcase:
 * - 48 curved lead-in spine tiles + 100 x 100 monolith grid = 10,048 instanced 3D tiles.
 * - Physically accurate left-to-right flip (+X): while standing, camera on +X sees pure
 *   uniform warm ivory ceramic; as tiles topple toward +X (`rotZ(-theta)`), their hidden -X
 *   faces flip upward to reveal a bold Bauhaus Sun / Twin-Peak / Wave mosaic in crisp sRGB.
 * - Unbroken 18.0s crane arc from macro lead-in -> side impact -> high bird's-eye gallery hold.
 */

import * as THREE from "three";
import {
  cameraShake,
  clamp,
  ease,
  handFloat,
  invLerp,
  lerp,
  prng,
} from "superslide";
import { createEdgeTrigger } from "superslide/recipes";

const DURATION = 18.0;

function srgbHexToLinear(hex) {
  const c = new THREE.Color(hex);
  c.convertSRGBToLinear();
  return [c.r, c.g, c.b];
}

/**
 * Compute procedural Bauhaus mosaic color in linear space for grid `(u, v) in [-1, 1]^2`.
 * `u` increases left-to-right (-X -> +X), `v` increases back-to-front (-Z -> +Z).
 */
function sampleBauhausMosaic(u, v) {
  const ivory = srgbHexToLinear("#F2EBE0");
  const vermilion = srgbHexToLinear("#DF3C24");
  const gold = srgbHexToLinear("#EEAA1C");
  const cobalt = srgbHexToLinear("#1E4596");
  const navy = srgbHexToLinear("#122146");
  const charcoal = srgbHexToLinear("#171A21");

  // 1. Rising Bauhaus sun + outer golden ring in upper-left quadrant
  const su = u + 0.24;
  const sv = v + 0.22; // -Z is upper half from overhead camera
  const sunD = Math.hypot(su, sv);
  if (sunD < 0.30) return vermilion;
  if (sunD < 0.42 && Math.floor((sunD - 0.30) * 58) % 2 === 0) return gold;

  // 2. Stepped geometric diagonal rays upper-right
  const diag = u - v;
  if (diag > 0.65 && diag < 0.84 && v < 0.08) return gold;
  if (diag > 0.96 && diag < 1.10 && v < 0.08) return vermilion;

  // 3. Twin architectural peaks across the mid-lower band (v > 0.05)
  const peakA = 0.28 - Math.abs(u + 0.34) * 0.62;
  const peakB = 0.40 - Math.abs(u - 0.28) * 0.72;
  const mountainY = Math.min(peakA, peakB);
  // Flip sign so v > 0.45 - ... fills lower region
  const ridgeA = 0.04 + Math.abs(u + 0.32) * 0.68;
  const ridgeB = -0.06 + Math.abs(u - 0.30) * 0.76;
  const ridge = Math.min(ridgeA, ridgeB);

  // Clean horizontal horizon & ribbon across bottom third
  if (v > 0.56 && v < 0.68) return charcoal;
  if (v >= 0.68) return cobalt;
  if (v > ridge) {
    // Twin mountain shading split cleanly down the ridgeline
    return u > 0.30 || (u > -0.32 && u < 0.0) ? cobalt : navy;
  }

  return ivory;
}

export const dominoMosaicScene = {
  id: "domino-mosaic",
  title: "Domino Mosaic — 10,048 GPU Tiles",
  hud: false,
  exactDuration: DURATION,
  beats: [
    { dur: 4.0, hold: 1.0 },
    { dur: 5.5, hold: 1.5 },
    { dur: 3.5, hold: 2.5 },
  ],
  notes: [
    "0–4s：微距贴地镜头跟随 48 块弯道引导骨牌加速冲向纯象牙白 100×100 方阵。",
    "4–13s：冲击瞬间触发侧向蝶形连锁波纹，10,000 块骨牌逐层翻面显影包豪斯几何画卷。",
    "13–18s：航拍平稳定格俯视全画幅，左下脚标简洁落款。",
  ],
  create(ctx) {
    const { gfx } = ctx;
    const rtHdr = gfx.target({ samples: 4, depth: true });
    const scene3d = new THREE.Scene();
    const cam3d = new THREE.PerspectiveCamera(40, gfx.aspect, 0.1, 360);

    const ov = ctx.overlay();
    const cues = createEdgeTrigger();

    // Soft warm daylight paper/limestone background pass
    const skyBg = gfx.pass(
      `void main(){
         vec2 p = vUv - .5;
         vec3 ctr = vec3(0.96, 0.94, 0.90);
         vec3 edg = vec3(0.89, 0.86, 0.80);
         o = vec4(mix(ctr, edg, smoothstep(0.1, 0.9, length(p))), 1.0);
       }`
    );

    // -------------------------------------------------------------------------
    // Limestone gallery slab beneath all 10,048 tiles
    // -------------------------------------------------------------------------
    const floorMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTime: { value: 0 } },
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
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec2 p = (vUv - .5) * 2.0;
          // World extent is 360x360; grid occupies ~[-52, +52] => p in [-0.29, +0.29]
          vec2 gp = abs(p) - vec2(0.288, 0.288);
          float padBox = length(max(gp, 0.0));
          float ao = 1.0 - 0.11 * exp(-padBox * 16.0);
          float micro = (hash2(floor(vUv * 900.0)) - 0.5) * 0.012;
          vec3 col = (vec3(0.915, 0.885, 0.835) + micro) * ao;
          // Convert sRGB base nicely to linear HDR
          col = pow(max(col, 0.0), vec3(2.2));
          o = vec4(col, 1.0);
        }`,
    });
    const floorGeo = new THREE.PlaneGeometry(360, 360);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    scene3d.add(floorMesh);

    // -------------------------------------------------------------------------
    // 10,048 GPU Instanced 3D Ceramic Tiles (48 lead-in + 100x100 grid)
    // -------------------------------------------------------------------------
    const GRID = 100;
    const LEAD = 48;
    const GRID_COUNT = GRID * GRID; // 10,000
    const TOTAL = LEAD + GRID_COUNT; // 10,048

    // Tile local space: x in [-0.22, 0], y in [0, 1.32], z in [-0.36, +0.36].
    //Wait: if tile tips toward +X (`rotZ(-theta)`), pivot must sit at bottom +X edge (`x = 0`)
    // so standing thickness extends to `-0.22`, and tipping +X rests cleanly onto next row at `+1.02`!
    const baseBox = new THREE.BoxGeometry(0.22, 1.32, 0.72);
    baseBox.translate(-0.11, 0.66, 0.0);

    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseBox.index;
    instGeo.attributes.position = baseBox.attributes.position;
    instGeo.attributes.normal = baseBox.attributes.normal;
    instGeo.attributes.uv = baseBox.attributes.uv;

    const aPos = new Float32Array(TOTAL * 3);
    const aDelay = new Float32Array(TOTAL);
    const aYaw = new Float32Array(TOTAL);
    const aColorFall = new Float32Array(TOTAL * 3);
    const aSeed = new Float32Array(TOTAL);

    const rand = prng(2026);
    const stepX = 1.02;
    const stepZ = 0.88;
    const halfSpanX = ((GRID - 1) * stepX) * 0.5;
    const halfSpanZ = ((GRID - 1) * stepZ) * 0.5;

    // 1) 48 lead-in curve tiles sweeping smoothly from foreground-front (-66, +18) into left edge (-52.2, 0)
    const leadStart = { x: -78.0, z: 22.0 };
    const leadEnd = { x: -halfSpanX - 1.15, z: 0.0 };
    const leadCtrl = { x: -64.0, z: 20.0 };
    const evalCurve = (u) => {
      const iu = 1 - u;
      return {
        x: iu * iu * leadStart.x + 2 * iu * u * leadCtrl.x + u * u * leadEnd.x,
        z: iu * iu * leadStart.z + 2 * iu * u * leadCtrl.z + u * u * leadEnd.z,
      };
    };

    const ivoryLin = srgbHexToLinear("#EDE5D7");
    const vermLin = srgbHexToLinear("#DF3C24");

    for (let i = 0; i < LEAD; i++) {
      const u = i / (LEAD - 1);
      const p = evalCurve(u);
      const pNext = evalCurve(Math.min(1, u + 0.02));
      const pPrev = evalCurve(Math.max(0, u - 0.02));
      const dx = pNext.x - pPrev.x;
      const dz = pNext.z - pPrev.z;
      // Local +X should point along (dx, dz): Three.js Y-rotation maps +X to (cosY, -sinY) => yaw = -atan2(dz, dx)
      const yaw = -Math.atan2(dz, dx);

      aPos.set([p.x, 0, p.z], i * 3);
      aYaw[i] = yaw;
      // Accelerating chain from t = 0.65s to t = 3.92s
      aDelay[i] = 0.65 + Math.pow(u, 0.88) * 3.27;
      // Subtle signature vermilion crest on every 6th lead-in tile, ivory on others
      const c = i === 0 || i % 6 === 0 ? vermLin : ivoryLin;
      aColorFall.set(c, i * 3);
      aSeed[i] = rand();
    }

    // 2) 100 x 100 grid tiles: strike at (-halfSpanX, 0, 0) at t = 4.000s,
    // propagating cleanly left-to-right (+X) & fanning outward in Z!
    for (let rz = 0; rz < GRID; rz++) {
      const z = (rz - (GRID - 1) * 0.5) * stepZ;
      const vNorm = z / halfSpanZ; // -1 (top) .. +1 (bottom)
      for (let cx = 0; cx < GRID; cx++) {
        const x = (cx - (GRID - 1) * 0.5) * stepX;
        const uNorm = x / halfSpanX; // -1 (left) .. +1 (right)
        const idx = LEAD + rz * GRID + cx;

        aPos.set([x, 0, z], idx * 3);
        aYaw[idx] = 0.0; // faces +X cleanly

        // Butterfly / wavefront propagation from left-center entry (-halfSpanX, 0)
        const dx = cx;
        const dz = Math.abs(rz - (GRID - 1) * 0.5);
        const wave = dx * 0.068 + dz * 0.056 + Math.sin(dz * 0.09) * 0.14;
        aDelay[idx] = 4.0 + wave; // finishes around 4.0 + 6.73 + 2.8 = ~13.5s!

        const col = sampleBauhausMosaic(uNorm, vNorm);
        aColorFall.set(col, idx * 3);
        aSeed[idx] = rand();
      }
    }

    instGeo.setAttribute("aPos", new THREE.InstancedBufferAttribute(aPos, 3));
    instGeo.setAttribute("aDelay", new THREE.InstancedBufferAttribute(aDelay, 1));
    instGeo.setAttribute("aYaw", new THREE.InstancedBufferAttribute(aYaw, 1));
    instGeo.setAttribute("aColorFall", new THREE.InstancedBufferAttribute(aColorFall, 3));
    instGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(aSeed, 1));
    instGeo.instanceCount = TOTAL;
    instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 220);

    const tileMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `precision highp float;
        in vec3 position;
        in vec3 normal;
        in vec2 uv;
        in vec3 aPos;
        in float aDelay;
        in float aYaw;
        in vec3 aColorFall;
        in float aSeed;

        uniform mat4 modelViewMatrix, projectionMatrix;
        uniform float uTime;

        out vec3 vLocalN;
        out vec3 vWorldN;
        out vec3 vWorldPos;
        out vec2 vUv;
        out vec3 vColorFall;
        out float vFallen;
        out float vSeed;

        void main(){
          float tau = max(0.0, uTime - aDelay);
          // Smooth gravitational acceleration + damped impact rattle on neighbor
          float fallProg = clamp(tau / 0.38, 0.0, 1.0);
          float easeTip = fallProg * fallProg * (2.2 - 1.2 * fallProg);
          float settleOsc = tau > 0.34
            ? 0.042 * exp(-13.0 * (tau - 0.34)) * sin(44.0 * (tau - 0.34))
            : 0.0;
          float theta = clamp(easeTip * 1.275 + settleOsc, 0.0, 1.32);

          // Rotate around local Z hinge by -theta (tips +Y toward +X)
          float ct = cos(theta), st = sin(theta);
          vec3 p = vec3(
            position.x * ct + position.y * st,
           -position.x * st + position.y * ct,
            position.z
          );
          vec3 n = vec3(
            normal.x * ct + normal.y * st,
           -normal.x * st + normal.y * ct,
            normal.z
          );

          // Rotate around world Y by aYaw
          float cy = cos(aYaw), sy = sin(aYaw);
          vec3 pw = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy) + aPos;
          vec3 nw = vec3(n.x * cy + n.z * sy, n.y, -n.x * sy + n.z * cy);

          vLocalN = normal;
          vWorldN = normalize(nw);
          vWorldPos = pw;
          vUv = uv;
          vColorFall = aColorFall;
          vFallen = smoothstep(0.18, 0.85, fallProg);
          vSeed = aSeed;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pw, 1.0);
        }`,
      fragmentShader: `precision highp float;
        in vec3 vLocalN;
        in vec3 vWorldN;
        in vec3 vWorldPos;
        in vec2 vUv;
        in vec3 vColorFall;
        in float vFallen;
        in float vSeed;
        out vec4 o;

        void main(){
          // Matte warm ceramic ivory for standing (+X) & side faces
          vec3 ivory = vec3(0.84, 0.79, 0.71) * (0.97 + vSeed * 0.06);
          // Hidden -X face carries the crisp mosaic pigment, flipping up toward +Y when fallen!
          float isRevealFace = smoothstep(-0.5, -0.9, vLocalN.x);
          vec3 albedo = mix(ivory, vColorFall, isRevealFace);

          // Crisp subtle ceramic tile margin inside -X mosaic face so grid rhythm remains tactile
          vec2 edgeD = min(vUv, 1.0 - vUv);
          float bevel = smoothstep(0.0, 0.055, min(edgeD.x, edgeD.y));
          albedo *= mix(0.86, 1.0, bevel);

          // Sunlit architectural studio lighting
          vec3 L = normalize(vec3(-0.35, 0.88, 0.32));
          float ndl = max(dot(vWorldN, L), 0.0);
          float hemi = 0.5 + 0.5 * vWorldN.y;
          float ao = smoothstep(-0.02, 0.36, vWorldPos.y) * 0.28 + 0.72;

          vec3 sunCol = vec3(1.18, 1.13, 1.04);
          vec3 skyCol = vec3(0.46, 0.49, 0.54);
          vec3 lit = albedo * (skyCol * hemi + sunCol * ndl) * ao;

          // Gentle porcelain sheen on tilted tiles
          vec3 H = normalize(L + vec3(0.0, 0.9, 0.35));
          float spec = pow(max(dot(vWorldN, H), 0.0), 42.0) * (0.04 + 0.06 * isRevealFace);
          lit += vec3(1.0, 0.98, 0.95) * spec;

          o = vec4(lit, 1.0);
        }`,
    });

    const tilesMesh = new THREE.Mesh(instGeo, tileMat);
    tilesMesh.frustumCulled = false;
    scene3d.add(tilesMesh);

    // -------------------------------------------------------------------------
    // Minimal Swiss gallery footer lockup (hidden until overhead gallery hold)
    // -------------------------------------------------------------------------
    const titleTb = ctx.text("10,048 GPU INSTANCES · ONE WAVE", {
      x: 110,
      y: 945,
      size: 28,
      font: "monoMed",
      color: "#171a21",
      tracking: 0.14,
      maxWidth: 960,
    });
    const brandTb = ctx.text("js-superslide", {
      x: 1810,
      y: 945,
      size: 30,
      font: "displayBold",
      color: "#171a21",
      align: "right",
      tracking: -0.02,
      maxWidth: 420,
    });
    ov.add(titleTb, brandTb);

    return {
      enter() {
        cues.reset();
      },
      resize() {
        cam3d.aspect = gfx.aspect;
        cam3d.updateProjectionMatrix();
      },
      update(s) {
        const t = clamp(s.t, 0, DURATION);
        if (t < 0.1 && s.t > 1.0) cues.reset();

        tileMat.uniforms.uTime.value = t;
        floorMat.uniforms.uTime.value = t;
        cam3d.aspect = gfx.aspect;

        // Continuous unbroken camera choreography across 18.000s
        let pos, look;
        if (t < 4.0) {
          // 0–4s: Low macro dolly chasing the 48-tile lead-in curve from (+X) right-side 3/4 view
          const u = ease.io3(invLerp(0.0, 4.0, t));
          pos = new THREE.Vector3(
            lerp(-66.0, -34.0, u),
            lerp(5.8, 12.5, u),
            lerp(33.0, 22.0, u)
          );
          look = new THREE.Vector3(
            lerp(-74.0, -42.0, u),
            lerp(0.9, 1.2, u),
            lerp(19.0, 0.0, u)
          );
        } else if (t < 14.2) {
          // 4–14.2s: Sweeping crane climb from impact point to overhead bird's-eye
          const u = ease.io3(invLerp(4.0, 14.2, t));
          const shk = cameraShake(t, 4.0, { ampX: 0.36, ampY: 0.24, decay: 7.5, seed: 12 });
          pos = new THREE.Vector3(
            lerp(-34.0, 0.0, u) + shk.x,
            lerp(12.5, 162.0, Math.pow(u, 1.15)) + shk.y,
            lerp(22.0, 10.0, u)
          );
          look = new THREE.Vector3(
            lerp(-42.0, 0.0, ease.out3(u)),
            lerp(1.2, 0.0, u),
            lerp(0.0, 1.2, u)
          );
        } else {
          // 14.2–18.0s: Crisp settled overhead architectural view (zero hand drift during hold)
          const u = ease.out3(invLerp(14.2, 15.6, t));
          const fl = handFloat(t, { ampX: 0.4, ampY: 0.2, weight: 1.0 - u, seed: 3 });
          pos = new THREE.Vector3(fl.x, lerp(162.0, 174.0, u) + fl.y, lerp(10.0, 4.5, u));
          look = new THREE.Vector3(0.0, 0.0, lerp(1.2, 2.2, u));
        }

        cam3d.position.copy(pos);
        cam3d.lookAt(look);
        cam3d.fov = t < 4.0 ? 40 : lerp(40, 38, clamp(invLerp(4.0, 14.0, t)));
        cam3d.updateProjectionMatrix();

        // Gallery typography enters cleanly once overhead framing approaches settle (14.3s+)
        const txtK = clamp(invLerp(14.3, 15.0, t));
        titleTb.alpha = txtK;
        brandTb.alpha = txtK;
        titleTb.show(txtK, { style: "rise", by: "word", stagger: 0.3 });
        brandTb.show(txtK, { style: "rise", by: "glyph", stagger: 0.2 });

        // Sound effects tightly locked to visual events
        cues.once("lead_1", t >= 0.65, () => ctx.sfx("click", { gain: 0.38 }), s);
        cues.once("lead_2", t >= 1.55, () => ctx.sfx("click", { gain: 0.42, pitch: 1.06 }), s);
        cues.once("lead_3", t >= 2.55, () => ctx.sfx("select", { gain: 0.46, pitch: 1.12 }), s);
        cues.once("lead_4", t >= 3.35, () => ctx.sfx("select", { gain: 0.50, pitch: 1.18 }), s);
        cues.once(
          "impact_4s",
          t >= 4.0,
          () => {
            ctx.sfx("impact", { gain: 0.68 });
            ctx.sfx("sub", { gain: 0.54 });
          },
          s
        );
        cues.once("crane_whoosh", t >= 7.2, () => ctx.sfx("whoosh", { gain: 0.42 }), s);
        cues.once("mosaic_lock", t >= 13.5, () => ctx.sfx("chime", { gain: 0.46 }), s);
      },
      render(out, s) {
        skyBg.render(rtHdr);
        gfx.draw(scene3d, cam3d, rtHdr, { clear: false, clearDepth: true });
        gfx.post(rtHdr, out, {
          exposure: 1.02,
          bloom: 0.14,
          threshold: 0.95,
          tone: "agx",
          contrast: 1.04,
          saturation: 1.06,
          vignette: 0.14,
          grain: 0.008,
          time: s.t,
        });
        ov.render(out);
      },
      dispose() {
        gfx.free(rtHdr);
        skyBg.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        baseBox.dispose();
        instGeo.dispose();
        tileMat.dispose();
        ov.dispose();
      },
    };
  },
};
