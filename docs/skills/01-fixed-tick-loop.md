# 1. The fixed tick

**Learned from:** Ebitengine, whose `Update` runs at a fixed 60 ticks a second while `Draw` runs once per screen frame. Nearly every shipped Go game relies on this split.

## The idea

There are two clocks.

- **The rules clock** moves in whole steps. On chain, Red Knock's step is the *breath* from ENGINE-SPEC.md. In local practice play the page can run breaths faster, but always as whole steps.
- **The picture clock** is the screen's refresh rate (60, 120 or 144 frames a second). It only draws; it never changes the game.

The rules never see seconds, frame times or the wall clock. They see "breath 17". That is what makes a run replay the same on every machine and in the realm.

## How to build it

1. Keep the game state as plain data: the grid, the gnomes, the knocks, the breath number.
2. `Step(state, actions) -> state` is the only thing that changes it. It lives in the Go rules package.
3. In the page, a `requestAnimationFrame` loop draws every frame. It keeps two states, the one before the last breath and the one after, and a number `alpha` from 0 to 1 for how far the animation is between them.
4. When a new breath arrives (from the realm, or from local wasm in practice), shift: `prev = curr`, `curr = new`, `alpha = 0`.
5. Each frame, advance `alpha` by elapsed time over the animation length (for example 450 ms), clamp to 1, and draw everything between `prev` and `curr`.

## Watch for

- Never put `Date.now()` or `Math.random()` into anything the rules read. Use them only for cosmetic effects (dust, flicker).
- Count timers in breaths ("fuse 3"), never in milliseconds.
- If breaths arrive faster than the animation (catching up after a lag), finish the old animation at once and start the new one, so the picture never falls behind the rules.
