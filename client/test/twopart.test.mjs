import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Chain, UnconfirmedError, PartOneGoneError,
  PART_TICKS, MEASURED_PART_GAS, PART_FALLBACK_GAS, GAS_MARGIN, MAX_GAS_WANTED, FALLBACK_GAS_WANTED,
  startRunMessage, finishRunMessage, cancelRunMessage, submitMessage,
  intResult, parsePending, partOneState, partsFor, ticksOf, explainRefusal, preparedFor, gasFeeFor,
} from "../src/chain/gno.js";
import { settings } from "../src/chain/settings.js";
import { keepPending, loadPending, clearPending, notePartOne, partOneFor, clearPartOne } from "../src/sim/tape.js";
import { SAVE_WORDS, pricedWords, savedWords, failedWords, partTwoUnpricedWords, resumeWords, feeBasis } from "../src/ui/savenote.js";

// Two-part saving (05-client.md 5.5): a run longer than the realm's
// PartTicks() is checked by StartRun then FinishRun, two Adena approvals,
// each priced on its own. A run of PartTicks ticks or fewer still uses
// SubmitRun. The chain is a fake realm here; nothing leaves the process.

const net = {
  ...settings, network: "test", rpc: "https://node.invalid", chainId: "test-x",
  namespace: "x", realmPath: "gno.land/r/x/redknock",
  rpcTimeoutMs: 50, walletConnectTimeoutMs: 50, walletSignTimeoutMs: 50,
  simulateTimeoutMs: 50, confirmAttempts: 3, confirmIntervalMs: 0,
};
const ADDR = "g1player";
const TODAY = 20800;
const long = { day: TODAY, seed: 7, tape: "a2400", score: 1250, ticks: 2400, hash: 777, rules: 1, at: 1 };
const short = { day: TODAY, seed: 7, tape: "a1200", score: 300, ticks: 1200, hash: 555, rules: 1, at: 2 };

class Mem {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

const intN = (n) => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(n)); return b.toString("base64"); };
const intAnswer = (n) => JSON.stringify({ results: [{ T: { "@type": "/gno.PrimitiveType", value: "32" }, ...(n ? { N: intN(n) } : {}) }] });
const strAnswer = (value) => JSON.stringify({ results: [{ T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value } }] });

/**
 * A fake realm: the reads the client makes, and the four writes it may
 * send through the fake wallet, acting as the realm API says.
 */
function fakeRealm(over = {}) {
  const r = {
    partTicks: 1200, height: 100,
    pending: new Map(), // addr -> {day, claimed, upTo, ticks, height}
    players: new Map(), // addr -> {best, bestDay, runs, lastDay}
    board: [],
    reads: [],
    failPartTicks: false,
    ...over,
  };
  const player = (a) => r.players.get(a) ?? { best: 0, bestDay: 0, runs: 0, lastDay: 0 };
  r.record = (addr, day, claimed, hash) => {
    const p = player(addr);
    r.players.set(addr, { best: Math.max(p.best, claimed), bestDay: day, runs: p.runs + 1, lastDay: day });
    r.board.push({ rank: r.board.length + 1, player: addr, score: claimed, ticks: 2400, hash });
  };
  r.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const expr = Buffer.from(body.params.data, "base64").toString();
    r.reads.push(expr);
    let answer;
    if (expr.endsWith(".PartTicks()")) {
      if (r.failPartTicks) return { ok: false, status: 500, json: async () => ({}) };
      answer = intAnswer(r.partTicks);
    } else if (expr.includes("PendingJSON(")) {
      const addr = JSON.parse(expr.slice(expr.indexOf("(") + 1, -1));
      answer = strAnswer(JSON.stringify(r.pending.get(addr) ?? {}));
    } else if (expr.includes("PlayerJSON(")) {
      const addr = JSON.parse(expr.slice(expr.indexOf("(") + 1, -1));
      answer = strAnswer(JSON.stringify(player(addr)));
    } else if (expr.includes("LeaderboardJSON(")) {
      answer = strAnswer(JSON.stringify(r.board));
    } else {
      throw new Error(`unexpected read ${expr}`);
    }
    return { ok: true, json: async () => ({ result: { response: { ResponseBase: { Data: Buffer.from(answer).toString("base64") } } } }) };
  };
  /** Runs one /vm.m_call as the realm would; returns a wallet answer. */
  r.call = (msg, hash = 777) => {
    const { caller, func, args } = msg.value;
    r.height++;
    const fail = (message) => ({ status: "failure", message });
    if (func === "SubmitRun") {
      r.record(caller, Number(args[0]), Number(args[2]), hash);
    } else if (func === "StartRun") {
      if (r.full) return fail("redknock: too many runs waiting, try again soon");
      const ticks = ticksOf({ tape: args[1] });
      r.pending.set(caller, { day: Number(args[0]), claimed: Number(args[2]), upTo: r.partTicks, ticks, height: r.height });
    } else if (func === "FinishRun") {
      const p = r.pending.get(caller);
      if (!p) return fail("redknock: no run to finish");
      r.pending.delete(caller);
      r.record(caller, p.day, p.claimed, hash);
    } else if (func === "CancelRun") {
      r.pending.delete(caller);
    } else {
      return fail(`unknown ${func}`);
    }
    return { status: "success", data: { hash: `H${r.height}`, height: r.height } };
  };
  return r;
}

