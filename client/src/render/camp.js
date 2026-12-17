// camp.js is the hub: the Knockers' camp on a ledge above today's seam. The
// title opens close on it, with the gnome you picked at the front holding a
// lantern and three of the crew at work behind (tending a lamp, carrying
// ore, sharpening a pick). On "Go down" the camera makes one continuous move
// off the ledge and down onto the board (fly() below). Looks only: nothing
// here is on the board, so nothing here can touch the rules.
//
// Phone budget (docs/story-plan.md 2): no shadow casters (blob shadows on
// the ground instead), one point light, instanced props, four skinned
// gnomes that share the board's cached models.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { loadModel } from "./gnomes.js";
import { MOODS } from "./cast.js";
import { boneTurns, WALK } from "./character.js";
import { glowTexture, looksRandom, rock, roundedBox } from "./shapes.js";

const FACE_KEYS = ["angry", "worried", "raised", "low", "smile", "laugh", "frown", "grimace", "oh", "smirk"];
const BONES = ["spine", "head", "arm_up.L", "arm_up.R", "foot.L", "foot.R"];

/** Who works the camp, by job, when they are not the one you picked. */
export const JOBS = Object.freeze([
  { job: "lamp", wants: ["pip", "wren", "nell"] },
  { job: "ore", wants: ["flint", "grum", "tumble"] },
  { job: "pick", wants: ["ash", "hazel", "bramble"] },
]);

/** The three workers for a hero: each job's first choice that is not the hero
 * and not already working. */
export function crewFor(heroId) {
  const used = new Set([heroId]);
  return JOBS.map(({ job, wants }) => {
    const id = wants.find((w) => !used.has(w)) ?? wants[wants.length - 1];
    used.add(id);
    return { job, id };
  });
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const LAMP = 13; // the camp lamp's strength: warm and bright, like the concept art
const M = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function instanced(geo, mat, items) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  mesh.count = items.length;
  items.forEach(([m, c], i) => {
    mesh.setMatrixAt(i, m);
    if (c) mesh.setColorAt(i, c);
  });
  mesh.receiveShadow = true;
  return mesh;
}

/** One gnome at the camp: a skinned clone, its bones, its face, its prop. */
class Worker {
  constructor(job, gnomeOfTile) {
    this.job = job;
    this.id = null;
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.model = null;
    this.bones = {};
    this.face = [];
    this.size = gnomeOfTile;
    this.height = 1;
    this.token = 0;
  }

  async use(id, base) {
    if (id === this.id) return;
    this.id = id;
    const token = ++this.token;
    const src = await loadModel(base, id);
    if (!src || token !== this.token) return;
    const m = cloneSkinned(src);
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const k = Math.min(this.size / Math.max(size.x, size.z), 1.0 / size.y);
    m.scale.setScalar(k);
    m.position.y = -box.min.y * k;
    this.height = size.y * k;
    const face = [];
    m.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.frustumCulled = false; // skinned bounds lag the pose
        if (o.morphTargetDictionary && o.morphTargetInfluences) face.push(o);
      }
    });
    const bones = {};
    for (const n of BONES) {
      const b = m.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
      if (b) bones[n] = { b, rest: b.quaternion.clone() };
    }
    if (this.model) {
      this.body.remove(this.model);
      this.model.traverse((o) => o.skeleton?.dispose?.());
    }
    this.model = m;
    this.bones = bones;
    this.face = face;
    this.body.add(m);
  }

  pose(turns, mood) {
    for (const name in this.bones) {
      const b = this.bones[name];
      const [x, z] = turns[name] ?? [0, 0];
      b.b.quaternion.copy(b.rest).multiply(_q.setFromEuler(_e.set(x, 0, z)));
    }
    const want = MOODS[mood] ?? MOODS.calm;
    for (const mesh of this.face) {
      const dict = mesh.morphTargetDictionary;
      for (const k of FACE_KEYS) {
        const idx = dict[k];
        if (idx !== undefined) mesh.morphTargetInfluences[idx] = want[k] ?? 0;
      }
    }
  }

  dispose() {
    this.token++;
    this.model?.traverse((o) => o.skeleton?.dispose?.());
  }
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Smooth shading for rocks seen up close. */
function smooth(g) {
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return m;
}

