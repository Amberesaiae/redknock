// guide.js teaches the game where it is played (Esaiae, 16 Dec: a new
// player should know how the game works, with tips pointing at things).
//
// Tips: any element with data-tip (and an optional data-tip-head) explains
// itself on hover after a short wait, on keyboard focus, or, for a HUD
// block, on a tap. One small plate with an arrow that points at the thing.
//
// Guide: the first day or practice run opens with a few short steps, each
// pointing at the key, pad button or HUD block it explains. The run waits
// until the last step or Skip. Words are set with textContent only.

const GAP = 12; // between the plate and what it points at
const EDGE = 8; // the plate keeps this far from the screen's edge

/**
 * Places a plate next to a box on screen, below it when there is room and
 * above it otherwise, and points its arrow at the box's middle.
 * @param {HTMLElement} el the plate (position: fixed at 0,0)
 * @param {HTMLElement} arrow the plate's arrow
 * @param {{left:number, top:number, right:number, bottom:number, width:number}} r
 * @param {{width:number, height:number}} view
 */
export function place(el, arrow, r, view) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const roomBelow = view.height - r.bottom - GAP - EDGE;
  const roomAbove = r.top - GAP - EDGE;
  const side = roomBelow >= h || roomBelow >= roomAbove ? "below" : "above";
  const cx = r.left + r.width / 2;
  const x = Math.min(Math.max(cx - w / 2, EDGE), Math.max(EDGE, view.width - w - EDGE));
  const y = side === "below" ? Math.min(r.bottom + GAP, view.height - h - EDGE) : Math.max(EDGE, r.top - GAP - h);
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  el.dataset.side = side;
  arrow.style.left = `${Math.round(Math.min(Math.max(cx - x, 16), w - 16))}px`;
  return side;
}

/** A box on screen for an element, or null when it is not drawn. */
function boxOf(target) {
  if (!target || !target.isConnected) return null;
  const r = target.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}

export class Tips {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.el = doc.getElementById("tip");
    this.head = this.el.querySelector(".tip-head");
    this.text = this.el.querySelector(".tip-text");
    this.arrow = this.el.querySelector(".tip-arrow");
    this.target = null;
    this.wait = 0;
    this.linger = 0;
    this.keyboard = false; // focus shows a tip only after Tab, not a click
    this.off = false; // the guide is open
    const find = (n) => n?.closest?.("[data-tip]") ?? null;
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Tab") this.keyboard = true;
      if (e.key === "Escape") this.hide();
    }, true);
    doc.addEventListener("pointerdown", (e) => {
      this.keyboard = false;
      const t = find(e.target);
      // A tap on a HUD block (not a button) explains it for a moment.
      if (e.pointerType !== "mouse" && t && t.closest("#hud") && !t.closest("button")) {
        this.show(t);
        clearTimeout(this.linger);
        this.linger = this.win.setTimeout(() => this.hide(), 2800);
      } else this.hide();
    }, true);
    doc.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const t = find(e.target);
      if (t && t !== this.target) this.soon(t, 420);
    });
    doc.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      const t = find(e.target);
      if (t && !t.contains(e.relatedTarget)) this.hide();
    });
    doc.addEventListener("focusin", (e) => {
      const t = find(e.target);
      if (this.keyboard && t) this.soon(t, 0);
    });
    doc.addEventListener("focusout", () => this.hide());
    this.win.addEventListener("resize", () => this.hide());
    doc.addEventListener("scroll", () => this.hide(), true);
  }
  soon(t, ms) {
    clearTimeout(this.wait);
    this.wait = this.win.setTimeout(() => this.show(t), ms);
  }
  /** @param {HTMLElement} t */
  show(t) {
    clearTimeout(this.wait);
    const r = boxOf(t);
    if (this.off || !r || !t.dataset.tip) return;
    this.hide();
    this.target = t;
    this.head.textContent = t.dataset.tipHead ?? "";
    this.head.hidden = !t.dataset.tipHead;
    this.text.textContent = t.dataset.tip;
    this.el.hidden = false;
    place(this.el, this.arrow, r, { width: this.win.innerWidth, height: this.win.innerHeight });
    this.el.classList.add("show");
    t.setAttribute("aria-describedby", "tip");
  }
  hide() {
    clearTimeout(this.wait);
    if (this.target) this.target.removeAttribute("aria-describedby");
    this.target = null;
    this.el.classList.remove("show");
    this.el.hidden = true;
  }
}

/**
 * The guide's steps. Each points at what it explains when that is on
 * screen; on a keyboard it shows the keys instead of the pad.
 * @param {Document} doc
 * @param {boolean} touch the player uses the touch pad
 */
