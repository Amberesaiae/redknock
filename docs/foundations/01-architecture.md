# 1. Architecture

## The four parts

### System context

```mermaid
flowchart LR
    P(["Player"]) -->|"keys"| C["Client<br/>three.js page"]
    J(["Judge"]) -->|"opens"| GW["gnoweb on gno.land"]
    C -->|"free queries<br/>vm/qeval"| N["Gno node (RPC)"]
    C -->|"one or two approvals per saved run"| A["Adena wallet"]
    A -->|"signed /vm.m_call"| N
    GW -->|"vm/qrender"| N
    N --> R["Realm<br/>r/NAMESPACE/redknock"]
    R --> E["Rules package<br/>p/NAMESPACE/redknock/engine/v0"]
    R --> B["Board package<br/>p/NAMESPACE/redknock/board/v0"]
    C --> W["Rules in WebAssembly<br/>(same Go source)"]
```

On the Onyx testnet, `NAMESPACE` is the deployer address `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`, so the realm is `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` ([deploy record](../deploy-record-20261216.md)).

### Components

```mermaid
flowchart TB
    subgraph repo["this repo"]
        ENG["engine/<br/>Go source of truth"]
        BRD["board/<br/>leaderboard bookkeeping"]
        CMD["cmd/rk · cmd/wasm"]
        SYNC["scripts/sync-gno.sh"]
        GP["gno/p/…/engine, gno/p/…/board (generated)"]
        GR["gno/r/redknock (realm)"]
        CL["client/"]
        TOK["client/design/tokens.json"]
        ART["tools/blender-gnomes → assets/gnomes"]
    end
    ENG --> CMD
    ENG --> SYNC
    BRD --> SYNC
    SYNC --> GP --> GR
    CMD -->|"rules.wasm"| CL
    TOK --> CL
    ART --> CL
```

The arrows are the only allowed dependencies. `board/` imports nothing, not even `engine/`; the realm joins the two. Nothing points back into `engine/`, so the rules never depend on how they are shown or judged (**P-core**, [00-principles.md](00-principles.md)).