function fakeWallet(realm, over = {}) {
  const calls = { contract: [] };
  let address = ADDR;
  const wallet = {
    calls,
    setAddress: (a) => { address = a; },
    AddEstablish: async () => ({ status: "success" }),
    GetAccount: async () => ({ status: "success", data: { address, chainId: "test-x" } }),
    DoContract: async (req) => {
      calls.contract.push(req);
      return realm.call(req.messages[0]);
    },
    ...over,
  };
  return wallet;
}

const noSleep = async () => {};
const chainOf = (realm, wallet, opts = {}) => new Chain(net, realm.fetch, { wallet, sleep: noSleep, ...opts });
const funcs = (wallet) => wallet.calls.contract.map((c) => c.messages[0].value.func);

// ---- message shapes ----

test("StartRun, FinishRun and CancelRun messages: realm path, function and string args", () => {
  assert.deepEqual(startRunMessage("g1abc", { day: 20435, tape: "a2400", score: 1250 }, net), {
    type: "/vm.m_call",
    value: { caller: "g1abc", send: "", pkg_path: "gno.land/r/x/redknock", func: "StartRun", args: ["20435", "a2400", "1250"] },
  });
  assert.deepEqual(finishRunMessage("g1abc", net), {
    type: "/vm.m_call",
    value: { caller: "g1abc", send: "", pkg_path: "gno.land/r/x/redknock", func: "FinishRun", args: [] },
  });
  assert.deepEqual(cancelRunMessage("g1abc", net), {
    type: "/vm.m_call",
    value: { caller: "g1abc", send: "", pkg_path: "gno.land/r/x/redknock", func: "CancelRun", args: [] },
  });
  // Same argument order as SubmitRun, so the realm checks the same tape.
  assert.deepEqual(startRunMessage("g1abc", long, net).value.args, submitMessage("g1abc", long, net).value.args);
});

test("int results read from qeval_json's base64 little-endian N; zero omits N", () => {
  assert.equal(intResult(intAnswer(1200)), 1200);
  assert.equal(intResult(intAnswer(0)), 0);
  assert.equal(intResult(intAnswer(-1)), -1);
  assert.equal(intResult(JSON.stringify([JSON.parse(intAnswer(7)).results[0]])), 7); // bare-array shape
  assert.throws(() => intResult(strAnswer("1200")), /int result/);
  assert.throws(() => intResult(JSON.stringify({ results: [{ T: { "@type": "/gno.PrimitiveType" }, N: "AAAA" }] })), /8 bytes/);
});

test("PendingJSON: {} is nothing waiting; a waiting run is checked field by field", () => {
  assert.equal(parsePending("{}"), null);
  assert.deepEqual(parsePending('{"day":20800,"claimed":1250,"upTo":1200,"ticks":2400,"height":9,"extra":1}'),
    { day: 20800, claimed: 1250, upTo: 1200, ticks: 2400, height: 9 });
  for (const bad of ["[]", "null", '{"day":"20800","claimed":1,"upTo":1200,"ticks":2400,"height":1}',
    '{"day":20800,"claimed":-1,"upTo":1200,"ticks":2400,"height":1}', '{"day":20800,"claimed":1,"upTo":2500,"ticks":2400,"height":1}',
    '{"day":20800,"claimed":1}']) {
    assert.throws(() => parsePending(bad), /PendingJSON/, bad);
  }
});

