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
import { pickState, moodOf, boneTurns, PLACE_SECONDS, IDLE, WALK, DIZZY, OUT } from "./character.js";
import { Stride, Lean } from "./feel.js";
import { gaitFor, gaitName, fidget, Reaction, reactionsFor } from "./personality.js";

const FACE_KEYS = ["angry", "worried", "raised", "low", "smile", "laugh", "frown", "grimace", "oh", "smirk"];
const YAW = [0, Math.PI, Math.PI / 2, 0, -Math.PI / 2]; // none, up, right, down, left (model faces +z)
const TURN_RATE = 30; // facing eases at this rate a second: a quarter turn is 90% done in under 80 ms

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

// Crew marks: one shape per crew slot (player first), drawn once, as the
// ground ring. Shape is the cue, so the four read apart without colour, and
// it sits at the feet, so nothing of it ever covers a face or changes a
// silhouette (clarity verdict, 16 Dec: one clear cue each, not three).
export const CREW = Object.freeze([
  // shade: lightness step on the lantern colour, so slots also differ in
  // lightness (blue darker, lilac lighter) and not in hue alone.
  { ring: "round", tube: 0.058, shade: 1.0 },
  { ring: "square", tube: 0.05, shade: 0.78 },
  { ring: "triangle", tube: 0.05, shade: 0.82 },
  { ring: "broken", tube: 0.05, shade: 1.25 },
]);
/** What marks a gnome on the board, beyond its own model and lantern: the
 * ground ring for every crew; the lantern's light pool and a small still
 * marker over the head for the player alone. Tests read this. */
export const MARKS = Object.freeze({ ring: true, crest: false, rim: false, poolRivals: false, arrowRadius: 0.11, arrowHeight: 0.22, arrowAbove: 0.3 });

// A lit, glossy material in the crew colour: the lights give it a shaded
// side and a highlight, the emissive part keeps it readable in dark caves.
function crewMaterial(colour, glow, extra = {}) {
  // Not tone-mapped: the cave grade would wash the pastel lantern colours
  // to cream. A darker lit base plus a little glow keeps the hue and still
  // shows a lit side, a shadow side and a highlight.
  return new THREE.MeshStandardMaterial({
    color: colour.clone().multiplyScalar(0.5),
    emissive: colour,
    emissiveIntensity: glow + 0.25,
    toneMapped: false,
    roughness: 0.5,
    metalness: 0.1,
    ...extra,
  });
}

/** Torus pieces (in the XY plane) tracing the crew's ring shape. */
function ringGeometries(shape, tube) {
  if (shape === "square") return [new THREE.TorusGeometry(0.47, tube, 8, 4).rotateZ(Math.PI / 4)];
  if (shape === "triangle") return [new THREE.TorusGeometry(0.55, tube, 8, 3).rotateZ(Math.PI / 2)];
  if (shape === "broken") {
    const parts = [];
    for (let k = 0; k < 6; k++) parts.push(new THREE.TorusGeometry(0.42, tube, 8, 6, 0.62).rotateZ((k * Math.PI) / 3));
    return parts;
  }
  return [new THREE.TorusGeometry(0.42, tube, 10, 40)];
}

/**
 * The ground ring: a dark outline under a shaded tube in the crew colour.
 * It is depth tested, so the gnome standing in it is drawn over it and
 * nothing of the ring ever crosses a body or a face; a gnome behind a
 * pillar or the front wall still shows the back of its ring and its
 * lantern glow (which ignores depth). ring.userData.mats lists the
 * materials whose opacity pose() fades (each with its own base opacity).
 */
function crewRing(crew, colour, isPlayer) {
  const g = new THREE.Group();
  const mats = [];
  const under = new THREE.MeshBasicMaterial({ color: 0x0b0806, transparent: true, opacity: 0.5, depthWrite: false });
  under.userData.base = 0.5;
  const top = crewMaterial(colour, isPlayer ? 0.32 : 0.22, { transparent: true, opacity: 1, depthWrite: false });
  top.userData.base = 1;
  mats.push(under, top);
  for (const geo of ringGeometries(crew.ring, crew.tube)) {
    geo.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(geo.clone().scale(1.04, 1, 1.04), under);
    shadow.position.y = -0.012;
    shadow.scale.y = 0.3;
    shadow.renderOrder = 4;
    const tubeMesh = new THREE.Mesh(geo, top);
    tubeMesh.renderOrder = 5;
    g.add(shadow, tubeMesh);
  }
  if (isPlayer) {
    // A second, inner hairline ring: the player's mark is the only double one.
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 36).rotateX(-Math.PI / 2), top);
    inner.renderOrder = 5;
    g.add(inner);
  }
  g.userData.mats = mats;
  return g;
}

