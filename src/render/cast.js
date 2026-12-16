// cast.js is the nine Knockers as the client needs them: model file, colours
// for the stand-in shown while a model loads, voice pitch, and the filter
// each one plays the shared faces through (docs/character-bible.md). Looks
// only; every gnome plays by the same rules.

export const CAST = Object.freeze([
  { id: "bramble", name: "Bramble", title: "the apprentice", coat: "#5F7A3E", cap: "#9E2B2B", beard: "#C0703A", skin: "#E8B48F", hat: "cap", voice: 1.25,
    filter: {} },
  { id: "flint", name: "Flint", title: "the surveyor", coat: "#4A6A8C", cap: "#B8913F", beard: "#3A2E26", skin: "#D9A37E", hat: "helmet", voice: 0.9,
    filter: { laugh: "smirk", happy: "smirk" } },
  { id: "grum", name: "Grum", title: "the charge-master", coat: "#B08A3A", cap: "#7A2626", beard: "#ECE6DA", skin: "#E0AC8A", hat: "cap", voice: 0.7,
    filter: { happy: "calm", laugh: "smirk", worried: "angry" } },
  { id: "ash", name: "Ash", title: "the demolition veteran", coat: "#3C3A38", cap: "#1E1C1B", beard: "#1E1C1B", skin: "#C98E6A", hat: "mohawk", voice: 0.8,
    filter: { worried: "calm", scared: "angry", happy: "smirk" } },
  { id: "pip", name: "Pip", title: "the lamp-tender", coat: "#E8DCC6", cap: "#D98AA6", beard: null, skin: "#F0C2A2", hat: "beanie", voice: 1.5,
    filter: { scared: "worried", angry: "worried" } },
  { id: "tumble", name: "Tumble", title: "the tinkerer", coat: "#6E4A6E", cap: "#D07A2C", beard: "#8A5A3A", skin: "#E2A985", hat: "bandana", voice: 1.1,
    filter: { worried: "laugh", sad: "laugh" } },
  { id: "hazel", name: "Hazel", title: "the forewoman", coat: "#32583E", cap: "#2C385C", beard: null, hair: "#7A3C22", skin: "#D9A37E", hat: "cap", voice: 1.3,
    filter: { worried: "angry", sad: "angry" } },
  { id: "nell", name: "Nell", title: "the powder-keeper", coat: "#76323A", cap: "#E2E0E4", beard: null, hair: "#E2E0E4", skin: "#EEBA98", hat: "bun", voice: 1.15,
    filter: { angry: "smirk", laugh: "smirk", scared: "worried" } },
  { id: "wren", name: "Wren", title: "the tunnel runner", coat: "#467870", cap: "#D6A038", beard: null, hair: "#1E1818", skin: "#966246", hat: "ponytail", voice: 1.45,
    filter: { worried: "smirk", scared: "laugh" } },
]);

/** Who fills the three rival places, in turn: mixed so a run has both lads
 * and ladies whoever the player picks. */
const RIVALS = Object.freeze(["hazel", "flint", "nell", "grum", "wren", "ash", "bramble", "pip", "tumble"]);

/** Shape-key weights for each mood (face rig names, 06-design-tokens-and-art.md 6.2). */
export const MOODS = Object.freeze({
  calm: { smile: 0.25 },
  happy: { smile: 0.9, raised: 0.5 },
  laugh: { laugh: 1, raised: 0.8 },
  smirk: { smirk: 1, low: 0.6 },
  worried: { worried: 1, oh: 0.5 },
  scared: { worried: 1, grimace: 0.9 },
  angry: { angry: 1, grimace: 0.6 },
  dizzy: { worried: 0.6, oh: 1 },
  sad: { worried: 0.8, frown: 1 },
});

/** The mood a character actually shows for a shared mood. */
export const moodFor = (who, mood) => who.filter[mood] ?? mood;

/** The four gnomes of a run: the player's pick first, then three others. */
export function lineUp(playerId) {
  const first = CAST.find((c) => c.id === playerId) ?? CAST[0];
  const others = RIVALS.filter((id) => id !== first.id).slice(0, 3);
  return [first, ...others.map((id) => CAST.find((c) => c.id === id))];
}
