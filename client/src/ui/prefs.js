// prefs.js keeps what the player chose on this device: settings, their
// Knocker, and their best score for each day. It holds no rules and nothing
// that counts on the chain; a lost or edited entry only changes what this
// screen shows (05-client.md 5.5). Every reader checks what it reads, because
// storage can hold anything.

const SETTINGS = "redknock.settings.v1";
const BESTS = "redknock.best.v1";
const GUIDE = "redknock.guide.v1";
const STORY = "redknock.story.v1";
const FLOWN = "redknock.flown.v1";
const KEEP_DAYS = 30;

/** @typedef {{volume:number, muted:boolean, reduceMotion:boolean, quality:"high"|"low", pick:string}} Settings */

/** @param {{reduceMotion?:boolean}} [defaults] @returns {Settings} */
export function defaultSettings({ reduceMotion = false } = {}) {
  return { volume: 0.7, muted: false, reduceMotion, quality: "high", pick: "bramble" };
}

/**
 * @param {Storage|undefined} store
 * @param {Settings} base defaults to fill gaps with
 * @param {string[]} castIds the Knockers a pick may name
 * @returns {Settings}
 */
export function loadSettings(store, base, castIds) {
  const s = { ...base };
  const raw = read(store, SETTINGS);
  if (!raw || typeof raw !== "object") return s;
  if (Number.isFinite(raw.volume)) s.volume = Math.min(1, Math.max(0, raw.volume));
  if (typeof raw.muted === "boolean") s.muted = raw.muted;
  if (typeof raw.reduceMotion === "boolean") s.reduceMotion = raw.reduceMotion;
  if (raw.quality === "high" || raw.quality === "low") s.quality = raw.quality;
  if (castIds.includes(raw.pick)) s.pick = raw.pick;
  return s;
}

/** @param {Storage|undefined} store @param {Settings} s */
export function saveSettings(store, s) {
  write(store, SETTINGS, s);
}

/** @returns {Record<string, number>} day number → best score */
export function loadBests(store) {
  const raw = read(store, BESTS);
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (/^\d{1,7}$/.test(k) && Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}

/**
 * Records a score for a day if it beats the one kept, and forgets days older
 * than a month. Returns the best before this run (0 if none).
 */
export function recordBest(store, day, score) {
  const bests = loadBests(store);
  const before = bests[day] ?? 0;
  if (score > before) bests[day] = score;
  for (const k of Object.keys(bests)) if (Number(k) < day - KEEP_DAYS) delete bests[k];
  write(store, BESTS, bests);
  return before;
}

/** m:ss from ticks */
export function clock(ticks, tps) {
  const s = Math.max(0, Math.ceil(ticks / tps));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A score with thousands separated, the same in every locale's digits. */
export function points(n) {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** g1abc…wxyz: enough of an address to tell players apart. */
export function shortAddress(a) {
  return typeof a === "string" && a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : String(a ?? "");
}

/**
 * True once the first-run guide has been seen or skipped on this device.
 * Only an exact stored record counts, so anything else shows it again.
 */
export function guideSeen(store) {
  const raw = read(store, GUIDE);
  return !!raw && typeof raw === "object" && raw.seen === true;
}

/** @param {Storage|undefined} store @param {boolean} seen */
export function markGuide(store, seen) {
  if (seen) write(store, GUIDE, { seen: true });
  else {
    try {
      store?.removeItem(GUIDE);
    } catch {
      // Blocked storage: the guide shows again next time anyway.
    }
  }
}

/** True once the opening story has been seen or skipped (docs/lore.md). @param {Storage|undefined} store */
export function storySeen(store) {
  const raw = read(store, STORY);
  return !!raw && typeof raw === "object" && raw.seen === true;
}

/** @param {Storage|undefined} store */
export function markStory(store) {
  write(store, STORY, { seen: true });
}

/** Whether this device has made the long move from the camp down to the
 * board once (render/camp.js): later moves are shorter. */
export function flownDown(store) {
  const raw = read(store, FLOWN);
  return !!raw && typeof raw === "object" && raw.once === true;
}

export function markFlown(store) {
  write(store, FLOWN, { once: true });
}

function read(store, key) {
  try {
    const raw = store?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(store, key, value) {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the choice lasts until the tab closes.
  }
}
