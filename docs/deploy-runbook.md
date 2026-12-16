# Deploy runbook: testnet, smoke tests, mainnet

Updated 16 December 2026, after the testnet deploy. Red Knock went live on
the Gno.land **Onyx testnet** (chain `onyx-1`) on 16 December 2026 at about
00:46 UTC by the steps below; the hashes, heights and gas are in the
[deploy record](deploy-record-20261216.md). Mainnet (`gnoland-1`) is next
and repeats the same steps with the same key.

Steps marked **(E)** need the repository owner's hands or yes: keys,
coins, publishing, hosting and submitting are never an agent's step.
Every repo command here was checked against the repo as it stands; the
`gnokey` commands are the shapes used on 16 December, and
`gnokey <command> --help` on the deploy machine is the final word.

Submissions close **18 December 2026, 01:00 UTC**, with mainnet deployed
by then using **the same key** that deployed testnet.

## Parameters

| Parameter | Meaning | Testnet (used 16 Dec) | Mainnet |
|---|---|---|---|
| `<NAMESPACE>` | Registered user name or the deployer's `g1…` address, lowercase ([decision 0007](foundations/decisions/0007-namespace-and-paths.md)) | `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz` (the deployer address) | The same address: same key, same namespace |
| `<RPC>` | JSON-RPC address of a node | `https://rpc.onyx.testnets.gno.land:443` | **(E)** from the network's own docs |
| `<CHAIN_ID>` | Chain id the transactions and the wallet use | `onyx-1` | `gnoland-1` |
| `<GNOWEB>` | Base URL of the network's realm explorer | `https://onyx.testnets.gno.land` | **(E)** from the network's own docs |
| `<CLIENT_URL>` | Where the built client is hosted | `https://amberesaiae.github.io/redknock/` | **(E)** a mainnet build, if hosted separately |
| `<KEY>` | Name of the deployer key in `gnokey` on the owner's computer. Never in this repo | **(E)** | The same key |
| `<GAS_WANTED>`, `<GAS_FEE_UGNOT>` | Per-transaction gas and fee, sized by simulation (step 3) | See step 3 | Simulate again |

Paths that result, permanent once published:

- `gno.land/p/<NAMESPACE>/redknock/engine/v0`
- `gno.land/p/<NAMESPACE>/redknock/board/v0`
- `gno.land/r/<NAMESPACE>/redknock`

## 0. Check the tree

```sh
scripts/check.sh
```

It must end with `all checks passed`. With the `gno` toolchain installed
it also runs `gno test` on all three packages; if it prints that Gno tests
were skipped, install the toolchain and run it again, because the Gno
tests are part of the deploy evidence.

Every `gnomod.toml` pins `gno = "0.9"` (`gno/p/redknock/engine/`,
`gno/p/redknock/board/`, `gno/r/redknock/`). That pin was accepted by
gno and gnokey 1.8.0 for the testnet deploy. If a network ever wants a
different one, change it in the committed sources (`scripts/sync-gno.sh`
writes the two package files, so change its template and the realm's file
together), run `scripts/check.sh` again, then continue. Never change only
the deploy copy, or the next sync quietly reverts it.

## 1. (E) Decisions, key and coins

1. **Namespace** (decision 0007): a registered name if it can be had on
   both testnet and mainnet, otherwise the deployer address. Testnet used
   the address, so mainnet uses it too. The realm is public, not private.
2. **Hosting** for the client: GitHub Pages from the public repo.
3. **Deployer key** on the owner's computer (`gnokey add <KEY>` for a new
   one). Keep the mnemonic offline; never commit it.
4. **Fund the key.** Testnet coins come from the faucet hub at
   <https://faucet.gno.land>. Deploying locks a storage deposit on top of
   gas, so fund for three packages plus smoke tests (the testnet deploy
   spent under 9 GNOT of a 100 GNOT faucet grant).

## 2. Prepare the deploy copy

The committed sources keep the placeholder namespace `namespace`. Write
the real values into a copy outside the tree:

```sh
scripts/prepare-deploy.sh /tmp/redknock-deploy \
  --namespace <NAMESPACE> \
  --client-url <CLIENT_URL> \
  --rpc <RPC> \
  --chain-id <CHAIN_ID> \
  --network <name-shown-in-the-client>
```

The script refuses placeholder values, copies `gno/` and
`client/src/chain/settings.js`, rewrites the package paths, the realm's
`linkBase` and `clientURL` and the client's chain settings, checks that no
`namespace` token is left in any `.gno` or `.toml` file, and checks that
the copied settings validate as online. It prints every file it changed.
With the testnet values that list is 12 files: the three `gnomod.toml`
files, the `.gno` files that name a package path (the realm's sources,
its tests and filetests, and `board/render.gno`), and the settings file.
If anything else shows up, stop and find out why.

Then run the Gno tests on the real paths **(needs the toolchain)**. A
plain `gno test` in the copy tries to fetch imports from a live chain, so
test in an offline workspace built from the examples that ship with gno,
the same way `scripts/gno-test.sh` does for the committed tree:

```sh
ws=$(mktemp -d)
cp -r "$(gno env GNOROOT)/examples/." "$ws/"
mkdir -p "$ws/redknock"
cp -r /tmp/redknock-deploy/gno/p /tmp/redknock-deploy/gno/r "$ws/redknock/"
for pkg in p/redknock/engine p/redknock/board r/redknock; do
  (cd "$ws/redknock/$pkg" && gno test .) || echo "FAIL $pkg"
done
```

A failure here is a stop, not a warning. (The realm's tests take about
two minutes.)

