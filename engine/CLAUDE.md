# engine/ — the rules of Redknock

This package is the single source of truth for every rule. The same code runs in Go, in the browser (WebAssembly) and on chain (copied to Gno by `scripts/sync-gno.sh`). If two builds disagree, the game is broken.

**The contract is [../docs/foundations/02-rules-spec.md](../docs/foundations/02-rules-spec.md).** Read it before changing anything here.

## Hard rules (checked by `source_test.go`)

- No imports. No maps, floats, goroutines, channels, `select`, `defer`, `unsafe`, reflection, or package-level `var`.
- All state in fixed-size arrays. Every loop bounded by a constant.
- Ties break by fixed order: gnome index, charge placed tick, owner, id, then up, right, down, left.

## When you change a rule

Change the spec, the code, the tests and (if any score moves) the goldens and `RulesVersion` **in one commit**. A golden that changes is either a bug or a new rules version. Never "fix" a golden to make a test pass without knowing why it moved.

## Files

One file per phase or system: `game.go` (state, `Step`, end), `board.go` (mine, geometry), `move.go` (place, move, slide), `charge.go` (bursts, flames), `damage.go` (knocks, pickups), `cavein.go`, `bots.go` (bots and `Autopilot`), `score.go`, `tape.go` (tape and `Replay`), `check.go` (a replay split across calls, for the two-part save), `state.go` (the game as compact text, for `check.go`), `hash.go` (hash and `Snapshot`), `rng.go`.

Tests sit beside the code and name the spec section they prove. Run `go test ./engine`; fuzz with `go test ./engine -run '^$' -fuzz FuzzReplay -fuzztime 30s`.
