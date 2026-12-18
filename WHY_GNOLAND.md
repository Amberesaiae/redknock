# Why Red Knock runs on Gno.land: how the chain checks every run

Red Knock is a two-minute real-time game whose referee is a Gno realm. You play in the browser with no wallet. When you save, the realm replays your whole run with the same rules package and records the score only if its replay lands on the same number. This page sets out how that works and why Gno.land is the chain that makes it possible. Every path, function and number is taken from this repository or from the [deploy record](docs/deploy-record-20261216.md), the record of what was published.

The full contract behind it is in [docs/foundations/](docs/foundations/README.md).

## 1. The problem

A real-time browser game and a public leaderboard pull in opposite directions.

**A Web2 score server is an operator you have to trust.** The page can report any number. That operator can rewrite the board, shut the process down, or disappear, and the history goes with the server. Red Knock ships no game server. The client is static files under `client/`, and the hosted build named in `client/src/chain/settings.js` is `https://amberesaiae.github.io/redknock/`. A score is recorded only after the chain recomputes it.

**A wallet signature per move cannot host this game.** The rules advance at a fixed 20 ticks a second (`TPS` and `RunTicks = 2400` in `engine/game.go`: a full run is 120 seconds). `client/src/loop/loop.js` steps that clock and draws between ticks. The draw never writes back into the rules. Signing each tick would be 20 Adena prompts a second. Decision [0008](docs/foundations/decisions/0008-adena-one-approval.md) rejects that. Play runs locally. The wallet is used only when a finished run is saved.

## 2. How a run is checked

### Same daily cave, no wallet during play

The realm's day is block time. `Today()` in `gno/r/redknock/redknock.gno` is `board.DayOf(time.Now().Unix())`. Inside a Gno transaction, `time.Now()` is the block time ([docs/foundations/04-realm.md](docs/foundations/04-realm.md) §4.4). The browser clock does not choose the day.

The shared cave is `engine.DaySeed(day, engine.DaySalt)` with `DaySalt = "redknock/v1"` (`engine/rng.go`). The salt and the day number are public. Decision [0002](docs/foundations/decisions/0002-public-day-seed.md) records that anyone can recompute the mine. The client reads the realm's copy with a free `vm/qeval` of `DayInfoJSON()` (`client/src/chain/gno.js`). That call returns day, seed, rules version, and `endsAt`. No signature.

The page then steps the rules in WebAssembly. `cmd/wasm/main.go` exports one object, `RedknockRules`, and every call goes to `engine/`. `client/src/sim/rules.js` is the only client file that touches that bridge. There is no second rules engine in JavaScript.

Each tick, `client/src/input/keys.js` turns the keyboard or the on-screen pad into one symbol, 0 through 9. `client/src/sim/tape.js` appends it. At the end of the run, `tape.js` asks the engine's own `encodeTape` for the text. That is `engine.EncodeTape` in `engine/tape.go`: run-length encoding, symbols `a` through `j` (`a` is stand, `b`–`e` move, `f`–`j` place a charge), canonical form only, at most `MaxTapeBytes` = `RunTicks` = 2400 bytes. Grammar and refusal codes are in [docs/foundations/03-replay-format.md](docs/foundations/03-replay-format.md).

The rival crews are inside the same package. The player is gnome 0. `phaseInputs` in `engine/game.go` fills that slot from the tape and fills the other slots from `engine/bots.go`. `Bots = 3`. `Game.Autopilot` uses the same bot reasoning when the page is watching the autopilot. A replay runs those decisions again. It does not ask a server what the rivals did.

Practice and offline play use any seed and are never submitted. Clearing the chain fields in `settings.js` leaves a complete local game.

### The save is the tape, in one or two transactions

Adena signs a `/vm.m_call` only after the run has finished. How many approvals depends on length. A full replay of 2400 ticks with the bots does not sit comfortably inside one block, so decision [0013](docs/foundations/decisions/0013-two-part-save.md) splits the long case.

| Run | Realm call | Adena approvals |
|---|---|---|
| Up to `PartTicks` (`RunTicks / 2` = 1200 ticks = 60s) | `SubmitRun(day, tape, claimed)` | 1 |
| Longer, including a full 2400-tick run | `StartRun(day, tape, claimed)`, then `FinishRun()` | 2 |

`claimed` is the score the page showed. The realm does not trust it.

`StartRun` checks the caller and the day, decodes the whole tape, replays the first 1200 ticks, and keeps an `engine.Check` for that caller (`gno/r/redknock/redknock.gno`, storage in `store.gno`). The check is the game state as compact text with its own hash, written only by the engine (`engine/check.go`, `engine/state.go`). `FinishRun` takes no tape and no score. It resumes that caller's waiting check. A tape of 1200 ticks or fewer sent to `StartRun` is recorded in that single call. The client labels the two prompts "part 1 of 2" and "part 2 of 2" (`client/src/ui/savenote.js`).