/** The player's marker: a small faceted point held still over the head,
 * outlined, well clear of the face (it sits above the hat, and the camera
 * looks down on it). */
function playerArrow(colour) {
  const g = new THREE.Group();
  const bob = new THREE.Group();
  const geo = new THREE.ConeGeometry(MARKS.arrowRadius, MARKS.arrowHeight, 4).rotateX(Math.PI);
  const point = new THREE.Mesh(geo, crewMaterial(colour, 0.3, { depthTest: false, depthWrite: false, transparent: true }));
  point.renderOrder = 7;
  const outline = new THREE.Mesh(
    geo.clone().scale(1.22, 1.18, 1.22),
    new THREE.MeshBasicMaterial({ color: 0x0b0806, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, opacity: 0.8 }),
  );
  outline.renderOrder = 6;
  bob.add(outline, point);
  g.add(bob);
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
    this.faceDir = 0; // the way the gnome is turning to face (1..4)
    this.phase = 0;
    this.squash = 0;
    // Weight in the walk (render/feel.js): footfalls from ground covered, a
    // lean that springs, a squash on each landing step.
    // Each Knocker's own way of moving (render/personality.js).
    this.gait = gaitFor(who);
    this.gaitName = gaitName(who);
    this.stride = new Stride(this.gait.steps);
    this.lean = new Lean();
    this.reaction = new Reaction();
    this.fid = {}; // fidget pose, refilled each frame
    this.standFor = 0; // seconds standing still (fidgets)
    this.walkAmt = 0; // 0 standing to 1 striding, eased
    this.stepSquash = 0;
    this.stillFor = 0; // seconds since the gnome last covered ground
    this.walking = false;
    this.lastX = NaN;
    this.lastY = NaN;
    this.owner = null; // the Gnomes that holds this view (for onStep)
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
    halo.scale.setScalar(isPlayer ? 0.36 : 0.26); // a glow on the lamp, not a cloud over the face
    halo.renderOrder = 3;
    this.lanternHalo = halo;
    lantern.add(cage, cap, flame, halo);
    lantern.position.set(0.27, 0.36, 0.06);
    this.lantern = lantern;
    this.lanternFlame = flame;
    this.body.add(lantern);

    // The lantern's light pooled on the floor: the player's alone, so the
    // player's gnome is the one standing in light (art bible). Rivals carry
    // their lantern but no pool, so the floor stays clear to read.
    if (isPlayer || MARKS.poolRivals) {
      const ring = new THREE.Mesh(
        new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: glow, color: lanternColour, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      ring.position.set(0.1, 0.012, 0.04);
      ring.renderOrder = 2;
      this.root.add(ring);
    }
    // The crew mark (play verdict: the four gnomes looked alike at play
    // size; clarity verdict: the ring, crest, rim glow and arrow together
    // were noise and hid who each gnome is). One cue per crew: a ground ring
    // in the slot's shape, round (player, doubled), square, triangle, broken.
    // Shape and lightness carry the difference, the lantern hue only helps
    // (colour-blind players). The models themselves are left as they are.
    const crew = CREW[index] ?? CREW[0];
    this.crew = crew;
    const crewColour = new THREE.Color(lanternColour).multiplyScalar(crew.shade);
    this.crewColour = crewColour;
    this.ring = crewRing(crew, crewColour, isPlayer);
    this.ring.position.y = 0.03;
    this.root.add(this.ring);
    this.arrow = null;
    if (isPlayer) {
      this.arrow = playerArrow(crewColour);
      this.arrow.position.y = 1.25;
      this.root.add(this.arrow);
    }

    // Knocked silly: big grit stars circling the head over a tilted halo
    // ring, readable at portrait size (art bible: cap askew, eyes swirling,
    // little stars of grit; never injury). The ground ring pulses and the
    // lantern gutters while it lasts, so the state reads even from behind.
    this.stars = new THREE.Group();
    const starM = new THREE.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false });
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starM);
      s.scale.y = 1.7;
      s.position.set(Math.cos((k / 5) * Math.PI * 2) * 0.3, 0, Math.sin((k / 5) * Math.PI * 2) * 0.3);
      this.stars.add(s);
    }
    const haloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.022, 8, 36).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, toneMapped: false }),
    );
    haloRing.rotation.z = 0.18;
    this.stars.add(haloRing);
    this.starsY = 1.1; // above the brow, set from the model in useModel
    this.stars.position.y = this.starsY;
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
    if (this.arrow) this.arrow.position.y = size.y * k + MARKS.arrowAbove;
    // Grit stars ring the hat, above the brow, so the swirling eyes show.
    this.starsY = size.y * k + 0.1;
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

  /** A foot came down: squash, and tell whoever listens (dust, sound). */
  footfall(weight, boots) {
    this.stepSquash = Math.max(this.stepSquash, weight);
    this.owner?.onStep?.(this.i, this.root.position, weight, boots);
  }

  setMood(mood, now, seconds) {
    this.mood = moodFor(this.who, mood);
    this.moodUntil = now + seconds;
  }

  /** Per-frame pose. g = gnome now, a = gnome one tick before. The look
   * state is picked first (character.js); everything below only reads it. */
  pose(a, g, alpha, L, dt, now, danger, lead) {
    let state = pickState(a, g, now, this.placedAt);
    let px, py, faceDir = g.dir;
    if (lead) {
      // The player's gnome, drawn from the newest tick forward (motion.js).
      [px, py] = lead.lead.place(a, g, lead.tick, alpha, lead.intent, dt);
      if (state === WALK && !lead.lead.moving) state = IDLE;
      else if (state === IDLE && lead.lead.moving) state = WALK;
      faceDir = lead.lead.face || g.dir;
    } else {
      px = a.px + (g.px - a.px) * alpha;
      py = a.py + (g.py - a.py) * alpha;
    }
    this.state = state;
    boardToWorld(L.W, L.H, px / L.sub, py / L.sub, this.root.position);
    // Keep turning toward the last way faced even once the gnome stops, so
    // a turn that ends on a square centre never freezes half-way round.
    if (faceDir) this.faceDir = faceDir;
    if (this.faceDir) {
      const target = YAW[this.faceDir];
      let d = target - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * TURN_RATE);
      this.root.rotation.y = this.yaw;
    }
    // Ground covered this frame, from the drawn position: the walk's weight
    // rides on top of where the gnome is drawn and never moves it.
    const wx = px / L.sub;
    const wy = py / L.sub;
    const dist = Number.isNaN(this.lastX) ? 0 : Math.abs(wx - this.lastX) + Math.abs(wy - this.lastY);
    this.lastX = wx;
    this.lastY = wy;
    const covering = state !== OUT && state !== IDLE && dist > 1e-5;
    if (covering) {
      this.stillFor = 0;
      this.walking = true;
      if (this.stride.advance(dist)) this.footfall(state === DIZZY ? 0.6 : this.gait.weight, g.boots);
    } else if (this.walking) {
      // A frame or two without ground covered is not a stop yet.
      this.stillFor += dt;
      if (this.stillFor > 0.07 || state === OUT) {
        this.walking = false;
        if (state !== OUT && this.stride.stop()) this.footfall(0.55 * this.gait.weight, g.boots);
        this.squash = 1; // a little squash on stopping
      }
    }
    const walking = this.walking;
    this.phase = this.stride.angle;
    this.walkAmt += ((walking ? 1 : 0) - this.walkAmt) * Math.min(1, dt * 14);
    this.squash = Math.max(0, this.squash - dt * 6);
    this.stepSquash *= Math.exp(-dt * 16);
    // The gnome's own gait (render/personality.js): how high it bobs, how
    // hard it lands, how far it leans, how it rocks and swings its hips.
    const gait = this.gait;
    const lift = this.stride.lift * this.walkAmt;
    const swing = Math.sin(this.phase) * this.walkAmt; // -1..1 over two steps
    // Standing still: a small fidget now and then, its own kind per gait.
    this.standFor = state === IDLE && !walking ? this.standFor + dt : 0;
    const fid = fidget(this.gaitName, this.standFor, this.i, this.fid);
    const re = this.reaction.update(now);
    const sq = 0.12 * this.squash * Math.sin(this.squash * Math.PI) + gait.squash * this.stepSquash + re.squash;
    this.body.position.y = Math.max(-0.04, lift * gait.bob + fid.lift + re.lift);
    this.body.scale.set(1 + sq * 0.6, 1 - sq + lift * gait.bob * 0.5, 1 + sq * 0.6);
    // Lean into the walk, rock back past upright on a stop.
    const leanTo = walking && state !== OUT ? (state === DIZZY ? gait.lean * 0.5 : gait.lean) : 0;
    const lean = this.lean.update(leanTo, dt) + re.lean;

    // Out: tips over and settles; the ring fades.
    this.outT = state === OUT ? Math.min(1, this.outT + dt * 2.5) : 0;
    this.body.rotation.x = lean * (1 - this.outT) - this.outT * (Math.PI / 2) * 0.95;
    this.body.position.y -= this.outT * 0.1;
    // Dizzy: stars spin, body sways and turns like a top winding down,
    // ground ring pulses wide, lantern gutters. Unmistakable at any size.
    const dizzy = state === DIZZY;
    this.stars.visible = dizzy;
    if (dizzy) {
      this.stars.rotation.y = now * 6;
      this.stars.position.y = this.starsY + Math.sin(now * 7) * 0.03;
      this.body.rotation.z = Math.sin(now * 9) * 0.2;
      this.body.rotation.y = Math.sin(now * 5.5) * 0.55;
    } else {
      // Rock side to side with each step and swing the hips (gait), plus
      // any fidget; eased so leaving the dizzy sway is smooth.
      const ez = swing * gait.roll + fid.roll;
      const ey = swing * gait.twist + fid.turn;
      const k = Math.min(1, dt * 12);
      this.body.rotation.z += (ez - this.body.rotation.z) * k;
      this.body.rotation.y += (ey - this.body.rotation.y) * k;
    }
    const ringPulse = dizzy ? 1 + Math.sin(now * 10) * 0.1 : 1;
    this.ring.scale.setScalar(ringPulse);
    const ringFade = (1 - this.outT * 0.8) * (dizzy ? 0.75 + Math.sin(now * 10) * 0.25 : 1);
    for (const mat of this.ring.userData.mats) mat.opacity = mat.userData.base * ringFade;
    if (this.arrow) {
      // Held still: a slow, small breath, never a spin.
      this.arrow.visible = state !== OUT;
      this.arrow.children[0].position.y = Math.sin(now * 2.2) * 0.025;
    }

    // Lantern sways with the walk; flame flickers. Dimmer per flame lost.
    this.lantern.rotation.z = Math.sin(this.phase * 0.5) * 0.25;
    const lit = g.flames / 3;
    const gutter = dizzy ? 0.45 + Math.sin(now * 17) * 0.2 : 1;
    this.lanternFlame.scale.setScalar((0.6 + 0.4 * lit + Math.sin(now * 23 + this.i) * 0.06) * gutter);
    this.lanternHalo.material.opacity = gutter;

    // Bones of the real model, from the state alone.
    if (this.bones) {
      const k = Math.min(1, (now - this.placedAt) / PLACE_SECONDS);
      const turns = boneTurns(state, this.phase, now, k, this.i, gait);
      for (const name in this.bones) {
        const b = this.bones[name];
        let [x, z] = turns[name] ?? [0, 0];
        if (state === IDLE) {
          if (name === "head") {
            x += fid.headX;
            z += fid.headZ;
          } else if (name === "arm_up.L") x += fid.armL;
          else if (name === "arm_up.R") x += fid.armR;
        }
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
    this._reacts = [];
    this._sq = [0, 0];
    // Where gnome i stands, in squares, or null when out (reactions).
    this.at = (i) => {
      const g = this.views[i]?.last;
      if (!g || g.out) return null;
      this._sq[0] = g.px / L.sub;
      this._sq[1] = g.py / L.sub;
      return this._sq;
    };
    for (const v of this.views) {
      v.owner = this;
      this.group.add(v.root);
    }
    /** Called on each footfall: (gnome index, world position, weight 0..1,
     * has boots). Main sends it to the dust and the footstep sound. */
    this.onStep = null;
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
    // Body beats first (personality.js): a hop, a nod, a flinch, a jolt.
    for (const r of reactionsFor(events, this.at, this.L.W, this._reacts)) {
      const v = this.views[r.gnome];
      if (!v) continue;
      v.reaction.start(r.kind, now);
      if (r.kind === "flinch" && now > v.moodUntil) v.setMood("worried", now, 0.5);
    }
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
        const who = this.views[e.gnome] ?? this.nearest(e.square);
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

  /**
   * @param {{lead: import("./motion.js").Lead, intent: number, tick: number}|null} [lead]
   *   when given, the player's gnome is drawn ahead from the newest tick
   */
  update(prev, cur, alpha, dt, now, lead = null) {
    const L = this.L;
    for (const v of this.views) {
      const a = readGnome(prev, L, v.i);
      const g = readGnome(cur, L, v.i);
      v.last = g;
      const sq = Math.round(g.py / L.sub) * L.W + Math.round(g.px / L.sub);
      v.pose(a, g, alpha, L, dt, now, cur[L.danger + sq], v.i === 0 ? lead : null);
    }
  }
}
