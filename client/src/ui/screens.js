// screens.js is the page around the board: the title card, the HUD, the
// banner, results, the leaderboard, settings and the touch pad
// (05-client.md 5.7). It reads what main.js hands it and calls back on
// presses; it never steps the rules or talks to the chain. Text from the
// chain (addresses) is set as text, never as markup.

import { clock, points, shortAddress } from "./prefs.js";
import { KitCap } from "../sim/snapshot.js";
import { ofCap } from "./kitnote.js";

const OVERLAYS = ["loading", "title", "pause", "results", "how", "board-panel", "settings"];

/** Shows one card at a time; side panels return to the card that opened them. */
export class Screens {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.stack = [];
    for (const id of OVERLAYS) {
      for (const b of this.el(id).querySelectorAll("button.close")) b.addEventListener("click", () => this.back());
    }
  }
  el(id) {
    return this.doc.getElementById(id);
  }
  get top() {
    return this.stack[this.stack.length - 1] ?? null;
  }
  /** Replaces every open card with one (or none). */
  only(id) {
    for (const o of OVERLAYS) this.el(o).classList.remove("show");
    this.stack = id ? [id] : [];
    if (id) this.reveal(id);
  }
  /** Opens a side panel over the current card. */
  open(id) {
    if (this.top) this.el(this.top).classList.remove("show");
    this.stack.push(id);
    this.reveal(id);
  }
  /** Closes the top card and shows the one under it. */
  back() {
    const id = this.stack.pop();
    if (id) this.el(id).classList.remove("show");
    if (this.top) this.reveal(this.top);
    return id;
  }
  reveal(id) {
    const o = this.el(id);
    o.classList.add("show");
    // Keyboard players land on the card's main button.
    const b = o.querySelector("button.primary:not([disabled])") ?? o.querySelector("button");
    b?.focus({ preventScroll: true });
  }
  /** True when a panel opened from a card is on top (Esc closes it). */
  get sidePanel() {
    return ["how", "board-panel", "settings"].includes(this.top);
  }
}

/** The HUD writes only what changed, so a frame touches the page rarely. */
export class Hud {
  constructor(doc, tps) {
    this.tps = tps;
    this.root = doc.getElementById("hud");
    this.f = {
      score: doc.getElementById("hud-score"),
      time: doc.getElementById("hud-time"),
      flames: doc.getElementById("hud-flames"),
      charges: doc.getElementById("hud-charges"),
      reach: doc.getElementById("hud-reach"),
      mode: doc.getElementById("hud-mode"),
      zone: doc.getElementById("hud-zone"),
      boots: doc.getElementById("hud-boots"),
      bootsBlock: doc.getElementById("hud-boots-block"),
      chargesBlock: doc.getElementById("hud-charges-block"),
      reachBlock: doc.getElementById("hud-reach-block"),
    };
    this.last = {};
    this.pips = [];
  }
  show(on) {
    this.root.hidden = !on;
  }
  /** @param {{score:number,left:number,flames:number,charges:number,reach:number,maxFlames:number}} v */
  set(v) {
    const L = this.last;
    if (L.score !== v.score) this.f.score.textContent = points((L.score = v.score));
    const t = clock(v.left, this.tps);
    if (L.time !== t) {
      this.f.time.textContent = L.time = t;
      this.f.time.classList.toggle("late", v.left <= 20 * this.tps);
    }
    if (L.flames !== v.flames || this.pips.length !== v.maxFlames) {
      L.flames = v.flames;
      if (this.pips.length !== v.maxFlames) {
        this.f.flames.replaceChildren();
        this.pips = [];
        for (let i = 0; i < v.maxFlames; i++) this.pips.push(this.f.flames.appendChild(this.root.ownerDocument.createElement("i")));
      }
      this.pips.forEach((p, i) => p.classList.toggle("off", i >= v.flames));
      this.f.flames.setAttribute("aria-label", `${v.flames} of ${v.maxFlames} flames left`);
    }
    // A value that goes up pops, so a pickup is felt in the HUD as well as
    // on the board (docs/ui-polish.md "Feedback"). The first frame of a run
    // only fills in.
    // Kit shows its level against its cap ("3/6"); a full one turns gold.
    if (L.charges !== v.charges) {
      if (L.charges !== undefined && v.charges > L.charges) bump(this.f.chargesBlock ?? this.f.charges);
      this.f.charges.textContent = L.charges = v.charges;
      this.f.chargesBlock?.classList.toggle("full", v.charges >= KitCap.maxCharges);
      this.f.chargesBlock?.setAttribute("aria-label", `Charges at once: ${ofCap(v.charges, KitCap.maxCharges)}`);
    }
    if (L.reach !== v.reach) {
      if (L.reach !== undefined && v.reach > L.reach) bump(this.f.reachBlock ?? this.f.reach);
      this.f.reach.textContent = L.reach = v.reach;
      this.f.reachBlock?.classList.toggle("full", v.reach >= KitCap.maxReach);
      this.f.reachBlock?.setAttribute("aria-label", `Reach: ${ofCap(v.reach, KitCap.maxReach)} squares`);
    }
    const boots = !!v.boots;
    if (L.boots !== boots && this.f.boots) {
      if (L.boots !== undefined && boots) bump(this.f.bootsBlock);
      L.boots = boots;
      this.f.boots.textContent = boots ? "On" : "Off";
      this.f.bootsBlock.classList.toggle("on", boots);
      this.f.bootsBlock.setAttribute("aria-label", boots ? "Kick: on, iron-toe boots" : "Kick: off");
    }
  }
  label(mode, zone) {
    this.f.mode.textContent = mode;
    this.f.zone.textContent = zone;
  }
  reset() {
    this.last = {};
  }
}

