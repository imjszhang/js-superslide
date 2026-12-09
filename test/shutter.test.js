import test from "node:test";
import assert from "node:assert/strict";
import { planShutterSteps } from "../packages/superslide/src/motion.js";

test("planShutterSteps returns single frame step when shutter is disabled", () => {
  const dt = 1 / 30;
  const p0 = planShutterSteps(dt, { shutter: 0, samples: 6 });
  assert.equal(p0.samples, 1);
  assert.equal(p0.gap, 0);
  assert.equal(p0.scale, 1);
  assert.deepEqual(p0.subSteps, [dt]);

  const p1 = planShutterSteps(dt, { shutter: 0.5, samples: 1 });
  assert.equal(p1.samples, 1);
  assert.deepEqual(p1.subSteps, [dt]);
});

test("planShutterSteps conserves total frame dt across subSteps and closed gap", () => {
  for (const [dt, shutter, samples] of [
    [1 / 30, 0.5, 6],
    [1 / 30, 0.5, 8],
    [1 / 60, 1.0, 5],
    [1 / 24, 0.25, 4],
  ]) {
    const plan = planShutterSteps(dt, { shutter, samples });
    assert.equal(plan.samples, samples);
    assert.equal(plan.subSteps.length, samples);
    assert.ok(Math.abs(plan.scale - 1 / samples) < 1e-12);
    const openSum = plan.subSteps.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(openSum - dt * shutter) < 1e-12, `openSum=${openSum}`);
    assert.ok(Math.abs(openSum + plan.gap - dt) < 1e-12, `total=${openSum + plan.gap}`);
  }
});

test("planShutterSteps clamps out-of-range shutter and samples cleanly", () => {
  const neg = planShutterSteps(1 / 30, { shutter: -0.5, samples: 6 });
  assert.equal(neg.samples, 1);

  const over = planShutterSteps(1 / 30, { shutter: 2.0, samples: 4 });
  assert.equal(over.shutter, 1);
  assert.equal(over.gap, 0);
  assert.equal(over.samples, 4);

  const zeroSamples = planShutterSteps(1 / 30, { shutter: 0.5, samples: 0 });
  assert.equal(zeroSamples.samples, 1);
});

test("linear-light averaging preserves constant brightness and matches sRGB gamma curve", () => {
  const toLin = (c) => (c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const toSrgb = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const plan = planShutterSteps(1 / 30, { shutter: 0.5, samples: 6 });

  for (const c of [0, 0.18, 0.5, 0.85, 1]) {
    const sumLin = plan.subSteps.reduce((acc) => acc + toLin(c), 0);
    const out = toSrgb(sumLin * plan.scale);
    assert.ok(Math.abs(out - c) < 1e-6, `c=${c} out=${out}`);
  }

  // Half black + half white averages brighter (~0.735) in linear light than naive sRGB (0.5)
  const halfMix = toSrgb((3 * toLin(0) + 3 * toLin(1)) * plan.scale);
  assert.ok(halfMix > 0.72 && halfMix < 0.75, `expected ~0.735, got ${halfMix}`);
});
