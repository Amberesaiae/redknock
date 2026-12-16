import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Chain, OfflineError, NotConfiguredError, UnconfirmedError, TimeoutError,
  FALLBACK_GAS_WANTED, MEASURED_SUBMIT_GAS, GAS_MARGIN, MAX_GAS_WANTED, BLOCK_GAS_LIMIT,
  abciData, abciQueryBody, formatGnot, gasFeeFor, goString, stringResult, submitMessage,
} from "../src/chain/gno.js";
import { settings, validateSettings, realmPathOf } from "../src/chain/settings.js";
import { withTimeout } from "../src/timeout.js";
import { keepPending, loadPending, clearPending } from "../src/sim/tape.js";

const net = {
  ...settings, network: "test", rpc: "https://node.invalid", chainId: "test-x",
  namespace: "x", realmPath: "gno.land/r/x/redknock",
  rpcTimeoutMs: 50, walletConnectTimeoutMs: 50, walletSignTimeoutMs: 50,
  simulateTimeoutMs: 50, confirmAttempts: 3, confirmIntervalMs: 0,
};
const run = { day: 20800, tape: "a2400", score: 1250, hash: 777 };

/** A fake node answering qeval_json from a handler(expr) -> string. */
function fakeNode(handler) {
  const calls = [];
  const fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const expr = Buffer.from(body.params.data, "base64").toString();
    calls.push(expr);
    const value = handler(expr);
    const val = JSON.stringify({ results: [{ T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value } }] });
    return { ok: true, json: async () => ({ result: { response: { ResponseBase: { Data: Buffer.from(val).toString("base64") } } } }) };
  };
  return { fetch, calls };
}

/** Realm state the fake node serves; tests mutate it to land a run. */
function realmState() {
  return { player: { best: 0, bestDay: 0, runs: 0, lastDay: 0 }, board: [] };
}
function nodeFor(state) {
  return fakeNode((expr) => {
    if (expr.includes("PlayerJSON")) return JSON.stringify(state.player);
    if (expr.includes("LeaderboardJSON")) return JSON.stringify(state.board);
    if (expr.includes("DayInfoJSON")) return '{"day":20800,"seed":7,"rules":1,"endsAt":0}';
    throw new Error(`unexpected expr ${expr}`);
  });
}

function fakeWallet(over = {}) {
  const calls = { establish: 0, account: 0, contract: [] };
  const wallet = {
    calls,
    AddEstablish: async () => { calls.establish++; return { status: "success" }; },
    GetAccount: async () => { calls.account++; return { status: "success", data: { address: "g1player", chainId: "test-x" } }; },
    DoContract: async (req) => { calls.contract.push(req); return { status: "success", data: { hash: "ABC", height: 42 } }; },
    ...over,
  };
  return wallet;
}
const noSleep = async () => {};
const chainWith = (state, wallet, opts = {}, s = net) =>
  new Chain(s, nodeFor(state).fetch, { wallet, sleep: noSleep, ...opts });

test("the shipped settings point at the live mainnet realm, no placeholder", async () => {
  let called = false;
  const c = new Chain(settings, () => (called = true));
  assert.equal(c.online, true);
  assert.equal(settings.chainId, "gnoland-1");
  assert.equal(realmPathOf(settings), "gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock");
  assert.equal(called, false); // construction alone never calls out
  // An explicitly offline build still refuses before touching the network.
  const off = new Chain({ ...settings, network: "offline", rpc: "", chainId: "", namespace: "", realmPath: "" }, () => (called = true));
  assert.equal(off.online, false);
  await assert.rejects(off.dayInfo(), OfflineError);
  await assert.rejects(off.submit({ day: 1, tape: "a", score: 0 }), OfflineError);
  assert.equal(called, false);
});

