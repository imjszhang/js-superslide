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
