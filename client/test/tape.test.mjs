import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeRules } from "./node-rules.mjs";
import { decodeTape } from "../src/sim/tape.js";

const R = await nodeRules();
const N = R.L.runTicks;

// A small seeded generator so the test is the same every time.
function gen(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("decodeTape undoes the rules' encodeTape", () => {
  const rnd = gen(42);
  for (let round = 0; round < 200; round++) {
    const n = 1 + Math.floor(rnd() * N);
    const bytes = new Uint8Array(n);
    let sym = 0;
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.15) sym = Math.floor(rnd() * 10);
      bytes[i] = sym;
    }
    const text = R.encodeTape(bytes, n);
    assert.deepEqual(Array.from(decodeTape(text, N)), Array.from(bytes), `round ${round}`);
  }
});

test("decodeTape refuses what the rules refuse", () => {
  for (const bad of ["", "k", "A", "a1", "a0", "a02", "aa", "a2b2b", `a${N + 1}`, `a${N}b`, "1a", "a".repeat(N + 1)]) {
    assert.equal(decodeTape(bad, N), null, JSON.stringify(bad).slice(0, 20));
    assert.ok(R.replay(1, bad).error, `rules accept ${JSON.stringify(bad).slice(0, 20)}`);
  }
});

test("decodeTape reads a whole run's worth", () => {
  const out = decodeTape(`a${N}`, N);
  assert.equal(out.length, N);
  assert.ok(out.every((v) => v === 0));
});

test("decodeTape and the rules agree on thousands of random tapes", () => {
  // Differential check: the page's decoder refuses a tape exactly when the
  // rules' decoder does (codes 1 to 3); codes 4 and 5 come after decoding.
  const rnd = gen(7);
  const alphabet = "abcdefghij0123456789kz ";
  let accepted = 0;
  for (let round = 0; round < 4000; round++) {
    let text = "";
    if (round % 4 === 0) {
      // A legal tape with one damaged character.
      const n = 1 + Math.floor(rnd() * 60);
      const bytes = new Uint8Array(n).map(() => Math.floor(rnd() * 10));
      text = R.encodeTape(bytes, n);
      const at = Math.floor(rnd() * text.length);
      text = text.slice(0, at) + alphabet[Math.floor(rnd() * alphabet.length)] + text.slice(at + 1);
    } else {
      const len = 1 + Math.floor(rnd() * 12);
      for (let i = 0; i < len; i++) text += alphabet[Math.floor(rnd() * (round % 2 ? 12 : alphabet.length))];
    }
    const mine = decodeTape(text, N);
    const r = R.replay(1, text);
    const rulesRefuseDecode = r.error !== undefined && r.code >= 1 && r.code <= 3;
    assert.equal(mine === null, rulesRefuseDecode, `tape ${JSON.stringify(text)}: page ${mine === null ? "refuses" : "accepts"}, rules code ${r.code}`);
    if (mine) {
      accepted++;
      assert.equal(R.encodeTape(mine, mine.length), text, `accepted ${JSON.stringify(text)} is not canonical`);
    }
  }
  assert.ok(accepted > 200, `only ${accepted} random tapes were legal; the test is too narrow`);
});

test("the recorder keeps at most a run's worth of ticks and resets", async () => {
  const { Tape } = await import("../src/sim/tape.js");
  const t = new Tape(3);
  for (const s of [1, 2, 3, 4, 5]) t.push(s);
  assert.equal(t.length, 3, "ticks past the end are ignored");
  assert.equal(t.encode(R), "bcd");
  t.reset();
  assert.equal(t.length, 0);
  t.push(6);
  assert.equal(t.encode(R), "g");
});
