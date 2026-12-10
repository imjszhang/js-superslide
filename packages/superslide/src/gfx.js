/**
 * WebGL2 / Three.js graphics wrapper with:
 * - Managed FBOs + automatic resize + VRAM parking per owner
 * - Fullscreen GLSL 300 es shader passes
 * - 6-mip Bloom + AgX/ACES tone mapping + cinematic color grading (post)
 * - Dithered screen presentation (present)
 * - GPU timing helper (time)
 */

import * as THREE from "three";
import {
  GLSL_HASH,
  GLSL_COLOR,
  FULLSCREEN_VERT,
  FULLSCREEN_FRAG_HEAD,
} from "./glsl.js";

/**
 * Create a ping-pong FBO pair for iterative GPU simulation (reaction-diffusion, fluids, trails).
 */
export function createPingPong(
  gfx,
  renderer,
  {
    scale = 1,
    w = 0,
    h = 0,
    type = THREE.HalfFloatType,
    filter = THREE.LinearFilter,
    wrap = THREE.ClampToEdgeWrapping,
    depth = false,
  } = {}
) {
  let read = gfx.target({ scale, w, h, type, filter, wrap, depth });
  let write = gfx.target({ scale, w, h, type, filter, wrap, depth });
  return {
    get read() {
      return read;
    },
    get write() {
      return write;
    },
    get texture() {
      return read.texture;
    },
    swap() {
      const tmp = read;
      read = write;
      write = tmp;
      return this;
    },
    clear(color = 0, alpha = 0) {
      for (const rt of [read, write]) {
        renderer.setRenderTarget(rt);
        renderer.setClearColor(color, alpha);
        renderer.clear(true, depth, false);
      }
      renderer.setRenderTarget(null);
      return this;
    },
    dispose() {
      gfx.free(read);
      gfx.free(write);
    },
  };
}

