# 4. The realm

The realm `gno.land/r/NAMESPACE/redknock` is the judge and the record. It hands out the day, replays submitted tapes with the rules package, refuses anything that does not replay to the claimed score, keeps a bounded leaderboard and renders it as a page on gno.land. It holds no rules of its own (**P-core**).

Gno facts on this page come from docs.gno.land (read 13 Dec 2026) unless marked **unverified**. On 14 Dec the realm and its packages passed `gno test` with gno 1.8.1 (`scripts/gno-test.sh`); what that settled is in [07 §7.7](07-testing.md#77-what-only-gno-can-confirm).

## 4.1 Files

```
gno/r/redknock/
  gnomod.toml              module = "gno.land/r/NAMESPACE/redknock", gno = "0.9"
  redknock.gno             exported API: SubmitRun, Version, Today, DayInfoJSON, LeaderboardJSON, PlayerJSON, RunInputs
  store.gno                the two avl trees and every read and write to them
  render.gno               Render(path); the link base and client address
  redknock_test.gno        unit tests through submit (also run as Go by scripts/realm-go.sh)
  crossing_test.gno        the real crossing call as a user (Gno only)
  filetests/
    z1_submit_filetest.gno     a good run is recorded and shown
    z2_notuser_filetest.gno    another realm is refused
    z3_dayclosed_filetest.gno  a closed day is refused
gno/p/redknock/board/      ordering, insertion, the day window, JSON and the pages,
                           generated from board/ (decision 0012)
```

`gnomod.toml` is written by `gno mod init` with `module` and `gno = "0.9"` ([docs](https://docs.gno.land/resources/configuring-gno-projects)). Whether to set `private = true` is decision [0007](decisions/0007-namespace-and-paths.md).

## 4.2 API

| Function | Kind | Returns | Notes |
|---|---|---|---|
| `SubmitRun(cur realm, day int, tape string, claimed int) int` | crossing, needs a signed transaction | rank in the day's list (1 = top), or 0 if it did not place | The only function that writes. [workflows/submit-run.md](workflows/submit-run.md) |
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

- One approval per saved run, never one per move ([../build-plan.md](../build-plan.md)). Practice runs need no wallet at all.
- **Session keys are not used.** No wallet grants them today (**unverified**, from Muse's research), and the judge path must not depend on them. Decision [0008](decisions/0008-adena-one-approval.md).
- Adena's `DoContract` with a `/vm.m_call` message and gas fields set from simulation is from Muse's research and is **unverified** until the client is tried against testnet.

## 4.9 Gas and storage deposit

These numbers decide whether the design holds. Replay gas was measured in `gno test` on 14 Dec; the rest are **unverified** until a testnet run. All are listed in [07-testing.md](07-testing.md#77-what-only-gno-can-confirm).

| Fact (from Muse's `docs/deep-gno.md`) | What it means for us | If it is wrong |
|---|---|---|
| Gas is paid on gas wanted, with a floor of 1 ugnot per 1,000 gas | The client sets gas wanted from a simulation plus a margin, so players do not overpay much | Adjust the margin |
| A replay of 2,400 ticks with bots is affordable (gnosnake capped its replay at 1,200 ticks) | Measured 14 Dec: a full run's `SubmitRun` costs 2.1 to 2.4 billion gas, under the default 3 billion gas block limit but most of a block, about 2.5 GNOT in fees at the floor price | Levers in order: bots think every 6 ticks; `TPS` 10 (1,200 ticks for 2 minutes); shorter run (90 s). Each is a rules version change made before the first deploy |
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

A panic rolls back the whole transaction, so a refused run stores nothing (**P-atomic**). All four checks also come before the first write in the code, so a refusal is cheap.

## 4.11 How the realm is checked before Gno is installed

`scripts/realm-go.sh` copies the realm's `.gno` files (not the file tests or `crossing_test.gno`) to a scratch folder as Go, points the Gno imports at `board/`, `engine/` and the stand-ins in `internal/gnoshim/`, and runs `go vet` and the unit tests. `scripts/check.sh` runs it on every commit. It proves the realm's logic and that it compiles as Go; it does not prove Gno's own rules, crossing, storage or gas, which stay in [07 §7.7](07-testing.md#77-what-only-gno-can-confirm).
