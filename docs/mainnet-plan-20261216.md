# Mainnet plan: 16 December 2026, later today

> **Done, 17 December 2026.** Engine, board and realm are live on
> `gnoland-1` at the v0 paths below, deployed with the testnet key, and the
> realm page shows a full run of 1,390 points replayed on chain. The game's
> `settings.js` on `main` now points at mainnet. Republishing the hosted game
> and the public repo from `main` is the step left. This plan is kept as the record.

This is the plan for putting Red Knock on Gno.land mainnet (`gnoland-1`) and
pointing the hosted game at it. Judges treat the mainnet deploy as the
final version. Entries close **18 December 2026, 01:00 UTC**.

It covers the same ground as the team's earlier Friday checklist,
moved to today and updated for `main` at 413859c or later: the two-part
save, the fixed game guide and the realm page that says "one or two
approvals".

Who does what:

- 🔑 **Deployer key:** the address that deployed on testnet,
  `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`. The organisers ask for the
  same key on mainnet. Sending with it is the owner's step.
- 👛 **Player wallet:** the owner's Adena wallet, on `gnoland-1`, for the save tests.
- 🤖 Everything else is checks that need no key.

## The paths (permanent, check them first)

Mainnet has nothing published under this namespace yet, so it uses the
plain v0 paths. A published path can never be replaced.

| Package | Path |
|---|---|
| Rules engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v0` |
| Board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v0` |
| Realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` |

The gnoweb page will be <https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock>.

The code is the same as testnet v1 (engine, board and realm with
`StartRun`, `FinishRun`, `CancelRun` and `PendingJSON`), plus the realm
page wording fix.

## How much GNOT

| Who | For | Estimate |
|---|---|---|
| Deployer | Fees for three packages | about 0.35 GNOT at 1 ugnot per 1,000 gas |
| Deployer | Storage deposits, locked while the code is on chain | about 11 GNOT (testnet v1 cost about 11.4 GNOT in all) |
| Deployer | Margin for a resend or a higher mainnet fee floor | 10 GNOT |
| Player | One short save (one approval) | up to about 1.9 GNOT in fees |
| Player | One full save (two approvals) | about 3.8 GNOT in fees, plus about 0.7 GNOT deposit while part one waits, mostly given back by part two |

So the deployer needs at least **25 GNOT** (it held 50 GNOT on mainnet on
16 December, and a second batch is due by 13:00 UTC that day), and the player wallet
needs about **6 GNOT on gnoland-1**. These fees assume the testnet price
of 1 ugnot per 1,000 gas. If mainnet's floor is higher, every fee scales
with it.

## Steps

### 0. Pre-flight (🤖, 15 minutes)

1. Use `main` at 413859c or later. In a clean clone:
   `scripts/check.sh` must pass (only the browser smoke may fail where the
   testnet RPC is out of reach).
2. Check the paths are free and the balance is there:

   ```sh
   RPC=https://rpc.gno.land:443
   NS=g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz
   gnokey query vm/qfile -data "gno.land/p/$NS/redknock/engine/v0" -remote $RPC   # must say not found
   gnokey query vm/qfile -data "gno.land/r/$NS/redknock" -remote $RPC              # must say not found
   gnokey query auth/accounts/$NS -remote $RPC                                     # balance and sequence
   ```

3. Write the mainnet copy, outside the tree:

   ```sh
   scripts/prepare-deploy.sh /tmp/redknock-mainnet \
     --namespace $NS \
     --client-url https://amberesaiae.github.io/redknock/ \
     --rpc https://rpc.gno.land:443 --chain-id gnoland-1 --network mainnet
   ```

   No `--version`, so the paths are v0. Check
   `/tmp/redknock-mainnet/client/src/chain/settings.js` shows `gnoland-1`,
   the mainnet RPC and `realmPath` ending in `/redknock`, with no `/v1`.
4. Run `gno test` on the copy, as runbook step 2 says. A failure is a stop.

### 1. Publish, in order (🔑, 20 minutes)

The realm imports both packages, so they go first. For each one, simulate
first. Then send the same command without `-simulate only`, with
`-gas-wanted` set to the simulated gas used plus 20%. Wait for each one
to be included before sending the next. `-gas-fee` is the whole fee: at
1 ugnot per 1,000 gas it is `gas-wanted / 1000` ugnot.
`-max-deposit` is a ceiling on the storage deposit, not a charge.

```sh
D=/tmp/redknock-mainnet/gno
gnokey maketx addpkg -pkgpath "gno.land/p/$NS/redknock/engine/v0" -pkgdir $D/p/redknock/engine \
  -gas-fee 200000ugnot -gas-wanted 200000000 -max-deposit 15000000ugnot \
  -broadcast -chainid gnoland-1 -remote $RPC -simulate only <KEY>

