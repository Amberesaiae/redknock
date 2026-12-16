// board.js draws the squares, rocks, barrels, kit, charges, flames and the
// warning glow from the snapshot (05-client.md 5.6). It only reads: what is
// on a square is decided by the rules, and this file shows it. Static parts
// (floor, ring wall, pillars) are built once; everything that changes is an
// instanced mesh refilled each frame, so the whole board costs about twenty
// draw calls.

import * as THREE from "three";
import { Cell, Kit, charge } from "../sim/snapshot.js";
import { boardToWorld } from "./scene.js";
import { buildScenery } from "./scenery.js";
import { settleInstanceColours, trimShadowCasters } from "./perf.js";
import { barrel, beamTexture, contactTexture, surfaceTexture, flameTexture, glowTexture, kitShapes, knockCharge, looksRandom, rock, rockBlock, roundedBox } from "./shapes.js";

/**
 * How solid squares fill their square (play verdict: the mine looked spaced
 * out, small round rocks with floor showing all round them). Breakable rock
 * is a chunky block most of a square across, barrels are fatter, pillars
 * wider, and every solid square sits in a soft dark footprint, so the mine
 * reads dense and grounded while the floor lanes between still show.
 */
export const BLOCK = Object.freeze({ rock: 0.92, rockHeight: 0.8, barrelRadius: 0.42, pillar: 0.9, pillarCap: 0.98 });

/** One instanced mesh that is refilled from scratch each frame. */
class Layer {
  constructor(geometry, material, max, { shadows = true, colours = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = shadows;
    this.mesh.frustumCulled = false;
    if (colours) this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.n = 0;
    this.max = max;
  }
  begin() {
    this.n = 0;
  }
  add(matrix, colour) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, matrix);
    if (colour && this.mesh.instanceColor) this.mesh.setColorAt(this.n, colour);
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose(); // instance buffers
    this.mesh.geometry.dispose();
  }
}

const stone = (opts = {}) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...opts });
const additive = (map, opts = {}) =>
  // forceSinglePass: a transparent double-sided material is otherwise drawn
  // twice (back faces, then front) with its shader choice redone both times,
  // every frame. Added light with no depth writes sums the same in any order,
  // so one pass looks identical.
  new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, forceSinglePass: true, ...opts });

