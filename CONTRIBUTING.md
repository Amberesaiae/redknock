# 🤝 Contributing to Red Knock

Thanks for wanting to dig in. Red Knock is small on purpose: one Go rules engine, a Gno realm that replays runs, and a static three.js page. This guide gets you from a fresh clone to a pull request that passes on the first try.

**In a hurry?** Build with `scripts/build-wasm.sh`, play with `node scripts/serve.mjs`, and run `scripts/check.sh` before you commit. Never make the rules depend on anything but the seed and the inputs.

## 🧭 Ways to help

- 🐞 **Report a bug** with the bug form under Issues. A day number, seed and the `[redknock]` line from the browser console make a bug easy to replay.
- 💡 **Suggest an idea** with the idea form. Say what a player would feel, not only what the code would do.
- 🛠️ **Send a pull request.** Small and focused is best: one change, with its tests.
- 🔒 **Found a security problem?** Don't open an issue. Report it privately, as [SECURITY.md](SECURITY.md) explains.

Please be kind in every thread; the [code of conduct](CODE_OF_CONDUCT.md) is short.

## 🧰 What you need

- **Go 1.24 or newer** (the version in `go.mod`). The engine uses the standard library only.
- **Node** (the checks run on Node 22). The client has no npm dependencies and no build step; its tests use `node:test`.
- **Optional:** the `gno` toolchain, so `scripts/check.sh` also runs `gno test`; and a Chrome binary plus `playwright-core`, so it runs the headless browser smoke test. Without them those steps say **skipped**, never passed.

## 🏗️ Build and play

```sh
scripts/build-wasm.sh      # the rules as WebAssembly: client/wasm/rules.wasm and wasm_exec.js
node scripts/serve.mjs     # then open http://127.0.0.1:8080/client/
```

`scripts/build-dist.sh` packs `dist/` exactly as a static host serves it; play that with `node scripts/serve.mjs --dist` at <http://127.0.0.1:8080/>. Built files (`client/wasm/rules.wasm`, `wasm_exec.js`, `dist/`) are never committed.

## ✅ Test: one command

```sh
scripts/check.sh
```

Every commit must pass it. It stops at the first failure and runs, in order: gofmt and vet, native Go tests, the engine and board tests inside WebAssembly under Node, the browser build with tick-by-tick parity against native Go, the design-token check, the client unit tests, a check that the generated Gno copy is current, the realm compiled as Go, `gno test` (when installed) and a short browser smoke test (when Chrome and `playwright-core` are available). A full run takes several minutes.

Handy pieces while you work:

```sh
go test ./engine                          # just the rules
PARITY_GAMES=300 scripts/check.sh         # a longer parity soak
scripts/gno-test.sh r/redknock            # real gno test of the realm, offline
(cd client && node --import ./test/three-register.mjs --test test/*.test.mjs)
```

How the tests fit together (golden runs, fuzzing, parity, realm tests) is in [docs/foundations/07-testing.md](docs/foundations/07-testing.md).

## 🎲 The determinism rules

The same seed and the same inputs must give the same score and the same state hash in Go, in the browser and on chain. Everything below protects that. The full list, with reasons, is [rules spec 2.8](docs/foundations/02-rules-spec.md#28-determinism-rules-for-engine-code).

1. **Whole numbers only** in the rules. No floats, no wall-clock time, and no randomness except the run's seed through the engine's own generator.
2. **No imports in `engine/`**, and no maps, goroutines, channels, `select`, `defer`, `unsafe`, reflection or package-level `var`. A Go test reads the engine's source and fails if any slips in.
3. **Fixed-size arrays and bounded loops.** No `append` while a tick runs.
4. **20 ticks a second, and every timing is in ticks.** Drawing interpolates between ticks and never feeds back into the rules.
5. **One rules package.** The realm, the WebAssembly build and the tests all use `engine/`. Never copy rule logic into JavaScript or into the realm.
6. **Never edit the generated Gno copy** in `gno/p/redknock/`. Change `engine/` or `board/`, then run `scripts/sync-gno.sh`; `check.sh` fails if the copy is stale.

## 📏 Changing a rule

A rule is anything that can change a score or a state hash: a number, a timing, the order things happen in a tick, how a bot decides.

**A change to a rule changes the rules spec, the code, the tests and the goldens in the same commit.** That means:

1. Update [docs/foundations/02-rules-spec.md](docs/foundations/02-rules-spec.md) first, with the new number and its reason.
2. Change the code in `engine/` and run `scripts/sync-gno.sh`.
3. Add or update the tests that prove the new behaviour.
4. If scores change, rebuild the golden runs (`go run ./cmd/rk golden -dir engine/testdata/golden`) and bump `RulesVersion` in `engine/game.go`. A new rules version needs new package paths on chain, because a published Gno package can never change ([replay format 3.6](docs/foundations/03-replay-format.md#36-versions)).

Changes that only touch drawing, sound or the page (not `engine/`) never change a tape or a score, and need none of this.

## 🎨 House style

- **Original work only.** Our own names, art, sounds, layouts and code. No ripped assets, and never name another commercial game in player-facing text.
- **Our words for the game:** charge, knock, reach, flames, kit, *knocked silly*. Nobody dies in the Deep, and cursing is cartoon only ("blast it!").
- **No real-money stakes,** ever: no betting, prizes, tokens or NFTs tied to results ([decision 0005](docs/foundations/decisions/0005-no-stakes.md)).
- **The look** follows the [art bible](docs/art-bible.md): grounded, soft natural light, an earthy palette. Colours, sizes and timings come from `client/design/tokens.json`.
- **Code** follows [docs/foundations/08-conventions.md](docs/foundations/08-conventions.md): gofmt for Go, plain ES modules for the client, and comments that say why.
- **Never commit** keys, mnemonics, wallet files, `.env` files or anything personal.

## 📝 Commits and pull requests

- **Subject:** imperative, under 72 characters, saying what changed for a reader. Good: "Add tape decoder with canonical-form checks". Not good: "updates".
- **Body** when the why isn't obvious: what changed, why, and how you checked it.
- **Name what it lifts.** We judge every change by four things: technical quality, user appeal, creativity, and docs and demo. Say which one your change lifts, for example `(user appeal)` at the end of the subject.
- **One change per pull request,** green on `scripts/check.sh`. The pull request template asks the few questions that matter.

Nothing goes on a chain from a pull request. Deploys follow the [deploy runbook](docs/deploy-runbook.md) and are done by the repository owner.

## 📚 Where to read more

- [docs/foundations/](docs/foundations/README.md): how everything is built, with diagrams
- [docs/foundations/decisions/](docs/foundations/decisions/README.md): why things are the way they are
- [docs/README.md](docs/README.md): every doc, in one index

Happy digging, and keep your lantern lit. 🏮
