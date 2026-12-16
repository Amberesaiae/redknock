// A smoke test of the render layer without a GPU: it builds the board,
// gnomes and effects on a plain three.js scene and draws a whole autopilot
// run through them, frame by frame, so a thrown error or a NaN in a matrix
// shows up here rather than on a player's screen. It does not look at
// pixels; there is no renderer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { nodeRules } from "./node-rules.mjs";
import { diff } from "../src/sim/events.js";
import { Board } from "../src/render/board.js";
import { Gnomes, loadModel } from "../src/render/gnomes.js";
import { Effects } from "../src/render/fx.js";
import { lineUp } from "../src/render/cast.js";

// GLTFLoader fetches; Node's fetch has no file: URLs, so serve them here.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("file:")) return new Response(await readFile(new URL(url)));
  return realFetch(input, init);
};

// FileLoader reports progress with the browser's ProgressEvent.
globalThis.ProgressEvent ??= class ProgressEvent extends Event {
  constructor(type, o = {}) {
    super(type);
    Object.assign(this, o);
  }
};

const R = await nodeRules();
const L = R.L;
const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
const MODELS = new URL("../../assets/gnomes/", import.meta.url);

function fakeStage() {
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 80);
  camera.position.set(0, 14, 9);
  camera.lookAt(0, 0, 0);
  return { scene: new THREE.Scene(), camera, tokens, reduceMotion: false, kick() {} };
}

function finiteScene(scene) {
  let bad = 0;
  scene.traverse((o) => {
    o.updateMatrixWorld(true);
    if (!o.matrixWorld.elements.every(Number.isFinite)) bad++;
    if (o.isInstancedMesh) {
      const a = o.instanceMatrix.array;
      for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(a[i])) return bad++;
    }
  });
  return bad;
}

test("board, gnomes and effects draw a whole run with no errors", async () => {
  const stage = fakeStage();
  const board = new Board(stage, R);
  const fx = new Effects(stage, L);
  for (const [i, name] of tokens.zoneThemes.entries()) {
    const th = tokens.themes[name];
    board.setTheme(th);
    fx.setTheme(th, tokens);
    assert.ok(th, `zone ${i}`);
  }
  const gnomes = new Gnomes(stage, L, lineUp("pip"), MODELS);
  await gnomes.ready;

  const seed = R.daySeed(20435);
  R.newRun(seed);
  board.reset();
  const th = tokens.themes[tokens.zoneThemes[R.zone(seed)]];
  board.setTheme(th);
  fx.setTheme(th, tokens);
  let prev = R.newSnapshot();
  let cur = R.newSnapshot();
  R.snapshot(cur);
  prev.set(cur);
  const seen = new Set();
  let t = 0;
  for (;;) {
    const go = R.step(R.autopilot(9));
    [prev, cur] = [cur, prev];
    R.snapshot(cur);
    const ev = diff(prev, cur, L, (n) => R.caveSquare(n));
    for (const e of ev) seen.add(e.kind);
    fx.react(ev);
    gnomes.react(ev, t);
    for (const alpha of [0, 0.5]) {
      t += 0.025;
      board.update(prev, cur, alpha, t);
      gnomes.update(prev, cur, alpha, 0.025, t);
      fx.update(0.025, 720);
    }
    if (R.tick() % 400 === 0) assert.equal(finiteScene(stage.scene), 0, `tick ${R.tick()}`);
    if (!go) break;
  }
  assert.equal(finiteScene(stage.scene), 0, "end");
  for (const k of ["place", "burst", "crack"]) assert.ok(seen.has(k), `saw ${k}`);

  // A second run on another cave rebuilds the static board.
  R.newRun(R.daySeed(20436));
  board.reset();
  R.snapshot(cur);
  prev.set(cur);
  board.update(prev, cur, 0, t);
  assert.equal(finiteScene(stage.scene), 0, "second cave");
  gnomes.dispose();
});

test("the gnome models load and carry the face keys the moods use", async () => {
  const stage = fakeStage();
  const gnomes = new Gnomes(stage, L, lineUp("bramble"), MODELS);
  await gnomes.ready;
  const withFaces = gnomes.views.filter((v) => v.face.length > 0);
  assert.equal(withFaces.length, 4, "all four use their model, with face keys");
  gnomes.dispose();
});

test("every view finds all six bones it moves", async () => {
  const stage = fakeStage();
  const gnomes = new Gnomes(stage, L, lineUp("bramble"), MODELS);
  await gnomes.ready;
  for (const v of gnomes.views) assert.equal(Object.keys(v.bones ?? {}).length, 6, v.who.id);
  gnomes.dispose();
});

test("dispose frees owned GPU parts and keeps shared model parts (S3-23)", async () => {
  const stage = fakeStage();
  const gnomes = new Gnomes(stage, L, lineUp("bramble"), MODELS);
  await gnomes.ready;
  const disposed = new Set();
  const watch = (x) => x?.addEventListener?.("dispose", () => disposed.add(x));
  watch(gnomes.glow);
  const owned = [];
  const shared = [];
  for (const v of gnomes.views) {
    owned.push(v.lanternFlame.geometry, v.lanternFlame.material);
    // Crew marks (ring, player marker) and the dizzy stars are owned.
    for (const part of [v.ring, v.arrow, v.stars]) {
      part?.traverse((o) => { if (o.geometry) owned.push(o.geometry); if (o.material) owned.push(o.material); });
    }
    // The model's geometry and materials are shared with the cache: the
    // model is drawn as it was made, with no rim or tint on top (clarity).
    v.model.traverse((o) => { if (o.geometry) shared.push(o.geometry); if (o.material) shared.push(o.material); });
    (await loadModel(MODELS, v.who.id))?.traverse((o) => { if (o.material) shared.push(o.material); });
  }
  [...owned, ...shared].forEach(watch);
  gnomes.dispose();
  gnomes.dispose(); // twice is safe
  assert.ok(disposed.has(gnomes.glow), "glow texture disposed");
  for (const x of owned) assert.ok(disposed.has(x), "owned part disposed");
  for (const x of shared) assert.ok(!disposed.has(x), "cached model part kept for the next cast");
  assert.equal(stage.scene.children.includes(gnomes.group), false);

  // Board: rebuilding the static cave disposes the per-run scenery
  // materials and geometries, never the session materials. (The scenery
  // terrace/props replaced the old per-run lamp/halo materials.)
  const board = new Board(stage, R);
  board.setTheme(tokens.themes.lanternGalleries);
  R.newRun(R.daySeed(20435));
  const snap = R.newSnapshot();
  R.snapshot(snap);
  board.update(snap, snap, 0, 0);
  const sessionMats = new Set(Object.values(board.mat));
  const perRun = [];
  board.scenery.group.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if (!sessionMats.has(m) && !perRun.includes(m)) perRun.push(m);
  });
  assert.ok(perRun.length >= 2, "scenery owns per-run materials");
  perRun.forEach(watch);
  const sharedMat = board.mat.floor;
  watch(sharedMat);
  board.reset();
  board.update(snap, snap, 0, 0);
  for (const m of perRun) assert.ok(disposed.has(m), "per-run material disposed on rebuild");
  assert.ok(!disposed.has(sharedMat), "session material kept");
  board.dispose();
  assert.ok(disposed.has(sharedMat), "board.dispose frees session materials");
});
