# 0012 Leaderboard and page logic live in a tested pure package

Date: 2026-12-13 · Status: Accepted

## Context
The realm's own logic (ordering, one entry per player per day, the day window, eviction, JSON and the Render pages) is most of what can go wrong on chain apart from the rules. The Gno toolchain is not installed in the build session, so hand-written realm code cannot be run before testnet. Effective Gno recommends putting types and logic in `p/` and keeping the realm as the runtime.

## Decision
A Go package `board/` holds that logic. It follows the same source rules as `engine/` (import-free, no maps or floats, no names Gno reserves), is tested in Go and in WebAssembly, and is copied to `gno/p/redknock/board/` by `scripts/sync-gno.sh`. The realm keeps only what needs the chain: the avl trees, the caller check, block time and height, the replay call, the panic and the event.

## Alternatives rejected
- **All logic hand-written in the realm:** nothing could be run before testnet, and every bug would cost a redeploy.
- **Board logic inside `engine/`:** mixes the rules with bookkeeping; a change to the page text would look like a rules change.

## Consequences
One more pure package to deploy (a few kilobytes of source, paid once). The realm is about 200 lines and easy to review. Tests in `board/` cover ordering, ties, idempotency, the day window, JSON validity and every Render path.

## What would change it
If the deployed size or gas of importing a second package turns out to matter on testnet, fold `board` into the realm by copying the same files; the tests stay in Go.
