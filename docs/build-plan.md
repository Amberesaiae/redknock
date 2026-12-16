# Redknock build plan

Status: **built to rules v2, not yet deployed** (15 December 2026). This plan is the original build plan; where it and the [foundations](foundations/README.md) differ, the foundations and the code rule. It turned early research and the [art bible](art-bible.md) into Redknock's own systems, module layout, milestones to the deadline and risks.

Deadline: DoraHacks closes **18 December 2026, 01:00 UTC**. Judging: technical 40%, user appeal 20%, creativity 20%, docs and demo 20%.

**Read with Muse's blueprint.** Muse's blueprint (pushed 13 Dec, 19:32 UTC; kept in the private research notes, not in the public copy) reaches the same core design: one integer-only Go rules package used by the realm, the browser and the tests; a solo two-minute Daily Mine against three house gnomes; one Adena approval; the realm replays the inputs. This plan adopts its lantern lives, simultaneous movement, gas fallbacks and realm decisions, and keeps its own concept look and ticks. Where the two differ, section 7 lists the choice.

**Deployment rule, checked on the DoraHacks page at 19:44 UTC on 13 Dec:** every build must be live on the Gno.land **testnet** when submitted and on **mainnet** by the deadline. The organisers send GNOT for the mainnet deploy only to builds that are on testnet and pass screening by **16 December, 01:00 UTC**. After that, mainnet GNOT has to be found elsewhere. The milestones in section 4 are built around that date.

## 0. Changes on 13 Dec, 20:20 UTC (these win over the sections below)

The scorecard (`docs/scorecard.md`, kept in the private repo) is now the ruling for every choice, and [What makes Redknock](what-makes-redknock.md) holds the canon. Where a section below still says otherwise, this list wins:

- **Charges, not bombs.** The knock is the **red-band knock charge**: three paper-wrapped sticks with a red band, a sputtering fuse and a spark in its owner's lantern colour. Mechanics are unchanged (fuse 60 ticks, flame 10 ticks, chains, kick). Gnomes are **knocked silly**, never killed.
- **Lanterns are three flames.** A knock costs one flame; dizzy for 40 ticks; out at zero. The flame is the player colour.
- **Kit:** powder satchel (+1 charge), powder horn (+1 reach), iron-toe boots (kick). The rules' item names change to match.
- **Dreaming geode** (16 Dec if the MVP is done): cycles its dream every 30 ticks from the seed; rare dreams are fizzcap frenzy, gnome ale (tipsy drift) and a bat-dream (left and right swapped). Specs in what-makes-redknock.md.
- **Ore is emberstone in soft rock**, about one rock in five, chosen from the seed.
- **Cut:** Dustlings (2.7), the long-fuse coil, frenzy passing on touch, rails, seasonal events, the separate lantern-low finale. The cave-in (2.9) now also gutters the lanterns.
- **Zones become depths of the Deep:** Topworks (timber), Glowroot cavern, Emberseam. One depth ships on 15 Dec.
- **Characters:** nine named Knockers in [character-bible.md](character-bible.md); poses and faces in 2.11 follow it. Models are built by tools/blender-gnomes and exported to assets/gnomes.
- **MVP for 15 Dec:** rules package with tests, realm with SubmitRun replay, leaderboard and Render, on testnet; one depth, three kit, charges, three bots, cave-in, the nine preset gnomes. Everything else is later.
- **Rules for agents** are in the root [CLAUDE.md](../CLAUDE.md) and one CLAUDE.md per folder.

## 1. The game in one paragraph

**The Daily Mine.** Every day the chain sets one seed. Everyone plays the same 13 by 11 mine: you are one red-capped gnome against three rival gnomes run by the rules, with Dustlings wandering about. You have two minutes. Knock barrels open for ore and items, knock rivals and Dustlings out, and survive the cave-in that fills the mine in the last 20 seconds. When the run ends, one Adena approval sends your inputs to the realm, which replays them with the same Go rules and records the score only if it matches. Anyone can watch the top runs as ghost replays, because the inputs are stored on chain.

## 2. Systems, specced in our own design

All times are in ticks at **20 ticks a second**. All rules use whole numbers only (no floats), so the chain, the browser and the tests agree to the last bit.

### 2.1 Board and generation

- 13 by 11 squares. Ring wall on the edge. Rock pillars where both coordinates are even (20 pillars).
- Barrels on about 55% of the free squares, placed by the seed. The squares next to each corner spawn stay clear.
- Items hide under barrels in fixed counts per day: 6 Extra Knock, 6 Longer Reach, 2 Kick. The seed picks which barrels.
- Ore: every barrel that doesn't hold an item drops 1 ore (worth points). One in eight drops a gold lump (more points).
- Zone of the day picked by the seed from the five zones; each zone changes only the look of pillars, barrels and floor, plus one twist (2.8).
- Random numbers: xorshift32 seeded from the day number mixed with the realm's seed; one stream for the board, one for bots, one for critters, so changing one never shifts another.

