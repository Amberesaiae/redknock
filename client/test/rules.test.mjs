import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRules } from "./node-rules.mjs";
import { Tape, keepPending, loadPending, clearPending } from "../src/sim/tape.js";
import { gnome, charge, header, Cell } from "../src/sim/snapshot.js";
import { diff } from "../src/sim/events.js";

const R = await nodeRules();
const L = R.L;

test("layout matches the engine's documented snapshot", () => {
  assert.equal(L.length, 728);
  assert.equal(L.danger, 585);
  assert.equal(L.safe, -1);
  assert.equal(L.W * L.H, L.squares);
});

test("a recorded autopilot run replays to the same score and hash", () => {
  const seed = R.daySeed(20435);
  R.newRun(seed);
  const tape = new Tape(L.runTicks);
  for (;;) {
    const sym = R.autopilot(R.tick());
    tape.push(sym);
    if (!R.step(sym)) break;
  }
  const text = tape.encode(R);
  const r = R.replay(seed, text);
  assert.equal(r.score, R.score());
  assert.equal(r.ticks, R.tick());
  assert.equal(r.hash >>> 0, R.hash());
});

test("a forged tape is refused with its code", () => {
  const r = R.replay(1, "z");
  assert.equal(r.code, 2);
});

test("snapshot readers see the start position and a placed charge", () => {
  R.newRun(7);
  const a = R.newSnapshot();
  const b = R.newSnapshot();
  R.snapshot(a);
  assert.equal(header(a).tick, 0);
  const p = gnome(a, L, 0);
  assert.equal(p.flames, 3);
  assert.equal(p.out, false);
  R.step(5); // place, no move
  R.snapshot(b);
  assert.equal(charge(b, L, 0).live, true);
  const ev = diff(a, b, L, (n) => R.caveSquare(n));
  assert.ok(ev.some((e) => e.kind === "place" && e.gnome === 0));
  const sq = (p.py / L.sub) * L.W + p.px / L.sub;
  assert.ok(b[L.danger + sq] > 0 && b[L.danger + sq] <= L.fuseTicks);
  assert.equal(b[L.cells + 0], Cell.Wall);
});

test("events name bursts, flames and the end over a whole run", () => {
  R.newRun(R.daySeed(20435));
  let prev = R.newSnapshot();
  let cur = R.newSnapshot();
  R.snapshot(prev);
  const seen = new Set();
  for (;;) {
    const go = R.step(R.autopilot(R.tick()));
    R.snapshot(cur);
    for (const e of diff(prev, cur, L, (n) => R.caveSquare(n))) seen.add(e.kind);
    [prev, cur] = [cur, prev];
    if (!go) break;
  }
  for (const k of ["place", "burst", "flame", "end"]) assert.ok(seen.has(k), `no ${k} event`);
});

test("pending runs survive storage and bad entries are dropped", () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const run = { day: 20435, seed: 9, tape: "a2400", score: 0, ticks: 2400, hash: 1, rules: 1, at: 0 };
  keepPending(store, run);
  assert.deepEqual(loadPending(store), run);
  store.setItem("redknock.pendingRun.v1", JSON.stringify({ ...run, tape: "<script>" }));
  assert.equal(loadPending(store), null);
  clearPending(store);
  assert.equal(loadPending(store), null);
  assert.equal(loadPending(undefined), null);
});