/** Restarts a short animation on an element (the CSS class "bump" by default). */
function bump(el, cls = "bump") {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart the animation
  el.classList.add(cls);
}

/**
 * Counts a number up into an element over about a second, eased out, so a
 * final score lands with weight. Under reduced motion it is set at once.
 * @param {HTMLElement} el
 * @param {number} to
 * @param {(n:number)=>string} format
 */
export function countUp(el, to, format) {
  const win = el.ownerDocument.defaultView;
  const still = win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  clearInterval(el._count);
  if (still || !win || to <= 0) {
    el.textContent = format(to);
    return;
  }
  const ms = Math.min(1400, 500 + to / 20);
  const t0 = win.performance.now();
  el.textContent = format(0);
  el._count = win.setInterval(() => {
    const t = Math.min(1, (win.performance.now() - t0) / ms);
    el.textContent = format(Math.round(to * (1 - Math.pow(1 - t, 3))));
    if (t >= 1) clearInterval(el._count);
  }, 33);
}

/**
 * The short kit note under the HUD: what the player just took and what it
 * does ("Powder horn · Reach 3 of 6"), or a quieter line when kit is left
 * because the player is already at the cap. Words from kitnote.js.
 */
/** How long a kit note shows (ms): short, a little longer with a detail line. */
export function noteMs(n) {
  if (n.full) return 1100;
  return Math.max(1500, Math.min(2600, 900 + 26 * (n.title.length + n.level.length + n.detail.length)));
}

export class KitNote {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.el = doc.getElementById("kit-note");
    this.hud = doc.getElementById("hud");
    this.icon = this.el.querySelector(".kit-icon");
    this.title = this.el.querySelector(".kit-title");
    this.level = this.el.querySelector(".kit-level");
    this.detail = this.el.querySelector(".kit-detail");
    this.timer = 0;
    this.icons = {};
  }
  /** Pictures of the kit by thumb name (render/thumbs.js renderIcons). */
  setIcons(icons) {
    this.icons = icons ?? {};
  }
  /**
   * @param {{title:string, level:string, detail:string, full?:boolean, max?:boolean}} n
   * @param {string} thumb icon name
   */
  show(n, thumb) {
    clearTimeout(this.timer);
    this.title.textContent = n.title;
    this.level.textContent = n.level;
    this.level.hidden = !n.level;
    this.detail.textContent = n.detail;
    this.detail.hidden = !n.detail;
    const url = this.icons[thumb];
    this.icon.hidden = !url;
    if (url) this.icon.src = url;
    this.el.classList.toggle("full", !!n.full);
    this.el.classList.toggle("max", !!n.max && !n.full);
    // Sit just under the HUD, whatever height it has on this screen.
    const r = this.hud && !this.hud.hidden ? this.hud.getBoundingClientRect() : null;
    this.el.style.top = r ? `${Math.round(r.bottom + 10)}px` : "";
    this.el.classList.remove("show");
    void this.el.offsetWidth; // restart the entrance
    this.el.classList.add("show");
    // Long enough to read, and no longer: a glance for a one-line note.
    const ms = noteMs(n);
    this.timer = setTimeout(() => this.el.classList.remove("show"), ms);
  }
  clear() {
    clearTimeout(this.timer);
    this.el.classList.remove("show");
  }
}

