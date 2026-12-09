/**
 * Math, easing, PRNG, and color helpers for SuperSlide.
 */

export const TAU = Math.PI * 2;

export const clamp = (x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a));
export const smoothstep = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const smootherstep = (x) => {
  const t = clamp(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const smoothRange = (a, b, x) => smoothstep(invLerp(a, b, x));

export const ease = {
  lin: (t) => clamp(t),
  in2: (t) => {
    const x = clamp(t);
    return x * x;
  },
  out2: (t) => {
    const x = clamp(t);
    return 1 - (1 - x) * (1 - x);
  },
  in3: (t) => {
    const x = clamp(t);
    return x * x * x;
  },
  out3: (t) => 1 - Math.pow(1 - clamp(t), 3),
  io3: (t) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  },
  in4: (t) => Math.pow(clamp(t), 4),
  out4: (t) => 1 - Math.pow(1 - clamp(t), 4),
  io4: (t) => {
    const x = clamp(t);
    return x < 0.5 ? 8 * x ** 4 : 1 - Math.pow(-2 * x + 2, 4) / 2;
  },
  in5: (t) => Math.pow(clamp(t), 5),
  out5: (t) => 1 - Math.pow(1 - clamp(t), 5),
  inExpo: (t) => {
    const x = clamp(t);
    return x === 0 ? 0 : Math.pow(2, 10 * x - 10);
  },
  outExpo: (t) => {
    const x = clamp(t);
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  },
  ioExpo: (t) => {
    const x = clamp(t);
    if (x === 0) return 0;
    if (x === 1) return 1;
    return x < 0.5
      ? Math.pow(2, 20 * x - 10) / 2
      : (2 - Math.pow(2, -20 * x + 10)) / 2;
  },
  outBack: (t, s = 1.4) => {
    const x = clamp(t) - 1;
    return 1 + (s + 1) * x * x * x + s * x * x;
  },
  inBack: (t, s = 1.4) => {
    const x = clamp(t);
    return (s + 1) * x * x * x - s * x * x;
  },
  spring: (t, freq = 1.6, decay = 5) => {
    const x = clamp(t, 0, 10);
    return 1 - Math.exp(-decay * x) * Math.cos(TAU * freq * x);
  },
};

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
export function prng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic scalar hash in [0, 1). */
export const hash11 = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** 1D smooth value noise in [-1, 1]. */
export const vnoise1d = (x) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash11(i), hash11(i + 1), u) * 2 - 1;
};

/** Frame-rate independent exponential damping factor. */
export const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

/** Parse "#rrggbb" or "#rgb" into [r, g, b] floats in [0, 1]. */
export function hexToRgb(hex) {
  let clean = String(hex).replace("#", "").trim();
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
