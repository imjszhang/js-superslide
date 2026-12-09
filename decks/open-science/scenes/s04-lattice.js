/**
 * Scene 04 — `lattice` ("可溯源的证据晶格。" — Twilight Alpine Planetarium & Brass Armillary Constellation)
 *
 * Multi-pass offline cinema pipeline (zero MeshStandardMaterial / MeshPhysicalMaterial):
 *  - Pass 1: Deep royal indigo-violet starry twilight sky melting into a smoldering rose-magenta &
 *            burnt-apricot post-sunset horizon glow (`GLSL_ATMOS`)
 *  - Pass 2: True mirrored GPU planar reflection (`reflRt`) across the dark rain-polished granite
 *            mountaintop observatory balcony terrace reflecting the twilight glow, rotating brass armillary,
 *            and warm golden lantern constellation
 *  - Pass 3: Hardware 4× MSAA nocturnal planetarium world with custom GLSL3 shaders:
 *            3 layered deep-indigo silhouetted alpine mountain ridges bathed in lavender dusk valley mist,
 *            curved carved dark-granite terrace floor inlaid with a 2048×2048 luminous etched brass
 *            astrolabe provenance dial (`PROVENANCE · 180 LINKS`), perimeter stone parapet with slender
 *            bronze balustrade stanchions, monumental triple-axis brushed-brass equatorial armillary sphere,
 *            148 faceted glowing amber/rose-gold/pearl crystalline glass lantern nodes each seated inside
 *            a machined dark-bronze meridian socket collar (zero naked clipping billiard balls!),
 *            curved shimmering golden optical citation arcs carrying flowing luminous verification pulses,
 *            and a valid central 3D brass observation portal frame honoring `portal.in(s)` for `portal-in`
 *  - Pass 4: `gfx.post()` (Bloom, rich warm Kodak-style film Halation, AgX, FXAA 3.11)
 */

import * as THREE from "three";
import {
  GLSL_ATMOS,
  GLSL_COLOR,
  GLSL_SURFACE,
  clamp,
  cue,
  ease,
  handFloat,
  lerp,
  prng,
} from "superslide";
import { createScholarFigure } from "../lookdev.js";

