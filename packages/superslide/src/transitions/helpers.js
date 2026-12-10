/**
 * Shared GPU helpers for SuperSlide transitions:
 * - Pooled MSAA render target (msaaTarget)
 * - Linear-space mipmapped texture sampler (mipSampler)
 * - Two-stage Gaussian mask blur for soft cast shadows (maskBlur)
 * - Exact 2D projective homography solver (homography)
 * - High-quality mipmapped quad portal compositor (createPortalCompositor)
 * - Default 3D perspective flip quad fallback (defaultFlipQuad)
 */

import * as THREE from "three";
import { GLSL_COLOR } from "../glsl.js";

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const invRange = (x, a, b) => clamp01((x - a) / (b - a));
export const smooth = (x) => x * x * (3 - 2 * x);
export const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
export const mix = (a, b, t) => a + (b - a) * t;

const poolByGfx = new WeakMap();

export function pooled(ctx, key, factory) {
  let map = poolByGfx.get(ctx.gfx);
  if (!map) {
    map = new Map();
    poolByGfx.set(ctx.gfx, map);
  }
  if (!map.has(key)) map.set(key, factory());
  return map.get(key);
}

/** Shared 4x MSAA render target with depth buffer. */
export const msaaTarget = (ctx) =>
  pooled(ctx, "ms", () => ctx.gfx.target({ samples: 4, depth: true }));

/** Shared linear-space mipmapped copy of an sRGB render target. */
export const mipSampler = (ctx, slot = 0) =>
  pooled(ctx, "mips" + slot, () => createMipSampler(ctx));

export function createMipSampler(ctx, { scale = 1 } = {}) {
  const rt = ctx.gfx.target({ mips: true, scale });
  rt.texture.anisotropy = 8;
  const pass = ctx.gfx.pass(
    GLSL_COLOR +
      "uniform sampler2D tA; void main(){ o=vec4(toLin(clamp(texture(tA,vUv).rgb,0.,1.)),1.); }",
    { tA: null }
  );
  return {
    rt,
    get texture() {
      return rt.texture;
    },
    update(src) {
      pass.u.tA.value = src.texture;
      pass.render(rt);
      return rt.texture;
    },
  };
}

/** Shared near + far blurred alpha-mask generator for soft drop shadows. */
export const maskBlur = (ctx) => pooled(ctx, "mask", () => createMaskBlur(ctx));

export function createMaskBlur(ctx, scale = 0.25) {
  const gfx = ctx.gfx;
  const t1 = gfx.target({ scale });
  const near = gfx.target({ scale });
  const t2 = gfx.target({ scale: scale * 0.5 });
  const far = gfx.target({ scale: scale * 0.5 });

  const blurPass = gfx.pass(
    `uniform sampler2D tA; uniform vec2 uD; uniform float uCh;
     void main(){
       float s=0., w=0.;
       for(int i=-7;i<=7;i++){
         float k=exp(-float(i*i)/22.);
         vec4 t=texture(tA,vUv+uD*float(i));
         s+=k*(uCh>.5?t.a:t.r);
         w+=k;
       }
       o=vec4(s/w,0.,0.,1.);
     }`,
    { tA: null, uD: new THREE.Vector2(), uCh: 1 }
  );

  const run = (tex, out, dx, dy, useAlpha) => {
    blurPass.u.tA.value = tex;
    blurPass.u.uD.value.set(dx, dy);
    blurPass.u.uCh.value = useAlpha;
    blurPass.render(out);
  };

  return {
    near,
    far,
    update(alphaTex, radius = 0.004) {
      const asp = gfx.aspect;
      run(alphaTex, t1, (radius / asp) * 0.35, 0, 1);
      run(t1.texture, near, 0, radius * 0.35, 0);
      run(near.texture, t2, (radius / asp) * 1.1, 0, 0);
      run(t2.texture, far, 0, radius * 1.1, 0);
      return this;
    },
  };
}

/**
 * Compute inverse 3x3 homography matrix mapping clip-space screen coords
 * into [0, 1]^2 UV space of a 4-corner quad [tl, tr, br, bl].
 */
export function homography(corners, outMat = new THREE.Matrix3()) {
  const [tl, tr, br, bl] = corners;
  const x0 = bl[0], y0 = bl[1];
  const x1 = br[0], y1 = br[1];
  const x2 = tr[0], y2 = tr[1];
  const x3 = tl[0], y3 = tl[1];

  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (!(Math.abs(det) > 1e-12)) return null;

  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;

  outMat.set(
    x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
    y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
    g, h, 1
  );
  if (Math.abs(outMat.determinant()) < 1e-14) return null;
  outMat.invert();

  const cx = (x0 + x1 + x2 + x3) / 4;
  const cy = (y0 + y1 + y2 + y3) / 4;
  const e = outMat.elements;
  if (e[2] * cx + e[5] * cy + e[8] < 0) outMat.multiplyScalar(-1);
  return outMat;
}

