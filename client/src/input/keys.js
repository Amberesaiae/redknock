// keys.js turns keys (and the on-screen pad) into one input symbol per tick
// (05-client.md 5.4): symbol = direction (0 none, 1 up, 2 right, 3 down,
// 4 left) + 5 if a charge is to be placed. The newest held direction wins.
// A press of place and a press of a direction are both latched until the
// next tick reads them, so a tap shorter than a tick (or shorter than a
// slow frame) is never lost: a latched direction wins for exactly one
// tick, then whatever is still held takes over again.

export const DIR_KEYS = Object.freeze({
  ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2, ArrowDown: 3, KeyS: 3, ArrowLeft: 4, KeyA: 4,
});
export const PLACE_KEYS = Object.freeze({ Space: true, KeyJ: true, KeyX: true, Enter: true });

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
  }
  /** The symbol for the tick about to run; reading it clears the latches. */
  symbolForTick() {
    const heldDir = this.held.length ? this.held[this.held.length - 1].dir : 0;
    const dir = this.latchedDir || heldDir;
    const sym = dir + (this.latched ? 5 : 0);
    this.latched = false;
    this.latchedDir = 0;
    return sym;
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
