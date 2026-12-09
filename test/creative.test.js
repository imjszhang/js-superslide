import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  BUILTIN_TRANSITIONS,
  createShaderTransition,
  createCompositeTransition,
  FocusMarker,
} from "../packages/superslide/src/index.js";
import { createPingPong } from "../packages/superslide/src/gfx.js";
import { createTypography } from "../packages/superslide/src/text.js";

test("BUILTIN_TRANSITIONS contains only the 6 neutral spatial transitions", () => {
  const keys = Object.keys(BUILTIN_TRANSITIONS).sort();
  assert.deepEqual(keys, [
    "fade",
    "iris",
    "morph-rect",
    "portal-in",
    "portal-out",
    "zoom-through",
  ]);
  for (const legacy of ["fold", "wash", "flaps", "slam", "daybreak", "line", "tear"]) {
    assert.equal(BUILTIN_TRANSITIONS[legacy], undefined, `legacy transition ${legacy} must be removed`);
  }
});

test("createShaderTransition handles boundary copies, carry uniforms, onFrame, foley, and dispose", () => {
  const rendered = [];
  const copied = [];
  let disposed = false;
  let capturedShader = "";

  const fakeCtx = {
    view: { x0: 0, y0: 0, w: 1920, h: 1080 },
    gfx: {
      aspect: 16 / 9,
      copy(src, out) {
        copied.push({ src, out });
      },
      pass(frag, uniforms) {
        capturedShader = frag;
        const u = { uTime: { value: 0 } };
        for (const k in uniforms) {
          const val = uniforms[k];
          u[k] = val && typeof val === "object" && "value" in val ? val : { value: val };
        }
        return {
          u,
          render(out) {
            rendered.push({ out, p: u.p.value, asp: u.uAsp.value, carryA: u.uCarryA.value.toArray(), uPulse: u.uPulse?.value });
          },
          dispose() {
            disposed = true;
          },
        };
      },
    },
  };

  let frameHookCalled = false;
  const foley = { pad: "pink", freq: [300, 1200, 400], gain: 0.2 };
  const tr = createShaderTransition({
    dur: 1.25,
    uniforms: { uPulse: 0 },
    frag: "void main(){ o = mix(texture(tA, vUv), texture(tB, vUv), p); }",
    onFrame(u, info) {
      frameHookCalled = true;
      u.uPulse.value = info.p * 2;
    },
    foley,
  });

  assert.equal(tr.dur, 1.25);
  assert.strictEqual(tr.foley, foley);
  const inst = tr.create(fakeCtx);
  assert.ok(capturedShader.includes("uniform sampler2D tA, tB;"));
  assert.ok(capturedShader.includes("uniform vec4 uCarryA, uCarryB;"));

  const A = { texture: "texA" };
  const B = { texture: "texB" };
  const out = { id: "out" };
  const a = { inst: { carry: () => ({ x: 0, y: 0, w: 960, h: 540 }) } };
  const b = { inst: { carry: () => ({ x: 960, y: 540, w: 960, h: 540 }) } };

  inst.render({ A, B, p: 0, out, a, b, sa: {}, sb: {}, time: 1 });
  inst.render({ A, B, p: 1, out, a, b, sa: {}, sb: {}, time: 2 });
  assert.equal(copied.length, 2);
  assert.strictEqual(copied[0].src, A);
  assert.strictEqual(copied[1].src, B);

  inst.render({ A, B, p: 0.5, out, a, b, sa: {}, sb: {}, time: 1.5 });
  assert.equal(frameHookCalled, true);
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0].p, 0.5);
  assert.equal(rendered[0].uPulse, 1.0);
  assert.deepEqual(rendered[0].carryA, [0, 0.5, 0.5, 0.5]);

  inst.dispose();
  assert.equal(disposed, true);
});

test("createCompositeTransition manages setup, fast-paths, start, dispose, and foley", () => {
  const copied = [];
  let started = false;
  let disposed = false;
  let renderedP = null;

  const tr = createCompositeTransition({
    dur: 1.8,
    foley: () => {},
    setup(ctx) {
      return { tag: "custom-state", asp: ctx.gfx.aspect };
    },
    start(state) {
      started = state.tag === "custom-state";
    },
    render(state, frame) {
      renderedP = { tag: state.tag, p: frame.p };
    },
    dispose() {
      disposed = true;
    },
  });

  const fakeCtx = {
    gfx: {
      aspect: 1.77,
      copy(src, out) {
        copied.push({ src, out });
      },
    },
  };
  const inst = tr.create(fakeCtx);
  inst.start();
  assert.equal(started, true);
  inst.render({ A: "A", B: "B", p: 0, out: "OUT" });
  inst.render({ A: "A", B: "B", p: 1, out: "OUT" });
  assert.equal(copied.length, 2);

  inst.render({ A: "A", B: "B", p: 0.4, out: "OUT" });
  assert.deepEqual(renderedP, { tag: "custom-state", p: 0.4 });
  inst.dispose();
  assert.equal(disposed, true);
});

