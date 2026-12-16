#!/usr/bin/env bash
# tx-gas.sh measures what saving runs costs on a real gno.land node, not in
# gno test: it builds a txtar that loads our packages into gno's in-memory
# integration node (real storage, real gas, a restart between the two parts
# of the first run) and saves each run in two parts, StartRun then FinishRun,
# then the first run again in one SubmitRun from a second account.
#
# It needs a gno source checkout (the version you deploy to) and network for
# its Go modules. The day check is patched open so any day's run can be
# saved; nothing else is changed. Testing 7.7.
#
# Usage: GNOSRC=/path/to/gno scripts/tx-gas.sh [RUNS]
#   RUNS (default scripts/tx-gas-runs.txt): one run per line, "day score ticks _ tape" (see 07-testing 7.7
#   for how the measured days were picked)
set -euo pipefail
cd "$(dirname "$0")/.."
: "${GNOSRC:?set GNOSRC to a gno source checkout}"
runs=${1:-scripts/tx-gas-runs.txt}
scripts/sync-gno.sh >/dev/null
out=$GNOSRC/gno.land/pkg/integration/testdata/redknock_txgas.txtar
python3 scripts/tx-gas-txtar.py "$PWD" "$runs" > "$out"
trap 'rm -f "$out"' EXIT
(cd "$GNOSRC" && go test ./gno.land/pkg/integration -run 'TestTestdata/redknock_txgas' -v -count=1) \
  | grep -E '^\s+> gnokey|GAS USED|STORAGE DELTA|FAIL|^ok' \
  | sed -E 's/-args [a-j0-9]{20,}/-args TAPE/; s/ -gas-fee.*//'
