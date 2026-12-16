# Workflow: SubmitRun

| | |
|---|---|
| Id | `WF-submit` |
| Trigger kind | user-action (signed transaction) |
| Trigger | `/vm.m_call` to `gno.land/r/NAMESPACE/redknock.SubmitRun(day, tape, claimed)` |
| Entry | `gno/r/redknock/redknock.gno` (planned) |
| Actor | a player's wallet address |
| Lifecycles | [run](../lifecycles/run.md) R3 to R6 (R3a to R3c for the two-part path); [day board](../lifecycles/day-board.md) D2, D5 |

A run longer than `PartTicks` (1,200 ticks) is saved with `StartRun` and `FinishRun` instead: the same checks and the same recording, split across two transactions so each stays well below the block gas limit. See [04 §4.12](../04-realm.md#412-saving-a-long-run-in-two-parts).

```mermaid
flowchart TD
    A["SubmitRun(cur, day, tape, claimed)"] --> B{"cur.Previous().IsUserCall()?"}
    B -- no --> X1["panic: submit from a user account"]
    B -- yes --> C["today = blockTime / 86400"]
    C --> D{"day == today or today − 1?"}
    D -- no --> X2["panic: day closed"]
    D -- yes --> F["res, err = engine.Replay(DaySeed(day, salt), tape)"]
    F --> G{"err?"}
    G -- yes --> X3["panic: tape message (code n)"]
    G -- no --> H{"res.Score == claimed?"}
    H -- no --> X4["panic: forged run, claimed X, replay Y"]
    H -- yes --> EV["evict up to 2 boards older than today − KeepDays + 1"]
    EV --> I{"player already has this exact tape today?"}
    I -- yes --> RET["return existing rank (no write)"]
    I -- no --> J["players[addr]: runs + 1, best"]
    J --> K{"beats the player's own entry and ranks in TopN?"}
    K -- no --> R0["return 0"]
    K -- yes --> L["insert or replace in the day's array; keep order"]
    L --> M["chain.Emit RunRecorded"]
    M --> RK["return rank"]
```

## Steps

| n | does | reads | writes | in transaction | evidence | status |
|---|---|---|---|---|---|---|
| 1 | caller check | `cur` | none | yes | [04 §4.10](../04-realm.md#410-what-the-realm-refuses) | UNVERIFIED |
| 2 | day window | block time | none | yes | [04 §4.4](../04-realm.md#44-days-and-time) | UNVERIFIED |
| 3 | replay | tape | none | yes | [03 §3.4](../03-replay-format.md#34-verification-on-chain) | logic tested as Go; Gno UNVERIFIED |
| 4 | compare claimed | result | none | yes | same | logic tested as Go; Gno UNVERIFIED |
| 5 | eviction | `days` | removes ≤ 2 nodes | yes | [04 §4.3](../04-realm.md#43-state-and-storage) | logic tested as Go; Gno UNVERIFIED |
| 6 | idempotency check | day board | none | yes | below | UNVERIFIED |
| 7 | player record | `players` | one node | yes | [04 §4.3](../04-realm.md#43-state-and-storage) | UNVERIFIED |
| 8 | rank and store | day board | one fixed array | yes | [04 §4.5](../04-realm.md#45-ordering-a-days-list) | UNVERIFIED |
| 9 | event | none | `RunRecorded` | yes (commit is the end of the transaction) | [04 §4.7](../04-realm.md#47-events) | UNVERIFIED |

Steps 1 to 4 write nothing, so every refusal is cheap and leaves no trace (**P-boundary**, **P-atomic**). The replay is the only expensive step and its cost is bounded by `RunTicks` (**P-bounded**).

## Idempotency

| | |
|---|---|
| Key | (player address, day, FNV-1a 32 of the canonical tape) |
| Scope | one player's retries for one day (a wallet that resends after a timeout) |
| Stored with the effect | yes: the entry holds the tape, so the check compares the stored tape directly, no separate key table |
| Crash window | none: the chain commits the whole transaction or none of it |

A retry of a run that did not rank writes the run counter again. That counter is "runs submitted", so counting a retry is honest; it is not used for ranking. (**P-idempotent**)

## Failure and compensation

| failure | caller sees | data left | compensation |
|---|---|---|---|
| Refusal (steps 1 to 4) | transaction failed with the panic text | none | none needed; the client shows the reason |
| Out of gas | transaction failed | none | client raises gas wanted from a fresh simulation and asks once more |
| Node unreachable before signing | client error | tape in `localStorage` | Retry |
| Unknown result (timeout after broadcast) | client "checking…" | maybe recorded | client reads `PlayerJSON` and `LeaderboardJSON` to find out before offering Retry (read the source of truth, never resend blindly) |

## Errors

| code | user sentence | client branch |
|---|---|---|
| tape 1 to 5 | "That run's record is damaged. It can't be saved." | `chain/gno.js` maps the code |
| day closed | "That day has closed. Today's mine is waiting." | same |
| forged run | "That run didn't match the chain's rules. Reload the page and try again." | same; also logs both scores |
| not a user call | server-only; the client never calls through another realm | n/a |

## The six views

| View | What we checked |
|---|---|
| Request | Three arguments, all checked before use: day range, tape grammar and length, claimed compared to a computed value |
| Data | Two trees, bounded; one entry per player per day; tapes only for ranked runs |
| Failure | Every failure is a panic before the first write, or the chain's all-or-nothing commit |
| Attacker | Made-up score: refused by replay. Wrong day: refused. Huge tape: refused at 2,400 bytes before parsing. Bad symbols or non-canonical counts: refused. Flooding: each submit costs the attacker gas, and one player holds at most one entry per day. **Tool-assisted runs** (a perfect tape found offline for the public seed): accepted by design, like any daily puzzle; see [decision 0002](../decisions/0002-public-day-seed.md) |
| Operator | Nothing to run: no server, no job. The event and the Render page show activity |
| Scale | Gas per call is fixed by `RunTicks`; storage by `KeepDays × TopN` tapes plus one small record per player |