test("createPingPong swaps targets, clears both buffers, and disposes cleanly", () => {
  const freed = [];
  const clearedTargets = [];
  let idSeq = 0;

  const fakeGfx = {
    target(opts) {
      return { id: ++idSeq, opts, texture: `tex-${idSeq}` };
    },
    free(rt) {
      freed.push(rt);
    },
  };
  const fakeRenderer = {
    curTarget: "init",
    setRenderTarget(rt) {
      this.curTarget = rt;
    },
    setClearColor() {},
    clear() {
      clearedTargets.push(this.curTarget);
    },
  };

  const pp = createPingPong(fakeGfx, fakeRenderer, { scale: 0.5 });
  const initialRead = pp.read;
  const initialWrite = pp.write;
  assert.notStrictEqual(initialRead, initialWrite);
  assert.equal(pp.texture, initialRead.texture);

  pp.swap();
  assert.strictEqual(pp.read, initialWrite);
  assert.strictEqual(pp.write, initialRead);
  assert.equal(pp.texture, initialWrite.texture);

  pp.clear(0x112233, 1);
  assert.equal(clearedTargets.length, 2);
  assert.equal(fakeRenderer.curTarget, null);

  pp.dispose();
  assert.equal(freed.length, 2);
});

test("FocusMarker supports 5 visual grammars, around(), appear(), chase(), and dispose()", () => {
  const fm = new FocusMarker({ style: "corners", color: "#ff8844", corner: 20, glow: 0.1 });
  assert.equal(fm.mat.uniforms.uStyle.value, 0);

  fm.style("underline");
  assert.equal(fm.mat.uniforms.uStyle.value, 1);
  fm.style("crosshair");
  assert.equal(fm.mat.uniforms.uStyle.value, 2);
  fm.style("spotlight");
  assert.equal(fm.mat.uniforms.uStyle.value, 3);
  fm.style("frame");
  assert.equal(fm.mat.uniforms.uStyle.value, 4);

  const tb = { x: 200, y: 150, box: { x: 0, y: -20, w: 300, h: 60 } };
  fm.around(tb, 16);
  assert.equal(fm.mat.uniforms.uRect.value.x, 184);
  assert.equal(fm.mat.uniforms.uRect.value.z, 332);

  fm.appear(0.8);
  assert.equal(fm.mesh.visible, true);

  fm.chase(0.5, [
    { t: 0, target: { x: 100, y: 100, w: 200, h: 80 } },
    { t: 0.4, target: { x: 600, y: 300, w: 400, h: 120 } },
  ]);
  assert.ok(fm.mat.uniforms.uRect.value.x > 100);
  fm.dispose();
});

test("TextBlock.show accepts custom per-glyph callback functions", () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement() {
      return {
        width: 64,
        height: 64,
        getContext() {
          return {
            font: "",
            fillStyle: "",
            textBaseline: "alphabetic",
            clearRect() {},
            fillText() {},
            measureText(str) {
              return { width: String(str).length * 20 };
            },
          };
        },
      };
    },
  };

  try {
    const fakeGfx = { gl: { getParameter: () => 2048 } };
    const type = createTypography(fakeGfx, () => 1);
    const tb = type.block("ABC", { x: 100, y: 100, size: 40 });
    assert.equal(tb.glyphCount, 3);
    assert.equal(tb.lineCount, 1);
    assert.equal(tb.wordCount, 1);

    const calls = [];
    tb.show(0.75, {
      by: "glyph",
      stagger: 0.4,
      style(g, out, state) {
        calls.push({ ch: g.ch, idx: state.idx, total: state.total, tin: state.tin });
        out.dy = (1 - state.ei) * 50;
        out.rot = 0.25;
        out.alpha = state.tin;
      },
    });

    assert.equal(calls.length, 3);
    assert.equal(calls[0].total, 3);
    assert.ok(calls[0].tin > calls[2].tin);
    assert.equal(tb.mesh.visible, true);
    tb.dispose();
  } finally {
    globalThis.document = prevDoc;
  }
});
