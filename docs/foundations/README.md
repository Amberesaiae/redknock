# Foundations

How Redknock is built, written before the code. Every file in the code follows these pages; when code and a page disagree, fix one of them in the same commit.

Rules for anyone changing the repo: [../../CLAUDE.md](../../CLAUDE.md). What we are judged on: `docs/scorecard.md` (kept in the private repo). What the game is: [../what-makes-redknock.md](../what-makes-redknock.md). When things land: [../build-plan.md](../build-plan.md).

| Page | What it settles |
|---|---|
| [00-principles.md](00-principles.md) | How Esaiae's backend-first-principles method applies here: each principle, where it is used, and the lenses that do not apply with reasons |
| [01-architecture.md](01-architecture.md) | The four parts (rules, realm, client, wallet), the repo layout, and how a run flows from key press to leaderboard |
| [02-rules-spec.md](02-rules-spec.md) | The rules package: constants, state, the tick order, every system, scoring, the random numbers and the determinism rules |
| [03-replay-format.md](03-replay-format.md) | How a run's inputs are encoded, checked and replayed, and the state hash |
| [04-realm.md](04-realm.md) | The realm's API, storage, limits, Render pages, events, and gas and storage-deposit notes |
| [05-client.md](05-client.md) | The three.js client: folders, the fixed-tick loop, the WebAssembly bridge, the chain bridge, input and performance budgets |
| [06-design-tokens-and-art.md](06-design-tokens-and-art.md) | Design tokens (colours, timings, sizes) and the path from Blender to the game |
| [07-testing.md](07-testing.md) | Unit tests, golden replays, fuzzing, WebAssembly and Gno parity, realm tests and the pre-commit checklist |
| [08-conventions.md](08-conventions.md) | Coding, naming, commits, files and comments |
| [lifecycles/](lifecycles/README.md) | States and transitions of a run, a day board, a gnome and a charge |
| [workflows/](workflows/README.md) | One page per trigger: SubmitRun, reading day info, Render, the client tick, build and deploy; the full match sequence |
| [decisions/](decisions/README.md) | Decision records: each choice, the options, why, and what would change it |

## Status of facts

Some pages were written before the Gno toolchain was installed, and mark facts about Gno.land as **unverified**. Gno was installed on 14 December 2026 and the realm went live on the Onyx testnet on 16 December; what `gno test`, gas measurement and the live chain settled, and what is still open, is listed in [07-testing.md](07-testing.md#77-what-only-gno-can-confirm) and the [deploy record](../deploy-record-20261216.md).

## Diagrams

Every workflow and lifecycle has a Mermaid diagram with text beside it. GitHub draws Mermaid in Markdown.

| Diagram | Where |
|---|---|
| System context, components | [01-architecture.md](01-architecture.md) |
| Match lifecycle (lobby, seed, play, submit, verify, record) | [workflows/README.md](workflows/README.md), [lifecycles/run.md](lifecycles/run.md) |
| Game tick and engine loop | [02-rules-spec.md §2.5](02-rules-spec.md#25-one-tick) |
| Chain reaction | [02-rules-spec.md phase 6](02-rules-spec.md#phase-6-fuses-fronts-and-bursts) |
| Random numbers and seed flow | [02-rules-spec.md §2.7](02-rules-spec.md#27-random-numbers-and-the-seed) |
| Bot decision | [02-rules-spec.md §2.9](02-rules-spec.md#29-bots) |
| Tape checks and on-chain verification | [03-replay-format.md](03-replay-format.md) |
| Realm state and storage | [04-realm.md §4.3](04-realm.md#43-state-and-storage) |
| Leaderboard and Render | [04-realm.md §4.6](04-realm.md#46-leaderboard-and-render), [workflows/render.md](workflows/render.md) |
| Wallet and session keys | [04-realm.md §4.8](04-realm.md#48-wallet-and-session-keys) |
| Client modules, render loop, input pipeline | [05-client.md](05-client.md) |
| Tokens and art pipeline | [06-design-tokens-and-art.md](06-design-tokens-and-art.md) |
| Test sizes and parity | [07-testing.md](07-testing.md) |
| Build and deploy pipeline | [workflows/build-and-deploy.md](workflows/build-and-deploy.md) |
| Gnome, charge and day-board states | [lifecycles/](lifecycles/README.md) |

## Sources

- Esaiae's method: [backend-first-principles](https://github.com/Amberesaiae/backend-first-principles) at `8a0bcdc` (read only). A second repo, backend-first-principles-notes, could not be opened from this session and was not used.
- Go: [Organizing a Go module](https://go.dev/doc/modules/layout), [Go fuzzing](https://go.dev/doc/fuzz), [Go WebAssembly wiki](https://go.dev/wiki/WebAssembly), [Go 1.24 wasmexport](https://go.dev/blog/wasmexport).
- Gno: [Getting started](https://docs.gno.land/builders/getting-started), [Interrealm spec v2](https://docs.gno.land/resources/gno-interrealm-v2), [Effective Gno](https://docs.gno.land/resources/effective-gno), [Configuring Gno projects](https://docs.gno.land/resources/configuring-gno-projects), and our early Gno research notes (kept private; the parts we lean on were re-checked against docs.gno.land).
