# Redknock scorecard: the ruling

Every design and build decision is checked against this page. If a change does not raise one of the four scores below, or protect eligibility, it waits until after 18 December.

Judging criteria read on 13 December 2026 at 20:15 UTC from the live Gnome Tavern page on DoraHacks (Details, Rules, Terms; the Q&A tab was empty), the Gno.land Network Interaction Terms, and our earlier research. **Status refreshed 15 December 2026** against the built code (rules v2). Nothing below claims a deployment that has not happened.

## The result in four lines

- **Judging:** technical quality 40%, user appeal 20%, creativity 20%, docs and demo 20%. Gno.land team members judge, and their decision is final.
- **Where we stand today: 0 out of 10 if submitted now.** The game is built and playable offline, the realm code exists and is tested off-chain — but nothing is deployed, the repo is not public and there is no video, so today the entry would be disqualified at the gates, whatever the code is worth.
- **If deployed, made public and filmed as it stands: about 6.4 out of 10.** The target is 9. The build came in stronger than the 13 December plan score (6.2) on technical and docs; user appeal is the drag.
- **The three biggest gaps:** (1) nothing is on testnet, and the screening that pays for mainnet closes on 16 December at 01:00 UTC — this is now a deploy decision, not a build problem; (2) the chain referee is built but not yet visible to a judge, because it is not live; (3) single-player against house bots, with bot and readability faults found in play-testing still being worked through, caps user appeal.

## What is built (15 December, rules v2)

- One deterministic Go rules package (`engine/`, `board/`): fixed 20-tick step, integer maths, seeded generator, fuse 60 ticks, iron-toe boots kick. `RulesVersion = 2`.
- A three.js client that plays the same rules in WebAssembly (standard Go toolchain, decision 0004), keyboard and touch, offline-complete: `scripts/build-dist.sh` from a fresh clone to a playable `dist/`.
- A Gno realm (`gno/r/redknock/`) importing generated copies of the rules (`gno/p/redknock/`, kept current by `scripts/sync-gno.sh` and checked by `scripts/check.sh`): `SubmitRun` replays a run and refuses a score that does not replay, a bounded daily leaderboard, and a Render page.
- The client ships offline on purpose: chain settings are empty owner-fill values, validated so a half-filled deploy fails loudly instead of aiming at a placeholder realm. Gas for a save is estimated before approval, with a measured fallback and a simulate-then-send seam; the live number still has to be measured on testnet.
- A judges' README with honest limits, a licence file, a public-copy script that works from a clone or an exported tree, and a parameterised deploy runbook ([deploy-runbook.md](deploy-runbook.md)).

## Gates: miss any one and the score is zero

