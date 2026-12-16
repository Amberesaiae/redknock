// gno.js is the only file that talks to the network or the wallet
// (05-client.md 5.1, 5.5). Reads are free ABCI queries (vm/qeval_json and
// vm/qrender); saving a run is one Adena DoContract with /vm.m_call to
// SubmitRun, which the player approves in their wallet. Nothing here signs,
// holds a key, or sends without that approval. With settings offline or
// half-configured every function refuses before touching the network.
//
// Saving, in order (decision 0008, workflow submit-run):
//   1. prepareSave: fresh wallet account (never a stale cached address,
//      chain id must be present and match), the realm's PartTicks, then
//      estimate gas and fee so the player sees the cost BEFORE any
//      approval pop-up.
//   2. A run of PartTicks ticks or fewer: submit, one DoContract to
//      SubmitRun. A longer run is checked in two transactions so each
//      stays well under the block gas limit: savePartOne (StartRun, the
//      first PartTicks ticks), then prepareFinish + finishSave (FinishRun,
//      the rest). Two approvals; the rules and the score do not change.
//   3. Confirm by reading the realm, with bounded retries: PendingJSON
//      after part one, PlayerJSON + LeaderboardJSON after the run is
//      recorded. Wallet success alone is NOT confirmation; each step
//      resolves only when the realm shows it, and throws UnconfirmedError
//      otherwise, so the caller keeps the pending run.

import { settings as defaults, realmPathOf, validateSettings } from "./settings.js";
import { withTimeout, TimeoutError } from "../timeout.js";
import { decodeTape } from "../sim/tape.js";

export { TimeoutError };

/** Official Adena extension listing (verified 2026-12-16 via onbloc/adena-wallet README). */
export const ADENA_INSTALL_URL = "https://chromewebstore.google.com/detail/adena/oefglhbffgfkcpboeackfgdagmlnihnh";

export class OfflineError extends Error {
  constructor(message = "Saving to the chain is not switched on in this build.") {
    super(message);
    this.name = "OfflineError";
    this.code = "offline";
  }
}

/** Half-filled owner config: named, never silently aimed at a placeholder. */
export class NotConfiguredError extends OfflineError {
  constructor(problems) {
    super(`The chain is not configured in this build (${problems.join("; ")}). Your run is kept on this device.`);
    this.name = "NotConfiguredError";
    this.code = "not-configured";
    this.problems = problems;
  }
}

/** Sent (or maybe sent) but the realm does not show it yet. Keep pending. */
export class UnconfirmedError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = "UnconfirmedError";
    this.code = "unconfirmed";
    Object.assign(this, detail); // {hash, height, attempts, part}
  }
}

/** Part two was asked for, but the realm holds no matching part one. */
export class PartOneGoneError extends Error {
  constructor(message = "Part 1 is no longer waiting on the chain, so saving starts again from part 1. Your run stays on this device.", detail = {}) {
    super(message);
    this.name = "PartOneGoneError";
    this.code = "part-one-gone";
    Object.assign(this, detail); // {pending, state}
  }
}

// Gas. MEASURED 16 Dec on gno's in-memory integration node, which charges
// for storage reads as a chain does (scripts/tx-gas.sh; realm spec 4.12,
// testing 7.7): one SubmitRun of a full 2,400-tick run cost 2.96 billion
// gas (its replay alone reads 2.50 billion in `gno test`). The live Onyx
// block limit is 3,000,000,000, and a transaction cannot ask for more gas
// than a block holds, so gas wanted is capped just under it: a full run
// does not fit with any margin, so the page saves a run longer than
// PartTicks in two transactions (below). MEASURED_SUBMIT_GAS bounds a
// one-call save, which the page sends only for runs of PartTicks or fewer. The designed flow is
// simulate-then-send (04-realm.md 4.8, decision 0008), but no simulation
// endpoint or Adena simulation call is documented anywhere in this repo, so
// none is invented here: a simulator can be injected (Chain option
// `simulate`, see below) once its real shape is verified on testnet. Until
// then the fallback is the measured maximum plus an explicit margin, capped
// at MAX_GAS_WANTED.
export const MEASURED_SUBMIT_GAS = Object.freeze({ min: 2_960_000_000, max: 2_970_000_000 });
export const GAS_MARGIN = 1.15;
export const BLOCK_GAS_LIMIT = 3_000_000_000; // Onyx consensus_params, read 16 Dec
export const MAX_GAS_WANTED = BLOCK_GAS_LIMIT - 1_000_000;
export const FALLBACK_GAS_WANTED = Math.min(Math.ceil(MEASURED_SUBMIT_GAS.max * GAS_MARGIN), MAX_GAS_WANTED); // 2,999,000,000

