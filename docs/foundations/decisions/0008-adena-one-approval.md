# 0008 Adena, one approval per saved run, no session keys

Date: 2026-12-13 · Status: Accepted, amended by [0013](0013-two-part-save.md): a run longer than 1,200 ticks takes two approvals

## Context
Players must not approve every move (Esaiae, 13 Dec). Session keys would allow silent signing, but no wallet grants them today (**unverified**, Muse's research), and the judge path must not depend on an unproven feature.

## Decision
The game plays entirely in the browser with no wallet. Saving a run is one Adena approval of one `SubmitRun` call with gas set from a simulation.

## Consequences
One click per saved run. Practice needs no wallet. The client handles a rejected or failed signature without losing the tape.

## What would change it
A wallet that grants scoped session keys on Gno, tested on testnet; even then, one approval per run is already enough.
