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
