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
import { analyzeDeckRhythm } from "./oracle.js";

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
  { outDir = null, width = 1280, height = 720, measurePerf = true, gpu = false, strict = false } = {}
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
        enterWith: s.enterWith || "fade",
        beats: s.beats.map(b => ({ dur: b.dur, delay: b.delay || 0, hold: b.hold ?? 2 }))
      }))
    })
    `);

    const sceneResults = [];
    for (let i = 0; i < scenesMeta.length; i++) {
      const sc = scenesMeta[i];
      const errBefore = errors.length;
      const lastBeat = sc.beats.length - 1;
      const b = sc.beats[lastBeat];
      const sec = b.delay + b.dur + 0.35;

      // Render an early frame first, then the final beat frame, so multi-frame
      // depth-buffer or stale-FBO bugs are immediately caught during verification.
      const b0 = sc.beats[0];
      await browser.cdp.eval(
        `window.__deck.test.seek(${JSON.stringify(sc.id)}, 0, ${(b0.delay || 0) + b0.dur * 0.35})`
      );
      await browser.cdp.eval(
        `window.__deck.test.seek(${JSON.stringify(sc.id)}, ${lastBeat}, ${sec})`
      );
      const legibility = await browser.cdp.eval(
        `window.__deck.test.auditFrame ? window.__deck.test.auditFrame() : null`
      );
      await browser.cdp.eval(`window.__deck.test.captureSnapshot(${i})`);

      const pngPath = path.join(
        targetDir,
        `scene-${String(i + 1).padStart(2, "0")}-${sc.id}.png`
      );
      await captureScreenshot(browser.cdp, pngPath, { format: "png" });

      let perfMs = null;
      if (measurePerf) {
        perfMs = await browser.cdp.eval(
          `Number(window.__deck.test.perf(${JSON.stringify(sc.id)}, 10).toFixed(2))`
        );
      }

      sceneResults.push({
        index: i + 1,
        id: sc.id,
        title: sc.title,
        enterWith: sc.enterWith,
        beats: sc.beats.length,
        perfMs,
        legibility,
        screenshot: pngPath,
        newErrors: errors.slice(errBefore),
      });
    }

    const transitionResults = [];
    for (let i = 1; i < scenesMeta.length; i++) {
      const sc = scenesMeta[i];
      const errBefore = errors.length;
      await browser.cdp.eval(
        `window.__deck.test.trans(${JSON.stringify(sc.id)}, 0.45)`
      );
      const pngPath = path.join(
        targetDir,
        `trans-${String(i).padStart(2, "0")}-${scenesMeta[i - 1].id}-to-${sc.id}-${sc.enterWith}.png`
      );
      await captureScreenshot(browser.cdp, pngPath, { format: "png" });
      transitionResults.push({
        from: scenesMeta[i - 1].id,
        to: sc.id,
        transition: sc.enterWith,
        screenshot: pngPath,
        newErrors: errors.slice(errBefore),
      });
    }

    const legFailCount = sceneResults.reduce((acc, s) => acc + (s.legibility?.failCount || 0), 0);
    const legWarnCount = sceneResults.reduce((acc, s) => acc + (s.legibility?.warnCount || 0), 0);
    const legStatus = legFailCount > 0 ? "FAIL" : legWarnCount > 0 ? "WARN" : "PASS";
    const rhythm = analyzeDeckRhythm(scenesMeta, { registeredTransitions });

    const report = {
      deckDir: absDir,
      viewport: { width, height },
      gpu,
      glRenderer: glInfo?.renderer || null,
      strict,
      passed: errors.length === 0 && (!strict || legFailCount === 0),
      errorCount: errors.length,
      warningCount: warnings.length,
      legibility: { status: legStatus, failCount: legFailCount, warnCount: legWarnCount },
      rhythm,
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
