# 0010 The Render page is a first-class screen

Date: 2026-12-13 · Status: Accepted

## Context
Judges may look at the realm on gno.land before or instead of the 3D client. Gno's `Render(path)` turns realm state into a Markdown page served by gnoweb.

## Decision
Render shows today's mine summary, the live leaderboard, players, runs with their tapes, and how to play, all from stored numbers and fixed text.

## Consequences
The realm is useful on its own; a judge sees real state without installing anything. Render is bounded and never panics.

## What would change it
Nothing expected.