// ---- the matching rule ----

test("a waiting run matches a device run only on the same day, claimed score and ticks", () => {
  const p = { day: TODAY, claimed: 1250, upTo: 1200, ticks: 2400, height: 9 };
  assert.equal(partOneState(p, long), "waiting");
  assert.equal(partOneState(p, long, { today: TODAY }), "waiting");
  assert.equal(partOneState(p, long, { today: TODAY + 1 }), "waiting"); // yesterday's run is still saveable
  assert.equal(partOneState(null, long), "none");
  assert.equal(partOneState({ ...p, day: TODAY - 1 }, long), "other");
  assert.equal(partOneState({ ...p, claimed: 1251 }, long), "other");
  assert.equal(partOneState({ ...p, ticks: 2399 }, long), "other");
  assert.equal(partOneState(p, { ...long, ticks: undefined }), "waiting"); // ticks from the tape
  assert.equal(partOneState(p, long, { today: TODAY + 2 }), "closed");
  assert.equal(partOneState(p, null), "other");
});

test("when the realm returns the waiting tape, only that exact tape matches", () => {
  const p = parsePending(`{"day":${TODAY},"claimed":1250,"upTo":1200,"ticks":2400,"height":9,"tape":"a2400"}`);
  assert.equal(p.tape, "a2400");
  assert.equal(partOneState(p, long), "waiting");
  // Same day, score and length, another tape: not this run.
  assert.equal(partOneState({ ...p, tape: "b2400" }, long), "other");
  for (const bad of ['"A2400"', '"a2400\\""', "7", '""']) {
    assert.throws(() => parsePending(`{"day":${TODAY},"claimed":1,"upTo":1200,"ticks":2400,"height":1,"tape":${bad}}`), /PendingJSON/, bad);
  }
});

test("parts: more ticks than PartTicks is two parts; PartTicks or fewer is one", () => {
  assert.equal(PART_TICKS, 1200);
  assert.equal(partsFor(long), 2);
  assert.equal(partsFor(short), 1);
  assert.equal(partsFor({ tape: "a1201" }), 2);
  assert.equal(partsFor({ tape: "a1201" }, 1500), 1);
});

// ---- reading PartTicks ----

test("PartTicks is read from the realm once, and falls back to 1200 when the read fails", async () => {
  const realm = fakeRealm({ partTicks: 1000 });
  const c = chainOf(realm, fakeWallet(realm));
  assert.equal(await c.partTicks(), 1000);
  assert.equal(await c.partTicks(), 1000);
  assert.equal(realm.reads.filter((e) => e.endsWith("PartTicks()")).length, 1);
  assert.equal(realm.reads[0], "gno.land/r/x/redknock.PartTicks()");

  const down = fakeRealm({ failPartTicks: true });
  assert.equal(await chainOf(down, fakeWallet(down)).partTicks(), 1200);
  const silly = fakeRealm({ partTicks: 0 });
  assert.equal(await chainOf(silly, fakeWallet(silly)).partTicks(), 1200);
});

// ---- pricing ----

test("each part is priced by its own simulation; part 2 is simulated only once part 1 is on the chain", async () => {
  const realm = fakeRealm();
  const seen = [];
  const gasFor = { start: 1_100_000_000, finish: 900_000_000, submit: 500_000_000 };
  const c = chainOf(realm, fakeWallet(realm), {
    simulate: async (req) => { seen.push(req.kind); return { gasUsed: gasFor[req.kind] }; },
  });
  const prep = await c.prepareSave(long, { today: TODAY });
  assert.equal(prep.stage, "start");
  assert.equal(prep.parts, 2);
  assert.deepEqual(seen, ["start"]); // FinishRun cannot be simulated yet
  assert.equal(prep.estimates.start.gasWanted, Math.ceil(gasFor.start * GAS_MARGIN));
  assert.equal(prep.estimates.start.source, "simulated");
  assert.equal(prep.estimates.start.message.value.func, "StartRun");
  assert.equal(prep.estimates.finish.gasWanted, PART_FALLBACK_GAS.finish);
  assert.equal(prep.estimates.finish.source, "measured-fallback");
  assert.equal(prep.estimate, prep.estimates.start); // the next approval's cost
  for (const est of Object.values(prep.estimates)) {
    assert.equal(est.gasFee, gasFeeFor(est.gasWanted, net));
    assert.ok(est.gasWanted <= MAX_GAS_WANTED);
  }

  await c.savePartOne(long, prep);
  const fin = await c.prepareFinish(long, { today: TODAY });
  assert.deepEqual(seen, ["start", "finish"]);
  assert.equal(fin.estimate.gasWanted, Math.ceil(gasFor.finish * GAS_MARGIN));
  assert.equal(fin.estimate.source, "simulated");
  assert.equal(fin.estimate.message.value.func, "FinishRun");
});