Gas, from this repo:

- In-memory gno.land node, day 20800, one `SubmitRun` of 2400 ticks: **2,963,991,535** gas, against the **3 billion** block limit used in the spec. The heaviest measured half was **1.64 billion** ([04-realm.md](docs/foundations/04-realm.md) §4.12).
- First full mainnet run, day 20804, score 1390, 2400 ticks: `StartRun` **1,563,033,678** gas at height 2337914, `FinishRun` **1,457,463,008** gas at height 2337918 ([deploy record](docs/deploy-record-20261216.md)).

### GnoVM recomputes the score

`gno/r/redknock/redknock.gno` contains no game rules. It imports the generated engine and board packages and does this:

1. `cur.Previous().IsUserCall()` must be true. A call from another realm is refused (`gno/r/redknock/filetests/z2_notuser_filetest.gno`).
2. The day must still be open: today, or yesterday (`board.DayGrace = 1` in `board/board.go`). Otherwise panic `redknock: day closed`.
3. Replay with `engine.Replay(engine.DaySeed(day, engine.DaySalt), tape)`, or `StartCheck` / `Advance` / `Finish` for the split. The seed is derived on chain. The transaction does not accept a client-supplied seed.
4. A bad tape panics with the engine error and a stable code, for example `redknock: tape has a byte that is not a symbol (code 2)`. Codes 1–7 are in `engine/tape.go`.
5. If `res.Score != claimed`, panic `redknock: forged run: claimed X, replay Y` before any write (decision [0003](docs/foundations/decisions/0003-replay-on-chain.md)). A panic rolls the transaction back.
6. On a match, `board` inserts the replayed score. The realm emits one `RunRecorded` event. The same tape from the same player on the same day returns the existing rank and emits nothing.

The stored score is the replayed score. `claimed` is only the equality check that catches a stale or altered client.

No oracle and no project backend sit on this path. The referee is the realm, executing the rules package inside GnoVM.

### What is actually stored

The leaderboard is bounded on purpose ([04-realm.md](docs/foundations/04-realm.md) §4.3).

- Each day keeps its best **10** runs, tape included (`board.TopN`).
- Boards older than **7** days are removed on a later successful save, at most **2** per call (`KeepDays`, `MaxEvict`).
- Each address keeps one small record: best score, best day, runs submitted (`board.Player`). That record is not evicted with the daily board.
- A run waiting for `FinishRun` is one per player, at most **256** at once (`MaxWaiting` in `store.gno`), and it expires when its day closes.

Order is fully specified: higher score, then fewer ticks, then earlier block height, then address text (§4.5). Same inputs, same board, on every node.

## 3. Why Gno.land specifically

**The rules live on chain as a readable Gno package.** `engine/` is Go written in a subset that is also valid Gno: no imports, no maps, no floats, no goroutines, no wall-clock time, and no randomness except the run seed (`engine/CLAUDE.md`, decision [0001](docs/foundations/decisions/0001-go-source-of-truth.md)). `scripts/sync-gno.sh` copies `engine/*.go` and `board/*.go` to `gno/p/redknock/engine/*.gno` and `gno/p/redknock/board/*.gno`. `scripts/check.sh` fails if that copy is stale. The realm imports those packages; it does not reimplement them.

The same goldens are replayed in Go, in the WebAssembly build, and in Gno ([docs/foundations/07-testing.md](docs/foundations/07-testing.md)): 14 golden runs for score, ticks, end, and hash; `rk parity` plus `scripts/wasm-parity.mjs` for tick-by-tick agreement with the browser build. A score change is a new `RulesVersion` (now **4**, `engine/game.go`) and, after publication, a new package path. A published Gno package is immutable ([03-replay-format.md](docs/foundations/03-replay-format.md) §3.6).

That is the property this game uses. The chain can run the real rules, so the leaderboard does not need an off-chain referee, a trusted score, or a signature on every tick.

**gnoweb renders the record if the website is gone.** `Render(path string)` in `gno/r/redknock/render.gno` returns Markdown from `board/render.go`: today's board, `how`, `day/<n>`, `u/<address>`, and `run/<day>/<rank>`. Pages print stored numbers, stored addresses, and fixed text. gnoweb serves `Render` through `vm/qrender` (decision [0010](docs/foundations/decisions/0010-render-page.md)). The `how` page is a plain-language summary, including the replay rule and the 10-run / 7-day bound. It is not a listing of the Go source. The executable rules are the deployed engine package. The three.js client is a way to play and to submit. It is not the system of record.

