/**
 * Curated visual theme tokens and gfx.post() presets for agent-authored slides.
 */

export const THEMES = {
  editorialDark: {
    bgA: "#0b0e14",
    bgB: "#151b28",
    ink: "#f4f6fa",
    muted: "#9aa4b8",
    accent: "#4d7cff",
    hud: { color: "#9aa4b8", font: "monoMed", alpha: 0.75 },
    post: {
      exposure: 1.05,
      bloom: 0.35,
      threshold: 0.9,
      tone: "agx",
      contrast: 1.04,
      saturation: 1.06,
      vignette: 0.28,
      grain: 0.018,
    },
  },
  swissLight: {
    bgA: "#f4f3ef",
    bgB: "#e6e4dc",
    ink: "#121316",
    muted: "#5f646e",
    accent: "#e51e16",
    hud: { color: "#5f646e", font: "monoMed", alpha: 0.8 },
    post: {
      exposure: 1.0,
      bloom: 0,
      tone: "none",
      contrast: 1.02,
      saturation: 1.0,
      vignette: 0.08,
      grain: 0.012,
    },
  },
  cinemaWarm: {
    bgA: "#16100b",
    bgB: "#2b1d12",
    ink: "#fbf4e8",
    muted: "#c7b199",
    accent: "#ff9b3d",
    hud: { color: "#e5d3be", font: "monoMed", alpha: 0.75 },
    post: {
      exposure: 1.08,
      bloom: 0.45,
      threshold: 0.85,
      tone: "agx",
      contrast: 1.06,
      saturation: 1.08,
      vignette: 0.35,
      grain: 0.024,
      halation: 0.35,
    },
  },
  blueprint: {
    bgA: "#091834",
    bgB: "#102a5c",
    ink: "#eef5ff",
    muted: "#8fb0e8",
    accent: "#3be3c4",
    hud: { color: "#8fb0e8", font: "monoMed", alpha: 0.8 },
    post: {
      exposure: 1.05,
      bloom: 0.4,
      threshold: 0.85,
      tone: "agx",
      contrast: 1.05,
      saturation: 1.05,
      vignette: 0.22,
      grain: 0.015,
    },
  },
};

export function resolveTheme(theme) {
  if (!theme) return THEMES.editorialDark;
  if (typeof theme === "string") return THEMES[theme] || THEMES.editorialDark;
  return { ...THEMES.editorialDark, ...theme };
}
