import { test } from "node:test";
import assert from "node:assert/strict";
import { Keys } from "../src/input/keys.js";

const ev = (code, repeat = false) => ({ code, repeat, preventDefault() {} });

test("no keys gives the idle symbol", () => {
  assert.equal(new Keys().symbolForTick(), 0);
});

test("the newest held direction wins, and releasing it falls back", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyDown(ev("KeyD"));
  assert.equal(k.symbolForTick(), 2);
  k.onKeyUp(ev("KeyD"));
  assert.equal(k.symbolForTick(), 1);
  k.onKeyUp(ev("ArrowUp"));
  assert.equal(k.symbolForTick(), 0);
});

test("a tap of place shorter than a tick is latched for exactly one tick", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowLeft"));
  k.onKeyDown(ev("Space"));
  k.onKeyUp(ev("Space"));
  assert.equal(k.symbolForTick(), 4 + 5);
  assert.equal(k.symbolForTick(), 4);
});

test("key repeat does not reorder held directions or re-latch", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyDown(ev("ArrowDown"));
  k.onKeyDown(ev("ArrowUp", true));
  assert.equal(k.symbolForTick(), 3);
  k.onKeyDown(ev("Space"));
  k.symbolForTick();
  k.onKeyDown(ev("Space", true));
  assert.equal(k.symbolForTick(), 3);
});

test("losing focus forgets everything held", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyDown(ev("Space"));
  k.clear();
  assert.equal(k.symbolForTick(), 0);
});

test("other keys are left to the page", () => {
  assert.equal(new Keys().onKeyDown(ev("KeyQ")), false);
});

test("a direction tap between frames is latched for exactly one tick", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowRight"));
  k.onKeyUp(ev("ArrowRight")); // released before any tick ran
  assert.equal(k.symbolForTick(), 2);
  assert.equal(k.symbolForTick(), 0);
});

test("a touch d-pad tap between frames is latched the same way", () => {
  const k = new Keys();
  k.pressDir(3, "touch:3:7");
  k.releaseDir(3, "touch:3:7");
  assert.equal(k.symbolForTick(), 3);
  assert.equal(k.symbolForTick(), 0);
});

test("a latched tap wins one tick over a held direction, then the hold resumes", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowRight"));
  assert.equal(k.symbolForTick(), 2); // latch consumed, Right still held
  k.onKeyDown(ev("ArrowDown"));
  k.onKeyUp(ev("ArrowDown")); // tap Down while holding Right
  assert.equal(k.symbolForTick(), 3);
  assert.equal(k.symbolForTick(), 2);
});

test("a hold through a slow frame registers on every tick the frame runs", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowLeft"));
  // One slow frame runs several ticks back to back.
  assert.deepEqual([k.symbolForTick(), k.symbolForTick(), k.symbolForTick()], [4, 4, 4]);
  k.onKeyUp(ev("ArrowLeft"));
  assert.equal(k.symbolForTick(), 0);
});

test("two keys for one direction: releasing one keeps the other holding", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyDown(ev("KeyW"));
  assert.equal(k.symbolForTick(), 1);
  k.onKeyUp(ev("ArrowUp")); // W is still down
  assert.equal(k.symbolForTick(), 1);
  k.onKeyUp(ev("KeyW"));
  assert.equal(k.symbolForTick(), 0);
});

test("same-direction fallback keeps press order against other directions", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyDown(ev("ArrowRight"));
  k.onKeyDown(ev("KeyW")); // newest press: up again
  assert.equal(k.symbolForTick(), 1);
  k.onKeyUp(ev("KeyW")); // ArrowUp still held, but Right was pressed after it
  assert.equal(k.symbolForTick(), 2);
  k.onKeyUp(ev("ArrowRight"));
  assert.equal(k.symbolForTick(), 1);
});

test("losing focus also forgets a latched direction tap", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowDown"));
  k.onKeyUp(ev("ArrowDown"));
  k.clear();
  assert.equal(k.symbolForTick(), 0);
});

// Carrying a tapped direction until the rules can act on it (symbolForTick
// with the player's step direction before the tick; afterTick after it).
test("a tap straight ahead mid-step is carried to the next centre, then spent", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowRight"));
  k.onKeyUp(ev("ArrowRight"));
  assert.equal(k.symbolForTick(2), 2); // mid-step moving right: no effect yet
  k.afterTick(2);
  assert.equal(k.symbolForTick(2), 2); // still carried
  k.afterTick(0); // reached the centre
  assert.equal(k.symbolForTick(0), 2); // sent on the centre: starts the next step
  k.afterTick(2);
  assert.equal(k.symbolForTick(2), 0); // spent: no extra square
});

test("a tapped turn beats an older held key until the corner, then the held key returns", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowRight"));
  assert.equal(k.symbolForTick(0), 2);
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyUp(ev("ArrowUp"));
  assert.equal(k.symbolForTick(2), 1); // buffered turn
  k.afterTick(2);
  assert.equal(k.symbolForTick(2), 1); // still the turn, not the held right
  k.afterTick(1); // took the corner
  assert.equal(k.symbolForTick(1), 2); // held right again
});

test("a carried turn is dropped when the gnome stops on the corner", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  k.onKeyUp(ev("ArrowUp"));
  assert.equal(k.symbolForTick(2), 1);
  k.afterTick(0);
  assert.equal(k.symbolForTick(0), 0);
});

test("a tap from standing or a reversal is not carried, and a new press replaces a carry", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowLeft"));
  k.onKeyUp(ev("ArrowLeft"));
  assert.equal(k.symbolForTick(0), 4);
  assert.equal(k.symbolForTick(4), 0);
  k.onKeyDown(ev("ArrowRight"));
  k.onKeyUp(ev("ArrowRight"));
  assert.equal(k.symbolForTick(4), 2); // reverse: acted on at once
  assert.equal(k.symbolForTick(2), 0);
  k.onKeyDown(ev("ArrowRight"));
  k.onKeyUp(ev("ArrowRight"));
  k.symbolForTick(2); // carried
  k.onKeyDown(ev("ArrowDown"));
  k.onKeyUp(ev("ArrowDown"));
  assert.equal(k.peekDir(), 3);
});

test("peekDir shows what the next tick will send without reading it", () => {
  const k = new Keys();
  k.onKeyDown(ev("ArrowUp"));
  assert.equal(k.peekDir(), 1);
  assert.equal(k.peekDir(), 1);
  assert.equal(k.symbolForTick(0), 1);
});
