import { test } from "node:test";
import assert from "node:assert/strict";
import { Loop } from "../src/loop/loop.js";

function harness(ticksAllowed = Infinity) {
  const draws = [];
  let ticks = 0;
  const loop = new Loop({
    tickMs: 50,
    onTick: () => ++ticks < ticksAllowed,
    onDraw: (alpha) => draws.push(alpha),
    raf: () => 1,
    caf: () => {},
  });
  return { loop, draws, ticks: () => ticks };
}

test("ticks follow game time at 50 ms, with the remainder as alpha", () => {
  const h = harness();
  h.loop.play();
  h.loop.frame(0);
  h.loop.frame(16);
  h.loop.frame(120);
  assert.equal(h.ticks(), 2);
  assert.ok(Math.abs(h.draws.at(-1) - 0.4) < 1e-9);
});

test("a long frame is capped at 250 ms: five ticks, not a burst", () => {
  const h = harness();
  h.loop.play();
  h.loop.frame(0);
  h.loop.frame(10_000);
  assert.equal(h.ticks(), 5);
});

test("holding stops the rules but keeps drawing", () => {
  const h = harness();
  h.loop.frame(0);
  h.loop.frame(500);
  assert.equal(h.ticks(), 0);
  assert.equal(h.draws.length, 2);
});

test("the loop stops ticking the moment the run ends", () => {
  const h = harness(3);
  h.loop.play();
  h.loop.frame(0);
  h.loop.frame(250);
  assert.equal(h.ticks(), 3);
  assert.equal(h.loop.ticking, false);
  h.loop.frame(500);
  assert.equal(h.ticks(), 3);
});