**Reads are the composable surface.** `DayInfoJSON`, `LeaderboardJSON`, `PlayerJSON`, `RunInputs`, `PendingJSON`, `Version`, and `PartTicks` are ordinary functions, queried with `vm/qeval`. `RunInputs(day, rank)` is the stored tape a ghost replay uses. Writes stay behind `IsUserCall`, so another package cannot file a run for a player.

**What this deployment is not.** Decision [0005](docs/foundations/decisions/0005-no-stakes.md): no wagers, no GNOT prizes, no tokens, no NFTs tied to a result. Live multiplayer is not built. The rivals in a submitted run are the house bots inside the rules package.

## 4. Live paths and the files behind them

Committed `gnomod.toml` files keep the placeholder module path `gno.land/.../namespace/...` and version `v0`. `scripts/prepare-deploy.sh` rewrites the namespace into a deploy copy. Both deploys used the deployer address.

Namespace: `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`

The Go package is `engine/` (import path `github.com/amberesaiae/red-knock/engine`). It is not a directory named `engine/v0`. The `v0` / `v1` segment appears only on the published Gno path.

### Mainnet, chain `gnoland-1`

Live since 2026-12-17 01:27 UTC. This is what `client/src/chain/settings.js` saves to (`chainId` `gnoland-1`, RPC `https://rpc.gno.land:443`).

| | |
|---|---|
| Realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` |
| gnoweb | <https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock> |
| Engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v0` |
| Board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v0` |
| Play | <https://amberesaiae.github.io/redknock/> |

On mainnet, `/engine/v0` and `/board/v0` are the first publication of the current realm, and that realm includes `StartRun` and `FinishRun`. `RulesVersion` is 4. `DaySalt` is the string `redknock/v1`. These are separate numbers: the `v0` path marks the first mainnet publication, `RulesVersion` counts rule changes, and the salt only seeds the daily cave.

Checked live after GPAS enabled the packages (deploy record): `DayInfoJSON()` for day 20804, seed `2456994960`, rules 4; `Version()` 4; `PartTicks()` 1200; `LeaderboardJSON(20804)` empty, then the run below; a malformed tape sent to `StartRun` refused (tape codes 2 and 1); `FinishRun()` with nothing waiting refused. The first stored run, 1,390 points over the full 2,400 ticks, was saved in two transactions with `gnokey` and replayed on chain. A run was then saved through the Adena wallet in the browser: the realm replayed it, agreed with the score and placed it first on the 16 December board. Both runs show on the realm's gnoweb pages.

### Testnet, chain `onyx-1`

The current two-part realm had to be published beside the first one, because a published path cannot be replaced.

| | |
|---|---|
| Realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1` |
| gnoweb | <https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1> |
| Engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v1` |
| Board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v1` |

An earlier realm is still on Onyx at `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` (no `/v1`), with `.../engine/v0` and `.../board/v0`. The deploy record describes that copy as `SubmitRun` only. The hosted client does not point at it. The README and [docs/dorahacks/dorahacks-submission.md](docs/dorahacks/dorahacks-submission.md) send judges to `/v1`.

### Source map

| Role | Where |
|---|---|
| Rules, source of truth | `engine/` — `game.go`, `tape.go`, `check.go`, `state.go`, `rng.go`, `bots.go`, `score.go` |
| Leaderboard, JSON, Render text | `board/` — `board.go`, `days.go`, `json.go`, `render.go` |
| Generated Gno copies | `gno/p/redknock/engine/`, `gno/p/redknock/board/` |
| Realm, hand-written | `gno/r/redknock/redknock.gno`, `store.gno`, `render.gno` |
| Browser bridge | `cmd/wasm/main.go` |
| Tape and input on the page | `client/src/sim/tape.js`, `client/src/input/keys.js`, `client/src/loop/loop.js` |
| Chain and Adena | `client/src/chain/gno.js`, `client/src/chain/settings.js` |
| Publish record | `docs/deploy-record-20261216.md` |

## 5. Honest limits

- **The daily seed is public.** Anyone can compute today's cave and search offline for a strong run, and that run is valid, because the realm checks the rules, not the player. Nothing of value is won, so we say so plainly ([decision 0002](docs/foundations/decisions/0002-public-day-seed.md)).
- **One player against house crews.** The rivals are run by the rules package itself, which is why the realm can replay them. Live multiplayer is designed but not built.
- **Tapes are kept for a week.** Each day keeps its top 10 runs with their tapes for 7 days. Each player's best score stays after that.
