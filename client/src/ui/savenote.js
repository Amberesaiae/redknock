// savenote.js holds the words the page shows while a run is saved to the
// chain (05-client.md 5.5): the note under the save button and the button
// itself, for one approval or two. Plain functions of what main.js hands
// them, so every state's words are tested without a page. Text only: the
// caller sets it with textContent.
//
// A run of the realm's PartTicks ticks or fewer is saved with one Adena
// approval. A longer run is checked in two parts, so the player approves
// twice; the words say "part 1 of 2" and "part 2 of 2" plainly, show each
// part's fee, and always say the run stays on this device until it is in.

/** Where a fee figure came from, in a few words. */
export function feeBasis(est) {
  if (est?.source === "simulated") return "priced from a simulation of this run";
  if (est?.kind === "submit" && est?.gasWanted > 2_000_000_000) return "estimated from measured full-run replays; the wallet shows the final fee";
  return "a cautious estimate; the wallet shows the final fee";
}

/** "Not sent: User rejected." without doubled full stops. */
function reason(msg) {
  const t = String(msg ?? "").trim().replace(/[.\s]+$/, "");
  return t ? `${t}.` : "";
}

const gas = (est) => `${est.gasWanted.toLocaleString("en-US")} gas`;

export const SAVE_WORDS = Object.freeze({
  pricing: "Checking your wallet and pricing the save…",
  sendingSingle: "Approve in Adena, then we check the realm recorded it…",
  sendingPart1: "Approve part 1 of 2 in Adena. Then we check the realm has it…",
  sendingPart2: "Approve part 2 of 2 in Adena. Then we check the realm recorded it…",
  finishButton: "Finish saving (part 2 of 2)",
  startAgainButton: "Start saving again",
  checkAgainButton: "Check again",
});

/**
 * The note and button once a save is priced (prepareSave's answer).
 * @param {object} prep  prepareSave / prepareFinish result
 * @param {string} score the run's score, already formatted ("1,250 points")
 * @returns {{note:string, button:string}}
 */
export function pricedWords(prep, score) {
  if (prep.stage === "single") {
    const est = prep.estimate;
    return {
      note:
        `Saving your run of ${score} replays it on the chain: about ${est.feeText} in gas ` +
        `(${gas(est)}, ${feeBasis(est)}). A small storage deposit may be added by the chain. ` +
        "Approve in Adena to save, or just play again — the run stays on this device either way.",
      button: `Approve in Adena (about ${est.feeText})`,
    };
  }
  if (prep.stage === "start") {
    const { start, finish } = prep.estimates;
    const replacing = prep.replacing
      ? " A part 1 for a different run is waiting on the chain; sending this one replaces it."
      : "";
    return {
      note:
        `Your run of ${score} is long, so the chain checks it in two parts and Adena asks you twice. ` +
        `Part 1 costs about ${start.feeText} in gas and part 2 about ${finish.feeText} ` +
        `(${feeBasis(start)}). A small storage deposit may be added by the chain.${replacing} ` +
        "The run stays on this device until both parts are in.",
      button: `Approve part 1 of 2 in Adena (about ${start.feeText})`,
    };
  }
  // stage "finish": part one is on the chain, waiting for part two.
  const est = prep.estimate;
  return {
    note: `Part 1 checked. Approve part 2 of 2 in Adena: about ${est.feeText} in gas (${gas(est)}, ${feeBasis(est)}).`,
    button: `Approve part 2 of 2 in Adena (about ${est.feeText})`,
  };
}

/**
 * The note once the realm shows the run.
 * @param {{rank:number}} r @param {"today"|"yesterday"} when @param {boolean} [already]
 */
export function savedWords(r, when, already = false) {
  if (already) {
    return r.rank ? `Already saved: rank ${r.rank} for ${when}. The realm shows this run.` : "Already saved. The realm shows this run.";
  }
  return r.rank ? `Saved: rank ${r.rank} for ${when}. The realm replayed it and agreed.` : "Saved. The realm replayed it and agreed.";
}

/**
 * The note and button when a step fails. `stage` is the step that was
 * being approved ("single", "start" or "finish").
 * @param {"single"|"start"|"finish"} stage @param {Error & {code?:string, part?:number}} e
 * @param {{feeText:string}|null} [est] the estimate still in hand, if any
 * @returns {{note:string, button:string|null, hide?:boolean}} button null keeps the current label; hide: nothing more to press
 */
export function failedWords(stage, e, est = null) {
  if (e?.code === "day-closed") {
    return { note: `${reason(e.message)} The run stays on this device only.`, button: null, hide: true };
  }
  if (e?.code === "part-one-gone") {
    return { note: e.message, button: SAVE_WORDS.startAgainButton };
  }
  if (e?.code === "unconfirmed") {
    return { note: e.message, button: stage === "single" ? "Price it again" : SAVE_WORDS.checkAgainButton };
  }
  if (e?.code === "account-changed") {
    return { note: e.message, button: stage === "finish" ? SAVE_WORDS.finishButton : "Carve it into the mountain" };
  }
  if (stage === "finish") {
    return {
      note: `Part 2 was not sent: ${reason(e?.message)} Part 1 is checked and waits on the chain, and your run stays on this device.` +
        (est ? ` Part 2 costs about ${est.feeText}.` : ""),
      button: SAVE_WORDS.finishButton,
    };
  }
  if (stage === "start") {
    return {
      note: `Part 1 was not sent: ${reason(e?.message)} Nothing is saved yet, and your run stays on this device.`,
      button: null,
    };
  }
  return { note: `Not saved: ${reason(e?.message)}`, button: null };
}

/** Part one confirmed, but part two could not be priced yet. */
export function partTwoUnpricedWords(e) {
  return {
    note: `Part 1 checked. Part 2 could not be priced yet: ${reason(e?.message)} Your run stays on this device.`,
    button: SAVE_WORDS.finishButton,
  };
}

/**
 * The saved-runs note on the title card after a reload, from
 * Chain.resume's offer.
 * @param {{offer:string, rank?:number}} r @param {string} score @param {"today"|"yesterday"} when
 * @returns {{line:string, button:string|null}|null} null keeps the plain note
 */
export function resumeWords(r, score, when) {
  switch (r.offer) {
    case "finish":
      return {
        line: `Part 1 of your run of ${score} from ${when} is checked on the chain. Approve part 2 to finish saving it.`,
        button: SAVE_WORDS.finishButton,
      };
    case "start-again":
      return {
        line: `Part 1 of your run of ${score} from ${when} is no longer waiting on the chain, so saving starts again from part 1.`,
        button: SAVE_WORDS.startAgainButton,
      };
    case "saved":
      return { line: savedWords({ rank: r.rank ?? 0 }, when, true), button: null };
    default:
      return null;
  }
}
