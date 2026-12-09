import test from "node:test";
import assert from "node:assert/strict";
import {
  createMusicBus,
  scheduleDuck,
  renderAudioMix,
  createSynthAudio,
  DEFAULT_DUCK_PROFILES,
  UI_HIGHPASS_SFX,
  DEFAULT_SOUND_PACK,
  PAD_LIBRARY,
  getPadData,
  clearPadCache,
  TRANSITION_FOLEY_NAMES,
  scheduleTransitionFoley,
  BUILTIN_PARAM_LAYERS,
  createParamController,
  xorshift,
  allocBuffer,
  addCrinkle,
  fft,
  synthPadSpectrum,
  synthNoiseSpectrum,
  makeRoomIR,
} from "../packages/superslide/src/audio/index.js";

function makeMockParam(initial = 1) {
  const ops = [];
  return {
    value: initial,
    ops,
    cancelScheduledValues(t) {
      ops.push({ op: "cancel", t });
    },
    setValueAtTime(v, t) {
      ops.push({ op: "set", v, t });
    },
    linearRampToValueAtTime(v, t) {
      ops.push({ op: "lin", v, t });
    },
    exponentialRampToValueAtTime(v, t) {
      ops.push({ op: "exp", v, t });
    },
    setTargetAtTime(v, t, tc) {
      ops.push({ op: "target", v, t, tc });
    },
  };
}

function makeMockNode(kind) {
  return {
    kind,
    connections: [],
    gain: makeMockParam(1),
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 1 },
    attack: { value: 0 },
    release: { value: 0 },
    frequency: { value: 0 },
    Q: { value: 0 },
    playbackRate: { value: 1 },
    type: "",
    buffer: null,
    startedAt: null,
    connect(dest) {
      this.connections.push(dest);
      return dest;
    },
    start(t = 0) {
      this.startedAt = t;
    },
  };
}

function installMockOfflineAudioContext(captured) {
  const Prev = globalThis.OfflineAudioContext;
  class MockOfflineAudioContext {
    constructor(channels, length, sampleRate) {
      this.channels = channels;
      this.length = length;
      this.sampleRate = sampleRate;
      this.destination = makeMockNode("destination");
      this.nodes = [];
      captured.contexts.push(this);
    }
    createGain() {
      const n = makeMockNode("gain");
      this.nodes.push(n);
      return n;
    }
    createDynamicsCompressor() {
      const n = makeMockNode("compressor");
      this.nodes.push(n);
      return n;
    }
    createConvolver() {
      const n = makeMockNode("convolver");
      this.nodes.push(n);
      return n;
    }
    createBiquadFilter() {
      const n = makeMockNode("biquad");
      this.nodes.push(n);
      return n;
    }
    createStereoPanner() {
      const n = makeMockNode("panner");
      n.pan = { value: 0 };
      this.nodes.push(n);
      return n;
    }
    createBuffer(ch, len, sr) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        numberOfChannels: ch,
        length: len,
        sampleRate: sr,
        copyToChannel(arr, idx) {
          data[idx].set(arr.subarray(0, len));
        },
        getChannelData(idx) {
          return data[idx];
        },
      };
    }
    createBufferSource() {
      const n = makeMockNode("source");
      this.nodes.push(n);
      return n;
    }
    createOscillator() {
      const n = makeMockNode("osc");
      n.frequency = makeMockParam(440);
      n.detune = { value: 0 };
      n.stop = () => {};
      this.nodes.push(n);
      return n;
    }
    async startRendering() {
      const out = this.createBuffer(2, this.length, this.sampleRate);
      const l = out.getChannelData(0);
      const r = out.getChannelData(1);
      for (let i = 0; i < this.length; i++) {
        const s = 0.92 * Math.sin(i * 0.05);
        l[i] = s;
        r[i] = -s;
      }
      return out;
    }
  }
  globalThis.OfflineAudioContext = MockOfflineAudioContext;
  return () => {
    globalThis.OfflineAudioContext = Prev;
  };
}

test("createMusicBus exposes duck GainNode wired comp -> duck -> out", () => {
  const captured = { contexts: [] };
  const restore = installMockOfflineAudioContext(captured);
  try {
    const ac = new globalThis.OfflineAudioContext(2, 48000, 48000);
    const busObj = createMusicBus(ac, ac.destination, 0.5);
    assert.ok(busObj.bus);
    assert.ok(busObj.wet);
    assert.ok(busObj.duck);
    assert.equal(busObj.duck.gain.value, 1);
    assert.ok(busObj.duck.connections.includes(ac.destination));
  } finally {
    restore();
  }
});

