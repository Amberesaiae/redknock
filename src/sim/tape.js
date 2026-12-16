// tape.js records the player's input symbol for every tick and turns it into
// tape text with the rules' own encoder, so the client never writes the tape
// format itself (replay format, docs/foundations/03-replay-format.md).
// A finished run is kept in storage until it is saved, so a failed save or a
// closed tab never loses it (05-client.md 5.5).

export class Tape {
  /** @param {number} maxTicks the rules' RunTicks */
  constructor(maxTicks) {
    this.bytes = new Uint8Array(maxTicks);
    this.n = 0;
  }
  reset() {
    this.n = 0;
  }
  /** Records one tick's symbol (0 to 9). Extra ticks past the end are ignored. */
  push(sym) {
    if (this.n < this.bytes.length) this.bytes[this.n++] = sym;
  }
  get length() {
    return this.n;
  }
  /** @param {{encodeTape:(b:Uint8Array,n:number)=>string}} rules */
  encode(rules) {
    return rules.encodeTape(this.bytes, this.n);
  }
}

/**
 * Turns tape text back into one symbol per tick, for playing a run back on
 * screen (your own, or a ghost read from the realm). It follows the same
 * rules as engine.DecodeTape and refuses what that refuses; the rules' own
 * replay() is still what decides whether a tape is valid (05-client.md 5.5).
 * @param {string} text
 * @param {number} maxTicks the rules' RunTicks
 * @returns {Uint8Array|null} null for a tape the rules would refuse
 */
export function decodeTape(text, maxTicks) {
  if (typeof text !== "string" || text.length === 0 || text.length > maxTicks) return null;
  const out = new Uint8Array(maxTicks);
  let total = 0;
  let prev = -1;
  let i = 0;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (c < 97 || c > 106) return null; // 'a'..'j'
    const sym = c - 97;
    if (sym === prev) return null;
    prev = sym;
    i++;
    let count = 1;
    if (i < text.length && isDigit(text.charCodeAt(i))) {
      if (text.charCodeAt(i) === 48) return null; // no leading zero
      count = 0;
      while (i < text.length && isDigit(text.charCodeAt(i))) {
        count = count * 10 + (text.charCodeAt(i) - 48);
        if (count > maxTicks) return null;
        i++;
      }
      if (count < 2) return null;
    }
    if (total + count > maxTicks) return null;
    out.fill(sym, total, total + count);
    total += count;
  }
  return out.subarray(0, total);
}

const isDigit = (c) => c >= 48 && c <= 57;

const KEY = "redknock.pendingRun.v1";
const QUARANTINE_KEY = "redknock.pendingRun.quarantine.v1";
const PART_ONE_KEY = "redknock.partOne.v1";

/**
 * A run waiting to be saved: everything SubmitRun needs, plus what the
 * results screen shows. Only one is kept: the latest.
 * @typedef {{day:number, seed:number, tape:string, score:number, ticks:number, hash:number, rules:number, at:number}} PendingRun
 */

/**
 * Strict shape check for a pending run (S3-25). Storage can hold anything —
 * an edited entry, a run kept by an older build, a half-written value — and
 * a run that fails here must never be offered for saving: the realm would
 * refuse it after the player paid to send it. Bounds are generous where the
 * rules are the real judge (score), exact where the format is (the tape must
 * decode, canonically, to exactly `ticks` inputs).
 * @param {unknown} r
 * @param {{maxTicks?:number, now?:number}} [o] maxTicks is the rules' RunTicks
 * @returns {PendingRun|null} a clean copy with only the known fields, or null
 */
export function validatePending(r, { maxTicks = 2400, now = Date.now() } = {}) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const uint32 = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
  if (!Number.isInteger(r.day) || r.day < 1 || r.day > 999999) return null;
  if (!uint32(r.seed) || !uint32(r.hash)) return null;
  if (!Number.isInteger(r.score) || r.score < 0 || r.score > 1_000_000) return null;
  if (!Number.isInteger(r.ticks) || r.ticks < 1 || r.ticks > maxTicks) return null;
  if (!Number.isInteger(r.rules) || r.rules < 1 || r.rules > 9999) return null;
  // `at` is when the run finished (ms). Zero is an old fixture/unknown; a
  // time far in the future means the entry is not one of ours.
  if (!Number.isInteger(r.at) || r.at < 0 || r.at > now + 7 * 86400000) return null;
  if (typeof r.tape !== "string") return null;
  const decoded = decodeTape(r.tape, maxTicks);
  if (!decoded || decoded.length !== r.ticks) return null;
  return { day: r.day, seed: r.seed, tape: r.tape, score: r.score, ticks: r.ticks, hash: r.hash, rules: r.rules, at: r.at };
}

/**
 * Whether a structurally valid pending run may be saved now. The realm
 * accepts today and yesterday (board.DayGrace = 1, board/days.go Open), so a
 * run finished just before midnight UTC is still saveable the next day; it
 * closes at the end of that day. A run from another rules version can never
 * be saved by this build — the realm replays with its own rules — so it is
 * reported, never offered.
 * @param {PendingRun} run
 * @param {{today:number, rulesVersion:number}} o
 * @returns {"today"|"yesterday"|"closed"|"future"|"wrong-rules"}
 */
