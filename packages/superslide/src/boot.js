/**
 * Standard deck mount entrypoint (mountDeck):
 * - Detects ?headless and ?quick query flags
 * - Shows loading bar while running GPU shader warmAll()
 * - Parses URL #scene-beat deep-link
 * - Exposes window.__deck and window.ready = true for headless tooling
 */

import { createDeck } from "./deck.js";
import { attachPresenterUI } from "./ui.js";
import { BUILTIN_TRANSITIONS } from "./transitions/index.js";

export async function mountDeck({
  scenes,
  transitions = {},
  makeAudio = null,
  fonts = null,
  hud = true,
  canvasId = "stage",
  loadingText = "Opening presentation",
  headless = new URLSearchParams(location.search).has("headless"),
  baseWidth = 1920,
  baseHeight = 1080,
} = {}) {
  const qs = new URLSearchParams(location.search);
  const canvas = document.getElementById(canvasId);
  let deck;

  try {
    deck = await createDeck({
      canvas,
      scenes,
      transitions: { ...BUILTIN_TRANSITIONS, ...transitions },
      headless,
      qs,
      makeAudio,
      fonts,
      hud,
      baseWidth,
      baseHeight,
    });
  } catch (err) {
    console.error(err);
    const ui = document.getElementById("ui");
    if (ui) {
      const el = document.createElement("div");
      el.className = "help";
      el.textContent =
        "This presentation requires WebGL 2. Open it in a modern Chrome, Edge, Safari, or Firefox browser.";
      ui.append(el);
    }
    return null;
  }

  window.__deck = deck;

  if (!headless && !qs.has("quick")) {
    const ui = document.getElementById("ui");
    const loader = document.createElement("div");
    loader.className = "load";
    loader.innerHTML = `<p>${loadingText}</p><div><i></i></div>`;
    if (ui) ui.append(loader);
    const bar = loader.querySelector("i");
    await new Promise((r) => requestAnimationFrame(r));
    await deck.warmAll((p) => {
      if (bar) bar.style.width = Math.round(p * 100) + "%";
    });
    loader.remove();
  }

  const m = /^#([a-zA-Z0-9_-]+)(?:-(\d+))?$/.exec(location.hash || "");
  const startId = m && scenes.some((s) => s.id === m[1]) ? m[1] : scenes[0].id;
  const startBeat = m && m[2] ? Math.max(0, +m[2] - 1) : 0;

  await deck.start(startId, startBeat);
  if (!headless) attachPresenterUI(deck, scenes);
  window.ready = true;
  return deck;
}
