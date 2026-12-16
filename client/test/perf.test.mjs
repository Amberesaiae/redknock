// Tests for render/perf.js: the drawing-cost tools change no pixel and never
// misjudge a frame rate (05-client.md 5.7, budgets).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { PixelGovernor, pixelLadder, settleInstanceColours, shareDepthMaterials, trimShadowCasters } from "../src/render/perf.js";

test("instanced meshes that share a material all get colours, white for the plain ones", () => {
  const mat = new THREE.MeshStandardMaterial();
  const other = new THREE.MeshStandardMaterial();
  const g = new THREE.BoxGeometry();
  const coloured = new THREE.InstancedMesh(g, mat, 3);
  coloured.setColorAt(0, new THREE.Color(0.5, 0.2, 0.1));
  const plain = new THREE.InstancedMesh(g, mat, 4);
  const alone = new THREE.InstancedMesh(g, other, 2);
  const root = new THREE.Group().add(coloured, plain, alone);
  assert.equal(settleInstanceColours(root), 1);
  assert.ok(plain.instanceColor);
  assert.deepEqual([...plain.instanceColor.array], new Array(12).fill(1));
  assert.equal(alone.instanceColor, null, "a material used by plain meshes only is left alone");
  assert.equal(coloured.instanceColor.getX(0), 0.5, "existing colours are kept");
  assert.equal(settleInstanceColours(root), 0, "a second pass changes nothing");
});

function keyLight() {
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(-4, 12, -3);
  const c = key.shadow.camera;
  Object.assign(c, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 40 });
  c.updateProjectionMatrix();
  return key;
}

test("casters outside the shadow box stop casting; ones inside keep casting", () => {
  const key = keyLight();
  const g = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial();
  const inside = new THREE.Mesh(g, mat);
  const far = new THREE.Mesh(g, mat);
  far.position.set(40, 0, 0);
  // An instanced mesh with one instance in reach keeps casting...
  const some = new THREE.InstancedMesh(g, mat, 2);
  some.setMatrixAt(0, new THREE.Matrix4().makeTranslation(50, 0, 50));
  some.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 1));
  // ...and one with none in reach stops.
  const none = new THREE.InstancedMesh(g, mat, 2);
  none.setMatrixAt(0, new THREE.Matrix4().makeTranslation(50, 0, 50));
  none.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-45, 0, 30));
  const quiet = new THREE.Mesh(g, mat); // already not casting: untouched
  quiet.position.set(60, 0, 0);
  for (const m of [inside, far, some, none]) m.castShadow = true;
  const root = new THREE.Group().add(inside, far, some, none, quiet);
  assert.equal(trimShadowCasters(root, key), 2);
  assert.equal(inside.castShadow, true);
  assert.equal(some.castShadow, true);
  assert.equal(far.castShadow, false);
  assert.equal(none.castShadow, false);
  assert.equal(quiet.castShadow, false);
});

test("the pixel ladder starts at the capped screen ratio and ends at 1", () => {
  assert.deepEqual(pixelLadder(3, 2), [2, 1.5, 1.25, 1]);
  assert.deepEqual(pixelLadder(2, 1.5), [1.5, 1.25, 1]);
  assert.deepEqual(pixelLadder(1.75, 2), [1.75, 1.5, 1.25, 1]);
  assert.deepEqual(pixelLadder(1, 2), [1]);
  assert.deepEqual(pixelLadder(0, 2), [1], "an unknown ratio counts as 1");
});

test("the governor steps down only on a slow median, never on one hitch", () => {
  const gov = new PixelGovernor({ targetMs: 22, window: 10, settle: 3 });
  const feed = (ms, n) => {
    let steps = 0;
    for (let i = 0; i < n; i++) if (gov.frame(ms)) steps++;
    return steps;
  };
  assert.equal(feed(16.7, 3), 0, "settling frames are ignored");
  // Nine smooth frames and one huge hitch: not slow.
  assert.equal(feed(16.7, 9) + feed(240, 1), 0);
  // Stalls past 250 ms (a sleeping tab) are not counted at all.
  assert.equal(feed(5000, 50), 0);
  // A steady 30 fps is too slow: one step per window, after settling again.
  assert.equal(feed(33, 10), 1);
  assert.equal(feed(33, 3), 0, "settles after a step");
  assert.equal(feed(33, 10), 1);
  gov.done = true;
  assert.equal(feed(33, 40), 0, "nothing left to give up: it stops judging");
});

test("reset starts a fresh window", () => {
  const gov = new PixelGovernor({ targetMs: 22, window: 4, settle: 0 });
  gov.frame(40);
  gov.frame(40);
  gov.frame(40);
  gov.reset();
  assert.equal(gov.frame(40), false, "the old frames were dropped");
  gov.frame(40);
  gov.frame(40);
  assert.equal(gov.frame(40), true);
});

test("shadow casters of one kind share a depth material; other kinds get their own", () => {
  const g = new THREE.BoxGeometry();
  const tex = new THREE.Texture();
  const a = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  const b = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xff0000 }));
  const textured = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex }));
  const inst = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 2);
  const instColoured = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 2);
  instColoured.setColorAt(0, new THREE.Color(1, 0, 0));
  const quiet = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  for (const m of [a, b, textured, inst, instColoured]) m.castShadow = true;
  const root = new THREE.Group().add(a, b, textured, inst, instColoured, quiet);
  assert.equal(shareDepthMaterials(root), 5);
  assert.ok(a.customDepthMaterial?.isMeshDepthMaterial);
  assert.equal(a.customDepthMaterial, b.customDepthMaterial, "same kind, one depth material");
  const kinds = new Set([a, textured, inst, instColoured].map((m) => m.customDepthMaterial));
  assert.equal(kinds.size, 4, "each kind its own");
  assert.equal(quiet.customDepthMaterial, undefined, "non-casters are left alone");
  assert.equal(shareDepthMaterials(root), 0, "a second pass changes nothing");
});
