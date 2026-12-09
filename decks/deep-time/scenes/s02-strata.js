/**
 * Scene 02 · `strata` (`medium: "world"`)
 * 3,200+ interlocking flat-faceted, chamfer-capped hexagonal basalt columns (`createInstancedField`
 * + `mergeGeometries`) erupting from a mirror-black volcanic caldera sea with:
 * - Unified `stage.shadow` (2048x2048 PCF with live uplift-matched custom depth pass)
 * - Native `gfx.post({ ao: 0.72 })` half-res bilateral SSAO contact shadows
 * - Real `stage.reflection({ planeY: 0 })` mirrored basalt walls & backlit cloud sky
 * - Multi-octave GGX solar glitter channel + half-res depth-occluded crepuscular sun shafts
 * - Dramatic pre-dawn steel-indigo -> blazing backlit amber-gold lighting sweep (`stage.setLight`)
 */

import * as THREE from "three";
import {
  clamp,
  cue,
  ease,
  lerp,
  GLSL_ATMOS,
  GLSL_COLOR,
  GLSL_MATH,
  mergeGeometries,
  createInstancedField,
  createParametricSurface,
  seededRandom,
} from "superslide";
import { calderaHeight } from "../field.js";

function buildBeveledHexColumn() {
  const shaft = new THREE.CylinderGeometry(0.968, 0.996, 0.962, 6, 1, true).toNonIndexed();
  shaft.translate(0, 0.481, 0);
  shaft.computeVertexNormals();

  const chamfer = new THREE.CylinderGeometry(0.892, 0.968, 0.038, 6, 1, true).toNonIndexed();
  chamfer.translate(0, 0.981, 0);
  chamfer.computeVertexNormals();

  const cap = new THREE.CircleGeometry(0.892, 6).toNonIndexed();
  cap.rotateX(-Math.PI / 2);
  cap.rotateY(Math.PI / 6);
  cap.translate(0, 1.0, 0);
  cap.computeVertexNormals();

  return mergeGeometries([shaft, chamfer, cap], { disposeInputs: true });
}

function buildDistantRange() {
  // Multi-octave serrated volcanic ridge massif rendered with crisp non-indexed flat rock facets (zero blobby sine hills)
  const geo = createParametricSurface(280, 22, (u, v) => {
    const ang = lerp(-Math.PI * 0.90, -Math.PI * 0.10, u);
    const rad = lerp(112, 168, v);
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad + 10;
    const crag = (freq, ph) => {
      const s = 1.0 - Math.abs(((u * freq + ph) % 2 + 2) % 2 - 1);
      return Math.pow(s, 1.65);
    };
    const ridge =
      crag(9.4, 0.35) * 16.5 +
      crag(21.7, 1.12 + v * 0.9) * 8.4 +
      crag(49.3, 0.62 - v * 1.3) * 3.9 +
      crag(103.0, 1.7 + v * 2.1) * 1.85;
    const notch = 1.0 - 0.90 * Math.exp(-Math.pow((u - 0.50) / 0.095, 2));
    const env = Math.sin(v * Math.PI) * notch;
    const y = -2.2 + (1.5 + ridge) * env;
    return [x, y, z];
  });
  return geo;
}

