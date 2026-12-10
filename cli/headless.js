/**
 * Zero-dependency Headless Chrome CDP driver (uses Node 24 built-in WebSocket + local Chrome).
 * Powers:
 * - `capture`: renders thumb-<sceneId>.jpg for slide overview grid
 * - `verify`: agent self-check loop — seeks every slide & transition, captures PNGs,
 *   collects JS/WebGL/Shader console errors, and measures per-scene GPU ms/frame.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { startDevServer } from "./dev-server.js";
import {
  analyzeDeckRhythm,
  analyzeSceneCraft,
  analyzeBoundaryContinuity,
} from "./oracle.js";
import {
  analyzeDeckNarrative,
  extractStaticDeckScript,
  renderScriptSheetMarkdown,
} from "./script-sheet.js";

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    "Could not find Chrome/Chromium binary. Set CHROME_PATH environment variable."
  );
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else p.resolve(msg.result);
        }
      } else if (msg.method) {
        const arr = this.listeners.get(msg.method);
        if (arr) arr.forEach((fn) => fn(msg.params));
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    const arr = this.listeners.get(method) || [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        "Evaluation error";
      throw new Error(desc);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

export async function launchHeadlessChrome({ width = 1280, height = 720, gpu = false } = {}) {
  const chromeBin = findChromeBinary();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "superslide-chrome-"));

  const glArgs = gpu
    ? process.platform === "darwin"
      ? ["--use-gl=angle", "--use-angle=metal", "--enable-gpu"]
      : ["--use-gl=angle", "--enable-gpu"]
    : ["--use-gl=angle", "--enable-unsafe-swiftshader"];

  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    `--window-size=${width},${height}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    ...glArgs,
    "about:blank",
  ];

  const proc = spawn(chromeBin, args, { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Chrome startup timed out. stderr:\n${stderr}`));
    }, 15000);

    const onData = (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}). stderr:\n${stderr}`));
    });
  });

  // Discover page target via HTTP JSON endpoint
  const urlObj = new URL(wsBrowserUrl);
  const targetsRes = await fetch(`http://${urlObj.host}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === "page") || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error("No page target found in Chrome DevTools");
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  const cdp = new CDPClient(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  return {
    cdp,
    async close() {
      cdp.close();
      proc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 200));
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {}
    },
  };
}

export async function openDeckInHeadless(cdp, url) {
  const errors = [];
  const warnings = [];

  cdp.on("Runtime.exceptionThrown", (params) => {
    const desc =
      params.exceptionDetails?.exception?.description ||
      params.exceptionDetails?.text ||
      "Uncaught exception";
    errors.push(desc);
  });

  cdp.on("Runtime.consoleAPICalled", (params) => {
    const text = (params.args || [])
      .map((a) => a.value ?? a.description ?? "")
      .join(" ");
    if (params.type === "error") errors.push(text);
    else if (params.type === "warning" && /shader|webgl|three|error/i.test(text)) {
      warnings.push(text);
    }
  });

  await cdp.send("Page.navigate", { url });

  // Wait for window.ready === true
  const start = Date.now();
  while (Date.now() - start < 30000) {
    const ready = await cdp.eval("Boolean(window.ready && window.__deck)");
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const ok = await cdp.eval("Boolean(window.ready && window.__deck)");
  if (!ok) {
    throw new Error(`Deck failed to initialize within 30s. Errors: ${errors.join(" | ")}`);
  }

  return { errors, warnings };
}

async function captureScreenshot(cdp, outFile, { format = "png", quality = 86 } = {}) {
  const params = format === "jpeg" ? { format: "jpeg", quality } : { format: "png" };
  const { data } = await cdp.send("Page.captureScreenshot", params);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, Buffer.from(data, "base64"));
}

function saveDataUrlPng(outFile, dataUrl) {
  if (!dataUrl || !dataUrl.includes(",")) return;
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  fs.writeFileSync(outFile, Buffer.from(base64, "base64"));
}

function beatHoldSec(beat, pad = 0.25) {
  return Number(((beat.delay || 0) + (beat.dur || 0) + pad).toFixed(3));
}

function beatFracSec(beat, frac) {
  return Number(((beat.delay || 0) + (beat.dur || 0) * frac).toFixed(3));
}

export function buildSceneCheckpoints(sc) {
  const beats = sc.beats || [{ dur: 2, delay: 0, hold: 2 }];
  const n = beats.length;
  const b0 = beats[0];
  const lastIdx = n - 1;
  const bLast = beats[lastIdx];

  if (n === 1) {
    return [0.15, 0.35, 0.55, 0.75, 0.95]
      .map((f) => ({ beat: 0, sec: beatFracSec(b0, f), label: `B0 ${(f * 100).toFixed(0)}%` }))
      .concat([{ beat: 0, sec: beatHoldSec(b0, 0.35), label: "B0 HOLD", isHold: true }]);
  }

  if (n === 2) {
    return [
      { beat: 0, sec: beatFracSec(b0, 0.15), label: "B0 15%" },
      { beat: 0, sec: beatFracSec(b0, 0.55), label: "B0 55%" },
      { beat: 0, sec: beatHoldSec(b0, 0.25), label: "B0 HOLD", isHold: true },
      { beat: 1, sec: beatFracSec(bLast, 0.25), label: "B1 25%" },
      { beat: 1, sec: beatFracSec(bLast, 0.65), label: "B1 65%" },
      { beat: 1, sec: beatHoldSec(bLast, 0.35), label: "B1 HOLD", isHold: true },
    ];
  }

  if (n === 3) {
    return [
      { beat: 0, sec: beatFracSec(b0, 0.25), label: "B0 25%" },
      { beat: 0, sec: beatHoldSec(b0, 0.2), label: "B0 HOLD", isHold: true },
      { beat: 1, sec: beatFracSec(beats[1], 0.45), label: "B1 45%" },
      { beat: 1, sec: beatHoldSec(beats[1], 0.2), label: "B1 HOLD", isHold: true },
      { beat: 2, sec: beatFracSec(bLast, 0.45), label: "B2 45%" },
      { beat: 2, sec: beatHoldSec(bLast, 0.35), label: "B2 HOLD", isHold: true },
    ];
  }

  if (n === 4) {
    return [
      { beat: 0, sec: beatFracSec(b0, 0.25), label: "B0 25%" },
      { beat: 0, sec: beatHoldSec(b0, 0.2), label: "B0 HOLD", isHold: true },
      { beat: 1, sec: beatHoldSec(beats[1], 0.2), label: "B1 HOLD", isHold: true },
      { beat: 2, sec: beatHoldSec(beats[2], 0.2), label: "B2 HOLD", isHold: true },
      { beat: 3, sec: beatFracSec(bLast, 0.45), label: "B3 45%" },
      { beat: 3, sec: beatHoldSec(bLast, 0.35), label: "B3 HOLD", isHold: true },
    ];
  }

  const out = [{ beat: 0, sec: beatFracSec(b0, 0.2), label: "B0 20%" }];
  for (let slot = 1; slot <= 4; slot++) {
    const bIdx = Math.min(lastIdx - 1, Math.round(((slot - 1) / 3) * (lastIdx - 1)));
    out.push({ beat: bIdx, sec: beatHoldSec(beats[bIdx], 0.2), label: `B${bIdx} HOLD`, isHold: true });
  }
  out.push({ beat: lastIdx, sec: beatHoldSec(bLast, 0.35), label: `B${lastIdx} HOLD`, isHold: true });
  return out;
}

/**
 * Multi-beat high-resolution evolution sheet layout (`scene-*-evo.png`).
 * Preserves 2x2 (1280x720) for 1–4 beat scenes (showing every beat's settled payoff
 * for 3- and 4-beat proof ladders) and expands to 3x2 (1920x720) for 5+ beat scenes.
 */
