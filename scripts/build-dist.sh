#!/usr/bin/env bash
# build-dist.sh — the one command from a fresh clone to a playable game:
#
#   scripts/build-dist.sh
#
# It builds the rules to WebAssembly (client/wasm/rules.wasm + wasm_exec.js,
# via build-wasm.sh) and packs everything a browser needs into dist/
# (via pack.mjs). Needs Go and Node on PATH; nothing else, no installs.
# It publishes nothing: dist/ is a folder any static host can serve, and
# where it goes is a deploy decision (decision 0007).
#
# Play the result locally:
#   node scripts/serve.mjs --dist     then open http://127.0.0.1:8080/
set -euo pipefail
cd "$(dirname "$0")/.."

GO=${GO:-go}
if ! command -v "$GO" >/dev/null 2>&1; then
  echo "build-dist: Go is not on PATH (looked for '$GO'). Install Go, or set GO=/path/to/go, then re-run scripts/build-dist.sh" >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "build-dist: Node is not on PATH. Install Node, then re-run scripts/build-dist.sh" >&2
  exit 1
fi

GO="$GO" scripts/build-wasm.sh
node scripts/pack.mjs
echo "playable dist/ built. Play it: node scripts/serve.mjs --dist  (then http://127.0.0.1:8080/)"
