import { test } from "node:test";
import assert from "node:assert/strict";
import { Lead, nextPath, toCentre, along } from "../src/render/motion.js";

const SUB = 20;
const G = (px, py, dir = 0, o = {}) => ({ px, py, dir, dizzy: 0, out: false, ...o });

test("toCentre measures to the centre being walked into", () => {
  assert.equal(toCentre(G(22, 20, 2), SUB), 18);
  assert.equal(toCentre(G(38, 20, 4), SUB), 18);
  assert.equal(toCentre(G(20, 38, 1), SUB), 18);
  assert.equal(toCentre(G(20, 22, 3), SUB), 18);
  assert.equal(toCentre(G(20, 20, 0), SUB), 0);
});

test("nextPath follows the step the rules take next", () => {
  assert.deepEqual(nextPath(G(20, 20), 0, SUB), []); // standing, no input
  assert.deepEqual(nextPath(G(20, 20), 2, SUB), [[2, 2]]); // a start
  assert.deepEqual(nextPath(G(20, 20), 2, SUB, 2), []); // refused last tick
  assert.deepEqual(nextPath(G(22, 20, 2), 0, SUB), [[2, 2]]); // mid-step goes on
  assert.deepEqual(nextPath(G(39, 20, 2), 0, SUB), [[2, 1]]); // capped at the centre
  assert.deepEqual(nextPath(G(24, 20, 2), 4, SUB), [[4, 2]]); // reversal
  assert.deepEqual(nextPath(G(38, 20, 2), 1, SUB), [[2, 2], [1, 2]]); // corner cut
  assert.deepEqual(nextPath(G(30, 20, 2), 1, SUB), [[2, 2]]); // turn waits for the corner
  assert.deepEqual(nextPath(G(30, 20, 2, { dizzy: 9 }), 0, SUB), [[2, 1]]); // dizzy pace
  assert.deepEqual(nextPath(G(30, 20, 2, { out: true }), 0, SUB), []);
});

test("along walks a two-leg path by fraction", () => {
  assert.deepEqual(along(38, 20, [[2, 2], [1, 2]], 0.5), [40, 20]);
  assert.deepEqual(along(38, 20, [[2, 2], [1, 2]], 1), [40, 18]);
});

test("Lead draws from the newest tick forward, with no tick of lag", () => {
  const lead = new Lead(SUB);
  const a = G(20, 20, 0), g = G(22, 20, 2);
  lead.sentDir(2);
  const [x] = lead.place(a, g, 1, 0.5, 2, 0.016);
  assert.equal(x, 23); // plain interpolation would draw 21
  assert.equal(lead.face, 2);
  assert.equal(lead.moving, true);
});

test("Lead eases out a wrong guess instead of snapping, and stops guessing a refused start", () => {
  const lead = new Lead(SUB);
  const s = G(20, 20);
  lead.place(s, s, 1, 0.9, 2, 0.016); // guesses a step right
  lead.sentDir(2);
  const [x] = lead.place(s, s, 2, 0, 2, 0.016); // the rules refused it
  assert.ok(x > 20 && x < 21.8, `eases back from the guess, at ${x}`);
  const [x2] = lead.place(s, s, 2, 0.5, 2, 1); // a second later, settled
  assert.ok(Math.abs(x2 - 20) < 1e-6, `settles on the centre, at ${x2}`);
  assert.equal(lead.moving, false); // refused: walking into the wall is not walking
  assert.equal(lead.face, 2); // but it faces the wall it pushed against
});

test("Lead treats a jump of a square or more as a jump, not a gap", () => {
  const lead = new Lead(SUB);
  lead.place(G(20, 20), G(20, 20), 1, 0.5, 2, 0.016);
  const [x, y] = lead.place(G(100, 100), G(100, 100), 2, 0, 0, 0.016);
  assert.deepEqual([x, y], [100, 100]);
});