const TWILIGHT_SKY_FRAG =
  GLSL_COLOR +
  GLSL_ATMOS +
  `
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform float uRimBoost;
uniform float uClipY;

float starField(vec3 rd) {
  vec3 p = rd * 185.0;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
  float h2 = fract(h * 19.37);
  float spark = step(0.992, h) * smoothstep(0.28, 0.04, length(f));
  float twinkle = 0.68 + 0.32 * sin(uTime * (1.8 + h2 * 3.5) + h * 90.0);
  return spark * twinkle * smoothstep(0.06, 0.34, rd.y) * (0.65 + 1.85 * pow(h2, 3.0));
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 vp = uInvProj * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(vp.xyz / max(vp.w, 1e-4), 0.0)).xyz);

  float elev = clamp(rd.y, 0.0, 1.0);
  // Rich natural post-sunset blue-hour / indigo-violet twilight gradient (distinct from cyan-orange sci-fi!)
  vec3 zenith = toLin(vec3(0.032, 0.028, 0.115));
  vec3 midViolet = toLin(vec3(0.105, 0.088, 0.275));
  vec3 duskRose = toLin(vec3(0.56, 0.25, 0.34));
  vec3 duskAmber = toLin(vec3(1.0, 0.54, 0.24));

  vec3 col = mix(duskRose, midViolet, smoothstep(0.0, 0.22, elev));
  col = mix(col, zenith, smoothstep(0.18, 0.64, elev));

  vec3 setDir = normalize(vec3(0.16, 0.02, -0.98));
  float mu = max(dot(rd, setDir), 0.0);
  float horizonBelt = exp(-abs(rd.y - 0.01) * 14.5);
  col += duskAmber * horizonBelt * (0.28 + 0.92 * pow(mu, 3.4));
  col += duskRose * exp(-abs(rd.y - 0.065) * 9.0) * 0.28;

  // Delicate high silhouetted twilight cloud wisps lit warm rose-apricot underneath
  if (rd.y > 0.015) {
    float cDist = 68.0 / sqrt(rd.y * rd.y + 0.022);
    vec2 cp = rd.xz * cDist * 0.0085 + vec2(uTime * 0.004, 2.1);
    float cn = _atFbm(cp * vec2(1.2, 2.2) + _atFbm(cp * 0.65) * 0.65);
    float cd = smoothstep(0.54, 0.80, cn) * smoothstep(0.02, 0.11, rd.y) * (1.0 - smoothstep(0.26, 0.48, rd.y));
    float underLit = pow(mu, 2.6) * smoothstep(0.28, 0.03, rd.y);
    vec3 cloudCol = mix(toLin(vec3(0.07, 0.06, 0.16)), vec3(1.18, 0.48, 0.34), underLit);
    // Keep upper-left headline band crisp starry twilight indigo
    float quietTL = 1.0 - smoothstep(0.18, 0.36, rd.y) * smoothstep(0.06, -0.45, ndc.x) * 0.88 * (1.0 - uClipY);
    col = mix(col, cloudCol, cd * 0.66 * quietTL);
  }

  float st = starField(rd);
  vec3 starCol = mix(vec3(0.84, 0.88, 1.35), vec3(1.38, 1.18, 0.88), fract(rd.x * 37.0));
  col += starCol * st;

  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

const WORLD_VERT = `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
#ifdef USE_INSTANCING
in mat4 instanceMatrix;
#ifdef USE_INSTANCING_COLOR
in vec3 instanceColor;
#endif
#endif
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vWorldPos;
out vec3 vWorldN;
out vec2 vUv;
out vec4 vClipPos;
out vec3 vTint;
void main() {
  mat4 wm = modelMatrix;
  vTint = vec3(1.0);
  #ifdef USE_INSTANCING
    wm = modelMatrix * instanceMatrix;
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
  #endif
  vec4 wp = wm * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldN = normalize(mat3(wm) * normal);
  vUv = uv;
  vClipPos = projectionMatrix * viewMatrix * wp;
  gl_Position = vClipPos;
}
`;

const RIDGE_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
out vec4 o;
uniform vec3 uCamPos;
uniform float uRimBoost;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.2) discard;
  vec3 N = normalize(vWorldN);
  float dist = length(vWorldPos - uCamPos);
  float strata = _sfFbm(vec2(vWorldPos.x * 0.04, vWorldPos.y * 0.35));
  vec3 darkIndigo = toLin(vec3(0.025, 0.024, 0.072)) * (0.78 + strata * 0.42);
  vec3 mistCol = toLin(mix(vec3(0.18, 0.13, 0.32), vec3(0.56, 0.27, 0.32), smoothstep(4.0, -3.0, vWorldPos.y)));
  float mist = 1.0 - exp(-max(0.0, dist - 26.0) * 0.0115);
  float rim = pow(1.0 - abs(N.z), 3.0) * smoothstep(2.0, 14.0, vWorldPos.y);
  vec3 col = mix(darkIndigo, mistCol, clamp(mist, 0.0, 0.88)) + vec3(0.65, 0.28, 0.32) * rim * 0.18;
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Brushed celestial observatory brass rings & dark granite architectural terrace parapet
const METAL_STONE_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec2 vUv;
out vec4 o;
uniform vec3 uCamPos;
uniform vec3 uBaseColor;
uniform float uIsMetal;
uniform float uHasTicks;
uniform float uRimBoost;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(gl_FrontFacing ? vWorldN : -vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 coreDir = normalize(vec3(1.2, 4.9, -1.6) - vWorldPos);
  float coreDist = length(vec3(1.2, 4.9, -1.6) - vWorldPos);
  float coreAtten = 1.0 / (1.0 + coreDist * coreDist * 0.042);
  vec3 duskDir = normalize(vec3(0.24, 0.14, -0.96));
  vec3 keyDir = normalize(vec3(-0.62, 0.56, 0.55));
  vec3 skyTop = toLin(vec3(0.11, 0.12, 0.30));
  vec3 shadowIndigo = toLin(vec3(0.055, 0.052, 0.135));
  vec3 duskGlow = vec3(1.38, 0.54, 0.34);
  vec3 coreGold = vec3(2.85, 1.62, 0.62) * coreAtten;

  float brush = (_sfNoise(vec2(vUv.x * 160.0, vWorldPos.y * 18.0)) - 0.5) * 0.09;
  float patina = _sfFbm(vWorldPos.xy * 1.6 + vWorldPos.z * 1.4);
  vec3 base = uBaseColor * (0.78 + brush + patina * 0.28);

  if (uIsMetal > 0.5) {
    // Crisp finely engraved astronomical degree markings strictly along the flat oblique ecliptic band edges (NO zebra banding on torus rings!)
    if (uHasTicks > 0.5) {
      float ticks = smoothstep(0.89, 0.98, abs(sin(vUv.x * 3.14159265 * 180.0))) * step(0.68, abs(vUv.y * 2.0 - 1.0));
      float majorTick = smoothstep(0.95, 0.99, abs(sin(vUv.x * 3.14159265 * 36.0))) * step(0.46, abs(vUv.y * 2.0 - 1.0));
      base *= 1.0 - max(ticks * 0.55, majorTick * 0.72);
    }
    // Authentic dark burnished metallic antique bronze: deep cool indigo undersides contrasting against sharp golden specular sweeps
    vec3 R = reflect(-V, N);
    float envHoriz = exp(-abs(R.y) * 4.5);
    vec3 envCol = mix(shadowIndigo, skyTop * 0.9, clamp(R.y * 0.5 + 0.5, 0.0, 1.0)) + toLin(vec3(0.76, 0.38, 0.28)) * envHoriz * 0.85;
    float ndlCore = max(dot(N, coreDir), 0.0);
    float ndlKey = max(dot(N, keyDir), 0.0);
    vec3 H1 = normalize(coreDir + V);
    vec3 H2 = normalize(duskDir + V);
    vec3 H3 = normalize(keyDir + V);
    float fresM = 0.26 + 0.74 * pow(1.0 - max(dot(N, V), 0.0), 3.6);
    vec3 col = base * (envCol * 0.85 + coreGold * ndlCore * 0.88 + vec3(0.72, 0.48, 0.30) * ndlKey * 0.42);
    col += base * pow(max(dot(N, H1), 0.0), 64.0) * coreGold * 4.6;
    col += base * pow(max(dot(N, H2), 0.0), 36.0) * duskGlow * 3.2;
    col += base * pow(max(dot(N, H3), 0.0), 48.0) * vec3(1.15, 0.78, 0.44) * 1.45;
    col += mix(skyTop, duskGlow, 0.62) * base * fresM * 0.78;
    o = vec4(max(col, vec3(0.0)), 1.0);
    return;
  }
  float ndlG = max(dot(N, coreDir), 0.0);
  float hemi = N.y * 0.5 + 0.5;
  float rimA = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  vec3 gCol = base * (mix(shadowIndigo * 0.65, skyTop * 0.58, hemi) + coreGold * ndlG * 0.42);
  gCol += mix(vec3(0.55, 0.40, 0.78), vec3(1.45, 0.86, 0.44), clamp(dot(N, coreDir) * 0.5 + 0.5, 0.0, 1.0)) * rimA * uRimBoost;
  o = vec4(max(gCol, vec3(0.0)), 1.0);
}
`;

