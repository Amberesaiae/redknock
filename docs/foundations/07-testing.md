# 7. Testing

The tests prove that the same rules give the same game everywhere, that the realm refuses what it should, and that the browser keeps up. They follow **P-test**: the rules are a functional core, so they need no mocks and no fakes; tests assert the state, not which functions were called; nothing sleeps; and every bug fix starts with a failing test.

## 7.1 Sizes

Sized by what a test may touch, as Esaiae's testing lens defines it.

| Size | May touch | Here |
|---|---|---|
| Small | one process; no network, files only under `testdata/` | All `engine/` tests, the tape decoder, golden replays, fuzzing, `cmd/rk` |
| Medium | the same machine | WebAssembly parity under Node; `gno test` of the package and realm; realm file tests |
| Large | anything | One testnet smoke run before the demo: save a run, read the leaderboard, see the forged run refused |

```mermaid
flowchart TB
    L["Large: testnet smoke run (1, by hand, after a yes to deploy)"]
    M["Medium: wasm parity under Node · gno test · realm filetests"]
    S["Small: rule tests · golden replays · fuzzing · property tests"]
    L --- M --- S
```

## 7.2 Small tests for the rules

- **One test per rule** on [02-rules-spec.md](02-rules-spec.md), named after its section, for example `TestPhase3SwapBlocksBoth`, `TestPhase5ChainCreditsFirstBurst`, `TestPhase8FilledSquarePutsGnomeOut`. Each builds a tiny situation by hand with a test helper, steps it, and checks the state.
- **Board generation:** for many seeds, breakable counts stay in 32–40 and vary by seed, barrels are 8–11 (one per kit piece: satchel 3–4, horn 3–4, boots 2–3, inside the +4/+4 caps), and spawn-safe squares are clear.
- **Determinism properties:** for many seeds and random tapes, two fresh games give identical hashes after every tick; `Replay` equals stepping by hand; `DecodeTape(EncodeTape(x)) == x`.
- **Bounds:** a run never exceeds `RunTicks`; nothing panics on any input symbol 0 to 255.
- **Invariants every tick** (`engine/invariants_test.go`): after every tick of hundreds of runs (random walks, raw bytes, the autopilot, standing still, edge seeds), the whole state is checked: walls and pillars never change and squares only move forward (breakable, cracking, floor, filled); a square is lit only where a burst can reach and has an owner exactly while lit; kit only on floor or inside a barrel; no two gnomes and no two charges share a square, and neither stands in rock; positions sit on centres or move along one axis by at most `Speed`; counts stay in range and never fall; live charges never exceed the owner's limit; `caveIdx` equals the filled squares and the fill schedule; the end reason matches the state; `Game.burning` and `Game.armed` equal the lit squares and live charges they count, `Game.burnAt` lists each lit square once, `Game.breakNear` equals a recount of each square's breakable neighbours, and no live flame front sits at or past `Game.frontsHi`. A soak of 4,000 runs found nothing on 14 Dec.
- **Fast bots match plain bots** (`engine/bots_fast_test.go`): the bot code is written to cost little gas in Gno (7.7). The plain versions it replaced are kept in the test, and on thousands of states from real games and crowded random boards (up to twenty charges, every fuse, flames, late cave-in) the danger map, the path searches, `walkable`, `inLineWithRival` and `neighbour` give exactly the same answers. Breaking either speed-up on purpose makes it fail. `engine/fast2_test.go` and `engine/fast3_test.go` do the same for the second and third rewrites (7.7): each rewritten helper and phase is checked against the version it replaced over 12 real games, the phases by comparing the whole state after each one.

## 7.3 Golden replays

`engine/testdata/golden/` holds tapes with their seed and the expected score, ticks, end reason and final hash, one small text file each. They pin behaviour: any change that alters a golden is either a bug or a new rules version.

```
seed 20800
tape a40c12fe30...
score 1270
ticks 2400
end 1
hash 3735928559
```

`cmd/rk` writes them (`go run ./cmd/rk golden -update`), and the test compares. A golden diff is reviewed like code before it is committed, because a golden is only as right as the day someone looked at it.

## 7.4 Fuzzing

Go's native fuzzing ([go.dev/doc/fuzz](https://go.dev/doc/fuzz)) on the two places that take untrusted input:

| Fuzz test | Input | Invariant |
|---|---|---|
| `FuzzDecodeTape` | any string | Never panics; either an error code 1 to 5, or a canonical tape whose re-encoding is identical |
| `FuzzReplay` | seed (uint32), string | Never panics; result ticks ≤ `RunTicks`; replaying twice gives the same result |

