// camera.js gives the fixed camera its moments: a small, short push-in on
// the few beats that matter (a big chain, the player knocked silly, the
// cave-in starting, the end of the run) and a small shake on knocks, sized
// by the knock (05-client.md 5.6). Clarity first: the board stays where the
// player reads it, and a moment is a nudge, not a cut. It reads the events the rules already decided (sim/events.js) and
// the snapshots around them; nothing here is ever read back by the rules,
// and Math.random only picks a shake's direction.
//
// The camera never turns: a moment only moves it a little closer along its
// own line of sight and leans the aim toward what happened, so up stays up
// and the controls feel the same. The stage keeps the player's own gnome in
// the frame (Stage.render), and with reduced motion or "Reduce flashes and
// shake" every moment and every shake is off.

import { gnome, charge } from "../sim/snapshot.js";

/**
 * The moments. zoom: fraction of the camera's distance it moves in at the
 * peak. aim: how far the aim leans from the board's middle toward the focus.
 * rise, hold, fall: seconds. rank breaks ties: a higher rank is never cut
 * short by a lower one.
 */
export const MOMENTS = Object.freeze({
  chain: { zoom: 0.05, aim: 0.2, rise: 0.14, hold: 0.12, fall: 0.45, rank: 2 },
  silly: { zoom: 0.06, aim: 0.22, rise: 0.12, hold: 0.15, fall: 0.45, rank: 3 },
  cave: { zoom: 0.04, aim: 0.08, rise: 0.35, hold: 0.25, fall: 0.6, rank: 2 },
  end: { zoom: 0.07, aim: 0.25, rise: 0.8, hold: Infinity, fall: 1, rank: 5 },
});
/** Most a moment ever pushes in, extra for a long chain included (a
 * fraction of the camera's distance; docs/art-bible.md "Readability"). */
export const MAX_PUSH = 0.07;

/** A chain is this many charges going off one after another, or more. */
export const CHAIN_MOMENT = 4;
/** Ticks between two bursts of one chain at most (a front runs one square a
 * tick and reach tops out at 6, plus slack for a charge sliding into fire). */
export const CHAIN_GAP_TICKS = 8;
/** Most the camera may shake, in world units, at full trauma: about 9 px at
 * 1280x800 (the stage's camera shows about 66 px a unit at the board). */
export const SHAKE_MAX = 0.13;
/** Trauma, 0..1, that a knock may add at most; an ordinary knock adds far less. */
export const KNOCK_TRAUMA_MAX = 0.6;

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Height of a moment's curve at t seconds after it began (0 to 1). */
export function envelope(m, t) {
  if (t < 0) return 0;
  if (t < m.rise) return smooth(t / m.rise);
  if (t < m.rise + m.hold) return 1;
  return 1 - smooth((t - m.rise - m.hold) / m.fall);
}

/** How much a knock shakes, 0 to 1: bigger reach and nearer the player
 * shake more. reach is the owner's reach (2 to 6); far is in squares. */
export function knockTrauma(reach, far) {
  const size = 0.25 + 0.04 * Math.max(0, reach - 2);
  return size / (1 + Math.max(0, far) * 0.12);
}

export class Director {
  /**
   * @param {object} L rules layout (W, H, sub, tps, runTicks, caveInStart)
   */
  constructor(L) {
    this.L = L;
    this.reduced = false;
    this.scale = 1; // the attract game behind the title moves the camera less
    this.focus = { x: 0, z: 0 }; // eased aim, world units
    this.reset();
  }

  reset() {
    this.moment = null;
    this.t = 0;
    this.trauma = 0;
    this.punch = 0;
    this.clock = 0;
    this.chainLen = 0;
    this.chainTick = -1e9;
    this.chainSeen = 0; // chain length already shown
    this.chainX = 0;
    this.chainZ = 0;
    this.want = { x: 0, z: 0 };
    this.focus.x = this.focus.z = 0;
    this.zoom = 0;
    this.aim = 0;
    this.extra = 0; // a longer chain pushes in a little further
    this.shakeX = this.shakeY = this.shakeZ = 0;
    this.fired = []; // names of moments started since the last reset (tests, debugging)
  }

  /** Reduced motion or "Reduce flashes and shake": no moments, no shake. */
  setReduced(on) {
    this.reduced = !!on;
    if (on) {
      this.moment = null;
      this.trauma = this.punch = 0;
    }
  }

  /** World x, z of a square's middle. */
  world(square, out) {
    const L = this.L;
    const x = square % L.W;
    out.x = x - (L.W - 1) / 2;
    out.z = (square - x) / L.W - (L.H - 1) / 2;
    return out;
  }

  /** Starts a moment unless a stronger one is on screen. */
  start(name, x, z) {
    this.fired.push(name);
    if (this.fired.length > 32) this.fired.shift();
    if (this.reduced) return;
    const m = MOMENTS[name];
    const cur = this.moment;
    if (cur) {
      const now = envelope(cur, this.t) * cur.zoom;
      if (cur.rank > m.rank && now > 0.02) return;
      if (cur.rank === m.rank && now > m.zoom && cur !== m) return;
    }
    this.moment = m;
    this.t = cur === m && this.t < m.rise + m.hold ? Math.min(this.t, m.rise) : 0;
    this.want.x = x;
    this.want.z = z;
  }

