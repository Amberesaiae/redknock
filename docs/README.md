# 📚 Red Knock docs

Everything about how Red Knock is built, why, and how it got on chain. New here? Read the three pages in **Start here**, then follow whatever you're curious about.

When two docs disagree, the order is: [what-makes-redknock.md](what-makes-redknock.md) (the canon), then [foundations/](foundations/README.md) (how it is built and every exact number), then [build-plan.md](build-plan.md), then the character and art bibles. The code is the final word on any number; when code and a doc differ, one of them gets fixed.

## 🧭 Start here

| Doc | What you'll find |
|---|---|
| [../README.md](../README.md) | The front door: what Red Knock is, live links, how to play, quick start |
| [foundations/01-architecture.md](foundations/01-architecture.md) | The four parts (rules, realm, client, wallet), the life of a run and the repo layout, with diagrams |
| [what-makes-redknock.md](what-makes-redknock.md) | The canon of the Deep and the Knockers: the ideas kept, and what was cut and why |

## 🔧 How it is built: [foundations/](foundations/README.md)

The engineering contract. Every file in the code follows these pages.

| Page | What it settles |
|---|---|
| [00-principles.md](foundations/00-principles.md) | The backend-first-principles method this project is built on, and where each principle shows up |
| [01-architecture.md](foundations/01-architecture.md) | The parts, the life of a run, the repo layout and the namespace |
| [02-rules-spec.md](foundations/02-rules-spec.md) | The rules: every constant, the tick order, bots, scoring, random numbers and the determinism rules |
| [03-replay-format.md](foundations/03-replay-format.md) | The tape: how a run's inputs are written, checked and replayed, and the state hash |
| [04-realm.md](foundations/04-realm.md) | The realm's API, storage, limits, pages, events, gas and storage deposit |
| [05-client.md](foundations/05-client.md) | The three.js client: folders, the fixed-tick loop, the WebAssembly and chain bridges, input, performance budgets |
| [06-design-tokens-and-art.md](foundations/06-design-tokens-and-art.md) | Design tokens and the path from Blender to the game |
| [07-testing.md](foundations/07-testing.md) | Golden runs, fuzzing, WebAssembly and Gno parity, realm tests, measured gas, and the pre-commit checklist |
| [08-conventions.md](foundations/08-conventions.md) | Coding, naming, commits, files and comments |
| [lifecycles/](foundations/lifecycles/README.md) | The states of a run, a day's board, a gnome and a charge |
| [workflows/](foundations/workflows/README.md) | One page per trigger: submitting a run, reading the day, rendering, the client tick, build and deploy |
| [decisions/](foundations/decisions/README.md) | Twelve decision records: each choice, the options, why, and what would change it |

## ⛓️ On chain

| Doc | What you'll find |
|---|---|
| [deploy-runbook.md](deploy-runbook.md) | The ordered deploy: prepare a copy, publish engine, board and realm, smoke tests, mainnet, rollback |
| [dorahacks/](dorahacks/README.md) | The Gnome Tavern entry text, field by field, and its gallery pictures |
| [mainnet-plan-20261216.md](mainnet-plan-20261216.md) | The mainnet deploy plan: paths, GNOT, commands, smoke tests, what to do if a step fails |
| [deploy-record-20261216.md](deploy-record-20261216.md) | The 16 December 2026 testnet deploy: paths, transactions, gas and the live checks |

## 🎨 The world and the look

| Doc | What you'll find |
|---|---|
| [lore.md](lore.md) | The story: the Ember Heart gone cold, why the gnomes knock and fight, and how every rule fits the world |
| [story-plan.md](story-plan.md) | How the story reaches the screen: the one-menu hub, the Keepers wall, zone chapters, the UI study of eight games and the Three.js budget |
| [character-bible.md](character-bible.md) | The nine Knockers: faces, emotes, customisation and the quality bar |
| [art-bible.md](art-bible.md) | The natural 3D look: light, palette, readability rules and themes |
| [concepts/](concepts/README.md) | Six concept images made before any game code, and the character renders in [concepts/characters/](concepts/characters/README.md) |
| [screenshots/](screenshots/) | The README's screenshots and the autopilot run GIF, captured from the real client |

## 🤝 Working on the project

| Doc | What you'll find |
|---|---|
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | How to build, test with `scripts/check.sh`, the determinism rules and how to change a rule |
| [../CLAUDE.md](../CLAUDE.md) | The ruling for anyone, human or agent, who changes this repo |
| [build-plan.md](build-plan.md) | The original build plan: systems in ticks, module layout, milestones and risks |
| [skills/](skills/README.md) | Seven how-to guides: fixed tick, deterministic rules, smooth movement, juice, the 3D look, WebAssembly parity, chain reads and saves |
