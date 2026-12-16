// personality.test.mjs checks that each Knocker moves in their own way
// (render/personality.js), that it never changes where a gnome is drawn or
// how fast it goes, and that each gnome carries one clear crew mark and
// nothing over its face (render/gnomes.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GAITS, GAIT_OF, gaitFor, gaitName, fidget, FIDGET_SECONDS, Reaction, REACTIONS, reactionsFor, FLINCH_SQUARES } from "../src/render/personality.js";
import { Stride } from "../src/render/feel.js";
import { Lead } from "../src/render/motion.js";
import { Gnomes, MARKS, CREW } from "../src/render/gnomes.js";
import { CAST, lineUp } from "../src/render/cast.js";
import { boardToWorld } from "../src/render/scene.js";
import { nodeRules } from "./node-rules.mjs";

test("every Knocker has a gait, and the four of a run move four different ways", () => {
  for (const c of CAST) assert.ok(GAITS[GAIT_OF[c.id]], `${c.id} has no gait`);
  // Every player pick gives a run with at least three different gaits, and
  // the default line-up all four.
  for (const c of CAST) {
    const kinds = new Set(lineUp(c.id).map(gaitName));
    assert.ok(kinds.size >= 3, `${c.id}'s run: ${[...kinds]}`);
  }
  assert.equal(new Set(lineUp("bramble").map(gaitName)).size, 4);
  assert.equal(gaitFor({ id: "nobody" }), GAITS.bouncy);
});

test("gaits differ where it shows, and stay small", () => {
  const g = GAITS;
  assert.ok(g.bouncy.bob > g.heavy.bob * 2, "bouncy lifts, heavy does not");
  assert.ok(g.quick.steps > g.bouncy.steps && g.bouncy.steps > g.heavy.steps, "quick has the shortest steps, heavy the longest");
  assert.ok(g.heavy.roll > g.quick.roll * 3, "heavy waddles");
  assert.ok(g.swagger.twist > 2 * Math.max(g.bouncy.twist, g.heavy.twist, g.quick.twist), "swagger swings the hips");
  assert.ok(g.heavy.weight > g.quick.weight, "heavy lands harder");
  for (const [name, x] of Object.entries(g)) {
    assert.ok(x.steps >= 1.4 && x.steps <= 3, `${name} steps ${x.steps}`);
    assert.ok(x.bob <= 0.12 && x.squash <= 0.15 && x.lean <= 0.22 && x.roll <= 0.1 && x.twist <= 0.22, name);
    assert.ok(x.weight > 0 && x.weight <= 1, name);
  }
});

test("a gait changes the cadence, never the pace: footfalls follow ground covered", () => {
  for (const [name, x] of Object.entries(GAITS)) {
    const s = new Stride(x.steps);
    let n = 0;
    // Five squares at the rules' pace, 10 ticks a square, in 60 fps frames.
    for (let f = 0; f < 150; f++) n += s.advance(5 / 150);
    assert.equal(n, Math.floor(5 * x.steps + 1e-6), name);
  }
});

test("fidgets: none in the first second still, then small and now and then, each its own", () => {
  const o = {};
  for (const name of Object.keys(GAITS)) {
    fidget(name, 0.5, 0, o);
    assert.deepEqual([o.lift, o.roll, o.turn, o.headX, o.headZ, o.armL, o.armR], [0, 0, 0, 0, 0, 0, 0], name);
    let busy = 0;
    let most = 0;
    for (let t = 1; t < 21; t += 0.05) {
      fidget(name, t, 1, o);
      const size = Math.abs(o.roll) + Math.abs(o.turn) + Math.abs(o.headZ) + Math.abs(o.armL) + Math.abs(o.armR) + Math.abs(o.lift) * 4;
      if (size > 0.05) busy++;
      most = Math.max(most, Math.abs(o.lift), Math.abs(o.roll));
    }
    const share = busy / 400;
    assert.ok(share > 0.05 && share < 0.45, `${name} fidgets ${Math.round(share * 100)}% of the time`);
    assert.ok(most <= 0.1, `${name} fidget size ${most}`);
  }
  // Four gnomes standing side by side never fidget as one.
  const a = {};
  const b = {};
  let same = 0;
  for (let t = 1; t < 10; t += 0.1) {
    fidget("bouncy", t, 0, a);
    fidget("bouncy", t, 1, b);
    if (a.lift > 0.01 && Math.abs(a.lift - b.lift) < 1e-6) same++;
  }
  assert.ok(same < 3, `in step ${same} times`);
  assert.ok(FIDGET_SECONDS < 1.2);
});