test("without a simulator each part falls back to its measured bound plus margin, well under the block limit", async () => {
  assert.equal(MEASURED_PART_GAS.measured, true); // measured on a real node, realm spec 4.12
  for (const k of ["start", "finish"]) {
    const r = MEASURED_PART_GAS[k];
    assert.ok(r.min > 1e9 && r.min <= r.max && r.max < 1.7e9, k);
    assert.ok(PART_FALLBACK_GAS[k] <= 0.65 * 3_000_000_000, `${k} fallback keeps a third of the block free`);
  }
  assert.equal(PART_FALLBACK_GAS.start, Math.min(Math.ceil(MEASURED_PART_GAS.start.max * GAS_MARGIN), MAX_GAS_WANTED));
  assert.equal(PART_FALLBACK_GAS.finish, Math.min(Math.ceil(MEASURED_PART_GAS.finish.max * GAS_MARGIN), MAX_GAS_WANTED));
  assert.ok(PART_FALLBACK_GAS.start < FALLBACK_GAS_WANTED && PART_FALLBACK_GAS.finish < FALLBACK_GAS_WANTED);
  const realm = fakeRealm();
  const prep = await chainOf(realm, fakeWallet(realm)).prepareSave(long);
  assert.equal(prep.estimates.start.gasWanted, PART_FALLBACK_GAS.start);
  assert.equal(prep.estimates.finish.gasWanted, PART_FALLBACK_GAS.finish);
  // A failing simulator is labelled, never shown as a simulation.
  const broken = await chainOf(realm, fakeWallet(realm), { simulate: async () => { throw new Error("no endpoint"); } }).prepareSave(long);
  assert.equal(broken.estimates.start.source, "measured-fallback-after-simulate-error");
  assert.equal(broken.estimates.start.gasWanted, PART_FALLBACK_GAS.start);
});

// ---- the whole flow ----

test("a long run saves in two approvals: StartRun, confirmed by PendingJSON, then FinishRun, confirmed by the board", async () => {
  const realm = fakeRealm();
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  const prep = await c.prepareSave(long, { today: TODAY });
  assert.equal(wallet.calls.contract.length, 0); // pricing asks for no approval
  const one = await c.savePartOne(long, prep);
  assert.equal(one.confirmed, true);
  assert.equal(one.pending.upTo, 1200);
  assert.deepEqual(funcs(wallet), ["StartRun"]);
  assert.equal(wallet.calls.contract[0].gasWanted, prep.estimates.start.gasWanted);
  assert.equal(wallet.calls.contract[0].gasFee, prep.estimates.start.gasFee);
  assert.ok(realm.reads.some((e) => e === 'gno.land/r/x/redknock.PendingJSON("g1player")'));

  const fin = await c.prepareFinish(long, { today: TODAY });
  assert.equal(fin.stage, "finish");
  const r = await c.finishSave(long, fin);
  assert.deepEqual(funcs(wallet), ["StartRun", "FinishRun"]);
  assert.equal(wallet.calls.contract[1].gasWanted, fin.estimate.gasWanted);
  assert.equal(r.confirmed, true);
  assert.equal(r.rank, 1);
  assert.equal(realm.pending.size, 0);
});

test("a short run still saves with one SubmitRun approval, priced as one part", async () => {
  const realm = fakeRealm();
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  const prep = await c.prepareSave(short, { today: TODAY });
  assert.equal(prep.stage, "single");
  assert.equal(prep.parts, 1);
  assert.equal(prep.estimate.message.value.func, "SubmitRun");
  assert.equal(prep.estimate.gasWanted, PART_FALLBACK_GAS.single);
  assert.ok(!realm.reads.some((e) => e.includes("PendingJSON"))); // no part-one read for a short run
  const r = await c.submit(short, prep);
  assert.deepEqual(funcs(wallet), ["SubmitRun"]);
  assert.equal(wallet.calls.contract[0].gasWanted, PART_FALLBACK_GAS.single);
  assert.equal(r.confirmed, true);
});

