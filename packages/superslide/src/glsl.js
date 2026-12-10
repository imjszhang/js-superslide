/**
 * Reusable GLSL 300 es shader library chunks.
 */

export const GLSL_HASH = `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
vec2 hash21(float p){vec3 p3=fract(vec3(p)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
vec3 hash33(vec3 p3){p3=fract(p3*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yxz+33.33);return fract((p3.xxy+p3.yxx)*p3.zyx);}
`;

export const GLSL_NOISE =
  GLSL_HASH +
  `
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<5;i++){s+=a*vnoise(p);p=m*p*2.03;a*=.5;}return s;}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;

export const GLSL_SDF = `
float sdBox(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float sdBox2(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float sdRound2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float sdCapsule(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
float sdSeg2(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}
float sdTorus(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
mat2 rot2(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
`;

export const GLSL_COLOR = `
vec3 toLin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 blackbody(float t){t/=100.;vec3 c;c.r=t<66.?1.:clamp(1.292936*pow(t-60.,-.1332047),0.,1.);c.g=t<66.?clamp(.3900816*log(t)-.6318414,0.,1.):clamp(1.129891*pow(t-60.,-.0755148),0.,1.);c.b=t>=66.?1.:t<=19.?0.:clamp(.5432068*log(t-10.)-1.196254,0.,1.);return c;}
`;

export const GLSL_OPTICS = `
float fresnelSchlick(float cosTheta, float F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - max(cosTheta, 0.0), 0.0, 1.0), 5.0);
}
float intersectPlane(vec3 ro, vec3 rd, vec3 p0, vec3 n) {
  float denom = dot(rd, n);
  if (abs(denom) < 1e-5) return -1.0;
  return dot(p0 - ro, n) / denom;
}
vec3 chromaticSample(sampler2D tex, vec2 uv, vec2 shift) {
  return vec3(
    texture(tex, clamp(uv + shift, 0.0, 1.0)).r,
    texture(tex, clamp(uv, 0.0, 1.0)).g,
    texture(tex, clamp(uv - shift, 0.0, 1.0)).b
  );
}
vec3 spectralDispersion(float t) {
  float x = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.20, 0.36, 0.72);
  vec3 c1 = vec3(0.10, 0.72, 0.72);
  vec3 c2 = vec3(0.38, 0.78, 0.42);
  vec3 c3 = vec3(0.95, 0.68, 0.22);
  vec3 c4 = vec3(0.84, 0.26, 0.18);
  return x < 0.25 ? mix(c0, c1, x * 4.0)
       : x < 0.50 ? mix(c1, c2, (x - 0.25) * 4.0)
       : x < 0.75 ? mix(c2, c3, (x - 0.50) * 4.0)
                  : mix(c3, c4, (x - 0.75) * 4.0);
}
float softRectShadow(vec2 uv, vec2 center, vec2 halfExt, float feather) {
  vec2 q = abs(uv - center) - halfExt;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return 1.0 - smoothstep(0.0, max(1e-4, feather), d);
}
vec3 studioEnvRadiance(
  vec3 rd, float rough, vec3 sunDir, vec3 sunCol, vec3 skyCol, vec3 groundCol, vec3 rimCol, float style
) {
  vec3 d = normalize(rd);
  float elev = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horiz = mix(skyCol, sunCol * 0.42, 0.24) * 1.15;
  vec3 skyGrad = d.y >= 0.0
    ? mix(horiz, skyCol, pow(clamp(d.y, 0.0, 1.0), mix(0.55, 1.1, rough)))
    : mix(horiz * 0.65, groundCol, pow(clamp(-d.y, 0.0, 1.0), 0.65));
  float mu = max(dot(d, normalize(sunDir)), 0.0);
  float sunExp = mix(96.0, 4.0, rough * rough);
  vec3 sunLobe = sunCol * pow(mu, sunExp) * mix(0.45, 0.08, rough);
  if (style < 0.5) {
    return mix(skyGrad + sunLobe, mix(groundCol, skyCol, elev), rough * 0.48);
  }
  float rClamped = clamp(rough, 0.0, 1.0);
  float sharpEdge = mix(0.085, 0.38, sqrt(rClamped));
  if (style < 1.5) {
    // Darkroom softbox strips with smooth perceptual Gaussian-feathered edges (avoids binary stepping on smooth curved dielectrics)
    vec3 baseCol = mix(groundCol * 0.42, skyCol * 0.16, elev);
    float topStrip = smoothstep(0.40 - sharpEdge, 0.58 + sharpEdge, d.y) * exp(-pow(d.x / (0.58 + sharpEdge * 0.8), 2.0));
    float leftRimStrip = exp(-pow((d.x + 0.68) / (0.16 + sharpEdge * 0.65), 2.0)) * smoothstep(-0.30, 0.24 + sharpEdge * 0.3, d.y);
    float rightKeyStrip = exp(-pow((d.x - 0.72) / (0.15 + sharpEdge * 0.65), 2.0)) * exp(-pow((d.y - 0.16) / (0.28 + sharpEdge * 0.65), 2.0));
    float negFill = mix(0.24, 1.0, smoothstep(0.01, 0.20 + sharpEdge, abs(d.y - 0.01)));
    vec3 col = baseCol * negFill
      + mix(vec3(1.0), sunCol, 0.38) * topStrip * mix(1.35, 0.28, rClamped)
      + rimCol * leftRimStrip * mix(1.55, 0.32, rClamped)
      + sunCol * rightKeyStrip * mix(1.25, 0.24, rClamped)
      + sunLobe * 0.85;
    return max(col, vec3(0.0));
  }
  if (style < 2.5) {
    // High-key studio cyclorama softbox + twin feathered side reflectors + floor bounce
    float ceilBox = smoothstep(0.30 - sharpEdge, 0.50 + sharpEdge, d.y);
    float sideCards = exp(-pow((abs(d.x) - 0.78) / (0.20 + sharpEdge * 0.7), 2.0));
    vec3 col = mix(groundCol * 0.85, skyCol * 0.48, elev)
      + (skyCol + vec3(0.45)) * ceilBox * mix(1.45, 0.42, rClamped)
      + mix(rimCol, sunCol, d.x * 0.5 + 0.5) * sideCards * mix(1.10, 0.26, rClamped)
      + sunLobe;
    return max(col, vec3(0.0));
  }
  // Architectural mullioned window daylight
  float winPaneX = smoothstep(0.04, 0.08 + sharpEdge, abs(fract(d.x * 3.5) - 0.5));
  float winPaneY = smoothstep(0.04, 0.08 + sharpEdge, abs(fract(d.y * 2.5) - 0.5));
  float winMask = smoothstep(0.30 + sharpEdge, 0.05, abs(d.x - 0.52)) * smoothstep(-0.08, 0.15, d.y) * smoothstep(0.76, 0.42, d.y);
  vec3 col = mix(groundCol * 0.5, skyCol * 0.28, elev)
    + sunCol * winMask * winPaneX * winPaneY * mix(1.85, 0.36, rough)
    + rimCol * smoothstep(-0.2, -0.7, d.x) * 0.35
    + sunLobe * 0.65;
  return max(col, vec3(0.0));
}
vec3 refractBack(
  sampler2D backTex, sampler2D blurTex, vec2 screenUv, vec3 viewN,
  float strength, float dispersion, float frost
) {
  vec2 nOff = viewN.xy * strength;
  vec2 uvR = clamp(screenUv - nOff * (1.0 + dispersion), 0.002, 0.998);
  vec2 uvG = clamp(screenUv - nOff, 0.002, 0.998);
  vec2 uvB = clamp(screenUv - nOff * (1.0 - dispersion), 0.002, 0.998);
  vec3 sharpCol = vec3(
    texture(backTex, uvR).r,
    texture(backTex, uvG).g,
    texture(backTex, uvB).b
  );
  vec3 blurCol = vec3(
    texture(blurTex, uvR).r,
    texture(blurTex, uvG).g,
    texture(blurTex, uvB).b
  );
  return mix(sharpCol, blurCol, clamp(frost, 0.0, 1.0));
}
`;

export const GLSL_ATMOS = `
float _atHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float _atNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_atHash(i), _atHash(i + vec2(1.0, 0.0)), f.x),
    mix(_atHash(i + vec2(0.0, 1.0)), _atHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float _atFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    s += a * _atNoise(p);
    p = m * p * 2.04 + vec2(1.7, 3.1);
    a *= 0.5;
  }
  return s;
}
vec3 skyRadiance(vec3 rd, vec3 sunDir, vec3 zenithCol, vec3 horizonCol, vec3 sunCol) {
  vec3 d = normalize(rd);
  vec3 s = normalize(sunDir);
  float elev = clamp(d.y, 0.0, 1.0);
  float rayleighT = pow(1.0 - elev, 2.35);
  vec3 sky = mix(zenithCol, horizonCol, rayleighT);
  // Subtle warm belt directly above the horizon when sun is low
  float horizonGlow = exp(-abs(d.y) * 9.5);
  float mu = max(dot(d, s), 0.0);
  float g = 0.76;
  float mie = (1.0 - g * g) / (4.0 * 3.14159265 * pow(max(1.0 + g * g - 2.0 * g * mu, 0.02), 1.5));
  sky += sunCol * (mie * 0.075 + pow(mu, 10.0) * 0.28 * (0.35 + 0.65 * horizonGlow));
  sky += mix(horizonCol, sunCol, 0.45) * horizonGlow * 0.16 * (0.4 + 0.6 * pow(mu, 2.0));
  // Crisp HDR solar disc with limb softening
  float sunDisc = smoothstep(0.9986, 0.99965, dot(d, s));
  sky += sunCol * sunDisc * 6.5;
  // Subtle zenith saturation richness
  sky *= mix(0.86, 1.0, smoothstep(0.95, 0.15, elev));
  return max(sky, vec3(0.0));
}
vec4 cloudLayer(vec3 ro, vec3 rd, vec3 sunDir, float height, float time, float coverage) {
  vec3 d = normalize(rd);
  if (d.y <= 0.012) return vec4(0.0);
  vec3 s = normalize(sunDir);
  float dist = (height - ro.y) / d.y;
  if (dist <= 0.0) return vec4(0.0);
  vec2 p = (ro.xz + d.xz * min(dist, 420.0)) * 0.0085;
  vec2 drift = vec2(time * 0.0045, time * 0.0018);
  vec2 warp = vec2(_atFbm(p * 0.65 + drift), _atFbm(p * 0.65 - drift + vec2(4.2, 1.9)));
  float base = _atFbm(p + warp * 0.62 + drift);
  float detail = _atFbm(p * 2.6 - drift * 1.4 + warp * 0.35);
  float raw = base * 0.74 + detail * 0.26;
  float thresh = clamp(1.0 - coverage, 0.15, 0.85);
  float dens = smoothstep(thresh, thresh + 0.28, raw);
  // Directional lighting step toward sun for sculpted lit crowns vs cool bases
  vec2 sunStep = s.xz / max(s.y + 0.28, 0.28) * 0.095;
  float occ = _atFbm(p + sunStep + warp * 0.56 + drift) * 0.74 + detail * 0.26;
  float lit = clamp(1.0 - smoothstep(thresh - 0.04, thresh + 0.34, occ) * 0.78 + (base - occ) * 1.45, 0.0, 1.0);
  float mu = max(dot(d, s), 0.0);
  float silver = pow(mu, 7.0) * (1.0 - dens * 0.55) * 0.9;
  vec3 shadowTint = vec3(0.30, 0.41, 0.57);
  vec3 sunlitTint = vec3(1.24, 1.12, 0.94);
  vec3 col = mix(shadowTint, sunlitTint, lit) + vec3(1.35, 1.08, 0.72) * silver;
  // Crisp aerial fade toward the horizon line so no abrupt cut appears
  float horizonFade = smoothstep(0.015, 0.14, d.y) * exp(-dist * 0.0022);
  return vec4(col, clamp(dens * horizonFade, 0.0, 0.94));
}
vec3 aerialPerspective(vec3 col, float dist, vec3 rd, vec3 sunDir, vec3 fogCol, vec3 sunCol, float density) {
  float fogAmt = 1.0 - exp(-pow(max(dist, 0.0) * density, 1.18));
  float mu = max(dot(normalize(rd), normalize(sunDir)), 0.0);
  vec3 scatterCol = mix(fogCol, sunCol, pow(mu, 5.0) * 0.48);
  return mix(col, scatterCol, clamp(fogAmt, 0.0, 0.96));
}
float sunShaftScatter(vec2 uv, vec2 sunUv, float asp, float intensity) {
  vec2 d = (uv - sunUv) * vec2(asp, 1.0);
  float r = length(d);
  float ang = atan(d.y, d.x);
  float rays = 0.52 + 0.28 * sin(ang * 9.0 + 0.6) + 0.20 * cos(ang * 17.0 - 1.1);
  rays *= 0.65 + 0.35 * _atNoise(vec2(ang * 6.5, r * 1.8));
  float falloff = exp(-r * 1.75) * smoothstep(0.0, 0.08, r);
  return max(rays * falloff * intensity, 0.0);
}
`;

export const GLSL_SURFACE = `
float _sfHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float _sfNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_sfHash(i), _sfHash(i + vec2(1.0, 0.0)), f.x),
    mix(_sfHash(i + vec2(0.0, 1.0)), _sfHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float _sfFbm(vec2 p) {
  float a = 0.5, s = 0.0;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    s += a * _sfNoise(p);
    p = m * p * 2.02;
    a *= 0.5;
  }
  return s;
}
float paperGrain(vec2 p) {
  float pulp = _sfFbm(p * 3.2);
  float fineH = _sfNoise(vec2(p.x * 38.0 + pulp * 2.1, p.y * 9.0));
  float fineV = _sfNoise(vec2(p.x * 9.5, p.y * 36.0 - pulp * 1.9));
  float tooth = _sfNoise(p * 84.0);
  return clamp(0.5 + (pulp - 0.5) * 0.46 + (fineH - 0.5) * 0.20 + (fineV - 0.5) * 0.20 + (tooth - 0.5) * 0.14, 0.0, 1.0);
}
float stoneGrain(vec2 p, vec2 tileSize, out float seam) {
  vec2 safeTile = max(tileSize, vec2(0.05));
  vec2 gp = p / safeTile;
  float row = floor(gp.y);
  gp.x += mod(row, 2.0) * 0.5;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);
  float edgeX = min(f.x, 1.0 - f.x) * safeTile.x;
  float edgeY = min(f.y, 1.0 - f.y) * safeTile.y;
  float fw = max(length(fwidth(p)) * 0.85, 0.008);
  seam = 1.0 - smoothstep(0.006, 0.006 + fw + 0.014, min(edgeX, edgeY));
  float blockTone = (_sfHash(cell) - 0.5) * 0.12;
  float strata = (_sfFbm(vec2(p.x * 0.45 + cell.y * 3.7, p.y * 3.6 + _sfNoise(p * 1.4) * 0.35)) - 0.5) * 0.22;
  float pores = smoothstep(0.68, 0.86, _sfNoise(vec2(p.x * 11.5, p.y * 28.0))) * -0.14;
  float micro = (_sfNoise(p * 18.0) - 0.5) * 0.08;
  return clamp(0.76 + blockTone + strata + pores + micro - seam * 0.28, 0.18, 1.08);
}
vec2 waterRipples(vec2 p, float t) {
  vec2 grad = vec2(0.0);
  vec2 d1 = vec2(0.86, 0.51);
  vec2 d2 = vec2(-0.62, 0.78);
  vec2 d3 = vec2(0.24, -0.97);
  vec2 d4 = vec2(-0.92, -0.39);
  grad += d1 * cos(dot(p, d1) * 1.9 + t * 1.15) * 0.018;
  grad += d2 * cos(dot(p, d2) * 3.4 - t * 1.48) * 0.013;
  grad += d3 * cos(dot(p, d3) * 6.8 + t * 2.05) * 0.0085;
  grad += d4 * cos(dot(p, d4) * 12.5 - t * 2.45) * 0.005;
  float e = 0.08;
  float n0 = _sfFbm(p * 1.45 + vec2(t * 0.18, -t * 0.11));
  float nx = _sfFbm((p + vec2(e, 0.0)) * 1.45 + vec2(t * 0.18, -t * 0.11));
  float ny = _sfFbm((p + vec2(0.0, e)) * 1.45 + vec2(t * 0.18, -t * 0.11));
  grad += vec2(nx - n0, ny - n0) / e * 0.018;
  return grad;
}
vec3 perturbNormal2(vec3 N, vec2 uv, float scale, float strength) {
  float e = 0.004;
  float h0 = _sfFbm(uv * scale);
  float hx = _sfFbm((uv + vec2(e, 0.0)) * scale);
  float hy = _sfFbm((uv + vec2(0.0, e)) * scale);
  vec2 g = vec2(hx - h0, hy - h0) / e * strength;
  vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, N));
  vec3 B = cross(N, T);
  return normalize(N - T * g.x - B * g.y);
}
float sampleShadowPCF(sampler2D shadowMap, vec4 shadowCoord, float bias, float radiusTexels) {
  vec3 proj = shadowCoord.xyz / max(shadowCoord.w, 1e-5) * 0.5 + 0.5;
  if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z >= 0.999) {
    return 1.0;
  }
  vec2 texel = 1.0 / vec2(textureSize(shadowMap, 0));
  float rot = _sfHash(gl_FragCoord.xy) * 6.2831853;
  float lit = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * radiusTexels;
    float a = float(i) * 2.39996323 + rot;
    vec2 ofs = vec2(cos(a), sin(a)) * r * texel;
    float depthVal = texture(shadowMap, proj.xy + ofs).r;
    lit += proj.z - bias <= depthVal ? 1.0 : 0.0;
  }
  return lit / 12.0;
}
vec3 hemiBounceLight(
  vec3 N, vec3 L, vec3 V, vec3 albedo,
  vec3 sunCol, vec3 skyCol, vec3 groundCol,
  float rough, float f0, float ao, float sss, vec3 sssCol, float shadow
) {
  vec3 n = normalize(N);
  vec3 l = normalize(L);
  vec3 v = normalize(V);
  vec3 h = normalize(l + v);
  float ndl = max(dot(n, l), 0.0);
  float ndv = max(dot(n, v), 1e-4);
  float ndh = max(dot(n, h), 0.0);
  float vdh = max(dot(v, h), 0.0);
  float a = max(rough * rough, 0.02);
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(3.14159265 * denom * denom, 1e-5);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  float F = f0 + (1.0 - f0) * pow(1.0 - vdh, 5.0);
  vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 1e-4) * sunCol * ndl * shadow;
  vec3 diff = albedo * (1.0 - F) * (ndl / 3.14159265) * sunCol * shadow;
  // Cool sky dome irradiance contrasted with warm bounced sunlit ground radiance
  float hemi = n.y * 0.5 + 0.5;
  float oppSun = clamp(dot(n, -vec3(l.x, 0.0, l.z)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 amb = mix(groundCol * (0.78 + 0.36 * oppSun), skyCol, hemi) * albedo * ao;
  // Backlit subsurface translucency for alabaster, paper, foliage, sails
  float backAmt = pow(clamp(dot(v, -normalize(l + n * 0.35)), 0.0, 1.0), 3.0);
  float wrapBack = clamp((dot(-n, l) + 0.45) / 1.45, 0.0, 1.0);
  vec3 trans = sssCol * sss * (backAmt * 0.72 + wrapBack * 0.28) * sunCol;
  return max(diff + spec + amb + trans, vec3(0.0));
}
`;

/**
 * Style-neutral procedural math & multi-frequency surface primitives (GLSL 300 es, self-contained):
 * - Domain-warped FBM, ridged multifractal, Worley/Voronoi cellular field, interleaved gradient noise
 * - Triplanar procedural sampling & anisotropic brushed/fibrous micro-grain (zero repetitive grid motifs)
 * - Screen-space derivative crisp hairline / grid / ring AA helpers (`aaLine`, `aaGrid`)
 */
export const GLSL_MATH = `
float mIgn(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
float mHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 mHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float mHash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float mNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mHash21(i), mHash21(i + vec2(1.0, 0.0)), u.x),
    mix(mHash21(i + vec2(0.0, 1.0)), mHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float mNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(
      mix(mHash31(i), mHash31(i + vec3(1, 0, 0)), u.x),
      mix(mHash31(i + vec3(0, 1, 0)), mHash31(i + vec3(1, 1, 0)), u.x),
      u.y
    ),
    mix(
      mix(mHash31(i + vec3(0, 0, 1)), mHash31(i + vec3(1, 0, 1)), u.x),
      mix(mHash31(i + vec3(0, 1, 1)), mHash31(i + vec3(1, 1, 1)), u.x),
      u.y
    ),
    u.z
  );
}
float mFbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * mNoise2(p);
    p = r * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return s;
}
float mRidge2(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 1.0;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    float n = 1.0 - abs(mNoise2(p) * 2.0 - 1.0);
    n = n * n * w;
    w = clamp(n * 1.85, 0.0, 1.0);
    s += n * a;
    p = r * p * 2.08 + vec2(9.2, 5.7);
    a *= 0.5;
  }
  return s;
}
float mWarpFbm(vec2 p, float strength) {
  vec2 q = vec2(mFbm2(p, 4), mFbm2(p + vec2(5.2, 1.3), 4));
  vec2 r = vec2(mFbm2(p + q * strength + vec2(1.7, 9.2), 4), mFbm2(p + q * strength + vec2(8.3, 2.8), 4));
  return mFbm2(p + r * strength, 5);
}
// Returns vec2(nearestDist, edgeDistToSecond) for crisp fracture/cell shading
vec2 mVoronoi(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 oPt = mHash22(n + g);
      vec2 r = g + oPt - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec2(sqrt(d1), sqrt(d2) - sqrt(d1));
}
float mTriplanarFbm(vec3 wp, vec3 wn, float scale) {
  vec3 w = pow(abs(normalize(wn)) + 1e-4, vec3(4.0));
  w /= (w.x + w.y + w.z);
  return mFbm2(wp.yz * scale, 4) * w.x
       + mFbm2(wp.xz * scale, 4) * w.y
       + mFbm2(wp.xy * scale, 4) * w.z;
}
vec3 mPerturbNormal3(vec3 wp, vec3 wn, float scale, float strength) {
  float e = 0.015 / max(scale, 0.05);
  float c0 = mNoise3(wp * scale) * 0.65 + mNoise3(wp * scale * 2.7) * 0.35;
  float gx = (mNoise3((wp + vec3(e, 0, 0)) * scale) * 0.65 + mNoise3((wp + vec3(e, 0, 0)) * scale * 2.7) * 0.35) - c0;
  float gy = (mNoise3((wp + vec3(0, e, 0)) * scale) * 0.65 + mNoise3((wp + vec3(0, e, 0)) * scale * 2.7) * 0.35) - c0;
  float gz = (mNoise3((wp + vec3(0, 0, e)) * scale) * 0.65 + mNoise3((wp + vec3(0, 0, e)) * scale * 2.7) * 0.35) - c0;
  vec3 grad = vec3(gx, gy, gz) / e;
  vec3 surfGrad = grad - wn * dot(grad, wn);
  return normalize(wn - surfGrad * strength);
}
float mAnisoGrain(vec2 p, vec2 stretch, float warp) {
  float w = mFbm2(p * 1.4, 3) * warp;
  float fine = mNoise2(vec2(p.x * stretch.x + w, p.y * stretch.y - w));
  float micro = mNoise2(vec2(p.x * stretch.x * 3.1, p.y * stretch.y * 2.3 + w * 1.7));
  return clamp(0.5 + (fine - 0.5) * 0.68 + (micro - 0.5) * 0.32, 0.0, 1.0);
}
float aaLine(float dist, float halfWidth) {
  float fw = max(fwidth(dist), 1e-5);
  return 1.0 - smoothstep(max(0.0, halfWidth - fw * 0.65), halfWidth + fw * 0.65, abs(dist));
}
float aaGrid(vec2 coord, float halfWidth) {
  vec2 g = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(1e-5));
  float line = min(g.x, g.y);
  return 1.0 - clamp(line - halfWidth, 0.0, 1.0);
}
`;

/**
 * Style-neutral optical medium & depth-interaction math (GLSL 300 es, self-contained):
 * - `filteredWaveGrad`: distance-bandlimited 6-wave + capillary normal slope (eliminates horizon moire)
 * - `sparkleGlint`: distance-stabilized dual-lobe solar/point specular trail for liquid/wet planes
 * - `beerAbsorb`: physical Beer-Lambert spectral attenuation across thickness
 * - `linearDepthOf` & `contactEdge`: soft intersection factor against scene depth for foam/glass/mist edges
 * - `heightFogFactor`: analytical ray-integrated exponential height fog matching `stageShade()`
 */
export const GLSL_MEDIUM = `
float _mdHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float _mdNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_mdHash(i), _mdHash(i + vec2(1.0, 0.0)), u.x),
    mix(_mdHash(i + vec2(0.0, 1.0)), _mdHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
vec2 filteredWaveGrad(vec2 xz, float time, float camDist, float scale) {
  vec2 p = xz * max(scale, 0.05);
  float dist = max(camDist, 0.0);
  vec2 dirs[6];
  dirs[0] = vec2(0.22, 0.975);
  dirs[1] = vec2(-0.38, 0.925);
  dirs[2] = vec2(0.64, 0.768);
  dirs[3] = vec2(-0.71, 0.704);
  dirs[4] = vec2(0.14, -0.990);
  dirs[5] = vec2(-0.52, -0.854);
  float freqs[6];
  freqs[0] = 0.72; freqs[1] = 1.48; freqs[2] = 2.95;
  freqs[3] = 5.60; freqs[4] = 10.8; freqs[5] = 19.5;
  float amps[6];
  amps[0] = 0.011; amps[1] = 0.009; amps[2] = 0.007;
  amps[3] = 0.005; amps[4] = 0.0034; amps[5] = 0.002;
  float speeds[6];
  speeds[0] = 0.75; speeds[1] = 1.12; speeds[2] = 1.55;
  speeds[3] = 2.05; speeds[4] = 2.55; speeds[5] = 3.10;
  vec2 g = vec2(0.0);
  // Attenuate each octave smoothly once its wavelength approaches sub-pixel horizon spacing
  for (int i = 0; i < 6; i++) {
    float nyq = 1.0 / (1.0 + pow(dist * freqs[i] * scale * 0.0085, 2.0));
    float ph = dot(p, dirs[i]) * freqs[i] + time * speeds[i];
    g += dirs[i] * cos(ph) * amps[i] * freqs[i] * nyq;
  }
  float capFade = smoothstep(56.0, 8.0, dist);
  if (capFade > 1e-3) {
    vec2 q = p * 3.1 + vec2(time * 0.34, -time * 0.60);
    vec2 r = p * 4.5 - vec2(time * 0.44, time * 0.68);
    g += vec2(_mdNoise(q) - 0.5, _mdNoise(r) - 0.5) * 0.08 * capFade;
  }
  return g;
}
float sparkleGlint(vec3 N, vec3 L, vec3 V, float camDist, float nearExp, float farExp) {
  float nearT = smoothstep(108.0, 10.0, max(camDist, 0.0));
  vec3 H = normalize(L + V);
  float ndh = max(dot(normalize(N), H), 0.0);
  float sharpExp = mix(farExp, nearExp, nearT);
  float sharp = pow(ndh, sharpExp) * mix(2.2, 22.0, nearT);
  float broad = pow(ndh, max(16.0, farExp * 0.48)) * 1.4;
  return sharp + broad;
}
vec3 beerAbsorb(vec3 sigma, float thickness) {
  return exp(-max(sigma, vec3(0.0)) * max(thickness, 0.0));
}
float linearDepthOf(sampler2D depthTex, vec2 uv, float nearP, float farP) {
  float raw = texture(depthTex, clamp(uv, 0.0, 1.0)).r;
  float zNdc = raw * 2.0 - 1.0;
  return (2.0 * nearP * farP) / max(1e-4, farP + nearP - zNdc * (farP - nearP));
}
float contactEdge(float sceneLinearZ, float fragLinearZ, float range) {
  float delta = max(0.0, sceneLinearZ - fragLinearZ);
  return 1.0 - smoothstep(0.0, max(range, 1e-4), delta);
}
float heightFogFactor(vec3 camPos, vec3 worldPos, float density, float heightFalloff, float baseY) {
  if (density <= 1e-5) return 0.0;
  float dist = length(worldPos - camPos);
  if (heightFalloff <= 1e-4) {
    return clamp(1.0 - exp(-pow(dist * density, 1.18)), 0.0, 0.96);
  }
  float b = heightFalloff;
  float y0 = clamp(abs(camPos.y - baseY), 0.0, 180.0);
  float y1 = clamp(max(worldPos.y - baseY, 0.0), 0.0, 180.0);
  float dy = y1 - y0;
  float integral = abs(dy * b) < 1e-3
    ? exp(-y0 * b)
    : (exp(-y0 * b) - exp(-y1 * b)) / (dy * b);
  return clamp(1.0 - exp(-dist * density * clamp(integral, 0.0, 4.0)), 0.0, 0.95);
}
float contactPlaneAO(vec3 p, vec3 planeOrigin, vec3 planeNormal, float range, float strength) {
  float h = max(dot(p - planeOrigin, normalize(planeNormal)), 0.0);
  float t = smoothstep(0.0, max(range, 1e-4), h);
  return mix(1.0 - clamp(strength, 0.0, 1.0), 1.0, t * (0.65 + 0.35 * t));
}
float contactAabbAO(vec3 p, vec3 boxMin, vec3 boxMax, float range, float strength) {
  vec3 c = (boxMin + boxMax) * 0.5;
  vec3 b = max((boxMax - boxMin) * 0.5, vec3(1e-4));
  vec3 q = abs(p - c) - b;
  float d = length(max(q, vec3(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
  float t = smoothstep(0.0, max(range, 1e-4), max(d, 0.0));
  return mix(1.0 - clamp(strength, 0.0, 1.0), 1.0, t * (0.65 + 0.35 * t));
}
float contactDiscAO(vec3 p, vec3 center, vec3 axis, float radius, float range, float strength) {
  vec3 ax = normalize(axis);
  vec3 rel = p - center;
  float h = dot(rel, ax);
  float radial = length(rel - ax * h);
  vec2 q = vec2(max(radial - max(radius, 0.0), 0.0), abs(h));
  float d = length(q);
  float t = smoothstep(0.0, max(range, 1e-4), d);
  return mix(1.0 - clamp(strength, 0.0, 1.0), 1.0, t * (0.65 + 0.35 * t));
}
`;

export const FULLSCREEN_VERT = `precision highp float;
in vec3 position;
out vec2 vUv;
void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

export const FULLSCREEN_FRAG_HEAD = `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;
uniform float uTime;
`;

/**
 * Style-neutral, non-emissive tactile physical surface shaders (GLSL 300 es, self-contained).
 * Internal helpers use the \`_mt\` prefix so this chunk combines cleanly with any other GLSL_* chunk.
 */
export const GLSL_MATERIALS = `
float _mtHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float _mtNoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(_mtHash21(i), _mtHash21(i + vec2(1.0, 0.0)), u.x),
    mix(_mtHash21(i + vec2(0.0, 1.0)), _mtHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float _mtFbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * _mtNoise2(p);
    p = r * p * 2.04 + vec2(13.7, 29.3);
    a *= 0.5;
  }
  return s;
}
vec3 _mtBump(vec3 N, vec2 grad, float strength) {
  vec3 n = normalize(N);
  vec3 up = abs(n.y) < 0.985 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(up, n));
  vec3 B = cross(n, T);
  return normalize(n - (T * grad.x + B * grad.y) * strength);
}
void surfPaper(vec2 uv, vec3 baseTint, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  float pulp = _mtFbm2(uv * 3.8, 4) - 0.5;
  float laidH = _mtNoise2(vec2(uv.x * 46.0 + pulp * 2.4, uv.y * 10.5)) - 0.5;
  float laidV = _mtNoise2(vec2(uv.x * 11.0, uv.y * 44.0 - pulp * 2.2)) - 0.5;
  float tooth = _mtNoise2(uv * 96.0) - 0.5;
  float h = pulp * 0.42 + laidH * 0.24 + laidV * 0.20 + tooth * 0.14;
  float speck = smoothstep(0.84, 0.96, _mtNoise2(uv * 130.0)) * -0.045;
  albedo = max(baseTint * (1.0 + h * 0.13 + speck), vec3(0.01));
  rough = clamp(0.85 - tooth * 0.06 + pulp * 0.05, 0.74, 0.96);
  vec2 g = vec2(dFdx(h), dFdy(h)) * 6.0;
  outN = _mtBump(N, clamp(g, vec2(-0.14), vec2(0.14)), 0.08);
}
void surfWood(vec2 p, vec3 lightTint, vec3 darkTint, float plankWidth, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  float pw = max(plankWidth, 0.05);
  float row = floor(p.y / pw);
  float localY = fract(p.y / pw);
  float stagger = _mtHash21(vec2(row, 1.7)) * 3.7;
  float px = p.x + stagger;
  float plankCol = floor(px / (pw * 6.2));
  float localX = fract(px / (pw * 6.2));
  float plankSeed = _mtHash21(vec2(row * 13.1, plankCol * 7.3));

  vec2 gp = vec2(px * 0.72, p.y * 5.4 + plankSeed * 19.0);
  float warp = _mtFbm2(vec2(gp.x * 0.65, gp.y * 0.25), 3) * 2.3;
  float ringPhase = gp.y * 1.45 + warp + sin(gp.x * 1.1 + plankSeed * 6.283) * 0.65;
  float grainRing = 0.5 + 0.5 * sin(ringPhase * 3.14159265);
  grainRing = pow(grainRing, 1.55);
  float pores = _mtNoise2(vec2(px * 18.0, p.y * 72.0));
  float poreDip = smoothstep(0.76, 0.92, pores) * 0.16;
  float fine = _mtNoise2(vec2(px * 10.0, p.y * 46.0)) - 0.5;

  float fwY = max(fwidth(p.y / pw), 1e-4);
  float fwX = max(fwidth(px / (pw * 6.2)), 1e-4);
  float seamY = 1.0 - smoothstep(0.008, 0.008 + fwY * 1.6, min(localY, 1.0 - localY));
  float seamX = 1.0 - smoothstep(0.002, 0.002 + fwX * 1.4, min(localX, 1.0 - localX));
  float seam = max(seamY, seamX * 0.75);

  vec3 tone = mix(lightTint, darkTint, clamp(grainRing * 0.68 + fine * 0.18 + plankSeed * 0.22, 0.0, 1.0));
  tone *= (0.91 + plankSeed * 0.16) * (1.0 - poreDip) * (1.0 - seam * 0.58);
  albedo = max(tone, vec3(0.005));
  rough = clamp(0.38 + grainRing * 0.12 + poreDip * 0.28 + seam * 0.42 + fine * 0.06, 0.22, 0.95);

  float h = grainRing * 0.35 - poreDip * 0.35 - seam * 1.15 + fine * 0.10;
  vec2 g = vec2(dFdx(h), dFdy(h)) * 5.0;
  outN = _mtBump(N, clamp(g, vec2(-0.18), vec2(0.18)), 0.10);
}
void surfPlaster(vec3 wp, vec3 baseTint, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  vec3 w = pow(abs(normalize(N)) + 1e-4, vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec2 uvT = w.x > w.y && w.x > w.z ? wp.yz : (w.y > w.z ? wp.xz : wp.xy);
  float trowelA = _mtFbm2(uvT * 0.95 + vec2(1.4, -0.7), 4) - 0.5;
  float trowelB = _mtFbm2(vec2(uvT.x * 2.8 + trowelA * 1.1, uvT.y * 1.7), 3) - 0.5;
  float sand = _mtNoise2(uvT * 42.0) - 0.5;
  float pit = smoothstep(0.84, 0.95, _mtNoise2(uvT * 26.0)) * -0.065;
  float h = trowelA * 0.55 + trowelB * 0.32 + sand * 0.13 + pit;
  albedo = max(baseTint * (1.0 + h * 0.14), vec3(0.01));
  rough = clamp(0.84 + trowelA * 0.08 - sand * 0.05, 0.72, 0.96);
  vec2 g = vec2(dFdx(h), dFdy(h)) * 14.0;
  outN = _mtBump(N, clamp(g, vec2(-0.35), vec2(0.35)), 0.18);
}
void surfStone(vec2 p, vec3 baseTint, vec2 tileSize, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  vec2 ts = max(tileSize, vec2(0.08));
  vec2 gp = p / ts;
  gp.x += mod(floor(gp.y), 2.0) * 0.5;
  vec2 cell = floor(gp);
  vec2 f = fract(gp);
  float cRand = _mtHash21(cell);
  float fw = max(length(fwidth(p)) * 0.9, 0.006);
  float edge = min(min(f.x, 1.0 - f.x) * ts.x, min(f.y, 1.0 - f.y) * ts.y);
  float seam = 1.0 - smoothstep(0.005, 0.005 + fw + 0.012, edge);
  float strata = _mtFbm2(vec2(p.x * 0.55 + cRand * 4.1, p.y * 3.4 + _mtNoise2(p * 1.5) * 0.4), 4) - 0.5;
  float pores = smoothstep(0.70, 0.88, _mtNoise2(vec2(p.x * 13.0, p.y * 31.0))) * 0.15;
  float micro = _mtNoise2(p * 24.0) - 0.5;
  float shade = 0.94 + (cRand - 0.5) * 0.10 + strata * 0.22 - pores + micro * 0.06 - seam * 0.34;
  albedo = max(baseTint * shade, vec3(0.01));
  rough = clamp(0.50 - strata * 0.10 + pores * 0.38 + seam * 0.34, 0.28, 0.95);
  float h = strata * 0.4 - pores * 0.9 - seam * 1.2 + micro * 0.2;
  vec2 g = vec2(dFdx(h), dFdy(h)) * 12.0;
  outN = _mtBump(N, clamp(g, vec2(-0.40), vec2(0.40)), 0.20);
}
void surfBrushedMetal(vec2 p, vec3 baseTint, vec2 stretch, vec3 N, out vec3 albedo, out float rough, out float metal, out vec3 outN) {
  float footprint = length(fwidth(p * stretch));
  float aa = 1.0 / (1.0 + footprint * 2.2);
  float w = _mtFbm2(p * 1.8, 3) * 0.18;
  float fine = (_mtNoise2(vec2(p.x * stretch.x + w, p.y * stretch.y - w)) - 0.5) * (0.35 + 0.65 * aa);
  float micro = (_mtNoise2(vec2(p.x * stretch.x * 3.2, p.y * stretch.y * 2.1 + w * 1.4)) - 0.5) * aa * aa;
  float streak = fine * 0.68 + micro * 0.32;
  albedo = max(baseTint * (1.0 + streak * 0.16), vec3(0.01));
  rough = clamp(0.22 - streak * 0.09 + (1.0 - aa) * 0.08, 0.10, 0.58);
  metal = 0.92;
  vec2 g = vec2(dFdx(streak), dFdy(streak)) * (6.2 * aa);
  outN = _mtBump(N, clamp(g, vec2(-0.18), vec2(0.18)), 0.085);
}
vec3 _mtTriWeights(vec3 pN) {
  vec3 w = pow(abs(normalize(pN + vec3(1e-6))) + 1e-4, vec3(4.0));
  return w / max(w.x + w.y + w.z, 1e-5);
}
void surfPaperTri(vec3 p, vec3 pN, vec3 baseTint, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  vec3 w = _mtTriWeights(pN);
  vec3 ax, ay, az, nx, ny, nz;
  float rx, ry, rz;
  surfPaper(p.yz, baseTint, N, ax, rx, nx);
  surfPaper(p.xz, baseTint, N, ay, ry, ny);
  surfPaper(p.xy, baseTint, N, az, rz, nz);
  albedo = ax * w.x + ay * w.y + az * w.z;
  rough = rx * w.x + ry * w.y + rz * w.z;
  outN = normalize(nx * w.x + ny * w.y + nz * w.z);
}
void surfWoodTri(vec3 p, vec3 pN, vec3 lightTint, vec3 darkTint, float plankWidth, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  vec3 w = _mtTriWeights(pN);
  vec3 ax, ay, az, nx, ny, nz;
  float rx, ry, rz;
  surfWood(p.yz, lightTint, darkTint, plankWidth, N, ax, rx, nx);
  surfWood(p.xz, lightTint, darkTint, plankWidth, N, ay, ry, ny);
  surfWood(p.xy, lightTint, darkTint, plankWidth, N, az, rz, nz);
  albedo = ax * w.x + ay * w.y + az * w.z;
  rough = rx * w.x + ry * w.y + rz * w.z;
  outN = normalize(nx * w.x + ny * w.y + nz * w.z);
}
void surfStoneTri(vec3 p, vec3 pN, vec3 baseTint, vec2 tileSize, vec3 N, out vec3 albedo, out float rough, out vec3 outN) {
  vec3 w = _mtTriWeights(pN);
  vec3 ax, ay, az, nx, ny, nz;
  float rx, ry, rz;
  surfStone(p.yz, baseTint, tileSize, N, ax, rx, nx);
  surfStone(p.xz, baseTint, tileSize, N, ay, ry, ny);
  surfStone(p.xy, baseTint, tileSize, N, az, rz, nz);
  albedo = ax * w.x + ay * w.y + az * w.z;
  rough = rx * w.x + ry * w.y + rz * w.z;
  outN = normalize(nx * w.x + ny * w.y + nz * w.z);
}
void surfBrushedMetalTri(vec3 p, vec3 pN, vec3 baseTint, vec2 stretch, vec3 N, out vec3 albedo, out float rough, out float metal, out vec3 outN) {
  vec3 w = _mtTriWeights(pN);
  vec3 ax, ay, az, nx, ny, nz;
  float rx, ry, rz, mx, my, mz;
  surfBrushedMetal(p.yz, baseTint, stretch, N, ax, rx, mx, nx);
  surfBrushedMetal(p.xz, baseTint, stretch, N, ay, ry, my, ny);
  surfBrushedMetal(p.xy, baseTint, stretch, N, az, rz, mz, nz);
  albedo = ax * w.x + ay * w.y + az * w.z;
  rough = rx * w.x + ry * w.y + rz * w.z;
  metal = mx * w.x + my * w.y + mz * w.z;
  outN = normalize(nx * w.x + ny * w.y + nz * w.z);
}
vec3 surfFilmTint(vec3 col, vec3 shadowTint, vec3 highlightTint) {
  float lum = dot(max(col, vec3(0.0)), vec3(0.2126, 0.7152, 0.0722));
  float hi = smoothstep(0.18, 0.85, lum);
  return col * mix(shadowTint, highlightTint, hi);
}
`;
