/**
 * Configurable font registry & loader with built-in open-source Latin faces
 * and automatic CJK system fallback chains.
 */

const CJK_SANS =
  '"DeckCJK", "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const CJK_SERIF =
  '"DeckCJKSerif", "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", Georgia, serif';
const CJK_MONO =
  '"DeckCJK", "Source Han Sans SC", "PingFang SC", "Noto Sans Mono CJK SC", monospace';

export const DEFAULT_FONT_PRESETS = {
  display: { family: "Unb", weight: 300, fallback: CJK_SANS },
  displayBold: { family: "Unb", weight: 800, fallback: CJK_SANS },
  text: { family: "Geist", weight: 400, fallback: CJK_SANS },
  textMed: { family: "Geist", weight: 500, fallback: CJK_SANS },
  textBold: { family: "Geist", weight: 650, fallback: CJK_SANS },
  mono: { family: "GeistMono", weight: 400, fallback: CJK_MONO },
  monoMed: { family: "GeistMono", weight: 500, fallback: CJK_MONO },
  arial: {
    family: `Arial, Arimo, "Liberation Sans", Helvetica, ${CJK_SANS}`,
    weight: 400,
    raw: true,
  },
  arialBold: {
    family: `Arial, Arimo, "Liberation Sans", Helvetica, ${CJK_SANS}`,
    weight: 700,
    raw: true,
  },
  anton: { family: "Anton", weight: 400, fallback: CJK_SANS },
  serif: { family: "Newsreader", weight: 400, fallback: CJK_SERIF },
  serifIt: {
    family: "Newsreader",
    weight: 400,
    style: "italic",
    fallback: CJK_SERIF,
  },
  jb: { family: "JBMono", weight: 700, fallback: CJK_MONO },
  pixel: { family: "Pixel", weight: 400, fallback: CJK_MONO },
  cjk: { family: CJK_SANS, weight: 400, raw: true },
  cjkMed: { family: CJK_SANS, weight: 500, raw: true },
  cjkBold: { family: CJK_SANS, weight: 700, raw: true },
  cjkDisplay: { family: CJK_SANS, weight: 800, raw: true },
  cjkSerif: { family: CJK_SERIF, weight: 400, raw: true },
  cjkSerifBold: { family: CJK_SERIF, weight: 700, raw: true },
};

export const DEFAULT_FONT_FACES = [
  ["Unb", "unb300.woff", { weight: "300" }],
  ["Unb", "unb800.woff", { weight: "800" }],
  ["Anton", "anton.woff", {}],
  ["JBMono", "jbmono700.woff", { weight: "700" }],
  ["Pixel", "pixel.woff", {}],
  ["Newsreader", "Newsreader-roman.woff2", { weight: "200 800" }],
  [
    "Newsreader",
    "Newsreader-italic.woff2",
    { weight: "200 800", style: "italic" },
  ],
  ["Geist", "geist-latin.woff2", { weight: "100 900" }],
  ["GeistMono", "GeistMono-latin.woff2", { weight: "100 900" }],
];

export function createFontRegistry(customPresets = {}) {
  return { ...DEFAULT_FONT_PRESETS, ...customPresets };
}

export function fontCss(font, size, presets = DEFAULT_FONT_PRESETS) {
  const spec = typeof font === "string" ? presets[font] || presets.text : font;
  const style = spec.style || "normal";
  const weight = spec.weight ?? 400;
  const family = spec.raw
    ? spec.family
    : `"${spec.family}", ${spec.fallback || CJK_SANS}`;
  return `${style} ${weight} ${size}px ${family}`;
}

export async function loadFonts({
  baseUrl = "fonts/",
  faces = DEFAULT_FONT_FACES,
} = {}) {
  const inlined = (typeof window !== "undefined" && window.__FONTS) || {};
  const extraFaces = (typeof window !== "undefined" && Array.isArray(window.__FONT_FACES) && window.__FONT_FACES) || [];
  const allFaces = [...faces, ...extraFaces];
  const resolveUrl = (file) => inlined[file] || baseUrl + file;

  await Promise.all(
    allFaces.map(async ([family, file, desc = {}]) => {
      try {
        const ff = new FontFace(family, `url(${resolveUrl(file)})`, desc);
        await ff.load();
        document.fonts.add(ff);
      } catch (err) {
        console.warn("[superslide] font load skipped:", file, err?.message);
      }
    })
  );
}