gnokey maketx addpkg -pkgpath "gno.land/p/$NS/redknock/board/v0" -pkgdir $D/p/redknock/board \
  -gas-fee 40000ugnot -gas-wanted 40000000 -max-deposit 5000000ugnot \
  -broadcast -chainid gnoland-1 -remote $RPC -simulate only <KEY>

gnokey maketx addpkg -pkgpath "gno.land/r/$NS/redknock" -pkgdir $D/r/redknock \
  -gas-fee 100000ugnot -gas-wanted 100000000 -max-deposit 10000000ugnot \
  -broadcast -chainid gnoland-1 -remote $RPC -simulate only <KEY>
```

Testnet v1 used 159,322,745 gas for the engine, 24,726,500 for the board
and 61,918,661 for the realm, so the figures above leave room. Use the
simulation, not these numbers.

Record each hash, height, gas used, fee and deposit for the deploy record.

### 2. Smoke the chain (🤖, 10 minutes)

```sh
gnokey query vm/qrender -data "gno.land/r/$NS/redknock:" -remote $RPC
gnokey query vm/qeval -data "gno.land/r/$NS/redknock.DayInfoJSON()" -remote $RPC
gnokey query vm/qeval -data "gno.land/r/$NS/redknock.Version()" -remote $RPC        # 4
gnokey query vm/qeval -data "gno.land/r/$NS/redknock.PartTicks()" -remote $RPC      # 1200
gnokey query vm/qeval -data "gno.land/r/$NS/redknock.StartRun(<DAY>, \"forged\", 999999)" -remote $RPC   # must panic, code 2
gnokey query vm/qeval -data "gno.land/r/$NS/redknock.PendingJSON(\"$NS\")" -remote $RPC   # {}
```

`DayInfoJSON()` must give the same seed as `go run ./cmd/rk seed -day <DAY>`.
The gnoweb page must render with today's empty board and a Play link.
This qeval form refused a forged tape on testnet v1 on 16 December.

### 3. Point the hosted game at mainnet (🤖 build, the owner publishes, 15 minutes)

1. Build the site from the mainnet copy: `scripts/build-dist.sh`, as
   runbook step 6 says. The only client change is `settings.js`: chain
   `gnoland-1`, RPC `https://rpc.gno.land:443`, the v0 realm path. Gas
   needs no change: the client simulates each save and asks for at most
   1.15 times the measured gas. If mainnet's fee floor is not 1 ugnot per
   1,000 gas, set `gasPriceUgnotPer1000Gas` to match.
2. Republish gh-pages from that `dist/`.
3. Make the public copy with `scripts/public-copy.sh` and push it to
   `Amberesaiae/redknock`. Its README Mainnet row and the deploy record
   should carry the mainnet path and transactions first.
4. Open the hosted page: the title screen should say it's connected to
   mainnet, and the leaderboard should load.

### 4. Save on mainnet (👛, 10 minutes)

1. **Short run:** play until you're knocked out early (under a minute),
   save, approve once in Adena. The score must show on the gnoweb page.
2. **Full run:** play the full two minutes, save, approve "part 1 of 2",
   then "part 2 of 2". The score must show on the gnoweb page, and
   `PendingJSON` for your address must be `{}` afterwards.
3. Note the gas each approval used. These are the first real saves, so
   they are the numbers to quote.

### 5. DoraHacks (the owner, 10 minutes)

At the very top of Details in Build 54819, replace the two placeholder
lines with:

```
Mainnet deployment link: https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock
Mainnet realm or package path: gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock
```

Delete the "Remove this line once it's done" limit once a real save has
worked. Save, reopen the build and check the lines stayed.

### 6. Record (🤖)

Add the mainnet table and the save gas to the deploy record, fill the
README Mainnet row, push `main`, and republish the public copy.

## If a step fails

| What happened | What to do |
|---|---|
| Simulation says out of gas | Raise `-gas-wanted` and the fee with it, then simulate again |
| Refused for too small a fee | Raise `-gas-fee`; the error usually names the minimum |
| Refused for the deposit | Raise `-max-deposit`, or add GNOT to the deployer |
| "tx already in cache" after a retry | The first send may have landed. Check the sequence and balance, or `vm/qfile` on the path, before sending again |
| Proxy or network error with no answer | Same as above: check before resending |
| `InvalidPkgPath` just after the realm lands | Node lag. Wait a minute and query again; don't redeploy |
| A package landed with a bug | The path is permanent. Fix it and publish to a new versioned path (`--version v1`), then point the client at it |
| The engine or board landed but the realm failed | Fix and resend only the realm; the packages stay |
| A save fails in Adena | Read the message the page shows. "Day closed" means play today's cave again; a fee error means more GNOT in the wallet |
| Out of time near the deadline | Testnet v1 is live and meets the testnet rule. Paste whatever mainnet link exists, even without a save test |