test("half-filled or placeholder config reports not configured, never a placeholder realm", async () => {
  const half = { ...settings, rpc: "https://node.invalid", chainId: "", namespace: "", realmPath: "" };
  const v = validateSettings(half);
  assert.equal(v.online, false);
  assert.match(v.problems.join(" "), /chainId is not configured/);
  assert.match(v.problems.join(" "), /namespace\/realmPath is not configured/);
  let called = false;
  const c = new Chain(half, () => (called = true));
  await assert.rejects(c.dayInfo(), NotConfiguredError);
  assert.equal(called, false);

  const placeholder = { ...net, namespace: "namespace", realmPath: "gno.land/r/namespace/redknock" };
  assert.equal(validateSettings(placeholder).online, false);
  assert.match(validateSettings(placeholder).problems.join(" "), /placeholder/);
  // namespace alone derives the realm path; clientURL is not required.
  assert.equal(validateSettings({ ...net, realmPath: "", clientURL: "" }).online, true);
  assert.equal(realmPathOf({ ...net, realmPath: "" }), "gno.land/r/x/redknock");
});

test("a versioned realm path validates; a bad suffix or namespace mismatch does not", () => {
  const v1 = { ...net, realmPath: "gno.land/r/x/redknock/v1" };
  assert.equal(validateSettings(v1).online, true);
  assert.equal(realmPathOf(v1), "gno.land/r/x/redknock/v1");
  assert.equal(validateSettings({ ...net, realmPath: "gno.land/r/x/redknock/v12" }).online, true);
  for (const bad of ["gno.land/r/x/redknock/v", "gno.land/r/x/redknock/v1x",
                     "gno.land/r/x/redknock/1", "gno.land/r/x/redknockv1",
                     "gno.land/r/x/redknock/v1/extra"]) {
    assert.equal(validateSettings({ ...net, realmPath: bad }).online, false, bad);
  }
  const mismatch = validateSettings({ ...net, namespace: "y", realmPath: "gno.land/r/x/redknock/v1" });
  assert.equal(mismatch.online, false);
  assert.match(mismatch.problems.join(" "), /does not match/);
  const placeholder = validateSettings({ ...net, namespace: "namespace", realmPath: "gno.land/r/namespace/redknock/v1" });
  assert.equal(placeholder.online, false);
  assert.match(placeholder.problems.join(" "), /placeholder/);
});

test("an abci_query body carries the path and base64 data", () => {
  const b = abciQueryBody("vm/qeval_json", "gno.land/r/x/redknock.DayInfoJSON()");
  assert.equal(b.method, "abci_query");
  assert.equal(Buffer.from(b.params.data, "base64").toString(), "gno.land/r/x/redknock.DayInfoJSON()");
});

test("a node failure inside an HTTP 200 answer is an error", () => {
  assert.throws(() => abciData({ result: { response: { ResponseBase: { Error: { x: 1 }, Log: "boom" } } } }), /boom/);
  const ok = { result: { response: { ResponseBase: { Error: null, Data: Buffer.from("hi").toString("base64") } } } };
  assert.equal(abciData(ok), "hi");
});

test("string results are read from qeval_json typed values", () => {
  const inner = { T: { "@type": "/gno.PrimitiveType", value: "16" }, V: { "@type": "/gno.StringValue", value: '{"day":3}' } };
  // Live Onyx shape (2026-12-16): wrapped in {"results":[...]}.
  assert.equal(stringResult(JSON.stringify({ results: [inner] })), '{"day":3}');
  assert.equal(stringResult(JSON.stringify({ results: [{ ...inner, V: { "@type": "/gno.StringValue", value: "[]" } }] })), "[]");
  // Older bare-array shape still accepted.
  assert.equal(stringResult(JSON.stringify([inner])), '{"day":3}');
  assert.throws(() => stringResult("[]"));
  assert.throws(() => stringResult('{"results":[]}'));
});

test("reads go to the configured node with the realm path", async () => {
  const node = nodeFor(realmState());
  const info = await new Chain(net, node.fetch).dayInfo();
  assert.equal(info.seed, 7);
  assert.equal(node.calls[0], "gno.land/r/x/redknock.DayInfoJSON()");
});

