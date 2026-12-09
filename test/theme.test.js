import test from "node:test";
import assert from "node:assert/strict";
import {
  THEMES,
  resolveTheme,
} from "../packages/superslide/src/recipes/themes.js";
import {
  contrastRatio,
  ensureContrast,
  extractPaletteFromRgb,
  buildThemeFromRgb,
} from "../cli/theme.js";

function makeSyntheticRgb(blocks) {
  const bytes = [];
  for (const [r, g, b, count] of blocks) {
    for (let i = 0; i < count; i++) bytes.push(r, g, b);
  }
  return Uint8Array.from(bytes);
}

test("THEMES includes new curated cinema presets (paper, ember, dusk)", () => {
  for (const name of ["editorialDark", "swissLight", "cinemaWarm", "blueprint", "paper", "ember", "dusk"]) {
    const th = resolveTheme(name);
    assert.ok(th.bgA && th.bgB && th.ink && th.muted && th.accent, `incomplete theme ${name}`);
    assert.ok(th.hud && th.post);
  }
});

test("extractPaletteFromRgb is deterministic and orders dominant cluster first", () => {
  const rgb = makeSyntheticRgb([
    [12, 18, 36, 600],
    [255, 110, 40, 200],
    [240, 244, 250, 100],
  ]);
  const p1 = extractPaletteFromRgb(rgb, { k: 3 });
  const p2 = extractPaletteFromRgb(rgb, { k: 3 });
  assert.deepEqual(p1, p2);
  assert.equal(p1.length, 3);
  assert.equal(p1[0].hex, "#0c1224");
  assert.ok(p1[0].weight > 0.6);
});

test("buildThemeFromRgb detects dark and light images and satisfies WCAG contrast", () => {
  const darkImg = makeSyntheticRgb([
    [14, 20, 38, 700],
    [32, 46, 82, 200],
    [255, 96, 48, 100],
  ]);
  const darkRes = buildThemeFromRgb(darkImg, { mode: "auto", name: "brandDark" });
  assert.equal(darkRes.mode, "dark");
  assert.ok(darkRes.contrast.ink >= 7.0, `ink contrast ${darkRes.contrast.ink}`);
  assert.ok(darkRes.contrast.muted >= 4.5, `muted contrast ${darkRes.contrast.muted}`);
  assert.ok(darkRes.contrast.accent >= 3.8, `accent contrast ${darkRes.contrast.accent}`);
  assert.equal(darkRes.theme.post.tone, "agx");

  const lightImg = makeSyntheticRgb([
    [245, 241, 232, 750],
    [224, 216, 202, 150],
    [34, 112, 224, 100],
  ]);
  const lightRes = buildThemeFromRgb(lightImg, { mode: "auto", name: "brandLight" });
  assert.equal(lightRes.mode, "light");
  assert.ok(lightRes.contrast.ink >= 7.0, `ink contrast ${lightRes.contrast.ink}`);
  assert.ok(lightRes.contrast.muted >= 4.5, `muted contrast ${lightRes.contrast.muted}`);
  assert.ok(lightRes.contrast.accent >= 3.8, `accent contrast ${lightRes.contrast.accent}`);
  assert.equal(lightRes.theme.post.tone, "none");

  // Handles solid monochrome image without crashing
  const mono = makeSyntheticRgb([[128, 128, 128, 256]]);
  const monoRes = buildThemeFromRgb(mono, { mode: "dark" });
  assert.ok(monoRes.contrast.ink >= 7.0);
  assert.ok(contrastRatio(ensureContrast([90, 90, 90], [20, 20, 20], 4.5, true), [20, 20, 20]) >= 4.5);
});
