/**
 * Lazy-cached seamless loop texture library (PADsynth harmonic pads + shaped noise + rip).
 * Synthesized on first demand in pure DSP and cached for reuse across live playback & export.
 */

import {
  xorshift,
  SVF,
  finalizeChannels,
  synthPadSpectrum,
  synthNoiseSpectrum,
} from "./dsp.js";

export const BASE_HZ = 36.708; // D1 fundamental
export const harm = (n) => BASE_HZ * n;

function buildHarmonics(count, weightFn) {
  const parts = [];
  for (let i = 1; i <= count; i++) {
    const w = weightFn(i);
    if (w > 1e-4) parts.push([i, w]);
  }
  return parts;
}

function formantCurve(fund, formants) {
  return (n) => {
    const hz = fund * n;
    let sum = 0;
    for (const [fc, bw, amp] of formants) {
      const d = (hz - fc) / bw;
      sum += amp * Math.exp(-(d * d));
    }
    return sum / Math.pow(n, 0.55) + 0.012 / n;
  };
}

const CHOIR_FORMANTS = [
  [700, 190, 1],
  [1150, 210, 0.55],
  [2700, 420, 0.16],
  [3500, 500, 0.06],
];

const OO_FORMANTS = [
  [330, 120, 1],
  [720, 170, 0.34],
  [2350, 380, 0.035],
];

function makeRipLoop({ sr = 48000, sec = 2.4 } = {}) {
  const macroRng = xorshift(35);
  const len = Math.floor(sec * sr);
  const channels = [new Float32Array(len), new Float32Array(len)];

  for (let c = 0; c < 2; c++) {
    const rng = xorshift(43 + c);
    const buf = channels[c];
    let hold = 0;
    let burst = 1;
    let countDown = 0;

    for (let i = 0; i < len; i++) {
      if (--countDown < 0) {
        countDown = sr * (0.012 + macroRng() * macroRng() * 0.11);
        burst = 0.35 + 0.65 * macroRng();
      }
      if (rng() < (3300 * burst) / sr) {
        hold = (rng() * 2 - 1) * (0.25 + rng() * rng());
      } else {
        hold *= 0.62;
      }
      buf[i] = hold * burst;
    }

    const f1 = new SVF(2100, 0.9, sr);
    const f2 = new SVF(4300, 0.9, sr);
    const f3 = new SVF(900, 1.0, sr);
    const lp = new SVF(7000, 0.6, sr);
    // Warm up filter state on tail before filtering the full loop
    for (let i = 0; i < Math.min(4000, len); i++) {
      const x = buf[i];
      f1.step(x);
      f2.step(x);
      f3.step(x);
      lp.step(f1.bp + 0.5 * f2.bp + 0.5 * f3.bp);
    }
    for (let i = 0; i < len; i++) {
      const x = buf[i];
      f1.step(x);
      f2.step(x);
      f3.step(x);
      buf[i] = lp.step(f1.bp + 0.5 * f2.bp + 0.5 * f3.bp).lp;
    }
  }

  // Equal-power cosine/sine seam crossfade for click-free looping
  const xfade = Math.min(2400, Math.floor(len * 0.1));
  for (const buf of channels) {
    for (let i = 0; i < xfade; i++) {
      const u = i / xfade;
      const tailIdx = len - xfade + i;
      const headIdx = xfade - 1 - i;
      buf[tailIdx] =
        buf[tailIdx] * Math.cos((u * Math.PI) / 2) +
        buf[headIdx] * Math.sin((u * Math.PI) / 2);
    }
  }
  finalizeChannels(channels, 0.5, { fade: 0, sr });
  return { ch: channels, sr };
}

