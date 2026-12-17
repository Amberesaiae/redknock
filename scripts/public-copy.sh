#!/usr/bin/env bash
# public-copy.sh writes a clean copy of this tree, without the files that
# must never be public, into a NEW directory, for a public repo that starts
# with fresh history. It publishes nothing, creates no repo and pushes
# nothing; making anything public is Esaiae's call (decision 0007, scorecard
# gate 5, docs/submission-plan.md).
#
# Why a copy and not "make this repo public": git history keeps every file
# ever committed, including docs/ELIGIBILITY-GNO.md (personal data). Deleting
# it in a new commit does not remove it from history.
#
# Two source paths, same exclusions and same checks:
#   - in a git clone: the copy is taken from HEAD (uncommitted changes are
#     reported and left out), unless --working-tree is given;
#   - in an exported tree with no .git (for example a tarball or an
#     API-exported snapshot): the working tree is copied, minus build
#     output and the exclusions below.
#
# Usage: scripts/public-copy.sh [--working-tree] OUT
#        (OUT must not exist yet)
set -euo pipefail
cd "$(dirname "$0")/.."

WORKING_TREE=0
if [ "${1:-}" = "--working-tree" ]; then
  WORKING_TREE=1
  shift
fi
OUT=${1:?usage: scripts/public-copy.sh [--working-tree] OUT (a directory that does not exist yet)}
if [ -e "$OUT" ]; then
  echo "public-copy: $OUT already exists; give a new directory" >&2
  exit 1
fi
case "$OUT" in
  /*) ;;
  *) OUT="$PWD/$OUT" ;;
esac
case "$OUT/" in
  "$PWD"/*)
    echo "public-copy: OUT must be outside this tree (give a sibling or /tmp path)" >&2
    exit 1
    ;;
esac

# Kept out: personal data, third-party screenshots, the studies built
# around a named commercial game, and the internal play-test defect
# register (docs/DEFECTS-20261215.md: an internal working record, partly
# superseded by later fixes; the honest limits it found are carried in
# README.md). Since 16 Dec it also leaves out the team's private handoff
# note (contact and eligibility answers), the internal submission plan and
# self-scored scorecard (prize notes, a stale status), and
# early studies that name other games or are superseded; all stay in this
# private repo. The list is the
# one in docs/submission-plan.md; change both together.
EXCLUDE=(
  'docs/ELIGIBILITY-GNO.md'
  'docs/wii-screenshots'
  'docs/teardown'
  'docs/BOMBERMAN-ARCHITECTURE.md'
  'docs/WII-BOMBERMAN-DEEP.md'
  'docs/blast-systems-teardown.md'
  'docs/3d-bomber-study.md'
  'docs/RED-KNOCK-REPORT.md'
  'docs/CLAUDE-DOCS-CANON.md'
  'docs/RED-KNOCK-DEEP.md'
  'docs/ENGINE-SPEC.md'
  'docs/deep-gno.md'
  'docs/deep-identity-buildplan.md'
  'docs/deep-mechanics.md'
  'docs/fact-check-13-dec.md'
  'docs/DEFECTS-20261215.md'
  'docs/HANDOFF-CLAUDE-20261216.md'
  'docs/submission-plan.md'
  'docs/scorecard.md'
  'docs/engine-study.md'
  'docs/go-engines.md'
  'docs/3d-front-end.md'
  'docs/ui-polish.md'
  'docs/DORAHACKS-DETAILS-DRAFT.md'
  'docs/FRIDAY-DEPLOY-CHECKLIST.md'
  'docs/HANDOVER-MUSE.md'
)

mkdir -p "$OUT"
if [ "$WORKING_TREE" = 0 ] && git rev-parse --verify --quiet HEAD >/dev/null 2>&1; then
  echo "public-copy: source is git HEAD ($(git rev-parse --short HEAD))"
  if ! git diff --quiet HEAD --; then
    echo "public-copy: uncommitted changes; the copy is taken from HEAD only (use --working-tree to copy the tree as it stands)" >&2
  fi
  specs=()
  for p in "${EXCLUDE[@]}"; do specs+=(":(exclude)$p"); done
  git archive --format=tar HEAD -- . "${specs[@]}" | tar -x -C "$OUT"
else
  if [ "$WORKING_TREE" = 1 ]; then
    echo "public-copy: source is the working tree (--working-tree)"
  else
    echo "public-copy: no git HEAD here; source is the working tree (exported tree)"
  fi
  # Copy everything, then remove exclusions and build output. The removal
  # list mirrors .gitignore so an exported tree yields the same copy a
  # clone would.
  tar -cf - --exclude='./.git' . | tar -x -C "$OUT"
  for p in "${EXCLUDE[@]}"; do rm -rf "$OUT/$p"; done
  rm -rf "$OUT/.git" "$OUT/dist" "$OUT/build" "$OUT/node_modules" \
    "$OUT/.realmcheck" "$OUT/tools/blender-gnomes/out" \
    "$OUT/client/wasm/rules.wasm" "$OUT/client/wasm/wasm_exec.js" \
    "$OUT/client/wasm/GO_VERSION"
  find "$OUT" \( -name '__pycache__' -o -name '.DS_Store' -o -name '*.log' -o -name '.env' \) -exec rm -rf {} + 2>/dev/null || true
fi

# Checks on the copy. Hard failures: an excluded file getting through, a
# birthdate-like line, and a markdown link pointing at an excluded file
# (a broken link in the public repo). Plain mentions of an excluded file
# name are not failures: CLAUDE.md's do-not-touch list, docs/CLAUDE.md,
# docs/submission-plan.md's exclusion table and this script must name
# them to do their job.
fail=0
for p in "${EXCLUDE[@]}"; do
  if [ -e "$OUT/$p" ]; then echo "public-copy: FAIL $p is in the copy" >&2; fail=1; fi
done
if grep -rIlE '(born|birth|date of birth|DOB)[^\n]{0,40}(19|20)[0-9]{2}' "$OUT" >/dev/null 2>&1; then
  echo "public-copy: FAIL a line that looks like a birthdate:" >&2
  grep -rIlE '(born|birth|date of birth|DOB)[^\n]{0,40}(19|20)[0-9]{2}' "$OUT" >&2
  fail=1
fi
echo "public-copy: files naming other games or companies (review each; a ban in a rules file is fine):"
grep -rIl -iE 'bomberman|konami|hudson|nintendo' "$OUT" | sed "s#^$OUT/#  #" || echo "  none"
echo "public-copy: markdown links to files left out (fix before publishing):"
missing=0
for p in "${EXCLUDE[@]}"; do
  base=$(basename "$p")
  # A link target containing the excluded name: ]( ... base ... )
  # Only the link target counts, so a plain mention of the name on the same
  # line as some other link is not a hit.
  hits=$(grep -rInoE '\]\([^)]*\)' "$OUT" --include='*.md' 2>/dev/null | grep -F "$base" | sort -u || true)
  if [ -n "$hits" ]; then
    echo "$hits" | sed "s#^$OUT/#  #"
    missing=1
  fi
done
if [ "$missing" = 0 ]; then
  echo "  none"
else
  echo "public-copy: FAIL links above point at excluded files" >&2
  fail=1
fi
files=$(find "$OUT" -type f | wc -l)
echo "public-copy: wrote $files files to $OUT"
exit "$fail"
