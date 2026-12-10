/**
 * GPU-instanced dynamic typography engine (TextBlock).
 *
 * Features:
 * - Rich text spans: string OR [{ t, size?, font?, color? }, ...]
 * - Space-based Latin wrapping + character-level CJK wrapping with punctuation rules
 * - Dynamic resolution-aware Canvas2D glyph atlas (auto re-rasterizes on resize)
 * - Per-glyph GPU attributes: dx, dy, scale, sx, sy, rot, skew, alpha, color, line clip,
 *   and 28-tap Vogel-disk Gaussian blur in fragment shader
 * - 7 built-in kinetic presets: rise, blur, type, fade, scatter, track, drop
 * - .in3D() helper to place text directly inside 3D Three.js scenes (linear HDR)
 */

import * as THREE from "three";
import { clamp, ease, hash11, hexToRgb } from "./math.js";
import { fontCss, DEFAULT_FONT_PRESETS } from "./fonts.js";

const TEXT_VERT = `precision highp float;
in vec2 position;
in vec4 iRect,iUv,iT,iF,iC;
in vec4 iX;
uniform mat4 projectionMatrix,modelViewMatrix;
uniform float uFlip;
out vec2 vUv;
out vec4 vC;
out vec4 vF;
out vec2 vP;
out vec4 vClip;
flat out vec4 vCell;
void main(){
  vec2 c=iRect.xy+iRect.zw*.5;
  vec2 q=position*iRect.zw*iX.xy*iT.z;
  q.x+=-q.y*iF.w;
  float s=sin(iT.w),k=cos(iT.w);
  q=vec2(q.x*k-q.y*s,q.x*s+q.y*k);
  vec2 p=c+q+iT.xy;
  vP=p;
  vUv=iUv.xy+(position+.5)*iUv.zw;
  vCell=vec4(iUv.xy,iUv.xy+iUv.zw);
  vC=iC;
  vF=iF;
  vClip=vec4(iX.zw,0.,0.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,uFlip>.5?-p.y:p.y,0.,1.);
}`;

const TEXT_FRAG = `precision highp float;
in vec2 vUv;
in vec4 vC,vF;
in vec2 vP;
in vec4 vClip;
flat in vec4 vCell;
out vec4 o;
uniform sampler2D tA;
uniform vec2 uPx;
uniform float uAlpha,uLinear,uGain,uPpu;
float s(vec2 u){
  return any(lessThan(u,vCell.xy))||any(greaterThan(u,vCell.zw))?0.:texture(tA,u).a;
}
void main(){
  if(vF.z>.5&&(vP.y<vClip.x||vP.y>vClip.y)) discard;
  float a;
  float b=vF.y*uPpu;
  if(b<.4) a=s(vUv);
  else {
    a=0.; float w=0.;
    for(int i=0;i<28;i++){
      float f=(float(i)+.5)/28.;
      float r=sqrt(f)*b;
      float t=float(i)*2.399963;
      float g=exp(-2.2*f);
      a+=g*s(vUv+vec2(cos(t),sin(t))*r*uPx);
      w+=g;
    }
    a/=w;
  }
  a*=vF.x*uAlpha;
  vec3 c=vC.rgb;
  if(uLinear>.5) c=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));
  c*=uGain;
  o=vec4(c*a,a*vC.a);
}`;

const QUAD_GEO = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), 2)
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
})();

let _measureCtx = null;
function getMeasureCtx() {
  if (!_measureCtx && typeof document !== "undefined") {
    _measureCtx = document.createElement("canvas").getContext("2d");
  }
  return _measureCtx;
}

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF\u3000-\u303F]/;
const NO_LINE_START = new Set([
  "，",
  "。",
  "！",
  "？",
  "；",
  "：",
  "、",
  "）",
  "》",
  "」",
  "』",
  "】",
  "”",
  "’",
  ".",
  ",",
  "!",
  "?",
  ";",
  ":",
  ")",
  "]",
]);

/** Tokenize a line of glyph records into wrap units supporting both Latin words and CJK chars. */
function tokenizeWrapUnits(chars) {
  const units = [];
  let buf = [];
  const flush = () => {
    if (buf.length) {
      units.push(buf);
      buf = [];
    }
  };
  for (const chObj of chars) {
    const ch = chObj.ch;
    if (ch === " ") {
      flush();
      units.push([chObj]);
    } else if (CJK_RE.test(ch)) {
      if (NO_LINE_START.has(ch) && (buf.length || units.length)) {
        if (buf.length) {
          buf.push(chObj);
          flush();
        } else {
          units[units.length - 1].push(chObj);
        }
      } else {
        flush();
        units.push([chObj]);
      }
    } else {
      buf.push(chObj);
    }
  }
  flush();
  return units;
}

