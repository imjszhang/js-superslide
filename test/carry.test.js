import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_TRANSITIONS,
  resolveCarryRect,
  carryFromText,
  maxCornerDistance,
} from "../packages/superslide/src/transitions/index.js";
import { planExportChunks } from "../cli/export.js";

test("BUILTIN_TRANSITIONS registers morph-rect, zoom-through, and iris", () => {
  for (const name of ["morph-rect", "zoom-through", "iris"]) {
    assert.ok(BUILTIN_TRANSITIONS[name], `missing builtin transition ${name}`);
    assert.equal(typeof BUILTIN_TRANSITIONS[name].create, "function");
    assert.ok(BUILTIN_TRANSITIONS[name].dur > 0.5);
  }
});

test("resolveCarryRect converts plain rect, directional hooks, TextBlock, Rect, and anchor to WebGL UV", () => {
  const view = { x0: 0, y0: 0, w: 1920, h: 1080 };

  // Plain rect in top-left corner -> bottom-up UV top-left (u0=0, vBot=0.5, uvW=0.5, uvH=0.5)
  const rPlain = resolveCarryRect(
    { inst: { carry: () => ({ x: 0, y: 0, w: 960, h: 540, color: "#4d7cff" }) } },
    {},
    "out",
    view
  );
  assert.equal(rPlain.hasHook, true);
  assert.deepEqual(rPlain.uv, [0, 0.5, 0.5, 0.5]);
  assert.deepEqual(rPlain.center, [0.25, 0.75]);
  assert.ok(Array.isArray(rPlain.color) && rPlain.color.length === 3);

  // Directional { out, in } hooks
  const slotDir = {
    inst: {
      carry: {
        out: () => ({ x: 100, y: 100, w: 200, h: 100 }),
        in: () => ({ x: 1000, y: 500, w: 400, h: 200 }),
      },
    },
  };
  assert.equal(resolveCarryRect(slotDir, {}, "out", view).x, 100);
  assert.equal(resolveCarryRect(slotDir, {}, "in", view).x, 1000);

  // TextBlock wrapped via carryFromText
  const fakeTb = { x: 400, y: 300, box: { x: 0, y: -20, w: 300, h: 80 } };
  const rTb = resolveCarryRect({ inst: { carry: () => carryFromText(fakeTb, 20) } }, {}, "out", view);
  assert.equal(rTb.x, 380);
  assert.equal(rTb.y, 268);
  assert.equal(rTb.w, 340);
  assert.equal(rTb.h, 104);

  // Rect primitive with uniforms.uR
  const fakeRect = { mat: { uniforms: { uR: { value: { x: 200, y: 100, z: 500, w: 300 } } } } };
  const rRect = resolveCarryRect({ inst: { carry: fakeRect } }, {}, "in", view);
  assert.equal(rRect.w, 500);
  assert.equal(rRect.h, 300);

  // Center anchor shorthand
  const rAnc = resolveCarryRect({ inst: { carry: { cx: 960, cy: 540, r: 50 } } }, {}, "out", view);
  assert.deepEqual(rAnc.center, [0.5, 0.5]);

  // Fallback when missing or throwing
  const rThrow = resolveCarryRect(
    { inst: { carry: () => { throw new Error("boom"); } } },
    {},
    "out",
    view,
    { x: 480, y: 270, w: 960, h: 540 }
  );
  assert.equal(rThrow.hasHook, false);
  assert.deepEqual(rThrow.center, [0.5, 0.5]);
});

test("maxCornerDistance covers full 16:9 canvas even from corner anchor", () => {
  const asp = 16 / 9;
  const fromCenter = maxCornerDistance([0.5, 0.5], asp);
  const fromCorner = maxCornerDistance([0, 0], asp);
  assert.ok(Math.abs(fromCenter - Math.hypot(asp / 2, 0.5)) < 1e-9);
  assert.ok(Math.abs(fromCorner - Math.hypot(asp, 1)) < 1e-9);
});

test("planExportChunks partitions totalFrames contiguously with exact coverage", () => {
  const chunks = planExportChunks(756, 4);
  assert.equal(chunks.length, 4);
  assert.equal(chunks[0].start, 0);
  assert.equal(chunks[3].end, 756);
  let sum = 0;
  for (let i = 0; i < chunks.length; i++) {
    sum += chunks[i].count;
    if (i > 0) assert.equal(chunks[i].start, chunks[i - 1].end);
  }
  assert.equal(sum, 756);

  // Uneven division distributes remainder evenly across leading chunks
  const uneven = planExportChunks(100, 3);
  assert.deepEqual(uneven.map((c) => c.count), [34, 33, 33]);

  // Short render respects minChunk cap
  assert.equal(planExportChunks(15, 8, 12).length, 1);
  assert.deepEqual(planExportChunks(0, 4), []);
});