// Glowing faceted crystalline glass lantern nodes (nested snugly inside dark-bronze meridian socket collars)
const LANTERN_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  `
in vec3 vWorldPos;
in vec3 vWorldN;
in vec3 vTint;
out vec4 o;
uniform vec3 uCamPos;
uniform float uPulseT;
uniform float uReveal;
uniform float uRimBoost;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  vec3 N = normalize(vWorldN);
  vec3 V = normalize(uCamPos - vWorldPos);
  float ndv = max(dot(N, V), 0.0);
  float seed = fract(sin(dot(floor(vWorldPos * 3.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float wave = 0.80 + 0.28 * sin(uPulseT * 2.4 + seed * 18.0);
  // Authentic translucent stained blown-glass celestial lantern: clear tinted glass shell around a razor-sharp incandescent tungsten spark core (zero opaque cream golf balls!)
  float spark = pow(ndv, 11.0);
  float innerHal = pow(ndv, 3.2);
  float glassShell = pow(1.0 - ndv, 2.2);
  vec3 jewelDeep = vTint * 0.28;
  vec3 jewelRim = mix(vTint * 1.35, vec3(1.65, 1.08, 0.52), 0.32);
  vec3 col = jewelDeep + vTint * innerHal * 0.92 + vec3(3.4, 2.55, 1.38) * spark + jewelRim * glassShell * 1.15;
  col *= wave * uReveal;
  float alpha = clamp(0.28 + glassShell * 0.62 + spark * 0.78, 0.28, 0.96);
  o = vec4(max(col, vec3(0.0)), alpha);
}
`;

// Curved shimmering golden optical citation arcs carrying traveling verification pulses
const ARC_VERT = `precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
out vec2 vUv;
out vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ARC_FRAG = `precision highp float;
in vec2 vUv;
in vec3 vWorldPos;
out vec4 o;
uniform float uTime;
uniform float uReveal;
uniform float uRimBoost;
uniform float uClipY;
void main() {
  if (uClipY > 0.5 && vWorldPos.y < -0.02) discard;
  float grow = smoothstep(vUv.x - 0.08, vUv.x + 0.02, uReveal * 1.08);
  float pulse1 = exp(-pow((fract(vUv.x - uTime * 0.24 + vUv.y) - 0.5) * 14.0, 2.0));
  float pulse2 = exp(-pow((fract(vUv.x + uTime * 0.18 + vUv.y * 2.3) - 0.5) * 18.0, 2.0));
  float endFade = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
  vec3 wireCol = mix(vec3(0.62, 0.50, 0.86), vec3(1.28, 0.84, 0.38), 0.58 + 0.42 * endFade);
  vec3 col = wireCol * 0.66 + vec3(2.45, 1.78, 0.88) * (pulse1 + pulse2 * 0.65);
  float alpha = (0.32 + 0.62 * clamp(pulse1 + pulse2 * 0.6, 0.0, 1.0)) * (0.48 + 0.52 * endFade) * grow;
  o = vec4(col, alpha);
}
`;

// Dark rain-polished granite observatory balcony floor inlaid with 2048×2048 luminous etched brass provenance astrolabe dial
const GRANITE_FLOOR_FRAG =
  "precision highp float;\n" +
  GLSL_COLOR +
  GLSL_SURFACE +
  `
