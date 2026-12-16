// motion.js decides where to draw the player's gnome between two ticks
// (05-client.md 5.3, 5.6). Plain interpolation draws the gnome between the
// last two snapshots, so the picture always runs one whole tick (50 ms, a
// tenth of a square) behind the rules, and a key press shows nothing until
// the next tick has run. Here the player's gnome is drawn from the newest
// snapshot forward instead, along the step the rules will take next given
// the input that will be sent: the same pace the rules move at, with no tick
// of lag. When that guess is wrong (a wall, a gnome in the way) the gap is
// eased out over a few frames instead of snapping. Looks only: nothing here
// is read by the rules, and the rules still decide every step.

/** Sub-steps a tick a gnome walks, and while dizzy (rules spec 2.2:
 * Speed, DizzySpeed). Drawing only: a wrong number here costs smoothness,
 * never a score. */
export const STEP = 2;
export const DIZZY_STEP = 1;
/** Seconds for a wrong guess to ease out (to 1/e). */
export const EASE_SECONDS = 0.045;

const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const opposite = (d) => (d ? ((d + 1) % 4) + 1 : 0);

/** Sub-steps from the gnome to the centre it is walking into (0 standing). */
export function toCentre(g, sub) {
  const m = (v) => ((v % sub) + sub) % sub;
  switch (g.dir) {
    case 1: return m(g.py);
    case 2: return m(g.px) ? sub - m(g.px) : 0;
    case 3: return m(g.py) ? sub - m(g.py) : 0;
    case 4: return m(g.px);
    default: return 0;
  }
}

/**
 * The path the gnome is expected to walk on the next tick, as up to two
 * legs [[dir, length], ...]. intent is the direction that will be sent next
 * tick (0 none); blocked is a direction the gnome just failed to start in.
 */
export function nextPath(g, intent, sub, blocked = 0) {
  if (g.out) return [];
  const speed = g.dizzy > 0 ? DIZZY_STEP : STEP;
  if (!g.dir) {
    // On a centre: a step starts only if asked for, and not into the side
    // that just refused it.
    return intent && intent !== blocked ? [[intent, speed]] : [];
  }
  const rem = toCentre(g, sub);
  if (intent && intent === opposite(g.dir)) return [[intent, Math.min(speed, sub - rem)]];
  if (intent && intent !== g.dir && rem <= speed) return [[g.dir, rem], [intent, speed]]; // corner cut
  return [[g.dir, Math.min(speed, rem)]];
}

/** The point a fraction t (0..1) of the way along a path from (x, y). */
export function along(x, y, path, t) {
  let total = 0;
  for (const [, n] of path) total += n;
  let left = total * t;
  for (const [d, n] of path) {
    const s = Math.min(n, left);
    x += DX[d] * s;
    y += DY[d] * s;
    left -= s;
  }
  return [x, y];
}

/** Draws the player's gnome ahead of plain interpolation; see the top. */
export class Lead {
  /** @param {number} sub sub-steps per square (rules layout) */
  constructor(sub) {
    this.sub = sub;
    this.reset();
  }
  reset() {
    this.ox = 0; // eased-out error, in sub-steps
    this.oy = 0;
    this.tick = -1;
    this.intent = 0;
    this.sent = 0; // the direction sent on the last tick
    this.blocked = 0;
    this.path = [];
    this.g = null;
    this.moving = false;
    this.face = 0;
  }
  /** Main calls this after each rules tick with the direction it sent. */
  sentDir(d) {
    this.sent = d;
  }
  /**
   * Where to draw the gnome now, in sub-steps.
   * @param {object} a the gnome one tick before (sim/snapshot.js gnome())
   * @param {object} g the gnome now
   * @param {number} tick the rules tick of g
   * @param {number} alpha 0..1 into the next tick
   * @param {number} intent the direction the next tick will send (0 none)
   * @param {number} dt seconds since the last frame
   * @returns {[number, number]}
   */
  place(a, g, tick, alpha, intent, dt) {
    const sub = this.sub;
    if (tick !== this.tick) {
      // A start that was asked for and refused: do not guess it again.
      this.blocked = !g.dir && g.px === a.px && g.py === a.py && this.sent ? this.sent : 0;
      if (this.g && this.tick >= 0) {
        // The guess for this tick against what the rules did: keep the gap
        // and ease it out (a whole square or more is a jump, not a gap).
        const [ex, ey] = along(this.g.px, this.g.py, this.path, 1);
        this.carry(ex - g.px, ey - g.py);
      }
      this.tick = tick;
      this.g = g;
      this.intent = intent;
      this.path = nextPath(g, intent, sub, this.blocked);
    } else if (intent !== this.intent) {
      // A key went down or up between ticks: move to the new guess smoothly.
      const path = nextPath(g, intent, sub, this.blocked);
      const [x0, y0] = along(g.px, g.py, this.path, alpha);
      const [x1, y1] = along(g.px, g.py, path, alpha);
      this.carry(x0 - x1, y0 - y1);
      this.intent = intent;
      this.path = path;
    }
    const k = Math.exp(-Math.max(dt, 0) / EASE_SECONDS);
    this.ox *= k;
    this.oy *= k;
    this.moving = this.path.length > 0;
    // Face the way the next tick goes, so a press shows on the very next
    // frame; standing against a wall, face the wall that refused it.
    this.face = this.path.length ? this.path[this.path.length - 1][0] : g.dir || (!g.dir && intent) || 0;
    const [x, y] = along(g.px, g.py, this.path, alpha);
    return [x + this.ox, y + this.oy];
  }
  carry(dx, dy) {
    this.ox += dx;
    this.oy += dy;
    if (Math.abs(this.ox) + Math.abs(this.oy) >= this.sub) this.ox = this.oy = 0;
  }
}
