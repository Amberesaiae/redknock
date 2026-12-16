# scripts/ — build and check

- `check.sh` — every check a commit must pass: format, vet, native tests, the engine and board tests inside WebAssembly, the browser build with tick-by-tick parity against Go, the Gno copy being current, and Gno tests when the toolchain exists. Run it before every commit. A step it cannot run says "skipped" and why; never make a skipped step look passed.
- `build-wasm.sh` — builds `client/wasm/rules.wasm` and copies the matching `wasm_exec.js`.
- `build-dist.sh` — **the one command from a fresh clone to a playable game**: builds the WASM rules, then packs `dist/`. Needs Go and Node on PATH. Play it with `node scripts/serve.mjs --dist`, then http://127.0.0.1:8080/. Publishes nothing.
- `sync-gno.sh` — regenerates `gno/p/redknock/engine/` and `gno/p/redknock/board/` from `engine/` and `board/`. Never edit the generated files.
- `realm-go.sh` — compiles the hand-written realm as Go against the stand-ins in `internal/gnoshim/` and runs its unit tests. A pass checks the realm's logic, not Gno itself.
- `wasm-parity.mjs` — loads the built wasm as the browser does and compares every golden tick by tick.
- `check-tokens.mjs` — checks `client/design/tokens.json`: schema, text contrast, distance from the danger colour.
- `serve.mjs` — a static server for playing on this computer: serves only `client/` and `assets/`, only to 127.0.0.1; `--dist` serves the packed `dist/` at `/` as a static host would. Not a production host. `serve.test.mjs` checks it refuses everything else.
- `pack.mjs` — copies what a browser needs into `dist/` (ignored by git) with a SHA256SUMS, all nine gnome models included (any pick plus rivals makes every model reachable). It publishes nothing. Normally run via `build-dist.sh`, which builds the rules first.
- `public-copy.sh OUT` — writes the current commit, without the files that must never be public (personal data, other games' screenshots and studies), into a new directory for a fresh-history public repo, and reports leftover links and names to review. It creates no repo and pushes nothing. Its exclude list and [docs/submission-plan.md](../docs/submission-plan.md) change together.

No script here publishes the site, deploys to a chain, signs anything or touches a wallet. A deploy script, when one exists, runs only on Esaiae's say-so.
