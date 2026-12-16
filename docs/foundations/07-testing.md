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
- **Invariants every tick** (`engine/invariants_test.go`): after every tick of hundreds of runs (random walks, raw bytes, the autopilot, standing still, edge seeds), the whole state is checked: walls and pillars never change and squares only move forward (breakable, cracking, floor, filled); a square is lit only where a burst can reach and has an owner exactly while lit; kit only on floor or inside a barrel; no two gnomes and no two charges share a square, and neither stands in rock; positions sit on centres or move along one axis by at most `Speed`; counts stay in range and never fall; live charges never exceed the owner's limit; `caveIdx` equals the filled squares and the fill schedule; the end reason matches the state; `Game.burning` and `Game.armed` equal the lit squares and live charges they count. A soak of 4,000 runs found nothing on 14 Dec.
- **Fast bots match plain bots** (`engine/bots_fast_test.go`): the bot code is written to cost little gas in Gno (7.7). The plain versions it replaced are kept in the test, and on thousands of states from real games and crowded random boards (up to twenty charges, every fuse, flames, late cave-in) the danger map, the path searches, `walkable`, `inLineWithRival` and `neighbour` give exactly the same answers. Breaking either speed-up on purpose makes it fail.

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

Also: malformed submits (negative, far past and far future days, negative and huge claims, overlong, upper-case, non-ASCII and zero-byte tapes, leading-zero and overflowing counts) are each refused and store nothing; a refusal after good runs leaves storage byte for byte the same; a board filled by 15 players keeps the best 10 in order, one each; and Render never echoes markup from the path.

They are written as `_test.gno` files and file tests (`gno/r/redknock/`). `scripts/gno-test.sh` runs `gno test` on every package offline: it copies the examples that ship with the installed gno into a throwaway workspace, puts ours beside them and tests ours there (plain `gno test ./gno/...` asks a live chain for `avl` and our own packages). On 14 Dec, with gno 1.8.1, every realm test and file tests z1 to z3 passed in Gno. `scripts/realm-go.sh` also runs `redknock_test.gno` as Go against stand-ins in `internal/gnoshim/` (realm spec 4.11), so the logic is checked where gno is not installed. The board logic under them has its own Go tests in `board/`, including 5,000 random inserts checked against a plain sort.

## 7.7 What only Gno can confirm

On 14 Dec gno 1.8.1 was installed and `scripts/gno-test.sh` run. The left column is what was believed; the right says what settled it.

| Fact | Settled by | Result |
|---|---|---|
| The engine's Go subset compiles as Gno unchanged (no imports, no maps, no floats) | `gno test` of the generated package | **Confirmed** 14 Dec |
| `uint32` and `uint64` arithmetic wraps like Go's | Gno parity of the hash on all goldens | **Confirmed**: all 14 goldens give Go's score, ticks, end and hash |
| `int` is 64-bit in Gno | Parity; our values stay under 2^31 anyway | Consistent with parity |
| A full 2,400-tick replay with bots fits in a transaction's gas | Gas of `Replay` and `submit` in `gno test` | **Fits Gno's default block, unverified on a live testnet**: see below |
| `time.Now()` is the block time | Realm test of `Today()` | Realm compiles and its day tests pass; block time itself needs a testnet |
| `cur.Previous().IsUserCall()` exists with this name, and is true for a test user set with `testing.SetRealm(testing.NewUserRealm(...))` | `crossing_test.gno` and filetest z1 | **Confirmed** |
| `runtime.ChainHeight()` from `chain/runtime` | Realm compiles | **Confirmed** |
| File tests may declare `main(cur realm)` and call `fn(cross(cur), ...)`; a panic text matches `// Error:` exactly | Filetests z1 to z3 | **Confirmed** |
| A `*board.Day` created by the realm and changed through `board`'s methods is saved | Filetest z1 reads the stored tape back; testnet smoke run across two transactions | Confirmed within one test; across transactions needs a testnet |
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
