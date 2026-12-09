/**
 * Build-time character extraction and font subsetting pipeline (designed for compact offline CJK decks).
 * - Scans deck `.js` source strings/templates to collect every unique rendered glyph cleanly.
 * - Subsets `.ttf` / `.otf` / `.woff` / `.woff2` using the first available backend:
 *   1. `subset-font` npm package (HarfBuzz WASM, cross-platform)
 *   2. `hb-subset` binary (HarfBuzz CLI)
 *   3. `pyftsubset` binary (Python fontTools)
 * - Caches outputs inside `<deckDir>/.superslide-cache/fonts/` keyed by file stat + glyph hash.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ASCII_PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

const SKIP_DIRS = new Set(["node_modules", ".git", ".superslide-verify", ".superslide-cache", "dist"]);

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (entry.isFile() && /\.(?:m?js|jsx|ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Scan string literals (single/double quoted and raw template text) across a deck directory
 * and return a sorted string of unique Unicode characters.
 */
export function extractCharsFromSource(source, { cjkOnly = false } = {}) {
  const chars = new Set();
  const strRe = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/g;
  let m;
  while ((m = strRe.exec(source)) !== null) {
    let raw = m[0].slice(1, -1);
    raw = raw.replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
    raw = raw.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    raw = raw.replace(/\\[nrt]/g, " ");
    for (const ch of raw) {
      const cp = ch.codePointAt(0);
      if (cp < 32) continue;
      if (cjkOnly && !isCjkOrPunct(cp)) continue;
      chars.add(ch);
    }
  }
  return [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join("");
}

function isCjkOrPunct(cp) {
  return (
    (cp >= 0x2e80 && cp <= 0x2fff) ||
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xff00 && cp <= 0xffef) ||
    cp === 0x00b7 ||
    cp === 0x00d7 ||
    cp === 0x2014 ||
    cp === 0x2018 ||
    cp === 0x2019 ||
    cp === 0x201c ||
    cp === 0x201d ||
    cp === 0x2026 ||
    cp === 0x2212
  );
}

export function extractDeckCharacters(deckDir, { extraText = "", includeAscii = true, cjkOnly = false } = {}) {
  const files = walkJsFiles(path.resolve(deckDir));
  const merged = new Set();
  if (includeAscii && !cjkOnly) {
    for (const ch of ASCII_PRINTABLE) merged.add(ch);
  }
  for (const ch of String(extraText || "")) {
    if (ch.codePointAt(0) >= 32) merged.add(ch);
  }
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    for (const ch of extractCharsFromSource(src, { cjkOnly })) {
      merged.add(ch);
    }
  }
  return [...merged].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join("");
}