export function createGfx(canvas, { headless = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: headless,
  });
  renderer.autoClear = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.debug.checkShaderErrors = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const gl = renderer.getContext();
  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");

  // Fullscreen oversized triangle (avoids diagonal seam)
  const fsGeo = new THREE.BufferGeometry();
  fsGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
  );
  const fsCam = new THREE.Camera();
  const targets = new Set();

  const gfx = {
    THREE,
    r: renderer,
    gl,
    W: 2,
    H: 2,
    aspect: 1,
    q: 1,
    owner: null,

    target({
      scale = 1,
      w = 0,
      h = 0,
      samples = 0,
      depth = false,
      depthTexture = false,
      type = THREE.HalfFloatType,
      filter = THREE.LinearFilter,
      wrap = THREE.ClampToEdgeWrapping,
      mips = false,
      count = 1,
    } = {}) {
      const rt = new THREE.WebGLRenderTarget(
        w || Math.max(1, Math.round(gfx.W * scale)),
        h || Math.max(1, Math.round(gfx.H * scale)),
        {
          samples,
          depthBuffer: depth || depthTexture,
          type,
          minFilter: mips ? THREE.LinearMipmapLinearFilter : filter,
          magFilter: filter,
          wrapS: wrap,
          wrapT: wrap,
          generateMipmaps: mips,
          count,
        }
      );
      if (depthTexture) {
        rt.depthTexture = new THREE.DepthTexture(
          rt.width,
          rt.height,
          THREE.UnsignedIntType
        );
      }
      rt._scale = scale;
      rt._fixed = !!w;
      rt._owner = gfx.owner;
      rt._parked = false;
      targets.add(rt);
      return rt;
    },

    free(rt) {
      targets.delete(rt);
      rt.dispose();
    },

    /** Shrink/restore non-fixed FBOs owned by a scene/transition to save VRAM. */
    park(owner, parked) {
      for (const rt of targets) {
        if (rt._owner === owner && !rt._fixed && rt._parked !== parked) {
          rt._parked = parked;
          if (parked) {
            rt.setSize(2, 2);
          } else {
            rt.setSize(
              Math.max(1, Math.round(gfx.W * rt._scale)),
              Math.max(1, Math.round(gfx.H * rt._scale))
            );
          }
        }
      }
    },

    resize(w, h, canvasW = w, canvasH = h) {
      gfx.W = w;
      gfx.H = h;
      gfx.aspect = w / h;
      renderer.setSize(canvasW, canvasH, false);
      for (const rt of targets) {
        if (!rt._fixed && !rt._parked) {
          rt.setSize(
            Math.max(1, Math.round(w * rt._scale)),
            Math.max(1, Math.round(h * rt._scale))
          );
        }
      }
    },

    pass(
      fragBody,
      uniformsInit = {},
      { blending = THREE.NoBlending, defines = {}, transparent = false } = {}
    ) {
      const uniforms = {
        uRes: { value: new THREE.Vector2() },
        uTime: { value: 0 },
      };
      for (const key in uniformsInit) {
        const val = uniformsInit[key];
        uniforms[key] =
          val && typeof val === "object" && "value" in val ? val : { value: val };
      }
      const defs = Object.entries(defines)
        .map(([k, v]) => `#define ${k} ${v}\n`)
        .join("");

      const material = new THREE.RawShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FULLSCREEN_FRAG_HEAD + defs + fragBody,
        uniforms,
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        blending,
        transparent,
      });
      const mesh = new THREE.Mesh(fsGeo, material);
      mesh.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(mesh);
      scene.matrixWorldAutoUpdate = false;

      return {
        u: uniforms,
        material,
        render(out, clear = false) {
          uniforms.uRes.value.set(out ? out.width : gfx.W, out ? out.height : gfx.H);
          renderer.setRenderTarget(out);
          if (clear) renderer.clear();
          renderer.render(scene, fsCam);
        },
        dispose() {
          material.dispose();
        },
      };
    },

    draw(scene, camera, out, { clear = true, clearDepth = false, color = null, alpha = 1 } = {}) {
      renderer.setRenderTarget(out);
      if (clear) {
        if (color !== null) renderer.setClearColor(color, alpha);
        else renderer.setClearColor(0, 1);
        renderer.clear(true, true, false);
      } else if (clearDepth) {
        renderer.clear(false, true, false);
      }
      renderer.render(scene, camera);
    },

    copy(src, out) {
      copyPass.u.tA.value = src.texture || src;
      copyPass.render(out);
    },

    /**
     * Pre-bake a static procedural shader texture once into a mipmapped render target.
     */
    bakeTexture(
      fragBody,
      {
        w = 512,
        h = 512,
        wrap = THREE.RepeatWrapping,
        mips = true,
        type = THREE.UnsignedByteType,
        filter = THREE.LinearFilter,
        uniforms = {},
      } = {}
    ) {
      const rt = gfx.target({ w, h, wrap, mips, type, filter });
      const pass = gfx.pass(fragBody, uniforms);
      try {
        pass.render(rt, true);
      } finally {
        pass.dispose();
      }
      return {
        texture: rt.texture,
        rt,
        dispose() {
          gfx.free(rt);
        },
      };
    },

    /** Create a ping-pong FBO pair for iterative GPU simulation (reaction-diffusion, fluids, trails). */
    pingPong(opts = {}) {
      return createPingPong(gfx, renderer, opts);
    },

    /** Synchronously measure average GPU frame time in milliseconds. */
    time(fn, iterations = 12) {
      const px = new Uint8Array(4);
      const sync = () => {
        renderer.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      };
      fn();
      sync();
      const t0 = performance.now();
      for (let i = 0; i < iterations; i++) fn();
      sync();
      return (performance.now() - t0) / iterations;
    },
  };

  const copyPass = gfx.pass("uniform sampler2D tA; void main(){ o=texture(tA,vUv); }", {
    tA: null,
  });

  // 6-level dual-Kawase / Jimenez bloom pyramid
  const BLOOM_MIPS = 6;
  const downTargets = [];
  const upTargets = [];
  for (let i = 0; i < BLOOM_MIPS; i++) {
    const scale = 1 / (2 << i);
    downTargets.push(gfx.target({ scale }));
    upTargets.push(gfx.target({ scale }));
  }

  const bloomDown = gfx.pass(
    `uniform sampler2D tA; uniform vec2 uPx; uniform float uThr,uFirst;
    vec3 s(vec2 d){ vec3 c=texture(tA,vUv+d*uPx).rgb; c=min(max(c,0.),vec3(400.)); if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); float k=max(0.,l-uThr)/max(l,1e-4); c*=k; c/=1.+dot(c,vec3(.2126,.7152,.0722))*.12; } return c; }
    void main(){ vec3 c=s(vec2(0))*.125; c+=(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125; c+=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; c+=(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; o=vec4(c,1.); }`,
    { tA: null, uPx: new THREE.Vector2(), uThr: 1, uFirst: 0 }
  );

  const bloomUp = gfx.pass(
    `uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uR;
    void main(){ vec3 c=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); c+=w*texture(tA,vUv+vec2(x,y)*uPx).rgb; } o=vec4(texture(tB,vUv).rgb+c/16.*uR,1.); }`,
    { tA: null, tB: null, uPx: new THREE.Vector2(), uR: 1 }
  );

  const postPass = gfx.pass(
    GLSL_COLOR +
      GLSL_HASH +
      `
    uniform sampler2D tA,tB,tHal; uniform float uExp,uBloom,uTone,uCon,uSat,uVig,uGrain,uCA,uHal,uFade; uniform vec3 uLift,uGain,uFadeC;
    vec3 agx(vec3 v){ const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      v=M*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/(4.026069+12.47393);
      vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
      const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      return pow(max(I*v,0.),vec3(2.2)); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec2 d=vUv-.5; vec3 c;
      if(uCA>0.){ vec2 k=d*dot(d,d)*uCA; c=vec3(texture(tA,vUv-k).r,texture(tA,vUv).g,texture(tA,vUv+k).b); } else c=texture(tA,vUv).rgb;
      c=max(c,0.); vec3 b=texture(tB,vUv).rgb; c+=b*uBloom;
      if(uHal>0.){ vec3 hr=max(texture(tHal,vUv).rgb-vec3(.06),vec3(0.)); c+=hr*uHal*.30*vec3(1.,.24,.06); }
      c*=uExp;
      if(uTone>1.5) c=aces(c); else if(uTone>.5) c=agx(c);
      c=toSrgb(c); c=(c-.5)*uCon+.5; c=mix(vec3(luma(c)),c,uSat); c=c*uGain+uLift*(1.-c);
      c*=1.-uVig*smoothstep(.25,1.05,length(d*vec2(uRes.x/uRes.y,1.)*1.1)); c=mix(c,uFadeC,uFade);
      if(uGrain>0.){ float n=hash13(vec3(gl_FragCoord.xy,fract(uTime*7.3)*97.)); c+=(n-.5)*uGrain*(1.-abs(luma(c)-.5)); }
      o=vec4(clamp(c,0.,1.),1.); }`,
    {
      tA: null,
      tB: null,
      tHal: null,
      uExp: 1,
      uBloom: 0,
      uTone: 1,
      uCon: 1,
      uSat: 1,
      uVig: 0,
      uGrain: 0,
      uCA: 0,
      uHal: 0,
      uFade: 0,
      uLift: new THREE.Vector3(),
      uGain: new THREE.Vector3(1, 1, 1),
      uFadeC: new THREE.Vector3(),
    }
  );

  let dofRt = null;
  let dofPass = null;
  function ensureDof() {
    if (dofRt) return;
    const prevOwner = gfx.owner;
    gfx.owner = null;
    dofRt = gfx.target({ type: THREE.HalfFloatType });
    gfx.owner = prevOwner;
    dofPass = gfx.pass(
      `
      uniform sampler2D tA, tDepth;
      uniform float uFocus, uAper, uMaxBlur, uNear, uFar;
      float linearDepth(vec2 uv) {
        float d = texture(tDepth, clamp(uv, 0.0, 1.0)).r;
        float zNdc = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / max(1e-5, uFar + uNear - zNdc * (uFar - uNear));
      }
      float cocOf(float z) {
        return clamp(abs(z - uFocus) / max(0.25, uFocus) * uAper, 0.0, 1.0);
      }
      void main() {
        float asp = uRes.x / max(uRes.y, 1.0);
        float z0 = linearDepth(vUv);
        float coc0 = cocOf(z0);
        vec3 baseCol = texture(tA, vUv).rgb;
        if (coc0 * uMaxBlur < 0.0005) {
          o = vec4(baseCol, 1.0);
          return;
        }
        vec3 acc = baseCol;
        float wSum = 1.0;
        float rad = coc0 * uMaxBlur;
        for (int i = 0; i < 12; i++) {
          float fi = float(i);
          float r = sqrt((fi + 0.5) / 12.0) * rad;
          float ang = fi * 2.39996323;
          vec2 uv = clamp(vUv + vec2(cos(ang) / asp, sin(ang)) * r, 0.0, 1.0);
          float z = linearDepth(uv);
          float coc = cocOf(z);
          float w = z >= z0 - 0.15 ? 1.0 : smoothstep(0.0, 1.0, coc);
          acc += texture(tA, uv).rgb * w;
          wSum += w;
        }
        o = vec4(acc / wSum, 1.0);
      }`,
      { tA: null, tDepth: null, uFocus: 5.0, uAper: 0.0, uMaxBlur: 0.012, uNear: 0.1, uFar: 60.0 }
    );
  }

  let aoRt = null;
  let aoBlurRt = null;
  let aoApplyRt = null;
  let aoPass = null;
  let aoBlurPass = null;
  let aoApplyPass = null;
  function ensureAo() {
    if (aoRt) return;
    const prevOwner = gfx.owner;
    gfx.owner = null;
    aoRt = gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    aoBlurRt = gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    aoApplyRt = gfx.target({ type: THREE.HalfFloatType });
    gfx.owner = prevOwner;

    const depthHelpers = `
      uniform sampler2D tDepth;
      uniform float uNear, uFar, uTanHalf, uAsp;
      float aoLinDepth(vec2 uv) {
        float d = texture(tDepth, clamp(uv, 0.0, 1.0)).r;
        float zNdc = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / max(1e-4, uFar + uNear - zNdc * (uFar - uNear));
      }
      vec3 aoViewPos(vec2 uv, float z) {
        vec2 ndc = uv * 2.0 - 1.0;
        return vec3(ndc.x * uAsp * uTanHalf * z, ndc.y * uTanHalf * z, -z);
      }
    `;

    aoPass = gfx.pass(
      depthHelpers +
        `
        uniform float uRadius, uBias, uContact;
        float aoIgn(vec2 p) {
          return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
        }
        void main() {
          float raw = texture(tDepth, vUv).r;
          if (raw >= 0.9992) {
            o = vec4(1.0, 1.0, 0.0, 1.0);
            return;
          }
          float z0 = aoLinDepth(vUv);
          vec3 P = aoViewPos(vUv, z0);
          vec2 px = 1.0 / max(uRes, vec2(1.0));
          float zR = aoLinDepth(vUv + vec2(px.x, 0.0));
          float zL = aoLinDepth(vUv - vec2(px.x, 0.0));
          float zU = aoLinDepth(vUv + vec2(0.0, px.y));
          float zD = aoLinDepth(vUv - vec2(0.0, px.y));
          vec3 dPdx = abs(zR - z0) < abs(zL - z0)
            ? aoViewPos(vUv + vec2(px.x, 0.0), zR) - P
            : P - aoViewPos(vUv - vec2(px.x, 0.0), zL);
          vec3 dPdy = abs(zU - z0) < abs(zD - z0)
            ? aoViewPos(vUv + vec2(0.0, px.y), zU) - P
            : P - aoViewPos(vUv - vec2(0.0, px.y), zD);
          vec3 N = normalize(cross(dPdx, dPdy) + vec3(0.0, 0.0, 1e-6));
          float projRad = clamp(uRadius / max(z0 * uTanHalf, 0.05), 0.004, 0.09);
          float rot = aoIgn(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;
          float wSum = 0.0;
          for (int i = 0; i < 12; i++) {
            float fi = float(i);
            float frac = (fi + 0.5) / 12.0;
            float r = sqrt(frac) * projRad;
            float ang = fi * 2.39996323 + rot;
            vec2 suv = vUv + vec2(cos(ang) / max(uAsp, 0.1), sin(ang)) * r;
            if (suv.x <= 0.001 || suv.x >= 0.999 || suv.y <= 0.001 || suv.y >= 0.999) continue;
            float sz = aoLinDepth(suv);
            vec3 diff = aoViewPos(suv, sz) - P;
            float dist = length(diff) + 1e-5;
            vec3 dir = diff / dist;
            float ndd = max(dot(N, dir) - uBias, 0.0);
            float rangeCheck = smoothstep(uRadius * 1.45, uRadius * 0.2, dist);
            occ += ndd * rangeCheck;
            wSum += 1.0;
          }
          float macroOcc = occ / max(wSum, 1.0);
          float combinedOcc = macroOcc;
          if (uContact > 1e-4) {
            float microWorldRad = max(uRadius * 0.24, 0.04);
            float minUvRad = max(px.x, px.y) * 2.5;
            float microProjRad = clamp(microWorldRad / max(z0 * uTanHalf, 0.05), minUvRad, 0.028);
            float grazing = 1.0 - clamp(abs(N.z), 0.0, 1.0);
            float microBias = max(uBias * 0.35, 0.012) + grazing * 0.14;
            float mOcc = 0.0;
            float mSum = 0.0;
            for (int j = 0; j < 6; j++) {
              float fj = float(j);
              float frac = (fj + 0.45) / 6.0;
              float r = mix(minUvRad, microProjRad, sqrt(frac));
              float ang = fj * 1.04719755 + rot * 1.37 + 0.52;
              vec2 suv = vUv + vec2(cos(ang) / max(uAsp, 0.1), sin(ang)) * r;
              if (suv.x <= 0.001 || suv.x >= 0.999 || suv.y <= 0.001 || suv.y >= 0.999) continue;
              float sz = aoLinDepth(suv);
              vec3 diff = aoViewPos(suv, sz) - P;
              float dist = length(diff) + 1e-5;
              vec3 dir = diff / dist;
              float minSep = max(z0 * 0.0015, 0.003);
              float sepMask = smoothstep(minSep, minSep * 3.0, dist);
              float ndd = max(dot(N, dir) - microBias, 0.0);
              float rangeCheck = smoothstep(microWorldRad * 1.35, microWorldRad * 0.12, dist);
              mOcc += ndd * rangeCheck * sepMask;
              mSum += 1.0;
            }
            float microOcc = mOcc / max(mSum, 1.0);
            combinedOcc = max(macroOcc, microOcc * clamp(uContact, 0.0, 2.0) * 1.15);
          }
          float vis = clamp(1.0 - combinedOcc * 2.15, 0.12, 1.0);
          o = vec4(vis, vis, vis, 1.0);
        }`,
      { tDepth: null, uNear: 0.1, uFar: 60.0, uTanHalf: 0.344, uAsp: 1.7778, uRadius: 0.85, uBias: 0.08, uContact: 0.55 }
    );

    aoBlurPass = gfx.pass(
      `
      uniform sampler2D tAo, tDepth;
      uniform float uNear, uFar;
      float bDepth(vec2 uv) {
        float d = texture(tDepth, clamp(uv, 0.0, 1.0)).r;
        float zNdc = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / max(1e-4, uFar + uNear - zNdc * (uFar - uNear));
      }
      void main() {
        vec2 px = 1.5 / max(uRes, vec2(1.0));
        float z0 = bDepth(vUv);
        float c0 = texture(tAo, vUv).r;
        float acc = c0 * 2.0;
        float wSum = 2.0;
        float sharp = 1.0 / max(z0 * 0.06, 0.04);
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            if (x == 0 && y == 0) continue;
            vec2 suv = clamp(vUv + vec2(float(x), float(y)) * px, 0.0, 1.0);
            float sz = bDepth(suv);
            float w = exp(-abs(sz - z0) * sharp);
            acc += texture(tAo, suv).r * w;
            wSum += w;
          }
        }
        float v = acc / wSum;
        o = vec4(v, v, v, 1.0);
      }`,
      { tAo: null, tDepth: null, uNear: 0.1, uFar: 60.0 }
    );

    aoApplyPass = gfx.pass(
      `
      uniform sampler2D tA, tAo;
      uniform float uStrength;
      void main() {
        vec4 src = texture(tA, vUv);
        float vis = texture(tAo, vUv).r;
        float lum = dot(max(src.rgb, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
        float emitGuard = 1.0 / (1.0 + lum * 1.15);
        float factor = mix(1.0, vis, clamp(uStrength * emitGuard, 0.0, 1.0));
        o = vec4(src.rgb * factor, src.a);
      }`,
      { tA: null, tAo: null, uStrength: 0.65 }
    );
  }

  let shaftRt = null;
  let shaftApplyRt = null;
  let shaftPass = null;
  let shaftApplyPass = null;
  function ensureShafts() {
    if (shaftRt) return;
    const prevOwner = gfx.owner;
    gfx.owner = null;
    shaftRt = gfx.target({ scale: 0.5, type: THREE.HalfFloatType });
    shaftApplyRt = gfx.target({ type: THREE.HalfFloatType });
    gfx.owner = prevOwner;

    shaftPass = gfx.pass(
      `
      uniform sampler2D tDepth;
      uniform vec2 uSunUv;
      uniform vec3 uShaftCol;
      uniform float uStrength, uDecay, uDensity, uFalloff, uDepthCut;
      float shIgn(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }
      void main() {
        vec2 delta = (vUv - uSunUv) * (uDensity / 24.0);
        vec2 uv = vUv - delta * shIgn(gl_FragCoord.xy);
        float accum = 0.0;
        float weight = 1.0;
        for (int i = 0; i < 24; i++) {
          uv -= delta;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float skyMask = step(uDepthCut, texture(tDepth, uv).r);
          accum += skyMask * weight;
          weight *= uDecay;
        }
        float asp = uRes.x / max(uRes.y, 1.0);
        float dist = length((vUv - uSunUv) * vec2(asp, 1.0));
        float radial = exp(-dist * uFalloff);
        o = vec4(uShaftCol * (accum / 24.0) * radial * uStrength, 1.0);
      }`,
      {
        tDepth: null,
        uSunUv: new THREE.Vector2(0.5, 0.5),
        uShaftCol: new THREE.Color(0xffc278),
        uStrength: 0,
        uDecay: 0.925,
        uDensity: 0.92,
        uFalloff: 2.2,
        uDepthCut: 0.9975,
      }
    );

    shaftApplyPass = gfx.pass(
      `
      uniform sampler2D tA, tShaft;
      void main() {
        vec2 px = 1.5 / max(uRes, vec2(1.0));
        vec3 g = texture(tShaft, vUv).rgb * 0.4
          + texture(tShaft, clamp(vUv + vec2(px.x, px.y), 0.0, 1.0)).rgb * 0.15
          + texture(tShaft, clamp(vUv + vec2(-px.x, px.y), 0.0, 1.0)).rgb * 0.15
          + texture(tShaft, clamp(vUv + vec2(px.x, -px.y), 0.0, 1.0)).rgb * 0.15
          + texture(tShaft, clamp(vUv + vec2(-px.x, -px.y), 0.0, 1.0)).rgb * 0.15;
        vec4 base = texture(tA, vUv);
        o = vec4(base.rgb + g, base.a);
      }`,
      { tA: null, tShaft: null }
    );
  }

  let aaRt = null;
  let fxaaPass = null;
  function ensureFxaa() {
    if (aaRt) return;
    const prevOwner = gfx.owner;
    gfx.owner = null;
    aaRt = gfx.target({ type: THREE.HalfFloatType });
    gfx.owner = prevOwner;
    fxaaPass = gfx.pass(
      `
      uniform sampler2D tA;
      float fxLuma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
      void main() {
        vec2 px = 1.0 / max(uRes, vec2(1.0));
        vec3 rgbM = texture(tA, vUv).rgb;
        vec3 rgbNW = texture(tA, vUv + vec2(-1.0, -1.0) * px).rgb;
        vec3 rgbNE = texture(tA, vUv + vec2(1.0, -1.0) * px).rgb;
        vec3 rgbSW = texture(tA, vUv + vec2(-1.0, 1.0) * px).rgb;
        vec3 rgbSE = texture(tA, vUv + vec2(1.0, 1.0) * px).rgb;
        float lM = fxLuma(rgbM);
        float lNW = fxLuma(rgbNW);
        float lNE = fxLuma(rgbNE);
        float lSW = fxLuma(rgbSW);
        float lSE = fxLuma(rgbSE);
        float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
        float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
        float range = lMax - lMin;
        if (range < max(0.0312, lMax * 0.10)) {
          o = vec4(rgbM, 1.0);
          return;
        }
        vec2 dir;
        dir.x = -((lNW + lNE) - (lSW + lSE));
        dir.y =  ((lNW + lSW) - (lNE + lSE));
        float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
        float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * px;
        vec3 rgbA = 0.5 * (
          texture(tA, clamp(vUv + dir * (1.0 / 3.0 - 0.5), 0.0, 1.0)).rgb +
          texture(tA, clamp(vUv + dir * (2.0 / 3.0 - 0.5), 0.0, 1.0)).rgb
        );
        vec3 rgbB = rgbA * 0.5 + 0.25 * (
          texture(tA, clamp(vUv + dir * -0.5, 0.0, 1.0)).rgb +
          texture(tA, clamp(vUv + dir * 0.5, 0.0, 1.0)).rgb
        );
        float lB = fxLuma(rgbB);
        o = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
      }`,
      { tA: null }
    );
  }

  gfx.post = (src, out, opts = {}) => {
    const {
      exposure = 1,
      bloom = 0,
      threshold = 1,
      radius = 0.85,
      tone = "agx",
      contrast = 1,
      saturation = 1,
      vignette = 0,
      grain = 0,
      ca = 0,
      halation = 0,
      lift = [0, 0, 0],
      gain = [1, 1, 1],
      fade = 0,
      fadeColor = [0, 0, 0],
      depth = null,
      focusDist = 5.0,
      aperture = 0,
      maxBlur = 0.012,
      camNear = 0.1,
      camFar = 60.0,
      camFov = 38,
      ao = 0,
      aoRadius = 0.85,
      aoBias = 0.08,
      aoContact = 0.55,
      shafts = null,
      aa = "none",
      time = 0,
    } = opts;

    let gradedSrc = src;
    if (depth && ao > 1e-4) {
      ensureAo();
      const tanHalf = Math.tan(((camFov || 38) * Math.PI) / 360);
      const asp = gfx.aspect || src.width / Math.max(1, src.height);
      aoPass.u.tDepth.value = depth;
      aoPass.u.uNear.value = camNear;
      aoPass.u.uFar.value = camFar;
      aoPass.u.uTanHalf.value = tanHalf;
      aoPass.u.uAsp.value = asp;
      aoPass.u.uRadius.value = aoRadius;
      aoPass.u.uBias.value = aoBias;
      aoPass.u.uContact.value = aoContact;
      aoPass.render(aoRt);

      aoBlurPass.u.tAo.value = aoRt.texture;
      aoBlurPass.u.tDepth.value = depth;
      aoBlurPass.u.uNear.value = camNear;
      aoBlurPass.u.uFar.value = camFar;
      aoBlurPass.render(aoBlurRt);

      aoApplyPass.u.tA.value = gradedSrc.texture;
      aoApplyPass.u.tAo.value = aoBlurRt.texture;
      aoApplyPass.u.uStrength.value = ao;
      aoApplyPass.render(aoApplyRt);
      gradedSrc = aoApplyRt;
    }

    if (depth && shafts && (shafts.strength ?? 0) > 1e-4) {
      ensureShafts();
      const su = shafts.sunUv || [0.5, 0.5];
      shaftPass.u.tDepth.value = depth;
      shaftPass.u.uSunUv.value.set(su.x ?? su[0] ?? 0.5, su.y ?? su[1] ?? 0.5);
      const sc = shafts.color;
      if (sc?.isColor) shaftPass.u.uShaftCol.value.copy(sc);
      else if (Array.isArray(sc)) shaftPass.u.uShaftCol.value.setRGB(sc[0], sc[1], sc[2], THREE.LinearSRGBColorSpace);
      else if (sc != null) shaftPass.u.uShaftCol.value.set(sc);
      shaftPass.u.uStrength.value = shafts.strength;
      shaftPass.u.uDecay.value = shafts.decay ?? 0.925;
      shaftPass.u.uDensity.value = shafts.density ?? 0.92;
      shaftPass.u.uFalloff.value = shafts.falloff ?? 2.2;
      shaftPass.u.uDepthCut.value = shafts.depthCut ?? 0.9975;
      shaftPass.render(shaftRt);

      shaftApplyPass.u.tA.value = gradedSrc.texture;
      shaftApplyPass.u.tShaft.value = shaftRt.texture;
      shaftApplyPass.render(shaftApplyRt);
      gradedSrc = shaftApplyRt;
    }

    if (depth && aperture > 1e-4) {
      ensureDof();
      dofPass.u.tA.value = gradedSrc.texture;
      dofPass.u.tDepth.value = depth;
      dofPass.u.uFocus.value = focusDist;
      dofPass.u.uAper.value = aperture;
      dofPass.u.uMaxBlur.value = maxBlur;
      dofPass.u.uNear.value = camNear;
      dofPass.u.uFar.value = camFar;
      dofPass.render(dofRt);
      gradedSrc = dofRt;
    }

    if (bloom > 0 || halation > 0) {
      let cur = gradedSrc;
      for (let i = 0; i < BLOOM_MIPS; i++) {
        bloomDown.u.tA.value = cur.texture;
        bloomDown.u.uPx.value.set(1 / cur.width, 1 / cur.height);
        bloomDown.u.uFirst.value = i ? 0 : 1;
        bloomDown.u.uThr.value = threshold;
        bloomDown.render(downTargets[i]);
        cur = downTargets[i];
      }
      let up = downTargets[BLOOM_MIPS - 1];
      for (let i = BLOOM_MIPS - 2; i >= 0; i--) {
        bloomUp.u.tA.value = up.texture;
        bloomUp.u.tB.value = downTargets[i].texture;
        bloomUp.u.uPx.value.set(1 / up.width, 1 / up.height);
        bloomUp.u.uR.value = radius;
        bloomUp.render(upTargets[i]);
        up = upTargets[i];
      }
    }

    const u = postPass.u;
    u.tA.value = gradedSrc.texture;
    u.tB.value = upTargets[0].texture;
    u.tHal.value = upTargets[Math.min(2, BLOOM_MIPS - 1)].texture;
    u.uExp.value = exposure;
    u.uBloom.value = (bloom / BLOOM_MIPS) * 1.6;
    u.uTone.value = tone === "aces" ? 2 : tone === "agx" ? 1 : 0;
    u.uCon.value = contrast;
    u.uSat.value = saturation;
    u.uVig.value = vignette;
    u.uGrain.value = grain;
    u.uCA.value = ca;
    u.uHal.value = halation;
    u.uLift.value.set(...lift);
    u.uGain.value.set(...gain);
    u.uFade.value = fade;
    u.uFadeC.value.set(...fadeColor);
    u.uTime.value = time;
    if (aa === "fxaa") {
      ensureFxaa();
      postPass.render(aaRt);
      fxaaPass.u.tA.value = aaRt.texture;
      fxaaPass.render(out);
    } else {
      postPass.render(out);
    }
  };

  const presentPass = gfx.pass(
    GLSL_HASH +
      `uniform sampler2D tA; uniform float uBlack;
      void main(){
        vec3 c=texture(tA,vUv).rgb*(1.-uBlack);
        float n=hash13(vec3(gl_FragCoord.xy,fract(uTime)*61.))+hash13(vec3(gl_FragCoord.xy,fract(uTime)*61.+7.))-1.;
        vec3 d=c+n/255.;
        o=vec4(all(greaterThan(c,vec3(.9985)))?vec3(1.):d,1.);
      }`,
    { tA: null, uBlack: 0 }
  );

  gfx.present = (src, time = 0, black = 0) => {
    presentPass.u.tA.value = src.texture;
    presentPass.u.uTime.value = time;
    presentPass.u.uBlack.value = black;
    presentPass.render(null);
  };

  // Lazy linear-light GPU shutter accumulator for offline motion-blur export
  let shutterRt = null;
  let shutterAccumPass = null;
  let shutterResolvePass = null;

  function ensureShutter() {
    if (shutterRt) return;
    const prevOwner = gfx.owner;
    gfx.owner = null;
    shutterRt = gfx.target({ type: THREE.HalfFloatType });
    gfx.owner = prevOwner;

    shutterAccumPass = gfx.pass(
      GLSL_COLOR +
        `uniform sampler2D tA;
        void main(){
          vec3 c = clamp(texture(tA, vUv).rgb, 0., 1.);
          o = vec4(toLin(c), 1.);
        }`,
      { tA: null },
      { blending: THREE.CustomBlending, transparent: true }
    );
    shutterAccumPass.material.blendSrc = THREE.OneFactor;
    shutterAccumPass.material.blendDst = THREE.OneFactor;
    shutterAccumPass.material.blendEquation = THREE.AddEquation;
    shutterAccumPass.material.blendSrcAlpha = THREE.OneFactor;
    shutterAccumPass.material.blendDstAlpha = THREE.OneFactor;

    shutterResolvePass = gfx.pass(
      GLSL_COLOR +
        `uniform sampler2D tA;
        uniform float uScale;
        void main(){
          vec3 lin = max(texture(tA, vUv).rgb * uScale, 0.);
          o = vec4(clamp(toSrgb(lin), 0., 1.), 1.);
        }`,
      { tA: null, uScale: 1 }
    );
  }

  gfx.shutterBegin = () => {
    ensureShutter();
    renderer.setRenderTarget(shutterRt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
  };

  gfx.shutterAccum = (src) => {
    if (!shutterRt) ensureShutter();
    shutterAccumPass.u.tA.value = src.texture || src;
    shutterAccumPass.render(shutterRt);
  };

  gfx.shutterResolve = (out, scale = 1) => {
    if (!shutterRt) return;
    shutterResolvePass.u.tA.value = shutterRt.texture;
    shutterResolvePass.u.uScale.value = scale;
    shutterResolvePass.render(out);
  };

  gfx.rendererInfo = () => {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
      vendor: ext ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR)),
    };
  };

  return gfx;
}