test("the SubmitRun message passes day, tape and claimed score as strings", () => {
  const m = submitMessage("g1abc", { day: 20435, tape: "a2399", score: 1250 }, net);
  assert.deepEqual(m, {
    type: "/vm.m_call",
    value: { caller: "g1abc", send: "", pkg_path: "gno.land/r/x/redknock", func: "SubmitRun", args: ["20435", "a2399", "1250"] },
  });
});

test("goString escapes quotes, backslashes and non-ASCII", () => {
  assert.equal(goString('a"b\\c'), '"a\\"b\\\\c"');
  assert.equal(goString("é"), '"\\u00e9"');
});

test("fallback gas is the measured maximum plus margin, never the old 50M", async () => {
  assert.equal(FALLBACK_GAS_WANTED, Math.min(Math.ceil(MEASURED_SUBMIT_GAS.max * GAS_MARGIN), MAX_GAS_WANTED));
  assert.ok(MAX_GAS_WANTED < BLOCK_GAS_LIMIT);
  assert.ok(FALLBACK_GAS_WANTED < 3_000_000_000); // under the live block limit
  const state = realmState();
  const wallet = fakeWallet({
    DoContract: async (req) => {
      wallet.calls.contract.push(req);
      state.board = [{ rank: 1, player: "g1player", score: run.score, ticks: 2400, hash: run.hash }];
      state.player = { best: run.score, bestDay: run.day, runs: 1, lastDay: run.day };
      return { status: "success", data: { hash: "ABC", height: 42 } };
    },
  });
  const c = chainWith(state, wallet);
  const prep = await c.prepareSubmit(run);
  assert.equal(prep.estimate.source, "measured-fallback");
  assert.equal(prep.estimate.gasWanted, FALLBACK_GAS_WANTED);
  assert.notEqual(prep.estimate.gasWanted, 50_000_000);
  assert.equal(prep.estimate.gasFee, gasFeeFor(FALLBACK_GAS_WANTED, net));
  assert.equal(prep.estimate.feeText, formatGnot(prep.estimate.gasFee));
  const r = await c.submit(run, prep);
  assert.equal(wallet.calls.contract.length, 1); // one Adena approval
  assert.equal(wallet.calls.contract[0].gasWanted, FALLBACK_GAS_WANTED);
  assert.equal(wallet.calls.contract[0].gasFee, prep.estimate.gasFee);
  assert.equal(r.confirmed, true);
  assert.equal(r.rank, 1);
});

test("a wired simulator prices the run; a failing simulator falls back, labelled", async () => {
  const state = realmState();
  const seen = [];
  const c = chainWith(state, fakeWallet(), {
    simulate: async (req) => { seen.push(req); return { gasUsed: 1_000_000_000 }; },
  });
  const prep = await c.prepareSubmit(run);
  assert.equal(prep.estimate.source, "simulated");
  assert.equal(prep.estimate.gasWanted, Math.ceil(1_000_000_000 * GAS_MARGIN));
  assert.equal(seen[0].message.value.func, "SubmitRun");
  assert.equal(seen[0].realmPath, "gno.land/r/x/redknock");

  const broken = chainWith(state, fakeWallet(), { simulate: async () => { throw new Error("no endpoint"); } });
  const prep2 = await broken.prepareSubmit(run);
  assert.equal(prep2.estimate.source, "measured-fallback-after-simulate-error");
  assert.equal(prep2.estimate.gasWanted, FALLBACK_GAS_WANTED);
  assert.match(prep2.estimate.simulateError, /no endpoint/);
});

