/**
 * Deterministic physics motion & camera primitives for SuperSlide.
 *
 * Every function is a pure function of time `t` (stateless), making
 * `deck.test.seek()`, reverse playback, and offline frame-by-frame export
 * 100% deterministic.
 */

import { clamp, ease, hash11, lerp, TAU } from "./math.js";

/**
 * Second-order damped spring step response S(tau) for unit step at tau = 0.
 * Covers underdamped (zeta < 1), critically damped (zeta == 1), and
 * overdamped (zeta > 1) regimes cleanly.
 */
export function spring(tau, zeta = 0.65, omega = 18) {
  if (tau <= 0) return 0;
  if (omega <= 0) return 1;
  const z = Math.max(0, zeta);
  if (z < 1 - 1e-6) {
    const wd = omega * Math.sqrt(1 - z * z);
    return (
      1 -
      Math.exp(-z * omega * tau) *
        (Math.cos(wd * tau) + ((z * omega) / wd) * Math.sin(wd * tau))
    );
  }
  if (Math.abs(z - 1) <= 1e-6) {
    return 1 - Math.exp(-omega * tau) * (1 + omega * tau);
  }
  const q = omega * Math.sqrt(z * z - 1);
  const r1 = -z * omega + q;
  const r2 = -z * omega - q;
  return 1 - (r2 * Math.exp(r1 * tau) - r1 * Math.exp(r2 * tau)) / (r2 - r1);
}

/**
 * Exact analytical time derivative d/dtau spring(tau, zeta, omega).
 * Useful for velocity-driven squash & stretch or motion intensity cues.
 */
export function springVel(tau, zeta = 0.65, omega = 18) {
  if (tau <= 0 || omega <= 0) return 0;
  const z = Math.max(0, zeta);
  if (z < 1 - 1e-6) {
    const wd = omega * Math.sqrt(1 - z * z);
    return ((omega * omega) / wd) * Math.exp(-z * omega * tau) * Math.sin(wd * tau);
  }
  if (Math.abs(z - 1) <= 1e-6) {
    return omega * omega * tau * Math.exp(-omega * tau);
  }
  const q = omega * Math.sqrt(z * z - 1);
  const r1 = -z * omega + q;
  const r2 = -z * omega - q;
  return ((r1 * r2) / (r2 - r1)) * (Math.exp(r2 * tau) - Math.exp(r1 * tau));
}

/**
 * Estimate settle time (seconds) after which |1 - spring(t, zeta, omega)| <= eps.
 */
export function springSettle(zeta = 0.65, omega = 18, eps = 0.01, maxSec = 20) {
  if (omega <= 0) return 0;
  const steps = Math.max(1, Math.round(maxSec * 1000));
  let last = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / 1000;
    if (Math.abs(1 - spring(t, zeta, omega)) > eps) last = t;
  }
  return Number(last.toFixed(3));
}

/**
 * Exponentially damped oscillation for impact wobble / micro-ringing.
 */
export function ring(tau, decay = 8, omega = 24) {
  return tau <= 0 ? 0 : Math.exp(-decay * tau) * Math.sin(omega * tau);
}

/**
 * Closed-form LTI spring superposition chasing discrete target keyframes.
 * `keys` is a non-empty array of `[t, value]` or `{ t, v }`, where `value`
 * may be a scalar number or a numeric array (e.g. `[x, y, w, h]`).
 */
export function chase(t, keys, { zeta = 0.65, omega = 20, delay = 0 } = {}) {
  if (!keys || keys.length === 0) return 0;
  const sorted = keys
    .map((entry) =>
      Array.isArray(entry) ? { t: entry[0], v: entry[1] } : { t: entry.t, v: entry.v }
    )
    .sort((a, b) => a.t - b.t);

  const first = sorted[0].v;
  if (Array.isArray(first)) {
    const acc = first.slice();
    for (let i = 1; i < sorted.length; i++) {
      const k = spring(t - (sorted[i].t + delay), zeta, omega);
      if (k === 0) continue;
      const prev = sorted[i - 1].v;
      const cur = sorted[i].v;
      for (let j = 0; j < acc.length; j++) {
        acc[j] += (cur[j] - prev[j]) * k;
      }
    }
    return acc;
  }

  let acc = first;
  for (let i = 1; i < sorted.length; i++) {
    const k = spring(t - (sorted[i].t + delay), zeta, omega);
    if (k !== 0) {
      acc += (sorted[i].v - sorted[i - 1].v) * k;
    }
  }
  return acc;
}

/**
 * Deterministic damped camera impact shake starting at `t0`.
 * Returns `{ x, y, rot }` (strictly zero when `t <= t0`).
 */
export function cameraShake(
  t,
  t0,
  { ampX = 14, ampY = 10, ampRot = 0.008, decay = 9, freq = 26, seed = 1 } = {}
) {
  const tau = t - t0;
  if (tau <= 0) return { x: 0, y: 0, rot: 0 };
  const env = Math.exp(-decay * tau);
  const px = hash11(seed * 17.3 + 1.1) * TAU;
  const py = hash11(seed * 31.7 + 2.3) * TAU;
  const pr = hash11(seed * 47.9 + 3.7) * TAU;
  return {
    x: ampX * env * Math.sin(freq * tau + px),
    y: ampY * env * Math.sin(freq * 1.17 * tau + py),
    rot: ampRot * env * Math.sin(freq * 0.83 * tau + pr),
  };
}

