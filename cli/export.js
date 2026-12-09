/**
 * Deterministic MP4 + Audio Exporter for SuperSlide (`superslide export`).
 *
 * Drives a deck frame-by-frame in Headless Chrome at exact delta `1 / fps`,
 * streams raw PNG frames to ffmpeg -> H.264 video, synthesizes the full
 * procedural soundtrack + transition/scene SFX via Web Audio OfflineAudioContext
 * in Chrome -> stereo 48kHz WAV, and muxes both into a faststart `.mp4`.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { REPO_ROOT } from "./bundle.js";
import { startDevServer } from "./dev-server.js";
import { launchHeadlessChrome, openDeckInHeadless } from "./headless.js";
import { findFfmpegBinary, renderMetaPathFor, runVerifyVideo } from "./oracle.js";

function runFfmpeg(ffmpegBin, args, label = "ffmpeg") {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve({ stderr });
      else reject(new Error(`${label} exited with code ${code}:\n${stderr.slice(-1500)}`));
    });
  });
}

export async function runExport(
  deckDir,
  {
    outPath = null,
    width = 1920,
    height = 1080,
    fps = 30,
    crf = 17,
    preset = "medium",
    maxSeconds = 600,
    remuxVideo = null,
    gpu = false,
    shutterDeg = 180,
    samples = 6,
    adaptive = true,
    verify = false,
    maxPeakDb = -1.3,
    writeMeta = true,
    quiet = false,
  } = {}
) {
  const tStart = Date.now();
  const ffmpegBin = findFfmpegBinary();
  const absDir = path.resolve(deckDir);
  const deckName = path.basename(absDir);
  const targetOut = outPath
    ? path.resolve(outPath)
    : path.join(REPO_ROOT, "dist", `${deckName}.mp4`);

  const clampedDeg = Math.max(0, Math.min(360, Number.isFinite(shutterDeg) ? shutterDeg : 180));
  const shutter = clampedDeg / 360;
  const effSamples = shutter > 0 ? Math.max(1, Math.round(Number(samples) || 6)) : 1;
  const stepOptsJson = JSON.stringify({ shutter, samples: effSamples, adaptive: Boolean(adaptive) });

  fs.mkdirSync(path.dirname(targetOut), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "superslide-export-"));
  const tempVideo = path.join(tmpDir, "video.mp4");
  const tempWav = path.join(tmpDir, "audio.wav");

  const srv = await startDevServer(absDir, { port: 0, minify: false });
  const browser = await launchHeadlessChrome({ width, height, gpu });

  const dt = 1 / fps;
  const maxFrames = Math.ceil(maxSeconds * fps);
  let glRenderer = null;
  let sampledFrames = 0;
  let fastStillFrames = 0;
  let totalSubSamples = 1;

  try {
    const { errors } = await openDeckInHeadless(
      browser.cdp,
      `${srv.url}/?headless&px=1`
    );

    const glInfo = await browser.cdp.eval(
      `window.__deck.test.rendererInfo ? window.__deck.test.rendererInfo() : null`
    );
    glRenderer = glInfo?.renderer || null;

    const prep = await browser.cdp.eval(`window.__deck.test.prepareExport()`);
    if (!quiet) {
      const blurTag =
        shutter > 0 && effSamples > 1
          ? `shutter=${clampedDeg}° (${effSamples}x${adaptive ? " adaptive" : ""})`
          : "shutter=off";
      console.log(
        `Exporting ${deckName} (${prep.scenes} scenes, ${width}x${height} @ ${fps}fps, ${blurTag}, gl=${gpu ? "gpu" : "auto"})...`
      );
      if (glRenderer) console.log(`  WebGL renderer: ${glRenderer}`);
    }

    let frames = 0;
    let state = { done: false, t: 0, scene: prep.startScene, beat: 0 };

    if (remuxVideo) {
      const srcVideo = path.resolve(remuxVideo);
      if (!fs.existsSync(srcVideo)) throw new Error(`Remux source video not found: ${srcVideo}`);
      fs.copyFileSync(srcVideo, tempVideo);
      frames = 1;
      while (!state.done && frames < maxFrames) {
        state = await browser.cdp.eval(`window.__deck.test.stepExport(${dt}, { shutter: 0, samples: 1 })`);
        frames++;
      }
    } else {
      // Spawn ffmpeg to encode piped PNG frames directly into H.264 MP4
      const ffArgs = [
        "-y",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-framerate",
        String(fps),
        "-i",
        "pipe:0",
        "-vf",
        "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        String(crf),
        "-r",
        String(fps),
        tempVideo,
      ];

      const ff = spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "pipe", "pipe"] });
      let ffStderr = "";
      ff.stderr.on("data", (d) => (ffStderr += d.toString()));
      const ffDone = new Promise((resolve, reject) => {
        ff.on("error", reject);
        ff.on("close", (code) => {
          if (code === 0) resolve();
          else reject(new Error(`ffmpeg video encode exited (${code}):\n${ffStderr.slice(-1500)}`));
        });
      });

      const writeFrame = async () => {
        const { data } = await browser.cdp.send("Page.captureScreenshot", { format: "png" });
        const buf = Buffer.from(data, "base64");
        if (!ff.stdin.write(buf)) {
          await once(ff.stdin, "drain");
        }
      };

      let lastLog = Date.now();
      // Frame 0
      await writeFrame();
      frames++;

      while (!state.done && frames < maxFrames) {
        state = await browser.cdp.eval(`window.__deck.test.stepExport(${dt}, ${stepOptsJson})`);
        const used = state.samplesUsed ?? 1;
        totalSubSamples += used;
        if (used > 1) sampledFrames++;
        else if (state.fastStill) fastStillFrames++;
        await writeFrame();
        frames++;
        if (!quiet && Date.now() - lastLog > 3000) {
          console.log(
            `  frame ${frames} | t=${state.t.toFixed(1)}s | scene=${state.scene}`
          );
          lastLog = Date.now();
        }
      }

      ff.stdin.end();
      await ffDone;
    }

    if (!quiet) {
      console.log(
        `Rendered ${frames} frames (${state.t.toFixed(2)}s). Rendering procedural audio track...`
      );
    }

    const audioInfo = await browser.cdp.eval(`window.__deck.test.prepareExportAudio()`);
    const hasAudio = audioInfo.hasScore || audioInfo.sfxCount > 0;

    if (hasAudio && audioInfo.bytes > 0) {
      const ws = fs.createWriteStream(tempWav);
      const chunkLen = 393216; // multiple of 3 bytes for clean base64 slices
      for (let off = 0; off < audioInfo.bytes; off += chunkLen) {
        const b64 = await browser.cdp.eval(
          `window.__deck.test.readExportAudioChunk(${off}, ${chunkLen})`
        );
        if (b64) ws.write(Buffer.from(b64, "base64"));
      }
      await new Promise((resolve) => ws.end(resolve));

      if (!quiet) {
        console.log(
          `Muxing H.264 + 48kHz stereo audio (${audioInfo.sfxCount} SFX, ${audioInfo.timelineCount} cue points)...`
        );
      }
      await runFfmpeg(
        ffmpegBin,
        [
          "-y",
          "-i",
          tempVideo,
          "-i",
          tempWav,
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-ar",
          "48000",
          "-shortest",
          "-movflags",
          "+faststart",
          targetOut,
        ],
        "ffmpeg mux"
      );
    } else {
      await runFfmpeg(
        ffmpegBin,
        [
          "-y",
          "-i",
          tempVideo,
          "-c:v",
          "copy",
          "-movflags",
          "+faststart",
          targetOut,
        ],
        "ffmpeg faststart"
      );
    }

    const stat = fs.statSync(targetOut);
    const elapsedSec = Number(((Date.now() - tStart) / 1000).toFixed(2));
    const renderMeta = {
      deckName,
      outPath: targetOut,
      width,
      height,
      fps,
      crf,
      preset,
      gpu,
      glRenderer,
      shutterDeg: clampedDeg,
      samples: effSamples,
      adaptive: Boolean(adaptive),
      frames,
      sampledFrames,
      fastStillFrames,
      totalSubSamples,
      duration: Number(state.t.toFixed(3)),
      elapsedSec,
      audio: audioInfo,
      createdAt: new Date().toISOString(),
    };
    let metaPath = null;
    if (writeMeta) {
      metaPath = renderMetaPathFor(targetOut);
      fs.writeFileSync(metaPath, JSON.stringify(renderMeta, null, 2), "utf8");
    }

    let oracle = null;
    if (verify) {
      const resOracle = await runVerifyVideo(targetOut, { maxPeakDb });
      oracle = resOracle.report;
    }

    return {
      outPath: targetOut,
      metaPath,
      bytes: stat.size,
      frames,
      sampledFrames,
      fastStillFrames,
      totalSubSamples,
      duration: state.t,
      elapsedSec,
      fps,
      width,
      height,
      gpu,
      glRenderer,
      shutterDeg: clampedDeg,
      samples: effSamples,
      audio: audioInfo,
      oracle,
      errors,
    };
  } finally {
    await browser.close();
    await srv.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}