export function pendingStatus(run, { today, rulesVersion, realmRules = null }) {
  if (run.rules !== rulesVersion) return "wrong-rules";
  // Replay format 3.6: the realm scores a run only by the rules it plays, so
  // a page whose rules differ from the realm's must not submit (the realm
  // would refuse the run as forged after the fee is paid).
  if (realmRules !== null && realmRules !== rulesVersion) return "realm-rules";
  if (run.day === today) return "today";
  if (run.day === today - 1) return "yesterday";
  return run.day > today ? "future" : "closed";
}

/** @param {Storage|undefined} store @param {PendingRun} run @returns {boolean} kept */
export function keepPending(store, run) {
  const clean = validatePending(run);
  if (!clean) return false;
  try {
    store?.setItem(KEY, JSON.stringify(clean));
    return true;
  } catch {
    // Storage full or blocked (private mode): the run stays in memory only.
    return false;
  }
}

/**
 * Reads the pending run. An entry that fails validation is quarantined —
 * moved aside under a separate key and removed from the live slot — so it
 * is never offered, never crashes the page, and is not silently destroyed.
 * @param {Storage|undefined} store
 * @param {{maxTicks?:number}} [o]
 * @returns {PendingRun|null}
 */
export function loadPending(store, o) {
  let raw;
  try {
    raw = store?.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const clean = validatePending(parsed, o);
  if (clean) return clean;
  try {
    store?.setItem(QUARANTINE_KEY, String(raw).slice(0, 8192));
    store?.removeItem(KEY);
  } catch {
    // Storage blocked: the bad entry stays unread; the page still works.
  }
  return null;
}

/**
 * Clears the pending run. With `expected`, only that exact run is cleared:
 * a slow save resolving after a newer run was kept must not delete the
 * newer run (the clearPending race, S3-25).
 * @param {Storage|undefined} store
 * @param {PendingRun} [expected]
 * @returns {boolean} whether the slot was cleared
 */
export function clearPending(store, expected) {
  try {
    if (expected) {
      const current = loadPending(store);
      if (!current) return false;
      const same =
        current.day === expected.day && current.tape === expected.tape &&
        current.score === expected.score && current.at === expected.at;
      if (!same) return false;
    }
    store?.removeItem(KEY);
    store?.removeItem(PART_ONE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * A long run is saved in two transactions (05-client.md 5.5). Between them
 * the device notes which account sent part one, so that after a reload or a
 * closed wallet the page can read that account's PendingJSON (a free read,
 * no wallet) and offer part two. The note is written just before part one
 * is sent (confirmed false) and again once the realm shows it (confirmed
 * true); `runs` is the account's run count before part two, the baseline
 * for telling whether part two landed. It belongs to one pending run and
 * is ignored for any other.
 * @typedef {{caller:string, runs?:number, confirmed:boolean, day:number, score:number, ticks:number, at:number}} PartOneNote
 */
const sameRunAs = (a, run) => a.day === run.day && a.score === run.score && a.ticks === run.ticks && a.at === run.at;

/** @param {Storage|undefined} store @param {PendingRun} run @param {{caller:string, runs?:number, confirmed?:boolean}} o @returns {boolean} */
export function notePartOne(store, run, { caller, runs, confirmed = false }) {
  if (!run || typeof caller !== "string" || !/^g1[a-z0-9]{1,90}$/.test(caller)) return false;
  const note = { caller, confirmed: confirmed === true, day: run.day, score: run.score, ticks: run.ticks, at: run.at };
  if (Number.isInteger(runs) && runs >= 0) note.runs = runs;
  try {
    store?.setItem(PART_ONE_KEY, JSON.stringify(note));
    return true;
  } catch {
    return false;
  }
}

/**
 * The part-one note for exactly this run, or null. A note for another run,
 * or one that fails its shape check, is removed.
 * @param {Storage|undefined} store @param {PendingRun|null} run @returns {PartOneNote|null}
 */
export function partOneFor(store, run) {
  let n = null;
  try {
    const raw = store?.getItem(PART_ONE_KEY);
    if (!raw) return null;
    n = JSON.parse(raw);
  } catch {
    n = null;
  }
  const ok = n && typeof n === "object" && typeof n.caller === "string" && /^g1[a-z0-9]{1,90}$/.test(n.caller) &&
    typeof n.confirmed === "boolean" && Number.isInteger(n.day) && Number.isInteger(n.score) &&
    Number.isInteger(n.ticks) && Number.isInteger(n.at) && (n.runs === undefined || (Number.isInteger(n.runs) && n.runs >= 0));
  if (ok && run && sameRunAs(n, run)) {
    const out = { caller: n.caller, confirmed: n.confirmed, day: n.day, score: n.score, ticks: n.ticks, at: n.at };
    if (n.runs !== undefined) out.runs = n.runs;
    return out;
  }
  if (!ok || run) clearPartOne(store); // malformed, or for another run
  return null;
}

/** @param {Storage|undefined} store */
export function clearPartOne(store) {
  try {
    store?.removeItem(PART_ONE_KEY);
  } catch {
    // Storage blocked: nothing to clear.
  }
}
