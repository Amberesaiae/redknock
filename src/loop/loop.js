// loop.js is the fixed-step game loop (05-client.md 5.3): the rules always
// step exactly 1000/TPS ms of game time, and the screen draws between the
// last two snapshots at its own rate. A long frame is capped at 250 ms so a
// tab that slept slows the game instead of racing to catch up.

export class Loop {
  /**
   * @param {object} o
   * @param {number} o.tickMs milliseconds per rules tick (50 at TPS 20)
   * @param {() => boolean} o.onTick runs one tick; returns false when the run is over
   * @param {(alpha:number, now:number) => void} o.onDraw draws; alpha in [0,1)
   * @param {number} [o.maxFrameMs]
   * @param {(cb:(t:number)=>void)=>number} [o.raf]
   * @param {(id:number)=>void} [o.caf]
   */
  constructor({ tickMs, onTick, onDraw, maxFrameMs = 250, raf, caf }) {
    this.tickMs = tickMs;
    this.onTick = onTick;
    this.onDraw = onDraw;
    this.maxFrameMs = maxFrameMs;
    this.raf = raf ?? ((cb) => requestAnimationFrame(cb));
    this.caf = caf ?? ((id) => cancelAnimationFrame(id));
    this.acc = 0;
    this.last = -1;
    this.ticking = false; // rules advance only while ticking
    this.speed = 1; // replays may run faster; play is always 1
    this.id = 0;
    this.frame = this.frame.bind(this);
  }
  /** Starts drawing frames. Ticking is separate: see play() and hold(). */
  start() {
    if (!this.id) this.id = this.raf(this.frame);
  }
  stop() {
    if (this.id) this.caf(this.id);
    this.id = 0;
    this.last = -1;
  }
  /** Rules start stepping. */
  play() {
    this.ticking = true;
    this.acc = 0;
  }
  /** Rules stop stepping (pause, menu, hidden tab); drawing goes on. */
  hold() {
    this.ticking = false;
  }
  /** One animation frame; public so tests can drive it. */
  frame(now) {
    this.id = this.raf(this.frame);
    if (this.last < 0) this.last = now;
    const dt = Math.min(Math.max(now - this.last, 0), this.maxFrameMs);
    this.last = now;
    if (this.ticking) {
      this.acc += dt * this.speed;
      while (this.acc >= this.tickMs) {
        this.acc -= this.tickMs;
        if (!this.onTick()) {
          this.ticking = false;
          this.acc = 0;
          break;
        }
      }
    }
    this.onDraw(this.ticking ? this.acc / this.tickMs : 1, now);
  }
}