test("a part 1 already waiting for this run skips straight to part 2", async () => {
  const realm = fakeRealm();
  realm.pending.set(ADDR, { day: TODAY, claimed: 1250, upTo: 1200, ticks: 2400, height: 5 });
  const wallet = fakeWallet(realm);
  const prep = await chainOf(realm, wallet).prepareSave(long, { today: TODAY });
  assert.equal(prep.stage, "finish");
  assert.equal(prep.estimate.message.value.func, "FinishRun");
  await chainOf(realm, wallet).finishSave(long, prep);
  assert.deepEqual(funcs(wallet), ["FinishRun"]);
});

test("a mismatched waiting run is not finished: saving starts at part 1 and says it replaces it", async () => {
  const realm = fakeRealm();
  realm.pending.set(ADDR, { day: TODAY, claimed: 999, upTo: 1200, ticks: 2400, height: 5 });
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  const prep = await c.prepareSave(long, { today: TODAY });
  assert.equal(prep.stage, "start");
  assert.equal(prep.pendingState, "other");
  assert.equal(prep.replacing.claimed, 999);
  assert.match(pricedWords(prep, "1,250 points").note, /part 1 for a different run is waiting on the chain; sending this one replaces it/);
  // Part two is refused for it, before any approval.
  await assert.rejects(c.prepareFinish(long, { today: TODAY }), (e) => e instanceof PartOneGoneError && e.state === "other");
  await c.savePartOne(long, prep);
  assert.equal(realm.pending.get(ADDR).claimed, 1250); // replaced by this run
  // A waiting run whose day has closed is gone too.
  realm.pending.set(ADDR, { day: TODAY - 2, claimed: 1250, upTo: 1200, ticks: 2400, height: 5 });
  const closed = await c.prepareSave({ ...long, day: TODAY - 2 }, { today: TODAY });
  assert.equal(closed.stage, "start");
  assert.equal(closed.pendingState, "closed");
});

test("a failed part 2 keeps the run on the device and part 1 on the chain; finishing later works", async () => {
  const store = new Mem();
  keepPending(store, long);
  const realm = fakeRealm();
  let refuse = true;
  const wallet = fakeWallet(realm, {
    DoContract: async (req) => {
      wallet.calls.contract.push(req);
      if (req.messages[0].value.func === "FinishRun" && refuse) return { status: "failure", message: "User rejected the transaction." };
      return realm.call(req.messages[0]);
    },
  });
  const c = chainOf(realm, wallet);
  const run = loadPending(store);
  const prep = await c.prepareSave(run, { today: TODAY });
  notePartOne(store, run, { caller: prep.caller, runs: prep.baseline.runs });
  await c.savePartOne(run, prep);
  notePartOne(store, run, { caller: prep.caller, runs: prep.baseline.runs, confirmed: true });
  const fin = await c.prepareFinish(run, { today: TODAY });
  const err = await c.finishSave(run, fin).catch((e) => e);
  assert.match(err.message, /User rejected/);
  // What main.js keeps: the run and the part-one note; the realm keeps part 1.
  assert.deepEqual(loadPending(store), long);
  assert.equal(partOneFor(store, run).confirmed, true);
  assert.equal(realm.pending.get(ADDR).claimed, 1250);
  const words = failedWords("finish", err, fin.estimate);
  assert.equal(words.button, "Finish saving (part 2 of 2)");
  assert.equal(words.note, `Part 2 was not sent: User rejected the transaction. Part 1 is checked and waits on the chain, and your run stays on this device. Part 2 costs about ${fin.estimate.feeText}.`);

  // The player presses "Finish saving (part 2 of 2)" with the same estimate.
  refuse = false;
  const r = await c.finishSave(run, fin);
  assert.equal(r.confirmed, true);
  clearPending(store, run);
  assert.equal(loadPending(store), null);
  assert.equal(partOneFor(store, run), null); // the note goes with the run
});

test("part 2 refused because part 1 is gone becomes 'start again', not another part 2", async () => {
  const realm = fakeRealm();
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  const prep = await c.prepareSave(long, { today: TODAY });
  await c.savePartOne(long, prep);
  const fin = await c.prepareFinish(long, { today: TODAY });
  realm.pending.clear(); // the day closed, or another tab replaced it
  const err = await c.finishSave(long, fin).catch((e) => e);
  assert.ok(err instanceof PartOneGoneError);
  const w = failedWords("finish", err);
  assert.equal(w.button, "Start saving again");
  assert.equal(w.note, "Part 1 is no longer waiting on the chain, so saving starts again from part 1. Your run stays on this device.");
});

