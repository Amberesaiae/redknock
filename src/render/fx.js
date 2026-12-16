// fx.js is the cosmetic layer: dust, sparks, the knock's dust ring, grit from
// the roof, and the theme's weather (art bible "Effects"). It reacts to
// events the rules already decided (sim/events.js) and may use Math.random,
// because nothing here is ever read back by the rules (05-client.md 5.6).

import * as THREE from "three";
import { boardToWorld } from "./scene.js";

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 tint;
  varying float vAlpha;
  varying vec3 vTint;
  uniform float scale;
  void main() {
    vAlpha = alpha;
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float soft = pow(1.0 - r, 1.6);
    gl_FragColor = vec4(vTint, vAlpha * soft);
  }`;

class Particles {
  constructor(max, blending) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.tint = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("tint", new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { scale: { value: 400 } },
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  /** Adds one particle; the oldest is replaced when full. */
  emit(x, y, z, vx, vy, vz, colour, size, life, grav = -3, grow = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const o = i * 3; // written field by field: no array per particle
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.tint[o] = colour.r;
    this.tint[o + 1] = colour.g;
    this.tint[o + 2] = colour.b;
    this.size0[i] = size;
    this.life[i] = life;
    this.age[i] = 0;
    this.grav[i] = grav;
    this.grow[i] = grow;
  }
  update(dt) {
    const drag = Math.exp(-dt * 2.2);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.life[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      const o = i * 3;
      this.vel[o + 1] += this.grav[i] * dt;
      this.vel[o] *= drag;
      this.vel[o + 2] *= drag;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      if (this.pos[o + 1] < 0.02) {
        // Heavy bits (chips, grit) land and bounce once; dust just settles.
        this.pos[o + 1] = 0.02;
        if (this.vel[o + 1] < -1.5) {
          this.vel[o + 1] *= -0.28;
          this.vel[o] *= 0.5;
          this.vel[o + 2] *= 0.5;
        } else this.vel[o + 1] = 0;
      }
      this.pos[o + 2] += this.vel[o + 2] * dt;
      this.size[i] = this.size0[i] * (1 + this.grow[i] * t);
      this.alpha[i] = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.tint.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
  }
}

export class Effects {
  /** @param {import("./scene.js").Stage} stage @param {object} L */
  constructor(stage, L) {
    this.stage = stage;
    this.L = L;
    this.dust = new Particles(900, THREE.NormalBlending);
    this.sparks = new Particles(700, THREE.AdditiveBlending);
    stage.scene.add(this.dust.points, this.sparks.points);
    this.v = new THREE.Vector3();
    this.c = new THREE.Color();
    this.amount = 1; // 0.35 with reduced motion
    this.weatherAcc = 0;
  }

  setTheme(th, tokens) {
    this.theme = th;
    this.dustColour = new THREE.Color(th.palette.rock).lerp(new THREE.Color(0xe8dcc8), 0.35);
    this.danger = new THREE.Color(tokens.core.danger);
    this.ore = new THREE.Color(tokens.core.ore);
    this.accent = new THREE.Color(th.accent);
    this.barrel = new THREE.Color(th.palette.barrel);
    this.rock = new THREE.Color(th.palette.rock);
    this.lantern = tokens.core.lantern.map((c) => new THREE.Color(c));
    const kg = tokens.core.kitGlow;
    this.kitGlow = kg ? [this.accent, new THREE.Color(kg.satchel), new THREE.Color(kg.horn), new THREE.Color(kg.boots)] : [this.accent];
    this.chip ??= new THREE.Color();
  }

  /** Fewer particles; the camera's own switch is set by the stage. */
  setReducedMotion(on) {
    this.amount = on ? 0.35 : 1;
  }

  at(square) {
    const L = this.L;
    const x = square % L.W;
    return boardToWorld(L.W, L.H, x, (square - x) / L.W, this.v);
  }

  puff(sq, n, colour, { up = 1, spread = 1, size = 0.35, life = 0.9, grow = 1.8 } = {}) {
    const p = this.at(sq);
    n = Math.max(1, Math.round(n * this.amount));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.4 + Math.random()) * spread;
      this.dust.emit(p.x + Math.cos(a) * 0.2, 0.1 + Math.random() * 0.2, p.z + Math.sin(a) * 0.2, Math.cos(a) * s, (0.4 + Math.random()) * up, Math.sin(a) * s,
        this.c.copy(colour).multiplyScalar(0.85 + Math.random() * 0.3), size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), -0.6, grow);
    }
  }

  spark(sq, n, colour, { up = 2.5, spread = 1.6, size = 0.09, life = 0.5, y = 0.3 } = {}) {
    const p = this.at(sq);
    n = Math.max(1, Math.round(n * this.amount));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * spread;
      this.sparks.emit(p.x, y, p.z, Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s,
        this.c.copy(colour).multiplyScalar(1.5), size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.8), -6);
    }
  }

  /** @param {import("../sim/events.js").GameEvent[]} events */
  react(events) {
    for (const e of events) {
      switch (e.kind) {
        case "burst":
          this.ring(e.square);
          this.spark(e.square, 16, this.danger, { up: 3, spread: 2.4 });
          this.chips(e.square, 6, this.rock, 2.6);
          break;
        case "flame":
          this.puff(e.square, 2, this.dustColour, { spread: 0.8, size: 0.4 });
          this.spark(e.square, 2, this.danger, { spread: 0.8 });
          break;
        case "crack":
          this.puff(e.square, 6, this.rock, { up: 2, spread: 1.4, size: 0.22, life: 0.7, grow: 0.6 });
          this.chips(e.square, 9, this.rock, 2.2);
          break;
        case "barrel":
          this.puff(e.square, 6, this.barrel, { up: 2, spread: 1.4, size: 0.2, life: 0.7, grow: 0.4 });
          this.chips(e.square, 10, this.barrel, 2.4);
          break;
        case "ore":
          this.puff(e.square, 5, this.rock, { up: 2, spread: 1.2, size: 0.22, life: 0.7, grow: 0.6 });
          this.chips(e.square, 7, this.rock, 2.2);
          this.spark(e.square, 12, this.ore, { up: 3, spread: 1.4, life: 0.9 });
          break;
        case "pickup":
          // A fountain in the kit's own colour, up out of its beacon; a
          // rival's is smaller, so the player's own pickup stands out.
          this.spark(e.square, e.gnome > 0 ? 8 : 18, this.kitGlow[e.count] ?? this.accent, { up: 3.2, spread: 0.9, life: 0.9, y: 0.3, size: 0.11 });
          if (e.gnome <= 0) this.puff(e.square, 4, this.kitGlow[e.count] ?? this.accent, { up: 1.4, spread: 0.5, size: 0.3, life: 0.6, grow: 1.2 });
          break;
        case "knock":
          this.spark(e.square, 10, this.knockColour ??= new THREE.Color(0xf2e2b0), { up: 2.5, spread: 1.2, life: 0.9, y: 0.8 });
          break;
        case "out":
          this.puff(e.square, 10, this.dustColour, { up: 1.2, spread: 1.2, size: 0.45, life: 1.2 });
          break;
        case "cave":
          this.puff(e.square, 14, this.dustColour, { up: 1.6, spread: 1.8, size: 0.55, life: 1.4 });
          this.chips(e.square, 8, this.rock, 1.4);
          break;
        case "tremble": {
          const p = this.at(e.square);
          for (let i = 0; i < Math.round(6 * this.amount); i++) {
            this.dust.emit(p.x + (Math.random() - 0.5) * 0.8, 4 + Math.random(), p.z + (Math.random() - 0.5) * 0.8, 0, -1, 0, this.dustColour, 0.12, 1.4, -4, 0);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /**
   * Chips of rock or stave thrown up and falling hard: they give a break
   * its weight. Dark, small and short-lived, from the dust pool.
   */
  chips(sq, n, colour, up) {
    const p = this.at(sq);
    n = Math.max(1, Math.round(n * this.amount));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 1.6;
      this.dust.emit(p.x + Math.cos(a) * 0.15, 0.25 + Math.random() * 0.35, p.z + Math.sin(a) * 0.15, Math.cos(a) * s, up * (0.6 + Math.random() * 0.7), Math.sin(a) * s,
        this.chip.copy(colour).multiplyScalar(0.45 + Math.random() * 0.3), 0.07 + Math.random() * 0.06, 0.55 + Math.random() * 0.35, -11, -0.3);
    }
  }

  /**
   * A footfall: a small puff of floor dust kicked out round the boots.
   * weight 0..1 (a settling stop is lighter); boots kick up a spark of grit.
   * @param {THREE.Vector3} pos where the gnome stands (world)
   */
  step(pos, weight) {
    if (!this.dustColour) return;
    const n = Math.max(1, Math.round((2 + weight * 2) * this.amount));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.25 + Math.random() * 0.35;
      this.dust.emit(pos.x + Math.cos(a) * 0.12, 0.04, pos.z + Math.sin(a) * 0.12, Math.cos(a) * s, 0.25 + Math.random() * 0.3, Math.sin(a) * s,
        this.c.copy(this.dustColour).multiplyScalar(0.9 + Math.random() * 0.2), (0.13 + Math.random() * 0.08) * (0.7 + 0.3 * weight), 0.38 + Math.random() * 0.2, -0.4, 1.6);
    }
  }

  /** The knock's dust ring: pale dust rolling outward along the floor. */
  ring(sq) {
    const p = this.at(sq);
    const n = Math.round(24 * this.amount);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.dust.emit(p.x, 0.12, p.z, Math.cos(a) * 3.2, 0.3, Math.sin(a) * 3.2, this.dustColour, 0.38, 0.75, -0.2, 1.4);
    }
  }

  /** Ambient weather from the theme, a few particles a second. */
  weather(dt) {
    const th = this.theme;
    if (!th) return;
    const rate = { none: 0, grit: 5, drips: 4, snow: 14, embers: 6 }[th.weather] ?? 0;
    this.weatherAcc += dt * rate * this.amount;
    const L = this.L;
    while (this.weatherAcc >= 1) {
      this.weatherAcc -= 1;
      const x = (Math.random() - 0.5) * (L.W + 6);
      const z = (Math.random() - 0.5) * (L.H + 4);
      if (th.weather === "embers") {
        this.sparks.emit(x, 0.1, z, (Math.random() - 0.5) * 0.3, 0.6 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, this.c.copy(this.accent).multiplyScalar(0.8), 0.07, 3.5, 0.05);
      } else if (th.weather === "snow") {
        this.dust.emit(x, 6, z, (Math.random() - 0.5) * 0.4, -0.7, (Math.random() - 0.5) * 0.2, this.c.set(0xf4f8ff), 0.1, 8, 0, 0);
      } else if (th.weather === "drips") {
        this.sparks.emit(x, 5, z, 0, -2, 0, this.c.copy(this.accent).multiplyScalar(0.6), 0.05, 2.2, -6);
      } else {
        this.dust.emit(x, 5.5, z, 0, -0.8, 0, this.dustColour, 0.06, 5, -0.4, 0);
      }
    }
  }

  update(dt, height) {
    this.dust.material.uniforms.scale.value = this.sparks.material.uniforms.scale.value = height * 0.9;
    this.weather(dt);
    this.dust.update(dt);
    this.sparks.update(dt);
  }
}
