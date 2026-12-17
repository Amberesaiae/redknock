# Red Knock: DoraHacks entry (Gnome Tavern, Build 54819)

Paste-ready. Each heading below is a field on the DoraHacks build form.
Text in [square brackets] is a note for you, not for the form.

[Before you paste
- The two mainnet lines at the very top of Details are filled: mainnet
  was deployed on 17 Dec 2026. Judges treat the mainnet deploy as the
  final version. Deadline 18 Dec 2026, 01:00 UTC.
- DoraHacks joins single line breaks into one paragraph, so every link line
  starts with a bold label and ends with a blank line.
- Gallery, in this order (in the repo: docs/screenshots and docs/dorahacks/gallery): camp-hub.jpg,
  autopilot-run.gif, chapter-card.jpg, move-into-mine.jpg, story-opening.jpg,
  clarity-gnomes-closeup.png, knock.jpg, camp-hub-phone.jpg, first-run-guide.png,
  how-to-play.png.
- There are no tracks in this hackathon, so there is no track field.]

---

## Name

Red Knock

## Tagline

A two-minute daily dig where rival gnome crews trade knock charges, and a Gno realm replays your whole run before it believes your score.

## Details

Mainnet deployment link: https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock

Mainnet realm or package path: gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock

**Play now:** https://amberesaiae.github.io/redknock/ (keyboard or touch, no wallet needed to play)

**Leaderboard on mainnet:** https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock

**Testnet realm (live):** https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1

**Code:** https://github.com/Amberesaiae/redknock

**Demo video:** https://amberesaiae.github.io/redknock/red-knock-live.mp4

### In one paragraph

Red Knock is a real-time 3D arena game whose referee is a Gno realm. Everyone digs the same cave each day. When you save a run, you send only your inputs. The realm plays the whole two minutes again with the same rules package, three rival crews included, and records your score only if its replay lands on the same number. A forged score is never stored.

### The story, and where the chain sits in it

Under the old wood lies Knockhollow, a village of lanterns. Every lantern was lit from the Ember Heart, deep below the mountain, and the Heart has gone cold. The gnome crews go down into the Deep to knock their way to it, one seam a day. The last gnome still lit at the end of a run claims the seam, and across the day the best score becomes the Keeper, whose name is carved into the mountain.

The chain is written into that story rather than bolted on. The mountain sets today's seam: that is the daily seed every player shares. The tally-keepers replay every knock before they believe a score: that is the realm replaying your inputs. And the Keepers carved into the mountain are the realm's top ten for the day, read live from mainnet.

A first visit opens with five short story beats you can skip. After that, the game has one menu, and it sits inside the world: a lantern-lit camp at the mouth of the mine, with your crew busy around a fire and today's Keepers wall beside them. Each Keeper on the wall has a Watch button that reads that run's tape from the realm and plays it back on this page's rules. Press Start and the camera moves in one continuous shot down into the mine. Each of the five zones opens as a chapter of the Deep, with a line from the gnome who knows it best.

### The game

You pick one of nine gnome Knockers and drop into a 13 by 11 cave with three rival crews. Set red-band charges, crack rock for glowing emberstone, chain your charges into the rivals' and stay out of the flames.

Nobody dies in the Deep. A gnome caught by a knock is knocked silly and loses one of the three flames in their lantern. In the last twenty seconds the cave-in closes in from the edge, with a glow on the floor showing where it isn't safe.

- **Move:** arrow keys or WASD. On a phone an on-screen pad appears.
- **Set a charge:** Space. It knocks after three seconds, in a plus shape along the grid.
- **Kit from barrels:** a powder satchel (one more charge, up to 5), a powder horn (one more square of reach, up to 6) and iron-toe boots (walk into a charge to kick it). A short note tells you what you picked up.
- **Score:** 10 a cracked rock, +25 for emberstone, 500 for knocking a rival silly, 50 for setting off a rival's charge, 400 for still being lit at the end, 300 and a time bonus for being last standing, and 100 for each flame you keep.
- **Learning it:** a five-step guide walks you through your first run in a practice cave, holding the clock while you read. You can skip it, and replay it from How to play or Settings. Every title option has a short tip, and How to play sets out the moves, the kit and the full points table on one page.
- **Modes:** today's run (the shared daily cave, saved on chain), a practice cave, and an autopilot that plays today's cave for you. After a run you can watch it played back from its own inputs.

Each of the nine gnomes was modelled by script in Blender and has its own walk, fidgets and reactions. One ring of crew colour under each gnome keeps the board readable at a glance. All sound is made in code with Web Audio, and there's a reduced-motion setting.

### Why the chain is the referee

Most on-chain games ask the chain to store a score someone typed in. Red Knock asks it to check the whole match.

- **One rules engine, three homes.** The game is one deterministic Go package: a fixed 20 ticks a second, whole numbers only, a seeded generator, no map iteration and no clock. The same source runs natively in the tests, as WebAssembly in the browser and as Gno packages on chain (`p/…/redknock/engine` and `p/…/redknock/board`). A script generates the Gno copy, and the checks fail if it is stale.
- **The chain sets the day.** The day number and the cave's seed come from the block time, so everyone gets the same cave and nobody can pick an easier one.
- **A run is a tape.** A saved run is a short text of one input per tick. The realm decodes it, refuses anything malformed, replays it and compares the result with the claim. A mismatch panics, so the transaction fails and nothing is written.
- **Bounded, readable state.** The realm keeps the top 10 runs a day for 7 days, evicts in a fixed order, emits one `RunRecorded` event per placed run and renders the leaderboard as its own gnoweb page.

