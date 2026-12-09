/**
 * Deterministic MP4 + Audio Exporter for SuperSlide (`superslide export`).
 *
 * Drives a deck frame-by-frame in Headless Chrome at exact delta `1 / fps`,
 * optionally accumulating multi-sample 180-degree linear-light shutter blur
 * directly on the GPU, streaming PNG or JPEG frames to ffmpeg -> H.264 video
 * (single browser or parallel multi-worker frame-range segments concatenated losslessly),
 * synthesizes the full procedural soundtrack + transition/scene SFX via Web Audio
 * OfflineAudioContext -> stereo 48kHz WAV, and muxes both into a faststart `.mp4`.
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

/**
 * Partition `totalFrames` (`[0, totalFrames)`) into contiguous worker chunks.
 */
export function planExportChunks(totalFrames, workers = 1, minChunk = 12) {
  const total = Math.max(0, Math.floor(totalFrames));
  if (total === 0) return [];
  const requested = Math.max(1, Math.min(16, Math.round(Number(workers) || 1)));
  const maxWorkers = Math.max(1, Math.floor(total / Math.max(1, minChunk)));
  const count = Math.min(requested, maxWorkers);
  const base = Math.floor(total / count);
  const rem = total % count;
  const chunks = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const len = base + (i < rem ? 1 : 0);
    chunks.push({ index: i, start: cursor, end: cursor + len, count: len });
    cursor += len;
  }
  return chunks;
}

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

