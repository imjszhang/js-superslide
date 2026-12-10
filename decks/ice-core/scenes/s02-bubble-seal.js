import * as THREE from "three";
import {
  GLSL_MATH,
  GLSL_MEDIUM,
  GLSL_OPTICS,
  clamp,
  damp,
  ease,
  lerp,
  smoothRange,
  mergeGeometries,
  createInstancedField,
  createParametricSurface,
  seededRandom,
} from "superslide";

const TAU = Math.PI * 2;
const CORE_R = 1.16;
const CORE_Y_MIN = -3.02;
const FLOOR_Y = -3.12;

/** Custom kinetic rise preset that lifts line clip once settled so serif descenders never crop. */
function cleanRise(g, out, { tin, tout, ei, eo }) {
  out.dy = (1 - ei) * g.size * 0.88 - eo * g.size * 0.78;
  out.clip = tin < 0.992 || tout > 0.008 ? 1 : 0;
  out.alpha = smoothRange(0.0, 0.24, tin) * (1 - smoothRange(0.76, 1.0, tout));
}

/** Deterministic conchoidal cleavage fracture profile shared by CPU mesh & GLSL back-wall cap. */
function crownRimY(theta) {
  return (
    3.28 +
    0.31 * Math.cos(theta - 0.58) +
    0.14 * Math.sin(theta * 2.0 + 0.72) +
    0.105 * Math.sin(theta * 3.0 - 1.15) +
    0.052 * Math.cos(theta * 5.0 + 0.42) +
    0.024 * Math.sin(theta * 7.0 - 0.3)
  );
}

function crownSurfaceY(theta, rFrac) {
  const rim = crownRimY(theta);
  const s = clamp(rFrac, 0, 1);
  // Blend strictly toward a single apex elevation as s -> 0 so the cleavage cap is 100% watertight at center
  const centerBlend = s * s * (3.0 - 2.0 * s);
  const apexY = 3.36;
  const dish = -0.22 * Math.sin(s * Math.PI) * (0.65 + 0.35 * Math.cos(theta * 2.0 + 0.55)) * centerBlend;
  const ridgeWave = Math.sin(theta - 0.45) * 0.45 + 0.25 * Math.cos(theta * 3.0 + 0.9);
  const stepLedge = 0.085 * Math.tanh(ridgeWave * 3.0) * smoothRange(0.0, 0.42, s) * (1.0 - s * 0.22);
  const ripple = 0.012 * Math.sin(s * 14.0 + theta * 2.0) * centerBlend * (1.0 - s * 0.35);
  return lerp(apexY, rim, centerBlend) + dish + stepLedge + ripple;
}

/** Average split-seam normals along periodic cylinder wrap column (i = 0 and i = cols). */
function stitchPeriodicNormals(geo, cols, rows) {
  const nAttr = geo.getAttribute("normal");
  const stride = cols + 1;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    const i0 = j * stride;
    const i1 = j * stride + cols;
    vA.fromBufferAttribute(nAttr, i0);
    vB.fromBufferAttribute(nAttr, i1);
    vA.add(vB);
    if (vA.lengthSq() > 1e-8) vA.normalize();
    nAttr.setXYZ(i0, vA.x, vA.y, vA.z);
    nAttr.setXYZ(i1, vA.x, vA.y, vA.z);
  }
  nAttr.needsUpdate = true;
  return geo;
}

/** Build closed sculpted EPICA ice-core monolith with subtle corer contour & conchoidal fracture crown. */
function buildIceCoreGeometry(segU = 176, segV = 148) {
  const geo = createParametricSurface(segU, segV, (u, v) => {
    const theta = u * TAU;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const rim = crownRimY(theta);

    let r;
    let y;
    if (v < 0.04) {
      const k = v / 0.04;
      r = lerp(CORE_R * 0.89, CORE_R, Math.sin(k * Math.PI * 0.5));
      y = lerp(CORE_Y_MIN - 0.04, CORE_Y_MIN + 0.12, k);
    } else if (v < 0.77) {
      const k = (v - 0.04) / 0.73;
      const topLip = rim - 0.055;
      y = lerp(CORE_Y_MIN + 0.12, topLip, k);
      const macroWave =
        0.0085 * Math.sin(y * 1.95 + theta) +
        0.0052 * Math.cos(y * 4.1 - theta * 2.0) +
        0.0024 * Math.sin(y * 7.8 + theta * 3.0);
      const edgeRelief = smoothRange(0.0, 0.08, k) * smoothRange(1.0, 0.94, k);
      const chipNearTop =
        smoothRange(0.87, 1.0, k) *
        (-0.024 * Math.pow(Math.max(0, Math.sin(theta * 4.0 + 0.8)), 2.0));
      r = CORE_R + macroWave * edgeRelief + chipNearTop;
    } else if (v < 0.83) {
      const k = (v - 0.77) / 0.06;
      const ang = k * Math.PI * 0.5;
      const chip = -0.024 * Math.pow(Math.max(0, Math.sin(theta * 4.0 + 0.8)), 2.0);
      const rStart = CORE_R + chip;
      const rEnd = CORE_R * 0.945 + chip * 0.55;
      r = lerp(rStart, rEnd, 1.0 - Math.cos(ang));
      y = lerp(rim - 0.055, crownSurfaceY(theta, 0.945), Math.sin(ang));
    } else {
      const k = (v - 0.83) / 0.17;
      const rFrac = lerp(0.945, 0.0008, k);
      r = CORE_R * rFrac;
      y = crownSurfaceY(theta, rFrac);
    }
    return [r * c, y, r * s];
  });
  return stitchPeriodicNormals(geo, segU, segV);
}

/** Build lathe-profiled solid beveled machined ring. */
function buildLatheRing(profilePts, segU = 128) {
  const n = profilePts.length - 1;
  const geo = createParametricSurface(segU, n, (u, v) => {
    const theta = u * TAU;
    const idx = clamp(v * n, 0, n);
    const i0 = Math.floor(idx);
    const i1 = Math.min(n, i0 + 1);
    const f = idx - i0;
    const r = lerp(profilePts[i0][0], profilePts[i1][0], f);
    const y = lerp(profilePts[i0][1], profilePts[i1][1], f);
    return [r * Math.cos(theta), y, r * Math.sin(theta)];
  });
  return stitchPeriodicNormals(geo, segU, n);
}

/** Build open arc chamfered collar so the specimen front remains completely unobstructed. */
function buildArcCollar(profilePts, startAngle, endAngle, segU = 96) {
  const n = profilePts.length - 1;
  return createParametricSurface(segU, n, (u, v) => {
    const theta = lerp(startAngle, endAngle, u);
    const idx = clamp(v * n, 0, n);
    const i0 = Math.floor(idx);
    const i1 = Math.min(n, i0 + 1);
    const f = idx - i0;
    const r = lerp(profilePts[i0][0], profilePts[i1][0], f);
    const y = lerp(profilePts[i0][1], profilePts[i1][1], f);
    return [r * Math.cos(theta), y, r * Math.sin(theta)];
  });
}

/** Precision dark brushed-titanium base clamp seating the ice core flush onto the basalt slab. */
function buildBaseClampGeometry() {
  const parts = [];
  const m = new THREE.Matrix4();

  parts.push(
    buildLatheRing(
      [
        [1.12, FLOOR_Y],
        [1.88, FLOOR_Y],
        [1.88, FLOOR_Y + 0.06],
        [1.80, FLOOR_Y + 0.11],
        [1.59, FLOOR_Y + 0.135],
        [1.52, FLOOR_Y + 0.21],
        [1.43, FLOOR_Y + 0.245],
        [1.40, FLOOR_Y + 0.39],
        [1.335, FLOOR_Y + 0.45],
        [1.225, FLOOR_Y + 0.45],
        [1.185, FLOOR_Y + 0.41],
        [1.165, FLOOR_Y + 0.25],
        [1.12, FLOOR_Y],
      ],
      128
    )
  );

  parts.push(
    buildLatheRing(
      [
        [1.36, FLOOR_Y + 0.275],
        [1.465, FLOOR_Y + 0.288],
        [1.465, FLOOR_Y + 0.348],
        [1.36, FLOOR_Y + 0.36],
      ],
      112
    )
  );

  const jawCount = 8;
  for (let i = 0; i < jawCount; i++) {
    const ang = (i / jawCount) * TAU + Math.PI / 8;
    const block = new THREE.BoxGeometry(0.165, 0.39, 0.32);
    const topBevel = new THREE.BoxGeometry(0.14, 0.085, 0.23);
    const foot = new THREE.BoxGeometry(0.22, 0.125, 0.44);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang + Math.PI / 2);

    m.compose(new THREE.Vector3(Math.cos(ang) * 1.33, FLOOR_Y + 0.34, Math.sin(ang) * 1.33), q, new THREE.Vector3(1, 1, 1));
    parts.push({ geo: block, matrix: m.clone() });

    m.compose(
      new THREE.Vector3(Math.cos(ang) * 1.255, FLOOR_Y + 0.555, Math.sin(ang) * 1.255),
      q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.36)),
      new THREE.Vector3(1, 1, 1)
    );
    parts.push({ geo: topBevel, matrix: m.clone() });

    m.compose(new THREE.Vector3(Math.cos(ang) * 1.57, FLOOR_Y + 0.095, Math.sin(ang) * 1.57), q, new THREE.Vector3(1, 1, 1));
    parts.push({ geo: foot, matrix: m.clone() });
  }

  // Slender rear stanchion boots seated closely behind the cylinder silhouette
  for (const side of [-1, 1]) {
    const boot = new THREE.CylinderGeometry(0.056, 0.088, 0.24, 24);
    m.makeTranslation(side * 1.44, FLOOR_Y + 0.12, -0.92);
    parts.push({ geo: boot, matrix: m.clone() });
  }

  return mergeGeometries(parts, { disposeInputs: true });
}

/** Twin slender machined rear guide rods with micro finial caps tucked behind the caliper travel. */
function buildGuideRodsGeometry() {
  const parts = [];
  const m = new THREE.Matrix4();
  const topY = 2.52;
  const h = topY - FLOOR_Y;
  for (const side of [-1, 1]) {
    const rod = new THREE.CylinderGeometry(0.015, 0.015, h, 16);
    m.makeTranslation(side * 1.44, FLOOR_Y + h * 0.5, -0.92);
    parts.push({ geo: rod, matrix: m.clone() });

    const cap = new THREE.CylinderGeometry(0.028, 0.028, 0.055, 20);
    m.makeTranslation(side * 1.44, topY + 0.02, -0.92);
    parts.push({ geo: cap, matrix: m.clone() });
  }
  return mergeGeometries(parts, { disposeInputs: true });
}

/** Delicate open C-shaped optical pressure-horizon caliper tracking the active dissolution front. */
function buildCaliperGeometry() {
  const parts = [];
  const m = new THREE.Matrix4();
  const profile = [
    [1.31, -0.02],
    [1.39, -0.032],
    [1.43, -0.013],
    [1.43, 0.013],
    [1.39, 0.032],
    [1.31, 0.02],
    [1.295, 0.0],
    [1.31, -0.02],
  ];
  parts.push(buildArcCollar(profile, -Math.PI * 1.04, Math.PI * 0.04, 96));

  for (const side of [-1, 1]) {
    const sleeve = new THREE.CylinderGeometry(0.038, 0.038, 0.18, 20);
    m.makeTranslation(side * 1.44, 0.0, -0.92);
    parts.push({ geo: sleeve, matrix: m.clone() });

    const arm = new THREE.BoxGeometry(0.24, 0.032, 0.056);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), side * 0.56);
    m.compose(new THREE.Vector3(side * 1.36, 0.0, -0.78), q, new THREE.Vector3(1, 1, 1));
    parts.push({ geo: arm, matrix: m.clone() });

    const cowl = new THREE.BoxGeometry(0.088, 0.072, 0.14);
    m.makeTranslation(side * 1.35, 0.0, 0.02);
    parts.push({ geo: cowl, matrix: m.clone() });
  }

  return mergeGeometries(parts, { disposeInputs: true });
}