export function guideSteps(doc, touch) {
  const at = (sel) => () => doc.querySelector(sel);
  return [
    touch
      ? { head: "Walk", body: "Hold the pad to walk your Knocker along the tunnels.", target: at("#pad .dpad") }
      : { head: "Walk", body: "Walk your Knocker along the tunnels with the arrow keys or WASD.", keys: ["←", "↑", "↓", "→", "or", "WASD"] },
    touch
      ? { head: "Set a charge", body: "Tap Charge to set one where you stand. Three seconds later it knocks along the straight lines, so step out of its way.", target: at("#pad-place") }
      : { head: "Set a charge", body: "Press Space to set a charge where you stand. Three seconds later it knocks along the straight lines, so step out of its way.", keys: ["Space"] },
    { head: "Your lantern", body: "Your lantern holds three flames. A knock that catches you puts one out, and losing all three ends the run.", target: at("#hud-lantern-block") },
    { head: "Kit", body: "Knock barrels open to find kit. A satchel adds a charge, a horn makes your knocks reach further, and boots let you kick a charge.", target: at("#hud-charges-block") },
    { head: "Points and the cave-in", body: "Crack rock, dig emberstone and catch rivals for points. At 0:20 the cave-in closes from the edge, so move away from the glowing floor.", target: at("#hud-time-block"), last: "How to play shows this tour again." },
  ];
}

export class Guide {
  /** @param {Document} doc @param {Tips} tips */
  constructor(doc, tips) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.tips = tips;
    this.root = doc.getElementById("guide");
    this.card = doc.getElementById("guide-card");
    this.arrow = this.card.querySelector(".guide-arrow");
    this.ring = doc.getElementById("guide-ring");
    this.count = doc.getElementById("guide-count");
    this.head = doc.getElementById("guide-head");
    this.body = doc.getElementById("guide-body");
    this.keysEl = doc.getElementById("guide-keys");
    this.foot = doc.getElementById("guide-foot");
    this.next = doc.getElementById("guide-next");
    this.skip = doc.getElementById("guide-skip");
    this.steps = [];
    this.i = 0;
    this.done = null;
    this.next.addEventListener("click", () => this.step(1));
    this.skip.addEventListener("click", () => this.finish());
    this.win.addEventListener("resize", () => this.open && this.position());
  }
  get open() {
    return !this.root.hidden;
  }
  /** @param {ReturnType<typeof guideSteps>} steps @param {() => void} done */
  start(steps, done) {
    this.steps = steps;
    this.i = 0;
    this.done = done;
    this.tips.hide();
    this.tips.off = true;
    this.root.hidden = false;
    this.show();
  }
  step(by) {
    const i = this.i + by;
    if (i >= this.steps.length) return this.finish();
    this.i = Math.max(0, i);
    this.show();
  }
  show() {
    const s = this.steps[this.i];
    const last = this.i === this.steps.length - 1;
    this.count.textContent = `${this.i + 1} of ${this.steps.length}`;
    this.head.textContent = s.head;
    this.body.textContent = s.body;
    this.keysEl.replaceChildren();
    for (const k of s.keys ?? []) {
      const el = this.doc.createElement(k === "or" ? "span" : "kbd");
      el.textContent = k;
      this.keysEl.append(el);
    }
    this.keysEl.hidden = !s.keys;
    this.foot.textContent = s.last ?? "";
    this.foot.hidden = !s.last;
    this.next.textContent = last ? "Start the run" : "Next";
    this.skip.hidden = last;
    this.card.classList.remove("in");
    void this.card.offsetWidth; // restart the step's small entrance
    this.card.classList.add("in");
    this.position();
    this.next.focus({ preventScroll: true });
  }
  position() {
    const r = boxOf(this.steps[this.i]?.target?.());
    const view = { width: this.win.innerWidth, height: this.win.innerHeight };
    if (!r) {
      this.ring.hidden = true;
      this.card.dataset.side = "none";
      const x = (view.width - this.card.offsetWidth) / 2;
      const y = view.height * 0.62 - this.card.offsetHeight / 2;
      this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(EDGE, Math.min(y, view.height - this.card.offsetHeight - EDGE)))}px)`;
      return;
    }
    const pad = 6;
    this.ring.hidden = false;
    this.ring.style.transform = `translate(${Math.round(r.left - pad)}px, ${Math.round(r.top - pad)}px)`;
    this.ring.style.width = `${Math.round(r.width + pad * 2)}px`;
    this.ring.style.height = `${Math.round(r.height + pad * 2)}px`;
    place(this.card, this.arrow, { left: r.left - pad, right: r.right + pad, top: r.top - pad, bottom: r.bottom + pad, width: r.width + pad * 2 }, view);
  }
  /** Ends the guide (Skip, Escape or the last step) and starts the run. */
  finish() {
    if (!this.open) return;
    this.root.hidden = true;
    this.ring.hidden = true;
    this.tips.off = false;
    const done = this.done;
    this.done = null;
    done?.();
  }
}
