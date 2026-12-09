/**
 * SuperSlide Bundler & Single-File HTML Packer.
 * Uses esbuild to bundle deck JS + Three.js + SuperSlide engine, and inlines
 * fonts and deck assets into a single zero-dependency offline HTML artifact.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { buildDeckFontSubsets } from "./font-subset.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const ENGINE_FONTS_DIR = path.join(REPO_ROOT, "packages", "superslide", "fonts");
const TEMPLATE_PATH = path.join(__dirname, "template.html");

const MIME_BY_EXT = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export async function loadDeckConfig(deckDir) {
  const absDir = path.resolve(deckDir);
  const cfgPath = path.join(absDir, "deck.config.js");
  if (fs.existsSync(cfgPath)) {
    const mod = await import(pathToFileURL(cfgPath).href + `?t=${Date.now()}`);
    return {
      title: path.basename(absDir),
      entry: "index.js",
      inlineFonts: true,
      ...(mod.default || mod),
    };
  }
  return {
    title: path.basename(absDir),
    entry: "index.js",
    inlineFonts: true,
  };
}

export async function bundleDeckJs(deckDir, { minify = true } = {}) {
  const absDir = path.resolve(deckDir);
  const cfg = await loadDeckConfig(absDir);
  const entryPath = path.join(absDir, cfg.entry || "index.js");
  if (!fs.existsSync(entryPath)) {
    throw new Error(`Deck entry not found: ${entryPath}`);
  }

  const res = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    format: "iife",
    target: ["es2022"],
    minify,
    write: false,
    absWorkingDir: REPO_ROOT,
    logLevel: "silent",
  });

  return {
    code: res.outputFiles[0].text,
    config: cfg,
  };
}

function collectDataUris(dirs, allowedExts) {
  const map = {};
  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      const ext = path.extname(file).toLowerCase();
      if (!allowedExts.has(ext)) continue;
      const full = path.join(dir, file);
      if (!fs.statSync(full).isFile()) continue;
      const mime = MIME_BY_EXT[ext] || "application/octet-stream";
      const b64 = fs.readFileSync(full).toString("base64");
      map[file] = `data:${mime};base64,${b64}`;
    }
  }
  return map;
}

export function renderDevHtml(title) {
  const tpl = fs.readFileSync(TEMPLATE_PATH, "utf8");
  return tpl
    .replace("{{TITLE}}", () => escapeHtml(title))
    .replace("{{INLINE_DATA}}", () => "")
    .replace("{{SCRIPT_TAG}}", () => '<script src="/bundle.js"></script>');
}

export async function buildSingleFileHtml(deckDir, { outPath = null, minify = true } = {}) {
  const absDir = path.resolve(deckDir);
  const { code, config } = await bundleDeckJs(absDir, { minify });

  const fontExts = new Set([".woff2", ".woff", ".ttf", ".otf"]);
  const assetExts = new Set([".jpg", ".jpeg", ".png", ".webp", ".svg"]);

  const fontDirs = config.inlineFonts !== false ? [ENGINE_FONTS_DIR, path.join(absDir, "fonts")] : [];
  const fontsMap = collectDataUris(fontDirs, fontExts);
  const subset = await buildDeckFontSubsets(absDir, config.fontSubsets || []);
  for (const w of subset.warnings) console.warn(w);
  Object.assign(fontsMap, subset.dataUris);
  const assetsMap = collectDataUris([path.join(absDir, "assets")], assetExts);

  const extraFacesScript = subset.faces.length
    ? `window.__FONT_FACES=${JSON.stringify(subset.faces)};`
    : "";
  const inlineScript = `<script>window.__FONTS=${JSON.stringify(fontsMap)};${extraFacesScript}window.__ASSETS=${JSON.stringify(assetsMap)};</script>`;
  // Escape closing script tags defensively inside bundled JS
  const safeCode = code.replace(/<\/script>/gi, "<\\/script>");

  const tpl = fs.readFileSync(TEMPLATE_PATH, "utf8");
  const html = tpl
    .replace("{{TITLE}}", () => escapeHtml(config.title || path.basename(absDir)))
    .replace("{{INLINE_DATA}}", () => inlineScript)
    .replace("{{SCRIPT_TAG}}", () => `<script>${safeCode}</script>`);

  const target =
    outPath || path.join(REPO_ROOT, "dist", `${path.basename(absDir)}.html`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html, "utf8");

  return {
    outPath: target,
    bytes: Buffer.byteLength(html, "utf8"),
    fontsCount: Object.keys(fontsMap).length,
    subsetFonts: subset.results,
    subsetWarnings: subset.warnings,
    assetsCount: Object.keys(assetsMap).length,
    config,
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
