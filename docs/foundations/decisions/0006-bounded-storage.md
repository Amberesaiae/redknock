# 0006 Every stored list has a cap and an eviction rule

Date: 2026-12-13 · Status: Accepted

## Context
On chain, storage costs a deposit per byte and package source is never refunded. Unbounded lists make gas and cost grow with use (**P-bounded**).

## Decision
`TopN = 10` runs per day with tapes, `KeepDays = 7`, one entry per player per day, tapes at most 2,400 bytes, at most 2 boards evicted per call. Player records grow by one per address, in an avl tree.

## Alternatives rejected
- **Keep everything:** cost grows forever; the realm becomes expensive to use.
- **A separate cleanup call:** nobody runs it; a job is N/A on chain.

## Consequences
Old days disappear from the realm after a week. Their totals survive in player records.

## What would change it
Measured storage deposit per run, and Esaiae's view on history.