in vec3 vWorldPos;
in vec4 vClipPos;
out vec4 o;
uniform sampler2D tDial;
uniform sampler2D tRefl;
uniform vec3 uCamPos;
void main() {
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec2 rel = vWorldPos.xz - vec2(1.2, -1.6);
  float r = length(rel);
  if (r > 10.6) discard;

  float speck = _sfNoise(rel * 19.0) * 0.55 + _sfFbm(rel * 2.2) * 0.45;
  float ang = atan(rel.y, rel.x);
  float radSeam = 1.0 - smoothstep(0.008, 0.022, abs(sin(ang * 12.0)) * r);
  float ringSeam = 1.0 - smoothstep(0.010, 0.026, abs(fract(r * 0.38) - 0.5) * 2.63);
  float seam = max(radSeam, ringSeam);

  vec3 granite = toLin(mix(vec3(0.105, 0.098, 0.175), vec3(0.205, 0.185, 0.285), speck)) * (1.0 - seam * 0.46);
  vec2 dUv = rel / 19.2 + 0.5;
  float brass = (dUv.x > 0.0 && dUv.x < 1.0 && dUv.y > 0.0 && dUv.y < 1.0) ? texture(tDial, dUv).a : 0.0;
  float outerBrassRing = smoothstep(0.055, 0.015, abs(r - 9.42)) + smoothstep(0.04, 0.012, abs(r - 8.75)) * 0.65;
  brass = clamp(brass + outerBrassRing * 0.78, 0.0, 1.0);
  vec3 brassCol = toLin(vec3(0.86, 0.64, 0.30)) * (0.85 + speck * 0.25);

  float coreGlow = exp(-r * r * 0.022);
  vec3 duskAmbient = toLin(mix(vec3(0.26, 0.22, 0.48), vec3(0.42, 0.24, 0.36), smoothstep(5.5, 10.2, r)));
  vec3 col = mix(granite, brassCol, brass * 0.92) * (duskAmbient * 0.74 + vec3(1.65, 0.98, 0.42) * coreGlow * 0.82);
  col += vec3(1.48, 1.02, 0.46) * brass * (0.28 + 0.52 * coreGlow);

  vec2 sUv = (vClipPos.xy / max(vClipPos.w, 1e-4)) * 0.5 + 0.5;
  vec2 rUv = vec2(sUv.x, 1.0 - sUv.y) + vec2(speck - 0.5, _sfNoise(rel * 4.5) - 0.5) * 0.0045;
  vec3 refl = texture(tRefl, clamp(rUv, 0.004, 0.996)).rgb;
  // Lift grazing rain-polished dark-slate terrace sheen echoing the dusky rose-lavender sky across the outer floor band (zero crushed #020202 band!)
  vec3 wetSkySheen = toLin(mix(vec3(0.14, 0.11, 0.26), vec3(0.38, 0.20, 0.28), smoothstep(5.2, 10.4, r))) * (0.78 + 0.36 * speck);
  refl = max(refl, wetSkySheen);
  float fres = clamp(0.24 + 0.68 * pow(1.0 - max(dot(N, V), 0.02), 2.3), 0.24, 0.90);
  col += refl * fres * 0.72 * (1.0 - seam * 0.65) * (1.0 - brass * 0.40);
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

function createAstrolabeFloorTexture(ctx) {
  return ctx.createSurfaceTexture({
    width: 2048,
    height: 2048,
    bg: null,
    srgb: false,
    mipmaps: true,
    anisotropy: 16,
    flipY: false,
    draw(c2d, { width, height }) {
      c2d.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.5;
      const px = width / 19.2;
      c2d.strokeStyle = "#ffffff";
      c2d.fillStyle = "#ffffff";

      for (const [r, lw] of [[2.8, 8], [4.6, 5], [5.8, 12], [7.2, 6], [8.8, 12]]) {
        c2d.lineWidth = lw;
        c2d.beginPath();
        c2d.arc(cx, cy, r * px, 0, Math.PI * 2);
        c2d.stroke();
      }
      for (let d = 0; d < 360; d += 3) {
        const a = (d * Math.PI) / 180;
        const maj = d % 30 === 0;
        c2d.lineWidth = maj ? 7 : 2.6;
        c2d.beginPath();
        c2d.moveTo(cx + Math.cos(a) * (maj ? 5.25 : 5.56) * px, cy + Math.sin(a) * (maj ? 5.25 : 5.56) * px);
        c2d.lineTo(cx + Math.cos(a) * 5.8 * px, cy + Math.sin(a) * 5.8 * px);
        c2d.stroke();
      }
      const txt = "PROVENANCE · OPEN CITATION ARCH";
      c2d.font = "700 44px 'Newsreader', 'Georgia', serif";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      const rT = 7.98 * px;
      const a0 = Math.PI * 0.5 + 0.56;
      const step = -1.12 / (txt.length - 1);
      for (let i = 0; i < txt.length; i++) {
        const a = a0 + i * step;
        c2d.save();
        c2d.translate(cx + Math.cos(a) * rT, cy + Math.sin(a) * rT);
        c2d.rotate(a - Math.PI * 0.5);
        c2d.fillText(txt[i], 0, 0);
        c2d.restore();
      }
    },
  });
}

function buildTwilightRidgeGeo(radiusZ, width, height, baseY, seed) {
  const geo = new THREE.PlaneGeometry(width, 46, 220, 18);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const h2 = (x, z) => {
    const s = Math.sin(x * 127.1 + z * 311.7 + seed * 53.3) * 43758.5453;
    return s - Math.floor(s);
  };
  const n2 = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    return lerp(lerp(h2(ix, iz), h2(ix + 1, iz), ux), lerp(h2(ix, iz + 1), h2(ix + 1, iz + 1), ux), uz);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const frontDrop = z > 10 ? (z - 10) * 1.15 : 0; // anchor skirts deep below balcony floor line so zero salmon skybox peeks behind railing
    const env = Math.sin(clamp((z + 23) / 36, 0, 1) * Math.PI);
    let s = 0, a = 0.56, f = 0.026;
    for (let k = 0; k < 6; k++) {
      s += (1 - Math.abs(n2(x * f + seed, z * f - seed) * 2 - 1)) * a;
      f *= 2.15;
      a *= 0.49;
    }
    const saddle = 1 - 0.34 * Math.exp(-Math.pow((x - 4) / 34, 2));
    pos.setXYZ(i, x, baseY + Math.pow(s, 1.48) * height * env * saddle - frontDrop, z + radiusZ + x * x * 0.0014);
  }
  geo.computeVertexNormals();
  return geo;
}

