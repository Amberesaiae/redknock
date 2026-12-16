# Red Knock

Rival crews of gnome miners blast each other with red-band knock charges in a living mine, and the chain checks every run.

In the Deep, a mine that wakes when knocked too often, the Knockers' guild sets charges, cracks rock for glowing emberstone and listens at the walls. Nobody dies: a gnome caught by a knock is knocked silly and loses one of the three flames in their lantern. Lose all three and you are out of the round. Every charge carries a spark of its owner's lantern colour, cracking emberstone scores, and when the Deep has had enough the ceiling comes down from the edges: that is the end of every round.

Built for the **Gno.land Gnome Tavern hackathon**. Submitted **16 December 2026, 00:53 UTC**, before the 01:00 UTC screening cutoff, and **under review**; submissions close **18 December 2026, 01:00 UTC**.

![Red Knock](assets/red-knock-logo.png)

- **Play it:** <https://amberesaiae.github.io/redknock/> — keyboard, no wallet needed to play; saving a run takes one Adena approval.
- **On chain (testnet, live):** realm `gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock`, leaderboard at <https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock:home> (Onyx, chain `onyx-1`).
- **On chain (mainnet):** pending — same key, deploy before **18 December 2026, 01:00 UTC**; the mainnet link will be added here and at the top of the Build Details.
- **Demo video:** <https://amberesaiae.github.io/redknock/red-knock-live.mp4> — 37 seconds of live gameplay.
- **DoraHacks Build:** <https://dorahacks.io/build/54819> — submitted, under review.

Status: **testnet live, submission under review, mainnet pending.** The full deploy record — package paths, transaction hashes, heights, gas and live smoke results — is in [docs/deploy-record-20261216.md](docs/deploy-record-20261216.md).

## Play it locally

You need Go and Node on your PATH. Nothing else, and no installs: the three.js build is pinned and vendored in the repo.

```sh
scripts/build-dist.sh
node scripts/serve.mjs --dist
```

Then open <http://127.0.0.1:8080/>. `build-dist.sh` compiles the rules to WebAssembly with the standard Go toolchain and packs everything a browser needs into `dist/`, which any static host can serve.

Move with the arrow keys or WASD. Space sets a red-band knock charge under you. The charge's fuse is 60 ticks (three seconds); its knock runs along the seams until hard rock stops it, cracks the first soft rock or barrel, and sets off other charges it reaches. Kit from guild barrels helps: a powder satchel for an extra charge, a powder horn for longer reach, and iron-toe boots to kick a charge down the seam.

## How the chain referees a run

Most on-chain games ask the chain to hold a score someone typed in. Redknock asks it to check the whole match.

The rules are one deterministic Go package — whole numbers only, a fixed 20-tick step, a seeded generator — and the same package runs in three places:

- in your browser, compiled to WebAssembly, so play is instant;
- in the tests, so the rules are proven off-chain;
- inside the Gno realm (`gno/r/redknock/`, importing the generated copies in `gno/p/redknock/`), so a submitted run can be replayed and checked.

Each day has one seed, the same mine for everyone. When you finish a run and choose to save it, you submit the day, your input log (the tape) and the score the browser showed, in one Adena approval. The realm replays the entire run with the same rules and records the score only if its replay agrees. A forged score is not filtered or flagged; it simply does not replay, so it is refused and nothing is stored. The realm also keeps the bounded daily leaderboard and renders its own page — today's board, each run, and how the checking works — so the record can be read without the client.

The gas cost of submitting a run has not been measured on a live network yet — that measurement comes with the first real Adena save, and no number is claimed here until then. Deploy gas for the three packages is recorded in [docs/deploy-record-20261216.md](docs/deploy-record-20261216.md).

## Run it yourself

```sh
scripts/check.sh
```

That runs the whole gate: formatting and vet, the Go tests, the same tests inside WebAssembly under Node, a tick-by-tick parity check between the native rules and the browser build, the client unit tests, a check that the Gno copy of the rules is current, and the realm logic compiled as Go. If the `gno` toolchain is installed it also runs the Gno tests; if not, it says so and skips that step rather than passing it silently.

To deploy the realm and point the client at it, follow [docs/deploy-runbook.md](docs/deploy-runbook.md). The namespace, RPC, chain id and client URL are parameters there, filled in at deploy time by `scripts/prepare-deploy.sh`. The shipped client is filled for the Onyx testnet deployment above and is live-connected; clearing those values returns it to complete offline play.

## Honest limits

- **Single-player against house bots** for this submission. The rival crews are gnomes run by the rules package itself, the same brains the realm replays. Live multiplayer is designed but not shipped.
- **The daily seed is public, so the daily board is a solver contest.** Anyone can compute today's mine, search offline for a perfect input log, and submit it; that run is valid under the rules, like a tool-assisted run on a daily puzzle. Nothing of value is won — no stakes, no prizes in the game — so we say so plainly instead of pretending the seed is secret (decision [0002](docs/foundations/decisions/0002-public-day-seed.md)).
- **Testnet live, mainnet pending.** As of 16 December 2026 the realm is published on the Onyx testnet, the client is hosted and live-connected, and the demo video is linked above. Mainnet deployment is still to come, before 18 December 2026, 01:00 UTC. A real run saved through Adena, and its measured gas, are also still to be proven live; forged-tape refusal has been verified read-only against the deployed realm (see the deploy record).
- Saving a score needs the Adena wallet and a deployed realm; playing never does.

## Docs

- [docs/scorecard.md](docs/scorecard.md): the judging criteria, where we honestly stand, and the gates
- [docs/what-makes-redknock.md](docs/what-makes-redknock.md): the world canon, the ideas kept and the cuts
- [docs/character-bible.md](docs/character-bible.md): the nine Knockers
- [docs/foundations/](docs/foundations/README.md): the engineering contract — architecture, rules spec with every number, tape format, realm API, client, testing, and decision records
- [docs/deploy-runbook.md](docs/deploy-runbook.md): the ordered deploy, smoke tests and rollback
- [docs/deploy-record-20261216.md](docs/deploy-record-20261216.md): the 16 December 2026 testnet deploy record and live smoke results
- [docs/submission-plan.md](docs/submission-plan.md): what the entry needs and the decisions that are the owner's
- [CLAUDE.md](CLAUDE.md): the rules for anyone, human or agent, who changes this repo

## Credits and licence

Original world, characters, art, sound and code. Sound is made in code with Web Audio, so there are no audio files. The client renders with [three.js](https://threejs.org/) 0.187.0, vendored unchanged under its MIT licence in `client/vendor/three/` (see `client/vendor/three/LICENSE` and `client/vendor/three/VERSION`).

Redknock's own code and art are under the licence in [LICENSE](LICENSE). Code published on Gno.land is additionally subject to the Gno Network GPL with attribution, as that network's terms require.