test("part 1: a wallet that goes quiet is checked against the realm; unseen is unconfirmed, not failed", async () => {
  const never = () => new Promise(() => {});
  // Quiet wallet, but the realm shows part 1: carry on to part 2.
  const realm = fakeRealm();
  const late = fakeWallet(realm, {
    DoContract: async (req) => { realm.call(req.messages[0]); return never(); },
  });
  const c = chainOf(realm, late);
  const one = await c.savePartOne(long, await c.prepareSave(long));
  assert.equal(one.confirmed, true);
  // Quiet wallet and nothing on the realm: unconfirmed part 1.
  const empty = fakeRealm();
  const quiet = chainOf(empty, fakeWallet(empty, { DoContract: never }));
  const err = await quiet.savePartOne(long, await quiet.prepareSave(long)).catch((e) => e);
  assert.ok(err instanceof UnconfirmedError);
  assert.equal(err.part, 1);
  assert.deepEqual(failedWords("start", err), { note: err.message, button: "Check again" });
  // Wallet says sent, realm never shows it: unconfirmed too.
  const lost = fakeRealm();
  const liar = chainOf(lost, fakeWallet(lost, { DoContract: async () => ({ status: "success", data: { hash: "X", height: 1 } }) }));
  const err2 = await liar.savePartOne(long, await liar.prepareSave(long)).catch((e) => e);
  assert.ok(err2 instanceof UnconfirmedError && err2.part === 1 && err2.hash === "X");
});

test("part 1 refused by the realm is explained in player words", async () => {
  const realm = fakeRealm({ full: true });
  const c = chainOf(realm, fakeWallet(realm));
  const err = await c.savePartOne(long, await c.prepareSave(long)).catch((e) => e);
  assert.equal(err.message, "The realm has too many runs waiting right now. Try again in a few minutes.");
  assert.deepEqual(failedWords("start", err), {
    note: "Part 1 was not sent: The realm has too many runs waiting right now. Try again in a few minutes. Nothing is saved yet, and your run stays on this device.",
    button: null,
  });
  // A closed day ends saving for that run, whichever part was refused.
  const closedRealm = fakeRealm();
  const closedWallet = fakeWallet(closedRealm, { DoContract: async () => ({ status: "failure", message: "panic: redknock: day closed" }) });
  const cc = chainOf(closedRealm, closedWallet);
  const closedErr = await cc.savePartOne(long, await cc.prepareSave(long)).catch((e) => e);
  assert.equal(closedErr.code, "day-closed");
  assert.deepEqual(failedWords("start", closedErr), {
    note: "That run's day has closed, so the realm no longer takes it. The run stays on this device only.", button: null, hide: true,
  });
  assert.equal(explainRefusal("panic: redknock: day closed"), "That run's day has closed, so the realm no longer takes it.");
  assert.equal(explainRefusal("redknock: forged run: score 5 != 7"), "The realm's replay did not agree with this run, so it refused it.");
  assert.equal(explainRefusal("redknock: tape too long (code 3)"), "The realm could not read this run's record (code 3).");
  assert.equal(explainRefusal("something else"), "something else");
});

test("part 2 must come from the account that sent part 1", async () => {
  const realm = fakeRealm();
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  await c.savePartOne(long, await c.prepareSave(long));
  const fin = await c.prepareFinish(long);
  wallet.setAddress("g1other");
  await assert.rejects(c.finishSave(long, fin), (e) => e.code === "account-changed" && /Switch Adena back to it to approve part 2/.test(e.message));
  assert.deepEqual(funcs(wallet), ["StartRun"]); // nothing sent from the wrong account
  // And an estimate is only ever used for its own run and stage.
  await assert.rejects(c.finishSave(short, fin), /Price part 2/);
  await assert.rejects(c.savePartOne(long, fin), /Price part 1/);
  assert.equal(preparedFor(fin, long), true);
  assert.equal(preparedFor(fin, short), false);
});

// ---- resume after a reload ----