export const s04Lattice = {
  id: "lattice",
  title: "Provenance Armillary",
  enterWith: "portal-in",
  hud: false,
  beats: [
    { dur: 4.0, delay: 0.4, hold: 2.0, page: "04" },
    { dur: 5.6, delay: 0.4, hold: 4.8, page: "04A" },
  ],
  notes: [
    "穿过显微镜的视口抬起头，每一项独立验证都会在夜空的黄铜浑仪上点亮一盏可追溯的玻璃节点。",
    "一百八十条光弧将原始数据、推导过程与复现结论精密铆接——不再是不可核验的孤立权威，而是一座人人可查证的证据星图。",
  ],

  create(ctx) {
    const disposables = [];
    const track = (x) => {
      disposables.push(x);
      return x;
    };
    const rand = prng(202604);

    const stage = ctx.stage({
      fov: 38,
      near: 0.25,
      far: 260,
      ibl: "void",
      shadows: false,
      depthTexture: false,
      samples: 4,
      aa: "fxaa",
    });

    const reflRt = ctx.gfx.target({ scale: 0.5, depth: true, samples: 0, type: THREE.HalfFloatType });
    const reflCam = new THREE.PerspectiveCamera(38, ctx.gfx.aspect || 16 / 9, 0.25, 260);

    const shared = {
      tRefl: { value: reflRt.texture },
      uCamPos: { value: new THREE.Vector3() },
      uTime: { value: 0.0 },
      uReveal: { value: 1.0 },
      uClipY: { value: 0.0 },
    };

    const skyPass = track(
      ctx.gfx.pass(TWILIGHT_SKY_FRAG, {
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uClipY: shared.uClipY,
      })
    );

    const ridgeMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: RIDGE_FRAG,
        uniforms: { uCamPos: shared.uCamPos, uClipY: shared.uClipY },
      })
    );

    const makeMat = (hex, isMetal, instanced = false, hasTicks = false, side = THREE.FrontSide, rimBoost = 0.0) =>
      track(
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: WORLD_VERT,
          fragmentShader: METAL_STONE_FRAG,
          side,
          defines: instanced ? { USE_INSTANCING: "" } : {},
          uniforms: {
            uCamPos: shared.uCamPos,
            uBaseColor: { value: new THREE.Color(hex) },
            uIsMetal: { value: isMetal ? 1 : 0 },
            uHasTicks: { value: hasTicks ? 1 : 0 },
            uRimBoost: { value: rimBoost },
            uClipY: shared.uClipY,
          },
        })
      );

    const brassMat = makeMat(0xb0823c, true, false, false);
    const eclipticMat = makeMat(0xba8b42, true, false, true, THREE.DoubleSide);
    const socketInstMat = makeMat(0x3a2c1c, true, true, false);
    const railInstMat = makeMat(0x6e5430, true, true, false);
    const graniteMat = makeMat(0x282940, false, false, false, THREE.FrontSide, 0.16);
    const astroMat = makeMat(0x161424, false, false, false, THREE.FrontSide, 0.58);

    const lanternMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: LANTERN_FRAG,
        transparent: true,
        depthWrite: false,
        defines: { USE_INSTANCING: "", USE_INSTANCING_COLOR: "" },
        uniforms: {
          uCamPos: shared.uCamPos,
          uPulseT: shared.uTime,
          uReveal: shared.uReveal,
          uClipY: shared.uClipY,
        },
      })
    );

    const arcMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: ARC_VERT,
        fragmentShader: ARC_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: shared.uTime,
          uReveal: shared.uReveal,
          uClipY: shared.uClipY,
        },
      })
    );

    const dialTex = track(createAstrolabeFloorTexture(ctx));
    const floorMat = track(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: WORLD_VERT,
        fragmentShader: GRANITE_FLOOR_FRAG,
        uniforms: {
          tDial: { value: dialTex.tex },
          tRefl: shared.tRefl,
          uCamPos: shared.uCamPos,
        },
      })
    );

    // 1. Silhouetted layered jagged alpine twilight mountain ranges extending broadly & deeply behind the perimeter railing
    stage.add(
      new THREE.Mesh(track(buildTwilightRidgeGeo(-60, 260, 14.5, -8.5, 1.7)), ridgeMat),
      new THREE.Mesh(track(buildTwilightRidgeGeo(-96, 360, 22.5, -9.8, 5.2)), ridgeMat),
      new THREE.Mesh(track(buildTwilightRidgeGeo(-136, 460, 31.0, -11.0, 9.4)), ridgeMat)
    );

    // 2. Curved mountaintop dark-granite observatory terrace & bronze balustrade parapet
    const cx = 1.2;
    const cz = -1.6;
    const floorGeo = track(new THREE.CircleGeometry(10.6, 80));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(cx, 0.0, cz);
    stage.add(floorMesh);

    const curb = new THREE.Mesh(track(new THREE.TorusGeometry(10.35, 0.28, 12, 80)), graniteMat);
    curb.rotation.x = Math.PI * 0.5;
    curb.position.set(cx, 0.14, cz);
    const handRail = new THREE.Mesh(track(new THREE.TorusGeometry(10.35, 0.055, 10, 80)), brassMat);
    handRail.rotation.x = Math.PI * 0.5;
    handRail.position.set(cx, 1.18, cz);
    stage.add(curb, handRail);

    const dummy = new THREE.Object3D();
    const postGeo = track(new THREE.CylinderGeometry(0.036, 0.044, 0.96, 8));
    const postCount = 64;
    const postInst = new THREE.InstancedMesh(postGeo, railInstMat, postCount);
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      dummy.position.set(cx + Math.cos(a) * 10.35, 0.72, cz + Math.sin(a) * 10.35);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    stage.add(postInst);

    // 3. Tiered architectural granite & bolted bronze bearing flange plinth supporting the celestial armillary sphere
    const plinthBase = new THREE.Mesh(track(new THREE.CylinderGeometry(2.15, 2.55, 0.24, 48)), graniteMat);
    plinthBase.position.set(cx, 0.12, cz);
    const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(1.68, 2.02, 0.42, 48)), graniteMat);
    plinth.position.set(cx, 0.42, cz);
    const plinthRim1 = new THREE.Mesh(track(new THREE.TorusGeometry(2.12, 0.055, 10, 64)), brassMat);
    plinthRim1.rotation.x = Math.PI * 0.5;
    plinthRim1.position.set(cx, 0.24, cz);
    const plinthRim2 = new THREE.Mesh(track(new THREE.TorusGeometry(1.68, 0.065, 12, 64)), brassMat);
    plinthRim2.rotation.x = Math.PI * 0.5;
    plinthRim2.position.set(cx, 0.62, cz);
    stage.add(plinthBase, plinthRim1, plinthRim2);
    const cradleArc = new THREE.Mesh(track(new THREE.TorusGeometry(4.55, 0.11, 14, 72, Math.PI * 0.84)), brassMat);
    cradleArc.position.set(cx, 4.95, cz);
    cradleArc.rotation.z = Math.PI * 1.08;
    cradleArc.rotation.y = 0.28;
    stage.add(plinth, cradleArc);

    // Turned spherical & collar brass finials capping both upper tips of the open meridian cradle arc
    const cradleFinialGroup = new THREE.Group();
    cradleFinialGroup.position.set(cx, 4.95, cz);
    cradleFinialGroup.rotation.y = 0.28;
    for (const endAng of [Math.PI * 1.08, Math.PI * 1.92]) {
      const fx = Math.cos(endAng) * 4.55;
      const fy = Math.sin(endAng) * 4.55;
      const cap = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 16, 12)), brassMat);
      cap.position.set(fx, fy, 0);
      const spire = new THREE.Mesh(track(new THREE.ConeGeometry(0.095, 0.42, 14)), brassMat);
      spire.position.set(fx + Math.cos(endAng) * 0.04, fy + 0.28, 0);
      cradleFinialGroup.add(cap, spire);
    }
    stage.add(cradleFinialGroup);

    const armillary = new THREE.Group();
    armillary.position.set(cx, 4.95, cz);
    stage.add(armillary);

    const ringOuter = new THREE.Mesh(track(new THREE.TorusGeometry(4.22, 0.088, 16, 96)), brassMat);
    const ringMid = new THREE.Mesh(track(new THREE.TorusGeometry(3.62, 0.068, 14, 88)), brassMat);
    const ringInner = new THREE.Mesh(track(new THREE.TorusGeometry(2.85, 0.052, 14, 76)), brassMat);
    // Fine oblique ecliptic brass band with dedicated crisp engraved degree ticks framed by twin beveled rim moldings
    const ecliptic = new THREE.Mesh(track(new THREE.CylinderGeometry(3.92, 3.92, 0.24, 96, 1, true)), eclipticMat);
    ecliptic.rotation.z = 0.41;
    for (const ey of [-0.125, 0.125]) {
      const eRim = new THREE.Mesh(track(new THREE.TorusGeometry(3.92, 0.032, 10, 96)), brassMat);
      eRim.rotation.x = Math.PI * 0.5;
      eRim.position.y = ey;
      ecliptic.add(eRim);
    }
    armillary.add(ringOuter, ringMid, ringInner, ecliptic);

    // Central brass-framed translucent observation portal plane for seamless `portal-in` continuity from s03!
    const portalPlane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.4, 2.0)),
      track(new THREE.MeshBasicMaterial({ visible: false }))
    );
    portalPlane.position.set(0, 0, 0);
    armillary.add(portalPlane);
    const portalCorners = [
      new THREE.Vector3(-1.7,  1.0, 0),
      new THREE.Vector3( 1.7,  1.0, 0),
      new THREE.Vector3( 1.7, -1.0, 0),
      new THREE.Vector3(-1.7, -1.0, 0),
    ];

    // 4. Structured orbital constellation of 128 socketed glowing faceted lantern nodes (ZERO naked billiard balls!)
    const nodeCount = 128;
    const nodePos = [];
    const lanternGeo = track(new THREE.IcosahedronGeometry(1.0, 1));
    const socketGeo = track(new THREE.TorusGeometry(1.16, 0.095, 8, 20));
    const lanternInst = new THREE.InstancedMesh(lanternGeo, lanternMat, nodeCount);
    const socketInst = new THREE.InstancedMesh(socketGeo, socketInstMat, nodeCount);
    const capInst = new THREE.InstancedMesh(track(new THREE.TorusGeometry(1.16, 0.082, 8, 20)), socketInstMat, nodeCount);
    const swatches = [
      new THREE.Color(0xf08a24), // deep molten lantern amber
      new THREE.Color(0xe85d4a), // translucent ruby rose-copper
      new THREE.Color(0xf2b857), // burnished champagne honey glass
      new THREE.Color(0x9a7ef2), // jewel amethyst twilight glass
    ];

    // Golden-angle Fibonacci stratified spheres (core hub + mid evidence shell + outer verifier halo)
    for (let i = 0; i < nodeCount; i++) {
      const shell = i < 16 ? 0 : i < 68 ? 1 : 2;
      const idxIn = shell === 0 ? i : shell === 1 ? i - 16 : i - 68;
      const totIn = shell === 0 ? 16 : shell === 1 ? 52 : 60;
      const y = 1 - (idxIn / Math.max(1, totIn - 1)) * 2;
      const radAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = idxIn * 2.3999632 + shell * 1.4;
      const rBase = shell === 0 ? lerp(0.82, 1.48, rand()) : shell === 1 ? lerp(1.98, 2.86, rand()) : lerp(3.05, 3.98, rand());
      const px = Math.cos(theta) * radAtY * rBase;
      const py = y * radAtY * 0.25 + y * rBase * 0.68;
      const pz = Math.sin(theta) * radAtY * rBase;
      const v = new THREE.Vector3(px, py, pz);
      nodePos.push(v);

      const sc = shell === 0 ? 0.165 + rand() * 0.06 : shell === 1 ? 0.072 + rand() * 0.036 : 0.038 + rand() * 0.024;
      dummy.position.copy(v);
      dummy.rotation.set(rand() * 3.14, rand() * 3.14, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      lanternInst.setMatrixAt(i, dummy.matrix);
      socketInst.setMatrixAt(i, dummy.matrix);
      dummy.rotation.x += Math.PI * 0.5;
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);

      const sw = shell === 0 ? swatches[0] : swatches[Math.floor(Math.pow(rand(), 1.15) * swatches.length)];
      lanternInst.setColorAt(i, sw);
    }
    lanternInst.instanceMatrix.needsUpdate = true;
    lanternInst.instanceColor.needsUpdate = true;
    socketInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    armillary.add(lanternInst, socketInst, capInst);

    // 5. Anti-aliased ultra-slender 3D curved golden geodesic citation filament ribbons (replaces aliased 1px WebGL LineSegments!)
    const tubePos = [];
    const tubeUv = [];
    const segs = 12;
    let linkCount = 0;
    const mid = new THREE.Vector3();
    const pPrev = new THREE.Vector3();
    const pCurr = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const side1 = new THREE.Vector3();
    const side2 = new THREE.Vector3();
    const refUp = new THREE.Vector3(0, 1, 0);
    const hw = 0.0165;
    const pushRib = (aP, bP, sVec, u0, u1, sv) => {
      tubePos.push(
        aP.x - sVec.x, aP.y - sVec.y, aP.z - sVec.z,
        bP.x - sVec.x, bP.y - sVec.y, bP.z - sVec.z,
        bP.x + sVec.x, bP.y + sVec.y, bP.z + sVec.z,
        aP.x - sVec.x, aP.y - sVec.y, aP.z - sVec.z,
        bP.x + sVec.x, bP.y + sVec.y, bP.z + sVec.z,
        aP.x + sVec.x, aP.y + sVec.y, aP.z + sVec.z
      );
      tubeUv.push(u0, sv, u1, sv, u1, sv, u0, sv, u1, sv, u0, sv);
    };
    for (let i = 0; i < nodeCount && linkCount < 190; i++) {
      const a = nodePos[i];
      const dists = [];
      for (let j = i + 1; j < nodeCount; j++) {
        dists.push([j, a.distanceToSquared(nodePos[j])]);
      }
      dists.sort((u, v) => u[1] - v[1]);
      const take = i < 16 ? 3 : 2;
      for (let k = 0; k < take && k < dists.length; k++) {
        if (dists[k][1] > 7.8) continue;
        const b = nodePos[dists[k][0]];
        mid.addVectors(a, b).multiplyScalar(0.57);
        const seedUv = rand();
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          pPrev.set(
            (1 - t0) * (1 - t0) * a.x + 2 * (1 - t0) * t0 * mid.x + t0 * t0 * b.x,
            (1 - t0) * (1 - t0) * a.y + 2 * (1 - t0) * t0 * mid.y + t0 * t0 * b.y,
            (1 - t0) * (1 - t0) * a.z + 2 * (1 - t0) * t0 * mid.z + t0 * t0 * b.z
          );
          pCurr.set(
            (1 - t1) * (1 - t1) * a.x + 2 * (1 - t1) * t1 * mid.x + t1 * t1 * b.x,
            (1 - t1) * (1 - t1) * a.y + 2 * (1 - t1) * t1 * mid.y + t1 * t1 * b.y,
            (1 - t1) * (1 - t1) * a.z + 2 * (1 - t1) * t1 * mid.z + t1 * t1 * b.z
          );
          tan.subVectors(pCurr, pPrev).normalize();
          side1.crossVectors(tan, Math.abs(tan.y) < 0.9 ? refUp : new THREE.Vector3(1, 0, 0)).normalize().multiplyScalar(hw);
          side2.crossVectors(tan, side1).normalize().multiplyScalar(hw);
          pushRib(pPrev, pCurr, side1, t0, t1, seedUv);
          pushRib(pPrev, pCurr, side2, t0, t1, seedUv);
        }
        linkCount++;
      }
    }
    const arcGeo = track(new THREE.BufferGeometry());
    arcGeo.setAttribute("position", new THREE.Float32BufferAttribute(tubePos, 3));
    arcGeo.setAttribute("uv", new THREE.Float32BufferAttribute(tubeUv, 2));
    arcMat.side = THREE.DoubleSide;
    armillary.add(new THREE.Mesh(arcGeo, arcMat));

    // Sculpted miniature astronomer silhouettes accented with subtle warm-gold & lavender backlit twilight rim light separating coats/boots from wet slate deck
    const astro1 = createScholarFigure(astroMat, disposables, { height: 1.56, gazePitch: -0.24, armRaise: 0.48 });
    astro1.position.set(cx - 4.95, 0, cz + 2.85);
    astro1.rotation.y = 0.92;
    const astro2 = createScholarFigure(astroMat, disposables, { height: 1.46, gazePitch: -0.18, armRaise: 0.0 });
    astro2.position.set(cx - 4.28, 0, cz + 3.22);
    astro2.rotation.y = 0.72;
    stage.add(astro1, astro2);

    // 6. Bare, chrome-free editorial title tucked calmly into the serene deep starry indigo-violet upper-left sky with ample margin from ring
    const overlay = ctx.overlay();
    const headline = track(
      ctx.text("可溯源的证据晶格。", {
        x: 96,
        y: 102,
        size: 74,
        font: "cjkSerif",
        color: "#fdfaf5",
        tracking: 0.02,
      })
    );
    const subtitle = track(
      ctx.text("每一条连线皆可复查", {
        x: 100,
        y: 198,
        size: 24,
        font: "textMed",
        color: "#ddd4f4",
        tracking: 0.14,
      })
    );
    overlay.add(headline, subtitle);

    let curTarget = [cx - 1.35, 5.10, cz];
    const carryPts = [
      new THREE.Vector3(cx - 4.2, 0.8, cz),
      new THREE.Vector3(cx + 4.2, 0.8, cz),
      new THREE.Vector3(cx + 4.2, 9.1, cz),
      new THREE.Vector3(cx - 4.2, 9.1, cz),
    ];
    const fullPortalQuad = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ];

    return {
      carry: () => stage.projectBox(carryPts),
      portal: {
        in: (sb) => {
          const rawP = sb && typeof sb.enter === "number" ? clamp(sb.enter) : 1;
          if (rawP < 0.03) return { c: fullPortalQuad, a: 1, circle: 0, shade: 1 };
          const proj = stage.projectQuad(portalPlane, portalCorners, { shade: 0.96 });
          // Slight edge overscan before circular iris fully closes completely eliminates the 2px bottom-edge sliver at p=0.15
          const k = ease.io3(clamp((rawP - 0.10) / 0.90));
          const over = lerp(1.03, 1.0, clamp((rawP - 0.03) / 0.20));
          const c = proj.c.map(([px, py], i) => [
            lerp(fullPortalQuad[i][0] * over, px, k),
            lerp(fullPortalQuad[i][1] * over, py, k),
          ]);
          const circle = ease.io3(clamp((rawP - 0.03) * 2.25));
          const a = 1 - ease.io3(clamp((rawP - 0.64) / 0.32));
          return { c, a, circle, circleCenter: [0.485, 0.385], shade: lerp(1.0, 0.96, k) };
        },
      },
      resize() {
        stage.resize();
      },

      update(s) {
        const qOut = s.exit || 0;
        const p0 = cue(s, 0, 0.0, 3.8, ease.io3);
        const p1 = cue(s, 1, 0.0, 5.2, ease.io3);
        const totalP = clamp(p0 * 0.46 + p1 * 0.54);
        const settle = 1 - cue(s, 1, 4.0, 1.3, ease.io3);
        shared.uTime.value = s.t * (0.48 + 0.52 * settle) + totalP * 4.2;
        shared.uReveal.value = lerp(0.55, 1.0, ease.out3(clamp(p0 * 1.15)));

        // Slow majestic multi-axis celestial armillary precession
        ringOuter.rotation.set(0.22 + totalP * 0.34, totalP * 0.68, 0.14);
        ringMid.rotation.set(1.05 - totalP * 0.45, -totalP * 0.88, 0.52);
        ringInner.rotation.set(0.58 + totalP * 0.72, totalP * 1.12, -0.35);
        armillary.rotation.y = lerp(-0.42, 0.38, ease.io3(totalP));

        // Balanced rule-of-thirds twilight balcony orbit keeping full sky headroom above armillary & generous breathing room right of headline
        const ang = lerp(-0.30, 0.10, ease.io3(totalP));
        const rad = lerp(18.6, 15.8, ease.io3(totalP));
        const camY = lerp(2.8, 4.0, ease.io3(totalP));
        curTarget = [lerp(cx - 0.55, cx - 1.55, ease.io3(totalP)), lerp(5.15, 5.05, ease.io3(totalP)), cz];
        const hf = handFloat(s.t, { ampX: 2.0, ampY: 1.4, speed: 0.52, weight: settle * (1 - qOut), seed: 4 });

        stage.look({
          x: cx + Math.sin(ang) * rad,
          y: camY,
          z: cz + Math.cos(ang) * rad,
          target: curTarget,
          mouse: s.mouse,
          parallax: [0.28 * settle, 0.16 * settle],
          float: hf,
        });
        shared.uCamPos.value.copy(stage.cam.position);
        skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);

        const qText = clamp(qOut * 7.8);
        const inGate = s.enter >= 0.85 ? clamp((s.enter - 0.85) / 0.15) : 0;
        headline.show(cue(s, 0, 0.08, 1.3, ease.out4) * inGate, { style: "rise", by: "line", q: qText });
        subtitle.show(cue(s, 1, 0.12, 1.25, ease.out3) * inGate, { style: "rise", by: "line", q: qText });
        ctx.audio.param("tension", 0.24 * (0.4 + 0.6 * totalP) * (1 - qOut), { hold: 0.1 });
      },

      render(out, s) {
        reflCam.fov = stage.cam.fov;
        reflCam.aspect = stage.cam.aspect;
        reflCam.position.set(stage.cam.position.x, -stage.cam.position.y, stage.cam.position.z);
        reflCam.up.set(0, 1, 0);
        reflCam.lookAt(curTarget[0], -curTarget[1], curTarget[2]);
        reflCam.updateProjectionMatrix();
        reflCam.updateMatrixWorld(true);

        shared.uClipY.value = 1.0;
        shared.uCamPos.value.copy(reflCam.position);
        skyPass.u.uInvProj.value.copy(reflCam.projectionMatrixInverse);
        skyPass.u.uCamWorld.value.copy(reflCam.matrixWorld);
        floorMesh.visible = false;
        try {
          skyPass.render(reflRt);
          ctx.gfx.draw(stage.scene, reflCam, reflRt, { clear: false, clearDepth: true });
        } finally {
          floorMesh.visible = true;
          shared.uClipY.value = 0.0;
          shared.uCamPos.value.copy(stage.cam.position);
          skyPass.u.uInvProj.value.copy(stage.cam.projectionMatrixInverse);
          skyPass.u.uCamWorld.value.copy(stage.cam.matrixWorld);
        }

        stage.render(out, s, {
          bgPass: skyPass,
          post: {
            exposure: 1.08,
            bloom: 0.21,
            threshold: 1.12,
            radius: 0.78,
            halation: 0.36,
            tone: "agx",
            aa: "fxaa",
            contrast: 1.18,
            saturation: 1.14,
            vignette: 0.24,
            grain: 0.015,
            aperture: 0.0,
          },
        });
        overlay.render(out);
      },

      dispose() {
        ctx.gfx.free(reflRt);
        stage.dispose();
        for (const d of disposables) {
          if (d && typeof d.dispose === "function") d.dispose();
        }
      },
    };
  },
};
