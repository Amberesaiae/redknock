// gno.js is the only file that talks to the network or the wallet
// (05-client.md 5.1, 5.5). Reads are free ABCI queries (vm/qeval_json and
// vm/qrender); saving a run is one Adena DoContract with /vm.m_call to
// SubmitRun, which the player approves in their wallet. Nothing here signs,
// holds a key, or sends without that approval. With settings offline or
// half-configured every function refuses before touching the network.
//
// Saving, in order (decision 0008, workflow submit-run):
//   1. prepareSubmit: fresh wallet account (never a stale cached address,
//      chain id must be present and match), then estimate gas and fee so
//      the player sees the cost BEFORE the approval pop-up.
//   2. submit: one DoContract with that gasWanted/gasFee.
//   3. confirmRun: poll the realm (PlayerJSON + LeaderboardJSON) with
//      bounded retries. Wallet success alone is NOT confirmation; submit
//      resolves only when the realm shows the run, and throws
//      UnconfirmedError otherwise, so the caller keeps the pending run.

import { settings as defaults, realmPathOf, validateSettings } from "./settings.js";
import { withTimeout, TimeoutError } from "../timeout.js";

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
    Object.assign(this, detail); // {hash, height, attempts}
  }
}

// Gas. A full SubmitRun replay was MEASURED at 2.08-2.39 billion gas in
// `gno test` (docs/foundations/07-testing.md 7.7, 14 Dec; register S1-2).
// The old fixed 50,000,000 was 42-48x too low: every full-run save would
// have run out of gas. The designed flow is simulate-then-send
// (04-realm.md 4.8, decision 0008), but no simulation endpoint or Adena
// simulation call is documented anywhere in this repo, so none is invented
// here: a simulator can be injected (Chain option `simulate`, see below)
// once its real shape is verified on testnet. Until then the fallback is
// the measured maximum plus an explicit margin, still under the 3 billion
// default block limit the docs record (live limit unverified).
export const MEASURED_SUBMIT_GAS = Object.freeze({ min: 2_080_000_000, max: 2_390_000_000 });
export const GAS_MARGIN = 1.15;
export const FALLBACK_GAS_WANTED = Math.ceil(MEASURED_SUBMIT_GAS.max * GAS_MARGIN); // 2,748,500,000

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

function checkRun(run) {
  const ok = run && Number.isInteger(run.day) && run.day > 0 &&
    typeof run.tape === "string" && /^[a-j0-9]{1,2400}$/.test(run.tape) &&
    Number.isInteger(run.score) && run.score >= 0;
  if (!ok) throw new Error("That run's record is damaged. It can't be saved.");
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
  async estimateSubmit(run, caller = this.address) {
    this.requireOnline();
    checkRun(run);
    const message = submitMessage(caller, run, this.s);
    let gasWanted = FALLBACK_GAS_WANTED;
    let source = "measured-fallback";
    let simulateError = "";
    if (typeof this.opts.simulate === "function") {
      try {
        const out = await withTimeout(
          () => this.opts.simulate({
            caller, run, message,
            rpc: this.s.rpc, chainId: this.s.chainId, realmPath: this.realmPath,
          }),
          this.s.simulateTimeoutMs ?? defaults.simulateTimeoutMs,
          "Gas simulation",
        );
        const used = typeof out === "number" ? out : Number(out?.gasUsed);
        if (!Number.isFinite(used) || used <= 0) throw new Error("simulation gave no gas number");
        gasWanted = Math.ceil(used * GAS_MARGIN);
        source = "simulated";
      } catch (e) {
        simulateError = e?.message ?? String(e);
        source = "measured-fallback-after-simulate-error";
      }
    }
    const gasFee = gasFeeFor(gasWanted, this.s);
    return {
      caller, day: run.day, tape: run.tape, score: run.score, message,
      gasWanted, gasFee, feeText: formatGnot(gasFee), source, simulateError,
      measured: MEASURED_SUBMIT_GAS, margin: GAS_MARGIN,
    };
  }

  /**
   * Step 1 of saving: fresh account + cost estimate + the player's current
   * realm record (the confirmation baseline). Show `estimate` to the
   * player, then pass the result to submit() when they choose to approve.
   */
  async prepareSubmit(run) {
    this.requireOnline();
    checkRun(run);
    const caller = await this.connect();
    const estimate = await this.estimateSubmit(run, caller);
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
    if (res?.status !== "success") throw new Error(res?.message || "The wallet did not send the run.");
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
