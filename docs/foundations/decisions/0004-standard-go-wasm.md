# 0004 The browser runs the rules built with the standard Go toolchain

Date: 2026-12-13 · Status: Accepted

## Context
The client needs the rules in WebAssembly. The standard toolchain (`GOOS=js GOARCH=wasm`) is installed (Go 1.24.7) with its `wasm_exec.js` and a Node runner for tests. TinyGo produces far smaller files but is not installed here and has lagged new Go releases.

## Decision
Build `cmd/wasm` with the standard toolchain and `syscall/js`. Keep the JavaScript interface (`RedknockRules`) independent of the compiler so TinyGo can replace it later without touching the client.

## Alternatives rejected
- **TinyGo now:** not installable without a yes; a second compiler to verify for parity.
- **`go:wasmexport` with `wasip1`:** aimed at non-browser hosts; `syscall/js` is the documented browser path.

## Consequences
A larger download (about 2.5 MB raw, roughly 0.7 MB gzipped, to be measured). Parity tests run the same tests under Node with `go_js_wasm_exec`.

## What would change it
First-load size over budget in [05 §5.7](../05-client.md#57-budgets), and TinyGo approved and passing the same goldens.
