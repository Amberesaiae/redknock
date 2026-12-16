#!/usr/bin/env bash
# check.sh runs every check a commit must pass (testing 7.8). It stops at
# the first failure. Steps that need a tool this machine lacks say so and are
# skipped, never silently passed.
set -euo pipefail
cd "$(dirname "$0")/.."
GO=${GO:-go}
NODE=${NODE:-node}
step() { printf '\n== %s\n' "$*"; }
# Steps this machine cannot run are named here and in the final line, so
# "all checks passed" never silently covers an unchecked layer (S3-20).
SKIPPED=""
skip() { echo "skipped: $1"; SKIPPED="$SKIPPED $2"; }

step "format"
bad=$("$GO" env GOROOT)/bin/gofmt
bad=$("$bad" -l . | grep -v '^client/vendor/' || true)
if [ -n "$bad" ]; then echo "not gofmt-ed:"; echo "$bad"; exit 1; fi

step "vet"
"$GO" vet ./...
GOOS=js GOARCH=wasm "$GO" vet ./cmd/wasm

step "tests (native Go)"
"$GO" test ./...

step "tests (inside WebAssembly, under Node)"
if command -v "$NODE" >/dev/null; then
  # Go's Node runner refuses a large environment, so run with a small one.
  env -i HOME="$HOME" PATH="$(dirname "$(command -v "$NODE")"):$("$GO" env GOROOT)/lib/wasm:$("$GO" env GOROOT)/bin:/usr/bin:/bin" \
    GOCACHE="$("$GO" env GOCACHE)" GOMODCACHE="$("$GO" env GOMODCACHE)" \
    GOOS=js GOARCH=wasm "$GO" test ./engine ./board
else
  skip "node not found (wasm tests)" node-wasm-tests
fi

step "browser build and parity"
GO="$GO" scripts/build-wasm.sh
if command -v "$NODE" >/dev/null; then
  trace=$(mktemp)
  parity=$(mktemp)
  "$GO" run ./cmd/rk trace > "$trace"
  # PARITY_GAMES raises the number of generated runs for a longer soak.
  "$GO" run ./cmd/rk parity -games "${PARITY_GAMES:-60}" > "$parity"
  GOROOT_WASM="$("$GO" env GOROOT)/lib/wasm" "$NODE" scripts/wasm-parity.mjs "$trace" "$parity"
  rm -f "$trace" "$parity"
else
  skip "node not found (parity)" node-parity
fi

step "client: design tokens, unit tests, and a whole run drawn through the 3D layer"
if command -v "$NODE" >/dev/null; then
  "$NODE" scripts/check-tokens.mjs
  (cd client/vendor/three && sha256sum -c --quiet SHA256SUMS)
  untracked=$(git ls-files --others --ignored --exclude-standard client/vendor client/design client/src 2>/dev/null || true)
  if [ -n "$untracked" ]; then echo "ignored by git, so a commit would leave them out (fix .gitignore):"; echo "$untracked"; exit 1; fi
  "$NODE" --test scripts/serve.test.mjs
  (cd client && "$NODE" --import ./test/three-register.mjs --test test/*.test.mjs)
else
  skip "node not found (client tests)" node-client-tests
fi

step "Gno copy is current"
tmp=$(mktemp -d)
GO="$GO" scripts/sync-gno.sh "$tmp" >/dev/null
if ! diff -r -x CLAUDE.md "$tmp" gno/p/redknock; then
  echo "gno/p/redknock is stale: run scripts/sync-gno.sh"; exit 1
fi
rm -rf "$tmp"

step "realm as Go (logic only; Gno itself is checked by gno test)"
GO="$GO" scripts/realm-go.sh

step "Gno tests"
if command -v gno >/dev/null; then
  scripts/gno-test.sh
else
  skip "gno not installed (see docs/foundations/07-testing.md, what only Gno can confirm)" gno-tests
fi

# Browser smoke (short form) is gated when its two unshipped needs are
# present — a Chrome binary in CHROME and playwright-core resolvable via
# NODE_PATH — and reported as skipped when they are not. BROWSER_SMOKE=1
# makes a missing need a failure, for machines that are meant to have them;
# BROWSER_SMOKE=0 opts out explicitly. The --full form (a whole run, about
# two minutes under a software renderer) stays a manual step (S3-20).
step "browser smoke (short)"
if [ "${BROWSER_SMOKE:-auto}" = "0" ]; then
  skip "browser smoke opted out (BROWSER_SMOKE=0)" browser-smoke
elif [ -n "${CHROME:-}" ] && [ -x "${CHROME:-}" ] && command -v "$NODE" >/dev/null && \
     "$NODE" -e 'require.resolve("playwright-core")' >/dev/null 2>&1; then
  "$NODE" scripts/browser-smoke.mjs "${BROWSER_SMOKE_OUT:-browser-smoke-out}"
elif [ "${BROWSER_SMOKE:-auto}" = "1" ]; then
  echo "browser smoke required (BROWSER_SMOKE=1) but CHROME/playwright-core not available:"
  echo "  CHROME=${CHROME:-<unset>} (needs a Chrome/Chromium binary)"
  echo "  playwright-core must resolve, e.g. NODE_PATH=/path/to/node_modules"
  exit 1
else
  skip "browser smoke needs CHROME + playwright-core (neither ships in the repo); set both, or BROWSER_SMOKE=1 to require it" browser-smoke
fi

if [ -n "$SKIPPED" ]; then
  printf '\nall checks passed (skipped:%s)\n' "$SKIPPED"
else
  printf '\nall checks passed\n'
fi