// The four crew marks, as on the board (render/gnomes.js CREW): the player's
// round double ring, then a square, a triangle and a broken ring. Drawn as a
// shaded tube: a dark outline, the crew colour, and a highlight on top.
const MARKS = Object.freeze([
  "M12 3.6a8.4 8.4 0 1 1 0 16.8a8.4 8.4 0 1 1 0-16.8z",
  "M4.5 4.5h15v15h-15z",
  "M12 3.2l9 15.8h-18z",
  // Six arcs of 36 degrees, as the board's six torus pieces.
  "M9.40 4.01A8.4 8.4 0 0 1 14.60 4.01M17.62 5.76A8.4 8.4 0 0 1 20.22 10.25M20.22 13.75A8.4 8.4 0 0 1 17.62 18.24M14.60 19.99A8.4 8.4 0 0 1 9.40 19.99M6.38 18.24A8.4 8.4 0 0 1 3.78 13.75M3.78 10.25A8.4 8.4 0 0 1 6.38 5.76",
]);
export const MARK_NAMES = Object.freeze(["round ring", "square", "triangle", "broken ring"]);

/** A crew mark as a small shaded SVG. */
export function crewMark(doc, slot) {
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "mark");
  svg.setAttribute("aria-hidden", "true");
  for (const cls of ["edge", "tube", "shine"]) {
    const p = doc.createElementNS(SVG, "path");
    p.setAttribute("d", MARKS[slot] ?? MARKS[0]);
    p.setAttribute("class", cls);
    svg.append(p);
  }
  return svg;
}

/**
 * The crew strip in the HUD: the player's Knocker in gold with the round
 * ring, then the three rivals in their crew colours and marks, each with
 * its lantern flames, greyed and marked out once knocked out of the run.
 */
export class Crew {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.root = doc.getElementById("hud-crew");
    this.slots = [];
    this.last = [];
    this.ids = [];
  }
  /**
   * @param {ReadonlyArray<{id:string,name:string}>} line the four, player first
   * @param {Record<string,string>} faces rendered portrait URLs by id
   */
  build(line, faces = {}) {
    const doc = this.doc;
    this.root.replaceChildren();
    this.slots = [];
    this.last = [];
    this.ids = line.map((c) => c.id);
    const rivals = doc.createElement("div");
    rivals.className = "crew-rivals";
    rivals.setAttribute("role", "list");
    rivals.setAttribute("aria-label", "Rivals");
    line.forEach((c, i) => {
      const chip = doc.createElement("div");
      chip.className = i === 0 ? "crew-me" : "rival";
      chip.dataset.slot = String(i);
      chip.dataset.id = c.id;
      if (i > 0) chip.setAttribute("role", "listitem");
      const face = doc.createElement("span");
      face.className = "face";
      face.append(faces[c.id] ? this.img(faces[c.id]) : portrait(doc, c));
      if (i > 0) face.append(crewMark(doc, i));
      const who = doc.createElement("span");
      who.className = "crew-who";
      const name = doc.createElement("b");
      name.className = "crew-name";
      name.textContent = c.name;
      who.append(name);
      let pips = null;
      let state = null;
      if (i === 0) {
        const you = doc.createElement("small");
        you.className = "crew-you";
        you.textContent = "You";
        who.prepend(you);
      } else {
        pips = doc.createElement("span");
        pips.className = "pips";
        pips.setAttribute("aria-hidden", "true");
        state = doc.createElement("small");
        state.className = "crew-state";
        state.textContent = "Out";
        who.append(pips, state);
      }
      chip.append(face, who);
      if (i === 0) {
        chip.setAttribute("role", "group");
        chip.setAttribute("aria-label", `You: ${c.name}, gold round ring`);
        this.root.append(chip);
        const vs = doc.createElement("span");
        vs.className = "crew-vs";
        vs.setAttribute("aria-hidden", "true");
        vs.textContent = "vs";
        this.root.append(vs);
      } else rivals.append(chip);
      this.slots.push({ chip, pips, name: c.name });
    });
    this.root.append(rivals);
  }
  img(url) {
    const im = this.doc.createElement("img");
    im.src = url;
    im.alt = "";
    im.className = "portrait rendered";
    return im;
  }
  /** Swaps a drawn portrait for the rendered one once it is ready. */
  setFace(id, url) {
    const i = this.ids.indexOf(id);
    const face = this.slots[i]?.chip.querySelector(".face .portrait");
    if (face) face.replaceWith(this.img(url));
  }
  /**
   * Writes only what changed.
   * @param {Array<{flames:number, out:boolean}>} gnomes the four, player first
   * @param {number} maxFlames
   */
  set(gnomes, maxFlames) {
    for (let i = 1; i < this.slots.length; i++) {
      const g = gnomes[i];
      if (!g) continue;
      const key = g.out ? -1 : g.flames;
      if (this.last[i] === key) continue;
      const before = this.last[i];
      this.last[i] = key;
      const { chip, pips, name } = this.slots[i];
      chip.classList.toggle("out", g.out);
      if (before !== undefined && before !== -1 && (g.out || key < before)) bump(chip.querySelector(".face"), "hit");
      if (pips.children.length !== maxFlames) {
        pips.replaceChildren();
        for (let k = 0; k < maxFlames; k++) pips.append(this.doc.createElement("i"));
      }
      [...pips.children].forEach((p, k) => p.classList.toggle("off", g.out || k >= g.flames));
      chip.setAttribute("aria-label", g.out ? `${name}, ${MARK_NAMES[i]}: out` : `${name}, ${MARK_NAMES[i]}: still in, ${g.flames} of ${maxFlames} flames`);
    }
  }
  /** A small glint on a rival who just took kit: seen, not announced. */
  glint(slot) {
    const chip = this.slots[slot]?.chip;
    if (chip && slot > 0) bump(chip.querySelector(".face"), "glint");
  }
  reset() {
    this.last = [];
  }
}