Seeds for the corpus are the golden tapes. A failure found by fuzzing is kept under `testdata/fuzz/` so it runs in every normal `go test`. `board/` adds `FuzzParsePath`, `FuzzPathPages` (every page drawn for any path, no visitor markup echoed) and `FuzzInsert` (any run sequence keeps the top list sorted, one entry per player, at most `TopN`). On 14 Dec: `FuzzReplay` 2 min, `FuzzDecodeTape` 90 s (6.4 million inputs), the two board fuzzers 45 s each, all with no failure.

## 7.5 Parity across the three builds

```mermaid
flowchart LR
    G["golden tapes"] --> GO["Go: go test ./engine"]
    G --> WA["WebAssembly: Node runs rules.wasm<br/>(go_js_wasm_exec)"]
    G --> GN["Gno: gno test ./gno/p/.../engine"]
    GO --> H1["hash per tick"]
    WA --> H2["hash per tick"]
    GN --> H3["final hash"]
    H1 --> CMP{"all equal?"}
    H2 --> CMP
    H3 --> CMP
```

- **WebAssembly:** `GOOS=js GOARCH=wasm go test ./engine` runs the same tests inside Node through `go_js_wasm_exec` from Go's `lib/wasm`. A second check loads `client/wasm/rules.wasm` the way the browser does and replays every golden through the JavaScript interface.
- **Generated runs:** `rk parity -games N` plays N more runs (autopilot, random walks, raw bytes 0 to 255) and records a fold of every tick's hash and of every tick's whole snapshot, danger map included. `wasm-parity.mjs` replays them in the browser build and compares both folds, and for autopilot runs it also checks that the browser's autopilot picks the same input on every tick. `check.sh` runs 60; `PARITY_GAMES=300 scripts/check.sh` is the longer soak (307,771 ticks matched on 14 Dec).
- **Bad calls:** the same script calls every function the browser build exports with missing, wrong-typed and out-of-range arguments. Each returns a safe value and the rules keep working; before 14 Dec one such call ended the Go program and every later call threw.
- **Gno:** `scripts/sync-gno.sh` copies `engine/*.go` to `.gno` files, and a generated Gno test replays every golden and checks the final hash. This needs the Gno toolchain, which is not installed in this session.

## 7.6 Realm tests

| Test | Checks |
|---|---|
| Good run recorded | rank 1, stored score is the replayed one, `RunRecorded` emitted |
| Forged score | panic with "forged run", nothing stored |
| Bad tape | each error code 1 to 5 |
| Day window | today and yesterday accepted; two days ago and tomorrow refused |
| Idempotency | the same tape twice gives the same rank and no second entry |
| One entry per player per day | a better run replaces, a worse run changes nothing |
| Ordering ties | equal scores ordered by ticks, then height, then address |
| Eviction | after `KeepDays` + 2 days, at most 2 old boards removed per call |
| Render | every path renders; an unknown path shows today with "not found" |
| Not a user call | panic |
| Two-part save (16 Dec, `twopart_test.gno`) | `StartRun` then `FinishRun` stores the same entry as one `SubmitRun`; part one counts no run and places nothing; `FinishRun` needs the caller's own waiting run; a forged score is refused at the finish and writes nothing; `StartRun` refuses what `SubmitRun` refuses, and a short tape at the finish; a run of 1,200 ticks or fewer saves at once; a new start replaces the old one; cancel; expiry with the day, at most two per call, oldest first; the `MaxWaiting` cap, which a waiting player may still replace and expired runs make room under. File tests z5 (both parts as crossing calls) and z6 (finish with nothing waiting) |

Also: malformed submits (negative, far past and far future days, negative and huge claims, overlong, upper-case, non-ASCII and zero-byte tapes, leading-zero and overflowing counts) are each refused and store nothing; a refusal after good runs leaves storage byte for byte the same; a board filled by 15 players keeps the best 10 in order, one each; and Render never echoes markup from the path. Added 16 Dec, on short genuine runs (about 280 ticks, so they cost little gas): the stored entry is the replay's own score, ticks, hash, rules version and height; a run below a full board returns rank 0, leaves the board alone and still counts for the player; refused runs evict nothing and a good run evicts at most two old boards; a player's page lists their kept days newest first; empty, closed and future days read cleanly; and file test z4 checks the one `RunRecorded` event and that a resent run emits none.

