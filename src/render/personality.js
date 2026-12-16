// personality.js gives each Knocker a way of moving that is their own, so
// four gnomes on the board never read as one gnome copied (play verdict, 16
// Dec: "have you made the characters so generic now?"). A gait sets how a
// gnome walks, a fidget what it does standing still, and a reaction a short
// beat on top when something happens to it. All of it rides on top of the
// drawn position (05-client.md 5.6): every gnome still walks one square per
// 10 ticks as the rules say, a gait only changes how many steps that takes
// and how the body moves over them. Looks only; the rules never read any of it.

/**
 * The four gaits. steps: footfalls a square (cadence only, never speed).
 * bob: lift at the top of a stride (world units). squash: squash on a
 * footfall. lean: forward lean into a walk (radians). roll: side-to-side
 * rock each step (radians). twist: hip swing about the vertical (radians).
 * legs, arms: swing of the walk cycle. weight: how hard a foot lands (dust
 * and footstep sound, 0..1).
 */
export const GAITS = Object.freeze({
  // Springy and eager: a high bob, a squash on every landing.
  bouncy: Object.freeze({ steps: 2, bob: 0.11, squash: 0.1, lean: 0.12, roll: 0.035, twist: 0.05, legs: 0.6, arms: 0.55, weight: 0.8 }),
  // Slow, planted steps: little lift, a waddle from side to side, landings that thud.
  heavy: Object.freeze({ steps: 1.6, bob: 0.035, squash: 0.13, lean: 0.17, roll: 0.085, twist: 0.04, legs: 0.42, arms: 0.3, weight: 1 }),
  // Short, light, fast steps, leaning into the run.
  quick: Object.freeze({ steps: 2.6, bob: 0.05, squash: 0.04, lean: 0.21, roll: 0.02, twist: 0.03, legs: 0.62, arms: 0.7, weight: 0.6 }),
  // Long, easy strides with the shoulders swinging.
  swagger: Object.freeze({ steps: 1.8, bob: 0.06, squash: 0.06, lean: 0.06, roll: 0.06, twist: 0.2, legs: 0.5, arms: 0.62, weight: 0.85 }),
});

/** Each Knocker's gait, from who they are (docs/character-bible.md). */
export const GAIT_OF = Object.freeze({
  bramble: "bouncy", // the apprentice: eager
  tumble: "bouncy", // the tinkerer: never still
  grum: "heavy", // the charge-master: old and solid
  nell: "heavy", // the powder-keeper: careful, planted
  flint: "quick", // the surveyor: brisk and exact
  pip: "quick", // the lamp-tender: light on their feet
  wren: "quick", // the tunnel runner
  ash: "swagger", // the demolition veteran
  hazel: "swagger", // the forewoman: owns the floor
});

/** The gait for a cast entry (render/cast.js); bouncy if unknown. */
export function gaitFor(who) {
  return GAITS[GAIT_OF[who?.id]] ?? GAITS.bouncy;
}

/** The name of a cast entry's gait, for tests and docs. */
export const gaitName = (who) => (GAITS[GAIT_OF[who?.id]] ? GAIT_OF[who.id] : "bouncy");

/** How often a standing gnome fidgets (seconds between fidgets) and how long one lasts. */
export const FIDGET_EVERY = Object.freeze({ bouncy: 2.6, heavy: 4.2, quick: 2.2, swagger: 3.4 });
export const FIDGET_SECONDS = 0.9;

const bump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(x * Math.PI));

/**
 * A standing gnome's fidget at time `t` seconds after it stopped. Small,
 * and only now and then, so a still board stays still to read. Writes into
 * `out` (no allocation): lift (world units), roll and turn (radians) for
 * the body, and head and arm turns ([x, z] radians, merged over the idle
 * pose by gnomes.js).
 * @param {string} name gait name
 * @param {number} t seconds standing
 * @param {number} i gnome slot (offsets the timing so four never fidget as one)
 * @param {object} out
 */