const W = 13;
const at = (spots) => (i) => spots[i] ?? null;

test("reactions: pickup hops, setting a charge nods, a knock nearby flinches, knocked silly jolts", () => {
  const spots = [[1, 1], [3, 1], [9, 9], [2, 2]];
  const sq = (x, y) => y * W + x;
  assert.deepEqual(reactionsFor([{ kind: "pickup", gnome: 2, count: 1 }], at(spots), W), [{ gnome: 2, kind: "hop" }]);
  assert.deepEqual(reactionsFor([{ kind: "place", gnome: 1, square: sq(3, 1) }], at(spots), W), [{ gnome: 1, kind: "nod" }]);
  // A burst at (1, 2): gnomes 0, 1 and 3 are within reach of a flinch, 2 is far.
  const near = reactionsFor([{ kind: "burst", slot: 0, gnome: 0, square: sq(1, 2) }], at(spots), W).map((r) => `${r.gnome}${r.kind}`);
  assert.deepEqual(near.sort(), ["0flinch", "1flinch", "3flinch"]);
  assert.ok(Math.hypot(2, 1) <= FLINCH_SQUARES && Math.hypot(8, 7) > FLINCH_SQUARES);
  // Knocked silly by that burst: a jolt, not a flinch as well.
  const hit = reactionsFor([{ kind: "burst", slot: 0, gnome: 0, square: sq(1, 2) }, { kind: "knock", gnome: 3, square: sq(2, 2) }], at(spots), W);
  assert.ok(hit.some((r) => r.gnome === 3 && r.kind === "jolt"));
  assert.ok(!hit.some((r) => r.gnome === 3 && r.kind === "flinch"));
  // A gnome out of play does not react to a burst.
  const out = reactionsFor([{ kind: "burst", slot: 0, gnome: 0, square: sq(1, 2) }], at([null, null, null, [1, 2]]), W);
  assert.deepEqual(out, [{ gnome: 3, kind: "flinch" }]);
  // Two bursts on one tick flinch a gnome once.
  const two = reactionsFor([{ kind: "burst", square: sq(1, 2) }, { kind: "burst", square: sq(2, 1) }], at([[1, 1]]), W);
  assert.equal(two.length, 1);
});

test("a reaction is short, the strongest wins, and it ends at rest", () => {
  for (const [name, r] of Object.entries(REACTIONS)) {
    assert.ok(r.seconds <= 0.5, `${name} lasts ${r.seconds}`);
    assert.ok(Math.abs(r.lift) <= 0.2 && Math.abs(r.lean) <= 0.3, name);
  }
  const x = new Reaction();
  x.start("hop", 0);
  assert.ok(x.update(0.15).lift > 0.08, `hop lifts ${x.lift}`);
  x.start("jolt", 0.2);
  x.start("hop", 0.25); // a hop never cuts a jolt short
  assert.equal(x.kind, "jolt");
  x.update(0.2 + REACTIONS.jolt.seconds + 0.01);
  assert.deepEqual([x.lift, x.squash, x.lean, x.kind], [0, 0, 0, null]);
  const f = new Reaction();
  f.start("flinch", 1);
  assert.ok(f.update(1.1).lean < 0, "a flinch leans back");
});

// GLTFLoader fetches; Node's fetch has no file: URLs, so serve them here.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("file:")) return new Response(await readFile(new URL(url)));
  return realFetch(input, init);
};
globalThis.ProgressEvent ??= class ProgressEvent extends Event {};
const MODELS = new URL("../../assets/gnomes/", import.meta.url);