They are written as `_test.gno` files and file tests (`gno/r/redknock/`). `scripts/gno-test.sh` runs `gno test` on every package offline: it copies the examples that ship with the installed gno into a throwaway workspace, puts ours beside them and tests ours there (plain `gno test ./gno/...` asks a live chain for `avl` and our own packages). On 14 Dec, with gno 1.8.1, every realm test and file tests z1 to z3 passed in Gno; on 16 Dec every realm test, the new ones included, and file tests z1 to z4 passed again (114 s for the realm package, most of it the full-run tests). `scripts/realm-go.sh` also runs `redknock_test.gno` as Go against stand-ins in `internal/gnoshim/` (realm spec 4.11), so the logic is checked where gno is not installed. The board logic under them has its own Go tests in `board/`, including 5,000 random inserts checked against a plain sort.

## 7.7 What only Gno can confirm

On 14 Dec gno 1.8.1 was installed and `scripts/gno-test.sh` run. The left column is what was believed; the right says what settled it.

| Fact | Settled by | Result |
|---|---|---|
| The engine's Go subset compiles as Gno unchanged (no imports, no maps, no floats) | `gno test` of the generated package | **Confirmed** 14 Dec |
| `uint32` and `uint64` arithmetic wraps like Go's | Gno parity of the hash on all goldens | **Confirmed**: all 14 goldens give Go's score, ticks, end and hash |
| `int` is 64-bit in Gno | Parity; our values stay under 2^31 anyway | Consistent with parity |
| A full 2,400-tick replay with bots fits in a transaction's gas | Gas of `Replay` and `submit` in `gno test` | **Fits in `gno test` on rules v4 after the third rewrite**: 2.05 to 2.56 billion for full-length goldens against a 3 billion block (was 3.26 to 4.11), see below; a real transaction on the live chain is unverified |
| `time.Now()` is the block time | Realm test of `Today()` | Realm compiles and its day tests pass; block time itself needs a testnet |
| `cur.Previous().IsUserCall()` exists with this name, and is true for a test user set with `testing.SetRealm(testing.NewUserRealm(...))` | `crossing_test.gno` and filetest z1 | **Confirmed** |
| `runtime.ChainHeight()` from `chain/runtime` | Realm compiles | **Confirmed** |
| File tests may declare `main(cur realm)` and call `fn(cross(cur), ...)`; a panic text matches `// Error:` exactly | Filetests z1 to z3 | **Confirmed** |
| A `*board.Day` created by the realm and changed through `board`'s methods is saved | Filetest z1 reads the stored tape back; `scripts/tx-gas.sh` across real transactions | **Confirmed** 16 Dec on gno's in-memory integration node, across transactions and a node restart |
| A run's check can stop in one transaction and finish in the next | `scripts/tx-gas.sh`: `StartRun`, node restart, `FinishRun` | **Confirmed** 16 Dec: rank 1 after the restart, each part 1.47 to 1.64 billion gas (realm spec 4.12) |
| `chain.Emit` exists with this signature | Realm compiles | **Confirmed** |
| `vm/qeval` can call every read function | Testnet smoke run | Unverified |
| Adena `DoContract` with `/vm.m_call` and simulated gas | Testnet smoke run | Unverified |
| Storage deposit per byte, and who receives it back | Testnet smoke run, reading the account balance before and after | Unverified (filetest z1 grew storage by 10,507 bytes for one run) |

**Gas measured (14 Dec, gno 1.8.1, `gno test`).** The first measurement put a full 2,400-tick replay with three bots at 5.8 to 7.0 billion gas, about twice the 3 billion gas that gno.land's documentation gives as the default block limit, so no full run could have been submitted. The bots were most of it: Gno charges for every step, so a loop over the board's 143 squares costs a few hundred thousand gas. The bot code was then rewritten to do the same work in fewer steps (a turned-over danger map that starts empty, short lists of lit squares instead of board-sized marks, a blocked map built once per search, a rival-line map built once per search, counters `Game.burning` and `Game.armed` so quiet ticks skip scans). Every result is unchanged: the goldens, 300 generated runs through the browser build and the plain-versus-fast tests in 7.2 all match. After it:

| Run (goldens) | Ticks | Gas before | Gas after |
|---|---|---|---|
| auto-seed-8 | 2,400 | 6.98 B | 2.39 B |
| auto-seed-6 | 2,400 | 6.59 B | 2.50 B |
| auto-day-20800 | 2,400 | 5.75 B | 2.08 B |
| idle-seed-1 | 1,914 | 4.84 B | 1.55 B |
| knocker-seed-4 | 385 | 0.88 B | 0.35 B |