test("pending survives an unconfirmed submit and clears only on confirmation", async () => {
  // Mirrors main.js saveRun: clearPending runs only after submit resolves.
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const pending = { ...run, seed: 7, ticks: 2400, rules: 1, at: 0 };
  keepPending(storage, pending);

  // Wallet says success, realm never shows it: unconfirmed, pending kept.
  const state = realmState();
  const c = chainWith(state, fakeWallet());
  await assert.rejects(c.submit(loadPending(storage)), (e) => e instanceof UnconfirmedError && e.hash === "ABC");
  assert.deepEqual(loadPending(storage), pending);

  // Realm now records it (player counter moves, unranked): confirmed.
  const wallet2 = fakeWallet({
    DoContract: async () => {
      state.player = { best: run.score, bestDay: run.day, runs: 1, lastDay: run.day };
      return { status: "success", data: { hash: "DEF", height: 43 } };
    },
  });
  const r = await chainWith(state, wallet2).submit(loadPending(storage));
  assert.equal(r.confirmed, true);
  assert.equal(r.via, "player-record");
  clearPending(storage); // what main.js does, only here
  assert.equal(loadPending(storage), null);
});

test("confirmation poll retries until the realm shows the run", async () => {
  const state = realmState();
  let boardReads = 0;
  const node = fakeNode((expr) => {
    if (expr.includes("PlayerJSON")) return JSON.stringify(state.player);
    if (expr.includes("LeaderboardJSON")) {
      boardReads++;
      return JSON.stringify(boardReads >= 3
        ? [{ rank: 2, player: "g1player", score: run.score, ticks: 2400, hash: run.hash }] : []);
    }
    throw new Error(expr);
  });
  const c = new Chain(net, node.fetch, { wallet: fakeWallet(), sleep: noSleep });
  const r = await c.submit(run);
  assert.equal(r.confirmed, true);
  assert.equal(r.rank, 2);
  assert.ok(r.attempts >= 2);
});

test("chain-id missing or mismatched is a refusal, and the address is never stale", async () => {
  const state = realmState();
  const missing = fakeWallet({
    GetAccount: async () => ({ status: "success", data: { address: "g1player" } }),
  });
  await assert.rejects(chainWith(state, missing).connect(), /did not say which chain/);

  const wrong = fakeWallet({
    GetAccount: async () => ({ status: "success", data: { address: "g1player", chainId: "other" } }),
  });
  await assert.rejects(chainWith(state, wrong).connect(), /Switch Adena to test-x/);

  // Account switched between prepare and submit: submit re-reads it and
  // re-prices for the new caller instead of sending from the stale one.
  let address = "g1first";
  const switching = fakeWallet({
    GetAccount: async () => ({ status: "success", data: { address, chainId: "test-x" } }),
    DoContract: async (req) => {
      switching.calls.contract.push(req);
      state.board = [{ rank: 1, player: address, score: run.score, ticks: 1, hash: run.hash }];
      return { status: "success", data: { hash: "ABC", height: 1 } };
    },
  });
  const c = chainWith(state, switching);
  const prep = await c.prepareSubmit(run);
  assert.equal(prep.caller, "g1first");
  address = "g1second";
  await c.submit(run, prep);
  assert.equal(switching.calls.contract[0].messages[0].value.caller, "g1second");
});

test("hung RPC, Adena connect and Adena sign all time out recoverably", async () => {
  const never = () => new Promise(() => {});
  await assert.rejects(new Chain(net, never, { sleep: noSleep }).dayInfo(), TimeoutError);
  await assert.rejects(
    chainWith(realmState(), fakeWallet({ AddEstablish: never })).connect(), TimeoutError);
  // Sign hangs and the realm never shows the run: unconfirmed, not success,
  // so the caller keeps the pending run and can retry after checking.
  const state = realmState();
  await assert.rejects(
    chainWith(state, fakeWallet({ DoContract: never })).submit(run), UnconfirmedError);
  // The shared helper itself (boot learnDay / wasm-ready waits).
  await assert.rejects(withTimeout(never, 10, "Boot"), TimeoutError);
  assert.equal(await withTimeout(async () => 7, 1000, "Boot"), 7);
});

