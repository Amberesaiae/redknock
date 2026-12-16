# 1. Architecture

## The four parts

### System context

```mermaid
flowchart LR
    P(["Player"]) -->|"keys"| C["Client<br/>three.js page"]
    J(["Judge"]) -->|"opens"| GW["gnoweb on gno.land"]
    C -->|"free queries<br/>vm/qeval"| N["Gno node (RPC)"]
    C -->|"one approval per saved run"| A["Adena wallet"]
    A -->|"signed /vm.m_call"| N
    GW -->|"vm/qrender"| N
    N --> R["Realm<br/>r/NAMESPACE/redknock"]
    R --> E["Rules package<br/>p/NAMESPACE/redknock/engine/v0"]
    C --> W["Rules in WebAssembly<br/>(same Go source)"]
```

### Components

```mermaid
flowchart TB
    subgraph repo["this repo"]
        ENG["engine/<br/>Go source of truth"]
        CMD["cmd/rk · cmd/wasm"]
        SYNC["scripts/sync-gno.sh"]
        GP["gno/p/…/engine (generated)"]
        GR["gno/r/redknock (realm)"]
        CL["client/"]
        TOK["design/tokens.json"]
        ART["tools/blender-gnomes → assets/gnomes"]
    end
    ENG --> CMD
    ENG --> SYNC --> GP --> GR
    CMD -->|"rules.wasm"| CL
    TOK --> CL
    ART --> CL
```

The arrows are the only allowed dependencies. Nothing points back into `engine/`, so the rules never depend on how they are shown or judged (**P-core**, [00-principles.md](00-principles.md)).

| Part | Where | Job | Trust |
|---|---|---|---|
| **Rules** | `engine/` (Go source of truth), copied to `gno/p/redknock/engine/` as `.gno` | The whole game: board, gnomes, charges, chains, kit, bots, cave-in, score, hash. Pure functions of (day, seed, inputs). No I/O, no clock | The only place rules live |
| **Realm** | `gno/r/redknock/` | Issues the day's seed, replays submitted runs with the rules package, refuses forged runs, keeps the leaderboard, renders pages | The judge. Trusts nothing the client says |
| **Client** | `client/` | Plays the game in the browser with the same rules built to WebAssembly, draws it in 3D, records inputs, sends a run with one approval, reads the leaderboard | Untrusted. Shows; never decides |
| **Wallet** | Adena browser extension | Signs one `/vm.m_call` to `SubmitRun` per saved run | The player's identity |

## The life of a run

The full sequence, with every call, is in [workflows/README.md](workflows/README.md); the run's states are in [lifecycles/run.md](lifecycles/run.md).

1. **Start.** The client asks the realm for today's day number and seed (`vm/qeval` of `DayInfoJSON()`: free, no wallet). Offline or practice: any seed, nothing saved.
2. **Play.** The client steps the rules 20 times a second. Each tick it reads the keyboard into one input symbol and appends it to the run's tape. Bots, cave-in and everything else happen inside the rules, so they replay the same anywhere.
3. **End.** The rules report the end (time out, the player's last flame out, or last gnome standing). The client shows the score, the state hash and the tape.
4. **Save.** The player presses Save. Adena signs one call: `SubmitRun(day, inputs, claimed)`.
5. **Verify.** The realm checks the day is today or yesterday, decodes the tape (refusing anything malformed), replays it with the rules package and compares the computed score with `claimed`. A mismatch panics, so the transaction fails and nothing is stored: that is the forged-run refusal shown in the demo.
6. **Record.** On a match the realm stores the run in that day's top list (bounded), updates the player's record and emits `RunRecorded`.
7. **Read.** Anyone sees the leaderboard on the realm's Render page on gno.land, or in the client through `vm/qeval`. A stored tape can be replayed in the client as a ghost.

## Why this shape

- **One rules source** means the browser, the chain and the tests cannot disagree unless the language differs; the parity tests catch that (see [07-testing.md](07-testing.md)).
- **Replay on chain** turns the chain into the referee. It is the "genuine Gno component" the rules require and the part the technical score rewards most.
- **The score is computed, not trusted.** `claimed` is only compared, never stored.
- **The page works without the client.** Render shows today's mine, the leaderboard and how to play, so a judge on gno.land sees a living realm even before opening the client.

## Repo layout (target)

```
CLAUDE.md                 the ruling
go.mod                    module github.com/amberesaiae/red-knock (Go 1.24)
engine/                   rules package, Go source of truth (package engine)
  testdata/golden/        golden runs: inputs + expected score and hash
cmd/rk/                   command line: play a tape, print score and hash, write goldens
cmd/wasm/                 WebAssembly entry: exports the rules to JavaScript
gno/
  p/redknock/engine/      generated .gno copy of engine/ (do not edit by hand)
  r/redknock/             the realm (hand-written .gno)
  gnomod files            per package (see 04-realm.md)
scripts/                  sync-gno.sh (copy engine to gno), check.sh (all checks)
client/
  index.html
  src/                    main.js, loop/, sim/, render/, ui/, audio/, chain/, input/
  vendor/three/           pinned three.js build (MIT licence kept)
  wasm/                   built rules.wasm and wasm_exec.js (built, not committed)
design/tokens.json        colours, sizes, timings shared by client and docs
assets/gnomes/            .glb models from tools/blender-gnomes
docs/                     plans, canon, foundations (this folder)
tools/                    art tools (never shipped)
```

## Namespaces and paths

On Gno.land a package path includes a namespace the deployer owns: their `g1…` address or a registered user name. The path is chosen by Esaiae before the first testnet deploy and cannot change on mainnet. Until then the code uses the placeholder `gno.land/p/NAMESPACE/redknock/engine/v0` and `gno.land/r/NAMESPACE/redknock`, and `scripts/sync-gno.sh` writes the real namespace in. See [decisions/0007-namespace-and-paths.md](decisions/0007-namespace-and-paths.md).

## What is out of scope for the hackathon

Live multiplayer, money of any kind (bets, prizes, tokens, NFTs), session keys in the judge path, accounts beyond the wallet address, and any server of our own. The client is static files.