  /** Adds shake (0 to 1); it fades on its own. */
  shake(amount, punch = 0) {
    if (this.reduced) return;
    this.trauma = Math.min(1, this.trauma + amount);
    this.punch = Math.min(1, this.punch + punch);
  }

  /**
   * Reacts to one tick's events.
   * @param {import("../sim/events.js").GameEvent[]} events
   * @param {Int32Array} prev snapshot before the tick
   * @param {Int32Array} cur snapshot after it
   * @param {{x:number, z:number}} player where the player's gnome is drawn
   */
  react(events, prev, cur, player) {
    const L = this.L;
    const tick = cur[0];
    const p = this._p ??= { x: 0, z: 0 };
    for (const e of events) {
      switch (e.kind) {
        case "burst": {
          // A charge that goes off with fuse to spare was set off by fire:
          // part of a chain. One that ran its fuse out starts a new chain.
          const ch = charge(prev, L, e.slot, (this._ch ??= {}));
          const chained = ch.live && ch.fuse > 1;
          this.world(e.square, p);
          if (chained && tick - this.chainTick <= CHAIN_GAP_TICKS) {
            this.chainLen++;
          } else if (chained) {
            this.chainLen = 2; // its lighter went off out of our sight
            this.chainSeen = 0;
            this.chainX = this.chainZ = 0;
          } else if (tick === this.chainTick) {
            this.chainLen++; // two fuses ending on one tick read as one big knock
          } else {
            this.chainLen = 1;
            this.chainSeen = 0;
            this.chainX = this.chainZ = 0;
          }
          this.chainTick = tick;
          this.chainX += p.x;
          this.chainZ += p.z;
          const n = Math.max(1, this.chainLen);
          if (this.chainLen >= CHAIN_MOMENT && this.chainLen > this.chainSeen) {
            this.chainSeen = this.chainLen;
            this.start("chain", this.chainX / n, this.chainZ / n);
            if (this.moment === MOMENTS.chain) this.extra = Math.min(MAX_PUSH - MOMENTS.chain.zoom, (this.chainLen - CHAIN_MOMENT) * 0.005);
          }
          const owner = ch.live ? ch.owner : e.gnome;
          const reach = owner >= 0 && owner < L.gnomeCount ? gnome(cur, L, owner).reach : 2;
          const far = Math.hypot(p.x - player.x, p.z - player.z);
          // Each knock of a chain adds a little; the total stays capped.
          this.shake(Math.min(KNOCK_TRAUMA_MAX, knockTrauma(reach, far) * (1 + 0.1 * Math.min(4, this.chainLen - 1))));
          break;
        }
        case "knock":
          // Only the player's own gnome knocked silly moves the camera;
          // a rival's knock already shook it as a burst.
          if (e.gnome === 0) {
            this.world(e.square, p);
            this.start("silly", p.x, p.z);
            this.shake(0.3, 0.5);
          }
          break;
        case "cave":
          // Falling rock: a faint tremor, only when it lands near the player.
          this.world(e.square, p);
          this.shake(0.06 / (1 + Math.hypot(p.x - player.x, p.z - player.z) * 0.3));
          break;
        case "end":
          this.start("end", player.x, player.z);
          break;
        default:
          break;
      }
    }
    if (tick === L.caveInStart) {
      this.start("cave", 0, 0);
      this.shake(0.25);
    }
  }

  /**
   * Advances the camera's motion; read zoom, aim, focus and shake after.
   * @param {number} dt seconds since the last frame
   */
  update(dt) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.clock += dt;
    const m = this.moment;
    let k = 0;
    if (m) {
      this.t += dt;
      k = envelope(m, this.t);
      if (this.t > m.rise + m.hold + m.fall) {
        this.moment = null;
        this.extra = 0;
        k = 0;
      }
    }
    const s = this.reduced ? 0 : this.scale;
    this.zoom = m ? k * (m.zoom + (m === MOMENTS.chain ? this.extra : 0)) * s : 0;
    this.aim = m ? k * m.aim * s : 0;
    // The aim eases toward the focus instead of jumping to it.
    const ease = 1 - Math.exp(-dt * 7);
    this.focus.x += (this.want.x - this.focus.x) * ease;
    this.focus.z += (this.want.z - this.focus.z) * ease;
    // Shake: in step with trauma (a small knock a couple of pixels, the
    // biggest under ten); smooth noise from a few sines instead of white
    // noise, so it reads as a jolt, not a jitter.
    const tr = Math.min(1, this.trauma) * SHAKE_MAX * s;
    const c = this.clock;
    this.shakeX = tr * (Math.sin(c * 47.3 + 1.1) * 0.6 + Math.sin(c * 83.9) * 0.4);
    this.shakeY = tr * 0.5 * (Math.sin(c * 59.1 + 2.3) * 0.6 + Math.sin(c * 97.7 + 0.4) * 0.4);
    this.shakeZ = tr * (Math.sin(c * 41.7 + 4.2) * 0.6 + Math.sin(c * 77.3 + 1.7) * 0.4);
    // Punch: a quick small push in and back, only when the player's own
    // gnome is knocked silly, on top of its moment.
    this.zoom += this.punch * this.punch * 0.012 * s;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    this.punch *= Math.exp(-dt * 14);
    if (this.punch < 1e-3) this.punch = 0;
  }

  /** True while anything moves the camera off its resting place. */
  get active() {
    return this.zoom > 1e-4 || this.trauma > 1e-4 || this.aim > 1e-4;
  }
}
