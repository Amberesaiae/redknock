# What makes Redknock

The canon comes first. An idea stays only if it grows out of the canon; anything bolted on is cut. Checked against `docs/scorecard.md` (kept in the private repo).

## The canon

**The Deep.** Under the old wood lies the Deep, a mine that sleeps. Its rock is soft when it sleeps and wakes when it is knocked too often.

**The Knockers.** Gnomes of the Knockers' guild work the Deep. Their trade is knocking: they set charges, crack rock and listen at the walls for ore. Rival crews meet in the same seam, and the crew still standing when the dust settles claims it. Nobody dies in the Deep. A gnome caught by a blast is **knocked silly**: dizzy, singed and spun, and their lantern dims.

**The red-band knock charge.** The guild's one tool: three paper-wrapped powder sticks bound with the guild's red band, which is the warning mark. A gnome lights the fuse from their own lantern. The blast is a knock, a shockwave of rock dust that runs along the seams (the grid lines) until hard rock stops it.

**Lanterns.** Each gnome's lantern is their light and their luck. It burns in their own colour, and every charge they light carries a spark of that colour, so you always know whose charge it is. A lantern holds three flames. Each knock costs one. With none left, the gnome is out of the round.

**Light.** The Deep is dark. You see what lanterns, sparks and glowing ore light up.

**Ore.** Some rock holds emberstone, red ore that glows from inside. Cracking it scores, so every blast is a choice between greed and safety.

**Stores.** The guild leaves stores in barrels through the seam. Breaking one can turn up kit: a powder satchel, a powder horn or iron-toe boots.

**Geodes.** Deep rock grows dreaming geodes. A geode's glint flickers through what it is dreaming of, on a steady beat, and whoever cracks it gets the dream it is showing at that moment. Most dreams are kit. Rare ones are fizzcap brew, gnome ale or a bat-dream.

**Fizzcap and ale.** Fizzcap mushrooms grow in the damp, and the guild brews them into a fizzing green drink that makes a gnome tear about laughing. Gnome ale is what the guild drinks after a shift. Both only ever come out of a geode's dream.

**The Deep wakes.** Too many knocks and the Deep wakes up: the ceiling starts to come down from the edges and the lanterns gutter. That is the end of every round.

**Shared rules.** Everything above runs on whole numbers, ticks and the round's seed, so the chain can replay any round and agree with the page.

## Ideas kept, scored

Scores out of 5. Replay cost is the extra work the chain does per tick when it re-plays a run.

| # | Idea | How it grows from the canon | Fun | Original | Readable | Deterministic | Replay cost | Ships |
|---|---|---|---|---|---|---|---|---|
| 1 | **Red-band knock charge** | The guild's tool; your spark colour marks ownership | 5 | 4 | 5 | 5 | low | **MVP** |
| 2 | **Three flames and knocked silly** | Lanterns are life; nobody dies | 4 | 4 | 5 | 5 | low | **MVP** |
| 3 | **Ore and greed** | Emberstone in rock; a blast that cracks it scores | 4 | 4 | 4 | 5 | low | **MVP** |
| 4 | **The Deep wakes** (cave-in finale, lanterns gutter) | The mine is alive and has had enough | 4 | 4 | 4 | 5 | low | **MVP** |
| 5 | **Three kinds of kit** (satchel +1 charge, powder horn +1 reach, iron-toe boots to kick) | Guild stores in barrels | 4 | 3 | 5 | 5 | low | **MVP** |
| 6 | **Living light** | The Deep is dark; you see what lanterns light | 5 | 5 | 3 | 5 | none on chain (drawn by the page) | **MVP, look only**; bots limited to light later |
| 7 | **Dreaming geode** with rare dreams (fizzcap frenzy, gnome ale, bat-dream) | Geodes dream; the glint cycles on a beat | 5 | 5 | 4 | 5 | low | **16 Dec if the MVP is done** |
| 8 | **Knock to listen** | Knockers listen at walls for ore. Standing still for half a second shows ore within two squares, and taunts anyone nearby | 4 | 5 | 4 | 5 | low | Later |

### How each works, in ticks

- **Charge:** fuse 60 ticks. The spark crawls down the fuse and the glow pulses faster in the last 20 ticks. The knock runs one square per tick outward, stops at hard rock, cracks the first soft rock or barrel, and sets off other charges it reaches.
- **Knocked silly:** a knocked gnome loses one flame and is dizzy for 40 ticks, during which they cannot be knocked again.
- **Ore:** about one soft rock in five holds emberstone, chosen from the seed. Cracking it scores; picking up nothing is needed.
- **Kit:** the satchel shows on the gnome's back, the horn on their belt, the boots on their feet.
- **Geode:** the dream changes every 30 ticks in a fixed order taken from the seed: satchel, horn, boots, satchel, horn, boots, then one rare dream. The rare slot is fizzcap 50%, ale 30%, bat-dream 20%, chosen from the seed.
  - **Fizzcap frenzy:** 100 ticks at double speed; the gnome drops a charge on its own every 25 ticks; cackling, green fizz trail, flushed cheeks. It does **not** pass to other gnomes; passing a curse on touch is another game's idea.
  - **Gnome ale:** 80 ticks tipsy. Every 10 ticks the gnome drifts one step sideways from their input, in a pattern from the seed; hiccup bubbles; then a head-shake and back to normal. Kept cartoonish. Note: alcohol references can raise an age rating, so the tone stays light and it can be swapped for "mushroom cider" if needed.
  - **Bat-dream:** 60 ticks of left and right swapped; a little ghost bat hangs upside down over the gnome's head.
- **Cave-in:** from 20 seconds left, the outer ring of squares turns to rock one square every 8 ticks, in a spiral; lantern light shrinks by a third.
- **Knock to listen:** stand still for 10 ticks next to rock; ore within two squares glows through the rock for 40 ticks; gnomes within three squares see a "knock knock" bubble.

## What was cut, and why

| Cut | Why |
|---|---|
| Round bombs and clay pots | Not the guild's tool, and the round bomb is another game's icon. Replaced by the red-band charge. |
| "Bombs", "blast radius", "lives", "power-ups" as words | Not our world. We say charge, knock, reach, flames, kit. |
| Coil of long fuse for +reach | A longer fuse means a longer wait, not a bigger blast. The powder horn is the canonical way to get more reach. |
| Fizzcap brew as a pickup lying about | Rare things come from geodes only. Keeps the board readable and the rare moments rare. |
| Frenzy passing to another gnome on touch | That is the classic "curse" mechanic from other games. Ours stays with the drinker. |
| Dustlings (critters) | Not part of the Deep's canon and not needed; light and ore give the board life. |
| Mine rails that carry charges | Close to another game's carts, and costly to build. |
| Gas pockets and a canary | A good fit with mines, but a fourth system on top of light, ore and the finale is too much for the time; parked, not dropped. |
| Burrowing back after being knocked out | Needs live multiplayer, which the MVP does not have. Parked. |
| Day and night or seasonal events | Not grown from the canon. The Deep has no sky. Depth themes (Topworks timber, Glowroot cavern, Emberseam) replace them later. |
| Muse's lantern-low finale as a separate mode | Folded into "The Deep wakes": the cave-in comes with lanterns guttering. |
| "Cult of gnomes" and "ritual pit" framing | The Knockers are a working guild, not a cult. Warmer, and it explains why they blast. |

## Characters

The nine named Knockers and their looks are in [character-bible.md](character-bible.md). Their headwear follows the job, which is canon: the pointed cap is the guild's old dress, and younger Knockers wear what the work needs.