export function buildEvoPlan(sc) {
  const beats = sc.beats || [{ dur: 2, delay: 0, hold: 2 }];
  const n = beats.length;
  if (n === 1) {
    const b0 = beats[0];
    return {
      cols: 2,
      rows: 2,
      cellW: 640,
      cellH: 360,
      checkpoints: [
        { beat: 0, sec: beatFracSec(b0, 0.15), label: "B0 15%" },
        { beat: 0, sec: beatFracSec(b0, 0.55), label: "B0 55%" },
        { beat: 0, sec: beatFracSec(b0, 0.85), label: "B0 85%" },
        { beat: 0, sec: beatHoldSec(b0, 0.35), label: "B0 HOLD", isHold: true },
      ],
    };
  }
  if (n === 2) {
    return {
      cols: 2,
      rows: 2,
      cellW: 640,
      cellH: 360,
      checkpoints: [
        { beat: 0, sec: beatFracSec(beats[0], 0.15), label: "B0 15%" },
        { beat: 0, sec: beatHoldSec(beats[0], 0.25), label: "B0 HOLD", isHold: true },
        { beat: 1, sec: beatFracSec(beats[1], 0.25), label: "B1 25%" },
        { beat: 1, sec: beatHoldSec(beats[1], 0.35), label: "B1 HOLD", isHold: true },
      ],
    };
  }
  if (n === 3) {
    return {
      cols: 2,
      rows: 2,
      cellW: 640,
      cellH: 360,
      checkpoints: [
        { beat: 0, sec: beatFracSec(beats[0], 0.2), label: "B0 20%" },
        { beat: 0, sec: beatHoldSec(beats[0], 0.25), label: "B0 HOLD", isHold: true },
        { beat: 1, sec: beatHoldSec(beats[1], 0.25), label: "B1 HOLD", isHold: true },
        { beat: 2, sec: beatHoldSec(beats[2], 0.35), label: "B2 HOLD", isHold: true },
      ],
    };
  }
  if (n === 4) {
    return {
      cols: 2,
      rows: 2,
      cellW: 640,
      cellH: 360,
      checkpoints: beats.map((b, idx) => ({
        beat: idx,
        sec: beatHoldSec(b, idx === n - 1 ? 0.35 : 0.25),
        label: `B${idx} HOLD`,
        isHold: true,
      })),
    };
  }
  const indices =
    n <= 6
      ? Array.from({ length: n }, (_, idx) => idx)
      : Array.from({ length: 6 }, (_, s) => Math.round((s / 5) * (n - 1)));
  return {
    cols: 3,
    rows: 2,
    cellW: 640,
    cellH: 360,
    checkpoints: indices.map((idx) => ({
      beat: idx,
      sec: beatHoldSec(beats[idx], idx === n - 1 ? 0.35 : 0.25),
      label: `B${idx} HOLD`,
      isHold: true,
    })),
  };
}

