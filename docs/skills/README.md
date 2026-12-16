# Skills: how-to guides for building Red Knock

Short guides that distil the best techniques from Go game engines, shipped Go games and our own study, written for Red Knock. Each one says what to do, why, and what to watch for. They are in our own words; no one's code or art is copied.

Where a guide and the [rules spec](../foundations/02-rules-spec.md) disagree on a rule (grid size, fuse, tick order), the spec rules. Settled canon: the fuse is **60 ticks** and iron-toe boots **kick** a charge (they do not add speed). These guides are about how to build and how it feels, not about changing the rules.

1. [The fixed tick](01-fixed-tick-loop.md): one clock for all game logic, a separate one for drawing.
2. [Deterministic rules in Go](02-deterministic-rules-in-go.md): integers, small arrays, a seeded generator, and why no ECS.
3. [Smooth movement between breaths](03-smooth-movement.md): rules move by whole tiles, the screen glides.
4. [Juice and feel](04-juice-and-feel.md): easing, squash and stretch, hit-stop, shake, sparks and sound.
5. [The refined 3D look](05-refined-3d-look.md): three.js recipe for Esaiae's bright, polished art direction.
6. [Go to wasm, and the parity test](06-go-to-wasm-and-parity.md): one rules package in the realm, the page and the tests.
7. [Reading and saving on chain](07-chain-read-and-save.md): free reads, one signed call per action, Adena.

Background: [go-engines.md](../go-engines.md) (Go engines and games), [engine-study.md](../engine-study.md), [3d-front-end.md](../3d-front-end.md).
