<div align="center">

# 🏮 Red Knock

### Gnome miners. Red-band knock charges. A living mine. And a chain that checks every run.

[![Play in the browser](https://img.shields.io/badge/play-in%20your%20browser-c0392b?style=for-the-badge)](https://amberesaiae.github.io/redknock/)
[![Live on Gno.land mainnet](https://img.shields.io/badge/mainnet-live%20on%20gno.land-1c1c1c?style=for-the-badge)](https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock)
[![Go](https://img.shields.io/badge/Go-1.24-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://go.dev)
[![three.js](https://img.shields.io/badge/three.js-0.187-black?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2e8b57?style=for-the-badge)](LICENSE)
[![No stakes](https://img.shields.io/badge/real--money%20stakes-none-2e8b57?style=for-the-badge)](docs/foundations/decisions/0005-no-stakes.md)

**A daily two-minute dash through the Deep. Same cave for everyone. Every score replayed on chain.**

<img src="docs/screenshots/autopilot-run.gif" width="720" alt="Red Knock played by the autopilot, sped up: gnomes set charges, crack rock and dig emberstone across the mine">

<sub>Today's cave played by the built-in autopilot, sped up about seven times. Captured from the real client in headless Chrome.</sub>

<table>
<tr>
<td><img src="docs/screenshots/title.jpg" alt="The title screen: the RED KNOCK sign and the nine Knockers to pick from"></td>
<td><img src="docs/screenshots/knock.jpg" alt="Knock flames running along a row of the mine"></td>
<td><img src="docs/screenshots/mine.jpg" alt="The 13 by 11 mine with rock, barrels, lanterns and four crews"></td>
</tr>
<tr>
<td align="center"><sub>Pick your Knocker</sub></td>
<td align="center"><sub>Knock!</sub></td>
<td align="center"><sub>Ember Deep, today's cave</sub></td>
</tr>
</table>

[**What is it?**](#what-is-it) · [**How to play**](#how-to-play) · [**How the chain checks a run**](#how-the-chain-checks) · [**Quick start**](#quick-start) · [**Layout**](#layout) · [**Docs**](#docs) · [**Honest limits**](#honest-limits) · [**Contributing**](#contributing)

</div>

## 🔗 Jump in

| | |
|---|---|
| 🎮 **Play it** | <https://amberesaiae.github.io/redknock/>: keyboard or touch, no wallet needed to play |
| 🏆 **Leaderboard on chain** | <https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock>: the realm's own page on Gno.land mainnet |
| 🌍 **Mainnet realm** | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` on chain `gnoland-1`, with packages `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v0` and `.../board/v0`. The game saves here |
| ⛓️ **Testnet realm** | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1` on Onyx (chain `onyx-1`), the same key and code |
| 🎬 **Demo video** | <https://amberesaiae.github.io/redknock/red-knock-live.mp4>: 37 seconds of live play |
| 🏁 **DoraHacks build** | <https://dorahacks.io/build/54819>: submitted 16 December 2026, 00:53 UTC, under review |

Every package path, transaction hash, block height and gas figure from the testnet deploy is in the [deploy record](docs/deploy-record-20261216.md). Mainnet was deployed with the same key; its record, checks and the first saved run (1,390 points, replayed on chain) are in the same file.

> [!NOTE]
> **Live on mainnet.** The hosted client points at the mainnet realm with the two-part save (long runs save in two Adena approvals so replay fits the block gas limit). Testnet v1 stays live on Onyx beside it.

---

<a id="what-is-it"></a>

## ⛏️ What is it?

Under the old wood lies **Knockhollow**, a village of lanterns — and below it **the Deep**, a mine that sleeps. Every lantern was lit from the **Ember Heart**, deep under the mountain, and the Heart has gone cold. So the crews go down, one seam a day, to knock their way back to it. Knock too often, though, and the Deep wakes.

The gnomes of the **Knockers' guild** work its seams: they set charges, crack rock for glowing **emberstone** and listen at the walls. Rival crews meet in the same seam, and the last gnome with a lit lantern claims it.

**Nobody dies in the Deep.** A gnome caught by a knock is *knocked silly*: dizzy, singed and spun, and their lantern loses a flame. Lose all three flames and your run is over.

- 🗓️ **One cave a day, shared by everyone.** The day's seed is public, so the whole world digs the same mine until midnight UTC, like a daily puzzle.
- 🔁 **Every run is a replay.** A run is just one input per tick. The realm on Gno.land replays that tape with the very same rules and refuses any score that doesn't match.
- 🧮 **One rules engine, three homes.** The same Go code runs natively in the tests, as WebAssembly in your browser and as Gno packages on chain, and all three agree to the last bit.
- 🪨 **Original, warm and family-friendly.** Nine gnomes of our own, sound made in code, cartoon cursing only ("blast it!"), and no money riding on anything.

<a id="how-to-play"></a>

## 🎮 How to play

Pick one of nine Knockers (Ash, Bramble, Flint, Grum, Hazel, Nell, Pip, Tumble or Wren) and drop into a **13 × 11 mine** with **three rival crews** run by the rules themselves.

| Key | Does |
|---|---|
| <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Walk, one square at a time |
| <kbd>Space</kbd> (or <kbd>J</kbd>, <kbd>X</kbd>, <kbd>Enter</kbd>) | Set a red-band knock charge under you |
| <kbd>Esc</kbd> | Pause and resume |

On a touch screen an on-screen pad appears. A first visit opens with five short, skippable story beats, then the menu sits inside the world: a lantern-lit **camp** at the mouth of the mine, your crew around the fire and today's **Keepers wall** beside them — every Keeper has a Watch button that reads their tape from the realm and replays it. Press start and the camera moves in one shot down into the mine; each zone opens as a chapter of the Deep. The camp offers **Play today's run** (the shared daily cave), **Practice cave** (a random cave, checked but never saved) and **Watch the autopilot** (it plays today's cave for you). After a run you can **watch your run** played back from its own inputs while the client replays it to check the score.

**The loop.** A charge burns for 3 seconds, then knocks in a plus shape. Flames crack soft rock and barrels, and set off any charge they touch, so charges chain. You start with one charge, a reach of two squares and three flames. About 23 seconds before the end the Deep wakes: the edges tremble and the ceiling comes down square by square, spiralling in until only the centre is left.

<table>
<tr><th>🎒 Kit from the guild's barrels</th><th>What it gives</th></tr>
<tr><td>Powder satchel</td><td>One more charge at a time (up to 5)</td></tr>
<tr><td>Powder horn</td><td>One more square of reach (up to 6)</td></tr>
<tr><td>Iron-toe boots</td><td>Walk into a charge to kick it sliding</td></tr>
</table>

<details>
<summary><b>🏆 How scoring works</b></summary>

Only your gnome scores. Knocks and emberstone are where the points are; hiding to the end with every flame pays 700, less than two knocks.

| What happened | Points |
|---|---|
| Your flame cracks a rock or barrel | 10 |
| ...and that rock held emberstone (about one rock in five) | +25 |
| Your flame knocks a rival silly | 500 |
| Your flame sets off a rival's charge (your own pay nothing) | 50 |
| Still lit when the two minutes run out | 400 |
| Last gnome standing | 300 + 2 per tick left (that part capped at 600) |
| Each flame still in your lantern at the end | 100 |

A run lasts up to 2,400 ticks: two minutes at 20 ticks a second. Every number is in the [rules spec](docs/foundations/02-rules-spec.md#210-scoring).
</details>

<details>
<summary><b>💡 Three tips from the guild</b></summary>

1. Never stand in line with your own charge. Step round a corner, then count to three.
2. A rival's charge is a gift: touch it off with yours for the chain bonus.
3. Watch the edges in the last half minute. Trembling squares are about to fill.
</details>

<a id="how-the-chain-checks"></a>

## ⛓️ How the chain checks a run

The browser never tells the chain a score it has to trust. It sends the inputs and a claim, and the realm plays the whole run again.

```mermaid
flowchart LR
    E["engine/ + board/<br/>plain Go, no floats, no maps"] -->|"go test"| T["native Go tests"]
    E -->|"GOOS=js GOARCH=wasm<br/>scripts/build-wasm.sh"| W["client/wasm/rules.wasm"]
    E -->|"scripts/sync-gno.sh"| P["gno/p/redknock/engine<br/>gno/p/redknock/board"]
    W --> C["three.js client<br/>you play here"]
    P --> R["gno/r/redknock realm"]
    C -->|"Adena: StartRun then FinishRun<br/>(SubmitRun for a short run)"| R
    R -->|"replay the tape,<br/>check the claimed score"| L["daily leaderboard"]
```

1. **Play.** The client steps the rules 20 times a second and writes your input for every tick into a short text **tape**, such as `a40c12fe30`.
2. **Save.** A full run is checked in two transactions so each stays well inside a block: you approve `StartRun(day, tape, claimed)`, which checks the first minute, then `FinishRun()`, which checks the rest from the state the realm kept. A run that ends within a minute is one `SubmitRun` approval.
3. **Replay.** The realm checks the day is open, decodes the tape (refusing anything malformed), replays it with the same rules package and compares the result with the claim. Part two takes nothing from you but your address, so it can only finish the run your own part one checked.
4. **Record or refuse.** A match goes on that day's board (top 10 runs a day, kept for 7 days). A mismatch panics, so the transaction fails and nothing is stored. Saved tapes can be read back and watched as ghosts.

The realm holds no rules of its own: they live in `engine/`, and `scripts/sync-gno.sh` copies them to Gno. A forged score is refused in the realm's own Gno tests, and malformed tapes were refused when evaluated against the live realm; the [deploy record](docs/deploy-record-20261216.md) has the exact calls.

**Try it yourself.** Replay a golden run on your machine and you get the same score and state hash the browser and the chain compute:

```sh
go run ./cmd/rk play -seed 4 -tape "$(sed -n 's/^tape //p' engine/testdata/golden/knocker-seed-4.txt)"
# score 30, ticks 386, end 2, hash 327706877
```

## 📊 Status

| | |
|---|---|
| ✅ Rules, board, realm and 3D client | Built and tested in Go, in real Gno (`gno test`) and in headless Chrome |
| ✅ Parity | The browser build matches native Go tick by tick on every golden run and on generated runs |
| ✅ Testnet | Live on Onyx (`.../redknock/v1`) beside mainnet, same key and code |
| ⛽ Gas | A full run's replay went from 8.2 to 2.56 billion gas in `gno test` with every score unchanged. On a real node one transaction still needs 2.96 billion of the 3 billion block limit, so a full run is saved in **two parts of 1.47 to 1.64 billion gas each**, measured on gno's in-memory node across a restart ([realm spec 4.12](docs/foundations/04-realm.md#412-saving-a-long-run-in-two-parts)) |
| 🆕 Live on testnet | The two-part save is deployed on Onyx as engine/board `v1` and realm `.../redknock/v1` (16 Dec 2026, beside the v0 realm), beside mainnet, which the hosted client now points at |
| 🌍 Mainnet | Live on `gnoland-1` since 17 December 2026, 01:27 UTC; paths, transactions and gas in the [deploy record](docs/deploy-record-20261216.md) |

<a id="quick-start"></a>

## 🚀 Quick start

You need **Go 1.24 or newer** and **Node** (22 is what the checks run on). No npm install: the client has no dependencies and no build step.

```sh
scripts/build-wasm.sh      # builds client/wasm/rules.wasm and wasm_exec.js
node scripts/serve.mjs     # then open http://127.0.0.1:8080/client/
```

Or pack exactly what a static host serves:

```sh
scripts/build-dist.sh      # writes dist/
node scripts/serve.mjs --dist   # then open http://127.0.0.1:8080/
```

`serve.mjs` is a tiny dependency-free static server. It serves only `client/` and `assets/` (or `dist/`), on 127.0.0.1 by default; set `PORT` to change the port.

**Run every check a commit must pass:**

```sh
scripts/check.sh
```

It runs gofmt and vet, the native Go tests, the engine and board tests inside WebAssembly under Node, the browser build with tick-by-tick parity against Go, the design-token check, the client unit tests, a check that the Gno copy is current, the realm compiled as Go, `gno test` when `gno` is installed, and a short headless Chrome smoke test when `CHROME` and `playwright-core` are available. A step it can't run says **skipped** and why.

<details>
<summary><b>🧰 More commands</b></summary>

```sh
go test ./...                              # native Go only
PARITY_GAMES=300 scripts/check.sh          # longer parity soak (the default is 60 generated runs)
scripts/gno-test.sh [-v] [pkg ...]         # real gno test in an offline workspace, e.g. p/redknock/engine r/redknock
(cd client && node --import ./test/three-register.mjs --test test/*.test.mjs)   # client unit tests

# headless Chrome smoke test (needs playwright-core and a Chrome binary)
CHROME=/path/to/chrome NODE_PATH=/path/to/node_modules \
  node scripts/browser-smoke.mjs [OUT_DIR] [--full]   # --full plays today's run to the end
```

The `rk` command-line tool, `go run ./cmd/rk <command>`:

| Command | Does |
|---|---|
| `seed -day N` | Print the seed for day N (days since 1970-01-01 UTC) |
| `play -seed N -tape TAPE` | Replay a tape: score, ticks, end, hash |
| `board -seed N` | Draw the mine as text |
| `golden -dir DIR [-check]` | Write (or check) the golden replays |
| `trace -dir DIR` | JSON of the state hash after every tick of each golden |
| `parity -games N [-from S]` | JSON of N generated runs, for WebAssembly parity |

`go run ./cmd/rk seed -day 20803` prints `2574438293`, the same seed the live realm handed out for that day.
</details>

<details>
<summary><b>🌐 Deploying your own copy</b></summary>

The committed sources keep the placeholder namespace `namespace` ([decision 0007](docs/foundations/decisions/0007-namespace-and-paths.md)). `scripts/prepare-deploy.sh` writes your namespace, RPC, chain id and client URL into a copy outside the tree, and you publish engine, then board, then the realm with `gnokey maketx addpkg`. Published Gno paths can never be overwritten, so a new version goes to a new path.

The ordered steps, smoke tests and rollback are in the [deploy runbook](docs/deploy-runbook.md). Never commit a key or a mnemonic.
</details>

<details>
<summary><b>👛 Saving with the Adena wallet</b></summary>

The game plays entirely in the browser with no wallet. Saving a full run is two Adena approvals, "part 1 of 2" and "part 2 of 2", each with its fee shown first; a short run is one ([decisions 0008](docs/foundations/decisions/0008-adena-one-approval.md) and [0013](docs/foundations/decisions/0013-two-part-save.md)):

- **Reads** are free queries: today's day and seed, the leaderboard, and a saved run's tape for ghost playback.
- **Saving** connects Adena, checks the wallet is on the right chain, and sends `StartRun` then `FinishRun` (or `SubmitRun` for a short run). The client never holds a key; you approve each call and its fee in your wallet. If you close Adena after part one, the page offers to finish the save later that day, even after a reload.

The shipped client points at Gno.land mainnet (`gnoland-1`, realm `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock`; see `client/src/chain/settings.js`). Clear `rpc` and `chainId` there and it plays fully offline: runs are still played and checked by replay, your best is kept on this device, and no network call is made. Gas wanted is capped just under the block limit (`client/src/chain/gno.js`); each part of a two-part save asks for at most about 1.9 billion.
</details>

<a id="layout"></a>

## 🗺️ Project layout

| Path | What lives there |
|---|---|
| [`engine/`](engine/) | The rules: one deterministic Go package, with golden runs in `testdata/golden/` |
| [`board/`](board/) | Leaderboard bookkeeping, JSON and the realm's page text (pure Go) |
| [`gno/`](gno/) | Generated Gno copies (`p/redknock/engine`, `p/redknock/board`) and the hand-written realm (`r/redknock`) |
| [`client/`](client/) | The three.js game: plain ES modules, three.js vendored, design tokens in `design/` |
| [`cmd/`](cmd/) | The `rk` command-line tool and the WebAssembly entry point |
| [`scripts/`](scripts/) | Build, check, serve, sync, pack and deploy-copy scripts |
| [`internal/`](internal/) | Go stand-ins for Gno's standard packages, used to check the realm as Go |
| [`assets/`](assets/) | The nine Knockers as glTF models, and the logo |
| [`tools/`](tools/) | Blender and concept-art tools (nothing here ships) |
| [`docs/`](docs/README.md) | Foundations, decisions, canon, the deploy runbook and record |

<a id="docs"></a>

## 📚 Docs

| Start here | For |
|---|---|
| [docs/foundations/](docs/foundations/README.md) | **How it is built**: architecture, the rules spec with every number, the tape format, the realm, the client, testing, conventions and the [decision records](docs/foundations/decisions/README.md) |
| [docs/foundations/01-architecture.md](docs/foundations/01-architecture.md) | The four parts and the life of a run, in two diagrams |
| [docs/what-makes-redknock.md](docs/what-makes-redknock.md) | The world canon: the Deep, the Knockers, what was kept and what was cut |
| [docs/character-bible.md](docs/character-bible.md) | The nine Knockers |
| [docs/deploy-runbook.md](docs/deploy-runbook.md) and [deploy record](docs/deploy-record-20261216.md) | How the realm goes on chain, and what happened when it did |
| [docs/README.md](docs/README.md) | The full docs index |

<a id="accessibility"></a>

## ♿ Accessibility

- ⌨️ **Keyboard or touch.** Arrows/WASD + Space, Esc to pause, visible Tab focus; an on-screen pad on touch screens. No wallet needed to play.
- 📖 **Skippable story, guided first run.** Five story beats you can skip, a five-step guide in a practice cave, and How to play on one page.
- 🌀 **Reduced motion.** A reduced-motion setting, honouring `prefers-reduced-motion`, calms camera and effects.
- 🔊 **Labelled controls, live regions.** Every button is labelled, the board canvas is described, and score/state changes are announced to screen readers.
- 📱 **Phone-first layout.** Tested at 390px wide with no horizontal overflow, large touch targets, desktop and mobile.

<a id="honest-limits"></a>

## 🧭 Honest limits

- **A full-length run takes two approvals.** One transaction can't check it with room to spare, so the realm checks it in two (see Status). That costs a second click and a small deposit while part one waits, given back when part two lands.
- **Single player against house bots** for this entry. The rival crews are run by the rules package itself, the same brains the realm replays. Live multiplayer is designed but not built.
- **The daily seed is public, so the daily board is a solver contest.** Anyone can compute today's mine, search offline for a perfect input log and submit it, and that run is valid. Nothing of value is won, so we say so plainly instead of pretending the seed is secret ([decision 0002](docs/foundations/decisions/0002-public-day-seed.md)).
- **A save through Adena on mainnet has been shown.** The first mainnet run (1,390 points, the full two minutes) was saved in two parts with `gnokey` from the deployer's key on 17 December 2026 and replayed on chain (1.56 and 1.46 billion gas, under the 3 billion block limit). Later that night a run was saved through the Adena wallet in the browser on mainnet; the realm replayed it, agreed with the score, and placed it rank 1 on yesterday's board. On testnet, refusal has been checked read-only with malformed tapes (`StartRun`/`FinishRun`/`SubmitRun` all refused, 16 Dec 2026); refusing a forged score is covered by the realm's Gno tests.

<a id="contributing"></a>

## 🤝 Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers building, testing with `scripts/check.sh`, the determinism rules and how to change a rule. Found a security problem? Please report it privately, as [SECURITY.md](SECURITY.md) explains. Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md).

## 📜 Credits and licence

Original world, characters, art, sound and code. The nine gnomes are built by script in Blender ([tools/blender-gnomes](tools/blender-gnomes/README.md)), and sound is made in code with Web Audio, so there are no audio files. The client renders with [three.js](https://threejs.org/) 0.187.0, vendored unchanged under its MIT licence in `client/vendor/three/` (see its [LICENSE](client/vendor/three/LICENSE) and [VERSION](client/vendor/three/VERSION)).

Red Knock's own code and art are under the MIT licence in [LICENSE](LICENSE). Code published on Gno.land is also subject to the Gno Network GPL with attribution, as that network's terms require.

Built for the **Gno.land Gnome Tavern hackathon**, December 2026.

<div align="center">

🏮 *Keep your lantern lit.* 🏮

</div>
