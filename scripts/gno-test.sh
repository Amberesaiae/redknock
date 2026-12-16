#!/usr/bin/env bash
# Runs gno test on every Gno package under gno/ without the network.
#
# gno resolves imports such as gno.land/p/nt/avl/v0 from a workspace (a folder
# with gnowork.toml) and otherwise asks a live chain. This script copies the
# examples folder that ships with the installed gno into a throwaway workspace,
# puts our packages beside them, and tests ours there.
#
# Usage: scripts/gno-test.sh [-v] [package dir under gno/ ...]
set -euo pipefail
cd "$(dirname "$0")/.."
here=$PWD

verbose=""
if [ "${1:-}" = "-v" ]; then verbose="-v"; shift; fi

root="${GNOROOT:-$(gno env GNOROOT 2>/dev/null || true)}"
if [ -z "$root" ] || [ ! -f "$root/examples/gnowork.toml" ]; then
  echo "gno-test: cannot find the gno examples folder (set GNOROOT)" >&2
  exit 1
fi

ws=$(mktemp -d)
trap 'rm -rf "$ws"' EXIT
cp -r "$root/examples/." "$ws/"
mkdir -p "$ws/redknock"
cp -r gno/p gno/r "$ws/redknock/"

if [ $# -eq 0 ]; then
  set -- $(cd gno && find p r -name gnomod.toml -exec dirname {} \; | sort)
fi

status=0
for pkg in "$@"; do
  echo "== gno test $pkg"
  (cd "$ws/redknock/$pkg" && gno test $verbose .) || status=1
done
exit $status
