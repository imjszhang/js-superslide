/**
 * Procedural audio DSP primitives (zero external MP3/WAV dependencies):
 * - Deterministic xorshift PRNG
 * - State-Variable Filter (LP / BP / HP)
 * - Modal decaying oscillator, swept FM sine, filtered noise burst
 * - DC-blocker & peak normalizer
 * - Procedural stereo hall/room impulse response generator
 */

const TAU = Math.PI * 2;

export function xorshift(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function allocBuffer(sec, channels = 1, sr = 48000) {
  return Array.from({ length: channels }, () => new Float32Array(Math.ceil(sec * sr)));
}

export class SVF {
  constructor(freq = 1000, q = 0.7, sr = 48000) {
    this.ic1 = 0;
    this.ic2 = 0;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
    this.sr = sr;
    if (freq) this.set(freq, q);
  }

  set(freq, q = 0.7) {
    const g = Math.tan((Math.PI * Math.min(freq, this.sr * 0.45)) / this.sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  step(v0) {
    const v3 = v0 - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = v0 - this.k * v1 - v2;
    return this;
  }
}

/** Add a decaying sinusoidal partial into `buf`. */
export function addPartial(buf, freq, amp, decaySec, { at = 0, ph = 0, atk = 0, sr = 48000 } = {}) {
  if (freq > sr * 0.42 || freq < 8) return;
  const start = Math.floor(at * sr);
  const len = buf.length;
  const dec = Math.exp(-6.91 / Math.max(0.001, decaySec * sr));
  const w = (TAU * freq) / sr;
  let env = 1;
  const atkN = Math.floor(atk * sr);
  for (let i = 0; start + i < len; i++) {
    const a = atkN > 0 && i < atkN ? i / atkN : 1;
    buf[start + i] += Math.sin(ph + i * w) * amp * env * a;
    env *= dec;
    if (env < 1e-5) break;
  }
}

/** Add a frequency-and-amplitude swept sine wave into `buf`. */
export function addSweep(buf, at, dur, freqFn, ampFn, { sr = 48000, ph = 0 } = {}) {
  const start = Math.floor(at * sr);
  const count = Math.floor(dur * sr);
  let phase = ph;
  for (let i = 0; i < count && start + i < buf.length; i++) {
    const u = i / Math.max(1, count - 1);
    const f = freqFn(u);
    phase += (TAU * f) / sr;
    buf[start + i] += Math.sin(phase) * ampFn(u);
  }
}

/** Add a time-varying SVF-filtered noise burst into `buf`. */
export function addNoiseBurst(
  buf,
  rng,
  at,
  dur,
  mode,
  freqFn,
  qFn,
  ampFn,
  { sr = 48000 } = {}
) {
  const svf = new SVF(1000, 1, sr);
  const start = Math.floor(at * sr);
  const count = Math.floor(dur * sr);
  for (let i = 0; i < count && start + i < buf.length; i++) {
    const u = i / Math.max(1, count - 1);
    svf.set(freqFn(u), qFn(u));
    svf.step(rng() * 2 - 1);
    const sample = mode === "lp" ? svf.lp : mode === "hp" ? svf.hp : svf.bp;
    buf[start + i] += sample * ampFn(u);
  }
}

/** DC-block, fade edges, and peak-normalize channels to `targetPeak`. */
export function finalizeChannels(channels, targetPeak = 0.85, { fade = 0.004, sr = 48000, dc = true } = {}) {
  let peak = 0;
  for (const ch of channels) {
    if (dc) {
      let x1 = 0;
      let y1 = 0;
      const r = 1 - (TAU * 18) / sr;
      for (let i = 0; i < ch.length; i++) {
        const y = ch[i] - x1 + r * y1;
        x1 = ch[i];
        y1 = y;
        ch[i] = y;
      }
    }
    const fadeN = Math.min(Math.floor(fade * sr), Math.floor(ch.length / 2));
    for (let i = 0; i < fadeN; i++) {
      const w = i / fadeN;
      ch[i] *= w;
      ch[ch.length - 1 - i] *= w;
    }
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak;
    for (const ch of channels) {
      for (let i = 0; i < ch.length; i++) ch[i] *= scale;
    }
  }
  return channels;
}

/** Generate a lightweight stereo reverb impulse response. */
export function makeReverbIR(sec = 1.8, { seed = 7, damp = 3.2, sr = 44100 } = {}) {
  const rng = xorshift(seed);
  const len = Math.floor(sec * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const fl = new SVF(5200, 0.7, sr);
  const fr = new SVF(5200, 0.7, sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.exp(-t * damp) * Math.min(1, t / 0.015);
    L[i] = fl.step((rng() * 2 - 1) * env).lp;
    R[i] = fr.step((rng() * 2 - 1) * env).lp;
  }
  finalizeChannels([L, R], 0.45, { fade: 0.01, sr });
  return { ch: [L, R], sr };
}

/**
 * Stochastic micro-impulse crinkle burst filtered through three parallel bandpass SVFs
 * and an 8.2 kHz smoothing lowpass (used for paper, crease, page, and slam textures).
 */
export function addCrinkle(
  buf,
  rng,
  at,
  dur,
  count,
  timeFn,
  amp,
  lowHz = 1500,
  highHz = 6500,
  { sr = 48000 } = {}
) {
  const len = Math.ceil(dur * sr) + Math.ceil(0.04 * sr);
  const tmp = new Float32Array(len);
  const activeSpan = Math.max(1, Math.floor(dur * sr));
  for (let i = 0; i < count; i++) {
    const pos = Math.floor(Math.max(0, Math.min(0.9999, timeFn(rng()))) * activeSpan);
    const val = Math.pow(rng(), 3.2) * (rng() < 0.5 ? -1 : 1);
    const gLen = 6 + Math.floor(rng() * rng() * 150);
    for (let b = 0; b < gLen && pos + b < len; b++) {
      tmp[pos + b] += val * (rng() * 2 - 1) * (1 - b / gLen);
    }
  }
  const f1 = new SVF(lowHz + (highHz - lowHz) * 0.12, 1.2, sr);
  const f2 = new SVF(lowHz + (highHz - lowHz) * 0.45, 1.4, sr);
  const f3 = new SVF(highHz, 1.0, sr);
  const lp = new SVF(8200, 0.6, sr);
  const start = Math.floor(at * sr);
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const x = tmp[i];
    f1.step(x);
    f2.step(x);
    f3.step(x);
    lp.step(f1.bp * 0.9 + f2.bp * 0.8 + f3.bp * 0.45);
    buf[start + i] += amp * lp.lp;
  }
}

const twiddleCache = new Map();
function getTwiddle(N) {
  let entry = twiddleCache.get(N);
  if (entry) return entry;
  const half = N >> 1;
  const c = new Float32Array(half);
  const s = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const a = (TAU * i) / N;
    c[i] = Math.cos(a);
    s[i] = Math.sin(a);
  }
  entry = { c, s };
  twiddleCache.set(N, entry);
  return entry;
}

/**
 * In-place radix-2 Cooley-Tukey FFT on power-of-two real/imag Float32Arrays.
 */
export function fft(re, im) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  const { c, s } = getTwiddle(N);
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const step = N / size;
    for (let i = 0; i < N; i += size) {
      for (let k = 0, tw = 0; k < half; k++, tw += step) {
        const i0 = i + k;
        const i1 = i0 + half;
        const wr = c[tw];
        const wi = s[tw];
        const tr = re[i1] * wr - im[i1] * wi;
        const ti = re[i1] * wi + im[i1] * wr;
        re[i1] = re[i0] - tr;
        im[i1] = im[i0] - ti;
        re[i0] += tr;
        im[i0] += ti;
      }
    }
  }
}

