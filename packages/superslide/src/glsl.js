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