// Two-part saving. A run longer than the realm's PartTicks() is checked in
// two transactions (StartRun replays the first PartTicks ticks and keeps
// the state; FinishRun replays the rest and records the run), so each one
// stays well under the block limit. PART_TICKS is the fallback when the
// realm cannot be read; the realm's own answer wins.
export const PART_TICKS = 1200;
// Per-part gas, MEASURED 16 Dec on gno's in-memory node (scripts/tx-gas.sh)
// for day 20800 and the four heaviest autopilot days of 60: StartRun
// 1.53-1.64 billion, FinishRun 1.47-1.59 billion. Every part is still
// priced by its own simulation when a simulator is wired in; these only
// bound the fallback, 1.89 billion with the margin, 37% under the limit.
export const MEASURED_PART_GAS = Object.freeze({
  measured: true,
  start: Object.freeze({ min: 1_531_687_019, max: 1_640_002_419 }),
  finish: Object.freeze({ min: 1_468_276_983, max: 1_592_175_016 }),
});
const partFallback = (range) => Math.min(Math.ceil(range.max * GAS_MARGIN), MAX_GAS_WANTED);
export const PART_FALLBACK_GAS = Object.freeze({
  start: partFallback(MEASURED_PART_GAS.start), // 1,886,002,782
  finish: partFallback(MEASURED_PART_GAS.finish),
  // A SubmitRun of PartTicks ticks or fewer replays no more than one part
  // and records the run, so it is bounded by the larger part.
  single: Math.max(partFallback(MEASURED_PART_GAS.start), partFallback(MEASURED_PART_GAS.finish)),
});

/** Fee in ugnot for a gasWanted at the configured floor price. */
export function gasFeeFor(gasWanted, s = defaults) {
  const price = Number(s.gasPriceUgnotPer1000Gas) > 0 ? Number(s.gasPriceUgnotPer1000Gas) : 1;
  return Math.ceil(gasWanted / 1000) * price;
}

/** "2748500 ugnot" as a player-facing "2.75 GNOT" (1 GNOT = 1,000,000 ugnot). */
export function formatGnot(ugnot) {
  const gnot = ugnot / 1_000_000;
  return `${gnot >= 0.01 ? gnot.toFixed(2) : gnot.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")} GNOT`;
}

const b64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const unb64 = (data) => new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));

/** Quotes a Go string literal for a qeval expression (ASCII-safe). */
export function goString(s) {
  return '"' + String(s).replace(/[\\"]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`) + '"';
}

/** The JSON-RPC body for an abci_query. */
export function abciQueryBody(path, data, id = 1) {
  return { jsonrpc: "2.0", id, method: "abci_query", params: { path, data: b64(data) } };
}

/**
 * Reads the bytes an abci_query answered with. A failed query still comes
 * back as HTTP 200, with the failure at response.ResponseBase.Error, so that
 * is checked first (docs.gno.land, JSON-RPC endpoints).
 */
export function abciData(json) {
  if (json?.error) throw new Error(`node: ${json.error.message ?? JSON.stringify(json.error)}`);
  const base = json?.result?.response?.ResponseBase;
  if (!base) throw new Error("node: answer had no response");
  if (base.Error) throw new Error(`node: ${base.Log || JSON.stringify(base.Error)}`);
  return base.Data ? unb64(base.Data) : "";
}

/**
 * vm/qeval_json answers with {"results":[typed values]} on the live Onyx
 * node (verified 2026-12-16: LeaderboardJSON(20803) ->
 * {"results":[{"T":{...},"V":{"@type":"/gno.StringValue","value":"[]"}}]}).
 * Older nodes answered with the bare array; accept both. Our read
 * functions each return one string, whose text is at V.value.
 */
export function stringResult(text) {
  const parsed = JSON.parse(text);
  const vals = Array.isArray(parsed) ? parsed : parsed?.results;
  const v = Array.isArray(vals) ? vals[0]?.V : undefined;
  if (!v || v["@type"] !== "/gno.StringValue" || typeof v.value !== "string") {
    throw new Error("node: expected one string result");
  }
  return v.value;
}

/** The message for Adena that calls SubmitRun(day, tape, claimed). */
export function submitMessage(caller, run, s = defaults) {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: realmPathOf(s),
      func: "SubmitRun",
      args: [String(run.day), run.tape, String(run.score)],
    },
  };
}

/** StartRun(day, tape, claimed): part one of a long run. */
export function startRunMessage(caller, run, s = defaults) {
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: "",
      pkg_path: realmPathOf(s),
      func: "StartRun",
      args: [String(run.day), run.tape, String(run.score)],
    },
  };
}

/** FinishRun(): part two; the realm finishes the caller's waiting run. */
export function finishRunMessage(caller, s = defaults) {
  return { type: "/vm.m_call", value: { caller, send: "", pkg_path: realmPathOf(s), func: "FinishRun", args: [] } };
}

