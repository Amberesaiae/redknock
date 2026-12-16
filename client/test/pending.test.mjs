import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePending, pendingStatus, keepPending, loadPending, clearPending } from "../src/sim/tape.js";

// S3-25: pending-run storage is strict, quarantines what it refuses, knows
// the realm's today/yesterday window, and never lets a slow save clear a
// newer run.

class Mem {
  constructor() {
    this.m = new Map();
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
}

const good = { day: 20435, seed: 123456789, tape: "a2400", score: 1250, ticks: 2400, hash: 777, rules: 3, at: 1700000000000 };

test("a well-formed pending run round-trips, extra fields dropped", () => {
  const st = new Mem();
  assert.equal(keepPending(st, { ...good, evil: "<script>" }), true);
  assert.deepEqual(loadPending(st), good);
});

test("validatePending refuses the register's bad entries and their kin", () => {
  const bad = [
    { ...good, seed: -1 },
    { ...good, seed: 2 ** 32 },
    { ...good, score: -999 },
    { ...good, score: 1.5 },
    { ...good, tape: "a999999" }, // decodes past a whole run
    { ...good, tape: "a2399" }, // tape/ticks mismatch
    { ...good, tape: "aa" },
    { ...good, tape: "a1" },
    { ...good, tape: "<script>" },
    { ...good, tape: "" },
    { ...good, ticks: 2401 },
    { ...good, ticks: 0 },
    { ...good, hash: -1 },
    { ...good, hash: undefined },
    { ...good, ticks: undefined },
    { ...good, at: undefined },
    { ...good, at: Date.now() + 30 * 86400000 },
    { ...good, day: 0 },
    { ...good, day: -5 },
    { ...good, day: 20435.5 },
    { ...good, rules: 0 },
    { ...good, rules: "3" },
    null,
    42,
    "run",
    [good],
  ];
  for (const b of bad) assert.equal(validatePending(b), null, JSON.stringify(b));
  // rules:99 is structurally fine; the version gate is pendingStatus's job,
  // so the page can explain it instead of silently dropping the run.
  assert.ok(validatePending({ ...good, rules: 99 }));
});

test("invalid stored entries are quarantined, never offered, never crash", () => {
  const st = new Mem();
  st.setItem("redknock.pendingRun.v1", JSON.stringify({ ...good, seed: -1, score: -999, tape: "a999999", rules: 99 }));
  assert.equal(loadPending(st), null);
  assert.equal(st.getItem("redknock.pendingRun.v1"), null);
  assert.match(st.getItem("redknock.pendingRun.quarantine.v1"), /a999999/);
  st.setItem("redknock.pendingRun.v1", "{not json");
  assert.equal(loadPending(st), null);
  assert.equal(loadPending(undefined), null);
  assert.equal(keepPending(st, { ...good, score: -1 }), false);
  assert.equal(loadPending(st), null);
});

test("pendingStatus knows today, yesterday, closed, future, wrong rules", () => {
  const at = (day, rules = 3) => pendingStatus({ ...good, day, rules }, { today: 20435, rulesVersion: 3 });
  assert.equal(at(20435), "today");
  assert.equal(at(20434), "yesterday"); // realm DayGrace: saveable all today
  assert.equal(at(20433), "closed");
  assert.equal(at(20436), "future");
  assert.equal(at(20435, 2), "wrong-rules");
  assert.equal(at(20434, 99), "wrong-rules"); // version gate beats the window
});

test("pendingStatus refuses to save when the realm plays other rules (replay format 3.6)", () => {
  const st = (realmRules) => pendingStatus({ ...good, day: 20435, rules: 3 }, { today: 20435, rulesVersion: 3, realmRules });
  assert.equal(st(null), "today"); // realm not read yet: the page's own gates decide
  assert.equal(st(3), "today"); // same rules as the realm
  assert.equal(st(4), "realm-rules"); // the realm moved on: reload first
  assert.equal(st(2), "realm-rules");
  // the run's own rules are checked first, so its message names the run
  assert.equal(pendingStatus({ ...good, day: 20435, rules: 2 }, { today: 20435, rulesVersion: 3, realmRules: 4 }), "wrong-rules");
});

test("clearPending with an expected run cannot delete a newer run", () => {
  const st = new Mem();
  const newer = { ...good, score: 2000, tape: "b2400", at: good.at + 60000 };
  keepPending(st, newer);
  // The slow save of the older run resolves now: the newer run survives.
  assert.equal(clearPending(st, good), false);
  assert.deepEqual(loadPending(st), newer);
  // Clearing the run that is actually there works.
  assert.equal(clearPending(st, newer), true);
  assert.equal(loadPending(st), null);
  // Unconditional clear still works for callers that mean it.
  keepPending(st, good);
  assert.equal(clearPending(st), true);
  assert.equal(loadPending(st), null);
});
