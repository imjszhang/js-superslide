/**
 * Bespoke Physical Scene Transitions — Tacoma Narrows Bridge (1940)
 * Alternates genuine 3D depth partitioning and 100% opaque, depth-tested 3D curved physical surfaces
 * matching each editorial cut's material & spatial intent (depth -> surface -> depth -> surface):
 *
 * 1. "strait-depth-part"     (collapse -> myth):    Back-to-front linear depth cleavage parting Puget Sound sky
 *                                                   and distant ridges cleanly behind the twin 1940 steel towers.
 * 2. "leaf-turn-peel"        (myth -> mismatch):    Opaque isometric 3D curved Smyth-sewn archival cotton-rag page
 *                                                   with procedural blank rag verso and soft analytic gutter shadow.
 * 3. "axis-cut"              (mismatch -> flutter): Front-to-back 3D depth emergence of Scene 4's machined horizontal
 *                                                   8-ft solid H-girder and smoke-rake masts through the errata plate.
 * 4. "shutter-daylight-lift" (flutter -> redesign): Opaque 3D articulated sectional overhead wind-tunnel bay shutter
 *                                                   riding curved ceiling tracks above a soft feathered daylight shadow.
 */

import * as THREE from "three";
import {
  createDepthTransition,
  createCompositeTransition,
  GLSL_COLOR,
  GLSL_MATH,
  GLSL_OPTICS,
} from "superslide";

/**
 * 1. collapse -> myth: Far backlit strait sky & distant ridges open outward behind the surviving
 *    near suspension towers, recoiled parabolic cables, and sheared drooping deck stubs using
 *    Scene 1's pure opaque/displaced depthA buffer (transparent wind/spray excluded).
 */
