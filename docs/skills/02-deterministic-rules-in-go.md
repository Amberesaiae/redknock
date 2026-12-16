# 2. Deterministic rules in Go

**Learned from:** how small Go games keep their logic in plain structs, the Gno docs on what the chain allows, and an early study of open-source grid action games and agent arenas.

## Rules for the rules package

- **Integers only.** No `float32` or `float64` anywhere in game logic. Positions are tile numbers; anything finer is fixed-point (for example, 1 tile = 16 units).
- **Small fixed arrays, not maps.** A 13 by 11 grid is 143 cells: `[143]uint8`. Gnomes are `[4]Keeper`. Knocks are a slice with a cap. Map iteration order is not something to depend on.
- **Fixed iteration order.** Always loop over gnomes and knocks in index order. Where two things happen at once, resolve them by a rule that does not care about order (the spec's "both stay" rules and the generational chain fixpoint do this).
- **No clock, no `chain` imports** in the rules package. The realm passes in the breath number and the seed; the rules package never asks for them.
- **Seeded randomness.** Gno's `math/rand` is a port of Go's `math/rand/v2` and is deterministic with a fixed seed, but our page runs the same package through TinyGo. A tiny generator of our own (xorshift or similar, about ten lines) is the safest way to be sure all three places draw the same numbers. Seed it from the committed map seed.

## Why no ECS

Go has good entity-component-system libraries (donburi, ark), and engines like Engo are built around one. They pay off with thousands of entities and many systems. Red Knock has at most four gnomes, 64 knocks and 143 cells. Plain arrays are faster to write, easier to test, cheaper in gas and identical in every runtime.

## Test it like a game engine

- Table tests in `gno test` for each rule (one knock, two-knock chain, chain blocked by a barrel, two gnomes into one doorway, and so on). ENGINE-SPEC.md lists the cases.
- A replay test: a fixed seed plus a recorded list of actions must always end in the same final state, byte for byte.

## Sources

- Gno and Go compatibility (`math/rand` is a port of `math/rand/v2`): https://docs.gno.land/resources/go-gno-compatibility
- donburi: https://github.com/yohamta/donburi and ark: https://github.com/mlange-42/ark
