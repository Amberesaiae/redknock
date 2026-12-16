# Deploy runbook: testnet, smoke tests, mainnet

Date: 15 December 2026. This runbook prepares everything around the
owner's decisions and invents none of them: every value that only the
deployer can know is a parameter in `<ANGLE_BRACKETS>`, to be filled at
deploy time. Steps marked **(E)** need Esaiae's hands or yes — keys,
coins, publishing, hosting and submitting are never an agent's step.

Screening closes **16 December 2026, 01:00 UTC**; submissions close
**18 December 2026, 01:00 UTC**, with mainnet deployed by then using
**the same key** that deployed testnet.

## Parameters (fill once, use everywhere)

| Parameter | Meaning | Decided where |
|---|---|---|
| `<NAMESPACE>` | Registered user name or the deployer's `g1…` address; lowercase. Becomes `gno.land/r/<NAMESPACE>/redknock` | Decision [0007](foundations/decisions/0007-namespace-and-paths.md) **(E)** |
| `<RPC>` | JSON-RPC address of a node on the target network | Network choice **(E)** |
| `<CHAIN_ID>` | Chain id of the target network (testnet first, mainnet second) | Network choice **(E)** |
| `<CLIENT_URL>` | Where the built client is hosted, e.g. `https://<host>/` | Hosting choice **(E)** |
| `<KEY>` | Name of the deployer key in `gnokey` on Esaiae's computer. Never in this repo | **(E)** |
| `<GNOWEB>` | Base URL of the realm explorer for the target network | Network choice **(E)** |
| `<GAS_WANTED>`, `<GAS_FEE_UGNOT>` | Per-transaction gas, sized by simulation (step 4), never guessed here | Measured at deploy |

Paths that result, and are permanent once published:

- `gno.land/p/<NAMESPACE>/redknock/engine/v0`
- `gno.land/p/<NAMESPACE>/redknock/board/v0`
- `gno.land/r/<NAMESPACE>/redknock`

## 0. Before anything: check the tree

```sh
scripts/check.sh
```

Must pass. If the `gno` toolchain is installed on the deploy machine,
`check.sh` also runs the Gno tests; if it prints that Gno tests were
skipped, install the toolchain and re-run — **(E)** the Gno tests and a
local `gno test` of the realm are part of the deploy evidence, and the
build environment that wrote this runbook could not run them.

**Confirm `gno = "0.9"` in every `gnomod.toml`** (`gno/p/redknock/engine/`,
`gno/p/redknock/board/`, `gno/r/redknock/`). That pin was written without
a local Gno toolchain to confirm it against, so it is **confirm-or-flag
at deploy**: check it against the installed toolchain and the target
network (`gno version`, and the network's own docs) **(E)**. If the
network expects a different version, change the pin in the committed
sources first — `scripts/sync-gno.sh` regenerates the two package
`gnomod.toml` files, so its template and the realm's file change
together — re-run `scripts/check.sh`, then continue. Do not hand-edit
only the deploy copy, or the next sync silently reverts it.

## 1. (E) Decisions and key

1. **(E) Choose `<NAMESPACE>`** (decision 0007): a registered name if it
   can be registered on both testnet and mainnet in time, otherwise the
   deployer address. The realm is public, not private, so others can
   build on the leaderboard.
2. **(E) Choose hosting** for the client and note `<CLIENT_URL>`.
3. **(E) Create or pick the deployer key** on Esaiae's computer
   (`gnokey add <KEY>` for a new one). This same key must deploy
   mainnet later; keep it safe and never commit it.
4. **(E) Fund the key** from the testnet faucet, and register the user
   name first if `<NAMESPACE>` is a name. Deploying locks a storage
   deposit on top of gas, so fund for three packages plus smoke runs.

## 2. Prepare the deploy copy

The committed sources keep the `namespace` token and empty client
settings. Write the real values into a copy outside the tree:

```sh
scripts/prepare-deploy.sh /tmp/redknock-deploy \
  --namespace <NAMESPACE> \
  --client-url <CLIENT_URL> \
  --rpc <RPC> \
  --chain-id <CHAIN_ID> \
  --network <network-name-shown-in-the-client>
```

The script refuses placeholder values, copies `gno/` and
`client/src/chain/settings.js`, rewrites the package paths, the realm's
`linkBase` and `clientURL`, and the client's owner-fill settings, then
prints every file it changed and validates that the copied settings
report online. Read that list: it should name only `gnomod.toml` files,
`.gno` imports, `gno/r/redknock/render.gno` and the settings file. If
anything else changed, stop and find out why.

Then, in the deploy copy, run the Gno tests against the real paths
**(E, needs the toolchain)**:

```sh
cd /tmp/redknock-deploy
gno test ./gno/p/redknock/engine ./gno/p/redknock/board ./gno/r/redknock
```

(Exact package arguments may differ by toolchain version; `gno test
--help` on the deploy machine is the authority.) A failure here is a
stop, not a warning.

## 3. (E) Publish, in order: engine, board, realm

Order matters: the realm imports both packages, so they must exist
first. For each package, simulate first to size the gas, then send.
Flag spellings below are the documented `gnokey maketx addpkg` shape;
confirm them against `gnokey maketx addpkg --help` on the deploy
machine before the first send **(E)**, and record any difference in
this runbook afterwards.

```sh
# 1. engine package
gnokey maketx addpkg \
  -pkgpath "gno.land/p/<NAMESPACE>/redknock/engine/v0" \
  -pkgdir /tmp/redknock-deploy/gno/p/redknock/engine \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>
# re-run without "-simulate only" to send, with the simulated gas

# 2. board package
gnokey maketx addpkg \
  -pkgpath "gno.land/p/<NAMESPACE>/redknock/board/v0" \
  -pkgdir /tmp/redknock-deploy/gno/p/redknock/board \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>
# re-run without "-simulate only" to send

# 3. realm
gnokey maketx addpkg \
  -pkgpath "gno.land/r/<NAMESPACE>/redknock" \
  -pkgdir /tmp/redknock-deploy/gno/r/redknock \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>
# re-run without "-simulate only" to send
```

Wait for each transaction to be included before sending the next.
Record, for each of the three: transaction hash, gas used, fee paid and
storage deposit locked. These are the first real numbers; nothing in
the README or the client may claim a gas figure before this step.

If an `addpkg` fails part-way (for example the realm after the packages
landed), do not re-send the packages that succeeded — a published path
cannot be republished. Fix the cause and send only what is missing. If
the code itself must change, that is a new versioned path (rollback,
below), not an edit to a published one.

## 4. Smoke tests (all three, in order)

1. **Leaderboard renders.** Open `<GNOWEB>/r/<NAMESPACE>/redknock` —
   today's board, the how-it-works page (`.../redknock:how` or the
   path the explorer uses for `Render("how")`), and the client link
   pointing at `<CLIENT_URL>`. An empty board before any save is
   correct.
