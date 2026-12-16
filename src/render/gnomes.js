// gnomes.js draws the four Knockers: position and facing from the snapshot,
// and everything else (walk cycle, squash, faces, dizzy stars, lantern) as
// looks that never feed back into the rules (05-client.md 5.6). Each gnome
// starts as a stand-in built in code and switches to its glTF model when it
// has loaded, so a slow connection never blocks play.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { gnome as readGnome } from "../sim/snapshot.js";
import { boardToWorld } from "./scene.js";
import { glowTexture } from "./shapes.js";
import { MOODS, moodFor } from "./cast.js";
import { pickState, moodOf, boneTurns, PLACE_SECONDS, WALK, DIZZY, OUT } from "./character.js";

const FACE_KEYS = ["angry", "worried", "raised", "low", "smile", "laugh", "frown", "grimace", "oh", "smirk"];
const YAW = [0, Math.PI, Math.PI / 2, 0, -Math.PI / 2]; // none, up, right, down, left (model faces +z)

const models = new Map(); // id -> Promise<THREE.Object3D|null>

// Frees GPU resources under a subtree this view owns outright (stand-in,
// lantern, ring, stars). Textures are not disposed here: the one texture in
// these parts is the shared glow, owned and disposed by Gnomes (S3-23).
function disposeOwned(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    o.geometry?.dispose();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
}

/** Loads a model once; resolves null if it cannot be loaded. */
export function loadModel(base, id) {
  if (!models.has(id)) {
    models.set(
      id,
      new GLTFLoader()
        .loadAsync(new URL(`${id}.glb`, base).href)
        .then((g) => g.scene)
        .catch((e) => {
          console.warn(`redknock: model ${id} not loaded (${e.message}); keeping the stand-in`);
          return null;
        }),
    );
  }
  return models.get(id);
}

function standIn(who) {
  const g = new THREE.Group();
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.18, 6, 12), mat(who.coat));
  body.position.y = 0.3;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), mat(who.skin));
  head.position.y = 0.62;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(who.skin));
  nose.position.set(0, 0.6, 0.17);
  const eyeM = mat("#1c1712", { roughness: 0.3 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeM);
  eyeL.position.set(-0.06, 0.67, 0.15);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.06;
  g.add(body, head, nose, eyeL, eyeR);
  if (who.beard) {
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 12), mat(who.beard));
    beard.position.set(0, 0.47, 0.08);
    beard.rotation.x = Math.PI;
    g.add(beard);
  }
  const hatM = mat(who.cap);
  let hat;
  if (who.hat === "cap") {
    hat = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.38, 14), hatM);
    hat.position.y = 0.86;
    hat.rotation.x = 0.25;
  } else if (who.hat === "helmet") {
    hat = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(who.cap, { metalness: 0.7, roughness: 0.4 }));
    hat.position.y = 0.66;
  } else if (who.hat === "bun" || who.hat === "ponytail") {
    // long hair: a cap of hair with a bun on top or a tail behind
    hat = new THREE.Group();
    const hairM = mat(who.hair);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM);
    shell.position.y = 0.64;
    const lump = new THREE.Mesh(new THREE.SphereGeometry(who.hat === "bun" ? 0.08 : 0.06, 10, 8), hairM);
    if (who.hat === "bun") lump.position.set(0, 0.86, -0.04);
    else lump.position.set(0, 0.7, -0.22);
    if (who.hat === "ponytail") lump.scale.set(0.8, 1.8, 0.8);
    hat.add(shell, lump);
  } else if (who.hat === "mohawk") {
    hat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), hatM);
    hat.position.y = 0.8;
  } else {
    hat = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hatM);
    hat.position.y = 0.68;
    hat.scale.y = 1.2;
  }
  hat.castShadow = true;
  g.add(hat);
  if (who.hair && who.hat === "cap") {
    // plaits hanging over the shoulders
    for (const x of [-0.15, 0.15]) {
      const plait = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.2, 4, 8), mat(who.hair));
      plait.position.set(x, 0.5, 0.1);
      g.add(plait);
    }
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

