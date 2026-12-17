// The hub: the Keepers wall's sums, the camp's crew, and the camp built and
// flown down onto the board on a plain three.js scene (no GPU), so a thrown
// error or a NaN in the camera path shows up here first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { standing, ordinal, WALL_ROWS } from "../src/ui/keepers.js";
import { crewFor, JOBS, Camp } from "../src/render/camp.js";
import { flownDown, markFlown } from "../src/ui/prefs.js";

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("file:")) return new Response(await readFile(new URL(url)));
  return realFetch(input, init);
};
globalThis.ProgressEvent ??= class ProgressEvent extends Event {
  constructor(type, o = {}) {
    super(type);
    Object.assign(this, o);
  }
};

test("standing counts every carved score at or above yours", () => {
  const rows = [{ score: 1390 }, { score: 900 }, { score: 900 }, { score: 400 }];
  assert.equal(standing([], 10), 1);
  assert.equal(standing(rows, 2000), 1);
  assert.equal(standing(rows, 1390), 2); // an equal score carved first stays ahead
  assert.equal(standing(rows, 901), 2);
  assert.equal(standing(rows, 900), 4);
  assert.equal(standing(rows, 1), 5);
  const full = Array.from({ length: WALL_ROWS }, (_, i) => ({ score: 1000 - i }));
  assert.equal(standing(full, 5), WALL_ROWS + 1);
});

test("ordinals read the way people say them", () => {
  const want = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 10: "10th", 11: "11th", 12: "12th", 13: "13th", 21: "21st", 22: "22nd", 101: "101st", 111: "111th" };
  for (const [n, s] of Object.entries(want)) assert.equal(ordinal(Number(n)), s);
});

test("the crew never repeats your Knocker or each other", () => {
  const all = ["ash", "bramble", "flint", "grum", "hazel", "nell", "pip", "tumble", "wren"];
  for (const hero of all) {
    const crew = crewFor(hero);
    assert.equal(crew.length, JOBS.length);
    const ids = crew.map((c) => c.id);
    assert.ok(!ids.includes(hero), hero);
    assert.equal(new Set(ids).size, ids.length, hero);
    for (const id of ids) assert.ok(all.includes(id), id);
  }
});

test("the long move plays once a device, then the short one", () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  assert.equal(flownDown(st), false);
  markFlown(st);
  assert.equal(flownDown(st), true);
  assert.equal(flownDown(undefined), false);
});

test("the camp builds, animates and flies down onto the board", async () => {
  const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 80);
  const stage = {
    scene: new THREE.Scene(), camera, tokens, reduceMotion: false,
    camPos: new THREE.Vector3(0, 16, 9.2), look: new THREE.Vector3(0, 0, 0.55),
    hold: false, holdPos: new THREE.Vector3(), holdLook: new THREE.Vector3(),
  };
  const camp = new Camp(stage, { W: 13, H: 11 }, new URL("../../assets/gnomes/", import.meta.url));
  await camp.setHero("bramble");
  camp.show(true);
  assert.equal(camp.shown, true);
  for (let i = 0; i < 120; i++) {
    camp.update(1 / 60, i / 60);
    camp.frame(1 / 60);
  }
  assert.ok(stage.hold, "the hub holds the camera");
  for (const aspect of [16 / 9, 1, 390 / 844]) {
    const p = camp.pose(aspect);
    assert.ok([...p.pos.toArray(), ...p.look.toArray()].every(Number.isFinite));
  }
  let landed = 0;
  camp.fly(2.2, () => landed++);
  let lowest = Infinity;
  for (let i = 0; i < 200 && camp.flight; i++) {
    camp.frame(1 / 60);
    assert.ok(stage.holdPos.toArray().every(Number.isFinite), `frame ${i}`);
    lowest = Math.min(lowest, stage.holdPos.y);
  }
  assert.equal(landed, 1);
  assert.equal(camp.shown, false, "the camp hides once the camera lands");
  assert.ok(lowest > camp.origin.y - 1, "the move never dips under the ledge");
  // A cut with reduced motion lands at once; a skip mid-move lands once.
  camp.show(true);
  camp.fly(0, () => landed++);
  assert.equal(landed, 2);
  camp.show(true);
  camp.fly(1.2, () => landed++);
  camp.frame(1 / 60);
  camp.skip();
  camp.skip();
  assert.equal(landed, 3);
  camp.dispose();
});

test("each zone opens on its own chapter, in the tokens' zone order", async () => {
  const { CHAPTERS, chapterFor } = await import("../src/ui/chapter.js");
  const { CAST } = await import("../src/render/cast.js");
  const tokens = JSON.parse(await readFile(new URL("../design/tokens.json", import.meta.url), "utf8"));
  assert.deepEqual(CHAPTERS.map((c) => c.theme), tokens.zoneThemes);
  const speakers = new Set();
  for (const [z, theme] of tokens.zoneThemes.entries()) {
    const c = chapterFor(z, tokens.themes[theme].name, CAST);
    assert.match(c.count, /^Chapter (One|Two|Three|Four|Five) of the Deep$/);
    assert.equal(c.name, tokens.themes[theme].name);
    assert.ok(c.who, `zone ${z} has a speaker from the cast`);
    assert.ok(c.line.length < 90, "a line fits on one or two rows");
    assert.doesNotMatch(c.line, /bomb|lives|power-up/i);
    speakers.add(c.whoId);
  }
  assert.equal(speakers.size, CHAPTERS.length, "a different Knocker speaks for each zone");
  assert.equal(chapterFor(99, "X", CAST).count, "Chapter Two of the Deep");
});