function spawnSegmentEncoder(ffmpegBin, outFile, { fps, crf, preset, frameFormat, forConcat = false }) {
  const inputCodec = frameFormat === "jpeg" ? "mjpeg" : "png";
  const ffArgs = [
    "-y",
    "-f",
    "image2pipe",
    "-vcodec",
    inputCodec,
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
    ...(forConcat ? ["-bf", "0"] : []),
    "-r",
    String(fps),
    "-video_track_timescale",
    "90000",
    outFile,
  ];
  const proc = spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (d) => (stderr += d.toString()));
  const done = new Promise((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg video encode exited (${code}):\n${stderr.slice(-1500)}`));
    });
  });
  return { proc, done };
}

async function writeExportWav(cdp, tempWav) {
  const audioInfo = await cdp.eval(`window.__deck.test.prepareExportAudio()`);
  const hasAudio = Boolean(
    audioInfo.hasScore ||
      audioInfo.sfxCount > 0 ||
      audioInfo.transitionCount > 0 ||
      audioInfo.paramCount > 0
  );
  if (hasAudio && audioInfo.bytes > 0) {
    const ws = fs.createWriteStream(tempWav);
    const chunkLen = 393216; // multiple of 3 bytes for clean base64 slices
    for (let off = 0; off < audioInfo.bytes; off += chunkLen) {
      const b64 = await cdp.eval(
        `window.__deck.test.readExportAudioChunk(${off}, ${chunkLen})`
      );
      if (b64) ws.write(Buffer.from(b64, "base64"));
    }
    await new Promise((resolve) => ws.end(resolve));
  }
  return { audioInfo, hasAudio: hasAudio && audioInfo.bytes > 0 };
}

async function renderWorkerSegment({
  cdp,
  outFile,
  start,
  end,
  dt,
  stepOptsJson,
  ffmpegBin,
  fps,
  crf,
  preset,
  frameFormat,
  captureParams,
  onFrame,
}) {
  await cdp.eval(
    `window.__deck.test.prepareExport({ recordAudio: false, drawFirst: ${start === 0} })`
  );
  if (start > 1) {
    await cdp.eval(`(() => {
      const opts = Object.assign({}, ${stepOptsJson}, { render: false });
      for (let i = 0; i < ${start - 1}; i++) {
        window.__deck.test.stepExport(${dt}, opts);
      }
    })()`);
  }

  const enc = spawnSegmentEncoder(ffmpegBin, outFile, { fps, crf, preset, frameFormat, forConcat: true });
  let sampledFrames = 0;
  let fastStillFrames = 0;
  let totalSubSamples = 0;

  const pushShot = async () => {
    const { data } = await cdp.send("Page.captureScreenshot", captureParams);
    const buf = Buffer.from(data, "base64");
    if (!enc.proc.stdin.write(buf)) {
      await once(enc.proc.stdin, "drain");
    }
    if (onFrame) onFrame();
  };

  let f = start;
  if (start === 0 && end > 0) {
    totalSubSamples += 1;
    await pushShot();
    f = 1;
  }
  for (; f < end; f++) {
    const st = await cdp.eval(`window.__deck.test.stepExport(${dt}, ${stepOptsJson})`);
    const used = st.samplesUsed ?? 1;
    totalSubSamples += used;
    if (used > 1) sampledFrames++;
    else if (st.fastStill) fastStillFrames++;
    await pushShot();
  }

  enc.proc.stdin.end();
  await enc.done;
  return { frames: end - start, sampledFrames, fastStillFrames, totalSubSamples };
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
    frameFormat = "png",
    jpegQuality = 92,
    workers = 1,
    verify = false,
    maxPeakDb = -1.3,
    writeMeta = true,
    quiet = false,
  } = {}
) {
  const fmt = String(frameFormat || "png").toLowerCase();
  if (fmt !== "png" && fmt !== "jpeg") {
    throw new Error(`Unsupported frameFormat "${frameFormat}". Expected "png" or "jpeg".`);
  }
  const jpgQ = Math.max(50, Math.min(100, Math.round(Number(jpegQuality) || 92)));
  const captureParams = fmt === "jpeg" ? { format: "jpeg", quality: jpgQ } : { format: "png" };
  const reqWorkers = Math.max(1, Math.min(16, Math.round(Number(workers) || 1)));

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
  const browsers = [];
  const allErrors = [];
  const deckUrl = `${srv.url}/?headless&px=1`;

  async function spawnWorkerBrowser() {
    const b = await launchHeadlessChrome({ width, height, gpu });
    browsers.push(b);
    const { errors } = await openDeckInHeadless(b.cdp, deckUrl);
    return { browser: b, errors };
  }

  const dt = 1 / fps;
  const maxFrames = Math.ceil(maxSeconds * fps);
  let glRenderer = null;
  let frames = 0;
  let duration = 0;
  let sampledFrames = 0;
  let fastStillFrames = 0;
  let totalSubSamples = 0;
  let actualWorkers = 1;
  let audioInfo = null;
  let hasAudio = false;

  try {
    const primary = await spawnWorkerBrowser();
    const glInfo = await primary.browser.cdp.eval(
      `window.__deck.test.rendererInfo ? window.__deck.test.rendererInfo() : null`
    );
    glRenderer = glInfo?.renderer || null;

    const blurTag =
      shutter > 0 && effSamples > 1
        ? `shutter=${clampedDeg}° (${effSamples}x${adaptive ? " adaptive" : ""})`
        : "shutter=off";
    const fmtTag = fmt === "jpeg" ? `jpeg(q=${jpgQ})` : "png";

    if (remuxVideo) {
      const srcVideo = path.resolve(remuxVideo);
      if (!fs.existsSync(srcVideo)) throw new Error(`Remux source video not found: ${srcVideo}`);
      fs.copyFileSync(srcVideo, tempVideo);
      if (!quiet) console.log(`Remuxing audio for ${deckName}...`);
      const dry = await primary.browser.cdp.eval(`(async () => {
        await window.__deck.test.prepareExport({ recordAudio: true, drawFirst: false });
        let count = 1;
        let st = { done: false, t: 0 };
        while (!st.done && count < ${maxFrames}) {
          st = window.__deck.test.stepExport(${dt}, { shutter: 0, samples: 1, render: false });
          count++;
        }
        return { frames: count, duration: st.t };
      })()`);
      frames = dry.frames;
      duration = dry.duration;
      ({ audioInfo, hasAudio } = await writeExportWav(primary.browser.cdp, tempWav));
      allErrors.push(...primary.errors);
    } else if (reqWorkers > 1) {
      // Dry-run exact stepped timeline on primary browser and synthesize unbroken master audio
      const dry = await primary.browser.cdp.eval(`(async () => {
        const prep = await window.__deck.test.prepareExport({ recordAudio: true, drawFirst: false });
        const opts = Object.assign({}, ${stepOptsJson}, { render: false });
        let count = 1;
        let st = { done: false, t: 0 };
        while (!st.done && count < ${maxFrames}) {
          st = window.__deck.test.stepExport(${dt}, opts);
          count++;
        }
        return { scenes: prep.scenes, frames: count, duration: st.t };
      })()`);
      frames = dry.frames;
      duration = dry.duration;

      const chunks = planExportChunks(frames, reqWorkers);
      actualWorkers = chunks.length;
      if (!quiet) {
        console.log(
          `Exporting ${deckName} (${dry.scenes} scenes, ${frames} frames, ${width}x${height} @ ${fps}fps, ${blurTag}, ${fmtTag}, workers=${actualWorkers}, gl=${gpu ? "gpu" : "auto"})...`
        );
        if (glRenderer) console.log(`  WebGL renderer: ${glRenderer}`);
      }

      const wavPromise = writeExportWav(primary.browser.cdp, tempWav);
      const extraWorkersPromise = Promise.all(
        Array.from({ length: actualWorkers - 1 }, () => spawnWorkerBrowser())
      );
      const [wavRes, extraWorkers] = await Promise.all([wavPromise, extraWorkersPromise]);
      ({ audioInfo, hasAudio } = wavRes);
      const pool = [primary, ...extraWorkers];

      let completed = 0;
      let lastLog = Date.now();
      const onFrame = () => {
        completed++;
        if (!quiet && Date.now() - lastLog > 3000) {
          const pct = Math.round((completed / Math.max(1, frames)) * 100);
          console.log(`  rendered ${completed}/${frames} frames (${pct}%)`);
          lastLog = Date.now();
        }
      };

      const segPaths = chunks.map((ch) =>
        path.join(tmpDir, `seg-${String(ch.index).padStart(2, "0")}.mp4`)
      );
      const segStats = await Promise.all(
        chunks.map((ch, idx) =>
          renderWorkerSegment({
            cdp: pool[idx].browser.cdp,
            outFile: segPaths[idx],
            start: ch.start,
            end: ch.end,
            dt,
            stepOptsJson,
            ffmpegBin,
            fps,
            crf,
            preset,
            frameFormat: fmt,
            captureParams,
            onFrame,
          })
        )
      );

      for (const s of segStats) {
        sampledFrames += s.sampledFrames;
        fastStillFrames += s.fastStillFrames;
        totalSubSamples += s.totalSubSamples;
      }
      for (const w of pool) allErrors.push(...w.errors);

      if (segPaths.length === 1) {
        fs.renameSync(segPaths[0], tempVideo);
      } else {
        const listPath = path.join(tmpDir, "concat.txt");
        const listBody = segPaths
          .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
          .join("\n");
        fs.writeFileSync(listPath, listBody + "\n", "utf8");
        await runFfmpeg(
          ffmpegBin,
          ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", tempVideo],
          "ffmpeg concat"
        );
      }
    } else {
      const prep = await primary.browser.cdp.eval(`window.__deck.test.prepareExport()`);
      if (!quiet) {
        console.log(
          `Exporting ${deckName} (${prep.scenes} scenes, ${width}x${height} @ ${fps}fps, ${blurTag}, ${fmtTag}, gl=${gpu ? "gpu" : "auto"})...`
        );
        if (glRenderer) console.log(`  WebGL renderer: ${glRenderer}`);
      }

      const enc = spawnSegmentEncoder(ffmpegBin, tempVideo, {
        fps,
        crf,
        preset,
        frameFormat: fmt,
      });
      const writeFrame = async () => {
        const { data } = await primary.browser.cdp.send("Page.captureScreenshot", captureParams);
        const buf = Buffer.from(data, "base64");
        if (!enc.proc.stdin.write(buf)) {
          await once(enc.proc.stdin, "drain");
        }
      };

      let state = { done: false, t: 0, scene: prep.startScene, beat: 0 };
      let lastLog = Date.now();
      await writeFrame();
      frames = 1;
      totalSubSamples = 1;

      while (!state.done && frames < maxFrames) {
        state = await primary.browser.cdp.eval(
          `window.__deck.test.stepExport(${dt}, ${stepOptsJson})`
        );
        const used = state.samplesUsed ?? 1;
        totalSubSamples += used;
        if (used > 1) sampledFrames++;
        else if (state.fastStill) fastStillFrames++;
        await writeFrame();
        frames++;
        if (!quiet && Date.now() - lastLog > 3000) {
          console.log(`  frame ${frames} | t=${state.t.toFixed(1)}s | scene=${state.scene}`);
          lastLog = Date.now();
        }
      }

      enc.proc.stdin.end();
      await enc.done;
      duration = state.t;

      if (!quiet) {
        console.log(`Rendered ${frames} frames (${duration.toFixed(2)}s). Rendering procedural audio track...`);
      }
      ({ audioInfo, hasAudio } = await writeExportWav(primary.browser.cdp, tempWav));
      allErrors.push(...primary.errors);
    }

    if (hasAudio) {
      if (!quiet) {
        console.log(
          `Muxing H.264 + 48kHz stereo audio (${audioInfo.sfxCount} SFX, ${audioInfo.transitionCount || 0} transitions, ${audioInfo.timelineCount} cue points)...`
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
        ["-y", "-i", tempVideo, "-c:v", "copy", "-movflags", "+faststart", targetOut],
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
      frameFormat: fmt,
      jpegQuality: fmt === "jpeg" ? jpgQ : null,
      workers: actualWorkers,
      gpu,
      glRenderer,
      shutterDeg: clampedDeg,
      samples: effSamples,
      adaptive: Boolean(adaptive),
      frames,
      sampledFrames,
      fastStillFrames,
      totalSubSamples,
      duration: Number(duration.toFixed(3)),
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
      duration,
      elapsedSec,
      fps,
      width,
      height,
      frameFormat: fmt,
      jpegQuality: fmt === "jpeg" ? jpgQ : null,
      workers: actualWorkers,
      gpu,
      glRenderer,
      shutterDeg: clampedDeg,
      samples: effSamples,
      audio: audioInfo,
      oracle,
      errors: allErrors,
    };
  } finally {
    await Promise.allSettled(browsers.map((b) => b.close()));
    await srv.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}
