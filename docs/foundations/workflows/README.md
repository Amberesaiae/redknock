# Workflows

One page per trigger, in the shape of Esaiae's atomic-workflow template (backend-first-principles `templates/atomic-workflow.md`): steps, idempotency, failure and compensation, errors, client calls, operations, and the six views where they matter.

| Id | Page | Trigger | Writes? |
|---|---|---|---|
| WF-submit | [submit-run.md](submit-run.md) | Player presses Save; Adena signs `SubmitRun` | yes |
| WF-dayinfo | [read-day-info.md](read-day-info.md) | Client starts a Daily Mine | no |
| WF-render | [render.md](render.md) | Someone opens the realm page on gno.land | no |
| WF-tick | [client-tick.md](client-tick.md) | Each 50 ms of game time in the browser | no (local only) |
| WF-ship | [build-and-deploy.md](build-and-deploy.md) | A commit, a build, and (with Esaiae's yes) a deploy | chain, only with a yes |

The whole match, from lobby to record:

```mermaid
sequenceDiagram
    autonumber
    actor P as Player
    participant C as Client
    participant W as rules.wasm
    participant N as Gno node
    participant R as Realm
    participant E as Rules (Gno)
    P->>C: open the page, pick Daily Mine
    C->>N: qeval DayInfoJSON(), Version()
    N->>R: read
    R-->>C: day, seed, rules version, endsAt
    C->>W: newRun(seed)
    loop every 50 ms until done
        P->>C: keys
        C->>W: step(symbol)
        W-->>C: running?
        C->>W: snapshot(buffer)
    end
    C-->>P: score, hash, Save button
    P->>C: Save
    C->>N: simulate, then Adena signs SubmitRun(day, tape, claimed)
    N->>R: SubmitRun
    R->>E: Replay(DaySeed(day), tape)
    E-->>R: score, ticks, hash
    R-->>N: rank, RunRecorded (or panic)
    N-->>C: result
    C->>N: qeval LeaderboardJSON(day)
    C-->>P: rank on today's board
```
