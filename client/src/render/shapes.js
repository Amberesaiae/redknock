// shapes.js makes the geometry and small textures the board is built from,
// in code (art bible: every model and effect is ours, made in code). Noise is
// seeded per shape, so the scene looks the same on every load; none of it is
// game state.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** A small seeded random for looks only (mulberry32). */
export function looksRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A box with rounded edges: stone blocks that catch light on their corners. */
export function roundedBox(w, h, d, r, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position;
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.copy(v).clamp(inner.clone().negate(), inner);
    v.sub(c);
    if (v.lengthSq() > 0) v.setLength(r);
    v.add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A lumpy rock that sits on the floor, about `size` across. */
export function rock(size, seed, detail = 2, flat = 0.78) {
  const g = new THREE.IcosahedronGeometry(size / 2, detail);
  const rnd = looksRandom(seed);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  // Displace each distinct position once, so shared corners stay closed.
  const moved = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    let k = moved.get(key);
    if (k === undefined) {
      k = 0.86 + rnd() * 0.26;
      moved.set(key, k);
    }
    v.multiplyScalar(k);
    v.y *= flat;
    if (v.y < -size * 0.3) v.y = -size * 0.3;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.translate(0, size * 0.3, 0);
  g.computeVertexNormals();
  return g;
}

/** A store barrel: bulging staves and two iron hoops, as separate geometries. */
export function barrel(height, radius) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const bulge = Math.sin(t * Math.PI) * radius * 0.16;
    pts.push(new THREE.Vector2(radius * 0.86 + bulge, t * height));
  }
  pts.unshift(new THREE.Vector2(0, 0));
  pts.push(new THREE.Vector2(0, height));
  const body = new THREE.LatheGeometry(pts, 14);
  const hoops = mergeGeometries(
    [0.16, 0.84, 0.985].map((t) => {
      const r = radius * 0.86 + Math.sin(t * Math.PI) * radius * 0.16 + 0.012;
      const h = new THREE.TorusGeometry(r, 0.022, 5, 20);
      h.rotateX(Math.PI / 2);
      h.translate(0, t * height, 0);
      return h;
    }),
  );
  // A lid set just below the rim, so from the three-quarter view a barrel
  // reads as a barrel and not as a flat disc.
  const lid = new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 0.02, 14);
  lid.translate(0, height - 0.025, 0);
  return { body, hoops, lid };
}

/** The red-band knock charge: three paper sticks, two red bands, a fuse. */
export function knockCharge() {
  const sticks = [];
  const offsets = [[-0.075, 0], [0.075, 0], [0, 0.11]]; // [z, y]: two below, one on top
  for (const [x, y] of offsets) {
    const s = new THREE.CylinderGeometry(0.07, 0.07, 0.46, 10);
    s.rotateZ(Math.PI / 2);
    s.translate(0, 0.08 + y, x);
    sticks.push(s);
  }
  const paper = mergeGeometries(sticks);
  const bands = mergeGeometries(
    [-0.12, 0.12].map((x) => {
      const b = new THREE.CylinderGeometry(0.165, 0.165, 0.05, 14, 1, true);
      b.rotateZ(Math.PI / 2);
      b.scale(1, 0.85, 1);
      b.translate(x, 0.12, 0);
      return b;
    }),
  );
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.2, 0.2, 0),
    new THREE.Vector3(0.3, 0.3, 0.02),
    new THREE.Vector3(0.33, 0.42, -0.03),
  ]);
  const fuse = new THREE.TubeGeometry(curve, 8, 0.018, 5, false);
  return { paper, bands, fuse, sparkAt: new THREE.Vector3(0.33, 0.43, -0.03) };
}

