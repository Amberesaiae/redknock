# 3. Smooth movement between breaths

**Learned from:** grid games built on Ebitengine and the tweening libraries around it (gween, ganim8), and an early study of open-source grid action games (corner assist, collision boxes).

## The idea

The rules move a gnome one whole tile per breath. The screen must never look like it is jumping between squares. So the gnome's *drawn* position is an eased blend between the tile it left and the tile it reached.

## How to build it

1. Each gnome has `from` (tile before the breath) and `to` (tile after).
2. Drawn position = `lerp(from, to, ease(alpha))`, where `alpha` comes from the fixed-tick loop (guide 1).
3. Use an ease that starts quick and settles soft, such as ease-out cubic, so a step feels responsive.
4. Add a small hop on the way: lift the gnome by `sin(alpha * pi) * hopHeight`. A short hop makes walking read as cheerful, not sliding.
5. Turn the gnome to face its direction over the first third of the step.
6. When the rules say a move was refused (the spec's "the doorway refused"), play a bump: move a quarter tile toward the target and spring back, with a small squash.

## Input that feels good

- Buffer the last key pressed during a breath, so a quick tap is never lost.
- Show the queued move at once (an arrow or a lean in that direction) so the player feels heard before the breath resolves.
- Practice mode in the page can run breaths quickly; the chain decides the real pace.