export class Banner {
  constructor(doc) {
    this.el = doc.getElementById("banner");
    this.timer = 0;
  }
  say(text, { warn = false, ms = 1600 } = {}) {
    clearTimeout(this.timer);
    this.el.textContent = text;
    this.el.classList.toggle("warn", warn);
    this.el.classList.add("show");
    this.timer = setTimeout(() => this.el.classList.remove("show"), ms);
  }
  clear() {
    clearTimeout(this.timer);
    this.el.classList.remove("show");
  }
}

/**
 * The Knocker picker: a radio group of the nine, with arrow keys moving the pick.
 * @param {HTMLElement} root
 * @param {ReadonlyArray<{id:string,name:string,title:string,coat:string}>} cast
 * @param {string} picked
 * @param {(id:string)=>void} onPick
 */
export function castPicker(root, cast, picked, onPick) {
  const doc = root.ownerDocument;
  root.replaceChildren();
  const buttons = cast.map((c, i) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.id = c.id;
    b.dataset.tipHead = c.name;
    b.dataset.tip = c.title.charAt(0).toUpperCase() + c.title.slice(1);
    const sw = portrait(doc, c);
    const who = doc.createElement("span");
    who.className = "who";
    const name = doc.createElement("b");
    name.textContent = c.name;
    const title = doc.createElement("small");
    title.textContent = c.title.replace(/-/g, "\u2011"); // "charge-master" stays on one line
    who.append(name, title);
    b.append(sw, who);
    b.addEventListener("click", () => choose(c.id, true));
    root.append(b);
    return b;
  });
  function choose(id, announce) {
    for (const b of buttons) {
      const on = b.dataset.id === id;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    if (announce) onPick(id);
  }
  root.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // these arrows pick a Knocker, not walk one
    const i = buttons.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const next = buttons[(i + step + buttons.length) % buttons.length];
    choose(next.dataset.id, true);
    next.focus();
  });
  choose(picked, false);
}

/**
 * Fills the leaderboard table. Rows come from the realm; they are shown as text.
 * @param {HTMLTableSectionElement} body
 * @param {Array<{rank:number,player:string,score:number,ticks:number}>} rows
 * @param {number} tps
 * @param {(rank:number)=>void} onWatch
 */
