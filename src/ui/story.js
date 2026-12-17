// story.js is the opening the first time someone plays: five short beats
// over the live cave that say why the game exists and why the Knockers knock
// each other (docs/lore.md). Shown once, skippable, and replayable from How
// to play and Settings. Words go in with textContent; looks only, it never
// touches the rules.

/** Why each Knocker goes down, one line for the title screen (docs/lore.md). */
export const WHY = Object.freeze({
  bramble: "Youngest ever to earn the red band, and wants to carry the spark before anyone calls it luck.",
  flint: "Has mapped every seam down to the Heart, and trusts nobody else to find the way.",
  grum: "Carried the spark the last time the Heart went cold, and won't let it go out on his watch.",
  ash: "Worked half his life in the dark after a misfire took his eye. No young Knocker should have to.",
  pip: "Keeps every lantern in Knockhollow lit, and can't bear to watch them go out one by one.",
  tumble: "Is certain his geode cracker can wake the Heart in one go. Mostly certain.",
  hazel: "Thinks the trial is run sloppily these days, and means to win it by the book.",
  nell: "Fills every charge in the guild herself, and fancies seeing her own name on the wall for once.",
  wren: "Knows every shortcut in the Deep and has never been caught by a knock. Wants her name carved first.",
});

/**
 * The five beats. art is drawn by Story.art from the pictures it is given.
 * mood tints the cave behind: warm, cold, red, dusk or gold.
 */
export const BEATS = Object.freeze([
  {
    head: "Knockhollow",
    body: "Under the old wood lies Knockhollow, a village of lanterns. Every one of them was lit from the Ember Heart, deep below the mountain.",
    art: "guild", mood: "warm",
  },
  {
    head: "The Heart has gone cold",
    body: "This winter the Ember Heart went cold. No new emberstone grows, and the lanterns are going out, one street at a time.",
    art: "heart", mood: "cold",
  },
  {
    head: "The Red Knock",
    body: "There isn't enough light for every crew. So by the guild's oldest law, rivals settle a seam with a Red Knock: red-band charges that knock you silly but never hurt you.",
    art: "charge", mood: "red",
  },
  {
    head: "Two minutes in the seam",
    body: "Each day the guild opens one seam, and four Knockers go down. Crack rock, dig emberstone, knock the others out, and get clear before the Deep wakes and the roof comes down.",
    art: "four", mood: "dusk",
  },
  {
    head: "The Keeper of the Spark",
    body: "Whoever brings up the most light carries the day's spark to the Heart, and their name is carved into the mountain on Gno.land. Every run is replayed knock by knock, so nobody can fib.",
    art: "wall", mood: "gold",
  },
]);

export class Story {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.el = doc.getElementById("story");
    this.artEl = doc.getElementById("story-art");
    this.head = doc.getElementById("story-head");
    this.body = doc.getElementById("story-body");
    this.count = doc.getElementById("story-count");
    this.dots = doc.getElementById("story-dots");
    this.nextBtn = doc.getElementById("story-next");
    this.skipBtn = doc.getElementById("story-skip");
    this.open = false;
    this.i = 0;
    this.done = null;
    this.pics = { faces: {}, heart: null, charge: null, four: [] };
    this.nextBtn.addEventListener("click", () => this.step(1));
    this.skipBtn.addEventListener("click", () => this.finish());
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); this.step(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); this.step(-1); }
    });
  }

  /**
   * @param {{faces?:Record<string,string>, heart?:{warm:string,cold:string}|null, charge?:string|null,
   *   cast?:ReadonlyArray<{id:string,name:string}>, four?:ReadonlyArray<{id:string,name:string}>}} pics
   */
  setPictures(pics) {
    Object.assign(this.pics, pics);
    if (this.open) this.show();
  }

  /** Shows the story from the first beat; done() runs once it ends. */
  start(done) {
    this.open = true;
    this.i = 0;
    this.done = done;
    this.doc.body.classList.add("story-on");
    this.el.classList.add("show");
    this.dots.replaceChildren(...BEATS.map(() => this.doc.createElement("i")));
    this.show();
    this.nextBtn.focus({ preventScroll: true });
  }

  step(by) {
    if (!this.open) return;
    const i = this.i + by;
    if (i < 0) return;
    if (i >= BEATS.length) return this.finish();
    this.i = i;
    this.show();
  }

  show() {
    const b = BEATS[this.i];
    this.el.dataset.mood = b.mood;
    this.el.dataset.beat = String(this.i + 1);
    this.count.textContent = `${this.i + 1} of ${BEATS.length}`;
    this.head.textContent = b.head;
    this.body.textContent = b.body;
    const last = this.i === BEATS.length - 1;
    this.nextBtn.textContent = last ? "Choose your Knocker" : "Next";
    this.skipBtn.hidden = last;
    [...this.dots.children].forEach((d, k) => d.classList.toggle("on", k === this.i));
    this.artEl.replaceChildren(this.art(b.art));
    // Restart the beat's entrance so each one arrives.
    this.el.classList.remove("enter");
    void this.el.offsetWidth;
    this.el.classList.add("enter");
  }

  /** The picture for one beat, built from the game's own renders. */
  art(kind) {
    const d = this.doc;
    const p = this.pics;
    const box = d.createElement("div");
    box.className = `story-pic ${kind}`;
    const img = (src, cls) => {
      const im = d.createElement("img");
      im.alt = "";
      im.className = cls;
      if (src) im.src = src;
      return im;
    };
    const head = (who, cls) => {
      const f = d.createElement("figure");
      f.className = cls;
      f.append(img(p.faces[who.id], "face"));
      const c = d.createElement("figcaption");
      c.textContent = who.name;
      f.append(c);
      return f;
    };
    if (kind === "guild") {
      for (const who of p.cast ?? []) box.append(head(who, "knocker"));
    } else if (kind === "heart") {
      box.append(img(p.heart?.warm, "heart warm"), img(p.heart?.cold, "heart cold"));
    } else if (kind === "charge") {
      box.append(img(p.charge, "charge"));
    } else if (kind === "four") {
      (p.four ?? []).forEach((who, k) => box.append(head(who, k === 0 ? "knocker you" : "knocker")));
    } else if (kind === "wall") {
      const wall = d.createElement("div");
      wall.className = "wall";
      const t = d.createElement("p");
      t.className = "wall-head";
      t.textContent = "Keepers of the Spark";
      wall.append(t);
      for (const [n, s] of [["Grum", "Day 1"], ["Wren", "Day 2"], ["Hazel", "Day 3"], ["?", "Today"]]) {
        const row = d.createElement("p");
        row.className = n === "?" ? "wall-row next" : "wall-row";
        const a = d.createElement("b");
        a.textContent = n === "?" ? "Your name here" : n;
        const z = d.createElement("span");
        z.textContent = s;
        row.append(a, z);
        wall.append(row);
      }
      box.append(wall);
    }
    return box;
  }

  finish() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove("show", "enter");
    this.doc.body.classList.remove("story-on");
    const done = this.done;
    this.done = null;
    done?.();
  }
}
