# gno/ — what goes on chain

- `p/redknock/engine/` — the rules, **generated** from `engine/` by `scripts/sync-gno.sh`. Never edit by hand.
- `p/redknock/board/` — leaderboard, JSON and Render pages, **generated** from `board/` the same way (decision 0012).
- `r/redknock/` — the realm (hand-written): replay check, refusals, leaderboard, Render. Spec: `docs/foundations/04-realm.md`.

Package paths use the lowercase token `namespace` until decision 0007 is made. Nothing here is deployed without Esaiae's yes. The Gno toolchain is not installed in the build session, so Gno-only facts stay marked unverified (testing 7.7).
