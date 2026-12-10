/**
 * Core SuperSlide Deck runtime (createDeck):
 * - Scene / Beat state machine with reverse playback, delay, hold, auto-advance
 * - Managed GPU FBO parking + background shader pre-warming (warmAll)
 * - Adaptive resolution scaling (1.0 -> 0.84 -> 0.70 -> 0.58)
 * - Live snapshot capture (640x360) for gallery/overview reuse
 * - Configurable bottom-right animated HUD page indicator
 * - Pointer & touch gesture routing (delegating to scene.pointer() first)
 * - Deterministic Headless Test API: deck.test.{resize, draw, seek, trans, perf}
 */

import * as THREE from "three";
import { clamp, damp, ease } from "./math.js";
import { planShutterSteps } from "./motion.js";
import { createGfx } from "./gfx.js";
import {
  createFontRegistry,
  DEFAULT_FONT_FACES,
  loadFonts,
} from "./fonts.js";
import { createTypography } from "./text.js";
import { createViewport, Overlay } from "./viewport.js";
import {
  Rect,
  SelectBox,
  FocusMarker,
  SELECT_COLOR,
  projectRect,
  createCanvasTexture,
  createSurfaceTexture,
  drawEngravedText,
  createTextSDF,
} from "./primitives.js";
import { createNoopAudio, renderAudioMix } from "./audio/index.js";
import { fade as defaultFade } from "./transitions/fade.js";
import { resolveCarryRect } from "./transitions/carry.js";
import { createStage } from "./stage.js";

