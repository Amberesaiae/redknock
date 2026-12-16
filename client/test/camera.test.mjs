// camera.test.mjs checks when the camera's moments fire (render/camera.js)
// and that the stage keeps the player's own gnome in frame during one.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { nodeRules } from "./node-rules.mjs";
import { Director, MOMENTS, CHAIN_MOMENT, CHAIN_GAP_TICKS, MAX_PUSH, SHAKE_MAX, envelope, knockTrauma } from "../src/render/camera.js";
import { Stage } from "../src/render/scene.js";

const R = await nodeRules();
const L = R.L;
const P = { x: 0, z: 0 };

/** Two blank snapshots at tick t, with charge slots set up in prev. */
function snaps(t, charges = []) {
  const prev = new Int32Array(L.length);
  const cur = new Int32Array(L.length);
  prev[0] = t - 1;
  cur[0] = t;
  for (let i = 0; i < L.gnomeCount; i++) cur[L.gnomes + i * L.gnomeLen + 6] = 2; // reach 2
  for (const { slot, fuse, owner = 0 } of charges) {
    const o = L.charges + slot * L.chargeLen;
    prev[o] = 1;
    prev[o + 3] = fuse;
    prev[o + 4] = owner;
  }
  return [prev, cur];
}

const burst = (slot, square) => ({ kind: "burst", slot, gnome: 0, square });

test("only a big chain (four charges) pushes in, once; three do not", () => {
  assert.equal(CHAIN_MOMENT, 4);
  const d = new Director(L);
  let [p, c] = snaps(100, [{ slot: 0, fuse: 1 }]);
  d.react([burst(0, 15)], p, c, P); // ran its fuse out: starts a chain
  [p, c] = snaps(102, [{ slot: 1, fuse: 30 }]);
  d.react([burst(1, 17)], p, c, P); // set off by fire, 2 ticks later
  [p, c] = snaps(105, [{ slot: 2, fuse: 41 }]);
  d.react([burst(2, 19)], p, c, P);
  assert.ok(!d.fired.includes("chain"), "three is not a chain moment");
  [p, c] = snaps(107, [{ slot: 3, fuse: 41 }]);
  d.react([burst(3, 21)], p, c, P);
  assert.equal(d.fired.filter((f) => f === "chain").length, 1);
  assert.equal(d.chainLen, CHAIN_MOMENT);
  assert.equal(d.moment, MOMENTS.chain);
  // Aimed at the middle of the chain's squares.
  for (let i = 0; i < 4; i++) d.update(0.05);
  assert.ok(d.zoom <= MAX_PUSH + 1e-9, `chain push ${d.zoom}`);
  for (let i = 0; i < 10; i++) d.update(0.1);
  assert.ok(Math.abs(d.focus.x - (5 - (L.W - 1) / 2)) < 0.05, `focus x ${d.focus.x}`); // squares 2, 4, 6, 8 of row 1
});

test("bursts too far apart, or fuses simply running out, are no chain", () => {
  const d = new Director(L);
  let [p, c] = snaps(100, [{ slot: 0, fuse: 1 }]);
  d.react([burst(0, 20)], p, c, P);
  [p, c] = snaps(100 + CHAIN_GAP_TICKS + 1, [{ slot: 1, fuse: 30 }]);
  d.react([burst(1, 22)], p, c, P);
  [p, c] = snaps(100 + CHAIN_GAP_TICKS * 2 + 2, [{ slot: 2, fuse: 30 }]);
  d.react([burst(2, 24)], p, c, P);
  for (const t of [140, 143, 146]) {
    [p, c] = snaps(t, [{ slot: 3, fuse: 1 }]);
    d.react([burst(3, 30)], p, c, P);
  }
  assert.ok(!d.fired.includes("chain"), d.fired.join(","));
});

test("knocked silly: a small push-in for the player only; a rival's knock moves nothing", () => {
  const [p, c] = snaps(300);
  const a = new Director(L);
  a.react([{ kind: "knock", gnome: 0, square: 30 }], p, c, P);
  const b = new Director(L);
  b.react([{ kind: "knock", gnome: 2, square: 30 }, { kind: "out", gnome: 2, square: 30 }], p, c, P);
  assert.deepEqual(a.fired, ["silly"]);
  assert.deepEqual(b.fired, []);
  a.update(MOMENTS.silly.rise);
  b.update(MOMENTS.silly.rise);
  assert.ok(a.zoom > 0 && a.zoom <= MAX_PUSH, `${a.zoom}`);
  assert.equal(b.active, false);
});

test("only the cave-in starting and the end of the run get a moment; no other tick does", () => {
  const d = new Director(L);
  for (let t = 1; t <= L.runTicks; t++) {
    const [p, c] = snaps(t);
    d.react(t === L.runTicks ? [{ kind: "end", count: 1 }] : [], p, c, P);
  }
  assert.deepEqual(d.fired, ["cave", "end"]);
  // The end holds while the results show.
  for (let i = 0; i < 60; i++) d.update(0.1);
  assert.ok(d.zoom > MOMENTS.end.zoom * 0.95, `held at ${d.zoom}`);
});

