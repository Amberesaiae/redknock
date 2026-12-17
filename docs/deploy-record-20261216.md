# Deploy record — 16 December 2026

Red Knock is live on Gno.land **mainnet** (`gnoland-1`, since 17 December
2026, 01:27 UTC) and on the **Onyx testnet**, and submitted to the Gnome
Tavern hackathon. Entries close **18 December 2026, 01:00 UTC**. The
mainnet deploy, its checks and the first saved run are in the last
sections below.

## Live links

- **Play:** <https://amberesaiae.github.io/redknock/> — keyboard, no wallet
  needed to play; saving a run takes one Adena approval.
- **Testnet realm (gnoweb):**
  <https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock>
  (use the bare realm URL. Checked live 16 December 2026 at 01:20 UTC: the
  bare URL shows today's leaderboard, and `:home` shows it under a "That
  page was not found" line until the Render fix lands with the next deploy).
- **Realm path:** `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock`
- **Demo video (live gameplay, 37s):**
  <https://amberesaiae.github.io/redknock/red-knock-live.mp4>
- **DoraHacks Build:** <https://dorahacks.io/build/54819> — submitted
  16 December 2026, 00:53 UTC, before the 01:00 UTC screening cutoff;
  status **Under Review** ("Build Submitted! … now under review").
- **Public repo:** <https://github.com/Amberesaiae/redknock>

## Testnet deployment (Onyx, chain `onyx-1`)

Deployed ~00:46 UTC, 16 December 2026, simulate-then-send, in dependency
order. Namespace is the deployer address
`g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz` (same key will deploy mainnet).
Toolchain: gno/gnokey v1.8.0; `gno = "0.9"` gnomod pin.
`gno test` all PASS before deploy (engine, board, realm incl. 3 filetests).

| Package | Path | Tx | Height | Gas used |
|---|---|---|---|---|
| Engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v0` | landed after a proxy-retry "tx already in cache"; confirmed by sequence/balance and board simulation importing it | — | 122,097,486 |
| Board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v0` | `lNWIxYCVZiseA1hWZd2hfI4v8cDsEgOoWxjgM8w9YHE=` | 1889519 | 24,601,323 |
| Realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` | `KGl7sY480RR2NJqlh9+afelvvmoI1HX4hgt3SmuSA9k=` | 1889524 | 31,164,645 |

Faucet: 100 GNOT landed on Onyx. Balance after deploy: 91,071,100ugnot,
sequence 3 (rechecked live 16 December 2026 during the repo update).

## Client wiring

`client/src/chain/settings.js` now ships filled for testnet: network
`testnet`, RPC `https://rpc.onyx.testnets.gno.land:443`, chainId `onyx-1`,
namespace `g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`, clientURL
`https://amberesaiae.github.io/redknock/`. The hosted client is
live-connected, not offline. Offline play remains complete without a
wallet; only saving a run talks to the chain.

## Live smoke (read-only, 16 December 2026)

- `vm/qrender …/redknock:home` returns the live leaderboard: Day 20803,
  rules v4, "No runs yet. Be the first down the mine", Play link to the
  hosted client.
- `vm/qeval DayInfoJSON()` →
  `{"day":20803,"seed":2574438293,"rules":4,"endsAt":1797465600}`.
- `vm/qeval Version()` → `4`; `LeaderboardJSON(20803)` → `[]`.
- Forged-run refusal, read-only (no broadcast, no funds):
  `SubmitRun(20803, "forged", 999999)` via `vm/qeval` panics with
  `redknock: tape has a byte that is not a symbol (code 2)`;
  `SubmitRun(20803, "", 999999)` panics with
  `redknock: tape is empty or too long (code 1)`. Nothing stored.
  (`gnokey maketx call -simulate only` was not used: it requires the
  deployer key password, which is not read for smoke tests.)
- Still to prove live: a real run saved through Adena and accepted by
  replay, and the measured gas of a real `SubmitRun`. No number is
  claimed for either until measured.

## Status

- **Testnet: live.** Realm, packages, hosted client and leaderboard all
  verified on chain.
- **Submission: under review** for Gnome Tavern screening.
- **Mainnet: live.** See the mainnet sections at the end of this record.

## Testnet v1 (two-part save) — deployed 16 December 2026 ~11:00 UTC

The v0 realm above has only `SubmitRun`; the two-part save
(`StartRun`/`FinishRun`, decision 0013) needed new paths, since a
published path can never republish. Deployed beside v0, same namespace,
from private main `a6e18e9` plus the settings-regex fix (versioned realm
paths now validate) via `scripts/prepare-deploy.sh --version v1`:

| Package | Path | Height | Gas used | Tx |
| --- | --- | --- | --- | --- |
| engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v1` | 1899376 | 159,322,745 | `K34srwrJUVj2IKDa+O6Bod50H7ePaOigIqHV0jM5Y50=` |
| board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v1` | 1899379 | 24,726,500 | `9axOxpDqMB5U4snlQDzLNOOzVItRu2XDLG4gMxzfOGA=` |
| realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1` | 1899395 | 61,918,661 | `Wbz1cvlQ0jMcExusRIXSdrmZOT6hibamIANWMXBZQ9s=` |

Simulate-then-send each. Gas fee must cover gas-wanted at
1ugnot/1000gas (5000ugnot was refused in ante for the engine; 200000 /
100000ugnot used). One realm broadcast hit a proxy 502 with unknown
outcome; state was checked (not landed) before resending. Queries
returned InvalidPkgPath for ~a minute after the realm landed (node lag),
then resolved — wait and re-query before concluding a deploy failed.
Balance after: 179,642,800ugnot, sequence 7 (v1 deploy spent
~11.4 GNOT including fees and storage deposits).

Verified live: gnoweb
<https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1>
200; `DayInfoJSON()` day 20803 rules 4; `Version()` 4;
`LeaderboardJSON(20803)` `[]`; `PartTicks()` 1200; `qrender :home`
renders the board with Play link. Forged two-part save refused read-only
via `vm/qeval`: `StartRun(20803,"forged",999999)` → tape symbol code 2;
empty tape → code 1; `FinishRun()` with nothing waiting →
`redknock: no run to finish`; `PendingJSON(deployer)` → `{}`.
`gno test` (v1.8.0 examples workspace): engine, board and realm all PASS
(realm 178.8s). Client tests 151/151.

The hosted client now points at the v1 realm
(`realmPath .../redknock/v1` in settings.js). Still to prove live: a
real run saved through Adena (two approvals for a long run) — needs the
wallet owner's approval. Mainnet remains pending Amber's go.

## Mainnet deployment (gnoland-1) — 16 December 2026 ~23:27 UTC

Deployed from private main `789db6c` via `scripts/prepare-deploy.sh`
(clean v0 paths), simulate-then-send each, same deployer key/namespace
`g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz`. Balance before: 50 GNOT,
sequence 0. Fees only charged at inclusion (0.34 GNOT total); storage
deposits are taken at GPAS enabling, capped by `-max-deposit`.

| Package | Path | Height | Gas used | Tx |
| --- | --- | --- | --- | --- |
| engine | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/engine/v0` | 2335807 | 159,321,917 | `J8yQQ5x3V3qLQBXw1JE1OpOetgYo8WNBgFH4FXuPSXE=` |
| board | `gno.land/p/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/board/v0` | 2335813 | 24,726,661 | `AgW4FSMhjS5Xb396m86IuJZgtSDPyJk0M6aaCU1y8hs=` |
| realm | `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock` | 2335818 | 60,905,267 | `+uoFya4Lvbv3nQbr4i7PFwfyv+8/3qf/AdhwZVv3lzI=` |

Mainnet runs the inert code-submission policy: `MsgAddPackage` parks each
package (`vm/qpkgmeta_json` status `inert`) and GPAS enables it after
checks. GPAS (<https://gpas.gno.land/>): engine and board **passed**,
enabling at 2026-12-17T00:27:04Z / 00:27:31Z; realm in review queue at
last check. Until enabling, gnoweb 404s and `vm/qeval` returns
InvalidPkgPath — the parked state, not a failed deploy. Balance after
inclusion: 49,660,000ugnot, sequence 3.

Hosted client settings flipped to mainnet (`gnoland-1`,
`https://rpc.gno.land:443`, realmPath `.../redknock`).

Still to prove live: realm enabled + DayInfo/leaderboard reads, forged
tape refused on mainnet, and a real run saved through Adena (Amber's
wallet approval). 

### Mainnet live — verified 17 December 2026 ~01:28 UTC

GPAS passed all three: engine enabling 2026-12-17T00:27:04Z, board
00:27:31Z, realm 01:27:46Z. At 01:28 UTC `vm/qpkgmeta_json` realm
status `live` (height 2335818); gnoweb
<https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock>
200, renders Day 20804 board with Play link. `DayInfoJSON()` day 20804,
seed 2456994960, rules 4; `Version()` 4; `PartTicks()` 1200;
`LeaderboardJSON(20804)` `[]`; `PendingJSON(deployer)` `{}`. Forged
save refused read-only via `vm/qeval`: `StartRun(20804,"forged",999999)`
→ tape symbol code 2; empty tape → code 1; `FinishRun()` →
`redknock: no run to finish`. Deployer balance after all deposits:
38,754,800ugnot (11.2452 GNOT spent of the 50), sequence 3.

Hosted client flipped and serving mainnet settings from 01:29 UTC
(gh-pages `5ca5fcb`, only `src/chain/settings.js` changed vs parent):
<https://amberesaiae.github.io/redknock/> 200, served settings
`gnoland-1` / `https://rpc.gno.land:443` / realmPath `.../redknock`;
demo mp4 200.

Still to prove live: a real run saved through Adena on mainnet (short
run one approval, full run two; wallet needs ~6 GNOT for both) and a
non-empty leaderboard. DoraHacks Details mainnet lines to be updated
by Amber/parent browser route.

### Real save proof — 17 December 2026 ~01:45 UTC

A full Day 20804 run (2,400 ticks, score 1390) was saved to the mainnet
realm in two transactions and replay-verified on chain. Tape generated by
the shipped WASM rules autopilot (seed 2456994960) and submitted from the
deployer key via `gnokey maketx call` — Amber's Adena had no account yet,
so this proves the realm save path end to end, not the Adena UI approval.

- `StartRun(20804, tape, 1390)` height 2337914, gas used 1,563,033,678,
  tx `dGE+YfMZSRIvsEr7W28iK3Uf8XhiqEZygZw6RN6uDyk=`, event RunStarted upTo 1200.
- `FinishRun()` height 2337918, gas used 1,457,463,008,
  tx `tO08SybzgvCepiV0/Gaz7vRbZ0DfAIHctXtzL6C6yzo=`, event RunRecorded
  score 1390 rank 1. Return value 1.
- `LeaderboardJSON(20804)` →
  `[{"rank":1,"player":"g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz","score":1390,"ticks":2400,"hash":2026019573}]`;
  gnoweb renders Day 20804 Top 10 with the entry (1390, 2:00).
- Total cost 4,758,000ugnot (fees + storage); balance 33,996,800ugnot,
  sequence 5.

### Adena wallet save — 17 December 2026 ~01:52 UTC

Amber's Adena account `g1862um8gfzwdp9646s7mtp4jdc7lkpjncav3r5k` was
funded with 8 GNOT (8,000,000ugnot) from the deployer on `gnoland-1`:
tx `H9zZBLxCmjpPJTsHfRVY+lruyNzej1EERZV6AXTtFN8=`, height 2337998,
gas used 1,238,255; recipient balance verified 8,000,000ugnot, deployer
25,896,800ugnot after.

The pending run (score 80) was then saved through the hosted client and
the Adena wallet UI on mainnet. The client priced the save at about
1.89 GNOT (1,886,002,782 gas estimate) before approval; Amber approved
in Adena and the page confirmed: "Saved — rank 1 on yesterday's board.
The realm replayed your run and agreed with the score." Today's board
at the same check showed the 1,390-point run at rank 1. This closes
the wallet-path proof: realm save path (gnokey, 1,390) and Adena UI
approval (rank 1) are both shown live on mainnet.