test("after a reload, a matching part 1 offers part 2; a mismatch or a closed day offers to start again", async () => {
  const store = new Mem();
  keepPending(store, long);
  const realm = fakeRealm();
  const c1 = chainOf(realm, fakeWallet(realm));
  const run = loadPending(store);
  const prep = await c1.prepareSave(run, { today: TODAY });
  notePartOne(store, run, { caller: prep.caller, runs: 0 });
  await c1.savePartOne(run, prep);
  notePartOne(store, run, { caller: prep.caller, runs: 0, confirmed: true });

  // The page reloads: a fresh Chain, no wallet call at all.
  let walletTouched = 0;
  const idle = new Proxy({}, { get: () => () => { walletTouched++; } });
  const c2 = chainOf(realm, idle);
  const mark = partOneFor(store, loadPending(store));
  assert.deepEqual(mark, { caller: ADDR, confirmed: true, day: TODAY, score: 1250, ticks: 2400, at: 1, runs: 0 });
  const r = await c2.resume(loadPending(store), mark, { today: TODAY });
  assert.equal(r.offer, "finish");
  assert.equal(walletTouched, 0);
  assert.deepEqual(resumeWords(r, "1,250 points", "today"), {
    line: "Part 1 of your run of 1,250 points from today is checked on the chain. Approve part 2 to finish saving it.",
    button: "Finish saving (part 2 of 2)",
  });
  // Pressing it prices part 2 straight away, then one approval finishes.
  const wallet = fakeWallet(realm);
  const c3 = chainOf(realm, wallet);
  const p = await c3.prepareSave(run, { partOne: mark, today: TODAY });
  assert.equal(p.stage, "finish");
  assert.deepEqual(pricedWords(p, "1,250 points"), {
    note: `Part 1 checked. Approve part 2 of 2 in Adena: about ${p.estimate.feeText} in gas (${p.estimate.gasWanted.toLocaleString("en-US")} gas, a cautious estimate; the wallet shows the final fee).`,
    button: `Approve part 2 of 2 in Adena (about ${p.estimate.feeText})`,
  });

  // The realm's waiting run is a different one: start again.
  realm.pending.set(ADDR, { day: TODAY, claimed: 1, upTo: 1200, ticks: 2400, height: 1 });
  const other = await c2.resume(run, mark, { today: TODAY });
  assert.equal(other.offer, "start-again");
  assert.deepEqual(resumeWords(other, "1,250 points", "today"), {
    line: "Part 1 of your run of 1,250 points from today is no longer waiting on the chain, so saving starts again from part 1.",
    button: "Start saving again",
  });
  // Its day has closed: start again (the realm clears it as it goes).
  realm.pending.set(ADDR, { day: TODAY, claimed: 1250, upTo: 1200, ticks: 2400, height: 1 });
  assert.equal((await c2.resume(run, mark, { today: TODAY + 2 })).offer, "start-again");
  // Nothing waiting and part 1 was never confirmed: a plain save.
  realm.pending.clear();
  assert.equal((await c2.resume(run, { ...mark, confirmed: false }, { today: TODAY })).offer, "save");
  assert.equal(resumeWords({ offer: "save" }, "x", "today"), null);
  // No note at all: no read.
  const before = realm.reads.length;
  assert.equal((await c2.resume(run, null)).offer, "save");
  assert.equal(realm.reads.length, before);
});

test("after a reload, a run whose part 2 already landed is shown as saved and never sent again", async () => {
  const realm = fakeRealm();
  const wallet = fakeWallet(realm);
  const c = chainOf(realm, wallet);
  const prep = await c.prepareSave(long);
  await c.savePartOne(long, prep);
  await c.finishSave(long, await c.prepareFinish(long)); // landed, but the page never heard
  const mark = { caller: ADDR, runs: 0, confirmed: true };
  const r = await c.resume(long, mark, { today: TODAY });
  assert.deepEqual([r.offer, r.rank], ["saved", 1]);
  assert.deepEqual(resumeWords(r, "1,250 points", "today"), { line: "Already saved: rank 1 for today. The realm shows this run.", button: null });
  const again = await c.prepareSave(long, { partOne: mark, today: TODAY });
  assert.equal(again.saved.confirmed, true);
  assert.deepEqual(funcs(wallet), ["StartRun", "FinishRun"]); // nothing more sent
  // Unranked but recorded: the run counter moved past the note's baseline.
  realm.board = [];
  assert.equal((await c.resume(long, mark, { today: TODAY })).offer, "saved");
});