test("scheduleDuck dips to target depth, recovers to 1, and avoids jump on overlap", () => {
  const param = makeMockParam(1);
  const state = { duckEnd: -1, env: null };

  scheduleDuck(param, 1.0, { depth: 0.48, attack: 0.02, hold: 0.05, release: 0.3 }, state);
  const ops1 = param.ops;
  assert.equal(ops1[1].op, "set");
  assert.equal(ops1[1].v, 1);
  assert.deepEqual(ops1[2], { op: "lin", v: 0.48, t: 1.02 });
  assert.deepEqual(ops1[4], { op: "lin", v: 1, t: 1.37 });

  // Overlapping duck mid-release at t=1.22 must anchor below 1.0 rather than jumping to 1
  scheduleDuck(param, 1.22, { depth: 0.5, attack: 0.02, hold: 0.04, release: 0.2 }, state);
  const overlapStartSet = param.ops.find((o, idx) => idx > 4 && o.op === "set" && o.t === 1.22);
  assert.ok(overlapStartSet.v < 0.8 && overlapStartSet.v > 0.65, `got ${overlapStartSet.v}`);
});

test("renderAudioMix routes UI SFX through 240Hz highpass, ducks on impact, and caps WAV peak", async () => {
  const captured = { contexts: [] };
  const restore = installMockOfflineAudioContext(captured);
  try {
    const wav = await renderAudioMix({
      score: {
        bpm: 120,
        cues: {
          intro(m, bar, t, b) {
            m.sub(t, 38, b, 0.25);
          },
        },
        defaultCue: "intro",
      },
      timeline: [{ t: 0, scene: "intro", beat: 0 }],
      sfxEvents: [
        { t: 0.2, name: "click", opts: { gain: 0.5 } },
        { t: 0.5, name: "impact", opts: { gain: 0.7 } },
      ],
      duration: 1.0,
      sr: 8000,
      uiHighpassHz: 240,
      maxPeak: 0.86,
    });

    const ac = captured.contexts[0];
    const hpNode = ac.nodes.find((n) => n.kind === "biquad" && n.type === "highpass");
    assert.ok(hpNode, "expected 240Hz highpass filter node");
    assert.equal(hpNode.frequency.value, 240);

    // Check that click routed to hpNode and impact bypassed hpNode
    const sources = ac.nodes.filter((n) => n.kind === "source");
    const clickSrc = sources.find((s) => Math.abs(s.startedAt - 0.2) < 1e-6);
    const impactSrc = sources.find((s) => Math.abs(s.startedAt - 0.5) < 1e-6);
    assert.ok(clickSrc && impactSrc);
    assert.ok(clickSrc.connections[0].connections.includes(hpNode));
    assert.ok(!impactSrc.connections[0].connections.includes(hpNode));

    // Check ducking scheduled on music duck gain at t = 0.5
    const duckGain = ac.nodes.find(
      (n) => n.kind === "gain" && n.gain.ops.some((o) => o.op === "lin" && o.v === DEFAULT_DUCK_PROFILES.impact.depth)
    );
    assert.ok(duckGain, "expected sidechain ducking on impact");

    // Verify WAV header and sample peak <= maxPeak
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
    const view = new DataView(wav.buffer);
    let maxAbs = 0;
    for (let off = 44; off < wav.length; off += 2) {
      const sample = Math.abs(view.getInt16(off, true)) / 32768;
      if (sample > maxAbs) maxAbs = sample;
    }
    assert.ok(maxAbs <= 0.861 && maxAbs > 0.8, `expected peak capped at ~0.86, got ${maxAbs}`);
    assert.ok(UI_HIGHPASS_SFX.has("click") && !UI_HIGHPASS_SFX.has("impact"));
  } finally {
    restore();
  }
});

