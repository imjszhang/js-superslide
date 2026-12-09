import test from "node:test";
import assert from "node:assert/strict";
import {
  createMusicBus,
  scheduleDuck,
  renderAudioMix,
  DEFAULT_DUCK_PROFILES,
  UI_HIGHPASS_SFX,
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
