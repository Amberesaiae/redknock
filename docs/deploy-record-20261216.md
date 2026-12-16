# Deploy record — 16 December 2026

Red Knock is live on the Gno.land **Onyx testnet** and submitted to the
Gnome Tavern hackathon. Mainnet is pending and must be deployed, with its
link added at the top of the Build Details, before **18 December 2026,
01:00 UTC**.

## Live links

- **Play:** <https://amberesaiae.github.io/redknock/> — keyboard, no wallet
  needed to play; saving a run takes one Adena approval.
- **Testnet realm (gnoweb):**
  <https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock:home>
  (the `:home` suffix is required — the bare realm URL renders the realm's
  not-found page).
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
- **Mainnet: pending.** Same key, same packages, chain `gnoland-1`;
  deploy and add the mainnet gnoweb link at the top of the Build Details
  before 18 December 2026, 01:00 UTC. Mainnet is required for judging
  and prizes.