`submit` with a full autopilot run on three day seeds cost 2.08, 2.12 and 2.39 billion gas, the replay plus well under 0.1 billion for the checks and storage. So a full run fits under a 3 billion block limit with about a fifth to spare, takes most of a block, and at the floor price of 1 ugnot per 1,000 gas costs the player about 2.5 GNOT in fees. Still unverified: the live testnet's block limit and price, and how close `gno test`'s count is to a real transaction's. If either is worse, the levers in realm spec 4.9 (bots think every 6 ticks, `TPS` 10, a shorter run) are rules changes for Esaiae to choose.

**Gas measured again (16 Dec, rules v4, gno 1.8.1).** The 14 Dec numbers above are for the rules before v4. On rules v4 a full autopilot run of day 20803 (2,400 ticks, score 1135) cost **6.62 billion gas** in `gno test`, and the same day played standing still (2,144 ticks) cost **6.19 billion**. The live Onyx testnet's block limit, read from its `consensus_params` on 16 Dec, is **3,000,000,000**, and `vm/qeval` of `SubmitRun` with that full run on the deployed realm stopped with "out of gas in location: CPUCycles". So on v4 no full run can be saved on the live chain, and a `SubmitRun` sent with the client's 2.75 billion gas would run out of gas and still cost its fee. A v4 run fits only if the bots cost about 2.5 times less: either a rewrite that keeps every result the same (as on 14 Dec) or a rules change from realm spec 4.9.

