/**
 * Reusable 2D / 3D visual primitives extracted from SuperSlide:
 * - Rect: colored or textured 2D overlay rectangle
 * - SelectBox: SDF crisp bounding box with 8 handles, optional rotation knob, dash & glow
 * - projectRect (rectOf): project 3D world points into 2D virtual coordinates
 * - createCanvasTexture: dynamic Canvas2D -> THREE.CanvasTexture helper
 * - createTextSDF: 2D exact Euclidean Signed Distance Field texture from text (Felzenszwalb)
 */

import * as THREE from "three";
import { clamp, ease, hexToRgb } from "./math.js";
import { chase } from "./motion.js";
import { fontCss } from "./fonts.js";

export const SELECT_COLOR = "#2b5cff";

const RECT_VERT = `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform vec4 uR;
out vec2 vUv;
void main(){
  vUv=vec2(position.x+.5,position.y+.5);
  vec2 p=uR.xy+vUv*uR.zw;
  gl_Position=projectionMatrix*vec4(p,0.,1.);
}`;

const RECT_FRAG = `precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec3 uC;
uniform float uA,uT;
uniform sampler2D tA;
void main(){
  vec4 c=uT>.5?texture(tA,vUv):vec4(uC,1.);
  o=c*uA;
}`;

export class Rect {
  constructor({
    x = 0,
    y = 0,
    w = 10,
    h = 10,
    color = "#ffffff",
    tex = null,
    order = 0,
  } = {}) {
    this.mat = new THREE.RawShaderMaterial({
      vertexShader: RECT_VERT,
      fragmentShader: RECT_FRAG,
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uR: { value: new THREE.Vector4(x, y, w, h) },
        uC: { value: new THREE.Vector3(...hexToRgb(color)) },
        uA: { value: 1 },
        uT: { value: tex ? 1 : 0 },
        tA: { value: tex },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  set(x, y, w, h) {
    this.mat.uniforms.uR.value.set(x, y, w, h);
    return this;
  }

  alpha(a) {
    this.mat.uniforms.uA.value = a;
    this.mesh.visible = a > 0.001;
    return this;
  }

  color(hex) {
    this.mat.uniforms.uC.value.set(...hexToRgb(hex));
    return this;
  }

  texture(tex) {
    this.mat.uniforms.tA.value = tex;
    this.mat.uniforms.uT.value = tex ? 1 : 0;
    return this;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

const SELECT_VERT = `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform vec4 uRect;
uniform float uRot,uPad;
out vec2 vP;
void main(){
  vec2 h=uRect.zw*.5+uPad;
  vec2 q=position.xy*2.*h;
  vP=q;
  float s=sin(uRot),k=cos(uRot);
  vec2 p=uRect.xy+uRect.zw*.5+vec2(q.x*k-q.y*s,q.x*s+q.y*k);
  gl_Position=projectionMatrix*vec4(p,0.,1.);
}`;

const SELECT_FRAG = `precision highp float;
in vec2 vP;
out vec4 o;
uniform vec4 uRect;
uniform vec3 uC;
uniform float uA,uS,uLine,uKnob,uFill,uPx,uGlow,uDash,uT;
float box(vec2 p,vec2 b){ vec2 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,q.y),0.); }
void main(){
  vec2 h=uRect.zw*.5;
  float px=uPx;
  float d=abs(box(vP,h));
  float line=smoothstep(uLine*.5+px,uLine*.5-px*.2,d);
  if(uDash>.0){
    vec2 q=abs(vP)-h;
    float s=abs(q.x)<abs(q.y)?vP.x:vP.y;
    line*=smoothstep(.45,.55,abs(fract((s+uT*30.)/uDash)-.5)*2.);
  }
  vec4 c=vec4(uC,1.)*line;
  float fill=box(vP,h)<0.?uFill:0.;
  c=max(c,vec4(uC*fill,fill));
  float best=1e5;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    if(x==0&&y==0)continue;
    best=min(best,length(vP-vec2(x,y)*h));
  }
  float ky=-h.y-uS*3.4;
  float kd=length(vP-vec2(0.,ky));
  float stem=abs(vP.x)<uLine*.5&&vP.y<-h.y&&vP.y>ky?uKnob:0.;
  c=mix(c,vec4(uC,1.),stem*.9);
  best=min(best,mix(1e5,kd,step(.5,uKnob)));
  float disc=smoothstep(uS+px,uS-px*.2,best);
  float inner=smoothstep(uS-uLine*1.1+px,uS-uLine*1.1-px*.2,best);
  c=mix(c,vec4(uC,1.),disc);
  c=mix(c,vec4(1.),inner);
  float g=uGlow*exp(-min(d,best)*.06);
  c.rgb+=uC*g;
  c.a=max(c.a,g*.5);
  o=c*uA;
}`;

function resolveFocusTargetRect(target, padOverride, rotOverride) {
  if (target && target.box && typeof target.x === "number") {
    const p = padOverride ?? 18;
    const b = target.box;
    return [
      target.x + b.x - p,
      target.y + b.y - p * 0.6,
      b.w + p * 2,
      b.h + p * 1.2,
      rotOverride ?? 0,
    ];
  }
  const p = padOverride ?? 0;
  const x = target?.x ?? 0;
  const y = target?.y ?? 0;
  const w = target?.w ?? 10;
  const h = target?.h ?? 10;
  return [x - p, y - p, w + p * 2, h + p * 2, rotOverride ?? target?.rot ?? 0];
}

function runSpringChase(instance, t, keyframes, opts = {}) {
  if (!keyframes || keyframes.length === 0) return instance;
  const {
    pad = undefined,
    zeta = 0.62,
    omega = 20,
    delay = 0,
    glowBase = null,
    glowPulse = 0.45,
    pulseDecay = 7,
  } = opts;
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  const keys = sorted.map((kf) => [
    kf.t,
    resolveFocusTargetRect(kf.target, kf.pad ?? pad, kf.rot),
  ]);
  const [x, y, w, h, rot] = chase(t, keys, { zeta, omega, delay });
  instance.set(x, y, Math.max(2, w), Math.max(2, h), rot);

  let pulse = 0;
  if (glowPulse > 0) {
    for (let i = 1; i < sorted.length; i++) {
      const dt = t - (sorted[i].t + delay);
      if (dt >= 0) pulse += glowPulse * Math.exp(-pulseDecay * dt);
    }
    pulse = Math.min(glowPulse * 1.5, pulse);
  }
  instance.glow((glowBase ?? instance.base.glow) + pulse);
  return instance;
}

export class SelectBox {
  constructor({
    color = SELECT_COLOR,
    handle = 9,
    line = 2.4,
    knob = true,
    glow = 0,
    fill = 0,
  } = {}) {
    this.mat = new THREE.RawShaderMaterial({
      vertexShader: SELECT_VERT,
      fragmentShader: SELECT_FRAG,
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uRect: { value: new THREE.Vector4() },
        uC: { value: new THREE.Vector3(...hexToRgb(color)) },
        uA: { value: 1 },
        uS: { value: handle },
        uLine: { value: line },
        uKnob: { value: knob ? 1 : 0 },
        uFill: { value: fill },
        uPad: { value: 90 },
        uRot: { value: 0 },
        uPx: { value: 0.7 },
        uGlow: { value: glow },
        uDash: { value: 0 },
        uT: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
    this.base = { handle, line, glow };
    this.set(0, 0, 10, 10);
    this.alpha(0);
  }

  set(x, y, w, h, rot = 0) {
    const u = this.mat.uniforms;
    u.uRect.value.set(x, y, w, h);
    u.uRot.value = rot;
    u.uPad.value = 60 + this.base.handle * 6;
    return this;
  }

  alpha(a) {
    this.mat.uniforms.uA.value = a;
    this.mesh.visible = a > 0.002;
    return this;
  }

  size(s) {
    this.mat.uniforms.uS.value = this.base.handle * s;
    this.mat.uniforms.uLine.value = this.base.line * Math.max(0.4, s);
    return this;
  }

  color(hex) {
    this.mat.uniforms.uC.value.set(...hexToRgb(hex));
    return this;
  }

  glow(g) {
    this.mat.uniforms.uGlow.value = g;
    return this;
  }

  fill(f) {
    this.mat.uniforms.uFill.value = f;
    return this;
  }

  knob(enabled) {
    this.mat.uniforms.uKnob.value = enabled ? 1 : 0;
    return this;
  }

  dash(step, time = 0) {
    this.mat.uniforms.uDash.value = step;
    this.mat.uniforms.uT.value = time;
    return this;
  }

  appear(t) {
    const k = ease.outBack(t, 2.2);
    return this.alpha(clamp(t * 3)).size(Math.max(0.01, k));
  }

  around(textBlock, pad = 18) {
    const b = textBlock.box;
    return this.set(
      textBlock.x + b.x - pad,
      textBlock.y + b.y - pad * 0.6,
      b.w + pad * 2,
      b.h + pad * 1.2
    );
  }

  _resolveTargetRect(target, padOverride, rotOverride) {
    return resolveFocusTargetRect(target, padOverride, rotOverride);
  }

  /**
   * Spring-driven continuous tracking across target TextBlocks or `{ x, y, w, h }` rects.
   * `keyframes`: `[{ t, target, pad?, rot? }, ...]`
   */
  chase(t, keyframes, opts = {}) {
    return runSpringChase(this, t, keyframes, opts);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

const FOCUS_STYLES = {
  corners: 0,
  underline: 1,
  crosshair: 2,
  spotlight: 3,
  frame: 4,
};

const FOCUS_FRAG = `precision highp float;
in vec2 vP;
out vec4 o;
uniform vec4 uRect;
uniform vec3 uC;
uniform float uA,uLine,uCorner,uRadius,uPx,uGlow,uFill,uStyle;

float rbox(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float segH(vec2 p,float x0,float x1,float y){
  return length(vec2(p.x-clamp(p.x,x0,x1),p.y-y));
}
float segV(vec2 p,float x,float y0,float y1){
  return length(vec2(p.x-x,p.y-clamp(p.y,y0,y1)));
}

void main(){
  vec2 h=max(uRect.zw*.5,vec2(2.));
  float px=max(uPx,.25);
  float r=min(uRadius,min(h.x,h.y)*.8);
  float boxD=rbox(vP,h,r);
  float dShape=1e5;

  if(uStyle<.5){
    // 0: corners (editorial L-brackets)
    vec2 q=abs(vP);
    float L=min(uCorner,min(h.x,h.y)*.75);
    dShape=min(segH(q,h.x-L,h.x,h.y),segV(q,h.x,h.y-L,h.y));
  } else if(uStyle<1.5){
    // 1: underline (bottom bar; +y is down in 1920x1080 orthographic space)
    dShape=segH(vP,-h.x,h.x,h.y+uLine*.5);
  } else if(uStyle<2.5){
    // 2: crosshair (optical reticle ticks on 4 edges + subtle corner ticks)
    vec2 q=abs(vP);
    float tick=min(uCorner*.55,min(h.x,h.y)*.45);
    float midX=segV(q,0.,max(0.,h.y-tick*.6),h.y+tick*.6);
    float midY=segH(q,max(0.,h.x-tick*.6),h.x+tick*.6,0.);
    float cL=min(uCorner*.45,min(h.x,h.y)*.35);
    float cD=min(segH(q,h.x-cL,h.x,h.y),segV(q,h.x,h.y-cL,h.y));
    dShape=min(min(midX,midY),cD);
  } else if(uStyle<3.5){
    // 3: spotlight (soft radial/rounded luminous wash)
    float soft=smoothstep(uCorner*1.4,-uCorner*.6,boxD);
    float core=smoothstep(4.,-8.,boxD);
    float g=uGlow*exp(-max(boxD,0.)*.03);
    float a=clamp(soft*(.22+uFill)+core*.12+g*.35,0.,1.);
    o=vec4(uC*a,a)*uA;
    return;
  } else {
    // 4: frame (clean rounded hairline border without knobs)
    dShape=abs(boxD);
  }

  float line=smoothstep(uLine*.5+px,uLine*.5-px*.2,dShape);
  vec4 c=vec4(uC,1.)*line;
  float fillMask=1.-smoothstep(-px,px,boxD);
  float fill=fillMask*uFill;
  c=max(c,vec4(uC*fill,fill));
  float g=uGlow*exp(-max(dShape,0.)*.06);
  c.rgb+=uC*g;
  c.a=max(c.a,g*.5);
  o=c*uA;
}`;

/**
 * Theme-agnostic focus indicator supporting 5 visual grammars:
 * "corners" | "underline" | "crosshair" | "spotlight" | "frame"
 */
export class FocusMarker {
  constructor({
    style = "corners",
    color = "#ffffff",
    line = 2.4,
    corner = 24,
    radius = 14,
    glow = 0,
    fill = 0,
  } = {}) {
    this.mat = new THREE.RawShaderMaterial({
      vertexShader: SELECT_VERT,
      fragmentShader: FOCUS_FRAG,
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uRect: { value: new THREE.Vector4() },
        uC: { value: new THREE.Vector3(...hexToRgb(color)) },
        uA: { value: 1 },
        uLine: { value: line },
        uCorner: { value: corner },
        uRadius: { value: radius },
        uFill: { value: fill },
        uPad: { value: 84 },
        uRot: { value: 0 },
        uPx: { value: 0.7 },
        uGlow: { value: glow },
        uStyle: { value: FOCUS_STYLES[style] ?? 0 },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
    this.base = { line, corner, glow };
    this.set(0, 0, 10, 10);
    this.alpha(0);
  }

  style(name) {
    this.mat.uniforms.uStyle.value = FOCUS_STYLES[name] ?? 0;
    return this;
  }

  set(x, y, w, h, rot = 0) {
    const u = this.mat.uniforms;
    u.uRect.value.set(x, y, w, h);
    u.uRot.value = rot;
    u.uPad.value = 60 + this.base.corner * 2;
    return this;
  }

  alpha(a) {
    this.mat.uniforms.uA.value = a;
    this.mesh.visible = a > 0.002;
    return this;
  }

  size(s) {
    this.mat.uniforms.uCorner.value = this.base.corner * s;
    this.mat.uniforms.uLine.value = this.base.line * Math.max(0.4, s);
    return this;
  }

  color(hex) {
    this.mat.uniforms.uC.value.set(...hexToRgb(hex));
    return this;
  }

  glow(g) {
    this.mat.uniforms.uGlow.value = g;
    return this;
  }

  fill(f) {
    this.mat.uniforms.uFill.value = f;
    return this;
  }

  appear(t) {
    const k = ease.outBack(clamp(t), 1.8);
    return this.alpha(clamp(t * 3)).size(Math.max(0.01, k));
  }

  around(textBlock, pad = 18) {
    const b = textBlock.box;
    return this.set(
      textBlock.x + b.x - pad,
      textBlock.y + b.y - pad * 0.6,
      b.w + pad * 2,
      b.h + pad * 1.2
    );
  }

  chase(t, keyframes, opts = {}) {
    return runSpringChase(this, t, keyframes, opts);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/**
 * Project an array of 3D Vector3 points through a 3D camera into 2D virtual bounds.
 */
export function projectRect(points, camera, view) {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  const tmp = new THREE.Vector3();
  for (const pt of points) {
    tmp.copy(pt).project(camera);
    const x = view.x0 + (tmp.x * 0.5 + 0.5) * view.w;
    const y = view.y0 + (-tmp.y * 0.5 + 0.5) * view.h;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Create a Canvas2D-backed THREE.CanvasTexture (useful for dynamic charts, SVG-like vector art, diagrams).
 */
export function createCanvasTexture(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = false;
  return { canvas, ctx: canvas.getContext("2d"), tex };
}

/**
 * Draw crisp typographic text with optional tracking and debossed/engraved relief styling
 * onto a 2D surface texture intended for custom GLSL 3D mapping.
 */
export function drawEngravedText(
  c2d,
  {
    text = "",
    x = 0,
    y = 0,
    font = "700 180px sans-serif",
    preset = null,
    size = 180,
    color = "#1f2429",
    align = "center",
    baseline = "middle",
    tracking = 0,
    alpha = 1,
    bevelColor = "rgba(255,250,240,0.42)",
    bevelOffset = [0, 3],
    depthColor = "rgba(10,14,18,0.32)",
    depthOffset = [0, -2],
  } = {}
) {
  const str = String(text);
  if (!str) return;
  c2d.save();
  c2d.font = preset ? fontCss(preset, size) : font;
  c2d.textBaseline = baseline;
  c2d.globalAlpha = alpha;

  const paint = (fill, ox, oy) => {
    c2d.fillStyle = fill;
    if (!tracking) {
      c2d.textAlign = align;
      c2d.fillText(str, x + ox, y + oy);
      return;
    }
    const chars = [...str];
    const widths = chars.map((ch) => c2d.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
    let cx = align === "center" ? x - total * 0.5 : align === "right" ? x - total : x;
    c2d.textAlign = "left";
    for (let i = 0; i < chars.length; i++) {
      c2d.fillText(chars[i], cx + ox, y + oy);
      cx += widths[i] + tracking;
    }
  };

  if (bevelColor && (bevelOffset[0] || bevelOffset[1])) {
    paint(bevelColor, bevelOffset[0], bevelOffset[1]);
  }
  if (depthColor && (depthOffset[0] || depthOffset[1])) {
    paint(depthColor, depthOffset[0], depthOffset[1]);
  }
  paint(color, 0, 0);
  c2d.restore();
}

/**
 * Draw a mechanical vertical-drum rolling numeric counter onto Canvas2D using bundled tabular fonts.
 * Each fractional decimal place smoothly scrolls downward with vertical clipping and edge fade.
 */
export function drawRollingCounter(
  c2d,
  {
    value = 0,
    x = 0,
    y = 0,
    size = 96,
    preset = "mono",
    font = null,
    color = "#f2f4f8",
    decimals = 1,
    prefix = "",
    suffix = "",
    separator = ",",
    align = "left",
    slotHeight = 1.18,
    alpha = 1,
  } = {}
) {
  const safeVal = Number.isFinite(value) ? value : 0;
  const neg = safeVal < 0;
  const absVal = Math.abs(safeVal);
  const scale = Math.pow(10, Math.max(0, decimals));
  const scaled = absVal * scale;
  const baseInt = Math.floor(scaled);
  const frac = scaled - baseInt;

  const formatDigits = (nInt) => {
    const raw = String(nInt).padStart(decimals + 1, "0");
    const intPartRaw = decimals > 0 ? raw.slice(0, -decimals) : raw;
    const decPart = decimals > 0 ? raw.slice(-decimals) : "";
    const intPart = separator ? intPartRaw.replace(/\B(?=(\d{3})+(?!\d))/g, separator) : intPartRaw;
    return (neg ? "-" : "") + intPart + (decimals > 0 ? "." + decPart : "");
  };

  const strCur = formatDigits(baseInt);
  const strNext = formatDigits(baseInt + 1).padStart(strCur.length, " ");

  c2d.save();
  c2d.font = font || fontCss(preset, size);
  c2d.fillStyle = color;
  c2d.textBaseline = "middle";
  c2d.textAlign = "center";
  c2d.globalAlpha = alpha;

  const digitW = c2d.measureText("0").width * 1.02;
  const preW = prefix ? c2d.measureText(prefix).width : 0;
  const sufW = suffix ? c2d.measureText(suffix).width : 0;
  const widths = [...strCur].map((ch) => (/\d/.test(ch) ? digitW : c2d.measureText(ch).width));
  const totalW = preW + widths.reduce((a, b) => a + b, 0) + sufW;
  let cx = align === "center" ? x - totalW * 0.5 : align === "right" ? x - totalW : x;

  if (prefix) {
    c2d.textAlign = "left";
    c2d.fillText(prefix, cx, y);
    cx += preW;
  }

  const h = size * slotHeight;
  const roll = frac * frac * (3 - 2 * frac);
  for (let i = 0; i < strCur.length; i++) {
    const w = widths[i];
    const chA = strCur[i];
    const chB = strNext[i];
    const midX = cx + w * 0.5;
    if (chA !== chB && /\d/.test(chB) && frac > 0.002 && frac < 0.998) {
      c2d.save();
      c2d.beginPath();
      c2d.rect(cx - 2, y - h * 0.50, w + 4, h * 1.00);
      c2d.clip();
      c2d.textAlign = "center";
      if (/\d/.test(chA)) {
        c2d.globalAlpha = alpha * (1 - roll * 0.72);
        c2d.fillText(chA, midX, y - roll * h * 1.06);
      }
      c2d.globalAlpha = alpha * (0.28 + roll * 0.72);
      c2d.fillText(chB, midX, y + (1 - roll) * h * 1.06);
      c2d.restore();
    } else {
      c2d.textAlign = "center";
      c2d.globalAlpha = alpha;
      c2d.fillText(frac >= 0.998 && /\d/.test(chB) ? chB : chA, midX, y);
    }
    cx += w;
  }

  if (suffix) {
    c2d.textAlign = "left";
    c2d.globalAlpha = alpha;
    c2d.fillText(suffix, cx, y);
  }
  c2d.restore();
  return totalW;
}

/**
 * Draw a precision hairline calibration ruler / dimension bracket onto Canvas2D.
 */
export function drawScaleRuler(
  c2d,
  {
    x = 0,
    y = 0,
    length = 320,
    horizontal = true,
    majorTicks = 4,
    minorPerMajor = 4,
    tickSize = 14,
    lineWidth = 1.5,
    color = "rgba(20, 24, 28, 0.82)",
    label = "",
    labelOffset = 22,
    preset = "mono",
    labelSize = 20,
    alpha = 1,
  } = {}
) {
  const totalMinor = Math.max(1, majorTicks * Math.max(1, minorPerMajor));
  c2d.save();
  c2d.globalAlpha = alpha;
  c2d.strokeStyle = color;
  c2d.fillStyle = color;
  c2d.lineWidth = lineWidth;
  c2d.beginPath();
  if (horizontal) {
    c2d.moveTo(x, y);
    c2d.lineTo(x + length, y);
  } else {
    c2d.moveTo(x, y);
    c2d.lineTo(x, y + length);
  }
  for (let i = 0; i <= totalMinor; i++) {
    const t = i / totalMinor;
    const isMajor = i % Math.max(1, minorPerMajor) === 0;
    const h = isMajor ? tickSize : tickSize * 0.48;
    if (horizontal) {
      const px = x + t * length;
      c2d.moveTo(px, y - h * 0.5);
      c2d.lineTo(px, y + h * 0.5);
    } else {
      const py = y + t * length;
      c2d.moveTo(x - h * 0.5, py);
      c2d.lineTo(x + h * 0.5, py);
    }
  }
  c2d.stroke();
  if (label) {
    c2d.font = fontCss(preset, labelSize);
    c2d.textAlign = "center";
    c2d.textBaseline = "middle";
    if (horizontal) c2d.fillText(label, x + length * 0.5, y + labelOffset);
    else c2d.fillText(label, x + labelOffset, y + length * 0.5);
  }
  c2d.restore();
}

/**
 * Create a mipmapped, anisotropically filtered Canvas2D texture for diegetic 3D typography,
 * signage, plaques, printed paper sheets, or architectural facade graphics.
 */
export function createSurfaceTexture({
  width = 1024,
  height = 1024,
  bg = null,
  srgb = true,
  mipmaps = true,
  anisotropy = 8,
  flipY = true,
  wrap = THREE.ClampToEdgeWrapping,
  draw = null,
} = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const c2d = canvas.getContext("2d");

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = Boolean(mipmaps);
  tex.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.flipY = flipY;
  tex.wrapS = wrap;
  tex.wrapT = wrap;

  const update = (fn = draw) => {
    if (bg === null) {
      c2d.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      c2d.fillStyle = bg;
      c2d.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (typeof fn === "function") {
      fn(c2d, {
        width: canvas.width,
        height: canvas.height,
        drawEngravedText,
        drawRollingCounter,
        drawScaleRuler,
        fontCss,
      });
    }
    tex.needsUpdate = true;
    return handle;
  };

  const handle = {
    canvas,
    ctx: c2d,
    tex,
    width: canvas.width,
    height: canvas.height,
    update,
    dispose() {
      tex.dispose();
    },
  };

  update(draw);
  return handle;
}

/**
 * Build a 2D exact Signed Distance Field DataTexture from text (Felzenszwalb O(N) transform).
 * Ideal for raymarched 3D extruded typography or smooth outline/glow shaders.
 */
export function createTextSDF(text, cssFontFn, { W = 768, H = 192, size = 150 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.font = cssFontFn(size);
  const measured = ctx.measureText(text).width || 1;
  const fit = Math.min(1, (W * 0.94) / measured);
  ctx.font = cssFontFn(size * fit);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, W / 2, H * 0.5 + size * fit * 0.36);

  const rgba = ctx.getImageData(0, 0, W, H).data;
  const INF = 1e10;
  const total = W * H;
  const inside = new Float64Array(total);
  const outside = new Float64Array(total);
  const mask = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const a = rgba[i * 4 + 3] / 255;
    mask[i] = a > 0.5 ? 1 : 0;
    if (a >= 1) {
      outside[i] = 0;
      inside[i] = INF;
    } else if (a <= 0) {
      outside[i] = INF;
      inside[i] = 0;
    } else {
      outside[i] = Math.max(0, 0.5 - a) ** 2;
      inside[i] = Math.max(0, a - 0.5) ** 2;
    }
  }

  const edt1d = (grid, offset, stride, len, v, z, f) => {
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 0; q < len; q++) f[q] = grid[offset + q * stride];
    for (let q = 1, k = 0; q < len; q++) {
      let s;
      do {
        const r = v[k];
        s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    for (let q = 0, k = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const r = v[k];
      grid[offset + q * stride] = f[r] + (q - r) * (q - r);
    }
  };

  const maxDim = Math.max(W, H);
  const v = new Int32Array(maxDim);
  const z = new Float64Array(maxDim + 1);
  const f = new Float64Array(maxDim);

  for (const field of [inside, outside]) {
    for (let x = 0; x < W; x++) edt1d(field, x, W, H, v, z, f);
    for (let y = 0; y < H; y++) edt1d(field, y * W, 1, W, v, z, f);
  }

  const sdf = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    sdf[i] = (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / H;
  }

  const tex = new THREE.DataTexture(sdf, W, H, THREE.RedFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.flipY = false;

  return { tex, mask, W, H, aspect: W / H };
}