export function fidget(name, t, i, out) {
  out.lift = 0;
  out.roll = 0;
  out.turn = 0;
  out.headX = 0;
  out.headZ = 0;
  out.armL = 0;
  out.armR = 0;
  const every = FIDGET_EVERY[name] ?? 3;
  // Settle first: no fidget in the first second after stopping.
  if (t < 1) return out;
  const local = (t - 1 + i * 0.73) % every;
  const k = local / FIDGET_SECONDS;
  if (k >= 1) {
    // Between fidgets: breathing only, slower for the heavy.
    out.lift = Math.sin(t * (name === "heavy" ? 2.2 : 3.1) + i) * 0.006;
    return out;
  }
  const b = bump(k);
  switch (name) {
    case "bouncy": // two little hops on the spot
      out.lift = Math.abs(Math.sin(k * Math.PI * 2)) * 0.07;
      out.armL = out.armR = -0.35 * b;
      break;
    case "heavy": // a slow look round and a shrug
      out.headZ = Math.sin(k * Math.PI * 2) * 0.35;
      out.armL = out.armR = -0.2 * b;
      out.lift = 0.012 * b;
      break;
    case "quick": // a glance one way, then the other, and a toe tap
      out.headZ = Math.sin(k * Math.PI * 2) * 0.45;
      out.headX = -0.1 * b;
      out.roll = Math.sin(k * Math.PI * 6) * 0.03 * b;
      break;
    case "swagger": // weight onto one hip, a swing of the arm
      out.roll = 0.09 * b;
      out.turn = 0.18 * b;
      out.armR = -0.5 * b;
      break;
    default:
      break;
  }
  return out;
}

/**
 * Reactions: a short beat on top of whatever the gnome is doing.
 * hop: a little jump of joy (pickup). nod: a firm bob (set a charge).
 * flinch: a duck and lean back (a knock went off close by). jolt: a jump
 * and squash (knocked silly; the dizzy state follows).
 */
export const REACTIONS = Object.freeze({
  hop: Object.freeze({ seconds: 0.42, lift: 0.16, squash: -0.05, lean: 0 }),
  nod: Object.freeze({ seconds: 0.3, lift: 0, squash: 0.09, lean: 0.12 }),
  flinch: Object.freeze({ seconds: 0.36, lift: -0.03, squash: 0.12, lean: -0.22 }),
  jolt: Object.freeze({ seconds: 0.5, lift: 0.2, squash: 0.16, lean: -0.3 }),
});
/** A knock this near (squares) makes a gnome flinch. */
export const FLINCH_SQUARES = 2.5;

/**
 * Which gnome reacts how to one tick's events (sim/events.js): a pure
 * function, so it is tested on its own. `at(i)` gives gnome i's square as
 * [x, y] in squares, or null when it is out of play.
 * @returns {{gnome:number, kind:string}[]}
 */
export function reactionsFor(events, at, W, out = []) {
  out.length = 0;
  const silly = _silly;
  silly.clear();
  for (const e of events) if (e.kind === "knock" && e.gnome >= 0) silly.add(e.gnome);
  for (const e of events) {
    switch (e.kind) {
      case "pickup":
        if (e.gnome >= 0) out.push({ gnome: e.gnome, kind: "hop" });
        break;
      case "place":
        if (e.gnome >= 0) out.push({ gnome: e.gnome, kind: "nod" });
        break;
      case "knock":
        if (e.gnome >= 0) out.push({ gnome: e.gnome, kind: "jolt" });
        break;
      case "burst": {
        const bx = e.square % W;
        const by = (e.square - bx) / W;
        for (let i = 0; i < 4; i++) {
          if (silly.has(i)) continue; // knocked silly beats a flinch
          const p = at(i);
          if (!p) continue;
          if (Math.hypot(p[0] - bx, p[1] - by) <= FLINCH_SQUARES && !out.some((r) => r.gnome === i && r.kind === "flinch")) out.push({ gnome: i, kind: "flinch" });
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/** One gnome's running reaction: the strongest one wins, a weaker one never cuts it short. */
export class Reaction {
  constructor() {
    this.kind = null;
    this.since = -1e9;
    this.lift = 0;
    this.squash = 0;
    this.lean = 0;
  }
  /** Starts a reaction at `now` seconds. */
  start(kind, now) {
    const r = REACTIONS[kind];
    if (!r) return;
    const cur = this.kind && REACTIONS[this.kind];
    const running = cur && now - this.since < cur.seconds;
    if (running && order(this.kind) > order(kind)) return;
    this.kind = kind;
    this.since = now;
  }
  /** Samples the reaction at `now`; read lift, squash and lean after. */
  update(now) {
    const r = this.kind && REACTIONS[this.kind];
    const k = r ? (now - this.since) / r.seconds : 1;
    if (!r || k >= 1 || k < 0) {
      this.lift = this.squash = this.lean = 0;
      if (r && k >= 1) this.kind = null;
      return this;
    }
    // Up fast, down soft; the squash lands at the start (anticipation).
    const up = bump(Math.min(1, k * 1.15));
    this.lift = r.lift * up;
    this.squash = r.squash * bump(Math.min(1, k * 2));
    this.lean = r.lean * up;
    return this;
  }
}
const _silly = new Set();
const ORDER = { hop: 1, nod: 1, flinch: 2, jolt: 3 };
const order = (k) => ORDER[k] ?? 0;
