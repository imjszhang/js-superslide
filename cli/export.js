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
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { REPO_ROOT } from "./bundle.js";
import { startDevServer } from "./dev-server.js";
import { launchHeadlessChrome, openDeckInHeadless } from "./headless.js";

function findFfmpegBinary() {
  const candidates = [
    process.env.FFMPEG_PATH,
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const resolved = execFileSync("which", ["ffmpeg"], { encoding: "utf8" }).trim();
    if (resolved && fs.existsSync(resolved)) return resolved;
  } catch {}
  throw new Error(
    "ffmpeg binary not found. Install ffmpeg or set FFMPEG_PATH environment variable."
  );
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
    quiet = false,
  } = {}
) {
  const ffmpegBin = findFfmpegBinary();
  const absDir = path.resolve(deckDir);
  const deckName = path.basename(absDir);
  const targetOut = outPath
    ? path.resolve(outPath)
    : path.join(REPO_ROOT, "dist", `${deckName}.mp4`);

  fs.mkdirSync(path.dirname(targetOut), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "superslide-export-"));
  const tempVideo = path.join(tmpDir, "video.mp4");
  const tempWav = path.join(tmpDir, "audio.wav");

  const srv = await startDevServer(absDir, { port: 0, minify: false });
  const browser = await launchHeadlessChrome({ width, height });

  const dt = 1 / fps;
  const maxFrames = Math.ceil(maxSeconds * fps);

  try {
    const { errors } = await openDeckInHeadless(
      browser.cdp,
      `${srv.url}/?headless&px=1`
    );

    const prep = await browser.cdp.eval(`window.__deck.test.prepareExport()`);
    if (!quiet) {
      console.log(
        `Exporting ${deckName} (${prep.scenes} scenes, ${width}x${height} @ ${fps}fps)...`
      );
    }

    let frames = 0;
    let state = { done: false, t: 0, scene: prep.startScene, beat: 0 };

    if (remuxVideo) {
      const srcVideo = path.resolve(remuxVideo);
      if (!fs.existsSync(srcVideo)) throw new Error(`Remux source video not found: ${srcVideo}`);
      fs.copyFileSync(srcVideo, tempVideo);
      frames = 1;
      while (!state.done && frames < maxFrames) {
        state = await browser.cdp.eval(`window.__deck.test.stepExport(${dt})`);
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
        state = await browser.cdp.eval(`window.__deck.test.stepExport(${dt})`);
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
    return {
      outPath: targetOut,
      bytes: stat.size,
      frames,
      duration: state.t,
      fps,
      width,
      height,
      audio: audioInfo,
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
