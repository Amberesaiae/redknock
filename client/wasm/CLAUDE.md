# client/wasm/ — built rules for the browser

`rules.wasm`, `wasm_exec.js` and `GO_VERSION` are **built** by `scripts/build-wasm.sh` and ignored by git. `wasm_exec.js` must come from the same Go version that built `rules.wasm`. Do not commit or hand-edit them.