function makeRichMockContext({ sr = 48000, state = "running" } = {}) {
  const nodes = [];
  const ctx = {
    sampleRate: sr,
    currentTime: 0,
    state,
    destination: { kind: "destination", connections: [], connect(d) { return d; } },
    createGain() {
      const n = {
        kind: "gain",
        connections: [],
        disconnected: false,
        gain: makeMockParam(1),
        connect(dest) {
          this.connections.push(dest);
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(n);
      return n;
    },
    createDynamicsCompressor() {
      const n = makeMockNode("compressor");
      n.disconnect = () => { n.disconnected = true; };
      nodes.push(n);
      return n;
    },
    createConvolver() {
      const n = makeMockNode("convolver");
      n.disconnect = () => { n.disconnected = true; };
      nodes.push(n);
      return n;
    },
    createBiquadFilter() {
      const n = {
        kind: "biquad",
        type: "lowpass",
        connections: [],
        disconnected: false,
        frequency: makeMockParam(1000),
        Q: makeMockParam(0.7),
        connect(dest) {
          this.connections.push(dest);
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(n);
      return n;
    },
    createStereoPanner() {
      const n = {
        kind: "panner",
        connections: [],
        disconnected: false,
        pan: makeMockParam(0),
        connect(dest) {
          this.connections.push(dest);
          return dest;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(n);
      return n;
    },
    createBuffer(ch, len, sampleRate) {
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        numberOfChannels: ch,
        length: len,
        sampleRate,
        duration: len / sampleRate,
        copyToChannel(arr, idx) {
          data[idx].set(arr.subarray(0, len));
        },
        getChannelData(idx) {
          return data[idx];
        },
      };
    },
    createBufferSource() {
      const n = {
        kind: "source",
        connections: [],
        disconnected: false,
        buffer: null,
        loop: false,
        playbackRate: makeMockParam(1),
        startedAt: null,
        stoppedAt: null,
        onended: null,
        connect(dest) {
          this.connections.push(dest);
          return dest;
        },
        start(t = 0) {
          this.startedAt = t;
        },
        stop(t = 0) {
          this.stoppedAt = t;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(n);
      return n;
    },
    createOscillator() {
      const n = {
        kind: "osc",
        connections: [],
        disconnected: false,
        type: "sine",
        frequency: makeMockParam(440),
        detune: { value: 0 },
        connect(dest) {
          this.connections.push(dest);
          return dest;
        },
        start() {},
        stop() {},
        disconnect() {
          this.disconnected = true;
        },
      };
      nodes.push(n);
      return n;
    },
    nodes,
  };
  return ctx;
}

test("new DSP primitives produce finite non-zero buffers", () => {
  const [crinkleBuf] = allocBuffer(0.3, 1, 48000);
  addCrinkle(crinkleBuf, xorshift(7), 0, 0.25, 160, (u) => u * u, 1.0);
  let crinkleMax = 0;
  for (let i = 0; i < crinkleBuf.length; i++) {
    assert.ok(Number.isFinite(crinkleBuf[i]));
    crinkleMax = Math.max(crinkleMax, Math.abs(crinkleBuf[i]));
  }
  assert.ok(crinkleMax > 0.01, `expected non-zero crinkle, got ${crinkleMax}`);

  const re = new Float32Array([1, 0, -1, 0, 1, 0, -1, 0]);
  const im = new Float32Array(8);
  fft(re, im);
  assert.ok(re.every(Number.isFinite) && im.every(Number.isFinite));

  const pad = synthPadSpectrum({ f: 220, parts: [[1, 1], [2, 0.5]], N: 1 << 11, sr: 32000 });
  assert.equal(pad.ch.length, 2);
  assert.equal(pad.ch[0].length, 1 << 11);
  assert.ok(pad.ch[0].some((v) => Math.abs(v) > 0.01));

  const noise = synthNoiseSpectrum((hz) => (hz > 50 ? 1 / Math.sqrt(hz) : 0), { N: 1 << 11 });
  assert.equal(noise.ch.length, 2);
  assert.ok(noise.ch[1].some((v) => Math.abs(v) > 0.01));

  const ir = makeRoomIR(0.35, { sr: 44100 });
  assert.equal(ir.ch.length, 2);
  assert.ok(ir.ch[0].every(Number.isFinite));
  assert.ok(ir.ch[0].some((v) => Math.abs(v) > 0.01));
});

test("expanded DEFAULT_SOUND_PACK synthesizes all 32 SFX deterministically", () => {
  const expectedKeys = [
    "click", "select", "type", "page", "whoosh", "chime", "sub", "impact",
    "tick", "delete", "pop", "snap", "domino", "thud", "paper", "slam",
    "creak", "drip", "wave", "splash", "riser", "boom", "shimmer", "bell", "rise",
    "_flap", "_crease", "_plop", "_page", "_groan", "_chirp",
    "pluck", "marimba", "glass",
  ];
  for (const key of expectedKeys) {
    assert.equal(typeof DEFAULT_SOUND_PACK[key], "function", `missing SFX ${key}`);
    const res = DEFAULT_SOUND_PACK[key](3);
    assert.ok(Array.isArray(res.ch) && res.ch.length >= 1, `${key} channels missing`);
    assert.equal(res.sr, 48000);
    let peak = 0;
    for (const ch of res.ch) {
      for (let i = 0; i < ch.length; i++) {
        assert.ok(Number.isFinite(ch[i]), `${key} produced non-finite sample`);
        const a = Math.abs(ch[i]);
        if (a > peak) peak = a;
      }
    }
    assert.ok(peak > 0.05 && peak <= 0.9, `${key} peak out of range: ${peak}`);
  }
});

test("PAD_LIBRARY and getPadData synthesize and cache all 17 textures", () => {
  clearPadCache();
  const names = Object.keys(PAD_LIBRARY);
  assert.equal(names.length, 17);
  for (const name of names) {
    const first = getPadData(name, { N: 1 << 11 });
    const second = getPadData(name, { N: 1 << 11 });
    assert.ok(first, `pad ${name} failed`);
    assert.strictEqual(first, second, `pad ${name} cache miss`);
    assert.equal(first.ch.length, 2);
    assert.ok(first.ch[0].some((v) => Math.abs(v) > 0.005), `pad ${name} silent`);
    assert.ok(first.ch[0].every(Number.isFinite), `pad ${name} non-finite`);
  }
  clearPadCache();
});

test("scheduleTransitionFoley schedules all 6 neutral transitions + custom foley + reverse + ducking cleanly", () => {
  assert.deepEqual(TRANSITION_FOLEY_NAMES, [
    "fade",
    "portal-in",
    "portal-out",
    "morph-rect",
    "zoom-through",
    "iris",
  ]);
  const ctx = makeRichMockContext();
  const master = ctx.createGain();
  const trBus = ctx.createGain();
  const hallSend = ctx.createGain();
  const roomSend = ctx.createGain();
  trBus.connect(master);
  hallSend.connect(master);
  roomSend.connect(master);

  const padCache = new Map();
  const sfxCache = new Map();
  const ducks = [];
  const helpers = {
    getPadBuffer(name) {
      if (padCache.has(name)) return padCache.get(name);
      const data = getPadData(name, { N: 1 << 11 });
      const buf = ctx.createBuffer(data.ch.length, data.ch[0].length, data.sr);
      data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
      padCache.set(name, buf);
      return buf;
    },
    getSfxBuffer(name, v = 0) {
      const k = `${name}:${v}`;
      if (sfxCache.has(k)) return sfxCache.get(k);
      const data = DEFAULT_SOUND_PACK[name](v + 1);
      const buf = ctx.createBuffer(data.ch.length, data.ch[0].length, data.sr);
      data.ch.forEach((c, idx) => buf.copyToChannel(c, idx));
      const entry = { buf, room: data.room || 0, hall: data.hall || 0 };
      sfxCache.set(k, entry);
      return entry;
    },
    scheduleDuck(atTime, profile) {
      ducks.push({ atTime, profile });
    },
  };

  for (const name of TRANSITION_FOLEY_NAMES) {
    const h = scheduleTransitionFoley(
      ctx,
      { trBus, hallSend, roomSend },
      helpers,
      { name, dur: 1.6, reverse: false, t0: 0.1, seed: 42 }
    );
    assert.ok(h.end > h.t1 && h.t1 > 0.1);
    h.fade(0.3, 0.5);
    h.free();
  }

  // Custom declarative foley + ducking
  const decl = scheduleTransitionFoley(
    ctx,
    { trBus, hallSend, roomSend },
    helpers,
    {
      name: "prism-wipe",
      dur: 1.35,
      reverse: false,
      t0: 0.15,
      seed: 17,
      foley: {
        pad: "pink",
        filter: "bandpass",
        freq: [350, 1800, 500],
        gain: 0.25,
        tone: { pad: "glass", harm: 12, gain: 0.1 },
        hits: [{ sfx: "select", at: 0.7, gain: 0.35 }],
        duck: { at: 0.25, profile: { depth: 0.5, attack: 0.02, hold: 0.04, release: 0.25 } },
      },
    }
  );
  assert.ok(decl.end > 1.5);
  decl.free();

  // Custom function foley
  let fnCalled = false;
  const fnHandle = scheduleTransitionFoley(
    ctx,
    { trBus, hallSend, roomSend },
    helpers,
    {
      name: "custom-fn",
      dur: 1.2,
      reverse: false,
      t0: 0.2,
      seed: 21,
      foley: ({ noiseSweep, hitAt }) => {
        fnCalled = true;
        noiseSweep("brown", "lowpass", [[0, 0], [0.5, 0.3], [1, 0]], [[0, 120], [1, 600]]);
        hitAt("chime", 0.6, { g: 0.3 });
      },
    }
  );
  assert.equal(fnCalled, true);
  fnHandle.free();

  const rev = scheduleTransitionFoley(
    ctx,
    { trBus, hallSend, roomSend },
    helpers,
    { name: "portal-in", dur: 1.4, reverse: true, t0: 0.2, seed: 99 }
  );
  assert.ok(rev.end > 1.5);
  rev.free();

  assert.ok(ducks.length >= 3, `expected duck cues for portal-in, zoom-through, and declarative duck, got ${ducks.length}`);
  assert.ok(ctx.nodes.some((n) => n.kind === "source" && n.startedAt !== null));
  assert.ok(ctx.nodes.some((n) => n.kind === "panner" && n.pan.ops.length > 0));
});

test("createParamController and createSynthAudio().param() ramp, breathe, and decay", () => {
  const ctx = makeRichMockContext();
  const audio = createSynthAudio({ context: ctx });

  for (const name of Object.keys(BUILTIN_PARAM_LAYERS)) {
    audio.param(name, 0.7, { hold: 0.2 });
    audio.update(0.05, { scene: "s1" });
    assert.ok(audio.getParam(name) > 0.15, `${name} should ramp up`);
  }

  // Advance beyond hold window without refreshing param so voices decay and stop
  for (let i = 0; i < 30; i++) {
    ctx.currentTime += 0.15;
    audio.update(0.15, { scene: "s1" });
  }
  assert.ok(audio.getParam("wind") < 0.002);
  const stoppedSources = ctx.nodes.filter((n) => n.kind === "source" && n.stoppedAt !== null);
  assert.ok(stoppedSources.length >= 5, "decayed ambient voices should schedule stop()");

  // Scene switch resets active param targets immediately
  audio.param("tension", 0.9, { hold: 5 });
  audio.update(0.05, { scene: "s1" });
  assert.ok(audio.getParam("tension") > 0.2);
  audio.update(0.5, { scene: "s2" });
  assert.ok(audio.getParam("tension") < 0.15);

  // Direct controller stopAll disconnects synchronously
  const ctrl = createParamController({
    getContext: () => ctx,
    getBus: () => ctx.destination,
    getPadBuffer: () => ctx.createBuffer(2, 512, 32000),
  });
  ctrl.set("hum", 0.8);
  ctrl.update(0.05);
  assert.ok(ctrl.get("hum") > 0.2);
  ctrl.stopAll();
  assert.equal(ctrl.get("hum"), 0);
});

test("renderAudioMix integrates transitionEvents and paramEvents with ducking and peak cap", async () => {
  const captured = { contexts: [] };
  const restore = installMockOfflineAudioContext(captured);
  try {
    const wav = await renderAudioMix({
      score: {
        bpm: 120,
        cues: {
          main(m, bar, t, b) {
            m.sub(t, 38, b, 0.25);
          },
        },
        defaultCue: "main",
      },
      timeline: [{ t: 0, scene: "s1", beat: 0 }, { t: 1.5, scene: "s2", beat: 0 }],
      sfxEvents: [{ t: 0.2, name: "click", opts: { gain: 0.5 } }],
      transitionEvents: [
        { t: 0.4, name: "zoom-through", dur: 1.2, reverse: false },
        {
          t: 1.8,
          name: "prism-wipe",
          dur: 1.1,
          reverse: false,
          foley: {
            pad: "pink",
            freq: [300, 1500, 420],
            gain: 0.2,
            hits: [{ sfx: "select", at: 0.7, gain: 0.3 }],
          },
        },
      ],
      paramEvents: [
        { t: 0.1, name: "wind", value: 0.6 },
        { t: 0.8, name: "wind", value: 0.85 },
        { t: 1.4, name: "wind", value: 0.0 },
      ],
      duration: 3.2,
      sr: 8000,
      maxPeak: 0.86,
    });

    const ac = captured.contexts[0];
    const sources = ac.nodes.filter((n) => n.kind === "source");
    const panners = ac.nodes.filter((n) => n.kind === "panner");
    assert.ok(sources.length >= 10, `expected foley + ambient sources, got ${sources.length}`);
    assert.ok(panners.length >= 3, `expected stereo panners, got ${panners.length}`);

    const duckGain = ac.nodes.find(
      (n) => n.kind === "gain" && n.gain.ops.some((o) => o.op === "lin" && o.v <= 0.5)
    );
    assert.ok(duckGain, "expected zoom-through transition ducking on music bus");

    assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
    const view = new DataView(wav.buffer);
    let maxAbs = 0;
    for (let off = 44; off < wav.length; off += 2) {
      const sample = Math.abs(view.getInt16(off, true)) / 32768;
      if (sample > maxAbs) maxAbs = sample;
    }
    assert.ok(maxAbs <= 0.861, `expected peak <= 0.86, got ${maxAbs}`);
  } finally {
    restore();
  }
});