export const PAD_LIBRARY = {
  strings: {
    f: harm(6),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(6),
        parts: buildHarmonics(
          34,
          (i) =>
            (Math.pow(i, -1.15) *
              (1 + 0.7 * Math.exp(-Math.pow((i * harm(6) - 480) / 260, 2)))) /
            (1 + Math.pow((i * harm(6)) / 3400, 2))
        ),
        bw: 26,
        seed: 11,
        ...opts,
      }),
  },
  low: {
    f: harm(2),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(2),
        parts: buildHarmonics(
          26,
          (i) => Math.pow(i, -1.25) / (1 + Math.pow((i * harm(2)) / 900, 2))
        ),
        bw: 16,
        seed: 12,
        mono: 140,
        ...opts,
      }),
  },
  warm: {
    f: harm(4),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(4),
        parts: buildHarmonics(
          16,
          (i) => Math.pow(i, -1.7) / (1 + Math.pow((i * harm(4)) / 1500, 2))
        ),
        bw: 20,
        seed: 13,
        ...opts,
      }),
  },
  choir: {
    f: harm(6),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(6),
        parts: buildHarmonics(24, formantCurve(harm(6), CHOIR_FORMANTS)),
        bw: 32,
        seed: 14,
        ...opts,
      }),
  },
  oo: {
    f: harm(8),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(8),
        parts: buildHarmonics(14, formantCurve(harm(8), OO_FORMANTS)),
        bw: 34,
        seed: 15,
        noise: (hz) =>
          hz > 300 && hz < 5000 ? 0.0016 * Math.exp(-Math.pow((hz - 2400) / 1500, 2)) : 0,
        ...opts,
      }),
  },
  glass: {
    f: harm(12),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(12),
        parts: [
          [1, 1, 5],
          [2, 0.16, 8],
          [2.71, 0.1, 10],
          [5.15, 0.03, 14],
          [0.5, 0.05, 4],
        ],
        bw: 5,
        seed: 16,
        mono: 60,
        ...opts,
      }),
  },
  organ: {
    f: harm(4),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(4),
        parts: [
          [0.5, 0.34, 8],
          [1, 1, 8],
          [1.5, 0.16, 8],
          [2, 0.62, 8],
          [3, 0.3, 9],
          [4, 0.3, 9],
          [5, 0.07, 9],
          [6, 0.12, 10],
          [8, 0.12, 10],
          [10, 0.03, 10],
          [12, 0.03, 10],
          [16, 0.025, 12],
        ],
        bw: 9,
        seed: 17,
        ...opts,
      }),
  },
  solo: {
    f: harm(6),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(6),
        parts: buildHarmonics(
          30,
          (i) =>
            (Math.pow(i, -0.95) *
              (0.5 +
                Math.exp(-Math.pow((i * harm(6) - 480) / 190, 2)) +
                0.55 * Math.exp(-Math.pow((i * harm(6) - 1150) / 320, 2)))) /
            (1 + Math.pow((i * harm(6)) / 3000, 2))
        ),
        bw: 2.4,
        seed: 18,
        mono: 900,
        noise: (hz) =>
          hz > 400 && hz < 6000 ? 7e-4 * Math.exp(-Math.pow((hz - 2400) / 1500, 2)) : 0,
        ...opts,
      }),
  },
  air: {
    f: harm(12),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(12),
        parts: [
          [1, 1, 60],
          [2, 0.5, 90],
          [3, 0.22, 110],
          [4, 0.16, 130],
          [6, 0.07, 150],
        ],
        bw: 80,
        seed: 19,
        noise: (hz) => 0.008 * Math.exp(-Math.pow((hz - 900) / 900, 2)),
        ...opts,
      }),
  },
  iron: {
    f: harm(3),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(3),
        parts: [
          [1, 1, 12],
          [1.47, 0.5, 14],
          [2.09, 0.5, 12],
          [2.56, 0.3, 12],
          [3.41, 0.2, 14],
          [4.53, 0.1, 14],
          [6.2, 0.05, 16],
        ],
        bw: 12,
        seed: 20,
        ...opts,
      }),
  },
  hum: {
    f: 100,
    make: (opts = {}) =>
      synthPadSpectrum({
        f: 100,
        parts: [
          [1, 1, 1],
          [2, 0.5, 1],
          [3, 0.34, 1],
          [4, 0.2, 1],
          [5, 0.13, 1],
          [6, 0.12, 1],
          [8, 0.06, 1],
          [10, 0.045, 1],
          [12, 0.05, 1],
          [14, 0.03, 1],
          [16, 0.02, 1],
          [20, 0.016, 1],
        ],
        bw: 1,
        seed: 21,
        mono: 10000,
        ...opts,
      }),
  },
  sine: {
    f: harm(8),
    make: (opts = {}) =>
      synthPadSpectrum({
        f: harm(8),
        parts: [[1, 1, 0.2]],
        bw: 0.2,
        seed: 22,
        mono: 10000,
        ...opts,
      }),
  },
  pink: {
    f: 1,
    make: (opts = {}) =>
      synthNoiseSpectrum((hz) => (hz < 20 ? 0 : 1 / Math.sqrt(hz)), { seed: 31, ...opts }),
  },
  brown: {
    f: 1,
    make: (opts = {}) =>
      synthNoiseSpectrum((hz) => (hz < 24 ? 0 : 1 / hz), { seed: 32, ...opts }),
  },
  room: {
    f: 1,
    make: (opts = {}) =>
      synthNoiseSpectrum(
        (hz) =>
          hz < 28
            ? 0
            : (1 / Math.pow(hz, 1.05) / (1 + Math.pow(hz / 900, 2))) *
              (1 + 0.8 * Math.exp(-Math.pow((hz - 210) / 60, 2))),
        { seed: 33, ...opts }
      ),
  },
  hiss: {
    f: 1,
    make: (opts = {}) =>
      synthNoiseSpectrum(
        (hz) => (hz < 300 ? 0 : Math.exp(-Math.pow((hz - 3600) / 2600, 2)) + 0.12),
        { seed: 34, sr: 32000, ...opts }
      ),
  },
  rip: {
    f: 1,
    make: ({ N } = {}) =>
      makeRipLoop({ sr: 48000, sec: N && N <= 4096 ? 0.5 : 2.4 }),
  },
};

const padDataCache = new Map();

export function getPadData(name, { N = 1 << 16 } = {}) {
  const key = `${name}:${N}`;
  if (padDataCache.has(key)) return padDataCache.get(key);
  const spec = PAD_LIBRARY[name];
  if (!spec) return null;
  const res = spec.make({ N });
  const entry = { ch: res.ch, sr: res.sr, f: spec.f };
  padDataCache.set(key, entry);
  return entry;
}

export function clearPadCache() {
  padDataCache.clear();
}
