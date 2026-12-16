// events.test.mjs: what sim/events.js names, checked against the snapshots
// the real rules produce over whole runs, so every event kind the effects,
// sounds and faces react to is seen and agrees with the state (05-client.md
// 5.6). Read-only: none of this can change a rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRules } from "./node-rules.mjs";
import { diff } from "../src/sim/events.js";
import { gnome, squareOf, Cell } from "../src/sim/snapshot.js";
import { ofCap } from "../src/ui/kitnote.js";

const R = await nodeRules();
const L = R.L;

/** Plays a whole run with policy(tick) and calls each(prev, cur, events). */
function playRun(seed, policy, each) {
  R.newRun(seed);
  let prev = R.newSnapshot();
  let cur = R.newSnapshot();
  R.snapshot(prev);
  for (;;) {
    const go = R.step(policy());
    R.snapshot(cur);
    each(prev, cur, diff(prev, cur, L, (n) => R.caveSquare(n)));
    [prev, cur] = [cur, prev];
    if (!go) break;
  }
}

test("every event kind shows up over a few whole runs, and each agrees with the snapshots", () => {
  const seen = new Map();
  for (const day of [20435, 20800, 20803]) {
    let caveN = 0;
    let ends = 0;
    playRun(R.daySeed(day), () => R.autopilot(R.tick()), (prev, cur, events) => {
      for (const e of events) {
        seen.set(e.kind, (seen.get(e.kind) ?? 0) + 1);
        switch (e.kind) {
          case "knock": {
            const a = gnome(prev, L, e.gnome);
            const b = gnome(cur, L, e.gnome);
            assert.equal(e.count, a.flames - b.flames, "knock count is the flames lost");
            assert.ok(e.count > 0);
            break;
          }
          case "out":
            assert.equal(gnome(prev, L, e.gnome).out, false);
            assert.equal(gnome(cur, L, e.gnome).out, true);
            break;
          case "crack":
          case "ore":
          case "barrel": {
            const was = { crack: Cell.Rock, ore: Cell.Ore, barrel: Cell.Barrel }[e.kind];
            assert.equal(prev[L.cells + e.square], was, `${e.kind} was ${was}`);
            assert.equal(cur[L.cells + e.square], Cell.Cracking);
            break;
          }
          case "cave":
            // Squares fill in the rules' own cave order, one per event.
            assert.equal(e.square, R.caveSquare(caveN), `fill ${caveN}`);
            assert.equal(cur[L.cells + e.square], Cell.Filled);
            caveN++;
            break;
          case "tremble": {
            const n = (cur[0] - L.caveInStart) / L.caveInEvery;
            assert.ok(Number.isInteger(n) && n >= 0);
            assert.equal(e.square, R.caveSquare(n));
            break;
          }
          case "flame":
            assert.equal(prev[L.flame + e.square], 0);
            assert.ok(cur[L.flame + e.square] > 0);
            break;
          case "pickup":
            assert.notEqual(prev[L.kit + e.square], 0);
            assert.equal(cur[L.kit + e.square], 0);
            assert.equal(e.count, prev[L.kit + e.square]);
            break;
          case "left":
            // Kit the gnome cannot use stays on the floor (rules spec 2.5 phase 9).
            assert.equal(cur[L.kit + e.square], e.count);
            assert.equal(cur[L.cells + e.square], Cell.Floor);
            break;
          case "end":
            ends++;
            assert.equal(e.count, cur[2]);
            assert.equal(e.count, R.endReason());
            break;
        }
      }
    });
    assert.equal(ends, 1, `day ${day}: exactly one end event`);
    assert.equal(caveN, finalCaveIdx(), `day ${day}: one cave event per filled square`);
  }
  for (const k of ["place", "burst", "flame", "crack", "ore", "barrel", "pickup", "left", "knock", "out", "tremble", "cave", "end"]) {
    assert.ok(seen.has(k), `no ${k} event in three autopilot runs`);
  }
});

/** The rules' own count of filled squares at the end of the run. */
function finalCaveIdx() {
  const s = R.newSnapshot();
  R.snapshot(s);
  return s[3];
}

test("an idle run ends with the player knocked out and says so once", () => {
  const kinds = [];
  playRun(R.daySeed(20800), () => 0, (_p, _c, events) => {
    for (const e of events) if (e.gnome === 0 || e.kind === "end") kinds.push(e.kind);
  });
  assert.equal(kinds.filter((k) => k === "end").length, 1);
  assert.ok(kinds.includes("out"), "the idle player is forced out (rules spec 2.9 balance)");
  assert.equal(kinds.at(-1), "end");
});

test("no events between two identical snapshots", () => {
  R.newRun(3);
  const a = R.newSnapshot();
  R.snapshot(a);
  assert.deepEqual(diff(a, a.slice(), L), []);
});

test("squareOf rounds to the nearest centre", () => {
  const s = L.sub;
  assert.equal(squareOf(s, s, L), L.W + 1);
  assert.equal(squareOf(s + s / 4, s, L), L.W + 1, "a quarter step stays on the square");
  assert.equal(squareOf(s + (3 * s) / 4, s, L), L.W + 2, "three quarters is the next square");
  assert.equal(squareOf(s, 2 * s - s / 4, L), 2 * L.W + 1);
});

test("ofCap words a level against its cap", () => {
  assert.equal(ofCap(3, 5), "3 of 5");
});

test("the bridge's zone and caveSquare keep to their documented ranges", () => {
  const zones = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const z = R.zone(seed);
    assert.ok(Number.isInteger(z) && z >= 0 && z <= 4, `zone(${seed}) = ${z}`);
    zones.add(z);
  }
  assert.equal(zones.size, 5, "every zone occurs");
  const squares = new Set();
  for (let n = 0; n < 72; n++) {
    const s = R.caveSquare(n);
    const x = s % L.W;
    const y = Math.floor(s / L.W);
    assert.ok(x > 0 && x < L.W - 1 && y > 0 && y < L.H - 1, `cave square ${n} is interior`);
    assert.ok(!(x % 2 === 0 && y % 2 === 0), `cave square ${n} is not a pillar`);
    squares.add(s);
  }
  assert.equal(squares.size, 72, "72 different squares fill");
  assert.ok(!squares.has(5 * L.W + 6), "the centre never fills");
  for (const n of [72, 1000, -1]) assert.equal(R.caveSquare(n), -1, `caveSquare(${n}) past the end`);
});
