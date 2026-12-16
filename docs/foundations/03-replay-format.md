# 3. The tape: replay format and verification

A run is stored and sent as a **tape**: the player's input symbol for every tick, run-length encoded as text. The tape is the only thing a player gives the realm besides the day and a claimed score. The realm rebuilds everything else by replaying the tape with the rules (**P-authority**).

## 3.1 Grammar

```
tape    = run { run }
run     = symbol [ count ]
symbol  = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j"
count   = digit19 { digit }        ; 2 or more; a count of 1 is written by leaving it out
digit19 = "1" … "9"
digit   = "0" … "9"
```

- `symbol` is `'a' + input`, where input is `dir + 5 × place` ([02-rules-spec.md](02-rules-spec.md#phase-1-inputs)): `a` stand, `b` up, `c` right, `d` down, `e` left, `f` place standing, `g` to `j` place while moving.
- Example: 40 ticks standing, 12 ticks right, place once, 30 ticks left: `a40c12fe30`.
- **Canonical form:** a run is never followed by a run of the same symbol, and a count is never `1` and never has a leading zero. The encoder always writes canonical form; the decoder **refuses** anything else, so one run has exactly one tape and the tape hash is a fair idempotency key (**P-idempotent**).

## 3.2 Limits

| Name | Value | Why |
|---|---|---|
| `MaxTapeBytes` | 2400 | The longest canonical tape for 2,400 ticks: a symbol per tick with no counts. A count only appears for runs of 2 or more, which never makes the tape longer than one byte per tick |
| Total ticks in a tape | 1 to `RunTicks` | A tape must end the run: the sum of counts equals the tick at which the rules report the end |
| Count value | 2 to `RunTicks` | Bounded before parsing digits further, so no integer overflow |

## 3.3 Checks, in order

The realm and the client run the same checks with the same code (`engine.DecodeTape`, then `engine.Replay`). Cheap checks come first so a bad tape costs as little gas as possible (**P-boundary**).

```mermaid
flowchart TD
    A["tape string"] --> L{"length 1..2400?"}
    L -- no --> E1["refuse: ErrTapeLength"]
    L -- yes --> P["decode runs left to right"]
    P --> S{"symbol a..j?"}
    S -- no --> E2["refuse: ErrTapeSymbol"]
    S -- yes --> C{"count canonical<br/>and total ≤ RunTicks?"}
    C -- no --> E3["refuse: ErrTapeCount"]
    C -- yes --> R["replay with the rules"]
    R --> D{"run ended exactly<br/>at the last input?"}
    D -- "ended early" --> E4["refuse: ErrTapeTooLong"]
    D -- "inputs ran out first" --> E5["refuse: ErrTapeTooShort"]
    D -- yes --> OK["Result: score, ticks, end reason, hash"]
```

Every refusal has a typed error with a stable code, so the client can show the player what went wrong and tests can name the exact case.

| Code | Name | Meaning |
|---|---|---|
| 1 | `ErrTapeLength` | Empty, or longer than `MaxTapeBytes` |
| 2 | `ErrTapeSymbol` | A byte outside `a` to `j` where a symbol belongs |
| 3 | `ErrTapeCount` | A count of 0 or 1, a leading zero, a repeated symbol, or a total beyond `RunTicks` |
| 4 | `ErrTapeTooLong` | The run ended before the tape did |
| 5 | `ErrTapeTooShort` | The tape ended before the run did |
| 6 | `ErrTapeChanged` | A split check (3.4) was handed a tape other than the one it began with |
| 7 | `ErrStateDamaged` | A split check's kept state does not load back exactly |

## 3.4 Verification on chain

```mermaid
sequenceDiagram
    autonumber
    participant P as Player (Adena)
    participant R as Realm SubmitRun
    participant E as Rules package (Gno)
    P->>R: SubmitRun(day, tape, claimed)
    R->>R: caller is a direct user call?
    R->>R: day is today or yesterday (block time)?
    R->>E: Replay(DaySeed(day, salt), tape)
    E-->>R: Result or error
    alt error
        R-->>P: panic with the error code (nothing stored)
    else Result.Score != claimed
        R-->>P: panic "forged run: claimed X, replay Y" (nothing stored)
    else match
        R->>R: record if it ranks, update player best
        R-->>P: return rank (0 = not in the top list)
    end
```

### Split checks

A run longer than 1,200 ticks is checked in two transactions (realm spec [4.12](04-realm.md#412-saving-a-long-run-in-two-parts)). The engine's `Check` does this with the same code path as `Replay`: `StartCheck(seed, tape)` decodes the whole tape (so codes 1 to 3 come first), `Advance(tape, upTo)` steps to a tick and keeps the game as compact text (every field written as a zigzag varint, about 2 KB), and `Finish(tape)` steps the rest and applies the end checks (codes 4 and 5). Each call gets the tape again and refuses a different one (code 6); the kept text carries its own hash (code 7). `Replay` and a split check give the same `Result` for every golden at every split point tested.

The comparison with `claimed` exists for the player's sake, not the realm's: the realm already knows the true score. It catches a client that is out of step with the chain's rules (a stale build) and it is the visible "forged run refused" moment in the demo. The stored score is always the replayed one.

## 3.5 The state hash

`Result.Hash` is the FNV-1a 32 hash of the final state ([02-rules-spec.md](02-rules-spec.md#211-the-engines-api)). It is stored with each recorded run and shown in the client, so anyone can replay a stored tape in the browser and check that their hash matches the chain's. It is not a security measure (32 bits is small); it is a quick, shareable fingerprint that the same rules produced the same game.

## 3.6 Versions

```mermaid
flowchart LR
    T["tape"] --> V{"rules version<br/>it was played on"}
    V --> P1["gno.land/p/NAMESPACE/redknock/engine/v0<br/>RulesVersion 1"]
    V -.-> P2["…/engine/v1<br/>RulesVersion 2 (future)"]
```

A Gno package can never be changed after it is deployed, so a new rules version is a new package path (`.../engine/v1`) and a new realm path that imports it (**P-schema**, **P-rollback**). Each stored run records `RulesVersion`. A run is only ever scored by the version it was played on. The client reads `Version()` from the realm and refuses to submit if its own `RulesVersion` differs, telling the player to reload.

## 3.7 Ghosts

A ghost is a stored tape replayed in the browser with the same rules. The client fetches the tape with `RunInputs(day, rank)` and steps it exactly as it steps a live run, drawing the ghost gnome see-through. Because the rules are deterministic, the ghost's bots and mine match what that player saw.
