# 0013 A long run is saved in two parts, two approvals

Date: 2026-12-16 · Status: Accepted · Amends [0008](0008-adena-one-approval.md)

## Context
Checking a full 2,400-tick run with three thinking bots in one `SubmitRun` costs 2.96 billion gas on a real gno.land node (measured 16 Dec with `scripts/tx-gas.sh`, day 20800), against a block limit of 3 billion. One transaction would fail on a heavier day, and the fee estimate has no room for a margin. Esaiae asked for every transaction to sit well below the limit, with two approvals if needed (16 Dec).

## Decision
A run of more than `PartTicks` (1,200) ticks is saved in two transactions. `StartRun` checks the whole tape's form, replays the first 1,200 ticks and keeps the game state for the caller; `FinishRun` takes nothing but the caller's address, replays the rest from that state and records the run. The player approves each in Adena. A run of 1,200 ticks or fewer is still one `SubmitRun`. Rules, scores and the stored entry are the same either way (realm spec 4.12).

## Alternatives rejected
- **One transaction with cheaper bots or a shorter run.** Each is a rules change that moves every score; the gas work already cut a full replay from 8.2 to 2.56 billion in `gno test` without one.
- **Three or more parts.** Each part costs an approval; two already leave each part near half the limit.
- **Keeping the `Game` value in storage.** It stores as about 105 KB (fixed arrays of structs), about 11 GNOT of deposit while the run waits. The engine writes the state as compact text instead, about 2 KB.
- **Letting the client send the state between parts.** The realm would have to trust it; the state stays on chain, written only by the engine.

## Consequences
Two clicks for a long run, with the fee shown for each. A waiting run costs a small refundable deposit (about 7 KB), expires when its day closes, and the list of waiting runs is capped at `MaxWaiting`. The client resumes a run whose first part landed.

## What would change it
A higher block gas limit on gnoland-1, or a further gas cut that puts a full run under about 2 billion on a real node.
