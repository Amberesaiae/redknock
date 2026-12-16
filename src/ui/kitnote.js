// kitnote.js words what a pickup gave, in the game's own words, for the
// short note under the HUD (docs/ui-polish.md "Feedback"). Plain functions
// of the snapshot so tests can read every line; the rules already decided
// the pickup, this only names it.

import { Kit, KitCap } from "../sim/snapshot.js";

/** Short names, for notes and labels. */
export const KIT_NAME = Object.freeze({ [Kit.Satchel]: "Powder satchel", [Kit.Horn]: "Powder horn", [Kit.Boots]: "Iron-toe boots" });
/** The HUD icon each kind shares (data-thumb names, render/thumbs.js). */
export const KIT_THUMB = Object.freeze({ [Kit.Satchel]: "satchel", [Kit.Horn]: "horn", [Kit.Boots]: "boots" });

/**
 * The note for kit the player just took: one short line, the kit and its
 * level ("Powder horn · Reach 3 of 6"). Only the run's first note adds a
 * few words on what kit does, so later pickups are a glance, not a read
 * (clarity verdict, 16 Dec: notes short and brief).
 * @param {number} kind snapshot Kit
 * @param {{charges:number, reach:number, boots:boolean}} g the player after the pickup
 * @param {boolean} first true for the run's first pickup
 * @returns {{kind:number, title:string, detail:string, level:string, max:boolean}}
 */
export function gainedNote(kind, g, first = false) {
  switch (kind) {
    case Kit.Satchel: {
      const max = g.charges >= KitCap.maxCharges;
      return {
        kind, max,
        title: KIT_NAME[kind],
        level: max ? "Charges full" : `Charges ${g.charges} of ${KitCap.maxCharges}`,
        detail: first ? "One more charge at once. Kept all run." : "",
      };
    }
    case Kit.Horn: {
      const max = g.reach >= KitCap.maxReach;
      return {
        kind, max,
        title: KIT_NAME[kind],
        level: max ? "Reach full" : `Reach ${g.reach} of ${KitCap.maxReach}`,
        detail: first ? "Knocks reach one further. Kept all run." : "",
      };
    }
    case Kit.Boots:
      return { kind, max: true, title: KIT_NAME[kind], level: "Kick on", detail: "Walk into a charge to kick it." };
    default:
      return { kind, max: false, title: "Kit", level: "", detail: "" };
  }
}

/**
 * The quieter note for kit left on the floor because the player is at the cap.
 * @param {number} kind snapshot Kit
 * @returns {{kind:number, title:string, detail:string, level:string, full:true}}
 */
export function leftNote(kind) {
  switch (kind) {
    case Kit.Satchel:
      return { kind, full: true, title: "Satchel full", level: "", detail: "" };
    case Kit.Horn:
      return { kind, full: true, title: "Horn full", level: "", detail: "" };
    default:
      return { kind, full: true, title: "Boots already on", level: "", detail: "" };
  }
}

/** A HUD level as "3 of 6" for screen readers. */
export const ofCap = (v, cap) => `${v} of ${cap}`;
