# internal/ — helpers for this module's own tests and tools

Not importable from outside the module. Nothing here is copied to Gno or the browser.

- `gnosafe/` — `Check(dir)` parses a package and lists anything that would break the Gno copy or determinism: imports, maps, floats, goroutines, channels, `select`, `defer`, package-level `var`, `unsafe`, reflection, and the names Gno reserves (`cur`, `cross`, `realm`, `address`). The source tests of `engine/` and `board/` call it.

- `gnoshim/` — Go stand-ins for the Gno libraries the realm imports (`chain`, `chain/runtime`, `avl`), used only by `scripts/realm-go.sh`. Keep their behaviour the same as Gno's documented behaviour; they are not Gno, so a pass there does not replace `gno test`.

If you add a rule to gnosafe, add a case to `gnosafe_test.go` and say where the rule comes from (rules spec 2.8 or a Gno doc).
