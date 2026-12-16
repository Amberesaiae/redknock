# 0002 The day seed is public and the same for everyone

Date: 2026-12-13 · Status: Accepted

## Context
A daily challenge needs every player on the same mine. A chain has no private randomness: anything the realm can compute, anyone can compute.

## Decision
`seed = DaySeed(day, "redknock/v1")`, FNV-1a 32 of public text, where `day` comes from block time. The client reads it from the realm and recomputes it as a self-check.

## Alternatives rejected
- **Seed bound to the caller and block height** (gnosnake's approach): each player gets a different mine, which kills the shared daily board and still lets a player compute their own mine before playing.
- **Commit-reveal or an oracle:** more transactions per run and more trust, for a game with no stakes.

## Consequences
Anyone can search for a perfect tape offline (a tool-assisted run) and submit it. That run is valid under the rules. We say so plainly in the README and on the `how` page, like any daily puzzle. Since nothing of value is won (decision 0005), this is acceptable.

## What would change it
Prizes or stakes. Then the seed must not be known before the player commits, and this record is superseded.