| Part | Where | Job | Trust |
|---|---|---|---|
| **Rules** | `engine/` (Go source of truth), copied to `gno/p/redknock/engine/` as `.gno` | The whole game: board, gnomes, charges, chains, kit, bots, cave-in, score, hash. Pure functions of (day, seed, inputs). No I/O, no clock | The only place rules live |
| **Board** | `board/` (Go), copied to `gno/p/redknock/board/` as `.gno` | The day's top runs and their order, player records, which days are open, the JSON the client reads and the text of the realm's pages. No rules, no I/O | Bookkeeping only; the realm decides what goes in |
| **Realm** | `gno/r/redknock/` | Issues the day's seed, replays submitted runs with the rules package, refuses forged runs, keeps the leaderboard, renders pages | The judge. Trusts nothing the client says |
| **Client** | `client/` | Plays the game in the browser with the same rules built to WebAssembly, draws it in 3D, records inputs, sends a run with one approval, or two for a run longer than a minute, reads the leaderboard | Untrusted. Shows; never decides |
| **Wallet** | Adena browser extension | Signs one `/vm.m_call` to `SubmitRun` per short run, or `StartRun` then `FinishRun` for a long one ([04 §4.12](04-realm.md#412-saving-a-long-run-in-two-parts)) | The player's identity |

## The life of a run

The full sequence, with every call, is in [workflows/README.md](workflows/README.md); the run's states are in [lifecycles/run.md](lifecycles/run.md).

1. **Start.** The client asks the realm for today's day number and seed (`vm/qeval` of `DayInfoJSON()`: free, no wallet). Offline or practice: any seed, nothing saved.
2. **Play.** The client steps the rules 20 times a second. Each tick it reads the keyboard into one input symbol and appends it to the run's tape. Bots, cave-in and everything else happen inside the rules, so they replay the same anywhere.
3. **End.** The rules report the end (time out, the player's last flame out, or last gnome standing). The client shows the score, the state hash and the tape.
4. **Save.** The player presses Save. Adena signs one call: `SubmitRun(day, inputs, claimed)`.
5. **Verify.** The realm checks the day is today or yesterday, decodes the tape (refusing anything malformed), replays it with the rules package and compares the computed score with `claimed`. A mismatch panics, so the transaction fails and nothing is stored: that is the forged-run refusal shown in the demo.
6. **Record.** On a match the realm stores the run in that day's top list (the best 10 runs a day, each with its tape, for the last 7 days), updates the player's record and emits `RunRecorded`. A resent identical run changes nothing.
7. **Read.** Anyone sees the leaderboard on the realm's Render page on gno.land, or in the client through `vm/qeval`. A stored tape can be replayed in the client as a ghost.

## Why this shape

- **One rules source** means the browser, the chain and the tests cannot disagree unless the language differs; the parity tests catch that (see [07-testing.md](07-testing.md)).
- **Replay on chain** turns the chain into the referee. It is the "genuine Gno component" the rules require and the part the technical score rewards most.
- **The score is computed, not trusted.** `claimed` is only compared, never stored.
- **The page works without the client.** Render shows today's leaderboard, a page per day, player and saved run, how to play, and a link to the game, so a judge on gno.land sees a living realm even before opening the client.

## Repo layout

```
CLAUDE.md                 the ruling for anyone who changes the repo
README.md                 the front door; CONTRIBUTING.md, SECURITY.md, LICENSE beside it
go.mod                    module github.com/amberesaiae/red-knock (Go 1.24)
engine/                   rules package, Go source of truth (package engine)
  testdata/golden/        golden runs: tape + expected score, ticks, end and hash
board/                    leaderboard bookkeeping, JSON and page text (package board)
cmd/rk/                   command line: seed, play, board, golden, trace, parity
cmd/wasm/                 WebAssembly entry: exports the rules to JavaScript
gno/
  p/redknock/engine/      generated .gno copy of engine/ (never edit by hand)
  p/redknock/board/       generated .gno copy of board/ (never edit by hand)
  r/redknock/             the realm (hand-written .gno, with tests and filetests)
internal/                 Go stand-ins for Gno's avl, chain and runtime, so the realm
                          can be compiled and tested as Go (scripts/realm-go.sh)
scripts/                  check.sh (all checks), sync-gno.sh, build-wasm.sh, build-dist.sh,
                          serve.mjs, gno-test.sh, prepare-deploy.sh, public-copy.sh
client/
  index.html, *.css
  src/                    main.js, loop/, sim/, render/, ui/, audio/, chain/, input/
  design/tokens.json      colours, sizes, timings shared by client and docs
  vendor/three/           pinned three.js build (MIT licence kept)
  wasm/                   built rules.wasm and wasm_exec.js (built, not committed)
  test/                   client unit tests (node:test)
assets/gnomes/            the nine Knockers as .glb, from tools/blender-gnomes
docs/                     foundations (this folder), canon, deploy runbook and record
tools/                    Blender and concept-art tools (never shipped)
.github/                  issue forms and the pull request template
```

## Namespaces and paths

On Gno.land a package path includes a namespace the deployer owns: their `g1…` address or a registered user name. The testnet deploy used the deployer's address, `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`, and mainnet uses the same key and so the same namespace. The committed sources keep the lowercase placeholder `namespace` (`gno.land/p/namespace/redknock/engine/v0`, `gno.land/r/namespace/redknock`); `scripts/prepare-deploy.sh` writes the real namespace into a deploy copy outside the tree ([deploy runbook](../deploy-runbook.md), step 2). See [decisions/0007-namespace-and-paths.md](decisions/0007-namespace-and-paths.md).

## What is out of scope for the hackathon

Live multiplayer, money of any kind (bets, prizes, tokens, NFTs), session keys in the judge path, accounts beyond the wallet address, and any server of our own. The client is static files.