export class Camp {
  /**
   * @param {import("./scene.js").Stage} stage
   * @param {object} L rules layout
   * @param {URL} modelBase folder holding <id>.glb
   */
  constructor(stage, L, modelBase) {
    this.stage = stage;
    this.L = L;
    this.base = modelBase;
    this.group = new THREE.Group();
    // The ledge sits above and behind the back terrace: in play it is off the
    // top of the frame, so the board stays the only thing on screen.
    this.origin = new THREE.Vector3(0, 4.2, -L.H / 2 - 10);
    this.group.position.copy(this.origin);
    this.group.visible = false;
    stage.scene.add(this.group);
    this.geos = [];
    this.mats = [];
    this.glow = glowTexture();
    this.flicker = [];
    this.build(stage.tokens.size.gnomeOfTile);
    this.flight = null;
    this.camPose = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  }

  geo(g) {
    this.geos.push(g);
    return g;
  }

  mat(m) {
    this.mats.push(m);
    return m;
  }

  build(gnomeOfTile) {
    const g = this.group;
    const rnd = looksRandom(0xca3b);
    const stoneM = this.mat(new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.93 }));
    const timberM = this.mat(new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.82 }));
    const ironM = this.mat(new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.5, metalness: 0.65 }));
    const flameCol = new THREE.Color("#FFC870");
    const flameM = this.mat(new THREE.MeshBasicMaterial({ color: flameCol, toneMapped: false }));
    const haloM = this.mat(new THREE.MeshBasicMaterial({ map: this.glow, color: flameCol, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const shadowM = this.mat(new THREE.MeshBasicMaterial({ map: this.glow, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    this.haloM = haloM;

    // The ledge: packed earth with worn cobbles, some long gone.
    const flags = [];
    const shade = () => new THREE.Color().setHSL(0.065 + rnd() * 0.025, 0.28, 0.24 + rnd() * 0.1); // warm worn stone, like the concept's floor
    for (let x = -4.5; x <= 6.5; x += 0.5) {
      for (let z = -2.2; z <= 3.6; z += 0.5) {
        if (rnd() < 0.06) continue;
        const w = 0.33 + rnd() * 0.05; // rock(1) is 1 across: these are ~0.66, packed tight on a 0.5 grid
        const d = 0.32 + rnd() * 0.05;
        const ox = (Math.round(z * 2) % 2) * 0.25; // running bond
        flags.push([M(x + ox + (rnd() - 0.5) * 0.06, 0.0, z + (rnd() - 0.5) * 0.06, w, 0.16 + rnd() * 0.08, d, rnd() * 6), shade()]);
      }
    }
    g.add(instanced(this.geo(smooth(rock(1, 0xc0, 2, 0.16))), stoneM, flags));
    const earthM = this.mat(new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 1 })); // close to the stones: the gaps read as packed earth, not holes
    const shelfMesh = new THREE.Mesh(this.geo(roundedBox(11.8, 4.4, 6.8, 0.3, 2)), earthM);
    shelfMesh.position.set(1, -2.25, 0.6);
    g.add(shelfMesh);
    // The cliff below the ledge's lip: big rounded rocks down to the terrace,
    // so the move down passes a rock face, not a box.
    const cliff = [];
    for (let i = 0; i < 16; i++) {
      const x = -4.8 + i * 0.8 + (rnd() - 0.5) * 0.3;
      for (const [y, z, k] of [[-0.95, 3.95, 1.1], [-2.3, 4.1, 1.6], [-3.8, 4.3, 1.9]]) {
        const sz = k * (0.8 + rnd() * 0.5);
        cliff.push([M(x, y + (rnd() - 0.5) * 0.4, z + (rnd() - 0.5) * 0.3, sz, sz * (0.8 + rnd() * 0.4), sz * 0.8, rnd() * 6), new THREE.Color().setHSL(0.07, 0.1, 0.1 + rnd() * 0.06)]);
      }
    }
    // The ledge's two ends: rocks banked up and down each side, so from the
    // air the camp reads as a shelf of the mountain, not a box (seen in the
    // move's screenshots, 17 Dec).
    for (const [ex, dir] of [[-5.05, -1], [7.0, 1]]) {
      for (let z = -2.6; z <= 4.2; z += 0.75) {
        for (const [y, k, out] of [[0.15, 0.9, 0], [-1.2, 1.3, 0.35], [-2.8, 1.7, 0.7]]) {
          const sz = k * (0.8 + rnd() * 0.45);
          cliff.push([M(ex + dir * (out + rnd() * 0.25), y + (rnd() - 0.5) * 0.35, z + (rnd() - 0.5) * 0.3, sz * 0.85, sz * (0.75 + rnd() * 0.4), sz, rnd() * 6), new THREE.Color().setHSL(0.07, 0.11, 0.11 + rnd() * 0.07)]);
        }
      }
    }

    // The back: a rock wall and the timbered mouth of the old workings.
    const rocks = [];
    const MX = -1.9; // the mouth of the old workings, x
    for (let i = 0; i < 20; i++) {
      const x = -4.8 + i * 0.6 + (rnd() - 0.5) * 0.3;
      if (Math.abs(x - MX) < 0.95) continue; // the mouth
      const s = 1.2 + rnd() * 1.1;
      rocks.push([M(x, s * 0.35, -2.6 - rnd() * 0.5, s, s * (1.3 + rnd() * 0.6), s, rnd() * 6), new THREE.Color().setHSL(0.06 + rnd() * 0.03, 0.12, 0.12 + rnd() * 0.06)]);
    }
    // A taller row behind, up into the dark, so no open sky shows.
    for (let i = 0; i < 9; i++) {
      const x = -5.5 + i * 1.5 + (rnd() - 0.5) * 0.5;
      const s = 2.6 + rnd() * 1.4;
      rocks.push([M(x, 1.6 + rnd() * 1.2, -4.4 - rnd() * 0.6, s, s * 1.6, s, rnd() * 6), new THREE.Color().setHSL(0.06, 0.1, 0.07 + rnd() * 0.04)]);
    }
    rocks.push(...cliff);
    for (let i = 0; i < 6; i++) {
      const x = rnd() < 0.5 ? -3.6 - rnd() * 1.2 : 5.2 + rnd() * 1.2;
      const s = 0.4 + rnd() * 0.5;
      rocks.push([M(x, s * 0.2, -1.6 + rnd() * 3.2, s, s, s, rnd() * 6), new THREE.Color().setHSL(0.07, 0.1, 0.14 + rnd() * 0.06)]);
    }
    g.add(instanced(this.geo(smooth(rock(1, 0x51, 3, 0.9))), stoneM, rocks));
    const beams = [
      [M(MX - 0.85, 1.05, -2.45, 0.2, 2.1, 0.2)],
      [M(MX + 0.85, 1.05, -2.45, 0.2, 2.1, 0.2)],
      [M(MX, 2.15, -2.45, 2.1, 0.22, 0.26)],
    ];
    g.add(instanced(this.geo(roundedBox(1, 1, 1, 0.04, 1)), timberM, beams));
    const dark = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(1.5, 2.05)), this.mat(new THREE.MeshBasicMaterial({ color: 0x0b0807 })));
    dark.position.set(MX, 1.02, -2.56);
    g.add(dark);
    // Ember light breathing from inside the mouth: the seam below.
    const deep = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(1.6, 1.2)), this.mat(new THREE.MeshBasicMaterial({ map: this.glow, color: 0xff7a30, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    deep.position.set(MX, 0.35, -2.5);
    this.deep = deep;
    g.add(deep);

    // Lamp post: the lamp-tender's job.
    const lampAt = new THREE.Vector3(0.53, 0, -1.1);
    const post = new THREE.Mesh(this.geo(roundedBox(0.1, 1.35, 0.1, 0.02, 1)), timberM);
    post.position.set(lampAt.x, 0.675, lampAt.z);
    const arm = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.5, 0.06, 0.06)), timberM);
    arm.position.set(lampAt.x + 0.22, 1.3, lampAt.z);
    const cage = new THREE.Mesh(this.geo(mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.11, 0.05, 8).translate(0, -0.12, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.12, 0.11, 8).translate(0, 0.14, 0).toNonIndexed(),
      ...[0, 1, 2, 3].map((k) => new THREE.CylinderGeometry(0.008, 0.008, 0.24, 4).translate(0.09, 0, 0).rotateY((k * Math.PI) / 2 + Math.PI / 4).toNonIndexed()),
    ])), ironM);
    cage.position.set(lampAt.x + 0.42, 1.12, lampAt.z);
    const flame = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.05, 10, 8).scale(1, 1.5, 1)), flameM);
    flame.position.copy(cage.position);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: flameCol, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.mats.push(halo.material);
    halo.scale.setScalar(1.1);
    halo.position.copy(cage.position);
    this.lampFlame = flame;
    this.lampHalo = halo;
    g.add(post, arm, cage, flame, halo);
    this.lampAt = cage.position.clone();

    // Warm pools on the ground under the lamp and your lantern.
    const poolM = this.mat(new THREE.MeshBasicMaterial({ map: this.glow, color: 0xffb860, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const poolGeo = this.geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    for (const [x, z, r] of [[lampAt.x + 0.45, lampAt.z + 0.3, 3.2], [1.75, 1.45, 1.6]]) {
      const pool = new THREE.Mesh(poolGeo, poolM);
      pool.position.set(x, 0.02, z);
      pool.scale.setScalar(r);
      pool.renderOrder = 1;
      g.add(pool);
    }

    // A string of little lanterns across the camp: from the mouth's lintel
    // to the lamp post to a pole by the tally board.
    const MXr = -1.9 + 0.9;
    const pole = new THREE.Mesh(this.geo(roundedBox(0.09, 2.0, 0.09, 0.02, 1)), timberM);
    pole.position.set(5.0, 1.0, -0.7);
    g.add(pole);
    const hangs = [
      [new THREE.Vector3(MXr, 2.15, -2.4), new THREE.Vector3(lampAt.x, 1.42, lampAt.z)],
      [new THREE.Vector3(lampAt.x, 1.42, lampAt.z), new THREE.Vector3(5.0, 1.95, -0.7)],
    ];
    const wires = [];
    const bulbs = [];
    const bulbPts = [];
    const bulbCols = [];
    const warm = [new THREE.Color("#FFC870"), new THREE.Color("#FF9A52"), new THREE.Color("#FFE2A0"), new THREE.Color("#FF7A6A")];
    let n = 0;
    for (const [a, b] of hangs) {
      const sag = 0.45;
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        pts.push(p);
      }
      wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.008, 4, false));
      const count = Math.round(a.distanceTo(b) / 0.32);
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * sag + 0.05;
        const c = warm[n++ % warm.length];
        bulbs.push([M(p.x, p.y, p.z, 1, 1.3, 1), c]);
        bulbPts.push(p.x, p.y, p.z);
        bulbCols.push(c.r, c.g, c.b);
      }
    }
    g.add(new THREE.Mesh(this.geo(mergeGeometries(wires)), ironM));
    const bulbMesh = instanced(this.geo(new THREE.SphereGeometry(0.03, 8, 6)), this.mat(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })), bulbs);
    g.add(bulbMesh);
    const glowPts = new THREE.BufferGeometry();
    glowPts.setAttribute("position", new THREE.Float32BufferAttribute(bulbPts, 3));
    glowPts.setAttribute("color", new THREE.Float32BufferAttribute(bulbCols, 3));
    this.bulbGlowM = this.mat(new THREE.PointsMaterial({ map: this.glow, size: 0.34, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const bulbGlow = new THREE.Points(this.geo(glowPts), this.bulbGlowM);
    bulbGlow.renderOrder = 3;
    g.add(bulbGlow);

    // Moss at the feet of the rocks and along the cliff lip.
    const moss = [];
    for (let i = 0; i < 26; i++) {
      const edge = rnd() < 0.5;
      const x = -4.4 + rnd() * 10.4;
      const z = edge ? 3.3 + rnd() * 0.3 : -2.1 - rnd() * 0.4;
      const sz = 0.25 + rnd() * 0.35;
      moss.push([M(x, 0.02, z, sz, sz * 0.35, sz, rnd() * 6), new THREE.Color().setHSL(0.24 + rnd() * 0.06, 0.5, 0.1 + rnd() * 0.06)]);
    }
    g.add(instanced(this.geo(smooth(rock(1, 0x3c, 2, 0.7))), this.mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 })), moss));

    // The one light: warm, from the lamp, over the whole camp.
    this.light = new THREE.PointLight(0xffc27a, LAMP, 9, 1.4);
    this.light.position.set(lampAt.x + 0.6, 1.6, lampAt.z + 0.8);
    g.add(this.light);
    // A cool rim from the open sky behind the mouth, so silhouettes read.
    this.rim = new THREE.DirectionalLight(0x9fb4ff, 0.0);

    // Ore pile, cart and rails: the ore-carrier's job.
    const cartAt = new THREE.Vector3(3.5, 0, -0.4);
    const pileAt = new THREE.Vector3(2.3, 0, -1.6);
    const ore = [];
    for (let i = 0; i < 11; i++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * 0.42;
      const s = 0.22 + rnd() * 0.2;
      ore.push([M(pileAt.x + Math.cos(a) * r, s * 0.3 + (0.42 - r) * 0.35, pileAt.z + Math.sin(a) * r, s, s, s, rnd() * 6), new THREE.Color().setHSL(0.06, 0.25, 0.25 + rnd() * 0.08)]);
    }
    g.add(instanced(this.geo(rock(1, 0x0e, 1, 0.8)), stoneM, ore));
    const emberM = this.mat(new THREE.MeshStandardMaterial({ color: 0x5a2410, emissive: 0xff6a20, emissiveIntensity: 1.6, roughness: 0.6 }));
    this.emberM = emberM;
    const embers = [];
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2;
      const r = rnd() * 0.35;
      embers.push([M(pileAt.x + Math.cos(a) * r, 0.18 + (0.4 - r) * 0.4, pileAt.z + Math.sin(a) * r, 0.1, 0.1, 0.1, rnd() * 6)]);
    }
    // ...and a few glowing in the cart.
    for (let i = 0; i < 4; i++) embers.push([M(cartAt.x - 0.25 + i * 0.16, 0.74, cartAt.z + (rnd() - 0.5) * 0.25, 0.11, 0.11, 0.11, rnd() * 6)]);
    g.add(instanced(this.geo(new THREE.OctahedronGeometry(0.5, 0)), emberM, embers));
    const tub = this.geo(new THREE.CylinderGeometry(0.5, 0.38, 0.42, 4, 1).rotateY(Math.PI / 4).scale(1.25, 1, 0.85).translate(0, 0.5, 0));
    const cart = new THREE.Mesh(tub, timberM);
    cart.position.copy(cartAt);
    cart.rotation.y = -0.35;
    const wheels = [];
    for (const x of [-0.36, 0.36]) for (const z of [-0.27, 0.27]) wheels.push([new THREE.Matrix4().makeRotationY(-0.35).premultiply(new THREE.Matrix4().makeTranslation(cartAt.x, 0, cartAt.z)).multiply(M(x, 0.13, z, 1, 1, 1, 0, Math.PI / 2))]);
    g.add(cart, instanced(this.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12)), ironM, wheels));
    const rails = [];
    for (const dz of [-0.27, 0.27]) rails.push([M(cartAt.x + 0.65, 0.015, cartAt.z + dz + 0.2, 2.6, 1, 1, -0.35)]);
    for (let i = 0; i < 6; i++) rails.push([M(cartAt.x - 0.45 + i * 0.42, 0.01, cartAt.z + 0.15 + i * 0.15, 0.12, 1, 0.8, -0.35)]);
    g.add(instanced(this.geo(new THREE.BoxGeometry(1, 0.03, 0.05)), ironM, rails));
    this.cartAt = cartAt;
    this.pileAt = pileAt;

    // Grindstone on a frame: the pick-sharpener's job.
    const stoneAt = new THREE.Vector3(3.35, 0, 1.15);
    const legs = [];
    for (const dx of [-0.22, 0.22]) for (const dz of [-0.2, 0.2]) legs.push([M(stoneAt.x + dx, 0.25, stoneAt.z + dz, 0.07, 0.5, 0.07, 0, dz * 0.6)]);
    legs.push([M(stoneAt.x, 0.5, stoneAt.z, 0.56, 0.06, 0.5)]);
    g.add(instanced(this.geo(new THREE.BoxGeometry(1, 1, 1)), timberM, legs));
    const wheel = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 20).rotateZ(Math.PI / 2)), this.mat(new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 0.9 })));
    wheel.position.set(stoneAt.x, 0.76, stoneAt.z);
    this.wheel = wheel;
    g.add(wheel);
    // Sparks where the pick meets the stone.
    const sparkM = this.mat(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false, transparent: true }));
    this.sparks = [];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.012, 0.012, 0.07)), sparkM);
      s.visible = false;
      this.sparks.push({ mesh: s, t: rnd(), dir: new THREE.Vector3() });
      g.add(s);
    }
    this.sparkM = sparkM;
    this.stoneAt = stoneAt;

    // Barrels, crates and mushrooms at the edges, for life.
    const crates = [
      [M(-0.5, 0.3, -1.7, 0.6, 0.6, 0.6, 0.3)],
      [M(-0.45, 0.82, -1.65, 0.44, 0.44, 0.44, -0.2)],
      [M(5.2, 0.28, -1.2, 0.56, 0.56, 0.56, 0.6)],
    ];
    g.add(instanced(this.geo(roundedBox(1, 1, 1, 0.05, 1)), timberM, crates));
    const capM = this.mat(new THREE.MeshStandardMaterial({ color: 0xc8553d, roughness: 0.7 }));
    const stemM = this.mat(new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.85 }));
    const shrooms = [[-3.3, 0.4, 0.6], [-2.6, 0.6, 1.9], [4.4, 0.5, 1.6], [3.9, 0.4, 2.3], [-0.95, 0.35, -1.3], [1.45, 0.45, -2.0], [-0.2, 0.32, 1.9]];
    const stems = [];
    const caps = [];
    for (const [x, s, z] of shrooms) {
      stems.push([M(x, 0, z, s * 2.2)]);
      caps.push([M(x, 0, z, s * 2.2), new THREE.Color().setHSL(0.02 + rnd() * 0.05, 0.6, 0.45 + rnd() * 0.1)]);
    }
    g.add(instanced(this.geo(new THREE.CylinderGeometry(0.05, 0.07, 0.26, 8).translate(0, 0.13, 0)), stemM, stems));
    g.add(instanced(this.geo(new THREE.SphereGeometry(0.17, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1).translate(0, 0.25, 0)), capM, caps));

    // The tally board: chalk marks for the runs the tally-keepers replayed.
    const board = new THREE.Mesh(this.geo(roundedBox(0.9, 0.62, 0.05, 0.02, 1)), this.mat(new THREE.MeshStandardMaterial({ color: 0x23201d, roughness: 0.95 })));
    board.position.set(4.35, 0.95, -1.35);
    board.rotation.y = -0.55;
    const chalk = [];
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5; k++) {
        const x = -0.3 + Math.floor(k / 5) * 0.3 + (k % 5) * 0.06;
        chalk.push([M(k === 4 ? x - 0.12 : x, 0.17 - row * 0.17, 0.03, k === 4 ? 1.6 : 1, 1, 1, 0, 0, k === 4 ? 1.1 : (rnd() - 0.5) * 0.15)]);
      }
    }
    const chalkMesh = instanced(this.geo(new THREE.BoxGeometry(0.012, 0.12, 0.004)), this.mat(new THREE.MeshBasicMaterial({ color: 0xe8e2d6 })), chalk);
    board.add(chalkMesh);
    const boardLegs = [[M(4.35 - 0.3, 0.45, -1.35 + 0.17, 0.05, 0.9, 0.05)], [M(4.35 + 0.3, 0.45, -1.35 - 0.2, 0.05, 0.9, 0.05)]];
    g.add(board, instanced(this.geo(new THREE.BoxGeometry(1, 1, 1)), timberM, boardLegs));

    // The four gnomes: you at the front, the crew at work.
    this.hero = new Worker("hero", gnomeOfTile);
    this.hero.root.position.set(1.55, 0, 1.35);
    this.workers = { hero: this.hero };
    for (const { job } of JOBS) this.workers[job] = new Worker(job, gnomeOfTile);
    this.workers.lamp.root.position.set(lampAt.x + 0.74, 0, lampAt.z - 0.38);
    this.workers.lamp.root.rotation.y = -0.75; // behind the lamp, facing it and us, so the face shows
    this.workers.pick.root.position.set(stoneAt.x - 0.52, 0, stoneAt.z + 0.1);
    this.workers.pick.root.rotation.y = Math.PI / 2 - 0.35;
    const shadows = [];
    for (const w of Object.values(this.workers)) {
      g.add(w.root);
      const s = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2)), shadowM);
      s.position.y = 0.012;
      s.renderOrder = 1;
      w.root.add(s);
      shadows.push(s);
    }
    // The hero's lantern, held out: the spark it will carry.
    const lan = new THREE.Group();
    const brass = this.mat(new THREE.MeshStandardMaterial({ color: 0xb8913f, metalness: 0.8, roughness: 0.35 }));
    lan.add(new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 8, 1, true)), brass));
    const lanCap = new THREE.Mesh(this.geo(new THREE.ConeGeometry(0.07, 0.05, 8)), brass);
    lanCap.position.y = 0.085;
    const lanFlame = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.04, 10, 8)), flameM);
    const lanHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: flameCol, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.mats.push(lanHalo.material);
    lanHalo.scale.setScalar(0.45);
    lan.add(lanCap, lanFlame, lanHalo);
    lan.position.set(0.28, 0.38, 0.08);
    this.hero.body.add(lan);
    this.heroLantern = lan;
    this.heroFlame = lanFlame;
    // The ore carrier's load.
    const load = new THREE.Mesh(this.geo(rock(0.26, 0x77, 1, 0.85)), emberM);
    load.position.set(0, 0.42, 0.2);
    this.workers.ore.body.add(load);
    this.load = load;
    // The sharpener's pick.
    const pick = new THREE.Group();
    const haft = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.018, 0.022, 0.5, 6)), timberM);
    haft.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.34, 0.04, 0.04).translate(0, 0, 0)), ironM);
    head.position.z = 0.24;
    pick.add(haft, head);
    pick.position.set(0, 0.42, 0.28);
    this.workers.pick.body.add(pick);
    this.pick = pick;
  }

  /** Who stands at the front (your Knocker) and who works behind. */
  setHero(id) {
    this.heroId = id;
    return Promise.all([this.hero.use(id, this.base), ...crewFor(id).map(({ job, id: w }) => this.workers[job].use(w, this.base))]);
  }

  show(on) {
    this.group.visible = on;
    this.light.visible = on; // a hidden light still counts; intensity 0 keeps the shader
    this.light.intensity = on ? LAMP : 0;
  }

  get shown() {
    return this.group.visible;
  }

  /**
   * Where the hub camera sits for this screen shape: close and a little
   * above the gnomes on a wide screen, further back on a tall one so the
   * whole crew fits between the panels.
   * @param {number} aspect width / height
   */
  pose(aspect) {
    const o = this.origin;
    const p = this.camPose;
    if (aspect >= 1.2) {
      // Wide: you stand between the menu on the left and the Keepers wall
      // on the right; the mouth of the workings sits dark behind the menu.
      p.look.set(o.x + 1.05, o.y + 0.52, o.z + 0.1);
      p.pos.set(o.x + 1.05, o.y + 1.7, o.z + 7.6);
    } else if (aspect >= 0.8) {
      p.look.set(o.x + 1.3, o.y + 0.7, o.z + 0.1);
      p.pos.set(o.x + 1.3, o.y + 1.8, o.z + 8.2);
    } else {
      // Phone, upright: your Knocker stands in the clear band between the
      // name and their words (feet near 44% of the height), the lamp above.
      p.look.set(o.x + 1.5, o.y - 0.75, o.z);
      p.pos.set(o.x + 1.5, o.y + 2.4, o.z + 11);
    }
    return p;
  }

  /**
   * Starts the one camera move from the camp down onto the board.
   * @param {number} seconds 2.2 the first time, 1.2 after; 0 cuts
   * @param {() => void} done called once, when the camera lands
   */
  fly(seconds, done) {
    const st = this.stage;
    const from = this.pose(st.camera.aspect);
    this.flight = {
      t: 0,
      seconds: Math.max(0.001, seconds),
      p0: from.pos.clone(),
      l0: from.look.clone(),
      done,
    };
    if (seconds <= 0) this.land();
  }

  /** Skips the rest of the move (a key or a tap). */
  skip() {
    if (this.flight) this.land();
  }

  land() {
    const f = this.flight;
    this.flight = null;
    this.stage.hold = null;
    this.show(false);
    f?.done?.();
  }

  /** The camera for this frame: the hub pose, or a point on the flight. */
  frame(dt) {
    const st = this.stage;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const k = ease(f.t);
      const p1 = st.camPos;
      const l1 = st.look;
      // A crane move: back and up off the ledge, then down onto the board.
      // Cubic Bezier with handles above both ends, so it never dips.
      _c1.copy(f.p0).add(_up.set(0, 2.2, 3.2));
      _c2.copy(p1).add(_up.set(0, 3.5, -4.5));
      const u = 1 - k;
      st.holdPos.set(0, 0, 0)
        .addScaledVector(f.p0, u * u * u)
        .addScaledVector(_c1, 3 * u * u * k)
        .addScaledVector(_c2, 3 * u * k * k)
        .addScaledVector(p1, k * k * k);
      // The eye leaves the gnomes a little later than the body does.
      const kl = ease(Math.min(1, Math.max(0, (f.t - 0.12) / 0.88)));
      st.holdLook.copy(f.l0).lerp(l1, kl);
      st.hold = true;
      if (f.t >= 1) this.land();
      return;
    }
    if (!this.shown) return;
    const p = this.pose(st.camera.aspect);
    st.holdPos.copy(p.pos);
    st.holdLook.copy(p.look);
    st.hold = true;
  }

  /** Animates the camp; call once a frame while it shows. */
  update(dt, now) {
    if (!this.shown) return;
    const fl = 1 + Math.sin(now * 11) * 0.05 + Math.sin(now * 23) * 0.03;
    this.lampFlame.scale.setScalar(fl);
    this.lampHalo.material.opacity = 0.75 + Math.sin(now * 7.1) * 0.08;
    this.light.intensity = LAMP * (0.94 + Math.sin(now * 9.3) * 0.04 + Math.sin(now * 4.1) * 0.03);
    this.heroFlame.scale.setScalar(1 + Math.sin(now * 19) * 0.08);
    this.deep.material.opacity = 0.42 + Math.sin(now * 0.9) * 0.12;
    this.emberM.emissiveIntensity = 1.3 + Math.sin(now * 2.3) * 0.35;
    this.bulbGlowM.opacity = 0.78 + Math.sin(now * 1.7) * 0.08;

    // You: a slow sway, lantern held out, a wave now and then.
    const h = this.hero;
    const wave = (now % 7) < 1.6 ? Math.sin(((now % 7) / 1.6) * Math.PI) : 0;
    h.body.rotation.y = Math.sin(now * 0.5) * 0.08;
    h.pose({
      head: [Math.sin(now * 0.8) * 0.04, Math.sin(now * 0.55) * 0.06],
      "arm_up.L": [0, 1.9 * wave + Math.sin(now * 12) * 0.25 * wave],
      "arm_up.R": [-0.5, 0],
      spine: [0, Math.sin(now * 0.7) * 0.03],
    }, wave > 0.2 ? "happy" : "calm");

    // Lamp-tender: reaching up to the lantern, polishing the glass.
    const lt = this.workers.lamp;
    const rub = Math.sin(now * 5);
    lt.pose({
      "arm_up.L": [-2.3 + rub * 0.12, 0.2],
      "arm_up.R": [-2.2 - rub * 0.12, -0.2],
      head: [-0.35, Math.sin(now * 0.6) * 0.1],
      spine: [-0.12, 0],
    }, "happy");
    lt.body.position.y = Math.max(0, Math.sin(now * 1.3)) * 0.04; // up on tiptoe

    // Ore carrier: from the pile to the cart and back, a chunk in hand.
    const oc = this.workers.ore;
    const cycle = 7.2;
    const c = (now % cycle) / cycle;
    const a = this.pileAt;
    const b = this.cartAt;
    let t;
    let walking = true;
    let toCart = true;
    if (c < 0.12) { t = 0; walking = false; }
    else if (c < 0.5) t = (c - 0.12) / 0.38;
    else if (c < 0.62) { t = 1; walking = false; toCart = false; }
    else { t = 1 - (c - 0.62) / 0.38; toCart = false; }
    const tt = ease(t);
    // Stand a little in front of the pile and to the near side of the cart.
    oc.root.position.set(a.x + 0.05 + (b.x - 0.7 - a.x - 0.05) * tt, 0, a.z + 0.55 + (b.z - a.z - 0.55) * tt);
    const yaw = Math.atan2(b.x - 0.7 - a.x, b.z - a.z - 0.55) + (toCart ? 0 : Math.PI);
    oc.root.rotation.y = walking ? yaw : toCart ? Math.atan2(a.x - oc.root.position.x, a.z - oc.root.position.z) : Math.PI / 2;
    this.load.visible = toCart ? c >= 0.08 : c < 0.56;
    const phase = now * 9;
    const legs = walking ? boneTurns(WALK, phase, now, 0, 2, { legs: 0.5, arms: 0 }) : {};
    const stoop = walking ? 0 : Math.sin(((c % 0.5) / 0.12) * Math.PI) * 0.35;
    oc.body.position.y = walking ? Math.abs(Math.sin(phase)) * 0.03 : 0;
    oc.pose({
      ...legs,
      "arm_up.L": [this.load.visible ? -1.0 : walking ? Math.sin(phase) * 0.4 : -0.6, 0.15],
      "arm_up.R": [this.load.visible ? -1.0 : walking ? -Math.sin(phase) * 0.4 : -0.6, -0.15],
      spine: [stoop, 0],
      head: [0.1 + stoop * 0.3, 0],
    }, walking ? "calm" : "happy");

    // Sharpener: the wheel spins, the pick goes to and fro, sparks fly.
    const pk = this.workers.pick;
    this.wheel.rotation.x -= dt * 9;
    const stroke = Math.sin(now * 3.2);
    pk.pose({
      "arm_up.L": [-1.15 + stroke * 0.16, 0.25],
      "arm_up.R": [-1.15 - stroke * 0.16, -0.25],
      spine: [0.28, 0],
      head: [0.3, Math.sin(now * 0.4) * 0.08],
    }, "smirk");
    this.pick.position.z = 0.28 + stroke * 0.05;
    const hit = new THREE.Vector3(this.stoneAt.x - 0.08, 0.86, this.stoneAt.z);
    for (const s of this.sparks) {
      s.t += dt * 2.6;
      if (s.t >= 1) {
        s.t = 0;
        s.dir.set(0.4 + Math.random() * 0.6, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6);
      }
      s.mesh.visible = s.t < 0.6;
      s.mesh.position.copy(hit).addScaledVector(s.dir, s.t * 0.5);
      s.mesh.position.y -= s.t * s.t * 0.3;
      s.mesh.lookAt(_up.copy(s.mesh.position).add(s.dir));
    }
    this.sparkM.opacity = 0.9;
  }

  dispose() {
    this.stage.scene.remove(this.group);
    for (const w of Object.values(this.workers)) w.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.glow.dispose();
  }
}

const _c1 = new THREE.Vector3();
const _c2 = new THREE.Vector3();
const _up = new THREE.Vector3();
