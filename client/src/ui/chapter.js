// chapter.js: the card that opens a run (Esaiae, 17 Dec: zones as chapters,
// each with its own beat). The mountain sets the day's seam, so the seam's
// zone is the chapter: its number, its name and one Knocker's line about it.
// Two seconds, any key or tap starts at once; the run waits behind it.
// Words come from docs/story-plan.md section 4; set with textContent only.

/** One line per zone, in zone order (tokens.zoneThemes). */
export const CHAPTERS = [
  { theme: "mossyUpperWorkings", who: "pip", line: "The top of the Deep. Moss, roots and the last of the daylight." },
  { theme: "lanternGalleries", who: "grum", line: "Where the old guild hung its lanterns. Most of them still burn." },
  { theme: "crystalHollow", who: "flint", line: "Crystal that rings when you knock near it. Mind your ears." },
  { theme: "frostShaft", who: "hazel", line: "Cold enough that your breath hangs. The Heart is close, and still cold." },
  { theme: "emberDeep", who: "ash", line: "Right above the Heart. If it wakes anywhere, it wakes here." },
];

const WORDS = ["One", "Two", "Three", "Four", "Five"];

/**
 * What the card says for a zone.
 * @param {number} zone 0-based, as rules.zone(seed) gives it
 * @param {string} name the zone's name from the design tokens
 * @param {ReadonlyArray<{id:string,name:string}>} cast
 */
export function chapterFor(zone, name, cast) {
  const z = Number.isInteger(zone) && zone >= 0 && zone < CHAPTERS.length ? zone : 1;
  const c = CHAPTERS[z];
  const who = cast.find((k) => k.id === c.who);
  return { count: `Chapter ${WORDS[z]} of the Deep`, name, line: c.line, who: who ? who.name : "", whoId: c.who };
}

export class ChapterCard {
  /** @param {Document} doc */
  constructor(doc) {
    this.el = doc.getElementById("chapter");
    this.count = doc.getElementById("chapter-count");
    this.name = doc.getElementById("chapter-name");
    this.words = doc.getElementById("chapter-words");
    this.who = doc.getElementById("chapter-who");
    this.face = doc.getElementById("chapter-face");
    this.timer = 0;
    this.done = null;
  }

  get open() {
    return this.done !== null;
  }

  /**
   * @param {{count:string,name:string,line:string,who:string}} c
   * @param {string|undefined} face a portrait URL, if one has been drawn
   * @param {() => void} done called once, when the card goes
   * @param {number} ms
   */
  show(c, face, done, ms = 2200) {
    this.count.textContent = c.count;
    this.name.textContent = c.name;
    this.words.textContent = c.line;
    this.who.textContent = c.who;
    if (face) this.face.src = face;
    this.face.hidden = !face;
    this.done = done;
    this.el.classList.add("show");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.skip(), ms);
  }

  /** Ends the card now (a key, a tap, or its time). */
  skip() {
    if (!this.done) return;
    clearTimeout(this.timer);
    const d = this.done;
    this.done = null;
    this.el.classList.remove("show");
    d();
  }

  clear() {
    clearTimeout(this.timer);
    this.done = null;
    this.el.classList.remove("show");
  }
}
