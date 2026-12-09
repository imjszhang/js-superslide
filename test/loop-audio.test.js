import test from "node:test";
import assert from "node:assert/strict";
import { foldCircularStereo, renderAudioMix } from "../packages/superslide/src/audio/index.js";
import { parseWavPcm16 } from "../cli/oracle.js";

test("foldCircularStereo preserves exact length and wraps tail energy modulo N", () => {
  const rawL = new Float32Array([0.2, 0.1, 0.0, 0.0, 0.4, 0.25]);
  const rawR = new Float32Array([-0.2, -0.1, 0.0, 0.0, -0.3, -0.15]);
  const { L, R } = foldCircularStereo(rawL, rawR, 4);
  assert.equal(L.length, 4);
  assert.equal(R.length, 4);
  assert.ok(Math.abs(L[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(L[1] - 0.35) < 1e-6);
  assert.ok(Math.abs(R[0] - -0.5) < 1e-6);
  assert.ok(Math.abs(R[1] - -0.25) < 1e-6);
});

test("renderAudioMix with score.loop renders exact sample count and circular wrap tail", async () => {
  const Prev = globalThis.OfflineAudioContext;
  class MockLoopOfflineAudioContext {
    constructor(channels, length, sampleRate) {
      this.channels = channels;
      this.length = length;
      this.sampleRate = sampleRate;
      this.destination = { connect: () => {} };
    }
    _node() {
      return {
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} },
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 1 },
        attack: { value: 0 },
        release: { value: 0 },
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        detune: { value: 0 },
        Q: { value: 0 },
        playbackRate: { value: 1 },
        buffer: null,
        connect(d) { return d; },
        start() {},
        stop() {},
      };
    }
    createGain() { return this._node(); }
    createDynamicsCompressor() { return this._node(); }
    createConvolver() { return this._node(); }
    createBiquadFilter() { return this._node(); }
    createStereoPanner() { return { ...this._node(), pan: { value: 0 } }; }
    createOscillator() { return this._node(); }
    createBufferSource() { return this._node(); }
    createBuffer(ch, len, sr) {
      const d = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        numberOfChannels: ch,
        length: len,
        sampleRate: sr,
        copyToChannel(a, i) { d[i].set(a.subarray(0, len)); },
        getChannelData(i) { return d[i]; },
      };
    }
    async startRendering() {
      // Write signal ONLY into the tail past sample 8000 (1.0s) so we verify modulo wrap into [0, 8000)!
      const out = this.createBuffer(2, this.length, this.sampleRate);
      const l = out.getChannelData(0);
      const r = out.getChannelData(1);
      for (let i = 8000; i < 8400 && i < this.length; i++) {
        l[i] = 0.5;
        r[i] = -0.5;
      }
      return out;
    }
  }
  globalThis.OfflineAudioContext = MockLoopOfflineAudioContext;
  try {
    const wav = await renderAudioMix({
      score: {
        bpm: 120,
        continuous: true,
        continuousCue: "master",
        loop: true,
        loopTail: 0.5,
        cues: { master() {} },
      },
      timeline: [{ t: 0, scene: "loop", beat: 0 }],
      duration: 1.0,
      sr: 8000,
    });
    const parsed = parseWavPcm16(wav);
    assert.equal(parsed.samples.length, 16000); // 1.0s * 8000 * 2 channels
    // Wrapped energy appears at sample 0..399
    assert.ok(parsed.samples[0] > 10000, `expected wrapped sample[0] > 10000, got ${parsed.samples[0]}`);
    assert.ok(parsed.samples[1] < -10000);
    // Samples after wrapped tail remain silent
    assert.equal(parsed.samples[1000], 0);
  } finally {
    globalThis.OfflineAudioContext = Prev;
  }
});
