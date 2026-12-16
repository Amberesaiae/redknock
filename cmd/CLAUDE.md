# cmd/ — programs that wire the engine to the outside

Each folder is one program. Programs hold no rules: flags, files, JSON and `syscall/js` live here so that `engine/` can stay import-free. If you find yourself writing game logic in `cmd/`, move it to `engine/` and the spec.

- `rk/` — command line: day seed, replay a tape, draw a mine, write the goldens.
- `wasm/` — the WebAssembly entry the browser loads (see `docs/foundations/05-client.md`).
