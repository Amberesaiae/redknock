# 4. The realm

The realm `gno.land/r/NAMESPACE/redknock` is the judge and the record. It hands out the day, replays submitted tapes with the rules package, refuses anything that does not replay to the claimed score, keeps a bounded leaderboard and renders it as a page on gno.land. It holds no rules of its own (**P-core**).

Gno facts on this page come from docs.gno.land (read 13 Dec 2026) unless marked **unverified**. On 14 Dec the realm and its packages passed `gno test` with gno 1.8.1 (`scripts/gno-test.sh`); what that settled is in [07 §7.7](07-testing.md#77-what-only-gno-can-confirm).

## 4.1 Files

```
gno/r/redknock/
  gnomod.toml              module = "gno.land/r/NAMESPACE/redknock", gno = "0.9"
  redknock.gno             exported API: SubmitRun, StartRun, FinishRun, CancelRun, PartTicks, PendingJSON,
                           Version, Today, DayInfoJSON, LeaderboardJSON, PlayerJSON, RunInputs
  store.gno                the avl trees (days, players, waiting runs and their expiry) and every read and write to them
  render.gno               Render(path); the link base and client address
  redknock_test.gno        unit tests through submit (also run as Go by scripts/realm-go.sh)
  twopart_test.gno         unit tests through start and finish: the two-part save (4.12)
  crossing_test.gno        the real crossing call as a user (Gno only)
  filetests/
    z1_submit_filetest.gno     a good run is recorded and shown
    z2_notuser_filetest.gno    another realm is refused
    z3_dayclosed_filetest.gno  a closed day is refused
    z4_event_filetest.gno      one RunRecorded event per saved run, none for a repeat
    z5_twopart_filetest.gno    a long run saved in two crossing calls, StartRun then FinishRun
    z6_nofirstpart_filetest.gno  FinishRun with no first part waiting is refused
gno/p/redknock/board/      ordering, insertion, the day window, JSON and the pages,
                           generated from board/ (decision 0012)
```

`gnomod.toml` is written by `gno mod init` with `module` and `gno = "0.9"` ([docs](https://docs.gno.land/resources/configuring-gno-projects)). Whether to set `private = true` is decision [0007](decisions/0007-namespace-and-paths.md).

## 4.2 API

| Function | Kind | Returns | Notes |
|---|---|---|---|
| `SubmitRun(cur realm, day int, tape string, claimed int) int` | crossing, needs a signed transaction | rank in the day's list (1 = top), or 0 if it did not place | Saves a run of up to `PartTicks` ticks in one call. [workflows/submit-run.md](workflows/submit-run.md) |
| `StartRun(cur realm, day int, tape string, claimed int) int` | crossing | -1 when the first part is checked and waiting; a rank (or 0) if the tape is `PartTicks` ticks or fewer and was recorded at once | First of two calls for a long run (4.12) |
| `FinishRun(cur realm) int` | crossing | rank, or 0 | Second call: replays the rest of the caller's waiting run and records it (4.12) |
| `CancelRun(cur realm) bool` | crossing | whether a waiting run was cleared | |
| `PartTicks() int` | read | 1200 | Runs longer than this are saved in two parts |
| `PendingJSON(addr string) string` | read | `{"day":20800,"claimed":2295,"upTo":1200,"ticks":2400,"height":42,"tape":"…"}`, or `{}` | Lets the client match and resume a waiting run |
| `Version() int` | read | `engine.RulesVersion` | The client compares this with its own build |
| `Today() int` | read | day number from block time | See 4.4 |
| `DayInfoJSON() string` | read | `{"day":20800,"seed":123,"rules":1,"endsAt":1797206400}` | [workflows/read-day-info.md](workflows/read-day-info.md) |
| `LeaderboardJSON(day int) string` | read | `[{"rank":1,"player":"g1…","score":4210,"ticks":2400,"hash":123}, …]` | |
| `PlayerJSON(addr string) string` | read | `{"best":4210,"bestDay":20800,"runs":7}` | |
| `RunInputs(day, rank int) string` | read | the stored tape, or `""` | For ghost replays |
| `Render(path string) string` | read | Markdown | [workflows/render.md](workflows/render.md) |

Crossing functions take `cur realm` as the first parameter; a user's transaction calls them across the realm boundary, and `cur.Previous()` is the caller ([interrealm spec v2](https://docs.gno.land/resources/gno-interrealm-v2)). Read functions are plain functions, called for free with `vm/qeval` (**unverified** that every one is reachable by `qeval`; the plan is to test it on testnet).

## 4.3 State and storage

```mermaid
flowchart TB
    subgraph realm["realm gno.land/r/NAMESPACE/redknock (persisted top-level vars)"]
        days["days: avl.Tree<br/>key = day as 6-digit text<br/>value = *DayBoard"]
        players["players: avl.Tree<br/>key = address<br/>value = *Player"]
    end
    days --> DB["DayBoard<br/>day int<br/>n int<br/>runs [TopN]Entry"]
    DB --> EN["Entry<br/>player address, score, ticks,<br/>hash uint32, rules int,<br/>height int64, tape string"]
    players --> PL["Player<br/>best, bestDay, runs,<br/>lastDay int"]
```

| Name | Value | Reason | Safe range |
|---|---|---|---|
| `TopN` | 10 | Runs kept per day, each with its tape for ghosts | 5 to 20 |
| `KeepDays` | 7 | Days of boards kept; older ones are removed on the next write | 2 to 14 |
| `DayGrace` | 1 | A run may be submitted for today or the day before, for runs finished near midnight UTC | 0 to 1 |
| `MaxWaiting` | 256 | Runs waiting for their second part at once, one per player; expired ones are cleared first (4.12) | 64 to 1,024 |
| `DaySalt` | `"redknock/v1"` | Public text mixed into the day seed | fixed per realm |

**Why avl trees.** Effective Gno advises `avl.Tree` for data that grows (players) and for anything over a few hundred entries that is updated in place, because a `map` is stored as one object and re-saved whole on every write ([Effective Gno](https://docs.gno.land/resources/effective-gno)). Days are small but evicted in key order, which an avl tree gives for free. A day's runs are a fixed array of `TopN`, so writing one board re-saves a bounded object.

**Bounds** (**P-bounded**). The realm holds at most `KeepDays × TopN = 70` tapes of at most 2,400 bytes, so tapes take at most about 168 KB at any time. Players grow by one small record per new address, O(log n) per write. One player has at most one entry per day: a better run replaces their own entry, never adds a second.

**Eviction.** Once a run has replayed and matched, and before it is stored, boards older than `today − KeepDays + 1` are removed, oldest first, at most 2 per call (`board.MaxEvict`, so one call's gas stays bounded even after a quiet week). Eviction comes after the checks so that every refusal writes nothing.

## 4.4 Days and time

The day is `blockTime.Unix() / 86400`, from `time.Now()` inside the transaction, which in Gno is the block time, in UTC (**P-one-clock**). The browser clock never decides the day: the client asks the realm. `endsAt` in `DayInfoJSON` is `(day + 1) × 86400`, so the client can show a countdown.

## 4.5 Ordering a day's list

Score high to low, then fewer ticks (a faster finish), then earlier block height, then address text. Every tie breaks, so the order is the same for every node and every reader.

## 4.6 Leaderboard and Render

```mermaid
flowchart LR
    U["judge or player<br/>on gno.land"] -->|"vm/qrender"| RN["Render(path)"]
    C["client"] -->|"vm/qeval"| LJ["LeaderboardJSON(day)"]
    C -->|"vm/qeval"| RI["RunInputs(day, rank)"]
    RN --> days[(days)]
    LJ --> days
    RI --> days
    RN --> players[(players)]
    RI --> G["ghost replay<br/>in the browser"]
```

Render pages ([workflows/render.md](workflows/render.md)):

| Path | Page |
|---|---|
| `""` | Today: the day number, time left, the top 10, how to play, link to the client |
| `day/<n>` | One day's top list |
| `u/<address>` | One player's best and recent days |
| `run/<day>/<rank>` | One run: score, ticks, hash and its tape for copying |
| `how` | Rules summary in plain words |

Render prints only numbers and addresses that the realm itself stored, and fixed text. No text a player typed ever reaches a page, so there is nothing to escape (**P-security**). A path that does not parse shows the today page with a short "not found" line, never a panic.

## 4.7 Events

On a recorded run the realm emits one event with a stable name (**P-observe**):

```
chain.Emit("RunRecorded", "day", "20800", "player", "g1…", "score", "4210", "rank", "1")
```

The `chain` package and `Emit` signature come from Muse's research for Gno v1.8; the realm compiles and its tests pass against them in gno 1.8.1 (14 Dec).

## 4.8 Wallet and session keys

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as Adena (extension)
    participant N as Gno node
    participant R as Realm
    C->>A: request account (once)
    A-->>C: address, chain id
    Note over C: play, tape recorded locally
    C->>N: simulate SubmitRun (estimate gas)
    N-->>C: gas used
    C->>A: DoContract /vm.m_call SubmitRun(day, tape, claimed), gasWanted from simulation
    A->>A: player approves once
    A->>N: signed transaction
    N->>R: SubmitRun(cross, ...)
    R-->>N: rank, or panic
    N-->>A: result
    A-->>C: result shown on the results screen
```

- One approval per saved run (two for a run longer than `PartTicks`, see 4.12), never one per move ([../build-plan.md](../build-plan.md)). Practice runs need no wallet at all.
- **Session keys are not used.** No wallet grants them today (**unverified**, from Muse's research), and the judge path must not depend on them. Decision [0008](decisions/0008-adena-one-approval.md).
- Adena's `DoContract` with a `/vm.m_call` message and gas fields set from simulation is from Muse's research and is **unverified** until the client is tried against testnet.

## 4.9 Gas and storage deposit

These numbers decide whether the design holds. Replay gas was measured in `gno test` on 14 Dec; the rest are **unverified** until a testnet run. All are listed in [07-testing.md](07-testing.md#77-what-only-gno-can-confirm).

| Fact (from Muse's `docs/deep-gno.md`) | What it means for us | If it is wrong |
|---|---|---|
| Gas is paid on gas wanted, with a floor of 1 ugnot per 1,000 gas | The client sets gas wanted from a simulation plus a margin, so players do not overpay much | Adjust the margin |
| A replay of 2,400 ticks with bots is affordable (gnosnake capped its replay at 1,200 ticks) | Measured 16 Dec on a real in-memory gno.land node (`scripts/tx-gas.sh`): a full run's `SubmitRun` costs 2.96 billion gas, right at the 3 billion block limit, so a long run is saved in two parts of 1.47 to 1.64 billion each (4.12, decision [0013](decisions/0013-two-part-save.md)). `gno test` alone reads lower (2.56 billion for the heaviest golden replay), because it does not charge for loading packages and objects from storage | Fewer ticks per part (three parts), then the rules levers: bots think less often, `TPS` 10, a shorter run. Each rules lever is a new rules version |
| Storage deposit is 100 ugnot per byte (1 GNOT per 10 KB), paid by the transaction that grows state | A first run in a day's top list costs up to about 0.25 GNOT of deposit for its tape | Lower `TopN`, or store ghost tapes only for the top 3 |
| Package source is never refunded, and all `.gno`, `.toml` and `.md` files in the folder are uploaded | Keep realm and package folders lean; no large docs beside the code | |
| Who gets the deposit back when a board is evicted | Unknown | Does not change correctness |

## 4.10 What the realm refuses

| Case | How | Error |
|---|---|---|
| Not a direct user call | `cur.Previous().IsUserCall()` is false | panic `"redknock: submit from a user account"` |
| Day not today or yesterday | compare with `Today()` | panic `"redknock: day closed"` |
| Bad tape | `engine.Replay` error | panic with the engine's message and its code, for example `"redknock: tape has a byte that is not a symbol (code 2)"` ([03](03-replay-format.md#33-checks-in-order)) |
| Score does not replay | `Result.Score != claimed` | panic `"redknock: forged run: claimed X, replay Y"` |
| `FinishRun` with no first part waiting | no waiting run for the caller | panic `"redknock: no run to finish"` |
| `StartRun` when `MaxWaiting` runs already wait | after clearing expired ones | panic `"redknock: too many runs waiting, try again soon"` |
| A waiting run's tape or kept state does not match | `engine.Check` errors 6 and 7 ([03 §3.3](03-replay-format.md#33-checks-in-order)); cannot happen from outside, since only the realm writes them | panic with the engine's message and code |

A panic rolls back the whole transaction, so a refused run stores nothing (**P-atomic**). All four checks also come before the first write in the code, so a refusal is cheap.

## 4.11 How the realm is checked before Gno is installed

`scripts/realm-go.sh` copies the realm's `.gno` files (not the file tests or `crossing_test.gno`) to a scratch folder as Go, points the Gno imports at `board/`, `engine/` and the stand-ins in `internal/gnoshim/`, and runs `go vet` and the unit tests. `scripts/check.sh` runs it on every commit. It proves the realm's logic and that it compiles as Go; it does not prove Gno's own rules, crossing, storage or gas, which stay in [07 §7.7](07-testing.md#77-what-only-gno-can-confirm).

## 4.12 Saving a long run in two parts

A full run costs about 3 billion gas to check in one transaction on a real node, the whole block limit, so a run longer than `PartTicks` (1,200 ticks) is checked in two transactions, each about half that (decision [0013](decisions/0013-two-part-save.md)). Rules, scores and the stored entry are exactly what one `SubmitRun` gives: the engine's `Check` steps the same game through the same inputs as `Replay`, and the tests compare the two for every golden at many split points.

```mermaid
sequenceDiagram
    autonumber
    participant P as Player (Adena)
    participant R as Realm
    participant E as Rules package (Gno)
    P->>R: StartRun(day, tape, claimed)  [approval 1 of 2]
    R->>R: user call? day open?
    R->>E: StartCheck(DaySeed(day), tape): whole tape decoded
    R->>E: Advance(tape, 1200)
    E-->>R: state after 1,200 ticks, as ~2 KB of text inside the Check
    R->>R: clear expired waiting runs; cap MaxWaiting; keep {day, tape, claimed, height, check} for the caller
    R-->>P: -1 (waiting)
    P->>R: FinishRun()  [approval 2 of 2]
    R->>R: user call? caller has a waiting run? its day still open?
    R->>E: Finish(tape) from the kept state
    E-->>R: Result, or the replay error
    R->>R: claimed == Result.Score? record exactly as SubmitRun; clear the waiting run
    R-->>P: rank (0 = not in the top list)
```

How each risk is handled:

| Risk | Handling | Test |
|---|---|---|
| Part two without a valid part one | `FinishRun` takes no arguments: it can only finish the caller's own waiting run, which only `StartRun` writes after its replay succeeded | `TestFinishNeedsAFirstPart`, z6 |
| Someone else finishes or cancels my run | Waiting runs are keyed by the caller's address | `TestFinishNeedsAFirstPart` |
| The state is changed between parts | The state lives in an `engine.Check` with unexported fields, written only by the engine; it carries a hash of the tape and of the state text, both checked on every call | engine `TestCheckRefusesChangedTape`, `TestDamagedStateIsRefused` |
| The kept state is not the game that was played | The text holds every field, caches included; loading it gives back the identical `Game` | engine `TestStateRoundTripsEveryTick` (every tick of every golden) |
| A forged score is caught only at the end | `FinishRun` compares with the claim before any write; the waiting run stays until it expires or is replaced | `TestForgedScoreIsRefusedAtTheFinish` |
| Unfinished runs pile up | One per player (a new `StartRun` replaces it); a run expires when its day closes; each write clears up to `board.MaxEvict` expired runs, oldest day first, from a second tree keyed by day; at `MaxWaiting` a new player's `StartRun` is refused | `TestNewStartReplacesTheOldOne`, `TestWaitingRunsExpireWithTheirDay`, `TestWaitingListIsBounded` |
| The node restarts between parts | The state is ordinary realm storage | `scripts/tx-gas.sh` restarts the node between the parts of its first run |
| A resent transaction | `StartRun` of a run already recorded returns its rank and keeps nothing; `FinishRun` with nothing waiting is refused, and the client then reads the board | `TestNewStartReplacesTheOldOne` |
| A short run sent to `StartRun` | Checked and recorded at once, as `SubmitRun` | `TestShortRunSavesInOnePart` |

Measured on a real in-memory gno.land node (16 Dec, `scripts/tx-gas.sh`, the four heaviest autopilot days of 60 plus day 20800):

| Day | Ticks | `StartRun` gas | `FinishRun` gas | One `SubmitRun` |
|---|---|---|---|---|
| 20800 | 2400 | 1,622,073,845 | 1,468,276,983 | 2,963,991,535 |
| 20848 | 2366 | 1,640,002,419 | 1,520,781,813 | |
| 20831 | 2400 | 1,531,687,019 | 1,592,175,016 | |
| 20847 | 2400 | 1,538,001,222 | 1,573,102,711 | |
| 20819 | 2400 | 1,548,461,759 | 1,534,227,432 | |

Every part is at most 1.64 billion, 45% below the 3 billion block limit. A waiting run adds about 6.8 KB of storage (deposit), most of it given back when `FinishRun` clears it. These numbers come from the gno source used for local tests; confirm them on testnet with the client's simulation before relying on them for mainnet fees.