function hasBinary(cmd) {
  try {
    execFileSync("which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export async function detectSubsetBackend() {
  try {
    const mod = await import("subset-font");
    if (typeof (mod.default || mod) === "function") return { name: "subset-font", fn: mod.default || mod };
  } catch {}
  if (hasBinary("hb-subset")) return { name: "hb-subset" };
  if (hasBinary("pyftsubset")) return { name: "pyftsubset" };
  return null;
}

export async function subsetFontFile(srcPath, text, outPath, { format = "woff2", faceIndex = 0 } = {}) {
  const absSrc = path.resolve(srcPath);
  if (!fs.existsSync(absSrc)) {
    return { ok: false, reason: `Source font not found: ${absSrc}` };
  }
  const backend = await detectSubsetBackend();
  if (!backend) {
    return {
      ok: false,
      reason: "No font subsetter installed (install `npm i -D subset-font`, `hb-subset`, or Python `fonttools[woff]`).",
    };
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const uniqueText = [...new Set([...String(text || "")])].join("");
  const targetFormat = format === "truetype" || format === "ttf" ? "truetype" : "woff2";

  if (backend.name === "subset-font") {
    const inputBuf = fs.readFileSync(absSrc);
    const outBuf = await backend.fn(inputBuf, uniqueText, {
      targetFormat,
      preserveNameIds: [1, 2, 4, 6],
    });
    fs.writeFileSync(outPath, outBuf);
    return { ok: true, backend: "subset-font", bytes: outBuf.length, glyphs: [...uniqueText].length, outPath };
  }

  const unicodes = [...uniqueText].map((ch) => "U+" + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).join(",");
  if (backend.name === "hb-subset") {
    const args = [absSrc, `--output-file=${outPath}`, `--unicodes=${unicodes}`, `--face-index=${faceIndex}`];
    if (targetFormat === "woff2") args.push("--flavor=woff2");
    execFileSync("hb-subset", args, { stdio: "pipe" });
    return { ok: true, backend: "hb-subset", bytes: fs.statSync(outPath).size, glyphs: [...uniqueText].length, outPath };
  }

  const pyArgs = [absSrc, `--output-file=${outPath}`, `--unicodes=${unicodes}`, "--layout-features=*"];
  if (targetFormat === "woff2") pyArgs.push("--flavor=woff2");
  if (/\.ttc$/i.test(absSrc)) pyArgs.push(`--font-number=${faceIndex}`);
  execFileSync("pyftsubset", pyArgs, { stdio: "pipe" });
  return { ok: true, backend: "pyftsubset", bytes: fs.statSync(outPath).size, glyphs: [...uniqueText].length, outPath };
}

/**
 * Materialize `config.fontSubsets` entries for a deck into `.superslide-cache/fonts/` (or `<deckDir>/fonts/`
 * when `writeToDeckFonts: true`). Returns `{ dataUris, faces, results, warnings }`.
 */
export async function buildDeckFontSubsets(deckDir, fontSubsets = [], { writeToDeckFonts = false } = {}) {
  const dataUris = {};
  const faces = [];
  const results = [];
  const warnings = [];
  if (!Array.isArray(fontSubsets) || fontSubsets.length === 0) {
    return { dataUris, faces, results, warnings };
  }

  const absDeck = path.resolve(deckDir);
  const outRoot = writeToDeckFonts
    ? path.join(absDeck, "fonts")
    : path.join(absDeck, ".superslide-cache", "fonts");

  for (const spec of fontSubsets) {
    if (!spec?.src || !spec?.family) continue;
    const absSrc = path.isAbsolute(spec.src) ? spec.src : path.resolve(absDeck, spec.src);
    const ext = spec.format === "ttf" || spec.format === "truetype" ? ".ttf" : ".woff2";
    const file = spec.file || `${spec.family.replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase()}-${spec.weight || "400"}${ext}`;
    const text =
      typeof spec.text === "string"
        ? spec.text
        : extractDeckCharacters(absDeck, {
            extraText: spec.extraText || "",
            includeAscii: spec.includeAscii ?? false,
            cjkOnly: spec.cjkOnly ?? true,
          });
    if (!text.length) continue;

    if (!fs.existsSync(absSrc)) {
      warnings.push(`[font-subset] Skipping "${spec.family}": source not found (${absSrc}).`);
      continue;
    }

    const st = fs.statSync(absSrc);
    const sig = crypto
      .createHash("sha256")
      .update(`${absSrc}|${st.size}|${st.mtimeMs}|${spec.faceIndex || 0}|${ext}|${text}`)
      .digest("hex")
      .slice(0, 12);
    const outPath = path.join(outRoot, file);
    const stampPath = `${outPath}.sha`;
    let cached = false;
    let info = null;
    if (fs.existsSync(outPath) && fs.existsSync(stampPath) && fs.readFileSync(stampPath, "utf8").trim() === sig) {
      cached = true;
      info = { ok: true, backend: "cache", bytes: fs.statSync(outPath).size, glyphs: [...text].length, outPath };
    } else {
      info = await subsetFontFile(absSrc, text, outPath, {
        format: ext === ".ttf" ? "truetype" : "woff2",
        faceIndex: spec.faceIndex || 0,
      });
      if (info.ok) fs.writeFileSync(stampPath, sig, "utf8");
    }

    if (!info.ok) {
      warnings.push(`[font-subset] "${spec.family}" skipped: ${info.reason}`);
      continue;
    }

    const mime = ext === ".ttf" ? "font/ttf" : "font/woff2";
    dataUris[file] = `data:${mime};base64,${fs.readFileSync(outPath).toString("base64")}`;
    const desc = {};
    if (spec.weight != null) desc.weight = String(spec.weight);
    if (spec.style) desc.style = String(spec.style);
    faces.push([spec.family, file, desc]);
    results.push({ family: spec.family, file, cached, ...info });
  }

  return { dataUris, faces, results, warnings };
}
