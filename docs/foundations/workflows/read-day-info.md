# Workflow: read day info

| | |
|---|---|
| Id | `WF-dayinfo` |
| Trigger kind | user-action (free query) |
| Trigger | `vm/qeval` of `DayInfoJSON()` and `Version()` |
| Actor | the client, anonymous |
| Lifecycles | none (read only) |

```mermaid
sequenceDiagram
    participant C as Client
    participant N as Gno node
    participant R as Realm
    participant W as rules.wasm
    C->>N: qeval DayInfoJSON()
    N->>R: read (block time of the latest block)
    R-->>C: {"day":d,"seed":s,"rules":1,"endsAt":t}
    C->>N: qeval Version()
    R-->>C: 1
    C->>W: daySeed(d) == s ?
    alt versions or seeds differ
        C-->>C: "A new version is out. Reload to play today's mine."
    else match
        C->>W: newRun(s)
    end
```

## Steps

| n | does | reads | writes |
|---|---|---|---|
| 1 | compute today and the seed | block time | none |
| 2 | client compares its own `daySeed(d)` and `version()` with the realm's | wasm | none |

The client recomputing the seed is a cheap self-test: if the browser's rules and the chain's rules disagree on the seed, they will disagree on the score, so it stops before the player wastes a run.

## Failure

| failure | player sees |
|---|---|
| Node unreachable | "Can't reach the chain. Practice mode still works." Practice uses a seed from the browser and never saves |
| Version mismatch | "A new version is out. Reload." |

Idempotency: N/A, a read. Operations: one query per game start; no polling.