### Engineering for the Gno VM

Replaying two minutes of real-time play, with three thinking bots, inside a smart contract is the hard part.

- **Gas, measured and cut.** We built a line-level gas profiler for the Gno VM. With it, the heaviest full replay went from 8.2 to 2.56 billion gas, with every score unchanged.
- **A long run is checked in two transactions.** On a real gno.land node one transaction still needs 2.96 billion of the 3 billion block limit. That's too close, so a long run is saved in two parts. `StartRun` checks the whole tape, replays the first minute and keeps the engine state as compact, checksummed text. `FinishRun` replays the rest from that state and records the run. Each part costs 1.47 to 1.64 billion gas on gno's in-memory node, about half the limit, and part two still works after a node restart. On mainnet the first full run took 1.56 and 1.46 billion.
- **Safe between the halves.** Part two takes only your address, so it can only finish your own part one. A changed tape or damaged state is refused. Waiting runs expire with their day, at most 256 can wait at once, and you can cancel yours. Rules and scores are identical to a one-call save.
- **Saving in the browser.** A run of a minute or less saves with one Adena approval. A longer run takes two, labelled "part 1 of 2" and "part 2 of 2", each with its fee shown first. If you close the wallet in between, the page offers to finish the save later that day, even after a reload.

### Tested

- 98.6% of the engine's statements are covered by tests.
- 14 golden runs replay to the same score and state hash in Go, in Gno and in the browser. 60 generated runs are checked tick by tick against the WebAssembly build.
- The two-part check equals a full replay at many split points on every golden run, and the saved state round-trips at every tick.
- The realm runs real `gno test` and file tests, including every two-part case: same result as one call, no part two without part one, forged score refused at the finish, replacement, cancel, expiry and the cap.
- The client has 159 unit tests and a headless browser smoke test. One script, `scripts/check.sh`, runs it all.

### Live today

- **Mainnet:** the engine, board and realm have been live on Gno.land mainnet (`gnoland-1`) since 17 December 2026, deployed with the same key as testnet. The hosted game reads the day, seed and leaderboard from that realm and saves runs to it. The first full two-minute run (1,390 points) is already on its leaderboard, saved in two transactions and replayed on chain.
- **Testnet:** the same engine, board and realm, as `v1`, have been live on Onyx (`onyx-1`) since 16 December 2026.
- **Refusals, checked live:** malformed tapes are refused by `StartRun`, `FinishRun` and `SubmitRun` on the deployed realm. Forged scores are refused in the realm's own Gno tests.
- **Deploy record:** every package path, transaction, block height and gas figure is in the repo's deploy record.

### Honest limits

- Single player against house crews for this entry. The rivals are run by the rules package itself, so the realm replays the same brains. Live multiplayer is designed but not built.
- The daily seed is public, so anyone can search offline for a perfect run and submit it. Nothing of value is won, and we say so rather than pretend the seed is secret.
- The first mainnet run (1,390 points, the full two minutes) was saved with `gnokey` from the deployer's key, which proves the realm's save path end to end. A run has also been saved through the Adena wallet in the browser on mainnet: the realm replayed it, agreed with the score, and placed it rank 1 on yesterday's board (17 December 2026).

### What's next

1. Race a Keeper's ghost: their stored run replayed alongside yours, in the same cave. Watching a Keeper's run from its tape already works.
2. Live multiplayer crews, with the realm still the referee.
3. Seasonal caves and gnome tempers stored on chain that the house crews play by.

### Original work

Original world, characters, art, sound and code. three.js 0.187 is vendored under its MIT licence. No real-money stakes and no betting.

## Links (form fields)

- GitHub: https://github.com/Amberesaiae/redknock
- Website or demo: https://amberesaiae.github.io/redknock/
- Video: https://amberesaiae.github.io/redknock/red-knock-live.mp4
- Mainnet realm: https://gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock
- Testnet realm: https://onyx.testnets.gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock/v1

## Tags

Gaming, Gno.land, On-chain verification, WebAssembly, 3D

---

[A new demo video, about 90 seconds, would lift the docs and demo score the
most. The strongest entries we looked at have a narrated walkthrough of one
to two and a half minutes. Shot list:
1. 0:00 First visit: two story beats (the Ember Heart gone cold), then the
   camp with the crew at the fire and today's Keepers wall read from mainnet.
   Press Watch on a Keeper for three seconds, then Start: the camera moves
   down into the mine and the chapter card opens the zone.
2. 0:10 Twenty seconds of play: a chain of charges, kit pickup note, a rival
   knocked silly, the cave-in glow.
3. 0:35 Run ends. Save: Adena "part 1 of 2", approve; "part 2 of 2", approve.
4. 0:55 The score on the realm's gnoweb page.
5. 1:05 The same tape with a forged score: refused, nothing stored.
6. 1:15 End card: the realm path, the repo and "every score replayed on chain".
Captions on screen for each step. Then swap the Video link above.]