| Gate | What the rules say | Status (15 Dec) | Flag |
|---|---|---|---|
| Testnet | "deployed and working on the Gno.land testnet at the time you submit, with the deployment link" | Realm code ready; **not deployed** | **RED** |
| Mainnet | "deployed and working on Gno.land mainnet by the submission deadline", link added to the top of the build's Details | Not deployed | **RED** |
| Same key | Mainnet must be published "using the same key that deployed it on testnet" | Key not chosen | AMBER |
| Screening and GNOT | Second and final GNOT batch goes to builds that pass GPAS (the organisers' package check: it must compile and be live on testnet) and the initial screening by **16 Dec 01:00 UTC**. Later builds must buy their own mainnet GNOT | Not started; deploy runbook ready | **RED** |
| Public repo | "A public code repository" | Repo is private; `scripts/public-copy.sh` prepares a fresh-history copy, publishing is the owner's call | **RED** |
| Genuine Gno | "A genuine Gno component, such as a realm or package"; "real use of Gno" | Realm + two packages written and tested off-chain; not yet live, so unproven on chain | AMBER |
| README | "explains what the project does and how to use it" | Judges' README written, links marked [fill after deploy] | AMBER |
| Demo video | "showing the project working" | None; caption script drafted in the submission plan | **RED** |
| Short description | On the DoraHacks build | Drafted, not submitted | AMBER |
| Name | No "Gno" prefix, nothing implying an official Gno.land link | "Redknock" is fine | GREEN |
| Original work | "Duplicate, copied, or mass generated entries will be disqualified"; licences of third-party code must allow use and be credited | Own world, art and code; three.js vendored and credited; licence file added (owner to confirm) | AMBER |
| Not a concept | "Design mockups, slides, or concepts only" do not qualify | Playable game and realm code exist; undeployed code may still read as not-deployed | AMBER |
| Conduct | No plagiarism, no faked usage numbers, no malicious code, no false information | Fine; placeholders are marked, no invented links or numbers | GREEN |
| Eligibility | 18 or older; not in a sanctioned region; KYC for winners by 22 Dec | Esaiae to confirm | AMBER |
| Path is permanent | "Mainnet package paths are permanent, so check your path before you deploy" | Path not chosen (decision 0007) | AMBER |

Other facts that shape the plan:

- Judges review the **mainnet deployment as the final version**. What is on mainnet is what gets scored.
- The newest submission replaces earlier ones, and only the newest is judged.
- A team may submit more than one distinct project.
- Deploying locks a storage deposit on top of gas.
- Prizes: 1st $2,000, 2nd $1,000, fourteen $500 Builder Awards, paid in GNOT. Retention prizes later need live mainnet use, 50 then 100 unique addresses, 500 then 1,500 direct transactions, and another project importing our code. Team-funded wallets do not count.
- Code published on Gno.land is licensed under the Gno Network GPL with strong attribution. Check that every asset and library we ship allows that.

## The four criteria

### Technical quality, 40%: "correct, clear code that works as described in the deployment"

| | |
|---|---|
| **9 out of 10 for Redknock** | The realm is the referee. A shared Go rules package holds the whole game: fixed 20-tick step, integer maths, seeded generator, no maps iterated for order. The realm replays every submitted run from the seed and the input log and refuses any score that does not match. The same package compiles to WASM for the page, and a parity test proves page and chain reach the same final hash on recorded runs. `gno test` covers the rules and the realm's guards. The README states the gas a run costs, measured on testnet. |
| **Where we stand** | Built, undeployed. Rules, board, client and realm exist; `scripts/check.sh` runs Go tests, WASM tests, tick-by-tick parity, client tests, Gno-copy freshness and the realm as Go. The `gno` toolchain is not available in the build environment, so Gno tests are skipped honestly there and must run on the deploy machine. Gas for a full replay was measured off-chain in the billions — a save is expensive and the client now estimates and shows the cost before approval — but no live-network number exists yet. |
| **As it stands, if deployed** | 7 out of 10. The replay referee is real code with parity proof off-chain; it loses marks until it is live, gas-measured on testnet, and `gno test` has run on the real toolchain. |
| **Gaps** | Deploy to testnet and measure gas per submitted run; fill the README number from that measurement only. Run `gno test` on the deploy machine. Keep the realm small and readable, because judges read it. |

### User appeal, 20%: "something people would want to use or share, with a clear and polished experience"

| | |
|---|---|
| **9 out of 10** | You open one link, a gnome with a face and a name blinks at you, and you are playing with the keyboard in five seconds, with no wallet needed to play. Charges sputter, the blast throws rock dust, gnomes cackle and shout "blast it!". Saving a score is one Adena approval, and the leaderboard shows your gnome's look next to your gno.land name. Someone would share a replay link. |
| **Where we stand** | A complete offline loop: title, cast picker, practice and daily mine, scoring, results with replay check, touch controls. Play-testing found real faults — house bots that hunt only the player, dark themes that are hard to read, a black board in mobile portrait — and fixes are in progress; until they are verified in a browser, do not claim them. No hosted link yet, so a judge cannot open it in five seconds. |
| **As it stands, if hosted** | 5 out of 10. Playable and characterful, but single-player against flawed bots and not yet polished where it was measured weak. |
| **Gaps** | Host the client; verify bot, theme and portrait fixes in a real browser; first screen must play in five seconds with no wallet. |

### Creativity, 20%: "an original idea, or a fresh take on what can be built on Gno.land"

| | |
|---|---|
| **9 out of 10** | Two things a judge has not seen in this field: a real-time 3D action game whose every score is re-played and proven by the chain, and a world with its own canon (the Knockers of the Deep, red-band charges, lanterns as life and light). The tavern theme is crowded with quest boards and drink games; Redknock is neither. |
| **Where we stand** | Canon, cast and the referee are built, not just designed. The daily seed is public by decision, so the board is openly a solver contest — stated in the README rather than hidden. The genre underneath is familiar; originality still has to come from the chain referee, the living light and the canon. |
| **As it stands, if deployed** | 7 out of 10. Rises only when a judge can watch the realm refuse a forged run live. |
| **Gaps** | Lead every description with what is new. Keep research about other games out of the public repo. |

### Docs and demo, 20%: "a clear README and a demo that clearly shows what the product does"

| | |
|---|---|
| **9 out of 10** | README: one-line pitch, a GIF, "Play" link, "How the chain referees a run", the realm path on mainnet and testnet, how to run the tests, the gas numbers, and honest limits. Video, under 3 minutes: play a round, save the score with Adena, show the transaction, show the realm's Render page with the leaderboard, then show the realm refusing a tampered run. |
| **Where we stand** | Judges' README written with verified local commands and [fill after deploy] slots; deploy runbook and submission plan written; licence added. No screenshot or GIF in the README yet, no video, no live links to fill. |
| **As it stands** | 6 out of 10 for docs alone; the demo half is missing, so this criterion cannot score above that until the video exists. |
| **Gaps** | Fill every placeholder from real deploys only. Record the 90-second video from the caption script. |

## Score, honestly

| Criterion | Weight | 13 Dec plan | 15 Dec, if deployed/public/filmed as-is | Target |
|---|---|---|---|---|
| Technical | 40% | 6 | 7 | 9 |
| User appeal | 20% | 7 | 5 | 9 |
| Creativity | 20% | 7 | 7 | 9 |
| Docs and demo | 20% | 5 | 6 | 9 |
| **Weighted** | | **6.2** | **6.4** | **9.0** |

Submitted today, undeployed and private, the score is **0** at the gates. The 6.4 is conditional on the deploy, hosting, public repo and video actually happening; it is not a claim about today.

## Changes that lift the weak scores, in order

1. **Deploy to testnet** from [deploy-runbook.md](deploy-runbook.md) before the 16 Dec 01:00 UTC screening: engine package, board package, realm, then the smoke tests (save a run, forged run refused, leaderboard read back). (Gates, technical)
2. **Measure gas on testnet** and fill the README and client estimate from the measurement. (Technical, docs)
3. **Host the client** (`scripts/build-dist.sh` output) and fill its chain settings from the deploy. (Gates, user appeal)
4. **Make the repo public safely** with `scripts/public-copy.sh` — fresh history, personal data and other-game research left out — after reviewing its report. Publishing is Esaiae's call. (Gates)
5. **Record the demo video** and submit a first DoraHacks version before the screening; update before 18 Dec 01:00 UTC. (Docs and demo)
6. **Mainnet with the same key** that deployed testnet, then fill the mainnet links at the top of the build's Details and the README. (Gates)
7. **Verify the play-test fixes** (bots, themes, portrait) in a real browser before claiming them anywhere. (User appeal)

## The three ideas from the call

| Idea | What the rules allow | Score effect | Scope | Verdict |
|---|---|---|---|---|
| **Realm-first design**: the game lives in the smart contract | Fully allowed; it is what "real use of Gno" and "genuine Gno component" ask for | Technical +2, creativity +1 | It is the MVP, and it is built | **Done in code; deploy it.** The realm holds the seed, replay proof, scores and the Render page. The 3D page is a window onto it. |
| **Spectator predictions**, points only | The hackathon page has no gambling clause, but deployed code must not be unlawful (Network Interaction Terms), and Gno.land's own service terms list gambling among illegal uses. Real-money stakes on outcomes are gambling in most places, Ghana included, without a licence. Free points with no purchase, no transfer and no prize are not gambling | User appeal +0.5 at most | Not in scope | **Later, points only.** Never GNOT, tokens or NFTs as stakes or prizes. Call it "cheering", not betting. |
| **Agent gnomes**: players set a gnome's temper without code and it plays by itself | Allowed; the page lists "AI agents" as a tag and gnomcp agents as a tool idea | Creativity +1, technical +0.5 | Small, because the bots already exist in the rules package | **Stretch, after deploy.** A "temper" saved on chain (greed, caution, nerve) that the house bots read. No stakes on agent matches. |

## Standing rules for every decision

- Determinism first: integer maths, the fixed 20-tick step, the seeded generator, one shared rules package for chain, page and tests.
- Realm-first: if the chain cannot check it, it does not change a score.
- No real-money stakes, no betting, no paid randomness.
- Our own world, names, art, sound and code. No other game's names, characters, art, sounds, music, level layouts or code in anything we ship.
- Natural, warm art direction, readable at game scale.
- Finished beats bigger.
- Canon, settled: fuse **60 ticks**; iron-toe boots **kick** a charge, they do not add speed.

Sources: the Gnome Tavern page on DoraHacks (Details tab, read 13 Dec 2026 20:15 UTC); Gno.land Network Interaction Terms (github.com/gnolang/gno, TERMS.md); Gno.land service terms (sale.gno.land/terms-of-service, section 5.3). Status sections refreshed 15 Dec 2026 from the built tree.
