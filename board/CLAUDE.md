# board/ — the realm's bookkeeping, tested in Go

A day's top list, a player's record, the day window, JSON for the client, and the Markdown pages that `Render` returns. No game rules (those are `engine/`), no storage (the realm keeps the avl trees). Decision 0012; contract `docs/foundations/04-realm.md`.

## Hard rules (checked by `board_test.go` through `internal/gnosafe`)

- Same as `engine/`: no imports, maps, floats, goroutines, `defer`, package-level `var`, and none of the names Gno reserves (`cur`, `cross`, `realm`, `address`). This folder is copied to Gno unchanged.
- Pages print only numbers, stored addresses and fixed text. An address from a path is used only if it passes `IsAddressText` and is found in storage. Never print text a player typed.
- Every page is bounded: at most `TopN` rows, at most `KeepDays` day rows.
- `TicksPerSecond` must equal `engine.TPS` (a test checks it).

## Files

`board.go` (types, ordering, `Insert`, `Record`), `days.go` (day number, window, keys), `text.go` (number and JSON string writers, address check), `json.go`, `render.go` (paths and pages).

After a change: `go test ./board`, then `scripts/sync-gno.sh`, then `scripts/check.sh`.
