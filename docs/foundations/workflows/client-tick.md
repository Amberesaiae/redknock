# Workflow: one client tick

| | |
|---|---|
| Id | `WF-tick` |
| Trigger kind | time (game clock) |
| Trigger | the loop's accumulator holds at least 50 ms |
| Entry | `client/src/loop/loop.js` (planned) |
| Lifecycles | [run](../lifecycles/run.md) R1, R2; [gnome](../lifecycles/gnome.md); [charge](../lifecycles/charge.md) |

```mermaid
sequenceDiagram
    participant K as keys.js
    participant L as loop.js
    participant W as rules.wasm
    participant T as tape.js
    participant D as render/*
    L->>K: symbolForTick()
    K-->>L: 0..9 (place latch cleared)
    L->>W: step(symbol)
    W-->>L: running
    L->>T: push(symbol)
    L->>W: snapshot(buffer)
    L->>D: prev = cur, then cur = buffer copy
    Note over D: each frame: draw lerp(prev, cur, alpha)
    alt step returned false
        L->>W: score(), hash(), endReason()
        L-->>L: show results, stop ticking
    end
```

## Steps

| n | does | crosses into WebAssembly |
|---|---|---|
| 1 | read keys into a symbol | no |
| 2 | step the rules | yes (1) |
| 3 | append to the tape | no |
| 4 | snapshot into the shared buffer | yes (2) |
| 5 | swap snapshots for interpolation | no |

Two crossings a tick, by design ([05 §5.2](../05-client.md#52-the-webassembly-bridge)).

## Failure

| failure | effect |
|---|---|
| Tab hidden | the loop pauses; no ticks, no tape entries |
| Frame took over 250 ms | at most 5 ticks run that frame; the game slows instead of skipping |
| wasm failed to load | "Your browser couldn't start the game." No fallback rules in JavaScript, because a second copy of the rules could disagree |

Idempotency: N/A, local. The tape is the record; the loop never writes the tape twice for one tick.
