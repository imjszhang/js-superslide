import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveSurfacePalette,
  formatMetricValue,
  computeGridRects,
  computeTimelineRects,
  createMetricScene,
  createTimelineScene,
  createGridScene,
  createSpotlightScene,
  createSplitScene,
} from "../packages/superslide/src/recipes/index.js";

test("formatMetricValue handles integers, decimals, custom range, and strings", () => {
  assert.equal(formatMetricValue({ value: 1200, suffix: "+" }, 0), "0+");
  assert.equal(formatMetricValue({ value: 1200, suffix: "+" }, 1), "1,200+");
  assert.equal(formatMetricValue({ value: 1.26, decimals: 2, suffix: " MB" }, 0.5), "0.63 MB");
  assert.equal(formatMetricValue({ value: 100, from: 20, prefix: "$", decimals: 0 }, 0.5), "$60");
  assert.equal(formatMetricValue({ value: "Zero" }, 0.4), "Zero");
});

test("computeGridRects produces non-overlapping safe rects for 2..6 items", () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const rects = computeGridRects(n);
    assert.equal(rects.length, n);
    for (const r of rects) {
      assert.ok(r.x >= 100 && r.x + r.w <= 1820, `x bounds for n=${n}`);
      assert.ok(r.y >= 240 && r.y + r.h <= 960, `y bounds for n=${n}`);
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
        const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlapX && overlapY, false, `overlap detected for n=${n}`);
      }
    }
  }
});

test("computeTimelineRects positions milestone cards cleanly below spine nodes", () => {
  const rects = computeTimelineRects(4);
  assert.equal(rects.length, 4);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    assert.ok(r.nodeY < r.y);
    assert.ok(Math.abs(r.nodeX - (r.x + r.w * 0.5)) < 1e-6);
    if (i > 0) assert.ok(r.x > rects[i - 1].x + rects[i - 1].w);
  }
});

test("deriveSurfacePalette differentiates light and dark themes cleanly", () => {
  const light = deriveSurfacePalette("swissLight");
  const dark = deriveSurfacePalette("editorialDark");
  assert.equal(light.isLight, true);
  assert.equal(light.cardBg, "#ffffff");
  assert.equal(dark.isLight, false);
  assert.notEqual(dark.cardBg, dark.theme.bgA);
});

test("presentation recipe factories emit valid interactive scene descriptors", () => {
  const metric = createMetricScene({ id: "m", metrics: [{ value: 99, label: "Score" }] });
  const timeline = createTimelineScene({
    id: "t",
    steps: [
      { title: "One", body: "A" },
      { title: "Two", body: "B" },
    ],
  });
  const grid = createGridScene({
    id: "g",
    cards: [{ title: "A" }, { title: "B" }, { title: "C" }],
  });
  const spot = createSpotlightScene({
    id: "s",
    code: "const a = 1;\nconst b = 2;",
    callouts: [
      { title: "First", lines: [1, 1] },
      { title: "Second", lines: [2, 2] },
    ],
  });

  for (const sc of [metric, timeline, grid, spot]) {
    assert.ok(typeof sc.id === "string" && sc.id.length > 0);
    assert.ok(Array.isArray(sc.beats) && sc.beats.length >= 2);
    assert.equal(typeof sc.create, "function");
  }
  assert.equal(timeline.beats.length, 2);
  assert.equal(spot.beats.length, 2);

  const split = createSplitScene({ id: "sp" });
  assert.equal(split.enterWith, "morph-rect");
});
