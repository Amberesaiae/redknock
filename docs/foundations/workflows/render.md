# Workflow: Render a page

| | |
|---|---|
| Id | `WF-render` |
| Trigger kind | user-action (free query) |
| Trigger | gnoweb calls `Render(path)` through `vm/qrender` when someone opens `gno.land/r/NAMESPACE/redknock:path` |
| Actor | anyone, anonymous |

```mermaid
flowchart TD
    P["Render(path)"] --> S{"path"}
    S -- "''" --> T["today: day, time left, top 10, how to play, client link"]
    S -- "day/n" --> D["that day's list, or 'no runs yet'"]
    S -- "u/addr" --> U["player's best and recent days"]
    S -- "run/d/k" --> R["score, ticks, hash, tape in a code block"]
    S -- "how" --> H["rules in plain words"]
    S -- "anything else" --> N["today, with 'not found' line"]
```

## Rules for every page

- Built only from stored numbers, stored addresses and fixed text: nothing a player typed (**P-security**).
- Bounded: at most `TopN` rows and `KeepDays` day links per page.
- Never panics: a bad number in the path is "not found".
- A tape shown in `run/d/k` is inside a fenced code block, and is only the letters `a` to `j` and digits, which the realm checked when it stored it.

## Why this matters for judging

The page works without our client: a judge on gno.land sees today's mine, a live leaderboard and the rules, which shows a genuine Gno component even before the 3D client loads. Decision [0010](../decisions/0010-render-page.md).

Idempotency: N/A, a read.