/**
 * Capture thumb-<id>.jpg thumbnails for all slides in a deck.
 */
export async function runCapture(
  deckDir,
  { outDir = null, width = 640, height = 360, gpu = false } = {}
) {
  const absDir = path.resolve(deckDir);
  const targetDir = outDir ? path.resolve(outDir) : path.join(absDir, "assets");
  const srv = await startDevServer(absDir, { port: 0, minify: false });
  const browser = await launchHeadlessChrome({ width, height, gpu });

  try {
    const { errors } = await openDeckInHeadless(
      browser.cdp,
      `${srv.url}/?headless&px=1`
    );

    const scenesMeta = await browser.cdp.eval(`
      window.__deck.scenes.map(s => ({
        id: s.id,
        title: s.title,
        beats: s.beats.map(b => ({ dur: b.dur, delay: b.delay || 0, hold: b.hold ?? 2 })),
        thumbBeat: s.thumbBeat,
        thumbTime: s.thumbTime
      }))
    `);

    const saved = [];
    for (const sc of scenesMeta) {
      const bIdx = sc.thumbBeat ?? Math.min(sc.beats.length - 1, sc.beats.length > 1 ? 1 : 0);
      const b = sc.beats[bIdx];
      const sec = sc.thumbTime ?? b.delay + b.dur + 0.4;
      await browser.cdp.eval(
        `window.__deck.test.seek(${JSON.stringify(sc.id)}, ${bIdx}, ${sec})`
      );
      // Also store snapshot in-memory so later gallery slides see real snapshots!
      await browser.cdp.eval(
        `window.__deck.test.captureSnapshot(window.__deck.scenes.findIndex(s => s.id === ${JSON.stringify(sc.id)}))`
      );
      const outPath = path.join(targetDir, `thumb-${sc.id}.jpg`);
      await captureScreenshot(browser.cdp, outPath, { format: "jpeg", quality: 86 });
      saved.push(outPath);
    }

    return { saved, errors };
  } finally {
    await browser.close();
    await srv.close();
  }
}

/**
 * Full agent verification pass:
 * - Seeks every scene (and final beat), captures PNG screenshots
 * - Captures mid-frame of every transition
 * - Measures GPU frame render time via deck.test.perf()
 * - Collects all JS & WebGL shader errors into verify-report.json
 */