test("moments are small and short, and a small one never cuts a big one short", () => {
  assert.deepEqual(Object.keys(MOMENTS).sort(), ["cave", "chain", "end", "silly"]);
  for (const [name, m] of Object.entries(MOMENTS)) {
    assert.ok(m.zoom <= MAX_PUSH, `${name} zooms ${m.zoom}`);
    if (name === "end") continue;
    assert.ok(m.rise + m.hold + m.fall <= 1.2, `${name} lasts ${m.rise + m.hold + m.fall} s`);
  }
  assert.ok(MAX_PUSH <= 0.08, "a push-in stays under a twelfth of the distance");
  const d = new Director(L);
  const [p, c] = snaps(300, [{ slot: 0, fuse: 1 }]);
  d.react([{ kind: "knock", gnome: 0, square: 30 }], p, c, P);
  d.update(0.1);
  d.react([burst(0, 40)], p, c, P);
  assert.equal(d.moment, MOMENTS.silly);
  for (let i = 0; i < 30; i++) d.update(0.1);
  assert.equal(d.moment, null, "over within seconds");
  for (let i = 0; i < 60; i++) d.update(0.05);
  assert.equal(d.active, false, "camera back at rest");
});

test("reduced motion: no push-in and no shake at all", () => {
  const d = new Director(L);
  d.setReduced(true);
  const [p, c] = snaps(300, [{ slot: 0, fuse: 1 }]);
  d.react([{ kind: "knock", gnome: 0, square: 30 }, burst(0, 30)], p, c, P);
  for (let i = 0; i < 10; i++) {
    d.update(0.05);
    assert.equal(d.zoom, 0);
    assert.equal(Math.abs(d.shakeX) + Math.abs(d.shakeY) + Math.abs(d.shakeZ), 0);
    assert.equal(d.active, false);
  }
});

test("a knock shakes more the bigger its reach and the nearer the player", () => {
  assert.ok(knockTrauma(6, 0) > knockTrauma(2, 0));
  assert.ok(knockTrauma(2, 0) > knockTrauma(2, 8));
  assert.ok(knockTrauma(6, 0) <= 1);
  // An ordinary knock never pushes the camera in; only shake.
  const d = new Director(L);
  const [p, c] = snaps(300, [{ slot: 0, fuse: 1 }]);
  d.react([burst(0, 30)], p, c, P);
  for (let i = 0; i < 20; i++) {
    d.update(0.02);
    assert.ok(d.zoom === 0, `zoom ${d.zoom}`);
  }
  assert.equal(envelope(MOMENTS.chain, 0), 0);
  assert.equal(envelope(MOMENTS.chain, MOMENTS.chain.rise + 0.01), 1);
});

test("a push-in never takes the player's own gnome out of frame", () => {
  // The stage's own camera placement, on a stand-in stage (no WebGL here).
  const s = Object.create(Stage.prototype);
  s.camera = new THREE.PerspectiveCamera(32, 1280 / 800, 0.5, 80);
  s.look = new THREE.Vector3(0, 0, 0.55);
  const dist = 21;
  const tilt = THREE.MathUtils.degToRad(60);
  s.camPos = new THREE.Vector3(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist + s.look.z);
  // The player in the far bottom-left corner, the moment aimed top-right.
  s.player = new THREE.Vector3(-(L.W - 3) / 2, 0, (L.H - 3) / 2);
  const d = new Director(L);
  d.zoom = 0.35;
  d.aim = 1;
  d.focus.x = (L.W - 3) / 2;
  d.focus.z = -(L.H - 3) / 2;
  s.frameCamera(d);
  s.camera.updateMatrixWorld();
  const v = s.player.clone().setY(0.5).project(s.camera);
  assert.ok(Math.abs(v.x) < 0.8 && v.y > -0.82 && v.y < 0.72, `player at ${v.x.toFixed(2)}, ${v.y.toFixed(2)}`);
  // ...and the camera still looks the same way round: no roll.
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.camera.quaternion);
  assert.ok(Math.abs(up.x) < 0.05, `rolled ${up.x}`);
});

/** Most screen pixels any part of the board moves at 1280x800, for a given camera shake. */
function shakePixels(d) {
  const s = Object.create(Stage.prototype);
  s.camera = new THREE.PerspectiveCamera(32, 1280 / 800, 0.5, 80);
  s.look = new THREE.Vector3(0, 0, 0.55);
  const dist = 21;
  const tilt = THREE.MathUtils.degToRad(60);
  s.camPos = new THREE.Vector3(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist + s.look.z);
  s.player = null;
  const rest = new Director(L);
  s.frameCamera(rest);
  s.camera.updateMatrixWorld();
  // The board's middle and its four corners.
  const pts = [[0, 0], [-6, -5], [6, -5], [-6, 5], [6, 5]].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const base = pts.map((q) => q.clone().project(s.camera));
  const v = new THREE.Vector3();
  let most = 0;
  for (let i = 0; i < 500; i++) {
    d.trauma = d.trauma0;
    d.update(0.004);
    s.frameCamera(d);
    s.camera.updateMatrixWorld();
    pts.forEach((q, k) => {
      v.copy(q).project(s.camera);
      most = Math.max(most, Math.hypot((v.x - base[k].x) * 640, (v.y - base[k].y) * 400));
    });
  }
  return most;
}

test("shake is small: about two pixels for an ordinary knock, under ten at the most", () => {
  const ordinary = new Director(L);
  ordinary.trauma0 = knockTrauma(2, 0);
  const most = new Director(L);
  most.trauma0 = 1;
  const pxOrdinary = shakePixels(ordinary);
  const pxMost = shakePixels(most);
  assert.ok(pxOrdinary > 1 && pxOrdinary < 3.5, `ordinary knock ${pxOrdinary.toFixed(1)} px`);
  assert.ok(pxMost < 10, `full shake ${pxMost.toFixed(1)} px`);
  assert.ok(SHAKE_MAX <= 0.15);
});