## 3. (E) Publish, in order: engine, board, realm

The realm imports both packages, so they go first. For each package,
simulate to size the gas, then send the same command with
`-simulate only` removed.

```sh
# engine package
gnokey maketx addpkg \
  -pkgpath "gno.land/p/<NAMESPACE>/redknock/engine/v0" \
  -pkgdir /tmp/redknock-deploy/gno/p/redknock/engine \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -broadcast -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>

# board package
gnokey maketx addpkg \
  -pkgpath "gno.land/p/<NAMESPACE>/redknock/board/v0" \
  -pkgdir /tmp/redknock-deploy/gno/p/redknock/board \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -broadcast -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>

# realm
gnokey maketx addpkg \
  -pkgpath "gno.land/r/<NAMESPACE>/redknock" \
  -pkgdir /tmp/redknock-deploy/gno/r/redknock \
  -gas-fee <GAS_FEE_UGNOT>ugnot -gas-wanted <GAS_WANTED> \
  -broadcast -chainid <CHAIN_ID> -remote <RPC> -simulate only <KEY>
```

Gas used on testnet, as a guide (simulate again, never copy these):
engine 122,097,486, board 24,601,323, realm 31,164,645.

Wait for each transaction to be included before sending the next, and
record its hash, height, gas used, fee and storage deposit in a deploy
record like [deploy-record-20261216.md](deploy-record-20261216.md).

If a send comes back with "tx already in cache" after a retry, the first
send may well have landed (that happened to the engine on testnet).
Check the account's sequence and balance, or simulate the next package
that imports it, before sending again. A path can never be published
twice, so never re-send a package that landed. If the code itself must
change, that is a new versioned path (see Rollback).

## 4. Smoke tests

1. **The page renders.** Open `<GNOWEB>/r/<NAMESPACE>/redknock`: it shows
   today's board (empty before the first save, with a Play link to
   `<CLIENT_URL>`). Also open `<GNOWEB>/r/<NAMESPACE>/redknock:how`. On the
   realm deployed 16 December, `:home` shows the board under a "That page
   was not found" line; the code now treats `home` as today, and that fix
   goes live with the next deploy. Link the bare realm URL.
   From a terminal: `gnokey query vm/qrender -data "gno.land/r/<NAMESPACE>/redknock:" -remote <RPC>`.
2. **Reads answer.** `vm/qeval` of `DayInfoJSON()`, `Version()` and
   `LeaderboardJSON(<day>)`, in the shape gno.land documents:
   `gnokey query vm/qeval -data "gno.land/r/<NAMESPACE>/redknock.DayInfoJSON()" -remote <RPC>`.
   `DayInfoJSON()` must give the same seed as
   `go run ./cmd/rk seed -day <day>` (on testnet, day 20803 gave
   2574438293 both ways).
3. **Forged runs are refused.** Evaluate `SubmitRun` read-only with a bad
   tape and with a claim that doesn't match its replay. Each must panic
   with a `redknock:` message and store nothing; the leaderboard is
   unchanged afterwards. On testnet, a tape of `forged` was refused with
   code 2 and an empty tape with code 1.
4. **A real run is saved (E: the owner's wallet).** Play a run in the
   hosted client and save it with one Adena approval, then read it back on
   the realm page and with `RunInputs(<day>, <rank>)`. Record the measured
   gas. **Not yet done:** a full two-minute run's replay costs 3.3 to 4.1
   billion gas against a 3 billion block limit, so only a short run (one
   that ends early, for example when your lantern goes out) can be saved
   today ([testing 7.7](foundations/07-testing.md#77-what-only-gno-can-confirm)).
   Saying "a real run was saved" waits for this step.

## 5. Point the client at the realm and host it

The committed `client/src/chain/settings.js` already points at the Onyx
deployment. For a different network, copy the deploy copy's settings in:

```sh
cp /tmp/redknock-deploy/client/src/chain/settings.js client/src/chain/settings.js
scripts/build-dist.sh
```

`build-dist.sh` packs `dist/`; host that folder at `<CLIENT_URL>`
**(E)**. Play a round from the hosted URL before calling it live.
Committing changed settings is a step the owner approves **(E)**.

## 6. Update the links, publish, submit

1. Update the links in `README.md` and the deploy record from real values
   only: realm path and page, client link, and anything measured.
2. **(E) Public repo:** `scripts/public-copy.sh <new-directory>`, read its
   report (excluded files absent, no links to them, names of other games
   reviewed), then publish that copy as a fresh-history repo. Never make
   the private repo public: its history holds files that must stay
   private.
3. **(E) DoraHacks:** update the build before 18 December 2026, 01:00 UTC.
   The newest version of the build is the one judged.

## 7. Mainnet: same key, same steps

Repeat steps 0 to 6 with the mainnet column of the parameters table and
**the same `<KEY>`**, as the rules require. Prepare a fresh deploy copy
with the mainnet values; never reuse the testnet copy, because its client
settings point at testnet. Fund the key with the organisers' GNOT if the
build was screened, or bought GNOT otherwise **(E)**. Smoke-test again on
mainnet, then add the mainnet link at the top of the build's details and
to the README **(E)**.

## Rollback

A published package can't be changed or removed. Rollback is a **new
versioned path**: fix the code, bump the package versions
(`.../engine/v1`, `.../board/v1`), publish a new realm path that imports
them, and point the client settings and the README at the new realm. The
old realm keeps its history and its leaderboard; say plainly in the
submission which path is final, because judges review the mainnet
deployment. The client is static, so its rollback is re-hosting the
previous `dist/` build.
