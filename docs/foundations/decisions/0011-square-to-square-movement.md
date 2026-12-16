# 0011 Gnomes move square to square, resolved together

Date: 2026-12-13 · Status: Accepted, amended 2026-12-15 (rules version 3)

## Context
Free movement with corner sliding feels smooth but has many edge cases and costs more to replay. The canon requires that no gnome wins a race by being earlier in a list (the build plan: "two gnomes heading into the same square, or swapping squares, both bounce back").

## Decision
A gnome starts a step only from a square centre and finishes it at `Speed` sub-steps a tick (6 ticks a square); reversing is allowed at any time. All step starts in a tick are checked against the snapshot from before the phase; two gnomes aiming at one square, or swapping, are both blocked.

## Alternatives rejected
- **Free movement with corner nudge:** more rules, more tests, more gas, little gain at 20 ticks a second with interpolation.
- **Resolve in gnome order:** gnome 0 would always win clashes.

## Consequences
Movement feels crisp and readable; turning at a junction needs the key held as the gnome reaches the centre, which the client helps by remembering the newest held direction.

## What would change it
Playtests showing that turns feel sticky; then add a short input buffer in the client, not a rules change.

## Amendment, 2026-12-15 (rules version 3) — cornering, following, shouldering past

The playtest this decision asked for happened (defect register 2026-12-15, item 7): turns were sticky, a gnome could not follow another without a full square of dead gap, and head-on in a corridor deadlocked. A client input buffer alone cannot fix any of those — a latched tap still arrives mid-step, where the rules ignored it — so the smallest rules change that keeps square-to-square determinism supersedes the three points above:

- **Cornering.** A perpendicular input mid-step is buffered in the gnome's state (`turn`, hashed like every other field) and taken on the tick the step would reach the centre: the gnome reaches the centre and starts the perpendicular step in the same tick. No free movement, no off-axis positions; the only new geometry is `Speed` along each axis for one tick. Straight input cancels the buffer; a turn that cannot be taken at the centre is dropped there.
- **Following.** A gnome claims its destination square and, for the first half of a step, the square it is leaving. Past halfway the leaving square is vacated, so a follower starts into it four ticks behind instead of six. Spans may overlap mid-step; two gnomes never stand on one square, and reversing back into a claimed square behind is denied so a leader cannot stack onto its follower.
- **Shouldering past.** Two gnomes stepping into each other's squares swap instead of both bouncing back — the one place the build plan's "both bounce back" is superseded, because in a one-square corridor it was a permanent deadlock, not a race. Two aiming at one square are still both blocked, and a shoulder-past whose partner is blocked is blocked too, so nobody wins by list order.

Everything else in this decision stands: steps start only from centres (a corner cut reaches its centre first), all starts resolve together against the pre-phase snapshot, and movement stays whole-number and replay-identical in Go, WebAssembly and Gno. The contract text is rules spec 2.5 phase 3.
