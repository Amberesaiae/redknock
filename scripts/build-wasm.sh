#!/usr/bin/env bash
# build-wasm.sh builds the rules for the browser: client/wasm/rules.wasm and
# the wasm_exec.js from the same Go version (they must match; Go wiki).
# Built files are not committed. Decision 0004, client 5.2.
set -euo pipefail
cd "$(dirname "$0")/.."
GO=${GO:-go}
mkdir -p client/wasm
GOOS=js GOARCH=wasm "$GO" build -trimpath -ldflags="-s -w" -o client/wasm/rules.wasm ./cmd/wasm
cp "$("$GO" env GOROOT)/lib/wasm/wasm_exec.js" client/wasm/wasm_exec.js
"$GO" version > client/wasm/GO_VERSION
echo "built client/wasm/rules.wasm ($(wc -c < client/wasm/rules.wasm) bytes) with $(cat client/wasm/GO_VERSION)"