const BACKDROP_FRAG =
  GLSL_MATH +
  `
  uniform vec3 uFw, uRt, uUp, uCamPos;
  uniform float uTan, uAsp, uBeatTime;
  uniform vec3 uZenith, uMid, uSlitTint, uWarmTint;
  uniform float uSlitSpread, uSlitPower, uWarmSide, uWarmDirX, uCopySide;

  void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 rd = normalize(uFw + uRt * ndc.x * uTan * uAsp + uUp * ndc.y * uTan);

    // Direction anchored directly from camera straight through the ice-core monolith axis (x=0, z=0)
    vec2 toAxis = normalize(vec2(-uCamPos.x, -uCamPos.z));
    vec2 rdXZ = normalize(rd.xz + vec2(1e-5));
    float sinAz = rdXZ.x * toAxis.y - rdXZ.y * toAxis.x;
    float cosAz = dot(rdXZ, toAxis);
    float az = atan(sinAz, max(cosAz, 0.05));

    // Deep obsidian cryo-vault vertical tone curve preserving true theatrical blacks
    float elev = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uZenith * 0.35, uZenith, smoothstep(0.18, 0.72, elev));
    col += uMid * exp(-pow((rd.y - 0.04) * 3.1, 2.0)) * exp(-pow(az / (uSlitSpread * 3.2), 2.0));

    // Sculptural vertical luminous halo tightly hugging the core monolith spine
    float vertMask = smoothstep(-0.46, 0.02, rd.y) * smoothstep(0.66, 0.06, rd.y);
    float tightCore = exp(-pow(az / max(uSlitSpread, 0.055), 2.0)) * vertMask;
    float softAura = exp(-pow(az / (uSlitSpread * 2.15), 2.0)) * smoothstep(-0.56, 0.14, rd.y);

    // Subtle organic drifting subterranean polar mist strictly inside the backlit cone
    float mist = mFbm2(vec2(az * 4.8, rd.y * 4.4) + vec2(uBeatTime * 0.015, -uBeatTime * 0.010), 4);
    float mistMod = 0.78 + 0.42 * mist;
    col += uSlitTint * (tightCore * 0.88 + softAura * 0.20) * uSlitPower * mistMod;

    // Gentle misty polar daylight crown bloom on Beat 0 porous firn
    float crownHalo = exp(-pow(az / (uSlitSpread * 2.4), 2.0)) * exp(-pow((rd.y - 0.24) * 3.4, 2.0));
    col += mix(uSlitTint, vec3(0.90, 0.96, 1.0), 0.5) * crownHalo * uSlitPower * 0.32;

    // Warm tungsten-amber secondary backscatter glow opposing the cool side during hydrate collapse
    float warmAz = az - uWarmDirX * 0.16;
    float warmGlow = exp(-pow(warmAz / 0.19, 2.0)) * smoothstep(-0.38, 0.04, rd.y) * smoothstep(0.46, -0.02, rd.y);
    col += uWarmTint * warmGlow * uWarmSide * 0.44;

    // Calm dark negative-fill falloff across whichever half holds the editorial typography
    float copyMask = uCopySide > 0.0
      ? smoothstep(-0.02, -0.78, ndc.x)
      : smoothstep(-0.02, 0.74, ndc.x);
    col *= 1.0 - copyMask * 0.78 * abs(uCopySide);

    // Subtle filmic radial darkfield corner containment + IGN anti-banding dither
    float edgeR = length(ndc * vec2(0.82, 0.92));
    col *= mix(1.0, 0.34, smoothstep(0.55, 1.38, edgeR));
    col += (mIgn(gl_FragCoord.xy) - 0.5) * 0.0022;
    o = vec4(max(col, vec3(0.0012)), 1.0);
  }
`;

const COLLIMATOR_FRAG =
  `precision highp float;\n` +
  GLSL_MATH +
  `
  in vec2 vUv;
  in vec3 vWorld;
  out vec4 o;
  uniform vec3 uBeamCol, uAmberCol;
  uniform float uBeamIntensity, uRonchiMix, uAmberMix, uCollapseY;

  void main() {
    float x = vUv.x * 2.0 - 1.0;
    float y = vWorld.y;

    // Soft feathered optical scrim silhouette terminating softly right inside the fractured crown height
    float edgeFade = smoothstep(1.0, 0.64, abs(x)) * smoothstep(${FLOOR_Y}, ${FLOOR_Y + 0.35}, y) * smoothstep(3.45, 2.35, y);
    float core = exp(-pow(x * 1.9, 2.0));
    float spine = exp(-pow(x * 5.2, 2.0));

    // Refined cold-lab line-scan vertical optical Ronchi stripes + delicate horizontal datum bars:
    // completely blurred in porous snow/firn, diffused by bubbles, snapping sharp & curved
    // through the transparent sapphire lower air-hydrate zone via Pass-2 cylindrical refraction.
    float vStripe = sin(x * 3.14159265 * 6.5);
    float vBars = smoothstep(-0.52, 0.52, vStripe);
    float hPitch = y * 1.85;
    float hLine = aaLine(fract(hPitch + 0.5) - 0.5, 0.048);
    float pattern = mix(1.0, mix(0.24, 1.0, vBars) * (1.0 - hLine * 0.72), uRonchiMix * smoothstep(0.95, 0.22, abs(x)));

    vec3 col = uBeamCol * (core * 1.50 + spine * 1.40) * uBeamIntensity * pattern;

    // Vertical warm-amber darkfield edge strip feeding right-side refractive golden rim highlight
    float amberStrip = exp(-pow((x - 0.58) * 7.5, 2.0));
    col += uAmberCol * amberStrip * uAmberMix * 3.4 * smoothstep(${FLOOR_Y}, ${FLOOR_Y + 0.7}, y) * smoothstep(3.2, 1.1, y);

    // Subtle hairline horizon flash tracking the active bubble-to-hydrate pressure front
    float frontGlow = exp(-pow((y - uCollapseY) * 14.0, 2.0));
    col += mix(vec3(0.76, 0.96, 1.0), uAmberCol, uAmberMix * 0.62) * frontGlow * 1.05 * core;

    float alpha = clamp((core * 0.95 + amberStrip * uAmberMix * 0.85) * edgeFade, 0.0, 1.0);
    o = vec4(max(col * edgeFade, vec3(0.0)), alpha);
  }
`;

