import test from "node:test";
import assert from "node:assert/strict";
import {
  spring,
  springVel,
  springSettle,
  ring,
  chase,
  cameraShake,
  handFloat,
  cameraTrack,
} from "../packages/superslide/src/motion.js";

test("spring covers underdamped, critical, and overdamped regimes accurately", () => {
  assert.equal(spring(0), 0);
  assert.equal(spring(-0.2), 0);

  // Underdamped overshoots 1.0
  let peakUnder = 0;
  for (let t = 0; t <= 1.0; t += 0.005) {
    peakUnder = Math.max(peakUnder, spring(t, 0.5, 20));
  }
  assert.ok(peakUnder > 1.08, `expected underdamped overshoot > 1.08, got ${peakUnder}`);

  // Critical and overdamped never overshoot 1.0
  for (const zeta of [1.0, 1.4]) {
    let prev = 0;
    for (let t = 0.01; t <= 2.0; t += 0.02) {
      const val = spring(t, zeta, 18);
      assert.ok(val >= prev - 1e-12, `expected monotonic for zeta=${zeta} at t=${t}`);
      assert.ok(val <= 1 + 1e-12, `expected no overshoot for zeta=${zeta}, got ${val}`);
      prev = val;
    }
  }

  // springSettle bounds residual error within eps
  for (const zeta of [0.55, 1.0, 1.35]) {
    const eps = 0.01;
    const ts = springSettle(zeta, 20, eps);
    assert.ok(ts > 0.05 && ts < 5);
    for (let t = ts + 0.005; t <= ts + 1.0; t += 0.02) {
      assert.ok(Math.abs(1 - spring(t, zeta, 20)) <= eps + 1e-4);
    }
  }
});

test("springVel matches central finite difference within 1e-4 relative error", () => {
  const h = 1e-5;
  for (const zeta of [0.55, 1.0, 1.35]) {
    for (const t of [0.02, 0.08, 0.2, 0.45]) {
      const ana = springVel(t, zeta, 18);
      const num = (spring(t + h, zeta, 18) - spring(t - h, zeta, 18)) / (2 * h);
      const relErr = Math.abs(ana - num) / Math.max(1e-3, Math.abs(num));
      assert.ok(
        relErr < 1e-4,
        `zeta=${zeta} t=${t}: analytical=${ana} numeric=${num} relErr=${relErr}`
      );
    }
  }
  assert.equal(springVel(0), 0);
});

test("ring and chase are deterministic and converge cleanly", () => {
  assert.equal(ring(0), 0);
  assert.equal(ring(-1), 0);
  assert.ok(Math.abs(ring(2.0, 8, 24)) < 1e-5);

  const scalarKeys = [
    [0, 100],
    [1.0, 300],
    [2.0, 200],
  ];
  assert.equal(chase(0, scalarKeys), 100);
  assert.equal(chase(1.25, scalarKeys), chase(1.25, scalarKeys));
  assert.ok(Math.abs(chase(6.0, scalarKeys) - 200) < 0.01);

  const boxKeys = [
    { t: 0, v: [10, 20, 100, 50] },
    { t: 1, v: [400, 300, 200, 80] },
  ];
  assert.deepEqual(chase(-0.5, boxKeys), [10, 20, 100, 50]);
  const settled = chase(6.0, boxKeys);
  assert.ok(Math.abs(settled[0] - 400) < 0.01);
  assert.ok(Math.abs(settled[1] - 300) < 0.01);
  assert.ok(Math.abs(settled[2] - 200) < 0.01);
  assert.ok(Math.abs(settled[3] - 80) < 0.01);
});

test("cameraShake, handFloat, and cameraTrack behave deterministically", () => {
  assert.deepEqual(cameraShake(1.0, 1.0), { x: 0, y: 0, rot: 0 });
  assert.deepEqual(cameraShake(0.5, 1.0), { x: 0, y: 0, rot: 0 });
  const sh1 = cameraShake(1.05, 1.0, { seed: 7 });
  const sh2 = cameraShake(1.05, 1.0, { seed: 7 });
  assert.deepEqual(sh1, sh2);
  assert.ok(Math.abs(sh1.x) > 0.1);
  const shDecayed = cameraShake(3.5, 1.0, { seed: 7, decay: 9 });
  assert.ok(Math.abs(shDecayed.x) < 1e-4);

  assert.deepEqual(handFloat(2.5, { weight: 0 }), { x: 0, y: 0, rot: 0 });
  const hf = handFloat(2.5, { weight: 1, seed: 3 });
  assert.deepEqual(hf, handFloat(2.5, { weight: 1, seed: 3 }));
  assert.ok(Math.abs(hf.x) > 0 || Math.abs(hf.y) > 0);

  const track = [
    { t: 0, x: 0, y: 0, z: 5 },
    { t: 2, x: 10, y: 4, z: 3, lead: 0.5 },
  ];
  assert.deepEqual(cameraTrack(-1, track), { x: 0, y: 0, z: 5, zoom: 1, rot: 0 });
  // Lead = 0.5 means transition starts at t = 1.5, so at t = 1.4 it is still at start key
  assert.deepEqual(cameraTrack(1.4, track), { x: 0, y: 0, z: 5, zoom: 1, rot: 0 });
  const mid = cameraTrack(1.75, track);
  assert.ok(mid.x > 4 && mid.x < 6);
  assert.deepEqual(cameraTrack(5, track), { x: 10, y: 4, z: 3, zoom: 1, rot: 0 });
});