export function fillBoard(body, rows, tps, onWatch) {
  const doc = body.ownerDocument;
  body.replaceChildren();
  for (const r of rows.slice(0, 50)) {
    const tr = doc.createElement("tr");
    const cells = [String(r.rank | 0), shortAddress(r.player), points(r.score | 0), clock(r.ticks | 0, tps)];
    for (const text of cells) {
      const td = doc.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    const td = doc.createElement("td");
    const b = doc.createElement("button");
    b.type = "button";
    b.textContent = "Watch";
    b.addEventListener("click", () => onWatch(r.rank | 0));
    td.append(b);
    tr.append(td);
    body.append(tr);
  }
}

/**
 * Touch controls: hold a direction to walk, tap the round button to set a
 * charge. Shown on touch screens only; keys still work alongside.
 * @param {Document} doc
 * @param {import("../input/keys.js").Keys} keys
 */
export function touchPad(doc, keys) {
  const pad = doc.getElementById("pad");
  const coarse = doc.defaultView?.matchMedia?.("(pointer: coarse)");
  for (const b of pad.querySelectorAll("[data-dir]")) {
    const d = Number(b.dataset.dir);
    const down = (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      keys.pressDir(d, `touch:${d}:${e.pointerId}`);
    };
    const up = (e) => keys.releaseDir(d, `touch:${d}:${e.pointerId}`);
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("lostpointercapture", up);
  }
  doc.getElementById("pad-place").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    keys.place();
  });
  return {
    show(on) {
      pad.hidden = !(on && coarse?.matches);
    },
  };
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * A small head-and-shoulders portrait of a Knocker, drawn from the cast's
 * own colours: coat, skin, beard or hair, and the hat that is theirs. Code
 * only, no picture files; it is a picker badge, the 3D model is the real look.
 * @param {Document} doc
 * @param {{coat:string,cap:string,skin:string,beard?:string|null,hair?:string,hat:string}} c
 */
export function portrait(doc, c) {
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", "portrait");
  svg.setAttribute("aria-hidden", "true");
  const add = (tag, attrs) => {
    const e = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    svg.append(e);
    return e;
  };
  // Backdrop: the coat colour, dimmed, with lantern light from above.
  add("rect", { width: 48, height: 48, fill: c.coat, opacity: 0.32 });
  add("circle", { cx: 24, cy: 6, r: 26, fill: "#fff", opacity: 0.06 });
  // Shoulders in the coat.
  add("path", { d: "M6 48c1-10 8-15 18-15s17 5 18 15z", fill: c.coat });
  const hair = c.hair ?? c.beard ?? c.cap;
  // Long hair falls behind the head.
  if (c.hat === "ponytail") add("path", { d: "M31 16c7 2 9 10 6 18-2-5-5-8-8-10z", fill: hair });
  if (c.hat === "bun") add("circle", { cx: 24, cy: 9, r: 5.5, fill: hair });
  // Head and nose.
  add("circle", { cx: 24, cy: 24, r: 10.5, fill: c.skin });
  add("ellipse", { cx: 24, cy: 26.5, rx: 3.2, ry: 2.6, fill: c.skin, stroke: "#0002", "stroke-width": 0.8 });
  // Eyes.
  add("circle", { cx: 20, cy: 22.5, r: 1.3, fill: "#1b1410" });
  add("circle", { cx: 28, cy: 22.5, r: 1.3, fill: "#1b1410" });
  // Beard, or a fringe of hair for the beardless.
  if (c.beard) add("path", { d: "M14 25c0 9 5 15 10 15s10-6 10-15c-3 3-6 4-10 4s-7-1-10-4z", fill: c.beard });
  else if (c.hair) add("path", { d: "M13.5 22c0-7 5-10.5 10.5-10.5S34.5 15 34.5 22c-3-4-7-5-10.5-5s-7.5 1-10.5 5z", fill: c.hair });
  // The hat that is theirs.
  switch (c.hat) {
    case "helmet":
      add("path", { d: "M12 20c0-8 5-12 12-12s12 4 12 12z", fill: c.cap });
      add("rect", { x: 10, y: 18.5, width: 28, height: 3, rx: 1.5, fill: c.cap });
      add("circle", { cx: 24, cy: 13, r: 2.6, fill: "#FFE6A8" });
      break;
    case "beanie":
      add("path", { d: "M13 20c0-7 5-11 11-11s11 4 11 11z", fill: c.cap });
      add("rect", { x: 12.5, y: 17.5, width: 23, height: 4, rx: 2, fill: c.cap, opacity: 0.85 });
      add("circle", { cx: 24, cy: 8.5, r: 2.6, fill: c.cap });
      break;
    case "mohawk":
      add("path", { d: "M21 15l1.5-9 3 0 1.5 9z", fill: c.cap });
      break;
    case "bandana":
      add("path", { d: "M13 19.5c0-6 5-9.5 11-9.5s11 3.5 11 9.5z", fill: c.cap });
      add("path", { d: "M34 17l6 3-5 2z", fill: c.cap });
      break;
    case "ponytail":
    case "bun":
      break;
    default:
      // The tall pointed cap.
      add("path", { d: "M12.5 20.5C15 12 19 5 27 2c-1 5 3 10 8.5 18.5z", fill: c.cap });
      add("rect", { x: 12, y: 18.5, width: 24, height: 3.4, rx: 1.7, fill: c.cap, opacity: 0.8 });
  }
  return svg;
}
