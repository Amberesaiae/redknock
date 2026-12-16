// scenery.js dresses the cave around the ring wall: a stepped stone terrace,
// lamp posts with lit lanterns, and each zone's own props (mushrooms, trees
// and roots, crystals, ice, a mine cart, ember vents). Looks only: none of it
// is on the board, so none of it can touch the rules. Tall props stay at the
// back and sides, so nothing ever hides a square from the fixed camera (art
// bible "Readability"). Colours come from the theme's `scenery` tokens.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { looksRandom, rock, roundedBox } from "./shapes.js";

const stone = (opts = {}) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...opts });

/** Turns a list of [matrix, colour?] into one instanced mesh. */
function instanced(geo, mat, items, { shadows = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  mesh.count = items.length;
  items.forEach(([m, c], i) => {
    mesh.setMatrixAt(i, m);
    if (c) mesh.setColorAt(i, c);
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

const M = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** A mushroom: stem and a domed cap, as two geometries. */
function mushroomParts() {
  const stem = new THREE.CylinderGeometry(0.07, 0.1, 0.36, 10).translate(0, 0.18, 0);
  const cap = new THREE.SphereGeometry(0.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1).translate(0, 0.34, 0);
  const gills = new THREE.CircleGeometry(0.235, 16).rotateX(Math.PI / 2).translate(0, 0.335, 0);
  return { stem, cap, gills };
}

/** A gnarled trunk with a lean and two short limbs. */
function trunkGeo(seed) {
  const rnd = looksRandom(seed);
  const parts = [];
  const pts = [];
  let x = 0;
  let z = 0;
  for (let i = 0; i <= 5; i++) {
    pts.push(new THREE.Vector3(x, i * 0.42, z));
    x += (rnd() - 0.5) * 0.16;
    z += (rnd() - 0.5) * 0.16;
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunk = new THREE.TubeGeometry(curve, 12, 0.13, 8, false);
  // Taper the tube toward the top.
  const p = trunk.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const t = Math.min(1, v.y / 2.1);
    const c = curve.getPointAt(Math.min(1, Math.max(0, t)));
    v.x = c.x + (v.x - c.x) * (1.25 - t * 0.7);
    v.z = c.z + (v.z - c.z) * (1.25 - t * 0.7);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  trunk.computeVertexNormals();
  parts.push(trunk);
  for (const [h, a] of [[1.1, 0.6], [1.55, -2.2]]) {
    const limb = new THREE.CylinderGeometry(0.035, 0.06, 0.6, 6).translate(0, 0.3, 0).rotateZ(0.9).rotateY(a).translate(pts[2].x, h, pts[2].z);
    parts.push(limb);
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

/** A root arching out of the ground and back in. */
function rootGeo(seed) {
  const rnd = looksRandom(seed);
  const len = 1.2 + rnd() * 0.8;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(len * 0.3, 0.32 + rnd() * 0.2, (rnd() - 0.5) * 0.3),
    new THREE.Vector3(len * 0.7, 0.22 + rnd() * 0.15, (rnd() - 0.5) * 0.3),
    new THREE.Vector3(len, -0.05, 0),
  ]);
  return new THREE.TubeGeometry(curve, 16, 0.06 + rnd() * 0.03, 6, false);
}

/** A crystal cluster: six-sided points leaning out of one base. */
function crystalGeo(seed) {
  const rnd = looksRandom(seed);
  const parts = [];
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const h = 0.45 + rnd() * 0.9;
    const r = 0.06 + rnd() * 0.06;
    const shaft = new THREE.CylinderGeometry(r, r * 1.1, h, 6).translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(r, r * 2.4, 6).translate(0, h + r * 1.2, 0);
    const g = mergeGeometries([shaft.toNonIndexed(), tip.toNonIndexed()]);
    g.rotateZ((rnd() - 0.5) * 0.9).rotateY(rnd() * Math.PI * 2).translate((rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** A snowy pine: three stacked cones on a short trunk. */
function pineGeo() {
  const parts = [new THREE.CylinderGeometry(0.06, 0.09, 0.5, 6).translate(0, 0.25, 0)];
  [[0.55, 0.62, 0.7], [0.4, 0.5, 1.05], [0.26, 0.42, 1.36]].forEach(([r, h, y]) => parts.push(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0)));
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

/** A mine cart: a tapered tub on a frame, with four wheels. */
function cartGeo() {
  const tub = new THREE.CylinderGeometry(0.62, 0.48, 0.5, 4, 1).rotateY(Math.PI / 4).scale(1.3, 1, 0.85).translate(0, 0.52, 0);
  const parts = [tub.toNonIndexed()];
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.32, 0.32]) parts.push(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12).rotateX(Math.PI / 2).translate(x, 0.14, z).toNonIndexed());
  }
  return mergeGeometries(parts);
}

/**
 * Builds the scenery for one run.
 * @returns {{ group: THREE.Group, tick: (time: number) => void, dispose: () => void }}
 */
export function buildScenery({ L, theme, glowMap, camera, quality, wallMat, timberMat, rockMat }) {
  const group = new THREE.Group();
  const sc = theme.scenery ?? {};
  const props = new Set(sc.props ?? []);
  const C = (hex, fallback) => new THREE.Color(hex ?? fallback);
  const lampCol = C(sc.lamp, "#FFD08A");
  const rnd = looksRandom(0x5ce7e);
  const mats = [];
  const mat = (m) => (mats.push(m), m);
  const geos = [];
  const geo = (g) => (geos.push(g), g);
  const camPos = camera.position.clone();
  const look = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const facing = (x, y, z, s) => {
    const p = new THREE.Vector3(x, y, z);
    look.lookAt(camPos, p, up);
    q.setFromRotationMatrix(look);
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(s, s, s));
  };

  const hw = L.W / 2; // outer face of the ring wall, x
  const hh = L.H / 2; // outer face of the ring wall, z (camera side is +z)

  // 1. A stepped stone terrace around the ring: a low step, then a tall
  // shelf at the back and sides. It gives the arena a sense of size.
  const blocks = [];
  const shade = () => new THREE.Color().setScalar(0.78 + rnd() * 0.24);
  for (let x = -hw - 2; x <= hw + 2; x += 1) {
    // back: two tiers
    blocks.push([M(x + 0.5, 0.18, -hh - 0.55, 1, 0.68, 1.05), shade()]);
    blocks.push([M(x + 0.5, 0.62, -hh - 1.6, 1, 1.56, 1.05), shade()]);
    // front: one low kerb, kept low so it never hides the front row
    blocks.push([M(x + 0.5, 0.06, hh + 0.55, 1, 0.42, 1.05), shade()]);
  }
  for (let z = -hh - 1; z <= hh; z += 1) {
    for (const s of [-1, 1]) {
      blocks.push([M(s * (hw + 0.55), 0.18, z + 0.5, 1.05, 0.68, 1), shade()]);
      blocks.push([M(s * (hw + 1.6), 0.62, z + 0.5, 1.05, 1.56, 1), shade()]);
    }
  }
  group.add(instanced(geo(roundedBox(0.98, 0.5, 0.98, 0.07, 2)), wallMat, blocks));
  // Moss on the terrace tops, in the lush zones.
  if (sc.moss > 0) {
    const mossMat = mat(stone({ color: theme.palette.moss, roughness: 1, map: rockMat.map, bumpMap: rockMat.map, bumpScale: 2.4 }));
    const tops = [];
    const e = new THREE.Vector3();
    for (const [m] of blocks) {
      if (rnd() > sc.moss * 0.8) continue;
      e.setFromMatrixPosition(m);
      const sy = new THREE.Vector3().setFromMatrixScale(m).y;
      for (let k = 1 + Math.floor(rnd() * 2); k > 0; k--) {
        const r = 0.3 + rnd() * 0.3;
        tops.push([M(e.x + (rnd() - 0.5) * 0.6, e.y + 0.25 * sy - 0.02, e.z + (rnd() - 0.5) * 0.6, r, 0.4 + rnd() * 0.4, r * (0.8 + rnd() * 0.5), rnd() * 6), new THREE.Color().setScalar(0.8 + rnd() * 0.45)]);
      }
    }
    group.add(instanced(geo(rock(1, 83, 3, 0.4)), mossMat, tops));
  }

  // 2. Lamp posts on the low step: timber post, arm, iron lantern, a lit
  // flame and its halo, and a pool of warm light spilling on the floor.
  const iron = mat(new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.55, metalness: 0.75 }));
  const flameMat = mat(new THREE.MeshBasicMaterial({ color: lampCol, toneMapped: false }));
  const haloMat = mat(new THREE.MeshBasicMaterial({ map: glowMap, color: lampCol, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const poolMat = mat(new THREE.MeshBasicMaterial({ map: glowMap, color: lampCol, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const lampSpots = [];
  for (let z = -hh + 1.5; z < hh - 1; z += 3) for (const s of [-1, 1]) lampSpots.push([s * (hw + 0.5), z, s > 0 ? Math.PI : 0]);
  for (let x = -hw + 1.5; x < hw - 1; x += 3) lampSpots.push([x, -hh - 0.5, -Math.PI / 2]);
  const posts = [];
  const arms = [];
  const cages = [];
  const flames = [];
  const halos = [];
  const pools = [];
  for (const [x, z, a] of lampSpots) {
    const base = 0.52;
    posts.push([M(x, base + 0.75, z, 1, 1, 1, a)]);
    // The arm reaches toward the board.
    const dx = Math.cos(a) * 0.32;
    const dz = -Math.sin(a) * 0.32;
    arms.push([M(x + dx * 0.5, base + 1.42, z + dz * 0.5, 1, 1, 1, a)]);
    cages.push([M(x + dx, base + 1.18, z + dz, 1, 1, 1, a)]);
    flames.push([M(x + dx, base + 1.18, z + dz)]);
    halos.push([facing(x + dx, base + 1.18, z + dz, 1.1)]);
    const px = x + dx * 3.2;
    const pz = z + dz * 3.2;
    pools.push([M(px, 0.004, pz, 2.6, 1, 2.6)]);
  }
  group.add(instanced(geo(roundedBox(0.12, 1.5, 0.12, 0.02, 1)), timberMat, posts));
  group.add(instanced(geo(new THREE.BoxGeometry(0.64, 0.07, 0.07)), timberMat, arms));
  const cage = geo(
    mergeGeometries([
      new THREE.CylinderGeometry(0.1, 0.12, 0.05, 8).translate(0, -0.13, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.13, 0.12, 8).translate(0, 0.15, 0).toNonIndexed(),
      new THREE.TorusGeometry(0.06, 0.012, 4, 10).translate(0, 0.25, 0).toNonIndexed(),
      ...[0, 1, 2, 3].map((k) => new THREE.CylinderGeometry(0.008, 0.008, 0.26, 4).translate(0.1, 0, 0).rotateY((k * Math.PI) / 2 + Math.PI / 4).toNonIndexed()),
    ]),
  );
  group.add(instanced(cage, iron, cages));
  group.add(instanced(geo(new THREE.SphereGeometry(0.055, 10, 8).scale(1, 1.5, 1)), flameMat, flames, { shadows: false }));
  const haloMesh = instanced(geo(new THREE.PlaneGeometry(1, 1)), haloMat, halos, { shadows: false });
  haloMesh.renderOrder = 3;
  const poolMesh = instanced(geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), poolMat, pools, { shadows: false });
  poolMesh.renderOrder = 1;
  group.add(haloMesh, poolMesh);

  // Real light from four of the lanterns on the full preset: warm pools
  // across the board. Low leaves them out (the halos and pools still show).
  const lights = [];
  if (quality !== "low") {
    const pick = [0, 1, lampSpots.length - 1, Math.max(2, lampSpots.length - 4)];
    for (const i of pick) {
      const [x, z, a] = lampSpots[i];
      const l = new THREE.PointLight(lampCol, 5.5, 7.5, 1.6);
      l.position.set(x + Math.cos(a) * 0.5, 1.9, z - Math.sin(a) * 0.5);
      lights.push(l);
      group.add(l);
    }
  }

  // 3. The zone's props, in the band beyond the terrace.
  const spots = (n, { minR = 1.9, maxR = 6, front = false } = {}) => {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 40) {
      const side = rnd();
      let x;
      let z;
      if (side < 0.4) {
        x = (rnd() - 0.5) * (L.W + 2 * maxR);
        z = -hh - minR - rnd() * (maxR - minR);
      } else {
        const s = side < 0.7 ? -1 : 1;
        x = s * (hw + minR + rnd() * (maxR - minR));
        z = -hh - 2 + rnd() * (L.H + (front ? 4 : 2));
      }
      if (!front && z > hh - 1.5) continue;
      out.push([x, z, rnd()]);
    }
    return out;
  };

  const tick = [];
  if (props.has("mushrooms")) {
    const parts = mushroomParts();
    const stems = [];
    const caps = [];
    const glowCaps = [];
    const capHalos = [];
    const capCol = C(sc.cap, "#B98E6A");
    for (const [x, z, r] of spots(26, { minR: 1.5, maxR: 5.5, front: true })) {
      // Front of the board: small ones only.
      const near = z > hh - 1.5;
      const n = near ? 2 : 3 + Math.floor(r * 3);
      for (let k = 0; k < n; k++) {
        const s = (near ? 0.45 : 0.6) + rnd() * (near ? 0.3 : 1.1);
        const ox = x + (rnd() - 0.5) * 0.9;
        const oz = z + (rnd() - 0.5) * 0.9;
        const tilt = (rnd() - 0.5) * 0.3;
        stems.push([M(ox, -0.16, oz, s, s, s, rnd() * 6, tilt)]);
        const glow = rnd() < 0.4;
        (glow ? glowCaps : caps).push([M(ox, -0.16, oz, s, s, s, rnd() * 6, tilt), glow ? null : capCol.clone().multiplyScalar(0.85 + rnd() * 0.3)]);
        if (glow && s > 0.8) capHalos.push([facing(ox, -0.16 + 0.4 * s, oz, 0.9 * s)]);
      }
    }
    const stemMat = mat(stone({ color: 0xe8dcc4, roughness: 0.8 }));
    const capMat = mat(stone({ roughness: 0.55 }));
    const glowCol = C(sc.capGlow, "#F4D28A");
    const glowMat = mat(new THREE.MeshStandardMaterial({ color: glowCol, emissive: glowCol, emissiveIntensity: 0.9, roughness: 0.45 }));
    group.add(instanced(geo(parts.stem), stemMat, stems));
    group.add(instanced(geo(mergeGeometries([parts.cap.toNonIndexed(), parts.gills.toNonIndexed()])), capMat, caps));
    group.add(instanced(geo(parts.cap), glowMat, glowCaps));
    const hm = new THREE.MeshBasicMaterial({ map: glowMap, color: glowCol, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    mats.push(hm);
    const h = instanced(geo(new THREE.PlaneGeometry(1, 1)), hm, capHalos, { shadows: false });
    h.renderOrder = 3;
    group.add(h);
    tick.push((t) => (hm.opacity = 0.42 + 0.1 * Math.sin(t * 1.3)));
  }

  if (props.has("trees")) {
    const frost = props.has("ice");
    const trunkMat = mat(stone({ color: C(sc.trunk, "#5E4430"), roughness: 0.95 }));
    const leafMat = mat(stone({ color: C(sc.foliage, "#6A9A44"), roughness: 0.8, flatShading: true }));
    if (frost) {
      const pines = spots(16, { minR: 2.4, maxR: 7.5 }).map(([x, z, r]) => [M(x, -0.16, z, 0.9 + r * 0.9, 0.9 + r * 1.1, 0.9 + r * 0.9, r * 6)]);
      group.add(instanced(geo(pineGeo()), leafMat, pines));
      const snowMat = mat(stone({ color: 0xf1f5f8, roughness: 0.7 }));
      const caps = pines.map(([m]) => [m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.48, 0))]);
      group.add(instanced(geo(new THREE.ConeGeometry(0.2, 0.22, 8)), snowMat, caps));
    } else {
      const bare = !props.has("mushrooms") || theme.weather === "embers";
      const trees = spots(10, { minR: 2.6, maxR: 7.5 });
      const geoT = geo(trunkGeo(7));
      group.add(instanced(geoT, trunkMat, trees.map(([x, z, r]) => [M(x, -0.16, z, 0.9 + r * 0.6, 0.9 + r * 0.6, 0.9 + r * 0.6, r * 6)])));
      if (!bare) {
        const blob = geo(new THREE.IcosahedronGeometry(0.55, 1));
        const leaves = [];
        for (const [x, z, r] of trees) {
          const k = 0.9 + r * 0.6;
          for (const [dx, dy, dz, s] of [[0, 2.35, 0, 1.25], [0.42, 2.0, 0.15, 0.95], [-0.38, 2.05, -0.2, 0.9], [0.1, 2.75, -0.1, 0.8]]) {
            leaves.push([M(x + dx * k, -0.16 + dy * k, z + dz * k, s * k, s * k * 0.85, s * k, r * 3), C(sc.foliage, "#6A9A44").multiplyScalar(0.8 + rnd() * 0.4)]);
          }
        }
        group.add(instanced(blob, leafMat, leaves));
      }
    }
  }

  if (props.has("roots")) {
    const rootMat = mat(stone({ color: C(sc.trunk, "#5E4430"), roughness: 0.95 }));
    const rootGeos = [rootGeo(3), rootGeo(11), rootGeo(19)];
    rootGeos.forEach((g, gi) => {
      const items = spots(6, { minR: 1.3, maxR: 4.5 })
        .filter((_, i) => i % 3 === gi % 3 || true)
        .map(([x, z, r]) => [M(x, -0.12, z, 1 + r * 0.6, 1, 1, r * 6)]);
      group.add(instanced(geo(g), rootMat, items));
    });
  }

  if (props.has("crystals") || props.has("ice")) {
    const ice = props.has("ice");
    const col = C(sc.crystal, "#6FE3EE");
    const crystalMat = mat(
      new THREE.MeshStandardMaterial({ color: col, emissive: ice ? 0x000000 : col, emissiveIntensity: ice ? 0 : 0.55, roughness: 0.18, metalness: 0.05, flatShading: true, transparent: true, opacity: ice ? 0.92 : 0.95 }),
    );
    const cg = [geo(crystalGeo(5)), geo(crystalGeo(13)), geo(crystalGeo(29))];
    const items = spots(24, { minR: 1.4, maxR: 6.5, front: true }).map(([x, z, r]) => {
      const near = z > hh - 1.5;
      const s = near ? 0.4 + r * 0.25 : 0.8 + r * 1.3;
      return [x, z, r, s];
    });
    cg.forEach((g, gi) => group.add(instanced(g, crystalMat, items.filter((_, i) => i % 3 === gi).map(([x, z, r, s]) => [M(x, -0.16, z, s, s, s, r * 6)]))));
    if (!ice) {
      const hm = new THREE.MeshBasicMaterial({ map: glowMap, color: col, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      mats.push(hm);
      const h = instanced(geo(new THREE.PlaneGeometry(1, 1)), hm, items.filter(([, , , s]) => s > 1).map(([x, z, , s]) => [facing(x, 0.5 * s, z, 1.6 * s)]), { shadows: false });
      h.renderOrder = 3;
      group.add(h);
      tick.push((t) => (hm.opacity = 0.38 + 0.08 * Math.sin(t * 0.8)));
    }
  }

  if (props.has("vents")) {
    const col = C(sc.capGlow, "#F2C46A");
    const ventMat = mat(new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    const vents = spots(9, { minR: 1.8, maxR: 6 });
    group.add(instanced(geo(new THREE.CircleGeometry(0.32, 14).rotateX(-Math.PI / 2)), ventMat, vents.map(([x, z, r]) => [M(x, -0.14, z, 1 + r, 1, 0.7 + r * 0.5, r * 6)]), { shadows: false }));
    const rimGeo = geo(rock(1, 61, 1, 0.5));
    group.add(instanced(rimGeo, rockMat, vents.map(([x, z, r]) => [M(x + 0.4, -0.2, z - 0.1, 0.6 + r * 0.4), new THREE.Color().setScalar(0.35)])));
    const hm = new THREE.MeshBasicMaterial({ map: glowMap, color: col, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    mats.push(hm);
    const h = instanced(geo(new THREE.PlaneGeometry(1, 1)), hm, vents.map(([x, z, r]) => [facing(x, 0.25, z, 1.8 + r)]), { shadows: false });
    h.renderOrder = 3;
    group.add(h);
    tick.push((t) => (hm.opacity = 0.5 + 0.15 * Math.sin(t * 2.1) * Math.sin(t * 0.7)));
  }

  if (props.has("cart")) {
    // Rails along the back shelf, with a cart of ore and a buffer stop.
    const z = -hh - 1.6;
    const rails = [];
    for (const dz of [-0.28, 0.28]) rails.push([M(0, 1.43, z + dz, L.W + 3, 1, 1)]);
    group.add(instanced(geo(new THREE.BoxGeometry(1, 0.05, 0.05)), iron, rails));
    const sleepers = [];
    for (let x = -hw - 1; x <= hw + 1; x += 0.55) sleepers.push([M(x, 1.41, z, 1, 1, 1, (rnd() - 0.5) * 0.08)]);
    group.add(instanced(geo(new THREE.BoxGeometry(0.12, 0.05, 0.8)), timberMat, sleepers));
    group.add(instanced(geo(cartGeo()), iron, [[M(-2.6, 1.4, z, 1, 1, 1, 0)], [M(3.4, 1.4, z, 1, 1, 1, 0)]]));
    const ore = new THREE.MeshStandardMaterial({ color: 0xe3a54c, emissive: 0xe3a54c, emissiveIntensity: 0.35, roughness: 0.4, metalness: 0.3 });
    mats.push(ore);
    const lumps = [];
    for (const cx of [-2.6, 3.4]) for (let k = 0; k < 6; k++) lumps.push([M(cx + (rnd() - 0.5) * 0.6, 2.0 + rnd() * 0.06, z + (rnd() - 0.5) * 0.4, 0.5 + rnd() * 0.3)]);
    group.add(instanced(geo(rock(0.4, 71, 1)), ore, lumps));
  }

  if (props.has("crates") || props.has("cart")) {
    const crate = geo(roundedBox(0.7, 0.7, 0.7, 0.04, 1));
    const crates = [];
    for (const [x, z, r] of spots(7, { minR: 1.6, maxR: 4.5 })) {
      crates.push([M(x, 0.19, z, 1, 1, 1, r * 1.2)]);
      if (r > 0.5) crates.push([M(x + 0.1, 0.89, z - 0.05, 0.8, 0.8, 0.8, r * 2)]);
    }
    group.add(instanced(crate, timberMat, crates));
    // Iron corner straps make a crate read as a crate.
    const straps = crates.map(([m]) => [m.clone().multiply(new THREE.Matrix4().makeScale(1.03, 0.16, 1.03))]);
    group.add(instanced(geo(new THREE.BoxGeometry(0.7, 0.7, 0.7)), iron, straps));
  }

  return {
    group,
    lights,
    tick(t) {
      haloMat.opacity = 0.7 + 0.06 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
      for (const f of tick) f(t);
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