export class Board {
  /**
   * @param {import("./scene.js").Stage} stage
   * @param {import("../sim/rules.js").Rules} rules
   */
  constructor(stage, rules) {
    this.stage = stage;
    this.L = rules.L;
    this.tokens = stage.tokens;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    const L = this.L;
    this.squares = L.W * L.H;
    this.cave = [];
    for (let n = 0; n < L.caveSquares; n++) this.cave.push(rules.caveSquare(n));
    this.kindBefore = new Int8Array(this.squares);
    // When each square's kit came out of its barrel (seconds), for the pop-in.
    this.kitSince = new Float32Array(this.squares).fill(-1);
    this.built = false;

    // Reused scratch objects: no allocation per frame.
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.p = new THREE.Vector3();
    this.p2 = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.k = new THREE.Vector3();
    this.hot = new THREE.Color(1, 0.85, 0.55);
    this.c = new THREE.Color();
    this.up = new THREE.Vector3(0, 1, 0);
    this.chA = {}; // charge readers reused every frame
    this.chB = {};

    this.mat = {
      floor: stone({ roughness: 0.95 }),
      wall: stone(),
      pillar: stone(),
      rock: stone({ roughness: 0.88 }),
      // Breakable rock blocks: light baked into vertex colours, chipped facets.
      block: stone({ roughness: 0.9, vertexColors: true, flatShading: true }),
      ore: new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1, emissiveIntensity: 1.6 }),
      // Flat shading turns the lathe's fourteen sides into visible staves.
      barrel: stone({ roughness: 0.72, flatShading: true }),
      pillarCap: stone({ roughness: 0.85 }),
      wallCap: stone({ roughness: 0.9 }),
      hoop: new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.5, metalness: 0.8 }),
      moss: stone({ roughness: 1 }),
      ground: stone({ roughness: 1 }),
      grout: stone({ roughness: 1 }),
      timber: stone({ roughness: 0.85 }),
      paper: stone({ roughness: 0.8 }),
      band: stone({ roughness: 0.6 }),
      fuse: stone({ roughness: 0.9 }),
      satchel: stone({ roughness: 0.7 }),
      horn: new THREE.MeshStandardMaterial({ roughness: 0.45 }),
      boots: new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.1 }),
      brass: new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.9 }),
      iron: new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.38, metalness: 0.92 }),
      beam: additive(beamTexture(), { side: THREE.DoubleSide }),
      ring: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      flame: additive(flameTexture(), { side: THREE.DoubleSide }),
      glow: additive(glowTexture()),
      // The charge spark ignores depth: a charge set in the top row sits
      // behind a pillar and one in the bottom row behind the front wall,
      // and its owner-coloured spark must still show where it waits.
      spark: additive(glowTexture(), { depthTest: false }),
      warn: additive(glowTexture(), { opacity: 1 }),
      shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
      // The soft dark footprint under every solid square (no shadow pass).
      contact: new THREE.MeshBasicMaterial({ color: 0x000000, map: contactTexture(), transparent: true, opacity: 0.62, depthWrite: false }),
    };
    // Surface detail made in code: every block, barrel and rock catches the
    // light on chips, cracks and grain instead of reading as flat plastic.
    const tex = { stone: surfaceTexture("stone", 3), wall: surfaceTexture("stone", 9), rock: surfaceTexture("rock", 17), wood: surfaceTexture("wood", 5), paper: surfaceTexture("paper", 23) };
    const dress = (m, t, bump) => {
      m.map = t;
      m.bumpMap = t;
      m.bumpScale = bump;
    };
    dress(this.mat.floor, tex.stone, 1.4);
    dress(this.mat.wall, tex.wall, 2.2);
    dress(this.mat.wallCap, tex.wall, 1.6);
    dress(this.mat.pillar, tex.wall, 2.4);
    dress(this.mat.pillarCap, tex.stone, 1.6);
    dress(this.mat.rock, tex.rock, 3);
    dress(this.mat.block, tex.rock, 2.6);
    dress(this.mat.barrel, tex.wood, 1.6);
    dress(this.mat.timber, tex.wood, 1.2);
    dress(this.mat.paper, tex.paper, 0.8);
    dress(this.mat.moss, tex.rock, 2.4);
    dress(this.mat.satchel, tex.paper, 1.2);
    const groundTex = tex.rock.clone();
    groundTex.repeat.set(26, 26);
    groundTex.needsUpdate = true;
    dress(this.mat.ground, groundTex, 1);
    this.makeLayers();
  }

  makeLayers() {
    const L = this.L;
    const sz = this.tokens.size;
    const n = this.squares;
    const ch = knockCharge();
    const kit = kitShapes();
    const brl = barrel(sz.barrelHeight, BLOCK.barrelRadius);
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const cross = (() => {
      const a = new THREE.PlaneGeometry(0.95, 1.1).translate(0, 0.55, 0);
      const b = a.clone().rotateY(Math.PI / 2);
      const c = a.clone().rotateY(Math.PI / 4);
      const d = a.clone().rotateY(-Math.PI / 4);
      const g = new THREE.BufferGeometry();
      // Four quads around the vertical axis read as a flame from any side.
      return mergeAll([a, b, c, d], g);
    })();
    this.chargeSparkAt = ch.sparkAt;
    this.layers = {
      rock: new Layer(rockBlock(BLOCK.rock, BLOCK.rockHeight, 11), this.mat.block, n, { colours: true }),
      ore: new Layer(rockBlock(BLOCK.rock, BLOCK.rockHeight, 23), this.mat.block, n, { colours: true }),
      oreGem: new Layer(new THREE.OctahedronGeometry(0.09, 0), this.mat.ore, n * 3),
      barrel: new Layer(brl.body, this.mat.barrel, n, { colours: true }),
      lid: new Layer(brl.lid, this.mat.barrel, n, { colours: true }),
      hoop: new Layer(brl.hoops, this.mat.hoop, n),
      rubble: new Layer(rock(0.62, 37, 1, 0.6), this.mat.rock, n * 2, { colours: true }),
      boulder: new Layer(rock(0.98, 41, 2, 0.95), this.mat.rock, n, { colours: true }),
      falling: new Layer(rock(0.9, 53, 1, 0.95), this.mat.rock, 8, { colours: true }),
      fallShadow: new Layer(new THREE.CircleGeometry(0.45, 20).rotateX(-Math.PI / 2), this.mat.shadow, 8, { shadows: false }),
      satchel: new Layer(kit.satchel, this.mat.satchel, n),
      horn: new Layer(kit.horn, this.mat.horn, n),
      boots: new Layer(kit.boots, this.mat.boots, n),
      satchelTrim: new Layer(kit.satchelTrim, this.mat.brass, n),
      hornTrim: new Layer(kit.hornTrim, this.mat.brass, n),
      bootsTrim: new Layer(kit.bootsTrim, this.mat.iron, n),
      kitGlow: new Layer(plane, this.mat.glow, n, { shadows: false, colours: true }),
      kitRing: new Layer(new THREE.RingGeometry(0.36, 0.42, 40).rotateX(-Math.PI / 2), this.mat.ring, n, { shadows: false, colours: true }),
      kitBeam: new Layer(beamCross(), this.mat.beam, n, { shadows: false, colours: true }),
      paper: new Layer(ch.paper, this.mat.paper, L.maxCharges4),
      band: new Layer(ch.bands, this.mat.band, L.maxCharges4),
      fuse: new Layer(ch.fuse, this.mat.fuse, L.maxCharges4),
      spark: new Layer(plane.clone().rotateX(Math.PI / 2), this.mat.spark, L.maxCharges4 * 2, { shadows: false, colours: true }),
      flame: new Layer(cross, this.mat.flame, n, { shadows: false, colours: true }),
      flameFloor: new Layer(plane, this.mat.glow, n, { shadows: false, colours: true }),
      warn: new Layer(plane, this.mat.warn, n, { shadows: false, colours: true }),
      contact: new Layer(plane, this.mat.contact, n, { shadows: false }),
    };
    for (const k of ["oreGem", "spark", "flame", "flameFloor", "warn", "kitGlow", "kitRing", "kitBeam", "fallShadow", "contact"]) this.layers[k].mesh.castShadow = false;
    this.layerList = Object.values(this.layers); // walked twice a frame: no array per frame
    for (const l of this.layerList) this.group.add(l.mesh);
    this.layers.flame.mesh.renderOrder = 3;
    this.layers.spark.mesh.renderOrder = 4;
    this.layers.warn.mesh.renderOrder = 1;
    this.layers.contact.mesh.renderOrder = 1;
    this.layers.kitRing.mesh.renderOrder = 2;
    this.layers.kitBeam.mesh.renderOrder = 3;
  }

  /** Colours from the theme and the core tokens. */
  setTheme(th) {
    const core = this.tokens.core;
    this.theme = th;
    this.mat.floor.color.set(th.palette.floor);
    this.mat.wall.color.set(th.palette.wall);
    // Pillars a step darker than the theme's stone and the rock a step
    // lighter, so what never breaks and what does part by value at a glance.
    this.mat.pillar.color.set(th.palette.pillar).multiplyScalar(0.66);
    this.mat.rock.color.set(0xffffff);
    this.mat.barrel.color.set(0xffffff);
    this.mat.moss.color.set(th.palette.moss);
    this.mat.ground.color.set(th.palette.floor).multiplyScalar(0.82);
    // The dark bed under the tiles: the gaps between tiles read as grout
    // lines, so the grid and lanes stay legible in every theme (S2-13).
    this.mat.grout.color.set(th.palette.floor).multiplyScalar(0.5);
    this.mat.timber.color.set(th.palette.barrel).multiplyScalar(0.8);
    this.mat.ore.color.set(core.ore);
    this.mat.ore.emissive.set(core.ore);
    this.mat.paper.color.set(core.charge.paper);
    this.mat.band.color.set(core.charge.band);
    this.mat.fuse.color.set(core.charge.fuse);
    this.mat.satchel.color.set(core.kit.satchel);
    this.mat.horn.color.set(core.kit.horn);
    this.mat.boots.color.set(core.kit.boots);
    this.mat.brass.color.set(core.kit.brass);
    // Caps on the pillars and ring wall catch the light: cut stone that
    // never breaks reads apart from the rough rock that does.
    this.mat.pillarCap.color.set(th.palette.pillar).multiplyScalar(0.7);
    this.mat.wallCap.color.set(th.palette.wall).multiplyScalar(1.3);
    const glow = core.kitGlow ?? { satchel: core.kit.brass, horn: core.kit.horn, boots: core.kit.horn };
    // Reused across runs: setTheme runs on every attract restart (S3-23).
    this.kitColour ??= [null, new THREE.Color(), new THREE.Color(), new THREE.Color()];
    this.kitColour[1].set(glow.satchel); this.kitColour[2].set(glow.horn); this.kitColour[3].set(glow.boots);
    (this.rockColour ??= new THREE.Color()).set(th.palette.rock);
    (this.barrelColour ??= new THREE.Color()).set(th.palette.barrel);
    (this.danger ??= new THREE.Color()).set(core.danger);
    this.lantern ??= core.lantern.map(() => new THREE.Color());
    core.lantern.forEach((c, i) => this.lantern[i].set(c));
    (this.accent ??= new THREE.Color()).set(th.accent);
    (this.wallColour ??= new THREE.Color()).set(th.palette.wall);
  }

  /** Frees the whole board (session-lived in the page; for completeness). */
  dispose() {
    this.scenery?.dispose();
    this.scenery = null;
    if (this.static) {
      this.group.remove(this.static);
      this.static.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.userData.perRun && x.dispose());
        else if (m?.userData.perRun) m.dispose();
      });
      this.static = null;
    }
    for (const l of Object.values(this.layers)) l.dispose();
    for (const m of Object.values(this.mat)) {
      m.map?.dispose();
      if (m.bumpMap && m.bumpMap !== m.map) m.bumpMap.dispose();
      m.dispose();
    }
    this.stage.scene.remove(this.group);
    this.built = false;
  }

  /** Forget the last run's cave, so the next frame builds the new one. */
  reset() {
    this.built = false;
    this.kindBefore.fill(0);
    this.kitSince.fill(-1);
  }

  /** Floor, ring wall, pillars and the cave around them: built once per run. */
  buildStatic(snap) {
    if (this.static) {
      this.scenery?.dispose(); // its own geometries/materials (shared mats live on)
      this.scenery = null;
      this.group.remove(this.static);
      // Per-run parts go fully: geometries, instance buffers, and the two
      // materials made for this run (lamps/halo, marked perRun). Shared
      // this.mat materials and their textures live for the session; the
      // attract restart rebuilds this every run, so a leak here is forever
      // (S3-23).
      this.static.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.userData.perRun && x.dispose());
        else if (m?.userData.perRun) m.dispose();
      });
    }
    const L = this.L;
    const sz = this.tokens.size;
    const g = new THREE.Group();
    const rnd = looksRandom(0x5eed);
    const m = this.m;
    const pos = this.p;
    const col = this.c;
    const floors = [];
    const walls = [];
    const pillars = [];
    for (let s = 0; s < this.squares; s++) {
      const k = snap[L.cells + s];
      if (k === Cell.Wall) walls.push(s);
      else if (k === Cell.Pillar) pillars.push(s);
      floors.push(s);
    }
    const tile = new THREE.InstancedMesh(roundedBox(0.94, 0.16, 0.94, 0.05, 2), this.mat.floor, floors.length);
    floors.forEach((s, i) => {
      boardToWorld(L.W, L.H, s % L.W, Math.floor(s / L.W), pos).y = -0.08 - rnd() * 0.015;
      m.makeRotationY((rnd() - 0.5) * 0.04).setPosition(pos);
      tile.setMatrixAt(i, m);
      // Checkerboard value step plus a little wear: lanes read at a glance
      // even where the theme is dark, without painting the floor.
      const cx = s % L.W;
      const cy = Math.floor(s / L.W);
      const shade = ((cx + cy) % 2 ? 0.86 : 1.08) + rnd() * 0.05;
      tile.setColorAt(i, col.setRGB(shade, shade * (0.98 + rnd() * 0.03), shade * 0.97));
    });
    tile.receiveShadow = true;
    const wall = new THREE.InstancedMesh(roundedBox(1, sz.wallHeight, 1, 0.12, 2), this.mat.wall, walls.length);
    const wallCap = new THREE.InstancedMesh(roundedBox(0.98, 0.1, 0.98, 0.04, 2), this.mat.wallCap, walls.length);
    const wallTops = [];
    walls.forEach((s, i) => {
      const wx = s % L.W;
      const wy = Math.floor(s / L.W);
      boardToWorld(L.W, L.H, wx, wy, pos);
      // Cutaway front (address-all): the south wall stands between the
      // camera and the bottom row, so it is built low (side walls step
      // down toward it); main's cap course sits on the cut top.
      const cut = wy === L.H - 1 ? 0.48 : wx === 0 || wx === L.W - 1 ? (wy === L.H - 2 ? 0.7 : wy === L.H - 3 ? 0.87 : 1) : 1;
      const sy = (0.92 + rnd() * 0.16) * cut;
      pos.y = (sz.wallHeight * sy) / 2 - 0.08;
      wallTops.push(pos.y + (sz.wallHeight * sy) / 2);
      m.makeScale(1, sy, 1).setPosition(pos);
      wall.setMatrixAt(i, m);
      const shade = 0.85 + rnd() * 0.2;
      wall.setColorAt(i, col.setRGB(shade, shade, shade));
      pos.y = wallTops[i] + 0.03;
      m.makeRotationY((rnd() - 0.5) * 0.05).setPosition(pos);
      wallCap.setMatrixAt(i, m);
      wallCap.setColorAt(i, col.setRGB(shade, shade, shade));
    });
    wallCap.castShadow = wallCap.receiveShadow = true;
    wall.castShadow = wall.receiveShadow = true;
    const pillar = new THREE.InstancedMesh(roundedBox(BLOCK.pillar, sz.pillarHeight - 0.1, BLOCK.pillar, 0.1, 2), this.mat.pillar, pillars.length);
    const pillarCap = new THREE.InstancedMesh(roundedBox(BLOCK.pillarCap, 0.14, BLOCK.pillarCap, 0.05, 2), this.mat.pillarCap, pillars.length);
    pillars.forEach((s, i) => {
      boardToWorld(L.W, L.H, s % L.W, Math.floor(s / L.W), pos).y = (sz.pillarHeight - 0.1) / 2 - 0.02;
      const turn = (rnd() - 0.5) * 0.08;
      m.makeRotationY(turn).setPosition(pos);
      pillar.setMatrixAt(i, m);
      const shade = 0.9 + rnd() * 0.14;
      pillar.setColorAt(i, col.setRGB(shade, shade, shade));
      pos.y = sz.pillarHeight - 0.1;
      m.makeRotationY(turn * 0.5).setPosition(pos);
      pillarCap.setMatrixAt(i, m);
      pillarCap.setColorAt(i, col.setRGB(shade, shade, shade));
    });
    pillar.castShadow = pillar.receiveShadow = true;
    pillarCap.castShadow = pillarCap.receiveShadow = true;

    // Moss in the corners where walls meet the floor: scenery only.
    const mossSpots = [];
    for (let s = 0; s < this.squares; s++) {
      const x = s % L.W;
      const y = Math.floor(s / L.W);
      const k = snap[L.cells + s];
      if (k === Cell.Wall || k === Cell.Pillar) continue;
      const nearWall = x === 1 || y === 1 || x === L.W - 2 || y === L.H - 2;
      const lush = this.theme.scenery?.moss ?? 0;
      if ((nearWall && rnd() < 0.45 + lush * 0.4) || rnd() < lush * 0.22) mossSpots.push(s);
    }
    const moss = new THREE.InstancedMesh(new THREE.CircleGeometry(0.32, 10).rotateX(-Math.PI / 2), this.mat.moss, mossSpots.length);
    mossSpots.forEach((s, i) => {
      const x = s % L.W;
      const y = Math.floor(s / L.W);
      const ox = x === 1 ? -0.3 : x === L.W - 2 ? 0.3 : (rnd() - 0.5) * 0.4;
      const oy = y === 1 ? -0.3 : y === L.H - 2 ? 0.3 : (rnd() - 0.5) * 0.4;
      boardToWorld(L.W, L.H, x + ox, y + oy, pos).y = 0.002 + i * 0.00001;
      m.compose(pos, this.q.identity(), this.s.set(0.7 + rnd() * 0.6, 1, 0.5 + rnd() * 0.5));
      moss.setMatrixAt(i, m);
    });
    moss.receiveShadow = true;

    // Growth on the stone: moss cushions on wall and pillar tops and moss
    // hanging down the inner faces of the ring wall, as much as the theme's
    // scenery.moss asks for (the Mossy Upper Workings is the lush one).
    const lush = this.theme.scenery?.moss ?? 0;
    const tufts = [];
    const drapes = [];
    if (lush > 0) {
      // The material carries the moss colour; each clump only varies its light.
      const tint = () => col.setScalar(0.8 + rnd() * 0.45);
      walls.forEach((s) => {
        if (rnd() > lush) return;
        const x = s % L.W;
        const y = Math.floor(s / L.W);
        // Two or three small clumps, so it reads as growth, not a lid.
        for (let k = 1 + Math.floor(rnd() * 2.6); k > 0; k--) {
          boardToWorld(L.W, L.H, x + (rnd() - 0.5) * 0.6, y + (rnd() - 0.5) * 0.6, pos).y = (y === L.H - 1 ? sz.wallHeight * 0.48 : x === 0 || x === L.W - 1 ? sz.wallHeight * (y === L.H - 2 ? 0.7 : y === L.H - 3 ? 0.87 : 1) : sz.wallHeight) - 0.02;
          const r = 0.3 + rnd() * 0.3;
          m.compose(pos, this.q.setFromEuler(this.e.set(0, rnd() * 6.28, 0)), this.s.set(r * (0.9 + rnd() * 0.5), 0.4 + rnd() * 0.5, r));
          tufts.push([m.clone(), tint().clone()]);
        }
        // Hang moss on the face that looks into the arena.
        const ix = x === 0 ? 1 : x === L.W - 1 ? -1 : 0;
        const iy = y === 0 ? 1 : y === L.H - 1 ? -1 : 0;
        if ((ix || iy) && rnd() < 0.8) {
          boardToWorld(L.W, L.H, x + ix * 0.5, y + iy * 0.5, pos).y = sz.wallHeight * (y === L.H - 1 ? 0.3 : 0.55 + rnd() * 0.25);
          const turn = ix ? Math.PI / 2 : 0;
          m.compose(pos, this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.set(0.45 + rnd() * 0.35, 0.45 + rnd() * 0.45, 0.14));
          drapes.push([m.clone(), tint().clone()]);
        }
      });
      pillars.forEach((s) => {
        if (rnd() > lush * 0.9) return;
        boardToWorld(L.W, L.H, (s % L.W) + (rnd() - 0.5) * 0.4, Math.floor(s / L.W) + (rnd() - 0.5) * 0.4, pos).y = sz.pillarHeight - 0.02;
        const r = 0.32 + rnd() * 0.25;
        m.compose(pos, this.q.setFromEuler(this.e.set(0, rnd() * 6.28, 0)), this.s.set(r, 0.4 + rnd() * 0.4, r * (0.8 + rnd() * 0.4)));
        tufts.push([m.clone(), tint().clone()]);
      });
    }
    const tuftGeo = rock(1, 83, 3, 0.4);
    const mossTop = new THREE.InstancedMesh(tuftGeo, this.mat.moss, Math.max(1, tufts.length));
    mossTop.count = tufts.length;
    tufts.forEach(([mm, c], i) => {
      mossTop.setMatrixAt(i, mm);
      mossTop.setColorAt(i, c);
    });
    const mossHang = new THREE.InstancedMesh(rock(1, 89, 3, 0.9), this.mat.moss, Math.max(1, drapes.length));
    mossHang.count = drapes.length;
    drapes.forEach(([mm, c], i) => {
      mossHang.setMatrixAt(i, mm);
      mossHang.setColorAt(i, c);
    });
    mossTop.castShadow = mossTop.receiveShadow = mossHang.receiveShadow = true;

    // The cave beyond the ring wall: a floor, boulders and timber props.
    // Height and big props only outside the play area (art bible).
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), this.mat.ground);
    ground.position.y = -0.16;
    ground.receiveShadow = true;
    const outside = [];
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 10.5 + rnd() * 6;
      const x = Math.cos(a) * r * 1.15;
      const z = Math.sin(a) * r * 0.95;
      if (Math.abs(x) < L.W / 2 + 0.6 && Math.abs(z) < L.H / 2 + 0.6) continue;
      outside.push([x, z, 0.6 + rnd() * 1.4, rnd()]);
    }
    const boulders = new THREE.InstancedMesh(rock(1, 97, 2, 0.85), this.mat.wall, outside.length);
    outside.forEach(([x, z, k, r], i) => {
      m.compose(pos.set(x, -0.16, z), this.q.setFromEuler(this.e.set(0, r * 6.28, 0)), this.s.set(k, k * (0.6 + r * 0.6), k));
      boulders.setMatrixAt(i, m);
      // Kept dark: the cave beyond the wall is the lowest value band, so
      // the board is what the eye finds first (art bible "Readability").
      const shade = 0.42 + r * 0.2;
      boulders.setColorAt(i, col.setRGB(shade, shade, shade));
    });
    boulders.castShadow = boulders.receiveShadow = true;
    // Terrace, lamp posts and the zone's own props (render/scenery.js).
    this.scenery?.dispose();
    this.scenery = buildScenery({
      L,
      theme: this.theme,
      glowMap: this.mat.glow.map,
      camera: this.stage.camera,
      quality: this.stage.quality,
      wallMat: this.mat.wall,
      timberMat: this.mat.timber,
      rockMat: this.mat.rock,
    });
    // The grout bed the tiles sit in (address-all lane legibility).
    const grout = new THREE.Mesh(new THREE.PlaneGeometry(L.W + 0.4, L.H + 0.4).rotateX(-Math.PI / 2), this.mat.grout);
    grout.position.y = -0.1;
    grout.receiveShadow = true;
    g.add(tile, wall, wallCap, pillar, pillarCap, moss, mossTop, mossHang, ground, boulders, grout, this.scenery.group);
    this.static = g;
    this.group.add(g);
    // Drawing cost only, nothing on screen changes (render/perf.js).
    settleInstanceColours(this.group);
    if (this.stage.key) trimShadowCasters(g, this.stage.key);
    this.stage.warm?.(); // build every shader before it is needed
    this.built = true;
  }

  /**
   * Draws one frame.
   * @param {Int32Array} prev snapshot before the last tick
   * @param {Int32Array} cur snapshot after it
   * @param {number} alpha 0..1 between them
   * @param {number} time seconds, for flicker and bob only
   */
  update(prev, cur, alpha, time) {
    if (!this.built) this.buildStatic(cur);
    this.scenery?.tick(time);
    const L = this.L;
    const Ly = this.layers;
    for (const l of this.layerList) l.begin();
    const m = this.m;
    const pos = this.p;
    const q = this.q;
    const p2 = this.p2;
    const k3 = this.k;
    const col = this.c;
    const tick = cur[0];
    const glowFrom = this.tokens.motion.dangerGlowFromTicks;

    for (let s = 0; s < this.squares; s++) {
      const k = cur[L.cells + s];
      const x = s % L.W;
      const y = (s - x) / L.W;
      // Stable per-square looks: a turn and a shade from the square number.
      const h = ((s * 2654435761) >>> 0) / 4294967296;
      const turn = h * Math.PI * 2;
      const shade = 0.92 + ((h * 7) % 1) * 0.2;
      if (k === Cell.Rock || k === Cell.Ore || k === Cell.Barrel) this.kindBefore[s] = k;
      boardToWorld(L.W, L.H, x, y, pos);
      // A soft dark footprint under every solid square grounds it.
      const foot = k === Cell.Rock || k === Cell.Ore ? 1.22 : k === Cell.Pillar ? 1.2 : k === Cell.Barrel ? 1.0 : k === Cell.Filled ? 1.3 : k === Cell.Cracking ? 0.9 : 0;
      if (foot) {
        m.compose(p2.set(pos.x, 0.004, pos.z), q.identity(), k3.set(foot, 1, foot));
        Ly.contact.add(m);
      }
      switch (k) {
        case Cell.Rock:
        case Cell.Ore: {
          // Quarter turns only: a block keeps its square footprint.
          q.setFromAxisAngle(this.up, Math.floor(h * 4) * (Math.PI / 2));
          m.compose(pos, q, k3.set(1, 0.94 + ((h * 13) % 1) * 0.12, 1));
          (k === Cell.Ore ? Ly.ore : Ly.rock).add(m, col.copy(this.rockColour).multiplyScalar(shade));
          if (k === Cell.Ore) {
            // Emberstone flecks showing through the rock's faces.
            for (let j = 0; j < 3; j++) {
              const a = turn + j * 2.1;
              const c = Math.cos(a);
              const sn = Math.sin(a);
              const r = 0.43; // out on the boulder's face
              p2.set(pos.x + c * r, 0.28 + j * 0.15, pos.z + sn * r);
              m.compose(p2, q.setFromEuler(this.e.set(a, a * 0.7, 0)), k3.set(1, 1.5, 1));
              Ly.oreGem.add(m);
            }
          }
          break;
        }
        case Cell.Barrel: {
          q.setFromAxisAngle(this.up, turn);
          m.compose(pos, q, k3.setScalar(1));
          Ly.barrel.add(m, col.copy(this.barrelColour).multiplyScalar(shade));
          Ly.lid.add(m, col.copy(this.barrelColour).multiplyScalar(0.62 * shade));
          Ly.hoop.add(m);
          break;
        }
        case Cell.Cracking: {
          // Breaking up: a few chunks, tilted and settling.
          const was = this.kindBefore[s];
          const base = was === Cell.Barrel ? this.barrelColour : this.rockColour;
          for (let j = 0; j < 2; j++) {
            const a = turn + j * 3.1;
            q.setFromEuler(this.e.set(0.4 + j * 0.5, a, 0.3));
            m.compose(p2.set(pos.x + Math.cos(a) * 0.18, 0, pos.z + Math.sin(a) * 0.18), q, k3.set(1, 0.8, 1));
            Ly.rubble.add(m, col.copy(base).multiplyScalar(0.7 * shade));
          }
          break;
        }
        case Cell.Filled: {
          q.setFromAxisAngle(this.up, turn);
          m.compose(pos, q, k3.set(1.05, 1.1, 1.05));
          Ly.boulder.add(m, col.copy(this.wallColour).multiplyScalar(0.9 + h * 0.2));
          break;
        }
        default:
          break;
      }
      if (k === Cell.Floor) {
        const kd = cur[L.kit + s];
        if (kd !== Kit.None) {
          // Out of the barrel with a pop, then a slow bob and turn over a
          // ring and a soft column of light in the kit's own colour, so a
          // pickup is found at a glance (art bible "Kit").
          if (this.kitSince[s] < 0) this.kitSince[s] = time;
          const age = time - this.kitSince[s];
          const pop = age >= 0.4 ? 1 : backOut(age / 0.4);
          const bob = 0.34 + Math.sin(time * 2.4 + h * 6) * 0.05;
          q.setFromAxisAngle(this.up, time * 1.1 + turn);
          m.compose(p2.set(pos.x, bob * Math.min(1, pop + 0.2), pos.z), q, k3.setScalar(1.5 * pop));
          if (kd === Kit.Satchel) {
            Ly.satchel.add(m);
            Ly.satchelTrim.add(m);
          } else if (kd === Kit.Horn) {
            Ly.horn.add(m);
            Ly.hornTrim.add(m);
          } else {
            Ly.boots.add(m);
            Ly.bootsTrim.add(m);
          }
          const tint = this.kitColour[kd] ?? this.accent;
          const breathe = 0.8 + 0.2 * Math.sin(time * 3 + h * 6);
          m.compose(p2.set(pos.x, 0.012, pos.z), q.identity(), k3.set(1.05, 1, 1.05));
          Ly.kitGlow.add(m, col.copy(tint).multiplyScalar(0.55 * breathe));
          q.setFromAxisAngle(this.up, -time * 0.8);
          const r = 0.85 + 0.15 * pop;
          m.compose(p2.set(pos.x, 0.016, pos.z), q, k3.set(r, 1, r));
          Ly.kitRing.add(m, col.copy(tint).multiplyScalar(0.9 * breathe));
          // Tall enough to show over a pillar standing in front of it.
          m.compose(p2.set(pos.x, 0.02, pos.z), q.identity(), k3.set(1, 1.3 + 0.1 * breathe, 1));
          Ly.kitBeam.add(m, col.copy(tint).multiplyScalar(0.5 * pop));
        } else this.kitSince[s] = -1;
      } else {
        this.kitSince[s] = -1;
      }
      const f = cur[L.flame + s];
      if (f > 0) {
        const life = f / L.flameTicks;
        const flick = 0.85 + 0.15 * Math.sin(time * 31 + s * 1.7);
        q.setFromAxisAngle(this.up, time * 0.7 + turn);
        m.compose(p2.set(pos.x, 0.02, pos.z), q, k3.set(0.95, (0.45 + 0.75 * life) * flick, 0.95));
        Ly.flame.add(m, col.copy(this.danger).lerp(this.hot, 0.35 * life).multiplyScalar(1.2));
        m.compose(p2.set(pos.x, 0.02, pos.z), q.identity(), k3.set(1.5, 1, 1.5));
        Ly.flameFloor.add(m, col.copy(this.danger).multiplyScalar(1.0 * life + 0.3));
      } else {
        const d = cur[L.danger + s];
        if (d >= 0 && d <= glowFrom && k !== Cell.Wall && k !== Cell.Pillar && k !== Cell.Filled) {
          // Brighter and quicker as the fuse runs down (art bible).
          const near = 1 - d / glowFrom;
          const pulse = 0.75 + 0.25 * Math.sin(time * (4 + near * 14));
          m.compose(p2.set(pos.x, 0.006, pos.z), q.identity(), k3.set(1.25, 1, 1.25));
          Ly.warn.add(m, col.copy(this.danger).multiplyScalar((0.2 + 0.65 * near * near) * pulse));
        }
      }
    }

    // Cave-in: each trembling square shows the boulder coming down over it.
    const caveT = tick + alpha;
    for (let n = 0; n < this.cave.length; n++) {
      const start = L.caveInStart + n * L.caveInEvery;
      if (start > caveT) break;
      const t = (caveT - start) / L.caveInWarn;
      if (t >= 1) continue;
      const s = this.cave[n];
      const x = s % L.W;
      boardToWorld(L.W, L.H, x, (s - x) / L.W, pos);
      const yDrop = 5.5 * (1 - t * t);
      q.setFromEuler(this.e.set(t * 3, t * 2, 0));
      m.compose(p2.set(pos.x + Math.sin(time * 40) * 0.02 * t, yDrop, pos.z), q, k3.setScalar(1));
      Ly.falling.add(m, col.copy(this.wallColour));
      m.compose(p2.set(pos.x, 0.01, pos.z), q.identity(), k3.set(0.4 + t * 0.7, 1, 0.4 + t * 0.7));
      Ly.fallShadow.add(m);
    }

    // Charges: slide smoothly between snapshots; the spark is the owner's
    // lantern colour until the last 20 ticks, then the danger colour, pulsing.
    const fast = this.tokens.motion.fuseFastPulseLastTicks;
    for (let c = 0; c < L.maxCharges4; c++) {
      const b = charge(cur, L, c, this.chB);
      if (!b.live) continue;
      const a = charge(prev, L, c, this.chA);
      const fx = a.live && a.owner === b.owner ? a.x + (b.x - a.x) * alpha : b.x;
      const fy = a.live && a.owner === b.owner ? a.y + (b.y - a.y) * alpha : b.y;
      boardToWorld(L.W, L.H, fx / L.sub, fy / L.sub, pos);
      const late = b.fuse <= fast;
      const swell = late ? 1 + 0.08 * Math.max(0, Math.sin(time * 30)) : 1 + 0.02 * Math.sin(time * 6);
      q.setFromAxisAngle(this.up, (c * 0.9) % 6.28);
      m.compose(pos, q, k3.setScalar(1.25 * swell));
      Ly.paper.add(m);
      Ly.band.add(m);
      Ly.fuse.add(m);
      const tip = p2.copy(this.chargeSparkAt).multiplyScalar(1.25 * swell).applyQuaternion(q).add(pos);
      const owner = this.lantern[b.owner] ?? this.lantern[0];
      const flick = 0.7 + 0.3 * Math.sin(time * (late ? 40 : 18) + c);
      for (let j = 0; j < 2; j++) {
        const size = (late ? 0.68 : 0.46) * flick * (j ? 0.55 : 1);
        m.compose(tip, this.stage.camera.quaternion, k3.setScalar(size));
        Ly.spark.add(m, col.copy(late ? this.danger : owner).multiplyScalar(j ? 2 : 1.2));
      }
    }

    for (const l of this.layerList) l.end();
  }
}

function mergeAll(parts, into) {
  let count = 0;
  for (const p of parts) count += p.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const idx = [];
  let off = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, off * 3);
    uv.set(p.attributes.uv.array, off * 2);
    for (const i of p.index.array) idx.push(i + off);
    off += p.attributes.position.count;
  }
  into.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  into.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  into.setIndex(idx);
  return into;
}

/** Two crossed upright quads: a soft column of light from any side. */
function beamCross() {
  const a = new THREE.PlaneGeometry(0.6, 1.5).translate(0, 0.75, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  return mergeAll([a, b], new THREE.BufferGeometry());
}

/** Ease out with a small overshoot, for things that pop into place. */
function backOut(t) {
  const c = 1.7;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}
