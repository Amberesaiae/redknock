#!/usr/bin/env bash
# realm-go.sh checks the hand-written realm as Go, because the Gno toolchain
# is not installed in the build session. It copies gno/r/redknock/*.gno
# (not file tests) into .realmcheck/redknock/ as .go files, points the Gno
# imports at the board and engine packages and at the stand-ins in
# internal/gnoshim/, adds the two Gno builtin types the realm uses
# (realm and address), then runs go vet and the realm's unit tests.
#
# What it proves: the realm compiles as Go and its logic passes its tests.
# What it does not: Gno's own type rules, crossing calls, storage, gas, or
# that the stand-ins behave like Gno's. Those need gno test (testing 7.7).
set -euo pipefail
cd "$(dirname "$0")/.."
GO=${GO:-go}
MOD=github.com/amberesaiae/red-knock
OUT=.realmcheck/redknock
rm -rf .realmcheck
mkdir -p "$OUT"
for f in gno/r/redknock/*.gno; do
  case "$f" in *_filetest.gno|*/crossing_test.gno) continue ;; esac
  name=$(basename "$f" .gno)
  sed -e "s#\"gno.land/p/namespace/redknock/board/v0\"#\"$MOD/board\"#" \
      -e "s#\"gno.land/p/namespace/redknock/engine/v0\"#\"$MOD/engine\"#" \
      -e "s#\"gno.land/p/nt/avl/v0\"#\"$MOD/internal/gnoshim/avl\"#" \
      -e "s#\"chain/runtime\"#\"$MOD/internal/gnoshim/runtime\"#" \
      -e "s#\"chain\"#\"$MOD/internal/gnoshim/chain\"#" \
      "$f" > "$OUT/$name.go"
done
cat > "$OUT/zz_builtins.go" <<'GO'
package redknock

// Stand-ins for Gno's builtin types, only as much as the realm uses.

type address string

func (a address) String() string { return string(a) }

type realm interface {
	Address() address
	Previous() realm
	IsUserCall() bool
}
GO
"$GO" vet "./$OUT"
"$GO" test -count=1 "./$OUT"
