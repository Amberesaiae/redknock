// The look state and the gnome models' web budget (render/character.js,
// tools/blender-gnomes/export_glb.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { PropertyBinding } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { pickState, moodOf, boneTurns, PLACE_SECONDS, IDLE, WALK, PLACE, DIZZY, OUT } from "../src/render/character.js";
import { CAST as CAST_ENTRIES, lineUp } from "../src/render/cast.js";

const g = (o = {}) => ({ px: 12, py: 12, dir: 3, flames: 3, dizzy: 0, out: 0, ...o });

test("one look state a frame, in a fixed order", () => {
  const far = -1e9;
  assert.equal(pickState(g(), g(), 5, far), IDLE);
  assert.equal(pickState(g(), g({ px: 13 }), 5, far), WALK);
  assert.equal(pickState(g(), g({ px: 13 }), 5, 5 - PLACE_SECONDS / 2), PLACE);
  assert.equal(pickState(g(), g({ px: 13 }), 5, 5 - PLACE_SECONDS - 0.01), WALK);
  assert.equal(pickState(g(), g({ px: 13, dizzy: 9 }), 5, 5), DIZZY);
  assert.equal(pickState(g(), g({ dizzy: 9, out: 1 }), 5, 5), OUT);
});

test("moods follow the state, then the danger underfoot", () => {
  assert.equal(moodOf(OUT, 10), "sad");
  assert.equal(moodOf(DIZZY, 10), "dizzy");
  assert.equal(moodOf(WALK, 20), "scared");
  assert.equal(moodOf(IDLE, 40), "worried");
  assert.equal(moodOf(IDLE, -1), "calm");
  assert.equal(moodOf(IDLE, 90), "calm");
});

test("bone turns are finite and only name bones the models have", () => {
  const bones = new Set(["spine", "head", "arm_up.L", "arm_up.R", "foot.L", "foot.R"]);
  for (const s of [IDLE, WALK, PLACE, DIZZY, OUT]) {
    for (const t of [0, 0.3, 1.7]) {
      const turns = boneTurns(s, t * 9, t, Math.min(1, t), 2);
      for (const [name, xz] of Object.entries(turns)) {
        assert.ok(bones.has(name), `${s} names ${name}`);
        assert.ok(xz.every(Number.isFinite), `${s} ${name}`);
      }
    }
  }
});

const CAST = ["bramble", "flint", "grum", "ash", "pip", "tumble", "hazel", "nell", "wren"];
const LADIES = new Set(["hazel", "nell", "wren"]);

test("every pick gets four different Knockers, lads and ladies both", () => {
  assert.deepEqual(CAST_ENTRIES.map((c) => c.id), CAST);
  for (const id of CAST) {
    const line = lineUp(id);
    assert.equal(line.length, 4);
    assert.equal(line[0].id, id);
    assert.equal(new Set(line.map((c) => c.id)).size, 4, `${id}: no one twice`);
    assert.ok(line.every((c) => c && CAST.includes(c.id)), `${id}: all from the cast`);
    assert.ok(line.some((c) => LADIES.has(c.id)) && line.some((c) => !LADIES.has(c.id)), `${id}: mixed crew`);
  }
});
const FACE_KEYS = ["angry", "worried", "raised", "low", "smile", "laugh", "frown", "grimace", "oh", "smirk"];
const BONES = ["spine", "head", "arm_up.L", "arm_up.R", "foot.L", "foot.R"];

test("each gnome model keeps to the web budget and the interface", async () => {
  for (const id of CAST) {
    const url = new URL(`../../assets/gnomes/${id}.glb`, import.meta.url);
    const bytes = (await stat(url)).size;
    assert.ok(bytes < 600_000, `${id}: ${bytes} bytes`);
    const buf = await readFile(url);
    const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
    const meshes = [];
    gltf.scene.traverse((o) => o.isMesh && meshes.push(o));
    assert.ok(meshes.length <= 2, `${id}: ${meshes.length} meshes (draw calls)`);
    assert.equal(new Set(meshes.map((m) => m.material)).size, 1, `${id}: one shared material`);
    let tris = 0;
    for (const m of meshes) {
      assert.ok(m.isSkinnedMesh, `${id}: ${m.name} is skinned`);
      assert.ok(m.geometry.attributes.color, `${id}: ${m.name} has vertex colours`);
      tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    }
    assert.ok(tris < 15_000, `${id}: ${tris} triangles`);
    const face = meshes.find((m) => m.morphTargetDictionary);
    assert.ok(face, `${id}: has a face mesh`);
    for (const k of FACE_KEYS) assert.ok(k in face.morphTargetDictionary, `${id}: face key ${k}`);
    for (const b of BONES) assert.ok(gltf.scene.getObjectByName(PropertyBinding.sanitizeNodeName(b)), `${id}: bone ${b}`);
  }
});