export async function createDeck({
  canvas,
  scenes,
  transitions = {},
  headless = false,
  qs = new URLSearchParams(),
  makeAudio = null,
  fonts = null,
  hud = true,
  baseWidth = 1920,
  baseHeight = 1080,
} = {}) {
  const fontPresets = createFontRegistry(fonts?.presets);
  const fontFaces = fonts?.faces || DEFAULT_FONT_FACES;
  await loadFonts({ baseUrl: fonts?.baseUrl || "fonts/", faces: fontFaces });

  const gfx = createGfx(canvas, { headless });
  const view = createViewport(baseWidth, baseHeight);
  let ppu = 1;
  const type = createTypography(gfx, () => ppu, fontPresets);
  const audio = (makeAudio || createNoopAudio)();

  const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: baseWidth / 2, py: baseHeight / 2, down: false };

  const allTransitions = { fade: defaultFade, ...transitions };

  const ctx = {
    THREE,
    gfx,
    view,
    type,
    audio,
    mouse,
    Rect,
    SelectBox,
    FocusMarker,
    rectOf: projectRect,
    projectRect,
    createCanvasTexture,
    createSurfaceTexture,
    drawEngravedText,
    createTextSDF,
    SELECT: SELECT_COLOR,
    headless,
    assets: (typeof window !== "undefined" && window.__ASSETS) || {},
    overlay: () => new Overlay(gfx, view),
    stage: (opts) => createStage(ctx, opts),
    text: (str, opts) => type.block(str, opts),
    sfx: (name, opts) => {
      if (!audio.quiet) audio.hit(name, opts);
    },
    asset: (name) =>
      (typeof window !== "undefined" && window.__ASSETS && window.__ASSETS[name]) ||
      "assets/" + name,
    snapshots: {},
    deck: null,
  };

  const rtA = gfx.target({});
  const rtB = gfx.target({});
  const rtOut = gfx.target({});

  class SceneSlot {
    constructor(def, index) {
      this.def = def;
      this.i = index;
      this.inst = null;
      this.ready = false;
      const n = def.beats.length;
      this.s = {
        t: 0,
        dt: 0,
        beat: 0,
        p: new Array(n).fill(0),
        _since: new Array(n).fill(0),
        n,
        enter: 1,
        exit: 0,
        dir: 1,
        mouse,
        view,
        q: 1,
        at: (idx) => this.s.p[idx] * def.beats[idx].dur,
        k: (idx, t0, t1, easeFn = ease.io3) =>
          easeFn(clamp((this.s.p[idx] * def.beats[idx].dur - t0) / Math.max(1e-4, t1 - t0))),
        since: (idx) => this.s._since[idx],
      };
    }

    async init() {
      if (this.ready) return;
      if (this._init) return this._init;
      this._init = (async () => {
        gfx.owner = this;
        let inst;
        try {
          inst = this.def.create(ctx);
          const pending = inst.init && inst.init();
          gfx.owner = null;
          if (pending) await pending;
        } finally {
          gfx.owner = null;
        }
        this.inst = inst;
        this.ready = true;
      })();
      return this._init;
    }

    park(parked) {
      if (!this.ready || headless || this.parked === parked) return;
      this.parked = parked;
      gfx.park(this, parked);
      if (!parked && this.inst.resize) this.inst.resize();
    }

    reset(beat = 0, settled = false) {
      const s = this.s;
      s.t = 0;
      s.beat = beat;
      s.enter = 1;
      s.exit = 0;
      for (let i = 0; i < s.n; i++) {
        s.p[i] = settled && i <= beat ? 1 : 0;
        s._since[i] = settled && i <= beat ? 30 : 0;
      }
    }

    step(dt) {
      const s = this.s;
      const beats = this.def.beats;
      s.dt = dt;
      s.t += dt;
      for (let i = 0; i < s.n; i++) {
        if (i <= s.beat) {
          const delay = beats[i].delay || 0;
          s._since[i] += dt;
          if (s._since[i] >= delay) {
            s.p[i] = Math.min(1, s.p[i] + (dt / Math.max(1e-4, beats[i].dur)) * (i < s.beat ? 3 : 1));
          }
        } else {
          s._since[i] = 0;
          s.p[i] = Math.max(0, s.p[i] - (dt / Math.max(1e-4, beats[i].dur)) * 2.4);
        }
      }
      this.inst.update(s);
    }

    render(out, extra = null) {
      const s = this.s;
      s._wantDepth = Boolean(extra?.wantDepth);
      s.liveTarget = extra?.liveTarget ?? null;
      s.transP = extra?.transP ?? null;
      s.isPreview = Boolean(extra?.isPreview);
      try {
        this.inst.render(out, s, extra || undefined);
      } finally {
        s._wantDepth = false;
      }
    }
  }

  const slots = scenes.map((def, idx) => new SceneSlot(def, idx));
  let cur = -1;
  let trans = null;
  let previewCacheKey = "";
  let renderingPreview = false;

  function resolvePreviewSpec(slot) {
    const raw = slot?.def?.livePreview;
    if (!raw) return null;
    const cfg = typeof raw === "string" ? { target: raw } : raw;
    const ref = cfg.target;
    let targetIdx = -1;
    if (ref === "next") targetIdx = slot.i + 1;
    else if (ref === "prev") targetIdx = slot.i - 1;
    else if (typeof ref === "number") targetIdx = ref;
    else if (typeof ref === "string") targetIdx = scenes.findIndex((sc) => sc.id === ref);
    if (targetIdx < 0 || targetIdx >= slots.length || targetIdx === slot.i) return null;
    return {
      slot: slots[targetIdx],
      beat: Math.max(0, Math.min(cfg.beat ?? 0, slots[targetIdx].s.n - 1)),
      t: Math.max(0, cfg.t ?? 0),
      live: Boolean(cfg.live),
    };
  }

  async function ensurePreviewReady(slot) {
    const spec = resolvePreviewSpec(slot);
    if (!spec) return;
    await spec.slot.init();
    spec.slot.park(false);
    previewCacheKey = "";
  }

  function renderPreviewTexture(slot, dt = 0) {
    const spec = resolvePreviewSpec(slot);
    if (!spec || renderingPreview || !spec.slot.ready || spec.slot.parked) return null;
    const peer = spec.slot;
    const key = `${peer.i}:${spec.beat}:${spec.t}:${rtB.width}x${rtB.height}`;
    if (!spec.live && previewCacheKey === key) {
      return rtB.texture;
    }
    renderingPreview = true;
    try {
      if (!spec.live || previewCacheKey !== `${peer.i}:live:${spec.beat}:${rtB.width}x${rtB.height}`) {
        peer.reset(spec.beat, spec.beat > 0);
        if (peer.inst.enter) peer.inst.enter(peer.s);
        if (spec.t > 0) {
          const stepDt = 1 / 60;
          for (let acc = 0; acc < spec.t; acc += stepDt) {
            peer.step(Math.min(stepDt, spec.t - acc));
          }
        } else {
          peer.step(1e-4);
        }
      } else if (dt > 0) {
        peer.s.t += dt;
        peer.s.dt = dt;
        peer.inst.update(peer.s);
      }
      peer.render(rtB, null);
      previewCacheKey = spec.live ? `${peer.i}:live:${spec.beat}:${rtB.width}x${rtB.height}` : key;
      return rtB.texture;
    } finally {
      renderingPreview = false;
    }
  }
  let black = 0;
  let blackTarget = 0;
  let autoPlay = false;
  let muted = false;
  let elapsed = 0;
  let lastRaf = 0;
  let quality = 1;
  let paused = false;
  let queuedAdvance = 0;
  let exportRec = null;
  let exportWav = null;

  function startTransitionTo(targetIdx, { with: trName = "fade", reverse = false, beat = 0 } = {}) {
    const targetSlot = slots[targetIdx];
    targetSlot.park(false);
    targetSlot.reset(beat, reverse);
    if (!reverse && beat) {
      for (let b = 0; b < beat; b++) {
        targetSlot.s.p[b] = 1;
        targetSlot.s._since[b] = 30;
      }
    }
    if (targetSlot.inst.enter) targetSlot.inst.enter(targetSlot.s);
    const tr = getTransition(trName);
    if (cur < 0) {
      cur = targetIdx;
      emit("move");
      updateParkingAndPrefetch();
      return;
    }
    try {
      captureSnapshot(cur);
    } catch {}
    trans = {
      from: cur,
      to: targetIdx,
      T: tr,
      name: trName,
      p: 0,
      t: 0,
      dur: tr.def.dur * (reverse ? 0.55 : 1),
      speed: 1,
      reverse,
      linked: tr.def.linked ?? (trName !== "fade"),
    };
    if (tr.inst.start) tr.inst.start();
    audio.emit("transition", {
      name: trName,
      from: scenes[cur].id,
      to: scenes[targetIdx].id,
      dur: trans.dur,
      reverse,
      foley: tr.def.foley || null,
    });
    if (exportRec) {
      exportRec.timeline.push({ t: exportRec.t, scene: scenes[targetIdx].id, beat });
    }
    emit("move");
  }

  const listeners = {};
  const emit = (ev, payload) => (listeners[ev] || []).forEach((fn) => fn(payload));

  const transSlots = {};
  for (const name in allTransitions) {
    transSlots[name] = { def: allTransitions[name], inst: null, parked: false };
  }

  const getTransition = (name) => {
    const slot = transSlots[name] || transSlots.fade;
    if (!slot.inst) {
      gfx.owner = slot;
      try {
        slot.inst = slot.def.create(ctx);
      } finally {
        gfx.owner = null;
      }
    }
    if (slot.parked) {
      gfx.park(slot, false);
      slot.parked = false;
    }
    return slot;
  };

  const parkUnusedTransitions = () => {
    if (headless) return;
    const keep = new Set([cur, cur + 1].map((idx) => scenes[idx] && scenes[idx].enterWith));
    for (const name in transSlots) {
      const slot = transSlots[name];
      if (
        name !== "fade" &&
        slot.inst &&
        !slot.parked &&
        !keep.has(name) &&
        !(trans && trans.name === name)
      ) {
        gfx.park(slot, true);
        slot.parked = true;
      }
    }
  };

  // Optional bottom-right HUD page indicator
  const hudOverlay = new Overlay(gfx, view);
  const hudLabel = type.block("1", {
    x: baseWidth - 60,
    y: baseHeight - 54,
    size: 22,
    font: "monoMed",
    align: "right",
    valign: "middle",
    color: "#ffffff",
  });
  hudLabel._isHud = true;
  hudOverlay.add(hudLabel);
  let lastHudText = "";
  let hudAnim = 1;
  let lastHudFont = "";
  let lastHudColor = "";

  function resolveHud(slot) {
    const deckHud = hud && typeof hud === "object" ? hud : {};
    const rawCfg = slot.def.hud === "auto" ? { color: "auto" } : slot.def.hud || {};
    const defaultAuto = hud === "auto" || deckHud.color === "auto";
    const beatDef = slot.def.beats[slot.s.beat] || {};
    const rawTxt =
      (slot.inst && slot.inst.page && slot.inst.page(slot.s)) ??
      beatDef.page ??
      `${slot.i + 1}`;
    const rawColor =
      (typeof rawCfg.color === "function" ? rawCfg.color(slot.s) : rawCfg.color) ??
      (typeof deckHud.color === "function" ? deckHud.color(slot.s) : deckHud.color);
    return {
      txt: rawTxt === false || rawTxt === null ? "" : String(rawTxt),
      color: rawColor || (defaultAuto ? "auto" : "#ffffff"),
      lightColor: rawCfg.lightColor || deckHud.lightColor || "#f4f1ea",
      darkColor: rawCfg.darkColor || deckHud.darkColor || "#14171d",
      threshold: rawCfg.threshold ?? deckHud.threshold ?? 0.46,
      font:
        (typeof rawCfg.font === "function" ? rawCfg.font(slot.s) : rawCfg.font) ||
        deckHud.font ||
        "monoMed",
      alpha: rawCfg.alpha ?? deckHud.alpha ?? 0.75,
    };
  }

  let hudProbeRt = null;
  let hudProbePass = null;
  const hudProbeBuf = new Uint8Array(4);
  let hudAutoIsDark = false;
  let hudProbeTick = 0;

  function sampleHudCornerLuma(srcRt) {
    if (!srcRt?.texture || typeof gfx.r?.readRenderTargetPixels !== "function") return null;
    if (!hudProbeRt) {
      const prevOwner = gfx.owner;
      gfx.owner = null;
      hudProbeRt = gfx.target({ w: 1, h: 1, type: THREE.UnsignedByteType });
      hudProbePass = gfx.pass(
        `
        uniform sampler2D tA;
        void main() {
          float acc = 0.0;
          for (int y = 0; y < 3; y++) {
            float v = mix(0.024, 0.078, float(y) * 0.5);
            for (int x = 0; x < 5; x++) {
              float u = mix(0.895, 0.976, float(x) * 0.25);
              vec3 c = texture(tA, vec2(u, v)).rgb;
              acc += dot(c, vec3(0.2126, 0.7152, 0.0722));
            }
          }
          float lum = clamp(acc / 15.0, 0.0, 1.0);
          o = vec4(lum, lum, lum, 1.0);
        }`,
        { tA: null }
      );
      gfx.owner = prevOwner;
    }
    hudProbePass.u.tA.value = srcRt.texture;
    hudProbePass.render(hudProbeRt);
    gfx.r.readRenderTargetPixels(hudProbeRt, 0, 0, 1, 1, hudProbeBuf);
    return hudProbeBuf[0] / 255;
  }

  function renderHud(out) {
    if (hud === false) return;
    const active = trans && trans.p > 0.5 ? slots[trans.to] : slots[cur];
    if (!active || !active.ready || active.def.hud === false) return;
    const info = resolveHud(active);
    if (!info.txt) return;

    let finalColor = info.color;
    if (finalColor === "auto") {
      if (headless || hudProbeTick++ % 3 === 0) {
        const lum = sampleHudCornerLuma(out);
        if (lum !== null) {
          const hyst = headless ? 0 : 0.045;
          hudAutoIsDark = hudAutoIsDark
            ? lum >= info.threshold - hyst
            : lum > info.threshold + hyst;
        }
      }
      finalColor = hudAutoIsDark ? info.darkColor : info.lightColor;
    }

    if (info.font !== lastHudFont || finalColor !== lastHudColor) {
      lastHudFont = info.font;
      lastHudColor = finalColor;
      hudLabel.style({ font: info.font, color: finalColor });
    }
    if (info.txt !== lastHudText) {
      lastHudText = info.txt;
      hudLabel.set(info.txt || " ");
      hudAnim = info.font === "arial" ? 1 : 0;
    }
    const targetX = view.x1 - 60;
    const targetY = view.y1 - 54;
    if (hudLabel.x !== targetX || hudLabel.y !== targetY) {
      hudLabel.x = targetX;
      hudLabel.y = targetY;
    }
    hudAnim = headless ? 1 : Math.min(1, hudAnim + 0.05);
    hudLabel.alpha = info.alpha;
    hudLabel.animate((g, glyph) => {
      const k = ease.out4(clamp(hudAnim * 1.6 - g.n * 0.06));
      glyph.dy = (1 - k) * g.size * 1.1;
      glyph.clip = 1;
    });
    hudOverlay.render(out);
  }

  function captureSnapshot(idx) {
    const id = scenes[idx].id;
    let snap = ctx.snapshots[id];
    if (!snap) {
      snap = ctx.snapshots[id] = gfx.target({
        w: 640,
        h: 360,
        type: THREE.UnsignedByteType,
      });
    }
    slots[idx].render(rtA);
    gfx.copy(rtA, snap);
  }

  function finishTransition() {
    if (!trans) return;
    const { from, to } = trans;
    slots[from].s.exit = 0;
    slots[to].s.enter = 1;
    if (slots[from].inst.exit) slots[from].inst.exit(slots[from].s);
    previewCacheKey = "";
    cur = to;
    trans = null;
    emit("move");
    updateParkingAndPrefetch();
    if (queuedAdvance) {
      queuedAdvance = 0;
      deck.advance();
    }
  }

  function updateParkingAndPrefetch() {
    const pvSpec = cur >= 0 ? resolvePreviewSpec(slots[cur]) : null;
    const keepIdx = pvSpec ? pvSpec.slot.i : -1;
    slots.forEach((slot, idx) => slot.park(idx !== keepIdx && Math.abs(idx - cur) > 1));
    if (pvSpec && !pvSpec.slot.ready) {
      pvSpec.slot.init().then(() => {
        pvSpec.slot.park(false);
        previewCacheKey = "";
      }).catch(() => {});
    }
    parkUnusedTransitions();
    const nextDef = scenes[cur + 1];
    if (nextDef && transSlots[nextDef.enterWith]) getTransition(nextDef.enterWith);
    if (!headless) {
      for (const offset of [1, 2]) {
        const target = slots[cur + offset];
        if (target && !target._warm) {
          setTimeout(() => warmSlot(target), 300 * offset);
        }
      }
    }
  }

  async function warmSlot(slot) {
    if (slot._warm || paused) return;
    slot._warm = true;
    audio.quiet = true;
    try {
      await slot.init();
      slot.park(false);
      const s = slot.s;
      for (let b = 0; b < s.n; b++) {
        for (const mid of [true, false]) {
          slot.reset(b, true);
          if (mid) s.p[b] = 0.5;
          if (b === 0 && mid && slot.inst.enter) slot.inst.enter(s);
          slot.step(1e-4);
          slot.render(rtB);
        }
      }
      const tr = getTransition(slot.def.enterWith || "fade");
      slot.reset(0);
      s.enter = 0.5;
      slot.step(1e-4);
      if (tr.inst.start) tr.inst.start();
      for (const p of [0.2, 0.5, 0.8]) {
        tr.inst.render({
          A: rtB,
          B: rtB,
          depthA: s._depth?.texture || null,
          depthB: s._depth?.texture || null,
          nearA: s._depth?.near ?? 0.1,
          farA: s._depth?.far ?? 80,
          nearB: s._depth?.near ?? 0.1,
          farB: s._depth?.far ?? 80,
          p,
          out: rtOut,
          a: slot,
          b: slot,
          sa: s,
          sb: s,
          time: 0,
        });
      }
    } catch (err) {
      console.warn("[superslide] warm", slot.def.id, err?.message || err);
    } finally {
      previewCacheKey = "";
    }
    slot.reset(0);
    audio.quiet = false;
  }

  function resize() {
    const cw = canvas.clientWidth || innerWidth;
    const ch = canvas.clientHeight || innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    if (qs.get("px")) dpr = +qs.get("px");
    let pw = cw * dpr;
    let ph = ch * dpr;
    const cap = Math.min(1, Math.sqrt((2560 * 1600) / Math.max(1, pw * ph)));
    pw = Math.round(pw * cap);
    ph = Math.round(ph * cap);
    view.resize(pw, ph);
    ppu = view.ppu = view.scale;
    gfx.resize(
      Math.max(2, Math.round(pw * quality)),
      Math.max(2, Math.round(ph * quality)),
      pw,
      ph
    );
    previewCacheKey = "";
    gfx.q = quality;
    type.refresh();
    for (const slot of slots) {
      if (slot.ready && slot.inst.resize) slot.inst.resize();
    }
  }

  function tick(dt) {
    elapsed += dt;
    const md = damp(5, dt);
    mouse.x += (mouse.tx - mouse.x) * md;
    mouse.y += (mouse.ty - mouse.y) * md;
    black += (blackTarget - black) * damp(6, dt);

    if (trans) {
      trans.t += dt * trans.speed;
      trans.p = clamp(trans.t / Math.max(1e-4, trans.dur));
      const fromSlot = slots[trans.from];
      const toSlot = slots[trans.to];
      const prog = trans.reverse ? 1 - trans.p : trans.p;
      const outSlot = trans.reverse ? toSlot : fromSlot;
      const inSlot = trans.reverse ? fromSlot : toSlot;
      outSlot.s.exit = trans.linked ? prog : 0;
      inSlot.s.enter = trans.linked ? prog : 1;
      fromSlot.s.q = toSlot.s.q = quality;
      fromSlot.step(dt);
      toSlot.step(dt);
      if (trans.p >= 1) finishTransition();
    } else if (cur >= 0) {
      const slot = slots[cur];
      slot.s.q = quality;
      slot.step(dt);
      if (autoPlay) {
        const beatDef = slot.def.beats[slot.s.beat];
        if (
          slot.s._since[slot.s.beat] >
          (beatDef.delay || 0) + beatDef.dur + (beatDef.hold ?? 3)
        ) {
          if (cur === slots.length - 1 && slot.s.beat === slot.s.n - 1) {
            deck.setAuto(false);
          } else {
            deck.advance();
          }
        }
      }
    }

    audio.update(dt, {
      scene: cur >= 0 ? scenes[trans ? trans.to : cur].id : "",
      beat: cur >= 0 ? slots[trans ? trans.to : cur].s.beat : 0,
    });
  }

  function isHudVisible() {
    if (hud === false) return false;
    const active = trans && trans.p > 0.5 ? slots[trans.to] : slots[cur];
    if (!active || !active.ready || active.def.hud === false) return false;
    return Boolean(resolveHud(active).txt);
  }

  function renderFrame() {
    if (cur < 0) return null;
    type.beginFrame();
    let finalTarget = rtA;
    if (trans) {
      previewCacheKey = "";
      const fromSlot = slots[trans.from];
      const toSlot = slots[trans.to];
      const rev = trans.reverse;
      const slotA = rev ? toSlot : fromSlot;
      const slotB = rev ? fromSlot : toSlot;
      const pNorm = rev ? 1 - trans.p : trans.p;
      const tDef = trans.T.def || {};
      const wantDepth = Boolean(tDef.needsDepth);
      const liveMode = tDef.live || (tDef.liveB ? "B" : tDef.liveA ? "A" : null);
      if (liveMode === "B") {
        slotB.render(rtB, { wantDepth, transP: pNorm });
        slotA.render(rtA, { wantDepth, liveTarget: rtB.texture, transP: pNorm });
      } else if (liveMode === "A") {
        slotA.render(rtA, { wantDepth, transP: pNorm });
        slotB.render(rtB, { wantDepth, liveTarget: rtA.texture, transP: pNorm });
      } else {
        slotA.render(rtA, { wantDepth, transP: pNorm });
        slotB.render(rtB, { wantDepth, transP: pNorm });
      }
      trans.T.inst.render({
        A: rtA,
        B: rtB,
        depthA: slotA.s._depth?.texture || null,
        depthB: slotB.s._depth?.texture || null,
        nearA: slotA.s._depth?.near ?? 0.1,
        farA: slotA.s._depth?.far ?? 80,
        nearB: slotB.s._depth?.near ?? 0.1,
        farB: slotB.s._depth?.far ?? 80,
        p: pNorm,
        out: rtOut,
        a: slotA,
        b: slotB,
        sa: slotA.s,
        sb: slotB.s,
        time: elapsed,
      });
      finalTarget = rtOut;
    } else {
      const curSlot = slots[cur];
      const previewTex = renderPreviewTexture(curSlot, curSlot.s.dt || 0);
      curSlot.render(
        rtA,
        previewTex ? { liveTarget: previewTex, transP: null, isPreview: true } : null
      );
    }
    renderHud(finalTarget);
    return finalTarget;
  }

  function draw() {
    const finalTarget = renderFrame();
    if (finalTarget) gfx.present(finalTarget, elapsed, black);
  }

  // Adaptive quality monitor
  let frameEma = 0;
  let monitorTime = 0;
  let smoothTime = 0;
  const LEVELS = [1, 0.84, 0.7, 0.58];
  const demotions = [0, 0, 0, 0];

  function adaptQuality(ms) {
    if (headless || document.hidden || ms > 200) return;
    frameEma = frameEma * 0.94 + ms * 0.06;
    monitorTime += ms;
    smoothTime = ms < 18.5 ? smoothTime + ms : Math.max(0, smoothTime - ms * 12);
    const idx = LEVELS.indexOf(quality);
    if (frameEma > 21 && monitorTime > 1200) {
      if (idx < LEVELS.length - 1) {
        demotions[idx]++;
        quality = LEVELS[idx + 1];
        monitorTime = smoothTime = 0;
        frameEma = 14;
        resize();
      }
    } else if (idx > 0 && smoothTime > 5000 && monitorTime > 6000 && demotions[idx - 1] < 3 && !trans) {
      quality = LEVELS[idx - 1];
      monitorTime = smoothTime = 0;
      resize();
    }
  }

  function rafLoop(now) {
    requestAnimationFrame(rafLoop);
    if (paused) return;
    const ms = now - lastRaf;
    lastRaf = now;
    adaptQuality(ms);
    tick(Math.min(0.05, Math.max(0, ms / 1000)));
    draw();
  }

  const deck = {
    ctx,
    gfx,
    view,
    type,
    audio,
    R: slots,
    scenes,
    transitions: Object.keys(allTransitions),
    get cur() {
      return cur;
    },
    get trans() {
      return trans;
    },
    get auto() {
      return autoPlay;
    },
    get muted() {
      return muted;
    },
    on(ev, fn) {
      (listeners[ev] = listeners[ev] || []).push(fn);
      return deck;
    },

    advance() {
      queuedAdvance = 0;
      if (trans) {
        trans.speed = 3.5;
        queuedAdvance = 1;
        return;
      }
      const slot = slots[cur];
      if (slot.s.beat < slot.s.n - 1) {
        slot.s.beat++;
        slot.s.dir = 1;
        audio.emit("beat", { scene: slot.def.id, beat: slot.s.beat });
        emit("move");
      } else if (cur < slots.length - 1) {
        deck.go(cur + 1, { with: scenes[cur + 1].enterWith || "fade" });
      }
    },

    back() {
      if (trans) {
        trans.speed = 3.5;
        return;
      }
      const slot = slots[cur];
      slot.s.dir = -1;
      if (slot.s.beat > 0) {
        slot.s.beat--;
        audio.emit("back", {});
        emit("move");
      } else if (cur > 0) {
        deck.go(cur - 1, {
          with: scenes[cur].enterWith || "fade",
          reverse: true,
          beat: scenes[cur - 1].beats.length - 1,
        });
      }
    },

    async go(targetIdx, { with: trName = "fade", reverse = false, beat = 0 } = {}) {
      if (targetIdx === cur || targetIdx < 0 || targetIdx >= slots.length) return;
      const targetSlot = slots[targetIdx];
      await targetSlot.init();
      startTransitionTo(targetIdx, { with: trName, reverse, beat });
    },

    jump(idOrIndex, beat = 0) {
      const idx =
        typeof idOrIndex === "number"
          ? idOrIndex
          : scenes.findIndex((sc) => sc.id === idOrIndex);
      if (idx < 0 || idx >= slots.length) return;
      if (idx === cur && !trans) {
        slots[idx].reset(beat);
        for (let b = 0; b < beat; b++) {
          slots[idx].s.p[b] = 1;
          slots[idx].s._since[b] = 30;
        }
        if (slots[idx].inst.enter) slots[idx].inst.enter(slots[idx].s);
        emit("move");
        return;
      }
      if (trans) finishTransition();
      deck.go(idx, { with: "fade", beat });
    },

    setAuto(on) {
      autoPlay = !!on;
      emit("auto");
    },

    toggleBlack() {
      blackTarget = blackTarget ? 0 : 1;
    },

    mute(val) {
      muted = val ?? !muted;
      audio.mute(muted);
      emit("mute");
    },

    info() {
      const slot = slots[trans ? trans.to : cur];
      return {
        scene: slot.def.id,
        index: slot.i,
        beat: slot.s.beat,
        title: slot.def.title,
        notes: (slot.def.notes || [])[slot.s.beat] || "",
      };
    },

    async warmAll(onProgress) {
      resize();
      for (let i = 0; i < slots.length; i++) {
        await new Promise((r) => setTimeout(r, 0));
        await warmSlot(slots[i]);
        gfx.gl.finish();
        if (i > 1) slots[i].park(true);
        if (onProgress) onProgress((i + 1) / slots.length);
        await new Promise((r) => requestAnimationFrame(r));
      }
    },

    async start(startId, startBeat = 0) {
      resize();
      const idx = Math.max(
        0,
        scenes.findIndex((sc) => sc.id === startId)
      );
      await slots[idx].init();
      slots[idx].park(false);
      await ensurePreviewReady(slots[idx]);
      slots[idx].reset(startBeat);
      for (let b = 0; b < startBeat; b++) {
        slots[idx].s.p[b] = 1;
        slots[idx].s._since[b] = 30;
      }
      if (slots[idx].inst.enter) slots[idx].inst.enter(slots[idx].s);
      cur = idx;
      emit("move");
      updateParkingAndPrefetch();
      if (!headless) {
        lastRaf = performance.now();
        requestAnimationFrame(rafLoop);
      }
    },

    /** Deterministic verification / thumbnail / benchmark API (used in ?headless mode). */
    test: {
      resize,
      draw,
      captureSnapshot,
      async seek(sceneId, beat = 0, sec = 0, { mx = 0, my = 0 } = {}) {
        paused = true;
        const idx = scenes.findIndex((sc) => sc.id === sceneId);
        if (idx < 0) throw new Error(`Unknown scene: ${sceneId}`);
        const slot = slots[idx];
        await slot.init();
        slot.park(false);
        await ensurePreviewReady(slot);
        trans = null;
        cur = idx;
        slot.reset(0);
        slot.s.enter = 1;
        mouse.x = mouse.tx = mx;
        mouse.y = mouse.ty = my;
        if (slot.inst.enter) slot.inst.enter(slot.s);
        const dt = 1 / 60;
        for (let b = 0; b <= beat; b++) {
          slot.s.beat = b;
          const bDef = slot.def.beats[b];
          const dur =
            b < beat
              ? (bDef.delay || 0) + bDef.dur + Math.min(1.5, bDef.hold ?? 1.5)
              : sec;
          for (let t = 0; t < dur; t += dt) {
            elapsed += dt;
            slot.step(Math.min(dt, dur - t));
          }
          if (dur === 0 && b === beat) {
            slot.step(1e-4);
          }
        }
        draw();
      },

      async trans(targetSceneId, progress = 0.5) {
        paused = true;
        const idx = scenes.findIndex((sc) => sc.id === targetSceneId);
        if (idx <= 0) throw new Error(`Cannot transition into scene: ${targetSceneId}`);
        const fromSlot = slots[idx - 1];
        const toSlot = slots[idx];
        await fromSlot.init();
        await toSlot.init();
        const prevLastBeat = scenes[idx - 1].beats.length - 1;
        await deck.test.seek(
          scenes[idx - 1].id,
          prevLastBeat,
          scenes[idx - 1].beats[prevLastBeat].dur + 1
        );
        cur = idx - 1;
        try {
          captureSnapshot(cur);
        } catch {}
        const trName = scenes[idx].enterWith || "fade";
        const tr = getTransition(trName);
        toSlot.reset(0);
        if (toSlot.inst.enter) toSlot.inst.enter(toSlot.s);
        trans = {
          from: idx - 1,
          to: idx,
          T: tr,
          name: trName,
          p: 0,
          t: 0,
          dur: tr.def.dur,
          speed: 1,
          reverse: false,
          linked: tr.def.linked ?? (trName !== "fade"),
        };
        if (tr.inst.start) tr.inst.start();
        const dt = 1 / 60;
        while (trans && trans.p < progress - 1e-6) {
          tick(Math.min(dt, (progress - trans.p) * trans.dur + 1e-5));
        }
        draw();
        trans = null;
      },

      sampleFrame(w = 96, h = 54) {
        if (!deck.test._sampleCanvas) {
          deck.test._sampleCanvas = document.createElement("canvas");
          deck.test._sampleCtx = deck.test._sampleCanvas.getContext("2d", {
            willReadFrequently: true,
          });
        }
        const c = deck.test._sampleCanvas;
        const c2 = deck.test._sampleCtx;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        c2.clearRect(0, 0, w, h);
        c2.drawImage(canvas, 0, 0, w, h);
        const data = c2.getImageData(0, 0, w, h).data;
        const rgb = new Array(w * h * 3);
        let sum = 0;
        let sumSq = 0;
        let minL = 1;
        let maxL = 0;
        const nPx = w * h;
        const lumas = new Float32Array(nPx);
        let satSum = 0;
        let cosHue = 0;
        let sinHue = 0;
        let hueWeight = 0;
        for (let i = 0, j = 0; i < nPx; i++, j += 4) {
          const r = data[j];
          const g = data[j + 1];
          const b = data[j + 2];
          rgb[i * 3] = r;
          rgb[i * 3 + 1] = g;
          rgb[i * 3 + 2] = b;
          const rn = r / 255;
          const gn = g / 255;
          const bn = b / 255;
          const lum = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
          lumas[i] = lum;
          sum += lum;
          sumSq += lum * lum;
          if (lum < minL) minL = lum;
          if (lum > maxL) maxL = lum;
          const mx = Math.max(rn, gn, bn);
          const mn = Math.min(rn, gn, bn);
          const delta = mx - mn;
          if (mx > 1e-4) satSum += delta / mx;
          if (delta > 0.04) {
            let h6 = 0;
            if (mx === rn) h6 = ((gn - bn) / delta) % 6;
            else if (mx === gn) h6 = (bn - rn) / delta + 2;
            else h6 = (rn - gn) / delta + 4;
            const rad = (h6 * Math.PI) / 3;
            cosHue += delta * Math.cos(rad);
            sinHue += delta * Math.sin(rad);
            hueWeight += delta;
          }
        }
        lumas.sort();
        const p05Luma = nPx ? lumas[Math.floor((nPx - 1) * 0.05)] : 0;
        const p95Luma = nPx ? lumas[Math.floor((nPx - 1) * 0.95)] : 0;
        const lumaMean = sum / Math.max(1, nPx);
        const variance = Math.max(0, sumSq / Math.max(1, nPx) - lumaMean * lumaMean);
        const satMean = satSum / Math.max(1, nPx);
        const hueDeg =
          hueWeight / Math.max(1, nPx) > 0.025
            ? Number((((Math.atan2(sinHue, cosHue) * 180) / Math.PI + 360) % 360).toFixed(1))
            : null;
        return {
          w,
          h,
          lumaMean: Number(lumaMean.toFixed(4)),
          lumaStd: Number(Math.sqrt(variance).toFixed(4)),
          dynamicRange: Number((maxL - minL).toFixed(4)),
          p05Luma: Number(p05Luma.toFixed(4)),
          p95Luma: Number(p95Luma.toFixed(4)),
          satMean: Number(satMean.toFixed(4)),
          hueDeg,
          rgb,
        };
      },

      sheetBegin(cols, rows, cellW = 480, cellH = 270) {
        if (!deck.test._sheetCanvas) {
          deck.test._sheetCanvas = document.createElement("canvas");
          deck.test._sheetCtx = deck.test._sheetCanvas.getContext("2d");
        }
        const sc = deck.test._sheetCanvas;
        const sctx = deck.test._sheetCtx;
        sc.width = cols * cellW;
        sc.height = rows * cellH;
        sctx.fillStyle = "#0b0d10";
        sctx.fillRect(0, 0, sc.width, sc.height);
        deck.test._sheetMeta = { cols, rows, cellW, cellH };
      },

      sheetCapture(cellIndex, label = "") {
        const meta = deck.test._sheetMeta;
        const sctx = deck.test._sheetCtx;
        if (!meta || !sctx) throw new Error("Call sheetBegin() before sheetCapture()");
        const col = cellIndex % meta.cols;
        const row = Math.floor(cellIndex / meta.cols);
        const x = col * meta.cellW;
        const y = row * meta.cellH;
        sctx.drawImage(canvas, x, y, meta.cellW, meta.cellH);
        sctx.strokeStyle = "rgba(255,255,255,0.16)";
        sctx.lineWidth = 1;
        sctx.strokeRect(x + 0.5, y + 0.5, meta.cellW - 1, meta.cellH - 1);
        if (label) {
          sctx.font = "600 13px ui-monospace, Menlo, monospace";
          const tw = sctx.measureText(label).width;
          sctx.fillStyle = "rgba(8, 12, 16, 0.78)";
          sctx.fillRect(x + 10, y + 10, tw + 16, 24);
          sctx.fillStyle = "#f1f5f9";
          sctx.fillText(label, x + 18, y + 26);
        }
        return deck.test.sampleFrame(96, 54);
      },

      sheetEnd() {
        const sc = deck.test._sheetCanvas;
        return sc ? sc.toDataURL("image/png") : null;
      },

      async transBegin(targetSceneId) {
        paused = true;
        const idx = scenes.findIndex((sc) => sc.id === targetSceneId);
        if (idx <= 0) throw new Error(`Cannot transition into scene: ${targetSceneId}`);
        const fromSlot = slots[idx - 1];
        const toSlot = slots[idx];
        await fromSlot.init();
        await toSlot.init();
        const prevLastBeat = scenes[idx - 1].beats.length - 1;
        const bDef = scenes[idx - 1].beats[prevLastBeat];
        await deck.test.seek(
          scenes[idx - 1].id,
          prevLastBeat,
          (bDef.delay || 0) + bDef.dur + Math.min(1.5, bDef.hold ?? 1.5)
        );
        cur = idx - 1;
        try {
          captureSnapshot(cur);
        } catch {}
        const trName = scenes[idx].enterWith || "fade";
        const tr = getTransition(trName);
        toSlot.reset(0);
        if (toSlot.inst.enter) toSlot.inst.enter(toSlot.s);
        trans = {
          from: idx - 1,
          to: idx,
          T: tr,
          name: trName,
          p: 0,
          t: 0,
          dur: tr.def.dur,
          speed: 1,
          reverse: false,
          linked: tr.def.linked ?? (trName !== "fade"),
        };
        if (tr.inst.start) tr.inst.start();
        return {
          from: fromSlot.def.id,
          to: toSlot.def.id,
          transition: trName,
          dur: tr.def.dur,
          linked: trans.linked,
        };
      },

      transSeek(progress = 0.5) {
        if (!trans) throw new Error("No active transition; call transBegin() first");
        const dt = 1 / 60;
        while (trans && trans.p < progress - 1e-6) {
          tick(Math.min(dt, (progress - trans.p) * trans.dur + 1e-5));
        }
        draw();
      },

      transEnd() {
        if (trans) finishTransition();
        if (cur >= 0) {
          const dt = 1 / 60;
          tick(dt);
          draw();
        }
      },

      sampleTransitionPlates(w = 96, h = 54) {
        if (!trans) return null;
        gfx.present(rtA, elapsed, 0);
        const a = deck.test.sampleFrame(w, h).rgb;
        gfx.present(rtB, elapsed, 0);
        const b = deck.test.sampleFrame(w, h).rgb;
        gfx.present(rtOut, elapsed, black);
        return { a, b };
      },

      probeDepthSensitivity(w = 96, h = 54) {
        if (!trans) return null;
        const tDef = trans.T?.def || {};
        if (!tDef.needsDepth) return null;
        const fromSlot = slots[trans.from];
        const toSlot = slots[trans.to];
        const rev = trans.reverse;
        const slotA = rev ? toSlot : fromSlot;
        const slotB = rev ? fromSlot : toSlot;
        const pNorm = rev ? 1 - trans.p : trans.p;
        const depthA = slotA.s._depth?.texture || null;
        const depthB = slotB.s._depth?.texture || null;
        const hasDepthA = Boolean(depthA);
        const hasDepthB = Boolean(depthB);
        if (!hasDepthA && !hasDepthB) {
          return { hasDepth: false, hasDepthA: false, hasDepthB: false, flatRgb: null };
        }
        const basePayload = {
          A: rtA,
          B: rtB,
          depthA,
          depthB,
          nearA: slotA.s._depth?.near ?? 0.1,
          farA: slotA.s._depth?.far ?? 80,
          nearB: slotB.s._depth?.near ?? 0.1,
          farB: slotB.s._depth?.far ?? 80,
          p: pNorm,
          out: rtOut,
          a: slotA,
          b: slotB,
          sa: slotA.s,
          sb: slotB.s,
          time: elapsed,
        };
        let flatRgb = null;
        try {
          trans.T.inst.render({ ...basePayload, depthA: null, depthB: null, probeFlatDepth: true });
          renderHud(rtOut);
          gfx.present(rtOut, elapsed, black);
          flatRgb = deck.test.sampleFrame(w, h).rgb;
        } finally {
          trans.T.inst.render(basePayload);
          renderHud(rtOut);
          gfx.present(rtOut, elapsed, black);
        }
        return { hasDepth: true, hasDepthA, hasDepthB, flatRgb };
      },

      async auditBoundary(targetSceneId) {
        const idx = scenes.findIndex((sc) => sc.id === targetSceneId);
        if (idx <= 0) throw new Error(`Cannot audit boundary: ${targetSceneId}`);
        const fromSlot = slots[idx - 1];
        const toSlot = slots[idx];
        await fromSlot.init();
        await toSlot.init();
        const trName = scenes[idx].enterWith || "fade";
        const tr = getTransition(trName);

        const cA = resolveCarryRect(fromSlot, fromSlot.s, "out", view);
        const cB = resolveCarryRect(toSlot, toSlot.s, "in", view);
        const centerDist = Number(
          Math.hypot(cB.center[0] - cA.center[0], cB.center[1] - cA.center[1]).toFixed(3)
        );
        const areaA = Math.max(1e-5, cA.uv[2] * cA.uv[3]);
        const areaB = Math.max(1e-5, cB.uv[2] * cB.uv[3]);
        const areaRatio = Number((areaB / areaA).toFixed(3));

        let portal = null;
        const transitionKind =
          tr.def.kind ||
          (trName === "fade"
            ? "fade"
            : trName === "portal-in" || trName === "portal-out"
              ? "portal"
              : tr.def.needsDepth
                ? "depth"
                : tr.def.live || tr.def.liveA || tr.def.liveB
                  ? "live"
                  : "shader");
        if (transitionKind === "portal" || trName === "portal-in" || trName === "portal-out") {
          const hookFn =
            trName === "portal-in" ? toSlot.inst?.portal?.in : fromSlot.inst?.portal?.out;
          const hookSlot = trName === "portal-in" ? toSlot : fromSlot;
          if (typeof hookFn === "function") {
            try {
              const pData = hookFn(hookSlot.s);
              const pts = pData?.c;
              let validQuad = false;
              let inViewport = false;
              if (Array.isArray(pts) && pts.length === 4) {
                let area2 = 0;
                let visibleCnt = 0;
                for (let k = 0; k < 4; k++) {
                  const [x0, y0] = pts[k];
                  const [x1, y1] = pts[(k + 1) % 4];
                  if (Number.isFinite(x0) && Number.isFinite(y0)) {
                    area2 += x0 * y1 - x1 * y0;
                    if (Math.abs(x0) <= 1.25 && Math.abs(y0) <= 1.25) visibleCnt++;
                  }
                }
                const quadArea = Math.abs(area2) * 0.5;
                validQuad = Number.isFinite(quadArea) && quadArea > 0.005;
                inViewport = visibleCnt >= 3;
              }
              portal = {
                hasPortal: true,
                validQuad,
                inViewport,
                alpha: pData?.a ?? 1,
              };
            } catch (err) {
              portal = { hasPortal: false, validQuad: false, error: err?.message || String(err) };
            }
          } else {
            portal = { hasPortal: false, validQuad: false, inViewport: false };
          }
        }

        return {
          from: fromSlot.def.id,
          to: toSlot.def.id,
          transition: trName,
          transitionKind,
          declaredContinuity: toSlot.def?.narrative?.continuity || null,
          dur: tr.def.dur,
          linked: tr.def.linked ?? (trName !== "fade"),
          hasCarryA: Boolean(cA.hasHook),
          hasCarryB: Boolean(cB.hasHook),
          carryA: { x: Math.round(cA.x), y: Math.round(cA.y), w: Math.round(cA.w), h: Math.round(cA.h) },
          carryB: { x: Math.round(cB.x), y: Math.round(cB.y), w: Math.round(cB.w), h: Math.round(cB.h) },
          centerDist,
          areaRatio,
          portal,
        };
      },

      async reverseSmoke(targetSceneId) {
        const prevCur = cur;
        let fromSlot = null;
        let toSlot = null;
        try {
          paused = true;
          const idx = scenes.findIndex((sc) => sc.id === targetSceneId);
          if (idx <= 0) return false;
          fromSlot = slots[idx];
          toSlot = slots[idx - 1];
          await fromSlot.init();
          await toSlot.init();
          const trName = scenes[idx].enterWith || "fade";
          const tr = getTransition(trName);
          cur = idx;
          fromSlot.reset(0);
          toSlot.reset(scenes[idx - 1].beats.length - 1, true);
          trans = {
            from: idx,
            to: idx - 1,
            T: tr,
            name: trName,
            p: 0,
            t: 0,
            dur: Math.max(0.2, tr.def.dur * 0.55),
            speed: 1,
            reverse: true,
            linked: tr.def.linked ?? (trName !== "fade"),
          };
          if (tr.inst.start) tr.inst.start();
          const dt = 1 / 60;
          while (trans && trans.p < 0.5) {
            tick(dt);
          }
          draw();
          return true;
        } catch {
          return false;
        } finally {
          trans = null;
          if (fromSlot) {
            fromSlot.s.exit = 0;
            fromSlot.s.enter = 1;
          }
          if (toSlot) {
            toSlot.s.exit = 0;
            toSlot.s.enter = 1;
          }
          if (prevCur >= 0) cur = prevCur;
        }
      },

      perf(sceneId, frames = 20) {
        const idx = scenes.findIndex((sc) => sc.id === sceneId);
        if (idx < 0) throw new Error(`Unknown scene: ${sceneId}`);
        return gfx.time(() => {
          slots[idx].s.t += 1 / 60;
          slots[idx].render(rtA);
          gfx.present(rtA, 0, 0);
        }, frames);
      },

      async prepareExport({ startScene = 0, startBeat = 0, recordAudio = true, drawFirst = true } = {}) {
        paused = true;
        autoPlay = true;
        trans = null;
        elapsed = 0;
        black = 0;
        blackTarget = 0;
        mouse.x = mouse.tx = 0;
        mouse.y = mouse.ty = 0;
        for (const slot of slots) {
          await slot.init();
          slot.park(false);
        }
        for (const sc of scenes) {
          if (sc.enterWith) getTransition(sc.enterWith);
        }
        cur = Math.max(0, Math.min(slots.length - 1, startScene));
        slots[cur].reset(startBeat);
        for (let b = 0; b < startBeat; b++) {
          slots[cur].s.p[b] = 1;
          slots[cur].s._since[b] = 30;
        }
        if (slots[cur].inst.enter) slots[cur].inst.enter(slots[cur].s);
        exportWav = null;
        exportRec = {
          t: 0,
          done: false,
          timeline: [{ t: 0, scene: scenes[cur].id, beat: startBeat }],
          sfx: [],
          transitions: [],
          params: [],
        };
        const lastParam = new Map();
        audio.quiet = !recordAudio;
        audio._onHit = recordAudio
          ? (name, opts) => {
              if (exportRec) exportRec.sfx.push({ t: exportRec.t, name, opts: opts || {} });
            }
          : null;
        audio._onEmit = recordAudio
          ? (event, payload = {}) => {
              if (!exportRec || event !== "transition") return;
              exportRec.transitions.push({
                t: exportRec.t,
                name: payload.name || "fade",
                dur: payload.dur ?? 1.5,
                reverse: !!payload.reverse,
                from: payload.from,
                to: payload.to,
                foley: payload.foley || null,
              });
            }
          : null;
        audio._onParam = recordAudio
          ? (name, value) => {
              if (!exportRec || !name) return;
              const val = Math.max(0, Math.min(1, +value || 0));
              const prev = lastParam.get(name);
              if (!prev || Math.abs(val - prev.val) >= 0.01 || exportRec.t - prev.t >= 0.05) {
                lastParam.set(name, { t: exportRec.t, val });
                exportRec.params.push({ t: exportRec.t, name, value: val });
              }
            }
          : null;
        slots[cur].step(1e-4);
        if (drawFirst) draw();
        return { scenes: slots.length, startScene: scenes[cur].id };
      },

      auditFrame(opts = {}) {
        return type.inspect({
          baseW: baseWidth,
          baseH: baseHeight,
          hudActive: isHudVisible(),
          ...opts,
        });
      },

      rendererInfo() {
        return gfx.rendererInfo();
      },

      stepExport(dt = 1 / 30, { shutter = 0, samples = 1, adaptive = true, render = true } = {}) {
        if (!exportRec) throw new Error("Call prepareExport() before stepExport()");
        if (exportRec.done) {
          return {
            done: true,
            t: exportRec.t,
            scene: scenes[cur].id,
            beat: slots[cur].s.beat,
            samplesUsed: 0,
            fastStill: false,
          };
        }

        const advanceExport = (stepDt) => {
          if (exportRec.done || stepDt <= 0) return;
          elapsed += stepDt;
          black += (blackTarget - black) * damp(6, stepDt);

          if (trans) {
            trans.t += stepDt * trans.speed;
            trans.p = clamp(trans.t / Math.max(1e-4, trans.dur));
            const fromSlot = slots[trans.from];
            const toSlot = slots[trans.to];
            const prog = trans.reverse ? 1 - trans.p : trans.p;
            const outSlot = trans.reverse ? toSlot : fromSlot;
            const inSlot = trans.reverse ? fromSlot : toSlot;
            outSlot.s.exit = trans.linked ? prog : 0;
            inSlot.s.enter = trans.linked ? prog : 1;
            fromSlot.s.q = toSlot.s.q = quality;
            fromSlot.step(stepDt);
            toSlot.step(stepDt);
            if (trans.p >= 1) finishTransition();
          } else {
            const slot = slots[cur];
            slot.s.q = quality;
            slot.step(stepDt);
            if (!(cur === slots.length - 1 && slot.def.exactDuration > 0)) {
              const beatDef = slot.def.beats[slot.s.beat];
              if (
                slot.s._since[slot.s.beat] >
                (beatDef.delay || 0) + beatDef.dur + (beatDef.hold ?? 3)
              ) {
                if (cur === slots.length - 1 && slot.s.beat === slot.s.n - 1) {
                  exportRec.done = true;
                } else if (slot.s.beat < slot.s.n - 1) {
                  slot.s.beat++;
                  slot.s.dir = 1;
                  audio.emit("beat", { scene: slot.def.id, beat: slot.s.beat });
                  emit("move");
                } else if (cur < slots.length - 1) {
                  startTransitionTo(cur + 1, { with: scenes[cur + 1].enterWith || "fade" });
                }
              }
            }
          }
          exportRec.t += stepDt;
        };

        const isStillHold = () => {
          if (trans || cur < 0) return false;
          const slot = slots[cur];
          if (!slot || slot.def.stillBlur === true || slot.def.exactDuration > 0) return false;
          const b = slot.s.beat;
          const beatDef = slot.def.beats[b];
          if (!beatDef) return false;
          for (let i = 0; i <= b; i++) {
            if (slot.s.p[i] < 1) return false;
          }
          const settledAfter = (beatDef.delay || 0) + beatDef.dur + 0.6;
          return slot.s._since[b] > settledAfter;
        };

        const wantBlur = shutter > 0 && samples > 1;
        const fastStill = Boolean(wantBlur && adaptive && isStillHold());
        const plan = planShutterSteps(dt, {
          shutter: wantBlur ? shutter : 0,
          samples: fastStill ? 1 : samples,
        });

        let samplesUsed = 0;
        if (plan.samples === 1) {
          advanceExport(dt);
          if (render) {
            draw();
            samplesUsed = 1;
          }
        } else if (!render) {
          for (let i = 0; i < plan.subSteps.length; i++) {
            advanceExport(plan.subSteps[i]);
          }
          if (plan.gap > 1e-9 && !exportRec.done) {
            advanceExport(plan.gap);
          }
        } else {
          gfx.shutterBegin();
          for (let i = 0; i < plan.subSteps.length; i++) {
            advanceExport(plan.subSteps[i]);
            const frameRt = renderFrame();
            if (frameRt) {
              gfx.shutterAccum(frameRt);
              samplesUsed++;
            }
          }
          if (samplesUsed > 0) {
            gfx.shutterResolve(rtOut, 1 / samplesUsed);
            gfx.present(rtOut, elapsed, black);
          }
          if (plan.gap > 1e-9 && !exportRec.done) {
            advanceExport(plan.gap);
          }
        }

        const lastExact = cur === slots.length - 1 ? slots[cur]?.def?.exactDuration : 0;
        if (lastExact > 0 && exportRec.t >= lastExact - dt * 1.5) {
          exportRec.done = true;
        }

        const activeIdx = trans ? trans.to : cur;
        return {
          done: exportRec.done,
          t: exportRec.t,
          scene: scenes[activeIdx].id,
          beat: slots[activeIdx].s.beat,
          samplesUsed,
          fastStill,
        };
      },

      async prepareExportAudio() {
        if (!exportRec) throw new Error("No export recording available");
        audio._onHit = null;
        audio._onEmit = null;
        audio._onParam = null;
        autoPlay = false;
        const singleExact =
          scenes.length === 1 && scenes[0].exactDuration > 0 ? scenes[0].exactDuration : 0;
        const duration = singleExact || Math.max(exportRec.t, 0.5);
        exportWav = await renderAudioMix({
          pack: audio.pack,
          score: audio.score,
          timeline: exportRec.timeline,
          sfxEvents: exportRec.sfx,
          transitionEvents: exportRec.transitions,
          paramEvents: exportRec.params,
          duration,
          masterGain: audio.masterGain ?? 0.75,
          musicGain: audio.musicGain ?? 0.42,
          sr: 48000,
          ducking: audio.ducking ?? true,
          uiHighpassHz: audio.uiHighpassHz ?? 240,
          maxPeak: audio.maxPeak ?? 0.86,
        });
        return {
          bytes: exportWav.length,
          duration,
          sfxCount: exportRec.sfx.length,
          transitionCount: exportRec.transitions.length,
          paramCount: exportRec.params.length,
          timelineCount: exportRec.timeline.length,
          hasScore: !!audio.score,
        };
      },

      readExportAudioChunk(offset = 0, length = 393216) {
        if (!exportWav) return "";
        const slice = exportWav.subarray(offset, Math.min(exportWav.length, offset + length));
        let bin = "";
        const step = 0x8000;
        for (let i = 0; i < slice.length; i += step) {
          bin += String.fromCharCode(...slice.subarray(i, i + step));
        }
        return btoa(bin);
      },
    },
  };

  ctx.deck = deck;

  // Interactive mouse / touch / pointer routing
  if (!headless) {
    addEventListener("resize", resize);

    const toCoords = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = 1 - ((ev.clientY - rect.top) / rect.height) * 2;
      return [nx, ny, ...view.fromClip(nx, ny)];
    };

    addEventListener("pointerdown", () => audio.unlock(), { passive: true });
    addEventListener("pointermove", (ev) => {
      const [nx, ny, px, py] = toCoords(ev);
      mouse.tx = nx;
      mouse.ty = ny;
      mouse.px = px;
      mouse.py = py;
      if (cur >= 0 && slots[cur].inst && slots[cur].inst.pointer) {
        slots[cur].inst.pointer("move", px, py, slots[cur].s);
      }
    });

    let downX = 0;
    let downY = 0;
    let downAt = 0;
    let capturedByScene = false;

    canvas.addEventListener("pointerdown", (ev) => {
      const [, , px, py] = toCoords(ev);
      mouse.down = true;
      mouse.px = px;
      mouse.py = py;
      downX = ev.clientX;
      downY = ev.clientY;
      downAt = performance.now();
      capturedByScene = !!(
        cur >= 0 &&
        slots[cur].inst &&
        slots[cur].inst.pointer &&
        slots[cur].inst.pointer("down", px, py, slots[cur].s)
      );
      if (capturedByScene) canvas.setPointerCapture(ev.pointerId);
      audio.unlock();
    });

    canvas.addEventListener("pointerup", (ev) => {
      const [, , px, py] = toCoords(ev);
      mouse.down = false;
      const wasCaptured = capturedByScene;
      capturedByScene = false;
      if (cur >= 0 && slots[cur].inst && slots[cur].inst.pointer) {
        slots[cur].inst.pointer("up", px, py, slots[cur].s);
      }
      if (wasCaptured) return;
      const dx = ev.clientX - downX;
      const dy = ev.clientY - downY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) deck.advance();
        else deck.back();
        return;
      }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && performance.now() - downAt < 600) {
        if (ev.button === 2) return;
        deck.advance();
      }
    });

    canvas.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      deck.back();
    });
  }

  return deck;
}