### 2.2 Movement and corner nudging

- Positions are in sub-steps: **12 sub-steps per square** (SUB = 12).
- Speeds: base 2 sub-steps a tick (about 3.3 squares a second); Kick doesn't change speed; there is no speed item in v1 (one less thing to balance).
- A gnome moves along a lane. It can turn only when lined up with the crossing lane.
- **Corner nudge:** if the wanted direction is blocked but the gnome is within 4 sub-steps of a lane that is open in that direction, it slides toward that lane by its speed instead, then turns. Players never snag on corners.
- A gnome stands on the square its centre is on. Charges block movement once the gnome has stepped off them.
- All four gnomes' moves are read first and resolved together. Two gnomes heading into the same square, or swapping squares, both bounce back (from Muse's blueprint), so no gnome ever wins a race by being first in a list.

### 2.3 Knocks (red-band knock charges)

- Each gnome starts with 1 knock and reach 2. Extra Knock +1 (to 5). Longer Reach +1 (to 6).
- **Fuse 60 ticks (3 s).** The fuse pulse speeds up in the last second, and the squares the knock will reach glow softly in the danger colour, brighter as it runs down.
- **Flame 10 ticks (0.5 s).** Flames run in four lines up to the reach. A line stops before a pillar or wall, and stops on the first barrel, which it breaks. Items on the floor in a flame burn.
- Anything on a flame square while it burns is knocked out: gnomes (cap pops off), Dustlings.

### 2.4 Chains

- A flame that reaches another knock sets it off in the **same tick**. The rules repeat until nothing new ignites (a fixpoint), each round a "generation".
- The client staggers each generation's flash by 60 ms, so a chain reads as a ripple.
- A knock that is part of a chain keeps the reach of the gnome who placed it.

### 2.5 Kick (iron-toe boots, the only kit that moves a charge)

- With Kick, walking into a knock sends it sliding 3 sub-steps a tick until it hits a pillar, barrel, wall, knock or gnome. The fuse keeps running.
- No stop button in v1 (one fewer control).
- Two sliding knocks that meet stop where they are (no special charge).

### 2.6 Rival gnomes (bots)

Run inside the rules, so they replay the same on chain:

