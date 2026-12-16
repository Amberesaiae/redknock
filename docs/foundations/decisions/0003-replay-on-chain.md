# 0003 The realm replays every run; the claimed score is only compared

Date: 2026-12-13 · Status: Accepted

## Context
A score sent by a browser can be anything. The technical criterion (40%) rewards real on-chain work, and backend-first-principles puts authoritative logic on the server, never in the client (**P-authority**).

## Decision
`SubmitRun(day, tape, claimed)` replays the tape with the rules package and stores the replayed score. `claimed` is compared and a mismatch panics ("forged run"). The tape of a ranked run is stored for ghosts.

## Alternatives rejected
- **Trust the score:** worthless leaderboard.
- **Store the tape, verify later or off chain:** needs a server or a second transaction; a leaderboard that is wrong until checked.
- **Verify a sample of ticks:** cheaper but forgeable.

## Consequences
Gas per submit is a full replay, bounded by `RunTicks`. If gas is too high, the levers are in [04 §4.9](../04-realm.md#49-gas-and-storage-deposit). The forged-run refusal is the demo's proof moment.

## What would change it
A measured gas cost above what a player will pay, after every lever is used.