**Gas after the second rewrite (16 Dec, rules v4, gno 1.8.1).** The bot and phase code was rewritten again to do the same work in fewer Gno steps, with every result unchanged (all 14 goldens' score, ticks, end and hash, the plain-versus-fast tests in 7.2, and new tests in `engine/fast2_test.go` that check each rewritten helper against the old one tick by tick over 12 real games). What changed:

- `Game.frontsHi`: flame-front scans stop past the last live front instead of walking all 128 slots. `Hash` still reads all 128.
- `Game.burnAt`: a list of the burning squares, so flames and the danger map visit only those, not the whole board.
- `Game.cave`: the cave-in spiral is built once in `New`. In Gno it cost more than a whole tick.
- `squareAt`, `claims` and `chargeOn` work positions out in place. `lineOf` walks rows of its diamond, and `blast` walks its four arms in one loop.
- The bots' path search has its neighbours and goal test written out. A bot works out its rival's square once per think, and the danger map relaxes chained charges over a list of hits.
- `phaseMove` skips its start and reversal passes on ticks with nothing to start or reverse.

`Replay` gas in `gno test`, before and after:

| Run | Ticks | Before | After |
|---|---|---|---|
| auto-day-20800 (golden) | 2,400 | 7.94 B | 3.99 B |
| auto-seed-6 (golden) | 2,400 | 7.60 B | 3.89 B |
| auto-seed-7 (golden) | 2,400 | 7.13 B | 3.69 B |
| auto-seed-8 (golden) | 2,400 | 8.20 B | **4.10 B** (heaviest) |
| auto-laststand-seed-9 (golden) | 2,265 | 6.92 B | 3.63 B |
| auto-laststand-seed-132 (golden) | 2,211 | 6.44 B | 3.36 B |
| idle-seed-1 (golden) | 2,385 | 6.99 B | 3.37 B |
| idle-day-20800 (golden) | 1,517 | 3.96 B | 2.20 B |
| wander-seed-2 / -3 (goldens) | 2,385 / 2,283 | 7.08 / 6.57 B | 3.33 / 3.26 B |
| knocker goldens (4) | 297 to 485 | 0.79 to 1.31 B | 0.45 to 0.73 B |
| autopilot, days 20804 / 20805 / 20806 | 2,400 | 7.39 / 7.28 / 7.59 B | 3.77 / 3.58 / 3.72 B |
| autopilot tape of day 20803 (score 1135) | 2,400 | 6.62 B | 3.39 B |

So the bots now cost about half what they did, but a run that lasts its full 2,400 ticks still needs 3.26 to 4.11 billion gas, and the live block limit is 3 billion: **a full run still cannot be saved in one transaction.** `submit` adds about 0.2 million gas to the replay for the checks and storage (3,391.6 against 3,391.4 million on the day 20803 tape). The client's fallback gas is capped just under the block limit (`MAX_GAS_WANTED`, 2,999,000,000). To fit, a full run needs about another 30% off the heaviest run, or a run verified across two transactions, which keeps the rules but changes the realm and the client, or a rules change from realm spec 4.9.

**Gas after the third rewrite (16 Dec, rules v4, gno 1.8.1).** The bot and phase code was rewritten a third time to take fewer Gno steps, with no rule or constant changed and every result the same: all 14 goldens' score, ticks, end reason and hash in Go and in Gno, the plain-versus-fast tests in 7.2, `engine/fast2_test.go`, and new tests in `engine/fast3_test.go` that check each rewritten helper against the old one over 12 real games (8.8 million path searches, 269 thousand danger maps, and the whole game state after every phase of 25,159 ticks). Gno charges about the same for every statement and every call, so each change does the same work in fewer statements:

- The path search keeps one copy of the board's cells as its marks (blocked, a gnome's destination, a bot's yield square, a charge, a square a gnome is leaving, queued), built in one pass over the gnomes with `ends` worked out in place. It searches ring by ring, so the danger it allows drops once a ring instead of being worked out for each square, and it tests a neighbour before naming it. The rival-line test works out the target's ray ends once, only when first needed, and then compares rows and columns.
- `Game.breakNear` counts, for each square, the neighbours that are rock, ore or a barrel. It is set in `New`, lowered when a square starts cracking or the cave-in fills a breakable square, and checked against a recount every tick by the invariants test. The goal search and `nextToBreakable` read it in place of four neighbour lookups.
- The danger map measures and prices each blast arm in one walk. Chained charges are found by pairs that share a row or column. A burst is priced again only when a chain brings it forward, and that is exact because a square's price only ever goes up.
- `phaseMove` works out claims, squares and step lengths in place. `phaseDamage` does nothing when no square burns and reads a standing gnome's square directly. `phasePickup` checks for kit before the cell. `phaseBurst` and `chainOn` work squares out in place and skip the flame lookup when nothing burns. `rivalTarget`, `walkable` and `inLineT` read a standing gnome's square directly.

`Replay` gas in `gno test` for every golden, before (after the second rewrite) and after:

| Golden | Ticks | Before | After | Change |
|---|---|---|---|---|
| auto-day-20800 | 2,400 | 3.99 B | 2.50 B | -37.3% |
| auto-seed-6 | 2,400 | 3.89 B | 2.47 B | -36.4% |
| auto-seed-7 | 2,400 | 3.69 B | 2.32 B | -37.1% |
| auto-seed-8 | 2,400 | 4.10 B | **2.56 B** (heaviest) | -37.6% |
| auto-laststand-seed-9 | 2,265 | 3.63 B | 2.34 B | -35.6% |
| auto-laststand-seed-132 | 2,211 | 3.36 B | 2.12 B | -36.8% |
| idle-seed-1 | 2,385 | 3.37 B | 2.11 B | -37.4% |
| idle-day-20800 | 1,517 | 2.20 B | 1.39 B | -36.8% |
| wander-seed-2 | 2,385 | 3.33 B | 2.12 B | -36.3% |
| wander-seed-3 | 2,283 | 3.26 B | 2.05 B | -37.2% |
| knocker-day-20801 | 297 | 0.45 B | 0.31 B | -30.5% |
| knocker-seed-0 | 485 | 0.73 B | 0.49 B | -32.8% |
| knocker-seed-4 | 386 | 0.55 B | 0.38 B | -31.1% |
| knocker-seed-5 | 344 | 0.50 B | 0.34 B | -31.3% |

So in `gno test` the heaviest golden now needs 2.56 billion gas, under the 3 billion block limit with about 15% to spare, and under the client's fallback cap of 2,999,000,000. Still unverified: how close `gno test`'s count is to a real transaction on the live chain, and the gas of autopilot days other than the goldens.

**Gas on a real node (16 Dec).** `gno test` does not charge for loading packages and stored objects, so it reads low. `scripts/tx-gas.sh` builds a txtar for gno's in-memory integration node (real storage, real gas accounting, the day check patched open so any day can be saved) and saves runs from `scripts/tx-gas-runs.txt`: day 20800 and the four heaviest autopilot days of 60 (20790 to 20849, picked by native replay time). One `SubmitRun` of day 20800 cost **2,963,991,535** gas, right at the 3 billion block limit, though its `Replay` costs 2.50 billion in `gno test`. So a long run is saved in two parts (realm spec 4.12, decision 0013): each part cost 1.47 to 1.64 billion, at least 45% below the limit. Keeping the `Game` value between parts stored 116 KB; the engine's compact state text (03 §3.4) brought that to 6.8 KB and cost about 30 million more gas. Run it again with `GNOSRC=/path/to/gno scripts/tx-gas.sh` against the gno version you deploy to; the numbers above come from the local gno source next to gno 1.8.1, so testnet's simulation stays the final word on fees.

## 7.8 Browser checks

The client's JavaScript is tested with `node:test` and no dependencies (`cd client && npm test`, also run by `check.sh`): an autopilot run replayed through the real wasm, forged tapes refused, the tape decoder against the rules' encoder, events over a whole run, keys, the loop's timing, stored settings and bests, the chain code offline, and a whole run drawn through the board, gnomes and effects with every matrix checked finite. `check.sh` also checks the vendored three.js against its SHA256SUMS and that git tracks every vendored file. None of this looks at pixels.

`scripts/browser-smoke.mjs` does look, in a real headless Chrome with WebGL from SwiftShader (no GPU). It needs `playwright-core` and a Chrome binary, which the repo does not ship, so it is not in `check.sh` (usage in the file). It checks that the page loads with WebGL 2 and the rules, the title names today's cave, a practice run moves under the keys and Escape pauses it, and with `--full` that today's run played standing still ends with the client's replay check agreeing; any page error, console error (but the missing favicon) or failed local request fails it. On 14 Dec, with Chrome for Testing 153, it passed: the 3D board, gnomes and HUD draw, and the browser's hash for that run (day 20801, 1,567 ticks, `21f02e50`) matched `rk play`. Under SwiftShader the game clock ran at about two thirds of real time, which says nothing about a real GPU; phones and real GPUs are still unchecked.

Before the demo: frame time and draw calls on a mid laptop against the budgets in [05-client.md](05-client.md#57-budgets), a full run with a ghost, and the save flow against testnet.

## 7.9 The checklist before each commit

`scripts/check.sh` runs, in order, and stops at the first failure:

1. `gofmt -l` is empty and `go vet ./...` passes.
2. The engine source has no `import`, `map[`, `go `, `float`, `chan `, `defer` or package-level `var` (determinism rules 1 to 3).
3. `go test ./...` (small tests, goldens, fuzz seeds).
4. `GOOS=js GOARCH=wasm go test ./engine` (WebAssembly parity).
5. `scripts/sync-gno.sh --check`: the generated `.gno` files match the Go source.
6. `scripts/gno-test.sh` if `gno` is installed (every Gno package, offline); otherwise a line saying it was skipped.

A failing check is fixed, never skipped. A flaky test is a bug; there is no retry.

## 7.10 What checks each expectation

Every behaviour stated in the rules spec (02), the tape format (03), the realm (04) and the client (05), and the test that checks it. Drawn up on 16 Dec by walking each page section by section; a gap found then got a test in the same commit (`engine/spec_gaps_test.go`, the new realm tests and `z4`, `client/test/events.test.mjs` and additions to the loop, tape and chain tests). Most of the new tests were checked by breaking the code they guard and seeing them fail.

| Area | What is checked | Test file |
|---|---|---|
| 2.2 Constants | every number in the tables (constants, scores, tape and snapshot sizes), the safe ranges that could break silently, and the facts derived from them: 10 ticks a square, first fill 1970, last fill 2396, first spawn trembling at 2122, hiding pays 700 | `engine/spec_gaps_test.go` |
| 2.3 The mine | wall ring, 20 pillars, 67 eligible squares, breakables 32–40 and barrels 8–11 varying by seed inside the kit caps, spawns clear, ore about 1 in 5, same seed same mine; zone is `Split(seed,3) % 5` and every zone occurs | `engine/board_test.go`, `engine/spec_gaps_test.go` |
| 2.4, 2.11 State, hash, snapshot | snapshot layout and length 728, out and boots bits, fronts in flight shown as danger, a short buffer left untouched; the counters `burning`, `armed`, `burnAt`, `frontsHi` and `breakNear` equal what they count, every tick | `engine/determinism_test.go`, `engine/spec_gaps_test.go`, `engine/invariants_test.go` |
| Phase 1 Inputs | symbols 0 to 9; anything else is exactly "no input"; no input byte 0 to 255 panics | `engine/spec_gaps_test.go`, `engine/determinism_test.go` |
| Phase 2 Placement | current square with halfway counting ahead; charge limit; dizzy and out gnomes cannot place; one charge per square, a rival's included | `engine/move_test.go`, `engine/spec_gaps_test.go` |
| Phase 3 Movement | step time, blocked squares, two gnomes aiming at one square both blocked, no winner by list order, reversal and its denials, cornering (buffered, held, cancelled, dropped), following into a vacated square, shouldering past (needs both moving, no charge, a blocked partner blocks both), out gnomes never move | `engine/move_test.go`, `engine/spec_gaps_test.go` |
| Phase 4 Slides | a kick needs boots; a kicked charge slides a square in 5 ticks and stops before rock, a gnome or a charge | `engine/move_test.go`, `engine/spec_gaps_test.go` |
| Phase 5 Flames age | a lit square damages for exactly `FlameTicks`; a cracked barrel opens and its kit appears | `engine/damage_test.go`, `engine/charge_test.go` |
| Phase 6 Fuses, fronts, bursts | burst shape, a front runs one square a tick, pillars stop it unlit, crack and ore credit to the first front, only the player scores, chain sets off and credits a rival's charge but never your own, a charge on or sliding into a lit square goes off, floor kit burns, burst order (placed, id), first owner keeps the knock credit, more than `MaxFronts` arms run at once instead of being dropped | `engine/charge_test.go`, `engine/spec_gaps_test.go` |
| Phase 7 Damage | a knock costs one flame and makes dizzy, credited to the first owner; self-knocks pay nothing; the last flame is out; the damage square is the placement square; dizzy is half pace | `engine/damage_test.go` |
| Phase 8 Cave-in | the spiral order, spawns held to 32–35, centre never fills, fill timing, a fill knocks and scrambles (not out from full flames), the last flame and no open floor put out, dizzy loses no second flame, a gnome or charge touching the square snaps back, a front stops at filled rock | `engine/cavein_test.go`, `engine/spec_gaps_test.go` |
| Phase 9 Pickups | satchel, horn and boots up to their caps; kit at the cap is left on the floor; no pickup mid-step | `engine/damage_test.go` |
| Phase 10, 2.10 End and score | end by time, by the player out, by last standing; the shared last stand; the hiding bonus capped low; `Step` after the end does nothing | `engine/damage_test.go` |
| 2.7 Random numbers | xorshift32 known value, zero state replaced, FNV-1a against Go's library, `DaySeed`, `Split`, `Intn` range and spread | `engine/rng_test.go` |
| 2.8 Determinism | source rules (no imports, maps, floats, package `var`); two games give the same hash every tick; `Replay` equals stepping; invariants every tick over hundreds of runs | `engine/source_test.go`, `engine/determinism_test.go`, `engine/invariants_test.go` |
| 2.9 Bots | escape, chains priced, placing only with an escape, rival-crew target, boxed least-bad step, danger map for sliding charges, pending fronts and cave squares, contested squares, corner turns and placing mid-step, following, attack and defensive kicks and no suicidal kick; thinking only on its ticks with the place wish lasting one tick; the fast bot code equals the plain code; the autopilot changes nothing | `engine/bots_test.go`, `engine/spec_gaps_test.go`, `engine/bots_fast_test.go`, `engine/fast2_test.go`, `engine/fast3_test.go` |
| Goldens | 14 pinned runs: score, ticks, end and hash, in Go and (generated) in Gno | `engine/golden_test.go`, `gno/p/redknock/engine/golden_test.gno` |
| 3.1–3.2 Tape grammar and limits | encoder examples and clamping, 500 random round trips, canonical form refused otherwise, exactly 2,400 bytes and `a2400` accepted, one more refused, length checked before symbols, a short destination refused, never a panic on any string | `engine/tape_test.go`, `engine/spec_gaps_test.go`, `engine/fuzz_test.go` |
| 3.3 Checks and codes | codes 1 to 5 stable with the `redknock: ` prefix, too long and too short, decode errors before any replay; the browser's decoder agrees with the rules on thousands of tapes | `engine/tape_test.go`, `engine/spec_gaps_test.go`, `client/test/tape.test.mjs` |
| 3.4, 4.10 Verification and refusals | not a user call, day closed, each bad-tape code, forged score, every malformed submit; each stores nothing, before any write | `gno/r/redknock/redknock_test.gno`, `crossing_test.gno`, filetests `z2`, `z3` |
| 3.5 Hash and parity | every golden and 60 generated runs match tick by tick in the browser build; bad calls to the bridge stay safe | `scripts/wasm-parity.mjs`, `client/test/rules.test.mjs` |
| 3.6 Versions | the realm reports `RulesVersion`; the browser build reports 4; a kept run from other rules is not offered for saving | `redknock_test.gno` (`TestReads`), `scripts/wasm-parity.mjs`, `client/test/pending.test.mjs` |
| 3.7, 4.2 Reads and ghosts | `RunInputs` by rank (out of range gives ""), leaderboard and player JSON, empty days; the client sends only whole numbers and quoted text in its reads | `redknock_test.gno`, `client/test/chain.test.mjs` |
| 4.3 Storage | one entry per player per day, a better run replaces, a worse or off-board run ranks 0 but counts, resends change nothing, at most `TopN`, eviction at most 2 a call and only after the checks, the stored entry is the replay's | `redknock_test.gno`, `board/board_test.go`, `board/fuzz_test.go` |
| 4.4 Days | today and yesterday open, others closed; day number and window | `redknock_test.gno`, `board/days_test.go`, filetest `z3` |
| 4.5 Ordering | score, then ticks, then height, then address; 5,000 random inserts against a plain sort | `board/board_test.go`, `redknock_test.gno` |
| 4.6 Render | every path, unknown paths show today with "not found", unknown addresses and visitor markup never echoed, player page lists kept days newest first, closed and future days | `redknock_test.gno`, `board/render_test.go`, `board/fuzz_test.go` |
| 4.7 Event | one `RunRecorded` with day, player, score and rank; none for a resend | filetest `z4` |
| 3.4 Split checks, 4.12 Two-part save | a split check equals `Replay` for every golden at many split points; the state text round-trips every tick of every golden and stays under 4 KB; a changed tape and a damaged state are refused (codes 6, 7) and leave the check as it was; the two-part save stores what one `SubmitRun` stores, needs the caller's own first part, expires, is capped and survives a node restart | `engine/check_test.go`, `twopart_test.gno`, filetests `z5`, `z6`, `scripts/tx-gas.sh` |
| End to end in Gno | a user saves a run: rank 1, tape stored, on the leaderboard and the page | filetest `z1`, `crossing_test.gno` |
| 5.2 Bridge | layout offsets, replay and refusal codes, `zone` 0–4, `caveSquare` 72 interior squares with the centre kept and −1 past the end, `daySeed` and `version` equal Go's | `client/test/rules.test.mjs`, `client/test/events.test.mjs`, `scripts/wasm-parity.mjs` |
| 5.3 Loop | 50 ms ticks with alpha, the 250 ms cap, hold and play, stop at the run's end, start and stop not counting the gap, a backwards clock adding nothing | `client/test/loop.test.mjs` |
| 5.3 Drawing ahead | the player's gnome drawn along the step the rules will take; wrong guesses eased | `client/test/motion.test.mjs` |
| 5.4 Input | newest held wins, taps latched for one tick, two keys one direction, carried taps and turns, focus loss | `client/test/keys.test.mjs` |
| 5.5 Chain | settings, query format, string results, the `SubmitRun` message, gas fallback and cap, simulation, confirmation polling, pending run kept until confirmed, wallet refusals (missing, refused, no account or address, wrong or missing chain), timeouts, offline refusals before any network | `client/test/chain.test.mjs`, `client/test/pending.test.mjs` |
| 5.6 Events | every event kind seen over whole runs and each agreeing with the snapshots (knock counts, crack kinds, fills in cave order, trembles, pickups, kit left, one end) | `client/test/events.test.mjs`, `client/test/rules.test.mjs` |
| 5.6 Drawing and cost | a whole run drawn with finite matrices, models load with face keys and six bones, model budget, shared materials, shadow casters, pixel-ratio governor | `client/test/render.test.mjs`, `client/test/perf.test.mjs`, `client/test/character.test.mjs` |
| HUD, kit note, settings | kit caps equal the engine's, pickup and "left" notes, no forbidden words, settings and bests round-trip | `client/test/hud.test.mjs`, `client/test/prefs.test.mjs` |
| Local server | serves only `client/` and `assets/` to 127.0.0.1 | `scripts/serve.test.mjs` |

**Coverage (16 Dec, `go test -cover`).** `engine/` 95.4% of statements before this pass, 98.7% after; `board/` 100% before and after. The engine lines still unrun are guards that valid play cannot reach (count clamps in `buildBoard`, a cave index past the last square, a front at the border, a full charge table, a speed above `Sub`) and a few bot branches: the attack kick from a square in no danger (a charge next to the bot always puts its square in danger) and the snapshot's own front overlay, which the danger map already covers. Client code loaded by the tests (`node --test --experimental-test-coverage`): 90.9% of lines before, 91.5% after, with `loop.js` and `chain/gno.js` reads now fully run. `main.js`, `ui/screens.js` and `audio/audio.js` are page glue that only the browser smoke run reaches (7.8).

**Version gate (fixed 16 Dec).** [03 §3.6](03-replay-format.md#36-versions) says the client refuses to submit when the realm's `Version()` differs from its own rules version. Until 16 Dec the page only logged a warning, so a stale page could send a run the realm then refused as forged after the fee was paid. `pendingStatus` now returns `realm-rules` when the realm's rules differ, the save button explains and asks for a reload, and `client/test/pending.test.mjs` checks it.