/** High-quality perspective-correct quad compositor with AA edge coverage & mip filtering. */
export function createPortalCompositor(ctx) {
  const mip = mipSampler(ctx);
  const H = new THREE.Matrix3();
  const shadeVec = new THREE.Vector3(1, 1, 1);
  const rimColVec = new THREE.Vector3(1, 1, 1);
  const tmpColor = new THREE.Color();

  const pass = ctx.gfx.pass(
    GLSL_COLOR +
      `uniform sampler2D tTop,tBase,tMip; uniform mat3 uH; uniform float uA,uCircle,uAsp,uRimStrength; uniform vec2 uCCenter; uniform vec3 uShade,uRimColor;
      void main(){
        vec4 base=texture(tBase,vUv);
        vec3 q=uH*vec3(vUv*2.-1.,1.);
        vec2 uv=q.xy/q.z;
        vec2 gx=dFdx(uv), gy=dFdy(uv);
        vec2 g=vec2(length(vec2(gx.x,gy.x)),length(vec2(gx.y,gy.y)))+1e-9;
        vec2 e0=uv/g+.5, e1=(1.-uv)/g+.5;
        vec4 e=clamp(vec4(e0,e1)+1e-3,0.,1.);
        float cov=q.z>1e-7?e.x*e.y*e.z*e.w:0.;
        float rimGlow=0.;
        if(uCircle>0.001){
          vec2 cp=(uv-uCCenter)*vec2(mix(1.,uAsp,uCircle),1.);
          float cr=length(cp);
          float maxR=mix(1.38,.43,uCircle);
          float soft=mix(.01,.048,uCircle);
          float cm=1.-smoothstep(maxR-soft,maxR,cr);
          if(uRimStrength>0.001){
            rimGlow=exp(-pow((cr-(maxR-soft*.42))/max(.014,soft*.50),2.))*uCircle*uA*uRimStrength;
          }
          cov*=cm;
        }
        float k=cov*uA;
        if(k<=0.&&rimGlow<=0.002){ o=base; return; }
        vec2 rs=vec2(textureSize(tTop,0));
        float m=max(length(gx*rs),length(gy*rs));
        vec2 cu=clamp(uv,0.,1.);
        vec3 sharp=texture(tTop,cu).rgb;
        float f=smoothstep(1.015,1.4,m);
        vec3 lt=toLin(clamp(sharp,0.,1.));
        if(f>0.) lt=mix(lt,textureGrad(tMip,cu,gx*.8,gy*.8).rgb,f);
        lt*=uShade;
        vec3 lb=toLin(clamp(base.rgb,0.,1.));
        bool id=k>.9995&&f<=0.&&rimGlow<=0.001&&all(lessThan(abs(uShade-1.),vec3(1e-4)));
        vec3 comp=mix(lb,lt,k)+uRimColor*rimGlow;
        o=vec4(id?sharp:toSrgb(clamp(comp,0.,1.)),1.);
      }`,
    {
      tTop: null,
      tBase: null,
      tMip: null,
      uH: H,
      uA: 1,
      uShade: shadeVec,
      uCircle: 0,
      uAsp: 16 / 9,
      uCCenter: new THREE.Vector2(0.5, 0.5),
      uRimColor: rimColVec,
      uRimStrength: 0,
    }
  );

  return {
    draw(baseRt, topRt, quadSpec, outRt) {
      const alpha = quadSpec && quadSpec.c ? (quadSpec.a ?? 1) : 0;
      if (!(alpha > 0) || !homography(quadSpec.c, H)) {
        ctx.gfx.copy(baseRt, outRt);
        return;
      }
      pass.u.tMip.value = mip.update(topRt);
      pass.u.tTop.value = topRt.texture;
      pass.u.tBase.value = baseRt.texture;
      pass.u.uA.value = Math.min(1, alpha);
      pass.u.uCircle.value = quadSpec.circle ?? 0;
      pass.u.uAsp.value = ctx.gfx.aspect || 16 / 9;
      const cc = quadSpec.circleCenter;
      if (Array.isArray(cc)) pass.u.uCCenter.value.set(cc[0], cc[1]);
      else pass.u.uCCenter.value.set(0.5, 0.5);
      const rc = quadSpec.rimColor;
      if (Array.isArray(rc) && rc.length >= 3) {
        rimColVec.set(rc[0], rc[1], rc[2]);
      } else if (rc && typeof rc.r === "number") {
        rimColVec.set(rc.r, rc.g, rc.b);
      } else if (typeof rc === "string" || typeof rc === "number") {
        tmpColor.set(rc);
        rimColVec.set(tmpColor.r, tmpColor.g, tmpColor.b);
      } else {
        rimColVec.set(1, 1, 1);
      }
      pass.u.uRimStrength.value = Math.max(0, Number(quadSpec.rimStrength) || 0);
      const sh = quadSpec.shade ?? 1;
      if (Array.isArray(sh)) shadeVec.set(sh[0], sh[1], sh[2]);
      else shadeVec.set(sh, sh, sh);
      pass.render(outRt);
    },
  };
}

/** Fallback 3D perspective swoosh quad when a scene does not implement portal.in/out. */
export function defaultFlipQuad(aspect, t) {
  const ry = -0.62 * smooth(clamp01(t * 1.1));
  const rx = 0.16 * smooth(t);
  const dz = -9 * t * t * (1.6 - 0.6 * t);
  const f = 2.6;
  const dx = 0.9 * t * t;
  const dy = 0.35 * t * t;
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cx = Math.cos(rx), sx = Math.sin(rx);
  return [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([u, v]) => {
    let x = u * aspect;
    let y = v;
    let z = 0;
    [y, z] = [y * cx, y * sx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    const p = f / (f - (z + dz));
    return [((x + dx * 3) * p) / aspect, (y + dy * 2) * p];
  });
}