test("a wallet refusal is an error, not a confirmation", async () => {
  const state = realmState();
  const wallet = fakeWallet({
    DoContract: async () => ({ status: "failure", message: "User rejected" }),
  });
  await assert.rejects(chainWith(state, wallet).submit(run), /User rejected/);
});

test("ghost, board and player reads send whole numbers and quoted text only", async () => {
  const node = fakeNode((expr) => (expr.includes("RunInputs") ? "a2400" : expr.includes("PlayerJSON") ? '{"best":0}' : "[]"));
  const c = new Chain(net, node.fetch);
  assert.equal(await c.runInputs(20800, 3), "a2400");
  assert.deepEqual(await c.leaderboard(20800), []);
  assert.deepEqual(await c.player("g1abc"), { best: 0 });
  // Anything that is not a whole number becomes one, so no text reaches
  // the expression the node evaluates.
  await c.runInputs("1); evil(", 2.7);
  await c.leaderboard("x");
  await c.player('g1"); evil("');
  assert.deepEqual(node.calls, [
    "gno.land/r/x/redknock.RunInputs(20800, 3)",
    "gno.land/r/x/redknock.LeaderboardJSON(20800)",
    'gno.land/r/x/redknock.PlayerJSON("g1abc")',
    "gno.land/r/x/redknock.RunInputs(0, 2)",
    "gno.land/r/x/redknock.LeaderboardJSON(0)",
    'gno.land/r/x/redknock.PlayerJSON("g1\\"); evil(\\"")',
  ]);
});

test("the Render page is read with qrender at the realm path", async () => {
  const seen = [];
  const fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    seen.push([body.params.path, Buffer.from(body.params.data, "base64").toString()]);
    return { ok: true, json: async () => ({ result: { response: { ResponseBase: { Data: Buffer.from("# Redknock").toString("base64") } } } }) };
  };
  assert.equal(await new Chain(net, fetch).render("day/20800"), "# Redknock");
  assert.deepEqual(seen, [["vm/qrender", "gno.land/r/x/redknock:day/20800"]]);
});

test("a node answering an HTTP error is an error, not an empty answer", async () => {
  const fetch = async () => ({ ok: false, status: 502, json: async () => ({}) });
  await assert.rejects(new Chain(net, fetch).dayInfo(), /node answered 502/);
});

test("connect: no Adena, a refused connection and a missing address are refusals; already connected is fine", async () => {
  const state = realmState();
  const none = new Chain(net, nodeFor(state).fetch, { sleep: noSleep });
  const saved = globalThis.adena;
  delete globalThis.adena;
  try {
    await assert.rejects(none.connect(), (e) => e.code === "adena-missing" && /not installed/.test(e.message) && e.installURL.startsWith("https://"));
  } finally {
    if (saved !== undefined) globalThis.adena = saved;
  }
  const refused = fakeWallet({ AddEstablish: async () => ({ status: "failure", message: "Nope" }) });
  await assert.rejects(chainWith(state, refused).connect(), /Nope/);
  const already = fakeWallet({ AddEstablish: async () => ({ status: "failure", type: "ALREADY_CONNECTED" }) });
  assert.equal(await chainWith(state, already).connect(), "g1player");
  const noAccount = fakeWallet({ GetAccount: async () => ({ status: "failure", message: "Locked" }) });
  await assert.rejects(chainWith(state, noAccount).connect(), /Locked/);
  const noAddress = fakeWallet({ GetAccount: async () => ({ status: "success", data: { chainId: "test-x" } }) });
  await assert.rejects(chainWith(state, noAddress).connect(), /did not give an account address/);
});

test("offline settings refuse every read and the wallet before touching the network", async () => {
  let touched = 0;
  const fetch = async () => { touched++; return {}; };
  const off = new Chain({ ...settings, rpc: "" }, fetch, { wallet: fakeWallet() });
  await assert.rejects(off.dayInfo(), OfflineError);
  await assert.rejects(off.connect(), OfflineError);
  assert.equal(touched, 0);
});
