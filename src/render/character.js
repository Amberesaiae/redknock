// character.js decides, once a frame, what a gnome on screen is doing.
//
// Go game code keeps Update (change the state) apart from Draw (only read
// it), and a character is a plain struct plus a small state that picks the
// animation. Here the rules are the Update: the snapshot already holds the
// gnome as a plain struct (px, py, dir, flames, dizzy, out). pickState reads
// it and returns one of five look states; GnomeView then poses the bones and
// sets the face from that state alone. Nothing here feeds back into the
// rules (05-client.md 5.6).

export const IDLE = "idle";
export const WALK = "walk";
export const PLACE = "place";
export const DIZZY = "dizzy";
export const OUT = "out";

/** How long the "set a charge down" pose holds after a place event. */
export const PLACE_SECONDS = 0.35;

/**
 * The look state for one gnome this frame. Order matters: out beats dizzy,
 * dizzy beats placing, placing beats walking.
 * @param {object} a the gnome one tick before (sim/snapshot.js gnome())
 * @param {object} g the gnome now
 * @param {number} now seconds
 * @param {number} placedAt seconds of this gnome's last place event
 */
export function pickState(a, g, now, placedAt) {
  if (g.out) return OUT;
  if (g.dizzy > 0) return DIZZY;
  if (now - placedAt < PLACE_SECONDS) return PLACE;
  if (g.px !== a.px || g.py !== a.py) return WALK;
  return IDLE;
}

/**
 * The face a state shows when no event mood is running. Idle and walking
 * gnomes look at the danger under their feet instead (ticks to a blast:
 * 25 or less is scared, 50 or less worried; -1 means safe).
 */
export function moodOf(state, danger) {
  if (state === OUT) return "sad";
  if (state === DIZZY) return "dizzy";
  if (danger >= 0 && danger <= 25) return "scared";
  if (danger >= 0 && danger <= 50) return "worried";
  return "calm";
}

/**
 * Bone turns (radians, x then z) for a state. phase drives the walk cycle,
 * k is how far into the place pose (0 to 1), i offsets idle sways per gnome.
 * gait (render/personality.js) sets how far legs and arms swing in a walk.
 * Bones not named keep their rest pose.
 */
export function boneTurns(state, phase, now, k, i, gait = null) {
  switch (state) {
    case WALK: {
      const sw = Math.sin(phase);
      const legs = gait?.legs ?? 0.55;
      const arms = gait?.arms ?? 0.5;
      return {
        "foot.L": [sw * legs, 0],
        "foot.R": [-sw * legs, 0],
        "arm_up.L": [-sw * arms, 0],
        "arm_up.R": [sw * arms * 0.6, 0],
        head: [0, 0],
      };
    }
    case PLACE: {
      const s = Math.sin(k * Math.PI); // down and back up
      return { "arm_up.L": [-1.1 * s, 0], "arm_up.R": [-1.1 * s, 0], spine: [0.35 * s, 0], head: [0.2 * s, 0] };
    }
    case DIZZY:
      // Arms flung up and windmilling, head lolling: knocked silly, readable
      // from silhouette alone.
      return {
        "arm_up.L": [-0.6, 1.1 + Math.sin(now * 8) * 0.5],
        "arm_up.R": [-0.6, -1.1 - Math.cos(now * 8) * 0.5],
        head: [0.25, Math.sin(now * 6) * 0.4],
        spine: [0.12, Math.sin(now * 5.5) * 0.18],
      };
    case OUT:
      return {};
    default:
      return { head: [0, Math.sin(now * 0.8 + i) * 0.05] };
  }
}