/**
 * Organic dual-sine handheld operator float.
 * Set `weight = 0` during reading holds so motion settles strictly to zero.
 */
export function handFloat(
  t,
  { ampX = 6, ampY = 4, ampRot = 0.0025, speed = 1, weight = 1, seed = 0 } = {}
) {
  if (weight <= 0) return { x: 0, y: 0, rot: 0 };
  const s = t * speed;
  const ox = hash11(seed * 11.7 + 0.3) * TAU;
  const oy = hash11(seed * 23.1 + 0.9) * TAU;
  const or = hash11(seed * 37.5 + 1.7) * TAU;
  const wx = 0.65 * Math.sin(0.73 * s + ox) + 0.35 * Math.sin(1.19 * s + ox * 1.4);
  const wy = 0.65 * Math.sin(0.61 * s + oy) + 0.35 * Math.sin(1.37 * s + oy * 0.7);
  const wr = 0.7 * Math.sin(0.53 * s + or) + 0.3 * Math.sin(1.07 * s + or * 1.2);
  return {
    x: ampX * weight * wx,
    y: ampY * weight * wy,
    rot: ampRot * weight * wr,
  };
}

function normalizeCamKey(k) {
  return {
    t: k.t,
    x: k.x ?? 0,
    y: k.y ?? 0,
    z: k.z ?? 0,
    zoom: k.zoom ?? 1,
    rot: k.rot ?? 0,
    ease: k.ease,
    lead: k.lead,
  };
}

/**
 * Keyframed 2D/3D camera track with optional `lead` anticipation and per-segment easing.
 * Each key: `{ t, x, y, z?, zoom?, rot?, ease?, lead? }`.
 */
export function cameraTrack(t, keys, { defaultEase = ease.io3 } = {}) {
  if (!keys || keys.length === 0) {
    return { x: 0, y: 0, z: 0, zoom: 1, rot: 0 };
  }
  const sorted = keys.map(normalizeCamKey).sort((a, b) => a.t - b.t);
  const first = sorted[0];
  if (t <= first.t || sorted.length === 1) {
    return { x: first.x, y: first.y, z: first.z, zoom: first.zoom, rot: first.rot };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.t) {
    return { x: last.x, y: last.y, z: last.z, zoom: last.zoom, rot: last.rot };
  }

  let idx = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].t && t <= sorted[i + 1].t) {
      idx = i;
      break;
    }
  }
  const k0 = sorted[idx];
  const k1 = sorted[idx + 1];
  const startT =
    typeof k1.lead === "number" && k1.lead > 0
      ? Math.max(k0.t, k1.t - Math.max(0.05, k1.lead))
      : k0.t;
  const span = k1.t - startT;
  const u = span > 1e-6 ? clamp((t - startT) / span) : 1;
  const eFn = k1.ease || defaultEase;
  const e = eFn(u);

  return {
    x: lerp(k0.x, k1.x, e),
    y: lerp(k0.y, k1.y, e),
    z: lerp(k0.z, k1.z, e),
    zoom: lerp(k0.zoom, k1.zoom, e),
    rot: lerp(k0.rot, k1.rot, e),
  };
}

/**
 * Plan deterministic sub-frame deltas for an open-shutter window inside frame step `dt`.
 * `shutter` is the open fraction in `[0, 1]` (e.g. `0.5` equals a 180-degree shutter).
 */
export function planShutterSteps(dt, { shutter = 0.5, samples = 6 } = {}) {
  const frameDt = Math.max(0, dt);
  const frac = clamp(shutter, 0, 1);
  const n = frac <= 0 || frameDt <= 0 ? 1 : Math.max(1, Math.round(samples));
  if (n === 1) {
    return { subSteps: [frameDt], gap: 0, scale: 1, samples: 1, shutter: 0 };
  }
  const openDt = frameDt * frac;
  const subDt = openDt / n;
  const subSteps = new Array(n).fill(subDt);
  const gap = Math.max(0, frameDt - subDt * n);
  return { subSteps, gap, scale: 1 / n, samples: n, shutter: frac };
}

/**
 * Pure eased window inside an absolute or beat-local timestamp `t` (seconds).
 */
export function timelineWindow(t, startSec, durSec, easeFn = ease.io3) {
  const raw = clamp((t - startSec) / Math.max(1e-4, durSec));
  return easeFn(raw);
}

/**
 * Beat-relative second-accurate cue window using `s.at(beatIdx)`.
 * Encourages delay-before-read choreography instead of uniform beat 0..1 fades.
 */
export function cue(s, beatIdx, startSec, durSec, easeFn = ease.io3) {
  const t = typeof s?.at === "function" ? s.at(beatIdx) : (s?.t ?? 0);
  return timelineWindow(t, startSec, durSec, easeFn);
}
