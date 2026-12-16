# Lifecycle: a run

| | |
|---|---|
| Entity | A run: a seed, a growing tape, and the rules state it produces |
| Where | client `sim/` while playing; realm `days` tree once recorded |
| Engine | rules package (pure), realm state (avl) |
| States named in code | `EndReason` 0 to 3; realm entry present or absent |

```mermaid
stateDiagram-v2
    [*] --> Seeded: day info read (or practice seed)
    Seeded --> Playing: first tick
    Playing --> Playing: tick (input appended)
    Playing --> Ended: time up / player out / last standing
    Ended --> Discarded: player leaves without saving
    Ended --> Submitted: player presses Save, Adena approves
    Submitted --> Refused: bad tape, day closed, forged score
    Submitted --> Recorded: replay matches and ranks
    Submitted --> Verified: replay matches, does not rank
    Recorded --> Evicted: day older than KeepDays
    Refused --> Ended: player may retry (fix stale client)
    Discarded --> [*]
    Verified --> [*]
    Evicted --> [*]
```

## States

| state | meaning | evidence | status |
|---|---|---|---|
| Seeded | `engine.New(seed)` built; no ticks yet | [02 §2.3](../02-rules-spec.md#23-the-mine) | UNVERIFIED |
| Playing | `Done()` false; one symbol per tick on the tape | [05 §5.3](../05-client.md#53-the-loop) | UNVERIFIED |
| Ended | `Done()` true; score, ticks, hash final; tape complete | [02 phase 10](../02-rules-spec.md#phase-10-score-and-end) | UNVERIFIED |
| Waiting | a signed `StartRun` checked the first PartTicks ticks; the realm keeps the state until `FinishRun`, `CancelRun`, a newer `StartRun` or the day closing | [04 §4.12](../04-realm.md#412-saving-a-long-run-in-two-parts) | UNVERIFIED |
| Submitted | a signed `SubmitRun` or `FinishRun` is in a block | [04 §4.8](../04-realm.md#48-wallet-and-session-keys) | UNVERIFIED |
| Refused | the transaction panicked; nothing stored | [04 §4.10](../04-realm.md#410-what-the-realm-refuses) | UNVERIFIED |
| Verified | replay matched; not in the day's top `TopN`; player's run count updated | [workflows/submit-run.md](../workflows/submit-run.md) | UNVERIFIED |
| Recorded | an entry in the day's board, with its tape | [04 §4.3](../04-realm.md#43-state-and-storage) | UNVERIFIED |
| Evicted | its day's board removed | [04 §4.3](../04-realm.md#43-state-and-storage) | UNVERIFIED |

## Transitions

| id | from | to | trigger kind | trigger | guard | workflow |
|---|---|---|---|---|---|---|
| R1 | Seeded | Playing | user-action | first frame of the loop | none | [client tick](../workflows/client-tick.md) |
| R2 | Playing | Ended | time / rules | end checks in phase 10 | as spec | client tick |
| R3a | Ended | Waiting | user-action | Save + first wallet approval (`StartRun`), run longer than PartTicks | client `Version()` equals realm's | [04 §4.12](../04-realm.md#412-saving-a-long-run-in-two-parts) |
| R3b | Waiting | Submitted | user-action | second wallet approval (`FinishRun`) | the waiting run's day is still open | 04 §4.12 |
| R3c | Waiting | (gone) | user-action / transaction | `CancelRun`, a newer `StartRun`, or the day closing (`expireWaiting`) | none | 04 §4.12 |
| R3 | Ended | Submitted | user-action | Save + wallet approval (`SubmitRun`, run of PartTicks or fewer) | client `Version()` equals realm's | [submit-run](../workflows/submit-run.md) |
| R4 | Submitted | Refused | transaction | `SubmitRun` panics | any refusal in 04 §4.10 | submit-run |
| R5 | Submitted | Recorded / Verified | transaction | `SubmitRun` returns | replay score = claimed | submit-run |
| R6 | Recorded | Evicted | transaction | any later `SubmitRun` that replays and matches | day < today − `KeepDays` + 1 | submit-run step 5 |

## Effects

| id | state writes | events | payments | external calls | atomicity |
|---|---|---|---|---|---|
| R3 to R5 | `days`, `players` | `RunRecorded` on R5 Recorded | gas and storage deposit, paid by the player's account (N/A as a feature: Redknock moves no money) | none | one transaction; a panic rolls back all |
| R6 | removes a board | none | deposit return, recipient **unverified** | none | inside the same transaction as the triggering submit |

## Boundary

| id | authn | ownership | request | response | dates | error code | user sentence |
|---|---|---|---|---|---|---|---|
| R3 | wallet signature; direct user call only | the run belongs to the signer, `cur.Previous().Address()` | `day int, tape string, claimed int` | rank int | day number from block time, UTC | tape codes 1 to 5; day closed; forged | "That run didn't match today's rules. Reload and try again." / "That day has closed." |

## Operations

| id | idempotency key and scope | same transaction as the effect | clock source | failure | compensation |
|---|---|---|---|---|---|
| R3 | (player, day, tape hash); a resubmit returns the same rank and writes nothing | yes | block time | wallet rejects, node unreachable: tape kept in `localStorage` | retry Save |

## Not proved

- Whether the realm should store a run that does not rank. Decided: no tape, only the player's counters (P-bounded).