const ICE_CORE_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 uShadowMatrix;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vNormalW;
out vec3 vNormalL;
out vec2 vUv;
out vec4 vShadowCoord;
void main() {
  vLocal = position;
  vNormalL = normalize(normal);
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vShadowCoord = uShadowMatrix * vec4(wp.xyz + vNormalW * 0.02, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ICE_CORE_FRAG =
  `precision highp float;\nprecision highp sampler2D;\n` +
  GLSL_MATH +
  GLSL_OPTICS +
  GLSL_MEDIUM +
  `
  in vec3 vWorld;
  in vec3 vLocal;
  in vec3 vNormalW;
  in vec3 vNormalL;
  in vec2 vUv;
  in vec4 vShadowCoord;
  out vec4 o;

  uniform mat4 uViewMat;
  uniform mat4 uCoreInvMat;
  uniform vec3 uCamPos, uSunDir, uSunCol, uSkyCol, uGroundCol, uRimCol;
  uniform sampler2D uBackMap, uBackBlurMap;
  uniform vec2 uBackSize;
  uniform float uHasBack, uTime, uCoreSpin;
  uniform float uSealY, uCollapseY, uCompact, uFirnLift, uHydrateClarity;
  uniform float uWarmRim, uClathrateSpark, uFrontPulse, uBeamGlow;
  uniform vec3 uFogCol, uBeamTint, uWarmTint;
  uniform float uFogDensity, uFogHeight, uFogBase;

  const float CORE_R = 1.16;
  const float CORE_Y_MIN = -3.02;

  vec3 hash33i(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  float crownHeightApprox(vec3 p) {
    float ang = atan(p.z, p.x);
    float rFrac = clamp(length(p.xz) / CORE_R, 0.0, 1.0);
    float rim =
      3.28 +
      0.31 * cos(ang - 0.58) +
      0.14 * sin(ang * 2.0 + 0.72) +
      0.105 * sin(ang * 3.0 - 1.15) +
      0.052 * cos(ang * 5.0 + 0.42);
    float centerBlend = rFrac * rFrac * (3.0 - 2.0 * rFrac);
    float dish = -0.22 * sin(rFrac * 3.14159265) * (0.65 + 0.35 * cos(ang * 2.0 + 0.55)) * centerBlend;
    return mix(3.36, rim, centerBlend) + dish + 0.04;
  }

  float intersectCoreExit(vec3 ro, vec3 rd) {
    float a = dot(rd.xz, rd.xz);
    float b = dot(ro.xz, rd.xz);
    float c = dot(ro.xz, ro.xz) - CORE_R * CORE_R;
    float disc = max(b * b - a * c, 0.0);
    float tCyl = a > 1e-5 ? (-b + sqrt(disc)) / a : 4.0;
    float tBot = rd.y < -1e-4 ? (CORE_Y_MIN - ro.y) / rd.y : 8.0;
    float topEst = crownHeightApprox(ro + rd * clamp(tCyl * 0.55, 0.0, 2.2));
    float tTop = rd.y > 1e-4 ? (topEst - ro.y) / rd.y : 8.0;
    return clamp(min(tCyl, min(tBot, tTop)), 0.05, CORE_R * 2.24);
  }

  vec3 toLocalDir(vec3 d) {
    float cs = cos(uCoreSpin);
    float sn = sin(uCoreSpin);
    return vec3(d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs);
  }

  /** Smooth C-infinity studio darkroom softbox reflection (zero binary threshold stepping). */
  vec3 smoothCryoEnv(vec3 R, float rough, float warmAmt) {
    vec3 d = normalize(R);
    float w = mix(0.11, 0.42, rough);
    float elev = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 base = mix(vec3(0.008, 0.020, 0.036), vec3(0.035, 0.095, 0.145), elev);
    // Tall soft vertical gallery rim softboxes flanking cylinder cleanly
    float leftStrip = exp(-pow((d.x + 0.78) / w, 2.0)) * smoothstep(-0.65, 0.12, d.y);
    float leftHair = exp(-pow((d.x + 0.62) / (w * 0.34), 2.0)) * smoothstep(-0.55, 0.25, d.y);
    float rightStrip = exp(-pow((d.x - 0.76) / w, 2.0)) * smoothstep(-0.62, 0.15, d.y);
    float rightHair = exp(-pow((d.x - 0.58) / (w * 0.34), 2.0)) * smoothstep(-0.48, 0.28, d.y);
    float topArch = exp(-pow((d.y - 0.72) / (w * 1.45), 2.0)) * exp(-pow(d.x * 1.25, 2.0));
    float negBand = mix(0.28, 1.0, smoothstep(0.0, 0.28 + rough * 0.25, abs(d.x)));

    vec3 leftCol = vec3(0.56, 0.90, 1.0);
    vec3 rightCol = mix(vec3(0.52, 0.86, 0.98), uWarmTint * 1.32, warmAmt);
    float gain = mix(1.0, 0.32, rough);
    return base * negBand
      + leftCol * (leftStrip * 0.68 + leftHair * 0.92) * gain
      + rightCol * (rightStrip * 0.64 + rightHair * (0.68 + warmAmt * 0.75)) * gain
      + vec3(0.80, 0.94, 1.0) * topArch * 0.72 * gain;
  }

  /** Undulating volcanic ash and windblown dust laminae anchored inside compressed core strata. */
  vec2 sampleAshStrata(vec3 p) {
    float warp =
      0.088 * sin(p.x * 1.72 + p.z * 1.15 + 0.4) +
      0.044 * cos(p.x * 3.05 - p.z * 2.35 - 0.7) +
      0.042 * (mNoise3(p * 2.45 + vec3(1.3, 0.0, -2.1)) - 0.5);
    float yc = (p.y + warp) * uCompact;

    float d0 = exp(-pow((yc - 1.62) * 24.0, 2.0)) * 0.98;
    float d1 = exp(-pow((yc - 1.48) * 48.0, 2.0)) * 0.62;
    float d2 = exp(-pow((yc - 0.88) * 34.0, 2.0)) * 0.78;
    float d3 = exp(-pow((yc - 0.40) * 20.0, 2.0)) * 0.38;
    float d4 = exp(-pow((yc + 0.56) * 38.0, 2.0)) * 0.94;
    float d5 = exp(-pow((yc + 0.68) * 56.0, 2.0)) * 0.48;
    float d6 = exp(-pow((yc + 1.50) * 29.0, 2.0)) * 0.82;
    float d7 = exp(-pow((yc + 2.24) * 40.0, 2.0)) * 0.58;

    float grain = 0.56 + 0.74 * mNoise3(p * vec3(16.0, 32.0, 16.0));
    float sum = d0 + d1 + d2 + d3 + d4 + d5 + d6 + d7;
    float warmth = clamp((d0 + d2 * 0.7 + d4 * 0.9 + d6) / max(sum, 0.001), 0.0, 1.0);
    return vec2(sum * grain, warmth);
  }

  /** Seam-free jittered 3D cell test returning vec4(normal.xyz, coverage) for pressurized oblate air bubbles. */
  vec4 evalBubbleLayer(vec3 p, float freq, float keepProb, float rMin, float rMax, float oblate, vec3 seedOff) {
    vec3 q = p * freq + seedOff;
    vec3 cell = floor(q);
    vec3 h = hash33i(cell);
    if (fract(h.x * 17.31 + h.y * 9.17 + h.z * 23.7) > keepProb) return vec4(0.0);
    float rad = mix(rMin, rMax, fract(h.z * 31.7));
    float margin = rad + 0.04;
    vec3 center = mix(vec3(margin), vec3(1.0 - margin), h);
    vec3 rel = fract(q) - center;
    rel.y *= oblate;
    float dist = length(rel);
    if (dist > rad * 1.06) return vec4(0.0);
    float cov = 1.0 - smoothstep(rad * 0.78, rad * 1.05, dist);
    vec3 n = normalize(rel * vec3(1.0, oblate, 1.0) + vec3(1e-5));
    return vec4(n, cov);
  }

  /** Faceted octahedral air-hydrate (clathrate) micro-crystal detector inside transparent sapphire deep ice. */
  vec4 evalClathrateLayer(vec3 p, float freq, float keepProb, vec3 seedOff) {
    vec3 q = p * freq + seedOff;
    vec3 cell = floor(q);
    vec3 h = hash33i(cell);
    if (fract(h.x * 29.3 + h.y * 13.1 + h.z * 7.7) > keepProb) return vec4(0.0);
    vec3 center = mix(vec3(0.24), vec3(0.76), h);
    vec3 rel = fract(q) - center;
    float ay = h.x * 6.2831853;
    float ax = (h.y - 0.5) * 3.14159265;
    float cy = cos(ay), sy = sin(ay);
    rel.xz = mat2(cy, -sy, sy, cy) * rel.xz;
    float cx = cos(ax), sx = sin(ax);
    rel.yz = mat2(cx, -sx, sx, cx) * rel.yz;
    float rad = mix(0.072, 0.155, h.z);
    float dOct = (abs(rel.x) + abs(rel.y) + abs(rel.z)) * 0.57735;
    if (dOct > rad * 1.12) return vec4(0.0);
    float cov = 1.0 - smoothstep(rad * 0.52, rad * 1.10, dOct);
    vec3 fn = normalize(sign(rel + vec3(1e-5)));
    fn.yz = mat2(cx, sx, -sx, cx) * fn.yz;
    fn.xz = mat2(cy, sy, -sy, cy) * fn.xz;
    return vec4(normalize(fn), cov);
  }

  /** Synthetic transmitted radiance inside planar floor reflection pass where uHasBack == 0. */
  vec3 synthBacklitRadiance(vec3 rdW, float yLocal) {
    float stripe = 0.55 + 0.45 * sin(atan(rdW.x, max(-rdW.z, 0.1)) * 24.0);
    float core = exp(-pow(rdW.x * 2.8, 2.0));
    float amber = exp(-pow((rdW.x - 0.28) * 5.2, 2.0)) * uWarmRim;
    float clearZone = smoothstep(uCollapseY + 0.2, uCollapseY - 0.4, yLocal) * uHydrateClarity;
    return uBeamTint * core * mix(1.25, 0.95 * stripe, clearZone) * uBeamGlow
      + uWarmTint * amber * 2.1
      + vec3(0.008, 0.036, 0.068);
  }

  void main() {
    vec3 V = normalize(uCamPos - vWorld);
    vec3 Gnorm = normalize(vNormalW);
    if (dot(Gnorm, V) < 0.0) Gnorm = -Gnorm;

    float isCrown = smoothstep(0.76, 0.85, vUv.y);
    float barrelMask = 1.0 - isCrown;
    float theta = atan(vLocal.z, vLocal.x);

    float frostMask = smoothstep(uSealY - 0.45, uSealY + 0.58, vLocal.y);
    frostMask = clamp(frostMask + smoothstep(-2.54, -2.99, vLocal.y) * 0.62 + isCrown * 0.28, 0.0, 1.0);

    // Distance-attenuated optical contour normal perturbation: silky clear glass on barrel, tactile grain on frosted firn
    float camDist = length(uCamPos - vWorld);
    float distFade = smoothstep(18.0, 4.2, camDist);
    vec3 nSmooth = mPerturbNormal3(
      vLocal,
      Gnorm,
      mix(3.2, 9.5, frostMask),
      mix(0.0042, 0.048, frostMask) * (0.45 + 0.55 * distFade)
    );
    // Whisper-fine machined helical ice-corer turning striations (bandlimited cleanly with camera distance)
    float helix = sin(vLocal.y * 42.0 + theta * 2.0) * 0.0068 * distFade * barrelMask;
    vec3 tangentY = normalize(vec3(0.0, 1.0, 0.0) - Gnorm * Gnorm.y + vec3(0.0, 1e-4, 0.0));
    vec3 N = normalize(nSmooth + tangentY * helix);

    // Crisp conchoidal cleavage micro-ridges along fractured top cap
    if (isCrown > 0.02) {
      vec2 vor = mVoronoi(vLocal.xz * 2.8 + vec2(0.7, -0.4));
      float seamSharp = 1.0 - smoothstep(0.0, 0.075, vor.y);
      vec3 crownN = mPerturbNormal3(vLocal * 1.4, Gnorm, 4.2, 0.095);
      N = normalize(mix(N, crownN, isCrown * 0.68));
      frostMask = clamp(frostMask + seamSharp * isCrown * 0.36, 0.0, 1.0);
    }

    float ndv = max(dot(N, V), 1e-4);
    float ndg = max(dot(Gnorm, V), 1e-4);

    // Real hexagonal ice Ih refractive index n = 1.309
    vec3 rdInW = refract(-V, N, 1.0 / 1.309);
    if (dot(rdInW, rdInW) < 1e-4) rdInW = -V;
    vec3 roL = (uCoreInvMat * vec4(vWorld, 1.0)).xyz;
    vec3 rdL = normalize(toLocalDir(rdInW));
    float pathLen = intersectCoreExit(roL, rdL);

    vec3 backAxisW = normalize(vec3(-uCamPos.x, 0.10, -uCamPos.z));
    vec3 backLightL = normalize(toLocalDir(backAxisW));
    vec3 sunL = normalize(toLocalDir(normalize(uSunDir)));
    vec3 camRightW = normalize(cross(backAxisW, vec3(0.0, 1.0, 0.0)));
    vec3 warmW = normalize(camRightW * 0.90 + vec3(0.0, 0.22, 0.0) + backAxisW * 0.34);
    vec3 warmL = normalize(toLocalDir(warmW));
    vec3 leftRimW = normalize(-camRightW * 0.92 + vec3(0.0, 0.26, 0.0) + backAxisW * 0.28);
    vec3 viewL = -rdL;

    // 48-step IGN-dithered interior optical raymarch through firn, TIR air bubbles, ash laminae & clathrates
    const int STEPS = 48;
    float jitter = mIgn(gl_FragCoord.xy + vec2(17.3, 41.7));
    float stepLen = pathLen / float(STEPS);

    // Authentic Antarctic blue-ice Ih Beer-Lambert absorption (strong red extinction, deep sapphire-cyan pass)
    vec3 sigmaPure = vec3(1.12, 0.275, 0.064);
    vec3 sigmaFirn = vec3(0.54, 0.31, 0.19);

    vec3 accum = vec3(0.0);
    vec3 T = vec3(1.0);
    float effectiveFrost = 0.0;
    float weightFrost = 0.0;
    float localClarityAcc = 0.0;

    float fwdBack = pow(clamp(dot(rdL, backLightL), 0.0, 1.0), 2.8);
    float fwdSun = pow(clamp(dot(rdL, -sunL), 0.0, 1.0), 3.6);
    float rimWarmFwd = pow(clamp(dot(rdL, warmL), 0.0, 1.0), 2.8);

    for (int i = 0; i < STEPS; i++) {
      float dist = (float(i) + jitter) * stepLen;
      vec3 p = roL + rdL * dist;
      float rNorm = clamp(length(p.xz) / CORE_R, 0.0, 1.0);
      float edgeDepth = clamp(1.0 - rNorm, 0.0, 1.0);

      float seamWarp = 0.072 * sin(p.x * 2.25 + p.z * 1.85) + 0.036 * (mNoise3(p * 2.95) - 0.5);
      float yPhys = p.y + seamWarp;

      float firnW = smoothstep(uSealY - 0.34, uSealY + 0.50, yPhys);
      float hydrateW = smoothstep(uCollapseY + 0.20, uCollapseY - 0.24, yPhys) * uHydrateClarity;
      float bubbleW = clamp((1.0 - firnW * 0.94) * (1.0 - hydrateW), 0.0, 1.0);
      float frontBand = exp(-pow((yPhys - uCollapseY) * 7.2, 2.0)) * uFrontPulse * (1.0 - firnW);

      effectiveFrost += (firnW * 0.96 + bubbleW * 0.38 + frontBand * 0.16 + hydrateW * 0.015) * stepLen;
      localClarityAcc += hydrateW * stepLen;
      weightFrost += stepLen;

      float strataCoord = (p.y + seamWarp * 0.6) * uCompact;
      float seasonal = 0.54 + 0.46 * sin(strataCoord * 18.5 + sin(strataCoord * 7.1) * 1.45);
      float fineLayer = 0.68 + 0.32 * mNoise2(vec2(strataCoord * 26.0, rNorm * 2.0));
      float bandMod = seasonal * fineLayer;

      // Optical irradiance entering from the rear collimated light spine and right warm edge blade
      float backProj = dot(p.xz, backLightL.xz);
      float depthFromBack = clamp((CORE_R - backProj) / (CORE_R * 2.0), 0.0, 1.0);
      float rightProj = dot(p.xz, warmL.xz);
      float depthFromWarm = clamp((CORE_R - rightProj) / (CORE_R * 2.0), 0.0, 1.0);

      vec3 localLight =
        uBeamTint * beerAbsorb(sigmaPure, depthFromBack * 1.95) * (1.15 + fwdBack * 1.35) * uBeamGlow +
        uSunCol * beerAbsorb(sigmaPure, (1.0 - edgeDepth) * 1.45) * (0.20 + fwdSun * 0.36) +
        uWarmTint * beerAbsorb(sigmaPure * 0.58, depthFromWarm * 1.65) * (0.52 + rimWarmFwd * 1.05) * uWarmRim +
        vec3(0.022, 0.105, 0.185) * (0.35 + 0.65 * rNorm);

      // A. Granular open-pore porous polar firn with cool cerulean subsurface pore shadows
      if (firnW > 0.01) {
        vec3 fp = p * vec3(4.8, 6.4 * uCompact, 4.8);
        float n1 = mNoise3(fp);
        float n2 = mNoise3(fp * 2.45 + vec3(3.7, -1.9, 5.1));
        float poreRidge = 1.0 - abs(n1 * 2.0 - 1.0);
        float snowBody = smoothstep(0.16, 0.80, n1 * 0.60 + n2 * 0.40) * (0.68 + 0.52 * poreRidge);
        float sigS = firnW * (1.15 + snowBody * 2.25) * (0.72 + 0.38 * bandMod);
        // Sculpted glacier-blue depth shading against crisp snow-ivory sunlit facets (prevents flat white blowout)
        float litMix = clamp(smoothstep(0.12, 0.84, (1.0 - depthFromBack) * 0.62 + n2 * 0.42 + smoothstep(2.15, 3.6, p.y) * 0.24), 0.0, 1.0);
        vec3 firnAlb = mix(vec3(0.24, 0.54, 0.72), vec3(0.90, 0.96, 1.0), litMix);
        float cavityAo = mix(0.22, 1.02, smoothstep(0.14, 0.84, n1 * 0.52 + n2 * 0.48));
        vec3 firnRad = mix(localLight * 0.68, vec3(0.72, 0.88, 0.98) * (0.85 + uFirnLift * 0.58), 0.42 * litMix);
        accum += T * firnAlb * firnRad * cavityAo * sigS * stepLen;
        T *= exp(-vec3(sigS * 0.78, sigS * 0.62, sigS * 0.52) * stepLen);
      }

      // B. Sealed pressurized air bubbles (~10% vol) — authentic n = 1.0/1.309 Total Internal Reflection silver rims
      if (bubbleW > 0.015) {
        float stress = smoothstep(uCollapseY + 1.25, uCollapseY - 0.02, yPhys);
        float oblate = mix(1.06, 1.92, stress * uHydrateClarity);
        vec3 ps = vec3(p.x, p.y * uCompact, p.z);

        vec4 bMacro = evalBubbleLayer(ps, 5.4, 0.60 * (0.58 + 0.52 * seasonal), 0.135, 0.275, oblate, vec3(1.4, 2.7, -0.9));
        vec4 bMid = evalBubbleLayer(ps, 9.6, 0.66 * bandMod, 0.125, 0.245, oblate * 1.08, vec3(-7.3, 4.1, 6.2));
        float microCloud = smoothstep(0.58, 0.92, mNoise3(ps * vec3(19.0, 28.0, 19.0))) * bandMod;

        float macroHit = bMacro.w * bubbleW;
        if (macroHit > 0.01) {
          vec3 bn = bMacro.xyz;
          float bNdv = abs(dot(bn, viewL));
          float tirRing = smoothstep(0.72, 0.24, bNdv);
          float specB = pow(max(dot(bn, normalize(backLightL + viewL)), 0.0), 24.0) * 1.9;
          float specS = pow(max(dot(bn, normalize(sunL + viewL)), 0.0), 30.0) * 1.4;
          float specW = pow(max(dot(bn, normalize(warmL + viewL)), 0.0), 20.0) * 2.1 * uWarmRim;
          float hemiB = mix(0.16, 1.12, clamp(bn.y * 0.58 + 0.45 + dot(bn, backLightL) * 0.35, 0.0, 1.0));
          vec3 bubCol =
            mix(vec3(0.16, 0.58, 0.78), vec3(0.97, 0.995, 1.0), tirRing * 0.92) * localLight * hemiB * (0.42 + tirRing * 1.75) +
            vec3(0.94, 0.99, 1.0) * (specB * 0.48 + specS * 0.42) +
            uWarmTint * specW * (0.45 + tirRing * 0.85) +
            mix(vec3(0.62, 0.95, 1.0), uWarmTint, 0.48 * uWarmRim) * frontBand * tirRing * 1.7;
          float ext = macroHit * (2.15 + frontBand * 0.95) * stepLen;
          accum += T * bubCol * ext * 2.15;
          T *= exp(-ext * vec3(1.38, 1.04, 0.88));
        }

        float midHit = bMid.w * bubbleW;
        if (midHit > 0.01) {
          vec3 bn = bMid.xyz;
          float tir = smoothstep(0.74, 0.26, abs(dot(bn, viewL)));
          float topLit = 0.26 + 0.74 * clamp(bn.y * 0.55 + 0.5, 0.0, 1.0);
          vec3 bubCol = mix(vec3(0.26, 0.68, 0.86), vec3(0.96, 0.99, 1.0), tir) * localLight * topLit * (0.55 + tir * 1.38);
          bubCol += uWarmTint * frontBand * uWarmRim * tir * 1.35;
          float ext = midHit * 1.68 * stepLen;
          accum += T * bubCol * ext * 1.58;
          T *= exp(-ext * vec3(1.18, 0.94, 0.82));
        }

        float mistSig = bubbleW * (0.09 + microCloud * 0.36 + frontBand * 0.38) * stepLen;
        accum += T * mix(vec3(0.24, 0.70, 0.88), vec3(0.88, 0.97, 1.0), 0.28 + frontBand * 0.45) * localLight * mistSig * 0.56;
        T *= exp(-mistSig * vec3(1.04, 0.78, 0.64));
      }

      // C. Transparent faceted octahedral air-hydrate (clathrate) inclusions sparkling inside clear deep ice
      if (hydrateW > 0.04) {
        vec3 pc = vec3(p.x, p.y * uCompact, p.z);
        vec4 clA = evalClathrateLayer(pc, 5.6, 0.44, vec3(3.1, -5.4, 2.2));
        vec4 clB = evalClathrateLayer(pc, 10.2, 0.38, vec3(-4.8, 1.9, -6.5));
        float cHit = clA.w > clB.w ? clA.w : clB.w;
        if (cHit > 0.02) {
          vec3 fn = clA.w > clB.w ? clA.xyz : clB.xyz;
          vec3 h1 = normalize(sunL + viewL);
          vec3 h2 = normalize(warmL + viewL);
          vec3 h3 = normalize(toLocalDir(leftRimW) + viewL);
          float g1 = pow(max(abs(dot(fn, h1)), 0.0), 34.0);
          float g2 = pow(max(abs(dot(fn, h2)), 0.0), 28.0);
          float g3 = pow(max(abs(dot(fn, h3)), 0.0), 38.0);
          float edgeGlint = pow(1.0 - clamp(abs(dot(fn, viewL)), 0.0, 1.0), 3.0) * 0.36;
          vec3 dispTint = spectralDispersion(fract(dot(fn, vec3(1.7, 2.3, 1.1)) + uCoreSpin * 0.4));
          vec3 glintCol =
            vec3(0.84, 0.97, 1.0) * (g1 * 5.6 + g3 * 4.8 + edgeGlint) +
            mix(uWarmTint, dispTint, 0.32) * (g2 * 5.2 * (0.42 + 0.95 * uWarmRim)) +
            dispTint * (g1 + g3) * 1.1;
          accum += T * glintCol * cHit * hydrateW * uClathrateSpark * stepLen * 6.4;
        }
      }

      // D. Crisp warm charcoal-ochre volcanic ash & dust laminae slicing continuously across the volume
      vec2 ash = sampleAshStrata(p);
      float ashDen = ash.x * (1.0 - firnW * 0.78);
      if (ashDen > 0.012) {
        vec3 ashAlb = mix(vec3(0.035, 0.028, 0.026), vec3(0.24, 0.135, 0.072), ash.y);
        vec3 ashLit = ashAlb * (0.20 + localLight * 0.42 + uWarmTint * uWarmRim * 0.28);
        float ashExt = ashDen * 3.15 * stepLen;
        accum += T * ashLit * ashExt;
        T *= exp(-ashExt * vec3(1.55, 1.75, 2.08));
      }

      // E. Razor delicate phase-dissolution sheen along active pressure horizon uCollapseY
      if (frontBand > 0.02) {
        float wisp = 0.55 + 0.45 * mNoise3(p * vec3(5.8, 12.0, 5.8) + vec3(0.0, uTime * 0.4, 0.0));
        vec3 seamCol = mix(vec3(0.46, 0.92, 1.0), uWarmTint, 0.45 * uWarmRim + rNorm * 0.22);
        accum += T * seamCol * frontBand * wisp * (0.16 + 0.44 * rNorm) * stepLen;
      }

      // Rich deep glacial sapphire-teal absorption with jewel-clear transparency in the lower clathrate zone
      vec3 sigmaStep = mix(sigmaPure, sigmaFirn, firnW) * mix(0.88, 1.02, hydrateW);
      vec3 scatterGlow = vec3(0.018, 0.145, 0.265) * localLight * mix(0.11, 0.032, hydrateW) * (1.0 - firnW * 0.75);
      accum += T * scatterGlow * stepLen;
      T *= exp(-sigmaStep * stepLen);

      if (max(T.r, max(T.g, T.b)) < 0.012) break;
    }

    // Two-pass Snell refraction with pronounced curved cylindrical-lens distortion & RGB dispersion in clear hydrate ice
    float frost = clamp(effectiveFrost / max(weightFrost, 1e-4) + isCrown * 0.20, 0.015, 0.98);
    float clearFrac = clamp(localClarityAcc / max(weightFrost, 1e-4), 0.0, 1.0);
    vec3 viewN = normalize(mat3(uViewMat) * N);
    vec3 backCol;
    if (uHasBack > 0.5) {
      vec2 screenUv = gl_FragCoord.xy / max(uBackSize, vec2(1.0));
      float lensCurve = mix(0.095, 0.030, frost) * (0.48 + 0.98 * pow(1.0 - ndg, 1.2));
      // Authentic low-dispersion ice Ih (Abbe Vd ~ 71.7): delicate optical shimmer with zero green/magenta split
      float disp = mix(0.024, 0.005, frost);
      backCol = refractBack(uBackMap, uBackBlurMap, screenUv, viewN, lensCurve, disp, frost);
      backCol *= mix(0.95, 1.32, clearFrac);
    } else {
      backCol = synthBacklitRadiance(rdInW, vLocal.y);
    }

    // Authentic solid glass-cylinder total-internal-reflection dark sapphire meniscus just inside both vertical edges
    float meniscus = smoothstep(0.44, 0.14, ndg) * (1.0 - smoothstep(0.14, 0.025, ndg)) * (1.0 - frost * 0.78);
    float limbDark = mix(1.0, 0.24, meniscus);
    float baseContactAo = smoothstep(CORE_Y_MIN, CORE_Y_MIN + 0.68, vLocal.y) * 0.78 + 0.22;
    vec3 refracted = (accum + T * backCol * (1.16 - frost * 0.26)) * limbDark * baseContactAo;

    // Silky C-infinity curved-glass surface reflections (zero value-noise binary stepping!)
    float rough = clamp(mix(0.08, 0.48, frostMask), 0.06, 0.68);
    vec3 dGdx = dFdx(Gnorm), dGdy = dFdy(Gnorm);
    vec3 dNdx = dFdx(N), dNdy = dFdy(N);
    float specVar = max(max(dot(dGdx, dGdx), dot(dGdy, dGdy)), max(dot(dNdx, dNdx), dot(dNdy, dNdy)));
    rough = sqrt(clamp(rough * rough + min(2.0 * specVar * 0.75, 0.26), 0.004, 0.85));

    float F = fresnelSchlick(ndv, 0.024);
    vec3 R = reflect(-V, N);
    vec3 envRefl = smoothCryoEnv(R, rough, uWarmRim);

    vec3 Lkey = normalize(uSunDir);
    float specExp = mix(160.0, 16.0, rough * rough);
    float sKey = pow(max(dot(N, normalize(Lkey + V)), 0.0), specExp) * mix(1.15, 0.18, rough);
    float sRight = pow(max(dot(N, normalize(warmW + V)), 0.0), specExp * 0.58) * mix(1.25, 0.22, rough);
    float sLeft = pow(max(dot(N, normalize(leftRimW + V)), 0.0), specExp * 0.64) * mix(1.15, 0.20, rough);

    // Razor luminous cylindrical Fresnel edge separating dark sapphire ice crisply from abyssal cryo-vault
    float graze = pow(1.0 - ndv, 3.6);
    float rightSide = smoothstep(-0.18, 0.82, dot(N, camRightW));
    float leftSide = smoothstep(0.18, -0.82, dot(N, camRightW));
    vec3 rimChroma = mix(
      vec3(0.52, 0.90, 1.0) * (0.85 + leftSide * 0.75),
      uWarmTint * 1.65,
      rightSide * uWarmRim * 0.90
    );
    float bevelEdge = smoothstep(0.755, 0.812, vUv.y) * smoothstep(0.875, 0.812, vUv.y);
    float crownRimGlow = bevelEdge * (0.58 + 0.95 * pow(1.0 - ndv, 1.65)) * (0.68 + 0.42 * uBeamGlow);

    vec3 specTotal =
      envRefl * (0.10 + F * 1.15) +
      uSunCol * sKey * 0.34 +
      uWarmTint * sRight * (0.10 + 0.78 * uWarmRim) +
      vec3(0.60, 0.92, 1.0) * sLeft * 0.58 +
      rimChroma * graze * (0.62 + 0.48 * (1.0 - frost * 0.42)) +
      vec3(0.88, 0.97, 1.0) * crownRimGlow;

    float rimeDust = smoothstep(-2.58, -2.97, vLocal.y) * smoothstep(0.38, 0.86, mNoise3(vLocal * 13.0));
    vec3 col = mix(refracted, envRefl, F * 0.42) + specTotal + vec3(0.84, 0.96, 1.0) * rimeDust * 0.11;

    float fogAmt = heightFogFactor(uCamPos, vWorld, uFogDensity * 0.42, uFogHeight, uFogBase);
    col = mix(col, uFogCol, fogAmt);

    o = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

export const s02BubbleSeal = {
  id: "bubble-seal",
  title: "The Depth Seal",
  medium: "world",
  hud: "auto",
  narrative: {
    role: "mechanism",
    connector: "HOW",
    question: "Polar snow falls loose and open — how can it preserve ancient air for 800,000 years?",
    claim:
      "Overburden weight compresses porous firn into sealed air bubbles (~10% volume) near ~100 m, then dissolves those bubbles into transparent air-hydrate crystals below 700–1,200 m.",
    evidence:
      "EPICA Dome C (3,270 m core, −54.5 °C): ~100 m bubble close-off, ~10% trapped gas by volume, 700–1,200 m air-hydrate transition, refracting light cleanly once bubbles vanish.",
    source: "EPICA Dome C / Concordia Station verified glaciological record (approximate depth ranges)",
    callback:
      "Circular core cross-section carries the borehole seal aperture from Scene 1 into Scene 3's cross-polarized thin section.",
  },
  // Bold variable beat pacing (CV ~ 0.36): brisk hook -> measured compaction -> crisp pressure drop -> quiet hold
  beats: [
    { dur: 3.4, hold: 1.8, page: "0–80 m" },
    { dur: 5.4, hold: 2.2, page: "~100 m" },
    { dur: 2.6, hold: 1.6, page: "700–1,200 m" },
    { dur: 7.4, hold: 3.2, page: "3,270 m" },
  ],
  notes: [
    "Fresh snowfall at Concordia Station is mostly open air sitting at minus 54.5 degrees Celsius. Over centuries, burial compacts snowflakes into granular, interconnected firn—still breathing freely with the surface sky. (Hold quietly for two seconds before sealing.)",
    "Only around one hundred meters down do the last microscopic pores pinch shut. Because compaction takes centuries, every sealed pocket traps an authentic, pressurized sample of ancient air—roughly ten percent of the ice's volume near close-off—bracketed by faint dark bands of windblown dust and volcanic ash. (Pause briefly on the dark volcanic seam.)",
    "Wait—go deeper and a paradox appears. Between roughly seven hundred and twelve hundred meters of overburden weight, the bubbles disappear altogether. The gas has not leaked out; molecules of air are forced straight into the crystal lattice as transparent air-hydrate clathrates.",
    "That transparency turns the bottom kilometers of the 3,270-meter EPICA Dome C core into a pressure vault spanning roughly eight hundred thousand years. (Pause. Optional: drag vertically on the core to move the pressure horizon, or sideways to turn the light through the hydrate crystals.)",
  ],

  create(ctx) {
    const { gfx, audio } = ctx;

    const stage = ctx.stage({
      fov: 35,
      near: 0.18,
      far: 68,
      ibl: "none",
      env: "darkroom",
      envIntensity: 1.15,
      specularAA: 0.72,
      samples: 4,
      aa: "fxaa",
      shadow: {
        size: 2048,
        extent: 9.0,
        near: 1.0,
        far: 34,
        dir: [-0.46, 0.72, -0.52],
        target: [0, -2.0, 0.8],
        dist: 14,
        bias: 0.0005,
        radius: 2.4,
        auto: true,
      },
      fog: {
        color: 0x02070e,
        density: 0.028,
        height: 0.24,
        base: FLOOR_Y,
        sunColor: 0x4dbce0,
        sunExp: 5.5,
        sunStrength: 0.28,
      },
    });

    stage.setLight({
      dir: [-0.46, 0.72, -0.52],
      color: [0.84, 0.95, 1.0],
      intensity: 2.55,
      sky: [0.10, 0.20, 0.31],
      ground: [0.02, 0.05, 0.08],
      rim: [0.42, 0.82, 0.98],
      bounceColor: [0.10, 0.42, 0.60],
      bounceStrength: 0.30,
    });

    // 1. Deep obsidian-glacial backdrop anchored seamlessly behind the core axis
    const bgPass = gfx.pass(BACKDROP_FRAG, {
      uFw: new THREE.Vector3(0, 0, -1),
      uRt: new THREE.Vector3(1, 0, 0),
      uUp: new THREE.Vector3(0, 1, 0),
      uCamPos: new THREE.Vector3(0, 1, 8),
      uTan: 0.32,
      uAsp: 16 / 9,
      uBeatTime: 0,
      uZenith: new THREE.Color(0x0b1f33),
      uMid: new THREE.Color(0x2d6285),
      uSlitTint: new THREE.Color(0xcdebfb),
      uWarmTint: new THREE.Color(0xf0923b),
      uSlitSpread: 0.34,
      uSlitPower: 0.96,
      uWarmSide: 0.0,
      uWarmDirX: 1.0,
      uCopySide: 1.0,
    });

    const renderBg = (targetRt, activeCam) => {
      stage.cameraBasis(activeCam, bgPass.u);
      bgPass.render(targetRt);
    };

    const refl = stage.reflection({ planeY: FLOOR_Y, scale: 0.5 });

    const uCoreInvMat = { value: new THREE.Matrix4() };
    const uCoreSpin = { value: 0 };
    const uSealY = { value: -2.2 };
    const uCollapseY = { value: -4.1 };
    const uCompact = { value: 0.78 };
    const uFirnLift = { value: 1.0 };
    const uHydrateClarity = { value: 0.0 };
    const uWarmRim = { value: 0.05 };
    const uClathrateSpark = { value: 0.15 };
    const uFrontPulse = { value: 0.0 };
    const uBeamGlow = { value: 1.0 };
    const uBeamTint = { value: new THREE.Color(0x88dcf8) };
    const uWarmTint = { value: new THREE.Color(0xf59d45) };
    const uCausticFocus = { value: 0.18 };
    const uCausticDir = { value: new THREE.Vector2(0.0, 1.0) };

    // 2. Honed frosted cryo-basalt floor slab (flipWinding: true so normal faces +Y upward!)
    const floorGeo = createParametricSurface(
      64,
      64,
      (u, v) => {
        const ang = u * TAU;
        const r = lerp(0.02, 24.0, v * v);
        return [r * Math.cos(ang), FLOOR_Y, r * Math.sin(ang)];
      },
      { flipWinding: true }
    );
    const floorMat = stage.material({
      extraFrag: GLSL_MATH + GLSL_MEDIUM + GLSL_OPTICS,
      uniforms: {
        uReflMap: refl.uReflMap,
        uReflMatrix: refl.uReflMatrix,
        uBeamTint,
        uWarmTint,
        uWarmRim,
        uCausticFocus,
        uBeamGlow,
        uCausticDir,
      },
      surface: `
        vec2 p = vWorld.xz;
        float r = length(p);
        float ang = atan(p.y, p.x);

        float macroFrost = mFbm2(p * 0.42 + vec2(2.3, -1.7), 4);
        float midFrost = mFbm2(p * 1.85 + macroFrost * 1.2, 3);
        float frostRing = smoothstep(4.8, 1.45, r) * 0.30;
        float frost = clamp(smoothstep(0.46, 0.79, macroFrost * 0.70 + midFrost * 0.30 + frostRing) * 0.80, 0.0, 0.85);
        float basaltTone = mFbm2(p * 1.4, 3) - 0.5;

        // Seamless radial edge fade dissolves the circular floor into deep cryo-vault darkness (set alpha via material below)
        float ring1 = aaLine(r - 2.38, 0.0085);
        float ring2 = aaLine(r - 3.65, 0.0075);
        float ring3 = aaLine(r - 5.25, 0.0065);
        float spoke = aaLine(sin(ang * 4.0) * r, 0.006) * smoothstep(2.35, 2.48, r) * smoothstep(5.30, 5.10, r);
        float groove = clamp(max(max(ring1, ring2), max(ring3, spoke * 0.45)), 0.0, 1.0);

        float horizonFade = smoothstep(21.5, 7.8, r);
        vec3 stoneCol = vec3(0.010, 0.019, 0.030) * (1.0 + basaltTone * 0.30) * horizonFade;
        vec3 frostCol = vec3(0.11, 0.21, 0.30) * (0.82 + midFrost * 0.34) * horizonFade;
        s.albedo = mix(stoneCol, frostCol, frost * 0.36) * (1.0 - groove * 0.45);
        s.roughness = clamp(mix(0.14, 0.64, frost) + basaltTone * 0.04 + (1.0 - horizonFade) * 0.32, 0.11, 0.94);
        s.metallic = mix(0.22, 0.04, frost) * horizonFade;

        vec3 nBase = mPerturbNormal3(vWorld, vec3(0.0, 1.0, 0.0), mix(1.9, 6.2, frost), mix(0.009, 0.034, frost));
        s.normal = nBase;
        s.ao = (smoothstep(1.32, 2.65, r) * 0.74 + 0.26) * mix(0.05, 1.0, horizonFade);

        // Softened planar reflection of the illuminated core cylinder on the cold honed basalt table
        vec4 rProj = uReflMatrix * vec4(vWorld, 1.0);
        vec2 rUvC = clamp(rProj.xy / max(rProj.w, 1e-4) + nBase.xz * mix(0.006, 0.032, frost), 0.003, 0.997);
        vec3 reflSharp = texture(uReflMap, rUvC).rgb;
        vec3 reflBlur = (
          texture(uReflMap, clamp(rUvC + vec2(0.0045, 0.003), 0.003, 0.997)).rgb +
          texture(uReflMap, clamp(rUvC - vec2(0.0045, 0.003), 0.003, 0.997)).rgb +
          texture(uReflMap, clamp(rUvC + vec2(-0.003, 0.006), 0.003, 0.997)).rgb +
          texture(uReflMap, clamp(rUvC - vec2(-0.003, 0.006), 0.003, 0.997)).rgb
        ) * 0.25;
        vec3 V = normalize(uCamPos - vWorld);
        float fres = fresnelSchlick(max(dot(nBase, V), 0.0), 0.075);
        float reflFade = smoothstep(13.5, 1.85, r) * mix(0.86, 0.22, frost);
        vec3 reflTerm = mix(reflSharp, reflBlur, smoothstep(0.12, 0.56, frost)) * (0.34 + fres * 1.15) * reflFade;

        // Refracted cylindrical-lens caustic fan sweeping gracefully toward the viewer side across the floor
        vec2 cDir = normalize(uCausticDir);
        vec2 cSide = vec2(cDir.y, -cDir.x);
        float fwd = dot(p, cDir) - 1.38;
        float lat = dot(p, cSide);
        float fwdPos = max(fwd, 0.0);
        float fanWidth = 0.92 + fwdPos * mix(0.76, 0.42, uCausticFocus);
        float fanEnv = exp(-pow(lat / fanWidth, 2.0)) * smoothstep(0.0, 0.65, fwdPos) * exp(-fwdPos * 0.22);
        vec2 cUv = vec2(lat / max(fanWidth, 0.3) * 4.4, fwdPos * 1.15);
        float warp = mFbm2(cUv * 0.72 + vec2(0.0, -uTime * 0.06), 3) * 3.8;
        float cw1 = sin(cUv.x * 2.5 + warp);
        float cw2 = cos(cUv.x * 4.6 - cUv.y * 1.7 + warp * 0.65);
        float filaments = pow(clamp(1.0 - abs(cw1), 0.0, 1.0), mix(1.8, 5.4, uCausticFocus))
                        + pow(clamp(1.0 - abs(cw2), 0.0, 1.0), mix(2.0, 6.6, uCausticFocus)) * 0.72;
        float cusps = exp(-pow((abs(lat) - fanWidth * 0.68) / (0.26 + fwdPos * 0.065), 2.0)) * mix(0.24, 1.18, uCausticFocus);
        float causticVal = fanEnv * (0.20 + filaments * mix(0.32, 1.28, uCausticFocus) + cusps);
        vec3 causticTint = mix(uBeamTint, uWarmTint, smoothstep(-0.3, 1.7, lat) * uWarmRim * 0.46);

        float skirtGlow = exp(-pow((r - 2.02) * 1.18, 2.0)) * 0.24 * uBeamGlow;
        float grooveGlow = groove * (0.09 + causticVal * 0.34 + skirtGlow * 0.45) * smoothstep(6.8, 1.9, r);

        s.emissive = (reflTerm
          + causticTint * causticVal * (0.72 + 0.50 * frost) * uBeamGlow
          + uBeamTint * skirtGlow
          + vec3(0.46, 0.84, 0.98) * grooveGlow) * smoothstep(20.0, 8.2, r);
        s.alpha = smoothstep(22.0, 9.2, r);
      `,
    }, { transparent: true, depthWrite: true });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.userData.noShadow = true;
    stage.add(floorMesh);

    // 3. Smooth derivative-free milled dark anodized titanium hardware (zero 2x2 quad speckle at 200% zoom)
    const metalMat = stage.material({
      extraFrag: GLSL_MATH,
      surface: `
        float ang = atan(vWorld.z, vWorld.x);
        float brush = mNoise2(vec2(ang * 9.0, vWorld.y * 38.0)) * 0.65 + mNoise2(vec2(vWorld.x * 4.2, vWorld.z * 4.2)) * 0.35;
        float r = length(vWorld.xz);
        float coldZone = smoothstep(${FLOOR_Y + 0.68}, ${FLOOR_Y + 0.24}, vWorld.y) * smoothstep(1.66, 1.18, r);
        float rime = coldZone * smoothstep(0.44, 0.84, mNoise3(vWorld * 9.5));
        vec3 ti = vec3(0.072, 0.092, 0.114) * (0.86 + brush * 0.28);
        s.albedo = mix(ti, vec3(0.56, 0.78, 0.90), rime * 0.42);
        s.roughness = mix(0.28 + (brush - 0.5) * 0.08, 0.68, rime);
        s.metallic = mix(0.86, 0.14, rime);
        s.ao = smoothstep(${FLOOR_Y - 0.02}, ${FLOOR_Y + 0.18}, vWorld.y) * 0.52 + 0.48;
      `,
    });
    const clampMesh = new THREE.Mesh(buildBaseClampGeometry(), metalMat);
    const guideRodsMesh = new THREE.Mesh(buildGuideRodsGeometry(), metalMat);
    guideRodsMesh.userData.noShadow = true;
    stage.add(clampMesh, guideRodsMesh);

    // 32 instanced machined hex cryo-bolts anchoring the lower clamp flange
    const rng = seededRandom(800000);
    const boltGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.032, 6);
    const boltMat = stage.material({
      instanced: true,
      surface: `
        s.albedo = vec3(0.42, 0.50, 0.58);
        s.roughness = 0.22;
        s.metallic = 0.94;
      `,
    });
    const bolts = createInstancedField(
      boltGeo,
      boltMat,
      32,
      (i, _c, api) => {
        const ringInner = i < 16;
        const idx = i % 16;
        const ang = (idx / 16) * TAU;
        const r = ringInner ? 1.40 : 1.73;
        const y = ringInner ? FLOOR_Y + 0.455 : FLOOR_Y + 0.122;
        api.pos(Math.cos(ang) * r, y, Math.sin(ang) * r).rot(0, ang, 0);
      },
      { extraAttrs: {}, castShadow: false }
    );
    boltGeo.dispose();
    stage.add(bolts);

    // Delicate open C-shaped optical pressure caliper + twin razor slit emitters
    const caliperGroup = new THREE.Group();
    const caliperMesh = new THREE.Mesh(buildCaliperGeometry(), metalMat);
    caliperMesh.userData.noShadow = true;
    caliperGroup.add(caliperMesh);

    const uEmitterCol = { value: new THREE.Color(0x8be9ff) };
    const uEmitterGlow = { value: 1.0 };
    const emitterMat = stage.material({
      uniforms: { uEmitterCol, uEmitterGlow },
      surface: `
        s.albedo = vec3(0.04);
        s.roughness = 0.22;
        s.emissive = uEmitterCol * uEmitterGlow * 2.6;
      `,
    });
    const slitGeo = new THREE.BoxGeometry(0.02, 0.012, 0.12);
    for (const side of [-1, 1]) {
      const slit = new THREE.Mesh(slitGeo, emitterMat);
      slit.position.set(side * 1.304, 0.0, 0.02);
      slit.userData.noShadow = true;
      caliperGroup.add(slit);
    }
    stage.add(caliperGroup);

    // 4. View-aligned feathered collimated Ronchi optical scrim tucked strictly behind the core for Pass-2 refraction
    const uRonchiMix = { value: 0.05 };
    const uCollimatorIntensity = { value: 1.05 };
    const uCollimatorAmber = { value: 0.08 };
    const collimatorMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      vertexShader: `precision highp float;
        in vec3 position; in vec2 uv;
        uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
        out vec2 vUv; out vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: COLLIMATOR_FRAG,
      uniforms: {
        uBeamCol: uBeamTint,
        uAmberCol: uWarmTint,
        uBeamIntensity: uCollimatorIntensity,
        uRonchiMix,
        uAmberMix: uCollimatorAmber,
        uCollapseY,
      },
    });
    const collimatorPivot = new THREE.Group();
    const collimatorPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 9.6), collimatorMat);
    collimatorPlane.position.set(0, FLOOR_Y + 4.75, -2.65);
    collimatorPlane.userData.noShadow = true;
    collimatorPivot.add(collimatorPlane);
    stage.add(collimatorPivot);

    // 5. Hushed receding curved subterranean cryo-vault baffle ribs emerging out of deep darkfield
    // Keep subterranean colonnade fins strictly underground (B1..B3) so B0 reads as pure open Antarctic mist
    const uFinAlpha = { value: 0.0 };
    const finGeo = new THREE.BoxGeometry(0.24, 18.0, 1.35);
    const finMat = stage.material(
      {
        instanced: true,
        extraFrag: GLSL_MATH,
        uniforms: { uFinAlpha },
        surface: `
          float g = mTriplanarFbm(vWorld, vNormal, 0.28);
          s.albedo = vec3(0.016, 0.032, 0.052) * (0.80 + g * 0.40);
          s.roughness = 0.54;
          s.metallic = 0.30;
          s.ao = smoothstep(${FLOOR_Y}, ${FLOOR_Y + 2.8}, vWorld.y) * 0.62 + 0.38;
          s.alpha = uFinAlpha;
        `,
      },
      { transparent: true, depthWrite: true }
    );
    const vaultFins = createInstancedField(
      finGeo,
      finMat,
      30,
      (i, _c, api) => {
        const t = i / 29;
        const ang = lerp(-Math.PI * 0.94, -Math.PI * 0.06, t);
        // Wide unobstructed optical corridor behind monolith across all camera yaw angles
        if (Math.abs(ang + Math.PI * 0.5) < 0.48) return false;
        const r = 13.6 + (i % 2) * 0.55;
        api
          .pos(Math.cos(ang) * r, FLOOR_Y + 8.6, Math.sin(ang) * r - 1.2)
          .rot(0, -ang + Math.PI * 0.5 + (ang < -Math.PI * 0.5 ? 0.30 : -0.30), 0);
      },
      { extraAttrs: {}, castShadow: false, receiveShadow: false }
    );
    finGeo.dispose();
    vaultFins.userData.noShadow = true;
    stage.add(vaultFins);

    // 6. 380 cleaved angular cryo-ice micro-chips resting on the basalt floor around the titanium clamp
    const chipGeo = new THREE.OctahedronGeometry(0.048, 0);
    const chipMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA;",
      varyings: "out vec4 vInst;",
      uniforms: { uBeamTint },
      displace: "vInst = aInstA;",
      surface: `
        s.albedo = mix(vec3(0.28, 0.58, 0.74), vec3(0.76, 0.90, 0.98), vInst.x);
        s.roughness = mix(0.14, 0.40, vInst.y);
        s.metallic = 0.0;
        s.sss = 0.75;
        s.sssCol = uBeamTint;
        s.emissive = uBeamTint * (0.025 + 0.065 * vInst.z);
        s.ao = 0.68;
      `,
    });
    const chips = createInstancedField(
      chipGeo,
      chipMat,
      320,
      (_i, c, api) => {
        const ang = rng() * TAU;
        const r = 1.88 + Math.pow(rng(), 2.05) * 2.15;
        const sc = (0.28 + Math.pow(rng(), 2.3) * 1.25) * smoothRange(4.15, 1.88, r);
        api
          .pos(Math.cos(ang) * r, FLOOR_Y + sc * 0.011, Math.sin(ang) * r)
          .rot(rng() * TAU, rng() * TAU, rng() * TAU)
          .scale(sc * (0.7 + rng() * 0.85), sc * (0.22 + rng() * 0.32), sc * (0.7 + rng() * 0.85))
          .attr("aInstA", c, rng(), rng(), smoothRange(3.4, 1.9, r) * rng(), 0);
      },
      { extraAttrs: { aInstA: 4 }, castShadow: false }
    );
    chipGeo.dispose();
    stage.add(chips);

    // 7. 460 instanced drifting hexagonal diamond-dust snow platelets (dense in polar firn Beat 0, poised later)
    const uFlakeDensity = { value: 1.0 };
    const flakeGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.0045, 6);
    const flakeMat = stage.material({
      instanced: true,
      attributes: "in vec4 aInstA; in vec4 aInstB;",
      varyings: "out vec4 vInstA; out float vFade;",
      uniforms: { uFlakeDensity, uWarmRim, uWarmTint },
      displace: `
        vInstA = aInstA;
        float t = uTime * (0.24 + aInstA.y * 0.30) + aInstA.x * 6.2831;
        float fallSpan = 8.8;
        float yWrap = mod(aInstB.y - uTime * (0.14 + aInstA.y * 0.16) - (${FLOOR_Y}), fallSpan) + (${FLOOR_Y}) + 0.18;
        vec3 wpOff = vec3(sin(t * 0.78 + aInstB.z) * 0.24, yWrap - aInstB.y, cos(t * 0.65 + aInstB.x) * 0.22);
        float rx = t * 1.1;
        float rz = t * 0.78 + aInstA.z * 6.28;
        float cx = cos(rx), sx = sin(rx);
        float cz = cos(rz), sz = sin(rz);
        pos.yz = mat2(cx, -sx, sx, cx) * pos.yz;
        pos.xy = mat2(cz, -sz, sz, cz) * pos.xy;
        float keep = smoothstep(aInstA.w, aInstA.w + 0.18, uFlakeDensity);
        pos *= keep;
        pos += wpOff;
        vFade = keep * smoothstep(${FLOOR_Y + 0.18}, ${FLOOR_Y + 0.95}, yWrap) * smoothstep(5.6, 4.3, yWrap);
      `,
      surface: `
        if (vFade < 0.02) discard;
        vec3 V = normalize(uCamPos - vWorld);
        vec3 N = normalize(vNormal);
        float glint = pow(max(abs(dot(N, normalize(uSunDir + V))), 0.0), 20.0);
        float warmGlint = pow(max(abs(dot(N, normalize(vec3(0.88, 0.2, -0.32) + V))), 0.0), 16.0) * uWarmRim;
        s.albedo = vec3(0.76, 0.92, 1.0);
        s.roughness = 0.18;
        s.emissive = (vec3(0.56, 0.88, 1.0) * (0.28 + glint * 2.4) + uWarmTint * warmGlint * 2.1) * vFade;
      `,
    });
    const flakes = createInstancedField(
      flakeGeo,
      flakeMat,
      460,
      (_i, c, api) => {
        const ang = rng() * TAU;
        const r = 1.62 + Math.pow(rng(), 0.76) * 6.2;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r * 0.88 + 0.2;
        const y = FLOOR_Y + 0.25 + rng() * 8.4;
        const sc = 0.36 + Math.pow(rng(), 2.0) * 1.12;
        api
          .pos(x, y, z)
          .scale(sc)
          .attr("aInstA", c, rng(), rng(), rng(), rng() * 0.80)
          .attr("aInstB", c, x, y, z, 0);
      },
      { extraAttrs: { aInstA: 4, aInstB: 4 }, castShadow: false, receiveShadow: false }
    );
    flakeGeo.dispose();
    flakes.userData.noShadow = true;
    stage.add(flakes);

    const bokehDust = stage.dust({
      count: 170,
      bounds: [10.5, 8.2, 7.2],
      center: [0, 0.4, 0.5],
      size: 0.032,
      color: 0xaee6ff,
      opacity: 0.26,
      drift: 0.14,
      seed: 3270,
      goboLit: false,
      cocStrength: 3.6,
      maxPointPx: 18,
      energyBoost: 1.65,
    });

    // 8. Flagship Hero Ice-Core Monolith (Pass 2 two-pass Snell refraction + 48-step interior raymarch)
    const coreGeo = buildIceCoreGeometry(176, 148);
    const coreMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: ICE_CORE_VERT,
      fragmentShader: ICE_CORE_FRAG,
      uniforms: {
        ...stage.sharedUniforms,
        uViewMat: { value: new THREE.Matrix4() },
        uCoreInvMat,
        uCoreSpin,
        uSealY,
        uCollapseY,
        uCompact,
        uFirnLift,
        uHydrateClarity,
        uWarmRim,
        uClathrateSpark,
        uFrontPulse,
        uBeamGlow,
        uBeamTint,
        uWarmTint,
      },
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.userData.refractive = true;
    coreMesh.userData.castShadow = true;
    stage.add(coreMesh);

    // 9. Declarative 4-beat Catmull-Rom cinema camera rig (each beat frames a distinct scale & silhouette)
    const director = stage.director(
      [
        // B0: Crisp upper-crown study framing the jagged frosted firn top cleanly right-of-center
        { beat: 0, at: 0.0, pos: [-2.18, 2.38, 7.35], target: [-0.94, 2.02, 0.0], fov: 35, roll: -0.010, focus: [0, 2.1, 0.5], aperture: 0.0005, maxBlur: 0.005 },
        { beat: 0, at: 3.4, pos: [-1.72, 2.12, 6.75], target: [-0.92, 1.94, 0.0], fov: 34, roll: -0.005, focus: [0, 1.98, 0.55], aperture: 0.00055, maxBlur: 0.0052, ease: ease.io3 },
        // B1: Compaction track downward showcasing gleaming TIR air bubbles & dark volcanic ash seams
        { beat: 1, at: 5.4, pos: [-1.88, 0.48, 7.15], target: [-1.02, 0.42, 0.0], fov: 33, roll: 0.0, focus: [0, 0.45, 0.65], aperture: 0.00065, maxBlur: 0.0056, ease: ease.io3 },
        // B2: Tight macro diagonal tilt putting the overburden collapse boundary cleanly LEFT-of-center
        { beat: 2, at: 2.6, pos: [1.38, -0.28, 5.20], target: [1.08, 0.06, 0.0], fov: 30, roll: 0.014, focus: [0, 0.12, 0.85], aperture: 0.00075, maxBlur: 0.0060, ease: ease.io4 },
        // B3: Monumental full-monolith gallery pullback showing crown headroom, bolted clamp, mirror reflection & caustic fan
        { beat: 3, at: 7.4, pos: [-2.12, 1.72, 15.25], target: [-1.18, -0.58, 0.0], fov: 35, roll: 0.0, focus: [0, -0.1, 0.4], aperture: 0.00044, maxBlur: 0.0044, ease: ease.io3 },
      ],
      {
        beats: s02BubbleSeal.beats,
        spline: true,
        hand: { amp: 0.016, speed: 0.38, rot: 0.0012 },
      }
    );

    // 10. Restrained 2D Editorial Typography Overlay (tracking in em units; all sizes >= 20px; 0 3D CanvasTextures)
    const ov = ctx.overlay();

    // Beat 0 — Loose firn hook
    const b0Eye = ctx.text("EPICA DOME C · 3,270 M CORE", {
      x: 118,
      y: 352,
      size: 20,
      font: "mono",
      color: "#8ed6ef",
      tracking: 0.10,
    });
    const b0Title = ctx.text("Snow falls loose.\nHow does old air stay?", {
      x: 118,
      y: 400,
      size: 64,
      font: "serif",
      color: "#f4f9fc",
      leading: 1.18,
    });
    const b0Rule = new ctx.Rect({ x: 118, y: 576, w: 60, h: 1.5, color: "#7ccde8" });
    b0Rule.alpha(0);
    const b0Sub = ctx.text("−54.5 °C · porous firn", {
      x: 118,
      y: 602,
      size: 21,
      font: "mono",
      color: "#c2e2f0",
      tracking: 0.04,
    });

    // Beat 1 — ~100 m bubble close-off
    const b1Num = ctx.text("~100 m", {
      x: 118,
      y: 372,
      size: 76,
      font: "display",
      color: "#e2f8ff",
      tracking: -0.025,
    });
    const b1Title = ctx.text("Air channels pinch shut\ninto sealed bubbles.", {
      x: 118,
      y: 484,
      size: 46,
      font: "serif",
      color: "#f2f8fc",
      leading: 1.20,
    });
    const b1Rule = new ctx.Rect({ x: 118, y: 622, w: 60, h: 1.5, color: "#6fd1ec" });
    b1Rule.alpha(0);
    const b1Sub = ctx.text("~10% ancient air by volume", {
      x: 118,
      y: 648,
      size: 21,
      font: "mono",
      color: "#9adbee",
      tracking: 0.035,
    });

    // Beat 2 — 700–1,200 m overburden hydrate dissolution (anchored right against dark negative-fill vault)
    const b2Num = ctx.text("700–1,200 m", {
      x: 1126,
      y: 368,
      size: 56,
      font: "display",
      color: "#ffdfb0",
      tracking: -0.02,
    });
    const b2Title = ctx.text("Crushing weight dissolves\nbubbles into crystal.", {
      x: 1126,
      y: 466,
      size: 46,
      font: "serif",
      color: "#f5f9fc",
      leading: 1.20,
    });
    const b2Rule = new ctx.Rect({ x: 1126, y: 604, w: 60, h: 1.5, color: "#f0b068" });
    b2Rule.alpha(0);
    const b2Sub = ctx.text("transparent air-hydrate phase", {
      x: 1126,
      y: 630,
      size: 21,
      font: "mono",
      color: "#a8ddef",
      tracking: 0.035,
    });

    // Beat 3 — Calm museum final hold (63 non-space chars total incl. gauge endpoints & cue)
    const b3Title = ctx.text("Nothing vanished.\nIce locked the sky.", {
      x: 118,
      y: 388,
      size: 66,
      font: "serif",
      color: "#f5f9fc",
      leading: 1.18,
    });
    const b3Rule = new ctx.Rect({ x: 118, y: 570, w: 64, h: 1.5, color: "#7cd2ec" });
    b3Rule.alpha(0);
    const b3Sub = ctx.text("~800,000 years.", {
      x: 118,
      y: 598,
      size: 28,
      font: "serifIt",
      color: "#b3e2f4",
    });
    const b3Hint = ctx.text("DRAG DEPTH", {
      x: 118,
      y: 938,
      size: 20,
      font: "mono",
      color: "#8dc6dd",
      tracking: 0.12,
    });

    // Whisper-thin architectural right-edge borehole depth ruler (pure Rect hairlines + 2 endpoint labels)
    const gaugeX = 1796;
    const gaugeY0 = 248;
    const gaugeY1 = 792;
    const gaugeH = gaugeY1 - gaugeY0;
    const gaugeTrack = new ctx.Rect({ x: gaugeX, y: gaugeY0, w: 1.5, h: gaugeH, color: "#6faac2" });
    const gaugeFill = new ctx.Rect({ x: gaugeX - 0.25, y: gaugeY0, w: 2.0, h: 1, color: "#9ce8ff" });
    const gaugeTicks = [
      new ctx.Rect({ w: 10, h: 1.5, color: "#8cc4da" }),
      new ctx.Rect({ w: 13, h: 1.5, color: "#7fe0fa" }), // ~100 m close-off notch
      new ctx.Rect({ w: 13, h: 1.5, color: "#f4bd7b" }), // 700-1,200 m hydrate notch
      new ctx.Rect({ w: 10, h: 1.5, color: "#8cc4da" }),
    ];
    const gaugeNeedle = new ctx.Rect({ w: 26, h: 2.5, color: "#ffdca8" });
    const gaugeTopLbl = ctx.text("0 m", {
      x: gaugeX - 18,
      y: gaugeY0 - 12,
      size: 20,
      font: "mono",
      color: "#b3dae9",
      align: "right",
    });
    const gaugeBotLbl = ctx.text("3,270 m", {
      x: gaugeX - 18,
      y: gaugeY1 - 12,
      size: 20,
      font: "mono",
      color: "#b3dae9",
      align: "right",
    });

    ov.add(
      b0Eye,
      b0Title,
      b0Rule,
      b0Sub,
      b1Num,
      b1Title,
      b1Rule,
      b1Sub,
      b2Num,
      b2Title,
      b2Rule,
      b2Sub,
      b3Title,
      b3Rule,
      b3Sub,
      b3Hint,
      gaugeTrack,
      gaugeFill,
      ...gaugeTicks,
      gaugeNeedle,
      gaugeTopLbl,
      gaugeBotLbl
    );

    // Interactive exploration state (strictly deterministic outside Beat 3 pointer gesture)
    let userEngaged = false;
    let dragging = false;
    let lastPx = 0;
    let lastPy = 0;
    let targetDepthNorm = 0.62;
    let smoothDepthNorm = 0.62;
    let targetSpinOff = 0;
    let smoothSpinOff = 0;
    let hoverX = 0;
    let hoverY = 0;
    let smoothHoverX = 0;
    let smoothHoverY = 0;
    let lastBeatIdx = -1;

    // Distinct theatrical polarities per beat: frosty pale alpine slate -> crevasse teal -> obsidian amber -> gallery cobalt
    const cZen0 = new THREE.Color(0x091c2f);
    const cZen1 = new THREE.Color(0x030c17);
    const cZen2 = new THREE.Color(0x010409);
    const cZen3 = new THREE.Color(0x02070e);

    const cMid0 = new THREE.Color(0x326a8f);
    const cMid1 = new THREE.Color(0x0b3a54);
    const cMid2 = new THREE.Color(0x051426);
    const cMid3 = new THREE.Color(0x08273d);

    const cSlit0 = new THREE.Color(0xd2eefc);
    const cSlit1 = new THREE.Color(0x6bdaf8);
    const cSlit2 = new THREE.Color(0x4bcbf5);
    const cSlit3 = new THREE.Color(0x6fd9f8);

    const cFog0 = new THREE.Color(0x081a2c);
    const cFog1 = new THREE.Color(0x030c17);
    const cFog2 = new THREE.Color(0x010409);
    const cFog3 = new THREE.Color(0x02070e);

    const tmpColor = new THREE.Color();

    return {
      enter() {
        userEngaged = false;
        dragging = false;
        targetDepthNorm = 0.62;
        smoothDepthNorm = 0.62;
        targetSpinOff = 0;
        smoothSpinOff = 0;
        hoverX = 0;
        hoverY = 0;
        smoothHoverX = 0;
        smoothHoverY = 0;
        lastBeatIdx = -1;
      },

      pointer(kind, px, py, s) {
        if (!s || s.beat < 3) {
          dragging = false;
          return false;
        }
        hoverX = clamp((px / 1920) * 2 - 1, -1, 1);
        hoverY = clamp((py / 1080) * 2 - 1, -1, 1);

        if (kind === "down") {
          const inCoreOrGauge = px >= 560 && px <= 1860 && py >= 80 && py <= 990;
          if (!inCoreOrGauge) return false;
          dragging = true;
          userEngaged = true;
          lastPx = px;
          lastPy = py;
          if (px >= 1700) {
            targetDepthNorm = clamp((py - gaugeY0) / gaugeH, 0.04, 0.96);
          }
          ctx.sfx("click", { gain: 0.22, pitch: 1.25 });
          return true;
        }
        if (kind === "move" && dragging) {
          const dx = px - lastPx;
          const dy = py - lastPy;
          lastPx = px;
          lastPy = py;
          targetSpinOff += dx * 0.0046;
          targetDepthNorm = clamp(targetDepthNorm + dy / 540, 0.04, 0.96);
          return true;
        }
        if (kind === "up") {
          const was = dragging;
          dragging = false;
          return was;
        }
        return false;
      },

      update(s) {
        if (s.beat !== lastBeatIdx) {
          if (lastBeatIdx >= 0 && s.dir >= 0) {
            if (s.beat === 1) ctx.sfx("sub", { gain: 0.34, pitch: 0.92 });
            if (s.beat === 2) ctx.sfx("impact", { gain: 0.38, pitch: 0.72 });
            if (s.beat === 3) ctx.sfx("chime", { gain: 0.24, pitch: 0.88 });
          }
          if (s.beat < 3) {
            userEngaged = false;
            dragging = false;
          }
          lastBeatIdx = s.beat;
        }

        const p0 = ease.out3(s.p[0]);
        const p1 = ease.io3(s.p[1]);
        const p2 = ease.io4(s.p[2]);
        const p3 = ease.io3(s.p[3]);

        const dt = Math.min(s.dt || 0.016, 0.05);
        const allowInteract = s.beat >= 3;
        if (allowInteract && userEngaged) {
          const kDamp = damp(7.5, dt);
          smoothDepthNorm = lerp(smoothDepthNorm, targetDepthNorm, kDamp);
          smoothSpinOff = lerp(smoothSpinOff, targetSpinOff, kDamp);
        } else {
          smoothDepthNorm = 0.62;
          smoothSpinOff = 0;
        }
        smoothHoverX = allowInteract ? lerp(smoothHoverX, hoverX, damp(4.5, dt)) : 0;
        smoothHoverY = allowInteract ? lerp(smoothHoverY, hoverY, damp(4.5, dt)) : 0;

        let sealY = lerp(-2.25, 1.98, p1);
        sealY = lerp(sealY, 2.38, p2);
        sealY = lerp(sealY, 2.12, p3);

        let collapseY = lerp(-4.15, -3.35, p1);
        collapseY = lerp(collapseY, 0.14, p2);
        collapseY = lerp(collapseY, 0.05, p3);

        let hydrateClarity = lerp(0.0, 0.10, p1);
        hydrateClarity = lerp(hydrateClarity, 1.0, smoothRange(0.06, 0.78, s.p[2]));

        let compact = lerp(0.76, 1.04, p1);
        compact = lerp(compact, 1.18, p2);
        compact = lerp(compact, 1.12, p3);

        let gaugePos = lerp(0.08, 0.24, p1);
        gaugePos = lerp(gaugePos, 0.62, p2);
        gaugePos = lerp(gaugePos, 0.66, p3);

        if (allowInteract && userEngaged) {
          const d = smoothDepthNorm;
          sealY = lerp(3.45, -1.95, clamp(d * 1.45, 0, 1));
          collapseY = lerp(2.65, -2.55, d);
          hydrateClarity = smoothRange(0.06, 0.26, d);
          compact = lerp(0.78, 1.22, d);
          gaugePos = d;
        }

        uSealY.value = sealY;
        uCollapseY.value = collapseY;
        uCompact.value = compact;
        uFirnLift.value = lerp(1.05, 0.22, p1) * (1.0 - p2 * 0.45);
        uHydrateClarity.value = hydrateClarity;
        uWarmRim.value = clamp(lerp(0.04, 0.22, p1) + p2 * 0.96 - p3 * 0.44, 0.04, 1.2);
        uClathrateSpark.value = clamp(lerp(0.1, 0.28, p1) + p2 * 1.38 - p3 * 0.12, 0.1, 1.6);
        uFrontPulse.value = clamp(
          smoothRange(0.18, 0.72, s.p[1]) * 0.30 +
            Math.sin(clamp(s.p[2], 0, 1) * Math.PI * 0.85) * 0.92 +
            smoothRange(0.0, 0.8, s.p[2]) * 0.48,
          0,
          1.35
        );
        uBeamGlow.value = lerp(1.06, 1.08, p1) + p2 * 0.26 - p3 * 0.04;
        uCausticFocus.value = clamp(lerp(0.16, 0.52, p1) + p2 * 0.48, 0.14, 1.0);
        uRonchiMix.value = clamp(lerp(0.04, 0.45, p1) + p2 * 0.55, 0.04, 1.0);
        uCollimatorIntensity.value = lerp(1.05, 1.18, p1) + p2 * 0.32 - p3 * 0.02;
        uCollimatorAmber.value = uWarmRim.value * 0.98;
        uFlakeDensity.value = clamp(lerp(1.0, 0.48, p1) - p2 * 0.26 + p3 * 0.10, 0.20, 1.0);

        const baseSpin =
          0.16 + p0 * 0.14 + p1 * 0.42 + p2 * 0.58 + p3 * 0.36 + Math.sin(s.t * 0.14) * 0.05;
        const totalSpin = baseSpin + smoothSpinOff + smoothHoverX * 0.16;
        coreMesh.rotation.y = totalSpin;
        coreMesh.updateMatrixWorld(true);
        uCoreInvMat.value.copy(coreMesh.matrixWorld).invert();
        uCoreSpin.value = totalSpin;

        const caliperVis = smoothRange(0.08, 0.46, s.p[1]);
        const targetCalY = lerp(sealY, collapseY, smoothRange(0.0, 0.45, s.p[2]));
        caliperGroup.position.y = clamp(targetCalY, FLOOR_Y + 0.65, 2.38);
        caliperGroup.visible = caliperVis > 0.01;
        caliperGroup.scale.setScalar(lerp(1.07, 1.0, caliperVis));
        guideRodsMesh.visible = caliperVis > 0.01;
        const finFade = smoothRange(0.08, 0.62, s.p[1]);
        uFinAlpha.value = finFade;
        vaultFins.visible = finFade > 0.01;
        uEmitterCol.value.set(0x7be4ff).lerp(uWarmTint.value, uWarmRim.value * 0.64);
        uEmitterGlow.value = caliperVis * (0.68 + uFrontPulse.value * 0.65);

        director.update(s, {
          offsetPos: [smoothHoverX * 0.44, -smoothHoverY * 0.24, 0],
        });
        coreMat.uniforms.uViewMat.value.copy(stage.cam.matrixWorldInverse);

        // Keep feathered backlit Ronchi scrim aligned cleanly behind the cylinder optical axis
        const camYaw = Math.atan2(stage.cam.position.x, stage.cam.position.z);
        collimatorPivot.rotation.y = camYaw;
        uCausticDir.value.set(Math.sin(camYaw + 0.18), Math.cos(camYaw + 0.18));

        // Backdrop polarity & controlled darkfield halo spread
        tmpColor.copy(cZen0).lerp(cZen1, p1).lerp(cZen2, p2).lerp(cZen3, p3);
        bgPass.u.uZenith.value.copy(tmpColor);
        tmpColor.copy(cMid0).lerp(cMid1, p1).lerp(cMid2, p2).lerp(cMid3, p3);
        bgPass.u.uMid.value.copy(tmpColor);
        tmpColor.copy(cSlit0).lerp(cSlit1, p1).lerp(cSlit2, p2).lerp(cSlit3, p3);
        bgPass.u.uSlitTint.value.copy(tmpColor);
        uBeamTint.value.copy(tmpColor);

        bgPass.u.uSlitSpread.value = lerp(0.38, 0.21, p1) * lerp(1.0, 0.72, p2) * lerp(1.0, 0.92, p3);
        bgPass.u.uSlitPower.value = lerp(0.98, 0.76, p1) * lerp(1.0, 0.66, p2) * lerp(1.0, 0.94, p3);
        bgPass.u.uWarmSide.value = uWarmRim.value;
        // Negative az corresponds to screen-right given sinAz = rdXZ.x * toAxis.y - rdXZ.y * toAxis.x
        bgPass.u.uWarmDirX.value = -1.0;
        // Negative-fill dark pocket sits on left (+1) during B0/B1/B3 and flips right (-1) during B2
        bgPass.u.uCopySide.value = lerp(1.0, -1.0, p2) * (1.0 - p3) + p3;
        bgPass.u.uBeatTime.value = s.t;

        tmpColor.copy(cFog0).lerp(cFog1, p1).lerp(cFog2, p2).lerp(cFog3, p3);
        stage.setLight({
          dir: [-0.46 + smoothHoverX * 0.34, 0.72 - p2 * 0.16 + p3 * 0.08 - smoothHoverY * 0.14, -0.52],
          color: [lerp(0.92, 0.78, p1) + p2 * 0.18, lerp(0.96, 0.94, p1), 1.0],
          intensity: lerp(2.85, 2.55, p1) + p2 * 0.50,
          sky: [lerp(0.18, 0.08, p1), lerp(0.32, 0.18, p1), lerp(0.46, 0.30, p1)],
          rim: [
            lerp(0.58, 0.36, p1) + p2 * 0.52 - p3 * 0.26,
            lerp(0.88, 0.82, p1) - p2 * 0.10 + p3 * 0.08,
            lerp(1.0, 0.98, p1) - p2 * 0.38 + p3 * 0.24,
          ],
          fogColor: tmpColor,
          fogDensity: lerp(0.022, 0.028, p1) + p2 * 0.008 - p3 * 0.007,
        });

        bokehDust.setOpacity(lerp(0.36, 0.24, p1) - p2 * 0.06 + p3 * 0.04);

        audio.param("wind", lerp(0.54, 0.10, p1) * (1.0 - p2 * 0.7));
        audio.param("hum", lerp(0.12, 0.42, p1) + p2 * 0.26 - p3 * 0.12);
        audio.param("tension", p2 * 0.56 * (1.0 - p3 * 0.72));

        // Editorial typography transitions with descender-safe cleanRise
        const b0Out = smoothRange(0.0, 0.26, s.p[1]);
        b0Eye.show(smoothRange(0.04, 0.30, s.p[0]), { q: b0Out, style: "fade", stagger: 0.18 });
        b0Title.show(smoothRange(0.10, 0.48, s.p[0]), { q: b0Out, style: cleanRise, by: "line", stagger: 0.24 });
        const b0RuleK = smoothRange(0.28, 0.56, s.p[0]);
        b0Rule.set(118, 576, 60 * b0RuleK, 1.5).alpha(b0RuleK * (1.0 - b0Out) * 0.80);
        b0Sub.show(smoothRange(0.32, 0.62, s.p[0]), { q: b0Out, style: "fade", stagger: 0.16 });

        const b1Out = smoothRange(0.0, 0.24, s.p[2]);
        b1Num.show(smoothRange(0.20, 0.52, s.p[1]), { q: b1Out, style: cleanRise, stagger: 0.22 });
        b1Title.show(smoothRange(0.30, 0.64, s.p[1]), { q: b1Out, style: cleanRise, by: "line", stagger: 0.24 });
        const b1RuleK = smoothRange(0.44, 0.72, s.p[1]);
        b1Rule.set(118, 622, 60 * b1RuleK, 1.5).alpha(b1RuleK * (1.0 - b1Out) * 0.82);
        b1Sub.show(smoothRange(0.48, 0.76, s.p[1]), { q: b1Out, style: "fade", stagger: 0.16 });

        const b2Out = smoothRange(0.0, 0.24, s.p[3]);
        b2Num.show(smoothRange(0.18, 0.52, s.p[2]), { q: b2Out, style: cleanRise, stagger: 0.20 });
        b2Title.show(smoothRange(0.28, 0.64, s.p[2]), { q: b2Out, style: cleanRise, by: "line", stagger: 0.24 });
        const b2RuleK = smoothRange(0.42, 0.72, s.p[2]);
        b2Rule.set(1126, 604, 60 * b2RuleK, 1.5).alpha(b2RuleK * (1.0 - b2Out) * 0.85);
        b2Sub.show(smoothRange(0.46, 0.78, s.p[2]), { q: b2Out, style: "fade", stagger: 0.16 });

        b3Title.show(smoothRange(0.20, 0.56, s.p[3]), { style: cleanRise, by: "line", stagger: 0.26 });
        const b3RuleK = smoothRange(0.40, 0.68, s.p[3]);
        b3Rule.set(118, 570, 64 * b3RuleK, 1.5).alpha(b3RuleK * 0.84);
        b3Sub.show(smoothRange(0.44, 0.74, s.p[3]), { style: "fade", by: "word", stagger: 0.22 });
        b3Hint.show(smoothRange(0.62, 0.90, s.p[3]), { style: "fade", stagger: 0.14 });

        const gaugeVis = clamp(
          smoothRange(0.26, 0.62, s.p[1]) * (1.0 - smoothRange(0.0, 0.22, s.p[2])) +
            smoothRange(0.32, 0.68, s.p[3]),
          0,
          1
        );
        const needleY = gaugeY0 + gaugePos * gaugeH;
        gaugeTrack.set(gaugeX, gaugeY0, 1.5, gaugeH).alpha(gaugeVis * 0.30);
        gaugeFill.set(gaugeX - 0.25, gaugeY0, 2.0, Math.max(2, gaugePos * gaugeH)).alpha(gaugeVis * 0.78);
        const tickFracs = [0, 0.24, 0.62, 1.0];
        const tickWidths = [10, 13, 13, 10];
        for (let i = 0; i < gaugeTicks.length; i++) {
          gaugeTicks[i]
            .set(gaugeX - tickWidths[i] + 1, gaugeY0 + tickFracs[i] * gaugeH - 0.75, tickWidths[i], 1.5)
            .alpha(gaugeVis * 0.72);
        }
        gaugeNeedle.set(gaugeX - 16, needleY - 1.25, 28, 2.5).alpha(gaugeVis * 0.96);
        gaugeTopLbl.show(gaugeVis, { style: "fade", stagger: 0 });
        gaugeBotLbl.show(gaugeVis, { style: "fade", stagger: 0 });
      },

      render(out, s) {
        refl.render([floorMesh, chips], renderBg);

        stage.render(out, s, {
          bgPass: { render: (targetRt) => renderBg(targetRt, stage.cam) },
          post: {
            ao: 0.62,
            aoRadius: 1.0,
            aoBias: 0.045,
            exposure: 1.12,
            bloom: 0.32,
            threshold: 0.90,
            halation: 0.24,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.10,
            saturation: 1.12,
            vignette: 0.22,
            grain: 0.014,
            ca: 0.0005,
            time: s.t,
          },
        });

        ov.render(out);
      },

      dispose() {
        coreGeo.dispose();
        coreMat.dispose();
        floorGeo.dispose();
        clampMesh.geometry.dispose();
        guideRodsMesh.geometry.dispose();
        caliperMesh.geometry.dispose();
        slitGeo.dispose();
        collimatorPlane.geometry.dispose();
        collimatorMat.dispose();
        bolts.geometry.dispose();
        vaultFins.geometry.dispose();
        chips.geometry.dispose();
        flakes.geometry.dispose();
        b0Rule.dispose();
        b1Rule.dispose();
        b2Rule.dispose();
        b3Rule.dispose();
        gaugeTrack.dispose();
        gaugeFill.dispose();
        for (const tk of gaugeTicks) tk.dispose();
        gaugeNeedle.dispose();
        bgPass.dispose();
        stage.dispose();
      },
    };
  },
};