2. **Save a real run.** Build the client with the deploy copy's
   settings (step 5), play a daily run, and save it with one Adena
   approval **(E: Esaiae's wallet)**. Then read it back: the realm page
   shows the score on today's leaderboard, and the run page shows the
   stored tape. Record the transaction's **measured gas used** — this
   is the number that fills the README's `[fill after deploy: measured
   gas]` and checks the client's estimate.
3. **Forged run refused.** Submit the same tape with the claimed score
   changed by one (through the client's test path or a `gnokey maketx
   call` to `SubmitRun` with the altered claim **(E)**). The realm must
   refuse it and store nothing: the leaderboard is unchanged afterwards.
   This refusal is the demo's centrepiece; capture it for the video.

Only when all three pass is the deployment "working" for the
submission. A realm that renders but has never accepted and refused a
run is not yet proven.

## 5. Point the client at the realm and host it

```sh
cp /tmp/redknock-deploy/client/src/chain/settings.js client/src/chain/settings.js
scripts/build-dist.sh
```

`build-dist.sh` packs `dist/`; host that folder at `<CLIENT_URL>`
**(E: hosting is Esaiae's call)**. Play one round from the hosted URL
and save a run from it before calling it live. Note: copying the filled
settings back into the tree is a commit Esaiae approves **(E)** — the
shipped client is offline until then, by design.

## 6. Fill the placeholders, publish, submit

1. Fill every `[fill after deploy]` slot in `README.md` from real
   values only: client link, testnet realm path and link, measured
   gas, screenshot or GIF. Leave the mainnet and video slots until
   they exist.
2. **(E) Public repo:** `scripts/public-copy.sh <new-directory>`,
   review its report (excluded files absent, no links to them, names
   of other games reviewed), then publish that copy as a fresh-history
   repo. Never flip the private repo public: its history holds files
   that must stay private.
3. **(E) Submit a first DoraHacks version before 16 Dec 01:00 UTC**
   with the testnet deployment link, public repo link, short
   description and demo video; update it before 18 Dec 01:00 UTC. The
   newest submission is the one judged.

## 7. Mainnet: same key, same steps

Repeat steps 0–6 against mainnet parameters (`<RPC>`, `<CHAIN_ID>` and
`<GNOWEB>` for mainnet, the same `<NAMESPACE>` if it is registered
there, **the same `<KEY>`** that deployed testnet — the rules require
it). Fund the key with the organisers' GNOT if screening paid it, or
bought GNOT otherwise **(E)**. Prepare a fresh deploy copy with the
mainnet parameters; do not reuse the testnet copy, because the client
settings inside it point at testnet. Smoke-test again on mainnet (save,
refusal, leaderboard), then add the mainnet deployment link to the top
of the build's Details and fill the README's mainnet slot **(E:
submit/update is Esaiae's step)**.

## Rollback

A published package cannot be changed or removed. Rollback is a **new
versioned path**: fix the code, bump the package versions
(`.../engine/v1`, `.../board/v1`) and publish a new realm path that
imports them, then point the client settings and the README links at
the new realm. The old realm keeps its history and its leaderboard;
say plainly in the submission which path is the final version, because
judges review the mainnet deployment as final. The client is static:
its rollback is re-hosting the previous `dist/` build. This is why the
testnet deploy is a rehearsal: paths are chosen once, on purpose.
