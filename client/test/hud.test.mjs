// Kit feedback and the crew strip: who took kit (events.js), the words the
// note shows (ui/kitnote.js), and the caps those words quote, checked
// against the engine so the HUD's "3 of 6" can never drift from the rules.
// Pixels are checked in a browser, not here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { nodeRules } from "./node-rules.mjs";
import { diff } from "../src/sim/events.js";
import { gnome, Kit, KitCap, canTake } from "../src/sim/snapshot.js";
import { gainedNote, leftNote, KIT_NAME } from "../src/ui/kitnote.js";
import { noteMs } from "../src/ui/screens.js";

const R = await nodeRules();
const L = R.L;

test("the kit caps the HUD quotes are the engine's own", async () => {
  const src = await readFile(new URL("../../engine/game.go", import.meta.url), "utf8");
  const num = (name) => Number(src.match(new RegExp(`\\b${name}\\s*=\\s*(\\d+)`))?.[1]);
  assert.equal(KitCap.startCharges, num("StartCharges"));
  assert.equal(KitCap.maxCharges, num("MaxCharges"));
  assert.equal(KitCap.startReach, num("StartReach"));
  assert.equal(KitCap.maxReach, num("MaxReach"));
});

/** Plays autopilot runs and returns every tick's events with both snapshots' gnomes. */
function play(seeds) {
  const seen = [];
  for (const seed of seeds) {
    R.newRun(seed);
    let prev = R.newSnapshot();
    let cur = R.newSnapshot();
    R.snapshot(cur);
    for (let going = true; going; ) {
      [prev, cur] = [cur, prev];
      going = R.step(R.autopilot(seed));
      R.snapshot(cur);
      const events = diff(prev, cur, L);
      for (const e of events) if (e.kind === "pickup" || e.kind === "left") seen.push({ e, before: gnome(prev, L, e.gnome), after: gnome(cur, L, e.gnome), kitAfter: cur[L.kit + e.square] });
    }
  }
  return seen;
}

const seen = play([1, 2, 3, 4, 5, 6, 7, 8, 11, 42, 99, 1234]);

test("every pickup names the gnome who took it, and that gnome gained that kit", () => {
  const pickups = seen.filter((s) => s.e.kind === "pickup");
  assert.ok(pickups.length > 20, `only ${pickups.length} pickups`);
  for (const { e, before, after } of pickups) {
    assert.ok(e.gnome >= 0 && e.gnome < L.gnomeCount, `pickup on ${e.square} names no gnome`);
    if (e.count === Kit.Satchel) assert.equal(after.charges, before.charges + 1);
    else if (e.count === Kit.Horn) assert.equal(after.reach, before.reach + 1);
    else assert.ok(after.boots && !before.boots);
  }
  assert.ok(pickups.some((s) => s.e.gnome === 0), "the player's gnome never took kit");
  assert.ok(pickups.some((s) => s.e.gnome > 0), "no rival ever took kit");
});

test("a 'left' event is kit the rules really left: the gnome is full and the kit stays", () => {
  const left = seen.filter((s) => s.e.kind === "left");
  assert.ok(left.length > 0, "no gnome ever stood on kit it could not use");
  for (const { e, after, kitAfter } of left) {
    assert.equal(kitAfter, e.count, "the kit is still on the floor");
    assert.equal(canTake(after, e.count), false);
  }
});

test("the pickup note names the kit and its level against the cap", () => {
  assert.deepEqual(
    [gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false }).title, gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false }).level],
    ["Powder horn", "Reach 3 of 6"],
  );
  assert.equal(gainedNote(Kit.Satchel, { charges: 2, reach: 2, boots: false }).level, "Charges 2 of 5");
  assert.equal(gainedNote(Kit.Satchel, { charges: 5, reach: 2, boots: false }).max, true);
  assert.match(gainedNote(Kit.Boots, { charges: 1, reach: 2, boots: true }).detail, /kick/);
  // Short notes: only the run's first carries a detail line, and it is brief.
  assert.match(gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false }, true).detail, /all run/);
  assert.equal(gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false }, false).detail, "");
  assert.equal(gainedNote(Kit.Satchel, { charges: 3, reach: 2, boots: false }, false).detail, "");
  for (const k of [Kit.Satchel, Kit.Horn, Kit.Boots]) {
    for (const first of [true, false]) {
      const n = gainedNote(k, { charges: 5, reach: 6, boots: true }, first);
      assert.ok(n.detail.length <= 42, `${n.title}: "${n.detail}"`);
      assert.ok((n.title + n.level).length <= 32, `${n.title} ${n.level}`);
    }
    assert.equal(leftNote(k).detail, "");
  }
  assert.equal(gainedNote(Kit.Horn, { charges: 1, reach: 6, boots: false }).level, "Reach full");
  assert.ok(noteMs(gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false })) <= 2000, "a one-line note is a glance");
  assert.ok(noteMs(gainedNote(Kit.Horn, { charges: 1, reach: 3, boots: false }, true)) <= 2600);
  assert.ok(noteMs(leftNote(Kit.Horn)) <= 1200);
  assert.equal(leftNote(Kit.Satchel).title, "Satchel full");
  assert.equal(leftNote(Kit.Horn).title, "Horn full");
  assert.equal(leftNote(Kit.Boots).title, "Boots already on");
});

test("no kit words use a forbidden word, and each kind has a name", async () => {
  const words = [];
  for (const k of [Kit.Satchel, Kit.Horn, Kit.Boots]) {
    assert.ok(KIT_NAME[k]);
    for (const g of [{ charges: 2, reach: 3, boots: true }, { charges: 5, reach: 6, boots: true }]) {
      for (const first of [false, true]) words.push(Object.values(gainedNote(k, g, first)).join(" "));
    }
    words.push(Object.values(leftNote(k)).join(" "));
  }
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  words.push(html.replace(/<[^>]+>/g, " "));
  for (const w of words) assert.doesNotMatch(w, /bomb/i);
});