// ---- the device's part-one note ----

test("the part-one note belongs to one kept run and goes with it", () => {
  const store = new Mem();
  keepPending(store, long);
  assert.equal(notePartOne(store, long, { caller: ADDR, runs: 3 }), true);
  assert.deepEqual(partOneFor(store, long), { caller: ADDR, confirmed: false, day: TODAY, score: 1250, ticks: 2400, at: 1, runs: 3 });
  assert.equal(notePartOne(store, long, { caller: "not an address" }), false);
  // Asked about another run, the stale note is dropped.
  assert.equal(partOneFor(store, short), null);
  assert.equal(partOneFor(store, long), null);
  // Garbage in storage is dropped, never trusted.
  store.setItem("redknock.partOne.v1", '{"caller":"g1x","confirmed":"yes"}');
  assert.equal(partOneFor(store, long), null);
  assert.equal(store.getItem("redknock.partOne.v1"), null);
  store.setItem("redknock.partOne.v1", "{not json");
  assert.equal(partOneFor(store, long), null);
  // clearPending of a newer run leaves the note of the kept one alone.
  notePartOne(store, long, { caller: ADDR, confirmed: true });
  assert.equal(clearPending(store, short), false);
  assert.notEqual(partOneFor(store, long), null);
  clearPartOne(store);
  assert.equal(partOneFor(store, long), null);
});

// ---- the words ----

test("the words for each save state are short, plain and say the part", () => {
  const est = (kind, gasWanted, source = "measured-fallback") => ({ kind, gasWanted, source, feeText: `${(gasWanted / 1e9).toFixed(2)} GNOT` });
  const start = { stage: "start", estimates: { start: est("start", 1_610_000_000), finish: est("finish", 1_610_000_000) } };
  start.estimate = start.estimates.start;
  assert.deepEqual(pricedWords(start, "1,250 points"), {
    note: "Your run of 1,250 points is long, so the chain checks it in two parts and Adena asks you twice. " +
      "Part 1 costs about 1.61 GNOT in gas and part 2 about 1.61 GNOT (a cautious estimate; the wallet shows the final fee). " +
      "A small storage deposit may be added by the chain. The run stays on this device until both parts are in.",
    button: "Approve part 1 of 2 in Adena (about 1.61 GNOT)",
  });
  const single = { stage: "single", estimate: est("submit", 1_610_000_000, "simulated") };
  assert.equal(pricedWords(single, "300 points").button, "Approve in Adena (about 1.61 GNOT)");
  assert.match(pricedWords(single, "300 points").note, /^Saving your run of 300 points replays it on the chain: about 1\.61 GNOT in gas \(1,610,000,000 gas, priced from a simulation of this run\)/);
  assert.equal(feeBasis(est("submit", 2_999_000_000)), "estimated from measured full-run replays; the wallet shows the final fee");
  assert.equal(SAVE_WORDS.sendingPart1, "Approve part 1 of 2 in Adena. Then we check the realm has it…");
  assert.equal(SAVE_WORDS.sendingPart2, "Approve part 2 of 2 in Adena. Then we check the realm recorded it…");
  assert.equal(savedWords({ rank: 3 }, "today"), "Saved: rank 3 for today. The realm replayed it and agreed.");
  assert.equal(savedWords({ rank: 0 }, "yesterday"), "Saved. The realm replayed it and agreed.");
  assert.deepEqual(partTwoUnpricedWords(new Error("node answered 502")), {
    note: "Part 1 checked. Part 2 could not be priced yet: node answered 502. Your run stays on this device.",
    button: "Finish saving (part 2 of 2)",
  });
  assert.deepEqual(failedWords("single", new Error("User rejected")), { note: "Not saved: User rejected.", button: null });
  // House rules: sentence case, no "bomb", no exclamation marks.
  const all = [
    ...Object.values(SAVE_WORDS), ...Object.values(pricedWords(start, "1 point")), ...Object.values(pricedWords(single, "1 point")),
    resumeWords({ offer: "finish" }, "1 point", "today").line, resumeWords({ offer: "start-again" }, "1 point", "today").line,
  ];
  for (const t of all) {
    assert.doesNotMatch(t, /bomb/i);
    assert.doesNotMatch(t, /!/);
    assert.match(t, /^[A-Z]/);
  }
});