/**
 * Synthesize a seamless periodic stereo loop [L, R] from a half-spectrum magnitude array.
 * Bins below `mono` Hz share phase for solid mono low end; higher bins are stereo-decorrelated.
 */
export function synthFromSpectrum(mag, { seed = 1, sr = 32000, rms = 0.1, mono = 170 } = {}) {
  const half = mag.length;
  const N = half * 2;
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  const rng = xorshift(seed);
  const monoBin = Math.floor((mono / sr) * N);
  for (let k = 1; k < half; k++) {
    const m = mag[k];
    if (m > 1e-9) {
      const ph1 = rng() * TAU;
      const ph2 = k < monoBin ? ph1 : rng() * TAU;
      const xr = m * Math.cos(ph1);
      const xi = m * Math.sin(ph1);
      const yr = m * Math.cos(ph2);
      const yi = m * Math.sin(ph2);
      re[k] = xr - yi;
      im[k] = xi + yr;
      re[N - k] = xr + yi;
      im[N - k] = -xi + yr;
    }
  }
  fft(re, im);
  for (const ch of [re, im]) {
    let sumSq = 0;
    for (let i = 0; i < N; i++) sumSq += ch[i] * ch[i];
    const scale = rms / Math.sqrt(sumSq / N || 1);
    for (let i = 0; i < N; i++) ch[i] *= scale;
  }
  return { ch: [re, im], sr };
}