export function createTypography(gfx, getPpu, fontPresets = DEFAULT_FONT_PRESETS) {
  const blocks = new Set();
  let renderSeq = 0;

  class TextBlock {
    constructor(text, opts = {}) {
      this._is3D = false;
      this._isHud = false;
      this._lastFrame = -1;
      this._maxGlyphAlpha = 1;
      this._minGlyphSize = opts.size || 48;
      this._lastWorld = new THREE.Matrix4();
      this._lastVP = new THREE.Matrix4();
      this._hasVP = false;
      this.o = {
        x: 0,
        y: 0,
        size: 48,
        font: "display",
        color: "#ffffff",
        align: "left",
        valign: "top",
        leading: 1.12,
        tracking: 0,
        maxWidth: 0,
        raster: 1,
        ...opts,
      };
      this.alpha = 1;
      this.x = this.o.x;
      this.y = this.o.y;
      this.scale = 1;
      this.rotation = 0;
      this.max = 0;
      this._ppu = 0;

      this.mat = new THREE.RawShaderMaterial({
        vertexShader: TEXT_VERT,
        fragmentShader: TEXT_FRAG,
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          tA: { value: null },
          uPx: { value: new THREE.Vector2() },
          uAlpha: { value: 1 },
          uLinear: { value: 0 },
          uGain: { value: 1 },
          uFlip: { value: 0 },
          uPpu: { value: 1 },
        },
      });

      this.canvas = document.createElement("canvas");
      this.tex = new THREE.CanvasTexture(this.canvas);
      this.tex.colorSpace = THREE.NoColorSpace;
      this.tex.generateMipmaps = false;
      this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
      this.tex.premultiplyAlpha = false;
      this.tex.flipY = false;
      this.mat.uniforms.tA.value = this.tex;

      const geo = new THREE.InstancedBufferGeometry();
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      this.mesh = new THREE.Mesh(geo, this.mat);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 10;
      this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
        this._sync();
        if (renderSeq > 0) {
          this._lastFrame = renderSeq;
          this._lastWorld.copy(this.mesh.matrixWorld);
          if (camera) {
            this._lastVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            this._hasVP = true;
          } else {
            this._hasVP = false;
          }
        }
      };

      blocks.add(this);
      this.set(text);
    }

    set(text) {
      if (text === this.text) return this;
      this.text = text;
      this._layout();
      this._ppu = 0;
      this._raster();
      if (this._fn) this.animate(this._fn);
      else this.animate(null);
      return this;
    }

    style(patch) {
      Object.assign(this.o, patch);
      if ("x" in patch) this.x = patch.x;
      if ("y" in patch) this.y = patch.y;
      if (
        patch.size ||
        patch.font ||
        patch.align ||
        patch.valign ||
        patch.tracking !== undefined ||
        patch.leading ||
        patch.maxWidth !== undefined ||
        patch.color
      ) {
        const cur = this.text;
        this.text = null;
        this.set(cur);
      }
      return this;
    }

    _layout() {
      const o = this.o;
      const spans =
        typeof this.text === "string" ? [{ t: this.text }] : this.text || [{ t: "" }];
      const chars = [];
      let idx = 0;
      for (const sp of spans) {
        for (const ch of String(sp.t ?? "")) {
          chars.push({
            ch,
            size: sp.size || o.size,
            font: sp.font || o.font,
            color: sp.color || o.color,
            i: idx++,
          });
        }
      }

      let rawLines = [[]];
      for (const c of chars) {
        if (c.ch === "\n") rawLines.push([]);
        else rawLines[rawLines.length - 1].push(c);
      }

      const measureCtx = getMeasureCtx();
      const measureLine = (arr) => {
        let x = 0;
        let i = 0;
        while (i < arr.length) {
          let j = i;
          while (
            j < arr.length &&
            arr[j].font === arr[i].font &&
            arr[j].size === arr[i].size
          ) {
            j++;
          }
          measureCtx.font = fontCss(arr[i].font, arr[i].size, fontPresets);
          let acc = "";
          for (let k = i; k < j; k++) {
            acc += arr[k].ch;
            const totalW = measureCtx.measureText(acc).width;
            const chW = measureCtx.measureText(arr[k].ch).width;
            arr[k].x = x + totalW - chW + (k - i) * o.tracking * arr[k].size;
            arr[k].w = chW;
          }
          x += measureCtx.measureText(acc).width + (j - i) * o.tracking * arr[i].size;
          i = j;
        }
        return x - (arr.length ? o.tracking * arr[arr.length - 1].size : 0);
      };

      if (o.maxWidth) {
        const wrapped = [];
        for (const ln of rawLines) {
          const units = tokenizeWrapUnits(ln);
          let cur = [];
          for (const unit of units) {
            const candidate = cur.concat(unit);
            if (cur.length && measureLine(candidate) > o.maxWidth) {
              while (cur.length && cur[cur.length - 1].ch === " ") cur.pop();
              wrapped.push(cur);
              let next = unit.slice();
              while (next.length && next[0].ch === " ") next.shift();
              cur = next;
            } else {
              cur = candidate;
            }
          }
          wrapped.push(cur);
        }
        rawLines = wrapped;
      }

      const lineHeights = rawLines.map(
        (ln) =>
          Math.max(o.size * (ln.length ? 0 : 1), ...ln.map((c) => c.size), 0) * o.leading
      );
      this.height = lineHeights.reduce((a, b) => a + b, 0);
      this.width = 0;
      this.glyphs = [];
      this.lines = [];

      rawLines.forEach((ln) => {
        const w = measureLine(ln);
        this.width = Math.max(this.width, w);
        ln._w = w;
      });

      const yStart =
        o.valign === "middle"
          ? -this.height / 2
          : o.valign === "bottom"
            ? -this.height
            : o.valign === "base"
              ? -lineHeights[0] * 0.5 - o.size * 0.35
              : 0;

      let yCursor = 0;
      let wordCount = 0;
      let glyphCount = 0;

      rawLines.forEach((ln, lineIdx) => {
        const xOff =
          o.align === "center" ? -ln._w / 2 : o.align === "right" ? -ln._w : 0;
        const lh = lineHeights[lineIdx];
        const maxFontSize = Math.max(0, ...ln.map((c) => c.size));
        const base = yStart + yCursor + lh * 0.5 + maxFontSize * 0.35;
        this.lines.push({ x: xOff, y: yStart + yCursor, w: ln._w, h: lh, base });

        let inWord = false;
        ln.forEach((c, colIdx) => {
          if (c.ch === " ") {
            inWord = false;
            return;
          }
          if (!inWord || CJK_RE.test(c.ch)) {
            wordCount++;
            inWord = !CJK_RE.test(c.ch);
          }
          this.glyphs.push({
            ch: c.ch,
            n: glyphCount++,
            ci: c.i,
            line: lineIdx,
            j: colIdx,
            word: wordCount - 1,
            x: xOff + c.x,
            y: base,
            w: c.w,
            size: c.size,
            font: c.font,
            color: hexToRgb(c.color),
            alphaC: 1,
            top: yStart + yCursor,
            bot: yStart + yCursor + lh,
            cx: xOff + c.x + c.w / 2,
            cy: yStart + yCursor + lh / 2,
          });
        });
        yCursor += lh;
      });

      this.n = glyphCount;
      this.words = wordCount;
      this.box = {
        x:
          o.align === "center"
            ? -this.width / 2
            : o.align === "right"
              ? -this.width
              : 0,
        y: yStart,
        w: this.width,
        h: this.height,
      };

      if (glyphCount > this.max || !this.buf) {
        this.max = Math.max(24, glyphCount);
        const geo = new THREE.InstancedBufferGeometry();
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
        geo.setIndex(QUAD_GEO.index.clone());
        geo.setAttribute("position", QUAD_GEO.getAttribute("position").clone());
        this.buf = new THREE.InstancedInterleavedBuffer(
          new Float32Array(this.max * 24),
          24,
          1
        );
        this.buf.setUsage(THREE.DynamicDrawUsage);
        ["iRect", "iUv", "iT", "iF", "iC", "iX"].forEach((name, idxAttr) => {
          geo.setAttribute(
            name,
            new THREE.InterleavedBufferAttribute(this.buf, 4, idxAttr * 4)
          );
        });
        this.mesh.geometry.dispose();
        this.mesh.geometry = geo;
      }
      this.mesh.geometry.instanceCount = glyphCount;
    }

    _raster() {
      const ppu = Math.min(Math.max(getPpu() * this.o.raster, 0.25), 6);
      if (Math.abs(ppu - this._ppu) < 0.001) return;
      this._ppu = ppu;

      const padOf = (g) => g.size * 0.3 + 3;
      const estArea =
        this.glyphs.reduce(
          (acc, g) => acc + (g.w + 2 * padOf(g)) * (g.size * 1.5 + 2 * padOf(g)),
          0
        ) *
        ppu *
        ppu;
      const atlasW = Math.min(8192, Math.max(64, Math.ceil(Math.sqrt(estArea) * 1.15 + 64)));

      let cx = 1;
      let cy = 1;
      let rowH = 0;
      const slots = [];
      for (const g of this.glyphs) {
        const w = Math.ceil((g.w + 2 * padOf(g)) * ppu);
        const h = Math.ceil((g.size * 1.25 + 2 * padOf(g)) * ppu);
        if (cx + w + 1 > atlasW) {
          cx = 1;
          cy += rowH + 1;
          rowH = 0;
        }
        slots.push([cx, cy, w, h]);
        cx += w + 1;
        rowH = Math.max(rowH, h);
      }

      const atlasH = Math.max(4, cy + rowH + 1);
      if (this.canvas.width !== atlasW || this.canvas.height !== atlasH) {
        this.canvas.width = atlasW;
        this.canvas.height = atlasH;
        this.tex.dispose();
      }
      const ctx2d = this.canvas.getContext("2d");
      ctx2d.clearRect(0, 0, atlasW, atlasH);
      ctx2d.fillStyle = "#fff";
      ctx2d.textBaseline = "alphabetic";

      this.glyphs.forEach((g, idx) => {
        const [sx, sy, sw, sh] = slots[idx];
        ctx2d.font = fontCss(g.font, g.size * ppu, fontPresets);
        const pad = padOf(g);
        ctx2d.fillText(g.ch, sx + pad * ppu, sy + (pad + g.size * 0.95) * ppu);
        g.rect = [g.x - pad, g.y - pad - g.size * 0.95, sw / ppu, sh / ppu];
        g.uv = [sx / atlasW, sy / atlasH, sw / atlasW, sh / atlasH];
      });

      this.tex.needsUpdate = true;
      this.mat.uniforms.uPx.value.set(1 / atlasW, 1 / atlasH);
      this.mat.uniforms.uPpu.value = ppu;
      this._dirty = true;
    }

    _sync() {
      this.mat.uniforms.uAlpha.value = this.alpha;
    }

    animate(fn) {
      this._raster();
      this._fn = fn;
      const arr = this.buf.array;
      const out = {};
      let maxGlyphAlpha = 0;
      let minGlyphSize = Infinity;
      this.glyphs.forEach((g, idx) => {
        out.dx = out.dy = out.rot = out.blur = out.clip = out.skew = 0;
        out.scale = out.sx = out.sy = out.alpha = 1;
        out.r = g.color[0];
        out.g = g.color[1];
        out.b = g.color[2];
        if (fn) fn(g, out, this);
        if (out.alpha > maxGlyphAlpha) maxGlyphAlpha = out.alpha;
        if (out.alpha > 0.05 && g.size < minGlyphSize) minGlyphSize = g.size;
        const base = idx * 24;
        arr.set(g.rect, base);
        arr.set(g.uv, base + 4);
        arr[base + 8] = out.dx;
        arr[base + 9] = out.dy;
        arr[base + 10] = out.scale;
        arr[base + 11] = out.rot;
        arr[base + 12] = out.alpha;
        arr[base + 13] = out.blur;
        arr[base + 14] = out.clip;
        arr[base + 15] = out.skew;
        arr[base + 16] = out.r;
        arr[base + 17] = out.g;
        arr[base + 18] = out.b;
        arr[base + 19] = 1;
        arr[base + 20] = out.sx;
        arr[base + 21] = out.sy;
        arr[base + 22] = g.top;
        arr[base + 23] = g.bot;
      });
      this._maxGlyphAlpha = maxGlyphAlpha;
      this._minGlyphSize = Number.isFinite(minGlyphSize) ? minGlyphSize : this.o.size;
      this.buf.needsUpdate = true;
      this.mesh.position.set(this.x, this.y, 0);
      this.mesh.scale.setScalar(this.scale);
      this.mesh.rotation.z = this.rotation;
      this.mesh.visible = this.alpha > 0.001;
      return this;
    }

    get glyphCount() {
      return this.n;
    }

    get lineCount() {
      return this.lines.length;
    }

    get wordCount() {
      return this.words;
    }

    show(
      p,
      {
        style = "rise",
        q = 0,
        stagger = 0.5,
        by = "glyph",
        seed = 1,
        easeIn = ease.out4,
        easeOut = ease.in3,
      } = {}
    ) {
      const total =
        by === "word" ? this.words : by === "line" ? this.lines.length : this.n;
      if (p <= 0 || q >= 1) {
        this.mesh.visible = false;
        return this;
      }
      const isCustom = typeof style === "function";
      this.animate((g, out) => {
        const idx = by === "word" ? g.word : by === "line" ? g.line : g.n;
        const off = total > 1 ? (idx / (total - 1)) * stagger : 0;
        const tin = clamp((p - off) / Math.max(1e-4, 1 - stagger));
        const tout = clamp((q - off) / Math.max(1e-4, 1 - stagger));
        const ei = easeIn(tin);
        const eo = easeOut(tout);

        if (isCustom) {
          style(g, out, {
            tin,
            tout,
            ei,
            eo,
            idx,
            total,
            p,
            q,
            seed,
            box: this.box,
          });
        } else if (style === "rise") {
          out.dy = (1 - ei) * g.size * 1.15 - eo * g.size * 1.15;
          out.clip = tin < 0.999 || tout > 0.001 ? 1 : 0;
          out.alpha = tin > 0 ? 1 : 0;
        } else if (style === "blur") {
          out.alpha = ease.out2(tin) * (1 - eo);
          out.blur = (1 - ei + eo) * g.size * 0.28;
          out.dx = (1 - ei) * g.size * 0.12;
          out.scale = 1 + (1 - ei) * 0.06;
        } else if (style === "type") {
          out.alpha = tin > 0 && tout < 1 ? 1 : 0;
        } else if (style === "fade") {
          out.alpha = ease.out2(tin) * (1 - eo);
        } else if (style === "scatter") {
          const ang = hash11(g.n + seed * 17) * 6.283;
          const dist = (1 - ei) * (200 + 500 * hash11(g.n * 3 + seed)) + eo * 600;
          out.dx = Math.cos(ang) * dist;
          out.dy = Math.sin(ang) * dist;
          out.rot = (1 - ei + eo) * (hash11(g.n + 5) - 0.5) * 5;
          out.alpha = ease.out2(tin * 2) * (1 - eo);
        } else if (style === "track") {
          out.dx = (g.cx - this.box.x - this.box.w / 2) * ((1 - ei) * 0.35 + eo * 0.5);
          out.alpha = ease.out2(tin) * (1 - eo);
          out.blur = (1 - ei + eo) * 6;
        } else if (style === "drop") {
          const b = ease.outBack(tin, 1.9);
          out.dy = (1 - b) * -g.size * 0.9 + eo * g.size;
          out.rot = (1 - b) * (hash11(g.n + seed) - 0.5) * 0.8;
          out.alpha = ease.out2(tin * 2) * (1 - eo);
        }
      });
      return this;
    }

    in3D(scale = 0.01, { gain = 1, depthTest = true } = {}) {
      this._is3D = true;
      this.mat.uniforms.uLinear.value = 1;
      this.mat.uniforms.uGain.value = gain;
      this.mat.uniforms.uFlip.value = 1;
      this.mat.depthTest = depthTest;
      const group = new THREE.Group();
      group.scale.setScalar(scale);
      group.add(this.mesh);
      this.x = this.y = 0;
      return group;
    }

    /**
     * Place this TextBlock physically inside a Cinema stage so ink receives directional key sunlight,
     * architectural gobo light cookies, soft PCF shadows, sky/ground bounce irradiance, and height fog.
     */
    inStage(
      stage,
      scale = 0.008,
      { gain = 1, shadowWeight = 0.80, fogWeight = 1.0, depthTest = true, polygonOffset = true, renderOrder = 1 } = {}
    ) {
      const su = stage?.sharedUniforms;
      if (!su) return this.in3D(scale, { gain, depthTest });
      const prevMat = this.mat;
      const litVert = `precision highp float;
in vec2 position;
in vec4 iRect,iUv,iT,iF,iC;
in vec4 iX;
uniform mat4 projectionMatrix,viewMatrix,modelMatrix;
uniform mat4 uShadowMatrix;
uniform float uFlip;
out vec2 vUv;
out vec4 vC,vF,vClip,vShadowCoord;
out vec2 vP;
out vec3 vWorld,vNormal;
flat out vec4 vCell;
void main(){
  vec2 c=iRect.xy+iRect.zw*.5;
  vec2 q=position*iRect.zw*iX.xy*iT.z;
  q.x+=-q.y*iF.w;
  float sn=sin(iT.w),cs=cos(iT.w);
  q=vec2(q.x*cs-q.y*sn,q.x*sn+q.y*cs);
  vec2 p=c+q+iT.xy;
  vP=p;
  vUv=iUv.xy+(position+.5)*iUv.zw;
  vCell=vec4(iUv.xy,iUv.xy+iUv.zw);
  vC=iC;
  vF=iF;
  vClip=vec4(iX.zw,0.,0.);
  vec4 wp=modelMatrix*vec4(p.x,uFlip>.5?-p.y:p.y,0.,1.);
  vWorld=wp.xyz;
  vNormal=normalize(transpose(inverse(mat3(modelMatrix)))*vec3(0.,0.,1.));
  vShadowCoord=uShadowMatrix*vec4(wp.xyz+vNormal*0.025,1.);
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;
      const stageFrag = `precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec4 vC,vF,vClip,vShadowCoord;
in vec2 vP;
in vec3 vWorld,vNormal;
flat in vec4 vCell;
out vec4 o;
uniform sampler2D tA,uShadowMap;
uniform vec2 uPx,uGoboOffset;
uniform float uAlpha,uLinear,uGain,uPpu,uShadowWeight,uFogWeight;
uniform float uShadowBias,uShadowRadius,uHasShadow,uGoboType,uBounceStrength;
uniform float uFogDensity,uFogHeight,uFogBase,uHasFogSun,uFogSunExp,uFogSunStrength,uTime;
uniform vec4 uGoboParams,uGoboRefPlane,uGoboOrganic;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGroundCol,uBounceCol,uFogCol,uFogSunCol,uCamPos;
float _tsGlyph(vec2 u){
  return any(lessThan(u,vCell.xy))||any(lessThan(vCell.zw,u))?0.:texture(tA,u).a;
}
float _tsHash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*0.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float _tsShadow(vec4 sc,float ndl){
  if(uHasShadow<0.5) return 1.0;
  vec3 proj=sc.xyz/max(sc.w,1e-5)*0.5+0.5;
  if(proj.x<=0.002||proj.x>=0.998||proj.y<=0.002||proj.y>=0.998||proj.z>=0.999) return 1.0;
  vec2 texel=1.0/vec2(textureSize(uShadowMap,0));
  float bias=uShadowBias*(1.0+(1.0-clamp(ndl,0.0,1.0))*2.4);
  float rot=_tsHash(gl_FragCoord.xy)*6.2831853;
  float lit=0.0;
  for(int i=0;i<8;i++){
    float r=sqrt((float(i)+0.5)/8.0)*uShadowRadius;
    float ang=float(i)*2.39996323+rot;
    float dv=texture(uShadowMap,proj.xy+vec2(cos(ang),sin(ang))*r*texel).r;
    lit+=proj.z-bias<=dv?1.0:0.0;
  }
  return lit/8.0;
}
float _tsNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 u=f*f*(3.0-2.0*f);
  return mix(
    mix(_tsHash(i),_tsHash(i+vec2(1.0,0.0)),u.x),
    mix(_tsHash(i+vec2(0.0,1.0)),_tsHash(i+vec2(1.0,1.0)),u.x),
    u.y
  );
}
float _tsGobo(vec3 wp,vec3 L){
  if(uGoboType<0.5) return 1.0;
  vec3 Ln=normalize(L);
  float rayDist=0.0;
  float nLen=length(uGoboRefPlane.xyz);
  if(nLen>1e-3&&uGoboOrganic.z>1e-4){
    vec3 pn=uGoboRefPlane.xyz/nLen;
    float denom=dot(Ln,pn);
    if(abs(denom)>1e-4){
      rayDist=clamp((uGoboRefPlane.w/nLen-dot(wp,pn))/denom,0.0,28.0);
    }
  }
  vec3 upRef=abs(Ln.y)<0.96?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0);
  vec3 rt=normalize(cross(upRef,Ln));
  vec3 up=cross(Ln,rt);
  vec2 guv=vec2(dot(wp,rt),dot(wp,up))*uGoboParams.x+uGoboOffset;
  float bar=uGoboParams.y;
  float soft=clamp(max(0.004,uGoboParams.z)+rayDist*max(0.0,uGoboOrganic.z),0.004,0.36);
  float str=clamp(uGoboParams.w,0.0,1.0);
  float mask=1.0;
  if(uGoboType<1.5){
    vec2 f=abs(fract(guv)-0.5);
    mask=smoothstep(bar,bar+soft,f.x)*smoothstep(bar,bar+soft,f.y);
  }else if(uGoboType<2.5){
    float fy=abs(fract(guv.y*2.4)-0.5);
    mask=smoothstep(bar*1.6,bar*1.6+soft,fy);
  }else if(uGoboType<3.5){
    vec2 f=vec2(fract(guv.x)-0.5,fract(guv.y*0.5));
    float side=smoothstep(bar*1.5,bar*1.5+soft,0.5-abs(f.x));
    float archTop=1.0-smoothstep(0.32-bar,0.32-bar+soft,length(vec2(f.x,max(0.0,f.y-0.55))));
    mask=side*archTop*smoothstep(0.02,0.06,f.y);
  }else if(uGoboType<4.5){
    float sw=uTime*uGoboOrganic.w;
    vec2 cp=guv*2.8+vec2(sin(sw+guv.y*1.3),cos(sw*0.78+guv.x*1.1))*0.14;
    float n=_tsNoise(cp)*0.62+_tsNoise(cp*2.28+vec2(3.1,1.7))*0.38;
    mask=smoothstep(0.42-soft,0.58+soft,n);
  }else if(uGoboType<5.5){
    float wSlit=max(0.02,bar*1.8+soft*1.4);
    mask=exp(-pow(guv.x/wSlit,2.0));
  }else if(uGoboType<6.5){
    float rad=max(0.02,bar*3.0);
    mask=1.0-smoothstep(rad,rad+soft*2.8,length(guv));
  }else{
    float warp=(_tsNoise(vec2(guv.y*1.9,1.3))-0.5)*0.42+(_tsNoise(vec2(guv.y*5.2,4.7))-0.5)*0.14;
    float wHalf=max(0.03,bar*2.2)*(0.7+0.6*_tsNoise(vec2(guv.y*1.1+2.0,0.5)));
    mask=1.0-smoothstep(wHalf,wHalf+soft*1.8,abs(guv.x+warp));
  }
  if(uGoboOrganic.x>1e-4&&abs(uGoboType-4.0)>0.5){
    float sw=uTime*uGoboOrganic.w;
    vec2 fp=guv*max(0.15,uGoboOrganic.y);
    fp+=vec2(sin(sw*0.92+fp.y*1.45)*0.16+sin(sw*1.73-fp.x*0.8)*0.05,cos(sw*0.74+fp.x*1.25)*0.12);
    float lf=_tsNoise(fp*2.1)*0.58+_tsNoise(fp*4.7+vec2(2.7,-1.9))*0.42;
    float leafSoft=clamp(0.12+rayDist*max(0.0,uGoboOrganic.z)*0.85,0.08,0.34);
    float dapple=smoothstep(0.45-leafSoft,0.58+leafSoft,lf);
    mask*=mix(1.0,dapple,clamp(uGoboOrganic.x,0.0,1.0));
  }
  return mix(1.0,mask,str);
}
void main(){
  if(vF.z>.5&&(vP.y<vClip.x||vP.y>vClip.y)) discard;
  float a;
  float b=vF.y*uPpu;
  if(b<.4) a=_tsGlyph(vUv);
  else{
    a=0.;float w=0.;
    for(int i=0;i<16;i++){
      float f=(float(i)+.5)/16.;
      float r=sqrt(f)*b;
      float t=float(i)*2.399963;
      float g=exp(-2.2*f);
      a+=g*_tsGlyph(vUv+vec2(cos(t),sin(t))*r*uPx);
      w+=g;
    }
    a/=w;
  }
  a*=vF.x*uAlpha;
  if(a<0.002) discard;
  vec3 c=vC.rgb;
  c=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));
  vec3 N=normalize(vNormal);
  vec3 V=normalize(uCamPos-vWorld);
  if(dot(N,V)<0.0) N=-N;
  vec3 L=normalize(uSunDir);
  float ndl=max(dot(N,L),0.0);
  float litMask=_tsShadow(vShadowCoord,ndl)*_tsGobo(vWorld,L);
  float hemi=N.y*0.5+0.5;
  float oppSun=clamp(dot(N,-normalize(vec3(L.x,0.01,L.z)))*0.5+0.5,0.0,1.0);
  vec3 irrad=mix(uGroundCol*(0.76+0.42*oppSun),uSkyCol,hemi)
    +uBounceCol*uBounceStrength*clamp(0.5-0.5*N.y,0.0,1.0)*(0.45+0.55*oppSun)
    +uSunCol*(ndl/3.14159265)*litMask;
  c*=mix(vec3(1.0),irrad,clamp(uShadowWeight,0.0,1.0))*uGain;
  if(uFogDensity>1e-5&&uFogWeight>1e-4){
    float dist=length(vWorld-uCamPos);
    vec3 rd=(vWorld-uCamPos)/max(dist,1e-4);
    float fogAmt=clamp(1.0-exp(-pow(dist*uFogDensity,1.18)),0.0,0.95)*uFogWeight;
    float mu=max(dot(rd,L),0.0);
    vec3 mieCol=uHasFogSun>0.5?uFogSunCol:uSunCol*0.55;
    vec3 fogCol=mix(uFogCol,mieCol,pow(mu,max(uFogSunExp,1.0))*uFogSunStrength);
    c=mix(c,fogCol,fogAmt);
  }
  o=vec4(max(c,vec3(0.0))*a,a*vC.a);
}`;
      prevMat.uniforms.uLinear.value = 1;
      prevMat.uniforms.uGain.value = gain;
      prevMat.uniforms.uFlip.value = 1;
      const litMat = new THREE.RawShaderMaterial({
        vertexShader: litVert,
        fragmentShader: stageFrag,
        glslVersion: THREE.GLSL3,
        transparent: true,
        depthTest,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset,
        polygonOffsetFactor: polygonOffset ? -1 : 0,
        polygonOffsetUnits: polygonOffset ? -2 : 0,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          tA: prevMat.uniforms.tA,
          uPx: prevMat.uniforms.uPx,
          uAlpha: prevMat.uniforms.uAlpha,
          uLinear: prevMat.uniforms.uLinear,
          uGain: prevMat.uniforms.uGain,
          uFlip: prevMat.uniforms.uFlip,
          uPpu: prevMat.uniforms.uPpu,
          uShadowWeight: { value: shadowWeight },
          uFogWeight: { value: fogWeight },
          uSunDir: su.uSunDir,
          uSunCol: su.uSunCol,
          uSkyCol: su.uSkyCol,
          uGroundCol: su.uGroundCol,
          uBounceCol: su.uBounceCol,
          uBounceStrength: su.uBounceStrength,
          uShadowMap: su.uShadowMap,
          uShadowMatrix: su.uShadowMatrix,
          uShadowBias: su.uShadowBias,
          uShadowRadius: su.uShadowRadius,
          uHasShadow: su.uHasShadow,
          uGoboType: su.uGoboType,
          uGoboParams: su.uGoboParams,
          uGoboOffset: su.uGoboOffset,
          uGoboRefPlane: su.uGoboRefPlane || { value: new THREE.Vector4(0, 0, 0, 0) },
          uGoboOrganic: su.uGoboOrganic || { value: new THREE.Vector4(0, 1.35, 0, 0.35) },
          uTime: su.uTime || { value: 0 },
          uFogCol: su.uFogCol,
          uFogSunCol: su.uFogSunCol,
          uFogDensity: su.uFogDensity,
          uFogHeight: su.uFogHeight,
          uFogBase: su.uFogBase,
          uHasFogSun: su.uHasFogSun,
          uFogSunExp: su.uFogSunExp,
          uFogSunStrength: su.uFogSunStrength,
          uCamPos: su.uCamPos,
        },
      });
      this.mat = litMat;
      this.mesh.material = litMat;
      this.mesh.renderOrder = renderOrder;
      this.mesh.userData.noShadow = true;
      prevMat.dispose();
      this._is3D = true;
      const group = new THREE.Group();
      group.scale.setScalar(scale);
      group.add(this.mesh);
      this.x = this.y = 0;
      return group;
    }

    dispose() {
      blocks.delete(this);
      this.tex.dispose();
      this.mat.dispose();
      this.mesh.geometry.dispose();
    }
  }

  function plainRawText(content) {
    return typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((sp) => String(sp?.t ?? "")).join("")
        : "";
  }

  function plainSnippet(content) {
    const clean = plainRawText(content).replace(/\s+/g, " ").trim();
    return clean.length > 48 ? clean.slice(0, 45) + "..." : clean;
  }

  return {
    TextBlock,
    block: (text, opts) => new TextBlock(text, opts),
    blocks,
    beginFrame() {
      renderSeq++;
      return renderSeq;
    },
    inspect({
      baseW = 1920,
      baseH = 1080,
      hudActive = false,
      minPxFail = 14,
      minPxWarn = 20,
      marginX = 80,
      marginY = 70,
      squashFail = 0.45,
      squashWarn = 0.6,
      hudZone = [1780, 990, 1920, 1080],
    } = {}) {
      const items = [];
      const issues = [];
      let failCount = 0;
      let warnCount = 0;
      const tmp = new THREE.Vector4();

      const pushIssue = (blockInfo, level, code, detail) => {
        if (level === "FAIL") failCount++;
        else if (level === "WARN") warnCount++;
        const entry = { level, code, text: blockInfo.text, is3D: blockInfo.is3D, detail };
        blockInfo.issues.push({ level, code, detail });
        issues.push(entry);
      };

      for (const b of blocks) {
        if (b._isHud || b._lastFrame !== renderSeq) continue;
        if (!b.mesh.visible || b.alpha <= 0.05 || b._maxGlyphAlpha <= 0.05) continue;
        if (!b.glyphs.length || !b.box || b.box.w <= 0 || b.box.h <= 0) continue;
        if (b._is3D && !b._hasVP) continue;

        let behindCamera = false;
        const proj = (lx, ly) => {
          tmp.set(lx, b._is3D ? -ly : ly, 0, 1).applyMatrix4(b._lastWorld);
          if (b._is3D) {
            tmp.applyMatrix4(b._lastVP);
            if (tmp.w <= 1e-4) {
              behindCamera = true;
              return { x: NaN, y: NaN };
            }
            return {
              x: ((tmp.x / tmp.w) * 0.5 + 0.5) * baseW,
              y: (0.5 - (tmp.y / tmp.w) * 0.5) * baseH,
            };
          }
          return { x: tmp.x, y: tmp.y };
        };

        const bx = b.box;
        const corners = [
          proj(bx.x, bx.y),
          proj(bx.x + bx.w, bx.y),
          proj(bx.x + bx.w, bx.y + bx.h),
          proj(bx.x, bx.y + bx.h),
        ];
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const c of corners) {
          if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
          if (c.x < x0) x0 = c.x;
          if (c.y < y0) y0 = c.y;
          if (c.x > x1) x1 = c.x;
          if (c.y > y1) y1 = c.y;
        }

        const cx = bx.x + bx.w * 0.5;
        const cy = bx.y + bx.h * 0.5;
        const em = Math.max(1, b._minGlyphSize || b.o.size);
        const maxEm = Math.max(
          em,
          b.glyphs.reduce((acc, g) => Math.max(acc, g.size || 0), b.o.size || 1)
        );
        const pc = proj(cx, cy);
        const pr = proj(cx + em, cy);
        const pu = proj(cx, cy - em);
        const emW = behindCamera ? 0 : Math.hypot(pr.x - pc.x, pr.y - pc.y);
        const emH = behindCamera ? 0 : Math.hypot(pu.x - pc.x, pu.y - pc.y);
        const px = Number(emH.toFixed(1));
        const maxPx = Number((emH * (maxEm / em)).toFixed(1));
        const squash = behindCamera
          ? 0
          : Number((Math.min(emW, emH) / Math.max(1e-4, Math.max(emW, emH))).toFixed(3));
        const inFrame =
          !behindCamera && x0 >= -2 && y0 >= -2 && x1 <= baseW + 2 && y1 <= baseH + 2;

        const rawStr = plainRawText(b.text);
        const chars = rawStr.replace(/\s+/g, "").length;
        const lineCnt = b.lines?.length || 1;
        const wordCnt = b.words || 0;
        const areaRatio = behindCamera
          ? 0
          : Number(((Math.max(0, x1 - x0) * Math.max(0, y1 - y0)) / (baseW * baseH)).toFixed(4));

        const info = {
          text: plainSnippet(b.text),
          is3D: b._is3D,
          px,
          maxPx,
          squash,
          chars,
          lines: lineCnt,
          words: wordCnt,
          areaRatio,
          center: behindCamera ? null : [Math.round((x0 + x1) * 0.5), Math.round((y0 + y1) * 0.5)],
          inFrame,
          box: behindCamera
            ? null
            : [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)],
          issues: [],
        };

        if (!inFrame) {
          pushIssue(
            info,
            "FAIL",
            behindCamera ? "behind-camera" : "clipped",
            behindCamera
              ? "3D text projects behind camera"
              : `box [${info.box.join(",")}] exceeds ${baseW}x${baseH}`
          );
        } else if (
          x0 < marginX ||
          y0 < marginY ||
          x1 > baseW - marginX ||
          y1 > baseH - marginY
        ) {
          pushIssue(
            info,
            "WARN",
            "safe-margin",
            `box [${info.box.join(",")}] outside safe margin (${marginX},${marginY})`
          );
        }

        if (!behindCamera && px < minPxFail) {
          pushIssue(info, "FAIL", "too-small", `rendered em height ${px}px < ${minPxFail}px`);
        } else if (!behindCamera && px < minPxWarn) {
          pushIssue(info, "WARN", "small-text", `rendered em height ${px}px < ${minPxWarn}px`);
        }

        if (b._is3D && !behindCamera) {
          if (squash < squashFail) {
            pushIssue(info, "FAIL", "3d-squash", `perspective squash ${squash} < ${squashFail}`);
          } else if (squash < squashWarn) {
            pushIssue(info, "WARN", "3d-angle", `perspective squash ${squash} < ${squashWarn}`);
          }
        }

        if (hudActive && !behindCamera && hudZone) {
          const [hx0, hy0, hx1, hy1] = hudZone;
          if (x0 < hx1 && x1 > hx0 && y0 < hy1 && y1 > hy0) {
            pushIssue(
              info,
              "WARN",
              "hud-overlap",
              `box [${info.box.join(",")}] overlaps bottom-right HUD zone`
            );
          }
        }

        items.push(info);
      }

      let totalChars = 0;
      let maxBlockChars = 0;
      let maxBlockLines = 0;
      let minPxAll = Infinity;
      let maxPxAll = 0;
      let totalArea = 0;
      let weightSum = 0;
      let cxSum = 0;
      let cySum = 0;
      for (const it of items) {
        totalChars += it.chars;
        if (it.chars > maxBlockChars) maxBlockChars = it.chars;
        if (it.lines > maxBlockLines) maxBlockLines = it.lines;
        if (it.px > 0 && it.px < minPxAll) minPxAll = it.px;
        if (it.maxPx > maxPxAll) maxPxAll = it.maxPx;
        totalArea += it.areaRatio;
        if (it.center) {
          const w = Math.max(0.0005, it.areaRatio);
          weightSum += w;
          cxSum += it.center[0] * w;
          cySum += it.center[1] * w;
        }
      }

      const craft = {
        totalChars,
        maxBlockChars,
        maxBlockLines,
        scaleRatio: items.length >= 2 && Number.isFinite(minPxAll)
          ? Number((maxPxAll / Math.max(1, minPxAll)).toFixed(2))
          : null,
        textCentroid: weightSum > 0
          ? [Number((cxSum / weightSum / baseW).toFixed(3)), Number((cySum / weightSum / baseH).toFixed(3))]
          : null,
        textAreaRatio: Number(Math.min(1, totalArea).toFixed(4)),
      };

      const status = failCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";
      return { status, blockCount: items.length, failCount, warnCount, issues, blocks: items, craft };
    },
    refresh() {
      for (const b of blocks) {
        b._ppu = 0;
        b._raster();
        if (b._fn || b.buf) b.animate(b._fn);
      }
    },
  };
}
