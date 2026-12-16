// feel.js gives a walking gnome its weight: footfalls counted from the
// ground it covers, a bob and a squash timed to them, and a lean into a
// start that settles back past upright on a stop (05-client.md 5.6). It is
// layered on top of the drawn position and never moves it: the player's
// gnome stays exactly where motion.js puts it, with no lag added. Looks
// only; the rules never read any of it.

/** Footfalls a square: two short gnome steps. At the rules' walking pace
 * (10 ticks a square at 20 a second) that is four a second; knocked silly,
 * at half pace, two a second. */
export const STEPS_PER_SQUARE = 2;
/** A frame that moves a gnome further than this (squares) is a jump, not a step. */
export const JUMP_SQUARES = 0.6;
/** How far a gnome leans into its walk (radians) and how the lean springs. */
export const LEAN = 0.15;
export const LEAN_STIFFNESS = 170;
export const LEAN_DAMPING = 0.42; // under 1 overshoots: a lean in, a rock back on a stop

/**
 * Counts footfalls from distance walked, so steps land with the ground
 * covered at any pace and any frame rate.
 */
export class Stride {
  /** @param {number} [perSquare] footfalls a square: a gnome's own cadence
   * (render/personality.js), never its speed. */
  constructor(perSquare = STEPS_PER_SQUARE) {
    this.perSquare = perSquare;
    this.steps = 0; // whole part: footfalls so far; fraction: how far into this step
    this.since = 0; // squares walked since the last footfall
  }
  reset() {
    this.steps = 0;
    this.since = 0;
  }
  /**
   * Walks `squares` further. Returns how many feet came down (0 or 1 at
   * any sane frame rate; more only on a very long frame).
   */
  advance(squares) {
    if (!(squares > 0) || squares > JUMP_SQUARES) return 0;
    // A hair of slack, so a step that lands exactly on a footfall after
    // many small frames counts on that frame, not the next.
    const before = Math.floor(this.steps + 1e-6);
    this.steps += squares * this.perSquare;
    const fell = Math.floor(this.steps + 1e-6) - before;
    this.since = fell ? 0 : this.since + squares;
    return fell;
  }
  /**
   * The gnome stopped. Returns true when it stopped mid-stride far enough
   * that its feet come down together (a settling step), and starts the next
   * walk from a planted foot.
   */
  stop() {
    const mid = this.since >= 0.18 / this.perSquare;
    this.steps = Math.ceil(this.steps - 1e-6);
    this.since = 0;
    return mid;
  }
  /** How far into the current step, 0 (foot down) to 1 (next foot down). */
  get phase() {
    return this.steps - Math.floor(this.steps);
  }
  /** Height of the bob, 0 on a footfall and 1 mid-stride. */
  get lift() {
    return Math.sin(this.phase * Math.PI);
  }
  /** Walk-cycle angle for the bones (character.js swings the legs by its
   * sine): a foot is furthest out, landing, on each footfall, and the legs
   * pass each other mid-stride, at the top of the bob. */
  get angle() {
    return (this.steps - 0.5) * Math.PI;
  }
}

/**
 * A damped spring toward a target lean: forward into a walk, back to
 * upright on a stop, overshooting a little each way so the gnome rocks.
 */
export class Lean {
  constructor() {
    this.angle = 0;
    this.speed = 0;
  }
  reset() {
    this.angle = this.speed = 0;
  }
  /** @param {number} target radians @param {number} dt seconds */
  update(target, dt) {
    const k = LEAN_STIFFNESS;
    const c = 2 * LEAN_DAMPING * Math.sqrt(k);
    // Fixed small steps keep the spring steady at any frame rate.
    let left = Math.min(Math.max(dt, 0), 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      this.speed += (k * (target - this.angle) - c * this.speed) * h;
      this.angle += this.speed * h;
      left -= h;
    }
    return this.angle;
  }
}