test("one clear crew mark each, nothing over a face, a small still marker for the player", async () => {
  const R = await nodeRules();
  const L = R.L;
  const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
  const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), tokens };
  const gnomes = new Gnomes(stage, L, lineUp("bramble"), MODELS);
  await gnomes.ready;
  assert.equal(new Set(CREW.map((c) => c.ring)).size, 4, "four ring shapes");
  assert.equal(MARKS.crest, false);
  assert.equal(MARKS.rim, false);
  for (const v of gnomes.views) {
    assert.equal(v.crest, undefined, `${v.who.id} has no crest`);
    // The model is drawn as made: the cached model's materials, untouched.
    const cached = new Set();
    v.model.traverse((o) => o.material && (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => cached.add(m)));
    for (const m of cached) assert.equal(m.onBeforeCompile.toString().includes("rkRim"), false, `${v.who.id} wears no rim light`);
    // The ring is depth tested: the gnome in it is drawn over it.
    v.ring.traverse((o) => o.material && assert.equal(o.material.depthTest, true));
    // Nothing of a mark sits between the camera and the face: the face is
    // between 0.35 and 0.9 of the model's height; the marker and the grit
    // stars sit above the head.
    const top = new THREE.Box3().setFromObject(v.model).max.y;
    assert.ok(v.stars.position.y >= top, `${v.who.id} stars at ${v.stars.position.y}, head top ${top}`);
    if (v.arrow) {
      assert.ok(v.arrow.position.y - MARKS.arrowHeight / 2 > top + 0.1, "the player's marker floats clear of the head");
      assert.ok(MARKS.arrowRadius <= 0.12, "the marker is small");
    }
    assert.equal(!!v.arrow, v.i === 0, "only the player has a marker");
  }
  gnomes.dispose();
});

test("every gait leaves the player's gnome exactly where motion.js draws it", async () => {
  const R = await nodeRules();
  const L = R.L;
  const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
  for (const id of ["bramble", "grum", "pip", "ash"]) {
    const stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), tokens };
    const gnomes = new Gnomes(stage, L, lineUp(id), MODELS);
    await gnomes.ready;
    R.newRun(R.daySeed(20441));
    let prev = R.newSnapshot();
    let cur = R.newSnapshot();
    R.snapshot(cur);
    prev.set(cur);
    const lead = new Lead(L.sub);
    const twin = new Lead(L.sub);
    const want = new THREE.Vector3();
    let t = 0;
    for (let tick = 0; tick < 200; tick++) {
      const sym = R.autopilot(5);
      R.step(sym);
      [prev, cur] = [cur, prev];
      R.snapshot(cur);
      lead.sentDir(sym % 5);
      twin.sentDir(sym % 5);
      const intent = R.autopilot(5) % 5;
      // Reactions fire too: a pickup and a burst next to the player.
      gnomes.react([{ kind: "pickup", gnome: 0, count: 1 }, { kind: "burst", square: cur[L.gnomes + 1] }], t);
      t += 0.05;
      gnomes.update(prev, cur, 0.5, 0.05, t, { lead, intent, tick: cur[0] });
      const o = L.gnomes;
      const a = { px: prev[o], py: prev[o + 1], dir: prev[o + 2], dizzy: prev[o + 4], out: (prev[o + 7] & 1) !== 0 };
      const g = { px: cur[o], py: cur[o + 1], dir: cur[o + 2], dizzy: cur[o + 4], out: (cur[o + 7] & 1) !== 0 };
      const [x, y] = twin.place(a, g, cur[0], 0.5, intent, 0.05);
      boardToWorld(L.W, L.H, x / L.sub, y / L.sub, want);
      const pos = gnomes.views[0].root.position;
      assert.ok(Math.abs(pos.x - want.x) < 1e-9 && Math.abs(pos.z - want.z) < 1e-9, `${id} tick ${tick}`);
    }
    gnomes.dispose();
  }
});
