// node-rules.mjs loads the built rules.wasm in Node for the client's tests,
// using client/wasm/wasm_exec.js (copied by scripts/build-wasm.sh from the
// same Go version), and returns the same Rules wrapper the page uses.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Rules } from "../src/sim/rules.js";

const wasmDir = join(dirname(fileURLToPath(import.meta.url)), "..", "wasm");
let cached;

export async function nodeRules() {
  if (cached) return cached;
  await import(join(wasmDir, "wasm_exec.js"));
  const ready = new Promise((resolve) => (globalThis.onRedknockRulesReady = resolve));
  const go = new globalThis.Go();
  const { instance } = await WebAssembly.instantiate(readFileSync(join(wasmDir, "rules.wasm")), go.importObject);
  go.run(instance);
  await ready;
  cached = new Rules(globalThis.RedknockRules);
  return cached;
}
