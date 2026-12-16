# client/src/sim/ — reading the rules

- `rules.js` is the only file that calls WebAssembly. Add a wasm call to `cmd/wasm/main.go` first, with a test, then wrap it here.
- `snapshot.js` names the snapshot layout; the offsets come from `layout()` at start, never hard-coded. If the engine's layout changes, `engine/determinism_test.go` and `client/test/rules.test.mjs` both change with it.
- `events.js` only notices what changed between two snapshots. It must not decide anything.
- `tape.js` encodes with the rules' own encoder. `decodeTape` mirrors `engine.DecodeTape` for playback only; `rules.replay` stays the authority. Keep `test/tape.test.mjs` passing when either side changes.
- `tape.js` also keeps the one pending run (strictly checked, quarantined if bad) and, for a long run saved in two parts, a note of which account sent part one (`notePartOne` / `partOneFor`). The note belongs to that one run and is cleared with it.
