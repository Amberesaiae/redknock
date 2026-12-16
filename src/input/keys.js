// keys.js turns keys (and the on-screen pad) into one input symbol per tick
// (05-client.md 5.4): symbol = direction (0 none, 1 up, 2 right, 3 down,
// 4 left) + 5 if a charge is to be placed. The newest held direction wins.
// A press of place and a press of a direction are both latched until the
// next tick reads them, so a tap shorter than a tick (or shorter than a
// slow frame) is never lost: a latched direction wins for exactly one
// tick, then whatever is still held takes over again.
//
// Given the player's step direction before each tick (symbolForTick(dir)),
// a tapped direction also keeps its turn until it can count: a tap straight
// ahead mid-step is carried to the next square centre, so the gnome walks on
// instead of stopping, and a tapped turn is carried to its corner even while
// an older key is still held. The newest press wins until the rules have
// acted on it. Only the symbols sent change; the rules decide what they do,
// and the tape records exactly what was sent.

export const DIR_KEYS = Object.freeze({
  ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2, ArrowDown: 3, KeyS: 3, ArrowLeft: 4, KeyA: 4,
});
export const PLACE_KEYS = Object.freeze({ Space: true, KeyJ: true, KeyX: true, Enter: true });

const opposite = (d) => (d ? ((d + 1) % 4) + 1 : 0);

export class Keys {
  constructor() {
    /**
     * Held directions, oldest first, one entry per physical source
     * (a key code, or a touch pointer), so ArrowUp and KeyW can hold
     * "up" together and releasing one leaves the other holding it.
     * @type {{dir:number, source:string}[]}
     */
    this.held = [];
    this.latched = false; // a place press waiting for the next tick
    this.latchedDir = 0; // a direction press waiting for the next tick
    this.carried = 0; // a tapped direction kept until the rules act on it
    this.carriedTicks = 0; // ticks the carry may still last
    this.carriedFor = ""; // "centre" (straight ahead) or "corner" (a turn)
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.clear = this.clear.bind(this);
  }
  /**
   * @param {number} d direction 1..4
   * @param {string} [source] what is holding it; defaults to the direction
   *   itself, so a plain press/release pair (the touch pad) still works.
   */
  pressDir(d, source = `dir:${d}`) {
    this.releaseDir(d, source);
    this.held.push({ dir: d, source });
    this.latchedDir = d;
    this.carried = 0; // a newer press replaces any carry
  }
  /**
   * @param {number} d direction 1..4
   * @param {string} [source] release only this source; without one, every
   *   source holding d is released. Releasing never cancels a latch: a
   *   press that already happened still reaches the next tick.
   */
  releaseDir(d, source) {
    this.held = this.held.filter((h) => h.dir !== d || (source !== undefined && h.source !== source));
  }
  place() {
    this.latched = true;
  }
  /** Forget everything held or latched, e.g. when the window loses focus. */
  clear() {
    this.held.length = 0;
    this.latched = false;
    this.latchedDir = 0;
    this.carried = 0;
  }
  /** The newest held direction, 0 if none. */
  heldDir() {
    return this.held.length ? this.held[this.held.length - 1].dir : 0;
  }
  /** The direction the next tick will send, without reading it (drawing). */
  peekDir() {
    return this.latchedDir || this.carried || this.heldDir();
  }
  /**
   * The symbol for the tick about to run; reading it clears the latches.
   * @param {number} [moving] the player's step direction before this tick
   *   (0 standing on a centre). Without it a tap counts for one tick only.
   */
  symbolForTick(moving) {
    const latched = this.latchedDir;
    const dir = latched || this.carried || this.heldDir();
    const sym = dir + (this.latched ? 5 : 0);
    this.latched = false;
    this.latchedDir = 0;
    if (moving === undefined) return sym;
    if (latched) {
      // Keep a fresh press that the rules cannot act on yet (straight ahead
      // mid-step) or will act on only at the corner (a turn), so letting go
      // of the key before then does not lose it.
      const later = !moving || latched === opposite(moving) ? "" : latched === moving ? "centre" : "corner";
      this.carried = later ? latched : 0;
      this.carriedFor = later;
      this.carriedTicks = 24; // more than a square at dizzy pace
    } else if (this.carried) {
      // Sent again this tick; it has counted once the gnome stood on a
      // centre with it (a step started or was refused there), reversed, or
      // took the corner it was waiting for.
      if (!moving || moving === opposite(this.carried) || --this.carriedTicks <= 0) this.carried = 0;
    }
    return sym;
  }
  /** Tells the carry the player's step direction after a tick. */
  afterTick(moving) {
    // A carried turn is spent once the gnome walks that way (from there on
    // it is straight ahead and must not start one more step at the centre),
    // or once the gnome stops on the corner, where the rules dropped it.
    if (this.carried && this.carriedFor === "corner" && (moving === this.carried || !moving)) this.carried = 0;
  }
  /** @returns {boolean} true if the key is one of ours */
  onKeyDown(e) {
    const d = DIR_KEYS[e.code];
    if (d) {
      if (!e.repeat) this.pressDir(d, e.code);
    } else if (PLACE_KEYS[e.code]) {
      if (!e.repeat) this.place();
    } else return false;
    e.preventDefault?.();
    return true;
  }
  onKeyUp(e) {
    const d = DIR_KEYS[e.code];
    if (d) this.releaseDir(d, e.code);
    return Boolean(d || PLACE_KEYS[e.code]);
  }
  /** @param {Window} win */
  attach(win) {
    win.addEventListener("keydown", this.onKeyDown);
    win.addEventListener("keyup", this.onKeyUp);
    win.addEventListener("blur", this.clear);
    return () => {
      win.removeEventListener("keydown", this.onKeyDown);
      win.removeEventListener("keyup", this.onKeyUp);
      win.removeEventListener("blur", this.clear);
    };
  }
}
