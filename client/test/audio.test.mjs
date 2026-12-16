// audio.test.mjs plays every sound on a stand-in Web Audio context (Node has
// none) and checks what can be checked without ears: nothing fails, nothing
// plays when muted, no single layer is loud enough to clip, knocks differ
// from one another, the cave-in rumble builds and stops, and small sounds
// give way when many play at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Sound, VOICE_BUDGET, SMALL_BUDGET } from "../src/audio/audio.js";

class Param {
  constructor(v = 0) {
    this.value = v;
    this.events = [];
  }
  setValueAtTime(v, t) { this.events.push(["set", v, t]); this.value = v; return this; }
  exponentialRampToValueAtTime(v, t) { this.events.push(["exp", v, t]); return this; }
  linearRampToValueAtTime(v, t) { this.events.push(["lin", v, t]); return this; }
  setTargetAtTime(v, t, k) { this.events.push(["target", v, t, k]); return this; }
  cancelScheduledValues() { return this; }
  get peak() {
    return Math.max(this.value, ...this.events.map((e) => e[1]));
  }
}
class Node {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    ctx.made.push(this);
  }
  connect(n) { return n; }
}
class FakeContext {
  constructor() {
    this.made = [];
    this.currentTime = 10;
    this.sampleRate = 8000;
    this.state = "running";
    this.destination = new Node(this, "dest");
    this.live = []; // started sources, so a test can end them
  }
  resume() { this.state = "running"; }
  createGain() { const n = new Node(this, "gain"); n.gain = new Param(1); return n; }
  createBiquadFilter() { const n = new Node(this, "filter"); n.frequency = new Param(350); n.Q = new Param(1); return n; }
  createDynamicsCompressor() {
    const n = new Node(this, "comp");
    for (const k of ["threshold", "knee", "ratio", "attack", "release"]) n[k] = new Param();
    return n;
  }
  createConvolver() { return new Node(this, "convolver"); }
  createBuffer(ch, len) {
    const data = Array.from({ length: ch }, () => new Float32Array(len));
    return { getChannelData: (i) => data[i] };
  }
  source(kind) {
    const n = new Node(this, kind);
    n.start = (t, off) => { n.startAt = t; n.offset = off; this.live.push(n); };
    n.stop = (t) => { n.stopAt = t; };
    return n;
  }
  createBufferSource() { return this.source("noise"); }
  createOscillator() { const n = this.source("osc"); n.frequency = new Param(440); return n; }
  endAll() {
    for (const n of this.live.splice(0)) n.onended?.();
  }
}

function sound() {
  globalThis.AudioContext = FakeContext;
  const s = new Sound();
  s.unlock();
  return s;
}

const KINDS = ["place", "burst", "crack", "ore", "barrel", "pickup", "pickup-far", "left", "knock", "out", "cave", "tremble", "fuse", "end", "ui"];

test("every sound plays, and no single layer is loud enough to clip", () => {
  const s = sound();
  for (const k of KINDS) s.play(k, { kit: 2, won: true });
  s.step(1, 1, true, 1.2);
  s.sputter(1, 1);
  s.blip(1, "laugh");
  const gains = s.ctx.made.filter((n) => n.kind === "gain" && n !== s.master && n !== s.echoIn);
  assert.ok(gains.length > 50);
  for (const g of gains) assert.ok(g.gain.peak <= 0.6, `a layer peaks at ${g.gain.peak}`);
  // The chain ends in a compressor, so a pile-up is held under the ceiling.
  assert.ok(s.comp.threshold.value < 0 && s.comp.ratio.value >= 4);
});

test("muted, nothing plays; volume and mute set the master level", () => {
  const s = sound();
  s.setVolume(0.5);
  assert.equal(s.master.gain.value, 0.5 * 0.6);
  s.setMuted(true);
  assert.equal(s.master.gain.value, 0);
  const before = s.ctx.made.length;
  for (const k of KINDS) s.play(k);
  s.step(1, 1);
  s.sputter(1);
  s.rumble(0.8);
  assert.equal(s.ctx.made.length, before);
  assert.equal(s.rumbleVoice, null);
});

test("no two knocks are the same", () => {
  const s = sound();
  const pitches = () => {
    const from = s.ctx.made.length;
    s.react([{ kind: "burst", gnome: 0, square: 1 }], [1, 1, 1, 1]);
    return s.ctx.made.slice(from).filter((n) => n.kind === "osc").map((n) => n.frequency.events[0][1]);
  };
  const a = pitches();
  const b = pitches();
  assert.ok(a.length >= 2);
  assert.notDeepEqual(a, b);
});

test("a pile of knocks in one tick is thinned, not stacked at full weight", () => {
  const s = sound();
  const from = s.ctx.made.length;
  s.react([1, 2, 3, 4, 5].map((q) => ({ kind: "burst", gnome: 0, square: q })), [1, 1, 1, 1]);
  const made = s.ctx.made.slice(from);
  const thumps = made.filter((n) => n.kind === "gain" && n.gain.events.some((e) => e[0] === "exp" && e[1] > 0.5));
  assert.ok(thumps.length <= 1, `full-weight thumps: ${thumps.length}`);
});

test("the cave-in rumble builds with its level and stops at zero", () => {
  const s = sound();
  s.rumble(0.2);
  const v = s.rumbleVoice;
  assert.ok(v);
  const low = v.gain.gain.events.at(-1)[1];
  s.rumble(1);
  assert.equal(s.rumbleVoice, v, "one voice, not one a tick");
  const high = v.gain.gain.events.at(-1)[1];
  assert.ok(high > low * 2, `${low} -> ${high}`);
  s.rumble(0);
  assert.equal(s.rumbleVoice, null);
  assert.ok(v.src.stopAt > 0);
});

test("small sounds give way first when many play at once", () => {
  const s = sound();
  while (s.voices < SMALL_BUDGET) s.play("burst");
  const before = s.ctx.made.length;
  s.step(1, 1);
  s.sputter(1);
  assert.equal(s.ctx.made.length, before, "steps and sputter dropped");
  s.play("knock");
  assert.ok(s.ctx.made.length > before, "a knocked-silly sound still plays");
  s.ctx.endAll();
  assert.equal(s.voices, 0, "voices are counted back down as they end");
  assert.ok(VOICE_BUDGET > SMALL_BUDGET);
});

test("footsteps differ step to step, and a far rival's are quieter", () => {
  const s = sound();
  const level = (near) => {
    const from = s.ctx.made.length;
    s.step(1, near, false, 1);
    return Math.max(...s.ctx.made.slice(from).filter((n) => n.kind === "gain").map((n) => n.gain.peak));
  };
  const a = level(1);
  const b = level(1);
  const far = level(0.2);
  assert.notEqual(a, b);
  assert.ok(far < Math.min(a, b) * 0.5);
});