class GnomeView {
  constructor(who, index, lanternColour, isPlayer, glow) {
    this.who = who;
    this.i = index;
    this.isPlayer = isPlayer;
    this.root = new THREE.Group(); // board position and facing
    this.body = new THREE.Group(); // squash, bob, wobble, falls over
    this.root.add(this.body);
    this.model = standIn(who);
    this.modelIsStandIn = true;
    this.disposed = false;
    this.body.add(this.model);
    this.yaw = 0;
    this.phase = 0;
    this.squash = 0;
    this.outT = 0;
    this.mood = "calm";
    this.state = "idle"; // look state, picked each frame (character.js)
    this.placedAt = -1e9;
    this.moodUntil = 0;
    this.face = []; // meshes with morph targets
    this.bones = null;
    this.weights = Object.fromEntries(FACE_KEYS.map((k) => [k, 0]));

    // The lantern: the player colour (art bible).
    const lantern = new THREE.Group();
    const brass = new THREE.MeshStandardMaterial({ color: 0xb8913f, metalness: 0.8, roughness: 0.35 });
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 8, 1, true), brass);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.05, 8), brass);
    cap.position.y = 0.085;
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: lanternColour, toneMapped: false }));
    // Depth test off on the halo and the ground ring below: a gnome in the
    // top row stands behind a pillar and one in the bottom row behind the
    // front wall, and its lantern colour must still mark where it is.
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: lanternColour, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
    halo.scale.setScalar(isPlayer ? 0.68 : 0.52);
    halo.renderOrder = 3;
    this.lanternHalo = halo;
    lantern.add(cage, cap, flame, halo);
    lantern.position.set(0.27, 0.36, 0.06);
    this.lantern = lantern;
    this.lanternFlame = flame;
    this.body.add(lantern);

    // The lantern's light pooled on the floor around each gnome, in the
    // lantern colour: brighter and wider for the player. It reads as light
    // from the lamp they carry, not as a marker painted on the floor.
    const pool = isPlayer ? 1.35 : 1.0;
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(pool, pool).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glow, color: lanternColour, transparent: true, opacity: isPlayer ? 0.9 : 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    ring.position.set(0.1, 0.012, 0.04);
    ring.renderOrder = 2;
    this.root.add(ring);
    // Address-all identification ring over the pool: depth-tested off so a
    // gnome behind the front wall / a pillar still reads (play verdict:
    // pool alone was too faint). Player ring is wider and brighter.
    const idRing = new THREE.Mesh(
      new THREE.RingGeometry(0.34, isPlayer ? 0.47 : 0.43, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: lanternColour, transparent: true, opacity: isPlayer ? 0.95 : 0.75, depthWrite: false, depthTest: false, toneMapped: false }),
    );
    idRing.position.y = 0.02;
    idRing.renderOrder = 5;
    this.ring = idRing;
    this.root.add(idRing);

    // Knocked silly: big grit stars circling the head over a tilted halo
    // ring, readable at portrait size (art bible: cap askew, eyes swirling,
    // little stars of grit; never injury). The ground ring pulses and the
    // lantern gutters while it lasts, so the state reads even from behind.
    this.stars = new THREE.Group();
    const starM = new THREE.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false });
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.088, 0), starM);
      s.scale.y = 1.7;
      s.position.set(Math.cos((k / 5) * Math.PI * 2) * 0.34, 0, Math.sin((k / 5) * Math.PI * 2) * 0.34);
      this.stars.add(s);
    }
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.026, 8, 36).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, toneMapped: false }),
    );
    haloRing.rotation.z = 0.18;
    this.stars.add(haloRing);
    this.stars.position.y = 1.02;
    this.stars.visible = false;
    this.root.add(this.stars);
  }

  /** Swaps the stand-in for the loaded model, scaled to the board. */
  useModel(source, gnomeOfTile) {
    if (this.disposed) return; // cast changed while the model was loading
    const m = cloneSkinned(source);
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const k = Math.min(gnomeOfTile / Math.max(size.x, size.z), 1.0 / size.y);
    m.scale.setScalar(k);
    m.position.y = -box.min.y * k;
    m.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
        if (o.morphTargetDictionary && o.morphTargetInfluences) this.face.push(o);
      }
    });
    // GLTFLoader drops dots from node names (arm_up.L becomes arm_upL), so
    // look bones up the way it stores them.
    const bone = (n) => m.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
    const names = ["spine", "head", "arm_up.L", "arm_up.R", "foot.L", "foot.R"];
    this.bones = {};
    for (const n of names) {
      const b = bone(n);
      if (b) this.bones[n] = { b, rest: b.quaternion.clone() };
    }
    this.body.remove(this.model);
    disposeOwned(this.model); // the stand-in's GPU parts go with it (S3-23)
    this.model = m;
    this.modelIsStandIn = false;
    this.body.add(m);
  }

  /**
   * Frees everything this view owns: stand-in (if never swapped), lantern,
   * ground ring and dizzy stars. A loaded model shares geometry and
   * material with the module cache, so those are left for the next cast;
   * only the clone's skeleton bone texture is per-view (S3-23).
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const child of [...this.root.children]) {
      if (child === this.body) {
        for (const part of [...child.children]) {
          if (part === this.model && !this.modelIsStandIn) {
            part.traverse((o) => o.skeleton?.dispose?.());
          } else {
            disposeOwned(part);
          }
        }
      } else {
        disposeOwned(child); // ring, stars
      }
    }
    this.face = [];
    this.bones = null;
  }

  setMood(mood, now, seconds) {
    this.mood = moodFor(this.who, mood);
    this.moodUntil = now + seconds;
  }

  /** Per-frame pose. g = gnome now, a = gnome one tick before. The look
   * state is picked first (character.js); everything below only reads it. */
  pose(a, g, alpha, L, dt, now, danger) {
    const state = pickState(a, g, now, this.placedAt);
    this.state = state;
    const px = a.px + (g.px - a.px) * alpha;
    const py = a.py + (g.py - a.py) * alpha;
    boardToWorld(L.W, L.H, px / L.sub, py / L.sub, this.root.position);
    if (g.dir) {
      const target = YAW[g.dir];
      let d = target - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 14);
      this.root.rotation.y = this.yaw;
    }
    const moving = state === WALK;
    if (moving) this.phase += dt * 14;
    else if (this.wasMoving) this.squash = 1; // a little squash on stopping
    this.wasMoving = moving;
    this.squash = Math.max(0, this.squash - dt * 6);
    const bob = moving ? Math.abs(Math.sin(this.phase)) * 0.06 : 0;
    const sq = 0.12 * this.squash * Math.sin(this.squash * Math.PI);
    this.body.position.y = bob;
    this.body.scale.set(1 + sq * 0.6, 1 - sq + (moving ? Math.cos(this.phase * 2) * 0.025 : 0), 1 + sq * 0.6);

    // Out: tips over and settles; the ring fades.
    this.outT = state === OUT ? Math.min(1, this.outT + dt * 2.5) : 0;
    this.body.rotation.x = -this.outT * (Math.PI / 2) * 0.95;
    this.body.position.y -= this.outT * 0.1;
    // Dizzy: stars spin, body sways and turns like a top winding down,
    // ground ring pulses wide, lantern gutters. Unmistakable at any size.
    const dizzy = state === DIZZY;
    this.stars.visible = dizzy;
    if (dizzy) {
      this.stars.rotation.y = now * 6;
      this.stars.position.y = 1.02 + Math.sin(now * 7) * 0.04;
      this.body.rotation.z = Math.sin(now * 9) * 0.2;
      this.body.rotation.y = Math.sin(now * 5.5) * 0.55;
    } else {
      this.body.rotation.z *= 0.8;
      this.body.rotation.y *= 0.8;
    }
    const ringPulse = dizzy ? 1 + Math.sin(now * 10) * 0.18 : 1;
    this.ring.scale.setScalar(ringPulse);
    this.ring.material.opacity =
      (this.isPlayer ? 0.95 : 0.8) * (1 - this.outT * 0.8) * (dizzy ? 0.65 + Math.sin(now * 10) * 0.35 : 1);

    // Lantern sways with the walk; flame flickers. Dimmer per flame lost.
    this.lantern.rotation.z = Math.sin(this.phase * 0.5) * 0.25;
    const lit = g.flames / 3;
    const gutter = dizzy ? 0.45 + Math.sin(now * 17) * 0.2 : 1;
    this.lanternFlame.scale.setScalar((0.6 + 0.4 * lit + Math.sin(now * 23 + this.i) * 0.06) * gutter);
    this.lanternHalo.material.opacity = gutter;

    // Bones of the real model, from the state alone.
    if (this.bones) {
      const k = Math.min(1, (now - this.placedAt) / PLACE_SECONDS);
      const turns = boneTurns(state, this.phase, now, k, this.i);
      for (const [name, b] of Object.entries(this.bones)) {
        const [x, z] = turns[name] ?? [0, 0];
        b.b.quaternion.copy(b.rest).multiply(_q.setFromEuler(_e.set(x, 0, z)));
      }
    }

    // Face: an event mood while it lasts, otherwise the state's mood.
    const mood = now > this.moodUntil ? moodFor(this.who, moodOf(state, danger)) : this.mood;
    const want = MOODS[mood] ?? MOODS.calm;
    const ease = Math.min(1, dt * 10);
    for (const k of FACE_KEYS) this.weights[k] += ((want[k] ?? 0) - this.weights[k]) * ease;
    for (const mesh of this.face) {
      const dict = mesh.morphTargetDictionary;
      for (const k of FACE_KEYS) {
        const idx = dict[k];
        if (idx !== undefined) mesh.morphTargetInfluences[idx] = this.weights[k];
      }
    }
  }
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Gnomes {
  /**
   * @param {import("./scene.js").Stage} stage
   * @param {object} L rules layout
   * @param {Array} lineUp four cast entries, player first
   * @param {URL} modelBase folder holding <id>.glb
   */
  constructor(stage, L, lineUp, modelBase) {
    this.stage = stage;
    this.L = L;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    const glow = glowTexture();
    this.glow = glow;
    this.disposed = false;
    const lanterns = stage.tokens.core.lantern;
    this.views = lineUp.map((who, i) => new GnomeView(who, i, lanterns[i], i === 0, glow));
    for (const v of this.views) this.group.add(v.root);
    this.ready = Promise.all(
      this.views.map(async (v) => {
        const src = await loadModel(modelBase, v.who.id);
        if (src && !this.disposed) v.useModel(src, stage.tokens.size.gnomeOfTile);
      }),
    );
  }

  /** Cast change: every view's owned GPU parts and the glow texture go. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const v of this.views) v.dispose();
    this.stage.scene.remove(this.group);
    this.glow.dispose();
  }

  /** Reacts to the events of the last tick (sim/events.js). */
  react(events, now) {
    for (const e of events) {
      const v = this.views[e.gnome];
      if (e.kind === "place" && v) {
        v.setMood("smirk", now, 0.7);
        v.placedAt = now;
      }
      else if (e.kind === "burst" && v) v.lastBurst = now;
      else if (e.kind === "knock" && v) {
        v.setMood("scared", now, 0.9);
        for (const o of this.views) if (o !== v && o.lastBurst && now - o.lastBurst < 0.8) o.setMood("laugh", now, 1.4);
      } else if (e.kind === "pickup") {
        const who = this.nearest(e.square);
        if (who) who.setMood("happy", now, 1.1);
      } else if (e.kind === "ore") {
        // Cracking emberstone: a happy squint for whoever is nearest.
        const who = this.nearest(e.square);
        if (who) who.setMood("happy", now, 0.8);
      } else if (e.kind === "tremble") {
        for (const o of this.views) if (now > o.moodUntil) o.setMood("angry", now, 0.6);
      }
    }
  }

  nearest(square) {
    const L = this.L;
    const x = square % L.W;
    const y = (square - x) / L.W;
    let best = null;
    let bd = 2.5;
    for (const v of this.views) {
      const g = v.last;
      if (!g || g.out) continue;
      const d = Math.hypot(g.px / L.sub - x, g.py / L.sub - y);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  update(prev, cur, alpha, dt, now) {
    const L = this.L;
    for (const v of this.views) {
      const a = readGnome(prev, L, v.i);
      const g = readGnome(cur, L, v.i);
      v.last = g;
      const sq = Math.round(g.py / L.sub) * L.W + Math.round(g.px / L.sub);
      v.pose(a, g, alpha, L, dt, now, cur[L.danger + sq]);
    }
  }
}