/** CancelRun(): clears the caller's waiting run. */
export function cancelRunMessage(caller, s = defaults) {
  return { type: "/vm.m_call", value: { caller, send: "", pkg_path: realmPathOf(s), func: "CancelRun", args: [] } };
}

/**
 * vm/qeval_json answers an int result as {"T":{PrimitiveType},"N":base64}
 * where N is the 8-byte little-endian value; a zero leaves N out (amino
 * omitempty). Read from gno v1.8.1 gno.land/pkg/sdk/vm (convert.go,
 * keeper_test.go "JSON integer"), not yet from a live node, so callers keep
 * a fallback.
 */
export function intResult(text) {
  const parsed = JSON.parse(text);
  const vals = Array.isArray(parsed) ? parsed : parsed?.results;
  const tv = Array.isArray(vals) ? vals[0] : undefined;
  // A string is a PrimitiveType too, but carries its text in V.
  if (!tv || tv.T?.["@type"] !== "/gno.PrimitiveType" || (tv.V !== undefined && tv.V !== null)) {
    throw new Error("node: expected one int result");
  }
  if (tv.N === undefined || tv.N === null || tv.N === "") return 0;
  const bytes = Uint8Array.from(atob(String(tv.N)), (c) => c.charCodeAt(0));
  if (bytes.length !== 8) throw new Error("node: int result is not 8 bytes");
  const n = new DataView(bytes.buffer).getBigInt64(0, true);
  if (n > BigInt(Number.MAX_SAFE_INTEGER) || n < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error("node: int result out of range");
  return Number(n);
}

/**
 * PendingJSON(addr) as a checked object, or null when nothing is waiting
 * ({}). Anything else malformed is an error, never a guess.
 * @returns {{day:number, claimed:number, upTo:number, ticks:number, height:number}|null}
 */
export function parsePending(text) {
  const p = JSON.parse(text);
  if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("node: PendingJSON is not an object");
  if (Object.keys(p).length === 0) return null;
  const whole = (v) => Number.isInteger(v) && v >= 0;
  if (!whole(p.day) || !whole(p.claimed) || !whole(p.upTo) || !whole(p.ticks) || !whole(p.height) ||
      p.day < 1 || p.ticks < 1 || p.upTo < 1 || p.upTo > p.ticks) {
    throw new Error("node: PendingJSON has an unexpected shape");
  }
  if (p.tape !== undefined && (typeof p.tape !== "string" || !/^[a-j0-9]+$/.test(p.tape))) {
    throw new Error("node: PendingJSON has an unexpected shape");
  }
  const out = { day: p.day, claimed: p.claimed, upTo: p.upTo, ticks: p.ticks, height: p.height };
  if (p.tape !== undefined) out.tape = p.tape;
  return out;
}

/** How many ticks a run lasts: its own count, else its tape decoded. */
export function ticksOf(run) {
  if (Number.isInteger(run?.ticks) && run.ticks > 0) return run.ticks;
  return decodeTape(run?.tape, 2400)?.length ?? 0;
}

/** 1 or 2: how many transactions saving this run takes. */
export function partsFor(run, partTicks = PART_TICKS) {
  return ticksOf(run) > partTicks ? 2 : 1;
}

/**
 * The matching rule between the realm's waiting run (PendingJSON) and a
 * run kept on this device: same day, same claimed score, same ticks.
 *   "none"    nothing is waiting on the chain
 *   "closed"  something is waiting, but its day can no longer be saved
 *             (the realm takes today and yesterday; `today` optional)
 *   "other"   a waiting run that is not this one
 *   "waiting" this run's part one is checked and waits for part two
 */
export function partOneState(pending, run, { today } = {}) {
  if (!pending) return "none";
  if (Number.isInteger(today) && (pending.day < today - 1 || pending.day > today)) return "closed";
  if (!run || pending.day !== run.day || pending.claimed !== run.score || pending.ticks !== ticksOf(run)) return "other";
  // The realm returns the waiting run's tape, so a different run with the
  // same day, score and length never passes for this one.
  if (pending.tape !== undefined && pending.tape !== run.tape) return "other";
  return "waiting";
}

/**
 * The realm's refusals ("redknock: ...", 04-realm.md) in player words.
 * Unknown text passes through unchanged.
 */
export function explainRefusal(text) {
  const t = String(text ?? "");
  if (/redknock: day closed/.test(t)) return "That run's day has closed, so the realm no longer takes it.";
  if (/redknock: forged run/.test(t)) return "The realm's replay did not agree with this run, so it refused it.";
  if (/redknock: no run to finish/.test(t)) return "Part 1 is no longer waiting on the chain.";
  if (/redknock: too many runs waiting/.test(t)) return "The realm has too many runs waiting right now. Try again in a few minutes.";
  const tape = t.match(/redknock: tape[^(]*\(code (\d+)\)/);
  if (tape) return `The realm could not read this run's record (code ${tape[1]}).`;
  return t;
}

function walletError(res, fallback) {
  const raw = res?.message || fallback;
  const e = new Error(explainRefusal(raw));
  if (/redknock: no run to finish/.test(raw)) e.code = "part-one-gone";
  else if (/redknock: day closed/.test(raw)) e.code = "day-closed";
  return e;
}

function checkRun(run) {
  const ok = run && Number.isInteger(run.day) && run.day > 0 &&
    typeof run.tape === "string" && /^[a-j0-9]{1,2400}$/.test(run.tape) &&
    Number.isInteger(run.score) && run.score >= 0;
  if (!ok) throw new Error("That run's record is damaged. It can't be saved.");
}

const runKey = (run) => ({ day: run.day, tape: run.tape, score: run.score, ticks: ticksOf(run), hash: run.hash });
/** Does a prepared save belong to exactly this run? */
export function preparedFor(prep, run) {
  return !!(prep?.run && run && prep.run.day === run.day && prep.run.tape === run.tape && prep.run.score === run.score);
}

const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Chain {
  /**
   * @param {typeof defaults} [s] settings (owner-fill; ships offline)
   * @param {typeof fetch} [f]
   * @param {{wallet?:object, sleep?:(ms:number)=>Promise<void>,
   *          simulate?:(req:{caller:string, run:object, message:object, rpc:string, chainId:string, realmPath:string})=>Promise<number|{gasUsed:number}>}} [opts]
   *   `simulate` is the simulate-then-send seam: wire the real, testnet-
   *   verified simulation call here. It is deliberately NOT guessed in
   *   this file, because no simulation API shape is documented in the repo.
   */
  constructor(s = defaults, f = globalThis.fetch?.bind(globalThis), opts = {}) {
    this.s = s;
    this.fetch = f;
    this.opts = opts;
    this.address = "";
  }
  get config() {
    return validateSettings(this.s);
  }
  get online() {
    return this.config.online;
  }
  get realmPath() {
    return this.config.realmPath;
  }
  /** Refuse before any network/wallet touch, naming what is missing. */
  requireOnline() {
    const c = this.config;
    if (c.online) return;
    if (c.offline) throw new OfflineError();
    throw new NotConfiguredError(c.problems);
  }
  async query(path, data) {
    this.requireOnline();
    const ms = this.s.rpcTimeoutMs ?? defaults.rpcTimeoutMs;
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
      const res = await withTimeout(
        () => this.fetch(this.s.rpc, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(abciQueryBody(path, data)),
          ...(ctrl ? { signal: ctrl.signal } : {}),
        }),
        ms,
        "The chain node",
      );
      if (!res.ok) throw new Error(`node answered ${res.status}`);
      return abciData(await withTimeout(() => res.json(), ms, "The chain node"));
    } catch (e) {
      if (e?.name === "AbortError") throw new TimeoutError("The chain node", ms);
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  /** Evaluates one of the realm's string read functions. */
  async readString(expr) {
    return stringResult(await this.query("vm/qeval_json", `${this.realmPath}.${expr}`));
  }
  /** @returns {Promise<{day:number, seed:number, rules:number, endsAt:number}>} */
  async dayInfo() {
    return JSON.parse(await this.readString("DayInfoJSON()"));
  }
  /** @returns {Promise<Array<{rank:number, player:string, score:number, ticks:number, hash:number}>>} */
  async leaderboard(day) {
    return JSON.parse(await this.readString(`LeaderboardJSON(${day | 0})`));
  }
  /** A ghost: the tape of rank `rank` on `day`. */
  async runInputs(day, rank) {
    return this.readString(`RunInputs(${day | 0}, ${rank | 0})`);
  }
  async player(addr) {
    return JSON.parse(await this.readString(`PlayerJSON(${goString(addr)})`));
  }
  /** The realm's Render page at a path, as markdown. */
  async render(path = "") {
    return this.query("vm/qrender", `${this.realmPath}:${path}`);
  }

  /** The Adena wallet, if the extension is present (injectable for tests). */
  get wallet() {
    return this.opts.wallet ?? globalThis.adena;
  }
  /**
   * Asks Adena to connect this site; the player approves in the wallet.
   * Always re-reads the account: a cached address goes stale when the
   * player switches account, and a missing chainId is a refusal, not a
   * bypass (register S3-19).
   */
  async connect() {
    this.requireOnline();
    const w = this.wallet;
    if (!w) {
      const e = new Error("Adena is not installed in this browser. Install the Adena wallet extension, create or import an account, switch it to " + this.s.chainId + ", then come back and save — your run stays kept on this device until then.");
      e.code = "adena-missing";
      e.installURL = ADENA_INSTALL_URL;
      throw e;
    }
    const ms = this.s.walletConnectTimeoutMs ?? defaults.walletConnectTimeoutMs;
    const est = await withTimeout(() => w.AddEstablish("Red Knock"), ms, "Adena");
    if (est?.status === "failure" && est?.type !== "ALREADY_CONNECTED") {
      throw new Error(est.message || "Connection refused.");
    }
    const acct = await withTimeout(() => w.GetAccount(), ms, "Adena");
    if (acct?.status !== "success") throw new Error(acct?.message || "Could not read the wallet account.");
    const chainId = acct.data?.chainId;
    if (typeof chainId !== "string" || chainId === "") {
      throw new Error("Adena did not say which chain it is on, so the run was not sent. Reconnect the wallet and try again.");
    }
    if (chainId !== this.s.chainId) {
      throw new Error(`Switch Adena to ${this.s.chainId} (it is on ${chainId}).`);
    }
    const address = acct.data?.address;
    if (typeof address !== "string" || address === "") {
      throw new Error("Adena did not give an account address, so the run was not sent.");
    }
    this.address = address;
    return this.address;
  }

  /**
   * Gas and fee for one SubmitRun, before any approval pop-up.
   * Simulated when a simulator is wired in; otherwise (or if simulation
   * fails or times out) the measured-range fallback. `source` says which,
   * so the UI never presents the fallback as a simulation.
   */
  async estimateSubmit(run, caller = this.address, fallbackGas = FALLBACK_GAS_WANTED) {
    this.requireOnline();
    checkRun(run);
    const est = await this.estimateCall("submit", submitMessage(caller, run, this.s), run, caller, fallbackGas, true);
    return { ...est, day: run.day, tape: run.tape, score: run.score, measured: MEASURED_SUBMIT_GAS };
  }

  /**
   * Gas and fee for one call. `kind` is "submit", "start" or "finish".
   * With `simulate` false the fallback is used without asking: FinishRun
   * cannot be simulated before part one is on the chain (the realm would
   * refuse it with "no run to finish"), so part two is shown as an
   * estimate first and priced again once part one is checked.
   */
  async estimateCall(kind, message, run, caller, fallbackGas, simulate = true) {
    let gasWanted = fallbackGas;
    let source = "measured-fallback";
    let simulateError = "";
    if (simulate && typeof this.opts.simulate === "function") {
      try {
        const out = await withTimeout(
          () => this.opts.simulate({
            kind, caller, run, message,
            rpc: this.s.rpc, chainId: this.s.chainId, realmPath: this.realmPath,
          }),
          this.s.simulateTimeoutMs ?? defaults.simulateTimeoutMs,
          "Gas simulation",
        );
        const used = typeof out === "number" ? out : Number(out?.gasUsed);
        if (!Number.isFinite(used) || used <= 0) throw new Error("simulation gave no gas number");
        gasWanted = Math.min(Math.ceil(used * GAS_MARGIN), MAX_GAS_WANTED);
        source = "simulated";
      } catch (e) {
        simulateError = e?.message ?? String(e);
        source = "measured-fallback-after-simulate-error";
      }
    }
    const gasFee = gasFeeFor(gasWanted, this.s);
    return {
      kind, caller, message, gasWanted, gasFee, feeText: formatGnot(gasFee), source, simulateError,
      measured: kind === "submit" ? MEASURED_SUBMIT_GAS : MEASURED_PART_GAS[kind], margin: GAS_MARGIN,
    };
  }

  // ---- two-part saving ----

  /**
   * The realm's PartTicks(), read once per page; PART_TICKS if the read
   * fails or answers something that cannot be a tick count.
   */
  async partTicks() {
    if (this._partTicks) return this._partTicks;
    try {
      const n = intResult(await this.query("vm/qeval_json", `${this.realmPath}.PartTicks()`));
      if (Number.isInteger(n) && n >= 1 && n <= 1_000_000) {
        this._partTicks = n;
        return n;
      }
    } catch {
      // fall through to the fallback; the next save reads again
    }
    return PART_TICKS;
  }

  /** The address's waiting run (PendingJSON), or null when none. */
  async pendingRun(addr) {
    return parsePending(await this.readString(`PendingJSON(${goString(addr)})`));
  }

  /**
   * Step 1 of saving any run: fresh account, the realm's PartTicks, the
   * player's record (the confirmation baseline) and the cost of the next
   * approval. Show `estimate` (and, for a long run, `estimates.finish`)
   * BEFORE asking for the approval.
   *   stage "single" one SubmitRun (submit)
   *   stage "start"  part one of two (savePartOne)
   *   stage "finish" part one is already waiting for this run (finishSave)
   *   saved          the realm already shows this run; nothing to send
   * `opts.partOne` is the device's note of an earlier part one
   * ({caller, runs, confirmed}); `opts.today` lets a waiting run whose day
   * has closed count as gone.
   */
  async prepareSave(run, opts = {}) {
    this.requireOnline();
    checkRun(run);
    const caller = await this.connect();
    const partTicks = await this.partTicks();
    let baseline = null;
    try {
      baseline = await this.player(caller);
    } catch {
      baseline = null; // confirmation then relies on the leaderboard match
    }
    const mark = opts.partOne;
    if (mark && mark.caller === caller) {
      // Part one was sent before: part two may have landed since (another
      // tab, a slow wallet). Never pay to send a recorded run again.
      const hit = await this.isRecorded(run, caller, Number.isInteger(mark.runs) ? { runs: mark.runs } : null).catch(() => null);
      if (hit?.confirmed) return { caller, run: runKey(run), parts: 2, partTicks, saved: hit };
    }
    if (partsFor(run, partTicks) === 1) {
      const estimate = await this.estimateSubmit(run, caller, PART_FALLBACK_GAS.single);
      return { caller, run: runKey(run), parts: 1, partTicks, stage: "single", estimate, estimates: { single: estimate }, baseline };
    }
    let pending = null;
    let pendingError = "";
    try {
      pending = await this.pendingRun(caller);
    } catch (e) {
      pendingError = e?.message ?? String(e); // unknown: price part one; StartRun replaces any old one
    }
    const state = partOneState(pending, run, { today: opts.today });
    if (state === "waiting") {
      const estimate = await this.estimateCall("finish", finishRunMessage(caller, this.s), run, caller, PART_FALLBACK_GAS.finish);
      return { caller, run: runKey(run), parts: 2, partTicks, stage: "finish", estimate, estimates: { finish: estimate }, pending, baseline };
    }
    const start = await this.estimateCall("start", startRunMessage(caller, run, this.s), run, caller, PART_FALLBACK_GAS.start);
    const finish = await this.estimateCall("finish", finishRunMessage(caller, this.s), run, caller, PART_FALLBACK_GAS.finish, false);
    return {
      caller, run: runKey(run), parts: 2, partTicks, stage: "start", estimate: start, estimates: { start, finish },
      baseline, pending, pendingState: state, pendingError, replacing: state === "other" ? pending : null,
    };
  }

  /** One DoContract, time-bounded. Throws TimeoutError when Adena is silent. */
  async sendMessage(estimate, fallbackError) {
    const ms = this.s.walletSignTimeoutMs ?? defaults.walletSignTimeoutMs;
    const res = await withTimeout(
      () => this.wallet.DoContract({
        messages: [estimate.message],
        gasFee: estimate.gasFee,
        gasWanted: estimate.gasWanted,
        memo: "",
      }),
      ms,
      "Adena",
    );
    if (res?.status !== "success") throw walletError(res, fallbackError);
    return { hash: res.data?.hash, height: res.data?.height };
  }

  /** The approval must come from the account the estimate was made for. */
  async sameCaller(prep, message) {
    const caller = await this.connect();
    if (caller !== prep.caller) {
      const e = new Error(message);
      e.code = "account-changed";
      throw e;
    }
    return caller;
  }

  /** Bounded poll of PendingJSON until this run's part one shows. */
  async confirmPartOne(run, caller, opts = {}) {
    const attempts = Math.max(1, opts.attempts ?? this.s.confirmAttempts ?? defaults.confirmAttempts);
    const intervalMs = opts.intervalMs ?? this.s.confirmIntervalMs ?? defaults.confirmIntervalMs;
    const sleep = this.opts.sleep ?? sleepDefault;
    let lastError = "";
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const pending = await this.pendingRun(caller);
        if (partOneState(pending, run) === "waiting") return { confirmed: true, pending, attempts: attempt };
      } catch (e) {
        lastError = e?.message ?? String(e);
      }
      if (attempt < attempts && intervalMs > 0) await sleep(intervalMs);
    }
    return { confirmed: false, pending: null, attempts, lastError };
  }

  /**
   * Part one of two: StartRun through Adena (approval 1 of 2). Resolves
   * only when PendingJSON shows this run waiting; otherwise throws (the
   * wallet's refusal) or UnconfirmedError with part 1. Either way the
   * caller keeps the pending run.
   */
  async savePartOne(run, prep, opts = {}) {
    this.requireOnline();
    checkRun(run);
    if (prep?.stage !== "start" || !preparedFor(prep, run)) throw new Error("Price part 1 before approving it.");
    const caller = await this.sameCaller(prep, "Adena is on a different account now. Press save again to price it for this account.");
    let sent;
    try {
      sent = await this.sendMessage(prep.estimates.start, "The wallet did not send part 1.");
    } catch (e) {
      if (!(e instanceof TimeoutError)) throw e;
      // Adena may still broadcast after we stop waiting: check the realm.
      const hit = await this.confirmPartOne(run, caller, opts.confirm);
      if (hit.confirmed) return { hash: undefined, height: undefined, ...hit, caller };
      throw new UnconfirmedError(
        "Adena did not answer in time, and the realm does not show part 1 yet. Your run stays on this device. Try again in a minute: saving checks the realm first.",
        { part: 1, attempts: hit.attempts },
      );
    }
    const hit = await this.confirmPartOne(run, caller, opts.confirm);
    if (!hit.confirmed) {
      throw new UnconfirmedError(
        "Adena sent part 1, but the realm does not show it yet. Your run stays on this device. Try again in a minute: saving checks the realm first.",
        { part: 1, ...sent, attempts: hit.attempts },
      );
    }
    return { ...sent, ...hit, caller };
  }

  /**
   * Prices part two once part one is on the chain (a simulation can run
   * now). Throws PartOneGoneError when the realm holds no matching part
   * one for this account, so the caller offers to start again instead.
   */
  async prepareFinish(run, opts = {}) {
    this.requireOnline();
    checkRun(run);
    const caller = await this.connect();
    const partTicks = await this.partTicks();
    const pending = await this.pendingRun(caller);
    const state = partOneState(pending, run, { today: opts.today });
    if (state !== "waiting") throw new PartOneGoneError(undefined, { pending, state });
    let baseline = null;
    try {
      baseline = await this.player(caller);
    } catch {
      baseline = null;
    }
    const estimate = await this.estimateCall("finish", finishRunMessage(caller, this.s), run, caller, PART_FALLBACK_GAS.finish);
    return { caller, run: runKey(run), parts: 2, partTicks, stage: "finish", estimate, estimates: { finish: estimate }, pending, baseline };
  }

  /**
   * Part two of two: FinishRun through Adena (approval 2 of 2). Resolves
   * only when the realm shows the run recorded, like submit().
   */
  async finishSave(run, prep, opts = {}) {
    this.requireOnline();
    checkRun(run);
    if (prep?.stage !== "finish" || !preparedFor(prep, run)) throw new Error("Price part 2 before approving it.");
    const short = `${prep.caller.slice(0, 8)}…${prep.caller.slice(-4)}`;
    const caller = await this.sameCaller(prep, `Part 1 is waiting for the account ${short}. Switch Adena back to it to approve part 2.`);
    let sent;
    try {
      sent = await this.sendMessage(prep.estimate, "The wallet did not send part 2.");
    } catch (e) {
      if (e?.code === "part-one-gone") throw new PartOneGoneError();
      if (!(e instanceof TimeoutError)) throw e;
      const hit = await this.confirmRun(run, caller, prep.baseline, opts.confirm);
      if (hit.confirmed) return { hash: undefined, height: undefined, ...hit, estimate: prep.estimate };
      throw new UnconfirmedError(
        "Adena did not answer in time, and the realm does not show your run yet. It stays on this device. Check again in a minute before sending anything more.",
        { part: 2, attempts: hit.attempts },
      );
    }
    const hit = await this.confirmRun(run, caller, prep.baseline, opts.confirm);
    if (!hit.confirmed) {
      throw new UnconfirmedError(
        "Adena sent part 2, but the realm does not show your run yet. It stays on this device. Check again in a minute before sending anything more.",
        { part: 2, ...sent, attempts: hit.attempts },
      );
    }
    return { ...sent, ...hit, estimate: prep.estimate };
  }

  /**
   * After a reload: what to offer for a run kept on this device, given the
   * device's note of an earlier part one ({caller, runs, confirmed}).
   * Reads only (no wallet). Read errors propagate; the caller then keeps
   * offering a plain save, which checks the realm again.
   *   "save"        no part one known; save as usual
   *   "finish"      this run's part one waits on the chain: offer part two
   *   "saved"       the realm already shows the run ({rank})
   *   "start-again" part one was checked but no longer waits (expired,
   *                 replaced or another run): offer to start from part one
   */
  async resume(run, mark, opts = {}) {
    if (!mark?.caller) return { offer: "save" };
    const pending = await this.pendingRun(mark.caller);
    const state = partOneState(pending, run, { today: opts.today });
    if (state === "waiting") return { offer: "finish", pending, state };
    const hit = await this.isRecorded(run, mark.caller, Number.isInteger(mark.runs) ? { runs: mark.runs } : null);
    if (hit.confirmed) return { offer: "saved", rank: hit.rank, pending, state };
    if (!mark.confirmed) return { offer: "save", pending, state };
    return { offer: "start-again", pending, state };
  }

  /**
   * One-transaction saving: fresh account + cost estimate + the player's
   * current realm record (the confirmation baseline). Show `estimate` to
   * the player, then pass the result to submit() when they choose to
   * approve. The page uses prepareSave, which also handles long runs.
   */
  async prepareSubmit(run) {
    this.requireOnline();
    checkRun(run);
    const caller = await this.connect();
    // A run that fits in one part is bounded by one part's gas; a longer
    // one sent this way (prepareSave sends it in two) by the full run's.
    const fallback = partsFor(run, await this.partTicks()) === 1 ? PART_FALLBACK_GAS.single : FALLBACK_GAS_WANTED;
    const estimate = await this.estimateSubmit(run, caller, fallback);
    let baseline = null;
    try {
      baseline = await this.player(caller);
    } catch {
      baseline = null; // confirmation then relies on the leaderboard match
    }
    return { caller, estimate, baseline };
  }

  /**
   * Does the realm already show this run? A ranked run shows on the day's
   * leaderboard (player + score, hash when the pending run carries one);
   * any recorded run, ranked or not, moves the player's run counter past
   * the pre-send baseline with lastDay on the run's day.
   */
  async isRecorded(run, caller, baseline) {
    const [rows, me] = await Promise.all([
      this.leaderboard(run.day).catch(() => null),
      this.player(caller).catch(() => null),
    ]);
    if (Array.isArray(rows)) {
      const hit = rows.find((r) => r.player === caller && r.score === run.score &&
        (run.hash === undefined || run.hash === null || (r.hash >>> 0) === (run.hash >>> 0)));
      if (hit) return { confirmed: true, rank: hit.rank, via: "leaderboard" };
    }
    if (me && baseline && Number.isInteger(me.runs) && Number.isInteger(baseline.runs) &&
        me.runs > baseline.runs && me.lastDay === run.day) {
      return { confirmed: true, rank: 0, via: "player-record" };
    }
    return { confirmed: false, rank: 0, via: "" };
  }

  /** Bounded confirmation poll. Resolves {confirmed:false} on exhaustion. */
  async confirmRun(run, caller, baseline, opts = {}) {
    const attempts = Math.max(1, opts.attempts ?? this.s.confirmAttempts ?? defaults.confirmAttempts);
    const intervalMs = opts.intervalMs ?? this.s.confirmIntervalMs ?? defaults.confirmIntervalMs;
    const sleep = this.opts.sleep ?? sleepDefault;
    let lastError = "";
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const hit = await this.isRecorded(run, caller, baseline);
        if (hit.confirmed) return { ...hit, attempts: attempt };
      } catch (e) {
        lastError = e?.message ?? String(e);
      }
      if (attempt < attempts && intervalMs > 0) await sleep(intervalMs);
    }
    return { confirmed: false, rank: 0, via: "", attempts, lastError };
  }

  /**
   * Sends SubmitRun through Adena (one approval) and resolves ONLY when
   * the realm confirms the run. `prepared` from prepareSubmit() carries
   * the estimate the player was shown; without it, prepare runs first and
   * `opts.onEstimate(estimate)` fires before the approval pop-up.
   * On UnconfirmedError the caller MUST keep the pending run.
   */
  async submit(run, prepared = null, opts = {}) {
    this.requireOnline();
    checkRun(run);
    let prep = prepared;
    if (!prep || prep.estimate?.day !== run.day || prep.estimate?.tape !== run.tape ||
        prep.estimate?.score !== run.score) {
      prep = await this.prepareSubmit(run);
    } else {
      // The account may have been switched since the estimate was shown.
      const caller = await this.connect();
      if (caller !== prep.caller) prep = await this.prepareSubmit(run);
    }
    const { estimate, baseline, caller } = prep;
    if (typeof opts.onEstimate === "function") opts.onEstimate(estimate);
    const ms = this.s.walletSignTimeoutMs ?? defaults.walletSignTimeoutMs;
    let res;
    try {
      res = await withTimeout(
        () => this.wallet.DoContract({
          messages: [estimate.message],
          gasFee: estimate.gasFee,
          gasWanted: estimate.gasWanted,
          memo: "",
        }),
        ms,
        "Adena",
      );
    } catch (e) {
      if (e instanceof TimeoutError) {
        // The wallet may still broadcast after we stop waiting: that is
        // "unknown", not "failed". Check the realm before saying either.
        const hit = await this.confirmRun(run, caller, baseline, opts.confirm);
        if (hit.confirmed) return { hash: undefined, height: undefined, ...hit, estimate };
        throw new UnconfirmedError(
          "Adena did not answer in time, and the realm does not show your run yet. It is kept on this device; check the leaderboard before trying again.",
          { attempts: hit.attempts, estimate },
        );
      }
      throw e;
    }
    if (res?.status !== "success") throw walletError(res, "The wallet did not send the run.");
    const hash = res.data?.hash;
    const height = res.data?.height;
    const hit = await this.confirmRun(run, caller, baseline, opts.confirm);
    if (!hit.confirmed) {
      throw new UnconfirmedError(
        "Your wallet sent the run, but the realm does not show it yet. It is kept on this device; check the leaderboard before trying again, so it is not sent twice.",
        { hash, height, attempts: hit.attempts, estimate },
      );
    }
    return { hash, height, ...hit, estimate };
  }
}
