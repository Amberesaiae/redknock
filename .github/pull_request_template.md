## What this changes

<!-- One or two sentences a reader can follow without the diff. -->

## Which criterion it lifts

<!-- Technical quality, user appeal, creativity, or docs and demo. -->

## How it was checked

- [ ] `scripts/check.sh` passes (note any step it reports as skipped)
- [ ] New or changed behaviour has a test

## Rules and determinism

- [ ] This does not touch `engine/`, so no score or replay can change
- [ ] Or: it changes a rule, and the rules spec, code, tests, goldens and `RulesVersion` all change in this pull request
- [ ] The generated Gno copy is current (`scripts/sync-gno.sh`), if `engine/` or `board/` changed

## House rules

- [ ] Original work only, our own words for the game, and nothing personal, no keys and no mnemonics committed
