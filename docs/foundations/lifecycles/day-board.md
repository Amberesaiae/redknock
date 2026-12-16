# Lifecycle: a day board

| | |
|---|---|
| Entity | `*DayBoard` in the realm's `days` avl tree, key = day as 6-digit text |
| Where | `gno/r/redknock/store.gno` (planned) |
| Engine | Gno realm state |
| Clock | block time only (P-one-clock) |

```mermaid
stateDiagram-v2
    [*] --> Open: block time enters day d
    Open --> Open: SubmitRun(d) records or replaces an entry
    Open --> Grace: block time enters day d+1
    Grace --> Grace: SubmitRun(d) still accepted (DayGrace = 1)
    Grace --> Closed: block time enters day d+2
    Closed --> Closed: read only (Render, LeaderboardJSON)
    Closed --> Evicted: a genuine SubmitRun when d < today − KeepDays + 1
    Evicted --> [*]
```

A board does not exist until its first recorded run; "Open" with no runs is just an empty page. The states are a function of the block time, never stored, so there is no clock to drift and no job to run (**P-one-clock**; background jobs are N/A, [00-principles](../00-principles.md#lenses-that-do-not-apply-and-why)).

## States

| state | meaning | evidence | status |
|---|---|---|---|
| Open | `d == Today()` | [04 §4.4](../04-realm.md#44-days-and-time) | UNVERIFIED |
| Grace | `d == Today() − 1` | [04 §4.3](../04-realm.md#43-state-and-storage) `DayGrace` | UNVERIFIED |
| Closed | `d < Today() − 1`, still kept | same | UNVERIFIED |
| Evicted | removed from `days` | eviction rule | UNVERIFIED |

## Transitions

| id | from | to | trigger kind | trigger | guard |
|---|---|---|---|---|---|
| D1 | (none) | Open | time | block time crosses midnight UTC | none |
| D2 | Open, Grace | same | user-action | `SubmitRun(d)` | replay matches; ranks in `TopN`, or beats the player's own entry |
| D3 | Open | Grace | time | next day | none |
| D4 | Grace | Closed | time | day after | none |
| D5 | Closed | Evicted | user-action | any `SubmitRun` whose run replays and matches | at most 2 boards per call, oldest first |

## Effects

| id | writes | events | atomicity |
|---|---|---|---|
| D2 | the board's fixed array of `TopN`; the player's record | `RunRecorded` | one transaction |
| D5 | removes the board node | none | same transaction as the submit that triggers it |

## Operations

| id | idempotency | clock source | failure | compensation |
|---|---|---|---|---|
| D2 | one entry per player per day; same tape again writes nothing | block time | panic rolls back | none needed |
| D5 | removing a missing key is a no-op | block time | n/a | n/a |
