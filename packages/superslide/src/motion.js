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

/**
 * Uniform cubic Catmull-Rom spline interpolation for numbers or numeric arrays.
 */
export function catmullRom(p0, p1, p2, p3, t) {
  const u = clamp(t, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  const eval1 = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
  if (Array.isArray(p1)) {
    const out = new Array(p1.length);
    for (let i = 0; i < p1.length; i++) {
      out[i] = eval1(p0[i], p1[i], p2[i], p3[i]);
    }
    return out;
  }
  return eval1(p0, p1, p2, p3);
}

/**
 * Staggered eased or second-order spring cascade for element \`index\` of \`count\`.
 */
export function staggeredCue(
  t,
  index,
  count,
  { start = 0, step = 0.12, span = null, dur = 0.85, easeFn = ease.out3, springOpts = null } = {}
) {
  const n = Math.max(1, count);
  const idx = clamp(index, 0, n - 1);
  const onset =
    start + (typeof span === "number" && n > 1 ? (idx / (n - 1)) * span : idx * step);
  if (springOpts) {
    return spring(t - onset, springOpts.zeta ?? 0.68, springOpts.omega ?? 16);
  }
  return timelineWindow(t, onset, dur, easeFn);
}

/**
 * Declarative overlapping sub-event map inside a single beat.
 * Each track entry may be \`[start, dur, easeFn?]\` or \`{ at, dur?, ease?, zeta?, omega? }\`.
 */
export function beatTimeline(t, tracks = {}) {
  const out = {};
  for (const [name, spec] of Object.entries(tracks)) {
    if (Array.isArray(spec)) {
      const [start = 0, dur = 1, fn = ease.io3] = spec;
      out[name] = timelineWindow(t, start, dur, fn);
    } else if (spec && typeof spec === "object") {
      const start = spec.at ?? spec.start ?? 0;
      if (typeof spec.zeta === "number" || typeof spec.omega === "number") {
        out[name] = spring(t - start, spec.zeta ?? 0.68, spec.omega ?? 16);
      } else {
        out[name] = timelineWindow(t, start, spec.dur ?? 1, spec.ease ?? ease.io3);
      }
    } else {
      out[name] = 0;
    }
  }
  return out;
}

/**
 * Deterministic closed-form parabolic drop with damped elastic floor rebounds and ground slide.
 * 100% stateless for exact \`deck.test.seek()\`, reverse scrub, and shutter-blur exports.
 */
export function ballisticBounce(
  tau,
  {
    pos0 = [0, 1, 0],
    vel0 = [-1.5, 0.5, 0],
    gravity = 9.8,
    floorY = 0.05,
    restitution = 0.45,
    friction = 2.6,
    maxBounces = 3,
  } = {}
) {
  const t = Math.max(0, tau);
  const g = Math.max(0.01, gravity);
  const e = clamp(restitution, 0, 0.95);
  const f = Math.max(0, friction);
  let x = pos0[0];
  let y = Math.max(floorY, pos0[1]);
  let z = pos0[2];
  let vx = vel0[0];
  let vy = vel0[1];
  let vz = vel0[2];
  let rem = t;
  let bounces = 0;

  for (let b = 0; b <= maxBounces; b++) {
    const h = Math.max(0, y - floorY);
    const disc = Math.max(0, vy * vy + 2 * g * h);
    const tHit = (vy + Math.sqrt(disc)) / g;
    if (rem < tHit || tHit <= 1e-5) {
      x += vx * rem;
      y = Math.max(floorY, y + vy * rem - 0.5 * g * rem * rem);
      z += vz * rem;
      vy -= g * rem;
      return { x, y, z, vx, vy, vz, bounces, settled: false, air: true };
    }
    x += vx * tHit;
    z += vz * tHit;
    y = floorY;
    const vImpact = Math.sqrt(disc);
    rem -= tHit;
    bounces++;
    vx *= 1 - Math.min(0.45, e * 0.25 + 0.12);
    vz *= 1 - Math.min(0.45, e * 0.25 + 0.12);
    vy = vImpact * e;
    if (vy < 0.12 || b === maxBounces) {
      const slideDist = f > 1e-4 ? (1 - Math.exp(-f * rem)) / f : rem;
      const dampVel = f > 1e-4 ? Math.exp(-f * rem) : 1;
      return {
        x: x + vx * slideDist,
        y: floorY,
        z: z + vz * slideDist,
        vx: vx * dampVel,
        vy: 0,
        vz: vz * dampVel,
        bounces,
        settled: true,
        air: false,
      };
    }
  }
  return { x, y: floorY, z, vx: 0, vy: 0, vz: 0, bounces, settled: true, air: false };
}

/**
 * Exact damped pendulum angle (radians) with optional continuous gentle harmonic drive.
 */
export function dampedPendulum(
  tau,
  { angle0 = 0.5, length = 1.0, gravity = 9.8, damping = 1.4, driveAmp = 0, driveFreq = 1.2, phase = 0 } = {}
) {
  const t = Math.max(0, tau);
  const w0 = Math.sqrt(Math.max(0.01, gravity) / Math.max(0.05, length));
  const wd = Math.sqrt(Math.max(0.01, w0 * w0 - damping * damping));
  const free = angle0 * Math.exp(-damping * t) * (Math.cos(wd * t) + (damping / wd) * Math.sin(wd * t));
  const drive = driveAmp ? driveAmp * Math.sin(TAU * driveFreq * t + phase) : 0;
  return free + drive;
}

function resolveFocusPoint(focus, fallback) {
  if (!focus) return fallback;
  if (Array.isArray(focus)) return focus;
  if (focus.isObject3D && focus.position) {
    return [focus.position.x, focus.position.y, focus.position.z];
  }
  if (typeof focus.x === "number") return [focus.x, focus.y ?? 0, focus.z ?? 0];
  return fallback;
}

function applyTransitionShot(base, spec, rawT, invertWeight) {
  if (!spec || typeof spec !== "object") return base;
  const win = Array.isArray(spec.window) ? spec.window : [0, 1];
  const w0 = Number.isFinite(win[0]) ? win[0] : 0;
  const w1 = Number.isFinite(win[1]) ? win[1] : 1;
  const span = Math.max(1e-5, w1 - w0);
  const norm = clamp((rawT - w0) / span, 0, 1);
  const eFn = typeof spec.ease === "function" ? spec.ease : ease.io3;
  const k = clamp(eFn(norm), 0, 1);
  const weight = invertWeight ? 1 - k : k;
  if (weight <= 0) return base;

  const hasTarget = Array.isArray(spec.target);
  const goalTarget = hasTarget
    ? spec.target.slice()
    : [
        base.target[0] + (spec.offsetTarget?.[0] ?? 0),
        base.target[1] + (spec.offsetTarget?.[1] ?? 0),
        base.target[2] + (spec.offsetTarget?.[2] ?? 0),
      ];

  let goalPos = Array.isArray(spec.pos)
    ? spec.pos.slice()
    : [
        base.pos[0] + (spec.offsetPos?.[0] ?? 0),
        base.pos[1] + (spec.offsetPos?.[1] ?? 0),
        base.pos[2] + (spec.offsetPos?.[2] ?? 0),
      ];

  const goalLogDist =
    typeof spec.logDist === "number"
      ? Math.max(1e-3, spec.logDist)
      : typeof spec.logDistScale === "number"
        ? Math.max(1e-3, spec.logDistScale)
        : 1;
  if (Array.isArray(spec.pos) && Math.abs(goalLogDist - 1) > 1e-4) {
    goalPos = [
      goalTarget[0] + (goalPos[0] - goalTarget[0]) * goalLogDist,
      goalTarget[1] + (goalPos[1] - goalTarget[1]) * goalLogDist,
      goalTarget[2] + (goalPos[2] - goalTarget[2]) * goalLogDist,
    ];
  }

  let pos = [
    lerp(base.pos[0], goalPos[0], weight),
    lerp(base.pos[1], goalPos[1], weight),
    lerp(base.pos[2], goalPos[2], weight),
  ];
  const target = [
    lerp(base.target[0], goalTarget[0], weight),
    lerp(base.target[1], goalTarget[1], weight),
    lerp(base.target[2], goalTarget[2], weight),
  ];
  if (!Array.isArray(spec.pos) && typeof spec.logDistScale === "number" && Math.abs(goalLogDist - 1) > 1e-4) {
    const ds = Math.exp(lerp(0, Math.log(goalLogDist), weight));
    pos = [
      target[0] + (pos[0] - target[0]) * ds,
      target[1] + (pos[1] - target[1]) * ds,
      target[2] + (pos[2] - target[2]) * ds,
    ];
  }

  const goalFov = typeof spec.fov === "number" ? spec.fov : base.fov + (spec.offsetFov ?? 0);
  const goalRoll = typeof spec.roll === "number" ? spec.roll : base.roll + (spec.offsetRoll ?? 0);
  const goalAperture = typeof spec.aperture === "number" ? spec.aperture : base.aperture;
  const goalMaxBlur = typeof spec.maxBlur === "number" ? spec.maxBlur : base.maxBlur;
  const goalFocus = spec.focus !== undefined ? resolveFocusPoint(spec.focus, goalTarget) : hasTarget || spec.offsetTarget ? goalTarget : base.focus;

  return {
    pos,
    target,
    fov: lerp(base.fov, goalFov, weight),
    roll: lerp(base.roll, goalRoll, weight),
    aperture: lerp(base.aperture, goalAperture, weight),
    maxBlur: lerp(base.maxBlur, goalMaxBlur, weight),
    focus: [
      lerp(base.focus[0], goalFocus[0], weight),
      lerp(base.focus[1], goalFocus[1], weight),
      lerp(base.focus[2], goalFocus[2], weight),
    ],
  };
}

/**
 * Evaluate a deterministic beat-indexed cinema camera director track with Catmull-Rom spline motion,
 * logarithmic distance pulls (\`logDist\`), FOV & roll interpolation, optional stateless \`enter\`/\`exit\`
 * transition camera segments anchored cleanly to the live beat state, and automatic Euclidean \`focusDist\`.
 */
export function evalDirector(s, shots = [], { beats = null, spline = true, enter = null, exit = null } = {}) {
  if (!shots || shots.length === 0) {
    return { pos: [0, 1.5, 6], target: [0, 1, 0], fov: 36, roll: 0, aperture: 0, focusDist: 6, maxBlur: 0.0085 };
  }
  const beatOffsets = [0];
  const beatCount = Array.isArray(beats) ? beats.length : 12;
  for (let i = 0; i < beatCount; i++) {
    const b = Array.isArray(beats) ? beats[i] : null;
    const len = b ? Math.max(0.1, (b.delay || 0) + (b.dur || 0) + (b.hold || 0)) : 8.0;
    beatOffsets.push(beatOffsets[i] + len);
  }
  const toTime = (sh) => {
    if (typeof sh.t === "number") return sh.t;
    const bi = clamp(Math.floor(sh.beat ?? 0), 0, beatOffsets.length - 1);
    return beatOffsets[bi] + (sh.at ?? 0);
  };
  const keys = shots
    .map((sh) => ({
      ...sh,
      _t: toTime(sh),
      pos: sh.pos || [0, 1.5, 6],
      target: sh.target || [0, 1, 0],
      fov: sh.fov ?? 36,
      roll: sh.roll ?? 0,
      aperture: sh.aperture ?? 0,
      maxBlur: sh.maxBlur ?? 0.0085,
      logDist: Math.max(1e-3, sh.logDist ?? 1),
    }))
    .sort((a, b) => a._t - b._t);

  const curBeat = clamp(Math.floor(s?.beat ?? 0), 0, beatOffsets.length - 1);
  const curAt = typeof s?.at === "function" ? Math.max(0, s.at(curBeat)) : (s?.t ?? 0);
  const now = beatOffsets[curBeat] + curAt;

  let pos, target, fov, roll, aperture, maxBlur, focus;
  if (now <= keys[0]._t || keys.length === 1) {
    const k = keys[0];
    pos = k.pos.slice();
    target = k.target.slice();
    fov = k.fov;
    roll = k.roll;
    aperture = k.aperture;
    maxBlur = k.maxBlur;
    focus = resolveFocusPoint(k.focus, target);
    if (k.logDist !== 1) {
      pos = [
        target[0] + (pos[0] - target[0]) * k.logDist,
        target[1] + (pos[1] - target[1]) * k.logDist,
        target[2] + (pos[2] - target[2]) * k.logDist,
      ];
    }
  } else if (now >= keys[keys.length - 1]._t) {
    const k = keys[keys.length - 1];
    pos = k.pos.slice();
    target = k.target.slice();
    fov = k.fov;
    roll = k.roll;
    aperture = k.aperture;
    maxBlur = k.maxBlur;
    focus = resolveFocusPoint(k.focus, target);
    if (k.logDist !== 1) {
      pos = [
        target[0] + (pos[0] - target[0]) * k.logDist,
        target[1] + (pos[1] - target[1]) * k.logDist,
        target[2] + (pos[2] - target[2]) * k.logDist,
      ];
    }
  } else {
    let i1 = 0;
    for (let i = 0; i < keys.length - 1; i++) {
      if (now >= keys[i]._t && now <= keys[i + 1]._t) {
        i1 = i;
        break;
      }
    }
    const k0 = keys[Math.max(0, i1 - 1)];
    const k1 = keys[i1];
    const k2 = keys[i1 + 1];
    const k3 = keys[Math.min(keys.length - 1, i1 + 2)];
    const raw = (now - k1._t) / Math.max(1e-5, k2._t - k1._t);
    const eFn = k2.ease || ease.io3;
    const u = eFn(clamp(raw, 0, 1));

    pos = spline
      ? catmullRom(k0.pos, k1.pos, k2.pos, k3.pos, u)
      : [lerp(k1.pos[0], k2.pos[0], u), lerp(k1.pos[1], k2.pos[1], u), lerp(k1.pos[2], k2.pos[2], u)];
    target = spline
      ? catmullRom(k0.target, k1.target, k2.target, k3.target, u)
      : [lerp(k1.target[0], k2.target[0], u), lerp(k1.target[1], k2.target[1], u), lerp(k1.target[2], k2.target[2], u)];

    const distScale = Math.exp(lerp(Math.log(k1.logDist), Math.log(k2.logDist), u));
    if (Math.abs(distScale - 1) > 1e-4) {
      pos = [
        target[0] + (pos[0] - target[0]) * distScale,
        target[1] + (pos[1] - target[1]) * distScale,
        target[2] + (pos[2] - target[2]) * distScale,
      ];
    }
    fov = lerp(k1.fov, k2.fov, u);
    roll = lerp(k1.roll, k2.roll, u);
    aperture = lerp(k1.aperture, k2.aperture, u);
    maxBlur = lerp(k1.maxBlur, k2.maxBlur, u);
    const f1 = resolveFocusPoint(k1.focus, k1.target);
    const f2 = resolveFocusPoint(k2.focus, k2.target);
    focus = [lerp(f1[0], f2[0], u), lerp(f1[1], f2[1], u), lerp(f1[2], f2[2], u)];
  }

  let state = { pos, target, fov, roll, aperture, maxBlur, focus };
  const sEnter = typeof s?.enter === "number" ? s.enter : 1;
  const sExit = typeof s?.exit === "number" ? s.exit : 0;
  if (enter && sEnter < 1) {
    state = applyTransitionShot(state, enter, sEnter, true);
  }
  if (exit && sExit > 0) {
    state = applyTransitionShot(state, exit, sExit, false);
  }

  const focusDist = Math.max(
    0.25,
    Math.hypot(state.pos[0] - state.focus[0], state.pos[1] - state.focus[1], state.pos[2] - state.focus[2])
  );
  return { ...state, focusDist };
}