export const straitDepthPart = createDepthTransition({
  dur: 1.50,
  linked: true,
  foley: {
    pad: "pink",
    filter: "bandpass",
    freq: [520, 260, 190],
    q: 0.9,
    gain: 0.18,
    hits: [{ sfx: "whoosh", at: 0.28, gain: 0.28 }],
  },
  field: `
    float depthField(vec2 uv) {
      // Scene 1 near=0.4, far=360: near water ~0.55..0.68, towers/cables/stubs/suspenders ~0.69..0.82, ridges ~0.85..0.95, sky = 1.00
      float zA = depthNormA(uv);
      // Calm, horizon-aligned upper-sky-to-ridge parting with only a faint parabolic lift at extreme margins (no oval sky bulge)
      float edgeLift = pow((uv.x - 0.50) * 2.0, 2.0);
      float skyCalm = clamp(smoothstep(0.99, 0.38, uv.y) * 0.88 + edgeLift * 0.12, 0.0, 1.0);
      // Separate sky, distant ridges, unified 1940 bridge silhouette (holding windward/leeward snapped center suspender ribs together past p=0.40), and near water
      float isNotSky = 1.0 - smoothstep(0.955, 0.992, zA);
      float isBridge = 1.0 - smoothstep(0.825, 0.858, zA);
      float isWater  = 1.0 - smoothstep(0.640, 0.688, zA);
      float skyVal    = skyCalm * 0.21;
      float ridgeVal  = mix(0.24, 0.41, 1.0 - smoothstep(0.840, 0.960, zA)) + skyCalm * 0.03;
      float bridgeVal = mix(0.54, 0.68, 1.0 - smoothstep(0.685, 0.828, zA)) + edgeLift * 0.025;
      float waterVal  = mix(0.70, 0.97, 1.0 - smoothstep(0.500, 0.675, zA)) + (1.0 - uv.y) * 0.03;
      float f = mix(skyVal, ridgeVal, isNotSky);
      f = mix(f, bridgeVal, isBridge);
      f = mix(f, waterVal, isWater);
      return clamp(f, 0.0, 1.0);
    }
  `,
  frag: `
    float dtLuma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }
    void main() {
      float s3 = p * p * (3.0 - 2.0 * p);
      float k = mix(p, s3, 0.45);
      float thresh = mix(-0.04, 1.04, k);
      vec2 px = 1.0 / max(uRes, vec2(1.0));
      // Gentle uniform forward drift keeps bilinear cross-edge sky bleed minimal along towers and thin suspender ribs
      vec2 uvA = clamp((vUv - 0.5) * mix(1.0, 0.982, k) + 0.5, vec2(0.0), vec2(1.0));

      float fCenter = depthField(uvA);
      float zCenter = depthNormA(uvA);
      float maskA = dtMaskAA(uvA, thresh, 0.80);
      vec3 colA = texture(tA, uvA).rgb;
      float colLum = dtLuma(colA);

      // Inspect dual-ring neighborhood to decontaminate & tighten bright backlit sky-matte cutout halos
      // without eroding away 1px snapped center suspender wires
      vec3 skySum = vec3(0.0);
      float skyW1 = 0.0;
      float skyW2 = 0.0;
      vec3 darkFgCol = colA;
      float minFgLum = 10.0;
      float fgSame1 = 0.0;
      float fgSame2 = 0.0;
      float hasNearFg = 0.0;

      for (int j = 0; j < 8; j++) {
        float ang = float(j) * 0.78539816;
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 u1 = clamp(uvA + dir * 1.05 * px, vec2(0.0), vec2(1.0));
        vec2 u2 = clamp(uvA + dir * 2.05 * px, vec2(0.0), vec2(1.0));

        float z1 = depthNormA(u1);
        float f1 = depthField(u1);
        vec3 c1 = texture(tA, u1).rgb;
        float l1 = dtLuma(c1);
        if (f1 < thresh && z1 > zCenter + 0.045) {
          skySum += c1 * 1.35;
          skyW1 += 1.0;
        } else if (f1 >= thresh && abs(z1 - zCenter) < 0.045) {
          fgSame1 += 1.0;
          if (l1 < minFgLum) {
            minFgLum = l1;
            darkFgCol = c1;
          }
        }
        if (z1 < 0.94) hasNearFg = 1.0;

        float z2 = depthNormA(u2);
        float f2 = depthField(u2);
        vec3 c2 = texture(tA, u2).rgb;
        float l2 = dtLuma(c2);
        if (f2 < thresh && z2 > zCenter + 0.045) {
          skySum += c2 * 0.65;
          skyW2 += 1.0;
        } else if (f2 >= thresh && abs(z2 - zCenter) < 0.045) {
          fgSame2 += 1.0;
          if (l2 < minFgLum) {
            minFgLum = l2;
            darkFgCol = c2;
          }
        }
        if (z2 < 0.94) hasNearFg = 1.0;
      }

      float skyWt = skyW1 * 1.35 + skyW2 * 0.65;
      if (maskA > 0.001 && skyWt > 0.01 && zCenter < 0.955) {
        vec3 skyRgb = skySum / skyWt;
        float skyLum = dtLuma(skyRgb);
        bool isThin = (fgSame1 <= 3.0 && fgSame2 <= 4.0);
        if (isThin) {
          // Preserve continuous 1px snapped suspender ribs while stripping bright backlit sky AA tint
          float skyGap = (skyLum - colLum) / max(skyLum, 0.22);
          float wireMask = smoothstep(0.07, 0.24, skyGap);
          float wireAlpha = clamp((skyLum - colLum) / max(skyLum - 0.12, 0.18), 0.26, 1.0);
          vec3 wireLo = vec3(0.035, 0.042, 0.052);
          vec3 wireClean = clamp((colA - skyRgb * (1.0 - wireAlpha)) / wireAlpha, wireLo, max(colA * 0.78, wireLo));
          float brightBg = smoothstep(0.05, 0.18, skyLum - 0.18);
          colA = mix(colA, wireClean, brightBg);
          maskA *= mix(1.0, wireMask, brightBg);
        } else {
          // Un-premultiply and tighten the outer sky-matte fringe against the darker interior steel/ridge sample
          float refLum = minFgLum < 5.0 ? minFgLum : min(colLum * 0.45, 0.18);
          float brightContrast = smoothstep(0.05, 0.18, skyLum - refLum);
          float alphaDecon = clamp((skyLum - colLum) / max(skyLum - refLum, 0.14), 0.0, 1.0);
          vec3 fgLo = vec3(0.025, 0.030, 0.038);
          vec3 unpremult = clamp((colA - skyRgb * (1.0 - alphaDecon)) / max(alphaDecon, 0.28), fgLo, max(darkFgCol, fgLo));
          float edge1 = smoothstep(0.0, 2.5, skyW1);
          float edge2 = smoothstep(0.0, 4.0, skyW2) * 0.68;
          float edgeAmt = max(edge1, edge2) * brightContrast;
          vec3 cleanEdge = mix(unpremult, darkFgCol, 0.62) * (1.0 - 0.12 * edge1 * brightContrast);
          colA = mix(colA, min(colA, cleanEdge), edgeAmt);
          float shrinkMask = mix(1.0, smoothstep(0.14, 0.78, alphaDecon), edge1 * brightContrast);
          maskA *= shrinkMask;
        }
      }

      // Soften the moving cleavage boundary strictly inside open cloudless sky for a serene horizon dissolve
      float skyFeather = 0.058 * smoothstep(0.0, 0.10, p) * (1.0 - smoothstep(0.90, 1.0, p));
      if (skyFeather > 0.0005 && hasNearFg < 0.5) {
        float isOpenSky = smoothstep(0.945, 0.978, zCenter);
        float maskSky = smoothstep(thresh - skyFeather, thresh + skyFeather, fCenter);
        maskA = mix(maskA, maskSky, isOpenSky);
      }

      float shadGate = smoothstep(0.10, 0.34, thresh);
      float shad = dtSoftShadow(uvA, thresh, normalize(vec2(-0.48, 0.88)), 22.0, 12.0) * shadGate;
      vec3 colB = texture(tB, vUv).rgb * (1.0 - shad * (1.0 - maskA) * 0.38);
      vec3 col = mix(colB, colA, maskA);
      o = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
});

/**
 * 2. myth -> mismatch: 100% opaque, hardware depth-tested, C1-continuous isometric 3D cylindrical
 *    archival cotton-rag page curl rolling right-to-left. Front side shows Scene 2 lit realistically
 *    with fold-valley overhang occlusion; reverse side is opaque textured warm cotton-rag paper
 *    with zero mirrored frame bleed or ghosted HUD text.
 */
function buildOpaqueLeafTurnPeel() {
  const fov = 36;
  const camZ = 1 / Math.tan((fov * Math.PI) / 360);
  const gridX = 112;
  const gridY = 48;

  const tr = createCompositeTransition({
    dur: 1.45,
    linked: true,
    foley: {
      pad: "pink",
      filter: "highpass",
      freq: [1100, 2200, 900],
      q: 0.7,
      gain: 0.14,
      hits: [{ sfx: "page", at: 0.18, gain: 0.48 }],
    },
    setup(ctx) {
      const rt3d = ctx.gfx.target({ depth: true });
      const geo = new THREE.PlaneGeometry(2, 2, gridX, gridY);
      const cam = new THREE.PerspectiveCamera(fov, ctx.gfx.aspect || 16 / 9, 0.1, 40);
      cam.position.set(0, 0, camZ);
      cam.lookAt(0, 0, 0);

      const bgShadowPass = ctx.gfx.pass(
        `
        uniform sampler2D tB;
        uniform float uAsp, uFoldPos, uRad, uArchSin, uTiltAng;
        void main() {
          vec2 pFlat = vec2((vUv.x * 2.0 - 1.0) * uAsp, vUv.y * 2.0 - 1.0);
          vec2 foldDir = vec2(cos(uTiltAng), sin(uTiltAng));
          float s = dot(pFlat, foldDir);
          // Smooth analytic rolling ambient + raking key drop shadow cast immediately right of the curling spine
          float crestS = uFoldPos + uRad * 0.72;
          float dRight = max(0.0, s - crestS);
          float contactSh = exp(-dRight / max(uRad * 0.18, 0.02)) * 0.34;
          float castSh = exp(-dRight / max(uRad * 0.92, 0.05)) * 0.24;
          float underSh = step(s, crestS) * 0.36;
          float shadow = clamp(max(underSh, contactSh + castSh) * uArchSin, 0.0, 0.50);
          vec3 colB = texture(tB, vUv).rgb * mix(vec3(1.0), vec3(0.76, 0.74, 0.71), shadow);
          o = vec4(clamp(colB, 0.0, 1.0), 1.0);
        }`,
        {
          tB: null,
          uAsp: ctx.gfx.aspect || 16 / 9,
          uFoldPos: 2.0,
          uRad: 0.28,
          uArchSin: 0.0,
          uTiltAng: 0.0,
        }
      );

      const uLeaf = {
        tA: { value: null },
        uP: { value: 0 },
        uAsp: { value: ctx.gfx.aspect || 16 / 9 },
        uFoldPos: { value: 2.0 },
        uRad: { value: 0.28 },
        uArchSin: { value: 0.0 },
        uTiltAng: { value: 0.0 },
        uLightDir: { value: new THREE.Vector3(-0.46, 0.58, 0.84).normalize() },
        uCamPos: { value: cam.position.clone() },
      };

      const leafMat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.DoubleSide,
        transparent: false,
        depthTest: true,
        depthWrite: true,
        uniforms: uLeaf,
        vertexShader: `precision highp float;
          in vec3 position;
          in vec2 uv;
          uniform mat4 modelViewMatrix, projectionMatrix;
          uniform float uAsp, uFoldPos, uRad, uTiltAng;
          out vec2 vUv;
          out vec3 vNormal;
          out vec3 vWorldPos;
          out float vOver;
          out float vTheta;

          void main() {
            const float PI = 3.14159265;
            const float LIFT_ANG = 0.032;
            const float MAX_THETA = PI - LIFT_ANG;
            vec2 foldDir = vec2(cos(uTiltAng), sin(uTiltAng));
            vec2 foldTan = vec2(-sin(uTiltAng), cos(uTiltAng));

            vec2 pFlat = vec2(position.x * uAsp, position.y);
            float s = dot(pFlat, foldDir);
            float t = dot(pFlat, foldTan);
            float over = s - uFoldPos;

            float sNew = s;
            float zNew = 0.0;
            vec3 nrm = vec3(0.0, 0.0, 1.0);
            float thetaOut = 0.0;

            if (over > 0.0) {
              float arcLen = MAX_THETA * uRad;
              if (over < arcLen) {
                float theta = over / uRad;
                sNew = uFoldPos + sin(theta) * uRad;
                zNew = (1.0 - cos(theta)) * uRad;
                nrm = vec3(-sin(theta) * foldDir, cos(theta));
                thetaOut = theta;
              } else {
                float tail = over - arcLen;
                sNew = uFoldPos + sin(MAX_THETA) * uRad - tail * cos(LIFT_ANG);
                zNew = (1.0 - cos(MAX_THETA)) * uRad + tail * sin(LIFT_ANG);
                nrm = vec3(-sin(MAX_THETA) * foldDir, cos(MAX_THETA));
                thetaOut = MAX_THETA;
              }
            }

            vec3 worldPos = vec3(foldDir * sNew + foldTan * t, zNew);
            vUv = uv;
            vNormal = normalize(nrm);
            vWorldPos = worldPos;
            vOver = over;
            vTheta = thetaOut;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
          }`,
        fragmentShader: `precision highp float;
          ${GLSL_COLOR}
          ${GLSL_MATH}
          ${GLSL_OPTICS}
          uniform sampler2D tA;
          uniform float uP, uRad, uArchSin;
          uniform vec3 uLightDir, uCamPos;
          in vec2 vUv;
          in vec3 vNormal;
          in vec3 vWorldPos;
          in float vOver;
          in float vTheta;
          out vec4 o;

          void main() {
            vec3 N = normalize(gl_FrontFacing ? vNormal : -vNormal);
            vec3 L = normalize(uLightDir);
            vec3 V = normalize(uCamPos - vWorldPos);
            vec3 H = normalize(L + V);

            if (gl_FrontFacing) {
              // Opaque Scene 2 recto face with natural darkening tucked inside the curling fold valley
              vec3 rawSrgb = texture(tA, clamp(vUv, 0.0, 1.0)).rgb;
              float valleyDist = max(0.0, -vOver);
              float valleyAO = (0.48 * exp(-valleyDist / max(uRad * 0.52, 0.04))
                              + 0.18 * exp(-valleyDist / max(uRad * 2.4, 0.12))) * uArchSin;
              float innerCurl = smoothstep(0.0, 1.57, vTheta) * 0.56;
              float darken = clamp(max(valleyAO, innerCurl), 0.0, 0.68);
              vec3 lit = rawSrgb * mix(vec3(1.0), vec3(0.72, 0.70, 0.67), darken);
              o = vec4(clamp(lit, 0.0, 1.0), 1.0);
              return;
            }

            // 100% opaque warm archival cotton-rag verso reverse (zero mirrored HUD bleed or triple exposure)
            float pulp = mFbm2(vUv * vec2(8.5, 5.8) + vec2(1.9, -0.7), 4) - 0.5;
            float laidH = mAnisoGrain(vUv * vec2(110.0, 72.0), vec2(14.0, 1.0), 0.18) - 0.5;
            float laidV = mAnisoGrain(vUv * vec2(110.0, 72.0), vec2(1.0, 14.0), 0.18) - 0.5;
            float tooth = mNoise2(vUv * vec2(420.0, 260.0)) - 0.5;
            vec3 ragSrgb = vec3(0.934, 0.900, 0.836) + pulp * 0.032 + (laidH + laidV) * 0.014 + tooth * 0.011;

            // Quiet blind-debossed monograph margin hairline echoing Scene 2's plate proportion
            float ed = min(min(vUv.x - 0.048, 0.952 - vUv.x), min(vUv.y - 0.068, 0.932 - vUv.y));
            float ruleOut = 1.0 - smoothstep(0.0008, 0.0022, abs(ed));
            float ruleIn = 1.0 - smoothstep(0.0006, 0.0018, abs(ed - 0.011));
            ragSrgb *= 1.0 - max(ruleOut * 0.11, ruleIn * 0.06);

            // Subtle warm aged deckle-edge bevel trimming the peeled right paper margin
            float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
            float deckle = 1.0 - smoothstep(0.0, 0.007, edgeDist);
            ragSrgb = mix(ragSrgb, vec3(0.72, 0.66, 0.57), deckle * 0.72);

            float wrap = clamp(dot(N, L) * 0.52 + 0.54, 0.36, 1.08);
            // Soft luminous cylindrical sheen riding strictly across the rolling curved spine crest
            float onCrest = smoothstep(3.08, 1.65, vTheta);
            float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.12 * onCrest;
            float rim = fresnelSchlick(max(dot(N, V), 0.0), 0.03) * 0.09 * onCrest;
            float backShade = 1.0 - 0.10 * smoothstep(2.6, 3.11, vTheta);
            vec3 lin = toLin(clamp(ragSrgb, 0.0, 1.0)) * wrap * backShade + vec3(1.0, 0.96, 0.89) * (spec + rim);
            o = vec4(clamp(toSrgb(lin), 0.0, 1.0), 1.0);
          }`,
      });

      const sceneLeaf = new THREE.Scene();
      sceneLeaf.add(new THREE.Mesh(geo, leafMat));
      return { ctx, rt3d, geo, cam, bgShadowPass, uLeaf, leafMat, sceneLeaf };
    },
    render(st, frame) {
      const { A, B, p, out } = frame;
      const gfx = st.ctx.gfx;
      if (p <= 0.0001) return gfx.copy(A, out);
      if (p >= 0.9999) return gfx.copy(B, out);

      const asp = gfx.aspect || 16 / 9;
      st.cam.aspect = asp;
      st.cam.updateProjectionMatrix();

      const s3 = p * p * (3.0 - 2.0 * p);
      const k = p + (s3 - p) * 0.42;
      const archSin = Math.sin(k * Math.PI);
      const tiltAng = 0.085 * archSin;
      const rad = 0.25 + 0.09 * archSin;
      const maxExtent = asp * Math.abs(Math.cos(tiltAng)) + Math.abs(Math.sin(tiltAng));
      const foldPos = maxExtent + 0.04 + (-maxExtent - rad * 1.48 - (maxExtent + 0.04)) * k;

      const bgU = st.bgShadowPass.u;
      bgU.tB.value = B.texture;
      bgU.uAsp.value = asp;
      bgU.uFoldPos.value = foldPos;
      bgU.uRad.value = rad;
      bgU.uArchSin.value = archSin;
      bgU.uTiltAng.value = tiltAng;
      st.bgShadowPass.render(st.rt3d);

      const u = st.uLeaf;
      u.tA.value = A.texture;
      u.uP.value = p;
      u.uAsp.value = asp;
      u.uFoldPos.value = foldPos;
      u.uRad.value = rad;
      u.uArchSin.value = archSin;
      u.uTiltAng.value = tiltAng;
      gfx.draw(st.sceneLeaf, st.cam, st.rt3d, { clear: false, clearDepth: true });
      gfx.copy(st.rt3d, out);
    },
    dispose(st) {
      st.ctx.gfx.free(st.rt3d);
      st.geo.dispose();
      st.bgShadowPass.dispose();
      st.leafMat.dispose();
    },
  });

  tr.kind = "surface";
  tr.linked = true;
  return tr;
}

export const leafTurnPeel = buildOpaqueLeafTurnPeel();

/**
 * 3. mismatch -> flutter: Genuine front-to-back 3D emergence using Scene 4's linear depthB buffer —
 *    the machined horizontal 1940 8-ft solid H-girder and upstream vertical smoke-rake masts break
 *    forward in sharp relief through the Swiss errata plate before the recessed dark bulkhead sweeps
 *    cleanly outward along a smooth radial aperture (no wall-rib flicker, edge sliver, or bright halo).
 */
export const axisCut = createDepthTransition({
  dur: 1.50,
  linked: true,
  foley: {
    pad: "brown",
    filter: "lowpass",
    freq: [160, 480, 220],
    q: 0.8,
    gain: 0.22,
    hits: [{ sfx: "sub", at: 0.34, gain: 0.38 }],
  },
  field: `
    float depthField(vec2 uv) {
      // Scene 4 near=0.25, far=64: floor/strip/H-girder front/rakes ~0.64..0.76, rear bulkhead/ribs/collimator ~0.77..0.79
      float zB = depthNormB(uv);
      float nearStage = smoothstep(0.625, 0.758, zB) * 0.54;
      float isRear = smoothstep(0.754, 0.774, zB);
      // Aspect-corrected 1:1 circular expansion centered concentrically on Scene 4's bronze diffuser aperture
      float asp = max(uAsp, 0.5);
      vec2 center = vec2(0.50, 0.51);
      vec2 d = vec2((uv.x - center.x) * asp, uv.y - center.y);
      float maxR = length(vec2(max(center.x, 1.0 - center.x) * asp, max(center.y, 1.0 - center.y)));
      float radial = clamp(length(d) / max(maxR, 0.5), 0.0, 1.0);
      float rearStage = 0.55 + radial * 0.43;
      float baseField = mix(nearStage, rearStage, isRear);
      // Apply subtle centerline pull exclusively to foreground structure so the rear-wall opening stays strictly 1:1 circular
      float axisPull = clamp(abs(uv.y - 0.50) * 0.14, 0.0, 0.10);
      return clamp(baseField + axisPull * (1.0 - isRear), 0.0, 1.0);
    }
  `,
  frag: `
    void main() {
      float s3 = p * p * (3.0 - 2.0 * p);
      float k = mix(p, s3, 0.48);
      float thresh = mix(-0.04, 1.04, k);
      vec2 px = 1.0 / max(uRes, vec2(1.0));

      float fCenter = depthField(vUv);
      float zCenter = depthNormB(vUv);
      float fw = max(fwidth(fCenter), 1e-4) * smoothstep(0.0, 0.05, p) * (1.0 - smoothstep(0.95, 1.0, p));

      // Tight supersampled cutoff keeps thin left smoke-rake emitter pins crisp without outer fringe bleed
      float maskRaw = dtMaskAA(vUv, thresh, 0.62);
      float maskA = smoothstep(0.22, 0.86, maskRaw);
      vec3 colB = texture(tB, vUv).rgb;

      if (zCenter < 0.765 && maskA < 0.99) {
        vec2 bgDir = vec2(0.0);
        float bgCount = 0.0;
        for (int j = 0; j < 8; j++) {
          float ang = float(j) * 0.78539816;
          vec2 dir = vec2(cos(ang), sin(ang));
          vec2 uN = clamp(vUv + dir * 1.05 * px, vec2(0.0), vec2(1.0));
          float zN = depthNormB(uN);
          float fN = depthField(uN);
          if (fN >= thresh && zN > zCenter + 0.015) {
            bgDir += dir;
            bgCount += 1.0;
          }
        }
        float dirLen = length(bgDir);
        if (bgCount > 0.5 && dirLen > 0.05) {
          // Pull boundary color inward along the foreground silhouette normal to remove MSAA edge fringe on emitter pins
          vec2 inUv = clamp(vUv - (bgDir / dirLen) * 1.15 * px, vec2(0.0), vec2(1.0));
          if (depthField(inUv) < thresh && abs(depthNormB(inUv) - zCenter) < 0.016) {
            float pullAmt = smoothstep(0.0, 3.0, bgCount) * 0.82;
            colB = mix(colB, texture(tB, inUv).rgb, pullAmt);
          } else if (bgCount >= 7.0) {
            maskA = max(maskA, 0.78);
          }
        }
      } else if (zCenter >= 0.772 && fw > 0.0) {
        // Pure analytic anti-aliasing on the unobstructed 1:1 circular rear-wall iris
        float zL = depthNormB(clamp(vUv - vec2(1.5 * px.x, 0.0), vec2(0.0), vec2(1.0)));
        float zR = depthNormB(clamp(vUv + vec2(1.5 * px.x, 0.0), vec2(0.0), vec2(1.0)));
        float zD = depthNormB(clamp(vUv - vec2(0.0, 1.5 * px.y), vec2(0.0), vec2(1.0)));
        float zU = depthNormB(clamp(vUv + vec2(0.0, 1.5 * px.y), vec2(0.0), vec2(1.0)));
        if (min(min(zL, zR), min(zD, zU)) >= 0.772) {
          maskA = smoothstep(thresh - fw * 0.95, thresh + fw * 0.95, fCenter);
        }
      }

      // Cast restrained directional shadow from the emerging 3D steel girder directly onto the warm errata paper
      float shadOnA = (1.0 - dtSoftShadow(vUv, thresh, normalize(vec2(0.38, -0.84)), 20.0, 12.0)) * maskA;
      vec2 uvA = clamp((vUv - 0.5) * mix(1.0, 1.032, k) + 0.5, vec2(0.0), vec2(1.0));
      vec3 colA = texture(tA, uvA).rgb * (1.0 - shadOnA * 0.26);
      vec3 col = mix(colB, colA, maskA);
      o = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
});

/**
 * 4. flutter -> redesign: 100% opaque 3D articulated sectional overhead wind-tunnel bay shutter lifting
 *    smoothly along curved upper ceiling tracks into the header drum, trimmed with a machined brushed
 *    gunmetal-and-bronze bottom girder seal bar and a soft exponential daylight shadow gradient cast
 *    onto Scene 5's sunlit architectural pavilion beneath (zero translucent trapezoid card or hard strip).
 */
function buildOpaqueShutterLift() {
  const fov = 36;
  const camZ = 1 / Math.tan((fov * Math.PI) / 360);
  const gridX = 24;
  const gridY = 112;
  const thetaT = Math.acos(1.0 - 0.20 / 0.46); // Exact angle where arc enters recessed soffit slot at z = -0.20
  const sinT = Math.sin(thetaT);
  const maxLift = 1.0 + (0.925 - 0.46 * sinT) + 0.46 * thetaT + 0.02;

  const tr = createCompositeTransition({
    dur: 1.55,
    linked: true,
    foley: {
      pad: "pink",
      filter: "bandpass",
      freq: [220, 980, 1450],
      q: 0.65,
      gain: 0.18,
      hits: [
        { sfx: "whoosh", at: 0.26, gain: 0.32 },
        { sfx: "chime", at: 0.78, gain: 0.24 },
      ],
    },
    setup(ctx) {
      const initAsp = ctx.gfx.aspect || 16 / 9;
      const rt3d = ctx.gfx.target({ depth: true });
      const geo = new THREE.PlaneGeometry(2, 2, gridX, gridY);
      const soffitGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
      const cheekGeo = new THREE.PlaneGeometry(1, 1, 1, 28);
      const cam = new THREE.PerspectiveCamera(fov, initAsp, 0.1, 40);
      cam.position.set(0, 0, camZ);
      cam.lookAt(0, 0, 0);

      const bgDayPass = ctx.gfx.pass(
        `
        uniform sampler2D tB;
        uniform float uYBarNdc, uYThroatNdc, uShadowVis;
        void main() {
          float worldY = vUv.y * 2.0 - 1.0;
          // Seal the pocket behind the recessed soffit throat so zero bright background pixel can leak above the curve
          if (worldY > uYThroatNdc + 0.001) {
            o = vec4(0.012, 0.015, 0.020, 1.0);
            return;
          }
          float dBelow = max(0.0, uYBarNdc - worldY);
          // Restrained soft daylight penumbra opening straight into Scene 5's sunlit chamber underneath
          float tightAO = exp(-dBelow / 0.026) * 0.20;
          float softPen = exp(-dBelow / 0.145) * 0.14;
          float shadow = clamp((tightAO + softPen) * uShadowVis, 0.0, 0.30);
          vec3 colB = texture(tB, vUv).rgb * mix(vec3(1.0), vec3(0.76, 0.78, 0.82), shadow);
          o = vec4(clamp(colB, 0.0, 1.0), 1.0);
        }`,
        {
          tB: null,
          uYBarNdc: -1.02,
          uYThroatNdc: 1.05,
          uShadowVis: 0.0,
        }
      );

      const uShared = {
        uAsp: { value: initAsp },
        uLift: { value: 0.0 },
        uYBar: { value: -1.0 },
        uYCurve: { value: 1.02 },
        uRad: { value: 0.0 },
        uThetaT: { value: thetaT },
        uArcLenT: { value: 0.0 },
        uYFasciaBot: { value: 1.02 },
        uThroatZ: { value: 0.0 },
        uCurveVis: { value: 0.0 },
        uBeamVis: { value: 0.0 },
      };

      const shutMat = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        side: THREE.FrontSide,
        transparent: false,
        depthTest: true,
        depthWrite: true,
        uniforms: {
          tA: { value: null },
          ...uShared,
        },
        vertexShader: `precision highp float;
          in vec3 position;
          in vec2 uv;
          uniform mat4 modelViewMatrix, projectionMatrix;
          uniform float uAsp, uLift, uYCurve, uRad, uThetaT, uArcLenT;
          out vec2 vUv;
          out vec3 vNormal;
          out float vHAbove;
          out float vCurveT;

          void main() {
            float yLin = position.y + uLift;
            float yBar = -1.0 + uLift;
            float py = yLin;
            float pz = 0.0;
            vec3 nrm = vec3(0.0, 0.0, 1.0);
            float curveT = 0.0;

            if (uRad > 0.0005 && yLin > uYCurve) {
              float over = yLin - uYCurve;
              if (over <= uArcLenT) {
                float th = over / uRad;
                py = uYCurve + sin(th) * uRad;
                pz = -(1.0 - cos(th)) * uRad;
                nrm = vec3(0.0, -sin(th), cos(th));
                curveT = over / max(uArcLenT, 0.0005);
              } else {
                // Keep retracted upper panel rising cleanly inside the enclosed dark soffit casing
                float tail = over - uArcLenT;
                py = uYCurve + sin(uThetaT) * uRad + tail * 0.90;
                pz = -(1.0 - cos(uThetaT)) * uRad - min(tail * 0.25, 0.14);
                nrm = vec3(0.0, -sin(uThetaT), cos(uThetaT));
                curveT = 1.0;
              }
            }

            // Seat extreme vertical edges slightly behind the recessed 3D track cheek jambs with zero side leak
            float px = position.x * uAsp * 1.003;
            vUv = uv;
            vNormal = normalize(nrm);
            vHAbove = yLin - yBar;
            vCurveT = curveT;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(px, py, pz, 1.0);
          }`,
        fragmentShader: `precision highp float;
          ${GLSL_MATH}
          uniform sampler2D tA;
          uniform float uCurveVis, uBeamVis;
          in vec2 vUv;
          in vec3 vNormal;
          in float vHAbove;
          in float vCurveT;
          out vec4 o;

          void main() {
            // Keep the rising vertical Scene 4 bay pure, edge-to-edge, and un-grooved (no stacked double-shutter bands or side boxing)
            vec3 col = texture(tA, clamp(vUv, 0.0, 1.0)).rgb;
            float slatCoord = vUv.y * 8.0;
            float slatFw = max(fwidth(slatCoord), 0.01);

            // Apply restrained cylindrical overhead articulation & recessed throat occlusion strictly on the upper curve
            if (vCurveT > 0.001 && uCurveVis > 0.001) {
              float curveMask = smoothstep(0.08, 0.46, vCurveT) * uCurveVis;
              float sf = fract(slatCoord);
              float groove = 1.0 - smoothstep(0.014, 0.014 + slatFw * 1.5, min(sf, 1.0 - sf));
              float bevelBot = smoothstep(0.016, 0.045, sf) * (1.0 - smoothstep(0.045, 0.09, sf));
              float downBounce = clamp(-vNormal.y, 0.0, 1.0) * (1.0 - smoothstep(0.62, 1.0, vCurveT));
              float throatAO = smoothstep(0.45, 1.0, vCurveT) * uCurveVis;
              col *= 1.0 - groove * curveMask * 0.36;
              col *= mix(1.0, 0.30, pow(vCurveT, 1.30) * uCurveVis);
              col = mix(col, vec3(0.016, 0.020, 0.026), throatAO * 0.56);
              col += vec3(0.66, 0.64, 0.60) * bevelBot * curveMask * 0.08;
              col += vec3(0.24, 0.25, 0.27) * downBounce * uCurveVis * 0.12;
            }

            // Low-profile machined anodized dark gunmetal bottom sill rail trimming the lifting lower edge
            float beamH = 0.038;
            if (vHAbove < beamH) {
              float t = clamp(vHAbove / beamH, 0.0, 1.0);
              float brush = mAnisoGrain(vec2(vUv.x * 16.0, t * 3.0), vec2(24.0, 1.0), 0.14) - 0.5;
              vec3 metal = vec3(0.052, 0.060, 0.074) * (0.90 + brush * 0.20);
              float gasket = 1.0 - smoothstep(0.10, 0.20, t);
              float botBevel = smoothstep(0.18, 0.28, t) * (1.0 - smoothstep(0.30, 0.44, t));
              float grooveMid = 1.0 - smoothstep(0.035, 0.08, abs(t - 0.66));
              float topLip = smoothstep(0.84, 0.93, t) * (1.0 - smoothstep(0.95, 1.0, t));
              vec3 beamCol = mix(metal, vec3(0.016, 0.020, 0.025), gasket);
              beamCol *= 1.0 - grooveMid * 0.36;
              beamCol += vec3(0.74, 0.70, 0.63) * botBevel * (0.28 + 0.32 * uBeamVis);
              beamCol += vec3(0.22, 0.26, 0.32) * topLip * 0.38 * uBeamVis;
              float beamMask = (1.0 - smoothstep(0.90, 1.0, t)) * (0.52 + 0.48 * uBeamVis);
              col = mix(col, beamCol, beamMask);
            }

            o = vec4(clamp(col, 0.0, 1.0), 1.0);
          }`,
      });

      const makeSoffitMat = (partVal) =>
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          side: THREE.DoubleSide,
          transparent: false,
          depthTest: true,
          depthWrite: true,
          uniforms: {
            uPart: { value: partVal },
            ...uShared,
          },
          vertexShader: `precision highp float;
            in vec2 uv;
            uniform mat4 modelViewMatrix, projectionMatrix;
            uniform float uPart, uAsp, uYFasciaBot, uThroatZ;
            out vec3 vWorldPos;
            out vec2 vUv;

            void main() {
              float wx = (uv.x * 2.0 - 1.0) * uAsp * 1.14;
              float wy = uPart < 0.5 ? mix(uYFasciaBot, 1.32, uv.y) : uYFasciaBot;
              float wz = uPart < 0.5 ? 0.02 : mix(0.02, uThroatZ - 0.015, uv.y);
              vWorldPos = vec3(wx, wy, wz);
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(wx, wy, wz, 1.0);
            }`,
          fragmentShader: `precision highp float;
            ${GLSL_MATH}
            uniform float uPart, uAsp, uYFasciaBot, uThroatZ;
            in vec3 vWorldPos;
            in vec2 vUv;
            out vec4 o;

            void main() {
              float nx = vWorldPos.x / max(uAsp, 0.5);
              if (uPart < 0.5) {
                // Dark matte anodized front header fascia lintel framing the recessed ceiling pocket
                float h = max(0.0, vWorldPos.y - uYFasciaBot);
                float brush = mAnisoGrain(vec2(nx * 9.0, h * 36.0), vec2(24.0, 1.0), 0.12) - 0.5;
                vec3 col = vec3(0.026, 0.031, 0.040) * (0.90 + brush * 0.20);
                float reveal = 1.0 - smoothstep(0.0012, 0.0032, abs(h - 0.024));
                float dripLip = 1.0 - smoothstep(0.0, 0.0055, h);
                col *= 1.0 - reveal * 0.42;
                col += vec3(0.24, 0.24, 0.23) * dripLip * 0.55;
                o = vec4(clamp(col, 0.0, 1.0), 1.0);
                return;
              }

              // True-perspective horizontal recessed soffit underside converging toward the central vanishing point
              float depthT = clamp((0.02 - vWorldPos.z) / max(0.02 - uThroatZ, 0.001), 0.0, 1.0);
              float ribCoord = nx * 4.0;
              float rf = abs(fract(ribCoord + 0.5) - 0.5);
              float rfw = max(fwidth(ribCoord), 0.012);
              float ribGroove = 1.0 - smoothstep(0.016, 0.016 + rfw * 1.5, rf);
              float ribSheen = smoothstep(0.018, 0.042, rf) * (1.0 - smoothstep(0.042, 0.085, rf));
              float crossSeam = 1.0 - smoothstep(0.014, 0.034, abs(depthT - 0.44));
              float trackFlange = smoothstep(0.952, 0.970, abs(nx)) * (1.0 - smoothstep(0.978, 0.996, abs(nx)));
              float lipBounce = 1.0 - smoothstep(0.0, 0.08, depthT);
              float throatSlot = smoothstep(0.76, 0.99, depthT);

              vec3 col = mix(vec3(0.086, 0.090, 0.096), vec3(0.014, 0.017, 0.022), pow(depthT, 0.72));
              col *= 1.0 - ribGroove * 0.48 * (1.0 - throatSlot * 0.7);
              col *= 1.0 - crossSeam * 0.34;
              col += vec3(0.11, 0.115, 0.125) * ribSheen * (1.0 - depthT * 0.72);
              col += vec3(0.14, 0.145, 0.155) * trackFlange * (1.0 - depthT * 0.55);
              col += vec3(0.22, 0.22, 0.21) * lipBounce * 0.48;
              col = mix(col, vec3(0.008, 0.010, 0.014), throatSlot * 0.92);
              o = vec4(clamp(col, 0.0, 1.0), 1.0);
            }`,
        });

      const makeCheekMat = (sideVal) =>
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          side: THREE.DoubleSide,
          transparent: false,
          depthTest: true,
          depthWrite: true,
          uniforms: {
            uSide: { value: sideVal },
            ...uShared,
          },
          vertexShader: `precision highp float;
            in vec2 uv;
            uniform mat4 modelViewMatrix, projectionMatrix;
            uniform float uSide, uAsp, uYBar, uYCurve, uRad, uArcLenT, uYFasciaBot;
            out vec2 vUv;
            out float vArcT;

            void main() {
              float yStart = max(uYCurve, uYBar);
              float yEnd = uYCurve + uArcLenT + 0.004;
              float yLin = mix(yStart, yEnd, uv.y);
              float over = max(0.0, yLin - uYCurve);
              float th = over / max(uRad, 0.0005);
              float py = min(uYCurve + sin(th) * uRad, uYFasciaBot + 0.002);
              float pzArc = -(1.0 - cos(th)) * uRad;
              float wx = uSide * uAsp;
              float wz = mix(0.022, pzArc - 0.012, uv.x);
              vUv = uv;
              vArcT = clamp(over / max(uArcLenT, 0.001), 0.0, 1.0);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(wx, py, wz, 1.0);
            }`,
          fragmentShader: `precision highp float;
            in vec2 vUv;
            in float vArcT;
            out vec4 o;

            void main() {
              // Perspective-foreshortened dark anodized upper side track cheeks enclosing the curving shutter margin
              float depthT = vUv.x;
              vec3 col = mix(vec3(0.056, 0.062, 0.072), vec3(0.010, 0.013, 0.018), pow(depthT, 0.70));
              float guideRail = smoothstep(0.72, 0.80, depthT) * (1.0 - smoothstep(0.84, 0.91, depthT));
              float slotDark = smoothstep(0.88, 1.0, depthT);
              col *= mix(1.0, 0.62, vArcT);
              col += vec3(0.18, 0.19, 0.21) * guideRail * (1.0 - vArcT * 0.42);
              col = mix(col, vec3(0.008, 0.010, 0.014), slotDark * 0.92);
              o = vec4(clamp(col, 0.0, 1.0), 1.0);
            }`,
        });

      const fasciaMat = makeSoffitMat(0.0);
      const underMat = makeSoffitMat(1.0);
      const cheekMatL = makeCheekMat(-1.0);
      const cheekMatR = makeCheekMat(1.0);

      const shutMesh = new THREE.Mesh(geo, shutMat);
      const cheekMeshL = new THREE.Mesh(cheekGeo, cheekMatL);
      const cheekMeshR = new THREE.Mesh(cheekGeo, cheekMatR);
      const fasciaMesh = new THREE.Mesh(soffitGeo, fasciaMat);
      const underMesh = new THREE.Mesh(soffitGeo, underMat);
      for (const m of [shutMesh, cheekMeshL, cheekMeshR, fasciaMesh, underMesh]) {
        m.frustumCulled = false;
      }
      const sceneShut = new THREE.Scene();
      sceneShut.add(shutMesh, cheekMeshL, cheekMeshR, fasciaMesh, underMesh);
      const mats = [shutMat, fasciaMat, underMat, cheekMatL, cheekMatR];

      return {
        ctx,
        rt3d,
        geo,
        soffitGeo,
        cheekGeo,
        cam,
        bgDayPass,
        mats,
        shutMat,
        shutMesh,
        cheekMeshL,
        cheekMeshR,
        fasciaMesh,
        underMesh,
        sceneShut,
      };
    },
    render(st, frame) {
      const { A, B, p, out } = frame;
      const gfx = st.ctx.gfx;
      if (p <= 0.0001) return gfx.copy(A, out);
      if (p >= 0.9999) return gfx.copy(B, out);

      const asp = gfx.aspect || 16 / 9;
      st.cam.aspect = asp;
      st.cam.updateProjectionMatrix();

      const smooth = (a, b, x) => {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const s3 = p * p * (3.0 - 2.0 * p);
      const k = p + (s3 - p) * 0.56;

      const c = smooth(0.02, 0.34, k);
      const hoodOut = 1.0 - smooth(0.92, 0.995, k);
      const rad = 0.46 * c;
      const throatZ = -0.20 * c;
      const arcRise = rad * sinT;
      const arcLenT = rad * thetaT;

      const yFasciaOpen = 1.02 - 0.095 * c;
      const yFasciaBot = yFasciaOpen + (1.12 - yFasciaOpen) * (1.0 - hoodOut);
      const yCurve = yFasciaOpen - arcRise;

      const liftT = Math.min(1.0, k / 0.925);
      const lift = liftT * maxLift;
      const yBar = -1.0 + lift;
      const beamVis = smooth(0.06, 0.22, k);
      const shadowVis = smooth(0.02, 0.16, k) * hoodOut;
      const shutterActive = yBar < yCurve + arcLenT - 0.0005 && hoodOut > 0.001;

      let pyBar = yBar;
      let pzBar = 0.0;
      if (rad > 0.0005 && yBar > yCurve) {
        const over = Math.min(yBar - yCurve, arcLenT);
        const th = over / rad;
        pyBar = yCurve + Math.sin(th) * rad;
        pzBar = -(1.0 - Math.cos(th)) * rad;
      }
      const yThroatNdc = (yFasciaBot * camZ) / (camZ - throatZ);
      const yBarNdc = shutterActive ? Math.min((pyBar * camZ) / (camZ - pzBar), yThroatNdc) : yThroatNdc;

      const bgU = st.bgDayPass.u;
      bgU.tB.value = B.texture;
      bgU.uYBarNdc.value = yBarNdc;
      bgU.uYThroatNdc.value = yThroatNdc;
      bgU.uShadowVis.value = shadowVis;
      st.bgDayPass.render(st.rt3d);

      // RawShaderMaterial clones initial uniform wrappers in its constructor, so update each material explicitly
      for (const mat of st.mats) {
        const u = mat.uniforms;
        u.uAsp.value = asp;
        u.uLift.value = lift;
        u.uYBar.value = yBar;
        u.uYCurve.value = yCurve;
        u.uRad.value = rad;
        u.uArcLenT.value = arcLenT;
        u.uYFasciaBot.value = yFasciaBot;
        u.uThroatZ.value = throatZ;
        u.uCurveVis.value = c;
        u.uBeamVis.value = beamVis;
      }
      st.shutMat.uniforms.tA.value = A.texture;

      const showCheeks = shutterActive && c > 0.005 && yBar < yCurve + arcLenT - 0.002;
      const showSoffit = yThroatNdc < 1.02;
      st.shutMesh.visible = shutterActive;
      st.cheekMeshL.visible = showCheeks;
      st.cheekMeshR.visible = showCheeks;
      st.fasciaMesh.visible = showSoffit;
      st.underMesh.visible = showSoffit;
      if (shutterActive || showSoffit) {
        gfx.draw(st.sceneShut, st.cam, st.rt3d, { clear: false, clearDepth: true });
      }
      gfx.copy(st.rt3d, out);
    },
    dispose(st) {
      st.ctx.gfx.free(st.rt3d);
      st.geo.dispose();
      st.soffitGeo.dispose();
      st.cheekGeo.dispose();
      st.bgDayPass.dispose();
      for (const mat of st.mats) mat.dispose();
    },
  });

  tr.kind = "surface";
  tr.linked = true;
  return tr;
}

export const shutterDaylightLift = buildOpaqueShutterLift();

export const transitions = {
  "strait-depth-part": straitDepthPart,
  "leaf-turn-peel": leafTurnPeel,
  "axis-cut": axisCut,
  "shutter-daylight-lift": shutterDaylightLift,
};
