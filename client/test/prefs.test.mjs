import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, loadSettings, saveSettings, loadBests, recordBest, clock, points, shortAddress, guideSeen, markGuide, storySeen, markStory } from "../src/ui/prefs.js";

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
const ids = ["bramble", "flint", "pip"];

test("settings round-trip and refuse bad values", () => {
  const st = new Mem();
  const base = defaultSettings();
  assert.deepEqual(loadSettings(st, base, ids), base);
  saveSettings(st, { ...base, volume: 0.3, muted: true, quality: "low", pick: "pip" });
  const s = loadSettings(st, base, ids);
  assert.equal(s.volume, 0.3);
  assert.equal(s.muted, true);
  assert.equal(s.quality, "low");
  assert.equal(s.pick, "pip");
  st.setItem("redknock.settings.v1", JSON.stringify({ volume: 9, quality: "ultra", pick: "nobody", muted: "yes" }));
  const t = loadSettings(st, base, ids);
  assert.equal(t.volume, 1);
  assert.equal(t.quality, "high");
  assert.equal(t.pick, "bramble");
  assert.equal(t.muted, false);
  st.setItem("redknock.settings.v1", "{not json");
  assert.deepEqual(loadSettings(st, base, ids), base);
  assert.deepEqual(loadSettings(undefined, base, ids), base);
});

test("bests keep the highest score per day and forget old days", () => {
  const st = new Mem();
  assert.equal(recordBest(st, 100, 500), 0);
  assert.equal(recordBest(st, 100, 300), 500);
  assert.equal(loadBests(st)[100], 500);
  recordBest(st, 140, 10);
  assert.equal(loadBests(st)[100], undefined);
  st.setItem("redknock.best.v1", JSON.stringify({ 5: -1, x: 3, 6: 2.5, 7: 9 }));
  assert.deepEqual(loadBests(st), { 7: 9 });
});

test("formatting", () => {
  assert.equal(clock(2400, 20), "2:00");
  assert.equal(clock(1, 20), "0:01");
  assert.equal(clock(0, 20), "0:00");
  assert.equal(clock(-5, 20), "0:00");
  assert.equal(points(1234567), "1,234,567");
  assert.equal(points(0), "0");
  assert.equal(shortAddress("g1abcdefghijklmnopqrstuvwxyz"), "g1abcd…wxyz");
  assert.equal(shortAddress("g1short"), "g1short");
});

test("the first-run guide is shown once, and storage junk shows it again", () => {
  const st = new Mem();
  assert.equal(guideSeen(st), false);
  markGuide(st, true);
  assert.equal(guideSeen(st), true);
  markGuide(st, false);
  assert.equal(guideSeen(st), false);
  for (const junk of ["true", "1", "{not json", JSON.stringify({ seen: "yes" }), JSON.stringify([true])]) {
    st.setItem("redknock.guide.v1", junk);
    assert.equal(guideSeen(st), false, junk);
  }
  assert.equal(guideSeen(undefined), false);
  markGuide(undefined, true); // no storage: nothing thrown
});

test("the opening story is shown once, and storage junk shows it again", () => {
  const st = new Mem();
  assert.equal(storySeen(st), false);
  markStory(st);
  assert.equal(storySeen(st), true);
  st.setItem("redknock.story.v1", "nonsense");
  assert.equal(storySeen(st), false);
  assert.equal(storySeen(undefined), false);
});
