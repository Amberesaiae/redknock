// feel.test.mjs checks the walk's weight (render/feel.js): footfalls timed to
// the ground covered, the lean's spring, and that none of it moves where the
// player's gnome is drawn (render/gnomes.js on top of render/motion.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { Stride, Lean, LEAN, STEPS_PER_SQUARE, JUMP_SQUARES } from "../src/render/feel.js";
import { Lead } from "../src/render/motion.js";
import { Gnomes } from "../src/render/gnomes.js";
import { lineUp } from "../src/render/cast.js";
import { boardToWorld } from "../src/render/scene.js";
import { nodeRules } from "./node-rules.mjs";

const walk = (stride, squares, frames) => {
  let n = 0;
  for (let i = 0; i < frames; i++) n += stride.advance(squares / frames);
  return n;
};

test("two footfalls a square, at any frame rate", () => {
  for (const frames of [6, 10, 33, 144]) {
    const s = new Stride();
    assert.equal(walk(s, 3, frames), 3 * STEPS_PER_SQUARE, `${frames} frames`);
  }
});

test("at the rules' pace that is four steps a second, two when knocked silly", () => {
  // 10 ticks a square at 20 a second (rules spec 2.2); dizzy is half pace.
  const s = new Stride();
  assert.equal(walk(s, 2, 60), 4);
  const d = new Stride();
  assert.equal(walk(d, 1, 60), 2);
});

test("a jump (a new run, a respawn) is not a step", () => {
  const s = new Stride();
  assert.equal(s.advance(JUMP_SQUARES + 0.1), 0);
  assert.equal(s.steps, 0);
});

test("a foot lands at the bottom of the bob, with the legs at full swing", () => {
  const s = new Stride();
  walk(s, 0.5, 20);
  assert.ok(s.lift < 1e-5, `lift ${s.lift}`);
  assert.ok(Math.abs(Math.abs(Math.sin(s.angle)) - 1) < 1e-6, "legs fully out on a footfall");
  s.advance(0.5 / STEPS_PER_SQUARE);
  assert.ok(Math.abs(s.lift - 1) < 1e-6, "top of the bob mid-stride");
});

test("stopping mid-stride plants both feet; stopping on a footfall does not", () => {
  const s = new Stride();
  walk(s, 0.5, 10);
  assert.equal(s.stop(), false);
  s.advance(0.2);
  assert.equal(s.stop(), true);
  assert.ok(s.phase < 1e-6, "the next walk starts from a planted foot");
});

test("the lean springs into a walk and rocks back past upright on a stop", () => {
  const l = new Lean();
  for (let i = 0; i < 30; i++) l.update(LEAN, 1 / 60);
  assert.ok(Math.abs(l.angle - LEAN) < LEAN * 0.15, `leaning ${l.angle}`);
  let least = Infinity;
  for (let i = 0; i < 60; i++) least = Math.min(least, l.update(0, 1 / 60));
  assert.ok(least < -LEAN * 0.1, `rocks back to ${least}`);
  assert.ok(Math.abs(l.angle) < LEAN * 0.1, `settles, at ${l.angle}`);
  // Steady at a slow frame rate too.
  const slow = new Lean();
  for (let i = 0; i < 10; i++) slow.update(LEAN, 0.1);
  assert.ok(Number.isFinite(slow.angle) && Math.abs(slow.angle - LEAN) < LEAN * 0.2);
});

// GLTFLoader fetches; Node's fetch has no file: URLs, so serve them here.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("file:")) return new Response(await readFile(new URL(url)));
  return realFetch(input, init);
};
globalThis.ProgressEvent ??= class ProgressEvent extends Event {};

test("the walk's weight never moves where the player's gnome is drawn, and its steps are heard", async () => {
  const R = await nodeRules();
  const L = R.L;
  const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), tokens };
  const gnomes = new Gnomes(stage, L, lineUp("pip"), new URL("../../assets/gnomes/", import.meta.url));
  await gnomes.ready;
  const steps = [0, 0, 0, 0];
  gnomes.onStep = (i, pos, weight) => {
    assert.ok(weight > 0 && weight <= 1);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.z));
    steps[i]++;
  };
  R.newRun(R.daySeed(20440));
  let prev = R.newSnapshot();
  let cur = R.newSnapshot();
  R.snapshot(cur);
  prev.set(cur);
  const lead = new Lead(L.sub);
  const twin = new Lead(L.sub); // the same lead, fed the same, without the gnome on top
  const want = new THREE.Vector3();
  let t = 0;
  for (let tick = 0; tick < 600; tick++) {
    const sym = R.autopilot(3);
    R.step(sym);
    [prev, cur] = [cur, prev];
    R.snapshot(cur);
    lead.sentDir(sym % 5);
    twin.sentDir(sym % 5);
    const intent = R.autopilot(3) % 5; // a stand-in for the next key
    for (const alpha of [0.2, 0.6]) {
      t += 0.025;
      gnomes.update(prev, cur, alpha, 0.025, t, { lead, intent, tick: cur[0] });
      const o = L.gnomes;
      const a = { px: prev[o], py: prev[o + 1], dir: prev[o + 2], dizzy: prev[o + 4], out: (prev[o + 7] & 1) !== 0 };
      const g = { px: cur[o], py: cur[o + 1], dir: cur[o + 2], dizzy: cur[o + 4], out: (cur[o + 7] & 1) !== 0 };
      const [x, y] = twin.place(a, g, cur[0], alpha, intent, 0.025);
      boardToWorld(L.W, L.H, x / L.sub, y / L.sub, want);
      const at = gnomes.views[0].root.position;
      assert.ok(Math.abs(at.x - want.x) < 1e-9 && Math.abs(at.z - want.z) < 1e-9, `tick ${tick}: drawn at ${at.x},${at.z}, lead says ${want.x},${want.z}`);
    }
  }
  assert.ok(steps[0] > 20, `player steps: ${steps[0]}`);
  assert.ok(steps.slice(1).some((n) => n > 20), `rival steps: ${steps}`);
  gnomes.dispose();
});
