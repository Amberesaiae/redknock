// rules.js is the only file that calls into WebAssembly (05-client.md 5.1).
// It loads rules.wasm with the wasm_exec.js built from the same Go version,
// waits for the module to register RedknockRules, and wraps every call so the
// rest of the client sees plain methods. It holds no rules of its own.
// Every wait here is bounded (S3-18): a hung script, fetch or wasm-ready
// signal fails with a reload message instead of a loading card forever.

import { withTimeout } from "../timeout.js";

const LOAD_TIMEOUT_MS = 20000;

/**
 * Loads the rules. `base` is the folder holding rules.wasm and wasm_exec.js.
 * @param {URL} [base]
 * @returns {Promise<Rules>}
 */
export async function loadRules(base = new URL("../../wasm/", import.meta.url)) {
  if (typeof globalThis.Go !== "function") {
    await withTimeout(() => loadClassicScript(new URL("wasm_exec.js", base)), LOAD_TIMEOUT_MS, "The rules loader");
  }
  const ready = new Promise((resolve) => {
    globalThis.onRedknockRulesReady = resolve;
  });
  const go = new globalThis.Go();
  const url = new URL("rules.wasm", base);
  let instance;
  try {
    ({ instance } = await withTimeout(
      () => WebAssembly.instantiateStreaming(fetch(url), go.importObject),
      LOAD_TIMEOUT_MS, "The rules",
    ));
  } catch (e) {
    if (e?.code === "timeout") throw e;
    // Some static hosts serve .wasm without application/wasm; fall back.
    const bytes = await withTimeout(async () => (await fetch(url)).arrayBuffer(), LOAD_TIMEOUT_MS, "The rules");
    ({ instance } = await withTimeout(() => WebAssembly.instantiate(bytes, go.importObject), LOAD_TIMEOUT_MS, "The rules"));
  }
  go.run(instance); // resolves `ready` from inside main(); never returns
  await withTimeout(ready, LOAD_TIMEOUT_MS, "The rules");
  return new Rules(globalThis.RedknockRules);
}

function loadClassicScript(url) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = url.href;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`could not load ${url.pathname}`));
    document.head.append(s);
  });
}

/** Rules wraps the RedknockRules object that cmd/wasm registers. */
export class Rules {
  /** @param {any} api the RedknockRules global */
  constructor(api) {
    this.api = api;
    /** Snapshot offsets and board constants (cmd/wasm layout()). */
    this.L = Object.freeze({ ...api.layout() });
    this.version = api.version();
  }
  /** A fresh Int32Array the size of one snapshot. */
  newSnapshot() {
    return new Int32Array(this.L.length);
  }
  newRun(seed) {
    this.api.newRun(seed >>> 0);
  }
  /** One tick. Returns true while the run goes on. */
  step(sym) {
    return this.api.step(sym | 0);
  }
  snapshot(into) {
    return this.api.snapshot(into);
  }
  score() {
    return this.api.score();
  }
  tick() {
    return this.api.tick();
  }
  hash() {
    return this.api.hash() >>> 0;
  }
  endReason() {
    return this.api.endReason();
  }
  autopilot(r) {
    return this.api.autopilot(r >>> 0);
  }
  encodeTape(bytes, n) {
    return this.api.encodeTape(bytes, n);
  }
  /** @returns {{score:number,ticks:number,endReason:number,hash:number}|{error:string,code:number}} */
  replay(seed, tape) {
    return this.api.replay(seed >>> 0, tape);
  }
  daySeed(day) {
    return this.api.daySeed(day) >>> 0;
  }
  zone(seed) {
    return this.api.zone(seed >>> 0);
  }
  caveSquare(n) {
    return this.api.caveSquare(n);
  }
}
