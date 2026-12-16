# 6. Go to wasm, and the parity test

**Learned from:** Ebitengine's and raylib-go's web builds, Gnogolf's TinyGo build (84 KB gzipped against about 700 KB with Go's own wasm), and the plan in 3d-front-end.md.

## One rules package, three places

1. **On chain:** the realm imports the rules package and steps it.
2. **In the page:** the same files, copied as `.go`, compiled to wasm with TinyGo, so practice play and instant previews run the real rules.
3. **In tests:** `gno test` and `go test` run the same table tests.

## Building for the page

- Keep the rules package free of chain imports (guide 2) so it compiles as plain Go.
- A build script copies the `.gno` files to `.go` and runs TinyGo (Gnogolf uses `-target wasip1 -buildmode c-shared -scheduler none -no-debug -opt 2`).
- Export a few small functions: create a game from a seed, step it with actions, read the state as bytes or JSON.

## The parity test

Run one fixed seed and action list through the realm (with `gno test`) and through the wasm build, and compare the final state hash. If the hashes ever differ, the page is showing a game the chain would not accept. Run it on every change to the rules.