/**
 * PADsynth harmonic texture generator: Gaussian-broadened partials + optional noise floor.
 */
export function synthPadSpectrum({
  f,
  parts,
  bw = 30,
  seed = 1,
  N = 1 << 16,
  sr = 32000,
  mono = 170,
  noise = null,
  rms = 0.1,
}) {
  const half = N >> 1;
  const mag = new Float32Array(half);
  const df = sr / N;
  for (const [ratio, amp, cents] of parts) {
    const freq = f * ratio;
    if (freq > sr * 0.46) continue;
    const widthBins = Math.max(df * 0.8, ((Math.pow(2, (cents ?? bw) / 1200) - 1) * freq) / 2) / df;
    const centerBin = freq / df;
    const b0 = Math.max(1, Math.floor(centerBin - 4 * widthBins));
    const b1 = Math.min(half - 1, Math.ceil(centerBin + 4 * widthBins));
    const norm = amp / Math.sqrt(widthBins);
    for (let b = b0; b <= b1; b++) {
      const d = (b - centerBin) / widthBins;
      mag[b] += norm * Math.exp(-d * d);
    }
  }
  if (noise) {
    for (let b = 1; b < half; b++) mag[b] += noise(b * df);
  }
  return synthFromSpectrum(mag, { seed, sr, mono, rms });
}

/**
 * Colored noise periodic stereo loop generator from a frequency-response function `shapeFn(hz)`.
 */
export function synthNoiseSpectrum(
  shapeFn,
  { N = 1 << 16, seed = 1, sr = 32000, mono = 60, rms = 0.1 } = {}
) {
  const half = N >> 1;
  const mag = new Float32Array(half);
  const df = sr / N;
  for (let b = 1; b < half; b++) mag[b] = shapeFn(b * df);
  return synthFromSpectrum(mag, { seed, sr, mono, rms });
}

/**
 * Stereo room/hall impulse response generator with pre-delay, frequency-dependent damping,
 * early discrete reflections, and DC blocking.
 */
export function makeRoomIR(
  sec = 0.55,
  { seed = 72, pre = 0.004, damp = 2, bright = 0.8, early = 14, sr = 44100 } = {}
) {
  const len = Math.max(64, Math.floor(sec * sr));
  const channels = [new Float32Array(len), new Float32Array(len)];
  const preN = Math.min(len - 1, Math.floor(pre * sr));
  for (let c = 0; c < 2; c++) {
    const rng = xorshift(seed + c * 7);
    const buf = channels[c];
    let h = 0;
    let d = 0;
    const span = Math.max(1, len - preN);
    for (let m = preN; m < len; m++) {
      const g = (m - preN) / span;
      const b = Math.max(0.01, Math.min(1, 0.62 * bright * Math.exp(-damp * g) + 0.03));
      h += (rng() * 2 - 1 - h) * b;
      d += (h - d) * Math.min(1, b * 1.6);
      const atk = Math.min(1, (m - preN) / (0.012 * sr));
      buf[m] = (d * Math.exp(-6.2 * g) * atk) / Math.sqrt(b);
    }
    for (let m = 0; m < early; m++) {
      const pos = Math.floor((0.004 + 0.05 * Math.pow(rng(), 1.3)) * sr);
      if (pos < len) {
        buf[pos] += (rng() < 0.5 ? -1 : 1) * 0.5 * Math.exp(-m * 0.12);
      }
    }
    let x1 = 0;
    let y1 = 0;
    for (let m = 0; m < len; m++) {
      const g = buf[m];
      const v = g - x1 + 0.985 * y1;
      x1 = g;
      y1 = v;
      buf[m] = v;
    }
  }
  finalizeChannels(channels, 0.45, { fade: 0.008, sr, dc: false });
  return { ch: channels, sr };
}