/** Powder satchel, powder horn and iron-toe boots: three shapes that read apart. */
export function kitShapes() {
  // Three kit, three silhouettes (art bible "Kit"): a boxy bag, a curved
  // horn, a tall pair of boots. Each has a leather part and a metal part,
  // so the metal catches the key light and the shape reads from above.
  const Y = new THREE.Vector3(0, 1, 0);

  // Powder satchel: leather bag, a rounded flap, a strap arching over the
  // top, and a brass buckle on the flap.
  const bag = roundedBox(0.4, 0.3, 0.21, 0.07, 2);
  const flap = roundedBox(0.42, 0.09, 0.23, 0.04, 2);
  flap.translate(0, 0.14, 0.005);
  const flapFront = roundedBox(0.42, 0.17, 0.04, 0.018, 1);
  flapFront.translate(0, 0.075, 0.105);
  const strap = new THREE.TorusGeometry(0.2, 0.024, 5, 18, Math.PI);
  strap.translate(0, 0.13, -0.02);
  const satchel = mergeGeometries([bag, flap, flapFront, strap]);
  const buckle = roundedBox(0.1, 0.075, 0.03, 0.012, 1);
  buckle.translate(0, 0.03, 0.13);
  const studL = new THREE.SphereGeometry(0.018, 6, 4);
  studL.translate(-0.15, 0.12, 0.13);
  const studR = studL.clone().translate(0.3, 0, 0);
  const satchelTrim = mergeGeometries([buckle, studL, studR]);

  // Powder horn: a curved, tapering horn with a brass cap at the wide end,
  // a brass band at the middle and a brass spout at the tip.
  const hornCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, -0.05, 0),
    new THREE.Vector3(-0.07, 0.08, 0),
    new THREE.Vector3(0.12, 0.1, 0),
    new THREE.Vector3(0.25, -0.02, 0),
  ]);
  const horn = new THREE.TubeGeometry(hornCurve, 18, 0.09, 10, false);
  const hp = horn.attributes.position;
  const v = new THREE.Vector3();
  const pt = new THREE.Vector3();
  for (let i = 0; i < hp.count; i++) {
    const t = Math.floor(i / 11) / 18;
    v.fromBufferAttribute(hp, i);
    hornCurve.getPoint(t, pt);
    v.sub(pt).multiplyScalar(1 - t * 0.78).add(pt);
    hp.setXYZ(i, v.x, v.y, v.z);
  }
  horn.computeVertexNormals();
  const band = (t, radius, length) => {
    const g = new THREE.CylinderGeometry(radius, radius, length, 12);
    const q = new THREE.Quaternion().setFromUnitVectors(Y, hornCurve.getTangent(t));
    g.applyQuaternion(q);
    const at = hornCurve.getPoint(t);
    g.translate(at.x, at.y, at.z);
    return g;
  };
  const hornTrim = mergeGeometries([band(0.0, 0.098, 0.06), band(0.5, 0.068, 0.035), band(0.97, 0.03, 0.05)]);

  // Iron-toe boots: two tall leather boots with turned-down cuffs and
  // riveted iron toe caps.
  const bootOne = (x) => {
    const shaft = roundedBox(0.13, 0.22, 0.14, 0.045, 2);
    shaft.translate(x, 0.13, -0.035);
    const cuff = roundedBox(0.15, 0.05, 0.16, 0.02, 1);
    cuff.translate(x, 0.235, -0.035);
    const foot = roundedBox(0.14, 0.09, 0.25, 0.045, 2);
    foot.translate(x, 0.045, 0.035);
    return mergeGeometries([shaft, cuff, foot]);
  };
  const toeOne = (x) => {
    const cap = roundedBox(0.15, 0.075, 0.085, 0.03, 2);
    cap.translate(x, 0.05, 0.135);
    const rivet = new THREE.SphereGeometry(0.014, 6, 4);
    rivet.translate(x, 0.09, 0.15);
    return mergeGeometries([cap, rivet]);
  };
  const boots = mergeGeometries([bootOne(-0.085), bootOne(0.085)]);
  const bootsTrim = mergeGeometries([toeOne(-0.085), toeOne(0.085)]);
  return { satchel, horn, boots, satchelTrim, hornTrim, bootsTrim };
}

/** A soft upright column of light, brightest at the floor (kit beacons). */
export function beamTexture(w = 32, h = 64) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.abs((x + 0.5) / w - 0.5) * 2;
      const up = (y + 0.5) / h;
      const a = Math.pow(1 - dx, 2) * Math.pow(1 - up, 1.6);
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.needsUpdate = true;
  return t;
}

/** A soft round glow, white in the middle and clear at the edge (for additive sprites). */
export function glowTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const r = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const a = Math.pow(1 - r, 2.2);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.needsUpdate = true;
  return t;
}

/** A flame tongue: bright at the base, licking up and fading (for crossed quads). */
export function flameTexture(w = 32, h = 64) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w - 0.5;
      const v = (y + 0.5) / h; // 0 bottom
      const width = 0.5 * (1 - v) ** 0.7;
      const edge = Math.max(0, 1 - Math.abs(u) / Math.max(width, 1e-3));
      const a = Math.min(1, edge ** 1.5 * (1 - v ** 1.6) * 1.4);
      const i = (y * w + x) * 4;
      data[i] = 255;
      data[i + 1] = Math.round(255 * (0.55 + 0.45 * (1 - v)));
      data[i + 2] = Math.round(255 * 0.55 * (1 - v) ** 2);
      data[i + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.needsUpdate = true;
  return t;
}

/**
 * A tileable greyscale surface, made in code: carved stone, timber staves or
 * rough rock. It multiplies the theme colour (map) and gives the light a
 * surface to catch (bump), so no block in the mine reads as flat plastic.
 * @param {"stone"|"wood"|"rock"|"paper"} kind
 */
export function surfaceTexture(kind, seed = 1, size = 128) {
  const rnd = looksRandom(seed);
  // Value noise on a few lattices, wrapped so the texture tiles.
  const lattice = (n) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    return (u, v) => {
      const x = u * n;
      const y = v * n;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const at = (a, b) => g[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return top + (bot - top) * sy;
    };
  };
  const octaves = [lattice(4), lattice(8), lattice(16), lattice(32)];
  const fbm = (u, v) => octaves[0](u, v) * 0.45 + octaves[1](u, v) * 0.27 + octaves[2](u, v) * 0.17 + octaves[3](u, v) * 0.11;
  const crack = lattice(6);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u, v);
      let k;
      if (kind === "wood") {
        // Staves: fourteen to the turn (matches the barrel lathe), grain
        // streaks along them and a dark seam between.
        const stave = (u * 14) % 1;
        const seam = Math.min(stave, 1 - stave) < 0.05 ? 0.55 : 1;
        const grain = 0.86 + 0.14 * Math.sin((v * 34 + octaves[1](u * 3, v) * 9) * Math.PI);
        k = (0.78 + n * 0.32) * grain * seam;
      } else if (kind === "paper") {
        k = 0.9 + n * 0.12 + (octaves[3](u * 4, v) - 0.5) * 0.06;
      } else {
        // Stone and rock: mottled, with fine dark cracks where the crack
        // field crosses a narrow band.
        const c = Math.abs(crack(u, v) - 0.5);
        const fissure = c < 0.018 ? 0.62 + c * 12 : 1;
        const pits = octaves[3](u * 2, v * 2) > 0.86 ? 0.8 : 1;
        k = (kind === "rock" ? 0.7 + n * 0.45 : 0.76 + n * 0.36) * fissure * pits;
      }
      const b = Math.max(0, Math.min(255, Math.round(k * 235)));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