export const s02Strata = {
  id: "strata",
  title: "Weight turns dust to stone.",
  medium: "world",
  enterWith: "shutter-portal",
  hud: { color: "#f3ece1", font: "mono", alpha: 0.62 },
  beats: [
    { dur: 3.1, hold: 0.4, page: "02" },
    { dur: 3.4, hold: 3.2, page: "BASALT" },
  ],
  notes: [
    "Over millions of cooling cycles, molten basalt fractures naturally into hexagonal cathedrals.",
    "Every pinnacle reflects in the still caldera sea as low horizon light sweeps from pre-dawn indigo into blazing amber.",
  ],
  create(ctx) {
    const stg = ctx.stage({
      fov: 37,
      near: 0.4,
      far: 420,
      ibl: "void",
      shadow: {
        size: 2048,
        extent: 46,
        near: 2,
        far: 165,
        dir: [0.06, 0.16, -0.98],
        target: [0, 3, -24],
        dist: 76,
        bias: 0.00075,
        radius: 2.1,
        auto: false,
      },
      fog: { color: 0x1e2736, density: 0.0105 },
      depthTexture: true,
      samples: 4,
      aa: "fxaa",
    });

    // Camera-basis sky dome shader so planar mirror reflections match the exact inverted horizon & clouds
    const skyPass = ctx.gfx.pass(
      GLSL_ATMOS +
        GLSL_MATH +
        `
        uniform vec3 uFw, uRt, uUp, uSunDir, uZenith, uHoriz, uSunCol, uCloudLit, uCloudSh;
        uniform float uTan, uAsp, uDawn;
        void main() {
          vec2 ndc = vUv * 2.0 - 1.0;
          vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);
          vec3 d = vec3(rd.x, max(rd.y, 0.0005), rd.z);
          float elev = clamp(d.y, 0.0, 1.0);
          float mu = max(dot(d, uSunDir), 0.0);
          // Deep twilight indigo-cobalt upper vault sharply framing the fiery copper-peach canyon sunrise
          vec3 sky = mix(uZenith, uHoriz, pow(1.0 - elev, 13.5));
          float belt = exp(-abs(d.y - 0.012) * 26.0);
          float g = 0.935;
          float mie = (1.0 - g * g) / (4.0 * 3.14159265 * pow(max(1.0 + g * g - 2.0 * g * mu, 0.006), 1.5));
          sky += uSunCol * (mie * 0.024 + pow(mu, 48.0) * 0.36 * (0.16 + 0.84 * belt));
          // Compact blazing solar disc leaving surrounding storm clouds crisp and high-contrast
          float sunCore = smoothstep(0.99962, 0.99993, dot(d, uSunDir));
          float sunCorona = pow(mu, 340.0) * 2.6;
          sky += uSunCol * (sunCore * 11.0 + sunCorona);

          // Sculpted brooding dark stratocumulus storm clouds lit burning rose-amber strictly underneath facing the sun
          if (d.y > 0.010) {
            float dist = 26.0 / d.y;
            vec2 p = d.xz * min(dist, 460.0) * 0.0145;
            vec2 drift = vec2(uTime * 0.009, -uTime * 0.004);
            vec2 warp = vec2(mFbm2(p * 0.8 + drift, 4), mFbm2(p * 0.8 - drift + 4.7, 4));
            float base = mFbm2(p + warp * 0.85 + drift, 5);
            float billow = mRidge2(p * 2.35 - drift * 1.2 + warp * 0.42, 5);
            float raw = base * 0.62 + billow * 0.38;
            float cov = smoothstep(0.34, 0.64, raw);
            vec2 sunOfs = normalize(uSunDir.xz + vec2(1e-4)) * 0.22;
            float occ = mFbm2(p + sunOfs + warp * 0.72 + drift, 4) * 0.62 + billow * 0.38;
            float litEdge = clamp(0.16 + (raw - occ) * 4.4, 0.0, 1.0);
            float silver = pow(mu, 11.0) * smoothstep(0.15, 0.65, 1.0 - cov) * mix(0.22, 2.2, uDawn);
            // Rich layered cold slate-indigo storm bellies contrasting vivid peach-gold cloud breaks
            float sunProx = pow(mu, 5.8);
            vec3 belly = mix(uCloudSh * 0.62, uCloudSh * 1.35, billow * 0.6);
            vec3 crown = mix(uCloudLit * 0.65, uCloudLit * 1.45, litEdge);
            vec3 cCol = mix(belly, crown, litEdge * (0.12 + 0.88 * sunProx)) + uSunCol * silver * 0.62;
            float hFade = smoothstep(0.010, 0.082, d.y) * exp(-dist * 0.0010);
            sky = mix(sky, cCol, clamp(cov * hFade * 0.96, 0.0, 0.97));
          }

          // Subtle stars persisting high near zenith during pre-dawn opening
          if (uDawn < 0.75 && rd.y > 0.16) {
            vec2 sp = floor(rd.xz / max(rd.y, 0.1) * 145.0);
            float st = smoothstep(0.9968, 0.9998, mHash21(sp));
            sky += vec3(0.75, 0.84, 1.0) * st * (1.0 - smoothstep(0.0, 0.75, uDawn)) * smoothstep(0.16, 0.48, rd.y) * 0.9;
          }

          // Preserve horizon Mie scatter continuously right across rd.y = 0 so distant water meets sky with zero band
          if (rd.y < -0.025) {
            sky = mix(sky, uHoriz * 0.65, clamp((-rd.y - 0.025) * 14.0, 0.0, 1.0));
          }
          o = vec4(max(sky, vec3(0.0)), 1.0);
        }`,
      {
        uFw: new THREE.Vector3(0, 0, -1),
        uRt: new THREE.Vector3(1, 0, 0),
        uUp: new THREE.Vector3(0, 1, 0),
        uSunDir: new THREE.Vector3(0.05, 0.14, -0.99),
        uZenith: new THREE.Color(0x0c1424),
        uHoriz: new THREE.Color(0xc47b47),
        uSunCol: new THREE.Color(0xffbe7a),
        uCloudLit: new THREE.Color(0xe8a876),
        uCloudSh: new THREE.Color(0x1f283b),
        uTan: Math.tan((37 * Math.PI) / 360),
        uAsp: 16 / 9,
        uDawn: 0,
      }
    );

    const basisFw = new THREE.Vector3();
    const basisRt = new THREE.Vector3();
    const basisUp = new THREE.Vector3();
    function renderSkyForCam(target, camera) {
      camera.matrixWorldInverse.extractBasis(basisRt, basisUp, basisFw);
      // Camera looks along -Z column of matrixWorld
      camera.getWorldDirection(basisFw);
      basisRt.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      basisUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      skyPass.u.uFw.value.copy(basisFw);
      skyPass.u.uRt.value.copy(basisRt);
      skyPass.u.uUp.value.copy(basisUp);
      skyPass.u.uTan.value = Math.tan(((camera.fov / Math.max(1e-4, camera.zoom)) * Math.PI) / 360);
      skyPass.u.uAsp.value = camera.aspect;
      skyPass.render(target);
    }

    const uUplift = { value: 0 };
    const uDawn = { value: 0 };

    // Submerge tall column crowns cleanly below y = 0 until their uplift wave starts (zero floating dark wafers in trans-01 / B0 15%!)
    const UPLIFT_SNIPPET = `
      float rise = clamp((uUplift - aInstA.w * 0.56) / 0.44, 0.0, 1.0);
      float er = rise * rise * (3.0 - 2.0 * rise);
      float hScale = mix(0.001, 1.0, er);
      pos.y = pos.y * hScale - (1.0 - smoothstep(0.0, 0.08, rise)) * 2.2;
    `;

    // 3,200+ interlocking chamfer-capped hexagonal basalt prisms using Cinema v2 `stage.material()`
    const colMat = stg.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vInst; out float vLocalY; out float vFlatTop;",
      extraFrag: GLSL_MATH,
      uniforms: { uUplift, uDawn },
      displace: `
        vInst = aInstA;
        vLocalY = position.y;
        vFlatTop = smoothstep(0.62, 0.96, normal.y);
        // Subtle organic cleaved crown tilt per basalt prism so caps catch varied sky reflections instead of flat clones
        float tiltX = (aInstA.y - 0.5) * 0.065;
        float tiltZ = (aInstA.z - 0.5) * 0.065;
        pos.y += (pos.x * tiltX + pos.z * tiltZ) * smoothstep(0.92, 1.0, position.y);
        ${UPLIFT_SNIPPET}
      `,
      surface: `
        float camDist = length(uCamPos - vWorld);
        float tri = mTriplanarFbm(vWorld, vNormal, 0.28);
        vec2 vor = mVoronoi(vWorld.xz * 0.65 + vInst.xy * 11.0);
        // Razor-thin recessed dark volcanic cooling-joint hairline fractures (never wide pale-tan painted stripes)
        float jointFreq = 0.44 + vInst.y * 0.24;
        float jointPhase = vWorld.y * jointFreq + vInst.z * 7.3 + (tri - 0.5) * 0.26;
        float jointDist = abs(fract(jointPhase) - 0.5);
        float jointFw = max(fwidth(jointPhase), 0.006);
        float jointLine = 1.0 - smoothstep(0.005, 0.005 + jointFw * 1.15, jointDist);
        float strataShade = 0.80 + 0.20 * mHash21(vec2(floor(jointPhase), floor(vInst.x * 97.0)));
        // Pure albedo-channel granular porous basalt texture (adds crisp stone tactility with zero specular shimmer!)
        float grainMed = mTriplanarFbm(vWorld, vNormal, 1.65);
        float grainFine = mNoise3(vWorld * 8.2) * 0.6 + mNoise3(vWorld * 18.5) * 0.4;
        float grainFade = smoothstep(82.0, 10.0, camDist);
        float mineral = mix(1.0, 0.72 + grainMed * 0.34 + (grainFine - 0.5) * 0.26, grainFade);

        // Cool Icelandic obsidian-slate volcanic basalt balancing warm peach-gold dawn rims
        vec3 baseDark = vec3(0.011, 0.018, 0.032);
        vec3 baseMid  = vec3(0.036, 0.050, 0.074);
        vec3 capDust  = vec3(0.076, 0.088, 0.108);
        vec3 alb = mix(baseDark, baseMid, vInst.x * 0.66 + tri * 0.34) * strataShade * mineral;
        alb *= 1.0 - jointLine * 0.82;
        alb *= 0.80 + smoothstep(0.0, 0.20, vor.y) * 0.20;
        alb = mix(alb, capDust * mineral, vFlatTop * (0.28 + 0.32 * tri));

        // Glossy darkened wet wave-wash zone + delicate translucent sea-foam tide line at column waterline
        float wet = 1.0 - smoothstep(0.0, 2.4 + vInst.z * 0.85, vWorld.y);
        alb *= mix(1.0, 0.22, wet);
        float foamNoise = mFbm2(vWorld.xz * 2.1 + vec2(uTime * 0.16, -uTime * 0.22), 3);
        float foamBand = (1.0 - smoothstep(0.0, 0.24 + foamNoise * 0.22, vWorld.y)) * smoothstep(0.30, 0.70, foamNoise) * smoothstep(80.0, 10.0, camDist);
        alb = mix(alb, vec3(0.56, 0.64, 0.74), foamBand * 0.82);

        float chamferMask = smoothstep(0.954, 0.986, vLocalY) * (1.0 - vFlatTop);
        // Toksvig-inspired screen-space curvature roughness filtering kills sub-pixel dashed chamfer & face specular aliasing
        vec3 dNdx = dFdx(vNormal);
        vec3 dNdy = dFdy(vNormal);
        float curvVar = clamp(sqrt(dot(dNdx, dNdx) + dot(dNdy, dNdy)) * 1.9, 0.0, 0.62);
        float distRough = clamp(camDist * 0.0068, 0.0, 0.42);
        float rough = mix(0.66 + (1.0 - tri) * 0.22, 0.24, wet);
        rough = mix(rough, 0.42, chamferMask);
        rough = max(rough, max(0.38, 0.32 + curvVar + distRough));

        // Smooth filtered warm rose-copper rim glint strictly along upper backlit crowns (never noisy vertical streaks)
        vec3 viewD = normalize(uCamPos - vWorld);
        float upMask = smoothstep(1.2, 6.5, vWorld.y) * smoothstep(0.45, 0.96, vLocalY);
        float fresRim = pow(1.0 - max(dot(normalize(vNormal), viewD), 0.0), 3.4);
        float sunFace = pow(clamp(dot(normalize(vec3(vNormal.x, vNormal.y * 0.8, vNormal.z)), uSunDir), 0.0, 1.0), 2.4);
        float edgeHot = (chamferMask * 0.75 + fresRim * 0.38) * upMask * sunFace * smoothstep(0.18, 0.95, uDawn) * (1.0 - curvVar * 0.55);

        // Gentle distance-faded normal relief prevents vertically stretched micro-speckle flecks on dark basalt faces
        float nStrength = mix(0.046, 0.010, wet) * smoothstep(68.0, 14.0, camDist);
        s.albedo = alb;
        s.roughness = clamp(rough, 0.24, 0.95);
        s.metallic = mix(0.04, 0.14, wet * 0.5 + chamferMask * 0.6);
        s.normal = mPerturbNormal3(vWorld, vNormal, 1.12, nStrength);
        s.emissive = vec3(1.18, 0.60, 0.28) * edgeHot * 0.82;
        float crownAo = mix(0.22, 1.0, smoothstep(0.0, 3.6, vWorld.y));
        s.ao = crownAo * (1.0 - jointLine * 0.38);
      `,
    });

    // Exact displacement-matched depth material so cast PCF shadows rise cleanly with the cliffs
    const colDepthMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uUplift },
      vertexShader: `precision highp float;
        in vec3 position;
        in mat4 instanceMatrix;
        in vec4 aInstA;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uUplift;
        void main() {
          vec3 pos = position;
          ${UPLIFT_SNIPPET}
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
        }`,
      fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`,
    });

    const hexGeo = buildBeveledHexColumn();
    const rng = seededRandom(2027);
    const R = 0.86;
    const stepX = R * Math.sqrt(3);
    const stepZ = R * 1.5;
    const placements = [];
    for (let row = 0; row < 88; row++) {
      const z = 18.5 - row * stepZ;
      const xOff = (row & 1) * stepX * 0.5;
      for (let col = -38; col <= 38; col++) {
        const x = col * stepX + xOff;
        if (Math.abs(x) > 17 + Math.max(0, 22 - z) * 0.58) continue;
        const h = calderaHeight(x, z);
        if (h <= 0.12) continue;
        const jitterH = Math.max(0.24, h + (rng() - 0.5) * 2.15);
        const radScale = R * (0.982 + rng() * 0.034);
        const distWave = clamp((24 - z) / 104, 0, 1);
        const sideWave = clamp(Math.abs(x) / 46, 0, 1);
        const order = clamp(distWave * 0.58 + (1 - sideWave) * 0.16 + rng() * 0.28, 0, 1);
        placements.push([x, jitterH, z, radScale, rng(), rng(), rng(), order]);
      }
    }

    const columns = createInstancedField(
      hexGeo,
      colMat,
      placements.length,
      (i, c, api) => {
        const [x, h, z, rs, r0, r1, r2, order] = placements[i];
        api.pos(x, 0, z).scale(rs, h, rs).attr("aInstA", c, r0, r1, r2, order);
      },
      { extraAttrs: { aInstA: 4 } }
    );
    columns.userData.customDepth = true;
    hexGeo.dispose();
    stg.add(columns);

    // Distant caldera mountain horizon ring with genuine alpine ridge relief, glacial striations & base mist
    const rangeGeo = buildDistantRange();
    const rangeMat = stg.material({
      extraFrag: GLSL_MATH,
      surface: `
        float rMacro = mRidge2(vWorld.xz * 0.055 + vec2(1.4, -2.1), 5);
        float rFine = mTriplanarFbm(vWorld, vNormal, 0.18);
        vec3 nRock = mPerturbNormal3(vWorld, vNormal, 0.14, 0.42);
        float slope = clamp(1.0 - nRock.y, 0.0, 1.0);
        float snowLine = smoothstep(7.5, 19.5, vWorld.y + rMacro * 5.5) * smoothstep(0.72, 0.28, slope);
        float moonSide = clamp(dot(nRock, normalize(vec3(-0.72, 0.45, -0.52))), 0.0, 1.0);
        vec3 darkSlate = vec3(0.022, 0.036, 0.064);
        vec3 litGranite = vec3(0.088, 0.122, 0.178);
        vec3 rimeSnow = vec3(0.24, 0.29, 0.38);
        vec3 col = mix(darkSlate, litGranite, rMacro * 0.55 + moonSide * 0.45) * (0.80 + rFine * 0.35);
        col = mix(col, rimeSnow, snowLine * 0.55);
        float baseMist = 1.0 - smoothstep(-0.5, 8.5, vWorld.y);
        s.albedo = col;
        s.normal = nRock;
        s.roughness = 0.92;
        s.metallic = 0.0;
        s.emissive = uFogCol * baseMist * 0.28;
        s.ao = smoothstep(-1.0, 11.0, vWorld.y) * 0.55 + 0.45;
      `,
    });
    const rangeMesh = new THREE.Mesh(rangeGeo, rangeMat);
    rangeMesh.userData.noShadow = true;
    stg.add(rangeMesh);

    // Distant flock of 20 minimal bird silhouettes drifting through the sunlit canyon gap for monumental scale
    const birdGeo = new THREE.BufferGeometry();
    birdGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(
        new Float32Array([
          0, 0, 0.14, -0.46, 0.08, -0.10, 0, 0, -0.14,
          0, 0, 0.14, 0, 0, -0.14, 0.46, 0.08, -0.10,
        ]),
        3
      )
    );
    const birdMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { uTime: stg.sharedUniforms.uTime, uDawn },
      vertexShader: `precision highp float;
        in vec3 position;
        in mat4 instanceMatrix;
        in vec4 aInstA;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        uniform float uTime;
        void main() {
          vec3 p = position;
          float flap = sin(uTime * (5.2 + aInstA.y * 2.6) + aInstA.x * 6.283) * 0.24;
          p.y += abs(p.x) * flap;
          vec3 drift = vec3(sin(uTime * 0.22 + aInstA.x * 6.0) * 3.2, cos(uTime * 0.35 + aInstA.z * 5.0) * 0.55, uTime * 0.65);
          vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
          wp.xyz += drift;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `precision highp float;
        uniform float uDawn;
        out vec4 o;
        void main() {
          o = vec4(mix(vec3(0.05, 0.06, 0.09), vec3(0.16, 0.11, 0.08), uDawn), 1.0);
        }`,
    });
    const birds = createInstancedField(
      birdGeo,
      birdMat,
      20,
      (i, c, api) => {
        const bx = (rng() - 0.5) * 14 - 0.6;
        const by = 8.4 + rng() * 5.2;
        const bz = -34 - rng() * 24;
        const sc = 0.45 + rng() * 0.38;
        api.pos(bx, by, bz).scale(sc).attr("aInstA", c, rng(), rng(), rng(), 1);
      },
      { extraAttrs: { aInstA: 4 }, castShadow: false, receiveShadow: false }
    );
    birds.userData.noShadow = true;
    birdGeo.dispose();
    stg.add(birds);

    // Real planar mirror caldera sea extending all the way to the optical horizon (no dark gap band!)
    const refl = stg.reflection({ planeY: 0, scale: 0.5 });
    const waterGeo = new THREE.PlaneGeometry(760, 760, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(0, 0, -340);
    const waterMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uCamPos: stg.sharedUniforms.uCamPos,
        uSunDir: stg.sharedUniforms.uSunDir,
        uSunCol: stg.sharedUniforms.uSunCol,
        uFogCol: stg.sharedUniforms.uFogCol,
        uFogDensity: stg.sharedUniforms.uFogDensity,
        uShadowMap: stg.sharedUniforms.uShadowMap,
        uShadowMatrix: stg.sharedUniforms.uShadowMatrix,
        uTime: stg.sharedUniforms.uTime,
        uDawn,
      },
      vertexShader: `precision highp float;
        in vec3 position;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix, uReflMatrix, uShadowMatrix;
        out vec3 vWorld;
        out vec4 vReflCoord, vShadowCoord;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vReflCoord = uReflMatrix * wp;
          vShadowCoord = uShadowMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `precision highp float;
        precision highp sampler2D;
        in vec3 vWorld;
        in vec4 vReflCoord, vShadowCoord;
        uniform sampler2D uReflMap, uShadowMap;
        uniform vec3 uCamPos, uSunDir, uSunCol, uFogCol;
        uniform float uFogDensity, uTime, uDawn;
        out vec4 o;
        ${GLSL_MATH}
        vec2 waveSlope(vec2 p, float t) {
          vec2 g = vec2(0.0);
          vec2 dirs[6];
          dirs[0] = vec2(0.22, 0.975);
          dirs[1] = vec2(-0.38, 0.925);
          dirs[2] = vec2(0.64, 0.768);
          dirs[3] = vec2(-0.71, 0.704);
          dirs[4] = vec2(0.14, -0.99);
          dirs[5] = vec2(-0.52, -0.854);
          float freqs[6];
          freqs[0] = 0.72; freqs[1] = 1.48; freqs[2] = 2.95;
          freqs[3] = 5.6;  freqs[4] = 10.8; freqs[5] = 19.5;
          float amps[6];
          amps[0] = 0.011; amps[1] = 0.009; amps[2] = 0.007;
          amps[3] = 0.0052; amps[4] = 0.0036; amps[5] = 0.0022;
          float speeds[6];
          speeds[0] = 0.75; speeds[1] = 1.12; speeds[2] = 1.55;
          speeds[3] = 2.05; speeds[4] = 2.55; speeds[5] = 3.1;
          for (int i = 0; i < 6; i++) {
            float ph = dot(p, dirs[i]) * freqs[i] + t * speeds[i];
            g += dirs[i] * cos(ph) * amps[i] * freqs[i];
          }
          // Fine animated capillary wind ripple breakup for glittering specular trail
          float e = 0.09;
          vec2 q = p * 1.15 + vec2(0.0, t * 0.24);
          float n0 = mNoise2(q) * 0.65 + mNoise2(q * 3.1 - t * 0.42) * 0.35;
          float nx = mNoise2(q + vec2(e, 0.0)) * 0.65 + mNoise2((q + vec2(e, 0.0)) * 3.1 - t * 0.42) * 0.35;
          float nz = mNoise2(q + vec2(0.0, e)) * 0.65 + mNoise2((q + vec2(0.0, e)) * 3.1 - t * 0.42) * 0.35;
          g += vec2(nx - n0, nz - n0) / e * 0.026;
          return g;
        }
        void main() {
          vec3 toFrag = vWorld - uCamPos;
          float dist = length(toFrag);
          vec3 rd = toFrag / max(dist, 1e-4);
          vec3 V = -rd;
          vec3 L = normalize(uSunDir);

          // Distance-filtered ocean swells & capillary ripples (zero horizon salt-and-pepper stipple moire!)
          float nearFade = smoothstep(108.0, 10.0, dist);
          float capFade = smoothstep(54.0, 8.0, dist);
          vec2 sl = waveSlope(vWorld.xz * 0.96, uTime) * mix(0.075, 0.68, nearFade * nearFade);
          vec2 cap = vec2(
            mNoise2(vWorld.xz * 3.2 + vec2(uTime * 0.35, -uTime * 0.62)) - 0.5,
            mNoise2(vWorld.xz * 4.4 - vec2(uTime * 0.45, uTime * 0.70)) - 0.5
          ) * 0.075 * capFade;
          sl += cap;
          vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));

          // Preserve unmistakable crisp dark vertical mirror reflections of flanking basalt cliffs inside the fjord
          vec2 rUv = vReflCoord.xy / max(vReflCoord.w, 1e-4);
          rUv += vec2(sl.x * 0.055, sl.y * 0.14) * mix(0.15, 0.85, nearFade);
          vec3 reflCol = texture(uReflMap, clamp(rUv, vec2(0.002), vec2(0.998))).rgb;

          float ndv = max(dot(N, V), 0.008);
          float fresnel = 0.16 + 0.84 * pow(1.0 - ndv, 3.2);
          // Rich deep Nordic obsidian-teal fjord trough tone contrasting blazing warm amber solar track
          vec3 deepWater = mix(vec3(0.004, 0.011, 0.024), vec3(0.005, 0.020, 0.030), uDawn);

          // Soft 8-tap jittered PCF shadow darkening reflections naturally underneath cliff overhangs
          vec3 sp = vShadowCoord.xyz / max(vShadowCoord.w, 1e-5) * 0.5 + 0.5;
          float sh = 1.0;
          if (sp.x > 0.004 && sp.x < 0.996 && sp.y > 0.004 && sp.y < 0.996 && sp.z < 0.999) {
            vec2 tx = 3.8 / vec2(textureSize(uShadowMap, 0));
            float rot = mIgn(gl_FragCoord.xy) * 6.2831853;
            float acc = 0.0;
            for (int k = 0; k < 8; k++) {
              float a = float(k) * 2.39996323 + rot;
              float r = sqrt((float(k) + 0.5) / 8.0);
              float d = texture(uShadowMap, sp.xy + vec2(cos(a), sin(a)) * r * tx).r;
              acc += sp.z - 0.0009 <= d ? 1.0 : 0.0;
            }
            sh = mix(0.18, 1.0, acc / 8.0);
          }

          // Filtered oceanic solar sparkle track down the calm dark mirror channel
          vec3 H = normalize(L + V);
          float ndh = max(dot(N, H), 0.0);
          float expSharp = mix(220.0, 920.0, nearFade);
          float diamond = pow(ndh, expSharp) * mix(2.4, 24.0, nearFade);
          float glint = pow(ndh, 110.0) * 1.45;
          vec3 glitter = uSunCol * (diamond + glint) * sh * mix(0.28, 1.25, uDawn);

          vec3 col = mix(deepWater, reflCol * 0.88, fresnel) + glitter;
          float fogAmt = clamp(1.0 - exp(-pow(dist * uFogDensity, 1.32)), 0.0, 0.86);
          float mu = max(dot(rd, L), 0.0);
          vec3 fCol = mix(uFogCol, uSunCol * 0.45, pow(mu, 12.0) * 0.42);
          col = mix(col, fCol, fogAmt);
          o = vec4(max(col, vec3(0.0)), 1.0);
        }`,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.userData.noShadow = true;
    stg.add(water);

    // Half-res depth-occluded volumetric crepuscular sun shafts composited right inside linear HDR prePost
    const shaftRt = ctx.gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    const compRt = ctx.gfx.target({ type: THREE.HalfFloatType });
    const shaftPass = ctx.gfx.pass(
      GLSL_MATH +
        `
        uniform sampler2D tDepth;
        uniform vec2 uSunUv;
        uniform vec3 uShaftCol;
        uniform float uStrength;
        void main() {
          vec2 delta = (vUv - uSunUv) * (0.92 / 24.0);
          vec2 uv = vUv - delta * mIgn(gl_FragCoord.xy);
          float accum = 0.0;
          float decay = 1.0;
          for (int i = 0; i < 24; i++) {
            uv -= delta;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
            float isSky = step(0.9975, texture(tDepth, uv).r);
            accum += isSky * decay;
            decay *= 0.925;
          }
          float asp = uRes.x / max(uRes.y, 1.0);
          float dist = length((vUv - uSunUv) * vec2(asp, 1.0));
          float radial = exp(-dist * 2.55);
          float val = (accum / 24.0) * radial * uStrength;
          o = vec4(uShaftCol * val, 1.0);
        }`,
      { tDepth: null, uSunUv: new THREE.Vector2(0.52, 0.44), uShaftCol: new THREE.Color(0xffb46e), uStrength: 0 }
    );
    const compPass = ctx.gfx.pass(
      `
      uniform sampler2D tScene, tShaft;
      void main() {
        vec4 s = texture(tScene, vUv);
        vec3 g = texture(tShaft, vUv).rgb;
        o = vec4(s.rgb + g, s.a);
      }`,
      { tScene: null, tShaft: null }
    );

    const ov = ctx.overlay();
    const headline = ctx.text("Weight turns\ndust to stone.", {
      x: 108,
      y: 98,
      size: 72,
      font: "display",
      color: "#f8f5ef",
      align: "left",
      valign: "top",
      leading: 1.06,
      tracking: -0.02,
      shadow: "0 6px 32px rgba(4, 9, 22, 0.78)",
    });
    ov.add(headline);

    const zenPre = new THREE.Color(0x030712);
    const zenDay = new THREE.Color(0x061024);
    const horPre = new THREE.Color(0x1b2d4f);
    const horDay = new THREE.Color(0xde7c42);
    const sunPre = new THREE.Color(0x84a8e0);
    const sunDay = new THREE.Color(0xffbe74);
    const clLitPre = new THREE.Color(0x3a4f73);
    const clLitDay = new THREE.Color(0xf08b56);
    const clShPre = new THREE.Color(0x070d1b);
    const clShDay = new THREE.Color(0x0c1528);
    const skyAmbPre = new THREE.Color(0x10203a);
    const skyAmbDay = new THREE.Color(0x2f5a96);
    const gndAmbPre = new THREE.Color(0x050912);
    const gndAmbDay = new THREE.Color(0x0b162a);
    const fogPre = new THREE.Color(0x0d172a);
    const fogDay = new THREE.Color(0x111e33);
    const sunWorld = new THREE.Vector3();
    const sunProj = new THREE.Vector3();

    return {
      update(s) {
        const pRise = clamp(cue(s, 0, 0.0, 3.05, ease.inOut3) * 0.72 + cue(s, 1, 0.0, 2.4, ease.out3) * 0.28, 0, 1);
        const pDawn = clamp(cue(s, 0, 0.35, 2.75, ease.inOut3) * 0.34 + cue(s, 1, 0.0, 2.95, ease.out3) * 0.66, 0, 1);
        const pGlide = cue(s, 0, 0.0, 3.1, ease.out2) * 0.44 + cue(s, 1, 0.0, 3.4, ease.out2) * 0.56;
        const pOut = s.exit || 0;

        uUplift.value = pRise;
        uDawn.value = pDawn;

        const sunDir = [lerp(0.05, 0.016, pDawn), lerp(0.022, 0.094, pDawn), -0.99];
        const sunCol = sunPre.clone().lerp(sunDay, pDawn);
        const horCol = horPre.clone().lerp(horDay, pDawn);
        stg.setLight({
          dir: sunDir,
          color: sunCol,
          intensity: lerp(1.35, 3.75, pDawn),
          sky: skyAmbPre.clone().lerp(skyAmbDay, pDawn),
          ground: gndAmbPre.clone().lerp(gndAmbDay, pDawn),
          rim: sunCol,
          fogColor: fogPre.clone().lerp(fogDay, pDawn),
          fogDensity: lerp(0.0048, 0.0028, pDawn),
        });

        skyPass.u.uTime.value = s.t;
        skyPass.u.uDawn.value = pDawn;
        skyPass.u.uSunDir.value.copy(stg.sharedUniforms.uSunDir.value);
        skyPass.u.uZenith.value.copy(zenPre).lerp(zenDay, pDawn);
        skyPass.u.uHoriz.value.copy(horCol);
        skyPass.u.uSunCol.value.copy(sunCol).multiplyScalar(lerp(1.05, 1.95, pDawn));
        skyPass.u.uCloudLit.value.copy(clLitPre).lerp(clLitDay, pDawn);
        skyPass.u.uCloudSh.value.copy(clShPre).lerp(clShDay, pDawn);

        // Sweeping forward aerial glide into the monumental basalt fjord with generous upper-left storm sky
        const camZ = lerp(23.5, 10.6, pGlide) - pOut * 6.0;
        const camY = lerp(2.2, 6.35, pGlide) + Math.sin(s.t * 0.42) * 0.05;
        const camX = lerp(-2.4, -0.75, pGlide) + Math.cos(s.t * 0.28) * 0.07;
        stg.look({
          x: camX,
          y: camY,
          z: camZ,
          target: [lerp(0.6, 0.25, pGlide), lerp(1.8, 6.8, pGlide), -38],
        });

        sunWorld.copy(stg.cam.position).addScaledVector(stg.sharedUniforms.uSunDir.value, 140);
        sunProj.copy(sunWorld).project(stg.cam);
        shaftPass.u.uSunUv.value.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
        shaftPass.u.uShaftCol.value.copy(sunCol);
        shaftPass.u.uStrength.value = lerp(0.02, 0.16, pDawn);

        const qTitle = cue(s, 1, 0.16, 1.25, ease.out3);
        headline.show(qTitle, {
          by: "line",
          stagger: 0.22,
          q: clamp(pOut * 4.2, 0, 1),
          style(g, gOut, { ei, eo, tin }) {
            gOut.dy = (1 - ei) * 28 - eo * 18;
            gOut.blur = (1 - ei) * 6;
            gOut.alpha = clamp(tin * 1.85, 0, 1) * (1 - eo);
          },
        });
      },

      render(out, s) {
        const drawColumnsDepth = (targetRt, depthCam) => {
          const prevMat = columns.material;
          columns.visible = true;
          columns.material = colDepthMat;
          try {
            ctx.gfx.draw(columns, depthCam, targetRt, { clear: false, clearDepth: false });
          } finally {
            columns.material = prevMat;
          }
        };

        columns.userData.noShadow = true;
        stg.updateShadow({ onCustomDepth: drawColumnsDepth });
        columns.userData.noShadow = false;

        // Hide water during planar reflection AND draw displacement-matched columns into mirror camera
        refl.render([water], renderSkyForCam);

        stg.render(out, s, {
          forceDepth: true,
          onCustomDepth: drawColumnsDepth,
          bgPass: { render: (target) => renderSkyForCam(target, stg.cam) },
          prePost(colorRt, depthTex) {
            if (!depthTex || shaftPass.u.uStrength.value <= 0.01) return colorRt;
            shaftPass.u.tDepth.value = depthTex;
            shaftPass.render(shaftRt);
            compPass.u.tScene.value = colorRt.texture;
            compPass.u.tShaft.value = shaftRt.texture;
            compPass.render(compRt);
            return compRt;
          },
          post: {
            ao: 0.74,
            aoRadius: 2.1,
            aoBias: 0.08,
            exposure: lerp(0.96, 1.12, uDawn.value),
            bloom: lerp(0.14, 0.21, uDawn.value),
            threshold: 1.06,
            halation: lerp(0.06, 0.26, uDawn.value),
            tone: "agx",
            aa: "fxaa",
            contrast: 1.14,
            saturation: 1.10,
            vignette: 0.26,
            grain: 0.017,
            time: s.t,
          },
        });
        ov.render(out);
      },

      dispose() {
        stg.dispose();
        skyPass.dispose();
        colDepthMat.dispose();
        columns.geometry.dispose();
        rangeGeo.dispose();
        birds.geometry.dispose();
        birdMat.dispose();
        waterGeo.dispose();
        waterMat.dispose();
        ctx.gfx.free(shaftRt);
        ctx.gfx.free(compRt);
        shaftPass.dispose();
        compPass.dispose();
        headline.dispose();
      },
    };
  },
};