export async function runVerify(
  deckDir,
  { outDir = null, width = 1280, height = 720, measurePerf = true, gpu = false, strict = false, previz = false } = {}
) {
  const absDir = path.resolve(deckDir);
  const targetDir = outDir
    ? path.resolve(outDir)
    : path.join(absDir, ".superslide-verify");
  fs.mkdirSync(targetDir, { recursive: true });

  const srv = await startDevServer(absDir, { port: 0, minify: false });
  const browser = await launchHeadlessChrome({ width, height, gpu });

  try {
    const { errors, warnings } = await openDeckInHeadless(
      browser.cdp,
      `${srv.url}/?headless&px=1`
    );

    const glInfo = await browser.cdp.eval(
      `window.__deck.test.rendererInfo ? window.__deck.test.rendererInfo() : null`
    );

    const { scenesMeta, registeredTransitions } = await browser.cdp.eval(`({
      registeredTransitions: Array.isArray(window.__deck.transitions) ? window.__deck.transitions : null,
      scenesMeta: window.__deck.scenes.map(s => ({
        id: s.id,
        title: s.title,
        medium: s.medium || null,
        enterWith: s.enterWith || "fade",
        notes: Array.isArray(s.notes) ? s.notes.map(n => String(n ?? "")) : [],
        narrative: s.narrative && typeof s.narrative === "object" ? s.narrative : null,
        beats: s.beats.map(b => ({
          dur: b.dur,
          delay: b.delay || 0,
          hold: b.hold ?? 2,
          ...(b.page !== undefined && b.page !== null ? { page: String(b.page) } : {})
        }))
      }))
    })
    `);

    const sceneResults = [];
    const sceneAuditInputs = [];
    for (let i = 0; i < scenesMeta.length; i++) {
      const sc = scenesMeta[i];
      const errBefore = errors.length;
      const checkpoints = buildSceneCheckpoints(sc);
      const samples = [];

      await browser.cdp.eval(`window.__deck.test.sheetBegin(3, 2, 480, 270)`);
      for (let cIdx = 0; cIdx < checkpoints.length; cIdx++) {
        const cp = checkpoints[cIdx];
        await browser.cdp.eval(
          `window.__deck.test.seek(${JSON.stringify(sc.id)}, ${cp.beat}, ${cp.sec})`
        );
        const sample = await browser.cdp.eval(
          `window.__deck.test.sheetCapture(${cIdx}, ${JSON.stringify(cp.label)})`
        );
        samples.push({ label: cp.label, ...sample });
      }
      const stripDataUrl = await browser.cdp.eval(`window.__deck.test.sheetEnd()`);
      const stripPath = path.join(
        targetDir,
        `scene-${String(i + 1).padStart(2, "0")}-${sc.id}-strip.png`
      );
      saveDataUrlPng(stripPath, stripDataUrl);

      const legibility = await browser.cdp.eval(
        `window.__deck.test.auditFrame ? window.__deck.test.auditFrame() : null`
      );
      await browser.cdp.eval(`window.__deck.test.captureSnapshot(${i})`);

      const pngPath = path.join(
        targetDir,
        `scene-${String(i + 1).padStart(2, "0")}-${sc.id}.png`
      );
      await captureScreenshot(browser.cdp, pngPath, { format: "png" });

      // Multi-beat high-resolution evolution sheet (2x2 for 1–4 beats, 3x2 for 5+ beats)
      const evoPlan = buildEvoPlan(sc);
      const beatScreenTexts = Array.from({ length: sc.beats.length }, () => []);
      await browser.cdp.eval(
        `window.__deck.test.sheetBegin(${evoPlan.cols}, ${evoPlan.rows}, ${evoPlan.cellW}, ${evoPlan.cellH})`
      );
      for (let eIdx = 0; eIdx < evoPlan.checkpoints.length; eIdx++) {
        const cp = evoPlan.checkpoints[eIdx];
        await browser.cdp.eval(
          `window.__deck.test.seek(${JSON.stringify(sc.id)}, ${cp.beat}, ${cp.sec})`
        );
        await browser.cdp.eval(
          `window.__deck.test.sheetCapture(${eIdx}, ${JSON.stringify(cp.label)})`
        );
        if (cp.isHold) {
          const texts = await browser.cdp.eval(
            `window.__deck.test.auditFrame ? (window.__deck.test.auditFrame().blocks || []).map(b => b.text).filter(Boolean) : []`
          );
          if (Array.isArray(texts) && beatScreenTexts[cp.beat]) {
            beatScreenTexts[cp.beat] = texts;
          }
        }
      }
      sc.beatScreenTexts = beatScreenTexts;
      const evoDataUrl = await browser.cdp.eval(`window.__deck.test.sheetEnd()`);
      const evoPath = path.join(
        targetDir,
        `scene-${String(i + 1).padStart(2, "0")}-${sc.id}-evo.png`
      );
      saveDataUrlPng(evoPath, evoDataUrl);

      let perfMs = null;
      if (measurePerf && !previz) {
        perfMs = await browser.cdp.eval(
          `Number(window.__deck.test.perf(${JSON.stringify(sc.id)}, 10).toFixed(2))`
        );
      }

      sceneAuditInputs.push({ id: sc.id, medium: sc.medium, legibility, samples });
      sceneResults.push({
        index: i + 1,
        id: sc.id,
        title: sc.title,
        medium: sc.medium,
        enterWith: sc.enterWith,
        beats: sc.beats.length,
        perfMs,
        legibility,
        screenshot: pngPath,
        strip: stripPath,
        evo: evoPath,
        newErrors: errors.slice(errBefore),
      });
    }

    const transitionResults = [];
    const boundaryAuditInputs = [];
    for (let i = 1; i < scenesMeta.length; i++) {
      const prevSc = scenesMeta[i - 1];
      const sc = scenesMeta[i];
      const errBefore = errors.length;

      const prevLastBeat = prevSc.beats.length - 1;
      const prevB = prevSc.beats[prevLastBeat];
      const prevSettleSec = (prevB.delay || 0) + prevB.dur + Math.min(1.5, prevB.hold ?? 1.5);
      await browser.cdp.eval(
        `window.__deck.test.seek(${JSON.stringify(prevSc.id)}, ${prevLastBeat}, ${prevSettleSec})`
      );
      await browser.cdp.eval(`window.__deck.test.sheetBegin(6, 1, 320, 180)`);
      const aEndSample = await browser.cdp.eval(
        `window.__deck.test.sheetCapture(0, "A_end")`
      );

      await browser.cdp.eval(`window.__deck.test.transBegin(${JSON.stringify(sc.id)})`);

      const sampleAt = {};
      const midPath = path.join(
        targetDir,
        `trans-${String(i).padStart(2, "0")}-${prevSc.id}-to-${sc.id}-${sc.enterWith}.png`
      );
      const sheetStops = [
        [0.02, null, null],
        [0.15, 1, "p=0.15"],
        [0.25, null, null],
        [0.40, 2, "p=0.40"],
        [0.50, null, null],
        [0.65, 3, "p=0.65"],
        [0.75, null, null],
        [0.90, 4, "p=0.90"],
        [0.98, null, null],
      ];

      let boundaryInfo = null;
      let platesStart = null;
      let platesEnd = null;
      let depthProbe = null;
      for (const [prog, cellIdx, cellLabel] of sheetStops) {
        await browser.cdp.eval(`window.__deck.test.transSeek(${prog})`);
        if (prog === 0.02) {
          boundaryInfo = await browser.cdp.eval(
            `window.__deck.test.auditBoundary(${JSON.stringify(sc.id)})`
          );
          platesStart = await browser.cdp.eval(
            `window.__deck.test.sampleTransitionPlates(96, 54)`
          );
        }
        const key = `p${String(Math.round(prog * 100)).padStart(2, "0")}`;
        if (cellIdx !== null) {
          sampleAt[key] = await browser.cdp.eval(
            `window.__deck.test.sheetCapture(${cellIdx}, ${JSON.stringify(cellLabel)})`
          );
        } else {
          sampleAt[key] = await browser.cdp.eval(`window.__deck.test.sampleFrame(96, 54)`);
        }
        if (prog === 0.50) {
          await captureScreenshot(browser.cdp, midPath, { format: "png" });
          depthProbe = await browser.cdp.eval(
            `window.__deck.test.probeDepthSensitivity(96, 54)`
          );
        }
        if (prog === 0.98) {
          platesEnd = await browser.cdp.eval(
            `window.__deck.test.sampleTransitionPlates(96, 54)`
          );
        }
      }

      await browser.cdp.eval(`window.__deck.test.transEnd()`);
      const bStartSample = await browser.cdp.eval(
        `window.__deck.test.sheetCapture(5, "B_start")`
      );
      const seamDataUrl = await browser.cdp.eval(`window.__deck.test.sheetEnd()`);
      const seamPath = path.join(
        targetDir,
        `seam-${String(i).padStart(2, "0")}-${prevSc.id}-to-${sc.id}-${sc.enterWith}-strip.png`
      );
      saveDataUrlPng(seamPath, seamDataUrl);

      const reverseOk = await browser.cdp.eval(
        `window.__deck.test.reverseSmoke(${JSON.stringify(sc.id)})`
      );

      boundaryAuditInputs.push({
        ...(boundaryInfo || {
          from: prevSc.id,
          to: sc.id,
          transition: sc.enterWith,
          dur: 1,
          linked: sc.enterWith !== "fade",
          hasCarryA: false,
          hasCarryB: false,
        }),
        hasDepth: depthProbe ? Boolean(depthProbe.hasDepth) : undefined,
        reverseOk,
        seamStrip: seamPath,
        samples: {
          aEnd: aEndSample,
          p02: sampleAt.p02,
          p25: sampleAt.p25,
          p50: sampleAt.p50,
          p50Flat: depthProbe?.flatRgb ? { rgb: depthProbe.flatRgb } : null,
          p75: sampleAt.p75,
          p98: sampleAt.p98,
          bStart: bStartSample,
          plateAStart: platesStart?.a ? { rgb: platesStart.a } : null,
          plateAEnd: platesEnd?.a ? { rgb: platesEnd.a } : null,
          plateBStart: platesStart?.b ? { rgb: platesStart.b } : null,
          plateBEnd: platesEnd?.b ? { rgb: platesEnd.b } : null,
        },
      });

      transitionResults.push({
        from: prevSc.id,
        to: sc.id,
        transition: sc.enterWith,
        screenshot: midPath,
        seamStrip: seamPath,
        newErrors: errors.slice(errBefore),
      });
    }

    const legFailCount = sceneResults.reduce((acc, s) => acc + (s.legibility?.failCount || 0), 0);
    const legWarnCount = sceneResults.reduce((acc, s) => acc + (s.legibility?.warnCount || 0), 0);
    const legStatus = legFailCount > 0 ? "FAIL" : legWarnCount > 0 ? "WARN" : "PASS";
    const rhythm = analyzeDeckRhythm(scenesMeta, { registeredTransitions });
    const craft = analyzeSceneCraft(sceneAuditInputs);
    const continuity = analyzeBoundaryContinuity(boundaryAuditInputs);
    const staticInfo = extractStaticDeckScript(absDir);
    const narrative = analyzeDeckNarrative(scenesMeta, { scoreSummary: staticInfo.scoreSummary });
    const scriptSheetPath = path.join(targetDir, "script-sheet.md");
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(
      scriptSheetPath,
      renderScriptSheetMarkdown({
        title: staticInfo.title,
        deckDir: absDir,
        sourceMode: "runtime",
        scenesMeta,
        narrative,
        rhythm,
        scoreSummary: staticInfo.scoreSummary,
        canvasTextureCount: staticInfo.canvasTextureCount,
      }),
      "utf8"
    );

    const report = {
      deckDir: absDir,
      viewport: { width, height },
      gpu,
      previz,
      glRenderer: glInfo?.renderer || null,
      strict,
      passed:
        errors.length === 0 &&
        (!strict || (legFailCount === 0 && continuity.failCount === 0)),
      errorCount: errors.length,
      warningCount: warnings.length,
      legibility: { status: legStatus, failCount: legFailCount, warnCount: legWarnCount },
      rhythm,
      narrative,
      craft,
      continuity,
      canvasTextureCount: staticInfo.canvasTextureCount,
      scriptSheet: scriptSheetPath,
      errors,
      warnings,
      scenes: sceneResults,
      transitions: transitionResults,
    };

    const reportPath = path.join(targetDir, "verify-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    return { report, reportPath };
  } finally {
    await browser.close();
    await srv.close();
  }
}
