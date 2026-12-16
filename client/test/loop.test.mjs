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

test("start asks for one frame; stop cancels it and the gap is not game time", () => {
  let asked = 0;
  const cancelled = [];
  let ticks = 0;
  const loop = new Loop({
    tickMs: 50,
    onTick: () => (++ticks, true),
    onDraw: () => {},
    raf: () => ++asked,
    caf: (id) => cancelled.push(id),
  });
  loop.start();
  loop.start();
  assert.equal(asked, 1, "a second start does not ask for a second frame");
  loop.play();
  loop.frame(0);
  loop.frame(100);
  assert.equal(ticks, 2);
  loop.stop();
  assert.deepEqual(cancelled, [asked], "stop cancels the pending frame");
  // Back after a long time away: the first frame only sets the clock.
  loop.start();
  loop.frame(60_000);
  assert.equal(ticks, 2, "time stopped while the loop was stopped");
  loop.frame(60_050);
  assert.equal(ticks, 3);
});

test("a clock that runs backwards adds no time", () => {
  let ticks = 0;
  const loop = new Loop({ tickMs: 50, onTick: () => (++ticks, true), onDraw: () => {}, raf: () => 1, caf: () => {} });
  loop.play();
  loop.frame(1000);
  loop.frame(400);
  loop.frame(440);
  assert.equal(ticks, 0);
  loop.frame(450);
  assert.equal(ticks, 1);
});

test("hold, then play again, starts from a clean step", () => {
  const draws = [];
  let ticks = 0;
  const loop = new Loop({ tickMs: 50, onTick: () => (++ticks, true), onDraw: (a) => draws.push(a), raf: () => 1, caf: () => {} });
  loop.play();
  loop.frame(0);
  loop.frame(40); // 40 ms banked, no tick yet
  loop.hold();
  loop.frame(1000);
  assert.equal(ticks, 0, "no ticks while held");
  assert.equal(draws.at(-1), 1, "a held loop draws the newest snapshot whole");
  loop.play(); // the banked 40 ms is dropped
  loop.frame(1030);
  assert.equal(ticks, 0);
  loop.frame(1050);
  assert.equal(ticks, 1);
});
