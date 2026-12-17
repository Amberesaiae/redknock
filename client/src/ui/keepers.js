// keepers.js fills the Keepers wall on the hub: the day's best runs as the
// realm holds them (LeaderboardJSON), top ten, each with a Watch button that
// plays its saved inputs back, and a line on where your own best on this
// device would stand. Words are set with textContent only. The wall shows
// what the realm says; it never claims a run is carved that the realm has
// not listed.

import { points, shortAddress } from "./prefs.js";

export const WALL_ROWS = 10;

/**
 * Where a score would stand among ranked rows (1-based): after every row
 * that beats it, and after equal scores already carved (they came first).
 * @param {Array<{score:number}>} rows best first
 * @param {number} score
 */
export function standing(rows, score) {
  let n = 1;
  for (const r of rows) if ((r.score | 0) >= score) n++;
  return n;
}

const ORD = (n) => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};
export { ORD as ordinal };

export class Keepers {
  /** @param {Document} doc */
  constructor(doc) {
    this.doc = doc;
    this.list = doc.getElementById("keepers-list");
    this.note = doc.getElementById("keepers-note");
    this.you = doc.getElementById("keepers-you");
    this.sub = doc.getElementById("keepers-sub");
    this.tabs = { today: doc.getElementById("keepers-today"), yday: doc.getElementById("keepers-yday") };
    this.which = "today";
    this.onPick = null; // (which) => void
    for (const [k, b] of Object.entries(this.tabs)) {
      b.addEventListener("click", () => {
        if (this.which === k) return;
        this.select(k);
        this.onPick?.(k);
      });
    }
  }

  select(which) {
    this.which = which;
    for (const [k, b] of Object.entries(this.tabs)) {
      b.setAttribute("aria-selected", String(k === which));
      b.tabIndex = k === which ? 0 : -1;
    }
    this.sub.textContent = which === "today" ? "Carved into the mountain today" : "Yesterday's Keepers, carved for good";
  }

  /** A line in place of the list: reading, offline, empty or failed. */
  say(text) {
    this.list.replaceChildren();
    this.list.hidden = true;
    this.note.hidden = false;
    this.note.textContent = text;
  }

  /**
   * @param {Array<{rank:number, player:string, score:number}>} rows best first
   * @param {(rank:number) => void} onWatch
   */
  rows(rows, onWatch) {
    const doc = this.doc;
    this.note.hidden = true;
    this.list.hidden = false;
    this.list.replaceChildren();
    for (const r of rows.slice(0, WALL_ROWS)) {
      const rank = r.rank | 0;
      const li = doc.createElement("li");
      li.className = rank <= 3 ? `keeper top top-${rank}` : "keeper";
      const no = doc.createElement("span");
      no.className = "keeper-rank";
      no.textContent = String(rank);
      const who = doc.createElement("span");
      who.className = "keeper-who";
      who.textContent = shortAddress(r.player);
      who.title = r.player;
      const sc = doc.createElement("span");
      sc.className = "keeper-score";
      sc.textContent = points(r.score | 0);
      const watch = doc.createElement("button");
      watch.type = "button";
      watch.className = "keeper-watch";
      watch.textContent = "Watch";
      watch.setAttribute("aria-label", `Watch rank ${rank}'s run`);
      watch.addEventListener("click", () => onWatch(rank));
      li.append(no, who, sc, watch);
      this.list.append(li);
    }
  }

  /** Your line under the wall; hidden when there is nothing true to say. */
  yours(text) {
    this.you.hidden = !text;
    this.you.textContent = text ?? "";
  }
}
