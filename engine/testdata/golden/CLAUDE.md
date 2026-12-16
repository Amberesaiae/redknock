# engine/testdata/golden/ — pinned replays

Each `.txt` file is one run: `seed`, `tape`, and the expected `score`, `ticks`, `end` and `hash`. `TestGoldenReplays` replays every file and must match exactly. The set must cover all three endings (time, player out, last stand).

- Written by `go run ./cmd/rk golden`; checked without writing by `go run ./cmd/rk golden -check`.
- Do not edit by hand. If a golden changes, review the diff like code: it is either a bug or a new rules version (see `../../CLAUDE.md`).
- These same files feed the WebAssembly and Gno parity tests, so all three builds are checked against one set.
