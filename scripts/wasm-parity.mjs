// wasm-parity.mjs loads client/wasm/rules.wasm the way the browser does and
// checks it against native Go: for every golden replay it steps the run
// through the JavaScript interface and compares the state hash after every
// tick with the trace from `rk trace`. It also checks replay(), encodeTape(),
// daySeed() and the snapshot buffer. Testing 7.5.
//
// With a second file from `rk parity`, it also plays many generated runs
// (autopilot, random walks, raw bytes 0..255) and compares a fold of every
// tick's hash and every tick's whole snapshot, danger map included, and for
// autopilot runs the autopilot's own choice on every tick. Last, it calls
// every exported function with missing and wrong arguments and checks the
// rules survive.
//
// usage: node scripts/wasm-parity.mjs TRACE.json [PARITY.json]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const traces = JSON.parse(readFileSync(process.argv[2], "utf8"));
const goroot = process.env.GOROOT_WASM;
if (!goroot) throw new Error("set GOROOT_WASM to $(go env GOROOT)/lib/wasm");

await import(join(goroot, "wasm_exec.js"));
const ready = new Promise((resolve) => (globalThis.onRedknockRulesReady = resolve));
const go = new globalThis.Go();
const { instance } = await WebAssembly.instantiate(
  readFileSync(join(root, "client/wasm/rules.wasm")),
  go.importObject,
);
go.run(instance);
await ready;
const R = globalThis.RedknockRules;
const L = R.layout();

let failures = 0;
const fail = (msg) => {
  failures++;
  console.error("FAIL " + msg);
};

const decode = (tape) => {
  const out = [];
  for (let i = 0; i < tape.length; ) {
    const sym = tape.charCodeAt(i++) - 97;
    let n = 0;
    while (i < tape.length && tape[i] >= "0" && tape[i] <= "9") n = n * 10 + (tape.charCodeAt(i++) - 48);
    for (let k = 0; k < (n || 1); k++) out.push(sym);
  }
  return out;
};

const snap = new Int32Array(L.length);
let ticksChecked = 0;
for (const g of traces) {
  const inputs = decode(g.tape);
  R.newRun(g.seed);
  const tape = new Uint8Array(inputs.length);
  for (let t = 0; t < inputs.length; t++) {
    R.step(inputs[t]);
    tape[t] = inputs[t];
    const h = R.hash();
    if (h !== g.hashes[t]) {
      fail(`${g.name}: tick ${t + 1}: wasm hash ${h}, Go hash ${g.hashes[t]}`);
      break;
    }
    ticksChecked++;
  }
  R.snapshot(snap);
  if (snap[0] !== g.ticks || snap[1] !== g.score || snap[2] !== g.end) {
    fail(`${g.name}: snapshot header ${snap.slice(0, 3)} != ${g.ticks},${g.score},${g.end}`);
  }
  if (R.encodeTape(tape, inputs.length) !== g.tape) fail(`${g.name}: encodeTape differs`);
  const r = R.replay(g.seed, g.tape);
  if (r.error || r.score !== g.score || r.ticks !== g.ticks || r.hash !== g.hash || r.endReason !== g.end) {
    fail(`${g.name}: replay ${JSON.stringify(r)}`);
  }
}

const day = traces.find((g) => g.name === "idle-day-20800");
if (!day || R.daySeed(20800) !== day.seed) fail(`daySeed(20800) = ${R.daySeed(20800)}, Go gives ${day && day.seed}`);

// Generated runs: fold of hashes and of whole snapshots, every tick.
const FOLD0 = 2166136261;
const fold = (h, v) => {
  for (let k = 0; k < 4; k++) {
    h = Math.imul((h ^ (v & 0xff)) >>> 0, 16777619) >>> 0;
    v >>>= 8;
  }
  return h;
};
let generated = 0;
if (process.argv[3]) {
  const runs = JSON.parse(readFileSync(process.argv[3], "utf8"));
  for (const g of runs) {
    const inputs = decode(g.tape);
    R.newRun(g.seed);
    let hf = FOLD0;
    let sf = FOLD0;
    let bad = "";
    for (let t = 0; t < inputs.length && !bad; t++) {
      if (g.auto >= 0) {
        const a = R.autopilot(g.auto);
        if (a !== inputs[t]) bad = `tick ${t}: wasm autopilot ${a}, Go ${inputs[t]}`;
      }
      R.step(inputs[t]);
      hf = fold(hf, R.hash() >>> 0);
      R.snapshot(snap);
      for (let i = 0; i < snap.length; i++) sf = fold(sf, snap[i] >>> 0);
      ticksChecked++;
    }
    if (!bad && hf !== g.hashFold) bad = `hash fold ${hf}, Go ${g.hashFold}`;
    if (!bad && sf !== g.snapFold) bad = `snapshot fold ${sf}, Go ${g.snapFold}`;
    if (!bad && (R.score() !== g.score || R.tick() !== g.ticks || R.endReason() !== g.end || R.hash() !== g.hash)) {
      bad = `end state ${R.score()} ${R.tick()} ${R.endReason()} ${R.hash()}`;
    }
    const r = R.replay(g.seed, g.tape);
    if (!bad && (r.error || r.score !== g.score || r.hash !== g.hash)) bad = `replay ${JSON.stringify(r)}`;
    if (bad) fail(`${g.name} (seed ${g.seed}): ${bad}`);
    generated++;
  }
}

// Bad calls from JavaScript return a safe value and never end the program.
const odd = [undefined, null, "x", NaN, Infinity, -1, 2 ** 60, {}, [], true];
for (const v of odd) {
  R.newRun(v);
  R.step(v);
  R.snapshot(v);
  R.snapshot(new Int32Array(3));
  R.autopilot(v);
  R.daySeed(v);
  R.zone(v);
  R.caveSquare(v);
  if (R.encodeTape(v, 3) !== "") fail(`encodeTape(${String(v)}, 3) should be ""`);
  const rr = R.replay(1, v);
  if (!rr.error) fail(`replay(1, ${String(v)}) should be refused`);
}
R.newRun();
R.step();
R.encodeTape();
R.replay();
if (R.encodeTape(new Uint8Array([1, 1]), 5) !== "") fail("encodeTape with fewer inputs than n must not invent the rest");
if (R.encodeTape(new Uint8Array([1, 1, 2]), 3) !== "b2c") fail("encodeTape broke after bad calls");
R.newRun(4294967295);
const big = R.hash();
R.newRun(-1);
if (R.hash() !== big) fail("seed -1 and 4294967295 should be the same run (>>> 0)");
const after = R.replay(traces[0].seed, traces[0].tape);
if (after.error || after.hash !== traces[0].hash) fail("the rules stopped working after bad calls");

const bad = R.replay(1, "a1");
if (bad.code !== 3) fail(`replay("a1") code ${bad.code}, want 3`);
if (R.version() !== 4) fail(`version ${R.version()}, want 4 (engine.RulesVersion)`);

console.log(`${traces.length} goldens and ${generated} generated runs, ${ticksChecked} ticks compared, ${failures} failures`);
process.exit(failures ? 1 : 0);