- Each tick, build a danger map: for every square, the earliest tick a flame will be there (with chains).
- If the bot's square is in danger, step toward the nearest safe square (breadth-first search over walkable squares, counting arrival time).
- Otherwise, if next to a barrel or within reach of a target, place a knock only if a safe square will still be reachable before the fuse ends.
- Otherwise walk toward the nearest item, then the nearest barrel, then the nearest gnome.
- Three personalities with names of our own, differing only in safety margin (0, 1 or 2 squares of slack) and how eagerly they place knocks (seeded). The hardest is cautious, not cruel.
- Bots think every 2 ticks; if the gas test on 14 Dec is too high, every 4 (Muse's default).

### 2.7 Dustlings (critters) (cut 13 Dec, see section 0)

- Three per run. They wander: pick a direction, walk until blocked or a seeded timer runs out, then pick again. They avoid squares in danger half the time (seeded), so they can be caught.
- A Dustling that touches a gnome stuns it for 10 ticks (no knock-out), so they are a nuisance, not a killer.

### 2.8 Zones and their twists

| Zone | Look | Twist |
|---|---|---|
| Lantern Galleries (default) | Warm lantern light, packed earth, stone pillars with timber bands, ore barrels | None |
| Mossy Upper Workings | Daylight shaft, moss, mushroom barrels | 6 pillars missing (more open) |
| Crystal Hollow | Cool teal light, glowing veins, geode barrels | Crystal tiles turn a kicked knock 90° |
| Frost Shaft | Pale daylight, snow and ice blocks | Flooded squares gnomes can't cross but flames can |
| Ember Deep | Deep red light, basalt | Vents puff every 5 s; a knock placed on a puffing vent gets +2 reach |

Only Lantern Galleries and Mossy Upper Workings are in the first build; the others come if time allows (section 5).

### 2.9 Hurry and cave-in

- **At 30 s left (tick 1800):** a chime, the music switches to its faster loop, lanterns flicker.
- **Last 20 s (from tick 2000):** the cave-in. Rocks fall on the free squares in a spiral from the edge inward, one every 5 ticks. Each target square glows for **20 ticks (1 s)** before its rock lands. A rock knocks out whatever is under it and turns the square into rubble.
- If you're still standing at tick 2400, you survive and get the survival bonus.

### 2.10 Scoring and end of run

| Event | Points |
|---|---|
| Barrel broken | 10 |
| Ore picked up | 25 (gold lump 100) |
| Dustling knocked out | 150 |
| Rival gnome knocked out (costs them a lantern) | 500 |
| Chain bonus | 50 for each knock after the first in one chain |
| Surviving the cave-in | 1,000 |
| Last gnome standing before time | 300 + 2 per remaining tick |

- **Lanterns, not death** (from Muse's blueprint, fits the giggly tone): each gnome carries 3 lanterns. A knock-out costs one lantern, and the gnome tumbles back to its corner dizzy for 40 ticks, then plays on. The run ends when your last lantern goes out or time runs out. Each lantern left at the end is worth 500.
- The score and a hash of the final state are what the realm checks.

### 2.11 Gnome personality (client only, no effect on rules)

- Six poses on keys 1 to 6: cheer, giggle, wave, shiver, bow, sulk. Each has a small emote bubble and its own sound.
- Automatic reactions: grin when placing a knock, giggle when a rival gets caught, gasp when in danger, cheer on survival, sulk on a knock-out.
- Squash and stretch on steps, cap wobble on turns, eyes squint when giggling.

### 2.12 Camera, HUD, menus

- Fixed camera, 66° from the floor, field of view 33°, no movement or turning in play. Small shake on big chains, with an off switch.
- One HUD strip at the top: four gnome chips with points on the left and right, the run timer in the centre, your held items in the top-right corner.
- Menus: title (Daily Mine, Practice, Ghost replays, How to play), results (score, rank today, Save to chain button, watch the best run).

### 2.13 Sound

All made in code with WebAudio: knock placed (soft clunk), fuse tick that speeds up, blast (noise burst through a low filter), barrel break (wood crack), ore pick-up (chime), item (rising chime), cave-in rumble, each pose's sound, a calm music loop and a faster loop.

### 2.14 Modes

- **Daily Mine:** the main mode, scored on chain.
- **Practice:** any seed, any zone, nothing saved.
- **Ghost replays:** pick a run from today's board and watch it replayed by the same rules.
- Later, after the hackathon: live matches with lantern ghosts (our version of revenge carts) and a falling-rock drill mode (our take on Air Raid).

## 3. Module layout

### 3.1 Rules package (Gno, also built as Go for the browser)

`gno.land/p/amberesaiae/redknock/engine`

| File | What it does |
|---|---|
| `rng.gno` | xorshift32 streams |
| `board.gno` | grid, generation, zones and twists |
| `actor.gno` | gnome movement in sub-steps, corner nudge |
| `knock.gno` | fuse, flames, chain fixpoint, kick |
| `items.gno` | item placement and pick-up |
| `bots.gno` | danger map, breadth-first search, decisions |
| `critters.gno` | Dustlings |
| `cavein.gno` | hurry and spiral rockfall |
| `score.gno` | scoring and end of run |
| `replay.gno` | run-length input decoding, `Run(day, inputs) (score, hash)` |
| `hash.gno` | FNV-1a state hash |
| `*_test.gno` | unit tests plus golden replays with fixed hashes |

### 3.2 Realm

`gno.land/r/amberesaiae/redknock`

- `SubmitRun(cur realm, day int, inputs string, claimed int)`: only from a user call; checks the day is today or yesterday; replays; stores the run if the score matches; keeps each player's best per day.
- `Render(path)`: today's board, leaderboard, a player's runs, and a run's input string for ghost replays.
- Events for new best scores.

### 3.3 Web client

`client/` (three.js, plain JavaScript modules, no heavy framework)

| Folder | What it holds |
|---|---|
| `sim/` | the rules built from the same Go source to WebAssembly, plus a thin wrapper |
| `render/` | scene, board, gnome (built from spheres, cones and capsules like the concept images), knock, flames, effects, themes, post (bloom, tone mapping) |
| `ui/` | HUD, menus, emote bubbles |
| `audio/` | WebAudio synth |
| `chain/` | Adena connect, submit, reading the leaderboard |
| `input/` | keyboard, recording inputs |

**Parity:** the same golden replays run in Go tests and in the browser, and must give the same hash.

## 4. Milestones to the deadline

Today is 13 December. Two dates matter: **16 Dec, 01:00 UTC**, the last screening for free mainnet GNOT, and **18 Dec, 01:00 UTC**, the deadline. So something good has to be on the testnet and submitted on DoraHacks by the evening of 15 Dec, then polished and moved to mainnet.

| Day | Goal | Done when |
|---|---|---|
| 14 Dec | Rules core: board, movement with nudge, knocks, chains, items, lanterns, scoring, replay, hash; tests and three golden replays. Realm: SubmitRun with replay, leaderboard Render. Measure replay gas | Tests pass; golden hashes fixed; gas known, fallback picked if needed |
| 15 Dec | Bots and cave-in; WebAssembly build with parity test; browser board with camera, lighting and the Lantern Galleries theme; keyboard play; Adena submit. **Esaiae deploys the package and realm to testnet and submits the first build on DoraHacks** | A full run plays in the browser and saves on testnet; build submitted before 16 Dec, 01:00 UTC |
| 16 Dec | Gnomes with poses and emotes, flames and effects, sound, HUD, menus, results screen; Dustlings | The game looks like the concept images |
| 17 Dec | Mossy zone, ghost replays, polish, README, demo video. **Esaiae deploys to mainnet with the same key and adds the mainnet link and realm path at the top of the build's Details** (paths on mainnet are permanent, so the path is checked first) | Mainnet link live; everything a judge needs is in the repo |
| 18 Dec, before 01:00 UTC | Final check of the build page | Submitted |

**If time runs short, cut in this order:** ghost replays, the Mossy zone, Dustlings, poses beyond three, music (keep sound effects).

## 5. Risks and what I'd do about each

| Risk | Why it matters | Plan |
|---|---|---|
| No Gno tools here | Installing the Gno toolchain in this session was refused earlier | Write and test the rules as plain Go here; Esaiae (or an approved install) runs the Gno tests and deploys |
| Gas for replaying a 2-minute run on chain | 2,400 ticks with bots could cost too much | Measure early on 14 Dec; if too high, bots think every 4 ticks, or the chain checks a shorter run, or the realm stores the run and checks it in parts |
| Test network reach | The RPC hosts are blocked from this session | Esaiae deploys from their machine |
| Same results in Go, WebAssembly and Gno | Any difference breaks scores | Whole numbers only, no maps in rule order, golden hash tests in all three |
| Four days for one person | Scope | The cut list above; Lantern Galleries alone is a complete game |
| Look in three.js | The concept images use my own preview renderer | Same recipe in three.js: one shadowed key light, hemisphere fill, ambient occlusion, ACES tone mapping, bloom only on emitters |
| Copying | Judges and law | All shapes, names, sounds and layouts are our own; Blast is studied for how it plays only |
| Missing the 16 Dec screening | No free mainnet GNOT afterwards, and mainnet is required | A playable testnet build submitted on 15 Dec, improved after; the newest submission replaces the earlier one |
| Private or public realm, and the realm path | A mainnet path can't be changed, and re-uploading a private realm leaks its storage deposit | Decide both before the first testnet deploy (Muse's open decision 6) |
| Repo goes public at submission | The repo is private now. `docs/ELIGIBILITY-GNO.md` holds a personal detail, and `docs/wii-screenshots/contact-sheet.jpg` holds other companies' press screenshots | Esaiae decides what to remove before the repo is made public; I haven't changed Muse's files |

## 6. How this scores against the judging

- **Technical (40%):** the same Go rules run on chain and in the page; every score is checked by full replay; deterministic bots in the realm; ghost replays from stored inputs.
- **User appeal (20%):** a warm 3D look, gnomes with personality, one key-press controls, two-minute runs.
- **Creativity (20%):** a daily mine with a cave-in finale, rival gnome brains on chain, zones with one twist each.
- **Docs and demo (20%):** this plan, the studies, the concept images and a short demo video.

## 7. Where this plan and Muse's blueprint differ

| Point | This plan | Muse's blueprint | Choice |
|---|---|---|---|
| Fuse | 60 ticks (3 s) | 48 or 60, then open | **Settled: 60 ticks**, in code (`FuseTicks`) and canon |
| Steps per square and speed | 12 steps, 2 a tick (3.3 squares a second) | 16 steps, 1 a tick (1.25 squares a second), flagged as slow | 12 and 2; Muse also flags the slow speed |
| Finale | Cave-in spiral, last 20 s (shown in concept 05) | Lantern-low darkening only, cave-in later | **Esaiae's call.** I'd keep the cave-in: it forces an ending and looks strong in the demo. Lantern-low is the fallback if time runs out |
| Knock look | Dark round knock with a lit fuse (concept images) | Clay pot | Esaiae's call after seeing the images; one model to swap |
| Dustlings | Wandering critters that stun | The look for the house gnomes | Critters, first on the cut list |
| Knock-outs | One life (first draft) | Lanterns, tumble home dizzy | Lanterns (adopted above) |
| Movement clashes | Gnomes could share squares (first draft) | Read all moves, bounce on clashes | Bounce (adopted above) |
